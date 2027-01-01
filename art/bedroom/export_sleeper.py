"""Takes sleeper.blend into the game, as it stands there: its shapes, sliders, weights, colours and the two pictures inside it. It changes nothing in the .blend.

    /Applications/Blender.app/Contents/MacOS/Blender -b art/bedroom/sleeper.blend -P art/bedroom/export_sleeper.py                   writes src/assets/bedroom/bedroom-sleeper.*
    ... -- --look out.png                                                                                                            only a picture, from its camera

Where things are is the game's: move the joints, or the head's or shoulders' place, and sleeper.ts and the duvet must follow (see README.md)."""
import json, os, struct, sys
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "src", "assets", "bedroom")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
LEVEL = .104                                                           # how far over the model's own floor the middle of the head lies
NAMES = ["chest", "head", "upperArm", "foreArm", "hand", "shoulder"]   # as sleeper-model.ts has them
lying = lambda p: np.stack([-p[:, 2], p[:, 1], p[:, 0] + LEVEL], 1)     # on their back: the top of the head towards -x, the face up
MOST = {"skin": 40000, "hair": 40000, "shirt": 20000}                  # triangles: more than this is likely a modifier left on by mistake


def read(things, name, kind, size, count):
    out = np.empty(count * size, kind)
    things.foreach_get(name, out)
    return out.reshape(-1, size) if size > 1 else out


def part(obj, depsgraph):
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph), preserve_all_data_layers=True, depsgraph=depsgraph)
    mesh.transform(obj.matrix_world)
    mesh.calc_loop_triangles()
    n, t = len(mesh.vertices), len(mesh.loop_triangles) * 3
    p, normal = read(mesh.vertices, "co", float, 3, n), read(mesh.vertex_normals, "vector", float, 3, n)
    vert, loop = read(mesh.loop_triangles, "vertices", int, 3, t // 3).ravel(), read(mesh.loop_triangles, "loops", int, 3, t // 3).ravel()
    uv = read(mesh.uv_layers.active.data, "uv", float, 2, len(mesh.loops))[loop]
    if uv.min() < -.001 or uv.max() > 1.001:
        sys.exit(f"{obj.name}: part of it lies outside its picture")
    colour = np.ones((n, 3))
    if "Tint" in mesh.attributes:
        c = np.clip(read(mesh.attributes["Tint"].data, "color", float, 4, n)[:, :3], 0, 1)
        colour = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
    if "Soft" in mesh.attributes:                                        # locks are lit as the round things they stand for
        soft = read(mesh.attributes["Soft"].data, "vector", float, 3, n)
        long = np.linalg.norm(soft, axis=1)
        normal = np.where(long[:, None] > .5, soft / np.maximum(long, 1e-6)[:, None], normal)
    w, group = np.zeros((n, len(NAMES))), {g.index: NAMES.index(g.name) for g in obj.vertex_groups if g.name in NAMES}
    for v in mesh.vertices:
        for g in v.groups:
            if g.group in group:
                w[v.index, group[g.group]] = g.weight
    if (w.sum(1) < .01).any():
        sys.exit(f"{obj.name}: {(w.sum(1) < .01).sum()} corners hang on no joint. Give them a share of one (Weight Paint)")
    # A corner is kept once for each place it has on the picture.
    keys = np.concatenate([vert[:, None], np.round(np.clip(uv, 0, 1) * 65535).astype(int)], 1)
    keys, order = np.unique(keys, axis=0, return_inverse=True)
    i = keys[:, 0]
    return lying(p[i]), np.stack([-normal[i, 2], normal[i, 1], normal[i, 0]], 1), colour[i], w[i], order.ravel(), keys[:, 1:] / 65535


def picture(name, path, quality):
    image = bpy.data.images[name]
    dots = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(dots)
    copy = bpy.data.images.new("Out", *image.size, alpha=name == "Sleeper hair")
    copy.alpha_mode = "CHANNEL_PACKED"
    copy.pixels.foreach_set(dots)
    copy.file_format, copy.filepath_raw = "WEBP", path
    copy.save(quality=quality)


def export():
    for o in bpy.data.objects:                                           # as he stands at rest, however he was left posed
        for m in o.modifiers:
            if m.type == "ARMATURE":
                m.show_viewport = False
    rig = bpy.data.objects["Joints"]
    bpy.context.view_layer.update()
    depsgraph, looks = bpy.context.evaluated_depsgraph_get(), {}
    for obj in sorted((o for o in bpy.data.objects if o.type == "MESH" and o.get("look")), key=lambda o: o.name):
        if not obj.hide_render:
            looks.setdefault(obj["look"], []).append(part(obj, depsgraph))
    if sorted(looks) != ["hair", "shirt", "skin"]:
        sys.exit("There should be skin, hair and a shirt: each object says which it is in its custom property 'look'")
    heads, blob = [], b""
    for look in ("skin", "hair", "shirt"):
        base, lots = 0, [[] for _ in range(6)]
        for p, n, c, w, t, uv in looks[look]:
            for box, v in zip(lots, (p, n, c, w, t + base, uv)):
                box.append(v)
            base += len(p)
        P, N, C, W, T, UV = (np.concatenate(v) for v in lots)
        if len(P) > 65535 or len(T) // 3 > MOST[look]:
            sys.exit(f"{look}: {len(T) // 3} triangles and {len(P)} corners are too many for a phone (at most {MOST[look]} and 65535)")
        order = np.argsort(-W, 1, kind="stable")[:, :4]
        four = np.take_along_axis(W, order, 1)
        four = np.where(four < .01, 0, four)
        four = np.round(four / four.sum(1, keepdims=True) * 255)
        four[:, 0] += 255 - four.sum(1)
        order = np.where(four > 0, order, 0)
        lo, size = P.min(0), (P.max(0) - P.min(0)).max()
        heads.append({"look": look, "corners": len(P), "indices": len(T), "low": [round(float(v), 6) for v in lo], "size": round(float(size), 6)})
        for c in (np.round(np.clip((P - lo) / size, 0, 1) * 65535).astype("<u2"), np.round(np.clip(N, -1, 1) * 127).astype("i1"), np.round(C * 255).astype("u1"), order.astype("u1"), four.astype("u1"), np.round(UV * 65535).astype("<u2"), T.astype("<u2")):
            c = c.tobytes()
            blob += c + b"\0" * (-len(c) % 4)
        print("SLEEPER", look, len(P), "corners", len(T) // 3, "triangles")
    at = lying(np.array([rig.matrix_world @ rig.data.bones[name].head_local for name in NAMES]))
    text = json.dumps({"joints": [[name, [round(float(v), 5) for v in q]] for name, q in zip(NAMES, at)], "looks": heads}, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path = os.path.join(OUT, "bedroom-sleeper.bin")
    with open(path, "wb") as f:
        f.write(struct.pack("<I", len(text)) + text + blob)
    picture("Sleeper skin", path.replace(".bin", ".webp"), 86)
    picture("Sleeper hair", path.replace("sleeper.bin", "hair.webp"), 80)
    print("SLEEPER", *(f"{name} {os.path.getsize(os.path.join(OUT, name))}" for name in ("bedroom-sleeper.bin", "bedroom-sleeper.webp", "bedroom-hair.webp")))


if "--look" in ARGS:
    bpy.context.scene.render.filepath = os.path.abspath(ARGS[ARGS.index("--look") + 1])
    bpy.ops.render.render(write_still=True)
else:
    export()
