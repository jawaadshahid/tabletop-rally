"""Build the widebody coupe racer as art/garage/car/racer.blend and export it for the game.

Build (makes racer.blend only if it is missing, so hand edits are safe; --force rebuilds):
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/car/build_racer.py
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/car/build_racer.py -- --force

Export after editing racer.blend by hand (writes src/assets/garage/garage-car.glb):
    /Applications/Blender.app/Contents/MacOS/Blender -b art/garage/car/racer.blend -P art/garage/car/build_racer.py -- --export

Scale: the car is real-car size in Blender, 3.8 m long (1 Blender metre = 10 game units).
The Garage Shed's car is 38 x 20 units (same size as the other tracks' car: art/rally-car.mjs, src/car-bounds.ts), so keep the body
inside X -1.9..1.9 m and Y -1.0..1.0 m. +X is the nose, Z is up, the car's centre is at
the origin and the tyres touch Z = 0.

Materials the game relies on, by name:
  Paint   the player's colour: the game repaints it per car, so its colour here is a preview
  others  (Carbon, Glass, Tyre, Rim, Accent, Lamp, Tail lamp, Vent glow) keep their look in game
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
BLEND = os.path.join(HERE, "racer.blend")
GLB = os.path.join(REPO, "src", "assets", "garage", "garage-car.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TO_METRES = .1               # designed in game units, built in metres
AXLES = (-11.6, 11.0)        # same wheelbase as the rally cars
TYRE_R, TYRE_Y, TYRE_HW = 4.0, 8.2, 1.4
ARCH_R = 4.7


# ---------------------------------------------------------------- materials
def material(name, colour, roughness=.5, metallic=0., coat=0., emission=None):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    mat.diffuse_color = (*colour, 1)
    return mat


def materials():
    return {
        "paint": material("Paint", (.92, .92, .90), roughness=.25, coat=.5),
        "carbon": material("Carbon", (.022, .023, .026), roughness=.45),
        "glass": material("Glass", (.015, .022, .03), roughness=.06, metallic=.2),
        "tyre": material("Tyre", (.018, .018, .02), roughness=.85),
        "rim": material("Rim", (.80, .81, .83), roughness=.25, metallic=.7),
        "accent": material("Accent", (.85, .84, .80), roughness=.3, coat=.5),
        "lamp": material("Lamp", (1, 1, 1), roughness=.2, emission=(1, .97, .9)),
        "tail": material("Tail lamp", (.6, .02, .01), roughness=.2, emission=(.9, .04, .02)),
        "glow": material("Vent glow", (.05, .2, .8), roughness=.3, emission=(.1, .35, 1.0)),
    }


# ---------------------------------------------------------------- shapes
def lerp(a, b, t):
    return a + (b - a) * t


def sample(profile, x):
    """Linear interpolation of a station table [(x, a, b, ...), ...] at x."""
    if x <= profile[0][0]:
        return profile[0][1:]
    for a, b in zip(profile, profile[1:]):
        if x <= b[0]:
            t = (x - a[0]) / (b[0] - a[0])
            return tuple(lerp(p, q, t) for p, q in zip(a[1:], b[1:]))
    return profile[-1][1:]


def spow(v, p):
    return math.copysign(abs(v) ** p, v)


def ring(cy, hw, zb, zt, n, top=2.6, bottom=4.0, waist=.42):
    """Cross-section: a superellipse, rounder on top, flatter underneath."""
    zm = lerp(zb, zt, waist)
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        y = cy + hw * spow(c, 2 / (top if s >= 0 else bottom))
        z = zm + (zt - zm if s >= 0 else zm - zb) * spow(s, 2 / (top if s >= 0 else bottom))
        pts.append((y, z))
    return pts


def top_z(cy, hw, zb, zt, y, top=2.6, waist=.42):
    """Height of a ring's upper surface at y, for laying stripes and lamps on it."""
    zm = lerp(zb, zt, waist)
    u = min(1., abs(y - cy) / hw)
    return zm + (zt - zm) * (1 - u ** top) ** (1 / top)


