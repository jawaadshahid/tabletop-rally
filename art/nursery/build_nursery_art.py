"""Build, light and export what the Nursery looks like, from the layout. Run headless after build-nursery.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/nursery/build_nursery_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials or reflections: no bake
    ... -- --save       also write art/nursery/nursery.blend, to look round in Blender

It reads src/assets/nursery/nursery-track.json, so what you see always stands where the cars hit it. Every named shape there
becomes a model (MODELS below) or, until it has one, stays a plain shape with softened edges. It writes, into src/assets/nursery:
  nursery-room.glb       everything that stands still, one mesh for each group that fades together
  nursery-baby.bin       the baby, with its joints (art/nursery/baby.py, src/nursery/baby-model.ts)
  nursery-things.glb     what moves and has a model: each hangs from a node of its own name
  nursery-lightmap.webp  soft daylight and light bounced off things, and nursery-shade.webp, how much of the sun reaches each spot
  nursery-env.webp       the room all round, for reflections
  nursery-light.json     the soft light along the road, for the cars, and which layout this was built from

How things are made (art/office/making.py) and how a room is joined, lit and packed (art/office/build_office_art.py) are Home
Office's.
"""
import json
import math
import os
import random
import shutil
import struct
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import ARGS, BEECH, HERE, MODELS, OAK, OUT, SUN_COLOUR, WHITE, WORK, data, grid, making, model, on, plan, room_kit, wrapped  # noqa: E402
import baby                                                              # noqa: E402
import moving                                                            # noqa: E402
import furniture                                                         # noqa: E402  (its models add themselves to MODELS)
import edges                                                             # noqa: E402,F401
import ledges                                                            # noqa: E402
import tape                                                              # noqa: E402
import light as cleaning                                                 # noqa: E402
from making import FRONT, U, Maker, linear, ring, toned                 # noqa: E402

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


def rounded_off(line, tops):
    """What cars hit is short straight pieces: where they turn, the rail that is seen goes round in a curve through the same points."""
    out, high = [line[0]], [tops[0]]
    way = lambda i: math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0])
    bend = [0, *(abs(math.remainder(way(i) - way(i - 1), 2 * math.pi)) for i in range(1, len(line) - 1)), 0]
    for i in range(len(line) - 1):
        p, q, r, s = (line[max(0, min(len(line) - 1, i + k))] for k in (-1, 0, 1, 2))
        parts = 1 + round(min(3, max(bend[i], bend[i + 1]) / .07)) if max(bend[i], bend[i + 1]) < 1 else 1
        for k in range(1, parts + 1):
            t = k / parts
            out.append((*(.5 * (2 * q[j] + (r[j] - p[j]) * t + (2 * p[j] - 5 * q[j] + 4 * r[j] - s[j]) * t * t + (3 * q[j] - p[j] - 3 * r[j] + s[j]) * t ** 3) for j in (0, 1)), r[2]))
            high.append(tops[i] + (tops[i + 1] - tops[i]) * t)
    return out, high


def near_crib(x, y):
    return 3.2 < x < 3.8 and .9 < y < 2.75


