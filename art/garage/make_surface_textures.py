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
            dx = np.abs(self.x - self.rng.random()); dy = np.abs(self.y - self.rng.random())
            d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy))
            out = np.maximum(out, np.clip((r - d) * self.s + .5, 0, 1))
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


def save(name, rgb=None, rough=None, metal=None, height=None, relief=1.0):
    """relief: how many pixels tall a height of 1 stands. Roughness and relief are kept at 512, or 256 for the
    fine-grained surfaces in FINE, whose noisy relief would otherwise be half the download."""
    size = 256 if name in FINE else 512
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
def wood(b, boards, dark, mid, light, rings=9, knots=2, sway=.55):
    """Sawn boards with the grain along U. Returns colour, height (0..1) and the gap mask."""
    s = b.s
    rgb, height, gap = np.zeros((s, s, 3)), np.zeros((s, s)), np.zeros((s, s))
    sway_field, fibre = b.noise(5, (5, 1), .6), b.noise(260, (28, 1), .25)
    fine, pores = b.noise(400, (55, 1), .1), b.noise(300, (16, 1), .1)
    for k in range(boards):
        lo, hi = round(k * s / boards), round((k + 1) * s / boards)
        roll = b.rng.integers(0, s)
        v = np.linspace(0, 1, hi - lo, endpoint=False)[:, None]
        field = lambda a: np.roll(a, roll, 1)[lo:hi]
        # Growth rings, wide in the middle of the board and tight at its edges (a flat-sawn face).
        centre = b.rng.uniform(.3, .7)
        q = rings * np.abs(v - centre) ** .8 * np.sign(v - centre) + sway * 2 * field(sway_field)
        u = b.x[lo:hi]
        knot_dark = np.zeros_like(u)
        for _ in range(b.rng.poisson(knots)):
            ku, kv, kr = b.rng.random(), b.rng.uniform(.2, .8), b.rng.uniform(.006, .017)
            du = np.abs(u - ku); du = np.minimum(du, 1 - du)
            d = np.hypot(du / 1.7, (v - kv) / boards) / kr
            q = q + 2.6 * np.exp(-(d / 2.4) ** 2)          # the grain flows round it
            knot_dark = np.maximum(knot_dark, np.exp(-(d / .95) ** 4) + .45 * np.exp(-((d - 1.1) / .28) ** 2))
        saw = q % 1.0
        late = step(.45, .93, saw) * (1 - step(.95, 1, saw))   # soft early wood, then a sharp dark line
        t = .60 - .31 * late + .20 * field(fibre) + .10 * field(fine) + b.rng.uniform(-.09, .09)
        c = ramp(np.clip(t, 0, 1), dark, mid, light) * b.rng.uniform(.9, 1.06)
        c = c * (1 - .28 * step(.55, 1, field(pores)))[..., None]
        c = lay(c, np.array(dark) * .5, .85 * knot_dark)
        rgb[lo:hi] = c
        height[lo:hi] = .55 - .16 * late + .16 * field(fibre) - .1 * step(.55, 1, field(pores)) - .1 * knot_dark
        if boards > 1:
            edge = np.minimum(np.arange(hi - lo), np.arange(hi - lo)[::-1])[:, None] * np.ones((1, s))
            gap[lo:hi] = 1 - step(0, 2.6 * s / 1024, edge)
    height = height * (1 - gap)
    rgb = lay(rgb, np.array(dark) * .22, .9 * gap)
    return rgb, height, gap