def loft(name, stations, n, col, mats, assign, smooth=1):
    """Loft rings along X: stations = [(x, [(y, z), ...]), ...]. The ends close with a fan.
    assign(centre, normal) -> material key, decided on the base faces before subdivision."""
    bm = bmesh.new()
    seg, end = bm.faces.layers.int.new("segment"), bm.faces.layers.int.new("end")
    rings = [[bm.verts.new((x, y, z)) for y, z in pts] for x, pts in stations]
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))[seg] = k
    for r, x, tag in ((rings[0], stations[0][0], -1), (rings[-1], stations[-1][0], 1)):
        cy = sum(v.co.y for v in r) / n
        cz = sum(v.co.z for v in r) / n
        tip = bm.verts.new((x + .25 * tag, cy, cz))
        for k in range(n):
            f = bm.faces.new((r[k], r[(k + 1) % n], tip))
            f[seg], f[end] = k, tag
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Each face knows where it sits round the ring: s = sine of its angle (+1 top, -1 bottom),
    # c = cosine (+1 towards +Y), and end = -1 tail cap, 1 nose cap, 0 the sides.
    def where(c, nrm, f):
        a = 2 * math.pi * (f[seg] + .5) / n
        return assign(c, nrm, math.sin(a), math.cos(a), f[end])
    return finish(name, bm, col, mats, where, smooth)


