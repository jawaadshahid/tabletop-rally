"""Bake lighting and export the Garage Shed track for the game.

    blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py
    blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --quick

or open garage-shed.blend in Blender, switch to the Scripting tab, open this
file and press Run Script.

Writes into src/assets/garage/:
  garage-shed.glb         all Visual objects joined into one mesh, with its
                          materials, UVMap (tiling detail) and Lightmap UVs
  garage-lightmap.png     Cycles bake of diffuse light (direct + bounce + AO),
                          denoised, RGBM encoded so values above 1.0 survive in 8 bits
  garage-floor-detail.png close-up grit the game repeats over the concrete floor
  garage-env.png          360° panorama rendered from the middle of the shed,
                          used for reflections and car lighting
  garage-loose.glb        the movable props (screws, nails, screwdriver, sponges),
                          one node each, lit in real time by the game
  garage-track.json       3D route, drivable surfaces, colliders, loose props,
                          start, gates and shade/overhead zones in game units
and art/garage/renders/reference.png and overview.png, Cycles stills.

--quick uses a smaller lightmap and fewer samples for fast layout checks.
--data writes only garage-track.json and garage-loose.glb (seconds, no bake),
for gameplay changes that leave the look alone.
"""
import json
import math
import os
import shutil
import struct
import sys
import zlib

import bpy  # must come before bmesh when run as the bpy module
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(REPO, "src", "assets", "garage")
UNITS_PER_METRE = 545      # same scale as Checkmate Chase (5.45 units per cm)
RGBM_RANGE = 8.0
OVERHEAD_SUFFIX = " (overhead)"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
DATA_ONLY = "--data" in ARGS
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
    defaults = {"Concrete floor": 4.2, "Shed wall": 1.6, "Pegboard": .5, "Workbench timber": .9,
                "Pine batten": .6, "Cardboard": .6, "Tyre rubber": .3}
    return defaults.get(mat.name, .5)


def scatter(centre, salt):
    """A steady pseudo-random number in 0..1 from where a part is, so no two boards look the same."""
    return zlib.crc32(("%.2f %.2f %.2f %s" % (*centre, salt)).encode()) % 9973 / 9973


def parts_of(bm):
    """The separate pieces of a mesh, each a list of faces."""
    seen, out = set(), []
    for start in bm.faces:
        if start.index in seen:
            continue
        seen.add(start.index)
        stack, part = [start], []
        while stack:
            f = stack.pop()
            part.append(f)
            for v in f.verts:
                for g in v.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        out.append(part)
    return out


def box_project(obj):
    """World-space box projection into the 'UVMap' layer, so texel density stays the
    same however objects are scaled or moved. Objects with a 'custom_uv' property
    (the track ribbons) keep their authored UVs. A material's 'uv' property (set in
    surfaces.py) changes how it lies:
        grain   U runs along each part's longest side, and every part gets its own bit of the picture
        vary    plain box projection, but every part gets its own bit of the picture
        wheel   wrapped round a tyre: U round it, tread and sidewall from the two halves of the picture"""
    if obj.type != "MESH" or obj.get("custom_uv"):
        return
    mesh = obj.data
    if "UVMap" not in mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.index_update()
    uv = bm.loops.layers.uv["UVMap"]
    mw = obj.matrix_world
    normal_mat = mw.to_3x3().inverted().transposed()
    for part in parts_of(bm):
        points = [mw @ v.co for v in {v for f in part for v in f.verts}]
        centre = sum(points, Vector()) / len(points)
        cloud = np.array([p - centre for p in points])
        spread, axes = np.linalg.eigh(cloud.T @ cloud)     # thinnest direction first, longest last
        thin, long = Vector(axes[:, 0]), Vector(axes[:, 2])
        if spread[1] > .6 * spread[2]:                     # as wide as it is long: follow its longest edge instead
            edges = [mw @ e.verts[1].co - mw @ e.verts[0].co for e in {e for f in part for e in f.edges}]
            long = max(edges, key=lambda e: round(e.length, 4)).normalized()
        for face in part:
            mat = obj.material_slots[face.material_index].material if obj.material_slots else None
            tile, mode = material_tile(mat), mat.get("uv", "") if mat else ""
            n = (normal_mat @ face.normal).normalized()
            if mode == "wheel":
                wheel_uv(face, uv, mw, n, centre, thin, cloud)
                continue
            du = dv = 0.0
            if mode:
                du, dv = scatter(centre, "u"), scatter(centre, "v")
            if mode == "grain":
                ends = abs(n.dot(long)) > .75               # the sawn end of a board
                along = (thin if ends else long)
                along = (along - n * along.dot(n)).normalized()
                across = n.cross(along)
                boards = int(mat.get("boards", 1))
                reach = max(abs(float(np.dot(c, across))) for c in cloud) * 2
                if boards > 1 and reach < 1.15 * tile / boards:
                    dv = (int(dv * boards) + .5) / boards    # a single board shows a single board
                for loop in face.loops:
                    p = mw @ loop.vert.co - centre
                    loop[uv].uv = (p.dot(along) / tile + du, p.dot(across) / tile + dv)
                continue
            axis = max(range(3), key=lambda i: abs(n[i]))
            for loop in face.loops:
                p = mw @ loop.vert.co
                u, v = [(p.y, p.z), (p.x, p.z), (p.x, p.y)][axis]
                loop[uv].uv = (u / tile + du, v / tile + dv)
    bm.to_mesh(mesh)
    bm.free()


