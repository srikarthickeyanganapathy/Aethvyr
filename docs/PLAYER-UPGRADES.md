# Player controls and local upscaling

Version 3.0.0 includes Chrome and Firefox packages. They are unsigned development builds.

## Try the changes

1. In Chrome, extract the Chrome ZIP and choose **Load unpacked** on the Extensions page with Developer mode enabled. Select the folder containing manifest.json. In Firefox, use **This Firefox** in about:debugging to load the Firefox package temporarily.
2. In **Settings → Display → My profiles**, name your current picture settings. Leave **Include GPU, audio and captions** checked for a combined profile. The render cap stays device-specific.
3. Select a name to apply its settings. Adjust the controls, then choose **Update** to save those changes under that name. The bin deletes an entry. Save up to 20 profiles. Existing site overrides still apply.
4. Under **Display → Framing**, combine vertical flip with mirror, zoom, rotation or an aspect override. **Reset transform** restores the default framing.
5. Under **Studio → Tools**, set A and B on a seekable video and select **Save A-B loop**. Clear the current loop to continue watching. Choose **Repeat** beside a saved interval to return to A and reinstate its end point. Loops share the per-video bookmark list, deletion, backup, sync limits and private-session rules. Older versions can drop the end point.
6. Load primary subtitles and open the transcript. Expand **Whisper**. Previous and Next navigate lines. **Play sentence** uses the Pause or Repeat selection. Enable **Pause after every line** for continuous study. Pausing is tied to playback time updates and may occur slightly after a cue ends.
7. Enter the source and target language codes. **Translate as I watch** needs an installed browser Translator pack, an exposed Translator API and a non-Eco profile. It processes existing subtitle text locally, including newly appended lines. The player holds up to 128 translated strings in memory, skips lines over 2,000 characters and shows results in the secondary layer. Stop processing restores the prior secondary track and turns off auto-pause. Local speech recognition is separate.

## Graphics

Under **Studio → Display → Graphics**, start with **Edge-directed upscale** for live action and **Animation** for anime. Compare with the original at the same video position. Check dropped frames and the actual rendering path in playback diagnostics.

- Reduce noise uses a 3×3 bilateral filter. Lanczos + sharpen uses a 16-tap resampling pass followed by contrast-adaptive sharpening. Auto selects edge-directed processing on high-tier desktops for sources up to 1080p. Color Studio grading applies independently of the enhancement selection.
- Edge-directed upscale reconstructs diagonal detail in WebGL2, then applies contrast-adaptive sharpening. At native size it only sharpens.
- Detail 2x is an experimental compact luma network trained on synthetic lines and textures. It uses a WebGPU external texture and FP16 when supported, otherwise FP32. The 2x output must fit the render cap and 3840 by 2160. Use neutral colour grading. The player can fall back to edge-directed scaling or standard playback. The training script is scripts/train-detail.py. This is an original model, independent of WebSR and Real-ESRGAN.
- Motion smoothing is a separate experimental WebGL2 mode. It estimates local motion from adjacent frames, presents an intermediate image and schedules the current image half a frame later. It needs frame callbacks, non-Eco playback, up to 1080p and roughly 12 to 33 frames per second at playback speed. Browser scheduling can skip intermediate frames. Expect possible blur and judder. No fixed doubled frame rate is guaranteed.
- Protected video stays with the website player. Use available website controls or lightweight shortcuts. Protected frames are excluded from processing.

## Offline MP4 export

Run this separate local tool from the repository root with Python, NumPy, OpenCV, FFmpeg and ffprobe installed. The browser extension does not invoke Python. Use a constant-rate SDR file with a new output path.

```powershell
python scripts/upscale.py input.mp4 output.mp4
python scripts/upscale.py input.mp4 output-4x.mp4 --model model.onnx --scale 4
```

The default CPU path uses the bundled Detail weights. The optional OpenCV DNN path requires a trusted, compatible 2x or 4x ONNX model accepting float32, normalized RGB NCHW tiles of 224 by 224 and returning one NCHW RGB tensor. No third-party weights are included. Unsupported model operators and fixed shapes can fail. Output uses H.264 and the first audio track as AAC when present. Extra tracks, chapters, HDR metadata and subtitles are not copied.

## Validation still needed

Run playback checks on real Chrome and Firefox installations with local and streaming media. In particular, verify WebGPU compilation, translated subtitles with an installed pack, seeking during motion smoothing, GPU frame times, private sessions, keyboard focus and narrow layouts. Verify optional models individually before using them on long videos.
