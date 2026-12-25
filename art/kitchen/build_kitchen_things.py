"""What moves in the kitchen: the kettle and its lid, the shopping bag, the washing-up bottle, the turntable, the rolling pin, the
toast and the toaster's lever, and the loose spoons, peas, grapes and ice. Run headless after changing a hazard's size:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/build_kitchen_things.py

It writes src/assets/kitchen/kitchen-things.glb: a mesh for each, by name, standing on its own spot. They carry their colours in
their corners and no pictures, since the game lights them live. Sizes come from kitchen-track.json."""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kitchen_models import BRASS, FINISHES, FRONT, RIGHT, STEEL, Maker, U, bmesh, data, shapes, toned        # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "kitchen", "kitchen-things.glb")
hazards, loose = data["hazards"], {i["name"]: i for i in data["track"]["loose"]}
FINISHES.update({"paper": dict(rough=.8), "wood": dict(rough=.5), "ice": dict(rough=.06, shiny=.7), "crumb": dict(rough=.85)})
bpy.ops.wm.read_factory_settings(use_empty=True)
things = []


def thing(name):
    m = Maker(name, None)
    things.append(m)
    return m


of = lambda name: next(s for s in shapes if s["n"] == name)

# The kettle: cream enamel and brass, its spout to the right, where the steam comes out; its base stays with it.
s = of("Kettle")
r, h, m = s["halfX"] * U, (s["z1"] - s["z0"]) * U, thing("kettle")
m.turned("satin", "#26282d", [(r - .002, 0), (r, .003), (r, .012), (r - .006, .015)], sides=40)
m.turned("enamel", "#efe4cd", [(r - .008, .015), (r - .002, .024), (r - .0005, .045), (r - .008, h * .62), (r * .66, h - .012), (r * .62, h - .006), (r * .60, h - .004), (0, h - .004)], sides=44)
m.turned("alloy", BRASS, [(r - .0012, .022), (r + .0002, .028), (r - .0002, .034)], sides=44)
m.turned("alloy", BRASS, [(r * .66, h - .013), (r * .665, h - .008), (r * .62, h - .004)], sides=36)
m.hose("enamel", "#efe4cd", [(r * .55, 0, h * .42), (r * .95, 0, h * .50), (r * 1.12, 0, h * .60), (r * 1.22, 0, h * .655)], [.021, .016, .012, .010], 16)
m.hose("alloy", BRASS, [(r * 1.19, 0, h * .640), (r * 1.25, 0, h * .668)], [.0112, .0108], 16)
m.hose("wood", "#5a3420", [(-r * .55, 0, h * .93), (-r * .95, 0, h * .99), (-r * 1.32, 0, h * .88), (-r * 1.36, 0, h * .62), (-r * 1.10, 0, h * .36), (-r * .82, 0, h * .32)], [.007, .009, .0095, .0095, .0085, .007], 12)
m.box("satin", "#c0392b", (.012, .016, .006), (-r * .93, 0, h * .20), .002)
m = thing("kettle lid")
m.turned("enamel", "#efe4cd", [(r * .60, 0), (r * .58, .004), (r * .34, .011), (0, .014)], sides=36)
m.turned("wood", "#5a3420", [(.005, .012), (.004, .018), (.011, .025), (.012, .031), (.008, .036), (0, .037)], sides=20)

# The shopping bag: brown paper, its top open, folds down its sides, two string handles, and ice cubes showing.
s = of("Shopping bag")
w, d, h, m = 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U, thing("bag")
kraft, inner = "#c49a68", "#8a673f"
for side in (0, 1):
    bm, thick = bmesh.new(), .003 * side
    rows = []
    for k in range(7):
        z, belly = h * k / 6, .010 * math.sin(math.pi * k / 6)
        line = []
        for ax, ay, n in ((-1, -1, "x"), (1, -1, "y"), (1, 1, "x"), (-1, 1, "y")):
            for t in range(6):
                q = 2 * t / 6
                x, y = (ax + (q if ax < 0 else -q), ay) if n == "x" else (ax, ay + (q if ay < 0 else -q))
                crease = .012 * (k / 6) * (1 - abs(q - 1)) if n == "y" else 0
                wave = .004 * math.sin(5 * t + 2.1 * k + ax * 3)
                line.append(bm.verts.new((x * (w / 2 - thick - .006 - crease) + (belly * x), y * (d / 2 - thick - .006) + belly * y + wave * (n == "x") * (k > 0), z + (.006 * math.sin(3 * t + ax) if k == 6 else 0))))
        rows.append(line)
    for a, b in zip(rows, rows[1:]):
        for i in range(24):
            j = (i + 1) % 24
            bm.faces.new((a[i], a[j], b[j], b[i])[::1 if side == 0 else -1])
    if side:
        m.add(bm, "paper", inner, smooth=False, as_drawn=True)
    else:
        m.add(bm, "paper", kraft, smooth=False, as_drawn=True)
