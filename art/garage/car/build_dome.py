"""The white coupe with a domed bonnet: dome.blend, garage-car-dome.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, ellipse, materials, rounded, run, strip  # noqa: E402


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


class Dome(Shape):
    # A rounded coupe with a separate boot, a big glasshouse and a raised dome down the bonnet.
    square, cabin_square = 3.8, 4.4
    outline = [(-18.6, 6.6), (-17.4, 7.8), (-15.4, 9.0), (-13, 9.65), (-9.8, 9.65), (-6.4, 8.95), (-1, 8.7), (4.4, 8.8), (7.6, 9.5),
               (11.4, 9.75), (14.2, 9.2), (16.0, 8.1), (17.4, 6.4), (18.4, 4.4)]
    deck = [(-18.6, 8.7), (-15, 8.8), (-6, 8.1), (3, 7.8), (8, 7.4), (13, 6.7), (16.6, 5.8), (18.4, 5.0)]
    waist = [(-18.6, 6.6), (-15, 7.4), (-9, 7.3), (-5, 6.2), (2, 5.9), (7.4, 6.8), (13.4, 6.4), (16.4, 4.8), (18.4, 4.2)]
    bumps = [(-11.2, 8.3, .7, 4.6, 1.5), (11, 8.0, .6, 5, 1.6)]
    cabin_width = [(-15.9, 6.9), (-10, 6.8), (-4, 7.15), (1, 7.6), (6.0, 7.8)]
    cabin_top = [(-15.9, 8.8), (-10.2, 11.4), (-7.6, 11.9), (-2.4, 12.0), (-.8, 11.6), (6.0, 7.7)]

    def hull(self, x, y):
        body, deck = super().hull(x, y)
        # Wide at the windscreen, narrower towards the nose, and ending in a clear step.
        half = 4.0 - .19 * max(0, x - 5)
        rise = 1.0 * ease((half + .3 - abs(y)) / 1.5) * ease((12.3 - x) / .9) * ease((x - 2) / 4)
        return body + rise, deck + rise


def build_car(col):
    b = Builder(Dome(), col, materials(paint=colour(0xf2f3f4), paint_rough=.3, rim=(.62, .63, .66), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0), "cabin": ("Cabin", 0x3a4044, .45, 0, 1),
        "chrome": ("Lamp chrome", 0x9aa1a8, .2, .8, 1)}))
    b.body()
    b.wheels()
    b.underside()

    front = [(-.9, -5.5), (-.6, -3), (-.5, 0), (-.6, 3), (-.9, 5.5), (1.6, 6.15), (4.0, 6.85), (4.9, 5.4), (5.5, 2.8), (5.7, 0),
             (5.5, -2.8), (4.9, -5.4), (4.0, -6.85), (1.6, -6.15)]
    # The rear glass widens towards the boot, with round corners.
    rear = [(-9.5, -5.0), (-9.3, 0), (-9.5, 5.0), (-9.9, 5.45), (-12.3, 5.65), (-14.3, 5.95), (-14.85, 5.6), (-15.1, 3), (-15.2, 0),
            (-15.1, -3), (-14.85, -5.6), (-14.3, -5.95), (-12.3, -5.65), (-9.9, -5.45)]

    def inset(points, by):
        middle = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
        return [(p[0] - (by if p[0] > middle else -by), p[1] * (1 - by / 6)) for p in points]
    b.patch("Window surround", [front, rear], "ink", mirror=False, lift=.11, reach=1.8)
    b.patch("Windscreen", [inset(front, .28)], "glass", mirror=False, lift=.17, reach=2)
    b.patch("Rear glass", [inset(rear, .28)], "glass", mirror=False, lift=.17, reach=1.6)
    # The dashboard and seat tops show through the windscreen, with a wheel on the right as in the picture.
    b.patch("Dashboard", [rounded([(5.0, 0), (4.6, -4.4), (3.7, -5.8), (2.7, -5.2), (2.2, -3.4), (2.8, -1.6), (3.2, 0), (2.8, 1.6),
                                   (2.2, 3.4), (2.7, 5.2), (3.7, 5.8), (4.6, 4.4)], 3)], "cabin", mirror=False, lift=.21, reach=2)
    b.patch("Seat tops", [rounded([(.5, 1.6), (.7, 2.8), (.5, 4.0), (-.1, 4.1), (-.1, 1.5)], 3)], "cabin", lift=.21, reach=2)
    b.patch("Window seals", [rounded([(3.9, 7.62), (1.6, 6.95), (-2, 6.4), (-6, 6.05), (-9.4, 5.95), (-11.3, 6.25), (-9.6, 6.62),
                                      (-5, 6.95), (-1, 7.25), (2, 7.55)], 3)], "ink", lift=.10)
    b.patch("Side glass", [[(3.0, 7.46), (1.2, 7.0), (-3.4, 6.45), (-3.4, 6.95), (0, 7.2)],
                           [(-3.9, 6.9), (-3.9, 6.4), (-9.2, 6.12), (-10.4, 6.25), (-9.2, 6.52)]], "glass", lift=.16)
    b.fin("Aerial", "ink", [(-7.9, 11.7), (-8.4, 12.5), (-9.3, 12.6), (-9.3, 11.4)], .3)

    b.patch("Bonnet vents", [rounded([(7.5, 4.1), (7.6, 5.3), (8.6, 5.1), (9.0, 4.9), (8.9, 3.9), (8.2, 3.9)], 3)], "ink", lift=.10, cell=.35)
    b.patch("Vent slats", [[(x, 4.2), (x, 5.0), (x - .16, 5.0), (x - .16, 4.2)] for x in (8.65, 8.25)], "mesh", lift=.18, cell=.4)
    b.patch("Wipers", [q for line in ([(5.4, .4), (4.4, 5.2)], [(5.4, -5.0), (4.7, -.2)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.25)
    b.patch("Panel lines", [q for line in (
        [(15.4, 0), (15.3, 2.6), (14.9, 4.1), (11.0, 5.9), (4.6, 7.6)], [(4.4, 7.95), (8.0, 7.9), (12.0, 7.75)],
        [(-15.5, 6.45), (-16.8, 6.5), (-18.2, 6.3)], [(-15.7, 0), (-15.65, 3.6), (-15.4, 6.4)])
        for q in strip(line, .18)], "gap", lift=.09, cell=.5)
    b.patch("Fuel flap", strip(rounded([(-10.8, 7.5), (-10.8, 8.4), (-12.2, 8.4), (-12.2, 7.5)], 3)
                               + [(-10.8, 7.5)], .14), "gap", lift=.09, mirror=False)
    # Long swept-back lamps: dark inside, two ringed lenses and a bright edge.
    b.patch("Lamp housings", [rounded([(12.0, 8.75), (13.2, 8.5), (14.6, 7.0), (15.6, 5.0), (15.4, 4.7), (14.2, 5.7), (12.9, 7.3)], 3)],
            "ink", lift=.12, cell=.4)
    b.patch("Lamp rings", [ellipse(13.15, 7.75, .52, .46, n=14), ellipse(14.2, 6.45, .52, .46, n=14)], "chrome", lift=.19, cell=.4)
    b.patch("Lamps", [ellipse(13.15, 7.75, .3, .26, n=12), ellipse(14.2, 6.45, .3, .26, n=12)], "lamp", lift=.25, cell=.4)
    b.patch("Lamp edges", strip([(12.5, 8.45), (13.5, 7.95), (14.7, 6.55), (15.35, 5.2)], .13), "lamp", lift=.2, cell=.4)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    # The nose: twin low openings, a wide intake under them and a black splitter with upturned corners.
    # The nose: two slim openings that also show from above, over a white shelf, dark corner intakes and a
    # deep carbon splitter that follows the curve of the bumper.
    b.boxes("Nose", "paint", [(15.8, 18.45, -4.5, 4.5, 2.9, 4.9)], .35)
    b.patch("Grille", [rounded([(16.0, .45), (15.95, 2.0), (15.75, 3.7), (16.2, 3.9), (16.75, 3.5), (16.9, 2.0), (16.9, .45)], 3)],
            "gap", lift=.1, cell=.4)
    b.patch("Grille bars", [[(x, .7), (x - .1, 3.4), (x - .22, 3.4), (x - .12, .7)] for x in (16.65, 16.35)], "mesh", lift=.17, cell=.5)
    b.boxes("Lower intake", "gap", [(17.6, 18.62, -3.9, 3.9, 2.4, 3.5)], .1)
    b.patch("Corner intakes", [[(17.35, 5.0), (16.5, 7.2), (15.6, 8.2), (16.0, 7.0), (16.9, 5.0)]], "gap", lift=.1, cell=.4)
    rim = [(14.2, 9.85), (15.6, 9.55), (16.9, 8.4), (18.0, 6.4), (18.7, 3.8), (19, 0)]
    b.sheet("Splitter", "carbon", [[(x, -y) for x, y in rim] + rim[-2::-1]], 1.75, .45)
    b.sheet("Corner blades", "carbon", [[(x, s * y) for x, y in ((14.2, 9.85), (15.6, 9.55), (16.9, 8.4), (16.5, 8.0), (15.3, 9.0), (14.2, 9.3))]
                                        for s in (1, -1)], 2.2, 1.5)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.2, 9.3, 1.9, 2.7), .2)
    b.boxes("Wing vents", "ink", both(5.6, 6.9, 8.6, 9.2, 4.6, 5.5), .08)
    b.boxes("Door lines", "gap", both(4.6, 4.8, 8.4, 8.88, 2.7, 5.7) + both(-4.6, -4.4, 8.5, 8.88, 2.7, 6.0), 0)
    b.boxes("Door handles", "silver", both(-4.0, -2.6, 8.5, 8.92, 5.3, 5.6), .05)

    # The tail: a boot lid that kicks up into a lip with a small blade at each end.
    b.boxes("Tail panel", "paint", [(-18.75, -17.0, -6.9, 6.9, 3.6, 8.4)], .3)
    lip = [(-16.9, 6.35), (-18.4, 6.3), (-18.85, 5.0), (-19, 0)]
    b.sheet("Boot lip", "paint", [lip + [(x, -y) for x, y in lip[-2::-1]] + [(-17.4, -3.5), (-17.5, 0), (-17.4, 3.5)]], 8.8, .5)
    b.boxes("Boot blades", "ink", both(-18.95, -17.0, 6.3, 6.42, 8.6, 10.1), .03)
    b.boxes("Tail lamps", "tail", both(-18.9, -18.5, 3.2, 6.7, 6.2, 7.7), .15)
    b.patch("Tail lamps on top", [[(-16.3, 7.8), (-17.4, 7.4), (-17.9, 6.8), (-17.0, 6.8)]], "tail", lift=.12)
    b.boxes("Rear bumper", "ink", [(-18.8, -16.4, -7.0, 7.0, 2.0, 3.7)], .25)
    b.discs("Tailpipes", "silver", [(-18.98, -17, y, 2.9, .5) for y in (.75, 2.0)])
    b.mirrors(1.5, 7.2, 8.95, 8.9)


if __name__ == "__main__":
    run("garage-car-dome", "Dome", build_car)
