"""Everything in the games room but the pool table: build_games_art.py puts these where the layout has their shapes. MODELS are
made for one shape each, in its own space; SHEETS are what the flat faces cars drive on look like; `around` stands in the room."""
import json
import math
import os

import bmesh
import bpy
from mathutils import Vector

import build_office_art as office
import making
from making import COAL, FRONT, RIGHT, Maker, U, ring, toned

HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, "..", "..", "src", "assets", "games", "games-track.json")))
MODELS, SHEETS = {}, {}
POLISH, BRASS, IVORY, EBONY = "#ffffff", "#b8903f", "#eee4cc", "#26211f"
PAINT = ("#b8412f", "#d9a134", "#3a6f9f", "#4d8455", "#e3d9c2", "#74528c", "#cf7440")
SIDES = ("#1f3f66", "#2b2140", "#c0702c", "#3b5a35", "#7a2433", "#d8c9a4", "#23606b")          # the paper of each game box: TITLES in make_print.py


def model(*names):
    def keep(make):
        MODELS.update((name, make) for name in names)
        return make
    return keep


def sheet(*keys):
    """keys: 'kind|group|colour', as the layout has them."""
    def keep(make):
        SHEETS.update((key, make) for key in keys)
        return make
    return keep


def at(x, y):
    """The layout's metres, from the room's far left corner, as the picture's."""
    return x - 3.8, 2.95 - y


def lies(obj):
    obj["lies"] = True
    return obj


def once(make):
    """Many shapes, one model: the first of them brings it."""
    done = []

    def first(m, s, w, d, h):
        if not done:
            done.append(1)
            make(m, s, w, d, h)
    return first


def ball(m, material, colour, r, spot, rows=6, sides=14):
    return m.turned(material, colour, [(r * math.sin(k * math.pi / rows), -r * math.cos(k * math.pi / rows)) for k in range(rows + 1)], spot, sides=sides)


