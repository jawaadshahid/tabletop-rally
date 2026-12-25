"""Thunder Seven: the parts that finish it, for the main menu's picture and for the track. See show_parts.py."""
import bpy

import build_endurance as car
from show_parts import Show, slot, soft

INTAKE = [(0, 2.3), (0, 3.5), (3.6, 3.5), (3.9, 3.2), (3.9, 2.6), (3.6, 2.3)]
LAMP = soft([(14.7, 5.0), (14.2, 7.6), (15.6, 7.7), (16.9, 6.4), (17.3, 4.9)], .3)
NOSTRIL = soft([(13.9, .5), (13.7, 3.3), (15.7, 3.1), (16.0, .5)], .2)
SCOOP = soft([(-6.0, 7.3), (-6.4, 8.3), (-9.8, 8.1), (-11.0, 7.6), (-9.6, 7.1)], .2)
FLANK = soft([(-7.1, 3.8), (-6.9, 5.7), (-5.5, 5.8), (-5.7, 3.8)], .25)
DOOR = [(3.9, 7.3), (3.85, 6), (3.6, 3.4), (3.3, 3.05), (-4.2, 3.05), (-4.7, 3.5), (-5.0, 5), (-4.9, 7.0)]


def build(col, kind=Show):
    p = kind(car, car.Endurance(), col)
    warm = p.light('headlamp', (1, .82, .5), 2.5)
    fog = p.light('fog lamp', (1, .62, .06), 1.5)
    p.open(front=[[(-1, 2.3), (-1, 3.5), *INTAKE[2:]]], side=[slot(-4.4, -2.7, 4.7, 5.25, .2), FLANK], top=[LAMP, NOSTRIL, SCOOP], doors=[DOOR], also=('Rear vent',),
           lines=[[(-6.0, 2.2), (-5.9, 5.8), (-5.6, 6.8)], [(12.7, -1), (12.7, 4.4), (17.2, 4.1)], [(1.0, 2.2), (.6, 5.0), (-.6, 6.0)]])
    p.seals()
    # Two round lamps under one clear cover, and yellow fog lamps low down.
    p.pod(LAMP, [], bowl=p.chrome)
    for x, y, size in ((15.3, 6.75, .74), (16.35, 5.55, .52)):
        out = p.facing(x, y, .8)
        p.turned('lamp rim', [(size * 1.15, -.3), (size * 1.15, .02), (size, .06), (size * .96, -.05)], p.top(x, y, -.3), out, p.ink)
        p.turned('lamp face', [(size, -.1), (size * .7, .06), (.001, .12)], p.top(x, y, -.28), out, warm)
    p.headlamp(p.car.nose(5.2) + .1, 5.2, 3.2, .52, fog)
    p.grille('intake', INTAKE, p.front, .19, p.chrome)
    p.badge(p.front, 3.72, bpy.data.materials['Ink'], .5)
    p.vent(NOSTRIL, [14.2 + .45 * k for k in range(4)], .55, 3.15, p.paint)
    p.scoop('scoop', SCOOP, [[(-6.6, 7.6), (-10.2, 7.5)], [(-6.6, 7.95), (-10.0, 7.8)]], p.top)
    p.scoop('side scoop', FLANK, [[(-7.0, 4.7), (-5.6, 4.7)]], p.side, p.paint)
    # Fillers with a locking bar.
    for x, y in ((7.4, 6.9),):
        spot, up = p.top(x, y), p.facing(x, y, 0)
        p.turned('filler', [(.95, -.1), (.95, .1), (.85, .2), (.7, .2), (.66, .12), (.3, .16), (.001, .17)], spot, up, p.chrome)
        p.edge('filler bar', [(x - .55, y), (x + .55, y)], p.top, .09, p.smoke, .28, False)
    p.pins(13.6, 3.9)
    p.handle(-4.4, 4.7, p.chrome, high=.55)
    p.wipers()
    p.cabin(bpy.data.materials['Stripe'], .3, -1.7, (5.2, 6.4), 5.4, 2.4)
    p.soften(('Splitter', .1),)
    p.done()
