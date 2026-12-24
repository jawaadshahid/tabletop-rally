"""Bake lighting and export the Garage Shed track for the game.

    blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py
    blender -b art/garage/garage-shed.blend -P art/garage/export_garage.py -- --quick

or open garage-shed.blend in Blender, switch to the Scripting tab, open this
file and press Run Script.

Writes into src/assets/garage/:
  garage-shed.glb         all Visual objects joined into one mesh, with its
                          materials, UVMap (tiling detail) and Lightmap UVs
  garage-lightmap.webp    Cycles bake of diffuse light (direct + bounce + AO),
                          denoised, its brightness stored on a log scale so that both the
                          darkest corner and the window's glare survive in 8 bits
  garage-ground.webp      the same light on the ground alone, small enough for the
                          game to look up how bright it is under each car
  garage-floor-wear.webp  oil, dust and tyre marks over the whole floor, and
  garage-floor-cracks.webp  its cracks (painted by make_floor.py)
  garage-car-env.webp     360° panorama from the middle of the shed at full brightness
                          (RGBM), used for reflections and for lighting the cars, with
                          two tube lights that nothing else in the shed sees
  garage-loose.glb        the movable props (screws, nails, screwdriver, sponges),
                          one node each, lit in real time by the game
  garage-track.json       3D route, drivable surfaces, colliders, loose props,
                          start, gates and shade/overhead zones in game units
and art/garage/renders/reference.png and overview.png, Cycles stills.

--quick uses a smaller lightmap and fewer samples for fast layout checks.
--data writes only garage-track.json and garage-loose.glb (seconds, no bake),
for gameplay changes that leave the look alone.
--keep-light keeps the last bake too, for when only textures have changed. It stops
if any shape, or its place in the lightmap, is not what it was.
--no-stills keeps the last panorama and stills, and bakes only the light.
--car-env writes only garage-car-env.webp (half a minute).
"""
import hashlib
import json
import math
import os
import shutil
import struct
import sys
import tempfile
import zlib

import bpy  # must come before bmesh when run as the bpy module
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from mathutils.interpolate import poly_3d_calc

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(REPO, "src", "assets", "garage")
UNITS_PER_METRE = 545      # same scale as Checkmate Chase (5.45 units per cm)
RGBM_RANGE = 8.0
LIGHT_LEVELS, LIGHT_TOP = 40.0, 10.0     # how the lightmap's brightness is stored: see save_light
OVERHEAD_SUFFIX = " (overhead)"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
DATA_ONLY = "--data" in ARGS
CAR_ENV_ONLY = "--car-env" in ARGS
KEEP_LIGHT = "--keep-light" in ARGS       # new pictures, same shapes: no bake
NO_STILLS = "--no-stills" in ARGS or KEEP_LIGHT         # keep the last panoramas and stills
DRAFT = "--draft" in ARGS                 # the final lightmap's size, with a quarter of its samples
LIGHTMAP_SIZE = 2048 if QUICK else 4096
BAKE_SAMPLES = 24 if QUICK else 48 if DRAFT else 192
LIGHT_QUALITY = 88
LIGHT_EVERY = 2                          # route points between samples of the baked light
# What takes its light from the clump it grows on (1), in one piece from the floor or bench beside it (2), or point by point
# from the floor or bench it is stuck to (3).
BORROWS = {2: ("Mower.grass.clippings", "Litter.shaving", "Litter.sawdust", "Litter.grit"), 1: ("Mower.grass.",),
           3: ("Track.tape", "Track.guide", "Track.arrow", "Track.masking", "Track.startLine")}
