"""The Garage Shed's red classic: classic.blend, garage-car-classic.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, ellipse, materials, rounded, run, strip  # noqa: E402


class Classic(Shape):
    # Small cabin, tall front wings that end in round lamps, and wide hips.
    square, cabin_square = 2.7, 3.2
    outline = [(-19, 5.4), (-18.2, 6.9), (-16, 8.1), (-13.8, 9.1), (-11.2, 9.75), (-8, 9.75), (-5.4, 9.0), (-3, 8.3), (2, 8.1),
               (6.2, 8.2), (8.4, 8.9), (11.4, 9.4), (14.6, 9.0), (16.8, 8.2), (18.2, 7.0), (18.8, 5.2), (19, 4.0)]
    deck = [(-19, 5.6), (-16, 7.0), (-12, 7.8), (-5, 7.4), (3, 6.8), (8, 6.6), (13, 5.7), (17, 4.7), (19, 3.8)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 7.0), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    bumps = [(12.6, 6.9, 2.3, 5.6, 1.6), (10.9, 8.9, 1.3, 3.4, 1.5), (-10.8, 8.0, 1.6, 4.6, 2.0), (12, 0, .3, 6, 3.4)]
    cabin_width = [(-17, 4.6), (-13, 5.4), (-8, 6.2), (-2, 6.6), (3, 6.9), (7.4, 6.2)]
    cabin_top = [(-17, 6.8), (-13, 8.7), (-9, 10.4), (-4, 11.6), (0, 11.8), (2.4, 11.3), (7.4, 6.9)]


def build_car(col):
    b = Builder(Classic(), col, materials(paint=colour(0xe00a12), paint_metal=0, paint_rough=.3, rim=(.82, .82, .8), extra={
        "orange": ("Orange trim", 0xe8480c, .3, 0, 1), "cream": ("Cream edge", 0xf0ead8, .3, 0, 1), "rubber": ("Rubber", 0x141516, .6, 0, 0)}))
    b.body()
    b.wheels()
    b.underside()
    # Black rubber seals show round every window, as on the real thing.
    front = [(2.7, -4.9), (3.0, 0), (2.7, 4.9), (4.4, 5.9), (6.0, 5.8), (6.7, 3.6), (7.0, 0), (6.7, -3.6), (6.0, -5.8), (4.4, -5.9)]
    rear = [(-5.4, -4.4), (-5.3, 0), (-5.4, 4.4), (-6.2, 5.0), (-10.2, 4.6), (-10.9, 4.0), (-11.0, 0), (-10.9, -4.0), (-10.2, -4.6),
            (-6.2, -5.0)]

    def swell(points, by):
        cx, cy = sum(p[0] for p in points) / len(points), 0
        reach_x, reach_y = max(abs(p[0] - cx) for p in points), max(abs(p[1]) for p in points)
        return [(cx + (p[0] - cx) * (1 + by / reach_x), cy + p[1] * (1 + by / reach_y)) for p in points]
    b.patch("Window seals", [rounded(swell(front, .32)), rounded(swell(rear, .32), 4)], "rubber", mirror=False, lift=.07, reach=2)
    b.patch("Windscreen", [rounded(front)], "glass", mirror=False, lift=.12, reach=2.4)
    b.patch("Rear glass", [rounded(rear, 4)], "glass", mirror=False, lift=.12, reach=1.6)
    b.patch("Side glass", [[(3.6, 6.45), (1.2, 5.9), (-5, 5.5), (-9.4, 5.1), (-7.4, 5.9), (-2, 6.32), (2, 6.6)]], "glass", lift=.09)
    b.patch("Engine grille", [[(-11.8, -3.9), (-11.8, 3.9), (-14.0, 3.7), (-14.0, -3.7)]], "gap", mirror=False, lift=.08)
    b.patch("Grille slats", [[(x, -3.8), (x, 3.8), (x - .2, 3.8), (x - .2, -3.8)] for x in (-12.1, -12.6, -13.1, -13.6)],
            "silver", mirror=False, lift=.16)
    b.patch("Lamp rings", [ellipse(15.7, 6.9, 1.6, 1.45)], "silver", lift=.12)
    b.patch("Lamp seals", [ellipse(15.75, 6.9, 1.3, 1.17)], "rubber", lift=.18)
    b.patch("Lamp bowls", [ellipse(15.8, 6.9, 1.12, 1.0)], "silver", lift=.24)
    b.patch("Lamps", [ellipse(15.9, 6.9, .62, .6)], "lamp", lift=.3)
    b.patch("Indicators", [rounded([(17.6, 4.9), (17.2, 6.5), (16.9, 6.4), (17.2, 4.9)], 3)], "orange", lift=.12)
    b.patch("Wiper grille", [[(8.0, -2.2), (8.0, 2.2), (8.6, 2.2), (8.6, -2.2)]], "gap", mirror=False, lift=.07)
    b.patch("Fuel flap", strip(ellipse(8.4, 7.5, .8, .7, n=16) + ellipse(8.4, 7.5, .8, .7, n=16)[:1], .16), "gap", lift=.08,
            mirror=False)
    b.patch("Bumper strip", strip([(18.6, 0), (18.45, 3.4), (17.7, 6.4), (16.6, 7.9)], .34), "rubber", lift=.1)
    b.patch("Tail strip", strip([(-18.5, 0), (-18.3, 4.8), (-17.3, 6.6)], .42), "tail", lift=.12)
    b.patch("Panel lines", [q for line in (
        [(18.0, 3.6), (13, 4.3), (8.2, 5.4), (7.8, 0)], [(15.2, 0), (15.2, 1.9), (9.0, 1.9)],
        [(4.4, 6.6), (4.6, 8.0)], [(-4.6, 6.4), (-4.8, 8.6)], [(-11.4, 0), (-11.4, 4.3), (-15.0, 4.2)])
        for q in strip(line, .22)], "gap", lift=.06, cell=.5)
    # The tail: a broad tray on the engine lid with a raised rubber rim, edged in cream.
    b.boxes("Tail tray", "paint", [(-18.4, -14.2, -6.0, 6.0, 7.7, 8.3, -7)], .3)
    b.boxes("Tail skirt", "paint", [(-17.7, -14.6, -5.5, 5.5, 5.4, 8.0)], .3)
    b.boxes("Tail vents", "gap", [(x - .3, x, -4.4, 4.4, 8.1, 8.45 + (-14.8 - x) * .12, 0) for x in (-14.8, -15.4, -16.0)], .03)
    b.boxes("Tail rim", "rubber", [(-19, -18.0, -6.5, 6.5, 8.2, 9.3)]
            + [(-18.6, -14.6, *sorted((s * 5.9, s * 6.6)), 7.9, 8.9, -7) for s in (1, -1)], .25)
    b.boxes("Tail edge", "cream", [(-19.05, -18.55, -6.3, 6.3, 9.2, 9.55)], .1)
    b.boxes("Sills", "rubber", [(17.2, 18.8, -6.0, 6.0, 2.0, 2.7), (-18.6, -16.8, -5.6, 5.6, 2.0, 3.0)])
    b.mirrors(4.6, 6.8, 8.7, 8.4)


if __name__ == "__main__":
    run("garage-car-classic", "Classic", build_car)
