"""What moves in the living room: the robot vacuum, the record and its arm, the armchair's footrest, the books that fall, the clock's pendulum,
the speaker's cone, a white key of the piano, and the loose popcorn and balls of wool. Run headless after changing a hazard's size:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/living/build_living_things.py

It writes src/assets/living/living-things.glb: a mesh for each, by name, standing on its own spot. They carry their colours in
their corners and no pictures, since the game lights them live. Sizes come from living-track.json."""
import math
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from living_models import BLACK, BRASS, FINISHES, FRONT, Maker, U, data, lumps, tinted, toned        # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "living", "living-things.glb")
hazards, loose = data["hazards"], {i["name"]: i for i in data["track"]["loose"]}
# No pictures here: every finish is a plain one.
FINISHES.update({"shell": dict(rough=.3), "rubber": dict(rough=.8), "vinyl": dict(rough=.12, shiny=.7), "paper": dict(rough=.7), "wool": dict(rough=.95), "hide": dict(rough=.4, shiny=.4),
                 "wood": dict(rough=.5), "corn": dict(rough=.8), "bone": dict(rough=.2), "lamp": dict(rough=.2, shiny=.8)})
bpy.ops.wm.read_factory_settings(use_empty=True)
made = []


def thing(name):
    m = Maker(name, None)
    made.append(m)
    return m


# The robot vacuum: a low white disc with a dark bumper round its front half, a turret, and its lamp. It drives towards +x.
v = hazards["vacuum"]
r, h, m = v["radius"] * U, v["high"] * U, thing("vacuum")
m.turned("rubber", "#1c1d20", [(r * .9, .004), (r * .97, .008), (r * .97, h * .5), (r * .9, h * .56)], sides=56)
m.turned("shell", "#eceae4", [(r * .955, h * .5), (r * .955, h * .8), (r * .9, h * .9), (r * .5, h * .93), (0, h * .93)], sides=56)
m.turned("shell", "#2a2c31", [(r * .5, h * .93), (r * .5, h * .94), (r * .2, h * .95), (0, h * .95)], sides=40)
m.turned("shell", "#2a2c31", [(r * .26, h * .93), (r * .27, h * 1.16), (r * .24, h * 1.2), (0, h * 1.2)], (-r * .3, 0, 0), sides=28)
m.turned("lamp", "#4fd0ff", [(r * .275, h * 1.02), (r * .28, h * 1.1)], (-r * .3, 0, 0), sides=28)
bm = bmesh.new()
rows = []
for k in range(21):                                                      # the bumper
    a = -math.pi * .55 + k * math.pi * 1.1 / 20
    rows.append([bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)) for rr, z in ((r * .97, h * .16), (r * 1.0, h * .2), (r * 1.0, h * .7), (r * .97, h * .76))])
for a, b in zip(rows, rows[1:]):
    for j in range(3):
        bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
m.add(bm, "shell", "#34363b")
m.turned("lamp", "#7dff9a", [(r * .07, 0), (r * .06, .002), (0, .003)], (r * .55, 0, h * .93), sides=16)
m.box("shell", "#c9ccd1", (r * .5, r * .12, .002), (r * .15, 0, h * .93), .001, corner=.004)
for side in (-1, 1):                                                     # its side brushes
    for k in range(3):
        a = k * 2.1 + side
        m.rod("rubber", "#e0b02a", (r * .62, side * r * .62, .004), (r * .62 + r * .22 * math.cos(a), side * r * .62 + r * .22 * math.sin(a), .002), .002, 5)

# The record: grooves that catch the light in two fans, and a red label. It lies on the deck with its middle at its spot.
rec = hazards["record"]
r, m = rec["radius"] * U, thing("record")
bands = [(r, 0), (r * .985, 0), (r * .96, 1), (r * .82, 1), (r * .81, 2), (r * .68, 1), (r * .67, 2), (r * .55, 1), (r * .54, 2), (r * .44, 1), (r * .43, 0), (r * .34, 0)]
n, bm, rings, looks = 96, bmesh.new(), [], []
for far, kind in bands:
    rings.append([bm.verts.new((far * math.cos(i * 2 * math.pi / n), far * math.sin(i * 2 * math.pi / n), .0008)) for i in range(n)])
