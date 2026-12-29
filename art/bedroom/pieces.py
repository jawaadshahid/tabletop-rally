"""What every part of the Bedroom's artwork shares: the office's tools with this track's own data, finishes of its own, and a few ways to
make soft things, which are the Nursery's. build_bedroom_art.py runs it all."""
import json
import math
import os
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OFFICE, NURSERY, OUT = os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "nursery"), os.path.join(HERE, "..", "..", "src", "assets", "bedroom")
sys.path[:0] = [OFFICE, os.path.join(HERE, "..", "garage")]
sys.path.append(NURSERY)                                  # for its light.py alone, which asks nothing of the room it is in
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
data = json.load(open(os.path.join(OUT, "bedroom-track.json")))

import making                                                           # noqa: E402
from making import FRONT, U, Maker, linear, ring, toned                 # noqa: E402

import build_office_art as room_kit                                     # noqa: E402

ROOM = (8.4, 6.4)                                        # as in build-bedroom.mjs
MID = (ROOM[0] / 2, ROOM[1] / 2)
SUN_COLOUR = (1, .86, .68)                               # a low morning sun: the same in bedroom-render.ts, as sRGB there
WORK = tempfile.mkdtemp()
# The room all round is looked at from over the rug, for what shines to reflect.
room_kit.__dict__.update(data={**data, "hazards": {"cradle": {"x": 1.4 / U, "y": 0, "z": .55 / U}}}, track=data["track"], shapes=data["shapes"], OUT=WORK, SUN_COLOUR=SUN_COLOUR)

# ------------------------------------------------------------------ finishes of its own
MINE, THEIRS = os.path.join(HERE, "textures"), os.path.join(NURSERY, "textures")
office_picture = making.picture


def picture(name, plain=False):
    for folder in (MINE, THEIRS):
        path = os.path.join(folder, name + ".png")
        if os.path.exists(path):
            image = bpy.data.images.load(path, check_existing=True)
            if plain:
                image.colorspace_settings.name = "Non-Color"
            return image
    return office_picture(name, plain)


making.picture = picture
# Lettering that is the same on every computer: the Nursery's Fredoka, under the SIL Open Font Licence beside it.
making.lettering = lambda: bpy.data.fonts.load(os.path.join(THEIRS, "Fredoka-SemiBold.ttf"), check_existing=True)
making.FINISHES["timber"]["boards"] = 1                  # what is turned from it has its grain along it, not round it
making.FINISHES.update({
    "sheet": dict(tex="sheet", tile=.62, uv="own", relief=.55, rough=.86),
    "knit": dict(tex="knit", tile=.13, uv="own", relief=1, rough=.9),
    "felt": dict(tex="felt", tile=.10, uv="own", relief=.6, rough=.92),
    "hair": dict(rough=.62),
    "skin": dict(rough=.55),
    "lit": dict(rough=.2),
    "mirror": dict(rough=.03, metal=1),
    "duvet": dict(tex="duvet", tile=1.44, uv="own", relief=.7, rough=.9),     # as wide as `repeat` in src/bedroom/duvet-view.ts
    "cord": dict(tex="cord", tile=.11, uv="own", relief=1, rough=.92),
    "denim": dict(tex="denim", tile=.16, uv="own", relief=.8, rough=.9),
    "pile": dict(tex="pile", tile=.6, uv="own", relief=1, rough=.98),
    "carpet": dict(tex="carpet", tile=1.1, uv="own", relief=1, rough=.96),
    "mesh": dict(tex="mesh", tile=.05, uv="own", relief=.8, rough=.8),
    "grip": dict(tex="griptape", tile=.22, uv="", relief=.9, rough=.97),
})
# What Home Office leaves as plain colour: here it has been lived with. Scratches, grease and dust are one picture (make_textures.py), which each finish wears in its own way.
for name, look in {"satin": dict(tile=.42, relief=.30, shine=.82), "matte": dict(tile=.30, relief=.25, shine=1.3), "gloss": dict(tile=.60, relief=.12, shine=.42), "skin": dict(tile=.30, relief=.1, shine=1)}.items():
    making.FINISHES[name] = {**making.FINISHES[name], "tex": "scuffed", "uv": "vary", **look}
making.FINISHES["alloy"] = dict(tex="alloy", tile=.30, uv="grain", metal=.85, relief=.5, shine=.9)
MODELS = {}


def model(*names):
    def keep(make):
        MODELS.update(dict.fromkeys(names, make))
        return make
    return keep


PINE, OAK, WHITE = "#e3c595", "#c79a63", "#f1eee6"


def plan(name, group=""):
    """A Maker whose x and y are the plan's metres, y turned over: see `on`."""
    m = Maker(name, group)
    m.at = Matrix.Translation((-MID[0], MID[1], 0))
    return m


def on(x, y, z=0.0):
    return x, -y, z


