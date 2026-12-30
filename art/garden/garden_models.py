"""Models for everything solid in the Garden, made with the office's making.py. `MODELS` has one for each kind of shape in the layout;
`scenery()` makes what the layout has no shape for. build_garden_art.py puts them together and lights them."""
import math
import random

import bmesh
import numpy as np
from mathutils import Matrix, Vector

from garden_plan import *                                               # noqa: F401,F403
from garden_plan import back, beside, hazards, off_road, on_landing, run, shortcut_near
import making
from making import FINISHES, Maker, ring, toned                         # noqa: F401

MODELS = {}
curved = lambda points, steps=4: making.curved([Vector(p) for p in points], steps)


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
BARKS, STONES = ("#f2e6d8", "#e4d6c4", "#ffffff"), ("#f6efe2", "#d9d6d0", "#efdcbf", "#cfd6d8", "#e2cdb0", "#b9b6b1", "#d8c3b4")


def sawn(m, r, at, turn, sides=12):
    """The end of a log: a picture of pale wood with its rings, darker under the bark."""
    bm, spin = bmesh.new(), m.random.uniform(0, 6.28)
    layer = bm.loops.layers.uv.new("UVMap")
    ways = [2 * math.pi * k / sides for k in range(sides)]
    face = bm.faces.new([bm.verts.new((r * math.cos(a), r * math.sin(a), 0)) for a in ways])
    for loop, a in zip(face.loops, ways):
        loop[layer].uv = (.5 + .485 * math.cos(a + spin), .5 + .485 * math.sin(a + spin))
    m.add(bm, "sawn", toned("#ffffff", m.random.uniform(.46, .90), m.random.uniform(.10, .75)), at, turn, smooth=False, own_uv=True, as_drawn=True)


def log(m, long, r, at=(0, 0, 0), turn=0.0, sides=11):
    """A piece of a branch, lying down, a little crooked and thicker at one end."""
    rng, n = m.random, max(3, round(long / .07))
    with m.moved(at, turn):
        bend = rng.uniform(-.0035, .0035)
        line = [(-long / 2 + long * k / n, bend * math.sin(math.pi * k / n), r + .0004) for k in range(n + 1)]
        m.hose("bark", rng.choice(BARKS), line, [r * rng.uniform(.93, 1.0) for _ in line], sides)
        if long > .13 and rng.random() < .55:                # the stub of a twig, sawn off
            x, a = rng.uniform(-.3, .3) * long, rng.uniform(.7, 2.4)
            out = Vector((rng.uniform(-.5, .5), math.cos(a), math.sin(a))).normalized()
            foot = Vector((x, 0, r)) + out * r * .55
            m.hose("bark", rng.choice(BARKS), [foot, foot + out * r * .75], [r * .36, r * .30], 8)
            way = out.to_track_quat("Z", "Y").to_euler()
            sawn(m, r * .29, foot + out * r * .752, tuple(way), 8)
        for e in (-1, 1):
            sawn(m, r * .93, (e * (long / 2 + .0004), 0, r + .0004), (0, e * math.pi / 2, 0))


def stone(m, w, d, h, at=(0, 0, 0), turn=0.0, cuts=3):
    rng = m.random
    o = m.pebble("rock", toned(rng.choice(STONES), rng.uniform(.56, .86)), (w, d, h), at, rng.uniform(.30, .55), (0, 0, turn), cuts=cuts)
    lumps = [(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, .6))).normalized(), rng.uniform(.62, .92)) for _ in range(5)]
    for v in o.data.vertices:                                # a few flat sides, as if knocked off
        p = Vector((v.co.x / w * 2, v.co.y / d * 2, v.co.z / h))
        for way, far in lumps:
            over = p.dot(way) - far
            if over > 0:
                p -= way * over * .7
        v.co = Vector((p.x * w / 2, p.y * d / 2, max(0, p.z) * h))
    # Damp and green low down, where the grass touches it.
    speckled(o, .76, 1.12, 42)
    tint = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        low = max(0, 1 - o.data.vertices[loop.vertex_index].co.z / h * 2.6)
        c = tint[loop.index].color
        tint[loop.index].color = (c[0] * (1 - .48 * low), c[1] * (1 - .34 * low), c[2] * (1 - .62 * low), 1)
    return o


def brick(m, size, at, turn):
    """An old brick: no edge quite straight, a corner or two knocked off, and the hollow in its top that held the mortar."""
    rng, (w, d, h) = m.random, size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=3, use_grid_fill=True)
    chips = [(Vector((sx * .5, sy * .5, .5)), rng.uniform(.08, .17)) for sx in (-1, 1) for sy in (-1, 1) if rng.random() < .35]
    for v in bm.verts:
        p = v.co.copy()
        for corner, big in chips:
            near = (Vector(((p.x - corner.x) * w / d, p.y - corner.y, (p.z - corner.z) * h / d))).length
            if near < big:
                p = p + (Vector((0, 0, .1)) - p) * (big - near) * .55
        edge = [abs(abs(c) - .5) < 1e-4 for c in v.co]
        if sum(edge) > 1:                                    # corners and edges are worn round
            p *= .992 if sum(edge) == 2 else .975
        v.co = Vector((p.x * w + rng.uniform(-.0006, .0006), p.y * d + rng.uniform(-.0006, .0006), (p.z + .5) * h + (rng.uniform(-.0004, .0004) if p.z > -.49 else 0)))
    o = m.add(bm, "brick", toned(rng.choice(("#c6d8d2", "#d2d6cc", "#b2c4c4", "#d8d0c4")), rng.uniform(.50, .82), 0), at, (0, 0, turn), smooth=False)
    return speckled(o, .82, 1.0, 60)


@model("Edge block")
def edge_block(m, s, w, d, h):
    """A row of what a garden has lying about: logs, stones, old bricks and flowerpots."""
    rng, colour = m.random, s["c"]
    if w > .09 and colour in ("#a9a69b", "#9a9a94"):
        cut = rng.uniform(.42, .58) * w
        for x, wide in ((-w / 2 + cut / 2, cut), (cut / 2, w - cut)):
            stone(m, wide * 1.03, d, h * rng.uniform(.78, 1), (x, 0, 0), rng.uniform(-.05, .05), 2)
    elif w > .09 and colour == "#b06a4a":
        n = 2 if w > .14 else 1
        for k in range(n):                                   # old bricks, end to end, their corners worn
            o = brick(m, (w / n - .005, d * .94, h * rng.uniform(.80, .90)), ((k + .5) * w / n - w / 2, 0, 0), rng.uniform(-.04, .04))
    elif w > .09:
        log(m, w - .004, min(d, h) / 2 * .98, turn=rng.uniform(-.02, .02))
    elif colour == "#b06a4a":
        r = min(w, d) / 2                                    # a little flowerpot, upside down
        colour = toned(rng.choice(("#c98260", "#bf7452", "#d39070")), rng.uniform(.84, 1), rng.uniform(0, .2))
        o = m.turned("clay", colour, [(r * .95, 0), (r, h * .03), (r, h * .25), (r * .97, h * .285), (r * .865, h * .29), (r * .85, h * .33), (r * .70, h * .93), (r * .67, h * .975), (r * .62, h), (r * .19, h), (r * .16, h * .985)], sides=17)
        tint = o.data.color_attributes["Tint"].data          # lime and algae: a pale bloom towards its foot, green by the ground
        for loop in o.data.loops:
            v = o.data.vertices[loop.vertex_index].co
            t, c = v.z / h, tint[loop.index].color
            bloom = max(0, math.sin(math.atan2(v.y, v.x) * 2 + r * 900) * .5 + .3) * (1 - abs(t - .45) * 1.6)
            green = max(0, 1 - t * 4.5)
            tint[loop.index].color = (c[0] * (1 - .45 * green), c[1] + (.62 - c[1]) * .35 * max(0, bloom) - c[1] * .10 * green, c[2] + (.54 - c[2]) * .35 * max(0, bloom) - c[2] * .4 * green, 1)
        m.turned("matte", "#1c120d", [(0, h * .984), (r * .17, h * .984)], sides=10)["lies"] = True
    elif colour in ("#a9a69b", "#9a9a94"):
        stone(m, w, d, h, turn=rng.uniform(0, 3), cuts=2)
    else:                                                    # a slice of a branch, stood on its end
        r = min(w, d) / 2 * .97
        m.turned("bark", rng.choice(BARKS), [(r, 0), (r, h - .002), (r * .95, h)], sides=12)
        sawn(m, r * .95, (0, 0, h), (0, 0, 0), 12)


