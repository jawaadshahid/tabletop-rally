"""Build, light and export what the Garden looks like, from its layout. Run headless after build-garden.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/garden/build_garden_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --save       also write garden.blend beside this script, to look round in Blender

It works as art/games/build_games_art.py does: the office's light, packing and export, and models made with its making.py; the plants
are in plants.py. Only AREA is finished so far, the flower bed and the lawn beside it: src/garden/garden-render.ts draws plain shapes
everywhere else. It writes, into src/assets/garden: garden-room.glb (everything solid), garden-plants.glb, garden-grass.json (where
tufts of grass stand, and how much sun each gets; the game grows the blades. And where blooms are, for their shadows on cars), garden-lightmap.webp, garden-shade.webp and garden-env.webp."""
import hashlib
import json
import math
import os
import random
import shutil
import sys
import tempfile
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import build_office_art as office                                       # noqa: E402
import making                                                           # noqa: E402
from making import FINISHES, Maker, U, ring, toned                      # noqa: E402
sys.path.insert(0, HERE)                                                # the office and the garage have a make_textures.py too
import plants                                                           # noqa: E402
import make_textures as ground                                          # noqa: E402

ARGS, QUICK = office.ARGS, office.QUICK
OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "garden"), tempfile.mkdtemp()
data = json.load(open(os.path.join(OUT, "garden-track.json")))
track, shapes, edges, points = data["track"], data["shapes"], data["edges"], data["track"]["points"]
WIDE, DEEP, BED = 8.75, 6.77, .06
# What is finished, in metres on the plan as build-garden.mjs has them: x0, y0, x1, y1. These still wait for their own part of the garden.
AREA, LATER = (1.2, 4.045, 3.95, 6.77), ("Goal net", "Goal post", "Crossbar", "Little goal", "Log pile", "Fence front", "Fence left")
BED_AT = (1.5, 4.12, 3.35, 5.66)

office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.SIZE, office.SAMPLES, office.SHADE_SIZE, office.SHADE_SAMPLES = (1024, 12, 1024, 10) if QUICK else (1024, 128, 2048, 48)
# Late on a summer afternoon: these must match garden-render.ts.
office.SUN, office.SUN_COLOUR, office.SUN_WIDE = 2.5, (1, .86, .68), math.radians(1.6)
office.SKY, office.SKY_COLOUR = .62, (.74, .87, 1)
office.at_the_wall = lambda: 1e6                                        # no wall lets the sun through here


class NoWindow:
    """The office's bake lights a big window, which a garden has not: put it out whenever the bake sets its lamps."""
    def __setattr__(self, *_):
        bpy.data.objects["Window"].hide_render = True


office.LAMPS.append(NoWindow())
FINISHES.update({
    "mown": dict(tex="mown", tile=ground.TILE["mown"], uv="", rough=.9, shiny=.12),
    "lawn": dict(tex="lawn", tile=ground.TILE["lawn"], uv="", rough=.9, shiny=.12),
    "soil": dict(tex="soil", tile=ground.TILE["soil"], uv="", rough=.95, shiny=.10),
    "path": dict(tex="path", tile=ground.TILE["path"], uv="", rough=.95, shiny=.10),
    "bark": dict(tex="bark", tile=ground.TILE["bark"], uv="grain", long=1, boards=1, rough=.9, shiny=.15),
    "stone": dict(tex="plaster", tile=.30, uv="vary", relief=.9),
    "clay": dict(tex="plaster", tile=.35, uv="vary", relief=.5),
    "wood": dict(rough=.8, shiny=.2),
    "chalk": dict(rough=.95, shiny=.1, clear=.80),
    "leafy": dict(rough=1, shiny=0),
})
theirs = making.picture


def picture(name, plain=False):
    path = os.path.join(HERE, "textures", name + ".png")
    return bpy.data.images.load(path, check_existing=True) if os.path.exists(path) else None if name.split("-")[0] in ground.TILE else theirs(name, plain)


