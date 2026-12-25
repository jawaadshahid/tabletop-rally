"""Detailed wheels for the main menu's pictures of the cars (make_showroom.py). The wheels in each car's own .blend are a
few flat shapes, as in a race they are a few pixels across. These take their place in the pictures: treaded tyres,
deep rims with shaped spokes, wheel nuts, and drilled brake discs with calipers. The cars race on `light` ones of the same design.

A wheel is made with its axle along Y and its outer face towards +Y, then turned to face out of the car.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

FONT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'src', 'assets', 'garage', 'font', 'archivo-italic.woff2')
RIM = .283        # Radius of the rim's outer lip. The tyre's comes from the car.
TAU = math.tau

# How each car's wheels look: pairs of spokes, how far the two of a pair spread at the rim (0 for a single spoke), the
# spokes' half width, how far the hub sits behind the lip, the colour and roughness of the metal, and of the caliper.
PLAIN = dict(spokes=5, spread=.16, half=.017, dish=.035, metal=(.62, .64, .67), rough=.24, caliper=(.8, .02, .015))
STYLES = {
    'coupe': dict(spokes=5, spread=.2, half=.015, dish=.045, metal=(.68, .69, .72), rough=.2, caliper=(.9, .5, .02)),
    'hyper': dict(spokes=10, spread=0, half=.015, dish=.045, metal=(.13, .13, .14), rough=.22, caliper=(.02, .25, .9)),
    'endurance': dict(spokes=6, spread=0, half=.034, dish=.05, metal=(.72, .46, .16), rough=.22, caliper=(.9, .28, .01)),
    'wedge': dict(spokes=10, spread=.1, half=.011, dish=.05, metal=(.6, .61, .63), rough=.22, caliper=(.02, .06, .5)),
    'stealth': dict(spokes=5, spread=.13, half=.02, dish=.04, metal=(.09, .09, .1), rough=.3, caliper=(.85, .02, .02)),
    'classic': dict(spokes=5, spread=0, half=.042, dish=.05, metal=(.74, .74, .75), rough=.14, caliper=(.02, .02, .022)),
    'speedster': dict(spokes=7, spread=0, half=.024, dish=.045, metal=(.66, .67, .7), rough=.18, caliper=(.95, .35, .02)),
    'fin': dict(spokes=9, spread=.08, half=.012, dish=.035, metal=(.16, .16, .17), rough=.22, caliper=(.85, .02, .02)),
    'dome': dict(spokes=5, spread=.19, half=.016, dish=.045, metal=(.62, .64, .67), rough=.2, caliper=(.95, .5, .03)),
    'widebody': dict(spokes=7, spread=.13, half=.014, dish=.05, metal=(.2, .19, .17), rough=.25, caliper=(1, .55, 0)),
    'muscle': dict(spokes=5, spread=0, half=.036, dish=.05, metal=(.7, .71, .73), rough=.12, caliper=(.02, .02, .022)),
    'rally': dict(spokes=8, spread=0, half=.02, dish=.03, metal=(.16, .16, .17), rough=.3, caliper=(.85, .1, .01)),
    'truck': dict(spokes=6, spread=.1, half=.02, dish=.03, metal=(.6, .61, .63), rough=.3, caliper=(.65, .02, .01)),
}


def material(name, colour, rough, metal=0., coat=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    return m


def lathe(profile, steps, radius=lambda r, row, step: r):
    """Spins a list of (radius, y) round the axle. `radius` can move a point in or out, for tread."""
    bm = bmesh.new()
    rings = [[bm.verts.new((radius(r, k, i) * math.cos(TAU * i / steps), y, radius(r, k, i) * math.sin(TAU * i / steps)))
              for i in range(steps)] for k, (r, y) in enumerate(profile)]
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            bm.faces.new((a[i], a[(i + 1) % steps], b[(i + 1) % steps], b[i]))
    return bm


def cylinder(bm, x, y, z, radius, depth, sides=20):
    turn = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=radius, radius2=radius, depth=depth, matrix=turn)


def tyre(outer, width):
    """Three grooves run round the tread, and slots cut its shoulders into blocks."""
    half = width / 2
    side = [(RIM - .012, half - .028), (RIM + .004, half - .012), (RIM + .012, half - .002), (RIM + .022, half),
            (outer - .034, half - .001), (outer - .02, half - .006), (outer - .009, half - .015)]
    tread, blocks = [(outer - .002, half - .028)], {len(side) - 1, len(side)}
    edge = half - .045
    tread += [(outer, edge)]
    blocks.add(len(side) + 1)
    for middle in (edge - .012, 0, -edge + .012):
        tread += [(outer, middle + .007), (outer - .012, middle + .005), (outer - .012, middle - .005), (outer, middle - .007)]
    tread += [(outer, -edge), (outer - .002, -half + .028)]
    profile = side + tread + [(r, -y) for r, y in reversed(side)]
    count = len(profile)
    cut = blocks | {count - 1 - k for k in blocks}
    return lathe(profile, 288, lambda r, row, step: r - (.007 if row in cut and step % 6 == 0 else 0))


def rim(half):
    """The barrel, from the lip down to the back of the wheel."""
    lip = half - .006
    return lathe([(RIM - .004, lip - .02), (RIM + .003, lip - .004), (RIM, lip), (RIM - .008, lip + .001), (RIM - .014, lip - .003),
                  (RIM - .018, lip - .014), (RIM - .03, lip - .02), (RIM - .034, lip - .03), (RIM - .036, lip - .07), (RIM - .028, -half + .02)], 160)


def spokes(style, half, steps=8):
    """Each is a bar with a raised ridge down its middle, from the hub out to the barrel, thinner and further out as it goes."""
    bm = bmesh.new()
    lip, start, end = half - .006, .05, RIM - .027
    ways = (-1, 1) if style['spread'] else (0,)
    for k in range(style['spokes']):
        for way in ways:
            rows = []
            for i in range(steps + 1):
                t = i / steps
                r = start + (end - start) * t
                angle = TAU * k / style['spokes'] + math.pi / 2 + way * style['spread'] * (.45 + .55 * t)
                y = lip - .02 - style['dish'] * (1 - t) ** 1.7
                wide = style['half'] * (1.12 - .3 * math.sin(math.pi * min(1, t * 1.05)) + .25 * max(0, t - .8))
                out, across = Vector((math.cos(angle), 0, math.sin(angle))), Vector((-math.sin(angle), 0, math.cos(angle)))
                section = [(-wide, -.03), (-wide, -.005), (-wide * .62, 0), (0, .003), (wide * .62, 0), (wide, -.005), (wide, -.03)]
                rows.append([bm.verts.new(out * r + across * a + Vector((0, y + b, 0))) for a, b in section])
            for a, b in zip(rows, rows[1:]):
                for i in range(7):
                    bm.faces.new((a[i], b[i], b[(i + 1) % 7], a[(i + 1) % 7]))
            for row in (rows[0], rows[-1]):
                bm.faces.new(row)
    return bm


def lettering(half):
    """LEDGE GP, twice round the tyre's wall."""
    curve = bpy.data.curves.new('Tyre lettering', 'FONT')
    curve.body = 'LEDGE GP'
    curve.size, curve.extrude, curve.align_x, curve.align_y = .046, .0009, 'CENTER', 'CENTER'
    curve.space_character = 1.12
    try:
        curve.font = bpy.data.fonts.load(FONT)
    except RuntimeError:
        print('Lettering uses the plain font: this Blender cannot read', FONT)
    holder = bpy.data.objects.new('Lettering', curve)
    bpy.context.scene.collection.objects.link(holder)
    bpy.context.view_layer.update()
    flat = bpy.data.meshes.new_from_object(holder.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(holder)
    bm = bmesh.new()
    middle = RIM + .036
    for base in (0, math.pi):
        first = len(bm.verts)
        bm.from_mesh(flat)
        bm.verts.ensure_lookup_table()
        for v in bm.verts[first:]:
            # Seen from outside the wheel, x runs to the left, so the words are laid the other way round.
            angle, r, lift = base + math.pi / 2 + v.co.x / middle, middle + v.co.y, v.co.z
            v.co = (r * math.cos(angle), half + lift, r * math.sin(angle))
    return bm


def parts(style, outer, width):
    """Yields each part of one wheel: a name, its shape and its material."""
    half = width / 2
    metal = material('Show rim', style['metal'], style['rough'], 1)
    steel = material('Show disc', (.42, .42, .43), .3, 1)
    dark = material('Show dark', (.012, .012, .014), .5)
    yield 'tyre', tyre(outer, width), material('Show tyre', (.014, .014, .015), .62)
    yield 'lettering', lettering(half), material('Show lettering', (.86, .8, .66), .6)
    yield 'barrel', rim(half), metal
    yield 'spokes', spokes(style, half), metal
    lip = half - .006
    hub = lip - .02 - style['dish']
    yield 'hub', lathe([(.001, hub + .009), (.026, hub + .009), (.029, hub + .006), (.03, hub + .001), (.056, hub - .001), (.066, hub - .006), (.068, hub - .035)], 72), metal
    nuts, holes = bmesh.new(), bmesh.new()
    for k in range(5):
        a = TAU * (k + .5) / 5 + math.pi / 2
        cylinder(holes, .045 * math.cos(a), hub - .003, .045 * math.sin(a), .0088, .008)
        cylinder(nuts, .045 * math.cos(a), hub + .001, .045 * math.sin(a), .0062, .009, 6)
    yield 'nut wells', holes, dark
    yield 'nuts', nuts, steel
    cap = bmesh.new()
    cylinder(cap, 0, hub + .0085, 0, .0215, .004, 48)
    yield 'cap', cap, dark
    disc = hub - .062
    yield 'disc', lathe([(.06, disc + .02), (.09, disc + .02), (.095, disc + .004), (.205, disc + .004), (.208, disc), (.208, disc - .016), (.09, disc - .016)], 128), steel
    drilled = bmesh.new()
    for k in range(20):
        for i, r in enumerate((.118, .147, .178)):
            a = TAU * (k + i * .33) / 20
            cylinder(drilled, r * math.cos(a), disc + .004, r * math.sin(a), .0052, .0012, 14)
    yield 'drilling', drilled, dark
    yield 'back', lathe([(.001, disc - .03), (RIM - .034, disc - .03)], 64), dark


def caliper(style, half, forward, steps=14):
    """Clasps the disc on the side of the wheel away from the car's nose or tail, so it does not turn with the spokes."""
    face = half - .026 - style['dish'] - .062
    profile = [(.125, face - .02), (.125, face + .026), (.135, face + .034), (.2, face + .034), (.216, face + .026), (.216, face - .02)]
    bm = bmesh.new()
    rows = []
    for i in range(steps + 1):
        a = (0 if forward else math.pi) + (i / steps - .5) * .95
        pinch = .006 if i in (0, steps) else 0
        rows.append([bm.verts.new(((r - pinch) * math.cos(a), y - pinch, (r - pinch) * math.sin(a))) for r, y in profile])
    for a, b in zip(rows, rows[1:]):
        for i in range(6):
            bm.faces.new((a[i], a[(i + 1) % 6], b[(i + 1) % 6], b[i]))
    for row in (rows[0], rows[-1]):
        bm.faces.new(row)
    return bm


def light_parts(style, outer, width):
    """The same wheel for a car that races: few sides, no tread, and spokes thick enough to see."""
    half = width / 2
    metal, dark, rubber = (bpy.data.materials[n] for n in ('Rim', 'Gap', 'Tyre'))
    b = next(n for n in metal.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value = (*style['metal'], 1), style['rough']
    lip = half - .006
    hub = lip - .02 - style['dish']
    yield 'tyre', lathe([(RIM - .02, half - .03), (RIM + .012, half), (outer - .03, half), (outer, half - .035), (outer, .035 - half), (outer - .03, -half)], 32), rubber
    yield 'rim', lathe([(RIM + .012, lip - .004), (RIM + .008, lip + .007), (RIM - .018, lip + .003), (RIM - .034, lip - .05)], 28), metal
    yield 'spokes', spokes({**style, 'half': style['half'] * 1.45}, half, 2), metal
    yield 'hub', lathe([(.001, hub + .012), (.05, hub + .008), (.062, hub - .02)], 12), metal
    yield 'back', lathe([(.001, hub - .055), (RIM - .03, hub - .055)], 20), dark


def fit(car, name, light=False):
    """Swaps the wheels of a car's collection for detailed ones, in the same places and of the same size."""
    style = {**PLAIN, **STYLES.get(name, {})}
    made = None
    for old in [o for o in car.objects if o.name.startswith('Tyre.')]:
        points = [old.matrix_world @ v.co for v in old.data.vertices]
        low, high = (Vector(f(p[k] for p in points) for k in range(3)) for f in (min, max))
        centre, size = (low + high) / 2, high - low
        side = 1 if centre.y > 0 else -1
        if made is None:
            made = [(label, bm, m) for label, bm, m in (light_parts if light else parts)(style, size.x / 2, size.y)]
            paint = material('Show caliper', style['caliper'], .3, 0, 1)
        # Turning by half a circle, not mirroring, keeps the lettering the right way round.
        place = Matrix.Translation(centre) @ Matrix.Rotation(0 if side > 0 else math.pi, 4, 'Z')
        for label, bm, m in [*made, ('caliper', caliper(style, size.y / 2, (centre.x < 0) == (side > 0), 3 if light else 14), paint)]:
            mesh = bpy.data.meshes.new('Show ' + label)
            shape = bm.copy()
            bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
            shape.to_mesh(mesh)
            shape.free()
            mesh.materials.append(m)
            mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
            mesh.set_sharp_from_angle(angle=math.radians(32))
            thing = bpy.data.objects.new('Show ' + label, mesh)
            thing.matrix_world = place
            car.objects.link(thing)
    for old in [o for o in car.objects if o.name.split('.')[0] in ('Tyre', 'Wheel', 'Rim', 'Hub')]:
        bpy.data.objects.remove(old)