@model("Bed log", "Bed kerb", "Log pile")
def log_roll(m, s, w, d, h):
    """Short round stakes side by side, as sold by the roll to edge a border."""
    long, thick, turn = (w, d, 0) if w > d else (d, w, math.pi / 2)
    if s["n"] != "Bed log":                                 # these pieces overlap along the road: one stake each
        long, thick, turn = .040, d, 0
    n = max(1, round(long / (thick * .98)))
    with m.moved(turn=turn):
        for k in range(n):
            r, high = min(thick, long / n) / 2 * 1.0, h * m.random.uniform(.90, 1.0)
            x = (k + .5) * long / n - long / 2
            m.turned("bark", m.random.choice(("#d8b48c", "#caa57e", "#e6c49a")), [(r, 0), (r, high - .003), (r * .90, high)], (x, 0, 0), sides=10)
            sawn(m, r * .90, (x, 0, high), (0, 0, 0), 10)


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


# ------------------------------------------------------------------ things that follow the road
TAN, OLD, NEW = ("#cfc0ae", "#bfb09c", "#ddd0bd", "#ada192"), ("#b9a78e", "#a8967e", "#c8b89f", "#978671"), ("#d3cabf", "#c2b9ae", "#e6dfd3", "#b5a898", "#cfbfa8")


def over_road(x, y, z, r):
    """Would something this big at this height stand between the camera and the road? See Plants.clear in plants.py."""
    slant = math.cos(math.radians(70)) / math.sin(math.radians(70)) * math.sqrt(.5)
    return any(math.hypot(p[1] - x + slant * (z - p[3]), p[2] - y - slant * (z - p[3])) - p[4] < r for p in ROAD if z - p[3] > .005)


def slats(m, material, colours, numbers, side, up, thick, gap=.003, pieces=1, jagged=0.0):
    """Boards or stones laid across the road, one to each step of it. side(i): how far they reach from the middle."""
    for a, b in zip(numbers, numbers[1:]):
        length = (beside(b, 0) - beside(a, 0)).length
        cut, left, right = gap / 2 / max(length, .001), -side(a) - m.random.uniform(0, jagged), side(a) + m.random.uniform(0, jagged)
        for k in range(pieces):
            lo, hi = left + (right - left) * k / pieces, left + (right - left) * (k + 1) / pieces
            lo, hi = lo + (gap / 2 if k else 0), hi - (gap / 2 if k + 1 < pieces else 0)
            corner = lambda t, off, down: beside(a, off, up - down).lerp(beside(b, off, up - down), t)
            top = [corner(cut, lo, 0), corner(cut, hi, 0), corner(1 - cut, hi, 0), corner(1 - cut, lo, 0)]
            soft = .0016
            bm = bmesh.new()
            middle = sum(top, Vector()) / 4
            rings = [[bm.verts.new(p.lerp(middle, .03)) for p in top], [bm.verts.new(p - Vector((0, 0, soft))) for p in top], [bm.verts.new(p - Vector((0, 0, thick))) for p in top]]
            bm.faces.new(rings[0])
            for r, q in zip(rings, rings[1:]):
                for n in range(4):
                    bm.faces.new((r[n], q[n], q[(n + 1) % 4], r[(n + 1) % 4]))
            m.add(bm, material, toned(m.random.choice(colours), m.random.uniform(.84, 1)), smooth=False)


def banks(m, material, colour, numbers, s, profile, rough=0.0, level=.0012):
    """A wall or rail beside the road: profile(i) is its outline as (off the middle, height above the lawn); s is its side."""
    bm, rows = bmesh.new(), []
    for i in numbers:
        row = []
        for k, (off, z) in enumerate(profile(i)):
            p = beside(i, s * (off + m.random.uniform(0, rough)))
            row.append(bm.verts.new((p.x, p.y, z + (m.random.uniform(-rough, rough) * .6 if k and not (rough and -.001 < z < level) else 0))))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a) - 1):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]) if s > 0 else (b[k], b[k + 1], a[k + 1], a[k]))
    bm.normal_update()
    # Rounded into view: its faces must look to the road and up, whichever way it runs.
    first = sum(f.normal.z * f.calc_area() for f in bm.faces)
    if first < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return m.add(bm, material, colour, as_drawn=True)


def pieces(numbers, long=12):
    """A run in shorter ones, each beginning where the last ends: patches of the garden are drawn one by one."""
    return [numbers[k:k + long + 1] for k in range(0, len(numbers) - 1, long)]


def nest_walls():
    """Dug earth on both sides, crumbling lips with roots in them, and the holes the ants come from."""
    m, around = Maker("Nest wall", None), run(DOWN - 11, UP + 5)
    for part in pieces(around, 8):
        for s in (-1, 1):
            def outline(i):
                z, e = points[i][2] * U, edges[i] * U
                top = max(1.5 * U, z + 24 * U)
                if z < -.030:                                # as deep as this there is turf overhead: the lip stays under that and the lawn
                    return [(e + .001, z - .004), (e + .010, z * .72), (e + .004, z * .46), (e + .013, z * .22), (e + .009, -.010), (e + .020, -.0045), (e + .040, -.004), (e + .066, -.004)]
                return [(e + .002, z - .004), (e + .008, z + (top - z) * .26), (e + .004, z + (top - z) * .52), (e + .011, z + (top - z) * .8), (e + .010, top - .001), (e + .020, top + .002), (e + .036, top * .6 + .001), (e + .064, -.002)]
            speckled(banks(m, "soil", "#d9cbbb", part, s, outline, .0045), .55, 1.0, 22)
    rng = random.Random(6)
    for i in run(DOWN + 4, UP - 4)[::3]:
        s, e, z = rng.choice((-1, 1)), edges[i] * U, points[i][2] * U
        a = beside(i, s * (e + .010), rng.uniform(.05, .13))
        if a.z > -.012:
            continue
        way = beside(i + rng.choice((-2, 2)), s * (e + rng.uniform(-.004, .004)), rng.uniform(.03, .07)) - beside(i, s * (e + .010))
        line = curved([a, a + way * .35 + Vector((0, 0, rng.uniform(-.004, .010))), a + way * .7, a + way], 3)
        m.hose("wood", rng.choice(("#b08d63", "#947350", "#c9a77a")), line, [.0034 * (1 - .8 * k / len(line)) for k in range(len(line))], 6)
    for band in hazards["ants"]:
        a, b = Vector((band["from"][0], -band["from"][1])) * U, Vector((band["to"][0], -band["to"][1])) * U
        way, z = (b - a).normalized(), band["z"] * U
        for p, d in ((a, way), (b, -way)):
            at = (p.x + d.x * (116 - 95.5) * U, p.y + d.y * (116 - 95.5) * U)
            turn = math.atan2(d.y, d.x)
            with m.moved((*at, z), turn):
                m.pebble("matte", "#0d0805", (.020, .078, .068), (-.004, 0, -.012), .2, cuts=4)
                line = [(.004, .041 * math.cos(t), max(.002, .052 * math.sin(t))) for t in (math.pi * k / 10 for k in range(11))]
                speckled(m.hose("soil", "#ffe9cd", line, [.0075 * m.random.uniform(.8, 1.2) for _ in line], 7), .8, 1.0, 60)


def goal():
    """A net on white poles round the bend, its threads crossing in diamonds."""
    m, first, last = Maker("Goal", None), nearest(1.65, 6.18, 0), nearest(.825, 5.3, 0)
    around, high = run(first, last), 120 * U
    s, off = -1, lambda i, t: edges[i % N] * U + (18.5 + 5 * math.sin(math.pi * t)) * U

    def at(k, t):
        i = max(0, min(len(around) - 1.001, k))
        a, b = around[int(i)], around[int(i) + 1]
        return beside(a, s * off(a, t), t * high).lerp(beside(b, s * off(b, t), t * high), i - int(i))
    lean, step = high / (21.8 * U), .85
    count = int((len(around) - 1 + lean) / step)
    for k in range(count + 1):
        for way in (1, -1):
            start = k * step - (lean if way > 0 else 0)
            line = [at(start + way * lean * t, t if way > 0 else t) for t in (n / 5 for n in range(6)) if -.01 <= start + way * lean * t <= len(around) - .99]
            if len(line) > 1:
                m.hose("wood", "#f3f4f0", line, .0011, 4)
    for t, r in ((0, .0030), (1, .0042)):
        for part in pieces(around, 9):
            m.hose("satin", "#f7f7f2", [at(around.index(i), t) + Vector((0, 0, r)) for i in part], r, 8)
    for i in around[4::7]:
        p = beside(i, s * (off(i, 0) + .010))
        m.rod("satin", "#f4f4ef", p, p + Vector((0, 0, high + .012)), .0075, 12)
        m.turned("satin", "#2f6fb5", [(.0085, 0), (.0085, .010), (.004, .014), (0, .014)], p + Vector((0, 0, high + .004)), sides=12)


@model("Goal post")
def goal_post(m, s, w, d, h):
    m.turned("satin", "#f8f8f3", [(w / 2, 0), (w / 2, h + .016)], sides=20)
    m.turned("satin", "#30353c", [(w * .72, 0), (w * .72, .012), (w * .5, .016)], sides=20)


