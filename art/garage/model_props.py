"""Model the garage props in props.blend with real parts: hollow buckets, a bike with spokes and a chain...

    blender -b art/garage/props.blend -P art/garage/model_props.py -- --save              # every prop below
    blender -b art/garage/props.blend -P art/garage/model_props.py -- --save Bike Vice    # only these

It REPLACES the parts of the props it models, so name the props you want if you have shaped others by hand.
It never touches the mower or the garage door. Each prop keeps its place and
(roughly) its outline, because the cars bump into invisible boxes that live in garage-shed.blend.
Sizes are metres, measured from the prop's anchor.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(bpy.data.filepath)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import surfaces  # noqa: E402
from labels import label_mesh  # noqa: E402
from spun import START, layer_of, sides, spin  # noqa: E402

STEEL, CHROME, BLACK, YELLOW = "Brushed steel", "Chrome", "Black plastic", "Tool handle yellow"
RED, GREY, WHITE, GREEN, ORANGE = "Tool chest red", "Drawer steel grey", "Paint tin white", "Paint tin green", "Paint tin orange"
PINE_CRATE = "Crate pine"
PINE, CARD, BLUE, PINK, TYRE = "Pine batten", "Cardboard", "Bottle blue", "Bottle pink", "Tyre rubber"
RUBBER, CLOTH, BIKE, JERRY, TEAL = "Rubber wedge orange", "Microfibre cloth blue", "Bike frame red", "Jerry can red", "Scooter teal"
COMPOST, CLAY = "Compost bag green", "Terracotta"
BEECH, PRINT, PACKING = "Varnished beech", "Printed label", "Parcel tape"
CABLE, GALVANISED = "Cable orange", "Galvanised steel"
TIN, DUCT, COFFEE, BRASS, INK = "Tinplate", "Duct tape", "Coffee", "Brass", "Printed ink"
STRING, SPONGE, HOSE, DIRTY, SOAPY = "Mop strings", "Sponge yellow", "Garden hose green", "Oil stain", "Soapy water"


# ------------------------------------------------------------ building blocks
def material(name):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        surfaces.dress(mat)
    return mat


def turn(x=0, y=0, z=0):
    """A rotation in degrees, X then Y then Z."""
    return (Matrix.Rotation(math.radians(z), 4, "Z") @ Matrix.Rotation(math.radians(y), 4, "Y")
            @ Matrix.Rotation(math.radians(x), 4, "X"))


def at(x, y, z, rot=None):
    return Matrix.Translation((x, y, z)) @ (rot or Matrix())


def along(a, b):
    """The frame that stands at a with its Z axis pointing at b."""
    a, b = Vector(a), Vector(b)
    return Matrix.Translation(a) @ (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()


def smooth_ring(points, n=4):
    """A closed smooth line through the points, n steps from each to the next."""
    out, count = [], len(points)
    for i in range(count):
        a, b, c, d = (Vector(points[(i + k) % count]) for k in (-1, 0, 1, 2))
        for k in range(n):
            t = k / n
            out.append(tuple(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out


def smooth_line(points, n=5):
    """The same for a line with two ends."""
    p = [Vector(q) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        out += [.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for t in (k / n for k in range(n))]
    return out + [p[-2]]


class Prop:
    def __init__(self, name, keep=()):
        self.name = name
        self.col = bpy.data.collections["Prop." + name]
        self.offset = Matrix.Translation(self.col.instance_offset)
        for o in list(self.col.objects):
            # A kept name covers its numbered parts too, except the prop's own name: "Pegboard" is the board alone.
            kept = any(o.name == k or (k != name and o.name.startswith(k + ".")) for k in keep)
            if o.type == "MESH" and not kept:
                bpy.data.objects.remove(o)

    def add(self, name, bm, mat, frame=None, closed=True, crease=38):
        if closed:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.transform(bm, matrix=self.offset @ (frame or Matrix()), verts=bm.verts)
        full = f"{self.name}.{name}"
        mesh = bpy.data.meshes.new(full)
        bm.to_mesh(mesh)
        bm.free()
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(crease))
        mesh.materials.append(material(mat))
        obj = bpy.data.objects.new(full, mesh)
        self.col.objects.link(obj)
        normals = obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
        return obj

    def lathe(self, name, mat, profile, frame=None, seg=28, loop=False):
        """Spin (radius, height) points round Z. End on radius 0, or pass loop for a ring."""
        bm = bmesh.new()
        spin(bm, profile, sides(max(r for r, _ in profile), seg), loop)
        obj = self.add(name, bm, mat, frame)
        self.axle(obj, frame)
        return obj

    def axle(self, obj, frame, a=(0, 0, 0), b=(0, 0, 1)):
        """Tell box_project what this is round, so that its picture is wrapped round it."""
        place = self.offset @ (frame or Matrix())
        a, b = place @ Vector(a), place @ Vector(b)
        obj["axle"] = [*a, *(b - a).normalized()]

    def disc(self, name, mat, r, z, frame=None, seg=28):
        seg = sides(r, seg)
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
        return self.add(name, bm, mat, frame, closed=False)

    def tube(self, name, mat, points, r, seg=8, loop=False, frame=None):
        """A round bar through the points. r is one radius, or one per point."""
        pts = [Vector(p) for p in points]
        radii = r if isinstance(r, (list, tuple)) else [r] * len(pts)
        n, seg = len(pts), sides(max(radii), seg)
        bm = bmesh.new()
        rings, side = [], None
        for i, p in enumerate(pts):
            before = pts[i - 1] if i or loop else p
            after = pts[(i + 1) % n] if i < n - 1 or loop else p
            t = (after - before).normalized()
            side = t.orthogonal().normalized() if side is None else (side - t * side.dot(t)).normalized()
            up = t.cross(side)
            rings.append([bm.verts.new(p + (side * math.cos(2 * math.pi * k / seg) + up * math.sin(2 * math.pi * k / seg)) * radii[i])
                          for k in range(seg)])
        flat, far, around = layer_of(bm), START, 2 * math.pi * sum(radii) / n / seg
        for a, b in list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if loop else []):
            # On a loop the last ring may be twisted against the first: join the nearest corners.
            twist = min(range(seg), key=lambda s: (b[s].co - a[0].co).length) if loop and b is rings[0] else 0
            near, far = far, far + max(1e-5, (b[0].co - a[0].co).length)
            for k in range(seg):
                f = bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1 + twist) % seg], b[(k + twist) % seg]))
                for l, (turned, at_) in zip(f.loops, ((k, near), (k + 1, near), (k + 1, far), (k, far))):
                    l[flat].uv = (START + turned * around, at_)
        if not loop:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
        straight = not loop and all((q - pts[0]).cross(pts[-1] - pts[0]).length < 1e-5 for q in pts)
        obj = self.add(name, bm, mat, frame, crease=50)
        if straight:
            self.axle(obj, frame, pts[0], pts[-1])
        return obj

    def box(self, name, mat, centre, size, bevel=.003, rot=None, frame=None, seg=2):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        if bevel:
            seg = 1 if bevel <= .004 else seg
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * .45), segments=seg, affect="EDGES", profile=.5)
        return self.add(name, bm, mat, (frame or Matrix()) @ at(*centre, rot), crease=50)

    def plate(self, name, mat, outline, thick, frame=None, bevel=.0008):
        """A flat shape cut from sheet: the outline in XY, thick along Z."""
        bm = bmesh.new()
        base = bm.faces.new([bm.verts.new((x, y, -thick / 2)) for x, y in outline])
        top = bmesh.ops.extrude_face_region(bm, geom=[base])
        bmesh.ops.translate(bm, verts=[v for v in top["geom"] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, thick))
        if bevel:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
            bmesh.ops.bevel(bm, geom=rims, offset=bevel, segments=1, affect="EDGES")
        return self.add(name, bm, mat, frame)

    def cut(self, name, mat, outline, holes, thick, frame=None, round_=.003, crease=50):
        """Sawn from a board: smooth curves through the points in XY, holes cut right through, every edge rounded over."""
        curve = bpy.data.curves.new("cut", "CURVE")
        curve.dimensions, curve.fill_mode = "2D", "BOTH"
        for points in (outline, *holes):
            line = curve.splines.new("POLY")
            line.use_cyclic_u = True
            ring = smooth_ring(points)
            line.points.add(len(ring) - 1)
            for point, (x, y) in zip(line.points, ring):
                point.co = (x, y, 0, 1)
        obj = bpy.data.objects.new("cut", curve)
        bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(obj)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, -thick / 2))
        top = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
        bmesh.ops.translate(bm, verts=[v for v in top["geom"] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, thick))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        rims = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < .3 and abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(bm, geom=rims, offset=round_, segments=2, affect="EDGES", profile=.5, clamp_overlap=True)
        return self.add(name, bm, mat, frame, crease=crease)

    def loft(self, name, mat, sections, seg=14, frame=None):
        """Rounded cross-sections along X: (x, y, z, half width, half height)."""
        bm = bmesh.new()
        rings = []
        for x, y, z, w, h in sections:
            ring = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                c, s = math.cos(a), math.sin(a)
                ring.append(bm.verts.new((x, y + w * math.copysign(abs(c) ** .75, c), z + h * math.copysign(abs(s) ** .75, s))))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
        return self.add(name, bm, mat, frame, crease=60)

    def label(self, name, key, width, frame=None, round_r=0.0):
        """Something printed (labels.py), this wide: flat and facing up, or wrapped round the frame's Z axis, facing its X."""
        full = f"{self.name}.{name}"
        mesh = label_mesh(full, key, width, round_r)
        mesh.transform(self.offset @ (frame or Matrix()))
        mesh.materials.append(material(PRINT))
        obj = bpy.data.objects.new(full, mesh)
        obj["custom_uv"] = True
        self.col.objects.link(obj)
        return obj

    def ink(self, name, frame, shapes=(), words=(), thick=0.0):
        """Printed straight on to something flat, facing up in the frame. shapes: outlines; words: (text, height of its
        capitals, x, y of its left end)."""
        bm = bmesh.new()
        for outline in shapes:
            bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline])
        font = bpy.data.fonts.get("Inter") or bpy.data.fonts.load(os.path.join(bpy.utils.system_resource("DATAFILES"), "fonts", "Inter.woff2"), check_existing=True)
        for text, height, x, y in words:
            curve = bpy.data.curves.new("ink", "FONT")
            curve.body, curve.font, curve.size, curve.resolution_u, curve.offset = text, font, height / .72, 2, .006 * height
            curve.dimensions, curve.fill_mode, curve.space_character = "2D", "BOTH", 1.06
            obj = bpy.data.objects.new("ink", curve)
            bpy.context.scene.collection.objects.link(obj)
            bpy.context.view_layer.update()
            mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            mesh.transform(Matrix.Translation((x, y, 0)))
            bpy.data.objects.remove(obj)
            bm.from_mesh(mesh)
            bpy.data.meshes.remove(mesh)
        bm.normal_update()
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
        return self.add(name, bm, INK, frame, closed=False)

    def cloth(self, name, mat, size, frame, seed, height=.012, cells=22):
        """A dropped cloth: a few creased folds running across one another, edges on the ground."""
        rng = random.Random(seed)
        cells = round(cells * 1.6)
        folds = []
        for _ in range(4):                  # each a ridge, or two side by side, that dies away along its length
            a = rng.uniform(0, math.pi)
            folds.append((math.cos(a), math.sin(a), rng.uniform(-.28, .28), rng.uniform(.065, .12), rng.uniform(-.3, .3), rng.uniform(.25, .5), rng.uniform(.5, 1), rng.uniform(-.25, .25)))
        swell = [(rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(7, 13), rng.uniform(0, 6.3)) for _ in range(3)]
        bm = bmesh.new()
        grid = []
        for i in range(cells + 1):
            row = []
            for j in range(cells + 1):
                u, v = i / cells - .5, j / cells - .5
                h = .16 * (1 + sum(math.sin(f * (dx * u + dy * v) + p) for dx, dy, f, p in swell) / 3)
                for dx, dy, off, wide, along, long, tall, bend in folds:
                    across, down = u * dx + v * dy - off - bend * (v * dx - u * dy) ** 2, v * dx - u * dy - along
                    h += tall * math.exp(-abs(across / wide) ** 1.4) * math.exp(-(down / long) ** 2)
                edge = min(1, 6 * (.5 - max(abs(u), abs(v))))
                z = .0030 + height * h * (.25 + .75 * edge)
                pull = 1 + .04 * math.sin(7 * u + seed) + .04 * math.sin(6 * v + 2 * seed)
                x, y = u * pull, v * pull
                row.append(bm.verts.new((x * size[0], y * size[1], z)))
            grid.append(row)
        for i in range(cells):
            for j in range(cells):
                f = bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
                f.normal_update()
                if f.normal.z < 0:
                    f.normal_flip()
        return self.add(name, bm, mat, frame, closed=False, crease=60)


def draped(p, name, mat, wide, outside, inside, frame, rim, seed):
    """A cloth hung over the rim of a bucket: `frame` stands on the rim, X outwards. It falls away on both sides, gathering
    into folds."""
    rng = random.Random(seed)
    waves = [(rng.uniform(1.2, 1.9), rng.uniform(0, 6.3), 1.0), (rng.uniform(2.6, 3.6), rng.uniform(0, 6.3), .45)]
    bm, bend, steep = bmesh.new(), .0060, 1.47
    along, across = 34, 26
    rows = []
    for i in range(along + 1):
        s = -inside + (inside + outside) * i / along
        row = []
        for j in range(across + 1):
            v = j / across - .5
            t = s + (.010 * math.sin(5 * v + seed) if abs(s) > .03 else 0)
            turned = max(-steep, min(steep, t / bend))
            hang = max(0, abs(t) - steep * bend)
            sign = 1 if t > 0 else -1
            x = bend * math.sin(turned) + sign * hang * math.cos(steep)
            z = bend * (math.cos(turned) - 1) - hang * math.sin(steep)
            fold = sum(size * math.sin(2 * math.pi * f * v + q) for f, q, size in waves)
            x += sign * min(1, hang / .06) * .0075 * (1 + fold)
            y = v * wide * (1 - .20 * min(1, hang / .09))
            row.append(bm.verts.new(((rim + x) * math.cos(y / rim) - rim, (rim + x) * math.sin(y / rim), z + .0016)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for j in range(across):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    bm.normal_update()
    if sum(f.normal.z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    back = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])["geom"]
    bmesh.ops.reverse_faces(bm, faces=[f for f in back if isinstance(f, bmesh.types.BMFace)])
    return p.add(name, bm, mat, frame, closed=False, crease=180)


Prop.draped = draped


def arc(r, a0, a1, n, stretch=1.0):
    """Points of an arc in the XZ plane, degrees from +X."""
    return [(r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), 0, r * stretch * math.sin(math.radians(a0 + (a1 - a0) * k / n)))
            for k in range(n + 1)]


