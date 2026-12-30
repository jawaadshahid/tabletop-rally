"""What a family has brought to the Beach, and what the sea has: the things on and round the towel, the toys by the sandcastle, and
all that lies about on the sand. Each kind of shape in the layout has its model here; `scenery()` makes what has no shape there.
Nothing comes twice but shells, pebbles and worm casts, and no two of those are alike."""
import math
import random

import bmesh
from mathutils import Vector

from beach_plan import *                                                # noqa: F401,F403
from beach_plan import ROAD, U, X, Y, edges, kinds, back, beside, from_castle, in_hole, low_water, nearest, off_road, on_rocks, on_towel, plan
from beach_models import (CASTLE_SAND, DAMP_SAND, GREYS, MODELS, SAND, bucket_pie, cockle, crust, curved, limpet, model, mussel, near_road, retint, sand_drift, sand_high,
                          smooth, speckled, starfish, stick, weathered, whelk)
from making import Maker, linear, ring, toned                           # noqa: F401


def lofted(m, material, colour, rings, closed=True, smooth_faces=True):
    """A skin over rings of points, each ring a list of (x, y, z) with as many points as the others."""
    bm = bmesh.new()
    made = [[bm.verts.new(p) for p in ring_] for ring_ in rings]
    n = len(made[0])
    for a, b in zip(made, made[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if closed:
        bm.faces.new(made[0][::-1])
        bm.faces.new(made[-1])
    return m.add(bm, material, colour, smooth=smooth_faces)


def oval(rx, ry, z, n=20, cx=0.0, cy=0.0, squarish=1.0):
    """A ring of points round an oval; squarish above 1 makes it a rounded rectangle."""
    out = []
    for k in range(n):
        a = k * 2 * math.pi / n
        c, s = math.cos(a), math.sin(a)
        out.append((cx + rx * math.copysign(abs(c) ** (1 / squarish), c), cy + ry * math.copysign(abs(s) ** (1 / squarish), s), z))
    return out


# ------------------------------------------------------------------ the family's pitch
@model("Cool box")
def cool_box(m, s, w, d, h):
    """A cool box: a white lid with a handle folded flat on it, a body in one colour, sand up its sides."""
    rng = m.random
    body = lofted(m, "plastic", "#1f8f8a", [oval(w / 2 * .94, d / 2 * .94, 0, 28, squarish=3), oval(w / 2, d / 2, h * .8, 28, squarish=3)])
    speckled(body, .9, 1.04, 20)
    lofted(m, "plastic", "#f3f1ea", [oval(w / 2 * 1.03, d / 2 * 1.04, h * .8, 28, squarish=3), oval(w / 2 * 1.03, d / 2 * 1.04, h * .93, 28, squarish=3), oval(w / 2 * .93, d / 2 * .92, h, 28, squarish=3)])
    m.box("plastic", "#e7e4da", (w * .5, d * .46, .004), (0, 0, h), .002, corner=.02)
    line = [(-w * .4, 0, h * .86), (-w * .43, d * .2, h * .98), (-w * .3, d * .36, h + .008), (w * .3, d * .36, h + .008), (w * .43, d * .2, h * .98), (w * .4, 0, h * .86)]
    m.hose("plastic", "#1f8f8a", curved(line, 3), .011, 8, flat=.6)
    for e in (-1, 1):
        m.turned("plastic", "#e7e4da", [(.016, 0), (.016, .008), (0, .01)], (e * w * .4, -d / 2 * 1.0, h * .86), (math.pi / 2, 0, 0), sides=10)
    for k in range(8):
        a = k * .9
        sand_drift(m, (w / 2 + .02) * math.cos(a), (d / 2 + .02) * math.sin(a), .004, rng.uniform(.03, .06), k, high=.012)


@model("Beach bag")
def beach_bag(m, s, w, d, h):
    """A canvas tote slumped on the sand, broad blue stripes round it, its rope handles fallen to either side; out of its mouth
    stand a rolled-up towel, a magazine and the neck of a bottle."""
    n = 44
    sag = lambda a, t: 1 + .035 * math.sin(a * 5 + t * 3) * (1 - .3 * t) + .02 * math.sin(a * 9 + t * 7)
    # A bag is a soft box: its corners are round, and it bellies out near its foot.
    side = lambda a, t, wide: (w / 2 * wide * sag(a, t) * math.copysign(abs(math.cos(a)) ** .62, math.cos(a)), d / 2 * wide * sag(a, t + 1) * math.copysign(abs(math.sin(a)) ** .62, math.sin(a)))
    levels = [(t, 1.0 - .20 * t ** 2 - .10 * (1 - t) ** 4, h * .86 * t) for t in (k / 10 for k in range(11))]
    for (t0, w0, z0), (t1, w1, z1) in zip(levels, levels[1:]):
        band = int(t0 * 10 + .01) in (2, 3, 6, 7)
        lofted(m, "canvas", "#2e6da4" if band else "#efe6d0", [[(*side(k * 2 * math.pi / n, t, wide), z + .006 * math.sin(k * 6 * math.pi / n) * t) for k in range(n)] for t, wide, z in ((t0, w0, z0), (t1, w1, z1))], closed=False)
    lip = [(*side(k * 2 * math.pi / n, 1, .8), h * .86 + .006 * math.sin(k * 6 * math.pi / n)) for k in range(n)]
    m.hose("canvas", "#efe6d0", lip, .0045, 6, closed=True)
    lofted(m, "canvas", "#4a4438", [[(x * .985, y * .985, z - .002) for x, y, z in lip], [(x * .9, y * .9, z - h * .3) for x, y, z in lip]], closed=False)
    m.flat("canvas", "#8a7f69", [(x * .92, y * .92) for x, y, _ in lip], (0, 0, h * .72))
    # The towel, rolled: its end is a spiral.
    with m.moved((-w * .13, d * .02, h * .5), .3, .06, .1):
        r = d * .27
        m.turned("terry", "#f0745a", [(r, 0), (r, h * .5), (r * .94, h * .512), (0, h * .515)], sides=26)
        m.hose("terry", "#fbe3d6", [(r * .9 * t * math.cos(t * 19), r * .9 * t * math.sin(t * 19), h * .522 - .004 * t) for t in (k / 60 for k in range(4, 61))], .0035, 4)
    m.box("pages", "#f3efe4", (w * .3, .012, h * .42), (w * .17, d * .16, h * .55), .001, (.12, 0, -.15))
    m.box("matte", "#e8b93c", (w * .302, .0015, h * .422), (w * .172, d * .16 - .008, h * .55), .0005, (.12, 0, -.15))
    with m.moved((w * .2, -d * .1, h * .5), .4, .16, .1):
        m.turned("gloss", "#3f9fc0", [(.024, 0), (.024, h * .38), (.012, h * .46), (.011, h * .5)], sides=18)
        m.turned("gloss", "#f4f1e8", [(.0135, h * .47), (.0135, h * .55), (0, h * .555)], sides=18)
    for e in (-1, 1):                                           # and its handles, one up against it and one down on the sand
        up = .62 if e > 0 else .012
        m.hose("canvas", "#e2d6b6", curved([(-w * .2, e * d * .41, h * .8), (-w * .21, e * d * .52, h * .84), (-w * .12, e * d * .82, h * up), (w * .02, e * d * .95, h * up * .7 + .004), (w * .14, e * d * .8, h * up), (w * .2, e * d * .52, h * .84), (w * .19, e * d * .41, h * .8)], 6), .0085, 8, flat=.35)


@model("Deckchair")
def deckchair(m, s, w, d, h):
    """A deckchair folded down low: a beech frame and a sling of striped canvas, sagging."""
    rng = m.random
    wood = lambda: toned("#c9a36a", rng.uniform(.85, 1), .1)
    for e in (-1, 1):
        y = e * (d / 2 - .02)
        m.rod("new", wood(), (-w / 2, y, .012), (w / 2, y, h * .95), .011, 8)
        m.rod("new", wood(), (-w / 2 + .05, y * .92, h * .5), (w / 2 - .02, y * .92, .012), .011, 8)
    for x, z in ((-w / 2, .012), (w / 2, h * .95), (w / 2 - .02, .012), (-w / 2 + .05, h * .5)):
        m.rod("new", wood(), (x, -d / 2 + .02, z), (x, d / 2 - .02, z), .0105, 8)
    stripes, n, rows = ("#e0483c", "#f4efe3", "#e0483c", "#f4efe3", "#2f7fb6", "#f4efe3", "#e0483c", "#f4efe3", "#e0483c"), 9, 10
    for k in range(n):
        y0, y1 = (-.5 + k / n) * (d - .07), (-.5 + (k + 1) / n) * (d - .07)
        bm = bmesh.new()
        line = [[bm.verts.new((-w / 2 + w * t, y, .012 + (h * .95 - .012) * t - .07 * math.sin(math.pi * t) * (1 - .25 * abs(y) / d))) for y in (y0, y1)] for t in (j / rows for j in range(rows + 1))]
        for a, b in zip(line, line[1:]):
            bm.faces.new((a[0], a[1], b[1], b[0]))
        o = m.add(bm, "canvas", toned(stripes[k], .96, .04), as_drawn=True)
        for p in o.data.polygons:
            if p.normal.z < 0:
                p.flip()


LILO = (0, .004, .012, .022, .035, .1, .16, .22, .3, .36, .42, .5, .56, .62, .7, .78, .84, .9, .965, .978, .988, .996, 1)


@model("Lilo")
def lilo(m, s, w, d, h):
    """An air bed: long tubes welded side by side, a pillow at one end, a valve; a little sand on it and half the air gone."""
    rng, tubes = m.random, 6
    colours = ("#f2c230", "#f58a1f")
    for k in range(tubes):
        y = (k + .5 - tubes / 2) * d / tubes
        line = [(-w / 2 + .04 + (w - .26) * t, y, h * .46 * (1 - .12 * math.sin(math.pi * t) * (1 if k in (2, 3) else .4))) for t in LILO]
        o = m.hose("gloss", colours[k % 2], line, [d / tubes * .56 * max(.08, math.sqrt(max(0, 1 - max(0, 1 - min(t, 1 - t) / .035) ** 2)) * (1 - .04 * abs(math.sin(t * 47 + k)))) for t in LILO], 14, flat=h * .5 / (d / tubes * .56))
    pillow = m.pebble("gloss", "#f58a1f", (.2, d * .96, h), (w / 2 - .11, 0, 0), .5, cuts=4)
    m.turned("gloss", "#f6f2e6", [(.012, 0), (.012, .012), (.016, .014), (0, .016)], (w / 2 - .07, d * .3, h * .92), sides=10)
    for k in range(9):
        sand_drift(m, rng.uniform(-w / 2, w / 2 - .2), rng.uniform(-d / 2, d / 2), h * .5, rng.uniform(.01, .025), k, high=.003)


@model("Bucket")
def bucket(m, s, w, d, h):
    """A seaside bucket with battlements moulded round its foot, half full of wet sand, its handle down."""
    r = w / 2
    profile = [(r * .74, 0), (r * .74, h * .03), (r * .8, h * .05), (r * 1.0, h * .96), (r * 1.06, h * .97), (r * 1.06, h), (r * .96, h), (r * .78, h * .08), (0, h * .08)]
    m.turned("plastic", "#e0352b", profile, sides=28)
    m.turned("packed", toned(DAMP_SAND, .86, 0), [(r * .9, h * .6), (r * .5, h * .63), (0, h * .62)], sides=18)
    for k in range(8):                                          # the mould's battlements, upside down round its foot
        a = k * math.pi / 4
        m.box("plastic", "#c92d24", (r * .3, .006, h * .1), (r * .77 * math.cos(a), r * .77 * math.sin(a), 0), .002, (0, 0, a + math.pi / 2))
    arc = [(r * 1.07 * math.cos(a), r * 1.2 * math.sin(a) * .98, h * (.96 - .5 * math.sin(a))) for a in (k * math.pi / 12 for k in range(13))]
    m.hose("plastic", "#f6f2e6", arc, .0045, 6)
    for e in (-1, 1):
        m.turned("plastic", "#f6f2e6", [(.009, 0), (.009, .006), (0, .007)], (e * r * 1.05, 0, h * .95), (0, e * math.pi / 2, 0), sides=8)


@model("Sand pie")
def sand_pie(m, s, w, d, h):
    """What came out of a mould: each a different one. A plain bucket's, a fish, a star."""
    rng, which = m.random, int(s["n"].split(".")[-1])
    if which == 0:
        bucket_pie(m, w / 2, h, (0, 0, -.003), rng, .02, 8, .78)
        return
    tone = toned(CASTLE_SAND, rng.uniform(.92, 1.02), 0)
    if which == 1:                                              # a starfish mould
        outline = [(w / 2 * (1.0 if k % 2 == 0 else .46) * math.cos(k * math.pi / 5 + .3), w / 2 * (1.0 if k % 2 == 0 else .46) * math.sin(k * math.pi / 5 + .3)) for k in range(10)]
    else:                                                       # a fish: body and tail
        outline = [(w * .5 * x, w * .5 * y) for x, y in ((-1, 0), (-.75, .28), (-.3, .46), (.2, .4), (.55, .16), (.95, .42), (.85, 0), (.95, -.42), (.55, -.16), (.2, -.4), (-.3, -.46), (-.75, -.28))]
    o = m.cut("packed", tone, outline, h * .45, (0, 0, -.002), soft=.006, smooth=False)
    speckled(o, .9, 1.04, 60)
    if which == 2:
        m.turned("matte", "#4a3a26", [(.006, 0), (0, 0)], (-w * .3, w * .06, h * .45 + .0005), sides=8)


@model("Flip-flop")
def flip_flop(m, s, w, d, h):
    """A flip-flop: a foam sole worn darker where the heel and toes go, and its strap."""
    right = s["n"].endswith("right")
    side = -1 if right else 1
    outline = [(w / 2 * x, d / 2 * y * side) for x, y in ((-1, 0), (-.92, .62), (-.6, .86), (-.1, .78), (.35, .96), (.75, .9), (.97, .55), (1, .1), (.93, -.5), (.6, -.9), (.2, -.92), (-.3, -.74), (-.7, -.72), (-.94, -.5))]
    o = m.cut("rubber", "#1f8fa3", outline, h, soft=.004, smooth=False)
    retint(o, lambda p, c: [v * (1 - .3 * math.exp(-(((o.matrix_world.inverted() @ p).x + w * .28) / (w * .13)) ** 2 - ((o.matrix_world.inverted() @ p).y / (d * .3)) ** 2) * (1 if (o.matrix_world.inverted() @ p).z > h * .8 else 0)) for v in c])
    m.cut("rubber", "#f4efe3", [(x * .97, y * .97) for x, y in outline], .003, (0, 0, -.0005), smooth=False)
    post = Vector((w * .22, d * .1 * side, h))
    for e in (-1, 1):
        m.hose("rubber", "#f2c230", curved([tuple(post), (w * .08, e * d * .28, h + .022), (-w * .12, e * d * .42, h + .004)], 4), .005, 6, flat=.5)


@model("Bodyboard")
def bodyboard(m, s, w, d, h):
    """A bodyboard leant against the windbreak's foot: a slick underside, a foam deck, a coiled leash."""
    lean = .55
    with m.moved((0, 0, 0), 0, 0, -lean):
        outline = [(w / 2 * x, h * 1.9 * y) for x, y in ((-1, .06), (-.98, .5), (-.9, .86), (-.6, .98), (0, 1.0), (.6, .98), (.9, .86), (.98, .5), (1, .06), (.8, 0), (-.8, 0))]
        o = m.cut("gloss", "#e85d9a", outline, .03, (0, 0, 0), (math.pi / 2, 0, 0), soft=.008)
        m.cut("matte", "#f6f2e6", [(x * .8, y * .8 + .02) for x, y in outline], .0012, (0, -.0305, .02), (math.pi / 2, 0, 0))
    m.hose("rubber", "#2b2f38", [(w * .3 + .03 * math.cos(a), .12 + .03 * math.sin(a), .006 + .0015 * a) for a in (k * .5 for k in range(30))], .004, 6)


@model("Parasol")
def parasol(m, s, w, d, h):
    """The parasol's pole, sunk in the sand. Its canopy is too high for the camera ever to see: scenery() hangs it there for its shadow."""
    m.turned("alloy", "#e9e6de", [(0, -.05), (w / 2, -.05), (w / 2, h), (0, h)], sides=12)
    o = m.pebble("packed", toned(SAND, .97, 0), (.2, .18, .035), (0, 0, -.004), .2, cuts=3)


@model("Driftwood log")
def driftwood_log(m, s, w, d, h):
    """A log the sea has had for years: no bark left, grey and smooth, split along its length, a stub where a branch was."""
    rng, n = m.random, 14
    line = [(-w / 2 + w * k / n, .012 * math.sin(k * .7), h * .5 + .006 * math.sin(k * 1.1)) for k in range(n + 1)]
    o = m.hose("old", toned("#cfc8ba", .9, .1), line, [h * .5 * (1 - .25 * abs(k / n - .45)) * rng.uniform(.94, 1.04) for k in range(n + 1)], 12)
    weathered(o)
    m.hose("old", toned("#bdb5a6", .9, .1), [(w * .12, 0, h * .7), (w * .16, d * .5, h * 1.05), (w * .17, d * .8, h * 1.15)], [h * .2, h * .15, h * .1], 7)
    for k in range(5):
        sand_drift(m, rng.uniform(-w / 2, w / 2), -d * .55, .002, rng.uniform(.03, .07), k, high=.014)


@model("Fishing net")
def fishing_net(m, s, w, d, h):
    """A child's shrimping net: a bamboo cane, a wire hoop and a bag of green net, lying on the wet sand."""
    cane = m.hose("new", "#d8c48f", [(-w / 2, 0, .008), (w * .2, 0, .009)], .0065, 8)
    for x in (-.3, -.1, .08):
        m.turned("new", "#b59f6a", [(.0072, 0), (.0072, .004)], (x * w, 0, .008), (0, math.pi / 2, 0), sides=8)
    hx, hr = w * .2 + .07, .075                                 # the hoop's middle and size
    hoop = [(hx + hr * math.cos(a), hr * math.sin(a), .009) for a in (k * math.pi / 14 for k in range(28))]
    m.hose("alloy", "#8d939b", hoop, .0028, 6, closed=True)
    # The net: knotted squares, slack, gathered to one side where the bag of it has flopped over.
    lies = lambda u, v: (hx + hr * (u + .22 * (1 - u * u - v * v)), hr * (v - .16 * (1 - u * u - v * v)), .003 + .006 * (u * u + v * v) + .003 * math.sin(u * 7) * math.sin(v * 6))
    for k in range(-5, 6):
        c = k / 5.6
        half = math.sqrt(1 - c * c)
        for across in (0, 1):
            pts = [lies(*((c, t * half) if across else (t * half, c))) for t in (j / 5 for j in range(-5, 6))]
            m.hose("cloth", "#2f8f56", pts, .0009, 3)


@model("Jellyfish")
def jellyfish(m, s, w, d, h):
    """A moon jellyfish the tide has left: clear, gone flat and out of round, four violet rings and fine canals showing through it."""
    r, n, rings = w / 2, 40, []
    edge = lambda a: 1 + .035 * math.sin(a * 2 + 1) + .02 * math.sin(a * 5) + .012 * math.cos(a * 16)
    for t, up in ((1.0, .02), (.985, .3), (.93, .55), (.75, .85), (.45, 1.0), (.1, 1.0)):
        rings.append([(r * t * edge(a) * math.cos(a), r * t * edge(a) * math.sin(a), h * up * .8) for a in (k * 2 * math.pi / n for k in range(n))])
    lofted(m, "jelly", "#cfd6e6", rings)
    for k in range(4):
        a = k * math.pi / 2 + .4
        m.hose("gloss", "#9a6fb8", [(r * .27 * math.cos(a) + r * .17 * math.cos(a + b), r * .27 * math.sin(a) + r * .17 * math.sin(a + b), h * .2) for b in (-2.3 + j * .46 for j in range(11))], .0042, 5, flat=.35)
    for k in range(16):
        a = k * math.pi / 8 + .1
        m.hose("matte", "#b9b2c6", [(r * t * math.cos(a), r * t * math.sin(a), h * .12) for t in (.5, .72, .93)], .0008, 3)
    for o in m.made:                                            # clear: the sand under it is lit as if it were not there
        o["lies"] = True


@model("Spade")
def spade(m, s, w, d, h):
    """A toy spade, stuck upright in what came out of the hole."""
    with m.moved((0, 0, 0), .3, 0, .22):
        blade = [(-.055, 0), (-.06, .1), (-.05, .15), (.05, .15), (.06, .1), (.055, 0), (.03, -.03), (-.03, -.03)]
        m.cut("plastic", "#2f6fb0", blade, .006, (0, 0, .03), (math.pi / 2, 0, 0), soft=.002)
        m.rod("plastic", "#2f6fb0", (0, -.003, .16), (0, -.003, .4), .011, 8)
        m.hose("plastic", "#2f6fb0", [(-.04, -.003, .44), (-.04, -.003, .4), (.04, -.003, .4), (.04, -.003, .44)], .009, 7)
        m.rod("plastic", "#2f6fb0", (-.04, -.003, .44), (.04, -.003, .44), .009, 7)


@model("Spoil heap")
def spoil_heap(m, s, w, d, h):
    """The sand's own shape is the heap (sand_high): only its clods are added."""
    rng = m.random
    for k in range(16):
        a, far, size = rng.uniform(0, 6.28), w * .5 * rng.random() ** .5, rng.uniform(.012, .03)
        m.pebble("packed", toned(DAMP_SAND, rng.uniform(.9, 1.05), 0), (size, size * .8, size * .6), (far * math.cos(a), far * math.sin(a), h * (1 - (far / (w * .5)) ** 2) * .8), .3, (0, 0, a), cuts=1)


# ------------------------------------------------------------------ what lines the towel: one of each
def along(s):
    """The middle of a row's line, the way it runs, and its length: the road lies to its right."""
    line = [Vector((x * U, -y * U, s["z0"] * U)) for x, y in s["path"]]
    a, b = line[0], line[-1]
    return (a + b) / 2, math.atan2(b.y - a.y, b.x - a.x), (b - a).length


def row(kind, out=0.0):
    def keep(make):
        def placed(s):
            mid, turn, long = along(s)
            m = Maker("Edge " + kind, None)
            # Each is drawn about its own middle, a little towards the road (-y): `out` is how far to the left of the line that
            # middle goes, so that the whole thing lies off the road.
            with m.moved(tuple(mid + Vector((0, 0, PILE + .001))), turn):
                with m.moved((0, out, 0)):
                    make(m, long, m.random)
        MODELS["run " + kind] = placed
        return make
    return keep


@row("sun hat")
def sun_hat(m, long, rng):
    """A straw hat, crown up, a ribbon round it."""
    r = long * .5
    profile = [(r, .004), (r * .98, .008), (r * .5, .02), (r * .46, .028), (r * .42, .07), (r * .36, .085), (0, .09)]
    r = min(r, .15)
    profile = [(r, .004), (r * .98, .008), (r * .5, .02), (r * .46, .028), (r * .42, .07), (r * .36, .085), (0, .09)]
    o = m.turned("canvas", "#e6cf96", profile, (0, r + .012, 0), sides=28)
    retint(o, lambda p, c: [v * (.86 + .14 * math.sin(math.hypot(*(o.matrix_world.inverted() @ p).xy) * 420)) for v in c])
    m.turned("cloth", "#2f5f8f", [(r * .468, .03), (r * .44, .05)], (0, r + .012, 0), sides=28)


@row("paperback", 0.125)
def paperback(m, long, rng):
    """The fattest book of the holiday, shut, swollen with damp, a pair of sunglasses folded on it. It is thick because it stays put: the thin ones are loose."""
    w, d, h = min(.215, long * .80), .118, .046
    cloth, y0 = "#c8483c", -.012
    m.box("pages", "#efe7d2", (w - .004, d - .004, h - .0024), (0, y0, .0012), .001)
    for k in range(1, 8):                                                  # damp pages do not lie flat
        m.box("pages", "#d9cba9", (w - .0036 + rng.uniform(0, .0012), d - .0036, .0006), (0, y0, h * k / 8), 0)
    for z in (0, h - .0013):
        m.box("matte", cloth, (w, d, .0013), (0, y0, z), .0004)
    m.box("matte", "#a53a30", (w, .004, h), (0, y0 - d / 2 + .001, 0), .0018, steps=2)
    m.box("matte", "#f4e9cf", (w * .62, .0004, h * .30), (0, y0 - d / 2 - .0014, h * .35), 0)
    m.text("matte", "#f4e9cf", "LOW TIDE", .030, (0, y0 + .006, h + .0006), wide=w * .72)
    m.box("matte", "#f0b65a", (w * .74, .0035, .0003), (0, y0 - .026, h), 0)


@row("chips", 0.095)
def chips(m, long, rng):
    """A tray of chips, a wooden fork, a dab of ketchup: what the gull is after."""
    w, d = long * .56, .1
    m.box("matte", "#f3f0e6", (w, d, .004), (0, -.02, 0), .002, corner=.012)
    for e in (-1, 1):
        m.box("matte", "#f3f0e6", (w, .004, .022), (0, -.02 + e * d / 2, 0), .001, (e * -.35, 0, 0))
        m.box("matte", "#f3f0e6", (.004, d, .022), (e * w / 2, -.02, 0), .001, (0, e * .35, 0))
    for k in range(17):
        a, far = rng.uniform(0, 6.28), rng.random() ** .5
        x, y = far * w * .4 * math.cos(a), -.02 + far * d * .36 * math.sin(a)
        m.box("matte", toned("#e8b84a", rng.uniform(.82, 1.05), .05), (rng.uniform(.03, .055), .009, .009), (x, y, .005 + .006 * rng.random() + .004 * (1 - far)), .0025, (rng.uniform(-.3, .3), rng.uniform(-.25, .25), rng.uniform(0, 3.14)))
    for x, y, turn in ((w * .62, .04, .4), (-w * .66, .05, 2.2), (w * .2, .075, 1.2)):          # the ones that have gone over the side
        m.box("matte", toned("#e8b84a", rng.uniform(.85, 1.02), .05), (.045, .009, .009), (x, y, .0005), .0025, (0, 0, turn))
    m.pebble("gloss", "#b3201a", (.03, .024, .006), (w * .22, -.045, .0055), .2, cuts=2)
    with m.moved((-w * .1, -.02, .017), .5, .1):
        stick(m, .085, .011, "#e6d2a8")


@row("sunglasses", 0.07)
def sunglasses(m, long, rng):
    """Sunglasses, folded."""
    for e in (-1, 1):
        rim = [(e * .033 + .026 * math.cos(a), -.03 + .02 * math.sin(a) - .004 * math.cos(2 * a), .012) for a in (k * math.pi / 9 for k in range(18))]
        m.hose("gloss", "#1b1d22", rim, .0032, 5, closed=True)
        lens = m.cut("glass", "#31404a", [(e * .033 + .0245 * math.cos(a), -.03 + .0185 * math.sin(a) - .004 * math.cos(2 * a)) for a in (k * math.pi / 9 for k in range(18))], .0016, (0, 0, .0105))
        m.hose("gloss", "#1b1d22", [(e * .06, -.03, .012), (e * .058, -.012, .008), (-e * .04, -.008, .005)], .0027, 5)
    m.hose("gloss", "#1b1d22", [(-.009, -.028, .013), (0, -.032, .0145), (.009, -.028, .013)], .003, 5)


@row("sun cream", 0.075)
def sun_cream(m, long, rng):
    """A bottle of sun cream on its side, the cap flipped open and a blob squeezed out."""
    with m.moved((0, -.03, .026), 0, 0, 0):
        o = lofted(m, "gloss", "#f4a531", [oval(.012, .012, -.08, 16), oval(.026, .02, -.07, 16), oval(.03, .022, .0, 16), oval(.03, .022, .05, 16), oval(.022, .018, .068, 16)], closed=True)
        o.matrix_world = o.matrix_world @ __import__("mathutils").Matrix.Rotation(math.pi / 2, 4, "Y")
    m.turned("gloss", "#f6f2e6", [(0, 0), (.014, 0), (.014, .022), (0, .022)], (-.1, -.03, .026), (0, -math.pi / 2, 0), sides=14)
    m.pebble("gloss", "#fdfbf2", (.03, .022, .008), (-.14, -.02, .0), .25, cuts=2)
    m.text("matte", "#fff7df", "SPF 50", .014, (.012, -.03, .0492), (0, 0, 0), wide=.07)


@row("snorkel", 0.09)
def snorkel(m, long, rng):
    """A diving mask and its snorkel."""
    frame = [(.062 * math.copysign(abs(math.cos(a)) ** .6, math.cos(a)), -.03 + .036 * math.copysign(abs(math.sin(a)) ** .7, math.sin(a)), .02) for a in (k * math.pi / 12 for k in range(24))]
    m.hose("rubber", "#1f6fb0", frame, .008, 7, closed=True)
    m.cut("glass", "#9fc6d6", [(x * .9, (y + .03) * .9 - .03) for x, y, _ in frame], .002, (0, 0, .021))
    m.pebble("rubber", "#1a5c93", (.03, .026, .03), (0, -.052, .004), .4, cuts=2)
    m.hose("rubber", "#184f80", [(-.07, -.03, .014), (-.1, -.01, .006), (-.07, .02, .004), (.07, .02, .004), (.1, -.01, .006), (.07, -.03, .014)], .006, 6, flat=.35)
    tube = curved([(.085, -.04, .012), (.1, .0, .012), (.1, .1, .012), (.085, .17, .014), (.05, .2, .016)], 4)
    m.hose("gloss", "#f2c230", tube, .0085, 8)
    m.turned("rubber", "#1a5c93", [(0, 0), (.011, 0), (.012, .03), (0, .034)], tuple(tube[0]), (math.pi / 2, 0, -.4), sides=8)


# ------------------------------------------------------------------ what has no shape in the layout
def razor(m, x, y, z, turn, long=.085, colour="#cdb58e"):
    """A razor shell: a long, narrow, slightly bowed half, brown banded, pearly inside."""
    with m.moved((x, y, z), turn):
        o = m.hose("shell", colour, [(-long / 2, 0, .001), (-long / 4, .002, .003), (0, .003, .0035), (long / 4, .002, .003), (long / 2, 0, .001)], [.006, .0085, .009, .0085, .006], 7, flat=.3)
        retint(o, lambda p, c: [v * (.8 + .25 * math.sin((o.matrix_world.inverted() @ p).y * 1500)) for v in c])


def worm_cast(m, x, y, z, rng):
    """A lugworm's cast: a coil of sand squeezed out like toothpaste, and the dimple of its other hole a hand's width away."""
    line, r = [], rng.uniform(.012, .018)
    for k in range(0, 34 * 2):
        k /= 2
        a = k * .62 + .12 * math.sin(k * 2.9)
        far = r * (1 - k / 44) * (1 + .25 * math.sin(k * 1.7))
        line.append((x + far * math.cos(a), y + far * math.sin(a), z + .002 + .0006 * k * (1 if k < 20 else .4)))
    m.hose("packed", toned("#8f8066", rng.uniform(.9, 1.05), 0), line, .0021, 5)


def canopy(m, x, y, z, r, tilt_x=.0, tilt_y=.0):
    """The parasol's canopy: eight panels, two colours, scalloped at the edge. It hangs higher than the camera ever looks, and is here
    for the shadow it throws across the road."""
    with m.moved((x, y, z), 0, tilt_x, tilt_y):
        for k in range(8):
            a0, a1 = k * math.pi / 4, (k + 1) * math.pi / 4
            bm = bmesh.new()
            top = bm.verts.new((0, 0, r * .28))
            rim = [bm.verts.new((r * (1 - .05 * math.sin(math.pi * t)) * math.cos(a0 + (a1 - a0) * t), r * (1 - .05 * math.sin(math.pi * t)) * math.sin(a0 + (a1 - a0) * t), 0)) for t in (0, .25, .5, .75, 1)]
            for p, q in zip(rim, rim[1:]):
                bm.faces.new((top, p, q))
            m.add(bm, "canvas", ("#e0483c", "#f4efe3")[k % 2], as_drawn=True)
            bm = bmesh.new()                                   # and its underside, which is what throws the shadow
            top = bm.verts.new((0, 0, r * .28 - .002))
            rim = [bm.verts.new((r * math.cos(a0 + (a1 - a0) * t), r * math.sin(a0 + (a1 - a0) * t), -.002)) for t in (0, .5, 1)]
            for p, q in zip(rim, rim[1:]):
                bm.faces.new((top, q, p))
            m.add(bm, "canvas", "#c9c2b0", as_drawn=True)


def scenery():
    """All that lies about: shells on the wet sand, pebbles by the rocks, worm casts, weed, and the odd thing somebody dropped."""
    m, rng = Maker("Beach bits", None), random.Random(2)
    free = lambda px, py, more=.03: off_road(X(px), Y(py)) > more and not on_rocks(px, py) and from_castle(px, py) > CASTLE["moat"] + .06 and not in_hole(px, py, .25) and px > GROYNE[1] + .12
    # The parasol: its canopy hangs over the back of the beach, and throws its shade across the duckboards' end.
    pole = next(s for s in shapes if s["n"] == "Parasol")
    canopy(m, pole["x"] * U - .12, -pole["y"] * U + .1, 1.52, .86, .14, -.1)
    # Beside the sea the lines wash out: somebody has pressed shells and pale stones into them, each what came to hand.
    for side in (-1, 1):
        gone = 0.0
        for i in range(len(ROAD)):
            a = beside(i, side * (edges[i] * U + .004))
            px, py = back(a.x, a.y)
            gone += .04
            if gone < .115 or not 4.3 < py < 5.75 or abs(ROAD[i][3]) > .002 or on_rocks(px, py) or kinds[i][(side + 1) // 2] != "T":
                continue
            gone, z, luck, turn = rng.uniform(-.02, .02), sand_high(px, py) + .001, rng.random(), rng.uniform(0, 6.28)
            if luck < .4:
                cockle(m, (a.x, a.y, z), rng.uniform(.017, .024), turn, 0, rng.choice(("#fbf3e4", "#f6e3d2", "#fdf8ee", "#f3d2c0")))
            elif luck < .75:
                size = rng.uniform(.022, .034)
                m.pebble("rock", toned(rng.choice(("#f4f1ea", "#e9e2d3", "#f2dccb", "#dfe3e2")), 1.0), (size, size * rng.uniform(.7, .95), size * .5), (a.x, a.y, z - .002), .2, (0, 0, turn), cuts=2)
            elif luck < .88:
                razor(m, a.x, a.y, z, math.atan2(ROAD[i][6], ROAD[i][5]) + math.pi / 2 + rng.gauss(0, .3), rng.uniform(.06, .08), "#ead9ba")
            else:
                limpet(m, a.x, a.y, z, rng.uniform(.013, .018), rng)
    # A chip lies on the towel at each place the gull comes down: what it is after, and a warning of where.
    for k, spot in enumerate(hazards["gull"]["spots"][:7]):
        for j in range(1 if k % 3 else 2):
            m.box("matte", toned("#e8b84a", rng.uniform(.82, 1.05), .05), (rng.uniform(.035, .05), .009, .009), (spot["x"] * U + j * .02, -spot["y"] * U + j * .025, spot["z"] * U + .0006), .0025, (0, 0, rng.uniform(0, 3.14)))
    # Razor clams lie under the wet sand all along the water's edge. Each shows as a keyhole: two dimples that touch.
    for k, spot in enumerate(hazards["squirts"]):
        with m.moved((spot["x"] * U, -spot["y"] * U, sand_high(*back(spot["x"] * U, -spot["y"] * U)) + .0004), k * 1.3):
            for x, size in ((-.006, .0075), (.007, .0055)):
                m.turned("matte", "#6f5a3b", [(size * 1.6, 0), (size * 1.15, .0011), (size * .8, .0003)], (x, 0, 0), sides=10)["lies"] = True
                m.turned("matte", "#2a2114", [(size * .8, .0004), (0, .0002)], (x, 0, 0), sides=10)["lies"] = True
    # Shells, mostly below the wrack line: cockles both ways up, razors, mussel halves, a whelk, a scallop.
    for _ in range(150):
        px, py = rng.uniform(.75, 9.5), rng.triangular(3.6, 5.9, 4.5)
        if not free(px, py):
            continue
        z, luck = sand_high(px, py), rng.random()
        if luck < .5:
            cockle(m, (X(px), Y(py), z + (.001 if rng.random() < .6 else .006)), rng.uniform(.012, .02), rng.uniform(0, 6.28), 0 if rng.random() < .6 else math.pi, rng.choice(("#f1e3cf", "#e3cdb6", "#f6eee0", "#d9b8a2", "#ead2bf")))
        elif luck < .7:
            razor(m, X(px), Y(py), z, rng.uniform(0, 6.28), rng.uniform(.06, .1), rng.choice(("#cdb58e", "#b99f78", "#e0d2b6")))
        elif luck < .88:
            m.pebble("shell", toned(rng.choice(("#27324a", "#1f2a3d", "#3a4660")), rng.uniform(.8, 1.2), 0), (rng.uniform(.02, .032), .013, .005), (X(px), Y(py), z), .1, (0, 0, rng.uniform(0, 6.28)), cuts=1)["lies"] = True
        else:
            limpet(m, X(px), Y(py), z, rng.uniform(.01, .015), rng)
    whelk(m, X(5.05), Y(4.72), sand_high(5.05, 4.72), .034, 2.1)
    whelk(m, X(1.62), Y(4.5), sand_high(1.62, 4.5), .028, .4, "#c9b59a")
    starfish(m, X(6.32), Y(4.52), sand_high(6.32, 4.52) + .002, .06, .5, "#d9722e")
    # Pebbles: thick where the sand meets the rocks, a scatter elsewhere on the damp sand, a few big ones.
    for _ in range(260):
        if rng.random() < .65:
            px, py = rng.uniform(6.75, 7.3) if rng.random() < .6 else rng.uniform(7.3, 9.5), rng.uniform(3.6, 6.3)
            if not (px < 7.32 or py < 3.95):
                continue
        else:
            px, py = rng.uniform(.75, 9.5), rng.uniform(3.7, 6.2)
        if not free(px, py, .02):
            continue
        size = rng.choice((.006, .009, .012, .016, .022, .03)) * rng.uniform(.8, 1.2)
        o = m.pebble("rock", toned(rng.choice(("#d9d6d0", "#b9b6b1", "#8d8a84", "#cfc2ae", "#6f6c68", "#e6e0d2", "#a8765f", "#4f5a63")), rng.uniform(.55, .95)), (size, size * rng.uniform(.6, .95), size * .5), (X(px), Y(py), sand_high(px, py) - size * .12), .2, (0, 0, rng.uniform(0, 6.28)), cuts=1 if size < .02 else 2)
        if size < .011:
            o["lies"] = True
    # Worm casts on the wet sand, off the road.
    for _ in range(38):
        px, py = rng.uniform(.8, 7.2), rng.uniform(3.95, 4.72)            # above where the waves would wash them away
        if free(px, py, .04):
            worm_cast(m, X(px), Y(py), sand_high(px, py), rng)
    # Dropped: a tennis ball, an ice-cream cone face down in its own puddle, a bottle top, a bit of blue rope, sea glass, a cork float.
    ball = m.turned("cloth", "#c9dc3f", [(0, 0), (.02, .006), (.0325, .0325), (.02, .059), (0, .065)], (X(6.15), Y(2.72), sand_high(6.15, 2.72) - .004), sides=16)
    with m.moved((X(5.75), Y(1.52), sand_high(5.75, 1.52)), .7):
        m.pebble("gloss", "#f6e7d8", (.11, .085, .006), (0, 0, 0), .2, cuts=3)
        m.pebble("gloss", "#f2a7b8", (.05, .045, .028), (.01, 0, .001), .25, cuts=3)
        m.turned("matte", "#c99553", [(0, 0), (.021, .006), (.006, .09), (0, .092)], (.012, 0, .02), (0, 1.25, .3), sides=12)
    m.turned("alloy", "#c7402f", [(.0135, 0), (.0125, .005), (0, .0055)], (X(4.2), Y(1.62), sand_high(4.2, 1.62)), sides=18)
    m.hose("rubber", "#2f6da0", curved([(X(1.75), Y(4.42), .006), (X(1.84), Y(4.5), .005), (X(1.95), Y(4.43), .005), (X(2.0), Y(4.53), .006), (X(2.06), Y(4.5), .005)], 5), .005, 6)
    for px, py, colour in ((4.35, 4.95, "#8fc7a8"), (6.05, 5.75, "#a9d3d8"), (1.9, 4.9, "#c8b07a"), (7.0, 4.3, "#8fc7a8")):
        m.pebble("glass", colour, (.016, .012, .006), (X(px), Y(py), sand_high(px, py)), .5, (0, 0, px * 9), cuts=1)
    m.turned("matte", "#e2713a", [(0, 0), (.022, .01), (.026, .03), (.022, .05), (0, .06)], (X(2.05), Y(3.9), sand_high(2.05, 3.9) - .008), (.5, .2, 0), sides=14)
    # Bits of driftwood on the wrack line.
    for px, py, long, turn in ((4.2, 3.78, .22, .3), (5.9, 3.86, .16, 2.4), (7.3, 3.72, .28, -.2), (3.3, 3.9, .12, 1.4), (9.2, 3.5, .2, 1.0)):
        if free(px, py, .04):
            o = m.hose("old", toned(rng.choice(GREYS), rng.uniform(.8, 1), .1), [(X(px) + long * (t - .5) * math.cos(turn), Y(py) + long * (t - .5) * math.sin(turn) + .01 * math.sin(t * 5), sand_high(px, py) + .008) for t in (0, .3, .6, 1)], [.009, .011, .0095, .006], 7)
    # A sieve, a rake and a watering can: the rest of the toys, left where they were last wanted.
    with m.moved((X(4.42), Y(2.52), sand_high(4.42, 2.52)), .9):
        m.turned("plastic", "#f2c230", [(.07, .0), (.085, .03), (.09, .032), (.09, .035), (.08, .035), (.068, .006), (0, .006)], sides=22)
        for k in range(-3, 4):
            m.box("plastic", "#e0b023", (.13, .004, .003), (0, k * .018, .004), .001)
            m.box("plastic", "#e0b023", (.004, .13, .003), (k * .018, 0, .0045), .001)
    with m.moved((X(5.5), Y(2.5), sand_high(5.5, 2.5) + .004), 2.2):
        m.rod("plastic", "#3fa34d", (-.16, 0, .006), (.1, 0, .006), .008, 7)
        m.box("plastic", "#3fa34d", (.02, .12, .01), (.1, 0, .0), .003)
        for k in range(-2, 3):
            m.box("plastic", "#3fa34d", (.045, .01, .008), (.125, k * .026, 0), .003, (0, .5, 0))
    # A child's name, written large in the damp sand above the tide's reach.
    letters(m, "MIA", 4.88, 4.62, .2, rng)


def letters(m, word, px, py, high, rng):
    """Writing in the sand: strokes of a finger, darker where they have gone through to the damp."""
    strokes = {"M": [[(0, 0), (0, 1), (.5, .35), (1, 1), (1, 0)]], "I": [[(.5, 0), (.5, 1)], [(.2, 1), (.8, 1)], [(.2, 0), (.8, 0)]], "A": [[(0, 0), (.5, 1), (1, 0)], [(.22, .42), (.78, .42)]]}
    for k, letter in enumerate(word):
        for stroke in strokes[letter]:
            line = []
            for (x0, y0), (x1, y1) in zip(stroke, stroke[1:]):
                line += [(x0 + (x1 - x0) * t / 5, y0 + (y1 - y0) * t / 5) for t in range(5)]
            line.append(stroke[-1])
            spots = [Vector((X(px + (k * 1.35 + x) * high * .7 + rng.gauss(0, .003)), Y(py - y * high + rng.gauss(0, .003)), 0)) for x, y in line]
            if any(off_road(p.x, p.y) < .03 for p in spots):
                continue
            bm, rows = bmesh.new(), []
            for i, p in enumerate(spots):
                way = (spots[min(i + 1, len(spots) - 1)] - spots[max(i - 1, 0)]).normalized()
                side = Vector((-way.y, way.x, 0)) * .009
                z = sand_high(*back(p.x, p.y)) + .0009
                rows.append([bm.verts.new((p.x + side.x * e, p.y + side.y * e, z)) for e in (1, -1)])
            for a, b in zip(rows, rows[1:]):
                f = bm.faces.new((a[1], b[1], b[0], a[0]))
                f.normal_update()
                if f.normal.z < 0:
                    f.normal_flip()
            m.add(bm, "drawn", toned("#7d6742", .92, 0), smooth=False, as_drawn=True)["lies"] = True
