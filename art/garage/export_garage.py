"""Bake lighting and export the Garage Shed track for the game.

    blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py
    blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --quick

or open garage-shed.blend in Blender, switch to the Scripting tab, open this
file and press Run Script.

Writes into src/assets/garage/:
  garage-shed.glb         all Visual objects joined into one mesh, with its
                          materials, UVMap (tiling detail) and Lightmap UVs
  garage-lightmap.png     Cycles bake of diffuse light (direct + bounce + AO),
                          RGBM encoded so values above 1.0 survive in 8 bits
  garage-env.png          360° panorama rendered from the middle of the shed,
                          used for reflections and car lighting
  garage-track.json       route, rails, colliders, start and gates in game units
and art/garage/renders/reference.png, a Cycles still from the game camera.

--quick uses a smaller lightmap and fewer samples for fast layout checks.
"""
import json
import math
import os
import sys

import bpy  # must come before bmesh when run as the bpy module
import bmesh
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(REPO, "src", "assets", "garage")
UNITS_PER_METRE = 545      # same scale as Checkmate Chase (5.45 units per cm)
RGBM_RANGE = 8.0
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
LIGHTMAP_SIZE = 1024 if QUICK else 2048
BAKE_SAMPLES = 48 if QUICK else 256

# ------------------------------------------------------------------- UVs
def material_tile(mat):
    """Tile size in metres for box-projected UVs. Set a custom property 'tile' on
    a material in Blender to override."""
    if mat is None:
        return 1.0
    if "tile" in mat:
        return float(mat["tile"])
    defaults = {"Concrete floor": 1.2, "Shed wall": 1.6, "Pegboard": .5, "Workbench timber": .9,
                "Pine batten": .6, "Cardboard": .6, "Tyre rubber": .3}
    return defaults.get(mat.name, .5)


def box_project(obj):
    """World-space box projection into the 'UVMap' layer, so texel density stays the
    same however objects are scaled or moved. Objects with a 'custom_uv' property
    (the track ribbons) keep their authored UVs."""
    if obj.type != "MESH" or obj.get("custom_uv"):
        return
    mesh = obj.data
    if "UVMap" not in mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv = bm.loops.layers.uv["UVMap"]
    mw = obj.matrix_world
    normal_mat = mw.to_3x3().inverted().transposed()
    for face in bm.faces:
        n = (normal_mat @ face.normal).normalized()
        axis = max(range(3), key=lambda i: abs(n[i]))
        mat = obj.material_slots[face.material_index].material if obj.material_slots else None
        tile = material_tile(mat)
        for loop in face.loops:
            p = mw @ loop.vert.co
            u, v = [(p.y, p.z), (p.x, p.z), (p.x, p.y)][axis]
            loop[uv].uv = (u / tile, v / tile)
    bm.to_mesh(mesh)
    bm.free()

# ----------------------------------------------------------- track data
def game_xy(v):
    """Blender metres (X right, Y back) -> game units (x, y) as the PlayCanvas
    renderers use them: glTF X = game x, glTF Z = game y = -Blender Y."""
    return [round(v.x * UNITS_PER_METRE, 2), round(-v.y * UNITS_PER_METRE, 2)]


def track_json():
    route = bpy.data.objects["TrackCentre"]
    mw = route.matrix_world
    pts = [mw @ Vector(p.co[:3]) for p in route.data.splines[0].points]
    half = float(route.get("half_width", .2))
    start = bpy.data.objects["Start"]
    gates = sorted((o for o in bpy.data.collections["Markers"].objects if o.name.startswith("Gate")), key=lambda o: o.name)
    colliders = []
    for o in bpy.data.collections["Collision"].objects:
        if o.type != "MESH":
            continue
        corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
        centre = sum(corners, Vector()) / 8
        sx = (o.matrix_world.to_3x3() @ Vector((1, 0, 0))).length * o.dimensions.x / max(o.scale.x, 1e-9)
        sy = (o.matrix_world.to_3x3() @ Vector((0, 1, 0))).length * o.dimensions.y / max(o.scale.y, 1e-9)
        yaw = o.matrix_world.to_euler().z
        colliders.append({"name": o.name, "x": game_xy(centre)[0], "y": game_xy(centre)[1],
                          "halfX": round(sx / 2 * UNITS_PER_METRE, 2), "halfY": round(sy / 2 * UNITS_PER_METRE, 2),
                          "heading": round(-yaw, 5)})
    heading = float(start.get("heading", start.rotation_euler.z))
    return {
        "id": "garage", "name": "Garage Shed", "unitsPerMetre": UNITS_PER_METRE,
        "halfWidth": round(half * UNITS_PER_METRE, 2),
        "railWidth": round(.028 * UNITS_PER_METRE, 2),
        "points": [game_xy(p) for p in pts],
        "start": {"x": game_xy(start.location)[0], "y": game_xy(start.location)[1], "heading": round(-heading, 5)},
        "gates": [game_xy(g.location) for g in gates],
        "colliders": colliders,
        "lightmap": {"encoding": "rgbm", "range": RGBM_RANGE},
    }

