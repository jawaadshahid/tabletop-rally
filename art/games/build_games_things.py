"""What moves in the games room, apart from the pool balls and the cue: the thrown dice, the spinning top, buttons,
falling dominoes, the puck, bridge blocks and the loose pieces. Run headless:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/games/build_games_things.py

It writes src/assets/games/games-things.glb: a mesh for each, by name, standing on its own spot. They carry their colours in
their corners and no pictures, since the game lights them live. Sizes come from games-track.json."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import build_office_art as office                                       # noqa: E402
import bmesh                                                            # noqa: E402
import bpy                                                              # noqa: E402
from mathutils import Vector                                            # noqa: E402
import room_models as room                                              # noqa: E402
from making import FINISHES, FRONT, Maker, U, ring, toned               # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "games", "games-things.glb")
hazards, loose = room.data["hazards"], room.data["track"]["loose"]
FINISHES["lit"] = dict(rough=.35)
bpy.ops.wm.read_factory_settings(use_empty=True)
things = []


def thing(name):
    m = Maker(name, None)
    things.append(m)
    return m


PIPS = {0: (), 1: ((0, 0),), 2: ((-1, -1), (1, 1)), 3: ((-1, -1), (0, 0), (1, 1)), 4: ((-1, -1), (1, 1), (-1, 1), (1, -1)), 5: ((-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)), 6: ((-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0))}

# The two dice that keep being thrown across the property game. They tumble, so they carry all six faces and turn about their middle.
d = hazards["dice"]["half"] * U * 2
BACK, LEFT, UNDER = (math.pi / 2, 0, math.pi), (math.pi / 2, 0, -math.pi / 2), (math.pi, 0, 0)
for n, (body, dots) in enumerate((("#b3261e", "#f6f1e4"), ("#1f4f86", "#f6f1e4"))):
    m = thing(f"thrown die.{n}")
    m.box("gloss", body, (d, d, d), (0, 0, -d / 2), d * .12, steps=2)
    q, r, e = d * .25, d * .085, d / 2 + .0003
    spots = lambda count: [(a * q, b * q) for a, b in PIPS[count]]
    for a, b in spots(5):
        m.flat("satin", dots, ring(r, 1, 10), (a, b, e))
    for a, b in spots(2):
        m.flat("satin", dots, ring(r, 1, 10), (a, b, -e), UNDER)
    for a, b in spots(3):
        m.flat("satin", dots, ring(r, 1, 10), (a, -e, b), FRONT)
    for a, b in spots(4):
        m.flat("satin", dots, ring(r, 1, 10), (a, e, b), BACK)
    for a, b in spots(1):
        m.flat("satin", dots, ring(r * 1.25, 1, 10), (e, a, b), (math.pi / 2, 0, math.pi / 2))
    for a, b in spots(6):
        m.flat("satin", dots, ring(r, 1, 10), (-e, b, a), LEFT)

# The leather cup they are shaken in, held by its middle: stitched round the rim, dark inside.
cup, m = d * 2.3, thing("dice cup")
m.turned("satin", "#6b3a22", [(0, -cup * .6), (cup * .42, -cup * .6), (cup * .46, -cup * .56), (cup * .52, cup * .52), (cup * .55, cup * .6), (cup * .5, cup * .6), (cup * .47, cup * .5), (cup * .41, -cup * .5), (0, -cup * .5)], sides=28)
m.turned("matte", "#24130c", [(0, -cup * .49), (cup * .41, -cup * .49), (cup * .47, cup * .5)], sides=28)
for h in (cup * .44, -cup * .5):
    m.turned("satin", "#d9b98a", [(cup * (.52 if h > 0 else .465) + .0004, h), (cup * (.52 if h > 0 else .465) + .0004, h + cup * .03)], sides=28)


# ---------------------------------------------------------------- whoever is playing
# The players are out of the picture. Of each there is a hand, and a sleeve which the game draws fainter up the arm.
SKIN, SLEEVE = "#c58c6a", 12


def tube(m, material, colour, points, radii, sides=14, flat=1.0):
    """Like Maker.hose but open at both ends, so that lengths drawn faintly show no discs where they meet."""
    points, bm, rings, side = [Vector(p) for p in points], bmesh.new(), [], None
    for i, (p, r) in enumerate(zip(points, radii)):
        ahead = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        if side is None:
            side = ahead.cross(Vector((0, 0, 1))) if abs(ahead.z) < .9 else ahead.cross(Vector((0, 1, 0)))
        side = (side - ahead * side.dot(ahead)).normalized()
        up = side.cross(ahead)
        rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a) * flat) * r) for a in (k * 2 * math.pi / sides for k in range(sides))])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    return m.add(bm, material, colour)


def finger(m, joints, r):
    """Along its joints: it thins a little and ends round."""
    joints = [Vector(p) for p in joints]
    on = (joints[-1] - joints[-2]).normalized()
    radii = [r * (1 - .14 * i / (len(joints) - 1)) for i in range(len(joints))]
    m.hose("satin", SKIN, [*joints, joints[-1] + on * r * .5, joints[-1] + on * r * .85], [*radii, radii[-1] * .82, radii[-1] * .35], sides=10)


def sleeve(name, start, way, colour, long=.36, wide=.034):
    """A knitted sleeve from the wrist up the arm: a ribbed cuff, then lengths called name.1, name.2 and so on."""
    start, way = Vector(start), Vector(way).normalized()
    cuff = .052
    m = thing(f"{name}.0")
    ribs = [(cuff * k / 12, wide * (1.02 if k % 2 else 1.10)) for k in range(13)]
    m.hose("matte", toned(colour, .8), [start + way * (a - .004) for a, _ in ribs], [r for _, r in ribs], sides=16)
    for k in range(1, SLEEVE):
        a, b = (cuff + (long - cuff) * (k - 1 + t) / (SLEEVE - 1) for t in (0, 1))
        cuts = [a + (b - a) * i / 3 for i in range(4)]
        tube(thing(f"{name}.{k}"), "matte", colour, [start + way * c for c in cuts], [wide * (1.14 + .5 * c / long) for c in cuts], 16)


def cup_hand(m, R):
    """A right hand round the cup, from behind (-x): the fingers round one side, the thumb round the other."""
    f = .0086
    for z, long in ((.030, 1.55), (.011, 1.72), (-.008, 1.6), (-.026, 1.3)):
        r = R + f * .85 + z * .12
        finger(m, [(r * math.cos(a), r * math.sin(a), z) for a in (math.pi + .42 + long * i / 6 for i in range(7))], f if z > -.02 else f * .88)
    r = R + .009 + .022 * .12
    finger(m, [(r * math.cos(a), r * math.sin(a), .020 + .008 * i / 5) for i, a in enumerate(math.pi - .5 - 1.05 * i / 5 for i in range(6))], .0105)
    m.box("satin", SKIN, (.034, .078, .090), (-(R + .015), 0, -.047), soft=.014, steps=3)
    m.hose("satin", SKIN, [(-(R + .026), 0, -.002), (-(R + .060), 0, -.002), (-(R + .090), 0, -.002)], [.033, .029, .027], sides=14, flat=1.2)
    return R + .078


def cue_grip(m, R):
    """A right hand hanging round the butt of the cue, which lies along x: knuckles outside, the fingers under and up the near side."""
    f, r = .0086, R + .0075
    for x, long in ((-.030, 3.3), (-.010, 3.5), (.010, 3.4), (.029, 3.0)):
        finger(m, [(x, -r * math.sin(t), r * math.cos(t)) for t in (.75 + long * i / 9 for i in range(10))], f if x > -.02 else f * .88)
    finger(m, [(.012, .004, .034), (.030, .016, .026), (.044, .022, .012)], .0105)
    m.box("satin", SKIN, (.088, .050, .040), (0, -.012, .006), soft=.015, steps=3)
    m.hose("satin", SKIN, [(-.002, -.014, .030), (-.012, -.030, .058), (-.026, -.052, .086)], [.032, .029, .027], sides=14)
    return (-.022, -.040, .080), (-.88, -.42, .36)


def cue_bridge(m):
    """A left hand flat on the rail, fingers spread, the cue running in the fork of thumb and first finger."""
    for joints, r in ((((-.004, .016, .013), (.030, .019, .017), (.052, .021, .013), (.068, .022, .007)), .0098), (((.000, .036, .014), (.036, .042, .018), (.060, .046, .014), (.078, .048, .007)), .0100),
                      (((-.004, .055, .013), (.030, .064, .016), (.052, .070, .013), (.068, .073, .007)), .0095), (((-.012, .072, .012), (.014, .083, .013), (.032, .090, .011), (.046, .094, .006)), .0084)):
        finger(m, joints, r)
    finger(m, [(-.056, .016, .014), (-.030, .010, .021), (-.008, .0095, .026), (.008, .0095, .027)], .0115)
    # The back of the hand: broad at the knuckles, narrowing to the wrist.
    m.hose("satin", SKIN, [(-.088, .050, .012), (-.060, .047, .014), (-.028, .045, .015), (-.002, .044, .013), (.006, .044, .011)], [.031, .036, .041, .041, .034], sides=16, flat=.36)
    m.hose("satin", SKIN, [(-.070, .046, .014), (-.105, .056, .024), (-.140, .068, .036)], [.034, .030, .027], sides=14, flat=.72)
    return (-.128, .064, .032), (-.84, .40, .34)


cup_hand(next(t for t in things if t.name == "dice cup"), cup * .5)        # its wrist is .12 behind the cup: wristBack in hazard-shapes.ts
sleeve("dice arm", (0, 0, 0), (1, 0, 0), "#8c2f39")


def press_hand(m):
    """A right hand slapping a button, seen from above: bent fingers, their tips together at the origin, the wrist behind (-x)."""
    for knuckle, tip, end, r in ((.031, .021, -.004, .0094), (.010, .002, .004, .0098), (-.012, -.018, -.002, .0093), (-.032, -.036, -.016, .0082)):
        finger(m, [(end - .078, knuckle, .040), (end - .040, (knuckle + tip) / 2, .045), (end - .012, tip, .029), (end, tip, .011)], r)
    finger(m, [(-.120, .034, .028), (-.088, .054, .026), (-.058, .058, .019)], .0112)
    m.hose("satin", SKIN, [(-.150, .002, .042), (-.128, .002, .042), (-.100, .000, .041), (-.076, -.001, .040), (-.067, -.001, .039)], [.029, .034, .040, .041, .034], sides=16, flat=.38)
    m.hose("satin", SKIN, [(-.135, .002, .042), (-.165, .002, .050), (-.200, .002, .062)], [.031, .028, .027], sides=14, flat=.8)
    return (-.186, .002, .057), (-.91, 0, .41)


wrist, up_arm = press_hand(thing("press hand"))
sleeve("player arm.0", wrist, up_arm, "#2f6a9c", long=.24)
sleeve("player arm.1", wrist, up_arm, "#b8452f", long=.24)
m = thing("cue grip")
sleeve("grip arm", *cue_grip(m, .0146), "#c9962e")
m = thing("cue bridge")
sleeve("bridge arm", *cue_bridge(m), "#c9962e")

# The spinning top on the chessboard: turned wood on a steel point, painted in quarters and bands so that its spinning shows from
# above, and a stalk to spin it by. It stands on its point.
t, m = hazards["top"], thing("top")
r, tall = t["radius"] * U, t["high"] * U
m.turned("alloy", "#b9bec6", [(0, 0), (r * .06, .0015), (r * .10, tall * .10)], sides=10)
m.turned("gloss", "#b3261e", [(r * .10, tall * .09), (r * .46, tall * .22), (r * .84, tall * .38), (r, tall * .50), (r, tall * .55), (r * .92, tall * .60)], sides=36)
m.turned("gloss", "#f1ead6", [(r * .92, tall * .60), (r * .88, tall * .62), (r * .22, tall * .62)], sides=36)
m.turned("gloss", "#1f2a44", [(r * .22, tall * .62), (r * .15, tall * .70), (r * .15, tall * .95), (r * .20, tall * .97), (r * .20, tall), (0, tall)], sides=20)
m.turned("gloss", "#f1ead6", [(r + .0003, tall * .505), (r + .0003, tall * .545)], sides=36)
# Three blades of colour on its flat shoulder.
for k in range(3):
    a0, a1 = k * math.pi * 2 / 3, k * math.pi * 2 / 3 + math.pi / 3
    arc = [(rr * math.cos(a), rr * math.sin(a)) for rr, (p, q) in ((r * .86, (a0, a1)), (r * .24, (a1, a0))) for a in (p + (q - p) * i / 8 for i in range(9))]
    m.flat("gloss", "#1f5d8c" if k % 2 else "#e0a02a", arc, (0, 0, tall * .62 + .0003))

# Buttons of the arcade controller, dark and lit. Their foot is the panel, their rest a little proud of it.
radius = hazards["buttons"][0]["radius"] * U
for n, colour in ((0, "#1b5f96"), (1, "#a62f22")):
    for on in (0, 1):
        m = thing(f"button.{n}.{'lit' if on else 'dark'}")
        paint = ("#1f8fe8", "#f0432a")[n] if on else colour
        m.turned("lit" if on else "gloss", paint, [(radius, -.022), (radius, 0), (radius - .003, .0026), (radius * .8, .0030), (radius * .74, .0022), (0, .0018)], sides=40)

# Big dominoes that fall over the road. Their foot's edge is the hinge: they stand behind it, and go over towards +x.
q = hazards["dominoes"]
half, high, thick = q["half"] * U, q["high"] * U, q["thick"] * U
for n, (low, up) in enumerate(((3, 5), (6, 2), (1, 4), (5, 6), (2, 3))):
    for pale in (0, 1):
        m = thing(f"domino.{n}.{'pale' if pale else 'dark'}")
        body, dots = ("#efe6d0", "#1b1c20") if pale else ("#1f2126", "#f0ead8")
        t = 8 * U
        m.box("gloss", body, (t, half * 2, high), (-t / 2, 0, 0), .0022, steps=2)
        for x, way in ((-t - .0002, (math.pi / 2, 0, -math.pi / 2)), (.0002, (math.pi / 2, 0, math.pi / 2))):
            e = 1 if x > 0 else -1
            m.flat("satin", dots, [(-half * .78, -.0007), (half * .78, -.0007), (half * .78, .0007), (-half * .78, .0007)], (x, 0, high / 2), way)
            for count, z in ((low, high * .25), (up, high * .75)):
                for a, b in PIPS[count]:
                    m.flat("satin", dots, ring(half * .15, 1, 12), (x, a * half * .5, z + b * high * .13), way)

# The puck.
r, m = hazards["puck"]["radius"] * U, thing("puck")
m.turned("gloss", "#e2541f", [(0, 0), (r - .002, 0), (r, .002), (r, .014), (r - .0025, .017), (r * .78, .017), (r * .74, .0145), (r * .30, .0145), (r * .26, .0165), (0, .0165)], sides=40)
m.turned("satin", "#f6efe0", [(r * .62, .0149), (r * .50, .0149)], sides=36)

# Blocks of the bridge where one half may drop: the sound half painted like the rest of the bridge, the loose one bare and cracked.
b = hazards["bridge"]
cell, wide = b["cell"] * U, (b["y1"] - b["y0"]) * U / 2
for pair in b["loose"]:
    for row in pair:
        for e in (0, 1):                                   # 0 is the far half
            m = thing(f"block.{row}.{e}")
            m.box("satin", toned(room.bridge_paint(row + (0 if e else 2)), .82), (cell - .003, wide - .002, .030), (0, 0, -.030), .003, steps=2)
m = thing("block.loose")
m.box("matte", "#b98350", (cell - .006, wide - .006, .028), (0, 0, -.030), .003, steps=2)
for line, broad in (([(-.045, -.062), (-.018, -.040), (-.026, -.016), (.012, .004), (.004, .030), (.040, .058)], .0032), ([(-.018, -.040), (.020, -.052), (.046, -.044)], .0022), ([(.012, .004), (-.024, .028), (-.047, .026)], .0024), ([(.004, .030), (-.012, .062)], .0018)):
    for p, s in zip(line, line[1:]):
        long = math.hypot(s[0] - p[0], s[1] - p[1]) or 1
        nx, ny = -(s[1] - p[1]) / long * broad / 2, (s[0] - p[0]) / long * broad / 2
        m.flat("matte", "#2e1a0f", [(p[0] - nx, p[1] - ny), (s[0] - nx * .7, s[1] - ny * .7), (s[0] + nx * .7, s[1] + ny * .7), (p[0] + nx, p[1] + ny)], (0, 0, -.0014))

# What sets the dominoes off: a length of red and white twine across the road, pinned down at both ends. A car that runs over
# it tugs the first domino.
t, m = q["trigger"], thing("trigger")
d = t["halfY"] * U * 2
line = [(.006 * math.sin(k * 1.3), -d / 2 + d * k / 24, .0035 + .0012 * math.sin(k * 2.1)) for k in range(25)]
m.hose("satin", "#f1ead6", line, .0034, 8)
for k in range(24):                                       # the red strand, wound round it
    p, s_ = line[k], line[k + 1]
    mid = tuple((a + b_) / 2 for a, b_ in zip(p, s_))
    m.turned("satin", "#c8372d", [(.0039, -.004), (.0039, .004)], mid, (math.pi / 2, 0, (k % 2) * .5 - .25), 8)
for e in (-1, 1):                                         # drawing pins
    m.turned("alloy", "#d9b24a", [(0, 0), (.011, 0), (.011, .002), (.007, .0045), (0, .0052)], (0, e * d / 2, .001), sides=16)

# Loose pieces: what cars knock about.
size = lambda name: next(i for i in loose if i["name"].startswith(name))
i = size("Pawn")
for pale in (0, 1):
    room.piece(thing(f"pawn.{'pale' if pale else 'dark'}"), "pawn", i["halfX"] * U, i["top"] * U, bool(pale))
i = size("Domino")
for pale in (0, 1):
    m, (w, d, h) = thing(f"small domino.{'pale' if pale else 'dark'}"), (i["halfX"] * U * 2, i["halfY"] * U * 2, i["top"] * U)
    body, dots = ("#efe6d0", "#1b1c20") if pale else ("#1f2126", "#f0ead8")
    m.box("gloss", body, (w, d, h), soft=.002, steps=2)
    m.flat("satin", dots, [(-.0006, -d * .38), (.0006, -d * .38), (.0006, d * .38), (-.0006, d * .38)], (0, 0, h + .0002))
    for count, x in ((3, -w / 4), (5, w / 4)):
        for a, b_ in PIPS[count]:
            m.flat("satin", dots, ring(.0026, 1, 10), (x + a * w * .13, b_ * d * .26, h + .0002))
i = size("Checker")
for red_ in (0, 1):
    m, r, h = thing(f"checker.{'red' if red_ else 'black'}"), i["halfX"] * U, i["top"] * U
    m.turned("gloss", "#a8281f" if red_ else "#201d1d", [(0, 0), (r, 0), (r, h * .85), (r * .92, h), (r * .80, h), (r * .74, h * .76), (r * .58, h * .76), (r * .54, h * .92), (r * .30, h * .92), (0, h * .80)], sides=32)
i = size("Chalk")
m, w, h = thing("chalk"), i["halfX"] * U * 2, i["top"] * U                 # a cube in its blue paper, its top worn hollow by cues
m.box("matte", "#2d6ea3", (w, w, h - .001), soft=.0012)
m.flat("matte", "#6fb4dc", [(-w * .46, -w * .46), (w * .46, -w * .46), (w * .46, w * .46), (-w * .46, w * .46)], (0, 0, h - .0006))
m.flat("matte", "#4a93c0", ring(w * .34, 1, 18), (0, 0, h - .0003))
m.flat("matte", "#3a7fae", ring(w * .20, 1, 14), (.0004, -.0003, h))
for face, at in ((FRONT, (0, -w / 2 - .0002, h * .34)), (BACK, (0, w / 2 + .0002, h * .34)), ((math.pi / 2, 0, math.pi / 2), (w / 2 + .0002, 0, h * .34))):
    m.flat("matte", "#e7e2d2", [(-w * .36, -h * .13), (w * .36, -h * .13), (w * .36, h * .13), (-w * .36, h * .13)], at, face)
for kind, colour, dark in (("House", "#3f8a55", "#285f39"), ("Hotel", "#b23a2c", "#7e241b")):
    i = size(kind)                                         # little wooden ones: a pitched roof along x, eaves, a chimney, the door and windows cut in the paint
    m, (w, d, h) = thing(kind.lower()), (i["halfX"] * U * 2, i["halfY"] * U * 2, i["top"] * U)
    wall, eave = h * .60, h * .56
    m.box("satin", colour, (w - .003, d - .003, wall), soft=.0008)
    bm = bmesh.new()
    rows = [[bm.verts.new((x, y, z)) for y, z in ((-d / 2, eave), (d / 2, eave), (d / 2, eave + .002), (0, h), (-d / 2, eave + .002))] for x in (-w / 2, w / 2)]
    for k in range(5):
        bm.faces.new((rows[0][k], rows[0][(k + 1) % 5], rows[1][(k + 1) % 5], rows[1][k]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[1])
    m.add(bm, "satin", toned(colour, .84), smooth=False)
    m.box("satin", dark, (.005, .005, h * .30), (w * .27, d * .14, h * .72), .0004)
    n = 2 if kind == "House" else 4
    for face, y in ((FRONT, -d / 2 + .0013), (BACK, d / 2 - .0013)):
        for k in range(n):
            door, x, tall = k == n // 2, (k - (n - 1) / 2) * (w - .006) / n, wall * (.62 if k == n // 2 else .34)
            m.flat("satin", dark if door else "#efe5c8", [(-.0024, 0), (.0024, 0), (.0024, tall), (-.0024, tall)], (x, y, .0006 if door else wall * .42), face)
i = size("Die")
for red_ in (0, 1):
    room.die(thing(f"die.{'red' if red_ else 'pale'}"), i["halfX"] * U * 2, (0, 0, 0), "#b3261e" if red_ else "#f1ead6", "#f6f1e4" if red_ else "#1b1c20")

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
    o.name = o.data.name = m.name.replace(" ", "_")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lay = o.data.uv_layers
    while lay:
        lay.remove(lay[0])
    normals = o.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    normals.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=normals.name)
    out.append(o)
bpy.ops.object.select_all(action="DESELECT")
for o in out:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_normals=True, export_materials="EXPORT",
                          export_vertex_color="MATERIAL", export_lights=False, export_cameras=False, export_extras=False)
print(f"Things: {os.path.getsize(OUT) / 1e6:.2f} MB, {len(out)}, {sum(len(o.data.polygons) for o in out)} faces")
