"""Models for everything solid on the Beach, made with the office's making.py. `MODELS` has one for each kind of shape in the layout;
`build()` makes those and whatever the layout has no shape for: the sand itself, the sheets of water, the lines drawn in the sand.
build_beach_art.py puts them together and lights them."""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from beach_plan import *                                                # noqa: F401,F403
from beach_plan import ROAD, X, Y, at, back, beside, from_castle, in_hole, in_pool, low_water, nearest, off_road, on_rocks, on_towel, run
import build_office_art as office
import making
from making import FINISHES, Maker, linear, ring, toned                 # noqa: F401

HERE = os.path.dirname(os.path.abspath(__file__))
making.lettering = lambda: bpy.data.fonts.load(os.path.join(HERE, "..", "nursery", "textures", "Fredoka-SemiBold.ttf"), check_existing=True)
MODELS = {}
curved = lambda points, steps=4: making.curved([Vector(p) for p in points], steps)
SEA_DEEP = .16                                                          # metres of water over the sand where the sea's sheet is white: as `deepest` in beach-sea.ts


def depth(share):
    """How deep water stands, 0 to 1, as the brightness of a corner of its sheet. Never black: a black thing takes no light when
    that is baked, and its sheet would be dark in the game. beach-sea.ts turns it back."""
    return [.12 + .88 * min(1, max(0, share))] * 3

own = lambda name, tile, uv="", shiny=.10, **more: dict(tex=name, tile=tile, uv=uv, rough=.93, shiny=shiny, **more)
FINISHES.update({
    "sand": own("sand", .36, relief=.5),
    "packed": own("sand", .2, "vary", relief=.35),                      # sand that has been patted, moulded or dug: the sandcastle, the pies
    "drawn": dict(rough=.95, shiny=.08),                                # a line scratched into the sand
    "stone": own("rockface", .6, shiny=.16, relief=1),                  # the rocks, from above
    "rock": own("rock", .22, "vary", .2),                               # pebbles and boulders (the Garden's picture)
    "barnacles": own("barnacles", .14, "vary", .12, relief=1),
    "old": dict(tex="lumber", tile=.42, uv="grain", relief=.6, long=1, boards=4),
    "new": dict(tex="timber", tile=.42, uv="grain", relief=.5, long=1, boards=4),
    "bark": own("bark", .2, "grain", .15, long=1, boards=1, relief=.5),
    "sawn": dict(tex="sawn", tile=1, uv="own", rough=.85, shiny=.15),
    "terry": dict(tex="terry", tile=.16, uv="", relief=1),              # the Bathroom's towelling
    "canvas": own("canvas", .05, "vary", relief=.6),
    "sea": dict(rough=.06, shiny=.6),                                   # src/beach/beach-sea.ts draws the water: these are only its sheets
    "pool": dict(rough=.06, shiny=.6),
    "wood": dict(rough=.8, shiny=.2),
    "slate": dict(rough=.55, shiny=.3),
    "jelly": dict(rough=.12, shiny=.6),                                 # clear: beach-look.ts lets the sand show through it
    "shell": dict(rough=.5, shiny=.35),
    "rubber": dict(rough=.7, shiny=.2),
    "cloth": dict(rough=.9, shiny=.1),
    "chalk": dict(rough=.95, shiny=.1),
    "leafy": dict(rough=1, shiny=0),
})
theirs = making.picture


SHARP = {"sand": 768, "sand-nrm": 512, "barnacles": 384, "barnacles-nrm": 384, "rock": 512, "bark": 512, "terry": 512}


def picture(name, plain=False):
    """A surface's picture: the Beach's own, or one of the Garden's, the Bathroom's or the Bedroom's, before the office's and the garage's."""
    for folder in ("beach", "garden", "bathroom", "bedroom"):
        path = os.path.join(HERE, "..", folder, "textures", name + ".png")
        if os.path.exists(path):
            image = bpy.data.images.load(path, check_existing=True)
            if image.size[0] > SHARP.get(name, 4096):         # no screen shows more of these than this
                image.scale(SHARP[name], SHARP[name])
                image.pack()
            if plain:
                image.colorspace_settings.name = "Non-Color"
            return image
    return theirs(name, plain)


making.picture = picture


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep


def waves(seed, sizes, each=3):
    """Lumps of several sizes that never repeat: gives a function of x, y between about -1 and 1. sizes: how many metres across."""
    rng = np.random.default_rng(seed)
    parts = [(rng.normal(0, 1, 2) / np.linalg.norm(rng.normal(0, 1, 2) + 1e-9) * 2 * math.pi / size * rng.uniform(.7, 1.3), rng.uniform(0, 6.283), 1 / (k + 1) ** .5) for k, size in enumerate(sizes) for _ in range(each)]
    total = sum(w for _, _, w in parts)
    return lambda x, y: sum(w * np.sin(x * a[0] + y * a[1] + p) for a, p, w in parts) / total * 1.9


# ------------------------------------------------------------------ the sand
LUMPS, FINE, DAMP = waves(5, (.9, .45, .22, .13)), waves(9, (.11, .07, .045)), waves(13, (1.6, .7, .3))
ROADS = np.array([(p[1], p[2], p[3], p[4]) for p in ROAD])
LOW_ROADS = ROADS[np.abs(ROADS[:, 2]) < .02]
CHANNEL = [Vector((x * U, -y * U)) for x, y in hazards["channel"]]
SAND, DAMP_SAND, WET_SAND = "#e0d3b8", "#b8a68a", "#94846b"


def near_road(x, y):
    """How far a spot (Blender's axes) is outside the road on the sand: below 0 on it."""
    return float((np.hypot(LOW_ROADS[:, 0] - x, LOW_ROADS[:, 1] - y) - LOW_ROADS[:, 3]).min())


def smooth(v):
    t = min(1.0, max(0.0, v))
    return t * t * (3 - 2 * t)


def off_line(x, y, line):
    """How far a spot is from a line through some points."""
    best = 9.0
    for a, b in zip(line, line[1:]):
        t = max(0, min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b - a).length_squared or 1)))
        best = min(best, math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t))
    return best


def steps():
    """Where bare feet have gone over the dry sand, well away from the road: each a heel and a ball, as x, y, which way, how big."""
    rng, out = random.Random(17), []
    for (x0, y0), (x1, y1), stride in (((5.9, 1.75), (5.55, 3.75), .31), ((2.95, 1.75), (3.05, 3.35), .27), ((.9, 2.2), (1.9, 3.7), .3), ((6.4, 1.6), (7.3, 1.75), .24), ((8.2, 3.0), (7.2, 3.85), .29), ((4.3, 2.0), (4.75, 3.7), .2)):
        long = math.hypot(x1 - x0, y1 - y0)
        way = math.atan2(-(y1 - y0), x1 - x0)
        for k in range(int(long / stride) + 1):
            side = 1 if k % 2 else -1
            px, py = x0 + (x1 - x0) * k * stride / long + side * .045 * math.sin(way) + rng.gauss(0, .01), y0 + (y1 - y0) * k * stride / long + side * .045 * math.cos(way) + rng.gauss(0, .01)
            if near_road(X(px), Y(py)) > .2:
                out.append((X(px), Y(py), way + side * .12 + rng.gauss(0, .08), stride / .3 * rng.uniform(.9, 1.05)))
    return out


STEPS = steps()
STEP_AT = np.array([s[:2] for s in STEPS])


def trodden(x, y):
    """How much lower a foot has pressed the sand here, in metres, and the rim it pushed up."""
    near = np.flatnonzero(np.hypot(STEP_AT[:, 0] - x, STEP_AT[:, 1] - y) < .22)
    z = 0.0
    for i in near:
        sx, sy, way, big = STEPS[i]
        dx, dy = x - sx, y - sy
        u, v = (dx * math.cos(way) + dy * math.sin(way)) / big, (dy * math.cos(way) - dx * math.sin(way)) / big       # along the foot, heel to toe, and across
        heel, ball = math.hypot((u + .075) / .042, v / .034), math.hypot((u - .05) / .062, v / .046)
        dent = max(1 - heel ** 2.2, .8 * (1 - ball ** 2.2), 0)
        rim = math.exp(-((min(heel, ball) - 1.25) / .3) ** 2)
        z += -.012 * dent ** .7 + .0035 * rim
    return z


def sand_high(px, py):
    """How high the sand is at a spot on the plan. Where cars drive it is level; beside the road, soft sand stands a little higher
    (the road is scraped into it, and a car that strays sinks in instead of floating); and it is trodden, blown and dug everywhere else."""
    x, y = X(px), Y(py)
    off = near_road(x, y)
    rough = smooth((off - .015) / .2)                             # level under the wheels, and rising for a hand's width beside the road
    dry = smooth((DRY_TO - py) / .25)
    z = dry * rough * (.0045 + .0042 * LUMPS(x, y) + .0012 * FINE(x, y)) + dry * .0005 * FINE(x * 1.7, y * 1.7)
    z += dry * smooth((off - .2) / .1) * trodden(x, y)
    # The little bank that scraping the road has pushed up along it.
    z += dry * .0035 * math.exp(-((off - .03) / .018) ** 2) * (1 + .5 * FINE(x * 2, y * 2))
    # The dune rises behind the fence, and sand has blown up against it.
    z += .55 * max(0.0, .46 - py) ** 1.25 * (1 + .25 * DAMP(x * 2, y * 2)) + .012 * smooth((.62 - py) / .2) * rough
    # Damp sand: firm and nearly smooth, with a low bar where the wrack lies and a slope into the sea.
    z += (1 - dry) * rough * .0010 * DAMP(x * 3, y * 3) + .004 * math.exp(-((py - DRY_TO + .1) / .09) ** 2) * rough
    shore = py - low_water(px)
    if shore > -.3:
        z -= .085 * max(0.0, shore) + .012 * smooth((shore + .3) / .3)
    # The channel that lets the sea into the moat.
    cut = off_line(x, y, CHANNEL)
    if cut < .09 and py > CASTLE["y"]:
        z -= .017 * (1 - smooth(cut / .055)) - .004 * math.exp(-((cut - .06) / .015) ** 2)
    # The sandcastle's mound, and the moat dug round it.
    r, c = from_castle(px, py), CASTLE
    if r < c["moat"] + .12:
        mound = MOTTE * (1 - smooth((r - c["mound"] + .012) / .045))
        ditch = -.048 * smooth((r - c["mound"] + .01) / .05) * (1 - smooth((r - c["moat"] + .07) / .09))
        heap = .010 * math.exp(-((r - c["moat"] - .03) / .035) ** 2) * rough       # what came out of it, thrown up round its edge
        z = z * smooth((r - c["moat"]) / .1) + mound + ditch + heap
    # The hole that somebody dug, with what came out of it heaped beside it.
    far = math.hypot(px - HOLE["x"], py - HOLE["y"])
    if far < .6:
        z += -.135 * (1 - smooth((far - HOLE["r"] + .06) / .09)) + .018 * math.exp(-((far - HOLE["r"] - .05) / .05) ** 2)
        z += .075 * math.exp(-(math.hypot(px - HOLE["x"] + .18, py - HOLE["y"] - .3) / .11) ** 2)
    # Sand lies banked against the high groyne, deepest at its foot where the road comes off it.
    if px < 1.3:
        bank = smooth((1.12 - px) / .52)
        z += bank * (FOOT * smooth((py - 4.6) / .5) * smooth((5.66 - py) / .2) + .02 * smooth((4.6 - py) / 1.5) * rough)
    return z


