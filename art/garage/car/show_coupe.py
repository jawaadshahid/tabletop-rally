"""Whiteout: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import bpy

import build_coupe as car
from show_parts import Show, clear, slot, soft

INTAKE = [(0, 2.35), (0, 3.6), (4.3, 3.6), (4.9, 2.35)]
DUCT = soft([(5.5, 2.4), (5.2, 3.7), (7.6, 3.9), (8.0, 2.6)], .2)
NOSTRIL = soft([(10.2, 1.0), (10.9, 3.9), (14.6, 3.4), (14.9, .9)], .25)
LOUVRES = soft([(7.6, 8.0), (7.3, 9.0), (10.4, 9.25), (10.6, 7.9)], .2)
SCOOP = soft([(-7.1, 4.3), (-6.9, 5.9), (-5.5, 6.0), (-5.6, 4.0)], .25)
DOOR = [(4.3, 7.4), (4.25, 6), (4.0, 3.4), (3.7, 3.05), (-4.0, 3.05), (-4.5, 3.5), (-4.8, 5), (-4.7, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Coupe(), col)
    day = p.light('daylight', (1, .95, .85), 3)
    lamp = p.socket(13.9, 7.1, 1.35)
    p.glass = p.glass and clear('calm glass', (.68, .72, .72), .15)
    p.open(front=[[(-1, 2.35), (-1, 3.6), *INTAKE[2:]], DUCT], side=[slot(-4.2, -2.5, 4.75, 5.3, .2), SCOOP], top=[lamp, NOSTRIL, LOUVRES], doors=[DOOR],
           lines=[[(17.3, -1), (17.1, 3.4), (16.4, 5.2), (12, 5.35), (7.5, 6.0), (6.9, 5.6)], [(-1.5, 5.3), (-5.5, 5.35), (-9.6, 5.1)],
                  [(-15.0, 4.6), (-16.9, 5.2)]])
    p.seals()
    p.lantern(13.9, 7.1, 1.35, day)
    p.grille('intake', INTAKE, p.front, .19)
    p.grille('duct', DUCT, p.front, .15)
    p.edge('intake blade', [(0, 2.95), (4.6, 2.95)], p.front, .07, p.gloss, -.1, False)
    p.edge('light guide', [(5.5, 4.15), (7.7, 4.35)], p.front, .1, day, .02, False)
    p.badge(p.front, 4.05, bpy.data.materials['Metal'], .6)
    p.vent(NOSTRIL, [11.2 + .6 * k for k in range(6)], 1.0, 3.5, p.carbon)
    p.vent(LOUVRES, [8.0 + .55 * k for k in range(5)], 8.0, 9.05, p.paint)
    p.scoop('side scoop', SCOOP, [[(-7.0, 5.1), (-5.6, 5.0)]], p.side, p.paint)
    p.pins(15.9, 4.2)
    p.handle(-4.2, 4.75, p.paint, high=.55)
    p.wipers()
    p.cabin(bpy.data.materials['Tail lamp'], -.6, -1.1, (4.2, 6.8), 5.4, 1.6)
    p.soften(('Splitter', .1), ('Wing', .12))
    p.rods(5.4, p.front(5.4, 3.0), 17.6)
    p.done()
