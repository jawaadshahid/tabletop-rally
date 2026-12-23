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
    """relief: how many pixels tall a height of 1 stands. Roughness and relief are kept at 512, or 256 for the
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
def wood(b, boards, dark, mid, light, rings=9, knots=2, sway=.55, checks=0):
    """Sawn boards with the grain along U. Returns colour, height (0..1), the gap mask and the soft wood (1) between the
    hard dark rings (0), which is where dirt settles and what wears away first."""
    s = b.s
    rgb, height, gap, soft = np.zeros((s, s, 3)), np.zeros((s, s)), np.zeros((s, s)), np.zeros((s, s))
    drift, wobble, fibre = b.noise(3, (2, .3), .6), b.noise(26, (9, 1), .8), b.noise(300, (34, 1), .2)
    fine, pores = b.noise(480, (60, 1), .1), b.noise(420, (18, 1), .1)
    split = b.scratches(checks, (.04, .30), (-.012, .012), width=.8, bend=.03) if checks else np.zeros((s, s))
    for k in range(boards):
        lo, hi = round(k * s / boards), round((k + 1) * s / boards)
        roll = b.rng.integers(0, s)
        v = np.linspace(0, 1, hi - lo, endpoint=False)[:, None]
        field = lambda a: np.roll(a, roll, 1)[lo:hi]
        u = b.x[lo:hi]
        # A flat-sawn board cuts across the cones of a tree's rings: long pointed arches up the middle, lines at the sides.
        centre = b.rng.uniform(.25, .75) + .05 * field(drift)
        deep = sway * (.9 + .8 * np.sin(2 * np.pi * (u + b.rng.random())) + .35 * np.sin(4 * np.pi * (u + b.rng.random())))
        q = rings * np.sqrt((v - centre) ** 2 + (.12 + .30 * np.abs(deep)) ** 2) + .30 * field(wobble)
        knot_dark = np.zeros_like(u)
        for _ in range(b.rng.poisson(knots)):
            ku, kv, kr = b.rng.random(), b.rng.uniform(.2, .8), b.rng.uniform(.005, .014)
            du = np.abs(u - ku); du = np.minimum(du, 1 - du)
            d = np.hypot(du / 1.7, (v - kv) / boards) / kr
            q = q + 1.9 * np.exp(-(d / 2.4) ** 2)          # the grain flows round it
            knot_dark = np.maximum(knot_dark, .85 * np.exp(-(d / .95) ** 4) + .45 * np.exp(-((d - 1.1) / .22) ** 2))
        saw = q % 1.0
        # No two years alike: each ring has its own darkness.
        year = np.random.default_rng(int(b.rng.integers(1 << 30))).uniform(.25, 1, 256)[np.floor(q).astype(int) % 256]
        late = step(.30, .93, saw) * (1 - step(.94, 1, saw)) * year
        t = .62 - .34 * late + .22 * field(fibre) + .14 * field(fine) + b.rng.uniform(-.10, .10)
        c = ramp(np.clip(t, 0, 1), dark, mid, light) * b.rng.uniform(.9, 1.06)
        c = c * (1 - .26 * step(.45, 1, field(pores)))[..., None]
        c = lay(c, np.array(dark) * .5, .85 * knot_dark)
        rgb[lo:hi] = c
        soft[lo:hi] = 1 - np.clip(late + knot_dark, 0, 1)
        height[lo:hi] = .50 + .16 * late + .20 * field(fibre) - .14 * step(.45, 1, field(pores)) + .1 * knot_dark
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
    rgb, h, gap, soft = wood(b, 6, (.33, .225, .145), (.525, .405, .285), (.665, .555, .42), rings=21, knots=.3, checks=60)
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
    for x, y, long, wide in ((.20, .245, .085, .026), (.77, .72, .06, .020)):
        dx, dy = (b.x - x + .5) % 1 - .5, (b.y - y + .5) % 1 - .5
        oil = np.maximum(oil, step(.32, .85, np.exp(-(dx / long) ** 2 - (dy / wide) ** 2) + .34 * b.noise(260, (30, 1), .4) + .2 * b.noise(20)))
    rgb = rgb * (1 - .36 * oil)[..., None]
    cuts = b.scratches(70, (.03, .16), width=.9, bend=.02)              # saw and knife, dead straight
    fine = b.scratches(520, (.008, .07), width=.6, bend=.2)
    rgb = lay(lay(rgb, (.13, .095, .065), cuts * .75), (.80, .71, .57), fine * .42)
    dings = b.dots(60, (.0010, .0030))
    rgb = lay(rgb, (.20, .145, .10), dings * .55)
    drill = b.dots(9, (.0022, .0032))
    for x, y, r in ((.44, .30, .048), (.46, .33, .048), (.88, .58, .041)):          # tins that stood here
        d = np.hypot((b.x - x + .5) % 1 - .5, (b.y - y + .5) % 1 - .5)
        ring = np.exp(-((d - r) / .0014) ** 2) * step(-.4, .6, b.noise(14)) * (.5 + .5 * soft)
        rgb = lay(rgb, (.13, .09, .065), ring * .6)
    for colour, n in (((.80, .78, .73), 44), ((.22, .40, .30), 12), ((.66, .34, .15), 10)):
        spots = b.dots(n, (.0004, .0021))
        rgb = lay(rgb, colour, spots * .85)
        h = h + .12 * spots
    rgb = lay(rgb, (.045, .032, .025), drill)
    h = h - .5 * cuts - .12 * fine - .4 * dings - .7 * drill
    save("bench", rgb, .74 + .10 * soft - .20 * oil - .08 * worn + .12 * gap + .05 * b.noise(80), None, h, 9, size=1024)


def timber():
    """Planed pine: battens, broom handle, shelf."""
    b = Brush("timber 2", 1024)
    rgb, h, gap, soft = wood(b, 4, (.55, .38, .215), (.745, .585, .40), (.86, .73, .545), rings=17, knots=.5, checks=14)
    handled = step(-.6, 1, b.noise(10, (4, 1)) + .3 * b.noise(160, (20, 1), .4))
    rgb = lay(rgb, (.50, .42, .32), handled * .34)
    marks = b.scratches(160, (.01, .10), width=.6)
    dings = b.dots(26, (.0012, .0036))
    rgb = lay(lay(rgb, (.33, .245, .165), marks * .42), (.36, .26, .17), dings * .5)
    save("timber", rgb, .64 + .12 * handled + .06 * b.noise(90), None, h - .25 * marks - .4 * dings, 4)


def lumber():
    """Framing timber left on a garage floor: one rough board a tile, weathered, dented and grubby at the arrises."""
    b = Brush("lumber", 1024)
    rgb, h, gap, soft = wood(b, 4, (.45, .325, .205), (.665, .53, .375), (.785, .675, .52), rings=15, knots=1.0, checks=34)
    grey = step(-.8, .8, b.noise(7, (4, 1)) + .4 * b.noise(150, (20, 1), .4))
    rgb = lay(rgb, (.55, .52, .465), grey * .48)
    # The band saw's teeth: faint ripples straight across the board.
    ripple = np.clip(.5 + .5 * np.sin(2 * np.pi * (74 * b.x + .5 * b.noise(5))), 0, 1) * step(-.3, .9, b.noise(9, (2, 1)))
    rgb = rgb * (1 - .055 * ripple)[..., None]
    dirt = np.maximum(beside(b, gap, 7) * .7, step(.1, 1.1, b.noise(16, (5, 1)) + .5 * b.noise(220, (12, 1), .3)) * .5)
    rgb = lay(rgb, (.21, .165, .12), dirt * (.45 + .4 * soft))
    marks = b.scratches(190, (.008, .10), width=.7)
    dings = b.dots(38, (.0014, .0050))
    rgb = lay(lay(rgb, (.24, .18, .125), marks * .45), (.27, .20, .135), dings * .45)
    save("lumber", rgb, .82 + .06 * grey + .04 * b.noise(90), None, h - .12 * ripple - .25 * marks - .45 * dings, 6)


def ply():
    """Ply plank that cars drive up: broad figure, black tyre scuffs along it, screw heads."""
    b = Brush("ply 2", 1024)
    rgb, h, _, soft = wood(b, 1, (.53, .39, .25), (.70, .56, .39), (.80, .67, .50), rings=24, knots=1.0, sway=.20, checks=16)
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
    screws = b.dots(5, (.0042, .0046))
    rgb = lay(lay(rgb, (.22, .16, .11), np.clip(b.blur(screws, 3) * 1.8, 0, 1) * .6), (.42, .41, .39), screws)
    save("ply", rgb, .72 + .08 * grime - .16 * tyre + .05 * b.noise(90) - .3 * screws, screws,
         h - .3 * marks - .5 * screws, 4)


def crate():
    """Rough-sawn pallet pine, silvered outdoors, with saw marks, nail heads and rust runs."""
    b = Brush("crate 2", 1024)
    rgb, h, gap, soft = wood(b, 5, (.40, .30, .20), (.60, .485, .355), (.725, .62, .485), rings=14, knots=.7, checks=46)
    grey = step(-.8, .7, b.noise(9, (4, 1)) + .5 * b.noise(150, (20, 1), .4))
    rgb = lay(rgb, (.50, .48, .435), grey * .62)
    saw = .5 + .5 * np.sin(2 * np.pi * (47 * b.x + 1.2 * b.noise(4) + .4 * b.noise(40)))
    saw = saw * step(-.2, 1.0, b.noise(7, (2, 1)) + .4 * b.noise(60))
    rgb = rgb * (1 - .11 * saw)[..., None]
    dirt = np.maximum(beside(b, gap, 8) * .8, step(.1, 1.1, b.noise(18, (5, 1)) + .5 * b.noise(240, (12, 1), .3)) * .55)
    rgb = lay(rgb, (.185, .15, .115), dirt * (.4 + .45 * soft))
    chewed = b.scratches(120, (.01, .08), width=.9)
    rgb = lay(rgb, (.70, .60, .46), chewed * .4)
    nails = b.dots(12, (.0035, .0045))
    run = np.clip(b.blur(np.maximum(nails, np.roll(nails, 6, 1)), 4) * 3, 0, 1)
    rgb = lay(lay(rgb, (.33, .18, .10), run * .55), (.33, .25, .20), nails)
    save("crate", rgb, .84 + .08 * grey + .04 * b.noise(90) - .2 * nails, .5 * nails, h - .14 * saw - .3 * nails - .2 * chewed, 7)


def pegboard():
    """Tempered hardboard: 16 x 16 holes with worn rims, drips of grime under them."""
    b = Brush("pegboard", 1024)
    c = ramp(.5 + .3 * b.noise(200) + .25 * b.noise(6), (.34, .23, .14), (.46, .33, .21), (.56, .42, .28))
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
    """Painted render: trowel sweeps, hairline cracks, flaking patches, damp and dust streaks."""
    b = Brush("plaster", 1024)
    trowel = b.noise(14, (3, 1), .8) * .6 + b.noise(120, (2, 1), .5) * .4
    c = ramp(.5 + .22 * b.noise(4) + .12 * trowel, (.60, .575, .52), (.70, .68, .625), (.79, .775, .72))
    streak = step(.1, 1.1, b.noise(30, (1, 14), .7))
    c = lay(c, (.40, .36, .30), streak * .22)
    c = c * (1 + .035 * b.noise(260, rough=.2))[..., None]
    c = lay(c, (.56, .52, .45), step(.45, 1.2, b.noise(6) + .3 * b.noise(90)) * .22)
    c = lay(c, (.36, .34, .31), b.scratches(90, (.01, .09), width=.7) * .4)
    f = b.noise(14) + .22 * b.noise(120)
    flake = step(.86, .90, f)
    rim = step(.80, .86, f) * (1 - flake)
    c = lay(lay(c, (.86, .85, .81), rim * .4), (.50, .47, .43), flake * .9)
    crack = b.scratches(7, (.15, .5), (1.1, 2.0), bend=1.1) * step(-.6, .3, b.noise(60))
    c = lay(c, (.27, .25, .22), crack * .7)
    h = .5 + .22 * trowel + .05 * b.noise(300, rough=.3) - .35 * flake - .35 * crack
    c = c * cavity(b, h, 4, .5)[..., None]
    save("plaster", c, .86 + .06 * trowel + .08 * flake, None, h, 5)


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
    b = Brush("steel 2", 1024)
    brush = b.noise(256, (40, 1), .1)
    smear = np.clip(.40 + .34 * b.noise(14, (5, 1)) + .26 * b.noise(120, (6, 1), .5), 0, 1)
    scr = b.scratches(220, (.01, .35), width=.6)
    c = ramp(.5 + .24 * brush + .10 * b.noise(6), (.44, .45, .46), (.60, .61, .615), (.76, .77, .775))
    c = lay(c, (.34, .33, .31), smear * .40)
    c = lay(c, (.90, .90, .90), scr * .6)
    # Pinpricks of rust that gather in places, never a patch: the picture repeats, and a patch would be seen to.
    r = b.noise(150, rough=.4) + .55 * b.noise(9) + .3 * b.noise(400, rough=.2)
    rust = step(1.12, 1.45, r)
    c = lay(lay(c, (.40, .32, .25), step(.70, 1.3, r) * .32), (.24, .145, .09), rust * .8)
    save("steel", c, .27 + .22 * smear + .09 * brush + .12 * scr + .45 * rust, METAL * (1 - rust), .5 + .1 * brush - .15 * scr - .1 * rust, 1.1)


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
    # Sidewall: rim bead, raised ribs, fine radial flutes.
    ribs = sum(np.exp(-((side_v - p) / .011) ** 2) for p in (.10, .16, .78, .84, .90))
    flutes = (.5 + .5 * np.sin(2 * np.pi * 72 * b.x)) * step(.60, .63, side_v) * (1 - step(.71, .74, side_v))
    blocks = step(.0, .04, np.abs((b.x * 9) % 1 - .5) - .16) * step(.34, .36, side_v) * (1 - step(.47, .49, side_v))
    height = np.where(tread, 1 - pattern, .35 + .45 * np.clip(ribs, 0, 1) + .22 * flutes + .28 * blocks)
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
    scr = b.scratches(260, (.01, .16), width=.6)
    dust = np.clip(.34 + .26 * b.noise(9) + .34 * b.noise(110, rough=.6), 0, 1)
    return b, grain, scr, dust


def plastic():
    """Moulded plastic, tinted by the material: textured skin, handling scuffs, grime."""
    b, grain, scr, dust = plastic_masks("plastic")
    g = .84 + .03 * grain + .05 * b.noise(5)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.55, .51, .45), dust * .42)
    c = lay(c, (.99, .99, .98), scr * .55)
    c = lay(c, (.30, .27, .24), b.scratches(26, (.01, .07), width=1.4) * .45)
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
    b = Brush("fabric", 512)
    n = 48
    px, py = b.x * n * np.pi, b.y * n * np.pi
    over = (np.floor(b.x * n) + np.floor(b.y * n)) % 2
    thread = np.where(over > 0, np.abs(np.sin(px)) * (.55 + .45 * np.abs(np.sin(py))), np.abs(np.sin(py)) * (.55 + .45 * np.abs(np.sin(px))))
    thread = thread * (1 + .18 * b.noise(48))
    g = .50 + .42 * thread + .07 * b.noise(5)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.42, .37, .30), np.clip(.3 + .3 * b.noise(7) + .2 * b.noise(60), 0, 1) * .30)
    save("fabric", c, .95 + 0 * g, None, thread, 5)


def foam():
    """Expanded foam, as in a gym roller: beads pressed together, flattened where it has been leant on, scuffed pale."""
    b = Brush("foam", 512)
    side = 34                                # beads in staggered rows, each nudged out of line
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
    seam = 1 - step(.0004, .0085, second - first)
    g = .78 + .055 * own + .03 * b.noise(200, rough=.2) - .17 * seam
    c = np.stack([g, g, g], -1)
    c = lay(c, (.74, .73, .70), b.scratches(200, (.01, .12), width=.9) * .30)
    c = lay(c, (.50, .47, .43), np.clip(.2 + .3 * b.noise(8) + .3 * b.noise(90), 0, 1) * .28)
    save("foam", c, .62 + .16 * seam + .05 * own, None, np.clip((second - first) / .02, 0, 1) ** .5, 3.2, size=512)


def cardboard():
    """Kraft board: flutes showing through, fibres, creases, scuffs, water stain, a strip of parcel tape."""
    b = Brush("cardboard 2", 1024)
    flute = .5 + .5 * np.sin(2 * np.pi * 90 * b.y)
    c = ramp(.5 + .16 * b.noise(300, (5, 1), .2) + .2 * b.noise(6) + .06 * (flute - .5), (.52, .41, .285), (.63, .51, .37), (.72, .60, .455))
    c = c * (1 + .045 * b.noise(420, (3, 1), .1))[..., None]
    n = b.noise(3) + .10 * b.noise(60)
    c = lay(c, (.43, .315, .20), step(.62, .64, n) * .10 + np.exp(-((n - .63) / .012) ** 2) * .30)   # dried water stain
    c = lay(c, (.80, .69, .54), step(.72, 1.0, b.noise(60, (2, 1)) + .4 * b.noise(260)) * .20)       # fibres rubbed up
    crease = b.scratches(14, (.05, .5), width=1.1)
    c = lay(lay(c, (.34, .24, .15), crease * .6), (.30, .21, .13), b.scratches(220, (.005, .08), width=.6) * .40)
    y = b.y - .5
    tape = step(-.0535, -.0515, y) * (1 - step(.0515, .0535, y))
    wrinkle = b.noise(60, (1, 5), .5)
    c = lay(c, ramp(.5 + .3 * wrinkle, (.50, .33, .16), (.60, .41, .21), (.72, .54, .32)), tape * .88)
    c = c * (1 - .4 * (np.exp(-((np.abs(y) - .0535) / .0018) ** 2)))[..., None]
    save("cardboard", c, .88 - .52 * tape + .08 * wrinkle * tape, None,
         .5 + .10 * flute * (1 - tape) - .4 * crease + .12 * tape + .10 * wrinkle * tape, 4)


def sponge():
    """Open-cell foam."""
    b = Brush("sponge", 512)
    p1, p2 = b.noise(34, rough=0), b.noise(80, rough=0)
    pore = np.maximum(step(.35, .65, p1), .8 * step(.5, .8, p2))
    h = 1 - pore + .1 * b.noise(150)
    c = ramp(np.clip(1 - pore + .1 * b.noise(5), 0, 1), (.42, .27, .04), (.80, .61, .13), (.93, .77, .27))
    c = lay(c, (.42, .34, .20), step(0, 1, b.noise(4)) * .4)
    save("sponge", c, .95 + 0 * h, None, h, 8)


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
    """Hazard tape, one tile 12 cm long and one tape wide: bold stripes, scuffed, lifting and torn at the edges."""
    b = Brush("hazard", 512)
    stripe = (b.x * 2 + b.y * .5) % 1
    k = step(.0, .012, stripe) * (1 - step(.5, .512, stripe))
    c = lay(np.ones((b.s, b.s, 3)) * (.83, .62, .09), (.085, .083, .08), k)
    c = c * (1 + .07 * b.noise(120, rough=.4) + .08 * b.noise(5))[..., None]
    c = lay(c, (.40, .37, .32), np.clip(.35 + .3 * b.noise(10) + .4 * b.noise(120, rough=.6), 0, 1) * .36)
    c = lay(c, (.64, .60, .53), b.scratches(200, (.02, .16), (-.4, .4), width=.7) * .5)
    edge = np.minimum(b.y, 1 - b.y)
    torn = step(.0, .02, .035 + .05 * b.noise(30) - edge)
    worn = np.maximum(torn, step(.92, .98, b.noise(26) + .5 * b.noise(140)))
    c = lay(c, CONCRETE, worn * .95)
    save("hazard", c, .50 + .16 * b.noise(20) + .32 * worn, None, .5 - .4 * worn + .08 * b.noise(40), 3)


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
    crepe = b.noise(130, (1, 9), .2)
    c = ramp(.55 + .22 * crepe + .16 * b.noise(5), (.66, .56, .38), (.78, .69, .50), (.87, .79, .61))
    c = lay(c, (.42, .34, .24), np.clip(.2 + .3 * b.noise(14) + .4 * b.noise(120, (1, 3), .5), 0, 1) * .34)
    edge = np.minimum(b.y, 1 - b.y)
    c = c * (1 - .35 * np.exp(-(edge / .03) ** 2))[..., None]
    save("masking", c, .74 + .08 * crepe, None, .5 + .25 * crepe, 4)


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
    """Spilt gloss paint, tinted by the material: level, with faint streaks where the pigment has not mixed in."""
    b = Brush("wet-paint 2", 512)
    q = b.noise(4) + .22 * b.noise(12)
    swirl = .5 + .5 * np.sin(11 * q)
    g = .90 + .05 * swirl
    c = lay(np.stack([g, g, g], -1), (.62, .58, .52), b.dots(26, (.001, .004)) * .5)
    save("wet-paint", c, .15 + .05 * step(0, 1, b.noise(7)), None, .5 + .10 * b.noise(6), 2)


def oil():
    """Old engine oil lying on the floor: brown-black and level, with specks of dust on it."""
    b = Brush("oil", 512)
    g = .88 + .06 * b.noise(6)
    c = np.stack([g, g * .93, g * .84], -1)
    c = lay(c, (5, 4.6, 4), b.dots(60, (.0008, .0022)) * .35)
    save("oil", np.clip(c, 0, 1), .06 + .05 * step(.4, 1, b.noise(9)), None, .5 + .10 * b.noise(5), 1.2, size=256)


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


SURFACES = {"bench": bench, "timber": timber, "lumber": lumber, "foam": foam, "ply": ply, "crate": crate, "pegboard": pegboard, "plaster": plaster,
            "garage-door": door, "enamel": enamel_maps, "steel": steel, "alloy": alloy, "rust-paint": rust_paint,
            "tyre": tyre, "rubber": rubber, "plastic": plastic, "plastic-black": plastic_black, "fabric": fabric,
            "cardboard": cardboard, "sponge": sponge, "griptape": griptape, "hazard": hazard, "masking": masking, "belt": belt,
            "floor-paint": floor_paint, "chequer": chequer, "wet-paint": wet_paint, "oil": oil, "ramp-rubber": ramp_rubber}
for colour, srgb in ENAMELS.items():
    SURFACES["enamel-" + colour] = lambda colour=colour, srgb=srgb: enamel("enamel-" + colour, srgb)

if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(SURFACES)
    for key in wanted:
        SURFACES[key]()
        print("painted", key, flush=True)
