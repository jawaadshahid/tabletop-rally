"""Build, light and export what the Bathroom looks like, from its layout. Run headless after build-bathroom.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/bathroom/build_bathroom_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --save       also write bathroom.blend beside this script, to look round in Blender

Every solid thing fills the box the layout gives it, so that cars hit what they see. The models are made with
art/office/making.py, and the light, packing and export are art/office/build_office_art.py's. It writes, into
src/assets/bathroom: bathroom-room.glb, bathroom-lightmap.webp, bathroom-shade.webp, bathroom-env.webp, bathroom-things.glb
(whatever the game moves) and bathroom-art.json (which layout it was built from)."""
import hashlib
import json
import math
import os
import random
import shutil
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "garage")]
import making                                                           # noqa: E402
from making import FINISHES, RIGHT, Maker                               # noqa: E402
import build_office_art as office                                       # noqa: E402  its tools; it builds nothing when borrowed

OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "bathroom"), tempfile.mkdtemp()
data = json.load(open(os.path.join(OUT, "bathroom-track.json")))
track, shapes = data["track"], data["shapes"]
U = 1 / track["unitsPerMetre"]
office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.SKY, office.SKY_COLOUR = .74, (.84, .93, 1)                       # a bright room, white all round

FINISHES.update({
    "tiles": dict(tex="tiles", tile=.60, uv="", relief=.8),
    "hexagons": dict(tex="floor", tile=1.20, uv="", relief=.7),
    "terry": dict(tex="terry", tile=.16, uv="vary", relief=1),
    "froth": dict(tex="froth", tile=.19, uv="", relief=.85),
    "bubble": dict(rough=.04, shiny=1, clear=.34),
    "sponge": dict(tex="sponge", tile=.13, uv="vary", relief=1),
    "raft": dict(tex="foam", tile=.20, uv="vary", relief=.7),
    "enamel": dict(rough=.12),
    "terrazzo": dict(tex="terrazzo", tile=.40, uv="", relief=.3),
    "quilt": dict(tex="quilt", tile=.12, uv="vary", relief=.8),
    "plaster": dict(tex="roller", tile=.35, uv="", relief=.4),
    "paintwork": dict(tex="painted", tile=.6, uv="grain", relief=.5, long=1.4, shine=.7),
    "mirror": dict(rough=.03, metal=1),
    "fern": dict(rough=.5),
    "laminate": dict(rough=.24),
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


def maker(name, group=None):
    return Maker(name, group)


def own(s):
    """A maker in the space of one of the layout's boxes, from the middle of its foot, and the box's width, depth and height."""
    return Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s["heading"]), 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U


def named(name):
    return [s for s in shapes if s["n"] == name]


def outlined(points):
    """Places in the layout as an outline that runs anticlockwise in Blender's space."""
    out = [at(*p)[:2] for p in points]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(out, [*out[1:], out[0]]))
    return out if area > 0 else out[::-1]


def rounded(points, r, n=4):
    out = []
    for i, p in enumerate(points):
        a, p, b = Vector(points[i - 1]), Vector(p), Vector(points[(i + 1) % len(points)])
        reach = min(r, (a - p).length * .48, (b - p).length * .48)
        a, b = p + (a - p).normalized() * reach, p + (b - p).normalized() * reach
        out += [tuple(a * (1 - t) ** 2 + p * 2 * t * (1 - t) + b * t * t) for t in (k / n for k in range(n + 1))]
    return out


def holed(m, material, colour, outline, hole, top, thick, soft=.004):
    """A slab with this outline and a hole in it (both anticlockwise)."""
    bm = bmesh.new()
    rims = [[bm.verts.new((x, y, top)) for x, y in line] for line in (outline, hole)]
    edges = [bm.edges.new((line[i], line[(i + 1) % len(line)])) for line in rims for i in range(len(line))]
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges, normal=(0, 0, 1))
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
    for line, way in zip(rims, (1, -1)):
        low = [bm.verts.new(v.co - Vector((0, 0, thick))) for v in line]
        for i in range(len(line)):
            k = (i + 1) % len(line)
            f = (low[i], low[k], line[k], line[i])
            bm.faces.new(f if way > 0 else f[::-1])
    bmesh.ops.bevel(bm, geom=edges[:len(outline)], offset=soft, segments=2, profile=.5, affect="EDGES")
    bm.normal_update()
    return m.add(bm, material, colour, as_drawn=True)


