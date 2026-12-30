"""Build, light and export what the living room looks like, from its layout. Run headless after build-living.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/living/build_living_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials: no bake
    ... -- --save       also write living.blend beside this script, to look round in Blender

It works as art/kitchen/build_kitchen_art.py does: it borrows the home office's light, packing and export
(art/office/build_office_art.py) and its making.py. It reads src/assets/living/living-track.json, so what you see stands where
the cars hit it. Shapes with no model in MODELS stay plain. It writes, into src/assets/living: living-room.glb,
living-lightmap.webp, living-shade.webp, living-env.webp and living-light.json."""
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
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import build_office_art as office                                       # noqa: E402
from making import linear, toned                                        # noqa: E402
import living_models                                                    # noqa: E402
from living_models import MODELS, PLAN, SHEETS, Maker, U, data, shapes, track    # noqa: E402

ARGS = office.ARGS
OUT, DRAFT = os.path.join(HERE, "..", "..", "src", "assets", "living"), tempfile.mkdtemp()
FILES = ("room.glb", "lightmap.webp", "shade.webp", "env.webp")
# The borrowed functions work on this room, and write where this script picks their files up.
office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.data = {**data, "hazards": {"cradle": dict(zip("xyz", (*PLAN(4.4, 3.5), .5 / U)))}}        # where the panorama is taken from: over the coffee table
if not office.QUICK:
    office.SIZE, office.SAMPLES = 3072, 160                             # sharper shadows under things, and less to clean up
office.SKY, office.SKY_COLOUR = .2, (.55, .68, 1)                      # dusk: the last of a low sun, the fire, the lamps and the candles lit
office.SUN, office.SUN_COLOUR = .85, (1, .66, .4)                      # the game's sun: living-render.ts


