"""Build, light and export what the Bedroom looks like, from the layout. Run headless after build-bedroom.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/bedroom/build_bedroom_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials or reflections: no bake
    ... -- --tally      only builds, and says where the corners go
    ... -- --card       only the picture in the track menu
    ... -- --peek 3.4,1.5,2.4 out.png   only a quick look at the models round that spot on the plan, so many metres across
    ... -- --save       also write art/bedroom/bedroom.blend, to look round in Blender

Where Blender is a Python module instead (pip install bpy), art/bedroom/run.py runs it: python3 art/bedroom/run.py art/bedroom/build_bedroom_art.py -- --quick

It reads src/assets/bedroom/bedroom-track.json, so what you see always stands where the cars hit it. Every named shape there
becomes a model (MODELS) or, until it has one, stays a plain shape with softened edges. It writes, into src/assets/bedroom:
  bedroom-room.glb       everything that stands still, one mesh for each group that fades together
  bedroom-things.glb     what moves and has a model: each hangs from a node of its own name (moving.py)
  bedroom-lightmap.webp  soft daylight and light bounced off things, and bedroom-shade.webp, how much of the sun reaches each spot
  bedroom-env.webp       the room all round, for reflections
  bedroom-light.json     the soft light along the road, for the cars, and which layout this was built from

How things are made (art/office/making.py) and how a room is joined, lit and packed (art/office/build_office_art.py) are Home
Office's; how the baked light is cleaned and the sun let in through a window (art/nursery/light.py) is the Nursery's.
"""
import json
import math
import os
import random
import shutil
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import ARGS, HERE, MID, MODELS, OAK, OUT, PINE, ROOM, SUN_COLOUR, WHITE, WORK, data, grid, making, model, on, plan, room_kit, where, wrapped  # noqa: E402
import moving                                                            # noqa: E402
import furniture                                                         # noqa: E402  (its models add themselves to MODELS)
import bedding                                                           # noqa: E402,F401
import clutter                                                           # noqa: E402,F401
import edges                                                             # noqa: E402,F401
import tape                                                              # noqa: E402
import light as cleaning                                                 # noqa: E402  (art/nursery/light.py)
from making import FRONT, U, Maker, linear, ring, toned                 # noqa: E402

# ------------------------------------------------------------------ plain, until it has a model
def plain(m, s, w, d, h):
    if s["k"] == "sheet":
        return flat_sheet(s)
    colour = toned(s["c"], .97, .10)
    if s["k"] == "can":
        r, soft = w / 2, min(.004, h * .1)
        return m.turned("satin", colour, [(0, 0), (r - soft, 0), (r, soft), (r, h - soft), (r - soft, h), (0, h)], sides=32)
    return m.box("satin", colour, (w, d, h), soft=min(.005, .1 * min(w, d, h)))


def flat_sheet(s, material="satin", colour=None):
    m = Maker(s["n"], s.get("g"))
    return m.sheet(material, colour or toned(s["c"], .97, .10), [(x * U, -y * U, z * U) for x, y, z in s["p"]])


