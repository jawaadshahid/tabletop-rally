"""Build, light and export what the Bathroom looks like, from its layout. Run headless after build-bathroom.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/bathroom/build_bathroom_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --save       also write bathroom.blend beside this script, to look round in Blender

So far it finishes one area, the bathtub: whatever it makes is listed in `done`, and the game draws the rest as plain shapes.
Those still stand in the bake, so that light and shadow fall as they will. The models are made with art/office/making.py, and
the light, packing and export are art/office/build_office_art.py's. It writes, into src/assets/bathroom: bathroom-room.glb,
bathroom-lightmap.webp, bathroom-shade.webp, bathroom-env.webp, bathroom-things.glb (what floats: the game moves those) and
bathroom-art.json (what is finished, and which layout it was built from)."""
import hashlib
import json
import math
import os
import random
import shutil
import sys
import tempfile
import types

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "garage")]
import making                                                           # noqa: E402
from making import FINISHES, RIGHT, Maker                               # noqa: E402


def borrow(path):
    """The home office's art script builds its room as soon as it is loaded: take what it defines, and stop before that."""
    head, mark, _ = open(path).read().partition("\nbpy.ops.wm.read_factory_settings(use_empty=True)\n")
    assert mark, "build_office_art.py no longer starts its work where this script expects"
    module = types.ModuleType("build_office_art")
    module.__file__ = path
    exec(compile(head, path, "exec"), module.__dict__)
    return module


office = borrow(os.path.join(HERE, "..", "office", "build_office_art.py"))
OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "bathroom"), tempfile.mkdtemp()
data = json.load(open(os.path.join(OUT, "bathroom-track.json")))
track, shapes = data["track"], data["shapes"]
U = 1 / track["unitsPerMetre"]
office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.SHADE_SIZE = 1024 if office.QUICK else 2048
office.SKY, office.SKY_COLOUR = .74, (.84, .93, 1)                       # a bright room, white all round

FINISHES.update({
    "tiles": dict(tex="tiles", tile=.60, uv="", relief=.8),
    "hexagons": dict(tex="floor", tile=.40, uv="", relief=.7),
    "terry": dict(tex="terry", tile=.16, uv="vary", relief=1),
    "froth": dict(tex="froth", tile=.19, uv="", relief=.85),
    "bubble": dict(rough=.04, shiny=1, clear=.34),
    "sponge": dict(tex="sponge", tile=.13, uv="vary", relief=1),
    "raft": dict(tex="foam", tile=.20, uv="vary", relief=.7),
    "enamel": dict(rough=.12),
    "teak": dict(tex="planks", tile=1.24, uv="grain", relief=.9, long=2.097, boards=8),
    "frosted": dict(rough=.5),
})
theirs = making.picture


def picture(name, plain=False):
    path = os.path.join(HERE, "textures", name + ".png")
    if not os.path.exists(path):
        return theirs(name, plain)
    image = bpy.data.images.load(path, check_existing=True)
    if plain:
        image.colorspace_settings.name = "Non-Color"
    return image


making.picture = picture
WHITE, TEAK, CORAL, TEAL, SUN, LEAF = "#eceeea", "#f6d9b4", "#ee7a62", "#3f97a3", "#f6c445", "#7fb87a"
WATER, BATH, SHELF = .44, .52, .88
chance = random.Random(4)


# Everything below is in the layout's own metres: x to the right, y towards the player, z up.
def at(x, y, z=0.0):
    return x - 3.2, 2.6 - y, z


def maker(name):
    return Maker(name, None)


def slab(m, material, colour, x0, y0, x1, y1, top, thick, soft=.003, **more):
    return m.box(material, colour, (x1 - x0, y1 - y0, thick), at((x0 + x1) / 2, (y0 + y1) / 2, top - thick), soft, **more)