def lies(m, material, colour, points, z, group_z=None):
    """Something flat and thin, from places in the layout: it takes its light from what is under it."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((*p, z)) for p in outlined(points)])
    bm.normal_update()
    m.add(bm, material, colour, smooth=False, as_drawn=True)["lies"] = True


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


# ------------------------------------------------------------------ the room itself
WIDE, DEEP, TILED, HIGH = 8.0, 6.9, 1.25, 2.3                                   # it goes on past the track, to the right and in front


def walls():
    m = maker("Walls")
    m.sheet("tiles", "#b9e0d8", [at(0, .001, 0), at(WIDE, .001, 0), at(WIDE, .001, TILED), at(0, .001, TILED)])
    m.sheet("tiles", "#b9e0d8", [at(.001, DEEP, 0), at(.001, 0, 0), at(.001, 0, TILED), at(.001, DEEP, TILED)])
    m.sheet("plaster", "#f8ead6", [at(0, .001, TILED), at(WIDE, .001, TILED), at(WIDE, .001, HIGH), at(0, .001, HIGH)])
    m.sheet("plaster", "#f8ead6", [at(.001, DEEP, TILED), at(.001, 0, TILED), at(.001, 0, HIGH), at(.001, DEEP, HIGH)])
    # One course in coral, between the same joints, and a rounded one along the top.
    low, high = 1.05, 1.125
    m.sheet("tiles", "#f5a48c", [at(0, .002, low), at(WIDE, .002, low), at(WIDE, .002, high), at(0, .002, high)])
    m.sheet("tiles", "#f5a48c", [at(.002, DEEP, low), at(.002, 0, low), at(.002, 0, high), at(.002, DEEP, high)])
    for a, b in ((at(0, .006, TILED), at(WIDE, .006, TILED)), (at(.006, 0, TILED), at(.006, DEEP, TILED))):
        m.rod("enamel", TEAL, a, b, .013, 10)


def ground():
    m = maker("Floor")
    m.sheet("hexagons", "#e3e4e4", [at(0, DEEP), at(WIDE, DEEP), at(WIDE, 0), at(0, 0)])


def window():
    """Frosted, over the bath, where the morning comes in. A sill along it holds what a family leaves there."""
    m = maker("Window")
    x0, x1, z0, z1 = .50, 1.74, .70, 1.80
    for x in (x0, (x0 + x1) / 2, x1):
        m.box("satin", WHITE, (.045, .034, z1 - z0), at(x, .017, z0), .004)
    for z in (z0, 1.27, z1 - .04):
        m.box("satin", WHITE, (x1 - x0, .03, .04), at((x0 + x1) / 2, .015, z), .004)
    m.sheet("frosted", "#f2f9ff", [at(x0, .004, z0), at(x1, .004, z0), at(x1, .004, z1), at(x0, .004, z1)])
    m.box("enamel", WHITE, (x1 - x0 + .10, .085, .022), at((x0 + x1) / 2, .042, z0 - .022), .006, steps=2)


def bottle(m, spot, colour, cap, r, h, label="#ffffff", sides=24):
    m.turned("gloss", colour, [(0, 0), (r * .92, 0), (r, r * .12), (r, h * .74), (r * .82, h * .84), (r * .42, h * .90), (r * .42, h * .93), (0, h * .93)], spot, sides=sides)
    m.turned("satin", cap, [(0, h * .92), (r * .52, h * .92), (r * .52, h * 1.10), (r * .40, h * 1.13), (0, h * 1.13)], spot, sides=min(sides, 18))
    m.turned("matte", label, [(r * 1.012, h * .22), (r * 1.012, h * .60)], spot, sides=sides)


def sill():
    m = maker("Sill")
    for x, colour, cap, r, h, label in ((.60, "#49a7a0", "#f4f5f1", .026, .15, "#f7f3df"), (.665, "#f08c78", "#f4f5f1", .022, .12, "#fff4ec"), (.98, "#f3c958", "#7b5a36", .025, .13, "#fffaf0"),
                                         (1.29, "#8fb7dc", "#28536f", .029, .11, "#f4f8fb")):
        bottle(m, at(x, .045, .70), colour, cap, r, h, label)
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
    boards(m, 1.83, .03, 2.20, .90, 5)
    boards(m, .08, .08, .63, 1.07, 7)
    for y in (.06, .87):                                                # brass pins at its corners
        for x in (1.865, 2.165):
            m.turned("alloy", "#c9a45a", [(.005, 0), (.0045, .0006), (0, .0008)], at(x, y, BATH), sides=14)


def towel(m, line, across, half, colour, stripes, stripe, flat=.010, material="terry"):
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
        m.add(bm, material, stripe if bands else colour, as_drawn=True)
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
            m.box("terry", tint, (w - .002 * chance.random(), d - .004 * chance.random(), h / n * .97), at(x + .001 * chance.uniform(-1, 1), y + .002 * chance.uniform(-1, 1), i * h / n), h / n * .42, steps=2)


# ------------------------------------------------------------------ bath foam
def foam():
    """Heaps of it along the walls and in the corners, thinner towards the middle. It stops short of everything a car drives on."""
    dry = [(1.83, .03, 2.20, .90), (.08, .08, .63, 1.07)] + [(f["x"] * U + 3.2 - f["radius"] * U, f["y"] * U + 2.6 - .22, f["x"] * U + 3.2 + f["radius"] * U, f["y"] * U + 2.6 + .22) for f in data["hazards"]["pads"]]
    clear = lambda x, y: min(math.hypot(max(x0 - x, 0, x - x1), max(y0 - y, 0, y - y1)) for x0, y0, x1, y1 in dry)
    holder = bpy.data.metaballs.new("Foam")
    holder.resolution, holder.threshold = (.012 if office.QUICK else .009), .12
    placed = 0
    for _ in range(16000):
        x, y = chance.uniform(.10, 2.12), chance.uniform(.075, 1.005)
        wall = min(y - .07, 1.01 - y, 9)
        if math.hypot(x - 1.25, y - .80) < .085:                       # the duck's own water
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
    for _ in range(110 if office.QUICK else 240):
        f = chance.choice(tops)
        c, radius = f.calc_center_median(), .0028 + .0075 * chance.random() ** 2.2
        n = f.normal
        rings = [(radius * math.sin(a), radius * (.25 - math.cos(a))) for a in (math.pi / 2 + .02, 2.05, 2.55, 2.95)]
        glass.turned("bubble", chance.choice(("#ffffff", "#f3e4ff", "#dff6ff", "#fff0f6")), [*rings, (0, radius * 1.25)], c, n.to_track_quat("Z", "Y").to_euler(), sides=8)
    print("Foam:", placed, "heaps,", len(bm.faces), "faces")
    maker("Foam").add(bm, "froth", "#fdfeff", as_drawn=True)


# ------------------------------------------------------------------ small things that many models share
PAINTS = ("#3f9fab", "#ee7a62", "#f6c445", "#f3f1ea", "#3b5f8a", "#7fb87a", "#b39ad8", "#f4b3bd", "#62bfe0")


def duck(m, spot, size=1.0, colour="#ffd23f", turn=0.0, cuts=7):
    with m.moved(spot, turn):
        for paint, box, place, square, way in ((colour, (.074, .054, .044), (0, 0, 0), .25, 0), (colour, (.036, .030, .020), (-.034, 0, .020), .1, .5), (colour, (.042, .040, .042), (.018, 0, .034), .05, 0),
                                               ("#f5822b", (.020, .020, .007), (.041, 0, .048), .3, 0)):
            m.pebble("satin", paint, [v * size for v in box], [v * size for v in place], square, turn=(0, way, 0), cuts=cuts)
        for s in (-1, 1):
            m.pebble("gloss", "#1d1f24", [v * size for v in (.006, .006, .007)], [v * size for v in (.032, s * .013, .058)], .1, cuts=1)
            m.pebble("satin", making.toned(colour, .95), [v * size for v in (.040, .012, .020)], [v * size for v in (-.008, s * .024, .020)], .2, turn=(0, .2, 0), cuts=min(cuts, 3))


def paper_roll(m, spot, r, h, paper="#fbfaf6", turn=(0, 0, 0), sides=16):
    m.turned("quilt", paper, [(r * .96, 0), (r, h * .03), (r, h * .97), (r * .96, h), (r * .40, h)], spot, turn, sides)
    m.turned("board", "#d8b98c", [(r * .40, h), (r * .36, h * .998), (r * .36, h * .45)], spot, turn, 14)
    m.turned("matte", "#6a5238", [(0, h * .45), (r * .36, h * .45)], spot, turn, 14)


def rolled(m, middle, r, long, colour, along=(1, 0, 0), sides=18):
    """Towelling rolled up: its ends show how it winds."""
    a = Vector(middle) - Vector(along) * long / 2
    way = Vector(along).to_track_quat("Z", "Y").to_euler()
    end = [(r * f, long - e) for f, e in ((1, .004), (.95, 0), (.80, 0), (.76, .004), (.72, 0), (.56, 0), (.52, .004), (.48, 0), (.32, 0), (.28, .004), (.24, 0), (0, 0))]
    m.turned("terry", colour, [(0, 0), (r * .95, 0), (r, .004), *end], a, way, sides)


def folded(m, x, y, z, w, d, h, colours, loose=.004):
    """A pile of folded towels: their fronts are folds, rounder than their sides."""
    n = len(colours)
    for i, colour in enumerate(colours):
        m.box("terry", colour, (w - loose * chance.random(), d - loose * chance.random(), h / n * .97), (x + loose / 2 * chance.uniform(-1, 1), y + loose / 2 * chance.uniform(-1, 1), z + i * h / n), h / n * .42, steps=2)


def wicker(m, w, d, h, colour, spot=(0, 0, 0), rows=None, corner=.05):
    """A basket woven in rows round upright canes."""
    rows = rows or max(4, round(h / .016))
    ring = [(sx * (w / 2 - min(corner, w * .45, d * .45)) + min(corner, w * .45, d * .45) * math.cos(a), sy * (d / 2 - min(corner, w * .45, d * .45)) + min(corner, w * .45, d * .45) * math.sin(a))
            for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in (math.radians(a0 + 30 * k) for k in range(4))]
    line = []
    for i, p in enumerate(ring):
        a, b = Vector(p), Vector(ring[(i + 1) % len(ring)])
        n = max(1, round((b - a).length / .028))
        line += [a.lerp(b, k / n) for k in range(n)]
    with m.moved(spot):
        for k in range(rows):
            z = (k + .5) * h / rows
            out = lambda i: .0025 * (1 if (i + k) % 2 else -1)
            m.hose("cloth", making.toned(colour, .92 + .14 * chance.random()), [(*(p * (1 - (.006 + (0 if k < rows - 1 else -.002)) / max(p.length, .02) + out(i) / max(p.length, .02))), z) for i, p in enumerate(line)], h / rows * .56, 5, closed=True)
        m.box("cloth", making.toned(colour, .55), (w - .014, d - .014, h * .55), (0, 0, 0), .002)


def carton(m, w, d, h, colour, accent, spot=(0, 0, 0)):
    with m.moved(spot):
        m.box("card", colour, (w, d, h), soft=.0012)
        m.box("card", accent, (w + .0008, d + .0008, h * .26), (0, 0, h * .30), 0)
        for k in range(max(2, round(w / .035))):                          # bubbles printed on the lid
            r = min(.013, d * .28) * chance.uniform(.45, 1)
            m.turned("matte", accent if k % 2 else "#ffffff", [(0, h + .0004), (r, h + .0004)], (chance.uniform(-.5, .5) * (w - 2.6 * r), chance.uniform(-.5, .5) * (d - 2.6 * r), 0), sides=12)


# ------------------------------------------------------------------ what lines the lanes: toiletries, some seventy kinds
# Each fills its place in the layout: w along the road, d across it, h high. They are seen from above, so what gives a thing away
# (its handle, its pump, its bristles) lies on top or flat.
PASTEL = ("#f9c6cf", "#bfe3ee", "#d9ccf2", "#cfe8c4", "#fdeab4", "#fff6ea")
CREAM, INK, SILVER, GOLD = "#fbf8ef", "#24303a", "#dfe5e8", "#d9b26a"


def some(n):
    return chance.sample(PAINTS, n)


def one(*of):
    return chance.choice(of)


def lie(m, material, colour, profile, x=0, y=0, z=0, sides=12, turn=0):
    """Something round lying down: its foot at x, the rest of it to the right."""
    with m.moved((x, y, z), turn):
        m.turned(material, colour, profile, (0, 0, 0), (0, math.pi / 2, 0), sides=sides)


def skin(m, material, cuts, n=12, close=True):
    """A soft shape along x, from its cuts: (x, half its width, half its height, the height of its middle, the colour from there on)."""
    ring = lambda c: [Vector((c[0], c[1] * math.cos(a), max(.0003, c[3] + c[2] * math.sin(a)))) for a in (2 * math.pi * q / n for q in range(n))]
    k = 0
    while k < len(cuts) - 1:
        to = k + 1
        while to < len(cuts) - 1 and cuts[to][4] == cuts[k][4]:
            to += 1
        lofted(m, material, cuts[k][4], [ring(c) for c in cuts[k:to + 1]], close=close and to == len(cuts) - 1)
        k = to


def tray(m, w, d, colour, high=.011):
    m.box("enamel", colour, (w, d, high), soft=.003)
    m.box("enamel", making.toned(colour, .86), (w - .008, d - .008, .0004), (0, 0, high), 0)
    return high + .0004


# ---- long and low
def paste_tube(m, w, d, h):
    a, b = some(2)
    fat, long, x0 = min(h, d * .74) / 2, w * .84, -w / 2
    at_ = lambda u, colour: (x0 + long * u, d * (.49 - .05 * u), .0018 + (fat - .0018) * u ** .7, .0018 + (fat - .0018) * u ** .7, colour)
    skin(m, "gloss", [at_(0, a), at_(.16, a), at_(.28, CREAM), at_(.62, CREAM), at_(.68, b), at_(.76, a), at_(1, a), (x0 + long * 1.05, d * .16, fat * .5, fat, a)])
    m.box("satin", making.toned(a, .8), (.008, d * .99, .004), (x0 + .003, 0, 0), 0)
    lie(m, "satin", one("#ffffff", b), [(0, 0), (d * .20, 0), (d * .17, w * .12), (0, w * .12)], x0 + long * 1.04, 0, fat)


def lying_bottle(m, w, d, h):
    a, b = some(2)
    r, x0 = min(h, d) * .47, -w / 2
    skin(m, "gloss", [(x0, d * .36, r * .7, r, a), (x0 + .004, d * .48, r, r, a), (x0 + w * .18, d * .49, r, r, CREAM), (x0 + w * .52, d * .49, r, r, b), (x0 + w * .56, d * .49, r, r, a), (x0 + w * .70, d * .46, r, r, a), (x0 + w * .80, d * .22, r * .5, r, a), (x0 + w * .82, d * .2, r * .45, r, a)], 14)
    lie(m, "satin", one("#ffffff", INK, b), [(0, 0), (d * .27, 0), (d * .27, w * .16), (d * .22, w * .18), (0, w * .18)], x0 + w * .82, 0, r)


def hair_brush(m, w, d, h):
    a, x = one("#2f7f8f", "#c94f63", "#6d5aa8", INK, "#b5793f"), -w * .19
    m.pebble("satin", a, (w * .62, d * .99, h * .62), (x, 0, 0), .35, cuts=3)
    m.pebble("satin", "#2a2f36", (w * .52, d * .80, h * .16), (x, 0, h * .56), .3, cuts=2)
    m.pebble("satin", a, (w * .46, d * .40, h * .52), (w * .27, 0, 0), .4, cuts=2)
    for i in range(6):
        for k in range(3):
            if i in (0, 5) and k != 1:
                continue
            p = (x + (i - 2.5) * w * .080, (k - 1) * d * .24)
            m.rod("satin", "#f2e6d8", (*p, h * .66), (*p, h * .98), .0020, 3)


def razor(m, w, d, h):
    z, a = tray(m, w, d, one(*PASTEL)), one("#2f7f8f", "#ee7a62", "#3b5f8a", "#e88aa0")
    m.hose("satin", a, [(w * .44, 0, z + .005), (w * .20, .002, z + .006), (-w * .10, 0, z + .007), (-w * .27, 0, z + .011)], [.0058, .0066, .0050, .0040], 8)
    m.hose("raft", "#2a2f36", [(w * .36, .001, z + .0085), (w * .22, .002, z + .010), (w * .06, .001, z + .010)], .0040, 6)
    m.box("satin", "#2a2f36", (.017, d * .82, .008), (-w * .31, 0, z + .006), .002)
    for k in range(3):
        m.box("chrome", SILVER, (.0022, d * .74, .0008), (-w * .31 + (k - 1) * .0042, 0, z + .014), 0)


def tooth_brushes(m, w, d, h):
    z = tray(m, w, d, one("#ffffff", "#bfe3ee", "#fdeab4"))
    for s, a in zip((-1, 1), some(2)):
        y = s * d * .21
        m.hose("gloss", a, [(w * .45, y, z + .004), (w * .15, y, z + .005), (-w * .18, y, z + .004), (-w * .43, y, z + .004)], [.0050, .0058, .0032, .0045], 7)
        m.box("satin", "#ffffff", (w * .17, .0098, .009), (-w * .35, y, z + .005), .001)
        m.box("satin", a, (w * .05, .0100, .0006), (-w * .35, y, z + .014), 0)


def scissors(m, w, d, h):
    z, a = tray(m, w, d, one("#cfe8c4", "#d9ccf2", "#fff6ea")), one("#ee7a62", "#3f9fab", INK)
    for s in (-1, 1):
        m.hose("gloss", a, [(w * .25 + w * .115 * math.cos(t), s * d * .22 + d * .19 * math.sin(t), z + .004) for t in (k * math.pi / 5 for k in range(10))], .0034, 6, closed=True)
        m.cut("chrome", SILVER, [(w * .15, s * .009), (-w * .02, -s * .001), (-w * .42, -s * .007), (-w * .06, -s * .0085), (w * .16, s * .002)], .003, (0, 0, z + (.0005 if s > 0 else .003)))
    m.turned("chrome", "#aeb7bb", [(0, .006), (.0034, .006), (.0030, .0078), (0, .0078)], (-w * .01, 0, z), sides=10)


def comb(m, w, d, h):
    z, a = tray(m, w, d, one(*PASTEL)), one("#b5793f", INK, "#ee7a62", "#3f9fab")
    m.box("gloss", a, (w * .92, d * .30, .007), (0, d * .24, z), .002)
    for k in range(17):
        m.box("gloss", a, (w * .026 if 0 < k < 16 else w * .05, d * .52, .0055), ((k - 8) * w * .0535, -d * .14, z), 0)


def make_up_brushes(m, w, d, h):
    z = tray(m, w, d, one("#f9c6cf", "#fff6ea", "#d9ccf2"))
    for k, a in enumerate(some(3)):
        y, fat = (k - 1) * d * .29, (.0066, .0048, .0036)[k]
        m.rod("gloss", one(INK, a), (w * .44, y, z + .0055), (-w * .10, y, z + .0055), .0030, 6)
        m.rod("chrome", one(SILVER, GOLD), (-w * .10, y, z + .0055), (-w * .24, y, z + .0055), .0042, 8)
        m.pebble("matte", one("#6a4a3a", "#e9b7a8", "#33302e"), (w * .20, fat * 2, fat * 1.8), (-w * .33, y, z), .1, cuts=2)


def hand_mirror(m, w, d, h):
    z, a = tray(m, w, d, one("#8fb7dc", "#fbd3c4", "#cfe8c4")), one(GOLD, "#e88aa0", "#f3f1ea", "#3f9fab")
    m.hose("satin", a, [(-w * .02, 0, z + .005), (w * .20, 0, z + .005), (w * .45, 0, z + .005)], [.0046, .0056, .0070], 8)
    m.turned("satin", a, [(0, 0), (d * .47, 0), (d * .47, .006), (d * .42, .008), (d * .40, .006)], (-w * .20, 0, z), sides=20)
    m.turned("gloss", "#c4dde4", [(0, .0062), (d * .40, .0062)], (-w * .20, 0, z), sides=20)
    m.box("gloss", "#f4fbfd", (d * .5, .0050, .0003), (-w * .20, 0, z + .0066), 0, turn=(0, 0, .8))


def palette(m, w, d, h):
    m.box("satin", one(INK, "#c98a96", "#f3f1ea"), (w, d, h * .62), soft=.003)
    for k in range(5):
        for s in (-1, 1):
            m.turned("matte", one("#c9705f", "#e9b7a8", "#8f5a4a", "#d9a24e", "#b98ac0", "#6f8fb0", "#f0d9c0", "#a34f63"), [(0, .0006), (d * .17, .0006)], ((k - 2) * w * .185, s * d * .22, h * .62), sides=12)


def cotton_buds(m, w, d, h):
    a = one("#8fd6ee", "#f7a8c4", "#a9d9a2")
    m.box("card", a, (w, d, h * .62), soft=.002)
    m.box("matte", making.toned(a, .7), (w * .92, d * .90, .0004), (0, 0, h * .62), 0)
    for k in range(8):
        x, z = (k - 3.5) * w * .112, h * .62 + .0035
        m.rod("satin", a, (x, -d * .30, z), (x, d * .30, z), .0018, 3)
        for s in (-1, 1):
            m.pebble("matte", "#ffffff", (.0085, d * .20, .0085), (x, s * d * .36, z - .004), .1, cuts=1)


def clippers(m, w, d, h):
    a, z = one(INK, "#3b5f8a", "#8c2f3f"), h * .42
    skin(m, "satin", [(-w * .32, d * .46, z, z, a), (-w * .10, d * .46, z, z, a), (w * .10, d * .38, z * .95, z, a), (w * .38, d * .42, z * .9, z, a), (w * .46, d * .30, z * .7, z, a)])
    m.box("chrome", SILVER, (w * .14, d * .92, h * .5), (-w * .37, 0, h * .12), .002)
    for k in range(7):
        m.box("steel", "#aeb7bb", (w * .06, d * .06, h * .25), (-w * .47, (k - 3) * d * .13, h * .2), 0)
    m.box("satin", "#ff8b5e", (w * .13, d * .22, .004), (w * .02, 0, z * 1.93), .001)
    m.hose("raft", "#2a2f36", [(w * .44, 0, z), (w * .48, 0, z)], .005, 6)


def foam_can(m, w, d, h):
    a, b = some(2)
    r, x = min(h, d) * .49, -w / 2
    lie(m, "gloss", a, [(0, 0), (r * .92, 0), (r, .004), (r, w * .30)], x, 0, r, 14)
    lie(m, "gloss", CREAM, [(r * 1.004, 0), (r * 1.004, w * .24)], x + w * .30, 0, r, 14)
    lie(m, "gloss", b, [(r, 0), (r, w * .18), (r * .8, w * .22), (r * .8, w * .225)], x + w * .54, 0, r, 14)
    lie(m, "satin", one("#ffffff", INK), [(r * .86, 0), (r * .86, w * .17), (r * .70, w * .23), (0, w * .235)], x + w * .765, 0, r, 14)


def rollers(m, w, d, h):
    n, a = 3, one("#f29bb2", "#8fd6b5", "#b39ad8", "#f6c445")
    r = min(h, w / n) * .46
    for k in range(n):
        x, prof = (k - 1) * w / n, [(r * .62, d * .03)]
        for q in range(4):
            prof += [(r * .84, d * (.06 + q * .23)), (r, d * (.12 + q * .23)), (r * .84, d * (.22 + q * .23))]
        m.turned("satin", a, [*prof, (r * .62, d * .97)], (x, d / 2, r), (math.pi / 2, 0, 0), sides=12)
        m.turned("matte", making.toned(a, .4), [(0, d * .95), (r * .62, d * .95)], (x, d / 2, r), (math.pi / 2, 0, 0), sides=12)


def cotton_pads(m, w, d, h):
    r, n, prof = min(h, d) * .49, 9, [(0, 0)]
    for k in range(n):
        prof += [(r * .9, w * .80 * k / n), (r, w * .80 * (k + .35) / n), (r * .9, w * .80 * (k + .9) / n)]
    lie(m, "terry", "#fbfbf8", [*prof, (0, w * .80)], -w / 2, 0, r, 12)
    a = one("#8fd6ee", "#f29bb2", "#a9d9a2")
    lie(m, "gloss", a, [(r * 1.01, 0), (r * 1.01, w * .20), (r * .3, w * .29), (r * .42, w * .33), (0, w * .33)], w * .17, 0, r, 12)


def loofah(m, w, d, h):
    r = min(h, d) * .47
    skin(m, "sponge", [(-w * .50, d * .40, r * .85, r, "#e3c78c"), (-w * .46, d * .48, r, r, "#e3c78c"), (-w * .15, d * .43, r * .92, r, "#e3c78c"), (w * .15, d * .47, r, r, "#e3c78c"), (w * .44, d * .48, r, r, "#e3c78c"), (w * .48, d * .40, r * .85, r, "#e3c78c")], 10)


def toy_boat(m, w, d, h):
    m.box("gloss", "#8fd6ee", (w, d, .006), soft=.002)
    boat(m, (0, 0, .005), min(w / .128, d / .050), 0 if chance.random() < .5 else math.pi)


def whale(m, w, d, h):
    a, r = one("#4f8fc0", "#5fb0a8", "#8b86c9"), h * .44
    skin(m, "satin", [(-w * .46, d * .12, r * .3, r, a), (-w * .43, d * .36, r * .75, r, a), (-w * .28, d * .48, r, r, a), (-w * .02, d * .47, r, r, a), (w * .20, d * .28, r * .6, r, a), (w * .36, d * .10, r * .3, r * 1.1, a)])
    for s in (-1, 1):
        m.cut("satin", a, [(w * .30, 0), (w * .47, s * d * .46), (w * .40, s * d * .10)], .007, (0, 0, r * 1.1), soft=.001)
        m.cut("satin", making.toned(a, .85), [(-w * .16, s * d * .38), (-w * .02, s * d * .50), (w * .02, s * d * .40)], .006, (0, 0, r * .8), soft=.001)
        m.pebble("gloss", INK, (.006, .006, .006), (-w * .33, s * d * .30, r * 1.62), .1, cuts=1)
    m.turned("matte", INK, [(0, .0006), (.0040, .0006)], (-w * .20, 0, r * 2), sides=8)


def soap_dish(m, w, d, h):
    a = one("#3f9fab", "#ffffff", "#f4b3bd", "#3b5f8a")
    m.box("enamel", a, (w, d, h * .30), soft=.004)
    for k in range(-3, 4):
        m.box("enamel", making.toned(a, .8), (w * .035, d * .8, .002), (k * w * .12, 0, h * .30), 0)
    m.pebble("satin", one(*PASTEL), (w * .74, d * .80, h * .62), (0, 0, h * .34), .75, cuts=3)
    for _ in range(4):
        m.pebble("gloss", "#ffffff", [.007 * chance.uniform(.6, 1.2)] * 3, (chance.uniform(-.3, .3) * w, chance.uniform(-.3, .3) * d, h * .90), .1, cuts=1)


def scourer(m, w, d, h):
    a = one("#ffe07a", "#8fd6ee", "#f7a8c4", "#ff9d7e")
    m.box("sponge", a, (w * .96, d, h * .72), soft=.005)
    m.box("terry", one("#4f9f6a", "#3b6fa0"), (w * .96, d, h * .24), (0, 0, h * .72), .002)


def plasters(m, w, d, h):
    a = one("#ffffff", "#8fd6ee", "#f6c445")
    m.box("gloss", a, (w, d, h * .66), soft=.003)
    m.box("gloss", "#d9483f", (w * .10, d * .52, .0008), (-w * .34, 0, h * .66), 0)
    m.box("gloss", "#d9483f", (w * .30, d * .17, .0009), (-w * .34, 0, h * .66), 0)
    for k, turn in ((0, .35), (1, -.3)):
        with m.moved((w * (.06 + .24 * k), 0, h * .66 + k * .0014), turn):
            m.box("raft", "#e8b48c", (w * .34, d * .30, .0022), soft=.0008)
            m.box("matte", "#f7dcc4", (w * .10, d * .30, .0006), (0, 0, .0021), 0)


def wash_bag(m, w, d, h):
    a, b = some(2)
    m.pebble("cloth", a, (w, d, h * .96), (0, 0, 0), .86, cuts=4)
    for k in (-1, 1):
        m.box("cloth", b, (w * .07, d * .80, h * .02), (k * w * .24, 0, h * .945), 0)
    m.box("chrome", SILVER, (w * .84, .0045, .0018), (0, 0, h * .955), 0)
    m.box("chrome", GOLD, (.013, .0065, .0030), (w * .30, .003, h * .965), .001, turn=(0, 0, .5))


def tissues(m, w, d, h):
    a, b = some(2)
    m.box("card", a, (w, d, h * .68), soft=.0015)
    for k in range(-2, 3):
        m.box("card", b, (w * .05, d + .0006, h * .30), (k * w * .2, 0, h * .18), 0)
    m.box("matte", INK, (w * .46, d * .30, .0004), (0, 0, h * .68), 0)
    bm = bmesh.new()                                                      # a tissue pulled half out: a soft crumpled peak
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    for v in bm.verts:
        c = v.co.normalized()
        fold = 1 + .34 * noise.noise(c * 2.6 + Vector((w * 90, d * 70, h * 50)))
        v.co = Vector((c.x * w * .23 * fold, c.y * d * .24 * fold, h * .68 + max(0, c.z) ** .8 * h * .32 * fold))
    m.add(bm, "cloth", "#ffffff")


def cloths(m, w, d, h):
    folded(m, 0, 0, 0, w, d, h, some(max(2, round(h / .024))), .002)


def roll_up(m, w, d, h):
    r = min(d, h) / 2
    for k in range(max(1, round(h / (2 * r) - .2))):
        rolled(m, (0, 0, r + k * (h - 2 * r)), r, w * .98, one(*PAINTS), sides=10)


def nailbrush(m, w, d, h):
    m.box("terry", "#f6efdc", (w * .93, d * .86, h * .5), soft=.002)
    m.box("teak", TEAK, (w, d, h * .34), (0, 0, h * .48), .006)
    m.box("teak", making.toned(TEAK, .9), (w * .62, d * .42, h * .18), (0, 0, h * .81), .004)


# ---- long and high
def pumps(m, w, d, h):
    n = max(1, round(w / .062))
    for k, a in enumerate(some(n)):
        x, r, turn = (k + .5) * w / n - w / 2, min(w / n, d) * .48, chance.uniform(-.7, .7)
        m.turned("gloss", a, [(0, 0), (r * .95, 0), (r, r * .15), (r, h * .56), (r * .5, h * .68), (0, h * .68)], (x, 0, 0), sides=14)
        m.turned("matte", CREAM, [(r * 1.012, h * .14), (r * 1.012, h * .46)], (x, 0, 0), sides=14)
        m.turned("satin", "#ffffff", [(0, h * .68), (r * .46, h * .68), (r * .46, h * .78), (r * .18, h * .80), (r * .18, h * .92), (0, h * .92)], (x, 0, 0), sides=10)
        with m.moved((x, 0, h * .90), turn):
            m.box("satin", "#ffffff", (r * 1.35, r * .50, h * .09), (r * .34, 0, 0), .0015)


def spray_bottle(m, w, d, h):
    a, b = some(2)
    m.box("gloss", a, (w * .62, d * .94, h * .56), (w * .12, 0, 0), .008, steps=2)
    m.box("matte", CREAM, (w * .40, d * .955, h * .30), (w * .12, 0, h * .12), 0)
    m.turned("satin", "#ffffff", [(0, h * .54), (d * .28, h * .56), (d * .22, h * .70), (0, h * .70)], (w * .10, 0, 0), sides=12)
    m.box("satin", b, (w * .60, d * .36, h * .22), (-w * .06, 0, h * .72), .004)
    m.box("satin", "#ffffff", (w * .08, d * .26, h * .15), (-w * .40, 0, h * .75), .002)
    m.hose("satin", b, [(-w * .16, 0, h * .74), (-w * .28, 0, h * .56), (-w * .27, 0, h * .36)], [.005, .0045, .003], 6)


def bottles(m, w, d, h):
    n = max(1, round(w / d))
    each = w / n
    for k in range(n):
        a, b = some(2)
        bottle(m, ((k + .5) * each - w / 2, 0, 0), a, "#ffffff" if a != "#f3f1ea" else b, min(each, d) * .48, h * chance.uniform(.70, .88), b if k % 2 else CREAM, 11)


def aerosols(m, w, d, h):
    n = max(1, round(w / d))
    for k, a in enumerate(some(n)):
        r, x, b = min(w / n, d) * .47, (k + .5) * w / n - w / 2, one("#ffffff", INK, GOLD)
        tall = h * (1, .84, .93)[k % 3]
        m.turned("alloy", a, [(0, 0), (r, 0), (r, tall * .70), (r * .84, tall * .77), (0, tall * .77)], (x, 0, 0), sides=14)
        m.turned("gloss", b, [(r * 1.01, tall * .30), (r * 1.01, tall * .38)], (x, 0, 0), sides=14)
        m.turned("satin", "#ffffff", [(0, tall * .77), (r * .44, tall * .77), (r * .40, tall * .98), (0, tall)], (x, 0, 0), sides=10)
        m.box("matte", "#d9483f", (r * .3, r * .16, .0008), (x + r * .16, 0, tall), 0)


def cotton_jars(m, w, d, h):
    n = max(1, round(w / d))
    for k in range(n):
        r, x, what = min(w / n, d) * .48, (k + .5) * w / n - w / 2, (k + chance.randrange(3)) % 3
        m.turned("gloss", "#d3e8ec", [(0, 0), (r * .94, 0), (r, r * .15), (r, h * .74), (r * .94, h * .78), (r * .86, h * .76), (r * .86, h * .66)], (x, 0, 0), sides=14)
        if what == 0:                                                     # cotton wool balls
            for q in range(5):
                t = q * 2 * math.pi / 4
                m.pebble("terry", one("#ffffff", "#ffffff", "#f9c6cf"), [r * .92] * 3, (x + (r * .40 * math.cos(t) if q < 4 else 0), r * .40 * math.sin(t) if q < 4 else 0, h * (.58 if q < 4 else .70)), .05, cuts=2)
        else:                                                             # bath salts, or bath pearls
            m.turned("sponge", one("#f29bb2", "#8fd6ee", "#c6b0ea"), [(r * .86, h * .66), (r * .4, h * .74), (0, h * .75)], (x, 0, 0), sides=14)
            if what == 1:
                m.turned("board", "#d9a874", [(0, h * .72), (r * .80, h * .72), (r * .86, h * .98), (0, h)], (x, 0, 0), sides=12)


def mug_and_soap(m, w, d, h):
    z, a = tray(m, w, d, one("#ffffff", "#fbd3c4", "#bfe3ee")), one("#3f9fab", "#ee7a62", "#3b5f8a", "#f6c445")
    mug(m, d * .42, h - z, a, (-w * .27, 0, z))
    m.pebble("satin", one(*PASTEL), (w * .44, d * .72, h * .30), (w * .21, 0, z), .75, cuts=3)


def mug(m, r, h, a, spot):
    with m.moved(spot):
        m.turned("enamel", a, [(0, 0), (r * .9, 0), (r, h * .06), (r, h * .60), (r * .90, h * .60), (r * .88, h * .50)], sides=16)
        m.turned("matte", making.toned(a, .4), [(0, h * .50), (r * .88, h * .50)], sides=14)
        for k, b in enumerate(some(3)):                                   # three brushes lean out of it, heads up
            t = k * 2.1 + chance.uniform(0, .8)
            foot, top = Vector((-r * .5 * math.cos(t), -r * .5 * math.sin(t), h * .48)), Vector((r * .78 * math.cos(t), r * .78 * math.sin(t), h * .86))
            m.hose("gloss", b, [foot, foot.lerp(top, .6), top], [.0030, .0026, .0034], 6)
            m.box("satin", "#ffffff", (.013, .0065, .0070), (top.x, top.y, top.z), .001, turn=(0, 0, t))


def polishes(m, w, d, h):
    n = max(2, round(w / .030))
    z = tray(m, w, d, one("#ffffff", "#d9ccf2"), h * .18)
    for k in range(n):
        with m.moved(((k + .5) * w / n - w / 2, 0, z)):
            varnish(m, min(w / n, d) * .46, h - z)


def scents(m, w, d, h):
    n = max(1, round(w / .075))
    for k in range(n):
        x, a = (k + .5) * w / n - w / 2, one("#f3c0a8", "#c6b0ea", "#a6dbe9", "#f0d38a", "#b9d9a8")
        wide = w / n * .92
        m.box("gloss", "#eef6f7", (wide, d * .92, h * .62), (x, 0, 0), .005, steps=2)
        m.box("gloss", a, (wide * .84, d * .78, .0005), (x, 0, h * .62), 0)
        m.turned("alloy", GOLD, [(0, h * .62), (d * .22, h * .62), (d * .22, h * .70), (0, h * .70)], (x, 0, 0), sides=12)
        m.box("gloss", one(INK, "#ffffff", GOLD), (d * .42, d * .42, h * .28), (x, 0, h * .70), .003)


def ducks(m, w, d, h):
    n = max(1, round(w / .062))
    for k, a in enumerate(chance.sample(("#ffd23f", "#ffd23f", "#ff9ab0", "#8fd6ee"), n)):
        duck(m, ((k + .5) * w / n - w / 2, 0, 0), min(d / .056, h / .078, w / n / .080), a, chance.uniform(-.5, .5), cuts=2)


def bath_bombs(m, w, d, h):
    n, r = max(1, round(w / d)), min(d, h) * .49
    m.box("card", "#fbf3e2", (w, d, h * .30), soft=.001)
    for k in range(n):
        a, b = chance.sample(("#f6a7bd", "#a6dbe9", "#fbd976", "#c6b0ea", "#a9d9a2"), 2)
        x, z = (k + .5) * w / n - w / 2, h - 2 * r
        arc = [(r * math.sin(t), r - r * math.cos(t)) for t in (math.pi * q / 8 for q in range(9))]
        m.turned("matte", a, [(0, 0), *arc[1:5]], (x, 0, z), sides=14)
        m.turned("matte", b, [(r * 1.04, r * .94), (r * 1.04, r * 1.06)], (x, 0, z), sides=14)
        m.turned("matte", one(a, b), [*arc[4:8], (0, 2 * r)], (x, 0, z), sides=14)


# ---- short ones, about as wide as deep
def cream_jar(m, w, d, h):
    r, a = min(w, d) * .49, one(*PASTEL)
    m.turned("gloss", a, [(0, 0), (r * .92, 0), (r, h * .12), (r, h * .60), (r * .90, h * .62), (r * .86, h * .56)], sides=16)
    swirl = [Vector((r * .74 * (1 - k / 14) * math.cos(k * .95), r * .74 * (1 - k / 14) * math.sin(k * .95), h * (.58 + .022 * k))) for k in range(14)]
    m.hose("satin", "#ffffff", swirl, r * .24, 6)


def scrunchies(m, w, d, h):
    n = max(2, round(h / .018))
    for k, a in enumerate(some(min(n, 4))):
        r = min(w, d) * .34
        line = [Vector((r * math.cos(t), r * math.sin(t), h / n * (k + .5) + .0015 * (q % 2))) for q, t in enumerate(q * 2 * math.pi / 16 for q in range(16))]
        m.hose("cloth", a, line, [r * (.44 if q % 2 else .33) for q in range(16)], 7, closed=True)


def puff(m, w, d, h):
    a = one("#f29bb2", "#8fd6ee", "#a9d9a2", "#c6b0ea", "#ff9d7e")
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    for v in bm.verts:
        c = v.co.normalized()
        crease = 1 - .22 * abs(math.sin(9 * noise.noise(c * 2.3 + Vector((w, h, 0)))))
        v.co = Vector((c.x * w * .5 * crease, c.y * d * .5 * crease, h * .48 * (1 + c.z * crease)))
    m.add(bm, "cloth", a)
    m.hose("cloth", "#ffffff", [(0, 0, h * .90), (w * .16, d * .14, h * 1.0), (w * .32, 0, h * .92), (w * .16, -d * .14, h * 1.0)], .0018, 5, closed=True)


def soap_bars(m, w, d, h):
    n = max(1, round(h / .022))
    for k in range(n):
        a = one(*PASTEL)
        m.pebble("satin", a, (w * .98, d * .92, h / n * 1.05), (0, 0, k * h / n), .85, cuts=3)
    m.pebble("satin", making.toned(a, .9), (w * .52, d * .40, h * .035), (0, 0, h * 1.0), .2, cuts=2)


def bath_plug(m, w, d, h):
    r = min(w, d) * .48
    m.turned("raft", one(INK, "#ffffff", "#d9483f"), [(0, 0), (r * .80, 0), (r * .86, h * .46), (r, h * .50), (r, h * .66), (r * .7, h * .72), (0, h * .72)], sides=16)
    for k in range(9):                                                    # its chain of beads
        t = k * .62
        m.pebble("chrome", SILVER, [.0056] * 3, (r * .62 * math.cos(t) * k / 9, r * .62 * math.sin(t) * k / 9, h * .72), .05, cuts=1)
    m.hose("chrome", SILVER, [(r * .16 * math.cos(t), 0, h * .74 + r * .16 * math.sin(t)) for t in (0, .8, 1.57, 2.35, 3.14)], .0016, 5)


def floss(m, w, d, h):
    a = one("#ffffff", "#8fd6b5", "#8fd6ee")
    m.box("satin", a, (w * .96, d * .92, h * .80), soft=.006, steps=2)
    m.box("satin", one("#3f9fab", "#3b5f8a"), (w * .96, d * .40, h * .10), (0, d * .24, h * .80), .002)
    m.hose("satin", "#ffffff", [(0, d * .10, h * .90), (w * .10, -d * .12, h * .92), (-w * .16, -d * .26, h * .84), (w * .18, -d * .40, h * .83)], .0014, 4)


def compact(m, w, d, h):
    r, a = min(w, d) * .49, one(GOLD, "#e88aa0", INK, "#f3f1ea")
    m.turned("gloss", a, [(0, 0), (r, 0), (r, h * .36), (r * .9, h * .42), (r * .86, h * .38)], sides=18)
    m.turned("matte", "#e9b79a", [(0, h * .385), (r * .86, h * .385)], sides=16)
    with m.moved((0, r * .70, h * .40), 0, 0, -.42):
        m.turned("gloss", a, [(0, 0), (r * .80, 0), (r * .80, h * .09), (r * .72, h * .10)], (0, -r * .12, 0), sides=16)
        m.turned("gloss", "#c4dde4", [(0, h * .10), (r * .72, h * .10)], (0, -r * .12, 0), sides=16)
    m.pebble("terry", "#f9c6cf", (r * .9, r * .8, h * .20), (-r * .05, -r * .42, h * .39), .2, cuts=2)


def deodorant(m, w, d, h):
    a, b = some(2)
    m.pebble("satin", a, (w * .92, d * .70, h * .74), (0, 0, 0), .9, cuts=3)
    m.pebble("satin", "#ffffff", (w * .76, d * .54, h * .30), (0, 0, h * .70), .4, cuts=2)
    m.box("matte", b, (w * .5, d * .715, h * .28), (0, 0, h * .22), 0)


def cotton_stack(m, w, d, h):
    r, n, prof = min(w, d) * .48, max(3, round(h / .008)), [(0, 0)]
    for k in range(n):
        prof += [(r * .92, h * k / n), (r, h * (k + .5) / n), (r * .92, h * (k + .95) / n)]
    m.turned("terry", "#fbfbf8", [*prof, (r * .5, h * .985), (0, h * .985)], sides=14)


def toothbrush_mug(m, w, d, h):
    mug(m, min(w, d) * .47, h, one("#3f9fab", "#ffffff", "#f6c445", "#ee7a62"), (0, 0, 0))


def soap_pump(m, w, d, h):
    pumps(m, w, d, h)


def shaving_brush(m, w, d, h):
    r = min(w, d) * .48
    m.turned("enamel", one("#ffffff", "#3b5f8a", "#8fb7dc"), [(0, 0), (r * .7, 0), (r, h * .34), (r * .92, h * .34), (r * .84, h * .26)], sides=16)
    m.pebble("froth", "#ffffff", (r * 1.6, r * 1.6, h * .20), (0, 0, h * .22), .1, cuts=3)
    with m.moved((r * .1, 0, h * .30), .6, .25):
        m.turned("teak", TEAK, [(0, h * .30), (r * .34, h * .32), (r * .24, h * .46), (r * .36, h * .62), (0, h * .66)], sides=12)
        m.turned("matte", "#4a3a30", [(r * .46, 0), (r * .32, h * .32)], sides=12)


def perfume(m, w, d, h):
    r, a = min(w, d) * .47, one("#f3c0a8", "#c6b0ea", "#a6dbe9", "#f0d38a")
    m.turned("gloss", a, [(0, 0), (r * .7, 0), (r, h * .20), (r * .96, h * .40), (r * .3, h * .60), (0, h * .60)], sides=14)
    m.turned("alloy", GOLD, [(0, h * .58), (r * .30, h * .58), (r * .30, h * .74), (0, h * .74)], sides=10)
    m.pebble("gloss", one("#e88aa0", "#8b5fc0", "#3f9fab"), (r * .9, r * .8, h * .30), (r * .75, 0, h * .60), .1, cuts=2)      # its bulb
    m.hose("cloth", GOLD, [(0, 0, h * .68), (r * .6, 0, h * .70)], .0030, 6)


def tissue_cube(m, w, d, h):
    tissues(m, w, d, h)


def sponge(m, w, d, h):
    if chance.random() < .5:
        return scourer(m, w, d, h)
    m.pebble("sponge", one("#ff9d7e", "#ffe07a", "#8fd6ee"), (w, d, h * .96), (0, 0, 0), .5, cuts=3)


def duckling(m, w, d, h):
    duck(m, (0, 0, 0), min(d / .056, h / .078, w / .080) * 1.05, one("#ffd23f", "#ffd23f", "#ff9ab0"), chance.uniform(-.8, .8), cuts=2)


def octopus(m, w, d, h):
    a = one("#ee7a62", "#b39ad8", "#62bfe0")
    for k in range(8):
        t = k * math.pi / 4 + .2
        m.hose("satin", a, [(w * .16 * math.cos(t), d * .16 * math.sin(t), h * .20), (w * .36 * math.cos(t), d * .36 * math.sin(t), .006), (w * .47 * math.cos(t + .35), d * .47 * math.sin(t + .35), .006)], [.0070, .0058, .0036], 6)
    m.pebble("satin", a, (w * .62, d * .66, h * .86), (0, 0, h * .06), .1, cuts=3)
    for s in (-1, 1):
        m.pebble("gloss", INK, (.0060, .0060, .0070), (w * .24, s * d * .14, h * .56), .1, cuts=1)


def pumice(m, w, d, h):
    m.pebble("sponge", one("#b9b4ae", "#a9b4bc"), (w, d * .92, h * .74), (0, 0, 0), .35, cuts=4)


def hair_bands(m, w, d, h):
    m.turned("gloss", one("#ffffff", "#f9c6cf"), [(0, 0), (d * .47, 0), (d * .47, h * .56), (d * .43, h * .56), (d * .43, h * .30)], sides=16)
    for k, a in enumerate(some(6)):
        t, r = k * 1.05, d * .19
        m.hose("cloth", a, [(d * .20 * math.cos(t) + r * math.cos(q), d * .20 * math.sin(t) + r * math.sin(q), h * (.46 + .06 * k)) for q in (j * math.pi / 4 for j in range(8))], .0030, 5, closed=True)


# ---- the smallest, round
def varnish(m, r, h):
    a = one("#e5486a", "#8b5fc0", "#ee7a62", "#2f8f9d", "#f29bb2", "#f6c445")
    m.turned("gloss", a, [(0, 0), (r * .92, 0), (r, r * .2), (r, h * .46), (r * .5, h * .56), (0, h * .56)], sides=12)
    m.turned("satin", one(INK, CREAM, GOLD), [(0, h * .56), (r * .52, h * .56), (r * .40, h), (0, h)], sides=10)


def candle(m, r, h):
    m.turned("alloy", one(SILVER, GOLD), [(0, 0), (r, 0), (r, h * .62), (r * .92, h * .62), (r * .92, h * .56)], sides=14)
    m.turned("satin", one("#fff3dc", "#f9c6cf", "#d9ccf2"), [(0, h * .56), (r * .92, h * .56)], sides=14)
    m.pebble("gloss", "#ffb224", (r * .34, r * .28, h * .34), (0, 0, h * .62), 0, cuts=1)
    m.rod("matte", "#3b342d", (0, 0, h * .55), (0, 0, h * .66), .0010, 4)


def flask(m, r, h):
    a, b = some(2)
    bottle(m, (0, 0, 0), a, b, r, h * .88, CREAM, 10)


def lipstick(m, r, h):
    m.turned("gloss", one(INK, "#ffffff", "#c94f63"), [(0, 0), (r * .92, 0), (r * .92, h * .48), (0, h * .48)], sides=12)
    m.turned("alloy", GOLD, [(0, h * .48), (r * .70, h * .48), (r * .70, h * .66), (0, h * .66)], sides=12)
    a = one("#c92f4a", "#e0566f", "#d9604a", "#a83a6a")
    lean = [Vector((r * .52 * math.cos(t), r * .52 * math.sin(t), h * (.90 + .14 * math.cos(t)))) for t in (k * math.pi / 5 for k in range(10))]
    lofted(m, "gloss", a, [[Vector((p.x, p.y, h * .66)) for p in lean], lean], close=True)


def roll_on(m, r, h):
    m.turned("satin", one("#ffffff", "#8fd6ee", "#f9c6cf", "#cfe8c4"), [(0, 0), (r * .86, 0), (r, h * .20), (r * .82, h * .62), (r * .88, h * .70), (r * .70, h * .72)], sides=12)
    m.turned("gloss", one("#3f9fab", "#ffffff"), [(r * .70, h * .70), (r * .62, h * .88), (r * .36, h * .98), (0, h * 1.0)], sides=12)


def lip_balm(m, r, h):
    m.turned("satin", one("#f6c445", "#8fd6b5", "#ee7a62", "#62bfe0"), [(0, 0), (r, 0), (r, h * .44), (r * .9, h * .50), (r * .86, h * .44)], sides=14)
    m.turned("gloss", one("#f9c6cf", "#fdeab4"), [(0, h * .45), (r * .86, h * .45)], sides=14)
    m.turned("satin", "#ffffff", [(0, 0), (r * .86, 0), (r * .86, h * .16), (0, h * .18)], (r * .34, 0, h * .46), (0, .4, 0), sides=12)


def pills(m, r, h):
    m.turned("gloss", one("#e58a2f", "#c96a2a", "#4f9f6a"), [(0, 0), (r * .92, 0), (r * .92, h * .66), (0, h * .66)], sides=12)
    m.turned("matte", "#ffffff", [(r * .93, h * .14), (r * .93, h * .50)], sides=12)
    m.turned("satin", "#ffffff", [(0, h * .66), (r, h * .66), (r, h * .94), (r * .9, h), (0, h)], sides=14)
    m.box("matte", "#4f9f6a", (r * .9, r * .24, .0006), (0, 0, h), 0)
    m.box("matte", "#4f9f6a", (r * .24, r * .9, .0006), (0, 0, h), 0)


def bud_tub(m, r, h):
    a = one("#8fd6ee", "#f7a8c4", "#a9d9a2", "#fdeab4")
    m.turned("gloss", a, [(0, 0), (r, 0), (r, h * .62), (r * .9, h * .62), (r * .9, h * .5)], sides=14)
    for k in range(6):
        t, q = k * 2.4, r * (.18 + .10 * k)
        m.pebble("matte", "#ffffff", (.0078, .0078, .0100), (q * math.cos(t), q * math.sin(t), h * .72 + .002 * (k % 3)), .1, cuts=1)
    m.turned("matte", making.toned(a, .6), [(0, h * .5), (r * .9, h * .5)], sides=12)


def roller(m, r, h):
    a, prof = one("#f29bb2", "#8fd6b5", "#b39ad8", "#f6c445"), [(r * .66, 0)]
    for q in range(3):
        prof += [(r * .85, h * (.03 + q * .32)), (r, h * (.14 + q * .32)), (r * .85, h * (.27 + q * .32))]
    m.turned("satin", a, [*prof, (r * .66, h * .98)], sides=12)
    m.turned("matte", making.toned(a, .35), [(0, h * .9), (r * .66, h * .9)], sides=12)


def eye_drops(m, r, h):
    m.turned("satin", "#ffffff", [(0, 0), (r * .9, 0), (r * .9, h * .46), (r * .4, h * .58), (0, h * .58)], sides=12)
    m.turned("matte", one("#62bfe0", "#4f9f6a"), [(r * .915, h * .10), (r * .915, h * .38)], sides=12)
    m.turned("satin", one("#3b6fa0", "#d9483f", "#3f9fab"), [(0, h * .56), (r * .46, h * .56), (r * .20, h), (0, h)], sides=10)


def bath_pearl(m, r, h):
    m.pebble("gloss", one("#f6a7bd", "#a6dbe9", "#c6b0ea", "#a9d9a2", "#fbd976"), (2 * r, 2 * r, 2 * r), (0, 0, 0), .05, cuts=4)


def face_cream(m, r, h):
    m.turned("gloss", one(*PASTEL), [(0, 0), (r * .94, 0), (r, h * .1), (r, h * .50), (0, h * .50)], sides=14)
    m.turned("alloy", one(GOLD, SILVER), [(0, h * .50), (r * .96, h * .50), (r * .96, h * .80), (r * .84, h * .86), (0, h * .86)], sides=14)
    m.turned("gloss", "#ffffff", [(0, h * .865), (r * .40, h * .865)], sides=10)


def little_duck(m, r, h):
    duck(m, (-r * .1, 0, 0), min(r / .034, h / .078), one("#ffd23f", "#ff9ab0", "#8fd6ee"), chance.uniform(0, 6), cuts=1)


def dropper(m, r, h):
    m.turned("gloss", one("#8a5a2f", "#2f6f8f", "#4f7f4a"), [(0, 0), (r * .94, 0), (r * .94, h * .46), (r * .46, h * .58), (0, h * .58)], sides=12)
    m.turned("matte", CREAM, [(r * .955, h * .10), (r * .955, h * .40)], sides=12)
    m.turned("satin", INK, [(0, h * .56), (r * .48, h * .56), (r * .48, h * .70), (0, h * .70)], sides=10)
    m.pebble("raft", one("#ffffff", "#ee7a62"), (r * .74, r * .74, h * .32), (0, 0, h * .69), .1, cuts=2)


def soap_ball(m, r, h):
    a = one(*PASTEL[:5])
    m.turned("satin", a, [(0, 0), (r * .8, 0), (r, h * .16), (r * .96, h * .34), (r * .5, h * .46), (0, h * .47)], sides=14)
    for k in range(5):                                                    # a rose pressed in its top
        t = k * math.pi / 2.5
        m.pebble("satin", making.toned(a, .93), (r * .62, r * .40, h * .22), (r * .48 * math.cos(t), r * .48 * math.sin(t), h * .36), .1, turn=(0, 0, t + 1.57), cuts=1)
    m.pebble("satin", a, (r * .56, r * .56, h * .26), (0, 0, h * .42), .1, cuts=1)


LONG_LOW = (paste_tube, lying_bottle, hair_brush, razor, tooth_brushes, scissors, comb, make_up_brushes, hand_mirror, palette, cotton_buds, clippers, foam_can, rollers, cotton_pads, loofah, toy_boat, whale, soap_dish, scourer, plasters,
            roll_up, nailbrush, wash_bag, tissues)
LONG_HIGH = (pumps, spray_bottle, bottles, aerosols, cotton_jars, mug_and_soap, polishes, scents, ducks, wash_bag, tissues, cloths, bath_bombs, whale, lying_bottle, foam_can, hair_brush, roll_up, loofah)
SHORT_LOW = (cream_jar, scrunchies, puff, soap_bars, bath_plug, floss, compact, cotton_stack, duckling, octopus, pumice, hair_bands, sponge, bath_bombs, tissue_cube, plasters, palette)
SHORT_HIGH = (toothbrush_mug, soap_pump, shaving_brush, perfume, deodorant, puff, scrunchies, bottles, aerosols, cotton_jars, cotton_stack, duckling, octopus, tissue_cube, scents, bath_bombs, soap_bars, hair_bands, wash_bag)
ROUND = (varnish, candle, flask, lipstick, roll_on, lip_balm, pills, bud_tub, roller, eye_drops, bath_pearl, face_cream, little_duck, dropper, soap_ball)


def edges():
    """Everything in the rows of blocks. Each place takes, of the kinds that fit it, the one whose nearest twin is furthest away."""
    placed, faces = {}, {}
    for s in (s for s in shapes if s["n"] == "Edge block"):
        m, w, d, h = own(s)
        fits = ROUND if s["k"] == "can" else (LONG_LOW if h < .056 else LONG_HIGH) if w > .08 else (SHORT_LOW if h < .056 else SHORT_HIGH)
        here = Vector((s["x"], s["y"])) * U
        away = lambda make: min((min((here - p).length, 1.6) for p in placed.get(make, ())), default=2) - .012 * len(placed.get(make, ())) + .05 * chance.random()
        make = max(fits, key=away)
        make(m, w / 2, h) if s["k"] == "can" else make(m, w, d, h)
        placed.setdefault(make, []).append(here)
        for o in m.made:
            o["group"] = s.get("g") or ""
            faces[make] = faces.get(make, 0) + len(o.data.polygons)
    near = [min((p - q).length for q in at_ if q is not p) for at_ in placed.values() if len(at_) > 1 for p in at_]
    print(f"Edges: {sum(map(len, placed.values()))} toiletries of {len(placed)} kinds, at most {max(map(len, placed.values()))} of one; twins are {min(near):.2f} m apart at the least, {sorted(near)[len(near) // 2]:.2f} m as a rule; {sum(faces.values())} faces")
    print("  heaviest:", ", ".join(f"{k.__name__} {v // len(placed[k])}x{len(placed[k])}" for k, v in sorted(faces.items(), key=lambda kv: -kv[1])[:14]))


# ------------------------------------------------------------------ the big things between the lanes
def towel_stack(m, w, d, h):
    for k, colours in enumerate(((CORAL, "#fbe9dc", TEAL, "#f7d98a", CORAL), ("#8fb7dc", WHITE, "#f4b3bd", WHITE, "#8fb7dc"), ("#f7d98a", TEAL, "#fbe9dc", CORAL))):
        folded(m, 0, d / 2 - (k + .5) * d / 3, 0, w, d / 3 * .97, h * (1 - .05 * k), colours)


def spare_rolls(m, w, d, h):
    n = round(d / (w / 2))
    for i in range(n):
        for k in (-1, 1):
            paper_roll(m, (k * w / 4, (i + .5) * d / n - d / 2, 0), w / 4 * .985, h * .97, ("#fbfaf6", "#fbfaf6", "#fbd9d2", "#d5ecec")[(i * 2 + (k > 0) + i // 3) % 4])


def radiator(m, w, d, h):
    n = round(d / .048)
    for i in range(n):
        m.box("enamel", "#f4f2ec", (w, d / n * .74, h * .93), (0, (i + .5) * d / n - d / 2, h * .07), .012, steps=2, corner=.015)
    for x in (-w * .28, w * .28):
        for z in (h * .24, h * .80):
            m.rod("enamel", "#f4f2ec", (x, -d / 2 + .02, z), (x, d / 2 - .02, z), .014, 10)
    m.turned("chrome", "#e4e8ea", [(0, 0), (.012, 0), (.012, .05), (.018, .052), (.018, .078), (0, .082)], (0, -d / 2 + .012, h * .55), sides=14)
    # A flannel left to dry over it.
    for x in (-1, 1):
        m.box("terry", "#f6c445", (.006, .17, h * .56), (x * (w / 2 + .001), d * .18, h * .46), .002)
    m.box("terry", "#f6c445", (w + .008, .17, .007), (0, d * .18, h - .003), .003)


def rolled_towels(m, w, d, h):
    n = round(d / h)
    paints = (TEAL, WHITE, CORAL, "#a9d6d3", "#f7d98a", WHITE, "#8fb7dc")
    for i in range(n):
        rolled(m, (0, (i + .5) * d / n - d / 2, h * .49), min(h, d / n) * .49, w * (.97 + .03 * chance.random()), paints[i % 7], sides=20)


def toy_crates(m, w, d, h):
    for side, body in ((-1, "#f6c445"), (1, "#62bfe0")):
        long = d / 2 * .985
        with m.moved((0, side * d / 4, 0)):
            for x in (-1, 1):                                             # slatted sides, on posts
                for z in (.02, .39, .76):
                    m.box("plastic", body, (.008, long, h * .23), (x * (w / 2 - .004), 0, h * z), .002)
                    m.box("plastic", body, (w, .008, h * .23), (0, x * (long / 2 - .004), h * z), .002)
                for y in (-1, 0, 1):
                    m.box("plastic", making.toned(body, .92), (.012, .03, h * .98), (x * (w / 2 - .008), y * (long / 2 - .017), 0), .002)
            m.box("plastic", making.toned(body, .6), (w - .02, long - .02, h * .3), soft=0)
            z = h * .30
            if side < 0:
                duck(m, (-.02, .20, z), 1.35, turn=.6, cuts=5)
                duck(m, (.03, -.02, z), 1.1, "#ff9ab0", 2.2, 5)
                boat(m, (0, -.20, z), 1.0, 1.2)
                paints = ("#ee7a62", "#7fb87a", "#b39ad8")
            else:
                boat(m, (-.01, .17, z), 1.15, -1.0)
                # Beakers that stack.
                for k, c in enumerate(("#ee7a62", "#f6c445", "#7fb87a")):
                    m.turned("plastic", c, [(0, 0), (.030 - .004 * k, 0), (.036 - .004 * k, .045), (.033 - .004 * k, .045), (.028 - .004 * k, .006), (0, .006)], (.02, -.05, z + .010 * k), sides=20)
                duck(m, (-.02, -.20, z), 1.2, turn=-.8, cuts=5)
                paints = ("#f4b3bd", "#f6c445", "#ee7a62")
            for c, x, y in zip(paints, (.06, -.07, .06), (.10, .07, -.12)):
                m.turned("satin", c, [(0, 0)] + [(.03 * math.sin(t), .03 - .03 * math.cos(t)) for t in (math.pi * q / 10 for q in range(1, 10))] + [(0, .06)], (x, y, z), sides=18)


def boat(m, spot, size, turn):
    with m.moved(spot, turn):
        hull = [(-.060, -.020), (.020, -.024), (.050, -.012), (.064, 0), (.050, .012), (.020, .024), (-.060, .020)]
        m.cut("satin", "#e5533f", [(x * size, y * size) for x, y in hull], .024 * size, soft=.003)
        m.cut("satin", "#ffffff", [(x * .9 * size, y * .82 * size) for x, y in hull], .004 * size, (0, 0, .023 * size), soft=.001)
        m.box("satin", "#3b5f8a", (.044 * size, .026 * size, .022 * size), (-.016 * size, 0, .026 * size), .003)
        m.turned("satin", "#f6c445", [(0, 0), (.009 * size, 0), (.009 * size, .026 * size), (.005 * size, .026 * size)], (-.018 * size, 0, .046 * size), sides=14)


def storage_boxes(m, w, d, h):
    for k in range(3):
        long, y = d / 3 * .97, d / 2 - (k + .5) * d / 3
        colour = ("#3b5f8a", "#4f7fa6", "#3b5f8a")[k]
        m.box("cloth", colour, (w * .97, long * .97, h * .72), (0, y, 0), .006)
        if k == 1:                                                        # open: balls of cotton wool
            for x in (-1, 1):
                m.box("cloth", colour, (.012, long * .97, h * .22), (x * (w * .485 - .006), y, h * .72), .004)
                m.box("cloth", colour, (w * .97, .012, h * .22), (0, y + x * (long * .485 - .006), h * .72), .004)
            for i in range(34):
                a, b = (i % 5 - 2) * .046, (i // 5 - 3) * .054
                m.pebble("terry", chance.choice(("#ffffff", "#ffffff", "#fbd9d2", "#d5ecec")), (.054, .054, .046), (a + .012 * chance.uniform(-1, 1), y + b + .01 * chance.uniform(-1, 1), h * .60 + .012 * chance.random()), 0, cuts=3)
        else:
            m.box("cloth", making.toned(colour, 1.12), (w, long, h * .28), (0, y, h * .72), .006)
            m.box("cloth", "#e8d9bd", (.03, long + .002, .002), (0, y, h - .001), 0)
        m.box("alloy", "#d9b26a", (.003, .07, .035), (w * .486, y, h * .28), .001)
        m.box("card", "#fbf8ef", (.004, .058, .024), (w * .486, y, h * .28 + .006), 0)


def step_stool(m, w, d, h):
    n = 7
    for i in range(n):
        m.box("teak", making.toned(TEAK, .90 + .16 * chance.random()), (w, d / n - .008, .026), (0, (i + .5) * d / n - d / 2, h - .026), .005, steps=2)
    for x in (-1, 1):
        m.box("teak", making.toned(TEAK, .82), (.05, d * .96, .03), (x * w * .40, 0, h - .056), .003)
        for y in (-1, 1):
            m.box("teak", making.toned(TEAK, .86), (.06, .06, h - .05), (x * (w / 2 - .035), y * (d / 2 - .035), 0), .004)
        m.box("teak", making.toned(TEAK, .80), (.03, d * .9, .03), (x * (w / 2 - .035), 0, .05), .003)
    # What somebody left on it: a towel, a book for the bath, and a mug.
    folded(m, -.16, .12, h, .34, .26, .055, ("#8fb7dc", WHITE, "#8fb7dc"))
    m.box("card", "#ee7a62", (.13, .19, .018), (.17, .16, h), .001, turn=(0, 0, .35))
    m.box("pages", "#fbf6ea", (.127, .184, .013), (.172, .16, h + .0025), 0, turn=(0, 0, .35))
    m.turned("enamel", "#62bfe0", [(0, 0), (.030, 0), (.036, .012), (.036, .078), (.032, .078), (.031, .066)], (.20, -.16, h), sides=24)
    m.turned("liquid", "#6b3d22", [(0, .066), (.031, .066)], (.20, -.16, h), sides=24)
    m.hose("enamel", "#62bfe0", [(.234, -.16, h + .062), (.258, -.16, h + .058), (.264, -.16, h + .040), (.254, -.16, h + .022), (.234, -.16, h + .018)], .0055, 8)
    duck(m, (-.05, -.17, h), 1.5, turn=-.9)


def laundry(m, w, d, h):
    wicker(m, w, d, h, "#e2c08c", corner=.06)
    for i, c in enumerate((WHITE, "#8fb7dc", CORAL, "#f7d98a", WHITE)):
        m.pebble("terry", c, (.13, .15, .07), ((i % 2 - .5) * .09, (i / 4 - .5) * d * .62, h - .045), .3, turn=(0, 0, i * .9), cuts=4)


def fern(m, x, y, z, n, long, spread=(.2, 1.1), colours=("#5d9a58", "#79b56b", "#4b8650")):
    for i in range(n):
        making.blade(m, colours[i % 3], (x, y, z), i * 2.4 + chance.random() * .3, chance.uniform(*spread), long * chance.uniform(.65, 1), long * .20, .7, 5, "fern")


def tall_plant(m, w, d, h):
    m.box("enamel", "#f08c78", (w, d, h * .58), soft=.008, steps=2, corner=.03)
    m.box("matte", "#4a3426", (w - .02, d - .02, .003), (0, 0, h * .58), 0)
    for k in (-1, 0, 1):
        fern(m, 0, k * d * .30, h * .56, 13, .15)


def boxes_of_bubbles(m, w, d, h):
    """What was a row of cartons: tissues, a first-aid tin, flannels and so on, shoulder to shoulder, the two rows in turn."""
    n = round(w / .105)
    kinds = (tissues, polishes, cloths, plasters, cotton_jars) if n < 5 else (wash_bag, pumps, tissues, bath_bombs, cloths, scents)
    for k in range(n):
        with m.moved(((k + .5) * w / n - w / 2, 0, 0)):
            kinds[k % len(kinds)](m, w / n * .96, d, h)


def roll_stacks(m, w, d, h):
    if h < .05:                                                           # the row behind the scales: little soaps, for a car that comes too slowly
        for k in range(5):
            m.pebble("satin", ("#f9c6cf", "#cfe8c4", "#fdeab4", "#d9ccf2", "#bfe3ee")[k], (w, d / 5 * .96, h), (0, (k + .5) * d / 5 - d / 2, 0), .85, cuts=4)
        return
    n = max(1, round(h / .068))
    for i in range(n):
        for k in (-1, 1):
            paper_roll(m, (0, k * d / 4, i * h / n), min(w, d / 2) * .49, h / n * .985, ("#fbfaf6", "#fbd9d2", "#d5ecec", "#fdeab4")[(i + (k > 0) + round(h * 40)) % 4])


def boxed_pipes(m, w, d, h):
    m.box("tiles", "#8fcfd0", (w, d * .7, h), (0, d * .15, 0), .002)
    for x in (-w * .32, w * .05):
        m.hose("chrome", "#e4e8ea", making.curved([Vector((x, -d * .22, h)), Vector((x, -d * .22, h * .72)), Vector((x + .03, -d * .30, h * .60)), Vector((x + .08, -d * .24, h * .66)), Vector((x + .10, -d * .05, h * .70))], 4), .020, 12)
    m.rod("enamel", "#f4f2ec", (-w / 2 + .02, -d * .32, .06), (w / 2 - .02, -d * .32, .06), .014, 10)


def drawers(m, w, d, h):
    m.box("paintwork", "#5b8fb9", (w, d, h), soft=.004)
    for i in range(3):
        for k in range(3):
            wide, high = w / 3, h / 3
            x, z = (i + .5) * wide - w / 2, k * high + .012
            m.box("paintwork", "#6ba3cd", (wide - .024, .010, high - .024), (x, -d / 2 - .002, z), .003)
            m.turned("alloy", "#d9b26a", [(0, 0), (.007, 0), (.007, .012), (.015, .016), (.015, .024), (.010, .028), (0, .028)], (x, -d / 2 - .006, z + high * .45), making.FRONT, 16)


def row_basket(m, w, d, h):
    wicker(m, w, d, h, "#58aab2", corner=.02)
    n = round(d / .11)
    for i in range(n):
        rolled(m, (0, (i + .5) * d / n - d / 2, h * .92), w * .42, d / n * .9, (WHITE, CORAL, "#f7d98a", "#8fb7dc")[i % 4], (0, 1, 0), 12)


ISLANDS = {"Towel stack": towel_stack, "Spare rolls": spare_rolls, "Radiator": radiator, "Rolled towels": rolled_towels, "Toy crate": toy_crates, "Storage boxes": storage_boxes, "Step stool": step_stool,
           "Laundry basket": laundry, "Tall plant": tall_plant, "Bubble-bath box": boxes_of_bubbles, "Toilet rolls": roll_stacks, "Pipes": boxed_pipes, "Vanity drawers": drawers, "Basket": row_basket}


# ------------------------------------------------------------------ the floor's own things
def runner():
    """A long striped cotton mat under the start and the straight, its fringe combed out at both ends."""
    m = maker("Runner")
    x, k, x1 = .55, 0, 5.30
    wide = (.34, .05, .05, .05, .12, .05, .05, .05)
    paint = ("#4f9fb4", "#f8efdc", "#ee7a62", "#f8efdc", "#f6c445", "#f8efdc", "#ee7a62", "#f8efdc")
    while x < x1 - 1e-6:
        to = min(x1, x + wide[k % 8])
        m.sheet("cloth", paint[k % 8], [at(x, 4.6, .0012), at(to, 4.6, .0012), at(to, 5.0, .0012), at(x, 5.0, .0012)])
        x, k = to, k + 1
    for end, way in ((.55, -1), (x1, 1)):
        for i in range(27):
            y = 4.608 + i * .0148
            lies(m, "cloth", "#f8efdc", [(end, y - .003), (end + way * .034, y - .002 + .003 * chance.uniform(-1, 1)), (end + way * .034, y + .002), (end, y + .003)], .0011)


def hairbrush():
    """A broad brush without a handle, face down: cars drive up its back. Its bristles show under the high end."""
    m = maker("Hairbrush")
    x0, x1, y0, y1, top = 5.08, 5.42, 2.55, 2.85, .055
    outline = rounded([at(x0, y1)[:2], at(x1, y1)[:2], at(x1, y0)[:2], at(x0, y0)[:2]], .02)
    bm = bmesh.new()
    high = lambda y: (y - (2.6 - y0)) * -top / (y1 - y0)
    rows = [[bm.verts.new((x, y, max(0, high(y) - down))) for x, y in outline] for down in (.012, .0008)]
    bm.faces.new(rows[1])
    for i in range(len(outline)):
        k = (i + 1) % len(outline)
        bm.faces.new((rows[0][i], rows[0][k], rows[1][k], rows[1][i]))
    m.add(bm, "satin", "#ee7a62", as_drawn=True)
    # A paler panel along its back, and rubber ribs to grip.
    for i in range(5):
        y = y0 + .055 + i * .045
        z = lambda v: top * (v - y0) / (y1 - y0) + .0004
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(at(*p)) for p in ((x0 + .05, y + .018, z(y + .018)), (x1 - .05, y + .018, z(y + .018)), (x1 - .05, y, z(y)), (x0 + .05, y, z(y)))])
        m.add(bm, "satin", "#fbd3c4", smooth=False, as_drawn=True)
    for i in range(24):
        for k in range(2):
            x = x0 + .016 + i * (x1 - x0 - .032) / 23
            m.rod("satin", "#3a3f4a", at(x, y1 - .008 - .02 * k, 0), at(x, y1 - .008 - .02 * k, .040 - .003 * k), .0022, 5)


def marks():
    """The start line, laid in tiles, in white and dark."""
    points, start, floating = track["points"], track["start"], [(.66, 1.72)]
    m, square, n = maker("Marks"), 16 * U, len(points)
    sx, sy = start["x"] * U + 3.2 + .25, start["y"] * U + 2.6
    for row in range(3):
        for k in range(-7, 7):
            x, y = sx + row * square, sy + k * square
            lies(m, "satin", "#20242c" if (row + k) % 2 else "#fdfdfb", [(x, y), (x + square, y), (x + square, y + square), (x, y + square)], .0018)


# The lines and arrows are masking tape, as in the Garage Shed and the Home Office: straight lengths, torn off and laid by hand. Here
# the tape is aqua for the edges and coral for the way round.
SEA, WAY_ROUND = "#1aa0d2", "#ff6a4c"


def strips(a, b, wide, up, pick):
    """One length of tape from a to b, pressed down and torn off: its outline and where its picture starts. a and b are in Blender's space."""
    way = (b - a).normalized()
    side, slant, rim = Vector((-way.y, way.x, 0)), pick.uniform(-.0022, .0022), []
    for end, sign in ((a, -1), (b, 1)):
        for k in range(8):
            t = (.5 - k / 7) * sign
            rag = sign * (slant * t * 2 + pick.uniform(-.0007, .0009) * (1.6 if k % 2 else 1))
            rim.append(end + side * wide * t + way * rag + Vector((0, 0, up)))
    return rim