def curve(points, n=5):
    """The same points joined by a smooth curve (Catmull-Rom), n steps between each pair."""
    p = [Vector(q) for q in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for k in range(n):
            t = k / n
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]


# ------------------------------------------------------------ things used by several props
def bucket(p, name, mat, r, h, frame=None, swing=-78, facing=0, grip=BLACK, level=None, liquid=None):
    """A hollow bucket: tapered wall, rolled rim, two ears and a wire handle that has flopped to one side."""
    f = frame or Matrix()
    foot = r * .76
    p.lathe(name, mat, [(0, .012), (foot - .012, .012), (foot - .004, .018), (r - .009, h - .02), (r - .008, h - .003), (r - .004, h),
                        (r + .003, h), (r + .006, h - .004), (r + .006, h - .015), (r + .002, h - .019), (r - .004, h - .021),
                        (r - .012, h * .80), (r - .008, h * .80 - .003), (r - .009, h * .80 - .010), (r - .017, h * .80 - .012),
                        (foot + .002, .012), (foot + .002, 0), (0, 0)], f, seg=40)
    if level:
        p.disc(name + ".liquid", liquid, foot + (r - .009 - foot) * level / h, level, f, seg=32)
    f = f @ turn(z=facing)
    for s in (1, -1):
        p.box(f"{name}.ear.{s}", mat, (s * (r + .004), 0, h - .034), (.012, .034, .034), .005, frame=f)
        p.tube(f"{name}.pin.{s}", STEEL, [(s * (r + .004), 0, h - .032), (s * (r + .015), 0, h - .032)], .005, 8, frame=f)
    hang = f @ at(0, 0, h - .032, turn(x=swing))
    bow = arc(r + .012, 0, 180, 20, 1.04)
    p.tube(name + ".handle", STEEL, bow, .0028, 6, frame=hang)
    p.tube(name + ".grip", grip, bow[8:13], [.007, .0095, .0095, .0095, .007], 10, frame=hang)


def runs_down(p, name, colour, r, h, frame, facing, rng):
    """Paint that ran over the rim of a tin: it wets part of the rim, sags from it in a curtain, and a few heavier runs
    have gone on down the side. They are flat to the tin, thin along their length and swollen where they stopped."""
    middle, reach = math.radians(facing + 180), rng.uniform(.55, .85)
    drops = []
    for k in range(rng.choice((4, 5))):
        a = middle + reach * (-.8 + 1.6 * (k + rng.uniform(.15, .85)) / 5)
        drops.append((a, h * rng.choice((.08, .14, .22, .34, .5)) * rng.uniform(.8, 1.15) + .012, rng.uniform(.0021, .0034)))
    bm = bmesh.new()
    vert = lambda q, a, z: bm.verts.new((q * math.cos(a), q * math.sin(a), z))
    n = max(16, round(2 * reach * r / .0042))
    rows = []
    for i in range(n + 1):
        a = middle + reach * (2 * i / n - 1)
        end = min(1, 5 * (1 - abs(2 * i / n - 1)))
        sag = .0025 + .0018 * math.sin(9 * a + facing) + sum(.0085 * math.exp(-((a - c) * r / (w * 1.7)) ** 2) for c, _, w in drops)
        rows.append([vert(r - .0085 * end, a, h + .0002), vert(r - .0030, a, h + .0011 * end), vert(r + .0007 * end, a, h - .0012), vert(r + .0008 * end, a, h - .0065),
                     vert(r - .0012, a, h - .0100), vert(r - .0014, a, h - .0104 - sag * end * .6), vert(r - .0022, a, h - .0108 - sag * end)])
    for a, b in zip(rows, rows[1:]):
        for k in range(6):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    for c, long, w in drops:
        steps, across = max(8, round(long / .006)), 6
        rings = []
        for i in range(steps + 1):
            t = i / steps
            z = h - .0095 - long * t
            swell = math.exp(-((t - 1) * long / .0055) ** 2)
            wide = w * (.80 + .15 * math.sin(5 * t + 9 * c) + .55 * swell) * math.sqrt(max(0, 1 - max(0, (t * long - long + .0034) / .0034) ** 2)) + 1e-5
            tall = .0008 + .0011 * swell
            rings.append([vert(r - .0021 + tall * math.sqrt(max(0, 1 - (2 * k / across - 1) ** 2)), c + .0012 / r * math.sin(3 * t + c) + wide / r * (2 * k / across - 1), z) for k in range(across + 1)])
        for a, b in zip(rings, rings[1:]):
            for k in range(across):
                bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    bm.normal_update()
    for f in bm.faces:              # all of it is seen from outside or above
        c = f.calc_center_median()
        if f.normal.dot(Vector((c.x, c.y, .4 * r))) < 0:
            f.normal_flip()
    p.add(name, bm, colour, frame, closed=False, crease=70)


def paint_tin(p, name, colour, r, h, frame, facing=0, lid=True, drips=True):
    """A steel tin with a coloured label, rolled rims, a pressed lid and a wire handle."""
    p.lathe(name, TIN, [(0, .003), (r - .004, .003), (r - .003, 0), (r, .001), (r, .005), (r - .003, .008), (r - .003, h - .010), (r, h - .007),
                        (r, h - .001), (r - .002, h), (r - .009, h), (r - .010, h - .003)] +
            ([(0, h - .003)] if lid else [(r - .010, h - .006), (r - .005, h - .009), (r - .005, .006), (0, .006)]), frame, seg=36)
    p.lathe(name + ".label", colour, [(r - .0035, h * .09), (r - .0018, h * .09), (r - .0018, h * .9), (r - .0035, h * .9)], frame, seg=36, loop=True)
    key = {WHITE: "gloss", GREEN: "satin", ORANGE: "primer"}.get(colour)
    if key and drips:
        heading = math.degrees(math.atan2(frame[1][0], frame[0][0]))
        for k in range(2):          # one of them always faces the game's camera
            p.label(f"{name}.print.{k}", key, min(h * .72 * 3, r * 2.75), frame @ at(0, 0, h * .5, turn(z=180 * k - 45 - heading)), r - .0012)
    rng = random.Random(round(r * 1e4 + h * 1e3 + facing))
    if lid:
        p.lathe(name + ".lid", TIN, [(0, h - .0035), (r - .011, h - .0035), (r - .011, h + .002), (r - .013, h + .003), (r - .017, h + .003), (r - .019, h),
                                     (r - .026, h - .0005), (r - .029, h + .0015), (0, h + .0015)], frame, seg=36)
        # Paint lies in the groove of the lid, where the brush was wiped, and a drop fell on the middle: thick, with a round edge.
        bm = bmesh.new()
        first, long, n = rng.uniform(0, 6.3), rng.uniform(2.2, 4.2), 44
        rows = []
        for i in range(n + 1):
            a, end = first + long * i / n, min(1, 7 * (1 - abs(2 * i / n - 1))) ** .5
            wide = end * (1 + .22 * math.sin(5 * a) + .12 * math.sin(11 * a + 1))
            middle = r - .0230
            rows.append([bm.verts.new(((middle + (q - middle) * end) * math.cos(a), (middle + (q - middle) * end) * math.sin(a), z)) for q, z in
                         ((r - .0185, h + .0006), (r - .0205, h + .0012 * end + .0002), (r - .0245, h + .0014 * end), (r - .0275 - .0035 * wide, h + .0024 * end), (r - .0290 - .0060 * wide, h + .0016))])
        for a, b in zip(rows, rows[1:]):
            for k in range(4):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
        size, lean, waves = r * rng.uniform(.13, .20), rng.uniform(0, 6.3), [(m, rng.uniform(.03, .10) / m ** .5, rng.uniform(0, 6.3)) for m in (1, 2, 3)]
        ox, oy, n = r * .22 * math.cos(lean), r * .22 * math.sin(lean), 30
        loops = []
        for q, z in ((1, .0015), (.93, .0021), (.78, .0026), (.4, .0028)):
            loops.append([bm.verts.new((ox + size * q * (1 + sum(k * math.sin(m * a + f) for m, k, f in waves)) * math.cos(a), oy + size * q * (1 + sum(k * math.sin(m * a + f) for m, k, f in waves)) * math.sin(a), h + z)) for a in (2 * math.pi * i / n for i in range(n))])
        for a, b in zip(loops, loops[1:]):
            for i in range(n):
                bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        bm.faces.new(loops[-1])
        bm.normal_update()
        for f in bm.faces:
            if f.normal.z < 0:
                f.normal_flip()
        p.add(name + ".dab", bm, colour, frame, closed=False, crease=80)
    if drips:
        runs_down(p, name + ".runs", colour, r, h, frame, facing, rng)
    f = frame @ turn(z=facing)
    for s in (1, -1):
        p.lathe(f"{name}.ear.{s}", TIN, [(0, 0), (.009, 0), (.008, .003), (.004, .005), (0, .005)], f @ at(s * (r - .003), 0, h * .8, turn(y=90 * s)), seg=10)
    p.tube(name + ".handle", STEEL, arc(r + .004, 0, 180, 18, 1.02), .0016, 6, frame=f @ at(0, 0, h * .8, turn(x=-102)))


def tape_roll(p, name, mat, r, inner, wide, frame):
    """A roll of tape standing on its flat side: a straight-sided band, its wound edges, a card core and a loose end."""
    p.lathe(name, mat, [(r - .0004, .0002), (r, .0008), (r, wide - .0008), (r - .0004, wide - .0002)], frame, 48).modifiers.clear()
    turns = 5
    for z, s in ((0, 1), (wide, -1)):
        # The edges of the turns never lie quite level.
        step_ = (r - inner - .003) / turns
        face = [(r - .0002 - step_ * k / 2, z + s * (.0004 if k % 2 else 0)) for k in range(2 * turns + 1)]
        p.lathe(f"{name}.edge.{s}", mat, face if s > 0 else face[::-1], frame, 48)
    p.lathe(name + ".core", CARD, [(inner, .0008), (inner + .0032, .0008), (inner + .0032, wide - .0008), (inner, wide - .0008)], frame, 36, loop=True)
    # The end of the tape, lifted a little off the roll.
    bm, rows = bmesh.new(), []
    for k in range(7):
        a, lift = math.radians(-62 - 6 * k), .0004 + .0052 * (k / 6) ** 2.2
        rows.append([bm.verts.new(((r + lift) * math.cos(a), (r + lift) * math.sin(a), z)) for z in (.0004, wide - .0004)])
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.0004)
    p.add(name + ".end", bm, mat, frame)


def closed_box(p, name, size, frame, seed=0, prints=()):
    """A shut, taped cardboard box (cartons.py). prints: (label, width, x, y, turned) on the lid."""
    from cartons import carton
    card, tape = carton(size, seed)
    p.add(name, card, CARD, frame)
    p.add(name + ".tape", tape, PACKING, frame)
    for k, (key, width, px, py, spin) in enumerate(prints):
        p.label(f"{name}.print.{k}", key, width, frame @ at(px, py, size[2] + .0009, turn(z=spin)))


def open_box(p, name, size, frame):
    """An open cardboard box with its flaps folded out."""
    x, y, z = size
    t = .005
    p.box(name + ".floor", CARD, (0, 0, .004), (x - .003, y - .003, .008), .001, frame=frame, seg=1)
    for s in (1, -1):
        p.box(f"{name}.side.{s}", CARD, (0, s * (y - t) / 2, z / 2), (x, t, z), .0015, frame=frame, seg=1)
        p.box(f"{name}.end.{s}", CARD, (s * (x - t) / 2, 0, z / 2), (t, y - 2 * t, z), .0015, frame=frame, seg=1)
        p.box(f"{name}.flap.{s}", CARD, (0, s * y * .22, 0), (x - .006, y * .44, .004), .0012, frame=frame @ at(0, s * y / 2, z, turn(x=-s * (38 if s > 0 else 62))), seg=1)
        p.box(f"{name}.tab.{s}", CARD, (s * y * .20, 0, 0), (y * .40, y - .006, .004), .0012, frame=frame @ at(s * x / 2, 0, z, turn(y=s * (50 if s > 0 else 24))), seg=1)


def wheel(p, name, r, thick, frame, hub=STEEL, spokes=28, seg=48, inner=None):
    """A wheel round Z: tyre, rim, hub and laced wire spokes."""
    inner = inner or r - thick
    mid, h = (r + inner) / 2, (r - inner) / 2
    p.lathe(name + ".tyre", TYRE, [(mid + h * math.cos(a), thick / 2 * math.sin(a)) for a in [2 * math.pi * k / 12 for k in range(12)]], frame, seg, loop=True)
    p.lathe(name + ".rim", STEEL, [(inner + .003, .011), (inner - .010, .010), (inner - .014, .004), (inner - .014, -.004), (inner - .010, -.010), (inner + .003, -.011)], frame, seg, loop=True)
    p.lathe(name + ".hub", hub, [(0, -.050), (.006, -.050), (.006, -.032), (.021, -.031), (.021, -.027), (.010, -.024), (.010, .024), (.021, .027), (.021, .031), (.006, .032), (.006, .050), (0, .050)], frame, 14)
    for k in range(spokes):
        side = 1 if k % 2 else -1
        a = 2 * math.pi * k / spokes
        b = a + (.9 if k % 4 < 2 else -.9)
        p.tube(f"{name}.spoke.{k:02d}", STEEL, [(.019 * math.cos(b), .019 * math.sin(b), side * .029), ((inner - .012) * math.cos(a), (inner - .012) * math.sin(a), side * .003)], .0011, 4, frame=frame)


