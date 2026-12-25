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
    skip = ('Lamp housings', 'Lamp outlines', 'Bumper', 'Grille', 'Grille slats', 'Lower intake', 'Corner ducts', 'Corner stripe', 'Bonnet slots',
            'Panel lines', 'Door lines', 'Door handles', 'Dashboard', 'Wipers')


def soft(points, cut=.12):
    """Takes the points off an outline's corners."""
    out = []
    points = [Vector(p) for p in points]
    for a, b, c in zip(points[-1:] + points[:-1], points, points[1:] + points[:1]):
        i, o = b + (a - b).normalized() * cut, b + (c - b).normalized() * cut
        out += [i.lerp(b, t).lerp(b.lerp(o, t), t) for t in (0, .25, .5, .75, 1)]
    return [(p.x, p.y) for p in out]


LAMP, GRILLE, DUCT = soft(car.LAMP, .12), soft(car.GRILLE, .3), soft(car.DUCT, .15)
INTAKE = [(-1, 1.75), (-1, 3.75), *car.INTAKE[2:]]          # crosses the middle
VENT = soft([(7.7, 1.2), (9.4, 1.0), (9.2, 3.2), (7.9, 3.5)], .14)
HANDLE = soft([(-3.9, 6.0), (-3.9, 6.6), (-2.2, 6.6), (-2.2, 6.0)], .2)