def sand_tint(px, py, z):
    """The sand's colour at a spot: pale and warm where it is dry, darker the wetter it is."""
    x, y = X(px), Y(py)
    dry = smooth((DRY_TO - py + .05 * DAMP(x * 2.5, y * 2.5)) / .16)
    wet = smooth((py - HIGH - .25 + .08 * DAMP(x * 2, y * 2 + 3)) / .9)
    pale, damp, soaked = np.array(linear(SAND)), np.array(linear(DAMP_SAND)), np.array(linear(WET_SAND))
    c = damp + (pale - damp) * dry + (soaked - damp) * wet
    c = c * (1 + .05 * LUMPS(x * .7, y * .7) + .03 * FINE(x, y))
    # Dug sand is damp underneath: the moat, the hole, the channel and the scraped road are all darker than what lies round them.
    r, off = from_castle(px, py), near_road(x, y)
    c = c * (1 - .10 * dry * (1 - smooth((off + .01) / .03)))
    if r < CASTLE["moat"] + .1:
        c = c * (1 - .22 * (1 - smooth((r - CASTLE["moat"]) / .1)) * dry)
    if z < -.006 and py < 5.6:
        c = c * (1 - min(.3, -z * 4))
    return c


def zones(path, cell=.02):
    """A picture of the whole plan for src/beach/beach-sand.ts, which draws the sand's fine relief: red is how damp the sand is at a
    spot, green how much the tide has ridged it, blue how much feet have churned it. The road is smooth, and so is what was dug."""
    from PIL import Image
    nx, ny = round(WIDE / cell), round(DEEP / cell)
    out = np.zeros((ny, nx, 3))
    for j in range(ny):
        for i in range(nx):
            px, py = (i + .5) * cell, (j + .5) * cell
            x, y = X(px), Y(py)
            off, r = near_road(x, y), from_castle(px, py)
            dry = smooth((DRY_TO - py + .05 * DAMP(x * 2.5, y * 2.5)) / .16)
            dug = smooth((r - CASTLE["moat"] - .06) / .16) * smooth((math.hypot(px - HOLE["x"], py - HOLE["y"]) - HOLE["r"] - .12) / .16)
            trod = dry * smooth((off - .02) / .13) * dug * (1 - .8 * smooth((.5 - py) / .5))
            # Ridges lie in patches between the wrack line and where the last waves reach; cars and feet have flattened the road.
            band = smooth((py - DRY_TO - .02) / .25) * (.3 + .7 * smooth((HIGH + .3 + .15 * DAMP(x * 1.3, y * 1.3 + 2) - py) / .3)) * smooth((5.75 - py) / .5)
            patch = smooth((DAMP(x * .6 + 5, y * .6) + .3) / .45)
            ridged = band * patch * smooth((off - .02) / .12) * dug * (0 if on_rocks(px, py) else 1) * smooth((px - GROYNE[1] - .05) / .2)
            out[j, i] = (1 - dry, ridged, trod)
    Image.fromarray(np.rint(out * 255).astype(np.uint8)).save(path, quality=90, method=6)


def grid(m, x0, y0, x1, y1, cell, material, high, tint, skip=None):
    """A sheet over a rectangle of the plan, `cell` metres to a square; `high` and `tint` say how it lies and looks at each corner."""
    nx, ny = max(1, round((x1 - x0) / cell)), max(1, round((y1 - y0) / cell))
    bm = bmesh.new()
    spots = [[(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny) for i in range(nx + 1)] for j in range(ny + 1)]
    rows = [[bm.verts.new((X(px), Y(py), high(px, py))) for px, py in row] for row in spots]
    for j in range(ny):
        for i in range(nx):
            if skip and skip(*spots[j][i], *spots[j + 1][i + 1]):
                continue
            bm.faces.new((rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1]))
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    o = m.add(bm, material, "#ffffff", as_drawn=True)
    held = o.data.color_attributes["Tint"].data
    here = [back(v.co.x, v.co.y) + (v.co.z,) for v in o.data.vertices]
    colours = [tint(*p) for p in here]
    for loop in o.data.loops:
        held[loop.index].color = (*colours[loop.vertex_index], 1)
    return o


def ground():
    """All the sand, in pieces of the patches' size: the dry sand, the damp sand, the bed of the sea."""
    m, step = Maker("Sand", None), 2.4
    x0, y0, x1, y1 = GROYNE[1] - .02, -.5, WIDE + .9, DEEP + 1.0
    xs, ys = [x0, *[k * step for k in range(1, 4)], WIDE + .15, x1], [y0, 0, *[k * step for k in range(1, 3)], 6.3, y1]
    under_rocks = lambda ax, ay, bx, by: on_rocks(ax + .06, ay + .06) and on_rocks(bx - .06, by - .06) and on_rocks(ax + .06, by - .06) and on_rocks(bx - .06, ay + .06) and ax > 7.42 and (ay > 4.52 or ax > 8.42)
    for a, b in zip(xs, xs[1:]):
        for c, d in zip(ys, ys[1:]):
            inside = 0 <= c and d <= 6.3 and b <= WIDE + .15          # what the camera comes close to: the rest is the dune and the sea's bed
            grid(m, a, c, b, d, .03 if inside else .08, "sand", sand_high, sand_tint, under_rocks)
    # Beyond the high groyne: only what shows between its posts and past its end.
    grid(m, -2.6, -.9, -.7, DEEP + 1.0, .3, "sand", lambda px, py: -.04 - .085 * max(0.0, py - low_water(px)), sand_tint)
    far_side = lambda px, py: -.04 - .085 * max(0.0, py - low_water(px))
    global under_deck

    def under_deck(px, py):                                     # past the end of the groyne the two sides meet
        t = smooth((px + .1) / (GROYNE[1] - .02 + .1)) * smooth((py - 5.3) / .25)
        return far_side(px, py) + (sand_high(GROYNE[1] - .02, py) - far_side(px, py)) * t
    grid(m, -.7, -.5, GROYNE[1] - .02, 4.8, .1, "sand", far_side, sand_tint)
    grid(m, -.7, 4.8, GROYNE[1] - .02, DEEP + 1.0, .04, "sand", under_deck, sand_tint)


def sea():
    """The sea's sheet: flat, a little over the sand. How bright a corner is says how deep the water stands there when the sea has
    drawn back, from which src/beach/beach-sea.ts draws the rest."""
    m = Maker("Sea", "sea")

    def deep(px, py, z):
        return depth((py - low_water(px)) * .085 / SEA_DEEP)
    # Where the sand is banked against the groyne the sheet lies on it, or the bank would stick up through it and never be wet.
    over = lambda px, py: max(.003, sand_high(px, py) + .0022)
    grid(m, GROYNE[1] + .001, HIGH - .45, 1.42, DEEP + 1.0, .035, "sea", over, deep)
    grid(m, 1.42, HIGH - .45, WIDE + .9, DEEP + 1.0, .12, "sea", lambda px, py: .003, deep)
    grid(m, -2.6, HIGH - .45, GROYNE[0] - .001, DEEP + 1.0, .2, "sea", lambda px, py: .003, lambda px, py, z: depth(.3 * smooth((GROYNE[1] - px) / .6) + (py - low_water(px)) * .085 / SEA_DEEP))
    grid(m, GROYNE[0] - .001, HIGH - .45, GROYNE[1] + .001, DEEP + 1.0, .046, "sea", lambda px, py: max(.003, under_deck(px, py) + .0022), lambda px, py, z: depth(.3 * smooth((GROYNE[1] - px) / .6) + (py - low_water(px)) * .085 / SEA_DEEP))


def disc(m, material, cx, cy, z, rx, ry, deep, inner=0.0, sides=48, rings=5):
    """A sheet of still water: an oval, or a ring of one, whose corners say how deep it stands (deep: a function of how far out, 0 to 1)."""
    bm, loops = bmesh.new(), []
    for k in range(rings + 1):
        t = inner + (1 - inner) * k / rings
        loops.append([bm.verts.new((X(cx) + rx * t * math.cos(a), Y(cy) + ry * t * math.sin(a), z)) for a in (i * 2 * math.pi / sides for i in range(sides))] if t > 0 else [bm.verts.new((X(cx), Y(cy), z))])
    for a, b in zip(loops, loops[1:]):
        for i in range(sides):
            k = (i + 1) % sides
            bm.faces.new((a[0], b[i], b[k]) if len(a) == 1 else (a[i], b[i], b[k], a[k]))
    o = m.add(bm, material, "#ffffff", as_drawn=True)
    for p in o.data.polygons:
        if p.normal.z < 0:
            p.flip()
    held = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        v = o.data.vertices[loop.vertex_index].co
        far = math.hypot((v.x - X(cx)) / rx, (v.y - Y(cy)) / ry)
        held[loop.index].color = (*depth(deep(far)), 1)
    return o


POOL_DEEP = .1                                                          # metres of still water where its sheet is white: as `poolDeepest` in beach-sea.ts


def pond(m, x0, y0, x1, y1, level, bed, cell=.02):
    """A sheet of still water lying at `level` over part of the plan, wherever the ground (bed) is lower than that. The brightness
    of each corner says how deep the water is there; where it is no depth at all the game draws none."""
    dry = lambda ax, ay, bx, by: min(bed(ax, ay), bed(bx, by), bed(ax, by), bed(bx, ay)) > level + .003
    return grid(m, x0, y0, x1, y1, cell, "pool", lambda px, py: level, lambda px, py, z: depth((level - bed(px, py)) / POOL_DEEP), dry)


def still_water():
    """The pools among the rocks, the moat, and what has seeped into the bottom of the hole."""
    m = Maker("Still water", "pool")
    worn = lambda px, py: rock_high(px, py) if pool_at(px, py) > .02 else ROCK          # and not in what lies low beside the rocks
    for p in POOLS:
        pond(m, p["x"] - p["rx"] * 1.25, p["y"] - p["ry"] * 1.25, p["x"] + p["rx"] * 1.25, p["y"] + p["ry"] * 1.25, ROCK - .016, worn)
    c = CASTLE
    pond(m, c["x"] - c["moat"] - .06, c["y"] - c["moat"] - .06, c["x"] + c["moat"] + .06, c["y"] + c["moat"] + .06, -.016, sand_high)
    pond(m, HOLE["x"] - .2, HOLE["y"] - .2, HOLE["x"] + .2, HOLE["y"] + .2, -.112, sand_high, .0125)


# ------------------------------------------------------------------ small helpers
def retint(o, change):
    """Changes the colour of each corner of a thing: change(where it is in the world, its colour) gives the new one."""
    tint = o.data.color_attributes["Tint"].data
    here = [o.matrix_world @ v.co for v in o.data.vertices]
    for loop in o.data.loops:
        c = tint[loop.index].color
        tint[loop.index].color = (*[min(1, max(0, v)) for v in change(here[loop.vertex_index], c[:3])], 1)
    return o


