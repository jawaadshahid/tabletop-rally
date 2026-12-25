"""Build, light and export what the Nursery looks like, from the layout. Run headless after build-nursery.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/nursery/build_nursery_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials or reflections: no bake
    ... -- --save       also write art/nursery/nursery.blend, to look round in Blender

It reads src/assets/nursery/nursery-track.json, so what you see always stands where the cars hit it. Every named shape there
becomes a model (MODELS below) or, until it has one, stays a plain shape with softened edges. It writes, into src/assets/nursery:
  nursery-room.glb       everything that stands still, one mesh for each group that fades together
  nursery-things.glb     what moves and has a model: each hangs from a node of its own name
  nursery-lightmap.webp  soft daylight and light bounced off things, and nursery-shade.webp, how much of the sun reaches each spot
  nursery-env.webp       the room all round, for reflections
  nursery-light.json     the soft light along the road, for the cars, and which layout this was built from

How things are made (art/office/making.py) and how a room is joined, lit and packed (art/office/build_office_art.py) are Home
Office's. That script builds its own room when it runs, so only what it defines is taken from it, below.
"""
import json
import math
import os
import shutil
import sys
import tempfile
import types

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OFFICE, OUT = os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "..", "src", "assets", "nursery")
sys.path[:0] = [OFFICE, os.path.join(HERE, "..", "garage")]
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
data = json.load(open(os.path.join(OUT, "nursery-track.json")))

import making                                                           # noqa: E402
from making import FRONT, U, Maker, linear, ring, toned                 # noqa: E402

with open(os.path.join(OFFICE, "build_office_art.py")) as f:
    defined, _, runs = f.read().partition("\nbpy.ops.wm.read_factory_settings")
assert runs, "build_office_art.py no longer starts its work where this script expects"
room_kit = types.ModuleType("room_kit")
room_kit.__file__ = os.path.join(OFFICE, "build_office_art.py")
exec(compile(defined, room_kit.__file__, "exec"), room_kit.__dict__)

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
making.FINISHES.update({
    "sheet": dict(tex="sheet", tile=.62, uv="own", relief=.55, rough=.86),
    "mat": dict(tex="mat", tile=.30, uv="own", relief=.8, rough=.34),
    "knit": dict(tex="knit", tile=.13, uv="own", relief=1, rough=.9),
    "felt": dict(tex="felt", tile=.10, uv="own", relief=.6, rough=.92),
    "balm": dict(rough=.2),
})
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


def wrapped(m, material, colour, centre, radii, square=0.0, turn=(0, 0, 0), n=18, tile=None):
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


# ------------------------------------------------------------------ plain for now
def plain(m, s, w, d, h):
    if s["k"] == "sheet":
        return flat_sheet(s)
    colour = toned(s["c"], .97, .10)
    if s["k"] == "can":
        r, soft = w / 2, min(.004, h * .1)
        return m.turned("satin", colour, [(0, 0), (r - soft, 0), (r, soft), (r, h - soft), (r - soft, h), (0, h)], sides=32)
    return m.box("satin", colour, (w, d, h), soft=min(.005, .1 * min(w, d, h)))


def flat_sheet(s, material="satin", colour=None):
    m = Maker(s["n"], s.get("g"))
    return m.sheet(material, colour or toned(s["c"], .97, .10), [(x * U, -y * U, z * U) for x, y, z in s["p"]])


@model("floor")
def floor(m, s, *_):
    m = Maker("floor", "")
    room_kit.floor(m, s, 8.2, 6.3, 0)
    tint = m.made[-1].data.color_attributes["Tint"].data
    for corner in tint:                                                 # paler than the office's: a limed floor
        corner.color = (*(min(1.35, c * k) for c, k in zip(corner.color[:3], (1.30, 1.30, 1.28))), 1)


@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    """Painted boards up to a rail, and plaster above."""
    along, tall = w > d, 2.5
    long, face = max(w, d), min(w, d) / 2
    m.box("wall", "#efe6d6", (w, d, tall), soft=0)
    put = lambda material, colour, u, z, wide, high, thick, out=0.0, soft=.002: m.box(
        material, colour, (wide, thick, high) if along else (thick, wide, high), (u, -face - out - thick / 2, z) if along else (face + out + thick / 2, u, z), soft)
    count = round(long / .098)
    for i in range(count):
        put("painted", toned("#a9bfae", 1 + .025 * math.sin(i * 2.4)), (i + .5) * long / count - long / 2, .10, long / count - .003, .80, .010, 0, .0022)
    put("painted", "#f4efe4", 0, 0, long, .12, .018, 0, .005)
    put("painted", "#f4efe4", 0, .885, long, .05, .020, 0, .006)
    put("painted", "#f4efe4", 0, .930, long, .016, .034, 0, .005)


# ------------------------------------------------------------------ low walls: one smooth rail along each
def chains(pieces):
    """The pieces of low wall put together end to end, as lists of (x, y, top) in the plan's units."""
    left, out = list(pieces), []
    ends = lambda s: [(s["x"] + e * (s["halfX"] - 3) * math.cos(s["heading"]), s["y"] + e * (s["halfX"] - 3) * math.sin(s["heading"])) for e in (-1, 1)]
    while left:
        s = left.pop(0)
        a, b = ends(s)
        line = [(*a, s), (*b, s)]
        found = True
        while found:
            found = False
            for t in left:
                p, q = ends(t)
                if math.dist(p, line[-1][:2]) < 7:
                    line.append((*q, t))
                elif math.dist(q, line[0][:2]) < 7:
                    line.insert(0, (*p, t))
                else:
                    continue
                left.remove(t)
                found = True
                break
        out.append(line)
    return out


