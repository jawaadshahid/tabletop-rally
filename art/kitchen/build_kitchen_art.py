"""Build, light and export what the kitchen looks like, from its layout. Run headless after build-kitchen.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/build_kitchen_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials: no bake
    ... -- --save       also write kitchen.blend beside this script, to look round in Blender

It works as art/games/build_games_art.py does: it borrows the home office's light, packing and export
(art/office/build_office_art.py) and its making.py. It reads src/assets/kitchen/kitchen-track.json, so what you see stands where
the cars hit it. Shapes with no model in MODELS stay plain. It writes, into src/assets/kitchen: kitchen-room.glb,
kitchen-lightmap.webp, kitchen-shade.webp, kitchen-env.webp and kitchen-light.json."""
import hashlib
import json
import math
import os
import shutil
import sys
import tempfile
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import build_office_art as office                                       # noqa: E402
import making                                                           # noqa: E402
from making import FINISHES, FRONT, LYING, Maker, U, toned               # noqa: E402

ARGS = office.ARGS
OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "kitchen"), tempfile.mkdtemp()
FILES = ("room.glb", "lightmap.webp", "shade.webp", "env.webp")
data = json.load(open(os.path.join(OUT, "kitchen-track.json")))
track, shapes = data["track"], data["shapes"]
MOVING = ("Kettle", "Shopping bag")                                     # they shake: src/kitchen/kitchen-effects.ts draws them
PLAN = lambda x, y: ((x - 4.1) / U, (y - 2.5) / U)                      # metres on the plan, as build-kitchen.mjs has them
TOP, HOB = .9, (5.82, .35)

# The borrowed functions work on this room, and write where this script picks their files up.
office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.data = {**data, "hazards": {"cradle": dict(zip("xyz", (*PLAN(5.3, .95), TOP / U)))}}       # where the panorama is taken from: beside the hob
office.SKY, office.SKY_COLOUR = .42, (.82, .89, 1)                      # late afternoon: a low, warm sun and lamps already lit
office.SUN, office.SUN_COLOUR = 1.75, (1, .84, .63)                     # the game's sun: kitchen-render.ts
making.PRINT.clear()
making.PRINT.update(json.load(open(os.path.join(HERE, "textures", "kitchen-print.json"))))
making.COVERS.clear()
FINISHES["print"]["tex"] = "kitchen-print"
FINISHES.update({
    "stone": dict(tex="stone", tile=.5, uv="", relief=.5),
    "tiles": dict(tex="tiles", tile=.6, uv="", relief=1),
    "iron": dict(rough=.62, metal=.3),
    "enamel": dict(rough=.12),
    "food": dict(rough=.30),
    "ember": dict(rough=.5, shiny=0),
})
theirs = making.picture


def picture(name, plain=False):
    path = os.path.join(HERE, "textures", name + ".png")
    if not os.path.exists(path):
        return theirs(name, plain)
    image = bpy.data.images.load(path, check_existing=True)
    if plain:
        image.colorspace_settings.name = "Non-Color"
    return image


making.picture = picture
GREEN, STEEL, BRASS, CREAM = "#6b8a80", "#c6cacd", "#b8924a", "#f3ead8"
MODELS = {}


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep


# ------------------------------------------------------------------ the wall, the cupboards and the worktop
@model("Wall.back")
def wall(m, s, w, d, h):
    """Glazed tiles from the worktop to above the hood, a wooden rail with ladles, and plaster over that."""
    face, middle = -d / 2, s["x"] * U + 4.1
    m.box("wall", "#d9cbb2", (w, d, 2.5), soft=0)
    m.box("tiles", "#ffffff", (w, .008, .84), (0, face - .004, .885), 0)
    m.box("painted", CREAM, (w, .022, .022), (0, face - .011, 1.725), .006, steps=2)
    at = lambda x: x - middle
    # The rail, close to the wall, left of the hob.
    out, z = face - .030, 1.34
    m.rod("alloy", BRASS, (at(4.62), out, z), (at(5.46), out, z), .0055, 10)
    for x in (4.66, 5.42):
        m.rod("alloy", BRASS, (at(x), face - .008, z), (at(x), out, z), .006, 8)
        m.turned("alloy", BRASS, [(0, .004), (.012, .004), (.014, 0)], (at(x), face - .008, z), FRONT, 14)

    def hook(x):
        m.hose("alloy", BRASS, [(x, out, z + .008), (x, out - .009, z + .004), (x, out - .009, z - .012), (x, out - .003, z - .024), (x, out + .003, z - .018)], .0018, 6)
    for x, kind in ((4.76, "ladle"), (4.90, "slice"), (5.04, "whisk"), (5.18, "spoon"), (5.32, "sieve")):
        x = at(x)
        hook(x)
        wood = kind in ("spoon", "slice")
        look = ("timber", "#d3a56c") if wood else ("alloy", STEEL)
        m.hose(*look, [(x, out - .001, z - .016), (x, out - .001, z - .12), (x, out - .001, z - .235)], [.0045, .0036, .0048] if wood else .0030, 8, flat=1)
        foot = z - .235
        if kind == "ladle":
            m.turned(*look, [(0, 0), (.022, .004), (.036, .018), (.040, .034), (.037, .034), (.032, .019), (.018, .007), (0, .004)], (x, out - .012, foot - .030), sides=24)
        elif kind == "slice":
            m.cut(*look, [(-.022, 0), (.022, 0), (.030, -.085), (-.030, -.085)], .006, (x, out + .003, foot + .004), FRONT, .002)
        elif kind == "whisk":
            for k in range(6):
                a = k * math.pi / 6
                loop = [(x + .030 * math.sin(t) * math.cos(a), out - .003 + .022 * math.sin(t) * math.sin(a), foot - .055 + .055 * math.cos(t)) for t in (j * 2 * math.pi / 14 for j in range(14))]
                m.hose(*look, loop, .0011, 5, closed=True)
        elif kind == "spoon":
            m.pebble(*look, (.046, .010, .075), (x, out - .001, foot - .070), .2)
        else:
            m.turned(*look, [(.046, 0), (.050, .003), (.050, .012), (.046, .012)], (x, out + .010, foot - .046), FRONT, 32)
            m.turned("satin", "#8f959b", [(0, -.012), (.026, -.008), (.046, .004)], (x, out + .008, foot - .046), FRONT, 32)


