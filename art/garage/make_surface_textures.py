"""Paint the worn, realistic surface textures used all over the Garage Shed.

Run headless; it writes PNGs into textures/ and changes no .blend file:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/garage/make_surface_textures.py
    ... -- bench ply          only those surfaces (several runs can go side by side)

Every surface is up to three tileable pictures:
    <name>.png       colour, with the grime, scratches and dark crevices painted in
    <name>-orm.png   green = roughness, blue = metal (the glTF layout), so worn spots shine differently
    <name>-nrm.png   surface relief (an OpenGL normal map)
surfaces.py says which material uses which, and wires them up.
Long features (wood grain, brush marks) run along U, left to right in the picture.
"""
import os
import sys
import zlib

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "textures")


# ------------------------------------------------------------------ helpers
class Brush:
    """Tileable noise and marks at one picture size, seeded by the surface's name."""

    def __init__(self, name, size):
        self.s = size
        self.rng = np.random.default_rng(zlib.crc32(name.encode()))
        self.f = np.fft.fftfreq(size) * size
        self.y, self.x = np.mgrid[0:size, 0:size] / size

    def noise(self, detail, stretch=(1, 1), rough=1.0):
        """Noise in about [-1, 1], features down to 1/detail of the tile, drawn out by `stretch` along U, V."""
        fx, fy = self.f[None, :] * stretch[0], self.f[:, None] * stretch[1]
        r = np.sqrt(fx * fx + fy * fy)
        r[0, 0] = 1
        amp = np.exp(-(r / detail) ** 2) / np.maximum(r, 1) ** rough
        amp[0, 0] = 0
        out = np.real(np.fft.ifft2(np.fft.fft2(self.rng.standard_normal((self.s, self.s))) * amp))
        return np.clip(out / (2.6 * out.std() + 1e-9), -1.3, 1.3)

    def blur(self, a, px):
        f = np.fft.fftfreq(self.s)
        g = np.exp(-2 * (np.pi * px) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
        return np.real(np.fft.ifft2(np.fft.fft2(a) * g))

    def scratches(self, count, length=(.05, .4), angle=(0, np.pi), width=.7, bend=.15):
        """Fine lines, 0..1, each with its own strength and fading at the ends."""
        s, out = self.s, np.zeros((self.s, self.s))
        for _ in range(count):
            n = int(self.rng.uniform(*length) * s * 1.5) + 2
            t = np.linspace(0, 1, n)
            a = self.rng.uniform(*angle) + self.rng.uniform(-bend, bend) * t
            step = 1 / 1.5
            x = self.rng.uniform(0, s) + np.cumsum(np.cos(a)) * step
            y = self.rng.uniform(0, s) + np.cumsum(np.sin(a)) * step
            v = self.rng.uniform(.25, 1) * np.minimum(1, np.minimum(t, 1 - t) * 8)
            ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
            fx, fy = x - ix, y - iy
            for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
                np.maximum.at(out, ((iy + dy) % s, (ix + dx) % s), v * w)
        if width > .7:
            out = np.clip(self.blur(out, width) * 2.2 * width, 0, 1)
        return out

    def dots(self, count, radius):
        """Round spots, 0..1, radius in tile fractions (low, high). Returns coverage."""
        out = np.zeros((self.s, self.s))
        for _ in range(count):
            r = self.rng.uniform(*radius)
            cx, cy = self.rng.random(), self.rng.random()
            reach = int(r * self.s) + 2             # only the pixels the spot can touch, wrapped round the edges
            px = np.arange(int(cx * self.s) - reach, int(cx * self.s) + reach + 1)
            py = np.arange(int(cy * self.s) - reach, int(cy * self.s) + reach + 1)
            d = np.hypot(px[None, :] / self.s - cx, py[:, None] / self.s - cy)
            here = np.ix_(py % self.s, px % self.s)
            out[here] = np.maximum(out[here], np.clip((r - d) * self.s + .5, 0, 1))
        return out


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ramp(t, *stops):
    """Colour ramp over t in 0..1 through evenly spaced sRGB stops."""
    pos = np.linspace(0, 1, len(stops))
    return np.stack([np.interp(t, pos, [c[i] for c in stops]) for i in range(3)], -1)


def lay(base, colour, mask):
    m = np.clip(mask, 0, 1)[..., None]
    return base * (1 - m) + np.asarray(colour, float) * m


def cavity(b, h, px, amount):
    """Darkening for the low spots of a height field."""
    return 1 - amount * np.clip((b.blur(h, px) - h), 0, 1)


def write(name, rgb):
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    if name.endswith(("-orm", "-nrm")):
        img.colorspace_settings.name = "Non-Color"
    px = np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1))], 2)
    img.pixels.foreach_set(px[::-1].astype(np.float32).ravel())
    img.filepath_raw = os.path.join(TEX, name + ".png")
    img.file_format = "PNG"
    img.save()


def half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


FINE = {"griptape", "alloy", "rubber", "fabric", "plastic", "sponge", "enamel", "wet-paint", "masking", "rust-paint"}


def save(name, rgb=None, rough=None, metal=None, height=None, relief=1.0, size=None):
    """Smooth metal has no height: packed small, a nearly flat relief comes out in blocks, and metal shows every one.
    relief: how many pixels tall a height of 1 stands. Roughness and relief are kept at 512, or 256 for the
    fine-grained surfaces in FINE, whose noisy relief would otherwise be half the download."""
    size = size or (256 if name in FINE else 512)
    if rgb is not None:
        write(name, rgb)
    if rough is not None:
        metal = np.zeros_like(rough) if metal is None else metal * np.ones_like(rough)
        while rough.shape[0] > size:
            rough, metal = half(rough), half(metal)
        write(name + "-orm", np.stack([np.ones_like(rough), np.clip(rough, .05, 1), np.clip(metal, 0, 1)], -1))
    if height is not None:
        while height.shape[0] > size:
            height, relief = half(height), relief / 2
        dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * relief
        dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / 2 * relief   # rows run down, V runs up
        n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
        write(name + "-nrm", n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5)