@model("Crossbar")
def crossbar(m, s, w, d, h):
    m.rod("satin", "#f8f8f3", (0, -d / 2 + .006, h / 2), (0, d / 2 - .006, h / 2), .016, 20)
    for y in (-.18, 0, .18):                                  # tape that holds the net
        m.rod("satin", "#2f6fb5", (0, y - .012, h / 2), (0, y + .012, h / 2), .0166, 20)


@model("Little goal")
def little_goal(m, s, w, d, h):
    """One side of a toy goal: a frame of white pipe with string across it."""
    r, long, along = .0075, max(w, d), w > d
    put = lambda a, z: (a, 0, z) if along else (0, a, z)
    line = [put(-long / 2 + r, 0), put(-long / 2 + r, h - r), put(long / 2 - r, h - r), put(long / 2 - r, 0)]
    for a, b in zip(line, line[1:]):
        m.rod("satin", "#fafaf5", a, b, r, 14, .0005)
    n = round(long / .022)
    for k in range(-6, n + 1):
        for way in (1, -1):
            dots = [(-long / 2 + (k + t * h / .022) * long / n if way > 0 else long / 2 - (k + t * h / .022) * long / n, h * t) for t in (q / 6 for q in range(7))]
            dots = [put(a, z) for a, z in dots if abs(a) < long / 2 - r * .5]
            if len(dots) > 1:
                m.hose("wood", "#eceee9", [dots[0], dots[-1]], .0009, 4)


@model("Nest stone")
def nest_stone(m, s, w, d, h):
    stone(m, w, d, h, turn=m.random.uniform(0, 3))


@model("Pond kerb")
def pond_kerb(m, s, w, d, h):
    stone(m, .043, d * 1.05, h * m.random.uniform(.8, 1.0), turn=m.random.uniform(-.2, .2), cuts=2)


@model("Patio kerb")
def patio_kerb(m, s, w, d, h):
    """Small square setts up both sides of the ramp."""
    o = m.box("stone", toned("#e8dcc8", m.random.uniform(.72, .92)), (.0385, d, h * m.random.uniform(.96, 1)), soft=.004)
    speckled(o, .85, 1.05, 30)


# ------------------------------------------------------------------ timber
@model("Landing rail")
def landing_rail(m, s, w, d, h):
    """A thick branch on two short posts, over the water by the seesaw."""
    for e in (-1, 1):
        m.rod("bark", "#cbb8a0", (e * (w / 2 - .016), 0, -.06), (e * (w / 2 - .016), 0, h * .72), .012, 10)
    line = [(-w / 2 + w * k / 6, 0, h - .017 + (0 if k in (0, 6) else m.random.uniform(-.002, .002))) for k in range(7)]
    m.hose("bark", "#ead8c2", line, [.0155 * m.random.uniform(.94, 1.05) for _ in line], 12)
    for e in (-1, 1):
        sawn(m, .0145, (e * (w / 2 + .0004), 0, h - .017), (0, e * math.pi / 2, 0), 12)


def nails(m, spots, z, r=.0026):
    for x, y in spots:
        m.turned("matte", "#5b5650", [(0, 0), (r, 0)], (x, y, z + .0004), sides=8)["lies"] = True


def boards_across(m, w, d, h, z=0.0, wide=.088, colours=TAN, material="old", along=True, gap=.003, cuts=2, nailed=True):
    """A floor of boards, each sawn from its own piece of wood. They run along the width, or along the depth."""
    long, deep = (w, d) if along else (d, w)
    n = max(1, round(deep / wide))
    for k in range(n):
        y = (k + .5) * deep / n - deep / 2
        stops = sorted({-long / 2, long / 2, *(m.random.uniform(-.38, .38) * long for _ in range(cuts - 1))})
        for a, b in zip(stops, stops[1:]):
            size, at = (b - a - gap, deep / n - gap, h), ((a + b) / 2, y, z)
            m.box(material, toned(m.random.choice(colours), m.random.uniform(.86, 1)), size if along else (size[1], size[0], h), at if along else (-y, (a + b) / 2, z), .0022)
            if nailed:
                nails(m, [(x, yy) if along else (-yy, x) for x in (a + .016, b - .016) for yy in (y - deep / n * .27, y + deep / n * .27)], z + h)


@model("Tree house floor")
def tree_house_floor(m, s, w, d, h):
    boards_across(m, w, d, .032, h + .004 - .032, .092, NEW, "new")
    for y in (-d / 2 + .02, d / 2 - .02):
        m.box("old", "#a48f74", (w - .02, .038, .085), (0, y, h - .115), .004)
    for x in (-w / 2 + .02, w / 2 - .02):
        m.box("old", "#a48f74", (.038, d - .02, .085), (x, 0, h - .115), .004)
    foot = -s["z0"] * U
    for x, y in ((w / 2 - .05, -d / 2 + .05), (-w * .12, -d / 2 + .05)):           # legs, where no car comes by
        m.box("old", "#8f7c64", (.055, .055, -foot + h - .1), (x, y, foot), .005)
    # A ladder leans at the front.
    with m.moved((w / 2 - .42, -d / 2 - .035, foot), roll=-.05):
        for x in (-.09, .09):
            m.rod("new", "#d9b98c", (x, 0, 0), (x, 0, 1.12), .011, 10)
        for k in range(8):
            m.rod("new", "#e8cda2", (-.1, 0, .10 + .13 * k), (.1, 0, .10 + .13 * k), .008, 8)


@model("Railing")
def railing(m, s, w, d, h):
    long, turn = (w, 0) if w > d else (d, math.pi / 2)
    with m.moved(turn=turn):
        n = max(2, round(long / .24))
        for k in range(n + 1):
            m.rod("bark", "#d8c4ac", (-long / 2 + .018 + (long - .036) * k / n, 0, 0), (-long / 2 + .018 + (long - .036) * k / n, 0, h * .84), .015, 10)
        for z, r in ((h * .38, .013), (h * .82, .017)):
            line = [(-long / 2 + long * k / 8, m.random.uniform(-.002, .002), z) for k in range(9)]
            m.hose("bark", "#ead8c2", line, [r * m.random.uniform(.92, 1.05) for _ in line], 10)
            for e in (-1, 1):
                sawn(m, r * .92, (e * (long / 2 + .0004), line[0][1], z), (0, e * math.pi / 2, 0), 10)


@model("Tree trunk")
def tree_trunk(m, s, w, d, h):
    r, sides, bm, rings = w / 2, 40, bmesh.new(), []
    levels = [(0, 1.30), (.05, 1.18), (.14, 1.08), (.30, 1.0), (.55, .97), (.85, .96), (1.02, .96), (1.12, .97), (1.25, .95), (1.38, .97), (1.5, .90), (1.60, .62)]
    for z, wide in levels:
        ridge = lambda a: 1 - .055 * abs(math.sin(a * 6.5 + z * 1.3)) ** .6 - .02 * math.sin(a * 17 + z * 5) + (.10 * max(0, math.cos(a * 5 + .6)) if z < .2 else 0) * (1 - z / .2)
        rings.append([bm.verts.new((r * min(.995 if z > .3 else 2, wide * ridge(a)) * math.cos(a), r * min(.995 if z > .3 else 2, wide * ridge(a)) * math.sin(a), z)) for a in (2 * math.pi * k / sides for k in range(sides))])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bm.faces.new(rings[-1])
    o = m.add(bm, "bark", "#e6d6c4", as_drawn=True)
    o["axle"] = (0, 0, 0, 0, 0, 1)
    speckled(o, .74, 1.0, 9)
    for way, long, up in BOUGHS:
        a = Vector((math.cos(way), math.sin(way), 0))
        line = curved([a * .08 + Vector((0, 0, 1.36)), a * .25 + Vector((0, 0, 1.50)), a * long * .6 + Vector((.02, .03, up * .96)), a * long + Vector((0, 0, up))], 4)
        thick = [.085 * (1 - .8 * k / len(line)) for k in range(len(line))]
        spot = m.at.translation
        seen = [k for k, (p, r) in enumerate(zip(line, thick)) if k > 5 and over_road(p.x + spot.x, p.y + spot.y, p.z + r, r + .015)]
        cut = min(seen, default=len(line))                   # it ends before it would hide the road from the camera
        print("Bough", way, "keeps", cut, "of", len(line))
        if cut > 4:
            m.hose("bark", "#dccab6", line[:cut], [r * (1 if cut == len(line) else 1 - .55 * k / cut) for k, r in enumerate(thick[:cut])], 12)
    # Nailed to it: a board with the owners' word for the place, and a lantern.
    with m.moved((r * .80, -r * .62, 1.20), math.pi / 4):
        m.box("new", "#ffe2b8", (.20, .012, .075), (0, -.012, 0), .003, (0, 0, .06))
        m.text("wood", "#8a2f25", "OUR TREE", .021, (0, -.0188, .038), making.FRONT, wide=.17)