@model("Back cupboards")
def cupboards(m, s, w, d, h):
    """Framed doors in sage green on a dark plinth, brass cups to pull them by, and the oven under the hob."""
    front, tall, left = -d / 2, .866, s["x"] * U + 4.1 - w / 2
    at = lambda x: x - left - w / 2
    m.box("painted", toned(GREEN, .55), (w, d - .05, .10), (0, .025, 0), 0)
    m.box("painted", toned(GREEN, .92), (w, d - .022, tall - .10), (0, .011, .10), 0)
    lip = lambda x, wide, z, high: door(m, at(x), front, z, wide, high)
    a, b = HOB[0] - .30, HOB[0] + .30
    for x0, x1, n in ((left, a, 8), (b, left + w, 3)):
        wide = (x1 - x0) / n
        for k in range(n):
            x = x0 + (k + .5) * wide
            if k % 3 == 2:                                 # three drawers in place of a door
                for z, high in ((.106, .27), (.380, .27), (.654, .206)):
                    lip(x, wide - .006, z, high)
                    cup(m, at(x), front - .018, z + high - .062)
            else:
                lip(x, wide - .006, .106, .754)
                m.turned("alloy", BRASS, [(.005, 0), (.004, .010), (.011, .017), (.013, .023), (.010, .028), (0, .029)], (at(x) + (wide / 2 - .045) * (1 if k % 3 == 0 else -1), front - .018, .78), FRONT, 18)
    oven(m, at(HOB[0]), front, .10, .594, .762)


def door(m, x, front, z, wide, high):
    m.box("painted", GREEN, (wide, .014, high), (x, front + .015, z), .002)
    r = .052
    for sx in (-1, 1):
        m.box("painted", GREEN, (r, .012, high), (x + sx * (wide - r) / 2, front + .006 - .004, z), .0025)
    for k in (0, 1):
        m.box("painted", GREEN, (wide - 2 * r, .012, r), (x, front + .006 - .004, z + k * (high - r)), .0025)


def cup(m, x, y, z):
    m.turned("alloy", BRASS, [(.040, 0), (.038, .010), (.030, .018), (.016, .022), (0, .023)], (x, y, z), FRONT, 22)


def oven(m, x, front, z, wide, high):
    y = front - .006
    m.box("steel", STEEL, (wide, .03, .115), (x, y + .015, z + high - .115), .003)
    m.printed("clock", (.080, .030), (x, y - .0006, z + high - .055), FRONT)
    for dx in (-.235, -.150, .150, .235):
        m.printed("dial", (.066, .066), (x + dx, y - .0006, z + high - .057), FRONT)
        m.turned("alloy", "#8b9095", [(.0215, 0), (.0200, .018), (.0185, .021), (0, .0215)], (x + dx, y, z + high - .057), FRONT, 28)
        m.box("satin", "#25282c", (.004, .0012, .015), (x + dx, y - .0212, z + high - .057), 0)
    m.box("gloss", "#131518", (wide, .026, high - .123), (x, y + .013, z), .004, steps=2)
    # Its window: a lit oven, seen through dark glass, with a dish on the shelf.
    w, h, low = .42, .30, z + .16
    m.box("ember", "#3a1a0a", (w, .001, h), (x, y - .0008, low), 0)
    m.box("ember", "#c4611c", (w - .03, .001, h - .03), (x, y - .0014, low + .015), 0)
    m.box("ember", "#e88a2e", (w - .11, .001, h - .12), (x, y - .0020, low + .09), 0)
    for k in range(3):
        m.box("ember", "#4a2410", (w - .03, .001, .004), (x, y - .0026, low + .055 + k * .085), 0)
    m.box("ember", "#7a2f16", (.24, .001, .050), (x, y - .0032, low + .059), .0)
    m.box("ember", "#d99a4c", (.22, .001, .016), (x, y - .0034, low + .109), .0)
    bar = z + high - .165
    m.rod("alloy", STEEL, (x - .25, y - .042, bar), (x + .25, y - .042, bar), .0085, 14)
    for dx in (-.225, .225):
        m.rod("alloy", STEEL, (x + dx, y, bar), (x + dx, y - .040, bar), .006, 10)
    # A tea towel over the bar.
    m.printed("towel", (.20, .262), (x + .06, y - .0545, bar - .120), (FRONT[0] + .01, 0, 0))
    m.box("cloth", "#f3efe4", (.20, .023, .011), (x + .06, y - .042, bar + .003), .004, steps=2)
    m.box("cloth", "#dfe6ea", (.20, .003, .262), (x + .06, y - .0525, bar - .251), .001)