# ------------------------------------------------------------------ bake
def joined_static():
    """Duplicate every Visual mesh, apply transforms and join into one object."""
    visual = bpy.data.collections["Visual"]
    work = bpy.data.collections.new("_ExportWork")
    bpy.context.scene.collection.children.link(work)
    copies = []
    for o in list(visual.all_objects):
        if o.type != "MESH" or o.hide_render:
            continue
        box_project(o)
        c = o.copy()
        c.data = o.data.copy()
        work.objects.link(c)
        c.data.transform(o.matrix_world)
        c.matrix_world = c.matrix_world.Identity(4)
        # Undersides resting on the floor are never seen; drop them to save lightmap space.
        bm = bmesh.new()
        bm.from_mesh(c.data)
        hidden = [f for f in bm.faces if f.normal.z < -.9 and f.calc_center_median().z < .0005]
        bmesh.ops.delete(bm, geom=hidden, context="FACES")
        bm.to_mesh(c.data)
        bm.free()
        copies.append(c)
        o.hide_render = True
        o["_was_visible"] = True
    for c in copies:
        if "UVMap" not in c.data.uv_layers:
            c.data.uv_layers.new(name="UVMap")
        while len(c.data.uv_layers) > 1 and c.data.uv_layers[-1].name != "UVMap":
            c.data.uv_layers.remove(c.data.uv_layers[-1])
    bpy.ops.object.select_all(action="DESELECT")
    for c in copies:
        c.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    static = bpy.context.view_layer.objects.active
    static.name = static.data.name = "GarageStatic"
    lm = static.data.uv_layers.new(name="Lightmap")
    static.data.uv_layers.active = lm
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.004, area_weight=0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    static.data.uv_layers.active = static.data.uv_layers["UVMap"]
    static.data.uv_layers["UVMap"].active_render = True
    return static, work


def bake_lightmap(static):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = BAKE_SAMPLES
    scene.cycles.use_denoising = True
    image = bpy.data.images.new("GarageLightmap", LIGHTMAP_SIZE, LIGHTMAP_SIZE, float_buffer=True, alpha=False)
    added = []
    for slot in static.material_slots:
        nt = slot.material.node_tree
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image
        uvn = nt.nodes.new("ShaderNodeUVMap")
        uvn.uv_map = "Lightmap"
        nt.links.new(uvn.outputs["UV"], node.inputs["Vector"])
        nt.nodes.active = node
        added.append((nt, node, uvn))
    bake = scene.render.bake
    bake.use_pass_direct = bake.use_pass_indirect = True
    bake.use_pass_color = False
    bake.margin = 6
    bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.select_all(action="DESELECT")
    static.select_set(True)
    bpy.context.view_layer.objects.active = static
    print(f"Baking {LIGHTMAP_SIZE}px lightmap at {BAKE_SAMPLES} samples…", flush=True)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, uv_layer="Lightmap")
    for nt, node, uvn in added:
        nt.nodes.remove(node)
        nt.nodes.remove(uvn)
    px = np.array(image.pixels[:], dtype=np.float32).reshape(LIGHTMAP_SIZE, LIGHTMAP_SIZE, 4)[::-1, :, :3]
    return px


def save_rgbm(path, rgb, value_range=RGBM_RANGE):
    # PlayCanvas decodes RGBM as linear = (range * a * rgb)^2, so store sqrt(linear) / range.
    rgb = np.clip(np.sqrt(np.maximum(rgb, 0)) / value_range, 0, 1)
    m = np.clip(np.max(rgb, axis=2, keepdims=True), 1e-6, 1)
    m = np.ceil(m * 255) / 255
    out = np.concatenate([rgb / m, m], axis=2)
    save_png(path, out)