# --------------------------------------------------------------------- wood
def wood(b, boards, dark, mid, light, rings=9, knots=2, sway=.55, checks=0, figure=.62, heart=.4):
    """Sawn boards with the grain along U: a slice through the rings of a tree. The rings are worked out first, and the
    fibres and pores are then drawn along them, so they bend round the arches and the knots as in real wood. figure: how
    dark the late wood of each ring is. heart: the share of boards that show arches. Returns colour, height (0..1), the gap mask and the soft wood (1) between the hard
    dark rings (0), which is where dirt settles and what wears away first."""
    s = b.s
    rgb, height, gap, soft = np.zeros((s, s, 3)), np.zeros((s, s)), np.zeros((s, s)), np.zeros((s, s))
    drift, wobble, waver = b.noise(3, (2, .3), .6), b.noise(22, (7, 1), .8), b.noise(90, (16, 1), .6)
    fibre, fine, pores = b.noise(300, (26, 1), .2), b.noise(480, (40, 1), .1), b.noise(420, (16, 1), .1)
    split = b.scratches(checks, (.04, .30), (-.012, .012), width=.8, bend=.03) if checks else np.zeros((s, s))
    across = np.arange(s)[None, :] * np.ones((s, 1), int)
    for k in range(boards):
        lo, hi = round(k * s / boards), round((k + 1) * s / boards)
        roll = b.rng.integers(0, s)
        v = np.linspace(0, 1, hi - lo, endpoint=False)[:, None]
        field = lambda a: np.roll(a, roll, 1)[lo:hi]
        u = b.x[lo:hi]
        # A tree tapers, so a flat-sawn board leaves its rings one by one: long pointed arches up the middle, close lines
        # at the sides. Most of the tile climbs through the rings; a short steep stretch comes back, so it can repeat.
        way = (u + b.rng.random()) % 1
        climb = np.where(way < .8, way / .8, (1 - way) / .2)
        climb = climb * climb * (3 - 2 * climb)
        # Only some boards come from the middle of the log. The rest are cut to one side, and show long, nearly straight lines.
        side = b.rng.random()
        centre = (b.rng.uniform(.15, .85) if side < heart else b.rng.choice([-1, 1]) * b.rng.uniform(.62, 1.3) + .5) + .07 * field(drift)
        deep = .10 + sway * (.25 + .9 * climb)
        q = rings * np.sqrt((v - centre) ** 2 + deep ** 2) + .30 * field(wobble) + .05 * field(waver)
        knot_dark = np.zeros_like(u)
        for _ in range(b.rng.poisson(knots)):
            ku, kv, kr = b.rng.random(), b.rng.uniform(.2, .8), b.rng.uniform(.005, .014)
            du = np.abs(u - ku); du = np.minimum(du, 1 - du)
            d = np.hypot(du / 1.7, (v - kv) / boards) / kr
            q = q + 1.9 * np.exp(-(d / 2.4) ** 2)          # the grain flows round it
            knot_dark = np.maximum(knot_dark, .85 * np.exp(-(d / .95) ** 4) + .45 * np.exp(-((d - 1.1) / .22) ** 2))
        saw = q % 1.0
        # No two years alike: each ring has its own darkness and its own share of late wood.
        years = np.random.default_rng(int(b.rng.integers(1 << 30)))
        year = np.floor(q).astype(int) % 256
        strong, share = years.uniform(.35, 1, 256)[year], years.uniform(.25, .60, 256)[year]
        late = step(share, .96, saw) ** 1.5 * (1 - step(.955, 1, saw)) * strong
        # Fibres and pores, laid along the rings: the row is how far through the rings, the column how far along the board.
        row = (q * (hi - lo) / rings * 1.15).astype(int) % s
        along = lambda a: a[row, across[lo:hi]]
        t = .66 - figure * late + .10 * along(fibre) + .07 * along(fine) + .07 * field(drift) + b.rng.uniform(-.08, .08)
        c = ramp(np.clip(t, 0, 1), dark, mid, light) * b.rng.uniform(.92, 1.05)
        c = c * (1 - .15 * step(.45, 1, along(pores)))[..., None]
        c = lay(c, np.array(dark) * .5, .85 * knot_dark)
        rgb[lo:hi] = c
        soft[lo:hi] = 1 - np.clip(late + knot_dark, 0, 1)
        height[lo:hi] = .50 + .20 * late + .10 * along(fibre) - .10 * step(.45, 1, along(pores)) + .1 * knot_dark
        if boards > 1:
            edge = np.minimum(np.arange(hi - lo), np.arange(hi - lo)[::-1])[:, None] * np.ones((1, s))
            edge = edge + 1.4 * s / 1024 * field(wobble)
            gap[lo:hi] = 1 - step(0, 2.4 * s / 1024, edge)
    rgb = lay(rgb, np.array(dark) * .28, split * .85)
    height = (height - .5 * split) * (1 - gap)
    rgb = lay(rgb, np.array(dark) * .16, .95 * gap)
    return rgb, height, gap, soft


def beside(b, gap, px):
    """Fades out over about px either side of a gap or an edge: dirt and wear collect there."""
    return np.clip(b.blur(gap, px) * 3.2, 0, 1)


def bench():
    """Old workbench top: thick boards gone grey and dry, dirt in the open grain, saw cuts, burns, paint and pencil."""
    b = Brush("bench 2", 2048)
    rgb, h, gap, soft = wood(b, 6, (.33, .225, .145), (.525, .405, .285), (.665, .555, .42), rings=46, knots=.12, checks=60, figure=.40)
    # Light and dry air turn the surface grey, in long streaks; hands and sleeves keep the front boards brown.
    grey = step(-.7, .8, b.noise(9, (5, 1)) + .4 * b.noise(150, (22, 1), .4))
    rgb = lay(rgb, (.535, .495, .43), grey * .50)
    # Dirt lies in the soft wood and the pores, never as a cloud on top.
    dirt = step(-.5, 1, b.noise(8, (3, 1))) * (.35 + .65 * soft) * (.6 + .4 * b.noise(300, (14, 1), .3))
    rgb = lay(rgb, (.17, .125, .09), np.clip(dirt, 0, 1) * .36)
    rgb = lay(rgb, (.12, .085, .06), beside(b, gap, 9) * (.55 + .3 * b.noise(40, (6, 1))))
    worn = step(.20, 1.0, b.noise(6, (3, 1)) + .4 * b.noise(200, (18, 1), .3)) * (1 - soft * .5)
    rgb = lay(rgb, (.735, .63, .49), worn * .34)
    # Oil runs along the fibres: ragged streaks, not discs.
    oil = np.zeros_like(h)
    for x, y, long, wide in ((.20, .245, .085, .020), (.77, .72, .05, .012)):
        dx, dy = (b.x - x + .5) % 1 - .5, (b.y - y + .5) % 1 - .5
        oil = np.maximum(oil, step(.32, .85, np.exp(-(dx / long) ** 2 - (dy / wide) ** 2) + .34 * b.noise(260, (30, 1), .4) + .2 * b.noise(20)))
    rgb = rgb * (1 - .20 * oil)[..., None]
    cuts = b.scratches(46, (.02, .10), width=.7, bend=.02)              # saw and knife, dead straight
    fine = b.scratches(520, (.008, .07), width=.6, bend=.2)
    rgb = lay(lay(rgb, (.16, .12, .085), cuts * .55), (.80, .71, .57), fine * .36)
    busy = step(.1, .9, b.noise(5) + .3 * b.noise(30))
    dings = b.dots(70, (.0008, .0026)) * busy
    rgb = lay(rgb, (.20, .145, .10), dings * .55)
    drill = b.dots(5, (.0018, .0026))
    for colour, n in (((.80, .78, .73), 34), ((.22, .40, .30), 8), ((.66, .34, .15), 8)):
        spots = b.dots(n, (.0003, .0015)) * step(.0, .5, b.noise(4) + .3 * b.noise(30))
        rgb = lay(rgb, colour, spots * .85)
        h = h + .12 * spots
    rgb = lay(rgb, (.045, .032, .025), drill)
    h = h - .5 * cuts - .12 * fine - .4 * dings - .7 * drill
    save("bench", rgb, .74 + .10 * soft - .20 * oil - .08 * worn + .12 * gap + .05 * b.noise(80), None, h, 9, size=1024)


