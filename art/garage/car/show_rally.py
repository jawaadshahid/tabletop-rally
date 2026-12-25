"""Backfire for the main menu's picture. See show_dome.py and show_parts.py."""
import bmesh
import bpy
from mathutils import Vector

import build_rally as car
from show_parts import Show, flat, glossy, slot, soft

SKIP = ('Lamp panel', 'Grille bars', 'Lamp rings', 'Lamps', 'Bumper grilles', 'Indicators', 'Bonnet vents', 'Vent slats', 'Side intakes', 'Intake slats')
FACE = [(0, 4.72), (0, 6.35), (8.0, 6.35), (8.15, 6.2), (8.15, 4.87), (8.0, 4.72)]
INTAKE = [(0, 2.5), (0, 3.45), (4.2, 3.45), (4.5, 3.15), (4.5, 2.5)]
DUCT = slot(5.6, 8.0, 2.5, 3.35, .15)
LIGHT = slot(5.5, 8.4, 3.72, 4.18, .12)
VENT = slot(9.5, 12.2, 3.5, 6.4, .2)
SCOOP = slot(-6.95, -5.35, 4.2, 6.6, .25)
DOOR = [(5.4, 8.0), (5.35, 6.4), (5.2, 3.6), (4.8, 3.3), (-4.2, 3.3), (-4.6, 3.6), (-4.75, 5), (-4.7, 6.6), (-4.4, 8.0)]


def build(col):
    p = Show(car, car.Rally(), col, SKIP)
    orange, amber = (bpy.data.materials[n] for n in ('Orange stripe', 'Amber lamp'))
    warm = glossy('headlamp', (1, .72, .3), .3, glow=3.5)
    across = [[(-1, q[1]) if q[0] == 0 else q for q in half] for half in (FACE, INTAKE)]
    p.open(front=[*across, DUCT, LIGHT], side=[slot(-4.1, -2.4, 5.7, 6.3, .2), SCOOP], top=[VENT], also=('Nose', 'Front bumper'),
           lines=[[(16.5, -1), (16.5, 7.4), (15.9, 7.7), (8.6, 7.7), (8.2, 7.2), (8.1, -1)], [(-15.4, -1), (-15.4, 6.6), (-17.5, 6.8)]], doors=[DOOR])

    # The face: four round lamps on a gloss panel, and a grille of thin bars between them.
    nose, bumper = flat(18.05), flat(18.6)
    p.well('face', FACE, nose, .8, p.black)
    p.edge('face frame', FACE[1:] + FACE[:1], nose, .07, p.ink, .02, False)
    p.plate('lamp panel', slot(4.05, 8.1, 4.76, 6.31, .1), nose, p.gloss, -.34)
    p.mesh('face mesh', [(0, 4.72), (0, 6.35), (4.0, 6.35), (4.0, 4.72)], nose, .17, .02, p.wire, -.45)
    for k in range(5):
        p.edge('grille bar', [(0, 4.93 + .3 * k), (4.0, 4.93 + .3 * k)], nose, .05, p.gloss, -.18, False)
    for y in (5.02, 7.02):
        p.headlamp(18.0, y, 5.53, .7, warm)
    p.badge(nose, 5.18, orange)

    # The bumper: amber lamps behind ribbed glass, honeycomb in the openings and a tow strap.
    p.well('indicator', LIGHT, bumper, .3, p.chrome)
    p.plate('indicator lens', LIGHT, bumper, amber, -.05)
    ribs = bmesh.new()
    for k in range(11):
        p.sweep(ribs, [Vector((18.57, 5.75 + .24 * k, z)) for z in (3.76, 4.14)], .02, sides=5)
    p.add('indicator ribs', ribs, amber)
    p.edge('indicator rim', LIGHT, bumper, .035, p.ink)
    p.grille('intake', INTAKE, bumper, .17)
    p.grille('duct', DUCT, bumper, .15)
    strap = bmesh.new()
    p.sweep(strap, [Vector(q) for q in ((18.3, 3.1, 3.0), (18.75, 3.1, 2.98), (18.9, 3.1, 2.8), (18.9, 3.1, 2.45), (18.75, 3.1, 2.3), (18.4, 3.1, 2.3))], .12)
    p.add('tow strap', strap, orange, mirror=False)

    # Behind the doors: an air intake with slanted blades in each rear arch.
    p.well('scoop', SCOOP, p.side, .5, p.black)
    p.edge('scoop frame', SCOOP, p.side, .07, p.ink, .02)
    for k in range(5):
        p.edge('scoop blade', [(-6.85, 4.5 + .43 * k), (-5.45, 4.62 + .43 * k)], p.side, .08, p.ink, -.1, False)

    p.vent(VENT, [9.9 + .4 * k for k in range(6)], 3.55, 6.35, p.ink)
    p.pins(15.5, 5.6)
    p.handle(-4.1, 5.7, p.ink)
    p.wipers(((7.3, .6), (6.4, 5.3)), ((7.3, -5.1), (6.6, -.4)))
    p.cabin(orange, .6, -.2, (6.0, 7.4), 5.7, 5.4)
    for name in ('Splitter', 'Diffuser'):
        p.things[name].data.materials[0] = p.carbon
    p.soften(('Wing', .05), ('Wing ends', .05), ('Front bumper', .05), ('Sills', .05))
    p.done()