def near_crib(x, y):
    return 3.3 < x < 3.9 and 1.1 < y < 2.5


def low_walls():
    pieces = [s for s in data["shapes"] if s["n"] == "Low wall"]
    where = lambda s: (s["x"] * U + 4.1, s["y"] * U + 3.15)
    kinds = {"table": [], "slide": [], "rest": []}
    for s in pieces:
        x, y = where(s)
        kinds["table" if x < 2.16 and y < .84 and s["z1"] * U > .8 else "slide" if near_crib(x, y) else "rest"].append(s)
    for kind, mine in kinds.items():
        for line in chains(mine):
            m = Maker("Low wall", "")
            half, level = 5.5 * U, .80 if kind == "table" else 0
            tops = [p[2]["z1"] * U for p in line]
            tops = [sum(tops[max(0, i - 1):i + 2]) / len(tops[max(0, i - 1):i + 2]) for i in range(len(tops))]
            deep = [t - level if kind == "table" else .075 for t in tops]
            finish, colour = {"table": ("timber", OAK), "slide": ("gloss", "#86b7d2"), "rest": ("satin", toned("#e0a18c", .97, .1))}[kind]
            section = lambda t, d: [(-half, t - d), (-half, t - .006), (-half * .72, t - .0015), (0, t), (half * .72, t - .0015), (half, t - .006), (half, t - d)]
            bm, rows, ribs, run = bmesh.new(), [], [], 0
            layer = bm.loops.layers.uv.new("UVMap")
            for i, (x, y, _) in enumerate(line):
                a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
                l = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
                nx, ny = -(b[1] - a[1]) / l, (b[0] - a[0]) / l
                run += math.hypot(x - line[i - 1][0], y - line[i - 1][1]) * U if i else 0
                ribs.append(run)
                # On the rest the sides go all the way down, as what cars hit does.
                rows.append([bm.verts.new(((x * U + nx * o), -(y * U + ny * o), max(z, 0) if kind != "rest" or k not in (0, 6) else 0)) for k, (o, z) in enumerate(section(tops[i], deep[i]))])
            for i in range(len(rows) - 1):
                for k in range(6):
                    f = bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
                    for loop, (r, c) in zip(f.loops, ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k))):
                        loop[layer].uv = ribs[r] / 1.4, .1 + c * .008
            for row in (rows[0], rows[-1]):
                bm.faces.new(row)
            obj = m.add(bm, finish, colour, own_uv=finish == "timber")
            obj.data.polygons[-1].use_smooth = obj.data.polygons[-2].use_smooth = False


# ------------------------------------------------------------------ the crib
COT = dict(x0=2.37, y0=.10, x1=3.97, y1=1.12, z=.46)
skip = lambda *_: None
MODELS.update({"Low wall": skip, "Crib bar": skip})


@model("Mattress")
def mattress(m, s, w, d, h):
    """A fitted sheet pulled over it: flat where cars drive, gathered round the edge."""
    m = plan("Mattress", "crib")
    x0, y0, x1, y1, z = (COT[k] for k in ("x0", "y0", "x1", "y1", "z"))
    nx, ny, soft = 96, 64, .022
    spread = lambda n, size: [size * (.5 - .5 * math.cos(math.pi * (i / n))) * .35 + size * i / n * .65 for i in range(n + 1)]
    xs, ys, rows = spread(nx, x1 - x0), spread(ny, y1 - y0), []

    def high(x, y):
        rim = min(x, x1 - x0 - x, y, y1 - y0 - y)
        pull = math.exp(-rim / .05)
        crease = noise.noise(Vector((x * 5, y * 7, 0))) * .0009 + noise.noise(Vector((x * 23, y * 23, 4))) * .0014 * pull
        drop = soft * (1 - math.sqrt(max(0, 1 - (1 - min(1, rim / soft)) ** 2)))
        return z - .0006 + min(0, crease) - drop
    for y in ys:
        rows.append([(on(x0 + x, y0 + y, high(x, y)), (x, -y)) for x in xs])
    grid(m, "sheet", "#ffffff", rows, flip=True)
    # Its side, with the gathers an elastic makes.
    walls = []
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    for (ax, ay), (bx, by) in zip(corners, corners[1:]):
        long = math.dist((ax, ay), (bx, by))
        out = ((by - ay) / long, -(bx - ax) / long)
        for i in range(int(long / .012)):
            t = i * .012 / long
            walls.append((ax + (bx - ax) * t, ay + (by - ay) * t, out, len(walls) * .012))
    walls.append((*walls[0][:3], len(walls) * .012))
    rows = []
    for k, dz in enumerate((.0215, .035, .060, .084, .096)):
        rows.append([(on(x + o[0] * .0022 * math.sin(u * 95 + 3 * math.sin(u * 7)) * k / 4 * .9, y + o[1] * .0022 * math.sin(u * 95 + 3 * math.sin(u * 7)) * k / 4 * .9, z - dz), (u, dz)) for x, y, o, u in walls])
    grid(m, "sheet", "#f4f1ea", rows, flip=True)
    # The bed it lies in: a beech frame.
    for a, b, c, e in ((x0, y0, x1, y0 + .024), (x0, y1 - .024, x1, y1), (x0, y0, x0 + .024, y1), (x1 - .024, y0, x1, y1)):
        m.box("timber", BEECH, (c - a + .012, e - b + .012, .075), on((a + c) / 2, (b + e) / 2, .292), .006, steps=2)
    m.box("timber", BEECH, (x1 - x0 - .03, y1 - y0 - .03, .014), on((x0 + x1) / 2, (y0 + y1) / 2, .345), .003)