def where(s):
    """Where a shape of the layout is on the plan, in metres."""
    if "p" in s:
        return sum(p[0] for p in s["p"]) / len(s["p"]) * U + MID[0], sum(p[1] for p in s["p"]) / len(s["p"]) * U + MID[1]
    return s["x"] * U + MID[0], s["y"] * U + MID[1]


def grid(m, material, colour, rows, tile=None, tints=None, flip=False):
    """A cloth from rows of (point, (u, v) in metres); tints: a colour for each row."""
    bm = bmesh.new()
    layer, size = bm.loops.layers.uv.new("UVMap"), tile or making.FINISHES[material].get("tile", 1)
    verts = [[bm.verts.new(p) for p, _ in row] for row in rows]
    for i in range(len(rows) - 1):
        for k in range(len(rows[0]) - 1):
            spots = [(i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)]
            f = bm.faces.new([verts[a][b] for a, b in (spots[::-1] if flip else spots)])
            for loop, (a, b) in zip(f.loops, spots[::-1] if flip else spots):
                u, v = rows[a][b][1]
                loop[layer].uv = u / size, v / size
    obj = m.add(bm, material, colour, own_uv=True, as_drawn=True)
    if tints:
        tint, per = obj.data.color_attributes["Tint"].data, len(rows[0]) - 1
        for n, p in enumerate(obj.data.polygons):
            for i in p.loop_indices:
                tint[i].color = (*linear(tints[n // per]), 1)
    return obj


def wrapped(m, material, colour, centre, radii, square=0.0, turn=(0, 0, 0), n=15, tile=None):
    """A stuffed shape, its cloth going round it: an egg, squarer with `square`."""
    rows = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        row = []
        for k in range(n * 2 + 1):
            b = 2 * math.pi * k / (n * 2)
            c = Vector((math.cos(a) * math.cos(b), math.cos(a) * math.sin(b), math.sin(a)))
            c /= max(1e-6, sum(abs(v) ** (2 + 4 * square) for v in c)) ** (1 / (2 + 4 * square))
            row.append((Vector([c[j] * radii[j] for j in range(3)]), (b * max(radii[0], radii[1]), a * radii[2])))
        rows.append(row)
    obj = grid(m, material, colour, rows, tile)
    obj.matrix_world = m.at @ Matrix.Translation(centre) @ Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
    return obj


def sculpt(m, material, blobs, fine=.0035, colour="#ffffff", smooth=6, faces=None, paint=None, tile=None):
    """One smooth body out of many round ones melted together: each blob is (middle, radii) or (middle, radii, turn). `paint(point)` may
    give a colour for each spot. `tile` lays the finish's own picture round it, seen from the front, side and top."""
    bm = bmesh.new()
    for blob in blobs:
        centre, radii, turn = (*blob, (0, 0, 0))[:3]
        spin = Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
        size = Matrix.Diagonal((*radii, 1)) if hasattr(radii, "__len__") else Matrix.Diagonal((radii, radii, radii, 1))
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1, matrix=Matrix.Translation(centre) @ spin @ size)
    mesh = bpy.data.meshes.new("Sculpt")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Sculpt", mesh)
    bpy.context.scene.collection.objects.link(obj)
    melt = obj.modifiers.new("Melt", "REMESH")
    melt.mode, melt.voxel_size, melt.use_smooth_shade = "VOXEL", fine, True
    soft = obj.modifiers.new("Soft", "SMOOTH")
    soft.factor, soft.iterations = .5, smooth
    shape = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    if faces and len(shape.polygons) * 2 > faces:
        obj.modifiers.clear()
        obj.data = shape
        thin = obj.modifiers.new("Thin", "DECIMATE")
        thin.ratio = faces / (len(shape.polygons) * 2)
        shape = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj)
    bm = bmesh.new()
    bm.from_mesh(shape)
    if tile or "tex" in making.FINISHES[material]:
        size = tile or making.FINISHES[material]["tile"]
        layer = bm.loops.layers.uv.new("UVMap")
        bm.normal_update()
        for f in bm.faces:
            n = [abs(v) for v in f.normal]
            for loop in f.loops:
                p = loop.vert.co
                loop[layer].uv = (p.x / size, p.y / size) if n[2] >= max(n[:2]) else (p.y / size, p.z / size) if n[0] > n[1] else (p.x / size, p.z / size)
    made = m.add(bm, material, colour, own_uv=True, as_drawn=True)
    if paint:
        tint, verts = made.data.color_attributes["Tint"].data, made.data.vertices
        for loop in made.data.loops:
            tint[loop.index].color = (*linear(paint(verts[loop.vertex_index].co)), 1)
    return made


def mixed(a, b, k):
    """Between two colours."""
    p, q = toned(a), toned(b)
    return [x + (y - x) * max(0, min(1, k)) for x, y in zip(p, q)]
