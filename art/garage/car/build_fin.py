"""The Garage Shed's silver finned prototype: fin.blend, garage-car-fin.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, ellipse, materials, run, strip  # noqa: E402


class Fin(Shape):
    # An arrow of a body between four separate wings, with dark channels where the air runs through.
    square, cabin_square = 2.8, 2.6
    outline = [(-19, 8.6), (-17, 9.3), (-13, 9.8), (-8, 9.6), (-4.5, 8.8), (0, 8.5), (4.5, 8.8), (8, 9.5), (11, 9.7),
               (14, 9.2), (15.8, 7.8), (17.2, 5.4), (18.4, 2.8), (19, 1.0)]
    deck = [(-19, 7.2), (-14, 7.8), (-7, 7.6), (0, 6.8), (6, 6.4), (11, 5.8), (15, 4.6), (19, 2.9)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 7.0), (14, 5.9), (16.5, 4.4),
             (19, 3.2)]
    bumps = [(11.1, 8.2, 2.6, 4.6, 2.0), (-11, 8.5, 1.5, 6.4, 1.7)]
    # Grooves for the channels, ridges on the bonnet and the engine cover.
    folds = [(5, 6.6, 16.6, 5.2, -.9, 1.0), (-18.9, 5.9, -3.5, 6.9, -1.1, 1.0), (8, 2.6, 18.6, .5, .5, 1.3),
             (-17.5, 1.6, -4, 3.6, .5, 1.3)]
    cabin_width = [(-18, 2.6), (-10, 4.9), (-4, 6.1), (3, 6.4), (8, 6.0), (11, 4.4)]
    cabin_top = [(-18, 7.6), (-11, 9.3), (-5, 10.7), (-1, 11.0), (2.8, 10.7), (7.4, 8.3), (11, 6.0)]


def build_car(col):
    # Bright metal flake under a clear lacquer: the ridges flash as the car turns.
    b = Builder(Fin(), col, materials(paint=colour(0xb2b8c0), paint_metal=.8, paint_rough=.3, rim=(.04, .04, .045), extra={
        "satin": ("Channel black", 0x141518, .5, .1, 0), "scarlet": ("Red edge", 0xe8161a, .3, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()
    b.patch("Windscreen", [[(3.0, -4.8), (3.3, 0), (3.0, 4.8), (8.0, 5.7), (9.8, 3.9), (10.5, 0), (9.8, -3.9), (8.0, -5.7)]],
            "glass", lift=.1, mirror=False, reach=2.0)
    b.patch("Side glass", [[(6.4, 6.0), (2.8, 5.5), (-3.0, 5.2), (-5.2, 5.1), (-2, 5.8), (3, 6.2)]], "glass", lift=.09)
    b.patch("Front channels", [[(5.6, 6.3), (6.4, 7.1), (11, 6.35), (15.6, 5.75), (16.6, 5.0), (15.2, 4.9), (10.6, 5.6)]],
            "satin", lift=.26, cell=.45, reach=.9)
    b.patch("Rear channels", [[(-3.8, 6.4), (-4.4, 7.3), (-10, 7.0), (-18.4, 6.5), (-18.6, 5.4), (-10.6, 5.75)]],
            "satin", lift=.26, cell=.45, reach=.9)
    b.patch("Nose intakes", [[(12.0, 1.9), (12.6, 4.3), (14.6, 3.7), (15.4, 2.7)]], "gap", lift=.1)
    b.patch("Lamp glass", [[(12.6, 8.7), (15.0, 7.9), (16.2, 6.5), (15.4, 6.2), (13.0, 7.5)]], "glass", lift=.1)
    b.patch("Lamps", strip([(12.9, 8.35), (14.3, 7.7), (15.8, 6.5)], .4) + strip([(14.3, 7.7), (13.6, 7.45)], .32), "lamp", lift=.2)
    # Three slanted panes either side of the fin, over the engine.
    b.patch("Engine panes", [[(x, 1.1), (x - 1.3, 3.5 - .22 * i), (x - 3.0, 3.3 - .22 * i), (x - 1.8, 1.1)]
                             for i, x in enumerate((-6.6, -9.4, -12.2))], "glass", lift=.16)
    b.patch("Pane edges", [q for i, x in enumerate((-6.6, -9.4, -12.2))
                           for q in strip([(x + .15, 1.1), (x - 1.15, 3.55 - .22 * i)], .24)], "silver", lift=.22)
    b.patch("Roof scoop", [[(-1.2, 0), (-1.2, 1.0), (-2.2, 1.35), (-4.4, .9), (-4.9, 0)]], "satin", lift=.12)
    b.patch("Wing vents", [[(-13.4, 7.7), (-13.4, 8.7), (-15.4, 8.7), (-15.4, 7.8)]], "gap", lift=.12)
    b.patch("Fuel cap", [ellipse(-6.4, 8.1, .6, .55)], "satin", lift=.12)
    b.patch("Tail lamps", strip([(-18.5, 7.0), (-18.2, 8.2), (-17.0, 8.9)], .4), "tail", lift=.14)
    b.patch("Panel lines", [q for line in ([(-3.6, 1.2), (-3.4, 5.0)], [(2.0, 6.5), (2.4, 8.2)], [(-2.6, 6.4), (-3.2, 8.3)])
                            for q in strip(line, .22)], "gap", lift=.06, cell=.5)
    b.fin("Fin", "paint", [(-3.4, 10.6), (-8.5, 11.7), (-14, 12.5), (-18.8, 12.9), (-18.8, 11.7), (-16.6, 7.0), (-10, 8.6)], .4)
    b.sheet("Wing", "carbon", [[(-15.6, 0), (-16.4, s * 4.4), (-15.0, s * 9.0), (-17.4, s * 9.0), (-18.6, s * 4.4), (-18.0, 0)]
                               for s in (1, -1)], 11.4, .35)
    b.sheet("Wing edge", "scarlet", [q for s in (1, -1)
                                     for q in strip([(-18.15, 0), (-18.75, s * 4.4), (-17.55, s * 9.0)], .32)], 11.5, .32)
    b.boxes("Wing frame", "carbon", [(-18, -14.8, *sorted((s * 9.0, s * 9.25)), 10.2, 12.3) for s in (1, -1)]
            + [(-17.6, -15.4, *sorted((s * 7.6, s * 7.9)), 7.6, 11.5) for s in (1, -1)], .05)
    b.boxes("Splitter", "carbon", [(13.8, 17.6, -6.8, 6.8, 1.5, 2.0), (-18.6, -16.5, -6.4, 6.4, 1.8, 3.2)])
    b.mirrors(6.2, 6.8, 8.9, 8.2)


if __name__ == "__main__":
    run("garage-car-fin", "Fin", build_car)
