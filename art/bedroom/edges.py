"""What stands along the road where the layout asks for hard objects (`Edge block`): the things a bedroom floor gathers.

Nobody wants the same thing over and over, so the edge is made of *runs*. A run is a metre or so of one side of the road, and each
run is one kind of thing that somebody might have lined up or left there: a domino run, a chess set, a row of paint pots, a scarf.
No kind is used for two runs (`python3 art/bedroom/run.py art/bedroom/build_bedroom_art.py -- --tally` says so if the layout ever
needs more runs than there are kinds), and inside a run no two pieces are alike: every domino has its own spots, every book its own
cover. Each piece fills the block it stands for, so what stops a car is what is seen."""
import math
import random

from mathutils import Vector

import making
from making import FRONT, U, Maker, linear, ring, toned
from pieces import MID, MODELS, PINE, data, grid, model, on, plan, where, wrapped

BRIGHT = ["#c7533f", "#2b426b", "#3f8f8a", "#e3c15a", "#8a7fb5", "#d98aa6", "#3d5a3a", "#e8793f", "#3fa7d6", "#b7d334"]
PAPER, INK, STEEL, BRASS = "#efe6d2", "#17191c", "#c9cdd3", "#c9a24a"


# ---------------------------------------------------------------- shapes most of them are made of
def cyl(m, material, colour, r, z0, z1, x=0, y=0, sides=14, soft=0.0):
    soft = soft or min(r, z1 - z0) * .12
    return m.turned(material, colour, [(0, z0), (r - soft, z0), (r, z0 + soft), (r, z1 - soft), (r - soft, z1), (0, z1)], (x, y, 0), sides=sides)


def lie(m, material, colour, r, x0, x1, y=0, z=None, sides=12):
    z = r if z is None else z
    return m.rod(material, colour, (x0, y, z), (x1, y, z), r, sides)


def ball(m, material, colour, r, x=0, y=0, z=0, cuts=3):
    return m.pebble(material, colour, (2 * r, 2 * r, 2 * r), (x, y, z), square=0, cuts=cuts)


def band(m, material, colour, r, z0, z1, x=0, y=0, sides=14):
    """A label round something that stands."""
    return m.turned(material, colour, [(r + .0004, z0), (r + .0004, z1)], (x, y, 0), sides=sides)


def spots(m, colour, places, r=.0022, z=0.0, sides=6):
    for x, y in places:
        m.turned("matte", colour, [(0, z), (r, z)], (x, y, 0), sides=sides)


PIPS = {0: [], 1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, 1), (-1, 1), (1, -1)], 5: [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)],
        6: [(-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0)]}


# ---------------------------------------------------------------- the kinds. Each makes ONE piece in a slot `w` long, `d` deep and `h` high, about (0, 0)
def dominoes(m, w, d, h, pick, k):
    """A domino run, set up to be knocked down: every tile has its own spots, and now and then one has fallen against the next."""
    tall, wide, thick = min(h, .05), min(d, .025) * 1.9, .008
    fallen = k % 11 == 7
    with m.moved((0, 0, 0), 0, tip=.0) as _:
        with m.moved((-.006 if fallen else 0, 0, 0), 0, tip=-.5 if fallen else 0):
            m.box("plastic", "#f3efe3" if k % 5 else "#1d1f23", (thick, wide, tall), (0, 0, 0), .0015)
            ink = INK if k % 5 else "#f3efe3"
            m.box("matte", ink, (.0006, wide * .8, .0012), (thick / 2, 0, tall / 2 - .0006), 0)
            for half, n in ((.25, k % 7), (.75, (k * 3 + 2) % 7)):
                for px, pz in PIPS[n]:
                    m.turned("matte", ink, [(0, 0), (.0021, 0)], (thick / 2 + .0002, px * wide * .27, tall * half + pz * tall * .14), (0, math.pi / 2, 0), sides=6)


dominoes.pitch = .026


def chess(m, w, d, h, pick, k):
    """A chess set, out of its box and in no order."""
    wood, r = ("#e9dcc0", "#2a2622")[k % 2], .014
    kind = ["pawn", "rook", "pawn", "knight", "bishop", "pawn", "queen", "pawn", "king", "pawn", "bishop", "rook", "pawn", "knight"][k % 14]
    high = {"pawn": .042, "rook": .048, "knight": .054, "bishop": .062, "queen": .07, "king": .078}[kind]
    foot = [(0, 0), (r, 0), (r, .004), (r * .78, .008), (r * .5, .014)]
    if kind == "pawn":
        m.turned("satin", wood, foot + [(r * .36, high * .6), (r * .56, high * .66), (r * .3, high * .7), (r * .52, high * .82), (r * .44, high * .94), (0, high)], sides=12)
    elif kind == "rook":
        m.turned("satin", wood, foot + [(r * .52, high * .7), (r * .78, high * .76), (r * .78, high), (r * .5, high), (r * .5, high * .9), (0, high * .9)], sides=12)
    elif kind == "bishop":
        m.turned("satin", wood, foot + [(r * .34, high * .56), (r * .6, high * .6), (r * .3, high * .64), (r * .5, high * .78), (r * .3, high * .92), (r * .16, high * .95), (r * .2, high * .98), (0, high)], sides=12)
    elif kind == "knight":
        m.turned("satin", wood, foot + [(r * .5, high * .34), (0, high * .36)], sides=12)
        m.hose("satin", wood, [(0, 0, high * .3), (-.003, 0, high * .6), (.002, 0, high * .86), (.012, 0, high * .8)], [r * .5, r * .48, r * .44, r * .26], sides=8, flat=1.3)
        m.box("satin", wood, (.004, .003, .009), (-.002, 0, high * .9), .001, turn=(0, .4, 0))
    else:
        m.turned("satin", wood, foot + [(r * .36, high * .6), (r * .64, high * .64), (r * .34, high * .68), (r * .6, high * .84), (r * .7, high * .88), (0, high * .9)], sides=12)
        if kind == "queen":
            m.pebble("satin", wood, (.006, .006, .006), (0, 0, high * .9), square=0, cuts=2)
        else:
            m.box("satin", wood, (.0025, .0025, .012), (0, 0, high * .9), .0005)
            m.box("satin", wood, (.0025, .009, .0025), (0, 0, high * .9 + .006), .0005)
    m.turned("felt", "#2e6a43", [(0, .0003), (r * .96, .0003)], sides=12)


chess.pitch = .05


def paperbacks(m, w, d, h, pick, k):
    """Books left in piles, none square on the next. They reach back from the road, never into it."""
    if w < .1:                                                            # one fat pocket book on its edge, leaning
        colour = BRIGHT[(k * 3) % len(BRIGHT)]
        with m.moved((0, 0, 0), .2 * (-1) ** k):
            m.box("pages", PAPER, (w * .8, d * .62, h * .96), (0, 0, .002), .001)
            m.box("card", colour, (w * .84, d * .7, .002), (0, 0, 0), 0)
            m.box("card", colour, (w * .84, .002, h), (0, -d * .35, 0), .0005)
            m.box("card", colour, (w * .84, .002, h), (0, d * .35, 0), .0005)
            m.box("card", toned(colour, .86), (.002, d * .7, h), (w * .42, 0, 0), .0005)
        return
    z, n = 0.0, max(2, round(h / .02))
    for i in range(n):
        thick, colour, turn = h / n, BRIGHT[(k * 3 + i * 7) % len(BRIGHT)], pick.uniform(-.06, .06)
        sw, sd = min(w, .21) * pick.uniform(.86, .98), .125 * pick.uniform(.9, 1)
        back = (sd - d) / 2                                               # the road is on the other side
        m.box("pages", PAPER, (sw - .006, sd - .004, thick - .003), (0, back + .001, z + .0015), .001, turn=(0, 0, turn))
        m.box("card", colour, (sw, sd, .003), (0, back, z + thick - .003), .001, turn=(0, 0, turn))
        m.box("card", colour, (sw, sd, .0015), (0, back, z), 0, turn=(0, 0, turn))
        m.box("card", toned(colour, .9), (sw, .003, thick), (0, back - sd / 2 + .0015, z), .001, turn=(0, 0, turn))
        if i == n - 1:
            m.printed(f"cover{(k * 5 + 3) % 43}", (sd * .98, sw * .98), (0, back, z + thick + .0004), (0, 0, turn + math.pi / 2))
        z += thick


paperbacks.pitch = .21


def cans(m, w, d, h, pick, k):
    """Empties, stood in a row like a trophy cabinet: no two the same drink."""
    r, high = min(w, d * 1.15) * .48, .115 if k % 3 else .15
    body, stripe = [("#1c1e22", "#b7d334"), ("#e2574c", "#f3efe3"), ("#3fa7d6", "#f3efe3"), ("#e8793f", "#1c1e22"), ("#f3efe3", "#8a7fb5"), ("#2f7a4a", "#e3c15a"), ("#8a7fb5", "#e3c15a"), ("#e3c15a", "#c7533f")][k % 8]
    crushed = k % 6 == 4
    if crushed:
        high *= .55
    m.turned("alloy", STEEL, [(0, 0), (r * .78, 0), (r, .008), (r, high - .012), (r * .82, high - .002), (r * .78, high), (r * .7, high - .003), (0, high - .003)], sides=16)
    band(m, "alloy", body, r, high * .12, high * .84, sides=16)
    band(m, "alloy", stripe, r + .0003, high * (.3 + .2 * (k % 2)), high * (.42 + .2 * (k % 2)), sides=16)
    m.turned("alloy", ["#d9dde2", body, "#d6b25a", "#1c1e22"][k % 4], [(0, high - .0028), (r * .7, high - .0028)], sides=14)
    m.box("alloy", "#8d9299", (.012, .008, .0012), (r * .25, 0, high - .0026), .0004, turn=(0, 0, k * 1.3))
    m.turned("matte", INK, [(0, high - .0026), (.004, high - .0026)], (-r * .3 * math.cos(k * 1.3), -r * .3 * math.sin(k * 1.3), 0), sides=6)


cans.pitch = .068


def bricks(m, w, d, h, pick, k):
    """Building bricks, clicked into a low wall that was never finished."""
    stud, unit, plate = .0024, .008, .0096
    rows = max(2, round(h / plate) - (k % 3 == 0))
    for row in range(rows):
        long = [4, 2, 3, 4, 2][(k + row) % 5]
        size, colour = long * unit, BRIGHT[(k * 2 + row * 3) % len(BRIGHT)]
        x = ((k + row) % 2 - .5) * unit * (1 if size + unit < w else 0)
        deep = 2 * unit
        m.box("plastic", colour, (min(size, w), deep, plate), (x, 0, row * plate), .0006)
        if row == rows - 1:
            for i in range(long):
                for j in (-.5, .5):
                    cx = x - size / 2 + (i + .5) * unit
                    if abs(cx) < w / 2:
                        m.turned("plastic", colour, [(stud, 0), (stud, .0017), (0, .0017)], (cx, j * unit, (row + 1) * plate), sides=8)


bricks.pitch = .034