def loop(x0, y0, x1, y1, r, z, n=7):
    """A rectangle with round corners, anticlockwise from above in Blender's space."""
    out = []
    for cx, cy, a0 in ((x1 - r, y0 + r, 0), (x0 + r, y0 + r, 90), (x0 + r, y1 - r, 180), (x1 - r, y1 - r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append(at(cx + r * math.cos(a), cy - r * math.sin(a), z))
    return out


def lofted(m, material, colour, rings, close=False):
    bm = bmesh.new()
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    for a, b in zip(rows, rows[1:]):
        for i in range(len(a)):
            k = (i + 1) % len(a)
            bm.faces.new((a[i], a[k], b[k], b[i]))
    if close:
        bm.faces.new(rows[-1])
    return m.add(bm, material, colour, as_drawn=True)


# ------------------------------------------------------------------ the room round the bath
def walls():
    m = maker("Walls")
    m.sheet("tiles", "#b9e0d8", [at(0, .001, 0), at(3.6, .001, 0), at(3.6, .001, 1.25), at(0, .001, 1.25)])
    m.sheet("tiles", "#b9e0d8", [at(.001, 2.6, 0), at(.001, 0, 0), at(.001, 0, 1.25), at(.001, 2.6, 1.25)])
    for a, b in ((at(0, .006, 1.235), at(3.6, .006, 1.235)), (at(.006, 0, 1.235), at(.006, 2.6, 1.235))):       # a rounded course along the top
        m.rod("enamel", TEAL, a, b, .013, 10)
    # What meets both walls and the floor.
    m.sheet("hexagons", "#dfeaea", [at(0, 2.46, .001), at(2.24, 2.46, .001), at(2.24, 0, .001), at(0, 0, .001)])


def window():
    """Frosted, over the bath, where the morning comes in. A sill along it holds what a family leaves there."""
    m = maker("Window")
    x0, x1, z0, z1 = .50, 1.74, .70, 1.25
    for x in (x0, (x0 + x1) / 2, x1):
        m.box("satin", WHITE, (.045, .034, z1 - z0), at(x, .017, z0), .004)
    for z in (z0, z1 - .04):
        m.box("satin", WHITE, (x1 - x0, .03, .04), at((x0 + x1) / 2, .015, z), .004)
    m.sheet("frosted", "#f2f9ff", [at(x0, .004, z0), at(x1, .004, z0), at(x1, .004, z1), at(x0, .004, z1)])
    m.box("enamel", WHITE, (x1 - x0 + .10, .085, .022), at((x0 + x1) / 2, .042, z0 - .022), .006, steps=2)


def bottle(m, x, y, z, colour, cap, r, h, label="#ffffff"):
    m.turned("gloss", colour, [(0, 0), (r * .92, 0), (r, r * .12), (r, h * .74), (r * .82, h * .84), (r * .42, h * .90), (r * .42, h * .93), (0, h * .93)], at(x, y, z), sides=24)
    m.turned("satin", cap, [(0, h * .92), (r * .52, h * .92), (r * .52, h * 1.10), (r * .40, h * 1.13), (0, h * 1.13)], at(x, y, z), sides=18)
    m.turned("matte", label, [(r * 1.012, h * .22), (r * 1.012, h * .60)], at(x, y, z), sides=24)


def sill():
    m = maker("Sill")
    for x, colour, cap, r, h, label in ((.60, "#49a7a0", "#f4f5f1", .026, .15, "#f7f3df"), (.665, "#f08c78", "#f4f5f1", .022, .12, "#fff4ec"), (.98, "#f3c958", "#7b5a36", .025, .13, "#fffaf0"),
                                         (1.29, "#8fb7dc", "#28536f", .029, .11, "#f4f8fb")):
        bottle(m, x, .045, .70, colour, cap, r, h, label)
    # A pot with a small leafy plant.
    m.turned("matte", "#d9825f", [(0, 0), (.022, 0), (.032, .046), (.036, .046), (.036, .058), (.029, .058), (.029, .050)], at(1.55, .046, .70))
    m.turned("matte", "#4a3426", [(0, .050), (.029, .050)], at(1.55, .046, .70))
    x, y, z = at(1.55, .046, .752)
    for i in range(22):
        a, lean = i * 2.4, .25 + .55 * chance.random()
        making.leaf(m, ("#5d9a58", "#79b56b", "#4b8650")[i % 3], (x, y, z), a, lean, .055 + .035 * chance.random(), .020)


def bath():
    m = maker("Bath")
    # The tiled panels it is built in with, on the sides the player sees.
    slab(m, "tiles", "#8fcfd0", .03, 1.035, 2.215, 1.075, .478, .478, .002)
    slab(m, "tiles", "#8fcfd0", 2.18, .0, 2.215, 1.075, .478, .478, .002)
    # Enamel: a broad rolled rim, then down inside to a flat bottom.
    outer = dict(x0=.012, y0=.004, x1=2.226, y1=1.086)

    def ring(inset, z, r):
        return loop(outer["x0"] + inset, outer["y0"] + inset, outer["x1"] - inset, outer["y1"] - inset, r, z)
    lofted(m, "enamel", "#eff1ee", [ring(.004, .474, .026), ring(0, .482, .03), ring(.002, .494, .03), ring(.008, .500, .034), ring(.044, .501, .06), ring(.056, .499, .07), ring(.064, .492, .078), ring(.070, .478, .085),
                                    ring(.080, .40, .10), ring(.10, .25, .13), ring(.13, .17, .15), ring(.18, .135, .16), ring(.24, .125, .16)], close=True)
    m.turned("chrome", "#e4e8ea", [(0, .006), (.026, .006), (.032, 0)], at(1.16, .55, .126))


def taps():
    """A wall mixer over the end of the bath, high enough to drive under."""
    m, z = maker("Taps"), .70
    for y in (.44, .60):
        m.rod("chrome", "#e8ecee", at(0, y, z), at(.050, y, z), .026, 24)
        m.rod("chrome", "#e8ecee", at(.045, y, z), at(.095, y, z), .015, 20)
        for a in range(3):
            turn = a * math.pi / 3 + .3
            m.rod("chrome", "#e8ecee", at(.085, y - .032 * math.cos(turn), z - .032 * math.sin(turn)), at(.085, y + .032 * math.cos(turn), z + .032 * math.sin(turn)), .0052, 10)
        m.rod("gloss", "#d9483f" if y < .5 else "#3b78c9", at(.090, y, z), at(.101, y, z), .010, 16)
    m.rod("chrome", "#e8ecee", at(.058, .42, z), at(.058, .62, z), .0185, 24)
    m.hose("chrome", "#e8ecee", [at(.058, .52, z), at(.10, .52, z + .012), at(.135, .52, z + .010), at(.162, .52, z - .008), at(.170, .52, z - .034)], [.017, .017, .0165, .016, .016], 18)


# ------------------------------------------------------------------ what cars drive on
def boards(m, x0, y0, x1, y1, count):
    """Teak slats across the bath, a finger's breadth of nothing between them, on two rails."""
    gap = .004
    wide = (x1 - x0 + gap) / count
    for i in range(count):
        shade = making.toned(TEAK, .90 + .16 * chance.random())
        slab(m, "teak", shade, x0 + i * wide, y0, x0 + (i + 1) * wide - gap, y1, BATH, .022, .0035, steps=2)
    for y in (y0 + .09, y1 - .09):
        slab(m, "teak", making.toned(TEAK, .72), x0 + .004, y - .02, x1 - .004, y + .02, BATH - .0215, .012, .002)


def decks():
    m = maker("Boards")
    boards(m, 1.72, .03, 2.20, .90, 6)
    boards(m, .08, .08, .66, 1.07, 7)
    boards(m, 1.07, .10, 1.25, .92, 2)
    for y in (.115, .905):                                              # brass pins on the caddy
        for x in (1.10, 1.22):
            m.turned("alloy", "#c9a45a", [(.005, 0), (.0045, .0006), (0, .0008)], at(x, y, BATH), sides=14)


def towel(m, line, across, half, colour, stripes, stripe, flat=.010):
    """Towelling laid over a board along `line` (places in the layout). It has a rolled edge, and bands woven in by its ends."""
    points = [Vector(at(*p)) for p in line]
    lengths = [0]
    for a, b in zip(points, points[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total, n, wide = lengths[-1], max(24, round(lengths[-1] / .012)), 14
    side = Vector((across[0], -across[1], 0))

    def spot(d):
        k = max(i for i in range(len(points) - 1) if lengths[i] <= d + 1e-9)
        return points[k].lerp(points[k + 1], (d - lengths[k]) / (lengths[k + 1] - lengths[k]))
    plain, banded = bmesh.new(), bmesh.new()
    for bm, bands in ((plain, False), (banded, True)):
        grid = {}
        for i in range(n):
            t = (i + .5) / n
            if any(a <= t <= b for a, b in stripes) != bands:
                continue
            for j in range(wide):
                corners = []
                for u, v in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                    if (u, v) not in grid:
                        s = v / wide * 2 - 1
                        edge = max(0, abs(s) - .86) / .14
                        p = spot(total * u / n) + side * (half * s) + Vector((0, 0, .0012 - flat * edge ** 2.2))
                        p += side * (.004 * noise.noise(Vector((u * .12, s * 3, 1))) * edge)
                        grid[u, v] = bm.verts.new(p)
                    corners.append(grid[u, v])
                bm.faces.new(corners)
        bm.normal_update()
        if bm.faces and sum(f.normal.z for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        m.add(bm, "terry", stripe if bands else colour, as_drawn=True)
    # The board it lies on, seen only along its edge.
    for a, b in zip(points, points[1:]):
        if (b - a).length > .3:
            bm = bmesh.new()
            low = Vector((0, 0, -.018))
            tops = [a - side * (half - .012), b - side * (half - .012), b + side * (half - .012), a + side * (half - .012)]
            up, down = [bm.verts.new(p + low * .25) for p in tops], [bm.verts.new(p + low) for p in tops]
            bm.faces.new(up)
            for i in range(4):
                bm.faces.new((up[i], up[(i + 1) % 4], down[(i + 1) % 4], down[i]))
            m.add(bm, "teak", making.toned(TEAK, .8), smooth=False)


def ramps():
    m = maker("Towels")
    towel(m, [(2.97, .21, SHELF), (2.12, .21, BATH)], (0, 1), .18, CORAL, ((.08, .11), (.13, .19), (.21, .24), (.78, .81), (.83, .89)), "#fbe9dc")
    towel(m, [(.40, 1.06, BATH), (.40, 2.35, .003)], (1, 0), .17, TEAL, tuple((k / 13 + .028, k / 13 + .046) for k in range(13)), "#8ccbd0")


def flannels():
    """The steps of folded flannels on either side of the bath mat."""
    m = maker("Flannels")
    for s in shapes:
        if s["n"] != "Folded flannels":
            continue
        x, y = s["x"] * U + 3.2, s["y"] * U + 2.6
        w, d, h = 2 * s["halfX"] * U, 2 * s["halfY"] * U, s["z1"] * U
        n = max(3, round(h / .023))
        for i in range(n):
            tint = (WHITE, "#f0a08d", "#a9d6d3", "#f7e2a4")[(i + round(y * 7)) % 4]
            m.box("terry", tint, (w - .002 * chance.random(), d - .004 * chance.random(), h / n * .97), at(x + .001 * chance.uniform(-1, 1), y + .002 * chance.uniform(-1, 1), i * h / n), h / n * .42, steps=3)


# ------------------------------------------------------------------ bath foam
def foam():
    """Heaps of it along the walls and in the corners, thinner towards the middle. It stops short of everything a car drives on."""
    dry = [(1.72, .03, 2.20, .90), (.08, .08, .66, 1.07), (1.07, .10, 1.25, .92)] + [(f["x"] * U + 3.2 - f["halfX"] * U, f["y"] * U + 2.6 - f["halfY"] * U, f["x"] * U + 3.2 + f["halfX"] * U, f["y"] * U + 2.6 + f["halfY"] * U) for f in data["hazards"]["floats"]]
    clear = lambda x, y: min(math.hypot(max(x0 - x, 0, x - x1), max(y0 - y, 0, y - y1)) for x0, y0, x1, y1 in dry)
    holder = bpy.data.metaballs.new("Foam")
    holder.resolution, holder.threshold = (.012 if office.QUICK else .0075), .12
    placed = 0
    for _ in range(16000):
        x, y = chance.uniform(.10, 2.12), chance.uniform(.075, 1.005)
        wall = min(y - .07, 1.01 - y, 9)
        if math.hypot(x - 1.585, y - .952) < .085:                       # the duck's own water
            continue
        room, heap = clear(x, y), .5 + .5 * noise.noise(Vector((x * 5.5, y * 5.5, 3)))
        if room < .012 or heap < .34 + wall * 3.2:
            continue
        r = min(room * .92, chance.uniform(.007, .021)) * (.6 + .7 * heap)
        ball = holder.elements.new()
        ball.co, ball.radius = at(x, y, WATER + (r * .35 + (.040 * heap * chance.random() if y < .17 else .012 * chance.random()))), r * 1.55
        placed += 1
        if placed > 900:
            break
    ghost = bpy.data.objects.new("Foam", holder)
    bpy.context.scene.collection.objects.link(ghost)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(ghost.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ghost)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < WATER - .006], context="VERTS")
    bm.normal_update()
    for v in bm.verts:                                                   # small bubbles, so that its outline is never smooth
        v.co += v.normal * .0014 * noise.noise(v.co * 130)
    # Bubbles big enough to see one by one sit on the heaps, thickest where they are highest.
    tops = [f for f in bm.faces if f.normal.z > .35]
    glass = maker("Bubbles")
    for _ in range(110 if office.QUICK else 330):
        f = chance.choice(tops)
        c, radius = f.calc_center_median(), .0028 + .0075 * chance.random() ** 2.2
        n = f.normal
        rings = [(radius * math.sin(a), radius * (.25 - math.cos(a))) for a in (math.pi / 2 + .02, 2.05, 2.55, 2.95)]
        glass.turned("bubble", chance.choice(("#ffffff", "#f3e4ff", "#dff6ff", "#fff0f6")), [*rings, (0, radius * 1.25)], c, n.to_track_quat("Z", "Y").to_euler(), sides=11)
    print("Foam:", placed, "heaps,", len(bm.faces), "faces")
    maker("Foam").add(bm, "froth", "#fdfeff", as_drawn=True)


# ------------------------------------------------------------------ what floats, each round its own middle
def floats():
    """Foam rafts a child plays on, and the big sponges. The game places them, so they are not in the bake."""
    out = []
    for i, f in enumerate(data["hazards"]["floats"]):
        m = Maker(f"Float {i}", None)
        w, d = 2 * f["halfX"] * U, 2 * f["halfY"] * U
        if f["quick"]:
            m.box("sponge", ("#ff9d7e", "#a9e07a", "#ff9d7e", "#a9e07a")[i % 4], (w, d, .036), (0, 0, -.036), .008, steps=3, corner=.016)
        else:
            body, light = ("#ffdc5e", "#ffffff") if i == 0 else ("#74d0ee", "#ffffff")
            m.box("raft", body, (w, d, .022), (0, 0, -.022), .005, steps=3, corner=.035)
            # Waves pressed into it, painted. They lie flush: nothing here for a wheel to climb.
            for k in range(3):
                y0 = (k - 1) * d * .29
                line = [(w * (-.40 + .80 * t / 24), y0 + .016 * math.sin(t / 24 * math.pi * 5)) for t in range(25)]
                bm = bmesh.new()
                rows = [[bm.verts.new((x, y + e, .0006)) for x, y in line] for e in (-.008, .008)]
                for a in range(24):
                    bm.faces.new((rows[0][a], rows[0][a + 1], rows[1][a + 1], rows[1][a]))
                m.add(bm, "raft", light, as_drawn=True)
        out.append(m)
    m = Maker("Duck", None)                                               # its middle is where the water comes up to
    m.pebble("satin", "#ffd23f", (.074, .054, .044), (0, 0, -.012), .25)
    m.pebble("satin", "#ffd23f", (.036, .030, .020), (-.034, 0, .008), .1, turn=(0, .5, 0))
    m.pebble("satin", "#ffd23f", (.042, .040, .042), (.018, 0, .022), .05)
    m.pebble("satin", "#f5822b", (.020, .020, .007), (.041, 0, .036), .3)
    for s in (-1, 1):
        m.pebble("gloss", "#1d1f24", (.006, .006, .007), (.032, s * .013, .046), .1, cuts=3)
        m.pebble("satin", "#fbc62b", (.040, .012, .020), (-.008, s * .024, .008), .2, turn=(0, .2, 0))
    out.append(m)
    return out


def export_things(makers):
    names = []
    for m in makers:
        bpy.ops.object.select_all(action="DESELECT")
        for o in m.made:
            office.kit.box_project(o)
            if "tex" not in FINISHES[o.data.materials[0].name] and o.data.uv_layers.get("UVMap") is None:
                o.data.uv_layers.new(name="UVMap")
            o.select_set(True)
        bpy.context.view_layer.objects.active = m.made[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.name = o.data.name = m.name
        names.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in names:
        o.select_set(True)
    path = os.path.join(OUT, "bathroom-things.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=82, export_lights=False, export_cameras=False)
    print(f"Things that float: {os.path.getsize(path) / 1e6:.2f} MB")
    for o in names:
        bpy.data.objects.remove(o)


# ------------------------------------------------------------------ build
done = ["Bath deck", "Bath tray", "Bath end", "Bath side", "Bath mat", "Towel", "Folded flannels"]


def rest():
    """What is not finished yet, as plain shapes: it takes no part in the pictures, but it stands in the light."""
    out = []
    for s in shapes:
        if s["n"] in done or s["n"].startswith("Wall") or s["n"] in ("Floor", "Puddle", "Shower tray"):
            continue
        m = Maker(s["n"], None, s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        if s["k"] == "box":
            m.box("matte", s["c"], (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U), soft=0)
        elif s["k"] == "can":
            m.turned("matte", s["c"], [(0, 0), (s["halfX"] * U, 0), (s["halfX"] * U, (s["z1"] - s["z0"]) * U), (0, (s["z1"] - s["z0"]) * U)], sides=12)
        elif s["n"] not in ("Basin",):
            m = Maker(s["n"], None)
            m.sheet("matte", s["c"], [(p[0] * U, -p[1] * U, p[2] * U) for p in s["p"]])
        for o in m.made:
            o["rest"] = True
        out += m.made
    ground = Maker("Ground", None)
    ground.sheet("matte", "#c4d2d3", [at(0, 5.2, -.002), at(6.4, 5.2, -.002), at(6.4, 0, -.002), at(0, 0, -.002)])
    for o in ground.made:
        o["rest"] = True
    return out + ground.made


def layout_mark():
    """Which layout the art was built from: test/bathroom.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "hazards")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
export_things(floats())
for make in (walls, window, sill, bath, taps, decks, ramps, flannels, foam):
    make()
mine = list(bpy.context.scene.objects)
others = rest()
if "--save" in office.ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "bathroom.blend"), compress=True)
keep = bpy.data.collections.new("Rest")
for o in others:                                                         # out of the way while the finished part is joined
    bpy.context.scene.collection.objects.unlink(o)
room, _ = office.join()
bpy.context.scene.collection.children.link(keep)
for o in others:
    keep.objects.link(o)
office.pack_light(room)
light, shadows = office.bake(room)
office.save_shade(shadows)
office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), np.maximum(light, .06))
# The room all round, for reflections, seen from over the bath.
office.data = {**office.data, "hazards": {"cradle": {"x": (1.16 - 3.2) / U - .35 / U, "y": (.55 - 2.6) / U, "z": .62 / U}}}
if not office.QUICK or not os.path.exists(os.path.join(OUT, "bathroom-env.webp")):
    office.render_env()
office.export(room)
for name in ("room.glb", "lightmap.webp", "shade.webp", "env.webp"):
    if os.path.exists(os.path.join(DRAFT, "office-" + name)):
        shutil.copy(os.path.join(DRAFT, "office-" + name), os.path.join(OUT, "bathroom-" + name))
json.dump({"layout": layout_mark(), "done": done}, open(os.path.join(OUT, "bathroom-art.json"), "w"), separators=(",", ":"))
print("Done:", ", ".join(sorted(os.listdir(OUT))))