for (a, (_, kind)), b in zip(zip(rings, bands), rings[1:]):
    for i in range(n):
        bm.faces.new((b[i], a[i], a[(i + 1) % n], b[(i + 1) % n]))
        looks.append(kind)
disc = m.add(bm, "vinyl", "#ffffff", as_drawn=True)
tint = disc.data.color_attributes["Tint"].data
for p, kind in zip(disc.data.polygons, looks):
    for loop in p.loop_indices:
        c = disc.data.vertices[disc.data.loops[loop].vertex_index].co
        fan = abs(math.cos(math.atan2(c.y, c.x) - .5)) ** 10
        shade = (.012, .016 + .22 * fan, .006)[kind] + (.03 * fan if kind != 1 else 0)
        tint[loop].color = (shade, shade, shade * 1.08, 1)
m.turned("paper", "#c8402f", [(r * .34, .001), (r * .08, .001), (0, .001)], sides=40)
m.turned("paper", "#f1e3b8", [(r * .2, .0012), (r * .17, .0012)], sides=40)
m.text("paper", "#fff1d6", "LIVING ROOM GRAND PRIX", r * .09, (0, r * .235, .0013), wide=r * .46)            # the room's song (src/songs.ts): it shows that it turns
m.text("paper", "#2b1a14", "33 rpm", r * .07, (0, -r * .27, .0013), wide=r * .24)
m.turned("lamp", "#d9dce0", [(.0036, 0), (.0036, .004), (0, .005)], sides=12)

# The arm, from its post along +x to its head, whose needle is on the record. It swings about its own spot.
arm, needle, m = rec["arm"], rec["needle"], thing("arm")
long, down = math.hypot(needle["x"] - arm["x"], needle["y"] - arm["y"]) * U, (arm["z"] - needle["z"]) * U
m.turned("shell", "#c9ccd1", [(.017, -.008), (.018, .0), (.015, .008), (0, .009)], sides=24)
m.hose("shell", "#d6d9de", [(-.03, 0, .002), (0, 0, .002), (long * .55, 0, .003), (long - .05, .008, -.004), (long - .02, .003, -down + .018)], .0038, 10)
m.turned("rubber", "#2a2c30", [(0, -.013), (.013, -.013), (.0135, .011), (0, .011)], (-.032, 0, .002), (0, math.pi / 2, 0), 20)
m.box("shell", "#17181b", (.036, .02, .009), (long - .008, 0, -down + .010), .002)
m.box("shell", "#c8402f", (.012, .014, .008), (long - .002, 0, -down + .003), .0015)
m.rod("shell", "#e8e8ea", (long, 0, -down + .004), (long, 0, -down + .0004), .0007, 5)
m.rod("shell", "#c9ccd1", (long + .006, -.008, -down + .014), (long + .012, -.024, -down + .017), .0014, 6)

# The footrest, folded out of the armchair on two steel arms: a buttoned leather pad with its hinge at its spot, reaching out along +x. Its
# edge along +y slopes down to the rug, and is what a car drives up. `halfX`, `halfY` and `z` are the flat part a car stands on.
f = hazards["footrest"]
near, far, m = (f["hinge"] - f["x"] - f["halfX"]) * U, (f["hinge"] - f["x"] + f["halfX"]) * U, thing("footrest")
half, high, slope = f["halfY"] * U, f["z"] * U - .0024, (f["nose"] - f["y"]) * U        # the rug is 2 mm thick, and it lies on that
LEATHER, across, along = "#94562f", (far - near) / 4, half / 2
buttons = [(near + across * (k + .5 * (row % 2) + .5), -half + along * (row + .5) * .92 + .012) for row in range(4) for k in range(4 - row % 2)]