def speckled(o, low=.86, high=1.08, size=9.0, seed=3):
    """Lighter and darker patches, so that no two stones or planks look the same."""
    noise = np.random.default_rng(seed)
    parts = [(noise.uniform(-1, 1, 3) * size * k, noise.uniform(0, 6.28)) for k in (.35, .6, 1, 1.7) for _ in range(2)]
    return retint(o, lambda p, c: [v * min(high, max(low, (low + high) / 2 + sum(math.sin(p.x * w[0] + p.y * w[1] + p.z * w[2] + q) for w, q in parts) / 8 ** .5 * (high - low) / 2)) for v in c])


GREYS = ("#b9c3cc", "#a5afb8", "#c9d1d6", "#9aa3aa", "#b3b8ba")            # timber that years of salt and sun have silvered


def weathered(o, wet_below=None, algae=0.0):
    """Timber by the sea: its grey uneven, darker and greener towards the tide. wet_below: a height under which it is dark with water."""
    def change(p, c):
        px, py = back(p.x, p.y)
        green = algae * smooth((py - 4.3) / 1.1) * (.6 + .4 * math.sin(p.x * 70 + p.y * 53)) + (smooth((wet_below - p.z) / .12) * .8 if wet_below is not None else 0)
        green = min(1, green)
        return [c[0] * (1 - .52 * green), c[1] * (1 - .30 * green), c[2] * (1 - .60 * green)]
    return retint(speckled(o, .82, 1.06, 30), change)


def sand_drift(m, x, y, z, r, seed=0, colour=SAND, high=.006):
    """Sand that has been kicked or blown on to something: a scatter of grains and clumps, thickest in the middle."""
    rng, bm = random.Random(seed * 7 + int(r * 1e4)), bmesh.new()
    for _ in range(int(14 + 500 * r)):
        a, far, size = rng.uniform(0, 6.283), r * abs(rng.gauss(0, .55)), rng.choice((.0012, .0018, .0026, .004)) * rng.uniform(.7, 1.3)
        px, py, turn = far * math.cos(a) * 1.3, far * math.sin(a), rng.uniform(0, 6.28)
        top = bm.verts.new((px, py, size * .7))
        foot = [bm.verts.new((px + size * math.cos(turn + k * 1.571), py + size * math.sin(turn + k * 1.571), 0)) for k in range(4)]
        for k in range(4):
            bm.faces.new((foot[k], foot[(k + 1) % 4], top))
    o = m.add(bm, "matte", toned(colour, .96, 0), (x, y, z), (0, 0, seed * 1.7))
    o["lies"] = True
    return o


# ------------------------------------------------------------------ lines in the sand, and the start
def road_marks():
    """What Home Office does in tape and the Garden in paint: here a line drawn in the sand with a stick wherever the layout says the
    road's edge is one (T), and an arrow of three strokes every so often. A groove shows the darker, damper sand underneath, and
    throws up a crumb or two along its sides."""
    m, rng = Maker("Sand line", None), random.Random(8)
    on_sand = lambda i: abs(points[i][2]) < 1 and not on_towel(*back(*ROAD[i][1:3]))
    boarded = lambda i: 5.7 < back(*ROAD[i][1:3])[0] < 8.32 and abs(back(*ROAD[i][1:3])[1] - 1.0) < .3

    def colour(spot):
        px, py = back(spot.x, spot.y)
        dry = smooth((DRY_TO - py) / .16)
        return toned(DAMP_SAND if dry > .5 else "#6f5a3b", .82 if dry > .5 else .9, 0)

    def stroke(line, wide, rise=.0009, clean=False):
        """One pull of the stick along these points: never quite as wide twice, wandering a little, shallower where it starts and
        stops. Across it: the sand as it was, a ridge of what the stick pushed aside, the groove, a ridge, the sand. A `clean` one has
        its ridges brushed away, so that strokes can meet without one burying the next."""
        bm, rows, shades = bmesh.new(), [], []
        across = ((-1.9, .0002, 1.0), (-1.05, .0030, 1.06), (-.45, .0012, .62), (0, .0004, .42), (.45, .0012, .62), (1.05, .0030, 1.06), (1.9, .0002, 1.0))
        if clean:
            across = ((-1, .0001, 1.0), (-.6, .0002, .58), (0, .0002, .36), (.6, .0002, .58), (1, .0001, 1.0))
        for k, p in enumerate(line):
            way = (line[min(k + 1, len(line) - 1)] - line[max(k - 1, 0)]).normalized()
            side, ends = Vector((-way.y, way.x, 0)) * wide / 2 * rng.uniform(.85, 1.15), (.8 if clean else .35) if k in (0, len(line) - 1) else 1
            px, py = back(p.x, p.y)
            lies = .22 if py > 4.4 else 1                        # where the waves go over it, it is worn nearly flat
            here = sand_tint(px, py, 0)
            damp = 1 - smooth((DRY_TO - py) / .16)
            rows.append([bm.verts.new(p + side * off * (.75 + .25 * ends) + Vector((0, 0, rise + high * lies * ends * rng.uniform(.75, 1.2)))) for off, high, _ in across])
            shades.append([here * (1 + (shade - 1) * ends * (1 if shade > 1 else 1 - .1 * damp)) for _, _, shade in across])
        for a, b in zip(rows, rows[1:]):
            for i in range(len(across) - 1):
                f = bm.faces.new((a[i + 1], b[i + 1], b[i], a[i]))
                f.normal_update()
                if f.normal.z < 0:
                    f.normal_flip()
        o = m.add(bm, "packed", "#ffffff", as_drawn=True)
        tint, n = o.data.color_attributes["Tint"].data, len(across)
        for loop in o.data.loops:
            tint[loop.index].color = (*shades[loop.vertex_index // n][loop.vertex_index % n], 1)
        o["lies"] = True
        for p in line[1::2]:                                     # crumbs it threw up
            if rng.random() < .55:
                size = rng.uniform(.003, .007)
                spot = p + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)).normalized() * (wide * 1.0 + size * .5)
                px, py = back(spot.x, spot.y)
                m.pebble("packed", toned(SAND if py < DRY_TO else DAMP_SAND, rng.uniform(.9, 1.0), 0), (size * 1.3, size, size * .55), (spot.x, spot.y, spot.z - .0006), .3, (0, 0, rng.uniform(0, 6.28)), cuts=1)["lies"] = True

    def arrow(i, size=1.0):
        """Three strokes, pointing the way the road goes at point i."""
        tail, tip = beside(i - 1, 0), beside(i + 2, 0)
        way = (tip - tail).normalized()
        across = Vector((-way.y, way.x, 0))
        point = lambda behind, aside: tip - way * behind * 1.7 * size * U + across * aside * 1.7 * size * U
        for k, (a, b) in enumerate(((point(88, 0), point(3, 0)), (point(36, -34), point(0, 1)), (point(36, 34), point(0, -1)))):
            stroke([a.lerp(b, t / 5) for t in range(6)], 20 * size * U, .0011 + .0003 * k, clean=True)

    for at, s in ((0, -1), (1, 1)):
        drawn = lambda i: kinds[i % N][at] == "T" and on_sand(i % N) and not boarded(i % N)
        for first in [i for i in range(N) if drawn(i) and not drawn(i - 1)]:
            line = [first]
            while drawn(line[-1] + 1) and len(line) < N:
                line.append((line[-1] + 1) % N)
            for k in range(0, len(line) - 1, 7):               # in pieces, each with the light of the sand under it
                spots = [beside(i, s * (edges[i] - 7) * U + .0035 * math.sin(i * .9) + .002 * math.sin(i * 2.3)) for i in line[k:k + 9]]
                if len(spots) > 2:
                    stroke([a.lerp(b, .5) for a, b in zip(spots, spots[1:])], 17 * U)
    # Arrows: only on sand, where the road is level, and never under the water's reach where they would have washed away long since.
    for i in range(9, N, 26):
        if any(on_rocks(*back(*(beside(i, k * .1)).xy)) or on_rocks(*back(*(beside(i + 4, k * .1)).xy)) for k in (-1, 1)):
            continue
        if not on_sand(i) or boarded(i) or any(abs(points[(i + k) % N][2] - points[i][2]) > .5 for k in range(-14, 15)) or any(kinds[(i + k) % N] != kinds[i] for k in (-2, 3)):
            continue
        arrow(i)
    # Where the road comes down off the groyne on to the wet sand: a bigger one, drawn afresh after every wave.
    arrow(345, 1.3)


def groyne_arrow():
    """Chalked by the same hand on the groyne's last boards, where the road turns off them on to the sand."""
    m, rng = Maker("Groyne arrow", None), random.Random(5)
    z = beside(322, 0).z                                         # it cuts the corner a little more than the road does, to point right off them
    bend = [(.35, 4.96), (.35, 5.02), (.352, 5.08), (.364, 5.135), (.39, 5.18), (.43, 5.207), (.48, 5.215), (.525, 5.215)]
    way = [Vector((X(px), Y(py), max(z, beside(316 + k, 0).z if k < 4 else z))) for k, (px, py) in enumerate(bend)]
    tip, on = way[-1], (way[-1] - way[-3]).normalized()
    side = Vector((-on.y, on.x, 0))
    barb = lambda s: [(tip - on * .062 + side * s * .058).lerp(tip + on * .004, t / 5) for t in range(6)]
    for k, line in enumerate((way, barb(-1), barb(1))):
        bm, rows = bmesh.new(), []
        for i, p in enumerate(line):
            d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
            out = Vector((-d.y, d.x, 0)) * .0115 * rng.uniform(.82, 1.12)
            rows.append([bm.verts.new(p + out * s + Vector((0, 0, .0045 + .0003 * k))) for s in (-1, 1)])
        for r0, r1 in zip(rows, rows[1:]):
            f = bm.faces.new((r0[0], r0[1], r1[1], r1[0]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        m.add(bm, "chalk", "#efe6d0", smooth=False, as_drawn=True)["lies"] = True


def start_line():
    """Chequers chalked on the duckboards."""
    m, s = Maker("Start line", None), track["start"]
    x0, y0, z, q = s["x"] - .25 * track["unitsPerMetre"] - 51, s["y"], (s["z"] + .9) * U, 17
    for row in range(3):
        for k in range(-7, 7):
            x, y = x0 + row * q, y0 + k * q
            m.sheet("chalk", "#2a2c30" if (row + k) % 2 else "#fdfdf8", [(a * U, -b * U, z) for a, b in ((x, y), (x + q, y), (x + q, y + q), (x, y + q))])["lies"] = True


# ------------------------------------------------------------------ timber: the duckboards, the groynes, the fence
@model("Duckboards")
def duckboards(m, s, w, d, h):
    """A roll of slats on two ropes, laid over the soft sand: every slat its own grey, some tipped a little, sand between and over them."""
    rng, slat = m.random, .062
    n = round(w / slat)
    for k in range(n):
        x = (k + .5 - n / 2) * w / n
        tip = rng.gauss(0, .006)
        o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.86, 1.04), rng.uniform(0, .3)), (w / n - .006, d + rng.uniform(-.012, .012), h + .003), (x, rng.uniform(-.004, .004), -.001), .003, (tip, 0, rng.gauss(0, .006)))
        speckled(o, .86, 1.05, 40, k)
    for y in (-d / 2 + .07, d / 2 - .07):                       # the ropes they are threaded on, seen in the gaps
        m.hose("rubber", "#3c6fa8", [(-w / 2 - .02, y, h * .45), (w / 2 + .02, y, h * .45)], .004, 6)
    for k in range(26):                                         # sand that feet and wind have left on it
        x, y = rng.uniform(-w / 2, w / 2), rng.choice((-1, 1)) * d / 2 * rng.uniform(.55, 1.02) if rng.random() < .75 else rng.uniform(-d / 2, d / 2)
        sand_drift(m, x, y, h + .0015, rng.uniform(.012, .035), k, high=rng.uniform(.002, .005))["lies"] = True
    for end in (-1, 1):
        for k in range(7):
            sand_drift(m, end * (w / 2 - rng.uniform(-.01, .05)), rng.uniform(-d / 2, d / 2), h + .001, rng.uniform(.03, .06), k + 30, high=.006)["lies"] = True