def timber():
    """Planed pine: battens, broom handle, shelf."""
    b = Brush("timber 2", 1024)
    rgb, h, gap, soft = wood(b, 4, (.55, .38, .215), (.745, .585, .40), (.86, .73, .545), rings=42, knots=.25, checks=14, figure=.40)
    handled = step(-.6, 1, b.noise(10, (4, 1)) + .3 * b.noise(160, (20, 1), .4))
    rgb = lay(rgb, (.50, .42, .32), handled * .34)
    marks = b.scratches(160, (.01, .10), width=.6)
    dings = b.dots(26, (.0012, .0036))
    rgb = lay(lay(rgb, (.33, .245, .165), marks * .42), (.36, .26, .17), dings * .5)
    save("timber", rgb, .64 + .12 * handled + .06 * b.noise(90), None, h - .25 * marks - .4 * dings, 4)


def lumber():
    """Framing timber left on a garage floor: one rough board a tile, weathered, dented and grubby at the arrises."""
    b = Brush("lumber", 1024)
    rgb, h, gap, soft = wood(b, 4, (.45, .325, .205), (.665, .53, .375), (.785, .675, .52), rings=32, knots=.4, checks=34, figure=.42)
    grey = step(-.8, .8, b.noise(7, (4, 1)) + .4 * b.noise(150, (20, 1), .4))
    rgb = lay(rgb, (.55, .52, .465), grey * .48)
    # The band saw's teeth: faint ripples straight across the board.
    ripple = np.clip(.5 + .5 * np.sin(2 * np.pi * (74 * b.x + .5 * b.noise(5))), 0, 1) * step(-.3, .9, b.noise(9, (2, 1)))
    rgb = rgb * (1 - .018 * ripple)[..., None]
    dirt = np.maximum(beside(b, gap, 7) * .7, step(.1, 1.1, b.noise(16, (5, 1)) + .5 * b.noise(220, (12, 1), .3)) * .5)
    rgb = lay(rgb, (.21, .165, .12), dirt * (.45 + .4 * soft))
    marks = b.scratches(190, (.008, .10), width=.7)
    dings = b.dots(38, (.0014, .0050))
    rgb = lay(lay(rgb, (.24, .18, .125), marks * .45), (.27, .20, .135), dings * .45)
    save("lumber", rgb, .82 + .06 * grey + .04 * b.noise(90), None, h - .03 * ripple - .25 * marks - .45 * dings, 6)


def ply():
    """Ply plank that cars drive up: broad figure, black tyre scuffs along it, screw heads."""
    b = Brush("ply 2", 1024)
    rgb, h, _, soft = wood(b, 1, (.53, .39, .25), (.70, .56, .39), (.80, .67, .50), rings=78, knots=.8, sway=.09, checks=12, figure=.34, heart=1)
    grime = step(-.5, 1, b.noise(9, (3, 1)) + .4 * b.noise(200, (10, 1), .4))
    rgb = lay(rgb, (.43, .375, .30), grime * .36)
    tyre = np.zeros_like(h)
    for _ in range(11):
        y0, w = b.rng.random(), b.rng.uniform(.004, .009)
        path = y0 + b.rng.uniform(-.05, .05) * np.sin(2 * np.pi * (b.x + b.rng.random()))
        d = np.abs(b.y - path % 1); d = np.minimum(d, 1 - d)
        tyre = np.maximum(tyre, np.exp(-(d / w) ** 4) * step(-.25, .8, b.noise(10, (3, 1))) * b.rng.uniform(.3, 1))
    tyre *= np.clip(.55 + .45 * b.noise(260, (3, 1), .3), 0, 1)
    rgb = lay(rgb, (.15, .135, .12), tyre * .55)
    marks = b.scratches(260, (.01, .16), (-.5, .5), width=.6)
    rgb = lay(rgb, (.36, .26, .175), marks * .42)
    save("ply", rgb, .72 + .08 * grime - .16 * tyre + .05 * b.noise(90), None, h - .3 * marks, 4)


def crate():
    """Rough-sawn pallet pine, silvered outdoors, with saw marks, nail heads and rust runs."""
    b = Brush("crate 2", 1024)
    rgb, h, gap, soft = wood(b, 5, (.40, .30, .20), (.60, .485, .355), (.725, .62, .485), rings=29, knots=.4, checks=46, figure=.44)
    grey = step(-.8, .7, b.noise(9, (4, 1)) + .5 * b.noise(150, (20, 1), .4))
    rgb = lay(rgb, (.50, .48, .435), grey * .62)
    saw = .5 + .5 * np.sin(2 * np.pi * (47 * b.x + 1.2 * b.noise(4) + .4 * b.noise(40)))
    saw = saw * step(-.2, 1.0, b.noise(7, (2, 1)) + .4 * b.noise(60))
    rgb = rgb * (1 - .012 * saw)[..., None]
    dirt = np.maximum(beside(b, gap, 8) * .8, step(.1, 1.1, b.noise(18, (5, 1)) + .5 * b.noise(240, (12, 1), .3)) * .55)
    rgb = lay(rgb, (.185, .15, .115), dirt * (.4 + .45 * soft))
    chewed = b.scratches(120, (.01, .08), width=.9)
    rgb = lay(rgb, (.70, .60, .46), chewed * .4)
    nails = b.dots(12, (.0035, .0045))
    run = np.clip(b.blur(np.maximum(nails, np.roll(nails, 6, 1)), 4) * 3, 0, 1)
    rgb = lay(lay(rgb, (.33, .18, .10), run * .55), (.33, .25, .20), nails)
    save("crate", rgb, .84 + .08 * grey + .04 * b.noise(90) - .2 * nails, .5 * nails, h - .015 * saw - .3 * nails - .2 * chewed, 7)


def pegboard():
    """Tempered hardboard: 16 x 16 holes with worn rims, drips of grime under them."""
    b = Brush("pegboard", 1024)
    c = ramp(.5 + .3 * b.noise(200) + .25 * b.noise(6), (.29, .215, .15), (.38, .29, .205), (.46, .365, .265))
    p = b.s / 16
    yy, xx = np.mgrid[0:b.s, 0:b.s]
    d = np.hypot((xx % p) - p / 2, (yy % p) - p / 2)
    hole, rim = 1 - step(6.5, 8.5, d), np.exp(-((d - 10.5) / 2.2) ** 2)
    c = lay(c, (.66, .52, .37), rim * .4 * step(-.5, .6, b.noise(12)))
    c = c * (1 + .10 * b.noise(400, rough=.1) + .05 * b.noise(60, (3, 1)))[..., None]
    c = lay(c, (.64, .52, .39), b.scratches(240, (.01, .10), width=.6) * .4)      # tools dragged off their hooks
    c = lay(c, (.21, .145, .095), b.scratches(60, (.02, .14), width=.8) * .45)
    c = lay(c, (.025, .02, .015), hole)
    save("pegboard", c, .68 + .12 * b.noise(9) + .3 * hole, None, .6 - .6 * hole + .06 * b.noise(150), 7)