def bench():
    """Old workbench top: glued boards, dark with handling, rings, oil and paint drips, dents."""
    b = Brush("bench", 1024)
    rgb, h, gap = wood(b, 6, (.24, .13, .065), (.47, .30, .165), (.63, .44, .27), rings=7, knots=.35)
    dirt = step(-.1, .9, b.noise(9)) * .5 + step(.1, 1, b.noise(40)) * .25
    rgb = lay(rgb, (.16, .10, .06), dirt * .55)
    wear = step(.25, 1.0, b.noise(5) + .25 * b.noise(120, (8, 1)))
    rgb = lay(rgb, (.70, .53, .36), wear * .28)
    oil = step(.62, .80, b.noise(7) + .12 * b.noise(60))
    rgb = lay(rgb, (.07, .045, .03), oil * .62)
    cuts = b.scratches(110, (.03, .22), width=.7)
    pale = b.scratches(70, (.02, .12), width=.7)
    rgb = lay(lay(rgb, (.11, .07, .04), cuts * .75), (.78, .63, .46), pale * .5)
    rings = np.zeros_like(h)
    for x, y, r in ((.24, .3, .052), (.71, .66, .044)):          # tins that stood here
        d = np.hypot(b.x - x, b.y - y)
        rings = np.maximum(rings, np.exp(-((d - r) / .0028) ** 2) * step(-.7, .4, b.noise(8)))
    rgb = lay(rgb, (.12, .075, .05), rings * .6)
    for colour, n in (((.80, .78, .73), 26), ((.16, .36, .24), 9), ((.70, .33, .10), 7)):
        rgb = lay(rgb, colour, b.dots(n, (.0008, .0032)) * .85)
    h = h - .45 * cuts - .25 * pale - .35 * b.dots(26, (.0015, .004))
    save("bench", rgb, .62 + .16 * dirt - .30 * oil - .10 * wear + .2 * gap + .07 * b.noise(80), None, h, 5)


def timber():
    """Planed pine: battens, broom handle, shelf."""
    b = Brush("timber", 1024)
    rgb, h, gap = wood(b, 4, (.50, .33, .17), (.70, .52, .32), (.83, .67, .46), rings=6, knots=.6)
    grime = step(.0, 1, b.noise(7) + .3 * b.noise(60, (5, 1)))
    rgb = lay(rgb, (.33, .24, .15), grime * .38)
    marks = b.scratches(60, (.03, .2))
    rgb = lay(rgb, (.30, .20, .12), marks * .5)
    save("timber", rgb, .66 + .12 * grime + .06 * b.noise(90), None, h - .3 * marks, 4)


def ply():
    """Ply plank that cars drive up: broad figure, black tyre scuffs along it, grey dirt, screw heads."""
    b = Brush("ply", 1024)
    rgb, h, _ = wood(b, 1, (.50, .345, .20), (.69, .52, .335), (.80, .64, .45), rings=11, knots=1.2, sway=1.5)
    grime = step(-.1, 1, b.noise(6) + .35 * b.noise(50))
    rgb = lay(rgb, (.30, .25, .19), grime * .42)
    tyre = np.zeros_like(h)
    for _ in range(9):
        y0, w = b.rng.random(), b.rng.uniform(.006, .012)
        path = y0 + b.rng.uniform(-.05, .05) * np.sin(2 * np.pi * (b.x + b.rng.random()))
        d = np.abs(b.y - path % 1); d = np.minimum(d, 1 - d)
        tyre = np.maximum(tyre, np.exp(-(d / w) ** 4) * step(-.35, .7, b.noise(10, (3, 1))) * b.rng.uniform(.4, 1))
    tyre *= .65 + .35 * b.noise(200)
    rgb = lay(rgb, (.12, .105, .09), tyre * .55)
    marks = b.scratches(90, (.02, .25), (-.5, .5))
    rgb = lay(rgb, (.30, .20, .12), marks * .5)
    screws = b.dots(5, (.0042, .0046))
    rgb = lay(lay(rgb, (.18, .12, .08), np.clip(b.blur(screws, 5) * 1.6, 0, 1) * .6), (.42, .41, .39), screws)
    save("ply", rgb, .70 + .1 * grime - .18 * tyre + .05 * b.noise(90) - .3 * screws, screws,
         h - .3 * marks - .5 * screws, 4)


def crate():
    """Rough-sawn pallet pine, greyed, with saw marks, nail heads and rust runs."""
    b = Brush("crate", 1024)
    rgb, h, gap = wood(b, 5, (.36, .25, .15), (.58, .44, .29), (.72, .58, .41), rings=5, knots=.8)
    grey = step(-.4, .9, b.noise(8) + .5 * b.noise(120, (20, 1)))
    rgb = lay(rgb, (.47, .43, .37), grey * .45)
    saw = .5 + .5 * np.sin(2 * np.pi * (31 * b.x + 1.6 * b.noise(4) + .5 * b.noise(40)))
    saw = saw * step(.1, 1.1, b.noise(6) + .5 * b.noise(60))
    rgb = rgb * (1 - .08 * saw)[..., None]
    grime = step(.1, 1, b.noise(10) + .3 * b.noise(70))
    rgb = lay(rgb, (.20, .15, .10), grime * .5)
    nails = b.dots(12, (.0035, .0045))
    stain = np.clip(b.blur(nails, 7) * 5, 0, 1)
    rgb = lay(lay(rgb, (.30, .15, .07), stain * .6), (.33, .24, .18), nails)
    save("crate", rgb, .82 + .1 * grey + .05 * b.noise(90) - .2 * nails, .6 * nails, h - .12 * saw - .3 * nails, 6)