def deck_high(py):
    """How high the top of the high groyne is, as the road goes down it."""
    level = GROYNE[2]
    return TOP if py <= level else max(FOOT, TOP - (TOP - FOOT) * (py - level) / (5.0 - level))


def groyne():
    """The high groyne: a deck of planks across two rows of piles, weathered silver, greener and darker towards the sea."""
    m, rng = Maker("Groyne", None), random.Random(5)
    x0, x1, level, end = GROYNE
    mid, wide, slope = (x0 + x1) / 2, x1 - x0, math.atan((TOP - FOOT) / (5.0 - level))
    py = -.45
    while py < end - .02:                                       # its deck: planks across, the road's own surface
        board = min(rng.uniform(.105, .15), end - py)
        z0, z1 = deck_high(py), deck_high(py + board)
        tilt = slope if z0 - z1 > 1e-4 else 0
        o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.80, 1.02), rng.uniform(0, .25)), (wide + rng.uniform(.0, .016), board - .005, .03), (X(mid) + rng.uniform(-.004, .004), Y(py + board / 2), (z0 + z1) / 2 - .0305), .003, (tilt, 0, rng.gauss(0, .004)))
        weathered(o, algae=1)
        if rng.random() < .8:                                   # two nail heads at each end, rusted
            for e in (-1, 1):
                for a in (-.25, .25):
                    m.turned("matte", "#5b3a26", [(0, 0), (.0042, 0), (.0034, .0012), (0, .0015)], (X(mid) + e * (wide / 2 - .03), Y(py + board / 2 + a * board), (z0 + z1) / 2 - .0006), sides=6)["lies"] = True
        py += board
    for row, x in ((0, x1 + .012), (1, x0 - .012)):             # its sides: planks on edge, down to the sand
        py = -.45
        while py < end:
            long = min(rng.uniform(1.1, 1.7), end - py)
            high = deck_high(py + long / 2) - .034
            parts = max(1, round(high / .14))
            for k in range(parts):
                o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.62, .9), rng.uniform(0, .25)), (.024, long - .006, high / parts - .005), (X(x), Y(py + long / 2), -.03 + (high + .03) * k / parts), .003)
                weathered(o, wet_below=.10 if py > 3.6 else .03, algae=1)
            py += long
    for py in (.2, 1.08, 1.96, 2.84, 3.72, 4.6, 5.3):            # the piles on the far side, their tops seen over the deck's edge
        pile(m, X(x0 - .06), Y(py), deck_high(py) - .012 + rng.uniform(-.02, .012), rng)
    for py in (.2, 5.36):                                        # and the two on this side that stand clear of the road's way down
        pile(m, X(x1 + .058), Y(py), deck_high(py) - .012 + rng.uniform(-.02, .012), rng)
    # Barnacles and limpets where the sea reaches it, and an old rope.
    for _ in range(26):
        py = rng.uniform(4.55, end)
        aside = rng.uniform(.012, .075)                          # along its edges: wheels and feet keep the middle clear
        crust(m, X(x0 + aside if rng.random() < .5 else x1 - aside), Y(py), deck_high(py) + .0006, rng.uniform(.012, .03), rng)
    for _ in range(12):
        py = rng.uniform(4.3, end)
        x = rng.choice((x0 + .05, x1 - .05)) + rng.uniform(-.03, .03)
        if abs(x - mid) > THIN:
            limpet(m, X(x), Y(py), deck_high(py), rng.uniform(.011, .017), rng)
    line = curved([(X(x1 + .06), Y(.2), .30), (X(x1 + .11), Y(.26), .2), (X(x1 + .16), Y(.34), .09), (X(x1 + .2), Y(.5), .012), (X(x1 + .3), Y(.56), .008), (X(x1 + .36), Y(.5), .008), (X(x1 + .33), Y(.44), .012)], 5)
    m.hose("rubber", "#2f6da0", line, .0065, 7)
    m.hose("rubber", "#2f6da0", [(X(x1 + .058) + .052 * math.cos(a), Y(.2) + .052 * math.sin(a), .3 - .004 * a) for a in (k * .5 for k in range(26))], .0065, 7)


THIN = .14


def pile(m, x, y, top, rng, wide=.088, low=-.06):
    """A square pile: cut off level once, its top now cracked and bleached, its sides dark where the tide has been."""
    o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.72, .96), .15), (wide, wide, top - low), (x, y, low), .009, (0, 0, rng.gauss(0, .05)), steps=2)
    weathered(o, wet_below=.08 if back(x, y)[1] > 3.6 else .0, algae=1)
    return o


@model("Groyne")
def groyne_block(m, s, w, d, h):
    """groyne() makes it, all in one: the layout's blocks are only what cars hit."""


@model("Groyne pile")
def groyne_pile(m, s, w, d, h):
    rng = m.random
    px, py = plan(s["x"], s["y"])
    with m.moved():
        o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.72, .96), .15), (w, d, deck_high(py) - .012 + .06), (0, 0, -.06), .009, steps=2)
        weathered(o, wet_below=.08 if py > 3.6 else .0, algae=1)
        for z in (.1, .26):                                     # the bolts that hold the planks to it
            if z < deck_high(py) - .05:
                m.turned("matte", "#4f3423", [(.011, 0), (.011, .006), (.006, .009), (0, .009)], (w / 2 - .002, 0, z), (0, math.pi / 2, 0), sides=6)


@model("Groyne post")
def groyne_post(m, s, w, d, h):
    """What is left of the groyne further out: piles standing in the sea, worn round, green to the waterline."""
    rng = m.random
    tall = h * rng.uniform(.7, 1.15)
    o = m.turned("old", toned(rng.choice(GREYS), rng.uniform(.55, .8), .2), [(0, -.1), (w * .5, -.1), (w * .5, tall * .7), (w * .44, tall * .95), (w * .3, tall), (0, tall * 1.01)], sides=9)
    retint(speckled(o, .8, 1.05, 40), lambda p, c: [c[0] * (1 - .5 * smooth((.07 - p.z) / .06)), c[1] * (1 - .22 * smooth((.07 - p.z) / .06)), c[2] * (1 - .5 * smooth((.07 - p.z) / .06))])


@model("Old groyne")
def old_groyne(m, s, w, d, h):
    """The low groyne on the right: old boards on edge between stumps of piles, half buried and leaning."""
    rng, py = m.random, -d / 2
    while py < d / 2:
        long = min(rng.uniform(.9, 1.5), d / 2 - py)
        high = h * rng.uniform(.55, 1.0)
        o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.6, .85), .2), (.03, long - .012, high + .05), (rng.uniform(-.01, .01), py + long / 2, -.05), .006, (0, rng.gauss(0, .05), rng.gauss(0, .012)), steps=2)
        weathered(o, wet_below=.05 if back(o.matrix_world.translation.x, o.matrix_world.translation.y)[1] > 3.9 else None, algae=.8)
        o = m.turned("old", toned(rng.choice(GREYS), rng.uniform(.55, .8), .2), [(0, -.05), (.05, -.05), (.05, high + .03), (.04, high + .055), (0, high + .06)], (rng.uniform(.03, .05), py + .01, 0), sides=8)
        weathered(o, wet_below=.05, algae=.8)
        py += long


@model("Dune fence")
def dune_fence(m, s, w, d, h):
    """Chestnut paling: cleft pales wired together, no two the same height or quite upright, a post every so often."""
    rng, x = m.random, -w / 2
    k = 0
    while x < w / 2:
        tall, lean = h * rng.uniform(.82, 1.08), rng.gauss(0, .05)
        o = m.cut("old", toned(rng.choice(("#b9a88e", "#a89678", "#c6b89f", "#9c8a70")), rng.uniform(.75, 1.0), .2), [(-.014, -.006), (.014, -.006), (.012, .007), (-.012, .007)], tall, (x, rng.uniform(-.006, .006), -.02), (rng.gauss(0, .04), lean, rng.gauss(0, .2)))
        if k % 28 == 0:                                         # a round post
            m.turned("old", toned("#a8977b", rng.uniform(.75, .95), .2), [(0, -.02), (.026, -.02), (.026, h * 1.12), (.018, h * 1.15), (0, h * 1.16)], (x + .02, .03, 0), sides=9)
        x += rng.uniform(.052, .066)
        k += 1
    for z in (.1 * h / .5, .26 * h / .5, .42 * h / .5):         # the wires, twisted between the pales
        m.hose("alloy", "#77736b", [(-w / 2 + w * t / 60, .008 * math.sin(t * 2.6), z + .004 * math.sin(t * 1.3)) for t in range(61)], .0016, 4)