def pad_at(x, y):
    """How high the leather stands, and how light it is: round at its edges, drawn in at each button and along the folds between them."""
    edge = max(0, min(x - near, far - x, y + half))
    round_ = math.sqrt(1 - (1 - min(1, edge / .014)) ** 2)
    if y > half:                                                         # the sloping edge, stuffed as well
        t = (y - half) / (slope - half)
        seam = min(1, (y - half) / .010)
        bulge = .0022 * math.sin(math.pi * min(1, t * 1.02)) * abs(math.sin((x - near) / across * math.pi)) ** .5
        return max(.0012, (high * (1 - t) + bulge - .0016 * (1 - seam)) * (.35 + .65 * round_)), .80 + .14 * seam + .06 * round_
    # Folds run from button to button both ways, so the leather between them stands in diamonds.
    a = (x - buttons[0][0]) / across + (y - buttons[0][1]) / (along * .92) / 2
    b = (x - buttons[0][0]) / across - (y - buttons[0][1]) / (along * .92) / 2
    fold = min(abs(a - round(a)), abs(b - round(b))) * 2
    inside = min(1, max(0, (min(edge, half - y) - .010) / .025))
    dip = (1 - min(1, fold / .5)) ** 2 * inside
    pull = max(max(0, 1 - math.hypot(x - u, y - v) / .030) for u, v in buttons) ** 2 * inside
    seam = min(1, (half - y) / .010)
    return max(.0012, (high - .0040 * dip - .0070 * pull - .0016 * (1 - seam)) * round_), (1 - .26 * dip - .34 * pull) * (.62 + .38 * round_) * (.86 + .14 * seam)


bm, light = bmesh.new(), {}
nx, ny = 40, 50
grid = [[None] * (ny + 1) for _ in range(nx + 1)]
for i in range(nx + 1):
    for j in range(ny + 1):
        ease = lambda t: .5 - .5 * math.cos(math.pi * t)
        x, y = near + (far - near) * (.75 * i / nx + .25 * ease(i / nx)), -half + (slope + half) * j / ny
        z, _ = pad_at(x, y)
        grid[i][j] = bm.verts.new((x, y, z))
for i in range(nx):
    for j in range(ny):
        bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
rim = [grid[i][0] for i in range(nx)] + [grid[nx][j] for j in range(ny)] + [grid[i][ny] for i in range(nx, 0, -1)] + [grid[0][j] for j in range(ny, 0, -1)]
low = [bm.verts.new((v.co.x, v.co.y, -.0045)) for v in rim]              # its sides reach down through the rug's pile
for k in range(len(rim)):
    n = (k + 1) % len(rim)
    bm.faces.new((rim[n], rim[k], low[k], low[n]))
tinted(m.add(bm, "hide", LEATHER), lambda x, y, z: pad_at(x, y)[1] * (1 + .05 * lumps((x, y, 0), .09, 2)))
for u, v in buttons:
    m.turned("hide", toned(LEATHER, .62), [(.0075, 0), (.0068, .0018), (.004, .0028), (0, .0031)], (u, v, pad_at(u, v)[0] - .0006), sides=12)
piped = lambda *spots: m.hose("hide", toned(LEATHER, .55), [(x, y, z) for x, y, z in spots], .0024, 6)
piped(*((near + (far - near) * k / 12, half, high - .0010) for k in range(13)))
for x, inward in ((near, 1), (far, -1)):
    piped((x + inward * .004, slope - .004, .0030), (x + inward * .004, half, high * .62), (x + inward * .004, 0, high * .62), (x + inward * .004, -half + .004, high * .62))
piped(*((near + .004 + (far - near - .008) * k / 6, -half + .004, high * .62) for k in range(7)))
# Below it a board, seen when it kicks, and the arms that carry it: each a flat bar from the chair, crossed by a second one, on bolts.
m.box("shell", "#2a2622", (far - near - .02, slope + half - .02, .0010), ((near + far) / 2, (slope - half) / 2, -.0042), 0)
STEEL = "#b7bcc2"
for side in (-1, 1):
    y = side * half * .62
    m.box("lamp", STEEL, (near + .10, .016, .0045), ((near + .10) / 2 - .012, y, .0045), .001)
    m.box("lamp", toned(STEEL, .8), (near + .05, .011, .0035), ((near + .05) / 2 - .014, y - side * .030, .0050), .0008, turn=(0, 0, side * .42))
    for x in (.012, near - .014):
        m.turned("lamp", toned(STEEL, .9), [(.0085, 0), (.0080, .0028), (.0045, .0040), (0, .0042)], (x, y, .0088), sides=14)