STICKERS = ("Parcel tape", "Printed label", "Masking tape", "Hazard tape", "Start chequer")
LEAST_ISLAND = .04                       # metres; about two pixels of lightmap
LEAST_PIXELS = 3.5                       # the same in the 4096 lightmap itself, for walls, which get fewer pixels a metre
PACK_GAP = 4                             # pixels between patches of a 4096 lightmap (two on phones, which halve it)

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
        wheel   wrapped round a tyre: U round it, tread and sidewall from the two halves of the picture
    Round things that say where their axle is ('axle': a point on it and its direction, in the object's own space) have
    the picture wrapped round them, with the join on the side the game's camera never sees."""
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
    turned = None
    if "axle" in obj:
        hub, d = mw @ Vector(obj["axle"][:3]), (mw.to_3x3() @ Vector(obj["axle"][3:])).normalized()
        front = Vector((.62, -.62, .25))
        front = (front - d * front.dot(d)).normalized()
        turned = hub, d, front, d.cross(front), max(((mw @ v.co - hub) - d * (mw @ v.co - hub).dot(d)).length for v in bm.verts)
    for part in parts_of(bm):
        points = [mw @ v.co for v in {v for f in part for v in f.verts}]
        centre = sum(points, Vector()) / len(points)
        cloud = np.array([p - centre for p in points])
        spread, axes = np.linalg.eigh(cloud.T @ cloud)     # thinnest direction first, longest last
        thin, long = Vector(axes[:, 0]), Vector(axes[:, 2])
        axle = thin
        if spread[1] > .6 * spread[2]:                     # as wide as it is long: follow its longest edge instead
            edges = [mw @ e.verts[1].co - mw @ e.verts[0].co for e in {e for f in part for e in f.edges}]
            long = max(edges, key=lambda e: round(e.length, 4)).normalized()
        thin = (thin - long * thin.dot(long)).normalized()
        wide = long.cross(thin)
        for face in part:
            mat = obj.material_slots[face.material_index].material if obj.material_slots else None
            tile, mode = material_tile(mat), mat.get("uv", "") if mat else ""
            n = (normal_mat @ face.normal).normalized()
            if mode == "wheel":
                wheel_uv(face, uv, mw, n, centre, axle, cloud)
                continue
            du = dv = 0.0
            if mode:
                du, dv = scatter(centre, "u"), scatter(centre, "v")
            if turned:
                hub, d, front, side, reach = turned
                q = [mw @ loop.vert.co - hub for loop in face.loops]
                if abs(n.dot(d)) > .8:
                    lies = [(p.dot(front), p.dot(side)) for p in q]
                else:
                    c = sum(q, Vector()) / len(q)
                    middle = math.atan2(c.dot(side), c.dot(front))
                    lies = []
                    for p in q:
                        x, y = p.dot(front), p.dot(side)
                        a = math.atan2(y, x) if x * x + y * y > 1e-9 else middle
                        lies.append(((middle + (a - middle + math.pi) % (2 * math.pi) - math.pi) * reach, p.dot(d)))
                for loop, (u, v) in zip(face.loops, lies):
                    if mat and mat.get("boards"):           # wood is turned with its grain along the axle
                        u, v = v, u
                    loop[uv].uv = (u / tile + du, v / tile + dv)
                continue
            if mode == "grain":
                # Lay it on whichever of the part's own sides the face looks out of, so that neighbouring
                # faces of a round bar share their corners (half the file size, and no seams).
                side = max((long, wide, thin), key=lambda a: abs(n.dot(a)))
                along = wide if side is long else long          # sawn ends: their rings run across the board
                across = wide if side is thin else thin
                stretch = mat.get("long", 1.0) if side is not long else 1.0
                boards = int(mat.get("boards", 1))
                reach = float(np.abs(cloud @ np.array(across)).max()) * 2
                if boards > 1 and reach < 1.15 * tile / boards:
                    dv = (int(dv * boards) + .5) / boards    # a single board shows a single board
                    if side is wide:                         # and its edge another, or the same knots show twice
                        du, dv = du + .37, dv + 1 / boards
                for loop in face.loops:
                    p = mw @ loop.vert.co - centre
                    loop[uv].uv = (p.dot(along) / tile / stretch + du, p.dot(across) / tile + dv)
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


def outline_extent(o):
    """An upright solid with a convex outline: its corners round the middle of the box that holds it, in game units."""
    ring = [o.matrix_world @ v.co for v in o.data.vertices]
    corners = [game_xy(v) for v in ring[:o["outline"]]]
    (x0, x1), (y0, y1) = ((min(c[k] for c in corners), max(c[k] for c in corners)) for k in (0, 1))
    x, y = round((x0 + x1) / 2, 2), round((y0 + y1) / 2, 2)
    return {"x": x, "y": y, "halfX": round((x1 - x0) / 2, 2), "halfY": round((y1 - y0) / 2, 2), "heading": 0,
            "z0": game_z(min(v.z for v in ring)), "z1": game_z(max(v.z for v in ring)),
            "outline": [[round(cx - x, 2), round(cy - y, 2)] for cx, cy in corners]}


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
        key = (str(o.get("kind", "floor")), round(float(o.get("grip", 1.0)), 3), bool(o.get("no_recover", False)),
               tuple(round(float(c), 3) for c in o.get("paint", ())))
        tris = groups.setdefault(key, [])
        mw = o.matrix_world
        for poly in o.data.polygons:
            v = [mw @ o.data.vertices[i].co for i in poly.vertices]
            for i in range(1, len(v) - 1):
                for p in (v[0], v[i], v[i + 1]):
                    tris.extend([*game_xy(p), game_z(p.z)])
    return [{"kind": k, "grip": g, "noRecover": n, **({"paint": p} if p else {}), "tris": t}
            for (k, g, n, p), t in groups.items()]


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


def washer_data():
    """The pressure washer's pedal and the box its water crosses (None without them)."""
    pedal = [o for o in bpy.data.collections["Pedal"].objects if o.type == "MESH"] if "Pedal" in bpy.data.collections else []
    boxes = {z["name"]: z for z in zones("WasherZone")}
    if not pedal or len(boxes) < 2:
        return None
    x, y = game_xy(pedal[0].location)
    return {"name": pedal[0].name, "x": x, "y": y, "trigger": boxes["WasherZone.pedal"], "jet": boxes["WasherZone.jet"]}


def gym_data():
    """The home gym's moving parts, each described by the custom properties on its mesh in the Gym collection."""
    out = {}
    units = lambda v: round(float(v) * UNITS_PER_METRE, 2)
    for o in bpy.data.collections["Gym"].objects if "Gym" in bpy.data.collections else []:
        part = o.get("part")
        x, y = game_xy(o.location)
        spec = {"name": o.name, "x": x, "y": y, "z": game_z(o.location.z)}
        if part == "treadmill":
            # x, y is the end where cars get on; heading the way they drive; tile how far its picture goes before it repeats.
            spec.update(heading=round(-o["heading"], 5), length=units(o["length"]), half=units(o["half"]), tile=units(o["tile"]))
        elif part == "kettlebell":
            # x, y, z is the hook it hangs from; drop down to its flat base; reach how far it swings to either side along x.
            spec.update(drop=units(o["drop"]), radius=units(o["radius"]), reach=units(o["reach"]))
        elif part == "vacuum":
            mx, my = game_xy(Vector((*o["mouth"], 0)))
            spec.update(mouth=[mx, my], reach=units(o["reach"]))
        elif part == "robot":
            # It drives round path for ever, so it has no place of its own. Its brush spins at a spot ahead of its middle, on its right.
            corners = list(o["path"])
            spec = {"name": o.name, "radius": units(o["radius"]), "height": units(o["height"]),
                    "path": [list(game_xy(Vector((*corners[i:i + 2], 0)))) for i in range(0, len(corners), 2)],
                    "brush": {"name": o["brush"], "ahead": units(o["ahead"]), "right": units(o["right"])}}
        else:
            continue
        out[part] = spec
    return out or None


AREA_CELL = .04          # metres; how finely the area within the track is kept
AREA_STEP = .02          # ...and worked out
AREA_GAP = .05           # tape and objects closer together than twice this join up: no car is meant to slip between them


def track_area(points, colliders):
    """The floor that is within the track: everything a car on the road can reach without crossing tape or an object. Rows of
    run lengths, starting with outside, for the game to tell when a car has left the track."""
    floor = [v for o in bpy.data.collections["Surfaces"].objects if o.get("kind") == "floor" for v in o.bound_box]
    x0, y0 = min(v[0] for v in floor), min(v[1] for v in floor)
    wide, tall = (round((max(v[k] for v in floor) - low) / AREA_STEP) for k, low in ((0, x0), (1, y0)))
    gx, gy = np.meshgrid(x0 + (np.arange(wide) + .5) * AREA_STEP, y0 + (np.arange(tall) + .5) * AREA_STEP)
    away = np.full(gx.shape, 9.0)                          # distance to the nearest tape or object
    area_tape = bpy.data.collections.get("LegacyAreaTape") or bpy.data.collections["Visual"]
    for o in area_tape.all_objects:
        if not o.name.startswith("Track.tape."):
            continue
        for face in o.data.polygons:
            # The middle line of the strip, whatever its ends look like: along its longest side, from end to end.
            p = [(o.matrix_world @ o.data.vertices[i].co).xy for i in face.vertices]
            along = max((q - r for q, r in zip(p, p[1:] + p[:1])), key=lambda e: e.length).normalized()
            across = Vector((-along.y, along.x))
            ends, sides = ([q.dot(axis) for q in p] for axis in (along, across))
            middle = across * (min(sides) + max(sides)) / 2
            a, b = middle + along * min(ends), middle + along * max(ends)
            ex, ey = b.x - a.x, b.y - a.y
            t = np.clip(((gx - a.x) * ex + (gy - a.y) * ey) / (ex * ex + ey * ey), 0, 1)
            away = np.minimum(away, np.hypot(gx - a.x - ex * t, gy - a.y - ey * t))
    solid = np.full(gx.shape, 9.0)
    for c in colliders:
        if c["z0"] > 13 or c["z1"] < 5:                    # over a car on the floor, or low enough to drive over
            continue
        cx, cy, turn = c["x"] / UNITS_PER_METRE, -c["y"] / UNITS_PER_METRE, -c["heading"]
        dx, dy = gx - cx, gy - cy
        u = np.abs(dx * math.cos(turn) + dy * math.sin(turn)) - c["halfX"] / UNITS_PER_METRE
        v = np.abs(dy * math.cos(turn) - dx * math.sin(turn)) - c["halfY"] / UNITS_PER_METRE
        solid = np.minimum(solid, np.hypot(np.maximum(u, 0), np.maximum(v, 0)))
    for o in bpy.data.collections["Surfaces"].objects:
        if o.get("kind") == "tray":                        # it stands on low crates; nobody is meant to drive in under it
            xs, ys = zip(*((v[0], v[1]) for v in o.bound_box))
            solid = np.minimum(solid, np.hypot(np.maximum(np.maximum(min(xs) - gx, gx - max(xs)), 0), np.maximum(np.maximum(min(ys) - gy, gy - max(ys)), 0)))
    away = np.minimum(away, solid)
    open_floor = away > AREA_GAP
    inside = np.zeros(gx.shape, bool)
    todo = []
    for x, y, z in points:
        j, i = int((-y / UNITS_PER_METRE - y0) / AREA_STEP), int((x / UNITS_PER_METRE - x0) / AREA_STEP)
        if z < 3 and open_floor[j, i] and not inside[j, i]:
            inside[j, i] = True
            todo.append((j, i))
    while todo:
        j, i = todo.pop()
        for q, k in ((j - 1, i), (j + 1, i), (j, i - 1), (j, i + 1)):
            if 0 <= q < tall and 0 <= k < wide and open_floor[q, k] and not inside[q, k]:
                inside[q, k] = True
                todo.append((q, k))
    # Back out to the tape and the objects themselves.
    for _ in range(round(AREA_GAP / AREA_STEP)):
        grown = inside.copy()
        grown[1:] |= inside[:-1]
        grown[:-1] |= inside[1:]
        grown[:, 1:] |= inside[:, :-1]
        grown[:, :-1] |= inside[:, 1:]
        inside = grown
    every = round(AREA_CELL / AREA_STEP)
    rows = []
    for row in inside[::-1][every // 2::every, every // 2::every]:        # from the back wall, where the game's y is lowest
        runs, value = [0], False
        for cell in row:
            if cell != value:
                runs.append(0)
                value = cell
            runs[-1] += 1
        rows.append(runs)
    return {"x": round(x0 * UNITS_PER_METRE, 2), "y": round(-(y0 + tall * AREA_STEP) * UNITS_PER_METRE, 2),
            "cell": round(AREA_CELL * UNITS_PER_METRE, 2), "rows": rows}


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
            c = outline_extent(o) if "outline" in o else box_extent(o)
            c["name"] = o.name
            colliders.append(c)
        elif o.type == "CURVE" and "wall_width" in o:
            colliders.extend(dict(s, name=o.name) for s in wall_segments(o))
    heading = float(start.get("heading", start.rotation_euler.z))
    sun = bpy.data.objects["Sun"]
    travel = (sun.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
    points = [[*game_xy(p), game_z(p.z)] for p in pts]
    return {
        "id": "garage", "name": "Garage Shed", "unitsPerMetre": UNITS_PER_METRE,
        "halfWidth": round(half * UNITS_PER_METRE, 2),
        "railWidth": round(.028 * UNITS_PER_METRE, 2),
        "points": points,
        "start": {"x": game_xy(start.location)[0], "y": game_xy(start.location)[1], "heading": round(-heading, 5)},
        "gates": [{"x": game_xy(g.location)[0], "y": game_xy(g.location)[1], "label": str(g.get("label", g.name)),
                   "halfWidth": round(float(g.get("half_width", half)) * UNITS_PER_METRE, 2)} for g in gates],
        "surfaces": surface_groups(),
        "colliders": colliders,
        "loose": loose_props(),
        "spinner": spinner_data(),
        "washer": washer_data(),
        "gym": gym_data(),
        "area": track_area(points, colliders),
        "shade": zones("Shade", level=.3),
        "overhead": zones("Overhead"),
        "noRecover": zones("NoRecover"),
        # Direction towards the sun in glTF axes (x, up, z = -Blender Y), for the cars' real-time light.
        "toSun": [round(-travel.x, 4), round(-travel.z, 4), round(travel.y, 4)],
        "lightmap": {"encoding": "log2", "levels": LIGHT_LEVELS, "top": LIGHT_TOP},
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
        if "axle" in source:
            c["axle"] = [*(matrix @ Vector(source["axle"][:3])), *(matrix.to_3x3() @ Vector(source["axle"][3:]))]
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
        kind = next((k for k, names in BORROWS.items() if source.name.startswith(names)), 0)
        flag.data.foreach_set("value", [kind] * len(mesh.polygons))
        copies.append(c)        # undersides and all: without them the sun leaks out under a tyre. slim_glb leaves them out
    for o in members:
        if not o.hide_render:
            o.hide_render = True
            o["_was_visible"] = True
    for c in copies:
        if "UVMap" not in c.data.uv_layers:
            c.data.uv_layers.new(name="UVMap")
        for spare in [u.name for u in c.data.uv_layers if u.name not in ("UVMap", "Unrolled")]:
            c.data.uv_layers.remove(c.data.uv_layers[spare])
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
    use_unrolled(static.data)
    enlarge_paint(static.data)
    wrap_thin_parts(static.data)
    widen_thin_islands(static.data)
    pack_lightmap(static.data)
    borrow_light(static.data)
    static.data.uv_layers.active = static.data.uv_layers["UVMap"]
    static.data.uv_layers["UVMap"].active_render = True
    return static, work


def use_unrolled(mesh):
    """Round things come with their surface rolled out flat (spun.py): one long patch of light each, instead of three or
    more that meet in seams."""
    flat = mesh.uv_layers.get("Unrolled")
    if not flat:
        return
    count = len(mesh.loops)
    rolled, light = np.empty(count * 2, np.float32), np.empty(count * 2, np.float32)
    flat.data.foreach_get("uv", rolled)
    layer = mesh.uv_layers["Lightmap"]
    layer.data.foreach_get("uv", light)
    known = np.repeat(np.abs(rolled.reshape(-1, 2)).max(axis=1) > .5, 2)
    light[known] = rolled[known] * lightmap_scale(mesh)
    layer.data.foreach_set("uv", light)
    mesh.uv_layers.remove(flat)
    mesh.uv_layers.active = mesh.uv_layers["Lightmap"]


def borrow_light(mesh):
    """Tiny faces (grass blades) come out black in the bake, so give each the light of the nearest clump face, or for a
    loose pile on the floor, of the nearest bit of bare floor."""
    flags = mesh.attributes["borrows_light"].data
    lie_on_floor(mesh, [p for p in mesh.polygons if flags[p.index].value == 2])
    stick_to_floor(mesh, [p for p in mesh.polygons if flags[p.index].value == 3])
    grass = {i for i, m in enumerate(mesh.materials) if m and ("rass clippings" in m.name or "Caked grass" in m.name)}
    lenders = [p for p in mesh.polygons if not flags[p.index].value and p.material_index in grass and p.normal.z > .3]
    uv = mesh.uv_layers["Lightmap"].data
    if lenders:
        tree = KDTree(len(lenders))
        for i, p in enumerate(lenders):
            tree.insert(p.center, i)
        tree.balance()
        for p in mesh.polygons:
            if flags[p.index].value == 1:
                loops = lenders[tree.find(p.center)[1]].loop_indices
                spot = sum((uv[k].uv for k in loops), Vector((0, 0))) / len(loops)
                for k in p.loop_indices:
                    uv[k].uv = spot
    mesh.attributes.remove(mesh.attributes["borrows_light"])


def stick_to_floor(mesh, tape):
    """Tape has just the light of what is under it, so that no edge of it shows darker or lighter."""
    uv = mesh.uv_layers["Lightmap"].data
    floor = {i for i, m in enumerate(mesh.materials) if m and m.name.startswith(("Concrete floor", "Workbench timber"))}
    slabs = []
    for p in mesh.polygons:
        if p.material_index in floor and p.normal.z > .9:
            corners = [mesh.vertices[v].co for v in p.vertices]
            # Flat, and laid out flat: a point's place in the light follows from three of the corners.
            place = np.array([[c.x, c.y, 1] for c in corners])
            light = np.array([uv[l].uv for l in p.loop_indices])
            slabs.append((p.center.z, [c.xy for c in corners], np.linalg.lstsq(place, light, rcond=None)[0]))
    missed = 0
    for p in tape:
        under = next((fit for z, ring, fit in slabs if -.002 < p.center.z - z < .012 and inside(ring, p.center)), None)
        if under is None:
            missed += 1
            continue
        for l, v in zip(p.loop_indices, p.vertices):
            co = mesh.vertices[v].co
            uv[l].uv = np.array([co.x, co.y, 1]) @ under
    print(f"Tape lit by what is under it: {len(tape) - missed} faces, {missed} by themselves")


def inside(ring, p):
    odd = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a.y > p.y) != (b.y > p.y) and p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y):
            odd = not odd
    return odd


def lie_on_floor(mesh, blades):
    if not blades:
        return
    uv = mesh.uv_layers["Lightmap"].data
    floor = {i for i, m in enumerate(mesh.materials) if m and m.name.startswith(("Concrete floor", "Workbench timber"))}
    slabs = [p for p in mesh.polygons if p.material_index in floor and p.normal.z > .9]
    grass = KDTree(len(blades))
    for i, p in enumerate(blades):
        grass.insert(p.center.xy.to_3d(), i)
    grass.balance()
    corners = {p.index: [mesh.vertices[v].co.xy.to_3d() for v in p.vertices] for p in slabs}
    boxes = [(p, min(c.x for c in corners[p.index]), max(c.x for c in corners[p.index]), min(c.y for c in corners[p.index]),
              max(c.y for c in corners[p.index])) for p in slabs]

    def light_at(spot, high):
        for p, x0, x1, y0, y1 in boxes:
            if x0 <= spot.x <= x1 and y0 <= spot.y <= y1 and abs(p.center.z - high) < .035:
                share = poly_3d_calc(corners[p.index], spot)
                if min(share) > -.001:
                    return sum((uv[l].uv * k for l, k in zip(p.loop_indices, share)), Vector((0, 0)))
        return None

    # One blade, one crumb: one light. (A light for each face would also part its corners, and double the file.)
    first = {}
    for p in blades:
        known = next((first[v] for v in p.vertices if v in first), p.index)
        for v in p.vertices:
            first.setdefault(v, known)
    given = {}
    for p in blades:
        owner = first[p.vertices[0]]
        if owner in given:
            for l in p.loop_indices:
                uv[l].uv = given[owner]
            continue
        middle = p.center.xy.to_3d()
        at = None
        for reach in (0, .02, .035, .05, .07, .10):
            for k in range(1 if reach == 0 else 8):
                spot = middle + Vector((math.cos(k * math.pi / 4), math.sin(k * math.pi / 4), 0)) * reach
                if grass.find(spot)[2] > .010:
                    at = light_at(spot, p.center.z)
                    if at:
                        break
            if at:
                break
        at = given[owner] = at or light_at(middle, p.center.z) or Vector((0, 0))
        for l in p.loop_indices:
            uv[l].uv = at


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


def seen_from():
    """The ways to the game's camera, Blender axes, one row each. It looks down at 70 degrees from the +X -Y corner, and after
    the finish swings round by up to .83 radians (orbit in src/race-celebration.ts)."""
    pitch = math.radians(70)
    return np.array([(math.cos(pitch) * math.cos(a), -math.cos(pitch) * math.sin(a), math.sin(pitch))
                     for a in (math.pi / 4 + .85 * k / 4 for k in range(5))], np.float32)


# The corners of the widest view are 28 degrees off its middle, so a face can still be seen when it leans this far away.
UNSEEN = -.5


def lightmap_scale(mesh):
    """How much lightmap UV a metre of surface gets, from the big four-sided faces."""
    layer = mesh.uv_layers["Lightmap"].data
    scales = []
    for p in mesh.polygons:
        if p.area > .02 and p.loop_total == 4:
            a, b = p.loop_indices[0], p.loop_indices[1]
            va, vb = mesh.vertices[mesh.loops[a].vertex_index].co, mesh.vertices[mesh.loops[b].vertex_index].co
            if (vb - va).length > .05:
                scales.append((layer[b].uv - layer[a].uv).length / (vb - va).length)
    return float(np.median(scales))


def uv_islands(bm, uv):
    """The separate patches of a UV layer, each a list of faces."""
    seen, out = set(), []
    for start in bm.faces:
        if start.index in seen:
            continue
        seen.add(start.index)
        stack, island = [start], []
        while stack:
            f = stack.pop()
            island.append(f)
            for l in f.loops:
                for m in l.edge.link_loops:
                    if m.face.index in seen:
                        continue
                    ends = (m.link_loop_next, m) if m.vert == l.link_loop_next.vert else (m, m.link_loop_next)
                    if (ends[0][uv].uv - l[uv].uv).length < 1e-5 and (ends[1][uv].uv - l.link_loop_next[uv].uv).length < 1e-5:
                        seen.add(m.face.index)
                        stack.append(m.face)
        out.append(island)
    return out


def light_share(name, normal, area):
    """How finely a patch of surface is lit, against an ordinary prop. The floor and the bench top fill most of the
    player's screen and carry every contact shadow; the walls are seen edge-on, far away."""
    if name.startswith("Concrete floor"):
        return "floor"
    if name.startswith("Workbench timber") and normal.z > .9 and area > .3:
        return "floor"
    if name.startswith(("Shed wall", "Garage door", "Window frame")) and area > .02:
        return .70
    if normal.z > .8 and area > .03:
        return 2.0       # driven on, or looked straight down on
    return 1.0


def pack_lightmap(mesh, size=4096, floor=400):
    """Lay the patches out by hand. Blender's packer keeps thousands of dot-sized patches far apart, which left six
    sevenths of the lightmap empty and the floor with a pixel every 2 cm. Here the floor and bench top get `floor`
    pixels a metre, and everything else as many as still fit."""
    per_metre = lightmap_scale(mesh)
    flags = mesh.attributes["borrows_light"].data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.index_update()
    uv = bm.loops.layers.uv["Lightmap"]
    names = [m.name if m else "" for m in mesh.materials]
    patches, ways = [], seen_from()
    for island in uv_islands(bm, uv):
        loops = [l for f in island for l in f.loops]
        if flags[island[0].index].value:
            for l in loops:
                l[uv].uv = (0, 0)           # borrow_light gives these theirs
            continue
        if (np.array([f.normal for f in island]) @ ways.T).max() < UNSEEN - .06:
            for l in loops:
                l[uv].uv = (0, 0)           # slim_glb leaves these out
            continue
        points = np.array([l[uv].uv for l in loops]) / per_metre       # metres
        area = sum(f.calc_area() for f in island)
        big = max(island, key=lambda f: f.calc_area())
        share = light_share(names[big.material_index], big.normal, area)
        # Turn it to lie flat along its longest side: the tightest of the directions its own edges run in.
        best = None
        hull = points if len(points) < 9 else points[np.unique(np.concatenate(
            [[(points @ (math.cos(a), math.sin(a))).argmax() for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)]]))]
        edges = np.roll(hull, -1, 0) - hull
        for a in {round(math.atan2(e[1], e[0]) % math.pi, 3) for e in edges if abs(e).max() > 1e-6} | {0.0}:
            turn = np.array(((math.cos(a), -math.sin(a)), (math.sin(a), math.cos(a))))
            q = hull @ turn
            w, h = np.ptp(q, axis=0)
            if best is None or w * h < best[0]:
                best = (w * h, turn, w, h)
        turned = points @ best[1]
        if best[3] > best[2]:
            turned = turned[:, ::-1] * (1, -1)
        turned = turned - turned.min(axis=0)
        patches.append((loops, turned, share))

    def laid(points, scale):
        """A patch in pixels: never narrower than LEAST_PIXELS, or the bake misses it and leaves it black."""
        reach = np.maximum(points.max(axis=0) * scale, 1e-6)
        return points * scale * np.maximum(LEAST_PIXELS / reach, 1)
    cell = 4

    def lay_out(rest):
        """Where each patch goes with `rest` pixels a metre for ordinary props, or None if it does not fit."""
        boxes = []
        for i, (_, points, share) in enumerate(patches):
            w, h = laid(points, floor if share == "floor" else rest * share).max(axis=0)
            boxes.append((i, max(w, 1) + PACK_GAP + 1, max(h, 1) + PACK_GAP + 1))
        spots, sky = {}, np.zeros(size // cell, int)

        def place(w, h):
            n = math.ceil(w / cell)
            if n > len(sky):
                return None
            top = np.lib.stride_tricks.sliding_window_view(sky, n).max(axis=1)
            x = int(top.argmin())
            y = int(top[x])
            sky[x:x + n] = y + math.ceil(h)
            return (x * cell, y) if y + h <= size else None

        for i, w, h in sorted((b for b in boxes if b[2] >= 40), key=lambda b: -b[2]):
            spots[i] = place(w, h)
            if spots[i] is None:
                return None
        # The small ones first stand side by side in strips of equal height.
        row, used, tall, strip = [], 0, 0, 508
        small = sorted((b for b in boxes if b[2] < 40), key=lambda b: -b[2])
        for i, w, h in small + [(None, 1e9, 0)]:
            if row and used + w > max(strip, row[0][1]):
                at = place(used, tall)
                if at is None:
                    return None
                x = at[0]
                for k, kw in row:
                    spots[k] = (x, at[1])
                    x += kw
                row, used, tall = [], 0, 0
            if i is not None:
                row.append((i, w))
                used += w
                tall = max(tall, h)
        return spots

    low, high, spots = 20, 400, None
    while high - low > 4:
        rest = (low + high) / 2
        tried = lay_out(rest)
        if tried:
            low, spots, fits = rest, tried, rest
        else:
            high = rest
    for i, (loops, points, share) in enumerate(patches):
        at = np.array(spots[i]) + (PACK_GAP + 1) / 2
        for l, q in zip(loops, (laid(points, floor if share == "floor" else fits * share) + at) / size):
            l[uv].uv = q
    bm.to_mesh(mesh)
    bm.free()
    print(f"Lightmap: {len(patches)} patches, {floor} px a metre on the floor and bench, {fits:.0f} on props")


def widen_thin_islands(mesh, least=LEAST_ISLAND):
    """Rims, lips and bevels of bigger parts can end up as patches narrower than a pixel of lightmap, which the
    bake misses and leaves black. Make every patch at least `least` metres wide. Runs before the packing."""
    flags = mesh.attributes["borrows_light"].data
    narrow = least * lightmap_scale(mesh)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.index_update()
    uv = bm.loops.layers.uv["Lightmap"]
    done = 0
    for island in uv_islands(bm, uv):
        if flags[island[0].index].value:
            continue
        loops = [l for f in island for l in f.loops]
        points = np.array([l[uv].uv for l in loops], dtype=np.float64)
        centre = points.mean(axis=0)
        cloud = points - centre
        _, axes = np.linalg.eigh(cloud.T @ cloud)
        along = cloud @ axes
        reach = np.maximum(np.ptp(along, axis=0), 1e-7)
        grow = np.maximum(narrow / reach, 1)
        if grow.max() == 1:
            # A ring is wide across but thin in itself: twice its area over the length of its outline.
            area = outline = 0
            inside = {f.index for f in island}
            for f in island:
                q = [l[uv].uv for l in f.loops]
                area += abs(sum(q[i - 1].cross(q[i]) for i in range(len(q)))) / 2
                for l in f.loops:
                    if not any(g.index in inside for g in l.edge.link_faces if g != f):
                        outline += (l.link_loop_next[uv].uv - l[uv].uv).length
            width = 2 * area / max(outline, 1e-9)
            if width >= narrow:
                continue
            grow = np.full(2, min(narrow / max(width, 1e-9), 4))
        done += 1
        for l, q in zip(loops, (along * grow) @ axes.T + centre):
            l[uv].uv = q
    bm.to_mesh(mesh)
    bm.free()
    print(f"Thin patches of lightmap widened: {done}")


def wrap_thin_parts(mesh, thin=.013, strip=.05):
    """Spokes, wires and bristles are thinner than one pixel of lightmap and would bake black or blotchy.
    Give each a strip of its own: length along it, the way round it across. `strip` is how wide the strip is, as
    if it were that many metres of real surface. Runs before the islands are packed."""
    flags = mesh.attributes["borrows_light"].data
    skip = {i for i, m in enumerate(mesh.materials) if m and m.name.startswith("Floor paint")}
    layer = mesh.uv_layers["Lightmap"].data
    per_metre = lightmap_scale(mesh)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.index_update()
    uv = bm.loops.layers.uv["Lightmap"]
    done = 0
    for part in parts_of(bm):
        if part[0].material_index in skip or flags[part[0].index].value or len(part) > 400:
            continue
        points = np.array([v.co for v in {v for f in part for v in f.verts}])
        centre = points.mean(axis=0)
        cloud = points - centre
        _, axes = np.linalg.eigh(cloud.T @ cloud)
        reach = np.ptp(cloud @ axes, axis=0)
        if reach[1] > thin:
            continue
        done += 1
        low = (cloud @ axes[:, 2]).min()
        for f in part:
            mid = (np.array(f.calc_center_median()) - centre) @ axes
            home = math.atan2(mid[1], mid[0])
            for l in f.loops:
                q = (np.array(l.vert.co) - centre) @ axes
                a = math.atan2(q[1], q[0])
                a += 2 * math.pi * round((home - a) / (2 * math.pi))
                stretch = max(1.0, strip / max(reach[2], 1e-6))
                l[uv].uv = ((q[2] - low) * stretch * per_metre, (a / (2 * math.pi) + .5) * strip * per_metre)
    bm.to_mesh(mesh)
    bm.free()
    print(f"Thin parts given their own strip of lightmap: {done}")


def bake_lightmap(static):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"         # baking this much on an Apple graphics chip crashes Blender 4.2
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
        # Light that is let through. The key light comes through the back wall and what hangs on it: see Blind in
        # build_garage_blend.py. Tape and stickers are too thin to shade what they are stuck to.
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if out is None or not out.inputs["Surface"].is_linked:
            continue
        solid = out.inputs["Surface"].links[0].from_socket
        made = []

        def math_node(kind, first, second):
            node = nt.nodes.new("ShaderNodeMath")
            node.operation = kind
            for socket, value in zip(node.inputs, (first, second)):
                if isinstance(value, (int, float)):
                    socket.default_value = value
                else:
                    nt.links.new(value, socket)
            made.append(node)
            return node.outputs[0]

        ray, seen, split, mix, clear = (nt.nodes.new(f"ShaderNode{kind}") for kind in ("LightPath", "NewGeometry", "SeparateXYZ", "MixShader", "BsdfTransparent"))
        made += [ray, seen, split, mix, clear]
        nt.links.new(seen.outputs["Position"], split.inputs[0])
        # Only light from behind the wall gets through: the lamps in the room still throw the tools' shadows on it.
        way = nt.nodes.new("ShaderNodeSeparateXYZ")
        made.append(way)
        nt.links.new(seen.outputs["Incoming"], way.inputs[0])
        from_behind = math_node("MULTIPLY", ray.outputs["Is Shadow Ray"], math_node("LESS_THAN", way.outputs["Y"], -.3))
        if slot.material.name == "Shed wall":
            through = math_node("MULTIPLY", math_node("GREATER_THAN", split.outputs["Y"], 3.12), from_behind)
        elif slot.material.name.startswith(STICKERS):
            through = math_node("MAXIMUM", ray.outputs["Is Shadow Ray"], ray.outputs["Is Diffuse Ray"])
        else:
            hung = math_node("MULTIPLY", math_node("GREATER_THAN", split.outputs["Y"], 3.02), math_node("GREATER_THAN", split.outputs["Z"], .66))
            through = math_node("MULTIPLY", hung, from_behind)
        nt.links.new(through, mix.inputs[0])
        nt.links.new(solid, mix.inputs[1])
        nt.links.new(clear.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
        added.append((nt, *made))
        relief.append((nt, solid, out.inputs["Surface"]))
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
    for nt, *nodes in added:
        for node in nodes:
            nt.nodes.remove(node)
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
    save_webp(path, np.concatenate([colour, m], axis=2))


def save_light(path, rgb):
    """The lightmap, as an ordinary lossy picture. Its brightness is stored on a log-like scale,
        stored = log2(1 + light * LIGHT_LEVELS) / log2(1 + LIGHT_TOP * LIGHT_LEVELS)
    so that dark corners get as many steps as the window's light. No alpha channel, so it compresses like a
    photograph: four times the pixels of the old RGBM one in less space. garage-render.ts reads it back."""
    top = math.log2(1 + LIGHT_TOP * LIGHT_LEVELS)
    stored = np.log2(1 + np.clip(rgb, 0, LIGHT_TOP) * LIGHT_LEVELS) / top
    h, w, _ = stored.shape
    image = bpy.data.images.new("_light", w, h, alpha=False)
    image.colorspace_settings.is_data = True
    image.pixels.foreach_set(np.concatenate([stored, np.ones((h, w, 1))], 2)[::-1].astype(np.float32).ravel())
    image.file_format = "WEBP"
    image.filepath_raw = path
    image.save(quality=LIGHT_QUALITY)
    bpy.data.images.remove(image)
    print(f"Light file: {os.path.getsize(path) / 1e6:.2f} MB")


def save_picture(path, source, quality):
    image = bpy.data.images.load(source, check_existing=False)
    image.colorspace_settings.is_data = True
    image.pixels[0] = image.pixels[0]       # or Blender copies the original file as it is
    image.file_format = "WEBP"
    image.filepath_raw = path
    image.save(quality=quality)
    bpy.data.images.remove(image)


def load_light(path):
    image = bpy.data.images.load(path, check_existing=False)
    image.colorspace_settings.is_data = True
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    bpy.data.images.remove(image)
    top = math.log2(1 + LIGHT_TOP * LIGHT_LEVELS)
    return (np.exp2(px.reshape(h, w, 4)[:, :, :3] * top) - 1) / LIGHT_LEVELS


def course_light(static, points, every=LIGHT_EVERY):
    """The baked light on the course surface at every few route points, as linear RGB. The game lights the
    paint that tyres print with it, since that can't be in the bake."""
    light = load_light(os.path.join(OUT, "garage-lightmap.webp"))
    h, w = light.shape[:2]
    mesh = static.data
    uv = mesh.uv_layers["Lightmap"].data
    out = []
    for x, y, z in points[::every]:
        found = []
        for dx in (-.03, 0, .03):
            for dy in (-.03, 0, .03):
                at = Vector((x / UNITS_PER_METRE + dx, -y / UNITS_PER_METRE + dy, z / UNITS_PER_METRE + .03))
                hit, spot, _, face = static.ray_cast(at, Vector((0, 0, -1)), distance=.08)
                if not hit:
                    continue
                poly = mesh.polygons[face]
                weights = poly_3d_calc([mesh.vertices[v].co for v in poly.vertices], spot)
                u = sum((uv[l].uv * k for l, k in zip(poly.loop_indices, weights)), Vector((0, 0)))
                found.append(light[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w))])
        out.append([round(float(c), 3) for c in np.median(found, axis=0)] if found else (out[-1] if out else [0, 0, 0]))
    return out


GROUND_CELL, GROUND_SIZE = .025, (8.4, 6.4)      # as groundMap in src/garage/ground-light.ts


def ground_light(static, path):
    """A small map of the baked light for the things that move: a pixel every 2.5 cm, in the lightmap's own scale. Its top
    half is what lies lower than 32 cm, the floor and what stands on it; its bottom half is the topmost surface, for the
    bench and the planks up to it. Cars take their light from it (src/garage/ground-light.ts)."""
    light = load_light(os.path.join(OUT, "garage-lightmap.webp"))
    h, w = light.shape[:2]
    mesh = static.data
    uv = mesh.uv_layers["Lightmap"].data
    wide, deep = (round(size / GROUND_CELL) for size in GROUND_SIZE)
    maps = []
    for top in (.32, 1.1):
        out = np.full((deep, wide, 3), np.nan)
        for row in range(deep):
            for column in range(wide):
                x, y = (column + .5) * GROUND_CELL - GROUND_SIZE[0] / 2, GROUND_SIZE[1] / 2 - (row + .5) * GROUND_CELL
                hit, spot, normal, face = static.ray_cast(Vector((x, y, top)), Vector((0, 0, -1)), distance=top + .1)
                if not hit or normal.z < .8:
                    continue
                poly = mesh.polygons[face]
                weights = poly_3d_calc([mesh.vertices[v].co for v in poly.vertices], spot)
                u = sum((uv[l].uv * k for l, k in zip(poly.loop_indices, weights)), Vector((0, 0)))
                out[row, column] = light[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w))]
        # Edges and slopes too steep to stand on take the light of their neighbours.
        while np.isnan(out).any():
            near = np.stack([np.roll(out, shift, axis) for axis in (0, 1) for shift in (-1, 1)])
            count = (~np.isnan(near[..., 0])).sum(0)
            fill = np.isnan(out[..., 0]) & (count > 0)
            out[fill] = np.nansum(near, 0)[fill] / count[fill][:, None]
        maps.append(out)
    save_light(path, np.concatenate(maps))


