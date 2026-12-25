"""High Roller for the main menu's picture. build_dome.py makes the car as usual, on a finer mesh, and this swaps its flat
lamps, grille, vents and windows for modelled ones. The game's own model does not change. show_parts.py has the tools.
"""
import math

import bmesh
import bpy
from mathutils import Vector

import build_dome as car
from show_parts import Show, glossy, slot, soft

SKIP = ('Lamp housings', 'Lamp outlines', 'Bumper', 'Grille', 'Grille slats', 'Lower intake', 'Corner ducts', 'Corner stripe', 'Bonnet slots', 'Dashboard')
LAMP, GRILLE, DUCT = soft(car.LAMP, .12), soft(car.GRILLE, .3), soft(car.DUCT, .15)
INTAKE = [(-1, 1.75), (-1, 3.75), *car.INTAKE[2:]]          # crosses the middle
VENT = soft([(7.7, 1.2), (9.4, 1.0), (9.2, 3.2), (7.9, 3.5)], .14)
DOOR = [(5.3, 8.6), (5.15, 7), (4.9, 5), (4.85, 3.1), (4.6, 2.85), (-3.9, 2.85), (-4.4, 3.1), (-4.9, 4.6), (-4.8, 6), (-4.3, 7.4)]
CAP = [(-6.4 + .6 * math.cos(a), 6.2 + .6 * math.sin(a)) for a in (math.tau * k / 40 for k in range(41))]


def build(col):
    p = Show(car, car.Dome(), col, SKIP)
    front, top = p.front, p.top
    amber, cream = (bpy.data.materials[n] for n in ('Gold stripe', 'Cream stripe'))
    glow = glossy('light guide', (.72, 1, .06), .3, glow=2.2)
    p.open(front=[LAMP, GRILLE, INTAKE, DUCT], side=[slot(-3.9, -2.2, 6.0, 6.6, .2)], top=[VENT, car.SLOT], lines=[[(16.9, -1), *car.BONNET]], doors=[DOOR, CAP])

    # Lamps: a black bowl with ribs, two lenses in bright rings, the yellow light guides, and a clear cover over it all.
    p.well('lamp', LAMP, front, .75, p.gloss)
    p.edge('lamp seal', LAMP, front, .055, p.ink, -.01)
    p.plate('lamp cover', LAMP, front, p.cover, .015, .2)
    ribs = bmesh.new()
    for k in range(7):
        z = 4.95 + .17 * k
        p.sweep(ribs, [front(y, z + (y - 5) * .3, -.68) for y in (5.2 + .2 * i for i in range(19))], .025, sides=5)
    p.add('lamp ribs', ribs, p.smoke)
    for y, z, size in ((6.35, 5.82, .36), (8.0, 6.3, .38)):
        p.projector(front(y, z, -.42), (front(y, z, 1) - front(y, z)) + Vector((.8, 0, 0)), size)
    for guide in car.GUIDES:
        p.edge('light guide', guide, front, .058, glow, -.14, False)
        p.edge('light guide back', guide, front, .1, p.gloss, -.24, False)

    # The grille and the intakes: honeycomb behind a dark metal frame, with nothing but black further in.
    p.grille('grille', GRILLE, front, .2, p.smoke, .8, .085)
    p.grille('duct', DUCT, front, .13, depth=.8, thick=.05)
    middle = car.INTAKE
    p.well('intake', middle, front, .8, p.black)
    p.mesh('intake mesh', middle, front, .19, .03, p.wire, -.35)
    p.edge('intake frame', middle[1:] + middle[:1], front, .05, p.ink, .01, False)
    p.edge('tab bar', [(0, 3.38), (2.6, 3.38)], front, .07, p.smoke, -.12, False)
    p.edge('intake blade', [(0, 2.5), (5.3, 2.5)], front, .08, p.gloss, -.1, False)
    p.badge(front, 4.75, amber)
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
        p.add('corner stripe', bm, p.cuts.cut(mat, False))
    p.well('slot', car.SLOT, top, .3, p.gloss)

    p.vent(VENT, [7.98 + .4 * k for k in range(4)], 1.15, 3.25, p.paint)
    p.pins(15.6, 2.6)
    p.handle(-3.9, 6.0, p.paint)
    p.wipers(((5.7, .5), (4.7, 5.0)), ((5.6, -4.4), (5.2, -.4)))
    p.cabin(amber)
    p.things['Splitter'].data.materials[0] = p.carbon
    p.soften(('Splitter', .1), ('Wing', .12))
    p.rods(6.5, front(6.5, 3.3))
    p.done()