# Which way the boughs go, how long they are and how high they end: all away from the road on the tree house.
BOUGHS = ((-.55, .95, 1.62), (.35, 1.05, 1.68), (1.05, .55, 1.72), (2.4, .32, 1.66))


@model("Climb post")
def climb_post(m, s, w, d, h):
    m.hose("bark", "#e2d0ba", [(0, 0, 0), (.004, .002, h * .5), (0, 0, h - .022)], [.030, .027, .025], 12)


@model("Pocket log")
def pocket_log(m, s, w, d, h):
    log(m, w - .004, min(d * 1.2, h) / 2)


@model("Hive post")
def hive_post(m, s, w, d, h):
    m.hose("bark", "#d8c4ac", [(0, 0, 0), (0, 0, h)], [.027, .022], 12)
    m.box("old", "#b7a288", (.11, .11, .010), (0, 0, h), .003)


@model("Vegetable bed")
def vegetable_bed(m, s, w, d, h):
    """Two old boards high, with posts in the corners and earth heaped inside."""
    for x, y, long, turn in ((0, -d / 2 + .014, w, 0), (0, d / 2 - .014, w, 0), (-w / 2 + .014, 0, d - .056, math.pi / 2), (w / 2 - .014, 0, d - .056, math.pi / 2)):
        for k in range(2):
            m.box("old", toned(m.random.choice(OLD), m.random.uniform(.8, 1)), (long, .028, h / 2 - .002), (x, y, k * h / 2), .004, (0, 0, turn))
    for x in (-1, 1):
        for y in (-1, 1):
            m.box("old", "#8d7a62", (.040, .040, h + .012), (x * (w / 2 - .046), y * (d / 2 - .046), 0), .004)
    nx, ny, bm = round(w / .035), round(d / .035), bmesh.new()
    rows = [[bm.verts.new(((i / nx - .5) * (w - .05), (j / ny - .5) * (d - .05), h - .026 + .010 * abs(math.sin((j / ny) * d / .15 * math.pi)) + m.random.uniform(-.003, .003))) for i in range(nx + 1)] for j in range(ny + 1)]
    for a, b in zip(rows, rows[1:]):
        for i in range(nx):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    speckled(m.add(bm, "soil", "#dccdbf", as_drawn=True), .75, 1, 12)


@model("Bench seat")
def bench_seat(m, s, w, d, h):
    for k in range(2):
        m.box("new", toned(m.random.choice(NEW), .94), (w, d / 2 - .003, .018), (0, (k - .5) * d / 2, h - .018), .003)
    for x in (-w * .36, w * .36):
        m.box("old", "#a8957c", (.026, d * .92, h - .018), (x, 0, 0), .003)


