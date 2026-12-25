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
from making import linear                                               # noqa: E402
from kitchen_rest import MODELS, MOVING, PLAN, SHEETS, TOP, Maker, U, board, data, shapes, tin_floor, toned, track, worktop    # noqa: E402

ARGS = office.ARGS
OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "kitchen"), tempfile.mkdtemp()
FILES = ("room.glb", "lightmap.webp", "shade.webp", "env.webp")
# The borrowed functions work on this room, and write where this script picks their files up.
office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.data = {**data, "hazards": {"cradle": dict(zip("xyz", (*PLAN(5.3, .95), TOP / U)))}}       # where the panorama is taken from: beside the hob
office.SKY, office.SKY_COLOUR = .42, (.82, .89, 1)                      # late afternoon: a low, warm sun and lamps already lit
office.SUN, office.SUN_COLOUR = 1.75, (1, .84, .63)                     # the game's sun: kitchen-render.ts


# ------------------------------------------------------------------ everything flat
def sheets():
    """The flat faces: most have a model by their name, group and colour. What has none stays plain, one mesh for each colour."""
    many, plain = {}, []
    for q in shapes:
        if q["k"] == "sheet":
            many.setdefault((q["n"], q.get("g") or "", q["c"]), []).append(q["p"])
    for (name, g, colour), faces in many.items():
        if (name, g, colour) == ("bench", "", "#d9d3c7"):                   # along the back wall it is one slab with a rounded edge
            back = [p for p in faces if all(c[0] * U + 4.1 > 1.1 and c[1] * U + 2.5 < .75 for c in p)]
            worktop(back)
            faces = [p for p in faces if p not in back]
        if name == "plates" and not g:
            tin_floor(faces)
            continue
        if (name, g, colour) == ("ramp", "", "#b98a5a"):
            assert len(faces) == 1, "the board on the worktop has moved"
            board(faces)
            continue
        if (name, g, colour) in SHEETS:
            SHEETS[name, g, colour](name, g, faces)
            continue
        plain.append(f"{name} {g} {colour}")
        m, bm = Maker(name, g), bmesh.new()
        for p in faces:
            f = bm.faces.new([bm.verts.new((x * U, -y * U, z * U)) for x, y, z in p])
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        m.add(bm, "satin", toned(colour, .97, .14), smooth=False, as_drawn=True)
    print("Plain faces:", ", ".join(plain) or "none")


