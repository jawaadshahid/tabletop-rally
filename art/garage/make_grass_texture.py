"""Paint the tileable cut-grass textures (textures/grass.png and grass-dry.png) for the lawn mower's clippings
and the grass caked under its deck.

Run headless; it writes the PNG only and changes no .blend file:
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/make_grass_texture.py

Several thousand blades are painted one at a time, long and slightly curved, tapering to a
point, each with its own green (dark, fresh, pale and yellowing), a lighter midrib, and
dark gaps showing through between them. The colour is painted in, so the material's Mix
colour is a tint on top of it: white for fresh cuttings, a yellow-brown for the dry ones.
Tileable: blades wrap round the edges.
"""
import os

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
S = 512
BLADES = 2600

VARIANTS = {
    # name: (palette, weights, gap colour)
    "grass": ([(.05, .14, .03), (.10, .27, .05), (.17, .40, .07), (.26, .50, .09), (.38, .56, .11), (.52, .56, .15)],
              [.14, .26, .27, .18, .10, .05], (.02, .05, .012)),
    # Dried clippings: straw, tan and a few green stragglers, darker brown between.
    "grass-dry": ([(.16, .12, .05), (.30, .24, .09), (.42, .35, .14), (.50, .44, .20), (.30, .38, .09), (.58, .52, .27)],
                  [.18, .26, .26, .16, .08, .06], (.045, .032, .015)),
}


def paint(name, palette, weights, gap):
    rng = np.random.default_rng(17)
    palette = np.array(palette)
    weights = np.array(weights)
    canvas = np.zeros((S, S, 3))
    canvas[:] = gap                                   # the dark gaps between blades
    canvas += .012 * rng.standard_normal((S, S, 1))   # a little mottling in them

    def stamp(cx, cy, radius, colour, alpha):
        """Soft round dab, wrapped round the edges so the picture tiles."""
        r = int(np.ceil(radius)) + 1
        ys, xs = np.mgrid[-r:r + 1, -r:r + 1]
        d = np.sqrt(xs * xs + ys * ys)
        cover = np.clip(radius + .5 - d, 0, 1) * alpha
        ix = (int(round(cx)) + xs) % S
        iy = (int(round(cy)) + ys) % S
        old = canvas[iy, ix]
        canvas[iy, ix] = old * (1 - cover[..., None]) + np.asarray(colour) * cover[..., None]

    for _ in range(BLADES):
        x0, y0 = rng.uniform(0, S, 2)
        angle = rng.uniform(0, 2 * np.pi)
        length = rng.uniform(70, 190)
        width = rng.uniform(2.6, 5.2)
        bend = rng.uniform(-.28, .28) * length
        colour = palette[rng.choice(len(palette), p=weights)] * rng.uniform(.8, 1.15)
        d = np.array([np.cos(angle), np.sin(angle)])
        n = np.array([-d[1], d[0]])
        steps = int(length / .8)
        for k in range(steps):
            s = k / steps
            p = np.array([x0, y0]) + d * length * s + n * bend * (s * s - s) * -2 * s
            # Widest a third of the way up, then a long taper to the tip.
            w = width * (np.sin(np.pi * min(1, s * 1.5 + .05)) * (1 - s) ** .5 + .15) / 2
            shade = 1 + .22 * (s - .5)                   # a little lighter towards the tip
            stamp(p[0], p[1], max(.7, w), np.clip(colour * shade, 0, 1), .96)
            if w > 1.2:
                stamp(p[0], p[1], max(.45, w * .22), np.clip(colour * shade * 1.3 + .03, 0, 1), .55)   # midrib

    # Fine grain and a touch of sharpening against the soft stamps.
    canvas *= (1 + .07 * rng.standard_normal((S, S, 1)))
    blur = (canvas + np.roll(canvas, 1, 0) + np.roll(canvas, -1, 0) + np.roll(canvas, 1, 1) + np.roll(canvas, -1, 1)) / 5
    canvas = np.clip(canvas + .6 * (canvas - blur), 0, 1)

    rgba = np.concatenate([canvas, np.ones((S, S, 1))], axis=2)
    img = bpy.data.images.new(name, S, S, alpha=False)
    img.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    path = os.path.join(HERE, "textures", name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    print("wrote", path, os.path.getsize(path), "bytes")


for name, (palette, weights, gap) in VARIANTS.items():
    paint(name, palette, weights, gap)
