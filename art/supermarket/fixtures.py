"""Ledge Mart's fixtures: the floor and walls, the freezers and the dairy cabinet along the back, the shelves down the middle, the fruit
and vegetables, the chest freezers and the checkout. Each is built once, in the plan's own metres, from where the layout says its
boxes are (rect_of); the layout's boxes themselves draw nothing. bits.py has the smaller things that stand about."""
import math
import os
import random
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector

import goods
from pieces import LABELS, MID, MODELS, ROOM, Pile, data, model, on, plan, rect_of, room_kit, toned
from making import FRONT, RIGHT, U, Maker

MORE = []
TALL = 2.5                                                 # the walls, which the layout stops short, up to the ceiling
ENAMEL, CREAM, CHARCOAL, BLACK, STEEL, TEAL = "#eef0ec", "#ece4d0", "#3a3e44", "#1b1c1f", "#b9bfc4", "#0f7a6c"


def more(make):
    MORE.append(make)
    return make


def nothing(*_):
    """Drawn by the fixture it is part of."""


SHELF = "#e3e7e8"                                         # powder-coated, cooler than the walls
for name in ("Freezer", "Dairy cabinet", "Cabinet end", "Corner post", "Gondola", "Produce rack", "Chest freezer", "Checkout", "Chute base", "Belt rail", "Cashier desk", "Till", "Card reader",
             "Lane light", "Sweets rack", "Chute side", "Packing shelf", "Carrier bags", "Bag roll", "Charity tin"):
    MODELS[name] = nothing


def strip(p, x0, x1, y, z, pick, high=.03, away=0.0):
    """Price tickets along a shelf's edge, facing the player and leaning back a little: pieces of the ticket strips end to end."""
    x = x0
    while x < x1 - .02:
        name = "tags_" + pick.choice("abc")
        long = min(.384, x1 - x)
        l0, b0, l1, t0 = LABELS[name]
        part = long / .384
        uvs = [(l0, b0), (l0 + (l1 - l0) * part, b0), (l0 + (l1 - l0) * part, t0), (l0, t0)]
        p.face("label", [(x, y, z - high), (x + long, y, z - high), (x + long, y + away, z), (x, y + away, z)], "#ffffff", uvs)
        x += long


def sign(m, name, wide, at, turn=FRONT, thick=.02, frame="#d9dcd8"):
    """A printed board: `at` is the middle of its face."""
    x0, y0, x1, y1 = LABELS[name]
    high = wide * (y1 - y0) / (x1 - x0)
    if turn == FRONT:
        m.box("satin", frame, (wide + .02, thick, high + .02), (at[0], at[1] + thick / 2 + .001, at[2] - high / 2 - .01), soft=.003)
        m.printed_label(name, (wide, high), at, FRONT)
    else:
        m.box("satin", frame, (thick, wide + .02, high + .02), (at[0] - thick / 2 - .001, at[1], at[2] - high / 2 - .01), soft=.003)
        m.printed_label(name, (wide, high), at, RIGHT)
    return high