@model("Windbreak")
def windbreak(m, s, w, d, h):
    """Striped canvas on wooden poles, bellied a little by the wind off the sea."""
    rng, bays = m.random, 4
    stripes = ("#2f7fb6", "#f3efe4", "#e0483c", "#f3efe4", "#f2c230", "#f3efe4")
    for k in range(bays + 1):
        x = -w / 2 + w * k / bays
        m.turned("new", toned("#c9a97a", rng.uniform(.8, 1), .1), [(0, -.02), (.013, -.02), (.013, h + .05), (.009, h + .075), (0, h + .08)], (x, .012, 0), sides=8)
    n = 12
    for b in range(bays):
        for j in range(n):
            a, c = b + j / n, b + (j + 1) / n
            belly = lambda t: -.05 * math.sin(math.pi * (t - b)) * (1 + .2 * math.sin(b * 2.1))
            bm = bmesh.new()
            rows = [[bm.verts.new((-w / 2 + w * t / bays, belly(t) * (.35 + .65 * math.sin(math.pi * v)), .03 + (h - .06) * v)) for v in (0, .25, .5, .75, 1)] for t in (a, c)]
            for i in range(4):
                bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
            o = m.add(bm, "canvas", toned(stripes[(b * n + j) // 2 % len(stripes)], .96, .05), as_drawn=True)
            for p in o.data.polygons:                           # seen from the beach side
                if (o.matrix_world.to_3x3() @ p.normal).y > 0:
                    p.flip()


# ------------------------------------------------------------------ the fish boxes and the plank
def crate(m, w, d, h, colour, z, upturned, rng):
    """A fish box: thick plastic, wider at its rim than its foot, ribbed, with a hand hole at each end."""
    with m.moved((0, 0, z)):
        foot, rim = (.93, 1.0) if not upturned else (1.0, .93)
        bm = bmesh.new()
        rings = []
        for share, zz in ((foot, 0), (foot, h * .06), ((foot + rim) / 2, h * .5), (rim, h * .94), (rim, h)):
            rings.append([bm.verts.new((x * w / 2 * share, y * d / 2 * share, zz)) for x, y in making_rounded(.07)])
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)):
                bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
        bm.faces.new(rings[-1])
        bm.faces.new(rings[0][::-1])
        body = m.add(bm, "plastic", colour, smooth=False)
        speckled(body, .9, 1.04, 25)
        lip_z = 0 if upturned else h * .9
        m.box("plastic", toned(colour, .92, 0), (w * 1.0 + .012, d * 1.0 + .012, h * .1), (0, 0, lip_z), .006, corner=.035)
        for e in (-1, 1):                                       # ribs along the long sides, and the hand holes
            for k in range(6):
                m.box("plastic", toned(colour, .9, 0), (.012, .012, h * .78), ((k + .5 - 3) * w / 6.6, e * (d / 2 * .975), h * .11), .003)
            m.box("matte", "#141a22", (.006, d * .22, h * .16), (e * (w / 2 * .965), 0, h * (.2 if upturned else .62)), .002)


def making_rounded(r, n=5):
    """The corners of a square from -1 to 1, rounded."""
    out = []
    for cx, cy, a0 in ((1 - r, 1 - r, 0), (-1 + r, 1 - r, math.pi / 2), (-1 + r, -1 + r, math.pi), (1 - r, -1 + r, 3 * math.pi / 2)):
        out += [(cx + r * math.cos(a0 + k * math.pi / 2 / n), cy + r * math.sin(a0 + k * math.pi / 2 / n)) for k in range(n + 1)]
    return out


@model("Fish boxes")
def fish_boxes(m, s, w, d, h):
    """Two that the sea brought in: one the right way up, and one upside down on it, whose flat bottom is the road."""
    rng, each = m.random, (h + .004) / 2
    crate(m, w, d, each, "#2c6aa8", 0, False, rng)
    crate(m, w * .99, d * .99, each, "#e2732f", each, True, rng)
    top = h + .004
    # Its bottom: a grid of low ribs moulded in, drain holes, and the harbour's name stencilled on, half worn away.
    for k in range(1, 5):
        m.box("plastic", "#cf6426", (w * .86, .01, .0012), (0, (k - 2.5) * d / 5.6, top - .0004), .0005)["lies"] = True
    for k in range(1, 4):
        m.box("plastic", "#cf6426", (.01, d * .86, .0012), ((k - 2) * w / 4.4, 0, top - .0004), .0005)["lies"] = True
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("matte", "#1a1410", [(.011, 0), (0, 0)], (x * w * .36, y * d * .37, top + .0005), sides=10)["lies"] = True
    turn = m.view - math.pi / 2
    for words, high, off in (("NORTH QUAY", .05, .075), ("FISH CO-OP", .05, 0), ("PLEASE RETURN", .026, -.07)):
        up = Vector((-math.sin(turn), math.cos(turn)))
        m.text("chalk", "#f3ead9", words, high, (up.x * off, up.y * off, top + .0009), (0, 0, turn), wide=min(w, d) * .82)["lies"] = True


def plank():
    """The scaffold board that leans from the sand up to the fish boxes: split at one end, a band of hoop iron round each."""
    m, rng = Maker("Plank", None), random.Random(3)
    a, b = Vector((X(2.56), Y(1.0), -.002)), Vector((X(1.25), Y(1.0), TOP + .001))
    long, tip = (b - a).length, math.atan2(b.z - a.z, a.x - b.x)
    with m.moved(tuple((a + b) / 2), 0, -tip):
        for k, share in enumerate((.36, .34, .30)):             # three boards' width, sawn from one
            y = (sum((.36, .34, .30)[:k]) + share / 2 - .5) * 2 * THIN
            o = m.box("old", toned(rng.choice(GREYS), rng.uniform(.84, 1.0), .1), (long + .05 - .02 * k, share * 2 * THIN - .003, .024), (rng.uniform(-.005, .005), y, -.0245), .003)
            weathered(o)
        for e in (-1, 1):
            m.box("steel", "#5b5650", (.016, 2 * THIN + .004, .026), (e * (long / 2 - .02), 0, -.025), .0015)
            m.box("matte", "#5a4a40", (.016, 2 * THIN + .005, .0008), (e * (long / 2 - .02), 0, .0002), .0004)["lies"] = True
        pass
    ramp_bank(m, (2.6, 1.0, 0), (1.29, 1.0, TOP - .03), THIN * .9, DAMP_SAND, seed=4)
    with m.moved(tuple((a + b) / 2), 0, -tip):
        for x in (-.3, .05, .34):                               # cleats nailed across, for a wheel to bite on
            m.box("old", toned(rng.choice(GREYS), .8, .1), (.014, 2 * THIN - .02, .0045), (x * long, 0, -.0003), .0015)


@model("Plank", "Castle bank")
def sand_bank(m, s, w, d, h):
    """ramp_bank() heaps the sand under a ramp, all in one: the layout's blocks are only what cars hit."""


def ramp_bank(m, a, b, half, colour, steep=.5, lower=.03, seed=1):
    """Damp sand heaped and patted firm under a ramp that runs from a to b (plan x, y, height): a ridge that rises with it, its sides
    as steep as patted sand will stand, with the flats a spade and two hands have left."""
    rng, bm, rows, long, wide = random.Random(seed), bmesh.new(), [], 44, 14
    ax, ay, bx, by = X(a[0]), Y(a[1]), X(b[0]), Y(b[1])
    way = Vector((bx - ax, by - ay, 0)).normalized()
    side, far = Vector((-way.y, way.x, 0)), math.hypot(bx - ax, by - ay)
    pats = [(rng.uniform(.08, 1), rng.uniform(-1, 1), rng.uniform(.05, .09), rng.uniform(.004, .009)) for _ in range(46)]
    for i in range(long + 1):
        t = i / long * 1.04 - .04
        top = max(0.0, a[2] + (b[2] - a[2]) * min(1, max(0, t)) - lower * smooth(t / .12))
        reach = half + top * steep + .012
        row = []
        for j in range(wide + 1):
            u = j / wide * 2 - 1
            z = top * max(0.0, 1 - abs(u) ** 2.6) ** .75 if top > 0 else 0
            for pt, pu, size, deep in pats:                      # where it was patted: a flat, a little lower than the rest
                z -= deep * max(0, 1 - ((t - pt) * far / size) ** 2 - ((u - pu) * reach / size) ** 2) * min(1, top / .03)
            spot = Vector((ax, ay, 0)) + way * (t * far) + side * (u * reach)
            ground = sand_high(*back(spot.x, spot.y))
            row.append(bm.verts.new((spot.x, spot.y, max(z, 0) + ground - .003 + .0015 * FINE(spot.x * 2, spot.y * 2))))
        rows.append(row)
    for r0, r1 in zip(rows, rows[1:]):
        for j in range(wide):
            f = bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
    o = m.add(bm, "packed", colour, as_drawn=True)
    for p in o.data.polygons:
        p.use_smooth = True
    speckled(o, .92, 1.04, 30)
    def blend(p, c):                                             # it has dried paler towards the top, and at its foot it is the beach
        px, py = back(p.x, p.y)
        t = smooth((p.z - sand_high(px, py) - .002) / .035)
        return [g * (1 - t) + v * (.86 + .16 * smooth((p.z - .01) / .12)) * t for v, g in zip(c, sand_tint(px, py, 0))]
    retint(o, blend)
    return o


# ------------------------------------------------------------------ the towel
def towel():
    """A beach towel in broad stripes, a fold pushed up across the road, a fringe at each end."""
    m, rng = Maker("Towel", None), random.Random(4)
    x0, y0, x1, y1 = TOWEL
    bands = ((0, "#f4efe3"), (.10, "#e9573f"), (.22, "#f4efe3"), (.30, "#f0b93a"), (.42, "#f4efe3"), (.50, "#2a9d8f"), (.62, "#f4efe3"), (.70, "#f0b93a"), (.82, "#e9573f"), (.94, "#f4efe3"))
    ridge = nearest(4.6, 1.0, .03)
    fold_x = back(*ROAD[ridge][1:3])[0]

    def high(px, py):
        fold = .03 * math.exp(-((px - fold_x + .02 * math.sin(py * 9)) / .075) ** 2)       # the fold, as the layout has it
        ruck = .0025 * math.sin(px * 23 + py * 4) * math.sin(py * 17) * smooth(abs(px - fold_x) / .3)
        edge = min(px - x0, x1 - px, py - y0, y1 - py)
        return PILE * smooth(edge / .012) + fold + ruck * smooth(edge / .08) + sand_high(px, py) * .5

    ys = sorted({y0, y1, *[y0 + (y1 - y0) * t for t, _ in bands], *[y0 + (y1 - y0) * (t + .004) for t, _ in bands[1:]]})
    for (t, colour), until in zip(bands, [b[0] for b in bands[1:]] + [1]):
        a, b = y0 + (y1 - y0) * t, y0 + (y1 - y0) * until
        grid(m, x0, a, x1, b, .035, "terry", high, lambda px, py, z, c=colour: [v * (.92 + .06 * math.sin(px * 37) * math.sin(py * 29)) for v in linear(c)])
    for x, way in ((x0, -1), (x1, 1)):                          # the fringe
        for k in range(46):
            y = y0 + (y1 - y0) * (k + .5) / 46
            m.hose("cloth", "#f1ead8", [(X(x), Y(y), .004), (X(x + way * .012), Y(y + rng.gauss(0, .003)), .003), (X(x + way * rng.uniform(.02, .03)), Y(y + rng.gauss(0, .006)), .0015)], .0016, 4)["lies"] = True
    for _ in range(40):                                         # sand kicked on to it
        px, py = rng.uniform(x0 + .03, x1 - .03), rng.choice((y0 + rng.uniform(.01, .09), y1 - rng.uniform(.01, .09)))
        sand_drift(m, X(px), Y(py), high(px, py) + .001, rng.uniform(.008, .022), rng.random(), high=.003)["lies"] = True


# ------------------------------------------------------------------ the rocks and their pools
ROCK_LUMPS, ROCK_FINE, ROCK_EDGE = waves(21, (.5, .26, .14)), waves(23, (.19, .12, .085)), waves(25, (.4, .2, .09))
STRATA = waves(27, (.35,), 1)


def in_rocks(px, py):
    """How far inside the rocks a spot of the plan is, in metres: below 0 outside. Their edge wanders round the layout's own."""
    inside = max(min(px - x0, x1 - px, py - y0, y1 - py) for x0, y0, x1, y1 in (ROCKS[0][:2] + (WIDE + 2, DEEP + 2), ROCKS[1][:2] + (WIDE + 2, DEEP + 2)))
    return inside + .022 * ROCK_EDGE(X(px), Y(py)) - .012


def pool_at(px, py):
    """How far down a pool has worn the rock at a spot, 0 to 1, and how near its rim that is."""
    best = 0.0
    for p in POOLS:
        a = math.atan2(py - p["y"], px - p["x"])
        wobble = 1 + .07 * math.sin(a * 3 + p["x"]) + .045 * math.sin(a * 7 + 1) + .03 * math.sin(a * 13)
        far = math.hypot((px - p["x"]) / (p["rx"] * 1.06 * wobble), (py - p["y"]) / (p["ry"] * 1.06 * wobble))
        best = max(best, max(0.0, 1 - far ** 2.4) ** .55)
    return best


def rock_high(px, py):
    x, y = X(px), Y(py)
    inside = in_rocks(px, py)
    road = min((math.hypot(x - p[1], y - p[2]) - p[4] for p in ROAD if p[3] > .02 and px > 6.7), default=9)
    rough = smooth((road - .01) / .12)
    pool = pool_at(px, py)
    # It lies in beds, each a step up from the last, tilted towards the land; cracked across; worn round at its edge.
    up = (px * .8 + py * .5 + .25 * STRATA(x, y)) / .34
    beds = .008 * (up % 1 - smooth((up % 1 - .82) / .18) - .4)       # each rises gently and ends in a small step
    top = ROCK + rough * (.011 * ROCK_LUMPS(x, y) + .003 * ROCK_FINE(x, y) + beds * (1 - smooth(pool * 3)))
    crack = min(abs(ROCK_LUMPS(x * .9 + 21, y * .9)), abs(ROCK_LUMPS(x * .7 - 13, y * .7 + 8)))
    top -= rough * .010 * (1 - smooth(crack / .09))
    top -= .082 * pool * (1 + .12 * ROCK_FINE(x * .6, y * .6))
    rise = smooth(inside / .05) ** .6
    base = sand_high(px, py) - .02
    return base + (top - base) * rise


def rock_tint(px, py, z):
    """The rock's colour: grey-brown, and zoned as a shore is. Black and slick where the sea reaches, pale where barnacles and the sun
    have bleached it, orange with lichen where it stays dry, green round a pool's rim and pink with crusts under its water."""
    x, y = X(px), Y(py)
    mix = lambda c, colour, much: c + (np.array(linear(colour)) - c) * min(1, max(0, much))
    c = np.array(linear("#8f8677")) * (1 + .13 * ROCK_LUMPS(x * 1.3, y * 1.3) + .06 * ROCK_FINE(x, y))
    pool, shore = pool_at(px, py), smooth((py - 5.5) / .6)
    road = min((math.hypot(x - p[1], y - p[2]) - p[4] for p in ROAD if p[3] > .02 and px > 6.7), default=9)
    wet = max(smooth((pool - .02) / .2), shore, smooth((.035 - z) / .05))
    c = mix(c, "#b9b1a0", .5 * smooth((ROCK_LUMPS(x * 1.7 + 9, y * 1.7) - .05) / .5) * (1 - wet))
    c = c * (1 - .36 * wet) * np.array([1 - .05 * wet, 1.0, 1 + .05 * wet])
    c = mix(c, "#262624", .55 * shore * smooth((ROCK_LUMPS(x * 2.6 + 2, y * 2.6) + .1) / .4))
    c = mix(c, "#c79a35", .62 * smooth((ROCK_LUMPS(x * 2.2 + 5, y * 2.2) - .3) / .2) * (1 - wet) * smooth((5.1 - py) / .5))
    rim = math.exp(-((pool - .1) / .09) ** 2) if pool > 0 else 0
    c = mix(c, "#56682a", .6 * rim * smooth((ROCK_FINE(x * .4 + 1, y * .4) + .5) / .6))
    # The way over it is worn pale and clean, and weed and dirt have kept to its sides.
    c = mix(c, "#cfc5b0", .55 * (1 - smooth((road + .035) / .05)) * (1 - pool))
    c = c * (1 - .30 * math.exp(-((road - .025) / .022) ** 2) * (1 - pool))
    c = mix(c, "#c9bca0", .8 * smooth((pool - .55) / .25) * smooth((ROCK_LUMPS(x * 1.1 + 4, y * 1.1) + .35) / .5))       # shell sand has settled in the deepest of it
    c = mix(c, "#9a5a66", .5 * smooth((pool - .12) / .12) * (1 - smooth((pool - .42) / .14)) * smooth((ROCK_LUMPS(x * 2.4 + 7, y * 2.4) + .15) / .4) * smooth((ROCK_FINE(x * .5 + 3, y * .5) + .3) / .5))
    return c


def rocks():
    """The rocks, as one piece of ground with its pools worn into it, and what lives on them."""
    m, rng = Maker("Rocks", None), random.Random(11)
    skip = lambda ax, ay, bx, by: max(in_rocks(ax, ay), in_rocks(bx, by), in_rocks(ax, by), in_rocks(bx, ay)) < -.07
    for x0, x1 in ((7.14, 8.4), (8.4, WIDE + .14)):
        for y0, y1 in ((3.74, 4.8), (4.8, 6.3)):
            grid(m, x0, y0, x1, y1, .0225, "stone", rock_high, rock_tint, skip)
        grid(m, x0, 6.3, x1, DEEP + 1.0, .07, "stone", rock_high, rock_tint, skip)
    grid(m, WIDE + .14, 3.74, WIDE + .9, DEEP + 1.0, .09, "stone", rock_high, rock_tint, skip)
    free = lambda px, py, more=.05: in_rocks(px, py) > .04 and min((math.hypot(X(px) - p[1], Y(py) - p[2]) - p[4] for p in ROAD if p[3] > .02), default=9) > more
    # Barnacles in crusts where the tide reaches, limpets, and mussels packed into the cracks at the seaward end.
    for _ in range(130):
        px, py = rng.uniform(7.3, WIDE + .1), rng.uniform(3.9, 6.4)
        if free(px, py, .02) and pool_at(px, py) < .05 and (py > 4.6 or rng.random() < .3):
            crust(m, X(px), Y(py), 0, rng.uniform(.014, .045), rng, lambda bx, by: rock_high(*back(bx, by)))
    for _ in range(46):
        px, py = rng.uniform(7.3, WIDE + .1), rng.uniform(3.9, 6.5)
        if free(px, py) and pool_at(px, py) < .2:
            limpet(m, X(px), Y(py), rock_high(px, py), rng.uniform(.011, .019), rng)
    for cx, cy in ((7.42, 5.7), (9.3, 5.9), (8.6, 6.35), (7.5, 4.5), (9.35, 4.3)):
        for _ in range(26):
            px, py = cx + rng.gauss(0, .06), cy + rng.gauss(0, .04)
            if free(px, py, .03) and pool_at(px, py) < .1:
                mussel(m, X(px), Y(py), rock_high(px, py), rng)
    # In the pools: pebbles on the bottom, beadlet anemones, a starfish, a whelk's shell that a hermit crab has taken.
    for p in POOLS:
        for _ in range(60):
            a, far = rng.uniform(0, 6.283), rng.random() ** .6 * .86
            px, py = p["x"] + p["rx"] * far * math.cos(a), p["y"] + p["ry"] * far * math.sin(a)
            size = rng.choice((.008, .012, .016, .022, .03)) * rng.uniform(.8, 1.2)
            o = m.pebble("rock", toned(rng.choice(("#d9d6d0", "#b9b6b1", "#8d8a84", "#cfc2ae", "#6f6c68", "#e6e0d2")), rng.uniform(.5, .9)), (size, size * rng.uniform(.6, .95), size * .5), (X(px), Y(py), rock_high(px, py) - size * .1), .2, (0, 0, rng.uniform(0, 6.28)), cuts=1 if size < .02 else 2)
        for _ in range(9):
            a, far = rng.uniform(0, 6.283), rng.uniform(.5, .93)
            px, py = p["x"] + p["rx"] * far * math.cos(a), p["y"] + p["ry"] * far * math.sin(a)
            anemone(m, X(px), Y(py), rock_high(px, py), rng.uniform(.011, .018), rng, opened=rock_high(px, py) < ROCK - .03)
    starfish(m, X(POOLS[0]["x"] + .17), Y(POOLS[0]["y"] - .1), rock_high(POOLS[0]["x"] + .17, POOLS[0]["y"] - .1) + .002, .055, 1.1)
    starfish(m, X(POOLS[1]["x"] - .2), Y(POOLS[1]["y"] + .06), rock_high(POOLS[1]["x"] - .2, POOLS[1]["y"] + .06) + .002, .04, 2.6, "#b8532e")
    whelk(m, X(POOLS[1]["x"] + .12), Y(POOLS[1]["y"] - .1), rock_high(POOLS[1]["x"] + .12, POOLS[1]["y"] - .1), .03, .7)


def crust(m, x, y, z, r, rng, high=None):
    """A patch of acorn barnacles, each its own little cone with a dark mouth, packed shell to shell as they grow: `high` says how
    the rock lies."""
    bm, spots = bmesh.new(), []
    for _ in range(int(30 + 3200 * r * rng.uniform(.6, 1.2))):
        a, far, size = rng.uniform(0, 6.283), r * math.sqrt(rng.random()), rng.uniform(.0026, .0052)
        far *= 1 + .35 * math.sin(a * 3 + r * 400)               # the patch is no circle
        px, py = x + far * math.cos(a), y + far * math.sin(a)
        if any(math.hypot(px - qx, py - qy) < (size + qs) * .78 for qx, qy, qs in spots):
            continue
        spots.append((px, py, size))
        pz, turn = (high(px, py) if high else z) - .0003, rng.uniform(0, 6.28)
        foot = [bm.verts.new((px + size * math.cos(turn + k * 1.2566), py + size * math.sin(turn + k * 1.2566), pz)) for k in range(5)]
        mouth = bm.verts.new((px, py, pz + size * .75))
        for k in range(5):
            bm.faces.new((foot[k], foot[(k + 1) % 5], mouth))
    o = m.add(bm, "shell", toned("#b9b19d", rng.uniform(.8, 1.05), .1), smooth=False)
    tint = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        shade = 1.0 if loop.vertex_index % 6 < 5 else .22
        tint[loop.index].color = (*[min(1, v * shade) for v in tint[loop.index].color[:3]], 1)
    o["lies"] = True
    return o


def limpet(m, x, y, z, r, rng):
    """A limpet: a ribbed cone, its point a little off the middle, paler where the ribs stand out."""
    sides = 14
    bm = bmesh.new()
    peak = bm.verts.new((r * .12, r * .08, r * .62))
    rim = [bm.verts.new((r * (1 + .07 * (k % 2)) * math.cos(a), r * (.86 + .07 * (k % 2)) * math.sin(a), 0)) for k, a in enumerate(i * 2 * math.pi / sides for i in range(sides))]
    mid = [bm.verts.new((r * .55 * (1 + .09 * (k % 2)) * math.cos(a) + r * .06, r * .5 * (1 + .09 * (k % 2)) * math.sin(a) + r * .04, r * .40)) for k, a in enumerate(i * 2 * math.pi / sides for i in range(sides))]
    for k in range(sides):
        j = (k + 1) % sides
        bm.faces.new((rim[k], rim[j], mid[j], mid[k]))
        bm.faces.new((mid[k], mid[j], peak))
    o = m.add(bm, "shell", toned(rng.choice(("#b9b09c", "#a59f8f", "#c8bea6", "#8f9488")), rng.uniform(.7, 1.0), .1), (x, y, z - .001), (0, 0, rng.uniform(0, 6.28)))
    tint = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        v = o.data.vertices[loop.vertex_index]
        ridge = 1.18 if loop.vertex_index % 2 == 0 else .82
        c = tint[loop.index].color
        tint[loop.index].color = (*[min(1, n * ridge * (.8 + .5 * v.co.z / (r * .62))) for n in c[:3]], 1)
    return o


def mussel(m, x, y, z, rng):
    """A mussel: blue-black, drop-shaped, standing on its hinge among the others."""
    long = rng.uniform(.022, .034)
    return m.pebble("shell", toned(rng.choice(("#1f2a3d", "#27324a", "#141c2b", "#2e3b52")), rng.uniform(.8, 1.2), 0), (long, long * .5, long * .55), (x, y, z - .002), .12, (rng.uniform(-.5, .5), rng.uniform(-.4, .4), rng.uniform(0, 6.28)), cuts=2)


def anemone(m, x, y, z, r, rng, opened=True):
    """A beadlet anemone: a dark red blob when the water has left it, a ring of tentacles when it is under."""
    red = rng.choice(("#8f1f1c", "#a52a22", "#7a1a20", "#5f7a3a"))
    m.turned("gloss", toned(red, rng.uniform(.8, 1.1), 0), [(r * .9, 0), (r, r * .35), (r * .86, r * .8), (r * .45, r * 1.0), (0, r * 1.02 if not opened else r * .8)], (x, y, z - .001), sides=11)
    if opened:
        for k in range(18):
            a, lean = k * 2 * math.pi / 18 + rng.uniform(-.1, .1), rng.uniform(.5, 1.0)
            foot = Vector((x + r * .5 * math.cos(a), y + r * .5 * math.sin(a), z + r * .85))
            tip = foot + Vector((math.cos(a) * lean, math.sin(a) * lean, .55)).normalized() * r * rng.uniform(.8, 1.2)
            m.hose("gloss", toned(red, 1.25, 0), [foot, foot.lerp(tip, .5) + Vector((0, 0, r * .05)), tip], [r * .09, r * .07, r * .03], 4)


def starfish(m, x, y, z, r, turn, colour="#d9722e"):
    """A common starfish: five arms, each a ridge thinning to its tip, pale bumps along it."""
    bm = bmesh.new()
    top = bm.verts.new((0, 0, r * .16))
    rings = []
    for k in range(10):
        a = turn + k * math.pi / 5
        far = r * (1.0 if k % 2 == 0 else .3)
        rings.append(bm.verts.new((far * math.cos(a), far * math.sin(a), 0)))
    spines = [bm.verts.new((r * .55 * math.cos(turn + k * 2 * math.pi / 5), r * .55 * math.sin(turn + k * 2 * math.pi / 5), r * .11)) for k in range(5)]
    for k in range(5):
        tip, left, right, spine = rings[2 * k], rings[(2 * k - 1) % 10], rings[2 * k + 1], spines[k]
        bm.faces.new((top, left, spine))
        bm.faces.new((top, spine, right))
        bm.faces.new((left, tip, spine))
        bm.faces.new((spine, tip, right))
    o = m.add(bm, "matte", colour, (x, y, z))
    retint(o, lambda p, c: [v * (.8 + 3.0 * max(0, p.z - z)) for v in c])
    rng = random.Random(int(r * 1e4))
    for k in range(5):
        a = turn + k * 2 * math.pi / 5
        for t in (.25, .45, .62, .78):
            m.turned("matte", toned(colour, 1.5, .3), [(r * .035, 0), (0, r * .03)], (x + r * t * math.cos(a), y + r * t * math.sin(a), z + r * (.16 - .13 * t)), sides=5)
    return o


def whelk(m, x, y, z, r, turn, colour="#d6c7ab"):
    """A whelk's shell: whorls that wind up to a point, lying on its side."""
    with m.moved((x, y, z + r * .42), turn, .0, 1.2):
        profile, n = [(0, 0)], 7
        for k in range(n + 1):
            t = k / n
            profile.append((r * .5 * (1 - t) ** .8 * (1 + .12 * math.sin(t * 21)), r * 1.5 * t ** .9))
        o = m.turned("shell", colour, profile, sides=12)
        retint(o, lambda p, c: [v * (.82 + .2 * math.sin(p.x * 900 + p.y * 700 + p.z * 1100)) for v in c])
    return o


@model("Rock")
def rock(m, s, w, d, h):
    """rocks() makes them, all in one piece."""


@model("Slab")
def slab(m, s, w, d, h):
    """A slab of rock that lies as a ramp: split along its beds, each slice a step of it."""
    rng = m.random
    o = m.box("rock", toned(rng.choice(("#8d8475", "#7f776a", "#9a917f")), rng.uniform(.8, .95), .1), (w * 1.02, d * rng.uniform(.98, 1.06), h + .012), (0, rng.uniform(-.005, .005), -.01), .008, (0, 0, rng.gauss(0, .02)), steps=2)
    speckled(o, .82, 1.06, 50, int(w * 1e4))


def slabs():
    """Their tops: one flat stone for each way on and off the rocks, the road's own surface."""
    m = Maker("Slab top", None)
    for a, b in (((6.86, 5.3, 0), (7.32, 5.3, ROCK)), ((8.95, 3.6, 0), (8.95, 3.92, ROCK))):
        a, b = Vector((X(a[0]), Y(a[1]), a[2] - .001)), Vector((X(b[0]), Y(b[1]), b[2] + .0004))
        long, flat = (b - a).length, Vector((b.x - a.x, b.y - a.y, 0))
        with m.moved(tuple((a + b) / 2), math.atan2(flat.y, flat.x), math.atan2(b.z - a.z, flat.length)):
            o = m.pebble("stone", toned("#8d8475", .95, .1), (long * 1.1, .40, .022), (0, 0, -.0215), .86, cuts=4)
            for v in o.data.vertices:
                v.co.z = min(v.co.z, .0212)
            speckled(o, .84, 1.05, 45)


@model("Boulder.0", "Boulder.1", "Boulder.2", "Boulder.3")
def boulder(m, s, w, d, h):
    rng = m.random
    o = m.pebble("rock", toned(rng.choice(("#8d8475", "#7f776a", "#9a917f", "#6f695f")), rng.uniform(.8, .98), .1), (w * rng.uniform(.98, 1.08), d * rng.uniform(.8, .95), h * 1.25), (0, 0, -h * .22), rng.uniform(.3, .5), (0, 0, rng.uniform(0, 6.28)), cuts=5)
    lumps = [(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, .6))).normalized(), rng.uniform(.62, .9)) for _ in range(6)]
    for v in o.data.vertices:                                # a few flat sides, as if split off
        p = Vector((v.co.x / w * 2, v.co.y / d * 2, v.co.z / h))
        for way, far in lumps:
            over = p.dot(way) - far
            if over > 0:
                p -= way * over * .7
        v.co = Vector((p.x * w / 2, p.y * d / 2, max(0, p.z) * h))
    retint(speckled(o, .78, 1.08, 40, int(w * 1e4)), lambda p, c: [c[0] * (1 - .35 * smooth((.03 - p.z) / .03)), c[1] * (1 - .25 * smooth((.03 - p.z) / .03)), c[2] * (1 - .42 * smooth((.03 - p.z) / .03))])
    for _ in range(4):
        a = rng.uniform(0, 6.28)
        crust(m, w * .2 * math.cos(a), d * .2 * math.sin(a), h * 1.02, rng.uniform(.012, .022), rng)