# -------------------------------------------------------------- walls, door
def plaster():
    """Emulsion rolled on to render: the roller's orange peel, a few filled dents, scuffs, and dust that has settled on it."""
    b = Brush("plaster 2", 1024)
    peel = b.noise(300, rough=.0) * .75 + b.noise(150, rough=.0) * .5
    lap = b.noise(9, (.25, 2.2), .4)                             # where one stroke of the roller overlaps the last
    c = ramp(.52 + .10 * b.noise(4) + .06 * lap + .34 * peel, (.63, .61, .56), (.705, .69, .645), (.77, .76, .715))
    dust = step(-.1, 1.1, b.noise(5) + .5 * b.noise(180, rough=.7))
    c = lay(c, (.47, .43, .37), dust * .16)
    c = lay(c, (.30, .285, .27), b.scratches(14, (.01, .10), width=1.6, bend=.4) * .30)     # rubbed by whatever leant here
    c = lay(c, (.84, .83, .80), b.scratches(30, (.004, .03), width=.9) * .5)
    f = b.noise(14) + .22 * b.noise(120)
    chip = step(1.02, 1.04, f)
    c = lay(c, (.55, .53, .50), chip * .85)
    crack = b.scratches(2, (.12, .4), (1.1, 2.0), bend=1.1) * step(-.4, .3, b.noise(60))
    c = lay(c, (.36, .335, .30), crack * .6)
    h = .5 + .16 * peel + .10 * lap - .45 * chip - .3 * crack
    save("plaster", c, .80 + .05 * dust + .08 * chip, None, h, 5)


def door():
    """Ribbed steel door: ribs along U, chalky paint, run-off streaks, rust starting in the folds."""
    b = Brush("garage-door", 1024)
    rib = .5 + .5 * np.sin(2 * np.pi * 8 * b.y)
    rib = step(.12, .88, rib)
    c = ramp(.5 + .25 * b.noise(6) + .1 * b.noise(150), (.60, .615, .60), (.70, .71, .695), (.78, .785, .765))
    low = 1 - rib
    c = lay(c, (.33, .30, .26), low * (.30 + .3 * step(-.4, .8, b.noise(14, (4, 1)))))
    c = lay(c, (.40, .35, .28), step(.0, 1, b.noise(60, (1, 18), .5)) * .36)
    r = b.noise(30) + .3 * b.noise(150) + .34 * low
    rust = step(1.10, 1.22, r)
    c = lay(lay(c, (.55, .36, .20), step(.90, 1.15, r) * .5), (.36, .20, .11), rust * .85)
    dents = b.scratches(60, (.02, .15))
    c = lay(c, (.86, .86, .85), dents * .5)
    save("garage-door", c, .46 + .12 * b.noise(20) + .3 * rust + .12 * low, .0 * rust, .75 * rib + .1 * rust, 24)


# ------------------------------------------------------------ painted metal
def enamel_masks():
    """Shared wear for all the enamelled metal, so one roughness and one relief picture serve every colour."""
    b = Brush("enamel 2", 1024)
    f = b.noise(16, rough=.9) + .42 * b.noise(150, rough=.5)
    chip = step(1.06, 1.09, f)
    rim = step(.98, 1.06, f) * (1 - chip)
    fine = step(.95, .98, b.noise(170, rough=.3)) * step(-.1, .8, b.noise(9))
    chip = np.maximum(chip, fine)
    scr = b.scratches(420, (.008, .22), width=.6, bend=.3)
    deep = b.scratches(14, (.03, .22), width=1.1)
    dust = np.clip(.38 + .30 * b.noise(8) + .30 * b.noise(120, rough=.6), 0, 1)
    drip = step(.35, 1.1, b.noise(90, (1, 14), .6))
    return b, chip, rim, scr, deep, dust, drip


def enamel(name, base):
    b, chip, rim, scr, deep, dust, drip = enamel_masks()
    base = np.array(base)
    c = base * (1 + .05 * b.noise(5) + .03 * b.noise(400, rough=.2))[..., None]
    c = lay(c, base * .60 + np.array((.40, .37, .33)) * .40, dust * .26)       # dust and faded paint
    c = lay(c, base * .5, drip * .10)                                         # grime runs
    c = lay(c, base * .45 + .45, scr * .40)                                   # paint scuffed pale
    c = lay(c, (.30, .16, .09), np.clip(b.blur(chip, 3) * 1.6, 0, 1) * .5)     # rust bleeding from the chips
    c = lay(c, base * .45, rim * .5)
    steel = ramp(.5 + .5 * b.noise(110), (.20, .12, .085), (.33, .25, .20), (.47, .45, .43))
    m = np.clip(np.maximum(chip, deep * .8), 0, 1)[..., None]
    write(name, c * (1 - m) + steel * m)


def enamel_maps():
    b, chip, rim, scr, deep, dust, drip = enamel_masks()
    peel = b.noise(130, rough=.2)
    save("enamel", None, .26 + .22 * dust + .08 * drip + .20 * scr + .36 * chip, .35 * chip,
         .6 - .5 * chip - .3 * deep - .08 * scr + .035 * peel, 5)


ENAMELS = {"red": (.625, .095, .080), "maroon": (.60, .13, .12), "green": (.13, .43, .19), "teal": (.10, .53, .555),
           "grey": (.52, .545, .555), "white": (.84, .83, .79), "tin-green": (.21, .50, .32), "orange": (.83, .43, .12)}


# --------------------------------------------------------------- bare metal
# Half metal: pure metal only shows reflections, and the shed's are dim, so it would miss the baked window light.
METAL = .5


def steel():
    """Handled, brushed steel: brush lines along U, smears, fine scratches, a little rust creeping in."""
    b = Brush("steel 3", 1024)
    brush = b.noise(256, (40, 1), .1)
    smear = np.clip(.40 + .34 * b.noise(14, (5, 1)) + .26 * b.noise(120, (6, 1), .5), 0, 1)
    scr = .8 * b.scratches(120, (.01, .16), (-.10, .10), width=1.1, bend=.05) + .5 * b.scratches(26, (.005, .04), width=.6)
    c = ramp(.5 + .17 * brush + .10 * b.noise(6), (.44, .45, .46), (.60, .61, .615), (.76, .77, .775))
    c = lay(c, (.34, .33, .31), smear * .40)
    c = lay(c, (.90, .90, .90), scr * .38)
    # Pinpricks of rust that gather in places, never a patch: the picture repeats, and a patch would be seen to.
    r = b.noise(150, rough=.4) + .55 * b.noise(9) + .3 * b.noise(400, rough=.2)
    rust = step(1.45, 1.75, r)
    c = lay(lay(c, (.42, .37, .32), step(.9, 1.6, r) * .28), (.27, .18, .12), rust * .7)
    save("steel", c, .27 + .22 * smear + .09 * brush + .12 * scr + .45 * rust, METAL * (1 - rust))


def tin():
    """Tinplate, for lids and cans: rolled smooth and bright, a little cloudy where it has been handled."""
    b = Brush("tin", 512)
    cloud = b.noise(6) + .35 * b.noise(40)
    c = ramp(.55 + .22 * cloud + .05 * b.noise(200, (12, 1), .2), (.56, .56, .55), (.69, .69, .68), (.80, .80, .79))
    film = step(.0, 1.1, b.noise(9) + .5 * b.noise(120, rough=.7))
    c = lay(c, (.45, .42, .37), film * .24)
    save("tin", c, .17 + .16 * film + .04 * b.noise(90), METAL * (1 - .35 * film), size=256)