def tech(m, w, d, h, pick, k):
    """Chargers and what they charge."""
    if w > .18:                                                           # an extension lead, with one thing plugged into it
        m.box("plastic", "#f1ede4", (w * .94, d * .86, .034), (0, 0, 0), .006, steps=2, corner=.008)
        n = max(2, int(w / .06))
        for i in range(n):
            x = -w * .4 + (i + .5) * w * .8 / n
            m.box("plastic", "#dcd7cb", (.034, .034, .0008), (x, 0, .034), 0)
            for px, py in ((0, .008), (-.009, -.006), (.009, -.006)):
                m.box("matte", "#3a3c40", (.006, .003, .0006), (x + px, py, .0348), 0)
        m.box("lit", "#ff6a4a", (.012, .006, .002), (w * .43, 0, .034), .0008)
        m.box("plastic", "#23252b", (.044, .04, .03), (-w * .4 + .5 * w * .8 / n, 0, .034), .005, steps=2)
        return
    which = k % 6
    if which == 0:                                                        # a charger, its pins up
        m.box("plastic", "#f1ede4", (min(w, .044), d * .74, h * .7), (0, 0, 0), .006, steps=2)
        for y in (-.009, .009):
            m.box("alloy", BRASS, (.006, .0016, .014), (0, y, h * .7), .0005)
    elif which == 1:                                                      # a power bank on its edge
        m.box("alloy", "#3a4150", (w * .9, .016, h), (0, 0, 0), .004, steps=2)
        for i in range(4):
            m.box("lit", "#6fd0ff" if i < 2 else "#2a3340", (.004, .001, .004), (-.012 + i * .008, -.0084, h * .8), 0)
    elif which == 2:                                                      # the case for earbuds, open
        wrapped(m, "plastic", "#f4f2ec", (0, 0, .013), (w * .42, d * .36, .013), square=.5, n=8)
        m.box("plastic", "#f4f2ec", (w * .8, .004, .03), (0, d * .34, .012), .002, turn=(-.35, 0, 0))
        for x in (-.008, .008):
            ball(m, "plastic", "#ffffff", .0055, x, 0, .02, cuts=2)
    elif which == 3:                                                      # a mouse
        wrapped(m, "plastic", "#23252b", (0, 0, .016), (w * .48, d * .5, .017), square=.3, n=9)
        m.box("lit", "#b7d334", (.012, .004, .001), (-.004, 0, .0325), .0004)
    elif which == 4:                                                      # batteries, stood up
        for i, (x, y) in enumerate(((-.011, -.008), (.011, -.006), (0, .011))):
            cyl(m, "alloy", ["#c7533f", "#2b426b", "#3d5a3a"][(k + i) % 3], .007, 0, .046, x, y, sides=10)
            cyl(m, "alloy", BRASS, .007, .046, .0465, x, y, sides=10)
            cyl(m, "alloy", STEEL, .0025, .0465, .049, x, y, sides=8)
    else:                                                                 # a memory stick and its cap
        m.box("plastic", BRIGHT[k % len(BRIGHT)], (w * .7, .018, .009), (0, -.006, 0), .002, turn=(0, 0, .3))
        m.box("alloy", STEEL, (.012, .012, .0045), (w * .32, .004, .002), .0005, turn=(0, 0, .3))
        ball(m, "plastic", "#f1ede4", h * .42, -w * .1, .012, 0, cuts=2)


tech.pitch = .05


def pens(m, w, d, h, pick, k):
    """Felt-tips and what else was in the pencil case."""
    if w > .12:
        n = max(3, int(d / .012))
        for i in range(n):
            y, colour = -d / 2 + (i + .5) * d / n, BRIGHT[(k + i * 3) % len(BRIGHT)]
            long, off, lift = min(w, .16) * pick.uniform(.82, .98), pick.uniform(-.012, .012), .0065
            lie(m, "satin", "#f1ede2", .006, -long / 2 + off, long / 2 - .03 + off, y, lift, sides=8)
            lie(m, "satin", colour, .0063, long / 2 - .03 + off, long / 2 + off, y, lift, sides=8)
        for i in range(max(1, n - 2)):                                    # and a second layer across them
            y, colour = -d / 3 + i * d / max(1, n - 2) * .66, BRIGHT[(k * 5 + i) % len(BRIGHT)]
            lie(m, "satin", colour, .0055, -w * .3 + i * .01, w * .22 + i * .012, y, .018, sides=8)
        return
    which = k % 5
    if which == 0:                                                        # a rubber, worn at one corner
        m.box("matte", "#f4f2ec", (w * .86, d * .5, h * .5), (0, 0, 0), .004, steps=2, turn=(0, 0, .3))
        m.box("card", "#3fa7d6", (w * .5, d * .52, h * .52), (-w * .12, -.003, 0), .003, turn=(0, 0, .3))
    elif which == 1:                                                      # a glue stick
        cyl(m, "plastic", "#f1ede4", .013, 0, h * 1.3, sides=12)
        band(m, "plastic", "#c7533f", .013, h * .15, h * .85, sides=12)
        cyl(m, "plastic", "#c7533f", .0135, h * 1.05, h * 1.3, sides=12)
    elif which == 2:                                                      # a roll of sticky tape
        m.turned("gloss", "#e9d9a6", [(.012, 0), (.022, 0), (.022, .018), (.012, .018), (.012, 0)], sides=16)
        m.turned("card", "#b98f63", [(.0118, 0), (.0118, .018)], sides=16)
    elif which == 3:                                                      # a pencil sharpener and what came out of it
        m.box("alloy", STEEL, (.026, .016, .011), (0, 0, 0), .001, turn=(0, 0, -.4))
        for i in range(4):
            m.turned("timber", "#d9b98a", [(.004 + i * .001, 0), (.007 + i * .001, .0012)], (.012 * math.cos(i * 1.7), .013 * math.sin(i * 1.7), 0), sides=8)
    else:                                                                 # a bottle of correction fluid
        cyl(m, "plastic", "#f4f2ec", .012, 0, h * .8, sides=12)
        cyl(m, "plastic", "#2b426b", .008, h * .8, h * 1.25, sides=10)


pens.pitch = .16


