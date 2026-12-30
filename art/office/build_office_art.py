"""Build, light and export what the home office looks like, from the layout. Run headless after build-office.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/build_office_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials or reflections: no bake
    ... -- --save       also write art/office/office.blend, to look round in Blender
    ... -- --backs      only measure what lines the road (a few seconds), and write backs.json

It reads src/assets/office/office-track.json, so what you see always stands where the cars hit it. Every named shape there
becomes a model (MODELS below) or, if it has none yet, a plain box with softened edges. It writes, into src/assets/office:
  office-room.glb         everything that stands still, one mesh for each group that fades together
  office-lightmap.webp    soft daylight and light bounced off things. The sun itself is not in it: the game casts that
                          live, so moving things throw true shadows (sun and sky below must match office-render.ts)
  office-env.webp         the room all round, for reflections
  office-light.json       the soft light along the road, for the cars, and which layout this was built from
and, beside this script, backs.json: how far the things that line the road reach back behind the edge blocks. Run
build-office.mjs once more after it changes: that makes those parts solid.
"""
import hashlib
import json
import math
import time
import os
import random
import struct
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
sys.path.insert(0, os.path.join(HERE, "..", "garage"))
sys.path.insert(0, HERE)
import export_garage as kit                                             # noqa: E402
import desk_things as things                                            # noqa: E402
from making import *                                                    # noqa: E402,F403

QUICK, began = "--quick" in ARGS, time.perf_counter()
SIZE, SAMPLES = (1024, 24) if QUICK else (2048, 160)
OUT = os.path.join(HERE, "..", "..", "src", "assets", "office")
track, shapes = data["track"], data["shapes"]
SUN, SUN_COLOUR = 1.75, (1, .93, .83)                 # the game's sun: office-render.ts
SUN_WIDE = math.radians(2.4)                          # how far across the sun is, as in the Garage Shed: the further a shadow falls, the softer
SHADE_SIZE, SHADE_SAMPLES = (2048, 16) if QUICK else (4096, 48)
SKY, SKY_COLOUR = .86, (.76, .88, 1)
LAMPS = []                                            # more lights to bake with the sky: this room has none, the games room does

# ------------------------------------------------------------------ the models
MODELS = {}


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep




@model("Work desk", "Side desk")
def desk_top(m, s, w, d, h):
    m.boards("walnut", "#fff8f2", (w, d, h))


@model("Gaming desk", "Gaming side desk")
def dark_top(m, s, w, d, h):
    m.boards("walnut", "#9a9390", (w, d, h))          # the same boards as the work desk, stained charcoal


@model("Desk leg")
def leg(m, s, w, d, h):
    m.box("satin", "#2a2826", (w, d, h), soft=.004, steps=2)
    m.box("satin", "#171614", (w * 1.02, d * 1.02, .012), soft=.002)


@model("Floor")
def floor(m, s, w, d, h):
    """Oak boards along the room, every one its own piece of tree, with ends that never line up. One sheet, so that the
    light on it is baked in one piece."""
    look, pick = FINISHES["planks"], random.Random(11)
    wide, gap, turn = look["tile"] / look["boards"], .0011, look["tile"] * look["long"]
    rows = int(d / wide) + 1
    cuts = []
    for k in range(rows):
        x, ends = -w / 2 - pick.uniform(0, 1.6), []
        while x < w / 2:
            x += pick.uniform(.95, 2.15)
            near = [e for e in (cuts[-1] if cuts else ()) if abs(e - x) < .22]
            x += .30 if near else 0
            ends.append(x)
        cuts.append([e for e in ends if -w / 2 + .1 < e < w / 2 - .1])
    bm = bmesh.new()
    layer, tone, known = bm.loops.layers.uv.new("UVMap"), [], {}

    def corner(x, y):
        key = round(x, 5), round(y, 5)
        if key not in known:
            known[key] = bm.verts.new((x, y, h))
        return known[key]
    level = [-d / 2 + k * wide for k in range(rows)] + [d / 2]
    for k in range(rows):
        stops = sorted([-w / 2, w / 2, *(e + side * gap / 2 for e in cuts[k] for side in (-1, 1))])
        beside = [sorted(e + side * gap / 2 for e in (cuts[j] if 0 <= j < rows else ()) for side in (-1, 1)) for j in (k - 1, k + 1)]
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            low = [a, *(x for x in beside[0] if a < x < b), b]
            high = [a, *(x for x in beside[1] if a < x < b), b]
            f = bm.faces.new([corner(x, level[k]) for x in low] + [corner(x, level[k + 1]) for x in reversed(high)])
            joint = i % 2 == 1
            board, shift, flip = pick.randrange(look["boards"]), pick.random(), pick.random() < .5
            tone.append((.17,) * 3 if joint else (pick.uniform(.90, 1.0),) * 3)
            for loop in f.loops:
                x, y = loop.vert.co.x, (loop.vert.co.y - level[k]) / wide
                loop[layer].uv = (x / turn + shift, (board + (1 - y if flip else y)) / look["boards"])
    bm.normal_update()
    obj = m.add(bm, "planks", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
    tint = obj.data.color_attributes["Tint"].data
    for p, c in zip(obj.data.polygons, tone):
        for i in p.loop_indices:
            tint[i].color = (*c, 1)


@model("Rug")
def rug(m, s, w, d, h):
    m.box("rug", "#7f90a6", (w, d, .0012), soft=0)
    for side in (-1, 1):                                   # a pale border and its bound edge
        for c, size, at in (("#d8d2c4", (w - .10, .025), (0, side * (d / 2 - .07))), ("#d8d2c4", (.025, d - .165), (side * (w / 2 - .0625), 0)),
                            ("#5f6f86", (w - .055, .006), (0, side * (d / 2 - .032))), ("#5f6f86", (.006, d - .070), (side * (w / 2 - .030), 0))):
            (x, y), (a, b) = at, size
            m.sheet("rug", c, [(x - a / 2, y - b / 2, .0015), (x + a / 2, y - b / 2, .0015), (x + a / 2, y + b / 2, .0015), (x - a / 2, y + b / 2, .0015)])["lies"] = True
        # The warp threads it was woven on, knotted in bunches: each a knot and a tassel of three cords side by side.
        for shade in range(2):
            bm = bmesh.new()
            n = int(d / .0140)
            for i in range(shade, n, 2):
                y0, sweep, long = -d / 2 + (i + .5) * d / n, m.random.gauss(0, .10), m.random.uniform(.034, .041)
                x0 = side * (w / 2 - .001)
                for cord in (-1, 0, 1):
                    fan, rows = cord * m.random.uniform(.05, .10) + sweep, []
                    reach = long * m.random.uniform(.92, 1.05)
                    for k in range(5):
                        t = (0, .2, .4, .72, 1)[k]
                        half = (.0016, .0027, .0015, .0023, .0016)[k]
                        x, y = x0 + side * reach * t, y0 + cord * (.0006 if k < 3 else .0022) + reach * t * fan + .0008 * math.sin(5 * t + i)
                        high = (.0014, .0044, .0026, .0026, .0010)[k]
                        rows.append([bm.verts.new((x, y - half, .0004)), bm.verts.new((x, y, high)), bm.verts.new((x, y + half, .0004))])
                    for a, b in zip(rows, rows[1:]):
                        for e in (0, 1):
                            q = (a[e], b[e], b[e + 1], a[e + 1])
                            bm.faces.new(q if side > 0 else q[::-1])
            m.add(bm, "cloth", ("#cfc4ae", "#bdb29c")[shade], as_drawn=True)["lies"] = True


TALL = 2.5                                                 # the walls the layout stops short, up to the ceiling


@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    m.box("wall", "#d3cec3", (w, d, TALL), soft=0)
    along = w > d                                          # a skirting board on the side that faces the room
    if along:
        m.box("satin", "#f4f0e8", (w, .014, .09), (0, -d / 2 - .007, 0), .004, steps=2)
    else:
        m.box("satin", "#f4f0e8", (.014, d, .09), (w / 2 + .007, 0, 0), .004, steps=2)
    # What hangs on it: u along the wall in the plan's units, z up it in metres.
    middle = s["x"] if along else s["y"]

    def on_wall(material, colour, u, z, wide, high, thick, out=0.0, soft=.002):
        t = (u - middle) * U
        if along:
            m.box(material, colour, (wide, thick, high), (t, -d / 2 - out - thick / 2, z - high / 2), soft)
        else:
            m.box(material, colour, (thick, wide, high), (w / 2 + out + thick / 2, -t, z - high / 2), soft)

    def print_on(name, u, z, size, out, colour="#ffffff", lean=0.0):
        t = (u - middle) * U
        m.printed(name, size, (t, -d / 2 - out, z) if along else (w / 2 + out, -t, z), (FRONT if along else RIGHT) if not lean else ((math.pi / 2, lean, 0) if along else (math.pi / 2, lean, math.pi / 2)), colour)

    def framed(name, u, z, wide, high, wood):
        on_wall("timber", wood, u, z, wide + .036, high + .036, .022)
        on_wall("matte", "#f3efe6", u, z, wide, high, .001, .022, 0)
        print_on(name, u, z, (wide * .82, high * .82), .0236)

    def socket(u, z=.30):
        on_wall("satin", "#f2f1ec", u, z, .150, .088, .009, soft=.003)
        for k in (-1, 1):
            t = (u - middle) * U + k * .036
            spot = lambda x, up, out: (t + x, -d / 2 - out, z + up) if along else (w / 2 + out, -t + x, z + up)
            for r1, colour, out in ((.0215, "#cfcec8", .0092), (.0195, "#dddcd6", .0094)):
                m.flat("satin", colour, ring(r1, 1, 24), spot(0, 0, out), FRONT if along else RIGHT)
            for x in (-.0095, .0095):
                m.flat("matte", "#2a2b2e", ring(.0026, 1, 10), spot(x, 0, .0097), FRONT if along else RIGHT)
    if along:
        wide, high = .86, .56                              # a cork board over the work desk, with what must not be forgotten
        u, z = -760, 1.22
        on_wall("timber", "#dcc7a4", u, z, wide + .04, high + .04, .018)
        on_wall("board", "#c9a071", u, z, wide, high, .002, .017, 0)
        for name, x, y, size, colour, lean in (("month0", -.26, .10, (.27, .16), "#ffffff", 0), ("note1", .02, .15, (.09, .09), "#f0db78", .05), ("note3", .13, .13, (.09, .09), "#a8d9ec", -.06),
                                               ("note2", .05, .03, (.09, .09), "#f1b2be", -.03), ("post0", -.24, -.13, (.22, .11), "#f3ead4", .04), ("racer", .27, -.10, (.26, .18), "#ffffff", -.02),
                                               ("label", .02, -.14, (.17, .085), "#f3ead8", -.05), ("tissue", .30, .14, (.16, .10), "#ffffff", .03)):
            print_on(name, u + x / U, z + y, size, .0215, colour, lean)
            for pin in (("#b2332a", "#2f5f94", "#d9a441")[len(name) % 3],):
                on_wall("gloss", pin, u + x / U, z + y + size[1] * .42, .010, .010, .009, .021, .003)
        framed("arches", 150, 1.30, .40, .52, "#8a6440")
        for u in (-420, 420, 1250):
            socket(u)
    else:
        framed("racer", -560, 1.16, .58, .40, "#33302c")
        framed("arches", 150, 1.24, .38, .50, "#c79f6a")
        for u in (-640, 330, 900):
            socket(u)


@model("Skirting.right", "Skirting.front")
def skirting(m, s, w, d, h):
    """The two sides towards the player are glass doors, slid open and out of the picture: a sill with its rails, and the
    paved yard outside."""
    along = w > d
    long, deep, out = max(w, d) + (.3 if along else 0), .085, -1 if along else 1
    at = lambda far, z: (0, out * far, z) if along else (out * far, 0, z)
    size = lambda a, b, c: (a, b, c) if along else (b, a, c)
    m.box("satin", "#e9e6df", size(long, min(w, d), h), soft=.004, steps=2)
    m.box("satin", "#3b3e42", size(long, deep, .030), at(min(w, d) / 2 + deep / 2, 0), soft=.002)
    for k in (.022, .050):
        m.box("alloy", "#a9adb2", size(long, .005, .012), at(min(w, d) / 2 + k, .030), soft=.0012)
    m.box("ground", "#ffffff", size(long + 6, 3.2, .010), at(min(w, d) / 2 + deep + 1.6, -.055), soft=0)


@model("Laptop")
def laptop(m, s, w, d, h):
    m.box("alloy", "#c3c6cb", (w, d, h), soft=.0025, steps=2, corner=.016)
    deep = .56                                             # the keys lie in a dark well; the game draws them (office-render.ts)
    m.box("satin", "#1b1d21", (w - .030, d * deep, .0003), (0, d / 2 - .020 - d * deep / 2, h), 0, corner=.006)
    m.box("alloy", "#a4a8ae", (.150, d * .27, .0003), (0, -d / 2 + .014 + d * .135, h), 0, corner=.006)
    m.box("satin", "#15161a", (w * .72, .006, .004), (0, d / 2 - .006, h - .001), .001)
    for side in (-1, 1):
        m.box("satin", "#54575c", (.003, d * .42, .0002), (side * (w / 2 - .007), d * .12, h), 0)


@model("Notebook")
def notebook(m, s, w, d, h):
    """A fat one, bulging with what has been stuck in it: it stays where it is."""
    m.box("pages", "#f2ead8", (w - .010, d - .010, h - .007), (.002, 0, .0035), .002, corner=.010)
    for i, (z, c) in enumerate(((.16, "#d8c9a8"), (.30, "#cfc0a0"), (.44, "#d8c9a8"), (.61, "#cfc0a0"), (.77, "#d8c9a8"))):
        m.box("pages", c, (w - .0094, d - .0094, .0006), (.002, 0, h * z), 0, corner=.010)
    for z, y, c in ((.36, -.18, "#e0a83a"), (.52, .06, "#d9674a"), (.70, .24, "#4f9a63")):      # its tabs
        m.box("card", c, (.012, d * .13, .0012), (w / 2 + .001, d * y, h * z), .0004)
    for z in (0, h - .0035):
        m.box("card", toned("#2f4c86", .95, .1), (w, d, .0035), (0, 0, z), .0012, corner=.012)
    m.box("card", toned("#2f4c86", .95, .1), (.006, d - .004, h), (-w / 2 + .003, 0, 0), .0025, steps=2)
    m.box("cloth", "#1d2430", (.007, d + .001, h + .0012), (w * .36, 0, -.0002), .0008)


@model("Notebook label")
def label(m, s, w, d, h):
    m.box("card", "#efe6d2", (w, d, .0008), soft=.0002)
    m.printed("label", (w - .002, d - .002), (0, 0, .0011), colour="#f3ead8")


@model("Cradle post")
def post(m, s, w, d, h):
    """Only its rubber foot: the bars are drawn with the balls, by the game."""
    m.turned("satin", "#1b1c1f", [(0, 0), (w * 1.05, 0), (w * 1.2, .002), (w * 1.1, .006), (w * .5, .007)], sides=20)


@model("Work mouse")
def mouse(m, s, w, d, h):
    m.pebble("satin", "#e4e6e9", (w, d, h), square=.45)
    m.pebble("satin", "#9da2a9", (w * 1.01, d * 1.005, h * .30), square=.55)
    m.box("satin", "#83888f", (.0012, d * .42, .0015), (0, d * .26, h * .90), 0, turn=(-.16, 0, 0))
    m.rod("satin", "#2a2c30", (-.0035, d * .24, h * .88), (.0035, d * .24, h * .88), .0065, 16)


@model("Phone")
def phone(m, s, w, d, h):
    m.box("alloy", "#3a3d44", (w, d, h), soft=.0025, steps=2, corner=.011)
    m.box("glass", "#07080b", (w - .003, d - .003, .0004), (0, 0, h), 0, corner=.0095)
    m.box("satin", "#1d1f24", (.018, .005, .0002), (0, d / 2 - .010, h + .0004), 0, corner=.0024)
    m.box("alloy", "#54585f", (.0012, .018, .003), (w / 2 + .0002, d * .18, h * .4), .0004)


def pen(m, colour, a, b, radius=.0042, tip="#22252b"):
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    m.rod("gloss", colour, a, b, radius)
    m.turned("satin", tip, [(radius * .95, 0), (radius * .3, .011), (0, .013)], b, way.to_track_quat("Z", "Y").to_euler(), 12)


def pencil(m, colour, a, b, radius=.0036):
    a, b = Vector(a), Vector(b)
    turn = (b - a).normalized().to_track_quat("Z", "Y").to_euler()
    m.rod("satin", colour, a, b, radius, 6, .0002)
    m.turned("timber", "#e9c99a", [(radius, 0), (.0011, .013)], b, turn, 10)
    m.turned("satin", "#26262a", [(.0011, 0), (0, .004)], b + (b - a).normalized() * .013, turn, 8)


@model("Pen pot")
def pen_pot(m, s, w, d, h):
    r, wall = w / 2, .0035
    m.turned("gloss", "#2f6b52", [(0, 0), (r * .94, 0), (r, .004), (r, h - .001), (r - .001, h), (r - wall, h), (r - wall, .006), (0, .006)], sides=36)
    for i, (kind, colour, lean, turn, long) in enumerate(((pen, "#1f3f8f", .24, .4, .150), (pencil, "#e0a92e", .20, 1.7, .165), (pen, "#b8332b", .26, 2.9, .145),
                                                          (pencil, "#c4463a", .16, 4.0, .172), (pen, "#22252b", .22, 5.2, .150))):
        out = Vector((math.cos(turn), math.sin(turn), 0))
        foot, way = -out * r * .45 + Vector((0, 0, .008)), (out * lean + Vector((0, 0, 1))).normalized()
        kind(m, colour, foot, foot + way * long)


@model("Sticky notes")
def sticky(m, s, w, d, h):
    for i, (colour, share) in enumerate((("#f2d24b", .55), ("#f08fa9", .25), ("#9fd3e8", .20))):
        low = sum((.55, .25, .20)[:i]) * h
        m.box("pages", colour, (w, d, share * h - .0004), (.0012 * (i - 1), .001 * i, low), .0004)
    bm = bmesh.new()                                      # the top sheet has begun to curl
    rows = [[bm.verts.new((x * w / 2, (y / 4 - .5) * d, h + .0004 + .010 * max(0, (2 - y) / 2) ** 2)) for x in (-1, 1)] for y in range(5)]
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    bm.normal_update()
    top = m.add(bm, "pages", "#a8d9ec")
    if top.data.polygons[0].normal.z < 0:
        top.data.flip_normals()
    m.printed("note0", (w * .96, d * .72), (0, d * .13, h + .0008), colour="#a8d9ec")


@model("Stapler")
def stapler(m, s, w, d, h):
    m.box("satin", "#23252a", (w * .82, d, .008), soft=.003, steps=2, corner=.010)
    m.box("steel", "#cfd3d8", (w * .40, d * .86, .010), (0, .004, .012), .001)
    m.box("gloss", toned("#c8483c", .95), (w * .62, d * .96, .018), (0, .002, .023), .007, turn=(-.055, 0, 0), steps=3)
    m.box("satin", "#23252a", (w * .66, .030, .026), (0, d * .40, .006), .004, steps=2)


@model("Coffee mug")
def mug(m, s, w, d, h):
    r, wall = w / 2, .004
    m.turned("gloss", "#f0ebe1", [(0, 0), (r * .80, 0), (r * .92, .006), (r, .020), (r, h - .002), (r - .0015, h), (r - wall, h - .001), (r - wall, h * .80), (0, h * .80)], sides=40)
    m.turned("gloss", "#b0402f", [(r + .0003, h * .30), (r + .0003, h * .62)], sides=40)
    m.turned("liquid", "#2a1509", [(0, h * .80 + .0004), (r - wall, h * .80 + .0004)], sides=40)
    for i in range(8):
        a, b = (math.pi * (k / 8 - .5) for k in (i, i + 1))
        spot = lambda t: (r + .024 * math.cos(t) - .002, 0, h * .5 + .028 * math.sin(t))
        m.rod("gloss", "#f0ebe1", spot(a), spot(b), .0046, 10, .0001)


@model("Highlighter")
def highlighter(m, s, w, d, h):
    r = h / 2
    m.rod("satin", "#e7f04a", (-w / 2, 0, r), (w * .16, 0, r), r, 16)
    m.rod("plastic", "#22252a", (w * .16, 0, r), (w * .36, 0, r), r * .82, 16)
    m.rod("satin", "#d6e02c", (w * .36, 0, r), (w * .46, 0, r), r * .5, 12)
    m.box("satin", "#dbe53a", (w * .22, .004, .003), (-w * .36, 0, h - .001), .001)


@model("Desk organiser")
def organiser(m, s, w, d, h):
    wood, wall = "#e6c79c", .009
    for x in (-1, 1):
        m.box("timber", wood, (wall, d, h), (x * (w / 2 - wall / 2), 0, 0), .002)
    cuts = (-.5, -.22, .02, .30, .5)
    for k in cuts:
        m.box("timber", wood, (w - 2 * wall, wall, h * (1 if abs(k) == .5 else .94)), (0, k * d - math.copysign(wall / 2, k) * (abs(k) == .5), 0), .002)
    m.box("timber", toned(wood, .8), (w - .01, d - .01, .02), soft=0)
    inside = lambda i: ((cuts[i] + cuts[i + 1]) / 2 * d, (cuts[i + 1] - cuts[i]) * d - .02)
    y, long = inside(0)
    for i, colour in enumerate(("#c5483c", "#e2b23c", "#3f8f6b", "#3d6fa8", "#8a5a9a")):   # a card index: white cards behind coloured tabs
        back, lean = y - long * .46 + i * long * .19, .16
        for k in range(3):
            m.box("card", ("#f7f5ef", "#efece2", "#f4f1e8")[k], (w - .030, .0050, h - .032), (0, back + .0085 + k * .0056, .02), .0004, turn=(lean, 0, 0))
        m.box("card", colour, (w - .028, .0024, h - .030), (0, back + .0040, .02), .0004, turn=(lean, 0, 0))
        m.box("card", colour, ((w - .028) * .32, .0026, .012), ((i % 3 - 1) * (w - .028) * .32, back + .0040 + .010, h - .012), .0006, turn=(lean, 0, 0))
    y, long = inside(1)
    for i, colour in enumerate(("#1f3f8f", "#e0a92e", "#b8332b", "#2c2f36", "#3f8f6b")):
        x = -w * .26 + i * w * .13
        (pencil if i % 2 else pen)(m, colour, (x, y - long * .44, h * .50 + .004 * (i % 2)), (x * .8, y + long * .36, h * .54))
    m.box("timber", toned(wood, .7), (w - 2 * wall, long + .01, .004), (0, y, h * .44), 0)
    y, long = inside(2)
    for i, (colour, second) in enumerate((("#2f8f8a", "#f3efe4"), ("#d9583f", "#f3c9b8"), ("#e2b23c", "#7a5a1e"))):          # patterned tape, a roll of each colour
        at, r = ((-.013, .012, -.011)[i], y + (i - 1) * long * .335, h * .56), .0275
        m.turned("satin", colour, [(r * .70, 0), (r, 0), (r, .019), (r * .70, .019)], at, sides=32)
        for k in range(10):                                                # its stripes, seen on the edge of the roll
            a = k * 2 * math.pi / 10
            m.box("satin", second, (.0006, .0060, .0190), (at[0] + r * math.cos(a), at[1] + r * math.sin(a), at[2]), 0, turn=(0, 0, a))
        m.turned("matte", toned(colour, .82), [(r * .985, .0193), (r * .72, .0193)], at, sides=32)
        m.turned("matte", "#c9a878", [(r * .70, .0205), (r * .62, .0205), (r * .62, .001)], at, sides=28)
    m.box("timber", toned(wood, .7), (w - 2 * wall, long + .01, .004), (0, y, h * .54), 0)
    y, long = inside(3)
    side, low = min(w - .030, .078), h * .54
    for i, colour in enumerate(("#8fc4dd", "#ef8fa6", "#b9d36a", "#f2d24b")):       # one square pad in four colours
        m.box("card", colour, (side, side, .0092), (.0008 * (i % 2), y - long * .06, low + i * .0094), .0004, turn=(0, 0, .010 * (i - 1)))
    bm, top_ = bmesh.new(), low + .0378                                   # the top sheet has begun to curl
    rows = [[bm.verts.new((x * side / 2, y - long * .06 + (k / 5 - .5) * side, top_ + .013 * max(0, (2.4 - k) / 2.4) ** 2)) for x in (-1, 1)] for k in range(6)]
    for a, b_ in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b_[1], b_[0]))
    m.add(bm, "card", "#f6dc68", as_drawn=True)
    m.printed("note1", (side * .92, side * .56), (0, y + side * .14, top_ + .0004), colour="#f6dc68")
    m.box("timber", toned(wood, .7), (w - 2 * wall, long + .01, .004), (0, y, h * .52), 0)