def lightmap_layout(mesh):
    """A fingerprint of where every face sits in the shed and in the lightmap."""
    at, uv = np.empty(len(mesh.vertices) * 3, np.float32), np.empty(len(mesh.loops) * 2, np.float32)
    mesh.vertices.foreach_get("co", at)
    mesh.uv_layers["Lightmap"].data.foreach_get("uv", uv)
    return hashlib.sha256(np.rint(at * 1e4).astype(np.int32).tobytes() + np.rint(uv * 1e5).astype(np.int32).tobytes()).hexdigest()[:12]


def write_track(track, light=None):
    path = os.path.join(OUT, "garage-track.json")
    if light is None and os.path.exists(path):
        # No bake this time: the light is still right as long as the course has not changed.
        with open(path) as f:
            old = json.load(f)
        if old["points"] == track["points"]:
            light = old.get("light")
        track["lightmap"].setdefault("layout", old["lightmap"].get("layout"))
    if light:
        track["light"], track["lightEvery"] = light, LIGHT_EVERY
    with open(path, "w") as f:
        json.dump(track, f, separators=(",", ":"))


def save_webp(path, rgba):
    """Write 8-bit RGBA as lossless WebP (quality 100), a third smaller than the best PNG of a lightmap."""
    h, w, _ = rgba.shape
    image = bpy.data.images.new("_webp", w, h, alpha=True)
    image.colorspace_settings.is_data = True
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(np.rint(np.clip(rgba, 0, 1) * 255).astype(np.float32)[::-1].ravel() / 255)
    image.file_format = "WEBP"
    image.filepath_raw = path
    image.save(quality=100)
    bpy.data.images.remove(image)


