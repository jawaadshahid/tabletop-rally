"""What lies about the Bedroom: on the floor, on the rug, along the walls."""
import math
import random

import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

import making
from making import FRONT, LYING, U, Maker, linear, ring, toned
from pieces import MID, MODELS, OAK, PINE, WHITE, data, grid, model, on, plan, room_kit, mixed, sculpt, where, wrapped, ROOM
import bedding
import furniture

making.FINISHES["wet pile"] = dict(making.FINISHES["pile"], rough=.34, shiny=.75)     # the carpet's own tufts, clumped and shining with an energy drink

pick = random.Random(23)
MODELS.update({"Backpack": room_kit.schoolbag, "Shoe box": room_kit.shoe_box, "Controller": room_kit.controller, "Trainer": room_kit.trainer})


@model("Rug")
def rug(m, s, *_):
    """A thick rug with a bound edge: its pattern is woven in."""
    m = plan("Rug")
    xs, ys = [p[0] * U + MID[0] for p in s["p"]], [p[1] * U + MID[1] for p in s["p"]]
    x0, x1, y0, y1, z = min(xs), max(xs), min(ys), max(ys), .0011
    # In squares, not one piece: a face is left out of the game when nothing can see its middle, and something stands on the middle of a rug.
    nx, ny = round((x1 - x0) / .16), round((y1 - y0) / .16)
    grid(m, "carpet", "#ffffff", [[(on(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z), (x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny)) for j in range(ny + 1)] for i in range(nx + 1)])
    edge = [on(x, y, z + .0005) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    m.hose("cloth", "#2b3a5c", edge, .006, sides=6, closed=True, flat=.5)


@model("Beanbag")
def beanbag(m, s, w, d, h):
    """Corduroy, sat in and never plumped up again: a hollow where somebody was, and a seam round it."""
    r, n, rows = w / 2, 40, []
    for i in range(15):
        v = i / 14
        row = []
        for k in range(n + 1):
            a = 2 * math.pi * k / n
            lobes = 1 + .05 * math.sin(a * 3 + .6) + .03 * math.sin(a * 5 + 2)
            # From its foot, out to its widest and in over the top, where it is dished.
            out = r * lobes * (math.sin(math.pi * min(1, v * 1.08) * .5 + .12) if v < .55 else math.cos((v - .55) / .45 * math.pi / 2) ** .8 * 1.0)
            up = h * (.9 * (1 - (1 - min(1, v / .55)) ** 2.2) if v < .55 else .9 + .1 * math.sin((v - .55) / .45 * math.pi / 2) - .26 * ((v - .55) / .45) ** 2.4)
            row.append(((out * math.cos(a) + .03 * (1 - v), out * math.sin(a), max(.004, up)), (a * r, v * h * 1.6)))
        rows.append(row)
    grid(m, "cord", "#d9a441", rows)
    m.hose("cord", "#b98a2f", [(p[0][0] * 1.005, p[0][1] * 1.005, p[0][2] + .002) for p in rows[7][:-1]], .008, sides=6, closed=True)


@model("sticky")
def puddle(m, s, *_):
    """What ran out of the can has gone into the carpet. It is the floor's own pile, dyed: brightest and still wet in the middle, where cars stick in it; a dark tide line where it stopped;
    and past that it has crept on from tuft to tuft and faded. Nothing of it stands on top but some froth by the can."""
    m = Maker("Spilt drink", "")
    spots = [(p[0] * U + MID[0], p[1] * U + MID[1]) for p in s["p"]]
    cx, cy = sum(p[0] for p in spots) / len(spots), sum(p[1] for p in spots) / len(spots)
    line = making.curved([Vector((*p, 0)) for p in [*spots, spots[0]]], 6)[:-1]
    around = sorted((math.atan2(p.y - cy, p.x - cx), math.hypot(p.x - cx, p.y - cy)) for p in line)
    angles, reaches = [a for a, _ in around], [r for _, r in around]
    reach = lambda a: float(np.interp(a, angles, reaches, period=2 * math.pi))
    can = next(q for q in data["shapes"] if q["n"] == "Spilt can")
    mouth = (can["x"] * U + MID[0] + can["halfX"] * U * math.cos(can["heading"]), can["y"] * U + MID[1] + can["halfX"] * U * math.sin(can["heading"]))
    away, off = math.atan2(mouth[1] - cy, mouth[0] - cx), math.hypot(mouth[0] - cx, mouth[1] - cy)
    wide = lambda a: max(reach(a) * 1.62, (off + .05) * math.exp(-(((a - away + math.pi) % (2 * math.pi) - math.pi) / .30) ** 4))      # as far as the can
    floor = furniture.carpet_tone()
    lively = lambda x, y, size, seed=0.0: noise.fractal(Vector((x / size, y / size, seed)), 1, 2, 4)
    green, deep, tide, faint = (linear(c) for c in ("#98a63f", "#6c7831", "#4f522b", "#8a8468"))
    mix = lambda a, b, t: tuple(p + (q - p) * max(0, min(1, t)) for p, q in zip(a, b))
    step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (v - a) / (b - a))))

    def soaked(x, y):
        """How far in it a spot is, 1 at its edge; that edge is as ragged as tufts make it. By the can's mouth it is always wet."""
        a, r = math.atan2(y - cy, x - cx), math.hypot(x - cx, y - cy)
        f = r / reach(a) + .13 * lively(x, y, .055) + .05 * lively(x, y, .014, 3)
        t = max(0, min(1, ((x - cx) * (mouth[0] - cx) + (y - cy) * (mouth[1] - cy)) / ((mouth[0] - cx) ** 2 + (mouth[1] - cy) ** 2)))
        run = math.hypot(x - cx - (mouth[0] - cx) * t, y - cy - (mouth[1] - cy) * t) / .026 / (1 - .35 * t) * (1 + .5 * lively(x, y, .045, 11))
        return min(f, run * .8 + .1 * lively(x, y, .03, 5))

    def tone(x, y):
        f, was = soaked(x, y), floor(x, y)
        if f >= 1.42:
            return was
        wet = mix(green, deep, .5 + .9 * lively(x, y, .06, 9))                      # not one green: more of it where it stood longer
        wet = mix(wet, deep, .55 * step(.55, .95, f))
        c = mix(wet, tide, .85 * math.exp(-((f - 1.0) / .055) ** 2))
        if f > 1.0:
            c = mix(c, mix(was, faint, .75), step(1.02, 1.12, f))
            c = mix(c, was, step(1.14, 1.42, f))
        return mix(was, c, .80 - .16 * step(.3, 1.0, f))

    def patch(material, out, lift, n, around_, keep=None):
        rows = [[(lambda x, y: (on(x - MID[0], y - MID[1], lift), (x, y)))(cx + math.cos(a) * wide(a) * out * i / n, cy + math.sin(a) * wide(a) * out * i / n) for a in (k * 2 * math.pi / around_ for k in range(around_ + 1))] for i in range(1, n + 1)]
        rows.insert(0, [(on(cx - MID[0] + math.cos(a) * .001, cy - MID[1] + math.sin(a) * .001, lift), (cx, cy)) for a in (k * 2 * math.pi / around_ for k in range(around_ + 1))])
        sheet = grid(m, material, "#ffffff", rows, flip=True)
        co, tint = sheet.data.vertices, sheet.data.color_attributes["Tint"].data
        shade = [tone(v.co.x + MID[0], MID[1] - v.co.y) for v in co]
        for loop in sheet.data.loops:
            tint[loop.index].color = (*shade[loop.vertex_index], 1)
        return sheet, soaked
    patch("pile", 1.0, .0008, 46, 150)
    # Where it is still wet the tufts shine: the same sheet again a hair higher, only where it is soaked through.
    wet, _ = patch("wet pile", .9, .0014, 34, 130)
    bm = bmesh.new()
    bm.from_mesh(wet.data)
    dry = [f for f in bm.faces if (lambda c: soaked(c.x + MID[0], MID[1] - c.y))(f.calc_center_median()) > .86]
    bmesh.ops.delete(bm, geom=dry, context="FACES")
    bm.to_mesh(wet.data)
    bm.free()
    fizz = random.Random(9)                                             # froth, where it is still coming out
    for _ in range(46):
        a, r, size = fizz.uniform(0, 6.28), abs(fizz.gauss(0, .020)), fizz.uniform(.0010, .0026)
        m.turned("liquid", "#e9efbe", [(size, 0), (size * .8, size * .5), (0, size * .75)], on(mouth[0] - MID[0] + (cx - mouth[0]) * .10 + r * math.cos(a), mouth[1] - MID[1] + (cy - mouth[1]) * .10 + r * math.sin(a), .0016), sides=8)


