"""The snake's tank, which the road runs through: src/bedroom/snake-view.ts draws the snake. A glass tank with a black plastic frame stands on the carpet,
an end taken out at each side, and the bark it is floored with has spilled out of both. A heat lamp, a cork log to hide in, a bowl and a plant or two."""
import math
import random

import bmesh
from mathutils import Vector

import making
from making import FRONT, U, linear, toned
from pieces import MID, data, grid, model, mixed, on, plan, sculpt

making.FINISHES.update({
    "bark": dict(tex="bark", tile=.4, uv="own", relief=1, rough=.95),
    "glint pane": dict(rough=.05, clear=.17, shiny=.9),
    "glint streak": dict(rough=.10, clear=.40, shiny=.6),
})
BLACK = "#1b1c20"


@model("Snake tank")
def tank(m, s, w, d, h):
    m, pick = plan("Snake tank"), random.Random(41)
    t = data["hazards"]["snake"]["tank"]
    x0, x1, y0, y1 = t["x0"] * U + MID[0], t["x1"] * U + MID[0], t["y0"] * U + MID[1], t["y1"] * U + MID[1]
    lane, door, lamp_at = data["hazards"]["snake"]["lane"] * U + MID[1], .21, (x0 + .52, y0 + .10)
    # The bark: a bed of it to the glass, thinner down the road, and ragged where it has been dragged out over the carpet.
    nx, ny, spill = 60, 18, .34
    rows, tints = [], []
    for i in range(nx + 1):
        x = x0 - spill + (x1 - x0 + 2 * spill) * i / nx
        out = max(0, x0 + .01 - x, x - x1 + .01)                        # how far past the door
        wide = 1 if not out else max(.03, max(0, 1 - (out / spill) ** 2.4) ** .6) * (.80 + .10 * math.sin(x * 41) + .06 * math.sin(x * 97 + 1))
        row = []
        for k in range(ny + 1):
            v = k / ny * 2 - 1
            half = (door if out else (y1 - y0) / 2 - .012)
            y = (lane if out else (y0 + y1) / 2) + v * half * wide
            off = max(0, abs(y - lane) - .15)
            z = .0016 + (0 if out else min(.012, off * .22)) + .0007 * math.sin(x * 47) * math.sin(y * 53)
            row.append((on(x, y, z), (x + .03 * math.sin(y * 9), y)))
        rows.append(row)
    bed = grid(m, "bark", "#ffffff", rows)
    tint, verts = bed.data.color_attributes["Tint"].data, bed.data.vertices
    for loop in bed.data.loops:                                         # worn paler down the middle, and warm under the lamp
        co = verts[loop.vertex_index].co
        x, y = co.x, -co.y
        warm = math.exp(-((x - lamp_at[0]) ** 2 + (y - lamp_at[1] - .06) ** 2) / .17 ** 2)
        k = .74 + .7 * warm
        tint[loop.index].color = (min(1, k * (1 + .25 * warm)), min(1, k), min(1, k * (1 - .35 * warm)), 1)
    # Where the cars go it has been ground to crumbs, finer and paler, with the big pieces pushed to the sides; and there are arrows on it.
    n, rows = 110, []
    for i in range(n + 1):
        x = x0 - .20 + (x1 - x0 + .40) * i / n
        end = min(1, min(i, n - i) / 9)
        half = lambda k: (.145 + .014 * math.sin(x * 31 + k * 2) + .010 * math.sin(x * 83 + k)) * (.25 + .75 * end ** .5)
        rows.append([(on(x, lane + v * half(v > 0), .0030 + .0012 * (1 - v * v)), (x * 2.7, (lane + v * .15) * 2.7)) for v in (-1, -.8, -.4, 0, .4, .8, 1)])
    worn = grid(m, "bark", "#ffffff", rows)
    tint, verts = worn.data.color_attributes["Tint"].data, worn.data.vertices
    for loop in worn.data.loops:
        co = verts[loop.vertex_index].co
        off, warm = abs(-co.y - lane) / .15, math.exp(-((co.x - lamp_at[0]) ** 2 + (-co.y - lamp_at[1] - .06) ** 2) / .17 ** 2)
        ink = mixed("#fff0d8", "#c9b596", max(0, off - .45) / .55)
        tint[loop.index].color = (*(min(1, c * (1 + .5 * warm)) for c in linear(ink)), 1)
    for ax in (x0 + .40, x0 + 1.02):
        tip, strip = ax + .062, lambda p, q, z: m.box("tape", "#f4ecd8", (math.dist(p, q), .0155, .0004), on((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z), 0, turn=(0, 0, math.atan2(p[1] - q[1], q[0] - p[0])))
        strip((ax - .055, lane), (tip - .008, lane), .0048)
        for e in (-1, 1):
            strip((tip - .057, lane + e * .051), (tip + .002, lane - e * .004), .0052 + .0003 * e)
    inks = ["#6b452b", "#8f6440", "#57371f", "#a1754c", "#7d5434"]
    def chip(x, y, z, size=1.0):
        long, wide, thick = pick.uniform(.010, .024) * size, pick.uniform(.006, .012) * size, pick.uniform(.002, .004) * size
        shape = [(long * (a + pick.uniform(-.12, .12)), wide * (b + pick.uniform(-.14, .14))) for a, b in ((-.5, -.35), (-.1, -.5), (.45, -.4), (.5, .2), (.15, .5), (-.42, .42))]
        m.cut("matte", toned(pick.choice(inks), pick.uniform(.85, 1.15)), shape, thick, on(x, y, z), (pick.uniform(-.3, .3), pick.uniform(-.3, .3), pick.uniform(0, 6.28)))
    for _ in range(230):                                                # loose pieces: banked against the glass, and flung out over the carpet
        if pick.random() < .55:
            side = pick.choice((-1, 1))
            chip(pick.uniform(x0 + .03, x1 - .03), (y1 - .02 if side > 0 else y0 + .02) - side * abs(pick.gauss(0, .035)), .010)
        else:
            end = pick.choice((-1, 1))
            far = abs(pick.gauss(0, .24)) + .02
            chip((x0 - far) if end < 0 else (x1 + far), lane + pick.gauss(0, .11 + .1 * far), .0012, .9)
    # The frame: a rim along the bottom of both long sides, all round the top, and round each way in.
    rim = lambda ax, ay, bx, by, z, high, soft=.004: m.box("satin", BLACK, (bx - ax, by - ay, high), on((ax + bx) / 2, (ay + by) / 2, z), soft, steps=2)
    for a, b in ((y0 - .006, y0 + .018), (y1 - .018, y1 + .006)):
        rim(x0 - .006, a, x1 + .006, b, 0, .034)
        rim(x0 - .006, a, x1 + .006, b, h - .026, .026)
    for x in (x0, x1 - .018):
        rim(x - .003, y0, x + .021, y1, h - .026, .026)
        for a, b in ((y0, lane - door), (lane + door, y1)):
            rim(x - .003, a, x + .021, b, 0, .034)
        for y in (lane - door - .008, lane + door - .006):              # the runners the end panes slid in
            rim(x + .001, y, x + .017, y + .014, .02, h - .04, .002)
        for y in (y0 + .004, y1 - .016):                                # silicone down the corners
            m.box("satin", "#26282e", (.010, .010, h - .05), on(x + .009, y + .006, .03), .002)
    # Glass, and what shines on it. The panes at the ends are only at their sides.
    pane = lambda ax, ay, bx, by: grid(m, "glint pane", "#d6ebe6", [[(on(ax, ay, z), (0, 0)) for z in (.03, h - .02)], [(on(bx, by, z), (0, 0)) for z in (.03, h - .02)]], tile=1)
    pane(x0 + .01, y1 - .006, x1 - .01, y1 - .006)
    pane(x1 - .01, y0 + .01, x0 + .01, y0 + .01)
    for x in (x0 + .008, x1 - .008):
        for a, b in ((y0 + .01, lane - door), (lane + door, y1 - .01)):
            pane(x, b, x, a)
    def streak(at, wide, lean=.16, z0=.05, z1=h - .04):
        front = y1 - .0045
        grid(m, "glint streak", "#f6fbff", [[(on(at + lean * (z - z0), front, z), (0, 0)) for z in (z0, z1)], [(on(at + wide + lean * (z - z0), front, z), (0, 0)) for z in (z0, z1)]], tile=1)
    for at, wide in ((x0 + .30, .07), (x0 + .40, .018), (x0 + .90, .10), (x0 + 1.03, .016)):
        streak(at, wide)
    for y, a, b in ((y1 - .006, x0 + .01, x1 - .01), (y0 + .010, x0 + .01, x1 - .01)):                # its edge, green as thick glass is
        m.box("lit", "#7fc9ae", (b - a, .0034, .0025), on((a + b) / 2, y, h + .0002), 0)
    # The heat lamp, clamped to the back rim over one end, and its lead.
    lx, ly = lamp_at
    top = Vector(on(lx, ly, h + .02))
    m.turned("alloy", "#c9cdd3", [(.020, .085), (.030, .075), (.056, .030), (.074, 0), (.076, .002), (.060, .034), (.034, .080), (.022, .092), (.012, .096), (0, .097)], top, (.22, 0, 0), sides=32)
    m.turned("lit", "#ffb060", [(0, .004), (.05, .008), (.058, .03), (.03, .06), (0, .06)], top, (.22, 0, 0), sides=20)
    m.turned("satin", BLACK, [(.014, .09), (.017, .10), (.017, .135), (.010, .145), (0, .146)], top, (.22, 0, 0), sides=16)
    m.box("alloy", "#9aa0a8", (.03, .05, .012), on(lx, y0 + .012, h), .002)
    m.hose("matte", BLACK, [on(lx, ly - .03, h + .16), on(lx + .02, y0 - .02, h + .14), on(lx + .06, y0 - .035, .16), on(lx + .10, y0 - .035, .01), on(lx + .30, y0 - .032, .006), on(x1 + .02, y0 - .034, .006)], .0032, sides=6)
    # In the corners, out of everyone's way: half a cork log, a stone bowl of water, and two plastic plants.
    hx, hy, rows = x1 - .085, y1 - .070, []
    for i in range(13):
        u = i / 12
        row = []
        for k in range(17):
            a = math.pi * k / 16
            r = .040 * (1 + .10 * math.sin(a * 7 + u * 9) * math.sin(u * 17 + a * 3) + .05 * math.sin(a * 13 + 4 * u))
            row.append((on(hx - .055 + .11 * u + .004 * math.sin(a * 5), hy + r * math.cos(a), r * math.sin(a) * 1.05), (u * .11, a * .04)))
        rows.append(row)
    grid(m, "bark", "#d8b996", rows, tints=[mixed("#cfa987", "#f0d8bd", .5 + .5 * math.sin(i * 2.3)) for i in range(12)])
    grid(m, "matte", "#1c130d", [[(q + Vector((0, 0, 0)) if False else (Vector(p) - Vector(on(hx, hy, 0))) * .86 + Vector(on(hx, hy, 0)), uv) for p, uv in row] for row in rows], flip=True, tile=1)
    bx, by = x0 + .075, y0 + .070
    sculpt(m, "matte", [(on(bx, by, .010), (.050, .042, .020)), (on(bx + .02, by, .012), (.036, .040, .018))], fine=.004, smooth=4, faces=700, paint=lambda p: mixed("#6d6a66", "#99948c", .5 + .5 * math.sin(p.x * 90) * math.sin(p.y * 110 + p.z * 60)))
    m.turned("liquid", "#9fc4c9", [(0, 0), (.034, 0)], on(bx + .006, by, .0285), sides=24)
    m.hose("matte", "#8b867d", [on(bx + .006 + .036 * math.cos(a), by + .034 * math.sin(a), .0285) for a in (k * math.pi / 12 for k in range(24))], .0055, sides=6, closed=True)
    for px, py, seed, green in ((x0 + .055, y1 - .055, 3, "#5d8f4a"), (x1 - .055, y0 + .055, 8, "#3f7a55")):
        leaf = random.Random(seed)
        for k in range(15):
            a, long, high = k * 2.4 + leaf.uniform(-.3, .3), leaf.uniform(.05, .105), leaf.uniform(.05, .17)
            bend = []
            for i in range(6):
                u = i / 5
                r = long * u
                wide = .013 * math.sin(math.pi * min(1, .12 + u * .88)) ** .8 + .0006
                c = Vector(on(px + r * math.cos(a) * .72, py + r * math.sin(a) * .72, .008 + high * math.sin(u * 2.1) * (.5 + .5 * u)))
                side = Vector((math.sin(a), math.cos(a), 0)) * wide
                bend.append([(c - side, (0, u)), (c + Vector((0, 0, -.003)), (.5, u)), (c + side, (1, u))])
            for flip in (False, True):
                grid(m, "satin", toned(green, leaf.uniform(.8, 1.2)), bend, tile=1, flip=flip)
    # Its name, on tape along the front, a thermometer stuck to the glass, and what everybody does not do.
    m.box("tape", "#efe6c8", (.16, .0008, .020), on(x0 + .60, y1 + .0068, h - .023), 0)
    m.text("satin", "#2b2c33", "NOODLE", .0125, on(x0 + .60, y1 + .0078, h - .013), FRONT, wide=.13)
    m.box("card", "#f4f1ea", (.018, .0008, .11), on(x1 - .09, y1 - .003, .09), .0002)
    for k in range(6):
        m.box("matte", ("#3fa7d6", "#49b58c", "#8dbf45", "#e3b23c", "#e8793f", "#c7432f")[k], (.012, .0008, .014), on(x1 - .09, y1 - .002, .096 + k * .017), 0)
    m.box("card", "#e3c15a", (.085, .0008, .055), on(x0 + .20, y1 - .003, .12), .0002, turn=(0, .06, 0))
    m.text("satin", "#2b2c33", "DO NOT", .012, on(x0 + .20, y1 - .0018, .157), (math.pi / 2, .06, 0), wide=.07)
    m.text("satin", "#c7432f", "FEED HER", .012, on(x0 + .20, y1 - .0018, .137), (math.pi / 2, .06, 0), wide=.07)
