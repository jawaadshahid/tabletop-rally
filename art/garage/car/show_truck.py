"""Dust Devil for the main menu's picture. See show_dome.py and show_parts.py."""
import math

import bmesh
import bpy
from mathutils import Vector

import build_truck as car
from show_parts import Show, clear, flat, glossy, slot, soft

SKIP = ('Grille bars', 'Lamp rims', 'Lamps', 'Fog lamps', 'Bull bar', 'Bonnet vents', 'Light bar', 'Roof lamps', 'Roof lamp faces', 'Skid plate')
GRILLE = [(0, 4.85), (0, 7.15), (4.2, 7.15), (4.4, 6.95), (4.4, 5.05), (4.2, 4.85)]
LAMP = slot(4.85, 7.75, 5.1, 6.95, .22)
VENT = slot(10.6, 14.2, 1.1, 3.5, .25)
DOOR = [(5.3, 8.6), (5.2, 6.8), (5.0, 3.5), (4.6, 3.1), (-3.6, 3.1), (-4.0, 3.5), (-4.1, 5), (-4.1, 7), (-4.0, 8.9)]


def build(col):
    p = Show(car, car.Truck(), col, SKIP)
    amber = bpy.data.materials['Amber lamp']
    white, warm = glossy('headlamp', (1, .93, .8), .3, glow=2.5), glossy('fog lamp', (1, .45, .04), .3, glow=2)
    steel = glossy('skid plate', (.5, .51, .53), .32, 1)
    p.glass = clear('flat glass', (.68, .72, .72), .05)
    p.open(front=[[(-1, q[1]) if q[0] == 0 else q for q in GRILLE], LAMP], side=[slot(-3.5, -1.8, 6.2, 6.8, .2)], top=[VENT], also=('Nose', 'Bonnet panel'),
           lines=[[(16.4, -1), (16.4, 7.2), (15.7, 7.6), (7.4, 7.7), (7.0, 7.2), (6.9, -1)]], doors=[DOOR])
    p.seals()

    # The face: upright bars painted like the body, in front of honeycomb, and a square lamp on each side.
    nose = flat(18.1)
    p.grille('grille', GRILLE, nose, .2, p.gloss, .8, .08)
    for k in range(5):
        y = .42 + .84 * k
        bar = slot(y - .13, y + .13, 4.95, 7.05, .08)
        p.plate('grille bar', bar, nose, p.paint, -.02)
        p.well('grille bar', bar, nose, .25, p.paint)
    p.well('lamp', LAMP, nose, .5, p.chrome)
    p.edge('lamp frame', LAMP, nose, .09, p.chrome, .04)
    p.headlamp(17.98, 5.85, 6.03, .72, white)
    for z in (5.55, 6.45):
        p.projector(Vector((17.95, 7.2, z)), Vector((1, 0, 0)), .28)

    # Bent tubes over the nose, fog lamps in the bumper and a bolted plate under it.
    tubes = bmesh.new()
    hoop = [(18.3, 3.9, 3.4), (18.72, 3.95, 3.9), (18.8, 3.95, 5.6), (18.8, 3.75, 6.0), (18.8, 3.4, 6.2)]
    p.sweep(tubes, [Vector(q) for q in hoop] + [Vector((x, -y, z)) for x, y, z in hoop[::-1]], .2, sides=14)
    p.sweep(tubes, [Vector((18.8, y, 5.1)) for y in (-3.9, 0, 3.9)], .15, sides=14)
    p.add('bull bar', tubes, p.gloss, mirror=False)
    for y in (6.9,):
        p.headlamp(18.66, y, 3.55, .5, warm, p.gloss)
    plate = [(0, 2.0), (0, 3.45), (3.9, 3.45), (4.3, 3.1), (3.7, 2.0)]

    def skid(y, z, lift=0.):
        return Vector((18.86 - (3.45 - z) * .55 + lift, y, z))
    p.plate('skid plate', plate, skid, steel)
    p.edge('skid edge', plate[1:] + plate[:1], skid, .06, steel, 0, False)
    for y in (.8, 1.9, 3.0):
        p.plate('skid slot', slot(y - .3, y + .3, 2.3, 2.62, .12), skid, p.black, .015, .1)
    for y, z in ((.5, 3.15), (2.0, 3.15), (3.5, 3.15)):
        p.turned('skid bolt', [(.13, 0), (.13, .06), (.09, .08), (.001, .08)], skid(y, z), Vector((1, 0, -.5)), p.gloss, 6)
    for y in (5.2,):
        ring = bmesh.new()
        p.sweep(ring, [Vector((18.9 + .32 * math.cos(a), y, 3.2 + .36 * math.sin(a))) for a in (math.tau * k / 24 for k in range(24))], .1, True)
        p.add('shackle', ring, bpy.data.materials['Strap'])

    # Lamps on a tube across the roof.
    rack = bmesh.new()
    p.sweep(rack, [Vector((.9, y, 13.35)) for y in (-5.7, 0, 5.7)], .2, sides=14)
    for y in (-5.3, 5.3):
        p.sweep(rack, [Vector((.9, y, 13.35)), Vector((.9, y * 1.02, p.car.skin(.9, 5.4) - .1))], .16, sides=10)
    for y in (-4.35, -1.45, 1.45, 4.35):
        p.sweep(rack, [Vector((.9, y, 13.3)), Vector((.9, y, 13.7))], .12)
    p.add('roof rack', rack, p.gloss, mirror=False)
    for y in (1.45, 4.35):
        p.headlamp(1.55, y, 14.3, .78, white, p.gloss)
        p.turned('roof lamp', [(.94, .3), (.94, .85), (.8, 1.05), (.45, 1.25), (.001, 1.3)], Vector((1.6, y, 14.3)), Vector((-1, 0, 0)), p.gloss)

    p.vent(VENT, [11.0 + .43 * k for k in range(7)], 1.15, 3.45, p.ink)
    p.pins(15.5, 6.0)
    p.handle(-3.5, 6.2, p.ink)
    p.wipers(((6.1, .6), (4.9, 5.2)), ((6.1, -5.1), (5.1, -.4)))
    p.cabin(bpy.data.materials['Strap'], .7, .5, (4.6, 8.0), 5.6, 2.6)
    p.soften(('Front bumper', .05), ('Hoop', .05), ('Steps', .05), ('Bed rails', .04))
    p.done()