making.picture = picture
X, Y = lambda x: x - WIDE / 2, lambda y: DEEP / 2 - y                  # from the plan to Blender, whose y runs away from the player
plan = lambda x, y: (x * U + WIDE / 2, y * U + DEEP / 2)               # and from the layout file to the plan
inside = lambda x, y: AREA[0] < x < AREA[2] and AREA[1] < y < AREA[3]
MODELS = {}


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep


def speckled(obj, low=.86, high=1.08, size=9.0):
    """Lighter and darker patches, so that no two stones or pieces of lawn look the same."""
    noise = np.random.default_rng(3)
    waves = [(noise.uniform(-1, 1, 3) * size * k, noise.uniform(0, 6.28)) for k in (.35, .6, 1, 1.7) for _ in range(2)]
    here, tint = np.array([obj.matrix_world @ v.co for v in obj.data.vertices]), obj.data.color_attributes["Tint"].data
    wave = sum(np.sin(here @ w + p) for w, p in waves) / 8 ** .5
    tone = np.clip((low + high) / 2 + wave * (high - low) / 2, low, high)
    for loop in obj.data.loops:
        c = tint[loop.index].color
        tint[loop.index].color = (*(min(1, v * tone[loop.vertex_index]) for v in c[:3]), 1)
    return obj


# ------------------------------------------------------------------ what lines the road
BARKS, STONES = ("#f2e6d8", "#e4d6c4", "#ffffff"), ("#fffaf0", "#e6e3dc", "#fff0d8", "#dfe6e6", "#f6e2c6")


def sawn(m, r, at, turn, sides=16):
    """The end of a log: pale wood with its rings, darker under the bark."""
    standing, way = abs(turn[1]) < .1, office.Matrix.Rotation(turn[2], 4, "Z") @ office.Matrix.Rotation(turn[1], 4, "Y") @ Vector((0, 0, 1))
    rings = ((1, "#a97f52"), (.88, "#d9b682"), (.62, "#c69a63"), (.56, "#dcbb88"), (.32, "#c2945c"), (.27, "#d7b27c"))
    age, grey = m.random.uniform(.70, .98), m.random.uniform(0, .45)          # weathered, each in its own way
    for k, (part, colour) in enumerate(rings if standing else (rings[0], rings[1], rings[4])):
        o = m.turned("wood", toned(colour, age, grey), [(0, 0), (r * part, 0)], Vector(at) + k * .0003 * way, turn, sides)
        if standing and k:
            o["lies"] = True


def log(m, long, r, at=(0, 0, 0), turn=0.0, sides=14):
    """A piece of a branch, lying down, a little crooked and thicker at one end."""
    rng, n = m.random, max(3, round(long / .05))
    with m.moved(at, turn):
        bend = rng.uniform(-.0035, .0035)
        line = [(-long / 2 + long * k / n, bend * math.sin(math.pi * k / n), r + .0004) for k in range(n + 1)]
        m.hose("bark", rng.choice(BARKS), line, [r * rng.uniform(.94, 1.0) for _ in line], sides)
        for e in (-1, 1):
            sawn(m, r * .93, (e * (long / 2 + .0004), 0, r + .0004), (0, e * math.pi / 2, 0), sides)


def stone(m, w, d, h, at=(0, 0, 0), turn=0.0):
    rng = m.random
    o = m.pebble("stone", toned(rng.choice(STONES), rng.uniform(.58, .80)), (w, d, h), at, rng.uniform(.30, .55), (0, 0, turn), cuts=5)
    lumps = [(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, .6))).normalized(), rng.uniform(.62, .92)) for _ in range(5)]
    for v in o.data.vertices:                                # a few flat sides, as if knocked off
        p = Vector((v.co.x / w * 2, v.co.y / d * 2, v.co.z / h))
        for way, far in lumps:
            over = p.dot(way) - far
            if over > 0:
                p -= way * over * .7
        v.co = Vector((p.x * w / 2, p.y * d / 2, max(0, p.z) * h))
    return speckled(o, .74, 1.12, 42)