def pegboard():
    """Tempered hardboard: 16 x 16 holes with worn rims, drips of grime under them."""
    b = Brush("pegboard", 1024)
    c = ramp(.5 + .3 * b.noise(200) + .25 * b.noise(6), (.34, .23, .14), (.46, .33, .21), (.56, .42, .28))
    p = b.s / 16
    yy, xx = np.mgrid[0:b.s, 0:b.s]
    d = np.hypot((xx % p) - p / 2, (yy % p) - p / 2)
    hole, rim = 1 - step(6.5, 8.5, d), np.exp(-((d - 10.5) / 2.2) ** 2)
    c = lay(c, (.66, .52, .37), rim * .4 * step(-.5, .6, b.noise(12)))
    c = lay(c, (.2, .14, .09), step(.2, 1, b.noise(8)) * .4)
    c = lay(c, (.25, .17, .1), b.scratches(50, (.03, .2)) * .5)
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
    c = lay(c, (.46, .40, .31), step(.35, 1.1, b.noise(5)) * .35)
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
    b = Brush("enamel", 512)
    f = b.noise(11, rough=.8) + .32 * b.noise(90, rough=.5)
    chip = step(1.00, 1.04, f)
    rim = step(.90, 1.0, f) * (1 - chip)
    fine = step(.93, .97, b.noise(70, rough=.3)) * step(.0, .8, b.noise(6))
    chip = np.maximum(chip, fine)
    scr = b.scratches(70, (.04, .45))
    deep = b.scratches(9, (.08, .4), width=.9)
    dust = step(-.3, 1.0, b.noise(5) + .3 * b.noise(50))
    drip = step(.25, 1.1, b.noise(40, (1, 10), .6))
    return b, chip, rim, scr, deep, dust, drip


def enamel(name, base):
    b, chip, rim, scr, deep, dust, drip = enamel_masks()
    base = np.array(base)
    fade = b.noise(4)
    c = base * (1 + .10 * fade + .035 * b.noise(200, rough=.3))[..., None]
    c = lay(c, base * .55 + np.array((.36, .33, .29)) * .45, dust * .30)       # dust and faded paint
    c = lay(c, base * .45, drip * .16)                                        # grime runs
    c = lay(c, base * .5 + .42, scr * .42)                                    # paint scuffed pale
    c = lay(c, (.30, .16, .09), np.clip(b.blur(chip, 5) * 1.8, 0, 1) * .45)    # rust bleeding from the chips
    c = lay(c, base * .45, rim * .55)
    steel = ramp(.5 + .5 * b.noise(60), (.20, .12, .085), (.33, .25, .20), (.47, .45, .43))
    m = np.clip(np.maximum(chip, deep * .8), 0, 1)[..., None]
    write(name, c * (1 - m) + steel * m)


def enamel_maps():
    b, chip, rim, scr, deep, dust, drip = enamel_masks()
    peel = b.noise(130, rough=.2)
    save("enamel", None, .30 + .22 * dust + .12 * drip + .18 * scr + .34 * chip, .35 * chip,
         .6 - .5 * chip - .3 * deep - .08 * scr + .035 * peel, 4)


ENAMELS = {"red": (.70, .115, .09), "maroon": (.60, .13, .12), "green": (.13, .43, .19), "teal": (.10, .53, .555),
           "grey": (.52, .545, .555), "white": (.84, .83, .79), "tin-green": (.21, .50, .32), "orange": (.83, .43, .12)}


# --------------------------------------------------------------- bare metal
# Half metal: pure metal only shows reflections, and the shed's are dim, so it would miss the baked window light.
METAL = .5


