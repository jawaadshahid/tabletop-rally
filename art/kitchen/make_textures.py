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
    save("tiles", rgb, .13 + .03 * each + .65 * joint, None, height, 3.2, size=512)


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
    save("frost", np.clip(rgb, 0, 1), .16 + .30 * np.clip(needles, 0, 1) + .05 * cloud, None, .5 + .25 * needles + .05 * crisp, .8, size=256)


def dough():
    """Rolled-out dough: soft lumps, the pin's faint strokes, small bubbles and pits, flecks of butter, and flour that has stuck in patches."""
    b = Brush("dough 1", 768)
    cloud, lump, fine = b.noise(5), b.noise(17, (1, 1), .5), b.noise(120, (1, 1), .3)
    strokes, drift, grain = b.noise(9, (1, 7), .4), b.noise(6, (1, 2), .6), b.noise(75, (1, 1), .5)
    t = 1 + .030 * cloud + .035 * lump + .022 * strokes + .018 * fine
    rgb = np.stack([t * .905, t * .815, t * .625], -1)
    butter, pit, bubble = b.noise(38, (1, 1), .3), b.noise(52, (1, 1), .3), b.noise(34, (1, 1), .3)
    spots = lambda n, much: step(*np.quantile(n, (1 - much, 1 - much * .35)), n)
    rgb = lay(rgb, (.93, .77, .44), spots(butter, .05) * .55)
    rgb = lay(rgb, (.70, .56, .36), spots(pit, .035) * .60)
    flour = step(.15, 1.1, drift + .55 * grain)
    rgb = lay(rgb, (.965, .95, .905), flour * .80)
    height = .5 + .14 * lump + .10 * strokes + .05 * fine + .20 * spots(bubble, .05) - .35 * spots(pit, .035) + .10 * flour * grain
    save("dough", np.clip(rgb, 0, 1), .62 + .25 * flour, None, height, 3.0, size=256)


def skin():
    """Over the colour of any fruit, vegetable or cheese: it is nowhere quite the same, with paler freckles and small bruises, and faint streaks."""
    b = Brush("skin 1", 384)
    cloud, blotch, streak, fine = b.noise(4), b.noise(11, (1, 1), .5), b.noise(10, (1, 6), .5), b.noise(70, (1, 1), .4)
    t = .87 + .045 * cloud + .055 * blotch + .045 * streak + .02 * fine
    rgb = np.stack([t, t * (.985 + .02 * cloud), t * (.96 + .03 * blotch)], -1)
    spots = lambda n, much: step(*np.quantile(n, (1 - much, 1 - much * .4)), n)
    freckle, bruise = spots(b.noise(44, (1, 1), .3), .05), spots(b.noise(15, (1, 1), .4), .06)
    rgb = lay(rgb, (.99, .97, .88), freckle * .45)
    rgb = lay(rgb, rgb * .74, bruise * .55)
    save("skin", np.clip(rgb, 0, 1), .30 + .07 * blotch + .10 * bruise + .04 * fine, None, .5 + .12 * blotch + .06 * fine - .10 * bruise, 1.2, size=256)


def crumb():
    """Anything baked: browned in patches, with an open, crumbly top that catches the light."""
    b = Brush("crumb 1", 384)
    cloud, brown, grain, fine = b.noise(5), b.noise(13, (1, 1), .6), b.noise(46, (1, 1), .5), b.noise(130, (1, 1), .4)
    t = .88 + .05 * cloud + .05 * grain + .035 * fine
    rgb = np.stack([t, t * .985, t * .955], -1)
    spots = lambda n, much: step(*np.quantile(n, (1 - much, 1 - much * .4)), n)
    toast, pore = step(.2, 1.7, brown), spots(b.noise(40, (1, 1), .3), .10)
    rgb = lay(rgb, rgb * np.array([.80, .68, .52]), toast * .75)
    rgb = lay(rgb, rgb * np.array([.66, .56, .46]), pore * .75)
    save("crumb", np.clip(rgb, 0, 1), .74 + .08 * fine, None, .5 + .16 * grain + .08 * fine - .32 * pore, 2.6, size=256)


ALL = (stone, tiles, checks, frost, dough, skin, crumb)
if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for paint in ALL:
        if not only or paint.__name__ in only:
            paint()
            print("painted", paint.__name__, flush=True)