def aluminium():
    """Drawn aluminium gone dull: fine lines the way it came out of the die, chalky, with the odd knock."""
    b = Brush("aluminium", 1024)
    lines = b.noise(420, (60, 1), .05)
    chalk = step(-.2, 1.1, b.noise(8, (3, 1)) + .5 * b.noise(160, (4, 1), .6))
    c = ramp(.5 + .13 * lines + .07 * b.noise(5, (2, 1)), (.53, .54, .545), (.635, .64, .645), (.74, .745, .75))
    c = lay(c, (.70, .70, .685), chalk * .30)
    c = lay(c, (.37, .355, .33), step(.35, 1.2, b.noise(12, (2, 1)) + .5 * b.noise(200, rough=.6)) * .32)
    c = lay(c, (.87, .87, .87), b.scratches(40, (.006, .05), (-.2, .2), width=1.1) * .4)
    save("aluminium", c, .40 + .10 * chalk + .05 * lines, METAL * (1 - .4 * chalk))


def galvanised():
    """Dipped in zinc: pale crystals, each catching the light a little differently, dulled by years of water and lime."""
    b = Brush("galvanised", 1024)
    n = 4200
    px, py, tone = b.rng.uniform(0, 1, n), b.rng.uniform(0, 1, n), b.rng.uniform(-1, 1, n)
    first, own = np.full((b.s, b.s), 9.), np.zeros((b.s, b.s))
    wx, wy = b.x + .0022 * b.noise(90), b.y + .0022 * b.noise(91)
    lean, long = b.rng.uniform(0, np.pi, n), b.rng.uniform(1, 2.1, n)            # a crystal is a jagged feather, not a pebble
    reach = 70
    for i in range(n):
        ix, iy = int(px[i] * b.s), int(py[i] * b.s)
        rows, columns = np.arange(iy - reach, iy + reach) % b.s, np.arange(ix - reach, ix + reach) % b.s
        here = np.ix_(rows, columns)
        dx, dy = (wx[here] - px[i] + .5) % 1 - .5, (wy[here] - py[i] + .5) % 1 - .5
        u, v = dx * np.cos(lean[i]) + dy * np.sin(lean[i]), dy * np.cos(lean[i]) - dx * np.sin(lean[i])
        d = np.abs(u) / long[i] + np.abs(v)
        own[here] = np.where(d < first[here], tone[i], own[here])
        first[here] = np.minimum(first[here], d)
    bloom = step(-.1, 1.0, b.noise(7) + .35 * b.noise(60))
    c = ramp(.5 + .125 * own + .06 * b.noise(160) + .05 * b.noise(12), (.47, .485, .495), (.585, .60, .61), (.70, .712, .72))
    c = lay(c, (.66, .66, .64), bloom * .42)
    c = lay(c, (.42, .39, .34), step(.5, 1.2, b.noise(22) + .4 * b.noise(150)) * .35)
    c = lay(c, (.85, .86, .86), b.scratches(50, (.01, .08), width=.7) * .35)
    save("galvanised", c, .38 + .085 * own + .20 * bloom + .04 * b.noise(120), METAL * (1 - .45 * bloom))


def alloy():
    """Sand-cast engine alloy: pitted, oily in the hollows."""
    b = Brush("alloy", 512)
    grain = b.noise(200, rough=.2)
    oil = step(-.1, .9, b.noise(8) + .25 * b.noise(60))
    c = ramp(.5 + .3 * grain, (.40, .40, .39), (.52, .52, .51), (.63, .63, .62))
    c = lay(c, (.13, .11, .09), oil * .6)
    save("alloy", c, .50 + .1 * grain - .12 * oil, METAL * (1 - .8 * oil), .5 + .3 * grain, 4)


def rust_paint():
    """The oil drum: orange paint gone chalky, flaking away in sharp-edged patches over scaly brown rust that has run."""
    b = Brush("rust drum", 1024)
    f = .85 * b.noise(8, rough=.9) + .34 * b.noise(40) + .20 * b.noise(200, rough=.5)
    rust = step(.40, .44, f)
    small = step(.80, .86, b.noise(120, rough=.4) + .25 * b.noise(12)) * (1 - rust)
    rust = np.maximum(rust, small)
    near = np.clip(b.blur(rust, 6) * 1.7, 0, 1) * (1 - rust)
    drip, carry = np.zeros_like(rust), np.zeros(b.s)
    for _ in range(2):                                     # twice, so the runs wrap from bottom to top
        for row in range(b.s):
            carry = np.maximum(rust[row], carry * .988)
            drip[row] = carry
    run = np.clip(drip - rust, 0, 1) * step(-.15, .8, b.noise(70, (1, 9), .6))
    c = np.ones((b.s, b.s, 3)) * (.565, .265, .115)
    c = lay(c, (.66, .44, .31), step(-.4, .9, b.noise(7) + .35 * b.noise(120)) * .42)               # sun-bleached
    c = c * (1 + .05 * b.noise(300, rough=.2) + .05 * b.noise(40, (1, 6)))[..., None]
    c = lay(c, (.80, .56, .42), b.scratches(260, (.006, .10), width=.6) * .35)
    c = lay(c, (.33, .17, .085), run * .72)
    c = lay(c, (.40, .19, .08), near * .55)
    scale, grit = b.noise(90, rough=.4), b.noise(420, rough=.1)
    r = ramp(.45 + .36 * scale + .22 * grit, (.105, .062, .045), (.235, .118, .066), (.39, .20, .095), (.52, .29, .14))
    r = lay(r, (.06, .042, .034), step(.45, .8, b.noise(170, rough=.2)) * .75)
    edge = np.clip(np.roll(rust, 1, 0) - rust, 0, 1) + np.clip(np.roll(rust, 1, 1) - rust, 0, 1)
    c = lay(c * (1 - .45 * np.clip(b.blur(edge, 1.2), 0, 1))[..., None], r, rust)
    save("rust-paint", c, .56 + .10 * run + .36 * rust + .05 * grit, None,
         .62 - .34 * rust + rust * (.20 * scale + .13 * grit) + .02 * b.noise(200) * (1 - rust), 7, size=512)