@model("Ruler spring")
def spring(m, s, w, d, h):
    m.box("satin", "#2a2c31", (w, d, .010), soft=.002)
    for i in range(6):
        m.turned("steel", "#d5d9de", [(w * .30, 0), (w * .38, .002), (w * .30, .004)], (0, 0, .011 + i * .0055), sides=20)
    m.box("gloss", "#c0392d", (w * .9, d * .9, .008), (0, 0, h - .008), .003, steps=2)


@model("spill", "oil")
def puddle(m, s, *_):
    """Drawn a hair above the desk, with a raised edge that catches the light."""
    rough = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
    rim, n = [], len(rough)
    for i in range(n):                                     # a liquid's edge has no corners
        a, b, c, e = (rough[(i + k) % n] for k in (-1, 0, 1, 2))
        for t in (0, .25, .5, .75):
            rim.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    middle = sum(rim, Vector()) / len(rim)
    coffee = s["n"] == "oil"
    bm = bmesh.new()
    at = lambda share, up: [bm.verts.new(middle + (p - middle) * share + Vector((0, 0, up))) for p in rim]
    # Thin and pale at the rim, swelling to full depth over the outer third: that curve is what catches the sun.
    depth = [(1.0, .0002), (.985, .0010), (.95, .0019), (.89, .0026), (.80, .0030), (.66, .0032), (.35, .0032)]
    rings = [at(*step) for step in depth]
    for low, high in zip(rings, rings[1:]):
        for i in range(len(rim)):
            k = (i + 1) % len(rim)
            bm.faces.new((low[i], low[k], high[k], high[i]))
    bm.faces.new(rings[-1])
    m.at = Matrix()
    thin, deep = ((.42, .20, .07), (.17, .072, .026)) if coffee else ((.78, .80, .16), (.52, .62, .02))
    obj = m.add(bm, "spilt", deep)
    if not coffee:                                         # it was fizzy: froth along the rim, and a few bubbles on it
        froth = random.Random(4)
        for _ in range(54):
            p, far = rim[froth.randrange(len(rim))], froth.choice((.96, .93, .90, froth.uniform(.2, .9)))
            spot, r = middle + (p - middle) * far, froth.uniform(.0010, .0030)
            m.turned("gloss", (.93, .95, .62), [(r, .0024), (r * .8, .0024 + r * .5), (0, .0024 + r * .8)], (spot.x, spot.y, middle.z), sides=9)
    if sum(p.normal.z * p.area for p in obj.data.polygons) < 0:
        obj.data.flip_normals()
    tint, reach = obj.data.color_attributes["Tint"].data, max((p - middle).length for p in rim)
    for loop in obj.data.loops:
        p = obj.data.vertices[loop.vertex_index].co
        share = min(1, max(0, (p.z - middle.z - .0002) / .0026)) ** 1.5
        tint[loop.index].color = (*linear([a + (b - a) * share for a, b in zip(thin, deep)]), 1)
    # Where the swollen rim turns towards the window it carries a bright line, thickest in the middle. Without it a wet
    # thing looks like coloured film.
    n, sun = len(rim), Vector((*track["toSun"][:2], 0)).normalized()
    sun.y = -sun.y
    facing = [max(0, ((p - middle).normalized()).dot(sun) - .15) / .85 for p in rim]
    for i in range(n):
        k = (i + 1) % n
        if facing[i] > 0 and facing[k] > 0:
            line = lambda j, e: middle + (rim[j] - middle) * (.905 + e * .022 * facing[j]) + Vector((0, 0, .0034))
            m.sheet("glint", "#ffffff", [line(i, -1), line(k, -1), line(k, 1), line(i, 1)])
    pick = random.Random(7 if coffee else 3)
    for _ in range(7):                                     # and the drops that got away
        a, r = pick.uniform(0, 6.28), pick.uniform(.0016, .0052)
        spot = middle + Vector((math.cos(a), math.sin(a), 0)) * reach * pick.uniform(1.04, 1.32)
        m.turned("spilt", thin if r < .003 else [(a + b) / 2 for a, b in zip(thin, deep)], [(r, .0001), (r * .9, r * .16), (r * .6, r * .28), (0, r * .34)], (spot.x, spot.y, middle.z), sides=16)


@model("Drawer")
def drawer(m, s, w, d, h):
    m.box("timber", "#efe3cf", (w, d, h), soft=.001)


@model("Drawer side")
def drawer_side(m, s, w, d, h):
    m.box("timber", "#e6d6bc", (w, d, h), soft=.002)


@model("Drawer front")
def drawer_front(m, s, w, d, h):
    m.box("walnut", "#dcd6d2", (w, d, h), soft=.004, steps=2)
    m.box("chrome", "#dfe3e8", (.14, .010, .010), (0, -d / 2 - .012, h * .55), .003, steps=2)
    for x in (-.06, .06):
        m.box("chrome", "#dfe3e8", (.008, .014, .008), (x, -d / 2 - .005, h * .55), .001)


@model("Hanging files")
def files(m, s, w, d, h):
    tabs = ("#d9573f", "#e5b63f", "#4b86bd", "#f2efe6")
    n = max(3, int(w / .010))
    for i in range(n):
        m.box("card", toned("#6f8f5e", 1 + .05 * (i % 2)), (.0035, d, h - .012 - .003 * (i % 2)), (-w / 2 + (i + .5) * w / n, 0, 0), .0008)
        for k in range(3):
            m.box("gloss", tabs[(i + k) % 4], (.002, .050, .012), (-w / 2 + (i + .5) * w / n, -d * .36 + (k * 1.1 + i * .37) % 3 * d * .27, h - .014), .0006)


@model("Tape dispenser")
def dispenser(m, s, w, d, h):
    m.box("satin", "#2f5f94", (w, d, h * .42), soft=.008, steps=3, corner=.014)
    m.box("satin", "#2f5f94", (w * .5, d, h * .45), (-w * .16, 0, h * .36), .010, steps=3)
    m.turned("gloss", "#e9e4d2", [(.012, 0), (.030, 0), (.030, .022), (.012, .022)], (-w * .14, .011, h * .62), (math.pi / 2, 0, 0), 28)
    m.box("steel", "#d9dde2", (.003, d * .5, .012), (w * .46, 0, h * .40), .0005)


