"""The Garage Shed's white winged coupe: coupe.blend, garage-car.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, materials, run, strip  # noqa: E402


class Coupe(Shape):
    square = 3.4
    # Half width of the body, height of its spine, height where the sides begin.
    outline = [(-18.6, 5.6), (-18.0, 7.2), (-16.6, 8.5), (-14, 9.4), (-11.6, 9.75), (-8.6, 9.55), (-6.6, 8.9), (-2, 8.75), (3.3, 8.9), (6.2, 9.35), (10.7, 9.75), (13.5, 9.45), (15.6, 8.6), (17.15, 7.1), (18.25, 5.0), (18.75, 3.0)]
    deck = [(-19, 7.0), (-16, 8.3), (-11, 8.3), (-5, 7.3), (3, 7.2), (8, 7.1), (13, 6.3), (17, 5.5), (19, 4.8)]
    chin = .8
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.6), (0, 5.9), (7, 6.3), (11, 6.7),
             (14, 6.0), (16.5, 4.9), (19, 4.1)]
    # Swellings: x, y (both sides), height, length, width. Front wheel arches, rear haunches, a dip in the bonnet.
    bumps = [(12.2, 7.4, 1.5, 4.6, 2.1), (-11.4, 8.0, 1.2, 5.2, 2.1), (12, 0, -.25, 5, 3)]
    # The cabin: half width at its foot, height of the roof line.
    cabin_width = [(-17.5, 4.8), (-14, 5.8), (-9, 7.0), (-3, 7.5), (3, 7.5), (7.4, 6.9)]
    belt = [(-8, 7.35), (4, 7.0)]
    lean = .36
    ease = 2.6
    roofline = [(-17.5, 7.6), (-9.6, 11.2), (-6.2, 12.0), (-1.0, 12.05), (7.2, 7.2)]


def build_car(col):
    b = Builder(Coupe(), col, materials(paint=(.62, .65, .69)))
    b.body()
    b.wheels()
    b.underside()
    b.windows((-9.2, 99, 0.8), surround='gap')
    b.patch("Engine grille", [[(-15.0, -4.3), (-15.0, 4.3), (-16.8, 3.9), (-16.8, -3.9)]], "carbon", mirror=False)
    b.patch("Engine slats", [[(-15.3, y), (-15.3, y + .2), (-16.6, y + .2), (-16.6, y)] for y in (.9, 1.6, 2.3, 3.0)],
            "mesh", lift=.22)
    b.patch("Roof strips", [[(-7.2, 4.95), (-7.0, 5.2), (-9.7, 5.05), (-9.9, 4.75)]], "carbon", lift=.14)
    b.patch("Tail lamps", strip([(-18.1, 5.2), (-17.6, 6.5), (-16.6, 7.6), (-15.4, 8.3)], .42), "tail", lift=.12)
    b.boxes("Wing", "paint", [(-18.6, -16.9, -8.7, 8.7, 12.3, 12.65, -7)], .12)
    b.boxes("Wing frame", "carbon",
            [(-19, -18.35, -8.7, 8.7, 12.75, 13.0, -14)]
            + [(-19, -16.2, *sorted((s * 8.7, s * 9.0)), 11.1, 13.4) for s in (1, -1)]
            + [(-17.4, -15.2, *sorted((s * 2.7, s * 3.0)), 8.2, 13.0) for s in (1, -1)], .05)
    b.lip("carbon")
    b.boxes("Diffuser", "carbon", [(-18.4, -16.5, -5.6, 5.6, 1.8, 2.8)])
    b.boxes("Skirts", "carbon", [(-7.2, 6.6, *sorted((s * 8.0, s * 9.0)), 1.8, 2.5) for s in (1, -1)], .15)
    b.mirrors(2.2, 7.6, 8.9, 8.5)


if __name__ == "__main__":
    run("garage-car", "Coupe", build_car)
