"""Yellowjacket for the main menu's picture. See show_dome.py and show_parts.py."""
import bmesh
import bpy
from mathutils import Vector

import build_widebody as car
from show_parts import Show, flat, slot, soft

SKIP = ('Grille', 'Grille bar', 'Lamp rings', 'Lamps', 'Lower intake', 'Bonnet nostrils', 'Nostril mesh', 'Scoop mouth')
FACE = [(0, 4.5), (0, 5.8), (7.1, 5.8), (7.25, 5.65), (7.25, 4.65), (7.1, 4.5)]
INTAKE = [(0, 3.05), (0, 3.85), (4.9, 3.85), (5.4, 3.05)]
DUCT = soft([(6.0, 3.1), (5.8, 3.8), (7.4, 3.8), (7.4, 3.1)], .1)
VENT = soft([(11.4, 6.6), (12.9, 6.3), (13.1, 4.6), (11.7, 4.7)], .14)
DOOR = [(4.7, 8.2), (4.65, 6.5), (4.5, 3.4), (4.2, 3.05), (-4.8, 3.05), (-5.3, 3.4), (-5.6, 5), (-5.5, 6.2), (-5.2, 7.6)]


def across(half):
    """An outline of one side carried a little past the middle, so that no edge is cut there."""
    return [(-1, q[1]) if q[0] == 0 else q for q in half]


def build(col):
    p = Show(car, car.Widebody(), col, SKIP)
    yellow = bpy.data.materials['Yellow stripe']
    p.open(front=[across(FACE), across(INTAKE), DUCT], side=[slot(-4.8, -3.1, 5.3, 5.85, .2)], top=[VENT], also=('Nose', 'Front bumper'),
           lines=[[(15.8, -1), (15.8, 0), (15.6, 4.0), (15.3, 7.2), (14.6, 7.6), (6, 7.9)], [(-15.7, -1), (-15.7, 5.9), (-17.6, 6.5)]], doors=[DOOR])

    # The slot across the nose: honeycomb in the middle, and two lamps on a gloss panel at each end.
    nose, bumper = flat(18.3), flat(18.7)
    p.well('face', FACE, nose, .75, p.black)
    p.mesh('face mesh', [(0, 4.5), (0, 5.8), (3.75, 5.8), (3.75, 4.5)], nose, .19, .03, p.wire, -.3)
    p.edge('face frame', FACE[1:] + FACE[:1], nose, .07, p.smoke, .02, False)
    p.plate('lamp panel', slot(3.8, 7.2, 4.52, 5.78, .1), nose, p.gloss, -.36)
    p.edge('lamp panel edge', slot(3.8, 7.2, 4.52, 5.78, .1), nose, .04, p.smoke, -.34)
    for y in (4.72, 6.32):
        p.projector(Vector((18.18, y, 5.15)), Vector((1, 0, 0)), .43)
    p.badge(nose, 4.8, yellow)
    p.grille('intake', INTAKE, bumper, .17)
    p.grille('duct', DUCT, bumper, .13)
    p.edge('blade', [(0, 3.45), (5.1, 3.45)], bumper, .06, yellow, -.12, False)

    # The mouth of the bonnet scoop.
    lip = p.car.skin(car.MOUTH + .2, 0)
    mouth = [(0, lip + .06), (0, lip + .7), (2.55, lip + .66), (2.8, lip + .06)]
    p.plate('scoop back', mouth, flat(car.MOUTH + .13), p.black)
    p.mesh('scoop mesh', mouth, flat(car.MOUTH + .16), .15, .024, p.wire, 0)
    p.edge('scoop lip', mouth[1:] + mouth[:1], flat(car.MOUTH + .16), .05, p.gloss, 0, False)

    p.vent(VENT, [11.85 + .37 * k for k in range(4)], 4.72, 6.35, p.gloss)
    p.pins(15.2, 4.6)
    p.handle(-4.8, 5.3, p.paint, high=.55)
    p.wipers(((5.1, .4), (4.1, 5.2)), ((5.0, -5.0), (4.5, -.4)))
    p.cabin(yellow, -1.0, -.7, (4.2, 7.0), 5.5, 3.2)
    for name in ('Splitter', 'Spoiler'):
        p.things[name].data.materials[0] = p.carbon
    p.soften(('Splitter', .1), ('Spoiler', .12))
    p.rods(6.6, bumper(6.6, 3.0), 18.1)
    p.done()