@model("ramp")
def ramp(m, s, *_):
    top = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
    colour = s["c"]
    material, tint, thick = {"#d9564a": ("card", "#7f3a36", .0035), "#aeb6bd": ("satin", "#2f5d50", .004), "#e36f4a": ("card", "#efe2c4", .003),
                             "#d6a868": ("timber", "#fff3e2", .018), "#d9b44a": ("timber", "#f6e0bd", .009)}.get(colour, ("card", colour, .003))
    m.at = Matrix()
    way, across = (top[1] - top[0]), (top[3] - top[0])
    up = way.cross(across).normalized()
    if up.z < 0:
        up = -up

    def slab(material, tint, a, b, low, high, soft=.0012):
        """A piece of the board: a and b are shares along and across it, low and high heights above its top."""
        corner = lambda u, v, h: top[0] + way * u + across * v + up * h
        bm = bmesh.new()
        v = [bm.verts.new(corner(u, w, h)) for h in (low, high) for u, w in ((a[0], b[0]), (a[1], b[0]), (a[1], b[1]), (a[0], b[1]))]
        for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new([v[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if soft:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(soft, (high - low) * .3), segments=1, affect="EDGES")
        m.add(bm, material, tint)

    front = next(desk["y"] + desk["halfY"] for desk in shapes if desk["n"] == "Work desk") * U
    desk_z = next(desk["z1"] for desk in shapes if desk["n"] == "Work desk") * U
    if colour == "#d9b44a":
        # A shelf board leant against the desk at an angle: sawn off along the desk's edge, and the join taped over, so that
        # what is left of the step is a slope of tape.
        slab(material, tint, (0, 1), (0, 1), -thick, 0)
        board = bpy.data.objects[m.names[-1]]
        bm = bmesh.new()
        bm.from_mesh(board.data)
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, -front - .0005, 0), plane_no=(0, 1, 0), clear_outer=True)
        bm.to_mesh(board.data)
        bm.free()
        height = lambda x, y: top[0].z - (up.x * (x - top[0].x) + up.y * (y - top[0].y)) / up.z
        slope = across.y / across.x
        ends = []
        for base in (top[0], top[3]):                      # where the board's two long sides meet the desk's edge
            t = (-front - base.y) / way.y
            ends.append(base + way * t)
        bm = bmesh.new()
        rows, n = [], 14
        for back in (.060, .030, .0015, -.007, -.030):
            row = []
            for k in range(n + 1):
                x, y = ends[0].x + (ends[1].x - ends[0].x) * k / n, -front - back
                x += way.x / way.y * -back if back > 0 else 0
                board_z = height(x, y) + .0020
                rise = max(0, desk_z + .0020 - height(x + way.x / way.y * back, -front) - .0020)
                z = board_z + rise * (1 - back / .060) if back > 0 else desk_z + (.0020 if back > -.01 else .0006)
                row.append(bm.verts.new((x, y + .0003 * math.sin(k * 2.1 + back * 90) * (back in (.060, -.030)), z)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for k in range(n):
                f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
                f.normal_update()
                if f.normal.z < 0:
                    f.normal_flip()
        m.add(bm, "cloth", "#3a3c40", as_drawn=True)
    else:
        slab(material, tint, (0, 1), (0, 1), -thick, 0)
    if colour == "#d9564a":                                # a folder: papers peep out, a tab, a crease down the spine
        slab("pages", "#f6f1e6", (.03, .985), (.03, 1.012), -thick - .0018, -thick, 0)
        slab(material, toned(tint, .93), (0, 1), (0, .985), -thick - .0045, -thick - .002)
        slab(material, tint, (.62, .84), (.99, 1.055), -thick, -.0002)
        slab("satin", toned(tint, .72), (0, 1), (.052, .056), 0, .0002, 0)
        x0, y0, x1, y1 = PRINT["folder"]
        long, tall = .30, .30 * way.length / 4.2 / across.length
        m.sheet("print", "#ffffff", [top[0] + way * u + across * v + up * .0004 for u, v in ((.10, .92), (.10 + long, .92), (.10 + long, .92 - tall), (.10, .92 - tall))],
                uvs=((x0, y0), (x1, y0), (x1, y1), (x0, y1)))
    elif colour in ("#aeb6bd", "#e36f4a"):                 # a cutting mat on a stiff board, and a poster on its own
        name = "mat" if colour == "#aeb6bd" else "poster"
        x0, y0, x1, y1 = PRINT[name]
        corner = lambda u, v: top[0] + way * u + across * v + up * .0003
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        places = ((.004, .008), (.996, .008), (.996, .992), (.004, .992))
        f = bm.faces.new([bm.verts.new(corner(u, v)) for u, v in places])
        # Seen from above, going up the page has to be anticlockwise from going along it.
        flip = way.cross(across).z < 0
        for loop, (u, v) in zip(f.loops, places):
            v = 1 - v if flip else v
            loop[layer].uv = (x0 + (x1 - x0) * u, y0 + (y1 - y0) * v)
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        m.add(bm, "print", "#ffffff", own_uv=True, as_drawn=True)


# ------------------------------------------------------------------ the gaming desk


track_fan, track_paper = data["hazards"]["fan"], data["hazards"]["paper"]


@model("Gaming PC")
def gaming_pc(m, s, w, d, h):
    """A tower whose three front fans blow over the keyboard. The game draws the blades (office-render.ts)."""
    m.box("satin", "#1d1f23", (w, d, h), soft=.005, steps=2, corner=.010)
    face = -d / 2
    m.box("matte", "#0b0c0e", (w - .036, .0010, h - .06), (0, face, .03), 0)                        # the dark mesh front
    for x in (-1, 1):
        m.box("alloy", "#8d929a", (.005, .004, h - .05), (x * (w / 2 - .014), face - .001, .025), .001)
    for i in range(int((h - .36) / .022)):                                                         # intake slats low down
        m.box("satin", "#2c2f35", (w - .05, .005, .010), (0, face - .001, .05 + i * .022), .001)
    hub = track_fan_height()
    for x in (-.1431, 0, .1431):
        m.box("satin", "#24262b", (.140, .003, .140), (x, face - .0005, hub - .070), .001, corner=0)
        m.turned("matte", "#08090b", [(0, 0), (.0655, 0)], (x, face - .0022, hub), FRONT, 32)
        m.turned("satin", "#34373e", [(.0690, 0), (.0685, .008), (.0665, .010), (.0650, .008), (.0650, 0)], (x, face - .002, hub), FRONT, 36)
        for cx in (-1, 1):
            for cy in (-1, 1):
                m.turned("steel", "#b9bec6", [(.0034, 0), (.0028, .001), (0, .001)], (x + cx * .062, face - .0022, hub + cy * .062), FRONT, 10)
    m.text("alloy", "#c9cdd3", "VORTEX", .010, (0, face - .0022, h - .022), FRONT)
    # The top: a dust filter with slots, and the button and sockets by the front edge.
    m.box("matte", "#0c0d0f", (w - .10, d * .56, .0004), (-.02, d * .10, h), 0)
    for i in range(27):
        m.box("satin", "#2b2e34", (.0045, d * .56, .0016), (-.02 - (w - .11) / 2 + i * (w - .11) / 26, d * .10, h), 0)
    m.turned("alloy", "#c4c8ce", [(.0085, 0), (.0085, .002), (.0075, .0028), (0, .0028)], (w * .40, -d * .32, h), sides=24)
    for i in range(3):
        m.box("alloy", "#80858d", (.016, .008, .0008), (w * (.30 - .055 * i), -d * .33, h), 0)
        m.box("matte", "#1b57a8" if i else "#0a0a0b", (.0125, .0048, .0002), (w * (.30 - .055 * i), -d * .33, h + .0008), 0)
    # A glass side, with what glows inside showing dimly.
    m.box("glass", "#0a0c10", (.0008, d - .022, h * .80), (w / 2, 0, h * .16), 0)
    m.box("satin", "#30343c", (.0006, d * .60, .035), (w / 2 + .0006, 0, h * .60), 0)
    m.box("alloy", "#9aa0aa", (.0006, d * .30, .080), (w / 2 + .0006, 0, h * .74), 0)


def track_fan_height():
    return (track_fan["z"] + 80) * U


@model("Monitor")
def monitor(m, s, w, d, h):
    m.box("satin", "#1a1b1f", (w, d * .45, h), (0, -d * .275, 0), .003, steps=2, corner=0)
    m.box("satin", "#25272c", (w * .62, d * .55, h * .62), (0, d * .20, h * .16), .006, steps=2)
    m.box("satin", "#2b2d33", (w - .004, .0010, .013), (0, -d / 2, .001), 0)
    m.text("alloy", "#c9cdd3", "APEX 27", .0055, (0, -d / 2 - .0008, .0075), FRONT)
    m.box("gloss", "#e8f4ff", (.007, .0006, .0018), (w * .46, -d / 2 - .0006, .0065), 0)
    # A webcam sits on the top edge.
    m.box("satin", BLACK, (.074, .024, .022), (0, -.002, h), .006, steps=3)
    m.turned("glass", "#05060a", [(.0072, 0), (.0066, .0016), (0, .0020)], (0, -.014, h + .011), FRONT, 20)
    m.box("satin", "#54585f", (.030, .0004, .0012), (0, -.0142, h + .0185), 0)


@model("Monitor picture")
def monitor_glass(m, s, w, d, h):
    """Black glass: the game draws the picture just in front of it (src/office/monitor.ts)."""
    m.box("glass", "#07080b", (w, d, h), soft=0)


@model("Monitor stand")
def monitor_stand(m, s, w, d, h):
    m.box("alloy", "#3c3f46", (w, d, .009), soft=.002, steps=2, corner=.012)
    m.box("satin", "#1c1d21", (.056, .024, h + .03), (0, d * .22, .008), .005, steps=3)
    m.turned("matte", BLACK, [(.010, 0), (.010, .0008), (0, .0008)], (0, .012, h * .62), FRONT, 20)


def rounded(w, d, r, n=4):
    """The corners of a rounded rectangle, anticlockwise."""
    r = min(r, w / 2 - 1e-5, d / 2 - 1e-5)
    return [(cx * (w / 2 - r) + r * math.cos((q + k / n) * math.pi / 2), cy * (d / 2 - r) + r * math.sin((q + k / n) * math.pi / 2))
            for q, (cx, cy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for k in range(n + 1)]


def lofted(m, material, colour, rings, closed=True):
    """A skin over outlines that all have as many corners, each at its own height: [(corners, height)], from the outside in."""
    bm = bmesh.new()
    rows = [[bm.verts.new((x, y, z)) for x, y in line] for line, z in rings]
    for low, high in zip(rows, rows[1:]):
        for i in range(len(low)):
            k = (i + 1) % len(low)
            bm.faces.new((low[i], low[k], high[k], high[i]))
    if closed:
        bm.faces.new(rows[-1])
    bm.normal_update()
    return m.add(bm, material, colour, as_drawn=True)


@model("Gaming keyboard")
def keyboard(m, s, w, d, h):
    """Its case: a bead-blasted frame round a dark well. The light in the well, and the letters it shines through, are the game's."""
    floor, rim, r = .008, .0112, .014
    plate = .0128                                       # above the desk it half lies on
    m.box("satin", "#131417", (w - .004, d - .004, plate), soft=0, corner=.012)
    line = lambda inset, radius: rounded(w - 2 * inset, d - 2 * inset, radius)
    lofted(m, "plastic", "#3a3d44", [(line(.0016, r), 0), (line(0, r), .0016), (line(0, r), h - .0022), (line(.0022, r - .002), h), (line(rim - .0010, .005), h), (line(rim, .004), h - .001), (line(rim, .004), floor)], closed=False)
    lofted(m, "alloy", "#b9bec6", [(line(-.0001, r), h - .0026), (line(.0020, r - .002), h - .0001), (line(.0026, r - .0024), h + .0001)], closed=False)       # its polished edge
    # The volume knob, knurled.
    pitch = (w - .024) / 16
    x, y = w / 2 - .012 - pitch / 2, d / 2 - .012 - (d - .024) / 6.2 / 2
    m.turned("satin", "#0d0e10", [(.0168, 0), (.0160, .0012), (.0150, .0012)], (x, y, floor), sides=32)
    n, knurls = 44, bmesh.new()
    rows = []
    for rad, z, cut in ((.0148, .0010, 0), (.0148, .0050, .0006), (.0148, .0185, .0006), (.0140, .0200, 0), (.0118, .0200, 0), (.0108, .0192, 0)):
        rows.append([knurls.verts.new(((rad - cut * (i % 2)) * math.cos(i * 2 * math.pi / n), (rad - cut * (i % 2)) * math.sin(i * 2 * math.pi / n), z)) for i in range(n)])
    for low, high in zip(rows, rows[1:]):
        for i in range(n):
            knurls.faces.new((low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]))
    knurls.faces.new(rows[-1])
    m.add(knurls, "alloy", "#8d929b", (x, y, floor), as_drawn=True)
    m.box("satin", "#e8e6e0", (.0011, .0050, .0003), (x, y + .0066, floor + .0191), 0, turn=(0, 0, -.5))
    m.text("satin", "#9a9fa8", "VORTEX 82", .0052, (-w / 2 + .046, -d / 2 + rim * .52, h + .0003))
    # Its cable: a braided one with a metal plug, hanging down behind.
    back = d / 2
    m.box("satin", "#17181b", (.022, .012, .010), (-w * .24, back + .004, .003), .002, steps=2)
    m.rod("alloy", "#a9aeb6", (-w * .24, back + .009, .008), (-w * .24, back + .034, .008), .0062, 16)
    line = [(-w * .24, back + .033, .008), (-w * .24 + .002, back + .055, .006), (-w * .24 + .010, back + .078, -.012), (-w * .24 + .020, back + .092, -.050), (-w * .24 + .024, back + .098, -.110), (-w * .24 + .024, back + .100, -.200)]
    m.hose("cloth", "#5a2a22", curved([Vector(p) for p in line], 4), .0042, sides=10)


RED_KEYS = ("ESC", "W", "A", "S", "D")
PLAIN_KEYS = tuple("`1234567890-=QWERTYUIOP[]\\ASDFGHJKL;'ZXCVBNM,./") + ("SPACE",)


@model("Key")
def key(m, s, w, d, h):
    """A moulded cap: its sides draw in as they rise, and its top is dished to the fingertip. What it says is lit from beneath,
    so the game draws that (src/office/gaming-keys.ts)."""
    says = s["says"]
    colour = toned("#7e3024" if says in RED_KEYS else "#363941" if says in PLAIN_KEYS else "#23252b", m.random.uniform(.94, 1.06))
    ring_at = lambda side, front, r, z, back=0: ([(x, y + back) for x, y in rounded(w - 2 * side, d - 2 * front, r, 2)], z)
    dish = -.0012 if says == "SPACE" else .0013                                                    # the long one is domed instead
    lofted(m, "plastic", colour, [ring_at(0, 0, .0030, 0), ring_at(.0006, .0005, .0034, h * .30), ring_at(.0022, .0018, .0042, h * .72, .0004), ring_at(.0034, .0028, .0050, h * .925, .0007),
                                  ring_at(.0048, .0040, .0050, h, .0008), ring_at(.0080, .0070, .0046, h - dish * .55, .0008), ring_at(.0115, .0110, .0030, h - dish, .0008)])
    if says in "FJ":
        m.box("plastic", colour, (.0075, .0012, .0010), (0, -d * .22, h - dish * .8), .0004)


@model("Camera")
def camera(m, s, w, d, h):
    """An old-fashioned camera standing on its foot, its lens towards the road: silver top, black hide, engraved dials."""
    deep, body = .043, .060                                        # its body from back to front, and up to the silver
    back = -w / 2
    mid = back + deep / 2
    with m.moved((mid, 0, 0)):
        lofted(m, "alloy", "#aeb2b8", [(rounded(deep - .002, d - .002, .017, 6), 0), (rounded(deep, d, .018, 6), .0012), (rounded(deep, d, .018, 6), .0100)], closed=False)
        lofted(m, "cloth", s["c"], [(rounded(deep + .0010, d + .0010, .0185, 6), .0098), (rounded(deep + .0012, d + .0012, .0186, 6), .0106), (rounded(deep + .0012, d + .0012, .0186, 6), body - .0014), (rounded(deep + .0010, d + .0010, .0185, 6), body - .0006)], closed=False)
        lofted(m, "alloy", "#b9bdc3", [(rounded(deep, d, .018, 6), body - .001), (rounded(deep, d, .018, 6), body + .0052), (rounded(deep - .0012, d - .0012, .0174, 6), body + .0068), (rounded(deep - .0034, d - .0034, .0164, 6), body + .0074)])
    top = body + .0074
    # The prism's hump over the lens, with the shoe a flash slides into.
    m.box("alloy", "#b4b8be", (deep - .004, .050, h - top - .0016), (mid, 0, top - .0006), .0042, steps=3, corner=.008)
    m.box("satin", "#1b1d21", (.021, .0215, .0010), (mid - .004, 0, h - .0024), .0002)
    for side in (-1, 1):
        m.box("alloy", "#8b9097", (.021, .0026, .0022), (mid - .004, side * .0098, h - .0022), .0003)
    m.box("satin", "#141518", (.0050, .030, .016), (back - .0008, 0, body - .006), .0022, steps=2)                   # the eyepiece
    # Dials: a deep knurled edge, a black face, white marks round it.
    def dial(y, x, r, high, marks, face="#1c1e22"):
        n = 36
        m.turned("alloy", "#8f949b", [(r + .0010, 0), (r + .0010, .0010), (r, .0012)], (x, y, top), sides=n)
        m.turned("alloy", "#a5a9af", [(r, .0010), (r, high - .0008), (r - .0010, high)], (x, y, top), sides=n)
        for i in range(n // 2):
            a = i * 4 * math.pi / n
            m.box("alloy", "#797e86", (.0008, .0009, high - .0026), (x + r * math.cos(a), y + r * math.sin(a), top + .0014), 0, turn=(0, 0, a))
        m.turned("satin", face, [(r - .0010, high), (r - .0018, high + .0003), (0, high + .0003)], (x, y, top), sides=n)
        for i in range(marks):
            a = i * 2 * math.pi / marks
            m.box("satin", "#e6e4dc" if i else "#d2452f", (.0022, .0007, .0002), (x + (r - .0036) * math.cos(a), y + (r - .0036) * math.sin(a), top + high + .0003), 0, turn=(0, 0, a))
    dial(.046, mid - .002, .0125, .0080, 12)
    dial(.0705, mid - .003, .0085, .0060, 8)
    dial(-.050, mid - .002, .0130, .0062, 10, "#23262b")
    m.turned("alloy", "#c9ccd0", [(.0060, 0), (.0056, .0040), (.0044, .0048), (.0030, .0044), (0, .0040)], (mid + .0125, .062, top), sides=24)       # the button
    # The rewind crank on the far dial, folded flat.
    m.box("alloy", "#d3d6da", (.0036, .0190, .0014), (mid - .002, -.0520, top + .0068), .0005, turn=(0, 0, .5))
    m.turned("alloy", "#d9dbde", [(.0024, 0), (.0022, .0040), (0, .0046)], (mid + .0015, -.0590, top + .0080), sides=14)
    # The lens: rings of different grips, the marks on them, and deep coated glass.
    front, turn = back + deep, (0, math.pi / 2, 0)
    long, axis = w - deep, .0345
    at = (front, 0, axis)
    m.turned("alloy", "#a9adb3", [(.0310, -.0005), (.0310, .0036), (.0296, .0044)], at, turn, 48)
    m.turned("satin", "#191b1f", [(.0290, .0040), (.0290, .0110), (.0300, .0116), (.0300, long * .62), (.0288, long * .64), (.0288, long - .0050), (.0280, long - .0012), (.0262, long), (.0248, long - .0012), (.0225, long - .0110)], at, turn, 48)
    for i in range(30):
        a = i * 2 * math.pi / 30
        m.box("matte", "#0f1013", (long * .62 - .0140, .0026, .0011), (front + .0128 + (long * .62 - .0140) / 2, .0300 * math.sin(a), axis + .0300 * math.cos(a) - .0004), 0, turn=(-a, 0, 0))
    for i in range(7):
        a = (i - 3) * .24
        m.box("satin", "#d2452f" if i == 3 else "#e6e4dc", (.0032, .0008, .0002), (front + .0075, .0291 * math.sin(a), axis + .0291 * math.cos(a)), 0, turn=(-a, 0, 0))
    m.turned("glass", "#10141f", [(.0226, long - .0110), (.0150, long - .0082), (.0080, long - .0070), (0, long - .0066)], at, turn, 40)
    # The lugs a strap would hang from.
    for side in (-1, 1):
        m.turned("alloy", "#d3d6da", [(.0030, 0), (.0030, .0024), (0, .0030)], (mid, side * d / 2, body - .008), (-side * math.pi / 2, 0, 0), 14)


@model("Portable speaker")
def portable_speaker(m, s, w, d, h):
    """A loudspeaker to carry about: a drum in woven cloth lying on a rubber foot, its buttons along the top."""
    r, long = h / 2, d / 2
    up = r + .0008
    end = long - .017
    tube = [(-end + .0, r - .0010), (-end * .5, r - .0004), (0, r - .0002), (end * .5, r - .0004), (end, r - .0010)]
    with m.moved((0, 0, up)):
        m.turned("cloth", s["c"], [(rad, y) for y, rad in tube], (0, 0, 0), (-math.pi / 2, 0, 0), 44)
        for side in (-1, 1):
            turn = (-side * math.pi / 2, 0, 0)
            m.turned("satin", "#1e2023", [(r - .0008, end - .0004), (r + .0006, end + .0016), (r + .0006, end + .0085), (r - .0012, end + .0135), (r - .0060, end + .0165), (r - .0085, end + .0150)], (0, 0, 0), turn, 44)
            m.turned("matte", "#141518", [(r - .0085, end + .0150), (r - .0120, end + .0105), (r - .0170, end + .0125), (r - .0190, end + .0135)], (0, 0, 0), turn, 36)       # what the low notes come from
            m.turned("alloy", "#9ba0a8", [(r - .0190, end + .0135), (r - .0205, end + .0142), (0, end + .0142)], (0, 0, 0), turn, 32)
    m.box("satin", "#1e2023", (.030, d - .046, .010), (0, 0, 0), .002, steps=2)
    # The strip of buttons, set into the cloth where the light catches it.
    m.box("satin", "#25272b", (.021, .112, .0044), (0, 0, h - .0032), .0016, steps=2, corner=.0098)
    for i, y in enumerate((-.042, -.014, .014, .042)):
        m.turned("satin", "#303338", [(.0076, 0), (.0072, .0009), (.0052, .0006), (0, .0005)], (0, y, h + .0011), sides=24)
        ink, z = "#d9dbd6", h + .0021
        if i == 0:
            m.box("satin", ink, (.0062, .0013, .0002), (0, y, z), 0)
        elif i == 1:
            m.flat("satin", ink, [(-.0024, -.0031), (.0034, 0), (-.0024, .0031)], (0, y, z))
        elif i == 2:
            m.box("satin", ink, (.0062, .0013, .0002), (0, y, z), 0)
            m.box("satin", ink, (.0013, .0062, .0002), (0, y, z), 0)
        else:
            m.flat("satin", ink, ring(.0030, 1.0, 14), (0, y, z))
    for k in range(4):
        m.box("gloss", "#e9f6ff" if k < 3 else "#565b62", (.0013, .0013, .0002), (.0082, -.066 + k * .0034, h - .0034 + .0016), 0)
    # A woven label on the side the driver sees, and a cord to hang it by.
    m.box("satin", "#1b1d20", (.0006, .034, .0125), (r - .0004, -long * .34, up + .000), .0002)
    m.text("satin", "#e4e2da", "OTTO", .0068, (r + .0004, -long * .34, up + .0063), RIGHT)
    loop = [(.004, long - .006, .012), (.012, long + .010, .0040), (.018, long + .030, .0022), (.006, long + .042, .0022), (-.010, long + .034, .0022), (-.010, long + .014, .0036), (-.004, long - .004, .010)]
    m.hose("cloth", "#2d3a33", curved([Vector(p) for p in loop], 5), .0019, sides=7)


CASE_ART = ("#c9c4b8", "#8f3a30", "#2c3e55", "#d0a14a", "#3f5a4a", "#191a1e", "#5b4a6b", "#b46a3c", "#e4e0d6", "#30566e")
TITLES = ("DRIFT KINGS", "NIGHT CIRCUIT", "STARFALL", "RALLY 7", "IRON VALLEY", "GOAL! 26", "DEEP ORBIT", "LAST LANTERN", "TURBO CLUB", "HOLLOW KEEP",
          "SKYLINE", "FROSTBOUND", "PIXEL FARM", "APEX LEGACY")


@model("Game cases")
def game_cases(m, s, w, d, h):
    """A row of console games on edge, their spines to the player; the shorter row is comics."""
    if w < .4:
        return comics(m, w, d, h)
    n = round(w / .0155)
    step = w / n
    shells = [c for c, many in (("#2b4a86", .36), ("#d9dce0", .16), ("#2f7a4a", .22), ("#1d1f24", .12), ("#b5332c", 1)) for _ in range(math.ceil(many * n))]    # a colour for each machine
    for i in range(n):
        x, tall, back = (i + .5) * step - w / 2, h - (.0025 if i % 5 == 3 else 0), .003 * (m.random.random() if 0 < i < n - 1 else 0)
        colour, shell = CASE_ART[(i * 7 + n) % len(CASE_ART)], shells[i]
        m.box("plastic", toned(shell, m.random.uniform(.92, 1.08)), (step - .0008, d - back, tall), (x, back / 2, 0), .0014)
        face = -d / 2 + back
        m.box("card", colour, (step - .0036, .0004, tall - .012), (x, face - .0002, .004), 0)
        m.box("satin", "#16181c", (step - .0036, .0004, .010), (x, face - .0005, tall - .020), 0)
        ink = "#f4f1ea" if sum(linear(colour)) < 1 else "#1d1e22"
        if i % 3:                                                                                    # two titles in three are only a bar: too small to read
            m.box("satin", ink, (.0050, .0002, tall * (.30 + .05 * (i % 4))), (x, face - .0006, tall * .24), 0)
        else:
            m.text("satin", ink, TITLES[(i * 5 + n) % len(TITLES)], .0062, (x, face - .0007, tall * .44), (math.pi / 2, math.pi / 2, 0), wide=tall * .66)
        m.box("satin", toned(shell, .55), (.0006, d - back - .006, .0002), (x, back / 2, tall), 0)          # where the case opens
    # The far end's cover shows from the road.
    at = (w / 2 - .0002, 0, h * .06)
    m.box("card", "#30566e", (.0006, d - .010, h * .82), at, 0)


def comics(m, w, d, h):
    """Paperback volumes, thick and thin, not quite level."""
    x, i, colours = -w / 2, 0, ("#ddd6c6", "#a5483a", "#ddd6c6", "#2d3138", "#d0a24c", "#456b7d", "#e6e1d5", "#5d7a5c")
    while w / 2 - x > .004:
        thick = m.random.uniform(.013, .030)
        if w / 2 - x - thick < .013:
            thick = w / 2 - x
        tall, back = h - .012 * m.random.random() * (i % 3 > 0), .008 * m.random.random() * (i % 2)
        cover, mid, face = colours[i % len(colours)], x + thick / 2, -d / 2 + back
        m.box("pages", "#efe6d0", (thick - .0024, d - back - .003, tall - .002), (mid, back / 2 + .001, 0), 0)
        for side in (-1, 1):
            m.box("card", cover, (.0010, d - back, tall), (mid + side * (thick / 2 - .0007), back / 2, 0), 0)
        m.box("card", cover, (thick - .0006, .0012, tall), (mid, face + .0006, 0), .0004)
        ink = "#f4f0e6" if sum(linear(cover)) < 1 else "#8f2f28"
        m.text("satin", ink, ("KAZE", "MOON DOG", "RONIN", "ORBIT", "IRON FOX", "HANA")[i % 6], min(.010, thick * .5), (mid, face - .0002, tall * .58), (math.pi / 2, math.pi / 2, 0), wide=tall * .55)
        m.text("satin", ink, str(i + 1), min(.011, thick * .55), (mid, face - .0002, tall * .14), FRONT, wide=thick * .7)
        x, i = x + thick, i + 1


@model("Energy drink")
def energy_drink(m, s, w, d, h):
    r = w / 2
    m.turned("alloy", "#c9cdd3", [(r * .74, 0), (r * .78, .002), (r * .98, .010), (r, .014)], sides=32)
    m.turned("alloy", "#1c1e22", [(r, .014), (r, h - .020)], sides=32)
    m.turned("alloy", "#b7d334", [(r + .0002, h * .20), (r + .0002, h * .27)], sides=32)
    m.turned("alloy", "#b7d334", [(r + .0002, h * .74), (r + .0002, h * .77)], sides=32)
    m.turned("alloy", "#cfd3d8", [(r, h - .020), (r * .99, h - .017), (r * .84, h - .004), (r * .86, h - .001), (r * .83, h), (r * .80, h - .001), (r * .78, h - .006), (0, h - .006)], sides=32)
    m.flat("satin", "#1a1b1d", ring(.0075, 1.25, 14), (0, -r * .36, h - .0057))                      # its opening, and the ring pull
    m.flat("steel", "#e4e7ea", ring(.0070, .75, 14), (0, r * .10, h - .0050))
    m.flat("satin", "#75797f", ring(.0036, .9, 12), (0, r * .20, h - .0047))
    bolt = ((.002, .020), (-.009, -.002), (-.001, -.002), (-.004, -.020), (.009, .004), (.001, .004))
    for turn in (0, .9, 1.8):                                                                         # a bolt, on the sides the driver sees
        a = turn - math.pi / 2
        m.flat("satin", "#d9ef5a", [(x * .9, y * 1.1) for x, y in bolt], ((r + .0016) * math.cos(a), (r + .0016) * math.sin(a), h * .50), (math.pi / 2, 0, turn))


def cone(m, r, at, turn=FRONT, colour="#2a2c31", cap="#3b3e45"):
    """A loudspeaker's driver, let into a panel."""
    m.turned("alloy", "#7d828a", [(r * 1.16, 0), (r * 1.14, .002), (r * 1.02, .0026), (r, .001)], at, turn, 32)
    m.turned("matte", "#101114", [(r, .001), (r * .95, .0034), (r * .86, .0010)], at, turn, 32)
    m.turned("matte", colour, [(r * .86, .0010), (r * .36, -.004 + .0046), (r * .34, .0008), (r * .20, .0040), (0, .0052)], at, turn, 32)
    m.turned("satin", cap, [(r * .33, .0010), (r * .20, .0044), (0, .0056)], at, turn, 24)


@model("Speaker")
def speaker(m, s, w, d, h):
    m.box("walnut", "#cfc6c0", (w, d, h), soft=.003, steps=2)
    face = -d / 2
    m.box("matte", "#1b1c20", (w - .006, .003, h - .006), (0, face - .001, .003), .001)
    cone(m, .036, (0, face - .0026, .064))
    cone(m, .015, (0, face - .0026, .138), colour="#3d4046", cap="#9da2aa")
    m.box("matte", "#060607", (.040, .0006, .008), (0, face - .0027, .172), 0, corner=0)
    m.turned("alloy", "#b9bdc4", [(.006, 0), (.0055, .005), (0, .005)], (.032, face - .0026, .172), FRONT, 18)
    m.box("gloss", "#dff3ff", (.0024, .0006, .0024), (-.034, face - .0027, .174), 0)


@model("Subwoofer")
def subwoofer(m, s, w, d, h):
    m.box("matte", "#232428", (w, d, h), soft=.006, steps=2)
    face = -d / 2
    m.box("satin", "#17181b", (w - .016, .004, h - .016), (0, face - .001, .008), .002)
    m.turned("alloy", "#6d7279", [(.112, 0), (.110, .004), (.100, .005), (.098, 0)], (0, face - .003, h * .53), FRONT, 40)    # the cone moves: the game draws it
    m.text("alloy", "#b9bdc4", "SUB 10", .009, (0, face - .0034, .022), FRONT)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("satin", BLACK, [(.014, 0), (.014, .003), (0, .003)], (x * (w / 2 - .03), y * (d / 2 - .03), h), sides=16)


@model("Game box")
def game_box(m, s, w, d, h):
    """The carton a controller came in."""
    m.box("card", "#24262c", (w, d, h), soft=.0016)
    m.box("card", "#d9a53c", (w * 1.001, d * 1.002, h * .16), (0, 0, h * .06), 0)
    m.box("card", "#1a1b20", (w - .004, .0004, .0002), (0, 0, h), 0)
    m.box("tape", "#d8c9a4", (.024, d, .0002), (w * .36, 0, h), 0)
    m.text("satin", "#f1ede2", "PRO PAD", .018, (-w * .13, d * .34, h + .0003), wide=w * .5)
    m.text("satin", "#d9a53c", "WIRELESS CONTROLLER", .0055, (-w * .13, d * .20, h + .0003), wide=w * .5)
    pad_picture(m, min(.62, d * .46 / .1), (-w * .13, -d * .24, h + .0003), (0, 0, 0))
    m.text("satin", "#f1ede2", "PRO PAD", .020, (-w * .20, -d / 2 - .0004, h * .62), FRONT)
    pad_picture(m, min(.40, h * .62 / .100), (w * .24, -d / 2 - .0004, h * .56), FRONT)
    m.text("satin", "#f1ede2", "PRO PAD", .011, (w / 2 + .0004, 0, h * .60), RIGHT)


def pad_picture(m, size, at, turn):
    """The controller, printed: `size` times as big as the real one."""
    spin = Matrix.Rotation(turn[0], 4, "X")
    def layer(up):
        return Vector(at) + spin @ Vector((0, 0, up))
    def spot(colour, outline, up):
        bm = bmesh.new()
        face = bm.faces.new([bm.verts.new((x * size, y * size, 0)) for x, y in outline])
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
        m.add(bm, "satin", colour, layer(up), turn, smooth=False, as_drawn=True)
    disc = lambda x, y, r, n=18: [(x + a, y + b) for a, b in ring(r, 1, n)]
    spot("#8f959d", pad_outline(56), 0)
    spot("#e6e8eb", pad_outline(56, .0022), .0001)
    for x, y in ((-.044, .026), (.021, 0)):
        spot("#33363c", disc(x, y, .0125), .0002)
        spot("#686d76", disc(x, y, .0078), .0003)
    for a, b in ((.0100, .0034), (.0034, .0100)):
        spot("#33363c", [(-.021 - a, -b), (-.021 + a, -b), (-.021 + a, b), (-.021 - a, b)], .0002)
    for x, y, c in ((0, -1, "#5f9e58"), (1, 0, "#b8483c"), (-1, 0, "#3d6fa8"), (0, 1, "#d1a23a")):
        spot(c, disc(.044 + x * .0098, .026 + y * .0098, .0044, 12), .0002)
    spot("#9aa0a8", disc(0, .034, .0060, 14), .0002)


def pad_far(x, y):
    """How far a point is outside a controller's edge: a broad body, and two rounded grips that run into it."""
    x = abs(x)
    def rod(ax, ay, bx, by, r0, r1):
        t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
        return math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) - r0 - (r1 - r0) * t
    a, b, k = rod(0, .020, .040, .020, .030, .030), rod(.050, .010, .061, -.034, .0215, .0175), .026
    mix = max(0, min(1, .5 + .5 * (b - a) / k))
    return b + (a - b) * mix - k * mix * (1 - mix)


def pad_outline(n, inset=0.0):
    """The outline of a controller, its grips towards the player, `inset` in from its edge: walked round, so that the curve
    between the grips is seen too."""
    def uphill(p, e=1e-5):
        g = Vector((pad_far(p.x + e, p.y) - pad_far(p.x - e, p.y), pad_far(p.x, p.y + e) - pad_far(p.x, p.y - e)))
        return g.normalized()
    def settle(p):
        for _ in range(6):
            p = p - uphill(p) * (pad_far(p.x, p.y) + inset)
        return p
    p, line, step = settle(Vector((0, .05))), [], .0008
    while len(line) < 20 or (p - line[0]).length > step * .8:
        line.append(p)
        g = uphill(p)
        p = settle(p + Vector((g.y, -g.x)) * step)
    return [tuple(line[int(i * len(line) / n)]) for i in range(n)]


@model("Controller")
def controller(m, s, w, d, h):
    white, body = "#cdcfd4", .025
    bm = bmesh.new()
    rings = []
    for inset, z in ((.0060, 0), (.0016, .004), (0, .010), (.0008, .015), (.0030, .0195), (.0064, .0230), (.0110, body)):
        rings.append([bm.verts.new((x, y, z)) for x, y in pad_outline(72, inset)])
    for low, high in zip(rings, rings[1:]):
        for i in range(72):
            bm.faces.new((low[i], low[(i + 1) % 72], high[(i + 1) % 72], high[i]))
    bm.faces.new(rings[-1])
    m.add(bm, "satin", white)
    top = body + .0002
    for x in (-1, 1):                                                                                 # triggers and shoulder buttons
        m.box("satin", BLACK, (.036, .014, .015), (x * .046, .049, .006), .005, turn=(0, 0, -x * .10), steps=2)
    def stick(x, y):
        m.turned("matte", "#0f1012", [(.0135, 0), (.0125, .0012), (0, .0012)], (x, y, top), sides=24)
        m.turned("matte", BLACK, [(.0050, 0), (.0050, .005), (.0090, .0065), (.0096, .0085), (.0084, .0098), (.0060, .0086), (0, .0082)], (x, y, top), sides=24)
    stick(-.044, .026)
    stick(.021, .000)
    m.turned("satin", "#c9ccd1", [(.0125, 0), (.0118, .0010), (0, .0010)], (-.021, .000, top), sides=24)
    for size in ((.019, .0062, .003), (.0062, .019, .003)):
        m.box("satin", BLACK, size, (-.021, .000, top + .0006), .001)
    for x, y, c in ((0, -1, "#5f9e58"), (1, 0, "#b8483c"), (-1, 0, "#3d6fa8"), (0, 1, "#d1a23a")):
        spot = (.044 + x * .0098, .026 + y * .0098, top)
        m.turned("gloss", BLACK, [(.0046, 0), (.0046, .0022), (.0036, .0032), (0, .0034)], spot, sides=16)
        m.flat("satin", c, ring(.0021, 1, 10), (spot[0], spot[1], top + .0036))
    m.turned("gloss", "#f7f8fa", [(.0070, 0), (.0066, .0012), (0, .0016)], (0, .034, top), sides=20)
    for x in (-1, 1):
        m.turned("satin", COAL, [(.0030, 0), (.0028, .0011), (0, .0012)], (x * .0135, .022, top), sides=12)


@model("Headset")
def headset(m, s, w, d, h):
    """Lying on its side: the band flat on the desk, the cups on edge at its ends."""
    mid, r, cup = h * .48, w / 2, h * .48
    bow = lambda t: Vector(((r - .010) * math.cos(t), -.010 + (r + .004) * math.sin(t), mid))
    def band(material, colour, start, end, inward, thick, tall, n=20):
        """A strap bent along the bow, its edges taken off."""
        bm, rows = bmesh.new(), []
        soft = min(thick, tall) * .3
        for i in range(n + 1):
            t = start + (end - start) * i / n
            p, out = bow(t), Vector((math.cos(t), math.sin(t), 0))
            rows.append([bm.verts.new(p + out * (a - inward) + Vector((0, 0, z))) for a, z in (
                (thick / 2, soft - tall / 2), (thick / 2, tall / 2 - soft), (thick / 2 - soft, tall / 2), (soft - thick / 2, tall / 2), (-thick / 2, tall / 2 - soft),
                (-thick / 2, soft - tall / 2), (soft - thick / 2, -tall / 2), (thick / 2 - soft, -tall / 2))])
        for low, high in zip(rows, rows[1:]):
            for k in range(8):
                bm.faces.new((low[k], high[k], high[(k + 1) % 8], low[(k + 1) % 8]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
        m.add(bm, material, colour)
    band("satin", COAL, 0, math.pi, 0, .007, .026)
    band("cloth", "#5c5f68", .65, math.pi - .65, .0075, .010, .022)
    for x in (-1, 1):
        out = (0, x * math.pi / 2, 0)
        at = Vector((x * (r - .028), -.026, mid))
        m.turned("cloth", "#3a3c43", [(cup * .50, -.012), (cup * .62, -.017), (cup * .86, -.016), (cup * .96, -.008), (cup * .94, 0)], at, out, 28)
        m.turned("matte", BLACK, [(0, -.009), (cup * .55, -.009)], at, (0, -x * math.pi / 2, 0), 24)
        m.turned("satin", "#202226", [(cup * .92, 0), (cup, .003), (cup, .013), (cup * .90, .019), (cup * .62, .021), (0, .021)], at, out, 32)
        m.turned("gloss", "#8d6fd1", [(cup * .60, .0214), (cup * .56, .0220), (cup * .50, .0220), (cup * .46, .0214)], at, out, 28)
        m.box("alloy", "#8a8f98", (.006, .030, .010), (x * (r - .011), -.010, mid - .005), .002)
    a = Vector((-(r - .016), -.040, mid - .010))                                                      # the microphone
    b, c = a + Vector((.014, -.022, -.006)), a + Vector((.044, -.026, -.010))
    m.rod("satin", BLACK, a, b, .0022, 8)
    m.rod("satin", BLACK, b, c, .0022, 8)
    m.pebble("matte", "#0e0f11", (.016, .010, .010), c - Vector((0, 0, .005)))


# What stands along the hard edges of the gaming desk: things that live on one, each filling the space a car can hit.
# ------------------------------------------------------------------ the shredder
@model("Shredder")
def shredder(m, s, w, d, h):
    """A bin with a cutting head on it. The sheet in its slot, its light and the strips of paper are drawn by the game (office-render.ts)."""
    split, face = h * .68, -d / 2
    m.box("plastic", "#3a3d44", (w * .95, d * .94, split - .006), (0, 0, .006), .006, steps=2, corner=.014)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("matte", BLACK, [(.010, 0), (.010, .008), (0, .008)], (x * w * .38, y * d * .36, 0), sides=14)
    # The window in the bin: the game draws the strips behind it, too thin to hold baked light, and those on the floor.
    at = -d * .47
    m.box("matte", "#0d0e10", (w * .66, .0010, split * .62), (0, at, split * .16), 0)
    for x in (-1, 1):
        m.box("satin", "#24262b", (.007, .005, split * .66), (x * w * .335, at - .0015, split * .14), .0015)
    for z in (.14, .78):
        m.box("satin", "#24262b", (w * .69, .005, .007), (0, at - .0015, split * z), .0015)
    m.box("satin", "#1c1e22", (w * .30, .008, .014), (0, at - .002, split * .87), .004, steps=2)                    # the handle it pulls out by
    # The head, wider than the bin, with its top falling away to the front.
    m.box("satin", "#1f2125", (w * .97, d * .96, .008), (0, 0, split - .003), .001)
    m.box("satin", "#c3c6ca", (w, d, h - split - .005), (0, 0, split + .005), .010, steps=4, corner=.016)
    m.box("satin", "#2a2c31", (w * .86, d * .66, .0012), (0, 0, h - .0008), .0004, corner=.008)
    m.box("satin", "#2a2c31", (w * .80, .0012, .030), (0, face, split + .030), .0004)
    m.text("satin", "#d5d8dc", "SHREDMASTER 8", .0085, (-w * .14, face - .0010, split + .045), FRONT)
    for i in range(3):                                                                                              # forward, off, reverse
        m.box("satin", "#4c5058" if i != 1 else "#a83a30", (.015, .003, .012), (w * (.20 + .085 * i), face - .0010, split + .039), .001)
    # What not to put in it: a row of small warning signs on the top.
    for i in range(2):
        x, y = -w * .34 + i * .028, -d * .24
        m.flat("satin", "#d9b23c", ((x - .0110, y - .008), (x + .0110, y - .008), (x, y + .0110)), (0, 0, h + .0007))
        m.box("satin", "#1b1c1f", (.0024, .0080, .0002), (x, y - .0010, h + .0007), 0)
    m.text("satin", "#b9bdc4", "MAX 8 SHEETS", .0065, (w * .20, -d * .24, h + .0007))


@model("Shredder slot")
def shredder_slot(m, s, w, d, h):
    """A long throat with steel cutters just inside it."""
    m.box("satin", "#4a4e56", (w + .010, d + .012, h * .7), (0, 0, 0), .0012, steps=2, corner=.004)
    m.box("matte", "#050506", (w, d * .72, .0002), (0, 0, h * .7), 0)
    n = 38
    for i in range(n):
        m.box("steel", "#aeb3ba", (w / n * .45, d * .24, .0006), (-w / 2 + (i + .5) * w / n, (.19 if i % 2 else -.19) * d, h * .7), 0)


# ------------------------------------------------------------------ what stands on the floor, the storage chest and the cabinet


@model("Storage box")
def chest(m, s, w, d, h):
    """A painted chest: the road crosses its lid."""
    paint, dark = "#66756a", "#46524a"
    m.box("painted", paint, (w - .02, d - .02, h - .030), (0, 0, 0), .003)
    n = 7
    for i in range(n):                                                     # each board of the lid is its own piece, edges eased
        m.box("painted", toned(paint, 1.12 + .05 * math.sin(i * 2.3)), (w, d / n - .0014, .030), (0, ((i + .5) / n - .5) * d, h - .030), .0022, steps=2)
    m.box("satin", dark, (w - .006, d - .006, .020), (0, 0, h - .028), 0)
    for i in range(1, n):                                                  # the gaps between its boards
        m.box("matte", dark, (.0004, .003, h - .06), (w / 2 - .0098, (i / n - .5) * d, .02), 0)
        m.box("matte", dark, (.003, .0004, h - .06), ((i / n - .5) * w, -d / 2 + .0098, .02), 0)
    for x in (-1, 1):
        m.box("satin", "#3a3d3b", (.045, .003, .045), (x * (w / 2 - .034), -d / 2 + .0095, 0), .001)
        m.box("satin", "#3a3d3b", (.045, .003, .045), (x * (w / 2 - .034), -d / 2 + .0095, h - .078), .001)
    m.box("alloy", "#a58a52", (.070, .006, .055), (0, -d / 2 + .006, h - .070), .002)
    m.turned("alloy", "#a58a52", [(.013, 0), (.013, .004), (0, .005)], (0, -d / 2 + .003, h - .050), FRONT, 18)
    for a, b in (((-.07, 0), (-.05, -.035)), ((-.05, -.035), (.05, -.035)), ((.05, -.035), (.07, 0))):    # a rope handle at the end
        m.rod("cloth", "#cdbb96", (w / 2 + .004, a[0], h * .62 + a[1]), (w / 2 + .010, b[0], h * .62 + b[1]), .008, 8)


@model("Magazines")
def magazines(m, s, w, d, h):
    """A pile of them, the last two issues on top."""
    inks, n = ("#b2473a", "#2f4a5e", "#d8cdb8", "#517061", "#c99a45", "#e8e4da", "#3b3338", "#7f9aa8"), 9
    for i in range(n):
        tall, lean = h / n, 0 if i < n - 2 else (-.05, .035)[i - n + 2]
        with m.moved((m.random.uniform(-.005, .005), m.random.uniform(-.005, .005), i * tall), lean):
            m.box("pages", "#efeae0", (w - .020, d - .020, tall - .0008), (0, 0, 0), 0)
            m.box("gloss", inks[i % 8], (w - .018, .0008, tall - .0004), (0, -d / 2 + .009, 0), 0)
            if i >= n - 2:
                with m.moved((0, 0, tall - .0006), things.upright(m, (math.pi / 2, -math.pi / 2))):
                    m.bent(("mag4", "mag0")[i - n + 2], (d - .018, w - .018), lambda u: .003 * u ** 4 + .0002)


@model("Candle")
def candle(m, s, w, d, h):
    r = w / 2
    m.turned("glass", "#6b4a34", [(0, 0), (r * .94, 0), (r, .005), (r, h - .001), (r - .001, h), (r - .004, h - .001), (r - .004, h * .74)], sides=36)
    m.turned("satin", "#eee4cd", [(r - .004, h * .74), (r * .5, h * .725), (0, h * .73)], sides=36)
    m.rod("matte", "#1d1a18", (0, 0, h * .72), (.002, .001, h * .86), .0012, 6)
    m.box("pages", "#efe8d8", (.052, .0006, .040), (0, -r - .0008, h * .24), 0)
    m.text("satin", "#4a3a2c", "CEDAR", .009, (0, -r - .0014, h * .48), FRONT)


@model("Plant pot")
def plant_pot(m, s, w, d, h):
    m.box("matte", "#a9684a", (w * .92, d * .92, h * .80), soft=.008, steps=2, corner=.02)
    m.box("matte", "#b3704f", (w, d, h * .24), (0, 0, h * .76), .006, steps=2, corner=.024)
    m.box("matte", "#33261d", (w * .88, d * .88, .0006), (0, 0, h), 0, corner=.018)
    soil(m, w * .42, h + .0004)
    for i in range(22):                                                    # a rubber plant: broad leaves off a few stems
        turn, up = i * 2.4, i / 21
        foot = Vector((.028 * math.cos(turn), .028 * math.sin(turn), h + .02 + .26 * up))
        m.rod("satin", "#5c6b3e", (foot.x * .4, foot.y * .4, h - .005 + .22 * up), foot, .0035, 6)
        blade(m, toned("#48704c", .78 + .34 * m.random.random(), .1), foot, turn, .95 - .60 * up, .20 - .05 * up, .085 - .02 * up, .75)
    m.rod("matte", "#6b5a44", (0, 0, h - .01), (.004, 0, h + .28), .007, 8)


@model("Desk plant")
def desk_plant(m, s, w, d, h):
    r = w / 2
    m.turned("gloss", "#e2ddd1", [(0, 0), (r * .82, 0), (r * .98, h * .42), (r, h * .46), (r * .92, h * .46), (r * .90, h * .40)], sides=48)
    m.turned("matte", "#3b2d22", [(0, h * .41), (r * .91, h * .41)], sides=32)
    soil(m, r * .86, h * .41)
    for i in range(17):                                                    # a snake plant
        turn, out = i * 2.4, (i / 17) ** .5
        foot = (r * .55 * out * math.cos(turn), r * .55 * out * math.sin(turn), h * .40)
        blade(m, ("#4f7350", "#6d8a58", "#3f6248", "#5c7f55")[i % 4], foot, turn + m.random.uniform(-.4, .4), .12 + .42 * out, h * m.random.uniform(.55, .95), .022, .10 + .5 * out)


@model("Trainers")
def trainer(m, s, w, d, h):
    """One running shoe, its toe to the right: a rubber sole, a knitted upper open at the ankle, a tongue and laces."""
    def along(t, table):
        for (a, x), (b, y) in zip(table, table[1:]):
            if t <= b:
                u = (t - a) / (b - a)
                return x + (y - x) * u * u * (3 - 2 * u)
        return table[-1][1]
    plan = lambda t: along(t, ((0, .30), (.02, .50), (.07, .68), (.16, .76), (.38, .70), (.55, .80), (.72, .98), (.82, .97))) if t < .82 else max(.10, .97 * math.sqrt(max(0, 1 - ((t - .82) / .182) ** 2)))
    skew = lambda t: .10 * d * math.sin(math.pi * min(1, max(0, (t - .3) / .7)))                   # a foot is not the same on both sides
    crown = lambda t: h * along(t, ((0, .80), (.05, .99), (.16, .86), (.30, .88), (.40, .97), (.55, .78), (.75, .52), (.90, .42), (1, .24)))
    open_ = lambda t: along(t, ((.05, 0), (.10, 1), (.33, 1), (.375, 0)))
    n, steps = 44, [0, .008, .022, .045, .07, .10, .13, .17, .21, .25, .29, .325, .35, .375, .41, .45, .50, .55, .60, .65, .70, .75, .80, .85, .89, .925, .955, .978, .992, 1]

    def loft(rows, material, shades):
        bm = bmesh.new()
        rings = [[bm.verts.new(p) for p in row] for row in rows]
        for a, b in zip(rings, rings[1:]):
            for j in range(len(a) - 1):
                bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.normal_update()
        if max(bm.faces, key=lambda f: f.calc_center_median().z).normal.z < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        for end, way in ((rings[0], -1), (rings[-1], 1)):
            cap = bm.faces.new(end)
            cap.normal_update()
            if cap.normal.x * way < 0:
                cap.normal_flip()
        obj = m.add(bm, material, "#ffffff", as_drawn=True)
        tint, across = obj.data.color_attributes["Tint"].data, len(rows[0])
        for loop in obj.data.loops:
            tint[loop.index].color = (*linear(shades(loop.vertex_index // across, loop.vertex_index % across)), 1)
    # The sole: a thick pale wall with a rounded lip, a little proud of the upper.
    lip = ((-.93, 0), (-1.0, .15), (-1.03, .55), (-1.02, .85), (-.96, 1), (.96, 1), (1.02, .85), (1.03, .55), (1.0, .15), (.93, 0))
    sole = lambda t: .024 + .010 * along(t, ((0, 1), (.35, .3), (.7, 0), (1, .3)))
    lift = lambda t: .010 * max(0, (t - .80) / .20) ** 2
    loft([[((t - .5) * w, y * plan(t) * d / 2 + skew(t) * plan(t), lift(t) + z * (sole(t) - lift(t))) for y, z in lip] for t in steps], "matte",
         lambda i, j: "#8a9298" if j in (0, 9) else "#dcd8cd")
    # The upper: (share of the half width, share of the height, how far down the opening takes it).
    cut = ((.95, 0, 0), (1.0, .22, 0), (.99, .45, 0), (.93, .68, 0), (.82, .86, 0), (.70, .965, 0), (.60, 1.0, 0), (.50, 1.0, .06), (.43, 1.0, .45), (.38, 1.0, .74), (.20, 1.0, .76), (0, 1.0, .76))
    cut = [(-y, z, o) for y, z, o in cut] + [c for c in reversed(cut[:-1])]
    rows = []
    for t in steps:
        low, tall = sole(t) - .002, crown(t)
        rows.append([((t - .5) * w * .975, y * plan(t) * d / 2 * .95 + skew(t) * plan(t), low + (tall - low) * z * (1 - o * open_(t))) for y, z, o in cut])
    knit, dark, panel, tongue = "#4a5a6e", "#20262f", "#2f3b4a", "#69788b"

    def shades(i, j):
        t, (y, _, o) = steps[i], cut[j]
        if open_(t) > .5 and o > .4:
            return dark
        if .36 < t < .71 and abs(y) < .3:
            return tongue
        if .36 < t < .74 and abs(y) < .75 or t < .09 or .05 < t < .37 and abs(y) < .72:
            return panel
        return "#39465a" if t > .93 else knit
    loft(rows, "cloth", shades)
    spot = lambda t, y, up=.0012: Vector(((t - .5) * w * .975, y * plan(t) * d / 2 * .95 + skew(t) * plan(t), crown(t) * (1 - .06 * y * y) + up))
    lace = lambda a, b, r=.0017: [m.rod("cloth", "#ece8dd", p, q, r, 6) for p, q in zip((a, (a + b) / 2 + Vector((0, 0, .0022))), ((a + b) / 2 + Vector((0, 0, .0022)), b))]
    holes = (.44, .495, .55, .605, .66)
    for i, t in enumerate(holes):
        for y in (-1, 1):
            m.turned("satin", "#c9cdd2", [(.0030, 0), (.0026, .0008), (.0014, .0008)], spot(t, y * .47, .0004), sides=12)
        if i == len(holes) - 1:
            lace(spot(t, -.47), spot(t, .47))
        else:                                              # criss-cross, the left over the right
            lace(spot(t, -.47, .0008), spot(holes[i + 1], .47, .0008))
            lace(spot(t, .47, .0022), spot(holes[i + 1], -.47, .0022))
    knot = spot(.415, 0, .0030)
    for y in (-1, 1):                                      # tied in a bow
        loop = curved([knot, knot + Vector((-.006, y * .012, .004)), knot + Vector((-.002, y * .030, .001)), knot + Vector((.010, y * .026, 0)), knot + Vector((.006, y * .010, .002)), knot])
        loose = curved([knot, knot + Vector((.010, y * .008, .001)), knot + Vector((.024, y * .020, -.002)), knot + Vector((.030, y * .033, -.010))])
        for line in (loop, loose):
            m.hose("cloth", "#ece8dd", line, .0015, 5)
    m.pebble("cloth", "#e3dfd4", (.009, .008, .006), knot - Vector((0, 0, .003)), cuts=2)


def lever_file(m, x, y, w, d, h, colour, words):
    """A lever arch file standing with its spine to the player, full of papers with flags stuck in them."""
    with m.moved((x, y, 0)):
        for side in (-1, 1):
            m.box("card", colour, (.0030, d, h), (side * (w / 2 - .0015), 0, 0), .0006)
            for z in (0, h - .004):                                        # steel along the edges that wear
                m.box("steel", "#c9cdd2", (.0036, d * .96, .0042), (side * (w / 2 - .0015), 0, z), .0004)
        m.box("card", colour, (w, .0030, h), (0, -d / 2 + .0015, 0), .0006)
        flags, at, i = ("#e2563f", "#2f8fb0", "#f0bf2f", "#5fae5a", "#c94f8c"), -w / 2 + .006, 0
        while at < w / 2 - .014:                                           # papers in bundles, some standing higher than others
            thick = min(m.random.uniform(.007, .013), w / 2 - .012 - at)
            tall, back = h * m.random.uniform(.875, .925), m.random.uniform(0, .006)
            m.box("pages", ("#f6f4ee", "#eceff2", "#f3eddc", "#fbfaf6")[i % 4], (thick - .0008, d - .022, tall), (at + thick / 2, .004 + back, .002), 0)
            for k in range(2 + i % 2):
                y0 = (((i * 3 + k) * .618) % 1 - .5) * d * .74
                m.box("satin", flags[(i * 2 + k) % 5], (.0014, .017, .020), (at + thick * (.3 + .3 * k), y0, tall - .006), 0)
            at, i = at + thick, i + 1
        m.box("steel", "#d3d6db", (w * .62, .0060, .0050), (0, -d * .34, h * .935), .0014)                  # the bar that holds them down, and its arches
        for q in (-1, 1):
            m.hose("steel", "#d3d6db", [Vector((q * w * .24, -d * .34 - .022 * math.cos(a), h * .925 + .020 * math.sin(a))) for a in (k * math.pi / 8 for k in range(9))], .0021, 7)
        m.box("satin", "#f1ede2", (w * .68, .0004, h * .40), (0, -d / 2 - .0003, h * .46), 0)
        m.text("satin", "#2f3238", words, .018, (0, -d / 2 - .0008, h * .66), (math.pi / 2, math.pi / 2, 0), wide=h * .36)
        m.turned("steel", "#c9cdd2", [(.0130, 0), (.0120, .0012), (.0095, .0004)], (0, -d / 2, h * .22), FRONT, 22)
        m.turned("matte", "#0d0d0e", [(0, .0003), (.0098, .0003)], (0, -d / 2, h * .22), FRONT, 22)
        m.box("satin", "#f1ede2", (.0004, d * .52, h * .30), (w / 2 + .0002, 0, h * .42), 0)                # a label on its side, the side that shows
        m.box("satin", colour, (.0004, d * .48, .0022), (w / 2 + .0005, 0, h * .50), 0)
        m.text("satin", "#2f3238", words, .030, (w / 2 + .0006, 0, h * .61), RIGHT, wide=d * .44)
        m.text("satin", "#6d7078", "2024 - 2026", .012, (w / 2 + .0006, 0, h * .46), RIGHT, wide=d * .40)


def magazine_file(m, x, y, w, d, h, colour, words):
    """A holder for magazines, cut away towards the player, and what is in it."""
    side = [(-d / 2, 0), (d / 2, 0), (d / 2, h), (d * .16, h), (-d / 2, h * .42)]
    with m.moved((x, y, 0)):
        for q in (-1, 1):
            with m.moved((q * (w / 2 - .0015), 0, 0)):
                things.extruded(m, "card", colour, side, .0030, smooth=False)
        m.box("card", colour, (w - .004, .0030, h), (0, d / 2 - .0015, 0), 0)
        m.box("card", colour, (w - .004, .0030, h * .42), (0, -d / 2 + .0015, 0), 0)
        m.box("pages", "#f1ede2", (w * .62, .0004, h * .16), (0, -d / 2 - .0003, h * .16), 0)
        m.text("satin", "#2f3238", words, .014, (0, -d / 2 - .0008, h * .24), FRONT, wide=w * .54)
        left, i = -w / 2 + .005, 0
        while left < w / 2 - .012:                                         # their spines are towards the player; none so thin that it would flicker
            thick = min(m.random.uniform(.0110, .0190), w / 2 - .005 - left)
            tall, c = h * m.random.uniform(.84, .93), ("#c9493a", "#2f5f7a", "#e0b23f", "#efeadf", "#3f7a5f", "#26282d", "#c9b69a", "#7a4a6a")[(i * 3 + len(words)) % 8]
            m.box("pages", "#efeadf", (thick - .0012, d - .030, tall - .001), (left + thick / 2, .004, 0), 0)
            m.box("card", c, (.0022, d - .028, tall), (left + .0011, .003, 0), 0)
            m.box("gloss", c, (thick - .0006, .0008, tall), (left + thick / 2, -d / 2 + .0165, 0), 0)
            left, i = left + thick, i + 1


def book_row(m, w, d, h, covers, thick=(.017, .038), proud=0.0):
    """Books standing in a row, their spines to the player. `proud`: how much further what is printed on them stands off, and their boards
    from the next book's, where a room is so large that the game would store them as one."""
    x, i = -w / 2, 0
    while w / 2 - x > .004:
        k = covers[i % len(covers)]
        cloth, tall, back = CLOTH[f"cover{k}"], h * m.random.uniform(.80, 1), .012 * m.random.random() * (i % 3 > 0)
        wide = max(thick[0], min(thick[1], tall * 24 / 256 * m.random.uniform(1.15, 1.75)))          # its title is printed for a spine this shape
        if w / 2 - x - wide < thick[0]:
            wide = w / 2 - x
        mid, deep = x + wide / 2, d - back - .010 * m.random.random()
        m.box("pages", "#efe6d2", (wide - .0050, deep - .006, tall - .005), (mid, -d / 2 + back + deep / 2 - .002, .002), 0)
        for q in (-1, 1):
            m.box("card", cloth, (.0024, deep, tall), (mid + q * (wide / 2 - .0014 - proud / 2), -d / 2 + back + deep / 2, 0), 0)
        m.box("card", cloth, (wide - .0004, .0040, tall), (mid, -d / 2 + back + .0020, 0), .0012)
        m.printed(f"back{k}", (tall * .96, wide - .0040), (mid, -d / 2 + back - .0004 - proud, tall * .5), (math.pi / 2, math.pi / 2, 0))
        for q, end in ((-1, i == 0), (1, w / 2 - x - wide <= .004)):        # the end ones show a cover
            if end:
                m.printed(f"cover{k}", (deep - .006, tall - .004), (mid + q * (wide / 2 + proud), -d / 2 + back + deep / 2, tall * .5), (math.pi / 2, 0, q * math.pi / 2))
        x, i = x + wide, i + 1


@model("Box file", "Box files")
def box_files(m, s, w, d, h):
    """Along the rug: a pair of lever arch files, a pair of magazine holders and a row of books."""
    if s["g"] == "file3":
        with m.moved((0, 0, 0), math.pi / 2):                              # their spines to where the light comes from
            return book_row(m, d, w, h, (28, 22, 18, 40, 9, 31, 13, 21, 26, 0, 35, 3, 24, 16, 41, 7, 30, 11, 2, 20, 6), (.020, .044))
    if s["g"] == "file2":
        magazine_file(m, 0, -d / 4, w, d / 2 - .002, h, "#c9a24e", "PLAN")
        return magazine_file(m, 0, d / 4, w, d / 2 - .002, h, "#4f7a78", "SLOW")
    lever_file(m, 0, -d / 4, w, d / 2 - .002, h, "#7d3a34", "TAX")
    lever_file(m, 0, d / 4, w, d / 2 - .002, h, "#3a4a5d", "HOUSE")


@model("Books")
def books_pile(m, s, w, d, h):
    if d < .2:
        return book_row(m, w, d, h, (17, 33, 8, 25, 19, 38, 5, 14, 29, 1, 23, 10, 34, 12, 32, 22, 39, 27, 15))
    things.big_pile(m, w, d, h)


@model("Extension lead")
def extension_lead(m, s, w, d, h):
    m.box("satin", "#2a2c30", (w, d, h * .78), soft=.005, steps=2, corner=.010)
    top = h * .78
    for i in range(5):
        x = -w * .36 + i * w * .165
        m.turned("matte", "#131416", [(.0205, 0), (.0195, .0012), (.0185, .0002)], (x, 0, top), sides=20)
        m.turned("matte", "#1d1f22", [(0, .0003), (.0185, .0003)], (x, 0, top), sides=20)
        if i in (1, 2):                                                    # two plugs in, their leads trailing off
            m.turned("satin", "#e2e1dc" if i == 1 else "#1a1b1e", [(.0175, 0), (.0170, h * .16), (.010, h * .21), (0, h * .215)], (x, 0, top), sides=18)
            points = [Vector((x, 0, top + h * .15)), Vector((x + .003, d * .45, top + h * .12)), Vector((x + .006, d * .72, top * .45)), Vector((x + .016, d * 1.1, .006)), Vector((x + .034, .100, .004)), Vector((x + .030, .155, .004))]       # and away under the crate
            m.hose("matte", "#dcdbd6" if i == 1 else "#1a1b1e", curved(points, 7), .0036, 8)
        else:
            for y in (-1, 1):
                m.flat("matte", "#050505", ring(.0026, 1, 8), (x, y * .0080, top + .0006))
    m.box("gloss", "#b3352a", (.016, .026, .0040), (w * .43, 0, top), .0012, turn=(.08, 0, 0))
    m.turned("matte", "#1a1b1e", [(.0085, 0), (.0070, .010), (.0050, .022)], (-w / 2 + .002, 0, top * .5), (0, -math.pi / 2, 0), 12)          # its own lead goes the same way
    m.hose("matte", "#1a1b1e", curved([Vector(p) for p in ((-w / 2 - .016, 0, top * .5), (-w / 2 - .036, .006, .010), (-w / 2 - .040, .040, .005), (-w / 2 - .010, .085, .005), (-w / 2 + .030, .120, .005), (-w / 2 + .050, .180, .005))], 5), .0042, 8)


@model("Toy crate")
def toy_crate(m, s, w, d, h):
    pine, t = "#dcbb88", .009
    for x in (-1, 1):
        for y in (-1, 1):
            m.box("timber", toned(pine, .9), (.018, .018, h), (x * (w / 2 - .016), y * (d / 2 - .016), 0), .001)
    for i in range(3):
        z = .006 + i * h * .33
        for y in (-1, 1):
            m.box("timber", pine, (w, t, h * .27), (0, y * (d / 2 - t / 2), z), .0015)
        for x in (-1, 1):
            m.box("timber", toned(pine, .95), (t, d - 2 * t, h * .27), (x * (w / 2 - t / 2), 0, z), .0015)
    m.box("matte", "#4b3a28", (w - .02, d - .02, .002), (0, 0, h * .35), 0)
    m.turned("satin", "#b8473a", [(.040 * math.sin(math.pi * k / 10), .040 - .040 * math.cos(math.pi * k / 10)) for k in range(11)], (-w * .30, -.012, h * .55), sides=22)
    x0, fur, pale = w * .045, "#a98660", "#d9c09a"                         # a bear sits in it, leaning on the back
    m.pebble("cloth", fur, (.082, .078, .070), (x0, -.012, h * .30), square=.15, cuts=5)
    m.pebble("cloth", pale, (.050, .046, .020), (x0, -.018, h * .30 + .053), square=.1, cuts=4)
    m.pebble("cloth", fur, (.082, .074, .068), (x0, .036, h * .62), square=.15, cuts=5)
    for x in (-1, 1):
        m.pebble("cloth", fur, (.026, .062, .026), (x0 + x * .046, -.006, h * .62), square=.1, cuts=3, turn=(0, 0, x * .45))              # arms
        m.pebble("cloth", fur, (.034, .040, .040), (x0 + x * .027, -.050, h * .42), square=.1, cuts=3)                                  # feet
        m.pebble("cloth", pale, (.021, .008, .024), (x0 + x * .027, -.068, h * .42 + .009), square=.1, cuts=3)
        m.pebble("cloth", "#8f6e4c", (.028, .018, .028), (x0 + x * .031, .044, h * .62 + .050), square=.1, cuts=3)
        m.pebble("gloss", "#141414", (.0075, .006, .0075), (x0 + x * .015, .006, h * .62 + .046), cuts=1)
    m.pebble("cloth", pale, (.036, .028, .028), (x0, .004, h * .62 + .016), square=.1, cuts=3)
    m.pebble("satin", "#2a211b", (.012, .009, .009), (x0, -.008, h * .62 + .034), cuts=1)
    for i, c in enumerate(("#4f7ca0", "#d6a640", "#5f8a62")):              # and some bricks
        m.box("timber", c, (.034, .034, .034), (w * (.27 + .10 * (i % 2)), (-.030, .030, -.004)[i], h * (.62 + .13 * (i == 2))), .002, turn=(.2 * i, .15, .5 * i))


@model("Waste bin")
def waste_bin(m, s, w, d, h):
    r = w / 2
    m.turned("satin", "#3c4046", [(r * .78, 0), (r * .80, .012), (r * .97, h - .008)], sides=40)
    m.turned("alloy", "#8b9097", [(r * .97, h - .008), (r, h - .005), (r, h - .001), (r * .985, h), (r * .95, h - .002)], sides=40)
    m.turned("matte", "#1d1f22", [(r * .95, h - .002), (r * .86, h * .45)], sides=40)
    m.turned("matte", "#141517", [(0, h * .46), (r * .87, h * .46)], sides=40)
    for k in range(3):
        z = h * (.22 + .24 * k)
        m.turned("alloy", "#6a6f76", [(r * (.80 + .17 * z / h) + .0004, z), (r * (.80 + .17 * z / h) + .0022, z + .003), (r * (.80 + .17 * z / h) + .0008, z + .006)], sides=40)
    for i, (a, out, z) in enumerate(((.3, .45, .60), (2.2, .50, .58), (4.0, .48, .62), (5.3, .42, .74), (1.2, .12, .80), (3.1, .20, .70))):
        crumple(m, .034 + .004 * (i % 2), (r * out * math.cos(a), r * out * math.sin(a), h * z), ("#f4f2ea", "#ffffff", "#e8e2cf", "#d9e2ea")[i % 4])


@model("Schoolbag")
def schoolbag(m, s, w, d, h):
    blue, dark = "#3d566f", "#2a3a4b"
    m.box("cloth", blue, (w, d * .72, h * .96), (0, d * .12, 0), .045, steps=4, corner=.05)
    m.box("cloth", toned(blue, .92), (w * .74, d * .34, h * .56), (0, -d * .32, .004), .030, steps=4, corner=.03)
    m.box("cloth", dark, (w * 1.004, d * .725, h * .10), (0, d * .12, .012), .006, corner=.05)
    for z, wide, y in ((.50, .62, -d * .36), ):                            # the zips
        m.box("matte", "#17191c", (w * wide, .010, .005), (0, y, h * .50), .001)
    m.box("matte", "#17191c", (w * .74, .008, .0016), (0, d * .06, h * .96), 0)
    m.box("alloy", "#b9bdc4", (.006, .004, .018), (w * .22, -d * .49, h * .43), .001)
    m.box("satin", "#c8693f", (.050, .0012, .030), (0, -d * .49 - .0006, h * .24), .0004)
    m.text("satin", "#f1ede2", "NORTH", .008, (0, -d * .49 - .0022, h * .29), FRONT)
    for a, b in (((-.045, .030), (-.030, .055)), ((-.030, .055), (.030, .055)), ((.030, .055), (.045, .030))):                # the loop it is carried by
        m.rod("cloth", dark, (a[0], d * .22, h * .90 + a[1]), (b[0], d * .22, h * .90 + b[1]), .0065, 8)
    for x in (-1, 1):                                                      # its straps, over the back
        for k in range(5):
            t0, t1 = k / 5, (k + 1) / 5
            at = lambda t: Vector((x * w * (.16 + .10 * t), d * (.40 + .22 * math.sin(math.pi * t)), h * (.88 - .74 * t)))
            m.rod("cloth", dark, at(t0), at(t1), .013, 8, .001)
    m.rod("steel", "#c9cdd2", (w * .22, -d * .50, h * .42), (w * .23, -d * .52, h * .34), .0012, 6)
    m.pebble("gloss", "#d6a640", (.020, .012, .022), (w * .23, -d * .53, h * .25), cuts=3)


@model("Guitar case")
def guitar_case(m, s, w, d, h):
    skin = "#4b3527"
    m.box("cloth", skin, (w, d, h * .60), soft=.010, steps=2, corner=.045)
    m.box("cloth", toned(skin, 1.08), (w, d, h * .40), (0, 0, h * .60), .012, steps=3, corner=.045)
    m.box("alloy", "#b59a5e", (w + .001, d + .001, .005), (0, 0, h * .585), .0008, corner=.045)
    for y in (-.36, -.12, .16, .38):
        m.box("alloy", "#c4a968", (.005, .030, .030), (w / 2 + .001, y * d, h * .46), .0015)
        m.box("alloy", "#8f7844", (.004, .018, .010), (w / 2 + .004, y * d, h * .56), .001)
    for a, b in (((-.06, 0), (-.045, .016)), ((-.045, .016), (.045, .016)), ((.045, .016), (.06, 0))):
        m.rod("cloth", "#2a1d15", (w / 2 + .004 + a[1], .02 + a[0], h * .40), (w / 2 + .004 + b[1], .02 + b[0], h * .40), .008, 8)
    m.box("cloth", "#c2ab7c", (w * .58, .004, .0004), (0, d * .30, h), 0)
    for (x, y, turn, c, words) in ((-.018, -.20, .25, "#d9cfb8", "LIVE"), (.020, .05, -.18, "#a5483a", "LOUD"), (-.010, .22, .1, "#456b7d", "ROAD CREW")):
        m.box("card", c, (.074, .044, .0004), (x, y, h), 0, turn=(0, 0, turn + math.pi / 2))
        m.text("satin", "#f3efe6" if c != "#d9cfb8" else "#2a2a2c", words, .012, (x, y, h + .0006), (0, 0, turn + math.pi / 2), wide=.060)


@model("Rolled rug")
def rolled_rug(m, s, w, d, h):
    r = h / 2
    m.turned("rug", "#a97468", [(r * .96, 0), (r, .004), (r, w - .004), (r * .96, w)], (-w / 2, 0, r), LYING, 28)
    for k in range(5):                                                     # the coil shows at its end
        a, b = r * (.96 - k * .19), r * (.96 - k * .19 - .10)
        m.turned("cloth", "#8c5a50", [(a, w), (b, w + .0004)], (-w / 2, 0, r), LYING, 24)
        m.turned("matte", "#43302b", [(b, w + .0002), (max(.0001, b - r * .09), w - .003)], (-w / 2, 0, r), LYING, 24)
    for x in (-.42, -.38, .38, .42):                                       # woven bands
        m.turned("rug", "#dcd0bc", [(r + .0006, w * (x + .5)), (r + .0006, w * (x + .5) + .022)], (-w / 2, 0, r), LYING, 28)
    for x in (-.26, .24):                                                  # tied with string
        m.turned("cloth", "#cdb98f", [(r + .0002, w * (x + .5)), (r + .0028, w * (x + .5) + .003), (r + .0002, w * (x + .5) + .006)], (-w / 2, 0, r), LYING, 24)
        m.pebble("cloth", "#cdb98f", (.016, .020, .010), (x * w + .003, -.006, h - .002), cuts=2)


@model("Yoga mat")
def yoga_mat(m, s, w, d, h):
    """Rolled up, its loose end lying against the roll, with a carrying strap round it."""
    r = h / 2
    m.turned("matte", "#4f8a80", [(r * .97, 0), (r, .003), (r, w - .003), (r * .97, w)], (-w / 2, 0, r), LYING, 40)
    for x in (-w / 2 - .0004, w / 2 - .0002):                              # the coil, in the mat's two colours
        for k in range(7):
            a = r * (.97 - k * .125)
            m.turned("matte", "#4f8a80" if k % 2 == 0 else "#d8d2c2", [(a, 0), (max(.0001, a - r * .125), 0), (max(.0001, a - r * .125), .0006), (a, .0006)], (x, 0, r), LYING, 32)
    m.box("matte", "#467b72", (w, .034, .005), (0, d * .40, 0), .0014, turn=(.12, 0, 0))
    for x in (-.27, .27):
        m.turned("cloth", "#2b2d31", [(r + .0002, 0), (r + .0022, .002), (r + .0022, .024), (r + .0002, .026)], (x * w - .013, 0, r), LYING, 40)
        m.box("satin", "#17181b", (.032, .020, .006), (x * w, 0, h + .0004), .002, steps=2)
    m.hose("cloth", "#2b2d31", curved([Vector(p) for p in ((-.27 * w, .006, h + .003), (-.16 * w, .020, h + .020), (0, .028, h + .026), (.16 * w, .020, h + .020), (.27 * w, .006, h + .003))], 6), .0045, sides=8)


@model("Skateboard")
def skateboard(m, s, w, d, h):
    """Right way up on its wheels, nose and tail turned up; grip tape on top, the plies showing along its edge."""
    n, thick, top = 48, .011, h - .024
    def lift(t):                                                           # how far the deck has risen, t from -1 to 1 along it
        k = max(0, abs(t) - .64) / .36
        return .024 * k * k * (3 - 2 * k)
    def half(t):                                                           # how wide it is there
        k = max(0, abs(t) - .72) / .28
        return w / 2 * math.sqrt(max(.0, 1 - k ** 2.4))
    across = (-1, -.9, -.6, -.2, .2, .6, .9, 1)
    def deck(material, tint, low, high, share):
        bm = bmesh.new()
        rows = []
        for i in range(n + 1):
            t = -1 + 2 * i / n
            t = math.copysign(1 - (1 - abs(t)) ** 1.5, t) if abs(t) > .5 else t * (1 - .5 ** 1.5) / .5
            hw = max(.004, half(t) * share)
            row = [(u * hw, t * d / 2 * (share if share < 1 else 1), top + lift(t) + .004 * u * u) for u in across]
            rows.append([[bm.verts.new((x, y, z + dz)) for x, y, z in row] for dz in (low, high)])
        for a, b in zip(rows, rows[1:]):
            for k in range(len(across) - 1):
                bm.faces.new((a[1][k], a[1][k + 1], b[1][k + 1], b[1][k]))
                bm.faces.new((a[0][k], b[0][k], b[0][k + 1], a[0][k + 1]))
            for k in (0, len(across) - 1):
                bm.faces.new((a[0][k], a[1][k], b[1][k], b[0][k]))
        for row in (rows[0], rows[-1]):
            for k in range(len(across) - 1):
                bm.faces.new((row[0][k], row[0][k + 1], row[1][k + 1], row[1][k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m.add(bm, material, tint)
    deck("timber", "#d9a865", -thick, -thick * .62, 1)
    deck("timber", "#b8433a", -thick * .62, -thick * .36, 1.0)
    deck("timber", "#e2b878", -thick * .36, 0, 1)
    deck("matte", "#24262a", 0, .0008, .985)
    for y in (-.29, .29):
        for a in (-1, 1):
            for b in (-1, 1):
                m.turned("steel", "#c9cdd2", [(0, .0016), (.0034, .0014), (.0040, .0004), (.0040, 0)], (a * .021, y * d + b * .030, top + .0008), sides=10)
        m.box("alloy", "#aeb4ba", (.055, .080, .010), (0, y * d, top - thick - .010), .002)
        m.box("alloy", "#8f959b", (.030, .034, .030), (0, y * d, top - thick - .036), .006, steps=2)
        m.rod("steel", "#c2c6cb", (-w * .44, y * d, .027), (w * .44, y * d, .027), .008, 10)
        for x in (-1, 1):
            m.turned("satin", "#efe6cf", [(.010, 0), (.023, .001), (.027, .006), (.027, .028), (.023, .033), (.010, .034)], (x * w * .36 - .017, y * d, .027), LYING, 28)
            m.turned("steel", "#8f959b", [(0, 0), (.009, 0), (.009, .036), (0, .036)], (x * w * .36 - .018, y * d, .027), LYING, 14)


@model("Shoe box")
def shoe_box(m, s, w, d, h):
    m.box("card", "#cf6a3c", (w - .006, d - .006, h - .030), soft=.0015)
    m.box("card", "#dd7a49", (w, d, .036), (.001, -.002, h - .036), .0015, turn=(0, 0, .012))
    m.box("card", "#f3ede0", (w * .42, .0010, .050), (-w * .16, d / 2 - .0030, h * .22), 0)
    m.text("satin", "#2a2a2c", "UK 9", .017, (-w * .16, d / 2 - .0018, h * .30), (math.pi / 2, 0, math.pi), wide=.055)
    m.text("satin", "#fbeadb", "STRIDE", .046, (0, 0, h + .0006), (0, 0, math.pi / 2), wide=d * .62)


@model("Rolled projector screen")
def projector_screen(m, s, w, d, h):
    m.box("satin", "#b9b8b2", (w - .03, d, h), soft=.014, steps=3)
    for x in (-1, 1):
        m.box("satin", "#33363b", (.018, d * 1.0, h), (x * (w / 2 - .009), 0, 0), .010, steps=2)
        m.box("steel", "#c2c6cb", (.028, d * .30, .003), (x * (w / 2 - .06), 0, h - .001), .0008)
    m.box("satin", "#2b2d31", (w * .90, .010, .004), (0, -d * .43, .006), .001)
    m.box("satin", "#2b2d31", (.060, .010, .012), (0, -d * .5, h * .16), .003, steps=2)
    m.text("satin", "#7b7f85", "CINEVIEW 180", .013, (w * .36, -d / 2 - .0004, h * .52), FRONT)


@model("Rolled blind")
def rolled_blind(m, s, w, d, h):
    r = h / 2
    m.turned("cloth", "#9aa3a8", [(r * .985, .012), (r * .985, w - .012)], (-w / 2, 0, r), LYING, 26)
    m.box("cloth", "#8f989d", (w - .024, .016, .003), (0, -d * .36, h * .20), .0008, turn=(.9, 0, 0))                  # its loose edge
    m.rod("timber", "#cfa777", (-w / 2 + .02, -d * .44, .010), (w / 2 - .02, -d * .44, .010), .008, 8)
    for x in (-1, 1):
        m.turned("satin", "#e4e3de", [(0, 0), (r * .60, 0), (r * .60, .012), (0, .012)], (x * (w / 2 - .006) - .006, 0, r), LYING, 20)
        m.turned("steel", "#c2c6cb", [(0, 0), (.008, 0), (.008, .016), (0, .016)], (x * (w / 2 - .008) - .008, 0, r), LYING, 10)
    for i in range(16):                                                    # the bead chain
        m.pebble("satin", "#eceae4", (.007, .007, .007), (w * .43 + .004 * math.sin(i), -d * .52 - .006 * i, .001), cuts=1)


@model("Tripod bag")
def tripod_bag(m, s, w, d, h):
    r = h / 2
    m.turned("cloth", "#30343a", [(0, 0), (r * .84, 0), (r * .97, .010), (r, .03), (r, w - .03), (r * .97, w - .010), (r * .84, w), (0, w)], (-w / 2, 0, r), LYING, 26)
    m.box("matte", "#121316", (w * .86, .007, .0022), (0, -.010, h - .0012), .0006)
    m.box("alloy", "#b9bdc4", (.020, .006, .004), (w * .36, -.012, h), .001)
    for x in (-.24, .24):
        m.turned("cloth", "#17181b", [(r + .0012, w * (x + .5)), (r + .0012, w * (x + .5) + .026)], (-w / 2, 0, r), LYING, 26)
    for k in range(6):
        at = lambda t: Vector((-w * .24 + w * .48 * t + .013, -r * .72 - .020 * math.sin(math.pi * t), h * .80 + .010 * math.sin(math.pi * t)))
        m.rod("cloth", "#17181b", at(k / 6), at((k + 1) / 6), .0065, 6, .0004)
    m.box("satin", "#8f959d", (.070, .0010, .020), (w * .06, -r - .0004, r - .010), 0)


@model("Paper stack")
def paper_stack(m, s, w, d, h):
    low = 0
    for i, (share, turn, colour) in enumerate(((.30, 0, "#efebdf"), (.16, .035, "#f7f5ee"), (.20, -.03, "#e9e4d6"), (.12, .05, "#f7f5ee"), (.14, -.015, "#f2eee3"), (.08, .07, "#fbfaf5"))):
        m.box("pages", colour, (w * .93, d * .92, h * share - .0004), (.004 * (i % 3 - 1), .004 * (i % 2), low), .0006, turn=(0, 0, turn))
        low += h * share
    face = lambda x, y: (x * math.cos(.07) - y * math.sin(.07), x * math.sin(.07) + y * math.cos(.07) + .004, h - .0002)
    m.printed("report", (w * .925, d * .915), face(0, -.0001), (0, 0, .07), "#fbfaf5")
    m.box("steel", "#c3c7cc", (.0012, .012, .0006), face(-w * .43, d * .40), 0, turn=(0, 0, .8))                    # its staple
    m.printed("note2", (.050, .050), (*face(w * .33, d * .34)[:2], h + .0004), (0, 0, -.05), "#d9c44a")


@model("Cable box")
def cable_box(m, s, w, d, h):
    """An open carton of leads."""
    t = .005
    for y in (-1, 1):
        m.box("board", kraft("#c9a878"), (w, t, h * .96), (0, y * (d / 2 - t / 2), 0), .0008)
    for x in (-1, 1):
        m.box("board", kraft("#c09e6e"), (t, d - 2 * t, h * .96), (x * (w / 2 - t / 2), 0, 0), .0008)
    m.box("board", kraft("#8f7450"), (w - .01, d - .01, .003), (0, 0, h * .30), 0)
    for i, (x, y, r, c, end) in enumerate(((-.118, .050, .058, "#26282c", 0), (.034, -.052, .066, "#d8d7d2", 1), (.132, .062, .050, "#3f7fae", 2), (-.110, -.082, .046, "#b5483a", 0), (.024, .086, .044, "#4a4d54", 1))):
        turns, each, tilt, low = 4, 26, .4 * i, h * .33 + .004 * (i % 2)          # each lead wound loosely in a coil, tied where it crosses
        line = []
        for k in range(turns * each + 1):
            a, t = k * 2 * math.pi / each + tilt, k / each
            q = r - .0036 * (t % 3) - .0022 * math.sin(1.7 * a + i) + .0018 * math.sin(int(t) * 2.4 + a)
            line.append(Vector((x + q * math.cos(a), y + q * math.sin(a) * .94, low + .0030 + .0026 * t + .0016 * math.sin(2 * a + t))))
        for first, away in ((True, -1), (False, 1)):                       # both its ends come away, each with its plug
            p, a = line[0 if first else -1], tilt
            way = Vector((-math.sin(a), math.cos(a) * .94, 0)) * away
            tail = [p + way * .012 + Vector((-.004 * math.cos(a), 0, .002)), p + way * .030 + Vector((-.016 * math.cos(a), -.016 * math.sin(a), .003))]
            line = [tail[1], tail[0], *line] if first else [*line, *tail]
            aim = math.atan2(*(tail[1] - tail[0]).yx)
            with m.moved(tail[1] + Vector((0, 0, -.004)), aim):
                m.box("satin", toned(c, .8), (.022, .0135, .0080), (.010, 0, 0), .0020)
                if end == 2:
                    m.box("glint", "#d9e4ea", (.016, .0115, .0080), (.027, 0, 0), .0006)
                else:
                    m.box("steel", "#d3d6db", (.013, .0112, .0045), (.0265, 0, .0018), .0004)
        m.hose("matte", c, line, .0028, 5)
        m.box("cloth", "#17181b" if i % 2 else "#c9493a", (.030, .012, .020), (x - (r - .006) * math.cos(tilt), y - (r - .006) * math.sin(tilt) * .94, low - .001), .004, turn=(0, 0, tilt))
    m.box("satin", "#1d1f23", (.052, .070, .034), (-.010, .015, h * .34), .005, steps=2, turn=(0, 0, .5))              # a charger
    m.box("pages", "#f1ede2", (.110, .0004, .046), (-w * .20, -d / 2 - .0003, h * .30), 0)
    m.text("satin", "#2f3238", "CABLES", .020, (-w * .20, -d / 2 - .0008, h * .49), FRONT, wide=.092)


@model("Console box")
def turntable(m, s, w, d, h):
    """A record player, a record on it."""
    long, back = max(w, d), min(w, d)
    top, plate = .104, "#c9ccd1"
    x0, r = -long * .5 + back * .5 - .004, back * .5 - .022                  # the middle of the record, and how big it is
    with m.moved((0, 0, 0), things.upright(m, (math.pi / 2, -math.pi / 2))):
        for x in (-1, 1):
            for y in (-1, 1):
                m.turned("satin", "#17181b", [(.018, 0), (.022, .004), (.022, .016), (0, .016)], (x * (long / 2 - .040), y * (back / 2 - .040), 0), sides=20)
        m.box("walnut", "#d9c8b6", (long, back, top - .016), (0, 0, .014), .004, steps=2, corner=.010)
        m.box("alloy", plate, (long - .014, back - .014, .0024), (0, 0, top - .002), .0008, corner=.008)
        m.turned("steel", "#aeb2b8", [(r + .006, 0), (r + .006, .012), (r + .003, .015), (r - .004, .015)], (x0, 0, top), sides=64)
        for k in range(56):                                                   # the dots round the platter's rim
            a, far = k * math.pi / 28, r + .0063
            m.flat("satin", "#33363d", [(-.0022, -.0024), (.0022, -.0024), (.0022, .0024), (-.0022, .0024)], (x0 + far * math.cos(a), far * math.sin(a), top + .0065), (math.pi / 2, 0, a + math.pi / 2))
        bands = [(r * .985, 0), (r * .955, 1), (r * .82, 1), (r * .81, 2), (r * .68, 1), (r * .67, 2), (r * .55, 1), (r * .54, 2), (r * .44, 1), (r * .43, 0), (r * .335, 0)]
        n, bm, rings, looks = 96, bmesh.new(), [], []
        for far, kind in bands:
            rings.append([bm.verts.new((far * math.cos(i * 2 * math.pi / n), far * math.sin(i * 2 * math.pi / n), .0174)) for i in range(n)])
        for (a, (_, kind)), b_ in zip(zip(rings, bands), rings[1:]):
            for i in range(n):
                bm.faces.new((b_[i], a[i], a[(i + 1) % n], b_[(i + 1) % n]))
                looks.append((kind, i))
        disc = m.add(bm, "gloss", "#101114", (x0, 0, top), as_drawn=True)
        tint = disc.data.color_attributes["Tint"].data
        for p, (kind, i) in zip(disc.data.polygons, looks):                   # grooves catch the light in two fans across the record
            for loop in p.loop_indices:
                v = disc.data.vertices[disc.data.loops[loop].vertex_index].co
                fan = abs(math.cos(math.atan2(v.y, v.x) - .5)) ** 14
                shade = (.012, .016 + .10 * fan, .006)[kind] + (.02 * fan if kind != 1 else 0)
                tint[loop].color = (shade, shade, shade * 1.08, 1)
        m.turned("gloss", "#101114", [(r * .99, .0150), (r * .99, .0172), (r * .985, .0174)], (x0, 0, top), sides=64)
        label = r * .335
        x1, y1, x2, y2 = COVERS["disc"]
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        f = bm.faces.new([bm.verts.new((label * math.cos(k * math.pi / 20), label * math.sin(k * math.pi / 20), 0)) for k in range(40)])
        for loop in f.loops:
            q = loop.vert.co / label
            loop[layer].uv = (x1 + (x2 - x1) * (.5 + q.x * .485), y1 + (y2 - y1) * (.5 + q.y * .485))
        m.add(bm, "cover", "#ffffff", (x0, 0, top + .0176), own_uv=True, as_drawn=True)
        m.turned("steel", "#d9dce0", [(.0036, 0), (.0036, .010), (0, .012)], (x0, 0, top + .0172), sides=12)
        # The arm, let down on the record.
        px, py = long * .5 - .098, back * .5 - .082
        m.turned("alloy", "#8f949c", [(.036, 0), (.036, .006), (.030, .009), (.018, .009), (.018, .026), (.013, .030), (0, .030)], (px, py, top), sides=32)
        tip = Vector((x0 + r * .60, -r * .52, top + .026))
        way = (tip - Vector((px, py, top + .036))).normalized()
        side = Vector((-way.y, way.x, 0))
        start, over = Vector((px, py, top + .036)), (tip - Vector((px, py, top + .036))).length
        m.hose("steel", "#d6d9de", [start - way * .034, start, start + way * over * .30 + side * .006, start + way * over * .62 - side * .010, start + way * over * .86 - side * .003, tip], .0046, 10)
        m.turned("satin", "#23252a", [(0, 0), (.015, .001), (.016, .004), (.016, .024), (.014, .027), (0, .027)], start - way * .062, way.to_track_quat("Z", "Y").to_euler(), 24)
        with m.moved(tuple(tip), math.atan2(way.y, way.x) - .30):
            m.box("satin", "#1b1c1f", (.040, .017, .0070), (.014, 0, -.004), .002)
            m.hose("steel", "#d6d9de", [(.026, .008, 0), (.030, .018, .002), (.040, .023, .004)], .0014, 6)
        m.box("satin", "#1b1c1f", (.012, .012, .024), (px + .010, py - .070, top), .003)
        # Start and stop, the speeds, and the slider that trims them.
        m.box("alloy", "#dfe2e6", (.040, .040, .0050), (-long / 2 + .036, -back / 2 + .036, top), .0016, corner=.003)
        for k in range(2):
            m.box("alloy", "#dfe2e6", (.020, .011, .0040), (-long / 2 + .076 + k * .025, -back / 2 + .022, top), .0012, corner=.002)
        m.box("satin", "#17181b", (.026, .120, .0008), (long / 2 - .038, -back / 2 + .080, top), 0, corner=.004)
        for k in range(9):
            m.box("satin", "#d9dce0", (.006 if k % 4 else .011, .0010, .0002), (long / 2 - .048, -back / 2 + .032 + k * .012, top + .0009), 0)
        m.box("alloy", "#dfe2e6", (.020, .012, .010), (long / 2 - .036, -back / 2 + .092, top + .0008), .0020)
        m.turned("gloss", "#c4342c", [(.0050, 0), (.0040, .0034), (0, .0040)], (-long / 2 + .036, -back / 2 + .068, top), sides=12)


def carton_tape(m, w, d, h, along=True):
    size, front = ((.048, d + .001) if along else (w + .001, .048)), .055
    m.box("tape", "#d3b98a", (*size, .0003), (0, 0, h), 0)
    if along:
        m.box("tape", "#d3b98a", (.048, .0004, front), (0, -d / 2 - .0003, h - front), 0)
    else:
        m.box("tape", "#d3b98a", (.0004, .048, front), (w / 2 + .0003, 0, h - front), 0)


@model("Long box")
def long_box(m, s, w, d, h):
    m.box("board", kraft("#c2a070"), (w, d, h), soft=.0022)
    m.box("matte", "#8a6f49", (.0014, d - .004, .0002), (0, 0, h), 0)
    carton_tape(m, w, d, h)
    m.printed("parcel", (.117, .156), (.018, -d * .20, h + .0006), (0, 0, .04), "#f1eee6")
    m.text("satin", "#5d4a30", "SHELF 4 x 80", .022, (w / 2 + .0014, d * .10, h * .5), RIGHT)
    for k in range(2):                                                     # this way up
        y = -d * .24 + k * .045
        m.flat("satin", "#5d4a30", ((-.004, -.022), (.004, -.022), (.004, .004), (.014, .004), (0, .024), (-.014, .004), (-.004, .004)), (w / 2 + .0014, y, h * .5), RIGHT)


@model("Archive box")
def cat_bed(m, s, w, d, h):
    """The cat's corner: her bed at the back, and her two bowls either side of the desk leg that stands in it."""
    front = -d / 2
    m.box("satin", "#46707a", (w - .004, .150, .003), (0, front + .077, 0), .001, corner=.020)                         # a mat under the bowls
    for x, y, long in ((-.030, front + .020, .024), (.140, front + .134, .020), (-.142, front + .136, .020)):          # with fish on it
        m.flat("satin", "#a9cbcb", [(x + long * .62 * math.cos(a), y + long * .30 * math.sin(a)) for a in (k * math.pi / 9 for k in range(18))], (0, 0, .0033))
        m.flat("satin", "#a9cbcb", [(x + long * p, y + long * q) for p, q in ((.52, 0), (.98, .32), (.86, 0), (.98, -.32))], (0, 0, .0034))
        m.flat("satin", "#46707a", ring(long * .055, 1, 8), (x - long * .36, y + long * .06, .0036))
    pick = random.Random(8)
    for x in (-1, 1):
        at, r = (x * .098, front + .078, .003), .060
        m.turned("gloss", ("#e9e4d8", "#c9583f")[x > 0], [(r * .84, 0), (r * .96, .004), (r, .036), (r * .97, .040), (r * .90, .038), (r * .80, .012), (0, .010)], at, sides=36)
        if x < 0:
            m.turned("liquid", "#b9cdd2", [(0, .029), (r * .865, .029)], at, sides=32)
        else:
            m.turned("matte", "#6b4426", [(0, .027), (r * .84, .021)], at, sides=20)
            for k in range(46):                                            # biscuits
                a, q = k * 2.4, r * .78 * ((k + .5) / 46) ** .5
                m.turned("matte", ("#8a5a32", "#a06a3a", "#74481f")[k % 3], [(.0066, .001), (.0046, .0052), (0, .0054)], (at[0] + q * math.cos(a), at[1] + q * math.sin(a), at[2] + .026 - .004 * (q / r) + .003 * pick.random()), (pick.uniform(-.5, .5), pick.uniform(-.5, .5), 0), 6)
    d = .372
    with m.moved((0, -front - d / 2, 0)):
        nest(m, s, w, d, h)


def nest(m, s, w, d, h):
    """A cat bed: a stuffed wall with a dip to step in by, fleece inside, and a cushion that has been slept on."""
    fine = [Vector((*(math.copysign(abs(f(k * math.pi / 360)) ** .56, f(k * math.pi / 360)) * o / 2 for f, o in ((math.cos, w), (math.sin, d))), 0)) for k in range(720)]
    along = np.cumsum([0] + [(fine[(k + 1) % 720] - fine[k]).length for k in range(720)])
    n, panels = 84, 12
    rim = [fine[int(np.searchsorted(along, along[-1] * k / n)) % 720] for k in range(n)]
    road = things.ROUTE[np.abs(things.ROUTE[:, 2] - s["z0"]) < 25]
    near = road[np.hypot(road[:, 0] - s["x"], road[:, 1] - s["y"]).argmin()]
    way = Vector((near[0] - s["x"], -(near[1] - s["y"]), 0)).normalized()
    pick = random.Random(5)
    lumps = [(pick.uniform(30, 70), pick.uniform(30, 70), pick.uniform(0, 6)) for _ in range(5)]

    def wall(material, colour, line, soft):
        bm, rows = bmesh.new(), []
        for shrink, z, puff in line:
            row = []
            for k, p in enumerate(rim):
                out = Vector((p.x / (w / 2) ** 1.6, p.y / (d / 2) ** 1.6, 0)).normalized()
                seam = abs(math.sin(math.pi * k * panels / n)) ** .45                      # stuffed between one seam and the next
                dip = max(0, 1 - ((p.normalized() - way).length / .80) ** 2) ** 2                # a way in, on the side of the road
                at = p - out * (shrink + puff * .0065 * (1 - seam))
                high = z - dip * .42 * max(0, z - .110) - dip * .030 * min(1, max(0, z - .110) / .05) - puff * .0050 * (1 - seam)
                if soft:                                                                   # fleece is never smooth
                    high += .0010 * sum(math.sin(a * at.x + b_ * at.y + c) for a, b_, c in lumps)
                row.append(bm.verts.new((at.x, at.y, high)))
            rows.append(row)
        return bm, rows

    def skin(material, colour, bm, rows, middle=None):
        for a, b_ in zip(rows, rows[1:]):
            for k in range(n):
                bm.faces.new((a[k], a[(k + 1) % n], b_[(k + 1) % n], b_[k]))
        if middle:
            for k in range(n):
                bm.faces.new((rows[-1][k], rows[-1][(k + 1) % n], middle))
        m.add(bm, material, colour, as_drawn=True)

    skin("cloth", "#4f6470", *wall("cloth", "", [(.012, 0, 0), (.003, .030, .6), (.001, .085, 1), (.002, h * .66, 1), (.010, h * .86, 1), (.024, h * .965, 1), (.040, h, 1)], False))
    bm, rows = wall("cloth", "", [(.040, h, 1), (.056, h * .97, 1), (.070, h * .86, 1), (.076, h * .68, .8), (.072, h * .46, .5), (.066, h * .36, 0)], True)
    for t, z in ((.96, .100), (.86, .112), (.68, .108), (.44, .090), (.20, .080)):          # the cushion, hollowed by a cat
        row = []
        for p in rows[5]:
            q = p.co * t
            row.append(bm.verts.new((q.x, q.y, z * h / .22 + .0014 * sum(math.sin(a * q.x + b_ * q.y + c) for a, b_, c in lumps))))
        rows.append(row)
    skin("cloth", "#e6dcc8", bm, rows, bm.verts.new((0, 0, .078 * h / .22)))
    m.hose("cloth", "#e6dcc8", [Vector((p.x * .998, p.y * .998, .030)) for p in rim], .0034, 5, closed=True)
    # A toy mouse that has seen better days.
    with m.moved((w * .05, -d * .10, .086 * h / .22), .9):
        m.pebble("cloth", "#7f848c", (.070, .036, .030), square=.05, cuts=3)
        for y in (-1, 1):
            m.flat("cloth", "#c98f8a", ring(.0095, 1.1, 12), (.018, y * .013, .026))
            m.turned("gloss", "#17181b", [(.0022, 0), (0, .0016)], (.026, y * .0070, .018), (0, .9, 0), 8)
        m.hose("cloth", "#c98f8a", [(-.030, 0, .012), (-.052, .010, .010), (-.066, -.004, .012), (-.086, .006, .012)], [.0030, .0026, .0022, .0012], 6)


@model("Suitcase")
def suitcase(m, s, w, d, h):
    shell = "#5d3a40"
    m.box("satin", shell, (w, d * .485, h - .022), (0, -d * .2525, .022), .024, steps=3, corner=.020)
    m.box("satin", toned(shell, .94), (w, d * .485, h - .022), (0, d * .2525, .022), .024, steps=3, corner=.020)
    m.box("matte", "#17181b", (w - .010, d * .05, h - .030), (0, 0, .026), .003)
    for i in range(9):                                                     # its ribs
        x = -w * .40 + i * w * .10
        m.box("satin", toned(shell, 1.12), (.012, .0040, h * .72), (x, -d * .495 - .0006, .022 + h * .11), .0018)
        m.box("satin", toned(shell, 1.12), (.012, d * .30, .0030), (x, -d * .25, h - .0010), .0012)
        m.box("satin", toned(shell, 1.06), (.012, d * .30, .0030), (x, d * .25, h - .0010), .0012)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("matte", "#141517", [(0, 0), (.014, 0), (.014, .012), (0, .012)], (x * w * .42 - .006, y * d * .30, .014), LYING, 16)
    m.box("satin", "#1d1f22", (.15, .020, .010), (0, 0, h + .010), .004, steps=2)
    for x in (-1, 1):
        m.box("satin", "#1d1f22", (.014, .018, .014), (x * .070, 0, h - .001), .003)
        m.box("alloy", "#b9bdc4", (.034, .030, .005), (x * .17, 0, h - .001), .0014)
    # Where it has been: stickers on the side that shows, and a tag on its handle.
    for x, y, r, one, two, word, turn in ((-.165, -.046, .036, "#e2b23c", "#8c2f24", "ROMA", .35), (.172, -.050, .038, "#2f6f8f", "#f3efe4", "OSLO", -.15), (.066, -.058, .028, "#e9e2d2", "#2f6b5c", "KYOTO", .9), (-.075, .052, .030, "#c9583f", "#f3efe4", "PORTO", -.4)):
        with m.moved((x, y, h + .0026), turn + 3 * math.pi / 4 - math.pi / 2):
            m.turned("satin", one, [(r, 0), (0, .0003)], sides=32)
            m.turned("satin", two, [(r * .90, .0005), (r * .82, .0005)], sides=32)
            m.text("satin", two, word, r * .40, (0, -r * .02, .0007), wide=r * 1.25)
            m.flat("satin", two, [(p * r, q * r) for p, q in ((-.40, .46), (0, .58), (.40, .46), (.05, .50), (.05, .34), (-.05, .34), (-.05, .50))], (0, 0, .0007))
            m.box("satin", two, (r * .8, r * .05, .0002), (0, -r * .46, .0005), 0)
    m.hose("cloth", "#b98a4a", curved([Vector((.050, .004, h + .012)), Vector((.056, .026, h + .010)), Vector((.066, .044, h + .004))], 4), .0022, 6)
    with m.moved((.094, .066, h + .0026), -.35):
        m.box("cloth", "#b98a4a", (.074, .040, .0034), (0, 0, 0), .0010, corner=.008)
        m.box("satin", "#f3efe4", (.050, .026, .0004), (.005, 0, .0034), 0)
        for k in range(3):
            m.box("satin", "#3a4a6a", ((.036, .040, .024)[k], .0016, .0002), (.002 - (.004, 0, .008)[k], .007 - .007 * k, .0038), 0)
    m.box("card", "#456b7d", (.080, .0006, .054), (-w * .22, -d * .5 - .0032, h * .55), 0, turn=(0, .12, 0))
    m.text("satin", "#f3efe6", "LISBOA", .013, (-w * .22 + .004, -d * .5 - .0042, h * .55 + .027), (math.pi / 2, .12, 0))


@model("Drawer unit")
def drawer_unit(m, s, w, d, h):
    m.box("walnut", "#cfc8c3", (w, d, h), soft=.004, steps=2)
    for face, turn, wide, off in (("front", 0, w, d / 2), ):
        for i, (z, tall) in enumerate(((.70, .26), (.38, .29), (.05, .30))):
            m.box("walnut", "#e2dbd6", (w - .024, .010, h * tall), (0, -d / 2 - .003, h * z), .002)
            m.box("alloy", "#b9bdc4", (.120, .010, .006), (0, -d / 2 - .017, h * (z + tall * .62)), .002)
            for x in (-1, 1):
                m.box("alloy", "#b9bdc4", (.006, .012, .006), (x * .054, -d / 2 - .012, h * (z + tall * .62)), .001)
    m.turned("steel", "#c9cdd2", [(.009, 0), (.008, .002), (0, .002)], (w * .40, -d / 2 - .008, h * .91), FRONT, 16)
    m.box("matte", "#1d1a18", (w - .03, d - .03, .004), (0, 0, 0), 0)


@model("Paper sack")
def paper_sack(m, s, w, d, h):
    """Two shop bags side by side: creased paper, folded in at the sides, a soft rim."""
    for x, wide, colour, word in ((-w * .245, w * .49, "#bfa27c", "MARKET"), (w * .245, w * .49, "#dcd6c8", "STUDIO")):
        # Its wall in one strip all round, inside and out. The paper has been squashed flat and opened again: it is
        # pinched in half way along its sides, and every fold still shows.
        pick, rows, plan = random.Random(word), 6, []
        a, b = wide / 2 - .001, d / 2 - .002
        for (x0, y0), (x1, y1), n in (((-a, -b), (a, -b), 11), ((a, -b), (a, 0), 4), ((a, 0), (a, b), 4), ((a, b), (-a, b), 11), ((-a, b), (-a, 0), 4), ((-a, 0), (-a, -b), 4)):
            plan += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
        creases = [(pick.uniform(0, 6.28), pick.uniform(-.8, .8), pick.uniform(.0008, .0022)) for _ in range(16)]
        grid = []
        for k in range(rows + 1):
            t, row = k / rows, []
            for i, (px, py) in enumerate(plan):
                nx, ny = (px / a, 0) if abs(px) > a - 1e-5 and abs(py) < b - 1e-5 else (0, py / b)
                off = sum(deep * (1 - abs(((px * math.cos(way) + py * math.cos(way) + (t * h) * math.sin(way)) / .05 + at) % 2 - 1) * 2) for way, at, deep in creases) * .55
                off *= min(1, t * 3)
                pinch = .014 * t * max(0, 1 - abs(py) / b) if nx else 0
                corner_ = abs(px) > a - 1e-5 and abs(py) > b - 1e-5
                off = 0 if corner_ else max(-.004, min(.0008, off)) - pinch
                row.append(Vector((x + px + (1 if nx > 0 else -1 if nx else 0) * off, py + (0 if nx else (1 if ny > 0 else -1) * off), t * h + (.0016 * math.sin(i * 1.3) + pick.uniform(-.0012, .0012)) * (k == rows))))
            grid.append(row)
        middle = Vector((x, 0, 0))
        for inner in (0, 1):
            bm = bmesh.new()
            verts = [[bm.verts.new(p if not inner else Vector((middle.x + (p.x - middle.x) * .990, p.y * .988, p.z))) for p in row] for row in grid]
            for low, high in zip(verts, verts[1:]):
                for i in range(len(plan)):
                    j = (i + 1) % len(plan)
                    q = (low[i], low[j], high[j], high[i])
                    bm.faces.new(q[::-1] if inner else q)
            m.add(bm, "board", toned(kraft(colour), .80) if inner else kraft(colour), smooth=False, as_drawn=True)
        m.box("matte", toned(colour, .50), (wide - .012, d - .014, .002), (x, 0, h * .44), 0)
        m.text("satin", "#3a4a44" if word == "MARKET" else "#8a4138", word, .026, (x, -d / 2 - .0012, h * .48), FRONT, wide=wide * .66)
        for y in (-1, 1):                                  # twisted paper handles
            points = [Vector((x + a, y * (d / 2 - .008), h * .92 + b)) for a, b in ((-.045, 0), (-.040, .040), (-.018, .056), (.018, .056), (.040, .040), (.045, 0))]
            m.hose("cloth", toned(colour, .8), curved(points, 4), .0026, 6)
        if word == "MARKET":
            things.shopping(m, x, h)
        else:                                              # a present, and more paper to wrap the next one in
            things.wrapping(m, x, h)
            box, at = (wide * .42, d * .56, h * .34), (x - wide * .24, 0, h * .46)
            m.box("card", "#40566b", box, at, .0015, turn=(0, .05, .12))
            top = Vector(at) + Vector((0, 0, box[2]))
            for size in ((box[0] * 1.01, .012, box[2] + .001), (.012, box[1] * 1.01, box[2] + .001)):
                m.box("satin", "#d9c7a0", size, at, .0004, turn=(0, .05, .12))
            for y in (-1, 1):
                line = curved([top, top + Vector((-.006, y * .014, .012)), top + Vector((.006, y * .028, .008)), top + Vector((.010, y * .012, .003)), top])
                ribbon(m, "#d9c7a0", [p + Vector((0, 0, .005)) for p in line], .010)


@model("Cabinet")
def cabinet(m, s, w, d, h):
    """A low steel cabinet: the road crosses its top. Its drawers face the player, its doors the right."""
    paint = "#8b9299"
    m.box("satin", "#2a2c30", (w - .05, d - .05, .03), soft=.002)
    m.box("satin", paint, (w, d, h - .024), (0, 0, .024), .005, steps=2)
    m.box("satin", toned(paint, .90), (w - .004, d - .004, .0004), (0, 0, h), 0, corner=.008)
    wear = random.Random(8)
    for _ in range(46):                                    # fine scratches, most of them the way things are slid about
        a, long = wear.gauss(.2, .35), wear.uniform(.012, .11)
        x, y = wear.uniform(-.46, .46) * w, wear.uniform(-.44, .44) * d
        dx, dy = math.cos(a) * long / 2, math.sin(a) * long / 2
        nx, ny = -math.sin(a) * .00035, math.cos(a) * .00035
        m.sheet("satin", toned(paint, wear.choice((.95, 1.02, .74))), [(x - dx, y - dy, h + .0006), (x + nx, y + ny, h + .0006), (x + dx, y + dy, h + .0006), (x - nx, y - ny, h + .0006)])["lies"] = True
    def fronts(long, depth, turn, n, words):
        turned = Matrix.Rotation(turn, 4, "Z")
        was, m.at = m.at, m.at @ turned
        for i in range(n):
            wide = (long - .03) / n
            x = -long / 2 + .015 + (i + .5) * wide
            m.box("satin", toned(paint, 1.06), (wide - .008, .008, h - .060), (x, -depth / 2 - .003, .042), .002)
            m.box("alloy", "#c2c6cb", (.130, .012, .010), (x, -depth / 2 - .013, h * .66), .003, steps=2)
            m.box("alloy", "#c2c6cb", (.076, .002, .030), (x, -depth / 2 - .0075, h * .76), .0006)
            m.box("pages", "#f4f1e8", (.068, .0004, .022), (x, -depth / 2 - .0087, h * .77), 0)
            m.text("satin", "#2f3238", words[i], .011, (x, -depth / 2 - .0092, h * .77 + .011), FRONT)
        m.at = was
    fronts(w, d, 0, 3, ("A - H", "I - P", "Q - Z"))
    fronts(d, w, math.pi / 2, 3, ("PRINT", "POST", "SPARES"))


@model("Printer")
def printer_side(m, s, w, d, h):
    """One side of the printer: paper and cars go through between the two."""
    m.box("satin", "#d5d7d9", (w, d, h), soft=.006, steps=2)
    m.box("satin", "#3a3d43", (w + .001, d + .001, .018), (0, 0, .004), .002)
    if s["x"] > track_paper["x"]:                                          # the cartridges behind their little door
        m.box("satin", "#c4c7ca", (w * .80, .003, h * .52), (0, -d / 2 - .001, h * .16), .001)
        for i, c in enumerate(("#2f8fb0", "#b0447a", "#d9b63a", "#1d1e21")):
            m.box("gloss", c, (.014, .002, .024), ((i - 1.5) * .022, -d / 2 - .0028, h * .34), .0006)
        for i in range(6):
            m.box("matte", "#55585e", (.0006, d * .62, .004), (w / 2 + .0004, 0, h * (.26 + .07 * i)), 0)
    else:
        m.text("satin", "#5b6068", "INKWELL", .012, (0, -d / 2 - .0006, h * .50), FRONT, wide=w * .8)
        m.box("satin", "#2f6fa0", (w * .56, .0006, .004), (0, -d / 2 - .0004, h * .36), 0)


@model("Printer lid")
def printer_lid(m, s, w, d, h):
    m.box("satin", "#4a4d53", (w, d, h * .52), soft=.005, steps=2)
    m.box("satin", "#dcdee0", (w, d, h * .46), (0, 0, h * .54), .010, steps=3, corner=.014)
    m.box("satin", "#c9ccd0", (w * .60, d * .84, .0010), (-w * .14, .004, h), .0004, corner=.010)                    # the scanner's cover
    m.box("satin", "#25272c", (w * .24, d * .80, .0016), (w * .33, 0, h), .0006, corner=.008)                        # and its controls
    m.box("gloss", "#9fd0ea", (.070, .046, .0004), (w * .33, .030, h + .0016), 0, corner=.004)
    m.text("satin", "#16324a", "READY", .010, (w * .33, .036, h + .0022))
    for i in range(6):
        m.turned("satin", "#8d929a" if i != 5 else "#5fae6d", [(.0085, 0), (.0080, .0016), (0, .0018)], (w * .33 + (i % 3 - 1) * .032, -.022 - .028 * (i // 3), h + .0016), sides=16)
    m.box("matte", "#0c0d0f", (w * .52, .0010, .012), (0, -d / 2 - .0004, h * .12), 0)


@model("Paper ream")
def ink_bottles(m, s, w, d, h):
    """Ink for the printer beside it, a bottle of each colour."""
    for i, (ink, letter) in enumerate((("#1f9fc4", "C"), ("#c93a7f", "M"), ("#efc42f", "Y"), ("#2a2c31", "K"))):
        y, r = -.145 + i * .0760, w * .34                                  # the printer stands on the far end of this strip
        with m.moved((.004 * (-1) ** i, y, 0), .10 * (i - 1.4)):
            m.turned("gloss", ink, [(0, 0), (r * .95, 0), (r, .004), (r, h * 1.16), (r * .90, h * 1.32), (r * .46, h * 1.42), (r * .46, h * 1.50)], sides=32)
            m.turned("card", "#f4f2ec", [(r + .0002, h * .18), (r + .0005, h * .20), (r + .0005, h * 1.02), (r + .0002, h * 1.04)], sides=32)
            m.turned("card", ink, [(r + .0008, h * .30), (r + .0008, h * .56)], sides=32)
            m.turned("satin", "#1b1c1f", [(r * .54, h * 1.46), (r * .56, h * 1.48), (r * .54, h * 1.80), (r * .48, h * 1.84), (0, h * 1.84)], sides=24)
            for k in range(12):                                            # ribs on the cap to turn it by
                a = k * math.pi / 6
                m.box("satin", "#1b1c1f", (.0020, .0020, h * .28), (r * .565 * math.cos(a), r * .565 * math.sin(a), h * 1.49), 0, turn=(0, 0, a))
            m.turned("satin", ink if letter != "K" else "#f4f2ec", [(r * .44, h * 1.845), (0, h * 1.848)], sides=24)
            m.text("satin", "#1b1c1f" if letter in "YK" else "#ffffff", letter, r * .52, (0, 0, h * 1.853), (0, 0, m.view - math.pi / 2 - .10 * (i - 1.4)))


@model("Ink box")
def ink_box(m, s, w, d, h):
    m.box("card", "#f0efec", (w, d, h), soft=.0014)
    m.box("card", "#23262b", (w + .0006, d * .36, h + .0004), (0, d * .32, 0), 0)
    m.text("satin", "#f4f3ee", "INK 4", .018, (0, d * .32, h + .0008), wide=w * .8)
    for i, c in enumerate(("#2f8fb0", "#b0447a", "#d9b63a", "#23262b")):
        m.flat("satin", c, ring(.0095, 1, 18), ((i - 1.5) * .022, -d * .12, h + .0004))
        m.flat("satin", c, ring(.0085, 1, 16), ((i - 1.5) * .022, -d / 2 - .0004, h * .5), FRONT)


# ------------------------------------------------------------------ the arch over the shortcut
@model("Arch pillar")
def arch_pillar(m, s, w, d, h):
    """Two painted wooden bricks, one on the other, not quite straight."""
    first = s["c"] == next(o["c"] for o in shapes if o["n"] == "Arch pillar")
    for k, c in enumerate(("#b8372c", "#2f62a8") if first else ("#3f7a55", "#d99a2b")):
        m.box("satin", c, (w - .001, d - .001, h / 2 - .0002), (0, 0, k * h / 2), .0028, turn=(0, 0, (.035, -.05)[k] * (1 if first else -1)), steps=3)


@model("Toy arch")
def toy_arch(m, s, w, d, h):
    """The brick with the round opening out of the same box, and what it says on top."""
    r, foot = h * .66, .0002
    round_ = [(r * math.cos(a), foot + r * math.sin(a)) for a in (math.pi * k / 20 for k in range(21))]
    m.cut("satin", "#dfae3a", [(d / 2, foot), (d / 2, h), (-d / 2, h), (-d / 2, foot), *round_[::-1]], w, (-w / 2, 0, 0), (math.pi / 2, 0, math.pi / 2), soft=.0022)
    m.text("satin", "#8f2a22", "SHORT CUT", w * .46, (0, 0, h + .0004), (0, 0, math.pi / 2))


# ------------------------------------------------------------------ what lines the road
@model("Edge block")
def edge_block(m, s, w, d, h):
    things.stand(m, s)


def plain(m, s, w, d, h):
    """Whatever has no model yet: its own shape with softened edges."""
    colour = toned(s["c"], .97, .14)
    if s["k"] == "can":
        r, soft = w / 2, min(.003, h * .1)
        return m.turned("satin", colour, [(0, 0), (r - soft, 0), (r, soft), (r, h - soft), (r - soft, h), (0, h)], sides=32)
    return m.box("satin", colour, (w, d, h), soft=min(.004, .1 * min(w, d, h)), steps=1)


# ------------------------------------------------------------------ marks on the road
def road_marks():
    """The start line, tape wherever the track says its edge is tape, and an arrow every so often: washi tape and paint."""
    points, edges, kinds, lid = track["points"], data["edges"], data["kinds"], data["laptop"]
    n, start = len(points), track["start"]
    makers = {}
    sheet = lambda g, *a, **k: makers.setdefault(g, Maker("Track mark", g)).sheet(*a, **k)
    metres = lambda p: (p[0] * U, -p[1] * U, p[2] * U)
    line, square = start["x"] + .25 / U, track["halfWidth"] / 6
    for row in range(3):
        for k in range(-6, 6):
            x, y, z = line + row * square, start["y"] + k * square, lid["z"] + 1.6
            sheet("work", "satin", "#17191d" if (row + k) % 2 else "#f4f2ec", [metres(p) for p in ((x, y, z), (x + square, y, z), (x + square, y + square, z), (x, y + square, z))])

    def place(i, side, up=.5):
        (x, y, z), a, b = points[i % n], points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        return (x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side, z + up)

    def level(z):
        return "work" if z > 395 or abs(z - .6 * 545) < 2 else "game" if z > 370 else None
    pick = random.Random(5)
    strips = {}
    mat = next(s for s in shapes if s["n"] == "Rug")

    def on_rug(p):
        """The rug and its woven border are thicker than the tape is."""
        return abs(p.x / U - mat["x"]) < mat["halfX"] + 1 and abs(-p.y / U - mat["y"]) < mat["halfY"] + 1 and p.z < .01

    def tape(g, colour, a, b, wide, up, along=0.0):
        """One length pulled off the roll, pressed down and torn off: straight, with ragged ends."""
        a, b = Vector(a), Vector(b)
        way = (b - a).normalized()
        side = Vector((-way.y, way.x, 0))
        bm, layer = strips.setdefault(g, (lambda x: (x, x.loops.layers.uv.new("UVMap")))(bmesh.new()))
        shade = strips.setdefault((g, "tint"), [])
        teeth, slant = 7, pick.uniform(-.0022, .0022)
        rim = []
        for end, sign in ((a, -1), (b, 1)):
            for k in range(teeth + 1):
                t = (k / teeth - .5) * sign * -1
                rag = sign * (slant * t * 2 + pick.uniform(-.0007, .0009) * (1.6 if k % 2 else 1))
                p = end + side * wide * t + way * rag
                rim.append(p + Vector((0, 0, up + (.0014 if on_rug(end) else 0))))
        f = bm.faces.new([bm.verts.new(p) for p in rim])
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        for loop in f.loops:
            p = loop.vert.co - a
            loop[layer].uv = (along + p.dot(way) / .3, (p.dot(side) + wide / 2) / .3 + along)
        shade.append([c * pick.uniform(.93, 1.02) for c in linear(colour)])

    def lay_tape(g, colour, line):
        """Tape does not bend: round a corner it goes down in short lengths, each lapping over the last."""
        kept = [line[0]]                                   # the inside of a sharp corner has all its points in one spot
        for p in line[1:]:
            if (p - kept[-1]).length > .012:
                kept.append(p)
        line = kept
        if max((a - b).length for a in line for b in line) < .09:
            return
        for _ in range(2):                                 # and the edge's own points are far apart where it bends: round them off, but not a true corner
            soft = [line[0]]
            for a, b, c in zip(line, line[1:], line[2:]):
                soft += [b.lerp(a, .25), b.lerp(c, .25)] if (b - a).angle(c - b, 0) < 1.05 else [b]
            line = soft + [line[-1]]
        wide, start, k = 6.5 * U, 0, 0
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
            bare = a.z < .01 and not on_rug((a + b) / 2)       # painter's tape on the boards: it lifts off again, and it shows
            tape(g, "#3d7fae" if bare else colour, a - way * .007 + jog, b + way * .007 - jog, wide, (.0003, .0006)[k % 2], pick.random())
            start, k = stop, k + 1

    def taped(i, at):
        z = points[i % n][2]
        g = level(z)
        return kinds[i % n][at] == "T" and all(abs(points[(i + d) % n][2] - z) < .5 for d in (-1, 1)) and not (g == "game" and abs(z - .7 * 545) > 1)
    for side, at in ((-1, 0), (1, 1)):
        i = 0
        while i < n:
            if not taped(i, at):
                i += 1
                continue
            run = [i]
            g = level(points[i][2])
            while run[-1] + 1 < n and taped(run[-1] + 1, at) and level(points[run[-1] + 1][2]) == g:
                run.append(run[-1] + 1)
            i = run[-1] + 1
            line = [Vector(metres(place(k, side * (edges[k % n] - 3.25), .3))) for k in (*run, run[-1] + 1)]
            lay_tape(g, "#efe6cf" if g == "work" else "#e9edf2" if g else "#f3eee0", line)
    for i in range(13, n, 26):
        z = points[i][2]
        if not all(abs(points[(i + d) % n][2] - z) < .5 for d in (-1, 1)):
            continue
        g = level(z)
        board = next(s for s in shapes if s["n"] == "Gaming keyboard")
        on_keys = z > 395 and points[i][1] < lid["y1"] and lid["x0"] - 40 < points[i][0] < lid["x1"] + 40 or abs(z - board["z1"]) < 12 and abs(points[i][0] - board["x"]) < board["halfX"] + 35 and abs(points[i][1] - board["y"]) < board["halfY"] + 35
        wet = any(s["k"] == "sheet" and math.hypot(points[i][0] - sum(p[0] for p in s["p"]) / len(s["p"]), points[i][1] - sum(p[1] for p in s["p"]) / len(s["p"])) < 150 for s in shapes)
        if on_keys or wet and g:
            continue
        # An arrow in three strips of orange tape.
        (x0, y0, z0), (x1, y1, _) = place(i - 1, 0, .3), place(i + 2, 0, .3)
        way = Vector((x1 - x0, y1 - y0, 0)).normalized()
        across, tip = Vector((-way.y, way.x, 0)), Vector((x1, y1, z0))
        point = lambda back, aside: Vector(metres(tip - way * back + across * aside))
        # White where it lies on the brown parcel tape.
        ink = "#f6f2e6" if min(math.hypot(tip.x - x, tip.y - y) for x, y in data["hazards"]["tape"]["path"]) < 40 else "#e8912c"
        tape(g, ink, point(58, 0), point(5, 0), 8.5 * U, .0004, pick.random())
        for k, aside in enumerate((-1, 1)):
            tape(g, ink, point(31, aside * 28), point(-1, -aside * 2.5), 8.5 * U, .0007 + .0003 * k, pick.random())
    # Small yellow ones lead through the toy arch.
    way_in = [Vector((*p, .3)) for p in data["shortcut"]["path"]]
    for a, b, t in ((way_in[0], way_in[1], -.35), (way_in[0], way_in[1], .25), (way_in[1], way_in[2], .55)):
        way, tip = (b - a).normalized(), a.lerp(b, t)
        across = Vector((-way.y, way.x, 0))
        point = lambda back, aside: Vector(metres(tip - way * back + across * aside))
        for k, aside in enumerate((-1, 1)):
            tape(None, "#f2c935", point(17, aside * 16), point(-1, -aside * 1.5), 6 * U, .0004 + .0003 * k, pick.random())
    for g in [k for k in strips if not isinstance(k, tuple)]:
        obj = Maker("Road tape", g).add(strips[g][0], "tape", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
        obj["lies"] = True
        tint = obj.data.color_attributes["Tint"].data
        for p, c in zip(obj.data.polygons, strips[g, "tint"]):
            for k in p.loop_indices:
                tint[k].color = (*c, 1)


def lid_back():
    """The laptop's screen: its shell and the black glass round the picture, which the game draws."""
    lid = data["laptop"]
    m = Maker("Laptop lid", "work")
    m.at = Matrix.Translation(((lid["x0"] + lid["x1"]) / 2 * U, -lid["y"] * U, lid["z"] * U)) @ Matrix.Rotation(lid["lean"], 4, "X")
    w, high = (lid["x1"] - lid["x0"]) * U, lid["high"] * U
    # Laid flat it reaches away from the hinge; the turn then stands it up.
    m.box("alloy", "#c3c6cb", (w, high, .0050), (0, high / 2, -.0052), .0018, steps=2, corner=.012)
    m.box("glass", "#0a0b0e", (w - .004, high - .004, .0004), (0, high / 2, -.0002), 0, corner=.010)


# ------------------------------------------------------------------ build
def build():
    lost = set()
    for s in shapes:
        if s["n"] == "Laptop lid":
            continue
        m = Maker(s["n"], s.get("g"), s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        size = (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U) if "halfX" in s else (0, 0, 0)
        make = MODELS.get(s["n"])
        if not make:
            lost.add(s["n"])
        (make or plain)(m, s, *size)
    lid_back()
    road_marks()
    print("Still plain:", ", ".join(sorted(lost)))


def join():
    """One mesh for each group that fades together, its pictures laid and its corners rounded by the light."""
    bpy.context.view_layer.update()
    groups = {}
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH":
            kit.box_project(o)
            if o.data.uv_layers.get("UVMap") is None:
                o.data.uv_layers.new(name="UVMap")
            if "tex" not in FINISHES[o.data.materials[0].name]:                # no picture to lay: one place for all, so corners can be shared
                o.data.uv_layers["UVMap"].data.foreach_set("uv", [0.0] * (2 * len(o.data.loops)))
            groups.setdefault(("lies." if o.get("lies") else "room.") + o["group"], []).append(o)
    out = []
    for g, members in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in members:
            o.select_set(True)
        bpy.context.view_layer.objects.active = members[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = o.data.name = g
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        normals = o.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=normals.name)
        out.append(o)
    return [o for o in out if o.name.startswith("room.")], [o for o in out if o.name.startswith("lies.")]


def lay_down(room, lying):
    """What lies flat on something is lit as that is: it takes its place in the light picture from what is under it, and
    joins the room. Too thin to have any of its own, it would otherwise be baked from a dot or two."""
    corners, uvs, tris = [], [], []
    for o in room:
        layer = o.data.uv_layers["Lightmap"].data
        o.data.calc_loop_triangles()
        for t in o.data.loop_triangles:
            if t.normal.z > .9:
                tris.append([len(corners) + k for k in range(3)])
                corners += [o.data.vertices[i].co.copy() for i in t.vertices]
                uvs += [Vector((*layer[i].uv, 0)) for i in t.loops]
    tree = BVHTree.FromPolygons(corners, tris)
    for o in lying:
        light = o.data.uv_layers.new(name="Lightmap")
        for p in o.data.polygons:
            middle, held = Vector(p.center), None
            for loop in p.loop_indices:
                v = o.data.vertices[o.data.loops[loop].vertex_index].co
                spot, _, at, _ = tree.ray_cast(v + Vector((0, 0, .0012)), Vector((0, 0, -1)), .03)
                if spot is None:
                    spot, _, at, _ = tree.find_nearest(v)
                light.data[loop].uv = barycentric_transform(spot, *(corners[i] for i in tris[at]), *(uvs[i] for i in tris[at])).xy
                if held is None:
                    held, (a, b, c) = light.data[loop].uv.copy(), tris[at]
                    scale = max((uvs[i] - uvs[k]).length / max(1e-6, (corners[i] - corners[k]).length) for i, k in ((a, b), (b, c), (c, a)))
            # A piece half on one thing and half on another would be stretched right across the picture.
            here = lambda k: o.data.vertices[o.data.loops[k].vertex_index].co
            if any((light.data[k].uv - held).length > 1.6 * scale * (here(k) - here(p.loop_indices[0])).length + .002 for k in p.loop_indices):
                for k in p.loop_indices:
                    light.data[k].uv = held
        under = bpy.data.objects["room." + o.name[len("lies."):]]
        bpy.ops.object.select_all(action="DESELECT")
        o.hide_render = False
        o.select_set(True)
        under.select_set(True)
        bpy.context.view_layer.objects.active = under
        bpy.ops.object.join()


def islands(bm, layer):
    """The pieces the light picture is cut into."""
    seen = set()
    for start in bm.faces:
        if start in seen:
            continue
        island, stack = [], [start]
        seen.add(start)
        while stack:
            f = stack.pop()
            island.append(f)
            for loop in f.loops:
                for other in loop.edge.link_loops:
                    near = other.face
                    if near in seen or near is f:
                        continue
                    if (loop[layer].uv - other.link_loop_next[layer].uv).length < 1e-6 and (loop.link_loop_next[layer].uv - other[layer].uv).length < 1e-6:
                        seen.add(near)
                        stack.append(near)
        yield island


def widen(objects, least=2.4):
    """An edge a millimetre wide falls between the dots of the light picture, and shows as a black line: give every piece
    at least a couple of dots each way."""
    count = 0
    for o in objects:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer = bm.loops.layers.uv["Lightmap"]
        for island in islands(bm, layer):
            loops = [loop for f in island for loop in f.loops]
            uv = np.array([loop[layer].uv[:] for loop in loops])
            low, size = uv.min(axis=0), np.maximum(np.ptp(uv, axis=0), 1e-7)
            grow = np.maximum(1, least / SIZE / size)
            if (grow > 1).any():
                count += 1
                for loop, p in zip(loops, uv):
                    loop[layer].uv = low + (p - low) * grow
        bm.to_mesh(o.data)
        bm.free()
    print("Thin pieces widened in the light picture:", count)


def pack_light(objects):
    """Where each face finds its light: every face its share of one picture, more for what cars drive on."""
    for o in objects:
        o.data.uv_layers.new(name="Lightmap")
        o.data.uv_layers.active = o.data.uv_layers["Lightmap"]
        o.data.uv_layers["UVMap"].active_render = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=0, area_weight=.5, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    # The undersides are never seen and the walls hardly: they get less.
    for o in objects:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer = bm.loops.layers.uv["Lightmap"]
        for island in islands(bm, layer):
            area = sum(f.calc_area() for f in island)
            up = sum(f.normal.z * f.calc_area() for f in island) / max(area, 1e-12)
            share = .12 if up < -.5 else .6 if up < .4 else 1
            if o.name == "room." and area > 12:
                share *= .75                                 # the floor: big, and evenly lit
            for f in island:
                for loop in f.loops:
                    loop[layer].uv *= share
        bm.to_mesh(o.data)
        bm.free()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    pack = lambda: bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=2.2 / SIZE, shape_method="AABB")
    pack()
    bpy.ops.object.mode_set(mode="OBJECT")
    widen(objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    pack()
    bpy.ops.object.mode_set(mode="OBJECT")


# ------------------------------------------------------------------ light
def at_the_wall():
    """Everything beyond this, in metres, is the back wall or hangs on it."""
    wall = next(s for s in shapes if s["n"] == "Wall.back")
    return -(wall["y"] + wall["halfY"]) * U - .03


def glass_wall(materials):
    """The sun comes in through the back wall as if that were glass, like the Garage Shed's: whatever is on it stops no
    sunlight. office-render.ts leaves the same out of what shades the car (sunComesOver). Gives back how to undo it."""
    undo = []
    for mat in materials:
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        link = out.inputs["Surface"].links[0]
        new = [nt.nodes.new(k) for k in ("ShaderNodeNewGeometry", "ShaderNodeSeparateXYZ", "ShaderNodeMath", "ShaderNodeLightPath", "ShaderNodeMath", "ShaderNodeBsdfTransparent", "ShaderNodeMixShader")]
        where, split, past, path, both, clear, mix = new
        past.operation, past.inputs[1].default_value, both.operation = "GREATER_THAN", at_the_wall(), "MULTIPLY"
        for a, b in ((where.outputs["Position"], split.inputs[0]), (split.outputs["Y"], past.inputs[0]), (past.outputs[0], both.inputs[0]), (path.outputs["Is Shadow Ray"], both.inputs[1]),
                     (both.outputs[0], mix.inputs[0]), (link.from_socket, mix.inputs[1]), (clear.outputs[0], mix.inputs[2])):
            nt.links.new(a, b)
        undo.append((nt, link.from_socket, out.inputs["Surface"], new))
        nt.links.new(mix.outputs[0], out.inputs["Surface"])

    def back_again():
        for nt, a, b, nodes in undo:
            for n in nodes:
                nt.nodes.remove(n)
            nt.links.new(a, b)
    return back_again


def bake(objects):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"                              # baking on an Apple graphics chip crashes Blender 4.2
    scene.cycles.samples = SAMPLES
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 5
    image = bpy.data.images.new("OfficeLight", SIZE, SIZE, float_buffer=True, alpha=False)
    added, relief = [], []
    for mat in {slot.material for o in objects for slot in o.material_slots}:
        nt = mat.node_tree
        for link in [l for l in nt.links if l.to_socket.name == "Normal" and l.to_node.type == "BSDF_PRINCIPLED"]:
            relief.append((nt, link.from_socket, link.to_socket))
            nt.links.remove(link)
        # Bare metal takes no diffuse light, so it would bake black: bake it as paint.
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        for link in list(bsdf.inputs["Metallic"].links):
            relief.append((nt, link.from_socket, link.to_socket))
            nt.links.remove(link)
        bsdf["metal"] = bsdf.inputs["Metallic"].default_value
        bsdf.inputs["Metallic"].default_value = 0
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image
        nt.nodes.active = node
        added.append((nt, node, bsdf, mat))
    settings = scene.render.bake
    settings.use_pass_color, settings.margin, settings.target = False, 4, "IMAGE_TEXTURES"
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    world = scene.world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs[0].default_value = (*SKY_COLOUR, 1)
    lamp = bpy.data.lights.new("Sun", "SUN")
    lamp.energy, lamp.color, lamp.angle = SUN * math.pi, SUN_COLOUR, SUN_WIDE
    sun = bpy.data.objects.new("Sun", lamp)
    x, up, y = track["toSun"]
    sun.rotation_euler = Vector((x, -y, up)).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    # Big windows on the player's side give the soft light a direction.
    glow = bpy.data.lights.new("Window", "AREA")
    glow.shape, glow.size, glow.size_y, glow.energy, glow.color = "RECTANGLE", 5.5, 2.2, 95, (.93, .97, 1)
    window = bpy.data.objects.new("Window", glow)
    window.location = (4.6, -4.2, 2.6)
    window.rotation_euler = (window.location - Vector((-.6, .4, .3))).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(window)
    total = np.zeros((SIZE, SIZE, 3), np.float32)
    for name, sky, sun_on, passes in (("sky", SKY, False, {"DIRECT", "INDIRECT"}), ("bounced sun", 0, True, {"INDIRECT"})):
        background.inputs[1].default_value = sky
        sun.hide_render, window.hide_render = not sun_on, sun_on
        for o in LAMPS:
            o.hide_render = sun_on
        undo = glass_wall({mat for _, _, _, mat in added}) if sun_on else None
        print(f"Baking {name}: {SIZE}px, {SAMPLES} samples, {time.perf_counter() - began:.0f} s in", flush=True)
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, uv_layer="Lightmap")
        kit.denoise_image(image)
        total += np.array(image.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[::-1, :, :3]
    # How much of the sun reaches each spot past everything that stands still, 0 to 1. The game's own sun shines through this.
    shade = bpy.data.images.new("OfficeShade", SHADE_SIZE, SHADE_SIZE, float_buffer=True, alpha=False)
    for _, node, _, _ in added:
        node.image = shade
    print(f"Baking shadows: {SHADE_SIZE}px, {SHADE_SAMPLES} samples, {time.perf_counter() - began:.0f} s in", flush=True)
    scene.cycles.max_bounces, settings.margin = 0, 6

    def sunlight(shadows, samples):
        lamp.use_shadow, scene.cycles.samples = shadows, samples
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT"}, uv_layer="Lightmap")
        px = np.empty(SHADE_SIZE * SHADE_SIZE * 4, np.float32)
        shade.pixels.foreach_get(px)
        return px.reshape(SHADE_SIZE, SHADE_SIZE, 4)

    past = sunlight(True, SHADE_SAMPLES)
    all_of_it = sunlight(False, 4)[:, :, :3].sum(2)
    past[:, :, :3] = np.clip(past[:, :, :3].sum(2) / np.maximum(all_of_it, .02), 0, 1)[:, :, None]
    shade.pixels.foreach_set(past.ravel())
    kit.denoise_image(shade)
    px = np.empty(past.size, np.float32)
    shade.pixels.foreach_get(px)
    shadows = np.clip(px.reshape(past.shape)[::-1, :, 0], 0, 1)
    lamp.use_shadow = True
    undo()
    for nt, node, bsdf, _ in added:
        nt.nodes.remove(node)
        bsdf.inputs["Metallic"].default_value = bsdf["metal"]
    for nt, a, b in relief:
        nt.links.new(a, b)
    sun.hide_render = window.hide_render = False
    background.inputs[1].default_value = SKY
    return total, shadows


def save_shade(shadows, quality=82):
    path = os.path.join(OUT, "office-shade.webp")
    image = bpy.data.images.new("_shade", SHADE_SIZE, SHADE_SIZE, alpha=False)
    image.colorspace_settings.is_data = True
    grey = shadows[::-1, :, None]
    image.pixels.foreach_set(np.concatenate([grey, grey, grey, np.ones_like(grey)], 2).astype(np.float32).ravel())
    image.file_format, image.filepath_raw = "WEBP", path
    image.save(quality=quality)
    bpy.data.images.remove(image)
    print(f"Shadow file: {os.path.getsize(path) / 1e6:.2f} MB, {time.perf_counter() - began:.0f} s in")


def light_along(objects, light):
    """The soft light on the ground at every fourth point of the road, for whatever drives there."""
    tris, uvs = [], []
    for o in objects:
        mesh, layer = o.data, o.data.uv_layers["Lightmap"].data
        mesh.calc_loop_triangles()
        for t in mesh.loop_triangles:
            if t.normal.z > .5:
                tris.append([mesh.vertices[i].co[:] for i in t.vertices])
                uvs.append([layer[i].uv[:] for i in t.loops])
    a, b, c = np.array(tris).transpose(1, 0, 2)
    uvs = np.array(uvs)
    area = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    area = np.where(np.abs(area) < 1e-12, 1e-12, area)
    out = []
    for x, y, z in track["points"][::4]:
        px, py, pz = x * U, -y * U, z * U
        u = ((b[:, 1] - c[:, 1]) * (px - c[:, 0]) + (c[:, 0] - b[:, 0]) * (py - c[:, 1])) / area
        v = ((c[:, 1] - a[:, 1]) * (px - c[:, 0]) + (a[:, 0] - c[:, 0]) * (py - c[:, 1])) / area
        h = u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2]
        inside = (u > -1e-4) & (v > -1e-4) & (u + v < 1 + 1e-4) & (h < pz + .012) & (h > pz - .3)
        if not inside.any():
            out.append(out[-1] if out else [.5, .5, .5])
            continue
        k = np.flatnonzero(inside)[np.argmax(h[inside])]
        s, t = uvs[k][0] * u[k] + uvs[k][1] * v[k] + uvs[k][2] * (1 - u[k] - v[k])
        out.append([round(float(n), 3) for n in light[min(SIZE - 1, int((1 - t) * SIZE)), min(SIZE - 1, int(s * SIZE))]])
    return out


def render_env():
    """The room all round, seen from over the first desk, with the ceiling and tall windows that the game never shows."""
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
    x0, x1, y0, y1, top = -3.4, 3.6, -2.8, 2.7, 2.5
    pane("Ceiling", [(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], (1, .97, .92), .55)
    for a, b in (((x0, y1), (x1, y1)), ((x0, y0), (x0, y1)), ((x0, y0), (x1, y0)), ((x1, y0), (x1, y1))):
        low = 2.4 if a[1] == b[1] == y1 or a[0] == b[0] == x0 else 0
        pane("Upper wall", [(*a, low), (*b, low), (*b, top), (*a, top)], (.92, .88, .80), .34)
    for i in range(4):                                       # tall panes with bars between, right and in front
        y = y0 + .35 + i * 1.25
        for z in (.35, 1.35):
            pane("Pane", [(x1 - .02, y, z), (x1 - .02, y + 1.12, z), (x1 - .02, y + 1.12, z + .92), (x1 - .02, y, z + .92)], (.90, .96, 1), 7)
            x = x0 + 1.9 + i * 1.25
            pane("Pane", [(x, y0 + .02, z), (x + 1.12, y0 + .02, z), (x + 1.12, y0 + .02, z + .92), (x, y0 + .02, z + .92)], (.90, .96, 1), 5)
    # The game's camera looks down 20 degrees off vertical, so whatever lies flat mirrors the ceiling 20 degrees the other
    # way. A skylight in four panes hangs just off that spot: it slides over coffee, glass and car roofs as they go by.
    for i in range(2):
        for k in range(2):
            x, y = -3.22 + i * .40, 1.72 + k * .40
            pane("Pane", [(x, y, top - .02), (x + .38, y, top - .02), (x + .38, y + .38, top - .02), (x, y + .38, top - .02)], (.93, .97, 1), 3.2)
    cam_data = bpy.data.cameras.new("_Env")
    cam_data.type, cam_data.panorama_type = "PANO", "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("_Env", cam_data)
    spot = data["hazards"]["cradle"]
    cam.location = (spot["x"] * U + .35, -spot["y"] * U, spot["z"] * U + .30)
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1024, 512, 100
    scene.cycles.samples, scene.cycles.use_denoising = 32 if QUICK else 96, True
    scene.view_settings.view_transform = "Standard"
    raw = os.path.join(tempfile.gettempdir(), "office-env.exr")
    scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "16"
    scene.render.filepath = raw
    print("Rendering the panorama", flush=True)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(raw, check_existing=False)
    w, h = image.size
    pixels = np.array(image.pixels[:], np.float32).reshape(h, w, 4)
    os.remove(raw)
    rgb = pixels[::-1, :, :3].copy()
    # Below the horizon it sees the one notebook beside it: grey that, or all the chrome in the room turns blue.
    low = rgb[h // 2:]
    low += (low.mean(axis=2, keepdims=True) - low) * .65
    kit.save_rgbm(os.path.join(OUT, "office-env.webp"), rgb)
    for o in (cam, *extra):
        bpy.data.objects.remove(o)


def export(objects):
    for o in objects:                                        # what no camera sees from above need not be sent
        bm = bmesh.new()
        bm.from_mesh(o.data)
        hidden = [f for f in bm.faces if f.normal.z < -.6]
        bmesh.ops.delete(bm, geom=hidden, context="FACES")
        bm.to_mesh(o.data)
        bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    path = os.path.join(OUT, "office-room.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=84, export_lights=False, export_cameras=False)
    kit.slim_glb(path)
    tighten(path)
    print(f"Room: {os.path.getsize(path) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in objects)} faces, {len(objects)} groups")


def only_used(doc, views):
    """Leave out the lists that no mesh or picture refers to any more, and number the rest again."""
    prims = [p for m in doc["meshes"] for p in m["primitives"]]
    kept = sorted({k for p in prims for k in (p["indices"], *p["attributes"].values())})
    place = {k: i for i, k in enumerate(kept)}
    for p in prims:
        p["indices"] = place[p["indices"]]
        p["attributes"] = {name: place[k] for name, k in p["attributes"].items()}
    doc["accessors"] = [doc["accessors"][k] for k in kept]
    holders = [*doc["accessors"], *doc.get("images", [])]
    held = sorted({h["bufferView"] for h in holders})
    place = {k: i for i, k in enumerate(held)}
    for h in {id(h): h for h in holders}.values():
        h["bufferView"] = place[h["bufferView"]]
    doc["bufferViews"] = [doc["bufferViews"][k] for k in held]
    return [views[k] for k in held]


def tighten(path):
    """Leave out what faces away from the game's camera, and store colours in 8 bits and corners in 16 in place of full floats."""
    with open(path, "rb") as f:
        raw = f.read()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + length]), raw[28 + length:]
    views = [bytes(blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in doc["bufferViews"]]
    # Things of the same shape share their lists of corners in the file: give each its own, since the next step renumbers them.
    taken = set()
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        for holder, key in [(prim, "indices"), *((prim["attributes"], k) for k in prim["attributes"])]:
            accessor = doc["accessors"][holder[key]]
            if holder[key] in taken or accessor["bufferView"] in {doc["accessors"][k]["bufferView"] for k in taken}:
                views.append(views[accessor["bufferView"]])
                doc["bufferViews"].append(dict(doc["bufferViews"][accessor["bufferView"]]))
                doc["accessors"].append(dict(accessor, bufferView=len(views) - 1))
                holder[key] = len(doc["accessors"]) - 1
            taken.add(holder[key])
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        if "tex" not in FINISHES[doc["materials"][prim["material"]]["name"]]:
            prim["attributes"].pop("TEXCOORD_0", None)       # it has no picture, so where one would lie need not be sent
    views = only_used(doc, views)
    kit.drop_unseen(doc, views)
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            accessor = doc["accessors"][prim["attributes"]["COLOR_0"]]
            if accessor["componentType"] in (5126, 5123):        # the exporter writes 16-bit numbers when a colour comes with its fourth one
                wide = 4 if accessor["type"] == "VEC4" else 3
                values = np.frombuffer(views[accessor["bufferView"]], "<f4").reshape(-1, wide) if accessor["componentType"] == 5126 else np.frombuffer(views[accessor["bufferView"]], "<u2").reshape(-1, wide) / 65535
                packed = np.full((len(values), 4), 255, "u1")                      # spaced as the eye sees them: the game undoes that
                packed[:, :wide] = np.round(np.clip(values, 0, 1) ** (1 / 2.2) * 255)
                views[accessor["bufferView"]] = packed.tobytes()
                accessor.update(componentType=5121, normalized=True, type="VEC4")
                accessor.pop("min", None)
                accessor.pop("max", None)
                doc["bufferViews"][accessor["bufferView"]]["byteStride"] = 4
        # Where its corners are, in 16-bit steps of a cube round the mesh (a tenth of a millimetre at most): its node carries the cube.
        places = [doc["accessors"][prim["attributes"]["POSITION"]] for prim in mesh["primitives"]]
        spots = [np.frombuffer(views[a["bufferView"]], "<f4").reshape(-1, 3).astype(np.float64) for a in places]
        low = np.min([p.min(axis=0) for p in spots], axis=0)
        size = float(np.max([p.max(axis=0) for p in spots] - low))
        for accessor, p in zip(places, spots):
            packed = np.zeros((len(p), 4), "<u2")
            packed[:, :3] = np.round((p - low) / size * 65535)
            views[accessor["bufferView"]] = packed.tobytes()
            doc["bufferViews"][accessor["bufferView"]]["byteStride"] = 8
            accessor.update(componentType=5123, normalized=True, min=packed[:, :3].min(axis=0).tolist(), max=packed[:, :3].max(axis=0).tolist())
        (node,) = [n for n in doc["nodes"] if n.get("mesh") == doc["meshes"].index(mesh)]
        assert not {"translation", "rotation", "scale", "matrix"} & set(node), "the room's meshes are exported where they stand"
        node.update(translation=low.tolist(), scale=[size] * 3)
    lay_pictures(doc, views)
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted({*doc.get(key, []), "KHR_mesh_quantization", "KHR_texture_transform"})
    out = bytearray()
    for view, part in zip(doc["bufferViews"], views):
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(part)
        out += part
    out += b"\0" * (-len(out) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text
                + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))


def lay_pictures(doc, views):
    """Where each picture lies on things, in 16-bit steps of all the ground that picture covers: its material carries how much that is."""
    laid = {}
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        if "TEXCOORD_0" in prim["attributes"]:
            laid.setdefault(prim["material"], []).append(doc["accessors"][prim["attributes"]["TEXCOORD_0"]])
    for number, accessors in laid.items():
        spots = [np.frombuffer(views[a["bufferView"]], "<f4").reshape(-1, 2).astype(np.float64) for a in accessors]
        low, high = np.min([p.min(axis=0) for p in spots], axis=0), np.max([p.max(axis=0) for p in spots], axis=0)
        size = np.maximum(high - low, 1e-6)
        for accessor, p in zip(accessors, spots):
            views[accessor["bufferView"]] = np.round((p - low) / size * 65535).astype("<u2").tobytes()
            doc["bufferViews"][accessor["bufferView"]].pop("byteStride", None)
            accessor.update(componentType=5123, normalized=True)
            accessor.pop("min", None)
            accessor.pop("max", None)
        material = doc["materials"][number]
        look = material.get("pbrMetallicRoughness", {})
        for picture in (look.get("baseColorTexture"), look.get("metallicRoughnessTexture"), *(material.get(k) for k in ("normalTexture", "occlusionTexture", "emissiveTexture"))):
            if picture:
                assert "KHR_texture_transform" not in picture.get("extensions", {}) and not picture.get("texCoord")
                picture.setdefault("extensions", {})["KHR_texture_transform"] = dict(offset=low.tolist(), scale=size.tolist())
        print(f"{material['name']}: {size.max():.1f} pictures across, laid to {size.max() / 65535 * 2048:.3f} of a dot")


def layout_mark():
    """Which layout the art was built from: test/office.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "laptop", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


def note_backs():
    """What stands behind the edge blocks, for build-office.mjs to make solid."""
    with open(os.path.join(HERE, "backs.json"), "w") as f:
        f.write(json.dumps({"layout": layout_mark(), "backs": {n: things.BACKS[n] for n in sorted(things.BACKS)}}).replace('}, "', '},\n"') + "\n")
    print(len(things.BACKS), "things reach back behind their edge blocks. If backs.json has changed, run: node art/office/build-office.mjs")


if __name__ == "__main__":                                   # art/games/build_games_art.py borrows the functions above
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "--backs" in ARGS:
        for s in things.EDGES:
            things.stand(None, s)
        note_backs()
        sys.exit()
    build()
    note_backs()
    if "--save" in ARGS:
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "office.blend"), compress=True)
    room, lying = join()
    for o in lying:
        o.hide_render = True
    pack_light(room)
    if "--keep-light" in ARGS:
        bpy.context.scene.render.engine = "CYCLES"
        light = kit.load_light(os.path.join(OUT, "office-lightmap.webp"))[::-1]
        SIZE = light.shape[0]
    else:
        light, shadows = bake(room)
        save_shade(shadows)
        light = np.maximum(light, .06)                      # nowhere is quite black: what stands over the road fades to let a car be seen
        kit.save_light(os.path.join(OUT, "office-lightmap.webp"), light)
    lay_down(room, lying)
    if not QUICK:                                                # a draft keeps the reflections it has
        render_env()
    json.dump({"layout": layout_mark(), "every": 4, "light": light_along(room, light)}, open(os.path.join(OUT, "office-light.json"), "w"), separators=(",", ":"))
    export(room)
