"""Generate the starting Garage Shed scene as a .blend file.

Run once to create art/garage/garage-shed.blend:

    blender -b -P art/garage/build_garage_blend.py

After that, the .blend file is the source of truth. Open it in Blender, move
props, change lights and materials, then run export_garage.py to bake and
export. Re-running this script overwrites the .blend, so only do that to
start over.

Units: metres, Z up. The playable floor is the XY plane at Z = 0.
The game camera looks from +X / -Y, so walls only stand on the -X and +Y sides.

Collections (the "scene contract" export_garage.py reads):
  Visual     everything that is drawn in game and gets baked lighting
  BakeOnly   ceiling and near walls that bounce light during the bake but are
             not exported (they would block the game camera)
  Lights     Blender lights used for the bake
  Route      TrackCentre: a closed poly curve the car follows (with width)
  Collision  invisible boxes the cars bump into
  Markers    Start (position + heading) and Gate.* checkpoints in lap order
"""
import math
import os
import random
import sys

import bpy  # must come before bmesh when run as the bpy module
import bmesh
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(HERE, "textures")
BLEND_PATH = os.path.join(HERE, "garage-shed.blend")
ROAD_HALF_WIDTH = 0.17      # metres from centreline to rail face (93 game units, as Desk Drop)
RAIL_W, RAIL_H = 0.028, 0.022
random.seed(7)
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- textures
def periodic_noise(size, scale, aniso=(1.0, 1.0)):
    """Tileable fractal-ish noise in [-1, 1] by filtering white noise in frequency space."""
    white = rng.standard_normal((size, size))
    fy = np.fft.fftfreq(size)[:, None] * size / aniso[1]
    fx = np.fft.fftfreq(size)[None, :] * size / aniso[0]
    radius = np.sqrt(fx * fx + fy * fy) + 1e-6
    spectrum = np.fft.fft2(white) * np.exp(-(radius / scale) ** 2) / radius ** .9
    field = np.real(np.fft.ifft2(spectrum))
    field -= field.mean()
    return field / (np.abs(field).max() + 1e-9)