# ------------------------------------------------------- rubber and plastic
def tyre():
    """Tyre, wrapped round the wheel: U goes round it. Lower half of the picture is the tread, upper half the sidewall."""
    b = Brush("tyre", 1024)
    v = 1 - b.y                                      # 0 at the bottom of the picture
    tread_v = np.clip(v * 2, 0, 1)
    side_v = np.clip(v * 2 - 1, 0, 1)
    tread = v < .5
    # Tread: two grooves round the tyre, slanting cuts between them, four pitches a tile.
    n = 6
    a = np.abs(tread_v - .5)
    slant = (b.x * n + 1.3 * a) % 1
    cut = 1 - step(.075, .115, np.abs(slant - .5))
    cut *= step(.10, .13, a)
    centre = 1 - step(.06, .10, np.abs((b.x * n * 2 + 1.1 * (tread_v - .5)) % 1 - .5))
    centre *= 1 - step(.055, .075, a)
    groove = 1 - step(.012, .022, np.abs(a - .105))
    groove = np.maximum(groove, 1 - step(.010, .018, np.abs(a - .30)))
    pattern = np.maximum(np.maximum(cut, centre * .8), groove)
    # Sidewall: rim bead, raised ribs, a band of fine ribbing at the shoulder, and the maker's name (labels.py).
    ribs = sum(np.exp(-((side_v - p) / .008) ** 2) for p in (.075, .115, .30, .70, .905))
    flutes = (.5 + .5 * np.sin(2 * np.pi * 88 * (b.x + .05 * side_v))) * step(.735, .75, side_v) * (1 - step(.865, .88, side_v))
    sys.path.insert(0, HERE)
    from labels import LABELS, SIZE
    x, y, w, h = LABELS["tyre"]
    image = bpy.data.images.load(os.path.join(TEX, "labels.png"))
    sheet = np.empty(SIZE * SIZE * 4, np.float32)
    image.pixels.foreach_get(sheet)
    name = sheet.reshape(SIZE, SIZE, 4)[::-1][y:y + h, x:x + w, 1]
    row, col = (1 - (side_v - .40) / .20) * h, (b.x - .06) / .88 * w
    inside = (row >= 0) & (row < h - 1) & (col >= 0) & (col < w - 1)
    r0, c0 = np.clip(row.astype(int), 0, h - 2), np.clip(col.astype(int), 0, w - 2)
    fr, fc = row - r0, col - c0
    letters = np.where(inside, (name[r0, c0] * (1 - fc) + name[r0, c0 + 1] * fc) * (1 - fr) + (name[r0 + 1, c0] * (1 - fc) + name[r0 + 1, c0 + 1] * fc) * fr, 0)
    blocks = step(.35, .65, letters)
    height = np.where(tread, 1 - pattern, .35 + .40 * np.clip(ribs, 0, 1) + .16 * flutes + .42 * blocks)
    c = ramp(.45 + .3 * b.noise(200, rough=.3) + .2 * b.noise(6), (.125, .123, .12), (.175, .172, .167), (.235, .23, .222))
    dust = step(-.2, 1, b.noise(9) + .35 * b.noise(80))
    c = lay(c, (.36, .335, .30), dust * np.where(tread, .34, .26))
    c = lay(c, (.44, .41, .365), np.where(tread, pattern, 0) * step(-.3, .9, b.noise(30)) * .30)  # dirt packed in
    c = c * np.where(tread, 1 - .72 * pattern, 1 - .35 * (1 - np.clip(ribs + flutes + blocks, 0, 1)) * .6)[..., None]
    c = lay(c, (.27, .26, .25), b.scratches(60, (.02, .12)) * .4)
    save("tyre", c, .78 + .14 * dust + .05 * b.noise(100) - .06 * (~tread), None, height + .03 * b.noise(200, rough=.2), 12)


def rubber():
    """Moulded rubber and grips, tinted by the material."""
    b = Brush("rubber", 512)
    g = .80 + .07 * b.noise(180, rough=.3) + .08 * b.noise(6)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.62, .59, .54), np.clip(.35 + .3 * b.noise(9) + .35 * b.noise(120, rough=.6), 0, 1) * .42)
    c = lay(c, (.36, .34, .32), b.scratches(70, (.01, .09), width=1.0) * .55)
    save("rubber", c, .82 + .1 * b.noise(20), None, .5 + .3 * b.noise(180, rough=.2), 3)


def plastic_masks(name):
    b = Brush("plastic", 512)
    grain = b.noise(220, rough=.15)
    scr = b.scratches(70, (.006, .07), width=.6) * step(-.2, .6, b.noise(5))
    dust = np.clip(.30 + .30 * b.noise(6) + .22 * b.noise(110, rough=.6) + .12 * b.noise(230, rough=.2), 0, 1)
    return b, grain, scr, dust


def plastic():
    """Moulded plastic, tinted by the material: textured skin, handling scuffs, grime."""
    b, grain, scr, dust = plastic_masks("plastic")
    g = .84 + .03 * grain + .05 * b.noise(5)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.55, .51, .45), dust * .42)
    c = lay(c, (.99, .99, .98), scr * .55)
    c = lay(c, (.30, .27, .24), b.scratches(9, (.01, .05), width=1.4) * .35)
    save("plastic", c, .40 + .22 * dust + .14 * scr + .05 * grain, None, .5 + .13 * grain - .18 * scr, 3)


def plastic_black():
    """Black plastic: the same skin, but dust and scuffs show pale on it."""
    b, grain, scr, dust = plastic_masks("plastic")
    c = ramp(.5 + .3 * grain, (.10, .10, .102), (.14, .14, .142), (.18, .18, .182))
    c = lay(c, (.38, .36, .33), dust * .30)
    write("plastic-black", lay(c, (.42, .42, .42), scr * .50))


# ----------------------------------------------------------- cloth and card
def fabric():
    """Plain weave, tinted by the material."""
    b = Brush("fabric 2", 512)
    n = 80
    px, py = b.x * n * np.pi, b.y * n * np.pi
    over = (np.floor(b.x * n) + np.floor(b.y * n)) % 2
    thread = np.where(over > 0, np.abs(np.sin(px)) * (.55 + .45 * np.abs(np.sin(py))), np.abs(np.sin(py)) * (.55 + .45 * np.abs(np.sin(px))))
    fluff = b.noise(170, rough=.6)
    thread = thread * (1 + .25 * b.noise(48)) + .22 * fluff
    g = .66 + .17 * thread + .06 * b.noise(5) + .05 * fluff
    c = np.stack([g, g, g], -1)
    c = lay(c, (.42, .37, .30), np.clip(.3 + .3 * b.noise(7) + .2 * b.noise(60), 0, 1) * .30)
    save("fabric", c, .95 + 0 * g, None, thread, 2.6)


def foam():
    """Expanded foam, as in a gym roller: beads pressed together, flattened where it has been leant on, scuffed pale."""
    b = Brush("foam 2", 512)
    side = 62                                # beads in staggered rows, each nudged out of line
    row, col = np.divmod(np.arange(side * side), side)
    n = side * side
    px = (col + .5 * (row % 2) + b.rng.uniform(-.27, .27, n)) / side % 1
    py = (row + b.rng.uniform(-.27, .27, n)) / side % 1
    first, second, own = np.full((b.s, b.s), 9.), np.full((b.s, b.s), 9.), np.zeros((b.s, b.s))
    shade = b.rng.uniform(-1, 1, n)
    for i in range(n):                       # which bead is nearest, and how near the next one is
        dx, dy = np.abs(b.x - px[i]), np.abs(b.y - py[i])
        d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy))
        near = d < first
        second = np.where(near, first, np.minimum(second, d))
        own = np.where(near, shade[i], own)
        first = np.where(near, d, first)
    seam = 1 - step(.0002, .0062, second - first)
    g = .78 + .030 * own + .03 * b.noise(200, rough=.2) - .085 * seam + .05 * b.noise(5)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.74, .73, .70), b.scratches(26, (.01, .08), width=1.2) * .30)
    c = lay(c, (.50, .47, .43), np.clip(.2 + .3 * b.noise(8) + .3 * b.noise(90), 0, 1) * .28)
    save("foam", c, .62 + .16 * seam + .05 * own, None, np.clip((second - first) / .012, 0, 1) ** .5, 1.7, size=512)


