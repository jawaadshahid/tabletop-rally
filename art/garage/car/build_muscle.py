"""The purple muscle car: muscle.blend, garage-car-muscle.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, run, strip  # noqa: E402


class Muscle(Shape):
    # A long bonnet, a cabin set well back, a fastback roof and heavy hips.
    square, cabin_square = 4.6, 4.2
    outline = [(-18.2, 8.2), (-16.4, 9.0), (-13.4, 9.75), (-9, 9.75), (-5.6, 9.0), (-2, 8.7), (5, 8.8), (8, 9.4), (14, 9.45),
               (16.6, 9.1), (18.2, 8.6)]
    deck = [(-18.2, 7.9), (-12, 8.3), (-4, 7.8), (2, 7.6), (10, 7.5), (18.2, 6.6)]
    waist = [(-18.2, 6.2), (-14.8, 7.5), (-9, 7.5), (-5, 6.2), (2, 5.8), (7.4, 7.0), (14.4, 6.9), (18.2, 5.5)]
    bumps = [(-10.8, 8.0, .9, 5.2, 1.6), (12, 7.6, .5, 6, 1.4), (10, 0, .45, 7, 2.6)]
    cabin_width = [(-17, 5.4), (-11, 6.2), (-5, 6.8), (0, 7.0), (3.4, 6.9)]
    cabin_top = [(-17, 8.0), (-10, 10.4), (-5.4, 11.5), (-2.6, 11.5), (-1.4, 11.0), (3.4, 7.7)]


def build_car(col):
    b = Builder(Muscle(), col, materials(paint=colour(0x6a22b8), paint_metal=.2, paint_rough=.3, rim=(.8, .81, .83), extra={
        "ink": ("Black stripe", 0x101113, .32, 0, 1), "amber": ("Amber lamp", 0xff7a0a, .2, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()
    for name, low, high in (("Stripe left", 1.0, 3.6), ("Stripe right", -3.6, -1.0)):
        b.band(name, "ink", lambda x, v=low: v, lambda x, v=high: v, -18, 18, lift=.07)
    b.patch("Windscreen", [[(-1.2, -5.3), (-1.0, 0), (-1.2, 5.3), (2.7, 6.1), (3.1, 0), (2.7, -6.1)]], "glass", mirror=False,
            lift=.14, reach=1.8)
    b.patch("Rear glass", [[(-6.4, -4.7), (-6.4, 4.7), (-12.8, 4.2), (-12.8, -4.2)]], "glass", mirror=False, lift=.14, reach=1.8)
    b.patch("Side glass", [[(1.6, 6.7), (-1.0, 5.95), (-5.2, 5.7), (-9.4, 5.75), (-6.6, 6.35), (-2, 6.65)]], "glass", lift=.12)
    b.patch("Quarter slats", [[(x, 5.5), (x - .5, 6.0), (x - .85, 6.0), (x - .35, 5.5)] for x in (-10.4, -11.2, -12.0)], "gap", lift=.12)
    b.patch("Panel lines", [q for line in (
        [(17.2, 0), (17.2, 6.6), (5.2, 7.2), (4.8, 0)], [(-13.8, 0), (-13.8, 6.0), (-17.8, 6.2)])
        for q in strip(line, .2)], "gap", lift=.10, cell=.5)

    # The engine breathes through a scoop that stands up out of the bonnet.
    b.boxes("Scoop", "ink", [(6.6, 11.6, -2.5, 2.5, 7.2, 9.5, 3)], .4)
    b.boxes("Scoop mouth", "gap", [(11.4, 11.75, -2.0, 2.0, 8.2, 9.0)], .05)
    b.boxes("Scoop trim", "silver", [(11.5, 11.8, -2.1, 2.1, 8.52, 8.66)], 0)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    b.boxes("Nose", "paint", [(16.8, 18.4, -8.5, 8.5, 2.7, 6.55)], .25)
    b.boxes("Grille", "gap", [(18.2, 18.5, -7.8, 7.8, 4.2, 6.1)], .1)
    b.boxes("Grille bars", "mesh", [(18.4, 18.6, -4.2, 4.2, z, z + .14) for z in (4.5, 4.9, 5.3, 5.7)], 0)
    b.discs("Lamp rings", "silver", [(18.3, 18.62, y, 5.15, .84) for y in (5.2, 6.95)])
    b.discs("Lamps", "lamp", [(18.4, 18.72, y, 5.15, .66) for y in (5.2, 6.95)])
    b.boxes("Front bumper", "silver", [(17.2, 18.9, -8.8, 8.8, 3.3, 4.05)], .2)
    b.boxes("Indicators", "amber", both(18.3, 18.5, 5.4, 7.4, 2.8, 3.15), .04)
    b.boxes("Chin", "ink", [(15.9, 18.9, -8.2, 8.2, 1.8, 2.5)], .15)

    b.boxes("Tail panel", "ink", [(-18.5, -17.4, -7.7, 7.7, 4.9, 7.0)], .15)
    b.boxes("Tail lamps", "tail", [q for y in (2.4, 4.3, 6.2) for q in both(-18.7, -18.3, y - .75, y + .75, 5.3, 6.6)], .1)
    b.boxes("Rear bumper", "silver", [(-18.9, -17.3, -8.4, 8.4, 3.7, 4.5)], .2)
    b.boxes("Rear valance", "ink", [(-18.5, -16.4, -7.6, 7.6, 2.1, 3.8)], .15)
    b.discs("Tailpipes", "silver", [(-18.95, -17, y, 2.9, .5) for y in (4.0, 5.3)])
    b.boxes("Ducktail", "ink", [(-18.9, -16.0, -6.9, 6.9, 7.95, 8.4, 5)], .2)
    b.boxes("Ducktail feet", "ink", [(-18.2, -16.6, y - .3, y + .3, 7.2, 8.1) for y in (-5.0, 0, 5.0)], .1)
    b.boxes("Door lines", "gap", both(3.0, 3.2, 8.5, 8.8, 2.6, 5.6) + both(-5.0, -4.8, 8.6, 8.98, 2.6, 6.0), 0)
    b.boxes("Door handles", "silver", both(-4.3, -3.0, 8.5, 8.92, 5.2, 5.5), .05)
    for side in (1, -1):    # side pipes under the doors
        b.boxes("Side pipe " + ("left" if side > 0 else "right"), "silver",
                [(-6.6, 6.4, *sorted((side * 8.5, side * 9.35)), 1.9, 2.7)], .3)
    b.mirrors(1.8, 6.7, 8.7, 8.5)


if __name__ == "__main__":
    run("garage-car-muscle", "Muscle", build_car)