m.box("paper", "#5c4327", (w - .03, d - .03, .002), (0, 0, h * .70), 0)
for k in range(11):
    a, q = k * 2.4, math.sqrt((k + .5) / 11)
    m.box("ice", ("#dff3fb", "#c4e6f5")[k % 2], (.040, .040, .036), (q * (w / 2 - .055) * math.cos(a), q * (d / 2 - .055) * math.sin(a), h * .70 + .006 * (k % 3)), .006, (.3 * math.sin(k), .3 * math.cos(k * 2), k), 2)
for side in (-1, 1):
    y = side * (d / 2 - .008)
    m.hose("paper", "#9c7444", [(-.07, y, h * .90), (-.068, y + side * .012, h * 1.06), (-.035, y + side * .020, h * 1.16), (.035, y + side * .020, h * 1.16), (.068, y + side * .012, h * 1.06), (.07, y, h * .90)], .0048, 8)
    m.box("paper", "#b38a58", (.19, .002, .045), (0, side * (d / 2 + .006), h * .85), 0)
for front, turn, size in ((d / 2 + .0075, FRONT, .085), (w / 2 + .0075, RIGHT, .080)):         # a pear, stamped in green
    at = (0, -front) if turn == FRONT else (front, 0)
    pear = [(size * (.55 + .20 * math.cos(2 * t) * (math.sin(t) < 0) + (0 if math.sin(t) < 0 else -.18 * math.sin(t))) * math.cos(t), size * 1.05 * math.sin(t)) for t in (k * math.pi / 16 for k in range(32))]
    m.flat("paper", "#4f7a4a", pear, (*at, h * .46), turn)
    m.flat("paper", "#4f7a4a", [(.004, size * 1.0), (.040, size * 1.22), (.062, size * 1.52), (.024, size * 1.42)], (*at, h * .46), turn)

# Washing-up liquid, lying on its side: soft clear plastic with a red cap, its foot away from the player.
b, m = hazards["bottle"], thing("washing-up")
w, d, high = b["halfX"] * U * 2, b["halfY"] * U * 2, 14 * U
m.pebble("gloss", "#3aa35f", (w * .86, d * .90, high), (0, d * .06, 0), .62, cuts=8)
m.pebble("satin", "#f6f2e4", (w * .52, d * .44, .002), (0, d * .08, high * .985), .75, cuts=4)
m.pebble("satin", "#e8b83a", (w * .22, w * .22, .001), (0, d * .12, high * 1.045), .1, cuts=4)
m.box("satin", "#2f7a48", (w * .34, .005, .001), (0, -.004, high * 1.05), 0)
m.rod("satin", "#d9482b", (0, -d * .36, high * .48), (0, -d * .50, high * .48), high * .44, 18)
m.rod("satin", "#f6f2e4", (0, -d * .50, high * .48), (0, -d * .58, high * .48), high * .26, 14)

# The turntable: two woods in slices, so that its turning shows, an inlaid ring and a rim.
r, m = hazards["susan"]["radius"] * U, thing("turntable")
for k in range(12):
    line = [(0, 0)] + [((r - .006) * math.cos((k + j / 5) * math.pi / 6), (r - .006) * math.sin((k + j / 5) * math.pi / 6)) for j in range(6)]
    m.flat("wood", ("#e0b47a", "#8d5832")[k % 2], line, (0, 0, .0018))
m.turned("wood", "#6b4022", [(r, 0), (r - .001, .0018), (r - .008, .0021)], sides=56)
for a, b_, colour in ((.62, .585, "#f0dcb4"), (.30, .27, "#f0dcb4")):
    m.turned("wood", colour, [(r * a, .0020), (r * b_, .0020)], sides=48)
m.turned("alloy", BRASS, [(.020, .0019), (.018, .0026), (0, .0028)], sides=26)