def tape(m, colour, a, b, wide, up, pick):
    a, b, along = Vector(a), Vector(b), pick.random()
    way = (b - a).normalized()
    side, bm = Vector((-way.y, way.x, 0)), bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new(p) for p in strips(a, b, wide, up, pick)])
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()
    for loop in f.loops:
        p = loop.vert.co - a
        loop[layer].uv = (along + p.dot(way) / .3, (p.dot(side) + wide / 2) / .3 + along)
    m.add(bm, "tape", making.toned(colour, pick.uniform(.94, 1.02)), smooth=False, own_uv=True, as_drawn=True)["lies"] = True


def arrow(tip, way, size=1):
    """Its three strips, as pairs of ends in the layout's metres: a shaft, and a head of two."""
    aside, unit = Vector((-way.y, way.x)), U * size
    point = lambda back, off: tip - way * back * unit + aside * off * unit
    return [(point(58, 0), point(5, 0))] + [(point(31, s * 28), point(-1, -s * 2.5)) for s in (-1, 1)]


def road_tape():
    """A line of tape wherever the layout says the edge of the road is tape, and an arrow every so often."""
    points, reach, kinds, n = track["points"], data["edges"], data["kinds"], len(track["points"])
    pick, count, wide = random.Random(5), 0, 7.5 * U
    m = maker("Road tape")

    def spot(i, side):
        (x, y, z), a, b = points[i % n], points[(i - 1) % n], points[(i + 1) % n]
        long, off = math.hypot(b[0] - a[0], b[1] - a[1]), side * (reach[i % n] - 3.75)
        return Vector(at((x - (b[1] - a[1]) / long * off) * U + 3.2, (y + (b[0] - a[0]) / long * off) * U + 2.6, z * U))
    for side, which in ((-1, 0), (1, 1)):
        taped = [k[which] == "T" and p[2] < 2 for k, p in zip(kinds, points)]
        first = next(i for i in range(n) if taped[i] and not taped[i - 1])           # a line may run on over the end of the lap
        i = first
        while i < first + n:
            if not taped[i % n]:
                i += 1
                continue
            line = [spot(i, side)]
            while taped[i % n] and i < first + n:
                i += 1
                p = spot(i, side)
                if (p - line[-1]).length > .012:                                       # the inside of a bend has its points in a heap
                    line.append(p)
            for _ in range(2):
                line = [line[0]] + [q for a, b, c in zip(line, line[1:], line[2:]) for q in (b.lerp(a, .25), b.lerp(c, .25))] + [line[-1]]
            # Tape does not bend: round a corner it goes down in short lengths, each lapping over the last.
            start, piece = 0, 0
            while start < len(line) - 1:
                stop, longest = start + 1, pick.uniform(.20, .38)
                while stop + 1 < len(line):
                    a, b = line[start], line[stop + 1]
                    chord = (b - a).normalized()
                    if (b - a).length > longest or max(((p - a) - chord * (p - a).dot(chord)).length for p in line[start:stop + 2]) > .0016:
                        break
                    stop += 1
                a, b = line[start], line[stop]
                way = (b - a).normalized()
                jog = Vector((-way.y, way.x, 0)) * pick.uniform(-.0011, .0011)
                tape(m, SEA, a - way * .007 + jog, b + way * .007 - jog, wide, (.0007, .0010)[piece % 2], pick)
                start, piece, count = stop, piece + 1, count + 1
    for tip, way in arrows():
        high = tip.z > 390 * U
        for k, (a, b) in enumerate(arrow(tip.xy, way)):
            tape(maker("Road tape", "vanity" if high else None), WAY_ROUND, at(*a, tip.z), at(*b, tip.z), 9 * U, (.0018 if tip.z < .01 else .0006) + .0003 * k, pick)
    print("Strips of tape along the road:", count)