TOPS = (((-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)), ((0, 0),), ((-1, -1), (1, 1)), ((-1, -1), (0, 0), (1, 1)), ((-1, -1), (1, -1), (-1, 1), (1, 1)), ((-1, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (1, 1)))


def die(m, size, spot, colour="#b3261e", dots="#f6f1e4", turn=0.0, face=0):
    """Rounded, its pips on the faces that show: `face` picks the number on top (five unless told), three and one on the sides."""
    with m.moved(spot, turn):
        m.box("gloss", colour, (size, size, size), soft=size * .1, steps=2)
        q, r, e = size * .25, size * .085, size / 2 + .0003
        for a, b in TOPS[face]:
            m.flat("satin", dots, ring(r, 1, 9), (a * q, b * q, size + .0003))
        for x in (-q, 0, q):
            m.flat("satin", dots, ring(r, 1, 9), (x, -e, size / 2 + x), FRONT)
        m.flat("satin", dots, ring(r * 1.2, 1, 9), (e, 0, size / 2), RIGHT)


def game(m, k, w, d, h, spot=(0, 0, 0), turn=0.0, front=True, lid=None):
    """A boxed game, its name along the sides."""
    k %= 7
    with m.moved(spot, turn):
        m.box("card", SIDES[k], (w, d, h - .001), soft=.002)
        m.box("card", toned(SIDES[k], .9), (w + .0006, d + .0006, .0012), (0, 0, h * .28), 0)       # where the lid stops
        for long, off, way in ((w, -d / 2 - .0007, FRONT), (d, w / 2 + .0007, RIGHT)):
            high = min(h * .8, long * .9 / 7.6)
            m.printed(f"side{k}", (high * 7.6, high), (0, off, h * .52) if way is FRONT else (off, 0, h * .52), way)
        if lid:
            m.printed(lid, (w - .004, d - .004), (0, 0, h))


# ------------------------------------------------------------------ the room
@model("Skirting")
def skirting(m, s, w, d, h):
    """A wall cut off low: green panelling and its skirting board inside, and the pale plaster of the cut on top."""
    m.box("painted", "#24413a", (w, d, h - .004), soft=.002)
    m.box("painted", "#2b4a40", (w + .012, d + .012, .05), soft=.004, steps=2)
    m.box("wall", "#a89c86", (w - .026, d - .026, .006), (0, 0, h - .005), .0015)


@model("Shuffleboard")
def shuffleboard(m, s, w, d, h):
    """A cabinet of dark wood, with panels along its side."""
    m.box("mahogany", "#d9cfca", (w, d - .02, h - .06), soft=.003)
    m.box("mahogany", POLISH, (w, d, .058), (0, 0, h - .062), .006, steps=2)
    m.box("mahogany", POLISH, (w, d + .004, .06), soft=.004)
    for e in (-1, 1):
        for z in (.12, h - .15):
            m.box("mahogany", POLISH, (.012, d - .10, .02), (w / 2, 0, z), .004)


@model("Shuffleboard rail")
def rail(m, s, w, d, h):
    m.box("mahogany", POLISH, (w, d, h), soft=.007, steps=3)
    for k in range(9):                                     # pearl dots, as on the pool table's rails
        m.flat("gloss", "#f3efe2", ring(.0065, 1, 12), (-w / 2 + (k + .5) * w / 9, 0, h + .0004))
    for e in (-1, 1):
        m.box("alloy", BRASS, (.05, d + .002, h + .0014), (e * (w / 2 - .024), 0, 0), .006, steps=2)


@sheet("bench||#d9a860")
def tops(g, colour, faces):
    m = Maker("Shuffleboard bed", g)
    for f in faces:
        xs, ys = [p[0] * U for p in f], [-p[1] * U for p in f]
        x0, x1, y0, y1, z = min(xs), max(xs), min(ys), max(ys), f[0][2] * U
        if x0 < -3.7:                                      # the cabinet in the corner
            m.boards("walnut", "#c9a98c", (x1 - x0, y1 - y0, .02), ((x0 + x1) / 2, (y0 + y1) / 2, z - .02), .001)
            continue
        for k in range(14):                                # maple staves
            wide = (y1 - y0) / 14
            m.box("timber", toned("#ecc083", (1, .95, 1.03, .97, .92)[(k * 3) % 5]), (x1 - x0, wide, .02), ((x0 + x1) / 2, y0 + (k + .5) * wide, z - .02), 0).data.polygons.foreach_set("use_smooth", [False] * 6)
        # The scoring end: three lines right across, their numbers and the foul line.
        inner, ink = (y1 - y0) / 2 - .063, "#2a1c16"
        mid = (y0 + y1) / 2
        for x, words in ((x0 + .30, "3"), (x0 + .52, "2"), (x0 + .74, "1")):
            lies(m.flat("satin", ink, [(x - .002, mid - inner), (x + .002, mid - inner), (x + .002, mid + inner), (x - .002, mid + inner)], (0, 0, z + .0004)))
            for e in (-1, 1):
                lies(m.text("satin", ink, words, .055, (x - .11, mid + e * .15, z + .0004), (0, 0, -math.pi / 2)))
        for x in (x0 + 1.75, x1 - .62):
            lies(m.flat("satin", "#a5322a", [(x - .003, mid - inner), (x + .003, mid - inner), (x + .003, mid + inner), (x - .003, mid + inner)], (0, 0, z + .0004)))


@model("Corner cabinet")
def cabinet(m, s, w, d, h):
    m.box("walnut", "#b08f75", (w, d, h - .02), soft=.003)
    for k in range(3):                                     # doors to the right, over the foot of the stairs
        m.box("walnut", "#c4a288", (.012, d / 3 - .02, h - .16), (w / 2, (k - 1) * d / 3, .09), .004)
        ball(m, "alloy", BRASS, .011, (w / 2 + .016, (k - 1) * d / 3 + d / 7, h * .52))
    for k in range(2):
        m.box("walnut", "#c4a288", (w / 2 - .03, .012, h - .16), ((k - .5) * w / 2, -d / 2, .09), .004)
        ball(m, "alloy", BRASS, .011, ((k - .5) * w * .16, -d / 2 - .016, h * .52))


@model("Trophy shelf")
def trophies(m, s, w, d, h):
    m.box("walnut", "#b08f75", (w, d, h - .02), soft=.004)
    m.box("walnut", "#d3b199", (w + .006, d + .006, .02), (0, 0, h - .02), .004, steps=2)
    for k in range(4):
        m.box("walnut", "#8a6c56", (w / 4 - .025, .004, h - .07), ((k - 1.5) * w / 4, -d / 2, .025), .002)
        ball(m, "alloy", BRASS, .008, ((k - 1.5) * w / 4, -d / 2 - .010, h * .5))
    for x, size, colour in ((-.27, 1.0, "#c9a03d"), (-.05, .72, "#b9bec6"), (.12, 1.25, "#c9a03d"), (.30, .62, "#b07a48")):
        with m.moved((x, .01, h)):
            m.box("gloss", "#1c1a1a", (.07 * size, .07 * size, .035 * size), soft=.003)
            z = .035 * size
            m.turned("alloy", colour, [(r * size, z + y * size) for r, y in ((.026, 0), (.024, .006), (.007, .014), (.006, .040), (.012, .046), (.030, .062), (.040, .090), (.043, .120), (.040, .120), (.034, .085), (0, .060))], sides=24)
            for e in (-1, 1):
                m.hose("alloy", colour, [((e * (.040 + .022 * math.sin(t))) * size, 0, z + (.075 + .036 * t / math.pi) * size) for t in (k * math.pi / 7 for k in range(8))], .0032 * size, 6)


@model("Corner rail")
def corner_rail(m, s, w, d, h):
    """Games lying along the cabinet's edge."""
    y = -d / 2
    for k, (long, high, turn) in enumerate(((.30, 1, .02), (.27, .62, -.05), (.26, .9, .03), (.24, .72, 0))):
        if high < .8:
            game(m, k + 2, w - .012, long - .012, h * .5, (0, y + long / 2, 0), turn)
            game(m, k + 4, w - .03, long - .04, h * .5, (0, y + long / 2, h * .5), -turn)
        else:
            game(m, k, w - .012, long - .012, h * high, (0, y + long / 2, 0), turn)
        y += long + .008


# ------------------------------------------------------------------ the stack of games that makes the stairs
LAYER = .052
STAIRS = ((.80, .95, .78, .78), (.95, 1.8, .78, .52), (1.8, 2.2, .52, .52), (2.2, 3.05, .52, .26), (3.05, 3.45, .26, .26), (3.45, 4.35, .26, 0))


def heap(m, x0, x1, y0, y1, slope, layers, first=0):
    """Games lying on each other under a slope: `slope(x)` is how high the board on top of them is."""
    for k in range(layers):
        top = (k + 1) * LAYER
        far = x0
        while far < x1 and slope(min(x1, far + .01)) >= top - .0045:
            far += .01
        long = min(far, x1) - x0
        if long < .06:
            continue
        count = max(1, round(long / (.36 + .05 * ((k * 5 + first) % 3))))
        for j in range(count):
            w = long / count
            back = .008 * ((k * 3 + j * 5) % 4) / 4
            game(m, k * 3 + j * 2 + first, w - .004, y1 - y0 - .004 - back, LAYER - .0012, (*at(x0 + (j + .5) * w, (y0 + y1 - back) / 2), k * LAYER))


@model("Game boxes")
@once
def stairs(*_):
    m = Maker("Game boxes", None)

    def slope(x):
        for x0, x1, z0, z1 in STAIRS:
            if x <= x1 + 1e-9:
                return z0 + (z1 - z0) * (x - x0) / (x1 - x0)
        return 0
    heap(m, .80, 4.35, 1.02, 1.5, slope, 15)


@model("Folded board")
@once
def under_the_board(*_):
    # The slope comes down to the left here, so the heap is built as in a mirror: from its high end.
    m, high = Maker("Folded board", None), .37
    for k in range(7):
        top, x1 = (k + 1) * LAYER, 1.75
        x0 = .8 + .95 * min(1, (top + .004) / high)
        if x1 - x0 < .05:
            continue
        count = max(1, round((x1 - x0) / .38))
        for j in range(count):
            w = (x1 - x0) / count
            game(m, k * 2 + j * 3 + 1, w - .004, .336, LAYER - .0012, (*at(x0 + (j + .5) * w, 2.32), k * LAYER))


def lid_of(name):
    def make(g, colour, faces):
        laid(name, g, faces, (0, -1), "#d8d0bd")
    return make


def laid(name, g, faces, up, edge="#e9e2d0", thick=.0035):
    """Something printed that lies on faces that follow one another, as thick as card. up: which way on the plan its top points."""
    m = Maker(name, g)
    x0, y0, x1, y1 = making.PRINT[name] if name in making.PRINT else making.COVERS[name]
    p = [[(x * U, -y * U, z * U) for x, y, z in f] for f in faces]
    spots = [c for f in p for c in f]
    ahead = Vector((up[0], -up[1], 0))
    across = Vector((ahead.y, -ahead.x, 0))
    us, vs = [Vector(c).dot(across) for c in spots], [Vector(c).dot(ahead) for c in spots]
    top, body = bmesh.new(), bmesh.new()
    layer, verts = top.loops.layers.uv.new("UVMap"), {}
    key = lambda c: tuple(round(v, 4) for v in c)
    count = {}
    for f in p:
        for c in f:
            if key(c) not in verts:
                verts[key(c)] = top.verts.new(Vector(c) + Vector((0, 0, .0004)))
        face = top.faces.new([verts[key(c)] for c in f])
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
        for loop in face.loops:
            u, v = loop.vert.co.dot(across), loop.vert.co.dot(ahead)
            loop[layer].uv = (x0 + (x1 - x0) * (u - min(us)) / (max(us) - min(us)), y0 + (y1 - y0) * (v - min(vs)) / (max(vs) - min(vs)))
        for a, b in zip(f, [*f[1:], f[0]]):
            count.setdefault(frozenset((key(a), key(b))), []).append((a, b))
    for ends in count.values():                            # its edge, wherever two of the faces do not meet
        if len(ends) == 1:
            a, b = (Vector(c) for c in ends[0])
            t = Vector((0, 0, thick))
            q = [body.verts.new(c) for c in (a, b, b - t, a - t)]
            body.faces.new(q)
            body.faces.new([body.verts.new(v.co) for v in reversed(q)])
    m.add(top, "print" if name in making.PRINT else "cover", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
    m.add(body, "matte", edge, smooth=False, as_drawn=True)


SHEETS.update({"bench||#a878b4": lid_of("board stars"), "bench||#5a8fc4": lid_of("board race"), "bench||#d8674f": lid_of("board ropes"), "bench||#7fb06a": lid_of("lid1"),
               "ramp||#3f6fb0": lid_of("board points"), "bench|estate|#cfe0c4": lid_of("haven"), "oil||#e6f3fa": lid_of("hockey"), "bench||#40434d": lid_of("arcade")})


@sheet("bench||#e3b548")
def flats(g, colour, faces):
    for f in faces:
        if max(p[0] for p in f) - min(p[0] for p in f) > 150:
            laid("lid0", g, [f], (0, -1), "#d8d0bd")
        else:                                              # the last box before the cabinet
            Maker("Game boxes", g).sheet("card", SIDES[4], [(x * U, -y * U, z * U) for x, y, z in f])


@model("Dice box")
def dice_tray(m, s, w, d, h):
    m.box("mahogany", POLISH, (w, d, .018), soft=.004)
    size = h - .02
    for k in range(6):
        die(m, size, ((k - 2.5) * w / 6, .002 * (k % 3 - 1), .018), ("#b3261e", "#f1ead6", "#1f4f86")[k % 3], ("#f6f1e4", "#1b1c20", "#f6f1e4")[k % 3], .12 * ((k * 7) % 5 - 2))


# ------------------------------------------------------------------ the property game
@model("Property table")
def property_table(m, s, w, d, h):
    m.box("walnut", "#c9a98c", (w + .03, d + .03, h - .002), soft=.006, steps=2)
    m.box("walnut", "#a88770", (w - .10, d - .10, .05), (0, 0, -.05), .003)
    m.box("board", "#2b3f38", (w - .001, d - .001, .0046), (0, 0, h - .001), 0)


@model("Property table leg", "Chess table leg")
def table_leg(m, s, w, d, h):
    wood = "walnut" if s.get("g") == "estate" else "mahogany"
    m.box(wood, POLISH, (w, d, .09), (0, 0, h - .09), .003)
    r = w / 2
    m.turned(wood, POLISH, [(r * .5, 0), (r * .62, .02), (r * .72, h * .4), (r * .95, h - .13), (r * .7, h - .115), (r * .9, h - .09)], sides=20)
    m.turned("alloy", BRASS, [(0, 0), (r * .62, 0), (r * .66, .016), (0, .016)], sides=16)


@model("Game box lid")
def estate_lid(m, s, w, d, h):
    m.box("card", "#1f4d46", (w, d, h - .001), soft=.003, steps=2)
    m.printed("haven lid", (w - .008, d - .008), (0, 0, h))
    for e in (0, 1):
        m.box("card", "#d2a24a", ((w if not e else .0008), (.0008 if not e else d), .005), ((0, -d / 2 - .0003, .014) if not e else (w / 2 + .0003, 0, .014)), 0)
    m.text("satin", "#f6eccd", "HAVEN ROW", .030, (0, -d / 2 - .0006, h * .56), FRONT)
    m.text("satin", "#f6eccd", "HAVEN ROW", .030, (w / 2 + .0006, 0, h * .56), RIGHT)


@model("Bank tray")
def bank(m, s, w, d, h):
    """Paper money, sorted."""
    m.box("plastic", "#e3dccb", (w, d, .010), soft=.002)
    for e in (-1, 1):
        m.box("plastic", "#e3dccb", (w, .006, h), (0, e * (d / 2 - .003), 0), .002)
    for k in range(7):
        m.box("plastic", "#e3dccb", (.006, d, h), (-w / 2 + .003 + k * (w - .006) / 6, 0, 0), .002)
    for k, colour in enumerate(("#f3f0e4", "#e8b8a8", "#b9d3b4", "#e9d38c", "#a9c4d8", "#d8b0c8")):
        x, high = -w / 2 + (k + .5) * w / 6, .012 + .004 * ((k * 5) % 4)
        m.box("pages", colour, (.076, d - .03, high), (x, 0, .010), 0, turn=(0, 0, .02 * (k % 3 - 1)))
        m.printed("banknote", (d - .034, .074), (x, 0, .0104 + high), (0, 0, math.pi / 2 + .02 * (k % 3 - 1)), colour)


@model("Deed tray")
def deeds(m, s, w, d, h):
    """The cards of the property game, at the size of real ones: a pile for each street, its colour along the top."""
    m.box("plastic", "#e3dccb", (w, d, .010), soft=.002)
    for e in (-1, 1):
        m.box("plastic", "#e3dccb", (w, .006, h), (0, e * (d / 2 - .003), 0), .002)
    n = 7
    for k in range(n + 1):
        m.box("plastic", "#e3dccb", (.006, d, h), (-w / 2 + .003 + k * (w - .006) / n, 0, 0), .002)
    for k, colour in enumerate(("#8a5a3b", "#7fb8d8", "#c8478a", "#e0862c", "#c22f2a", "#e8c534", "#2f7d4a")):
        for row, y in enumerate((-.047, .047)):
            x, high, turn = -w / 2 + (k + .5) * w / n, .008 + .003 * ((k * 3 + row * 2) % 5), .03 * ((k + row) % 3 - 1)
            with m.moved((x, y, .010), turn):
                m.box("pages", "#f4efe2", (.057, .087, high), (0, 0, 0), 0)
                m.flat("matte", colour, [(-.025, .020), (.025, .020), (.025, .039), (-.025, .039)], (0, 0, high + .0003))
                for j in range(4):
                    m.flat("matte", "#8b867a", [(-.018, .008 - j * .010), (.018, .008 - j * .010), (.018, .0095 - j * .010), (-.018, .0095 - j * .010)], (0, 0, high + .0003))


# ------------------------------------------------------------------ the bridge and the chessboards
def bridge_paint(row):
    return PAINT[(row * 3 + 1) % 7]


@model("Block bridge")
def bridge_row(m, s, w, d, h):
    """Two painted blocks side by side. Those that may drop are bare wood: the game lays them (moving_models.py)."""
    row = round((s["x"] * U + 3.8 - 3.66) / .11 - .5)
    for e in (-1, 1):
        m.box("painted", bridge_paint(row + (e > 0) * 2), (w - .003, d / 2 - .002, h + .004), (0, e * d / 4, 0), .003, steps=2)


@model("Bridge pier")
def pier(m, s, w, d, h):
    """Big wooden blocks, laid crosswise."""
    count = 6
    for k in range(count):
        z, high = k * h / count, h / count - .0008
        if k % 2:
            m.box("timber", "#e2b06e", (w - .002, d, high), (0, 0, z), .004)
        else:
            for e in (-1, 1):
                m.box("painted", PAINT[(k + (e > 0) * 3) % 7], (w, d / 2 - .003, high), (0, e * d / 4, z), .004)


@sheet("bridge|bridge|#d8b37c", "Block join|bridge|#7a5930", "Square|chess|#6b4630", "pit||#141519", "ramp||#e8437a")
def drawn_elsewhere(g, colour, faces):
    if "pit" == faces[0][0]:
        return


@sheet("bench|chess|#e6cfa3")
def chessboards(g, colour, faces):
    m = Maker("Chessboard", g)
    for f in faces:
        xs, ys = [p[0] * U for p in f], [-p[1] * U for p in f]
        x0, y1, z, q = min(xs), max(ys), f[0][2] * U, (max(xs) - min(xs)) / 8
        for i in range(8):
            for j in range(8):
                dark = (i + j) % 2
                m.box("mahogany" if dark else "timber", "#8c6a5a" if dark else "#f0cf9c", (q, q, .006), (x0 + (i + .5) * q, y1 - (j + .5) * q, z - .0055), .0004)


@model("Chessboard")
def board_edge(m, s, w, d, h):
    """Its frame stands out round the squares, a little below them, with a line of brass let in: each step down shows from above."""
    m.box("mahogany", "#a08a80", (w, d, h - .002), soft=.004, steps=2)
    m.box("mahogany", "#5a3a2c", (w + .026, d + .026, h - .004), soft=.004, steps=2)
    m.box("alloy", BRASS, (w + .012, d + .012, .002), (0, 0, h - .0052), 0)


@model("Chess table")
def chess_table(m, s, w, d, h):
    m.box("mahogany", "#d9cfca", (w, d, h), soft=.007, steps=3)


@model("Chess king", "Chess queen", "Chess rook", "Chess bishop")
def chess_piece(m, s, w, d, h):
    piece(m, s["n"].split()[1], w / 2, h, s["c"] == "#f0e2c0")


def piece(m, kind, r, h, white, material="gloss"):
    """Turned as real ones are: a weighted foot, a waist, a collar and a head that tells which it is. r, h: its foot and height."""
    colour = "#dfb878" if white else "#2b2220"
    foot = [(0, 0), (r * .97, 0), (r, h * .02), (r, h * .055), (r * .86, h * .075), (r * .84, h * .11), (r * .62, h * .16)]
    if kind == "rook":
        m.turned(material, colour, [*foot, (r * .52, h * .30), (r * .50, h * .58), (r * .70, h * .64), (r * .70, h * .70), (r * .62, h * .72), (r * .72, h * .80), (r * .72, h * .87), (r * .46, h * .87), (r * .44, h * .80), (0, h * .80)], sides=26)
        for k in range(6):
            a = k * math.pi / 3
            m.box(material, colour, (r * .28, r * .42, h * .14), (r * .59 * math.cos(a), r * .59 * math.sin(a), h * .86), .001, (0, 0, a))
        return
    neck = {"king": .66, "queen": .68, "bishop": .60, "pawn": .54}[kind]
    stem = [*foot, (r * .42, h * .30), (r * .33, h * (neck - .06)), (r * .56, h * (neck - .03)), (r * .58, h * neck), (r * .36, h * (neck + .02))]
    if kind == "pawn":
        head = [(r * .60 * math.sin(t), h * .78 - r * .62 * math.cos(t)) for t in (math.pi * k / 7 for k in range(2, 8))]
        return m.turned(material, colour, [*stem, *head], sides=22)
    if kind == "bishop":
        m.turned(material, colour, [*stem, (r * .52, h * .70), (r * .56, h * .76), (r * .44, h * .85), (r * .16, h * .92), (r * .20, h * .955), (r * .12, h * .99), (0, h)], sides=24)
        m.box("satin", "#1a1412" if white else "#0c0a0a", (r * .10, r * 1.0, h * .13), (r * .28, -r * .1, h * .76), 0, (0, .5, -.6))
        return
    m.turned(material, colour, [*stem, (r * .44, h * (neck + .06)), (r * .66, h * .86), (r * .62, h * .875), (r * .46, h * .87), (r * .20, h * .91), (0, h * .915)], sides=26)
    if kind == "queen":
        for k in range(8):
            a = k * math.pi / 4
            ball(m, material, colour, r * .12, (r * .60 * math.cos(a), r * .60 * math.sin(a), h * .885), 4, 8)
        ball(m, material, colour, r * .19, (0, 0, h * .945), 6, 12)
    else:
        m.box(material, colour, (r * .16, r * .16, h * .115), (0, 0, h * .885), .0008)
        m.box(material, colour, (r * .52, r * .16, r * .16), (0, 0, h * .935), .0008)


# ------------------------------------------------------------------ the television corner
@model("Rule book")
def by_the_ramp(m, s, w, d, h):
    k = 3 if s["y"] > -300 else 2
    game(m, k + 2, w, d, h * .42, (0, 0, 0), .03)
    game(m, k, w - .012, d - .025, h * .58, (0, .004, h * .42), -.03, lid=f"lid{k}")


@model("Television stand")
def tv_stand(m, s, w, d, h):
    m.box("walnut", "#a88770", (w, d, h - .02), soft=.004)
    m.box("walnut", "#c9a98c", (w + .004, d + .008, .022), (0, 0, h - .022), .004, steps=2)
    for k in range(3):
        y = (k - 1) * d / 3
        if k == 1:                                         # an open shelf of games in the middle
            m.box("matte", "#17120f", (.002, d / 3 - .03, h - .10), (w / 2, y, .04), 0)
            for j in range(9):
                m.box("satin", PAINT[(j * 3) % 7], (.010, .034, .17 + .012 * (j % 3)), (w / 2 - .002, y + (j - 4) * .047, .042), .002)
        else:
            m.box("walnut", "#c4a288", (.010, d / 3 - .03, h - .10), (w / 2, y, .04), .004)
            ball(m, "alloy", BRASS, .010, (w / 2 + .015, y - (k - 1) * d * .11, h * .5))


@model("Television")
def television(m, s, w, d, h):
    m.box("satin", "#17181b", (w, d, h), soft=.008, steps=2)
    m.box("satin", "#101114", (.20, .50, .012), (.02, 0, -.018), .004)
    m.box("satin", "#101114", (.03, .16, .06), (0, 0, -.02), .004)
    m.box("gloss", "#060709", (.0012, d - .05, h - .055), (w / 2, 0, .032), 0)
    m.flat("satin", "#d6453a", ring(.004, 1, 10), (w / 2 + .0016, d * .46, .014), RIGHT)


@model("Television picture")
def picture_is_live(*_):
    pass                                                   # the game draws it: src/games/television.ts


@model("Console")
def console(m, s, w, d, h):
    m.box("satin", "#e4e6ea", (w, d, h * .44), soft=.008, steps=3)
    m.box("gloss", "#141519", (w - .010, d - .010, h * .10), (0, 0, h * .44), .002)
    m.box("satin", "#e4e6ea", (w, d, h * .46), (0, 0, h * .54), .010, steps=3)
    m.box("gloss", "#17181b", (.0015, .16, .008), (w / 2, .02, h * .72), 0)
    m.box("gloss", "#3aa0e8", (.0018, .05, .0035), (w / 2, -.10, h * .80), 0)
    for k in range(9):
        m.box("matte", "#8d9198", (.10, .004, .0006), (-.02, -.10 + k * .012, h), 0)


@sheet("ramp||#5b5f6c", "ramp||#9ab4c4", "ramp||#c98b4a")
def slopes(g, colour, faces):
    """Ramps up to the arcade controller, the air hockey table and the maze: brushed metal, ribbed card and wood."""
    for f in faces:
        m, p = Maker("Slope", g), [Vector((x * U, -y * U, z * U)) for x, y, z in f]
        material, tone = {"#5b5f6c": ("steel", "#8b9099"), "#9ab4c4": ("steel", "#c9d3da"), "#c98b4a": ("timber", "#dba663")}[colour]
        m.sheet(material, tone, p)
        a, b, c, e = p                                     # a-b and e-c run up or down it
        if abs(a.z - b.z) < 1e-6:
            a, b, c, e = b, c, e, a
        for k in range(1, 6):
            t = k / 6
            q, r = a.lerp(b, t), e.lerp(c, t)
            n = (b - a).normalized() * .004
            m.sheet("satin", toned(tone, .62), [q - n + Vector((0, 0, .0005)), r - n + Vector((0, 0, .0005)), r + n + Vector((0, 0, .0005)), q + n + Vector((0, 0, .0005))])


@sheet("ramp||#d6a868", "ramp|pool|#d6a868", "ramp|ramps|#d6a868")
def boarded(g, colour, faces):
    """The ramps round the pool table: planks laid side by side up the slope, with thin strips across them for grip."""
    thick, planks = .013, 5
    for n, f in enumerate(faces):
        m, p = Maker("Ramp", g), [Vector((x * U, -y * U, z * U)) for x, y, z in f]
        a, b, c, e = p                                     # a-b and e-c run up or down it, a-e and b-c across
        down = Vector((0, 0, thick))
        for k in range(planks):
            t0, t1 = k / planks, (k + 1) / planks
            wide = (e - a).length
            t0, t1 = t0 + (.0011 / wide if k else 0), t1 - (.0011 / wide if k < planks - 1 else 0)
            q = [a.lerp(e, t0), b.lerp(c, t0), b.lerp(c, t1), a.lerp(e, t1)]
            tone = toned("#d9ab6b", (.97, 1.03, .94, 1.05, 1.0)[(k + n) % 5])
            m.sheet("timber", tone, q)
            for u, v in zip(q, [*q[1:], q[0]]):
                m.sheet("timber", toned(tone, .86), [v, u, u - down, v - down])
        # Something dark to see between the planks.
        m.sheet("matte", "#3a2a1a", [v - Vector((0, 0, .004)) for v in p])
        long = (b - a).length
        strips = max(1, round(long / .09))
        for k in range(strips):
            t = (k + .5) / strips
            q, r, half = a.lerp(b, t), e.lerp(c, t), (b - a).normalized() * .004
            q, r, up = q.lerp(r, .03), r.lerp(q, .03), Vector((0, 0, .0006))
            m.sheet("satin", "#6f4a28", [q - half + up, q + half + up, r + half + up, r - half + up])


# ------------------------------------------------------------------ the marble run
@model("Marble run side")
@once
def marble_run(*_):
    """One moulded chute: its floor, a lip along each side but round the open bend, and a rim on the lip."""
    m = Maker("Marble run", None)
    faces = [q["p"] for q in data["shapes"] if q["k"] == "sheet" and q["n"] == "ramp" and q["c"] == "#e8437a"]
    p = [[Vector((x * U, -y * U, z * U)) for x, y, z in f] for f in faces]
    bm = bmesh.new()
    for f in p:
        face = bm.faces.new([bm.verts.new(v) for v in f])
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    m.add(bm, "gloss", "#d8443f", smooth=True, as_drawn=True)
    for side in (0, 1):
        for i, f in enumerate(p):
            if side == 0 and i in (5, 6):
                continue
            a, b = (f[0], f[1]) if side == 0 else (f[3], f[2])
            if i == len(p) - 1:
                b = a.lerp(b, .78)
            way = b - a
            out = Vector((way.y, -way.x, 0)).normalized() * .004
            low, high = Vector((0, 0, -.014)), Vector((0, 0, .036))
            bm = bmesh.new()
            q = [[bm.verts.new(v + e * out + z) for v in (a, b)] for e, z in ((-1, low), (-1, high), (1, high), (1, low))]
            for r, t in zip(q, [*q[1:], q[0]]):
                bm.faces.new((r[0], r[1], t[1], t[0]))
            for k in (0, 1):
                bm.faces.new([r[k] for r in q])
            m.add(bm, "gloss", "#c23833", smooth=False)
            m.rod("gloss", "#f0b93a", a + high, b + high, .0058, 8)


@model("Marble run post")
def post(m, s, w, d, h):
    m.turned("gloss", "#2f78b0", [(0, 0), (.050, 0), (.050, .006), (.020, .012), (.012, .020), (.012, h - .012), (.022, h), (0, h)], sides=20)


# ------------------------------------------------------------------ soft and big things on the floor
@model("Bean bag")
def bean_bag(m, s, w, d, h):
    r, sides, rows, panels = w / 2, 48, 14, 6

    def skin(a, t, more=0.0):
        """A spot on it: `a` round it, `t` from its foot to its top. Six panels bulge between their seams, and someone sat in it."""
        up, bulge = math.sin(t * math.pi / 2), abs(math.sin(a * panels / 2))
        out = r * math.cos(t * math.pi / 2) ** .62 * (.93 + .07 * math.sin(math.pi * min(1, t * 2.2))) * (.945 + .055 * bulge ** .5) + more
        x, y = out * math.cos(a), out * math.sin(a)
        dent = .34 * h * math.exp(-((x - .03) ** 2 + (y + .02) ** 2) / (.55 * r) ** 2) * t ** 2
        return x, y, h * up * 1.12 - dent + more * t
    bm = bmesh.new()
    rings = [[bm.verts.new(skin(k * 2 * math.pi / sides, q / rows)) for k in range(sides)] for q in range(rows + 1)]
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    m.add(bm, "cloth", "#c8963a", smooth=True)
    for k in range(panels):
        m.hose("cloth", "#7d5520", [skin(k * 2 * math.pi / panels, q / rows, .001) for q in range(rows)], .0036, 6)
    x, y, z = skin(0, .97)
    m.turned("cloth", "#7d5520", [(0, 0), (.045, 0), (.040, .007), (0, .010)], (0, 0, skin(0, 1)[2]), sides=20)
    m.hose("cloth", "#7d5520", [(-.05 * math.cos(t), .0, z + .004 + .034 * math.sin(t)) for t in (q * math.pi / 8 for q in range(9))], .006, 8)


@model("Floor cushion")
def floor_cushion(m, s, w, d, h):
    r = w / 2
    m.turned("cloth", "#3f7390", [(0, 0), (r * .9, 0), (r * .985, h * .22), (r, h * .5), (r * .985, h * .78), (r * .90, h * .97), (r * .6, h), (r * .25, h * .95), (0, h * .86)], sides=48)
    for z in (h * .18, h * .82):
        m.hose("cloth", "#d9c9a2", [(r * .985 * math.cos(k * math.pi / 24), r * .985 * math.sin(k * math.pi / 24), z) for k in range(48)], .005, 6, closed=True)
    m.turned("cloth", "#d9c9a2", [(0, 0), (.022, 0), (.020, .008), (0, .012)], (0, 0, h * .86), sides=16)
    for k in range(8):                                     # the seams run in to the button
        a = k * math.pi / 4
        m.hose("cloth", "#2f5a73", [(q * r * math.cos(a), q * r * math.sin(a), z * h + .0012) for q, z in ((.90, .97), (.75, .987), (.6, 1.0), (.42, .985), (.25, .95), (.08, .885))], .0024, 5)


@model("Popcorn bucket")
def popcorn(m, s, w, d, h):
    top, foot, z1 = w / 2, w * .36, h * .82
    n = 8
    for e in range(4):                                     # red and white stripes, all the way round
        a, b = [(-1, -1), (1, -1), (1, 1), (-1, 1)][e], [(1, -1), (1, 1), (-1, 1), (-1, -1)][e]
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            mix = lambda t, r: (r * (a[0] + (b[0] - a[0]) * t), r * (a[1] + (b[1] - a[1]) * t))
            bm = bmesh.new()
            bm.faces.new([bm.verts.new(v) for v in ((*mix(t0, foot), 0), (*mix(t1, foot), 0), (*mix(t1, top), z1), (*mix(t0, top), z1))])
            m.add(bm, "satin", "#c63a30" if k % 2 else "#f4efe2", smooth=False, as_drawn=True)
    m.box("matte", "#e9d9a8", (w * .94, d * .94, .01), (0, 0, z1 - .014), 0)
    for k in range(52):
        x, y = m.random.uniform(-.43, .43) * w, m.random.uniform(-.43, .43) * d
        lift = (1 - (x / w * 2) ** 2) * (1 - (y / d * 2) ** 2) * h * .13
        r = m.random.uniform(.011, .017)
        m.pebble("matte", m.random.choice(("#f3e6bd", "#f7efd6", "#ecd48f")), (2.2 * r, 1.8 * r, 1.7 * r), (x, y, z1 - .008 + lift), .1, (m.random.uniform(-1, 1), m.random.uniform(-1, 1), m.random.uniform(0, 3)), cuts=1)


@model("Game shelf")
def game_shelf(m, s, w, d, h):
    """Low, and seen from behind: its back, and the games that stand in it."""
    m.box("walnut", "#b08f75", (w, .012, h * .55), (0, -d / 2 + .006, 0), .003)
    m.box("walnut", "#b08f75", (w, d, .02), soft=.003)
    for k in range(6):
        m.box("walnut", "#b08f75", (.016, d, h), (-w / 2 + .008 + k * (w - .016) / 5, 0, 0), .003)
    x = -w / 2 + .02
    while x < w / 2 - .06:
        wide = m.random.uniform(.030, .062)
        slot = (x + w / 2) % ((w - .016) / 5)
        if slot + wide > (w - .016) / 5 - .003:
            x += (w - .016) / 5 - slot + .018
            continue
        if m.random.random() > .06:
            k = m.random.randrange(7)
            deep, high = d - .02 - m.random.uniform(0, .02), h - .02 - m.random.uniform(0, .045)
            m.box("card", SIDES[k], (wide - .002, deep, high), (x + wide / 2, .004, .02), .0015)
            m.box("card", toned(SIDES[(k + 3) % 7], 1.1, .1), (wide - .012, deep * .5, .0006), (x + wide / 2, .004, .02 + high), 0)
        x += wide


@model("Dartboard case")
def wooden_train(m, s, w, d, h):
    """A wooden train standing on its track: an engine and three wagons."""
    m.box("timber", "#e2b06e", (w * .62, d, .012), soft=.002)
    for e in (-1, 1):
        m.box("matte", "#a87a44", (.008, d, .001), (e * .030, 0, .0118), 0)
    long = d / 4
    for k in range(4):
        y = d / 2 - (k + .5) * long
        paint = ("#b23a2c", "#3a6f9f", "#d9a134", "#4d8455")[k]
        for e in (-1, 1):
            for t in (-.27, .27):
                m.rod("painted", "#3a2a20", (e * .032, y + t * long, .031), (e * .048, y + t * long, .031), .019, 16)
        m.box("timber", "#d9a663", (.072, long - .025, .016), (0, y, .030), .003)
        m.rod("satin", "#8a8f96", (0, y - long / 2 - .004, .037), (0, y - long / 2 + .016, .037), .006, 10)
        if k == 0:
            m.rod("painted", paint, (0, y + long / 2 - .020, .072), (0, y - .02, .072), .026, 20)
            m.box("painted", paint, (.066, .07, h - .055), (0, y - long / 2 + .055, .046), .004)
            m.box("painted", "#26282d", (.080, .086, .010), (0, y - long / 2 + .055, h - .010), .004)
            m.turned("painted", "#26282d", [(.009, 0), (.009, .022), (.014, .030), (0, .030)], (0, y + long * .27, .092), sides=14)
        elif k == 2:
            for t in (-.27, 0, .27):
                m.rod("timber", "#b98a55", (-.034, y + t * long, .062), (.034, y + t * long, .062), .018, 14)
        else:
            m.box("painted", paint, (.074, long - .04, .042), (0, y, .046), .004)
            for t in range(9):
                ball(m, "gloss", ("#c9d6e3", "#d8443f", "#3a9f6a", "#e6b93c")[(t + k) % 4], .0135, ((t % 3 - 1) * .021, y + (t // 3 - 1) * .05, .090), 5, 10)


# ------------------------------------------------------------------ air hockey
@model("Air hockey side")
def hockey_side(m, s, w, d, h):
    m.box("gloss", "#b8322b", (w, d, h), soft=.012, steps=3)
    m.box("satin", "#f1ede2", (w - .06, .010, .0006), (0, 0, h), 0)
    for e in (-1, 1):
        m.box("satin", "#22252b", (.05, d + .002, h * .8), (e * (w / 2 - .026), 0, 0), .010, steps=2)


@model("Air hockey lip")
def hockey_lip(m, s, w, d, h):
    """The soft strip at each end of the table that keeps the puck on it: low enough to drive over."""
    m.box("matte", "#2a2d34", (w, d, h), soft=.0018, steps=2)


# ------------------------------------------------------------------ the marble maze
def maze_holes(faces):
    """Where the holes are and how wide: the layout ends with 32 small faces round each, which start on its rim."""
    out = []
    for k in range(-320, 0, 32):
        rim = [(f[0][0] * U, -f[0][1] * U) for f in faces[k:k + 32 or None]]
        x, y = sum(p[0] for p in rim) / 32, sum(p[1] for p in rim) / 32
        out.append((x, y, math.hypot(rim[0][0] - x, rim[0][1] - y)))
    return out


@sheet("bench||#dcb67f")
def maze_board(g, colour, faces):
    # One sheet of wood with ten holes: the layout's many small faces would each lie their own way.
    m = Maker("Maze board", g)
    bm = bmesh.new()
    xs, ys, height = [p[0] * U for f in faces for p in f], [-p[1] * U for f in faces for p in f], faces[0][0][2] * U
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    loops = [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)]] + [[(x + r * math.cos(k * math.pi / 16), y + r * math.sin(k * math.pi / 16)) for k in range(32)] for x, y, r in maze_holes(faces)]
    for loop in loops:
        v = [bm.verts.new((x, y, height)) for x, y in loop]
        for a, b in zip(v, [*v[1:], v[0]]):
            bm.edges.new((a, b))
    bmesh.ops.triangle_fill(bm, use_beauty=True, edges=bm.edges[:], normal=(0, 0, 1))
    for face in bm.faces:
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
    m.add(bm, "timber", "#e4b97d", smooth=False, as_drawn=True)
    # The way through, inked on as these games have it. Its edge is the road itself, less the holes beside it.
    z = faces[0][0][2]
    way = [p for p in data["track"]["points"] if abs(p[2] - z) < 2 and 5.24 < p[0] * U + 3.8 < 6.76 and 3.7 < p[1] * U + 2.95 < 4.86]
    line = [Vector((x * U, -y * U, z * U + .0006)) for x, y, z in way]
    for a, b in zip(line, line[1:]):
        if (b - a).length < .1:
            n = Vector((a.y - b.y, b.x - a.x, 0)).normalized() * .003
            lies(m.sheet("satin", "#7a2a1f", [a - n, b - n, b + n, a + n]))


@model("Maze tray")
def maze_tray(m, s, w, d, h):
    m.box("matte", "#1d130d", (w, d, h), soft=0)
    # Each hole is a drilled one: a wall as deep as the board, darker below.
    x0, y0, top = s["x"] * U, -s["y"] * U, .1
    for x, y, r in maze_holes([q["p"] for q in data["shapes"] if q["k"] == "sheet" and q["c"] == "#dcb67f"]):
        bm = bmesh.new()
        rims = [[bm.verts.new((x - x0 + r * math.cos(k * math.pi / 16), y - y0 + r * math.sin(k * math.pi / 16), z)) for k in range(32)] for z in (h, top - .0002)]
        for k in range(32):
            bm.faces.new((rims[0][(k + 1) % 32], rims[0][k], rims[1][k], rims[1][(k + 1) % 32]))      # seen from inside
        m.add(bm, "matte", "#4a2f1c", as_drawn=True)


@model("Maze frame")
def maze_frame(m, s, w, d, h):
    m.box("mahogany", "#e6dcd6", (w, d, h), soft=.004, steps=2, turn=(0, 0, 0))


@model("Maze wall")
def maze_wall(m, s, w, d, h):
    m.box("timber", "#b97c42", (w, d, h), soft=.003, steps=2)


@model("Maze ramp")
def maze_ramp(m, s, w, d, h):
    m.box("timber", "#b97c42", (w, d, h), soft=0)


@model("Marble box")
def marble_box(m, s, w, d, h):
    """An open wooden box full of marbles."""
    for e in (-1, 1):
        m.box("timber", "#d6a05c", (w, .010, h * .86), (0, e * (d / 2 - .005), 0), .002)
        m.box("timber", "#d6a05c", (.010, d - .02, h * .86), (e * (w / 2 - .005), 0, 0), .002)
    m.box("matte", "#2a1c12", (w - .02, d - .02, h * .6), soft=0)
    nx, ny = int((w - .024) / .040), int((d - .024) / .040)
    for i in range(nx):
        for j in range(ny):
            c = m.random.choice(("#2f78b0", "#c23833", "#3a9f6a", "#e6b93c", "#e9ece8", "#6f4b96", "#d87a35"))
            ball(m, "gloss", c, .0195, ((i - (nx - 1) / 2) * .040 + m.random.uniform(-.003, .003), (j - (ny - 1) / 2) * .040 + m.random.uniform(-.003, .003), h * .66 + m.random.uniform(0, .016)), 6, 14)


# ------------------------------------------------------------------ under the tables
@model("Ball return")
def ball_return(m, s, w, d, h):
    m.box("mahogany", "#d9cfca", (w, d, h * .7), soft=.006, steps=2)
    for e in (-1, 1):
        m.box("mahogany", POLISH, (w, .02, h), (0, e * (d / 2 - .010), 0), .005, steps=2)
        m.box("mahogany", POLISH, (.02, d, h), (e * (w / 2 - .010), 0, 0), .005, steps=2)
    m.box("baize", "#17794b", (w - .04, d - .04, .001), (0, 0, h * .7), 0)
    m.printed("plate", (.15, .052), (0, -d / 2 - .0005, h * .5), FRONT)


@model("Cue case")
def cue_case(m, s, w, d, h):
    m.box("leather", "#2c2725", (w, d, h), soft=.014, steps=3)
    m.box("alloy", BRASS, (w + .001, d + .001, .003), (0, 0, h * .55), 0)
    for x in (-.24, .24):
        m.box("alloy", BRASS, (.035, .006, .035), (x, -d / 2 - .002, h * .40), .003)
    m.hose("leather", "#3a2a22", [(x, -d / 2 - y, h * .52) for x, y in ((-.07, 0), (-.06, .022), (-.03, .030), (.03, .030), (.06, .022), (.07, 0))], .007, 8)
    for x in (-w / 2 + .03, w / 2 - .03):
        for y in (-d / 2 + .03, d / 2 - .03):
            m.turned("alloy", BRASS, [(0, .003), (.012, .002), (.016, 0)], (x, y, h), sides=16)


@model("Chip case")
def chip_case(m, s, w, d, h):
    """Ribbed aluminium, corners capped."""
    m.box("steel", "#c2c7cd", (w, d, h), soft=.008, steps=2)
    m.box("satin", "#2a2d33", (w + .001, d + .001, .004), (0, 0, h * .55), 0)
    for k in range(11):
        m.box("steel", "#a9afb6", (w - .05, .006, .0016), (0, (k - 5) * .026, h), 0)
    for x in (-1, 1):
        for y in (-1, 1):
            ball(m, "alloy", "#d5d9de", .017, (x * (w / 2 - .012), y * (d / 2 - .012), h - .012), 6, 14)
        m.box("alloy", "#d5d9de", (.045, .006, .040), (x * .15, -d / 2 - .002, h * .38), .003)
    m.hose("satin", "#22252b", [(x, -d / 2 - y, h * .5) for x, y in ((-.06, 0), (-.05, .024), (.05, .024), (.06, 0))], .008, 8)


@model("Dice tower")
def dice_tower(m, s, w, d, h):
    """Lying on its side, a tower of wood with its steps showing, and a few dice that came out."""
    m.box("mahogany", POLISH, (w, d * .72, h * .74), (0, d * .14, 0), .006, steps=2)
    for e in (-1, 1):
        for k in range(4):
            m.box("mahogany", "#cbb8ae", (w * .18, d * .09, h * .26), (e * w * .38, d * .14 + (k - 1.5) * d * .20, h * .74), .004)
    m.box("mahogany", "#cbb8ae", (w, d * .27, .016), (0, -d * .36, 0), .004)
    for x, k in ((-.09, 0), (0, 1), (.085, 2)):
        die(m, .062, (x, -d * .36, .016), ("#b3261e", "#f1ead6", "#2c6a4a")[k], ("#f6f1e4", "#1b1c20", "#f6f1e4")[k], .4 * k - .3)


# ------------------------------------------------------------------ what stands along the road
def bricks(m, w, d, h):
    """Painted wooden building bricks, a long one or two short, and one across the top."""
    cut = m.random.choice((.33, .5, .62)) if w > .12 else .5
    k = m.random.randrange(7)
    low = h if h < .055 else h * .58
    for x0, x1, j in ((0, cut, 0), (cut, 1, 1)):
        m.box("painted" if (k + j) % 3 else "timber", PAINT[(k + j * 2) % 7] if (k + j) % 3 else "#e2b06e", ((x1 - x0) * w - .001, d, low - .0006), (((x0 + x1) / 2 - .5) * w, 0, 0), .0035, steps=2)
    if low < h:
        off = m.random.uniform(-.12, .12) * w
        m.box("painted", PAINT[(k + 4) % 7], (w * .62, d * .92, h - low), (off, 0, low), .0035, (0, 0, m.random.uniform(-.05, .05)), 2)


def domino_stack(m, w, d, h):
    """Dominoes laid like bricks, the top ones face up."""
    layers, n = max(3, round(h / .0135)), max(1, round(w / .0505))
    high, wide = h / layers, w / n
    pale = m.random.random() < .6
    body, dots = ("#ece3cd", "#1b1c20") if pale else ("#212328", "#f0ead8")
    for k in range(layers):
        last = k == layers - 1
        for j in range(n if k % 2 == 0 or last else 1):
            one = k % 2 == 0 or last
            m.box("gloss", body if one else toned(body, .93), (wide - .0012 if one else w - .004, (d if one else d * .96) - .002, high - .0006), (((j + .5) / n - .5) * w if one else 0, 0, k * high), .0016)
    for j in range(n):
        x = ((j + .5) / n - .5) * w
        m.flat("satin", dots, [(-.016, -.0005), (.016, -.0005), (.016, .0005), (-.016, .0005)], (x, 0, h))
        for e in (-1, 1):
            for a, b in ((((0, 0),), ((-1, -1), (1, 1)), ((-1, -1), (0, 0), (1, 1)), ((-1, -1), (1, 1), (-1, 1), (1, -1)))[m.random.randrange(4)]):
                m.flat("satin", dots, ring(.0024, 1, 7), (x + a * .008, e * d * .25 + b * .0065, h))


def decks(m, w, d, h):
    """Packs of cards."""
    n = max(1, round(w / .088))
    for j in range(n):
        x, layers = ((j + .5) / n - .5) * w, max(2, round(h / .021))
        for k in range(layers):
            c = ("#8f2230", "#1f3f66", "#2c5a44", "#26282d")[(j + k * 3 + m.random.randrange(2)) % 4]
            m.box("card", c, (w / n - .003, d - .002, h / layers - .0004), (x, 0, k * h / layers), .001, (0, 0, m.random.uniform(-.04, .04)))
            m.box("satin", "#ece3cd", (w / n - .02, .0006, h / layers * .45), (x, -d / 2 - .0002, (k + .25) * h / layers), 0)
        for k, r in enumerate((.42, .34, .16)):                # a diamond on the lid
            m.flat("satin", ("#d2a24a", c, "#ece3cd")[k], [(x, -d * r), (x + d * r * .8, 0), (x, d * r), (x - d * r * .8, 0)], (0, 0, h + .0003 + k * .0002))


def chips(m, w, d, h):
    """Stacks of gaming chips."""
    n = max(1, round(w / .0505))
    for j in range(n):
        x, r = ((j + .5) / n - .5) * w, min(w / n, d) / 2 - .001
        high, z = h * m.random.uniform(.8, 1), 0
        while z < high - .004:
            step = min(high - z, .0042 * m.random.randint(2, 6))
            c = m.random.choice(("#a8322a", "#1f4f86", "#22252b", "#2c6a4a", "#e6dfcc"))
            m.turned("satin", c, [(r, z), (r, z + step)] if z + step < high - .0005 else [(r, z), (r, z + step - .001), (r - .001, z + step), (0, z + step)], (x, 0, 0), sides=16)
            z += step
            last = c
        m.flat("satin", "#f1ead6" if last != "#e6dfcc" else "#a8322a", ring(r * .62, 1, 14), (x, 0, high + .0003))
        m.flat("satin", last, ring(r * .48, 1, 14), (x, 0, high + .0005))


def dice_row(m, w, d, h):
    size = min(d, h)
    n = max(1, int(w / size))
    c = m.random.randrange(3)
    for j in range(n):
        die(m, size - .002, (((j + .5) / n - .5) * w, 0, 0), ("#b3261e", "#f1ead6", "#1f4f86")[c], ("#f6f1e4", "#1b1c20", "#f6f1e4")[c], m.random.uniform(-.09, .09) + math.pi / 2 * m.random.randrange(4), face=m.random.randrange(6))


def draughts(m, w, d, h):
    """A row of draughts on their edges, in a wooden rack."""
    r = min(d, h) / 2 - .001
    m.box("timber", "#c08a4c", (w, d, .010), soft=.002)
    n = max(3, int((w - .012) / .0155))
    for j in range(n):
        x = ((j + .5) / n - .5) * (w - .012)
        m.turned("gloss", "#a8322a" if j < n // 2 else "#211e1d", [(0, 0), (r * .96, 0), (r, .002), (r, .0105), (r * .96, .0125), (0, .0125)], (x - .0062, 0, r + .002), (0, math.pi / 2, 0), 16)
    for e in (-1, 1):
        m.box("timber", "#c08a4c", (.006, d, h * .8), (e * (w / 2 - .003), 0, 0), .002)


def boxed(m, w, d, h):
    """Small games."""
    layers = max(1, round(h / .038))
    for k in range(layers):
        game(m, m.random.randrange(7), w - .003 - .012 * k, d - .002, h / layers, (m.random.uniform(-.004, .004), 0, k * h / layers))


GLYPHS = {}


def glyph(m, colour, letter, high, spot, way):
    """One letter. Each is only cut once: making text is slow."""
    if letter not in GLYPHS:
        made = m.text("satin", colour, letter, 1)
        mesh = made.data
        GLYPHS[letter] = [tuple(v.co) for v in mesh.vertices], [tuple(q.vertices) for q in mesh.polygons]
        m.made.pop()
        m.names.pop()
        bpy.data.objects.remove(made)
    verts, faces = GLYPHS[letter]
    bm = bmesh.new()
    new = [bm.verts.new((x * high, y * high, 0)) for x, y, _ in verts]
    for f in faces:
        bm.faces.new([new[k] for k in f])
    m.add(bm, "satin", colour, spot, way, smooth=False, as_drawn=True)


def letters(m, w, d, h):
    """Alphabet blocks."""
    size = min(d, h)
    n = max(1, round(w / size))
    for j in range(n):
        c, turn = PAINT[m.random.randrange(7)], m.random.uniform(-.07, .07)
        c = c if c != "#e3d9c2" else PAINT[0]
        with m.moved((((j + .5) / n - .5) * w, 0, 0), turn):
            side = min(size, w / n) - .002
            m.box("timber", "#ecc48b", (side, side, h - .001), soft=.003, steps=2)
            t = side * .40
            for spot, way in (((0, 0, h - .0006), (0, 0, 0)), ((0, -side / 2 - .0004, h / 2), FRONT), ((side / 2 + .0004, 0, h / 2), RIGHT)):
                m.flat("satin", c, [(-t, -t), (t, -t), (t, t), (-t, t)], spot, way)
                up = Vector((0, 0, .0004)) if way == (0, 0, 0) else Vector((0, -.0004, 0)) if way is FRONT else Vector((.0004, 0, 0))
                glyph(m, "#f4efe2", m.random.choice("AEFHKLMNTXZRVW"), side * .46, tuple(Vector(spot) + up), way)


def pegs(m, w, d, h):
    """Playing pieces waiting for their game."""
    n = max(1, round(w / .030))
    c = m.random.randrange(7)
    for j in range(n):
        for e in ((-1, 1) if d > .05 else (-1, 1)):
            r = .0115
            m.turned("gloss", PAINT[(c + j) % 7], [(0, 0), (r, 0), (r, .004), (r * .45, h * .55), (r * .36, h * .62), *((r * .66 * math.sin(t), h - r * .7 - r * .7 * math.cos(t)) for t in (math.pi * k / 5 for k in range(2, 6)))], (((j + .5) / n - .5) * w, e * d * .24, 0), sides=12)


def top(m, w, d, h):
    """A spinning top, at rest on its side of a coin of wood."""
    r = min(w, d) / 2 - .001
    c = m.random.randrange(7)
    m.turned("gloss", PAINT[c], [(0, 0), (.004, .002), (r * .8, h * .34), (r, h * .46)], sides=20)
    m.turned("gloss", PAINT[(c + 3) % 7], [(r, h * .46), (r * .96, h * .56), (r * .35, h * .66)], sides=20)
    m.turned("timber", "#e2b06e", [(r * .35, h * .66), (.005, h * .72), (.005, h * .97), (0, h)], sides=12)


# No dominoes in "wood": the giant ones that fall stand there, and must not look like part of the edge.
LONG = {"tv": (bricks, letters, boxed, bricks), "cards": (chips, decks, dice_row, domino_stack), "wood": (boxed, draughts, bricks, letters), "maze": (draughts, bricks, chips, boxed)}
SHORT = {"tv": (letters, top, dice_row), "cards": (dice_row, chips, decks), "wood": (letters, pegs, draughts), "maze": (pegs, top, chips)}
before = [None, None]


@model("Edge block")
def edge_block(m, s, w, d, h):
    """Solid things that games are played with, each filling the space a car hits. Neighbours differ; each corner of the room has its own."""
    x, y = s["x"] * U + 3.8, s["y"] * U + 2.95
    zone = "tv" if x < 1.7 else "cards" if y < 2.95 and x > 4 else "maze" if x > 4.6 else "wood"
    kinds = [k for k in (LONG if w > .09 else SHORT)[zone] if k not in before]
    make = m.random.choice(kinds)
    before[:] = [before[1], make]
    # Told apart from either side: letters and pips turn to whichever way the driver reads them.
    turned = math.cos(s.get("heading", 0) + math.pi / 4) < 0
    with m.moved(turn=math.pi if turned else 0):
        make(m, w, d, h)


RUG = .55, 3.9, 3.78, 5.56                              # m: from x to x and y to y


# ------------------------------------------------------------------ what the layout does not know about: nothing a car can hit
def around():
    m = Maker("Around", None)
    # A rug under the television corner and the sweeps.
    x0, x1, y0, y1 = RUG
    for inset, colour in ((0, "#22384a"), (.05, "#d9c79c"), (.066, "#22384a"), (.15, "#a8483a"), (.162, "#2d4a5e")):
        a, b = at(x0 + inset, y1 - inset), at(x1 - inset, y0 + inset)
        z = {0: .0004, .05: .0009, .066: .0014, .15: .0019, .162: .0024}[inset]
        lies(m.sheet("rug", colour, [(a[0], a[1], z), (b[0], a[1], z), (b[0], b[1], z), (a[0], b[1], z)]))
    for i in range(6):
        for j in range(3):
            x, y = at(x0 + .36 + i * (x1 - x0 - .72) / 5, y0 + .36 + j * (y1 - y0 - .72) / 2)
            for r, colour in ((.13, "#d9c79c"), (.115, "#a8483a"), (.06, "#d9c79c")):
                lies(m.flat("rug", colour, [(0, r), (r, 0), (0, -r), (-r, 0)], (x, y, {.13: .0029, .115: .0034, .06: .0039}[r])))
    # Fringe at its two ends.
    # Knotted tassels, no two lying quite alike, and a bound edge standing a little proud all the way round.
    for x, e in ((x0, -1), (x1, 1)):
        for k in range(150):
            px, py = at(x, y0 + (k + .5 + m.random.uniform(-.3, .3)) * (y1 - y0) / 150)
            long, lean, wide = m.random.uniform(.026, .040), m.random.gauss(0, .16), m.random.uniform(.0018, .0030)
            tip = (e * long * math.cos(lean), long * math.sin(lean))
            lies(m.flat("rug", toned("#d9c79c", m.random.uniform(.86, 1.04)), [(0, -wide), (tip[0], tip[1] - wide * 1.6), (tip[0], tip[1] + wide * 1.6), (0, wide)], (px, py, .0003 + k % 3 * .0001)))
            lies(m.flat("rug", "#b9a57c", ring(.0034, 1, 6), (px + e * .003, py, .0008)))
    a, b = at(x0, y1), at(x1, y0)
    m.hose("rug", "#1a2c3a", [(a[0], a[1], .0018), (b[0], a[1], .0018), (b[0], b[1], .0018), (a[0], b[1], .0018)], .0042, 8, closed=True, flat=.6)

    # The console's two pads on the stand, and the lead to the big arcade controller, taped down where the road crosses it.
    for (x, y), turn in ((at(.23, 2.92), -1.3), (at(.22, 3.14), -1.75)):
        with m.moved((x, y, .34), turn):
            office.controller(m, None, .16, .11, .03)
    pts = [(.30, 2.52, .345), (.35, 2.56, .345), (.372, 2.60, .30), (.375, 2.62, .05), (.40, 2.70, .004), (.46, 2.95, .003), (.42, 3.25, .003), (.50, 3.6, .003), (.44, 3.95, .003), (.55, 4.2, .003), (.58, 4.34, .004)]
    line = []
    for k in range(len(pts) - 1):
        p = [Vector((*at(q[0], q[1]), q[2])) for q in (pts[max(0, k - 1)], pts[k], pts[k + 1], pts[min(len(pts) - 1, k + 2)])]
        for t in (j / 6 for j in range(6)):
            line.append(.5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3))
    m.hose("satin", "#1c1d21", line, .0032, 6)

    # Collars round the pop-up game's buttons.
    for b in data["hazards"]["buttons"]:
        x, y, z = b["x"] * U, -b["y"] * U, b["z"] * U
        lies(m.flat("satin", "#0d0e11", ring(b["radius"] * U + .008, 1, 32), (x, y, z + .0008)))
