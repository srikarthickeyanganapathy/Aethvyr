"""Windows smoke test. Render the shipped shaders with Firefox ANGLE and compare CNN output to NumPy."""
import ctypes as c
import os
from pathlib import Path
import re
import subprocess
import numpy as np
from upscale import detail

root = Path(__file__).resolve().parents[1]
dlls = Path(os.environ.get("FIREFOX_DIR", r"C:\Program Files\Mozilla Firefox"))
directory = os.add_dll_directory(str(dlls))
egl = c.WinDLL(str(dlls / "libEGL.dll"))
gl = c.WinDLL(str(dlls / "libGLESv2.dll"))
P, I = c.c_void_p, c.c_int


def arr(*args):
    return (I*len(args))(*args)


for name in ["eglGetDisplay", "eglCreateContext", "eglCreatePbufferSurface"]:
    getattr(egl, name).restype = P
display = P(egl.eglGetDisplay(0))
assert egl.eglInitialize(display, None, None), hex(egl.eglGetError())
cfg, count = P(), I()
assert egl.eglChooseConfig(display, arr(0x3033, 1, 0x3040, 64, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3038),
                           c.byref(cfg), 1, c.byref(count)) and count.value
ctx = P(egl.eglCreateContext(display, cfg, None, arr(0x3098, 3, 0x3038)))
surface = P(egl.eglCreatePbufferSurface(display, cfg, arr(0x3057, 32, 0x3056, 32, 0x3038)))
assert egl.eglMakeCurrent(display, surface, surface, ctx), hex(egl.eglGetError())
source = (root / "dist/firefox/player/shader-pipeline.js").read_text(encoding="utf8")


def extract(name):
    return re.search(r"const "+name+r" = (?:HEADER \+ )?\x60([^\x60]+)\x60", source).group(1)


def compile_shader(kind, code):
    shader = gl.glCreateShader(kind)
    gl.glShaderSource(shader, 1, c.byref(c.c_char_p(code.encode())), None)
    gl.glCompileShader(shader)
    ok = I()
    gl.glGetShaderiv(shader, 0x8b81, c.byref(ok))
    buf = c.create_string_buffer(4000)
    gl.glGetShaderInfoLog(shader, 4000, None, buf)
    assert ok.value, buf.value
    return shader


vs = compile_shader(0x8b31, extract("VS"))
cnn = subprocess.check_output(["node", "--input-type=module", "-e",
    "globalThis.window=globalThis; await import('./dist/firefox/player/shader-pipeline.js');"
    "console.log((await import('./dist/firefox/player/detail-pipeline.js')).detailFragment())"], cwd=root).decode()
quad = (c.c_float*8)(-1, -1, 1, -1, -1, 1, 1, 1)
vbo = I()
gl.glGenBuffers(1, c.byref(vbo))
gl.glBindBuffer(0x8892, vbo)
gl.glBufferData(0x8892, c.c_size_t(c.sizeof(quad)), quad, 0x88e4)
gl.glEnableVertexAttribArray(0)
gl.glVertexAttribPointer(0, 2, 0x1406, 0, 0, None)
fb, rb = I(), I()
gl.glGenFramebuffers(1,c.byref(fb))
gl.glBindFramebuffer(0x8d40,fb)
gl.glGenRenderbuffers(1,c.byref(rb))
gl.glBindRenderbuffer(0x8d41,rb)
gl.glRenderbufferStorage(0x8d41,0x8058,32,32)
gl.glFramebufferRenderbuffer(0x8d40,0x8ce0,0x8d41,rb)
assert gl.glCheckFramebufferStatus(0x8d40)==0x8cd5
gl.glViewport(0, 0, 32, 32)
y, x = np.indices((16, 16))
image = np.stack([x*12, (x>y)*185, y*12], axis=2).astype(np.uint8)
tex = I()
gl.glGenTextures(1, c.byref(tex))
gl.glBindTexture(0xde1, tex)
for prop in [0x2800, 0x2801]:
    gl.glTexParameteri(0xde1, prop, 0x2601)
for prop in [0x2802, 0x2803]:
    gl.glTexParameteri(0xde1, prop, 0x812f)
gl.glTexImage2D(0xde1, 0, 0x1907, 16, 16, 0, 0x1907, 0x1401, P(image.ctypes.data))
gl.glGetString.restype=c.c_char_p
print(gl.glGetString(0x1f01),gl.glGetString(0x1f02),vbo,tex)
gl.glClearColor(*[c.c_float(0.5)]*4)
gl.glClear(0x4000)
outputs = {}
for key in ["FS_COPY", "FS_DIRECTIONAL", "FS_CAS", "FS_BILATERAL", "FS_LANCZOS", "FS_DEBLOCK", "CNN"]:
    fs = compile_shader(0x8b30, extract("HEADER") + (cnn if key == "CNN" else extract(key)))
    prog = gl.glCreateProgram()
    gl.glAttachShader(prog, vs)
    gl.glAttachShader(prog, fs)
    gl.glBindAttribLocation(prog, 0, b"aPos")
    gl.glLinkProgram(prog)
    ok = I()
    gl.glGetProgramiv(prog, 0x8b82, c.byref(ok))
    assert ok.value
    gl.glUseProgram(prog)
    gl.glUniform2f(gl.glGetUniformLocation(prog, b"uInSize"), c.c_float(16), c.c_float(16))
    gl.glUniform1f(gl.glGetUniformLocation(prog, b"uStrength"), c.c_float(.8))
    print(prog,gl.glGetUniformLocation(prog,b"uInSize"),gl.glGetAttribLocation(prog,b"aPos"))
    gl.glDrawArrays(5, 0, 4)
    gl.glFinish()
    pixels = np.ones((32, 32, 4), np.uint8)
    gl.glReadPixels(0, 0, 32, 32, 0x1908, 0x1401, P(pixels.ctypes.data))
    print(pixels[8,8])
    assert gl.glGetError() == 0
    outputs[key] = pixels[::-1, :, :3].astype(int)
    if key != "FS_COPY":
        changed = np.any(outputs[key] != outputs["FS_COPY"], axis=-1).sum()
        assert changed > 0, key
        print(key, int(changed), "of 1024 pixels changed compared with bilinear")
        print(outputs[key].min(),outputs[key].max(),outputs[key][8,8])
reference = np.rint(detail()(image.astype("f")/255).clip(0, 1)*255)
error = np.abs(outputs["CNN"] - reference)
print("Maximum channel error", error.max())
assert error.max() <= 2


