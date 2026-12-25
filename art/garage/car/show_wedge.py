"""Razorback: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import math

import bpy

import build_wedge as car
from show_parts import Show, clear, slot, soft

FACE = [(0, 3.35), (0, 4.2), (6.6, 4.2), (6.8, 4.05), (6.8, 3.5), (6.6, 3.35)]
INTAKE = [(0, 2.05), (0, 2.95), (4.2, 2.95), (4.4, 2.05)]
FOG = [(5.5 + .45 * math.cos(a), 2.55 + .4 * math.sin(a)) for a in (math.tau * k / 32 for k in range(32))]
VENT = slot(11.2, 14.4, .1, 2.8, .15)
FLAP = [(17.0, 3.7), (16.9, 6.6), (14.6, 6.7), (14.7, 3.9), (17.0, 3.7), (16.98, 4.4)]
FLANK = soft([(-7.1, 3.8), (-6.9, 5.7), (-5.3, 5.8), (-5.5, 3.8)], .15)
DOOR = [(5.0, 7.3), (4.9, 6), (4.6, 3.4), (4.3, 3.05), (-3.8, 3.05), (-4.3, 3.5), (-4.6, 5), (-4.5, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Wedge(), col)
    white, amber = p.light('headlamp', (1, .93, .8), 2.5), p.light('indicator', (1, .35, .02), 1)
    p.glass = p.glass and clear('calm glass', (.68, .72, .72), .15)
    p.open(front=[[(-1, q[1]) if q[0] == 0 else q for q in FACE], [(-1, 2.05), (-1, 2.95), *INTAKE[2:]], FOG], side=[slot(-4.0, -2.3, 4.7, 5.25, .15), FLANK], top=[VENT], doors=[DOOR],
           lines=[[(17.7, -1), (17.7, 3.0), (17.1, 3.2), (10.6, 4.4), (10.2, 4.0), (10.2, -1)], FLAP, [(-3.3, -1), (-3.3, 5.4), (-3.0, 7.0)]])
    p.seals()
    # One black slot across the nose, with square lamps at its ends. The lamps on the bonnet stay folded down.
    p.well('face', FACE, p.front, .7, p.black)
    p.mesh('face mesh', [(0, 3.35), (0, 4.2), (3.9, 4.2), (3.9, 3.35)], p.front, .18, .03, p.wire, -.28)
    p.edge('face frame', FACE[1:] + FACE[:1], p.front, .06, p.ink, .02, False)
    for y0, y1, light in ((4.0, 5.85, white), (5.95, 6.7, amber)):
        lamp = slot(y0, y1, 3.42, 4.13, .08)
        p.plate('square lamp', lamp, p.front, light, -.2)
        p.edge('square lamp frame', lamp, p.front, .05, p.chrome, -.06)
        p.plate('square lamp cover', lamp, p.front, p.cover, -.02, .2)
        for k in range(1, 4):
            y = y0 + (y1 - y0) * k / 4
            p.edge('lamp ribs', [(y, 3.45), (y, 4.1)], p.front, .015, p.cover, -.03, False)
    p.grille('intake', INTAKE, p.front, .19)
    p.well('fog lamp', FOG, p.front, .5, p.black)
    p.edge('fog lamp rim', FOG, p.front, .05, p.ink)
    # The stripes go on down the front and round its corner.
    for name, _, at in car.STRIPES[:2]:
        y = car.stripe(18.6, at)
        low, high = max(-8.3, y - 3.4), y
        mat = p.cuts.cut(bpy.data.materials['Red stripe' if name == 'Stripe 1' else 'Navy stripe'], False)
        brim = [(y, p.car.skin(p.car.nose(y) - .45, y)) for y in (low + (high - low) * k / 10 for k in range(11))]
        p.between('front stripe', [(low, 1.95), (high, 1.95)], brim, p.front, mat, .03, mirror=False)
    p.badge(p.front, 4.35, bpy.data.materials['Navy stripe'], .4)
    p.vent(VENT, [11.6 + .52 * k for k in range(6)], .15, 2.75, p.paint)
    p.scoop('side scoop', FLANK, [[(-7.0, 4.4), (-5.5, 4.4)], [(-7.0, 5.1), (-5.4, 5.1)]], p.side)
    p.pins(16.6, 2.4)
    p.handle(-4.0, 4.7, p.ink, high=.55)
    p.wipers()
    p.cabin(bpy.data.materials['Red stripe'], 1.5, -1.6, (6.0, 6.4), 5.2, 3.0)
    p.soften(('Splitter', .1), ('Wing', .12), ('Wing ends', .08))
    p.done()