# ------------------------------------------------------------------ everything flat
def sheets():
    """The flat faces: most are the tops of furniture, which draws them itself. Those that are not have a model by their kind, or
    their kind and colour. What has none stays plain, one mesh for each colour."""
    many, plain = {}, []
    for q in shapes:
        if q["k"] == "sheet":
            many.setdefault((q["n"], q.get("g") or "", q["c"]), []).append(q["p"])
    for (name, g, colour), faces in many.items():
        make = SHEETS.get((name, colour)) or SHEETS.get(name)
        if make:
            make(name, g, faces)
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
    the roll in short lengths: cream on the rug, teal on wood, and tomato red for the arrows."""
    points, start, n = track["points"], track["start"], len(track["points"])
    edges, kinds = data["edges"], data["kinds"]
    makers = {}
    sheet = lambda g, *a, **k: makers.setdefault(g, Maker("Track mark", g)).sheet(*a, **k)
    metres = lambda p: (p[0] * U, -p[1] * U, p[2] * U)
    line, square = start["x"] - .25 / U, 17
    for row in range(3):
        for k in range(-8, 8):
            x, y, z = line - row * square, start["y"] + k * square, start.get("z", 0) + .8
            sheet(None, "satin", "#17191d" if (row + k) % 2 else "#f4f2ec", [metres(p) for p in ((x - square, y, z), (x, y, z), (x, y + square, z), (x - square, y + square, z))])["lies"] = True
    CREAM = "#f1e6cb"
    BRIGHT = "#35d0c0"                                                   # neither the oak nor the rug has this colour
    AMBER = "#ffd640"                                                    # the way on to the footrest: not the road, but a driver may take it
    way_on, nose = data["shortcut"]["path"][0][0], data["hazards"]["footrest"]["nose"]
    opens = lambda x, y: abs(x - way_on) < 98 and nose - 30 < y < nose + 150
    pick, strips = random.Random(8), {}
    lying = [s for s in shapes if s["k"] == "sheet"]

    def under(x, y, z):
        """What a spot of the road lies on: the group it fades with, and its kind."""
        best = (None, None, -1e9)
        for s in lying:
            p = s["p"]
            if max(q[2] for q in p) < z - 4 or min(q[2] for q in p) > z + 4:
                continue
            turns = [(b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) for a, b in zip(p, p[1:] + p[:1])]
            if (all(t >= -1 for t in turns) or all(t <= 1 for t in turns)) and max(q[2] for q in p) > best[2]:
                best = (s.get("g"), s["n"], max(q[2] for q in p))
        return best[:2]

    def top(x, y, z):
        """How high whatever lies under a spot of the road is: the rug is a hair above the boards the road is measured on."""
        high = z
        for s in lying:
            p = s["p"]
            if max(q[2] for q in p) < z - 4 or min(q[2] for q in p) > z + 4:
                continue
            turns = [(b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) for a, b in zip(p, p[1:] + p[:1])]
            if all(t >= -1 for t in turns) or all(t <= 1 for t in turns):
                high = max(high, max(q[2] for q in p))
        return high

    def place(i, side, up=.3):
        (x, y, z), a, b = points[i % n], points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        px, py = x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side
        return px, py, top(px, py, z) + up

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
            tape(g, colour, a - way * .007 + jog, b + way * .007 - jog, 6.5 * U, (.0012, .0022)[k % 2], pick.random())
            at, k = stop, k + 1

    def lies_on(i, side):
        g, kind = under(*place(i, side, 0))
        return g, CREAM if kind == "cushion" else BRIGHT
    for side, at in ((-1, 0), (1, 1)):
        run, on = [], None
        for i in range(n + 1):
            here = lies_on(i, side * (edges[i % n] - 3.25)) if i < n and kinds[i][at] == "T" and level(i) else None
            if here and side > 0 and opens(*place(i, edges[i] - 3.25)[:2]):   # no tape across the way on to the footrest
                here = None
            if run and here != on:
                line = []
                for k in (*run, run[-1] + 1):
                    # On the inside of a tight corner the edge doubles back on itself: tape is not laid in a hook.
                    spot, ahead = Vector(metres(place(k, side * (edges[k % n] - 3.25)))), Vector((points[(k + 1) % n][0] - points[k % n][0], points[k % n][1] - points[(k + 1) % n][1], 0))
                    if not line or (spot - line[-1]).dot(ahead.normalized()) > .016:
                        line.append(spot)
                # Nor does it end in a curl, where the road swings away under a ramp's foot.
                for end in (-1, 0):
                    while len(line) > 6:
                        tip = (line[-1] - line[-2]) if end else (line[1] - line[0])
                        rest = (line[-4] - line[-6]) if end else (line[5] - line[3])
                        # Round the outside of a bend it may turn with the road; bunched up on the inside it is a hook.
                        if tip.normalized().dot(rest.normalized()) > (.93 if tip.length < .036 else .5):
                            break
                        line.pop(end)
                if len(line) > 3:
                    lay_tape(*on, line)
                run = []
            if here:
                run, on = [*run, i], here
    record = data["hazards"]["record"]
    def flat(i):
        """May an arrow lie here? All of it on one thing: across the rug's edge one end would be under the rug."""
        here = points[i % n]
        if math.hypot(here[0] - record["x"], here[1] - record["y"]) < record["radius"] + 60 or not (level(i - 1) and level(i) and level(i + 1)) or under(*here)[1] in ("keys", "vinyl", "deck"):
            return False
        return len({(under(*points[(i + d) % n]), round(top(*points[(i + d) % n]), 1)) for d in range(-6, 6)}) == 1

    def arrow(g, colour, behind, tip):
        """An arrow in three strips of the same tape."""
        tip = Vector(tip)
        way = Vector((tip.x - behind[0], tip.y - behind[1], 0)).normalized()
        across = Vector((-way.y, way.x, 0))
        point = lambda back, aside: metres(tip - way * back + across * aside)
        tape(g, colour, point(58, 0), point(5, 0), 8.5 * U, .0012, pick.random())
        for k, aside in enumerate((-1, 1)):
            tape(g, colour, point(31, aside * 28), point(-1, -aside * 2.5), 8.5 * U, .0022 + .0010 * k, pick.random())

    for want in range(24, n, 26):
        i = next((want + d for d in (0, -2, 2, -4, 4, -6, 6, -8, 8, -10, 10) if flat(want + d)), None)
        if i is None:
            continue
        i %= n
        here = points[i]
        (x0, y0, z0), (x1, y1, z1) = place(i - 1, 0), place(i + 2, 0)
        g, kind = under(*here)
        arrow(g, BRIGHT if kind in ("floor", "rug", "ruck") else CREAM, (x0, y0), (x1, y1, z0))         # pale on the hearth and the furniture
    for back in (18, 100):                                               # two more show the way on to the footrest
        y = nose + back
        arrow(under(way_on, y, 0)[0], AMBER, (way_on, y + 20), (way_on, y, top(way_on, y, 0) + .3))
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
        if s["k"] == "sheet":
            continue
        if s["k"] == "run":
            MODELS[s["n"]](None, s)
            continue
        m = Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"], s.get("heading", 0))
        make = MODELS.get(s["n"])
        if not make:
            lost.add(s["n"])
        (make or office.plain)(m, s, 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U)
    sheets()
    road_marks()
    print("Still plain:", ", ".join(sorted(lost)) or "nothing")