@model("Edge block")
def edge_block(m, s, w, d, h):
    """A row of what a garden has lying about: logs, stones, old bricks and flowerpots."""
    rng, colour = m.random, s["c"]
    if w > .09 and colour in ("#a9a69b", "#9a9a94"):
        cut = rng.uniform(.42, .58) * w
        for x, wide in ((-w / 2 + cut / 2, cut), (cut / 2, w - cut)):
            stone(m, wide * 1.03, d, h * rng.uniform(.78, 1), (x, 0, 0), rng.uniform(-.05, .05))
    elif w > .09 and colour == "#b06a4a":
        n = 2 if w > .14 else 1
        for k in range(n):                                   # old bricks, end to end, their corners worn
            o = m.box("clay", rng.choice(("#c4694a", "#b85a3e", "#cf7a56")), (w / n - .006, d * .94, h * .86), ((k + .5) * w / n - w / 2, 0, 0), .0045, (0, 0, rng.uniform(-.03, .03)), 2)
            speckled(o, .80, 1.08, 60)
    elif w > .09:
        log(m, w - .004, min(d, h) / 2 * .98, turn=rng.uniform(-.02, .02))
    elif colour == "#b06a4a":
        r = min(w, d) / 2                                    # a little flowerpot, upside down
        m.turned("clay", "#cf7750", [(r * .98, 0), (r * .98, h * .26), (r * .86, h * .28), (r * .66, h * .96), (r * .60, h), (r * .20, h), (r * .18, h * .97), (0, h * .97)], sides=20)
    elif colour in ("#a9a69b", "#9a9a94"):
        stone(m, w, d, h, turn=rng.uniform(0, 3))
    else:                                                    # a slice of a branch, stood on its end
        r = min(w, d) / 2 * .97
        m.turned("bark", rng.choice(BARKS), [(r, 0), (r, h - .002), (r * .95, h)], sides=14)
        sawn(m, r * .95, (0, 0, h), (0, 0, 0), 14)


@model("Bed log", "Bed kerb")
def log_roll(m, s, w, d, h):
    """Short round stakes side by side, as sold by the roll to edge a border."""
    long, thick, turn = (w, d, 0) if w > d else (d, w, math.pi / 2)
    if s["n"] == "Bed kerb":                                 # these pieces overlap along the road: one stake each
        long, thick, turn = .040, d, 0
    n = max(1, round(long / (thick * .98)))
    with m.moved(turn=turn):
        for k in range(n):
            r, high = min(thick, long / n) / 2 * 1.0, h * m.random.uniform(.90, 1.0)
            x = (k + .5) * long / n - long / 2
            m.turned("bark", m.random.choice(("#d8b48c", "#caa57e", "#e6c49a")), [(r, 0), (r, high - .003), (r * .90, high)], (x, 0, 0), sides=12)
            sawn(m, r * .90, (x, 0, high), (0, 0, 0), 12)


@model("Bed stone")
def bed_stone(m, s, w, d, h):
    stone(m, w * 1.02, d * 1.02, h, turn=m.random.uniform(0, 3))


WORDS = iter(("DAISIES", "MARIGOLD", "ZINNIA"))


@model("Plant label")
def plant_label(m, s, w, d, h):
    """A wooden label, written on by hand, on a stick in the soil. It leans back so that it can be read from above."""
    with m.moved(roll=-.45):
        m.box("wood", "#e9dcc0", (.012, .004, h * .7), (0, .002, -.01), .001)
        m.box("wood", "#f4ead2", (w * 1.25, .004, h * .42), (0, 0, h * .52), .0015, corner=0)
        m.text("wood", "#3a4a63", next(WORDS), .0125, (0, -.0024, h * .74), making.FRONT, wide=w * 1.1)


@model("Flower bed", "Flower stem", "Flower row")
def grown(*_):
    """Laid by floors(), or grown by planting()."""


# ------------------------------------------------------------------ the ground
def road_part():
    """The points of the road near the finished area: number, x, y away from the player, up, half its width, and the way to its right."""
    n, out = len(points), []
    for i, (x, y, z) in enumerate(points):
        px, py = plan(x, y)
        if not (AREA[0] - .3 < px < AREA[2] + .3 and AREA[1] - .3 < py < AREA[3]) or z > 60:
            continue
        a, b = points[i - 1], points[(i + 1) % n]
        way = Vector((b[0] - a[0], -(b[1] - a[1]))).normalized()
        out.append((i, x * U, -y * U, z * U, edges[i] * U, way.y, -way.x))
    return out


