"""The white touring coupe with a black roof: touring.blend, garage-car-touring.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, run, strip  # noqa: E402


class Touring(Shape):
    # A long bonnet with a power bulge, a cabin that narrows towards the tail, and broad wheel arches.
    square, cabin_square = 3.8, 3.6
    outline = [(-18.6, 6.4), (-17.6, 7.6), (-15.6, 8.8), (-13, 9.6), (-9.6, 9.65), (-6, 9.0), (-1, 8.65), (4, 8.8), (7.4, 9.6),
               (11.4, 9.85), (14.2, 9.5), (16.2, 8.2), (17.6, 6.3), (18.4, 4.4)]
    deck = [(-18.6, 7.9), (-15, 8.4), (-6, 8.0), (2, 7.7), (8, 7.3), (13, 6.6), (16.6, 5.8), (18.4, 5.0)]
    waist = [(-18.6, 6.4), (-15, 7.3), (-9, 7.3), (-5, 6.1), (2, 5.7), (7.4, 6.8), (13.4, 6.4), (16.4, 4.8), (18.4, 4.2)]
    bumps = [(-10.6, 8.3, .8, 5, 1.5), (10.8, 8.0, .8, 5, 1.6), (9, 0, .35, 7, 3.4)]
    folds = [(4, 3.9, 15.4, 2.2, .3, .5), (10.6, 2.9, 14.4, 1.7, .22, .35)]
    cabin_width = [(-17.6, 5.4), (-12, 6.2), (-5, 7.2), (0, 7.7), (3.9, 7.6)]
    cabin_top = [(-17.6, 8.1), (-12.4, 10.8), (-8, 11.6), (-5, 11.6), (-3.8, 11.2), (3.9, 7.7)]


def build_car(col):
    b = Builder(Touring(), col, materials(paint=colour(0xeeeff0), paint_rough=.3, rim=(.09, .09, .1), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0), "roof": ("Satin roof", 0x34363a, .45, 0, 0), "blue": ("Lamp blue", 0x2f6bff, .1, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()

    # Dark glass and roof run together, as one long shape between white rails.
    b.patch("Window surround", [[(-4.2, -5.75), (-4.2, 0), (-4.2, 5.75), (2.9, 6.9), (3.6, 5.2), (3.8, 0), (3.6, -5.2), (2.9, -6.9)],
                                [(-11.7, -4.95), (-11.7, 4.95), (-16.2, 4.7), (-16.2, -4.7)]], "ink", mirror=False, lift=.11, reach=1.8)
    b.patch("Windscreen", [[(-3.4, -5.4), (-3.2, 0), (-3.4, 5.4), (2.6, 6.5), (3.2, 5.0), (3.4, 0), (3.2, -5.0), (2.6, -6.5)]],
            "glass", mirror=False, lift=.17, reach=2)
    b.patch("Rear glass", [[(-12.5, -4.6), (-12.5, 4.6), (-15.9, 4.4), (-15.9, -4.4)]], "glass", mirror=False, lift=.17, reach=1.6)
    b.patch("Roof", [[(-3.9, -5.6), (-3.8, 0), (-3.9, 5.6), (-12.0, 4.9), (-12.0, -4.9)]], "roof", mirror=False, lift=.15, reach=1.6)
    b.patch("Roof ribs", strip([(-4.6, 2.2), (-11.4, 1.9)], .16), "gap", lift=.19)
    b.patch("Side glass", [[(2.0, 7.35), (-1.6, 6.7), (-5, 6.15), (-10, 5.45), (-13.4, 5.35), (-10.6, 6.05), (-5, 6.9), (0, 7.45)]],
            "ink", lift=.12)
    b.fin("Aerial", "ink", [(-10.4, 11.2), (-10.9, 12.0), (-11.7, 12.1), (-11.7, 11.0)], .3)

    # Slatted vents in the bonnet, and its seams.
    b.patch("Bonnet vents", [[(5.2, 5.0), (5.9, 6.5), (9.6, 6.9), (10.6, 4.6), (9.8, 4.3)]], "ink", lift=.10)
    b.patch("Vent slats", [[(x, 4.75 - .05 * i), (x + .25, 6.5), (x - .05, 6.5), (x - .3, 4.75 - .05 * i)]
                           for i, x in enumerate((6.9, 8.1, 9.3))], "mesh", lift=.2)
    b.patch("Wipers", [q for line in ([(3.3, .4), (2.5, 5.0)], [(3.3, -4.8), (2.5, -.2)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.25)
    b.patch("Panel lines", [q for line in (
        [(15.6, 0), (15.4, 3.4), (14.2, 6.4), (11.4, 8.4), (4.0, 7.95)], [(-16.7, 0), (-16.7, 5.6)])
        for q in strip(line, .18)], "gap", lift=.09, cell=.5)
    b.patch("Fuel flap", strip([(-10.2, 7.6), (-10.2, 8.5), (-12.0, 8.5), (-12.0, 7.6), (-10.2, 7.6)], .14), "gap", lift=.09, mirror=False)

    # Slanted lamps: a dark housing, a blue glint and two bright bars.
    b.patch("Lamp housings", [[(11.9, 9.0), (13.2, 9.05), (14.8, 7.6), (16.1, 4.9), (15.5, 4.9), (13.8, 7.0)]], "ink", lift=.12)
    b.patch("Lamp bars", [strip([(12.9, 8.75), (14.3, 7.5)], .34)[0], strip([(14.55, 7.15), (15.6, 5.3)], .34)[0]], "lamp", lift=.2, cell=.4)
    b.patch("Lamp glints", [strip([(13.0, 8.2), (13.9, 7.3)], .24)[0]], "blue", lift=.2, cell=.4)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    # The nose: two wide openings side by side over a black lower lip that wraps round the corners.
    b.boxes("Nose", "paint", [(15.8, 18.5, -4.6, 4.6, 2.9, 5.0)], .3)
    b.boxes("Grille", "gap", both(17.6, 18.72, .35, 3.7, 3.1, 5.05), .25)
    b.boxes("Grille bars", "mesh", [q for z in (3.5, 3.95, 4.4) for q in both(18.6, 18.82, .6, 3.45, z, z + .13)], 0)
    b.sheet("Splitter", "ink", [[(14.6, -9.9), (16.6, -9.3), (18.2, -6.4), (19, -3.2), (19, 3.2), (18.2, 6.4), (16.6, 9.3), (14.6, 9.9),
                                 (14.6, 0)]], 1.75, .45)
    b.sheet("Lower bumper", "ink", [[(15.2, s * 9.3), (16.6, s * 8.5), (18.0, s * 5.9), (18.4, s * 4.4), (15.2, s * 4.4)]
                                    for s in (1, -1)], 2.2, 1.5)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.2, 9.4, 1.9, 2.8), .2)
    b.boxes("Wing vents", "ink", both(5.4, 6.7, 8.7, 9.2, 3.4, 5.6), .08)
    b.boxes("Door lines", "gap", both(3.2, 3.4, 8.4, 8.86, 2.7, 5.5) + both(-6.0, -5.8, 8.6, 9.06, 2.7, 6.0), 0)
    b.boxes("Door handles", "ink", both(-5.2, -3.8, 8.5, 8.98, 5.2, 5.5), .05)

    # The tail: a low black lip along the boot, thin red lamps and four pipes.
    b.boxes("Tail panel", "paint", [(-18.75, -17.2, -6.7, 6.7, 3.6, 7.6)], .3)
    b.patch("Tail lamps on top", [[(-16.4, 7.3), (-17.5, 6.9), (-17.9, 6.2), (-17.3, 6.0)]], "tail", lift=.12)
    b.boxes("Tail lamps", "tail", both(-18.9, -18.5, 2.9, 6.5, 6.0, 6.9), .1)
    b.sheet("Spoiler", "ink", [[(-19, -4.6), (-18.7, -5.9), (-17.2, -5.9), (-17.6, 0), (-17.2, 5.9), (-18.7, 5.9), (-19, 4.6)]], 8.05, .4)
    b.boxes("Rear bumper", "ink", [(-18.8, -16.4, -7.0, 7.0, 2.0, 3.7)], .25)
    b.discs("Tailpipes", "silver", [(-18.98, -17, y, 2.9, .55) for y in (3.4, 4.8)])
    b.mirrors(-.6, 7.4, 8.95, 8.6, "ink")


if __name__ == "__main__":
    run("garage-car-touring", "Touring", build_car)
