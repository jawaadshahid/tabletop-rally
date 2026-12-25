"""Paint the Bathroom's own surfaces into art/bathroom/textures, with the Garage Shed's brushes. Run headless:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/bathroom/make_textures.py
    ... -- tiles terry          only those
Same layout as the garage's pictures: <name>.png colour, -orm.png roughness and metal, -nrm.png relief."""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "garage"))
import make_surface_textures as kit                                    # noqa: E402
from make_surface_textures import Brush, lay, save, step              # noqa: E402

kit.TEX = os.path.join(HERE, "textures")


def laid(b, across, up, joint, shift=0.0):
    """Tiles in rows: how far each spot is from its tile's edge (in tiles), a number for each tile, and the joints (0 to 1)."""
    row = np.floor(b.y * up).astype(int)
    u = (b.x * across + shift * (row % 2)) % across
    col, fu, fv = np.floor(u).astype(int), u % 1, (b.y * up) % 1
    edge = np.minimum(np.minimum(fu, 1 - fu) / across, np.minimum(fv, 1 - fv) / up)
    return edge, row * across + col, 1 - step(joint * .55, joint * 1.15, edge + .0004 * b.noise(60)), fu, fv


def tiles():
    """Hand-glazed wall tiles, each a little different in colour and not quite flat. 60 cm across: tiles of 15 by 7.5."""
    b = Brush("bathroom tiles", 1024)
    edge, own, joint, fu, fv = laid(b, 4, 8, .0026, .5)
    rand = lambda low, high: b.rng.uniform(low, high, 64)[own]
    pool = .5 * b.noise(9) + .5 * b.noise(22)
    g = .90 + rand(-.055, .035) + .022 * pool - .05 * (1 - step(0, .012, edge))
    c = np.stack([g * (.965 + rand(-.02, .02)), g, g * (.985 + rand(-.015, .015))], -1)
    c = lay(c, (.70, .69, .655), joint)
    h = step(.001, .012, edge) + .10 * pool + rand(-.12, .12) * (fu - .5) + rand(-.12, .12) * (fv - .5)
    save("tiles", c, .10 + .06 * np.abs(pool) + .72 * joint, None, h * (1 - joint), 5.0)


def floor():
    """Porcelain hexagons, 12 cm wide, matt and stone-like, in three close shades of warm grey that drift from one to the
    next, with thin joints. 1.2 m across, so that it takes a while to come round again."""
    b = Brush("bathroom floor, porcelain", 2048)
    across, up = 10, 12                                                  # a hexagon's rows are .866 of its width apart
    first, second, own = np.full((b.s, b.s), 9.), np.full((b.s, b.s), 9.), np.zeros((b.s, b.s), int)
    for row in range(up):
        for col in range(across):
            dx, dy = np.abs(b.x - (col + .5 * (row % 2) + .25) / across), np.abs(b.y - (row + .5) / up)
            d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy) * (up / across) * .866)
            near = d < first
            second = np.where(near, first, np.minimum(second, d))
            own, first = np.where(near, row * across + col, own), np.where(near, d, first)
    n, gap = across * up, second - first
    joint = 1 - step(.0016, .0034, gap + .0003 * b.noise(120))
    # Which shade each one is: neighbours lean the same way, with a few strays.
    drift = b.noise(3)
    spots = [((c + .5 * (r % 2) + .25) / across % 1, (r + .5) / up) for r in range(up) for c in range(across)]
    lean = np.array([drift[int(v * b.s), int(u * b.s)] for u, v in spots]) + b.rng.uniform(-.55, .55, n)
    rank = lean.argsort().argsort() / n
    shade = np.select([rank < .16, rank < .46], [.775, .865], .94) + b.rng.uniform(-.012, .012, n)
    warm = b.rng.uniform(-.003, .007, n)
    # Each is cut from another part of the stone: soft clouds, a fine grain and a few pale flecks.
    cloud, dx, dy = .6 * b.noise(9) + .4 * b.noise(26), b.rng.integers(0, b.s, n)[own], b.rng.integers(0, b.s, n)[own]
    rows, cols = np.mgrid[0:b.s, 0:b.s]
    cloud = cloud[(rows + dy) % b.s, (cols + dx) % b.s]
    grain = b.noise(420, rough=.25)
    g = shade[own] * (.93 + .032 * cloud + .012 * grain + .03 * step(.75, 1.1, grain))
    g = g * (1 - .035 * (1 - step(.002, .009, gap)))
    c = np.stack([g * (1 + warm[own]), g, g * (.985 - warm[own])], -1)
    c = lay(c, (.60, .59, .57), joint)
    save("floor", c, .46 + .05 * cloud + .4 * joint, None, step(.0012, .006, gap) + .03 * grain, 3.0, size=1024)


