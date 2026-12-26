"""What moves in the garden: the ball, the sprinkler's head and striker, the mole and its hill, ants, the frog, the seesaw, the pigeon, the bees and
their nest, and butterflies. Run headless:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/garden/build_garden_things.py

It writes src/assets/garden/garden-things.glb: a mesh for each, by name, standing on its own spot and looking along x. They carry their
colours in their corners and no pictures, since the game lights them live. Sizes come from garden-track.json."""
import struct
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import build_office_art as office                                       # noqa: E402,F401
import bmesh                                                            # noqa: E402
import numpy as np
import bpy                                                              # noqa: E402
from mathutils import Matrix, Vector                                    # noqa: E402
sys.path.insert(0, HERE)
from garden_plan import OUT, U, hazards                                 # noqa: E402
from making import FINISHES, Maker, curved as smooth, linear            # noqa: E402

curved = lambda points, steps=4: smooth([Vector(p) for p in points], steps)
FINISHES["lit"] = dict(rough=.5)
bpy.ops.wm.read_factory_settings(use_empty=True)
things = []


def thing(name):
    m = Maker(name, None)
    things.append(m)
    return m


def lump(m, colour, size, at, turn=(0, 0, 0), fine=2, shade=None):
    """An egg round `at`. shade: a colour for its underside."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=fine, radius=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0] / 2, v.co.y * size[1] / 2, v.co.z * size[2] / 2))
    o = m.add(bm, "lit", colour, at, turn)
    if shade:
        paint(o, lambda p: Vector(linear(shade)).lerp(Vector(linear(colour)), max(0, min(1, .5 + 1.6 * p.z / size[2]))))
    return o


def paint(o, colour):
    """colour(where it is, in its own space) gives each corner its own."""
    tint = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        tint[loop.index].color = (*colour(o.data.vertices[loop.vertex_index].co), 1)
    return o


# The ball, invented: white, with a blue patch at each corner of a twelve-cornered solid and a yellow ring round it.
m, r = thing("ball"), hazards["ball"]["radius"] * U
g = (1 + 5 ** .5) / 2
spots = [Vector(v).normalized() for a in (-1, 1) for b in (-g, g) for v in ((0, a, b), (a, b, 0), (b, 0, a))]
lump(m, "#f7f6f0", (2 * r,) * 3, (0, 0, 0), fine=4)
for spot in spots:                                            # round caps that follow the ball, a yellow one under a smaller blue one
    side = spot.orthogonal().normalized()
    over = spot.cross(side)
    for wide, up, colour in ((.40, .0004, "#f3b62b"), (.335, .0008, "#f7f6f0"), (.285, .0012, "#2766b8")):
        bm = bmesh.new()
        put = lambda a, t: bm.verts.new((r + up) * (spot * math.cos(a) + (side * math.cos(t) + over * math.sin(t)) * math.sin(a)))
        rows = [[put(wide * k / 3, 2 * math.pi * j / 28) for j in range(28)] for k in (1, 2, 3)]
        middle = bm.verts.new(spot * (r + up))
        for j in range(28):
            n = (j + 1) % 28
            bm.faces.new((middle, rows[0][j], rows[0][n]))
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[j], b[j], b[n], a[n]))
        m.add(bm, "lit", colour, as_drawn=True)

# The sprinkler's head, all brass, which turns on its foot: one nozzle, looking up a little, and a bridge that holds the striker.
m, brass, worn = thing("head"), "#c59a45", "#a47a30"
m.turned("lit", worn, [(.0118, 0), (.0118, .004), (.0095, .006), (.0095, .010), (0, .011)], sides=20)
m.hose("lit", brass, curved([(-.004, 0, .006), (.004, 0, .012), (.016, 0, .0165), (.034, 0, .0245)], 3), .0074, 14)
m.rod("lit", worn, (.030, 0, .0227), (.0355, 0, .0252), .0088, 6)          # the nut that holds the nozzle
m.rod("lit", brass, (.035, 0, .0250), (.0455, 0, .0297), .0050, 14)
m.rod("lit", "#1c2326", (.0452, 0, .02955), (.0459, 0, .02985), .0030, 12)
m.hose("lit", brass, curved([(-.006, 0, .008), (-.013, 0, .018), (-.011, 0, .036), (0, 0, .0415), (.011, 0, .037), (.013, 0, .024)], 2), .0031, 8)
m.rod("lit", worn, (0, 0, .018), (0, 0, .0445), .0021, 10)
m.turned("lit", worn, [(.0046, .0425), (.0046, .0455), (.0030, .0470), (0, .0472)], sides=6)
m.hose("lit", "#d9d3c4", [(.0046 * math.cos(k * 1.05), .0046 * math.sin(k * 1.05), .0315 + .0085 * k / 24) for k in range(25)], .0008, 4)

# Its striker, on the same middle: a weight behind, and in front a spoon that the water throws aside and a spring brings back.
m = thing("striker")
m.turned("lit", brass, [(.0050, .0262), (.0050, .0308), (0, .0308)], sides=16)
m.hose("lit", brass, curved([(-.022, 0, .0285), (-.008, 0, .0285), (.012, 0, .0292), (.034, 0, .0375), (.049, 0, .0375)], 3), .0030, 8, flat=.75)
lump(m, worn, (.017, .010, .011), (-.027, 0, .0285))
bm = bmesh.new()                                              # the spoon, bent across the jet
rows = [[bm.verts.new((.049 + .009 * math.sin(a), .0075 * t, .0385 - .013 * k / 4)) for t, a in ((-1, .9), (-.4, .25), (.4, -.1), (1, .15))] for k in range(5)]
for a, b in zip(rows, rows[1:]):
    for k in range(3):
        bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
m.add(bm, "lit", brass, as_drawn=True)

# The mole's hole, which stays in the lawn: a low ring of trodden soil and torn turf round a dark drop. The camera always looks the same way
# (towards -x here, since the game turns the mole to face it), so the wall it can see is painted lighter and the hole looks deep.
SOIL = ("#46332a", "#57412f", "#372720", "#665040")


def heap(m, profile, seed, uneven, colour):
    """Soil turned round z from (how far out, how high), out to in, crumbled a little. colour(where, how far in, 0 to 1) paints it."""
    profile = [q for a, b in zip(profile, profile[1:]) for q in (a, tuple((u + v) / 2 for u, v in zip(a, b)))] + [profile[-1]]
    rng, bm, sides, rows = random.Random(seed), bmesh.new(), 60, []
    waves = [(k, rng.uniform(0, 6.28), rng.uniform(.3, 1) / k ** .5) for k in (2, 3, 5, 8, 13)]
    for far, high in profile[:-1]:
        row = []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            r = far * (1 + uneven * (.45 * sum(w * math.sin(k * a + turn) for k, turn, w in waves) + rng.uniform(-.5, .5)))
            row.append(bm.verts.new((r * math.cos(a), r * math.sin(a), high * (1 + rng.uniform(-1.3, 1.3) * uneven) if high > 0 else high)))
        rows.append(row)
    middle = bm.verts.new((0, 0, profile[-1][1]))
    for a, b in zip(rows, rows[1:]):
        for j in range(sides):
            bm.faces.new((a[j], a[(j + 1) % sides], b[(j + 1) % sides], b[j]))
    for j in range(sides):
        bm.faces.new((rows[-1][j], rows[-1][(j + 1) % sides], middle))
    grain = {tuple(round(c, 6) for c in v.co): rng.uniform(.62, 1.42) for v in bm.verts}
    o, reach = m.add(bm, "lit", SOIL[0], as_drawn=True), profile[0][0]
    for f in o.data.polygons:
        f.use_smooth = True
    return paint(o, lambda p: colour(p, 1 - min(1, math.hypot(p.x, p.y) / reach)) * grain[tuple(round(c, 6) for c in p)])


def clods(m, rng, count, near, far, high, size):
    for _ in range(count):
        a, d, wide = rng.uniform(0, 6.283), rng.uniform(near, far), rng.uniform(*size)
        o = lump(m, rng.choice(SOIL), (wide, wide * rng.uniform(.7, 1), wide * rng.uniform(.6, .85)), (d * math.cos(a), d * math.sin(a), high(d)), (rng.uniform(0, 3), rng.uniform(0, 3), 0), fine=1)
        paint(o, lambda p, c=Vector(linear(rng.choice(SOIL))): c * rng.uniform(.75, 1.2))


soil, pit = Vector(linear("#4b372b")), Vector(linear("#070504"))
m, rng = thing("molehole"), random.Random(11)


def scar(p, _):
    d = math.hypot(p.x, p.y)
    # The bottom is a round shadow a little nearer the camera than the rim's middle: what is left behind it is the lit wall.
    deep = max(0, min(1, (.0335 - d) / .006)) * .72 + max(0, min(1, (.0265 - math.hypot(p.x - .0055, p.y)) / .008)) * .28
    return soil.lerp(pit, deep ** .8)


heap(m, [(.060, -.002), (.054, .0016), (.045, .0040), (.037, .0048), (.032, .0040), (.028, .0022), (.022, .0013), (.012, .0011), (0, .0010)], 4, .10, scar)
clods(m, rng, 90, .037, .078, lambda d: .0045 if d < .050 else .0015, (.0025, .0085))
for k in range(64):                                           # turf torn up round its edge, lying outwards
    a, d = 2 * math.pi * k / 64 + rng.uniform(-.06, .06), rng.uniform(.050, .058)
    long, turn, wide = rng.uniform(.010, .021), a + rng.uniform(-.6, .6), rng.uniform(.0012, .0021)
    foot, out, side = Vector((d * math.cos(a), d * math.sin(a), .0018)), Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    bm = bmesh.new()
    v = [bm.verts.new(q) for q in (foot - side * wide, foot + side * wide, foot + out * long * .6 + side * wide * .8 + Vector((0, 0, .0055)), foot + out * long * .6 - side * wide * .8 + Vector((0, 0, .0055)), foot + out * long + Vector((0, 0, .003)))]
    bm.faces.new((v[0], v[1], v[2], v[3]))
    bm.faces.new((v[3], v[2], v[4]))
    m.add(bm, "lit", rng.choice(("#5c8430", "#6f973a", "#466a24", "#8d8c48")), as_drawn=True)

# The hill it throws up round that hole, open in the middle; the soil that heaves there before it breaks through; and what flies off then.
m, rng = thing("molehill"), random.Random(5)
heap(m, [(.066, -.003), (.061, .006), (.053, .017), (.045, .0255), (.038, .0285), (.032, .0255), (.028, .016), (.024, .004), (0, .002)], 9, .075,
     lambda p, t: soil.lerp(pit, max(0, min(1, (.034 - math.hypot(p.x, p.y)) / .010))))
clods(m, rng, 130, .034, .068, lambda d: max(.002, .030 * (1 - ((d - .037) / .030) ** 2)), (.003, .0115))
m, rng = thing("heave"), random.Random(8)
heap(m, [(.041, .014), (.034, .026), (.024, .035), (.012, .040), (0, .041)], 2, .09, lambda p, t: soil * (.85 + .3 * t))
clods(m, rng, 70, .002, .038, lambda d: .014 + .027 * (1 - (d / .041) ** 2), (.003, .012))
m, rng = thing("clods"), random.Random(21)
clods(m, rng, 26, .020, .050, lambda d: rng.uniform(0, .022), (.004, .011))

# The mole, up to its chest: velvet fur, a long snout with a bare pink nose, eyes like pinheads, no ears, and spades for hands.
m, rng = thing("mole"), random.Random(5)
fur, sheen, muzzle = (Vector(linear(c)) for c in ("#37333a", "#676169", "#94858a"))
line = curved([(-.010, 0, -.030), (-.0105, 0, .000), (-.008, 0, .022), (.000, 0, .038), (.013, 0, .0455), (.027, 0, .0450), (.040, 0, .0410), (.0515, 0, .0365)], 4)
girth = curved([(0, 0, .0235), (1, 0, .0245), (2, 0, .0250), (3, 0, .0238), (4, 0, .0205), (5, 0, .0150), (6, 0, .0090), (7, 0, .0056)], 4)
body = m.hose("lit", "#37333a", line, [p.z for p in girth], 26)
nap = lambda p: .92 + .10 * math.sin(p.y * 900 + 3 * math.sin(p.x * 160)) * math.sin(p.x * 210 + p.y * 130) + rng.uniform(-.09, .09)
paint(body, lambda p: fur.lerp(sheen, max(0, min(1, (p.z - .034) / .034))).lerp(muzzle, max(0, min(1, (p.x - .026) / .024))) * nap(p))
pink, palm = "#f2929c", "#eda39c"
lump(m, pink, (.0125, .0150, .0115), (.0545, 0, .0362), (0, .25, 0), 3, "#d8727f")
for s in (-1, 1):
    lump(m, "#7c2f3c", (.0030, .0026, .0026), (.0600, s * .0032, .0372), fine=1)                            # nostrils
    lump(m, "#8a7d84", (.0085, .0070, .0060), (.0268, s * .0098, .0545), (s * -.5, .3, 0), 2)
    lump(m, "#08070a", (.0056, .0050, .0050), (.0276, s * .0104, .0568), fine=2)
    lump(m, "#ffffff", (.0016, .0016, .0014), (.0284, s * .0100, .0592), fine=1)
    for k, (back, rise) in enumerate(((0, .0035), (-.004, .001), (-.008, -.002))):                            # whiskers
        root = Vector((.045 + back, s * .0060, .0400))
        m.hose("lit", "#e9e0dc", [tuple(root), tuple(root + Vector((.004 - .003 * k, s * .009, rise))), tuple(root + Vector((.004 - .007 * k, s * .018, rise - .002)))], [.00055, .00045, .0002], 4)
    # A short sleeve of fur, and the hand turned outwards on the edge of the hill, broad as a spade.
    sleeve = m.hose("lit", "#37333a", [(.000, s * .016, .024), (.010, s * .027, .032), (.018, s * .033, .0335)], [.0120, .0105, .0085], 12)
    paint(sleeve, lambda p: fur.lerp(sheen, max(0, min(1, (p.z - .030) / .016))) * nap(p))
    turn = s * .55
    lump(m, palm, (.0230, .0225, .0090), (.0270, s * .0385, .0345), (0, .22, turn), 3, "#cf7f7c")
    for k in range(5):
        a = turn + (k - 2) * .34
        x, y = .0270 + .0085 * math.cos(a), s * .0385 + .0085 * math.sin(a)
        m.hose("lit", palm, [(x, y, .0345), (x + .0060 * math.cos(a), y + .0060 * math.sin(a), .0328)], [.0030, .0026], 7)
        m.hose("lit", "#fbeee0", [(x + .0055 * math.cos(a), y + .0055 * math.sin(a), .0332), (x + .0110 * math.cos(a), y + .0110 * math.sin(a), .0310), (x + .0150 * math.cos(a), y + .0150 * math.sin(a), .0270)], [.0021, .0016, .0003], 6)

# The ants, nine at a time, some of them holding up a leaf.
def ant(m, x, y, turn, fine=1):
    with m.moved((x, y, 0), turn):
        for at, size in ((-.0062, (.0088, .0060, .0058)), (0, (.0054, .0040, .0040)), (.0052, (.0054, .0050, .0044))):
            lump(m, "#b4401f" if at > -.006 else "#8e2f16", size, (at, 0, .0056), fine=fine)
        for s in (-1, 1):
            for k in (-1, 0, 1):
                m.hose("lit", "#7c2a14", [(k * .0014, s * .0015, .0055), (k * .0045, s * .0055, .0068), (k * .0062, s * .0085, 0)], .0005, 3)
            m.hose("lit", "#7c2a14", [(.0072, s * .001, .0065), (.0105, s * .003, .0085)], .0004, 3)


m, rng = thing("ants"), random.Random(3)
for k in range(9):
    ant(m, -.034 + .017 * (k % 5) + rng.uniform(-.004, .004), (k // 5 - .5) * .030 + (.012 if k % 2 else -.012) + rng.uniform(-.004, .004), rng.uniform(-.3, .3))
bm, n = bmesh.new(), 9                                        # their leaf, held high, with a rib and a bite out of its edge
rows = []
for k in range(n + 1):
    t = k / n
    half = .021 * math.sin(math.pi * (.06 + .90 * t ** .85))
    bend = .0165 + .004 * math.sin(math.pi * t)
    rows.append([bm.verts.new((-.034 + .070 * t, half * w * (.72 if k == 6 and w > .9 else 1), bend + .005 * abs(w))) for w in (-1, -.5, 0, .5, 1)])
for a, b in zip(rows, rows[1:]):
    for j in range(4):
        bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
leaf = m.add(bm, "lit", "#79b843", as_drawn=True)
paint(leaf, lambda p: Vector(linear("#a5d468" if abs(p.y) < .002 else "#6cab3a")))
m.hose("lit", "#a5d468", [(-.034, 0, .0165), (-.046, .002, .015)], .0011, 4)

# The frog sits looking along x; its throat swells apart from it.
m = thing("frog")
green, belly = "#5fa838", "#d8dd9a"
lump(m, green, (.060, .044, .034), (-.004, 0, .021), (0, -.30, 0), 3, belly)
lump(m, green, (.034, .038, .022), (.024, 0, .031), (0, -.05, 0), 3, belly)
for s in (-1, 1):
    lump(m, green, (.016, .014, .015), (.024, s * .0125, .042))
    lump(m, "#f0c93a", (.0115, .010, .0115), (.0268, s * .0148, .0432))
    lump(m, "#101010", (.0060, .0050, .0050), (.0312, s * .0172, .0440), fine=1)
    lump(m, "#549a30", (.040, .020, .024), (-.016, s * .022, .013), (0, .25, -s * .35))
    m.hose("lit", "#549a30", [(-.028, s * .024, .010), (-.004, s * .033, .004), (.006, s * .036, .003)], [.007, .005, .004], 7)
    m.hose("lit", green, [(.014, s * .017, .020), (.019, s * .026, .010), (.022, s * .024, .003)], [.0065, .005, .004], 7)
    for x, y in ((.026, .024), (.010, .037)):
        for k in (-1, 0, 1):
            m.hose("lit", "#6db544", [(x, s * y, .002), (x + .010, s * (y + k * .006), .0015)], .0016, 4)
    for k in range(3):
        lump(m, "#3d7a26", (.010, .008, .003), (-.018 + .013 * k, s * (.010 + .002 * k), .0395 - .003 * abs(k - 1) - .003 * (k == 0)), (0, -.25, 0), 1)
m = thing("throat")
lump(m, "#f2ea9c", (.040, .040, .040), (0, 0, 0), fine=3)

# The seesaw's board: painted red planks with a white band and handles at both ends.
s = hazards["seesaw"]
long, half = math.hypot(s["far"]["x"] - s["foot"]["x"], s["far"]["y"] - s["foot"]["y"]) * U, s["half"] * U
half_long = long / 2 / math.cos(math.atan(s["far"]["z"] * U / long))
m = thing("seesaw")
for k in (-1, 0, 1):
    o = m.box("lit", "#d3402f", (2 * half_long, half * 2 / 3 - .0015, .014), (0, k * half * 2 / 3, -.014), .0025)
for e in (-1, 1):
    m.box("lit", "#f6f2e6", (.022, 2 * half - .001, .0012), (e * half_long * .55, 0, 0), .0004)
    if e > 0:
        m.box("lit", "#f3b62b", (.040, 2 * half - .001, .0012), (e * (half_long - .022), 0, 0), .0004)
    m.rod("lit", "#f6f2e6", (e * half_long * .5, -half + .01, -.022), (e * half_long * .5, half - .01, -.022), .007, 8)
# Its foot, by the road, has a wedge of wood on each side, so that it is easier to get on to.
left, right, reach = (v * U for v in s["mouth"])
for out in (left, -right):
    side = 1 if out > 0 else -1
    m.cut("lit", "#d3402f", [(-half_long, side * (half - .003)), (-half_long, out), (-half_long + reach, side * (half - .003))], .0138, (0, 0, -.014), soft=.0025)
wide = lambda out, x: out + ((half if out > 0 else -half) - out) * x / reach
m.cut("lit", "#f3b62b", [(-half_long + .002, wide(left, .002) - .0005), (-half_long + .042, wide(left, .042) - .0005), (-half_long + .042, wide(-right, .042) + .0005), (-half_long + .002, wide(-right, .002) + .0005)], .0012, (0, 0, 0), soft=.0004)
m = thing("stand")
top = s["far"]["z"] / 2 * U - .012
for y in (-half * .72, half * .72):
    for e in (-1, 1):
        m.hose("lit", "#3f7fbf", [(e * .085, y, 0), (0, y, top)], .011, 10)
    m.rod("lit", "#3f7fbf", (-.045, y, top * .45), (.045, y, top * .45), .007, 8)
m.rod("lit", "#e9e6dc", (0, -half, top), (0, half, top), .009, 12)


# The pigeon, once with its wings out and once with them folded.
def pigeon(m, out):
    lump(m, "#8f99a8", (.074, .044, .042), (0, 0, .040), (0, -.22, 0), 3, "#b7bec8")
    neck = m.hose("lit", "#5c8f86", curved([(.024, 0, .046), (.034, 0, .062), (.038, 0, .072)], 3), [.015, .014, .013, .012, .011, .0105, .010], 12)
    paint(neck, lambda p: Vector(linear("#8a5f94")).lerp(Vector(linear("#4f9b84")), max(0, min(1, (p.z - .046) / .026))))
    lump(m, "#76818f", (.025, .021, .021), (.040, 0, .078))
    m.turned("lit", "#3b3836", [(.0034, 0), (.0022, .008), (0, .012)], (.050, 0, .077), (0, 1.75, 0), 8)
    lump(m, "#f2efe9", (.007, .008, .004), (.052, 0, .081), fine=1)
    for s in (-1, 1):
        lump(m, "#f08228", (.0046, .003, .0046), (.0435, s * .0095, .080), fine=1)
        m.hose("lit", "#d9665c", [(.004, s * .009, .022), (.006, s * .010, 0), (.016, s * .012, .001)], .0018, 5)
    m.cut("lit", "#6d7786", [(-.028, -.011), (-.072, -.018), (-.074, 0), (-.072, .018), (-.028, .011)], .004, (0, 0, .036), (0, .12, 0), .001)
    m.cut("lit", "#3f4651", [(-.062, -.0165), (-.073, -.0182), (-.0755, 0), (-.073, .0182), (-.062, .0165)], .0046, (0, 0, .036), (0, .12, 0))
    for s in (-1, 1):
        if out:
            for k, (reach, back, colour) in enumerate(((.112, .010, "#59626f"), (.096, .004, "#8f99a8"), (.066, 0, "#a4adba"))):
                line = [(.018, .012), (.022, reach * .45), (.004, reach), (-.010 - back, reach * .94), (-.022 - back, reach * .55), (-.026 - back, .012)]
                m.cut("lit", colour, [(x, s * y) for x, y in line], .003, (0, 0, .046 + .003 * k), (s * .10, 0, 0), .0008)
        else:
            lump(m, "#a4adba", (.064, .012, .030), (-.006, s * .021, .044), (0, -.16, s * .06), 3)
            for k in (0, 1):
                lump(m, "#3f4651", (.007, .0135, .026), (-.012 - .013 * k, s * .0212, .043), (0, -.3, 0))


pigeon(thing("pigeon"), True)
pigeon(thing("perched"), False)

# The bees' nest: papery bands of brown, with a hole at the front; and bees.
m = thing("hive")
bands = []
for k in range(17):
    t = k / 16
    r = .052 * math.sin(math.pi * (.05 + .90 * t ** .9)) ** .72 * (1 + .035 * (k % 2))
    bands.append((r, -.045 + .105 * t))
o = m.turned("lit", "#d6a24a", [(0, -.047), *bands, (0, .061)], sides=26)
paint(o, lambda p: Vector(linear("#e2b45c" if int((p.z + .045) / .105 * 16 + .5) % 2 else "#b47f36")) * (.85 + .15 * math.sin(p.z * 140 + 3 * math.atan2(p.y, p.x))))
lump(m, "#1f1308", (.014, .026, .026), (.043, -.012, .002), (0, 0, -.25))
m.hose("lit", "#8a5f28", [(.049 * math.cos(-.25) + .0 - .013 * math.sin(-.25) * math.cos(a), -.012 + .013 * math.cos(a), .002 + .013 * math.sin(a)) for a in (k * math.pi / 8 for k in range(16))], .0028, 5, closed=True)


def bee(m, x, y, z, turn):
    with m.moved((x, y, z), turn):
        body = lump(m, "#f6b81e", (.0200, .0128, .0120), (0, 0, 0), fine=2)
        paint(body, lambda p: Vector(linear("#1c140c" if -.0080 < p.x < -.0046 or -.0008 < p.x < .0030 or p.x > .0068 else "#ffc125")))
        for s in (-1, 1):
            m.flat("lit", "#a9b9c2", [(.004, s * .003), (.0015, s * .0125), (-.005, s * .0125), (-.0035, s * .005)], (0, 0, .0052), (s * .35, 0, 0))


for name, seed in (("bees.1", 1), ("bees.2", 5), ("bees.3", 9)):
    m, rng = thing(name), random.Random(seed)
    for k in range(8):
        a, d = k * 2.4 + rng.uniform(-.3, .3), rng.uniform(.032, .064)
        bee(m, d * math.cos(a), d * math.sin(a), rng.uniform(0, .046), -a - math.pi / 2 + rng.uniform(-.5, .5))

# Half a butterfly: the game folds two of these together.
for name, colour, rim in (("wing.1", "#f28b24", "#2a1a12"), ("wing.2", "#f7f4e6", "#4b4a45"), ("wing.3", "#5b8fe0", "#1d2742")):
    m = thing(name)
    for outline in ([(.002, .001), (.016, .010), (.020, .024), (.010, .025), (0, .012), (-.002, .001)], [(-.001, .001), (0, .012), (-.004, .020), (-.014, .018), (-.016, .008), (-.006, .001)]):
        middle = Vector((sum(x for x, _ in outline) / 6, sum(y for _, y in outline) / 6, 0))
        m.flat("lit", rim, outline)
        m.flat("lit", colour, [tuple((Vector((x, y, 0)).lerp(middle, .22) if math.hypot(x, y) > .004 else Vector((x, y, 0))).xy) for x, y in outline], (0, 0, .0004))
    m.rod("lit", "#221a16", (-.010, 0, 0), (.009, 0, 0), .0013, 6)

bpy.context.view_layer.update()
out = []
for m in things:
    bpy.ops.object.select_all(action="DESELECT")
    for o in m.made:
        o.select_set(True)
    bpy.context.view_layer.objects.active = m.made[0]
    if len(m.made) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = m.name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    out.append(o)
bpy.ops.object.select_all(action="DESELECT")
for o in out:
    o.select_set(True)
path = os.path.join(OUT, "garden-things.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_normals=True, export_materials="EXPORT",
                          export_vertex_color="MATERIAL", export_lights=False, export_cameras=False, export_extras=False)


def lighten(path):
    """Store which way each corner faces in 8 bits and its colour in 16, in place of full floats."""
    raw = open(path, "rb").read()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + length]), raw[28 + length:]
    views = [blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in doc["bufferViews"]]
    done = set()
    for prim in (p for mesh in doc["meshes"] for p in mesh["primitives"]):
        for name, kind, most, code in (("NORMAL", "i1", 127, 5120), ("COLOR_0", "<u2", 65535, 5123)):
            k = prim["attributes"][name]
            a = doc["accessors"][k]
            if k in done or a["componentType"] != 5126:
                continue
            done.add(k)
            assert a["type"] == "VEC3" and not a.get("byteOffset") and len(views[a["bufferView"]]) == a["count"] * 12
            packed = np.zeros((a["count"], 4), kind)
            packed[:, :3] = np.round(np.clip(np.frombuffer(views[a["bufferView"]], "<f4").reshape(-1, 3), -1 if name == "NORMAL" else 0, 1) * most)
            if name == "COLOR_0":
                packed[:, 3] = most
                a["type"] = "VEC4"
            views[a["bufferView"]] = packed.tobytes()
            doc["bufferViews"][a["bufferView"]]["byteStride"] = packed.itemsize * 4
            a.update(componentType=code, normalized=True)
            a.pop("min", None), a.pop("max", None)
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted({*doc.get(key, []), "KHR_mesh_quantization"})
    out = bytearray()
    for view, part in zip(doc["bufferViews"], views):
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(part)
        out += part
    out += b"\0" * (-len(out) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + out)


lighten(path)
print(f"Things: {os.path.getsize(path) / 1e6:.2f} MB,", ", ".join(f"{o.name} {sum(len(p.vertices) - 2 for p in o.data.polygons)}" for o in out))