def steel():
    """Handled, brushed steel: brush lines along U, smears, fine scratches, a little rust creeping in."""
    b = Brush("steel", 512)
    brush = b.noise(256, (40, 1), .1)
    smear = step(-.4, .9, b.noise(7) + .3 * b.noise(40))
    scr = b.scratches(90, (.04, .5))
    c = ramp(.5 + .24 * brush + .24 * b.noise(6), (.44, .45, .46), (.60, .61, .615), (.76, .77, .775))
    c = lay(c, (.34, .33, .31), smear * .40)
    c = lay(c, (.90, .90, .90), scr * .6)
    r = b.noise(20) + .4 * b.noise(120)
    rust = step(.95, 1.12, r)
    c = lay(lay(c, (.45, .33, .24), step(.72, 1.0, r) * .5), (.33, .17, .09), rust * .85)
    save("steel", c, .27 + .22 * smear + .09 * brush + .12 * scr + .45 * rust, METAL * (1 - rust), .5 + .1 * brush - .15 * scr - .1 * rust, 1.1)


def alloy():
    """Sand-cast engine alloy: pitted, oily in the hollows."""
    b = Brush("alloy", 512)
    grain = b.noise(200, rough=.2)
    oil = step(-.1, .9, b.noise(8) + .25 * b.noise(60))
    c = ramp(.5 + .3 * grain, (.40, .40, .39), (.52, .52, .51), (.63, .63, .62))
    c = lay(c, (.13, .11, .09), oil * .6)
    save("alloy", c, .50 + .1 * grain - .12 * oil, METAL * (1 - .8 * oil), .5 + .3 * grain, 4)


def rust_maps():
    """Roughness and relief for the oil drum's own colour picture (rust-paint.png), read from that picture."""
    img = bpy.data.images.load(os.path.join(TEX, "rust-paint.png"))
    s = img.size[0]
    px = np.empty(s * s * 4, np.float32)
    img.pixels.foreach_get(px)
    rgb = px.reshape(s, s, 4)[::-1, :, :3]
    b = Brush("rust-paint", s)
    dark = 1 - step(.14, .36, rgb @ np.array((.4, .4, .2)))
    scale = b.noise(150, rough=.4)
    save("rust-paint", None, .58 + .30 * dark + .08 * scale, .0 * dark, .6 - .35 * dark + .25 * dark * scale + .05 * scale, 6)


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
    c = lay(c, (.62, .59, .54), step(0, 1, b.noise(8) + .3 * b.noise(80)) * .5)
    c = lay(c, (.42, .40, .38), b.scratches(50, (.02, .15)) * .5)
    save("rubber", c, .82 + .1 * b.noise(20), None, .5 + .3 * b.noise(180, rough=.2), 3)


def plastic_masks(name):
    b = Brush("plastic", 512)
    grain = b.noise(220, rough=.15)
    scr = b.scratches(130, (.02, .22))
    dust = step(-.2, 1, b.noise(7) + .35 * b.noise(60))
    return b, grain, scr, dust


def plastic():
    """Moulded plastic, tinted by the material: textured skin, handling scuffs, grime."""
    b, grain, scr, dust = plastic_masks("plastic")
    g = .84 + .03 * grain + .05 * b.noise(5)
    c = np.stack([g, g, g], -1)
    c = lay(c, (.55, .51, .45), dust * .42)
    c = lay(c, (.99, .99, .98), scr * .55)
    c = lay(c, (.30, .27, .24), step(.75, 1.05, b.noise(26) + .2 * b.noise(100)) * .45)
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
    c = lay(c, (.42, .37, .30), step(.0, 1, b.noise(6) + .3 * b.noise(40)) * .45)
    c = lay(c, (.24, .20, .16), step(.7, 1, b.noise(9)) * .5)
    save("fabric", c, .95 + 0 * g, None, thread, 5)


def cardboard():
    """Kraft board: flutes showing through, fibres, creases, scuffs, water stain, a strip of parcel tape."""
    b = Brush("cardboard", 1024)
    flute = .5 + .5 * np.sin(2 * np.pi * 90 * b.y)
    c = ramp(.5 + .16 * b.noise(300, (5, 1), .2) + .2 * b.noise(6) + .06 * (flute - .5), (.49, .355, .215), (.60, .45, .285), (.69, .54, .36))
    c = lay(c, (.36, .25, .15), step(.0, 1, b.noise(9) + .3 * b.noise(80)) * .32)
    n = b.noise(4)
    c = lay(c, (.40, .285, .17), step(.42, .46, n) * .28 + np.exp(-((n - .44) / .022) ** 2) * .38)   # dried water stain
    c = lay(c, (.80, .68, .52), step(.70, .95, b.noise(24) + .35 * b.noise(150)) * .45)              # fibres rubbed up
    crease = b.scratches(12, (.15, .6), width=1.2)
    c = lay(lay(c, (.34, .24, .15), crease * .6), (.30, .21, .13), b.scratches(50, (.02, .12)) * .45)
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
CONCRETE = (.37, .355, .335)