def worktop(faces):
    """The stone on the back run: a slab with a rounded edge that stands a little proud of the doors."""
    (x0, y0), (x1, y1) = (tuple(f(p[k] for q in faces for p in q) for k in (0, 1)) for f in (min, max))
    z = faces[0][0][2] * U
    m = Maker("Worktop", None, (x0 + x1) / 2, (y0 + y1) / 2, 0)
    m.box("stone", "#ece9e4", ((x1 - x0) * U, (y1 - y0) * U, .034), (0, 0, z - .034), .005, steps=3)


# ------------------------------------------------------------------ the hob
@model("Hob")
def hob(m, s, w, d, h):
    """Black enamel with a steel edge. Round each burner a shallow dish, whose steel rim is as far as its fire will reach."""
    m.box("steel", "#aeb3b8", (w + .008, d + .004, .0012), soft=0, corner=.022)
    m.box("glass", "#0d0f12", (w - .002, d - .006, .0018), soft=0, corner=.018)
    X, Y = w / 2 - .012, d / 2 - .012
    on = lambda x, y: (max(-X, min(X, x)), max(-Y, min(Y, y)))
    for b in data["hazards"]["burners"]:
        x, y, reach = (b["x"] - s["x"]) * U, (s["y"] - b["y"]) * U, b["reach"] * U
        round_ = lambda r: [(x + r * math.cos(k * math.pi / 40), y + r * math.sin(k * math.pi / 40)) for k in range(80)]
        m.flat("enamel", "#1d2024", [on(*p) for p in round_(reach)], (0, 0, .0021))
        rim, line = round_(reach - .001), []
        inside = [abs(px) < X and abs(py) < Y for px, py in rim]
        begin = next((k for k in range(80) if not inside[k - 1] and inside[k]), None)
        if begin is None:
            m.hose("alloy", "#a7adb2", [(*p, .0022) for p in rim], .0016, 6, closed=True, flat=.6)
            continue
        for k in range(begin, begin + 81):                 # only as far as the hob goes
            if k < begin + 80 and inside[k % 80]:
                line.append((*rim[k % 80], .0022))
            elif len(line) > 1:
                m.hose("alloy", "#a7adb2", line, .0016, 6, flat=.6)
                line = []
            else:
                line = []


@model("Grate")
def grate(m, s, w, d, h):
    """Cast iron: a ring on four feet, eight bars that run in under the pan, and the brass burner below them."""
    r, iron = w / 2, "#54575d"
    m.turned("alloy", "#8b9096", [(r * .62, .002), (r * .60, .007), (r * .50, .009)], sides=40)
    m.turned("alloy", BRASS, [(r * .52, .009), (r * .52, .014), (r * .46, .0165), (0, .0165)], sides=40)
    m.hose("iron", iron, [((r - .0045) * math.cos(k * math.pi / 28), (r - .0045) * math.sin(k * math.pi / 28), h - .0052) for k in range(56)], .0045, 10, closed=True)
    for k in range(8):
        a = (k + .5) * math.pi / 4
        long = r * .72
        m.box("iron", iron, (long, .0085, .0095), ((r - .002 - long / 2) * math.cos(a), (r - .002 - long / 2) * math.sin(a), h - .0095), .0018, (0, 0, a), 2)
        if k % 2:
            m.box("iron", iron, (.012, .011, h - .004), ((r - .007) * math.cos(a), (r - .007) * math.sin(a), 0), .002, (0, 0, a))


def boiled(m, r, z, colour, count, big, seed=0):
    """Bubbles on something that boils."""
    for k in range(count):
        a, q = k * 2.4 + seed, r * math.sqrt((k + .5) / count) * .9
        size = big * m.random.uniform(.5, 1)
        m.turned("liquid", colour, [(size, 0), (size * .8, size * .45), (0, size * .7)], (q * math.cos(a), q * math.sin(a), z), sides=10)


