"""How the Supermarket's artwork is put together, lit and packed: the Bedroom's way (art/bedroom/build_bedroom_art.py), which is Home
Office's kit with the Nursery's light cleaning. build_supermarket_art.py runs it."""
import json
import math
import os
import random
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from pieces import MID, OUT, SUN_COLOUR, WORK, data, room_kit, shrink_pictures       # noqa: E402
from making import U, Maker, toned                                                   # noqa: E402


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
    path = os.path.join(OUT, "supermarket-things.glb")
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
            faces += [[first + i for i in p.vertices] for p in o.data.polygons if not any(clear in o.data.materials[p.material_index].name for clear in ("glint", "spilt", "pane", "frost", "glass"))]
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