def toiletries(m, w, d, h, pick, k):
    """Off the chest of drawers, one way and another."""
    if w > .13:
        if k % 2:                                                         # a can of deodorant, on its side
            r = d * .4
            m.turned("alloy", ["#2b426b", "#1d1f23", "#3f8f8a"][k % 3], [(0, 0), (r, .004), (r, w * .7), (r * .7, w * .78), (r * .5, w * .82), (0, w * .82)], (-w * .45, 0, r), (0, math.pi / 2, 0), sides=14)
            cyl(m, "plastic", "#d9d4c9", r * .52, 0, .02, w * .42, .004, sides=10)
        else:                                                             # a hairbrush, bristles up
            wrapped(m, "plastic", "#8a7fb5", (-w * .16, 0, .012), (w * .3, d * .46, .012), square=.4, n=9)
            lie(m, "plastic", "#8a7fb5", .008, w * .1, w * .46, 0, .011, sides=8)
            for i in range(7):
                for j in range(4):
                    m.box("matte", INK, (.0012, .0012, .014), (-w * .36 + i * w * .065, -d * .26 + j * d * .17, .02), 0)
        return
    which, r = k % 6, min(w, d) * .44
    if which == 0:                                                        # a tub of hair wax
        cyl(m, "plastic", "#23252b", r, 0, .03, sides=14)
        cyl(m, "alloy", "#b7bcc4", r * 1.02, .03, .04, sides=14)
    elif which == 1:                                                      # roll-on
        m.turned("plastic", "#e9f1f4", [(0, 0), (r * .8, 0), (r * .9, .01), (r * .75, .05), (r * .6, .056), (r * .7, .06), (r * .7, .082), (0, .084)], sides=12)
        band(m, "plastic", "#3fa7d6", r * .9, .014, .04, sides=12)
    elif which == 2:                                                      # aftershave, somebody's first bottle
        m.box("glass", "#9fc7d6", (r * 1.6, r * 1.2, .05), (0, 0, 0), .004, steps=2)
        cyl(m, "alloy", "#30333a", r * .5, .05, .068, sides=10)
    elif which == 3:                                                      # lip balm and a hair bobble
        cyl(m, "plastic", "#d98aa6", .008, 0, .06, -.008, 0, sides=10)
        m.hose("knit", "#17191c", [(.012 + .011 * math.cos(a), .011 * math.sin(a), .004) for a in (i * math.pi / 5 for i in range(10))], .0035, sides=5, closed=True)
    elif which == 4:                                                      # nail varnish
        m.turned("glass", BRIGHT[(k // 6) % len(BRIGHT)], [(0, 0), (r * .7, 0), (r * .78, .006), (r * .7, .03), (r * .3, .034)], sides=10)
        cyl(m, "plastic", INK, r * .32, .034, .066, sides=8)
    else:                                                                 # a pot of spot cream, lid off beside it
        cyl(m, "plastic", "#f4f2ec", r * .8, 0, .026, -.006, 0, sides=12)
        cyl(m, "plastic", "#3f8f8a", r * .84, 0, .009, .014, .012, sides=12)


toiletries.pitch = .052


def coins(m, w, d, h, pick, k):
    """Pocket money, counted into piles."""
    for i, (x, y) in enumerate(((-w * .2, -d * .14), (w * .2, d * .12)) if w > .04 else ((0, 0),)):
        metal, r = [("#b87a4b", .0105), ("#c9cdd3", .012), ("#d6b25a", .0115)][(k + i) % 3]
        n = 3 + (k * 5 + i * 3) % 9
        for c in range(n):
            lean = pick.uniform(-.0012, .0012)
            cyl(m, "alloy", toned(metal, 1 + .08 * math.sin(c * 2.1)), r, c * .0021, c * .0021 + .0019, x + lean, y + lean, sides=10, soft=.0003)
    if k % 3 == 0:
        cyl(m, "alloy", "#d6b25a", .0115, 0, .0019, w * .1, -d * .34, sides=10, soft=.0003)


coins.pitch = .05


def balls(m, w, d, h, pick, k):
    """Every ball in the room has ended up along here."""
    which, r = k % 7, min(w, .07) / 2
    if which == 0:                                                        # tennis
        ball(m, "felt", "#cfe04a", r * .96, cuts=4)
        m.hose("matte", "#f4f2ec", [(r * .96 * math.cos(a) * .72, r * .96 * math.sin(a), r + r * .64 * math.cos(a * 2) * .5) for a in (i * math.pi / 10 for i in range(20))], .0012, sides=4, closed=True)
    elif which == 1:                                                      # table tennis, three of them
        for i, (x, y) in enumerate(((-.016, -.008), (.016, -.004), (0, .014))):
            ball(m, "matte", ["#f4f2ec", "#f0a23c", "#f4f2ec"][i], .02, x * min(1, w / .05), y, 0, cuts=3)
    elif which == 2:                                                      # cricket
        ball(m, "gloss", "#8f2a22", r * .92, cuts=4)
        for off in (-.002, .002):
            m.turned("matte", "#efe6d2", [(r * .925, r * .92 + off - .0005), (r * .925, r * .92 + off + .0005)], sides=18)
    elif which == 3:                                                      # golf
        ball(m, "satin", "#f6f5f0", .0213, cuts=3)
        cyl(m, "timber", "#e2574c", .003, 0, .02, .03 * min(1, w / .07), .01, sides=6)
    elif which == 4:                                                      # a bouncy ball in a swirl of colours, and marbles
        ball(m, "gloss", BRIGHT[k % len(BRIGHT)], .017, -.012, 0, 0, cuts=3)
        for i in range(4):
            ball(m, "glass", BRIGHT[(k + i * 3) % len(BRIGHT)], .008, .012 + .012 * math.cos(i * 1.9), .014 * math.sin(i * 1.9), 0, cuts=2)
    elif which == 5:                                                      # squash, and a snooker ball from somewhere
        ball(m, "matte", "#1d1f23", .02, -.012 * min(1, w / .05), .006, 0, cuts=3)
        ball(m, "gloss", ["#c7533f", "#e3c15a", "#2f7a4a", "#2b426b"][k // 7 % 4], .0225, .02 * min(1, w / .05), -.006, 0, cuts=3)
    else:                                                                 # a hacky sack
        wrapped(m, "knit", BRIGHT[(k * 3) % len(BRIGHT)], (0, 0, r * .62), (r * .9, r * .9, r * .62), n=9)


balls.pitch = .07


def tower_blocks(m, w, d, h, pick, k):
    """The wooden tower game, the tower long since fallen: blocks stacked crosswise wherever they were tidied to."""
    long, wide, thick = .075, .025, .015
    layers = max(1, round(h / thick))
    for layer in range(layers):
        across = (layer + k) % 2
        n = 1 if across else max(1, min(2, int(d / wide)))
        for i in range(n):
            tone = toned("#d9b98a", pick.uniform(.9, 1.08))
            if across and w >= long * .5:
                m.box("timber", tone, (wide, min(long, d * 1.25), thick), ((i - (n - 1) / 2) * wide, 0, layer * thick), .001, turn=(0, 0, pick.uniform(-.08, .08)))
            else:
                m.box("timber", tone, (min(long, w), wide, thick), (0, (i - (n - 1) / 2) * wide * 1.04, layer * thick), .001, turn=(0, 0, pick.uniform(-.05, .05)))


tower_blocks.pitch = .08


def socks(m, w, d, h, pick, k):
    """Socks, paired and rolled, and never put away."""
    colour = ["#f1ede2", "#2b426b", "#c7533f", "#5f6b7a", "#e3c15a", "#3d5a3a", "#d98aa6", "#23252b"][k % 8]
    if w > .15:                                                           # a T-shirt rolled the way the internet says to
        wrapped(m, "knit", colour, (0, 0, h * .45), (w * .47, d * .52, h * .45), square=.55, n=10)
        m.hose("knit", toned(colour, .82), [(w * .1, d * .5 * math.cos(a), h * .45 + h * .45 * math.sin(a)) for a in (i * math.pi / 6 for i in range(12))], .003, sides=4, closed=True)
        return
    wrapped(m, "knit", colour, (0, 0, h * .42), (w * .47, d * .5, h * .42), square=.15, n=9, turn=(0, 0, pick.uniform(0, 3)))
    m.hose("knit", toned(colour, .8), [(w * .28 * math.cos(a), d * .3 * math.sin(a), h * .76 + .004 * math.sin(a * 2)) for a in (i * math.pi / 5 for i in range(10))], .006, sides=5, closed=True)
    if k % 2:
        for i in (-1, 1):
            m.box("knit", ["#e2574c", "#3fa7d6", "#b7d334"][k % 3], (w * .5, .004, .003), (0, i * d * .2, h * .8), .001)


socks.pitch = .075


def scarf(m, w, d, h, pick, k):
    """A football scarf, the length of the room and then some: striped, and bunched up where it was dropped."""
    a, b = "#8f2a22", "#f1ede2"
    stripes = max(2, round(w / .028))
    for i in range(stripes):
        x0, x1 = -w / 2 + i * w / stripes, -w / 2 + (i + 1) * w / stripes
        high = h * (.4 + .09 * math.sin((k * 1.7 + i) * 1.3))
        rows = []
        for x in (x0, x1 + .0006):
            rows.append([((x, d * .5 * math.cos(t), high + high * math.sin(t) * .98), (x, t * .02)) for t in (j * math.pi / 5 - math.pi / 2 for j in range(11))])
        grid(m, "knit", a if (i + k) % 2 else b, rows)
    if k % 4 == 0:                                                        # tassels at an end
        for j in range(5):
            y = -d * .4 + j * d * .2
            m.hose("knit", b, [(-w / 2, y, h * .3), (-w / 2 - .014, y + .003 * math.sin(j), .004)], .0025, sides=4)


scarf.pitch = 9


def shoes(m, w, d, h, pick, k):
    """One of each pair, which is how they are always found."""
    if w < .19:                                                           # a tin of dubbin, and a rolled pair of laces
        if k % 2:
            cyl(m, "alloy", "#23252b", min(w, d) * .46, 0, .02, sides=14)
            band(m, "alloy", "#e3c15a", min(w, d) * .46, .004, .012, sides=14)
        else:
            m.hose("cloth", ["#f1ede2", "#e2574c", "#b7d334"][k % 3], [(.014 * math.cos(a) * (1 + .1 * math.sin(a * 5)), .012 * math.sin(a), .006 + .004 * math.sin(a * 3)) for a in (i * math.pi / 8 for i in range(32))], .0028, sides=4, closed=True)
        return
    long, colour, sole = min(w, .26), ["#f1ede2", "#23252b", "#c7533f", "#2b426b", "#3f8f8a"][k % 5], ["#f4f2ec", "#b98f63", "#f4f2ec", "#e3c15a", "#23252b"][k % 5]
    kind = k % 3
    m.pebble("matte", sole, (long, d * 1.2, .022), (0, 0, 0), square=.7, cuts=3)
    if kind == 2:                                                         # a slider: a sole and a broad strap
        rows = [[((x, d * .58 * math.cos(t), .02 + .045 * math.sin(t)), (x, t * .03)) for t in (j * math.pi / 6 for j in range(7))] for x in (long * .02, long * .3)]
        grid(m, "plastic", colour, rows)
        return
    high = .05 + .03 * (kind == 1)                                       # a trainer, or a high-top
    top = lambda x: .018 + (high - .018) * (.45 + .55 * max(0, min(1, (.2 - x / long) / .5)))
    rows = []
    for i in range(11):                                                   # the upper, low over the toes and high round the ankle
        x = -long * .47 + i * long * .94 / 10
        half = d * .56 * math.sin(math.pi * (i + .6) / 11.2) ** .45
        rows.append([((x, half * math.cos(t), .016 + (top(x) - .016) * math.sin(t) ** .8), (x, t * .03)) for t in (j * math.pi / 8 for j in range(9))])
    grid(m, "cloth", colour, rows)
    wrapped(m, "plastic", sole, (long * .4, 0, .02), (long * .09, d * .5, .014), square=.3, n=7)       # a rubber toe cap
    m.pebble("matte", INK, (long * .3, d * .56, .004), (-long * .24, 0, top(-long * .24) - .003), square=.2, cuts=2)                       # where a foot goes
    m.hose("cloth", toned(colour, .8), [(-long * .24 + long * .16 * math.cos(a), d * .3 * math.sin(a), top(-long * .24) + .001) for a in (i * math.pi / 7 for i in range(14))], .005, sides=5, closed=True)
    lace = ["#f1ede2", "#e2574c", "#b7d334", "#f1ede2", "#23252b"][(k + 2) % 5]
    for i in range(5):
        x = -long * .04 + i * long * .055
        m.box("cloth", lace, (.004, d * .46, .003), (x, 0, top(x) - .001), .001, turn=(0, 0, .25 * (-1) ** i))
    m.box("plastic", ["#e2574c", "#f1ede2", "#23252b", "#e3c15a", "#f1ede2"][k % 5], (long * .3, .002, .012), (-long * .05, -d * .55, .022), .0006, turn=(0, 0, -.06))     # a flash down the side


shoes.pitch = .29


def cards(m, w, d, h, pick, k):
    """A pack of cards: the deck squared up, a hand fanned out beside it, or a house of them one storey high."""
    back = ("#b5332c", "#2b4a86")[k % 2]
    def face(x, y, turn, lift, n):
        with m.moved((x, y, lift), turn):
            m.box("card", "#f6f3ea", (.035, .05, .0005), (0, 0, 0), 0)
            suit = ("#b5332c", INK)[n % 2]
            for px, py in PIPS[1 + n % 6]:
                m.box("matte", suit, (.005, .005, .0003), (px * .008, py * .013, .0006), 0, turn=(0, 0, math.pi / 4))
            for sx in (-1, 1):
                m.box("matte", suit, (.003, .005, .0003), (sx * .013, sx * .02, .0006), 0)
    if w > .12:                                                           # the house
        tall, lean, n = .062, .34, max(2, int(w / .05))
        for i in range(n):
            x = -w / 2 + (i + .5) * w / n
            for s_ in (-1, 1):
                with m.moved((x + s_ * .012, 0, 0), 0, tip=s_ * (math.pi / 2 - lean)):
                    m.box("card", "#f6f3ea", (tall, .05, .0006), (tall / 2, 0, 0), 0)
                    m.box("card", back, (tall * .9, .044, .0004), (tall / 2, 0, -.0006 if s_ > 0 else .0006), 0)
            if i + 1 < n:
                face(x + w / n / 2, 0, math.pi / 2, tall * math.cos(lean) * .98, k + i)
        return
    if k % 2:                                                             # the deck, its box beside it
        m.box("card", "#f6f3ea", (.035, .05, .016), (-.006, 0, 0), .0006, turn=(0, 0, .2))
        m.box("card", back, (.033, .048, .0005), (-.006, 0, .016), 0, turn=(0, 0, .2))
        m.box("matte", "#f6f3ea", (.02, .034, .0003), (-.006, 0, .0166), 0, turn=(0, 0, .2))
    else:                                                                 # a hand of five, fanned
        for i in range(5):
            a = -.6 + i * .3
            face(.012 * math.sin(a), -.008 + .012 * math.cos(a), -a, .0006 * i, k + i * 3)


cards.pitch = .05


def candles(m, w, d, h, pick, k):
    """Candles nobody is allowed to light up here."""
    which, r = k % 5, min(w, d) * .44
    if which == 0:                                                        # a tea light
        cyl(m, "alloy", STEEL, r * .8, 0, .016, sides=14)
        cyl(m, "satin", "#f4f0e2", r * .74, .003, .015, sides=14)
        cyl(m, "matte", INK, .0008, .015, .021, sides=4)
    elif which == 1:                                                      # a jar candle with a lid
        cyl(m, "glass", BRIGHT[k % len(BRIGHT)], r, 0, .06, sides=14)
        cyl(m, "alloy", BRASS, r * 1.03, .06, .072, sides=14)
    elif which == 2:                                                      # a pillar, burnt down on one side
        m.turned("satin", "#e9dcc0", [(0, 0), (r * .7, 0), (r * .7, .07), (r * .5, .074), (r * .4, .066), (0, .064)], sides=12)
        cyl(m, "matte", INK, .001, .064, .074, sides=4)
    elif which == 3:                                                      # dinner candles, tied together
        for i, y in enumerate((-.012, 0, .012)):
            lie(m, "satin", ["#c7533f", "#f4f0e2", "#3f8f8a"][i], .0095, -w * .45, w * .45, y, .0095, sides=8)
        band(m, "cloth", "#b98f63", .0001, 0, 0)
    else:                                                                 # an oil burner
        m.turned("satin", "#3f8f8a", [(0, 0), (r * .8, 0), (r * .9, .03), (r * .6, .05), (r, .056), (r * .9, .064), (0, .058)], sides=12)


candles.pitch = .056


def snacks(m, w, d, h, pick, k):
    """What was eaten up here, and what it was eaten from."""
    if w > .16:
        if k % 2:                                                         # a tube of crisps, on its side
            r = d * .56
            lie(m, "card", ["#c7533f", "#2f7a4a", "#e3c15a"][k % 3], r, -w * .46, w * .46, 0, r, sides=16)
            m.turned("plastic", "#f4f2ec", [(0, 0), (r * 1.02, 0), (r * 1.02, .006), (0, .006)], (w * .46, 0, r), (0, math.pi / 2, 0), sides=16)
        else:                                                             # a packet of biscuits, open at one end
            r = d * .46
            lie(m, "plastic", ["#2b426b", "#c7533f"][k % 4 // 2], r, -w * .44, w * .2, 0, r, sides=14)
            for i in range(3):
                m.turned("card", "#c99a5b", [(0, 0), (r * .9, 0), (r * .9, .007), (0, .007)], (w * .2 + i * .009, 0, r), (0, math.pi / 2 - i * .12, 0), sides=12)
        return
    which, r = k % 5, min(w, d * 1.4) * .44
    if which == 0:                                                        # a mug, tea gone cold in it
        m.turned("gloss", BRIGHT[(k // 6) % len(BRIGHT)], [(0, 0), (r * .8, 0), (r, .01), (r, .085), (r * .9, .085), (r * .9, .012), (0, .012)], sides=16)
        m.turned("liquid", "#7a5a3c", [(0, .06), (r * .9, .06)], sides=16)
        m.hose("gloss", BRIGHT[(k // 6) % len(BRIGHT)], [(r * .95, 0, .07), (r * 1.5, 0, .062), (r * 1.5, 0, .03), (r * .95, 0, .022)], .005, sides=6)
    elif which == 1:                                                      # a pot of noodles, the fork still in
        m.turned("card", "#f4f2ec", [(0, 0), (r * .7, 0), (r, .1), (r * 1.06, .1), (r * 1.06, .104), (r * .94, .104), (r * .66, .008), (0, .008)], sides=14)
        band(m, "card", "#e2574c", r * .86, .03, .07, sides=14)
        m.box("plastic", "#f4f2ec", (.008, .002, .12), (0, 0, .02), .0005, turn=(.3, .2, 0))
    elif which == 2:                                                      # a carton of juice with a straw
        m.box("card", ["#e8793f", "#b7d334", "#8a7fb5"][k % 3], (.04, .03, .1), (0, 0, 0), .002)
        m.rod("plastic", "#f4f2ec", (.008, .004, .09), (.016, .01, .13), .002, 6)
    elif which == 3:                                                      # an apple core on a plate
        m.turned("gloss", "#f4f2ec", [(0, .004), (r * .7, .004), (r * 1.25, .012), (r * 1.3, .014), (r * .7, 0), (0, 0)], sides=16)
        m.turned("satin", "#e9dcae", [(0, .008), (.012, .01), (.006, .024), (.012, .04), (0, .042)], sides=8)
    else:                                                                 # a yoghurt pot, licked clean, spoon in
        m.turned("plastic", "#f4f2ec", [(0, 0), (r * .6, 0), (r * .8, .065), (r * .86, .065), (r * .86, .067), (r * .76, .067), (r * .56, .004), (0, .004)], sides=12)
        m.box("alloy", STEEL, (.006, .0015, .1), (0, 0, .01), .0005, turn=(.25, -.2, 0))


snacks.pitch = .09


def paints(m, w, d, h, pick, k):
    """Model paints and what goes with them."""
    if w > .16:                                                           # brushes, laid out on kitchen roll
        m.box("cloth", "#f4f2ec", (w * .94, d * 1.2, .003), (0, (d * 1.2 - d) / 2, 0), .001)
        for i in range(4):
            y, long = -d * .3 + i * d * .28, w * (.6 + .08 * i)
            lie(m, "timber", BRIGHT[(k + i * 2) % len(BRIGHT)], .003, -long / 2, long * .28, y, .006, sides=6)
            lie(m, "alloy", STEEL, .0034, long * .28, long * .4, y, .006, sides=6)
            m.hose("hair", "#3a2a20", [(long * .4, y, .006), (long * .5, y, .005)], [.003, .0006], sides=5)
        return
    which, r = k % 4, min(w, d) * .4
    colour = BRIGHT[(k * 3) % len(BRIGHT)]
    if which == 0:                                                        # a little tin of enamel
        cyl(m, "alloy", STEEL, r * .7, 0, .024, sides=12)
        cyl(m, "gloss", colour, r * .74, .024, .028, sides=12)
    elif which == 1:                                                      # a pot of acrylic, lid off
        cyl(m, "plastic", "#f4f2ec", r * .8, 0, .034, sides=12)
        m.turned("gloss", colour, [(0, .03), (r * .72, .03)], sides=12)
        cyl(m, "plastic", "#f4f2ec", r * .84, 0, .006, r * 1.4, r, sides=12)
    elif which == 2:                                                      # a tube, squeezed from the middle
        m.hose("alloy", "#e9e6dc", [(-w * .4, 0, .003), (-w * .1, 0, .008), (w * .25, 0, .009), (w * .34, 0, .006)], [.008, .007, .011, .006], sides=8, flat=.6)
        m.turned("plastic", colour, [(0, 0), (.006, 0), (.006, .012), (0, .012)], (w * .34, 0, .006), (0, math.pi / 2, 0), sides=8)
    else:                                                                 # a jar of water gone grey, a brush in it
        cyl(m, "glass", "#aab4b8", r, 0, .07, sides=14)
        m.rod("timber", colour, (0, 0, .01), (.012, .01, .13), .003, 6)


paints.pitch = .048


def game_bits(m, w, d, h, pick, k):
    """From three or four board games at once."""
    which = k % 5
    if which == 0:                                                        # dice
        for i, (x, y, size) in enumerate(((-.012, -.006, .016), (.012, .008, .02))):
            colour = ["#f1ede2", "#c7533f", "#3f8f8a", "#2b426b"][(k // 5 + i) % 4]
            with m.moved((x * min(1, w / .05), y, 0), pick.uniform(0, 1.5)):
                m.box("plastic", colour, (size, size, size), (0, 0, 0), .003, steps=2)
                spots(m, INK if colour == "#f1ede2" else "#f6f3ea", [(px * size * .26, py * size * .26) for px, py in PIPS[1 + (k + i * 2) % 6]], .0018, size + .0003)
    elif which == 1:                                                      # counters in a stack
        for c in range(4 + k % 6):
            cyl(m, "plastic", BRIGHT[(k + c // 2) % len(BRIGHT)], .014, c * .004, c * .004 + .0036, pick.uniform(-.001, .001), pick.uniform(-.001, .001), sides=12, soft=.0006)
    elif which == 2:                                                      # wooden people
        for i, x in enumerate((-.012, .012)):
            colour = BRIGHT[(k + i * 4) % len(BRIGHT)]
            m.turned("satin", colour, [(0, 0), (.008, 0), (.006, .012), (.0045, .02), (.0065, .026), (.004, .033), (0, .034)], (x * min(1, w / .05), (i - .5) * .012, 0), sides=10)
    elif which == 3:                                                      # a sand timer
        for z in (0, .05):
            cyl(m, "timber", "#b98f63", .014, z, z + .004, sides=12)
        m.turned("glass", "#dfe9ea", [(.011, .004), (.002, .027), (.011, .05)], sides=12)
        m.turned("matte", "#e3c15a", [(0, .004), (.0105, .004), (.006, .014), (0, .016)], sides=10)
    else:                                                                 # play money and a little house
        m.box("card", ["#b7d334", "#d98aa6", "#e3c15a"][k % 3], (min(w, .06), d * .6, .003), (0, 0, 0), .0005, turn=(0, 0, .3))
        m.box("plastic", "#2f7a4a", (.012, .012, .008), (0, 0, .003), .001)
        m.box("plastic", "#2f7a4a", (.0086, .012, .0086), (0, 0, .0075), 0, turn=(0, math.pi / 4, 0))


game_bits.pitch = .05


def stationery(m, w, d, h, pick, k):
    """School, left where the bag was emptied."""
    if w > .16:
        if k % 3 == 0:                                                    # a calculator
            m.box("plastic", "#30333a", (min(w, .16), d * 1.3, .012), (0, (d * 1.3 - d) / 2, 0), .003, steps=2)
            m.box("lit", "#b9c9a8", (min(w, .16) * .26, d * .9, .0006), (-min(w, .16) * .32, (d * 1.3 - d) / 2, .012), 0)
            for i in range(5):
                for j in range(4):
                    m.box("plastic", "#e8793f" if i == 4 and j == 0 else "#dcd7cb", (.012, .011, .003), (-min(w, .16) * .1 + i * .017, -d * .34 + j * .017 + (d * 1.3 - d) / 2, .012), .001)
        elif k % 3 == 1:                                                  # a pencil tin, shut
            m.box("alloy", BRIGHT[k % len(BRIGHT)], (min(w, .2), d * .9, .022), (0, 0, 0), .004, steps=2)
            m.box("alloy", toned(BRIGHT[k % len(BRIGHT)], 1.15), (min(w, .2) * 1.006, d * .906, .008), (0, 0, .016), .003, steps=2)
        else:                                                             # a ruler on its edge between two rubbers
            m.box("plastic", "#bfe6f0", (w * .96, .003, .03), (0, 0, 0), .0005)
            for i in range(int(w / .01)):
                m.box("matte", INK, (.0008, .0034, .012 if i % 5 == 0 else .007), (-w * .46 + i * .01, 0, .03 - (.012 if i % 5 == 0 else .007)), 0)
            for x in (-w * .3, w * .3):
                m.box("matte", "#f4f2ec", (.03, d * .7, .012), (x, 0, 0), .003)
        return
    which = k % 4
    if which == 0:                                                        # a stapler? no: a hole punch
        m.box("alloy", "#2b426b", (w * .9, d * .8, .012), (0, 0, 0), .003)
        m.box("alloy", "#2b426b", (w * .86, d * .5, .012), (0, 0, .014), .004, turn=(0, .14, 0))
    elif which == 1:                                                      # highlighters, upright in an elastic band
        for i, (x, y) in enumerate(((-.009, -.006), (.009, -.006), (0, .01))):
            m.box("plastic", ["#e9f04a", "#ff8fc0", "#7fe3c0"][i], (.016, .012, .075), (x, y, 0), .003)
            m.box("plastic", "#23252b", (.014, .01, .02), (x, y, .075), .003)
    elif which == 2:                                                      # a protractor, flat, and a pair of compasses
        m.box("plastic", "#cfe8ef", (w * .96, d * .9, .002), (0, 0, 0), .0004)
        m.rod("alloy", STEEL, (-w * .3, -.01, .004), (w * .3, .004, .004), .0022, 6)
        m.rod("alloy", STEEL, (-w * .3, -.01, .004), (w * .28, .016, .004), .0022, 6)
    else:                                                                 # a bottle of ink
        m.box("glass", "#1d2a55", (.04, .04, .04), (0, 0, 0), .005, steps=2)
        cyl(m, "plastic", INK, .014, .04, .052, sides=10)


stationery.pitch = .05


def bottles(m, w, d, h, pick, k):
    """Bottles, some of them still with something in."""
    if w > .19:                                                           # a sports bottle, on its side
        r = d * .6
        m.turned("plastic", BRIGHT[k % len(BRIGHT)], [(0, 0), (r, .01), (r, w * .6), (r * .7, w * .7), (r * .5, w * .74), (r * .5, w * .8), (r * .3, w * .86), (0, w * .86)], (-w * .44, 0, r), (0, math.pi / 2, 0), sides=14)
        return
    which, r = k % 4, min(w, d * 1.3) * .45
    if which == 0:                                                        # water, half drunk
        m.turned("glass", "#d7eef4", [(0, 0), (r, .006), (r, .13), (r * .4, .17), (r * .4, .19), (0, .19)], sides=12)
        band(m, "plastic", "#3fa7d6", r, .07, .11, sides=12)
        cyl(m, "plastic", "#2b6fa3", r * .46, .19, .205, sides=10)
    elif which == 1:                                                      # something fizzy and orange
        m.turned("glass", "#f0a23c", [(0, 0), (r * .9, .004), (r, .02), (r, .1), (r * .36, .15), (r * .36, .165), (0, .165)], sides=12)
        cyl(m, "plastic", "#f4f2ec", r * .42, .165, .178, sides=10)
    elif which == 2:                                                      # a flask
        cyl(m, "alloy", ["#3d5a3a", "#8a7fb5", "#23252b"][k // 4 % 3], r * .9, 0, .17, sides=14)
        cyl(m, "alloy", STEEL, r * .7, .17, .2, sides=12)
    else:                                                                 # a protein shaker, lid beside it
        m.turned("plastic", "#cfd6d8", [(0, 0), (r * .8, 0), (r, .14), (r * .92, .14), (r * .74, .006), (0, .006)], sides=14)
        cyl(m, "plastic", "#23252b", r * 1.04, 0, .02, r * 1.6 * min(1, w / .09), r * .6, sides=14)


bottles.pitch = .075


def crystals(m, w, d, h, pick, k):
    """A collection: stones from beaches, and crystals from the gift shop of every museum."""
    which = k % 3
    if which == 0:                                                        # a cluster of points
        colour = ["#b9a4e0", "#f4c7d8", "#bfe6f0", "#e9d9a6"][k // 3 % 4]
        for i in range(5):
            a, lean, r, tall = i * 1.4 + k, pick.uniform(.1, .5), pick.uniform(.005, .009), pick.uniform(.02, .045)
            with m.moved((.008 * math.cos(a), .008 * math.sin(a), 0), a, tip=lean):
                m.turned("glass", colour, [(0, 0), (r, 0), (r, tall), (0, tall + r * 1.4)], sides=6)
        m.pebble("matte", "#6f675c", (min(w, .04), d * .6, .01), (0, 0, 0), square=.3, cuts=2)
    elif which == 1:                                                      # pebbles, one painted
        for i in range(3):
            a = i * 2.1 + k
            m.pebble("satin", ["#8d8a84", "#c9c4b8", "#5f6b7a", "#b98f63"][(k + i) % 4], (pick.uniform(.02, .03), pick.uniform(.016, .024), pick.uniform(.01, .016)), (.014 * math.cos(a) * min(1, w / .05), .012 * math.sin(a), 0), square=.2, cuts=3, turn=(0, 0, a))
    else:                                                                 # a geode, cut in half
        m.pebble("matte", "#7b7268", (min(w, .05), d * .8, h * .8), (0, 0, 0), square=.25, cuts=3)
        m.turned("glass", ["#7d5bb5", "#3f8f8a", "#c7533f"][k // 3 % 3], [(0, h * .76), (min(w, .05) * .3, h * .8)], sides=10)


crystals.pitch = .05


def plants(m, w, d, h, pick, k):
    """Succulents, which are the only plants that survive up here."""
    r = min(w, d * 1.3) * .44
    pot = ["#c98a62", "#f4f2ec", "#3f8f8a", "#e3c15a", "#5f6b7a"][k % 5]
    m.turned("matte", pot, [(0, 0), (r * .72, 0), (r, .05), (r * .9, .05), (r * .9, .044), (0, .044)], sides=14)
    m.turned("matte", "#3a2f25", [(0, .045), (r * .9, .045)], sides=12)
    which = k % 4
    if which == 0:                                                        # a ball cactus
        wrapped(m, "satin", "#5d8a4e", (0, 0, .045 + r * .7), (r * .7, r * .7, r * .7), n=8)
        ball(m, "satin", "#d98aa6", .005, 0, 0, .045 + r * 1.36, cuts=2)
    elif which == 1:                                                      # a rosette
        for ring_i, (n, out, tip) in enumerate(((7, r * .85, .5), (5, r * .55, .9), (3, r * .25, 1.3))):
            for i in range(n):
                a = i * 2 * math.pi / n + ring_i
                m.hose("satin", toned("#7fae8a", 1 - ring_i * .06), [(0, 0, .046), (out * .6 * math.cos(a), out * .6 * math.sin(a), .05 + .006 * tip), (out * math.cos(a), out * math.sin(a), .054 + .012 * tip)], [.003, .007, .001], sides=5, flat=.5)
    elif which == 2:                                                      # fingers
        for i in range(5):
            a = i * 1.26 + k
            m.hose("satin", "#6f9a5a", [(.008 * math.cos(a), .008 * math.sin(a), .045), (.014 * math.cos(a), .014 * math.sin(a), .07 + .008 * (i % 2)), (.017 * math.cos(a), .017 * math.sin(a), .09 + .012 * (i % 3))], [.006, .0055, .003], sides=6)
    else:                                                                 # a column, with one arm
        cyl(m, "satin", "#4f7d4a", r * .36, .045, .12, sides=8)
        m.hose("satin", "#4f7d4a", [(r * .3, 0, .075), (r * .7, 0, .078), (r * .74, 0, .1)], r * .2, sides=6)


plants.pitch = .08


def sport(m, w, d, h, pick, k):
    """Kit, out of the bag and not back in it."""
    if w > .19:
        if k % 3 == 0:                                                    # a shin pad
            rows = [[((x, d * .55 * math.cos(t), .004 + .04 * math.sin(t)), (x, t * .03)) for t in (j * math.pi / 6 for j in range(7))] for x in (-w * .42, -w * .1, w * .2, w * .42)]
            grid(m, "plastic", ["#f1ede2", "#23252b"][k % 2], rows)
            m.box("cloth", "#23252b", (.03, d * 1.1, .003), (0, 0, .044), .001)
        elif k % 3 == 1:                                                  # a table tennis bat
            m.turned("timber", "#c7533f", [(0, 0), (d * .95, 0), (d * .95, .012), (0, .012)], (-w * .12, 0, 0), sides=18)
            m.box("timber", "#d9b98a", (w * .34, .028, .022), (w * .3, 0, -.005 + .005), .006, steps=2)
        else:                                                             # hand weights
            lie(m, "alloy", STEEL, .012, -w * .3, w * .3, 0, d * .5, sides=8)
            for s in (-1, 1):
                m.turned("matte", "#3f8f8a", [(0, 0), (d * .5, 0), (d * .5, .05), (0, .05)], (s * w * .4 - .025, 0, d * .5), (0, math.pi / 2, 0), sides=6)
        return
    which = k % 4
    if which == 0:                                                        # a shuttlecock
        m.turned("matte", "#f4f2ec", [(0, 0), (.012, .004), (.013, .014), (.012, .018)], sides=10)
        m.turned("plastic", "#f4f2ec", [(.012, .018), (.03, .078)], sides=12)
    elif which == 1:                                                      # a puck
        cyl(m, "matte", "#1d1f23", min(w, d * 1.3) * .46, 0, .025, sides=16, soft=.002)
    elif which == 2:                                                      # a whistle on a lanyard
        cyl(m, "alloy", "#e2574c", .012, 0, .018, sides=10)
        m.box("alloy", "#e2574c", (.03, .012, .012), (.014, 0, .003), .002)
        m.hose("cloth", "#2b426b", [(-.012, 0, .006), (-.02, .016, .003), (0, .02, .003), (.012, .016, .003)], .0022, sides=4)
    else:                                                                 # a roll of grip tape for a racket
        m.turned("matte", ["#e9f04a", "#ff8fc0", "#f4f2ec"][k // 4 % 3], [(.007, 0), (.016, 0), (.016, .026), (.007, .026), (.007, 0)], sides=12)


sport.pitch = .05


def music(m, w, d, h, pick, k):
    """From the band that practised twice."""
    if w > .19:
        if k % 2:                                                         # drumsticks, crossed
            for s in (-1, 1):
                m.hose("timber", "#e3cf9f", [(-w * .46, s * d * .3, .007), (w * .3, -s * d * .2, .007 + .006 * (s > 0)), (w * .44, -s * d * .28, .007 + .006 * (s > 0))], [.007, .006, .004], sides=7)
                ball(m, "timber", "#e3cf9f", .006, w * .45, -s * d * .28, .002 + .006 * (s > 0), cuts=2)
        else:                                                             # a recorder
            lie(m, "plastic", "#efe6d2", .012, -w * .44, w * .4, 0, .012, sides=10)
            lie(m, "plastic", "#6b4a2f", .013, w * .28, w * .44, 0, .013, sides=10)
            for i in range(6):
                m.turned("matte", INK, [(0, 0), (.003, 0)], (-w * .32 + i * w * .09, 0, .0242), sides=6)
        return
    which = k % 4
    if which == 0:                                                        # a metronome
        m.turned("timber", "#6b4a2f", [(0, 0), (.02, 0), (.008, .07), (0, .07)], sides=4)
        m.box("alloy", STEEL, (.002, .001, .05), (0, -.012, .012), 0, turn=(-.14, .25, 0))
    elif which == 1:                                                      # plectrums in a tin lid
        cyl(m, "alloy", STEEL, .02, 0, .006, sides=14)
        for i in range(4):
            a = i * 1.7 + k
            m.turned("plastic", BRIGHT[(k + i) % len(BRIGHT)], [(0, 0), (.007, 0)], (.009 * math.cos(a), .009 * math.sin(a), .0062 + i * .0007), sides=3)
    elif which == 2:                                                      # a harmonica
        m.box("alloy", STEEL, (min(w, .05) * .96, .026, .02), (0, 0, 0), .003)
        m.box("timber", "#8f2a22", (min(w, .05), .02, .008), (0, -.005, .006), .001)
    else:                                                                 # an egg shaker and a capo
        m.pebble("matte", BRIGHT[(k * 3) % len(BRIGHT)], (.036, .028, .028), (-.006, 0, 0), square=0, cuts=3)
        m.hose("alloy", "#30333a", [(.016, -.012, .004), (.022, 0, .014), (.016, .012, .004)], .0035, sides=5)


music.pitch = .05


def tins(m, w, d, h, pick, k):
    """Tins and boxes that things are kept in, or were."""
    which = k % 4
    colour = BRIGHT[(k * 7) % len(BRIGHT)]
    if which == 0:                                                        # a round sweet tin
        r = min(w, d * 1.4) * .47
        cyl(m, "alloy", colour, r, 0, .03, sides=16)
        cyl(m, "alloy", toned(colour, 1.2), r * 1.02, .03, .04, sides=16)
        m.turned("alloy", BRASS, [(0, .0403), (r * .5, .0403)], sides=10)
    elif which == 1:                                                      # a money box with a slot
        m.box("alloy", colour, (min(w, .07) * .9, d * .9, .06), (0, 0, 0), .004, steps=2)
        m.box("matte", INK, (.026, .003, .0006), (0, 0, .06), 0)
        cyl(m, "alloy", STEEL, .004, .02, .024, 0, -d * .46, sides=8)
    elif which == 2:                                                      # a ring box, open and empty
        m.box("cloth", "#2b426b", (.04, .04, .022), (0, 0, 0), .004, steps=2)
        m.box("cloth", "#2b426b", (.04, .006, .04), (0, .02, .02), .003, turn=(-.3, 0, 0))
        m.box("felt", "#f4f2ec", (.03, .03, .001), (0, 0, .022), 0)
    else:                                                                 # mints
        m.box("alloy", "#f4f2ec", (min(w, .06) * .95, .036, .014), (0, 0, 0), .004, steps=2, turn=(0, 0, .3))
        m.box("alloy", colour, (min(w, .06) * .6, .022, .0006), (0, 0, .014), 0, turn=(0, 0, .3))


tins.pitch = .06


def wool(m, w, d, h, pick, k):
    """Somebody is learning to crochet."""
    if w > .19:                                                           # the thing itself, half made, on its hook
        rows = [[((x, y, .004 + .003 * math.sin(x * 400 + y * 300)), (x, y)) for y in (-d * .5, 0, d * .6)] for x in (-w * .44, -w * .2, 0, w * .2, w * .4)]
        grid(m, "knit", BRIGHT[k % len(BRIGHT)], rows, flip=True)
        m.rod("alloy", "#d98aa6", (w * .1, -d * .3, .009), (w * .46, d * .3, .009), .0025, 6)
        return
    which = k % 3
    colour = BRIGHT[(k * 3 + 1) % len(BRIGHT)]
    if which == 0:                                                        # a ball of wool, an end trailing
        r = min(w, d * 1.3, .07) * .47
        wrapped(m, "knit", colour, (0, 0, r), (r, r, r), n=9, turn=(.6, .3, k))
        m.hose("knit", colour, [(r * .8, 0, .003), (r * 1.2, r * .5, .002), (r * .9, r * 1.1, .002)], .0018, sides=4)
    elif which == 1:                                                      # cotton reels
        for i, (x, y) in enumerate(((-.012, -.004), (.013, .006))):
            c = BRIGHT[(k + i * 5) % len(BRIGHT)]
            m.turned("timber", "#e3cf9f", [(0, 0), (.011, 0), (.011, .003), (.005, .004), (.005, .03), (.011, .031), (.011, .034), (0, .034)], (x * min(1, w / .05), y, 0), sides=10)
            m.turned("knit", c, [(.0094, .0045), (.0094, .0295)], (x * min(1, w / .05), y, 0), sides=10)
    else:                                                                 # a pin cushion
        wrapped(m, "felt", "#c7533f", (0, 0, .014), (min(w, .05) * .46, .022, .014), n=8)
        for i in range(6):
            a = i * 1.1
            m.rod("alloy", STEEL, (.01 * math.cos(a), .01 * math.sin(a), .022), (.014 * math.cos(a), .014 * math.sin(a), .04), .0006, 4)
            ball(m, "gloss", BRIGHT[i], .002, .014 * math.cos(a), .014 * math.sin(a), .039, cuts=1)


wool.pitch = .06


def camping(m, w, d, h, pick, k):
    """From the last school trip."""
    if w > .16:                                                           # a torch
        r = d * .34
        lie(m, "alloy", ["#30333a", "#c7533f", "#3d5a3a"][k % 3], r, -w * .44, w * .2, 0, r * 1.5, sides=12)
        m.turned("alloy", "#30333a", [(r, 0), (r * 1.5, w * .1), (r * 1.5, w * .22), (0, w * .22)], (w * .2, 0, r * 1.5), (0, math.pi / 2, 0), sides=14)
        m.turned("lit", "#fff3c4", [(0, 0), (r * 1.3, 0)], (w * .42 + .0006, 0, r * 1.5), (0, math.pi / 2, 0), sides=12)
        return
    which = k % 4
    if which == 0:                                                        # a compass
        cyl(m, "alloy", BRASS, .022, 0, .01, sides=16)
        m.turned("gloss", "#f4f2ec", [(0, .0102), (.019, .0102)], sides=14)
        m.box("matte", "#c7533f", (.026, .003, .0006), (0, 0, .0106), 0, turn=(0, 0, k))
    elif which == 1:                                                      # a karabiner
        m.hose("alloy", BRIGHT[(k * 3) % len(BRIGHT)], [(.02 * math.cos(a) * (1.2 if math.cos(a) > 0 else .9), .012 * math.sin(a), .004) for a in (i * math.pi / 8 for i in range(16))], .003, sides=5, closed=True)
    elif which == 2:                                                      # a tin mug
        r = min(w, d * 1.3) * .44
        m.turned("alloy", "#f4f2ec", [(0, 0), (r, 0), (r, .07), (r * .94, .07), (r * .94, .004), (0, .004)], sides=14)
        band(m, "alloy", "#2b426b", r, .066, .07, sides=14)
    else:                                                                 # a folded map
        m.box("card", "#cfe0c0", (min(w, .1) * .9, d * .9, .008), (0, 0, 0), .001, turn=(0, 0, .2))
        m.box("card", "#e8793f", (min(w, .1) * .9, d * .3, .0004), (0, -d * .26, .008), 0, turn=(0, 0, .2))


camping.pitch = .055


def skate(m, w, d, h, pick, k):
    """Spares for the boards."""
    if w > .16:                                                           # a truck, off its deck
        lie(m, "alloy", STEEL, .008, -w * .3, w * .3, 0, .027, sides=8)
        m.box("alloy", "#b9bdc4", (w * .3, d * .8, .016), (0, 0, .03), .004, steps=2)
        for s in (-1, 1):
            m.turned("plastic", ["#f4f2ec", "#e2574c", "#b7d334"][k % 3], [(0, 0), (.02, .004), (.027, .012), (.027, .024), (.02, .032), (0, .034)], (s * w * .38 - .017, 0, .027), (0, math.pi / 2, 0), sides=14)
        return
    which = k % 4
    if which == 0:                                                        # a wheel
        m.turned("plastic", BRIGHT[(k * 3) % len(BRIGHT)], [(.008, 0), (.02, .003), (.026, .01), (.026, .022), (.02, .03), (.008, .032), (.008, 0)], sides=14)
    elif which == 1:                                                      # bearings
        for i, (x, y) in enumerate(((-.012, 0), (.012, .004))):
            m.turned("alloy", STEEL, [(.004, 0), (.011, 0), (.011, .007), (.004, .007), (.004, 0)], (x * min(1, w / .05), y, i * .0), sides=12)
    elif which == 2:                                                      # a block of wax, used
        m.pebble("satin", "#e9dcae", (min(w, .05) * .9, d * .7, .02), (0, 0, 0), square=.7, cuts=2)
    else:                                                                 # a skate tool
        m.box("alloy", "#23252b", (min(w, .06) * .9, .016, .012), (0, 0, 0), .003)
        m.box("alloy", "#23252b", (.016, d * .8, .012), (0, 0, 0), .003)


skate.pitch = .055


def figures(m, w, d, h, pick, k):
    """Trophies for turning up, and medals for coming fourth."""
    which = k % 3
    if which == 0:                                                        # a cup on a plinth
        m.box("timber", "#3a2a20", (.036, .036, .016), (0, 0, 0), .002)
        m.turned("alloy", BRASS, [(0, .016), (.012, .016), (.004, .024), (.004, .034), (.016, .05), (.018, .068), (.015, .068), (.013, .05), (0, .04)], sides=12)
        for s in (-1, 1):
            m.hose("alloy", BRASS, [(s * .016, 0, .064), (s * .026, 0, .058), (s * .016, 0, .046)], .0018, sides=4)
    elif which == 1:                                                      # a medal, its ribbon folded under it
        m.box("cloth", ["#2b426b", "#c7533f", "#3d5a3a"][k // 3 % 3], (min(w, .05) * .9, .026, .003), (0, .006, 0), .0005, turn=(0, 0, .2))
        cyl(m, "alloy", ["#d6b25a", "#c9cdd3", "#b87a4b"][k // 3 % 3], .02, .003, .007, 0, -.008, sides=16)
    else:                                                                 # a little statue of somebody kicking a ball
        m.box("timber", "#3a2a20", (.03, .03, .012), (0, 0, 0), .002)
        m.hose("alloy", BRASS, [(0, 0, .012), (.002, 0, .04), (0, 0, .06)], [.006, .007, .005], sides=6)
        ball(m, "alloy", BRASS, .006, 0, 0, .062, cuts=2)
        m.hose("alloy", BRASS, [(.002, 0, .03), (.016, 0, .02)], .003, sides=5)
        ball(m, "alloy", BRASS, .005, .02, 0, .012, cuts=2)


figures.pitch = .055


def magazines(m, w, d, h, pick, k):
    """Comics and magazines, rolled or in a slither."""
    if w < .15:                                                           # one rolled up, held by a hair bobble
        r = min(w, d) * .4
        cyl(m, "card", BRIGHT[(k * 3) % len(BRIGHT)], r, 0, .16, sides=12)
        m.turned("pages", PAPER, [(0, .1601), (r * .9, .1601)], sides=10)
        band(m, "matte", INK, r, .07, .076, sides=12)
        return
    n = max(3, round(h / .007))
    for i in range(n):
        colour = BRIGHT[(k * 5 + i * 3) % len(BRIGHT)]
        slide = (i - n / 2) * .01
        m.box("card", colour, (min(w, .26) * .96, .15, .0045), (slide * .6, (.15 - d) / 2 + abs(slide) * .4, i * .005), .0008, turn=(0, 0, slide * 1.4))
        if i == n - 1:
            m.printed(f"mag{k % 5}", (.146, min(w, .26) * .94), (slide * .6, (.15 - d) / 2 + abs(slide) * .4, i * .005 + .0049), (0, 0, slide * 1.4 + math.pi / 2))


magazines.pitch = .27


def hats(m, w, d, h, pick, k):
    """Hats and what else comes off at the door."""
    colour = BRIGHT[(k * 3 + 2) % len(BRIGHT)]
    if w > .16:
        if k % 2:                                                         # a cap
            wrapped(m, "cloth", colour, (-w * .1, 0, 0), (.085, d * .9, .075), square=.2, n=10)
            m.pebble("cloth", toned(colour, .85), (.1, d * 1.5, .008), (w * .22, 0, .004), square=.3, cuts=3)
            ball(m, "cloth", toned(colour, .85), .006, -w * .1, 0, .073, cuts=2)
        else:                                                             # gloves, one on the other
            for i in range(2):
                with m.moved((i * .02 - .01, i * .008, i * .012), .2 * i):
                    wrapped(m, "knit", colour, (-w * .1, 0, .01), (w * .26, d * .6, .012), square=.6, n=8)
                    for f in range(4):
                        lie(m, "knit", colour, .008, w * .1, w * (.34 - .03 * abs(f - 1.5)), -d * .4 + f * d * .27, .009, sides=6)
        return
    if k % 2:                                                             # a beanie
        r = min(w, .08) * .5
        wrapped(m, "knit", colour, (0, 0, .012), (r, r, .062), square=.25, n=10)
        m.turned("knit", toned(colour, .78), [(r * 1.02, 0), (r * 1.08, .006), (r * 1.08, .026), (r * 1.0, .03)], sides=16)
        ball(m, "knit", "#f4f2ec", .014, 0, 0, .068, cuts=3)
    else:                                                                 # sunglasses, folded
        for s in (-1, 1):
            m.turned("gloss", "#1d1f23", [(0, 0), (.02, 0), (.02, .003), (0, .003)], (s * .023, 0, .02), (math.pi / 2, 0, 0), sides=12)
        m.box("plastic", colour, (.09 * min(1, w / .09), .004, .006), (0, -.002, .034), .001)


hats.pitch = .09


def lights(m, w, d, h, pick, k):
    """Fairy lights, the bulbs as big as plums, in a heap of their own flex."""
    n = max(1, round(w / .05))
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        colour = ["#ffd98a", "#ff9aa8", "#9fd8ff", "#c9f29a", "#e3b8ff"][(k + i) % 5]
        ball(m, "lit", colour, .017, x, (-1) ** (k + i) * d * .16, 0, cuts=3)
        cyl(m, "plastic", "#2f5a3f", .008, .03, .042, x, (-1) ** (k + i) * d * .16, sides=8)
    m.hose("matte", "#2f5a3f", [(-w / 2 + j * w / 12, d * .3 * math.sin(j * 1.9 + k), .046 + .004 * math.sin(j * 2.3)) for j in range(13)], .0022, sides=4)


lights.pitch = 9


def puzzle(m, w, d, h, pick, k):
    """A jigsaw, the edges done and the sky abandoned."""
    if w > .16:                                                           # the lid of its box, on its edge
        m.box("card", "#3fa7d6", (w * .96, .004, h * 1.6), (0, d * .3, 0), .0006)
        m.box("card", "#e3c15a", (w * .5, .0006, h * .7), (-w * .1, d * .3 - .0024, h * .2), 0)
        m.box("card", "#2f7a4a", (w * .96, .0006, h * .4), (0, d * .3 - .0022, 0), 0)
        for i in range(5):
            m.box("card", ["#9fd0ea", "#bfe0f2", "#8fc2e0"][i % 3], (.02, .02, .002), (-w * .36 + i * w * .18, -d * .16 + (i % 2) * .012, i % 2 * .002), .0006, turn=(0, 0, i * .7))
        return
    for i in range(4 + k % 3):
        a = i * 1.9 + k
        m.box("card", ["#9fd0ea", "#bfe0f2", "#8fc2e0", "#2f7a4a", "#e3c15a"][(k + i) % 5], (.019, .019, .002), (.012 * math.cos(a) * min(1, w / .05), .012 * math.sin(a), i * .0021), .0006, turn=(0, 0, a))
        ball(m, "card", ["#9fd0ea", "#bfe0f2", "#8fc2e0", "#2f7a4a", "#e3c15a"][(k + i) % 5], .0035, .012 * math.cos(a) * min(1, w / .05) + .011 * math.cos(a * 3), .012 * math.sin(a) + .011 * math.sin(a * 3), i * .0021, cuts=1)


puzzle.pitch = .05


def laundry(m, w, d, h, pick, k):
    """Jeans, a belt still through the loops, stepped out of and left."""
    if w > .12:
        rows = []
        for i in range(5):
            x = -w / 2 + i * w / 4
            high = h * (.5 + .1 * math.sin(k * 2.1 + i * 1.7))
            rows.append([((x, d * .56 * math.cos(t), high * .5 + high * .5 * math.sin(t) + .002), (x, t * .03)) for t in (j * math.pi / 5 - math.pi / 2 for j in range(11))])
        grid(m, "denim", "#ffffff", rows)
        if k % 3 == 0:
            m.hose("matte", "#3a2a20", [(-w * .3, -d * .5, h * .5), (-w * .3, 0, h * 1.02), (-w * .3, d * .5, h * .5)], .004, sides=4, flat=.3)
        return
    wrapped(m, "denim", "#ffffff", (0, 0, h * .4), (w * .5, d * .52, h * .4), square=.4, n=8)
    if k % 2:                                                             # the buckle
        m.box("alloy", BRASS, (.02, .026, .003), (0, 0, h * .8), .001, turn=(0, 0, .3))


laundry.pitch = 9


def fruit(m, w, d, h, pick, k):
    """The fruit bowl's worth that was brought up and not eaten."""
    which, r = k % 5, min(w, .075) * .46
    if w > .16:                                                           # a banana
        m.hose("satin", "#e6c84a", [(-w * .4, d * .2, .016), (-w * .2, -d * .1, .018), (w * .1, -d * .2, .018), (w * .36, 0, .017), (w * .42, d * .1, .016)], [.006, .016, .018, .014, .005], sides=6)
        ball(m, "matte", "#3a2f25", .005, w * .42, d * .1, .011, cuts=1)
    elif which == 0:                                                      # an apple
        wrapped(m, "gloss", ["#b5332c", "#8fb04a", "#d9a03c"][k // 5 % 3], (0, 0, r * .9), (r, r, r * .9), n=9)
        m.rod("timber", "#5a4630", (0, 0, r * 1.7), (.003, .002, r * 2.1), .0015, 4)
    elif which == 1:                                                      # a satsuma, and one peeled
        wrapped(m, "satin", "#f0902c", (-r * .5, 0, r * .6), (r * .7, r * .7, r * .6), n=8)
        m.hose("satin", "#f0902c", [(r * .5 + .012 * math.cos(a), .012 * math.sin(a), .003 + .002 * math.sin(a * 3)) for a in (i * math.pi / 5 for i in range(8))], .007, sides=4, flat=.3)
    elif which == 2:                                                      # a pear
        m.turned("satin", "#b9c24f", [(0, 0), (r * .8, .008), (r, r * .9), (r * .6, r * 1.8), (r * .36, r * 2.4), (0, r * 2.6)], sides=10)
    elif which == 3:                                                      # grapes, mostly stalk now
        for i in range(6):
            a = i * 2.4
            ball(m, "gloss", "#6a3f7a", .008, .012 * math.cos(a) * (i % 3) * .6, .012 * math.sin(a) * (i % 3) * .6, (i // 3) * .008, cuts=2)
        m.hose("timber", "#7a6a3a", [(0, 0, .02), (.01, .006, .028), (.022, .004, .02)], .0012, sides=4)
    else:                                                                 # a lemon
        wrapped(m, "satin", "#ead94c", (0, 0, r * .7), (r * 1.1, r * .76, r * .7), n=8)


fruit.pitch = .075


def cups(m, w, d, h, pick, k):
    """Cups, none of them from the same set."""
    which, r = k % 5, min(w, d * 1.4) * .45
    if which == 0:                                                        # a takeaway cup with its lid
        m.turned("card", "#f4f2ec", [(0, 0), (r * .72, 0), (r, .11)], sides=14)
        band(m, "card", "#b98f63", r * .9, .04, .08, sides=14)
        m.turned("plastic", "#23252b", [(r * 1.03, .11), (r * 1.03, .116), (r * .8, .124), (0, .124)], sides=14)
    elif which == 1:                                                      # a tumbler
        m.turned("glass", "#dfeef2", [(0, 0), (r * .8, 0), (r * .9, .1), (r * .84, .1), (r * .74, .008), (0, .008)], sides=14)
    elif which == 2:                                                      # an egg cup, with the shell in
        m.turned("gloss", "#3fa7d6", [(0, 0), (r * .6, 0), (r * .3, .014), (r * .3, .02), (r * .62, .04), (r * .56, .04), (0, .026)], sides=12)
        m.turned("matte", "#f1e3cf", [(0, .026), (r * .5, .034), (r * .46, .05), (r * .3, .048)], sides=10)
    elif which == 3:                                                      # paper cups, in a stack
        for i in range(3):
            m.turned("card", ["#e2574c", "#f4f2ec", "#3f8f8a"][i], [(r * .66, i * .012), (r * .9, .08 + i * .012), (r * .8, .08 + i * .012)], sides=14)
    else:                                                                 # a bowl, a spoon in it
        m.turned("gloss", "#f4f2ec", [(0, 0), (r * .6, 0), (r * 1.3, .04), (r * 1.2, .04), (r * .56, .006), (0, .006)], sides=16)
        m.box("alloy", STEEL, (.09, .006, .0015), (.01, 0, .03), .0005, turn=(0, -.35, .5))


cups.pitch = .08


def toys(m, w, d, h, pick, k):
    """Too old for them, and not ready to throw them out."""
    which = k % 5
    colour = BRIGHT[(k * 3) % len(BRIGHT)]
    if which == 0:                                                        # a yo-yo, its string wound
        for z in (0, .016):
            m.turned("plastic", colour, [(0, z), (.024, z), (.028, z + .006), (.024, z + .012), (0, z + .012)], sides=16)
        m.hose("cloth", "#f4f2ec", [(.028, 0, .014), (.04, .01, .003), (.03, .022, .003)], .0012, sides=4)
    elif which == 1:                                                      # a spinning top
        m.turned("timber", colour, [(0, 0), (.004, .004), (.022, .026), (.02, .032), (.004, .038), (.003, .058), (0, .058)], (0, 0, .0), (.5, 0, k), sides=12)
    elif which == 2:                                                      # a bath duck
        wrapped(m, "gloss", "#f2cf3a", (0, 0, .018), (.028, .02, .018), n=8)
        ball(m, "gloss", "#f2cf3a", .013, .016, 0, .024, cuts=2)
        m.pebble("gloss", "#e8793f", (.012, .01, .005), (.032, 0, .034), square=.2, cuts=1)
    elif which == 3:                                                      # a spring that walks downstairs
        m.hose("alloy", colour, [(.022 * math.cos(a), .022 * math.sin(a), .004 + a * .0012) for a in (i * math.pi / 6 for i in range(96))], .0016, sides=4)
    else:                                                                 # a wooden dinosaur, the kind that comes flat in a box
        m.box("timber", "#d9b98a", (min(w, .08) * .8, .004, .03), (0, 0, .016), .001)
        m.box("timber", "#d9b98a", (.03, .004, .016), (min(w, .08) * .36, 0, .04), .001, turn=(0, -.6, 0))
        for x in (-.016, .014):
            m.box("timber", "#d9b98a", (.004, .03, .02), (x, 0, 0), .001)


toys.pitch = .065


def tools(m, w, d, h, pick, k):
    """Borrowed from the garage to fix the bike, and due back in the autumn."""
    if w > .15:
        if k % 2:                                                         # a screwdriver
            lie(m, "plastic", ["#e2574c", "#e3c15a", "#3f8f8a"][k % 3], .014, -w * .44, -w * .08, 0, .014, sides=8)
            lie(m, "alloy", STEEL, .004, -w * .08, w * .44, 0, .014, sides=6)
        else:                                                             # a spanner
            m.box("alloy", STEEL, (w * .66, .018, .006), (0, 0, 0), .002)
            for s_ in (-1, 1):
                m.turned("alloy", STEEL, [(.008, 0), (.018, 0), (.018, .007), (.008, .007), (.008, 0)], (s_ * w * .38, 0, 0), sides=10)
        return
    which = k % 4
    if which == 0:                                                        # a tape measure
        m.box("plastic", "#e3c15a", (min(w, .07) * .9, .03, .06), (0, 0, 0), .01, steps=2)
        m.box("alloy", STEEL, (.012, .018, .0008), (min(w, .07) * .5, 0, .008), 0)
    elif which == 1:                                                      # allen keys on a ring
        for i in range(4):
            m.hose("alloy", "#30333a", [(-.02, i * .006 - .01, .003), (.02, i * .006 - .01, .003), (.02, i * .006 - .01, .003 + .012 + i * .003)], .0018, sides=4)
    elif which == 2:                                                      # a roll of insulating tape
        m.turned("matte", ["#23252b", "#e2574c", "#2f7a4a"][k // 4 % 3], [(.012, 0), (.024, 0), (.024, .018), (.012, .018), (.012, 0)], sides=14)
    else:                                                                 # a puncture kit
        m.box("alloy", "#e9e6dc", (min(w, .07) * .9, .04, .018), (0, 0, 0), .003, steps=2)
        m.box("card", "#e2574c", (min(w, .07) * .6, .024, .0005), (0, 0, .018), 0)


tools.pitch = .06


def pocket(m, w, d, h, pick, k):
    """Out of a pocket and on to the floor: every evening, in the same place."""
    which = k % 5
    if which == 0:                                                        # a wallet
        m.box("cloth", ["#3a2a20", "#23252b", "#3d5a3a"][k // 5 % 3], (min(w, .1) * .9, d * 1.2, .016), (0, 0, 0), .005, steps=2, turn=(0, 0, .2))
    elif which == 1:                                                      # keys
        m.hose("alloy", STEEL, [(.012 * math.cos(a), .012 * math.sin(a), .002) for a in (i * math.pi / 6 for i in range(12))], .0012, sides=4, closed=True)
        for i in range(3):
            a = i * .9 + 1
            m.box("alloy", [BRASS, STEEL, BRASS][i], (.03, .008, .002), (.012 * math.cos(a) + .016 * math.cos(a), .012 * math.sin(a) + .016 * math.sin(a), .001 * i), .001, turn=(0, 0, a))
        m.box("plastic", "#e2574c", (.022, .014, .006), (-.02, -.012, 0), .002)
    elif which == 2:                                                      # a watch
        m.hose("cloth", "#23252b", [(.02 * math.cos(a), .014 * math.sin(a), .012 + .011 * math.sin(a)) for a in (i * math.pi / 6 for i in range(12))], .006, sides=4, closed=True, flat=.3)
        cyl(m, "alloy", STEEL, .014, .02, .028, sides=12)
    elif which == 3:                                                      # a bus pass on a lanyard
        m.box("plastic", "#f4f2ec", (.054, .086 * min(1, d / .06), .0012), (0, 0, 0), .0004, turn=(0, 0, .5))
        m.box("matte", "#3fa7d6", (.05, .02, .0004), (0, 0, .0012), 0, turn=(0, 0, .5))
        m.hose("cloth", "#c7533f", [(.02, .02, .002), (.04 * min(1, w / .08), .02, .002), (.036 * min(1, w / .08), -.01, .002)], .003, sides=4, flat=.3)
    else:                                                                 # gum, and a tissue
        m.box("card", "#3f8f8a", (.07 * min(1, w / .07), .018, .012), (0, -.012, 0), .002)
        making.crumple(m, .016, (0, .014, .012))


pocket.pitch = .07


def clocks(m, w, d, h, pick, k):
    """Three ways of being told to get up."""
    which = k % 4
    if which == 0:                                                        # a twin-bell alarm clock, face up
        r = min(w, .08) * .46
        cyl(m, "alloy", BRIGHT[k % len(BRIGHT)], r, 0, .03, sides=16)
        m.turned("gloss", "#f6f3ea", [(0, .0303), (r * .86, .0303)], sides=14)
        m.box("matte", INK, (r * .6, .002, .0005), (r * .2, 0, .0306), 0, turn=(0, 0, k))
        m.box("matte", INK, (r * .4, .003, .0005), (0, r * .14, .0306), 0, turn=(0, 0, k + 1.9))
        for s_ in (-1, 1):
            ball(m, "alloy", STEEL, r * .3, -r * .9, s_ * r * .5, .006, cuts=2)
    elif which == 1:                                                      # a stopwatch
        cyl(m, "plastic", "#23252b", .022, 0, .012, sides=14)
        m.turned("lit", "#b9c9a8", [(0, .0123), (.016, .0123)], sides=12)
        cyl(m, "plastic", "#e8793f", .004, 0, .01, .026, 0, sides=6)
    elif which == 2:                                                      # an egg timer shaped like an egg
        m.turned("gloss", "#f4f2ec", [(0, 0), (.02, .006), (.024, .024), (.016, .046), (0, .054)], sides=12)
        band(m, "matte", "#c7533f", .0242, .022, .025, sides=12)
    else:                                                                 # a digital clock, blinking twelve
        m.box("plastic", "#23252b", (min(w, .1) * .9, .04, .04), (0, 0, 0), .005, steps=2)
        m.box("lit", "#ff5a4a", (min(w, .1) * .6, .0006, .018), (0, -.0204, .012), 0)


clocks.pitch = .08


def desk_bits(m, w, d, h, pick, k):
    """Everything from the desk drawer that was pulled right out."""
    which = k % 5
    if which == 0:                                                        # sticky notes, a block of each colour
        for i in range(2):
            m.box("pages", ["#f2e36a", "#ff9ec0", "#9fe3c0", "#ffc46a"][(k + i) % 4], (.04, .04, .012 + .006 * i), (i * .018 - .009, i * .01 - .005, 0 if i == 0 else 0), .0006, turn=(0, 0, .3 * i))
    elif which == 1:                                                      # a ball of rubber bands
        wrapped(m, "matte", "#c7533f", (0, 0, .02), (.021, .021, .02), n=8)
        for i in range(5):
            m.hose("matte", BRIGHT[(k + i * 2) % len(BRIGHT)], [(.0214 * math.cos(a) * math.cos(i * 1.3) - .0214 * math.sin(a) * math.sin(i * 1.3) * math.cos(i), .0214 * math.cos(a) * math.sin(i * 1.3) + .0214 * math.sin(a) * math.cos(i * 1.3) * math.cos(i), .02 + .0214 * math.sin(a) * math.sin(i)) for a in (j * math.pi / 7 for j in range(14))], .0012, sides=4, closed=True)
    elif which == 2:                                                      # a tub of drawing pins
        cyl(m, "glass", "#e9f1f4", .02, 0, .028, sides=12)
        for i in range(5):
            ball(m, "gloss", BRIGHT[(k + i) % len(BRIGHT)], .004, .01 * math.cos(i * 1.4), .01 * math.sin(i * 1.4), .008 + (i % 2) * .006, cuts=1)
    elif which == 3:                                                      # paper tape, a stack of rolls
        for i in range(3):
            m.turned("card", BRIGHT[(k * 2 + i * 3) % len(BRIGHT)], [(.011, i * .0155), (.02, i * .0155), (.02, i * .0155 + .015), (.011, i * .0155 + .015), (.011, i * .0155)], (pick.uniform(-.002, .002), pick.uniform(-.002, .002), 0), sides=12)
    else:                                                                 # a stapler
        m.box("plastic", "#23252b", (min(w, .12) * .9, .03, .014), (0, 0, 0), .004)
        m.box("plastic", BRIGHT[k % len(BRIGHT)], (min(w, .12) * .88, .026, .02), (0, 0, .016), .007, steps=2, turn=(0, .1, 0))


desk_bits.pitch = .06


def gadgets(m, w, d, h, pick, k):
    """Things with batteries, flat or lost."""
    which = k % 4
    if w > .15:                                                           # a handheld console
        long = min(w, .21)
        m.box("plastic", ["#3fa7d6", "#e2574c", "#3a3c41"][k % 3], (long, d * 1.5, .016), (0, (d * 1.5 - d) / 2, 0), .008, steps=2, corner=.02)
        m.box("lit", "#1b2330", (long * .5, d * 1.1, .0006), (0, (d * 1.5 - d) / 2, .016), 0)
        for s_ in (-1, 1):
            cyl(m, "plastic", "#23252b", .008, .016, .021, s_ * long * .37, (d * 1.5 - d) / 2, sides=10)
    elif which == 0:                                                      # a camera
        m.box("plastic", "#23252b", (min(w, .1) * .9, .034, .05), (0, 0, 0), .006, steps=2)
        m.turned("alloy", "#30333a", [(0, 0), (.018, 0), (.018, .018), (.014, .02), (0, .016)], (0, -.017, .026), (math.pi / 2, 0, 0), sides=14)
    elif which == 1:                                                      # a walkie-talkie
        m.box("plastic", "#e8793f", (.04, .026, .09), (0, 0, 0), .006, steps=2)
        cyl(m, "plastic", "#23252b", .004, .09, .14, .012, 0, sides=6)
        m.box("matte", "#23252b", (.028, .0006, .03), (0, -.0134, .014), 0)
    elif which == 2:                                                      # a music player, its earphones in a knot
        m.box("alloy", BRIGHT[k % len(BRIGHT)], (.04, .05 * min(1, d / .05), .008), (-.01, 0, 0), .004, steps=2)
        m.hose("plastic", "#f4f2ec", [(.012 + .012 * math.cos(a * 1.7), .012 * math.sin(a * 2.3), .003 + .003 * math.sin(a * 3)) for a in (i * .5 for i in range(20))], .001, sides=4)
    else:                                                                 # a torch for reading under the duvet
        cyl(m, "alloy", "#30333a", .011, 0, .09, sides=10)
        m.turned("lit", "#fff3c4", [(0, .0903), (.009, .0903)], sides=8)


gadgets.pitch = .08


def science(m, w, d, h, pick, k):
    """A chemistry set, and what was got for the birthday after."""
    which = k % 5
    if which == 0:                                                        # a magnifying glass
        m.turned("alloy", BRASS, [(.022, 0), (.026, 0), (.026, .006), (.022, .006), (.022, 0)], (-.01, 0, 0), sides=16)
        m.turned("glass", "#dff1f4", [(0, .003), (.022, .003)], (-.01, 0, 0), sides=14)
        lie(m, "timber", "#3a2a20", .006, .016, .016 + min(w, .1) * .5, 0, .006, sides=6)
    elif which == 1:                                                      # a horseshoe magnet, and what it has picked up
        m.hose("gloss", "#c7533f", [(.02 * math.cos(a), .016 * math.sin(a), .006) for a in (i * math.pi / 8 - math.pi / 2 for i in range(9))], .006, sides=6)
        for s_ in (-1, 1):
            m.box("alloy", STEEL, (.012, .012, .012), (-.004, s_ * .016, 0), .001)
            m.rod("alloy", STEEL, (-.012, s_ * .016, .003), (-.03, s_ * .022, .002), .0008, 4)
    elif which == 2:                                                      # test tubes in a rack
        m.box("timber", "#d9b98a", (min(w, .09) * .9, .03, .012), (0, 0, 0), .002)
        for i in range(3):
            x = (i - 1) * min(w, .09) * .28
            m.turned("glass", "#e9f4f6", [(0, .006), (.007, .012), (.007, .09)], (x, 0, 0), sides=8)
            m.turned("liquid", ["#3fa7d6", "#b7d334", "#d98aa6"][i], [(0, .0065), (.0066, .012), (.0066, .03 + i * .012), (0, .03 + i * .012)], (x, 0, 0), sides=8)
    elif which == 3:                                                      # a prism
        m.turned("glass", "#eef7f8", [(0, 0), (.016, 0), (.016, min(w, .07) * .8), (0, min(w, .07) * .8)], (-min(w, .07) * .4, 0, .009), (0, math.pi / 2, 0), sides=3)
    else:                                                                 # a globe, small enough for a desk
        cyl(m, "timber", "#3a2a20", .018, 0, .006, sides=12)
        cyl(m, "alloy", BRASS, .002, .006, .02, sides=5)
        wrapped(m, "gloss", "#3f8fc9", (0, 0, .044), (.026, .026, .026), n=10, turn=(.4, 0, 0))
        for i in range(4):
            m.pebble("gloss", "#6fae5a", (.018, .012, .003), (.02 * math.cos(i * 1.6) * .7, .02 * math.sin(i * 1.6) * .7, .062 - .004 * i), square=.2, cuts=1, turn=(0, 0, i))


science.pitch = .07


def bike(m, w, d, h, pick, k):
    """Bits of the bike that come indoors with you."""
    if w > .16:                                                           # a pump
        lie(m, "alloy", "#30333a", .012, -w * .44, w * .3, 0, .012, sides=10)
        lie(m, "alloy", STEEL, .005, w * .3, w * .4, 0, .012, sides=6)
        m.box("plastic", "#23252b", (.014, .06 * min(1, d / .05), .014), (w * .42, 0, .005), .004)
        return
    which = k % 4
    if which == 0:                                                        # a bell
        m.turned("alloy", STEEL, [(0, 0), (.022, 0), (.024, .008), (.018, .02), (0, .026)], sides=14)
        m.box("plastic", "#23252b", (.01, .008, .006), (.024, 0, .002), .002)
    elif which == 1:                                                      # lights, front and back
        m.box("plastic", "#23252b", (.03, .03, .024), (-.016, 0, 0), .006, steps=2)
        m.box("lit", "#fff3c4", (.02, .02, .0006), (-.016, 0, .024), 0)
        m.box("plastic", "#7a1f1a", (.022, .03, .016), (.018, .004, 0), .006, steps=2)
        m.box("lit", "#ff4a3a", (.014, .02, .0006), (.018, .004, .016), 0)
    elif which == 2:                                                      # a lock, coiled
        m.hose("plastic", BRIGHT[(k * 3) % len(BRIGHT)], [(.022 * math.cos(a), .022 * math.sin(a), .006 + a * .0015) for a in (i * math.pi / 6 for i in range(40))], .005, sides=5)
        m.box("alloy", "#30333a", (.022, .016, .016), (.024, 0, .0), .003)
    else:                                                                 # clips for trousers, and a spoke reflector
        for s_ in (-1, 1):
            m.hose("lit", "#e9f04a", [(s_ * .012 + .016 * math.cos(a), .016 * math.sin(a), .008) for a in (i * math.pi / 6 for i in range(10))], .006, sides=4, flat=1.6)
        m.box("gloss", "#e8793f", (.04 * min(1, w / .06), .014, .005), (0, -.02, 0), .002, turn=(0, 0, .4))


bike.pitch = .06


# Each kind: how many different small pieces it has, how many long ones, and whether a long one is as long as it is asked to be.
#   kind: (small, long, any length)
KINDS = {dominoes: (1, 1, True), chess: (14, 0, False), paperbacks: (4, 4, False), cans: (8, 0, False), bricks: (2, 2, True), tech: (6, 1, True), pens: (5, 2, False),
         toiletries: (6, 2, False), coins: (3, 0, False), balls: (7, 0, False), tower_blocks: (2, 2, True), socks: (4, 2, False), scarf: (0, 2, True), shoes: (2, 5, False),
         cards: (2, 1, True), candles: (5, 0, False), snacks: (5, 2, False), paints: (4, 1, False), game_bits: (5, 0, False), stationery: (4, 3, False), bottles: (4, 2, False),
         crystals: (6, 0, False), plants: (8, 0, False), sport: (4, 3, False), music: (4, 2, True), tins: (4, 0, False), wool: (3, 1, False), camping: (4, 3, False),
         skate: (4, 1, False), figures: (3, 0, False), magazines: (1, 3, False), hats: (2, 2, False), lights: (1, 1, True), puzzle: (2, 1, True), laundry: (1, 2, True),
         fruit: (5, 1, False), cups: (5, 0, False), toys: (5, 0, False), tools: (4, 2, False), pocket: (5, 0, False), clocks: (4, 0, False), desk_bits: (5, 0, False),
         gadgets: (4, 1, False), science: (5, 0, False), bike: (4, 1, True)}
# Tall things hide the road behind them from the camera, which looks from the front right: these never go on the near side of it.
TALL = {bottles, magazines, snacks, cups}
REACH = .24                                                              # a long piece that is not "any length" is no longer than this


# ---------------------------------------------------------------- which block is which piece
def in_order():
    """Every edge block with the side of the road it is on, in order along that side."""
    points = data["track"]["points"]
    spot = []
    for s in data["shapes"]:
        if s["n"] != "Edge block":
            continue
        i = min(range(0, len(points), 2), key=lambda j: (points[j][0] - s["x"]) ** 2 + (points[j][1] - s["y"]) ** 2)
        a, b = points[i - 1], points[(i + 1) % len(points)]
        side = 1 if (b[0] - a[0]) * (s["y"] - points[i][1]) - (b[1] - a[1]) * (s["x"] - points[i][0]) > 0 else -1
        # The camera looks from +x, +y: a block whose road lies towards -x, -y of it stands in front of that road.
        near = (s["x"] - points[i][0]) + (s["y"] - points[i][1]) > 0
        spot.append((side, i, near, s))
    spot.sort(key=lambda v: (v[0], v[1]))
    return spot


def allot():
    """Deals every block its pieces from one pack of every piece there is. A long block gets one long thing, or a long thing and small
    ones, or all small ones. The pack is dealt so that nothing comes round again until everything has been out once, the same kind of
    thing is never within 70 cm of itself, and the same piece never within three metres."""
    pick, given, out, used = random.Random(11), {}, [], {}
    pack = {"small": [(kind, v) for kind, (small, _, _) in KINDS.items() for v in range(small)], "long": [(kind, v) for kind, (_, long, _) in KINDS.items() for v in range(long)]}
    def deal(size, x, y, near, need_any=False):
        best, score = None, None
        for kind, v in pack[size]:
            if near and kind in TALL or need_any and not KINDS[kind][2]:
                continue
            times = used.get((size, kind, v), 0)
            close_kind = min((math.hypot(x - ox, y - oy) for ox, oy, ok, _, _ in out if ok is kind), default=9e9) * U
            close_same = min((math.hypot(x - ox, y - oy) for ox, oy, ok, ov, os in out if ok is kind and ov == v and os == size), default=9e9) * U
            mark = times * 10 + (6 if close_kind < .7 else 0) + (30 if close_same < 3 else 0) + pick.random()
            if score is None or mark < score:
                best, score = (kind, v), mark
        used[(size, *best)] = used.get((size, *best), 0) + 1
        out.append((x, y, best[0], best[1], size))
        return best
    for side, i, near, s in in_order():
        w, cos, sin, slots = s["halfX"] * 2 * U, math.cos(s["heading"]), math.sin(s["heading"]), []
        at = lambda off: (s["x"] + cos * off / U, s["y"] + sin * off / U)
        rest, start = w, -w / 2
        if w >= .12 and pick.random() < .8:
            kind, v = deal("long", s["x"], s["y"], near)
            long = w if KINDS[kind][2] or w < REACH + .05 else REACH
            end = pick.choice((-1, 1)) if long < w else 0
            slots.append((kind, v + KINDS[kind][1] * pick.randrange(1, 9), (-w / 2 + long / 2) if end <= 0 else (w / 2 - long / 2), long))
            rest, start = w - long, (-w / 2 + long) if end <= 0 else -w / 2
        if rest > .03:
            n = max(1, round(rest / .065))
            for j in range(n):
                off = start + (j + .5) * rest / n
                kind, v = deal("small", *at(off), near)
                slots.append((kind, v + KINDS[kind][0] * pick.randrange(1, 9), off, rest / n))
        given[(s["x"], s["y"])] = (side, slots)
    most = max(used.values())
    print("EDGES:", len(out), "pieces on", len(given), "blocks from a pack of", len(pack["small"]), "small and", len(pack["long"]), "long; none is out more than", most, "times")
    return given


GIVEN = allot()


@model("Edge block")
def edge_block(m, s, w, d, h):
    side, slots = GIVEN[(s["x"], s["y"])]
    pick = random.Random(round(s["x"] * 7 + s["y"] * 13))
    # A block lies along the road, so across it one way is the road and the other way is away from it: pieces that are
    # deeper than their block (a book, a magazine) are made to reach towards +y, and `side` says which way that must be here.
    with m.moved((0, 0, 0), math.pi if side < 0 else 0):
        for kind, k, off, wide in slots:
            with m.moved((off * (-1 if side < 0 else 1), 0, 0)):
                if kind in (dominoes, bricks, tower_blocks) or kind is cards and wide <= .12 and False:
                    n = max(1, round(wide / kind.pitch))                    # these are rows of many, however long the slot
                    for i in range(n):
                        with m.moved((-wide / 2 + (i + .5) * wide / n, 0, 0)):
                            kind(m, wide / n, d, h, pick, k * 7 + i)
                else:
                    kind(m, wide, d, h, pick, k)