def wheel_uv(face, uv, mw, n, centre, axle, cloud):
    """One face of a tyre whose axle is `axle`: tread from the lower half of the picture, sidewall from the upper."""
    side_x = axle.orthogonal().normalized()
    side_y = axle.cross(side_x)
    along = cloud @ np.array(axle)
    radii = np.linalg.norm(cloud - along[:, None] * np.array(axle), axis=1)
    width, outer, inner = along.max() - along.min(), radii.max(), radii.min()
    repeats = max(1, round(2 * math.pi * outer / (2 * width)))
    mid = mw @ face.calc_center_median() - centre
    mid_angle = math.atan2(mid.dot(side_y), mid.dot(side_x))
    out = mid - axle * mid.dot(axle)
    tread = n.dot(out.normalized()) > .5
    for loop in face.loops:
        p = mw @ loop.vert.co - centre
        a = math.atan2(p.dot(side_y), p.dot(side_x))
        a += 2 * math.pi * round((mid_angle - a) / (2 * math.pi))      # keep a face from straddling the seam
        if tread:
            v = .01 + .48 * (p.dot(axle) - along.min()) / width
        else:
            r = (p - axle * p.dot(axle)).length
            v = .51 + .48 * (r - inner) / max(outer - inner, 1e-6)
        loop[uv].uv = (a / (2 * math.pi) * repeats, v)


# ----------------------------------------------------------- track data
def game_xy(v):
    """Blender metres (X right, Y back) -> game units (x, y) as the PlayCanvas
    renderers use them: glTF X = game x, glTF Z = game y = -Blender Y."""
    return [round(v.x * UNITS_PER_METRE, 2), round(-v.y * UNITS_PER_METRE, 2)]


def game_z(z):
    return round(z * UNITS_PER_METRE, 2)


def box_extent(o):
    """Centre, half sizes and heading of a box rotated about Z only, in game units."""
    corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
    centre = sum(corners, Vector()) / 8
    yaw = o.matrix_world.to_euler().z
    x, y = game_xy(centre)
    return {"x": x, "y": y, "halfX": round(o.dimensions.x / 2 * UNITS_PER_METRE, 2),
            "halfY": round(o.dimensions.y / 2 * UNITS_PER_METRE, 2), "heading": round(-yaw, 5),
            "z0": game_z(min(c.z for c in corners)), "z1": game_z(max(c.z for c in corners))}


def wall_segments(o):
    """A rail curve becomes a chain of thin boxes, one per segment."""
    mw = o.matrix_world
    pts = [mw @ Vector(p.co[:3]) for p in o.data.splines[0].points]
    width, height = float(o["wall_width"]), float(o["wall_height"])
    out = []
    for a, b in zip(pts, pts[1:]):
        mid, d = (a + b) / 2, b - a
        x, y = game_xy(mid)
        out.append({"x": x, "y": y, "halfX": round((d.length / 2 + .003) * UNITS_PER_METRE, 2),
                    "halfY": round(width / 2 * UNITS_PER_METRE, 2), "heading": round(-math.atan2(d.y, d.x), 5),
                    "z0": 0, "z1": game_z(height)})
    return out


