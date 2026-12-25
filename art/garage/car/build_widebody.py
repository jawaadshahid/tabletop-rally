"""The black wide-body muscle car with twin yellow stripes: widebody.blend, garage-car-widebody.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, rounded, run, strip  # noqa: E402

MOUTH = 13.9        # where the bonnet scoop ends in an opening that faces forwards


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


class Widebody(Shape):
    # A long square-shouldered body with bolted-on arches, a broad flat roof and a short boot.
    square, cabin_square = 4.6, 4.4
    outline = [(-18.4, 7.6), (-17, 8.3), (-15.6, 8.7), (-14.8, 9.5), (-13.4, 9.85), (-9.4, 9.85), (-7.8, 9.4), (-6.8, 8.85), (0, 8.75),
               (6.4, 8.8), (7.2, 9.4), (8.6, 9.85), (13.2, 9.85), (14.8, 9.5), (15.6, 8.8), (17, 8.4), (18.0, 7.7)]
    deck = [(-18.4, 8.5), (-14, 8.7), (-6, 8.1), (3, 7.9), (10, 7.6), (15, 7.1), (18.0, 6.3)]
    waist = [(-18.4, 6.8), (-14.8, 7.5), (-8.6, 7.5), (-6, 6.5), (4, 6.2), (7.4, 7.0), (14.4, 6.8), (18.0, 5.5)]
    bumps = [(-10.8, 7.6, .5, 5, 1.4)]
    folds = [(5.4, 6.9, 13.4, 5.8, .35, 1.1)]
    cabin_width = [(-15.6, 6.1), (-11, 6.7), (-5, 7.4), (0, 7.8), (5.9, 7.9)]
    cabin_top = [(-15.6, 8.7), (-12.8, 10.9), (-10, 11.6), (-4, 11.9), (-2, 11.6), (5.9, 7.9)]
    cuts = (MOUTH - .02, MOUTH + .12, -15.2, 7.8)

    def hull(self, x, y):
        body, deck = super().hull(x, y)
        rise = .8 * ease((3.3 - abs(y)) / .8) * ease((x - 4) / 7) * max(0, min(1, (MOUTH + .1 - x) / .1))
        return body + rise, deck + rise


def build_car(col):
    b = Builder(Widebody(), col, materials(paint=colour(0x0d0e10), paint_rough=.3, rim=(.06, .06, .065), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0), "yellow": ("Yellow stripe", 0xffc400, .3, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()

    for name, low, high in (("Stripe left", .35, 2.55), ("Stripe right", -2.55, -.35)):
        for part, start, end in (("bonnet", 5.4, MOUTH - .05), ("nose", MOUTH + .15, 15.6), ("roof and boot", -17.6, -1.8)):
            b.band(f"{name}, {part}", "yellow", lambda x, v=low: v, lambda x, v=high: v, start, end, lift=.07)

    front = [(-1.9, -6.0), (-1.5, 0), (-1.9, 6.0), (4.0, 7.2), (5.0, 5.4), (5.6, 0), (5.0, -5.4), (4.0, -7.2)]
    rear = [(-12.6, -5.5), (-12.4, 0), (-12.6, 5.5), (-14.6, 5.1), (-15.1, 3.6), (-15.3, 0), (-15.1, -3.6), (-14.6, -5.1)]

    def inset(points, by):
        middle = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
        return [(p[0] - (by if p[0] > middle else -by), p[1] * (1 - by / 6)) for p in points]
    b.patch("Window surround", [front, rear], "ink", mirror=False, lift=.13, reach=1.8)
    b.patch("Windscreen", [inset(front, .26)], "glass", mirror=False, lift=.19, reach=2)
    b.patch("Rear glass", [inset(rear, .24)], "glass", mirror=False, lift=.19, reach=1.4)
    b.patch("Window seals", [rounded([(2.0, 7.65), (-1, 6.95), (-5, 6.4), (-9, 6.1), (-10.6, 6.25), (-9, 6.7), (-5, 7.15), (-1, 7.6)], 3)],
            "ink", lift=.10)
    b.patch("Side glass", [[(1.2, 7.48), (-1, 7.08), (-5.4, 6.52), (-5.4, 7.0), (-1, 7.48)],
                           [(-5.9, 6.94), (-5.9, 6.48), (-9, 6.25), (-9.9, 6.32), (-9, 6.58)]], "glass", lift=.16)
    b.patch("Bonnet nostrils", [rounded([(11.5, 6.9), (12.9, 6.4), (13.1, 4.7), (12.2, 4.6), (11.6, 5.6)], 3)], "ink", lift=.10, cell=.4)
    b.patch("Nostril mesh", [[(12.0, 6.4), (12.6, 6.2), (12.8, 4.9), (12.4, 4.9)]], "mesh", lift=.18, cell=.4)
    b.patch("Wipers", [q for line in ([(5.3, .4), (4.3, 5.4)], [(5.3, -5.2), (4.6, -.2)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.27)
    b.patch("Panel lines", [q for line in (
        [(15.8, 0), (15.6, 4.0), (15.3, 7.4), (4.6, 7.95)], [(-15.7, 5.9), (-17.6, 6.5)])
        for q in strip(line, .18)], "gap", lift=.09, cell=.5)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    lip = b.car.skin(MOUTH + .2, 0)
    b.boxes("Scoop mouth", "gap", [(MOUTH - .3, MOUTH + .16, -2.6, 2.6, lip + .05, lip + .68)], .05)

    # A flat square face: a full-width slot with round lamps set into it, over a painted bumper and a black chin.
    b.boxes("Nose", "paint", [(16.6, 18.3, -7.6, 7.6, 2.8, 6.2)], .3)
    b.boxes("Grille", "gap", [(17.6, 18.5, -7.2, 7.2, 4.5, 5.75)], .15)
    b.boxes("Grille bar", "mesh", [(18.4, 18.56, -3.8, 3.8, 5.05, 5.2)], 0)
    b.discs("Lamp rings", "silver", [(18.3, 18.6, y, 5.12, .58) for y in (4.7, 6.4)])
    b.discs("Lamps", "lamp", [(18.4, 18.68, y, 5.12, .46) for y in (4.7, 6.4)])
    b.boxes("Front bumper", "paint", [(16.2, 18.7, -8.0, 8.0, 2.9, 4.3)], .35)
    b.boxes("Lower intake", "gap", [(17.8, 18.78, -5.0, 5.0, 2.4, 3.2)], .1)
    b.sheet("Splitter", "ink", [[(14.8, -9.6), (16.8, -9.0), (18.4, -7.0), (19, -3.4), (19, 3.4), (18.4, 7.0), (16.8, 9.0), (14.8, 9.6),
                                 (14.8, 0)]], 1.75, .5)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.2, 9.3, 1.9, 2.8), .2)
    b.boxes("Door lines", "gap", both(4.4, 4.6, 8.4, 8.92, 2.8, 6.0) + both(-5.4, -5.2, 8.4, 8.96, 2.8, 6.2), 0)
    b.boxes("Door handles", "paint", both(-4.8, -3.2, 8.5, 9.02, 5.6, 5.95), .08)

    # The tail: a broad black spoiler over a full-width lamp bar.
    b.sheet("Spoiler", "ink", [[(-19, -3.0), (-18.9, -6.4), (-18.4, -7.5), (-17.0, -7.5), (-17.2, 0), (-17.0, 7.5), (-18.4, 7.5),
                                  (-18.9, 6.4), (-19, 3.0)]], 8.95, .5)
    b.boxes("Spoiler feet", "ink", [(-18.3, -17.3, y - .4, y + .4, 7.6, 9.1) for y in (-6.6, 0, 6.6)], .1)
    b.boxes("Tail panel", "ink", [(-18.6, -17.4, -7.4, 7.4, 5.2, 7.6)], .2)
    b.boxes("Tail lamps", "tail", both(-18.8, -18.4, .5, 6.9, 5.9, 7.0), .15)
    b.boxes("Rear bumper", "paint", [(-18.8, -16.4, -8.0, 8.0, 3.3, 5.2)], .35)
    b.boxes("Rear valance", "ink", [(-18.6, -16.4, -7.4, 7.4, 2.0, 3.3)], .15)
    b.discs("Tailpipes", "silver", [(-18.95, -17, 5.2, 2.7, .6)])
    b.mirrors(1.6, 7.7, 8.95, 8.9)


if __name__ == "__main__":
    run("garage-car-widebody", "Widebody", build_car)
