"""Paint the kitchen's own surfaces into art/kitchen/textures, with the other tracks' brushes. Run headless:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/make_textures.py
    ... -- checks frost      only those
Same layout as theirs: <name>.png colour, -orm.png roughness and metal, -nrm.png relief."""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "office"))
import make_textures as office                                          # noqa: E402
from make_surface_textures import Brush, lay, save, step                # noqa: E402

office.kit.TEX = os.path.join(HERE, "textures")


def stone():
    """The worktop: pale polished stone, close-grained, with grey and rust-brown grains and a few faint clouds."""
    b = Brush("stone 2", 1024)
    cloud, grain, fine = b.noise(4), b.noise(70, (1, 1), .4), b.noise(210, (1, 1), .2)
    t = .80 + .018 * cloud + .030 * grain + .022 * fine
    rgb = np.stack([t, t * .965, t * .905], -1)
    # Grains: the highest few hundredths of a noise, whatever its scale.
    for size, much, colour, share in ((60, .05, (.95, .93, .89), .60), (85, .055, (.42, .40, .385), .60), (110, .030, (.50, .35, .235), .60), (130, .016, (.24, .23, .23), .60)):
        n = b.noise(size, (1, 1), .3)
        rgb = lay(rgb, colour, step(*np.quantile(n, (1 - much, 1 - much * .45)), n) * share)
    rub = b.scratches(60, (.02, .10), width=.6, bend=.5)
    save("stone", rgb, .23 + .03 * cloud + .09 * rub + .03 * fine, None, .6 + .02 * grain - .04 * rub, .5, size=512)


def tiles():
    """The wall behind the hob: hand-glazed tiles, 150 by 75 mm, laid like bricks. No two are quite the same white-green."""
    across, up = 4, 8                                                   # in the picture's 600 mm
    b = Brush("tiles 2", 1024)
    v = b.y * up
    row = np.floor(v).astype(int) % up
    u = b.x * across + .5 * (row % 2)
    col = np.floor(u).astype(int) % across
    x, y = (u % 1) * 150, (v % 1) * 75                                  # millimetres within one tile
    side = np.minimum(np.minimum(x, 150 - x), np.minimum(y, 75 - y)) + .35 * b.noise(26)
    each, lean, sway = (b.rng.random((up, across))[row, col] for _ in range(3))
    pool = b.noise(14)
    tone = .74 + .13 * each + .035 * pool
    rgb = np.stack([tone * .90, tone * (.985 + .02 * lean), tone * .925], -1)
    glaze = step(6.5, 1.8, side)
    rgb = lay(rgb, (.60, .665, .61), glaze * .45)                       # the glaze runs thin and darker at the edges
    joint = step(1.7, .9, side)
    grit = b.noise(180, (1, 1), .3)
    rgb = lay(rgb, np.array([.70, .67, .61]), joint) * (1 + joint * .05 * grit)[..., None]
    height = step(1.0, 5.5, side) * .8 + .05 * pool + .10 * (lean - .5) * (x / 150 - .5) + .10 * (sway - .5) * (y / 75 - .5)
    save("tiles", rgb, .13 + .03 * each + .65 * joint, None, height, 3.2, size=1024)


def checks():
    """The floor: cream and grey-green tiles, 200 mm, worn a little by years of feet."""
    n = 4                                                               # each way in the picture's 800 mm
    b = Brush("checks 2", 1024)
    u, v = b.x * n, b.y * n
    col, row = np.floor(u).astype(int) % n, np.floor(v).astype(int) % n
    x, y = (u % 1) * 200, (v % 1) * 200
    side = np.minimum(np.minimum(x, 200 - x), np.minimum(y, 200 - y)) + .3 * b.noise(30)
    each = b.rng.random((n, n))[row, col]
    cloud, vein, fine = b.noise(5), b.noise(22, (1, 1), .5), b.noise(160, (1, 1), .3)
    t = 1 + .05 * (each - .5) + .035 * cloud + .030 * vein + .025 * fine
    pale, dark = np.array([.835, .795, .715]), np.array([.545, .600, .560])
    rgb = np.where(((col + row) % 2)[..., None] == 0, pale, dark) * t[..., None]
    joint = step(1.9, .9, side)
    rgb = lay(rgb, np.array([.52, .49, .44]), joint * .85)
    rub = b.scratches(50, (.02, .12), width=.6, bend=.6)
    save("checks", rgb, .36 + .05 * vein + .05 * cloud + .06 * rub + .4 * joint, None, step(.8, 3.6, side) + .03 * cloud, 1.8, size=1024)


def frost():
    """A fridge shelf that has frozen over: white needles in clear blue ice."""
    b = Brush("frost 1", 512)
    cloud, crisp = b.noise(4), b.noise(60, (1, 1), .4)
    needles = b.scratches(520, (.02, .09), width=.9, bend=.15)
    t = np.clip(.90 + .05 * cloud + .05 * crisp, 0, 1)
    rgb = np.stack([t * .86, t * .955, t * 1.03], -1)
    rgb = lay(rgb, np.array([.95, .98, 1]), np.clip(needles, 0, 1) * .75)
    save("frost", np.clip(rgb, 0, 1), .16 + .30 * np.clip(needles, 0, 1) + .05 * cloud, None, .5 + .25 * needles + .05 * crisp, .8, size=512)


ALL = (stone, tiles, checks, frost)
if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for paint in ALL:
        if not only or paint.__name__ in only:
            paint()
            print("painted", paint.__name__, flush=True)
