"""The road's tape and its arrows, laid as Home Office's are (art/office/build_office_art.py): lengths pulled off a roll, torn at both ends,
none quite in line, and short ones lapped round a bend. An arrow is three strips. Only the colours are this room's own."""
import math
import random

import bmesh
from mathutils import Vector

from making import U, Maker, linear

FLOOR, RAISED = "#d4587a", "#fbf3e2"                       # raspberry on the boards; cream on the painted furniture
ARROW, ARROW_RAISED, CUT = "#1f8f8a", "#f4c23c", "#f2c935"  # teal; yellow; and the small yellow ones that lead into the shortcut
WIDE, ARROW_WIDE = 6.5 * U, 8.5 * U


def on_rug(p):
    """The rugs, the foam tiles and the drawings on them are thicker than the tape is. `p` is in Blender's metres."""
    x, y = p.x + 4.1, 3.15 - p.y
    return p.z < .02 and (math.hypot(x - 4.6, y - 4.65) < .805 or .975 < x < 2.025 and 3.615 < y < 4.865 or 5.27 < x < 6.24 and 2.49 < y < 3.46)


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
                rim.append(bm.verts.new(end + side * wide * t + way * rag + Vector((0, 0, .0009 + up + (.0014 if on_rug(end) else 0)))))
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
                if off > .0011 or (b - a).length > .34 or on_rug(a) != on_rug(b):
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
            run_of(group_at(x, y, z), RAISED if z > 20 else FLOOR, [metres(place(k, side * (edges[k % n] - 3.25))) for k in run])

    # Arrows: not over studs, in the balls, on the cream or where the road tips.
    studs, pit = data["hazards"]["studs"], data["hazards"]["pit"]
    wet = [(sum(p[0] for p in s["p"]) / len(s["p"]), sum(p[1] for p in s["p"]) / len(s["p"])) for s in data["shapes"] if s["n"] == "oil"]
    for i in range(13, n, 26):
        x, y, z = points[i]
        if not all(abs(points[(i + d) % n][2] - z) < .5 for d in (-3, -2, -1, 1, 2, 3)) \
                or z > 20 and any(b["x0"] - 30 < x < b["x1"] + 30 and b["y0"] - 30 < y < b["y1"] + 30 for b in studs) \
                or math.hypot(x - pit["x"], y - pit["y"]) < pit["radius"] + 50 or z > 300 and any(math.hypot(x - a, y - b) < 130 for a, b in wet):
            continue
        a, tip = metres(place(i - 1, 0)), metres(place(i + 2, 0))
        way = (tip - a).normalized()
        across, g, ink = Vector((-way.y, way.x, 0)), group_at(x, y, z), ARROW_RAISED if z > 20 else ARROW
        point = lambda back, aside: tip - way * back * U + across * aside * U
        strip(g, ink, point(58, 0), point(5, 0), ARROW_WIDE, .0003)
        for k, aside in enumerate((-1, 1)):
            strip(g, ink, point(31, aside * 28), point(-1, -aside * 2.5), ARROW_WIDE, .0006 + .0003 * k)
    way_in = [metres((*p, 0)) for p in data["shortcut"]["path"]]
    for t in (.12, .62):
        way, tip = (way_in[1] - way_in[0]).normalized(), way_in[0].lerp(way_in[1], t)
        across = Vector((-way.y, way.x, 0))
        for k, aside in enumerate((-1, 1)):
            strip("", CUT, tip - way * 17 * U + across * aside * 16 * U, tip + way * U - across * aside * 1.5 * U, 6 * U, .0003 + .0003 * k)

    for g, (bm, _, tints) in strips.items():
        obj = Maker("Road tape", g).add(bm, "tape", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
        obj["lies"] = True
        tint = obj.data.color_attributes["Tint"].data
        for p, c in zip(obj.data.polygons, tints):
            for k in p.loop_indices:
                tint[k].color = (*c, 1)
