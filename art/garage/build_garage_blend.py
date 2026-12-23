"""Generate the starting Garage Shed scene as a .blend file.

Run once to create art/garage/garage-shed.blend:

    blender -b -P art/garage/build_garage_blend.py

This script owns the layout: the room, the course, the driving surfaces, the
colliders, the lights and the markers. Re-running it overwrites garage-shed.blend.

The props live in art/garage/props.blend, one collection each ("Prop.Mower",
"Prop.Bike"...). garage-shed.blend links them in at their places, so you can
reshape, re-texture and add modifiers to any prop in props.blend and re-export,
without this script touching your work. The first run writes blockout versions
of the props into props.blend; later runs only add props that are missing from it.

Units: metres, Z up. The shed floor is the XY plane at Z = 0.
The game camera looks from +X / -Y, so walls only stand on the -X and +Y sides.

Collections (the "scene contract" export_garage.py reads):
  Visual     everything that is drawn in game and gets baked lighting
    Overhead   (inside Visual) things the car can drive under; the game fades
               them out while you are beneath them
  BakeOnly   ceiling and near walls that bounce light during the bake but are
             not exported (they would block the game camera)
  Lights     Blender lights used for the bake
  Route      TrackCentre: a closed 3D poly curve along the middle of the course
  Surfaces   faces the cars drive on (floor, bench, planks, scooter deck...),
             custom properties kind, grip and no_recover
  Collision  invisible boxes, and rail/wall curves, the cars bump into
  Loose      props the cars can push around (screws, nails, screwdriver, sponge)
  Spinner    the mower blade, one mesh the game spins (made from Prop.MowerBlade)
  Pedal      the pressure washer's foot pedal, one mesh the game presses
  Gym        the moving parts of the home gym: treadmill belt, kettlebell, the
             shop vacuum's warning lamp, the robot vacuum. Custom properties say
             how they move
  Markers    Start, Gate.* checkpoints in lap order, Shade.*, Overhead.*,
             NoRecover.* and Trigger.* zones
"""
import math
import os
import random
import sys

import bpy  # must come before bmesh when run as the bpy module
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.geometry import convex_hull_2d

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from surfaces import SURFACES as SURFACE_LOOKS, dress  # noqa: E402  (what each material looks like)

TEX_DIR = os.path.join(HERE, "textures")
BLEND_PATH = os.path.join(HERE, "garage-shed.blend")
PROPS_PATH = os.path.join(HERE, "props.blend")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ROAD_HALF_WIDTH = 0.17      # metres from centreline to rail face (93 game units, as Desk Drop)
RAIL_W, RAIL_H = 0.028, 0.022
random.seed(7)
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- textures
def periodic_noise(size, scale, aniso=(1.0, 1.0), gen=None):
    """Tileable fractal-ish noise in [-1, 1] by filtering white noise in frequency space."""
    white = (gen or rng).standard_normal((size, size))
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


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def blur(field, radius):
    """Tileable Gaussian blur (radius in pixels) through the FFT."""
    s = field.shape[0]
    f = np.fft.fftfreq(s)
    g = np.exp(-2 * (np.pi * radius) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(field) * g))


def make_textures():
    """The floor is painted by make_floor.py, every other surface by make_surface_textures.py, and surfaces.py wires them up."""
    return {"concrete": bpy.data.images.load(os.path.join(TEX_DIR, "concrete.png")),
            "epoxy": bpy.data.images.load(os.path.join(TEX_DIR, "epoxy.png"))}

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
    mat["tile"] = tile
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
    if not bevel and keep is None and min(size) >= .01:
        bevel = min(.0025, .12 * min(size))      # nothing real has a razor edge
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2 if bevel > .008 else 1, affect="EDGES", profile=.5)
        for f in bm.faces:
            f.smooth = True
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    obj.rotation_euler[2] = rot_z
    if bevel:
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL").keep_sharp = True      # flat sides, rounded edges
    return obj


def cylinder(name, centre, radius, depth, mat, col, segments=32, rot=(0, 0, 0)):
    """Round enough for the game's camera, whatever its size; `segments` only counts up to eight, for things that are
    meant to have corners. Its rims are softened, so they catch the light."""
    from spun import sides, unroll_walls
    if segments > 8:
        segments = sides(radius)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
    soft = min(.0022, .10 * depth, .12 * radius)
    if segments > 8 and radius > .018 and soft > .0004:
        rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(bm, geom=rims, offset=soft, segments=1, affect="EDGES")
    if segments > 8:
        unroll_walls(bm)
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    obj.rotation_euler = rot
    obj["axle"] = [0, 0, 0, 0, 0, 1]
    for f in obj.data.polygons:
        f.use_smooth = len(f.vertices) == 4 or segments > 8
    if segments > 8:
        obj.data.set_sharp_from_angle(angle=math.radians(50))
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

