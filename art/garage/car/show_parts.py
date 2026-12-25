"""Finer building blocks for the main menu's pictures (make_showroom.py): openings cut into a car's body, thin panel gaps,
lamps, mesh grilles and a cabin. show_dome.py is the first car made with them. Sizes are in game units, as in sculpt.py.

Openings and gaps are not modelled: `Cuts` draws them as outlines from the front, the side and above, and the paint is clear
inside them. So their edges are sharp whatever the body's mesh, and the parts behind show through.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import build_racer as kit
import sculpt

SCALE = kit.TO_METRES
FAR = .5                    # distances from an edge are kept up to this


def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def glossy(name, colour, rough, metal=0., coat=0., glow=0.):
    mat = kit.material('Show ' + name, colour, rough, metal, coat)
    if glow:
        b = principled(mat)
        b.inputs['Emission Color'].default_value = (*colour, 1)
        b.inputs['Emission Strength'].default_value = glow
    return mat


def clear(name, tint):
    """Thin glass: it tints what is behind it and mirrors what is in front."""
    mat = bpy.data.materials.new('Show ' + name)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    nodes.clear()
    through, mirror, mix, rim, out = (nodes.new('ShaderNode' + n) for n in ('BsdfTransparent', 'BsdfGlossy', 'MixShader', 'Fresnel', 'OutputMaterial'))
    through.inputs['Color'].default_value = (*tint, 1)
    mirror.inputs['Roughness'].default_value = .02
    rim.inputs['IOR'].default_value = 1.5
    link(rim.outputs[0], mix.inputs[0])
    link(through.outputs[0], mix.inputs[1])
    link(mirror.outputs[0], mix.inputs[2])
    link(mix.outputs[0], out.inputs[0])
    return mat


class Cuts:
    """Holes, as outlines, and gaps, as (points, width). `front` ones are (y, z), `side` ones (x, z) and `top` ones (x, y);
    y counts from the middle of the car, so each is cut on both sides."""
    views = {'front': ((-1, 10), (1, 9), 100), 'side': ((-8.5, 6.6), (2, 10), 70), 'top': ((-16, 17), (-1, 10), 60)}

    def __init__(self, **views):
        self.images = {view: self.draw(view, *views.get(view, ((), ()))) for view in self.views}

    def draw(self, view, holes, gaps):
        (u0, u1), (v0, v1), per = self.views[view]
        w, h = round((u1 - u0) * per), round((v1 - v0) * per)
        u, v = np.meshgrid(u0 + (np.arange(w) + .5) / per, v0 + (np.arange(h) + .5) / per)
        best = np.full(u.shape, FAR)

        def near(points):
            d = np.full(u.shape, 99.)
            for (ax, ay), (bx, by) in zip(points, points[1:]):
                dx, dy = bx - ax, by - ay
                t = np.clip(((u - ax) * dx + (v - ay) * dy) / max(1e-9, dx * dx + dy * dy), 0, 1)
                d = np.minimum(d, np.hypot(u - ax - t * dx, v - ay - t * dy))
            return d
        for hole in holes:
            ring = [*hole, hole[0]]
            inside = np.zeros(u.shape, bool)
            for (ax, ay), (bx, by) in zip(ring, ring[1:]):
                if ay != by:
                    inside ^= ((ay > v) != (by > v)) & (u < (bx - ax) * (v - ay) / (by - ay) + ax)
            best = np.minimum(best, np.where(inside, -1, 1) * near(ring))
        for points, width in gaps:
            best = np.minimum(best, near(points) - width / 2)
        image = bpy.data.images.new('Cuts ' + view, w, h, float_buffer=True)
        image.colorspace_settings.name = 'Non-Color'
        value = np.clip(best / FAR, -1, 1) * .5 + .5
        image.pixels.foreach_set(np.repeat(value.astype(np.float32).reshape(-1, 1), 4, 1).ravel())
        image.update()
        image.pack()
        return image

    def cut(self, mat, lined=True):
        """A copy of a material that is clear inside the cuts, and black on its inner side if `lined`."""
        mat = mat.copy()
        tree = mat.node_tree
        nodes, link = tree.nodes, tree.links.new
        surface = principled(mat)

        def math_node(kind, a, b, clamp=False):
            n = nodes.new('ShaderNodeMath')
            n.operation, n.use_clamp = kind, clamp
            for socket, value in zip(n.inputs, (a, b)):
                if isinstance(value, (int, float)):
                    socket.default_value = value
                else:
                    link(value, socket)
            return n.outputs[0]
        split = nodes.new('ShaderNodeSeparateXYZ')
        link(nodes.new('ShaderNodeTexCoord').outputs['Object'], split.inputs[0])
        x, y, z = (math_node('MULTIPLY', o, 1 / SCALE) for o in split.outputs)
        y = math_node('ABSOLUTE', y, 0)
        where = {'front': (y, z, math_node('LESS_THAN', x, 13.2)), 'top': (x, y, 0),
                 'side': (x, z, math_node('LESS_THAN', y, 6.9))}
        edge = 1
        for view, (u, v, off) in where.items():
            (u0, u1), (v0, v1), _ = self.views[view]
            join = nodes.new('ShaderNodeCombineXYZ')
            link(math_node('DIVIDE', math_node('SUBTRACT', u, u0), u1 - u0), join.inputs[0])
            link(math_node('DIVIDE', math_node('SUBTRACT', v, v0), v1 - v0), join.inputs[1])
            texture = nodes.new('ShaderNodeTexImage')
            texture.image, texture.extension = self.images[view], 'EXTEND'
            link(join.outputs[0], texture.inputs[0])
            edge = math_node('MINIMUM', edge, math_node('ADD', texture.outputs[0], off))
        distance = math_node('MULTIPLY', math_node('SUBTRACT', edge, .5), 2 * FAR)
        # The paint rolls over at each edge, which draws a thin line of light along it.
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Distance'].default_value, bump.inputs['Strength'].default_value = .05 * SCALE, .8
        link(math_node('DIVIDE', distance, .07, True), bump.inputs['Height'])
        for name in ('Normal', 'Coat Normal'):
            link(bump.outputs[0], surface.inputs[name])
        out = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
        dark, hole = nodes.new('ShaderNodeBsdfDiffuse'), nodes.new('ShaderNodeBsdfTransparent')
        dark.inputs[0].default_value = (.006, .006, .007, 1)
        faces, holes = nodes.new('ShaderNodeMixShader'), nodes.new('ShaderNodeMixShader')
        faces.inputs[0].default_value = 0
        if lined:
            link(nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], faces.inputs[0])
        link(surface.outputs[0], faces.inputs[1])
        link(dark.outputs[0], faces.inputs[2])
        link(math_node('GREATER_THAN', distance, 0), holes.inputs[0])
        link(hole.outputs[0], holes.inputs[1])
        link(faces.outputs[0], holes.inputs[2])
        link(holes.outputs[0], out.inputs[0])
        return mat


class FineBuilder(sculpt.Builder):
    """Builds a car from its own script with a finer body, and paint and glass that lie closer to it. `skip` names what
    better parts will take the place of."""
    skip = ()

    def stations(self):
        rows = super().stations()
        return sorted({*rows, *((a + b) / 2 for a, b in zip(rows, rows[1:]))})

    def body(self):
        columns, sculpt.COLUMNS = sculpt.COLUMNS, sculpt.COLUMNS * 2
        super().body()
        sculpt.COLUMNS = columns

    def finish(self, name, bm, material, bevel=0):
        ob = super().finish(name, bm, material, bevel)
        if name.split(',')[0] in self.skip:
            self.col.objects.unlink(ob)
        return ob

    def patch(self, name, outlines, material, lift=.07, cell=.7, mirror=True, reach=.5):
        super().patch(name, outlines, material, lift * .4, cell * .6, mirror, reach)


class Parts:
    """Adds shapes to a car. `front` and `top` turn a flat place and a height above the surface there into a point."""
    def __init__(self, shape, collection):
        self.car, self.col, self.known = shape, collection, {}

    def nose(self, y, z):
        """How far forward the front of the car reaches here, folding back over the bonnet above its edge."""
        key = round(y, 3), round(z, 3)
        if key not in self.known:
            x = front = self.car.nose(y)
            if self.car.skin(x, y) < z:
                low, high = front - 4, front
                if self.car.skin(low, y) < z:
                    high = low
                for _ in range(12):
                    x = (low + high) / 2
                    low, high = (x, high) if self.car.skin(x, y) >= z else (low, x)
            self.known[key] = x
        return self.known[key]

    def front(self, y, z, lift=0.):
        h = .3
        out = Vector((1, -(self.nose(y + h, z) - self.nose(y - h, z)) / (2 * h), -max(-3, min(0, (self.nose(y, z + h) - self.nose(y, z - h)) / (2 * h)))))
        return Vector((self.nose(y, z), y, z)) + out.normalized() * lift

    def top(self, x, y, lift=0.):
        h = .15
        out = Vector((-(self.car.skin(x + h, y) - self.car.skin(x - h, y)) / (2 * h), -(self.car.skin(x, y + h) - self.car.skin(x, y - h)) / (2 * h), 1))
        return Vector((x, y, self.car.skin(x, y))) + out.normalized() * lift

    def add(self, name, bm, mat, mirror=True, bevel=0., sharp=35):
        if mirror:
            twin = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])['geom']
            for v in twin:
                if isinstance(v, bmesh.types.BMVert):
                    v.co.y *= -1
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = kit.finish('Show ' + name, bm, self.col, {'m': mat}, lambda *_: 'm', bevel=bevel)
        ob.data.polygons.foreach_set('use_smooth', [True] * len(ob.data.polygons))
        if not bevel:
            ob.data.set_sharp_from_angle(angle=math.radians(sharp))
        return ob

    @staticmethod
    def path(points, step=.12, closed=False):
        """The same line with points at most `step` apart."""
        points = [Vector(p) for p in points]
        out = []
        for a, b in zip(points, points[1:] + points[:1] if closed else points[1:]):
            n = max(1, math.ceil((b - a).length / step))
            out += [a.lerp(b, i / n) for i in range(n)]
        return out if closed else out + [points[-1]]

    @staticmethod
    def sweep(bm, points, radius, closed=False, sides=8):
        """A round bar along points in space."""
        n, rings = len(points), []
        side = None
        for i, p in enumerate(points):
            ahead = points[(i + 1) % n] if closed or i < n - 1 else p
            behind = points[i - 1] if closed or i else p
            along = (ahead - behind).normalized()
            if side is None:
                side = along.cross(Vector((0, 0, 1)) if abs(along.z) < .9 else Vector((1, 0, 0)))
            side = (side - along * side.dot(along)).normalized()
            up = along.cross(side)
            rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a)) * radius) for a in (math.tau * k / sides for k in range(sides))])
        for a, b in zip(rings, rings[1:] + rings[:1] if closed else rings[1:]):
            for k in range(sides):
                bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
        if not closed:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])

    def plate(self, name, outline, place, mat, lift=0., cell=.3, mirror=True):
        """A sheet of the outline's shape, bent to the body."""
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((p[0], p[1], 0)) for p in outline])
        for i in (0, 1):
            low, high = min(p[i] for p in outline), max(p[i] for p in outline)
            normal = [float(k == i) for k in range(3)]
            for k in range(1, math.ceil((high - low) / cell)):
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                       plane_co=[(low + cell * k) * n for n in normal], plane_no=normal)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for v in bm.verts:
            v.co = place(v.co.x, v.co.y, lift)
        return self.add(name, bm, mat, mirror)

    def well(self, name, outline, place, depth, mat, floor=None):
        """The walls and floor of an opening."""
        bm = bmesh.new()
        ring = self.path(outline, closed=True)
        rows = [[bm.verts.new(place(p[0], p[1], d)) for p in ring] for d in (0, -depth)]
        for i in range(len(ring)):
            bm.faces.new((rows[0][i - 1], rows[0][i], rows[1][i], rows[1][i - 1]))
        self.add(name + ' walls', bm, mat)
        self.plate(name + ' floor', outline, place, floor or mat, -depth)

    def edge(self, name, outline, place, radius, mat, lift=0., closed=True):
        bm = bmesh.new()
        self.sweep(bm, [place(p[0], p[1], lift) for p in self.path(outline, .1, closed)], radius, closed)
        return self.add(name, bm, mat)

    def mesh(self, name, outline, place, size, radius, mat, lift):
        """A honeycomb filling the outline. `size` is the length of a cell's side."""
        ring = [*outline, outline[0]]

        def inside(p):
            hit = False
            for (ax, ay), (bx, by) in zip(ring, ring[1:]):
                if (ay > p[1]) != (by > p[1]) and p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax:
                    hit = not hit
            return hit
        bm = bmesh.new()
        us, vs = [p[0] for p in outline], [p[1] for p in outline]
        wide, high = size * math.sqrt(3), size * 1.5
        for row in range(math.ceil((max(vs) - min(vs)) / high) + 2):
            for col in range(math.ceil((max(us) - min(us)) / wide) + 2):
                centre = Vector((min(us) + (col + row % 2 / 2 - .5) * wide, min(vs) + (row - .5) * high))
                # Three sides of each cell: its neighbours draw the rest.
                corners = [centre + Vector((math.sin(a), math.cos(a))) * size for a in (math.radians(60 * k) for k in range(4))]
                for a, b in zip(corners, corners[1:]):
                    kept = [p for p in (a.lerp(b, i / 6) for i in range(7)) if inside(p)]
                    if len(kept) > 1:
                        self.sweep(bm, [place(p.x, p.y, lift) for p in (kept[0], kept[len(kept) // 2], kept[-1])][::1 if len(kept) > 2 else 2], radius, sides=5)
        return self.add(name, bm, mat)

    def turned(self, name, profile, centre, axis, mat, steps=40, mirror=True):
        """Spins (radius, height) round an axis standing at `centre`, for lenses, rings and pins."""
        turn = Vector((0, 0, 1)).rotation_difference(axis.normalized())
        bm = bmesh.new()
        rings = [[bm.verts.new(centre + turn @ Vector((r * math.cos(a), r * math.sin(a), h))) for a in (math.tau * k / steps for k in range(steps))] for r, h in profile]
        for a, b in zip(rings, rings[1:]):
            for k in range(steps):
                bm.faces.new((a[k], a[(k + 1) % steps], b[(k + 1) % steps], b[k]))
        return self.add(name, bm, mat, mirror)
