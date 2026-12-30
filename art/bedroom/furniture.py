"""The Bedroom's room and furniture: floor, walls and what hangs on them, the wardrobe, the desk and what stands on it, the bedside
table, and the three boards that cars go up and down by."""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import making
from making import FRONT, RIGHT, U, Maker, linear, ring, toned
from pieces import MID, mixed, MODELS, OAK, PINE, ROOM, WHITE, data, grid, model, on, plan, room_kit, where, wrapped
import bedding

pick = random.Random(17)
skip = lambda *_: None
RUG = next(([min(p[0] for p in s["p"]) * U + MID[0], min(p[1] for p in s["p"]) * U + MID[1], max(p[0] for p in s["p"]) * U + MID[0], max(p[1] for p in s["p"]) * U + MID[1]] for s in data["shapes"] if s["n"] == "Rug"), None)
DESK = .74                                                # how high its top is, as in build-bedroom.mjs
WHITE_PAINT, STEEL = "#eeeae2", "#3a3d44"
# What cars hit under a top that has a model of its own, and what the layout only needs for them to drive on.
MODELS.update({"bench": skip, "Skirting": skip, "Longboard": skip, "Snowboard": skip, "Mirror": skip, "mirror": skip, "Low wall": skip})


CARPET = "#a89c8e"
making.FINISHES["void"] = dict(rough=1, shiny=0)             # past the edge of the stage


def carpet_tone():
    """What colour the carpet is at each spot, in metres across the room: it is paler where it is walked on and where the cars go round, darker and dustier under the bed and along the skirting."""
    points, pick = data["track"]["points"][::6], random.Random(8)
    w, d = ROOM[0], ROOM[1]
    b = data["hazards"]["bed"]
    worn = [(pick.uniform(.5, w - .5), pick.uniform(.5, d - .5), pick.uniform(.25, .6), pick.uniform(-.05, .06)) for _ in range(26)]
    # Where a hoover last went: broad lanes, the pile brushed one way and then the other. Where feet go: from the door, at the front left, to the bed, the desk and the wardrobe.
    lanes = lambda x, y: .035 * math.tanh(3 * math.sin((x * .8 + y * .6) * 2 * math.pi / .62 + .8 * math.sin(y * 2.1))) * (.5 + .5 * math.sin(x * 1.3 + 2) * math.sin(y * 1.1))
    trodden = [((1.4, 6.2), (2.4, 4.6)), ((2.4, 4.6), (4.6, 3.2)), ((2.4, 4.6), (1.5, 3.3)), ((1.5, 3.3), (1.9, 1.2)), ((4.6, 3.2), (5.2, 1.7))]
    def path(x, y):
        best = 9
        for (ax, ay), (bx, by) in trodden:
            t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
            best = min(best, math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t))
        return best
    base = linear(CARPET)
    def tone(x, y):
        ux, uy = (x - MID[0]) / U, (y - MID[1]) / U
        road = min(math.hypot(p[0] - ux, p[1] - uy) for p in points if abs(p[2]) < 30) * U
        k = 1 + .07 * math.exp(-(road / .16) ** 2)                                           # flattened where the cars go round
        k -= .16 * (b["x0"] - 20 < ux < b["x1"] + 20 and b["y0"] - 20 < uy < b["y1"] + 20)       # dust and dark under the bed
        k -= .07 * math.exp(-min(x, y, w - x, d - y) / .09)                                  # where no hoover reaches
        k += lanes(x, y) - .10 * math.exp(-(path(x, y) / .20) ** 2)                          # grey where feet go
        k += sum(deep * math.exp(-((x - px) ** 2 + (y - py) ** 2) / r ** 2) for px, py, r, deep in worn)
        return tuple(c * k * f for c, f in zip(base, (1, 1 - .02 * (k < .95), 1 - .05 * (k < .95))))
    return tone


@model("floor")
def floor(m, s, *_):
    """Fitted carpet, wall to wall: a short twist pile in a warm grey, which keeps the marks of what has stood on it. One sheet, so that the light on it is baked in one piece."""
    m = Maker("floor", "")
    w, d, step, tone, base = ROOM[0], ROOM[1], .07, carpet_tone(), linear(CARPET)
    nx, ny = round(w / step), round(d / step)
    rows = [[((-w / 2 + w * i / nx, d / 2 - d * j / ny, 0), (w * i / nx, d * j / ny)) for j in range(ny + 1)] for i in range(nx + 1)]
    sheet = grid(m, "pile", "#ffffff", rows)
    tint = sheet.data.color_attributes["Tint"].data
    shades = [tone(v.co.x + MID[0], MID[1] - v.co.y) for v in sheet.data.vertices]
    for loop in sheet.data.loops:
        tint[loop.index].color = (*shades[loop.vertex_index], 1)
    # What has been spilt over the years and never came out: rings and splashes, soaked into the same pile.
    size, stain = making.FINISHES["pile"]["tile"], random.Random(77)
    for cx, cy, r, ink, ring_ in ((2.05, 5.6, .085, "#6f5a45", 1), (3.5, 5.62, .11, "#7a6a58", 0), (4.45, 5.6, .06, "#5f4a3c", 1), (5.95, 5.62, .12, "#7c5f58", 0), (3.05, 4.55, .10, "#6b665c", 0), (1.62, 5.45, .05, "#4d4a55", 0),
                                 (2.0, 3.25, .13, "#73614c", 1), (4.9, 4.55, .09, "#6d5a4d", 1), (7.25, 5.6, .10, "#6a6f60", 0), (3.6, 3.75, .10, "#77624c", 0), (7.2, .82, .07, "#6b5a48", 1), (5.05, 2.75, .08, "#5d5f68", 0)):
        wobble = [stain.uniform(.8, 1.2) for _ in range(9)]
        edge = lambda a: r * (1 + .16 * math.sin(3 * a + wobble[0] * 9) + .09 * math.sin(5 * a + wobble[1] * 7) + .05 * math.sin(9 * a + wobble[2] * 5))
        rings = [(0, .16 if ring_ else .34), (.55, .20 if ring_ else .36), (.80, .30 if ring_ else .34), (.90, .62), (.96, .50), (1.0, .0)]
        rows = [[(on(cx + edge(a) * f - MID[0], cy + edge(a) * .8 * f - MID[1], .0009), (cx + edge(a) * f, cy + edge(a) * .8 * f)) for a in (k * 2 * math.pi / 30 for k in range(31))] for f, _ in rings]
        blot = grid(m, "pile", "#ffffff", rows[1:], flip=True)
        tones = blot.data.color_attributes["Tint"].data
        for loop in blot.data.loops:
            co = blot.data.vertices[loop.vertex_index].co
            px, py = co.x + MID[0] - cx, MID[1] - co.y - cy
            f = math.hypot(px, py / .8) / edge(math.atan2(py / .8, px))
            hard = np.interp(f, [q for q, _ in rings], [q for _, q in rings])
            tones[loop.index].color = (*(p_ + (q_ - p_) * float(hard) for p_, q_ in zip(base, linear(ink))), 1)
        middle = bmesh.new()
        layer = middle.loops.layers.uv.new("UVMap")
        face = middle.faces.new([middle.verts.new(p) for p, _ in rows[1][:-1]])
        for loop in face.loops:
            loop[layer].uv = (loop.vert.co.x + MID[0]) / size, (MID[1] - loop.vert.co.y) / size
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
        m.add(middle, "pile", [((p_ + (q_ - p_) * rings[1][1]) * 12.92 if p_ + (q_ - p_) * rings[1][1] < .0031308 else 1.055 * (p_ + (q_ - p_) * rings[1][1]) ** (1 / 2.4) - .055) for p_, q_ in zip(base, linear(ink))], own_uv=True, as_drawn=True)