# ------------------------------------------------------------------ the sandcastle
CASTLE_SAND = "#c4ab84"


def bucket_pie(m, r, h, at, rng, lean=0.0, merlons=6, top_r=.8):
    """What a bucket of damp sand turns out: a cone with its top cut off, a rim round the foot, and the mould's battlements on top.
    Not quite whole: an edge has always crumbled."""
    tone = toned(CASTLE_SAND, rng.uniform(.9, 1.03), 0)
    with m.moved(at, rng.uniform(0, 6.28), lean):
        o = m.turned("packed", tone, [(0, 0), (r * 1.04, 0), (r * 1.04, h * .05), (r, h * .08), (r * top_r, h * .97), (r * top_r - .004, h), (0, h)], sides=22)
        chip = Vector((r * top_r, 0, h))
        for v in o.data.vertices:                            # where it broke as the bucket came off
            far = (v.co - chip).length
            if far < r * .55:
                v.co.z -= (r * .55 - far) * .35
                v.co.x -= (r * .55 - far) * .18
        speckled(o, .9, 1.05, 60, int(r * 1e4))
        foot = o.matrix_world.translation.z
        retint(o, lambda p, c: [v * (.76 + .26 * smooth((p.z - foot) / (h * .7))) * (1 - .07 * (math.sin((p.z - foot) * 520) > .75)) for v in c])       # damp at its foot, ringed by the bucket
        for k in range(merlons):
            a = (k + .5) * 2 * math.pi / merlons
            if k == 0:
                continue                                     # the one that fell off with the chip
            if rng.random() < .15:
                continue
            m.box("packed", tone, (r * .34, r * .2, h * .13), (r * top_r * .78 * math.cos(a), r * top_r * .78 * math.sin(a), h * .985), .004, (0, 0, a + math.pi / 2), steps=2)
    return o