def printed_label(self, name, size, at=(0, 0, 0), turn=(0, 0, 0), colour="#ffffff", spin=0):
    """A piece of the label sheet, lying face up around `at` until it is turned: Maker.printed, for this shop's own sheet."""
    (w, d), (x0, y0, x1, y1) = size, LABELS[name]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new((x * w / 2, y * d / 2, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    uvs = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
    for i, loop in enumerate(f.loops):
        loop[layer].uv = uvs[(i - spin) % 4]
    return self.add(bm, "label", colour, at, turn, smooth=False, own_uv=True, as_drawn=True)


Maker.printed_label = printed_label


# ------------------------------------------------------------------ the shop itself
@model("floor")
def floor(m, s, *_):
    """Vinyl tiles over the whole shop, in one sheet so that the light on it is baked in one piece; and boards, as shops lay under their
    fruit and vegetables, along the left wall."""
    m.sheet("vinyl", "#b1b9be", [(x * U, -y * U, z * U) for x, y, z in s["p"]])
    x0, y0, x1, y1 = 0, 1.42, 1.62, 5.48
    boards = plan("Produce floor")
    look, pick = room_kit.FINISHES["planks"], random.Random(5)
    wide = .12
    rows = math.ceil((x1 - x0) / wide - 1e-6)
    bm = bmesh.new()
    layer, tones = bm.loops.layers.uv.new("UVMap"), []
    for k in range(rows):
        xa, xb, y = x0 + k * wide, min(x1, x0 + (k + 1) * wide - .0012), y0 - pick.uniform(0, .9)
        while y < y1:
            end = min(y1, y + pick.uniform(.7, 1.3))
            if end > y0:
                f = bm.faces.new([bm.verts.new(on(xa, max(y, y0), .0004)), bm.verts.new(on(xb, max(y, y0), .0004)), bm.verts.new(on(xb, end - .0012, .0004)), bm.verts.new(on(xa, end - .0012, .0004))][::-1])
                board, shift = pick.randrange(look["boards"]), pick.random()
                for loop in f.loops:
                    lx, ly = loop.vert.co.x, -loop.vert.co.y
                    loop[layer].uv = (ly / (look["tile"] * look["long"]) + shift, (board + (lx - xa) / wide) / look["boards"])
                tones.append(pick.uniform(.8, .92))
            y = end
    bm.normal_update()
    boards.sheet("matte", "#2e2118", [on(x0, y0, .0002), on(x1, y0, .0002), on(x1, y1, .0002), on(x0, y1, .0002)])["lies"] = True      # the dark between the boards
    obj = boards.add(bm, "planks", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
    obj["lies"] = True
    tint = obj.data.color_attributes["Tint"].data
    for p, c in zip(obj.data.polygons, tones):
        for i in p.loop_indices:
            tint[i].color = (c, c * .93, c * .84, 1)
    # A steel strip where the boards meet the tiles.
    edge = plan("Floor strip")
    for a, b in (((x1, y0), (x1, y1)), ((x0, y0), (x1, y0)), ((x0, y1), (x1, y1))):
        edge.sheet("alloy", "#b9bfc4", [on(a[0] - (.012 if a[0] == b[0] else 0), a[1] - (.012 if a[1] == b[1] else 0), .0008), on(b[0] - (.012 if a[0] == b[0] else 0) + (.024 if a[0] == b[0] else 0), a[1] - (.012 if a[1] == b[1] else 0), .0008),
                                      on(b[0] + (.012 if a[0] == b[0] else 0), b[1] + (.012 if a[1] == b[1] else 0), .0008), on(a[0] - (.012 if a[0] == b[0] else 0), b[1] + (.012 if a[1] == b[1] else 0), .0008)])["lies"] = True


@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    m.box("wall", "#eeeae0", (w, d, TALL), soft=0)
    along = w > d
    if along:                                               # over the cabinets: a band of the shop's green, and what each one holds
        m.box("satin", TEAL, (w, .012, .5), (0, -d / 2 - .006, 2.0), soft=0)
        for name, x, wide in (("sign_dairy", 6.75, 2.5),):
            sign(m, name, wide, ((x - MID[0]) - s["x"] * U, -d / 2 - .036, 2.26))
    else:
        m.box("satin", TEAL, (.012, d, .5), (w / 2 + .006, 0, 2.0), soft=0)
        sign(m, "sign_fresh", 2.5, (w / 2 + .036, -(3.45 - MID[1]) - (-s["y"] * U), 2.26), RIGHT)
        sign(m, "ledge_mart", 1.3, (w / 2 + .036, -(6.2 - MID[1]) - (-s["y"] * U), 2.26), RIGHT, frame=TEAL)
        # The way in: glass doors that have slid shut, in a dark frame.
        y = -(6.2 - MID[1]) - (-s["y"] * U)
        m.box("satin", CHARCOAL, (.05, 1.5, 1.98), (w / 2 + .012, y, 0), soft=.004)
        for side in (-1, 1):
            m.box("glass", "#9fc3cf", (.012, .68, 1.84), (w / 2 + .04, y + side * .355, .06), soft=0)
            at, face = y + side * .355, w / 2 + .0465
            for colour, z0, z1 in (("#b7b3a8", .06, .42), ("#8b8d8f", .42, .47), ("#6d7377", .47, .82), ("#c3bfb2", .82, .95), ("#a7806a", .95, 1.62), ("#bcd9e8", 1.62, 1.9)):
                m.sheet("satin", colour, [(face, at - .33, z0), (face, at + .33, z0), (face, at + .33, z1), (face, at - .33, z1)])
            for a, wide_ in ((-.16, .09), (.02, .035)):       # light across the glass
                m.sheet("glint", "#ffffff", [(face + .002, at + a - .1, .1), (face + .002, at + a - .1 + wide_, .1), (face + .002, at + a + .2 + wide_, 1.86), (face + .002, at + a + .2, 1.86)])
            m.box("satin", CHARCOAL, (.02, .03, 1.84), (w / 2 + .045, y + side * .02, .06), soft=.003)
            m.box("matte", "#f2c230", (.004, .6, .03), (face + .002, at, .98), soft=0)         # so that nobody walks into it


# ------------------------------------------------------------------ the freezers along the back wall
FROZEN = (("pizza", "fish", "lollies"), ("ice vanilla", "ice choc", "ice straw"), ("peas", "chips"), ("fish", "pizza"), ("ice straw", "lollies", "ice vanilla"))


@more
def freezers():
    bays = [rect_of("Freezer", i) for i in range(5)]
    x0, y1, x1, top = bays[0][0], bays[0][3], bays[-1][2], bays[0][5]
    m, pick = plan("Freezers"), random.Random(2)
    p = Pile(m)
    # The cabinet: a black plinth, white inside, and a black head over the doors.
    m.box("satin", BLACK, (x1 - x0, y1 - .05, .1), on((x0 + x1) / 2, (y1 - .05) / 2, 0), soft=.003)
    m.box("enamel", "#f4f6f4", (x1 - x0, .04, top - .1), on((x0 + x1) / 2, .02, .1), soft=0)
    m.box("enamel", "#f4f6f4", (x1 - x0, y1 - .06, .03), on((x0 + x1) / 2, (y1 - .06) / 2, .1), soft=0)
    m.box("satin", BLACK, (x1 - x0 + .04, y1 + .02, .09), on((x0 + x1) / 2, (y1 + .02) / 2, top - .09), soft=.006)
    m.box("satin", CHARCOAL, (x1 - x0 + .04, y1 - .1, .012), on((x0 + x1) / 2, (y1 - .1) / 2, top), soft=.002)
    for i, (bx0, _, bx1, _, _, _) in enumerate(bays):
        mid, wide = (bx0 + bx1) / 2, bx1 - bx0
        for x in ({bx0, bx1} if i == 0 else {bx1}):         # the walls between doors, and a strip of light up each
            m.box("enamel", "#e9ecea", (.03, y1 - .05, top - .19), on(x, (y1 - .05) / 2, .1), soft=0)
        for x in (bx0 + .03, bx1 - .03):
            m.box("lit", "#ffffff", (.014, .014, top - .34), on(x, y1 - .1, .17), soft=0)
        for k, z in enumerate((.14, .5, .86, 1.22, 1.56)):
            if k:
                m.box("enamel", "#dfe3e1", (wide - .04, y1 - .16, .012), on(mid, (y1 - .1) / 2, z - .012), soft=0)
            kinds, x = FROZEN[(i + k) % len(FROZEN)], bx0 + .06
            while x < bx1 - .1:
                name = pick.choice(kinds)
                w, d, h = goods.size(name)
                if x + w > bx1 - .04:
                    break
                for row in range(2):
                    for up in range(pick.randint(1, max(1, min(4, int(.3 / h))))):
                        goods.put(p, name, on(x + w / 2 + pick.uniform(-.006, .006), y1 - .13 - d / 2 - row * (d + .02) - pick.uniform(0, .01), z + up * h), pick.uniform(-.05, .05))
                x += w + pick.uniform(.015, .04)
        # The door: a black frame, the glass, a long handle, and a seal's shadow at its foot.
        for bar in ((wide - .012, .035, .05, (mid, y1 - .018, .1)), (wide - .012, .035, .05, (mid, y1 - .018, top - .14)), (.05, .035, top - .24, (bx0 + .031, y1 - .018, .15)), (.05, .035, top - .24, (bx1 - .031, y1 - .018, .15))):
            m.box("satin", BLACK, bar[:3], on(*bar[3]), soft=.003)
        m.box("pane", "#cfe6ee", (wide - .1, .008, top - .29), on(mid, y1 - .018, .15), soft=0)
        hinge = 1 if i % 2 else -1
        for z in (.82, 1.22):
            m.box("satin", BLACK, (.03, .05, .02), on(mid + hinge * (wide / 2 - .06), y1 + .022, z), soft=.003)
        m.rod("satin", BLACK, on(mid + hinge * (wide / 2 - .06), y1 + .045, .82), on(mid + hinge * (wide / 2 - .06), y1 + .045, 1.24), .011)
        if i in (1, 3):
            m.printed_label("freezer_sticker", (.11, .11), on(mid - hinge * .18, y1 - .012, 1.5), FRONT)
        if i == 2:
            m.printed_label("price_board", (.2, .2), on(mid, y1 - .012, 1.2), FRONT)
        # Frost creeps up the glass from the bottom corners.
        for side in (-1, 1):
            corner = Vector(on(mid + side * (wide / 2 - .055), y1 - .0125, .152))
            m.sheet("frost", "#f2fbff", [corner, corner + Vector((-side * pick.uniform(.12, .22), 0, 0)), corner + Vector((-side * .04, 0, pick.uniform(.05, .09))), corner + Vector((0, 0, pick.uniform(.14, .26)))][::side])
    p.done()
    # Stock that has not been put out yet, on top; and the grilles that the cold comes from.
    from bits import carton
    for x, w, d, h, turn in ((x0 + .5, .46, .34, .3, .06), (x0 + 1.02, .4, .3, .24, -.1), (x0 + 1.1, .34, .26, .2, .2), (x0 + 2.5, .5, .36, .32, -.04), (x0 + 3.3, .38, .3, .26, .12), (x0 + 3.34, .3, .24, .18, -.2)):
        carton(m, pick, (w, d, h), on(x, .3 if h > .22 else .32, top + .012 + (.24 if (x, h) in ((x0 + 1.1, .2), (x0 + 3.34, .18)) else 0)), turn)
    for i in range(5):
        vx = x0 + .4 + i * .8
        m.box("satin", "#2b2e33", (.5, .12, .006), on(vx, y1 - .2, top + .012), soft=0)
        for k in range(9):
            m.box("satin", "#17181b", (.035, .09, .0015), on(vx - .2 + k * .05, y1 - .2, top + .018), soft=0)
    sign(m, "sign_frozen", 2.0, on((x0 + x1) / 2, y1 - .02, top + .36))
    for x in (-.8, .8):
        m.rod("satin", BLACK, on((x0 + x1) / 2 + x, y1 - .06, top), on((x0 + x1) / 2 + x, y1 - .06, top + .2), .012, 8)
    # The ends: white panels, and a post in the corner of the shop.
    for name in ("Corner post", "Cabinet end"):
        ax0, ay0, ax1, ay1, _, az1 = rect_of(name)
        m.box("enamel", ENAMEL, (ax1 - ax0, ay1 - ay0, min(az1, 2.0) if name == "Cabinet end" else TALL), on((ax0 + ax1) / 2, (ay0 + ay1) / 2, 0), soft=.004)


# ------------------------------------------------------------------ the open dairy cabinet beside them
DAIRY = (("whole", "semi", "skim", "semi", "whole"), ("orange juice", "apple juice", "semi", "skim"), ("straw", "vanilla", "blue", "natural"), ("butter", "cheese", "eggs", "natural", "straw"), ("eggs", "cheese", "butter"))


@more
def dairy():
    x0, _, x1, y1, _, top = rect_of("Dairy cabinet")
    m, pick = plan("Dairy cabinet"), random.Random(4)
    p = Pile(m)
    mid, wide = (x0 + x1) / 2, x1 - x0
    # A white base with a bumper, a dark back, a head that hangs over the shelves with its light, and glass ends.
    m.box("enamel", ENAMEL, (wide, y1, .3), on(mid, y1 / 2, 0), soft=.006)
    m.box("satin", CHARCOAL, (wide + .01, .02, .06), on(mid, y1 + .01, .1), soft=.006)
    m.box("satin", "#22262b", (wide, .05, top - .3), on(mid, .025, .3), soft=0)
    m.box("enamel", ENAMEL, (wide, .62, .14), on(mid, .31, top - .14), soft=.01)
    m.box("lit", "#fffbe8", (wide - .1, .05, .012), on(mid, .56, top - .152), soft=0)
    m.box("satin", "#5d666c", (wide - .02, .56, .008), on(mid, .29, top), soft=.002)       # its top, where only dust goes: panels, a cable tray and stock
    for k in range(1, 5):
        m.box("satin", "#3f474c", (.012, .56, .003), on(x0 + k * wide / 5, .29, top + .008), soft=0)
    m.box("alloy", STEEL, (wide - .3, .07, .03), on(mid, .11, top + .008), soft=.003)
    for k in range(3):
        m.rod("rubber", "#1b1c1f", on(x0 + .2, .09 + k * .018, top + .045), on(x1 - .2, .09 + k * .018, top + .045), .006, 6)
    from bits import carton
    for x, w, d, h, turn in ((x0 + .7, .44, .3, .24, .05), (x0 + 1.2, .36, .28, .3, -.12), (x0 + 2.9, .5, .32, .22, .03), (x0 + 3.8, .4, .3, .28, -.06)):
        carton(m, pick, (w, d, h), on(x, .35, top + .009), turn)
    m.box("satin", TEAL, (wide, .012, .1), on(mid, .626, top - .12), soft=.002)
    for x in (x0 + .015, x1 - .015):
        m.box("enamel", ENAMEL, (.03, y1 - .02, 1.0), on(x, (y1 - .02) / 2, 0), soft=.004)
        m.box("pane", "#cfe6ee", (.01, .5, top - 1.14), on(x, .3, 1.0), soft=0)
    # Five shelves, each shorter than the one below, so that every one shows from above.
    levels = ((.3, .74), (.66, .6), (.98, .54), (1.27, .48), (1.54, .42))
    for k, (z, deep) in enumerate(levels):
        m.box("enamel", "#e4e7e4", (wide - .06, deep - .05, .014), on(mid, .05 + (deep - .05) / 2, z - .014), soft=0)
        m.box("pane", "#dfeef2", (wide - .06, .006, .045), on(mid, deep + .003, z - .004), soft=0)
        room = (levels[k + 1][0] - z - .03) if k + 1 < len(levels) else .3
        for section in range(4):
            sx0, sx1 = x0 + .05 + section * (wide - .1) / 4, x0 + .05 + (section + 1) * (wide - .1) / 4 - .02
            kinds = DAIRY[(k + section) % len(DAIRY)] if k else DAIRY[section % 2]
            goods.facings(p, pick, kinds, sx0, sx1, -deep + .012, z, deep - .09, room, block=(2, 5))
        strip(p, x0 + .04, x1 - .04, -(deep + .0075), z + .008, pick, .034)
    p.done()


# ------------------------------------------------------------------ the shelves down the middle
SHELVES = (("washing", "bleach", "water", "cola", "lemon", "washup"), ("hoops", "flakes", "choco", "muesli", "biscuits"), ("tomato", "beans", "soup", "peach", "corn", "coconut", "tuna"),
           ("pasta", "rice", "jam", "crackers", "tea", "peanut", "pickle"), ("ketchup", "oil", "coffee", "honey", "jam", "washup"))


@more
def gondola():
    x0, y0, x1, y1, _, top = rect_of("Gondola")
    m, pick = plan("Gondola", "gondola"), random.Random(9)
    p = Pile(m)
    mid, middle, bays = (x0 + x1) / 2, (y0 + y1) / 2, 5
    bay = (x1 - x0) / bays
    # A dark plinth, a punched back panel between cream uprights, and a cap along the top.
    m.box("satin", CHARCOAL, (x1 - x0, y1 - y0 - .06, .13), on(mid, middle, 0), soft=.004)
    for i in range(bays):
        m.box("perf", "#ffffff", (bay - .03, .012, top - .16), on(x0 + (i + .5) * bay, middle, .14), soft=0)
    for i in range(bays + 1):
        m.box("enamel", SHELF, (.03, .07, top - .135), on(x0 + i * bay if 0 < i < bays else x0 + .015 if i == 0 else x1 - .015, middle, .1), soft=.003)
    m.box("enamel", SHELF, (x1 - x0 + .012, .08, .03), on(mid, middle, top - .03), soft=.004)
    for x, out in ((x0 + .022, -1), (x1 - .022, 1)):         # and a panel closes each end
        m.cut("enamel", "#9aa4aa", [(-.385, 0), (.385, 0), (.385, .3), (.335, .36), (.315, top - .16), (.1, top - .006), (-.1, top - .006), (-.315, top - .16), (-.335, .36), (-.385, .3)], .022, on(x, middle, 0), (math.pi / 2, 0, out * math.pi / 2), soft=.003)
    levels, deep = (.14, .47, .77, 1.05, 1.3), (.385, .33, .33, .33, .3)
    for side, front in ((1, y1), (-1, y0)):                 # the side that faces the player, and the side that faces the freezers
        for k, z in enumerate(levels):
            edge = middle + side * (deep[k] + .006)
            m.box("enamel", SHELF, (x1 - x0 - .06, deep[k], .018), on(mid, middle + side * (deep[k] / 2 + .006), z - .018), soft=0)
            room = (levels[k + 1] - z - .035) if k + 1 < len(levels) else .34
            for i in range(bays):
                bx0, bx1 = x0 + i * bay + .03, x0 + (i + 1) * bay - .03
                kinds = list(SHELVES[k])
                pick.shuffle(kinds)
                goods.facings(p, pick, kinds, bx0, bx1, -(edge - side * .014), z, deep[k] - .04, room, away=side, gaps=.02 if side > 0 else .05, spare=.007, block=(3, 5), tight=True)
            if side > 0:
                strip(p, x0 + .035, x1 - .035, -(edge + .001), z + .004, pick, .032, .006)
            else:
                m.box("satin", "#e9e4d6", (x1 - x0 - .04, .004, .03), on(mid, edge - .002, z - .03), soft=0)
    p.done()


# ------------------------------------------------------------------ fruit and vegetables down the left wall
BINS = (("apples", "tomatoes", "lemons", "green apples", "peppers", "carrots", "oranges", "oranges"), ("bananas", "lettuce", "yellow peppers", "potatoes", "bananas", "lettuce", "apples", "lemons"),
        ("melons", "lettuce", "melons", "bananas", "potatoes", "melons", "oranges", "oranges"))


@more
def produce():
    x0, y0, x1, y1, _, top = rect_of("Produce rack")
    # In its own space: x runs along the wall towards the player, y out from the wall, so its front is at y = `deep`.
    m, pick = Maker("Produce rack", "", (x0 - MID[0]) / U, (y0 - MID[1]) / U, 0, math.pi / 2), random.Random(6)
    p = Pile(m)
    long, deep, n = y1 - y0, x1 - x0, 8
    wide = long / n
    # The stand: boarded in front, with a kick strip, and three steps of black trays that tip towards the shopper.
    m.box("timber", "#d8b98a", (long - .062, .03, .4), (long / 2, deep - .015, .06), soft=.003)
    m.box("satin", CHARCOAL, (long - .07, deep - .06, .06), (long / 2, (deep - .06) / 2, 0), soft=.003)
    m.box("satin", "#2a2d31", (long - .07, deep - .05, .39), (long / 2, (deep - .05) / 2, .062), soft=0)
    for end in (0, long):
        m.box("timber", "#d8b98a", (.03, deep, 1.12), (end + (.015 if end == 0 else -.015), deep / 2, 0), soft=.003)
    tiers = ((deep - .3, deep - .02, .46, .12), (deep - .59, deep - .31, .72, .12), (.02, deep - .6, .98, .1))        # from y, to y, how high its front edge is, how much it rises to the back
    for k, (ya, yb, z, rise) in enumerate(tiers):
        tilt = math.atan2(rise, yb - ya)
        for i in range(n):
            xa, xb = i * wide + .012, (i + 1) * wide - .012
            # A tray: its floor, and a rim all round.
            with m.moved(((xa + xb) / 2, yb, z), roll=-tilt):
                m.box("satin", "#1f2124", (xb - xa, yb - ya, .012), (0, -(yb - ya) / 2, -.012), soft=0)
                m.box("matte", "#3f6b39", (xb - xa - .03, yb - ya - .03, .003), (0, -(yb - ya) / 2, 0), soft=0)       # a green mat under the fruit
                for rim in ((xb - xa, .012, .05, (0, -.006, 0)), (xb - xa, .012, .09, (0, -(yb - ya) + .006, 0)), (.012, yb - ya, .06, (-(xb - xa) / 2 + .006, -(yb - ya) / 2, 0)), (.012, yb - ya, .06, ((xb - xa) / 2 - .006, -(yb - ya) / 2, 0))):
                    m.box("satin", "#1f2124", rim[:3], rim[3], soft=.003)
            kind = BINS[k][i]
            goods.heap(p, pick, kind, xa + .02, ya + .02, xb - .02, yb - .02, z + rise + .004, 2 if kind not in ("melons", "lettuce", "bananas", "carrots") else 1, -rise / (yb - ya))
            # Its price, in chalk, on a little board at the front of the tray.
            name = "chalk_" + kind.split()[-1]
            if name in LABELS and (k == 0 or i % 2 == 0):
                with m.moved(((xa + xb) / 2 + pick.uniform(-.05, .05), yb + .012, z + .045), roll=.35):
                    m.box("matte", "#26292c", (.136, .006, .093), (0, 0, 0), soft=0)
                    m.printed_label(name, (.13, .087), (0, .0036, .0465), (math.pi / 2, 0, math.pi))
    # Over it: a long mirror leaning out from the wall, so the fruit is seen twice, and the pipe that the sprays hang from.
    with m.moved((long / 2, .04, 1.38), roll=-.5):
        m.box("chrome", "#dfe6ea", (long - .1, .012, .34), (0, 0, 0), soft=0, turn=(0, 0, 0))
        m.box("satin", CHARCOAL, (long - .06, .02, .38), (0, -.016, -.02), soft=.003)
    m.rod("alloy", STEEL, (.05, .42, 1.62), (long - .05, .42, 1.62), .012)
    for i in range(12):
        x = .2 + i * (long - .4) / 11
        m.rod("alloy", STEEL, (x, .42, 1.62), (x, .42, 1.58), .006)
        m.rod("satin", "#1f5fae", (x, .42, 1.585), (x, .43, 1.565), .009)
    for x in (.05, long / 2, long - .05):
        m.rod("alloy", STEEL, (x, .0, 1.72), (x, .42, 1.62), .008)
    p.done()


# ------------------------------------------------------------------ the chest freezers
@more
def island():
    x0, y0, x1, y1, _, top = rect_of("Chest freezer")
    top += .004
    m, pick = plan("Chest freezers"), random.Random(12)
    p = Pile(m)
    mid, middle = (x0 + x1) / 2, (y0 + y1) / 2
    spec = data["hazards"]["lids"]
    rim, floor = .06, spec["floor"] * U
    m.box("satin", CHARCOAL, (x1 - x0 - .06, y1 - y0 - .06, .09), on(mid, middle, 0), soft=.003)
    # Its walls, white outside and in, with a grey bumper round the top and the rails that the lids run in.
    for w, d, at in ((x1 - x0, rim, (mid, y0 + rim / 2)), (x1 - x0, rim, (mid, y1 - rim / 2)), (rim, y1 - y0 - 2 * rim, (x0 + rim / 2, middle)), (rim, y1 - y0 - 2 * rim, (x1 - rim / 2, middle))):
        m.box("enamel", ENAMEL, (w, d, top - .09 - .02), on(*at, .09), soft=0)
        m.box("satin", "#70767c", (w + (.016 if w > d else 0), d + (.016 if d > w else 0), .02), on(*at, top - .02), soft=.004)
    m.box("enamel", "#eef5f7", (x1 - x0 - 2 * rim, y1 - y0 - 2 * rim, .02), on(mid, middle, floor - .02), soft=0)
    m.box("satin", "#70767c", (x1 - x0 - 2 * rim, spec["rail"] * U, .03), on(mid, middle, top - .03), soft=.003)
    for bay in range(1, spec["bays"]):
        x = x0 + rim + bay * spec["long"] * U
        m.box("satin", "#70767c", (.022, y1 - y0 - 2 * rim, .012), on(x, middle, top - .022), soft=0)
        m.box("enamel", "#e6eef1", (.02, y1 - y0 - 2 * rim, top - floor - .03), on(x, middle, floor), soft=0)
    # Frost along the top of the inside walls.
    for w, d, at in ((x1 - x0 - 2 * rim, .012, (mid, y0 + rim + .006)), (x1 - x0 - 2 * rim, .012, (mid, y1 - rim - .006))):
        m.box("ice", "#f7fcff", (w, d, .07), on(*at, top - .1), soft=.004)
    # What is in them: thrown in flat, in heaps, each kind to its own end of a bay.
    stock = (("pizza", "pizza", "fish"), ("ice vanilla", "ice choc", "ice straw"), ("peas", "chips", "peas"), ("lollies", "fish", "ice choc"), ("chips", "peas", "pizza"), ("ice straw", "ice vanilla", "lollies"))
    for which in range(2 * spec["bays"]):
        bay, row = which % spec["bays"], which // spec["bays"]
        bx0 = x0 + rim + bay * spec["long"] * U + .02
        bx1, by0 = bx0 + spec["long"] * U - .04, y0 + rim + row * (spec["deep"] + spec["rail"]) * U + .02
        by1 = by0 + spec["deep"] * U - .04
        for layer in range(3):
            for _ in range(7):
                name = pick.choice(stock[which])
                w, d, h = goods.size(name)
                turn = pick.choice((0, math.pi / 2)) + pick.uniform(-.25, .25)
                reach = max(w, d) / 2
                if bx1 - bx0 < 2 * reach or by1 - by0 < 2 * reach:
                    continue
                goods.put(p, name, on(pick.uniform(bx0 + reach, bx1 - reach), pick.uniform(by0 + reach, by1 - reach), floor + layer * .045 + pick.uniform(0, .012)), turn)
    p.done()
    # On the side that faces the player: a ticket rail, and what the freezers hold.
    for x in (x0 + .5, mid, x1 - .5):
        m.printed_label("freezer_sticker", (.12, .12), on(x, y1 + .0015, .5), FRONT)
    strip_pile = Pile(m)
    strip(strip_pile, x0 + .05, x1 - .05, -(y1 + .011), top - .03, pick, .034)
    strip_pile.done()


# ------------------------------------------------------------------ the checkout
@model("scanner")
def scanner(m, s, *_):
    xs, ys, z = [p[0] * U for p in s["p"]], [-p[1] * U for p in s["p"]], s["p"][0][2] * U
    cx, cy, w, d = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys)
    m.box("steel", "#c9ced2", (w, d, .004), (cx, cy, z - .0034), soft=0)
    m.box("gloss", "#0c0d10", (w * .36, d * .44, .0012), (cx, cy, z + .0006), soft=0)
    for sx in (-1, 1):                                      # the plate that things are weighed on, marked out at its corners
        for sy in (-1, 1):
            m.box("matte", "#3d4449", (.07, .006, .0004), (cx + sx * (w * .42 - .035), cy + sy * d * .4, z + .0009), soft=0)
            m.box("matte", "#3d4449", (.006, .07, .0004), (cx + sx * w * .42, cy + sy * (d * .4 - .035), z + .0009), soft=0)
    m.box("satin", "#aeb5b9", (w * .36 + .03, d * .44 + .03, .0008), (cx, cy, z + .0004), soft=0)
    for turn in (-.5, .5):                                  # the two slots that the red light comes up through
        m.box("gloss", "#2a1512", (.012, d * .36, .0006), (cx, cy, z + .0018), soft=0, turn=(0, 0, turn))


@model("chute")
def chute(m, s, *_):
    m.sheet("steel", "#c5cace", [(x * U, -y * U, z * U) for x, y, z in s["p"]])


@model("packing")
def packing(m, s, *_):
    m.sheet("satin", "#a9b2b7", [(x * U, -y * U, z * U) for x, y, z in s["p"]])


@more
def checkout():
    x0, y0, x1, y1, _, top = rect_of("Checkout")
    top += .004
    m, pick = plan("Checkout"), random.Random(21)
    spec = data["hazards"]["belt"]
    belt_y0, belt_y1 = (spec["y"] - spec["halfY"]) * U + MID[1], (spec["y"] + spec["halfY"]) * U + MID[1]
    mid, middle = (x0 + x1) / 2, (y0 + y1) / 2
    # The counter: grey laminate on a dark plinth, with a steel top that the belt runs in.
    m.box("satin", BLACK, (x1 - x0 - .04, y1 - y0 - .06, .08), on(mid, middle, 0), soft=.003)
    m.box("satin", "#d9dcda", (x1 - x0, y1 - y0, top - .1), on(mid, middle, .08), soft=.008)
    m.box("satin", TEAL, (x1 - x0 + .004, .006, .09), on(mid, y1 + .001, top - .22), soft=0)
    m.box("steel", "#c9ced2", (x1 - x0 + .01, y1 - y0 + .01, .02), on(mid, middle, top - .02), soft=.004)
    # The customer's side: a rail, and a ledge that slopes away from it. The cashier's: a desk with the till on it.
    rx0, ry0, rx1, ry1, rz0, rz1 = rect_of("Belt rail")
    m.box("steel", "#c9ced2", (rx1 - rx0, ry1 - ry0, rz1 - rz0), on((rx0 + rx1) / 2, (ry0 + ry1) / 2, rz0), soft=.008)
    dx0, dy0, dx1, dy1, dz0, dz1 = rect_of("Cashier desk")
    m.box("satin", "#474c52", (dx1 - dx0, dy1 - dy0, dz1 - dz0), on((dx0 + dx1) / 2, (dy0 + dy1) / 2, dz0), soft=.006)
    for k, x in enumerate((5.75, 6.12)):                    # the bars that part one shopper's things from the next's
        with m.moved(on(x, dy0 + .09 + k * .03, dz1), turn=.2 - k * .5):
            m.cut("plastic", "#d8322a", [(-.16, -.02), (.16, -.02), (.16, .02), (-.16, .02)], .034, soft=.006)
            m.printed_label("next_customer", (.3, .0375), (0, 0, .0345))
    # The till: a screen on a post that faces the shopper, a drawer under it, and the slip of paper it has printed.
    tx0, ty0, tx1, ty1, tz0, tz1 = rect_of("Till")
    t, tm = plan("Till", "till"), ((tx0 + tx1) / 2, (ty0 + ty1) / 2)
    t.box("satin", "#2b2e33", (.36, ty1 - ty0, .1), on(*tm, tz0), soft=.008)
    t.rod("satin", "#2b2e33", on(tm[0], tm[1], tz0 + .1), on(tm[0], tm[1], tz0 + .2), .016)
    with t.moved(on(tm[0], tm[1] + .01, tz0 + .19), roll=-.22):
        t.box("satin", "#1b1c1f", (.36, .03, .25), (0, 0, 0), soft=.006)
        t.printed_label("till_screen", (.33, .212), (0, -.0156, .125), FRONT)
    t.box("satin", "#3a3e44", (.11, .1, .07), on(tx1 + .1, tm[1], tz0), soft=.006)
    with t.moved(on(tx1 + .1, tm[1] + .02, tz0 + .07)):
        t.bent_label("receipt", (.058, .16), lambda u: .1 * math.sin(u * 1.9) + .002, (0, -.07, 0))
    # The card reader on its stalk, tipped towards the shopper.
    cx0, cy0, cx1, cy1, cz0, cz1 = rect_of("Card reader")
    m.rod("satin", "#2b2e33", on((cx0 + cx1) / 2, (cy0 + cy1) / 2, cz0), on((cx0 + cx1) / 2, (cy0 + cy1) / 2, cz0 + .08), .012)
    with m.moved(on((cx0 + cx1) / 2, (cy0 + cy1) / 2, cz0 + .08), roll=.7):
        m.box("satin", "#22252b", (.085, .15, .028), (0, 0, 0), soft=.008)
        m.printed_label("card_screen", (.064, .05), (0, .04, .0285))
        m.printed_label("card_keys", (.064, .077), (0, -.032, .0285))
    # The pole with the lane's number on it. The lamp at its top is the game's (supermarket-effects.ts).
    lx0, ly0, lx1, ly1, lz0, lz1 = rect_of("Lane light")
    pole = plan("Lane light", "lane")
    pole.rod("alloy", STEEL, on((lx0 + lx1) / 2, (ly0 + ly1) / 2, lz0), on((lx0 + lx1) / 2, (ly0 + ly1) / 2, lz1), .014)
    pole.box("satin", TEAL, (.2, .03, .2), on((lx0 + lx1) / 2, (ly0 + ly1) / 2 + .02, lz1 - .32), soft=.006)
    pole.printed_label("lane_number", (.18, .18), on((lx0 + lx1) / 2, (ly0 + ly1) / 2 + .0355, lz1 - .22), FRONT)
    # The sweets, where a child in a trolley can reach them: four tipped trays, one above and behind the other.
    sx0, sy0, sx1, sy1, _, sz1 = rect_of("Sweets rack")
    m.box("satin", "#2b2e33", (sx1 - sx0, sy1 - sy0, .08), on((sx0 + sx1) / 2, (sy0 + sy1) / 2, 0), soft=.003)
    m.box("satin", "#e9e4d6", (sx1 - sx0, .02, sz1 - .08), on((sx0 + sx1) / 2, sy0 + .01, .08), soft=.003)
    for x in (sx0 + .012, sx1 - .012):
        m.box("satin", "#e9e4d6", (.024, sy1 - sy0 - .006, sz1 - .084), on(x, (sy0 + sy1) / 2 + .003, .08), soft=.003)
    p, bars = Pile(m), ("bar choc", "bar nut", "bar mint", "bar caramel", "bar wafer", "bar fruit", "gum")
    for k in range(4):
        z, back = .2 + k * .17, sy0 + .03 + (3 - k) * .04
        deep = sy1 - back
        with m.moved(on((sx0 + sx1) / 2, back, z + deep * .35), roll=.34):
            m.box("satin", "#f4f1e8", (sx1 - sx0 - .05, deep * 1.05, .008), (0, -deep * .525, -.008), soft=0)
            m.box("satin", "#d8322a", (sx1 - sx0 - .05, .008, .03), (0, -deep * 1.05, -.008), soft=0)
        x = sx0 + .04
        while x < sx1 - .1:
            name = bars[(k * 3 + int(x * 13)) % len(bars)]
            w, d, h = goods.size(name)
            for row in range(3):
                for up in range(pick.randint(2, 4)):
                    y = sy1 - .012 - row * (d + .004) - d / 2
                    goods.put(p, name, on(x + w / 2, y, _tray(z, deep, y - back) + up * h), pick.uniform(-.04, .04))
            x += w + .012
    p.done()
    # Past the scanner: the steel chute with its sides, and the shelf for packing at.
    bx0, by0, bx1, by1, _, bz1 = rect_of("Chute base")
    m.box("satin", "#d9dcda", (bx1 - bx0, by1 - by0, bz1 - .08), on((bx0 + bx1) / 2, (by0 + by1) / 2, .08), soft=.006)
    m.box("satin", BLACK, (bx1 - bx0 - .02, by1 - by0 - .06, .08), on((bx0 + bx1) / 2, (by0 + by1) / 2, 0), soft=.003)
    for i in range(2):
        ax0, ay0, ax1, ay1, az0, az1 = rect_of("Chute side", i)
        m.cut("steel", "#c9ced2", [(-(ax1 - ax0) / 2, 0), ((ax1 - ax0) / 2, 0), ((ax1 - ax0) / 2, .05), (-(ax1 - ax0) / 2, az1 - az0)], ay1 - ay0, on((ax0 + ax1) / 2, ay0, az0 - .005), (math.pi / 2, 0, 0))
    px0, py0, px1, py1, _, pz1 = rect_of("Packing shelf")
    m.box("satin", "#d9dcda", (px1 - px0, py1 - py0, pz1 - .08), on((px0 + px1) / 2, (py0 + py1) / 2, .08), soft=.008)
    m.box("satin", BLACK, (px1 - px0 - .04, py1 - py0 - .06, .08), on((px0 + px1) / 2, (py0 + py1) / 2, 0), soft=.003)
    # What every checkout has round it at hip height: a black bumper for trolleys to hit, and the shop's colour in a band below.
    for (ax0, ay0, ax1, ay1) in ((bx0, by0, px1, py1 + .0), ):
        m.box("rubber", "#1d1f22", (px1 - bx0 + .014, .012, .034), on((bx0 + px1) / 2, by0 - .004, pz1 - .05), soft=.004)
        m.box("rubber", "#1d1f22", (px1 - px0 + .014, .012, .034), on((px0 + px1) / 2, py1 + .004, pz1 - .05), soft=.004)
        m.box("rubber", "#1d1f22", (bx1 - bx0, .012, .034), on((bx0 + bx1) / 2, by1 + .004, pz1 - .05), soft=.004)
        m.box("satin", TEAL, (bx1 - bx0, .006, .09), on((bx0 + bx1) / 2, by1 + .001, pz1 - .22), soft=0)
        m.box("rubber", "#1d1f22", (.012, py1 - py0 + .014, .034), on(px1 + .004, (py0 + py1) / 2, pz1 - .05), soft=.004)
        m.box("satin", TEAL, (px1 - px0 + .006, .006, .09), on((px0 + px1) / 2, py1 + .001, pz1 - .22), soft=0)
        m.box("satin", TEAL, (.006, py1 - py0 + .006, .09), on(px1 + .001, (py0 + py1) / 2, pz1 - .22), soft=0)
    # On the shelf, out of the road: the roll of small bags, and a tin for the lifeboats.
    m.rod("plastic", "#f1efe9", on(px1 - .09, py0 + .07, pz1 + .034), on(px1 - .09, py0 + .27, pz1 + .034), .034, 14)
    m.rod("satin", "#8a6a45", on(px1 - .09, py0 + .06, pz1 + .034), on(px1 - .09, py0 + .28, pz1 + .034), .012, 8)
    m.turned("satin", "#1f5fae", [(0, 0), (.036, 0), (.036, .1), (.03, .106), (0, .106)], on(px1 - .1, py1 - .1, pz1), sides=16)
    m.box("satin", "#17181b", (.03, .004, .002), on(px1 - .1, py1 - .1, pz1 + .106), soft=0)
    gx0, gy0, gx1, gy1, gz0, gz1 = rect_of("Carrier bags")
    for k in range(9):                                      # bags for life, in a pile
        m.box("satin", "#f4f1e8", (.16 + .002 * (k % 3), .19, .012), on((gx0 + gx1) / 2 + .003 * math.sin(k * 2.1), (gy0 + gy1) / 2 + .003 * math.cos(k * 1.3), gz0 + k * .0125), soft=.003, turn=(0, 0, .05 * math.sin(k * 3.3)))
    m.printed_label("bag", (.15, .18), on((gx0 + gx1) / 2, (gy0 + gy1) / 2, gz0 + 9 * .0125 + .0008), (0, 0, .05 * math.sin(8 * 3.3)))


def _tray(z, deep, out):
    """How high a tipped tray's floor is, `out` from its back edge."""
    return z + deep * .35 - out * math.tan(.34) + .002


def bent_label(self, name, size, rise, at=(0, 0, 0), n=8, colour="#ffffff"):
    """A printed slip that is not flat: `rise(u)` is how high it stands u of the way along its length, away from the player."""
    (w, d), (x0, y0, x1, y1) = size, LABELS[name]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    rows = [[bm.verts.new((e * w / 2 + at[0], at[1] + k / n * d * math.cos(.9 * k / n), at[2] + rise(k / n))) for e in (-1, 1)] for k in range(n + 1)]
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        f = bm.faces.new((a[0], a[1], b[1], b[0]))
        for loop, (u, v) in zip(f.loops, ((x0, k), (x1, k), (x1, k + 1), (x0, k + 1))):
            loop[layer].uv = (u, y1 + (y0 - y1) * v / n)
    return self.add(bm, "label", colour, smooth=True, own_uv=True, as_drawn=True)


Maker.bent_label = bent_label


# ------------------------------------------------------------------ light
def lamps():
    """More lights to bake with the sky: the strips over the aisles, the cold light inside the freezers and under the dairy cabinet's
    head, and a warm one over the fruit."""
    out = []

    def lamp(name, kind, at, energy, colour, size, aim=None):
        light = bpy.data.lights.new(name, kind)
        light.energy, light.color = energy, colour
        if kind == "AREA":
            light.shape, light.size, light.size_y = "RECTANGLE", *size
        else:
            light.shadow_soft_size = size
        o = bpy.data.objects.new(name, light)
        o.location = (at[0] - MID[0], MID[1] - at[1], at[2])
        if aim:
            o.rotation_euler = Vector(aim).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(o)
        out.append(o)
    # Strip lights over each aisle, running across the shop.
    for y in (1.15, 3.05, 4.9, 6.4):
        for x in (1.6, 4.6, 7.6):
            lamp("Strip light", "AREA", (x, y, 3.4), 14, (1, .97, .9), (2.4, .22))
    for i in range(5):                                      # each freezer's own light, through its door
        x0, _, x1, y1, _, top = rect_of("Freezer", i)
        lamp("Freezer light", "AREA", ((x0 + x1) / 2, y1 - .08, 1.05), 3.2, (.74, .92, 1), (.5, 1.5), (0, -1, -.25))
    x0, _, x1, y1, _, top = rect_of("Dairy cabinet")
    for k in range(4):
        lamp("Dairy light", "AREA", (x0 + (k + .5) * (x1 - x0) / 4, .58, top - .17), 5, (1, .98, .92), (1.0, .08), (0, -.5, -1))
    x0, y0, x1, y1, _, _ = rect_of("Produce rack")
    for k in range(3):
        lamp("Produce light", "AREA", (.75, y0 + (k + .5) * (y1 - y0) / 3, 1.9), 5, (1, .88, .7), (.2, 1.1), (-.35, 0, -1))
    x0, y0, x1, y1, _, top = rect_of("Chest freezer")
    lamp("Chest light", "AREA", ((x0 + x1) / 2, (y0 + y1) / 2, top - .06), 1.6, (.8, .94, 1), (x1 - x0 - .2, .5), (0, 0, -1))
    return out


def render_env():
    """The shop all round, seen from over the middle aisle, with the ceiling and its strip lights, which the game never shows: what
    shines in the floor and on the cars."""
    scene = bpy.context.scene
    extra = []

    def pane(name, corners, colour, strength):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        mat.node_tree.nodes.clear()
        emit, out = mat.node_tree.nodes.new("ShaderNodeEmission"), mat.node_tree.nodes.new("ShaderNodeOutputMaterial")
        emit.inputs[0].default_value, emit.inputs[1].default_value = (*colour, 1), strength
        mat.node_tree.links.new(emit.outputs[0], out.inputs[0])
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(corners, [], [tuple(range(len(corners)))])
        mesh.materials.append(mat)
        o = bpy.data.objects.new(name, mesh)
        o.visible_shadow = o.visible_diffuse = False
        scene.collection.objects.link(o)
        extra.append(o)
    x0, x1, y0, y1, top = -MID[0], ROOM[0] - MID[0], MID[1] - ROOM[1], MID[1], 3.2
    pane("Ceiling", [(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], (.82, .84, .82), .32)
    for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1))):                    # the two walls behind the camera: a shop front, dark outside
        pane("Shop front", [(*a, 0), (*b, 0), (*b, top), (*a, top)], (.3, .36, .42), .25)
    for a, b in (((x0, y1), (x1, y1)), ((x0, y0), (x0, y1))):
        pane("Upper wall", [(*a, TALL), (*b, TALL), (*b, top), (*a, top)], (.9, .88, .82), .3)
    for y in (1.15, 3.05, 4.9, 6.4):
        for x in (1.6, 4.6, 7.6):
            cx, cy = x - MID[0], MID[1] - y
            pane("Strip", [(cx - 1.2, cy - .09, top - .05), (cx + 1.2, cy - .09, top - .05), (cx + 1.2, cy + .09, top - .05), (cx - 1.2, cy + .09, top - .05)], (1, .98, .93), 16)
    np, kit = room_kit.np, room_kit.kit
    cam_data = bpy.data.cameras.new("_Env")
    cam_data.type, cam_data.panorama_type = "PANO", "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("_Env", cam_data)
    spot = room_kit.data["hazards"]["cradle"]
    cam.location = (spot["x"] * U, -spot["y"] * U, spot["z"] * U)
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1024, 512, 100
    scene.cycles.samples, scene.cycles.use_denoising = 32 if room_kit.QUICK else 96, True
    scene.view_settings.view_transform = "Standard"
    raw = os.path.join(tempfile.gettempdir(), "supermarket-env.exr")
    scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "16"
    scene.render.filepath = raw
    print("Rendering the panorama", flush=True)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(raw, check_existing=False)
    w, h = image.size
    pixels = np.array(image.pixels[:], np.float32).reshape(h, w, 4)
    os.remove(raw)
    rgb = pixels[::-1, :, :3].copy()
    # Below the horizon it sees the floor and whatever stands nearest: grey that, or all the chrome in the shop takes its colour.
    low = rgb[h // 2:]
    low += (low.mean(axis=2, keepdims=True) - low) * .65
    kit.save_rgbm(os.path.join(room_kit.OUT, "office-env.webp"), rgb)
    for o in (cam, *extra):
        bpy.data.objects.remove(o)