def save_png(name, rgb):
    os.makedirs(TEX_DIR, exist_ok=True)
    rgb = np.clip(rgb, 0, 1)
    h, w, _ = rgb.shape
    rgba = np.concatenate([rgb, np.ones((h, w, 1))], axis=2)
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    path = os.path.join(TEX_DIR, name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    img.filepath = bpy.path.relpath(path, start=HERE) if bpy.data.filepath else path
    return img


def tint(field, dark, light):
    t = (field[..., None] + 1) / 2
    return np.array(dark) * (1 - t) + np.array(light) * t


def make_textures():
    s = 512
    tex = {}
    # Concrete: broad mottling, fine grit, dark speckles, faint stains.
    broad, fine = periodic_noise(s, 6), periodic_noise(s, 90)
    speck = (rng.random((s, s)) > .992) * -.5
    stains = np.clip(periodic_noise(s, 3) * 2.2 - .9, 0, 1) * .22
    c = .5 + .16 * broad + .07 * fine + speck * .4 - stains
    yy, xx = np.mgrid[0:s, 0:s]
    joint = (np.minimum(xx, s - 1 - xx) < 2) | (np.minimum(yy, s - 1 - yy) < 2)   # saw-cut joints at the tile edge
    c = np.where(joint, c * .45, c)
    tex["concrete"] = save_png("concrete", tint(c * 2 - 1, (.30, .29, .27), (.66, .64, .60)))
    # Epoxy track paint: smooth with very fine flecks.
    tex["epoxy"] = save_png("epoxy", tint(.25 * periodic_noise(s, 120) + .1 * periodic_noise(s, 5), (.19, .27, .31), (.29, .38, .42)))
    # Timber: long grain along U with growth rings.
    g = periodic_noise(s, 30, aniso=(12, 1))
    u = np.linspace(0, 1, s, endpoint=False)[None, :]
    rings = np.sin((np.linspace(0, 1, s, endpoint=False)[:, None] * 18 + g * 1.6) * 2 * np.pi)
    w = .55 * rings * .5 + .35 * g + .15 * periodic_noise(s, 100)
    tex["timber"] = save_png("timber", tint(w + 0 * u, (.42, .27, .14), (.78, .58, .36)))
    # Pegboard: hardboard brown with a hole grid (16 x 16 per tile).
    peg = tint(.4 * periodic_noise(s, 60), (.45, .32, .2), (.6, .45, .3))
    yy, xx = np.mgrid[0:s, 0:s]
    holes = ((xx % 32 - 16) ** 2 + (yy % 32 - 16) ** 2) < 16
    peg[holes] = (.08, .06, .05)
    tex["pegboard"] = save_png("pegboard", peg)
    # Hazard tape: diagonal yellow/black stripes along U.
    stripes = ((xx + yy) % 128) < 64
    tape = np.where(stripes[..., None], (.93, .72, .08), (.06, .06, .06)).astype(float)
    tape *= (1 + .06 * periodic_noise(s, 80))[..., None]
    tex["hazard"] = save_png("hazard", tape)
    # Chequer for the start line.
    cheq = ((xx // 64 + yy // 64) % 2)[..., None] * np.array([.85, .85, .82]) + .06
    tex["chequer"] = save_png("chequer", cheq)
    # Cardboard with faint corrugation.
    card = tint(.3 * periodic_noise(s, 40) + .15 * np.sin(xx / s * 2 * np.pi * 40), (.48, .34, .2), (.66, .5, .32))
    tex["cardboard"] = save_png("cardboard", card)
    # Rubber.
    tex["rubber"] = save_png("rubber", tint(periodic_noise(s, 140), (.035, .035, .04), (.09, .09, .1)))
    # Scuffed painted metal (greyscale, tinted per material).
    tex["paint"] = save_png("painted-metal", tint(.35 * periodic_noise(s, 25) + .2 * periodic_noise(s, 150), (.78, .78, .78), (1, 1, 1)))
    # Plaster wall.
    tex["plaster"] = save_png("plaster", tint(.5 * periodic_noise(s, 10) + .3 * periodic_noise(s, 110), (.62, .6, .55), (.78, .76, .7)))
    return tex

# --------------------------------------------------------------- materials
MAT_TILE = {}   # material name -> texture tile size in metres (box projection)


def material(name, image=None, colour=(1, 1, 1), roughness=.6, metallic=0., tile=1.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if image is not None:
        texn = nodes.new("ShaderNodeTexImage")
        texn.image = image
        texn.location = (-500, 300)
        uv = nodes.new("ShaderNodeUVMap")
        uv.uv_map = "UVMap"
        uv.location = (-750, 300)
        links.new(uv.outputs["UV"], texn.inputs["Vector"])
        if colour != (1, 1, 1):
            mix = nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1
            mix.inputs[7].default_value = (*colour, 1)
            links.new(texn.outputs["Color"], mix.inputs[6])
            links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            links.new(texn.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*colour, 1)
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission[0], 1)
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    MAT_TILE[name] = tile
    return mat

# ---------------------------------------------------------------- geometry
def collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link(obj, col):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def new_object(name, bm, mat, col):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def box(name, centre, size, mat, col, rot_z=0.0, bevel=0.0, keep=None):
    """keep: optional set of face directions to keep, e.g. {'+Z'} for a floor.
    Faces nobody can see waste lightmap space, so walls keep only their inner side."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if keep is not None:
        names = {(1, 0, 0): "+X", (-1, 0, 0): "-X", (0, 1, 0): "+Y", (0, -1, 0): "-Y", (0, 0, 1): "+Z", (0, 0, -1): "-Z"}
        drop = [f for f in bm.faces if names[tuple(round(c) for c in f.normal)] not in keep]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES", profile=.5)
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    obj.rotation_euler[2] = rot_z
    return obj


def cylinder(name, centre, radius, depth, mat, col, segments=32, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    obj.rotation_euler = rot
    for f in obj.data.polygons:
        f.use_smooth = len(f.vertices) == 4
    return obj


def torus(name, centre, major, minor, mat, col):
    bm = bmesh.new()
    rings, sides = 40, 16
    verts = []
    for i in range(rings):
        a = 2 * math.pi * i / rings
        row = []
        for j in range(sides):
            b = 2 * math.pi * j / sides
            r = major + minor * math.cos(b) * 1.0
            # Squared-off tyre profile.
            z = minor * .75 * max(-1, min(1, 1.35 * math.sin(b)))
            row.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        verts.append(row)
    for i in range(rings):
        for j in range(sides):
            bm.faces.new((verts[i][j], verts[(i + 1) % rings][j], verts[(i + 1) % rings][(j + 1) % sides], verts[i][(j + 1) % sides]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj

# ------------------------------------------------------------------ route
CONTROL = [(-2.0, -1.55), (0.0, -1.6), (1.7, -1.55), (2.42, -1.05), (2.5, -0.1), (2.38, .72), (1.85, 1.22),
           (1.2, 1.12), (.85, .5), (.35, -.12), (-.35, -.02), (-.65, .62), (-1.15, 1.18), (-1.95, 1.24),
           (-2.47, .62), (-2.52, -.4), (-2.45, -1.15)]


def catmull_rom(points, step=.04):
    pts = [Vector((x, y, 0)) for x, y in points]
    dense = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        for k in range(40):
            t = k / 40
            dense.append(.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    # Resample evenly by arc length.
    out, carry = [dense[0]], 0.0
    for a, b in zip(dense, dense[1:] + dense[:1]):
        seg = (b - a).length
        while carry + seg >= step:
            t = (step - carry) / seg
            a = a.lerp(b, t)
            seg = (b - a).length
            out.append(a.copy())
            carry = 0.0
        carry += seg
    if (out[-1] - out[0]).length < step * .5:
        out.pop()
    return out


def ribbon(name, centre, left, right, z, mat, col, u_tile, closed=True):
    """Flat strip between two lateral offsets from the centreline, UV u along length."""
    bm = bmesh.new()
    n = len(centre)
    uvs = []
    rows, dist = [], 0.0
    for i in range(n + (1 if closed else 0)):
        p = centre[i % n]
        q = centre[(i + 1) % n] if i < n else centre[1]
        prev = centre[(i - 1) % n]
        tangent = (q - prev).normalized()
        normal = Vector((-tangent.y, tangent.x, 0))
        if i:
            dist += (centre[i % n] - centre[(i - 1) % n]).length
        rows.append((bm.verts.new(p + normal * left + Vector((0, 0, z))), bm.verts.new(p + normal * right + Vector((0, 0, z))), dist))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for (a, b, d0), (c, e, d1) in zip(rows, rows[1:]):
        f = bm.faces.new((a, b, e, c))
        for loop, uv in zip(f.loops, ((d0 / u_tile, 0), (d0 / u_tile, 1), (d1 / u_tile, 1), (d1 / u_tile, 0))):
            loop[uv_layer].uv = uv
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    obj = new_object(name, bm, mat, col)
    obj["custom_uv"] = True
    return obj


def rail(name, centre, offset, mat, col):
    """Timber batten: a rectangular tube along the centreline at a lateral offset."""
    bm = bmesh.new()
    n = len(centre)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    profile = [(0, 0), (0, RAIL_H), (RAIL_W, RAIL_H), (RAIL_W, 0)]
    side = 1 if offset > 0 else -1
    rings, dist = [], 0.0
    for i in range(n + 1):
        p = centre[i % n]
        tangent = (centre[(i + 1) % n] - centre[(i - 1) % n]).normalized()
        normal = Vector((-tangent.y, tangent.x, 0))
        if i:
            dist += (centre[i % n] - centre[i - 1]).length
        ring = [bm.verts.new(p + normal * (offset + side * w) + Vector((0, 0, h))) for w, h in profile]
        rings.append((ring, dist))
    for (r0, d0), (r1, d1) in zip(rings, rings[1:]):
        for j in range(3):
            f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
            for loop, uv in zip(f.loops, ((d0 / .5, j / 3), (d1 / .5, j / 3), (d1 / .5, (j + 1) / 3), (d0 / .5, (j + 1) / 3))):
                loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_object(name, bm, mat, col)
    obj["custom_uv"] = True
    return obj


def route_curve(points, col):
    curve = bpy.data.curves.new("TrackCentre", "CURVE")
    curve.dimensions = "3D"
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for sp, p in zip(spline.points, points):
        sp.co = (p.x, p.y, 0.002, 1)
    spline.use_cyclic_u = True
    obj = bpy.data.objects.new("TrackCentre", curve)
    obj["half_width"] = ROAD_HALF_WIDTH
    col.objects.link(obj)
    return obj

# ------------------------------------------------------------------ scene
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    tex = make_textures()

    visual, bake_only, lights, route_col, collide, markers = (collection(n) for n in
        ("Visual", "BakeOnly", "Lights", "Route", "Collision", "Markers"))
    collide.hide_render = True
    markers.hide_render = True
    route_col.hide_render = True

    m = {
        "concrete": material("Concrete floor", tex["concrete"], roughness=.82, tile=1.2),
        "epoxy": material("Track epoxy", tex["epoxy"], roughness=.35, tile=.8),
        "hazard": material("Hazard tape", tex["hazard"], roughness=.5),
        "chequer": material("Start chequer", tex["chequer"], roughness=.5),
        "timber": material("Pine batten", tex["timber"], roughness=.62, tile=.6),
        "bench": material("Workbench timber", tex["timber"], colour=(.85, .72, .58), roughness=.58, tile=.9),
        "peg": material("Pegboard", tex["pegboard"], roughness=.8, tile=.5),
        "plaster": material("Shed wall", tex["plaster"], roughness=.9, tile=1.6),
        "red": material("Tool chest red", tex["paint"], colour=(.62, .05, .04), roughness=.32, tile=.5),
        "steel": material("Brushed steel", tex["paint"], colour=(.62, .63, .64), roughness=.3, metallic=1, tile=.4),
        "drum": material("Oil drum blue", tex["paint"], colour=(.05, .17, .45), roughness=.38, tile=.6),
        "rubber": material("Tyre rubber", tex["rubber"], roughness=.9, tile=.3),
        "card": material("Cardboard", tex["cardboard"], roughness=.85, tile=.6),
        "can_g": material("Paint tin green", tex["paint"], colour=(.1, .38, .18), roughness=.35, tile=.3),
        "can_w": material("Paint tin white", tex["paint"], colour=(.85, .84, .8), roughness=.35, tile=.3),
        "can_o": material("Paint tin orange", tex["paint"], colour=(.85, .35, .05), roughness=.35, tile=.3),
        "jerry": material("Jerry can red", tex["paint"], colour=(.55, .06, .04), roughness=.45, tile=.4),
        "black": material("Black plastic", None, (.03, .03, .03), roughness=.55),
        "yellow": material("Tool handle yellow", None, (.85, .62, .05), roughness=.45),
        "glass": material("Window frame", None, (.85, .85, .82), roughness=.5),
        "sky": material("Daylight outside", None, (.7, .85, 1), emission=((.75, .86, 1), 3.0)),
    }

    # Floor, walls (back = +Y, left = -X), skirting.
    box("Floor", (0, 0, -.025), (6.4, 4.9, .05), m["concrete"], visual, keep={"+Z"})
    box("BackWall", (0, 2.3, 1.2), (6.4, .1, 2.4), m["plaster"], visual, keep={"-Y"})
    # Left wall with a window hole between y=-.6..1.0, z=.9..1.9.
    box("LeftWall.low", (-3.05, 0, .45), (.1, 4.9, .9), m["plaster"], visual, keep={"+X", "+Z"})
    box("LeftWall.high", (-3.05, 0, 2.15), (.1, 4.9, .5), m["plaster"], visual, keep={"+X", "-Z"})
    box("LeftWall.front", (-3.05, -1.625, 1.4), (.1, 1.65, 1.0), m["plaster"], visual, keep={"+X", "+Y"})
    box("LeftWall.back", (-3.05, 1.7, 1.4), (.1, 1.4, 1.0), m["plaster"], visual, keep={"+X", "-Y"})
    for y in (-.6, .2, 1.0):
        box(f"WindowMullion.{y}", (-3.03, y, 1.4), (.06, .05, 1.0), m["glass"], visual)
    box("WindowSill", (-2.98, .2, .89), (.14, 1.7, .04), m["glass"], visual)
    box("WindowHead", (-3.03, .2, 1.9), (.06, 1.6, .05), m["glass"], visual)
    sky = box("OutsideSky", (-3.9, .2, 1.4), (.02, 4, 3), m["sky"], bake_only)
    sky.visible_shadow = False   # glows through the window without blocking the sun
    # Bounce-only enclosure on the camera side; hidden from preview cameras.
    for wall in (box("Ceiling", (0, 0, 2.45), (6.4, 4.9, .1), m["plaster"], bake_only, keep={"-Z"}),
                 box("FrontWall", (0, -2.5, 1.2), (6.4, .1, 2.4), m["plaster"], bake_only, keep={"+Y"}),
                 box("RightWall", (3.25, 0, 1.2), (.1, 4.9, 2.4), m["plaster"], bake_only, keep={"-X"})):
        wall["hide_from_camera"] = True

    # Workbench and pegboard along the back wall.
    box("Bench.top", (.4, 1.95, .86), (2.6, .62, .05), m["bench"], visual, bevel=.004)
    for x in (-.8, 1.6):
        for y in (1.7, 2.2):
            box(f"Bench.leg.{x}.{y}", (x, y, .42), (.07, .07, .84), m["bench"], visual)
    box("Bench.shelf", (.4, 1.95, .2), (2.5, .58, .03), m["bench"], visual)
    box("Pegboard", (.4, 2.24, 1.45), (2.4, .02, 1.0), m["peg"], visual, keep={"-Y", "+Z", "-X", "+X", "-Z"})
    box("Vice.body", (1.45, 1.75, .95), (.16, .2, .12), m["steel"], visual, bevel=.01)
    for i, (x, h) in enumerate(((-.5, .26), (-.3, .3), (-.1, .22), (.15, .34))):
        box(f"Tool.{i}", (x, 2.2, 1.6 - h / 2), (.03, .02, h), m["steel"] if i % 2 else m["yellow"], visual)
    box("Hammer.head", (.5, 2.2, 1.7), (.12, .03, .04), m["steel"], visual)
    box("Hammer.handle", (.5, 2.2, 1.56), (.025, .025, .26), m["timber"], visual)
    for i, x in enumerate((-.6, -.25, .1)):
        cylinder(f"BenchJar.{i}", (x, 1.95, .95), .05, .13, m["can_w"] if i != 1 else m["can_o"], visual)
    box("BenchBox", (.9, 2.0, .97), (.38, .3, .18), m["card"], visual)

    # Tool chest (right back corner, outside the track).
    box("ToolChest", (2.65, 1.85, .45), (.6, .45, .9), m["red"], visual, bevel=.012)
    for i in range(5):
        z = .12 + i * .17
        box(f"ToolChest.handle.{i}", (2.65, 1.615, z + .07), (.4, .02, .02), m["steel"], visual)
    for x in (2.4, 2.9):
        cylinder(f"ToolChest.wheel.{x}", (x, 1.65, .04), .04, .04, m["black"], visual, rot=(0, math.pi / 2, 0))

    # Oil drum by the window corner, broom against the wall.
    cylinder("OilDrum", (-2.62, 1.82, .44), .29, .88, m["drum"], visual, segments=40)
    for z in (.3, .6):
        cylinder(f"OilDrum.rib.{z}", (-2.62, 1.82, z), .297, .02, m["drum"], visual, segments=40)
    box("Broom.handle", (-1.55, 2.18, .7), (.025, .025, 1.4), m["timber"], visual, rot_z=0).rotation_euler[1] = .12
    box("Broom.head", (-1.63, 2.12, .04), (.3, .07, .07), m["black"], visual)

    # In-field props: tyre stack inside the hairpin, paint tins, boxes, jerry can.
    for i in range(3):
        torus(f"Tyre.{i}", (1.72, .5, .085 + i * .17), .2, .085, m["rubber"], visual)
    box("Collide.Tyres", (1.72, .5, .25), (.58, .58, .5), None, collide)
    tins = [((.05, -.85), .085, m["can_g"]), ((.25, -.95), .085, m["can_w"]), ((.12, -.68), .07, m["can_o"]),
            ((-.15, -.8), .07, m["can_w"]), ((.35, -.75), .06, m["can_g"])]
    for i, ((x, y), r, mat) in enumerate(tins):
        h = r * 2.1
        cylinder(f"Tin.{i}", (x, y, h / 2), r, h, mat, visual)
        cylinder(f"Tin.lid.{i}", (x, y, h + .004), r * .96, .008, m["steel"], visual)
    box("Collide.Tins", (.1, -.82, .1), (.62, .45, .2), None, collide)
    box("Crate.a", (-1.6, -.35, .17), (.55, .42, .34), m["card"], visual, rot_z=.18)
    box("Crate.b", (-1.55, -.3, .44), (.4, .34, .22), m["card"], visual, rot_z=-.1)
    box("Collide.Crates", (-1.6, -.35, .2), (.6, .48, .4), None, collide, rot_z=.18)
    box("JerryCan", (-1.3, .42, .17), (.16, .34, .34), m["jerry"], visual, rot_z=.5, bevel=.02)
    box("JerryCan.cap", (-1.32, .5, .37), (.04, .04, .05), m["yellow"], visual, rot_z=.5)
    box("Collide.JerryCan", (-1.3, .42, .17), (.2, .38, .34), None, collide, rot_z=.5)
    cylinder("CableReel", (2.7, -1.95, .09), .17, .18, m["yellow"], visual, rot=(math.pi / 2, 0, .3))
    cylinder("Bucket", (-2.6, -1.9, .14), .14, .28, m["black"], visual)

    # The track: epoxy road, hazard tape edges, timber rails, chequered start.
    centre = catmull_rom(CONTROL)
    ribbon("Track.road", centre, -ROAD_HALF_WIDTH - .01, ROAD_HALF_WIDTH + .01, .0015, m["epoxy"], visual, .8)
    ribbon("Track.tape.L", centre, ROAD_HALF_WIDTH - .035, ROAD_HALF_WIDTH - .005, .0025, m["hazard"], visual, .12)
    ribbon("Track.tape.R", centre, -ROAD_HALF_WIDTH + .005, -ROAD_HALF_WIDTH + .035, .0025, m["hazard"], visual, .12)
    rail("Track.rail.L", centre, ROAD_HALF_WIDTH, m["timber"], visual)
    rail("Track.rail.R", centre, -ROAD_HALF_WIDTH, m["timber"], visual)
    start = centre[0]
    heading = math.atan2(centre[1].y - start.y, centre[1].x - start.x)
    sl = box("Track.startLine", (start.x + .25 * math.cos(heading), start.y + .25 * math.sin(heading), .003),
             (.09, ROAD_HALF_WIDTH * 2 - .06, .002), m["chequer"], visual, rot_z=heading)
    route_curve(centre, route_col)

    def empty(name, location, heading_rad=0.0):
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = .3
        e.location = location
        e.rotation_euler = (0, math.pi / 2, heading_rad)
        e["heading"] = heading_rad
        markers.objects.link(e)
        return e
    empty("Start", (start.x, start.y, 0), heading)
    for i, frac in enumerate((.25, .5, .75)):
        p = centre[int(len(centre) * frac)]
        empty(f"Gate.{i + 1}", (p.x, p.y, 0))

    # Lights for the bake: low sun through the window, sky fill, a warm bench lamp,
    # and a weak ceiling bounce panel.
    def lamp(name, kind, location, rotation, energy, colour, size=None):
        data = bpy.data.lights.new(name, kind)
        data.energy = energy
        data.color = colour
        if size is not None:
            if kind == "AREA":
                data.size = size
            else:
                data.angle = size
        obj = bpy.data.objects.new(name, data)
        obj.location = location
        obj.rotation_euler = rotation
        lights.objects.link(obj)
        return obj
    lamp("Sun", "SUN", (-4, .4, 3), (math.radians(56), 0, math.radians(-100)), 5.5, (1, .86, .68), math.radians(1.2))
    lamp("WindowSky", "AREA", (-2.95, .2, 1.4), (0, math.radians(-90), 0), 40, (.72, .84, 1), 1.6)
    lamp("BenchLamp", "AREA", (.4, 1.85, 1.85), (0, 0, 0), 45, (1, .72, .45), .5)
    lamp("CeilingFill", "AREA", (.4, -.3, 2.38), (0, 0, 0), 14, (.95, .97, 1), 2.0)

    world = bpy.data.worlds.new("Shed")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (.02, .022, .025, 1)
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.view_settings.view_transform = "AgX"

    # Report route stats so layout edits can be sanity-checked.
    length = sum((centre[(i + 1) % len(centre)] - c).length for i, c in enumerate(centre))
    print(f"Route: {len(centre)} samples, {length:.2f} m")
    # Give every prop the same world-space UVs the exporter uses, so the
    # viewport in Blender matches the game.
    sys.path.insert(0, HERE)
    from export_garage import box_project
    for obj in visual.all_objects:
        box_project(obj)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print("Saved", BLEND_PATH)


if __name__ == "__main__":
    build()
