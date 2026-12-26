"""Build, light and export what the Garden looks like, from its layout. Run headless after build-garden.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/garden/build_garden_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --save       also write garden.blend beside this script, to look round in Blender

It works as art/games/build_games_art.py does, with the office's light, packing and export. The models are in garden_models.py, the plants
in plants.py. It writes, into src/assets/garden: garden-room.glb (everything solid), garden-plants.glb, garden-grass.json (where tufts of
grass stand and how much sun each gets, from which the game grows the blades; and where blooms are, for their shadows on cars),
garden-lightmap.webp, garden-shade.webp and garden-env.webp. What moves is made by build_garden_things.py."""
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
from making import FINISHES, Maker                                      # noqa: E402
sys.path.insert(0, HERE)                                                # the office and the garage have a make_textures.py too
import plants                                                           # noqa: E402
import make_textures as ground                                          # noqa: E402
import garden_models as models                                          # noqa: E402
from garden_plan import *                                               # noqa: E402,F401,F403
from garden_plan import back, beside, hazards, off_road, on_landing, run, shortcut_near  # noqa: E402

ARGS, QUICK = office.ARGS, office.QUICK
DRAFT = tempfile.mkdtemp()
PATCH = 2.2                                                            # metres: the game draws the garden in squares this big, those in the picture only
speckled = models.speckled

office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.SIZE, office.SAMPLES, office.SHADE_SIZE, office.SHADE_SAMPLES = (2048, 6, 2048, 6) if QUICK else (2048, 96, 4096, 40)
# Late on a summer afternoon: these must match garden-look.ts.
office.SUN, office.SUN_COLOUR, office.SUN_WIDE = 2.5, (1, .86, .68), math.radians(1.6)
office.SKY, office.SKY_COLOUR = .62, (.74, .87, 1)
office.at_the_wall = lambda: 1e6                                        # no wall lets the sun through here


class NoWindow:
    """The office's bake lights a big window, which a garden has not: put it out whenever the bake sets its lamps."""
    def __setattr__(self, *_):
        bpy.data.objects["Window"].hide_render = True


office.LAMPS.append(NoWindow())
own = lambda name, uv="", shiny=.10, **more: dict(tex=name, tile=ground.TILE[name], uv=uv, rough=.93, shiny=shiny, **more)
FINISHES.update({
    "mown": own("mown", shiny=.12), "lawn": own("lawn", shiny=.12), "soil": own("soil"), "path": own("path"), "gravel": own("gravel"), "hedge": own("hedge", shiny=.14),
    "bark": own("bark", "grain", .15, long=1, boards=1),
    "sawn": dict(tex="sawn", tile=1, uv="own", rough=.85, shiny=.15),
    "rock": own("rock", "vary", .22), "brick": own("brick", "vary", .12),
    "stone": dict(tex="plaster", tile=.30, uv="vary", relief=.9),
    "clay": dict(tex="plaster", tile=.35, uv="vary", relief=.5),
    "old": dict(tex="lumber", tile=.42, uv="grain", relief=.6, long=1, boards=4),
    "new": dict(tex="timber", tile=.42, uv="grain", relief=.5, long=1, boards=4),
    "wood": dict(rough=.8, shiny=.2),
    "water": dict(tex="pond", tile=ground.TILE["pond"], uv="", rough=.06, shiny=.6),       # its bed: garden-pond.ts draws the water over it
    "plastic": dict(rough=.34),
    "cloth": dict(rough=.9, shiny=.1),
    "chalk": dict(rough=.95, shiny=.1, clear=.80),
    "paint": dict(rough=.95, shiny=.1, clear=.92),                       # on grass and gravel: garden-look.ts lets blades show through
    "leafy": dict(rough=1, shiny=0),
})
theirs = making.picture


SHARP = {"hedge": 512, "gravel": 640, "soil": 704, "lawn": 768, "mown": 960, "rock": 512, "brick": 448, "pond": 704, "bark": 768}


def picture(name, plain=False):
    path = os.path.join(HERE, "textures", name + ".png")
    if os.path.exists(path):
        image = bpy.data.images.load(path, check_existing=True)
        if image.size[0] > SHARP.get(name, 4096):             # no screen shows more of these than this
            image.scale(SHARP[name], SHARP[name])
            image.pack()
        return image
    return None if name.split("-")[0] in (*ground.TILE, "sawn") else theirs(name, plain)


making.picture = picture


LIFTED = .036


def under_turf(objects, now, then):
    """The lawn below the nest's turf would be baked black, so close is that above it. It takes its light from there instead: for as
    long as that is worked out, it lies on top."""
    for o in objects:
        lawn = {i for p in o.data.polygons if o.data.materials[p.material_index].name == "lawn" for i in p.vertices}
        for i in lawn if o.name != "room.nest" else ():
            if abs(o.data.vertices[i].co.z - now) < 1e-5 and (now or o.name.startswith("lies.")):
                o.data.vertices[i].co.z = then


def save_shade(shadows):
    """As the office's, packed a little harder: grass hides what that costs."""
    path, size = os.path.join(DRAFT, "office-shade.webp"), office.SHADE_SIZE
    image = bpy.data.images.new("_shade", size, size, alpha=False)
    image.colorspace_settings.is_data = True
    grey = shadows[::-1, :, None]
    image.pixels.foreach_set(np.concatenate([grey, grey, grey, np.ones_like(grey)], 2).astype(np.float32).ravel())
    image.file_format, image.filepath_raw = "WEBP", path
    image.save(quality=56)
    bpy.data.images.remove(image)


# ------------------------------------------------------------------ the ground
PATH = [p for p in ROAD if on_bed(*back(p[1], p[2]), .27) and p[2] > Y(5.72)]
MOWN = [i for a, b in ((PATIO_END, BED_IN), (BED_OUT, DOWN), (UP, BOARDS), (BANK, LOG)) for i in run(a, b)]
near_path = lambda x, y: min(math.hypot(x - p[1], y - p[2]) - p[4] for p in PATH)
overgrown = lambda i: i % N in VERGE and "L" not in data["kinds"][i % N]                   # nothing grows over a painted line
long_grass = lambda i: 24 * U * next((k for k in range(9) if not (overgrown(i - k) and overgrown(i + k))), 9) / 9      # it begins and ends little by little


def strip(m, material, colour, run, side, up, jagged=0.0, lies=False, parts=1, worn=1.0):
    """The road over these points. side(p): how far it reaches from the middle. worn: how much of its colour is left at its edges."""
    bm, rows = bmesh.new(), []
    for i, x, y, z, wide, rx, ry in run:
        reach = [side((i, x, y, z, wide)) + (m.random.uniform(-jagged, jagged) if jagged else 0) for _ in (0, 1)]
        rows.append([bm.verts.new((x + rx * o, y + ry * o, z + up)) for o in (-reach[0] + (reach[0] + reach[1]) * k / parts for k in range(parts + 1))])
    for a, b in zip(rows, rows[1:]):
        for k in range(parts):
            f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
    o = m.add(bm, material, colour, as_drawn=True)
    if worn < 1:                                             # corner k of each row lies k / parts of the way over
        tint = o.data.color_attributes["Tint"].data
        for loop in o.data.loops:
            edge = min(loop.vertex_index % (parts + 1), parts - loop.vertex_index % (parts + 1))
            keep = (worn, (1 + worn) / 2 + .04, 1)[min(2, edge)]
            tint[loop.index].color = (*(v * keep ** (1 + .5 * k) for k, v in enumerate(tint[loop.index].color[:3])), 1)
    if lies:
        o["lies"] = True
    return o


