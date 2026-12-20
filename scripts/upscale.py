"""Offline 2x Detail or optional RGB ONNX upscaling for constant-rate SDR files."""
import argparse
from fractions import Fraction
import json
from pathlib import Path
import subprocess
import tempfile

import cv2
import numpy as np


def detail():
    source = Path(__file__).resolve().parents[1] / "player" / "detail-weights.js"
    weights = np.array(json.loads(source.read_text().split("export default ")[1].strip().rstrip(";")), "f")
    kernel = weights[:144].reshape(9, 16)
    bias = weights[144:160]
    head = weights[160:].reshape(16, 4)

    def infer(rgb):
        h, w = rgb.shape[:2]
        y = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        patches = np.lib.stride_tricks.sliding_window_view(np.pad(y, 1, "edge"), (3, 3))
        features = (patches.reshape(-1, 9) - y.reshape(-1, 1)) @ kernel + bias
        residual = np.maximum(features, 0) @ head
        delta = residual.reshape(h, w, 2, 2).transpose(0, 2, 1, 3).reshape(h*2, w*2, 1)
        return rgb.repeat(2, 0).repeat(2, 1) + delta.clip(-.35, .35)
    return infer


def onnx(path):
    net = cv2.dnn.readNetFromONNX(str(path))

    def infer(rgb):
        net.setInput(np.ascontiguousarray(rgb.transpose(2, 0, 1)[None]))
        output = net.forward()
        if output.ndim != 4 or output.shape[:2] != (1, 3):
            raise ValueError("Expected one NCHW RGB output")
        return output[0].transpose(1, 2, 0)
    return infer


def upscale(frame, infer, scale):
    h, w = frame.shape[:2]
    out = np.empty((h*scale, w*scale, 3), np.uint8)
    block, pad = 192, 16
    image = cv2.copyMakeBorder(frame, pad, pad + (-h % block), pad, pad + (-w % block), cv2.BORDER_REPLICATE)
    for y in range(0, h, block):
        for x in range(0, w, block):
            size = block + 2*pad
            tile = image[y:y+size, x:x+size].astype("f") / 255
            result = infer(tile)
            if result.shape != (size*scale, size*scale, 3) or not np.isfinite(result).all():
                raise ValueError("Model output does not match the requested scale or contains invalid pixels")
            dst = out[y*scale:(y+block)*scale, x*scale:(x+block)*scale]
            p = pad*scale
            crop = result[p:p+dst.shape[0], p:p+dst.shape[1]]
            dst[:] = np.rint(crop.clip(0, 1)*255)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--model", type=Path, help="Trusted local float32 RGB ONNX model accepting 224x224 tiles")
    parser.add_argument("--scale", type=int, choices=[2, 4], default=2)
    args = parser.parse_args()
    if not args.source.is_file() or args.output.exists() or args.output.suffix.lower() != ".mp4":
        parser.error("Choose an existing local input and a new MP4 output")
    if args.scale != 2 and not args.model:
        parser.error("4x requires a 4x model")
    src = str(args.source.resolve())
    info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                              "-show_streams", "-of", "json", src]))["streams"][0]
    fps = Fraction(info["avg_frame_rate"])
    if fps <= 0 or fps != Fraction(info["r_frame_rate"]) or info.get("color_transfer") in ("smpte2084", "arib-std-b67"):
        parser.error("Requires constant-frame-rate SDR input")
    w, h = info["width"], info["height"]
    if any(int(side.get("rotation", 0)) % 180 for side in info.get("side_data_list", [])):
        w, h = h, w
    if max(w, h)*args.scale > 8192:
        parser.error("Output exceeds 8192 pixels on one side")
    infer = onnx(args.model) if args.model else detail()
    ff = ["ffmpeg", "-nostdin", "-loglevel", "error", "-xerror"]
    with tempfile.TemporaryDirectory(dir=args.output.parent) as tmp:
        dest = Path(tmp) / "upscaled.mp4"
        decode = ff + ["-i", src, "-map", "0:v:0", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
        encode = ff + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w*args.scale}x{h*args.scale}",
                       "-r", str(fps), "-i", "-", "-i", src, "-map", "0:v", "-map", "1:a:0?",
                       "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac",
                       "-movflags", "+faststart", str(dest)]
        with subprocess.Popen(decode, stdout=subprocess.PIPE) as reader, subprocess.Popen(encode, stdin=subprocess.PIPE) as writer:
            count = 0
            while data := reader.stdout.read(w*h*3):
                frame = np.frombuffer(data, np.uint8).reshape(h, w, 3)
                writer.stdin.write(upscale(frame, infer, args.scale).tobytes())
                count += 1
                if count % 100 == 0:
                    print(count, "frames", flush=True)
            writer.stdin.close()
            if reader.wait() or writer.wait() or not count:
                raise RuntimeError("Could not finish video export")
        if args.output.exists():
            raise FileExistsError(args.output)
        dest.rename(args.output)
        print("Exported", count, "frames to", args.output)


if __name__ == "__main__":
    main()
