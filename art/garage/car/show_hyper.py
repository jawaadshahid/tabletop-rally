"""Voltage: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import bpy

import build_hyper as car
from show_parts import Show, slot, soft

INTAKE = [(0, 2.3), (0, 3.3), (2.9, 3.3), (3.5, 2.3)]
DUCT = soft([(3.9, 2.4), (3.5, 3.7), (6.6, 4.3), (7.9, 4.3), (7.9, 2.6)], .25)
LAMP = soft([(12.2, 8.3), (13.6, 8.0), (15.3, 6.7), (16.5, 5.0), (15.4, 5.2), (13.4, 6.7)], .25)
NOSE = [(12.4, 0), (12.4, 2.5), (14.6, 2.3), (15.8, 1.8), (15.6, 0)]
GILL = soft([(5.0, 7.7), (6.2, 8.4), (7.8, 8.7), (6.8, 7.7)], .15)
SCOOP = soft([(-7.1, 3.8), (-6.9, 5.9), (-4.6, 6.0), (-5.6, 3.8)], .3)
DOOR = [(4.6, 7.2), (4.5, 5.9), (4.0, 3.4), (3.7, 3.05), (-3.0, 3.05), (-3.5, 3.5), (-3.9, 5), (-3.7, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Hyper(), col)
    ice = p.light('light guide', (.55, .8, 1), 3)
    nose = [(x, -1) if y == 0 else (x, y) for x, y in NOSE]
    p.open(front=[[(-1, 2.3), (-1, 3.3), *INTAKE[2:]], DUCT], side=[slot(-3.3, -1.6, 4.75, 5.3, .2), SCOOP], top=[LAMP, nose, GILL], doors=[DOOR],
           lines=[[(2.4, 1.9), (-3.8, 2.2)], [(17.0, 2.4), (13, 3.2), (10.3, 3.0)], [(-6.1, 4.0), (-15.6, 2.1)], [(-3.9, -1), (-4.0, 5.0), (-3.7, 6.8)]])
    p.seals()
    p.pod(LAMP, [(13.4, 7.45, .36), (14.45, 6.7, .32), (15.35, 5.85, .28)], [[(12.5, 8.12), (13.5, 7.88), (15.1, 6.62), (16.15, 5.25)]], ice)
    p.grille('intake', INTAKE, p.front, .17)
    p.grille('duct', DUCT, p.front, .19, p.gloss)
    p.edge('duct blade', [(3.8, 3.0), (7.8, 3.45)], p.front, .1, p.paint, -.1, False)
    p.badge(p.front, 3.6, bpy.data.materials['Metal'], .55)
    # The air that comes in at the nose leaves over the bonnet.
    p.well('nose vent', NOSE, p.top, .6, p.black)
    p.edge('nose vent edge', NOSE[1:] + NOSE[:1], p.top, .07, p.carbon, .01, False)
    for x in (13.2, 14.1, 15.0):
        p.edge('nose blade', [(x, 0), (x + .12, 2.2 - .15 * (x - 13))], p.top, .1, p.gloss, -.12, False)
    p.scoop('gill', GILL, [[(5.9, 7.75), (6.9, 8.5)]], p.top, p.paint)
    p.scoop('side scoop', SCOOP, [[(-7.0, 4.6), (-5.3, 4.6)], [(-7.0, 5.3), (-5.0, 5.3)]], p.side)
    p.handle(-3.3, 4.75, p.paint, high=.55)
    p.wipers()
    p.cabin(bpy.data.materials['Paint'], 1.8, -1.6, (6.0, 6.2), 5.2, 4.2)
    p.soften(('Splitter', .1),)
    p.done()