def strip_beside(m, material, colour, numbers, s, inner, up):
    """A strip along one side of the road, from `inner` metres off its middle to its edge."""
    bm, rows = bmesh.new(), []
    for i in numbers:
        rows.append([bm.verts.new(beside(i, s * (inner + (ROAD[i][4] - inner) * k / 3 + (m.random.uniform(-.004, .004) if k == 0 else 0)), up)) for k in range(4)])
    for a, b in zip(rows, rows[1:]):
        for k in range(3):
            f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
    o = m.add(bm, material, colour, as_drawn=True)
    o["lies"] = True
    return o


def patches(x0, y0, x1, y1):
    """A rectangle on the plan, cut where the patches of the garden meet."""
    cut = lambda a, b: [a, *[k * PATCH for k in range(1, 5) if a + .02 < k * PATCH < b - .02], b]
    xs, ys = cut(x0, x1), cut(y0, y1)
    return [(a, c, b, d) for a, b in zip(xs, xs[1:]) for c, d in zip(ys, ys[1:])]


def mottled(o):
    """No lawn is one green: parched and lush parts, much larger than a tile of its picture, so that nobody sees that repeat."""
    tint, at = o.data.color_attributes["Tint"].data, np.array([o.matrix_world @ v.co for v in o.data.vertices])
    dry = sum(np.sin(at[:, 0] * a + at[:, 1] * b + c) for a, b, c in ((2.1, 1.3, .4), (-1.7, 3.1, 2.2), (4.3, -2.9, 5.1), (6.1, 5.3, 1.7), (-9.7, 7.9, 3.3))) / 5 ** .5
    for loop in o.data.loops:
        c, d = tint[loop.index].color, dry[loop.vertex_index]
        tint[loop.index].color = (min(1, c[0] * (1 + .15 * d)), min(1, c[1] * (1 + .02 * d)), min(1, c[2] * (1 - .10 * d)), 1)
    return o


def grid(m, x0, y0, x1, y1, rise, material, colour, step=.10):
    nx, ny = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / step))
    bm = bmesh.new()
    rows = [[bm.verts.new((X(x0 + (x1 - x0) * i / nx), Y(y0 + (y1 - y0) * j / ny), rise(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny))) for i in range(nx + 1)] for j in range(ny + 1)]
    for a, b in zip(rows, rows[1:]):
        for i in range(nx):
            bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
    return m.add(bm, material, colour, as_drawn=True)


def squares(name):
    """The flat rectangles of one kind, as x0, y0, x1, y1 on the plan."""
    return [(*plan(*s["p"][0][:2]), *plan(*s["p"][2][:2])) for s in shapes if s["k"] == "sheet" and s["n"] == name]


