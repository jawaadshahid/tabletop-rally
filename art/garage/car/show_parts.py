"""Finishing parts for the cars: lamps, grilles, vents, panel gaps and a cabin. Each show_<name>.py describes one car with
them, once. `Show` makes them in full for the main menu's picture (make_showroom.py), and `Game` makes a light version of
the same parts for the car that races (build_<name>.py). show_dome.py is a good one to copy. Sizes are in game units.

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
import show_wheels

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


def clear(name, tint, shine=1):
    """Thin glass: it tints what is behind it and mirrors what is in front. Less `shine` tames a lamp's glare on flat glass."""
    mat = bpy.data.materials.new('Show ' + name)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    nodes.clear()
    through, mirror, mix, rim, out = (nodes.new('ShaderNode' + n) for n in ('BsdfTransparent', 'BsdfGlossy', 'MixShader', 'Fresnel', 'OutputMaterial'))
    through.inputs['Color'].default_value = (*tint, 1)
    mirror.inputs['Roughness'].default_value = .02
    rim.inputs['IOR'].default_value = 1.5
    less = nodes.new('ShaderNodeMath')
    less.operation = 'MULTIPLY'
    less.inputs[1].default_value = shine
    link(rim.outputs[0], less.inputs[0])
    link(less.outputs[0], mix.inputs[0])
    link(through.outputs[0], mix.inputs[1])
    link(mirror.outputs[0], mix.inputs[2])
    link(mix.outputs[0], out.inputs[0])
    return mat


class Cuts:
    """Holes, as outlines, and gaps, as (points, width). `front` ones are (y, z), `side` ones (x, z) and `top` ones (x, y);
    y counts from the middle of the car, so each is cut on both sides."""
    views = {'front': ((-1, 10), (1, 9), 100), 'side': ((-8.5, 6.6), (2, 10), 70), 'top': ((-19, 19), (-1, 10), 60)}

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
    """Builds a car from its own script with a finer body, and paint and glass that lie closer to it."""

    def stations(self):
        rows = super().stations()
        return sorted({*rows, *((a + b) / 2 for a, b in zip(rows, rows[1:]))})

    def body(self):
        columns, sculpt.COLUMNS = sculpt.COLUMNS, sculpt.COLUMNS * 2
        super().body()
        sculpt.COLUMNS = columns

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
        if mat is getattr(self, 'cover', None):     # From its wrong side, clear glass is a dark mirror.
            bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.x + f.normal.z < 0])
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


def soft(points, cut=.12):
    """Takes the points off an outline's corners."""
    out = []
    points = [Vector(p) for p in points]
    for a, b, c in zip(points[-1:] + points[:-1], points, points[1:] + points[:1]):
        i, o = b + (a - b).normalized() * cut, b + (c - b).normalized() * cut
        out += [i.lerp(b, t).lerp(b.lerp(o, t), t) for t in (0, .25, .5, .75, 1)]
    return [(p.x, p.y) for p in out]


def slot(u0, u1, v0, v1, cut=.12):
    """A rectangle with its corners rounded."""
    return soft([(u0, v0), (u0, v1), (u1, v1), (u1, v0)], cut)


def within(points, by=.97):
    """Slightly smaller, so that the glass covers the edge of its hole."""
    mx, my = (sum(q[i] for q in points) / len(points) for i in (0, 1))
    return [(mx + (x - mx) * by, my + (y - my) * by) for x, y in points]