def apart(least=.0011, passes=8):
    """Lift whatever lies too close on something else: lettering on a lid, a cover on its pages. The game stores a corner to the nearest
    quarter of a millimetre, so what is nearer than that ends up level with what it lies on, and the two flicker."""
    from mathutils.bvhtree import BVHTree
    slope = math.radians(70)
    look = -Vector((math.cos(slope) * 2 ** -.5, -math.cos(slope) * 2 ** -.5, math.sin(slope)))       # the game's own line of sight
    step, still = .004, {}
    bpy.context.view_layer.update()
    size = {o: max(o.dimensions) * sorted(o.dimensions)[1] for o in bpy.context.scene.objects if o.type == "MESH"}
    small = {o for o, by in size.items() if by < .12 and max(o.dimensions) < .8}                 # the floor, the rug and the furniture stay where they are
    for turn in range(passes):
        bpy.context.view_layer.update()
        spots, faces, owner = [], [], []
        for o in bpy.context.scene.objects:
            if o.type != "MESH":
                continue
            first, world = len(spots), o.matrix_world
            spots += [world @ v.co for v in o.data.vertices]
            for p in o.data.polygons:
                faces.append([first + k for k in p.vertices])
                owner.append(o)
        tree, lift, pairs = BVHTree.FromPolygons(spots, faces), {}, {}
        shift = step * turn / passes                                      # not through the same spots every time
        for a in range(int(8.6 / step)):
            for b in range(int(6.6 / step)):
                loc, normal, face, _ = tree.ray_cast(Vector((a * step - 4.3 + shift, b * step - 3.3 + shift, 0)) - look * 2.6, look)
                if loc is None or normal.dot(look) > 0:
                    continue
                # The next thing down that faces the camera too. Undersides do not show.
                at, o = loc, owner[face]
                for _ in range(4):
                    under, normal2, face2, _ = tree.ray_cast(at + look * 1e-6, look, .004)
                    if under is None or normal2.dot(look) < 0 and owner[face2] is not o:
                        break
                    at = under
                if under is None or normal2.dot(look) > 0 or owner[face2] is o or normal.dot(normal2) < .9:
                    continue
                gap = (loc - under).dot(normal)
                if gap < least - .00005 and o in small and least - gap > pairs.get((o, owner[face2]), (0, None))[0]:
                    pairs[o, owner[face2]] = least - gap, normal.copy()
        for (o, on), (by, up) in pairs.items():
            # Two that each lie on the other somewhere: the smaller one gives way, or they would climb for ever.
            if (on, o) in pairs and (size[o], o.name) > (size[on], on.name) or still.get(o.name, 0) >= .003:
                continue
            if by > lift.get(o, (0, None))[0]:
                lift[o] = by, up
        for o, (by, up) in lift.items():
            o.matrix_world = Matrix.Translation(up * by) @ o.matrix_world
            still[o.name] = still.get(o.name, 0) + by
        print(f"  Surfaces too close, pass {turn + 1}: {len(lift)} lifted")
        if not lift:
            break
    far = sorted(((round(v * 1000, 1), k) for k, v in still.items() if v > .002), reverse=True)
    print("  Lifted by more than 2 mm:", far[:12])