# ------------------------------------------------------------------ marks on the road
def road_marks():
    """The start line, and the tape and arrows (tape.py). They lie flat, and are lit as what is under them is."""
    start = data["track"]["start"]
    way, square = round(math.cos(start["heading"])), 17
    line = start["x"] + way * .25 / U
    roofs = [s for s in data["shapes"] if s.get("roof") and s["k"] == "box"]

    # Chequered tape: three rows of squares and a white edge along each side, torn off the roll at both ends.
    m, pick = Maker("Start", ""), random.Random(3)
    left, right, z = start["y"] - 7 * square, start["y"] + 7 * square, start.get("z", 0) + .7
    torn = {end: [pick.uniform(-2.2, 2.2) for _ in range(23)] for end in (left, right)}
    def rag(end, x):
        t = max(0, min(21.999, (abs(x - line) + 5) / (3 * square + 10) * 22))
        return torn[end][int(t)] * (1 - t % 1) + torn[end][int(t) + 1] * (t % 1)
    def piece(colour, xa, ya, xb, yb):
        xa, xb = sorted((xa, xb))
        steps = [xa + (xb - xa) * i / 7 for i in range(8)]
        low = [(x, ya + rag(ya, x)) for x in steps] if ya == left else [(xa, ya), (xb, ya)]
        far = [(x, yb + rag(yb, x)) for x in reversed(steps)] if yb == right else [(xb, yb), (xa, yb)]
        spots = low + far
        m.sheet("card", colour, [(x * U, -y * U, z * U) for x, y in spots])["lies"] = True
    for row in range(3):
        for k in range(-7, 7):
            ink = [c * pick.uniform(.97, 1.03) for c in toned("#2b2c33" if (row + k) % 2 else "#f7f4ec")]
            piece(ink, line + way * row * square, start["y"] + k * square, line + way * (row + 1) * square, start["y"] + (k + 1) * square)
    for xa in (line - way * 5, line + way * 3 * square):
        piece("#f7f4ec", xa, left, xa + way * 5, right)
    tape.RUG = furniture.RUG
    tape.lay(data, lambda x, y, z: next((r["g"] for r in roofs if r.get("g") and abs(r["x"] - x) < r["halfX"] and abs(r["y"] - y) < r["halfY"] and abs(r["z1"] - z) < 30), ""))


def shrink_pictures():
    """Half size is plenty for these: cars see them from well above, and it keeps the download within Home Office's."""
    for image in bpy.data.images:
        size = {"rug": 512, "rug-nrm": 256, "knit-nrm": 256}.get(name := os.path.splitext(os.path.basename(image.filepath))[0])
        if name in ("planks-orm", "painted-orm"):                       # how they shine
            size = image.size[0] // 2
        if size and image.size[0] > size:
            image.scale(size, size)


def export_things(made):
    """One mesh for each, hung from an empty with its name; colours in the corners, as the room's are."""
    tops = []
    for name, m in made.items():
        for o in m.made:
            room_kit.kit.box_project(o)
            if o.data.uv_layers.get("UVMap") is None:
                o.data.uv_layers.new(name="UVMap")
        bpy.ops.object.select_all(action="DESELECT")
        for o in m.made:
            o.select_set(True)
        bpy.context.view_layer.objects.active = m.made[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.name = o.data.name = name
        for key in list(o.keys()):
            del o[key]
        tops.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in tops:
        o.select_set(True)
    path = os.path.join(OUT, "bedroom-things.glb")
    shrink_pictures()
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=80, export_lights=False, export_cameras=False)
    # Packed as the room is, but whole: these turn, so any side may show.
    drop, room_kit.kit.drop_unseen = room_kit.kit.drop_unseen, lambda *_: None
    room_kit.tighten(path)
    room_kit.kit.drop_unseen = drop
    weld(path)
    print(f"Things: {os.path.getsize(path) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in tops)} faces")
    for o in tops:
        bpy.data.objects.remove(o)