class Show(Parts):
    """A car built from its own script, and the parts that finish it, in full detail for the main menu's picture. `Game`
    below makes the same parts for the car that races."""
    builder = FineBuilder

    def __init__(self, script, shape, col):
        script.Builder = type('Builder', (self.builder,), {'laid': {}})
        script.build_car(col)
        super().__init__(shape, col)
        self.laid = script.Builder.laid
        self.things = {o.name.split('.')[0]: o for o in col.objects}
        self.paint, self.ink, self.carbon = bpy.data.materials['Paint'], self.trim(), bpy.data.materials['Carbon']
        # Carbon only along the very bottom of the sides.
        for f in self.things['Body'].data.polygons:
            if f.material_index == 1 and (f.center.x > 1.45 or f.center.z > .3):
                f.material_index = 0
        self.looks()

    @staticmethod
    def trim():
        """The car's own black, or a plain one."""
        return next((m for m in bpy.data.materials if m.name.startswith('Black')), None) or kit.material('Black trim', (.005, .0055, .0065), .4)

    def looks(self):
        self.chrome = glossy('chrome', (.8, .81, .83), .08, 1)
        self.smoke = glossy('smoked chrome', (.13, .135, .145), .18, 1)
        self.black = glossy('black', (.006, .006, .007), .6)
        self.gloss = glossy('gloss black', (.012, .012, .014), .12, 0, 1)
        self.bulb = glossy('lamp lens', (.02, .025, .035), .03, 0, 1)
        self.halo = glossy('lamp ring', (1, .93, .78), .3, glow=1.6)
        self.wire = glossy('grille wire', (.05, .052, .057), .3, .8)
        self.steel = glossy('cage', (.75, .72, .64), .35)
        self.cloth = glossy('seat', (.11, .115, .125), .8)
        self.cover, self.glass = clear('lamp cover', (.93, .95, .96)), clear('glass', (.68, .72, .72))
        self.pane = clear('side glass', (.6, .64, .65), .06)    # flat, so it would mirror a whole lamp
        # The carbon weave is drawn for the game's distance: finer here.
        tree = self.carbon.node_tree
        texture = next(n for n in tree.nodes if n.type == 'TEX_IMAGE')
        spots, scale = tree.nodes.new('ShaderNodeUVMap'), tree.nodes.new('ShaderNodeMapping')
        scale.inputs['Scale'].default_value = (3, 3, 3)
        tree.links.new(spots.outputs[0], scale.inputs[0])
        tree.links.new(scale.outputs[0], texture.inputs[0])

    def light(self, name, colour, strength):
        return glossy(name, colour, .3, glow=strength)

    def flat(self, x):
        """Places things on an upright face this far forward."""
        return lambda y, z, lift=0.: Vector((x + lift, y, z))

    def between(self, name, low, high, place, mat, lift=0., steps=60, rows=14, mirror=True):
        """A sheet from one line to another, such as a stripe that widens."""
        bm = bmesh.new()
        ends = [Parts.path(line, .1) for line in (low, high)]
        ends = [[line[round(j * (len(line) - 1) / steps)] for j in range(steps + 1)] for line in ends]
        grid = [[bm.verts.new(place(*a.lerp(b, k / rows), lift)) for k in range(rows + 1)] for a, b in zip(*ends)]
        for a, b in zip(grid, grid[1:]):
            for k in range(rows):
                bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
        self.add(name, bm, mat, mirror)

    def side(self, x, z, lift=0.):
        """A point on the car's upright side, below its shoulder."""
        return Vector((x, sculpt.smooth(self.car.outline, x) + lift, z))

    def open(self, front=(), side=(), top=(), lines=(), doors=(), also=()):
        """Cuts the holes and gaps through the body, and puts clear glass over the windows. `lines` are gaps seen from
        above and `doors` from the side. `also` names more parts to cut, such as a separate nose."""
        for name in ('Windscreen', 'Rear glass', 'Side glass'):
            if name in self.laid:
                top = [*top, *(within(q, .97 if name == 'Side glass' else .985) for q in self.laid[name])]
                self.things[name].data.materials[0] = self.pane if name == 'Side glass' else self.glass
        self.cuts = Cuts(front=(front, ()), side=(side, [(q, .075) for q in doors]), top=(top, [(q, .075) for q in lines]))
        for name, ob in self.things.items():
            if name in ('Body', 'Window surround', 'Window seals', *also) or name.startswith('Stripe'):
                for i, mat in enumerate(ob.data.materials):
                    ob.data.materials[i] = self.cuts.cut(mat, not name.startswith('Stripe'))

    def seals(self):
        """Rubber round the windows, for cars without a painted surround."""
        for name in ('Windscreen', 'Rear glass', 'Side glass'):
            for q in self.laid.get(name, ()):
                self.edge('window seal', q, self.top, .07, self.ink, .02)

    def handle(self, x, z, mat, wide=1.7, high=.6):
        """A door handle in a recess. Cut the same `slot` in the body's side with `open`."""
        self.well('handle', slot(x, x + wide, z, z + high, .2), self.side, .3, self.gloss)
        bar = bmesh.new()
        self.sweep(bar, [self.side(x + wide * t, z + high * .62, .02) for t in (.09, .5, .91)], .1)
        self.add('handle bar', bar, mat)

    def vent(self, outline, xs, y0, y1, mat):
        """An opening in the bonnet with a slanted blade across it at each of `xs`."""
        self.well('vent', outline, self.top, .5, self.black)
        self.edge('vent edge', outline, self.top, .03, self.ink)
        blades = bmesh.new()
        for x in xs:
            rows = [[blades.verts.new(self.top(x + dx, y0 + (y1 - y0) * i / 8, lift)) for i in range(9)]
                    for dx, lift in ((.15, .02), (-.18, -.25), (-.2, -.31), (.15, -.05))]
            for a, b in zip(rows, rows[1:] + rows[:1]):
                for i in range(8):
                    blades.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        self.add('vent blades', blades, mat)

    def shadow(self, outline, place):
        """Marks an opening that a stripe runs over. Here the stripe is cut there already."""

    def pins(self, x, y):
        spot = self.top(x, y)
        up = self.top(x, y, 1) - spot
        self.turned('pin plate', [(.36, -.02), (.36, .03), (.33, .05), (.13, .05), (.1, .02)], spot, up, self.chrome)
        self.turned('pin', [(.09, 0), (.09, .16), (.06, .2), (.001, .2)], spot, up, self.smoke, 20)

    def wipers(self, *lines):
        """Each line is where a blade lies, from the end nearest its arm's pivot. Without any, two lie along the foot of the
        windscreen."""
        if not lines:
            glass = [q for q in self.laid['Windscreen'][0]]
            foot = max(q[0] for q in glass) - .35
            lines = [((foot - self.car.bow * (a / 7) ** 2, a), (foot - .25 - self.car.bow * (b / 7) ** 2, b)) for a, b in ((.5, 5.0), (-4.7, -.3))]
        arms = [((a[0] + .6, a[1] - .2), ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) for a, b in lines]
        for name, radius, lift, ends in (('wiper blades', .05, .1, lines), ('wiper arms', .07, .17, arms)):
            bm = bmesh.new()
            for pair in ends:
                self.sweep(bm, [self.top(q.x, q.y, lift) for q in self.path(pair, .3)], radius)
            self.add(name, bm, self.ink, mirror=False)

    def cabin(self, belt, dx=0., dz=0., dash=(4.9, 7.6), wide=5.7, front=4.1):
        """A dashboard, two seats with belts, a steering wheel on the right and a roll cage. `dx` and `dz` move the seats,
        `wide` is where the cage meets the sides and `front` how far forward it runs under the roof."""
        wide = min(wide, self.car.edge(-4.3 + dx) - .15)
        trim = FineBuilder(self.car, self.col, {'cloth': self.cloth, 'gloss': self.gloss, 'belt': belt})
        trim.pads('Dashboard top', 'cloth', [(dash[0], 0, dash[1], 1.2, wide, .75, 0)])
        trim.pads('Seats', 'cloth', [(x + dx, y + off, z + dz, *rest) for y in (-2.8, 2.8) for x, off, z, *rest in (
            (-3.0, 0, 8.3, .55, 1.65, 2.1, -12), (-3.5, 0, 10.3, .4, .85, .6, -12), (-1.2, 0, 6.6, 1.8, 1.6, .55, 6),
            (-2.6, -1.5, 8.2, .7, .3, 1.5, -12), (-2.6, 1.5, 8.2, .7, .3, 1.5, -12))])
        trim.boxes('Belts', 'belt', [(-2.52 + dx, -2.4 + dx, y + s * .7 - .17, y + s * .7 + .17, 6.8 + dz, 10.0 + dz, -12) for y in (-2.8, 2.8) for s in (-1, 1)], .02)
        trim.ring('Steering wheel', 'gloss', (dash[0] - 2.3, -2.8, dash[1] + 1.1), 1.2, .15, 62)
        x, inner = -4.3 + dx, wide - .8
        cage = bmesh.new()
        hoop = [Vector((x, y, self.car.skin(x, y) - .6)) for y in (wide * (i / 20 - 1) for i in range(41))]
        self.sweep(cage, [Vector((x, -wide, 6)), *hoop, Vector((x, wide, 6))], .17)
        for s in (-1, 1):
            self.sweep(cage, [Vector((a, s * y, self.car.skin(a, y) - .55)) for a, y in ((x + (front - x) * i / 24, inner + .9 * i / 24) for i in range(25))], .17)
            self.sweep(cage, [Vector((x, s * (wide - 1), 10.6 + dz)), Vector((x, s * (1 - wide), 6.5))], .14)
        self.add('roll cage', cage, self.steel, mirror=False)

    def projector(self, centre, axis, size):
        """A modern lamp: a dark glass ball in a bright ring."""
        self.turned('lamp barrel', [(size * 1.32, -.5), (size * 1.32, .02), (size * 1.2, .06), (size * 1.02, -.04), (size, -.3)], centre, axis, self.smoke)
        self.turned('lamp ring', [(size * 1.03, -.02), (size * 1.03, .03), (size * .96, .03), (size * .96, -.02)], centre, axis, self.halo)
        dome = [(size * .95 * math.cos(a), size * .55 * math.sin(a) - .04) for a in (math.pi / 2 * k / 10 for k in range(10))]
        self.turned('lamp lens', [*dome, (.001, size * .55 - .04)], centre, axis, self.bulb)

    def headlamp(self, x, y, z, size, light, rim=None):
        """An old-fashioned round lamp that faces forwards: a bright bowl and a bulb behind ribbed glass."""
        centre, ahead = self.flat(x)(y, z), Vector((1, 0, 0))
        self.turned('lamp rim', [(size * 1.2, -.4), (size * 1.2, .06), (size * 1.14, .13), (size * 1.04, .13), (size, .04), (size, -.05)], centre, ahead, rim or self.chrome, 56)
        self.turned('lamp bowl', [(size, .02), (size * .9, -.14), (size * .66, -.3), (size * .3, -.4), (.001, -.42)], centre, ahead, self.chrome, 56)
        ball = [(size * .36 * math.cos(a), size * .36 * math.sin(a) - .28) for a in (math.pi / 2 * k / 8 for k in range(8))]
        self.turned('lamp bulb', [(size * .36, -.4), *ball, (.001, size * .36 - .28)], centre, ahead, light, 32)
        self.turned('lamp glass', [(size * math.cos(a), .02 + size * .2 * math.sin(a)) for a in (math.pi / 2 * k / 8 for k in range(8))] + [(.001, .02 + size * .2)], centre, ahead, self.cover, 56)
        ribs = bmesh.new()
        for k in range(-4, 5):
            off = k * size / 5
            tall = math.sqrt(size ** 2 - off ** 2) * .94
            self.sweep(ribs, [centre + Vector((.02 + size * .2 * math.sqrt(max(0, 1 - (off ** 2 + h ** 2) / size ** 2)), off, h)) for h in (tall * i / 6 for i in range(-6, 7))], .012, sides=5)
        self.add('lamp ribs', ribs, self.cover)

    def facing(self, x, y, ahead):
        """Which way a lamp set in a wing looks: away from the body, and further forwards with more `ahead`."""
        return ((self.top(x, y, 1) - self.top(x, y)).normalized() + Vector((ahead, 0, 0))).normalized()

    def pod(self, outline, lenses, guides=(), glow=None, bowl=None, place=None):
        """A lamp set in a wing behind a clear cover, seen from above: `lenses` as (x, y, size), `guides` as bright lines."""
        place = place or self.top
        self.well('lamp', outline, place, .75, bowl or self.gloss)
        self.edge('lamp seal', outline, place, .06, self.ink)
        self.plate('lamp cover', outline, place, self.cover, .015, .2)
        for x, y, size in lenses:
            self.projector(self.top(x, y, -.4), self.facing(x, y, .8), size)
        for guide in guides:
            self.edge('light guide', guide, place, .075, glow, -.14, False)

    def socket(self, x, y, size, ahead=.35):
        """The hole to cut, seen from above, for a `lantern`."""
        turn = Vector((0, 0, 1)).rotation_difference(self.facing(x, y, ahead))
        ring = (turn @ Vector((math.cos(a), math.sin(a), 0)) * size * 1.08 for a in (math.tau * k / 40 for k in range(40)))
        return [(x + q.x, y + q.y) for q in ring]

    def lantern(self, x, y, size, light, rim=None, ahead=.35):
        """A round lamp in the end of a wing, under a domed glass."""
        centre, out = self.top(x, y), self.facing(x, y, ahead)
        self.turned('lamp rim', [(size * 1.16, -.9), (size * 1.16, .06), (size * 1.1, .13), (size * 1.0, .12), (size * .97, .02), (size * .97, -.1)], centre, out, rim or self.chrome, 64)
        self.turned('lamp bowl', [(size, 0), (size * .92, -.2), (size * .7, -.42), (size * .34, -.55), (.001, -.58)], centre, out, self.chrome, 64)
        self.projector(centre - out * .3, out, size * .42)
        self.turned('lamp halo', [(size * .86, -.16), (size * .86, -.06), (size * .78, -.06), (size * .78, -.2)], centre, out, light, 64)
        self.turned('lamp glass', [(size * math.cos(a), .04 + size * .3 * math.sin(a)) for a in (math.pi / 2 * k / 8 for k in range(8))] + [(.001, .04 + size * .3)], centre, out, self.cover, 64)

    def scoop(self, name, outline, lines, place, mat=None, thick=.09):
        """An opening with a few thin blades across it."""
        self.well(name, outline, place, .6, self.black)
        self.edge(name + ' edge', outline, place, .06, self.ink)
        for q in lines:
            self.edge(name + ' blade', q, place, thick, mat or self.gloss, -.12, False)

    def grille(self, name, outline, place, cell=.19, frame=None, depth=.7, thick=.06):
        """An opening filled with honeycomb, in a frame. An outline that starts at the middle of the car is left open there."""
        self.well(name, outline, place, depth, self.black)
        self.mesh(name + ' mesh', outline, place, cell, cell * .15, self.wire, -.28)
        middle = [q for q in outline if abs(q[0]) < 1e-6]
        ring = outline[1:] + outline[:1] if middle else outline
        self.edge(name + ' frame', ring, place, thick, frame or self.ink, .01, not middle)

    def badge(self, place, z, mat, high=.7):
        """Ledge GP's two slanted bars."""
        for y in (-.13, .1):
            self.plate('badge', [(y - .13, z), (y - .01, z), (y + .13, z + high), (y + .01, z + high)], place, mat, .04, .1, mirror=False)

    def rods(self, y, top, x=17.7):
        rods = bmesh.new()
        self.sweep(rods, [Vector((x, y, 1.5)), top], .06)
        self.add('splitter rods', rods, self.steel)

    def soften(self, *names):
        """Rounds the edges of plain parts such as a wing. A name can carry the width of its edge."""
        for name, width in names:
            ob = self.things[name]
            m = ob.modifiers.new('Edge', 'BEVEL')
            m.width, m.segments, m.limit_method = width * SCALE, 3, 'ANGLE'
            ob.modifiers.new('Normals', 'WEIGHTED_NORMAL')
            ob.data.polygons.foreach_set('use_smooth', [True] * len(ob.data.polygons))

    def done(self):
        """Black undersides to the mirrors, and the weave on whatever is carbon."""
        mirrors = self.things['Mirrors']
        mirrors.data.materials.append(self.gloss)
        middle = sum(v.co.z for v in mirrors.data.vertices) / len(mirrors.data.vertices)
        for f in mirrors.data.polygons:
            f.material_index = int(f.center.z < middle - .005)
        mirrors.modifiers.new('Smooth', 'SUBSURF').render_levels = 2
        for ob in self.col.objects:
            if any(m and m.name.startswith('Carbon') for m in ob.data.materials):
                sculpt.lay_weave(ob)


