"""Paint the home office's own surfaces into art/office/textures, with the Garage Shed's brushes. Run headless:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/make_textures.py
    ... -- walnut rug          only those
Same layout as the garage's pictures: <name>.png colour, -orm.png roughness and metal, -nrm.png relief."""
import os
import sys
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "garage"))
import make_surface_textures as kit                                    # noqa: E402
from make_surface_textures import Brush, beside, lay, save, step  # noqa: E402

kit.TEX = os.path.join(HERE, "textures")


class Tree:
    """Boards sawn from a trunk. The picture is a stack of boards, one above another, each with its grain along U; the
    models lay every floorboard and stave on a piece of its own (lay_boards in build_office_art.py). All lengths are in
    millimetres: `long` is what the picture covers along the grain and `wide` how broad each board is."""

    def __init__(self, name, boards, long, wide, size=2048):
        self.s, self.boards, self.long, self.wide = size, boards, long, wide
        self.rng = np.random.default_rng(zlib.crc32(name.encode()))
        self.fu = np.fft.fftfreq(size, long / size)[None, :]                    # waves per millimetre, each way
        self.fv = np.fft.fftfreq(size, boards * wide / size)[:, None]
        self.edge = [round(k * size / boards) for k in range(boards + 1)]
        self.u = np.arange(size)[None, :] / size * long

    def noise(self, along, across, over=None):
        """Noise with features about this many millimetres long and broad, spread 1 about 0. over: none broader than that."""
        amp = np.exp(-2 * ((self.fu * along) ** 2 + (self.fv * across) ** 2))
        if over:
            amp = amp * (1 - np.exp(-2 * (self.fv * over) ** 2))
        amp[0, 0] = 0
        out = np.real(np.fft.ifft2(np.fft.fft2(self.rng.standard_normal((self.s, self.s))) * amp))
        return out / out.std()

    def slow(self, along, count=1):
        """A line that wanders along a board and meets itself at the end."""
        amp = np.exp(-2 * (self.fu[0] * along) ** 2)
        amp[0] = 0
        out = np.real(np.fft.ifft(np.fft.fft(self.rng.standard_normal(self.s)) * amp))
        return (out / out.std())[None, :]

    def saw(self, ring, uneven, flat, knots=()):
        """How far through its year each point is (0 spring to 1 autumn), and which year, for every board. flat: the share
        of boards sawn near the heart, which show arches; the others show long, close lines. knots: (board, place along, size)."""
        s, rng = self.s, self.rng
        year, part, knot = np.zeros((s, s)), np.zeros((s, s)), np.zeros((s, s))
        waver = 1.5 * self.noise(260, 26) + .34 * self.noise(70, 7) + .10 * self.noise(22, 2.5)
        for k in range(self.boards):
            lo, hi = self.edge[k], self.edge[k + 1]
            v = (np.arange(hi - lo)[:, None] + .5) / (hi - lo) * self.wide - self.wide / 2
            arches = (k * .618 + .2) % 1 < flat
            heart = rng.uniform(-.28, .28) * self.wide if arches else rng.choice([-1, 1]) * rng.uniform(.9, 2.2) * self.wide
            deep = rng.uniform(16, 34) if arches else rng.uniform(30, 120)
            heart = heart + self.wide * .035 * self.slow(self.long * .30)
            # A trunk is never straight, so the saw climbs in and out through the rings: that is what draws the arches.
            deep = deep + (rng.uniform(6, 11) if arches else 4) * self.slow(self.long * .23) + 1.1 * self.slow(self.long * .06)
            r = np.sqrt((v - heart) ** 2 + deep ** 2) + waver[lo:hi]
            for board, place, size in knots:
                if board != k:
                    continue
                du = (self.u - place * self.long + self.long / 2) % self.long - self.long / 2
                dv = v - rng.uniform(-.22, .22) * self.wide
                far = np.hypot(du / 1.9, dv) * (1 + .20 * self.noise(16, 9)[lo:hi]) / size
                r = r + size * 3.2 * np.exp(-(np.hypot(du / 4.2, dv) / (size * 2.6)) ** 1.6)
                # Its own rings, a split heart, bark round it, and a shade that trails off along the grain.
                trail = .42 * np.exp(-(du / (size * 8)) ** 2 - (dv / (size * 1.5)) ** 2)
                split = step(.9, .2, np.abs(dv + .10 * du) / size * 3 + np.abs(du) / size * .55)
                knot[lo:hi] = np.maximum(knot[lo:hi], np.maximum(trail, step(1.25, .75, far) * (.78 + .20 * np.sin(far * 17) + 1.0 * split)))
            widths = ring * np.exp(uneven * rng.standard_normal(600)) * np.exp(.35 * np.interp(np.arange(600), np.arange(0, 600, 9), rng.standard_normal(67)))
            rings = np.concatenate([[0], np.cumsum(widths)])
            r = np.clip(r - r.min() + 1, 0, rings[-2])
            which = np.searchsorted(rings, r, side="right") - 1
            part[lo:hi] = (r - rings[which]) / widths[which]
            year[lo:hi] = which + 1000 * k
        return year, part, knot

    def each(self, low, high):
        """One random number for each board, as a picture."""
        return np.repeat(self.rng.uniform(low, high, self.boards), np.diff(self.edge))[:, None] * np.ones((1, self.s))

    def by_year(self, year, seed=0):
        rand = np.random.default_rng(self.rng.integers(1 << 30) + seed).standard_normal(1000 * self.boards + 1000)
        return rand[year.astype(int)]

    def across_rings(self, year, part, smooth):
        """Colour that drifts over many years' growth and follows the rings."""
        rand = self.rng.standard_normal(1000 * self.boards + 1002)
        size = int(smooth * 3) * 2 + 1
        bell = np.exp(-((np.arange(size) - size // 2) / smooth) ** 2)
        line = np.convolve(rand, bell / np.sqrt((bell ** 2).sum()), "same")
        y = year.astype(int)
        return line[y] * (1 - part) + line[y + 1] * part


def tint(t, *stops):
    return kit.ramp(np.clip(t, 0, 1), *stops)


def planks():
    """Oiled oak floorboards, eight in the picture. Oak has its big pores in the spring wood: thousands of short dark
    dashes that gather into the lines of the grain, round arches and knots. A fine groove along both sides."""
    t = Tree("oak 3", 8, 2600, 155)
    year, part, knot = t.saw(4.6, .34, .62, ((1, .30, 6), (4, .72, 9), (6, .15, 4), (6, .62, 6)))
    spring = step(.50, .12, part) * step(0, .05, part)
    dashes = t.noise(15, .62, 5)
    pore = step(.75, 1.6, dashes + 1.9 * spring - 1.15) * (.35 + .65 * spring)
    fibre, silk, cloud = t.noise(60, .8, 6), t.noise(9, 3.5, 20), t.noise(420, 45)
    # Boards sawn towards the heart flash with pale rays across the grain.
    ray = step(1.5, 2.5, t.noise(7, 1.6)) * step(.5, 1, t.each(0, 1))
    tone = .60 + .06 * cloud + .07 * t.across_rings(year, part, 3) + .035 * t.by_year(year) - .10 * spring - .10 * step(.45, 1, part) * step(1, .95, part) + .035 * fibre + .012 * silk
    rgb = tint(tone, (.400, .300, .210), (.635, .525, .400), (.775, .690, .575))
    rgb = lay(rgb, (.84, .75, .62), ray * .30)
    rgb = lay(rgb, (.310, .205, .125), pore * .24)
    rgb = lay(rgb, (.300, .180, .100), np.clip(knot, 0, 1) * .74)
    rgb = lay(rgb, (.105, .065, .040), np.clip(knot - 1.12, 0, 1) * 1.1)
    rgb = rgb * t.each(.88, 1.05)[..., None] * (1 + t.each(-.006, .006)[..., None] * np.array([1, 0, -1.8]))
    v = np.concatenate([(np.arange(hi - lo) + .5) / (hi - lo) for lo, hi in zip(t.edge, t.edge[1:])])[:, None] * 155 * np.ones((1, t.s))
    side = np.minimum(v, 155 - v)
    rgb = lay(rgb, (.13, .085, .055), step(1.15, .45, side) * .88)
    rgb = lay(rgb, (.36, .25, .165), step(3.2, 1, side) * .30)
    rough = .50 + .035 * cloud + .16 * pore + .12 * step(2, .5, side) - .03 * fibre
    save("planks", rgb, rough, None, .75 - .42 * pore - .10 * step(.4, 1, part) - 1.5 * step(2.2, .3, side), 1.7, size=1024)


def walnut():
    """The desk tops: staves of oiled black walnut, eight in the picture, glued side to side with hardly a seam. Chocolate
    brown with purplish-black streaks that follow the rings, and fine pores all through."""
    t = Tree("black walnut 2", 8, 1900, 118)
    year, part, knot = t.saw(3.6, .38, .5, ((2, .44, 6),))
    fibre, cloud = t.noise(70, .55, 5), t.noise(330, 30)
    streak = t.across_rings(year, part, 2.2)
    broad = t.across_rings(year, part, 7)
    pore = step(1.15, 2.1, t.noise(9, .42, 4) + .35 * step(.5, 0, part))
    # Light plays across the figure where the fibres dip in and out of the surface.
    curl = t.noise(26, 60) * step(-.5, 1.2, t.noise(300, 60))
    tone = .52 + .085 * streak + .075 * broad + .05 * cloud - .11 * step(.45, 1, part) * step(1, .95, part) + .035 * fibre + .010 * curl
    rgb = tint(tone, (.150, .092, .066), (.300, .196, .138), (.445, .310, .220), (.560, .415, .305))
    rgb = lay(rgb, (.105, .064, .046), pore * .62)
    rgb = lay(rgb, (.115, .066, .045), np.clip(knot, 0, 1) * .72)
    rgb = rgb * t.each(.87, 1.10)[..., None] * (1 + t.each(-.025, .025)[..., None] * np.array([1, 0, -1.4]))
    v = np.concatenate([(np.arange(hi - lo) + .5) / (hi - lo) for lo, hi in zip(t.edge, t.edge[1:])])[:, None] * 118 * np.ones((1, t.s))
    rgb = lay(rgb, (.09, .055, .04), step(.45, .15, np.minimum(v, 118 - v)) * .55)
    save("walnut", rgb, .43 + .03 * cloud + .14 * pore - .02 * fibre, None, .7 - .5 * pore - .05 * step(.5, 1, part), 1.2, size=1024)


def painted():
    """Wood under two coats of satin paint: nearly white, to be coloured by the model. The grain shows through as relief,
    with the drag of the brush along it and a little dirt in the hollows."""
    t = Tree("pine 1", 2, 1400, 500, 1024)
    year, part, _ = t.saw(9, .35, 1)
    fibre, drag, cloud = t.noise(70, .8, 6), t.noise(150, 2.2, 8), t.noise(300, 60)
    rise = .30 * t.across_rings(year, part, 2) + .28 * fibre + .42 * drag
    tone = .93 + .016 * cloud + .020 * drag + .012 * fibre - .05 * step(.5, 1.9, -rise)
    save("painted", np.clip(np.repeat(tone[..., None], 3, -1), 0, 1), .50 + .05 * drag + .03 * cloud, None, .5 + .10 * rise, 1.1, size=1024)


def ply():
    """Birch plywood for the ramps and the drawer: pale, silky and calm, with the broad arches of a peeled veneer."""
    t = Tree("birch 1", 2, 1400, 500, 1024)
    year, part, _ = t.saw(15, .35, 1)
    fibre, cloud = t.noise(55, 1.3, 9), t.noise(300, 70)
    fleck = step(1.7, 2.5, t.noise(5, 1.1, 5))
    tone = .62 + .06 * cloud - .16 * step(.55, .97, part) * step(1, .97, part) + .04 * t.by_year(year) + .05 * fibre
    rgb = tint(tone, (.600, .455, .310), (.765, .630, .470), (.865, .760, .620))
    rgb = lay(rgb, (.56, .40, .26), fleck * .35)
    save("ply", rgb, .55 + .03 * cloud, None, .6 - .3 * fleck + .06 * fibre, .8, size=512)


def rug():
    """Hand-woven wool: ribs of weft beaten down over the warp, spun from fleece of slightly different shades."""
    b = Brush("rug 7", 1024)
    ribs, threads = 72, 150                                 # warp threads across, rows of weft along
    wave = .0016 * b.noise(20, (1, 1), .4) + .0012 * b.noise(60, (1, 3), .4)
    u, v = (b.x + wave) * ribs, (b.y + .8 * wave) * threads
    row = np.floor(v).astype(int) % threads
    a = u + .5 * (row % 2)
    c = v % 1 - .5
    over = .5 + .5 * np.cos(2 * np.pi * a)                 # each row goes over one warp and under the next
    plump = np.sqrt(np.clip(1 - (c / .55) ** 2, 0, 1)) * (.45 + .55 * over)
    twist = np.sin(2 * np.pi * (a * 2.5 + c * 1.6))
    yarn = b.rng.normal(0, 1, threads)
    yarn = .6 * yarn + .4 * np.roll(yarn, 1)
    heather, fuzz = b.noise(180, (3, 1), .2), b.noise(420, (1.5, 1), .1)
    t = .70 + .15 * plump + .030 * twist * plump + .022 * yarn[row] + .045 * heather + .035 * fuzz + .035 * b.noise(4)
    save("rug", np.stack([t * 1.01, t, t * .985], -1), .95 + 0 * t, None, .8 * plump + .07 * twist * plump + .09 * fuzz, 4.2, size=512)


def paving():
    """The yard outside: sawn sandstone slabs with sanded joints, out in the weather."""
    b = Brush("paving 2", 1024)
    joint = np.ones((1024, 1024))
    slab = np.zeros((1024, 1024))
    rows = (0, .30, .55, .80, 1)
    for k, (lo, hi) in enumerate(zip(rows, rows[1:])):
        cuts = sorted(((k * .37 + x) % 1) for x in (.0, .34, .62))
        inside = (b.y >= lo) & (b.y < hi)
        near = np.minimum(b.y - lo, hi - b.y)
        gap = np.min([np.abs((b.x - x + .5) % 1 - .5) for x in cuts], axis=0)
        joint = np.where(inside, np.minimum(near, gap), joint)
        slab = np.where(inside, k * 3 + np.sum([b.x > x for x in cuts], axis=0) % 3, slab)
    edge = joint + .0012 * b.noise(60, (1, 1), .5)
    tone = b.rng.uniform(-1, 1, 12)[slab.astype(int)]
    t = .56 + .05 * tone + .07 * b.noise(6) + .05 * b.noise(60, (1, 1), .6) + .04 * b.noise(400, (1, 1), .2)
    rgb = kit.ramp(np.clip(t, 0, 1), (.33, .31, .28), (.55, .52, .47), (.72, .69, .63))
    damp = step(.25, .9, b.noise(5))
    rgb = rgb * (1 - .16 * damp)[..., None]
    grout = step(.0068, .0040, edge)
    rgb = lay(rgb, (.27, .25, .22), grout * .85)
    rgb = lay(rgb, (.24, .29, .16), grout * step(.0, .7, b.noise(9)) * .75)
    save("paving", rgb, .85 - .1 * damp, None, .7 - .6 * grout + .05 * b.noise(200, (1, 1), .3), 3)


def roller():
    """Emulsion paint put on with a roller: nearly plain, with its fine orange peel."""
    b = Brush("roller", 512)
    peel = b.noise(70, (1, 1), .4)
    t = .945 + .012 * peel + .018 * b.noise(4)
    save("roller", np.stack([t, t, t], -1), .80 + .05 * peel, None, peel * .5 + .5, 2.2, size=256)


def card():
    """Uncoated card and book cloth: a fine weave under a little rubbing. Tinted by whatever it covers."""
    b = Brush("card", 512)
    weave = .5 + .25 * (np.sin(2 * np.pi * b.x * 128) + np.sin(2 * np.pi * b.y * 128))
    fleck = b.noise(200, (1, 1), .3)
    rub = b.scratches(60, (.02, .12), width=.7, bend=.4)
    t = .87 + .05 * weave + .04 * fleck + .03 * b.noise(5) + .06 * rub
    save("card", np.stack([t, t, t], -1), .76 - .08 * rub + .05 * fleck, None, weave * .7 + fleck * .2, 1.6, size=256)


def pages():
    """The edges of a block of paper: hundreds of fine lines along U."""
    b = Brush("pages", 512)
    line = b.noise(240, (60, 1), .1)
    t = .87 + .09 * line + .03 * b.noise(10, (3, 1))
    save("pages", np.stack([t, t * .975, t * .92], -1), .9 + 0 * t, None, line * .5 + .5, 1.6, size=256)


ALL = (walnut, planks, ply, rug, paving, roller, card, pages, painted)
if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for paint in ALL:
        if not only or paint.__name__ in only:
            paint()
            print("painted", paint.__name__, flush=True)