def cardboard():
    """Kraft board: flat and matt, specks of fibre, the flutes only just felt, a few soft creases and scuffed patches."""
    b = Brush("cardboard 3", 1024)
    flute = .5 + .5 * np.sin(2 * np.pi * 120 * b.y)
    c = ramp(.52 + .09 * b.noise(5) + .030 * b.noise(420, (2, 1), .1) + .055 * (flute - .5), (.545, .435, .305), (.635, .515, .375), (.71, .59, .445))
    speck = b.noise(420, (2.5, 1), .0)
    c = lay(c, (.40, .30, .20), step(.70, 1.1, speck) * .22)
    c = lay(c, (.80, .70, .56), step(.70, 1.1, -speck) * .16)
    c = lay(c, (.42, .325, .225), step(.1, 1.2, b.noise(5) + .4 * b.noise(120, rough=.8)) * .13)     # handled
    rubbed = step(.45, 1.0, b.noise(11) + .45 * b.noise(260, rough=.5))
    c = lay(c, (.72, .61, .47), rubbed * .16)
    crease = b.scratches(5, (.05, .3), width=1.8, bend=.2)
    c = lay(c, (.42, .31, .205), crease * .40)
    c = lay(c, (.36, .26, .17), b.scratches(26, (.005, .05), width=.7) * .35)
    save("cardboard", c, .90 + .04 * rubbed, None, .5 + .05 * flute - .30 * crease, 2.2)


def sponge():
    """Open-cell foam."""
    b = Brush("sponge", 512)
    p1, p2 = b.noise(34, rough=0), b.noise(80, rough=0)
    pore = np.maximum(step(.35, .65, p1), .8 * step(.5, .8, p2))
    h = 1 - pore + .1 * b.noise(150)
    c = ramp(np.clip(1 - pore + .1 * b.noise(5), 0, 1), (.36, .25, .06), (.74, .585, .20), (.84, .70, .32))
    c = lay(c, (.42, .34, .20), step(0, 1, b.noise(4)) * .4)
    save("sponge", c, 1 + 0 * h, None, h, 9)


def griptape():
    """Grip tape: sharp grit, worn smooth and dusty where a foot goes."""
    b = Brush("griptape", 512)
    grit = b.noise(256, rough=0)
    worn = step(-.1, .9, b.noise(4) + .2 * b.noise(40))
    c = ramp(.4 + .35 * grit, (.07, .07, .072), (.13, .13, .132), (.30, .30, .30))
    c = lay(c, (.33, .31, .28), worn * .38)
    save("griptape", c, .9 - .1 * worn, None, grit * (1 - .5 * worn), 2.5)


# --------------------------------------------------------- floor markings
CONCRETE = (.52, .51, .47)


def hazard():
    """Hazard tape, one tile 72 cm long and one tape wide, so the same tear comes round only every dozen stripes: bold
    stripes, scuffed, lifting and torn at the edges."""
    b = Brush("hazard 2", 2048)
    # The tape is fifteen times as long as it is wide. `fair` makes noise that is as fine along it as across it.
    fair = lambda detail, rough=1.0: b.noise(detail, (1, 15), rough)
    stripe = (b.x * 12 + b.y * .5) % 1
    k = step(.0, .010, stripe) * (1 - step(.5, .510, stripe))
    c = lay(np.ones((b.s, b.s, 3)) * (.83, .62, .09), (.085, .083, .08), k)
    c = c * (1 + .05 * fair(700, .4) + .09 * fair(20))[..., None]
    c = lay(c, (.40, .37, .32), np.clip(.20 + .4 * fair(36) + .35 * fair(800, .7), 0, 1) * .34)      # grime
    rub = np.zeros((b.s, b.s))
    for _ in range(150):                                             # scuffs, each a short soft stroke
        x, y, long, thin, turn = b.rng.random(), b.rng.random(), b.rng.uniform(.002, .014), b.rng.uniform(.010, .030), b.rng.uniform(-.8, .8)
        dx, dy = (b.x - x + .5) % 1 - .5, (b.y - y) / 15
        u, v = dx * np.cos(turn) + dy * np.sin(turn), dy * np.cos(turn) - dx * np.sin(turn)
        rub = np.maximum(rub, np.exp(-(u / long) ** 2 - (v * 15 / thin) ** 2) * b.rng.uniform(.2, .9))
    c = lay(c, (.64, .60, .53), rub * .55)
    edge = np.minimum(b.y, 1 - b.y)
    torn = step(.0, .02, .020 + .075 * fair(200) - .02 * fair(24) - edge)
    worn = np.maximum(torn, step(1.02, 1.08, fair(150) + .6 * fair(700)) * step(-.2, .3, fair(12)))
    c = lay(c, CONCRETE, worn * .95)
    rough, height = .50 + .16 * fair(90) + .32 * worn, .5 - .4 * worn + .06 * fair(200)
    short = lambda a: a.reshape(128, 16, 2048, *a.shape[2:]).mean(1)          # as many pixels across it as along it
    write("hazard", short(c))
    rough = short(rough)
    write("hazard-orm", np.stack([np.ones_like(rough), np.clip(rough, .05, 1), np.zeros_like(rough)], -1)[:, ::2])
    height = short(height)
    dx, dy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 1.5, (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * 1.5
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    write("hazard-nrm", (n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5)[:, ::2])


def belt():
    """Treadmill belt, one tile 30 cm long and one belt wide: ribbed black rubber, pale arrows showing which way it runs
    (towards U = 0), a line along each edge, and a scuffed path down the middle."""
    b = Brush("belt", 512)
    rib = .5 + .5 * np.sin(2 * np.pi * 40 * b.x)
    c = np.ones((b.s, b.s, 3)) * (.13, .13, .14) * (1 + .10 * rib + .10 * b.noise(90, rough=.4))[..., None]
    across = np.abs(b.y - .5)
    c = lay(c, (.24, .23, .22), np.exp(-(across / .2) ** 2) * step(-.2, 1, b.noise(9, (1, 5))) * .5)
    # The point of each arrow leads, towards U = 0.
    place = (b.x - .72 * across) % 1
    arrow = step(.20, .212, place) * (1 - step(.40, .412, place)) * (1 - step(.33, .336, across))
    line = step(.445, .450, across) * (1 - step(.472, .477, across))
    # Worn thin on the ribs, more so down the middle where feet and tyres go. Fine and even: every arrow is the same picture.
    worn = np.clip(step(-.2, 1.1, b.noise(120, (1, 2), .5) + .45 * b.noise(330, rough=.2)) * .55 + .30 * rib * np.exp(-(across / .22) ** 2) + .10 * np.exp(-(across / .12) ** 2), 0, 1)
    c = lay(c, (.80, .78, .72), arrow * (1 - .75 * worn))
    c = lay(c, (.80, .57, .08), line * (1 - .7 * worn))
    save("belt", c, .74 + .08 * b.noise(40), None, .5 + .3 * rib, 2)


def masking():
    """Masking tape: crêpe wrinkles across it, grubby, edges curling."""
    b = Brush("masking", 512)
    crepe = .75 * b.noise(200, (1, 36), .0) + .25 * b.noise(70, (1, 12), .2)
    c = ramp(.62 + .075 * crepe + .12 * b.noise(5, (1, 8)), (.74, .665, .50), (.83, .765, .605), (.90, .85, .71))
    c = lay(c, (.42, .34, .24), np.clip(.15 + .35 * b.noise(9, (1, 8)) + .35 * b.noise(120, (1, 8), .7), 0, 1) * .22)
    edge = np.minimum(b.y, 1 - b.y)
    c = c * (1 - .16 * np.exp(-(edge / .02) ** 2))[..., None]
    save("masking", c, .74 + .08 * crepe, None, .5 + .30 * crepe, 5)


def floor_paint_masks():
    b = Brush("floor-paint", 512)
    f = b.noise(26, rough=.6) + .5 * b.noise(140, rough=.4)
    return b, step(.62, .74, f), step(-.1, 1, b.noise(6) + .3 * b.noise(70)), b.scratches(80, (.03, .3))


def floor_paint():
    """White line paint rolled on concrete: thin, chipped through, grey with tyre dirt."""
    b, gone, dirt, scr = floor_paint_masks()
    c = np.ones((b.s, b.s, 3)) * (.80, .79, .75) * (1 + .05 * b.noise(150, rough=.3))[..., None]
    c = lay(lay(c, (.42, .40, .37), dirt * .45), (.30, .29, .27), scr * .45)
    save("floor-paint", lay(c, CONCRETE, gone * .95), .52 + .15 * dirt + .28 * gone, None, .5 - .4 * gone, 3)


def chequer():
    """The start line: the same worn paint in black and white squares (8 x 8 a tile)."""
    b, gone, dirt, scr = floor_paint_masks()
    sq = (np.floor(b.x * 8) + np.floor(b.y * 8)) % 2
    c = lay(np.ones((b.s, b.s, 3)) * (.80, .79, .75), (.075, .073, .07), 1 - sq)
    c = lay(lay(c, (.40, .38, .35), dirt * .38), (.34, .33, .31), scr * .5)
    write("chequer", lay(c, CONCRETE, gone * .95))


def wet_paint():
    """Spilt gloss paint, tinted by the material: level, with a little grit fallen on it."""
    b = Brush("wet-paint 2", 512)
    g = .92 + .012 * b.noise(5)
    c = lay(np.stack([g, g, g], -1), (.62, .58, .52), b.dots(18, (.0006, .0018)) * .4)
    save("wet-paint", c, np.full((b.s, b.s), .17))      # an even shine: patches in it come out as blocks once the picture is packed


def oil():
    """Old engine oil lying on the floor: brown-black and level, with specks of dust on it."""
    b = Brush("oil", 512)
    g = .88 + .06 * b.noise(6)
    c = np.stack([g, g * .93, g * .84], -1)
    c = lay(c, (5, 4.6, 4), b.dots(60, (.0008, .0022)) * .35)
    save("oil", np.clip(c, 0, 1), np.full((b.s, b.s), .075), size=256)


def ramp_rubber():
    """A moulded rubber ramp, tinted by the material: small raised diamonds to grip, polished and dirty between them."""
    b = Brush("ramp rubber", 512)
    n = 16
    u, v = (b.x + b.y) * n % 1 - .5, (b.x - b.y) * n % 1 - .5
    stud = step(.40, .30, np.abs(u)) * step(.40, .30, np.abs(v))
    g = .74 + .16 * stud + .05 * b.noise(200, rough=.2) + .04 * b.noise(6)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.40, .37, .33), (1 - stud) * np.clip(.55 + .3 * b.noise(30), 0, 1) * .62)
    c = lay(c, (.55, .52, .47), np.clip(.2 + .3 * b.noise(9) + .3 * b.noise(120), 0, 1) * .35)
    c = lay(c, (.25, .235, .22), b.scratches(40, (.02, .14), width=1.6) * .5)
    save("ramp-rubber", c, .84 - .10 * stud + .05 * b.noise(60), None, .3 + .5 * stud, 5, size=512)


