"""The Garage Shed's red classic, number 9: classic.blend, garage-car-classic.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, ellipse, materials, run, strip  # noqa: E402


class Classic(Shape):
    # Small cabin, tall front wings that end in round lamps, and wide hips.
    square = 2.7
    outline = [(-19, 5.4), (-18.2, 6.9), (-16, 8.1), (-13.8, 9.1), (-11.2, 9.75), (-8, 9.75), (-5.4, 9.0), (-3, 8.3), (2, 8.1), (6.2, 8.2), (8.4, 8.9), (11.4, 9.4), (14.6, 9.0), (16.8, 8.2), (18.05, 7.0), (18.55, 5.2), (18.75, 4.0)]
    deck = [(-19, 5.6), (-16, 7.0), (-12, 7.8), (-5, 7.4), (3, 6.8), (8, 6.6), (13, 5.7), (17, 5.2), (19, 4.7)]
    chin = .8
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.6), (0, 5.9), (7, 6.3), (11, 7.0),
             (14, 6.0), (16.5, 4.9), (19, 4.1)]
    bumps = [(12.6, 6.9, 2.3, 5.6, 1.6), (10.9, 8.9, 1.3, 3.4, 1.5), (-10.8, 8.0, 1.6, 4.6, 2.0), (12, 0, .3, 6, 3.4)]
    cabin_width = [(-17, 4.8), (-13, 5.7), (-8, 6.7), (-2, 7.2), (3, 7.2), (7.4, 6.8)]
    belt = [(-8, 7.3), (4, 6.7)]
    lean = .36
    ease = 2.4
    rear = 1
    roofline = [(-17, 6.4), (-10.6, 9.4), (-5.4, 12.0), (-0.4, 12.2), (6.8, 6.9)]


# A racing 9, across and up from its middle, with a stroke NINE_WIDTH wide.
NINE = [(-1.1, -1.6), (.65, -1.6), (1, -1.25), (1, 1.25), (.65, 1.6), (-.65, 1.6), (-1, 1.25), (-1, .15), (-.65, -.2), (1, -.2)]
NINE_WIDTH = .85


def build_car(col):
    b = Builder(Classic(), col, materials(paint=colour(0xe00a12), paint_metal=0, paint_rough=.3, rim=(.82, .82, .8), extra={
        "orange": ("Orange trim", 0xe8480c, .3, 0, 1), "cream": ("Cream edge", 0xf0ead8, .3, 0, 1), "rubber": ("Rubber", 0x141516, .6, 0, 0)}))
    b.body()
    b.wheels()
    b.underside()
    # Black rubber seals show round every window, as on the real thing.
    b.windows((-3.6, 99, 0.2), (-9.0, -3.9, 1.0), surround='rubber')
    b.patch("Engine grille", [[(-11.8, -3.9), (-11.8, 3.9), (-14.0, 3.7), (-14.0, -3.7)]], "gap", mirror=False, lift=.08)
    b.patch("Grille slats", [[(x, -3.8), (x, 3.8), (x - .2, 3.8), (x - .2, -3.8)] for x in (-12.1, -12.6, -13.1, -13.6)],
            "silver", mirror=False, lift=.16)
    b.patch("Tail strip", strip([(-18.5, 0), (-18.3, 4.8), (-17.3, 6.6)], .42), "tail", lift=.12)
    # The tail: a broad tray on the engine lid with a raised rubber rim, edged in cream.
    b.boxes("Tail tray", "paint", [(-18.4, -14.2, -6.0, 6.0, 7.7, 8.3, -7)], .3)
    b.boxes("Tail skirt", "paint", [(-17.7, -14.6, -5.5, 5.5, 5.4, 8.0)], .3)
    b.boxes("Tail vents", "gap", [(x - .3, x, -4.4, 4.4, 8.1, 8.45 + (-14.8 - x) * .12, 0) for x in (-14.8, -15.4, -16.0)], .03)
    b.boxes("Tail rim", "rubber", [(-19, -18.0, -6.5, 6.5, 8.2, 9.3)]
            + [(-18.6, -14.6, *sorted((s * 5.9, s * 6.6)), 7.9, 8.9, -7) for s in (1, -1)], .25)
    b.boxes("Tail edge", "cream", [(-19.05, -18.55, -6.3, 6.3, 9.2, 9.55)], .1)
    # Its number, the right way up seen from in front of the car, as the menus show it. show_classic.py puts it on the doors.
    spots = ((12.0, 2.6, .93), (-2.9, 2.5, .9))
    b.patch("Roundels", [ellipse(x, 0, r, r, n=36) for x, r, _ in spots], "cream", lift=.09, mirror=False, cell=.5)
    b.patch("Numbers", [piece for x, _, size in spots for piece in strip([(x - v * size, u * size) for u, v in NINE], NINE_WIDTH * size)],
            "rubber", lift=.15, mirror=False, cell=.5)
    b.lip("rubber")
    b.boxes("Diffuser", "rubber", [(-18.6, -16.8, -5.6, 5.6, 2.0, 3.0)])
    b.boxes("Skirts", "rubber", [(-7.2, 6.6, *sorted((s * 8.0, s * 9.0)), 1.8, 2.5) for s in (1, -1)], .15)
    b.mirrors(4.6, 6.8, 8.7, 8.4)


if __name__ == "__main__":
    run("garage-car-classic", "Classic", build_car)
