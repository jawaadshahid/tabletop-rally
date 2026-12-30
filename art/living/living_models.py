"""What the living room is made of: its finishes, and a model for each thing in its layout, from src/assets/living/living-track.json.
build_living_art.py puts them in the room, and build_living_things.py makes what moves. The books, magazines, mugs and the small
things along the road are the home office's own (art/office), so that the two rooms look like one house."""
import json
import math
import os
import sys

from contextlib import contextmanager

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import build_office_art as office                                       # noqa: E402
import desk_things as things                                            # noqa: E402
import making                                                           # noqa: E402
import living_edges                                                     # noqa: E402
from making import FINISHES, FRONT, RIGHT, Maker, U, linear, ring, toned      # noqa: E402

data = json.load(open(os.path.join(HERE, "..", "..", "src", "assets", "living", "living-track.json")))
track, shapes = data["track"], data["shapes"]
ROOM = (8.6, 6.6)
PI = math.pi
PLAN = lambda x, y: ((x - ROOM[0] / 2) / U, (y - ROOM[1] / 2) / U)       # metres on the plan, as build-living.mjs has them
TALL = 2.5                                                              # the walls, which the layout stops short, up to the ceiling
# Lettering that is in the repository, so that the room comes out the same on any computer.
making.lettering = lambda: bpy.data.fonts.load(os.path.join(HERE, "..", "nursery", "textures", "Fredoka-SemiBold.ttf"), check_existing=True)
FINISHES.update({
    "carpet": dict(tex="carpet", tile=1, uv="own", rough=.92),
    "weave": dict(tex="mat", tile=.07, uv="vary", relief=.9),             # the nursery's woven mat, for upholstery
    "felt": dict(tex="felt", tile=.2, uv="vary", relief=.4),
    "knit": dict(tex="knit", tile=.09, uv="vary", relief=1),
    "slate": dict(tex="slate", tile=1, uv="", relief=1),
    "brick": dict(tex="slate", tile=.62, uv="", relief=1),              # firebrick is as rough, and takes its colour from its model
    "brass": dict(rough=.26, metal=.92),
    "iron": dict(rough=.6, metal=.4),
    "ivory": dict(rough=.22),
    "lacquer": dict(rough=.07, shiny=.7),
    "wicker": dict(tex="basket", tile=.16, uv="", relief=1),
    "bark": dict(tex="cardboard", tile=.09, uv="vary", relief=1),
    "leather": dict(tex="hide", tile=.11, uv="", relief=.6, rough=.42, shiny=.45),
    "twill": dict(tex="twill", tile=.11, uv="", relief=.8, rough=.85),
    "parquet": dict(tex="parquet", tile=2.1, uv="own", relief=.8),
    "pane": dict(rough=.04, clear=.14, shiny=.9),
    "coal": dict(rough=.75),
    "shade": dict(tex="fabric", tile=.2, uv="vary", relief=.4),
})
BRASS, WALNUT, OAK, BLACK, LINEN, MUSTARD, SAGE = "#c9a24a", "#8a6a55", "#fff3e2", "#101012", "#8d9aa5", "#d9a53a", "#a9b5a2"
MODELS, SHEETS = {}, {}
_picture = making.picture


def picture(name, plain=False):
    """The room's own pictures are beside it (textures/), the rest are the home office's."""
    path = next((q for q in (os.path.join(HERE, folder, name + ".png") for folder in ("textures", os.path.join("..", "nursery", "textures"))) if os.path.exists(q)), None)
    if not path:
        return _picture(name, plain)
    image = bpy.data.images.load(path, check_existing=True)
    if plain:
        image.colorspace_settings.name = "Non-Color"
    return image


making.picture = picture


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep


def nothing(*_):
    """Drawn by something else: the thing it is part of, or the game."""


for name in ("Firebox", "Pillow", "Rug fringe", "Hi-fi lights"):
    MODELS[name] = nothing


def lumps(p, size, seed=0.0):
    """Soft noise, about -1 to 1, with lumps this many metres across."""
    return 1.6 * noise.noise(Vector((p[0] / size + 7.3 * seed, p[1] / size - 3.1 * seed, p[2] / size + 1.7 * seed)))


def tinted(obj, colour_at):
    """Colours it spot by spot: `colour_at(x, y, z)` gives how many times lighter than it is."""
    mesh = obj.data
    layer, known = mesh.color_attributes["Tint"].data, {}
    for loop in mesh.loops:
        k = loop.vertex_index
        if k not in known:
            known[k] = colour_at(*mesh.vertices[k].co)
        layer[loop.index].color = (*(v * known[k] for v in layer[loop.index].color[:3]), 1)
    return obj