def hazard():
    """Hazard tape, one tile 12 cm long and one tape wide: bold stripes, scuffed, lifting and torn at the edges."""
    b = Brush("hazard", 512)
    stripe = (b.x * 2 + b.y * .5) % 1
    k = step(.0, .012, stripe) * (1 - step(.5, .512, stripe))
    c = lay(np.ones((b.s, b.s, 3)) * (.83, .62, .09), (.085, .083, .08), k)
    c = c * (1 + .07 * b.noise(120, rough=.4) + .08 * b.noise(5))[..., None]
    c = lay(c, (.36, .33, .28), step(-.1, 1, b.noise(8) + .3 * b.noise(70)) * .42)
    c = lay(c, (.60, .56, .48), b.scratches(70, (.03, .25), (-.4, .4)) * .5)
    edge = np.minimum(b.y, 1 - b.y)
    torn = step(.0, .02, .035 + .05 * b.noise(30) - edge)
    worn = np.maximum(torn, step(.92, .98, b.noise(18) + .4 * b.noise(110)))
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
    worn = step(.35, .9, b.noise(26) + .4 * b.noise(110))
    c = lay(c, (.86, .84, .78), arrow * (1 - .55 * worn))
    c = lay(c, (.84, .62, .08), line * (1 - .45 * worn))
    save("belt", c, .74 + .08 * b.noise(40), None, .5 + .3 * rib, 2)


def masking():
    """Masking tape: crêpe wrinkles across it, grubby, edges curling."""
    b = Brush("masking", 512)
    crepe = b.noise(130, (1, 9), .2)
    c = ramp(.55 + .22 * crepe + .16 * b.noise(5), (.66, .56, .38), (.78, .69, .50), (.87, .79, .61))
    c = lay(c, (.42, .33, .22), step(.0, 1, b.noise(9) + .35 * b.noise(60)) * .40)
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
    """Spilt paint, tinted by the material: skinned over, swirled, a little dust stuck to it."""
    b = Brush("wet-paint", 512)
    q = b.noise(5) + .25 * b.noise(14)
    swirl = .5 + .5 * np.sin(9 * q)
    g = .88 + .07 * swirl
    c = lay(np.stack([g, g, g], -1), (.55, .50, .44), step(.80, 1, b.noise(40)) * .4)
    save("wet-paint", c, .13 + .10 * step(0, 1, b.noise(7)), None, .5 * swirl * .5 + .3 * b.noise(10), 5)


def concrete_maps():
    """Roughness for the floor, read from its colour: dark oily patches are smoother, pale dusty ones matt."""
    img = bpy.data.images.load(os.path.join(TEX, "concrete.png"))
    s = img.size[0]
    px = np.empty(s * s * 4, np.float32)
    img.pixels.foreach_get(px)
    lum = px.reshape(s, s, 4)[::-1, :, :3].mean(-1)
    while lum.shape[0] > 512:
        lum = half(lum)
    b = Brush("concrete", 512)
    broad = b.blur(lum, 5)
    dark = np.clip((broad.mean() - broad) / (2.5 * broad.std()), 0, 1)
    save("concrete", None, .80 - .34 * dark + .07 * b.noise(60) + .06 * b.noise(6))


SURFACES = {"bench": bench, "timber": timber, "ply": ply, "crate": crate, "pegboard": pegboard, "plaster": plaster,
            "garage-door": door, "enamel": enamel_maps, "steel": steel, "alloy": alloy, "rust-paint": rust_maps,
            "tyre": tyre, "rubber": rubber, "plastic": plastic, "plastic-black": plastic_black, "fabric": fabric,
            "cardboard": cardboard, "sponge": sponge, "griptape": griptape, "hazard": hazard, "masking": masking, "belt": belt,
            "floor-paint": floor_paint, "chequer": chequer, "wet-paint": wet_paint, "concrete": concrete_maps}
for colour, srgb in ENAMELS.items():
    SURFACES["enamel-" + colour] = lambda colour=colour, srgb=srgb: enamel("enamel-" + colour, srgb)

if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(SURFACES)
    for key in wanted:
        SURFACES[key]()
        print("painted", key, flush=True)