def weld(path):
    """Corners that are the same in every way are kept once. Many were apart only for where a picture lies, in finishes that have none."""
    with open(path, "rb") as f:
        raw = f.read()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + length]), raw[28 + length:]
    views = [bytes(blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in doc["bufferViews"]]
    wide, before, after = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5126: 4}, 0, 0
    users = [a for m in doc["meshes"] for p in m["primitives"] for a in (p["indices"], *p["attributes"].values())]
    assert len(users) == len(set(users)) and len({doc["accessors"][a]["bufferView"] for a in users}) == len(users), "each has lists of its own"
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        mine = [doc["accessors"][a] for a in prim["attributes"].values()]
        n = mine[0]["count"]
        rows = []
        for a in mine:
            view = doc["bufferViews"][a["bufferView"]]
            step = view.get("byteStride") or wide[a["componentType"]] * int(a["type"][-1])
            rows.append(np.frombuffer(views[a["bufferView"]], "u1")[:n * step].reshape(n, step))
        table = np.concatenate(rows, 1)
        _, first, where = np.unique(np.ascontiguousarray(table).view(np.dtype((np.void, table.shape[1]))).ravel(), return_index=True, return_inverse=True)
        order = np.argsort(first)                                       # still in the order they are first used
        rank = np.empty(len(order), np.int64)
        rank[order] = np.arange(len(order))
        keep = first[order]
        for a, r in zip(mine, rows):
            views[a["bufferView"]] = r[keep].tobytes()
            a["count"] = len(keep)
        index = doc["accessors"][prim["indices"]]
        was = np.frombuffer(views[index["bufferView"]], {5121: "u1", 5123: "<u2", 5125: "<u4"}[index["componentType"]])[:index["count"]]
        small = len(keep) < 65535
        views[index["bufferView"]] = rank[where.ravel()[was]].astype("<u2" if small else "<u4").tobytes()
        index["componentType"] = 5123 if small else 5125
        index.pop("min", None)
        index.pop("max", None)
        before, after = before + n, after + len(keep)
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
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
    print(f"Welded {os.path.basename(path)}: {before} corners to {after}, {os.path.getsize(path) / 1e6:.2f} MB")


CARD_AT = (-.4, .2)                                      # what the menu's picture looks at, in Blender's metres


# ------------------------------------------------------------------ all of it
def build():
    waiting, corners, tally = set(), lambda: sum(len(me.vertices) for me in bpy.data.meshes), {}
    def counted(name, make, *more):
        before = corners()
        make(*more)
        tally[name] = tally.get(name, 0) + corners() - before
    for s in data["shapes"]:
        m = Maker(s["n"], s.get("g"), s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        size = (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U) if "halfX" in s else (0, 0, 0)
        make = MODELS.get(s["n"])
        if not make:
            waiting.add(s["n"])
        counted(s["n"], make or plain, m, s, *size)
    for make in (*furniture.MORE, *bedding.MORE, *clutter.MORE, road_marks):
        counted(make.__name__, make)
    if "--tally" in ARGS:                                               # where the download goes, before any light is baked
        for name, n in sorted(tally.items(), key=lambda t: -t[1]):
            print(f"TALLY {n:7d} {name}")
        print("TALLY", corners(), "in all")
        sys.exit()
    print("Still plain:", ", ".join(sorted(waiting)))


def find_unseen(room):
    """The camera is always above, so what faces the floor is never seen: that is marked, to be left out once the light is baked. Nor is what stands behind or inside something else, from anywhere the camera can be: the middle of a pebble pushed into another, the
    wall behind a chest. What stands in the way must be always there, or fade with it. A big face is kept: some of it may show."""
    from mathutils.bvhtree import BVHTree
    ways = []
    for middle in room_kit.kit.seen_from():
        middle = Vector(middle)
        side = middle.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(middle)
        ways += [middle] + [(middle + (side * math.cos(a) + up * math.sin(a)) * math.tan(math.radians(lean))).normalized() for lean in (13, 28) for a in (k * math.pi / 4 for k in range(8))]
    def tree(objects):
        verts, faces = [], []
        for o in objects:
            first = len(verts)
            verts += [o.matrix_world @ v.co for v in o.data.vertices]
            faces += [[first + i for i in p.vertices] for p in o.data.polygons if "glint" not in o.data.materials[p.material_index].name and "spilt" not in o.data.materials[p.material_index].name]
        return BVHTree.FromPolygons(verts, faces)
    always = [o for o in room if o.name == "room."]
    stays, gone, all_of, backs, pick = tree(always), 0, 0, 0, random.Random(3)
    for o in room:
        trees = [stays] + ([] if o in always else [tree([o])])
        bm = bmesh.new()
        bm.from_mesh(o.data)
        mark, hidden = bm.faces.layers.int.new("unseen"), []
        for f in bm.faces:
            if f.normal.z < -.6 or max(w.dot(f.normal) for w in ways[::17]) < room_kit.kit.UNSEEN:
                f[mark] = 1
                continue
            if f.calc_area() > .0025:                                   # a big one goes only if none of it shows: the back of a wall
                spots = [sum((v.co * w for v, w in zip(f.verts, share)), Vector()) / sum(share) for share in ([pick.random() ** 3 for _ in f.verts] for _ in range(60))]
                if abs(f.normal.z) < .3 and f.calc_area() > .3 and not any(all(t.ray_cast(q + f.normal * .0004, w, 9)[0] is None for t in trees) for q in spots for w in ways if w.dot(f.normal) > 0):
                    f[mark] = 1
                    backs += 1
                continue
            n, c = f.normal, f.calc_center_median()
            spots = [c, *(v.co.lerp(c, t) for v in f.verts for t in (.01, .10, .45)), *(e.verts[0].co.lerp(e.verts[1].co, .5).lerp(c, t) for e in f.edges for t in (.01, .3))]
            facing = [w for w in ways if w.dot(n) > 0]
            if not any(all(t.ray_cast(q, w, 4)[0] is None for t in trees) for q in (p + n * .0004 for p in spots) for w in facing):
                hidden.append(f)
        all_of += len(bm.faces)
        gone += len(hidden)
        for f in hidden:
            f[mark] = 1
        bm.to_mesh(o.data)
        bm.free()
    print(f"Hidden behind something from everywhere, left out: {gone} of {all_of}, and {backs} big ones")


def leave_out(room):
    for o in room:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        mark = bm.faces.layers.int["unseen"]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[mark]], context="FACES")
        bm.to_mesh(o.data)
        bm.free()