@model("Crib post")
def crib_post(m, s, w, d, h):
    m.box("timber", BEECH, (w, d, h - .028), (0, 0, 0), .009, steps=3)
    m.turned("timber", BEECH, [(0, h - .030), (.017, h - .028), (.013, h - .020), (.021, h - .010), (.0245, h + .004), (.021, h + .018), (.011, h + .027), (0, h + .029)], sides=24)
    for z in (.40, .715):                                               # wooden plugs over its bolts
        m.rod("timber", toned(OAK, .8), (w / 2 - .002, 0, z), (w / 2 + .0015, 0, z), .008, 14)
        m.rod("timber", toned(OAK, .8), (0, -d / 2 + .002, z), (0, -d / 2 - .0015, z), .008, 14)


@model("Crib rail")
def crib_rail(m, s, w, d, h):
    """The top rail, a little proud of the bars, and round bars let into it."""
    along, long = w > d, max(w, d)
    m.box("timber", BEECH, (w if along else .032, .032 if along else d, h + .004), (0, 0, 0), .0105, steps=4)
    n, z0 = round(long / .075), s["z0"] * U
    for i in range(n + 1):
        t = -long / 2 + .008 + (long - .016) * i / n
        x, y = (t, 0) if along else (0, t)
        m.turned("timber", BEECH, [(.0072, .355 - z0), (.0072, .47 - z0), (.0088, .56 - z0), (.0088, .62 - z0), (.0070, .004)], (x, y, 0), sides=14)


@model("Rabbit")
def rabbit(m, s, w, d, h):
    """A knitted rabbit, sat in the corner with its ears flopped."""
    m.at = m.at @ Matrix.Rotation(-math.radians(42), 4, "Z") @ Matrix.Rotation(math.radians(0), 4, "X")
    oat, pale, pink, dark = "#cdb495", "#f1e6d4", "#dca79a", "#3a2f2b"
    # It looks along +x in its own space.
    wrapped(m, "knit", oat, (-.012, 0, .062), (.050, .054, .066))
    wrapped(m, "knit", pale, (.012, 0, .058), (.036, .038, .048))
    wrapped(m, "knit", oat, (.004, 0, .148), (.046, .045, .041))
    wrapped(m, "knit", pale, (.037, 0, .139), (.020, .024, .017), n=12)
    wrapped(m, "felt", pink, (.0555, 0, .1445), (.0045, .0065, .0045), n=8)
    for k in (-1, 1):
        wrapped(m, "knit", oat, (.052, k * .038, .020), (.040, .021, .020), n=12)
        wrapped(m, "felt", pink, (.0895, k * .038, .021), (.0035, .013, .013), n=8)
        wrapped(m, "knit", oat, (.030, k * .052, .078), (.017, .016, .038), turn=(k * .35, -.55, 0), n=12)
        m.pebble("gloss", dark, (.009, .009, .009), (.0405, k * .021, .152), square=0, cuts=3)
        # An ear: up, over and down, its end thicker.
        line = [Vector((-.004, k * .020, .180)), Vector((-.010, k * .034, .205)), Vector((-.008, k * .056, .203)), Vector((0, k * .070, .176)), Vector((.006, k * .074, .140)), Vector((.006, k * .073, .116))]
        line = making.curved(line, 4)
        rows = []
        for i, p in enumerate(line):
            t = i / (len(line) - 1)
            r = .0035 + .0125 * math.sin(math.pi * min(1, .10 + .90 * t)) ** .7
            ahead = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
            side = Vector((1, 0, 0))
            up = ahead.cross(side).normalized()
            rows.append([(p + side * math.cos(a) * r * 1.25 + up * math.sin(a) * r * .45, (a * r, t * .13)) for a in (j * math.pi / 6 for j in range(13))])
        grid(m, "knit", oat, rows)
    wrapped(m, "knit", pale, (-.062, 0, .040), (.020, .020, .020), n=10)
    # A scarf, with its end hanging down.
    m.hose("knit", "#5f8f98", [(.004 + .037 * math.cos(a), .038 * math.sin(a), .112 + .003 * math.sin(3 * a)) for a in (i * math.pi / 12 for i in range(24))], .0105, sides=10, closed=True, flat=.75)
    m.box("knit", "#5f8f98", (.006, .022, .050), (.045, .016, .058), .0025, (0, -.12, 0), steps=2)


@model("Star cushion")
def star_cushion(m, s, w, d, h):
    """Five soft points, sewn round the edge."""
    n, rings, rows = 60, 9, []
    def edge(a):
        t = abs((a / (2 * math.pi / 5)) % 1 - .5) * 2                   # 1 at a tip, 0 between two
        return .049 + .031 * (3 * t * t - 2 * t ** 3)
    for up in (1, -1):
        rows = []
        for i in range(rings + 1):
            f = i / rings
            z = .030 + up * .028 * (1 - f ** 2.4) ** .62
            rows.append([((edge(a) * f * math.cos(a), edge(a) * f * math.sin(a), z), (edge(a) * f * math.cos(a), edge(a) * f * math.sin(a))) for a in (k * 2 * math.pi / n + .4 for k in range(n + 1))])
        grid(m, "felt", "#e6b451", rows, flip=up < 0)
    m.hose("satin", "#b9823a", [(edge(a) * 1.005 * math.cos(a), edge(a) * 1.005 * math.sin(a), .030) for a in (k * 2 * math.pi / n + .4 for k in range(n))], .0017, sides=6, closed=True)
    for k in (-1, 1):                                                   # asleep
        m.hose("satin", "#6b4a2a", [(.016 + .004 * math.sin(a) * 1.0, k * .016 + .0075 * math.cos(a), .0578 - .0004 * abs(k)) for a in (i * math.pi / 6 for i in range(7))], .0011, sides=5)
    m.hose("satin", "#6b4a2a", [(.028 + .003 * math.sin(a), .006 * math.cos(a), .0563) for a in (i * math.pi / 6 for i in range(7))], .0010, sides=5)