# ---------------------------------------------------------------- renders
def render_env(path):
    """The shed all round, for reflections: full brightness, with tube lights that nothing else sees."""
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
    settings = scene.render.image_settings
    # Tubes only reflections see. The game's camera looks down 20 degrees off vertical, so level paint mirrors the
    # ceiling 20 degrees the other way; these run either side of that spot, and slide over the car as it turns.
    glow = bpy.data.materials.new("_Tube")
    glow.use_nodes = True
    glow.node_tree.nodes.clear()
    emit, out = glow.node_tree.nodes.new("ShaderNodeEmission"), glow.node_tree.nodes.new("ShaderNodeOutputMaterial")
    emit.inputs["Color"].default_value, emit.inputs["Strength"].default_value = (.95, .97, 1, 1), 45
    glow.node_tree.links.new(emit.outputs[0], out.inputs["Surface"])
    tubes = []
    for y in (-.75, 1.35):
        mesh = bpy.data.meshes.new("_Tube")
        x0, x1, z = -2.6, 2.0, 2.30
        mesh.from_pydata([(x0, y - .045, z), (x1, y - .045, z), (x1, y + .045, z), (x0, y + .045, z)], [], [(0, 1, 2, 3)])
        mesh.materials.append(glow)
        tube = bpy.data.objects.new("_Tube", mesh)
        tube.visible_diffuse = tube.visible_glossy = tube.visible_shadow = False
        scene.collection.objects.link(tube)
        tubes.append(tube)
    # Kept at full brightness (RGBM, like the lightmap): lamps many times brighter than white are what make
    # paint, glass and metal glint, and an ordinary picture cuts them all off at white.
    raw = os.path.join(tempfile.gettempdir(), "garage-env.exr")
    settings.file_format, settings.color_depth = "OPEN_EXR", "16"
    scene.render.filepath = raw
    print("Rendering the cars' panorama…", flush=True)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(raw, check_existing=False)
    w, h = image.size
    pixels = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    os.remove(raw)
    settings.file_format, settings.color_depth = "PNG", "8"
    save_rgbm(path, pixels.reshape(h, w, 4)[::-1, :, :3])
    for o in (cam, *tubes):
        bpy.data.objects.remove(o)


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
    slim_glb(path, fixed=True)