def road_marks():
    """The start line, tape wherever the track says its edge is tape, and an arrow every so often. The tape is Home Office's, torn off
    the roll in short lengths, in the kitchen's colours: teal on stone, tiles and glass, cream on wood, and tomato red for the arrows."""
    points, start, n = track["points"], track["start"], len(track["points"])
    edges, kinds = data["edges"], data["kinds"]
    makers = {}
    sheet = lambda g, *a, **k: makers.setdefault(g, Maker("Track mark", g)).sheet(*a, **k)
    metres = lambda p: (p[0] * U, -p[1] * U, p[2] * U)
    line, square = start["x"] + .25 / U, 17
    for row in range(3):
        for k in range(-7, 7):
            x, y, z = line + row * square, start["y"] + k * square, start["z"] + .8
            sheet(None, "satin", "#17191d" if (row + k) % 2 else "#f4f2ec", [metres(p) for p in ((x, y, z), (x + square, y, z), (x + square, y + square, z), (x, y + square, z))])["lies"] = True
    WOODS = {s["c"] for s in shapes if s["k"] == "sheet" and s.get("g") in ("table", "board")} | {"#c08d57"}        # and the trolley's
    TEAL, CREAM, TOMATO = "#1f6f78", "#f1e6cb", "#d5402a"
    pick, strips = random.Random(8), {}
    lying = [s for s in shapes if s["k"] == "sheet"]

    def under(x, y, z):
        """What a spot of the road lies on: the group it fades with, and its colour."""
        for s in lying:
            p = s["p"]
            if max(q[2] for q in p) < z - 4 or min(q[2] for q in p) > z + 4:
                continue
            turns = [(b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) for a, b in zip(p, p[1:] + p[:1])]
            if all(t >= -1 for t in turns) or all(t <= 1 for t in turns):
                return s.get("g"), s["c"]
        return None, None

    def place(i, side, up=.3):
        (x, y, z), a, b = points[i % n], points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        return x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side, z + up

    def level(i):
        return all(abs(points[(i + d) % n][2] - points[i % n][2]) < .5 for d in (-1, 1))

    def tape(g, colour, a, b, wide, up, along=0.0):
        """One length pulled off the roll, pressed down and torn off: straight, with ragged ends."""
        a, b = Vector(a), Vector(b)
        way = (b - a).normalized()
        side = Vector((-way.y, way.x, 0))
        if g not in strips:
            bm = bmesh.new()
            strips[g] = bm, bm.loops.layers.uv.new("UVMap"), []
        bm, layer, shades = strips[g]
        teeth, slant, rim = 7, pick.uniform(-.0022, .0022), []
        for end, sign in ((a, -1), (b, 1)):
            for k in range(teeth + 1):
                t = (k / teeth - .5) * -sign
                rag = sign * (slant * t * 2 + pick.uniform(-.0007, .0009) * (1.6 if k % 2 else 1))
                rim.append(end + side * wide * t + way * rag + Vector((0, 0, up)))
        f = bm.faces.new([bm.verts.new(p) for p in rim])
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        for loop in f.loops:
            p = loop.vert.co - a
            loop[layer].uv = along + p.dot(way) / .3, (p.dot(side) + wide / 2) / .3 + along
        shades.append([c * pick.uniform(.93, 1.02) for c in linear(colour)])

    def lay_tape(g, colour, line):
        """Tape does not bend: round a corner it goes down in short lengths, each lapping over the last."""
        kept = [line[0]]
        for p in line[1:]:
            if (p - kept[-1]).length > .012:
                kept.append(p)
        if max((p - kept[0]).length for p in kept) < .22:         # a stub marks nothing
            return
        for _ in range(2):
            soft = [kept[0]]
            for a, b, c in zip(kept, kept[1:], kept[2:]):
                soft += [b.lerp(a, .25), b.lerp(c, .25)] if (b - a).angle(c - b, 0) < 1.05 else [b]
            kept = soft + [kept[-1]]
        at, k = 0, 0
        while at < len(kept) - 1:
            stop = at + 1
            while stop + 1 < len(kept):
                a, b = kept[at], kept[stop + 1]
                chord = (b - a).normalized()
                if max(((p - a) - chord * (p - a).dot(chord)).length for p in kept[at:stop + 2]) > .0011 or (b - a).length > .34:
                    break
                stop += 1
            a, b = kept[at], kept[stop]
            way = (b - a).normalized()
            jog = Vector((-way.y, way.x, 0)) * pick.uniform(-.0007, .0007)
            tape(g, colour, a - way * .007 + jog, b + way * .007 - jog, 6.5 * U, (.0003, .0006)[k % 2], pick.random())
            at, k = stop, k + 1

    def lies_on(i, side):
        g, colour = under(*place(i, side, 0))
        return g, CREAM if colour in WOODS else TEAL
    for side, at in ((-1, 0), (1, 1)):
        run, on = [], None
        for i in range(n + 1):
            here = lies_on(i, side * (edges[i % n] - 3.25)) if i < n and kinds[i][at] == "T" and level(i) else None
            if run and here != on:
                lay_tape(*on, [Vector(metres(place(k, side * (edges[k % n] - 3.25)))) for k in (*run, run[-1] + 1)])
                run = []
            if here:
                run, on = [*run, i], here
    bottle = data["hazards"]["bottle"]
    # Through the fridge an arrow stands wherever a driver has to turn next, up the board and down the cheese as well.
    spot = lambda x, y, z: min(range(n), key=lambda i: math.dist(points[i], ((x - 4.1) / U, (y - 2.5) / U, z / U)))
    fridge = [spot(*at) for at in ((.33, 1.62, .99), (.36, .84, 1.09), (.41, .36, 1.09), (.66, .28, 1.09), (.87, .68, .98))]
    first, last = spot(.3, 2.2, .9), spot(.87, 1.0, .9)
    for i in (*(i for i in range(13, n, 26) if not first <= i <= last), *fridge):
        here = points[i]
        if math.hypot(here[0] - bottle["x"], here[1] - bottle["y"]) < bottle["halfY"] + 60 or i not in fridge and not (level(i - 1) and level(i) and level(i + 1)):      # none under the bottle
            continue
        # An arrow in three strips of the same tape.
        (x0, y0, z0), (x1, y1, z1) = place(i - 1, 0), place(i + 2, 0)
        way = Vector((x1 - x0, y1 - y0, z1 - z0 if i in fridge else 0)).normalized()
        across, tip = Vector((-way.y, way.x, 0)).normalized(), Vector((x1, y1, z1 if i in fridge else z0))
        point = lambda back, aside: metres(tip - way * back + across * aside)
        g = under(*here)[0]
        tape(g, TOMATO, point(58, 0), point(5, 0), 8.5 * U, .0004, pick.random())
        for k, aside in enumerate((-1, 1)):
            tape(g, TOMATO, point(31, aside * 28), point(-1, -aside * 2.5), 8.5 * U, .0007 + .0003 * k, pick.random())
    for g, (bm, _, shades) in strips.items():
        obj = Maker("Road tape", g).add(bm, "tape", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
        obj["lies"] = True
        tint = obj.data.color_attributes["Tint"].data
        for p, c in zip(obj.data.polygons, shades):
            for k in p.loop_indices:
                tint[k].color = (*c, 1)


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
    for x, y in ((2.6, 1.5), (4.1, 2.9), (6.4, 2.9), (1.2, 4.2), (4.6, 4.3)):
        lamp("Pendant", "SPOT", (x, y, 2.35), 32, warm, .10, 124)
    cold = (.86, .95, 1)                                    # white enough for food to keep its colours
    lamp("Fridge light", "AREA", (.50, .56, 1.845), 7.0, cold, (.34, .24))
    lamp("Shelf light", "AREA", (.62, -.02, 1.27), .8, (.74, .90, 1), (.85, .10))          # under the top shelf, for what lies below it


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
