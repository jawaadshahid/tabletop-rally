"""The road's marks: the chequered line, and tape and arrows laid as Home Office's and the Bedroom's are (art/bedroom/tape.py): lengths
pulled off a roll, torn at both ends, none quite in line, and short ones lapped round a bend. An arrow is three strips. On a shop
floor the tape is the yellow that marks a gangway."""
import math
import random

import bmesh
from mathutils import Vector

from pieces import data
from making import U, Maker, linear, toned

FLOOR, RAISED = "#f7d417", "#f6f1e4"                       # yellow on the shop floor; white on what stands on it
ARROW, ARROW_RAISED = "#1f5fae", "#d5402a"                 # blue arrows on the floor, red ones higher up
WIDE, ARROW_WIDE = 6.5 * U, 8.5 * U


def lay(data, group_at):
    """`group_at(x, y, z)` is the group that fades with what is there, in the game's units."""
    points, edges, kinds = data["track"]["points"], data["edges"], data["kinds"]
    n, pick, strips = len(points), random.Random(5), {}
    metres = lambda p: Vector((p[0] * U, -p[1] * U, p[2] * U))

    def place(i, side):
        (x, y, z), a, b = points[i % n], points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        return x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side, z

    def strip(g, colour, a, b, wide, up):
        """One length: straight, with ragged ends."""
        way = (b - a).normalized()
        side, along = Vector((-way.y, way.x, 0)), pick.random()
        if g not in strips:
            bm = bmesh.new()
            strips[g] = bm, bm.loops.layers.uv.new("UVMap"), []
        bm, layer, tints = strips[g]
        teeth, slant, rim = 7, pick.uniform(-.0022, .0022), []
        for end, sign in ((a, -1), (b, 1)):
            for k in range(teeth + 1):
                t = (k / teeth - .5) * -sign
                rag = sign * (slant * t * 2 + pick.uniform(-.0007, .0009) * (1.6 if k % 2 else 1))
                rim.append(bm.verts.new(end + side * wide * t + way * rag + Vector((0, 0, .0009 + up))))
        f = bm.faces.new(rim)
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        for loop in f.loops:
            p = loop.vert.co - a
            loop[layer].uv = along + p.dot(way) / .3, (p.dot(side) + wide / 2) / .3 + along
        tints.append([c * pick.uniform(.93, 1.02) for c in linear(colour)])

    def run_of(g, colour, line):
        """Tape does not bend: round a corner it goes down in short lengths, each lapping over the last."""
        kept = [line[0]]
        for p in line[1:]:
            if (p - kept[-1]).length > .012:
                kept.append(p)
        line = kept
        if len(line) < 2 or max((a - line[0]).length for a in line) < .09:
            return
        for _ in range(2):                                 # the edge's own points are far apart where it bends
            soft = [line[0]]
            for a, b, c in zip(line, line[1:], line[2:]):
                soft += [b.lerp(a, .25), b.lerp(c, .25)] if (b - a).angle(c - b, 0) < 1.05 else [b]
            line = soft + [line[-1]]
        start = k = 0
        while start < len(line) - 1:
            stop = start + 1
            while stop + 1 < len(line):
                a, b = line[start], line[stop + 1]
                chord = (b - a).normalized()
                off = max(((p - a) - chord * (p - a).dot(chord)).length for p in line[start:stop + 2])
                if off > .0011 or (b - a).length > .34:
                    break
                stop += 1
            a, b = line[start], line[stop]
            way = (b - a).normalized()
            jog = Vector((-way.y, way.x, 0)) * pick.uniform(-.0007, .0007)
            strip(g, colour, a - way * .007 + jog, b + way * .007 + jog * -1, WIDE, (0, .0003)[k % 2])
            start, k = stop, k + 1

    level = lambda i: all(abs(points[(i + d) % n][2] - points[i % n][2]) < .5 for d in (-1, 1))
    for side, at in ((-1, 0), (1, 1)):
        taped = lambda i: kinds[i % n][at] == "T" and level(i)
        first = next(i for i in range(n) if not taped(i))  # so that no length is cut where the lap begins
        i = first
        while i < first + n:
            if not taped(i):
                i += 1
                continue
            run = [i]
            while taped(run[-1] + 1) and abs(points[(run[-1] + 1) % n][2] - points[i % n][2]) < 1:
                run.append(run[-1] + 1)
            i = run[-1] + 1
            x, y, z = points[run[len(run) // 2] % n]
            # On the inside of a turn tighter than the road is wide the edge doubles back on itself: tape is laid across the fold, not round it.
            spots, ways = [metres(place(k, side * (edges[k % n] - 3.25))) for k in run], [Vector(points[(k + 1) % n]) - Vector(points[(k - 1) % n]) for k in run]
            laid = [spots[0]]
            for spot, way in zip(spots[1:], ways[1:]):
                step = spot - laid[-1]
                if step.x * way.x - step.y * way.y > .5 * step.length * math.hypot(way.x, way.y):     # metres are y up, the plan y down
                    laid.append(spot)
            run_of(group_at(x, y, z), RAISED if z > 20 else FLOOR, laid)

    # Arrows: on the level only, and not on the belt, the lids or the spilt milk, where nothing would stay stuck.
    bare = [s for s in data["track"]["surfaces"] if s["kind"] in ("belt", "lid", "milk", "sticky", "scanner")]

    def is_bare(x, y, z):
        for s in bare:
            t = s["tris"]
            for k in range(0, len(t), 9):
                xs, ys = t[k:k + 9:3], t[k + 1:k + 9:3]
                if min(xs) - 40 < x < max(xs) + 40 and min(ys) - 40 < y < max(ys) + 40 and abs(t[k + 2] - z) < 12:
                    return True
        return False
    for i in range(13, n, 26):
        x, y, z = points[i]
        if not all(abs(points[(i + d) % n][2] - z) < .5 for d in (-3, -2, -1, 1, 2, 3)) or is_bare(x, y, z):
            continue
        a, tip = metres(place(i - 1, 0)), metres(place(i + 2, 0))
        way = (tip - a).normalized()
        across, g, ink = Vector((-way.y, way.x, 0)), group_at(x, y, z), ARROW_RAISED if z > 20 else ARROW
        point = lambda back, aside: tip - way * back * U + across * aside * U
        strip(g, ink, point(58, 0), point(5, 0), ARROW_WIDE, .0003)
        for k, aside in enumerate((-1, 1)):
            strip(g, ink, point(31, aside * 28), point(-1, -aside * 2.5), ARROW_WIDE, .0006 + .0003 * k)

    for g, (bm, _, tints) in strips.items():
        obj = Maker("Road tape", g).add(bm, "tape", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
        obj["lies"] = True
        tint = obj.data.color_attributes["Tint"].data
        for p, c in zip(obj.data.polygons, tints):
            for k in p.loop_indices:
                tint[k].color = (*c, 1)


def road_marks():
    """The start line: three rows of squares and a white edge along each side, torn off the roll at both ends. Then the tape."""
    start = data["track"]["start"]
    way, square = round(math.cos(start["heading"])), 17
    line = start["x"] + way * .25 / U
    m, pick = Maker("Start", ""), random.Random(3)
    left, right, z = start["y"] - 8 * square, start["y"] + 8 * square, start.get("z", 0) + .7
    torn = {end: [pick.uniform(-2.2, 2.2) for _ in range(23)] for end in (left, right)}

    def rag(end, x):
        t = max(0, min(21.999, (abs(x - line) + 5) / (3 * square + 10) * 22))
        return torn[end][int(t)] * (1 - t % 1) + torn[end][int(t) + 1] * (t % 1)

    def piece(colour, xa, ya, xb, yb):
        xa, xb = sorted((xa, xb))
        steps = [xa + (xb - xa) * i / 7 for i in range(8)]
        low = [(x, ya + rag(ya, x)) for x in steps] if ya == left else [(xa, ya), (xb, ya)]
        far = [(x, yb + rag(yb, x)) for x in reversed(steps)] if yb == right else [(xb, yb), (xa, yb)]
        m.sheet("card", colour, [(x * U, -y * U, z * U) for x, y in low + far])["lies"] = True
    for row in range(3):
        for k in range(-8, 8):
            ink = [c * pick.uniform(.97, 1.03) for c in toned("#2b2c33" if (row + k) % 2 else "#f7f4ec")]
            piece(ink, line + way * row * square, start["y"] + k * square, line + way * (row + 1) * square, start["y"] + (k + 1) * square)
    for xa in (line - way * 5, line + way * 3 * square):
        piece("#f7f4ec", xa, left, xa + way * 5, right)
    roofs = [s for s in data["shapes"] if s.get("roof") and s["k"] == "box"]
    lay(data, lambda x, y, z: next((r["g"] for r in roofs if r.get("g") and abs(r["x"] - x) < r["halfX"] and abs(r["y"] - y) < r["halfY"] and abs(r["z1"] - z) < 30), ""))