def surface_groups():
    """Every face in the Surfaces collection as triangles, grouped by behaviour."""
    groups = {}
    for o in bpy.data.collections["Surfaces"].objects:
        if o.type != "MESH":
            continue
        key = (str(o.get("kind", "floor")), round(float(o.get("grip", 1.0)), 3), bool(o.get("no_recover", False)))
        tris = groups.setdefault(key, [])
        mw = o.matrix_world
        for poly in o.data.polygons:
            v = [mw @ o.data.vertices[i].co for i in poly.vertices]
            for i in range(1, len(v) - 1):
                for p in (v[0], v[i], v[i + 1]):
                    tris.extend([*game_xy(p), game_z(p.z)])
    return [{"kind": k, "grip": g, "noRecover": n, "tris": t} for (k, g, n), t in groups.items()]


def loose_props():
    out = []
    for o in bpy.data.collections["Loose"].objects:
        if o.type != "MESH":
            continue
        xs = [v.co.x for v in o.data.vertices]
        ys = [v.co.y for v in o.data.vertices]
        zs = [v.co.z for v in o.data.vertices]
        x, y = game_xy(o.location)
        out.append({"name": o.name, "x": x, "y": y, "z": game_z(o.location.z), "heading": round(-o.rotation_euler.z, 5),
                    # The mesh is authored around its base centre; keep a symmetric box around that.
                    "halfX": round(max(abs(min(xs)), abs(max(xs))) * UNITS_PER_METRE, 2),
                    "halfY": round(max(abs(min(ys)), abs(max(ys))) * UNITS_PER_METRE, 2),
                    "top": game_z(max(zs))})
    return out


def spinner_data():
    """The mower blade the game spins, and the handle zone that sets it off (None without either)."""
    spin = bpy.data.collections["Spinner"].objects if "Spinner" in bpy.data.collections else []
    meshes = [o for o in spin if o.type == "MESH"]
    trigger = zones("Trigger")
    if not meshes or not trigger:
        return None
    o = meshes[0]
    xs, ys = [v.co.x for v in o.data.vertices], [v.co.y for v in o.data.vertices]
    x, y = game_xy(o.location)
    return {"name": o.name, "x": x, "y": y, "z": game_z(o.location.z),
            "halfLength": round(max(abs(min(xs)), abs(max(xs))) * UNITS_PER_METRE, 2),
            "halfWidth": round(max(abs(min(ys)), abs(max(ys))) * UNITS_PER_METRE, 2),
            "trigger": trigger[0]}


def zones(prefix, **defaults):
    out = []
    for o in bpy.data.collections["Markers"].objects:
        if o.type == "MESH" and o.name.startswith(prefix + "."):
            z = box_extent(o)
            z["name"] = o.name
            for k, v in defaults.items():
                z[k] = float(o.get(k, v))
            out.append(z)
    return out