def card(at, across, up, turn, height, tilt, path, samples=96):
    """The picture of this room in the track menu (src/menus.css), as seen from close above the foot of the bed.
    `at` is what shows `across` and `up` from the middle, in metres. The menu shows the upper third, with its words on the left."""
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (.62, .66, .80, 1), .32
    lamp = bpy.data.lights.new("Sun", "SUN")
    lamp.energy, lamp.color, lamp.angle = 5.2, SUN_COLOUR, math.radians(2)
    sun = bpy.data.objects.new("Sun", lamp)
    way = Matrix.Rotation(turn, 4, "Z")
    sun.rotation_mode = "QUATERNION"
    sun.rotation_quaternion = Vector((-.76, -.09, -.72)).to_track_quat("-Z", "Y")
    lens = bpy.data.cameras.new("Card")
    lens.lens, lens.sensor_fit, lens.sensor_height, lens.clip_start = 50, "VERTICAL", 36, .01
    eye = bpy.data.objects.new("Card", lens)
    aim = Vector((*at, .02)) - way @ Vector((across, up, 0))
    eye.location = aim + way @ Vector((0, -math.sin(tilt), math.cos(tilt))) * height
    eye.rotation_euler = (way @ Matrix.Rotation(tilt, 4, "X")).to_euler()
    for o in (sun, eye):
        scene.collection.objects.link(o)
    scene.camera = eye
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath = "CYCLES", 470, 836, 100, path
    r.image_settings.file_format, r.image_settings.quality = "WEBP", 88
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.view_settings.view_transform, scene.view_settings.look = "AgX", "AgX - Medium High Contrast"
    bpy.ops.render.render(write_still=True)