# ------------------------------------------------------------------ the picnic table, the trampoline and the slide
@model("Picnic table")
def picnic_table(m, s, w, d, h):
    boards_across(m, w, d, .030, h + .004 - .030, .131, NEW, "new", cuts=1)
    for x in (-w * .33, w * .33):
        m.box("old", "#a8957c", (.05, d * .92, .035), (x, 0, h - .064), .004)
    # A checked cloth lies across it, as flat as paint.
    x0, y0, cell, across, deep, fine = -.40, -.247, .055 / 3, 45, 27, 3
    bm = bmesh.new()
    rows = [[bm.verts.new((x0 + i * cell, y0 + j * cell, h + .0052)) for i in range(across + 1)] for j in range(deep + 1)]
    for a, b in zip(rows, rows[1:]):
        for i in range(across):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    cloth = m.add(bm, "cloth", "#ffffff", as_drawn=True)
    tint = cloth.data.color_attributes["Tint"].data
    # It came out of a drawer: a crease where it was folded, light on one side and dark on the other, and a hem.
    crease = lambda t: .10 * math.exp(-(max(0, t) / .9) ** 1.2) * (t > -.2) - .13 * math.exp(-(max(0, -t) / .7) ** 1.2) * (t < .2)
    worn = [[1 + 2.1 * sum(crease(i - f) for f in (15, 30)) + 2.1 * crease(j - 14) + .025 * math.sin(i * .7 + j * .45) * math.sin(j * .8 - i * .2) for i in range(across + 1)] for j in range(deep + 1)]
    for k, face in enumerate(cloth.data.polygons):
        i, j = k % across, k // across
        colour = Vector(making.linear(("#d9d1c1", "#c0746c", "#a02f2a")[i // fine % 2 + j // fine % 2])) * (.80 if i in (0, across - 1) or j in (0, deep - 1) else 1)
        for loop, (a, b) in zip(face.loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
            tint[loop].color = (*(min(1, v * worn[j + b][i + a]) for v in colour), 1)


@model("Table leg")
def table_leg(m, s, w, d, h):
    m.box("old", "#b7a288", (w, d, h), soft=.005)


@model("Trampoline leg")
def trampoline_leg(m, s, w, d, h):
    m.rod("satin", "#4a7fb8", (0, 0, 0), (0, 0, h), w / 2, 16)
    m.turned("satin", "#23272e", [(w * .75, 0), (w * .75, .018), (w * .5, .026)], sides=16)


def trampoline():
    t, m = hazards["trampoline"], Maker("Trampoline", None)
    x, y, z, rx, ry = t["x"] * U, -t["y"] * U, t["z"] * U, t["halfX"] * U, t["halfY"] * U
    n, oval = 48, lambda k, by: (x + rx * by * math.cos(k * 2 * math.pi / n), y + ry * by * math.sin(k * 2 * math.pi / n))

    def band(material, colour, inner, outer, up, lies=False):
        bm = bmesh.new()
        a, b = ([bm.verts.new((*oval(k, by), z + h)) for k in range(n)] for by, h in ((inner, up[0]), (outer, up[1])))
        for k in range(n):
            bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
        o = m.add(bm, material, colour, as_drawn=True)
        if lies:
            o["lies"] = True
        return o
    # Its mat: woven strips sewn side by side, greyer and dusty where feet land.
    bm, rings = bmesh.new(), []
    for by in (0, .12, .30, .48, .66, .82, .94):
        rings.append([bm.verts.new((*oval(k, by), z)) for k in range(n)] if by else [bm.verts.new((x, y, z))])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((a[0], b[k], b[(k + 1) % n]) if len(a) == 1 else (a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
    mat = m.add(bm, "cloth", "#ffffff", as_drawn=True)
    tint = mat.data.color_attributes["Tint"].data
    for loop in mat.data.loops:
        v = mat.data.vertices[loop.vertex_index].co
        far = math.hypot((v.x - x) / rx, (v.y - y) / ry)
        dust = max(0, 1 - far / .75) * (.75 + .25 * math.sin(v.x * 23 + 1) * math.sin(v.y * 19))
        tint[loop.index].color = (*Vector(making.linear("#3b3f46")).lerp(Vector(making.linear("#84807a")), .75 * dust), 1)
    for k in range(-5, 6):
        for turned in (False, True):
            t = k * .165
            half = .925 * math.sqrt(1 - (t / .925) ** 2)
            for d in (-.006, .006):                          # two rows of stitches
                ends = [(x + rx * (t + d), y + ry * s * half) if turned else (x + rx * s * half, y + ry * (t + d)) for s in (-1, 1)]
                (ax, ay), (bx, by) = ends
                wide = (.0011, 0) if turned else (0, .0011)
                m.sheet("cloth", "#575c64", [(ax - wide[0], ay - wide[1], z + .0004), (bx - wide[0], by - wide[1], z + .0004), (bx + wide[0], by + wide[1], z + .0004), (ax + wide[0], ay + wide[1], z + .0004)])
    band("chalk", "#f4f4ee", .80, .83, (.0006, .0006), True)
    band("chalk", "#f4f4ee", .20, .26, (.0006, .0006), True)
    band("plastic", "#2f74c4", .92, 1.0, (.001, .007))
    band("plastic", "#2f74c4", 1.0, 1.05, (.007, -.004))
    band("plastic", "#235a9c", 1.05, 1.055, (-.004, -.045))
    for k in range(0, n, 6):                                  # yellow ties on the padding
        a, b = Vector((*oval(k, .925), z + .0022)), Vector((*oval(k, 1.045), z + .0045))
        m.hose("plastic", "#f5c531", [a, a.lerp(b, .6) + Vector((0, 0, .0045)), b], .006, 6, flat=.4)


def slide():
    m, first, last = Maker("Slide", None), nearest(4.99, .55, .62), FOOT
    worn = (-1, -.965, -.86, -.62, -.46, -.33, -.18, -.06, .08, .22, .36, .50, .66, .86, .965, 1)
    for part in pieces(run(first, last), 14):
        bm, rows = bmesh.new(), []
        for i in part:
            e = edges[i] * U
            rows.append([bm.verts.new(beside(i, off, up)) for off, up in ((-e - .010, -.012), (-e - .010, .004), (-e - .005, .006), *((e * t, .0006) for t in worn), (e + .005, .006), (e + .010, .004), (e + .010, -.012))])
        for a, b in zip(rows, rows[1:]):
            for k in range(len(a) - 1):
                f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
        bm.normal_update()
        if sum(f.normal.z for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        o = m.add(bm, "plastic", "#ffffff", as_drawn=True)
        tint, base = o.data.color_attributes["Tint"].data, Vector(making.linear("#b57d08"))
        for loop in o.data.loops:                            # rubbed paler down the middle by years of trousers, dirt where it meets its sides
            k = loop.vertex_index % (len(worn) + 6) - 3
            t = worn[k] if 0 <= k < len(worn) else 1
            colour = base * (.62 if abs(t) > .985 else .84 if abs(t) > .9 else 1)
            tint[loop.index].color = (*colour.lerp(Vector(making.linear("#c59a48")), max(0, .45 - .6 * abs(t)) * (1 + (.5 if k % 2 else -.4))), 1)
    for i in run(first, last)[9::17]:                        # where its lengths of plastic are joined, with a bolt at each side
        e, way = edges[i] * U, (beside(i + 1, 0) - beside(i - 1, 0)).normalized()
        a, b = beside(i, -e, .0011), beside(i, e, .0011)
        m.sheet("plastic", "#4f3703", [a - way * .0014, b - way * .0014, b + way * .0014, a + way * .0014])
        m.sheet("plastic", "#d9aa3c", [a + way * .0014, b + way * .0014, b + way * .0050, a + way * .0050])
        for s in (-1, 1):
            for d in (-.022, .026):
                p = beside(i, s * (e - .014), .0012) + way * d
                m.turned("satin", "#8d8f92", [(0, .0012), (.0042, .0012), (.0050, 0)], p, sides=12)
    edge = run(nearest(6.05, .55, .21), FOOT + 5)
    for s in (-1, 1):
        def rail(i):
            e, z = edges[i] * U, points[i][2] * U
            return [(e + .0055, z), (e + .0055, z + .036), (e + .010, z + .046), (e + .020, z + .048), (e + .030, z + .046), (e + .035, z + .036), (e + .035, max(0, z - .06))]
        for part in pieces(edge, 14):
            banks(m, "plastic", "#c08a08", part, s, rail)
        for i, way in ((edge[0], -1), (edge[-1], 1)):         # closed at its ends
            r = rail(i)
            c = [beside(i, s * off) for off, _ in r]
            m.sheet("plastic", "#ac7c08", [(p.x, p.y, z) for p, (_, z) in zip(c, r)])
    for i in run(first, last)[6::12]:                         # what holds it up
        z = points[i][2] * U
        if z > .08:
            for s in (-1, 1):
                p = beside(i, s * (edges[i] * U - .02))
                m.rod("satin", "#c8483c", (p.x, p.y, 0), (p.x, p.y, z - .012), .012, 12)


# ------------------------------------------------------------------ the pond and its boards
POND_AT, POND_DEEP = (3.3, 2.42, .88, 1.0), .34                          # its middle on the plan, how far it reaches, how deep it is


def shore(a):
    """Where the water ends, as a part of the pond's reach: never a plain oval."""
    return .908 + .013 * math.sin(3 * a + .8) + .009 * math.sin(7 * a + 2.1) + .005 * math.sin(17 * a) + .003 * math.sin(41 * a + 1)


def pond():
    m, (px, py, rx, ry), n = Maker("Pond", None), POND_AT, 144
    cx, cy, way = X(px), Y(py), lambda k: k * 2 * math.pi / n
    at = lambda k, by, z: (cx + rx * by * math.cos(way(k)), cy + ry * by * math.sin(way(k)), z)
    boards = [ROAD[i] for i in run(BOARDS, BANK)]

    def under(k, by, z):
        """The bank stays below the boards, which come down to the lawn's height across it, and below the landing beside them."""
        x, y, _ = at(k, by, z)
        near = min(boards, key=lambda p: math.hypot(x - p[1], y - p[2]))
        if math.hypot(x - near[1], y - near[2]) < near[4] + .03:
            z = min(z, near[3] - .020)
        return (x, y, min(z, -.012) if on_landing(x, y, .03) else z)
    # Its bank: wet earth down to the water. The lawn ends in squares of 5 cm, whose corners reach in as far as .96: up to there it stays above them.
    for q in range(0, n, 12):
        bm, rows = bmesh.new(), []
        for k in range(q, q + 13):
            s, rough = shore(way(k)), lambda t: .0035 * math.sin(way(k) * 29 + t * 5) + .002 * math.sin(way(k) * 61 + t * 9)
            rows.append([bm.verts.new(under(k, by, z)) for by, z in ((s * .965, -.074), (s, -.0605), (s + .010, -.050 + rough(1)), (max(.934, s + .020), -.026 + rough(2)), (.952, .0035), (.975, .008 + rough(3)), (1.0, .0085 + rough(4)), (1.045, .007), (1.085, -.001))])
        for a, b in zip(rows, rows[1:]):
            for k in range(len(a) - 1):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
        o = speckled(m.add(bm, "soil", "#b3a694", as_drawn=True), .62, .98, 20)
        tint = o.data.color_attributes["Tint"].data
        for loop in o.data.loops:                            # soaked dark at the water, drier further up
            z, c = o.data.vertices[loop.vertex_index].co.z, tint[loop.index].color
            wet = min(1, max(0, (.002 - z) / .045))
            tint[loop.index].color = (*(v * (1 - .62 * wet) for v in c[:3]), 1)
    # The water, one flat sheet. How dark a corner is says how deep it is there, from which src/garden/garden-pond.ts draws the rest.
    bm, rings = bmesh.new(), []
    for by in (0, .22, .42, .58, .70, .79, .86, .91, .95, .98, 1.0, 1.02):
        rings.append([bm.verts.new(at(k, by * shore(way(k)), -.060)) for k in range(n)] if by else [bm.verts.new((cx, cy, -.060))])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((a[0], b[k], b[(k + 1) % n]) if len(a) == 1 else (a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
    water = m.add(bm, "water", "#ffffff", as_drawn=True)
    tint = water.data.color_attributes["Tint"].data
    for loop in water.data.loops:
        v = water.data.vertices[loop.vertex_index].co
        a = math.atan2((v.y - cy) / ry, (v.x - cx) / rx)
        far = min(1, math.hypot((v.x - cx) / rx, (v.y - cy) / ry) / shore(a))
        deep = (1 - far ** 2.6) ** 1.35 * (1 + .10 * math.sin(v.x * 7) * math.sin(v.y * 6))
        tint[loop.index].color = (*[min(1, max(0, deep))] * 3, 1)
    # Big flat stones round it, over the water's edge, but for where cars come by.
    rng, k = m.random, 0
    while k < n:
        size = rng.uniform(.10, .19)
        a = way(k)
        x, y, _ = at(k, 1.055 + rng.uniform(-.02, .03), 0)
        if off_road(x, y) > size * .62 + .045 and not shortcut_near(x, y, size * .62 + .02):
            stone(m, size * 1.22, size * rng.uniform(.80, 1.0), size * rng.uniform(.26, .46), (x, y, -.006), math.atan2(ry * math.cos(a), -rx * math.sin(a)) + rng.uniform(-.25, .25), 4)
        k += max(3, round(size * 1.12 * n / 5.95))
    # Cobbles and pebbles down the bank and into the shallows.
    for _ in range(330):
        a, size = rng.uniform(0, 2 * math.pi), rng.choice((.010, .014, .018, .026, .034, .046)) * rng.uniform(.8, 1.2)
        s = shore(a) + rng.uniform(-.035, .055)
        x, y = cx + rx * s * math.cos(a), cy + ry * s * math.sin(a)
        if off_road(x, y) < size * .6 + .012:
            continue
        z = -.064 if s < shore(a) + .004 else -.060 + (s - shore(a)) * 1.05
        o = m.pebble("rock", toned(rng.choice(STONES), rng.uniform(.42, .86)), (size, size * rng.uniform(.65, .95), size * .62), (x, y, z), .15, (0, 0, rng.uniform(0, 6.28)), cuts=1 if size < .030 else 2)
        if size < .013:
            o["lies"] = True
    afloat = [s for s in shapes if s["n"] == "Lily pad" and math.hypot((s["x"] * U - cx) / rx, (-s["y"] * U - cy) / ry) < .80]     # not on the pebbles
    pads = [(s["x"] * U, -s["y"] * U, s["halfX"] * U) for s in afloat] + [(p["x"] * U, -p["y"] * U, .085) for p in hazards["frog"]["pads"]]
    for s in afloat:
        for _ in range(rng.randint(9, 14)):                  # with a family of smaller ones
            a, r = rng.uniform(0, 6.28), s["halfX"] * U * rng.uniform(.30, .72)
            far = s["halfX"] * U + r * rng.uniform(.75, 1.25)
            x, y = s["x"] * U + far * math.cos(a), -s["y"] * U + far * math.sin(a)
            if math.hypot((x - cx) / rx, (y - cy) / ry) < .80 and all(math.hypot(x - a, y - b) > (r + c) * .985 for a, b, c in pads):
                pads.append((x, y, r))
    for pad in pads:
        lily_pad(m, *pad, .0065 if pad[2] == .085 else 0)       # the frog's lie over the edge of others
    for x, y, z in ((3.62, 2.36, .036), (3.44, 2.99, .031), (3.80, 2.64, .034), (3.02, 2.98, .026)):
        lily(m, X(x), Y(y), z)


def lily_pad(m, x, y, r, over=0.0):
    """A round leaf with one narrow slit, its veins paler, bronze at the rim, which stands up a little out of the water."""
    rng, n, bm = m.random, 40, bmesh.new()
    a0, lie, old, wave = rng.uniform(0, 6.28), -.0585 + rng.uniform(0, .002) + over, rng.random(), rng.uniform(0, 6.28)
    slit, sides = .055, (.10, .45, .78, .95, 1.0)

    def spot(k, by):
        a = a0 + slit * (.4 + .6 * by) + (6.283 - 2 * slit * (.4 + .6 * by)) * k / n
        if k in (0, n):                                      # the lobes by the slit are rounded off
            by = by if by < .9 else by * .955
        out = by * (1 + .012 * math.sin(a * 5 + wave))
        up = .0036 * max(0, by - .72) / .28 * (1 + .8 * math.sin(a * 4 + wave)) + .0010 * (k % 2 == 0) * (.2 < by < .9)
        return x + r * out * math.cos(a), y + r * out * math.sin(a), lie + max(0, up)
    rims = [[bm.verts.new(spot(k, by)) for k in range(n + 1)] for by in sides]
    middle = bm.verts.new((x, y, lie + .0004))
    for k in range(n):
        bm.faces.new((middle, rims[0][k], rims[0][k + 1]))
        for a, b in zip(rims, rims[1:]):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    o = m.add(bm, "satin", "#ffffff", as_drawn=True)
    green, vein, bronze = (Vector(making.linear(c)) for c in (rng.choice(("#4d7238", "#426a34", "#5a7c3a", "#6d7f3a")), "#86a45a", "#6e3f2a"))
    tint = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        i = loop.vertex_index
        if i == len(o.data.vertices) - 1:
            colour = vein
        else:
            ring, k = divmod(i, n + 1)
            by = sides[ring]
            colour = green * (.80 + .26 * by)
            if k % 2 == 0:
                colour = colour.lerp(vein, .50 * (1 - .75 * by))
            colour = colour.lerp(bronze, (.75 if ring == 4 else .22 if ring == 3 else 0) * (.45 + .55 * old))
            colour = colour * (1 + .10 * math.sin(k * .9 + wave))
        tint[loop.index].color = (*colour, 1)


def lily(m, x, y, r):
    """A water lily, open: four rounds of pointed petals, pink outside and white within, and a brush of yellow."""
    for k, (count, lean, long) in enumerate(((9, 1.32, 1.0), (9, 1.08, .95), (8, .78, .84), (6, .42, .66))):
        for j in range(count):
            making.leaf(m, ("#e88fb4", "#f3b9d0", "#fbe3ec", "#fff8fa")[k], (x, y, -.050 + .0012 * k), 6.283 * (j + .5 * (k % 2)) / count + .1 * k, lean, r * long * 1.15, r * .74, -.55, n=3, material="wood")
    for j in range(14):
        a = j * 2.4
        far = r * .20 * math.sqrt((j + .5) / 14)
        m.rod("wood", "#f6b21c", (x + far * .7 * math.cos(a), y + far * .7 * math.sin(a), -.048), (x + far * 1.5 * math.cos(a), y + far * 1.5 * math.sin(a), -.048 + r * .42), r * .035, 5)


def crossings():
    """The boards over the pond, and the climb: planks at first, then slats on ropes."""
    m, half = Maker("Boards", None), lambda i: edges[i] * U
    over = run(BOARDS, BANK)
    slats(m, "old", TAN, over, lambda i: half(i) + .004, .5 * U, .016, jagged=.004)
    for s in (-1, 1):
        for part in pieces(over, 12):
            m.hose("old", "#8f7c64", [beside(i, s * (half(i) - .03), -.028) for i in part], .013, 6)
        for i in over[5:-6:8]:
            p = beside(i, s * (half(i) - .015))
            m.rod("bark", "#cbb8a0", (p.x, p.y, -.09), (p.x, p.y, p.z - .012), .014, 10)
    # The landing: the same boards, as a fan from the road to the seesaw's foot.
    rows = [[Vector((x, -y, z)) * U for x, y, z in row] for row in data["shortcut"]["landing"]]
    for (a, b), (c, d) in zip(rows, rows[1:]):
        inner, outer = (a - c).normalized() * .0017, (b - d).normalized() * .0017
        top = [a - inner, b - outer, d + outer, c + inner]
        middle, bm = sum(top, Vector()) / 4, bmesh.new()
        rings = [[bm.verts.new(p.lerp(middle, .03 if not low else 0) - Vector((0, 0, low))) for p in top] for low in (0, .0016, .016)]
        bm.faces.new(rings[0])
        for r, q in zip(rings, rings[1:]):
            for n in range(4):
                bm.faces.new((r[n], q[n], q[(n + 1) % 4], r[(n + 1) % 4]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m.add(bm, "old", toned(m.random.choice(TAN), m.random.uniform(.84, 1)), smooth=False)
    fan = [[Vector((x, -y, z)) * U for x, y, z in row] for row in data["shortcut"]["join"]]
    mouth = [b for _, b in fan]
    up = run(LOG, TREE)
    bridge = up.index(nearest(.55, 2.75, .76))
    slats(m, "new", NEW, up[:bridge + 1], lambda i: half(i) + .002, .3 * U, .020, jagged=.003)
    slats(m, "old", TAN, up[bridge:], lambda i: half(i) + .002, .3 * U, .014, gap=.007, jagged=.006)
    for s in (-1, 1):
        for part in pieces(up[:bridge + 1], 12):
            m.hose("old", "#94816a", [beside(i, s * (half(i) - .035), -.036) for i in part], .017, 6)
        line = [beside(i, s * (half(i) + .001), -.004) for i in up[bridge:]]
        # No rope across the mouth of the fan that joins the bridge from the side: it ends in a knot on either side of that.
        shut = [min((p.xy - q.xy).length for q in mouth) > .012 for p in line]
        if all(shut):
            parts = [line[:len(line) // 2 + 1], line[len(line) // 2:]]
        else:
            first, last = shut.index(False), len(shut) - 1 - shut[::-1].index(False)
            parts = [part for part in (line[:first], line[last + 1:]) if len(part) > 1]
        for part in parts:
            m.hose("cloth", "#d9b77c", part, .0062, 8)
        for p in line[::2] if all(shut) else [p for part in parts for p in {tuple(q): q for q in (*part[::2], part[-1])}.values()]:
            m.pebble("cloth", "#c9a468", (.018, .018, .015), p - Vector((0, 0, .007)), .3, cuts=2)
    # The bough the shortcut lands on: a branch with its top worn flat, propped up on forked sticks. Its second half carries the fan.
    path = [Vector((x, -y, z)) * U for x, y, z in data["shortcut"]["path"][2:]]
    wide, cut = data["shortcut"]["half"] * U, [path[0].lerp(path[1], t / 5) for t in range(5)] + [path[1].lerp(path[2], t / 7) - Vector((0, 0, .026 * min(t, 1))) for t in range(8)]
    bm, rows = bmesh.new(), []
    for k, p in enumerate(cut):
        way = (cut[min(k + 1, len(cut) - 1)] - cut[max(k - 1, 0)]).normalized()
        side = Vector((way.y, -way.x, 0)).normalized()
        rows.append([bm.verts.new(p + side * wide * math.cos(a) - Vector((0, 0, wide * .72 * math.sin(a)))) for a in (math.pi * j / 9 for j in range(10))])
    for a, b in zip(rows, rows[1:]):
        for j in range(9):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    for r in (rows[0], rows[-1]):
        bm.faces.new(r)
    m.add(bm, "bark", "#e6d3bd")
    for a, b, t in zip(cut, cut[1:], range(5)):
        side = Vector((b.y - a.y, a.x - b.x, 0)).normalized() * (wide - .003)
        m.sheet("new", toned("#f0d2a6", .90 + .1 * (t % 2)), [a - side + Vector((0, 0, .0004)), a + side + Vector((0, 0, .0004)), b + side + Vector((0, 0, .0004)), b - side + Vector((0, 0, .0004))])
    for p in (cut[1], cut[6]):
        for s in (-1, 1):
            m.hose("bark", "#d6c2aa", [(p.x + s * .05, p.y + .02, 0), (p.x + s * .012, p.y, p.z - .055)], [.016, .013], 9)
    # The fan: boards across it, each wider than the last, which end level with the bridge all along its edge.
    count = 11
    for k in range(count):
        near, far = (k + (.05 if k else 0)) / count, (k + .95) / count
        tops = [[a.lerp(b, t) for a, b in fan] for t in (near, far)]
        bm = bmesh.new()
        rings = [[[bm.verts.new(p - Vector((0, 0, low))) for p in line] for line in tops] for low in (0, .014)]
        for (a, b), over in zip(rings, (True, False)):
            for n in range(len(a) - 1):
                bm.faces.new((a[n], a[n + 1], b[n + 1], b[n]) if over else (b[n], b[n + 1], a[n + 1], a[n]))
        (a, b), (c, d) = rings
        for e, f in ((a, c), (b, d)):
            for n in range(len(e) - 1):
                bm.faces.new((e[n], e[n + 1], f[n + 1], f[n]))
        for n in (0, -1):
            bm.faces.new((a[n], b[n], d[n], c[n]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m.add(bm, "new", toned(m.random.choice(NEW), m.random.uniform(.86, 1)), smooth=False)


# ------------------------------------------------------------------ paving, fences and what stands about
def patio():
    m, z = Maker("Paving", None), .08
    m.sheet("path", "#8f8272", [(X(6.255), Y(5.605), z - .007), (X(8.75), Y(5.605), z - .007), (X(8.75), Y(6.77), z - .007), (X(6.255), Y(6.77), z - .007)])
    long, deep = 2.5 / 6, 1.17 / 3
    for j in range(3):
        stops = [0, *[(k + .5 * (j % 2)) * long for k in range(6 + j % 2) if 0 < (k + .5 * (j % 2)) * long < 2.5], 2.5]
        for a, b in zip(stops, stops[1:]):
            o = m.box("stone", toned(m.random.choice(("#f2e6d2", "#e6dac8", "#f8ead2", "#ddd4c6")), m.random.uniform(.76, .92)), (b - a - .009, deep - .009, .04), (X(6.25) + (a + b) / 2, Y(5.6) - (j + .5) * deep, z - .04), .005)
            speckled(o, .90, 1.03, 14)
    front = m.box("stone", "#b9ad9b", (.012, 1.17, .075), (X(6.25) + .003, Y(6.185), 0), .002)
    speckled(front, .8, 1, 20)
    speckled(m.box("stone", "#b9ad9b", (2.5, .012, .075), (X(7.5), Y(5.6) - .003, 0), .002), .8, 1, 20)
    for part in (run(nearest(6.25, 6.18, z), PATIO_END), run(PATIO, nearest(7.9, 5.62, z))):
        slats(m, "stone", ("#efe2cc", "#e2d6c2", "#d6ccbc"), part, lambda i: edges[i] * U + .012, .2 * U, .03, .004, 5)


def start_line():
    m, s = Maker("Start line", None), track["start"]
    x0, y0, z, q = s["x"] - .25 * track["unitsPerMetre"] - 51, s["y"], (s["z"] + .8) * U, 17
    for row in range(3):
        for k in range(-7, 7):
            x, y = x0 + row * q, y0 + k * q
            m.sheet("chalk", "#2a2c30" if (row + k) % 2 else "#fdfdf8", [(a * U, -b * U, z) for a, b in ((x, y), (x + q, y), (x + q, y + q), (x, y + q))])["lies"] = True


def fences():
    m = Maker("Fence", None)
    for x0, y0, x1, y1 in ((-.06, 0, 8.81, 0), (0, 0, 0, 6.77)):
        long, along = max(x1 - x0, y1 - y0), x1 - x0 > y1 - y0
        n = round(long / .098)
        for k in range(n):
            a, high = (k + .5) * long / n, 1.2 + m.random.uniform(-.006, .006)
            at = (X(x0) + a, Y(-.009), 0) if along else (X(-.009), Y(y0) - a, 0)
            m.box("old", toned(m.random.choice(OLD), m.random.uniform(.66, .92)), (long / n - .002, .016, high), at, .003, (0, 0, 0 if along else math.pi / 2))
        for k in range(round(long / 1.2) + 1):
            a = k * long / round(long / 1.2)
            m.box("old", "#8d7a62", (.055, .055, 1.24), (X(x0) + a, Y(-.02), 0) if along else (X(-.02), Y(y0) - a, 0), .005)
        parts = round(long / 1.2)
        for k in range(parts):
            a = (k + .5) * long / parts
            m.box("old", "#a4917a", (long / parts - .003, .062, .020), (X(x0) + a, Y(-.028), 1.2) if along else (X(-.028), Y(y0) - a, 1.2), .004, (0, 0, 0 if along else math.pi / 2))
    for x0, y0, x1, y1 in ((8.78, 0, 8.78, 6.77), (0, 6.80, 8.81, 6.80)):              # sleepers along the open sides
        long, along = max(x1 - x0, y1 - y0), x1 - x0 > y1 - y0
        n = round(long / .74)
        for k in range(n):
            a = (k + .5) * long / n
            m.box("old", toned(m.random.choice(OLD), m.random.uniform(.55, .75)), (long / n - .006, .06, .12 * m.random.uniform(.95, 1)), (X(x0) + a, Y(y0), 0) if along else (X(x0), Y(y0) - a, 0), .007, (0, 0, 0 if along else math.pi / 2))


def hedges():
    """All round the garden, so that nobody sees where the world ends. It takes little of the light picture: see build_garden_art.py."""
    m, step, rng = Maker("Hedge", None), .11, np.random.default_rng(2)
    waves = [(rng.uniform(-1, 1, 2) * k, rng.uniform(0, 6.28)) for k in (5, 8, 14, 26, 40) for _ in range(2)]
    bumpy = lambda x, y: sum(math.sin(x * w[0] + y * w[1] + p) for w, p in waves) / 10 ** .5
    for x0, y0, x1, y1, z in ((-1.2, -1.25, 9.95, -.07, .55), (-1.2, -.07, -.07, 7.95, .55), (8.82, -.07, 9.95, 7.95, .17), (-.07, 6.84, 8.82, 7.95, .17)):
        wide = round((x1 - x0) / 1.4) or 1
        tall = round((y1 - y0) / 1.4) or 1
        for a in range(wide):
            for b in range(tall):
                xa, xb, ya, yb = x0 + (x1 - x0) * a / wide, x0 + (x1 - x0) * (a + 1) / wide, y0 + (y1 - y0) * b / tall, y0 + (y1 - y0) * (b + 1) / tall
                nx, ny, bm = round((xb - xa) / step), round((yb - ya) / step), bmesh.new()

                def at(i, j):
                    x, y = xa + (xb - xa) * i / nx, ya + (yb - ya) * j / ny
                    edge = min(1, max(0, max(-x - .07, x - 8.82, -y - .07, y - 6.84)) / .12)
                    return bm.verts.new((X(x), Y(y), z * (.35 + .65 * edge) + .045 * bumpy(x, y)))
                rows = [[at(i, j) for i in range(nx + 1)] for j in range(ny + 1)]
                for p, q in zip(rows, rows[1:]):
                    for i in range(nx):
                        bm.faces.new((p[i], q[i], q[i + 1], p[i + 1]))
                speckled(m.add(bm, "hedge", "#c9d6b8", as_drawn=True), .60, 1.0, 5)


def flowerpot(m, x, y, z, r, colour="#c9714d"):
    with m.moved((x, y, z)):
        speckled(m.turned("clay", colour, [(r * .66, 0), (r * .92, r * 1.45), (r * 1.06, r * 1.45), (r * 1.08, r * 1.85), (r * .96, r * 1.87), (r * .92, r * 1.6)], sides=28), .84, 1.05, 20)
        m.turned("soil", "#cdbcab", [(0, r * 1.62), (r * .94, r * 1.58)], sides=20)


def watering_can(m, x, y, turn, colour="#5b9a8b"):
    with m.moved((X(x), Y(y), 0), turn):
        m.turned("satin", colour, [(.095, 0), (.10, .006), (.10, .19), (.092, .196)], sides=30)
        m.turned("satin", toned(colour, .55), [(0, .165), (.094, .165)], sides=30)
        m.hose("satin", colour, curved([(.09, 0, .045), (.17, 0, .12), (.25, 0, .235)], 3), [.020, .018, .017, .016, .015, .014, .014], 10)
        m.turned("satin", "#c9a24a", [(.014, 0), (.034, .030), (.034, .036), (0, .040)], (.246, 0, .23), (0, .75, 0), 18)
        m.hose("satin", colour, curved([(-.095, 0, .04), (-.17, 0, .09), (-.165, 0, .20), (-.07, 0, .245), (.03, 0, .225), (.07, 0, .19)], 3), .0085, 8)


def spade_and_bucket(m, x, y, turn):
    with m.moved((X(x), Y(y), 0), turn):
        speckled(m.turned("plastic", "#d9463a", [(.062, 0), (.066, .004), (.088, .150), (.096, .152), (.096, .160), (.086, .160)], sides=30), .95, 1.02, 10)
        m.turned("soil", "#ffe9c2", [(0, .150), (.03, .147), (.085, .135)], sides=20)
        m.hose("satin", "#f4f1e6", [(.090 * math.cos(t), .030 + .02 * math.sin(t), .156 + .035 * math.sin(t)) for t in (math.pi * k / 10 for k in range(11))], .0035, 6)
        with m.moved((.18, -.05, 0), .5):
            m.pebble("plastic", "#f0b52c", (.105, .075, .014), (.05, 0, .002), .7, cuts=4)
            m.rod("plastic", "#f0b52c", (0, 0, .010), (-.12, 0, .012), .0075, 10)
            m.rod("plastic", "#f0b52c", (-.12, -.026, .012), (-.12, .026, .012), .0075, 10)


def gnome(m, x, y, turn):
    """A garden gnome with a fishing rod, by the pond."""
    with m.moved((X(x), Y(y), 0), turn):
        m.pebble("satin", "#7c6a58", (.12, .11, .020), (0, 0, 0), .5, cuts=4)
        for s in (-1, 1):
            m.pebble("satin", "#3b2f28", (.055, .032, .026), (.016, s * .022, .016), .4, cuts=4)
        m.turned("satin", "#2f63a8", [(.036, .034), (.044, .055), (.043, .085), (.030, .112), (0, .118)], sides=22)
        m.hose("satin", "#5b3b22", [(.0445 * math.cos(t), .0445 * math.sin(t), .064) for t in (k * math.pi / 8 for k in range(16))], .0045, 6, closed=True)
        m.pebble("satin", "#e9b48e", (.052, .050, .046), (.004, 0, .108), .2, cuts=5)
        m.pebble("satin", "#f4f2ea", (.030, .056, .062), (.024, 0, .068), .25, cuts=5)
        m.pebble("satin", "#dd9271", (.016, .014, .014), (.031, 0, .126), .1, cuts=3)
        m.turned("satin", "#c9362c", [(.034, .138), (.031, .150), (.018, .190), (.006, .232), (0, .238)], sides=22)
        for s in (-1, 1):
            m.hose("satin", "#2f63a8", [(0, s * .034, .100), (.020, s * .046, .080), (.042, s * .020, .078)], [.013, .012, .010], 8)
        m.hose("wood", "#a9804f", [(.030, .012, .066), (.10, .004, .135), (.18, -.004, .185)], [.0032, .0026, .0018], 6)


def snail(m, x, y, z, turn):
    with m.moved((X(x), Y(y), z), turn):
        m.pebble("satin", "#b89f78", (.034, .010, .007), (.004, 0, 0), .2, cuts=3)
        m.hose("satin", "#c98a4a", [(-.004 + .0075 * math.exp(-.16 * t) * math.cos(t), .0010 * t * .6 - .002, .0095 + .0075 * math.exp(-.16 * t) * math.sin(t)) for t in (k * .55 for k in range(22))], [.0052 * math.exp(-.085 * k * .55) for k in range(22)], 7)
        for s in (-1, 1):
            m.rod("satin", "#b89f78", (.018, s * .002, .004), (.024, s * .005, .012), .0009, 5)


def mushrooms(m, x, y, count):
    for _ in range(count):
        px, py, h = X(x) + m.random.gauss(0, .035), Y(y) + m.random.gauss(0, .035), m.random.uniform(.022, .045)
        if off_road(px, py) < .07:
            continue
        m.turned("wood", "#efe4d0", [(h * .16, 0), (h * .11, h * .8)], (px, py, 0), sides=10)
        cap = m.random.choice(("#c98f5c", "#b87a48", "#dcaa76"))
        m.turned("satin", cap, [(h * .30, h * .72), (h * .52, h * .68), (h * .50, h * .82), (h * .30, h * .98), (0, h * 1.03)], (px, py, 0), sides=14)


def netting():
    """Hoops over the strip of soil along the bend, with a net on them that keeps the bees out."""
    b, m = hazards["bees"], Maker("Netting", None)
    (first, last), side, inner, high = b["shelter"], b["side"], b["inner"] * U, 35 * U
    around = run(first, last)
    arch = lambda i, t: beside(i, side * (inner - .004 + (edges[i] * U + .004 - inner + .004) * t), high * min(1, (math.sin(math.pi * t) * 1.9)) ** .8)
    for i in around[::4]:
        m.hose("satin", "#e9efe6", [arch(i, t / 12) for t in range(13)], .0034, 8)
    for k in range(1, 12):
        m.hose("wood", "#f6faf4", [arch(i, k / 12) + Vector((0, 0, .001)) for i in around], .0007, 4)
    for a, c in zip(around, around[1:]):
        for t in (0, .5):
            m.hose("wood", "#f6faf4", [arch(a, k / 8).lerp(arch(c, k / 8), t) for k in range(9)], .0007, 4)


@model("Sprinkler")
def sprinkler(m, s, w, d, h):
    """Its foot, and the hose that feeds it. The head that turns is in build_garden_things.py."""
    # A sled of bent tube on the grass, and a brass pipe up from its middle.
    m.hose("plastic", "#2c5a43", [(.052 * math.cos(k * math.pi / 12), .052 * math.sin(k * math.pi / 12), .0055) for k in range(24)], .0048, 8, closed=True)
    for a in range(3):
        c, t = math.cos(a * 2.094 + .4), math.sin(a * 2.094 + .4)
        m.hose("plastic", "#2c5a43", [(.050 * c, .050 * t, .006), (.034 * c, .034 * t, .013), (.013 * c, .013 * t, .015)], .0042, 8)
    m.turned("plastic", "#2c5a43", [(.017, .003), (.018, .006), (.018, .020), (.015, .023), (.010, .023)], sides=20)
    m.turned("satin", "#a8823c", [(.0085, .022), (.0085, h * .46), (.0125, h * .47), (.0135, h * .49), (.0135, h * .60), (.0125, h * .62), (.0095, h * .63), (.0095, h * .80), (.012, h * .81), (.012, h * .88), (0, h * .89)], sides=20)
    for z in (.028, .0305, .033):                             # its thread
        m.turned("satin", "#8d6b2e", [(.0085, z - .0009), (.0096, z), (.0085, z + .0009)], sides=20)
    with m.moved((0, 0, .012), tip=0):                        # where the hose is clipped on
        m.rod("satin", "#a8823c", (.014, .001, 0), (.030, .007, 0), .0085, 14)
        m.rod("plastic", "#33363a", (.028, .006, 0), (.050, .017, -.001), .0100, 16)
        m.rod("plastic", "#d8772c", (.036, .0105, -.0004), (.041, .013, -.0006), .0108, 16)
    line = [(.046, .015, .011), (.07, .027, .008)]
    for k in range(34):
        a, r = k * .5, .105 + .0005 * k
        line.append((.19 + r * math.cos(math.pi + a), .10 + r * .92 * math.sin(math.pi + a) * -1, .008 + .0042 * (k * .5 / 6.28)))
    m.hose("plastic", "#3f9a5c", curved([Vector(p) for p in line], 2), .0072, 8)


def bunting(m):
    """Little flags along the front of the tree house."""
    a, b = Vector((X(.80), Y(1.905), 1.165)), Vector((X(2.14), Y(1.905), 1.165))
    dip = lambda t: a.lerp(b, t) - Vector((0, 0, .040 * (1 - (4 * t % 2 - 1) ** 2)))
    m.hose("wood", "#efe9da", [dip(k / 24) for k in range(25)], .0018, 5)
    for k in range(12):
        p, q = dip((k + .12) / 12), dip((k + .88) / 12)
        foot = (p + q) / 2 - Vector((0, .010, .072))
        m.sheet("cloth", ("#d9463a", "#f0b52c", "#3f7fbf", "#5fa35a", "#f4f1e8", "#e07fa8")[k % 6], [p, foot, q])


def scenery():
    patio()
    start_line()
    fences()
    hedges()
    goal()
    nest_walls()
    pond()
    crossings()
    trampoline()
    slide()
    netting()
    m = Maker("Scenery", None)
    bunting(m)
    for x, y, r in ((8.55, 6.58, .105), (8.60, 5.78, .085), (6.42, 5.73, .070), (8.36, 6.65, .060)):
        flowerpot(m, X(x), Y(y), .08, r)
    with m.moved((0, 0, .08)):
        watering_can(m, 7.50, 5.76, 2.8)
    spade_and_bucket(m, 4.62, 3.62, .9)
    gnome(m, 4.30, 2.86, 2.9)
    snail(m, 5.95, 5.55, 0, .3)
    for x, y, n in ((1.75, 2.15, 6), (5.92, 1.62, 5), (7.05, 3.25, 4), (4.95, 3.75, 4)):
        mushrooms(m, x, y, n)