# ------------------------------------------------------------------ the walls
BLUE = "#aebfd2"


@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    """Painted plaster, with a skirting board. What hangs on them is on_walls(), below."""
    along, tall = w > d, 2.5
    long, face = max(w, d), min(w, d) / 2
    m.box("wall", BLUE if along else toned(BLUE, .96), (w, d, tall), soft=0)
    put = lambda material, colour, u, z, wide, high, thick, out=0.0, soft=.002: m.box(
        material, colour, (wide, thick, high) if along else (thick, wide, high), (u, -face - out - thick / 2, z) if along else (face + out + thick / 2, u, z), soft)
    put("painted", "#f4f1ea", 0, 0, long, .11, .016, 0, .005)


def poster(m, x, z, wide, high, paper, inks, words, lean=0.0, wall="back"):
    """A poster stuck up with tape at its corners: bands of colour, a shape or two and a word. `x` is along the wall, `z` up to its lower edge."""
    face = .0012
    at = (lambda u, v, out=0.0: on(x + u, face + out, z + v)) if wall == "back" else (lambda u, v, out=0.0: on(face + out, x - u, z + v))
    turn = (math.pi / 2, lean, 0) if wall == "back" else (math.pi / 2, lean, math.pi / 2)
    size = lambda a, b: (a, .0006, b) if wall == "back" else (.0006, a, b)
    with m.moved(at(0, 0), 0):
        pass
    m.box("card", paper, size(wide, high), at(0, 0), 0)
    bands = len(inks)
    for i, ink in enumerate(inks):
        m.box("card", ink, size(wide * .86, high * .5 / bands), at(0, high * (.38 + .5 * i / bands), .0005), 0)
    m.text("satin", inks[0], words, high * .11, at(0, high * .2, .001), turn, wide=wide * .8)
    for sx in (-1, 1):
        for top in (0, 1):
            m.box("tape", "#efe6c8", size(.03, .014), at(sx * (wide / 2 - .008), top * (high - .012) - .001, .0012), 0)


def on_walls():
    """Posters, a shelf of trophies, the window's frame and its blind, and the string of lights along the top of the back wall."""
    m = plan("On the walls")
    poster(m, 1.52, 2.02, .42, .32, "#16181d", ["#e8793f", "#e3c15a", "#7fb7b2"], "DRIFT")                    # over the wardrobe, hardly seen
    poster(m, 3.4, 1.28, .62, .84, "#1b2233", ["#e8793f", "#f1ede2", "#7fb7b2", "#e3c15a"], "NIGHT CIRCUIT")
    poster(m, 2.86, 1.42, .34, .46, "#f1ede2", ["#c7533f", "#2b426b"], "SK8", lean=.06)
    poster(m, 1.55, 1.25, .5, .7, "#f1ede2", ["#2b426b", "#e8793f", "#7fb7b2"], "RALLY 7", wall="left")
    poster(m, 5.2, 1.05, .7, .5, "#20262f", ["#e3c15a", "#d98aa6"], "LEDGE GP", wall="left")
    # The window: a white frame in the wall, glass, and a blind of wide slats, half open.
    win = WINDOW
    wide, high, mid = win["x1"] - win["x0"], win["top"] - win["sill"], (win["x0"] + win["x1"]) / 2
    for u, v, a, b in ((0, 0, wide + .1, .05), (0, high, wide + .1, .05), (-wide / 2 - .025, 0, .05, high + .05), (wide / 2 + .025, 0, .05, high + .05), (0, 0, .05, high)):
        m.box("painted", "#f4f1ea", (a, .03, b), on(mid + u, .014, win["sill"] + v), .004)
    m.box("glass", "#cfe2ee", (wide, .002, high), on(mid, .004, win["sill"]), 0)
    m.box("painted", "#f4f1ea", (wide + .2, .09, .03), on(mid, .045, win["sill"] - .03), .006)
    for k in range(int(high / .15)):
        m.box("timber", "#e9dcc3", (wide - .02, .05, .006), on(mid, .045, win["sill"] + .06 + k * .15), .002, turn=(.5, 0, 0))
    # A shelf on brackets on the left wall, over the desk, with three trophies and a row of books.
    m.box("timber", PINE, (.2, 1.3, .024), on(.1, 3.5, 1.5), .004)
    for y in (3.05, 3.95):
        m.box("alloy", "#c8ccd2", (.16, .012, .1), on(.09, y, 1.4), .002)
    for i, (y, tall, gold) in enumerate(((3.1, .16, "#d9b23d"), (3.25, .12, "#b9bdc4"), (3.38, .1, "#b9773d"))):
        m.box("timber", "#3a2b22", (.06, .06, .03), on(.11, y, 1.524), .004)
        m.turned("alloy", gold, [(.006, 0), (.008, .02), (.026, tall * .55), (.03, tall), (.026, tall), (.02, tall * .6), (0, tall * .56)], on(.11, y, 1.554), sides=18)
    room_kit.book_row(Maker("Shelf books", "", (.11 - MID[0]) / U, (3.75 - MID[1]) / U, 1.524 / U, -math.pi / 2), .34, .14, .2, (3, 21, 8, 30, 14, 26, 11, 35))
    # Fairy lights along the picture rail of the back wall: the bulbs glow in what the room reflects.
    line = [Vector(on(.3 + i * .12, .012, 2.18 + .035 * math.sin(i * 1.9) - .05 * math.sin(math.pi * (i % 8) / 8))) for i in range(66)]
    m.hose("matte", "#2c2f35", line, .0025, sides=5)
    for i, p in enumerate(line[::2]):
        m.pebble("lit", ("#ffd9a0", "#ff9fb8", "#9fd8ff", "#c9f0a8")[i % 4], (.018, .018, .024), (p.x, p.y - .004, p.z - .028), square=0, cuts=3)