def cushion(m, material, colour, size, at=(0, 0, 0), plump=.012, turn=(0, 0, 0), piping=None):
    """A box of stuffing: its faces belly out, its edges are round, and nothing about it is quite flat."""
    w, d, h = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=7, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co * 2
        round_ = lambda a, b: (1 - abs(a) ** 4) * (1 - abs(b) ** 4)
        v.co = Vector(((x + (abs(x) > .99) * x * plump / w * 2 * round_(y, z)) * w / 2, (y + (abs(y) > .99) * y * plump / d * 2 * round_(x, z)) * d / 2,
                       (z + (z > .99) * plump / h * 2 * round_(x, y)) * h / 2 + h / 2))
    edges = [e for e in bm.edges if e.calc_face_angle(0) > .8]
    bmesh.ops.bevel(bm, geom=edges, offset=min(.012, .2 * min(w, d, h)), segments=3, profile=.5, affect="EDGES")
    obj = m.add(bm, material, colour, at, turn)
    tinted(obj, lambda x, y, z: 1 + .05 * lumps((x, y, z), .05, 2))
    if piping:
        for z in (h * .12, h * .9):
            m.hose("cloth", piping, [(sx * (w / 2 - .004), sy * (d / 2 - .004), z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], .0028, 6, closed=True)
    return obj


# ------------------------------------------------------------------ the room
@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    m.box("wall", SAGE, (w, d, TALL), soft=0)
    along = w > d
    middle = s["x"] if along else s["y"]

    def on_wall(material, colour, u, z, wide, high, thick, out=0.0, soft=.002):
        t = (u - middle) * U
        if along:
            return m.box(material, colour, (wide, thick, high), (t, -d / 2 - out - thick / 2, z - high / 2), soft)
        return m.box(material, colour, (thick, wide, high), (w / 2 + out + thick / 2, -t, z - high / 2), soft)

    def framed(name, u, z, wide, high, wood):
        on_wall("timber", wood, u, z, wide + .04, high + .04, .022)
        on_wall("matte", "#f3efe6", u, z, wide, high, .001, .022, 0)
        t = (u - middle) * U
        m.printed(name, (wide * .82, high * .82), (t, -d / 2 - .0236, z) if along else (w / 2 + .0236, -t, z), FRONT if along else RIGHT)
    long = w if along else d
    on_wall("satin", "#f1ece0", middle, .11, long, .11, .016, soft=.004)        # skirting, and a picture rail
    on_wall("satin", "#f1ece0", middle, 1.98, long, .035, .02, soft=.006)
    if along:
        # A window over the sofa, with curtains drawn back, and a picture over the piano.
        u, z, wide, high = PLAN(4.4, 0)[0], 1.62, 1.5, .98
        on_wall("satin", "#f4f0e6", u, z, wide + .12, high + .12, .03)
        on_wall("gloss", "#1c2a44", u, z, wide, high, .004, .02, 0)
        for k in (-1, 1):
            on_wall("satin", "#f4f0e6", u + k * wide / 6 / U, z, .03, high, .012, .02)
        on_wall("satin", "#f4f0e6", u, z, wide, .03, .012, .02)
        for side in (-1, 1):
            cloth = on_wall("shade", "#8c3f3a", u + side * (wide / 2 + .2) / U, z - .1, .34, high + .5, .05, .03, .02)
            tinted(cloth, lambda x, y, zz: 1 + .12 * math.sin(x * 95))
        on_wall("brass", BRASS, u, z + high / 2 + .2, wide + 1.0, .022, .022, .05, .01)
        framed("arches", PLAN(7.2, 0)[0], 1.72, .42, .54, "#8a6440")
    else:
        framed("racer", PLAN(0, 1.5)[1], 1.5, .5, .36, "#33302c")
        framed("arches", PLAN(0, 5.5)[1], 1.45, .36, .48, "#c79f6a")


@model("Skirting")
def skirting(m, s, w, d, h):
    before = set(bpy.data.objects)
    office.skirting(m, s, w, d, h)
    for o in set(bpy.data.objects) - before:                              # outside the room it is nearly dark
        if o.data.materials and o.data.materials[0].name == "ground":
            for c in o.data.color_attributes["Tint"].data:
                c.color = (.03, .035, .05, 1)


def floor(name, g, faces):
    """Oak blocks in a herringbone (make_materials.py), its chevrons running the length of the room, and round the walls a border as
    old sitting rooms have: a dark line, a pale one, a dark one, and plain boards beyond. One sheet, so that the light on it is
    baked in one piece; the border lies on it."""
    m = Maker("Floor", g)
    (w, d), step = ROOM, .2
    nx, ny, tile = round(w / step), round(d / step), FINISHES["parquet"]["tile"]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    grid = [[bm.verts.new((-w / 2 + w * i / nx, -d / 2 + d * j / ny, 0)) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for loop in f.loops:
                x, y = loop.vert.co.x, loop.vert.co.y
                loop[layer].uv = ((x + y) * math.sqrt(.5) / tile, (y - x) * math.sqrt(.5) / tile)
    sheet = m.add(bm, "parquet", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
    # Where feet have worn it, and where the light from the window has bleached it, over the years.
    tinted(sheet, lambda x, y, z: 1 + .09 * lumps((x, y, 0), .9, 12) + .05 * lumps((x, y, 0), .35, 4))

    def strip(c, near, far, z, material="walnut"):
        """One band of the border, all the way round, this far in from the walls; its corners are mitred."""
        a, b = [(sx * (w / 2 - near), sy * (d / 2 - near)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(sx * (w / 2 - far), sy * (d / 2 - far)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for k in range(4):
            n = (k + 1) % 4
            m.sheet(material, c, [(*a[k], z), (*a[n], z), (*b[n], z), (*b[k], z)])["lies"] = True
    for k in range(4):                                                    # the boards beyond it, each its own piece
        strip(("#b08f6c", "#a07f5c", "#b89672", "#a78661")[k], .078 * k, .078 * (k + 1) - .0015, .0012, "timber")
    strip("#3a261a", .311, .345, .0012)
    strip("#e6d3b0", .345, .362, .0012, "timber")
    strip("#3a261a", .362, .378, .0012)


def laid(m, material, colour, points, box, smooth=True):
    """A sheet with the rug's own picture on it, each corner taking the picture from where it lies on the plan."""
    x0, x1, y0, y1 = box
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    for face in points:
        f = bm.faces.new([bm.verts.new(p) for p in face])
        for loop in f.loops:
            loop[layer].uv = ((loop.vert.co.x - x0) / (x1 - x0), (loop.vert.co.y - y0) / (y1 - y0))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    return m.add(bm, material, colour, smooth=smooth, own_uv=True, as_drawn=True)


RUG = {}


def rug(name, g, faces):
    """A hand-knotted wool rug (make_rug.py weaves its picture), with a fringe of warp ends at both ends."""
    xs, ys = [p[0] * U for f in faces for p in f], [-p[1] * U for f in faces for p in f]
    x0, x1, y0, y1, z = min(xs), max(xs), min(ys), max(ys), faces[0][0][2] * U
    RUG["box"] = (x0, x1, y0, y1)
    m = Maker("Rug", g)
    w, d = x1 - x0, y1 - y0
    # Its pile, cut into squares so that the light picture has something to hold on to, and its edge turned down to the boards.
    n, k = 24, 16
    grid = [[(x0 + w * i / n, y0 + d * j / k, z) for i in range(n + 1)] for j in range(k + 1)]
    laid(m, "carpet", "#ffffff", [(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]) for j in range(k) for i in range(n)], RUG["box"])
    rim = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    laid(m, "carpet", "#b9a98a", [((a[0], a[1], z), (b[0], b[1], z), (b[0] + .004 * (b[0] > 0 and 1 or -1) * (a[0] == b[0]), b[1] + .004 * (b[1] > 0 and 1 or -1) * (a[1] == b[1]), 0),
                                    (a[0] + .004 * (a[0] > 0 and 1 or -1) * (a[0] == b[0]), a[1] + .004 * (a[1] > 0 and 1 or -1) * (a[1] == b[1]), 0)) for a, b in zip(rim, rim[1:] + rim[:1])], RUG["box"])
    with m.moved(((x0 + x1) / 2, (y0 + y1) / 2, 0)):
        # The fringe is at the rug's short ends, as it is on a loom: the warp runs the length of the rug.
        for side in (-1, 1):
            for shade in range(2):
                bm = bmesh.new()
                count = int(d / .012)
                for i in range(shade, count, 2):
                    y, long, lean = -d / 2 + (i + .5) * d / count, m.random.uniform(.05, .07), m.random.gauss(0, .14)
                    a, b = (side * w / 2, y - .0035), (side * w / 2, y + .0035)
                    c, e = (side * (w / 2 + long), y + .0045 + lean * long), (side * (w / 2 + long), y - .0045 + lean * long)
                    f = bm.faces.new([bm.verts.new((px, py, .0012)) for px, py in (a, b, c, e)])
                    f.normal_update()
                    if f.normal.z < 0:
                        f.normal_flip()
                m.add(bm, "cloth", ("#e6dcc6", "#d3c8b0")[shade], as_drawn=True)["lies"] = True


def ruck(name, g, faces):
    """The fold across the road: the same rug, pushed up into a soft hump that dies away at either side of the road."""
    m = Maker("Rug ruck", g)
    quads = [[Vector((x * U, -y * U, z * U)) for x, y, z in p] for p in faces]
    top = max(v.z for q in quads for v in q)
    low = min(v.z for q in quads for v in q)
    # The layout gives it as strips across the road, one after the next: corners 0 and 1 of each are one side of a strip.
    lines = [(q[0], q[1]) for q in quads] + [(quads[-1][3], quads[-1][2])]
    rows, across, fine = [], 16, 3
    for i in range((len(lines) - 1) * fine + 1):
        k, f = divmod(i, fine)
        a, b = (lines[k][0].lerp(lines[k + 1][0], f / fine), lines[k][1].lerp(lines[k + 1][1], f / fine)) if k + 1 < len(lines) else lines[k]
        share = i / ((len(lines) - 1) * fine)
        row = []
        for n in range(across + 1):
            p = a.lerp(b, n / across)
            fade = min(1, min(n, across - n) / across / .2)
            fade = fade * fade * (3 - 2 * fade)
            row.append((p.x, p.y, low + (top - low) * (.5 - .5 * math.cos(2 * math.pi * share)) * fade + .0005))
        rows.append(row)
    out = [(r0[n], r0[n + 1], r1[n + 1], r1[n]) for r0, r1 in zip(rows, rows[1:]) for n in range(across)]
    # It takes its light from the rug it is part of, so that no seam shows round it: the sun in the game still picks out its rise.
    laid(m, "carpet", "#ffffff", out, RUG["box"])["lies"] = True


def slab(material, colour, thick, soft=.0015, name="Ramp", edge=None, lip=0.0):
    """A board, a book or a sleeve that cars drive up: the layout's sloping face, with this much of it underneath."""
    def make(kind, g, faces):
        m = Maker(name, g)
        for p in faces:
            top = [Vector((x * U, -y * U, z * U)) for x, y, z in p]
            way, across = top[1] - top[0], top[3] - top[0]
            up = way.cross(across).normalized()
            up = -up if up.z < 0 else up
            corner = lambda u, v, high: top[0] + way * u + across * v + up * high
            for mat, c, low, high, (u0, u1), (v0, v1) in ((material, colour, -thick, 0, (-lip, 1 + lip), (0, 1)), *(((edge[0], edge[1], -thick + .003, -.002, (-lip + .01, 1 + lip - .004), (.012, 1.012)),) if edge else ())):
                bm = bmesh.new()
                v = [bm.verts.new(corner(a, b, z)) for z in (low, high) for a, b in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
                for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
                    bm.faces.new([v[i] for i in f])
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
                if soft:
                    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(soft, (high - low) * .3), segments=1, affect="EDGES")
                m.add(bm, mat, c)
    return make


def pillow(name, g, faces):
    """The pillow that leans on the sofa's arm: a wedge of stuffing from the seat up to its sloping face."""
    m = Maker("Pillow ramp", g)
    p = faces[0]
    top = [Vector((x * U, -y * U, z * U)) for x, y, z in p]
    base = min(v.z for v in top)
    bm = bmesh.new()
    n = 10
    rows = []
    for k in range(n + 1):
        t = k / n
        a, b = top[0].lerp(top[1], t), top[3].lerp(top[2], t)
        rows.append([bm.verts.new(a.lerp(b, j / 6)) for j in range(7)] + [bm.verts.new(Vector((b.x, b.y, base))), bm.verts.new(Vector((a.x, a.y, base)))])
    for r0, r1 in zip(rows, rows[1:]):
        for j in range(9):
            bm.faces.new((r0[j], r0[(j + 1) % 9], r1[(j + 1) % 9], r1[j]))
    bm.faces.new(rows[-1][::-1])
    bm.faces.new(rows[0])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = m.add(bm, "twill", MUSTARD)
    tinted(obj, lambda x, y, z: 1 + .06 * lumps((x, y, z), .04, 3))
    lift = Vector((0, 0, .003))
    m.hose("cloth", "#8f6a1c", [c + lift for a, b in zip(top, top[1:] + top[:1]) for c in (a.lerp(b, .04), a.lerp(b, .5), a.lerp(b, .96))], .0055, 6, closed=True)
    for corner in top:
        out = (corner - (top[0] + top[1] + top[2] + top[3]) / 4).normalized()
        m.hose("cloth", "#8f6a1c", [corner + lift, corner + out * .03 + lift, corner + out * .05 - Vector((0, 0, .03))], [.006, .009, .004], 6)
    stripes = tinted(obj, lambda x, y, z: 1.0)
    mid = (top[0] + top[1] + top[2] + top[3]) / 4
    m.turned("cloth", "#b9862a", [(.012, 0), (.01, .003), (0, .004)], (mid.x, mid.y, mid.z - .001), (0, -math.atan2(top[1].z - top[0].z, (top[1] - top[0]).xy.length), 0), 12)


@contextmanager
def on_slope(m, p):
    """Inside, x runs up the slope from its foot, y across it from its middle, and z out of its face. Gives its length and width."""
    top = [Vector((x * U, -y * U, z * U)) for x, y, z in p]
    way, across = top[1] - top[0], top[3] - top[0]
    if way.cross(across).z < 0:
        top = [top[3], top[2], top[1], top[0]]
        way, across = top[1] - top[0], top[3] - top[0]
    x, y = way.normalized(), across.normalized()
    z = x.cross(y)
    was = m.at
    m.at = Matrix.Translation(top[0] + across / 2) @ Matrix((x, y, z)).transposed().to_4x4()
    yield way.length, across.length
    m.at = was


def toboggan(kind, g, faces):
    """A wooden sledge brought in from the snow and leant on the coffee table: slats to drive up, runners shod with steel, horns
    and a rope at its foot."""
    m = Maker("Toboggan", g)
    wood, dark = "#e2b77c", "#b98a52"
    with on_slope(m, faces[0]) as (long, wide):
        slats = 5
        gap = .006
        each = (wide - .03 - gap * (slats - 1)) / slats
        for k in range(slats):
            y = -wide / 2 + .015 + each / 2 + k * (each + gap)
            m.box("timber", (wood, toned(wood, .94), toned(wood, 1.05))[k % 3], (long + .02, each, .016), (long / 2, y, -.016), .003)
        for x in (.12, long * .5, long - .1):                              # the bearers the slats are screwed to
            m.box("timber", dark, (.045, wide, .022), (x, 0, -.038), .003)
            for k in range(slats):
                y = -wide / 2 + .015 + each / 2 + k * (each + gap)
                m.turned("steel", "#8f949c", [(0, 0), (.004, 0), (.003, .0012), (0, .0015)], (x, y, 0), sides=8)
        for side in (-1, 1):
            y = side * (wide / 2 - .012)
            m.box("timber", dark, (long - .1, .024, .09), (long / 2 + .04, y, -.128), .004)     # a runner, on its edge
            m.box("steel", "#9a9fa6", (long - .1, .012, .004), (long / 2 + .04, y, -.132), .001)
            # Its horn: the runner turns up in front and comes back to the deck.
            horn = [(.09 - .1 * math.sin(a) * 1.0, -.07 - .058 * math.cos(a)) for a in (i * PI / 10 for i in range(11))]
            m.hose("timber", dark, [(px, y, pz) for px, pz in horn], .013, 8, flat=1.6)
            m.box("timber", dark, (.03, .024, .05), (.11, y, -.05), .003)
        m.rod("timber", dark, (.005, -wide / 2 + .012, -.012), (.005, wide / 2 - .012, -.012), .011, 10)
    # The rope, tied to the horns and lying where it fell.
    foot = Vector([sum(c) / 2 for c in zip(faces[0][0], faces[0][3])])
    fx, fy = foot[0] * U, -foot[1] * U
    ahead = Vector(((faces[0][0][0] - faces[0][1][0]), -(faces[0][0][1] - faces[0][1][1]))).normalized()
    side = Vector((-ahead.y, ahead.x))
    rope = making.curved([Vector(p) for p in ((-.5, .0, 0), (-.44, .06, 0), (-.24, .13, 0), (0, .15, 0), (.14, .1, 0), (.28, .14, 0), (.44, .07, 0), (.5, 0, 0))], 5)
    m.hose("cloth", "#d9c9a2", [(fx + side.x * a * .34 + ahead.x * (.02 + b * .8), fy + side.y * a * .34 + ahead.y * (.02 + b * .8), .012) for a, b, _ in rope], .006, 6)


def guitar_case(kind, g, faces):
    """A tweed guitar case laid from the speaker to the sideboard: leather ends, brass catches, a handle and its stitching."""
    m = Maker("Guitar case", g)
    tweed, hide = "#c9a86a", "#5a3423"
    with on_slope(m, faces[0]) as (long, wide):
        thick = .1
        m.box("twill", tweed, (long + .03, wide, thick), (long / 2, 0, -thick), .012, steps=2)
        for x in (-.006, long + .006):
            m.box("leather", hide, (.07, wide + .006, thick + .003), (x + (.02 if x < .1 else -.02), 0, -thick - .0015), .014, steps=2)
        for y in (-1, 1):
            m.box("leather", hide, (long - .1, .004, .012), (long / 2, y * (wide / 2 + .0005), -thick * .42), .001)
            m.hose("matte", "#efe6d2", [(.06 + k * .012, y * (wide / 2 - .016), .0008) for k in range(int((long - .12) / .012))][::2], .0009, 3)
        for x in (long * .2, long * .5, long * .8):
            m.box("brass", BRASS, (.036, .008, .03), (x, -wide / 2 - .003, -thick * .62), .002)
            m.box("brass", toned(BRASS, .8), (.018, .01, .014), (x, -wide / 2 - .005, -thick * .42), .002)
        m.hose("leather", hide, [(long * .5 - .07, -wide / 2 - .004, -thick * .7), (long * .5 - .05, -wide / 2 - .034, -thick * .7), (long * .5 + .05, -wide / 2 - .034, -thick * .7),
                                 (long * .5 + .07, -wide / 2 - .004, -thick * .7)], .009, 8, flat=.7)
        for y in (-1, 1):
            m.box("leather", hide, (long - .1, .014, .0016), (long / 2, y * (wide / 2 - .007), 0), .0006)
            for x in (.058, long - .058):
                m.box("brass", BRASS, (.03, .03, .003), (x, y * (wide / 2 - .014), 0), .001, corner=.008)
        # Two stickers from the road, well worn.
        m.turned("matte", "#c4342c", [(0, .0006), (.05, .0006)], (long * .3, wide * .2, 0), sides=28)
        m.turned("matte", "#efe6d2", [(0, .0008), (.034, .0008)], (long * .3, wide * .2, 0), sides=24)
        m.box("matte", "#2f5f9e", (.12, .055, .0003), (long * .68, -wide * .22, .0004), 0, turn=(0, 0, .2))
        m.text("matte", "#efe6d2", "ON TOUR", .022, (long * .68, -wide * .22, .0009), (0, 0, .2), wide=.1)


def flat_pack(kind, g, faces):
    """The box a new bookcase came flat in, leant from the sideboard down to the floor: brown tape, a label, and which way is up."""
    m = Maker("Flat pack", g)
    with on_slope(m, faces[0]) as (long, wide):
        thick = .075
        m.box("board", "#c9a877", (long + .03, wide, thick), (long / 2, 0, -thick), .004)
        m.box("matte", "#a9844f", (long + .03, .05, .0003), (long / 2, 0, .0003), 0)                     # tape down its middle
        for x in (.0, long + .0):
            m.box("matte", "#a9844f", (.05, wide * .7, .0003), (x + (.02 if x < .1 else -.02), 0, .0005), 0)
        m.box("matte", "#f4f1e8", (.16, .1, .0003), (long * .26, wide * .27, .0004), 0)
        for k in range(9):
            m.box("matte", "#1f2125", (.003 + .003 * (k % 3), .034, .0002), (long * .26 - .05 + k * .012, wide * .27 + .02, .0008), 0)
        for k in range(3):
            m.box("matte", "#55524a", (.1, .004, .0002), (long * .26 - .02, wide * .27 - .012 - k * .012, .0008), 0)
        m.text("matte", "#3f2c18", "BOOKCASE  BOX 1 OF 2", .042, (long * .66, wide * .26, .0005), wide=long * .42)
        for x in (long * .56, long * .76):                                 # this way up
            m.flat("matte", "#6f5330", [(0, -.03), (.03, -.03), (.03, .015), (.05, .015), (.015, .05), (-.02, .015), (0, .015)], (x, -wide * .27, .0005), (0, 0, -PI / 2))
        m.box("matte", "#6f5330", (.26, .006, .0002), (long * .66, -wide * .27 - .045, .0005), 0)


def music_book(kind, g, faces):
    """A book of piano pieces, leant from the side table up to the keys, open at a tune."""
    m = Maker("Music book", g)
    with on_slope(m, faces[0]) as (long, wide):
        m.box("card", "#7d3a34", (long + .012, wide + .008, .004), (long / 2, 0, -.016), .002)
        m.box("pages", "#f4efe2", (long, wide - .004, .012), (long / 2, 0, -.012), .0015)
        m.box("matte", "#c9c2ae", (.003, wide - .004, .0003), (long / 2, 0, .0002), 0)                  # the fold between its pages
        ink = "#2b2f38"
        for page in (0, 1):
            x0 = .03 + page * long / 2
            for staff in range(4):
                y = wide * .36 - staff * wide * .24
                for line in range(5):
                    m.box("matte", ink, (long / 2 - .06, .0012, .0002), (x0 + long / 4 - .03, y - line * .008, .0004), 0)
                for bar in range(4):
                    m.box("matte", ink, (.0012, .033, .0002), (x0 + bar * (long / 2 - .06) / 3, y - .016, .0004), 0)
                notes = []
                for n in range(9):
                    step = (n * 5 + staff * 3 + page * 2) % 8
                    nx, ny = x0 + .016 + n * (long / 2 - .09) / 8, y - .036 + step * .004
                    notes.append(((nx, ny, .0004), (0, 0, 1), .0042))
                    m.box("matte", ink, (.0011, .022, .0002), (nx + .0036, ny + .011, .0004), 0)
                living_edges.dots(m, "matte", ink, notes)
        m.text("matte", ink, "MINUET", .014, (.03 + long * .1, wide * .44, .0004), wide=long * .2)


SHEETS.update({"floor": floor, "rug": rug, "ruck": ruck, "pillow": pillow, "sleeve": slab("card", "#c9483f", .004, .001, "Record sleeve", ("pages", "#141416")),
               ("ramp", "#b98a5a"): slab("timber", "#f3dcb8", .018, .002, "Shelf plank"),
               ("ramp", "#c08a4a"): toboggan, ("ramp", "#b89a62"): guitar_case, ("ramp", "#b08d5f"): flat_pack, ("ramp", "#e9e2d0"): music_book})
for name in ("Toboggan", "Guitar case", "Flat pack", "Music book"):
    MODELS[name] = nothing
# Drawn by the furniture they are the tops of.
SHEETS["hearth"] = lambda name, g, faces: hearth_kerbs(faces)
for kind in ("cushion", "arm", "sidetable", "keys", "speaker", "sideboard", "deck", "vinyl", "table"):
    SHEETS[kind] = nothing


def hearth_kerbs(faces):
    """The two slates that lean against the ends of the slab, each with a rounded stone kerb down either side."""
    m = Maker("Hearth slate", None)
    runs = []
    for p in faces:
        if max(c[2] for c in p) - min(c[2] for c in p) > .5:
            m.sheet("slate", "#5a5d62", [(x * U, -y * U, z * U) for x, y, z in p])
            q = [Vector((x * U, -y * U, z * U)) for x, y, z in p]
            if not runs or (runs[-1][-1][0] - q[0]).length > .01:
                runs.append([(q[0], q[1])])
            runs[-1].append((q[3], q[2]))
    for run in runs:
        for side in (0, 1):
            line = []
            for pair in run:
                out = (pair[side] - pair[1 - side]).normalized()
                line.append(pair[side] + out * .022 + Vector((0, 0, .012)))
            line = [line[0] + (line[0] - line[1]).normalized() * .03, *line, line[-1] + (line[-1] - line[-2]).normalized() * .03]
            m.hose("slate", "#4a4d52", line, .027, 8)


# ------------------------------------------------------------------ the fireplace
@model("Chimney breast")
def chimney_breast(m, s, w, d, h):
    """It stands out from the wall, with the fire's opening in it: two piers, the wall over the opening, and the firebox behind."""
    open_w, open_h, floor_z = 1.0, .68, .06
    for side in (-1, 1):
        m.box("wall", "#b9c2ae", (w, (d - open_w) / 2, TALL), (0, side * (d + open_w) / 4, 0), soft=0)
    m.box("wall", "#b9c2ae", (w, open_w, TALL - open_h), (0, 0, open_h), soft=0)
    # The firebox: sooty brick, darker towards the back.
    m.box("brick", "#2b2521", (.02, open_w, open_h - floor_z), (-w / 2 + .01, 0, floor_z), 0)
    m.box("brick", "#3a322b", (w, open_w, .004), (0, 0, floor_z), 0)
    for side in (-1, 1):
        m.box("brick", "#3a3028", (w - .02, .012, open_h - floor_z), (.01, side * (open_w / 2 - .006), floor_z), 0)
    # The surround: stone jambs and a lintel, proud of the plaster.
    stone = "#d9d2c2"
    for side in (-1, 1):
        m.box("satin", stone, (.035, .17, open_h), (w / 2 + .0175, side * (open_w / 2 + .085), 0), .006, steps=2)
    m.box("satin", stone, (.035, open_w + .34, .18), (w / 2 + .0175, 0, open_h), .006, steps=2)
    # A column of glazed tiles down each jamb, as old fireplaces have, each with a raised flower.
    for side in (-1, 1):
        for k in range(4):
            at = (w / 2 + .035, side * (open_w / 2 + .085), .1 + k * .14)
            m.box("gloss", ("#2f6b62", "#3a7a70")[k % 2], (.006, .118, .118), at, .003)
            with m.moved((at[0] + .0062, at[1], at[2] + .059)):
                m.flat("gloss", ("#d9c07a", "#e2d3b3", "#c9a24a", "#d9c07a")[k], ring(.03, 1, (8, 5, 6, 4)[k]), (0, 0, 0), (0, PI / 2, .4 * k))
                m.flat("gloss", "#8a3a2c", ring(.013, 1, 8), (.0004, 0, 0), (0, PI / 2, 0))
    # Firebricks in the back of the firebox, picked out by the flames.
    for row in range(5):
        for col in range(5):
            m.box("brick", ("#5c4335", "#50392c", "#664a3c")[(row + col) % 3], (.004, open_w / 5 - .008, (open_h - floor_z) / 5 - .008),
                  (-w / 2 + .022, -open_w / 2 + (col + .5 + .5 * (row % 2)) * open_w / 5 - (open_w / 5 if col == 4 and row % 2 else 0), floor_z + .004 + row * (open_h - floor_z) / 5), 0)


@model("Mantel")
def mantel(m, s, w, d, h):
    m.boards("walnut", "#d8c3b2", (w, d, h))
    for side in (-1, 1):
        m.box("walnut", "#cdb6a4", (w * .5, .06, .12), (w * .2, side * (d / 2 - .22), -.12), .012, steps=2)


@model("Hearth")
def hearth_slab(m, s, w, d, h):
    stone = m.box("slate", "#7d8188", (w, d, h + .004), soft=.004, steps=2)
    tinted(stone, lambda x, y, z: 1 + .08 * lumps((x, y, 0), .25, 4))


MODELS["Hearth kerb"] = nothing                                        # drawn with the slates they stand beside: hearth_kerbs


@model("Fire front")
def fire_front(m, s, w, d, h):
    """A low cast-iron bar across the fire's mouth, on stubby feet: it keeps the logs in, and lets the embers out over it."""
    n = max(2, round(d / .32))
    for k in range(n + 1):
        y = -d / 2 + .012 + k * (d - .024) / n
        m.turned("iron", "#1d1d20", [(0, 0), (.014, 0), (.014, .008), (.008, .014), (.007, h - .02), (.011, h - .012), (.011, h - .005), (.005, h), (0, h)], (0, y, 0), sides=14)
    for z, r in ((h - .016, .0075), (h * .42, .0055)):
        m.rod("iron", "#232326", (0, -d / 2 + .004, z), (0, d / 2 - .004, z), r, 12)
    for k in range(int(d / .05)):
        y = -d / 2 + .04 + k * .05
        m.rod("iron", "#1d1d20", (0, y, h * .42), (0, y, h - .016), .0032, 8)


@model("Globe")
def globe(m, s, w, d, h):
    """A world globe on its turned stand: it goes with the atlas."""
    by = h / .078
    m.at = m.at @ Matrix.Scale(by, 4)
    things.globe(m, .07, .07, .062, .07)


@model("Bookend")
def bookend(m, s, w, d, h):
    """A heavy brass bookend: a plate, an upright, and a ball on a stalk for the hand."""
    m.box("brass", BRASS, (w, d, .006), soft=.002)
    m.box("brass", BRASS, (w, .008, h * .8), (0, d / 2 - .004, 0), .002, corner=.0)
    m.turned("brass", toned(BRASS, .9), [(0, 0), (.02, 0), (.018, .006), (.006, .012), (.005, h * .42), (.012, h * .5), (.026, h * .66), (.03, h * .8), (.024, h * .94), (.01, h), (0, h)], (0, -.004, .006), sides=24)


@model("Floor vase")
def floor_vase(m, s, w, d, h):
    """A tall stoneware vase in the corner, with dried grasses standing in it."""
    r, tall = w / 2, h * .62
    m.turned("gloss", "#54707a", [(0, 0), (r * .6, 0), (r * .66, .006), (r, tall * .34), (r * .96, tall * .56), (r * .5, tall * .86), (r * .46, tall * .95), (r * .58, tall), (r * .5, tall), (r * .38, tall * .94)], sides=32)
    m.turned("gloss", "#e2ddd0", [(r * 1.003, tall * .3), (r * 1.006, tall * .36), (r * .99, tall * .42)], sides=32)
    # Dried grasses, standing nearly straight: anything that leant out would hang over the road from where the driver sits.
    for i in range(9):
        a, lean = i * 2.4, .012 + .01 * (i % 4)
        top = (lean * 2 * math.cos(a), lean * 2 * math.sin(a), h * (1.0 + .1 * (i % 3)))
        m.hose("matte", "#c9b78a", [(0, 0, tall * .9), (lean * math.cos(a), lean * math.sin(a), h * .85), top], .0022, 5)
        m.turned("cloth", ("#e2d5b0", "#d6c59a", "#ecdfc0")[i % 3], [(0, 0), (.009, .01), (.012, .04), (.008, .08), (0, .1)], top, (.1 * math.sin(a), .1 * math.cos(a), 0), 8)


@model("Vacuum dock")
def vacuum_dock(m, s, w, d, h):
    """The robot vacuum's charging dock: a white tower against the wall, a plate for it to ride on to, and its lead to the socket."""
    m.box("plastic", "#ece7dc", (w * .8, d * .34, h), (0, d * .33, 0), .012, steps=3, corner=.02)
    m.box("plastic", "#d9d3c6", (w, d * .7, .008), (0, -d * .12, 0), .003, corner=.03)
    for x in (-.03, .03):
        m.box("alloy", "#c9ccd2", (.018, .03, .0012), (x, -d * .05, .008), 0)
    m.box("gloss", "#17181b", (w * .5, .002, h * .3), (0, d * .16 - .001, h * .5), .001)
    m.turned("glow", "#59e08a", [(0, 0), (.004, 0), (.003, .0015), (0, .002)], (w * .28, d * .16 - .001, h * .82), FRONT, 8)
    m.hose("matte", "#e3ded2", [(w * .3, d * .45, .006), (w * .55, d * .4, .004), (w * .8, d * .2, .004), (w * 1.1, d * .46, .004), (w * 1.5, d * .47, .004)], .004, 6)


@model("Tambourine")
def tambourine(m, s, w, d, h):
    """A tambourine from the music corner: a wooden hoop, a skin, and pairs of jingles in its slots."""
    r = w / 2 * 1.06
    m.turned("timber", "#c98a52", [(r * .94, 0), (r, 0), (r, h), (r * .94, h)], sides=36)
    m.turned("satin", "#efe6d2", [(0, h - .002), (r * .95, h - .002)], sides=32)
    for k in range(6):
        a = k * PI / 3
        for z in (h * .3, h * .55):
            m.turned("brass", BRASS, [(0, 0), (.013, 0), (.011, .002), (0, .003)], (r * 1.01 * math.cos(a), r * 1.01 * math.sin(a), z), (.3, 0, a), 12)


@model("Waste basket")
def waste_basket(m, s, w, d, h):
    """A wicker waste-paper basket, with what has been screwed up and thrown at it."""
    r = w / 2
    m.turned("wicker", "#a9743e", [(0, 0), (r * .72, 0), (r * .78, .01), (r, h), (r * .94, h), (r * .72, .014), (0, .014)], sides=32)
    m.turned("wicker", "#9c7446", [(r * .99, h - .012), (r * 1.04, h - .004), (r * .99, h + .004), (r * .93, h - .004)], sides=32)
    for x, y, z, size in ((.02, .01, h * .55, .05), (-.04, .03, h * .62, .045), (.0, -.04, h * .68, .04)):
        making.crumple(m, size, (x, y, z))
    making.crumple(m, .045, (r + .09, -.05, .0))


@model("Door mat")
def door_mat(m, s, w, d, h):
    mat = m.box("felt", "#6a5a44", (w, d, h), soft=.004)
    tinted(mat, lambda x, y, z: 1 + .18 * (math.sin(x * 300) > 0))
    m.text("matte", "#2a241c", "WIPE YOUR TYRES", .07, (0, -d * .1, h + .0004), wide=w * .8)


@model("Trainers")
def trainers(m, s, w, d, h):
    """Somebody's running shoes, toed off on the mat."""
    for x, turn in ((-w * .24, .1), (w * .24, -.25)):
        with m.moved((x, 0, 0), turn):
            m.pebble("matte", "#efece4", (w * .36, d * 1.25, h * .3), (0, 0, 0), square=.4, cuts=5)
            m.pebble("cloth", "#3f6f9a", (w * .34, d * 1.2, h * .75), (0, 0, h * .2), square=.3, cuts=6)
            m.pebble("matte", "#1c1d20", (w * .2, d * .5, h * .2), (0, -d * .28, h * .8), square=.2, cuts=3)
            m.box("matte", "#efece4", (w * .3, .012, h * .3), (0, d * .2, h * .5), .004, turn=(0, 0, .4))
            for k in range(4):
                m.rod("cloth", "#f4f2ea", (-w * .07, d * (.02 + k * .1), h * .86 - k * .004), (w * .07, d * (.06 + k * .1), h * .86 - k * .004), .003, 5)


@model("Bottle crate")
def bottle_crate(m, s, w, d, h):
    """A wine merchant's crate with six bottles lying in it in straw, each its own."""
    pine = "#e6c08c"
    m.box("timber", pine, (w, d, .010), (0, 0, .004), .001)
    for y in (-1, 1):
        for z in (.0, h * .52):
            m.box("timber", toned(pine, 1 - .05 * (z > 0)), (w, .010, h * .44), (0, y * (d / 2 - .005), z + .004), .0015)
    for x in (-1, 1):
        m.box("timber", toned(pine, .93), (.012, d - .02, h), (x * (w / 2 - .006), 0, 0), .0015)
        m.box("matte", "#2a1d14", (.0008, .09, .022), (x * (w / 2 + .0002), 0, h * .66), 0)
    m.text("matte", "#5a2a20", "CHATEAU LEDGE", .030, (0, -d / 2 - .0006, h * .16), FRONT, wide=w * .8)
    for k in range(70):                                                   # straw
        a, x, y = k * 2.4, (w - .06) * (((k * 37) % 70) / 70 - .5), (d - .05) * (((k * 23) % 70) / 70 - .5)
        m.hose("matte", ("#d9bd78", "#c9a862", "#e6cf92")[k % 3], [(x - .03 * math.cos(a), y - .012 * math.sin(a), .03 + .02 * (k % 3)), (x, y, .045 + .02 * (k % 3)), (x + .03 * math.cos(a), y + .012 * math.sin(a), .03 + .018 * (k % 4))], .0011, 3)
    looks = (("#1f3a26", "#efe4c8", "#7a1f24"), ("#3a1a1c", "#d9c9a0", "#1c1d20"), ("#2a4a34", "#f4efe2", "#c9a24a"), ("#5a6a3a", "#e9d9b0", "#2f4a5e"), ("#1c2420", "#b23a2e", "#d9b23a"), ("#4a2a1c", "#e2e6e0", "#3f6f78"))
    for k, (glass, label, cap) in enumerate(looks):
        y, end = -d / 2 + .042 + (k % 3) * (d - .084) / 2, -1 if k < 3 else 1
        r = .034
        with m.moved((end * w * .235, y, .058 + (.02 if k % 3 == 1 else 0)), (0 if end < 0 else PI) + .05 * (k - 2)):
            # In here the bottle lies along x, its neck towards the crate's middle.
            prof = [(0, 0), (r * .8, 0), (r, .006), (r, .118), (r * .86, .136), (r * .42, .156), (r * .38, .19), (0, .19)]
            m.turned("gloss", glass, prof, (-.092, 0, 0), (0, PI / 2, 0), 22)
            m.turned("satin", label, [(r * 1.006, 0), (r * 1.006, .06)], (-.066, 0, 0), (0, PI / 2, 0), 22)
            m.turned("satin", cap, [(r * 1.012, 0), (r * 1.012, .008)], (-.044, 0, 0), (0, PI / 2, 0), 22)
            m.turned("satin", cap, [(r * .60, 0), (r * .47, .012), (r * .45, .036), (r * .38, .040), (0, .040)], (.060, 0, 0), (0, PI / 2, 0), 16)


@model("Extension lead")
def extension_lead(m, s, w, d, h):
    """A four-way extension lead, three of its sockets in use, its flex wandering off along the skirting."""
    m.box("plastic", "#ece7dc", (w, d, h * .8), (0, 0, 0), .005, steps=2, corner=.014)
    for k in range(4):
        x = -w / 2 + .055 + k * (w - .09) / 3
        for px, py, sx, sy in ((0, .013, .004, .008), (-.011, -.008, .008, .004), (.011, -.008, .008, .004)):
            m.box("matte", "#26282c", (sx, sy, .0004), (x + px, py, h * .8), 0)
        if k == 2:
            continue
        c = ("#1c1d20", "#f4f1e8", "", "#2b2d32")[k]
        m.box("plastic", c, (.046, .048, .022), (x, 0, h * .8), .006, steps=2, corner=.012)
        away = (-1, 1, 1, 1)[k]
        m.hose("matte", c, making.curved([Vector(p) for p in ((x, -.02, h * .8 + .010), (x + .004, -.05, h * .5), (x + away * .05, -.075, .004), (x + away * .17, -.055 - .01 * k, .004), (x + away * .3, -.09 + .012 * k, .004), (x + away * .43, .10, .004))], 6), .0032, 6)
    m.turned("glow", "#ff5a3c", [(0, 0), (.004, 0), (.003, .0016), (0, .002)], (-w / 2 + .014, 0, h * .8), sides=8)
    m.hose("matte", "#e6e1d4", making.curved([Vector(p) for p in ((-w / 2, 0, .012), (-w / 2 - .05, .01, .005), (-w / 2 - .12, .07, .004), (-w / 2 - .06, .12, .004), (-w / 2 + .03, .11, .004), (-w / 2 + .2, .125, .004), (w / 2 + .5, .13, .004))], 6), .0036, 6)


@model("Satchel")
def satchel(m, s, w, d, h):
    """A leather satchel dropped by the door, a folder and a folded paper sticking out from under its flap."""
    hide_ = "#9a5f38"
    m.box("leather", toned(hide_, .86), (w, d, h * .82), (0, 0, 0), .022, steps=3, corner=.03)
    m.box("card", "#3f6f78", (w * .6, .05, .004), (-w * .12, d / 2 + .008, h * .44), .001, turn=(0, 0, .04))
    m.box("pages", "#efe9da", (w * .5, .05, .008), (w * .14, d / 2 + .004, h * .52), .001, turn=(0, 0, -.05))
    m.box("leather", hide_, (w + .010, d * .80, .006), (0, d * .11, h * .82), .003, corner=.03)
    m.box("leather", hide_, (w + .010, .006, h * .5), (0, d / 2 + .004, h * .36), .003)
    for side in (-1, 1):
        x = side * w * .27
        m.box("leather", "#5f3820", (.030, d * .92, .004), (x, .012, h * .82 + .005), .0012)
        m.box("brass", BRASS, (.040, .026, .005), (x, -d * .33, h * .82 + .006), .0015)
        m.box("leather", "#5f3820", (.022, .014, .0052), (x, -d * .33, h * .82 + .0066), 0)
        for k in range(3):
            m.turned("matte", "#2a180e", [(0, 0), (.0022, 0)], (x, -d * .16 + k * .022, h * .82 + .0094), sides=8)
    for y in (-d * .285, d * .50):                                        # stitches along the flap
        m.hose("matte", "#e2c79a", [(-w / 2 + .02, y, h * .82 + .0062), (w / 2 - .02, y, h * .82 + .0062)], .0009, 3)
    m.hose("leather", "#5f3820", making.curved([Vector(p) for p in ((-w / 2, .02, h * .5), (-w / 2 - .06, -.04, .02), (-w / 2 - .02, -d / 2 - .06, .008), (w * .1, -d / 2 - .035, .008), (w * .45, -d / 2 - .055, .008), (w / 2 + .05, -.02, .02), (w / 2, .03, h * .5))], 6), .011, 6, flat=.3)


@model("Dog bed")
def dog_bed(m, s, w, d, h):
    """A dog's bed, out for its walk: a fat tweed rim, dipped at the front, a hollow in the cushion, a rope toy and a biscuit."""
    n, rim = 40, .052
    points, radii = [], []
    for k in range(n):
        a = k * 2 * PI / n
        dip = max(0, -math.sin(a)) ** 6
        points.append(((w / 2 - rim) * math.cos(a), (d / 2 - rim) * math.sin(a), rim * (1.15 - .5 * dip)))
        radii.append(rim * (1 - .34 * dip) * (1 + .03 * math.sin(k * 2.1)))
    m.hose("twill", "#5f6f5a", points, radii, 14, closed=True)
    m.hose("twill", "#c9b78a", [(x * 1.0, y * 1.0, z + r * .99) for (x, y, z), r in zip(points, radii)], .0035, 5, closed=True)
    pad = m.pebble("felt", "#d9cdb0", (w - .10, d - .10, .07), (0, 0, .004), square=.15, cuts=8)
    for v in pad.data.vertices:
        v.co.z -= .022 * max(0, 1 - ((v.co.x + .05) / (w * .28)) ** 2 - (v.co.y / (d * .28)) ** 2) * (v.co.z > .03)
    tinted(pad, lambda x, y, z: 1 + .10 * lumps((x, y, z), .05, 3))
    with m.moved((w * .12, -d * .06, .078), .7):
        for k, c in enumerate(("#c8483c", "#efe6d2", "#2f5f9e")):
            m.hose("cloth", c, [(x, .008 * math.sin(x * 90 + k * 2.1), .008 * math.cos(x * 90 + k * 2.1)) for x in (-.07 + .007 * i for i in range(21))], .0062, 6)
        for x in (-.074, .074):
            m.pebble("cloth", "#efe6d2", (.030, .034, .032), (x, 0, -.016), square=.1, cuts=4)
            for k in range(7):
                a = k * .9
                m.rod("cloth", ("#c8483c", "#efe6d2", "#2f5f9e")[k % 3], (x * 1.1, 0, 0), (x * 1.55, .02 * math.sin(a * 2), .012 * math.cos(a)), .0024, 4)
    m.cut("matte", "#c98a4a", [(.028 * math.cos(a) + .012 * math.copysign(1, math.cos(a)), .011 * math.sin(a) * (1 + .7 * abs(math.cos(a)) ** 3)) for a in (k * PI / 12 for k in range(24))], .010, (-w * .2, d * .08, .062), (0, 0, .5), soft=.002, smooth=True)


@model("Guitar")
def guitar(m, s, w, d, h):
    """An acoustic guitar out of its case, on its back: a spruce top, dark sides, a rosette, frets, six strings and their pegs."""
    spruce, side, dark = "#e6b46c", "#6a3a22", "#2a1a14"
    long = w * .49                                                        # the body; its bottom is at the left
    x0 = -w / 2
    half = lambda t: d / 2 * (math.sin(PI * min(1, t / .56)) ** .5 if t < .28 else (.80 + .20 * math.cos(PI * (t - .28) / .34)) if t < .62 else (.60 + .14 * math.sin(PI * (t - .62) / .30)) if t < .92 else .60 * math.sqrt(max(0, 1 - ((t - .92) / .08) ** 2)))
    ts = [k / 48 for k in range(49)]
    upper = [(x0 + long * t, max(.0005, half(t))) for t in ts]
    outline = upper + [(x, -y) for x, y in upper[::-1]][1:-1]
    m.cut("gloss", side, outline, h * .80, (0, 0, 0), soft=.004, smooth=True)
    m.cut("satin", "#efe0bf", [(x0 + long / 2 + (x - x0 - long / 2) * 1.002, y * 1.004) for x, y in outline], .005, (0, 0, h * .80), soft=.001, smooth=True)
    top = h * .80 + .005
    m.cut("timber", spruce, [(x0 + long / 2 + (x - x0 - long / 2) * .985, y * .975) for x, y in outline], .0012, (0, 0, top), smooth=True)
    hole = x0 + long * .66
    top += .0012
    for r, c, lift in ((.058, dark, .0003), (.056, "#e9d9b0", .0014), (.053, side, .0025), (.050, "#e9d9b0", .0036), (.047, "#0c0a09", .0047)):
        m.turned("matte", c, [(r, 0), (0, 0)], (hole, 0, top + lift), sides=32)
    m.cut("gloss", "#3a1f16", [(hole - .012 + .085 * math.cos(a) * (1.1 if math.cos(a) < 0 else .5), -.062 - .034 * math.sin(a)) for a in (k * PI / 10 for k in range(20))], .0008, (0, 0, top), smooth=True)
    bridge = x0 + long * .27
    m.box("walnut", dark, (.030, .155, .008), (bridge, 0, top), .003, corner=.008)
    m.box("satin", "#f3ecd8", (.0025, .075, .004), (bridge + .006, 0, top + .008), .0005)
    # The neck, its fingerboard with frets and dots, and the head with six pegs.
    neck0, neck1 = x0 + long * .80, w / 2 - .155
    m.box("walnut", "#5a3423", (neck1 - x0 - long + .05, .046, .018), ((neck1 + x0 + long) / 2, 0, top - .014), .006, steps=2)
    m.box("satin", dark, (neck1 - neck0, .052, .006), ((neck0 + neck1) / 2, 0, top + .001), .0012)
    scale = neck1 - bridge
    for k in range(1, 19):
        x = neck1 - scale * (1 - 2 ** (-k / 12))
        if x < neck0 + .004:
            break
        m.box("alloy", "#d9dce0", (.0016, .050, .0014), (x, 0, top + .007), 0)
        if k in (3, 5, 7, 9, 12):
            before = neck1 - scale * (1 - 2 ** (-(k - 1) / 12))
            for y in ((-.013, .013) if k == 12 else (0,)):
                m.turned("satin", "#efe9da", [(.0034, 0), (0, 0)], ((x + before) / 2, y, top + .0073), sides=12)
    m.box("satin", "#f3ecd8", (.004, .050, .004), (neck1, 0, top + .006), .0005)
    m.cut("gloss", "#3f2418", [(neck1, -.024), (neck1 + .03, -.036), (w / 2 - .004, -.040), (w / 2, -.026), (w / 2 - .006, 0), (w / 2, .026), (w / 2 - .004, .040), (neck1 + .03, .036), (neck1, .024)], .014, (0, 0, top - .012), soft=.002)
    m.text("satin", "#e9d9b0", "Ledge", .020, (w / 2 - .052, 0, top + .0024), (0, 0, -PI / 2), wide=.05)
    for k in range(6):
        y, peg = (k - 2.5) * .0076, (neck1 + .042 + .036 * (k if k < 3 else 5 - k), (-.026 if k < 3 else .026))
        m.rod("brass" if k < 3 else "alloy", "#c9a24a" if k < 3 else "#d9dce0", (bridge + .004, y * 1.35, top + .0112), (neck1, y, top + .0095), .0007, 4)
        m.rod("brass" if k < 3 else "alloy", "#c9a24a" if k < 3 else "#d9dce0", (neck1, y, top + .0095), (*peg, top + .008), .0007, 4)
        m.rod("alloy", "#d9dce0", (*peg, top), (*peg, top + .010), .0035, 8)
        m.pebble("satin", "#efe6d2", (.014, .020, .010), (peg[0], peg[1] + math.copysign(.028, peg[1]), top - .010), square=.3, cuts=3)
    # A plectrum, forgotten on its top.
    m.cut("gloss", "#2f8f86", [(0, -.014), (.010, .004), (.008, .010), (-.008, .010), (-.010, .004)], .0012, (x0 + long * .46, d * .22, top), (0, 0, .6), smooth=True)


@model("Jigsaw")
def jigsaw(m, s, w, d, h):
    """A jigsaw, its edges done and its picture filling in from one side: hills, a lake and a red barn. The rest lies about it."""
    nx, ny = 15, 10
    px, py = w / nx, d / ny

    def shade(i, j):
        u, v = (i + .5) / nx, (j + .5) / ny
        hill = .52 + .13 * math.sin(u * 7) + .05 * math.sin(u * 17)
        if .62 < u < .76 and .30 < v < .52:
            return "#b23a2e" if v < .46 else "#6a2a24"
        if v > hill + .13:
            return ("#8fc0dc", "#a9cfe2", "#dfe9ea")[(i * 3 + j * 5) % 7 % 3]
        if v > hill:
            return ("#6f8f9a", "#7f9aa0")[(i + j) % 2]
        if v < .22 and u < .6:
            return ("#4f86a8", "#5f98b5")[(i + 2 * j) % 2]
        return ("#6f9a4a", "#5f8a42", "#86a854", "#c9a84a")[(i * 5 + j * 3) % 11 % 4]

    def piece(i, j, at, turn, k):
        """One piece, with a tab on two sides and, as if cut out of it, its neighbour's on the others."""
        out = []
        for side in range(4):
            a = side * PI / 2
            wide, deep = (px, py) if side % 2 == 0 else (py, px)
            tab = 1 if (i + j + side) % 2 == 0 else -1
            if (side == 0 and j == 0) or (side == 1 and i == nx - 1) or (side == 2 and j == ny - 1) or (side == 3 and i == 0):
                tab = 0
            line = [(-wide / 2, -deep / 2)]
            if tab:
                line += [(-wide * .10, -deep / 2)] + [(wide * .13 * math.cos(b), -deep / 2 - tab * (.16 * deep + .13 * wide * math.sin(b))) for b in (PI * 1.2 - PI * 1.4 * q / 6 for q in range(7))] + [(wide * .10, -deep / 2)]
            out += [(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)) for x, y in line]
        c = toned(shade(i, j), 1 + .05 * ((i * 7 + j * 3) % 5 - 2))
        by = .975
        m.cut("card", c, [(x * by, y * by) for x, y in out], .0021, (at[0], at[1], .0005 + k), (0, 0, turn))

    left = []
    for i in range(nx):
        for j in range(ny):
            done = i in (0, nx - 1) or j in (0, ny - 1) or i + 1.5 * math.sin(j * 1.7) < nx * .52
            if done:
                piece(i, j, (-w / 2 + (i + .5) * px, -d / 2 + (j + .5) * py), 0, 0)
            else:
                left.append((i, j))
    for k, (i, j) in enumerate(left):                                     # still to do: some in the hole, the others beside it
        a = k * 2.4
        if k % 2:
            at = (w * .20 + w * .20 * math.sqrt((k + 1) / len(left)) * math.cos(a), d * .34 * math.sqrt((k + 1) / len(left)) * math.sin(a))
        else:
            at = (w * .06 + (k / len(left) - .5) * w * .8, -d / 2 - .05 - .035 * ((k // 2) % 3))
        piece(i, j, at, a * 3, .0004 + .00035 * k)              # no two at one height, where they overlap


@model("Jigsaw lid")
def jigsaw_lid(m, s, w, d, h):
    """The lid of its box, picture up, to work from."""
    m.box("board", "#24506a", (w, d, h), (0, 0, 0), .002)
    m.box("card", "#8fc0dc", (w - .02, d * .72, .0003), (0, d * .10, h), 0)
    top = h + .0004
    wide = w - .02
    m.flat("card", "#7f9aa0", [(-wide / 2, -.02)] + [(-wide / 2 + wide * k / 16, .045 + .018 * math.sin(k * .9) + .008 * math.sin(k * 2.3)) for k in range(17)] + [(wide / 2, -.02)], (0, 0, top))
    m.flat("card", "#6f9a4a", [(-wide / 2, d * -.26)] + [(-wide / 2 + wide * k / 16, .012 + .012 * math.sin(k * .6 + 2)) for k in range(17)] + [(wide / 2, d * -.26)], (0, 0, top + .0003))
    m.flat("card", "#4f86a8", [(-wide / 2, d * -.26), (wide * .08, d * -.26), (-.02, -.028), (-wide * .3, -.018), (-wide / 2, -.022)], (0, 0, top + .0006))
    m.box("card", "#b23a2e", (.050, .030, .0003), (wide * .2, -.018, top + .0006), 0)
    m.flat("card", "#6a2a24", [(-.030, 0), (.030, 0), (.018, .016), (-.018, .016)], (wide * .2, -.003, top + .0009))
    m.text("matte", "#f3e9c9", "THE RED BARN  150 PIECES", .014, (0, -d * .39, h + .0004), wide=w - .05)


@model("Toy drum")
def toy_drum(m, s, w, d, h):
    """A child's tin drum, red with gold rims and white cord, and its two sticks."""
    r = w / 2
    m.turned("gloss", "#c23a2f", [(0, 0), (r * .96, 0), (r * .96, h), (0, h)], sides=32)
    m.turned("satin", "#efe6d2", [(0, h + .0006), (r * .93, h + .0006)], sides=28)
    for z in (0, h - .012):
        m.turned("brass", BRASS, [(r * .96, z), (r, z + .002), (r, z + .01), (r * .96, z + .012)], sides=32)
    n = 14
    m.hose("matte", "#f3efe2", [(r * .975 * math.cos(k * PI / n), r * .975 * math.sin(k * PI / n), .012 if k % 2 else h - .012) for k in range(2 * n)], .0016, 4, closed=True)
    for a, b in (((-r * .7, -r * .3, h + .008), (r * .6, r * .1, h + .008)), ((-r * .5, r * .5, h + .008), (r * .7, -r * .45, h + .014))):
        m.rod("timber", "#e8cf9f", a, b, .0045, 8)
        m.turned("timber", "#e8cf9f", [(.007 * math.sin(t), .007 - .007 * math.cos(t)) for t in (i * PI / 6 for i in range(7))], (b[0], b[1], b[2] - .007), sides=10)


def firelog(m, long, r, seed, burnt=False):
    """A log lying along y: rough bark, not quite straight, with pale sawn ends and their rings. `burnt` chars it."""
    rows, sides, n = [], 18, max(8, round(long / .022))
    bm = bmesh.new()
    for k in range(n + 1):
        y = (k / n - .5) * long
        bend = (.10 * r * math.sin(5 * y / long + seed), .16 * r * math.sin(3 * y / long + 2 * seed))
        row = []
        for i in range(sides):
            a = i * 2 * PI / sides
            ridge = .10 * abs(math.sin(4.5 * a + .8 * math.sin(y * 24 + seed))) + .08 * lumps((math.cos(a) * r * 3, y, math.sin(a) * r * 3), .03, seed)
            far = r * (.92 + ridge)
            row.append(bm.verts.new((far * math.cos(a) + bend[0], y, far * math.sin(a) + bend[1])))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(sides):
            bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
    bark = m.add(bm, "bark", "#5a4738" if burnt else ("#8a6b52", "#7a5c46", "#93765c")[seed % 3])
    if burnt:                                                             # black in the middle of the fire, brown still at its ends
        tinted(bark, lambda x, y, z: (.16 + .9 * max(0, abs(y) / long * 2 - .62) + .22 * max(0, lumps((x, y, z), .018, seed))))
    else:
        tinted(bark, lambda x, y, z: 1 + .28 * lumps((x, y * .4, z), .014, seed))
    for end in (-1, 1):
        for k, (share, c) in enumerate(((.95, "#4a3324"), (.86, "#d8b888"), (.62, "#b8935f"), (.55, "#dcbf92"), (.32, "#b8935f"), (.25, "#d8b888"))):
            face = bmesh.new()
            ring_ = [face.verts.new((r * share * math.cos(a), end * (long / 2 + .0004 * (k + 1)), r * share * math.sin(a))) for a in (i * 2 * PI / sides for i in range(sides))]
            face.faces.new(ring_ if end < 0 else ring_[::-1])
            m.add(face, "matte", toned(c, .42 if burnt else 1), (0.10 * r * math.sin(5 * end * .5 + seed), 0, .16 * r * math.sin(3 * end * .5 + 2 * seed)), as_drawn=True)


@model("Fire logs")
def fire_logs(m, s, w, d, h):
    """An iron basket grate with burning logs on it: charred, cracked with fire along their undersides, over a bed of embers and ash."""
    iron = "#1a1a1c"
    for k in range(9):
        y = -d / 2 + (k + .5) * d / 9
        m.hose("iron", iron, [(-w / 2, y, .05), (w / 2, y, .05), (w / 2 + .02, y, .062), (w / 2 + .03, y, .085)], .0055, 6)
    for x in (-w * .35, w * .35):
        m.rod("iron", iron, (x, -d / 2, .046), (x, d / 2, .046), .007, 6)
        for y in (-d / 2 + .02, d / 2 - .02):
            m.rod("iron", iron, (x, y, 0), (x, y, .05), .008, 6)
    # Ash under the grate, and the bed of embers on it, brightest in the middle.
    ash = m.pebble("coal", "#3f3a36", (w * 1.1, d * .92, .03), (0, 0, -.004), square=.4, cuts=7)
    tinted(ash, lambda x, y, z: 1 + .35 * lumps((x, y, z), .015, 2))
    for k in range(120):
        a, far = k * 2.4, math.sqrt((k + .5) / 120)
        x, y = w * .42 * far * math.cos(a), d * .44 * far * math.sin(a)
        size = .012 + .011 * ((k * 7) % 5) / 4
        hot = far < .5 or k % 3 == 0
        coal = m.pebble("glow" if hot else "coal", ("#ff7a1c", "#ff5a12", "#f0480e", "#ff9430")[k % 4] if hot else ("#2a1a14", "#4a4440")[k % 2], (size * 1.3, size * 1.2, size), (x, y, .053 + .005 * (k % 3)), square=.86, cuts=4, turn=(.4 * (k % 3), .3 * (k % 4), k))
        if hot:                                                           # a grey crust on top, and the fire showing low down and in its cracks
            tinted(coal, lambda px, py, pz: max(.05, min(1, 1.15 * max(0, min(1, 1.15 - pz / size * 1.5)) * (.35 + .65 * abs(lumps((px, py, pz), .0035, k))) + .9 * max(0, abs(lumps((px, py, pz), .0025, k + 7)) - .55))))
    for k, (x, y, z, long, r, turn, roll) in enumerate(((-.05, .0, .105, .46, .042, .05, 0), (.045, -.03, .1, .40, .036, -.12, 0), (-.005, .03, .172, .34, .037, .62, .10), (.0, -.12, .168, .25, .028, -.75, -.12))):
        with m.moved((x, y, z), turn, 0, roll):
            firelog(m, long, r, k + 1, True)
            for q in range(6):                                            # fire in the cracks, low on the log's front
                a = -.5 - .22 * (q % 3)
                yy = (q - 2.5) * long * .13
                m.hose("glow", ("#ff6a1a", "#ffa53a")[q % 2], [(r * .99 * math.cos(a + .1 * t), yy + (t - 1) * long * .05, r * .99 * math.sin(a + .1 * t) + .003 * (t % 2)) for t in range(3)], .0022, 4)


@model("Log basket")
def log_basket(m, s, w, d, h):
    r = w / 2
    basket = m.turned("wicker", "#d9b27a", [(r * .8, 0), (r * .86, .004), (r, h * .7), (r * 1.02, h * .72), (r * .98, h * .74), (r * .92, h * .7), (r * .78, .008), (0, .008)], sides=32)
    for i, (a, tip) in enumerate(((.3, .9), (2.2, .8), (4.1, 1), (5.3, .7))):
        x, y = r * .45 * math.cos(a), r * .45 * math.sin(a)
        lean = Vector((x * .3, y * .3, h * (.9 + .3 * tip)))
        with m.moved((x * 1.15, y * 1.15, lean.z / 2 + .01), a, tip=.10):
            with m.moved((0, 0, 0), 0, 0, PI / 2):
                firelog(m, lean.z, r * .3, i)


@model("Coal scuttle")
def coal_scuttle(m, s, w, d, h):
    r = w / 2
    m.turned("iron", "#3c3f44", [(r * .62, 0), (r * .66, .006), (r, h * .78), (r * 1.04, h * .8), (r * .98, h * .8), (r * .64, .01), (0, .01)], sides=30)
    m.turned("brass", BRASS, [(r * 1.0, h * .76), (r * 1.05, h * .79), (r * 1.0, h * .82)], sides=30)
    for k in range(20):
        a = k * 2.4
        m.pebble("coal", ("#17171a", "#232327", "#0f0f11")[k % 3], (.03, .026, .022), (r * .7 * math.cos(a) * ((k + 2) / 22) ** .5, r * .7 * math.sin(a) * ((k + 2) / 22) ** .5, h * .68 + .01 * (k % 3)), cuts=2, turn=(k, k * .7, 0))
    m.hose("brass", BRASS, [(-r, 0, h * .78), (-r * .8, 0, h * 1.15), (0, 0, h * 1.3), (r * .8, 0, h * 1.15), (r, 0, h * .78)], .005, 8)


@model("Fire irons")
def fire_irons(m, s, w, d, h):
    """A stand with a poker, tongs, a brush and a shovel hung on it."""
    r = w / 2
    m.turned("brass", BRASS, [(r, 0), (r, .008), (r * .3, .02), (.008, .03), (.007, h - .03), (.014, h - .02), (.014, h - .008), (0, h)], sides=24)
    m.rod("brass", BRASS, (-r * .8, 0, h * .82), (r * .8, 0, h * .82), .004, 8)
    m.rod("brass", BRASS, (0, -r * .8, h * .82), (0, r * .8, h * .82), .004, 8)
    for i, (x, y) in enumerate(((-r * .8, 0), (r * .8, 0), (0, -r * .8), (0, r * .8))):
        m.rod("iron", "#232327", (x, y, h * .82), (x * .9, y * .9, .05), .0035, 6)
        m.turned("brass", BRASS, [(.006, 0), (.008, .01), (0, .02)], (x, y, h * .82), sides=10)
        if i == 1:
            m.box("iron", "#232327", (.04, .05, .004), (x * .9, y * .9, .02), .001, turn=(.3, 0, 0))
        if i == 2:
            m.turned("matte", "#3a2a20", [(.004, 0), (.018, .01), (.02, .05), (0, .05)], (x * .9, y * .9, .0), sides=12)


@model("Bellows")
def bellows(m, s, w, d, h):
    for z, c in ((0, "#7a4a30"), (h * .7, "#8a5636")):
        m.cut("timber", c, [(.5 * w * math.sin(a) * (1 - .25 * math.cos(a)), .34 * d * (-math.cos(a)) - .04 * d) for a in (i * math.pi / 12 for i in range(24))], h * .28, (0, 0, z), soft=.003)
    m.box("leather", "#5a2c22", (w * .8, d * .6, h * .42), (0, -.02 * d, h * .28), .006)
    m.rod("brass", BRASS, (0, d * .26, h * .5), (0, d * .5, h * .5), .007, 10)
    m.rod("timber", "#8a5636", (0, -d * .38, h * .85), (0, -d * .5, h * .85), .012, 10)


@model("Matchbox")
def matchbox(m, s, w, d, h):
    m.box("card", "#c8402f", (w, d, h), soft=.001)
    m.box("card", "#f1e3b8", (w * .7, d * .6, .0004), (0, 0, h), 0)
    m.text("satin", "#2b2f38", "SAFETY", .012, (0, 0, h + .0006), wide=w * .6)
    m.box("matte", "#4a3526", (w - .002, .0004, h * .7), (0, -d / 2 - .0002, h * .15), 0)


@model("Mantel clock")
def mantel_clock(m, s, w, d, h):
    m.box("walnut", "#b89a86", (w, d, h * .16), soft=.004)
    m.cut("walnut", "#cdb6a4", [(w / 2 * math.cos(a), d / 2 * (.2 + .95 * math.sin(a))) for a in (i * math.pi / 16 for i in range(17))][::-1], w * .9, (-w * .45, 0, h * .16 + d * .0), (math.pi / 2, 0, math.pi / 2), soft=.003)
    face = w / 2 + .001
    m.turned("ivory", "#f3ecd8", [(d * .3, 0), (d * .3, .002), (0, .002)], (face, 0, h * .55), RIGHT, 28)
    m.turned("brass", BRASS, [(d * .33, 0), (d * .34, .003), (d * .3, .004)], (face, 0, h * .55), RIGHT, 28)
    for long, a in ((d * .2, .9), (d * .26, 2.4)):
        m.rod("matte", BLACK, (face + .004, 0, h * .55), (face + .004, long * math.cos(a), h * .55 + long * math.sin(a)), .0025, 6)


@model("Candlestick")
def candlestick(m, s, w, d, h):
    r = w / 2
    m.turned("brass", BRASS, [(r, 0), (r, .006), (r * .4, .014), (r * .3, h * .3), (r * .5, h * .34), (r * .3, h * .38), (r * .3, h * .52), (r * .62, h * .56), (r * .62, h * .6), (0, h * .6)], sides=20)
    m.turned("satin", "#f1e9d6", [(r * .36, h * .6), (r * .36, h * .97), (r * .2, h), (0, h)], sides=14)
    m.rod("matte", "#1d1a18", (0, 0, h), (.001, 0, h + .012), .001, 5)


@model("Picture")
def picture(m, s, w, d, h):
    """A landscape in a gilt frame over the mantelpiece, facing the room."""
    m.box("brass", "#b08d3c", (.03, d, h), (.015, 0, 0), .008, steps=2)
    m.box("matte", "#f0eadb", (.002, d - .09, h - .09), (.031, 0, .045), 0)
    m.printed("arches", (d - .16, h - .16), (.0325, 0, h / 2), RIGHT)


# ------------------------------------------------------------------ along the back wall
@model("Grandfather clock")
def grandfather_clock(m, s, w, d, h):
    """A longcase clock: plinth, a trunk with a glass door for the pendulum (which the game swings), and the hood with its dial."""
    wood, dark = "#b08f7c", "#8f7362"
    m.box("walnut", wood, (w, d, .3), soft=.006, steps=2)
    m.box("walnut", dark, (w + .03, d + .02, .05), (0, 0, 0), .008, steps=2)
    trunk_w, trunk_h = w * .76, h - .3 - .5
    for side in (-1, 1):
        m.box("walnut", wood, (.03, d * .86, trunk_h), (side * (trunk_w / 2 - .015), 0, .3), .003)
    m.box("walnut", dark, (trunk_w, .02, trunk_h), (0, d * .43 - .01, .3), 0)
    m.box("matte", "#2a1f1a", (trunk_w - .06, d * .7, .004), (0, 0, .3), 0)
    # The door: a frame, and glass through which the pendulum and the weights show.
    for x, a, b in ((-1, .035, trunk_h - .06), (1, .035, trunk_h - .06)):
        m.box("walnut", wood, (a, .018, b), (x * (trunk_w / 2 - .05), -d * .43, .33), .003)
    for z in (.33, .3 + trunk_h - .065):
        m.box("walnut", wood, (trunk_w - .06, .018, .035), (0, -d * .43, z), .003)
    m.box("glint", "#dfeaf0", (trunk_w - .13, .003, trunk_h - .13), (0, -d * .43, .365), 0)
    for x in (-.05, .05):                                                 # the weights, on their chains
        m.rod("brass", BRASS, (x, .04, .3 + trunk_h * .45), (x, .04, .3 + trunk_h * .45 + .16), .018, 14)
        m.rod("brass", "#a8873a", (x, .04, .3 + trunk_h * .45 + .16), (x, .04, .3 + trunk_h), .002, 5)
    top = .3 + trunk_h
    m.box("walnut", dark, (w + .04, d + .03, .04), (0, 0, top), .008, steps=2)
    m.box("walnut", wood, (w, d, .5 - .08), (0, 0, top + .04), .006, steps=2)
    m.cut("walnut", dark, [(-w / 2 - .02, 0), (w / 2 + .02, 0), (w / 2 + .02, .03), (w * .22, .07), (0, .1), (-w * .22, .07), (-w / 2 - .02, .03)], d + .03, (0, d / 2 + .015, h - .04), (math.pi / 2, 0, 0), soft=.003)
    # The dial: brass spandrels, an ivory ring of hours, two hands.
    zc, r = top + .04 + (.5 - .08) / 2, w * .36
    m.box("brass", "#b89a48", (w * .82, .003, w * .82), (0, -d / 2 - .0015, zc - w * .41), 0)
    m.turned("ivory", "#f1ead6", [(r, 0), (r, .002), (r * .68, .002), (r * .68, 0)], (0, -d / 2 - .003, zc), FRONT, 40)
    for k in range(12):
        a = k * math.pi / 6
        m.box("matte", BLACK, (.006, .0006, r * .2), (r * .84 * math.sin(a), -d / 2 - .0056, zc + r * .84 * math.cos(a) - r * .1), 0, turn=(0, a, 0))
    for long, a, thick in ((r * .55, -1.0, .007), (r * .8, .9, .005)):
        m.rod("matte", "#14171c", (0, -d / 2 - .008, zc), (long * math.sin(a), -d / 2 - .008, zc + long * math.cos(a)), thick / 2, 6)
    m.turned("brass", BRASS, [(.012, 0), (.008, .006), (0, .008)], (0, -d / 2 - .008, zc), FRONT, 12)
    m.turned("brass", BRASS, [(.02, 0), (.024, .02), (.012, .04), (.016, .055), (0, .075)], (0, 0, h + .05), sides=16)


SHELF_Z = (.08, .42, .76, 1.1, 1.5)


@model("Bookcase")
def bookcase(m, s, w, d, h):
    """Oak, five shelves of books. Where the books that fall come from there are gaps; one shelf board is missing, and is the plank that
    cars drive up elsewhere."""
    t = .022
    for side in (-1, 1):
        m.box("timber", OAK, (t, d, h), (side * (w / 2 - t / 2), 0, 0), .002)
    m.box("timber", toned(OAK, .8), (w - 2 * t, .008, h), (0, d / 2 - .004, 0), 0)
    m.boards("planks", OAK, (w + .03, d + .02, .028), (0, -.01, h))
    m.box("timber", toned(OAK, .9), (w, d - .01, .08), (0, .005, 0), .002)
    falls = [(sp["x"] - s["x"]) * U for sp in data["hazards"]["books"]["spots"]]
    high = {k: [x for x, sp in zip(falls, data["hazards"]["books"]["spots"]) if abs(sp["from"] * U - z) < .05] for k, z in enumerate(SHELF_Z)}
    covers = list(range(42))
    for k, z in enumerate(SHELF_Z):
        m.box("timber", OAK, (w - 2 * t, d - .012, .018), (0, -.002, z - .018), .0015)
        room = (SHELF_Z[k + 1] if k + 1 < len(SHELF_Z) else h) - z - .03
        # Runs of books between the gaps, each run its own choice of covers; here and there a few lie flat, or a pot stands.
        cuts = sorted(high[k])
        edges_, x = [], -w / 2 + t + .004
        for c in cuts:
            edges_.append((x, c - .1))
            x = c + .1
        edges_.append((x, w / 2 - t - .004))
        for j, (a, b) in enumerate(edges_):
            if b - a < .05:
                continue
            if (k + j) % 4 == 3 and b - a > .3:
                b2 = a + (b - a) * .62
                with m.moved(((a + b2) / 2, -.02, z)):
                    office.book_row(m, b2 - a, d - .08, min(room, .27), covers[(k * 9 + j * 5) % 42:] + covers[:(k * 9 + j * 5) % 42], proud=.0009)
                with m.moved(((b2 + b) / 2, -.03, z)):
                    things.pile(m, b - b2 - .02, .2, min(.12, room * .5), .0, covers=[(k * 7 + i * 3) % 36 for i in range(4)])
            else:
                with m.moved(((a + b) / 2, -.02, z)):
                    office.book_row(m, b - a, d - .08, min(room, .24 + .04 * ((k + j) % 3)), covers[(k * 11 + j * 7) % 42:] + covers[:(k * 11 + j * 7) % 42], proud=.0009)


@model("Plant pot")
def plant_pot(m, s, w, d, h):
    office.plant_pot(m, s, w, d, h)


@model("Book pile")
def book_pile(m, s, w, d, h):
    things.big_pile(m, w, d, h)


# ------------------------------------------------------------------ the sofa
def welt(m, colour, w, d, z, r=.0035):
    """The piped seam round the top of a cushion."""
    n = 6
    edge = [(-w / 2 + w * k / n, -d / 2) for k in range(n)] + [(w / 2, -d / 2 + d * k / n) for k in range(n)] + [(w / 2 - w * k / n, d / 2) for k in range(n)] + [(-w / 2, d / 2 - d * k / n) for k in range(n)]
    m.hose("cloth", colour, [(x * (1 - .012 * (abs(y) / d * 2) ** 6), y * (1 - .012 * (abs(x) / w * 2) ** 6), z) for x, y in edge], r, 6, closed=True)


@model("Sofa base")
def sofa_base(m, s, w, d, h):
    body = m.box("twill", toned(LINEN, .86), (w, d, h - .07), (0, 0, .07), .014, steps=2)
    tinted(body, lambda x, y, z: 1 + .05 * lumps((x, y, z), .08, 2))
    m.box("matte", "#1b1c1f", (w - .06, d - .06, .02), (0, 0, .05), 0)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("timber", "#6f4a2c", [(0, 0), (.018, 0), (.022, .01), (.034, .07), (0, .07)], (x * (w / 2 - .07), y * (d / 2 - .07), 0), sides=14)


@model("Sofa back")
def sofa_back(m, s, w, d, h):
    back = cushion(m, "twill", toned(LINEN, .92), (w, d, h), plump=.012)
    # A woollen blanket thrown over its left end, hanging down the front and the back.
    stripes = ("#b5653c", "#e2d3b3", "#2f4a5e", "#e2d3b3", "#b5653c", "#d9a53a")
    x0, wide = -w / 2 + .35, .62
    for k, c in enumerate(stripes):
        a, b = x0 + wide * k / len(stripes), x0 + wide * (k + 1) / len(stripes)
        line = [(-d / 2 - .012, h * .42), (-d / 2 - .014, h * .8), (-d / 2 + .01, h + .012), (0, h + .02), (d / 2 - .01, h + .012), (d / 2 + .014, h * .7), (d / 2 + .012, h * .3)]
        bm = bmesh.new()
        rows = [[bm.verts.new((x, y + .004 * math.sin(x * 40 + i), z + .004 * math.sin(x * 23))) for x in (a, (a + b) / 2, b)] for i, (y, z) in enumerate(line)]
        for r0, r1 in zip(rows, rows[1:]):
            for q in range(2):
                bm.faces.new((r0[q], r0[q + 1], r1[q + 1], r1[q]))
        m.add(bm, "cloth", c)
    for i in range(int(wide / .014)):
        x = x0 + .007 + i * .014
        m.rod("cloth", "#e6d3b0", (x, -d / 2 - .013, h * .42), (x + .004 * math.sin(i * 1.3), -d / 2 - .016, h * .42 - .05), .0018, 4)


@model("Sofa arm")
def sofa_arm(m, s, w, d, h):
    """A square arm, soft at its edges, with a seam round its top and a piped panel on its front."""
    top = h + .004
    body = m.box("twill", LINEN, (w, d, top), soft=.034, steps=5)
    tinted(body, lambda x, y, z: (1 + .05 * lumps((x, y, z), .06, 5)) * (1.06 if z > top - .02 else 1))
    welt(m, toned(LINEN, .78), w - .05, d - .05, top - .003, .003)
    panel = [(-w / 2 + .03, .0), (w / 2 - .03, 0), (w / 2 - .03, top - .09), (w / 2 - .07, top - .045), (-w / 2 + .07, top - .045), (-w / 2 + .03, top - .09)]
    m.hose("cloth", toned(LINEN, .78), [(x, d / 2 + .001, z + .03) for x, z in panel], .003, 6, closed=True)


@model("Seat cushion")
def seat_cushion(m, s, w, d, h):
    """A feather-filled seat: flat where the cars drive, rounded over at its edges, with a welt and a sag where people sit."""
    top = h + .004
    seat = m.box("twill", "#9aa7b2", (w - .006, d, top), soft=.03, steps=4)
    tinted(seat, lambda x, y, z: 1 + .06 * lumps((x, y, z), .07, 6) - .09 * max(0, 1 - ((x / (w * .42)) ** 2 + (y / (d * .42)) ** 2)) + (.05 if z > top - .01 else -.04))
    welt(m, "#7f8c97", w - .05, d - .044, top - .0035, .0034)
    m.hose("cloth", "#7f8c97", [(sx * (w / 2 - .004), sy * (d / 2 - .001), top * .45) for sx, sy in ((-1, 1), (1, 1))], .003, 6)


@model("Back cushion")
def back_cushion(m, s, w, d, h):
    """A plump back cushion, leaning, pulled in by two buttons."""
    with m.moved((0, 0, 0), 0, 0, 0):
        body = cushion(m, "twill", "#a3b0ba", (w, d, h), plump=.034, turn=(-.14, 0, 0), piping="#8795a0")
        tinted(body, lambda x, y, z: 1 - .16 * max(0, 1 - (((abs(x) - w * .22) / .07) ** 2 + ((z - h * .55) / .07) ** 2)))
    for x in (-w * .22, w * .22):
        m.turned("cloth", "#8795a0", [(0, 0), (.013, 0), (.009, .004), (0, .005)], (x, d / 2 + .034 - h * .55 * .14 + .012, h * .55), (-PI / 2 - .14, 0, 0), 12)


@model("Throw pillow")
def throw_pillow(m, s, w, d, h):
    """Two scatter cushions in the sofa's corner, one leaning on the other."""
    cushion(m, "knit", "#e2d3b3", (w * .5, d, d), (-w * .12, 0, .0), plump=.03, turn=(0, -.32, 0))
    body = cushion(m, "cloth", "#3f6f78", (d * .8, d * .8, .1), (w * .22, .02, .0), plump=.03, turn=(0, 0, .3))
    tinted(body, lambda x, y, z: 1 + .25 * (math.sin((x + y) * 70) > .5))


@model("Folded throw")
def folded_throw(m, s, w, d, h):
    for k in range(4):
        fold = m.box("cloth", ("#b5653c", "#c27448")[k % 2], (w - .012 * k, d - .01 * k, h / 4 + .002), (.004 * k, 0, k * h / 4), .012, steps=2)
        tinted(fold, lambda x, y, z: 1 + .1 * math.sin(y * 160))
    for i in range(int(d / .012)):
        y = -d / 2 + .006 + i * .012
        m.rod("cloth", "#e6d3b0", (w / 2 - .004, y, .004), (w / 2 + .022, y + .003 * math.sin(i), .001), .0015, 4)


@model("Remote")
def remote(m, s, w, d, h):
    m.box("satin", "#1d1f23", (w, d, h * .8), soft=.004, steps=2, corner=.008)
    for k in range(6):
        for q in range(3):
            m.box("matte", "#c9ccd1", (.012, .009, .002), (-w * .32 + k * w * .11, (q - 1) * d * .26, h * .8), .0008)
    m.turned("satin", "#c4342c", [(.006, 0), (.005, .002), (0, .002)], (w * .4, 0, h * .8), sides=10)


@model("Popcorn bowl")
def popcorn_bowl(m, s, w, d, h):
    with m.moved((0, -things.NEAR - w / 2, 0)):
        things.popcorn(m, w, w, h, w)


# ------------------------------------------------------------------ the side table
@model("Side table")
def side_table(m, s, w, d, h):
    m.boards("planks", "#f0d9b5", (w, d, h + .004 - .012), (0, 0, .012))
    m.box("timber", "#d9c19a", (w - .05, d - .05, .05), (0, 0, -.045), .003)


@model("Side table leg", "Coffee table leg")
def table_leg(m, s, w, d, h):
    m.cut("timber", "#b98f6b", [(-w * .3, -d * .3), (w * .3, -d * .3), (w * .3, d * .3), (-w * .3, d * .3)], .01)
    m.box("timber", "#c9a27c", (w, d, h - .01), (0, 0, .01), .006, steps=2)


@model("Paperback")
def paperback(m, s, w, d, h):
    """A fat hardback that carries the road from the sofa to the side table: thick boards, a rounded spine towards the room, its pages set in."""
    cloth, gold, t = "#4f8a63", "#e2cf9a", .0034
    m.box("pages", "#efe6d0", (w - .010, d - .010, h - t * 2), (0, -.002, t), 0)
    for i in range(1, 9):                                                  # its leaves, seen from the side
        m.box("pages", "#d8caa8", (w - .0096, d - .0096, .0005), (0, -.002, t + (h - t * 2) * i / 9), 0)
    for z in (0, h - t):
        m.box("card", cloth, (w, d, t), (0, 0, z), .0010, steps=2)
    m.box("card", toned(cloth, .92), (w, .007, h), (0, -d / 2 + .0025, 0), .0032, steps=3)
    for x in (-.42, -.36, .36, .42):
        m.box("satin", gold, (.0022, .0004, h * .86), (w * x, -d / 2 - .0011, h * .07), 0)
    m.box("satin", gold, (w * .42, .0004, h * .30), (0, -d / 2 - .0011, h * .35), 0)
    for x, y, sx, sy in ((0, .40, .84, .008), (0, -.34, .84, .008), (-.42, .03, .005, .74), (.42, .03, .005, .74)):
        m.box("satin", gold, (w * sx, d * sy, .0003), (w * x, d * y, h), 0)


@model("Table lamp")
def table_lamp(m, s, w, d, h):
    r = w / 2
    m.turned("brass", BRASS, [(r, 0), (r, .008), (r * .5, .02), (r * .34, .06), (r * .6, .12), (r * .6, .2), (r * .2, .26), (r * .15, h * .62), (0, h * .62)], sides=28)
    shade = m.turned("shade", "#f2e3bf", [(r * 2.3, h * .56), (r * 1.5, h)], sides=36)
    tinted(shade, lambda x, y, z: 1.5)
    m.turned("shade", "#fff3d2", [(r * 1.5, h), (r * 2.3, h * .56)], sides=36)        # its inside, lit
    m.turned("brass", BRASS, [(r * 1.5, h), (r * 1.52, h + .004), (r * 1.48, h + .004)], sides=36)


@model("Framed photo")
def framed_photo(m, s, w, d, h):
    with m.moved((0, 0, 0), 0, 0, -.2):
        m.box("timber", "#3a2f2a", (w, .012, h), soft=.002)
        m.box("matte", "#e9e2d0", (w - .03, .0006, h - .03), (0, -.0066, .015), 0)
        m.printed("racer", (w - .05, h - .05), (0, -.0072, h / 2), FRONT)
    m.box("timber", "#3a2f2a", (.01, .05, .004), (0, .03, 0), 0)


@model("Sheet music")
def sheet_music(m, s, w, d, h):
    for k in range(5):
        with m.moved((0, 0, k * h / 5), .05 * math.sin(k * 2)):
            m.box("pages", "#f4efe2", (w, d, h / 5 - .0005), soft=0)
    for k in range(5):
        m.box("matte", "#2b2f38", (w * .8, .0008, .0002), (0, -d * .3 + k * d * .15, h + .0001), 0)


@model("Teacup")
def teacup(m, s, w, d, h):
    r = w / 2
    m.turned("gloss", "#f6f1e6", [(r * 1.5, .003), (r * 1.55, .006), (r * .7, .003), (0, .003)], sides=32)
    m.turned("gloss", "#f6f1e6", [(0, .004), (r * .5, .004), (r * .56, .008), (r, h), (r * .95, h), (r * .5, .012), (0, .012)], sides=32)
    m.turned("liquid", "#7a4a22", [(0, h * .8), (r * .9, h * .8)], sides=24)
    m.turned("gloss", "#c8483c", [(r * 1.002, h * .86), (r * 1.004, h * .93)], sides=32)
    for i in range(6):
        a, b = (math.pi * (k / 6 - .5) for k in (i, i + 1))
        spot = lambda t: (r * .86 + .016 * math.cos(t), 0, h * .55 + .016 * math.sin(t))
        m.rod("gloss", "#f6f1e6", spot(a), spot(b), .003, 8, .0001)


# ------------------------------------------------------------------ the piano
@model("Piano")
def piano(m, s, w, d, h):
    """An upright: its case in black lacquer, the fall that folds back over the keys with the maker's name in gold, and a lid."""
    m.box("lacquer", BLACK, (w, d, h), soft=.006, steps=2)
    m.box("lacquer", BLACK, (w + .03, d + .03, .03), (0, -.01, h), .008, steps=2)
    m.box("lacquer", "#19191c", (w - .16, .02, .14), (0, -d / 2 - .01, .74), .004, turn=(-.15, 0, 0))
    m.text("brass", BRASS, "Ledge & Sons", .03, (0, -d / 2 - .0225, .82), FRONT, wide=.4)
    m.box("lacquer", "#19191c", (w - .2, .012, .3), (0, -d / 2 - .006, .92), .003)
    for x in (-.12, 0, .12):                                              # the pedals
        m.box("brass", BRASS, (.035, .1, .012), (x, -d / 2 - .05, .02), .004, turn=(.12, 0, 0))
    m.box("lacquer", BLACK, (w, .08, .12), (0, -d / 2 - .04, 0), .004)


@model("Key bed")
def key_bed(m, s, w, d, h):
    """What the keys lie on, and the blocks at its two ends."""
    top = h + .004
    m.box("lacquer", BLACK, (w, d, top - .014), soft=.004)
    piano_ = data["hazards"]["piano"]
    x0, key, n = (piano_["x"] - s["x"]) * U, piano_["key"] * U, piano_["keys"]
    for x_a, x_b in ((-w / 2, x0), (x0 + n * key, w / 2)):
        m.box("lacquer", BLACK, (x_b - x_a, d, .014), ((x_a + x_b) / 2, 0, top - .014), .002)
    m.box("matte", "#17181b", (n * key, d - .004, .0008), (x0 + n * key / 2, -.002, top - .014), 0)          # the white keys are the game's: they go down under a car
    m.box("matte", "#5a1f1f", (n * key, .006, .002), (x0 + n * key / 2, d / 2 - .003, top - .002), 0)        # the felt behind them


@model("Black key")
def black_key(m, s, w, d, h):
    m.box("lacquer", "#0c0c0e", (w, d, h), soft=.004, steps=2)


@model("Piano leg")
def piano_leg(m, s, w, d, h):
    m.turned("lacquer", BLACK, [(w * .3, 0), (w * .42, .02), (w * .5, h * .7), (w * .34, h * .8), (w * .5, h), (0, h)], sides=14)


@model("Music stand")
def music_stand(m, s, w, d, h):
    with m.moved((0, -.02, 0), 0, 0, -.22):
        m.box("lacquer", "#19191c", (w, .008, h), soft=.002)
        m.box("lacquer", "#19191c", (w, .03, .012), (0, -.015, 0), .002)
        for x in (-w * .22, w * .22):                                     # a book of music, open
            m.box("pages", "#f7f2e6", (w * .4, .002, h * .92), (x, -.006, .014), 0)
            for k in range(5):
                for q in range(5):
                    m.box("matte", "#2b2f38", (w * .34, .0003, .0008), (x, -.0074, .04 + k * h * .17 + q * .006), 0)
                for q in range(7):
                    m.turned("matte", "#17181b", [(.004, 0), (0, .0006)], (x - w * .15 + q * w * .05, -.0078, .044 + k * h * .17 + .006 * ((q * 3 + k) % 4)), FRONT, 8)


@model("Metronome")
def metronome(m, s, w, d, h):
    m.cut("walnut", "#b89a86", [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], .01)
    bm = bmesh.new()
    low = [bm.verts.new((x * w / 2, y * d / 2, .01)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    high = [bm.verts.new((x * w * .14, y * d * .14, h)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        bm.faces.new((low[i], low[(i + 1) % 4], high[(i + 1) % 4], high[i]))
    bm.faces.new(high)
    m.add(bm, "walnut", "#cdb6a4", smooth=False)
    m.rod("steel", "#d9dce0", (0, -d * .34, .03), (w * .12, -d * .2, h * .92), .0022, 6)
    m.box("brass", BRASS, (.016, .008, .014), (w * .07, -d * .27, h * .5), .002)


@model("Piano stool")
def piano_stool(m, s, w, d, h):
    r = w / 2
    m.turned("leather", "#5a2c22", [(r * .96, h - .06), (r, h - .05), (r, h - .012), (r * .9, h), (0, h + .004)], sides=40)
    m.turned("lacquer", BLACK, [(r * .9, h - .09), (r * .96, h - .06), (0, h - .06)], sides=32)
    for k in range(8):
        a = k * math.pi / 4
        m.turned("brass", BRASS, [(.006, 0), (0, .004)], (r * .55 * math.cos(a), r * .55 * math.sin(a), h + .001 - .004 * .55), sides=8)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        m.rod("lacquer", BLACK, (r * .78 * math.cos(a), r * .78 * math.sin(a), 0), (r * .6 * math.cos(a), r * .6 * math.sin(a), h - .08), .022, 12)
    m.turned("lacquer", BLACK, [(r * .66, h * .32), (r * .68, h * .36), (r * .62, h * .36)], sides=24)


# ------------------------------------------------------------------ the hi-fi
@model("Speaker")
def speaker(m, s, w, d, h):
    """A floor-standing loudspeaker. Its top is road, in a rubbery black; the cones face the room (the game shakes the big one)."""
    top = h + .004
    m.box("walnut", "#b9a696", (w, d, top), soft=.006, steps=2)
    m.box("matte", "#232428", (w - .03, d - .03, .0012), (0, 0, top), 0, corner=.02)
    face = -d / 2
    m.box("matte", "#1b1c20", (w - .05, .004, top - .06), (0, face - .001, .03), .002)
    office.cone(m, .05, (0, face - .004, top - .16), colour="#3d4046", cap="#9da2aa")
    m.turned("alloy", "#7d828a", [(.132, 0), (.13, .004), (.118, .005), (.115, 0)], (0, face - .003, top * .42), FRONT, 40)
    m.text("alloy", "#b9bdc4", "LEDGE AUDIO", .014, (0, face - .0034, .06), FRONT)


@model("Tuner")
def tuner(m, s, w, d, h):
    m.box("alloy", "#b7bcc2", (w, d, h), soft=.004, steps=2)
    face = -d / 2
    m.box("satin", "#17181b", (w * .46, .0012, h * .5), (-w * .18, face - .0006, h * .3), 0)
    m.box("gloss", "#ffb347", (w * .42, .0006, h * .06), (-w * .18, face - .0014, h * .66), 0)
    for k in range(11):
        m.box("gloss", "#e9e2d0", (.003, .0006, h * (.16 if k % 5 else .26)), (-w * .38 + k * w * .04, face - .0014, h * .4), 0)
    for x, r in ((w * .2, h * .3), (w * .36, h * .2)):
        m.turned("alloy", "#dfe2e6", [(r, 0), (r, .014), (r * .9, .018), (0, .018)], (x, face, h * .5), FRONT, 24)
    m.box("gloss", "#3fd06a", (.008, .0008, .008), (w * .46, face - .0006, h * .78), 0)


@model("Sideboard")
def sideboard(m, s, w, d, h):
    """Walnut, on short legs, with sliding doors on the side that faces the room."""
    top = h + .004
    m.box("walnut", "#b89a86", (w, d, top - .1 - .02), (0, 0, .1), .004)
    m.boards("walnut", "#cdb6a4", (w, d + .01, .02), (0, 0, top - .02))
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("walnut", "#8f7362", [(.018, 0), (.028, .1), (0, .1)], (x * (w / 2 - .06), y * (d / 2 - .08), 0), sides=12)
    for k in range(3):
        y = -d / 2 + (k + .5) * d / 3
        m.box("walnut", "#c4ac9a", (.006, d / 3 - .01, top - .16), (-w / 2 - .003, y, .12), .002)
        m.box("brass", BRASS, (.008, .012, .1), (-w / 2 - .009, y + d / 6 - .04, top * .5), .003)


@model("Record deck")
def record_deck(m, s, w, d, h):
    """The record player's plinth: its platter mat under the record (which the game turns), the arm's post, and its knobs."""
    top = h + .004
    m.box("walnut", "#3a332f", (w, d, top - .004), soft=.004, steps=2, corner=.01)
    m.box("alloy", "#c9ccd1", (w - .014, d - .014, .004), (0, 0, top - .004), .001, corner=.008)
    rec = data["hazards"]["record"]
    x, y, r = (rec["x"] - s["x"]) * U, -(rec["y"] - s["y"]) * U, rec["radius"] * U
    m.turned("steel", "#aeb2b8", [(r + .008, 0), (r + .008, .0008), (r + .002, .0012), (r - .004, .0012)], (x, y, top), sides=64)
    # The arm turns, and lifts when a car comes: the game draws it (build_living_things.py). Here is what it stands on.
    arm = data["hazards"]["record"]["arm"]
    m.turned("alloy", "#8f949c", [(.026, 0), (.026, .006), (.016, .01), (.014, .036), (0, .036)], ((arm["x"] - s["x"]) * U, -(arm["y"] - s["y"]) * U, top), sides=24)
    for k in range(2):
        m.turned("alloy", "#dfe2e6", [(.013, 0), (.013, .008), (0, .01)], (-w / 2 + .04 + k * .04, -d / 2 + .035, top), sides=16)
    m.turned("gloss", "#c4342c", [(.005, 0), (.004, .003), (0, .004)], (-w / 2 + .12, -d / 2 + .035, top), sides=10)


@model("Amplifier")
def amplifier(m, s, w, d, h):
    m.box("alloy", "#2c2e33", (w, d, h), soft=.004, steps=2)
    face = -w / 2
    for k in range(4):
        m.turned("alloy", "#dfe2e6", [(.016, 0), (.016, .012), (.014, .016), (0, .016)], (face, -d * .34 + k * d * .22, h * .5), (0, -math.pi / 2, 0), 20)
    for k in range(10):                                                   # slots for its warmth
        m.box("matte", "#0e0e10", (w * .6, .008, .0008), (0, -d * .4 + k * d * .09, h), 0)


@model("Record sleeves")
def record_sleeves(m, s, w, d, h):
    """A row of long players leaning against the wall, the nearest showing its cover."""
    n = 14
    for k in range(n):
        y = -d / 2 + (k + .5) * d / n
        c = ("#3f7fbf", "#c8483c", "#e8b83a", "#2b2f38", "#4f9a63", "#e9e2d3", "#8a5fb0")[k % 7]
        with m.moved((0, y, 0), 0, 0, 0):
            m.box("card", c, (w * .96, d / n - .002, h * (1 - .03 * (k % 3))), soft=.0008)
            m.box("pages", "#f1ece0", (w * .9, d / n * .3, .001), (0, 0, h * (1 - .03 * (k % 3))), 0)
    m.box("card", "#e8b83a", (.0006, d * .4, h * .7), (-w * .48 - .0004, d * .1, h * .12), 0)


@model("Dust cover")
def dust_cover(m, s, w, d, h):
    m.box("glint", "#cfdde6", (.006, d, h), (0, 0, 0), .002)
    for y in (-1, 1):
        m.box("alloy", "#8f949c", (.014, .03, .012), (0, y * d * .32, 0), .002)


# ------------------------------------------------------------------ the middle of the room
@model("Coffee table")
def coffee_table(m, s, w, d, h):
    m.boards("planks", "#f0d9b5", (w, d, h + .004 - .016), (0, 0, .016))
    m.box("timber", "#d9c19a", (w - .08, d - .08, .06), (0, 0, -.044), .003)
    m.boards("planks", "#e6cfa9", (w - .14, d - .14, .014), (0, 0, -.27))         # a shelf under it, with a few magazines
    with m.moved((w * .2, 0, -.256), .2):
        office.magazines(m, s, .22, .3, .05)


MODELS["Arm post"] = nothing                                           # the record deck draws it
MODELS["Plank bridge"] = nothing                                       # the shelf plank that the road's own face makes: two boards in one place shade each other black


@model("Mug")
def mug(m, s, w, d, h):
    office.mug(m, s, w, d, h)


@model("Candle")
def candle(m, s, w, d, h):
    office.candle(m, s, w, d, h)


@model("Coasters")
def coasters(m, s, w, d, h):
    for k in range(4):
        with m.moved((.003 * math.sin(k * 2), .003 * math.cos(k * 3), k * h / 4), .2 * k):
            m.box("board", "#c9a071", (w * .9, d * .9, h / 4 - .0006), soft=.001, corner=.012)
    m.box("card", "#c8483c", (w * .6, d * .6, .0003), (0, 0, h), 0, corner=.01)


@model("Game controller")
def game_controller(m, s, w, d, h):
    office.controller(m, s, w, d, h)


@model("Biscuit tin")
def biscuit_tin(m, s, w, d, h):
    r = w / 2
    m.turned("gloss", "#3f7a55", [(r * .96, 0), (r, .004), (r, h * .72), (0, h * .72)], sides=40)
    m.turned("gloss", "#e9dcb4", [(r * 1.02, h * .66), (r * 1.02, h * .96), (r * .96, h), (0, h)], sides=40)
    m.turned("brass", BRASS, [(r * 1.022, h * .7), (r * 1.026, h * .74), (r * 1.022, h * .78)], sides=40)
    m.text("satin", "#3f7a55", "BISCUITS", .014, (0, 0, h + .0005), wide=r * 1.5)


def worn(obj, seed, high=None):
    """Leather that has been sat in: paler where it is rubbed, darker in its folds."""
    return tinted(obj, lambda x, y, z: 1 + .05 * lumps((x, y, z), .12, seed) + (.08 if high and z > high else 0))


@model("Armchair")
def armchair(m, s, w, d, h):
    """The seat of a leather armchair that tips back: its footrest lies out on the rug in front of it, and the game works it."""
    leather = "#b5764e"
    worn(m.box("leather", toned(leather, .8), (w, d, h * .5), (0, 0, .03), .02, steps=2), 1)
    worn(cushion(m, "leather", leather, (w * .96, d * .96, h * .5), (0, 0, h * .5), plump=.03), 2, h * .9)
    with m.moved((0, 0, 0)):
        n = 6
        ww, dd, z = w * .9, d * .9, h + .004
        m.hose("leather", toned(leather, .7), [(sx * ww / 2, sy * dd / 2, z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], .0045, 6, closed=True)
    m.box("matte", "#17181b", (w * .8, d * .8, .03), (0, 0, 0), .004)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("timber", "#3a2a20", [(0, 0), (.02, 0), (.026, .03), (0, .03)], (x * w * .42, y * (d / 2 + .1), 0), sides=12)
    m.rod("alloy", "#b7bcc2", (-w * .2, -d / 2 - .07, h * .55), (-w * .2, -d / 2 - .07, h * .9), .008, 8)     # its lever
    m.turned("matte", "#17181b", [(.014, 0), (.016, .03), (0, .04)], (-w * .2, -d / 2 - .07, h * .9), sides=12)


@model("Armchair arm")
def armchair_arm(m, s, w, d, h):
    """A rolled arm: a pad below, a fat roll along the top, and a pleated round panel on its front."""
    r = d * .56
    worn(cushion(m, "leather", "#ad6f48", (w, d, h - r * .9), plump=.012), 3)
    roll = m.rod("leather", "#b87a50", (-w / 2 + .012, 0, h - r), (w / 2 - .01, 0, h - r), r, 28, .03)
    worn(roll, 4)
    m.turned("leather", "#94603f", [(0, 0), (r * .72, 0), (r * .66, .008), (0, .012)], (-w / 2 + .012, 0, h - r), (0, -PI / 2, 0), 24)
    for k in range(10):
        a = k * PI / 5
        m.rod("leather", "#7a4d33", (-w / 2 + .004, .012 * math.cos(a), h - r + .012 * math.sin(a)), (-w / 2 + .006, r * .68 * math.cos(a), h - r + r * .68 * math.sin(a)), .002, 4)
    for k in range(int(w / .03)):                                          # brass studs along the roll's lower seam
        for side in (-1, 1):
            m.turned("brass", BRASS, [(0, 0), (.0045, 0), (.003, .002), (0, .003)], (-w / 2 + .03 + k * .03, side * (d / 2 + .002), h - r * 1.15), (side * -PI / 2, 0, 0), 8)
    m.box("matte", "#17181b", (w * .9, d * .8, .03), (0, 0, 0), .004)


@model("Armchair back")
def armchair_back(m, s, w, d, h):
    """Deep-buttoned: nine buttons in a diamond, each pulling the leather in round it."""
    body = cushion(m, "leather", "#ad6f48", (w, d, h * .62), (0, 0, h * .38), plump=.04, turn=(0, .1, 0))
    spots = [(row, col) for row in range(3) for col in range(3 if row % 2 == 0 else 2)]
    place = lambda row, col: ((col - (1 if row % 2 == 0 else .5)) * d * .27, h * .38 + h * .62 * (.25 + .25 * row))
    worn(body, 5)
    tinted(body, lambda x, y, z: 1 - .3 * max([max(0, 1 - ((y - place(r, c)[0]) ** 2 + (z + h * .38 - place(r, c)[1]) ** 2) / .0022) for r, c in spots] + [0]) * (x < 0))
    worn(m.box("leather", "#94603f", (w, d, h * .42), (0, 0, 0), .02, steps=2), 6)
    for r, c in spots:
        y, z = place(r, c)
        m.turned("leather", "#7a4d33", [(0, 0), (.013, 0), (.009, .004), (0, .005)], (-w / 2 - .026 + (z - h * .38) * .1, y, z), (0, -PI / 2, 0), 10)


@model("Magazine pile")
def magazine_pile(m, s, w, d, h):
    office.magazines(m, s, w, d, h)


@model("Pouffe")
def pouffe(m, s, w, d, h):
    r = w / 2
    body = m.turned("felt", MUSTARD, [(r * .8, 0), (r * .96, h * .08), (r, h * .5), (r * .96, h * .92), (r * .8, h), (r * .1, h * .98), (0, h * .97)], sides=48)
    tinted(body, lambda x, y, z: 1 + .1 * math.cos(8 * math.atan2(y, x)) * (1 if z < h * .96 else 0))
    m.turned("cloth", "#b9862a", [(.02, 0), (.014, .006), (0, .007)], (0, 0, h * .97), sides=12)
    m.turned("cloth", "#b9862a", [(r * 1.004, h * .48), (r * 1.012, h * .5), (r * 1.004, h * .52)], sides=48)


@model("Knitting basket")
def knitting_basket(m, s, w, d, h):
    r = w / 2
    basket = m.turned("wicker", "#c2a06a", [(r * .78, 0), (r * .84, .004), (r, h * .86), (r * 1.03, h * .9), (r * .98, h), (r * .92, h * .86), (r * .76, .008), (0, .008)], sides=36)
    tinted(basket, lambda x, y, z: 1 + .14 * math.sin(z * 480))
    for i, (a, c) in enumerate(((.4, "#3f7fbf"), (2.4, "#c8483c"), (4.4, "#e9e2d3"), (5.6, "#4f9a63"))):
        ball = m.pebble("cloth", c, (.11, .11, .1), (r * .42 * math.cos(a), r * .42 * math.sin(a), h * .62), square=0, cuts=5)
        tinted(ball, lambda x, y, z: 1 + .16 * math.sin(60 * (x + 2 * y + 3 * z) + i))
    for x, lean in ((-.02, .3), (.03, .5)):
        m.rod("alloy", "#b7bcc2", (x, 0, h * .6), (x + lean * .2, .1, h * 1.5), .003, 6)
        m.turned("alloy", "#b7bcc2", [(.006, 0), (0, .006)], (x + lean * .2, .1, h * 1.5), sides=8)


@model("Slippers")
def slippers(m, s, w, d, h):
    for x, turn in ((-w * .26, .12), (w * .26, -.2)):
        with m.moved((x, 0, 0), turn):
            m.pebble("cloth", "#7d5aa6", (w * .44, d, h * .6), square=.3, cuts=5)
            m.pebble("cloth", "#8a67b3", (w * .46, d * .56, h), (0, d * .2, 0), square=.3, cuts=5)
            m.pebble("cloth", "#efe6d2", (w * .3, d * .34, .006), (0, -d * .22, h * .56), square=.2, cuts=3)


@model("Floor lamp")
def floor_lamp(m, s, w, d, h):
    """A standard lamp: a heavy foot on the boards, and its shade far above the cars."""
    r = w / 2
    m.turned("brass", BRASS, [(r, 0), (r, .012), (r * .3, .03), (.012, .05), (.011, 1.36), (0, 1.36)], sides=28)
    shade = m.turned("shade", "#f2e3bf", [(.2, 1.3), (.13, 1.6)], sides=36)
    tinted(shade, lambda x, y, z: 1.5)
    m.turned("shade", "#fff3d2", [(.13, 1.6), (.2, 1.3)], sides=36)


@model("Toy box")
def toy_box(m, s, w, d, h):
    office.toy_crate(m, s, w, d, h)


def book_stack(name, covers):
    """What holds a ramp up: books, one stack beside the next, each as high as the board over it."""
    def make(m, s, w, d, h):
        k = int(abs(s["x"] + 2 * s["y"])) % len(covers)
        n = max(1, round(h / .028))
        for i in range(n):
            c = covers[(k + i) % len(covers)]
            m.box("pages", "#efe6d0", (w - .004, d - .012 - .004 * ((i + k) % 3), h / n - .003), (0, 0, i * h / n + .0015), 0)
            m.box("card", c, (w - .001, d - .004 * ((i + k) % 3), .0015), (0, 0, i * h / n), 0)
            m.box("card", c, (w - .001, d - .004 * ((i + k) % 3), .0015), (0, 0, (i + 1) * h / n - .0015), 0)
            m.box("card", c, (w - .001, .002, h / n), (0, -(d - .004 * ((i + k) % 3)) / 2 + .001, i * h / n), 0)
    MODELS[name] = make



# ------------------------------------------------------------------ what lines the road (living_edges.py): no two things alike
ROUTE = [(p[0], p[1], p[2]) for p in track["points"]]
FINISHES["glow"] = dict(rough=.5)


@model("Edge run")
def edge_run(m, s, *_):
    """A thing that follows the road's edge along its own line."""
    route = [p for p in ROUTE if abs(p[2] - s["z0"]) < 60] or ROUTE
    line, before = living_edges.Line(s["path"], route), set(bpy.data.objects)
    for _ in range(3):
        living_edges.KINDS[s["kind"]](Maker("Edge " + s["kind"], None, 0, 0, s["z0"], 0), line, s["high"] * U)
        made = [o for o in bpy.data.objects if o not in before]
        bpy.context.view_layer.update()
        # What stands out past the face that stops a car is something it drives through. Lay the row again, that much further back.
        floor = s["z0"] * U
        out = living_edges.Line(s["path"], route).over([w.to_2d() for o in made for w in (o.matrix_world @ v.co for v in o.data.vertices) if floor + .002 < w.z < floor + .042])
        if out < .003:
            break
        print(f"  {s['kind']} stood {out * 1000:.0f} mm into the road")
        line = line.pushed(out)
        if _ < 2:
            for o in made:
                bpy.data.objects.remove(o)


@model("Edge block")
def edge_block(m, s, w, d, h):
    """Something small in this block's place, turned so that the road is on its near side."""
    near = min((p for p in ROUTE if abs(p[2] - s["z0"]) < 60), key=lambda p: math.hypot(p[0] - s["x"], p[1] - s["y"]), default=ROUTE[0])
    side = (near[1] - s["y"]) * math.cos(s["heading"]) - (near[0] - s["x"]) * math.sin(s["heading"])
    t = Maker("Edge thing", s.get("g"), s["x"], s["y"], s["z0"], s["heading"] + (math.pi if side < 0 else 0))
    make, how = living_edges.SMALL[s["thing"]]
    make(t, w, d, h, d + .006, **how)
