"""The Garage Shed's turquoise open-top: speedster.blend, garage-car-speedster.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, ellipse, materials, rounded, run, smooth, strip  # noqa: E402


class Speedster(Shape):
    # The cabin is only a windscreen; behind it the body drops away to a cockpit floor.
    square, cabin_square = 3.2, 3.6
    outline = [(-18.6, 5.4), (-18.0, 7.0), (-16.4, 8.5), (-14, 9.3), (-11.4, 9.75), (-8.4, 9.6), (-6, 9.0), (-1, 8.7), (4, 8.8),
               (7, 9.3), (11, 9.75), (13.6, 9.5), (15.8, 8.6), (17.4, 7.0), (18.5, 4.8), (19, 2.8)]
    deck = [(-19, 6.8), (-16, 8.2), (-11, 8.7), (-7, 8.6), (-3, 7.9), (3, 7.4), (8, 7.0), (13, 6.2), (17, 4.9), (19, 3.8)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 7.0), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    bumps = [(11.8, 7.6, 1.8, 4.6, 2.5), (-11.2, 8.0, 1.3, 5.2, 2.0), (-9.4, 3.2, 1.7, 2.8, 1.5)]
    folds = [(8.5, 1.9, 17, 1.2, .3, .7)]
    cabin_width = [(-7, 6.0), (-5, 6.2), (0, 6.2), (4, 6.3), (8, 5.4)]
    cabin_top = [(-7, 6), (0, 11.0), (2.0, 10.9), (4.8, 9.0), (8, 6.9)]
    cockpit = (-6.6, 1.5)
    cuts = (-6.6, -6.55, 1.45, 1.5)
    floor = 4.6

    def inside(self, x, y):
        return self.cockpit[0] < x < self.cockpit[1] and abs(y) < smooth(self.cabin_width, x) - .02

    def z(self, x, y):
        return self.floor if self.inside(x, y) else self.skin(x, y)

    def skin(self, x, y):
        return self.hull(x, y)[0] if x < self.cockpit[1] else super().skin(x, y)


def build_car(col):
    b = Builder(Speedster(), col, materials(paint=colour(0x1fb2c0), paint_metal=.2, paint_rough=.3, rim=(.05, .05, .055), extra={
        "trim": ("Trim", 0x24262a, .6, 0, 0), "seat": ("Seat leather", 0x3a3d43, .42, 0, .2),
        "accent": ("Seat stripe", 0xf2f2ee, .4, 0, .4)}))
    b.body()
    b.wheels()
    b.underside()
    b.patch("Windscreen", [rounded([(2.3, -5.6), (2.4, 0), (2.3, 5.6), (4.4, 5.9), (6.2, 4.5), (7.3, 0), (6.2, -4.5), (4.4, -5.9)])],
            "glass", mirror=False, lift=.08, reach=2.0)
    b.pads("Seats", "seat", [p for y in (-3.2, 3.2) for p in (
        (-1.6, y, 5.6, 2.1, 1.9, .7, 6), (-4.3, y, 7.6, .75, 1.95, 2.7, -14), (-5.0, y, 10.4, .6, 1.15, .75, -14),
        (-1.6, y - 1.75, 6.1, 1.9, .42, .7, 6), (-1.6, y + 1.75, 6.1, 1.9, .42, .7, 6))])
    b.pads("Seat stripes", "accent", [(-3.75, y, 8.0, .42, .5, 2.2, -14) for y in (-3.2, 3.2)])
    b.pads("Dashboard", "trim", [(.9, 0, 7.0, 1.0, 5.7, 1.3, 0), (-1.2, 0, 5.6, 3.6, .8, 1.0, 0)])
    b.ring("Steering wheel", "silver", (-.4, 3.2, 8.3), 1.35, .17, 62)
    b.patch("Cockpit rim", [q for q in strip([(1.4, 6.25), (0, 6.25), (-3, 6.25), (-5, 6.23), (-6.9, 6.05)], .55)
                              + strip([(-6.7, 6.2), (-6.7, 3), (-6.7, 0)], .55)],
            "trim", lift=.12)
    b.patch("Hoop pads", [rounded([(-7.4, 1.9), (-7.4, 4.5), (-9.6, 4.1), (-10.6, 3.2), (-9.6, 2.3)])], "carbon", lift=.09)
    b.patch("Engine vents", [[(-12.4, 1.2), (-12.2, 4.8), (-14.4, 4.4), (-14.6, 1.2)]], "carbon", lift=.08)
    b.patch("Vent slats", [[(x, 1.5), (x, 4.3), (x - .22, 4.3), (x - .22, 1.5)] for x in (-12.8, -13.4, -14.0)], "mesh", lift=.18)
    b.patch("Bonnet vents", [[(10.2, 3.9), (10.0, 5.3), (12.4, 4.7), (12.4, 4.1)]], "carbon", lift=.09)
    b.patch("Wing louvres", [[(6.6, 8.6), (7.0, 9.1), (9.8, 9.4), (9.6, 8.2), (8.2, 8.0)]], "carbon", lift=.1)
    b.patch("Side intakes", [ellipse(-7.4, 8.8, 1.5, .5, .16)], "carbon", lift=.1)
    b.patch("Lamp rims", [ellipse(13.6, 7.1, 1.85, 1.5, .3)], "carbon", lift=.1)
    b.patch("Lamp glass", [ellipse(13.7, 7.1, 1.5, 1.2, .3)], "glass", lift=.17)
    ring = ellipse(13.75, 7.1, 1.12, .88, .3, n=20)
    b.patch("Lamp rings", strip([*ring, ring[0]], .24), "lamp", lift=.24)
    b.patch("Lamp lenses", [ellipse(13.75, 7.1, .5, .42, .3)], "silver", lift=.24)
    b.patch("Nose slot", strip([(17.6, 0), (17.4, 2.6), (16.7, 4.6)], .34), "carbon", lift=.08)
    b.patch("Tail lamps", strip([(-18.0, 4.6), (-17.5, 6.4), (-16.4, 7.7)], .4), "tail", lift=.12)
    b.patch("Panel lines", [q for line in (
        [(16.8, 4.6), (12, 5.6), (8.0, 6.1)], [(4.2, 7.0), (5.6, 8.0), (6.2, 8.9)], [(-5.6, 7.2), (-5.8, 8.7)],
        [(-11.6, 0), (-11.6, 5.6), (-16.6, 5.8)]) for q in strip(line, .22)], "gap", lift=.06, cell=.5)
    b.boxes("Wing", "paint", [(-18.8, -16.6, -8.4, 8.4, 11.2, 11.6, -8)], .14)
    b.boxes("Wing frame", "carbon", [(-19, -16.2, *sorted((s * 8.4, s * 8.7)), 10.4, 12.2) for s in (1, -1)]
            + [(-17.6, -15.6, *sorted((s * 5.4, s * 5.7)), 7.6, 11.4) for s in (1, -1)], .05)
    b.boxes("Splitter", "carbon", [(14.5, 18.9, -6.4, 6.4, 1.5, 2.0), (-18.4, -16.5, -5.6, 5.6, 1.8, 2.8)])
    b.mirrors(4.0, 7.0, 9.0, 8.6)


if __name__ == "__main__":
    run("garage-car-speedster", "Speedster", build_car)
