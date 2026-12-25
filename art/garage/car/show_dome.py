"""High Roller for the main menu's picture. build_dome.py makes the car as usual, on a finer mesh, and this swaps its flat
lamps, grille, vents and windows for modelled ones. The game's own model does not change. show_parts.py has the tools.
"""
import math

import bmesh
import bpy
from mathutils import Vector

import build_dome as car
from sculpt import lay_weave, rounded
from show_parts import Cuts, FineBuilder, Parts, clear, glossy


class Builder(FineBuilder):
    skip = ('Lamp housings', 'Lamp outlines', 'Bumper', 'Grille', 'Grille slats', 'Lower intake', 'Corner intakes', 'Corner slats',
            'Corner stripe', 'Panel lines', 'Dome creases', 'Wing slits', 'Door lines', 'Door handles', 'Dashboard', 'Wipers')


def soft(points, cut=.12):
    """Takes the points off an outline's corners."""
    out = []
    points = [Vector(p) for p in points]
    for a, b, c in zip(points[-1:] + points[:-1], points, points[1:] + points[:1]):
        i, o = b + (a - b).normalized() * cut, b + (c - b).normalized() * cut
        out += [i.lerp(b, t).lerp(b.lerp(o, t), t) for t in (0, .25, .5, .75, 1)]
    return [(p.x, p.y) for p in out]


LAMP = soft([(4.5, 4.95), (4.7, 5.9), (6.5, 6.3), (8.5, 6.95), (8.95, 5.8), (8.4, 4.8), (6.2, 4.6)], .16)
GRILLE = soft([(.42, 4.0), (.42, 6.3), (2.8, 6.3), (3.9, 6.05), (4.15, 5.4), (3.6, 4.3), (2.9, 3.95)], .2)
INTAKE = [(-1, 2.72), (-1, 3.6), (4.5, 3.6), (5.2, 3.15), (4.7, 2.72)]          # crosses the middle
CORNER = soft([(6.3, 2.65), (6.7, 3.5), (9.0, 3.7), (9.0, 2.6)], .14)
VENT = soft([(8.3, 1.3), (10.8, 1.1), (10.5, 2.9), (8.6, 3.2)], .14)
HANDLE = soft([(-4.0, 5.05), (-4.0, 5.65), (-2.3, 5.65), (-2.3, 5.05)], .2)
# As in build_dome.py, a little larger than its glass.
SCREEN = [(-.75, 0), (-.8, 2.9), (-1.05, 5.0), (1.6, 5.6), (3.85, 6.2), (4.7, 5.0), (5.28, 2.7), (5.48, 0)]
REAR = [(-9.62, 0), (-9.8, 4.5), (-10.2, 4.8), (-14.0, 5.1), (-14.6, 4.8), (-14.9, 2.9), (-15, 0)]
SIDES = [[(3.0, 7.5), (1.2, 7.1), (-3.4, 6.55), (-3.4, 6.95), (0, 7.2)], [(-3.9, 6.9), (-3.9, 6.5), (-9.2, 6.28), (-10.4, 6.4), (-9.2, 6.56)]]


def both(half):
    """An outline from the middle of the car, carried a little past it so that no edge runs down the middle."""
    return [(half[0][0], -1), *half, (half[-1][0], -1)]