def spanner(p, name, length, frame, mat=STEEL):
    """A combination spanner lying in XY: ring at one end, open jaw at the other."""
    j, w = length * .105, length * .045
    top = length / 2 - j
    # The open end: a round head turned 15 degrees, with a parallel-sided gap that runs well past its middle.
    gap, tilt = j * .47, math.radians(15)
    head = [(j * math.cos(math.radians(a)), j * math.sin(math.radians(a))) for a in range(-78, 53, 13)]
    head += [(j * .56, j * .93), (gap, j * .84), (gap, -j * .10), (gap * .55, -j * .34), (-gap * .55, -j * .34), (-gap, -j * .10), (-gap, j * .84), (-j * .56, j * .93)]
    head += [(j * math.cos(math.radians(a)), j * math.sin(math.radians(a))) for a in range(128, 233, 13)]
    jaw = [(x * math.cos(tilt) - y * math.sin(tilt), top + x * math.sin(tilt) + y * math.cos(tilt)) for x, y in head]
    ring = -length / 2 + j * .85
    p.plate(name, mat, jaw + [(-w * .8, 0), (-w, ring + j * .6), (w, ring + j * .6), (w * .8, 0)], length * .030, frame, bevel=length * .0025)
    p.lathe(name + ".ring", mat, [(j * .85, .022 * length), (j * .5, .022 * length), (j * .5, -.022 * length), (j * .85, -.022 * length)], frame @ at(0, ring, 0), 36, loop=True)


def adjustable(p, name, length, frame, mat=CHROME):
    """An adjustable wrench lying in XY, jaws up: a forged handle with a hole to hang it by, a fixed jaw, one that slides,
    and the knurled wheel that moves it."""
    k = length / .30
    q = lambda *points: [(x * k, y * k) for x, y in points]
    hole, top = -.128, .098
    # The handle: waisted, with a raised rim round a sunk panel.
    outline = [(.0125 * math.cos(math.radians(a)), hole + .0125 * math.sin(math.radians(a))) for a in range(180, 361, 20)]
    p.plate(name, mat, q(*outline, (.0115, -.09), (.0105, .02), (.0135, .060), (.0300, .080), (.0330, .098), (.0300, .118), (.0180, .146), (.0105, .150), (.0060, .144), (.0060, top),
                         (-.0270, top), (-.0290, .086), (-.0250, .070), (-.0135, .056), (-.0105, .02), (-.0115, -.09)), .0125 * k, frame, bevel=.0014 * k)
    p.plate(name + ".panel", BLACK, q((-.0062, -.098), (.0062, -.098), (.0056, .030), (-.0056, .030)), .0128 * k, frame, bevel=0)
    p.plate(name + ".jaw", mat, q((-.0275, top + .0006), (.0052, top + .0006), (.0052, top - .004), (-.0040, top + .006), (-.0062, .143), (-.0110, .149), (-.0185, .144), (-.0290, .114)), .0110 * k, frame, bevel=.0012 * k)
    p.lathe(name + ".wheel", STEEL, [(0, -.0085 * k)] + [(r * k, z * k) for z in (-.0085, -.0051, -.0017, .0017, .0051) for r, z in ((.0062, z), (.0075, z + .0009), (.0075, z + .0022), (.0062, z + .0032))] + [(0, .0085 * k)],
            frame @ at(-.0050 * k, .080 * k, 0, turn(y=90)), 16)
    p.lathe(name + ".eye", BLACK, [(0, -.0064 * k), (.0062 * k, -.0064 * k), (.0062 * k, .0064 * k), (0, .0064 * k)], frame @ at(0, hole * k, 0), 18)


def screwdriver(p, name, length, frame, grip=YELLOW):
    """Standing on its tip along Z, handle at the top."""
    g = length * .42
    p.lathe(name, grip, [(0, length), (.007, length), (.012, length - .006), (.0135, length - .02), (.0125, length - g * .55), (.0145, length - g * .8), (.010, length - g), (0, length - g)], frame, 12)
    p.lathe(name + ".collar", BLACK, [(0, length - g * .52), (.0142, length - g * .54), (.0142, length - g * .62), (0, length - g * .64)], frame, 12)
    p.tube(name + ".shaft", STEEL, [(0, 0, 0), (0, 0, .012), (0, 0, length - g + .004)], [.0022, .0034, .0034], 8, frame=frame)


def pliers(p, name, length, frame, grip=YELLOW):
    """Hanging in XZ, jaws up."""
    k = length / .22
    for s in (1, -1):
        p.tube(f"{name}.grip.{s}", grip, [(s * .004 * k, 0, .02 * k), (s * .014 * k, 0, 0), (s * .024 * k, 0, -.05 * k), (s * .022 * k, 0, -.11 * k), (s * .027 * k, 0, -.135 * k)],
               [.005 * k, .0065 * k, .008 * k, .0075 * k, .006 * k], 8, frame=frame)
        p.loft(f"{name}.jaw.{s}", STEEL, [(0, 0, 0, .007 * k, .011 * k), (.03 * k, 0, 0, .006 * k, .008 * k), (.075 * k, 0, 0, .004 * k, .003 * k)],
               10, frame @ at(s * .0055 * k, 0, .015 * k, turn(y=-90)))
    p.lathe(name + ".pivot", STEEL, [(0, -.009 * k), (.008 * k, -.009 * k), (.008 * k, .009 * k), (0, .009 * k)], frame @ at(0, 0, .02 * k, turn(x=90)), 12)


def brush(p, name, frame, handle=PINE):
    """A paint brush standing on its handle."""
    p.loft(name, handle, [(0, 0, 0, .004, .004), (.05, 0, 0, .0065, .005), (.10, 0, 0, .008, .005), (.13, 0, 0, .015, .006)], 10, frame @ turn(y=-90))
    p.box(name + ".ferrule", STEEL, (0, 0, .142), (.013, .034, .026), .002, frame=frame, seg=1)
    p.loft(name + ".bristles", BLACK, [(.152, 0, 0, .016, .005), (.185, 0, 0, .018, .005), (.198, 0, 0, .013, .002)], 10, frame @ turn(y=-90))


def spray_bottle(p, name, mat, h, frame):
    """h is the height of the bottle without its trigger head, which points along +X."""
    r = .036
    p.lathe(name, mat, [(0, 0), (r - .004, 0), (r, .004), (r, h * .30), (r - .003, h * .36), (r - .003, h * .62), (r, h * .68), (r - .006, h * .80), (.017, h * .92), (.014, h * .95), (.014, h), (0, h)], frame, 24)
    p.label(name + ".label", "glass", h * .20, frame @ at(0, 0, h * .49), r - .0024)
    p.lathe(name + ".collar", BLACK, [(0, h * .94), (.018, h * .94), (.018, h + .012), (.012, h + .016), (0, h + .016)], frame, 16)
    p.loft(name + ".head", BLACK, [(-.026, 0, h + .036, .009, .008), (-.012, 0, h + .034, .012, .017), (.012, 0, h + .036, .012, .014), (.036, 0, h + .040, .008, .008), (.046, 0, h + .040, .007, .007)], 12, frame)
    p.tube(name + ".nozzle", CABLE, [(.044, 0, h + .040), (.056, 0, h + .040)], .008, 8, frame=frame)
    p.tube(name + ".trigger", CABLE, [(.024, 0, h + .030), (.034, 0, h + .012), (.032, 0, h - .012), (.038, 0, h - .024)], [.005, .005, .0045, .003], 6, frame=frame)


