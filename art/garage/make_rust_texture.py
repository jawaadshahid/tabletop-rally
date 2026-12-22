"""Paint the tileable rusty-paint texture (textures/rust-paint.png) used by the oil drum.

Run headless; it writes the PNG only and changes no .blend file:
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/make_rust_texture.py

The colour is painted in (the material's Mix colour should be white). Up in the image is up
in the world: the export box-projects UVs with V along Z on vertical faces, so the rust
streaks run down the drum.
"""
import os

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "textures", "rust-paint.png")
S = 512
rng = np.random.default_rng(11)


def noise(scale, aniso=(1.0, 1.0)):
    """Tileable noise in [-1, 1]: white noise filtered in frequency space."""
    white = rng.standard_normal((S, S))
    fy = np.fft.fftfreq(S)[:, None] * S / aniso[1]
    fx = np.fft.fftfreq(S)[None, :] * S / aniso[0]
    r = np.sqrt(fx * fx + fy * fy) + 1e-6
    f = np.real(np.fft.ifft2(np.fft.fft2(white) * np.exp(-(r / scale) ** 2) / r ** .9))
    f -= f.mean()
    return f / (np.abs(f).max() + 1e-9)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a * (1 - t[..., None]) + np.asarray(b) * t[..., None]


# Rows run top (0) to bottom (S-1) of the image.
big, mid, fine = noise(9), noise(28), noise(140)
rust_field = .75 * big + .35 * mid + .08 * fine
rust = smooth(.12, .26, rust_field)                    # patches where paint has gone
edge = smooth(.06, .13, rust_field) - rust            # fresh orange rim round each patch

# Streaks: rust washes down from each patch, fading, broken into vertical runs.
runs = .5 + .5 * noise(40, aniso=(14, 1))
drip = np.zeros_like(rust)
carry = np.zeros(S)
for _ in range(2):                                     # twice, so the streaks wrap top to bottom
    for row in range(S):
        carry = np.maximum(rust[row], carry * .99)
        drip[row] = carry
streak = np.clip(drip - rust, 0, 1) * smooth(.25, .75, runs)

# Faded paint: the drum's rusty-orange, sun-bleached in places, with grime and speckle.
paint_col = np.array([.50, .23, .09])
paint = mix(np.broadcast_to(paint_col, (S, S, 3)).copy(), (.60, .40, .26), smooth(.2, .9, noise(8)) * .45)
paint *= (1 + .10 * mid + .06 * fine)[..., None]
paint = mix(paint, (.30, .17, .09), smooth(.3, 1, noise(30, aniso=(6, 1))) * .35)   # dirt runs

# Rust: dark brown, mottled with orange, with near-black pits.
tone = .5 + .5 * (.6 * noise(60) + .4 * fine)
rust_col = mix(np.broadcast_to((.22, .10, .045), (S, S, 3)).copy(), (.52, .24, .08), smooth(.35, .8, tone))
pits = smooth(.55, .8, noise(200)) * smooth(.3, .6, tone)
rust_col = mix(rust_col, (.07, .045, .03), pits * .8)
flake = smooth(.6, .85, noise(90))                     # flaky bright scale
rust_col = mix(rust_col, (.62, .31, .11), flake * .45)

rgb = mix(paint, (.28, .13, .055), streak * .8)          # streak stains on the paint
rgb = mix(rgb, (.58, .28, .09), np.clip(edge, 0, 1) * .35)
rgb = mix(rgb, rust_col, rust)
rgb *= (1 + .05 * noise(250))[..., None]              # fine grain everywhere
rgb = np.clip(rgb, 0, 1)

rgba = np.concatenate([rgb, np.ones((S, S, 1))], axis=2)
img = bpy.data.images.new("rust-paint", S, S, alpha=False)
img.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
img.filepath_raw = PATH
img.file_format = "PNG"
img.save()
print("wrote", PATH)
