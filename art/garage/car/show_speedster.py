"""Riptide: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import bpy

import build_speedster as car
from show_parts import Show, clear, slot, soft

INTAKE = [(0, 2.35), (0, 3.7), (3.6, 3.5), (4.6, 2.35)]
DUCT = soft([(5.3, 2.4), (4.7, 3.6), (7.3, 3.9), (8.0, 3.7), (7.9, 2.6)], .3)
VENT = soft([(9.9, 3.7), (9.6, 5.3), (12.4, 4.8), (12.6, 3.8)], .25)
LOUVRES = soft([(7.6, 8.0), (7.3, 9.0), (10.2, 9.25), (10.4, 7.9)], .2)
SCOOP = soft([(-7.1, 4.0), (-6.9, 6.0), (-5.3, 6.1), (-5.7, 3.9)], .3)
DOOR = [(4.4, 7.3), (4.35, 6), (4.0, 3.4), (3.7, 3.05), (-4.0, 3.05), (-4.5, 3.5), (-4.8, 5), (-4.7, 7.6)]


def build(col, kind=Show):
    p = kind(car, car.Speedster(), col)
    day, seat = p.light('daylight', (.9, .97, 1), 3), bpy.data.materials['Seat stripe']
    p.glass = p.glass and clear('calm glass', (.68, .72, .72), .3)
    p.open(front=[[(-1, 2.35), (-1, 3.72), *INTAKE[2:]], DUCT], side=[slot(-4.2, -2.5, 4.85, 5.4, .2), SCOOP],
           top=[p.socket(13.9, 7.05, 1.35), VENT, LOUVRES, slot(1.38, 1.6, -1, 5.3, .05)], doors=[DOOR],
           lines=[[(17.3, -1), (17.0, 3.4), (16.2, 4.9), (12, 5.6), (7.6, 6.0)], [(-11.6, -1), (-11.6, 5.6), (-16.6, 5.8)]])
    p.seals()
    p.lantern(13.9, 7.05, 1.35, day, p.gloss)
    p.grille('intake', INTAKE, p.front, .19, p.smoke)
    p.grille('duct', DUCT, p.front, .16)
    p.edge('intake blade', [(0, 2.95), (4.1, 2.9)], p.front, .08, seat, -.1, False)
    p.edge('light guide', [(5.1, 4.05), (7.6, 4.35)], p.front, .1, day, .02, False)
    p.badge(p.front, 4.1, bpy.data.materials['Metal'], .55)
    p.vent(VENT, [10.2 + .5 * k for k in range(5)], 3.8, 5.0, p.carbon)
    p.vent(LOUVRES, [8.0 + .5 * k for k in range(5)], 8.0, 9.05, p.paint)
    p.scoop('side scoop', SCOOP, [[(-7.0, 5.0), (-5.6, 5.0)]], p.side, p.paint)
    p.pins(15.7, 3.6)
    p.handle(-4.2, 4.85, p.paint, high=.55)
    p.wipers()
    p.soften(('Splitter', .1), ('Wing', .12))
    p.done()
