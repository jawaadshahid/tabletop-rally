"""The Garage Shed's blue hypercar: hyper.blend, garage-car-hyper.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, ellipse, materials, rounded, run, strip  # noqa: E402


class Hyper(Shape):
    # Half width of the body, height of its spine, height where the sides begin.
    outline = [(-19, 6.6), (-18.2, 8.0), (-16.4, 9.1), (-13.6, 9.6), (-8, 9.65), (-4, 9.3), (0, 8.9), (4.2, 8.5),
               (6.5, 8.9), (10.6, 9.6), (13.0, 9.15), (15.2, 7.8), (16.8, 5.9), (17.9, 4.0), (18.6, 2.3), (19, 1.0)]
    deck = [(-19, 7.2), (-15, 7.9), (-9, 7.6), (-3, 7.0), (3, 6.7), (9, 6.3), (13, 5.5), (16.5, 4.5), (19, 3.3)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 6.7), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    # Swellings: x, y (both sides), height, length, width. Front arches, rear haunches and the channels inside them,
    # a raised nose with a channel either side.
    bumps = [(10.6, 7.4, 2.1, 5.0, 1.9), (-12.0, 8.0, 1.8, 6.0, 1.7), (-11, 5.6, -.7, 5.5, 1.2), (13.5, 0, .7, 5.5, 1.6),
             (11, 3.9, -.7, 4.5, 1.4)]
    # The cabin, a teardrop that runs back over the engine: half width at its foot, height of the roof line.
    cabin_width = [(-17.5, 1.9), (-13, 2.9), (-8, 4.6), (-3.5, 6.3), (1.5, 7.0), (5, 6.8), (7.8, 5.4), (10.4, 3.2)]
    cabin_top = [(-17.5, 7.7), (-13, 8.9), (-8, 10.2), (-3, 11.0), (1.5, 11.0), (4.5, 9.7), (7.5, 7.9), (10.4, 6.2)]


def build_car(col):
    b = Builder(Hyper(), col, materials(paint=(.002, .075, .46), paint_metal=.35, paint_rough=.32, rim=(.05, .05, .055)))
    b.body()
    b.wheels()
    b.underside()
    b.patch("Windscreen", [rounded([(2.6, -5.0), (2.9, 0), (2.6, 5.0), (5.0, 6.0), (7.6, 4.6), (9.5, 2.2), (9.9, 0),
                                    (9.5, -2.2), (7.6, -4.6), (5.0, -6.0)])], "glass", mirror=False, reach=2.4)
    b.patch("Side glass", [[(4.2, 6.3), (1.5, 5.75), (-1.5, 5.25), (-3.6, 5.0), (-3.0, 5.75), (0, 6.45), (3, 6.72)]], "glass")
    b.patch("Engine glass", [[(-6.3, -3.75), (-6.0, 0), (-6.3, 3.75), (-10.5, 2.95), (-15.0, 1.75), (-15.9, 1.1),
                              (-15.9, -1.1), (-15.0, -1.75), (-10.5, -2.95)]], "glass", mirror=False, reach=1.6)
    b.patch("Engine", [[(-8.0, .3), (-8.0, 1.7), (-13.8, 1.0), (-13.8, .3)]], "mesh", lift=.10)
    b.patch("Engine ribs", [[(x, .4), (x, 1.5 + (x + 9) * .09), (x - .35, 1.5 + (x + 9) * .09), (x - .35, .4)]
                            for x in (-8.8, -10, -11.2, -12.4)], "silver", lift=.13)
    b.patch("Rear intakes", [rounded([(-7.6, 7.7), (-9.5, 6.7), (-12.5, 6.75), (-14.2, 7.3), (-12, 7.75), (-9.5, 8.2)])],
            "carbon", lift=.06)
    b.patch("Nose vent", [rounded([(12.6, -2.6), (12.9, 0), (12.6, 2.6), (14.6, 2.4), (16.0, 1.9), (15.8, 0), (16.0, -1.9),
                                   (14.6, -2.4)], 3)], "carbon", mirror=False)
    b.patch("Nose vent blade", [[(13.9, -2.3), (13.9, 2.3), (14.5, 2.2), (14.5, -2.2)]], "paint", lift=.35, mirror=False)
    b.patch("Lamp glass", [rounded([(10.6, 8.9), (12.6, 8.55), (15.2, 6.7), (15.9, 5.5), (14.6, 6.0), (12.6, 7.5)])],
            "carbon", lift=.1)
    b.patch("Lamp glow", strip([(11.8, 8.45), (13.2, 7.75), (14.8, 6.4)], .32), "lamp", lift=.2)
    b.patch("Tail lamps", [ellipse(-17.4, 7.0, .6, .85, .3)], "tail", lift=.14)
    b.patch("Tail strip", strip([(-18.4, 0), (-18.3, 6.0)], .5), "carbon", lift=.1)
    b.patch("Door vents", [[(5.2, 7.7), (6.4, 8.6), (8.0, 8.9), (6.8, 7.9)]], "carbon", lift=.08)
    # Wide enough to stay whole at toy size, like the coupe's.
    b.patch("Panel lines", [q for line in (
        [(-3.9, 0), (-4.0, 5.0), (-3.7, 9.0)],
        [(2.4, 1.9), (-3.8, 2.2)],
        [(16.2, 2.4), (13, 3.1), (10.3, 2.9)],
        [(4.6, 6.8), (5.6, 8.4)],
        [(-6.1, 4.0), (-15.6, 2.1)]) for q in strip(line, .24)], "gap", lift=.06, cell=.5)
    b.boxes("Splitter", "carbon", [(13.8, 17.6, -5.6, 5.6, 1.6, 2.0), (-18.8, -16.5, -6.2, 6.2, 1.8, 3.0),
                                   (-19, -17.6, -6.8, 6.8, 7.75, 8.0)])
    b.mirrors(4.4, 7.2, 9.0, 8.2)


if __name__ == "__main__":
    run("garage-car-hyper", "Hyper", build_car)
