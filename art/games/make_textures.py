"""Paint the games room's own surfaces into art/games/textures, with the other tracks' brushes. Run headless:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/games/make_textures.py
    ... -- baize parquet       only those
Same layout as theirs: <name>.png colour, -orm.png roughness and metal, -nrm.png relief."""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OFFICE = os.path.join(HERE, "..", "office")
sys.path.insert(0, OFFICE)
import make_textures as office                                          # noqa: E402
from make_textures import Tree, tint                                    # noqa: E402
from make_surface_textures import Brush, lay, save, step                # noqa: E402

office.kit.TEX = os.path.join(HERE, "textures")


def baize():
    """Worsted wool cloth: a tight twill under a short nap, brushed one way. Nearly white, to be coloured by the model."""
    b = Brush("baize 3", 512)
    twill = np.sin(2 * np.pi * (b.x * 88 + b.y * 88))
    thread = np.sin(2 * np.pi * b.y * 176)
    nap, fuzz, cloud = b.noise(170, (.35, 1), .3), b.noise(230, (1, 1), .1), b.noise(5)
    lint = b.scratches(70, (.01, .035), width=.6, bend=1.6)
    t = .80 + .028 * twill + .016 * thread + .065 * nap + .045 * fuzz + .022 * cloud
    rgb = lay(np.stack([t * .995, t, t * .99], -1), (.97, .97, .95), lint * .16)
    save("baize", rgb, .93 - .03 * nap, None, .5 + .14 * twill + .20 * nap + .10 * fuzz, 1.5, size=512)


def mahogany():
    """The rails and legs: French-polished mahogany, eight boards in the picture. Red-brown with a ribbon that turns light
    and dark along the grain, fine open pores, and polish over all of it."""
    t = Tree("mahogany 4", 8, 1900, 118)
    year, part, _ = t.saw(5.2, .30, .35)
    fibre, cloud = t.noise(80, .55, 5), t.noise(360, 34)
    broad, streak = t.across_rings(year, part, 8), t.across_rings(year, part, 2.6)
    ribbon = t.noise(190, 6, 24) * step(-.8, 1, t.noise(420, 60))
    pore = step(1.2, 2.1, t.noise(13, .42, 4))
    tone = .50 + .070 * broad + .050 * streak + .055 * ribbon + .05 * cloud + .030 * fibre - .06 * step(.55, 1, part)
    rgb = tint(tone, (.170, .068, .040), (.330, .140, .078), (.480, .225, .125), (.600, .320, .185))
    rgb = lay(rgb, (.095, .036, .024), pore * .55) * t.each(.92, 1.06)[..., None]
    save("mahogany", rgb, .23 + .02 * cloud + .10 * pore, None, .7 - .22 * pore, .7, size=512)


def parquet():
    """The floor: smoked oak blocks laid in a herringbone, waxed, with a dark line at every joint."""
    size, n, wide = 1024, 6, 70                                         # each block six times as long as it is wide, in millimetres
    image = bpy.data.images.load(os.path.join(OFFICE, "textures", "planks.png"))
    w, h = image.size
    oak = np.array(image.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]
    b = Brush("parquet 2", size)
    gx, gy = b.x * 2 * n, b.y * 2 * n
    i, j = np.floor(gx).astype(int), np.floor(gy).astype(int)
    lying = (i - j) % (2 * n) < n
    along = np.where(lying, (gx - j) % (2 * n), (gy - i + 2 * n - 1 + 2 * n) % (2 * n))
    along = np.where(lying, along, (gy - i - 1) % (2 * n))
    across = np.where(lying, gy - j, gx - i)
    which = np.where(lying, j, 2 * n + i)
    rand = b.rng.random((4 * n, 4))
    board, shift, tone, flip = (rand[which, k] for k in range(4))
    across = np.where(flip < .5, across, 1 - across)
    u = ((shift + along * wide / 2600) % 1 * w).astype(int) % w
    v = ((np.floor(board * 8) + .16 + .68 * across) / 8 * h).astype(int) % h
    rgb = oak[v, u]
    grey = rgb.mean(-1, keepdims=True)
    rgb = np.clip(grey + (rgb - grey) * 1.15, 0, 1) ** 1.25 * np.array([.80, .66, .54]) * (.80 + .34 * tone)[..., None]
    side = np.minimum(np.minimum(across, 1 - across), np.minimum(along, n - along)) * wide
    rgb = lay(rgb, (.055, .034, .022), step(1.15, .35, side) * .85)
    rgb = lay(rgb, (.20, .13, .085), step(3.0, .9, side) * .30)
    rub = b.scratches(50, (.03, .16), width=.6, bend=.4)
    save("parquet", rgb, .44 + .06 * b.noise(8) + .10 * rub + .18 * step(1.6, .4, side), None, .8 - .8 * step(1.6, .3, side) - .05 * rub, 1.6, size=512)


ALL = (baize, mahogany, parquet)
if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for paint in ALL:
        if not only or paint.__name__ in only:
            paint()
            print("painted", paint.__name__, flush=True)
