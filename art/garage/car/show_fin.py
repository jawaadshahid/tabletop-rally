"""Quicksilver: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import bpy

import build_fin as car
from show_parts import Show, clear, slot, soft

INTAKE = [(0, 2.3), (0, 3.1), (1.8, 3.2), (2.5, 2.3)]
DUCT = soft([(3.0, 2.4), (2.5, 3.5), (5.0, 4.0), (7.9, 4.2), (7.6, 2.5)], .15)
LAMP = soft([(12.6, 8.4), (14.7, 7.9), (16.3, 6.4), (15.6, 6.1), (13.2, 7.3)], .12)
NOSE = soft([(12.0, 1.8), (12.5, 4.2), (14.6, 3.7), (15.4, 2.5)], .2)
SCOOP = soft([(-7.1, 3.6), (-6.9, 5.9), (-4.4, 6.0), (-5.6, 3.6)], .2)
DOOR = [(5.0, 7.1), (4.9, 6), (4.3, 3.4), (4.0, 3.05), (-2.9, 3.05), (-3.4, 3.5), (-3.6, 5), (-3.2, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Fin(), col)
    white, red = p.light('light guide', (.85, .93, 1), 3), bpy.data.materials['Red edge']
    p.glass = p.glass and clear('calm glass', (.68, .72, .72), .15)
    p.open(front=[[(-1, 2.3), (-1, 3.1), *INTAKE[2:]], DUCT], side=[slot(-2.9, -1.2, 4.8, 5.3, .12), SCOOP], top=[LAMP, NOSE], doors=[DOOR],
           lines=[[(-3.6, 1.2), (-3.4, 5.0)], [(16.6, -1), (16.4, 1.9), (15.9, 2.4)], [(11.6, -1), (11.6, 4.6)]])
    p.seals()
    p.pod(LAMP, [(13.7, 7.65, .3), (14.75, 7.1, .28), (15.6, 6.45, .24)], [[(12.9, 8.22), (14.6, 7.72), (16.0, 6.45)]], white)
    p.grille('intake', INTAKE, p.front, .16)
    p.grille('duct', DUCT, p.front, .19, p.gloss)
    p.edge('duct blade', [(2.8, 2.95), (7.7, 3.3)], p.front, .1, red, -.1, False)
    p.badge(p.front, 3.4, red, .45)
    p.vent(NOSE, [12.5 + .5 * k for k in range(5)], 2.3, 3.6, p.gloss)
    p.scoop('side scoop', SCOOP, [[(-7.0, 4.4), (-5.2, 4.4)], [(-7.0, 5.1), (-4.9, 5.1)]], p.side)
    p.handle(-2.9, 4.8, p.gloss, high=.5)
    p.wipers()
    p.cabin(red, 1.6, -1.6, (6.6, 6.0), 5.0, 3.2)
    p.soften(('Splitter', .1),)
    p.done()
