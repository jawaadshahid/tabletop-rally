"""The road's tape and its arrows, laid as Home Office's and the Nursery's are (art/nursery/tape.py): lengths pulled off a roll, torn at both
ends, none quite in line, and short ones lapped round a bend. An arrow is three strips. Only the colours are this room's own."""
import math
import random

import bmesh
from mathutils import Vector

from making import U, Maker, linear

FLOOR, RAISED = "#f26a2e", "#f6f1e4"                       # orange on the boards and the rug; white on the desk and the bedside table
ARROW, ARROW_RAISED = "#f6f1e4", "#f26a2e"                 # and the other way round for the arrows
ARROW_CARPET = "#2c3140"                                   # cream is lost on a pale carpet: there the arrows are dark
WIDE, ARROW_WIDE = 6.5 * U, 8.5 * U


RUG = None                                                 # x0, y0, x1, y1 on the plan, in metres: build_bedroom_art.py says where


def on_rug(p):
    """The rug is thicker than the tape is. `p` is in Blender's metres."""
    x, y = p.x + 4.2, 3.2 - p.y
    return p.z < .02 and RUG is not None and RUG[0] < x < RUG[2] and RUG[1] < y < RUG[3]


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

    # Arrows: on the level only, not on the keys, in the spilt drink or on the bed, where nothing would stay stuck.
    keys, bed = data["hazards"]["keyboard"], data["hazards"]["bed"]
    wet = [(sum(p[0] for p in s["p"]) / len(s["p"]), sum(p[1] for p in s["p"]) / len(s["p"])) for s in data["shapes"] if s["n"] == "sticky"]
    tank = data["hazards"]["snake"]["tank"]              # the bark in it hides the floor: tank.py lays its own
    line = data["track"]["start"]
    line = (line["x"], line["y"]) if isinstance(line, dict) else line
    for i in range(13, n, 26):
        x, y, z = points[i]
        if math.hypot(x - line[0], y - line[1]) < 150:             # the finish line says enough by itself
            continue
        if z < 20 and tank["x0"] - 190 < x < tank["x1"] + 190 and tank["y0"] < y < tank["y1"]:
            continue
        if not all(abs(points[(i + d) % n][2] - z) < .5 for d in (-3, -2, -1, 1, 2, 3)) \
                or z > 20 and keys["x0"] - 30 < x < keys["x1"] + 30 and keys["y0"] - 60 < y < keys["y1"] + 60 \
                or z > 20 and bed["x0"] < x < bed["x1"] and bed["y0"] < y < bed["y1"] or any(math.hypot(x - a, y - b) < 150 for a, b in wet):
            continue
        a, tip = metres(place(i - 1, 0)), metres(place(i + 2, 0))
        way = (tip - a).normalized()
        across, g, ink = Vector((-way.y, way.x, 0)), group_at(x, y, z), ARROW_RAISED if z > 20 else ARROW if on_rug(tip) else ARROW_CARPET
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
