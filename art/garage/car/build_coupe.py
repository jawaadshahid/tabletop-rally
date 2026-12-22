"""The Garage Shed's white winged coupe: coupe.blend, garage-car.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, ellipse, materials, rounded, run, strip  # noqa: E402


class Coupe(Shape):
    square, cabin_square = 3.4, 3.4
    # Half width of the body, height of its spine, height where the sides begin.
    outline = [(-18.6, 5.6), (-18.0, 7.2), (-16.6, 8.5), (-14, 9.4), (-11.6, 9.75), (-8.6, 9.55), (-6.6, 8.9),
               (-2, 8.75), (3.3, 8.9), (6.2, 9.35), (10.7, 9.75), (13.5, 9.45), (15.6, 8.6), (17.3, 7.1),
               (18.5, 5.0), (19, 3.0)]
    deck = [(-19, 7.0), (-16, 8.3), (-11, 8.3), (-5, 7.3), (3, 7.2), (8, 7.1), (13, 6.3), (17, 5.0), (19, 3.9)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 6.7), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    # Swellings: x, y (both sides), height, length, width. Front wheel arches, rear haunches, a dip in the bonnet.
    bumps = [(12.2, 7.4, 1.5, 4.6, 2.1), (-11.4, 8.0, 1.2, 5.2, 2.1), (12, 0, -.25, 5, 3)]
    # The cabin: half width at its foot, height of the roof line.
    cabin_width = [(-17.5, 4.6), (-14, 5.6), (-9, 6.6), (-3, 7.1), (2, 7.2), (5, 6.9), (7.4, 5.2)]
    cabin_top = [(-17.5, 7.9), (-14.5, 9.3), (-10.5, 11.0), (-6, 11.9), (-2, 11.9), (1.5, 10.7), (4.5, 8.8), (7.4, 7.0)]


def build_car(col):
    b = Builder(Coupe(), col, materials(paint=(.62, .65, .69)))
    b.body()
    b.wheels()
    b.underside()
    b.patch("Windscreen", [rounded([(-1.3, -5.0), (-1.0, 0), (-1.3, 5.0), (1.2, 5.8), (3.6, 6.3), (5.6, 4.4), (6.7, 0),
                                    (5.6, -4.4), (3.6, -6.3), (1.2, -5.8)])], "glass", mirror=False, reach=2.4)
    b.patch("Side glass", [[(2.6, 6.75), (0, 6.25), (-4, 5.95), (-8, 5.85), (-11.5, 5.7), (-9.5, 6.2), (-7, 6.55),
                            (-3, 6.85), (1, 6.98)]], "glass")
    b.patch("Rear glass", [rounded([(-9.9, -4.2), (-9.8, 0), (-9.9, 4.2), (-10.5, 4.7), (-14.2, 4.4), (-14.8, 3.9),
                                    (-14.8, -3.9), (-14.2, -4.4), (-10.5, -4.7)], 4)], "glass", mirror=False, reach=1.6)
    b.patch("Engine grille", [[(-15.0, -4.3), (-15.0, 4.3), (-16.8, 3.9), (-16.8, -3.9)]], "carbon", mirror=False)
    b.patch("Engine slats", [[(-15.3, y), (-15.3, y + .2), (-16.6, y + .2), (-16.6, y)] for y in (.9, 1.6, 2.3, 3.0)],
            "mesh", lift=.22)
    b.patch("Roof strips", [[(-7.2, 4.95), (-7.0, 5.2), (-9.7, 5.05), (-9.9, 4.75)]], "carbon", lift=.14)
    b.patch("Bonnet vents", [[(9.7, .95), (10.7, 4.0), (14.9, 3.6), (15.1, .85)]], "carbon")
    b.patch("Vent mesh", [[(11.2, 2.0), (11.4, 3.6), (14.4, 3.3), (14.5, 2.0)]], "mesh", lift=.12)
    b.patch("Vent blades", [[(x, 1.2), (x + .35, 1.2), (x + .75, 2.6), (x + .4, 2.6)] for x in (11.2, 12.2, 13.2)],
            "carbon", lift=.24)
    b.patch("Wing louvres", [[(6.4, 8.75), (6.9, 9.2), (10.3, 9.45), (10.2, 8.1), (8.4, 8.1)]], "carbon", lift=.1)
    b.patch("Louvre blades", [strip([(x, 8.3), (x - .35, 9.2)], .28)[0] for x in (7.7, 8.6, 9.5)], "mesh", lift=.24)
    b.patch("Side intakes", [ellipse(-7.7, 8.85, 1.4, .42, .16)], "carbon", lift=.1)
    b.patch("Lamp rims", [ellipse(13.5, 7.15, 1.75, 1.45, .35)], "carbon", lift=.1)
    b.patch("Lamps", [ellipse(13.75, 7.15, 1.25, 1.05, .35)], "silver", lift=.2)
    b.patch("Lamp glow", [ellipse(14.2, 7.05, .65, .72, .35)], "lamp", lift=.3)
    b.patch("Tail lamps", strip([(-18.1, 5.2), (-17.6, 6.5), (-16.6, 7.6), (-15.4, 8.3)], .42), "tail", lift=.12)
    # Panel lines are wider than a real car's: at toy size a finer one falls between the screen's pixels and breaks up.
    b.patch("Panel lines", [q for line in (
        [(16.9, 0), (16.7, 3.4), (16.2, 5.2), (12, 5.4), (7.5, 6.1), (4.5, 6.8)],
        [(4.0, 6.9), (5.6, 8.0), (6.2, 9.0)],
        [(-1.5, 5.3), (-5.5, 5.35), (-9.6, 5.1)],
        [(-6.4, 7.1), (-6.6, 8.6)],
        [(-15.0, 4.6), (-16.9, 5.2)]) for q in strip(line, .24)], "gap", lift=.06, cell=.5)
    b.boxes("Wing", "paint", [(-18.6, -16.9, -8.7, 8.7, 12.3, 12.65, -7)], .12)
    b.boxes("Wing frame", "carbon",
            [(-19, -18.35, -8.7, 8.7, 12.75, 13.0, -14)]
            + [(-19, -16.2, *sorted((s * 8.7, s * 9.0)), 11.1, 13.4) for s in (1, -1)]
            + [(-17.4, -15.2, *sorted((s * 2.7, s * 3.0)), 8.2, 13.0) for s in (1, -1)], .05)
    b.boxes("Splitter", "carbon", [(14.5, 18.9, -6.4, 6.4, 1.5, 2.0), (-18.4, -16.5, -5.6, 5.6, 1.8, 2.8)])
    b.mirrors(2.2, 7.6, 8.9, 8.5)


if __name__ == "__main__":
    run("garage-car", "Coupe", build_car)
