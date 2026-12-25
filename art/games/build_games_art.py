"""Build, light and export what the games room looks like, from its layout. Run headless after build-games.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/games/build_games_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials: no bake
    ... -- --save       also write games.blend beside this script, to look round in Blender

It works as art/office/build_office_art.py does and borrows its light, packing and export; the models are made with its
making.py. It reads src/assets/games/games-track.json, so what you see stands where the cars hit it. Shapes with no model in
MODELS stay plain. It writes, into src/assets/games: games-room.glb, games-lightmap.webp, games-shade.webp, games-env.webp and
games-light.json."""
import hashlib
import json
import math
import os
import random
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
import room_models                                                      # noqa: E402
from making import FINISHES, FRONT, RIGHT, Maker, U, ring, toned         # noqa: E402

ARGS = office.ARGS
OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "games"), tempfile.mkdtemp()
FILES = ("room.glb", "lightmap.webp", "shade.webp", "env.webp")
data = json.load(open(os.path.join(OUT, "games-track.json")))
track, shapes = data["track"], data["shapes"]

# The borrowed functions work on this room, and write where this script picks their files up.
office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.data = {**data, "hazards": {"cradle": {"x": 1070, "y": -1207, "z": 425}}}      # where the panorama is taken from: over the pool table
office.SKY, office.SKY_COLOUR = .46, (.84, .91, 1)                      # an evening room: the lamp over the table does the rest
making.PRINT.clear()
making.PRINT.update(json.load(open(os.path.join(HERE, "textures", "games-print.json"))))
making.COVERS.clear()
making.COVERS.update(json.load(open(os.path.join(HERE, "textures", "games-boards.json"))))
FINISHES["print"]["tex"], FINISHES["cover"]["tex"] = "games-print", "games-boards"
FINISHES.update({
    "baize": dict(tex="baize", tile=.26, uv="", relief=.9),
    "mahogany": dict(tex="mahogany", tile=.944, uv="grain", relief=.5, long=2.013, boards=8, shine=1.35),
    "parquet": dict(tex="parquet", tile=.84, uv="", relief=.7),
    "leather": dict(tex="plastic", tile=.12, uv="vary", relief=1, shine=.9),
    "bag": dict(rough=1, shiny=0),
    "chalk": dict(rough=.95, shiny=.1, clear=.8),
    "dust": dict(rough=.95, shiny=.1, clear=.13),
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
# The road's tape: brass yellow, red where the table under it is pale, and turquoise for the arrows.
TAPE, TAPE_PALE, ARROW = "#eab83a", "#cf3a34", "#27c4c6"
FELT, POLISH, BRASS, IVORY = "#17794b", "#ffffff", "#b8903f", "#f1ead6"
MODELS, laid = dict(room_models.MODELS), room_models.laid


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep


# ------------------------------------------------------------------ the room
@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    """Panelled in dark green to above the table's height, a moulded rail along it, and warm plaster over that."""
    along, tall, dado = w > d, 2.5, 1.02
    long, green, line = (w if along else d), "#2b4a40", "#24413a"
    m.box("wall", "#cdb893", (w, d, tall), soft=0)

    def on(material, colour, t, z, wide, high, out, thick, soft=.004, steps=1):
        """t: along the wall from its middle; out: how far off it."""
        if along:
            return m.box(material, colour, (wide, thick, high), (t, -d / 2 - out - thick / 2, z), soft, steps=steps)
        return m.box(material, colour, (thick, wide, high), (w / 2 + out + thick / 2, t, z), soft, steps=steps)
    on("painted", green, 0, 0, long, dado, 0, .006, 0)
    on("painted", green, 0, 0, long, .15, .006, .012, .005, 2)
    on("painted", green, 0, dado - .035, long, .035, .006, .020, .007, 2)
    on("painted", green, 0, dado - .055, long, .020, .006, .010, .005, 2)
    count = round(long / .62)
    for k in range(count):
        t, wide = -long / 2 + (k + .5) * long / count, long / count - .13
        for z, high in ((.22, .40), (.70, .235)):
            for e in (-1, 1):                              # a moulding round each panel, and the panel's raised field
                on("painted", line, t + e * (wide / 2 - .008), z, .016, high, .006, .008, .003)
                on("painted", line, t, z + (0 if e < 0 else high - .016), wide, .016, .006, .008, .003)
            on("painted", green, t, z + .045, wide - .09, high - .09, .006, .007, .006)
    middle = s["x"] * U + 3.8 if along else 2.95 + s["y"] * U

    def framed(name, t, z, wide, high):
        on("mahogany", POLISH, t, z - high / 2 - .028, wide + .056, high + .056, 0, .022, .005, 2)
        on("satin", BRASS, t, z - high / 2 - .006, wide + .012, high + .012, .020, .003, .001)
        m.printed(name, (wide, high), (t, -d / 2 - .0236, z) if along else (w / 2 + .0236, t, z), FRONT if along else RIGHT)
    if along:
        # The scoring string over the table: wooden beads on a wire, every fifth one dark, some of them slid along.
        a, b, z = 4.98 - middle, 6.58 - middle, 1.20
        out = -d / 2 - .0152                                  # close enough that the sun passes it by, like the wall
        m.rod("alloy", "#c9cbd0", (a, out, z), (b, out, z), .0016, 6)
        for x in (a, b):
            on("mahogany", POLISH, x, z - .045, .03, .09, 0, .027, .006, 2)
        x = a + .035
        for k in range(50):
            x += .0215 + (.22 if k == 17 else 0)
            m.turned("satin", "#33231a" if k % 5 == 4 else "#c99a5a", [(.004, -.0098), (.0125, -.006), (.0145, 0), (.0125, .006), (.004, .0098)], (x, out, z), (0, math.pi / 2, 0), 12)
        framed("rules", 4.62 - middle, 1.40, .24, .32)
        framed("triangle", 6.98 - middle, 1.40, .30, .40)
        framed("poster a", 1.35 - middle, 1.42, .33, .44)
        framed("lid1", 1.95 - middle, 1.42, .33, .396)
        framed("lid0", 2.95 - middle, 1.42, .33, .396)
        framed("poster b", 3.55 - middle, 1.42, .33, .44)
    else:
        for name, y, wide, high in (("lid2", .55, .33, .396), ("lid3", 1.10, .33, .396), ("poster b", 3.85, .39, .52), ("triangle", 4.55, .39, .52), ("poster a", 5.25, .39, .52)):
            framed(name, middle - y, 1.44, wide, high)


@model("Pool table")
def pool_table(m, s, w, d, h):
    """Mahogany rails with pearl sights, brass corners, leather pockets and green cloth. Sizes as in build-games.mjs: the wood is
    65 mm of each 130 mm cushion, the cloth nose the other half, and the pockets open where the layout has its holes."""
    bed, top, half = .10, .135, .06                        # heights over the foot of this shape
    ix, iy = w / 2 - .13, d / 2 - .13                      # the bed's half size
    corners = [(sx * (ix - .015), sy * (iy - .015)) for sx in (-1, 1) for sy in (-1, 1)]
    middles = [(0, sy * (iy + .02)) for sy in (-1, 1)]

    # The cloth on the slate: the very faces cars drive on, less what the wood covers.
    bm, x0, y0 = bmesh.new(), s["x"], s["y"]
    for p in (q["p"] for q in shapes if q["k"] == "sheet" and q["n"] == "bench" and q.get("g") == "pool" and q["c"] == "#2f8a63"):
        at = [((x - x0) * U, (y0 - y) * U) for x, y, _ in p]
        cx, cy = sum(x for x, _ in at) / len(at), sum(y for _, y in at) / len(at)
        if abs(cx) > ix + .068 or abs(cy) > iy + .085 or abs(cy) > iy + .005 and .075 < abs(cx) < ix - .08 or abs(cx) > ix + .005 and abs(cy) < iy - .08:
            continue
        bm.faces.new([bm.verts.new((x, y, bed)) for x, y in at])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    for f in bm.faces:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    m.add(bm, "baize", FELT, smooth=False, as_drawn=True)

    # The pockets: a stitched leather collar on the side away from the cloth, and a throat that narrows to a dark bag.
    for x, y in corners + middles:
        out = math.atan2(y, x) if x else math.copysign(math.pi / 2, y)
        if x:
            out = math.atan2(math.copysign(1, y), math.copysign(1, x))
        reach = 1.95 if x else 1.30
        # A hole must not shine, or from above it looks like a ball: each step down is darker than the one before.
        steps = ((half + .0005, bed + .0005), (half, bed - .010), (half - .003, bed - .028), (half - .008, bed - .048), (half - .012, bed - .066), (.0001, bed - .067))
        for (r0, z0), (r1, z1), colour in zip(steps, steps[1:], ("#6b4a35", "#4a3225", "#2a1d17", "#120d0b", "#050404")):
            bm = bmesh.new()
            a, b = ([bm.verts.new((x + r * math.cos(k * math.pi / 20), y + r * math.sin(k * math.pi / 20), z)) for k in range(40)] for r, z in ((r0, z0), (r1, z1)))
            for k in range(40):
                bm.faces.new((b[k], b[(k + 1) % 40], a[(k + 1) % 40], a[k]))
            obj = m.add(bm, "bag", colour, as_drawn=True)
            if sum((Vector((x, y, p.center.z + .05)) - p.center).dot(p.normal) for p in obj.data.polygons) < 0:
                obj.data.flip_normals()
        for lift, wide, colour, material in ((0, .0085, "#3a2a22", "leather"), (.0052, .0011, "#cdb588", "matte")):
            arc = [(x + (half + .009) * math.cos(out + t), y + (half + .009) * math.sin(out + t), top - .002 + lift * 1.5) for t in (-reach + k * reach / 14 for k in range(29))]
            m.hose(material, colour, arc, wide, 8, flat=.8)
        bm, n = bmesh.new(), 28                            # the leather under the collar, down to the cloth
        rows = [[bm.verts.new((x + (half + .002) * math.cos(out + t), y + (half + .002) * math.sin(out + t), z)) for t in (-reach + k * 2 * reach / n for k in range(n + 1))] for z in (bed - .001, top - .003)]
        for k in range(n):
            bm.faces.new((rows[0][k + 1], rows[0][k], rows[1][k], rows[1][k + 1]))
        m.add(bm, "leather", "#33261f", as_drawn=True)

    # The wooden rails: one board to each side of every pocket, cut round the middle ones.
    face, foot = .065, .070
    for sy in (-1, 1):
        for sx in (-1, 1):
            inner, outer = sy * (d / 2 - face), sy * d / 2
            arc = [(sx * (half + .010) * math.cos(t), sy * (iy + .02) + sy * (half + .010) * math.sin(t)) for t in (k * math.pi / 2 / 8 for k in range(9))]
            arc = [(x, y) for x, y in arc if abs(y) >= abs(inner)]
            edge = [(sx * .0006, outer), (sx * .0006, sy * (iy + .02 + half + .010)), *arc[::-1], (arc[0][0], inner), (sx * (w / 2 - .1), inner), (sx * (w / 2 - .1), outer)]
            m.cut("mahogany", POLISH, edge, top - foot, (0, 0, foot), soft=.004)
    for sx in (-1, 1):
        m.box("mahogany", POLISH, (d - .2, face, top - foot), (sx * (w / 2 - face / 2), 0, foot), .004, (0, 0, math.pi / 2), 2)
    # Brass corners, rounded outside, with a screw at each end.
    for sx in (-1, 1):
        for sy in (-1, 1):
            X, Y, r, arm = w / 2 + .002, d / 2 + .002, .045, .145
            turn = [(X - r + r * math.cos(t), Y - r + r * math.sin(t)) for t in (k * math.pi / 2 / 8 for k in range(9))]
            line = [(X, Y - arm), *turn, (X - arm, Y), (X - arm, Y - face - .002), (X - face - .014, Y - face - .002), (X - face - .002, Y - face - .014), (X - face - .002, Y - arm)]
            m.cut("alloy", BRASS, [(sx * x, sy * y) for x, y in line], top - foot + .003, (0, 0, foot - .001), soft=.003, smooth=False)
            for x, y in ((X - arm + .018, Y - face / 2), (X - face / 2, Y - arm + .018)):
                m.turned("alloy", "#a98443", [(0, .0008), (.0038, .0008), (.0046, 0)], (sx * x, sy * y, top + .0022), sides=12)

    # The cushions: cloth over rubber, level behind and falling to a nose that overhangs the bed.
    def cushion(a, b, inward):
        """a, b: its nose's ends on the bed's edge. inward: the way to the middle of the table."""
        a, b, inward = Vector((*a, 0)), Vector((*b, 0)), Vector((*inward, 0))
        way = (b - a).normalized()
        profile = [(-face, top - .001), (-.030, top - .0005), (-.012, top - .0015), (-.003, top - .0045), (0, top - .0085), (-.001, top - .013), (-.014, bed + .001)]
        bm, rows = bmesh.new(), []
        cuts = [0, .004, *(k / 6 for k in range(1, 6)), .996, 1]
        for t in cuts:
            row = []
            for back, z in profile:
                # Cut back towards the pocket behind the nose, and rounded over at the very end.
                more = .026 * min(1, -back / face) * (1 - 2 * t)
                drop = .003 if t in (0, 1) else 0
                row.append(bm.verts.new(a + (b - a) * t - way * more + inward * (back - drop * (back > -.02)) + Vector((0, 0, z - drop * (z > top - .01)))))
            rows.append(row)
        for p, q in zip(rows, rows[1:]):
            for k in range(len(profile) - 1):
                bm.faces.new((p[k], p[k + 1], q[k + 1], q[k]))
        for row in (rows[0], rows[-1]):
            foot_of = bm.verts.new((row[0].co.x, row[0].co.y, bed + .001))
            bm.faces.new([*row, foot_of])
        m.add(bm, "baize", toned(FELT, .97), smooth=True)
    gap = .075
    for sy in (-1, 1):
        for sx in (-1, 1):
            ends = sorted(((sx * gap, sy * iy), (sx * (ix - gap), sy * iy)))
            cushion(*ends, (0, -sy))
    for sx in (-1, 1):
        cushion((sx * ix, -iy + gap), (sx * ix, iy - gap), (-sx, 0))

    # Sights: pearl diamonds let into the wood.
    pearl = lambda x, y, long: m.flat("gloss", "#f3efe2", [(x + (.0115 if long else .0060), y), (x, y + (.0060 if long else .0115)), (x - (.0115 if long else .0060), y), (x, y - (.0060 if long else .0115))], (0, 0, top + .0004)).__setitem__("lies", True)
    for sy in (-1, 1):
        for k in (-3, -2, -1, 1, 2, 3):
            pearl(k * ix / 4, sy * (d / 2 - face / 2), True)
    for sx in (-1, 1):
        for k in (-1, 0, 1):
            pearl(sx * (w / 2 - face / 2), k * iy / 2, False)

    # The frame below: a deep apron with a moulding, and the maker's plate on the side towards the player.
    for sy in (-1, 1):
        m.box("mahogany", "#d9cfca", (w - .05, .022, .115), (0, sy * (d / 2 - .036), foot - .115), .003)
        m.box("mahogany", POLISH, (w - .03, .030, .016), (0, sy * (d / 2 - .032), foot - .118), .006, steps=3)
    for sx in (-1, 1):
        m.box("mahogany", "#d9cfca", (d - .05, .022, .115), (sx * (w / 2 - .036), 0, foot - .115), .003, (0, 0, math.pi / 2))
        m.box("mahogany", POLISH, (d - .03, .030, .016), (sx * (w / 2 - .032), 0, foot - .118), .006, (0, 0, math.pi / 2), 3)
    m.printed("plate", (.15, .052), (-.42, -d / 2 + .0245, foot - .055), FRONT)

    # What play leaves on the cloth: the foot spot, the string line, and chalk where the cue ball starts.
    def lies(obj):
        obj["lies"] = True
        return obj
    spot = data["hazards"]["pool"]["balls"][1]["path"][0]
    local = lambda x, y: ((x - x0) * U, (y0 - y) * U)
    lies(m.flat("matte", "#191c1f", ring(.0075, 1, 16), (*local(*spot), bed + .0004)))
    lies(m.flat("chalk", "#dfe9e2", [(-ix / 2 - .0012, -iy + .004), (-ix / 2 + .0012, -iy + .004), (-ix / 2 + .0012, iy - .004), (-ix / 2 - .0012, iy - .004)], (0, 0, bed + .0004)))
    cue = local(*data["hazards"]["pool"]["balls"][0]["path"][0])
    for k in range(22):
        x, y = (cue[0] + m.random.gauss(0, .07), cue[1] + m.random.gauss(0, .06)) if k < 12 else (m.random.uniform(-ix, ix) * .9, m.random.uniform(-iy, iy) * .9)
        r, turn = m.random.uniform(.006, .017), m.random.uniform(0, 3)
        blot = [(x + r * (1 + .30 * math.sin(3 * a + k)) * math.cos(a + turn), y + r * .6 * (1 + .30 * math.sin(2 * a + k)) * math.sin(a + turn)) for a in (i * math.pi / 8 for i in range(16))]
        if abs(y) < iy - .02 and abs(x) < ix - .02:
            lies(m.flat("dust", "#cfe4ef", blot, (0, 0, bed + .0005 + k * .00002)))


@model("Cushion", "Pocket corner")
def made_with_the_table(*_):
    pass


@model("Pool table leg")
def pool_leg(m, s, w, d, h):
    m.box("mahogany", POLISH, (w, d, .13), (0, 0, h - .13), .006, steps=2)
    m.box("alloy", BRASS, (w * .93, d * .93, .008), (0, 0, h - .138), .002)
    m.turned("mahogany", POLISH, [(.030, .06), (.034, .10), (.040, .30), (.046, .42), (.043, .47), (.034, .50), (.046, .525), (.046, h - .138)], sides=28)
    m.box("mahogany", POLISH, (w * .86, d * .86, .055), (0, 0, .018), .010, steps=2)
    m.turned("alloy", BRASS, [(0, 0), (.040, 0), (.043, .004), (.043, .014), (.036, .020), (0, .020)], sides=24)


@model("Triangle rack")
def triangle_rack(m, s, w, d, h):
    """Beech, its sides steamed to shape. The balls in it are the game's: small-things.ts."""
    r, wall_, base, side = .022, .013, -d / 2, w / 2
    apex = [(0, d / 2 - r * 1.05), (-side + r * 1.12, base + r), (side - r * 1.12, base + r)]

    def outline(radius):
        out = []
        for (x, y), mid in zip(apex, (math.pi / 2, math.pi * 7 / 6, math.pi * 11 / 6)):
            out += [(x + radius * math.cos(mid + t), y + radius * math.sin(mid + t)) for t in (-math.pi / 3 + k * math.pi / 3 / 5 for k in range(11))]
        return out
    outer, inner = outline(r), outline(r - wall_)
    n, soft = len(outer), .003
    mid = lambda a, b, t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    bm, rows = bmesh.new(), []
    for t, z in ((0, 0), (0, h - soft), (.22, h), (.78, h), (1, h - soft), (1, 0)):
        rows.append([bm.verts.new((*mid(a, b, t), z)) for a, b in zip(outer, inner)])
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    m.add(bm, "timber", "#e2b06e", as_drawn=True)


@model("Ball box")
def ball_box(m, s, w, d, h):
    lid = .034
    m.box("card", "#23513f", (w - .008, d - .008, h - .004), soft=.002)
    m.box("card", "#1f4a3a", (w, d, lid), (0, 0, h - lid - .0004), .0025, steps=2)
    m.printed("ball box", (w - .006, d - .006), (0, 0, h))
    for x, y, long, turn in ((0, -d / 2 - .0004, w, 0), (w / 2 + .0004, 0, d, math.pi / 2)):
        m.printed("ball side", (long - .006, lid - .004), (x, y, h - lid / 2), (math.pi / 2, 0, turn))


@model("Chalk")
def chalk(m, s, w, d, h):
    turn = .16 if s["y"] > -1400 else .12 * math.sin(s["x"])             # those by the pocket were set down by hand, each a little askew
    m.box("matte", "#3f8fc9", (w - .002, d - .002, h), soft=.002, turn=(0, 0, turn))
    with m.moved(turn=turn):
        for x, y, side in ((0, -d / 2 + .0008, 0), (w / 2 - .0008, 0, math.pi / 2)):
            m.printed("chalk", (w - .004, h * .62), (x, y, h * .36), (math.pi / 2, 0, side))
        m.flat("matte", "#2f78b0", ring(.0098, 1, 20), (0, 0, h + .0002))
        m.flat("matte", "#286796", ring(.0060, 1, 16), (.001, -.0005, h + .0004))


# ------------------------------------------------------------------ the giant cards
@model("Card box")
def card_box(m, s, w, d, h):
    """What the first card leans on: the box the giant cards came in."""
    m.box("card", "#8f2230", (w, d, h - .002), soft=.003, steps=2)
    m.printed("card box", (w - .008, d - .008), (0, 0, h - .0016))
    for x, y, long, turn in ((0, -d / 2 - .0004, w, 0), (w / 2 + .0004, 0, d, math.pi / 2)):
        m.printed("card box side", (long - .008, h * .62), (x, y, h * .48), (math.pi / 2, 0, turn))


@model("Card ramp")
def under_the_card(*_):
    pass


# ------------------------------------------------------------------ what has no model yet, and marks on the road
def sheets():
    """The flat faces of whatever is still plain, one mesh for each colour, and the giant cards."""
    ramps = {(q.get("g") or "", q["c"]): [] for q in shapes if q["k"] == "sheet" and q["n"] == "ramp"}
    many = {}
    for q in shapes:
        if q["k"] != "sheet" or q["n"] == "bench" and q.get("g") == "pool" or q["n"] == "pit" and q.get("g") == "pool":
            continue
        if q["n"] == "ramp" and q["c"] in ("#f4f0e6", "#d9564a") and (q["p"][0][1] < -545 * 1):
            ramps[(q.get("g") or "", q["c"])].append(q["p"])
        else:
            many.setdefault((q.get("g") or "", q["c"], q["n"]), []).append(q["p"])
    laid("card first", None, ramps[("", "#f4f0e6")], (0, -1))
    laid("card up", "pool", ramps[("pool", "#f4f0e6")], (0, -1))
    laid("card down", "cards", ramps[("cards", "#d9564a")], (0, -1))
    for (g, colour, name), faces in many.items():
        if f"{name}|{g}|{colour}" in room_models.SHEETS:
            room_models.SHEETS[f"{name}|{g}|{colour}"](g or None, colour, faces)
            continue
        m, bm = Maker(name, g), bmesh.new()
        for p in faces:
            f = bm.faces.new([bm.verts.new((x * U, -y * U, z * U)) for x, y, z in p])
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        m.add(bm, "parquet" if name == "floor" else "satin", "#ffffff" if name == "floor" else toned(colour, .97, .14), smooth=False, as_drawn=True)


def road_marks():
    """The start line, tape wherever the track says its edge is tape, and a tape arrow every so often."""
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

    def place(i, side, ahead=0.0, up=.5):
        a, b = points[i % n], points[(i + 1) % n]
        x, y, z = (p + (q - p) * ahead for p, q in zip(a, b))
        a, b = points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        return (x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side, z + up)
    top = lambda p: next((r["g"] for r in roofs if abs(r["x"] - p[0]) < r["halfX"] and abs(r["y"] - p[1]) < r["halfY"] and abs(r["z1"] - p[2]) < 45), None)
    pick, strips = random.Random(5), {}
    (rx0, ry1), (rx1, ry0) = room_models.at(room_models.RUG[0], room_models.RUG[3]), room_models.at(room_models.RUG[1], room_models.RUG[2])
    # The rug is thicker than the tape is.
    on_rug = lambda p: p[2] < .01 and rx0 < p[0] < rx1 and min(ry0, ry1) < p[1] < max(ry0, ry1)

    def from_join(p):
        """How far this is from where two squares of a chessboard meet, where it is dark."""
        x, y = p.x / U, -p.y / U
        for b in shapes:
            if b["n"] == "Chessboard" and abs(b["x"] - x) < b["halfX"] and abs(b["y"] - y) < b["halfY"]:
                square = b["halfX"] / 4
                return min(min(v % square, square - v % square) for v in (x - b["x"], y - b["y"]))
        return 0

    def tape(g, colour, a, b, wide, up):
        """One length pulled off the roll, pressed down and torn off, as in the home office: straight, with ragged ends."""
        a, b = Vector(a), Vector(b)
        way, along = (b - a).normalized(), pick.random()
        side, teeth, slant, rim = Vector((-way.y, way.x, 0)), 5, pick.uniform(-.0022, .0022), []
        for end, sign in ((a, -1), (b, 1)):
            for k in range(teeth + 1):
                t = (k / teeth - .5) * -sign
                rim.append(end + side * wide * t + way * sign * (slant * t * 2 + pick.uniform(-.0007, .0009) * (1.6 if k % 2 else 1)) + Vector((0, 0, up + (.0040 if on_rug(end) else 0))))
        if g not in strips:
            bm = bmesh.new()
            strips[g] = bm, bm.loops.layers.uv.new("UVMap"), []
        bm, layer, tints = strips[g]
        # On a board, each square has its own place in the light picture: short pieces take the light of what is right under them.
        pieces = 1 if g in (None, "pool") else max(1, round((b - a).length / .016))
        rims = [bm.verts.new(p) for p in rim]
        cuts = [[bm.verts.new(a.lerp(b, k / pieces) + side * wide * e + Vector((0, 0, up))) for e in (-.5, .5)] for k in range(1, pieces)]
        ends = [rims[:teeth + 1], *cuts, rims[:teeth:-1]]                       # each from one side of the tape to the other
        shade = [c * pick.uniform(.93, 1.02) for c in office.linear(colour)]
        for one, two in zip(ends, ends[1:]):
            loop = [*one, *reversed(two)]                                       # facing up, starting where its light is taken from
            if sum(p.co.x * q.co.y - q.co.x * p.co.y for p, q in zip(loop, loop[1:] + loop[:1])) < 0:
                loop.reverse()
            best = max(range(len(loop)), key=lambda k: from_join(loop[k].co))
            f = bm.faces.new(loop[best:] + loop[:best])
            for corner in f.loops:
                p = corner.vert.co - a
                corner[layer].uv = (along + p.dot(way) / .3, (p.dot(side) + wide / 2) / .3 + along)
            tints.append(shade)

    def lay(g, colour, line):
        """Tape does not bend: round a corner it goes down in short lengths, each lapping over the last."""
        kept = [line[0]]
        for p in line[1:]:
            if (p - kept[-1]).length > .012:
                kept.append(p)
        if max((a - b).length for a in kept for b in kept) < .06:
            return
        for _ in range(2):
            soft = [kept[0]]
            for a, b, c in zip(kept, kept[1:], kept[2:]):
                soft += [b.lerp(a, .25), b.lerp(c, .25)] if (b - a).angle(c - b, 0) < 1.05 else [b]
            kept = soft + [kept[-1]]
        start, k = 0, 0
        while start < len(kept) - 1:
            stop = start + 1
            while stop + 1 < len(kept):
                a, b = kept[start], kept[stop + 1]
                chord = (b - a).normalized()
                if (b - a).length > .34 or on_rug(a) != on_rug(b) or max(((p - a) - chord * (p - a).dot(chord)).length for p in kept[start:stop + 2]) > .0011:
                    break
                stop += 1
            a, b = kept[start], kept[stop]
            way = (b - a).normalized()
            jog = Vector((-way.y, way.x, 0)) * pick.uniform(-.0007, .0007)
            tape(g, colour, a - way * .007 + jog, b + way * .007 - jog, 6.5 * U, (.0003, .0006)[k % 2])
            start, k = stop, k + 1

    flat = lambda i, far=1: all(abs(points[(i + k) % n][2] - points[i % n][2]) < .5 for k in range(-far, far + 1))
    for side, at in ((-1, 0), (1, 1)):
        i = 0
        while i < n:
            stuck = lambda k: data["kinds"][k % n][at] == "T" and flat(k)
            if not stuck(i):
                i += 1
                continue
            run = [i]
            while run[-1] + 1 < n and stuck(run[-1] + 1) and abs(points[run[-1] + 1][2] - points[i][2]) < .5:
                run.append(run[-1] + 1)
            i, g, z = run[-1] + 1, top(points[run[0]]), points[run[0]][2]
            lay(g, TAPE_PALE if g not in (None, "pool") else TAPE, [Vector(metres(place(k, side * (data["edges"][k % n] - 3.25), 0, .3))) for k in run])
    for i in range(13, n, 26):
        if not flat(i, 2):
            continue
        # An arrow in three strips of tape, the size and shape of those in the garage and the home office.
        g, (x0, y0, z0), (x1, y1, _) = top(points[i]), place(i - 1, 0, 0, .3), place(i + 2, 0, 0, .3)
        way = Vector((x1 - x0, y1 - y0, 0)).normalized()
        across, tip = Vector((-way.y, way.x, 0)), Vector((x1, y1, z0))
        point = lambda back, aside: Vector(metres(tip - way * back + across * aside))
        tape(g, ARROW, point(58, 0), point(5, 0), 8.5 * U, .0004)
        for k, aside in enumerate((-1, 1)):
            tape(g, ARROW, point(31, aside * 28), point(-1, -aside * 2.5), 8.5 * U, .0007 + .0003 * k)
    for g, (bm, _, tints) in strips.items():
        obj = Maker("Road tape", g).add(bm, "tape", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
        obj["lies"] = True
        tint = obj.data.color_attributes["Tint"].data
        for p, c in zip(obj.data.polygons, tints):
            for k in p.loop_indices:
                tint[k].color = (*c, 1)


def build():
    lost = set()
    for s in shapes:
        if s["k"] == "sheet":
            continue
        m = Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s.get("heading", 0))
        make = MODELS.get(s["n"])
        if not make:
            lost.add(s["n"])
        (make or office.plain)(m, s, 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U)
    sheets()
    room_models.around()
    road_marks()
    print("Still plain:", ", ".join(sorted(lost)))


def lamps():
    """Three shades on a bar over the pool table, out of the picture: what they light is all there is to see of them."""
    table = next(s for s in shapes if s["n"] == "Pool table")
    for k in (-1, 0, 1):
        light = bpy.data.lights.new("Table lamp", "SPOT")
        light.energy, light.color, light.spot_size, light.spot_blend, light.shadow_soft_size = 11, (1, .80, .55), math.radians(96), .85, .075
        lamp = bpy.data.objects.new("Table lamp", light)
        lamp.location = (table["x"] * U + k * .62, -table["y"] * U, .78 + .92)
        bpy.context.scene.collection.objects.link(lamp)
        office.LAMPS.append(lamp)
    # One over the property game, one over the chessboards, and the television's own light on what is in front of it.
    for x, y, z, power in ((6.02, 2.75, 1.75, 7), (2.7, 2.35, 1.75, 10)):
        light = bpy.data.lights.new("Pendant", "SPOT")
        light.energy, light.color, light.spot_size, light.spot_blend, light.shadow_soft_size = power, (1, .82, .60), math.radians(100), .9, .09
        lamp = bpy.data.objects.new("Pendant", light)
        lamp.location = (*room_models.at(x, y), z)
        bpy.context.scene.collection.objects.link(lamp)
        office.LAMPS.append(lamp)
    glow = bpy.data.lights.new("Television light", "AREA")
    glow.energy, glow.color, glow.shape, glow.size, glow.size_y = 5, (.50, .72, 1), "RECTANGLE", 1.3, .7
    glow = bpy.data.objects.new("Television light", glow)
    glow.location = (*room_models.at(.16, 2.5), .76)
    glow.rotation_euler = Vector((-1, 0, 0)).to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(glow)
    office.LAMPS.append(glow)


def layout_mark():
    """Which layout the art was built from: test/games-room.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
build()
if "--save" in ARGS:
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "games.blend"), compress=True)
room, lying = office.join()
for o in lying:
    o.hide_render = True
office.pack_light(room)
lamps()
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = office.kit.load_light(os.path.join(OUT, "games-lightmap.webp"))[::-1]
    office.SIZE = light.shape[0]
else:
    light, shadows = office.bake(room)
    office.save_shade(shadows)
    light = np.maximum(light, .06)
    office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), light)
office.lay_down(room, lying)
if not office.QUICK or not os.path.exists(os.path.join(OUT, "games-env.webp")):
    for lamp in office.LAMPS:                               # seen in the balls and in car roofs
        if lamp.name.startswith("Television"):
            continue
        disc = making.ring(.13, 1, 24)
        mesh = bpy.data.meshes.new("Shade")
        mesh.from_pydata([(*(Vector(p) + lamp.location.xy), lamp.location.z) for p in disc], [], [range(len(disc))])
        glow = bpy.data.materials.new("Shade")
        glow.use_nodes = True
        glow.node_tree.nodes.clear()
        emit, out = glow.node_tree.nodes.new("ShaderNodeEmission"), glow.node_tree.nodes.new("ShaderNodeOutputMaterial")
        emit.inputs[0].default_value, emit.inputs[1].default_value = (1, .84, .62, 1), 9
        glow.node_tree.links.new(emit.outputs[0], out.inputs[0])
        mesh.materials.append(glow)
        shade = bpy.data.objects.new("Shade", mesh)
        shade.visible_diffuse = shade.visible_shadow = False
        bpy.context.scene.collection.objects.link(shade)
        lamp.hide_render = False
    office.render_env()
json.dump({"layout": layout_mark(), "every": 4, "light": office.light_along(room, light)}, open(os.path.join(OUT, "games-light.json"), "w"), separators=(",", ":"))
office.export(room)
for name in FILES:
    if os.path.exists(os.path.join(DRAFT, "office-" + name)):
        shutil.move(os.path.join(DRAFT, "office-" + name), os.path.join(OUT, "games-" + name))
shutil.rmtree(DRAFT)
print(f"Done in {time.perf_counter() - office.began:.0f} s")