def blanket():
    """A striped knitted blanket thrown over the crib's back rail."""
    m = plan("Blanket", "crib bars")
    x0, wide, top, middle = 2.60, .40, .737, .1125
    path = [Vector((0, middle + .025, .492)), Vector((0, middle + .024, .60)), Vector((0, middle + .021, .70)), Vector((0, middle + .013, top - .002)), Vector((0, middle, top + .003)), Vector((0, middle - .015, top - .003)), Vector((0, middle - .024, .70)), Vector((0, middle - .027, .60))]
    line, rows, tints, run = making.curved(path, 7), [], [], 0
    bands = ["#efe4cf"] * 5 + ["#d99a5b"] * 3 + ["#efe4cf"] * 3 + ["#c46d55"] * 5 + ["#efe4cf"] * 3 + ["#6f96a0"] * 3
    for i, p in enumerate(line):
        run += (p - line[i - 1]).length if i else 0
        hang = max(0, (top - .02 - p.z) / .22)
        row = []
        for k in range(41):
            x = k / 40 * wide
            fold = math.sin(x * 48 + .8 * math.sin(x * 13)) * .0062 * hang + .003 * hang * math.sin(x * 21)
            sign = 1 if p.y > middle else -1
            row.append((on(x0 + x * (1 - .05 * hang) + .010 * hang, p.y + fold * sign + sign * .004 * hang, p.z + .003 * math.sin(x * 9 + 1) * hang), (x, run)))
        rows.append(row)
        tints.append(bands[i % len(bands)])
    grid(m, "knit", "#ffffff", rows, tints=tints)
    for k in range(14):                                                 # tassels along the end that shows
        x, y, z = rows[0][round(k * 40 / 13)][0]
        m.turned("knit", "#efe4cf", [(.0055, -.026), (.0045, -.010), (.0022, -.006), (.0030, .001)], (x, y - .001, z), sides=8)


def mobile_arm():
    """The wooden arm that holds the mobile, clamped to the back rail."""
    m, hub = plan("Mobile arm", "crib bars"), data["hazards"]["mobile"]
    x, y, z = hub["x"] * U + 4.1, hub["y"] * U + 3.15, (hub["z"] + 175) * U
    m.box("satin", WHITE, (.046, .054, .052), on(x, .1125, .700), .008, steps=3)
    m.turned("satin", "#d9835f", [(.0115, 0), (.0125, .004), (.0115, .016), (0, .018)], on(x, .1405, .726), (math.pi / 2, 0, 0), sides=18)
    line = making.curved([Vector(on(x, .1125, .745)), Vector(on(x, .1125, .90)), Vector(on(x, .165, 1.02)), Vector(on(x, .33, 1.055)), Vector(on(x, y - .06, 1.00)), Vector(on(x, y, z + .10))], 6)
    m.hose("timber", BEECH, line, [.0115 - .0045 * i / (len(line) - 1) for i in range(len(line))], sides=12)
    m.turned("satin", "#d9835f", [(0, .058), (.016, .062), (.019, .076), (.012, .092), (0, .098)], on(x, y, z), sides=20)
    m.rod("satin", "#efe6d2", on(x, y, z + .004), on(x, y, z + .06), .0014, 6)


def slide_body(s):
    """What stands under the slide, on both sides, and its ribs."""
    m = plan("Slide body")
    y0, y1, top = 1.12, 2.45, .456
    for x, way in ((3.403, -1), (3.797, 1)):
        m.sheet("gloss", "#7fb0cb", [on(x, y0, 0), on(x, y1, 0), on(x, y0, top)])
        side = m.made[-1].data
        if side.polygons[0].normal.x * way < 0:
            side.flip_normals()
        for k in range(1, 6):
            y = y0 + (y1 - y0) * k / 6.6
            high = top * (1 - (y - y0) / (y1 - y0))
            m.box("gloss", "#86b7d2", (.010, .020, max(.01, high - .03)), on(x + way * .004, y, 0), .004, steps=2)
        m.rod("gloss", "#86b7d2", on(x + way * .004, y0, .012), on(x + way * .004, y1 - .05, .012), .012, 12)


@model("Slide foot")
def slide_foot(m, s, w, d, h):
    m.box("plastic", "#e2b04e", (w, d, h), soft=.012, steps=3)


