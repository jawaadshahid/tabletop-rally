"""Build the Garage Shed's car, a white winged coupe, as art/garage/car/coupe.blend and export it for the game.

Build (makes coupe.blend only if it is missing, so hand edits are safe; --force rebuilds):
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/car/build_coupe.py
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/car/build_coupe.py -- --force

Export after editing coupe.blend by hand (writes src/assets/garage/garage-car.glb):
    /Applications/Blender.app/Contents/MacOS/Blender -b art/garage/car/coupe.blend -P art/garage/car/build_coupe.py -- --export

Then bake its ground shadow with make_shadow.py. An original design with no maker's badges.

Scale and axes are build_racer.py's: 1 Blender metre = 10 game units, +X is the nose, tyres touch Z = 0, and the
car stays inside 38 x 20 units (src/car-bounds.ts). Sizes below are in game units.

How the shape works: Coupe.z(x, y) is the height of the body at any point seen from above. The body is a grid
dropped onto that surface; windows, vents, lamps and panel lines are flat outlines laid on top of it. Change the
tables in Coupe (outline, deck, cabin) and everything on the car follows.

Materials the game relies on, by name:
  Paint   the player's colour: the game repaints it per car, so its colour here is a preview
  others  keep their look in game
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_racer as kit  # noqa: E402  (material, box, cylinder and mesh helpers)

BLEND = os.path.join(HERE, "coupe.blend")
GLB = kit.GLB
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
COLLECTION = "Coupe"
TYRE_R, TYRE_HW = 3.55, 1.25
COLUMNS = 60                # points across the body


# ---------------------------------------------------------------- shape
def smooth(table, x):
    """A smooth curve through [(x, value), ...] that never overshoots its points."""
    if x <= table[0][0]:
        return table[0][1]
    if x >= table[-1][0]:
        return table[-1][1]
    i = next(k for k in range(len(table) - 1) if x <= table[k + 1][0])
    (x0, v0), (x1, v1) = table[i], table[i + 1]
    span = x1 - x0
    t = (x - x0) / span

    def slope(j):
        if j == 0 or j == len(table) - 1:
            return (v1 - v0) / span
        left = (table[j][1] - table[j - 1][1]) / (table[j][0] - table[j - 1][0])
        right = (table[j + 1][1] - table[j][1]) / (table[j + 1][0] - table[j][0])
        return 0 if left * right <= 0 else 2 * left * right / (left + right)
    m0, m1 = slope(i) * span, slope(i + 1) * span
    return ((2 * t ** 3 - 3 * t * t + 1) * v0 + (t ** 3 - 2 * t * t + t) * m0
            + (-2 * t ** 3 + 3 * t * t) * v1 + (t ** 3 - t * t) * m1)


def bell(d, width):
    return math.exp(-(d / width) ** 2)


class Coupe:
    # Half width of the body, height of its spine, height where the sides begin.
    outline = [(-18.6, 5.6), (-18.0, 7.2), (-16.6, 8.5), (-14, 9.4), (-11.6, 9.75), (-8.6, 9.55), (-6.6, 8.9),
               (-2, 8.75), (3.3, 8.9), (6.2, 9.35), (10.7, 9.75), (13.5, 9.45), (15.6, 8.6), (17.3, 7.1),
               (18.5, 5.0), (19, 3.0)]
    deck = [(-19, 7.0), (-16, 8.3), (-11, 8.3), (-5, 7.3), (3, 7.2), (8, 7.1), (13, 6.3), (17, 5.0), (19, 3.9)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 6.7), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    # Swellings: x, y (both sides), height, length, width. Front wheel arches, rear haunches, a dip in the bonnet.
    bumps = [(12.2, 7.4, 1.5, 4.6, 2.1), (-11.4, 8.0, 1.2, 5.2, 2.1), (12, 0, -.25, 5, 3)]
    # The cabin: half width at its foot, height of the roof line.
    cabin_width = [(-17.5, 4.6), (-14, 5.6), (-9, 6.6), (-3, 7.1), (2, 7.2), (5, 6.9), (7.4, 5.2)]
    cabin_top = [(-17.5, 7.9), (-14.5, 9.3), (-10.5, 11.0), (-6, 11.9), (-2, 11.9), (1.5, 10.7), (4.5, 8.8), (7.4, 7.0)]

    def z(self, x, y):
        width = smooth(self.outline, x)
        deck = spine = smooth(self.deck, x)
        for cx, cy, height, length, across in self.bumps:
            deck += height * bell(x - cx, length) * bell(abs(y) - cy, across)
        low = smooth(self.waist, x)
        square = 3.4 + 4.5 * max(bell(x - axle, 3.6) for axle in kit.AXLES)
        body = low + (deck - low) * (1 - min(1, abs(y) / width) ** square) ** (1 / square)
        foot, top = smooth(self.cabin_width, x), smooth(self.cabin_top, x)
        if self.cabin_width[0][0] < x < self.cabin_width[-1][0] and abs(y) < foot and top > deck:
            body += (top - deck) * (1 - (abs(y) / foot) ** 3.4) ** .92
        return body

    def slope(self, x, y, reach):
        """Which way the surface faces at a point, averaged over `reach` units, so reflections run in clean lines."""
        gx = gy = total = 0
        for i in range(-2, 3):
            for j in range(-2, 3):
                dx, dy = i * reach / 2, j * reach / 2
                weight = math.exp(-(i * i + j * j) / 2)
                h = max(.08, reach / 4)
                gx += weight * (self.z(x + dx + h, y + dy) - self.z(x + dx - h, y + dy)) / (2 * h)
                gy += weight * (self.z(x + dx, y + dy + h) - self.z(x + dx, y + dy - h)) / (2 * h)
                total += weight
        return Vector((-gx / total, -gy / total, 1)).normalized()


# ---------------------------------------------------------------- materials
def weave():
    """A tileable carbon twill."""
    n = 64
    image = bpy.data.images.new("Carbon weave", n, n)
    pixels = []
    for v in range(n):
        for u in range(n):
            warp = (u // 8 + v // 8) % 4 < 2
            thread = .55 + .45 * math.sin(math.pi * ((v if warp else u) % 8 + .5) / 8)
            c = (.030 if warp else .009) * thread
            pixels += [c, c * 1.02, c * 1.08, 1]
    image.colorspace_settings.name = "Non-Color"
    image.pixels = pixels
    image.pack()
    return image


def materials():
    def make(name, colour, rough, metal=0, coat=0, coat_rough=.03, emission=None, image=None):
        mat = kit.material(name, colour, roughness=rough, metallic=metal, coat=coat, emission=emission)
        tree = mat.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
        if image:
            texture = tree.nodes.new("ShaderNodeTexImage")
            texture.image = image
            tree.links.new(texture.outputs[0], bsdf.inputs["Base Color"])
        return mat
    return {
        "paint": make("Paint", (.62, .65, .69), .35, 0, 1, .02),
        "carbon": make("Carbon", (.03, .03, .033), .42, 0, 1, .05, image=weave()),
        "gap": make("Gap", (.012, .012, .014), .7),
        "glass": make("Glass", (.006, .009, .012), .03, 0, 1, 0),
        "tyre": make("Tyre", (.012, .012, .013), .8),
        "rim": make("Rim", (.8, .81, .83), .22, .95),
        "lamp": make("Lamp", (1, 1, 1), .08, 0, 1, 0, emission=(.4, .42, .45)),
        "tail": make("Tail lamp", (.40, .003, .003), .1, 0, 1, 0, emission=(.10, .001, .001)),
        "silver": make("Metal", (.75, .76, .78), .18, 1),
        "mesh": make("Mesh", (.03, .031, .034), .55, .3),
    }


# ---------------------------------------------------------------- building blocks
class Builder:
    def __init__(self, collection):
        self.car, self.col, self.mats = Coupe(), collection, materials()

    def finish(self, name, bm, material, bevel=0):
        return kit.finish(name, bm, self.col, {material: self.mats[material]}, lambda *_: material, bevel=bevel)

    def shade(self, ob, reach, patch):
        """Light the mesh as the sculpted surface it stands for, not as its triangles."""
        me = ob.data
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.update()
        normals = []
        for v in me.vertices:
            x, y = v.co.x / kit.TO_METRES, v.co.y / kit.TO_METRES
            width = smooth(self.car.outline, x)
            on_top = patch or (abs(y) < width * .93 and v.co.z / kit.TO_METRES > smooth(self.car.waist, x) + .05)
            follows = on_top and abs(y) < width - .06 and abs(x) < 18.9
            normals.append(self.car.slope(x, y, reach) if follows else v.normal.copy())
        me.normals_split_custom_set_from_vertices(normals)

    def body(self):
        car, axles = self.car, kit.AXLES
        stations = {round(-19 + 38 * i / 90, 3) for i in range(91)}
        stations |= {a + d for a in axles for d in (-4.09, -3.6, -2.6, 2.6, 3.6, 4.09)}
        bm = bmesh.new()
        rows = []
        for x in sorted(s for s in stations if car.outline[0][0] <= s <= car.outline[-1][0]):
            width, low = smooth(car.outline, x), smooth(car.waist, x)
            foot = min(smooth(car.cabin_width, x), .72 * width)
            from_axle = min(abs(x - a) for a in axles)
            arch = TYRE_R + math.sqrt(max(0, 16.8 - from_axle ** 2)) if from_axle < 4.1 else 0
            bottom = min(max(2.3 + max(0, (x - 17) * .3), arch), low - .15)
            top = []
            for k in range(COLUMNS + 1):
                t = -1 + 2 * k / COLUMNS
                f = abs(t)
                # One column runs along the foot of the cabin, so the crease there is a clean line.
                y = foot * f / .5 if f <= .5 else (
                    foot + (width - foot) * math.sin((f - .5) * math.pi) * (.999 if f < 1 else 1))
                y = math.copysign(y, t)
                top.append(bm.verts.new((x, y, car.z(x, y))))
            left, right = ([bm.verts.new((x, s * width, (low + bottom) / 2)),
                            bm.verts.new((x, s * width * .985, bottom))] for s in (-1, 1))
            rows.append(left[::-1] + top + right)
        for a, b in zip(rows, rows[1:]):
            for j in range(len(a) - 1):
                bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

        def material(c, *_):
            sill = c.z < smooth(car.waist, c.x) - .9 and c.z < 3.4 and abs(c.y) > smooth(car.outline, c.x) * .9
            return "carbon" if sill else "paint"
        self.shade(kit.finish("Body", bm, self.col, {k: self.mats[k] for k in ("paint", "carbon")}, material, 0), .3, False)

    def patch(self, name, outlines, material, lift=.07, cell=.7, mirror=True, reach=.5):
        """Lay flat outlines on the body: cut into small cells, then dropped onto its surface."""
        bm = bmesh.new()
        for outline in outlines:
            for side in ((1, -1) if mirror else (1,)):
                bm.faces.new([bm.verts.new((p[0], p[1] * side, 0)) for p in outline])
        for i in (0, 1):
            low, high = min(v.co[i] for v in bm.verts), max(v.co[i] for v in bm.verts)
            normal = [float(k == i) for k in range(3)]
            at = low + cell
            while at < high:
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                       plane_co=[at * n for n in normal], plane_no=normal)
                at += cell
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for v in bm.verts:
            # On a steep flank a straight-up lift barely clears the paint, so it grows with the slope.
            steep = max(.3, self.car.slope(v.co.x, v.co.y, .3).z)
            v.co.z = self.car.z(v.co.x, v.co.y) + lift / steep
        for f in bm.faces:
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        self.shade(self.finish(name, bm, material), reach, True)

    def boxes(self, name, material, specs, bevel=.08):
        """Boxes as (x0, x1, y0, y1, z0, z1[, tilt in degrees])."""
        bm = bmesh.new()
        for spec in specs:
            verts = kit.box(bm, *spec[:6])
            if len(spec) > 6:
                centre = ((spec[0] + spec[1]) / 2, 0, (spec[4] + spec[5]) / 2)
                bmesh.ops.rotate(bm, verts=verts, cent=centre, matrix=Matrix.Rotation(math.radians(spec[6]), 3, "Y"))
        self.finish(name, bm, material, bevel)

    def wheels(self):
        for axle in kit.AXLES:
            for side in (-1, 1):
                tag = ("F" if axle > 0 else "R") + ("L" if side > 0 else "R")
                face = smooth(self.car.outline, axle) - .32
                bm = bmesh.new()
                kit.cylinder_y(bm, axle, side * (face - 2 * TYRE_HW), side * face, TYRE_R, TYRE_R, 28)
                self.finish("Tyre." + tag, bm, "tyre", .4)
                bm = bmesh.new()
                kit.cylinder_y(bm, axle, side * (face - .2), side * (face + .02), TYRE_R, 2.75, 24)
                self.finish("Wheel." + tag, bm, "carbon")
                bm = bmesh.new()
                for k in range(10):
                    spoke = kit.box(bm, -.17, .17, 0, .14, .5, 2.7)
                    bmesh.ops.rotate(bm, verts=spoke, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi * k / 5, 3, "Y"))
                    bmesh.ops.translate(bm, verts=spoke, vec=(axle, side * face + (.02 if side > 0 else -.16), TYRE_R))
                kit.cylinder_y(bm, axle, side * face, side * (face + .2), TYRE_R, .7, 14)
                self.finish("Rim." + tag, bm, "rim")

    def mirrors(self, x, inner, outer, z):
        bm = bmesh.new()
        for side in (1, -1):
            verts = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1)["verts"]
            bmesh.ops.scale(bm, vec=(.75, 1.05, .5), verts=verts)
            bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(side * .35, 3, "Z"))
            bmesh.ops.translate(bm, verts=verts, vec=(x, side * outer, z))
        ob = self.finish("Mirrors", bm, "paint")
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.boxes("Mirror stalks", "carbon", [(x - .25, x + .2, *sorted((s * inner, s * outer)), z - .35, z - .05)
                                               for s in (1, -1)], .04)


def rounded(points, steps=5):
    """A smooth closed outline through the points."""
    out = []
    for i in range(len(points)):
        a, b, c, d = (Vector(points[(i + k - 1) % len(points)]) for k in range(4))
        for j in range(steps):
            t = j / steps
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def strip(points, width):
    """A thin line along the points, as one four-cornered piece per stretch."""
    points = [Vector(p) for p in points]
    left, right = [], []
    for i, p in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        across = Vector((-along.y, along.x)) * width / 2
        left.append(p + across)
        right.append(p - across)
    return [[left[i], left[i + 1], right[i + 1], right[i]] for i in range(len(points) - 1)]


def ellipse(cx, cy, a, b, turn=0, n=24):
    c, s = math.cos(turn), math.sin(turn)
    angles = [2 * math.pi * k / n for k in range(n)]
    return [(cx + a * math.cos(t) * c - b * math.sin(t) * s, cy + a * math.cos(t) * s + b * math.sin(t) * c) for t in angles]


# ---------------------------------------------------------------- the car
def build_car(col):
    b = Builder(col)
    b.body()
    b.wheels()
    b.patch("Windscreen", [rounded([(-1.3, -5.0), (-1.0, 0), (-1.3, 5.0), (1.2, 5.8), (3.6, 6.3), (5.6, 4.4), (6.7, 0),
                                    (5.6, -4.4), (3.6, -6.3), (1.2, -5.8)])], "glass", mirror=False, reach=2.4)
    b.patch("Side glass", [[(2.6, 6.75), (0, 6.25), (-4, 5.95), (-8, 5.85), (-11.5, 5.7), (-9.5, 6.2), (-7, 6.55),
                            (-3, 6.85), (1, 6.98)]], "glass")
    b.patch("Rear glass", [rounded([(-9.9, -4.2), (-9.8, 0), (-9.9, 4.2), (-10.5, 4.7), (-14.2, 4.4), (-14.8, 3.9),
                                    (-14.8, -3.9), (-14.2, -4.4), (-10.5, -4.7)], 4)], "glass", mirror=False, reach=1.6)
    b.patch("Engine grille", [[(-15.0, -4.3), (-15.0, 4.3), (-16.8, 3.9), (-16.8, -3.9)]], "carbon", mirror=False)
    b.patch("Engine slats", [[(-15.3, y), (-15.3, y + .2), (-16.6, y + .2), (-16.6, y)] for y in (.9, 1.6, 2.3, 3.0)],
            "mesh", lift=.22)
    b.patch("Roof strips", [[(-7.2, 4.95), (-7.0, 5.2), (-9.7, 5.05), (-9.9, 4.75)]], "carbon", lift=.14)
    b.patch("Bonnet vents", [[(9.7, .95), (10.7, 4.0), (14.9, 3.6), (15.1, .85)]], "carbon")
    b.patch("Vent mesh", [[(11.2, 2.0), (11.4, 3.6), (14.4, 3.3), (14.5, 2.0)]], "mesh", lift=.12)
    b.patch("Vent blades", [[(x, 1.2), (x + .35, 1.2), (x + .75, 2.6), (x + .4, 2.6)] for x in (11.2, 12.2, 13.2)],
            "carbon", lift=.24)
    b.patch("Wing louvres", [[(6.4, 8.75), (6.9, 9.2), (10.3, 9.45), (10.2, 8.1), (8.4, 8.1)]], "carbon", lift=.1)
    b.patch("Louvre blades", [strip([(x, 8.3), (x - .35, 9.2)], .28)[0] for x in (7.7, 8.6, 9.5)], "mesh", lift=.24)
    b.patch("Side intakes", [ellipse(-7.7, 8.85, 1.4, .42, .16)], "carbon", lift=.1)
    b.patch("Lamp rims", [ellipse(13.5, 7.15, 1.75, 1.45, .35)], "carbon", lift=.1)
    b.patch("Lamps", [ellipse(13.75, 7.15, 1.25, 1.05, .35)], "silver", lift=.2)
    b.patch("Lamp glow", [ellipse(14.2, 7.05, .65, .72, .35)], "lamp", lift=.3)
    b.patch("Tail lamps", strip([(-18.1, 5.2), (-17.6, 6.5), (-16.6, 7.6), (-15.4, 8.3)], .42), "tail", lift=.12)
    # Panel lines are wider than a real car's: at toy size a finer one falls between the screen's pixels and breaks up.
    b.patch("Panel lines", [q for line in (
        [(16.9, 0), (16.7, 3.4), (16.2, 5.2), (12, 5.4), (7.5, 6.1), (4.5, 6.8)],
        [(4.0, 6.9), (5.6, 8.0), (6.2, 9.0)],
        [(-1.5, 5.3), (-5.5, 5.35), (-9.6, 5.1)],
        [(-6.4, 7.1), (-6.6, 8.6)],
        [(-15.0, 4.6), (-16.9, 5.2)]) for q in strip(line, .24)], "gap", lift=.06, cell=.5)
    b.boxes("Wing", "paint", [(-18.6, -16.9, -8.7, 8.7, 12.3, 12.65, -7)], .12)
    b.boxes("Wing frame", "carbon",
            [(-19, -18.35, -8.7, 8.7, 12.75, 13.0, -14)]
            + [(-19, -16.2, *sorted((s * 8.7, s * 9.0)), 11.1, 13.4) for s in (1, -1)]
            + [(-17.4, -15.2, *sorted((s * 2.7, s * 3.0)), 8.2, 13.0) for s in (1, -1)], .05)
    b.boxes("Splitter", "carbon", [(14.5, 18.9, -6.4, 6.4, 1.5, 2.0), (-18.4, -16.5, -5.6, 5.6, 1.8, 2.8)])
    b.mirrors(2.2, 7.6, 8.9, 8.5)
    for ob in col.all_objects:
        lay_weave(ob)


def lay_weave(ob):
    """Texture coordinates along whichever two axes a face lies flat to: the carbon weave stays one size."""
    me = ob.data
    layer = me.uv_layers[0] if me.uv_layers else me.uv_layers.new(name="UVMap")
    for face in me.polygons:
        steep = max(range(3), key=lambda i: abs(face.normal[i]))
        i, j = [(1, 2), (0, 2), (0, 1)][steep]
        for loop in face.loop_indices:
            co = me.vertices[me.loops[loop].vertex_index].co
            layer.data[loop].uv = (co[i] * 5, co[j] * 5)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    col = bpy.data.collections.new(COLLECTION)
    scene.collection.children.link(col)
    build_car(col)
    # A dark floor and long soft lights, so the car looks right when the file is opened. None of it is exported.
    stage = bpy.data.collections.new("Stage (not exported)")
    scene.collection.children.link(stage)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6)
    me = bpy.data.meshes.new("Floor")
    bm.to_mesh(me)
    bm.free()
    floor = bpy.data.objects.new("Floor", me)
    floor.data.materials.append(kit.material("Floor", (.030, .031, .034), roughness=.32))
    stage.objects.link(floor)
    for x, y, z, length, width, power in ((0, -1.15, 5.5, 5, .45, 95), (0, 1.25, 5.5, 5, .22, 40), (7, -6, 7, 5, 3, 420)):
        lamp = bpy.data.objects.new("Softbox", bpy.data.lights.new("Softbox", "AREA"))
        lamp.data.shape = "RECTANGLE"
        lamp.data.size, lamp.data.size_y, lamp.data.energy = length, width, power
        lamp.location = (x, y, z)
        lamp.rotation_euler = (math.atan2(y, z) * -1, math.atan2(x, z), 0)
        stage.objects.link(lamp)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    camera.data.angle = math.radians(28)
    camera.location = (9.5, -4.5, 6.5)
    camera.rotation_euler = (Vector((0, 0, .3)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    stage.objects.link(camera)
    scene.camera = camera
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (.35, .42, .55, 1)
    background.inputs["Strength"].default_value = .1
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.view_settings.view_transform = "AgX"
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("Saved", BLEND)


def export():
    col = bpy.data.collections[COLLECTION]
    bpy.ops.object.select_all(action="DESELECT")
    for ob in col.all_objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_materials="EXPORT", export_lights=False, export_cameras=False)
    graph = bpy.context.evaluated_depsgraph_get()
    triangles = 0
    for ob in col.all_objects:
        me = ob.evaluated_get(graph).to_mesh()
        me.calc_loop_triangles()
        triangles += len(me.loop_triangles)
    print(f"Exported {GLB}: {triangles} triangles")


if __name__ == "__main__":
    if "--export" not in ARGS:
        if os.path.exists(BLEND) and "--force" not in ARGS:
            print(f"{BLEND} exists; keeping it (pass -- --force to rebuild). Exporting it as it is.")
            bpy.ops.wm.open_mainfile(filepath=BLEND)
        else:
            build()
    export()
