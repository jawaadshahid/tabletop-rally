"""Nightshade for the main menu's picture. See show_dome.py and show_parts.py."""
import bmesh
import bpy
from mathutils import Vector

import build_muscle as car
from show_parts import Show, flat, glossy, slot, soft

SKIP = ('Grille', 'Grille bars', 'Lamp rings', 'Lamps', 'Scoop mouth', 'Scoop trim', 'Quarter slats', 'Indicators')
FACE = [(0, 4.2), (0, 6.15), (7.85, 6.15), (8.0, 6.0), (8.0, 4.35), (7.85, 4.2)]
DOOR = [(3.3, 7.6), (3.3, 6), (3.1, 3.4), (2.8, 3.0), (-4.5, 3.0), (-4.9, 3.4), (-5.2, 5), (-5.1, 6), (-4.8, 7.4)]


def build(col):
    p = Show(car, car.Muscle(), col, SKIP)
    amber = bpy.data.materials['Amber lamp']
    warm = glossy('headlamp', (1, .9, .72), .3, glow=2.5)
    slats = [soft(q, .08) for q in ([(x, 5.45), (x - .5, 6.0), (x - .85, 6.0), (x - .35, 5.45)] for x in (-10.4, -11.2, -12.0))]
    p.open(front=[[(-1, q[1]) if q[0] == 0 else q for q in FACE]], side=[slot(-4.4, -2.7, 4.85, 5.4, .2)], top=slats, also=('Nose',),
           lines=[[(16.6, -1), (16.6, 6.9), (15.8, 7.35), (5.4, 7.35), (4.6, 6.6), (4.4, -1)], [(-13.8, -1), (-13.8, 6.0), (-17.4, 6.2)]], doors=[DOOR])
    p.seals()
    for q in slats:
        p.well('slat', q, p.top, .25, p.black)

    # A dark slot from side to side, thin bright bars across its middle, and two round lamps at each end.
    nose = flat(18.4)
    p.well('face', FACE, nose, .8, p.black)
    p.edge('face frame', FACE[1:] + FACE[:1], nose, .08, p.chrome, .02, False)
    for k in range(8):
        p.edge('grille bar', [(0, 4.42 + .215 * k), (4.05, 4.42 + .215 * k)], nose, .038, p.smoke, -.18, False)
    for y in (1.35, 2.7, 4.05):
        p.edge('grille post', [(y, 4.22), (y, 6.13)], nose, .05, p.smoke, -.26, False)
    for y in (5.15, 7.0):
        p.headlamp(18.36, y, 5.17, .72, warm)
    p.badge(flat(18.35), 4.82, bpy.data.materials['Lamp'] if 'Lamp' in bpy.data.materials else p.chrome)
    for y in (5.4,):
        lamp = slot(y, y + 2.0, 2.72, 3.12, .12)
        p.plate('indicator', lamp, flat(18.62), amber)
        p.edge('indicator rim', lamp, flat(18.62), .045, p.chrome)
        p.well('indicator', lamp, flat(18.62), .3, p.chrome)

    # The scoop: three throats with a flap in each.
    mouth = [(0, 8.0), (0, 9.2), (2.1, 9.2), (2.1, 8.0)]
    p.plate('scoop back', mouth, flat(11.62), p.black)
    p.edge('scoop rim', mouth[1:] + mouth[:1], flat(11.64), .08, p.chrome, 0, False)
    for y in (0, 1.35):
        spot = Vector((11.64, y, 8.6))
        p.turned('throat', [(.58, 0), (.58, .1), (.53, .14), (.47, .1), (.47, -.01)], spot, Vector((1, 0, 0)), p.chrome, mirror=bool(y))
        p.turned('flap', [(.45, .02), (.001, .03)], spot, Vector((1, 0, 0)), p.steel, mirror=bool(y))
        bar = bmesh.new()
        p.sweep(bar, [spot + Vector((.05, -.47, 0)), spot + Vector((.05, .47, 0))], .035)
        p.add('flap rod', bar, p.gloss, mirror=bool(y))

    p.pins(15.4, 5.2)
    p.handle(-4.4, 4.85, p.chrome, high=.55)
    p.wipers(((3.0, .4), (2.1, 4.6)), ((3.0, -4.6), (2.6, -.4)))
    p.cabin(bpy.data.materials['Amber lamp'], -2.7, -1.1, (2.0, 6.7), 4.9, 1.4)
    p.soften(('Ducktail', .05), ('Scoop', .05), ('Front bumper', .05), ('Chin', .05))
    # Heat has cut slots into the side pipes' covers.
    cooling = bmesh.new()
    for k in range(11):
        x = -5.4 + k
        p.sweep(cooling, [Vector((x, 9.37, 2.3)), Vector((x + .55, 9.37, 2.3))], .09)
    p.add('pipe slots', cooling, p.black)
    p.done()
