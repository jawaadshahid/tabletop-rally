"""The Garage Shed's satin grey supercar: stealth.blend, garage-car-stealth.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, run, strip  # noqa: E402


class Stealth(Shape):
    # Arrow nose, cab pushed forward, and folds instead of curves.
    square = 2.6
    outline = [(-18.4, 7.6), (-17, 8.9), (-14, 9.6), (-9, 9.75), (-5, 9.3), (0, 8.9), (5, 9.0), (10.8, 9.7), (13.6, 9.2), (15.6, 7.9), (17.25, 5.6), (18.25, 3.2), (18.75, 1.2)]
    deck = [(-19, 7.8), (-14, 8.0), (-7, 7.6), (0, 6.8), (6, 6.5), (11, 5.9), (15, 4.95), (19, 3.9)]
    chin = .8
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.6), (0, 5.9), (7, 6.3), (11, 7.0),
             (14, 6.0), (16.5, 4.9), (19, 4.1)]
    bumps = [(10.9, 8.0, 2.0, 4.4, 2.2), (-11, 8.0, 1.3, 5.4, 1.8)]
    folds = [(8, 5.6, 19, .8, .75, 1.7), (-17.5, 5.2, 4, 7.6, .8, 1.5), (-17, 2.0, -2, 4.4, .9, 1.4)]
    cabin_width = [(-17, 3.6), (-9, 6.0), (-3, 7.2), (3, 7.5), (8, 7.1), (11.8, 6.0)]
    belt = [(-6, 7.4), (6, 6.5)]
    lean = .42
    ease = 2.0
    roofline = [(-17, 7.7), (-9.5, 9.6), (-3.6, 11.3), (1.8, 11.5), (11.0, 6.1)]


def build_car(col):
    # Satin: hardly any lacquer, so light spreads over the folds in broad soft sheets.
    b = Builder(Stealth(), col, materials(paint=colour(0x7d8798), paint_metal=.55, paint_rough=.42, coat=.25, coat_rough=.35,
                                          rim=(.03, .03, .034), extra={
        "satin": ("Satin black", 0x1d1e21, .5, .2, 0), "scarlet": ("Red edge", 0xe8161a, .3, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()
    b.windows((-4.8, 99, 1.4), rear=False, surround='gap')
    b.patch("Roof", [[(3.2, 0), (3.0, 5.2), (-2.6, 4.9), (-3.0, 0)]], "satin", lift=.08, reach=.3)
    b.patch("Engine cover", [[(-3.4, 0), (-3.0, 4.6), (-6.0, 7.2), (-10.5, 7.0), (-15.8, 5.4), (-15.2, 3.0), (-16.6, 1.2), (-16.6, 0)]],
            "satin", lift=.2, reach=1.2)
    b.patch("Engine glass", [[(-6.2, 0), (-7.0, 1.0), (-13.4, 1.0), (-14.6, 0)]], "glass", lift=.28)
    b.patch("Engine ribs", [[(x, 0), (x, .75), (x - .3, .75), (x - .3, 0)] for x in (-8, -9.6, -11.2, -12.8)], "silver", lift=.34)
    chevrons = [[(x, 1.6), (x - 1.9, 4.5), (x - 2.7, 4.5), (x - .8, 1.6)] for x in (-6.4, -9.2, -12.0)]
    b.patch("Cover slots", chevrons, "gap", lift=.27)
    b.patch("Slot edges", [q for x in (-6.4, -9.2, -12.0) for q in strip([(x - .8, 1.6), (x - 2.7, 4.5)], .26)], "scarlet", lift=.32)
    b.patch("Cover edges", [q for q in strip([(-3.2, 4.8), (-6.1, 7.3), (-10.5, 7.1), (-15.7, 5.5)], .26)], "scarlet", lift=.26)
    b.patch("Side flashes", [[(-8.4, 5.4), (-8.0, 6.5), (-12.6, 5.6), (-12.2, 5.0)]], "scarlet", lift=.26)
    b.patch("Cowl edges", strip([(10.4, 5.5), (8.8, 7.1), (7.5, 7.5)], .24), "scarlet", lift=.16)
    b.patch("Tail lamps", strip([(-17.2, 3.2), (-17.0, 5.6), (-16.4, 7.4)], .36), "tail", lift=.14)
    # The wing is swept: a flat middle and two raked ends, edged in red.
    b.boxes("Wing", "carbon", [(-18.3, -16.4, -4.4, 4.4, 11.6, 11.95, -8)], .1)
    b.sheet("Wing tips", "carbon", [[(-16.4, s * 4.3), (-15.0, s * 9.0), (-16.8, s * 9.0), (-18.3, s * 4.3)] for s in (1, -1)], 11.6, .35)
    b.sheet("Wing edge", "scarlet", [q for s in (1, -1) for q in strip([(-18.45, 0), (-18.45, s * 4.4), (-16.95, s * 9.0)], .3)], 11.72, .3)
    b.boxes("Wing frame", "carbon", [(-17.6, -14.6, *sorted((s * 9.0, s * 9.25)), 10.4, 12.6) for s in (1, -1)]
            + [(-17.4, -15.0, *sorted((s * 3.0, s * 3.3)), 8.0, 11.7) for s in (1, -1)], .05)
    b.lip("carbon")
    b.boxes("Diffuser", "carbon", [(-18.4, -16.5, -6.4, 6.4, 1.8, 3.2)])
    b.boxes("Skirts", "carbon", [(-7.2, 6.6, *sorted((s * 8.0, s * 9.0)), 1.8, 2.5) for s in (1, -1)], .15)
    b.mirrors(7.4, 7.2, 8.9, 8.2, "satin")


if __name__ == "__main__":
    run("garage-car-stealth", "Stealth", build_car)