def finish(name, bm, col, mats, assign, smooth=0, bevel=0.):
    keys = list(mats)
    me = bpy.data.meshes.new(name)
    for key in keys:
        me.materials.append(mats[key])
    for f in bm.faces:
        f.material_index = keys.index(assign(f.calc_center_median(), f.normal, f))
        f.smooth = smooth > 0
    bmesh.ops.scale(bm, vec=(TO_METRES,) * 3, verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    if smooth:
        mod = ob.modifiers.new("Smooth", "SUBSURF")
        mod.levels = mod.render_levels = smooth
    if bevel:
        mod = ob.modifiers.new("Bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel * TO_METRES, 2, "ANGLE"
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        mod2 = ob.modifiers.new("Normals", "WEIGHTED_NORMAL")
        mod2.keep_sharp = True
    return ob


def box(bm, x0, x1, y0, y1, z0, z1):
    vs = [bm.verts.new((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        bm.faces.new([vs[i] for i in f])
    return vs


def cylinder_y(bm, x, y0, y1, z, r, segments):
    """A capped cylinder along Y."""
    geom = bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=r, radius2=r, depth=abs(y1 - y0))
    vs = geom["verts"]
    bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
    bmesh.ops.translate(bm, verts=vs, vec=(x, (y0 + y1) / 2, z))
    return vs


# ---------------------------------------------------------------- the car
# Central body: x, half width, bottom, top. A coupe: long bonnet, short tail, a plain tub that
# the wide flares (below) stand out from.
TUB = [(-19.2, 5.8, 3.0, 6.6), (-18.0, 7.0, 2.4, 7.4), (-14, 7.4, 2.2, 7.6), (-9, 7.4, 2.2, 7.2),
       (-4, 7.3, 2.2, 7.0), (2, 7.3, 2.2, 7.0), (7, 7.2, 2.2, 6.9), (12, 7.0, 2.2, 6.6),
       (16, 6.4, 2.3, 5.8), (18.6, 5.6, 2.5, 4.9), (19.3, 4.4, 2.7, 4.2)]
# Widebody flares over the wheels, one per wheel pair end: x, half width, top. Each is centred
# on FENDER_Y and its underside lifts into an arch over the tyre.
FENDER_Y = 8.05
FENDER_REAR = [(-19.0, 1.4, 6.4), (-17.2, 1.9, 8.0), (-14.5, 1.95, 8.7), (-11.6, 1.95, 8.6),
               (-8.8, 1.9, 8.1), (-6.2, 1.6, 7.1), (-4.6, 1.1, 6.5)]
FENDER_FRONT = [(6.0, 1.1, 6.5), (8.0, 1.8, 7.7), (11.0, 1.95, 8.5), (14.0, 1.9, 8.2),
                (16.6, 1.7, 7.0), (18.5, 1.3, 5.6), (19.25, .9, 4.7)]
FENDER_BOTTOM = 2.6
# Greenhouse: x, half width, top. It sits on the body deck; the roof is painted, the rest glass.
CANOPY = [(-11, 3.4, 7.9), (-9, 5.2, 9.8), (-7, 5.6, 11.0), (-3, 5.7, 11.6),
          (0, 5.6, 11.4), (3, 5.0, 10.2), (5.5, 4.1, 8.6), (7.2, 3.0, 7.2)]
CANOPY_RING = dict(top=2.2, bottom=2.2, waist=.55)


def arch_z(x):
    d = min(abs(x - a) for a in AXLES)
    return TYRE_R + math.sqrt(ARCH_R ** 2 - d * d) if d < ARCH_R else 0.


def stations_for(profile, extra=()):
    xs = sorted({p[0] for p in profile} | {x for x in extra if profile[0][0] < x < profile[-1][0]})
    return xs


def surface_patch(bm, x0, x1, y0, y1, lift=.1, nx=8, ny=3):
    """A strip of faces laid on the top of the body (following its curve), for vents and stripes."""
    rows = []
    for i in range(nx + 1):
        x = lerp(x0, x1, i / nx)
        hw, zb, zt = sample(TUB, x)
        rows.append([bm.verts.new((x, lerp(y0, y1, j / ny), top_z(0, hw, zb, zt, lerp(y0, y1, j / ny)) + lift))
                     for j in range(ny + 1)])
    for a, b in zip(rows, rows[1:]):
        for j in range(ny):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))


def finish_patches(name, bm, col, mat_key, m, bevel=0.):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    return finish(name, bm, col, {mat_key: m[mat_key]}, lambda *_: mat_key)


def build_car(col, m):
    fender_xs = [a + d for a in AXLES for d in (-5.0, -4.2, -2.6, 0, 2.6, 4.2, 5.0)]

    # Body: player paint on top, carbon below the waist, a red lamp bar across the tail.
    def tub_mat(c, n, s, cs, end):
        if end == -1:
            return "tail" if s > .15 else "carbon"
        return "carbon" if s < -.35 else "paint"
    tub = [(x, ring(0, *sample(TUB, x), 16)) for x in stations_for(TUB, range(-17, 19, 3))]
    loft("Body", tub, 16, col, m, tub_mat)

    # Widebody flares: one over each tyre, outer face level with the car's 20-unit width.
    for side in (-1, 1):
        for end, profile in (("R", FENDER_REAR), ("F", FENDER_FRONT)):
            def fender_mat(c, n, s, cs, e, side=side, end=end):
                if e == -1:
                    return ("tail" if s > .1 else "carbon") if end == "R" else "carbon"
                if e == 1 and end == "R":
                    return "paint"
                if end == "F" and (e == 1 or c.x > 17.2) and s > -.1 and side * cs > -.3:
                    return "lamp"                                    # LED headlights
                if n.z < -.45:
                    return "carbon"                                  # arch liner
                if s < -.4:
                    return "carbon"                                  # sill
                return "paint"
            f = []
            for x in stations_for(profile, [x for x in fender_xs if profile[0][0] < x < profile[-1][0]]):
                hw, zt = sample(profile, x)
                zb = min(max(FENDER_BOTTOM, arch_z(x)), zt - .35)
                f.append((x, [(side * y, z) for y, z in ring(FENDER_Y, hw, zb, zt, 12, top=2.4, bottom=3.0, waist=.35)]))
            loft("Fender." + end + ("L" if side > 0 else "R"), f, 12, col, m, fender_mat)

    # Greenhouse with a painted roof and a glass sunroof.
    def canopy_mat(c, n, s, cs, end):
        if s > .45 and -9.4 < c.x < 4.4:
            return "paint"                                       # roof, with the windscreen and rear glass beyond it
        if abs(c.x + 5.0) < .6:
            return "paint"                                       # B pillar
        return "glass"
    canopy = []
    for x in stations_for(CANOPY, range(-10, 7, 2)):
        hw, zt = sample(CANOPY, x)
        deck = top_z(0, *sample(TUB, x), y=0)
        canopy.append((x, ring(0, hw, deck - 1.0, zt, 12, **CANOPY_RING)))
    loft("Canopy", canopy, 12, col, m, canopy_mat)
    bm = bmesh.new()
    rows = []
    for x in [lerp(-6.2, -1.8, i / 6) for i in range(7)]:
        hw, zt = sample(CANOPY, x)
        deck = top_z(0, *sample(TUB, x), y=0)
        zb = deck - 1.0
        rows.append([bm.verts.new((x, y, top_z(0, hw, zb, zt, y, top=2.2, waist=.55) + .09))
                     for y in (-2.2, -1.1, 0, 1.1, 2.2)])
    for a, b in zip(rows, rows[1:]):
        for j in range(4):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    finish_patches("Sunroof", bm, col, "glass", m)

    # Bonnet: a dark centre vent, and two side vents with a blue glowing insert.
    bm = bmesh.new()
    surface_patch(bm, 8.0, 14.5, -1.7, 1.7, lift=.12, nx=8, ny=4)
    for side in (-1, 1):
        surface_patch(bm, 9.2, 14.0, *sorted((side * 3.5, side * 5.0)), lift=.12, nx=8, ny=3)
    finish_patches("Vents", bm, col, "carbon", m)
    bm = bmesh.new()
    for side in (-1, 1):
        surface_patch(bm, 9.8, 13.4, *sorted((side * 3.9, side * 4.6)), lift=.2, nx=6, ny=2)
    finish_patches("Vents.glow", bm, col, "glow", m)
    bm = bmesh.new()
    for i in range(5):                                           # louvres across the centre vent
        x = 8.8 + i * 1.3
        surface_patch(bm, x, x + .45, -1.4, 1.4, lift=.22, nx=1, ny=3)
    finish_patches("Vents.louvres", bm, col, "accent", m)

    # Rear wing (carbon blade on struts, carbon end plates) and front splitter.
    bm = bmesh.new()
    vs = box(bm, -18.9, -15.1, -9.6, 9.6, 11.2, 11.65)
    bmesh.ops.rotate(bm, verts=vs, cent=(-17.0, 0, 11.4), matrix=Matrix.Rotation(math.radians(-7), 3, "Y"))
    for side in (-1, 1):
        box(bm, -17.6, -16.7, *sorted((side * 2.4, side * 2.9)), 7.0, 11.3)
        box(bm, -19.2, -14.9, *sorted((side * 9.55, side * 9.9)), 7.6, 12.2)   # end plates
    box(bm, 15.2, 19.4, -6.6, 6.6, 1.35, 1.85)                  # splitter
    box(bm, -19.3, -17.2, -5.2, 5.2, 1.6, 2.6)                  # diffuser
    finish("Aero", bm, col, {"carbon": m["carbon"]}, lambda *_: "carbon", bevel=.08)
    bm = bmesh.new()
    for side in (-1, 1):                                         # door mirrors
        box(bm, 3.2, 4.4, *sorted((side * 5.7, side * 6.8)), 7.5, 8.3)
    finish("Aero.paint", bm, col, {"paint": m["paint"]}, lambda *_: "paint", bevel=.12)

    # Wheels: wide tyres, a dark wheel face, five spokes and a hub.
    for ax in AXLES:
        for side in (-1, 1):
            tag = ("F" if ax > 0 else "R") + ("L" if side > 0 else "R")
            bm = bmesh.new()
            cylinder_y(bm, ax, side * (TYRE_Y - TYRE_HW), side * (TYRE_Y + TYRE_HW), TYRE_R, TYRE_R, 18)
            finish("Tyre." + tag, bm, col, {"tyre": m["tyre"]}, lambda *_: "tyre", bevel=.55)
            bm = bmesh.new()
            face = side * (TYRE_Y + TYRE_HW)
            cylinder_y(bm, ax, face - side * .2, face + side * .02, TYRE_R, 2.95, 20)
            finish("Wheel." + tag, bm, col, {"carbon": m["carbon"]}, lambda *_: "carbon")
            bm = bmesh.new()
            for k in range(5):
                a = 2 * math.pi * k / 5 + .3
                vs = box(bm, -.3, .3, 0, .14, .5, 2.85)
                bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Y"))
                bmesh.ops.translate(bm, verts=vs, vec=(ax, face + (.02 if side > 0 else -.16), TYRE_R))
            cylinder_y(bm, ax, face, face + side * .22, TYRE_R, .8, 12)
            finish("Rim." + tag, bm, col, {"rim": m["rim"]}, lambda *_: "rim")


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    col = bpy.data.collections.new("Racer")
    scene.collection.children.link(col)
    build_car(col, materials())
    # A ground plane and a light so the car looks right when the file is opened.
    stage = bpy.data.collections.new("Stage (not exported)")
    scene.collection.children.link(stage)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6)
    me = bpy.data.meshes.new("Floor")
    bm.to_mesh(me)
    floor = bpy.data.objects.new("Floor", me)
    floor.data.materials.append(material("Floor", (.35, .35, .36), roughness=.8))
    stage.objects.link(floor)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
    stage.objects.link(sun)
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = .6
    scene.world = world
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("Saved", BLEND)


def export():
    col = bpy.data.collections["Racer"]
    bpy.ops.object.select_all(action="DESELECT")
    for ob in col.all_objects:
        ob.select_set(True)
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_materials="EXPORT", export_lights=False, export_cameras=False)
    tris = 0
    deps = bpy.context.evaluated_depsgraph_get()
    for ob in col.all_objects:
        me = ob.evaluated_get(deps).to_mesh()
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
    print(f"Exported {GLB}: {tris} triangles")


if __name__ == "__main__":
    if "--export" not in ARGS:
        if os.path.exists(BLEND) and "--force" not in ARGS:
            print(f"{BLEND} exists; keeping it (pass -- --force to rebuild). Exporting it as it is.")
            bpy.ops.wm.open_mainfile(filepath=BLEND)
        else:
            build()
    export()