def tube(name, a, b, radius, mat, col, segments=16):
    """Cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    axis = b - a
    obj = cylinder(name, (a + b) / 2, radius, axis.length, mat, col, segments=segments)
    obj.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()
    return obj


def pipe(name, points, radius, mat, col, seg=None):
    """A bent bar or hose through the points, in one piece. `radius` is one number, or one per point."""
    from spun import START, layer_of, sides
    pts = [Vector(p) for p in points]
    radii = list(radius) if isinstance(radius, (list, tuple)) else [radius] * len(pts)
    seg = seg or sides(max(radii))
    bm, rings, side = bmesh.new(), [], None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.orthogonal().normalized() if side is None else (side - t * side.dot(t)).normalized()
        up = t.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(w) + up * math.sin(w)) * radii[i]) for w in (2 * math.pi * k / seg for k in range(seg))])
    flat, far, around = layer_of(bm), START, 2 * math.pi * sum(radii) / len(radii) / seg
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        near, far = far, far + max(1e-5, (pts[i + 1] - pts[i]).length)
        for k in range(seg):
            f = bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
            f.smooth = True
            for l, (turned_, along) in zip(f.loops, ((k, near), (k + 1, near), (k + 1, far), (k, far))):
                l[flat].uv = (START + turned_ * around, along)
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_object(name, bm, mat, col)
    obj.data.set_sharp_from_angle(angle=math.radians(60))
    if all((q - pts[0]).cross(pts[-1] - pts[0]).length < 1e-5 for q in pts):
        obj["axle"] = [*pts[0], *(pts[-1] - pts[0]).normalized()]
    return obj


def bend(points, n=6):
    """The same points joined by a smooth curve (Catmull-Rom), n steps between each pair."""
    p = [Vector(q) for q in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
           for a, b, c, d in zip(p, p[1:], p[2:], p[3:]) for t in (k / n for k in range(n))]
    return out + [p[-2]]


def tyre(name, centre, outer, inner, width, mat, col, rot=(0, 0, 0), segments=48, hollow=False):
    """Car or bike tyre, axis along local Z. Car tyres have real tread (tyres.py); the others are a rounded ring."""
    if outer > .13:
        from tyres import tyre_bmesh
        obj = new_object(name, tyre_bmesh(outer, inner, width, hollow), mat, col)
        obj["custom_uv"] = True
        obj.data.set_sharp_from_angle(angle=math.radians(42))
        obj.location, obj.rotation_euler = centre, rot
        return obj
    bm = bmesh.new()
    mid, half_r, half_w = (outer + inner) / 2, (outer - inner) / 2, width / 2
    profile = []
    for k in range(16):
        a = 2 * math.pi * k / 16
        c, s = math.cos(a), math.sin(a)
        # Squircle: flat tread and sidewalls with rounded shoulders.
        profile.append((mid + half_r * math.copysign(abs(c) ** .45, c), half_w * math.copysign(abs(s) ** .45, s)))
    rings = []
    for i in range(segments):
        t = 2 * math.pi * i / segments
        rings.append([bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for r, z in profile])
    for i in range(segments):
        for j in range(16):
            bm.faces.new((rings[i][j], rings[(i + 1) % segments][j], rings[(i + 1) % segments][(j + 1) % 16], rings[i][(j + 1) % 16]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    obj.rotation_euler = rot
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj


def gutter(name, a, b, cut, m, visual, surfaces, collide):
    """A half-round rain gutter from a to b that cars drive down. Its first end is cut along x or y (`cut` names the
    direction that stays constant), so it meets the edge it hangs from. Low walls keep the cars in; between them the
    curved sides are drivable, and the game lets a car slide back down them (kind "gutter")."""
    a, b = Vector(a), Vector(b)
    length = (b - a).xy.length
    d = Vector(((b.x - a.x) / length, (b.y - a.y) / length))
    n = Vector((-d.y, d.x))
    half, deep = GUTTER["half"], GUTTER["deep"]
    height = lambda o: deep * (1 - math.sqrt(max(0, 1 - (o / half) ** 2)))
    skew = lambda o: -o * (n.y / d.y if cut == "y" else n.x / d.x)

    def at(s, o, h=0.0):
        s1 = s + max(0, 1 - s / .3) * skew(o)
        p = a.xy + d * s1 + n * o
        return Vector((p.x, p.y, a.z + (b.z - a.z) * s / length + h))

    count = round(length / .06)
    along = [length * k / count for k in range(count + 1)]
    lanes = [half * k for k in (-.90, -.72, -.5, -.25, 0, .25, .5, .72, .90)]
    surface_mesh(f"Gutter.{name}", [[at(s0, o0, height(o0)), at(s1, o0, height(o0)), at(s1, o1, height(o1)), at(s0, o1, height(o1))]
                                    for s0, s1 in zip(along, along[1:]) for o0, o1 in zip(lanes, lanes[1:])], surfaces, kind="gutter")
    # What is seen: a rolled sheet with a bead along both rims.
    bm = bmesh.new()
    turns = [math.pi * k / 20 for k in range(21)]
    inner = [(-half * math.cos(t), deep * (1 - math.sin(t))) for t in turns]
    outer = [(-(half + .003) * math.cos(t), deep - (deep + .003) * math.sin(t)) for t in turns]
    rows = [[bm.verts.new(at(s, max(-half, min(half, o)), h) + Vector((n.x, n.y, 0)) * (o - max(-half, min(half, o)))) for o, h in inner + outer[::-1]] for s in along]
    for r0, r1 in zip(rows, rows[1:]):
        for k in range(len(r0)):
            bm.faces.new((r0[k], r1[k], r1[(k + 1) % len(r0)], r0[(k + 1) % len(r0)])).smooth = True
    for r in (rows[0], rows[-1]):
        for k in range(20):
            bm.faces.new((r[k], r[k + 1], r[-k - 2], r[-k - 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    new_object(f"Gutter.{name}", bm, m["galvanised"], visual)
    for side in (1, -1):
        pipe(f"Gutter.{name}.bead.{side}", [at(q, side * (half + .002), deep + .002) for q in along], .006, m["galvanised"], visual, seg=12)
        for k, (s0, s1) in enumerate(zip(along, along[1:])):
            p0, p1 = at(s0, side * (half + .010)), at(s1, side * (half + .010))
            mid, run = (p0 + p1) / 2, (p1 - p0).xy
            low = min(p0.z, p1.z)
            box(f"Collide.Gutter.{name}.{side}.{k}", (mid.x, mid.y, ((0 if low < .1 else low - .01) + low + deep + .01) / 2),
                (run.length + .008, .030, low + deep + .01 - (0 if low < .1 else low - .01)), None, collide, rot_z=math.atan2(run.y, run.x))
    return at


def turned(name, at, side, up, profile, seg, mat, col, shape=None):
    """A round part turned on a lathe about the line `at(distance)`. `shape(angle, radius)` can cut flutes into it."""
    bm = bmesh.new()
    rings = []
    for along, r in profile:
        ring = []
        for k in range(seg):
            t = 2 * math.pi * k / seg
            size = max(1e-5, shape(t, r) if shape else r)
            ring.append(bm.verts.new(at(along) + (side * math.cos(t) + up * math.sin(t)) * size))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k])).smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_object(name, bm, mat, col)


def torch(name, x, y, aim, m, col):
    """A torch left on a scrap of wood, its nose tipped down so that the beam lies along the floor. `aim` is where on the
    floor the beam is centred. Returns the middle of the lens and the way it points."""
    lens = Vector((x, y, .100))
    d = (Vector((*aim, 0)) - lens).normalized()
    d = Vector((d.x, d.y, -math.sin(math.radians(7)))).normalized()
    side = Vector((-d.y, d.x, 0)).normalized()
    up = d.cross(side)
    rot = math.atan2(d.y, d.x)
    at = lambda back: lens - d * back
    foot = at(.085)
    box(f"{name}.block", (foot.x, foot.y, .0375), (.075, .13, .075), m["timber"], col, rot_z=rot + .12)
    # Turned on a lathe: (distance behind the lens, radius), so the flare, the grooves and the bezel all catch the light.
    lathe = lambda part, profile, mat, seg=28, shape=None: turned(f"{name}.{part}", at, side, up, profile, seg, m[mat], col, shape)
    grip = [(.2050, 0), (.2050, .0125), (.2042, .0142), (.2015, .0155), (.1940, .0165)]
    for k in range(13):
        back = .182 - k * .0080
        grip += [(back + .0016, .0165), (back + .0008, .0152), (back - .0008, .0152), (back - .0016, .0165)]
    lathe("grip", grip + [(.0700, .0165), (.0680, .0160)], "black", 20)
    lathe("ring", [(.1945, .0160), (.1940, .0178), (.1930, .0182), (.1890, .0182), (.1880, .0178), (.1875, .0160)], "yellow")
    lathe("neck", [(.0720, .0160), (.0712, .0184), (.0700, .0190), (.0600, .0190), (.0560, .0198), (.0480, .0212), (.0360, .0250), (.0260, .0282),
                   (.0210, .0290), (.0200, .0286), (.0190, .0286)], "yellow")
    # The bezel has scallops round it, so that the torch does not roll away.
    lathe("bezel", [(.0195, .0286), (.0190, .0300), (.0175, .0308), (.0040, .0308), (.0010, .0304), (-.0012, .0294), (-.0016, .0272), (-.0006, .0256), (.0030, .0250)],
          "black", 60, lambda t, r: r - (.0018 * max(0, math.cos(10 * t)) ** 3 if r > .0290 else 0))
    lathe("mirror", [(.0026, .0252), (.0014, .0212), (.0010, .0176)], "lamp_rim")      # the reflector, dimmer than the bulb in it
    lathe("lens", [(.0010, .0176), (.0004, .0120), (.0002, 0)], "lamp")
    button = at(.11) + up * .0165
    tube(f"{name}.switch", button - d * .009, button + d * .009, .0045, m["red"], col, segments=12)
    return lens + d * .006, d


def work_light(name, x, y, aim, m, col, height=.42):
    """A battery work light on a low folding stand. Returns the middle of the lit panel and the way it points."""
    head = Vector((x, y, height))
    d = (Vector((*aim, 0)) - head).normalized()
    ahead = Vector((d.x, d.y, 0)).normalized()
    side = Vector((-ahead.y, ahead.x, 0))
    for k in (1, -1):
        hinge = head + side * .118 * k
        foot, back = hinge + ahead * .10, hinge - ahead * .10
        foot.z = back.z = .011
        tube(f"{name}.leg.{k}", foot, hinge, .008, m["yellow"], col, segments=12)
        tube(f"{name}.strut.{k}", back, hinge.lerp(foot, .35), .007, m["yellow"], col, segments=12)
        tube(f"{name}.foot.{k}", foot, back, .010, m["black"], col, segments=12)
        tube(f"{name}.knob.{k}", hinge - side * .012 * k, hinge + side * .014 * k, .017, m["black"], col, segments=18)
    turn = d.to_track_quat("X", "Z").to_euler()
    for part, forward, size, mat in (("case", -.018, (.036, .20, .15), "black"), ("frame", .001, (.010, .212, .162), "yellow"),
                                     ("panel", .0055, (.004, .176, .126), "lamp")):
        box(f"{name}.{part}", head + d * forward, size, m[mat], col).rotation_euler = turn
    return head + d * .012, d


def foot_pedal(at, hx, hy, m, col):
    """The washer's rubber pedal, one movable mesh (the game sinks it under a wheel): moulded ribs across, yellow edges."""
    bm = bmesh.new()

    def bar(y, half_x, foot, crown, low, high, slot):
        """One moulded bar, its sides leaning in from foot to crown so the light picks them out."""
        rows = [[bm.verts.new((sx * (half_x - (foot - w)), y + sy * w, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                for w, z in ((foot, low), (crown, high))]
        faces = [bm.faces.new(rows[1])] + [bm.faces.new((rows[0][i], rows[0][(i + 1) % 4], rows[1][(i + 1) % 4], rows[1][i])) for i in range(4)]
        for f in faces:
            f.material_index = slot

    bar(0, hx, hy, hy - .0015, 0, .0055, 0)
    for k in range(7):
        bar((k - 3) * (2 * hy - .046) / 6, hx - .008, .0048, .0026, .0055, .0086, 0)
    for s in (1, -1):
        bar(s * (hy - .0085), hx - .003, .0065, .0052, .0055, .0082, 1)
    o = new_object("Washer.pedal", bm, m["rubber"], col)
    o.data.materials.append(m["yellow"])
    o.location = at
    return o


def slab(name, corners, thickness, mat, col):
    """A board whose top face is the four given corners (any heights)."""
    bm = bmesh.new()
    top = [bm.verts.new(c) for c in corners]
    bottom = [bm.verts.new((c[0], c[1], c[2] - thickness)) for c in corners]
    bm.faces.new(top)
    bm.faces.new(bottom[::-1])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((top[i], bottom[i], bottom[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.0025, segments=2, affect="EDGES", profile=.5)
    return new_object(name, bm, mat, col)


def disc(name, centre, radius, mat, col, segments=28, wobble=0.0, seed=0):
    """Flat puddle or decal lying on a surface."""
    r = random.Random(seed)
    bm = bmesh.new()
    phase = [r.random() * 6.3 for _ in range(3)]
    ring = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        k = 1 + wobble * (.5 * math.sin(2 * a + phase[0]) + .3 * math.sin(3 * a + phase[1]) + .2 * math.sin(5 * a + phase[2]))
        ring.append(bm.verts.new((radius * k * math.cos(a), radius * k * math.sin(a), 0)))
    bm.faces.new(ring)
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    return obj


def puddle(name, centre, radius, mat, col, segments=72, tall=.0016, drips=0, wobble=0.0, seed=0):
    """A spill with a body to it: the outline of `disc`, with the rounded edge that surface tension gives a liquid, which
    is what catches the light, and drips flung out round it. Returns the flat outline that cars feel."""
    def ring(count):
        flat = disc(name + ".outline", centre, radius, mat, col, count, wobble, seed)
        points = [v.co.copy() for v in flat.data.vertices]
        bpy.data.objects.remove(flat)
        return points

    r = random.Random(seed + 500)
    bm = bmesh.new()

    def pool(outline, x, y, height):
        # It thins out over the last centimetre and meets the floor at a shallow angle.
        size = max(p.length for p in outline)
        rows = []
        for back, z in ((0, 0), (.0011, .30), (.0030, .62), (.0060, .88), (.0100, 1)):
            k = 1 - min(back / size, .62 * back / .0100)
            rows.append([bm.verts.new((x + p.x * k, y + p.y * k, z * height)) for p in outline])
        for a, b in zip(rows, rows[1:]):
            for i in range(len(outline)):
                j = (i + 1) % len(outline)
                bm.faces.new((a[i], a[j], b[j], b[i])).smooth = True
        bm.faces.new(rows[-1]).smooth = True

    def bead(outline, x, y, height):
        """A single drop: a low dome."""
        rows = [[bm.verts.new((x + p.x * k, y + p.y * k, z * height)) for p in outline] for k, z in ((1, 0), (.92, .28), (.74, .66), (.42, .92))]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(outline)):
                j = (i + 1) % len(outline)
                bm.faces.new((a[i], a[j], b[j], b[i])).smooth = True
        peak = bm.verts.new((x, y, height))
        for i in range(len(outline)):
            bm.faces.new((rows[-1][i], rows[-1][(i + 1) % len(outline)], peak)).smooth = True

    pool(ring(88), 0, 0, tall)
    # Splashes: a few bursts, each thrown one way, its drops smaller and longer the farther they flew.
    bursts = [(r.uniform(0, 6.283), r.uniform(.10, .30)) for _ in range(max(2, drips // 4))]
    for _ in range(drips * 2):
        lean, spread = r.choice(bursts)
        a, far = lean + r.gauss(0, spread), r.random() ** 1.6
        out = radius * (1.20 + 1.15 * far)
        size = max(.0009, (.0078 - .0060 * far) * r.uniform(.25, 1.0))
        long = 1 + (.10 + .55 * far) * r.random()
        lumps = [r.uniform(0, 6.3) for _ in range(2)]
        drop = [Matrix.Rotation(a, 3, "Z") @ Vector((size * long * math.cos(t), size * math.sin(t), 0)) * (1 + .07 * math.sin(2 * t + lumps[0]) + .05 * math.sin(3 * t + lumps[1]))
                for t in (2 * math.pi * k / 16 for k in range(16))]
        bead(drop, out * math.cos(a), out * math.sin(a), min(tall * .40, size * .055))
    obj = new_object(name, bm, mat, col)
    obj.location = centre
    return ring(segments)


def litter(route, visual, m, bench_top):
    """Small things nobody has swept up: leaves blown in under the door, shavings, grit, washers, offcuts of wire.
    Nothing here can be felt by a car, so it stays off the racing line unless it is flat."""
    from export_garage import box_project
    r = random.Random(2026)
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    line = [(p.x, p.y, p.z) for p in route]

    def clear(x, y, z, reach):
        """Is this spot open ground at height z, with nothing over it?"""
        for dx, dy in ((0, 0), (reach, 0), (-reach, 0), (0, reach), (0, -reach)):
            hit, where, *_ = bpy.context.scene.ray_cast(graph, (x + dx, y + dy, z + .5), (0, 0, -1))
            if not hit or abs(where.z - z) > .0032:
                return False
        return True

    def away(x, y, z):
        return min(math.hypot(x - a, y - b) for a, b, c in line if abs(c - z) < .1)

    piles = {}

    def put(kind, shape, x, y, z):
        """Add a shape (rows of points, or points and faces) to the pile of its material."""
        points, faces = shape
        bm = piles.setdefault(kind, bmesh.new())
        turn = Matrix.Translation((x, y, z)) @ Matrix.Rotation(r.uniform(0, 6.283), 4, "Z")
        verts = [bm.verts.new(turn @ Vector(p)) for p in points]
        for f in faces:
            bm.faces.new([verts[i] for i in f]).smooth = True

    def grid(rows):
        wide = len(rows[0])
        return [p for row in rows for p in row], [(i * wide + j, i * wide + j + 1, (i + 1) * wide + j + 1, (i + 1) * wide + j)
                                                  for i in range(len(rows) - 1) for j in range(wide - 1)]

    LEAF_ROWS = 18

    def leaf():
        long, wide, cup, bend, lobes = r.uniform(.022, .044), r.uniform(.27, .40), r.uniform(.002, .008), r.uniform(-.006, .009), r.uniform(.02, .09)
        rows = []
        for i in range(LEAF_ROWS - 1):
            t = i / (LEAF_ROWS - 2)                 # widest a third of the way up, then drawn out to a point
            half = long * wide * 1.1 * math.sin(math.pi * t ** .72) ** .85 * (1 - .30 * t) * (1 + lobes * math.sin(t * 30)) + .0004
            lift = .0012 + abs(bend) * abs(2 * t - 1) ** 2 if bend > 0 else .0012 + abs(bend) * (1 - (2 * t - 1) ** 2)
            rows.append([(long * (t - .5), half * v, lift + cup * v * v * math.sin(math.pi * t) + (.0006 if v == 0 else 0)) for v in (-1, -.55, 0, .55, 1)])
        rows.insert(0, [(-long * .72, .0005 * v, .0012) for v in (-1, -.5, 0, .5, 1)])      # its stalk
        return grid(rows)

    def shaving():
        size, wide, turns, drift = r.triangular(.0018, .0085, .0032), r.triangular(.0025, .0110, .0045), r.uniform(.45, 2.3), r.uniform(.1, 1.1)
        rows, n = [], 11
        for i in range(n + 1):
            t = i / n
            a = turns * 2 * math.pi * t
            k = size * (1 + .45 * t)
            narrow = .5 * (1 - min(1, 5 * t, 5 * (1 - t)) ** .6)         # thin at both ends, as the plane leaves it
            rows.append([(k * math.sin(a), wide * (v + (narrow if v == 0 else -narrow)) + drift * wide * t, k * (1 - math.cos(a)) + .0004) for v in (0, 1)])
        return grid(rows)

    def flake():
        """A crumb of sawdust."""
        size, n = r.triangular(.0004, .0020, .0008), r.choice((3, 4))
        return [(size * r.uniform(.5, 1.3) * math.cos(2 * math.pi * k / n), size * r.uniform(.5, 1.3) * math.sin(2 * math.pi * k / n), .0003 + size * r.uniform(0, .5)) for k in range(n)], [list(range(n))]

    def stone(size):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        s = [size * r.uniform(.7, 1.3), size * r.uniform(.6, 1.1), size * r.uniform(.45, .8)]
        points = [tuple(c * k * r.uniform(.78, 1.15) for c, k in zip(v.co, s)) for v in bm.verts]
        low = min(p[2] for p in points)
        bm.verts.index_update()
        faces = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        return [(x, y, z - low * .8) for x, y, z in points], faces

    def ring(outer, inner, tall, sides=20, hexagon=False):
        def edge(radius, k, n):
            if hexagon and radius == outer:
                a = (2 * math.pi * k / n + math.pi / 6) % (math.pi / 3) - math.pi / 6
                return radius * math.cos(math.pi / 6) / math.cos(a)
            return radius
        rows = [[(edge(q, k, sides) * math.cos(2 * math.pi * k / sides), edge(q, k, sides) * math.sin(2 * math.pi * k / sides), z) for k in range(sides + 1)]
                for q, z in ((outer, .0002), (outer, tall * .85), (outer - tall * .15, tall), (inner + tall * .1, tall), (inner, tall * .9), (inner, .0002))]
        return grid(rows)

    def wire():
        long, thick, a = r.uniform(.018, .05), r.uniform(.0009, .0016), r.uniform(-2.2, 2.2)
        path = [(long * (t - .5), .35 * long * math.sin(a * t + a), thick) for t in (i / 10 for i in range(11))]
        rows = [[(x, y + thick * math.cos(2 * math.pi * k / 8), z + thick * math.sin(2 * math.pi * k / 8)) for k in range(9)] for x, y, z in path]
        return grid(rows)

    def scrap(size):
        n = r.choice((4, 5, 5, 6))
        points = [(size * r.uniform(.6, 1.2) * math.cos(2 * math.pi * k / n), size * r.uniform(.4, .9) * math.sin(2 * math.pi * k / n), .0010 + r.uniform(0, .0012)) for k in range(n)]
        return points, [list(range(n))]

    def scatter(count, where, make, reach, near):
        done = tries = 0
        while done < count and tries < count * 14:
            tries += 1
            x, y, z = where()
            # The west end of the bench top fades when a car drives under it: keep that clear.
            if (z > 0 and x < BENCH["split"] + .04) or (z == 0 and not (-4.17 < x < 4.17 and -3.17 < y < 3.17)) or away(x, y, z) < near or not clear(x, y, z, reach):
                continue
            put(*make(), x, y, z)
            done += 1
        return done

    around = lambda x, y, spread, z=0: lambda: (r.gauss(x, spread), r.gauss(y, spread), z)
    anywhere = lambda: (r.uniform(-4.1, 4.1), r.uniform(-3.1, 3.1), 0)

    def drifts(x, y, spread, z=0):
        """A few heaps close together, thinning out between them."""
        heaps = [(r.gauss(x, spread), r.gauss(y, spread), r.uniform(.12, .38) * spread) for _ in range(5)]

        def where():
            a, b, s = r.choice(heaps)
            return (r.gauss(a, s), r.gauss(b, s), z) if r.random() < .8 else (r.gauss(x, spread * 1.3), r.gauss(y, spread * 1.3), z)
        return where

    def wall():
        d = abs(r.gauss(0, .10)) + .012
        return r.choice(((r.uniform(-4.1, 4.1), 3.2 - d), (r.uniform(-4.1, 4.1), -3.2 + d), (-4.2 + d, r.uniform(-3.1, 3.1)), (4.2 - d, r.uniform(-3.1, 3.1)))) + (0,)

    leaves = lambda: (r.choice(("leaf", "leaf", "leaf_dark", "leaf_green")), leaf())
    found = {
        "leaves": scatter(26, around(-3.6, -.6, .55), leaves, .02, .16) + scatter(34, wall, leaves, .02, .14)
        + scatter(26, anywhere, leaves, .02, .17) + scatter(14, around(.4, -2.3, .5), leaves, .02, .15),
        "shavings": sum(scatter(count, spot, lambda: ("shaving", shaving()), .006, near) + scatter(count * 9, spot, lambda: ("sawdust", flake()), .002, near - .03)
                        for count, spot, near in ((46, drifts(1.7, 2.0, .24), .12), (22, drifts(-1.5, -1.7, .30), .13), (20, drifts(-.9, 2.75, .26, bench_top), .10),
                                                  (18, drifts(1.35, 2.75, .20, bench_top), .10))),
        "grit": scatter(260, wall, lambda: ("grit", stone(min(.0042, .0009 + r.expovariate(900)))), .004, .10)
        + scatter(260, anywhere, lambda: ("grit", stone(min(.0034, .0008 + r.expovariate(1300)))), .004, .10),
        "metal": scatter(9, around(.9, 1.9, .5), lambda: ("steel", ring(.008, .0042, .0015)), .01, .12)
        + scatter(6, around(3.2, .9, .5), lambda: ("steel", ring(.0065, .0034, .0052, 24, True)), .01, .13)
        + scatter(7, around(-1.2, 2.6, .45, bench_top), lambda: ("steel", ring(r.choice((.005, .008)), .0028, .0014)), .01, .09)
        + scatter(5, around(.6, 2.6, .5, bench_top), lambda: ("steel", ring(.0055, .003, .0045, 24, True)), .01, .10)
        + scatter(6, anywhere, lambda: ("steel", ring(.0075, .004, .0014)), .01, .14),
        "wire": scatter(12, around(3.0, 1.2, .6), lambda: (r.choice(("yellow", "blue", "black", "red")), wire()), .012, .13)
        + scatter(8, around(-1.6, 2.7, .4, bench_top), lambda: (r.choice(("yellow", "blue", "black")), wire()), .012, .09),
        "scraps": scatter(16, around(2.6, -1.6, .6), lambda: ("card", scrap(r.uniform(.004, .013))), .012, .14)
        + scatter(8, anywhere, lambda: ("masking", scrap(r.uniform(.006, .012))), .012, .15),
    }
    for kind, bm in piles.items():
        if kind in ("grit", "steel", "yellow", "blue", "black", "red"):
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        else:
            # Sheets: face up, and shavings get a back as well.
            bm.normal_update()
            bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0 and kind != "shaving"])
            if kind == "shaving":
                back = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])["geom"]
                bmesh.ops.reverse_faces(bm, faces=[f for f in back if isinstance(f, bmesh.types.BMFace)])
        if kind.startswith("leaf"):
            # Every leaf is the same grid of points, so its place in the grid is its place in the picture.
            bm.verts.index_update()
            layer = bm.loops.layers.uv.new("UVMap")
            for f in bm.faces:
                for l in f.loops:
                    row, column = divmod(l.vert.index % (LEAF_ROWS * 5), 5)
                    l[layer].uv = (max(0, row - 1) / (LEAF_ROWS - 2) * .98 + .01, (.02, .23, .5, .77, .98)[column] if row else .5)
            new_object(f"Litter.{kind}", bm, m[kind], visual)["custom_uv"] = True
            continue
        if kind in ("grit", "shaving"):
            # Rounded, with one plain picture laid over each piece, so that its faces share their corners: a third of the size.
            tile, layer = SURFACE_LOOKS[m[kind].name]["tile"], bm.loops.layers.uv.new("UVMap")
            for f in bm.faces:
                f.smooth = True
                for l in f.loops:
                    x, y, z = l.vert.co
                    l[layer].uv = ((x + .4 * z) / tile, (y + .7 * z) / tile)
            new_object(f"Litter.{kind}", bm, m[kind], visual)["custom_uv"] = True
            continue
        box_project(new_object(f"Litter.{kind}", bm, m[kind], visual))
    # The treadmill's instructions, dropped where it was put together.
    x, y = TREADMILL["end"][:2]
    for _ in range(400):
        px, py = r.gauss(x, .45), r.gauss(y, .45)
        if away(px, py, 0) > .19 and all(clear(px + dx, py + dy, 0, .03) for dx in (-.07, 0, .07) for dy in (-.07, 0, .07)):
            printed("Litter.guide", "guide", .135, Matrix.Translation((px, py, .0009)) @ Matrix.Rotation(r.uniform(.2, 1.3), 4, "Z"), visual, m)
            break
    print("Litter:", found, flush=True)

# ------------------------------------------------------------------ route
# Shed floor, metres. The camera looks from the +X / -Y corner.
FLOOR_X, FLOOR_Y = (-4.2, 4.2), (-3.2, 3.2)
NEAR_WALL = .15             # thickness of the walls that are cut away on the camera's side
BENCH = {"x0": -3.75, "split": -2.05, "x1": 1.95, "y0": 2.2, "y1": 3.18, "top": .62}
# The drawer fills the bench from its front edge to the chest, so nobody can drive round it: the strips left on
# either side (1.5 and 2.5 cm) are narrower than the 3.7 cm car. Its shape is model_drawer in model_props.py.
DRAWER = {"x0": -.95, "x1": -.2, "y0": 2.215, "y1": 2.635, "wall": .008, "floor": .626, "lip": .67, "wedge": .02}
CHEST = {"x0": -1.0, "x1": -.15, "y0": 2.66, "y1": 3.18}
TYRE = {"x": 2.45, "y": -1.75, "outer": .22, "inner": .12, "width": .15, "gap": .065}
SCOOTER_X, PLANK_UP_X = 1.4, 1.4
# The way down: a length of old rain gutter a drip tray to turn on and a short second length onto the treadmill. `half` is half a gutter's width,
# `deep` its depth; each runs from a to b (x, y, height of its bottom), its mouth cut along the edge it starts at.
GUTTER = {"half": .115, "deep": .070}
GUTTERS = [("upper", (-1.67, 2.195, .612), (-.48, 1.355, .312), "y"), ("lower", (-.603, .72, .262), (-.872, .5292, .180), "x")]
TRAY = {"x0": -.60, "x1": -.06, "y0": .583, "y1": 1.40, "z": .27, "rim": .045}
# The home gym in the middle of the floor. The treadmill lies in line with the lower gutter: `start` and `end` are the middles
# of its two ends (x, y, height of the belt), `half` half the belt's width. Its belt runs back towards the gutter.
TREADMILL = {"start": (-.872, .5292, .179), "end": (-1.8513, -.1645, .006), "half": .17, "rail": .04}
# The kettlebell hangs from the ceiling at x, y and swings `reach` to either side along x. Its flat base is `base` across the
# middle and hangs `low` off the floor at the bottom of the swing.
KETTLEBELL = {"x": .17, "y": .72, "ceiling": 2.45, "low": .012, "ball": .108, "base": .085, "reach": .17}
# The shop vacuum: where it stands, the mouth of its floor nozzle, and how far from the mouth it pulls.
VACUUM = {"x": .55, "y": 2.0, "mouth": (.55, 1.86), "reach": .70}
# The robot vacuum on the wide stretch after the jump. It drives round `path` for ever and turns on the spot at each corner, once
# round every 19.2 s (gymCycle in src/garage/gym.ts). Keep the path at least `radius` plus 8.5 cm, the length of a car from corner to
# corner, from anything solid: then it always pushes a car aside and never into something. The tests check that.
ROBOT = {"radius": .150, "height": .078,
         "path": [(.32, -1.30), (-.20, -1.48), (-.75, -1.62), (-.75, -1.48), (-1.55, -1.52), (-2.20, -1.15), (-2.15, -1.42),
                  (-1.20, -1.60), (-.40, -1.45), (-.10, -1.62)]}
# The jump over the weight plates: the foot and the top edge of its ramp, half its width, and how far the plates reach past it.
JUMP = {"foot": (.782, .889, 0), "top": (.822, .551, .085), "half": .15, "plates": .29}
# The empty hole for the steering column in the scooter's deck: rim, floor and depth of the dip a wheel makes in it.
POTHOLE = {"y": -.04, "r": .030, "floor": .016, "depth": .014}
# The lawn mower lies upside down on the start straight. Its blade spans the open deck
# like a narrow bridge: a wide plank up, across the blade, off its bent tip. The mower is turned so its
# handle lies on the far side of the blade: a fast jump clears the folded handle, a slower one lands on it.
MOWER = {"x": .1, "y": -2.35, "blade_z": .401, "blade_half": .26, "blade_w": .035, "kick": .06, "kick_rise": .06,
         "ramp_len": 1.15, "ramp_half": .14, "turn": -90}

# Control points (x, y, height hint). The centreline passes through each one.
CONTROL = [
    (-2.6, -2.35, 0), (-1.6, -2.35, 0), (-1.31, -2.35, 0),                      # start straight
    (-.74, -2.35, .2), (-.16, -2.35, .401), (.1, -2.35, .401), (.36, -2.35, .461), # up the ramp, across the blade
    (.7, -2.35, 0), (1.1, -2.35, 0), (1.6, -2.35, 0), (2.3, -2.35, 0),         # off the tip, over the handle
    (2.95, -2.35, 0), (3.37, -2.17, 0), (3.55, -1.75, 0), (3.47, -1.36, 0),      # tyre-stack hairpin
    (3.13, -1.02, 0), (2.76, -.76, 0), (2.60, -.35, 0), (2.80, .02, 0), (3.11, .20, 0), # the slalom: left of the first cones,
    (3.21, .50, 0), (3.08, .80, 0), (2.76, .99, 0), (2.61, 1.35, 0), (2.77, 1.70, 0),   # right, left,
    (3.05, 1.92, 0), (3.18, 2.27, 0), (2.98, 2.60, 0), (2.60, 2.71, 0),                 # right again, round by the bicycle
    (2.27, 2.61, 0), (2.12, 2.28, 0), (2.00, 1.85, 0), (1.97, 1.0, 0), (1.97, 0, 0),    # and back down the west side
    (1.97, -.62, 0), (1.90, -.97, 0), (1.69, -1.13, 0), (1.47, -1.04, 0),
    (1.4, -.88, 0), (1.4, -.74, 0), (1.4, -.52, .09), (1.4, .02, .22),           # up the scooter
    (1.4, .52, .22), (1.4, 1.36, .42), (1.4, 2.2, .62),                         # crate, plank to bench
    (1.28, 2.5, .62), (1.0, 2.62, .62),
    (.85, 2.71, .62), (.55, 2.51, .62), (.25, 2.73, .62), (.02, 2.6, .62),      # paint tin slalom
    (-.25, 2.51, .626), (-.55, 2.49, .626), (-.85, 2.51, .626),                 # toolbox drawer
    (-1.06, 2.51, .62), (-1.21, 2.65, .62), (-1.42, 2.85, .62), (-1.75, 2.97, .62), # out of the drawer, to the back wall
    (-2.2, 2.98, .62), (-3.2, 2.98, .62), (-3.47, 2.89, .62), (-3.56, 2.685, .62),  # past the pegboard, round the far end
    (-3.47, 2.48, .62), (-3.2, 2.39, .62), (-2.4, 2.39, .62), (-2.05, 2.385, .62),  # back along the front edge
    (-1.85, 2.31, .62), (-1.67, 2.195, .60), (-1.27, 1.91, .52), (-.88, 1.637, .40),    # down the first gutter
    (-.50, 1.37, .28), (-.33, 1.20, .27), (-.27, 1.03, .27), (-.36, .87, .27),          # round on the drip tray
    (-.605, .72, .25), (-.872, .53, .175), (-1.36, .183, .09), (-1.851, -.165, 0),      # down the second one and up the treadmill
    (-1.98, -.36, 0), (-1.92, -.61, 0), (-1.68, -.80, 0), (-1.38, -.90, 0),             # between the dumbbells
    (-1.02, -.84, 0), (-.80, -.90, 0), (-.60, -.96, 0), (-.38, -.86, 0), (-.13, -.54, 0),
    (-.08, -.2, 0), (.1, .12, 0), (.19, .5, 0), (.15, .9, 0), (.2, 1.3, 0),             # under the kettlebell
    (.32, 1.56, 0), (.52, 1.66, 0), (.73, 1.55, 0), (.81, 1.28, 0),                     # the hairpin by the shop vacuum
    (.782, .889, 0), (.8, .737, .04), (.822, .551, .085), (.85, .30, 0),                # the jump
    (.76, .05, 0), (.60, -.25, 0), (.61, -.55, 0), (.62, -.87, 0), (.44, -1.16, 0),
    (.12, -1.33, 0), (-.3, -1.35, 0), (-.75, -1.39, 0), (-1.25, -1.43, 0),               # back along the barbell
    (-1.68, -1.37, 0), (-2.06, -1.19, 0), (-2.43, -.9, 0), (-2.49, -.35, 0), (-2.5, .3, 0),
    (-2.5, 1.2, 0), (-2.5, 2.3, 0), (-2.63, 2.62, 0), (-2.95, 2.75, 0),        # under the workbench
    (-3.27, 2.62, 0), (-3.4, 2.3, 0), (-3.4, 1.2, 0), (-3.4, 0, 0),             # past the garage door
    (-3.4, -1.5, 0), (-3.4, -1.9, 0), (-3.27, -2.22, 0), (-2.95, -2.35, 0),
]
RAIL_GAPS = [((2.3, 2.6), (-2.25, -2.05)), ((2.3, 2.6), (-1.45, -1.25)),   # x range, y range: the tyre shortcut
             ((-.24, .44), (-2.6, -2.1))]                                    # where the upturned mower lies
# The pressure washer's trap by the garage door: where its nozzle is and how far it reaches, and the pedal past it.
WASHER = {"nozzle": (-3.71, -.22), "reach": .60, "pedal": (-3.62, -.53), "pedal_half": (.080, .065)}
# Floor clutter that steers the driver now that the floor has no rails. Each entry is
# (kind, x, y, rotation in degrees, size...). Everything is low (under about 35 cm) so the
# camera still sees the road behind it. tools/check-shortcuts.mjs (art/garage/check-shortcuts.mjs)
# reports where a car could still cut a corner.
CLUTTER = [
    # Between the two legs of the tyre-stack hairpin, so nobody cuts across from the landing plank to the scooter.
    ("ladder", 1.375, -2.0, 0, 1.78),           # a ladder lying along the north side of the landing plank
    ("tyres", 2.95, -1.75, 0, .27, 2),          # two tyres stacked in the middle of the hairpin
    # The slalom on the east side. A line of things down its west side keeps it apart from the lane back to the scooter:
    ("cone", 2.12, -1.80, 0), ("boxes", 2.20, -1.47, 90, .40, .2, 0), ("timber", 2.27, -.54, 90, 1.42),
    ("ladder", 2.23, 1.135, 90, 1.90),
    # and four rows stick out into it from alternate sides, so a car has to weave. The drum and the tool chest are in
    # two of them; the lone cones close the gaps behind those.
    ("cone", 3.06, -.35, 8), ("cone", 3.28, -.35, -5), ("cone", 4.10, -.2, 0),
    ("boxes", 2.515, .5, 0, .40, .2, 0), ("cone", 2.835, .5, 4),
    ("tyres", 3.258, 1.35, 0, .27, 1), ("cone", 2.897, 1.35, -3), ("cone", 4.09, 1.6, 0),
    ("crates", 2.505, 2.245, 0, .37, 1), ("cone", 2.807, 2.245, 2),
    ("cone", 1.62, -.79, 4),                  # the inside of the bend before the scooter
    # Along the east side of the lane up to the bench, and beside the end of the treadmill.
    ("crates", -2.09, .26, 0, .36, 2),          # two crates beside the end of the treadmill
    ("ladder", -2.1, 1.325, 90, 1.75),          # a second ladder along the lane, from the crates to the bench
    ("cupboard", -1.65, 2.66, 0, 1.1, .9),      # a cupboard under the workbench, east of the lane
    # Between the lane up to the bench and the lane back from it, so the way across is under the workbench. The jerry
    # can, cable reel and bucket stand in the same line (see "around the garage door").
    ("boxes", -2.95, .21, 90, .53, .27, 0),      # more flattened boxes, too close to the jerry can to squeeze by
    ("timber", -2.95, 1.705, 90, 1.43),          # a second bundle of timber, its far end under the bench
    # The inside of the corner before the start straight.
    ("boxes", -2.85, -1.7, 25, .5, .36),        # flattened cardboard boxes, a stack of them
    ("timber", -3.06, -1.1, 90, 1.3),           # a bundle of timber leaning against the lane
    ("ladder", -2.15, -2.0, 0, 1.4),            # a third ladder along the start straight
    # The home gym. Three dumbbells to weave between, then what keeps its lanes apart.
    ("dumbbell", -1.50, -.70, -62), ("dumbbell", -1.02, -1.04, -80), ("dumbbell", -.60, -.77, -100),
    ("plank", -2.24, -.38, 90, .94),            # a length of timber between the treadmill's end and the lane to the bench
    ("bar", -.72, -1.18, 5, 1.5),               # a barbell's bar between the weave and the way back
    ("roller", .49, 1.06, 90, .40), ("roller", .36, .06, 70, .7),     # foam rollers between the kettlebell lane and the jump
    ("roller", -1.191, -.126, -55, .27),        # and one from the treadmill to the cardboard boxes
    ("roller", .11, -.88, 67, .40),             # and one on the inside of the turn after the jump
    ("plate", .505, .775, 0, .075, "red"), ("plate", .505, .62, 40, .075, "yellow"), ("plate", .505, .465, 80, .075, "scooter"),
    ("cone", .5, 1.33, 6), ("cone", .235, -.385, 5), ("cone", .25, -.6, -4),
    ("step", .627, .699, 96.7, .34, .045, .045), ("step", 1.033, .747, 96.7, .34, .16, .07),   # both sides of the jump
    # Garage physical separators: use existing prop builders; all on the floor.
    ("ladder", 1.06, -1.00, 90, 1.68),
    ("ladder", 1.06, .67, 90, 1.68),
    ("ladder", 1.06, 2.34, 90, 1.68),
    ("roller", -1.84, -.97, -25, .86),
    ("timber", -.54, -2.08, 0, .70),
]


# Lamps left on the floor where the room's own lights don't reach, outside the tape: name, kind, x, y, and the point on the
# floor each is aimed at, then its power and the width of its beam in degrees.
FLOOR_LAMPS = [
    ("WorkLight.start", "work", -3.66, -2.84, (-2.45, -2.30), 150, 90) ,      # the last corner and the start line
    ("Torch.ramp", "torch", -2.32, -2.70, (-1.20, -2.33), 80, 36),           # on to the mower ramp
    ("Torch.landing", "torch", 1.50, -2.70, (2.60, -2.33), 80, 36),          # past the mower, into the hairpin
    ("WorkLight.hairpin", "work", 3.86, -2.72, (3.10, -1.75), 150, 90) ,      # round the stacked tyres
    ("Torch.bench", "torch", -2.45, 2.80, (-3.10, 2.62), 40, 52),            # along the dark turn under the workbench
]


# Hazard tape on the floor. Each strip runs from one object to the next, so that tape and objects together close the track in:
# whatever lies between them is within the track (the exporter works that area out, see track_area in export_garage.py).
# Name, then the corners of the strip. Where the objects show the way by themselves there is no tape.
FLOOR_TAPE = [
    ("door.north", [(-4.00, -1.24), (-4.00, -1.56)]),
    ("shelf", [(-4.02, -1.61), (-4.03, -1.93), (-3.75, -2.71)]),
    ("start", [(-3.56, -2.98), (-3.42, -2.98), (-3.16, -3.05), (-2.91, -3.03), (-2.71, -2.98), (-2.43, -3.06),
        (-2.21, -3.06), (-1.90, -3.00), (-1.56, -2.97), (-1.52, -2.98), (-1.46, -3.05)]),
    ("straight", [(-1.50, -3.05), (-0.26, -3.05), (-0.05, -2.99), (0.13, -2.99), (0.71, -3.05), (1.62, -3.06), (2.08, -2.98)]),
    ("landing", [(2.08, -2.99), (2.83, -2.99), (3.05, -2.96), (3.36, -2.87), (3.50, -2.87), (3.67, -2.80)]),
    ("drum", [(4.01, -2.59), (4.14, -2.23), (4.16, -2.04), (4.14, -1.45), (4.11, -1.12), (4.08, -1.00)]),
    ("chest", [(4.07, -0.98), (3.93, -0.83), (3.71, -0.53)]),
    ("slalom", [(3.36, 1.06), (3.44, 1.02), (3.56, 0.90), (3.60, 0.83), (3.65, 0.64), (3.68, 0.47), (3.68, 0.29),
        (3.59, 0.04)]),
    ("bicycle", [(3.32, 1.64), (3.46, 1.91), (3.56, 2.24), (3.53, 2.60), (3.48, 2.77)]),
    ("bench.end", [(1.88, 2.99), (1.67, 2.72), (1.55, 2.49), (1.50, 2.37), (1.46, 2.03)]),
    ("bench.under", [(1.45, 2.03), (1.44, 1.02), (1.40, 0.68), (1.44, 0.56), (1.47, 0.53), (1.51, 0.51), (1.60, 0.51)]),
    ("scooter.crate", [(1.64, -0.01), (1.64, -0.44), (1.70, -0.56), (1.72, -0.64)]),
    ("bicycle.wall", [(3.49, 2.77), (3.38, 2.90), (3.33, 3.01)]),
    ("plank.foot", [(1.90, 2.98), (2.00, 2.98)]),
    ("dark", [(-3.65, 3.06), (-3.84, 3.04), (-3.91, 2.98), (-4.01, 2.85), (-4.04, 2.77), (-4.06, 2.56)]),
    ("dark.door", [(-4.05, 2.55), (-4.09, 2.29), (-4.11, 1.61)]),
    ("dark.inner", [(-3.75, 2.96), (-3.92, 2.67), (-3.96, 2.54), (-4.07, 1.98), (-4.07, 1.69)]),
    ("bucket", [(-4.09, 1.68), (-4.09, 1.36), (-4.03, 1.25), (-4.02, 1.21)]),
    ("jerry", [(-3.99, 0.17), (-3.99, -0.13)]),
    ("washer", [(-3.98, -0.56), (-3.98, -0.94)]),
    ("scooter", [(1.31, -0.74), (1.24, -0.78), (1.19, -0.84), (1.08, -1.08), (1.09, -1.29), (1.17, -1.38)]),
    ("scooter.bend", [(1.16, -1.38), (1.21, -1.45), (1.32, -1.52), (1.52, -1.53)]),
    ("scooter.back", [(1.47, -1.53), (1.64, -1.55), (1.93, -1.40)]),
    ("scooter.cone", [(1.90, -1.42), (1.97, -1.38), (2.06, -1.29)]),
    ("kettlebell.tray", [(-0.45, -0.20), (-0.20, 0.25), (-0.08, 0.57)]),
    ("vacuum.left", [(-0.05, 1.41), (-0.02, 1.65), (0.16, 1.90), (0.40, 2.02)]),
    ("vacuum.right", [(0.70, 2.02), (0.90, 1.88), (1.08, 1.60), (1.15, 0.56)]),
    ("jump", [(1.08, -1.32), (0.98, -1.42), (0.86, -1.50)]),
    ("hose.gap", [(0.47, -1.90), (0.30, -1.88)]),
    ("mower.gap", [(-0.83, -1.87), (-0.17, -1.87)]),
    ("weave.gap", [(-1.72, -0.37), (-1.40, -0.30), (-1.06, -0.28)]),
    ("roller.end", [(0.23, -0.28), (0.22, -0.42), (0.24, -0.52)]),
    ("barbell", [(-1.46, -1.23), (-1.90, -1.10), (-2.24, -0.85)]),
    ("crates.gap", [(-2.10, 0.02), (-2.24, 0.00)]),
]
# Taped arrows, where the way on is not plain to see.
FLOOR_ARROWS = [
    (2.72, -2.36), (3.44, -1.33),       # the hairpin, and out of it into the slalom
    (2.80, .02), (2.76, .99),           # across between the rows
    (3.05, 1.92), (2.60, 2.71),         # the last row and the turn by the bicycle
    (1.93, -.80),                       # round to the scooter
    (-1.98, -.36), (-.13, -.54),        # off the treadmill; out of the dumbbells
    (.32, 1.56), (.65, -.87), (-2.20, -1.16),   # the hairpin by the vacuum; round past the jump; up to the bench
    (-2.50, 2.05),                      # in under the workbench
    (-3.40, 2.10), (-3.36, -2.05),      # out from under it; the last corner
]


def printed(name, key, width, place, col, m):
    """Something printed (labels.py), this wide, facing up in the space of the matrix `place`."""
    from labels import label_mesh
    mesh = label_mesh(name, key, width)
    mesh.transform(place)
    mesh.materials.append(m["print"])
    obj = bpy.data.objects.new(name, mesh)
    obj["custom_uv"] = True
    col.objects.link(obj)
    return obj


def taped_box(name, x, y, rot, size, z, m, col, seed=0, top=True):
    """A shut cardboard box (cartons.py) with a courier's label on top and a sticker on the side the camera sees."""
    from cartons import carton
    place = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, "Z")
    for label, bm, mat in zip((name, name + ".tape"), carton(size, seed), (m["card"], m["packing"])):
        bm.transform(place)
        new_object(label, bm, mat, col)
    r = random.Random(seed)
    if top:
        across = .5 * (size[1] / 2 + .024)
        wide = min(.105, (size[1] / 2 - .030) / .72)
        printed(name + ".label", "parcel", wide, place @ Matrix.Translation((r.uniform(-.2, .2) * size[0], r.choice((1, -1)) * across, size[2] + .0008)) @ Matrix.Rotation(r.uniform(-.09, .09), 4, "Z"), col, m)
    # Stickers go on whichever long side and end look towards the camera.
    for k, key in enumerate(("up", "fragile")):
        sides = [Matrix.Rotation(q, 4, "Z") for q in ((0, math.pi) if k == 0 else (math.pi / 2, -math.pi / 2))]
        faced = max(sides, key=lambda q: (place.to_3x3() @ q.to_3x3() @ Vector((0, -1, 0))).dot(Vector((1, -1, 0))))
        out, wide = (size[1] if k == 0 else size[0]) / 2, min(.075, size[2] * (1.35 if k == 0 else 1.5))
        if (seed + k) % 2 == 0:
            printed(f"{name}.{key}", key, wide, place @ faced @ Matrix.Translation(((size[0] if k == 0 else size[1]) * (.28 if k == 0 else .30), -out - .0007, size[2] * .46)) @ Matrix.Rotation(math.pi / 2, 4, "X"), col, m)


def collider_box(name, x, y, rot, size, collide_col, z=0.0):
    collider("Collide." + name, x - size[0] / 2, x + size[0] / 2, y - size[1] / 2, y + size[1] / 2, z, z + size[2], collide_col, rot_z=math.radians(rot))


def solid(name, x, y, rot, size, mat, visual_col, collide_col, z=0.0, bevel=.0):
    """A low object: one visible block and the same block as a collider (rot in degrees about Z)."""
    r = math.radians(rot)
    box(name, (x, y, z + size[2] / 2), size, mat, visual_col, rot_z=r, bevel=bevel)
    collider("Collide." + name, x - size[0] / 2, x + size[0] / 2, y - size[1] / 2, y + size[1] / 2, z, z + size[2], collide_col, rot_z=r)


def floor_crate(name, x, y, rot, side, height, z, m, visual_col, collide_col):
    """A slatted pine crate: boards on top with gaps you can see into, two slats round the sides, corner posts."""
    r = math.radians(rot)
    c, s = math.cos(r), math.sin(r)

    def part(label, dx, dy, dz, size, bevel=.003):
        box(f"{name}.{label}", (x + dx * c - dy * s, y + dx * s + dy * c, z + dz), size, m["crate"], visual_col, rot_z=r, bevel=bevel)

    t, boards = .012, 5
    wide = side / boards
    for k in range(boards):
        part(f"top.{k}", 0, (k - (boards - 1) / 2) * wide, height - t / 2, (side, wide - .010, t))
    for a in (1, -1):
        for b in (1, -1):
            part(f"post.{a}.{b}", a * (side / 2 - .028), b * (side / 2 - .028), (height - t) / 2, (.030, .030, height - t))
        for k, (dz, tall) in enumerate(((.028, .048), (.087, .052))):
            part(f"side.{a}.{k}", 0, a * (side / 2 - t / 2), dz, (side, t, tall))
            part(f"end.{a}.{k}", a * (side / 2 - t / 2), 0, dz, (t, side - 2 * t, tall))
        part(f"batten.{a}", a * side * .27, 0, height - t - .008, (.040, side - .03, .014))
    part("floor", 0, 0, .008, (side - .03, side - .03, .010), bevel=0)
    collider("Collide." + name, x - side / 2, x + side / 2, y - side / 2, y + side / 2, z, z + height, collide_col, rot_z=r)


def place_clutter(m, visual_col, collide_col):
    from spun import sides, spin
    for i, (kind, x, y, rot, *size) in enumerate(CLUTTER):
        r = math.radians(rot)
        c, s_ = math.cos(r), math.sin(r)

        def at(dx, dy):
            return (x + dx * c - dy * s_, y + dx * s_ + dy * c)

        if kind == "ladder":
            (length,) = size
            width = .12
            for side in (1, -1):
                px, py = at(0, side * width / 2)
                # A channel: a web with a flange along its top edge, and a rubber foot at each end.
                box(f"Ladder.{i}.rail.{side}", (px, py, .02), (length, .014, .036), m["aluminium"], visual_col, rot_z=r)
                box(f"Ladder.{i}.flange.{side}", (px, py, .038), (length, .022, .004), m["aluminium"], visual_col, rot_z=r)
                for end in (1, -1):
                    ex, ey = at(end * (length / 2 - .018), side * width / 2)
                    box(f"Ladder.{i}.foot.{side}.{end}", (ex, ey, .0205), (.044, .027, .042), m["black"], visual_col, rot_z=r, bevel=.004)
            for k in range(int(length / .24)):
                px, py = at(-length / 2 + .12 + k * .24, 0)
                ax, ay = at(-length / 2 + .12 + k * .24, -width / 2 - .013)
                bx, by = at(-length / 2 + .12 + k * .24, width / 2 + .013)
                tube(f"Ladder.{i}.rung.{k}", (ax, ay, .02), (bx, by, .02), .011, m["aluminium"], visual_col, segments=14)
            collider_rot(f"Collide.Ladder.{i}", x, y, length, width + .022, .04, r, collide_col)
        elif kind == "timber":
            (length,) = size
            for k in range(3):
                px, py = at(0, (k - 1) * .075)
                box(f"Timber.{i}.{k}", (px, py, .0225 + (k % 2) * .045), (length, .07, .045), m["lumber"], visual_col, rot_z=r, bevel=.004)
            collider_rot(f"Collide.Timber.{i}", x, y, length, .23, .09, r, collide_col)
        elif kind == "tyres":
            outer, count = size
            for k in range(count):
                tyre(f"Spare tyre.{i}.{k}", (x, y, .085 + k * .17), outer, outer * .52, .17, m["rubber"], visual_col, rot=(0, 0, k * .9), hollow=True)
        elif kind == "crates":
            side, count = size
            for k in range(count):
                floor_crate(f"Floor crate.{i}.{k}", x + k * .05 * c, y + k * .05 * s_, rot + k * 17, side, .13, k * .13, m, visual_col, collide_col)
        elif kind == "boxes":
            length, height, *slide = size
            slide = slide[0] if slide else .05      # how far each box is pushed along from the one below
            for k in range(3):
                stacked = (x + (k - 1) * slide * c, y + (k - 1) * slide * s_, rot + k * 6, (length, length * .7, height / 3))
                taped_box(f"Flat box.{i}.{k}", *stacked, k * height / 3, m, visual_col, seed=10 * i + k, top=k == 2)
                collider_box(f"Flat box.{i}.{k}", *stacked, collide_col, k * height / 3)
        elif kind == "cone":
            # A small traffic cone with a white sleeve on a square rubber foot.
            box(f"Cone.{i}.foot", (x, y, .009), (.20, .20, .018), m["black"], visual_col, rot_z=r, bevel=.005)
            at_height = lambda z: .072 - (.072 - .019) * (z - .018) / .322
            for part, mat, rings in (("low", "can_o", ((.014, .012), (.022, .010), (.025, 0), (.165, 0))), ("sleeve", "can_w", ((.165, 0), (.165, .0015), (.245, .0015), (.245, 0))),
                                     ("top", "can_o", ((.245, 0), (.334, 0), (.340, -.004), (.340, -.010), (.300, -.012)))):
                bm = bmesh.new()
                spin(bm, [(at_height(z) + extra, z) for z, extra in rings], sides(.072), centre=(x, y))
                new_object(f"Cone.{i}.{part}", bm, m[mat], visual_col)
        elif kind == "dumbbell":
            # Two hexagonal rubber heads on a steel handle.
            for side in (1, -1):
                px, py = at(side * .068, 0)
                head = cylinder(f"Dumbbell.{i}.head.{side}", (px, py, .039), .045, .064, m["black"], visual_col, segments=6)
                head.rotation_euler = (Matrix.Rotation(r, 3, "Z") @ Matrix.Rotation(math.pi / 2, 3, "Y")).to_euler()
                for f in head.data.polygons:
                    f.use_smooth = False
                ex, ey = at(side * .101, 0)
                tube(f"Dumbbell.{i}.cap.{side}", at(side * .098, 0) + (.039,), (ex, ey, .039), .0305, m["black"], visual_col, segments=24)
                out = Vector((ex - x, ey - y, 0)).normalized()
                face = Matrix.Translation((ex + .0004 * out.x, ey + .0004 * out.y, .039)) @ Matrix(((-out.y, 0, out.x), (out.x, 0, out.y), (0, 1, 0))).to_4x4()
                printed(f"Dumbbell.{i}.print.{side}", "weight", .042, face, visual_col, m)
            tube(f"Dumbbell.{i}.handle", at(-.04, 0) + (.039,), at(.04, 0) + (.039,), .013, m["bar"], visual_col, segments=18)
            collider_rot(f"Collide.Dumbbell.{i}", x, y, .204, .086, .078, r, collide_col)
        elif kind == "plank":
            (length,) = size
            box(f"Plank.{i}", (x, y, .0225), (length, .08, .045), m["lumber"], visual_col, rot_z=r, bevel=.004)
            box(f"Plank.{i}.top", (x, y, .0675), (length * .94, .07, .045), m["lumber"], visual_col, rot_z=r + .012, bevel=.004)
            collider_rot(f"Collide.Plank.{i}", x, y, length, .08, .09, r, collide_col)
        elif kind == "bar":
            # The bar of a barbell: a long steel shaft with two rough bands for the hands, and a thicker sleeve and a collar at each end.
            (length,) = size
            tube(f"Bar.{i}.shaft", at(-length / 2 + .2, 0) + (.025,), at(length / 2 - .2, 0) + (.025,), .014, m["bar"], visual_col, segments=24)
            for near, far in ((.10, .27), (.285, .47)):
                for side in (1, -1):
                    tube(f"Bar.{i}.knurl.{side}.{near}", at(side * near, 0) + (.025,), at(side * far, 0) + (.025,), .01425, m["knurl"], visual_col, segments=24)
            for side in (1, -1):
                tube(f"Bar.{i}.sleeve.{side}", at(side * (length / 2 - .2), 0) + (.025,), at(side * length / 2, 0) + (.025,), .025, m["bar"], visual_col, segments=32)
                tube(f"Bar.{i}.collar.{side}", at(side * (length / 2 - .215), 0) + (.031,), at(side * (length / 2 - .195), 0) + (.031,), .031, m["black"], visual_col, segments=32)
            collider_rot(f"Collide.Bar.{i}", x, y, length, .05, .05, r, collide_col)
        elif kind == "roller":
            (length,) = size
            tube(f"Roller.{i}", at(-length / 2, 0) + (.065,), at(length / 2, 0) + (.065,), .065, m["foam"], visual_col, segments=32)
            for side in (1, -1):
                tube(f"Roller.{i}.end.{side}", at(side * (length / 2 - .01), 0) + (.065,), at(side * (length / 2 + .002), 0) + (.065,), .036, m["black"], visual_col, segments=24)
            collider_rot(f"Collide.Roller.{i}", x, y, length, .13, .13, r, collide_col)
        elif kind == "plate":
            radius, colour = size
            weight_plate(f"Plate.{i}", (x, y, .012), radius, .024, m[colour], m, visual_col)
            # Square to the row and just touching the next one: a car must not wedge its nose between two of them.
            collider_rot(f"Collide.Plate.{i}", x, y, 1.7 * radius, 2.1 * radius, .024, 0, collide_col)
        elif kind == "step":
            length, width, height = size
            solid(f"Step.{i}", x, y, rot, (length, width, height), m["black"], visual_col, collide_col, bevel=.006)
            box(f"Step.{i}.top", (x, y, height + .001), (length - .03, max(.02, width - .03), .004), m["grip"], visual_col, rot_z=r)
        elif kind == "cupboard":
            width, depth = size
            # Under the bench, east of the lane: a cupboard with two steel doors and a plinth.
            solid(f"Cupboard.{i}", x, y, rot, (width, depth, .5), m["bench"], visual_col, collide_col)
            for k in (-1, 1):
                px, py = at(k * width / 4, -depth / 2 - .004)
                box(f"Cupboard.{i}.door.{k}", (px, py, .26), (width / 2 - .03, .012, .4), m["drawer"], visual_col, rot_z=r, bevel=.003)


def lettering(name, words, height, radius, middle, place, mat, col):
    """Raised letters round a circle, `middle` (radians) being where the words centre; place: the matrix the circle lies in."""
    font = bpy.data.fonts.get("Inter") or bpy.data.fonts.load(os.path.join(bpy.utils.system_resource("DATAFILES"), "fonts", "Inter.woff2"), check_existing=True)
    glyphs = []
    for letter in words:
        curve = bpy.data.curves.new("letter", "FONT")
        curve.body, curve.font, curve.size, curve.resolution_u, curve.offset = letter, font, height / .72, 1, .016 * height
        curve.dimensions, curve.fill_mode = "2D", "BOTH"
        obj = bpy.data.objects.new("letter", curve)
        bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(obj)
        xs = [v.co.x for v in mesh.vertices] or [0, .3 * height]
        glyphs.append((mesh, min(xs), max(xs) - min(xs)))
    gap = .22 * height
    length = sum(w for *_, w in glyphs) + gap * (len(glyphs) - 1)
    bm, along = bmesh.new(), -length / 2
    for mesh, left, w in glyphs:
        a = middle - (along + w / 2) / radius
        mesh.transform(Matrix.Translation((radius * math.cos(a), radius * math.sin(a), 0)) @ Matrix.Rotation(a - math.pi / 2, 4, "Z") @ Matrix.Translation((-left - w / 2, -height / 2, 0)))
        bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)
        along += w + gap
    bm.transform(place)
    return new_object(name, bm, mat, col)


def weight_plate(name, centre, radius, thick, mat, m, col, tilt=(0, 0, 0)):
    """A bumper plate lying down: a rubber disc with a raised rim, a steel bush round the hole, and its weight in raised
    letters."""
    from spun import sides, spin
    h = thick / 2

    def ring(label, outline, surface):
        bm = bmesh.new()
        spin(bm, outline, sides(outline[0][0]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if sum(f.normal.z * f.calc_area() for f in bm.faces if f.calc_center_median().z > .3 * h) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        obj = new_object(label, bm, surface, col)
        obj.data.set_sharp_from_angle(angle=math.radians(55))
        obj["axle"] = [0, 0, 0, 0, 0, 1]
        obj.location, obj.rotation_euler = centre, tilt
        return obj

    R = radius
    plate = ring(name, [(R - .004, -h), (R - .001, -h + .001), (R, -h + .004), (R, h - .004), (R - .0012, h - .0012), (R - .004, h), (.82 * R, h), (.80 * R, h - .001), (.785 * R, .45 * h),
                        (.37 * R, .45 * h), (.355 * R, h - .001), (.335 * R, h), (.175 * R, h), (.172 * R, h - .001), (.172 * R, -h)], mat)
    bush = ring(name + ".hub", [(.172 * R, h - .0012), (.168 * R, h + .0002), (.142 * R, h + .0002), (.136 * R, h - .0008), (.134 * R, h - .003), (.134 * R, -h)], m["steel"])
    place = Matrix.Translation(centre) @ Euler(tilt).to_matrix().to_4x4() @ Matrix.Translation((0, 0, .45 * h + .0004))
    weight = next(kg for r, kg in ((.039, "1.25"), (.047, "2.5"), (.065, "5"), (.10, "10"), (.14, "15"), (9, "20")) if radius <= r)
    # The name along the top as the camera sees it, the weight below; the smallest have room for the weight alone.
    ink = m["black"] if mat in (m["can_w"], m["yellow"]) else m["can_w"]
    for k, words in enumerate(("STALWART" if radius > .047 else weight, weight + " KG" if radius > .047 else "KG")):
        lettering(f"{name}.print.{k}", words, (.155 if radius > .047 else .19) * R, .50 * R, math.radians(135 + 180 * k), place, ink, col)
    return plate, bush


def solid_under(name, low, high, half, col, wall=0.0, inset=0.0, step=.04):
    """Solid boxes that follow a slope whichever way it runs, from the floor to `wall` above it (or below, if negative)."""
    low, high = Vector(low), Vector(high)
    run = (high - low).xy
    count = max(1, round(run.length / step))
    turn = math.atan2(run.y, run.x)
    side = Vector((-run.y, run.x)) / run.length * inset
    for k in range(count):
        a, b = low.lerp(high, k / count), low.lerp(high, (k + 1) / count)
        top = min(a.z, b.z) + wall
        if top > .004:
            mid = (a + b) / 2
            collider_rot(f"Collide.{name}.{k}", mid.x + side.x, mid.y + side.y, run.length / count + .002, 2 * half, top, turn, col)


def treadmill(m, visual, gym, surfaces, collide):
    """A walking pad on the floor with its back end up on a crate. The belt runs back towards the gutter, so a car has to be
    quick to get off the other end. The belt itself is one movable mesh: the game slides its picture along."""
    a, b, half, rail = Vector(TREADMILL["start"]), Vector(TREADMILL["end"]), TREADMILL["half"], TREADMILL["rail"]
    run = (b - a).xy
    d, n = run / run.length, Vector((-run.y, run.x)) / run.length
    turn = math.atan2(d.y, d.x)
    at = lambda s, o, h=0.0: Vector(((a + (b - a) * s / run.length).x + n.x * o, (a + (b - a) * s / run.length).y + n.y * o,
                                     (a + (b - a) * s / run.length).z + h))
    length = run.length
    # It reaches a little way in under the gutter's end, so there is no crack between the two to fall through.
    surface("Treadmill", [at(-.03, half), at(-.03, -half), at(length, -half), at(length, half)], surfaces, kind="treadmill", no_recover=True)
    slab("Treadmill.deck", [at(0, half, -.004), at(0, -half, -.004), at(length, -half, -.004), at(length, half, -.004)], .030, m["black"], visual)
    for side in (1, -1):
        o0, o1 = side * half, side * (half + rail)
        ring = [at(0, o0, .012), at(0, o1, .012), at(length, o1, .012), at(length, o0, .012)]
        slab(f"Treadmill.rail.{side}", ring if side < 0 else ring[::-1], .055, m["drawer"], visual)
        grip = [at(.05, side * (half + .008), .0135), at(.05, side * (half + rail - .008), .0135),
                at(length - .05, side * (half + rail - .008), .0135), at(length - .05, side * (half + .008), .0135)]
        slab(f"Treadmill.grip.{side}", grip if side < 0 else grip[::-1], .006, m["grip"], visual)
        solid_under(f"Treadmill.rail.{side}", at(0, 0), at(length, 0), rail / 2, collide, wall=.035, inset=side * (half + rail / 2))
        # Stops beside the gutter's mouth, so the belt cannot carry a car off its back end.
        mouth = GUTTER["half"] + .012
        mid = at(-.012, side * (mouth + half + rail) / 2)
        box(f"Treadmill.stop.{side}", (mid.x, mid.y, a.z + .012), (.024, half + rail - mouth, .080), m["yellow"], visual, rot_z=turn, bevel=.004)
        # The solid part covers the gutter's steep rim too: a car turned round on the belt cannot get in under it.
        mouth = GUTTER["half"] - .014
        wide, mid = half + rail - mouth, at(-.012, side * (mouth + half + rail) / 2)
        collider(f"Collide.Treadmill.stop.{side}", mid.x - .012, mid.x + .012, mid.y - wide / 2, mid.y + wide / 2, .02, a.z + .052, collide, rot_z=turn)
    tube("Treadmill.roller", at(length + .004, half + rail * .5, -.002), at(length + .004, -half - rail * .5, -.002), .008, m["steel"], visual)
    mid = at(.20, 0)
    floor_crate("Treadmill crate", mid.x, mid.y, math.degrees(turn), .34, .102, 0, m, visual, collide)
    mid = at(.56, 0)
    block = (mid.x, mid.y, math.degrees(turn) + 90, (.36, .26, .058))
    taped_box("Treadmill block", *block, 0, m, visual, seed=5, top=False)
    collider_box("Treadmill block", *block, collide)
    # The maker's badge and what it will carry, on the rail nearest the camera.
    near = -1 if n.x - n.y > 0 else 1
    for key, wide, s in (("stride", .105, .30), ("size", .075, .62)):
        spot = at(length * s, -near * (half + rail * .5), .0142)
        slope = Matrix((d.to_3d() * run.length + Vector((0, 0, b.z - a.z)), n.to_3d(), (0, 0, 1))).transposed()
        x_axis = slope.col[0].normalized()
        if x_axis.x + x_axis.y < 0:
            x_axis = -x_axis
        z_axis = Vector((0, 0, 1)) - x_axis * x_axis.z
        z_axis.normalize()
        turned_to = Matrix((x_axis, z_axis.cross(x_axis), z_axis)).transposed().to_4x4()
        printed(f"Treadmill.{key}", key, wide, Matrix.Translation(spot) @ turned_to, visual, m)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    tile, count = .30, 12
    rows = [[bm.verts.new(at(length * k / count, o * (half - .004), .0012) - a) for o in (1, -1)] for k in range(count + 1)]
    for k, (r0, r1) in enumerate(zip(rows, rows[1:])):
        f = bm.faces.new((r0[0], r0[1], r1[1], r1[0]))
        for loop, (u, v) in zip(f.loops, ((k, 0), (k, 1), (k + 1, 1), (k + 1, 0))):
            loop[uv_layer].uv = (u * length / count / tile, v)
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    belt = new_object("Treadmill.belt", bm, m["belt"], gym)
    belt["custom_uv"] = True
    belt.location = a
    belt["part"], belt["heading"], belt["length"], belt["half"], belt["tile"] = "treadmill", turn, length, half, tile


def kettlebell(m, gym):
    """A cast-iron kettlebell on a rope from the ceiling, modelled hanging from its own origin so the game can swing it."""
    k = KETTLEBELL
    ball, base = k["ball"], .67 * k["ball"]
    drop = k["ceiling"] - k["low"]                       # from the hook down to the flat base
    floor = -drop
    centre = floor + math.sqrt(ball ** 2 - base ** 2)
    bm, n = bmesh.new(), 72
    turn_ = [2 * math.pi * k / n for k in range(n)]
    ring = lambda r, z: [bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for t in turn_] if r else [bm.verts.new((0, 0, z))]

    def skin(rings, slot):
        for r0, r1 in zip(rings, rings[1:]):
            for i in range(max(len(r0), len(r1))):
                j = (i + 1) % max(len(r0), len(r1))
                f = bm.faces.new([r0[0], r1[j], r1[i]] if len(r0) == 1 else [r0[i], r0[j], r1[0]] if len(r1) == 1 else [r0[i], r0[j], r1[j], r1[i]])
                f.smooth, f.material_index = True, slot

    low = math.asin((floor + .002 - centre) / ball)
    ball_at = lambda t, out=0: ((ball + out) * math.cos(t), centre + (ball + out) * math.sin(t))
    profile = [(0, floor), (base * .97, floor), (base, floor + .002)] + [ball_at(low + (math.pi / 2 - low) * j / 30) for j in range(1, 30)] + [(0, centre + ball)]
    skin([ring(r, z) for r, z in profile], 0)

    def sweep(path, radius, slot, sides=20, dent=lambda w, s: 1):
        """A bar along the path; `radius` and `dent` may change along it."""
        loops, gone, across = [], 0, Vector((0, 1, 0))
        for i, q in enumerate(path):
            ahead = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            gone += (q - path[i - 1]).length if i else 0
            t = ahead.normalized()
            across = (across - t * across.dot(t)).normalized()
            out = t.cross(across)
            r = radius(i / (len(path) - 1)) if callable(radius) else radius
            loops.append([bm.verts.new(q + (across * math.cos(w) + out * math.sin(w)) * r * dent(w, gone)) for w in (2 * math.pi * j / sides for j in range(sides))])
        for l0, l1 in zip(loops, loops[1:]):
            for j in range(sides):
                f = bm.faces.new((l0[j], l0[(j + 1) % sides], l1[(j + 1) % sides], l1[j]))
                f.smooth, f.material_index = True, slot
        for l in (loops[0], loops[-1]):
            bm.faces.new(l).material_index = slot
    # The handle: a thick bow across the top, cast in one with the ball, so it widens where the two meet.
    top = centre + ball * .72
    bow = [Vector((.047 * math.copysign(abs(math.cos(w)) ** .8, math.cos(w)), 0, top + .028 + .040 * math.sin(w))) for w in (math.radians(-48 + 276 * k / 30) for k in range(31))]
    sweep(bow, lambda t: .011 + .007 * max(0, 1 - min(t, 1 - t) / .16) ** 2, 0)
    # The rope: three strands laid round one another, fine where the camera sees it closest. It is tied round the handle.
    strands = lambda w, s: .86 + .14 * abs(math.cos(1.5 * (w - 2 * math.pi * s / .042)))
    down = [top + .072 + k * .005 for k in range(90)]
    down += [down[-1] + (-down[-1]) * k / 60 for k in range(1, 61)]
    sweep([Vector((.0015, 0, z)) for z in down], .0055, 1, 14, strands)
    knot = [Vector((-.0125 + .025 * k / 80, .0142 * math.sin(2 * math.pi * 4.5 * k / 80), top + .068 + .0142 * math.cos(2 * math.pi * 4.5 * k / 80))) for k in range(81)]
    sweep(knot, .0031, 1, 8)
    # A painted band, so it is easy to see against the floor.
    skin([ring(*ball_at(t, .0006)) for t in (low + (math.pi / 2 - low) * j / 30 for j in range(12, 18))], 2)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_object("Kettlebell.bell", bm, m["iron"], gym)
    o.data.materials.append(m["rope"])
    o.data.materials.append(m["can_o"])
    o.location = (k["x"], k["y"], k["ceiling"])
    o["part"], o["drop"], o["radius"], o["reach"] = "kettlebell", drop, k["base"], k["reach"]


def wall_socket(m, visual, x, wall, z):
    """A double socket on the wall behind the bench, as garages have them: a steel box, two switches, a lamp's plug in one half,
    and the conduit its wires come down in."""
    face = lambda dx, dz, out: (x + dx, wall - out, z + dz)
    box("Socket.box", face(0, 0, .017), (.146, .034, .086), m["drawer"], visual, bevel=.004)
    box("Socket.plate", face(0, 0, .0355), (.142, .003, .082), m["drawer"], visual, bevel=.0012)
    for s in (1, -1):
        dx = s * .034
        box(f"Socket.switch.{s}", face(dx, .024, .0385), (.017, .006, .020), m["can_w"], visual, bevel=.0014)
        box(f"Socket.lamp.{s}", face(dx + .015, .024, .0372), (.005, .002, .008), m["red"], visual, bevel=.0004)
        for ax, az, w, h in ((0, .002, .0045, .0090), (-.011, -.014, .0080, .0045), (.011, -.014, .0080, .0045)):
            box(f"Socket.pin.{s}.{ax}", face(dx + ax, az - .004, .0366), (w, .002, h), m["black"], visual, bevel=0)
        turned(f"Socket.screw.{s}", lambda h: Vector(face(s * .064, 0, h)), Vector((1, 0, 0)), Vector((0, 0, 1)), [(.0365, .0034), (.0382, .0030), (.0388, 0)], 14, m["steel"], visual)
    box("Socket.plug", face(-.034, -.010, .050), (.046, .026, .044), m["black"], visual, bevel=.007)
    pipe("Socket.flex", bend([face(-.034, -.032, .052), face(-.034, -.050, .055), face(-.040, -.080, .046), face(-.070, -.120, .028), face(-.120, -.160, .012), face(-.200, -.186, .009), face(-.330, -.187, .011)], 8), .0036, m["black"], visual, seg=10)
    pipe("Socket.conduit", [face(.045, .040, .012), face(.045, 1.4, .012)], .0105, m["galvanised"], visual)
    turned("Socket.gland", lambda h: Vector(face(.045, h, .012)), Vector((1, 0, 0)), Vector((0, 1, 0)), [(.042, .0105), (.043, .0150), (.052, .0150), (.053, .0128), (.062, .0128), (.063, .0105)], 24, m["galvanised"], visual)
    for k, dz in enumerate((.13, .62)):
        box(f"Socket.saddle.{k}", face(.045, dz, .013), (.044, .022, .016), m["galvanised"], visual, bevel=.003)


def shop_vacuum(m, visual, gym, collide):
    """A wet and dry vacuum by the hairpin: a red drum on castors, a black motor head, and a hose down to a floor nozzle."""
    x, y, (nx, ny) = VACUUM["x"], VACUUM["y"], VACUUM["mouth"]
    from spun import sides, spin

    def round_part(part, outline, surface, loop=False):
        bm = bmesh.new()
        spin(bm, outline, sides(max(r for r, _ in outline)), loop)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        obj = new_object(f"Vacuum.{part}", bm, m[surface], visual)
        obj.data.set_sharp_from_angle(angle=math.radians(50))
        obj["axle"] = [0, 0, 0, 0, 0, 1]
        obj.location = (x, y, 0)
        return obj

    round_part("base", [(0, .022), (.107, .022), (.1115, .0245), (.112, .029), (.112, .040), (.110, .0445), (.104, .0460), (0, .0460)], "black")
    round_part("drum", [(0, .046), (.0985, .046), (.100, .0485), (.100, .098), (.1015, .1000), (.1022, .1030), (.1015, .1060), (.100, .108), (.100, .127), (.1015, .1290), (.1022, .1320),
                        (.1015, .1350), (.100, .137), (.100, .190), (0, .190)], "red")
    for k, z in enumerate((.066, .176)):
        round_part(f"band.{k}", [(.0992, z - .0055), (.1012, z - .0055), (.1024, z - .0042), (.1024, z + .0042), (.1012, z + .0055), (.0992, z + .0055)], "steel", loop=True)
    # The motor head: a lid with a rolled edge that clips on to the drum, and a round housing with a ring of cooling slots.
    round_part("head", [(0, .186), (.1055, .186), (.1085, .1880), (.1095, .1915), (.1090, .1960), (.1070, .1990), (.1070, .2050), (.1050, .2120), (.1000, .2175), (.0920, .2208), (.0800, .2222),
                        (.0765, .2235), (.0750, .2260), (.0742, .2480), (.0725, .2535), (.0680, .2566), (.0600, .2578), (0, .2580)], "black")
    for k in range(32):
        w = 2 * math.pi * k / 32
        box(f"Vacuum.fin.{k}", (x + .0755 * math.cos(w), y + .0755 * math.sin(w), .2375), (.0045, .0062, .0160), m["black"], visual, rot_z=w, bevel=.0008)
    for k in (0, 1):
        w = math.radians(-32 + 180 * k)
        d, n = Vector((math.cos(w), math.sin(w), 0)), Vector((-math.sin(w), math.cos(w), 0))
        clip = Vector((x, y, 0))
        box(f"Vacuum.clip.{k}", clip + d * .1105 + Vector((0, 0, .1880)), (.0045, .030, .036), m["yellow"], visual, rot_z=w, bevel=.0016)
        box(f"Vacuum.clip.{k}.lip", clip + d * .1125 + Vector((0, 0, .1715)), (.0070, .026, .0050), m["yellow"], visual, rot_z=w, bevel=.0016)
        pipe(f"Vacuum.clip.{k}.pin", [clip + d * .1108 - n * .019 + Vector((0, 0, .1985)), clip + d * .1108 + n * .019 + Vector((0, 0, .1985))], .0026, m["steel"], visual)
    printed("Vacuum.badge", "washer", .060, Matrix.Translation((x + .036, y + .030, .2584)) @ Matrix.Rotation(math.radians(-30), 4, "Z"), visual, m)
    for k in range(4):
        w = math.pi / 4 + k * math.pi / 2
        cylinder(f"Vacuum.castor.{k}", (x + .098 * math.cos(w), y + .098 * math.sin(w), .012), .012, .012, m["rubber"], visual, segments=16, rot=(math.pi / 2, 0, w))
    # A bent steel handle, its feet in two plastic sockets.
    arch = [(-.046, .250), (-.046, .270), (-.0445, .2775), (-.0395, .2825), (-.032, .284), (.032, .284), (.0395, .2825), (.0445, .2775), (.046, .270), (.046, .250)]
    pipe("Vacuum.handle", [(x + dx, y, z) for dx, z in arch], .0058, m["steel"], visual, seg=18)
    pipe("Vacuum.handle.grip", [(x - .026, y, .284), (x + .026, y, .284)], .0082, m["black"], visual)
    for s in (1, -1):
        turned(f"Vacuum.handle.foot.{s}", lambda h: Vector((x + s * .046, y, h)), Vector((1, 0, 0)), Vector((0, 1, 0)), [(.2570, .0125), (.2620, .0120), (.2655, .0100), (.2670, .0056)], 22, m["black"], visual)
    # The hose leaves the drum's side, loops out and comes down to the nozzle.
    path = [(x + .095, y - .01, .15), (x + .150, y - .02, .155), (x + .180, y - .06, .13), (x + .165, y - .11, .09), (x + .10, y - .135, .062), (x + .02, y - .118, .040), (nx, ny + .035, .026)]
    # Ribbed all along, with a plain cuff at each end.
    way = bend(path, 40)
    gone = [0]
    for p, q in zip(way, way[1:]):
        gone.append(gone[-1] + (q - p).length)
    length, points, radii, i = gone[-1], [], [], 0
    pitch = length / round(length / .0085)
    for rib in range(round(length / pitch)):
        for part, r in ((0, .0132), (.22, .0150), (.62, .0150), (.82, .0132)):
            far = (rib + part) * pitch
            while i < len(gone) - 2 and gone[i + 1] < far:
                i += 1
            cuff = far < .022 or far > length - .034
            points.append(way[i].lerp(way[i + 1], (far - gone[i]) / (gone[i + 1] - gone[i])))
            radii.append(.0168 if cuff else r)
    pipe("Vacuum.hose", points + [way[-1]], radii + [.0168], m["black"], visual, seg=18)
    box("Vacuum.nozzle", (nx, ny + .012, .013), (.20, .036, .026), m["black"], visual, bevel=.005)
    box("Vacuum.nozzle.lip", (nx, ny - .009, .007), (.19, .008, .010), m["yellow"], visual)
    solid_disc("Collide.Vacuum", x, y, .112, 0, .24, collide)
    collider("Collide.Vacuum.nozzle", nx - .10, nx + .10, ny - .006, ny + .10, 0, .05, collide)
    bm = bmesh.new()                                   # a ribbed plastic dome
    spin(bm, [(0, 0), (.0210, 0), (.0210, .0035), (.0190, .0045), (.0188, .0085), (.0179, .0128), (.0156, .0170), (.0118, .0203), (.0065, .0222), (0, .0228)], 40)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lamp = new_object("Vacuum.lamp", bm, m["amber"], gym)
    lamp.location = (x, y - .045, .258)
    lamp["part"], lamp["mouth"], lamp["reach"] = "vacuum", (nx, ny - .012), VACUUM["reach"]


def robot_vacuum(m, gym):
    """A robot vacuum cleaner, facing +x from its own origin on the floor so the game can drive it about."""
    big, tall = ROBOT["radius"], ROBOT["height"]
    bm = bmesh.new()

    def turned(profile, slot, x=0.0, y=0.0, sides=48):
        """A round part from its outline (radius, height), bottom to top; each step of the outline is its own ring of faces."""
        rings = [[bm.verts.new((x + r * math.cos(w), y + r * math.sin(w), z)) for w in (2 * math.pi * k / sides for k in range(sides))] if r
                 else [bm.verts.new((x, y, z))] for r, z in profile]
        for r0, r1 in zip(rings, rings[1:]):
            for k in range(sides):
                j = (k + 1) % sides
                f = bm.faces.new((r0[k], r0[j], r1[0]) if len(r1) == 1 else (r0[k], r0[j], r1[j], r1[k]))
                f.smooth, f.material_index = True, slot

    def arc(r0, r1, z, start, end, slot, steps=24):
        """A flat strip on top, from one bearing to another."""
        ends = [[bm.verts.new((r * math.cos(w), r * math.sin(w), z)) for r in (r0, r1)] for w in (start + (end - start) * k / steps for k in range(steps + 1))]
        for (a, b), (c, d) in zip(ends, ends[1:]):
            bm.faces.new((a, b, d, c)).material_index = slot

    SHELL, BLACK, TRIM, LIGHT, LID = range(5)
    # The skirt, set in under the bumper; the bumper with its rubber strip; a pale shell with a rounded edge; a dark lid let into it.
    turned([(big - .012, .008), (big - .012, .018)], BLACK)
    turned([(big - .012, .018), (big - .003, .018), (big, .021), (big, .030)], SHELL)
    turned([(big, .030), (big + .0015, .031), (big + .0015, .041), (big, .042)], BLACK)
    turned([(big, .042), (big, .052), (big - .002, .057), (big - .006, .0605), (big - .012, .062), (big - .030, .062), (big - .031, .0605)], SHELL)
    turned([(big - .031, .0605), (0, .0605)], LID)
    # The laser turret towards the back, the two buttons in front of it, and the light that shows which way is forward.
    turned([(.034, .0605), (.034, .066)], BLACK, x=-.045, sides=40)
    turned([(.034, .066), (.030, .0665), (.030, .0715), (.034, .072)], TRIM, x=-.045, sides=40)
    turned([(.034, .072), (.034, tall - .002), (.031, tall), (0, tall)], SHELL, x=-.045, sides=40)
    for side in (1, -1):
        turned([(.0085, .0605), (.0085, .0625), (.0075, .063), (0, .063)], TRIM, x=.045, y=side * .014, sides=24)
    arc(big - .046, big - .037, .0612, -.62, .62, LIGHT)
    # The front bumper is a separate piece: a dark seam down each side of it.
    for side in (1, -1):
        w = side * math.radians(82)
        c, s = math.cos(w), math.sin(w)
        at = lambda r, t, z: bm.verts.new((r * c - t * s, r * s + t * c, z))
        bm.faces.new([at(big + .0008, -.0016, .019), at(big + .0008, .0016, .019), at(big + .0008, .0016, .052), at(big + .0008, -.0016, .052)]).material_index = BLACK
    for f in bm.faces:
        f.normal_update()
    o = new_object("Robot.body", bm, m["robot"], gym)
    for name in ("black", "robot_trim", "robot_light", "robot_lid"):
        o.data.materials.append(m[name])
    first = ROBOT["path"][0]
    o.location = (*first, 0)
    o["part"], o["radius"], o["height"] = "robot", big, tall
    o["path"] = [v for corner in ROBOT["path"] for v in corner]
    # The side brush: three tufts that sweep out past the bumper, front right.
    ahead, right = .098, .088
    o["brush"], o["ahead"], o["right"] = "Robot.brush", ahead, right
    bm = bmesh.new()
    for k in range(3):
        for spread in (-.16, -.08, 0, .08, .16):
            w = 2 * math.pi * k / 3 + spread
            c, s = math.cos(w), math.sin(w)
            a, b, half = .006, .056, .0011
            v = [bm.verts.new((r * c - t * s, r * s + t * c, z)) for r, t, z in ((a, -half, .012), (a, half, .012), (b, half, .003), (b, -half, .003))]
            bm.faces.new(v if (v[1].co - v[0].co).cross(v[2].co - v[1].co).z > 0 else v[::-1])
    brush = new_object("Robot.brush", bm, m["string"], gym)
    brush.location = (first[0] + ahead, first[1] - right, 0)


def solid_disc(name, x, y, radius, z0, z1, col, sides=16):
    """An upright solid with a round outline (exported as its corners, see outline_extent)."""
    bm = bmesh.new()
    low, high = ([bm.verts.new((radius * math.cos(w), radius * math.sin(w), z)) for w in (2 * math.pi * k / sides for k in range(sides))] for z in (z0, z1))
    bm.faces.new(low[::-1])
    bm.faces.new(high)
    for k in range(sides):
        bm.faces.new((low[k], low[(k + 1) % sides], high[(k + 1) % sides], high[k]))
    o = new_object(name, bm, None, col)
    o.location = (x, y, 0)
    o["outline"] = sides
    return o


def weight_jump(m, visual, surfaces, collide):
    """A rubber ramp, and weight plates strewn behind it: fast enough and a car clears them, too slow and it lands among them."""
    foot, top, half, reach = Vector(JUMP["foot"]), Vector(JUMP["top"]), JUMP["half"], JUMP["plates"]
    run = (top - foot).xy
    d, n = run / run.length, Vector((-run.y, run.x)) / run.length
    at = lambda s, o, h: Vector((foot.x + d.x * s + n.x * o, foot.y + d.y * s + n.y * o, h))
    length = run.length
    surface("JumpRamp", [at(0, half, 0), at(0, -half, 0), at(length, -half, top.z), at(length, half, top.z)], surfaces, kind="ramp")
    # A wedge with yellow edges, closed on every side.
    bm = bmesh.new()
    lift = .0015
    v = [bm.verts.new(p) for p in (at(0, half, lift), at(0, -half, lift), at(length, -half, top.z), at(length, half, top.z),
                                   at(length, half, 0), at(length, -half, 0), at(0, half, 0), at(0, -half, 0))]
    for f in ((0, 1, 2, 3), (3, 2, 5, 4), (1, 7, 5, 2), (0, 3, 4, 6), (0, 6, 7, 1)):
        bm.faces.new([v[k] for k in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    new_object("Jump.wedge", bm, m["wedge"], visual)
    for k in range(4):                                   # ribs across it, for grip
        s = length * (k + 1) / 5
        z = top.z * s / length
        slab(f"Jump.rib.{k}", [at(s - .008, half - .02, z - .008 * top.z / length + .002), at(s - .008, -half + .02, z - .008 * top.z / length + .002),
                               at(s + .008, -half + .02, z + .008 * top.z / length + .002), at(s + .008, half - .02, z + .008 * top.z / length + .002)], .006, m["black"], visual)
    solid_under("Jump", foot, top, half, collide, wall=-.012, step=.03)
    # The plates: a rough bed to drive over, and what is seen of it.
    heights = (.013, .021, .013, .022, .012, .020, .013, .021, .012)
    edges = [length + reach * k / (len(heights) - 1) for k in range(len(heights))]
    surface_mesh("JumpPlates", [[at(s0, half, h0), at(s0, -half, h0), at(s1, -half, h1), at(s1, half, h1)]
                                for (s0, h0), (s1, h1) in zip(zip(edges, heights), zip(edges[1:], heights[1:]))], surfaces, kind="plates", grip=.75, no_recover=True)
    layers = ((.058, -.085, .058, "red", .0065), (.060, .055, .058, "yellow", .0068), (.142, -.018, .056, "scooter", .0062), (.140, .102, .046, "can_w", .0066),
              (.150, -.112, .038, "drawer", .0069), (.226, -.082, .058, "yellow", .0064), (.228, .062, .060, "red", .0067), (.098, .012, .040, "can_g", .0172),
              (.072, .118, .032, "drawer", .0176), (.186, .040, .042, "can_w", .0174), (.190, -.088, .036, "can_o", .0170))
    for k, (s, o, radius, colour, z) in enumerate(layers):
        p = at(length + s, o, z)
        weight_plate(f"Jump.plate.{k}", (p.x, p.y, z), radius, .012, m[colour], m, visual, tilt=(.03 * (k % 3 - 1), .025 * ((k * 2) % 3 - 1), k))


def collider_rot(name, x, y, length, width, height, rot, col):
    collider(name, x - length / 2, x + length / 2, y - width / 2, y + width / 2, 0, height, col, rot_z=rot)



def catmull_rom(points, step=.04):
    pts = [Vector(p) for p in points]
    dense = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        for k in range(60):
            t = k / 60
            dense.append(.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    # Resample evenly by plan-view arc length.
    flat = lambda v: Vector((v.x, v.y, 0))
    out, carry = [dense[0]], 0.0
    for a, b in zip(dense, dense[1:] + dense[:1]):
        seg = (flat(b) - flat(a)).length
        while carry + seg >= step:
            t = (step - carry) / seg
            a = a.lerp(b, t)
            seg = (flat(b) - flat(a)).length
            out.append(a.copy())
            carry = 0.0
        carry += seg
    if (flat(out[-1]) - flat(out[0])).length < step * .5:
        out.pop()
    return out

# --------------------------------------------------------------- gameplay
SURFACES = []   # (kind, [triangles]) kept here as well so the route can snap to them


def surface(name, corners, col, kind="floor", grip=1.0, no_recover=False, paint=None):
    """A drivable face (quad or triangle, any heights) in the Surfaces collection. `paint` is wet paint's
    linear colour, which tyres pick up."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(c) for c in corners])
    obj = new_object("Surface." + name, bm, None, col)
    obj["kind"], obj["grip"], obj["no_recover"] = kind, grip, no_recover
    if paint:
        obj["paint"] = paint
    tris = [(corners[0], corners[i], corners[i + 1]) for i in range(1, len(corners) - 1)]
    SURFACES.append((kind, tris))
    return obj


def flat_surface(name, x0, x1, y0, y1, z, col, **kw):
    return surface(name, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], col, **kw)


def ramp_y(name, x0, x1, y0, z0, y1, z1, col, **kw):
    """Ramp running along Y from (y0, z0) to (y1, z1)."""
    return surface(name, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], col, **kw)


def ramp_x(name, x0, z0, x1, z1, y0, y1, col, **kw):
    return surface(name, [(x0, y0, z0), (x1, y0, z1), (x1, y1, z1), (x0, y1, z0)], col, **kw)


def surface_mesh(name, faces, col, kind="floor", grip=1.0, no_recover=False):
    """One drivable surface made of several faces, each a list of (x, y, z) corners."""
    bm = bmesh.new()
    for corners in faces:
        bm.faces.new([bm.verts.new(c) for c in corners])
        SURFACES.append((kind, [(corners[0], corners[i], corners[i + 1]) for i in range(1, len(corners) - 1)]))
    obj = new_object("Surface." + name, bm, None, col)
    obj["kind"], obj["grip"], obj["no_recover"] = kind, grip, no_recover
    return obj


def hump(name, a, b, top, col, base=.07, flat=.012, **kw):
    """The bump a car feels driving over something thin lying on the floor (a hose, a handle), from a to b."""
    a, b = Vector((*a, 0)), Vector((*b, 0))
    along = (b - a).normalized()
    across = Vector((-along.y, along.x, 0))
    profile = [(-base, 0), (-flat, top * .88), (0, top), (flat, top * .88), (base, 0)]
    rows = [[p + across * o + Vector((0, 0, z * k)) for o, z in profile]
            for p, k in ((a - along * base, 0), (a, 1), (b, 1), (b + along * base, 0))]
    surface_mesh(name, [(r[i], r[i + 1], s[i + 1], s[i]) for r, s in zip(rows, rows[1:]) for i in range(4)], col, **kw)


def under_ramp(name, low, high, half, col, clear=.06):
    """Solid boxes inside a ramp, so nothing drives into its side. low and high are the (x, y, z) middles of its two
    ends; the boxes stop where there is room (clear) to drive underneath. They stay below the nose of a car on the ramp."""
    (x0, y0, z0), (x1, y1, z1) = low, high
    length = math.hypot(x1 - x0, y1 - y0)
    slope, step = (z1 - z0) / length, .04
    for i in range(int(length / step + .5)):
        s0, s1 = i * step, min(length, (i + 1) * step)
        top = z0 + slope * (s0 - .04) - .005
        if slope * s0 > clear:
            break
        if top < z0 + .005:
            continue
        a, b = (x0 + (x1 - x0) * s0 / length, y0 + (y1 - y0) * s0 / length), (x0 + (x1 - x0) * s1 / length, y0 + (y1 - y0) * s1 / length)
        wide, deep = (0, half) if abs(x1 - x0) > abs(y1 - y0) else (half, 0)
        collider(f"Collide.{name}.under.{i}", min(a[0], b[0]) - wide, max(a[0], b[0]) + wide,
                 min(a[1], b[1]) - deep, max(a[1], b[1]) + deep, z0, top, col)


def heights_at(x, y):
    out = []
    for _, tris in SURFACES:
        for a, b, c in tris:
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-12:
                continue
            l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
            l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
            l3 = 1 - l1 - l2
            if min(l1, l2, l3) >= -1e-6:
                out.append(l1 * a[2] + l2 * b[2] + l3 * c[2])
    return out


def snap_route(points):
    """Put each centreline sample on the surface nearest its height hint (bench top
    rather than the floor beneath it, the plank rather than the floor under it)."""
    for p in points:
        options = [h for h in heights_at(p.x, p.y) if abs(h - p.z) < .1]
        if options:
            p.z = min(options, key=lambda h: abs(h - p.z))


def collider(name, x0, x1, y0, y1, z0, z1, col, rot_z=0.0):
    """Invisible solid box. Rotated boxes take their centre from the given extents."""
    return box(name, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), None, col, rot_z=rot_z)


def wall_curve(name, points, width, height, col):
    """A rail or wall polyline the cars bump into (exported as short box colliders)."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for sp, p in zip(spline.points, points):
        sp.co = (p.x, p.y, 0, 1)
    obj = bpy.data.objects.new(name, curve)
    obj["wall_width"], obj["wall_height"] = width, height
    col.objects.link(obj)
    return obj


def frames(centre):
    """Unit tangent and left normal at each centreline sample."""
    n = len(centre)
    out = []
    for i in range(n):
        t = Vector((centre[(i + 1) % n].x - centre[i - 1].x, centre[(i + 1) % n].y - centre[i - 1].y, 0)).normalized()
        out.append((t, Vector((-t.y, t.x, 0))))
    return out


def runs(mask):
    """Index runs (start, stop) where mask is true, treating the list as a loop."""
    n = len(mask)
    if all(mask):
        return [(0, n)]
    first = next(i for i in range(n) if not mask[i])
    out, start = [], None
    for k in range(1, n + 1):
        i = (first + k) % n
        if mask[i] and start is None:
            start = first + k
        if not mask[i] and start is not None:
            out.append((start, first + k))
            start = None
    if start is not None:
        out.append((start, first + n + 1))
    return out


def unfolded(centre, fr, run, off):
    """The run, cut short where tape this far from the middle would fold back over itself on the inside of a bend."""
    n = len(centre)

    def forward(i):
        a, b = (centre[j % n] + fr[j % n][1] * off for j in (i, i + 1))
        return (b - a).dot(centre[(i + 1) % n] - centre[i % n]) > 0

    s0, s1 = run
    while s1 - s0 > 3 and not all(forward(i) for i in range(max(s0, s1 - 8), s1 - 1)):
        s1 -= 1
    while s1 - s0 > 3 and not all(forward(i) for i in range(s0, min(s1 - 1, s0 + 8))):
        s0 += 1
    return s0, s1


def beside_route(centre, fr, run, offset):
    """The line this far to the side of the route, over an index run, with the corners eased out of it."""
    n = len(centre)
    line = [Vector((centre[k % n].x, centre[k % n].y)) + Vector((fr[k % n][1].x, fr[k % n][1].y)) * offset for k in range(run[0], run[1])]
    far = [0.0]
    for a, b in zip(line, line[1:]):
        far.append(far[-1] + (b - a).length)
    count = max(2, round(far[-1] / .012))
    path, j = [], 0
    for k in range(count + 1):
        want = far[-1] * k / count
        while j < len(far) - 2 and far[j + 1] < want:
            j += 1
        path.append(line[j].lerp(line[j + 1], (want - far[j]) / max(1e-9, far[j + 1] - far[j])))
    for _ in range(40):
        path = [path[0]] + [(a + b * 2 + c) / 4 for a, b, c in zip(path, path[1:], path[2:])] + [path[-1]]
    return path


def rail_mesh(name, pts, side, mat, col):
    """Timber batten along a polyline; side=+1 puts it to the left of the direction of travel."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    profile = [(-RAIL_W / 2, 0), (-RAIL_W / 2, RAIL_H), (RAIL_W / 2, RAIL_H), (RAIL_W / 2, 0)]
    rings, dist = [], 0.0
    for i, p in enumerate(pts):
        q, r = pts[min(i + 1, len(pts) - 1)], pts[max(i - 1, 0)]
        t = Vector((q.x - r.x, q.y - r.y, 0)).normalized()
        nrm = Vector((-t.y, t.x, 0))
        if i:
            dist += (p - pts[i - 1]).length
        rings.append(([bm.verts.new((p.x + nrm.x * w, p.y + nrm.y * w, h)) for w, h in profile], dist))
    for (r0, d0), (r1, d1) in zip(rings, rings[1:]):
        for j in range(3):
            f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
            for loop, uv in zip(f.loops, ((d0 / .5, j / 3), (d1 / .5, j / 3), (d1 / .5, (j + 1) / 3), (d0 / .5, (j + 1) / 3))):
                loop[uv_layer].uv = uv
    for ring, _ in (rings[0], rings[-1]):
        bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_object(name, bm, mat, col)
    obj["custom_uv"] = True
    return obj


def tape_piece(bm, uv_layer, a, b, width, z, tile, rnd):
    """One straight piece of tape from a to b (plan view), its ends torn: a little askew, a little ragged."""
    along = (b - a).normalized()
    across = Vector((-along.y, along.x))

    def end(p):
        askew, count = rnd.uniform(-.004, .004), rnd.choice((7, 8, 9))
        rough = [p + across * s * width / 2 + along * (askew * s + (rnd.uniform(-.0013, .0013) if abs(s) < 1 else 0)) for s in (1 - 2 * k / count for k in range(count + 1))]
        return rough

    points = end(a) + end(b)[::-1]
    f = bm.faces.new([bm.verts.new((p.x, p.y, z)) for p in points])
    f.normal_update()
    u0 = rnd.random()               # each piece starts somewhere else in the pattern
    for loop, p in zip(f.loops, points):
        loop[uv_layer].uv = (u0 + (p - a).dot(along) / tile, .5 - (p - a).dot(across) / width)
    if f.normal.z < 0:
        f.normal_flip()


def hand_tape(name, corners, mat, col, width=.03, tile=.72, z=.0007, lengths=(.18, .40), bow=.016, stray=.005):
    """Tape along a line of corners. It is laid the way a person does it: straight pieces of uneven length, none quite in
    line, with overlaps. Tape will not turn a corner, so a bend is made of short pieces (none more than `bow` off it)."""
    rnd = random.Random(name)
    corners = [Vector(c) for c in corners]
    edge = [corners[0]]
    for a, b in zip(corners, corners[1:]):
        count = max(1, round((b - a).length / .02))
        edge += [a.lerp(b, k / count) for k in range(1, count + 1)]
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    k = piece = 0
    while k < len(edge) - 1:
        want = rnd.uniform(*lengths)
        j = k + 1
        while j < len(edge) - 1 and (edge[j] - edge[k]).length < want:
            chord = (edge[j + 1] - edge[k]).normalized()
            if max(abs((p - edge[k]).x * chord.y - (p - edge[k]).y * chord.x) for p in edge[k:j + 2]) > bow:
                break
            j += 1
        a, b = edge[k], edge[j]
        along = (b - a).normalized()
        across = Vector((-along.y, along.x))
        a = a + across * rnd.uniform(-stray, stray) - along * rnd.uniform(.004, .014)
        b = b + across * rnd.uniform(-stray, stray) + along * rnd.uniform(.004, .014)
        # Neighbours overlap, so they lie at different heights.
        tape_piece(bm, uv_layer, a, b, width, z + .00025 * (piece % 2), tile, rnd)
        k, piece = j, piece + 1
    obj = new_object(name, bm, mat, col)
    obj["custom_uv"] = True
    return obj


def tape_arrow(name, centre, fr, near, mat, col, size=.15, width=.022, z=.0007):
    """An arrow of three pieces of tape in the middle of the floor road, pointing the way round."""
    rnd = random.Random(name)
    i = min((i for i in range(len(centre)) if centre[i].z < .004), key=lambda i: math.hypot(centre[i].x - near[0], centre[i].y - near[1]))
    lean = rnd.uniform(-.09, .09)
    turned = lambda v, a: Vector((v.x * math.cos(a) - v.y * math.sin(a), v.x * math.sin(a) + v.y * math.cos(a)))
    ahead = turned(fr[i][0], lean)
    tip = Vector(centre[i][:2]) + ahead * size / 2
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    tape_piece(bm, uv_layer, tip - ahead * size, tip - ahead * .006, width, z, .2, rnd)
    for k, s in enumerate((1, -1)):
        arm = turned(-ahead, s * (.72 + rnd.uniform(-.08, .08)))
        tape_piece(bm, uv_layer, tip + ahead * .006 - arm * .008, tip + arm * size * rnd.uniform(.52, .62), width, z + .00025 * (k + 1), .2, rnd)
    obj = new_object(name, bm, mat, col)
    obj["custom_uv"] = True
    return obj


def in_gap(p):
    return any(x0 <= p.x <= x1 and y0 <= p.y <= y1 for (x0, x1), (y0, y1) in RAIL_GAPS)


def route_curve(points, col):
    curve = bpy.data.curves.new("TrackCentre", "CURVE")
    curve.dimensions = "3D"
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for sp, p in zip(spline.points, points):
        sp.co = (p.x, p.y, p.z, 1)
    spline.use_cyclic_u = True
    obj = bpy.data.objects.new("TrackCentre", curve)
    obj["half_width"] = ROAD_HALF_WIDTH
    col.objects.link(obj)
    return obj

# ------------------------------------------------------------------ props
# Each prop: the blockout objects (by name, or name prefix followed by ".") that make it up.
# "drive_on" props are part of the course: the car drives on invisible faces in the
# Surfaces collection, so keep their driving faces where they are when you reshape them.
PROPS = {
    "GarageDoor": (["GarageDoor"], False),
    "Pegboard": (["Pegboard", "PegTool", "Hammer"], False),
    "Vice": (["Vice"], False),
    "BenchClutter": (["BenchBox"], False),
    "BenchDivider": (["BenchDivider"], False),
    "BenchToolChest": (["BenchChest"], False),
    "Drawer": (["Drawer", "Wedge"], True),
    "PaintTins": (["BenchTin", "TippedTin"], False),
    "Scooter": (["Scooter"], True),
    "ScooterCrate": (["Crate.top", "Crate.side", "Crate.slat"], True),
    "Hose": (["Hose"], False),
    "Mower": (["Mower"], True),
    "MowerBlade": (["MowerBlade"], False),   # the blade, split off so the game can spin it (make_spinner)
    "ShortcutTyre": (["ShortcutTyre", "TyreRamp"], True),
    "TyreStack": (["TyreStack"], False),
    "MopBucket": (["MopBucket", "Mop"], False),
    "CleaningShelf": (["CleanShelf", "Bottle", "WaxTin", "Chamois"], False),
    "WashBucket": (["WashBucket"], False),
    "PressureWasher": (["PressureWasher"], False),
    "Bike": (["Bike"], False),
    "OilDrum": (["OilDrum"], False),
    "ToolChest": (["ToolChest"], False),
    "JerryCan": (["JerryCan"], False),
    "CableReel": (["CableReel"], False),
    "CardboardBoxes": (["Crate.a", "Crate.b"], False),
    "Bucket": (["Bucket"], False),
    "Broom": (["Broom"], False),
    "UnderBenchJunk": (["UnderBench", "Spanner"], False),
    "RampBags": (["RampBags"], False),
    "RampCrate": (["RampCrate"], False),
}


def prop_parts(visual, prefixes):
    return [o for o in visual.all_objects if o.type == "MESH" and
            any(o.name == p or o.name.startswith(p + ".") for p in prefixes)]


def library_props():
    if not os.path.exists(PROPS_PATH):
        return set()
    with bpy.data.libraries.load(PROPS_PATH) as (src, _):
        return set(src.collections)


def make_spinner(anchor):
    """The mower blade as one movable mesh (collection Spinner), spun by the game. Its parts are appended
    from Prop.MowerBlade in props.blend, turned the way the mower is, and authored around the spindle axis."""
    linked = bpy.data.collections.get(("Prop.MowerBlade", PROPS_PATH)) or next(
        c for c in bpy.data.collections if c.name == "Prop.MowerBlade" and c.library)
    offset = Vector(linked.instance_offset)
    wanted = [o.name for o in linked.all_objects if o.type == "MESH"]
    with bpy.data.libraries.load(PROPS_PATH, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in wanted]
    parts = [o for o in dst.objects if o is not None]
    turn = Matrix.Rotation(math.radians(MOWER["turn"]), 4, "Z")
    bm = bmesh.new()
    slots = []
    for o in parts:
        piece = bmesh.new()
        piece.from_mesh(o.data)
        bmesh.ops.transform(piece, matrix=turn @ Matrix.Translation(-offset) @ o.matrix_basis, verts=piece.verts)
        for face in piece.faces:
            material = o.material_slots[face.material_index].material
            # The shed's own material of that name, not the ".001" copy that came with the part.
            material = bpy.data.materials.get(material.name.split(".0")[0]) or material
            if material not in slots:
                slots.append(material)
            face.material_index = slots.index(material)
        tmp = bpy.data.meshes.new("_blade_piece")
        piece.to_mesh(tmp)
        piece.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    mesh = bpy.data.meshes.new("Mower.blade.spin")
    bm.to_mesh(mesh)
    bm.free()
    for material in slots:
        mesh.materials.append(material)
    blade = bpy.data.objects.new("Mower.blade.spin", mesh)
    blade.location = anchor
    bpy.data.collections["Spinner"].objects.link(blade)
    for o in parts:
        bpy.data.objects.remove(o)


def make_props(visual):
    """Swap the blockout props for collections linked from props.blend.
    Blockouts are only written to props.blend for props it does not have yet."""
    have = library_props()
    placed, seed = [], []
    for name, (prefixes, drive_on) in PROPS.items():
        parts = prop_parts(visual, prefixes)
        if not parts:
            raise RuntimeError(f"No blockout objects for prop {name}")
        corners = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
        anchor = Vector(((min(c.x for c in corners) + max(c.x for c in corners)) / 2,
                         (min(c.y for c in corners) + max(c.y for c in corners)) / 2, min(c.z for c in corners)))
        parent = parts[0].users_collection[0]   # Visual, or Overhead for things you drive under
        col = bpy.data.collections.new("Prop." + name)
        col["drive_on"] = drive_on
        for o in parts:
            link(o, col)
            o.location -= anchor
        placed.append((name, anchor, parent))
        if col.name not in have:
            seed.append(col)
    if seed:
        tmp = os.path.join(HERE, "_props_seed.blend")
        bpy.data.libraries.write(tmp, set(seed), path_remap="RELATIVE_ALL", fake_user=True)
        import subprocess
        subprocess.run([bpy.app.binary_path, "-b", "--factory-startup", "-P", os.path.abspath(__file__),
                        "--", "--merge-props", tmp], check=True)
        os.remove(tmp)
        print(f"Added {len(seed)} blockout props to {PROPS_PATH}")
    # Drop the blockouts and link the library versions in their place.
    for name, _, _ in placed:
        col = bpy.data.collections["Prop." + name]
        for o in list(col.objects):
            bpy.data.objects.remove(o)
        bpy.data.collections.remove(col)
    names = ["Prop." + name for name, _, _ in placed]
    with bpy.data.libraries.load(PROPS_PATH, link=True, relative=True) as (src, dst):
        dst.collections = [n for n in names if n in src.collections]
    for name, anchor, parent in placed:
        col = bpy.data.collections.get(("Prop." + name, PROPS_PATH)) or next(
            c for c in bpy.data.collections if c.name == "Prop." + name and c.library)
        if name == "MowerBlade":
            make_spinner(anchor)
            continue
        empty = bpy.data.objects.new(name, None)
        empty.instance_type = "COLLECTION"
        empty.instance_collection = col
        empty.location = anchor
        empty.rotation_euler.z = math.radians(MOWER["turn"]) if name == "Mower" else 0
        empty.empty_display_size = .1
        parent.objects.link(empty)


# Scenery the cars bump into: prop (or, for things built here, None), the parts of it that are solid (by the start of
# their name), the height it stands at, and what differs from solid_scenery's usual settings.
SCENERY = [("MopBucket", ("MopBucket",), 0, {}), ("CleaningShelf", ("CleanShelf", "CleaningShelf"), 0, {}),
           ("WashBucket", ("WashBucket",), 0, {}), ("PressureWasher", ("PressureWasher",), 0, {}), ("Bike", ("Bike",), 0, {}),
           ("OilDrum", ("OilDrum",), 0, {}),
           # The car would be out of sight under the chest or the mower's deck, so those are solid down to the ground.
           ("ToolChest", ("ToolChest",), 0, {"reach": .11}),
           ("Mower", ("Mower.deck", "Mower.wheel", "Mower.chute"), 0, {"reach": .4, "high": .2, "whole": True}),
           ("Mower", ("Mower.handle.lower", "Mower.handle.knob", "Mower.catcher"), 0, {}),
           ("JerryCan", ("JerryCan",), 0, {}), ("CableReel", ("CableReel",), 0, {}), ("CardboardBoxes", ("CardboardBoxes",), 0, {}),
           ("Bucket", ("Bucket",), 0, {}), ("Broom", ("Broom",), 0, {}), ("UnderBenchJunk", ("UnderBenchJunk",), 0, {}),
           ("Hose", ("Hose.coil", "Hose.nozzle"), 0, {}),
           ("Scooter", ("Scooter.wheel.steer", "Scooter.fork", "Scooter.column"), 0, {}),
           # Soft bags bulge out just above the height of a car, so they are measured a little higher.
           ("RampBags", ("RampBags.bag.0", "RampBags.pot.0", "RampBags.pot.2", "RampBags.pot.3", "RampBags.can.body"), 0, {"body": .06}),
           ("RampCrate", ("RampCrate.box.side", "RampCrate.box.end", "RampCrate.can.body"), 0, {}),
           ("GarageDoor", ("GarageDoor.track",), 0, {}), ("TyreStack", ("TyreStack",), 0, {"high": .35}),
           (None, ("Spare tyre", "Cone"), 0, {"high": .35}),
           (None, ("WorkLight", "Torch"), 0, {}),
           ("BenchClutter", ("BenchClutter",), BENCH["top"], {}), ("BenchDivider", ("BenchDivider.plane.sole",), BENCH["top"], {"least": .006}),
           ("BenchDivider", ("BenchDivider",), BENCH["top"], {}),
           ("PaintTins", ("PaintTins",), BENCH["top"], {"high": .2, "least": .006}), ("Vice", ("Vice",), BENCH["top"], {"high": .15, "reach": .03})]


def tidy_hull(points, slack=.002):
    """The convex outline round some points, without the corners that change it by less than `slack` metres."""
    flat = [Vector(p) for p in {(round(x, 3), round(y, 3)) for x, y in points}]
    hull = [flat[i] for i in convex_hull_2d(flat)] if len(flat) > 2 else []
    while len(hull) > 4:
        def bulge(i):
            a, p, b = hull[i - 1], hull[i], hull[(i + 1) % len(hull)]
            t = b - a
            return abs(t.x * (p.y - a.y) - t.y * (p.x - a.x)) / max(t.length, 1e-9)
        i = min(range(len(hull)), key=bulge)
        if bulge(i) > slack:
            break
        hull.pop(i)
    return hull


def hull_area(hull):
    return abs(sum(a.x * b.y - b.x * a.y for a, b in zip(hull, hull[1:] + hull[:1]))) / 2


def in_hull(p, hull, slack):
    """Is p inside the outline, or within `slack` of it?"""
    turn = 1 if sum(a.x * b.y - b.x * a.y for a, b in zip(hull, hull[1:] + hull[:1])) > 0 else -1
    return all(turn * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) >= -slack * (b - a).length
               for a, b in zip(hull, hull[1:] + hull[:1]))


def hull_collider(name, hull, z0, z1, col):
    """Invisible solid with a convex outline, upright from z0 to z1. The exporter reads the outline off its lower ring."""
    bm = bmesh.new()
    low, high = ([bm.verts.new((p.x, p.y, z)) for p in hull] for z in (z0, z1))
    n = len(hull)
    bm.faces.new(low[::-1])
    bm.faces.new(high)
    for k in range(n):
        bm.faces.new((low[k], low[(k + 1) % n], high[(k + 1) % n], high[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_object(name, bm, None, col)
    o["outline"] = n
    return o


def mesh_slice(edges, z0, z1):
    """Plan position and height of everything the edges touch between two heights."""
    out = []
    for a, b in edges:
        out += [(p.x, p.y, p.z) for p in (a, b) if z0 <= p.z <= z1]
        for z in (z0, z1):
            if (a.z - z) * (b.z - z) < 0:
                p = a.lerp(b, (z - a.z) / (b.z - a.z))
                out.append((p.x, p.y, z))
    return out


def solid_scenery(col, low=.002, body=.026):
    """Colliders for the scenery, measured from the models themselves: the outline of each part at the height of a car's
    body (`body` above the ground), and the outline of what is above that where it differs, as on a tyre or a cone.
    Settings: `high`, how far up it is solid (all the way, unless given); `reach`, parts that start lower than this are solid down to the ground;
    `least`, the lowest thing worth bumping into; `body`, a height of its own to measure up to;
    `whole`, use the outline of all of the part, not just up to `high`."""
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for inst in depsgraph.object_instances:
        if inst.object.type != "MESH":
            continue
        name, prop = inst.object.original.name, inst.parent.original.name if inst.is_instance else None
        found = next((s for s in SCENERY if s[0] == prop and name.startswith(s[1])), None)
        upright = prop == name == "ShortcutTyre"
        if not found and not upright:
            continue
        mesh, mw = inst.object.to_mesh(), inst.matrix_world.copy()
        at = [mw @ v.co for v in mesh.vertices]
        edges = [(at[i], at[j]) for i, j in (e.vertices for e in mesh.edges)]
        inst.object.to_mesh_clear()
        if upright:
            solid_upright_tyre(edges, col)
        else:
            parts.setdefault(name.split(".tuft")[0], (found[2], found[3], []))[2].extend(edges)
    solids = []
    for name, (base, how, edges) in parts.items():
        high, reach, least = how.get("high"), how.get("reach", .055), how.get("least", .012)
        split = how.get("body", body)
        levels = [low, split, high] if high else [low, split, .10, 1.0]
        bands = []
        for z0, z1 in zip(levels, levels[1:]):
            points = mesh_slice(edges, base + z0, base + (9 if how.get("whole") and z1 == high else z1))
            hull = tidy_hull({(round(x, 4), round(y, 4)) for x, y, _ in points})
            if len(hull) < 3 or hull_area(hull) < 1e-5 or max((a - b).length for a in hull for b in hull) < .014:
                continue                                    # nothing here, or only a speck such as a drip of paint
            band = [hull, min(z for *_, z in points), min(base + z1, max(z for *_, z in points))]
            last = bands[-1] if bands else None
            if last and all(in_hull(p, b, .002) for a, b in ((hull, last[0]), (last[0], hull)) for p in a):
                last[0], last[2] = max(last[0], hull, key=hull_area), band[2]
            else:
                bands.append(band)
        if not bands or bands[-1][2] - base < least:
            continue
        # What hangs just above the ground is solid all the way down to it.
        if bands[0][1] < base + reach:
            bands[0][1] = base
        solids += [(name + ("", ".above", ".top")[k], *b) for k, b in enumerate(bands) if b[1] < b[2]]
    # A part standing inside a bigger one needs no solid of its own.
    solids.sort(key=lambda s: -hull_area(s[1]))
    kept = []
    for name, hull, z0, z1 in solids:
        if any(a0 <= z0 + .002 and a1 >= z1 - .03 and all(in_hull(p, other, .004) for p in hull) for _, other, a0, a1 in kept):
            continue
        kept.append((name, hull, z0, z1))
        hull_collider(f"Collide.{name}", hull, z0, z1, col)
    print(f"Solid scenery: {len(kept)} solids")


def solid_upright_tyre(edges, col, step=.026):
    """The standing tyre of the shortcut in layers, so that it curves in towards the floor as the rubber does. The way
    through the hole and what is above and below it have boxes of their own."""
    x, gap, top = TYRE["x"], TYRE["gap"], 2 * TYRE["outer"]
    count = round(top / step)
    for k in range(count):
        z0, z1 = top * k / count, top * (k + 1) / count
        points = mesh_slice(edges, z0, z1)
        for name, side in (("left", -1), ("right", 1)):
            hull = tidy_hull({(round(px, 4), round(py, 4)) for px, py, _ in points if side * (px - x) >= gap} |
                             {(round(x + side * gap, 4), round(py, 4)) for px, py, _ in points if abs(px - x) < gap})
            if len(hull) > 2 and hull_area(hull) > 1e-5:
                hull_collider(f"Collide.Tyre.{name}.{k}", hull, z0, z1, col)


def merge_props(tmp):
    """Run in a second Blender: append new blockout props into props.blend, set out in a row."""
    if os.path.exists(PROPS_PATH):
        bpy.ops.wm.open_mainfile(filepath=PROPS_PATH)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.unit_settings.system = "METRIC"
        bpy.context.scene.render.engine = "CYCLES"
        bpy.context.scene.view_settings.view_transform = "AgX"
        bpy.ops.wm.save_as_mainfile(filepath=PROPS_PATH)
    # Existing props keep their place; new ones go in a row after them along +X.
    x = .0
    for c in bpy.data.collections:
        for o in c.all_objects:
            if o.type == "MESH":
                x = max(x, max((o.matrix_world @ Vector(v)).x for v in o.bound_box) + .4)
    with bpy.data.libraries.load(tmp, link=False) as (src, dst):
        dst.collections = list(src.collections)
    for col in dst.collections:
        objs = list(col.all_objects)
        x0 = min((o.matrix_world @ Vector(v)).x for o in objs for v in o.bound_box)
        x1 = max((o.matrix_world @ Vector(v)).x for o in objs for v in o.bound_box)
        shift = Vector((x - x0, 0, 0))
        for o in objs:
            o.location += shift
        col.instance_offset = shift   # where the prop's anchor sits in this file
        col.use_fake_user = True
        bpy.context.scene.collection.children.link(col)
        col.asset_mark()
        x += x1 - x0 + .4
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=PROPS_PATH)


# ------------------------------------------------------------------ scene
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    tex = make_textures()

    visual, bake_only, lights, route_col, collide, markers, surfaces, loose, spinner = (collection(n) for n in
        ("Visual", "BakeOnly", "Lights", "Route", "Collision", "Markers", "Surfaces", "Loose", "Spinner"))
    pedal_col, gym = collection("Pedal"), collection("Gym")
    legacy_tape = collection("LegacyAreaTape")
    legacy_tape.hide_render = True
    overhead = bpy.data.collections.new("Overhead")
    visual.children.link(overhead)
    for c in (collide, markers, route_col, surfaces):
        c.hide_render = True
        c.hide_viewport = False

    m = {
        "concrete": material("Concrete floor", tex["concrete"], roughness=.82, tile=2.1),
        "epoxy": material("Track epoxy", tex["epoxy"], roughness=.35, tile=.8),
        "hazard": material("Hazard tape", None, roughness=.5),
        "masking": material("Masking tape", None, roughness=.7),
        "aluminium": material("Aluminium", None, (.70, .71, .72), roughness=.42, metallic=1),
        "chequer": material("Start chequer", None, roughness=.5),
        "timber": material("Pine batten", None, roughness=.62, tile=.6),
        "bench": material("Workbench timber", None, colour=(.85, .72, .58), roughness=.58, tile=.9),
        "ply": material("Plywood plank", None, roughness=.66, tile=.7),
        "crate": material("Crate pine", None, colour=(.9, .8, .66), roughness=.7, tile=.45),
        "peg": material("Pegboard", None, roughness=.8, tile=.5),
        "plaster": material("Shed wall", None, roughness=.9, tile=.95),
        "door": material("Garage door", None, roughness=.45, metallic=.4, tile=.55),
        "red": material("Tool chest red", None, colour=(.62, .05, .04), roughness=.32, tile=.5),
        "steel": material("Brushed steel", None, colour=(.62, .63, .64), roughness=.3, metallic=1, tile=.4),
        "blade": material("Mower blade steel", None, colour=(.4, .41, .42), roughness=.38, metallic=1, tile=.25),
        "drawer": material("Drawer steel grey", None, colour=(.42, .45, .47), roughness=.4, metallic=.6, tile=.4),
        "mower": material("Mower green", None, colour=(.07, .3, .1), roughness=.4, tile=.5),
        "drum": material("Oil drum blue", None, colour=(.05, .17, .45), roughness=.38, tile=.6),
        "rubber": material("Tyre rubber", None, roughness=.9, tile=.3),
        "grip": material("Scooter grip tape", None, roughness=.95, tile=.2),
        "scooter": material("Scooter teal", None, colour=(.03, .42, .45), roughness=.3, metallic=.3, tile=.4),
        "brick": material("Brick", None, roughness=.85, tile=.2),
        "card": material("Cardboard", None, roughness=.85, tile=.6),
        "packing": material("Parcel tape", None, roughness=.4),
        "print": material("Printed label", None, roughness=.6),
        "galvanised": material("Galvanised steel", None, roughness=.45, metallic=1),
        "sawdust": material("Sawdust", None, (.85, .70, .48), roughness=.95),
        "can_g": material("Paint tin green", None, colour=(.1, .38, .18), roughness=.35, tile=.3),
        "can_w": material("Paint tin white", None, colour=(.85, .84, .8), roughness=.35, tile=.3),
        "can_o": material("Paint tin orange", None, colour=(.85, .35, .05), roughness=.35, tile=.3),
        "spill_g": material("Spilt paint green", None, (.1, .42, .2), roughness=.12),
        "spill_w": material("Spilt paint white", None, (.88, .87, .83), roughness=.12),
        "spill_o": material("Spilt paint orange", None, (.9, .38, .06), roughness=.12),
        "oil": material("Oil stain", None, (.05, .045, .04), roughness=.25),
        "jerry": material("Jerry can red", None, colour=(.55, .06, .04), roughness=.45, tile=.4),
        "black": material("Black plastic", None, (.03, .03, .03), roughness=.55),
        "hose": material("Garden hose green", None, (.12, .5, .12), roughness=.4),
        "yellow": material("Tool handle yellow", None, (.85, .62, .05), roughness=.45),
        "blue": material("Bottle blue", None, (.1, .3, .75), roughness=.25),
        "pink": material("Bottle pink", None, (.85, .25, .45), roughness=.25),
        "wedge": material("Rubber wedge orange", None, (.85, .3, .05), roughness=.7),
        "sponge": material("Sponge yellow", None, roughness=.95, tile=.08),
        "lumber": material("Sawn lumber", None, (.6, .48, .34), roughness=.85),
        "foam": material("Foam roller blue", None, (.10, .27, .62), roughness=.65),
        "leaf": material("Dry leaf", None, (.4, .22, .1), roughness=.8),
        "leaf_dark": material("Dry leaf dark", None, (.2, .12, .06), roughness=.8),
        "leaf_green": material("Dry leaf green", None, (.25, .25, .1), roughness=.8),
        "shaving": material("Wood shaving", None, (.7, .5, .3), roughness=.8),
        "block": material("Concrete block", None, (.45, .43, .4), roughness=.9),
        "grit": material("Grit", None, (.4, .38, .35), roughness=.9),
        "blind": material("Blind", None, (.5, .5, .5), roughness=1),      # its own: the bake changes the wall's
        "yard": material("Yard", None, (.2, .18, .15), roughness=1),
        "cloth": material("Microfibre cloth blue", None, (.15, .35, .7), roughness=.95),
        "rope": material("Rope", None, (.7, .6, .45), roughness=.95),
        "string": material("Mop strings", None, (.8, .78, .7), roughness=.95),
        "bike": material("Bike frame red", None, colour=(.5, .07, .07), roughness=.3, metallic=.3, tile=.4),
        "chrome": material("Chrome", None, (.8, .8, .82), roughness=.15, metallic=1),
        "glass": material("Window frame", None, (.85, .85, .82), roughness=.5),
        "sky": material("Daylight outside", None, (.7, .85, 1), emission=((.75, .86, 1), 3.0)),
        "leak": material("Daylight under the door", None, (1, .95, .85), emission=((1, .93, .8), 6.0)),
        "lamp": material("Lit lamp", None, (1, 1, 1), emission=((1, .90, .72), 6.0)),
        "lamp_rim": material("Lit lamp rim", None, (1, .9, .75), emission=((1, .70, .38), 1.6)),
        "belt": material("Treadmill belt", None, (.06, .06, .065), roughness=.8),
        "iron": material("Kettlebell iron", None, (.05, .05, .055), roughness=.55),
        "robot": material("Robot vacuum shell", None, (.44, .44, .425), roughness=.38),
        "robot_trim": material("Robot vacuum trim", None, (.30, .31, .33), roughness=.4),
        "robot_lid": material("Robot vacuum lid", None, (.035, .036, .040), roughness=.24),
        "bar": material("Barbell steel", None, (.56, .57, .58), roughness=.27, metallic=.62),
        "knurl": material("Barbell grip", None, (.30, .305, .31), roughness=.5, metallic=.5),
        "robot_light": material("Robot vacuum light", None, (.03, .05, .06), roughness=.3),
        "amber": material("Vacuum lamp", None, (.9, .42, .05), roughness=.3),
        "tube": material("Fluorescent tube", None, (1, 1, 1), emission=((.95, .98, 1), 8.0)),
    }
    for mat in m.values():
        dress(mat)
    L = loose   # movable props: exported separately, moved by the game physics

    # ------------------------------------------------------------- the room
    fx0, fx1 = FLOOR_X
    fy0, fy1 = FLOOR_Y
    box("Floor", (0, 0, -.025), (fx1 - fx0, fy1 - fy0, .05), m["concrete"], visual, keep={"+Z"})
    flat_surface("Floor", fx0, fx1, fy0, fy1, 0, surfaces)
    for name, x0, x1, y0, y1 in (("left", fx0 - .1, fx0 + .024, fy0, fy1), ("right", fx1, fx1 + .1, fy0, fy1),
                                 ("front", fx0, fx1, fy0 - .1, fy0), ("back", fx0, fx1, fy1, fy1 + .1)):
        collider(f"Collide.Wall.{name}", x0, x1, y0, y1, 0, 2.5, collide)
    # Back wall (+Y) with a window above the bench, x -.6..1.2, z 1.0..1.9.
    wy = fy1 + .05
    box("BackWall.low", (0, wy, .5), (fx1 - fx0, .1, 1.0), m["plaster"], visual, keep={"-Y", "+Z"})
    box("BackWall.high", (0, wy, 2.2), (fx1 - fx0, .1, .6), m["plaster"], visual, keep={"-Y", "-Z"})
    box("BackWall.left", ((fx0 - .6) / 2, wy, 1.45), (-.6 - fx0, .1, .9), m["plaster"], visual, keep={"-Y", "+X"})
    box("BackWall.right", ((1.2 + fx1) / 2, wy, 1.45), (fx1 - 1.2, .1, .9), m["plaster"], visual, keep={"-Y", "-X"})
    for x in (-.6, .3, 1.2):
        box(f"WindowMullion.{x}", (x, fy1 + .027, 1.45), (.05, .06, .9), m["glass"], visual)
    box("WindowSill", (.3, fy1 - .03, .99), (1.9, .12, .04), m["glass"], visual)
    wall_socket(m, visual, 1.62, fy1, .815)
    box("WindowHead", (.3, fy1 + .02, 1.9), (1.85, .06, .05), m["glass"], visual)
    sky = box("OutsideSky", (.3, fy1 + .6, 1.45), (2.6, .02, 1.4), m["sky"], bake_only)
    sky.visible_shadow = False
    # Left wall (-X) is the garage door.
    lx = fx0 - .05
    box("LeftWall.head", (lx, 0, 2.3), (.1, fy1 - fy0, .4), m["plaster"], visual, keep={"+X", "-Z"})
    box("LeftWall.front", (lx, (fy0 - 2.7) / 2, 1.05), (.1, -2.7 - fy0, 2.1), m["plaster"], visual, keep={"+X", "+Y"})
    box("LeftWall.back", (lx, (1.7 + fy1) / 2, 1.05), (.1, fy1 - 1.7, 2.1), m["plaster"], visual, keep={"+X", "-Y"})
    for i in range(6):
        z0 = .015 + i * .35
        box(f"GarageDoor.panel.{i}", (fx0 + .01, -.5, z0 + .17), (.025, 4.36, .33), m["door"], visual, bevel=.004)
    box("GarageDoor.handle", (fx0 + .04, -.5, .42), (.03, .22, .03), m["steel"], visual, bevel=.006)
    for y in (-2.72, 1.72):
        box(f"GarageDoor.track.{y}", (fx0 + .03, y, 1.1), (.05, .05, 2.2), m["steel"], visual)
    box("GarageDoor.gap", (fx0 + .002, -.5, .007), (.004, 4.3, .012), m["leak"], visual)
    # The two walls next to the camera are cut away to their first course of blocks, laid outside the floor.
    blocks = random.Random(12)
    for side, long in (("front", fx1 - fx0), ("right", fy1 - fy0)):
        count = round(long / .45) + 1
        for i in range(count):
            along_wall, tall = -long / 2 + (i + .5) * long / (count - 1) - (.22 if side == "front" else 0), .016 + blocks.uniform(-.003, .003)
            middle = NEAR_WALL / 2 + .001 + blocks.uniform(0, .003)
            where = (along_wall, fy0 - middle, tall / 2 - .02) if side == "front" else (fx1 + middle, along_wall, tall / 2 - .02)
            size = (.438, NEAR_WALL - .004, tall + .04)
            box(f"NearWall.{side}.{i}", where, size if side == "front" else (size[1], size[0], size[2]), m["block"], visual,
                rot_z=blocks.uniform(-.004, .004), bevel=.003)
        bed = (0, fy0 - NEAR_WALL / 2, -.012) if side == "front" else (fx1 + NEAR_WALL / 2, 0, -.012)
        box(f"NearWall.{side}.mortar", bed, (long + .3, NEAR_WALL, .03) if side == "front" else (NEAR_WALL, long + .3, .03), m["grit"], visual)
    # Past them, the yard: bare ground, seen only in the corner of the picture when a car hugs the wall.
    yard = 1.1
    box("Yard.front", (.5 * yard, fy0 - NEAR_WALL - yard / 2, -.05), (fx1 - fx0 + yard + .4, yard, .04), m["yard"], visual, keep={"+Z"})
    box("Yard.right", (fx1 + NEAR_WALL + yard / 2, .5 * NEAR_WALL, -.05), (yard, fy1 - fy0 + NEAR_WALL, .04), m["yard"], visual, keep={"+Z"})
    for wall in (box("Ceiling", (0, 0, 2.55), (fx1 - fx0 + .4, fy1 - fy0 + .4, .1), m["plaster"], bake_only, keep={"-Z"}),
                 box("FrontWall", (0, fy0 - .05 - NEAR_WALL, 1.25), (fx1 - fx0, .1, 2.5), m["plaster"], bake_only, keep={"+Y"}),
                 box("RightWall", (fx1 + .05 + NEAR_WALL, 0, 1.25), (.1, fy1 - fy0, 2.5), m["plaster"], bake_only, keep={"-X"})):
        wall["hide_from_camera"] = True
    # The back wall again, just outside it: the bake lets light through the real one (bake_lightmap in
    # export_garage.py), so these are what stops the sun. The key light, below, ignores all but the one behind the bench.
    # That one is as high as the bench, so that the space under it stays dark. The one past the corner covers the slit
    # where the near wall stands clear of the back one.
    for part in ("low", "high", "left", "right"):
        real = bpy.data.objects[f"BackWall.{part}"]
        more = .6 if part == "high" else 0          # above the ceiling, whose edge lets light through as the wall does
        box(f"Blind.{part}", real.location + Vector((0, .08, more / 2)), (real.dimensions.x, .02, real.dimensions.z + more), m["blind"], bake_only)["hide_from_camera"] = True
    box("Blind.corner", (fx1 + .3, wy + .08, 1.25), (.6, .02, 2.5), m["blind"], bake_only)["hide_from_camera"] = True
    box("Blind.bench", ((fx0 + BENCH["x1"]) / 2, wy + .11, .36), (BENCH["x1"] - fx0, .02, .72), m["blind"], bake_only)["hide_from_camera"] = True
    for x in (-1.6, 1.6):
        box(f"Strip light.{x}", (x, .2, 2.47), (1.2, .05, .03), m["tube"], bake_only)["hide_from_camera"] = True

    # --------------------------------------------------------- workbench
    b = BENCH
    top, t = b["top"], .05
    box("Bench.top.east", ((b["split"] + b["x1"]) / 2, (b["y0"] + b["y1"]) / 2, top - t / 2),
        (b["x1"] - b["split"], b["y1"] - b["y0"], t), m["bench"], visual, bevel=.004)
    # The west end of the top hangs over the dark run underneath; the game fades it when you drive below.
    box("Bench.top.west", ((b["x0"] + b["split"]) / 2, (b["y0"] + b["y1"]) / 2, top - t / 2),
        (b["split"] - b["x0"], b["y1"] - b["y0"], t), m["bench"], overhead, bevel=.004)
    flat_surface("Bench", b["x0"], b["x1"], b["y0"], b["y1"], top, surfaces, kind="bench")
    # Apron boards under the front edge keep the space beneath the bench in shadow.
    box("Bench.apron.east", ((b["split"] + b["x1"]) / 2, b["y0"] + .012, top - t - .07), (b["x1"] - b["split"], .022, .14), m["bench"], visual)
    box("Bench.apron.west", ((b["x0"] + b["split"]) / 2, b["y0"] + .012, top - t - .07), (b["split"] - b["x0"], .022, .14), m["bench"], overhead)
    box("Bench.back.west", ((b["x0"] + b["split"]) / 2, b["y1"] - .012, top - t - .2), (b["split"] - b["x0"], .022, .4), m["bench"], visual)
    for x in (-3.70, -1.0, 1.9):
        for y in (2.25, 3.13):
            box(f"Bench.leg.{x}.{y}", (x, y, (top - t) / 2), (.06, .06, top - t), m["bench"], visual)
            collider(f"Collide.BenchLeg.{x}.{y}", x - .03, x + .03, y - .03, y + .03, 0, top - t, collide)
    box("Bench.rail.back", ((b["x0"] + b["x1"]) / 2, 3.13, .12), (b["x1"] - b["x0"], .04, .06), m["bench"], visual)
    box("Pegboard", (-2.4, fy1 - .015, 1.15), (2.4, .02, .9), m["peg"], visual, keep={"-Y", "+Z", "-X", "+X", "-Z"})
    for i, (x, h) in enumerate(((-3.3, .26), (-3.05, .3), (-2.8, .22), (-2.5, .34), (-2.2, .24), (-1.9, .3), (-1.6, .2))):
        box(f"PegTool.{i}", (x, fy1 - .04, 1.45 - h / 2), (.03, .02, h), m["steel"] if i % 2 else m["yellow"], visual)
    box("Hammer.head", (-1.35, fy1 - .04, 1.5), (.12, .03, .04), m["steel"], visual)
    box("Hammer.handle", (-1.35, fy1 - .04, 1.36), (.025, .025, .26), m["timber"], visual)
    box("Vice.body", (1.7, 3.0, top + .07), (.16, .2, .12), m["steel"], visual, bevel=.01)
    box("Vice.jaw", (1.7, 2.86, top + .1), (.14, .05, .08), m["steel"], visual, bevel=.006)
    # Clutter on the west end of the top (over the dark run).
    # Together with BenchDivider it makes one row down the middle, so the way to the plank is round the far end.
    # Their real shapes are in model_props.py. Whatever stands over the dark run has to fade with the top.
    box("BenchBox", (-2.72, 2.70, top + .09), (1.30, .19, .18), m["card"], overhead)
    box("BenchDivider", (-1.73, 2.46, top + .09), (.64, .51, .18), m["ply"], visual)

    # Red tool chest on the bench, bottom drawer missing: it is lying on the bench as the track.
    cx0, cx1, cy0, cy1 = CHEST["x0"], CHEST["x1"], CHEST["y0"], CHEST["y1"]
    box("BenchChest", ((cx0 + cx1) / 2, (cy0 + cy1) / 2, top + .18), (cx1 - cx0, cy1 - cy0, .36), m["red"], visual, bevel=.008)
    box("BenchChest.slot", ((cx0 + cx1) / 2, cy0 - .001, top + .045), (cx1 - cx0 - .04, .004, .06), m["black"], visual)
    for i in range(3):
        z = top + .12 + i * .09
        box(f"BenchChest.handle.{i}", ((cx0 + cx1) / 2, cy0 - .012, z + .03), (.3, .02, .016), m["steel"], visual)
    collider("Collide.BenchChest", cx0, cx1, cy0, cy1, top, top + .36, collide)

    # Removed drawer, open side up, lying along the route. Rubber wedges get you over its ends.
    d = DRAWER
    dz0, w = top, d["wall"]
    box("Drawer.floor", ((d["x0"] + d["x1"]) / 2, (d["y0"] + d["y1"]) / 2, (dz0 + d["floor"]) / 2),
        (d["x1"] - d["x0"], d["y1"] - d["y0"], d["floor"] - dz0), m["drawer"], visual)
    box("Drawer.back", ((d["x0"] + d["x1"]) / 2, d["y1"] - w / 2, (dz0 + d["lip"]) / 2), (d["x1"] - d["x0"], w, d["lip"] - dz0), m["drawer"], visual)
    box("Drawer.front", ((d["x0"] + d["x1"]) / 2, d["y0"] + w / 2, (dz0 + .69) / 2), (d["x1"] - d["x0"], w, .69 - dz0), m["red"], visual)
    box("Drawer.handle", ((d["x0"] + d["x1"]) / 2, d["y0"] - .012, .665), (.3, .02, .016), m["steel"], visual)
    for x in (d["x0"], d["x1"] - w):
        box(f"Drawer.end.{x}", (x + w / 2, (d["y0"] + d["y1"]) / 2, (dz0 + d["lip"]) / 2), (w, d["y1"] - d["y0"], d["lip"] - dz0), m["drawer"], visual)
    for y0, y1, zt in ((d["y0"], d["y0"] + w, .69), (d["y1"] - w, d["y1"], d["lip"])):
        collider(f"Collide.Drawer.side.{y0}", d["x0"], d["x1"], y0, y1, dz0, zt, collide)
    for x in (d["x0"], d["x1"] - w):
        collider(f"Collide.Drawer.end.{x}", x, x + w, d["y0"], d["y1"], dz0, d["lip"] - .02, collide)
        flat_surface(f"Drawer.lip.{x}", x, x + w, d["y0"] + w, d["y1"] - w, d["lip"], surfaces, kind="drawer")
    flat_surface("Drawer.floor", d["x0"] + w, d["x1"] - w, d["y0"] + w, d["y1"] - w, d["floor"], surfaces, kind="drawer")
    wy0, wy1 = d["y0"] + d["wedge"], d["y1"] - d["wedge"]      # nearly the full width, so nobody meets the end wall
    for name, xa, za, xb, zb, base in (("in", d["x1"] + .12, top, d["x1"], d["lip"], top),
                                       ("out", d["x0"] + w + .12, d["floor"], d["x0"] + w, d["lip"], d["floor"])):
        ramp_x(f"Wedge.{name}", xa, za, xb, zb, wy0, wy1, surfaces, kind="wedge")
        under_ramp(f"Wedge.{name}", (xa, (wy0 + wy1) / 2, za), (xb, (wy0 + wy1) / 2, zb), (wy1 - wy0) / 2, collide)
        bm = bmesh.new()
        v = [bm.verts.new(p) for p in ((xa, wy0, base), (xb, wy0, base), (xb, wy0, zb), (xa, wy1, base), (xb, wy1, base), (xb, wy1, zb))]
        for f in ((0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (0, 2, 5, 3)):
            bm.faces.new([v[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        new_object(f"Wedge.{name}", bm, m["wedge"], visual)

    # Paint tin slalom with spills you have to drive through. Paint is sticky: it only slows a car a little.
    tins = [((.85, 2.49), .075, .17, m["can_w"]), ((.55, 2.75), .08, .18, m["can_g"]),
            ((.25, 2.49), .075, .17, m["can_o"]), ((1.55, 3.0), .07, .16, m["can_g"])]
    for i, ((x, y), r, h, mat) in enumerate(tins):
        cylinder(f"BenchTin.{i}", (x, y, top + h / 2), r, h, mat, visual)
        cylinder(f"BenchTin.lid.{i}", (x, y, top + h + .004), r * .96, .008, m["steel"], visual)
        tube(f"BenchTin.bail.{i}", (x - r, y, top + h * .8), (x + r, y, top + h * .8), .003, m["steel"], visual)
    # A tipped tin pouring green across the line.
    tube("TippedTin", (.42, 3.0, top + .075), (.36, 2.86, top + .075), .075, m["can_g"], visual, segments=28)
    spills = [((.70, 2.63), .1, m["spill_w"], 1), ((.4, 2.66), .1, m["spill_g"], 2), ((.37, 2.8), .06, m["spill_g"], 3),
              ((.1, 2.62), .085, m["spill_o"], 4), ((.98, 2.66), .05, m["spill_w"], 5)]
    for i, ((x, y), r, mat, seed) in enumerate(spills):
        ring = puddle(f"Spill.{i}", (x, y, top + .0002 * i), r, mat, visual, segments=28, tall=.0017, drips=9, wobble=.28, seed=seed)
        corners = [(x + v.x, y + v.y, top + .0012) for v in ring]
        surface(f"Spill.{i}", corners, surfaces, kind="spill", grip=.85, paint=SURFACE_LOOKS[mat.name]["tint"])

    # ----------------------------------------- the climb: scooter, crate, plank
    sx = SCOOTER_X
    sw = .08   # half the deck width
    lip = -.74      # where the rubber ramp up to the deck starts; its shape is model_scooter in model_props.py
    ramp_y("ScooterFender", sx - sw, sx + sw, lip, 0, -.52, .09, surfaces, kind="scooter", no_recover=True)
    under_ramp("ScooterFender", (sx, lip, 0), (sx, -.52, .09), sw, collide, clear=1)
    # The deck, with the empty hole for the steering column near its top end. The car's wheels dip into it.
    head = -.09     # the deck is one flat face up to here, then a plate round the hole
    hole = POTHOLE

    def deck(x, y, down=0.0):
        return (x, y, .09 + (y + .52) * .13 / .54 - down)

    ramp_y("ScooterDeck", sx - sw, sx + sw, -.52, .09, head, deck(0, head)[2], surfaces, kind="scooter", no_recover=True)
    corners = [math.atan2(y - hole["y"], x) % (2 * math.pi) for x in (-sw, sw) for y in (head, .02)]
    angles = sorted({round(a, 6) for a in corners + [2 * math.pi * k / 16 for k in range(16)]})
    ring = []
    for a in angles:
        c, s_ = math.cos(a), math.sin(a)
        edge = min(sw / abs(c) if abs(c) > 1e-6 else 9, (.02 - hole["y"]) / s_ if s_ > 1e-6 else (head - hole["y"]) / s_ if s_ < -1e-6 else 9)
        ring.append([deck(sx + c * r, hole["y"] + s_ * r, down) for r, down in ((edge, 0), (hole["r"], 0), (hole["floor"], hole["depth"]))])
    pairs = list(zip(ring, ring[1:] + ring[:1]))
    surface_mesh("ScooterHead", [(p[0], q[0], q[1], p[1]) for p, q in pairs], surfaces, kind="scooter", no_recover=True)
    surface_mesh("ScooterHole", [(p[1], q[1], q[2], p[2]) for p, q in pairs] + [[p[2] for p in ring]], surfaces, kind="pothole", no_recover=True)
    slab("Scooter.deck", [(sx - sw, -.52, .09), (sx + sw, -.52, .09), (sx + sw, .02, .22), (sx - sw, .02, .22)], .025, m["scooter"], visual)
    slab("Scooter.grip", [(sx - sw + .012, -.5, .0958), (sx + sw - .012, -.5, .0958), (sx + sw - .012, -.1, .1921), (sx - sw + .012, -.1, .1921)], .001, m["grip"], visual)
    slab("Scooter.fender", [(sx - sw, lip, .004), (sx + sw, lip, .004), (sx + sw, -.52, .09), (sx - sw, -.52, .09)], .006, m["black"], visual)
    tyre("Scooter.wheel.rear", (sx, -.47, .046), .045, .018, .03, m["rubber"], visual, rot=(0, math.pi / 2, 0), segments=24)
    collider("Collide.ScooterUnder", sx - sw, sx + sw, -.52, .02, 0, .03, collide)
    # The stem is off for repair, leaning on the crate.
    tube("Scooter.stem", (1.75, .1, .0), (1.75, .3, .75), .016, m["chrome"], visual)
    tube("Scooter.bar", (1.55, .3, .75), (1.95, .3, .75), .014, m["chrome"], visual)
    for x in (1.55, 1.95):
        tube(f"Scooter.grip.{x}", (x - .03 if x < 1.7 else x - .06, .3, .75), (x + .06 if x < 1.7 else x + .03, .3, .75), .019, m["black"], visual)
    # Crate the scooter leans on.
    cr = (1.15, 1.65, .02, .52, .22)
    for i in range(5):
        y = cr[2] + .01 + i * .1
        box(f"Crate.top.{i}", ((cr[0] + cr[1]) / 2, y + .04, cr[4] - .01), (cr[1] - cr[0], .085, .02), m["crate"], visual, bevel=.002)
    for side in (0, 1):
        x = cr[side]
        box(f"Crate.side.{side}", (x + (.012 if side == 0 else -.012), (cr[2] + cr[3]) / 2, cr[4] / 2 - .011), (.02, cr[3] - cr[2] - .004, cr[4] - .022), m["crate"], visual)
    for side in (2, 3):
        y = cr[side]
        for j in range(2):
            box(f"Crate.slat.{side}.{j}", ((cr[0] + cr[1]) / 2, y + (.01 if side == 2 else -.01), .05 + j * .1),
                (cr[1] - cr[0], .02, .07), m["crate"], visual)
    flat_surface("CrateTop", cr[0], cr[1], cr[2], cr[3], cr[4], surfaces, kind="crate")
    collider("Collide.Crate", cr[0], cr[1], cr[2], cr[3], 0, cr[4] - .07, collide)
    # Planks up to the bench and back down.
    pw = .11
    ramp_y("PlankUp", PLANK_UP_X - pw, PLANK_UP_X + pw, .45, .22, 2.2, top, surfaces, kind="plank")
    slab("PlankUp", [(PLANK_UP_X - pw, .45, .22), (PLANK_UP_X + pw, .45, .22), (PLANK_UP_X + pw, 2.2, top), (PLANK_UP_X - pw, 2.2, top)], .02, m["ply"], visual)
    # The way down: gutter, drip tray, gutter.
    ways = {name: gutter(name, start, end, cut, m, visual, surfaces, collide) for name, start, end, cut in GUTTERS}
    t = TRAY
    flat_surface("Tray", t["x0"], t["x1"], t["y0"], t["y1"], t["z"], surfaces, kind="tray")
    middle = ((t["x0"] + t["x1"]) / 2, (t["y0"] + t["y1"]) / 2)
    wide, deep = t["x1"] - t["x0"], t["y1"] - t["y0"]
    box("Tray.floor", (*middle, t["z"] - .003), (wide, deep, .006), m["drawer"], visual, bevel=.002)
    mouth = .72 + .137                                  # the rim is open from here to the near corner, for the lower gutter
    for k, (x0, x1, y0, y1) in enumerate(((t["x0"] - .008, t["x1"] + .008, t["y1"], t["y1"] + .008), (t["x0"] - .008, t["x1"] + .008, t["y0"] - .008, t["y0"]),
                                          (t["x1"], t["x1"] + .008, t["y0"], t["y1"]), (t["x0"] - .008, t["x0"], mouth, t["y1"]))):
        top_z = t["z"] + t["rim"]
        box(f"Tray.rim.{k}", ((x0 + x1) / 2, (y0 + y1) / 2, (t["z"] - .006 + top_z) / 2), (x1 - x0, y1 - y0, t["rim"] + .006), m["drawer"], visual, bevel=.002)
        collider(f"Collide.Tray.{k}", x0, x1, y0, y1, t["z"] - .006, top_z, collide)
    # Where the tray's corner meets the lower gutter's wall.
    collider("Collide.Tray.corner", t["x0"] - .030, t["x0"] + .004, t["y0"] - .026, t["y0"], t["z"] - .03, t["z"] + .08, collide)
    for k in range(2):
        floor_crate(f"Tray crate.{k}", middle[0] + .01 * k, middle[1] - .01 * k, 3 - 7 * k, .50, .132, .132 * k, m, visual, collide)
    # A post with a notched top holds the upper gutter; the treadmill the lower one.
    p = ways["upper"](.72, 0)
    box("Gutter.post", (p.x, p.y, (p.z - .004) / 2), (.045, .07, p.z - .004), m["lumber"], visual, rot_z=-.6, bevel=.003)
    box("Gutter.post.foot", (p.x, p.y, .0225), (.20, .20, .045), m["lumber"], visual, rot_z=-.6, bevel=.004)
    collider("Collide.Gutter.post", p.x - .1, p.x + .1, p.y - .1, p.y + .1, 0, .045, collide, rot_z=-.6)
    collider("Collide.Gutter.post.up", p.x - .0225, p.x + .0225, p.y - .035, p.y + .035, .045, p.z - .02, collide, rot_z=-.6)
    # The home gym: the treadmill it lands on, and the hazards round the loop after it.
    treadmill(m, visual, gym, surfaces, collide)
    kettlebell(m, gym)
    shop_vacuum(m, visual, gym, collide)
    robot_vacuum(m, gym)
    weight_jump(m, visual, surfaces, collide)

    # ------------------------------------------------ upturned mower jump
    mw = MOWER
    mx, my, bz, bh, bw = mw["x"], mw["y"], mw["blade_z"], mw["blade_half"], mw["blade_w"]
    # Plank leant against the deck rim, up to the blade.
    rx0, rx1, rw = mx - bh - mw["ramp_len"], mx - bh, mw["ramp_half"]
    ramp_x("MowerRamp", rx0 - .02, 0, rx1 + .01, bz, my - rw, my + rw, surfaces, kind="plank", no_recover=True)
    under_ramp("MowerRamp", (rx0 - .02, my, 0), (rx1 + .01, my, bz), rw, collide)
    slab("MowerRamp", [(rx0 - .02, my - rw, 0), (rx1 + .01, my - rw, bz), (rx1 + .01, my + rw, bz), (rx0 - .02, my + rw, 0)],
         .02, m["ply"], visual)
    # Gardening things on both sides of the ramp's foot, so the ramp is the only way on: bags and pots from the front
    # wall to the ramp, and a crate from the ladder to the ramp. model_props.py holds their real shapes and places.
    box("RampBags", (-1.2, -2.85, .1), (.5, .7, .2), m["can_g"], visual)
    box("RampCrate", (-1.2, -2.05, .1), (.5, .3, .2), m["crate"], visual)
    # The blade: flat across the deck, its far tip bent up, which throws you off the end.
    kx = mx + bh - mw["kick"]
    flat_surface("MowerBlade", mx - bh, kx, my - bw, my + bw, bz, surfaces, kind="blade", no_recover=True)
    ramp_x("MowerBlade.tip", kx, bz, mx + bh, bz + mw["kick_rise"], my - bw, my + bw, surfaces, kind="blade", no_recover=True)
    # Miss the blade and you drop into the deck. The mower is turned, so the deck is longer along the road.
    flat_surface("MowerDeck.inside", mx - .27, mx + .27, my - .24, my + .24, .206, surfaces, kind="pit", no_recover=True)
    # The mower body: blockout here, the real model is Prop.Mower in props.blend (model_mower.py).
    # Low, so a car on the ramp or the blade passes over it, and one in the deck is not pushed about.
    box("Mower.body", (mx, my, .22), (.62, .62, .44), m["mower"], visual)
    # A marker for the blade prop: its anchor (the spindle axis, at blade height) comes from this box.
    box("MowerBlade", (mx, my, bz + .003), (.5, .07, .006), m["mower"], visual)
    # Garden hose lying across the road past the folded handle, where a fast jump lands.
    hx = mx + bh + .8
    tube("Hose.across", (hx, -2.62, .013), (hx, -2.02, .013), .013, m["hose"], visual)
    hump("Hose", (hx, -2.62), (hx, -2.02), .026, surfaces)
    # The folded handle: two rails along the road and the grip across it.
    for side in (1, -1):
        hump(f"Handle.rail.{side}", (mx + .52, my + side * .2137), (mx + .9, my + side * .2137), .0216, surfaces)
    hump("Handle.grip", (mx + .895, my - .2137), (mx + .895, my + .2137), .0264, surfaces)
    tyre("Hose.coil", (.95, -1.82, .04), .2, .14, .08, m["hose"], visual)

    # --------------------------------------------------- tyre shortcut
    ty = TYRE
    tyre("ShortcutTyre", (ty["x"], ty["y"], ty["outer"]), ty["outer"], ty["inner"], ty["width"], m["rubber"], visual, rot=(math.pi / 2, 0, 0))
    hole = ty["outer"] - ty["inner"] + .0   # height of the inside of the hole
    gap = ty["gap"]   # half the width of the board and of the way through the hole
    y0, y1 = ty["y"] - ty["width"] / 2, ty["y"] + ty["width"] / 2
    ramp_y("TyreRamp", ty["x"] - gap, ty["x"] + gap, -2.2, 0, y0 + .01, hole, surfaces, kind="tyre", no_recover=True)
    under_ramp("TyreRamp", (ty["x"], -2.2, 0), (ty["x"], y0 + .01, hole), gap, collide, clear=1)
    slab("TyreRamp", [(ty["x"] - gap, -2.2, 0), (ty["x"] + gap, -2.2, 0), (ty["x"] + gap, y0 + .01, hole),
                      (ty["x"] - gap, y0 + .01, hole)], .015, m["ply"], visual)
    flat_surface("TyreInside", ty["x"] - gap, ty["x"] + gap, y0, y1, hole, surfaces, kind="tyre", no_recover=True)
    collider("Collide.Tyre.below", ty["x"] - gap, ty["x"] + gap, y0, y1, 0, hole - .03, collide)
    collider("Collide.Tyre.above", ty["x"] - gap, ty["x"] + gap, y0, y1, ty["outer"] + ty["inner"] - .03, 2 * ty["outer"], collide)
    for i in range(2):
        tyre(f"TyreStack.{i}", (3.0, -1.75, ty["width"] / 2 + i * ty["width"]), ty["outer"], ty["inner"], ty["width"], m["rubber"], visual, hollow=True)

    # ------------------------------------------- around the garage door
    cylinder("MopBucket", (-3.9, -1.1, .14), .16, .28, m["blue"], visual)
    cylinder("MopBucket.water", (-3.9, -1.1, .25), .145, .005, m["oil"], visual)
    tube("Mop.handle", (-3.88, -1.05, .12), (-4.12, -.7, 1.35), .013, m["timber"], visual)
    for k in range(14):
        a = k / 14 * 2 * math.pi
        tube(f"Mop.string.{k}", (-3.88, -1.05, .2), (-3.88 + .07 * math.cos(a), -1.05 + .07 * math.sin(a), .1), .008, m["string"], visual, segments=6)
    # Car cleaning corner: low shelf with bottles, wash bucket, sponges and a pressure washer.
    box("CleanShelf", (-3.98, .7, .3), (.36, 1.0, .03), m["timber"], visual)
    for y in (.22, 1.18):
        box(f"CleanShelf.end.{y}", (-3.98, y, .15), (.36, .03, .3), m["timber"], visual)
    for i, (y, mat, h) in enumerate(((.35, m["blue"], .22), (.48, m["pink"], .2), (.62, m["blue"], .24), (.9, m["yellow"], .18))):
        cylinder(f"Bottle.{i}", (-3.98, y, .315 + h / 2), .04, h, mat, visual)
        box(f"Bottle.trigger.{i}", (-3.94, y, .33 + h), (.05, .03, .05), m["black"], visual)
    cylinder("WaxTin", (-4.0, 1.05, .345), .06, .05, m["can_o"], visual)
    cylinder("WashBucket", (-3.85, 1.55, .15), .15, .3, m["red"], visual)
    box("WashBucket.sponge", (-3.85, 1.55, .32), (.12, .08, .05), m["sponge"], visual, rot_z=.3, bevel=.01)
    box("Chamois", (-3.98, .7, .02), (.3, .25, .01), m["cloth"], visual, rot_z=-.2)
    box("PressureWasher", (-3.92, -.35, .22), (.3, .34, .44), m["yellow"], visual, bevel=.03)
    tyre("PressureWasher.hose", (-3.92, -.35, .47), .1, .07, .03, m["black"], visual)
    # The trap: a foot pedal just past the washer sets off a nozzle that blasts water across the lane behind you.
    w = WASHER
    jx, jy = w["nozzle"]
    tube("WasherTrap.pipe", (jx - .085, jy, .045), (jx - .03, jy, .045), .009, m["steel"], visual)
    tube("WasherTrap.nozzle", (jx - .035, jy, .045), (jx, jy, .043), .014, m["yellow"], visual)
    box("WasherTrap.stand", (jx - .035, jy, .017), (.022, .040, .034), m["black"], visual, bevel=.002)
    collider("Collide.WasherTrap.nozzle", jx - .08, jx - .004, jy - .022, jy + .022, 0, .07, collide)
    px, py = w["pedal"]
    hx, hy = w["pedal_half"]
    hose = [(-3.79, -.44, .04), (-3.765, -.445, .012), (-3.745, -.47, .007), (px - hx, py, .007)]
    for k, (a, b2) in enumerate(zip(hose, hose[1:])):
        tube(f"WasherTrap.hose.{k}", a, b2, .006, m["black"], visual, segments=10)
    foot_pedal((px, py, 0), hx, hy, m, pedal_col)
    flat_surface("WasherPedal", px - hx, px + hx, py - hy, py + hy, .006, surfaces)

    # ------------------------------------------------- old bike, drum, chest
    bz = 0
    tyre("Bike.wheel.back", (2.35, 3.0, .34), .34, .31, .035, m["rubber"], visual, rot=(math.pi / 2, 0, 0))
    tyre("Bike.wheel.front", (3.4, 3.0, .34), .34, .31, .035, m["rubber"], visual, rot=(math.pi / 2, 0, 0))
    joints = {"bb": (2.85, 3.0, .32), "seat": (2.72, 3.0, .85), "head": (3.25, 3.0, .82), "rear": (2.35, 3.0, .34), "front": (3.4, 3.0, .34)}
    for a, b2 in (("bb", "seat"), ("bb", "head"), ("seat", "head"), ("bb", "rear"), ("seat", "rear"), ("head", "front")):
        tube(f"Bike.tube.{a}.{b2}", joints[a], joints[b2], .016, m["bike"], visual)
    box("Bike.saddle", (2.7, 3.0, .9), (.2, .08, .04), m["black"], visual, bevel=.015)
    tube("Bike.bars", (3.22, 2.8, .95), (3.22, 3.18, .95), .012, m["chrome"], visual)
    tube("Bike.stem", (3.25, 3.0, .82), (3.22, 3.0, .95), .014, m["chrome"], visual)
    cylinder("OilDrum", (3.7, -.2, .44), .29, .88, m["drum"], visual, segments=40)
    for z in (.3, .6):
        cylinder(f"OilDrum.rib.{z}", (3.7, -.2, z), .297, .02, m["drum"], visual, segments=40)
    box("ToolChest", (3.75, 1.6, .45), (.6, .45, .9), m["red"], visual, bevel=.012, rot_z=math.pi / 2)
    for i in range(5):
        box(f"ToolChest.handle.{i}", (3.43, 1.6, .19 + i * .17), (.02, .4, .02), m["steel"], visual)
    box("JerryCan", (-2.98, -.25, .17), (.16, .34, .34), m["jerry"], visual, rot_z=.5, bevel=.02)
    box("JerryCan.cap", (-3.0, -.17, .37), (.04, .04, .05), m["yellow"], visual, rot_z=.5)
    cylinder("CableReel", (-2.90, .625, .09), .17, .18, m["yellow"], visual, rot=(math.pi / 2, 0, .3))
    box("Crate.a", (-.8, -.4, .17), (.55, .42, .34), m["card"], visual, rot_z=.18)
    box("Crate.b", (-.75, -.35, .44), (.4, .34, .22), m["card"], visual, rot_z=-.1)
    cylinder("Bucket", (-2.95, .87, .14), .14, .28, m["black"], visual)
    box("Broom.handle", (2.0, 3.12, .7), (.025, .025, 1.4), m["timber"], visual).rotation_euler[1] = .12
    box("Broom.head", (1.92, 3.08, .04), (.3, .07, .07), m["black"], visual)
    # Under the bench: dark, and a few things to make out in the gloom.
    for i, (x, y, r) in enumerate(((-2.7, 2.5, .09), (-3.15, 2.85, .12), (-2.9, 2.62, .05), (-2.55, 1.6, .07))):
        puddle(f"OilStain.{i}", (x, y, .0002), r, m["oil"], visual, tall=.0009, drips=8, wobble=.35, seed=10 + i)
    # Oil slicks between the rows of the floor slalom, each to one side of the line so a driver can steer round it.
    for i, (x, y, r) in enumerate(((3.03, .19, .095), (2.57, 1.165, .085))):
        ring = puddle(f"OilSlick.{i}", (x, y, .0002), r, m["oil"], visual, segments=40, tall=.0010, drips=16, wobble=.3, seed=31 + i)
        surface(f"OilSlick.{i}", [(x + v.x, y + v.y, .0012) for v in ring], surfaces, kind="oil", grip=.12,
                paint=SURFACE_LOOKS[m["oil"].name]["tint"])
    box("UnderBench.box", (-3.4, 3.07, .12), (.5, .15, .24), m["card"], visual)
    box("UnderBench.box.b", (-2.55, 3.08, .09), (.34, .13, .18), m["card"], visual, rot_z=.05)
    box("UnderBench.case", (-2.15, 3.07, .06), (.4, .14, .12), m["red"], visual, bevel=.01)
    cylinder("UnderBench.tin", (-2.4, 3.1, .08), .07, .16, m["can_w"], visual)
    box("Spanner.handle", (-3.05, 2.52, .004), (.16, .018, .006), m["steel"], visual, rot_z=.6)

    # --------------------------------------------------------- loose props
    def loose_box(name, centre, size, mat, rot_z=0.0, bevel=.0):
        o = box(name, (0, 0, size[2] / 2), size, mat, L, bevel=bevel)
        o.data.transform(o.matrix_basis)
        o.matrix_basis = o.matrix_basis.Identity(4)
        o.location, o.rotation_euler[2] = centre, rot_z
        return o

    def spun(profile, seg, lift):
        """A round part lying along X: (x, radius) points from one end to the other, resting `lift` above the ground."""
        bm = bmesh.new()
        rings = [[bm.verts.new((x, max(r, 1e-5) * math.cos(2 * math.pi * k / seg), lift + max(r, 1e-5) * math.sin(2 * math.pi * k / seg)))
                  for k in range(seg)] for x, r in profile]
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k])).smooth = True
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return bm

    def loose_screw(name, centre, rot_z, nail=False):
        length, r = (.06, .0035) if nail else (.05, .005)
        head, tail = r * (2.2 if nail else 1.9), length * .575
        x0 = -length / 2
        if nail:
            profile = [(x0 - .002, 0), (x0 - .002, head * .93), (x0 - .0014, head), (x0 + .0006, head), (x0 + .0014, head * .8), (x0 + .0030, r)]
            profile += [(x0 + .006 + .0012 * k, r * (1 if k % 2 else .9)) for k in range(6)]      # the grip marks under the head
            profile += [(tail - length * .13, r), (tail, .0003)]
        else:
            # Countersunk, with a cross recess, a plain neck and a coarse thread.
            profile = [(x0 + .0004, 0), (x0 + .0004, head * .20), (x0 - .0018, head * .34), (x0 - .0019, head * .92), (x0 - .0013, head), (x0 - .0006, head),
                       (x0 + .0062, r * .78), (x0 + .0130, r * .78)]
            turns = 13
            for k in range(turns):
                x = x0 + .0140 + (tail - x0 - .0160) * k / turns
                slim = min(1, 1.35 * (1 - k / turns) + .12)
                profile += [(x, r * .62 * slim), (x + .0010, r * slim), (x + .0014, r * slim), (x + .0022, r * .62 * slim)]
            profile += [(tail, .0003)]
        bm = spun(profile, 14, r)
        # The head is wider than the shaft, so it is what lies on the ground.
        o = new_object(name, bm, m["chrome"] if nail else m["steel"], L)
        o.data.transform(Matrix.Translation((0, 0, head - r)) @ Matrix.Rotation(math.asin((head - r) / length), 4, "Y"))
        low = min(v.co.z for v in o.data.vertices)
        o.data.transform(Matrix.Translation((0, 0, -low)))
        o.location, o.rotation_euler[2] = centre, rot_z
        return o

    dz = d["floor"]
    for i, (x, y, a) in enumerate(((-.32, 2.53, .4), (-.58, 2.35, 2.1), (-.71, 2.5, -.7), (-.4, 2.31, 1.2), (.95, 2.58, .9), (.12, 2.53, -.3))):
        loose_screw(f"Screw.{i}", (x, y, dz if x < -.2 else top), a)
    for i, (x, y, a) in enumerate(((-.63, 2.55, .1), (-.79, 2.38, 2.6), (-.5, 2.57, -.4))):
        loose_screw(f"Nail.{i}", (x, y, dz), a, nail=True)
    # A fluted plastic grip with a waist, on a steel shaft with a flat tip.
    sd = spun([(-.110, 0), (-.110, .0075), (-.108, .0105), (-.104, .0125), (-.096, .0135), (-.050, .0130), (-.040, .0112), (-.032, .0088), (-.024, .0085),
               (-.017, .0105), (-.012, .0108), (-.010, .0095), (-.010, .004)], 48, .014)
    for v in sd.verts:
        if -.097 < v.co.x < -.040:
            y, z = v.co.y, v.co.z - .014
            dent = 1 - .13 * max(0, math.cos(6 * math.atan2(z, y))) ** 3
            v.co.y, v.co.z = y * dent, .014 + z * dent
    shaft = spun([(-.012, .004), (.094, .004), (.100, .0046), (.1085, .0042), (.110, .0040), (.110, 0)], 20, .014)
    for v in shaft.verts:
        if v.co.x > .095:
            v.co.z = .014 + (v.co.z - .014) * max(.12, 1 - (v.co.x - .095) / .012)
    handle = new_object("Screwdriver", sd, m["yellow"], L)
    tip = new_object("Screwdriver.shaft", shaft, m["chrome"], L)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (handle, tip):
        o.select_set(True)
    bpy.context.view_layer.objects.active = handle
    bpy.ops.object.join()
    handle.location, handle.rotation_euler[2] = (-.45, 2.44, dz), .25
    loose_box("Sponge", (-1.27, 2.38, top), (.11, .07, .045), m["sponge"], rot_z=.35, bevel=.008)
    loose_box("Sponge.floor", (-3.4, -.9, 0), (.11, .07, .045), m["sponge"], rot_z=-.5, bevel=.008)

    # --------------------------------------------------------- the track
    centre = catmull_rom(CONTROL)
    snap_route(centre)
    fr = frames(centre)
    # On the floor the clutter shows the way (see CLUTTER), with tape across the gaps in it.
    for k, (name, corners) in enumerate(FLOOR_TAPE):
        # Where two lines meet, one lies on the other.
        hand_tape(f"Track.tape.{name}", corners, m["hazard"], legacy_tape, z=.0007 + .0005 * (k % 3))
    # Guidance follows the ideal route, not the old floor area edge.
    for side in (1, -1):
        off = side * ROAD_HALF_WIDTH
        floor_mask = [p.z < .023 and any(abs(z) < .006 for z in heights_at(
            p.x + fr[i][1].x * off, p.y + fr[i][1].y * off))
            for i, p in enumerate(centre)]
        for k, run in enumerate(runs(floor_mask)):
            a, b_run = unfolded(centre, fr, run, off)
            corners = [(centre[i % len(centre)].x + fr[i % len(centre)][1].x * off,
                        centre[i % len(centre)].y + fr[i % len(centre)][1].y * off)
                       for i in range(a, b_run)]
            if len(corners) > 2:
                hand_tape(f"Track.guide.{side}.{k}", corners, m["hazard"], visual, width=.026)
    for k, near in enumerate(FLOOR_ARROWS):
        tape_arrow(f"Track.arrow.{k}", centre, fr, near, m["masking"], visual)
    # The tape stops at the drawer and its entry ramp.
    on_bench = [abs(p.z - top) < .004 and b["y0"] + .02 < p.y < b["y1"] and not DRAWER["x0"] < p.x < DRAWER["x1"] + .14
                for p in centre]
    # Its west part lies over the dark run, so it fades with the bench top there.
    for part, west in ((visual, False), (overhead, True)):
        for k, run in enumerate(runs([on and (p.x < BENCH["split"]) == west for on, p in zip(on_bench, centre)])):
            for side in (1, -1):
                off = side * ROAD_HALF_WIDTH
                # Nor does it run on past the edge of the bench.
                edge = [q for q in beside_route(centre, fr, unfolded(centre, fr, run, off), off) if b["y0"] + .016 < q.y < b["y1"] - .012]
                if len(edge) < 3:
                    continue
                hand_tape(f"Track.masking.{'west.' if west else ''}{k}.{side}", edge, m["masking"], part,
                          width=.024, tile=.2, z=top + .0006, lengths=(.14, .34), bow=.0045, stray=.0015)
    start = centre[0]
    heading = math.atan2(centre[1].y - start.y, centre[1].x - start.x)
    box("Track.startLine", (start.x + .25 * math.cos(heading), start.y + .25 * math.sin(heading), .003),
        (.09, ROAD_HALF_WIDTH * 2 - .06, .002), m["chequer"], visual, rot_z=heading)
    # Whole squares only: three rows of nine. The picture holds eight squares each way.
    line = bpy.data.objects["Track.startLine"]
    line["custom_uv"] = True
    uv = (line.data.uv_layers.get("UVMap") or line.data.uv_layers.new(name="UVMap")).data
    low = [min(v.co[k] for v in line.data.vertices) for k in (0, 1)]
    size = [max(v.co[k] for v in line.data.vertices) - low[k] for k in (0, 1)]
    for loop in line.data.loops:
        co = line.data.vertices[loop.vertex_index].co
        uv[loop.index].uv = ((co[0] - low[0]) / size[0] * 3 / 8, (co[1] - low[1]) / size[1] * 9 / 8)
    route_curve(centre, route_col)
    place_clutter(m, visual, collide)

    def empty(name, location, heading_rad=0.0, **props):
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = .3
        e.location = location
        e.rotation_euler = (0, math.pi / 2, heading_rad)
        e["heading"] = heading_rad
        for k, v in props.items():
            e[k] = v
        markers.objects.link(e)
        return e

    def zone(name, x0, x1, y0, y1, z0, z1, **props):
        o = collider(name, x0, x1, y0, y1, z0, z1, markers)
        o.display_type = "WIRE"
        for k, v in props.items():
            o[k] = v
        return o

    empty("Start", (start.x, start.y, 0), heading)
    # The first gate is on the mower blade itself (the game checks the car's height at a gate), so
    # the mower cannot be driven round now the floor has no rails.
    gates = [("the lawn mower", (MOWER["x"], -2.35), .09), ("past the handlebars", (1.4, -2.35), ROAD_HALF_WIDTH),
             ("the slalom", (3.21, .50), ROAD_HALF_WIDTH), ("the bicycle", (2.60, 2.71), ROAD_HALF_WIDTH),
             ("the scooter", (SCOOTER_X, -.25), .09),
             ("the paint tins", (.4, 2.62), ROAD_HALF_WIDTH + .1), ("the toolbox drawer", (-.55, 2.49), .2),
             ("the far end of the workbench", (-3.56, 2.685), ROAD_HALF_WIDTH),
             ("the shop vacuum", (.52, 1.66), .21), ("the jump", (.8, .737), ROAD_HALF_WIDTH),
             ("under the workbench", (-2.95, 2.75), ROAD_HALF_WIDTH), ("the garage door", (-3.4, -.6), ROAD_HALF_WIDTH)]
    for i, (label, (x, y), half) in enumerate(gates):
        empty(f"Gate.{i + 1}", (x, y, 0), label=label, half_width=half)
    zone("Shade.UnderBench", b["x0"], b["x1"], b["y0"], b["y1"], -.1, top - .06, level=.22)
    zone("Overhead.BenchWest", b["x0"], b["split"], b["y0"] - .02, b["y1"], -.1, top - .1)
    # The folded handle past the blade: land on it (a slower jump) and the blade spins up (see GarageSpinner).
    zone("Trigger.MowerHandle", MOWER["x"] + MOWER["blade_half"] + .3, MOWER["x"] + MOWER["blade_half"] + .66,
         MOWER["y"] - .22, MOWER["y"] + .22, -.1, .12)
    # The washer trap (see GarageWasher): a wheel on the pedal, and where the water goes.
    (px, py), (hx, hy), (jx, jy) = WASHER["pedal"], WASHER["pedal_half"], WASHER["nozzle"]
    zone("WasherZone.pedal", px - hx - .015, px + hx + .015, py - hy - .02, py + hy + .02, -.02, .05)
    zone("WasherZone.jet", jx, jx + WASHER["reach"], jy - .065, jy + .065, -.02, .12)
    zone("NoRecover.Mower", MOWER["x"] - 1.45, MOWER["x"] + 1.25, -2.6, -2.1, -.1, .5)
    zone("NoRecover.Scooter", SCOOTER_X - .2, SCOOTER_X + .2, -.82, .06, -.1, .3)
    zone("NoRecover.Treadmill", -1.95, -.60, -.28, .74, -.1, .30)
    zone("NoRecover.Jump", .60, 1.06, .20, .95, -.1, .2)
    zone("NoRecover.Robot", -2.50, .52, -1.95, -.97, -.1, .2)
    zone("NoRecover.Tyre", 2.25, 2.65, -2.22, -1.5, -.1, .4)

    # Lights for the bake: low sun through the back window, sky fill, strip lights, light under the door.
    def lamp(name, kind, location, rotation, energy, colour, size=None):
        data = bpy.data.lights.new(name, kind)
        data.energy = energy
        data.color = colour
        if size is not None:
            if kind == "AREA":
                data.shape = "RECTANGLE"
                data.size, data.size_y = size if isinstance(size, tuple) else (size, size)
            else:
                data.angle = size
        obj = bpy.data.objects.new(name, data)
        obj.location = location
        obj.rotation_euler = rotation
        lights.objects.link(obj)
        return obj
    sun_dir = Vector((-.22, -.78, -.58)).normalized()
    sun = lamp("Sun", "SUN", (.3, 5, 3), (0, 0, 0), 5.0, (1, .86, .68), math.radians(1.2))
    sun.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    lamp("WindowSky", "AREA", (.3, fy1 - .02, 1.45), (math.radians(-90), 0, 0), 52, (.72, .84, 1), (1.8, .9))
    # The key: the same low sun, softened, over the whole shed, as if the back wall were glass above the bench. It gives
    # everything one clear shadow, falling the way the cars' own do. The ceiling and the back wall do not stop it.
    key = lamp("Key", "SUN", (.6, 5, 3), sun.rotation_euler, 3.3, (1, .925, .81), math.radians(2.4))
    passes = bpy.data.collections.new("Key passes")
    for obj in bake_only.all_objects:
        if obj.name != "Blind.bench":
            passes.objects.link(obj)
    key.light_linking.blocker_collection = passes
    for entry in passes.collection_objects:
        entry.light_linking.link_state = "EXCLUDE"
    for x in (-1.6, 1.6):       # dimmed: only to fill the shadows
        lamp(f"StripLight.{x}", "AREA", (x, .2, 2.44), (0, 0, 0), 10.5, (.92, .96, 1), (1.3, .12))
    lamp("DoorLeak", "AREA", (fx0 + .02, -.5, .02), (0, math.radians(-90), 0), 18, (1, .92, .8), (.03, 4.3))
    lamp("BenchLamp", "AREA", (.3, 2.7, 1.25), (0, 0, 0), 22, (1, .72, .45), .4)
    lamp("PegboardLamp", "AREA", (-2.35, 2.45, 1.45), (math.radians(14), 0, 0), 9, (1, .90, .76), .25)

    for name, kind, x, y, aim, power, beam in FLOOR_LAMPS:
        at, way = (work_light if kind == "work" else torch)(name, x, y, aim, m, visual)
        spot = lamp(f"{name}.beam", "SPOT", at, way.to_track_quat("-Z", "Y").to_euler(), power, (1, .88, .70))
        spot.data.spot_size, spot.data.spot_blend = math.radians(beam), .7
        spot.data.shadow_soft_size = .05 if kind == "work" else .02

    world = bpy.data.worlds.new("Shed")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (.05, .053, .057, 1)
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.view_settings.view_transform = "AgX"

    length = sum((Vector((centre[(i + 1) % len(centre)].x, centre[(i + 1) % len(centre)].y, 0)) - Vector((c.x, c.y, 0))).length
                 for i, c in enumerate(centre))
    print(f"Route: {len(centre)} samples, {length:.2f} m, top {max(p.z for p in centre):.3f} m")
    sys.path.insert(0, HERE)
    from export_garage import box_project
    for obj in list(visual.all_objects) + list(loose.all_objects):
        box_project(obj)
    # Save first so props.blend's texture paths can be made relative to a real file.
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    make_props(visual)
    litter(centre, visual, m, top)
    solid_scenery(collide)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print("Saved", BLEND_PATH)


if __name__ == "__main__":
    if "--merge-props" in ARGS:
        merge_props(ARGS[ARGS.index("--merge-props") + 1])
    else:
        build()