# The rolling pin, stood on end round its own middle: the game lays it down and rolls it.
p, m = hazards["pin"], thing("rolling pin")
r, half = p["radius"] * U, p["half"] * U
body = half * .78
m.turned("wood", "#d9a566", [(0, -body), (r * .55, -body), (r * .92, -body + .003), (r, -body + .008), (r, body - .008), (r * .92, body - .003), (r * .55, body), (0, body)], sides=32)
for k in range(5):
    a = k * 2 * math.pi / 5 + .3 * k
    m.hose("wood", ("#b98148", "#c8945a")[k % 2], [(r * 1.001 * math.cos(a + .04 * q), r * 1.001 * math.sin(a + .04 * q), body * .94 * q) for q in (-1, -.4, .3, 1)], .0010, 5)
for side in (-1, 1):
    m.turned("alloy", BRASS, [(r * .42, side * body - .001), (r * .42, side * body + .003)] if side > 0 else [(r * .42, side * body - .003), (r * .42, side * body + .001)], sides=18)
    ends = [(0, body), (r * .30, body), (r * .52, body + (half - body) * .35), (r * .56, body + (half - body) * .75), (r * .36, half), (0, half)]
    m.turned("enamel", "#b8322a", ends if side > 0 else [(q, -z) for q, z in reversed(ends)], sides=20)

# Toast: one slice, brown at its crust, its face to the right. The lever is a small white handle.
t, m = hazards["toaster"], thing("toast")
wide, tall, thick = t["halfY"] * U * 2 * .74, .108, .022
arch = [(-.5, 0), (.5, 0), (.5, .62), (.555, .72), (.55, .86), (.44, .97), (.22, 1), (0, .985), (-.22, 1), (-.44, .97), (-.55, .86), (-.555, .72), (-.5, .62)]
line = [(x * wide * .90, y * tall) for x, y in arch]
m.cut("crumb", "#8a4a1c", line, thick, (-thick / 2, 0, -.106), RIGHT, .0020)
for k, (shrink, colour) in enumerate(((.90, "#d59a4e"), (.62, "#c4833a"))):
    for side in (-1, 1):
        face = [(x * shrink * side, (y - tall / 2) * shrink + tall / 2) for x, y in line]
        m.flat("crumb", colour, face if side > 0 else face[::-1], (side * (thick / 2 + .0003 + .0003 * k), 0, -.106), RIGHT if side > 0 else (math.pi / 2, 0, -math.pi / 2))
m = thing("lever")
m.box("satin", "#f4f1e6", (.050, .026, .016), soft=.005, steps=3)
m.box("alloy", STEEL, (.010, .018, .008), (0, .018, .004), .001)

# Loose things.
size = lambda name: tuple(loose[name][k] * U for k in ("halfX", "halfY", "top"))
x, y, h = size("Teaspoon.0")
m = thing("teaspoon")
m.hose("alloy", "#ccd1d5", [(-x, 0, h * .35), (-x * .7, 0, h * .4), (-x * .1, 0, h * .55), (x * .25, 0, h * .5)], [y * .55, y * .42, y * .24, y * .32], 10, flat=.5)
m.pebble("alloy", "#ccd1d5", (x * .9, y * 2, h * .8), (x * .56, 0, 0), .05, cuts=5)
m.pebble("satin", "#8b9196", (x * .66, y * 1.45, h * .16), (x * .56, 0, h * .68), .05, cuts=3)
for name, colour in (("pea", "#63a83e"), ("pea pale", "#84ba56")):
    x, y, h = size("Pea.0")
    m = thing(name)
    m.turned("gloss", colour, [(0, 0), (x * .65, h * .10), (x, h * .45), (x * .85, h * .78), (x * .4, h * .97), (0, h)], sides=16)
    m.turned("satin", toned(colour, .7), [(x * .16, h * .995), (0, h * 1.01)], sides=8)
x, y, h = size("Grape.0")
m = thing("grape")
m.pebble("gloss", "#6a3a78", (x * 2, y * 2, h), square=.02, cuts=6)
m.pebble("satin", "#8f629c", (x * .9, y * .8, h * .06), (-x * .1, -y * .2, h * .955), .1, cuts=3)
m.rod("satin", "#7a8a45", (x * .92, 0, h * .5), (x * 1.18, 0, h * .56), .0016, 7)
x, y, h = size("Ice.0")
m = thing("ice")
m.box("ice", "#cfeaf6", (2 * x, 2 * y, h), soft=.0050, steps=3)
m.box("ice", "#f4fbff", (1.25 * x, 1.25 * y, .0006), (0, 0, h), 0, corner=.004)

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