def arrows():
    """The tip of each, in the layout's metres, and which way it points. None lies half under a puddle."""
    points, out = track["points"], []
    n = len(points)
    for i in range(13, n, 26):
        x, y, z = points[i]
        if any(abs(points[(i + d) % n][2] - z) > .5 for d in (-2, -1, 1, 2)):
            continue
        lx, ly = x * U + 3.2, y * U + 2.6
        if .66 < lx < 1.72 and 200 < z < 300 or .70 < lx < 1.52 and 3.65 < ly < 4.2 or math.hypot((lx - 4.84) / .4, (ly - .78) / .3) < 1:
            continue
        if z < 5 and any(math.hypot((lx - px) / .2, (ly - py) / .36) < 1 for px, py in ((4.665, 3.25), (3.885, 3.35))):
            continue
        a, b = points[(i - 1) % n], points[(i + 1) % n]
        way = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        spot = Vector((lx, ly)) + way * .055
        out.append((Vector((spot.x, spot.y, z * U)), way))
    return out


# ------------------------------------------------------------------ the toilet
def toilet():
    """White china: a foot, a bowl that swells up to its rim, the seat on top, and the cistern behind. The seat's outline is the
    one cars drive on, from the layout."""
    m = maker("Toilet")
    seat, loo = .42, data["loo"]
    cx, cy, (hx, hy), (px, py, pz) = loo["x"], loo["y"], loo["hole"], loo["pool"]
    china, plastic, n = "#e9eeee", "#f7f7f3", 48
    turns = [i * 2 * math.pi / n for i in range(n)]
    oval = lambda rx, ry, z, dy=0: [at(cx + rx * math.cos(a), cy + dy - ry * math.sin(a), z) for a in turns]
    outer = [Vector(at(*q)[:2]) for q in data["seat"]][::-1]               # anticlockwise from above
    start = min(range(len(outer)), key=lambda k: abs(math.atan2(outer[k].y - at(cx, cy)[1], outer[k].x - at(cx, cy)[0])))
    outer = outer[start:] + outer[:start]
    middle = Vector(at(cx, cy)[:2])
    # The same number of spots all round, evenly by angle, so that the rings of the seat join up.
    def edge(a):
        way, best = Vector((math.cos(a), math.sin(a))), .3
        for k, p in enumerate(outer):
            q = outer[(k + 1) % len(outer)]
            d = q - p
            det = way.x * -d.y + way.y * d.x
            if abs(det) < 1e-9:
                continue
            r = p - middle
            t, u = (r.x * -d.y + r.y * d.x) / det, (way.x * r.y - way.y * r.x) / det
            if t > 0 and -1e-6 <= u <= 1 + 1e-6:
                best = t
        return best
    reach = [edge(a) for a in turns]
    ring = lambda inset, z: [(*(middle + Vector((math.cos(a), math.sin(a))) * (r - inset)), z) for a, r in zip(turns, reach)]
    # The seat: a fat ring, rolled over on both sides, with a hollow line round it where the lid's rim would rest.
    lofted(m, "gloss", plastic, [ring(.012, seat - .030), ring(.002, seat - .024), ring(0, seat - .013), ring(.005, seat - .003), ring(.016, seat), ring(.030, seat + .0002),
                                 oval(hx + .020, hy + .020, seat), oval(hx + .007, hy + .007, seat - .003), oval(hx, hy, seat - .012), oval(hx + .004, hy + .004, seat - .024), oval(hx + .014, hy + .014, seat - .030)])
    # A dark gap, then the china rim and the bowl under it, right down to the water and past it.
    lofted(m, "enamel", china, [ring(.030, seat - .031), ring(.022, seat - .040), ring(.024, seat - .062), ring(.050, seat - .085), ring(.105, .26), ring(.160, .16), ring(.175, .08), ring(.150, .02), ring(.146, 0)][::-1])
    lofted(m, "enamel", china, [ring(.030, seat - .031), oval(hx + .018, hy + .018, seat - .031), oval(hx + .010, hy + .010, seat - .038), oval(hx + .012, hy + .012, seat - .046),
                                oval(px + .022, py + .030, pz + .016), oval(px + .006, py + .008, pz + .002), oval(px * .86, py * .84, pz - .025), oval(px * .60, py * .55, pz - .060, -.015)])
    lofted(m, "enamel", china, [oval(px * .60, py * .55, pz - .060, -.015), oval(px * .40, py * .34, pz - .075, -.03)])
    lofted(m, "matte", "#4a5f67", [oval(px * .40, py * .34, pz - .075, -.03), oval(px * .30, py * .24, pz - .11, -.04)], close=True)
    # Its hinges: two chrome caps and the bar between them.
    for x in (cx - .15, cx + .15):
        m.turned("chrome", "#e4e8ea", [(0, 0), (.019, 0), (.019, .004), (.015, .007), (0, .007)], at(x, .465, seat), sides=20)
    # The cistern, and its lid with a lip all round.
    m.box("enamel", china, (.74, .385, .452), at(cx, .2175, 0), .010, steps=2, corner=.035)
    m.box("enamel", "#f3f6f5", (.765, .405, .034), at(cx, .2075, .452), .012, steps=3, corner=.042)
    m.turned("chrome", "#e4e8ea", [(0, 0), (.022, 0), (.020, .006), (.013, .012), (.011, .034), (0, .034)], at(2.33, .372, .486), sides=20)