# ------------------------------------------------------------------ the changing table
@model("Changing table")
def changing_table(m, s, w, d, h):
    """A chest of drawers, painted, with an oak top."""
    top, paint = h + .004, "#eee9dd"
    m.box("painted", toned(paint, .80), (w - .10, d - .08, .08), (0, .01, 0), .003)
    m.box("painted", paint, (w - .024, d - .026, top - .10), (0, .002, .062), .005, steps=2)
    m.boards("planks", "#fff4e2", (w, d, .036), (0, 0, top - .0375), .008)
    cols, rows = 3, 3
    wide, tall = (w - .06) / cols, (top - .17) / rows
    for i in range(cols):
        for k in range(rows):
            x, z = (i - (cols - 1) / 2) * wide, .088 + k * tall
            m.box("painted", toned(paint, 1.02), (wide - .014, .014, tall - .014), (x, -d / 2 + .009, z), .0045, steps=2)
            m.box("painted", toned("#a9c4bd", 1), (wide - .075, .004, tall - .070), (x, -d / 2 + .0015, z + .028), .0015)
            for side in (-1, 1):
                m.turned("timber", OAK, [(.006, 0), (.006, .010), (.015, .015), (.0165, .022), (.012, .028), (0, .030)], (x + side * wide * .24, -d / 2 - .0005, z + tall / 2 - .007), FRONT, sides=20)
    # The end that faces the crib: a frame round a panel.
    for a, b, c, e in ((-d / 2 + .05, .095, .06, top - .15), (d / 2 - .05, .095, .06, top - .15)):
        m.box("painted", toned(paint, 1.02), (.010, c, e), (w / 2 - .009, a, b), .003)
    for z in (.095, top - .115):
        m.box("painted", toned(paint, 1.02), (.010, d - .16, .06), (w / 2 - .009, 0, z), .003)


def changing_mat():
    """Wipe-clean and quilted, with a piped edge. Level with what cars drive on."""
    m = plan("Changing mat")
    x0, y0, x1, y1, z = .84, .395, 2.06, .728, .80
    r, n = .04, 10
    outline = [(cx + r * math.cos(a), cy + r * math.sin(a)) for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)) for a in (math.radians(a0 + 90 * k / n) for k in range(n + 1))]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new(on(x, y, z)) for x, y in outline][::-1])
    if f.normal.z < 0:
        f.normal_flip()
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()
    for loop in f.loops:
        loop[layer].uv = loop.vert.co.x / .30, loop.vert.co.y / .30
    m.add(bm, "mat", "#ffffff", own_uv=True, as_drawn=True)
    m.hose("plastic", "#e9f1ea", [on(x, y, z + .0006) for x, y in outline], .0042, sides=8, closed=True, flat=.7)


@model("oil")
def smear(m, s, *_):
    """A dollop of cream, wiped along: thick at one end, in ridges."""
    m = Maker("Cream", "")
    spots = [(x * U, -y * U) for x, y, _ in s["p"]]
    cx, cy, z = sum(p[0] for p in spots) / len(spots), sum(p[1] for p in spots) / len(spots), s["p"][0][2] * U
    outline = making.curved([Vector((*p, 0)) for p in [*spots, spots[0]]], 4)[:-1]
    bm, rings = bmesh.new(), []
    for i in range(20):
        f = 1 - i / 20
        ring_now = []
        for p in outline:
            x, y = cx + (p.x - cx) * f, cy + (p.y - cy) * f
            rim = math.sqrt(max(0, 1 - f ** 5))
            swirl = abs(math.sin((x - cx) * 62 + 2.6 * math.sin((y - cy) * 40))) ** .7 * .0060          # ridges, as fingers leave
            ring_now.append(bm.verts.new((x, y, z + .0003 + rim * (.0022 + swirl + .0030 * math.exp(-((x - cx + .03) ** 2 + (y - cy) ** 2) / .0011)))))
        rings.append(ring_now)
    for a, b in zip(rings, rings[1:]):
        for k in range(len(a)):
            bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
    bm.faces.new(rings[-1])
    m.add(bm, "balm", "#e4d9bf")


@model("Nappy")
def nappy(m, s, w, d, h):
    """Rolled up, stood on its end, and held with a band."""
    r, turns, pick = w / 2, 3.6, m.random
    a0, colour = pick.uniform(0, 6.28), ("#fbfaf6", "#f3f6f6")[pick.random() < .5]
    line = []
    for i in range(73):
        t = i / 72
        line.append((a0 + turns * 2 * math.pi * t, .004 + (r - .009) * t))
    for lift, thick in ((h, .0044),):
        m.hose("cloth", colour, [Vector((q * math.cos(a), q * math.sin(a), lift - .004 + .0015 * math.sin(a * 3))) for a, q in line], thick, sides=8)
    m.turned("cloth", colour, [(r * .93, 0), (r * .99, .006), (r, h * .30), (r * .955, h * .48), (r, h * .68), (r * .985, h - .010), (r * .90, h - .0035)], sides=30)
    m.turned("cloth", toned(colour, .86), [(r * .92, h - .010), (0, h - .010)], sides=24)
    band = ("#7fa9b8", "#e0a45c", "#c97f6b")[int(pick.random() * 3)]
    m.turned("knit", band, [(r * .968, h * .43), (r * .975, h * .435), (r * .975, h * .525), (r * .968, h * .53)], sides=30)