def track_json():
    route = bpy.data.objects["TrackCentre"]
    mw = route.matrix_world
    pts = [mw @ Vector(p.co[:3]) for p in route.data.splines[0].points]
    half = float(route.get("half_width", .2))
    start = bpy.data.objects["Start"]
    gates = sorted((o for o in bpy.data.collections["Markers"].objects if o.name.startswith("Gate")),
                   key=lambda o: int(o.name.split(".")[1]))
    colliders = []
    for o in bpy.data.collections["Collision"].objects:
        if o.type == "MESH":
            c = box_extent(o)
            c["name"] = o.name
            colliders.append(c)
        elif o.type == "CURVE" and "wall_width" in o:
            colliders.extend(dict(s, name=o.name) for s in wall_segments(o))
    heading = float(start.get("heading", start.rotation_euler.z))
    sun = bpy.data.objects["Sun"]
    travel = (sun.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
    return {
        "id": "garage", "name": "Garage Shed", "unitsPerMetre": UNITS_PER_METRE,
        "halfWidth": round(half * UNITS_PER_METRE, 2),
        "railWidth": round(.028 * UNITS_PER_METRE, 2),
        "points": [[*game_xy(p), game_z(p.z)] for p in pts],
        "start": {"x": game_xy(start.location)[0], "y": game_xy(start.location)[1], "heading": round(-heading, 5)},
        "gates": [{"x": game_xy(g.location)[0], "y": game_xy(g.location)[1], "label": str(g.get("label", g.name)),
                   "halfWidth": round(float(g.get("half_width", half)) * UNITS_PER_METRE, 2)} for g in gates],
        "surfaces": surface_groups(),
        "colliders": colliders,
        "loose": loose_props(),
        "spinner": spinner_data(),
        "shade": zones("Shade", level=.3),
        "overhead": zones("Overhead"),
        "noRecover": zones("NoRecover"),
        # Direction towards the sun in glTF axes (x, up, z = -Blender Y), for the cars' real-time light.
        "toSun": [round(-travel.x, 4), round(-travel.z, 4), round(travel.y, 4)],
        "lightmap": {"encoding": "rgbm", "range": RGBM_RANGE},
    }

# ------------------------------------------------------------------ bake
def own_images(mat):
    """Point a copied library material at this file's images, so no picture is exported twice."""
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image:
            space = node.image.colorspace_settings.name
            node.image = bpy.data.images.load(bpy.path.abspath(node.image.filepath, library=node.image.library), check_existing=True)
            node.image.colorspace_settings.name = space
    return mat


def joined_static():
    """Bake every Visual mesh into one object in world space: props linked from props.blend
    (collection instances) included, with their modifiers applied."""
    visual = bpy.data.collections["Visual"]
    work = bpy.data.collections.new("_ExportWork")
    bpy.context.scene.collection.children.link(work)
    copies = []
    overhead = set(bpy.data.collections["Overhead"].all_objects) if "Overhead" in bpy.data.collections else set()
    members = set(visual.all_objects)
    faded, local = {}, {}
    depsgraph = bpy.context.evaluated_depsgraph_get()
    found = []
    for inst in depsgraph.object_instances:
        base = (inst.parent if inst.is_instance else inst.object).original
        source = inst.object.original
        if base not in members or inst.object.type != "MESH" or base.hide_render or source.hide_render:
            continue
        found.append((source, base, inst.matrix_world.copy()))
    for source, base, matrix in found:
        mesh = bpy.data.meshes.new_from_object(source.evaluated_get(depsgraph), preserve_all_data_layers=True,
                                               depsgraph=depsgraph)
        mesh.transform(matrix)
        c = bpy.data.objects.new(source.name, mesh)
        if source.get("custom_uv"):
            c["custom_uv"] = True
        work.objects.link(c)
        for i, mat in enumerate(mesh.materials):
            if mat and mat.library:
                # Linked materials can't be edited; the bake needs to add nodes to them.
                if mat not in local:
                    # The shed's own material of the same name if it has one, so each is exported once.
                    twin = next((x for x in bpy.data.materials if x.name == mat.name and not x.library), None)
                    local[mat] = twin or own_images(mat.copy())
                mesh.materials[i] = mat = local[mat]
            if mat and base in overhead and not mat.name.endswith(OVERHEAD_SUFFIX):
                # Separate materials so the game can fade these out while a car is underneath.
                if mat.name not in faded:
                    faded[mat.name] = mat.copy()
                    faded[mat.name].name = mat.name + OVERHEAD_SUFFIX
                mesh.materials[i] = faded[mat.name]
        box_project(c)
        # Grass blades are too small for their own patch of lightmap; see borrow_light.
        flag = mesh.attributes.new("borrows_light", "INT", "FACE")
        flag.data.foreach_set("value", [int(source.name.startswith("Mower.grass."))] * len(mesh.polygons))
        # The game camera always looks down, so faces pointing at the floor are never seen.
        bm = bmesh.new()
        bm.from_mesh(mesh)
        hidden = [f for f in bm.faces if f.normal.z < -.9]
        bmesh.ops.delete(bm, geom=hidden, context="FACES")
        bm.to_mesh(mesh)
        bm.free()
        copies.append(c)
    for o in members:
        if not o.hide_render:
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
    bpy.ops.object.mode_set(mode="OBJECT")
    enlarge_paint(static.data)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    borrow_light(static.data)
    static.data.uv_layers.active = static.data.uv_layers["UVMap"]
    static.data.uv_layers["UVMap"].active_render = True
    return static, work


def borrow_light(mesh):
    """Tiny faces (grass blades) come out black in the bake, so give each the light of the nearest clump face."""
    flags = mesh.attributes["borrows_light"].data
    grass = {i for i, m in enumerate(mesh.materials) if m and ("rass clippings" in m.name or "Caked grass" in m.name)}
    lenders = [p for p in mesh.polygons if not flags[p.index].value and p.material_index in grass and p.normal.z > .3]
    uv = mesh.uv_layers["Lightmap"].data
    if lenders:
        tree = KDTree(len(lenders))
        for i, p in enumerate(lenders):
            tree.insert(p.center, i)
        tree.balance()
        for p in mesh.polygons:
            if flags[p.index].value:
                loops = lenders[tree.find(p.center)[1]].loop_indices
                spot = sum((uv[k].uv for k in loops), Vector((0, 0))) / len(loops)
                for k in p.loop_indices:
                    uv[k].uv = spot
    mesh.attributes.remove(mesh.attributes["borrows_light"])


def enlarge_paint(mesh, times=3):
    """The painted dashes are so thin they'd get one pixel of lightmap, and some would miss it and come out
    black. Give each three times the room. Runs before the islands are packed."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.index_update()
    uv = bm.loops.layers.uv["Lightmap"]
    paint = {i for i, m in enumerate(mesh.materials) if m and m.name.startswith("Floor paint")}
    for part in parts_of(bm):
        if part[0].material_index in paint:
            loops = [l for f in part for l in f.loops]
            middle = sum((l[uv].uv for l in loops), Vector((0, 0))) / len(loops)
            for l in loops:
                l[uv].uv = middle + (l[uv].uv - middle) * times
    bm.to_mesh(mesh)
    bm.free()


def bake_lightmap(static):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = BAKE_SAMPLES
    scene.cycles.use_denoising = True
    image = bpy.data.images.new("GarageLightmap", LIGHTMAP_SIZE, LIGHTMAP_SIZE, float_buffer=True, alpha=False)
    added, relief = [], []
    for slot in static.material_slots:
        nt = slot.material.node_tree
        # The lightmap is far too coarse for the relief maps: it bakes smooth faces, the game adds the relief.
        for link in [l for l in nt.links if l.to_socket.name == "Normal" and l.to_node.type == "BSDF_PRINCIPLED"]:
            relief.append((nt, link.from_socket, link.to_socket))
            nt.links.remove(link)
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
    for nt, a, b in relief:
        nt.links.new(a, b)
    denoise_image(image)
    px = np.array(image.pixels[:], dtype=np.float32).reshape(LIGHTMAP_SIZE, LIGHTMAP_SIZE, 4)[::-1, :, :3]
    return px


def denoise_image(image):
    """Run a float image through the compositor's Denoise node (OIDN), in place.
    Cycles does not denoise bakes, and at bake sample counts the noise shows in game as
    coloured blotches. The compositor only runs after a render, so this renders an empty
    Workbench scene at the image's size and keeps the composite."""
    w, h = image.size
    scene = bpy.data.scenes.new("_denoise")
    cam = bpy.data.objects.new("_denoise_cam", bpy.data.cameras.new("_denoise_cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = 100
    scene.render.use_compositing = True
    scene.display_settings.display_device = "sRGB"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure, scene.view_settings.gamma = 0, 1
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    src = nt.nodes.new("CompositorNodeImage")
    src.image = image
    den = nt.nodes.new("CompositorNodeDenoise")
    den.use_hdr = True
    out = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(src.outputs["Image"], den.inputs["Image"])
    nt.links.new(den.outputs["Image"], out.inputs["Image"])
    path = os.path.join(bpy.app.tempdir, "lightmap-denoised.exr")
    scene.render.filepath = path
    with bpy.context.temp_override(scene=scene):
        bpy.ops.render.render(write_still=True, scene=scene.name)
    result = bpy.data.images.load(path)
    result.colorspace_settings.is_data = True
    image.pixels.foreach_set(np.array(result.pixels[:], dtype=np.float32))
    bpy.data.images.remove(result)
    bpy.data.objects.remove(cam)
    bpy.data.scenes.remove(scene)
    os.remove(path)


def save_rgbm(path, rgb, value_range=RGBM_RANGE):
    # PlayCanvas decodes RGBM as linear = (range * a * rgb)^2, so store sqrt(linear) / range.
    # The multiplier steps in 4/255 and the colour in 2/255: about 1% off at worst, far below what
    # the texture on top of it hides, and it cuts the file by a third.
    rgb = np.clip(np.sqrt(np.maximum(rgb, 0)) / value_range, 0, 1)
    m = np.clip(np.max(rgb, axis=2, keepdims=True), 1e-6, 1)
    m = np.minimum(np.ceil(m * 255 / 4) * 4 / 255, 1)
    colour = np.clip(np.rint(rgb / m * 255 / 2) * 2 / 255, 0, 1)
    save_png(path, np.concatenate([colour, m], axis=2))


def write_png(path, rgba8):
    """Write an 8-bit RGBA PNG smaller than Blender's encoder does: each row gets whichever of the
    five PNG filters leaves the least to compress, then zlib at its highest level. Lossless."""
    h, w, _ = rgba8.shape
    rows = rgba8.reshape(h, w * 4).astype(np.int16)
    left = np.zeros_like(rows); left[:, 4:] = rows[:, :-4]
    up = np.zeros_like(rows); up[1:] = rows[:-1]
    corner = np.zeros_like(rows); corner[1:, 4:] = rows[:-1, :-4]
    p = left + up - corner
    pa, pb, pc = np.abs(p - left), np.abs(p - up), np.abs(p - corner)
    paeth = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, corner))
    candidates = [rows, rows - left, rows - up, rows - ((left + up) >> 1), rows - paeth]
    candidates = [(c & 255).astype(np.uint8) for c in candidates]
    cost = np.stack([np.abs(c.astype(np.int8).astype(np.int16)).sum(axis=1) for c in candidates])
    best = cost.argmin(axis=0)
    out = np.empty((h, w * 4 + 1), np.uint8)
    out[:, 0] = best
    for k, c in enumerate(candidates):
        out[best == k, 1:] = c[best == k]

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xffffffff)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) +
                chunk(b"IDAT", zlib.compress(out.tobytes(), 9)) + chunk(b"IEND", b""))


