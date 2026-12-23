"""Paint the shed's concrete floor.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/garage/make_floor.py
    ... -- tile      only the concrete itself        ... -- wear      only what has happened to it

It writes, into textures/:
    concrete.png, -nrm, -orm   a 2.1 m tile of worn, trowelled concrete, about 1000 pixels a metre
    floor-wear.png             the whole floor once (x left to right, y bottom to top), 230 pixels a metre:
                               red = oil and grease soaked in, green = pale dust and scuffing, blue = tyre rubber and soil
    floor-cracks.png           red = distance to the nearest crack (0.5 is on it), green = how open it is
The game lays the wear over the tile and breaks its edges up with the tile's own grain (src/garage/floor-look.ts), so
the marks stay crisp however close the camera is. The saw-cut joints are drawn there too.
"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from make_surface_textures import Brush, half, lay, step, write      # noqa: E402

FLOOR = (8.4, 6.4)                  # metres, centred on the origin: FLOOR_X, FLOOR_Y in build_garage_blend.py
WEAR = (2400, 1829)            # pixels across the whole floor


def relief(name, h, tall):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * tall
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / 2 * tall
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    write(name, n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5)


def tile():
    b = Brush("concrete floor 2", 2048)
    cloud = .6 * b.noise(5, rough=1.1) + .4 * b.noise(17, rough=1.0)
    # Lumps on their own look like cotton wool: most of a slab's variation has a grain to it at every size.
    mottle = .40 * b.noise(70, rough=.7) + .75 * b.noise(520, rough=.80)
    way = step(-.4, .4, b.noise(4))
    drag = b.noise(300, (9, 1), .55) * way + b.noise(300, (1, 8), .55) * (1 - way)
    # Where the surface dried at a different speed it stays a shade darker, with an edge you can follow.
    cure = step(.18, .30, b.noise(9, rough=.9) + .30 * b.noise(260, rough=.7)) + .6 * step(.42, .50, b.noise(17, rough=.9) + .24 * b.noise(320, rough=.6))
    specks = b.dots(5200, (.00018, .00050)) * np.sign(b.noise(420, rough=.1))
    sand = b.noise(620, rough=.05)
    # The steel trowel: broad, faint arcs, some burnished dark, some dragged pale.
    arcs = np.zeros((b.s, b.s))
    for _ in range(44):
        r, cx, cy = b.rng.uniform(.18, .42), b.rng.random(), b.rng.random()
        dx = (b.x - cx + .5) % 1 - .5
        dy = (b.y - cy + .5) % 1 - .5
        d = np.hypot(dx, dy) - r
        turn = np.cos(np.arctan2(dy, dx) - b.rng.uniform(0, 6.3))
        arcs += b.rng.choice([-1, 1]) * np.exp(-(d / b.rng.uniform(.002, .011)) ** 2) * step(.45, .95, turn)
    arcs = np.clip(arcs, -1.4, 1.4) * step(-.7, .5, b.noise(40))
    # Scuffs: everything that was ever dragged over it. Long fine ones, short nicks, and rubbed patches.
    busy = step(-.35, .8, b.noise(5) + .4 * b.noise(20))
    long = b.scratches(420, (.03, .34), width=.7, bend=.25) * (.25 + .75 * busy)
    fine = b.scratches(2600, (.006, .05), width=.5, bend=.5) * (.15 + .85 * busy)
    nicks = b.dots(190, (.0002, .0008)) * step(.0, .9, b.noise(60) + busy - .5)
    rub = step(.45, 1.1, b.noise(9) + .75 * b.noise(150, (6, 1), .5)) * .8
    dark = b.scratches(34, (.01, .07), width=2.2, bend=.2)
    # Pinholes and pits where the skin has popped off a grain of sand.
    # They keep company: a patch of the slab has a rash of them, and most of it has none.
    rash = step(.35, 1.1, b.noise(7) + .3 * b.noise(40))
    pits = b.dots(900, (.00016, .00055)) * rash
    pops = b.dots(9, (.0008, .0019)) * step(-.6, .1, b.noise(300))
    soft = b.blur(pits + pops, 3) * 2.2

    tone = .535 + .034 * cloud + .040 * mottle + .034 * sand + .026 * arcs + .024 * drag - .030 * cure + .055 * specks
    tone += .045 * long + .034 * fine + .040 * rub
    tone -= .10 * dark * (.5 + .5 * b.noise(300)) + .05 * np.clip(soft, 0, 1)
    warm = .5 + .5 * b.noise(4)
    rgb = tone[..., None] * (np.array((1.00, .985, .945)) * warm[..., None] + np.array((.985, .985, .955)) * (1 - warm[..., None]))
    rgb = lay(rgb, (.70, .69, .65), nicks * .55)
    rgb = lay(rgb, (.17, .16, .145), np.clip(pits + pops * .7, 0, 1) * .8)
    write("concrete", rgb)
    height = .5 + .06 * cloud + .14 * mottle + .11 * sand + .05 * drag - .16 * long - .10 * fine - .55 * pits - .6 * pops - .1 * nicks
    relief("concrete-nrm", half(height), 1.9)
    rough = .60 + .07 * mottle + .05 * sand + .16 * long + .10 * rub - .10 * np.clip(-arcs, 0, 1) - .05 * cure + .2 * pops
    rough = half(half(rough))
    write("concrete-orm", np.stack([np.ones_like(rough), np.clip(rough, .3, 1), np.zeros_like(rough)], -1))


class Whole:
    """The whole floor, in metres."""

    def __init__(self, size=WEAR):
        w, h = size
        self.size = size
        self.b = Brush("floor wear", max(2048, round(size[0] * 16 / 15)))
        self.rng = np.random.default_rng(77)
        x = (np.arange(w) + .5) / w * FLOOR[0] - FLOOR[0] / 2
        y = FLOOR[1] / 2 - (np.arange(h) + .5) / h * FLOOR[1]
        self.x, self.y = np.meshgrid(x, y)

    def noise(self, per_metre, stretch=(1, 1), rough=1.0):
        w, h = self.size
        return self.b.noise(per_metre * 8.9, stretch, rough)[:h, :w]

    def blob(self, x, y, r, stretch=1.0, turn=0.0):
        """1 in the middle, .5 at r, falling away."""
        dx, dy = self.x - x, self.y - y
        u, v = dx * math.cos(turn) + dy * math.sin(turn), -dx * math.sin(turn) + dy * math.cos(turn)
        return np.exp(-.693 * ((u / stretch) ** 2 + v ** 2) / r ** 2)

    def line(self, ax, ay, bx, by):
        """Distance to a line from a to b, and how far along it."""
        dx, dy = bx - ax, by - ay
        t = np.clip(((self.x - ax) * dx + (self.y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        return np.hypot(self.x - ax - t * dx, self.y - ay - t * dy), t

    def ring(self, x, y, r, width):
        return np.exp(-((np.hypot(self.x - x, self.y - y) - r) / width) ** 2)


def wear():
    f = Whole()
    n1, n4, n12, n40 = f.noise(1.1), f.noise(4), f.noise(12), f.noise(40, rough=.6)
    ragged = .30 * n4 + .22 * n12 + .15 * n40

    # ---- oil and grease
    oil = np.zeros_like(f.x)
    add = lambda m: np.maximum(oil, m, out=oil)
    # Where cars have dripped for years. A drip soaks in as a spot with a clear edge and a darker rim; hundreds of them, of
    # every age, run together in the middle and thin out into single spots, over a faint wide bloom.
    nx, ny = f.x.shape[1], f.x.shape[0]

    def spot(x, y, r, k):
        """One drip, worked out only on the few pixels it touches."""
        px, py, reach = (x / FLOOR[0] + .5) * nx, (.5 - y / FLOOR[1]) * ny, r * 1.9 / FLOOR[0] * nx + 3
        x0, x1, y0, y1 = max(0, int(px - reach)), min(nx, int(px + reach) + 1), max(0, int(py - reach)), min(ny, int(py + reach) + 1)
        if x0 >= x1 or y0 >= y1:
            return
        here = (slice(y0, y1), slice(x0, x1))
        dx, dy = f.x[here] - x, f.y[here] - y
        lean, squash = f.rng.uniform(0, 3.14), f.rng.uniform(.78, 1)
        d = np.hypot(dx * math.cos(lean) + dy * math.sin(lean), (dy * math.cos(lean) - dx * math.sin(lean)) / squash) / r
        d = d + .16 * n12[here] + .13 * n40[here]
        soft = max(.10, .0035 / r)
        mark = k * step(1 + soft, 1 - soft, d) * (.80 + .20 * np.exp(-((d - .9) / .16) ** 2)) + .22 * k * step(1.8, .9, d)
        oil[here] = 1 - (1 - oil[here]) * (1 - np.clip(mark, 0, 1))

    for x, y, r, k, count in ((1.05, -.62, .30, .95, 210), (1.42, -.30, .15, .8, 60), (.62, -.52, .12, .7, 45), (1.75, .42, .10, .75, 40),
                              (-.35, 1.62, .13, .8, 50), (-3.05, -.95, .12, .7, 44), (2.95, 2.75, .14, .65, 40), (-2.62, -2.55, .11, .6, 36),
                              (3.75, -1.9, .22, .8, 80), (-1.35, .72, .10, .6, 34)):
        add(.30 * k * step(.10, .8, f.blob(x, y, r * 1.35, f.rng.uniform(1, 1.4), f.rng.uniform(0, 3)) + .42 * ragged))
        long, turn = f.rng.uniform(1, 1.7), f.rng.uniform(0, 3.14)
        for i in range(count):
            u, v = f.rng.normal(0, .62) * r * long, f.rng.normal(0, .62) * r
            size = min(r * .34, .0055 * math.exp(f.rng.normal(.45, .62)))
            near = math.exp(-((u / long) ** 2 + v ** 2) / (r * r))
            spot(x + u * math.cos(turn) - v * math.sin(turn), y + u * math.sin(turn) + v * math.cos(turn), size * (.7 + .7 * near),
                 k * f.rng.uniform(.18, .55) * (.6 + .5 * near))
        for _ in range(max(2, count // 30)):     # and the few big ones that made a puddle
            spot(x + f.rng.normal(0, .3) * r, y + f.rng.normal(0, .3) * r, r * f.rng.uniform(.22, .42), k * f.rng.uniform(.35, .7))
    # Soaked in round the wet slicks, which the cars slide on (OilSlick and OilStain in build_garage_blend.py).
    for x, y, r in ((3.03, .19, .095), (2.57, 1.165, .085), (-2.7, 2.5, .09), (-3.15, 2.85, .12), (-2.9, 2.62, .05), (-2.55, 1.6, .07)):
        add(.92 * step(.33, .62, f.blob(x, y, r * 1.28) + .22 * ragged))
        add(.40 * step(.12, .7, f.blob(x, y, r * 2.2) + .45 * ragged))
    # Drips: trails from a leaking can, and strays anywhere.
    for (ax, ay, bx, by, count) in ((-2.8, -.35, -2.2, -1.5, 26), (1.1, -.6, 2.7, .1, 30), (2.6, 1.1, 3.1, .3, 16), (-3.3, 2.4, -2.4, 1.2, 22)):
        for _ in range(count):
            t = f.rng.random()
            r = f.rng.uniform(.004, .013)
            add(f.rng.uniform(.5, .95) * step(.35, .65, f.blob(ax + (bx - ax) * t + f.rng.normal(0, .07), ay + (by - ay) * t + f.rng.normal(0, .07), r)))
    for _ in range(64):
        r = f.rng.uniform(.003, .009)
        x, y = f.rng.uniform(-4.1, 4.1), f.rng.uniform(-3.1, 3.1)
        add(f.rng.uniform(.3, .8) * step(.35, .65, f.blob(x, y, r)))
    # Rings where tins and the drum have stood.
    for x, y, r in ((3.62, -1.55, .29), (-1.1, -2.62, .082), (-.98, -2.55, .082), (.9, 2.75, .082), (-3.55, .55, .14), (2.05, -2.2, .11)):
        add(.6 * f.ring(x, y, r, .006) * step(-.5, .5, n12) * step(-.8, .3, n4))
    oil *= .86 + .14 * n40

    # ---- pale: dust that the broom leaves along the walls, wear on the ways walked, efflorescence, plaster, sawdust
    wall = np.minimum(np.minimum(f.x + 4.2, 4.2 - f.x), np.minimum(f.y + 3.2, 3.2 - f.y))
    pale = .80 * np.exp(-wall / .16) + .35 * np.exp(-wall / .5)
    pale = pale * (.7 + .5 * n12) + .10 * n40 * np.exp(-wall / .4)
    pale = np.maximum(pale, .62 * step(.30, 1.05, n1 + .55 * n12 + .2 * n40))
    for x, y, r, k in ((1.72, 2.05, .34, .9), (1.45, 2.65, .3, .7), (-3.3, -2.2, .3, .5), (2.05, -.15, .22, .5), (-.2, -1.45, .4, .5), (3.6, 1.1, .3, .55)):
        pale = np.maximum(pale, k * step(.15, .9, f.blob(x, y, r, 1.5, f.rng.uniform(0, 3)) + .7 * ragged))
    swept = f.noise(26, (9, 1), .5)           # the broom's strokes
    pale = pale * (.86 + .22 * swept)

    # ---- brown and black: the car's tyres in from the door, soil by the mower, rust under steel
    rubber = np.zeros_like(f.x)
    tread = .5 + .5 * np.sin(2 * np.pi * f.x / .034 + 2.2 * np.sin(2 * np.pi * f.y / .036))
    for y0, bend, k in ((-1.32, .10, .62), (.20, .10, .55), (-1.18, -.05, .4), (.34, -.05, .36)):
        d = f.y - y0 - bend * np.sin((f.x + 4.2) * .55)
        band = step(.098, .080, np.abs(d)) * (1 - .55 * step(.012, .004, np.abs(np.abs(d) - .035)))
        run = step(2.3, .3, f.x) * step(-.75, .5, n1 + .7 * n4)
        rubber = np.maximum(rubber, k * band * run * (.45 + .55 * step(.25, .7, tread + .3 * n12)) * (.72 + .4 * n12))
    for x, y, r, k in ((.05, -2.35, .55, .75), (-1.55, -2.72, .30, .8), (-1.9, -2.6, .22, .55), (.55, -1.95, .24, .6), (-3.85, .9, .4, .5)):
        rubber = np.maximum(rubber, k * step(.22, 1.0, f.blob(x, y, r, 1.4, f.rng.uniform(0, 3)) + .85 * ragged))
    # Trodden in: the way people walk, from the door to the bench and across to the wall, a shade browner than the rest.
    for walk, wide, k in ((((-4.2, -.45), (-2.6, -.15), (-1.0, .55), (.2, 1.35), (.7, 1.95)), .30, .46), (((-.6, .75), (1.2, .55), (2.6, .75), (4.2, 1.2)), .24, .38)):
        trod = np.zeros_like(f.x)
        for a, b in zip(walk, walk[1:]):
            trod = np.maximum(trod, np.exp(-(f.line(*a, *b)[0] / wide) ** 2))
        rubber = np.maximum(rubber, k * trod * np.clip(.72 + .30 * n4 + .22 * n12 + .18 * n40, 0, 1.2))
        pale *= 1 - .55 * trod
    crumbs = f.noise(75, rough=.1)
    rubber = np.maximum(rubber, .85 * step(.72, .95, crumbs + .75 * f.blob(.1, -2.35, .8, 1.5) + .5 * f.blob(-1.6, -2.7, .4) - .25))
    for _ in range(20):                       # black skids left by boots and trolleys
        x, y, a = f.rng.uniform(-3.8, 3.8), f.rng.uniform(-2.8, 2.6), f.rng.uniform(0, 3.14)
        long = f.rng.uniform(.03, .13)
        d, t = f.line(x, y, x + long * math.cos(a), y + long * math.sin(a))
        rubber = np.maximum(rubber, f.rng.uniform(.35, .8) * step(.007, .002, d) * step(0, .25, t) * step(1, .5, t) * (.7 + .5 * n40))
    write("floor-wear", np.clip(np.stack([oil, pale, rubber], -1), 0, 1))

    # ---- cracks: each wanders from a joint or a corner and forks. Slabs are 2.1 m, split at multiples of 2.1.
    w, h = 1024, 780
    c = Whole((w, h))
    dist, open_ = np.full((h, w), 1.0), np.zeros((h, w))

    def crack(x, y, a, steps, wide, forks):
        home = (math.floor(x / 2.1), math.floor(y / 2.1))
        for i in range(steps):
            a += c.rng.normal(0, .30)
            a = .94 * a + .06 * start_a[0]
            nx, ny = x + .028 * math.cos(a), y + .028 * math.sin(a)
            if (math.floor(nx / 2.1), math.floor(ny / 2.1)) != home or abs(nx) > 4.2 or abs(ny) > 3.2:
                return
            near = (np.abs(c.x[0] - x) < .12), (np.abs(c.y[:, 0] - y) < .12)
            ix, iy = np.flatnonzero(near[0]), np.flatnonzero(near[1])
            if len(ix) and len(iy):
                sx, sy = slice(ix[0], ix[-1] + 1), slice(iy[0], iy[-1] + 1)
                dx, dy = nx - x, ny - y
                t = np.clip(((c.x[sy, sx] - x) * dx + (c.y[sy, sx] - y) * dy) / (dx * dx + dy * dy), 0, 1)
                d = np.hypot(c.x[sy, sx] - x - t * dx, c.y[sy, sx] - y - t * dy)
                closer = d < dist[sy, sx]
                dist[sy, sx][closer] = d[closer]
                open_[sy, sx][closer] = wide * (1 - i / steps) ** .6
            x, y = nx, ny
            if forks and c.rng.random() < .045:
                keep = start_a[0]
                start_a[0] = a + c.rng.choice([-1, 1]) * c.rng.uniform(.5, 1.1)
                crack(x, y, start_a[0], int(steps * c.rng.uniform(.2, .45)), wide * .6, forks - 1)
                start_a[0] = keep

    start_a = [0]
    for x, y, a, steps, wide in ((.02, -.9, .35, 62, 1.0), (2.12, 1.9, 2.2, 50, .8), (-2.08, 1.3, -.7, 60, .95), (-2.12, -1.1, 2.6, 46, .7),
                                 (3.4, -2.08, 1.9, 40, .8), (-4.1, -2.4, .3, 44, .6), (.9, 2.08, -1.2, 40, .65), (2.15, .8, -.4, 44, .7),
                                 (-1.2, -.02, -1.9, 48, .75), (-3.2, 2.12, .8, 36, .6)):
        start_a[0] = a
        crack(x, y, a, steps, wide, 2)
    # Within 4 cm of a crack: .5 on it, 1 at 4 cm.
    write("floor-cracks", np.stack([.5 + .5 * np.clip(dist / .04, 0, 1), c.b.blur(np.pad(open_, ((0, 2048 - h), (0, 2048 - w))), 2)[:h, :w], np.zeros_like(dist)], -1))


if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["tile", "wear"]
    for name in wanted:
        {"tile": tile, "wear": wear}[name]()
        print("Painted", name, flush=True)