def floors():
    m = Maker("Lawn", None)
    bx0, by0, bx1, by1 = BED_AT
    for q in squares("grass"):
        # Not under the flower bed or the patio.
        x0, y0, x1, y1 = q
        whole = [q]
        for hx0, hy0, hx1, hy1 in (BED_AT, (6.25, 5.6, WIDE, DEEP)):
            left = []
            for x0, y0, x1, y1 in whole:
                l, r, t, b = max(x0, hx0), min(x1, hx1), max(y0, hy0), min(y1, hy1)
                left += [(x0, y0, x1, y1)] if l >= r - 1e-6 or t >= b - 1e-6 else [p for p in ((x0, y0, x1, t), (x0, b, x1, y1), (x0, t, l, b), (r, t, x1, b)) if p[2] > p[0] + 1e-4 and p[3] > p[1] + 1e-4]
            whole = left
        for part in whole:
            for piece in patches(*part):
                mottled(speckled(grid(m, *piece, lambda *_: 0, "lawn", "#d9d9d0", .07), .58, .92, 5))
    # The road over the lawn: mown in stripes, narrower where longer grass grows in from both sides.
    def striped(material, numbers, colours, low, jagged):
        runs = []
        for a, b in zip(numbers, numbers[1:]):
            if (a + 1) % N != b:
                continue
            if not runs or runs[-1][-1] != a or a % 8 == 0:
                runs.append([a])
            runs[-1].append(b)
        for part in runs:
            o = strip(m, material, colours[part[0] // 8 % 2], [ROAD[i] for i in part], lambda p: p[4] - long_grass(p[0]), .0007, jagged, parts=4)
            speckled(o, low, 1.0, 7)
    on_soil = set(p[0] for p in PATH if on_bed(*back(p[1], p[2]), .20))
    striped("mown", [i for i in MOWN if i not in on_soil], ("#d6dfc9", "#ffffff"), .90, 0)
    striped("gravel", run(FOOT, PATIO), ("#f4eadb", "#fff6e8"), .84, .006)
    # The turf over the ants' nest, all in one group: it fades while a car is below.
    over, tops = Maker("Turf", "nest"), [(*plan(s["x"] - s["halfX"], s["y"] - s["halfY"]), *plan(s["x"] + s["halfX"], s["y"] + s["halfY"])) for s in shapes if s["n"] == "Turf"]
    held = lambda x, y: any(a - 1e-6 < x < c + 1e-6 and b - 1e-6 < y < d + 1e-6 for a, b, c, d in tops)

    def thick(x, y):
        """Turf is thick where it bridges the tunnel, and runs out level with the lawn everywhere else."""
        if over_nest(X(x), Y(y), -.045):
            return .034
        far = next((r for r in (.01, .06, .11, .16) if any(not held(x + r * math.cos(a), y + r * math.sin(a)) for a in (k * math.pi / 4 + .02 for k in range(8)))), .2)
        return {.01: .0012, .06: .0075, .11: .0185, .16: .0285}.get(far, .034)
    # The layout lays it in squares of 5 cm. Where the road goes in and comes out, it is cut along a crumbling curve instead of round them.
    mouth, cell = [p for p, q in zip(ROAD, points) if -38 < q[2] < -1], .05
    deep = [(p, edges[p[0]] * U) for p, q in zip(ROAD, points) if q[2] < -45]

    def inside(x, y):
        """How far this is behind the turf's edge, or in front of it if below 0."""
        px, py = X(x), Y(y)
        crumbs = .0035 * math.sin(px * 61 + 2 * math.sin(py * 37)) + .0025 * math.sin(py * 118 + px * 83)
        return min(math.hypot(px - p[1], py - p[2]) - edges[p[0]] * U for p in mouth) - 10 * U + crumbs
    bridged = lambda x, y: any(math.hypot(X(x) - p[1], Y(y) - p[2]) < e + 34 * U for p, e in deep)
    left, top = min(q[0] for q in tops), min(q[1] for q in tops)
    across, along = round((max(q[2] for q in tops) - left) / cell), round((max(q[3] for q in tops) - top) / cell)
    cut = {}
    for i in range(-1, across + 1):
        for j in range(-1, along + 1):
            x, y = left + i * cell, top + j * cell
            at = [[inside(x + a * cell / 4, y + b * cell / 4) for a in range(5)] for b in range(5)]
            if min(map(min, at)) < 0 < max(map(max, at)) and (held(x + cell / 2, y + cell / 2) or bridged(x + cell / 2, y + cell / 2)):
                cut[i, j] = at
    square = lambda x, y: (math.floor((x - left) / cell + 1e-4), math.floor((y - top) / cell + 1e-4))
    covered = lambda x, y: inside(x, y) > 0 if square(x, y) in cut else held(x, y)
    lawn, earth = bmesh.new(), bmesh.new()
    for (i, j), at in cut.items():
        x, y = left + i * cell, top + j * cell
        rise = [[thick(x + a * cell, y + b * cell) for a in (0, 1)] for b in (0, 1)]

        def high(u, v):
            return (rise[0][0] * (1 - u) + rise[0][1] * u) * (1 - v) + (rise[1][0] * (1 - u) + rise[1][1] * u) * v
        for b in range(4):
            for a in range(4):
                around, kept, edge = [(a, b), (a, b + 1), (a + 1, b + 1), (a + 1, b)], [], []
                for (a0, b0), (a1, b1) in zip(around, around[1:] + around[:1]):
                    here, there = at[b0][a0], at[b1][a1]
                    if here > 0:
                        kept.append((a0 / 4, b0 / 4))
                    if (here > 0) != (there > 0):
                        t = here / (here - there)
                        kept.append(((a0 + (a1 - a0) * t) / 4, (b0 + (b1 - b0) * t) / 4))
                        edge.append(kept[-1])
                if len(kept) > 2:
                    lawn.faces.new([lawn.verts.new((X(x + u * cell), Y(y + v * cell), high(u, v))) for u, v in kept])
                if len(edge) == 2 and max(high(*e) for e in edge) > .01:
                    (u0, v0), (u1, v1) = edge
                    face = earth.faces.new([earth.verts.new((X(x + u * cell), Y(y + v * cell), z)) for u, v, z in ((u0, v0, high(u0, v0)), (u0, v0, .004), (u1, v1, .004), (u1, v1, high(u1, v1)))])
                    face.normal_update()
                    n, middle = face.normal, (x + (u0 + u1) / 2 * cell, y + (v0 + v1) / 2 * cell)
                    if inside(middle[0] + n.x * .004, middle[1] - n.y * .004) > inside(middle[0] - n.x * .004, middle[1] + n.y * .004):
                        face.normal_flip()                   # its earth looks out over the road
    for i in range(across):                                  # the rest, whole, and all in one piece: its slopes meet without gaps
        for j in range(along):
            x, y = left + i * cell, top + j * cell
            if (i, j) not in cut and held(x + cell / 2, y + cell / 2):
                lawn.faces.new([lawn.verts.new((X(px), Y(py), thick(px, py))) for px, py in ((x, y), (x, y + cell), (x + cell, y + cell), (x + cell, y))])
    # The hole below follows the road, not those squares: the lawn that stays when the turf fades reaches up to the lip of the walls.
    tiles = {}

    def behind(x, y):
        px, py = X(x), Y(y)
        return (np.hypot(DUG[:, 0] - px, DUG[:, 1] - py) - DUG[:, 3]).min() - .021 + .0035 * math.sin(px * 61 + 2 * math.sin(py * 37)) + .0025 * math.sin(py * 118 + px * 83)
    fixed = squares("grass")
    bare = lambda x, y: over_nest(X(x), Y(y), .05) and not any(a < x < c and b < y < d for a, b, c, d in fixed)     # a hole that the turf bridges
    for i in range(-2, across + 2):
        for j in range(-2, along + 2):
            x, y = left + i * cell, top + j * cell
            if not (held(x + cell / 2, y + cell / 2) or bare(x + cell / 2, y + cell / 2)):
                continue
            stays = tiles.setdefault((i // 8, j // 8), None) or tiles.__setitem__((i // 8, j // 8), bmesh.new()) or tiles[i // 8, j // 8]
            at = [[behind(x + a * cell / 4, y + b * cell / 4) for a in range(5)] for b in range(5)]
            if min(map(min, at)) > 0:
                stays.faces.new([stays.verts.new((X(px), Y(py), 0)) for px, py in ((x, y), (x, y + cell), (x + cell, y + cell), (x + cell, y))])
                continue
            for b in range(4):
                for a in range(4):
                    around, kept = [(a, b), (a, b + 1), (a + 1, b + 1), (a + 1, b)], []
                    for (a0, b0), (a1, b1) in zip(around, around[1:] + around[:1]):
                        here, there = at[b0][a0], at[b1][a1]
                        if here > 0:
                            kept.append((a0, b0))
                        if (here > 0) != (there > 0):
                            t = here / (here - there)
                            kept.append((a0 + (a1 - a0) * t, b0 + (b1 - b0) * t))
                    if len(kept) > 2:
                        stays.faces.new([stays.verts.new((X(x + u * cell / 4), Y(y + v * cell / 4), 0)) for u, v in kept])
    for stays in tiles.values():
        bmesh.ops.remove_doubles(stays, verts=stays.verts, dist=1e-5)
        stays.normal_update()
        mottled(speckled(m.add(stays, "lawn", "#d9d9d0", as_drawn=True), .58, .92, 5))["lies"] = True
    for bm in (lawn, earth):
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.normal_update()
    mottled(speckled(over.add(lawn, "lawn", "#d9d9d0", as_drawn=True), .58, .92, 5))
    speckled(over.add(earth, "soil", "#d8c4ae", as_drawn=True), .62, 1.0, 30)
    for q in tops:
        x0, y0, x1, y1 = q
        for a, b, out in (((x0, y0), (x1, y0), (0, -.02)), ((x1, y0), (x1, y1), (.02, 0)), ((x1, y1), (x0, y1), (0, .02)), ((x0, y1), (x0, y0), (-.02, 0))):
            n = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / .05))
            for k in range(n):                               # its edges, of earth and roots
                p, q2 = [(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) for t in (k, k + 1)]
                middle = (p[0] + q2[0]) / 2, (p[1] + q2[1]) / 2
                if inside(*p) > 0 and inside(*q2) > 0 and covered(middle[0] - out[0] / 4, middle[1] - out[1] / 4) and not covered(middle[0] + out[0], middle[1] + out[1]) and max(thick(*p), thick(*q2)) > .01:
                    bm = bmesh.new()
                    bm.faces.new([bm.verts.new((X(x), Y(y), z)) for (x, y), z in ((p, max(.0045, thick(*p))), (p, .004), (q2, .004), (q2, max(.0045, thick(*q2))))])
                    over.add(bm, "soil", "#d8c4ae", as_drawn=True)
    speckled(strip(m, "path", "#bbb5ab", [ROAD[i] for i in run(DOWN - 7, UP + 7)], lambda p: p[4] + .011, .0002, parts=8, worn=.62), .72, 1.0, 9)
    # Low shrubs fill the border inside the climb: whoever falls into them is put back.
    cells = [(*plan(*s["p"][0][:2]), *plan(*s["p"][2][:2])) for s in shapes if s["k"] == "sheet" and s["n"] == "pit" and s["p"][0][2] > 0]
    within = lambda x, y: any(a - 1e-6 <= x <= c + 1e-6 and b - 1e-6 <= y <= d + 1e-6 for a, b, c, d in cells)
    seen = {}

    def shrubs(x, y):
        key = round(x, 3), round(y, 3)
        if key not in seen:
            deep = sum(within(x + r * math.cos(a), y + r * math.sin(a)) for r in (.02, .05, .09) for a in (k * math.pi / 4 for k in range(8))) / 24
            seen[key] = -.03 if in_pond(x, y) else .003 + .075 * max(0, deep - .35) * (1 + .5 * math.sin(x * 47 + 2 * math.sin(y * 31)) * math.sin(y * 53))
        return seen[key]
    for q in cells:
        speckled(grid(m, *q, shrubs, "hedge", "#dbe6cc", .05), .66, 1.0, 14)
    # Bare earth under the hoops, and beneath the tree house.
    b = hazards["bees"]
    around = run(*b["shelter"])
    speckled(strip_beside(m, "soil", "#dccdbf", around, b["side"], b["inner"] * U, .0009), .8, 1, 10)
    # Soil heaped a little between the plants, and lower where the path is trodden into it.
    x0, y0, x1, y1 = BED_AT
    bumps = np.random.default_rng(8)
    waves = [(bumps.uniform(-1, 1, 2) * k, bumps.uniform(0, 6.28)) for k in (14, 22, 35, 60) for _ in range(3)]

    def heap(x, y):
        px, py = X(x), Y(y)
        away = near_path(px, py)
        rough = sum(math.sin(px * w[0] + py * w[1] + p) for w, p in waves) / 12 ** .5
        return BED - .004 + min(1, max(0, away / .05)) * (.006 + .0045 * rough)
    for q in patches(x0 - .01, y0 - .01, x1 + .01, y1 + .01):
        speckled(grid(m, *q, heap, "soil", "#f0e6dc", .025), .78, 1.0, 9)
    # Gravel kicked out over the ends of its road.
    grit = random.Random(21)
    for i, on in ((FOOT, -1), (PATIO, 1)):
        for _ in range(60):
            far, off = abs(grit.gauss(0, 1.1)), grit.uniform(-.92, .92) * edges[i] * U
            k = math.floor(far * on)
            spot = beside(i + k, off).lerp(beside(i + k + 1, off), far * on - k)
            size = grit.uniform(.004, .010)
            m.pebble("rock", grit.choice(("#cbbda6", "#a89a86", "#e0d5c2")), (size, size * .8, size * .5), (spot.x, spot.y, spot.z), .2, (0, 0, grit.uniform(0, 6.28)), cuts=1)["lies"] = True
    fine = []
    for a, b in zip(PATH, PATH[1:]):
        if b[0] == a[0] + 1:
            for k in range(2):
                t = k / 2
                fine.append((a[0], *(u + (v - u) * t for u, v in zip(a[1:], b[1:]))))
    fine.append(PATH[-1])
    speckled(strip(m, "path", "#d6dce4", fine, lambda p: p[4] - .004, .0006, .0055, parts=12, worn=.52), .84, 1.0, 8)
    # Pebbles and clods along its edges.
    rng = random.Random(4)
    for p in fine:
        for side in (-1, 1):
            for _ in range(rng.choice((1, 2, 3, 5))):
                off = side * (p[4] + rng.gauss(.002, .011))
                x, y, size = p[1] + p[5] * off + rng.uniform(-.01, .01), p[2] + p[6] * off, rng.uniform(.003, .010) * rng.uniform(.6, 1.2)
                if on_bed(*(x + WIDE / 2, DEEP / 2 - y), -.03) and near_path(x, y) > -.024:
                    m.pebble("stone" if rng.random() < .4 else "wood", rng.choice(("#cfc4b0", "#b3a48c", "#8d7a66")) if rng.random() < .4 else rng.choice(("#5a3f2c", "#6b4a33", "#4b3324")), (size, size * .8, size * .6), (x, y, BED - .0005), cuts=0 if size < .007 else 1)["lies"] = True


def road_marks():
    """What Home Office does in tape, in paint: a white line wherever the layout says the road's edge is one, and an arrow of three strokes
    every so often. It is the paint of a football pitch on grass and gravel, and chalk on what is hard."""
    m, kinds = Maker("Road mark", None), data["kinds"]
    hard = lambda i: abs(points[i][2]) >= 1
    up = lambda i: .0046 if i in run(BOARDS, BANK) else .0011 if points[i][2] < 300 else .0052

    def stroke(line, wide, chalk, rise=0.0):
        """One pull of the brush along these points: never quite as wide twice, and thinner where it starts and stops."""
        bm, rows = bmesh.new(), []
        for k, p in enumerate(line):
            way = (line[min(k + 1, len(line) - 1)] - line[max(k - 1, 0)]).normalized()
            side = Vector((-way.y, way.x, 0)) * wide / 2 * (.84 if k in (0, len(line) - 1) else 1)
            rows.append([bm.verts.new(p + side * s * m.random.uniform(.86, 1.10) + Vector((0, 0, rise))) for s in (1, -1)])
        for a, b in zip(rows, rows[1:]):
            f = bm.faces.new((a[1], b[1], b[0], a[0]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        m.add(bm, "chalk" if chalk else "paint", "#fbfaf2", smooth=False, as_drawn=True)["lies"] = True

    for at, s in ((0, -1), (1, 1)):
        painted = lambda i: kinds[i % N][at] == "L"
        for first in [i for i in range(N) if painted(i) and not (painted(i - 1) and hard(i) == hard(i - 1))]:
            line = [first]
            while painted(line[-1] + 1) and hard((line[-1] + 1) % N) == hard(first):
                line.append((line[-1] + 1) % N)
            for k in range(0, len(line) - 1, 8):             # in pieces, each with the light of the ground under it
                # Its corners lie between the road's points, where one piece of the road's own ground ends and the next begins: a corner
                # right on such a seam would take the dark of it.
                spots = [beside(i, s * (edges[i] - 8) * U, up(i)) for i in line[k:k + 10]]
                stroke([a.lerp(b, .5) for a, b in zip(spots, spots[1:])], 8.5 * U, hard(first))

    def on_gap(i):
        """Would an arrow here lie across a gap between the slabs of the patio, or right up against the start line?"""
        if not hard(i) or points[i][2] * U > .09 or not (6.25 < back(*ROAD[i][1:3])[0] and 5.6 < back(*ROAD[i][1:3])[1]):
            return False
        tail, tip = back(*beside(i - 1, 0).xy), back(*beside(i + 2, 0).xy)
        long, deep = 2.5 / 6, 1.17 / 3                      # as patio() lays them
        x0, x1, y0, y1 = min(tail[0], tip[0]) - .07, max(tail[0], tip[0]) + .07, min(tail[1], tip[1]) - .07, max(tail[1], tip[1]) + .07
        if y0 > 5.9 and x0 < 6.75 and x1 > 6.66:
            return True
        rows = {int((y - 5.6) // deep) for y in (y0, y1)}
        return len(rows) > 1 or any(int((x0 - 6.25) / long - .5 * (j % 2) + 1) != int((x1 - 6.25) / long - .5 * (j % 2) + 1) for j in rows)
    for i in range(13, N, 26):
        i = next((i + d for k in range(13) for d in (k, -k) if not on_gap((i + d) % N)), i) % N
        if any(abs(points[(i + k) % N][2] - points[i][2]) > .5 for k in (-2, -1, 1, 2)) or 2.1 < back(*ROAD[i][1:3])[0] < 3.35 and back(*ROAD[i][1:3])[1] < 1:
            continue
        tail, tip = beside(i - 1, 0, up(i)), beside(i + 2, 0, up(i))
        way = (tip - tail).normalized()
        across = Vector((-way.y, way.x, 0))
        point = lambda behind, aside: tip - way * behind * U + across * aside * U
        for k, (a, b) in enumerate(((point(58, 0), point(5, 0)), (point(31, -28), point(-1, 2.5)), (point(31, 28), point(-1, -2.5)))):
            stroke([a.lerp(b, t / 5) for t in range(6)], 8.5 * U, hard(i), .0003 * k)


# ------------------------------------------------------------------ what grows
def rest(garden):
    """Everything that grows outside the flower bed."""
    pick, solid = random, [s for s in shapes if s["k"] != "sheet" and s["z0"] < 60 and s["n"] not in ("Turf", "Flower bed", "Patio step") and not s["n"].startswith("Fence")]
    at = np.array([(s["x"] * U, -s["y"] * U, s["halfX"] * U, s["halfY"] * U, math.cos(s["heading"]), math.sin(s["heading"])) for s in solid])

    def free(x, y, more):
        """Is there lawn here, away from the road, the water and whatever stands about?"""
        px, py = back(x, y)
        dx, dy = x - at[:, 0], -(y - at[:, 1])
        if (np.hypot(np.maximum(0, abs(dx * at[:, 4] + dy * at[:, 5]) - at[:, 2]), np.maximum(0, abs(dy * at[:, 4] - dx * at[:, 5]) - at[:, 3])) < more).any():
            return False
        return not (on_bed(px, py, .06 + more) or px > 6.22 - more and py > 5.57 - more or in_pond(px, py, more) or over_nest(x, y, more) or shortcut_near(x, y, more) or off_road(x, y) < more)
    # Vegetables in rows: lettuces and cabbages, carrots, and strawberries.
    for s, rows in zip([s for s in shapes if s["n"] == "Vegetable bed"], (("cabbage", "carrot", "lettuce", "carrot"), ("lettuce", "strawberry", "cabbage"), ("carrot", "lettuce", "cabbage", "strawberry", "lettuce"))):
        w, d, x, y, top = 2 * s["halfX"] * U, 2 * s["halfY"] * U, s["x"] * U, -s["y"] * U, s["z1"] * U - .022
        for j, kind in enumerate(rows):
            gap = {"cabbage": .125, "lettuce": .095, "carrot": .050, "strawberry": .090}[kind]
            n = int((w - .12) / gap)
            for k in range(n):
                garden.vegetable(kind, x + (k + .5 - n / 2) * gap + pick.uniform(-.006, .006), y + ((j + .5) / len(rows) - .5) * (d - .10), top)
    # The tree's leaves, in clumps, left out wherever they would come between the camera and the road: a crown that closes over the trunk.
    trunk = next(s for s in shapes if s["n"] == "Tree trunk")
    tx, ty, clumps = trunk["x"] * U, -trunk["y"] * U, []
    for k in range(3400):
        a, far = pick.uniform(0, 6.28), 1.22 * pick.random() ** .62
        x, y = tx + far * math.cos(a), ty + far * math.sin(a)
        z = 1.60 + .20 * max(0, 1 - (far / .75) ** 2) + pick.uniform(-.07, .07)
        if not garden.clear(x, y, z, .115) or not (.05 < x + WIDE / 2 and y < Y(.05)) or any(math.dist((x, y, z), c) < .096 for c in clumps):
            continue
        clumps.append((x, y, z))
        garden.leaves(x, y, z, pick.random() < .6)
        if pick.random() < .15:
            garden.apple(x + pick.uniform(-.05, .05), y + pick.uniform(-.05, .05), z + .075)
    print("Clumps of leaves:", len(clumps))
    # Creeping plants in the gaps of the edging, on the side away from the road.
    for k, s in enumerate(s for s in shapes if s["n"] == "Edge block"):
        x, y = s["x"] * U, -s["y"] * U
        if s["z0"] > 30 or pick.random() < .62:
            continue
        i = min(ROAD, key=lambda p: math.hypot(p[1] - x, p[2] - y) + 3 * abs(p[3] - s["z0"] * U))
        out = Vector((x - i[1], y - i[2], 0)).normalized()
        px, py = x + out.x * (s["halfY"] * U + .012), y + out.y * (s["halfY"] * U + .012)
        if not on_bed(*back(px, py), .03) and not (back(px, py)[0] > 6.2 and back(px, py)[1] > 5.55):
            garden.creeper(px, py, 0, pick.uniform(.028, .055), pick.choice((None, None, "#f4f0fa", "#c9a6e0", "#f3e27a")))
    # Reeds and irises by the water, ferns and broad leaves in the shade of the tree, and a few flowers along the fences.
    for x, y, kind in ((2.52, 1.72, "reed"), (2.60, 1.60, "reed"), (4.15, 2.55, "reed"), (4.20, 2.72, "reed"), (4.02, 3.10, "reed"), (3.92, 3.22, "iris"), (4.24, 2.38, "iris"), (2.72, 1.55, "iris"), (3.62, 3.46, "iris"), (3.40, 3.52, "reed"),
                       (2.35, 2.12, "fern"), (1.62, 2.12, "fern"), (.95, 2.10, "fern"), (2.05, 2.28, "broad"), (1.30, 2.22, "broad"), (.20, 2.35, "fern"), (.18, 2.95, "broad"), (.20, 3.45, "fern"), (.17, 4.20, "fern"), (.22, 4.55, "broad"),
                       (2.75, .95 + .18, "broad"), (4.3, 1.28, "fern"), (5.30, .15, "fern"), (5.9, .14, "broad"), (6.55, .16, "fern"), (8.60, 1.75, "broad"), (6.55, 2.95 - .2, "fern"), (8.62, 5.25, "fern"), (6.75, 1.55, "broad")):
        if garden.clear(X(x), Y(y), .10, .06) and off_road(X(x), Y(y)) > .10:
            garden.leafy(kind, X(x), Y(y), -.05 if in_pond(x, y, -.04) else 0)
    for kind, x, y, high, count, r, spread, colours in (("daisy", 7.10, .16, .17, 7, .026, .07, None), ("cosmos", 7.32, .20, .20, 6, .031, .075, ["#e0669c", "#f0a6c8", "#f7e3ee"]), ("marigold", 6.62, 3.02, .11, 6, .025, .06, ["#f58a0c", "#ffb21f"]), ("zinnia", 8.62, 2.05, .15, 5, .028, .06, ["#d7263d", "#f2643c"]), ("daisy", .22, 4.85, .15, 6, .026, .06, None)):
        garden.flower(kind, X(x), Y(y), 0, 0, high, count, r, spread, colours, leaves=16, leaf=(.05, .012))
    for x, y, r in ((8.55, 6.58, .105), (8.60, 5.78, .085), (6.42, 5.73, .070), (8.36, 6.65, .060)):     # the pots on the patio
        garden.potful(X(x), Y(y), .08 + r * 1.58, r)
    # The pond's margin: marsh marigolds, forget-me-nots and moss between the stones.
    for _ in range(230):
        a = pick.uniform(0, 6.283)
        by = pick.uniform(.955, 1.17)
        x, y = X(3.3 + .88 * by * math.cos(a)), Y(2.42 - 1.0 * by * math.sin(a))
        if off_road(x, y) < .05 or shortcut_near(x, y, .03):
            continue
        garden.creeper(x, y, .006, pick.uniform(.025, .050), pick.choice((None, None, None, "#8fb4ee", "#f2c521")))
    made = 0
    for _ in range(1500):
        x, y = pick.uniform(X(.1), X(8.65)), pick.uniform(Y(6.7), Y(.08))
        if made < 90 and pick.random() < .6 and free(x, y, .03):
            made += 1
            (garden.dandelion if pick.random() < .16 else garden.lawn_daisy)(x, y)
    for i, on in joins():                                    # grass straggles out over whatever the road goes on with
        wide = edges[i] * U - long_grass(i)
        waves = [(pick.uniform(14, 60), pick.uniform(0, 6.28)) for _ in range(5)]
        for _ in range(430):
            off = pick.uniform(-wide, wide)
            reach = .017 + .016 * sum(math.sin(off * k + p) for k, p in waves) / 1.6
            far = pick.uniform(-.014, .004) if reach <= 0 or pick.random() < .35 else reach * pick.random()
            k = far / (21.8 * U)
            spot = beside(i, off, .0008).lerp(beside(i + on * max(1, math.ceil(k)), off, .0008), k / max(1, math.ceil(k)))
            ahead = beside(i + on, 0) - beside(i, 0)
            a = math.atan2(ahead.y, ahead.x) + pick.gauss(0, .9)
            garden.sheet(spot, (math.cos(a), math.sin(a), pick.uniform(.25, .8)), (0, 0, 1), pick.uniform(.009, .017), .0027, pick.choice(("#b9d468", "#a3c45a", "#cbdc7c", "#93b954")), curl=-.7, n=2, base=.62, tip=1.15)


def joins():
    """Where the mown road ends: its last point there, and which way on along the road (1 or -1) something else begins."""
    mown = {i for i in MOWN if not on_bed(*back(*ROAD[i][1:3]), .20)}
    return [(i, on) for i in sorted(mown) for on in (1, -1) if (i + on) % N not in mown]


def in_pond(px, py, more=0.0):
    return ((px - 3.3) / (.88 * 1.09 + more)) ** 2 + ((py - 2.42) / (1.0 * 1.09 + more)) ** 2 < 1


DUG = np.array([ROAD[i][1:5] for i in run(DOWN - 11, UP + 5)])


def over_nest(x, y, more=0.0):
    return bool((np.hypot(DUG[:, 0] - x, DUG[:, 1] - y) - DUG[:, 3]).min() < .068 + more)


def planting():
    random.seed(12)
    garden = plants.Plants([p[1:3] + (p[4], p[3]) for p in ROAD])
    stems = [s for s in shapes if s["n"] == "Flower stem"]
    kinds = ("cosmos", "zinnia", "marigold", "daisy", "marigold", "cosmos", "zinnia", "daisy", "zinnia",
             "cosmos", "zinnia", "lavender", "daisy", "marigold", "marigold", "daisy", "zinnia", "daisy", "marigold", "lavender", "cosmos", "marigold", "zinnia", "daisy", "cosmos")
    look = {"cosmos": dict(high=.22, count=8, r=.034, spread=.085, colours=["#e0669c", "#f0a6c8", "#c93f82", "#f7e3ee"], leaf=(.055, .006), leaves=34, leafy="#5f9a4a"),
            "zinnia": dict(high=.17, count=6, r=.031, spread=.070, colours=["#d7263d", "#e8468a", "#f2643c"], leaf=(.058, .022), leaves=18),
            "marigold": dict(high=.125, count=8, r=.027, spread=.070, colours=["#f58a0c", "#ffb21f"], leaf=(.042, .011), leaves=30, leafy="#3f7d35"),
            "daisy": dict(high=.18, count=9, r=.028, spread=.080, colours=None, leaf=(.055, .013), leaves=22)}
    assert len(stems) == len(kinds)
    for s, kind in zip(stems, kinds):
        if kind == "lavender":
            garden.lavender(s["x"] * U, -s["y"] * U, BED, .15, 22, .040)
            continue
        garden.flower(kind, s["x"] * U, -s["y"] * U, BED, over=0, **look[kind])
    back, front = [s for s in shapes if s["n"] == "Flower row"]
    for s, spacing in ((back, .062), (front, .060)):
        x0, long, y, n = (s["x"] - s["halfX"]) * U, 2 * s["halfX"] * U, -s["y"] * U, round(2 * s["halfX"] * U / spacing)
        for k in range(n):
            x, off = x0 + (k + .5) * long / n, random.uniform(-.010, .010)
            if s is back:
                if k % 6 == 4:
                    garden.flower("daisy" if k % 12 == 4 else "cosmos", x, y + off, BED, 0, **{**look["daisy" if k % 12 == 4 else "cosmos"], "count": 5, "spread": .055, "high": .20})
                else:
                    garden.lavender(x, y + off, BED, random.uniform(.135, .165))
            elif k % 7 == 3:
                garden.flower("marigold", x, y, BED, 0, .075, 4, .021, .034, ["#ffb21f", "#f58a0c"], leaves=14, leaf=(.032, .009), leafy="#3f7d35")
            else:
                garden.low(x, y + off * .5, BED, 0, colour="#fbf7fb" if k // 4 % 2 else "#b9a2e6")
    for _ in range(420):
        x, y = random.uniform(X(BED_AT[0] + .06), X(BED_AT[2] - .06)), random.uniform(Y(BED_AT[3] - .1), Y(BED_AT[1] + .12))
        if near_path(x, y) > .035 and random.random() < .22:
            garden.cover(x, y, BED - .002)
    # Petals that have dropped, never on the path; and daisies in the lawn, off the road.
    for _ in range(46):
        s = random.choice(stems)
        x, y = s["x"] * U + random.gauss(0, .075), -s["y"] * U + random.gauss(0, .075)
        if near_path(x, y) > .015 and on_bed(x + WIDE / 2, DEEP / 2 - y, -.05):
            garden.petal(x, y, BED + .012, random.choice(("#e0669c", "#f58a0c", "#f7e3ee", "#d7263d")))
    rest(garden)
    done = garden.patches(.7)
    print("Plants:", [len(part.verts) for part in done], "corners,", sum(len(part.faces) for part in done), "faces")
    return [part.mesh(f"Plants {k}") for k, part in enumerate(done)], garden.blooms


TALL_BEDS = [(s["x"] * U, -s["y"] * U, s["halfX"] * U, s["halfY"] * U, s["z1"] * U - .022) for s in shapes if s["n"] == "Vegetable bed"]


def standing(x, y, z):
    """How high the ground is under a plant."""
    px, py = back(x, y)
    if z > 1.2:
        return z - .09                                       # the tree's leaves all move alike
    if on_bed(px, py, .05):
        return BED
    if px > 6.25 and py > 5.6:
        return .21
    return next((top for bx, by, w, d, top in TALL_BEDS if abs(x - bx) < w and abs(y - by) < d), 0)


def leaf_light(grown):
    """How plants look in the light, worked out at each corner; a third of it shines through from behind."""
    mat = bpy.data.materials.new("leafy")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf, out = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"), next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    tint, front, back, mix = (nodes.new(k) for k in ("ShaderNodeVertexColor", "ShaderNodeBsdfDiffuse", "ShaderNodeBsdfTranslucent", "ShaderNodeMixShader"))
    tint.layer_name, mix.inputs[0].default_value = "Tint", .33
    links.new(tint.outputs[0], front.inputs[0])
    links.new(tint.outputs[0], back.inputs[0])
    links.new(front.outputs[0], mix.inputs[1])
    links.new(back.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    for o in grown:
        o.data.materials.append(mat)

    def light():
        scene = bpy.context.scene
        bpy.data.objects["Window"].hide_render = True
        scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.transmission_bounces = 24 if QUICK else 96, 5, 4, 4
        scene.render.bake.target = "VERTEX_COLORS"
        settings = scene.render.bake
        settings.use_pass_direct = settings.use_pass_indirect = settings.use_pass_color = settings.use_pass_diffuse = settings.use_pass_transmission = True
        settings.use_pass_glossy = settings.use_pass_emit = False
        for o in grown:
            o.data.color_attributes.active_color = o.data.color_attributes["Light"]
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type="COMBINED")
            held = np.empty(len(o.data.vertices) * 4, np.float32)
            o.data.color_attributes["Light"].data.foreach_get("color", held)
            held = held.reshape(-1, 4)
            held[:, :3] = np.clip(held[:, :3] / 2, 0, 1)     # the game doubles it again: a white petal in the sun is brighter than 1
            held[:, 3] = 1
            o.data.color_attributes["Light"].data.foreach_set("color", held.ravel())
            print("Light on", o.name, (2 * held[:, :3].mean(axis=0)).round(3))
        for o in grown:                                      # how far the wind moves each corner: more, the higher it is over its own ground
            corners = np.empty(len(o.data.vertices) * 3, np.float32)
            o.data.vertices.foreach_get("co", corners)
            corners = corners.reshape(-1, 3)
            o.data.color_attributes["Light"].data.foreach_get("color", held := np.empty(len(corners) * 4, np.float32))
            held[3::4] = np.clip([z - standing(x, y, z) for x, y, z in corners], 0, .25) / .25
            o.data.color_attributes["Light"].data.foreach_set("color", held)
        tint.layer_name = "Light"
        for o in grown:
            o.data.color_attributes.remove(o.data.color_attributes["Tint"])
        for link in list(out.inputs["Surface"].links):
            links.remove(link)
        links.new(tint.outputs[0], bsdf.inputs["Base Color"])
        links.new(tint.outputs[1], bsdf.inputs["Alpha"])     # or the exporter leaves that number out
        links.new(bsdf.outputs[0], out.inputs["Surface"])
    return light


def no_directions(doc, views):
    """Plants are lit already: which way their corners face need not be sent. Nothing is left out for facing away, since petals and
    leaves are seen from both sides."""
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        prim["attributes"].pop("NORMAL", None)
    views[:] = office.only_used(doc, views)


def grass():
    """Where tufts stand: thick along the road and round whatever stands in the lawn, thin elsewhere. x, y on the plan and how tall, in
    the layout's units, and how much sun reaches each, 0 to 1."""
    rng, out = random.Random(21), []
    scene, sun = bpy.context.scene, Vector((track["toSun"][0], -track["toSun"][2], track["toSun"][1])).normalized()
    deps = bpy.context.evaluated_depsgraph_get()
    solid = [s for s in shapes if s["k"] != "sheet" and s["z0"] < 5 and s["n"] not in ("Turf", "Flower bed", "Patio step", "Nest wall")]
    at = np.array([(s["x"] * U, -s["y"] * U, s["halfX"] * U, s["halfY"] * U, math.cos(s["heading"]), math.sin(s["heading"])) for s in solid])
    road = np.array([(p[1], p[2], p[4] - long_grass(p[0])) for p in ROAD if p[3] < .12])
    shrubs = squares("pit")
    for _ in range(205000):
        x, y, luck = X(rng.uniform(.02, WIDE - .02)), Y(rng.uniform(.02, DEEP - .02)), rng.random()
        off = (np.hypot(road[:, 0] - x, road[:, 1] - y) - road[:, 2]).min()
        if off < .002 or off >= .035 and luck > .62:
            continue
        dx, dy = x - at[:, 0], -(y - at[:, 1])
        by = np.hypot(np.maximum(0, abs(dx * at[:, 4] + dy * at[:, 5]) - at[:, 2]), np.maximum(0, abs(dy * at[:, 4] - dx * at[:, 5]) - at[:, 3])).min()
        # Thinner where the camera only just reaches.
        thick = .8 if off < .035 else .5 if by < .03 else .085 if off < .5 else .05
        px, py = back(x, y)
        if by < .002 or luck > thick or on_landing(x, y) or on_bed(px, py, .062) or px > 6.23 and py > 5.58 or in_pond(px, py) or over_nest(x, y) or .33 < px < 2.2 and .33 < py < 1.88 or 3.3 < px < 5 and .22 < py < .88 or any(a < px < c and b < py < d for a, b, c, d in shrubs):
            continue
        tall = rng.uniform(.011, .018) if off < .05 or shortcut_near(x, y, .02) else rng.uniform(.020, .040) if by < .03 else rng.uniform(.018, .032)
        lit = sum(not scene.ray_cast(deps, Vector((x + rng.uniform(-.008, .008), y + rng.uniform(-.008, .008), tall * .8)), sun)[0] for _ in range(4)) / 4
        out.append([round(x / U), round(-y / U), round(tall / U), lit])
    print("Tufts of grass:", len(out))
    return out


def fringe():
    """Short grass where the mown road ends, leaning over that edge, so that no straight cut shows: as the tufts, and which way it leans."""
    rng, out = random.Random(5), []
    scene, sun = bpy.context.scene, Vector((track["toSun"][0], -track["toSun"][2], track["toSun"][1])).normalized()
    deps = bpy.context.evaluated_depsgraph_get()
    for i in [*MOWN, *run(FOOT + 1, PATIO)]:
        if on_bed(*back(*ROAD[i][1:3]), .2) or (i + 1) % N not in {*MOWN, *run(FOOT, PATIO)}:
            continue
        gap = (beside(i + 1, 0) - beside(i, 0)).length
        for at, s in ((0, -1), (1, 1)):
            painted, long = "L" in data["kinds"][i][at], long_grass(i)
            for _ in range(round(gap / .0052)):
                t, off = rng.random(), rng.uniform(.0005, .008) if painted else rng.gauss(.001, .0045)
                a, b = (beside(k, s * ((edges[k % N] * U) - long + off)) for k in (i, i + 1))
                p = a.lerp(b, t)
                way = (beside(i, s) - beside(i, 0)).normalized()
                lean = math.atan2(way.y, way.x) + rng.gauss(0 if painted or rng.random() < .5 else math.pi, .8)
                lit = sum(not scene.ray_cast(deps, Vector((p.x + rng.uniform(-.005, .005), p.y + rng.uniform(-.005, .005), .011)), sun)[0] for _ in range(4)) / 4
                out.append([round(p.x / U, 1), round(-p.y / U, 1), round(rng.uniform(.009, .017) / U, 1), lit, round(-lean, 1)])
    for i in run(DOWN + 2, UP - 2):                          # and round the hole that shows when the turf over the nest fades
        gap = (beside(i + 1, 0) - beside(i, 0)).length
        for s in (-1, 1):
            for _ in range(round(gap / .0065) if points[i][2] * U < -.055 else 0):
                p = beside(i, s * (edges[i] * U + rng.uniform(.021, .031))).lerp(beside(i + 1, s * (edges[(i + 1) % N] * U + rng.uniform(.021, .031))), rng.random())
                if (np.hypot(DUG[:, 0] - p.x, DUG[:, 1] - p.y) - DUG[:, 3]).min() < .020:
                    continue                                 # inside a bend, over the road's other arm
                way = (beside(i, 0) - beside(i, s)).normalized()
                lit = sum(not scene.ray_cast(deps, Vector((p.x, p.y, .036)), sun)[0] for _ in range(1))
                out.append([round(p.x / U, 1), round(-p.y / U, 1), round(rng.uniform(.009, .016) / U, 1), lit, round(-(math.atan2(way.y, way.x) + rng.gauss(0, .6)), 1)])
    print("Fringe:", len(out))
    return out


def sky():
    """The sky and the garden all round, painted: only car roofs and wet things show it."""
    h, w = 256, 512
    up = (.5 - (np.arange(h) + .5) / h)[:, None] * math.pi
    round_ = ((np.arange(w) + .5) / w - .5)[None, :] * 2 * math.pi
    way = np.stack([np.cos(up) * np.cos(round_), np.sin(up) * np.ones_like(round_), np.cos(up) * np.sin(round_)], -1)
    high = way[..., 1:2]
    blue = np.array((.20, .42, .95)) * (1 - np.clip(high, 0, 1)) ** .3 + np.array((.75, .78, .80)) * np.clip(1 - high * 2.2, 0, 1) ** 2
    rng = np.random.default_rng(5)
    puffs = sum(np.sin(way @ (rng.uniform(-1, 1, 3) * k) + rng.uniform(0, 6.28)) / k ** .5 for k in (3, 5, 8, 13, 21, 34))[..., None]
    blue = blue + np.clip(puffs - .55, 0, 1) * np.clip(high * 3, 0, 1) * np.array((1.3, 1.25, 1.2))
    hedge = .10 + .05 * np.sin(round_ * 9)[..., None] + .03 * np.sin(round_ * 23 + 1)[..., None]
    green = np.array((.07, .13, .04)) * (1 + .4 * puffs)
    out = np.where(high > hedge, blue, np.where(high > -.02, green, np.array((.16, .26, .08))))
    to = np.array(track["toSun"]) / np.linalg.norm(track["toSun"])
    near = (way @ to)[..., None]
    out = out + np.exp((near - 1) * 900) * 40 * np.array((1, .86, .66)) + np.exp((near - 1) * 12) * .5 * np.array((1, .85, .6))
    office.kit.save_rgbm(os.path.join(DRAFT, "env.webp"), np.clip(out, .01, 60).astype(np.float32))


def layout_mark():
    """Which layout the art was built from: test/garden.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


# ------------------------------------------------------------------ all of it
def split_up():
    """Gives each piece its patch of the garden, so that the game draws only those in the picture."""
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and not o["group"]:
            box = [o.matrix_world @ Vector(c) for c in o.bound_box]
            px, py = back(sum(c.x for c in box) / 8, sum(c.y for c in box) / 8)
            o["group"] = f"@{max(0, min(3, int(px / PATCH)))}{max(0, min(2, int(py / PATCH)))}"


def less_outside(bm, layer, theirs=office.islands):
    """What lies outside the garden, or on its fences, gets less of the light picture."""
    for island in theirs(bm, layer):
        c = island[0].calc_center_median()
        px, py = back(c.x, c.y)
        if px < -.02 or py < -.02 or px > 8.8 or py > 6.82 or c.z > .5 and (px < .03 or py < .03):
            for loop in (loop for f in island for loop in f.loops):
                loop[layer].uv *= .42
        yield island


if __name__ == "__main__":
    office.islands = less_outside
    bpy.ops.wm.read_factory_settings(use_empty=True)
    drawn = {"Turf", "Flower bed", "Flower stem", "Flower row", "Nest wall", "Goal net", "Slide edge", "Lily pad", "Patio step"}       # laid, grown or built elsewhere
    lost = set()
    for s in shapes:
        if s["k"] == "sheet" or s["n"] in drawn or s["n"].startswith("Fence"):
            continue
        make = models.MODELS.get(s["n"])
        if not make:
            lost.add(s["n"])
        (make or office.plain)(Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s.get("heading", 0)), s, 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U)
    print("Still plain:", ", ".join(sorted(lost)) or "nothing")
    floors()
    road_marks()
    models.scenery()
    count = {}
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            key = o.name.split(".")[0] + " " + o.data.materials[0].name
            count[key] = count.get(key, 0) + sum(len(p.vertices) - 2 for p in o.data.polygons)
    print("Triangles:", ", ".join(f"{k} {n}" for k, n in sorted(count.items(), key=lambda kv: -kv[1])[:26]))
    if "--count" in ARGS:
        kinds, made = {}, plants.Plants.add
        def counting(self, verts, faces, tints):
            who, frame = "", sys._getframe(1)
            while frame:                                         # the outermost thing in plants.py that asked for it
                who, frame = frame.f_code.co_name if frame.f_code.co_filename.endswith("plants.py") else who, frame.f_back
            kinds[who] = kinds.get(who, 0) + sum(len(f) - 2 for f in faces)
            return made(self, verts, faces, tints)
        plants.Plants.add = counting
        planting()
        print("In plants:", ", ".join(f"{k} {n}" for k, n in sorted(kinds.items(), key=lambda kv: -kv[1])))
        sys.exit()
    split_up()
    room, lying = office.join()
    print("Patches:", len(room), "faces:", sum(len(o.data.polygons) for o in room), "+", sum(len(o.data.polygons) for o in lying), f"{time.perf_counter() - office.began:.0f} s in")
    for o in lying:
        o.hide_render = True
    for o in room:
        if o.name == "room.nest":                            # it keeps no light from the road below, which is seen when it has faded
            o.visible_shadow = o.visible_diffuse = False
    office.pack_light(room)
    grown_up, blooms = planting()
    light_plants = leaf_light(grown_up)
    if "--save" in ARGS:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "garden.blend"), compress=True)
    light, shadows = office.bake(room)
    save_shade(shadows)
    office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), np.maximum(light, .05))
    bpy.context.view_layer.update()
    tufts, edging = grass(), fringe()
    print(f"{time.perf_counter() - office.began:.0f} s in")
    light_plants()
    under_turf(lying, 0, LIFTED)
    office.lay_down(room, lying)
    under_turf(room, LIFTED, 0)
    office.export(room)
    shutil.move(os.path.join(DRAFT, "office-room.glb"), os.path.join(DRAFT, "room.glb"))
    office.kit.drop_unseen = no_directions
    office.export(grown_up)
    sky()
    with open(os.path.join(OUT, "garden-grass.json"), "w") as f:
        json.dump({"layout": layout_mark(), "tufts": [round(v, 1) if v % 1 else int(v) for t in tufts for v in t], "fringe": [round(v, 1) if v % 1 else int(v) for t in edging for v in t], "blooms": [[round(x / U), round(-y / U), round(z / U), round(r / U)] for x, y, z, r in blooms]}, f, separators=(",", ":"))
    for old, new in (("room.glb", "room.glb"), ("office-room.glb", "plants.glb"), ("office-lightmap.webp", "lightmap.webp"), ("office-shade.webp", "shade.webp"), ("env.webp", "env.webp")):
        shutil.move(os.path.join(DRAFT, old), os.path.join(OUT, "garden-" + new))
        print(f"garden-{new}: {os.path.getsize(os.path.join(OUT, 'garden-' + new)) / 1e6:.2f} MB")
    shutil.rmtree(DRAFT)
    print(f"Done in {time.perf_counter() - office.began:.0f} s")
