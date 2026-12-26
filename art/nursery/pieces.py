"""What every part of the Nursery's artwork shares: the office's tools with this track's own data, finishes of its own, and a few ways to
make soft things. build_nursery_art.py runs it all."""
import json
import math
import os
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OFFICE, OUT = os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "..", "src", "assets", "nursery")
sys.path[:0] = [OFFICE, os.path.join(HERE, "..", "garage")]
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
data = json.load(open(os.path.join(OUT, "nursery-track.json")))

import making                                                           # noqa: E402
from making import FRONT, U, Maker, linear, ring, toned                 # noqa: E402

import build_office_art as room_kit                                     # noqa: E402

SUN_COLOUR = (1, .885, .73)                              # a morning sun: the same in nursery-render.ts, as sRGB there
WORK = tempfile.mkdtemp()
at_eye = data["hazards"]["mobile"]
room_kit.__dict__.update(data={**data, "hazards": {"cradle": dict(at_eye, x=at_eye["x"] - 60)}}, track=data["track"], shapes=data["shapes"], OUT=WORK, SUN_COLOUR=SUN_COLOUR)

# ------------------------------------------------------------------ finishes of its own
MINE = os.path.join(HERE, "textures")
office_picture = making.picture


def picture(name, plain=False):
    path = os.path.join(MINE, name + ".png")
    if not os.path.exists(path):
        return office_picture(name, plain)
    image = bpy.data.images.load(path, check_existing=True)
    if plain:
        image.colorspace_settings.name = "Non-Color"
    return image


making.picture = picture
# Lettering as on toys and picture books, and the same on every computer: Fredoka, under the SIL Open Font Licence beside it.
making.lettering = lambda: bpy.data.fonts.load(os.path.join(MINE, "Fredoka-SemiBold.ttf"), check_existing=True)
making.FINISHES["timber"]["boards"] = 1                  # what is turned from it has its grain along it, not round it
making.FINISHES.update({
    "sheet": dict(tex="sheet", tile=.62, uv="own", relief=.55, rough=.86),
    "mat": dict(tex="mat", tile=.30, uv="own", relief=.8, rough=.34),
    "knit": dict(tex="knit", tile=.13, uv="own", relief=1, rough=.9),
    "felt": dict(tex="felt", tile=.10, uv="own", relief=.6, rough=.92),
    "prints": dict(tex="prints", tile=1, uv="own", rough=.62),             # drawings and covers, on one sheet: make_prints.py
    "balm": dict(rough=.2),
    "hair": dict(rough=.62),
    "lit": dict(rough=.2),
})
# Where each lies on that sheet, in its dots from the top left: left, top, right, bottom.
PRINTS = {"house": (2, 2, 446, 314), "rainbow": (450, 2, 894, 314), "cat": (2, 318, 446, 630), "people": (450, 318, 894, 630), "night": (1, 641, 767, 977), "snail": (772, 640, 1024, 892)}
MODELS = {}


def model(*names):
    def keep(make):
        MODELS.update(dict.fromkeys(names, make))
        return make
    return keep


BEECH, OAK, WHITE = "#ecd3ac", "#d8b27c", "#f3efe6"


def plan(name, group=""):
    """A Maker whose x and y are the plan's metres, y turned over: see `on`."""
    m = Maker(name, group)
    m.at = Matrix.Translation((-4.1, 3.15, 0))
    return m


def on(x, y, z=0.0):
    return x, -y, z


def printed(m, name, corners):
    """One of PRINTS between four corners: its bottom left, bottom right, top right, top left."""
    x0, y0, x1, y1 = (v / 1024 for v in PRINTS[name])
    return m.sheet("prints", "#ffffff", corners, uvs=[(x0, 1 - y1), (x1, 1 - y1), (x1, 1 - y0), (x0, 1 - y0)])


def print_disc(m, name, r, at, n=36, wide=1.0):
    """The round middle of one of PRINTS, lying at `at`."""
    x0, y0, x1, y1 = (v / 1024 for v in PRINTS[name])
    turns = [k * 2 * math.pi / n for k in range(n)]
    return m.sheet("prints", "#ffffff", [(at[0] + r * wide * math.cos(a), at[1] + r * math.sin(a), at[2]) for a in turns],
                   uvs=[((x0 + x1) / 2 + (x1 - x0) * .495 * math.cos(a), 1 - (y0 + y1) / 2 + (y1 - y0) * .495 * math.sin(a)) for a in turns])


def grid(m, material, colour, rows, tile=None, tints=None, flip=False):
    """A cloth from rows of (point, (u, v) in metres); tints: a colour for each row."""
    bm = bmesh.new()
    layer, size = bm.loops.layers.uv.new("UVMap"), tile or making.FINISHES[material]["tile"]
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