def loop_handle(m, material, colour, a, r, z, wide=.045, out=.024, thick=.0048):
    """A handle on the side of a pan, at this angle."""
    line = [(-wide, -.004, 0), (-wide * .95, out * .7, .001), (-wide * .6, out, .002), (0, out * 1.08, .002), (wide * .6, out, .002), (wide * .95, out * .7, .001), (wide, -.004, 0)]
    c, q = math.cos(a), math.sin(a)
    m.hose(material, colour, [((r + v) * c - u * q, (r + v) * q + u * c, z + t) for u, v, t in line], thick, 10)


@model("Stock pot")
def stock_pot(m, s, w, d, h):
    """Pasta at a rolling boil."""
    r = w / 2
    m.turned("steel", "#d5d8da", [(r - .006, .0056), (r - .001, .010), (r, .016), (r, h - .006), (r + .003, h - .003), (r + .0025, h), (r - .001, h + .0006), (r - .003, h - .003), (r - .003, .05)], sides=64)
    m.turned("steel", "#a9aeb2", [(r + .0004, .022), (r + .0004, .020)], sides=64)
    z = h - .030
    m.turned("liquid", "#d9d3b4", [(r - .003, z), (0, z)], sides=48)
    for k in range(46):                                    # rigatoni, some of them half under
        a, q = k * 2.4, (r - .022) * math.sqrt((k + .5) / 46)
        turn, up = m.random.uniform(0, 6.28), m.random.uniform(-.004, .003)
        way, x, y = (math.cos(turn) * .0165, math.sin(turn) * .0165), q * math.cos(a), q * math.sin(a)
        tip = m.random.uniform(-.004, .004)
        m.rod("food", toned("#efd08a", m.random.uniform(.92, 1.06)), (x - way[0], y - way[1], z + up - tip), (x + way[0], y + way[1], z + up + tip), .0068, 9)
    boiled(m, r - .012, z, "#eee9d2", 34, .009)
    for a in (math.radians(20), math.radians(200)):
        loop_handle(m, "alloy", "#b9bec2", a, r, h - .035)


@model("Saucepan")
def saucepan(m, s, w, d, h):
    """Red enamel, with tomato sauce in it."""
    r, z = w / 2, h - .026
    m.turned("enamel", "#b3271d", [(r - .007, .0056), (r - .001, .012), (r, .018), (r, h - .005)], sides=56)
    m.turned("enamel", "#efe7d6", [(r, h - .005), (r + .0025, h - .002), (r + .001, h), (r - .003, h - .002), (r - .003, .04)], sides=56)
    m.turned("food", "#a8260f", [(r - .003, z + .002), (r - .010, z), (r * .5, z + .0015), (0, z)], sides=44)
    m.turned("food", "#7d1a0a", [(r - .0028, z + .009), (r - .0028, z)], sides=44)
    boiled(m, r - .02, z - .001, "#c23a18", 17, .011, 1)
    for k in range(3):                                     # basil
        a = .6 + k * 2.1
        with m.moved((.012 * math.cos(a), .012 * math.sin(a), z + .004), a, .25):
            m.pebble("satin", "#3f7a2c", (.036, .021, .004), (.017, 0, 0), .05)
    way = math.radians(163)                                # over the packets behind, away from the road
    c, q = math.cos(way), math.sin(way)
    p = lambda out, up: ((r + out) * c, (r + out) * q, h - .022 + up)
    m.hose("alloy", "#b9bec2", [p(-.002, 0), p(.03, .008), p(.05, .013)], [.0065, .006, .006], 10, flat=.7)
    m.hose("timber", "#a56c3c", [p(.045, .012), p(.06, .015), p(.12, .026), p(.165, .031), p(.175, .032)], [.0075, .0105, .0120, .0110, .006], 14, flat=.75)
    # A wooden spoon left standing in it.
    m.hose("timber", "#d8ab72", [(-.030, -.020, z - .004), (.050, .046, h + .024), (.110, .092, h + .070)], [.0100, .0070, .0085], 12)


@model("Frying pan")
def frying_pan(m, s, w, d, h):
    """An egg, in a small black pan. Its handle hangs out over the edge of the worktop, where no car goes."""
    r, floor = w / 2, .012
    m.turned("iron", "#1d1f22", [(r - .016, .0056), (r - .008, .012), (r, h - .004), (r + .002, h), (r - .001, h), (r - .010, floor + .004), (r - .016, floor)], sides=48)
    m.turned("gloss", "#25272a", [(r - .015, floor), (0, floor)], sides=40)
    lip = [((.040 + .006 * math.sin(3 * t + 1) + .003 * math.sin(5 * t)) * math.cos(t) - .003, (.038 + .005 * math.sin(2 * t) + .003 * math.sin(7 * t)) * math.sin(t)) for t in (k * math.pi / 22 for k in range(44))]
    m.cut("food", "#b98a4a", [(x * 1.05, y * 1.05) for x, y in lip], .0016, (0, 0, floor), soft=.0006, smooth=True)
    m.cut("food", "#fbf7ec", lip, .0040, (0, 0, floor), soft=.0022, smooth=True)
    m.turned("gloss", "#f4a51c", [(.0155, 0), (.0150, .004), (.0105, .0085), (.005, .0102), (0, .0106)], (.004, .003, floor + .003), sides=26)
    way = math.radians(-78)
    c, q = math.cos(way), math.sin(way)
    p = lambda out, up: ((r + out) * c, (r + out) * q, h - .010 + up)
    m.hose("iron", "#1d1f22", [p(-.004, 0), p(.03, .007), p(.05, .010)], [.009, .0065, .0065], 10, flat=.6)
    m.hose("timber", "#8f5a34", [p(.045, .010), p(.06, .012), p(.11, .018), p(.150, .020), p(.158, .020)], [.007, .0095, .0105, .0095, .005], 14, flat=.7)