def lamps():
    """The fire's glow out of its opening, the two lamps and the ceiling's lights: all warm."""
    def lamp(name, kind, at, energy, colour, soft, turn=(0, 0, 0)):
        light = bpy.data.lights.new(name, kind)
        light.energy, light.color = energy, colour
        if kind == "AREA":
            light.shape, light.size, light.size_y = "RECTANGLE", *soft
        elif kind == "SPOT":
            light.spot_size, light.spot_blend, light.shadow_soft_size = math.radians(126), .85, soft
        else:
            light.shadow_soft_size = soft
        o = bpy.data.objects.new(name, light)
        o.location = (at[0] - 4.3, 3.3 - at[1], at[2])
        o.rotation_euler = turn
        bpy.context.scene.collection.objects.link(o)
        office.LAMPS.append(o)
    lamp("Fire", "AREA", (.27, 3.3, .3), 44, (1, .42, .12), (.9, .4), (0, -math.pi / 2, 0))
    lamp("Embers", "POINT", (.2, 3.3, .2), 5, (1, .3, .06), .08)
    lamp("Table lamp", "POINT", (6.08, .34, 1.0), 26, (1, .78, .5), .06)
    lamp("Floor lamp", "POINT", (.755, .2, 1.44), 44, (1, .8, .54), .1)
    # A bulb cannot light the outside of its own shade: a ring of small lights does, so that both shades glow.
    for x, y, z, r in ((6.08, .34, 1.0, .2), (.755, .2, 1.45, .25)):
        for k in range(6):
            lamp("Shade glow", "POINT", (x + r * math.cos(k * math.pi / 3), y + r * math.sin(k * math.pi / 3), z), .5, (1, .74, .44), .03)
    # The candles in the three lanterns on the rug.
    for s in shapes:
        if s.get("kind") == "lanterns":
            line = living_models.living_edges.Line(s["path"], living_models.ROUTE)
            for share, back, high in ((.2, .06, .12), (.52, .03, .05), (.82, .05, .2)):
                p = line.spot(line.long * share, back, high)
                light = bpy.data.lights.new("Candle", "POINT")
                light.energy, light.color, light.shadow_soft_size = 5, (1, .6, .24), .02
                candle = bpy.data.objects.new("Candle", light)
                candle.location = p
                bpy.context.scene.collection.objects.link(candle)
                office.LAMPS.append(candle)
    for x, y in ((3.0, 2.2), (5.6, 2.2), (7.3, 2.6), (4.3, 4.9), (1.6, 4.6)):                    # the ceiling's own lights, far out of the picture
        lamp("Ceiling light", "SPOT", (x, y, 2.38), 8, (1, .86, .68), .12)


def layout_mark():
    """Which layout the art was built from: test/living.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
build()
apart()
if "--count" in ARGS:
    print("Faces:", sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH"))
    sys.exit()
if "--save" in ARGS:
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "living.blend"), compress=True)
room, lying = office.join()
for o in lying:
    o.hide_render = True
office.pack_light(room)
lamps()
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = office.kit.load_light(os.path.join(OUT, "living-lightmap.webp"))[::-1]
    office.SIZE = light.shape[0]
else:
    light, shadows = office.bake(room)
    office.save_shade(shadows, 72)
    # Beside the fire the light is far brighter than a picture can keep. Bring the brightest down gently, all three colours together:
    # cut off one by one, the red goes first and the stone turns green.
    most = light.max(2, keepdims=True)
    light *= np.where(most > 1.5, 1.5 + 1.9 * (1 - np.exp(-(most - 1.5) / 1.9)), most) / np.maximum(most, 1e-6)
    light = np.maximum(light, .06)
    office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), light)
office.lay_down(room, lying)
if not office.QUICK or not os.path.exists(os.path.join(OUT, "living-env.webp")):
    for lamp in office.LAMPS:
        lamp.hide_render = False
    office.render_env()
json.dump({"layout": layout_mark(), "every": 4, "light": office.light_along(room, light)}, open(os.path.join(OUT, "living-light.json"), "w"), separators=(",", ":"))
for image in bpy.data.images:                                           # how dull a board is needs no fine print: half the size, a quarter of the download
    if "-orm" in image.name and image.size[0] >= 1024:
        image.scale(image.size[0] // 2, image.size[1] // 2)
office.export(room)
for name in FILES:
    if os.path.exists(os.path.join(DRAFT, "office-" + name)):
        shutil.move(os.path.join(DRAFT, "office-" + name), os.path.join(OUT, "living-" + name))
shutil.rmtree(DRAFT)
print(f"Done in {time.perf_counter() - office.began:.0f} s")