WINDOW = dict(x0=4.9, x1=7.5, sill=.95, top=2.2)


def through_window(place, to_sun, back):
    """How much of the sun gets in, 0 to 1. It comes in through the whole of the back wall, whose face is at `back`, as the other rooms'
    does, between the wide slats of a blind that is half open, and past the uprights of a tall window's frame. The further a shadow
    falls the softer it is, so the slats are plain on the bed and all but gone by the front of the room."""
    x, y, z = (place[:, :, k] for k in range(3))
    sx, sy, sz = to_sun
    far = np.clip((back - y) / sy, .02, None)              # along the ray, to the wall
    u, v = x + sx * far, z + sz * far
    blur = far * .024 + .006

    def bars(t, every, wide, first=0.0):
        d = np.abs((t - first + every / 2) % every - every / 2)
        return .5 * (np.tanh((d + wide / 2) / blur) - np.tanh((d - wide / 2) / blur))
    return (1 - .82 * bars(v, .15, .066, .03)) * (1 - .7 * bars(u, 1.3, .08, .35))


def lamps():
    """More lights to bake with the sky: the monitor's glow on the desk, and the lights strung along the back wall."""
    out = []
    glow = bpy.data.lights.new("Monitor light", "AREA")
    glow.energy, glow.color, glow.shape, glow.size, glow.size_y = 3.2, (.45, .68, 1), "RECTANGLE", .8, .4
    lamp = bpy.data.objects.new("Monitor light", glow)
    lamp.location = on(.2 - MID[0], 3.55 - MID[1], DESK + .26)
    lamp.rotation_euler = Vector((-1, 0, .1)).to_track_quat("Z", "Y").to_euler()
    out.append(lamp)
    for i, (x, colour) in enumerate(((1.2, (1, .62, .72)), (3.4, (1, .85, .6)), (5.6, (.62, .85, 1)), (7.6, (.8, 1, .68)))):
        light = bpy.data.lights.new("Fairy lights", "POINT")
        light.energy, light.color, light.shadow_soft_size = 2.2, colour, .25
        lamp = bpy.data.objects.new("Fairy lights", light)
        lamp.location = on(x - MID[0], .12 - MID[1], 2.1)
        out.append(lamp)
    for lamp in out:
        bpy.context.scene.collection.objects.link(lamp)
    return out


def ledges():
    """Past the two walls the camera looks in over: they are cut off low, as a doll's house's are, and show their plaster and what they are built of."""
    m = plan("Cut walls")
    w, d, high, thick = ROOM[0], ROOM[1], .16, .14
    for x0, y0, x1, y1 in ((w, -.06, w + thick, d + thick), (-.06, d, w, d + thick)):
        m.box("wall", "#d9d2c4", (x1 - x0, y1 - y0, high), on((x0 + x1) / 2, (y0 + y1) / 2, 0), .004)
        m.box("painted", "#f4f1ea", (x1 - x0 - .004, y1 - y0 - .004, .012), on((x0 + x1) / 2, (y0 + y1) / 2, high), .003)
    m.box("painted", "#f4f1ea", (.016, d, .11), on(w - .008, d / 2, 0), .005)
    m.box("painted", "#f4f1ea", (w, .016, .11), on(w / 2, d - .008, 0), .005)
    # Beyond them, the boards of the landing.
    # Beyond them nothing: dark, as past the edge of a stage.
    m.box("void", "#17191f", (w + 2.4, 1.2, .01), on(w / 2 + .6, d + thick + .6, -.01), 0)
    m.box("void", "#17191f", (1.2, d + .3, .01), on(w + thick + .6, d / 2, -.01), 0)