class Game(Show):
    """The same car for the track, where it is about 50 pixels long. Nothing is cut open: what lies in an opening is stacked
    on the body in thin layers, round parts have few sides, and what could not be seen is left out."""
    builder = sculpt.Builder
    unseen = ('lamp ribs', 'indicator ribs', 'splitter rods', 'flap rod', 'pipe slots', 'skid bolt', 'skid slot', 'window seal',
              'tab bar', 'light guide back', 'pin', 'vent edge')

    def looks(self):
        mats = {m.name: m for m in bpy.data.materials}
        self.chrome = self.steel = mats['Metal']
        self.black, self.wire = mats['Gap'], mats['Mesh']
        self.gloss = self.smoke = self.bulb = self.ink
        self.halo = mats['Lamp']
        self.cover = self.glass = self.pane = self.cloth = None

    def light(self, name, colour, strength):
        mat = kit.material(name.capitalize(), colour, .3)
        b = principled(mat)
        b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (*(c * .5 for c in colour), 1), 1
        return mat

    @staticmethod
    def layer(lift):
        return .06 if lift < -.4 else .15 if lift < -.06 else .18 + lift

    def front(self, y, z, lift=0.):
        return super().front(y, z, self.layer(lift))

    def top(self, x, y, lift=0.):
        return super().top(x, y, self.layer(lift) - .05)

    def side(self, x, z, lift=0.):
        """Also finds the car's flank above its shoulder."""
        y = sculpt.smooth(self.car.outline, x)
        if z > sculpt.smooth(self.car.waist, x):
            low, high = 0, y
            for _ in range(14):
                y = (low + high) / 2
                low, high = (y, high) if self.car.skin(x, y) >= z else (low, y)
        return Vector((x, y + self.layer(lift) - .05, z))

    def flat(self, x):
        return lambda y, z, lift=0.: Vector((x + self.layer(lift), y, z))

    def add(self, name, bm, mat, mirror=True, bevel=0., sharp=35):
        if name in self.unseen or mat is None:
            return bm.free()
        return super().add(name, bm, mat, mirror, bevel, sharp)

    @staticmethod
    def path(points, step=.12, closed=False):
        return Parts.path(points, max(step, .7), closed)

    @staticmethod
    def sweep(bm, points, radius, closed=False, sides=8):
        if sides == 5:      # the wires of a grille: flat strips that face forwards
            across = (points[-1] - points[0]).cross(Vector((1, 0, 0))).normalized() * radius
            bm.faces.new([bm.verts.new(q) for q in (points[0] - across, points[-1] - across, points[-1] + across, points[0] + across)])
        else:
            Parts.sweep(bm, points, radius * 1.15, closed, 6 if sides > 10 else 4)

    def plate(self, name, outline, place, mat, lift=0., cell=.3, mirror=True):
        return super().plate(name, outline, place, mat, lift, max(cell, .6), mirror)

    def well(self, name, outline, place, depth, mat, floor=None):
        self.plate(name + ' floor', outline, place, floor or mat, -depth)

    def mesh(self, name, outline, place, size, radius, mat, lift):
        super().mesh(name, outline, place, size * 2.4, radius * 1.6, mat, lift)

    def turned(self, name, profile, centre, axis, mat, steps=40, mirror=True):
        super().turned(name, [(r, h if h > 0 else h * .1) for r, h in profile], centre, axis, mat, 14, mirror)

    def between(self, name, low, high, place, mat, lift=0., steps=14, rows=5, mirror=True):
        super().between(name, low, high, place, mat, lift, steps, rows, mirror)

    def line(self, name, points, place, width=.12):
        """A thin dark line that lies on the body."""
        bm = bmesh.new()
        points = self.path(points, .7)
        rows = []
        for i, q in enumerate(points):
            along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            across = Vector((-along.y, along.x)) * width / 2
            rows.append([bm.verts.new(place(*(q + across * s), -.09)) for s in (-1, 1)])
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[0], b[0], b[1], a[1]))
        self.add(name, bm, self.black)

    def open(self, front=(), side=(), top=(), lines=(), doors=(), also=()):
        self.cuts = self
        for q in lines:
            self.line('panel line', q, self.top)
        for q in doors:
            self.line('door line', q, self.side)

    def shadow(self, outline, place):
        self.plate('shadow', outline, place, self.black, .1)

    @staticmethod
    def cut(mat, lined=True):
        return mat

    def vent(self, outline, xs, y0, y1, mat):
        self.well('vent', outline, self.top, .5, self.black)
        for x in xs[::2] if len(xs) > 4 else xs:
            self.plate('vent blade', [(x - .1, y0), (x - .1, y1), (x + .1, y1), (x + .1, y0)], self.top, self.wire if mat is self.ink else mat, -.1)

    def projector(self, centre, axis, size):
        self.turned('lamp ring', [(size * 1.15, 0), (size * 1.15, .06), (size * .8, .06), (size * .8, 0)], centre, axis, self.halo)
        self.turned('lamp lens', [(size * .8, .03), (size * .5, .1), (.001, .13)], centre, axis, self.bulb)

    def headlamp(self, x, y, z, size, light, rim=None):
        centre, ahead = self.flat(x)(y, z), Vector((1, 0, 0))
        self.turned('lamp rim', [(size * 1.2, 0), (size * 1.2, .1), (size * .95, .1), (size * .95, 0)], centre, ahead, rim or self.chrome)
        self.turned('lamp glass', [(size * .95, .07), (size * .5, .12), (.001, .14)], centre, ahead, light)

    def facing(self, x, y, ahead):
        return super().facing(x, y, 0)

    def lantern(self, x, y, size, light, rim=None, ahead=.35):
        centre, out = self.top(x, y), self.facing(x, y, 0)
        self.turned('lamp rim', [(size * 1.2, -.2), (size * 1.2, .16), (size, .2), (size * .95, .1)], centre, out, rim or self.chrome)
        self.turned('lamp bowl', [(size, .14), (.001, .16)], centre, out, self.gloss)
        self.turned('lamp halo', [(size * .85, .17), (size * .62, .19)], centre, out, light)
        self.turned('lamp lens', [(size * .42, .17), (size * .3, .22), (.001, .25)], centre, out, self.halo)

    def cabin(self, *args, **kwargs):
        """The windows are dark glass in the game."""

    def soften(self, *names):
        """Too fine to see."""

    def done(self):
        mirrors = self.things['Mirrors']
        mirrors.data.materials.append(self.ink)
        middle = sum(v.co.z for v in mirrors.data.vertices) / len(mirrors.data.vertices)
        for f in mirrors.data.polygons:
            f.material_index = int(f.center.z < middle - .005)
        show_wheels.fit(self.col, self.col.name.lower(), light=True)
