"""What moves in the games room, apart from the pool balls and the cue: the cage, the lucky dip card, the red knight, buttons,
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
import bpy                                                              # noqa: E402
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


# The cage that drops on the lock-up square: steel bars with rounded corners, a barred roof and a ring to lift it by.
j, m = hazards["jail"], thing("cage")
h, high = j["half"] * U, j["high"] * U
for a in (-1, -.5, 0, .5, 1):
    for x, y in {(a * h, -h), (a * h, h), (-h, a * h), (h, a * h)}:
        m.rod("alloy", "#8d959f", (x, y, .004), (x, y, high), .0042, 10)
for z in (.004, high * .5, high):
    m.hose("alloy", "#747c86", [(sx * h, sy * h, z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], .0062, 8, closed=True)
for a in (-.5, 0, .5):
    m.rod("alloy", "#8d959f", (a * h, -h, high), (a * h, h, high), .0040, 8)
    m.rod("alloy", "#8d959f", (-h, a * h, high), (h, a * h, high), .0040, 8)
m.hose("alloy", "#c9a03d", [(.026 * math.cos(t), 0, high + .028 + .026 * math.sin(t)) for t in (k * math.pi / 10 for k in range(20))], .0042, 8, closed=True)

# The lucky dip card: green and an arrow on one side, red and a bar on the other. The way to drive is away from the player.
c, m = hazards["cards"][0], thing("card")
w, d = c["halfX"] * U * 2, c["halfY"] * U * 2
m.box("satin", "#f4efe2", (w, d, .0016), corner=.012, soft=0)
for up, colour in ((1, "#2f9e55"), (-1, "#c8372d")):
    flip, z = (0, 0 if up > 0 else math.pi, 0), .0019 if up > 0 else -.0003
    n = 5
    r, x, y = .010, w / 2 - .006, d / 2 - .006
    line = [(sx * (x - r) + r * math.cos(t), sy * (y - r) + r * math.sin(t)) for sx, sy, a in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for t in ((a + k / n) * math.pi / 2 for k in range(n + 1))]

    def drawn(colour, outline, lift):
        obj = m.flat("satin", colour, outline, (0, 0, z + up * lift), flip)
        return obj
    drawn(colour, line, 0)
    if up > 0:
        drawn("#f6f7ee", [(0, d * .36), (-w * .34, d * .02), (-w * .13, d * .02), (-w * .13, -d * .34), (w * .13, -d * .34), (w * .13, d * .02), (w * .34, d * .02)], .0004)
    else:
        for e in (-1, 1):                                  # a cross: not this way
            a = math.pi / 4 * e
            long, wide = w * .44, w * .09
            drawn("#f6f7ee", [(p * math.cos(a) - q * math.sin(a), p * math.sin(a) + q * math.cos(a)) for p, q in ((-long, -wide), (long, -wide), (long, wide), (-long, wide))], .0004 + .0001 * e)

# The red knight, looking along +x: a turned foot, a neck that curves, a long head and a cut mane.
k, m = hazards["knight"], thing("knight")
r, tall, red = k["radius"] * U, k["high"] * U, "#8a1610"
m.turned("gloss", red, [(0, 0), (r * .97, 0), (r, .003), (r, .008), (r * .86, .011), (r * .82, .017), (r * .62, .023), (r * .70, .028), (0, .030)], sides=30)
side = [(-.78, .20), (.62, .20), (.50, .30), (.30, .40), (.22, .50), (.34, .56), (.62, .54), (.86, .50), (1.02, .55), (1.05, .63), (.84, .72), (.56, .84), (.30, .92), (.16, 1.0), (.06, .93), (-.22, .90), (-.52, .78), (-.74, .60), (-.84, .42)]
for thick, grow in ((.62, 1.0), (.86, .90)):
    mid = (-.02, .55)
    line = [((mid[0] + (x - mid[0]) * grow) * r, (mid[1] + (z - mid[1]) * grow) * tall) for x, z in side]
    m.cut("gloss", red, line, r * thick, (0, r * thick / 2, 0), (math.pi / 2, 0, 0), soft=.0022, smooth=False)
for q in range(6):
    a = side[-2 - q] if q < 3 else side[-2 - q]
    m.box("gloss", toned(red, .78), (.007, r * .22, .010), ((a[0] - .02) * r, 0, a[1] * tall - .004), .0015, (0, .5, 0))
for e in (-1, 1):
    m.turned("gloss", "#f3e6c8", [(0, .0008), (.0022, .0004), (.0030, 0)], (r * .42, e * r * .435, tall * .73), (-e * math.pi / 2, 0, 0), 10)

# Buttons of the arcade controller, dark and lit. Their foot is the panel, their rest a little proud of it.
radius = hazards["buttons"][0]["radius"] * U
for n, colour in ((0, "#1b5f96"), (1, "#a62f22")):
    for on in (0, 1):
        m = thing(f"button.{n}.{'lit' if on else 'dark'}")
        paint = ("#48c4ff", "#ff6a48")[n] if on else colour
        m.turned("lit" if on else "gloss", paint, [(radius, -.022), (radius, 0), (radius - .003, .0026), (radius * .8, .0030), (radius * .74, .0022), (0, .0018)], sides=40)

# Big dominoes that fall over the road. Their foot's edge is the hinge: they stand behind it, and go over towards +x.
q = hazards["dominoes"]
half, high, thick = q["half"] * U, q["high"] * U, q["thick"] * U
PIPS = {0: (), 1: ((0, 0),), 2: ((-1, -1), (1, 1)), 3: ((-1, -1), (0, 0), (1, 1)), 4: ((-1, -1), (1, 1), (-1, 1), (1, -1)), 5: ((-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)), 6: ((-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0))}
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

# The mat that sets the dominoes off.
t, m = q["trigger"], thing("trigger")
w, d = t["halfX"] * U * 2, t["halfY"] * U * 2
m.box("matte", "#22242a", (w, d, .0016), corner=.01, soft=0)
for n in range(9):
    y = (n - 4) * d / 9
    m.flat("satin", "#efb822", [(-w * .36, y - d * .040), (w * .36, y - d * .015), (w * .36, y + d * .035), (-w * .36, y + d * .010)], (0, 0, .0020))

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
