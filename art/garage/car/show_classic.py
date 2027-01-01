"""Redline: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import math

import bpy

import build_classic as car
import sculpt
from mathutils import Vector
from show_parts import Show, clear, slot

INTAKE = [(0, 2.3), (0, 3.1), (3.7, 3.1), (4.0, 2.85), (4.0, 2.55), (3.7, 2.3)]
LAMP = slot(4.9, 7.2, 3.45, 4.1, .2)
SCUTTLE = slot(7.7, 8.5, .3, 2.6, .15)
FLAP = [(8.6 + .75 * math.cos(a), 6.9 + .65 * math.sin(a)) for a in (math.tau * k / 40 for k in range(41))]
DOOR = [(4.1, 7.2), (4.05, 6), (3.8, 3.4), (3.5, 3.05), (-4.0, 3.05), (-4.5, 3.5), (-4.8, 5), (-4.7, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Classic(), col)
    warm = p.light('headlamp', (1, .88, .66), 2.5)
    rubber, amber = bpy.data.materials['Rubber'], p.light('indicator', (1, .22, .01), .35)
    p.glass = p.glass and clear('calm glass', (.68, .72, .72), .15)
    p.open(front=[[(-1, 2.3), (-1, 3.1), *INTAKE[2:]], LAMP], side=[slot(-4.2, -2.5, 4.75, 5.25, .2)], top=[p.socket(15.4, 6.85, 1.3), SCUTTLE], doors=[DOOR],
           lines=[[(17.6, -1), (17.4, 3.4), (13, 4.3), (8.4, 5.3), (7.9, 4.8), (7.7, -1)], [(-11.4, -1), (-11.4, 4.3), (-15.0, 4.2)], FLAP])
    # Round lamps stand up in chrome rings, over a rubber-edged bumper with the indicators in it.
    p.lantern(15.4, 6.85, 1.3, warm, ahead=.6)
    p.well('indicator', LAMP, p.front, .2, amber)
    p.edge('indicator rim', LAMP, p.front, .06, p.chrome, .02)
    p.plate('lamp cover', LAMP, p.front, p.cover, .01, .2)
    p.grille('intake', INTAKE, p.front, .17, rubber)
    p.edge('bumper strip', [(0, 3.6), (4.4, 3.6)], p.front, .11, rubber, -.05, False)
    p.edge('bumper trim', [(0, 3.62), (4.4, 3.62)], p.front, .05, p.chrome, .04, False)
    p.badge(p.front, 4.1, p.chrome, .55)
    p.vent(SCUTTLE, [7.95, 8.25], .35, 2.55, p.ink)
    p.handle(-4.2, 4.75, p.chrome, high=.5)
    p.wipers()

    # Its number on both doors.
    def flank(side):
        def place(x, z, lift=0.):
            low, high = 0, sculpt.smooth(p.car.outline, x)
            if p.car.skin(x, high) < z:
                for _ in range(14):
                    y = (low + high) / 2
                    low, high = (y, high) if p.car.skin(x, y) >= z else (low, y)
            return Vector((x, side * (high + lift), z))
        return place
    size = .52
    for side in (1, -1):
        p.plate('door roundel', sculpt.ellipse(-.2, 4.55, 1.5, 1.5, n=36), flank(side), bpy.data.materials['Cream edge'], .08, .25, False)
        for piece in sculpt.strip([(-.2 - side * u * size, 4.55 + v * size) for u, v in car.NINE], car.NINE_WIDTH * size):
            p.plate('door number', piece, flank(side), rubber, .13, .25, False)
    p.cabin(amber, -.9, -1.2, (4.1, 6.5), 5.1, 1.4)
    p.soften(('Splitter', .1), ('Tail tray', .08))
    p.done()
