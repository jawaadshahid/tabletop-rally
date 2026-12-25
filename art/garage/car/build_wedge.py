"""The Garage Shed's white striped wedge: wedge.blend, garage-car-wedge.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, run  # noqa: E402


class Wedge(Shape):
    # A flat nose rising in one line to the roof, box arches, and a deep tray behind the louvres.
    square = 5.0
    outline = [(-19, 8.1), (-16.5, 8.5), (-14.8, 9.4), (-13, 9.8), (-9, 9.8), (-7.0, 9.0), (-4, 8.5), (4, 8.5), (6.4, 8.8), (8.2, 9.6), (12.8, 9.6), (14.6, 8.6), (17.45, 7.5), (18.45, 6.9), (18.75, 6.2)]
    deck = [(-19, 7.4), (-13, 7.5), (-5, 7.4), (3, 7.0), (9, 6.4), (14, 5.45), (19, 4.9)]
    chin = 1.0
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.6), (0, 5.9), (7, 6.3), (11, 7.0),
             (14, 6.0), (16.5, 5.0), (19, 4.4)]
    bumps = [(11.4, 8.0, 2.4, 3.6, 2.4), (-11, 8.6, 1.0, 3.6, 1.3)]
    cabin_width = [(-18, 6.4), (-12, 6.6), (-4, 7.1), (3, 7.3), (9.4, 6.9)]
    belt = [(-6, 7.4), (5, 6.8)]
    lean = .42
    roofline = [(-18, 7.4), (-12.4, 8.1), (-4.6, 11.0), (2.2, 11.2), (9.6, 6.2)]


STRIPES = (("Stripe 1", "scarlet", 1.7), ("Stripe 2", "navy", -1.7), ("Stripe 3", "sky", -5.1))


def stripe(x, at):
    """Where a stripe's edge is at x, if it is at y = `at` over the front of the bonnet."""
    return at - (x - 9) * .6


def build_car(col):
    b = Builder(Wedge(), col, materials(paint=colour(0xe9eaec), rim=(.7, .55, .2), extra={
        "sky": ("Light blue stripe", 0x25a8e6, .3, 0, 1), "navy": ("Navy stripe", 0x1c2c8c, .3, 0, 1),
        "scarlet": ("Red stripe", 0xe01b22, .3, 0, 1), "ink": ("Louvre", 0x101113, .32, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()

    # Three stripes side by side, from the back of the roof across the bonnet and down one corner of the nose.
    for name, key, at in STRIPES:
        b.band(name, key, lambda x, v=at: stripe(x, v) - 3.4, lambda x, v=at: stripe(x, v), -15.5, 18.6, lift=.06, step=.5)
    b.windows((-6.2, 99, 1.0), rear=False, surround='gap')
    b.patch("Louvre bed", [[(-5.6, -5.0), (-5.6, 5.0), (-12.3, 5.4), (-12.3, -5.4)]], "gap", lift=.12, mirror=False)
    for i in range(4):      # each slat tips up at the back, so each catches the light
        x = -5.8 - 1.62 * i
        z = b.car.z(x - .7, 0)
        b.boxes(f"Louvre {i + 1}", "ink", [(x - 1.5, x, -5.0 - .08 * i, 5.0 + .08 * i, z + .16, z + .42, 17)], .06)
    b.patch("Roof slots", [[(-3.9, y), (-3.9, y + .34), (-5.1, y + .34), (-5.1, y)] for y in (2.3, 3.0, 3.7)], "gap", lift=.13)
    b.patch("Side grilles", [[(-7.6, 7.0), (-7.6, 7.5), (-15.4, 7.6), (-15.4, 7.1)]], "mesh", lift=.12)
    b.patch("Tail lamps", [[(-18.9, 3.2), (-18.9, 6.9), (-18.45, 6.9), (-18.45, 3.2)]], "tail", lift=.12)
    b.boxes("Wing", "ink", [(-18.9, -16.2, -8.2, 8.2, 10.0, 10.4, 6)], .12)
    b.boxes("Wing ends", "ink", [(-19, -14.8, *sorted((s * 8.2, s * 8.55)), 7.4, 10.8) for s in (1, -1)], .08)
    b.lip("paint")
    b.boxes("Diffuser", "ink", [(-18.8, -16.5, -6.6, 6.6, 1.9, 3.2)])
    b.boxes("Skirts", "ink", [(-7.2, 6.6, *sorted((s * 8.0, s * 9.0)), 1.8, 2.5) for s in (1, -1)], .15)
    b.mirrors(6.3, 7.0, 8.9, 8.4, "ink")


if __name__ == "__main__":
    run("garage-car-wedge", "Wedge", build_car)