# ------------------------------------------------------------------ the wardrobe
@model("Wardrobe")
def wardrobe(m, s, w, d, h):
    """Four doors wide, painted white with pine knobs. Its right-hand door is the game's, and flies open (moving.py): behind it clothes on
    hangers, and more than the shelves below them will hold."""
    leaf, t = .47, .018
    m.box("painted", WHITE_PAINT, (w, d - .02, h - .08), (0, .01, .08), .003)
    m.box("painted", toned(WHITE_PAINT, .9), (w - .04, d - .06, .08), (0, 0, 0), .002)
    m.box("timber", PINE, (w + .03, d + .02, .03), (0, 0, h - .03), .008, steps=2)
    doors = w - leaf
    for i in range(3):
        x = -w / 2 + (i + .5) * doors / 3
        m.box("painted", toned(WHITE_PAINT, 1.02), (doors / 3 - .006, t, h - .13), (x, -d / 2 + .004, .1), .004, steps=2)
        m.box("painted", toned(WHITE_PAINT, .97), (doors / 3 - .09, .003, h - .3), (x, -d / 2 - .006, .18), .001)
        m.turned("timber", PINE, [(.008, 0), (.008, .012), (.017, .018), (.018, .026), (.012, .032), (0, .034)], (x + (doors / 6 - .04) * (1 if i % 2 == 0 else -1), -d / 2 - .006, .95), FRONT, sides=18)
    # The open quarter: dark inside, a rail of clothes, and below it shelves stuffed full.
    x0 = w / 2 - leaf
    m.box("matte", "#1d1b1a", (leaf - .02, .004, h - .14), (x0 + leaf / 2, -d / 2 + .05, .1), 0)
    m.rod("alloy", "#b9bdc4", (x0 + .02, -d / 2 + .16, h - .22), (w / 2 - .02, -d / 2 + .16, h - .22), .008, 8)
    for i, (colour, material, long) in enumerate((("#c7533f", "cloth", .62), ("#2f3a52", "cloth", .78), ("#e9e4d8", "knit", .56), ("#3f8f8a", "cloth", .7), ("#6f8db8", "denim", .9), ("#d9a441", "knit", .6), ("#8a7fb5", "cloth", .66))):
        x = x0 + .05 + i * (leaf - .1) / 6
        m.box(material, colour, (.045, .3, long), (x, -d / 2 + .2, h - .27 - long), .018, steps=2)
    for k, z in enumerate((.1, .42)):
        m.box("painted", WHITE_PAINT, (leaf - .03, d - .1, .016), (x0 + leaf / 2, .03, z + .28), .002)
        for i in range(4):
            mat, colour = bedding.GARMENTS[(i * 3 + k) % len(bedding.GARMENTS)]
            m.box(mat, colour, (.2, .22, .06), (x0 + .13 + (i % 2) * .21, -d / 2 + .16 + .02 * (i % 3), z + (i // 2) * .065), .022, steps=3, turn=(0, 0, .1 * (i - 1.5)))
    # A sleeve and a trouser leg hang out of it, over the edge of the shelf.
    for x, colour, material in ((x0 + .12, "#c7533f", "cloth"), (x0 + .33, "#4d6a95", "denim")):
        m.hose(material, colour, [(x, -d / 2 + .1, .72), (x + .01, -d / 2 - .01, .715), (x + .02, -d / 2 - .03, .62), (x + .02, -d / 2 - .032, .46)], [.035, .035, .033, .03], sides=8, flat=.5)
    # On top: a suitcase and a box, out of the way.
    m.box("plastic", "#6f7f93", (.7, .42, .22), (-w / 2 + .5, .02, h), .03, steps=3, corner=.04)
    m.box("card", "#c9a777", (.44, .34, .26), (.1, .04, h), .004, turn=(0, 0, .12))


# ------------------------------------------------------------------ the desk
@model("Desk")
def desk(m, s, w, d, h):
    """A pine top on white trestle legs, with a drawer unit under its far end. It stands against the left wall: x here is out into the room."""
    top = h + .004
    m.boards("timber", "#f0d4a4", (w, d, .034), (0, 0, top - .034), .006)
    for y in (-d / 2 + .16, .28):
        for x in (-w / 2 + .06, w / 2 - .06):
            m.box("painted", WHITE_PAINT, (.04, .04, top - .034), (x, y, 0), .004)
        m.box("painted", WHITE_PAINT, (w - .12, .03, .03), (0, y, .16), .004)
        m.box("painted", WHITE_PAINT, (w - .12, .03, .05), (0, y, top - .09), .004)
    m.box("painted", WHITE_PAINT, (w - .06, .5, top - .06), (0, d / 2 - .29, .02), .004)
    for k in range(3):
        z = .05 + k * (top - .12) / 3
        m.box("painted", toned(WHITE_PAINT, 1.02), (.012, .46, (top - .12) / 3 - .014), (w / 2 - .028, d / 2 - .29, z), .003)
        m.box("timber", PINE, (.014, .14, .014), (w / 2 - .016, d / 2 - .29, z + (top - .12) / 6 - .012), .004)
    # A mat under the keyboard and the mouse, and the lead from the lamp.
    m.box("cloth", "#22252b", (.44, .9, .004), (.07, .02, top), .0015, corner=.02)
    m.box("satin", "#17191d", (.062, .11, .034), (.2, -.42, top + .004), .014, steps=3, corner=.02)            # the mouse


@model("Monitor")
def monitor(m, s, w, d, h):
    """A wide curved screen on a stand, switched on: the game is paused at the menu."""
    stand = .1
    m.box("alloy", "#2a2c31", (.28, d * 2.4, .012), (0, .02, 0), .004, corner=.03)
    m.box("alloy", "#2a2c31", (.05, .03, stand + .08), (0, .04, 0), .006)
    rows, n = [], 24
    for i in range(n + 1):
        u = i / n - .5
        bow = .05 * (1 - (2 * u) ** 2)
        rows.append([((u * w, bow - .02, stand + v * (h - stand)), (u * w, v * (h - stand))) for v in (0, 1)])
    grid(m, "satin", "#141519", rows, tile=1)
    grid(m, "lit", "#1c2b4d", [[((x, y - .003, stand + .014 + v * (h - stand - .028)), uv) for (x, y, _), uv in ((row[0][0], row[0][1]),) for v in (0, 1)] for row in rows[1:-1]], tile=1, flip=True)
    # What is on it: the game's menu. A title, three choices with one picked out, a row of tracks to choose from, and a clock in the corner.
    face, tall = -.006 + .05 - .0245, h - stand
    m.box("lit", "#ffb072", (w * .3, .0006, tall * .12), (0, face, stand + tall * .74), 0)
    for k, colour in enumerate(("#f1ede2", "#6f86b5", "#6f86b5")):
        m.box("lit", colour, (w * (.2 - .03 * k), .0006, tall * .05), (0, face, stand + tall * (.58 - .1 * k)), 0)
    m.box("lit", "#ffb072", (.012, .0006, tall * .05), (-w * .12, face, stand + tall * .58), 0)
    for k, colour in enumerate(("#6fae5a", "#c7533f", "#e3c15a", "#8a7fb5")):
        m.box("lit", colour, (w * .07, .0006, tall * .13), ((k - 1.5) * w * .09, face + .0002, stand + tall * .14), 0)
    m.box("lit", "#9fb4dd", (w * .05, .0006, tall * .035), (w * .2, face + .004, stand + tall * .88), 0)


@model("Computer")
def computer(m, s, w, d, h):
    """A tower with a glass side and coloured fans inside it."""
    m.box("satin", "#1d1f23", (w, d, h), soft=.006, steps=2, corner=.012)
    m.box("glass", "#0b0d12", (w - .05, .002, h - .06), (0, -d / 2 - .0006, .03), 0)
    for i, colour in enumerate(("#ff5fa2", "#5fd0ff", "#b6f25c")):
        x = -w / 2 + .09 + i * (w - .18) / 2
        m.turned("lit", colour, [(.048, 0), (.05, .002), (.044, .003), (.042, 0)], (x, -d / 2 - .002, h * .55), FRONT, sides=28)
        m.turned("matte", "#101114", [(0, .001), (.042, .001)], (x, -d / 2 - .0015, h * .55), FRONT, sides=20)
    m.box("lit", "#b6f25c", (w - .06, .006, .008), (0, -d / 2 + .02, h), .002)


@model("Keyboard")
def keyboard(m, s, w, d, h):
    """It lies in the road: a low case and five rows of keys with a gap between each, whose lights the game runs along it."""
    m.box("satin", "#17191d", (w, d, h * .45), soft=.003, corner=.012)
    cols, rows = 18, 6
    pitch_x, pitch_y, z = (w - .016) / cols, (d - .016) / rows, h * .45
    for r in range(rows):
        c = 0
        while c < cols:
            long = 6 if r == 0 and c == 5 else 2 if (r, c) in ((0, 0), (1, 0), (2, 16), (3, 0), (3, 16), (4, 16)) else 1
            x, y = -w / 2 + .008 + (c + long / 2) * pitch_x, -d / 2 + .008 + (r + .5) * pitch_y
            colour = "#c7533f" if (r, c) in ((4, 0), (2, 1), (3, 1), (3, 2), (3, 3)) else "#2c2f36" if long == 1 else "#23262c"
            m.box("plastic", toned(colour, pick.uniform(.94, 1.06)), (pitch_x * long - .004, pitch_y - .004, h * .55), (x, y, z), .002)
            if long == 1 and r:
                m.box("matte", "#c9ccd2", (.004, .005, .0003), (x - pitch_x * .14, y + pitch_y * .14, z + h * .55), 0)
            c += long


@model("Desk lamp")
def desk_lamp(m, s, w, d, h):
    """An anglepoise, bent over the homework."""
    m.turned("satin", "#d9a441", [(0, 0), (w / 2, 0), (w / 2, .012), (w * .2, .02), (0, .02)], sides=28)
    a, b, c = Vector((0, 0, .02)), Vector((.05, .02, h * .62)), Vector((.02, -.14, h * .95))
    m.rod("alloy", "#b9bdc4", a, b, .006, 8)
    m.rod("alloy", "#b9bdc4", b, c, .006, 8)
    m.turned("satin", "#d9a441", [(.018, 0), (.05, .07), (.052, .074), (.048, .074), (.016, .004)], c + Vector((0, -.02, -.07)), (-.5, 0, 0), sides=24)


@model("Homework")
def homework(m, s, w, d, h):
    """An exercise book left open, a ruler and a pencil across it."""
    m.box("card", "#f6f3ea", (w, d, .012), (0, 0, 0), .002, turn=(0, 0, .1))
    m.box("matte", "#b9c6d6", (w * .96, .003, .0006), (0, 0, .0125), 0, turn=(0, 0, .1))
    for i in range(7):
        m.box("matte", "#9fb2c9", (.002, d * .8, .0004), (-w * .4 + i * w * .13, 0, .0127), 0, turn=(0, 0, .1))
    room_kit.pencil(m, "#e3b23c", (-w * .3, -d * .2, .017), (w * .35, d * .25, .017))


@model("Mug")
def mug(m, s, w, d, h):
    room_kit.mug(m, s, w, d, h)


@model("Desk speaker")
def desk_speaker(m, s, w, d, h):
    """A sound bar along the end of the desk."""
    m.box("satin", "#1d1f23", (w, d, h), soft=.02, steps=3, corner=.03)
    m.box("mesh", "#2c2f36", (w - .06, .003, h - .05), (0, -d / 2 - .001, .025), .001)


@model("Desk chair")
def desk_chair(m, s, w, d, h):
    """A gaming chair, turned half away from the desk: a bucket seat on a gas lift and five castors."""
    red, black = "#c7533f", "#1d1f23"
    for i in range(5):
        a = i * 2 * math.pi / 5 + .3
        m.box("plastic", black, (.27, .05, .03), (.14 * math.cos(a), .14 * math.sin(a), .045), .012, steps=2, turn=(0, 0, a))
        m.turned("plastic", "#101114", [(0, 0), (.026, .003), (.03, .03), (.026, .055), (0, .058)], (.27 * math.cos(a), .27 * math.sin(a), .03), (math.pi / 2, 0, a), sides=16)
    m.turned("alloy", "#8d929a", [(.03, .04), (.03, .2), (.022, .2), (.022, .42), (0, .42)], sides=16)
    with m.moved((0, 0, 0), .9):
        m.box("mesh", black, (.5, .5, .1), (0, 0, .42), .04, steps=4, corner=.08)
        m.box("mesh", red, (.3, .44, .02), (0, -.01, .515), .008, steps=2, corner=.05)
        for x in (-1, 1):
            m.box("mesh", black, (.08, .44, .08), (x * .235, 0, .47), .03, steps=3)
            m.box("plastic", black, (.06, .28, .03), (x * .29, -.02, .66), .012, steps=2, corner=.02)
            m.box("alloy", "#8d929a", (.03, .04, .2), (x * .29, .04, .47), .006)
        # Its back, leaning: a tall shell with wings and a pillow for the head.
        with m.moved((0, .24, .46), 0, -.2):
            m.box("mesh", black, (.5, .09, h - .5), (0, 0, 0), .04, steps=4, corner=.04)
            m.box("mesh", red, (.2, .02, h - .62), (0, -.05, .06), .008, steps=2)
            for x in (-1, 1):
                m.box("mesh", black, (.07, .12, h - .72), (x * .245, -.03, .1), .03, steps=3)
            m.box("cloth", red, (.24, .07, .13), (0, -.07, h - .68), .03, steps=3, corner=.03)


@model("Bin")
def bin_(m, s, w, d, h):
    room_kit.waste_bin(m, s, w, d, h)


# ------------------------------------------------------------------ beside the bed
@model("Bedside table")
def bedside_table(m, s, w, d, h):
    """A pine cabinet with one drawer and an open shelf, its front to the player."""
    top = h + .004
    m.boards("timber", "#f0d4a4", (w, d, .026), (0, 0, top - .026), .005)
    for x in (-w / 2 + .012, w / 2 - .012):
        m.box("timber", PINE, (.022, d - .02, top - .026), (x, 0, 0), .003)
    m.box("timber", toned(PINE, .92), (w - .03, .012, top - .03), (0, d / 2 - .012, 0), .002)
    m.box("timber", PINE, (w - .04, d - .03, .018), (0, 0, .06), .002)
    m.box("timber", toned(PINE, 1.04), (w - .05, .018, .15), (0, -d / 2 + .012, top - .19), .004, steps=2)
    m.turned("timber", "#b98a55", [(.009, 0), (.009, .01), (.018, .016), (.018, .024), (0, .028)], (0, -d / 2, top - .115), FRONT, sides=16)
    for i, (colour, thick) in enumerate((("#3f8f8a", .03), ("#c7533f", .022), ("#e3c15a", .034))):                  # books on its shelf
        m.box("card", colour, (.2, .14, thick), (-.1 + .02 * i, -d / 2 + .12, .078 + sum((.03, .022, .034)[:i])), .003, turn=(0, 0, .08 * (i - 1)))


@model("Table rim")
def table_rim(m, s, w, d, h):
    m.box("timber", toned(PINE, .97), (w, d, h), (0, 0, 0), .006, steps=2)


@model("Bedside lamp")
def bedside_lamp(m, s, w, d, h):
    r = w / 2
    m.turned("gloss", "#3f8f8a", [(0, 0), (r * .7, 0), (r * .74, .01), (r * .34, .03), (r * .42, .1), (r * .2, .17), (r * .16, h * .55), (0, h * .55)], sides=28)
    m.turned("cloth", "#f1e6cf", [(r * .78, h * .52), (r * 1.0, h * .54), (r * .72, h), (r * .68, h), (r * .94, h * .55), (r * .76, h * .53)], sides=32)
    m.turned("lit", "#ffe9bf", [(0, h * .62), (r * .22, h * .64), (r * .24, h * .78), (0, h * .84)], sides=14)


@model("Glass of water")
def glass_of_water(m, s, w, d, h):
    r = w / 2
    m.turned("glass", "#e4f2f7", [(0, .003), (r * .86, .003), (r * .9, .008), (r, h), (r - .002, h), (r * .88 - .002, .01), (0, .008)], sides=28)
    m.turned("liquid", "#cfe6ee", [(0, h * .62), (r * .955, h * .62)], sides=24)


@model("Paperback")
def paperback(m, s, w, d, h):
    """Left face down, half read, its spine cracked."""
    m.box("pages", "#efe6d2", (w - .006, d - .004, h - .004), (0, 0, 0), .002)
    m.box("card", "#c7533f", (w, d, .0025), (0, 0, h - .0025), .001)
    m.box("card", "#e3c15a", (w * .7, d * .2, .0006), (0, d * .16, h), 0)
    m.text("satin", "#f6f1e4", "THE LONG LAP", .014, (0, -d * .12, h + .0004), wide=w * .8)


@model("Phone")
def phone(m, s, w, d, h):
    """Face up, in a rubber case, on a lead that runs off behind the pillow. Its screen is the game's, when the alarm goes."""
    m.box("plastic", "#e8793f", (w + .006, d + .006, h * .8), soft=.003, steps=2, corner=.014)
    m.box("glass", "#07080b", (w - .004, d - .004, .0006), (0, 0, h), 0, corner=.01)
    m.hose("matte", "#e9e4d8", [(w / 2, 0, .003), (w / 2 + .04, .01, .003), (w / 2 + .09, .05, .003), (w / 2 + .1, .12, .003), (w / 2 + .06, .2, .003)], .003, sides=6)


# ------------------------------------------------------------------ boards to drive up, and what they are propped on
def stack(m, pick, x, y, w, d, high, kind, aim=0.0):
    """A pile that stands so high, on the floor at this spot on the plan: books and folders, or boxes."""
    z, turn = 0.0, aim + pick.uniform(-.12, .12)
    while z < high - .004:
        if kind == "books":
            thick = min(high - z, pick.uniform(.018, .04))
            colour = pick.choice(["#c7533f", "#2b426b", "#3f8f8a", "#e3c15a", "#efe6d2", "#5f6b7a", "#8a7fb5", "#d98aa6"])
            sw, sd = w * pick.uniform(.82, 1), d * pick.uniform(.8, .98)
            m.box("pages", "#efe6d2", (sw - .008, sd - .006, thick - .002), on(x, y, z + .001), .001, turn=(0, 0, turn))
            m.box("card", colour, (sw, sd, .003), on(x, y, z + thick - .003), .001, turn=(0, 0, turn))
            m.box("card", colour, (.004, sd, thick), on(x - sw / 2 * math.cos(turn), y + sw / 2 * math.sin(turn), z), .001, turn=(0, 0, turn))
        else:
            thick = min(high - z, pick.uniform(.09, .15))
            colour = pick.choice(["#c9a777", "#b98f63", "#d9d4c9", "#6f7f93"])
            m.box("card" if colour[1] in "cb" else "plastic", colour, (w * pick.uniform(.9, 1), d * pick.uniform(.9, 1), thick - .002), on(x, y, z), .004, turn=(0, 0, turn))
        z += thick
        turn = aim + (turn - aim) * .5 + pick.uniform(-.12, .12)


def propped(name, top, kind, seed, gap=.02, piles=None):
    """Piles under a board, from where it leaves the floor to its upper end, each as high as the board is there. `top` is the board's
    four corners on the plan, in metres, its low end first."""
    m, pick = plan(name), random.Random(seed)
    a, b, c, d = (Vector(p) for p in top)                               # low left, high left, high right, low right
    low, high = (a + d) / 2, (b + c) / 2
    long, wide = (high - low).xy.length, (d - a).xy.length
    n = piles or max(2, round(long / .3))
    for i in range(n):
        t = (i + .5) / n
        p = low.lerp(high, t)
        under = low.lerp(high, t - .5 / n).z - gap
        if under > .03:
            stack(m, pick, p.x, p.y, long / n - .02, wide - .05, under, kind, math.atan2(low.y - high.y, high.x - low.x))
    return m


def board(m, corners, thick, material, colour, round_ends=.5, n=28, tile=None, uv_long=None):
    """A flat board between four corners (low left, high left, high right, low right), its top exactly on them, its ends rounded."""
    a, b, c, d = (Vector(on(*p)) for p in corners)
    rows = []
    for i in range(n + 1):
        t = (1 - math.cos(math.pi * i / n)) / 2                         # closer together where its ends are round
        ends = min(t, 1 - t) * (b - a).length
        squeeze = math.sqrt(max(0, 1 - (1 - min(1, ends / max(1e-6, round_ends * (d - a).length / 2))) ** 2)) if round_ends else 1
        left, right = a.lerp(b, t), d.lerp(c, t)
        mid, half = (left + right) / 2, (right - left) / 2
        rows.append([((mid + half * squeeze * u), (t * (b - a).length, u * half.length)) for u in (-1, -.5, 0, .5, 1)])
    top = grid(m, material, colour, rows, tile)
    under = grid(m, "timber", "#d9b98a", [[(p - Vector((0, 0, thick)), uv) for p, uv in row] for row in rows], tile=1, flip=True)
    edge = [row[0][0] for row in rows] + [row[-1][0] for row in rows[::-1]]
    grid(m, "timber", "#c9a273", [[(p, (i * .02, 0)) for i, p in enumerate([*edge, edge[0]])], [(p - Vector((0, 0, thick)), (i * .02, .01)) for i, p in enumerate([*edge, edge[0]])]], tile=1)
    return top, under


@model("ramp")
def ramp(m, s, *_):
    """Each sloping road, by where it is: the longboard on to the bedside table, and the snowboard on to the desk."""
    p = [(x * U + MID[0], y * U + MID[1], z * U) for x, y, z in s["p"]]
    low = sorted(p, key=lambda q: q[2])
    x = sum(q[0] for q in p) / 4
    foot, head = sorted(low[:2], key=lambda q: q[1]), sorted(low[2:], key=lambda q: q[1])
    if x > 4:                                                           # the longboard: its foot to the right, grip tape up
        corners = [foot[1], head[1], head[0], foot[0]]
        m = plan("Longboard")
        grow = lambda q, k: tuple(q)                                    # the deck is as long as the road on it
        deck, _ = board(m, corners, .014, "grip", "#5d6067", round_ends=.9)
        for loop in deck.data.loops:                                    # scuffed grey where feet and wheels have been
            co = deck.data.vertices[loop.vertex_index].co
            off = abs(co.y + .52) if co.y < 0 else 0
            k = 1.0 + .9 * math.exp(-(off / .07) ** 2) + .25 * math.sin(co.x * 9)
            deck.data.color_attributes["Tint"].data[loop.index].color = (*(c * k for c in linear("#5d6067")), 1)
        mid = lambda t, side: tuple((foot[0][i] + foot[1][i]) / 2 * (1 - t) + (head[0][i] + head[1][i]) / 2 * t for i in range(3))
        # A stripe and a sticker on the tape, the trucks under it, and four orange wheels.
        a, b = Vector(on(*mid(.08, 0))), Vector(on(*mid(.92, 0)))
        way = (b - a).normalized()
        side = Vector((-way.y, way.x, 0)).normalized()
        up = way.cross(side) * -1
        for off, colour, wide in ((0, "#e8793f", .012), (.03, "#f1ede2", .004), (-.07, "#c9a273", .0025), (.075, "#c9a273", .0025), (-.04, "#55585e", .014)):
            grid(m, "matte", colour, [[(a + side * (off + e * wide) + Vector((0, 0, .0012)), (0, 0)), (b + side * (off + e * wide) + Vector((0, 0, .0012)), (1, 0))] for e in (-1, 1)], tile=1, flip=True)
        for t in (.16, .84):
            c = Vector(on(*mid(t, 0)))
            m.box("alloy", "#aeb4ba", (.07, .12, .012), c - Vector((0, 0, .03)), .002)
            for e in (-1, 1):
                m.turned("satin", "#e8793f", [(.012, 0), (.03, .002), (.034, .012), (.034, .034), (.03, .044), (.012, .046)], c + side * e * .16 - Vector((0, .023 * 0, .05)) + side * (-.023 if e > 0 else -.023), (math.pi / 2, 0, 0), sides=24)
        propped("Books under the longboard", [foot[1], head[1], head[0], foot[0]], "books", 3)
    else:                                                               # the snowboard: its base up, bright
        corners = [foot[1], head[1], head[0], foot[0]]
        m = plan("Snowboard")
        board(m, corners, .012, "gloss", "#f1ede2", round_ends=1.0)
        mid = lambda t: Vector(on(*[(foot[0][i] + foot[1][i]) / 2 * (1 - t) + (head[0][i] + head[1][i]) / 2 * t for i in range(3)]))
        a, b = mid(0), mid(1)
        way = (b - a).normalized()
        side = Vector((-way.y, way.x, 0)).normalized()
        lift = Vector((0, 0, .0012))
        def stripe(t0, t1, off, wide, colour, high=1):
            grid(m, "gloss", colour, [[(mid(t) + side * (off + e * wide / 2) + lift * high, (0, 0)) for t in (t0, t1)] for e in (-1, 1)], tile=1)
        for p0, p1 in ((corners[0], corners[1]), (corners[3], corners[2])):      # its steel edges
            p, q = Vector(on(*p0)), Vector(on(*p1))
            m.rod("alloy", "#b4bac2", p.lerp(q, .10), p.lerp(q, .90), .0035, 6)
        # Its base, which is what shows: three stripes the length of it, a block of colour at each end, and the screws of the bindings.
        stripe(.1, .9, -.062, .052, "#e8793f")
        stripe(.1, .9, -.012, .02, "#2b426b")
        stripe(.1, .9, .03, .008, "#3f8f8a")
        for t0, t1 in ((.1, .2), (.8, .9)):
            stripe(t0, t1, .078, .05, "#2b426b")
        for t in (.34, .66):
            for i in (-1.5, -.5, .5, 1.5):
                for e in (-1, 1):
                    m.turned("alloy", "#8d9299", [(0, 0), (.004, 0)], mid(t) + way * i * .02 + side * e * .02 + lift * 2, sides=8)
        propped("Boxes under the snowboard", [foot[0], head[0], head[1], foot[1]], "boxes", 9)


def mirror():
    """The mirror from the wardrobe's door, leant from the edge of the desk to the floor on a heap of clothes: glass in a white frame."""
    strips = [s for s in data["shapes"] if s["n"] == "mirror"]
    p = lambda s, i: (s["p"][i][0] * U + MID[0], s["p"][i][1] * U + MID[1], s["p"][i][2] * U)
    a, b, c, d = p(strips[0], 0), p(strips[0], 1), p(strips[-1], 2), p(strips[-1], 3)          # top edge a-b, foot c-d
    m = plan("Mirror", "mirror")
    glass = [Vector(on(*q)) for q in (a, b, c, d)]
    # Glass shows the ceiling and the window: pale where it faces the light, deeper towards its foot, with the window's bright bars across it.
    n, wide = 72, 14
    glow = lambda t, mid, half, soft: 1 / (1 + math.exp((abs(t - mid) - half) / soft))
    rows = [[(glass[0].lerp(glass[3], i / n).lerp(glass[1].lerp(glass[2], i / n), k / wide), (k / wide, i / n)) for k in range(wide + 1)] for i in range(n + 1)]
    pane = grid(m, "gloss", "#ffffff", rows, tile=1, flip=True)
    tint, at = pane.data.color_attributes["Tint"].data, pane.data.uv_layers["UVMap"].data
    for loop in pane.data.loops:
        u, v = at[loop.index].uv
        t = v + (u - .5) * .10                                          # what it shows lies a little askew in it, and is soft
        sky = max(glow(t, .17, .075, .010), .8 * glow(t, .33, .030, .010), .55 * glow(t, .62, .085, .016), .4 * glow(t, .76, .018, .012)) * (1 - .35 * glow(u, .5, .012, .006))
        edge = 1 - .16 * math.exp(-min(u, 1 - u) / .035)
        ink = linear(mixed("#c3d4e2", "#7e96ab", v ** 1.1))
        tint[loop.index].color = (*(min(1, (c + (b - c) * .62 * sky) * edge) for c, b in zip(ink, linear("#f7fbff"))), 1)
    # Its frame is what keeps cars on it: the low walls along its sides, in low_walls(). Here only its two ends.
    for p0, p1 in ((glass[0], glass[1]), (glass[3], glass[2])):
        m.rod("painted", "#f4f1ea", p0 + Vector((0, 0, -.004)), p1 + Vector((0, 0, -.004)), .012, 8)
    propped("Boxes under the mirror", [d, a, b, c], "boxes", 14, gap=.03)


# ------------------------------------------------------------------ low walls: one smooth rail along each
def chains(pieces):
    """The pieces of low wall put together end to end, as lists of (x, y, piece) in the plan's units."""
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


def low_walls():
    """What the layout calls low walls: the light bar along the desk's edge, the mirror's frame, and the rolled edges of the duvet where it lies down the heap."""
    pieces = [s for s in data["shapes"] if s["n"] == "Low wall"]
    kinds = {"desk": [], "mirror": [], "duvet": []}
    for s in pieces:
        x, y = where(s)
        kinds["duvet" if x > 3 else "desk" if x < .82 and y > 3 else "mirror"].append(s)
    for kind, mine in kinds.items():
        for line in chains(mine):
            m = Maker("Low wall", "mirror" if kind == "mirror" else "")
            tops = [p[2]["z1"] * U - .044 for p in line]
            tops = [sum(tops[max(0, i - 1):i + 2]) / len(tops[max(0, i - 1):i + 2]) for i in range(len(tops))]
            spots = [Vector((x * U, -y * U, z)) for (x, y, _), z in zip(line, tops)]
            if kind == "desk":                                          # a bar of light in a metal channel
                m.hose("alloy", "#b9bdc4", [p + Vector((0, 0, .008)) for p in spots], .011, sides=6, flat=.8)
                m.hose("lit", "#ff6fae", [p + Vector((0, 0, .018)) for p in spots], .007, sides=6, flat=.7)
            elif kind == "mirror":                                      # its frame, white, standing a little proud of the glass
                m.hose("painted", "#f4f1ea", [p + Vector((0, 0, .004)) for p in spots], .014, sides=8, flat=1.2)
            # The duvet's rolled edge is the duvet itself: the game draws it (src/bedroom/duvet-view.ts), as it moves.


MORE = [on_walls, ledges, mirror, low_walls]