def sack(p, name, size, frame, bag, key, seed=0):
    """A full plastic bag lying flat: pillow-shaped, a little lumpy, with a sealed seam at each end, printed all over
    the top."""
    rng = random.Random(seed)
    lumps = [(rng.uniform(14, 34), rng.uniform(14, 34), rng.uniform(0, 6.3)) for _ in range(4)]
    folds = [(rng.uniform(60, 130), rng.uniform(0, 6.3), rng.choice((1, -1))) for _ in range(6)]
    length, width, height = size
    along_x = [-.5, -.485, -.47, -.45, -.42, -.38, -.33, -.27, -.2, -.13, -.06, 0, .06, .13, .2, .27, .33, .38, .42, .45, .47, .485, .5]
    around = 44

    def ring(u):
        full = max(0, 1 - (abs(u) / .47) ** 5) ** .5 if abs(u) < .47 else 0
        w, h = width / 2 * (.93 + .07 * full), max(.0025, height / 2 * full)
        # Gathers running in from the sealed ends.
        gather = .0035 * max(0, 1 - abs(abs(u) - .43) / .10)
        out = []
        for k in range(around):
            a = 2 * math.pi * k / around
            c, s = math.cos(a), math.sin(a)
            x, y = u * length, w * math.copysign(abs(c) ** .7, c)
            z = height * .30 * (1 - full) + h * (1 + math.copysign(abs(s) ** .8, s))
            if s > 0:
                z += full * s * .0035 * sum(math.sin(fx * x + fy * y + q) for fx, fy, q in lumps)
                z += gather * s * sum(math.sin(f * y + q) for f, q, _ in folds) / 3
            out.append((x, y, z))
        return out

    rings = [ring(u) for u in along_x]
    bm = bmesh.new()
    verts = [[bm.verts.new(q) for q in points] for points in rings]
    for a, b in zip(verts, verts[1:]):
        for k in range(around):
            bm.faces.new((a[k], b[k], b[(k + 1) % around], a[(k + 1) % around]))
    bm.faces.new(verts[0])
    bm.faces.new(verts[-1])
    p.add(name, bm, bag, frame, crease=70)
    # The print: a skin over the top of the bag.
    from labels import LABELS, SIZE
    lx, ly, lw, lh = LABELS[key]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    first, last = 3, len(along_x) - 4
    top = [[bm.verts.new((q[0], q[1], q[2] + .0006)) for q in points[1:around // 2]] for points in rings[first:last + 1]]
    for a, b in zip(top, top[1:]):
        for k in range(len(a) - 1):
            f = bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
            for loop in f.loops:
                u, v = loop.vert.co.x / (length * .90) + .5, loop.vert.co.y / (width * .99) + .5
                loop[layer].uv = ((lx + 2 + (lw - 4) * u) / SIZE, 1 - (ly + 2 + (lh - 4) * (1 - v)) / SIZE)
    p.add(name + ".print", bm, PRINT, frame, closed=False, crease=70)["custom_uv"] = True


def flower_pot(p, name, r, h, frame):
    """A clay pot standing on its base; turn it over with the frame. r is the radius at the rim."""
    foot, t = r * .68, r * .10
    band = h * .24
    p.lathe(name, CLAY, [(r * .12, 0), (foot - .003, 0), (foot, .003), (r * .90, h - band), (r - .002, h - band), (r, h - band + .003), (r, h - .003), (r - .003, h),
                         (r - t, h), (r - t - .002, h - .004), (foot - t, .012), (r * .12, .012)], frame, 32, loop=True)


# ------------------------------------------------------------ the props
def model_ramp_bags():
    """The right-hand side of the mower ramp. Together these reach from the front wall to the ramp's edge with no gap
    a car fits through, on a slant that turns a car towards the ramp. The anchor is at (-1.2, -2.85) in the shed."""
    p = Prop("RampBags")
    sack(p, "bag.0", (.44, .30, .115), at(-.04, -.08, 0, turn(z=60)), COMPOST, "compost", 3)
    sack(p, "bag.1", (.43, .29, .105), at(.0, -.095, .108, turn(z=78)), WHITE, "tomato", 8)
    over = turn(x=180)
    flower_pot(p, "pot.0", .096, .165, at(.04, .262, .165, over))
    flower_pot(p, "pot.1", .096, .165, at(.043, .260, .203, over @ turn(z=20)))
    flower_pot(p, "pot.2", .070, .120, at(.205, .225, .120, over))
    flower_pot(p, "pot.3", .070, .120, at(.262, .098, .070, turn(x=97, z=75)))
    # A galvanised watering can behind the bags: open at the back, a hood over the front half, a long spout with a rose.
    f = at(.36, -.10, 0, turn(z=-35))
    p.lathe("can.body", GALVANISED, [(0, .004), (.072, .004), (.0755, 0), (.0785, .002), (.0785, .010), (.0760, .013), (.0755, .058), (.0785, .062), (.0755, .066), (.0750, .120),
                                (.0780, .124), (.0750, .128), (.0745, .166), (.0770, .168), (.0780, .1705), (.0765, .1730), (.0735, .1715), (.0730, .166), (.0725, .030), (0, .028)], f, 64)
    p.disc("can.water", DIRTY, .0724, .040, f, 48)
    bm, n = bmesh.new(), 24                 # the hood: a sheet from the front of the rim, rising a little to a straight edge
    rim = [(.0755 * math.cos(a), .0755 * math.sin(a)) for a in (math.radians(-98 + 196 * k / n) for k in range(n + 1))]
    rows = [[bm.verts.new((x + (-.004 - x) * t, y * (1 - .10 * t * (1 - abs(y) / .0755)), .1722 + .016 * math.sin(math.pi / 2 * t) * (1 - (y / .0755) ** 2))) for x, y in rim] for t in (0, .25, .5, .75, 1)]
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(q.normal.z for q in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    p.add("can.hood", bm, GALVANISED, f, closed=False)
    p.tube("can.hood.edge", GALVANISED, [tuple(v) for v in ((-.004, y, .1722 + .016 * (1 - (y / .0755) ** 2) + .0006) for y in (-.0745 + .149 * k / 14 for k in range(15)))], .0021, 8, frame=f)
    spout = [Vector(q) for q in ((.066, 0, .026), (.092, 0, .046), (.124, 0, .086), (.156, 0, .136), (.186, 0, .176), (.203, 0, .192))]
    p.tube("can.spout", GALVANISED, curve(spout, 4), [.0175 - .0085 * k / 20 for k in range(21)], 24, frame=f)
    p.lathe("can.spout.foot", GALVANISED, [(.0165, -.004), (.0215, -.002), (.0205, .003), (.0172, .006)], f @ at(.0735, 0, .031, turn(y=62)), 28)
    p.lathe("can.rose", GALVANISED, [(0, 0), (.0095, 0), (.0105, .004), (.0290, .024), (.0310, .0262), (.0305, .0285), (.0270, .0305), (0, .0335)], f @ at(.196, 0, .186, turn(y=48)), 40)
    p.tube("can.stay", GALVANISED, [(.070, 0, .150), (.160, 0, .142)], .0030, 10, frame=f)
    p.tube("can.handle", GALVANISED, curve([(-.0755, 0, .046), (-.112, 0, .062), (-.128, 0, .112), (-.108, 0, .176), (-.052, 0, .222), (.010, 0, .226), (.050, 0, .183)], 5), .0060, 12, frame=f)
    for q, lean in (((-.0765, 0, .046), 90), ((.050, 0, .184), 20)):
        p.box(f"can.handle.foot.{lean}", GALVANISED, (0, 0, 0), (.022, .016, .0022), .0008, turn(y=lean), f @ at(*q))


def model_ramp_crate():
    """The left-hand side of the mower ramp: a crate of pots from the end of the ladder to the ramp's edge, and the
    mower's petrol can. The anchor is at (-1.2, -2.05) in the shed."""
    p = Prop("RampCrate")
    f = at(-.045, .005, 0, turn(z=-20))
    x, y, t = .34, .22, .010
    for k in range(4):
        p.box(f"box.floor.{k}", PINE_CRATE, (0, (k - 1.5) * .0495, .010), (x - .024, .044, .008), .0015, frame=f)
    for s in (1, -1):
        for k, z in enumerate((.030, .078, .126)):
            p.box(f"box.side.{s}.{k}", PINE_CRATE, (0, s * (y - t) / 2, z), (x, t, .042), .002, frame=f)
            p.box(f"box.end.{s}.{k}", PINE_CRATE, (s * (x - t) / 2, 0, z), (t, y - 2 * t - .001, .042), .002, frame=f)
        for e in (1, -1):
            p.box(f"box.post.{s}.{e}", PINE_CRATE, (e * (x / 2 - t - .0105), s * (y / 2 - t - .0105), .083), (.020, .020, .136), .002, frame=f)
    flower_pot(p, "pot.0", .062, .110, f @ at(-.085, .018, .0145))
    flower_pot(p, "pot.1", .062, .110, f @ at(-.083, .018, .050, turn(x=3, z=30)))
    flower_pot(p, "pot.2", .050, .090, f @ at(.040, -.035, .0145))
    flower_pot(p, "pot.3", .050, .090, f @ at(.100, .045, .1045, turn(x=180)))
    # A hand trowel lying from the crate's edge to the rim of a pot.
    g = f @ at(.030, .060, .1397, turn(y=-17.3, z=62))
    p.loft("trowel.handle", BEECH, [(0, 0, 0, .007, .007), (.012, 0, 0, .011, .011), (.055, 0, 0, .0095, .0095), (.095, 0, 0, .011, .011), (.105, 0, 0, .007, .007)], 12, g)
    p.tube("trowel.neck", STEEL, [(.004, 0, 0), (-.030, 0, .004), (-.050, 0, -.004)], .0036, 8, frame=g)
    p.loft("trowel.blade", STEEL, [(-.045, 0, -.004, .012, .002), (-.060, 0, -.006, .024, .0025), (-.100, 0, -.006, .022, .0025), (-.130, 0, -.004, .010, .002), (-.140, 0, -.003, .002, .0012)], 14, g)
    # The petrol can for the mower.
    c = at(.245, -.010, 0, turn(z=12))
    p.box("can.body", JERRY, (0, 0, .085), (.175, .115, .170), .022, frame=c, seg=4)
    for s in (1, -1):
        p.box(f"can.panel.{s}", JERRY, (0, s * .0570, .080), (.110, .006, .090), .0028, frame=c)
    for s in (1, -1):
        p.label(f"can.print.{s}", "petrol", .072, c @ at(0, s * .0604, .080, turn(x=90, z=180 if s > 0 else 0)))
    p.tube("can.handle", JERRY, [(-.062, 0, .160), (-.060, 0, .192), (-.046, 0, .204), (.016, 0, .204), (.028, 0, .192), (.030, 0, .160)], .0095, 10, frame=c)
    p.lathe("can.cap", BLACK, [(0, 0), (.021, 0), (.021, .018), (.018, .021), (0, .021)], c @ at(.062, 0, .166), 20)
    p.tube("can.spout", YELLOW, [(.062, 0, .182), (.072, 0, .204), (.108, 0, .236)], [.010, .009, .006], 10, frame=c)


def model_bucket():
    p = Prop("Bucket")
    bucket(p, "body", BLACK, .134, .28, swing=-82, facing=35, grip=BLACK)


def model_wash_bucket():
    p = Prop("WashBucket")
    bucket(p, "body", RED, .145, .30, swing=80, facing=-30, level=.225, liquid=SOAPY)
    p.box("sponge", SPONGE, (.03, -.02, .232), (.12, .08, .045), .010, turn(4, -5, 17))
    p.draped("cloth", CLOTH, .165, .115, .055, turn(z=-8) @ at(.146, 0, .3005), .146, 5)


def model_mop_bucket():
    p = Prop("MopBucket", keep=("Mop.handle", "Mop.string"))
    f = at(.039, -.129, 0)
    bucket(p, "body", BLUE, .154, .28, f, swing=84, facing=60, level=.215, liquid=DIRTY)
    # A wringer basket hung in one side of the rim.
    w = f @ at(-.055, -.045, 0)
    p.lathe("wringer", YELLOW, [(.040, .235), (.078, .289), (.086, .292), (.086, .296), (.074, .296), (.034, .238)], w, 24, loop=True)
    for k in range(9):
        a = 2 * math.pi * k / 9
        p.box(f"wringer.rib.{k}", YELLOW, (.052 * math.cos(a), .052 * math.sin(a), .262), (.006, .010, .06), .002, turn(0, 32, math.degrees(a)), w, 1)
    p.disc("wringer.floor", BLACK, .042, .236, w, 20)
    # The mop head, soaked and heaped where the handle goes in.
    rng = random.Random(4)
    foot = Vector((.045, -.058, .20))
    p.tube("clamp", BLACK, [(.044, -.057, .205), (.030, -.036, .275)], [.030, .017], 12)
    # Cotton cords: they spring out of the clamp, then flop over each other and trail in the water.
    for k in range(84):
        a = 2 * math.pi * (k * .382) + rng.uniform(-.15, .15)
        reach, lift, sway = rng.uniform(.050, .100), rng.uniform(.030, .056), rng.uniform(-.5, .5)
        path = [foot + Vector((.012 * math.cos(a), .012 * math.sin(a), .034))]
        for t in (.22, .42, .62, .82, 1):
            b = a + sway * t * t + rng.uniform(-.10, .10)
            path.append(foot + Vector((reach * t * math.cos(b), reach * t * math.sin(b), lift + .012 * math.sin(math.pi * min(1, t * 1.5)) - (lift - .012) * t ** 2.2 + rng.uniform(0, .004))))
        r = rng.uniform(.0026, .0036)
        p.tube(f"strand.{k:02d}", STRING, curve(path, 2), r, 5)


PAINT_TINS_SHIFT = (-.8775, .015, 0)     # the coordinates below are from an older anchor, when a fifth tin stood further west


def model_paint_tins():
    p = Prop("PaintTins")
    p.offset = p.offset @ at(*PAINT_TINS_SHIFT)
    for i, (x, y, r, h, colour, facing) in enumerate(((.830, -.267, .075, .17, WHITE, 40), (.530, -.007, .08, .18, GREEN, 115), (.230, -.267, .075, .17, ORANGE, 10),
                                                      (1.530, .243, .07, .16, GREEN, 70))):
        paint_tin(p, f"tin.{i}", colour, r, h, at(x, y, 0), facing)
    # The tipped one, mouth towards the spill, with paint still in it.
    back, mouth = Vector((.400, .240, .075)), Vector((.340, .100, .075))
    lying = along(back, mouth)
    paint_tin(p, "tipped", GREEN, .075, .152, lying, facing=25, lid=False, drips=False)
    axis = (mouth - back).normalized()
    side = Vector((-axis.y, axis.x, 0))
    bm = bmesh.new()
    low, half = .018, math.sqrt(.070 ** 2 - (.075 - .018) ** 2)
    ends = [(back + axis * .008, half), (mouth - axis * .008, half), (mouth + axis * .004, half * .75), (mouth + axis * .016, half * .5)]
    heights = (low, low, .012, .003)
    rows = [[bm.verts.new((c.x + side.x * s * w, c.y + side.y * s * w, z)) for s in (-1, -.4, .4, 1)] for (c, w), z in zip(ends, heights)]
    for a, b in zip(rows, rows[1:]):
        for k in range(3):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    for face in bm.faces:
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()
    p.add("tipped.paint", bm, "Spilt paint green", closed=False, crease=180)
    # Its lid, prised off and lying near.
    p.lathe("tipped.lid", TIN, [(0, 0), (.062, 0), (.064, .003), (.062, .006), (.058, .006), (.056, .003), (0, .003)], at(.235, .215, .0005, turn(1.5, 0, 0)), 32)


def model_bench_clutter():
    """The far half of the row down the middle of the bench: a box, three pots and a spirit level, close enough
    together that no car fits between them. The anchor is at (-2.72, 2.70) on the bench."""
    p = Prop("BenchClutter")
    closed_box(p, "box", (.34, .18, .15), at(-.455, -.012, 0, turn(z=3)), 3, (("cables", .15, .075, -.055, 2),))
    p.cloth("rag", CLOTH, (.17, .15), at(-.50, -.012, .1535, turn(z=24)), 2, .012, 20)
    x = -.220
    paint_tin(p, "pot", WHITE, .048, .115, at(x, .012, 0), 20, lid=False)
    for k, (dx, dy, lean, spin, handle) in enumerate(((.012, .010, 9, 20, PINE), (-.014, .008, 12, 150, YELLOW), (.004, -.016, 11, 265, RED))):
        brush(p, f"brush.{k}", at(x + dx, .012 + dy, .008, turn(z=spin) @ turn(y=lean)), handle)
    x = -.097
    p.lathe("jar", ORANGE, [(0, 0), (.044, 0), (.048, .005), (.048, .085), (.040, .098), (.038, .104), (0, .104)], at(x, -.018, 0), 28)
    p.lathe("jar.lid", BLACK, [(0, .101), (.043, .101), (.044, .104), (.044, .122), (.041, .125), (.036, .1235), (0, .1235)], at(x, -.018, 0), 28)
    x = .026
    paint_tin(p, "tools", GREY, .048, .12, at(x, .008, 0), 80, lid=False, drips=False)
    for k, (dx, dy, lean, spin, colour) in enumerate(((.014, 0, 11, 0, YELLOW), (-.010, .014, 13, 130, RED), (-.006, -.016, 10, 250, BLUE))):
        screwdriver(p, f"driver.{k}", .19 + .012 * k, at(x + dx * .3, .008 + dy * .3, .008, turn(z=spin) @ turn(y=lean)), colour)
    # A spirit level standing on its edge.
    f = at(.383, -.004, 0, turn(z=-2))
    p.box("level", YELLOW, (0, 0, .029), (.570, .022, .058), .003, frame=f)
    for s in (1, -1):
        p.box(f"level.cap.{s}", BLACK, (s * .2875, 0, .029), (.007, .026, .062), .002, frame=f)
        p.box(f"level.face.{s}", STEEL, (0, s * .0113, .046), (.30, .0012, .010), 0, frame=f)
    for k, x in enumerate((-.185, 0, .185)):
        p.box(f"level.window.{k}", BLACK, (x, 0, .053), (.056, .0245, .014), .002, frame=f, seg=1)
        p.tube(f"level.vial.{k}", GREEN, [(x - .021, 0, .0585), (x + .021, 0, .0585)], .0055, 10, frame=f)


def model_bench_divider():
    """The near half of that row, from the front edge of the bench between the drawer and the plank: a clamped batten,
    a paint tin, a hand plane, a mug and a roll of tape. The anchor is at (-1.73, 2.46) on the bench."""
    p = Prop("BenchDivider")
    b = at(.300, -.092, 0, turn(z=1.5))
    p.box("batten", PINE, (0, 0, .0225), (.045, .325, .045), .003, frame=b)
    # The clamp: a bent bar over the batten and down round the edge of the bench top, which is 5 cm thick.
    c = at(.300, -.215, 0)
    p.box("clamp.top", BLUE, (0, -.010, .056), (.022, .105, .018), .004, frame=c)
    p.box("clamp.back", BLUE, (0, -.0625, -.016), (.0205, .0175, .160), .004, frame=c)
    p.box("clamp.jaw", BLUE, (0, -.030, -.089), (.022, .070, .018), .004, frame=c)
    p.lathe("clamp.pad", STEEL, [(0, 0), (.015, 0), (.015, .005), (0, .005)], c @ at(0, .024, .0452), 16)
    p.tube("clamp.screw", STEEL, [(0, -.018, -.150), (0, -.018, -.053)], .006, 10, frame=c)
    p.tube("clamp.bar", STEEL, [(-.034, -.018, -.146), (.034, -.018, -.146)], .0035, 8, frame=c)
    paint_tin(p, "tin", WHITE, .08, .18, at(.280, .175, 0), 150)
    # A hand plane: an iron casting with a flat sole, a chromed lever cap over the blade, a brass wheel, and beech to hold.
    f = at(.062, .200, 0, turn(z=-3))
    toe = [(.1290 - .012 * (1 - math.cos(math.radians(a))), .0325 * math.sin(math.radians(a))) for a in range(-90, 91, 18)]
    p.plate("plane.sole", STEEL, [(-.126, -.0325), (.110, -.0325), *toe[1:-1], (.110, .0325), (-.126, .0325)], .0070, f @ at(0, 0, .0035), .0006)
    p.box("plane.bed", BLACK, (-.006, 0, .0085), (.222, .055, .004), .0008, frame=f, seg=1)
    cheek = [(-.112, .004), (.112, .004), (.108, .010), (.086, .014), (.066, .021), (.050, .034), (.036, .047), (.018, .0545), (-.006, .0560), (-.024, .0510), (-.038, .040), (-.052, .028), (-.074, .019), (-.104, .013), (-.112, .010)]
    for s in (1, -1):
        p.plate(f"plane.cheek.{s}", STEEL, cheek, .0040, f @ at(0, s * .0305, 0, turn(x=90)), .0008)
    slope = f @ at(.018, 0, .006, turn(y=45))            # along the blade, which leans back at 45 degrees
    p.box("plane.frog", BLACK, (-.036, 0, -.0085), (.066, .044, .013), .002, frame=slope)
    p.box("plane.iron", CHROME, (-.050, 0, 0), (.128, .050, .0026), .0006, frame=slope, seg=1)
    p.box("plane.chip", STEEL, (-.040, 0, .0026), (.096, .050, .0024), .0008, frame=slope, seg=1)
    cap = [(.004, -.024), (-.004, -.0250), (-.030, -.0245), (-.052, -.0200), (-.066, -.0165), (-.078, -.0160), (-.084, -.0110), (-.086, 0)]
    p.plate("plane.cap", CHROME, cap + [(x, -y) for x, y in cap[-2::-1]], .0060, slope @ at(0, 0, .0072), .0018)
    p.loft("plane.lever", CHROME, [(-.098, 0, .0170, .0070, .0016), (-.090, 0, .0160, .0085, .0024), (-.074, 0, .0128, .0070, .0030), (-.064, 0, .0110, .0050, .0026)], 14, slope)
    p.lathe("plane.screw", STEEL, [(0, 0), (.0062, 0), (.0062, .0020), (.0045, .0034), (0, .0036)], slope @ at(-.036, 0, .0100), 16)
    p.lathe("plane.wheel", BRASS, [(0, -.0045), (.0105, -.0045), (.0118, -.0030), (.0118, .0030), (.0105, .0045), (0, .0045)], slope @ at(-.080, 0, -.017, turn(y=90)), 28)
    p.loft("plane.tote", BEECH, [(.006, 0, .002, .010, .016), (.026, 0, -.003, .0105, .0138), (.040, 0, -.006, .0108, .0128), (.058, 0, -.003, .0108, .0130), (.075, 0, .004, .0102, .0140), (.088, 0, .009, .0098, .0158), (.098, 0, .012, .009, .0165), (.104, 0, .0135, .0068, .0130), (.107, 0, .014, .003, .006)], 24, f @ at(-.086, 0, 0, turn(y=-78)))
    p.lathe("plane.knob", BEECH, [(0, .008), (.0145, .008), (.0145, .013), (.0118, .018), (.0100, .025), (.0112, .032), (.0148, .040), (.0170, .046), (.0172, .051), (.0152, .056), (.0110, .0595), (.0055, .0612), (0, .0616)], f @ at(.092, 0, 0), 24)
    p.lathe("plane.knob.screw", BRASS, [(.0048, .0600), (.0048, .0626), (.0030, .0636), (0, .0638)], f @ at(.092, 0, 0), 14)
    # A mug and a roll of duct tape.
    g = at(-.142, .212, 0, turn(z=62))
    p.lathe("mug", "Glazed mug", [(0, .003), (.034, .003), (.036, 0), (.0385, .001), (.0408, .004), (.0420, .010), (.0420, .0915), (.0415, .0938), (.0402, .0948), (.0390, .0938), (.0385, .0915), (.0382, .062), (0, .062)], g, 64)
    # Half drunk: a brown film shows how full it was, and the coffee creeps up the glaze at its edge.
    p.lathe("mug.film", COFFEE, [(.0386, .0700), (.0380, .0701), (.0379, .0712), (.0386, .0713)], g, 48, loop=True)
    p.lathe("mug.coffee", COFFEE, [(.0384, .0668), (.0376, .0654), (.0362, .0649), (.0330, .0648), (0, .0648)][::-1] + [(.0384, .0625), (0, .0625)], g, 48)
    p.tube("mug.handle", "Glazed mug", curve([(.0400, 0, .079), (.0560, 0, .080), (.0690, 0, .070), (.0725, 0, .050), (.0660, 0, .031), (.0540, 0, .022), (.0400, 0, .021)], 4), .0052, 16, frame=g)
    t = at(-.249, .224, 0)
    tape_roll(p, "tape", DUCT, .055, .036, .048, t)



def cabinet(p, frame, w, d, h, fronts, z0=0.0, mat=RED):
    """A steel tool cabinet, front towards -Y: separate drawers with full-width pulls, a railed top with a mat."""
    p.box("case", mat, (0, 0, z0 + (h - z0) / 2), (w, d, h - z0), .006, frame=frame)
    y = -d / 2
    for i, (z, tall) in enumerate(fronts):
        p.box(f"drawer.{i}.gap", BLACK, (0, y - .0005, z), (w - .034, .003, tall + .006), 0, frame=frame)
        p.box(f"drawer.{i}", mat, (0, y - .006, z), (w - .042, .012, tall - .002), .003, frame=frame)
        p.box(f"drawer.{i}.pull", STEEL, (0, y - .016, z + tall / 2 - .010), (w - .050, .012, .014), .004, frame=frame)
        p.box(f"drawer.{i}.tag", WHITE, (-w * .34, y - .0125, z - .006), (.050, .0016, .018), .0005, frame=frame, seg=1)
    for s in (1, -1):
        p.box(f"rail.x{s}", mat, (0, s * (d / 2 - .007), h + .005), (w, .014, .014), .004, frame=frame)
        p.box(f"rail.y{s}", mat, (s * (w / 2 - .007), 0, h + .005), (.014, d - .026, .014), .004, frame=frame)
        for t in (1, -1):
            p.box(f"corner.{s}.{t}", BLACK, (s * (w / 2 - .010), t * (d / 2 - .010), h + .004), (.028, .028, .022), .006, frame=frame)
    p.lathe("lock", CHROME, [(0, .0), (.010, 0), (.010, .005), (.007, .007), (0, .007)], frame @ at(w * .40, y - .001, h - .014, turn(x=90)), 14)


def side_handle(p, name, frame, length, out=.04, r=.007, mat=CHROME):
    """A bar handle on a wall facing +X, running along Y."""
    a = length / 2
    p.tube(name, mat, smooth_line([(-.004, -a, 0), (out - .016, -a, 0), (out - .0047, -a + .0047, 0), (out, -a + .016, 0), (out, a - .016, 0), (out - .0047, a - .0047, 0), (out - .016, a, 0), (-.004, a, 0)], 3), r, 12, frame=frame)
    for s in (1, -1):
        p.lathe(f"{name}.foot.{s}", mat, [(0, 0), (.015, 0), (.014, .004), (0, .005)], frame @ at(0, s * a, 0, turn(y=90)), 12)


def model_bench_chest():
    p = Prop("BenchToolChest")
    f = at(0, .011, 0)
    # The bottom slot stays black and open: its drawer is the one standing on the bench.
    cabinet(p, f, .85, .52, .352, [(.129, .080), (.215, .080), (.301, .080)])
    p.box("slot", BLACK, (0, -.2595, .046), (.812, .004, .066), 0, frame=f)
    p.box("mat", BLACK, (0, 0, .353), (.80, .47, .005), .002, frame=f, seg=1)
    for s in (1, -1):
        side_handle(p, f"handle.{s}", f @ at(s * .425, 0, .215, turn(z=0 if s > 0 else 180)), .14)
    p.label("badge", "badge", .11, f @ at(.0, -.2745, .305, turn(x=90)))
    spanner(p, "spanner", .20, f @ at(-.24, .05, .359, turn(z=62)))
    p.cloth("rag", CLOTH, (.15, .12), f @ at(.27, .04, .355, turn(z=-15)), 9, .012, 16)


def model_scooter_crate():
    """The crate the scooter leans on. The boards overlap by a couple of millimetres where they meet, like a real
    crate; if two of them end in exactly the same plane they flicker in the game."""
    p = Prop("ScooterCrate")
    for i in range(5):
        p.box(f"top.{i}", PINE_CRATE, (0, -.200 + i * .1, .210), (.500, .085, .020), .004, seg=2)
    for s in (1, -1):
        p.box(f"side.{s}", PINE_CRATE, (s * .238, 0, .0995), (.020, .496, .199), .002, seg=1)
        for j in range(2):
            p.box(f"slat.{s}.{j}", PINE_CRATE, (0, s * .240, .050 + j * .1), (.500, .020, .070), .003, seg=1)


def model_drawer():
    """The chest's bottom drawer, lying on the bench as part of the course. The driving faces and walls are
    invisible ones from DRAWER in build_garage_blend.py, so change its size in both places."""
    p = Prop("Drawer")
    x0, x1, y0, y1, w = -.435, .315, -.199, .221, .008
    xm, ym, long, deep = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    # The front and back run the full length and the ends and floor fit between them, so no two faces share a plane.
    p.box("floor", GREY, (xm, ym, .003), (long - w, deep - w, .006), 0, seg=1)
    p.box("back", GREY, (xm, y1 - w / 2, .025), (long, w, .050), .002)
    for name, x in (("left", x0 + w / 2), ("right", x1 - w / 2)):
        p.box(f"end.{name}", GREY, (x, ym, .0245), (w, deep - 2 * w + .001, .049), .002)
    p.box("front", RED, (xm, y0 + w / 2, .035), (long, w, .070), .002)
    p.box("pull", STEEL, (xm, y0 - .010, .060), (long - .06, .020, .014), .004)
    p.box("tag", WHITE, (x0 + .13, y0 - .0005, .036), (.050, .0016, .018), .0005, seg=1)
    for name, x, base in (("in", x1, 0), ("out", x0 + w, .006)):
        p.plate(f"wedge.{name}", RUBBER, [(0, 0), (.12, 0), (0, .050 - base)], deep - .040, at(x, ym, base, turn(x=90)), .0015)


def model_tool_chest():
    p = Prop("ToolChest")
    f = at(.053, 0, 0, turn(z=-90))     # its front faces -X, towards the room
    cabinet(p, f, .60, .45, .86, [(.200, .150), (.355, .140), (.500, .130), (.635, .120), (.755, .100)], z0=.10)
    p.box("mat", BLACK, (0, 0, .861), (.55, .40, .005), .002, frame=f, seg=1)
    side_handle(p, "handle", f @ at(.30, 0, .78), .34, .06, .010)
    for x in (1, -1):
        for y in (1, -1):
            c = f @ at(x * .25, y * .18, 0)
            p.lathe(f"castor.{x}.{y}", BLACK, [(0, -.014), (.034, -.014), (.038, -.010), (.038, .010), (.034, .014), (0, .014)], c @ at(0, 0, .038, turn(x=90, z=20 * x * y)), 18)
            p.box(f"castor.{x}.{y}.fork", STEEL, (0, 0, .078), (.040, .044, .050), .005, frame=c)
    p.label("badge", "badge", .12, f @ at(.0, -.2505, .815, turn(x=90)))
    p.box("tray", GREY, (-.12, .05, .872), (.22, .15, .016), .004, frame=f)
    for k in range(3):
        spanner(p, f"spanner.{k}", .17 - .025 * k, f @ at(-.17 + .045 * k, .05, .884, turn(z=4 * k - 4)))
    p.lathe("oilcan", ORANGE, [(0, 0), (.036, 0), (.038, .003), (.038, .060), (.030, .070), (.010, .078), (.005, .12), (.003, .14), (0, .14)], f @ at(.17, .08, .863), 22)


def model_jerry_can():
    p = Prop("JerryCan")
    f = at(0, 0, 0, turn(z=28.65))
    p.box("body", JERRY, (0, 0, .150), (.156, .336, .300), .034, frame=f, seg=4)
    p.box("seam", JERRY, (0, 0, .150), (.007, .346, .308), .003, frame=f)
    for s in (1, -1):
        for t in (1, -1):
            p.box(f"press.{s}.{t}", JERRY, (s * .0775, 0, .150), (.009 if t > 0 else .0070, .285, .024), .0034, turn(x=t * 40), f)
        p.box(f"press.rim.{s}", JERRY, (s * .0775, 0, .150), (.008, .060, .060), .0039, turn(x=45), f)
    # Three carrying bars side by side, so two people can share it.
    for k in (-1, 0, 1):
        x = k * .046
        p.tube(f"handle.{k}", JERRY, [(x, -.100, .285), (x, -.095, .318), (x, -.080, .330), (x, .010, .330), (x, .025, .318), (x, .030, .285)], .0085, 10, frame=f)
    p.box("handle.tie", JERRY, (0, -.035, .330), (.104, .018, .010), .004, frame=f)
    p.lathe("neck", JERRY, [(0, 0), (.036, 0), (.034, .026), (0, .026)], f @ at(0, .105, .285, turn(x=-22)), 20)
    p.lathe("cap", STEEL, [(0, 0), (.031, 0), (.033, .003), (.033, .017), (.029, .021), (.012, .022), (0, .022)], f @ at(0, .105, .285, turn(x=-22)) @ at(0, 0, .026), 20)
    p.box("cap.lever", STEEL, (0, .006, .056), (.016, .076, .007), .003, frame=f @ at(0, .105, .285, turn(x=-22)))


def model_oil_drum():
    """A 200 litre drum: pressed hoops round the wall, a rolled rim, a sunk lid with two screw bungs."""
    p = Prop("OilDrum")
    wall = [(.268, .010), (.285, .014), (.290, .006), (.294, 0), (.297, .008), (.294, .020), (.287, .026)]
    for z in (.300, .600):
        wall += [(.287, z - .020), (.291, z - .012), (.297, z - .004), (.297, z + .004), (.291, z + .012), (.287, z + .020)]
    for z in (.440, .740, .160):
        wall += [(.287, z - .008), (.2885, z), (.287, z + .008)]
    wall.sort(key=lambda q: q[1] if q[1] > .03 else -1)
    head = [wall[i] for i in range(7)]
    rim = [(.287, .866), (.294, .872), (.2965, .881), (.294, .889), (.289, .892), (.284, .889), (.282, .880), (.281, .868), (.274, .866),
           (.262, .8655), (.258, .8685), (.150, .8690), (.147, .8720), (0, .8735)]
    p.lathe("body", "Oil drum rust", head + [q for q in wall if q not in head] + rim, seg=96)
    for k in range(2):
        p.label(f"print.{k}", "drum", .235, at(0, 0, .450, turn(z=180 * k - 50)), .2925)
    for x, y, r in ((.195, .06, .036), (-.16, -.13, .020)):
        f = at(x, y, .8685)
        p.lathe(f"bung.ring.{r}", "Oil drum rust", [(r + .007, 0), (r + .005, .004), (r, .005), (r - .001, .001)], f, 28)
        p.lathe(f"bung.{r}", STEEL, [(r - .001, .001), (r - .002, .006), (r - .007, .007), (r - .010, .003), (0, .003)], f, 28)
        for k in (0, 90):
            p.box(f"bung.bar.{r}.{k}", STEEL, (0, 0, .0045), (r * 1.4, .007, .004), .001, turn(z=k + 20), f)


def model_cable_reel():
    """Stands upright on its frame. The anchor of this prop is 8 cm under the floor."""
    p = Prop("CableReel")
    f = at(0, 0, .080, turn(z=17))
    axis = f @ at(0, 0, .180, turn(x=90))       # Z of this frame is the reel's axle, towards -Y
    for s in (1, -1):
        p.lathe(f"flange.{s}", YELLOW, [(0, .0), (.060, 0), (.064, .004), (.125, .004), (.132, .008), (.150, .008), (.153, .004), (.153, -.004), (.150, -.007), (0, -.007)],
                axis @ at(0, 0, .072 * s, turn(x=0 if s > 0 else 180)), 36)
    wound = []
    for k in range(13):
        z = -.060 + .010 * k
        wound += [(.112, z - .0045), (.1175, z), (.112, z + .0045)]
    p.lathe("cable", CABLE, [(0, -.066)] + [(.1, -.066)] + wound + [(.1, .066), (0, .066)], axis, 36)
    p.lathe("sockets", BLACK, [(0, 0), (.056, 0), (.056, .012), (.052, .016), (0, .016)], axis @ at(0, 0, .074), 28)
    for k in range(4):
        a = math.pi / 4 + math.pi / 2 * k
        p.lathe(f"socket.{k}", GREY, [(.017, 0), (.019, 0), (.019, .004), (.013, .004), (.013, .001), (.017, .001)][:6], axis @ at(.030 * math.cos(a), .030 * math.sin(a), .089), 14, loop=True)
    p.tube("crank", BLACK, [(.115, .02, .078), (.115, .02, .108)], [.008, .011], 10, frame=axis)
    for s in (1, -1):
        y = s * .100
        p.tube(f"frame.{s}", BLACK, [(-.130, y, .008), (-.120, y, .010), (-.030, y, .150), (0, y, .180), (.030, y, .150), (.120, y, .010), (.130, y, .008)], .009, 10, frame=f)
        p.tube(f"stalk.{s}", BLACK, [(0, y, .175), (0, y, .345)], .009, 10, frame=f)
        p.tube(f"foot.{s}", BLACK, [(s * .125, -.108, .009), (s * .125, .108, .009)], .009, 10, frame=f)
    p.tube("carry", BLACK, [(0, -.100, .340), (0, -.096, .352), (0, -.080, .358), (0, .080, .358), (0, .096, .352), (0, .100, .340)], .009, 10, frame=f)
    p.tube("carry.grip", BLACK, [(0, -.055, .358), (0, .055, .358)], .0135, 12, frame=f)
    p.tube("lead", CABLE, curve([(-.112, -.02, .200), (-.118, -.02, .120), (-.135, -.03, .040), (-.165, -.05, .008), (-.215, -.085, .0055), (-.255, -.070, .0055), (-.270, -.025, .0055), (-.245, .015, .0055)]), .005, 8, frame=f)
    p.box("plug", BLACK, (-.232, .036, .016), (.036, .046, .030), .007, turn(z=32), f)


def model_cardboard_boxes():
    p = Prop("CardboardBoxes")
    closed_box(p, "lower", (.55, .42, .34), at(0, 0, 0, turn(z=10.3)), 1, (("xmas", .20, -.15, -.17, 3),))
    # What came in it, printed on both long sides, with a hole to carry it by at each end.
    big = at(0, 0, 0, turn(z=10.3))
    arrow = lambda x: [(x - .009, .070), (x - .009, .112), (x - .022, .112), (x, .142), (x + .022, .112), (x + .009, .112), (x + .009, .070)]
    slot = [(.040 * s + .014 * math.cos(math.radians(a)), .014 * math.sin(math.radians(a))) for s, start in ((1, -90), (-1, 90)) for a in range(start, start + 181, 20)]
    for s in (1, -1):
        side = big @ at(0, s * .2106, 0, turn(x=90, z=180 if s > 0 else 0))
        p.ink(f"lower.ink.{s}", side, [arrow(.168), arrow(.222), [(.138, .054), (.252, .054), (.252, .061), (.138, .061)], [(-.238, .196), (.045, .196), (.045, .1995), (-.238, .1995)]],
              [("STALWART", .044, -.238, .218), ("FOLDING BENCH", .0205, -.238, .162), ("GROSS 24.5 KG", .0098, -.238, .078), ("CTN 1 OF 2", .0098, -.238, .058)])
        p.ink(f"lower.hole.{s}", big @ at(s * .2756, 0, .235, turn(z=90 * s) @ turn(x=90)), [slot])
    f = at(.05, .05, .342, turn(z=-5.7))
    open_box(p, "upper", (.40, .34, .21), f)
    p.cloth("upper.rag", CLOTH, (.27, .20), f @ at(.035, .01, .081, turn(z=30)), 11, .05, 20)
    p.box("upper.packing", CARD, (0, 0, .05), (.38, .32, .06), .003, frame=f, seg=1)
    p.lathe("upper.can", GREY, [(0, 0), (.032, 0), (.033, .002), (.033, .150), (.026, .162), (.012, .166), (.012, .186), (0, .186)], f @ at(-.12, -.09, .07, turn(4, 9, 0)), 20)


def model_cleaning_shelf():
    p = Prop("CleaningShelf", keep=("CleanShelf",))
    for o in p.col.objects:      # the ends stand just inside the shelf's edges
        if o.name.startswith("CleanShelf.end"):
            for v in o.data.vertices:
                v.co.x = math.copysign(min(abs(v.co.x), .178), v.co.x)
    z = .3155
    spray_bottle(p, "bottle.0", BLUE, .200, at(0, -.350, z, turn(z=-12)))
    spray_bottle(p, "bottle.1", PINK, .180, at(0, -.220, z, turn(z=14)))
    spray_bottle(p, "bottle.2", BLUE, .215, at(0, -.080, z, turn(z=-4)))
    b = at(0, .200, z)
    p.lathe("shampoo", YELLOW, [(0, 0), (.036, 0), (.040, .005), (.040, .110), (.036, .130), (.020, .146), (.015, .150), (.015, .158), (0, .158)], b, 24)
    p.label("shampoo.label", "shampoo", .068, b @ at(0, 0, .064), .0403)
    p.lathe("shampoo.cap", BLACK, [(0, .150), (.018, .150), (.018, .172), (.015, .176), (.007, .177), (.004, .190), (0, .190)], b, 16)
    t = at(-.020, .350, z)
    p.lathe("wax", STEEL, [(0, 0), (.057, 0), (.059, .003), (.059, .026), (0, .026)], t, 32)
    p.label("wax.print", "wax", .078, t @ at(0, 0, .0467, turn(z=70)))
    p.lathe("wax.lid", ORANGE, [(0, .024), (.0605, .024), (.062, .026), (.062, .044), (.059, .048), (.050, .0485), (.047, .046), (0, .046)], t, 32)
    p.box("sponge", SPONGE, (.07, .345, z + .017), (.10, .065, .034), .008, turn(z=62))
    p.cloth("chamois", CLOTH, (.31, .26), at(0, 0, .010, turn(z=-11)), 6, .014, 20)


def model_pressure_washer():
    p = Prop("PressureWasher")
    p.box("base", BLACK, (.01, 0, .065), (.27, .29, .11), .020, seg=3)
    p.box("shell", YELLOW, (.005, 0, .220), (.25, .27, .235), .045, seg=4)
    p.box("top", BLACK, (-.005, 0, .345), (.20, .22, .040), .014, seg=3)
    for k in range(6):
        p.box(f"vent.{k}", BLACK, (.128, 0, .160 + .017 * k), (.010, .150, .008), .003, seg=1)
    p.label("badge", "washer", .150, at(.1312, 0, .280, turn(x=90, z=90)))
    p.label("warning", "plug", .060, at(-.045, -.050, .3655, turn(z=90)))
    p.lathe("knob", BLACK, [(0, 0), (.022, 0), (.022, .012), (.018, .016), (0, .016)], at(.120, .085, .325, turn(y=48)), 18)
    p.box("knob.mark", WHITE, (0, 0, .017), (.004, .030, .003), .001, frame=at(.120, .085, .325, turn(y=48)), seg=1)
    for s in (1, -1):
        w = at(-.095, s * .150, .078, turn(x=90))
        p.lathe(f"wheel.{s}", BLACK, [(0, -.017), (.050, -.017), (.056, -.021), (.072, -.021), (.078, -.015), (.078, .015), (.072, .021), (.056, .021), (.050, .017), (0, .017)], w, 28)
        p.lathe(f"wheel.{s}.hub", YELLOW, [(0, -.023), (.026, -.022), (.030, -.016), (.030, .016), (.026, .022), (0, .023)], w, 16)
        p.tube(f"handle.{s}", STEEL, [(-.120, s * .085, .20), (-.130, s * .085, .53)], .0085, 10)
        p.box(f"handle.clip.{s}", BLACK, (-.122, s * .085, .335), (.032, .032, .040), .006)
    p.tube("handle.bar", BLACK, [(-.130, -.085, .520), (-.131, -.083, .545), (-.132, -.065, .556), (-.132, .065, .556), (-.131, .083, .545), (-.130, .085, .520)], .013, 12)
    # Hose coiled on top, then away to the lance clipped to the side.
    loops = []
    for k in range(3 * 20 + 1):
        a = 2 * math.pi * k / 20
        loops.append((.010 + (.078 + .003 * math.sin(a * .7)) * math.cos(a), (.078 + .003 * math.cos(a * .9)) * math.sin(a), .374 + .0145 * k / 20))
    loops += [(.075, .050, .425), (.050, .100, .420), (.020, .145, .380), (.015, .165, .300), (.020, .166, .230)]
    p.tube("hose", BLACK, loops, .0072, 8)
    p.tube("lance", BLACK, [(.050, .168, .060), (.030, .168, .300)], .0085, 10)
    p.tube("lance.tip", STEEL, [(.050, .168, .062), (.054, .168, .018)], [.011, .009], 10)
    p.loft("gun", BLACK, [(-.05, 0, 0, .012, .013), (0, 0, 0, .015, .018), (.045, 0, .002, .013, .014)], 12, at(.026, .168, .345, turn(y=-85)))
    p.tube("gun.grip", BLACK, [(.026, .168, .385), (.050, .168, .420), (.085, .168, .435)], [.013, .015, .012], 10)
    p.tube("gun.trigger", YELLOW, [(.034, .168, .365), (.062, .168, .392), (.082, .168, .405)], .0045, 6)


def model_shortcut_tyre():
    """Only the tyre itself, not the ramp beside it."""
    big_tyre("ShortcutTyre", False)


def model_tyre_stack():
    big_tyre("TyreStack", True)


def big_tyre(prop, hollow):
    """Swap each plain tyre in the prop for one with tread, the same size and lying the same way."""
    from tyres import tyre_bmesh
    for obj in bpy.data.collections["Prop." + prop].objects:
        if obj.type != "MESH" or not obj.name.startswith(prop) or len(obj.data.vertices) < 500:
            continue
        points = [v.co for v in obj.data.vertices]
        thin = min(range(3), key=lambda i: max(p[i] for p in points) - min(p[i] for p in points))
        width = max(p[thin] for p in points) - min(p[thin] for p in points)
        middle = sum(points, Vector()) / len(points)
        reach = [((p - middle) - Vector([1 if i == thin else 0 for i in range(3)]) * (p - middle)[thin]).length for p in points]
        bm = tyre_bmesh(max(reach), min(reach), width, hollow)
        bm.transform(Matrix.Translation(middle) @ Matrix.Rotation(math.pi / 2 if thin < 2 else 0, 4, "Y" if thin == 0 else "X"))
        mesh = bpy.data.meshes.new(obj.name)
        bm.to_mesh(mesh)
        bm.free()
        mesh.set_sharp_from_angle(angle=math.radians(42))
        mesh.materials.append(material(TYRE))
        obj.modifiers.clear()
        obj.data = mesh
        obj["custom_uv"] = True


def model_bike():
    """Leans on nothing: it stands along the wall, chain side (-Y) to the room."""
    p = Prop("Bike")
    y = .010
    bb, seat, rear, front = (-.030, y, .320), (-.160, y, .850), (-.525, y, .340), (.525, y, .340)
    head_top, head_low, crown = (.355, y, .860), (.382, y, .755), (.389, y, .728)
    for name, c in (("back", rear), ("front", front)):
        wheel(p, "wheel." + name, .340, .035, at(*c, turn(x=90)), inner=.310)
    tubes = (("seat", bb, seat, .0155), ("down", bb, (.380, y, .768), .0185), ("top", (-.152, y, .820), (.361, y, .835), .0150), ("head", head_top, head_low, .0195))
    for name, a, b, r in tubes:
        p.tube("frame." + name, BIKE, [a, b], r, 14)
    p.tube("frame.shell", BIKE, [(bb[0], y - .036, bb[2]), (bb[0], y + .036, bb[2])], .021, 14)
    # The fork's crown: a lug across the top of its two legs, under the head tube.
    p.loft("fork.crown", BIKE, [(-.052, 0, 0, .0090, .0070), (-.047, 0, 0, .0125, .0105), (-.030, 0, .001, .0140, .0125), (0, 0, .003, .0190, .0140), (.030, 0, .001, .0140, .0125), (.047, 0, 0, .0125, .0105), (.052, 0, 0, .0090, .0070)],
           20, at(.3890, y, .7240, turn(y=14) @ turn(z=90)))
    for s in (1, -1):
        p.tube(f"frame.chainstay.{s}", BIKE, [(-.045, y + s * .022, .320), (-.180, y + s * .036, .326), (-.525, y + s * .056, .340)], [.011, .010, .0075], 10)
        p.tube(f"frame.seatstay.{s}", BIKE, [(-.153, y + s * .012, .818), (-.200, y + s * .030, .755), (-.525, y + s * .056, .345)], [.009, .0085, .0070], 10)
        p.tube(f"fork.{s}", BIKE, curve([(.3885, y + s * .0400, .7285), (.4060, y + s * .0425, .660), (.4300, y + s * .0465, .565), (.4560, y + s * .0505, .470), (.4850, y + s * .0540, .395), (.5250, y + s * .0560, .340)], 6),
               [.0125 - .0055 * (k / 30) ** 1.2 for k in range(31)], 16)
        p.lathe(f"fork.cap.{s}", CHROME, [(0, -.002), (.0128, -.002), (.0134, 0), (.0128, .0025), (.0085, .0050), (0, .0062)], along((.3885, y + s * .0400, .7285), (.3760, y + s * .0390, .7785)), 20)
        p.lathe(f"nut.back.{s}", STEEL, [(0, 0), (.010, 0), (.010, .008), (.005, .010), (.005, .016), (0, .016)], at(rear[0], y + s * .060, rear[2], turn(x=-90 * s)), 6)
        p.lathe(f"nut.front.{s}", STEEL, [(0, 0), (.010, 0), (.010, .008), (.005, .010), (.005, .016), (0, .016)], at(front[0], y + s * .060, front[2], turn(x=-90 * s)), 6)
        p.lathe(f"headset.{s}", CHROME, [(0, -.006), (.022, -.006), (.024, 0), (.022, .006), (0, .006)], along(head_low, head_top) @ at(0, 0, .1084 if s > 0 else 0), 16)
    # Saddle on its post.
    p.tube("post", CHROME, [(-.158, y, .840), (-.172, y, .900)], .0125, 12)
    p.lathe("post.clamp", CHROME, [(0, -.008), (.0195, -.008), (.0195, .008), (0, .008)], along(seat, (-.172, y, .900)) @ at(0, 0, -.004), 14)
    p.loft("saddle", BLACK, [(-.292, y, .921, .030, .010), (-.282, y, .924, .062, .016), (-.250, y, .922, .076, .020), (-.205, y, .917, .058, .019), (-.150, y, .915, .031, .017),
                             (-.085, y, .917, .021, .015), (-.045, y, .915, .017, .013), (-.034, y, .911, .008, .007)], 18)
    for s in (1, -1):
        p.tube(f"saddle.rail.{s}", CHROME, [(-.250, y + s * .022, .908), (-.215, y + s * .022, .896), (-.135, y + s * .018, .896), (-.070, y + s * .010, .908)], .0035, 6)
    # Bars, grips, levers, cables.
    p.tube("stem", CHROME, [(.355, y, .855), (.342, y, .915), (.352, y, .934), (.392, y, .944)], [.0125, .0125, .0135, .0145], 12)
    p.tube("bars", CHROME, smooth_line([(.352, y - .195, .965), (.372, y - .110, .962), (.390, y - .055, .945), (.394, y, .944), (.390, y + .055, .945), (.372, y + .110, .962), (.352, y + .175, .965)], 3), .011, 16)
    for s in (1, -1):
        end = -.200 if s < 0 else .180
        p.tube(f"grip.{s}", BLACK, [(.351, y + end, .965), (.355, y + end - s * .012, .965), (.371, y + s * .110, .962)], [.0145, .0158, .0148], 12)
        p.box(f"lever.{s}.mount", BLACK, (.378, y + s * .092, .956), (.026, .022, .024), .006)
        p.tube(f"lever.{s}", CHROME, [(.390, y + s * .090, .950), (.408, y + s * .105, .943), (.402, y + s * .165, .944)], [.0055, .0050, .0040], 8)
    p.tube("cable.front", BLACK, curve([(.392, y - .090, .952), (.440, y - .060, .940), (.462, y - .015, .890), (.440, y, .800), (.408, y, .735)]), .0025, 6)
    p.tube("cable.back", BLACK, curve([(.392, y + .090, .952), (.440, y + .070, .950), (.450, y + .030, .905), (.390, y + .022, .862), (.200, y + .016, .846), (-.100, y + .014, .838), (-.190, y + .010, .800), (-.215, y, .735)]), .0025, 6)
    for name, x, z, tilt in (("front", .412, .692, 14), ("back", -.222, .690, -30)):
        for s in (1, -1):
            p.box(f"brake.{name}.{s}", CHROME, (0, s * .024, 0), (.012, .010, .070), .004, turn(x=s * 10), at(x, y, z, turn(y=tilt)))
            p.box(f"brake.{name}.{s}.pad", BLACK, (0, s * .0155, -.030), (.040, .009, .011), .003, None, at(x, y, z, turn(y=tilt)))
    # Chainset, on the room side.
    side = y - .048
    ring = at(bb[0], side, bb[2], turn(x=90))
    bm, teeth = bmesh.new(), 42
    outer = [((.0868 if k % 4 in (1, 2) else .0822) * math.cos(2 * math.pi * (k + (.28 if k % 4 == 1 else -.28 if k % 4 == 2 else 0)) / (4 * teeth)),
              (.0868 if k % 4 in (1, 2) else .0822) * math.sin(2 * math.pi * (k + (.28 if k % 4 == 1 else -.28 if k % 4 == 2 else 0)) / (4 * teeth))) for k in range(4 * teeth)]
    inner = [(.0705 * math.cos(2 * math.pi * k / (4 * teeth)), .0705 * math.sin(2 * math.pi * k / (4 * teeth))) for k in range(4 * teeth)]
    loops = [[bm.verts.new((x, y, z)) for x, y in line] for line, z in ((outer, .0016), (inner, .0016), (inner, -.0016), (outer, -.0016))]
    for a, b in zip(loops, loops[1:] + loops[:1]):
        for k in range(4 * teeth):
            j = (k + 1) % (4 * teeth)
            bm.faces.new((a[k], a[j], b[j], b[k]))
    p.add("chainring", bm, STEEL, ring)
    for k in range(5):
        a = math.radians(72 * k + 20)
        p.box(f"spider.{k}", STEEL, (.040 * math.cos(a), .040 * math.sin(a), 0), (.066, .012, .004), .0015, turn(z=72 * k + 20), ring, 1)
    p.lathe("axle", STEEL, [(0, -.110), (.013, -.110), (.013, .016), (0, .016)], ring, 12)
    lean = math.radians(-28)
    for s in (1, -1):       # s = 1 is the crank on the chain side
        reach = Vector((math.cos(lean), 0, math.sin(lean))) * .165 * s
        c = Vector((bb[0], y - s * .060, bb[2]))
        p.tube(f"crank.{s}", STEEL, [c, c + reach * .5, c + reach], [.013, .0095, .0105], 10)
        pedal = c + reach + Vector((0, -s * .050, 0))
        g = at(*pedal, turn(y=8 * s))
        for e in (1, -1):           # a cage round the axle, open between, with a reflector on each long side
            p.box(f"pedal.{s}.side.{e}", BLACK, (e * .038, 0, 0), (.008, .078, .019), .003, frame=g)
            p.box(f"pedal.{s}.end.{e}", BLACK, (0, e * .0355, 0), (.076, .007, .017), .003, frame=g)
            p.box(f"pedal.{s}.reflector.{e}", ORANGE, (e * .0424, 0, 0), (.0016, .046, .010), .0004, frame=g, seg=1)
        p.tube(f"pedal.{s}.barrel", BLACK, [(0, -.034, 0), (0, .034, 0)], .0095, 14, frame=g)
        p.tube(f"pedal.{s}.axle", STEEL, [c + reach, pedal], .005, 8)
    p.lathe("cog", STEEL, [(0, .006), (.024, .006), (.026, .003), (.037, .002), (.037, -.002), (.030, -.004), (0, -.004)], at(rear[0], side, rear[2], turn(x=90)), 24)
    chain = []
    for k in range(13):
        a = math.radians(-92 + 184 * k / 12)
        chain.append((bb[0] + .0845 * math.cos(a), side, bb[2] + .0845 * math.sin(a)))
    for k in range(9):
        a = math.radians(92 + 176 * k / 8)
        chain.append((rear[0] + .0385 * math.cos(a), side, rear[2] + .0385 * math.sin(a)))
    # Its links: a pair of side plates and a roller, over and over, twelve millimetres apart.
    path = [Vector(q) for q in chain] + [Vector(chain[0])]
    reach = [0.0]
    for a, b in zip(path, path[1:]):
        reach.append(reach[-1] + (b - a).length)
    count = round(reach[-1] / .0127)
    pins, i = [], 0
    for k in range(count):
        want = reach[-1] * k / count
        while reach[i + 1] < want:
            i += 1
        pins.append(path[i].lerp(path[i + 1], (want - reach[i]) / (reach[i + 1] - reach[i])))
    bm = bmesh.new()
    for k, (a, b) in enumerate(zip(pins, pins[1:] + pins[:1])):
        d = (b - a).normalized()
        up = Vector((-d.z, 0, d.x))
        off = .0030 if k % 2 else .0021
        for e in (1, -1):
            shape = [(a - d * .0034, .0022), (a + d * .0008, .0044), (a.lerp(b, .5), .0031), (b - d * .0008, .0044), (b + d * .0034, .0022)]
            upper = [q + up * w + Vector((0, e * off, 0)) for q, w in shape]
            lower = [q - up * w + Vector((0, e * off, 0)) for q, w in shape]
            near = [bm.verts.new(q) for q in upper + lower[::-1]]
            far = [bm.verts.new(q + Vector((0, e * .0009, 0))) for q in upper + lower[::-1]]
            bm.faces.new(far)
            for j in range(10):
                bm.faces.new((near[j], near[(j + 1) % 10], far[(j + 1) % 10], far[j]))
        rows = [[bm.verts.new(a + up * .0036 * math.cos(q) + d * .0036 * math.sin(q) + Vector((0, y, 0))) for q in (math.pi / 2.5 * j for j in range(5))] for y in (-.0021, .0021)]
        for j in range(5):
            bm.faces.new((rows[0][j], rows[0][(j + 1) % 5], rows[1][(j + 1) % 5], rows[1][j]))
    p.add("chain", bm, "Bike chain", crease=30)


def model_broom():
    p = Prop("Broom")
    lean = math.radians(6.9)
    foot = Vector((-.008, .024, .062))
    top = foot + Vector((math.sin(lean), .006, math.cos(lean))) * 1.33
    p.tube("handle", PINE, [foot, foot.lerp(top, .5), top - (top - foot).normalized() * .012, top], [.0125, .0125, .0120, .006], 14)
    p.lathe("socket", STEEL, [(0, 0), (.019, 0), (.019, .003), (.0155, .006), (.0145, .050), (0, .050)], along(foot, top) @ at(0, 0, -.004), 16)
    p.box("head", PINE, (-.013, .020, .054), (.300, .058, .028), .007, seg=3)
    rng = random.Random(8)
    for i in range(20):
        for j in range(4):
            x, y = -.013 - .137 + .0144 * i, .020 - .020 + .0135 * j
            splay = Vector(((x + .013) * .10 + rng.uniform(-.004, .004), (y - .020) * .55 + rng.uniform(-.004, .004), 0))
            p.tube(f"tuft.{i:02d}.{j}", BLACK, [(x, y, .044), Vector((x, y, .001)) + splay], [.0045, .0068], 5)


def model_pegboard():
    p = Prop("Pegboard", keep=("Pegboard",))
    y = -.010

    def hook(name, x, z):
        p.tube(name, STEEL, [(x, .006, z), (x, y - .010, z), (x, y - .016, z + .003), (x, y - .017, z + .012)], .0022, 6)

    screwdriver(p, "driver.a", .25, at(-.90, y - .006, .495))
    screwdriver(p, "driver.b", .21, at(-.845, y - .006, .530), RED)
    screwdriver(p, "driver.c", .17, at(-.795, y - .006, .565), BLUE)
    p.box("driver.rack", STEEL, (-.848, y + .004, .652), (.160, .026, .004), .0015, seg=1)
    for k, length in enumerate((.28, .25, .22, .19)):
        x = -.68 + .052 * k
        spanner(p, f"spanner.{k}", length, at(x, y, .745 - length / 2, turn(x=90)))
        hook(f"spanner.{k}.hook", x, .745 - length * .92 + length * .03)
    pliers(p, "pliers.a", .22, at(-.40, y, .655))
    hook("pliers.a.hook", -.40, .640)
    # A hand saw, blade down.
    saw = at(-.10, y, .60, turn(x=90))
    # Its teeth along the straight edge, 5 mm apart; the back tapers to the toe.
    heel, toe, teeth = (-.052, .090), (-.040, -.190), 54
    edge = []
    for k in range(teeth):
        for t, out in ((k, 0), (k + .22, .0030)):
            edge.append((heel[0] + (toe[0] - heel[0]) * t / teeth - out, heel[1] + (toe[1] - heel[1]) * t / teeth))
    p.plate("saw", "Aluminium", [*edge, toe, (.006, -.190), (.014, -.182), (.056, .090)], .0016, saw, bevel=0)
    p.cut("saw.handle", "Varnished beech",
          [(-.050, .076), (-.014, .069), (.030, .072), (.060, .084), (.068, .104), (.057, .126), (.060, .150), (.073, .174), (.060, .192), (.032, .185), (0, .180), (-.032, .186), (-.060, .194), (-.071, .175), (-.057, .150), (-.054, .126), (-.064, .100)],
          [[(-.036, .122), (0, .114), (.038, .122), (.043, .141), (.030, .156), (0, .152), (-.031, .157), (-.042, .142)]], .021, saw, .0030, crease=70)
    for k, (x_, y_) in enumerate(((-.034, .094), (.004, .092), (.042, .100))):
        p.lathe(f"saw.screw.{k}", "Brass", [(0, .0116), (.0052, .0116), (.0060, .0100), (0, .0100)], saw @ at(x_, y_, 0), 14)
    hook("saw.hook", -.10, .7495)
    p.box("level", YELLOW, (.27, y, .705), (.30, .018, .045), .004)
    p.box("level.vial", GREEN, (.27, y - .008, .712), (.045, .006, .018), .003)
    for s in (1, -1):
        hook(f"level.hook.{s}", .27 + s * .11, .680)
    pliers(p, "pliers.b", .25, at(.52, y, .660), RED)
    hook("pliers.b.hook", .52, .643)
    adjustable(p, "wrench", .30, at(.66, y, .600, turn(x=90)))
    hook("wrench.hook", .66, .474)
    # A roll of tape on a hook.
    tape_roll(p, "tape", BLACK, .048, .028, .024, at(.82, y - .008 + .012, .690, turn(x=90)))
    hook("tape.hook", .82, .722)
    # Claw hammer.
    p.loft("hammer.handle", BEECH, [(0, 0, 0, .0085, .0110), (.004, 0, 0, .0105, .0135), (.030, 0, 0, .0115, .0155), (.075, 0, 0, .0115, .0150), (.120, 0, 0, .0095, .0120), (.170, 0, 0, .0085, .0105), (.225, 0, 0, .0085, .0112), (.275, 0, 0, .0085, .0125)], 20, at(1.05, y - .004, .545, turn(y=-90)))
    head = at(1.05, y - .004, .800)
    p.box("hammer.eye", STEEL, (0, 0, 0), (.032, .026, .032), .004, frame=head)
    p.lathe("hammer.face", STEEL, [(0, 0), (.010, 0), (.010, .022), (.0145, .028), (.0145, .044), (.0125, .046), (0, .046)], head @ at(-.012, 0, 0, turn(y=-90)), 18)
    for s in (1, -1):
        p.tube(f"hammer.claw.{s}", STEEL, [(.010, s * .006, .002), (.035, s * .007, .004), (.056, s * .009, -.004), (.072, s * .011, -.020)], [.0095, .0080, .0055, .0025], 8, frame=head)
    for s in (1, -1):
        p.tube(f"hammer.peg.{s}", STEEL, [(1.05 + s * .022, .006, .778), (1.05 + s * .022, y - .022, .778)], .0025, 6)


def model_vice():
    p = Prop("Vice")
    p.lathe("base", TEAL, [(0, 0), (.074, 0), (.076, .003), (.076, .014), (.072, .018), (.052, .022), (.048, .036), (0, .036)], at(0, .045, 0), 32)
    for k in range(4):
        a = math.radians(45 + 90 * k)
        p.lathe(f"bolt.{k}", STEEL, [(0, 0), (.009, 0), (.009, .007), (0, .008)], at(.063 * math.cos(a), .045 + .063 * math.sin(a), .017), 6)
    p.box("body", TEAL, (0, .055, .066), (.086, .130, .064), .014, seg=3)
    p.box("back jaw", TEAL, (0, .006, .100), (.140, .042, .052), .008)
    p.box("anvil", STEEL, (0, .098, .099), (.062, .052, .012), .003)
    p.box("slide", STEEL, (0, -.045, .064), (.046, .130, .036), .003)
    p.box("front jaw", TEAL, (0, -.088, .090), (.140, .040, .072), .010, seg=3)
    p.box("front jaw.neck", TEAL, (0, -.0855, .058), (.082, .041, .052), .010, seg=3)
    for name, y, s in (("back", -.0165, 1), ("front", -.0665, 1)):
        p.box(name + " plate", STEEL, (0, y, .113), (.132, .007, .026), .0012, seg=1)
    p.lathe("screw", STEEL, [(0, 0), (.014, 0), (.014, .012), (.018, .015), (.018, .030), (.014, .034), (0, .034)], at(0, -.106, .064, turn(x=90)), 18)
    bar = at(0, -.127, .064, turn(y=28))
    p.tube("bar", CHROME, [(-.075, 0, 0), (.055, 0, 0)], .0052, 10, frame=bar)
    for x in (-.075, .055):
        p.lathe(f"bar.end.{x}", CHROME, [(0, -.009), (.007, -.007), (.0095, 0), (.007, .007), (0, .009)], bar @ at(x, 0, 0, turn(y=90)), 12)


def model_hose():
    """The length across the road keeps its size and place: cars bump over it."""
    p = Prop("Hose")
    x, r = .1985, .013
    p.tube("across", HOSE, [(x, -.470, r), (x, -.200, r), (x, .050, r)], r, 16)
    for s, end in ((-1, -.470), (1, .050)):
        c = along((x, end, r), (x, end + s, r)) @ Matrix.Scale(.65, 4)
        p.lathe(f"across.fitting.{s}", YELLOW, [(0, -.030), (.0215, -.030), (.024, -.026), (.024, .004), (.021, .008), (.018, .010), (.018, .024), (.014, .027), (0, .027)], c, 14)
        p.lathe(f"across.collar.{s}", BLACK, [(0, -.016), (.0252, -.015), (.0252, -.004), (0, -.003)], c, 14)
    # Six turns of the same hose, laid down by hand: three side by side on the floor, three more settled on top of them.
    coil, n = [], 60
    lies = [(.187, .013), (.160, .013), (.133, .013), (.150, .034), (.176, .035), (.158, .054), (.150, .056)]
    for k in range(int(5.75 * n) + 1):
        t = k / n
        a = 2 * math.pi * t + .6
        i = min(int(t), len(lies) - 2)
        u = t - i
        u = u * u * (3 - 2 * u)
        (r0, z0), (r1, z1) = lies[i], lies[i + 1]
        r = r0 + (r1 - r0) * u + .0045 * math.sin(2 * a + i) + .003 * math.sin(3 * a + 2 * i)
        z = z0 + (z1 - z0) * u + (.0035 * math.sin(2 * a + 1.7 * i) if z0 > .02 else 0)
        coil.append((r * math.cos(a), r * math.sin(a), max(.013, z)))
    c = at(.1785, .405, 0)            # clear of the ladder that lies beside the ramp
    p.tube("coil", HOSE, coil, .013, 14, frame=c)
    a, b = Vector(coil[1]), Vector(coil[0])
    p.lathe("coil.tail", BRASS, [(0, -.020), (.0150, -.020), (.0150, -.004), (.0125, -.002), (.0125, .004), (.0165, .006), (.0165, .018), (.0140, .020), (.0100, .020), (.0100, .008), (0, .008)], c @ along(b, b + (b - a)), 20)
    a, b = Vector(coil[-2]), Vector(coil[-1])
    tip = b + (b - a).normalized() * .1
    f = c @ along(b, tip) @ Matrix.Scale(.8, 4)
    p.lathe("nozzle", YELLOW, [(0, -.012), (.022, -.012), (.024, -.006), (.024, .022), (.017, .030), (.014, .060), (.019, .070), (.019, .082), (.010, .084), (0, .078)], f, 16)
    p.lathe("nozzle.ring", BLACK, [(0, .002), (.0255, .003), (.0255, .014), (0, .015)], f, 16)


def model_under_bench():
    p = Prop("UnderBenchJunk")
    closed_box(p, "box", (.50, .15, .24), at(-.600, .251, 0), 7)
    closed_box(p, "box.b", (.34, .13, .18), at(.250, .261, 0, turn(z=3)), 8)
    c = at(.650, .251, 0)
    p.box("case", RED, (0, 0, .036), (.40, .14, .072), .010, frame=c, seg=3)
    p.box("case.lid", RED, (0, 0, .094), (.40, .14, .042), .012, frame=c, seg=3)
    for s in (1, -1):
        p.box(f"case.latch.{s}", STEEL, (s * .12, -.0725, .076), (.030, .008, .036), .002, frame=c)
        p.box(f"case.lug.{s}", BLACK, (s * .055, 0, .118), (.016, .022, .016), .004, frame=c)
    p.tube("case.handle", BLACK, [(-.055, 0, .120), (-.050, 0, .140), (-.036, 0, .147), (.036, 0, .147), (.050, 0, .140), (.055, 0, .120)], .007, 10, frame=c)
    paint_tin(p, "tin", WHITE, .070, .16, at(.400, .281, 0), 200)
    spanner(p, "spanner", .165, at(-.250, -.299, .0042, turn(z=-56)))


def model_scooter():
    """The ramp, deck and hole are part of the course: the driving faces are the invisible ones in
    build_garage_blend.py (ScooterFender, ScooterDeck, POTHOLE), so change both together."""
    p = Prop("Scooter")
    # Shed coordinates, less the anchor (the middle of the blockout's outline).
    ax, ay, az = 1.65, -.2105, -.0041
    left, right = 1.32 - ax, 1.48 - ax
    xm = (left + right) / 2

    def deck(y):
        return .09 - az + (y + .52) * .13 / .54

    def sheet(name, mat, y0, y1, lift, thick, inset=0.0, hole=None, bevel=.003):
        """A sloping plate following the deck, with a round hole if asked."""
        bm = bmesh.new()
        a, b = left + inset, right - inset
        if hole:
            hy, r = hole
            seg = 28
            corner = [math.atan2(y - hy, x - xm) % (2 * math.pi) for x in (a, b) for y in (y0, y1)]
            angles = sorted({round(t, 6) for t in corner + [2 * math.pi * k / seg for k in range(seg)]})
            rim, edge = [], []
            for t in angles:
                c, s = math.cos(t), math.sin(t)
                d = min((b - xm) / abs(c) if abs(c) > 1e-6 else 9, (y1 - hy) / s if s > 1e-6 else (y0 - hy) / s if s < -1e-6 else 9)
                edge.append((xm + c * d, hy + s * d))
                rim.append((xm + c * r, hy + s * r))
            loops = [[[bm.verts.new((x, y - ay, deck(y) + lift - down)) for x, y in ring] for ring in (edge, rim)] for down in (0, thick)]
            n = len(angles)
            for k in range(n):
                j = (k + 1) % n
                (te, tr), (be, br) = loops
                for f in ((te[k], te[j], tr[j], tr[k]), (be[j], be[k], br[k], br[j]), (te[j], te[k], be[k], be[j]), (tr[k], tr[j], br[j], br[k])):
                    bm.faces.new(f)
        else:
            top = [bm.verts.new((x, y - ay, deck(y) + lift)) for x, y in ((a, y0), (b, y0), (b, y1), (a, y1))]
            low = [bm.verts.new(v.co - Vector((0, 0, thick))) for v in top]
            bm.faces.new(top)
            bm.faces.new(low[::-1])
            for k in range(4):
                bm.faces.new((top[k], low[k], low[(k + 1) % 4], top[(k + 1) % 4]))
        return p.add(name, bm, mat)

    hole_y, hole_r = -.04, .030
    # The deck is one welded piece; the joint ahead of the grip tape hides where the plate with the hole starts.
    sheet("deck", TEAL, -.52, -.09, 0, .025)
    sheet("head", TEAL, -.09, .02, 0, .025, hole=(hole_y, hole_r))
    sheet("tape", "Scooter grip tape", -.49, -.10, .0012, .003, inset=.012)
    slope = math.degrees(math.atan(.13 / .54))
    f = at(xm, hole_y - ay, deck(hole_y), turn(x=slope))
    # The empty head tube: a steel collar round a dark socket.
    p.lathe("collar", STEEL, [(hole_r - .0005, .0002), (hole_r + .0005, .0012), (hole_r + .006, .0012), (hole_r + .008, -.001), (hole_r + .008, -.004), (hole_r - .0005, -.004)], f, 32, loop=True)
    p.lathe("socket", BLACK, [(hole_r + .001, -.001), (hole_r - .002, -.006), (hole_r - .003, -.030), (.012, -.034), (0, -.034)], f, 32).data.flip_normals()

    def small_wheel(name, c):
        f = at(*c, turn(y=90))
        p.lathe(name + ".tyre", BLACK, [(.030, .012), (.040, .013), (.045, .008), (.045, -.008), (.040, -.013), (.030, -.012)], f, 28, loop=True)
        p.lathe(name + ".core", ORANGE, [(0, .009), (.010, .012), (.012, .007), (.030, .007), (.031, 0), (.030, -.007), (.012, -.007), (.010, -.012), (0, -.009)], f, 24)
        p.tube(name + ".axle", STEEL, [(-.022, 0, 0), (.022, 0, 0)], .005, 8, frame=at(*c))

    small_wheel("wheel.rear", (xm, -.47 - ay, .046 - az))
    # The foot of the deck: a rubber ramp, tapering to nothing at the floor.
    lip = -.74
    p.plate("lip", BLACK, [(lip - ay, 0), (-.52 - ay, 0), (-.52 - ay, .090)], right - left, at(xm, 0, -az) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), .0008)
    # The steering column stands beside the deck.
    foot, top = Vector((1.75 - ax, .0995 - ay, .045)), Vector((1.75 - ax, .3005 - ay, .754))
    d = (top - foot).normalized()
    small_wheel("wheel.steer", tuple(foot))
    for s in (1, -1):
        p.tube(f"fork.{s}", STEEL, [foot + Vector((s * .020, 0, 0)), foot + d * .055 + Vector((s * .020, 0, 0)), foot + d * .072 + Vector((s * .008, 0, 0))], [.006, .0065, .008], 8)
    p.tube("column", TEAL, [foot + d * .066, foot + d * .460], .0180, 14)
    p.tube("column.inner", CHROME, [foot + d * .455, top - d * .004], .0135, 12)
    p.lathe("headset", BLACK, [(0, 0), (.024, 0), (.025, .004), (.025, .030), (.022, .034), (0, .034)], along(foot + d * .110, top), 16)
    p.lathe("clamp", BLACK, [(0, 0), (.022, 0), (.022, .034), (0, .034)], along(foot + d * .436, top), 14)
    p.tube("clamp.lever", CHROME, [foot + d * .453 + Vector((.020, 0, 0)), foot + d * .453 + Vector((.034, -.006, 0)), foot + d * .430 + Vector((.038, -.012, 0))], [.006, .005, .004], 8)
    x, y, z = top
    p.tube("bar", CHROME, smooth_line([(x - .195, y - .012, z + .004), (x - .120, y - .007, z + .002), (x - .060, y, z), (x + .060, y, z), (x + .120, y - .007, z + .002), (x + .195, y - .012, z + .004)]), .0125, 20)
    stem = along(top - d * .030, top)
    p.lathe("bar.collar", BLACK, [(0, -.018), (.0190, -.018), (.0200, -.016), (.0200, .010), (.0180, .014), (0, .014)], stem, 24)
    p.box("bar.block", BLACK, (0, 0, .030), (.050, .036, .038), .006, frame=stem, seg=3)
    for s in (1, -1):
        for t in (1, -1):
            p.lathe(f"bar.bolt.{s}.{t}", STEEL, [(0, 0), (.0042, 0), (.0042, .0022), (.0024, .0030), (0, .0024)], stem @ at(s * .016, -.0178, .030 + t * .0115, turn(x=90)), 10)
    for s in (1, -1):
        end = Vector((x + s * .205, y - .013, z + .004))
        inner = Vector((x + s * .105, y - .003, z + .001))
        p.tube(f"handle.{s}", BLACK, [end, end.lerp(inner, .06), end.lerp(inner, .12), end.lerp(inner, .94), inner], [.0205, .0215, .0172, .0168, .0205], 12)


MODELS = {"OilDrum": model_oil_drum, 
    "Bucket": model_bucket, "WashBucket": model_wash_bucket, "MopBucket": model_mop_bucket, "PaintTins": model_paint_tins,
    "BenchClutter": model_bench_clutter, "BenchDivider": model_bench_divider, "BenchToolChest": model_bench_chest, "Drawer": model_drawer, "ScooterCrate": model_scooter_crate, "ToolChest": model_tool_chest, "JerryCan": model_jerry_can,
    "CableReel": model_cable_reel, "CardboardBoxes": model_cardboard_boxes, "CleaningShelf": model_cleaning_shelf,
    "PressureWasher": model_pressure_washer, "Bike": model_bike, "ShortcutTyre": model_shortcut_tyre, "TyreStack": model_tyre_stack, "Broom": model_broom, "Pegboard": model_pegboard, "Vice": model_vice,
    "Hose": model_hose, "UnderBenchJunk": model_under_bench, "Scooter": model_scooter,
    "RampBags": model_ramp_bags, "RampCrate": model_ramp_crate,
}


def model(names=()):
    unknown = [n for n in names if n not in MODELS]
    if unknown:
        raise SystemExit(f"No such prop: {unknown}. Choose from {sorted(MODELS)}")
    for name in names or MODELS:
        MODELS[name]()
        parts = [o for o in bpy.data.collections["Prop." + name].objects if o.type == "MESH"]
        print(f"Modelled {name}: {len(parts)} parts, {sum(len(o.data.vertices) for o in parts)} vertices")
    surfaces.dress_props()


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    model([a for a in args if not a.startswith("--")])
    if "--save" in args:
        bpy.ops.wm.save_mainfile(compress=True)