@model("Nappy stack")
def nappy_basket(m, s, w, d, h):
    """A basket of coiled rope, with folded nappies on their sides in it."""
    path = [(sx * (w / 2 - .045) + .037 * math.cos(a), sy * (d / 2 - .045) + .037 * math.sin(a)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in (math.radians(a0 + 15 * k) for k in range(7))]
    coils = 9
    for i in range(coils):
        z = .0065 + i * .0108
        grow = 1 + .012 * math.sin(i * .5)
        m.hose("cloth", "#b98f5f" if i in (5, 6) else "#e3d3b4", [(x * grow, y * grow, z) for x, y in path], .0066, sides=8, closed=True)
    m.box("cloth", "#9c8a6c", (w - .02, d - .02, .004), (0, 0, .055), 0)
    for k in (-1, 1):                                                   # its handles
        m.hose("cloth", "#b98f5f", [(k * (w / 2 - .002 + .012 * math.sin(a)), .034 * math.cos(a), .088 + .030 * math.sin(a)) for a in (i * math.pi / 10 for i in range(11))], .0050, sides=8)
    prints = ["#8fb3c4", "#e7b86a", "#d79080", "#a5bd97"]
    x, i = -w / 2 + .034, 0
    while x < w / 2 - .034:
        thick, lean = m.random.uniform(.020, .025), m.random.uniform(-.09, .09)
        deep, tall = d - .034, h - .055 - m.random.uniform(0, .012)
        # Folded over at the top: a rounded back, thinner towards the open end.
        section = [(-thick / 2, 0), (-thick / 2, tall - thick / 2), (-thick * .36, tall - thick * .16), (0, tall), (thick * .36, tall - thick * .16), (thick / 2, tall - thick / 2), (thick / 2, 0)]
        rows = []
        for t in (-.5, -.485, -.44, 0, .44, .485, .5):
            pinch = 1 - .55 * max(0, (abs(t) - .44) / .06) ** 2
            rows.append([(Vector((x + u * pinch + lean * (v - tall / 2), t * deep, .052 + v * (.94 + .06 * pinch))), (u + v, t * deep)) for u, v in section])
        grid(m, "cloth", "#fbfaf5", rows)
        for e in (-1, 1):                                               # what is printed on the front of it
            m.box("cloth", prints[i % 4], (thick * .80, .010, .0012), (x + lean * tall / 2, e * deep * .24, .052 + tall - .0010), .0004)
        x += thick + .0015
        i += 1


@model("Wipes box")
def wipes(m, s, w, d, h):
    """A soft pack of wipes with a hard lid, open, and the next one standing out of it."""
    blue = "#7fb4c9"
    m.pebble("gloss", blue, (w, d, h * .94), square=.86, cuts=11)
    top = h * .94
    for e in (-1, 1):                                                   # its crimped ends
        m.box("gloss", toned(blue, 1.08), (.012, d * .84, .005), (e * (w / 2 + .001), 0, h * .40), .001)
    m.box("plastic", "#f7f5ef", (.118, .080, .008), (.040, -.004, top - .004), .0035, steps=2, corner=.018)
    m.box("satin", "#d9e4e6", (.074, .040, .0012), (.040, -.004, top + .0040), 0, corner=.014)
    m.box("plastic", "#f7f5ef", (.112, .006, .070), (.040, .040, top + .002), .0026, (-.32, 0, 0), steps=2)
    for k, (lean, high) in enumerate(((.10, .050), (-.32, .038))):       # tissue: thin, crumpled, both sides seen
        rows = []
        for i in range(7):
            f = i / 6
            rows.append([(Vector((.040 + (j / 10 - .5) * (.040 + .034 * f), -.004 + math.sin(j * 1.5 + k * 2) * .005 * (.3 + f) + lean * f * .05, top + .002 + f * high * (1 - .28 * abs(math.sin(j * .9 + k))))), (j * .01, f * .05)) for j in range(11)])
        for flip in (False, True):
            grid(m, "cloth", "#fdfdfb", rows, flip=flip)
    m.text("matte", "#ffffff", "PUDDLEFOOT", .0150, (-.066, .014, top + .0008), wide=.074)
    m.text("matte", "#eaf5f8", "baby wipes", .0090, (-.066, -.010, top + .0008), wide=.070)
    m.flat("matte", "#f3cf74", ring(.0095, 1, 20), (-.066, -.034, top + .0009))


@model("Cream tub")
def cream_tub(m, s, w, d, h):
    """An open pot, fingers have been in it, with its lid leaning on it."""
    r = w / 2 - .002
    m.turned("gloss", "#f8f3e6", [(0, 0), (r - .004, 0), (r, .004), (r, h - .012), (r - .003, h - .010), (r - .003, h), (r - .0065, h), (r - .0065, h - .012)], sides=40)
    m.turned("satin", "#dd8f72", [(r + .0004, .010), (r + .0004, h - .018)], sides=40)
    bm, rows = bmesh.new(), []
    for i in range(9):
        q = (r - .0066) * (1 - i / 9)
        rows.append([bm.verts.new((q * math.cos(a), q * math.sin(a), h - .013 + .006 * math.sin(3.0 * i / 9 * math.pi + a) * (1 - (1 - i / 9) ** 4) - .003)) for a in (k * math.pi / 16 for k in range(32))])
    for a, b in zip(rows, rows[1:]):
        for k in range(32):
            bm.faces.new((a[k], a[(k + 1) % 32], b[(k + 1) % 32], b[k]))
    bm.faces.new(rows[-1])
    m.add(bm, "balm", "#e4d9bf")
    with m.moved((r + .026, -.030, .0385), .55, 0, 0):
        m.turned("gloss", "#dd8f72", [(0, 0), (r - .002, 0), (r + .001, .003), (r + .001, .012), (r - .001, .014)], turn=(0, math.radians(-62), 0), sides=40)
        lid = m.at @ Matrix.Rotation(math.radians(-62), 4, "Y")
    was, m.at = m.at, lid
    m.text("matte", "#fff6e8", "DAPPLE", .0105, (0, .004, -.0006), (math.pi, 0, math.pi / 2), wide=.056)
    m.at = was


@model("Muslins")
def muslins(m, s, w, d, h):
    """Folded cloths, one on another."""
    z = 0
    for i, (colour, material) in enumerate((("#f2ead9", "cloth"), ("#a9c2b4", "cloth"), ("#ffffff", "sheet"), ("#e3b79c", "cloth"))):
        t, dw, dd = (.019, .017, .016, .015)[i], w - .004 - i * .004, d - .006 - i * .006
        turn = (.0, .03, -.04, .025)[i]
        for layer in range(2):                                          # each folded in half, so its front is a round back
            m.box(material, toned(colour, .97 + .03 * layer) if material == "cloth" else colour, (dw - .002 * layer, dd - .003 * layer, t / 2), (0, .001 * layer, z), t * .22, (0, 0, turn), steps=3, corner=.008)
            z += t / 2


# ------------------------------------------------------------------ marks on the road
def road_marks():
    """The start line, and an arrow every so often: felt on the sheet, paint elsewhere. They lie flat, and are lit as what is under them is."""
    points, start = data["track"]["points"], data["track"]["start"]
    n, line, square = len(points), start["x"] + .25 / U, 17
    roofs = [s for s in data["shapes"] if s.get("roof") and s["k"] == "box"]

    def lay(m, material, colour, corners):
        m.sheet(material, colour, [(x * U, -y * U, z * U) for x, y, z in corners])["lies"] = True
    m = Maker("Start", "")
    for row in range(3):
        for k in range(-7, 7):
            x, y, z = line + row * square, start["y"] + k * square, start.get("z", 0) + .7
            lay(m, "satin", "#22242a" if (row + k) % 2 else "#f7f4ec", [(x, y, z), (x + square, y, z), (x + square, y + square, z), (x, y + square, z)])
    for i in range(13, n, 26):
        if any(abs(points[(i + d) % n][2] - points[i][2]) > .5 for d in (-2, -1, 1, 2)):
            continue

        def spot(j, side, rise=.6):
            (x, y, z), (ax, ay, _), (bx, by, _) = points[j % n], points[(j - 1) % n], points[(j + 1) % n]
            l = math.hypot(bx - ax, by - ay)
            return x - (by - ay) / l * side, y + (bx - ax) / l * side, z + rise
        x, y, z = points[i]
        g = next((r["g"] for r in roofs if r.get("g") and abs(r["x"] - x) < r["halfX"] and abs(r["y"] - y) < r["halfY"] and abs(r["z1"] - z) < 30), "")
        m = Maker("Arrow", g)
        for side in (-26, 26):
            lay(m, "satin", "#dd6a3c", [spot(i - 1, side), spot(i + 2, 0), spot(i, 0)])


# ------------------------------------------------------------------ what moves: the mobile
def mobile_parts():
    """Each hangs from its own middle: the shapes from the mattress up, the cross from where it turns."""
    hub, made = data["hazards"]["mobile"], {}

    def start(name):
        m = Maker(name, "")
        made[name] = m
        return m
    m = start("Mobile")
    arm = hub["arm"] * U
    for turn in (0, math.pi / 2):
        a = Vector((math.cos(turn), math.sin(turn), 0))
        m.rod("timber", BEECH, -a * (arm + .008), a * (arm + .008), .0048, 12)
        for e in (-1, 1):
            m.pebble("satin", ("#d9835f", "#6f96a0")[turn > 0], (.018, .018, .018), a * e * (arm + .010) - Vector((0, 0, .009)), square=0, cuts=4)
    m.turned("satin", "#e6b451", [(0, -.010), (.016, -.008), (.019, 0), (.016, .008), (0, .010)], sides=20)
    r = hub["radius"] * U * .96

    def outline_of(kind):
        n, out = 72, []
        for k in range(n):
            a = 2 * math.pi * k / n
            if kind == "star":
                t = abs((a / (2 * math.pi / 5)) % 1 - .5) * 2
                q = r * (.60 + .40 * (3 * t * t - 2 * t ** 3))
                out.append((q * math.cos(a), q * math.sin(a)))
            elif kind == "cloud":
                blobs = ((-.52, -.14, .40), (-.05, .16, .56), (.50, -.08, .43), (0, -.24, .36))
                q = max((r * (bx * math.cos(a) + by * math.sin(a) + math.sqrt(max(0, br ** 2 - (bx * math.sin(a) - by * math.cos(a)) ** 2))) if br ** 2 > (bx * math.sin(a) - by * math.cos(a)) ** 2 else 0) for bx, by, br in blobs)
                out.append((q * math.cos(a), max(q * math.sin(a), -.50 * r)))
            elif kind == "moon":
                half = n // 2
                if k < half:
                    b = math.radians(50) + math.radians(260) * k / half
                    out.append((r * math.cos(b), r * math.sin(b)))
                else:
                    b = math.radians(-66) - math.radians(228) * (k - half) / half
                    out.append((r * (.36 + .72 * math.cos(b)), r * .80 * math.sin(b)))
            else:                                                       # a heart
                x, y = 16 * math.sin(a) ** 3, 13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)
                out.append((x / 17.5 * r, (y + 2) / 17.5 * r))
        return out
    for i, (kind, colour, thread) in enumerate((("star", "#e6b451", "#fff3d6"), ("cloud", "#8db3c6", "#ffffff"), ("heart", "#d9785f", "#ffe3d6"), ("moon", "#f0e6cf", "#c79f62"))):
        m, thick, low = start(f"Felt {i}"), .022, 4 * U
        outline = outline_of(kind)
        cx, cy = (sum(p[k] for p in outline) / len(outline) for k in (0, 1))
        if kind == "moon":
            cx = -.55 * r
        shrink = lambda f: [(cx + (x - cx) * f, cy + (y - cy) * f) for x, y in outline]
        if kind == "moon":                                              # too bent to shrink towards a point
            shrink = lambda f: [(x - (x - .64 * r * math.cos(math.atan2(y, x)) * 1.0) * (1 - f), y - (y - .80 * r * math.sin(math.atan2(y, x))) * (1 - f)) for x, y in outline]
        steps = [(.90, 0), (.975, .12), (1, .5), (.975, .88), (.90, 1), (.55, 1.13)]
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        rims = [[bm.verts.new((x, y, low + thick * h)) for x, y in shrink(f)] for f, h in steps]
        for a, b in zip(rims, rims[1:]):
            for k in range(len(a)):
                bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
        bm.faces.new(rims[0])
        bmesh.ops.triangulate(bm, faces=[bm.faces.new(rims[-1])])
        bm.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            for loop in f.loops:
                loop[layer].uv = (loop.vert.co.x + loop.vert.co.z) / .1, (loop.vert.co.y + loop.vert.co.z) / .1
        m.add(bm, "felt", colour, own_uv=True)
        stitch = shrink(.82)
        for k in range(0, len(stitch), 3):                              # running stitch round the edge
            (ax, ay), (bx, by) = stitch[k], stitch[(k + 2) % len(stitch)]
            if math.dist((ax, ay), (bx, by)) < r * .5:
                m.rod("satin", thread, (ax, ay, low + thick * 1.05), (bx, by, low + thick * 1.05), .0011, 5)
        px, py = (-.72 * r, 0) if kind == "moon" else (0, 0)
        m.rod("satin", "#f3ecdc", (px, py, low + thick), (0, 0, 175 * U), .0009, 5)
        m.pebble("satin", ("#6f96a0", "#d9835f", "#e6b451", "#a5bd97")[i], (.013, .013, .013), (0, 0, .150), square=0, cuts=3)
    return made