@model("Extractor hood")
def hood(m, s, w, d, h):
    """Brushed steel, lower and wider at the front, with a glass lip and its buttons."""
    m.box("steel", STEEL, (w, d, .055), (0, 0, 0), .004, steps=2)
    rim, top = (w / 2 - .01, d / 2 - .002), (.19, .13)
    bm = bmesh.new()
    low = [bm.verts.new((x * rim[0], y * rim[1] , .055)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    high = [bm.verts.new((x * top[0], d / 2 - .004 + (y - 1) * top[1], h)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for k in range(4):
        bm.faces.new((low[k], low[(k + 1) % 4], high[(k + 1) % 4], high[k]))
    bm.faces.new(high)
    m.add(bm, "steel", STEEL, smooth=False)
    m.box("satin", "#15171a", (.24, .001, .024), (0, -d / 2 - .0006, .015), 0)
    for k in range(5):
        m.turned("alloy", "#dfe2e4" if k else "#e8963a", [(.0065, 0), (.0060, .003), (0, .0035)], (-.084 + k * .042, -d / 2 - .001, .027), FRONT, 14)


@model("Extractor duct")
def duct(m, s, w, d, h):
    m.box("steel", STEEL, (w, d, 2.5 - s["z0"] * U), soft=.003, steps=2)


# ------------------------------------------------------------------ beside the hob
@model("Serving board")
def under_the_board(m, s, w, d, h):
    """What holds the board up: tea towels folded small, higher and higher."""
    soft = min(.006, h * .3)
    n = max(1, round(h / .016))
    for k in range(n):
        m.box("cloth", ("#e9e4d6", "#7ea3c0", "#e9e4d6", "#c96f4a")[k % 4], (w - .002 * (k % 2), d - .012 * (k % 2), h / n), (0, 0, k * h / n), min(soft, h / n * .45), steps=2)


def board(faces):
    """The board that cars take off from: a few staves of walnut, its thickness under the face that cars drive on."""
    p = [Vector((x * U, -y * U, z * U)) for x, y, z in faces[0]]
    low, high = sorted(p, key=lambda v: v.z)[:2], sorted(p, key=lambda v: v.z)[2:]
    a, b = sum(low, Vector()) / 2, sum(high, Vector()) / 2
    wide, run = (low[0] - low[1]).length, b - a
    m = Maker("Serving board", None, a.x / U, -a.y / U, a.z / U)
    tip = math.atan2(run.z, run.x)
    with m.moved((0, 0, 0), 0, tip):
        long = run.length
        m.boards("walnut", "#ffe9cf", (long, wide, .012), (long / 2, 0, -.012), .003)
        for side in (-1, 1):                               # a groove for the crumbs, no deeper than a line
            m.box("satin", "#7c4d28", (long - .05, .0035, .0003), (long / 2, side * (wide / 2 - .022), 0), 0)
        for x in (.025, long - .025):
            m.box("satin", "#7c4d28", (.0035, wide - .044, .0003), (x, 0, 0), 0)
        for k in range(2):
            m.turned("satin", "#3b2415" if k else "#a87443", [(.011 - .003 * k, .0004 + .0002 * k), (0, .0004 + .0002 * k)], (.055, wide / 2 - .055, 0), sides=20)


@model("Roasting tin")
def roasting_tin(m, s, w, d, h):
    """The long sides of the tin: a rolled edge on dark enamel."""
    m.box("enamel", "#2b3a44", (w, d * .45, h - .003), soft=.002)
    m.rod("enamel", "#e8e4da", (-w / 2 + .004, 0, h - .005), (w / 2 - .004, 0, h - .005), .0062, 12)
    for x in (-w / 2 + .004, w / 2 - .004):
        m.rod("enamel", "#2b3a44", (x, 0, 0), (x, 0, h - .004), .006, 12)


def tin_floor(faces):
    x0, x1 = (f(p[0] for p in faces[0]) for f in (min, max))
    y0, y1 = (f(p[1] for p in faces[0]) for f in (min, max))
    m = Maker("Tin", None, (x0 + x1) / 2, (y0 + y1) / 2, faces[0][0][2])
    w, d = (x1 - x0) * U, (y1 - y0) * U
    m.box("enamel", "#34454f", (w + .02, d, .004), (0, 0, -.004), .0015)
    for k in range(26):                                    # spots of oil, and what has caught on the tin
        x, y, r = m.random.uniform(-.44, .44) * w, m.random.uniform(-.46, .46) * d, m.random.uniform(.003, .010)
        m.turned("spilt" if k % 3 else "matte", "#8a5a22" if k % 3 else "#2a1a10", [(r, .0004), (0, .0004)], (x, y, 0), sides=12)


def packet(name, colour, end, soft=.0015):
    """A long carton: its print on the front and on top."""
    def make(m, w, d, h):
        m.box("card", colour, (w, d, h), soft=soft)
        x0, y0, x1, y1 = making.PRINT[name]
        shape = (y1 - y0) / (x1 - x0)
        for high, at, turn in ((h, (0, -d / 2 - .0004, h / 2), FRONT), (d, (0, 0, h + .0004), (0, 0, 0))):
            wide, tall = min(w - .004, (high - .003) / shape), min(high - .003, (w - .004) * shape)
            m.printed(name, (wide, tall), at, turn)
        m.box("card", end, (.001, d - .006, h - .006), (w / 2 + .0002, 0, .003), 0)
    return make


SPICES = {"paprika": "#a63a1b", "cumin": "#8f6d38", "oregano": "#5d6b35", "turmeric": "#d3981d", "chilli": "#a3231a", "thyme": "#6d7442", "cinnamon": "#8d5530", "pepper": "#3a3531"}


def jar(m, spice, r, h, at=(0, 0, 0), lid=BRASS):
    """A jar of spice, its label towards the driver."""
    with m.moved(at):
        neck = h - .015
        m.turned("gloss", toned(SPICES[spice], 1.05), [(r - .003, 0), (r - .0005, .004), (r - .0005, neck - .006), (r - .004, neck)], sides=24)
        m.turned("alloy", lid, [(r - .0035, neck - .001), (r - .001, neck), (r - .001, h - .002), (r - .003, h), (r * .5, h - .0008), (0, h - .0008)], sides=26)
        wide, z, tall = 2 * r * math.sin(1.0), .004 + (neck - .008) / 2, min(neck - .012, r * 1.5)
        with m.moved((0, 0, z), math.radians(28), 0, math.pi / 2):
            m.bent(spice, (wide, tall), lambda u: math.sqrt(max(0, (r + .0003) ** 2 - ((u - .5) * wide) ** 2)), n=8)


def jars(*names, lid=BRASS):
    def make(m, w, d, h):
        n = len(names)
        m.box("timber", "#b07a48", (w, d, .007), soft=.002)
        for k, name in enumerate(names):
            jar(m, name, min(d / 2 - .001, w / n / 2 - .0008), h - .007 - .0015 * (k % 2), (-w / 2 + (k + .5) * w / n, 0, .007), lid)
    return make


def one_jar(name, lid="#2f3b40"):
    return lambda m, w, d, h: jar(m, name, w / 2, h, lid=lid)


def garlic(m, w, d, h):
    r = w / 2
    for k in range(8):
        a = k * math.pi / 4
        m.pebble("satin", ("#f1e8dc", "#e8dbd4")[k % 2], (r * 1.02, r * .86, h * .74), (r * .44 * math.cos(a), r * .44 * math.sin(a), 0), .1, (0, 0, a), 5)
    m.hose("matte", "#dccdb4", [(0, 0, h * .55), (.001, .001, h * .8), (.004, -.002, h)], [.009, .004, .003], 8)


def lemon(m, w, d, h):
    """Cut in half, its face up and a little towards the driver."""
    r = w / 2
    m.turned("food", "#f0bc22", [(0, 0), (r * .7, h * .16), (r * .98, h * .55), (r, h - .003), (r - .001, h - .001)], sides=28)
    m.turned("food", "#f8edc4", [(r - .001, h - .001), (0, h - .001)], sides=28)
    for k in range(9):
        a, b, q = k * 2 * math.pi / 9 + .06, (k + 1) * 2 * math.pi / 9 - .06, r * .84
        m.flat("liquid", "#f3cf45", [(.0025 * math.cos((a + b) / 2), .0025 * math.sin((a + b) / 2)), (q * math.cos(a), q * math.sin(a)), (q * 1.03 * math.cos((a + b) / 2), q * 1.03 * math.sin((a + b) / 2)), (q * math.cos(b), q * math.sin(b))], (0, 0, h - .0004))


def tins(m, w, d, h):
    """Small tins of loose tea and seeds, in four colours."""
    for k, colour in enumerate(("#c65a34", "#e0b048", "#3e6f7c", "#e9dfc8")):
        r = min(d, w / 4) / 2 - .0008
        at = (-w / 2 + (k + .5) * w / 4, 0, 0)
        tall = h - .003 * (k % 2)
        m.turned("enamel", colour, [(r - .002, 0), (r, .002), (r, tall - .014)], at, sides=28)
        m.turned("alloy", "#d2ab62", [(r, tall - .014), (r + .0006, tall - .013), (r + .0006, tall - .002), (r - .002, tall), (r - .006, tall - .0012), (0, tall - .0012)], at, sides=28)


def salt_pot(m, w, d, h):
    r = w / 2
    m.turned("enamel", "#ece6d8", [(r - .006, 0), (r - .001, .005), (r, h * .5), (r - .002, h - .004), (r - .003, h), (r - .006, h - .001), (r - .007, h - .010)], sides=32)
    m.turned("matte", "#ffffff", [(r - .006, h - .012), (r * .4, h - .007), (0, h - .006)], sides=28)
    m.turned("enamel", "#2f5f86", [(r + .0003, h * .62), (r + .0003, h * .5)], sides=32)
    m.hose("timber", "#c99658", [(-.004, 0, h - .010), (.012, .008, h + .008), (.024, .016, h + .020)], [.0045, .0028, .0034], 8)


def peppers(m, w, d, h):
    """Three of them, roasted: they stand in the tin."""
    for k, colour in enumerate(("#c22a18", "#e79a1e", "#b8321c")):
        x, r = -w / 2 + (k + .5) * w / 3, w / 6
        for j in range(4):
            a = j * math.pi / 2 + .5 + k
            m.pebble("gloss", toned(colour, 1 - .05 * (j % 2)), (r * 1.18, r * 1.0, h * .84), (x + r * .42 * math.cos(a), min(d / 2 - r * .5, max(-d / 2 + r * .5, r * .42 * math.sin(a))), 0), .25, (0, 0, a), 6)
        m.hose("satin", "#5a7434", [(x, 0, h * .68), (x + .002, 0, h * .88), (x + .008, .002, h)], [.007, .0040, .0045], 8)
        m.box("matte", "#2b1510", (r * .5, r * .22, .0008), (x + r * .3, -r * .25, h * .835), 0, (0, 0, .5 + k))


def stock_cubes(m, w, d, h):
    m.box("card", "#d99a22", (w, d, h), soft=.0012)
    m.printed("stock", (w - .002, h - .002), (0, -d / 2 - .0004, h / 2), FRONT)
    m.printed("stock", (d - .002, h - .002), (w / 2 + .0004, 0, h / 2), making.RIGHT)
    m.box("card", "#7c2f1c", (w - .002, d - .002, .0006), (0, 0, h), 0)


# What each block along the worktop's back edge is, by how far along the room it stands, in centimetres. The others are still plain.
BESIDE = {
    422: jars("oregano", "chilli", "cumin", "thyme"), 446: packet("film", "#2f6fae", "#7fc0e6"), 470: packet("pasta", "#1f4f8a", "#f0c23d"),
    484: one_jar("turmeric"), 492: garlic, 500: stock_cubes, 506: lemon, 520: tins, 532: one_jar("pepper", BRASS), 545: jars("paprika", "turmeric", "cinnamon", "pepper"),
    564: packet("matches", "#b8322a", "#8a4a2a"), 611: salt_pot, 628: packet("salt", "#e9eef0", "#4c8296"), 652: packet("butter", "#f4e3a0", "#ead58c", .004),
    688: peppers, 712: packet("paper", "#e2c48c", "#c7a468"), 736: jars("thyme", "paprika", "cumin", lid="#2f3b40"), 757: packet("rice", "#2e6b4d", "#f6eedc"),
    769: stock_cubes, 782: jars("cinnamon", "oregano", "chilli", "turmeric"),
}


@model("Edge block")
def edge_block(m, s, w, d, h):
    x, y = s["x"] * U + 4.1, s["y"] * U + 2.5
    near = min(BESIDE, key=lambda k: abs(k - 100 * x))
    if y > .30 or abs(s["z0"] * U - TOP) > .02 or abs(near - 100 * x) > .8:
        return office.plain(m, s, w, d, h)
    down = max(0, s["z0"] * U - TOP - .004) if near == 652 else 0       # beside the board: it stands on the worktop all the same
    with m.moved((0, 0, -down)):
        BESIDE[near](m, w, d, h + down)


# ------------------------------------------------------------------ everything flat
def sheets():
    """The flat faces of whatever is still plain, one mesh for each colour; and the stone, the board and the tin."""
    many = {}
    for q in shapes:
        if q["k"] == "sheet":
            many.setdefault((q["n"], q.get("g") or "", q["c"]), []).append(q["p"])
    for (name, g, colour), faces in many.items():
        if (name, colour) == ("bench", "#d9d3c7") and not g:                # the left worktop is of the same stone, and still plain
            back = [p for p in faces if all(c[0] * U + 4.1 > 1.1 and c[1] * U + 2.5 < .75 for c in p)]
            worktop(back)
            faces = [p for p in faces if p not in back]
            if not faces:
                continue
        if name == "plates" and not g:
            tin_floor(faces)
            continue
        if name == "ramp" and not g and colour == "#b98a5a":
            here = [p for p in faces if all(6.4 < c[0] * U + 4.1 < 6.8 and c[1] * U + 2.5 < .7 for c in p)]
            assert len(here) == 1, "the board on the worktop has moved"
            board(here)
            faces = [p for p in faces if p not in here]
            if not faces:
                continue
        stone = name == "bench" and colour == "#d9d3c7"
        m, bm = Maker(name, g), bmesh.new()
        for p in faces:
            f = bm.faces.new([bm.verts.new((x * U, -y * U, z * U)) for x, y, z in p])
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        m.add(bm, "stone" if stone else "satin", "#ece9e4" if stone else toned(colour, .97, .14), smooth=False, as_drawn=True)


def road_marks():
    """The start line, and an arrow every so often."""
    points, start, n = track["points"], track["start"], len(track["points"])
    makers = {}
    sheet = lambda g, *a, **k: makers.setdefault(g, Maker("Track mark", g)).sheet(*a, **k)
    metres = lambda p: (p[0] * U, -p[1] * U, p[2] * U)
    line, square = start["x"] + .25 / U, 17
    for row in range(3):
        for k in range(-7, 7):
            x, y, z = line + row * square, start["y"] + k * square, start["z"] + .8
            sheet(None, "satin", "#17191d" if (row + k) % 2 else "#f4f2ec", [metres(p) for p in ((x, y, z), (x + square, y, z), (x + square, y + square, z), (x, y + square, z))])["lies"] = True
    roofs = [s for s in shapes if s.get("roof") and s["k"] == "box"]

    def place(i, side):
        x, y, z = points[i % n]
        a, b = points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        return (x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side, z + .5)
    for i in range(13, n, 26):
        here = points[i]
        if any(abs(points[(i + k) % n][2] - here[2]) > .5 for k in (-2, -1, 1, 2)):
            continue
        g = next((r.get("g") for r in roofs if abs(r["x"] - here[0]) < r["halfX"] and abs(r["y"] - here[1]) < r["halfY"] and abs(r["z1"] - here[2]) < 30), None)
        for side in (-26, 26):
            sheet(g, "satin", "#d8480c", [metres(p) for p in (place(i - 1, side), place(i + 2, 0), place(i, 0))])["lies"] = True


def build():
    lost = set()
    for s in shapes:
        if s["k"] == "sheet" or s["n"] in MOVING:
            continue
        m = Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s.get("heading", 0))
        make = MODELS.get(s["n"])
        if not make:
            lost.add(s["n"])
        (make or office.plain)(m, s, 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U)
    sheets()
    road_marks()
    print("Still plain:", ", ".join(sorted(lost)))


def lamps():
    """Warm lamps where a kitchen has them, all out of the picture, and the cold light inside the fridge."""
    def lamp(name, kind, at, energy, colour, soft, aim=None, **more):
        light = bpy.data.lights.new(name, kind)
        light.energy, light.color = energy, colour
        if kind == "SPOT":
            light.spot_size, light.spot_blend, light.shadow_soft_size = math.radians(aim), .85, soft
        else:
            light.shape, light.size, light.size_y = "RECTANGLE", *soft
        o = bpy.data.objects.new(name, light)
        o.location = (at[0] - 4.1, 2.5 - at[1], at[2])
        bpy.context.scene.collection.objects.link(o)
        office.LAMPS.append(o)
    warm = (1, .80, .55)
    for x in (6.05, 6.65):
        lamp("Hood lamp", "SPOT", (x, .30, 1.59), 3.4, warm, .03, 118)
    for x, y in ((2.6, 1.5), (4.1, 2.9), (6.4, 2.9)):
        lamp("Pendant", "SPOT", (x, y, 2.35), 26, warm, .10, 120)
    fridge = data["clears"][0]
    lamp("Fridge light", "AREA", (fridge["x"] * U + 4.1, fridge["y"] * U + 2.5, 1.86), 3.0, (.62, .84, 1), (.5, .4))


def layout_mark():
    """Which layout the art was built from: test/kitchen.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
build()
if "--save" in ARGS:
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "kitchen.blend"), compress=True)
room, lying = office.join()
for o in lying:
    o.hide_render = True
office.pack_light(room)
lamps()
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = office.kit.load_light(os.path.join(OUT, "kitchen-lightmap.webp"))[::-1]
    office.SIZE = light.shape[0]
else:
    light, shadows = office.bake(room)
    office.save_shade(shadows)
    light = np.maximum(light, .06)
    office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), light)
office.lay_down(room, lying)
if not office.QUICK or not os.path.exists(os.path.join(OUT, "kitchen-env.webp")):
    for lamp in office.LAMPS:
        lamp.hide_render = False
    office.render_env()
json.dump({"layout": layout_mark(), "every": 4, "light": office.light_along(room, light)}, open(os.path.join(OUT, "kitchen-light.json"), "w"), separators=(",", ":"))
office.export(room)
for name in FILES:
    if os.path.exists(os.path.join(DRAFT, "office-" + name)):
        shutil.move(os.path.join(DRAFT, "office-" + name), os.path.join(OUT, "kitchen-" + name))
shutil.rmtree(DRAFT)
print(f"Done in {time.perf_counter() - office.began:.0f} s")