def paper_ramp():
    m = maker("Paper ramp")
    towel(m, [(2.55, 2.36, .0015), (2.55, 1.25, .4215), (2.55, 1.085, .4215)], (1, 0), .16, "#fbfaf6", tuple((k / 10 - .0035, k / 10 + .0035) for k in range(1, 10)), "#c9d6d8", flat=.004, material="quilt")


def plank():
    """Three boards from the seat up to the basin."""
    m = maker("Plank")
    a, b = Vector(at(2.89, .57, .42)), Vector(at(3.90, .57, .78))
    run = b - a
    with m.moved((a + b) / 2, 0, math.atan2(run.z, run.x)):
        for k in (-1, 0, 1):
            m.box("teak", making.toned(TEAK, 1 + .05 * k), (run.length, .097, .022), (0, k * .1015, -.022), .004, steps=2)
        for x in (-.36, 0, .36):
            m.box("teak", making.toned(TEAK, .75), (.05, .27, .016), (x, 0, -.038), .003)


# ------------------------------------------------------------------ the basin and the shelf
def vanity():
    m = maker("Vanity", "vanity")
    deep, n = data["basin"]["deep"], 72
    oval = lambda rx, ry, z: [at(4.84 + rx * math.cos(a), .78 - ry * math.sin(a), z) for a in (i * 2 * math.pi / n for i in range(n))]
    hole = [p[:2] for p in oval(.37, .26, 0)]
    holed(m, "terrazzo", "#ffffff", outlined([(3.90, .42), (5.30, .42), (5.30, 1.13), (3.90, 1.13)]), hole, .78, .045, .006)
    # The basin is set in from below: the cut edge of the stone, a dark joint, and then white china all the way down.
    wave = lambda part, more=0: oval(.37 * part, .26 * part, .78 - deep * (1 + math.cos(math.pi * part)) / 2 + more)
    china = lofted(m, "enamel", "#eef3f4", [oval(.374, .264, .7797)] + [wave(p) for p in (.996, .985, .965, .94, .90, .85, .79, .72, .64, .55, .46, .37, .28, .20, .13)] + [oval(.040, .040, .78 - deep - .0002)], close=True)
    # White on white shows no shape from above: its sides are a shade darker, most of all the one the window is behind.
    tint = china.data.color_attributes["Tint"].data
    for corner in china.data.loops:
        p = china.matrix_world @ china.data.vertices[corner.vertex_index].co
        x, y = (p.x - at(4.84, 0)[0]) / .37, (p.y - at(0, .78)[1]) / .26
        part = min(1, math.hypot(x, y))
        shade = .90 - .20 * (1 - part) - math.sin(math.pi * part) ** 1.5 * (.26 + .24 * y / max(part, .01) - .10 * x / max(part, .01))
        tint[corner.index].color = (*(c * shade for c in tint[corner.index].color[:3]), 1)
    # The waste: a chrome dish with a cross in it, over the dark.
    low = .78 - deep
    m.turned("matte", "#1f282d", [(0, 0), (.030, 0)], at(4.84, .78, low + .0004), sides=28)
    m.turned("chrome", "#dfe5e7", [(.043, .0002), (.041, .0022), (.034, .0022), (.029, .0006)], at(4.84, .78, low), sides=32)
    for k in range(3):
        m.box("chrome", "#dfe5e7", (.060, .0050, .0016), at(4.84, .78, low + .0004), 0, turn=(0, 0, k * math.pi / 3))
    # The overflow, high on the wall at the back.
    part = .84
    with m.moved(at(4.84, .78 - .26 * part, .78 - deep * (1 + math.cos(math.pi * part)) / 2 + .0012), 0, 0):
        tilt = -math.atan(deep * math.pi / 2 * math.sin(math.pi * part) / .26)
        m.turned("chrome", "#dfe5e7", [(.019, 0), (.018, .0022), (.012, .0022), (.0115, .0004)], turn=(tilt, 0, 0), sides=24)
        m.turned("matte", "#1f282d", [(0, .0004), (.0120, .0004)], turn=(tilt, 0, 0), sides=20)
    # What the top rests on.
    m.box("paintwork", "#5b8fb9", (.86, .62, .06), at(4.85, .775, .620), .004)
    for x, y in ((3.96, 1.07), (6.14, 1.07)):
        m.turned("paintwork", "#5b8fb9", [(0, 0), (.016, 0), (.026, .10), (.026, .70), (0, .70)], at(x, y, 0), sides=16)
    # The way up to the shelf: seven boards.
    a, b = Vector(at(5.30, .775, .78)), Vector(at(5.68, .775, .88))
    run = b - a
    with m.moved((a + b) / 2, 0, math.atan2(run.z, run.x)):
        for k in range(7):
            m.box("teak", making.toned(TEAK, .92 + .14 * chance.random()), (run.length + .004, .0975, .020), (0, (k - 3) * .1014, -.020), .003, steps=2)