def export_things(made):
    """One mesh for each, hung from an empty with its name; colours in the corners, as the room's are."""
    tops = []
    for name, m in made.items():
        for o in m.made:
            room_kit.kit.box_project(o)
            if o.data.uv_layers.get("UVMap") is None:
                o.data.uv_layers.new(name="UVMap")
        bpy.ops.object.select_all(action="DESELECT")
        for o in m.made:
            o.select_set(True)
        bpy.context.view_layer.objects.active = m.made[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.name = o.data.name = name
        for key in list(o.keys()):
            del o[key]
        tops.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in tops:
        o.select_set(True)
    path = os.path.join(OUT, "nursery-things.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=80, export_lights=False, export_cameras=False)
    print(f"Things: {os.path.getsize(path) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in tops)} faces")
    for o in tops:
        bpy.data.objects.remove(o)


# ------------------------------------------------------------------ all of it
def build():
    waiting = set()
    for s in data["shapes"]:
        m = Maker(s["n"], s.get("g"), s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        size = (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U) if "halfX" in s else (0, 0, 0)
        if s["k"] == "sheet":
            x, y = s["p"][0][0] * U + 4.1, s["p"][0][1] * U + 3.15
            if s["n"] == "bench" and (s.get("g") == "crib" or y < .2 and x < .3):
                continue                                                # the mattress and the changing table have tops of their own
            if s["n"] == "ramp" and 3.3 < x < 3.9 and y < 1.2:
                flat_sheet(s, "gloss", "#93c3dc")
                slide_body(s)
                continue
        if s["n"] == "Slide":
            continue                                                    # steps, for cars to hit: slide_body is what is seen
        make = MODELS.get(s["n"])
        if not make:
            waiting.add(s["n"])
        (make or plain)(m, s, *size)
    low_walls()
    blanket()
    mobile_arm()
    changing_mat()
    road_marks()
    print("Still plain:", ", ".join(sorted(waiting)))


bpy.ops.wm.read_factory_settings(use_empty=True)
export_things(mobile_parts())
build()
if "--save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "nursery.blend"), compress=True)
kit = room_kit.kit
room, lying = room_kit.join()
for o in lying:
    o.hide_render = True
room_kit.pack_light(room)
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = kit.load_light(os.path.join(OUT, "nursery-lightmap.webp"))[::-1]
    room_kit.SIZE = light.shape[0]
else:
    light, shadows = room_kit.bake(room)
    room_kit.save_shade(shadows)
    light = np.maximum(light, .06)
    kit.save_light(os.path.join(WORK, "office-lightmap.webp"), light)
room_kit.lay_down(room, lying)
if "--quick" not in ARGS or not os.path.exists(os.path.join(OUT, "nursery-env.webp")):
    room_kit.render_env()
room_kit.data["laptop"] = None                            # layout_mark counts the office's laptop in: there is none here
along = {"layout": room_kit.layout_mark(), "every": 4, "light": room_kit.light_along(room, light)}
json.dump(along, open(os.path.join(OUT, "nursery-light.json"), "w"), separators=(",", ":"))
room_kit.export(room)
for name in os.listdir(WORK):
    shutil.move(os.path.join(WORK, name), os.path.join(OUT, name.replace("office-", "nursery-")))
print("Total:", round(sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT)) / 1e6, 2), "MB")