@model("Spilt can")
def spilt_can(m, s, w, d, h):
    """Lying on its side with its mouth to the pool."""
    with m.moved((w / 2, 0, h / 2), 0, 0, 0):
        pass
    r, long = h / 2, w
    m.turned("alloy", "#1c1e22", [(0, 0), (r * .8, 0), (r, .008), (r, long - .012), (r * .84, long - .002), (r * .8, long), (0, long - .004)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=28)
    for t in (.24, .78):
        m.turned("alloy", "#b7d334", [(r + .0003, 0), (r + .0003, long * .07)], (-long / 2 + long * t, 0, r), (0, math.pi / 2, 0), sides=28)
    m.text("satin", "#d9ef5a", "VOLT", .02, (0, 0, h + .0004), wide=long * .5)


@model("Games console")
def console(m, s, w, d, h):
    """Left on, on the rug: a white slab with a black band, a disc slot and a light."""
    m.box("plastic", "#eceae4", (w, d, h * .42), (0, 0, 0), .008, steps=2, corner=.02)
    m.box("gloss", "#15161a", (w * .96, d * .94, h * .22), (0, 0, h * .42), .003, corner=.016)
    m.box("plastic", "#eceae4", (w, d, h * .36), (0, 0, h * .64), .008, steps=2, corner=.02)
    m.box("lit", "#6fb8ff", (.05, .004, .004), (-w * .3, -d / 2 - .001, h * .5), .001)
    for i in range(9):                                                  # the vents along its back, a disc slot, and its badge
        m.box("matte", "#3a3c41", (w * .05, d * .16, .0006), (-w * .36 + i * w * .09, d * .36, h), 0)
    m.box("matte", "#3a3c41", (w * .42, .004, .0006), (w * .1, -d * .3, h), 0)
    m.box("alloy", "#b9bdc4", (.03, .03, .0006), (-w * .32, -d * .28, h), 0)
    m.hose("matte", "#17191c", [(-w * .3, d / 2, .006), (-w * .32, d / 2 + .07, .004), (-w * .55, d / 2 + .13, .004), (-w * .95, d / 2 + .08, .004), (-w * 1.25, d / 2 + .16, .004)], .0045, sides=6)


@model("Pizza box")
def pizza_box(m, s, w, d, h):
    """Open on the rug, with two slices left in it and the lid thrown back."""
    card, t = "#c9a777", .004
    m.box("board", card, (w, d, t), (0, 0, 0), .001)
    for x, y, a, b in ((-w / 2 + t / 2, 0, t, d), (w / 2 - t / 2, 0, t, d), (0, -d / 2 + t / 2, w, t), (0, d / 2 - t / 2, w, t)):
        m.box("board", toned(card, .94), (a, b, h), (x, y, 0), .001)
    with m.moved((0, d / 2, h), 0, 0, -1.9):
        m.box("board", toned(card, 1.05), (w, d, t), (0, d / 2, 0), .001)
        m.text("matte", "#c7533f", "PIZZA", .05, (0, d / 2, -.0006), (math.pi, 0, 0), wide=w * .7)
    m.box("card", "#efe6d2", (w - .03, d - .03, .001), (0, 0, t), 0)
    for a in (.4, 1.55):
        tip, wide, long = (0, 0), .11, .14
        outline = [(0, 0)] + [(long * math.cos(a + (k / 6 - .5) * .8), long * math.sin(a + (k / 6 - .5) * .8)) for k in range(7)]
        m.cut("matte", "#e3b354", outline, .008, (-.02, -.02, t + .001), soft=.002)
        m.cut("matte", "#c9442e", [(x * .86, y * .86) for x, y in outline], .003, (-.018, -.018, t + .009), soft=.001)
        for k in range(4):
            q = .05 + .025 * k
            m.turned("matte", "#9c2f25", [(0, 0), (.011, 0), (.011, .002), (0, .003)], (-.018 + q * math.cos(a + (k % 2 - .5) * .35), -.018 + q * math.sin(a + (k % 2 - .5) * .35), t + .012), sides=10)


@model("Hamster cage")
def cage(m, s, w, d, h):
    """A plastic tray of sawdust under a wire top, its door open: the hamster is out in its ball. A wheel, a house and a water bottle."""
    m.box("plastic", "#4fa7c9", (w, d, h * .34), (0, 0, 0), .012, steps=2, corner=.03)
    m.box("matte", "#d9c08f", (w - .03, d - .03, .004), (0, 0, h * .3), 0, corner=.02)
    for i in range(int(w / .022)):                                      # the wires, along and across the top
        x = -w / 2 + .014 + i * .022
        m.rod("alloy", "#d5d9de", (x, -d / 2 + .012, h * .34), (x, -d / 2 + .012, h), .0016, 5)
        m.rod("alloy", "#d5d9de", (x, -d / 2 + .012, h), (x, d / 2 - .012, h), .0016, 5)
    for y in (-d / 2 + .012, d / 2 - .012):
        for z in (h * .34, h * .67, h):
            m.rod("alloy", "#d5d9de", (-w / 2 + .012, y, z), (w / 2 - .012, y, z), .002, 5)
    for i in range(int(d / .022)):
        y = -d / 2 + .014 + i * .022
        m.rod("alloy", "#d5d9de", (w / 2 - .012, y, h * .34), (w / 2 - .012, y, h), .0016, 5)
    m.turned("plastic", "#e8793f", [(.075, 0), (.08, .004), (.08, .05), (.075, .054), (.07, .05), (.07, .004)], (-w * .22, d * .1, h * .62), (math.pi / 2, 0, 0), sides=28)
    m.box("timber", PINE, (.11, .1, .08), (w * .25, d * .12, h * .3), .01, steps=2)
    m.box("matte", "#3a2b22", (.04, .002, .045), (w * .25, d * .12 - .051, h * .3), .01)
    m.turned("glass", "#dff1f7", [(0, 0), (.018, .002), (.018, .1), (.01, .12), (0, .12)], (w * .46, -d * .2, h * .5), (0, .35, 0), sides=14)
    with m.moved((-w / 2 + .1, -d / 2 + .012, h * .36), 0, 0, 0):      # the door, hinged down
        m.box("alloy", "#d5d9de", (.1, .003, .1), (0, -.05, -.02), 0, turn=(1.2, 0, 0))


@model("Guitar amp")
def amp(m, s, w, d, h):
    m.box("satin", "#1b1c1f", (w, d, h), soft=.012, steps=3)
    m.box("cloth", "#8d8676", (w - .05, .004, h - .16), (0, -d / 2 - .001, .03), .002)
    m.box("alloy", "#c8ccd2", (w - .06, .03, .003), (0, -d / 2 + .04, h), .001)
    for i in range(5):
        m.turned("satin", "#101114", [(.012, 0), (.011, .012), (0, .013)], (-w / 2 + .08 + i * .07, -d / 2 + .04, h + .003), sides=14)
    m.box("satin", "#101114", (.14, .03, .02), (0, 0, h), .008, steps=2)


@model("Guitar")
def guitar(m, s, w, d, h):
    """An electric guitar in a stand, by the wall: seen from above, mostly its head and the curve of its body."""
    red = "#c7533f"
    with m.moved((0, 0, .06), 0, 0, -.16):
        body = [(.16 * math.cos(a) * (1 + .22 * math.cos(2 * a) - .1 * math.cos(3 * a)), .2 * math.sin(a) * (1 + .12 * math.cos(2 * a)) + .2) for a in (k * 2 * math.pi / 40 for k in range(40))]
        m.cut("gloss", red, [(y - .2, x) for x, y in body], .04, (0, 0, 0), (math.pi / 2, 0, math.pi / 2), soft=.008, smooth=True)
        m.box("timber", "#3a2b22", (.045, .02, h - .42), (0, .012, .4), .004)
        m.box("timber", "#e3c595", (.07, .016, .17), (0, .012, h - .19), .006, turn=(0, 0, 0))
        for k in range(6):
            m.turned("alloy", "#c8ccd2", [(.006, 0), (.006, .012), (0, .013)], ((k % 2 - .5) * .09, .012, h - .17 + (k // 2) * .05), (0, (k % 2 - .5) * math.pi, 0), sides=8)
        m.box("gloss", "#f1ede2", (.11, .004, .16), (.01, -.022, .2), .002)
        for z in (.2, .29):
            m.box("alloy", "#c8ccd2", (.075, .008, .02), (0, -.026, z), .003)
    m.box("alloy", "#2a2c31", (.3, .26, .012), (0, -.02, 0), .004, corner=.02)


@model("Bookcase")
def bookcase(m, s, w, d, h):
    """Low, under the right wall: two shelves of books and games, and on top a lava lamp and a football trophy."""
    m.box("timber", PINE, (w, d, h), (0, 0, 0), .004)
    m.box("matte", "#3a2b22", (.004, d - .04, h - .05), (-w / 2 - .001, 0, .025), 0)
    for z in (.03, h / 2 + .01):
        with m.moved((-w / 2 + .1, 0, z), math.pi / 2):
            room_kit.book_row(m, d - .08, .16, h / 2 - .05, (5, 17, 2, 33, 21, 9, 28, 14, 36, 7, 19, 30, 11, 25, 3, 22, 38, 16, 1, 27, 12, 34, 8, 20))
    m.turned("alloy", "#b9bdc4", [(0, 0), (.04, 0), (.03, .05), (.022, .06)], (0, d * .3, h), sides=20)
    m.turned("glass", "#8ad0e8", [(.022, .06), (.034, .12), (.03, .2), (.016, .25)], (0, d * .3, h), sides=20)
    m.turned("lit", "#ff7a5a", [(0, .09), (.018, .1), (.02, .13), (.008, .16), (0, .165)], (0, d * .3, h), sides=14)
    m.turned("alloy", "#b9bdc4", [(.016, .25), (.014, .28), (0, .285)], (0, d * .3, h), sides=20)
    m.box("timber", "#3a2b22", (.07, .07, .03), (0, -d * .25, h), .004)
    m.turned("alloy", "#d9b23d", [(.008, 0), (.01, .03), (.03, .09), (.034, .15), (.03, .15), (.024, .1), (0, .09)], (0, -d * .25, h + .03), sides=20)


@model("Laundry basket")
def laundry_basket(m, s, w, d, h):
    """A tall plastic basket with holes, and more in it than it holds."""
    r = w / 2
    m.turned("plastic", "#a8a0c9", [(r * .78, 0), (r * .8, .01), (r, h - .012), (r * 1.02, h - .008), (r * 1.02, h), (r * .96, h), (r * .95, h - .01), (r * .77, .02)], sides=40)
    for z in range(5):
        for k in range(16):
            a = (k + .5 * (z % 2)) * math.pi / 8
            q = r * (.82 + .16 * (.1 + z * .17)) + .0008
            m.box("matte", "#3a3550", (.02, .003, .034), (q * math.cos(a), q * math.sin(a), h * (.12 + z * .16)), .003, turn=(0, 0, a + math.pi / 2))
    for i in range(6):
        bedding.garment(m, pick, (pick.uniform(-.05, .05), pick.uniform(-.05, .05), h - .09 + i * .012), .085, pick.uniform(0, 6.28))


@model("Football")
def football(m, s, w, d, h):
    """White with black patches, a little soft."""
    r = w / 2
    gold = (1 + 5 ** .5) / 2
    spots = [Vector(v).normalized() for v in [(0, a, b * gold) for a in (-1, 1) for b in (-1, 1)] + [(a, b * gold, 0) for a in (-1, 1) for b in (-1, 1)] + [(a * gold, 0, b) for a in (-1, 1) for b in (-1, 1)]]
    paint = lambda p: "#1d1f23" if max((p - Vector((0, 0, r))).normalized().dot(v) for v in spots) > .94 else "#f4f1ea"
    sculpt(m, "satin", [((0, 0, r), (r, r, r * .97))], fine=.012, paint=paint, smooth=2, faces=1600)


@model("Sports bag")
def sports_bag(m, s, w, d, h):
    """A holdall, unzipped, with a towel and a boot coming out of it."""
    navy = "#2f3a52"
    wrapped(m, "cloth", navy, (0, 0, h * .52), (w / 2, d / 2, h * .52), square=.45, n=14)
    m.box("matte", "#17191c", (w * .7, .012, .004), (0, 0, h * 1.03), .001)
    for y in (-1, 1):
        m.hose("cloth", "#e8793f", [(-w * .22, y * d * .2, h * .9), (-w * .14, y * d * .26, h * 1.08), (w * .14, y * d * .26, h * 1.08), (w * .22, y * d * .2, h * .9)], .012, sides=6, flat=.35)
    m.box("knit", "#f1ede2", (.2, .13, .05), (w * .1, -d * .08, h * .98), .02, steps=3, turn=(0, 0, .5))
    m.text("satin", "#f1ede2", "UNITED", .035, (0, -d / 2 + .012, h * .45), (math.pi / 2 - .25, 0, 0), wide=w * .5)


@model("Hoodie")
def hoodie(m, s, w, d, h):
    """Dropped inside out on the floor: body, two sleeves at odd angles and the hood."""
    lilac, dark = "#8a7fb5", "#5f5589"
    line = lambda pts, r0, r1, flat: [((x, y, z), (r0 + (r1 - r0) * i / (len(pts) * 6 - 6), r0 + (r1 - r0) * i / (len(pts) * 6 - 6), (r0 + (r1 - r0) * i / (len(pts) * 6 - 6)) * flat))
        for i, (x, y, z) in enumerate(tuple(p + (q - p) * k / 6 for p, q in zip(a, b)) for a, b in zip(pts, pts[1:]) for k in range(6))]
    blobs = [((x * w * .20, y * d * .32 - d * .04, h * .16), (w * .115, d * .13, h * .26)) for x in (-1, -.35, .35, 1) for y in (-1, -.4, .3, .9)]
    blobs += line([(-w * .20, d * .24, h * .25), (-w * .41, d * .17, h * .24), (-w * .50, -d * .06, h * .16), (-w * .52, -d * .30, h * .16)], .062, .042, .30)
    blobs += line([(w * .20, d * .24, h * .25), (w * .42, d * .28, h * .24), (w * .56, d * .20, h * .16), (w * .62, d * .02, h * .16)], .062, .042, .30)
    blobs += [((w * .15 * math.cos(a), d * .37 + d * .13 * math.sin(a), h * .32 + .008 * math.sin(a)), (.040, .040, .018)) for a in (k * math.pi / 9 for k in range(-1, 11))]        # the hood, lying open
    fold = lambda x, y: math.sin(x * 34 + 2.4 * math.sin(y * 17)) * math.sin(y * 21 + 1.7 * math.sin(x * 13))
    paint = lambda p: mixed(dark, "#a79dd0", max(0, min(1, .52 + .30 * fold(p.x, p.y) + (p.z - h * .4) * 7)))
    body = sculpt(m, "knit", blobs, fine=.0055, smooth=5, faces=3600, paint=paint, tile=.065)
    for v in body.data.vertices:                                        # rucked where it fell
        v.co.z = max(.001, v.co.z + .0062 * fold(v.co.x, v.co.y) * min(1, v.co.z / .02))
    m.turned("matte", "#2f2947", [(0, .0), (w * .10, .0)], (0, d * .375, h * .47), sides=20)
    m.hose("knit", dark, [(x * w * .27, -d * .475 + .006 * math.sin(x * 7), h * .18) for x in (k / 6 - 1 for k in range(13))], .013, sides=6, flat=.5)
    m.hose("knit", dark, [(-w * .13, -d * .30, h * .56), (-w * .08, -d * .13, h * .60), (w * .08, -d * .13, h * .60), (w * .13, -d * .30, h * .56)], .0035, sides=5)
    for e in (-1, 1):
        m.hose("cloth", "#f1ede2", [(e * .030, d * .24, h * .62), (e * .042, d * .14, h * .62), (e * .034 + .012, d * .02, h * .60)], .0038, sides=5)
        m.turned("alloy", "#c8ccd2", [(.0052, 0), (.0052, .012), (0, .013)], (e * .034 + .012, d * .02, h * .57), (1.3, 0, 0), sides=8)


@model("Dumbbell")
def dumbbell(m, s, w, d, h):
    r = h / 2
    m.rod("chrome", "#c8ccd2", (-w / 2 + .03, 0, r), (w / 2 - .03, 0, r), .014, 12)
    for x in (-1, 1):
        for k, (q, t) in enumerate(((r, .034), (r * .84, .026))):
            m.turned("satin", "#2c2f35", [(0, 0), (q * .9, 0), (q, .004), (q, t - .004), (q * .9, t), (0, t)], (x * (w / 2 - .034 * (1 - k * .0) - k * .03) - (t if x > 0 else 0) * 0, 0, r), (0, x * math.pi / 2, 0), sides=6 if k == 0 else 24)


@model("Storage box")
def storage_box(m, s, w, d, h):
    """A clear plastic box with a clip-on lid, for under the bed: what is in it shows through, dimly."""
    m.box("plastic", "#cfd6dc", (w - .02, d - .02, h - .03), (0, 0, 0), .012, steps=2, corner=.03)
    m.box("plastic", "#6f8db8", (w, d, .03), (0, 0, h - .03), .008, steps=2, corner=.035)
    for x in (-1, 1):
        m.box("plastic", "#4d6a95", (.02, .09, .04), (x * (w / 2 - .004), 0, h - .05), .006)


def litter():
    """What a floor has on it when nobody has hoovered for a month: crumbs, wrappers, a receipt, hair ties, a coin or two. None of it
    is in the road, and none of it is anything to a car: it is all too flat to touch."""
    m, pick = plan("Litter"), random.Random(5)
    points, edges = data["track"]["points"], data["edges"]
    boxes = [s for s in data["shapes"] if s["k"] == "box" and s["z0"] < 40 and s["n"] not in ("floor",)]
    def free(x, y):
        ux, uy = (x - MID[0]) / U, (y - MID[1]) / U
        if any(abs(p[2]) < 30 and (p[0] - ux) ** 2 + (p[1] - uy) ** 2 < (edges[i] + 30) ** 2 for i, p in enumerate(points)):
            return False
        for s in boxes:
            cos, sin, dx, dy = math.cos(s["heading"]), math.sin(s["heading"]), ux - s["x"], uy - s["y"]
            if abs(dx * cos + dy * sin) < s["halfX"] + 12 and abs(dy * cos - dx * sin) < s["halfY"] + 12:
                return False
        return True
    made = 0
    for n in range(900):
        x, y = pick.uniform(.15, ROOM[0] - .15), pick.uniform(.15, ROOM[1] - .15)
        if made >= 90 or not free(x, y):
            continue
        made += 1
        which, turn, z = made % 9, pick.uniform(0, math.pi), .0008 + (.0006 if 5.5 < x < 8.2 and 1.6 < y < 4.75 else 0)
        with m.moved(on(x, y, z), turn):
            if which in (0, 5):                                         # crumbs
                for i in range(pick.randrange(4, 9)):
                    m.pebble("matte", pick.choice(["#c99a5b", "#b98452", "#e3cf9f"]), (pick.uniform(.002, .005), pick.uniform(.002, .004), .002), (pick.gauss(0, .02), pick.gauss(0, .02), 0), square=.2, cuts=1)
            elif which == 1:                                            # a sweet wrapper, twisted at both ends
                colour = pick.choice(["#c7533f", "#e3c15a", "#3f8f8a", "#8a7fb5", "#d98aa6"])
                m.box("gloss", colour, (.022, .014, .0012), (0, 0, 0), .0004)
                for e in (-1, 1):
                    m.flat("gloss", colour, [(e * .011, -.003), (e * .022, -.008), (e * .022, .008), (e * .011, .003)][::e], (0, 0, .0006))
            elif which == 2:                                            # a receipt, curling
                m.bent("label", (.04, .1), .006) if False else m.box("pages", "#f4f2ec", (.04, .1, .0006), (0, 0, 0), 0)
                for i in range(6):
                    m.box("matte", "#8d9299", (pick.uniform(.012, .03), .002, .0003), (0, -.036 + i * .013, .0007), 0)
            elif which == 3:                                            # a hair tie
                m.hose("knit", pick.choice(["#17191c", "#c7533f", "#e3c15a"]), [(.012 * math.cos(a), .01 * math.sin(a), .0015) for a in (k * math.pi / 6 for k in range(12))], .0018, sides=4, closed=True)
            elif which == 4:                                            # a coin
                m.turned("alloy", pick.choice(["#b87a4b", "#c9cdd3", "#d6b25a"]), [(0, .0016), (.011, .0016), (.0115, 0)], sides=12)
            elif which == 6:                                            # a scrap torn from a notebook, with something written on it
                m.box("pages", pick.choice(["#f4f2ec", "#f2e36a", "#cfe3f2"]), (.06, .045, .0005), (0, 0, 0), 0)
                for i in range(3):
                    m.box("matte", "#2b426b", (pick.uniform(.02, .045), .0015, .0003), (pick.uniform(-.004, .004), -.012 + i * .01, .0006), 0)
            elif which == 7:                                            # pencil shavings
                for i in range(5):
                    m.turned("timber", "#d9b98a", [(.003 + i * .0008, 0), (.006 + i * .0008, .001)], (pick.gauss(0, .012), pick.gauss(0, .012), 0), sides=7)
            else:                                                       # a sticker, half peeled
                m.turned("gloss", pick.choice(["#e8793f", "#3fa7d6", "#b7d334", "#d98aa6"]), [(0, .0006), (.014, .0006)], sides=14)
                m.turned("gloss", "#f6f3ea", [(0, .0009), (.008, .0009)], sides=10)
    print("LITTER:", made, "scraps")


@model("Dart blaster")
def tripod(m, s, w, d, h):
    """What the dart blaster stands on: three legs, a collar, and a box of spare darts under it. The game draws the blaster (moving.py)."""
    high = data["hazards"]["blaster"]["z"] * U - .055
    m.turned("plastic", "#3b4049", [(0, high - .03), (.02, high - .03), (.022, high - .02), (.022, high + .008), (.012, high + .014), (0, high + .014)], sides=16)
    for k in range(3):
        a = k * 2 * math.pi / 3 + .4
        foot, knee = (.105 * math.cos(a), .105 * math.sin(a), .006), (.06 * math.cos(a), .06 * math.sin(a), high * .5)
        m.rod("alloy", "#8d939c", (.012 * math.cos(a), .012 * math.sin(a), high - .015), knee, .0065, 8)
        m.rod("alloy", "#c9cdd3", knee, foot, .0045, 8)
        m.turned("plastic", "#e8703a", [(0, 0), (.0095, 0), (.0085, .012), (0, .014)], (foot[0], foot[1], 0), sides=10)
        m.box("plastic", "#e8703a", (.016, .016, .012), (knee[0], knee[1], knee[2] - .006), .003)


@model("Body spray")
def body_spray(m, s, w, d, h):
    """On its side on the shoe box, its button held down by a rubber band: black, with a stripe of neon and a name that tries hard."""
    r, long = d / 2, w - .024
    lie = lambda material, colour, profile, sides=26: m.turned(material, colour, profile, (-w / 2, 0, r), (0, math.pi / 2, 0), sides=sides)
    lie("alloy", "#c9cdd3", [(0, .002), (r * .86, .002), (r, .008), (r, long * .82), (r * .82, long * .9), (r * .5, long * .93), (0, long * .93)])
    lie("gloss", "#15171c", [(r + .0004, .012), (r + .0004, long * .8)])
    lie("gloss", "#35e0c0", [(r + .0008, long * .16), (r + .0008, long * .22)])
    lie("gloss", "#35e0c0", [(r + .0008, long * .62), (r + .0008, long * .645)])
    lie("plastic", "#23262d", [(r * .52, long * .92), (r * .6, long * .94), (r * .6, long + .008), (r * .45, long + .014), (0, long + .014)])
    m.hose("matte", "#e2574c", [(-w / 2 + long * 1.0, r * .66 * math.cos(a), r + r * .66 * math.sin(a)) for a in (k * math.pi / 8 for k in range(16))], .0022, sides=5, closed=True)
    m.text("matte", "#35e0c0", "BRUTE", .02, (-w / 2 + long * .42, 0, 2 * r + .001), (0, 0, math.pi / 2 * 0))


MORE = [litter]