def peek(x, y, span, path, samples=24):
    """A look at the models from where the game's camera is, without baking anything: -- --peek 3.4,1.5,2.4 [file]. `span` is how many
    metres the picture is across."""
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (.62, .66, .80, 1), .55
    lamp = bpy.data.lights.new("Sun", "SUN")
    lamp.energy, lamp.color, lamp.angle = 3.4, SUN_COLOUR, math.radians(2.4)
    sun = bpy.data.objects.new("Sun", lamp)
    sx, up, sy = data["track"]["toSun"]
    sun.rotation_mode = "QUATERNION"
    sun.rotation_quaternion = Vector((sx, -sy, up)).to_track_quat("Z", "Y")
    lens = bpy.data.cameras.new("Peek")
    lens.type, lens.ortho_scale, lens.clip_start, lens.clip_end = "ORTHO", span, .05, 60
    eye = bpy.data.objects.new("Peek", lens)
    aim, pitch = Vector((x - MID[0], MID[1] - y, .1)), math.radians(70)
    back = Vector((math.cos(pitch) * math.sqrt(.5), -math.cos(pitch) * math.sqrt(.5), math.sin(pitch)))
    eye.location = aim + back * 12
    eye.rotation_mode = "QUATERNION"
    eye.rotation_quaternion = back.to_track_quat("Z", "Y")
    for o in (sun, eye):
        scene.collection.objects.link(o)
    scene.camera = eye
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath = "CYCLES", 1000, 760, 100, path
    r.image_settings.file_format = "PNG"
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.view_settings.view_transform = "Standard"
    bpy.ops.render.render(write_still=True)


if "--peek" in ARGS:                                                    # only a look at the models; nothing else is written
    bpy.ops.wm.read_factory_settings(use_empty=True)
    at = [float(v) for v in ARGS[ARGS.index("--peek") + 1].split(",")]
    build()
    for name, m in moving.everything().items():                        # what moves, set down beside the wardrobe to be looked at
        pass
    peek(*at, ARGS[ARGS.index("--peek") + 2] if len(ARGS) > ARGS.index("--peek") + 2 else os.path.join(WORK, "peek.png"))
    print("Peek:", os.path.join(WORK, "peek.png"))
    sys.exit()

if "--card" in ARGS:                                                    # only the menu's picture; nothing else is written
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    card(CARD_AT, .1, .25, 2.2, 1.5, .34, os.path.join(OUT, "..", "brand", "room-bedroom.webp"))
    sys.exit()

bpy.ops.wm.read_factory_settings(use_empty=True)
export_things(moving.everything())
build()
if "--save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "bedroom.blend"), compress=True)
kit = room_kit.kit
room, lying = room_kit.join()
for o in lying:
    o.hide_render = True
find_unseen(room)
cleaning.pack(room, room_kit)
room_kit.LAMPS[:] = furniture.lamps()
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = kit.load_light(os.path.join(OUT, "bedroom-lightmap.webp"))[::-1]
    room_kit.SIZE = light.shape[0]
else:
    for size in {room_kit.SIZE, room_kit.SHADE_SIZE}:
        cleaning.survey(room, size)
    x, up, y = data["track"]["toSun"]
    cleaning.through_window = furniture.through_window
    kit.denoise_image = cleaning.cleaner(room_kit.SIZE, room_kit.SHADE_SIZE, (x, -y, up), room_kit.at_the_wall(), room)
    light, shadows = room_kit.bake(room)
    room_kit.save_shade(shadows)
    light = np.sqrt(np.square(light) + .11 ** 2 * np.array([1.06, 1, .93]))  # the darkest places a little lighter, for a phone out of doors, and the rest as it is
    kit.save_light(os.path.join(WORK, "office-lightmap.webp"), light)
room_kit.lay_down(room, lying)
if "--quick" not in ARGS or not os.path.exists(os.path.join(OUT, "bedroom-env.webp")):
    room_kit.render_env()
room_kit.data["laptop"] = None                            # layout_mark counts the office's laptop in: there is none here
along = {"layout": room_kit.layout_mark(), "every": 4, "light": room_kit.light_along(room, light)}
json.dump(along, open(os.path.join(OUT, "bedroom-light.json"), "w"), separators=(",", ":"))
shrink_pictures()
leave_out(room)
room_kit.export(room)
weld(os.path.join(WORK, "office-room.glb"))
for name in os.listdir(WORK):
    shutil.move(os.path.join(WORK, name), os.path.join(OUT, name.replace("office-", "bedroom-")))
print("Total:", round(sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT)) / 1e6, 2), "MB")