def build(col):
    car.Builder = Builder
    car.build_car(col)
    paint, ink, carbon, amber, cream = (bpy.data.materials[n] for n in ('Paint', 'Black trim', 'Carbon', 'Gold stripe', 'Cream stripe'))
    things = {o.name.split('.')[0]: o for o in col.objects}
    p = Parts(car.Dome(), col)
    front, top = p.front, p.top

    # The weave is drawn for the game's distance: finer here.
    tree = carbon.node_tree
    texture = next(n for n in tree.nodes if n.type == 'TEX_IMAGE')
    spots, scale = tree.nodes.new('ShaderNodeUVMap'), tree.nodes.new('ShaderNodeMapping')
    scale.inputs['Scale'].default_value = (3, 3, 3)
    tree.links.new(spots.outputs[0], scale.inputs[0])
    tree.links.new(scale.outputs[0], texture.inputs[0])
    # The bumper was a painted sheet over the body's carbon sill.
    for f in things['Body'].data.polygons:
        if f.center.x > 1.45:
            f.material_index = 0

    line = .075
    ring = [(-6.1 + .6 * math.cos(a), 5.3 + .6 * math.sin(a)) for a in (math.tau * k / 40 for k in range(41))]
    cuts = Cuts(
        front=([LAMP, GRILLE, INTAKE, CORNER], [([(3.72, 4.45), (4.6, 4.36), (6.0, 4.32), (9.9, 4.45)], line)]),
        side=([HANDLE], [([(5.1, 8.5), (4.75, 7), (4.6, 5), (4.65, 3.1), (4.4, 2.85), (-4.1, 2.85), (-4.5, 3.1), (-4.9, 4.6), (-4.6, 6), (-3.9, 7.4)], line),
                         (ring, line * .8)]),
        top=([both(SCREEN), both(REAR), VENT, *SIDES],
             [([(15.35, -1), (15.35, 0), (15.2, 2.4), (14.75, 4.0), (13.9, 4.85), (12.5, 5.2), (9, 5.5), (6.3, 5.9)], line)]))
    for name in ('Body', 'Window surround', 'Window seals'):
        slots = things[name].data.materials
        for i, mat in enumerate(slots):
            slots[i] = cuts.cut(mat)

    chrome = glossy('chrome', (.8, .81, .83), .08, 1)
    smoke = glossy('smoked chrome', (.13, .135, .145), .18, 1)
    black = glossy('black', (.006, .006, .007), .6)
    gloss = glossy('gloss black', (.012, .012, .014), .12, 0, 1)
    bulb = glossy('lamp lens', (.02, .025, .035), .03, 0, 1)
    glow = glossy('light guide', (.72, 1, .06), .3, glow=2.2)
    halo = glossy('lamp ring', (1, .93, .78), .3, glow=1.6)
    wire = glossy('grille wire', (.05, .052, .057), .3, .8)
    steel = glossy('cage', (.75, .72, .64), .35)
    cloth = glossy('seat', (.11, .115, .125), .8)
    cover, glass = clear('lamp cover', (.93, .95, .96)), clear('glass', (.68, .72, .72))
    for name in ('Windscreen', 'Rear glass', 'Side glass'):
        things[name].data.materials[0] = glass

    # Lamps: a black bowl with ribs, two lenses in bright rings, the yellow light guides, and a clear cover over it all.
    p.well('lamp', LAMP, front, .75, gloss)
    p.edge('lamp seal', LAMP, front, .055, ink, -.01)
    p.plate('lamp cover', LAMP, front, cover, .015, .2)
    ribs = bmesh.new()
    for k in range(7):
        z = 4.95 + .17 * k
        p.sweep(ribs, [front(y, z + (y - 5) * .12, -.68) for y in (4.95 + .2 * i for i in range(17))], .025, sides=5)
    p.add('lamp ribs', ribs, smoke)
    for y, z, size in ((5.93, 5.5, .43), (7.72, 5.78, .45)):
        centre = front(y, z, -.42)
        axis = (front(y, z, 1) - front(y, z)) + Vector((.8, 0, 0))
        p.turned('lamp barrel', [(size * 1.32, -.5), (size * 1.32, .02), (size * 1.2, .06), (size * 1.02, -.04), (size, -.3)], centre, axis, smoke)
        p.turned('lamp ring', [(size * 1.03, -.02), (size * 1.03, .03), (size * .96, .03), (size * .96, -.02)], centre, axis, halo)
        dome = [(size * .95 * math.cos(a), size * .55 * math.sin(a) - .04) for a in (math.pi / 2 * k / 10 for k in range(10))]
        p.turned('lamp lens', [*dome, (.001, size * .55 - .04)], centre, axis, bulb)
    for guide in ([(5.02, 5.85), (5.22, 5.02), (6.42, 4.88), (6.8, 5.8)], [(7.0, 5.95), (7.1, 5.08), (8.2, 5.12), (8.62, 6.1), (8.4, 6.6)]):
        p.edge('light guide', guide, front, .058, glow, -.14, False)
        p.edge('light guide back', guide, front, .1, gloss, -.24, False)

    # The grille and the intakes: honeycomb behind a dark metal frame, with nothing but black further in.
    for name, outline, size in (('grille', GRILLE, .2), ('corner', CORNER, .16)):
        p.well(name, outline, front, .8, black)
        p.mesh(name + ' mesh', outline, front, size, .03, wire, -.28)
        p.edge(name + ' frame', outline, front, .085 if name == 'grille' else .05, smoke if name == 'grille' else ink, .02)
    middle = [(0, 2.72), (0, 3.6), (4.5, 3.6), (5.2, 3.15), (4.7, 2.72)]
    p.well('intake', middle, front, .8, black)
    p.mesh('intake mesh', middle, front, .16, .028, wire, -.3)
    p.edge('intake frame', middle[1:] + middle[:1], front, .05, ink, .01, False)
    p.edge('tab bar', [(0, 3.07), (2.5, 3.07)], front, .07, smoke, -.12, False)
    for z in (2.95, 3.28):
        p.edge('corner blade', [(6.6, z), (8.95, z + .1)], front, .06, gloss, -.06, False)
    # Ledge GP's two bars between the halves of the grille.
    for y in (-.13, .1):
        p.plate('badge', [(y - .13, 4.75), (y - .01, 4.75), (y + .13, 5.45), (y + .01, 5.45)], front, amber, .04, .1, mirror=False)
    for i, mat in enumerate((cream, amber, cream)):
        y = 8.6 - 1.05 * i
        p.plate('corner stripe', [(y - .75, 3.86), (y - .1, 4.22), (y + .85, 4.24), (y + .3, 3.9)], front, mat, .05, .12)

    # Bonnet: vents with paint-coloured blades, and pins.
    p.well('vent', VENT, top, .5, black)
    p.edge('vent edge', VENT, top, .03, ink)
    blades = bmesh.new()
    for k in range(4):
        x = 8.95 + .5 * k
        rows = [[blades.verts.new(top(x + dx, 1.3 + 1.62 * i / 8, lift)) for i in range(9)] for dx, lift in ((.2, .02), (-.22, -.25), (-.24, -.31), (.2, -.05))]
        for a, b in zip(rows, rows[1:] + rows[:1]):
            for i in range(8):
                blades.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    p.add('vent blades', blades, paint)
    spot = top(14.35, 2.3)
    up = top(14.35, 2.3, 1) - spot
    p.turned('pin plate', [(.36, -.02), (.36, .03), (.33, .05), (.13, .05), (.1, .02)], spot, up, chrome)
    p.turned('pin', [(.09, 0), (.09, .16), (.06, .2), (.001, .2)], spot, up, smoke, 20)

    # Doors: a handle in a recess. The fuel cap is drawn as a gap.
    def side(x, z, lift=0.):
        return Vector((x, 8.52 + lift, z))
    p.well('handle', HANDLE, side, .3, gloss)
    bar = bmesh.new()
    p.sweep(bar, [side(x, 5.42, .02) for x in (-3.85, -3.2, -2.45)], .1)
    p.add('handle bar', bar, paint)

    # Wipers with an arm and a blade each.
    for name, radius, lift, lines in (('wiper blades', .05, .1, ([(4.9, .6), (3.95, 5.0)], [(4.9, -4.6), (4.3, -.4)])),
                                      ('wiper arms', .07, .17, ([(5.5, .3), (4.4, 2.9)], [(5.4, -4.9), (4.65, -2.6)]))):
        bm = bmesh.new()
        for ends in lines:
            p.sweep(bm, [top(q.x, q.y, lift) for q in p.path(ends, .3)], radius)
        p.add(name, bm, ink, mirror=False)

    # The cabin: a dashboard, two seats with belts, a steering wheel on the right and a roll cage.
    trim = FineBuilder(p.car, col, {'cloth': cloth, 'gloss': gloss, 'amber': amber})
    trim.pads('Dashboard top', 'cloth', [(4.5, 0, 7.0, 1.2, 5.7, .75, 0)])
    trim.pads('Seats', 'cloth', [q for y in (-2.8, 2.8) for q in (
        (-3.0, y, 8.3, .55, 1.65, 2.1, -12), (-3.5, y, 10.3, .4, .85, .6, -12), (-1.2, y, 6.6, 1.8, 1.6, .55, 6),
        (-2.6, y - 1.5, 8.2, .7, .3, 1.5, -12), (-2.6, y + 1.5, 8.2, .7, .3, 1.5, -12))])
    trim.boxes('Belts', 'amber', [(-2.52, -2.4, y + s * .7 - .17, y + s * .7 + .17, 6.8, 10.0, -12) for y in (-2.8, 2.8) for s in (-1, 1)], .02)
    trim.ring('Steering wheel', 'gloss', (2.4, -2.8, 8.35), 1.2, .15, 62)
    cage = bmesh.new()
    hoop = [Vector((-4.3, y, p.car.skin(-4.3, y) - .6)) for y in (-5.7 + 11.4 * i / 40 for i in range(41))]
    p.sweep(cage, [Vector((-4.3, -5.7, 6)), *hoop, Vector((-4.3, 5.7, 6))], .17)
    for s in (-1, 1):
        p.sweep(cage, [Vector((x, s * y, p.car.skin(x, y) - .55)) for x, y in ((-4.3 + 8.4 * i / 24, 4.9 + .9 * i / 24) for i in range(25))], .17)
        p.sweep(cage, [Vector((-4.3, s * 4.7, 10.6)), Vector((-4.3, -s * 4.7, 6.5))], .14)
    p.add('roll cage', cage, steel, mirror=False)

    # Trim: a carbon splitter on two rods, softer edges, and black undersides to the mirrors.
    things['Splitter'].data.materials[0] = carbon
    for name, width in (('Splitter', .1), ('Wing', .12)):
        for kind, label in (('BEVEL', 'Edge'), ('WEIGHTED_NORMAL', 'Normals')):
            m = things[name].modifiers.new(label, kind)
            if kind == 'BEVEL':
                m.width, m.segments, m.limit_method = width * .1, 3, 'ANGLE'
        things[name].data.polygons.foreach_set('use_smooth', [True] * len(things[name].data.polygons))
    rods = bmesh.new()
    p.sweep(rods, [Vector((17.75, 5.55, 2.2)), front(5.55, 3.9, 0)], .06)
    p.add('splitter rods', rods, steel)
    mirrors = things['Mirrors']
    mirrors.data.materials.append(gloss)
    for f in mirrors.data.polygons:
        f.material_index = int(f.center.z < .885)
    mirrors.modifiers.new('Smooth', 'SUBSURF').render_levels = 2

    for ob in col.objects:
        if any(m and m.name.startswith('Carbon') for m in ob.data.materials):
            lay_weave(ob)