m.rod("lamp", STEEL, (.020, -half * .8, .0060), (.020, half * .8, .0060), .0042, 10)      # and the bar that keeps them together

# Books that have just fallen: three, each closed and face up. `halfX` and `halfY` are what a car hits.
b = hazards["books"]
w, d, h = 2 * b["halfX"] * U, 2 * b["halfY"] * U, b["high"] * U
for k, (cover, ink) in enumerate((("#7d3a34", "#e8c66a"), ("#2f5873", "#efe6d2"), ("#3f7a55", "#f1e3b8"))):
    m = thing(f"book {k}")
    m.box("paper", "#efe6d0", (w - .006, d - .008, h - .006), (0, 0, .003), 0)
    for z in (0, h - .003):
        m.box("paper", cover, (w, d, .003), (0, 0, z), .001)
    m.box("paper", cover, (.004, d, h), (-w / 2 + .002, 0, 0), .001)
    m.box("paper", ink, (w * .6, d * .12, .0003), (w * .04, d * .2, h), 0)
    m.box("paper", ink, (w * .34, d * .06, .0003), (w * .04, -d * .12, h), 0)
    for z in (h * .3, h * .7):
        m.box("paper", ink, (.0003, d * .7, .003), (-w / 2 - .0002, 0, z), 0)

# The pendulum: hung from its spot, a rod and a brass bob.
m = thing("pendulum")
m.rod("lamp", "#b89a48", (0, 0, 0), (0, 0, -.42), .004, 8)
m.turned("lamp", BRASS, [(0, 0), (.05, .004), (.055, .008), (.05, .012), (0, .016)], (0, -.008, -.45), FRONT, 32)

# The speaker's big cone, facing the room, its middle at its spot.
m = thing("cone")
rr = .115
m.turned("rubber", "#101114", [(rr, .001), (rr * .95, .0034), (rr * .86, .0010)], (0, 0, 0), FRONT, 40)
m.turned("rubber", "#2a2c31", [(rr * .86, .0010), (rr * .36, .0006), (rr * .34, .0008), (rr * .20, .0040), (0, .0052)], (0, 0, 0), FRONT, 40)
m.turned("shell", "#3b3e45", [(rr * .33, .0010), (rr * .20, .0044), (0, .0056)], (0, 0, 0), FRONT, 24)

# One white key: its top is at its spot, and it reaches back from its front edge.
p = hazards["piano"]
m = thing("key")
m.box("bone", "#f6f1e4", (p["key"] * U - .0016, (p["y1"] - p["y0"]) * U - .004, .014), (0, 0, -.014), .0012)

# Popcorn, each piece burst into three or four lobes, and balls of wool.
size = lambda name: (loose[name]["halfX"] * U, loose[name]["halfY"] * U, loose[name]["top"] * U)
for k in range(2):
    x, y, h = size("Popcorn.0")
    m = thing(f"popcorn {k}")
    bm = bmesh.new()
    for i in range(3 + k):
        a = i * 6.28 / (3 + k) + k
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=h * (.42 + .06 * (i % 2)), matrix=__import__("mathutils").Matrix.Translation((x * .5 * math.cos(a), y * .5 * math.sin(a), h * (.45 + .1 * (i % 2)))))
    m.add(bm, "corn", ("#f7efd8", "#f0dd9c")[k])
for k in range(3):
    name = f"Wool.{k}"
    x, y, h = size(name)
    m = thing(f"wool {k}")
    ball = m.pebble("wool", loose[name]["c"], (2 * x, 2 * y, h), square=0, cuts=6)
    tinted(ball, lambda px, py, pz: 1 + .22 * math.sin(240 * (px + 1.7 * py + 2.3 * pz) + k) * math.sin(170 * (px - py)))
    m.rod("wool", toned(loose[name]["c"], 1.1), (x * .7, 0, h * .3), (x * 1.5, y * .6, .002), .0025, 5)

bpy.context.view_layer.update()
out = []
for m in made:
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