def terry():
    """Towelling: rows of little loops, pressed this way and that. 16 cm across."""
    b = Brush("terry", 1024)
    n = 74
    row = b.y * n + .30 * b.noise(26)
    lean = b.x * n + .5 * (np.floor(row) % 2) + .34 * b.noise(40)
    loop = np.abs(np.sin(np.pi * row)) ** .7 * (.45 + .55 * np.abs(np.sin(np.pi * lean)) ** .8)
    fluff, nap = b.noise(300, rough=.4), b.noise(7)
    g = .60 + .30 * loop + .06 * nap + .06 * fluff
    save("terry", np.stack([g, g, g], -1), .97 + 0 * g, None, loop + .20 * fluff + .25 * nap, 3.4)


def froth():
    """The skin of a heap of bath foam: bubbles of every size packed together. 12 cm across."""
    b = Brush("froth", 1024)
    h, rim = np.zeros((b.s, b.s)), np.zeros((b.s, b.s))
    for count, low, high in ((90, .020, .034), (700, .009, .017), (4200, .004, .0075)):
        for _ in range(count):
            r, cx, cy = b.rng.uniform(low, high), b.rng.random(), b.rng.random()
            reach = int(r * b.s) + 2
            px, py = (np.arange(int(c * b.s) - reach, int(c * b.s) + reach + 1) for c in (cx, cy))
            d = np.hypot(px[None, :] / b.s - cx, py[:, None] / b.s - cy) / r
            here, dome = np.ix_(py % b.s, px % b.s), np.sqrt(np.clip(1 - d * d, 0, 1)) * r / .034
            over = dome > h[here]
            h[here] = np.where(over, dome, h[here])
            rim[here] = np.where(over, step(.70, .97, d) * (d < 1), rim[here])
    g = .945 - .10 * rim + .035 * h + .015 * b.noise(20)
    c = np.stack([g * .985, g * .998, g * 1.005], -1)
    save("froth", c, .30 + .30 * rim, None, h * 1.5, 7.0)


def terrazzo():
    """Chips of coloured stone in a pale polished ground. 40 cm across."""
    b = Brush("terrazzo", 1024)
    ground = .93 + .02 * b.noise(30) + .012 * b.noise(200, rough=.4)
    c = np.stack([ground, ground * .985, ground * .955], -1)
    chips = ((.86, .52, .42), (.36, .60, .60), (.93, .76, .42), (.62, .60, .58), (.98, .97, .95), (.30, .40, .52))
    taken = np.zeros((b.s, b.s))
    for count, low, high in ((60, .013, .024), (260, .006, .012), (900, .0022, .005)):
        for i in range(count):
            r, cx, cy, turn = b.rng.uniform(low, high), b.rng.random(), b.rng.random(), b.rng.uniform(0, 6.28)
            reach = int(r * b.s * 1.5) + 2
            px, py = (np.arange(int(v * b.s) - reach, int(v * b.s) + reach + 1) for v in (cx, cy))
            dx, dy = px[None, :] / b.s - cx, py[:, None] / b.s - cy
            # A chip is what a few straight breaks leave.
            sides = b.rng.integers(4, 7)
            away = np.max([(dx * np.cos(a) + dy * np.sin(a)) / f for a, f in ((turn + k * 6.283 / sides + b.rng.uniform(-.3, .3), b.rng.uniform(.62, 1.15)) for k in range(sides))], axis=0)
            here, inside = np.ix_(py % b.s, px % b.s), 1 - step(r - .0012, r, away)
            inside = inside * (taken[here] < .1)
            shade = np.array(chips[int(b.rng.integers(len(chips)))]) * b.rng.uniform(.9, 1.06)
            c[here] = lay(c[here], tuple(shade), inside)
            taken[here] = np.maximum(taken[here], inside)
    save("terrazzo", np.clip(c, 0, 1), .20 + .05 * np.abs(b.noise(60)), None, .5 + .02 * b.noise(20), .5)


def quilt():
    """Soft paper with little diamonds pressed into it. 12 cm across."""
    b = Brush("quilt", 512)
    n = 8
    u, v = (b.x + b.y) * n % 1, (b.x - b.y) * n % 1
    line = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    puff = step(0, .34, line) + .10 * b.noise(120, rough=.4)
    g = .90 + .07 * step(0, .2, line) + .012 * b.noise(160, rough=.4)
    save("quilt", np.stack([g, g, g * .99], -1), .95 + 0 * g, None, puff, 4.0)


ALL = (tiles, floor, terry, froth, terrazzo, quilt)
if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for paint in ALL:
        if not only or paint.__name__ in only:
            paint()
            print("painted", paint.__name__, flush=True)