def chrome():
    """Plating: a mirror a little dulled by hands, the same all over."""
    b = Brush("chrome", 64)
    save("chrome", np.full((b.s, b.s, 3), .80), np.full((b.s, b.s), .24), np.full((b.s, b.s), .58), size=64)       # not all metal, or it goes black where the shed is dark


def knurl():
    """The rough bands on a barbell: two sets of fine cuts that cross and leave rows of diamonds, polished on top."""
    b = Brush("knurl", 256)
    u, v = (b.x + b.y) * 5 % 1 - .5, (b.x - b.y) * 5 % 1 - .5
    high = np.clip(1 - 2 * np.maximum(np.abs(u), np.abs(v)), 0, 1)
    g = .20 + .48 * step(.05, .75, high) + .03 * b.noise(60)
    save("knurl", np.stack([g, g * 1.0, g * 1.01], -1), .62 - .22 * step(.3, .8, high), .55, size=128)


def leaf():
    """One dead leaf, its rib along U and its edges at V = 0 and 1. Tinted by the material."""
    b = Brush("leaf 2", 256)
    v = np.abs(b.y - .5) * 2
    rib = np.exp(-(v / np.maximum(.012, .045 * (1 - b.x))) ** 2)
    way = (b.x * 7 - .95 * v ** .85 + .10 * b.noise(4)) % 1         # side ribs, sweeping forward
    side = np.exp(-((way - .5) / .055) ** 2) * (1 - .5 * v)
    web = step(.62, 1, 1 - np.abs(b.noise(34, rough=0)) * 2) * .4
    c = ramp(np.clip(.52 + .30 * b.noise(4) + .16 * b.noise(26) + .10 * b.noise(120, rough=.2) - .16 * np.abs(way - .5), 0, 1), (.34, .30, .26), (.62, .60, .56), (.86, .84, .74))
    c = lay(c, (.30, .22, .17), np.clip(step(.55, 1.05, v + .22 * b.noise(9)) * .7 + step(.45, .8, b.noise(7) + .3 * b.noise(40)) * .55, 0, 1))
    c = lay(c, (.95, .90, .78), np.clip(.75 * rib + .50 * side + .18 * web, 0, 1))
    save("leaf", c, .82 - .12 * rib, None, .4 + .4 * side + .5 * rib + .1 * b.noise(40), 3, size=128)


SURFACES = {"chrome": chrome, "knurl": knurl, "leaf": leaf, "bench": bench, "timber": timber, "lumber": lumber, "foam": foam, "ply": ply, "crate": crate, "pegboard": pegboard, "plaster": plaster,
            "garage-door": door, "enamel": enamel_maps, "steel": steel, "alloy": alloy, "rust-paint": rust_paint,
            "tin": tin, "aluminium": aluminium, "tyre": tyre, "rubber": rubber, "plastic": plastic, "plastic-black": plastic_black, "fabric": fabric, "galvanised": galvanised,
            "cardboard": cardboard, "sponge": sponge, "griptape": griptape, "hazard": hazard, "masking": masking, "belt": belt,
            "floor-paint": floor_paint, "chequer": chequer, "wet-paint": wet_paint, "oil": oil, "ramp-rubber": ramp_rubber}
for colour, srgb in ENAMELS.items():
    SURFACES["enamel-" + colour] = lambda colour=colour, srgb=srgb: enamel("enamel-" + colour, srgb)

if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(SURFACES)
    for key in wanted:
        SURFACES[key]()
        print("painted", key, flush=True)
