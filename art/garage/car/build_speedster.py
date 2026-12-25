"""The Garage Shed's turquoise open-top: speedster.blend, garage-car-speedster.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, rounded, run, smooth, strip  # noqa: E402


class Speedster(Shape):
    # The cabin is only a windscreen; behind it the body drops away to a cockpit floor.
    square = 3.2
    outline = [(-18.6, 5.4), (-18.0, 7.0), (-16.4, 8.5), (-14, 9.3), (-11.4, 9.75), (-8.4, 9.6), (-6, 9.0), (-1, 8.7), (4, 8.8), (7, 9.3), (11, 9.75), (13.6, 9.5), (15.8, 8.6), (17.25, 7.0), (18.25, 4.8), (18.75, 2.8)]
    deck = [(-19, 6.8), (-16, 8.2), (-11, 8.7), (-7, 8.6), (-3, 7.9), (3, 7.4), (8, 7.0), (13, 6.2), (17, 5.4), (19, 4.7)]
    chin = .8
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.6), (0, 5.9), (7, 6.3), (11, 7.0),
             (14, 6.0), (16.5, 4.9), (19, 4.1)]
    bumps = [(11.8, 7.6, 1.8, 4.6, 2.5), (-11.2, 8.0, 1.3, 5.2, 2.0), (-9.4, 3.2, 1.7, 2.8, 1.5)]
    folds = [(8.5, 1.9, 17, 1.2, .3, .7)]
    cabin_width = [(-7, 6.4), (0, 6.9), (4, 7.0), (8, 6.6)]
    belt = [(-6, 7.6), (5, 7.1)]
    lean = .36
    roofline = [(-7, 11.0), (2.4, 11.0), (7.8, 7.2)]
    bow = 1.0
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
    b.windows((2.7, 99, 0), rear=False, surround='gap')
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
    b.patch("Tail lamps", strip([(-18.0, 4.6), (-17.5, 6.4), (-16.4, 7.7)], .4), "tail", lift=.12)
    b.boxes("Wing", "paint", [(-18.8, -16.6, -8.4, 8.4, 11.2, 11.6, -8)], .14)
    b.boxes("Wing frame", "carbon", [(-19, -16.2, *sorted((s * 8.4, s * 8.7)), 10.4, 12.2) for s in (1, -1)]
            + [(-17.6, -15.6, *sorted((s * 5.4, s * 5.7)), 7.6, 11.4) for s in (1, -1)], .05)
    b.lip("carbon")
    b.boxes("Diffuser", "carbon", [(-18.4, -16.5, -5.6, 5.6, 1.8, 2.8)])
    b.boxes("Skirts", "carbon", [(-7.2, 6.6, *sorted((s * 8.0, s * 9.0)), 1.8, 2.5) for s in (1, -1)], .15)
    b.mirrors(4.0, 7.0, 9.0, 8.6)


if __name__ == "__main__":
    run("garage-car-speedster", "Speedster", build_car)
