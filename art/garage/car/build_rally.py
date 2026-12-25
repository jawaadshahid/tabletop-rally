"""The white and orange rally car: rally.blend, garage-car-rally.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, run, strip  # noqa: E402


class Rally(Shape):
    # An upright box with a flat nose, square blistered arches and a short sloping tail.
    square, cabin_square = 7.0, 6.0
    outline = [(-17.9, 8.3), (-16.6, 8.5), (-15.7, 9.5), (-15.0, 9.8), (-8.3, 9.8), (-7.4, 9.6), (-6.4, 8.7), (5.6, 8.6),
               (6.5, 9.4), (7.2, 9.75), (14.8, 9.75), (15.6, 9.4), (16.4, 8.9), (17.9, 8.7)]
    deck = [(-17.9, 8.7), (-10, 8.8), (5, 8.4), (8, 8.2), (17.9, 6.8)]
    waist = [(-17.9, 7.2), (-14.6, 7.9), (-8.6, 7.9), (-6.4, 6.9), (5.6, 6.7), (7.4, 7.6), (14.6, 7.0), (17.9, 5.9)]
    cabin_width = [(-15.6, 6.7), (-9, 7.1), (-3, 7.4), (4, 7.6), (7.8, 7.6)]
    cabin_top = [(-15.6, 8.6), (-9.4, 11.8), (-7.6, 12.2), (-3, 12.4), (.6, 12.3), (1.7, 11.9), (7.8, 8.1)]
    cuts = (-16.1, -7.0, 6.0, 16.0)


def build_car(col):
    b = Builder(Rally(), col, materials(paint=colour(0xf1ebdc), paint_rough=.3, rim=(.05, .05, .055), extra={
        "orange": ("Orange stripe", 0xf0500f, .3, 0, 1), "amber": ("Amber lamp", 0xff7a0a, .2, 0, 1),
        "glow": ("Warm lamp", 0xffdc8a, .1, 0, 1), "ink": ("Black trim", 0x101113, .4, 0, 0)}))
    next(n for n in b.mats["glow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"].default_value = (.6, .36, .10, 1)
    next(n for n in b.mats["glow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value = 1
    b.body()
    b.wheels()
    b.underside()

    # Two orange stripes with a thin white line between them, from nose to tail and down the bumper.
    for name, low, high in (("Stripe left", .22, 2.5), ("Stripe right", -2.5, -.22)):
        b.band(name, "orange", lambda x, v=low: v, lambda x, v=high: v, -17.8, 17.8, lift=.07)
    b.patch("Window seals", [[(1.5, -6.3), (1.5, 6.3), (7.5, 7.0), (7.5, -7.0)],
                             [(-9.3, -5.9), (-9.3, 5.9), (-14.6, 5.9), (-14.6, -5.9)]], "ink", mirror=False, lift=.12, reach=1.5)
    b.patch("Windscreen", [[(1.9, -5.9), (1.9, 5.9), (7.0, 6.6), (7.0, -6.6)]], "glass", mirror=False, lift=.18, reach=2)
    b.patch("Rear glass", [[(-9.8, -5.4), (-9.8, 5.4), (-14.1, 5.4), (-14.1, -5.4)]], "glass", mirror=False, lift=.18, reach=1.5)
    b.patch("Side glass", [[(5.6, 7.38), (2.2, 6.5), (-3.2, 6.3), (-3.2, 7.15), (2, 7.3)],
                           [(-3.9, 7.12), (-3.9, 6.28), (-8.2, 6.05), (-11.6, 6.6), (-10, 6.82)]], "glass", lift=.12)
    b.patch("Bonnet vents", [[(12.2, 3.6), (12.2, 6.4), (9.6, 6.7), (9.6, 3.6)]], "gap", lift=.09)
    b.patch("Vent slats", [[(x, 3.7), (x, 6.35), (x - .22, 6.4), (x - .22, 3.7)] for x in (11.8, 11.2, 10.6, 10.0)], "mesh", lift=.2)
    b.patch("Wipers", [q for line in ([(7.5, .6), (6.7, 5.4)], [(7.5, -5.2), (6.7, -.4)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.26)
    b.patch("Panel lines", [q for line in (
        [(17.0, 0), (17.0, 7.4), (8.4, 7.75), (8.2, 0)], [(-15.4, 0), (-15.4, 6.6), (-17.7, 6.8)])
        for q in strip(line, .2)], "gap", lift=.09, cell=.5)

    # The flat face: a black panel with four round lamps, over a deep square bumper.
    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    b.boxes("Nose", "paint", [(16.6, 18.05, -8.65, 8.65, 4.0, 6.75)], .2)
    b.boxes("Lamp panel", "ink", [(17.8, 18.2, -8.1, 8.1, 4.65, 6.4)], .1)
    b.boxes("Grille bars", "mesh", [(18.1, 18.32, -3.9, 3.9, z, z + .14) for z in (4.95, 5.3, 5.65, 6.0)], 0)
    b.discs("Lamp rings", "silver", [(18.1, 18.36, y, 5.52, .82) for y in (5.0, 6.95)])
    b.discs("Lamps", "glow", [(18.2, 18.46, y, 5.52, .68) for y in (5.0, 6.95)])
    b.boxes("Front bumper", "paint", [(15.7, 18.6, -9.2, 9.2, 2.1, 4.5)], .3)
    b.boxes("Bumper stripes", "orange", both(18.5, 18.66, .22, 2.5, 3.65, 4.25), 0)
    b.boxes("Bumper grilles", "gap", [(18.5, 18.68, -4.3, 4.3, 2.55, 3.5)] + both(18.5, 18.68, 5.6, 7.9, 2.55, 3.4), 0)
    b.boxes("Indicators", "amber", both(18.5, 18.72, 5.4, 8.5, 3.7, 4.2), .05)
    b.boxes("Splitter", "ink", [(15.7, 19, -9.4, 9.4, 1.65, 2.1)], .1)

    # Behind the doors: a black air intake in the front of each rear arch. Door lines and handles.
    b.boxes("Side intakes", "gap", both(-7.0, -5.3, 8.4, 9.05, 4.2, 7.0), .1)
    b.boxes("Intake slats", "ink", [q for z in (4.7, 5.4, 6.1) for q in both(-6.9, -5.4, 8.5, 9.15, z, z + .2)], 0)
    b.boxes("Door lines", "gap", both(5.0, 5.2, 8.3, 8.66, 2.6, 6.6) + both(-4.6, -4.4, 8.3, 8.72, 2.6, 6.8), 0)
    b.boxes("Door handles", "ink", both(-4.0, -2.6, 8.4, 8.82, 6.0, 6.35), .05)
    b.boxes("Sills", "paint", both(-7.2, 6.6, 8.2, 9.35, 2.0, 3.1), .2)

    # The tail, and a wing as high as the roof.
    b.boxes("Tail panel", "ink", [(-18.2, -17.4, -7.9, 7.9, 5.4, 7.6)], .1)
    b.boxes("Tail lamps", "tail", both(-18.4, -18.0, 4.0, 7.6, 5.8, 7.2), .08)
    b.boxes("Rear bumper", "paint", [(-18.6, -16.2, -8.9, 8.9, 2.4, 5.0)], .3)
    b.boxes("Diffuser", "ink", [(-18.8, -16.4, -6.4, 6.4, 1.8, 2.7)], .1)
    b.discs("Tailpipes", "silver", [(-18.95, -17, 3.2, 3.2, .55)])
    b.boxes("Wing posts", "paint", both(-17.6, -14.9, 5.6, 6.2, 8.4, 12.2), .1)
    b.boxes("Wing", "paint", [(-18.8, -14.9, -8.9, 8.9, 12.0, 12.55, 6)], .2)
    b.boxes("Wing stripes", "orange", [(-18.6, -15.1, *y, 12.5, 12.6, 6) for y in ((.22, 2.5), (-2.5, -.22))], 0)
    b.boxes("Wing ends", "paint", both(-18.95, -14.6, 8.8, 9.2, 10.7, 13.0), .1)
    b.mirrors(5.0, 7.3, 9.0, 9.1, "ink")


if __name__ == "__main__":
    run("garage-car-rally", "Rally", build_car)