def drop_unseen(doc, views):
    """Leave out the triangles that face away from the game's camera wherever it can be, and the corners only they used."""
    ways = seen_from()[:, (0, 2, 1)] * (1, 1, -1)           # glTF axes: Y up
    kinds = {5123: "<u2", 5125: "<u4"}
    before = after = 0
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            corners, index = doc["accessors"][prim["attributes"]["POSITION"]], doc["accessors"][prim["indices"]]
            points = np.frombuffer(views[corners["bufferView"]], "<f4").reshape(-1, 3)
            tris = np.frombuffer(views[index["bufferView"]], kinds[index["componentType"]]).reshape(-1, 3)
            a, b, c = (points[tris[:, k]].astype(np.float64) for k in range(3))
            normal = np.cross(b - a, c - a)
            normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-20)
            kept = tris[(normal @ ways.T).max(axis=1) > UNSEEN]
            before, after = before + len(tris), after + len(kept)
            used, renumbered = np.unique(kept, return_inverse=True)
            index["componentType"] = 5123 if len(used) < 65535 else 5125
            index["count"] = kept.size
            views[index["bufferView"]] = renumbered.reshape(-1).astype(kinds[index["componentType"]]).tobytes()
            for accessor in (doc["accessors"][k] for k in prim["attributes"].values()):
                view = accessor["bufferView"]
                views[view] = np.frombuffer(views[view], np.uint8).reshape(accessor["count"], -1)[used].tobytes()
                accessor["count"] = len(used)
    print(f"Faces the camera never sees left out: {before - after} of {before}")