def save_png(path, rgba):
    h, w, ch = rgba.shape
    if ch == 3:
        rgba = np.concatenate([rgba, np.ones((h, w, 1), np.float32)], axis=2)
    # Same 8-bit values Blender would store (round to nearest), written losslessly but smaller.
    write_png(path, np.rint(np.clip(rgba, 0, 1) * 255).astype(np.uint8))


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
    focus = Vector((-.2, .2, 0))
    offset = Vector((3.6, -4.0, 4.6))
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
                              export_materials="EXPORT", export_image_format="WEBP", export_image_quality=86,
                              export_lights=False, export_cameras=False)


def export_loose(path):
    """Movable props: one node each, at the origin with no rotation. The game moves them."""
    objs = [o for c in ("Loose", "Spinner") if c in bpy.data.collections
            for o in bpy.data.collections[c].objects if o.type == "MESH"]
    saved = [(o, o.location.copy(), o.rotation_euler.copy()) for o in objs]
    for o in objs:
        box_project(o)
        o.location = (0, 0, 0)
        o.rotation_euler = (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_apply=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_image_format="WEBP", export_image_quality=86,
                              export_lights=False, export_cameras=False)
    for o, loc, rot in saved:
        o.location, o.rotation_euler = loc, rot


def main():
    if not bpy.data.filepath:   # running as the standalone bpy Python module
        bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "garage-shed.blend"))
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.join(HERE, "renders"), exist_ok=True)
    track = track_json()
    with open(os.path.join(OUT, "garage-track.json"), "w") as f:
        json.dump(track, f, separators=(",", ":"))
    print(f"Track: {len(track['points'])} points, {len(track['colliders'])} colliders, "
          f"{sum(len(g['tris']) // 9 for g in track['surfaces'])} surface triangles, {len(track['loose'])} loose props")
    export_loose(os.path.join(OUT, "garage-loose.glb"))
    if DATA_ONLY:
        print("Exported gameplay data to", OUT)
        return

    static, work = joined_static()
    loose = bpy.data.collections["Loose"]
    try:
        render_env(os.path.join(OUT, "garage-env.png"))
        render_reference(os.path.join(HERE, "renders", "reference.png"), track)
        render_overview(os.path.join(HERE, "renders", "overview.png"))
        # Loose props move in game, so they must not leave baked shadows behind.
        loose.hide_render = True
        if "Spinner" in bpy.data.collections:
            bpy.data.collections["Spinner"].hide_render = True
        light = bake_lightmap(static)
        print(f"Lightmap range: p50={np.percentile(light, 50):.3f} p99={np.percentile(light, 99):.3f} max={light.max():.3f}")
        save_rgbm(os.path.join(OUT, "garage-lightmap.png"), light)
        # The floor's close-up grit, a detail map the game repeats over the concrete.
        shutil.copyfile(os.path.join(HERE, "textures", "concrete-detail.png"), os.path.join(OUT, "garage-floor-detail.png"))
        export_glb(static, os.path.join(OUT, "garage-shed.glb"))
    finally:
        loose.hide_render = False
        if "Spinner" in bpy.data.collections:
            bpy.data.collections["Spinner"].hide_render = False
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