def within(points, by=.97):
    """Slightly smaller, so that the glass covers the edge of its hole."""
    mx, my = (sum(q[i] for q in points) / len(points) for i in (0, 1))
    return [(mx + (x - mx) * by, my + (y - my) * by) for x, y in points]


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
        if f.center.x > 1.45 or f.center.z > .3:
            f.material_index = 0

    line = .075
    ring = [(-6.4 + .6 * math.cos(a), 6.2 + .6 * math.sin(a)) for a in (math.tau * k / 40 for k in range(41))]
    cuts = Cuts(
        front=([LAMP, GRILLE, INTAKE, DUCT], []),
        side=([HANDLE], [([(5.3, 8.6), (5.15, 7), (4.9, 5), (4.85, 3.1), (4.6, 2.85), (-3.9, 2.85), (-4.4, 3.1), (-4.9, 4.6), (-4.8, 6), (-4.3, 7.4)], line),
                         (ring, line * .8)]),
        top=([within([(x, y) for x, y in car.inset(car.SCREEN, .22)], .985), within(car.inset(car.REAR, .22), .985), VENT, car.SLOT, *map(within, car.SIDES)],
             [([(16.9, -1), *car.BONNET], line)]))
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
        p.sweep(ribs, [front(y, z + (y - 5) * .3, -.68) for y in (5.2 + .2 * i for i in range(19))], .025, sides=5)
    p.add('lamp ribs', ribs, smoke)
    for y, z, size in ((6.35, 5.82, .36), (8.0, 6.3, .38)):
        centre = front(y, z, -.42)
        axis = (front(y, z, 1) - front(y, z)) + Vector((.8, 0, 0))
        p.turned('lamp barrel', [(size * 1.32, -.5), (size * 1.32, .02), (size * 1.2, .06), (size * 1.02, -.04), (size, -.3)], centre, axis, smoke)
        p.turned('lamp ring', [(size * 1.03, -.02), (size * 1.03, .03), (size * .96, .03), (size * .96, -.02)], centre, axis, halo)
        dome = [(size * .95 * math.cos(a), size * .55 * math.sin(a) - .04) for a in (math.pi / 2 * k / 10 for k in range(10))]
        p.turned('lamp lens', [*dome, (.001, size * .55 - .04)], centre, axis, bulb)
    for guide in car.GUIDES:
        p.edge('light guide', guide, front, .058, glow, -.14, False)
        p.edge('light guide back', guide, front, .1, gloss, -.24, False)

    # The grille and the intakes: honeycomb behind a dark metal frame, with nothing but black further in.
    for name, outline, size in (('grille', GRILLE, .2), ('duct', DUCT, .13)):
        p.well(name, outline, front, .8, black)
        p.mesh(name + ' mesh', outline, front, size, .03, wire, -.28)
        p.edge(name + ' frame', outline, front, .085 if name == 'grille' else .05, smoke if name == 'grille' else ink, .02)
    middle = car.INTAKE
    p.well('intake', middle, front, .8, black)
    p.mesh('intake mesh', middle, front, .19, .03, wire, -.35)
    p.edge('intake frame', middle[1:] + middle[:1], front, .05, ink, .01, False)
    p.edge('tab bar', [(0, 3.38), (2.6, 3.38)], front, .07, smoke, -.12, False)
    p.edge('intake blade', [(0, 2.5), (5.3, 2.5)], front, .08, gloss, -.1, False)
    # Ledge GP's two bars between the halves of the grille.
    for y in (-.13, .1):
        p.plate('badge', [(y - .13, 4.75), (y - .01, 4.75), (y + .13, 5.45), (y + .01, 5.45)], front, amber, .04, .1, mirror=False)
    for i, mat in enumerate((cream, amber, cream)):
        # The duct opens through the outer bands.
        bm = bmesh.new()
        rows = [p.path(line, .1) for line in car.FAN[i:i + 2]]
        steps = 60
        grid = [[a.lerp(b, k / 14) for k in range(15)] for a, b in zip(*([row[round(j * (len(row) - 1) / steps)] for j in range(steps + 1)] for row in rows))]
        known = [[bm.verts.new(front(q.x, q.y, .03)) for q in line] for line in grid]
        for j in range(steps):
            for k in range(14):
                bm.faces.new((known[j][k], known[j + 1][k], known[j + 1][k + 1], known[j][k + 1]))
        p.add('corner stripe', bm, cuts.cut(mat, False))
    p.well('slot', car.SLOT, top, .3, gloss)

    # Bonnet: vents with paint-coloured blades, and pins.
    p.well('vent', VENT, top, .5, black)
    p.edge('vent edge', VENT, top, .03, ink)
    blades = bmesh.new()
    for k in range(4):
        x = 7.98 + .4 * k
        rows = [[blades.verts.new(top(x + dx, 1.15 + 2.1 * i / 8, lift)) for i in range(9)] for dx, lift in ((.15, .02), (-.18, -.25), (-.2, -.31), (.15, -.05))]
        for a, b in zip(rows, rows[1:] + rows[:1]):
            for i in range(8):
                blades.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    p.add('vent blades', blades, paint)
    spot = top(15.6, 2.6)
    up = top(15.6, 2.6, 1) - spot
    p.turned('pin plate', [(.36, -.02), (.36, .03), (.33, .05), (.13, .05), (.1, .02)], spot, up, chrome)
    p.turned('pin', [(.09, 0), (.09, .16), (.06, .2), (.001, .2)], spot, up, smoke, 20)

    # Doors: a handle in a recess. The fuel cap is drawn as a gap.
    def side(x, z, lift=0.):
        return Vector((x, 8.88 + lift, z))
    p.well('handle', HANDLE, side, .3, gloss)
    bar = bmesh.new()
    p.sweep(bar, [side(x, 6.37, .02) for x in (-3.75, -3.05, -2.35)], .1)
    p.add('handle bar', bar, paint)

    # Wipers with an arm and a blade each.
    for name, radius, lift, lines in (('wiper blades', .05, .1, ([(5.7, .5), (4.7, 5.0)], [(5.6, -4.4), (5.2, -.4)])),
                                      ('wiper arms', .07, .17, ([(6.3, .3), (5.25, 2.9)], [(6.1, -4.7), (5.45, -2.6)]))):
        bm = bmesh.new()
        for ends in lines:
            p.sweep(bm, [top(q.x, q.y, lift) for q in p.path(ends, .3)], radius)
        p.add(name, bm, ink, mirror=False)

    # The cabin: a dashboard, two seats with belts, a steering wheel on the right and a roll cage.
    trim = FineBuilder(p.car, col, {'cloth': cloth, 'gloss': gloss, 'amber': amber})
    trim.pads('Dashboard top', 'cloth', [(4.9, 0, 7.6, 1.2, 5.7, .75, 0)])
    trim.pads('Seats', 'cloth', [q for y in (-2.8, 2.8) for q in (
        (-3.0, y, 8.3, .55, 1.65, 2.1, -12), (-3.5, y, 10.3, .4, .85, .6, -12), (-1.2, y, 6.6, 1.8, 1.6, .55, 6),
        (-2.6, y - 1.5, 8.2, .7, .3, 1.5, -12), (-2.6, y + 1.5, 8.2, .7, .3, 1.5, -12))])
    trim.boxes('Belts', 'amber', [(-2.52, -2.4, y + s * .7 - .17, y + s * .7 + .17, 6.8, 10.0, -12) for y in (-2.8, 2.8) for s in (-1, 1)], .02)
    trim.ring('Steering wheel', 'gloss', (2.6, -2.8, 8.7), 1.2, .15, 62)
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
    p.sweep(rods, [Vector((17.7, 6.5, 1.5)), front(6.5, 3.3, 0)], .06)
    p.add('splitter rods', rods, steel)
    mirrors = things['Mirrors']
    mirrors.data.materials.append(gloss)
    for f in mirrors.data.polygons:
        f.material_index = int(f.center.z < .94)
    mirrors.modifiers.new('Smooth', 'SUBSURF').render_levels = 2

    for ob in col.objects:
        if any(m and m.name.startswith('Carbon') for m in ob.data.materials):
            lay_weave(ob)
