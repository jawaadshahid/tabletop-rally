"""The Garage Shed's blue hypercar: hyper.blend, garage-car-hyper.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, ellipse, materials, rounded, run, strip  # noqa: E402


class Hyper(Shape):
    # Half width of the body, height of its spine, height where the sides begin.
    outline = [(-19, 6.6), (-18.2, 8.0), (-16.4, 9.1), (-13.6, 9.6), (-8, 9.65), (-4, 9.3), (0, 8.9), (4.2, 8.5), (6.5, 8.9), (10.6, 9.6), (13.0, 9.15), (15.2, 7.8), (16.8, 5.9), (17.75, 4.0), (18.35, 2.3), (18.75, 1.0)]
    deck = [(-19, 7.2), (-15, 7.9), (-9, 7.6), (-3, 7.0), (3, 6.7), (9, 6.3), (13, 5.5), (16.5, 5.0), (19, 4.2)]
    chin = .8
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.6), (0, 5.9), (7, 6.4), (11, 7.4),
             (14, 6.0), (16.5, 4.9), (19, 4.1)]
    # Swellings: x, y (both sides), height, length, width. Front arches, rear haunches and the channels inside them,
    # a raised nose with a channel either side.
    bumps = [(10.6, 7.5, 2.1, 5.0, 2.2), (-12.0, 8.0, 1.8, 6.0, 1.7), (-11, 5.6, -.7, 5.5, 1.2), (13.5, 0, .7, 5.5, 1.6),
             (11, 3.9, -.7, 4.5, 1.4)]
    # The cabin, a teardrop that runs back over the engine: half width at its foot, height of the roof line.
    cabin_width = [(-17.5, 2.4), (-13, 3.8), (-8, 5.8), (-3.5, 7.2), (1.5, 7.6), (5, 7.4), (10.4, 6.0)]
    belt = [(-6, 7.2), (6, 6.6)]
    lean = .42
    ease = 2.8
    roofline = [(-17.5, 7.4), (-8, 10.4), (-2.6, 11.4), (1.8, 11.4), (10.0, 6.5)]


def build_car(col):
    b = Builder(Hyper(), col, materials(paint=(.002, .075, .46), paint_metal=.35, paint_rough=.32, rim=(.05, .05, .055)))
    b.body()
    b.wheels()
    b.underside()
    b.windows((-5.2, 99, 1.2), rear=False, surround='gap')
    b.patch("Engine glass", [[(-6.3, -3.75), (-6.0, 0), (-6.3, 3.75), (-10.5, 2.95), (-15.0, 1.75), (-15.9, 1.1),
                              (-15.9, -1.1), (-15.0, -1.75), (-10.5, -2.95)]], "glass", mirror=False, reach=1.6)
    b.patch("Engine", [[(-8.0, .3), (-8.0, 1.7), (-13.8, 1.0), (-13.8, .3)]], "mesh", lift=.10)
    b.patch("Engine ribs", [[(x, .4), (x, 1.5 + (x + 9) * .09), (x - .35, 1.5 + (x + 9) * .09), (x - .35, .4)]
                            for x in (-8.8, -10, -11.2, -12.4)], "silver", lift=.13)
    b.patch("Rear intakes", [rounded([(-7.6, 7.7), (-9.5, 6.7), (-12.5, 6.75), (-14.2, 7.3), (-12, 7.75), (-9.5, 8.2)])],
            "carbon", lift=.06)
    b.patch("Tail lamps", [ellipse(-17.4, 7.0, .6, .85, .3)], "tail", lift=.14)
    b.patch("Tail strip", strip([(-18.4, 0), (-18.3, 6.0)], .5), "carbon", lift=.1)
    b.lip("carbon")
    b.boxes("Diffuser", "carbon", [(-18.8, -16.5, -6.2, 6.2, 1.8, 3.0), (-19, -17.6, -6.8, 6.8, 7.75, 8.0)])
    b.boxes("Skirts", "carbon", [(-7.2, 6.6, *sorted((s * 8.0, s * 9.0)), 1.8, 2.5) for s in (1, -1)], .15)
    b.mirrors(4.4, 7.2, 9.0, 8.2)


if __name__ == "__main__":
    run("garage-car-hyper", "Hyper", build_car)
