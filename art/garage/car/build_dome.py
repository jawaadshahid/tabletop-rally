"""The white coupe with a domed bonnet: dome.blend, garage-car-dome.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, rounded, run, strip  # noqa: E402


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


class Dome(Shape):
    # A rounded coupe with a separate boot, a big glasshouse and a raised dome down the bonnet.
    square, cabin_square = 3.8, 3.8
    outline = [(-18.6, 6.6), (-17.4, 7.8), (-15.4, 9.0), (-13, 9.65), (-9.8, 9.65), (-6.4, 8.95), (-1, 8.7), (4.4, 8.8), (7.6, 9.5),
               (11.4, 9.75), (14.2, 9.2), (16.2, 7.8), (17.6, 5.9), (18.4, 4.2)]
    deck = [(-18.6, 8.7), (-15, 8.8), (-6, 8.1), (3, 7.8), (8, 7.4), (13, 6.7), (16.6, 5.8), (18.4, 5.0)]
    waist = [(-18.6, 6.6), (-15, 7.4), (-9, 7.3), (-5, 6.2), (2, 5.9), (7.4, 6.8), (13.4, 6.4), (16.4, 4.8), (18.4, 4.2)]
    bumps = [(-11.2, 8.3, .7, 4.6, 1.5), (11, 8.0, .6, 5, 1.6)]
    cabin_width = [(-15.8, 6.0), (-10, 6.6), (-4, 7.2), (1, 7.5), (6.0, 7.5)]
    cabin_top = [(-15.8, 8.8), (-10.2, 11.4), (-7.6, 11.9), (-2.4, 12.0), (-.8, 11.6), (6.0, 7.7)]

    def hull(self, x, y):
        body, deck = super().hull(x, y)
        half = 3.5 - .2 * max(0, x - 5)
        rise = .75 * ease((half - abs(y)) / .9) * ease((12.2 - x) / 1.3) * ease((x - 3) / 2)
        return body + rise, deck + rise


def build_car(col):
    b = Builder(Dome(), col, materials(paint=colour(0xf2f3f4), paint_rough=.3, rim=(.62, .63, .66), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0)}))
    b.body()
    b.wheels()
    b.underside()

    front = [(-.5, -5.7), (-.2, 0), (-.5, 5.7), (4.4, 6.75), (5.2, 5.2), (5.7, 0), (5.2, -5.2), (4.4, -6.75)]
    rear = [(-9.9, -5.4), (-9.6, 0), (-9.9, 5.4), (-14.4, 5.1), (-14.8, 0), (-14.4, -5.1)]

    def inset(points, by):
        middle = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
        return [(p[0] - (by if p[0] > middle else -by), p[1] * (1 - by / 6)) for p in points]
    b.patch("Window surround", [front, rear], "ink", mirror=False, lift=.11, reach=1.8)
    b.patch("Windscreen", [inset(front, .28)], "glass", mirror=False, lift=.17, reach=2)
    b.patch("Rear glass", [inset(rear, .28)], "glass", mirror=False, lift=.17, reach=1.6)
    b.patch("Window seals", [rounded([(2.9, 7.3), (0, 6.6), (-5, 6.1), (-9.4, 5.85), (-11.4, 6.05), (-9.4, 6.5), (-4, 7.0), (0, 7.32)], 3)],
            "ink", lift=.10)
    b.patch("Side glass", [[(2.0, 7.14), (0, 6.75), (-3.2, 6.4), (-3.2, 6.9), (0, 7.2)],
                           [(-3.7, 6.84), (-3.7, 6.36), (-9.2, 6.0), (-10.4, 6.12), (-9.2, 6.38)]], "glass", lift=.16)
    b.fin("Aerial", "ink", [(-7.9, 11.7), (-8.4, 12.5), (-9.3, 12.6), (-9.3, 11.4)], .3)

    b.patch("Bonnet vents", [[(7.6, 4.0), (7.6, 5.1), (8.8, 4.9), (8.8, 3.8)]], "gap", lift=.10, cell=.4)
    b.patch("Vent slats", [[(x, 4.0), (x, 4.95), (x - .16, 4.95), (x - .16, 4.0)] for x in (8.5, 8.05)], "mesh", lift=.18, cell=.4)
    b.patch("Wipers", [q for line in ([(5.4, .4), (4.4, 5.2)], [(5.4, -5.0), (4.7, -.2)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.25)
    b.patch("Panel lines", [q for line in (
        [(15.5, 0), (15.3, 3.6), (13.6, 5.6), (9.6, 7.0), (5.4, 7.6)], [(-15.6, 0), (-15.6, 6.2), (-17.8, 6.3)])
        for q in strip(line, .18)], "gap", lift=.09, cell=.5)
    b.patch("Fuel flap", strip(rounded([(-10.8, 7.5), (-10.8, 8.4), (-12.2, 8.4), (-12.2, 7.5)], 3)
                               + [(-10.8, 7.5)], .14), "gap", lift=.09, mirror=False)
    b.patch("Lamp housings", [rounded([(12.3, 8.7), (13.6, 8.3), (15.2, 6.4), (15.7, 4.8), (14.6, 5.6), (13.0, 7.6)], 3)], "ink", lift=.12)
    b.patch("Lamps", [[(x + .5 * u, y + .5 * v) for u, v in ((1, 0), (.7, .7), (0, 1), (-.7, .7), (-1, 0), (-.7, -.7), (0, -1), (.7, -.7))]
                      for x, y in ((13.2, 8.0), (14.35, 6.7))], "lamp", lift=.2, cell=.4)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    # The nose: twin low openings, a wide intake under them and a black splitter with upturned corners.
    b.boxes("Nose", "paint", [(15.8, 18.4, -4.4, 4.4, 2.9, 5.0)], .3)
    b.boxes("Grille", "gap", both(17.6, 18.6, .3, 3.4, 3.95, 4.9), .2)
    b.boxes("Grille bars", "mesh", both(18.5, 18.68, .5, 3.2, 4.35, 4.48), 0)
    b.boxes("Lower intake", "gap", [(17.6, 18.58, -3.8, 3.8, 2.6, 3.5)], .1)
    b.sheet("Splitter", "ink", [[(14.4, -9.8), (16.4, -9.1), (18.2, -6.2), (19, -3.0), (19, 3.0), (18.2, 6.2), (16.4, 9.1), (14.4, 9.8),
                                 (14.4, 0)]], 1.75, .45)
    b.sheet("Corner blades", "ink", [[(14.5, s * 9.75), (16.4, s * 9.05), (17.7, s * 7.0), (17.3, s * 6.6), (14.5, s * 8.9)]
                                     for s in (1, -1)], 2.2, 1.1)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.2, 9.3, 1.9, 2.7), .2)
    b.boxes("Wing vents", "ink", both(5.6, 6.9, 8.6, 9.2, 4.6, 5.5), .08)
    b.boxes("Door lines", "gap", both(4.6, 4.8, 8.4, 8.88, 2.7, 5.7) + both(-4.6, -4.4, 8.5, 8.88, 2.7, 6.0), 0)
    b.boxes("Door handles", "silver", both(-4.0, -2.6, 8.5, 8.92, 5.3, 5.6), .05)

    # The tail: a boot lid that kicks up into a lip with a small blade at each end.
    b.boxes("Tail panel", "paint", [(-18.75, -17.0, -6.9, 6.9, 3.6, 8.4)], .3)
    b.sheet("Boot lip", "paint", [[(-19, -4.8), (-18.7, -6.3), (-16.9, -6.3), (-17.3, 0), (-16.9, 6.3), (-18.7, 6.3), (-19, 4.8)]], 8.75, .45)
    b.boxes("Boot blades", "ink", both(-19, -16.7, 6.25, 6.45, 8.4, 9.9), .04)
    b.boxes("Tail lamps", "tail", both(-18.9, -18.5, 3.2, 6.7, 6.2, 7.7), .15)
    b.patch("Tail lamps on top", [[(-16.3, 7.8), (-17.4, 7.4), (-17.9, 6.8), (-17.0, 6.8)]], "tail", lift=.12)
    b.boxes("Rear bumper", "ink", [(-18.8, -16.4, -7.0, 7.0, 2.0, 3.7)], .25)
    b.discs("Tailpipes", "silver", [(-18.98, -17, y, 2.9, .5) for y in (.75, 2.0)])
    b.mirrors(1.8, 7.3, 8.95, 8.8)


if __name__ == "__main__":
    run("garage-car-dome", "Dome", build_car)