@model("Castle tower")
def castle_tower(m, s, w, d, h):
    rng = m.random
    bucket_pie(m, w / 2, h, (0, 0, -.004), rng, rng.gauss(0, .03))
    extra = int(abs(s["x"] * 7 + s["y"] * 3)) % 4
    top = (0, 0, h + .004)
    if extra == 0:                                           # a cockle shell stuck on top
        cockle(m, (0, 0, h + .002), .022, rng.uniform(0, 6.28), .5)
    elif extra == 1:                                         # a feather for a flag
        m.rod("matte", "#efe9dc", top, (.01, .0, h + .09), .0012, 5)
        m.cut("matte", "#f3efe6", [(0, 0), (.012, .02), (.01, .055), (0, .065), (-.008, .05), (-.01, .02)], .0006, (.006, 0, h + .03), (math.pi / 2, 0, .4))
    elif extra == 2:                                         # pebbles pressed in round its foot
        for k in range(7):
            a = k * .9
            m.pebble("rock", toned(rng.choice(("#d9d6d0", "#8d8a84", "#cfc2ae")), rng.uniform(.6, .9)), (.014, .011, .008), ((w / 2 + .006) * math.cos(a), (w / 2 + .006) * math.sin(a), .006), .2, (0, 0, a), cuts=1)


@model("Castle keep")
def castle_keep(m, s, w, d, h):
    """The keep: the big bucket's pie with a small one on top, windows poked in with a finger, a door scratched on, shells for
    decoration and a lolly stick for a flagpole (the flag itself moves: build_beach_things.py)."""
    rng = m.random
    bucket_pie(m, w / 2, h * .66, (0, 0, -.004), rng, 0, 8, .84)
    bucket_pie(m, w * .27, h * .36, (0, 0, h * .65), rng, 0, 5, .8)
    view = m.view
    for k, a in enumerate((view - 2.2, view - 1.2, view - .5, view + .4, view + 1.3)):
        out = Vector((math.cos(a), math.sin(a), 0))
        r = w / 2 * (1 - .16 * .55) + .0006
        m.turned("matte", "#3d2f1f", [(.009, 0), (0, 0)], tuple(out * r + Vector((0, 0, h * .36))), (0, math.pi / 2 - .12, a), sides=8)
    a = view - 1.75
    m.cut("matte", "#3d2f1f", [(-.016, 0), (.016, 0), (.016, .03), (.008, .045), (-.008, .045), (-.016, .03)], .0006, (w / 2 * .985 * math.cos(a), w / 2 * .985 * math.sin(a), .008), (math.pi / 2 - .1, 0, a + math.pi / 2))
    for k in range(9):
        a = view - 2.4 + k * .52
        cockle(m, ((w / 2 + .012) * math.cos(a), (w / 2 + .012) * math.sin(a), .004), rng.uniform(.012, .018), a, .9, rng.choice(("#f1e3cf", "#e3cdb6", "#f6eee0", "#d9b8a2")))
    m.box("new", "#d9c39a", (.011, .0022, .26), (0, 0, h * .9), .0008, (0, .03, view))