def low_walls():
    pieces = [s for s in data["shapes"] if s["n"] == "Low wall"]
    where = lambda s: (s["x"] * U + 4.1, s["y"] * U + 3.15)
    kinds = {"table": [], "slide": [], "climb": [], "bricks": [], "rest": []}
    for s in pieces:
        x, y = where(s)
        kinds["table" if x < 2.16 and y < .84 and s["z1"] * U > .8 else "slide" if near_crib(x, y) else "climb" if x < 1 else "bricks" if y < 3.4 or x < 3 else "rest"].append(s)
    for kind, mine in kinds.items():
        for line in chains(mine):
            m = Maker("Low wall", "")
            half, level = 5.5 * U, .80 if kind == "table" else 0
            tops = [p[2]["z1"] * U for p in line]
            tops = [sum(tops[max(0, i - 1):i + 2]) / len(tops[max(0, i - 1):i + 2]) for i in range(len(tops))]
            line, tops = rounded_off(line, tops)
            deep = [t - level if kind == "table" else .075 for t in tops]
            finish, colour = {"table": ("timber", OAK), "slide": ("gloss", "#86b7d2"), "climb": ("timber", OAK), "bricks": ("gloss", "#efe5cf"), "rest": ("satin", "#7f9f97")}[kind]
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
                rows.append([bm.verts.new(((x * U + nx * o), -(y * U + ny * o), max(z, 0) if kind in ("table", "slide") or k not in (0, 6) else 0)) for k, (o, z) in enumerate(section(tops[i], deep[i]))])
            for i in range(len(rows) - 1):
                for k in range(6):
                    f = bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
                    for loop, (r, c) in zip(f.loops, ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k))):
                        loop[layer].uv = ribs[r] / 1.4, .1 + c * .008
            for row in (rows[0], rows[-1]):
                bm.faces.new(row)
            obj = m.add(bm, finish, colour, own_uv=finish == "timber")
            if kind == "bricks":                                        # long thin bricks end to end, by turns
                tint, paints = obj.data.color_attributes["Tint"].data, ["#d9745f", "#efe5cf", "#e6b655", "#efe5cf"] if line[0][0] * U + 4.1 > 3.2 else ["#6f9fc2", "#efe5cf"]
                for n, p in enumerate(obj.data.polygons):
                    for c in p.loop_indices:
                        tint[c].color = (*linear(paints[int(ribs[min(n // 6, len(ribs) - 1)] / .16) % len(paints)]), 1)
            obj.data.polygons[-1].use_smooth = obj.data.polygons[-2].use_smooth = False


# ------------------------------------------------------------------ the crib
COT = dict(x0=3.29, y0=.98, x1=5.06, y1=1.93, z=.30)
BED = dict(x0=2.37, y0=.10, x1=3.72, y1=.95, z=.46)
skip = lambda *_: None
MODELS.update({"Low wall": skip, "Crib bar": skip})


@model("Mattress", "Daybed mattress")
def mattress(m, s, w, d, h):
    """A fitted sheet pulled over it: flat where cars drive, gathered round the edge."""
    mine, cot = (COT, True) if s["n"] == "Mattress" else (BED, False)
    m = plan("Mattress", s["g"])
    x0, y0, x1, y1, z = (mine[k] for k in ("x0", "y0", "x1", "y1", "z"))
    nx, ny, soft = 72, 44, .022
    spread = lambda n, size: [size * (.5 - .5 * math.cos(math.pi * (i / n))) * .35 + size * i / n * .65 for i in range(n + 1)]
    xs, ys, rows = spread(nx, x1 - x0), spread(ny, y1 - y0), []

    def high(x, y):
        rim = min(x, x1 - x0 - x, y, y1 - y0 - y)
        pull = math.exp(-rim / .05)
        # Slack that has gathered into long soft creases, most of them on the slant. None at the edge, where the next thing meets it.
        bend = noise.noise(Vector((x * 2.1, y * 2.1, 7))) * .22
        ridge = lambda a, b, k, seed: (1 - abs(noise.noise(Vector(((x * a + y * b + bend) * k, (y * a - x * b) * 1.7, seed))))) ** 9
        slack = .45 + .55 * max(0, noise.noise(Vector((x * 1.9, y * 1.9, 2))) * 1.6 + .4)
        crease = -.0040 * min(1, max(0, rim - .03) / .09) * slack * (1 - max(ridge(.80, .60, 5.2, 1), .8 * ridge(.35, -.94, 6.4, 5))) + noise.noise(Vector((x * 23, y * 23, 4))) * .0014 * pull
        drop = soft * (1 - math.sqrt(max(0, 1 - (1 - min(1, rim / soft)) ** 2)))
        return z - .0006 + min(0, crease) - drop
    for y in ys:
        rows.append([(on(x0 + x, y0 + y, high(x, y)), (x, -y)) for x in xs])
    grid(m, "sheet", "#ffffff" if cot else "#f2ebdf", rows, flip=True)
    # Its side, with the gathers an elastic makes.
    walls = []
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    for (ax, ay), (bx, by) in zip(corners, corners[1:]):
        long = math.dist((ax, ay), (bx, by))
        out = ((by - ay) / long, -(bx - ax) / long)
        for i in range(int(long / .016)):
            t = i * .016 / long
            walls.append((ax + (bx - ax) * t, ay + (by - ay) * t, out, len(walls) * .016))
    walls.append((*walls[0][:3], len(walls) * .016))
    rows = []
    for k, dz in enumerate((.0215, .035, .060, .084, .096)):
        rows.append([(on(x + o[0] * .0022 * math.sin(u * 95 + 3 * math.sin(u * 7)) * k / 4 * .9, y + o[1] * .0022 * math.sin(u * 95 + 3 * math.sin(u * 7)) * k / 4 * .9, z - dz), (u, dz)) for x, y, o, u in walls])
    grid(m, "sheet", "#f4f1ea" if cot else "#e6dccb", rows, flip=True)
    # The bed it lies in: a beech frame.
    for a, b, c, e in ((x0, y0, x1, y0 + .024), (x0, y1 - .024, x1, y1), (x0, y0, x0 + .024, y1), (x1 - .024, y0, x1, y1)):
        # Two of them run past the other two, a hair higher: faces in one plane would flicker.
        past = .0015 * (c - a < e - b)
        m.box("timber", BEECH, (c - a + .012 + past * 2, e - b + .012 - past * 2, .075 + past), on((a + c) / 2, (b + e) / 2, z - .168), .006, steps=2)
    m.box("timber", BEECH, (x1 - x0 - .03, y1 - y0 - .03, .014), on((x0 + x1) / 2, (y0 + y1) / 2, z - .115), .003)


@model("Crib post")
def crib_post(m, s, w, d, h):
    m.box("timber", BEECH, (w, d, h - .028), (0, 0, 0), .009, steps=3)
    m.turned("timber", BEECH, [(0, h - .030), (.017, h - .028), (.013, h - .020), (.021, h - .010), (.0245, h + .004), (.021, h + .018), (.011, h + .027), (0, h + .029)], sides=24)


@model("Crib rail")
def crib_rail(m, s, w, d, h):
    """The top rail, a little proud of the bars, and round bars let into it."""
    along, long = w > d, max(w, d)
    m.box("timber", BEECH, (w if along else .032, .032 if along else d, h + .004), (0, 0, 0), .0105, steps=4)
    n, z0 = round(long / .075), s["z0"] * U
    for i in range(n + 1):
        t = -long / 2 + long * i / n
        x, y = (t, 0) if along else (0, t)
        m.turned("timber", BEECH, [(.0072, .20 - z0), (.0072, .31 - z0), (.0086, .39 - z0), (.0086, .46 - z0), (.0070, .004)], (x, y, 0), sides=10)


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
        m.pebble("gloss", dark, (.009, .009, .009), (.0405, k * .021, .152), square=0, cuts=2)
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


def blanket():
    """A striped knitted blanket thrown over the rail at the crib's end."""
    m = plan("Blanket", "crib bars")
    y0, wide, top, middle, down = 1.24, .40, .594, 3.3025, .143
    path = [Vector((0, middle + .025, .492 - down)), Vector((0, middle + .024, .60 - down)), Vector((0, middle + .021, .70 - down)), Vector((0, middle + .013, top - .002)), Vector((0, middle, top + .003)), Vector((0, middle - .015, top - .003)), Vector((0, middle - .024, .70 - down)), Vector((0, middle - .027, .60 - down))]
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
            row.append((on(p.y + fold * sign + sign * .004 * hang, y0 + x * (1 - .05 * hang) + .010 * hang, p.z + .003 * math.sin(x * 9 + 1) * hang), (x, run)))
        rows.append(row)
        tints.append(bands[i % len(bands)])
    grid(m, "knit", "#ffffff", rows, tints=tints, flip=True)
    for k in range(14):                                                 # tassels along the end that shows
        x, y, z = rows[0][round(k * 40 / 13)][0]
        m.turned("knit", "#efe4cf", [(.0055, -.026), (.0045, -.010), (.0022, -.006), (.0030, .001)], (x + .001, y, z), sides=8)


def mobile_arm():
    """The wooden arm that holds the mobile, clamped to the daybed's back rail."""
    m, hub = plan("Mobile arm", "daybed"), data["hazards"]["mobile"]
    x, y, z = hub["x"] * U + 4.1, hub["y"] * U + 3.15, (hub["z"] + 175) * U
    m.box("satin", WHITE, (.046, .054, .052), on(x, .1150, .535), .008, steps=3)
    m.turned("satin", "#d9835f", [(.0115, 0), (.0125, .004), (.0115, .016), (0, .018)], on(x, .1430, .561), (math.pi / 2, 0, 0), sides=18)
    line = making.curved([Vector(on(x, .1150, .580)), Vector(on(x, .1150, .85)), Vector(on(x, .165, 1.02)), Vector(on(x, .33, 1.055)), Vector(on(x, y - .06, 1.00)), Vector(on(x, y, z + .10))], 6)
    m.hose("timber", BEECH, line, [.0115 - .0045 * i / (len(line) - 1) for i in range(len(line))], sides=12)
    m.turned("satin", "#d9835f", [(0, .058), (.016, .062), (.019, .076), (.012, .092), (0, .098)], on(x, y, z), sides=20)
    m.rod("satin", "#efe6d2", on(x, y, z + .004), on(x, y, z + .06), .0014, 6)


@model("Daybed rail")
def bed_rail(m, s, w, d, h):
    m.box("timber", BEECH, (w, d, h + .09), (0, 0, -.09), .010, steps=4)


@model("Daybed post")
def bed_post(m, s, w, d, h):
    m.box("timber", BEECH, (w + .004, d + .004, h - .02), (0, 0, 0), .009, steps=3)      # proud of the rails let into it
    m.pebble("satin", "#6f96a0", (.045, .045, .042), (0, 0, h - .022), square=0, cuts=7)


@model("Bolster")
def crib_bolster(m, s, w, d, h):
    """A long stuffed roll across the mattress: this side of it is the road's, that side the baby's."""
    bands, n = ["#a9c2b0", "#f1e8d6", "#dba487", "#f1e8d6"], 12
    for i in range(n):
        a, b = -d / 2 + d * i / n, -d / 2 + d * (i + 1) / n
        ends = (i == 0, i == n - 1)
        shape = [(.30 if ends[0] and k == 0 else .30 if ends[1] and k == 4 else (.90, .985, 1, .985, .90)[k]) for k in range(5)]
        m.hose("knit", bands[i % 4], [(0, a + (b - a) * k / 4, h * .5) for k in range(5)], [h * .54 * f for f in shape], sides=16)


def wedge(s):
    """A soft step down from the daybed, sewn over."""
    top = [Vector(on(x * U + 4.1, y * U + 3.15, z * U)) for x, y, z in s["p"]]
    m = plan("Wedge", "crib")
    furniture.solid(m, "felt", "#c98a70", top, .30, .0015)
    foot, head = sorted(top, key=lambda q: q.z)[:2], sorted(top, key=lambda q: q.z)[2:]
    foot, head = sorted(foot, key=lambda q: q.x), sorted(head, key=lambda q: q.x)
    spot = lambda u, v, lift=0: head[0].lerp(head[1], u).lerp(foot[0].lerp(foot[1], u), v) + Vector((0, 0, lift))
    n = 10
    for i in range(n):
        m.sheet("felt", ("#dd9a7c", "#f1e2c9")[i % 2], [spot(0, i / n), spot(1, i / n), spot(1, (i + 1) / n), spot(0, (i + 1) / n)][::-1])
    for u in (0, 1):
        m.hose("cloth", "#b9745b", [spot(u, k / 8, .001) for k in range(9)], .0045, sides=6)


def slide_body(s):
    """What stands under the slide, on both sides, and its ribs."""
    m = plan("Slide body")
    y0, y1, top = 1.93, 2.66, .296
    for x, way in ((3.303, -1), (3.697, 1)):
        m.sheet("gloss", "#7fb0cb", [on(x, y0, 0), on(x, y1, 0), on(x, y0, top)])
        side = m.made[-1].data
        if side.polygons[0].normal.x * way < 0:
            side.flip_normals()
        for k in range(1, 4):
            y = y0 + (y1 - y0) * k / 4.6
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
    for i in range(15):
        f = 1 - i / 15
        ring_now = []
        for p in outline:
            x, y = cx + (p.x - cx) * f, cy + (p.y - cy) * f
            rim = math.sqrt(max(0, 1 - f ** 5))
            swirl = abs(math.sin((x - cx) * 62 + 2.6 * math.sin((y - cy) * 40))) ** .7 * .0075          # ridges, as fingers leave
            ring_now.append(bm.verts.new((x, y, z + .0003 + rim * (.0050 + swirl + .0030 * math.exp(-((x - cx + .03) ** 2 + (y - cy) ** 2) / .0011)))))
        rings.append(ring_now)
    for a, b in zip(rings, rings[1:]):
        for k in range(len(a)):
            bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
    bm.faces.new(rings[-1])
    m.add(bm, "balm", "#f4efe5")
    # Squeezed out of the tube on top of it: a rope of cream that winds in on itself and ends in a tip. And a few drops that missed.
    rx, ry = max(p[0] for p in spots) - cx, max(p[1] for p in spots) - cy
    line, wide = [], []
    for k in range(64):
        t = k / 63
        a, q = 1.2 + cx * 9 + t * 2 * math.pi * 2.35, min(rx, ry) * .40 * (1 - t) ** .8
        line.append(Vector((cx - rx * .12 + q * math.cos(a), cy + q * math.sin(a), z + .0095 + .0165 * t ** 1.5)))
        wide.append(.0088 * (1 - .30 * t) * (1 if t < .93 else max(.12, (1 - t) / .07)) * min(1, .4 + t * 12))
    m.hose("balm", "#fbf8f0", line, wide, sides=8)
    for k in range(4):
        a = 1.3 + k * 1.9 + cx * 7
        m.turned("balm", "#f1ece0", [(0, 0), (.006 + .002 * (k % 2), 0), (.0045, .0022), (0, .0032)], (cx + rx * 1.18 * math.cos(a), cy + ry * 1.22 * math.sin(a), z + .0003), sides=8)


@model("Nappy")
def nappy(m, s, w, d, h):
    """Rolled up, stood on its end, and held with a band."""
    r, turns, pick = w / 2, 3.6, m.random
    a0, colour = pick.uniform(0, 6.28), ("#fbfaf6", "#f3f6f6")[pick.random() < .5]
    line = []
    for i in range(49):
        t = i / 48
        line.append((a0 + turns * 2 * math.pi * t, .004 + (r - .009) * t))
    for lift, thick in ((h, .0044),):
        m.hose("felt", colour, [Vector((q * math.cos(a), q * math.sin(a), lift - .004 + .0015 * math.sin(a * 3))) for a, q in line], thick, sides=6)
    m.turned("felt", colour, [(r * .93, 0), (r * .99, .006), (r, h * .30), (r * .955, h * .48), (r, h * .68), (r * .985, h - .010), (r * .90, h - .0035)], sides=30)
    m.turned("felt", toned(colour, .90), [(r * .92, h - .010), (0, h - .010)], sides=24)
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
        grid(m, "felt", "#ffffff", rows)
        for e in (-1, 1):                                               # what is printed on the front of it
            m.box("felt", prints[i % 4], (thick * .80, .010, .0012), (x + lean * tall / 2, e * deep * .24, .052 + tall - .0010), .0004)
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
    m.box("gloss", toned(blue, 1.12), (.112, .007, .066), (.040, .041, top + .001), .003, (-.32, 0, 0), steps=3)
    rows = []                                                           # the next one, drawn up through the slot: a soft peak, thick enough to have two sides
    for i in range(11):
        f = i / 10
        wide, thick = (.025 + .010 * math.sin(math.pi * f * .8)) * (1 - f ** 5 * .75), (.0085 + .004 * math.sin(math.pi * f)) * (1 - f ** 4 * .7)
        row = []
        for j in range(29):
            a = 2 * math.pi * j / 28
            flute = 1 + .20 * math.sin(a * 5 + f * 2.2) * f
            row.append((Vector((.040 + wide * math.cos(a) + .010 * f * f, -.004 + thick * flute * math.sin(a) + .004 * math.sin(math.cos(a) * 3 + f * 2) * f - .012 * f * f, top + .002 + .046 * f * (1 - .16 * math.cos(a) * f) + .004 * math.sin(a * 3) * f)), (a * .02, f * .05)))
        rows.append(row)
    rows.append([(sum((p for p, _ in rows[-1][:-1]), Vector()) / 28 + Vector((0, 0, .001)), (0, .05))] * 29)
    tissue = grid(m, "felt", "#fdfdfb", rows)
    if tissue.data.polygons[7].normal.y * 1 < 0:                        # a quarter of the way round, it faces away from the player
        tissue.data.flip_normals()
    m.text("matte", "#ffffff", "PUDDLEFOOT", .0150, (-.066, .014, top + .0008), wide=.074)
    m.text("matte", "#eaf5f8", "baby wipes", .0090, (-.066, -.010, top + .0008), wide=.070)
    m.flat("matte", "#f3cf74", ring(.0095, 1, 20), (-.066, -.034, top + .0009))


@model("Cream tub")
def cream_tub(m, s, w, d, h):
    """An open pot, fingers have been in it, with its lid beside it."""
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
    m.add(bm, "balm", "#f6f1e6")
    with m.moved((r * 2 + .014, -.018, 0)):
        m.turned("gloss", "#dd8f72", [(r - .001, 0), (r + .001, .002), (r + .001, .011), (r - .002, .014), (0, .014)], sides=40)
        m.turned("satin", "#e8a78c", [(r * .80, .0146), (0, .0146)], sides=36)
        m.text("matte", "#fff6e8", "DAPPLE", .0115, (0, 0, .0152), (0, 0, m.view - math.pi / 2), wide=.056)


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
    """The start line, and the tape and arrows (tape.py). They lie flat, and are lit as what is under them is."""
    start = data["track"]["start"]
    line, square = start["x"] + .25 / U, 17
    roofs = [s for s in data["shapes"] if s.get("roof") and s["k"] == "box"]

    # Chequered tape: three rows of squares and a white edge along each side, torn off the roll at both ends.
    m, pick = Maker("Start", ""), random.Random(3)
    left, right, z = start["y"] - 7 * square, start["y"] + 7 * square, start.get("z", 0) + .7
    torn = {end: [pick.uniform(-2.2, 2.2) for _ in range(23)] for end in (left, right)}
    def rag(end, x):
        t = max(0, min(21.999, (x - line + 5) / (3 * square + 10) * 22))
        return torn[end][int(t)] * (1 - t % 1) + torn[end][int(t) + 1] * (t % 1)
    def piece(colour, xa, ya, xb, yb):
        steps = [xa + (xb - xa) * i / 7 for i in range(8)]
        low = [(x, ya + rag(ya, x)) for x in steps] if ya == left else [(xa, ya), (xb, ya)]
        far = [(x, yb + rag(yb, x)) for x in reversed(steps)] if yb == right else [(xb, yb), (xa, yb)]
        spots = low + far
        m.sheet("card", colour, [(x * U, -y * U, z * U) for x, y in spots])["lies"] = True
    for row in range(3):
        for k in range(-7, 7):
            ink = [c * pick.uniform(.97, 1.03) for c in toned("#2b2c33" if (row + k) % 2 else "#f7f4ec")]
            piece(ink, line + row * square, start["y"] + k * square, line + (row + 1) * square, start["y"] + (k + 1) * square)
    for xa in (line - 5, line + 3 * square):
        piece("#f7f4ec", xa, left, xa + 5, right)
    tape.lay(data, lambda x, y, z: next((r["g"] for r in roofs if r.get("g") and abs(r["x"] - x) < r["halfX"] and abs(r["y"] - y) < r["halfY"] and abs(r["z1"] - z) < 30), ""))


def shrink_pictures():
    """Half size is plenty for these: cars see them from well above, and it keeps the download within Home Office's."""
    for image in bpy.data.images:
        size = {"rug": 512, "rug-nrm": 256, "knit-nrm": 256}.get(name := os.path.splitext(os.path.basename(image.filepath))[0])
        if name in ("planks-orm", "painted-orm"):                       # how they shine
            size = image.size[0] // 2
        if size and image.size[0] > size:
            image.scale(size, size)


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
    shrink_pictures()
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=80, export_lights=False, export_cameras=False)
    # Packed as the room is, but whole: these turn, so any side may show.
    drop, room_kit.kit.drop_unseen = room_kit.kit.drop_unseen, lambda *_: None
    room_kit.tighten(path)
    room_kit.kit.drop_unseen = drop
    weld(path)
    print(f"Things: {os.path.getsize(path) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in tops)} faces")
    for o in tops:
        bpy.data.objects.remove(o)


def weld(path):
    """Corners that are the same in every way are kept once. Many were apart only for where a picture lies, in finishes that have none."""
    with open(path, "rb") as f:
        raw = f.read()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + length]), raw[28 + length:]
    views = [bytes(blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in doc["bufferViews"]]
    wide, before, after = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5126: 4}, 0, 0
    users = [a for m in doc["meshes"] for p in m["primitives"] for a in (p["indices"], *p["attributes"].values())]
    assert len(users) == len(set(users)) and len({doc["accessors"][a]["bufferView"] for a in users}) == len(users), "each has lists of its own"
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        mine = [doc["accessors"][a] for a in prim["attributes"].values()]
        n = mine[0]["count"]
        rows = []
        for a in mine:
            view = doc["bufferViews"][a["bufferView"]]
            step = view.get("byteStride") or wide[a["componentType"]] * int(a["type"][-1])
            rows.append(np.frombuffer(views[a["bufferView"]], "u1")[:n * step].reshape(n, step))
        table = np.concatenate(rows, 1)
        _, first, where = np.unique(np.ascontiguousarray(table).view(np.dtype((np.void, table.shape[1]))).ravel(), return_index=True, return_inverse=True)
        order = np.argsort(first)                                       # still in the order they are first used
        rank = np.empty(len(order), np.int64)
        rank[order] = np.arange(len(order))
        keep = first[order]
        for a, r in zip(mine, rows):
            views[a["bufferView"]] = r[keep].tobytes()
            a["count"] = len(keep)
        index = doc["accessors"][prim["indices"]]
        was = np.frombuffer(views[index["bufferView"]], {5121: "u1", 5123: "<u2", 5125: "<u4"}[index["componentType"]])[:index["count"]]
        small = len(keep) < 65535
        views[index["bufferView"]] = rank[where.ravel()[was]].astype("<u2" if small else "<u4").tobytes()
        index["componentType"] = 5123 if small else 5125
        index.pop("min", None)
        index.pop("max", None)
        before, after = before + n, after + len(keep)
    out = bytearray()
    for view, part in zip(doc["bufferViews"], views):
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(part)
        out += part
    out += b"\0" * (-len(out) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
    print(f"Welded {os.path.basename(path)}: {before} corners to {after}, {os.path.getsize(path) / 1e6:.2f} MB")


# ------------------------------------------------------------------ all of it
def build():
    waiting, corners, tally = set(), lambda: sum(len(me.vertices) for me in bpy.data.meshes), {}
    def counted(name, make, *more):
        before = corners()
        make(*more)
        name += " " + getattr(more[0], "chosen", "") if more and name == "Edge block" else ""
        tally[name] = tally.get(name, 0) + corners() - before
    for s in data["shapes"]:
        m = Maker(s["n"], s.get("g"), s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        size = (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U) if "halfX" in s else (0, 0, 0)
        if s["k"] == "sheet":
            x, y = s["p"][0][0] * U + 4.1, s["p"][0][1] * U + 3.15
            if s["n"] == "bench" and (s.get("g") in ("crib", "daybed") or y < .2 and x < .3):
                continue                                                # the mattress and the changing table have tops of their own
            if s["n"] == "ramp" and s.get("g") == "crib":
                wedge(s)
                continue
            if s["n"] == "ramp" and 3.2 < x < 3.8 and 1.8 < y < 2.8:
                flat_sheet(s, "gloss", "#93c3dc")
                slide_body(s)
                continue
            if s["n"] == "ramp":
                counted("ramp", furniture.ramp, s)
                continue
        if s["n"] in ("Slide", "Wedge"):
            continue                                                    # steps, for cars to hit: slide_body is what is seen
        make = MODELS.get(s["n"])
        if not make:
            waiting.add(s["n"])
        counted(s["n"], make or plain, m, s, *size)
    for make in (low_walls, blanket, mobile_arm, changing_mat, furniture.rugs, furniture.on_walls, furniture.railway, ledges.everything, road_marks):
        counted(make.__name__, make)
    if "--tally" in ARGS:                                               # where the download goes, before any light is baked
        for name, n in sorted(tally.items(), key=lambda t: -t[1]):
            print(f"TALLY {n:7d} {name}")
        print("TALLY", corners(), "in all")
        sys.exit()
    print("Still plain:", ", ".join(sorted(waiting)))


def find_unseen(room):
    """The camera is always above, so what faces the floor is never seen: that is marked, to be left out once the light is baked. Nor is what stands behind or inside something else, from anywhere the camera can be: the middle of a pebble pushed into another, the
    wall behind a chest. What stands in the way must be always there, or fade with it. A big face is kept: some of it may show."""
    from mathutils.bvhtree import BVHTree
    ways = []
    for middle in room_kit.kit.seen_from():
        middle = Vector(middle)
        side = middle.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(middle)
        ways += [middle] + [(middle + (side * math.cos(a) + up * math.sin(a)) * math.tan(math.radians(lean))).normalized() for lean in (13, 28) for a in (k * math.pi / 4 for k in range(8))]
    def tree(objects):
        verts, faces = [], []
        for o in objects:
            first = len(verts)
            verts += [o.matrix_world @ v.co for v in o.data.vertices]
            faces += [[first + i for i in p.vertices] for p in o.data.polygons if "glint" not in o.data.materials[p.material_index].name and "spilt" not in o.data.materials[p.material_index].name]
        return BVHTree.FromPolygons(verts, faces)
    always = [o for o in room if o.name == "room."]
    stays, gone, all_of, backs, pick = tree(always), 0, 0, 0, random.Random(3)
    for o in room:
        trees = [stays] + ([] if o in always else [tree([o])])
        bm = bmesh.new()
        bm.from_mesh(o.data)
        mark, hidden = bm.faces.layers.int.new("unseen"), []
        for f in bm.faces:
            if f.normal.z < -.6 or max(w.dot(f.normal) for w in ways[::17]) < room_kit.kit.UNSEEN:
                f[mark] = 1
                continue
            if f.calc_area() > .0025:                                   # a big one goes only if none of it shows: the back of a wall
                spots = [sum((v.co * w for v, w in zip(f.verts, share)), Vector()) / sum(share) for share in ([pick.random() ** 3 for _ in f.verts] for _ in range(60))]
                if abs(f.normal.z) < .3 and f.calc_area() > .3 and not any(all(t.ray_cast(q + f.normal * .0004, w, 9)[0] is None for t in trees) for q in spots for w in ways if w.dot(f.normal) > 0):
                    f[mark] = 1
                    backs += 1
                continue
            n, c = f.normal, f.calc_center_median()
            spots = [c, *(v.co.lerp(c, t) for v in f.verts for t in (.01, .10, .45)), *(e.verts[0].co.lerp(e.verts[1].co, .5).lerp(c, t) for e in f.edges for t in (.01, .3))]
            facing = [w for w in ways if w.dot(n) > 0]
            if not any(all(t.ray_cast(q, w, 4)[0] is None for t in trees) for q in (p + n * .0004 for p in spots) for w in facing):
                hidden.append(f)
        all_of += len(bm.faces)
        gone += len(hidden)
        for f in hidden:
            f[mark] = 1
        bm.to_mesh(o.data)
        bm.free()
    print(f"Hidden behind something from everywhere, left out: {gone} of {all_of}, and {backs} big ones")


def leave_out(room):
    for o in room:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        mark = bm.faces.layers.int["unseen"]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[mark]], context="FACES")
        bm.to_mesh(o.data)
        bm.free()



def card(at, across, up, turn, height, tilt, path, samples=96):
    """The picture of this room in the track menu (src/menus.css), as seen from close above the toys by the start line.
    `at` is what shows `across` and `up` from the middle, in metres. The menu shows the upper third, with its words on the left."""
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (.62, .66, .80, 1), .32
    lamp = bpy.data.lights.new("Sun", "SUN")
    lamp.energy, lamp.color, lamp.angle = 5.2, SUN_COLOUR, math.radians(2)
    sun = bpy.data.objects.new("Sun", lamp)
    way = Matrix.Rotation(turn, 4, "Z")
    sun.rotation_mode = "QUATERNION"
    sun.rotation_quaternion = Vector((-.76, -.09, -.72)).to_track_quat("-Z", "Y")
    lens = bpy.data.cameras.new("Card")
    lens.lens, lens.sensor_fit, lens.sensor_height, lens.clip_start = 50, "VERTICAL", 36, .01
    eye = bpy.data.objects.new("Card", lens)
    aim = Vector((*at, .02)) - way @ Vector((across, up, 0))
    eye.location = aim + way @ Vector((0, -math.sin(tilt), math.cos(tilt))) * height
    eye.rotation_euler = (way @ Matrix.Rotation(tilt, 4, "X")).to_euler()
    for o in (sun, eye):
        scene.collection.objects.link(o)
    scene.camera = eye
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath = "CYCLES", 470, 836, 100, path
    r.image_settings.file_format, r.image_settings.quality = "WEBP", 88
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.view_settings.view_transform, scene.view_settings.look = "AgX", "AgX - Medium High Contrast"
    bpy.ops.render.render(write_still=True)


if "--card" in ARGS:                                                    # only the menu's picture; nothing else is written
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    card((-1635 * U, -1237 * U), .1, .25, 1.1, 1.3, .3, os.path.join(OUT, "..", "brand", "room-nursery.webp"))
    sys.exit()

bpy.ops.wm.read_factory_settings(use_empty=True)
baby.save(os.path.join(OUT, "nursery-baby.bin"))
bpy.ops.wm.read_factory_settings(use_empty=True)
export_things(moving.everything())
build()
if "--save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "nursery.blend"), compress=True)
kit = room_kit.kit
room, lying = room_kit.join()
for o in lying:
    o.hide_render = True
find_unseen(room)
cleaning.pack(room, room_kit)
room_kit.LAMPS[:] = furniture.lamps()
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = kit.load_light(os.path.join(OUT, "nursery-lightmap.webp"))[::-1]
    room_kit.SIZE = light.shape[0]
else:
    for size in {room_kit.SIZE, room_kit.SHADE_SIZE}:
        cleaning.survey(room, size)
    x, up, y = data["track"]["toSun"]
    kit.denoise_image = cleaning.cleaner(room_kit.SIZE, room_kit.SHADE_SIZE, (x, -y, up), room_kit.at_the_wall(), room)
    light, shadows = room_kit.bake(room)
    room_kit.save_shade(shadows)
    light = np.sqrt(np.square(light) + .11 ** 2 * np.array([1.06, 1, .93]))  # the darkest places a little lighter, for a phone out of doors, and the rest as it is
    kit.save_light(os.path.join(WORK, "office-lightmap.webp"), light)
room_kit.lay_down(room, lying)
if "--quick" not in ARGS or not os.path.exists(os.path.join(OUT, "nursery-env.webp")):
    room_kit.render_env()
room_kit.data["laptop"] = None                            # layout_mark counts the office's laptop in: there is none here
along = {"layout": room_kit.layout_mark(), "every": 4, "light": room_kit.light_along(room, light)}
json.dump(along, open(os.path.join(OUT, "nursery-light.json"), "w"), separators=(",", ":"))
shrink_pictures()
leave_out(room)
room_kit.export(room)
weld(os.path.join(WORK, "office-room.glb"))
for name in os.listdir(WORK):
    shutil.move(os.path.join(WORK, name), os.path.join(OUT, name.replace("office-", "nursery-")))
print("Total:", round(sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT)) / 1e6, 2), "MB")