def shelf():
    m = maker("Shelf", "vanity")
    for k in range(3):                                                    # three long painted boards, and the end where they turn
        slab(m, "paintwork", ("#cfe6ea", "#d8ecee", "#c8e1e7")[k], 2.95, k * .14 + (.001 if k else 0), 6.20, (k + 1) * .14 - .001, SHELF, .05, .003, steps=2)
    for k in range(5):
        slab(m, "paintwork", ("#d8ecee", "#c8e1e7")[k % 2], 5.68 + k * .104 + .001, .421, 5.68 + (k + 1) * .104 - .001, 1.13, SHELF, .05, .003, steps=2)
    # The board under its front edge, from the toilet along the plank, the basin and the ramp: no gap to slip through.
    slab(m, "paintwork", "#a9cfd6", 2.98, .34, 3.899, .419, .864, .424, .003)
    slab(m, "paintwork", "#a9cfd6", 3.90, .34, 5.68, .419, .864, .105, .003)
    slab(m, "tiles", "#4fa9b3", 3.0, .0, 5.0, .05, .91, .03, .006, steps=2)
    # The mirror over it.
    slab(m, "teak", TEAK, 3.62, .002, 5.62, .022, 1.94, .90, .006, steps=2)
    # What the glass shows from where the game looks down: the shelf at its own foot, drawn out tall, with its joint and its arrows.
    # The way to the camera is always the same, so each spot of the shelf has one place in the glass.
    glass = .0235
    shown = lambda x, y: (x + y + glass, SHELF + (y + glass) * 3.886)
    joint = shown(0, .14)[1]
    for z0, z1, colour in ((1.08, joint - .004, "#bfd9de"), (joint - .004, joint + .004, "#7f9aa1"), (joint + .004, 1.90, "#c9e0e4")):
        m.sheet("gloss", colour, [at(3.66, glass, z0), at(5.58, glass, z0), at(5.58, glass, z1), at(3.66, glass, z1)])
    for tip, way in arrows():
        if tip.y > .3 or tip.z < SHELF - .02:
            continue
        for a, b in arrow(tip.xy, way):
            across = Vector((a.y - b.y, b.x - a.x)).normalized() * 4.5 * U
            flat = [shown(*p) for p in (a - across, b - across, b + across, a + across)]
            if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(flat, flat[1:] + flat[:1])) < 0:        # it faces the room
                flat.reverse()
            if all(3.68 < px < 5.56 and 1.10 < z < 1.88 for px, z in flat):
                m.sheet("gloss", "#dc7a62", [at(px, glass + .0008, z) for px, z in flat])


def basin_tap():
    """It comes out of the front of the shelf, over the basin: nothing of it stands where cars drive."""
    m = maker("Tap", "vanity")
    steel = "#f1f4f5"
    line = making.curved([Vector(at(4.84, *p)) for p in ((.41, .846), (.47, .856), (.55, .905), (.63, .936), (.70, .940), (.755, .926), (.772, .900))], 5)
    m.hose("chrome", steel, line, .0165, 20)
    m.turned("chrome", steel, [(.0165, .012), (.0195, .012), (.0195, 0), (.0150, 0), (.0140, .004)], at(4.84, .7735, .888), sides=24)   # where the water comes out
    m.turned("matte", "#2b3439", [(0, 0), (.0150, 0)], at(4.84, .7735, .8905), (math.pi, 0, 0), sides=20)
    m.turned("chrome", steel, [(0, 0), (.036, 0), (.035, .005), (.026, .010), (.019, .020), (0, .020)], at(4.84, .419, .846), making.FRONT, 32)
    for side, dot in ((-1, "#d9483f"), (1, "#3b78c9")):                   # cross-head taps, hot and cold
        x = 4.84 + side * .15
        m.turned("chrome", steel, [(0, 0), (.030, 0), (.029, .005), (.020, .010), (.013, .018), (.013, .034), (.017, .038), (.017, .050), (.012, .055), (0, .055)], at(x, .419, .838), making.FRONT, 28)
        for k in range(4):
            t = k * math.pi / 2 + .5
            tip = at(x + .038 * math.cos(t), .462, .838 + .038 * math.sin(t))
            m.rod("chrome", steel, at(x, .462, .838), tip, .0060, 10)
            m.pebble("chrome", steel, (.017, .017, .017), (tip[0], tip[1], tip[2] - .0085), 0, cuts=3)
        m.turned("gloss", dot, [(0, 0), (.0095, 0), (.0080, .0030), (0, .0035)], at(x, .474, .838), making.FRONT, 16)


# ------------------------------------------------------------------ the shower
def shower():
    m = maker("Shower")
    x0, y0, x1, y1 = .78, 3.72, 1.44, 4.02
    m.sheet("enamel", "#eaf1f3", [at(x0, y0, .0014), at(x1, y0, .0014), at(x1, y1, .0014), at(x0, y1, .0014)])
    for k in range(9):                                                    # grooves that lead to the drain
        y = y0 + .03 + k * .03
        lies(m, "satin", "#b9cdd3", [(x0 + .03, y - .0022), (x1 - .03, y - .0022), (x1 - .03, y + .0022), (x0 + .03, y + .0022)], .0018)
    # A rolled lip on every side, low enough to drive over, so that it is a tray and not a sheet.
    # The two ends fit between the long sides: where two pieces share a corner they shade each other black.
    for a, b, long in (((x0, y0), (x1, y0), 1), ((x1, y0), (x1, y1), -1), ((x0, y1), (x1, y1), 1), ((x0, y0), (x0, y1), -1)):
        slab(m, "enamel", "#f4f8f9", a[0] - .009, a[1] - .009 * long, b[0] + .009, b[1] + .009 * long, .0052, .0052, .0045, steps=3)
    m.turned("chrome", "#d5dbde", [(.038, .0016), (.036, .0030), (.031, .0032), (.029, .0022), (0, .0022)], at(1.11, 3.87, 0), sides=32)
    for k in range(6):                                                    # its holes
        t = k * math.pi / 3
        m.turned("matte", "#2b3439", [(0, .0024), (.0062, .0024)], at(1.11 + .0185 * math.cos(t), 3.87 + .0185 * math.sin(t), 0), sides=12)
    m.turned("matte", "#2b3439", [(0, .0024), (.0062, .0024)], at(1.11, 3.87, 0), sides=12)
    for k in range(3):
        slab(m, "teak", making.toned(TEAK, .94 + .08 * k), x0, 4.02 + k * .0372, x1, 4.02 + k * .0372 + .0335, .006, .006, .0012)
    # A shower on a stand, behind the tray: a valve, a rail, and an arm that hangs its head over the edge,
    # aimed along the tray: that is the way its water washes cars.
    m.turned("chrome", "#e4e8ea", [(0, 0), (.070, 0), (.066, .010), (.020, .016), (0, .016)], at(1.44, 3.50, 0), sides=28)
    m.hose("chrome", "#e8ecee", making.curved([Vector(at(*p)) for p in ((1.44, 3.50, .01), (1.44, 3.50, .20), (1.44, 3.50, .42), (1.439, 3.515, .50), (1.434, 3.56, .535), (1.424, 3.62, .525), (1.408, 3.67, .495), (1.392, 3.692, .466))], 4), .0115, 14)
    m.box("chrome", "#e8ecee", (.10, .036, .040), at(1.44, 3.50, .10), .010, steps=2)
    for s, c in ((-1, "#d9483f"), (1, "#3b78c9")):
        m.rod("chrome", "#e8ecee", at(1.44 + s * .05, 3.50, .12), at(1.44 + s * .085, 3.50, .12), .015, 16)
        m.rod("gloss", c, at(1.44 + s * .085, 3.50, .12), at(1.44 + s * .089, 3.50, .12), .010, 12)
    aim = Vector((.62, .22, .75)).to_track_quat("Z", "Y").to_euler()       # its back; the water leaves the other way
    m.turned("chrome", "#e8ecee", [(.056, 0), (.063, .003), (.063, .009), (.050, .015), (.018, .022), (.014, .030), (0, .030)], at(1.37, 3.70, .435), aim, sides=32)


# ------------------------------------------------------------------ round the edge of the room
def slipper(m, spot, turn, colour):
    with m.moved(spot, turn):
        sole = [(.125 * math.cos(t) * (1 + .06 * math.cos(t)), .047 * math.sin(t) * (1 + .22 * math.cos(t))) for t in (k * math.pi / 14 for k in range(28))]
        m.cut("terry", "#fbe9dc", sole, .020, soft=.004)
        m.pebble("terry", colour, (.135, .100, .062), (.055, 0, .012), .35, cuts=6)


def left_wall():
    m = maker("Rail")
    # A rail with two towels over it.
    for y in (3.05, 4.05):
        m.rod("chrome", "#e8ecee", at(0, y, .62), at(.070, y, .62), .012, 14)
    m.rod("chrome", "#e8ecee", at(.066, 3.0, .62), at(.066, 4.1, .62), .010, 14)
    for y, wide, colour, low in ((3.30, .34, "#8fb7dc", .20), (3.77, .32, "#f7d98a", .28)):
        m.box("terry", colour, (.012, wide, .62 - low), at(.082, y, low), .005)
        m.box("terry", colour, (.012, wide, .30), at(.050, y, .33), .005)
        m.box("terry", colour, (.046, wide, .014), at(.066, y, .622), .006, steps=2)
        m.box("terry", WHITE, (.0125, wide + .001, .03), at(.0825, y, low + .05), .005)
    # Hooks, a back brush and a robe's belt.
    for y in (4.45, 4.62, 4.79):
        m.turned("chrome", "#e8ecee", [(0, 0), (.020, 0), (.018, .006), (.007, .010), (.007, .034), (.013, .038), (0, .044)], at(0, y, .80), making.RIGHT, 16)
    m.rod("teak", TEAK, at(.036, 4.62, .42), at(.036, 4.62, .79), .010, 12)
    m.pebble("teak", TEAK, (.05, .08, .13), at(.036, 4.62, .30), .4)
    m.box("terry", "#f4b3bd", (.05, .20, .52), at(.045, 4.80, .27), .02, steps=2)