@model("Castle wall")
def castle_wall(m, s, w, d, h):
    """A stretch of the curtain wall: sand patted up by hand, a little higher and lower as it goes, battlements pinched along its top."""
    rng = m.random
    o = m.pebble("packed", toned(CASTLE_SAND, rng.uniform(.9, 1.02), 0), (w * 1.22, d * 1.1, (h + .01) * rng.uniform(.82, 1.0)), (0, 0, -.012), .78, (0, 0, rng.gauss(0, .04)), cuts=3)
    speckled(o, .9, 1.05, 60, int(abs(s["x"])))
    retint(o, lambda p, c: [v * (.74 + .28 * smooth((p.z - MOTTE) / (h * .7))) for v in c])       # damp still at its foot
    for e in (-1, 1):
        luck = rng.random()
        if luck < .16:                                           # gone: what is left of it lies at the foot of the wall
            for _ in range(7):
                size = rng.uniform(.004, .011)
                m.pebble("packed", toned(CASTLE_SAND, rng.uniform(.85, 1), 0), (size, size * .8, size * .7), (e * w * .25 + rng.gauss(0, .014), rng.choice((-1, 1)) * (d * .6 + rng.uniform(0, .02)), -.003), .3, (0, 0, rng.uniform(0, 6)), cuts=1)
            continue
        high, worn = rng.uniform(.016, .027) * (.55 if luck < .35 else 1), rng.uniform(.22, .32)
        b = m.pebble("packed", toned(CASTLE_SAND, rng.uniform(.92, 1.03), 0), (w * worn, d * rng.uniform(.55, .74), high * 1.6), (e * w * .25 + rng.gauss(0, .003), rng.gauss(0, .003), h * .78), .74, (0, 0, rng.gauss(0, .16)), cuts=3)
        for v in b.data.vertices:                                # an edge crumbled off
            v.co += Vector((rng.gauss(0, .0009), rng.gauss(0, .0009), rng.gauss(0, .0011)))


def cockle(m, at, r, turn=0.0, tilt=0.0, colour="#f1e3cf"):
    """A cockle shell, its ribs fanning from the hinge: hollow side down unless tilted up."""
    bm, ribs = bmesh.new(), 13
    hinge = bm.verts.new((-r * .75, 0, r * .28))
    rows = []
    for t, far, high in ((.45, .5, .42), (.8, .88, .3), (1, 1.0, 0)):
        rows.append([bm.verts.new((-r * .75 + r * 1.75 * far * math.cos(a), r * 1.06 * far * math.sin(a) * 1.25, r * high * (1.1 if k % 2 == 0 else .88))) for k, a in enumerate(-1.15 + 2.3 * i / (ribs - 1) for i in range(ribs))])
    for k in range(ribs - 1):
        bm.faces.new((hinge, rows[0][k], rows[0][k + 1]))
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    o = m.add(bm, "shell", colour, at, (0, -tilt, turn), smooth=False)
    tint = o.data.color_attributes["Tint"].data
    for loop in o.data.loops:
        v = o.data.vertices[loop.vertex_index].co
        band = .86 + .14 * math.sin(math.hypot(v.x + r * .75, v.y) / r * 14)          # the lines it grew by
        tint[loop.index].color = (*[min(1, c * band) for c in tint[loop.index].color[:3]], 1)
    return o


def castle():
    """What the layout has no shape for: the drawbridge of lolly sticks, the flat stone at the other gate, pebbles along the way
    through the courtyard, and a bucket's worth of oddments."""
    m, rng = Maker("Sandcastle", None), random.Random(9)
    cx, cy = CASTLE["x"], CASTLE["y"]
    # The drawbridge: five lolly sticks side by side, none lying quite square, one still pink at the end.
    for k in range(5):
        y = cy + (k - 2) * .045
        with m.moved((X(2.83) + rng.uniform(-.006, .006), Y(y), MOTTE + .0012), rng.gauss(0, .03)):
            stick(m, .29, .042, toned("#e6d2a8", rng.uniform(.9, 1.03), .05), "#e0789a" if k == 3 else None)
    for y in (cy - .125, cy + .125):                             # a twig along each side
        m.hose("bark", "#8d7355", [(X(2.69), Y(y), MOTTE + .008), (X(2.83), Y(y + .004), MOTTE + .012), (X(2.97), Y(y), MOTTE + .008)], .0055, 6)
    # The west bank, heaped up to the drawbridge.
    ramp_bank(m, (2.4, cy, 0), (2.74, cy, MOTTE), THIN + .02, CASTLE_SAND, steep=.8, lower=.004, seed=6)
    # A slate out of the east gate: split thin, chipped all round, grey with a bloom of rust where its iron has bled and pale
    # scores where it has ground against other stones. Two leaves of it, the lower showing along one side.
    a, b = Vector((X(4.04), Y(cy), MOTTE + .0004)), Vector((X(4.45), Y(cy), -.001))
    long = (b - a).length * 1.1
    with m.moved(tuple((a + b) / 2), 0, math.atan2(b.z - a.z, b.x - a.x)):
        chipped = lambda grow, seed: [((.5 + grow) * math.cos(k * math.pi / 14) * long * (1 + .05 * math.sin(k * 2.3 + seed) + .035 * math.sin(k * 5.1 + seed)) * (abs(math.cos(k * math.pi / 14)) ** -.45 if abs(math.cos(k * math.pi / 14)) > .1 else 1) * .86,
                                       (.5 + grow) * math.sin(k * math.pi / 14) * .3 * (1 + .06 * math.sin(k * 3.1 + seed)) * (abs(math.sin(k * math.pi / 14)) ** -.5 if abs(math.sin(k * math.pi / 14)) > .1 else 1) * .82) for k in range(28)]
        m.cut("slate", "#6d685f", [(x + .008, y - .012) for x, y in chipped(.012, 2)], .018, (0, 0, -.030), soft=.0008, smooth=False)
        o = m.cut("stone", "#9b958a", chipped(0, 0), .012, (0, 0, -.012), soft=.0012, smooth=False)
        stain = waves(31, (.3, .12, .05))
        retint(o, lambda p, c: [v * k for v, k in zip(c, ((1.0, 1.0, 1.02) if stain(p.x, p.y) < .2 else (1.25, 1.02, .8)))])
        for _ in range(9):                                       # scratches, paler
            x, y, turn, size = rng.uniform(-.4, .4) * long, rng.uniform(-.1, .1), rng.gauss(.3, .5), rng.uniform(.03, .09)
            m.box("slate", "#7d8389", (size, .0009, .0003), (x, y, .00005), 0, (0, 0, turn))["lies"] = True
    # Pebbles pressed into the courtyard along both sides of the way through.
    for i in run(nearest(3.0, cy, MOTTE), nearest(4.0, cy, MOTTE)):
        for side in (-1, 1):
            if i % 2 == 0:
                spot = beside(i, side * (edges[i] * U + .012))
                if math.hypot(back(spot.x, spot.y)[0] - cx, back(spot.x, spot.y)[1] - cy) < CASTLE["wall"] - .03:
                    size = rng.uniform(.008, .013)
                    m.pebble("rock", toned(rng.choice(("#e6e0d2", "#8d8a84", "#cfc2ae", "#5f6a72", "#b9856a")), rng.uniform(.6, .95)), (size, size * .8, size * .5), (spot.x, spot.y, MOTTE - .001), .2, (0, 0, rng.uniform(0, 6.28)), cuts=1)
    # Razor shells stood in the sand outside the west gate, like posts, and seaweed for a garden.
    for y in (cy - .2, cy + .2):
        m.hose("bark", "#8d7355", [(X(2.5), Y(y), -.01), (X(2.505), Y(y + .004), .03), (X(2.5), Y(y), .07)], [.004, .0035, .002], 6)
    for k in range(5):                                           # a row of limpets along the moat's edge
        a = 2.1 + k * .22
        limpet(m, X(cx + (CASTLE["moat"] + .05) * math.cos(a)), Y(cy + (CASTLE["moat"] + .05) * math.sin(a)), .008, .014, rng)


def stick(m, long, wide, colour, dyed=None):
    """A lolly stick: thin birch, its ends round."""
    n, outline = 7, []
    for end in (1, -1):
        outline += [(end * (long / 2 - wide / 2) + end * wide / 2 * math.cos(a), end * wide / 2 * math.sin(a)) for a in (-math.pi / 2 + k * math.pi / n for k in range(n + 1))]
    o = m.cut("new", colour, outline, .0032, (0, 0, -.0032), soft=.0008)
    if dyed:
        retint(o, lambda p, c: [c[k] + (linear(dyed)[k] - c[k]) * .6 * smooth(((o.matrix_world.inverted() @ p).x - long * .2) / (long * .12)) for k in range(3)])
    return o


# ------------------------------------------------------------------ all of it
def plain_run(s):
    """A row of things that has no model yet: a low wall along its line."""
    m = Maker("Edge " + s["kind"], None)
    line = [Vector((x * U, -y * U, s["z0"] * U)) for x, y in s["path"]]
    m.hose("satin", toned(s["c"], .9, .2), [p + Vector((0, 0, .012)) for p in line], .012, 6)


LAID = {"sand", "damp", "pit", "track", "boards", "towel", "fold", "plank", "crate", "groyne", "bank", "castle", "bridge", "slate", "rock", "weed", "wrack"}       # ground that is modelled as a whole


def build():
    """Makes everything; says which kinds of shape have no model yet."""
    import beach_props                                          # noqa: F401  (its models add themselves to MODELS)
    lost = set()
    for s in shapes:
        if s["k"] == "sheet":
            if s["n"] not in LAID:
                lost.add("sheet " + s["n"])
                flat_sheet(s)
            continue
        if s["k"] == "run":
            make = MODELS.get("run " + s["kind"])
            if not make:
                lost.add("run " + s["kind"])
            (make or plain_run)(s)
            continue
        name = "thing " + s["thing"] if s.get("thing") else s["n"]
        make = MODELS.get(name) or MODELS.get(name.split(".")[0])
        if not make:
            lost.add(name)
        (make or office.plain)(Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s.get("heading", 0)), s, 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U)
    ground()
    sea()
    still_water()
    road_marks()
    groyne_arrow()
    start_line()
    groyne()
    plank()
    towel()
    rocks()
    slabs()
    castle()
    beach_props.scenery()
    return lost


def flat_sheet(s):
    m = Maker(s["n"], s.get("g"))
    return m.sheet("satin", toned(s["c"], .97, .10), [(x * U, -y * U, z * U) for x, y, z in s["p"]])