ROAD = road_part()
on_bed = lambda x, y, more=0: BED_AT[0] - more < x < BED_AT[2] + more and BED_AT[1] - more < y < BED_AT[3] + more
PATH = [p for p in ROAD if on_bed(*plan(p[1] / U, -p[2] / U), .27) and plan(0, -p[2] / U)[1] < 5.72]
LAWN = [p for p in ROAD if p not in PATH or not on_bed(*plan(p[1] / U, -p[2] / U), .20)]
near_path = lambda x, y: min(math.hypot(x - p[1], y - p[2]) - p[4] for p in PATH)


def strip(m, material, colour, run, side, up, jagged=0.0, lies=False, parts=1, worn=1.0):
    """The road over these points. side(p): how far it reaches from the middle. worn: how much of its
    colour is left at its edges."""
    bm, rows = bmesh.new(), []
    for i, x, y, z, wide, rx, ry in run:
        reach = [side((i, x, y, z, wide)) + (m.random.uniform(-jagged, jagged) if jagged else 0) for _ in (0, 1)]
        rows.append([bm.verts.new((x + rx * o, y + ry * o, z + up)) for o in (-reach[0] + (reach[0] + reach[1]) * k / parts for k in range(parts + 1))])
    for a, b in zip(rows, rows[1:]):
        for k in range(parts):
            f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
    o = m.add(bm, material, colour, as_drawn=True)
    if worn < 1:                                             # corner k of each row lies k / parts of the way over
        tint = o.data.color_attributes["Tint"].data
        for loop in o.data.loops:
            edge = min(loop.vertex_index % (parts + 1), parts - loop.vertex_index % (parts + 1))
            keep = (worn, (1 + worn) / 2 + .04, 1)[min(2, edge)]
            tint[loop.index].color = (*(v * keep ** (1 + .5 * k) for k, v in enumerate(tint[loop.index].color[:3])), 1)
    if lies:
        o["lies"] = True
    return o


