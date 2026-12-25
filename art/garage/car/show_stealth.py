"""Shadowstrike: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import bpy

import build_stealth as car
from show_parts import Show, slot, soft

INTAKE = [(0, 2.3), (0, 3.2), (2.0, 3.3), (2.6, 2.3)]
DUCT = soft([(3.1, 2.4), (2.6, 3.5), (6.4, 4.4), (7.9, 4.3), (7.4, 2.5)], .12)
LAMP = soft([(12.6, 8.2), (14.8, 7.6), (16.5, 5.9), (15.7, 5.2), (14.0, 6.3)], .12)
COWL = soft([(9.9, 5.8), (8.5, 7.2), (7.4, 7.5), (8.8, 6.5)], .1)
NOSE = soft([(16.5, 1.0), (16.0, 3.7), (14.9, 3.4), (15.4, 1.0)], .12)
SCOOP = soft([(-7.1, 3.6), (-6.9, 6.0), (-4.0, 6.0), (-5.6, 3.6)], .15)
DOOR = [(5.6, 7.2), (5.5, 6), (4.4, 3.4), (4.1, 3.05), (-2.8, 3.05), (-3.2, 3.5), (-3.2, 5), (-2.6, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Stealth(), col)
    white, red = p.light('light guide', (.85, .93, 1), 3), bpy.data.materials['Red edge']
    p.open(front=[[(-1, 2.3), (-1, 3.2), *INTAKE[2:]], DUCT], side=[slot(-2.4, -.7, 4.85, 5.35, .12), SCOOP], top=[LAMP, COWL, NOSE], doors=[DOOR],
           lines=[[(9.6, 5.9), (13.2, 5.3), (17.4, 1.9)], [(13.6, 0), (13.6, 2.4), (10.4, 4.2)]])
    p.seals()
    p.pod(LAMP, [(14.0, 7.25, .34), (15.2, 6.35, .32)], [[(12.9, 7.95), (14.6, 7.3), (16.1, 5.85)], [(14.6, 7.3), (15.2, 7.1)]], white)
    p.grille('intake', INTAKE, p.front, .17)
    p.grille('duct', DUCT, p.front, .2, p.gloss)
    p.edge('duct edge', [(3.2, 2.42), (2.75, 3.4), (6.4, 4.26)], p.front, .07, red, .04, False)
    p.edge('duct blade', [(3.0, 3.0), (7.6, 3.4)], p.front, .1, p.gloss, -.1, False)
    p.badge(p.front, 3.45, red, .5)
    p.scoop('cowl vent', COWL, [[(9.3, 6.1), (8.2, 7.1)]], p.top)
    p.edge('cowl vent edge', [(9.95, 5.85), (8.55, 7.27)], p.top, .07, red, .03, False)
    p.vent(NOSE, [15.3, 15.75, 16.1], 1.05, 3.3, p.gloss)
    p.scoop('side scoop', SCOOP, [[(-7.0, 4.6), (-5.0, 4.6)], [(-7.0, 5.3), (-4.6, 5.3)]], p.side)
    p.handle(-2.4, 4.85, p.gloss, high=.5)
    p.wipers()
    p.cabin(red, 1.8, -1.5, (7.2, 6.0), 5.2, 3.6)
    p.soften(('Splitter', .1), ('Wing', .1))
    p.done()