def scenery():
    """Beyond the track, to the right and in front: what a car never reaches, so that the room does not just stop."""
    m = maker("Scenery")
    with m.moved(at(6.86, 1.15, 0)):
        wicker(m, .56, .56, .34, "#e2c08c", corner=.25)
        for i, c in enumerate((WHITE, CORAL, "#8fb7dc", "#f7d98a", TEAL, WHITE, "#f4b3bd")):
            m.pebble("terry", c, (.26, .22, .12), (.13 * math.cos(i * 2.4), .13 * math.sin(i * 2.4), .27), .3, turn=(0, 0, i * 1.1), cuts=3)
    slipper(m, at(6.72, 2.30, 0), 1.9, "#ee7a62")
    slipper(m, at(6.92, 2.36, 0), 1.6, "#ee7a62")
    for x, y, size in ((6.85, 3.25, 1.0), (6.95, 4.62, 1.2)):
        m.turned("enamel", TEAL if size > 1.1 else "#f6c445", [(0, 0), (.085 * size, 0), (.115 * size, .15 * size), (.125 * size, .15 * size), (.125 * size, .175 * size), (.108 * size, .175 * size), (.108 * size, .155 * size)], at(x, y, 0), sides=32)
        m.turned("matte", "#4a3426", [(0, .158 * size), (.108 * size, .158 * size)], at(x, y, 0), sides=24)
        fern(m, *at(x, y, .155 * size), 26, .34 * size)
    # A broad rug in front, a stool-high pile of towels and a ball.
    for k, c in enumerate(("#f4b3bd", "#fbf3e2", "#8fb7dc", "#fbf3e2", "#f7d98a", "#fbf3e2", "#a9d6d3", "#fbf3e2", "#f4b3bd")):
        slab(m, "terry", c, 1.75 + k * .20, 5.48, 1.95 + k * .20, 6.35, .012, .012, .004)
    folded(m, *at(4.45, 5.72, 0), .46, .34, .20, (CORAL, WHITE, TEAL, "#f7d98a", WHITE))
    m.turned("satin", "#ee7a62", [(0, 0)] + [(.12 * math.sin(t), .12 - .12 * math.cos(t)) for t in (math.pi * q / 12 for q in range(1, 12))] + [(0, .24)], at(5.35, 5.78, 0), sides=28)
    m.turned("satin", "#fdfdfb", [(.1205 * math.sin(t), .12 - .1205 * math.cos(t)) for t in (1.25, 1.42, 1.72, 1.89)], at(5.35, 5.78, 0), sides=28)
    folded(m, *at(.85, 5.75, 0), .40, .40, .15, ("#8fb7dc", WHITE, "#8fb7dc", CORAL))
    duck(m, at(1.32, 5.62, 0), 2.1, turn=.8)


# ------------------------------------------------------------------ what floats, each round its own middle
def ball(m, material, colour, r, spot, sides=20):
    m.turned(material, colour, [(r * math.sin(k * math.pi / 10), -r * math.cos(k * math.pi / 10)) for k in range(11)], spot, sides=sides)


def drop(m, colour, long, wide, spot, turn, high=.0014):
    """A flat leaf shape, round at one end and pointed at the other: a wing or a fin that wheels roll over."""
    spots = [(-long * math.cos(t), wide * math.sin(t) * (1.35 - .65 * t / math.pi)) for t in (k * math.pi / 14 for k in range(15))]
    spots += [(x, -y) for x, y in spots[-2:0:-1]]
    m.cut("gloss", colour, [(spot[0] + x * math.cos(turn) - y * math.sin(turn), spot[1] + x * math.sin(turn) + y * math.cos(turn)) for x, y in spots], high, (0, 0, -.0004), soft=.0004)


def floats():
    """Four bath toys: a rubber duck, a turtle, a fish and a whale. Each has a broad flat back for cars to bounce off. Heads, tails and
    flippers stand to the sides of the way across, clear of the wheels. The game bobs, tips and sinks them, so they are not in the bake."""
    out, turned = [], lambda a, r, z=0.0: (r * math.cos(a), r * math.sin(a), z)
    for i, f in enumerate(data["hazards"]["pads"]):
        m, r = Maker(f"Bath toy {i}", None), f["radius"] * U * 1.04
        out.append(m)

        def body(colour, shape=lambda a: (math.cos(a), math.sin(a)), low=None):
            """A fat hollow toy, flat on top, from its belly in the water up to its back."""
            steps = ((.52, -.080), (.82, -.066), (.96, -.046), (1, -.028), (.985, -.014), (.95, -.0055), (.905, -.0012), (.87, 0))
            ring = lambda k, z: [(k * r * x, k * r * y, z) for x, y in (shape(q * 2 * math.pi / 48) for q in range(48))]
            lofted(m, "gloss", low or colour, [ring(k, z) for k, z in steps[:4]])
            lofted(m, "gloss", colour, [ring(k, z) for k, z in steps[3:]], close=True)

        def eye(x, y, z, size=.016, white=True):
            if white:
                ball(m, "gloss", "#fdfdf8", size, (x, y, z))
            aim = Vector((.24, -.24, .94)) * size * (.62 if white else 0)          # it looks up at the player
            ball(m, "gloss", "#1b1d22", size * (.62 if white else 1), (x + aim.x, y + aim.y, z + aim.z))
            aim = Vector((.24, -.24, .94)) * size * (1.12 if white else .8)
            ball(m, "satin", "#ffffff", size * .24, (x + aim.x + size * .12, y + aim.y + size * .16, z + aim.z))

        if i == 0:                                                        # the duck, its head to the back of the bath
            yellow, deep = "#ffd22e", "#f5b81c"
            body(yellow, lambda a: (math.cos(a) * (1 - .10 * max(0, -math.sin(a)) ** 3), math.sin(a) * (1.05 if math.sin(a) < 0 else 1)))
            m.pebble("gloss", yellow, (.062, .070, .040), (0, -.128, -.022), .1, turn=(.55, 0, 0), cuts=5)          # its tail, turned up
            for side in (-1, 1):                                          # wings, folded flat against its sides
                drop(m, deep, .064, .021, (side * .066, -.010), -math.pi / 2 - side * .10)
                drop(m, yellow, .050, .013, (side * .066, -.004), -math.pi / 2 - side * .10, .0020)
            ball(m, "gloss", yellow, .054, (0, .152, .022))
            m.pebble("gloss", "#f47a20", (.056, .044, .014), (0, .203, .020), .2, cuts=4)
            m.pebble("gloss", "#e2641a", (.046, .036, .010), (0, .200, .012), .2, cuts=4)
            for side in (-1, 1):
                eye(side * .025, .178, .056, .0115, white=False)
            m.hose("gloss", yellow, [Vector(p) for p in ((0, .146, .072), (.004, .134, .084), (-.002, .120, .086))], (.008, .006, .002), 6)      # a curl
        elif i == 1:                                                      # the turtle, its head to the front
            shell, scute, skin_, dark = "#3fa65a", "#7ccf6b", "#b7dd6a", "#2c7f48"
            for a, long in ((.62, .092), (math.pi - .62, .092), (-.74, .100), (math.pi + .74, .100)):                       # flippers
                x, y, _ = turned(a, r * 1.10)
                m.pebble("gloss", skin_, (long, .050, .018), (x, y, -.046), .2, turn=(0, 0, a + (.35 if math.cos(a) * math.sin(a) > 0 else -.35)), cuts=5)
            m.pebble("gloss", skin_, (.030, .052, .016), (0, .142, -.040), .1, cuts=4)                                      # its tail
            m.pebble("gloss", skin_, (.070, .092, .056), (0, -.158, -.034), .15, cuts=6)
            for side in (-1, 1):
                eye(side * .023, -.176, .014, .0135)
            m.hose("gloss", "#6f9a3a", [Vector((.021 * math.sin(t), -.196 - .007 * math.cos(t), -.004)) for t in (-1.1, -.55, 0, .55, 1.1)], .0018, 5)
            body(shell, low=dark)
            m.hose("gloss", dark, [Vector(turned(k * 2 * math.pi / 40, r * .955, -.0052)) for k in range(40)], .0050, 8, closed=True)
            tile = lambda x, y, size, spin: m.cut("gloss", scute, [(x + size * math.cos(spin + k * math.pi / 3), y + size * math.sin(spin + k * math.pi / 3)) for k in range(6)], .0014, (0, 0, -.0004), soft=.0005)
            tile(0, 0, .036, 0)
            for k in range(6):
                a = math.pi / 6 + k * math.pi / 3
                tile(.0695 * math.cos(a), .0695 * math.sin(a), .0345, 0)
        elif i == 2:                                                      # the fish lies on its side, its mouth to the back
            orange, light, fin = "#ff7a3c", "#fff4e4", "#ffb23f"
            taper = lambda a: (math.cos(a) * (1 - .10 * math.sin(a) ** 4), math.sin(a) * (1.10 if math.sin(a) > 0 else 1.04))
            m.cut("gloss", fin, [(.012, -.104), (.030, -.128), (.076, -.186), (.068, -.200), (.020, -.180), (0, -.170), (-.020, -.180), (-.068, -.200), (-.076, -.186), (-.030, -.128), (-.012, -.104)], .018, (0, 0, -.030), soft=.006)
            for side, y0, y1 in ((-1, .050, -.070), (1, .030, -.050)):    # the fins along its back and its belly
                m.cut("gloss", fin, [(side * .100, y0), (side * .130, y0 - .022), (side * .142, (y0 + y1) / 2 - .012), (side * .130, y1 - .004), (side * .096, y1)][::side], .016, (0, 0, -.034), soft=.005)
            body(orange, taper)
            for y, half in ((.052, .010), (-.030, .011)):                  # two white bands round it
                edge = lambda v: .9 * r * math.sqrt(max(0, 1 - (v / r / 1.02) ** 2))
                spots = [(edge(y + d) * k + .0, y + d + .010 * (1 - k * k)) for d, ks in ((half, (1, .5, 0, -.5, -1)), (-half, (-1, -.5, 0, .5, 1))) for k in ks]
                m.cut("gloss", light, spots, .0012, (0, 0, -.0005), soft=.0004)
            for y in (-.066, -.084):                                       # ribs in its tail end
                m.hose("gloss", "#e8602a", [Vector((x, y - .010 * (1 - (x / .05) ** 2), .0002)) for x in (-.046, -.023, 0, .023, .046)], .0017, 5)
            drop(m, fin, .026, .014, (-.002, .008), -math.pi / 2, .0016)                                                    # the fin on its side
            eye(-.036, .101, -.006, .0170)
            m.pebble("gloss", "#ffa070", (.040, .022, .018), (0, .134, -.030), .1, cuts=4)                                  # its lips
        else:                                                             # the whale, its face to the front. The game adds its spout.
            blue, pale, deep = "#3f8fd6", "#dff0fb", "#2f72b4"
            for side in (-1, 1):                                          # flukes, held up out of the water
                m.pebble("gloss", blue, (.094, .046, .018), (side * .040, .196, .010), .15, turn=(.25, -side * .22, side * .50), cuts=6)
                m.pebble("gloss", deep, (.070, .042, .016), (side * r * 1.03, -.030, -.044), .2, turn=(0, 0, side * -.5), cuts=5)
            m.hose("gloss", blue, [Vector(p) for p in ((0, .080, -.050), (0, .112, -.044), (0, .138, -.030), (0, .162, -.010), (0, .184, .010))], (.044, .040, .032, .023, .018), 16)
            body(blue, lambda a: (math.cos(a) * (1.02 if math.sin(a) < 0 else 1 - .10 * math.sin(a) ** 2), math.sin(a) * (1.24 if math.sin(a) < 0 else 1)), low=pale)
            for side in (-1, 1):
                eye(side * .074, -.112, -.006, .0145)
            m.hose("gloss", deep, [Vector((.050 * math.sin(t), -.100 - .048 * math.cos(t), -.0065 - .006 * math.cos(t))) for t in (k * .22 for k in range(-5, 6))], .0022, 5)     # a smile
            m.turned("gloss", deep, [(.0135, -.002), (.0125, .0032), (.0085, .0036), (.0070, .0008)], (0, -.108, 0), sides=18)
            m.turned("matte", "#173a5e", [(0, .0008), (.0072, .0008)], (0, -.108, 0), sides=16)
    m = Maker("Duck", None)                                               # its middle is where the water comes up to
    duck(m, (0, 0, -.012), cuts=5)
    out.append(m)
    return out


