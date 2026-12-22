"""The Garage Shed's pale blue and orange endurance classic: endurance.blend, garage-car-endurance.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, ellipse, materials, rounded, run, strip  # noqa: E402


class Endurance(Shape):
    # Low and wide, with a cut-off tail as broad as the car.
    outline = [(-19, 7.5), (-18.3, 8.3), (-16, 9.1), (-13, 9.65), (-10, 9.7), (-5.5, 9.0), (0, 8.7), (5, 8.8), (11, 9.6),
               (14.2, 8.9), (16.4, 7.4), (17.8, 5.6), (18.6, 3.9), (19, 2.4)]
    deck = [(-19, 8.0), (-15, 8.2), (-9, 7.7), (-3, 7.0), (4, 6.7), (10, 6.2), (14, 5.2), (17, 4.2), (19, 3.2)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 7.0), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    bumps = [(11.3, 7.7, 2.1, 4.4, 2.6), (-11.2, 7.6, 1.5, 5.4, 2.2), (13.5, 0, -.3, 4, 3)]
    cabin_width = [(-17.5, 5.4), (-12, 6.1), (-6, 6.5), (0, 6.9), (4, 7.4), (8.7, 5.6)]
    cabin_top = [(-17.5, 8.1), (-12.4, 9.2), (-7, 10.5), (-2.5, 11.1), (.8, 10.9), (4.8, 8.8), (8.7, 6.7)]


def seven(x, y, size):
    """A racing 7 that reads the right way up from behind the car."""
    return strip([(x + size, y + .62 * size), (x + size, y - .62 * size)], .42 * size) + strip(
        [(x + .95 * size, y - .5 * size), (x - size, y + .22 * size)], .42 * size)


def build_car(col):
    b = Builder(Endurance(), col, materials(paint=colour(0x7fb4dc), rim=(.75, .5, .16), extra={
        "orange": ("Stripe", 0xf27a08, .3, 0, 1), "white": ("Roundel", 0xf2f2ee, .3, 0, 1), "ink": ("Ink", 0x0b0c0e, .3, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()
    b.band("Stripe edge", "ink", lambda x: -2.15, lambda x: 2.15, -18.9, 18.7, lift=.05)
    b.band("Stripe", "orange", lambda x: -1.8, lambda x: 1.8, -18.9, 18.8, lift=.08)
    b.patch("Windscreen", [rounded([(1.2, -5.4), (1.7, 0), (1.2, 5.4), (4.2, 6.6), (6.2, 6.2), (7.8, 3.6), (8.4, 0), (7.8, -3.6),
                                    (6.2, -6.2), (4.2, -6.6)])], "glass", lift=.13, mirror=False, reach=2.4)
    b.patch("Side glass", [[(3.4, 7.05), (.8, 6.35), (-5.2, 6.0), (-4.6, 6.35), (-1, 6.72), (2, 7.05)]], "glass", lift=.1)
    b.patch("Rear glass", [rounded([(-7.0, -4.6), (-6.8, 0), (-7.0, 4.6), (-7.8, 5.3), (-11.6, 5.2), (-12.3, 4.5), (-12.4, 0),
                                    (-12.3, -4.5), (-11.6, -5.2), (-7.8, -5.3)], 4)], "glass", lift=.13, mirror=False, reach=1.6)
    b.patch("Intake stacks", [ellipse(x, 1.0, .55, .55) for x in (-8.6, -10.0, -11.4)], "silver", lift=.2)
    b.patch("Rear vent", [[(-13.3, -2.3), (-13.3, 2.3), (-16.0, 2.3), (-16.0, -2.3)]], "silver", lift=.14, mirror=False)
    b.patch("Rear vent holes", [rounded([(x, y - .55), (x, y + .55), (x - .62, y + .55), (x - .62, y - .55)], 3)
                                for x in (-13.5, -14.35, -15.2) for y in (-1.5, 0, 1.5)], "ink", lift=.2, mirror=False)
    b.patch("Side scoops", [rounded([(-6.2, 7.2), (-6.6, 8.1), (-9.8, 8.0), (-11.2, 7.5), (-9.6, 7.0)])], "ink", lift=.08)
    b.patch("Nose intake", [[(13.9, -3.1), (13.9, 3.1), (15.9, 2.7), (15.9, -2.7)]], "ink", lift=.13, mirror=False)
    b.patch("Nose fans", [ellipse(14.9, 1.35, .8, 1.05)], "mesh", lift=.18)
    b.patch("Lamp covers", [[(16.0, 4.3), (15.0, 7.1), (15.9, 7.25), (17.1, 5.9), (17.5, 4.5)]], "glass", lift=.1)
    b.patch("Lamp bowls", [ellipse(16.1, 6.2, .68, .68)], "silver", lift=.18)
    b.patch("Lamps", [ellipse(16.1, 6.2, .36, .36)], "lamp", lift=.24)
    b.patch("Fuel caps", [ellipse(7.6, 6.9, .85, .8)], "silver", lift=.16)
    b.patch("Roundels", [ellipse(11.3, 0, 2.2, 2.2, n=36), ellipse(-15.2, 5.6, 2.1, 2.1, n=36)], "white", lift=.13, mirror=False)
    b.patch("Numbers", seven(11.3, 0, 1.3) + seven(-15.2, 5.6, 1.2), "ink", lift=.18, mirror=False)
    b.patch("Tail lamps", [ellipse(-18.3, 5.6, .35, .7)], "tail", lift=.14)
    b.patch("Panel lines", [q for line in (
        [(-6.0, 2.2), (-5.9, 5.8), (-5.6, 8.6)], [(12.7, 2.2), (12.7, 4.6), (17.0, 4.1)],
        [(1.0, 2.2), (.6, 5.0), (-.6, 6.0)]) for q in strip(line, .22)], "gap", lift=.06, cell=.5)
    b.boxes("Splitter", "carbon", [(14.5, 18.2, -5.2, 5.2, 1.5, 1.9), (-18.8, -16.8, -6.4, 6.4, 2.0, 3.6)])
    b.mirrors(4.6, 7.2, 9.0, 8.2, "orange")


if __name__ == "__main__":
    run("garage-car-endurance", "Endurance", build_car)