def save_png(path, rgba):
    h, w, ch = rgba.shape
    if ch == 3:
        rgba = np.concatenate([rgba, np.ones((h, w, 1), np.float32)], axis=2)
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    img.colorspace_settings.name = "Non-Color"
    img.alpha_mode = "STRAIGHT"
    img.pixels.foreach_set(np.ascontiguousarray(rgba[::-1], dtype=np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)

# ---------------------------------------------------------------- renders
def render_env(path):
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("_EnvCam")
    cam_data.type = "PANO"
    cam_data.panorama_type = "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("_EnvCam", cam_data)
    cam.location = (.2, -.3, .35)
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 1024, 512
    scene.cycles.samples = 24 if QUICK else 64
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = path
    print("Rendering environment panorama…", flush=True)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def render_reference(path, track):
    """Cycles still from roughly where the game camera sits behind the start line."""
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("_RefCam")
    cam_data.lens_unit = "FOV"
    cam = bpy.data.objects.new("_RefCam", cam_data)
    s = track["start"]
    # Matches the game camera: 70° pitch, 1200 units away, 45° orbit, ~24° vertical FOV.
    cam_data.angle = math.radians(24 * 16 / 9)
    focus = Vector((s["x"] / UNITS_PER_METRE + .35, -s["y"] / UNITS_PER_METRE, 0))
    pitch, distance = math.radians(70), 1200 / UNITS_PER_METRE
    hidden = [o for o in bpy.data.collections["BakeOnly"].objects if o.get("hide_from_camera") and o.visible_camera]
    for o in hidden:
        o.visible_camera = False
    offset = Vector((math.cos(pitch) * math.cos(-math.pi / 4), math.cos(pitch) * math.sin(-math.pi / 4), math.sin(pitch))) * distance
    cam.location = focus + offset
    cam.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.cycles.samples = 32 if QUICK else 96
    scene.view_settings.view_transform = "AgX"
    scene.render.filepath = path
    print("Rendering reference still…", flush=True)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    for o in hidden:
        o.visible_camera = True


def render_overview(path):
    """Wide Cycles still of the whole shed, for reviewing layout and lighting."""
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("_OverviewCam")
    cam_data.lens = 18
    cam = bpy.data.objects.new("_OverviewCam", cam_data)
    focus = Vector((-.1, .1, 0))
    offset = Vector((2.6, -2.9, 3.4))
    cam.location = focus + offset
    cam.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam
    hidden = [o for o in bpy.data.collections["BakeOnly"].objects if o.get("hide_from_camera") and o.visible_camera]
    for o in hidden:
        o.visible_camera = False
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.cycles.samples = 32 if QUICK else 96
    scene.view_settings.view_transform = "AgX"
    scene.render.filepath = path
    print("Rendering overview still…", flush=True)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    for o in hidden:
        o.visible_camera = True


def export_glb(static, path):
    bpy.ops.object.select_all(action="DESELECT")
    static.select_set(True)
    bpy.context.view_layer.objects.active = static
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_apply=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_image_format="AUTO", export_lights=False,
                              export_cameras=False)


def main():
    if not bpy.data.filepath:   # running as the standalone bpy Python module
        bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "garage-shed.blend"))
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.join(HERE, "renders"), exist_ok=True)
    track = track_json()
    with open(os.path.join(OUT, "garage-track.json"), "w") as f:
        json.dump(track, f, separators=(",", ":"))
    print(f"Track: {len(track['points'])} points, {len(track['colliders'])} colliders")

    static, work = joined_static()
    try:
        render_env(os.path.join(OUT, "garage-env.png"))
        render_reference(os.path.join(HERE, "renders", "reference.png"), track)
        render_overview(os.path.join(HERE, "renders", "overview.png"))
        light = bake_lightmap(static)
        print(f"Lightmap range: p50={np.percentile(light, 50):.3f} p99={np.percentile(light, 99):.3f} max={light.max():.3f}")
        save_rgbm(os.path.join(OUT, "garage-lightmap.png"), light)
        export_glb(static, os.path.join(OUT, "garage-shed.glb"))
    finally:
        # Leave the .blend exactly as it was if this was run from the Blender UI.
        for o in list(bpy.data.collections["Visual"].all_objects):
            if o.get("_was_visible"):
                o.hide_render = False
                del o["_was_visible"]
        for o in list(work.objects):
            bpy.data.objects.remove(o)
        bpy.data.collections.remove(work)
    print("Exported to", OUT)


if __name__ == "__main__":
    main()