def moving():
    """What the hazards move, each in its own space: src/bathroom/hazard-render.ts says where its middle goes."""
    spec, out = data["hazards"], []

    def new(name):
        m = Maker(name, None)
        out.append(m)
        return m
    m = new("Flush handle")                                               # its pivot is where it turns
    m.pebble("chrome", "#e8ecee", (.030, .030, .020), (0, 0, -.010), .3, cuts=4)
    m.rod("chrome", "#e8ecee", (0, 0, 0), (.075, 0, 0), .0065, 12)
    m.pebble("gloss", "#e5402f", (.040, .024, .020), (.088, 0, -.010), .2, cuts=4)

    # Water from the tap: it hangs from its own top, twisted a little, and spreads where it lands. The game turns it.
    m = new("Tap water")
    drop = .888 - (.78 - .07) - .010
    rings = []
    for k in range(17):
        d = k / 16
        r = .0125 - .0035 * d ** .5 + .013 * max(0, d - .90) / .10
        rings.append([(r * (1 + .16 * math.cos(3 * a + d * 5)) * math.cos(a), r * (1 + .16 * math.cos(3 * a + d * 5)) * math.sin(a), -drop * d) for a in (2 * math.pi * q / 18 for q in range(18))])
    lofted(m, "gloss", "#7cc4e8", rings[::-1])
    for k in range(3):                                                    # light running down its folds
        m.hose("gloss", "#f4fbff", [Vector((.0118 * (1 - .28 * d) * math.cos(k * 2.09 - d * 1.67), .0118 * (1 - .28 * d) * math.sin(k * 2.09 - d * 1.67), -drop * d)) for d in (q / 10 * .9 for q in range(11))], .0022, 5)

    # The toothbrush lies on its side, its head to the left, where cars come from. Its middle is where it touches the counter.
    b = spec["brush"]
    long, fat = b["half"] * U, b["radius"] * U
    m = new("Toothbrush")
    lay = (0, -math.pi / 2, 0)                                            # what is turned upright points to the left
    with m.moved((long, 0, fat), 0):
        m.turned("satin", "#fbfbf8", [(0, 0), (fat * .80, .001), (fat * .97, .006), (fat, .020), (fat * .95, .070), (fat * .80, .098), (fat * .42, .112), (.0052, .120), (.0044, .146), (0, .147)], (0, 0, 0), lay, sides=28)
        m.turned("satin", "#3aa7d8", [(fat * .99, .0035), (fat * 1.015, .008), (fat * 1.02, .018), (fat * .99, .0185)], (0, 0, 0), lay, sides=28)
        m.turned("chrome", "#dfe5e8", [(fat * .74, .1005), (fat * .72, .1035), (fat * .60, .1050)], (0, 0, 0), lay, sides=28)
    m.pebble("raft", "#3aa7d8", (.052, .013, .006), (long - .050, 0, 2 * fat - .0030), .3, cuts=4)    # the soft grip and its button
    m.pebble("gloss", "#f4f7f8", (.013, .009, .005), (long - .062, 0, 2 * fat - .0002), .3, cuts=3)
    head = -long + .010
    m.pebble("satin", "#fbfbf8", (.034, .015, .010), (head, 0, fat - .005), .35, cuts=4)
    for i in range(7):
        for k in range(4):                                                # its bristles point to the front of the counter
            paint = "#3aa7d8" if i in (0, 6) else "#8fe0c8" if (i + k) % 2 else "#ffffff"
            x, z = head + (i - 3) * .0042, fat + (k - 1.5) * .0030
            m.rod("satin", paint, (x, -.005, z), (x, -.0195 - .0012 * (i % 2), z), .0018, 4)

    r = spec["shaver"]["radius"] * U
    # An electric shaver standing on its charger, heads up: three round cutters in a triangle, as they really are.
    m = new("Shaver")
    three = [(r * .44 * math.cos(a), r * .44 * math.sin(a)) for a in (math.pi / 2 + k * 2 * math.pi / 3 for k in range(3))]
    m.turned("satin", "#e9eef0", [(0, 0), (r * .98, 0), (r, .003), (r * .97, .010), (r * .80, .013), (0, .013)], sides=40)
    m.turned("satin", "#27394b", [(r * .70, .012), (r * .76, .024), (r * .80, .040), (r * .86, .050), (r * .84, .056), (0, .057)], sides=40)
    m.turned("satin", "#ff8b5e", [(r * .775, .030), (r * .805, .031), (r * .820, .037), (r * .795, .038)], sides=40)
    for x, y in three:
        m.turned("satin", "#141d27", [(0, .052), (r * .40, .052), (r * .40, .061), (r * .37, .0635), (0, .0635)], (x, y, 0), sides=28)
        m.turned("chrome", "#eef2f3", [(r * .345, .0630), (r * .335, .0665), (r * .27, .0680), (r * .24, .0660), (r * .22, .0640)], (x, y, 0), sides=32)
        m.turned("steel", "#8f999e", [(0, .0642), (r * .23, .0642)], (x, y, 0), sides=24)
    m.turned("chrome", "#cfd6d9", [(0, .057), (r * .10, .057), (r * .09, .062), (0, .063)], sides=16)
    m = new("Shaver head")                                                # the cutter inside each ring: it spins
    m.turned("chrome", "#f2f5f6", [(r * .09, 0), (r * .085, .0022), (0, .0026)], (0, 0, .0650), sides=16)
    for k in range(9):
        t = k * 2 * math.pi / 9
        m.box("steel", "#3c464c", (r * .13, .0014, .0006), (r * .15 * math.cos(t), r * .15 * math.sin(t), .0645), 0, turn=(0, 0, t + .5))

    s = spec["scales"]
    w, d = 2 * s["halfX"] * U, 2 * s["halfY"] * U
    m = new("Scales")                                                     # its middle is its top
    m.box("gloss", "#5fc3cc", (w, d, .0073), (0, 0, -.0073), .002, steps=2, corner=.02)
    for k in (-1, 1):
        m.box("raft", "#f8efdc", (w * .86, d * .22, .0006), (0, k * d * .30, 0), 0)
    m.turned("chrome", "#e4e8ea", [(.050, 0), (.049, .0008), (.045, .0008)], (-w * .175, 0, 0), sides=32)
    m.turned("satin", "#fffdf6", [(0, .0005), (.045, .0005)], (-w * .175, 0, 0), sides=32)
    for k in range(20):
        a = k * math.pi / 10
        m.box("matte", "#33383f", (.0075 if k % 5 == 0 else .0045, .0012, .0004), (-w * .175 + .038 * math.cos(a), .038 * math.sin(a), .0007), 0, turn=(0, 0, a))
    m = new("Needle")
    m.cut("satin", "#e5402f", [(-.008, -.0022), (.034, -.0006), (.034, .0006), (-.008, .0022)], .0010, (0, 0, .0014))
    m.turned("satin", "#e5402f", [(0, 0), (.0045, 0), (.0040, .0022), (0, .0024)], (0, 0, .0012), sides=14)

    # The toothpaste: a tube about half used, flat at its crimp and round at its shoulder, dented where it was squeezed. The game builds
    # the paste itself (src/bathroom/toothpaste.ts), out of the nozzle.
    s = {k: v if k == "heading" else v * U for k, v in spec["paste"]["tube"].items()}
    half, back, front, neck, high = (s[k] for k in ("half", "back", "front", "neck", "high"))
    m = new("Toothpaste tube")
    ease = lambda t: t * t * (3 - 2 * t)
    def skin(u, a):
        """A spot on its skin: u from the crimp to the shoulder, a round it, 0 to pi over the top from right to left."""
        side, up = math.cos(a), math.sin(a)
        wide = back + (front - back) * ease(u)
        tall = .0026 + (high - .0026) * (1 - (1 - u) ** 1.7) * (1 - .10 * math.exp(-((u - .42) / .16) ** 2))
        # Sagging on the counter it is flatter underneath.
        x, y, z = 2 * half * (u - .5), wide * side, tall * (.44 + .56 * up if up > 0 else .44 * (1 - abs(up) ** .7))
        if up > 0:
            hollow = .0135 * math.exp(-((u - .40) / .105) ** 2 - ((side - .24) / .34) ** 2) + .0095 * math.exp(-((u - .63) / .075) ** 2 - ((side + .42) / .26) ** 2)
            rumple = noise.noise(Vector((u * 7, side * 2.4, 3.1)))
            fold = .0019 * math.exp(-u * 4.2) * math.sin(side * 19 + 5 * u + 2.2 * rumple) * min(1, u * 14)
            crease = -.0034 * math.exp(-((u - .27 - .10 * side + .02 * rumple) / .013) ** 2) - .0030 * math.exp(-((u - .87 + .05 * side) / .011) ** 2) * (side > -.3) * min(1, (side + .3) * 4)
            z += up ** .8 * (-hollow + fold + crease + .0007 * rumple * math.sin(math.pi * u))
        return Vector((x, y, max(0, z)))
    def over(u, y):
        """The top of it, this far to one side of its middle."""
        wide = back + (front - back) * ease(u)
        return skin(u, math.acos(max(-1, min(1, y / wide))))
    def patch(material, colour, u0, u1, a0, a1, lift=0.0, n=20, k=16, bend=lambda u: 0):
        bm = bmesh.new()
        grid = []
        for i in range(n + 1):
            u = u0 + (u1 - u0) * i / n
            grid.append([bm.verts.new(skin(u, a0 + (a1 - a0) * q / k + bend(u)) + Vector((0, 0, lift))) for q in range(k + 1)])
        for i in range(n):
            for q in range(k):
                bm.faces.new((grid[i][q], grid[i][q + 1], grid[i + 1][q + 1], grid[i + 1][q]))
        bm.normal_update()
        m.add(bm, material, colour, as_drawn=True)
    patch("laminate", "#1597a5", 0, 1, -.35, math.pi + .35, 0, 92, 44)
    # Its print: a white panel swelling towards the shoulder, a red line under it and a mint one over it.
    sway = lambda u: .10 * math.sin(u * 2.6 + .4)
    patch("laminate", "#c6d0d0", .13, 1, .86, 2.16, .0012, 64, 26, sway)
    patch("laminate", "#e23d45", .13, 1, 2.22, 2.40, .0012, 64, 4, sway)
    patch("laminate", "#8ee6d6", .13, 1, .70, .80, .0012, 64, 2, sway)
    def printed(words, tall, u, y, colour, long):
        """Lettering that lies on the skin."""
        o = m.text("laminate", colour, words, tall, (0, 0, 0), wide=long)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        for _ in range(4):
            bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .0032], cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        lie = m.at.inverted() @ o.matrix_world
        for v in bm.verts:
            q = lie @ v.co
            v.co = over(u + q.x / (2 * half), y + q.y) + Vector((0, 0, .0021))
        bm.normal_update()
        for f in bm.faces:
            f.smooth = True
            if f.normal.z < 0:
                f.normal_flip()
        bm.to_mesh(o.data)
        bm.free()
        o.matrix_world = m.at.copy()
    printed("MINT", .030, .56, .003, "#0f8f98", .105)
    printed("FRESH  &  BRIGHT", .0058, .56, -.0195, "#e23d45", .080)
    # The crimp: folded over once and pressed into ridges.
    m.box("laminate", "#dfe8ea", (.013, 2 * back + .003, .0036), (-half + .0005, 0, 0), .0009, steps=2)
    for q in range(6):
        m.box("satin", "#b9c7cb", (.0008, 2 * back, .0007), (-half - .0042 + q * .0019, 0, .0034), 0)
    # Its shoulder is moulded: from the skin's own shape in to a round neck with a thread.
    around, middle = [i * 2 * math.pi / 44 for i in range(44)], .0128
    rings = []
    for far, share in ((0, 0), (.0022, .03), (.0050, .16), (.0085, .52), (.0110, .82), (.0125, .96), (.0132, 1)):
        ring = []
        for a in around:
            p, r = skin(1, a), .0112
            c = Vector((p.x, r * math.cos(a), middle + r * math.sin(a)))
            q = p.lerp(c, share)
            ring.append(Vector((half + far, q.y, max(.0002, q.z))))
        rings.append(ring)
    lofted(m, "satin", "#f4f7f7", rings, close=True)
    upright = (0, math.pi / 2, 0)
    m.turned("satin", "#f4f7f7", [(.0088, .010), (.0088, neck - .0012), (.0080, neck), (.0056, neck), (.0052, neck - .003)], (half, 0, middle), upright, sides=36)
    m.hose("satin", "#e6ecee", [Vector((half + .0148 + .0145 * t / 46, .0092 * math.cos(t * math.pi / 8), middle + .0092 * math.sin(t * math.pi / 8))) for t in range(47)], .0010, 6)
    m = new("Toothpaste cap")                                              # stands where somebody left it, ribbed all round
    r, tall = spec["paste"]["cap"]["radius"] * U, spec["paste"]["cap"]["high"] * U
    m.turned("satin", "#17a398", [(0, 0), (r * .97, 0), (r * .97, .002), (r * .86, tall - .003), (r * .80, tall - .0008), (r * .70, tall), (r * .60, tall - .0006), (0, tall - .0008)], sides=40)
    for q in range(28):
        a = q * math.pi / 14
        m.rod("satin", "#128a80", (r * .955 * math.cos(a), r * .955 * math.sin(a), .0025), (r * .865 * math.cos(a), r * .865 * math.sin(a), tall - .0042), .0007, 5)

    for name, paint in (("Ear bud", "#f0607f"), ("Ear bud blue", "#2f9fd6")):
        m = new(name)
        m.rod("matte", paint, (-.030, 0, .0021), (.030, 0, .0021), .0019, 6)
        for k in (-1, 1):
            m.pebble("matte", "#ffffff", (.017, .0060, .0052), (k * .028, 0, 0), .15, cuts=3)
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
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=76, export_lights=False, export_cameras=False)
    print(f"Things that float: {os.path.getsize(path) / 1e6:.2f} MB")
    for o in names:
        bpy.data.objects.remove(o)


# ------------------------------------------------------------------ build
def layout_mark():
    """Which layout the art was built from: test/bathroom.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "hazards")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
export_things([*floats(), *moving()])
if "--things" in office.ARGS:                                             # only what moves: no bake
    sys.exit()
for make in (walls, ground, window, sill, bath, taps, decks, ramps, flannels, foam, runner, hairbrush, toilet, paper_ramp, plank, vanity, basin_tap, shelf, shower, scenery, left_wall, edges, marks, road_tape):
    make()
for name, make in ISLANDS.items():
    for s in named(name):
        make(*own(s))
drawn = {"Floor", "Wall.back", "Wall.left", "Runner", "Puddle", "Shower tray", "Duckboard", "Hairbrush", "Hairbrush back", "Toilet-roll ramp", "Toilet front", "Toilet seat", "Toilet back", "Cistern panel",
         "Toilet base", "Plank", "Vanity top", "Basin", "Vanity", "Vanity ramp", "Raised end", "Tile ledge", "Shelf", "Shelf front", "Toothbrush head", "Towel", "Bath deck", "Bath end",
         "Bath side", "Bath mat", "Folded flannels", "Edge block", *ISLANDS}
weigh = {}
for o in bpy.data.objects:
    if o.type == "MESH":
        k = o.name.split(".")[0]
        weigh[k] = weigh.get(k, 0) + sum(len(p.vertices) - 2 for p in o.data.polygons)
print("Heaviest:", ", ".join(f"{k} {v}" for k, v in sorted(weigh.items(), key=lambda kv: -kv[1])[:22]))
assert not {s["n"] for s in shapes} - drawn, "not drawn: " + ", ".join({s["n"] for s in shapes} - drawn)
if "--save" in office.ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "bathroom.blend"), compress=True)
# Undersides that rest on the floor under the vanity would keep the light below from reaching it. Nobody sees them.
for o in bpy.data.objects:
    if o.type == "MESH" and o.get("group") == "vanity":
        bm = bmesh.new()
        bm.from_mesh(o.data)
        turn = o.matrix_world.to_3x3()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (turn @ f.normal).z < -.9 and all((o.matrix_world @ v.co).z < .006 for v in f.verts)], context="FACES")
        bm.to_mesh(o.data)
        bm.free()
def unseen(objects):
    """Drops what the game can never show, once the light is baked: the insides and backs of things. Its camera always looks down from
    the same side, so a small face stays if its middle or any spot along its rim has a clear way out towards some spot the camera may be at.
    The vanity fades when cars drive under it, so it hides nothing."""
    from mathutils.bvhtree import BVHTree
    main = Vector((.2418, -.2418, .9397)).normalized()
    side, up = main.orthogonal().normalized(), None
    up = main.cross(side)
    ways = [main] + [(main + (side * math.cos(t) + up * math.sin(t)) * lean).normalized() for lean, n in ((.30, 6), (.70, 10)) for t in (k * 2 * math.pi / n for k in range(n))]
    solid = [o for o in objects if not o.name.endswith("vanity") and o.name.startswith("room.")]
    trees = [BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()) for o in solid]
    # Whatever a look over the whole room lands on stays, however small the part that shows.
    def looked_at(tree):
        hit = set()
        for w in ways[:1] + ways[7::5]:
            for i in range(1150):
                for k in range(950):
                    p = Vector((-3.4 + i * .006, 2.8 - k * .006, 0))
                    found = tree.ray_cast(p + w * (2.6 / w.z), -w)[2]
                    if found is not None:
                        hit.add(found)
        return hit
    for o in objects:
        if not o.name.startswith("room."):
            continue
        clear = {i for i, slot in enumerate(o.data.materials) if slot and slot.name.split(".")[0] == "bubble"}     # hides nothing either
        bm = bmesh.new()
        bm.from_mesh(o.data)
        gone, glass = [], [f for f in bm.faces if f.material_index in clear]
        if glass and o in solid:                                                         # a tree without the see-through faces
            solids = bm.copy()
            solids.faces.ensure_lookup_table()
            bmesh.ops.delete(solids, geom=[f for f in solids.faces if f.material_index in clear], context="FACES")
            trees[solid.index(o)] = BVHTree.FromBMesh(solids)
            solids.free()
        bm.faces.ensure_lookup_table()
        seen = looked_at(BVHTree.FromBMesh(bm))
        for f in bm.faces:
            if f.index in seen:
                continue
            # Anything big may show through a gap between two of its corners: it stays.
            if max(e.calc_length() for e in f.edges) > .035:
                continue
            middle = f.calc_center_median()
            corners = [v.co.lerp(middle, .06) for v in f.verts]
            spots = [middle] + corners + [(p + q) / 2 for p, q in zip(corners, corners[1:] + corners[:1])]
            facing = [w for w in ways if f.normal.dot(w) > -.02]
            if not any(all(t.ray_cast(p + f.normal * .00012 + w * .00006, w, .6)[0] is None for t in trees) for w in facing for p in spots):
                gone.append(f)
        print(f"Never seen in {o.name}: {len(gone)} of {len(bm.faces)} faces")
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        bm.to_mesh(o.data)
        bm.free()


room, lying = office.join()
for o in lying:
    o.hide_render = True
print("Faces:", sum(len(o.data.polygons) for o in room + lying), flush=True)
office.pack_light(room)
# Two warm strips of light under the vanity, where the road goes through.
for x, z, size in ((5.74, .70, .80), (4.85, .60, .95)):
    strip = bpy.data.lights.new("Strip", "AREA")
    strip.shape, strip.size, strip.size_y, strip.energy, strip.color = "RECTANGLE", size, .55, 5, (1, .93, .82)
    under = bpy.data.objects.new("Strip", strip)
    under.location = at(x, .80, z)
    bpy.context.scene.collection.objects.link(under)
# And one inside each tall box under the vanity: once that fades, the floor it stands on is in view and must not look like a hole.
for s in shapes:
    if s["k"] == "box" and s.get("g") == "vanity" and s["z0"] < 1 and s["z1"] * U > .5:
        strip = bpy.data.lights.new("Inside", "AREA")
        strip.shape, strip.size, strip.size_y, strip.energy = "RECTANGLE", 2 * s["halfX"] * U * .85, 2 * s["halfY"] * U * .7, 1.2
        inside = bpy.data.objects.new("Inside", strip)
        inside.location = at(s["x"] * U + 3.2, s["y"] * U + 2.6, .40)
        bpy.context.scene.collection.objects.link(inside)
light, shadows = office.bake(room)
office.save_shade(shadows)
office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), np.maximum(light, .06))
office.lay_down(room, lying)
# The room all round, for reflections, seen from over the bath.
office.data = {**office.data, "hazards": {"cradle": {"x": (1.16 - 3.2) / U - .35 / U, "y": (.55 - 2.6) / U, "z": .62 / U}}}
if not office.QUICK or not os.path.exists(os.path.join(OUT, "bathroom-env.webp")):
    office.render_env()
unseen(room)
office.export(room)
for name in ("room.glb", "lightmap.webp", "shade.webp", "env.webp"):
    if os.path.exists(os.path.join(DRAFT, "office-" + name)):
        shutil.copy(os.path.join(DRAFT, "office-" + name), os.path.join(OUT, "bathroom-" + name))
# The shadow picture takes what the rest leaves: together they are never more than the Home Office, the biggest track there is.
MOST = 13.35e6
image = bpy.data.images.new("Shade", shadows.shape[1], shadows.shape[0], alpha=False)
image.colorspace_settings.is_data = True
grey = shadows[::-1, :, None]
image.pixels.foreach_set(np.concatenate([grey, grey, grey, np.ones_like(grey)], 2).astype(np.float32).ravel())
image.file_format, image.filepath_raw = "WEBP", os.path.join(OUT, "bathroom-shade.webp")
for quality in range(82, 58, -4):
    image.save(quality=quality)
    total = sum(os.path.getsize(os.path.join(OUT, name)) for name in os.listdir(OUT))
    if total <= MOST:
        break
print(f"All of it: {total / 1e6:.3f} MB, shadows at quality {quality}")
assert total <= MOST, "too big: something has to go"
json.dump({"layout": layout_mark()}, open(os.path.join(OUT, "bathroom-art.json"), "w"), separators=(",", ":"))
print("Done:", ", ".join(sorted(os.listdir(OUT))))