def floors():
    m = Maker("Lawn", None)
    step = .05

    def grid(x0, y0, x1, y1, rise, material, colour):
        nx, ny = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / step))
        bm = bmesh.new()
        rows = [[bm.verts.new((X(x0 + (x1 - x0) * i / nx), Y(y0 + (y1 - y0) * j / ny), rise(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny))) for i in range(nx + 1)] for j in range(ny + 1)]
        for a, b in zip(rows, rows[1:]):
            for i in range(nx):
                bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
        return m.add(bm, material, colour, as_drawn=True)
    x0, y0, x1, y1 = BED_AT
    for q in ((AREA[0], AREA[1], AREA[2], y0), (AREA[0], y0, x0, y1), (x1, y0, AREA[2], y1), (AREA[0], y1, AREA[2], AREA[3])):
        speckled(grid(*q, lambda *_: 0, "lawn", "#d9d9d0"), .60, .86, 5)
    # The road over the lawn: mown in stripes, narrower along the straight, where longer grass grows in from both sides.
    lies = lambda p: p[4] - (24 * U if p[2] < Y(5.9) and p[1] > X(1.75) else 0)
    runs, last = [], None
    for p in LAWN:
        if last is None or p[0] != last + 1 or p[0] // 8 != last // 8:
            if runs and last is not None and p[0] == last + 1:
                runs[-1].append(p)
            runs.append([])
        runs[-1].append(p)
        last = p[0]
    for run in runs:
        run = [p for p in run if AREA[0] - .03 < p[1] + WIDE / 2 < AREA[2] + .03]
        if len(run) > 1:
            o = strip(m, "mown", "#ffffff" if run[0][0] // 8 % 2 else "#d6dfc9", run, lies, .0007, lies=True, parts=4)
            speckled(o, .90, 1.0, 7)
    # Soil heaped a little between the plants, and lower where the path is trodden into it.
    step = .025
    bumps = np.random.default_rng(8)
    waves = [(bumps.uniform(-1, 1, 2) * k, bumps.uniform(0, 6.28)) for k in (14, 22, 35, 60) for _ in range(3)]

    def heap(x, y):
        px, py = X(x), Y(y)
        away = near_path(px, py)
        rough = sum(math.sin(px * w[0] + py * w[1] + p) for w, p in waves) / 12 ** .5
        return BED - .004 + min(1, max(0, away / .05)) * (.006 + .0045 * rough)
    speckled(grid(x0 - .01, y0 - .01, x1 + .01, y1 + .01, heap, "soil", "#f0e6dc"), .78, 1.0, 9)
    run, fine = PATH, []
    for a, b in zip(run, run[1:]):
        if b[0] == a[0] + 1:
            for k in range(2):
                t = k / 2
                fine.append((a[0], *(u + (v - u) * t for u, v in zip(a[1:], b[1:]))))
    fine.append(run[-1])
    speckled(strip(m, "path", "#d6dce4", fine, lambda p: p[4] - .004, .0006, .0055, parts=12, worn=.52), .84, 1.0, 8)
    # Pebbles and clods along its edges.
    rng = random.Random(4)
    for p in fine:
        for side in (-1, 1):
            for _ in range(rng.choice((1, 3, 5, 9))):
                off = side * (p[4] + rng.gauss(.002, .011))
                x, y, size = p[1] + p[5] * off + rng.uniform(-.01, .01), p[2] + p[6] * off, rng.uniform(.003, .010) * rng.uniform(.6, 1.2)
                if on_bed(*(x + WIDE / 2, DEEP / 2 - y), -.03) and near_path(x, y) > -.024:
                    m.pebble("stone" if rng.random() < .4 else "wood", rng.choice(("#cfc4b0", "#b3a48c", "#8d7a66")) if rng.random() < .4 else rng.choice(("#5a3f2c", "#6b4a33", "#4b3324")), (size, size * .8, size * .6), (x, y, BED - .0005), cuts=0 if size < .007 else 1)["lies"] = True


def road_marks():
    """An arrow every so often, chalked on the grass and the path."""
    m, n = Maker("Chalk mark", None), len(points)
    at = {p[0]: p for p in ROAD}
    for i in range(13, n, 26):
        if not all(i + k in at for k in range(-2, 4)) or not inside(*plan(points[i][0], points[i][1])) or any(abs(points[i + k][2] - points[i][2]) > .5 for k in (-2, -1, 1, 2)):
            continue
        spot = lambda k, side: Vector((at[i + k][1] + at[i + k][5] * side, at[i + k][2] + at[i + k][6] * side, at[i + k][3] + .0011))
        tail, tip = spot(-1, 0), spot(2, 0)
        for a, b in ((tail, tip), (spot(0, -.046), tip), (spot(0, .046), tip)):
            way = (b - a).normalized()
            side = Vector((-way.y, way.x, 0))
            rows = [(a + (b - a) * k / 9, .0068 * m.random.uniform(.82, 1.12)) for k in range(10)]
            m.sheet("chalk", "#fbfaf2", [p + side * r for p, r in rows] + [p - side * r for p, r in reversed(rows)])["lies"] = True


# ------------------------------------------------------------------ what grows
def planting():
    random.seed(12)
    garden = plants.Plants([p[1:3] + (p[4],) for p in ROAD if inside(*plan(p[1] / U, -p[2] / U))])
    stems = [s for s in shapes if s["n"] == "Flower stem"]
    kinds = ("cosmos", "zinnia", "marigold", "daisy", "marigold", "cosmos", "zinnia", "daisy", "zinnia",
             "cosmos", "zinnia", "lavender", "daisy", "marigold", "marigold", "daisy", "zinnia", "daisy", "marigold", "lavender", "cosmos", "marigold", "zinnia", "daisy", "cosmos")
    look = {"cosmos": dict(high=.22, count=8, r=.034, spread=.085, colours=["#e0669c", "#f0a6c8", "#c93f82", "#f7e3ee"], leaf=(.055, .006), leaves=34, leafy="#5f9a4a"),
            "zinnia": dict(high=.17, count=6, r=.031, spread=.070, colours=["#d7263d", "#e8468a", "#f2643c"], leaf=(.058, .022), leaves=18),
            "marigold": dict(high=.125, count=8, r=.027, spread=.070, colours=["#f58a0c", "#ffb21f"], leaf=(.042, .011), leaves=30, leafy="#3f7d35"),
            "daisy": dict(high=.18, count=9, r=.028, spread=.080, colours=None, leaf=(.055, .013), leaves=22)}
    assert len(stems) == len(kinds)
    for s, kind in zip(stems, kinds):
        if kind == "lavender":
            garden.lavender(s["x"] * U, -s["y"] * U, BED, .15, 22, .040)
            continue
        garden.flower(kind, s["x"] * U, -s["y"] * U, BED, over=0, **look[kind])
    back, front = [s for s in shapes if s["n"] == "Flower row"]
    for s, spacing in ((back, .062), (front, .060)):
        x0, long, y, n = (s["x"] - s["halfX"]) * U, 2 * s["halfX"] * U, -s["y"] * U, round(2 * s["halfX"] * U / spacing)
        for k in range(n):
            x, off = x0 + (k + .5) * long / n, random.uniform(-.010, .010)
            if s is back:
                if k % 6 == 4:
                    garden.flower("daisy" if k % 12 == 4 else "cosmos", x, y + off, BED, 0, **{**look["daisy" if k % 12 == 4 else "cosmos"], "count": 5, "spread": .055, "high": .20})
                else:
                    garden.lavender(x, y + off, BED, random.uniform(.135, .165))
            elif k % 7 == 3:
                garden.flower("marigold", x, y, BED, 0, .075, 4, .021, .034, ["#ffb21f", "#f58a0c"], leaves=14, leaf=(.032, .009), leafy="#3f7d35")
            else:
                garden.low(x, y + off * .5, BED, 0, colour="#fbf7fb" if k // 4 % 2 else "#b9a2e6")
    for _ in range(420):
        x, y = random.uniform(X(BED_AT[0] + .06), X(BED_AT[2] - .06)), random.uniform(Y(BED_AT[3] - .1), Y(BED_AT[1] + .12))
        if near_path(x, y) > .035 and random.random() < .22:
            garden.cover(x, y, BED - .002)
    # Petals that have dropped, never on the path; and daisies in the lawn, off the road.
    for _ in range(46):
        s = random.choice(stems)
        x, y = s["x"] * U + random.gauss(0, .075), -s["y"] * U + random.gauss(0, .075)
        if near_path(x, y) > .015 and on_bed(x + WIDE / 2, DEEP / 2 - y, -.05):
            garden.petal(x, y, BED + .012, random.choice(("#e0669c", "#f58a0c", "#f7e3ee", "#d7263d")))
    walls = [s for s in shapes if s["k"] != "sheet" and inside(*plan(s["x"], s["y"]))]
    for _ in range(150):
        x, y = random.uniform(AREA[0], AREA[2]), random.uniform(AREA[1], AREA[3])
        if not on_bed(x, y, .09) and garden.clear(X(x), Y(y), .03, .03) and not any(abs(s["x"] * U - X(x)) < s["halfX"] * U + .03 and abs(-s["y"] * U - Y(y)) < s["halfY"] * U + .03 for s in walls):
            garden.lawn_daisy(X(x), Y(y))
    done = garden.patches()
    print("Plants:", [len(part.verts) for part in done], "corners,", sum(len(part.faces) for part in done), "faces")
    return [part.mesh(f"Plants {k}") for k, part in enumerate(done)], garden.blooms


def leaf_light(grown):
    """How plants look in the light, worked out at each corner; a third of it shines through from behind."""
    mat = bpy.data.materials.new("leafy")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf, out = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"), next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    tint, front, back, mix = (nodes.new(k) for k in ("ShaderNodeVertexColor", "ShaderNodeBsdfDiffuse", "ShaderNodeBsdfTranslucent", "ShaderNodeMixShader"))
    tint.layer_name, mix.inputs[0].default_value = "Tint", .33
    links.new(tint.outputs[0], front.inputs[0])
    links.new(tint.outputs[0], back.inputs[0])
    links.new(front.outputs[0], mix.inputs[1])
    links.new(back.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    for o in grown:
        o.data.materials.append(mat)

    def light():
        scene = bpy.context.scene
        bpy.data.objects["Window"].hide_render = True
        scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.transmission_bounces = 24 if QUICK else 96, 5, 4, 4
        scene.render.bake.target = "VERTEX_COLORS"
        settings = scene.render.bake
        settings.use_pass_direct = settings.use_pass_indirect = settings.use_pass_color = settings.use_pass_diffuse = settings.use_pass_transmission = True
        settings.use_pass_glossy = settings.use_pass_emit = False
        for o in grown:
            o.data.color_attributes.active_color = o.data.color_attributes["Light"]
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type="COMBINED")
            held = np.empty(len(o.data.vertices) * 4, np.float32)
            o.data.color_attributes["Light"].data.foreach_get("color", held)
            held = held.reshape(-1, 4)
            held[:, :3] = np.clip(held[:, :3] / 2, 0, 1)     # the game doubles it again: a white petal in the sun is brighter than 1
            held[:, 3] = 1
            o.data.color_attributes["Light"].data.foreach_set("color", held.ravel())
            print("Light on", o.name, (2 * held[:, :3].mean(axis=0)).round(3))
        tint.layer_name = "Light"
        for o in grown:
            o.data.color_attributes.remove(o.data.color_attributes["Tint"])
        for link in list(out.inputs["Surface"].links):
            links.remove(link)
        links.new(tint.outputs[0], bsdf.inputs["Base Color"])
        links.new(bsdf.outputs[0], out.inputs["Surface"])
    return light


def no_directions(doc, views):
    """Plants are lit already: which way their corners face need not be sent. Nothing is left out for facing away, since petals and
    leaves are seen from both sides."""
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        prim["attributes"].pop("NORMAL", None)
    views[:] = office.only_used(doc, views)


def grass():
    """Where tufts stand: thick along the road and round whatever stands in the lawn, thin elsewhere. x, y on the plan and how tall, in
    the layout's units, and how much sun reaches each, 0 to 1."""
    rng, out = random.Random(21), []
    scene, sun = bpy.context.scene, Vector((track["toSun"][0], -track["toSun"][2], track["toSun"][1])).normalized()
    deps = bpy.context.evaluated_depsgraph_get()
    walls = [s for s in shapes if s["k"] != "sheet" and s["n"] not in LATER and inside(*plan(s["x"], s["y"])) and s["z0"] < 5]
    road = np.array([(p[1], p[2], p[4] - (24 * U if p[2] < Y(5.9) and p[1] > X(1.75) else 0)) for p in ROAD])

    def beside(s, x, y):
        cos, sin = math.cos(s.get("heading", 0)), math.sin(s.get("heading", 0))
        dx, dy = x / U - s["x"], -y / U - s["y"]
        return math.hypot(max(0, abs(dx * cos + dy * sin) - s["halfX"]), max(0, abs(dy * cos - dx * sin) - s["halfY"])) * U
    for _ in range(26000):
        x, y = X(rng.uniform(AREA[0], AREA[2])), Y(rng.uniform(AREA[1], AREA[3]))
        if on_bed(x + WIDE / 2, DEEP / 2 - y, .062):
            continue
        off = (np.hypot(road[:, 0] - x, road[:, 1] - y) - road[:, 2]).min()
        by = min(beside(s, x, y) for s in walls)
        if off < .002 or by < .002:
            continue
        thick = 1 if off < .035 else .75 if by < .03 else .16
        if rng.random() > thick:
            continue
        tall = rng.uniform(.011, .018) if off < .05 else rng.uniform(.020, .040) if by < .03 else rng.uniform(.018, .032)
        lit = sum(not scene.ray_cast(deps, Vector((x + rng.uniform(-.008, .008), y + rng.uniform(-.008, .008), tall * .8)), sun)[0] for _ in range(4)) / 4
        out.append([round(x / U, 1), round(-y / U, 1), round(tall / U, 1), lit])
    print("Tufts of grass:", len(out))
    return out


def sky():
    """The sky and the garden all round, painted: only car roofs and wet things show it."""
    h, w = 256, 512
    up = (.5 - (np.arange(h) + .5) / h)[:, None] * math.pi
    round_ = ((np.arange(w) + .5) / w - .5)[None, :] * 2 * math.pi
    way = np.stack([np.cos(up) * np.cos(round_), np.sin(up) * np.ones_like(round_), np.cos(up) * np.sin(round_)], -1)
    high = way[..., 1:2]
    blue = np.array((.20, .42, .95)) * (1 - np.clip(high, 0, 1)) ** .3 + np.array((.75, .78, .80)) * np.clip(1 - high * 2.2, 0, 1) ** 2
    rng = np.random.default_rng(5)
    puffs = sum(np.sin(way @ (rng.uniform(-1, 1, 3) * k) + rng.uniform(0, 6.28)) / k ** .5 for k in (3, 5, 8, 13, 21, 34))[..., None]
    blue = blue + np.clip(puffs - .55, 0, 1) * np.clip(high * 3, 0, 1) * np.array((1.3, 1.25, 1.2))
    hedge = .10 + .05 * np.sin(round_ * 9)[..., None] + .03 * np.sin(round_ * 23 + 1)[..., None]
    green = np.array((.07, .13, .04)) * (1 + .4 * puffs)
    out = np.where(high > hedge, blue, np.where(high > -.02, green, np.array((.16, .26, .08))))
    to = np.array(track["toSun"]) / np.linalg.norm(track["toSun"])
    near = (way @ to)[..., None]
    out = out + np.exp((near - 1) * 900) * 40 * np.array((1, .86, .66)) + np.exp((near - 1) * 12) * .5 * np.array((1, .85, .6))
    office.kit.save_rgbm(os.path.join(DRAFT, "env.webp"), np.clip(out, .01, 60).astype(np.float32))


def layout_mark():
    """Which layout the art was built from: test/garden.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
lost = set()
for s in shapes:
    if s["k"] == "sheet" or s["n"] in LATER or not inside(*plan(s["x"], s["y"])):
        continue
    make = MODELS.get(s["n"])
    if not make:
        lost.add(s["n"])
    (make or office.plain)(Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s.get("heading", 0)), s, 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U)
print("Still plain:", ", ".join(sorted(lost)) or "nothing")
floors()
road_marks()
room, lying = office.join()
for o in lying:
    o.hide_render = True
office.pack_light(room)
grown_up, blooms = planting()
light_plants = leaf_light(grown_up)
if "--save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "garden.blend"), compress=True)
light, shadows = office.bake(room)
office.save_shade(shadows)
office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), np.maximum(light, .05))
bpy.context.view_layer.update()
tufts = grass()
light_plants()
office.lay_down(room, lying)
office.export(room)
shutil.move(os.path.join(DRAFT, "office-room.glb"), os.path.join(DRAFT, "room.glb"))
office.kit.drop_unseen = no_directions
office.export(grown_up)
sky()
x0, y0, x1, y1 = AREA
with open(os.path.join(OUT, "garden-grass.json"), "w") as f:
    json.dump({"layout": layout_mark(), "area": [round(v, 2) for v in (X(x0) / U, -Y(y0) / U, X(x1) / U, -Y(y1) / U)], "later": LATER, "tufts": tufts,
               "blooms": [[round(x / U), round(-y / U), round(z / U), round(r / U)] for x, y, z, r in blooms]}, f, separators=(",", ":"))
for old, new in (("room.glb", "room.glb"), ("office-room.glb", "plants.glb"), ("office-lightmap.webp", "lightmap.webp"), ("office-shade.webp", "shade.webp"), ("env.webp", "env.webp")):
    shutil.move(os.path.join(DRAFT, old), os.path.join(OUT, "garden-" + new))
    print(f"garden-{new}: {os.path.getsize(os.path.join(OUT, 'garden-' + new)) / 1e6:.2f} MB")
shutil.rmtree(DRAFT)
print(f"Done in {time.perf_counter() - office.began:.0f} s")