def pack_positions(doc, views):
    """Positions as 16-bit steps of a cube round the whole room, about an eighth of a millimetre each. The scene's one node
    carries the cube's place and size."""
    corners = [doc["accessors"][p["attributes"]["POSITION"]] for m in doc["meshes"] for p in m["primitives"]]
    points = [np.frombuffer(views[a["bufferView"]], "<f4").reshape(-1, 3).astype(np.float64) for a in corners]
    low = np.min([p.min(axis=0) for p in points], axis=0)
    size = float(np.max([p.max(axis=0) for p in points] - low))
    for accessor, p in zip(corners, points):
        packed = np.zeros((len(p), 4), "<u2")
        packed[:, :3] = np.round((p - low) / size * 65535)
        views[accessor["bufferView"]] = packed.tobytes()
        doc["bufferViews"][accessor["bufferView"]]["byteStride"] = 8
        accessor.update(componentType=5123, normalized=True, min=packed[:, :3].min(axis=0).tolist(), max=packed[:, :3].max(axis=0).tolist())
    (node,) = doc["nodes"]
    node.update(translation=low.tolist(), scale=[size] * 3)
    print(f"Positions packed to {size / 65535 * 1000:.2f} mm")


def slim_glb(path, fixed=False):
    """Store surface directions as bytes and lightmap positions as 16-bit numbers instead of full floats
    (KHR_mesh_quantization): nearly a third off the geometry, with no visible difference. `fixed`: a scene that never
    moves in front of the camera, so what is never seen goes, and its positions are packed too."""
    with open(path, "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length])
    blob = data[20 + length + 8:]
    views = [bytes(blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in doc["bufferViews"]]
    if fixed:
        drop_unseen(doc, views)
        pack_positions(doc, views)
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            for name in ("NORMAL", "TEXCOORD_1"):
                accessor = doc["accessors"][prim["attributes"][name]] if name in prim["attributes"] else None
                if accessor is None or accessor["componentType"] != 5126:
                    continue
                assert not accessor.get("byteOffset") and "byteStride" not in doc["bufferViews"][accessor["bufferView"]]
                wide = 3 if name == "NORMAL" else 2
                values = np.frombuffer(views[accessor["bufferView"]], dtype="<f4").reshape(-1, wide)
                if name == "NORMAL":
                    packed = np.zeros((len(values), 4), dtype=np.int8)      # the fourth byte is padding
                    packed[:, :3] = np.round(np.clip(values, -1, 1) * 127)
                    accessor["componentType"] = 5120
                else:
                    if values.min() < 0 or values.max() > 1:
                        continue
                    packed = np.round(values * 65535).astype("<u2")
                    accessor["componentType"] = 5123
                accessor["normalized"] = True
                accessor.pop("min", None)
                accessor.pop("max", None)
                views[accessor["bufferView"]] = packed.tobytes()
                doc["bufferViews"][accessor["bufferView"]]["byteStride"] = 4
    out = bytearray()
    for view, raw in zip(doc["bufferViews"], views):
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(raw)
        out += raw
    out += b"\0" * (-len(out) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted(set(doc.get(key, [])) | {"KHR_mesh_quantization"})
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))


def export_loose(path):
    """Movable props: one node each, at the origin with no rotation. The game moves them."""
    objs = [o for c in ("Loose", "Spinner", "Pedal", "Gym") if c in bpy.data.collections
            for o in bpy.data.collections[c].objects if o.type == "MESH"]
    saved = [(o, o.location.copy(), o.rotation_euler.copy()) for o in objs]
    for o in objs:
        box_project(o)
        if "Unrolled" in o.data.uv_layers:              # only wanted for the baked light
            o.data.uv_layers.remove(o.data.uv_layers["Unrolled"])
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
    if CAR_ENV_ONLY:
        bpy.context.scene.render.engine = "CYCLES"
        render_env(os.path.join(OUT, "garage-car-env.webp"))
        print("Exported the cars' reflections to", OUT)
        return
    track = track_json()
    write_track(track)
    print(f"Track: {len(track['points'])} points, {len(track['colliders'])} colliders, "
          f"{sum(len(g['tris']) // 9 for g in track['surfaces'])} surface triangles, {len(track['loose'])} loose props")
    export_loose(os.path.join(OUT, "garage-loose.glb"))
    if DATA_ONLY:
        print("Exported gameplay data to", OUT)
        return

    static, work = joined_static()
    loose = bpy.data.collections["Loose"]
    try:
        if not NO_STILLS:
            render_env(os.path.join(OUT, "garage-car-env.webp"))
            render_reference(os.path.join(HERE, "renders", "reference.png"), track)
            render_overview(os.path.join(HERE, "renders", "overview.png"))
        # Loose props move in game, so they must not leave baked shadows behind.
        loose.hide_render = True
        for name in ("Spinner", "Pedal", "Gym"):
            if name in bpy.data.collections:
                bpy.data.collections[name].hide_render = True
        layout = lightmap_layout(static.data)
        if KEEP_LIGHT:
            if layout != track["lightmap"].get("layout"):
                raise SystemExit("A shape has changed since the last bake, so the old light no longer fits. Export without --keep-light.")
            export_glb(static, os.path.join(OUT, "garage-shed.glb"))
            return
        track["lightmap"]["layout"] = layout
        light = bake_lightmap(static)
        print(f"Lightmap range: p50={np.percentile(light, 50):.3f} p99={np.percentile(light, 99):.3f} max={light.max():.3f}")
        save_light(os.path.join(OUT, "garage-lightmap.webp"), light)
        write_track(track, course_light(static, track["points"]))
        ground_light(static, os.path.join(OUT, "garage-ground.webp"))
        # The floor's own two pictures, which the game lays over the concrete (floor-look.ts).
        for name, quality in (("wear", 84), ("cracks", 94)):
            save_picture(os.path.join(OUT, f"garage-floor-{name}.webp"), os.path.join(HERE, "textures", f"floor-{name}.png"), quality)
        export_glb(static, os.path.join(OUT, "garage-shed.glb"))
    finally:
        loose.hide_render = False
        for name in ("Spinner", "Pedal", "Gym"):
            if name in bpy.data.collections:
                bpy.data.collections[name].hide_render = False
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
