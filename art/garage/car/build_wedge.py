"""The Garage Shed's white striped wedge: wedge.blend, garage-car-wedge.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Builder, Shape, colour, materials, run, strip  # noqa: E402


class Wedge(Shape):
    # A flat nose rising in one line to the roof, box arches, and a deep tray behind the louvres.
    square, cabin_square = 5.0, 5.0
    outline = [(-19, 8.1), (-16.5, 8.5), (-14.8, 9.4), (-13, 9.8), (-9, 9.8), (-7.0, 9.0), (-4, 8.5), (4, 8.5), (6.4, 8.8),
               (8.2, 9.6), (12.8, 9.6), (14.6, 8.6), (17.6, 7.5), (18.7, 6.9), (19, 6.2)]
    deck = [(-19, 7.4), (-13, 7.5), (-5, 7.4), (3, 7.0), (9, 6.4), (14, 5.2), (19, 3.6)]
    waist = [(-19, 5.2), (-15, 6.4), (-11.6, 6.9), (-8, 6.2), (0, 4.9), (7, 6.0), (11, 7.0), (14, 5.9), (16.5, 4.4),
             (19, 3.4)]
    bumps = [(11.4, 8.0, 2.4, 3.6, 2.4), (-11, 8.6, 1.0, 3.6, 1.3)]
    cabin_width = [(-18, 6.4), (-12, 6.3), (-4, 6.2), (3, 6.6), (6, 7.0), (9.4, 6.6)]
    cabin_top = [(-18, 7.6), (-12.4, 8.0), (-5, 10.3), (-3.2, 11.0), (2.8, 11.1), (4.2, 10.5), (9.4, 6.3)]


def build_car(col):
    b = Builder(Wedge(), col, materials(paint=colour(0xe9eaec), rim=(.7, .55, .2), extra={
        "sky": ("Light blue stripe", 0x25a8e6, .3, 0, 1), "navy": ("Navy stripe", 0x1c2c8c, .3, 0, 1),
        "scarlet": ("Red stripe", 0xe01b22, .3, 0, 1), "ink": ("Louvre", 0x101113, .32, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()

    # Three stripes side by side, running corner to corner across the whole car.
    def slant(offset):
        return lambda x: (x - offset) * .92
    for name, key, at in (("Stripe 1", "sky", 9.2), ("Stripe 2", "navy", 4.6), ("Stripe 3", "scarlet", 0)):
        b.band(name, key, slant(at), slant(at - 4.6), -12, 19, lift=.07, step=.5)
    b.patch("Windscreen", [[(3.7, -5.0), (3.9, 0), (3.7, 5.0), (7.9, 6.1), (8.7, 4.9), (9.1, 0), (8.7, -4.9), (7.9, -6.1)]],
            "glass", lift=.14, mirror=False, reach=2.0)
    b.patch("Side glass", [[(5.8, 6.72), (3.2, 5.95), (-3.4, 5.6), (-6.4, 5.7), (-3, 6.05), (3, 6.42)]], "glass", lift=.12)
    b.patch("Louvre bed", [[(-5.6, -5.0), (-5.6, 5.0), (-12.3, 5.4), (-12.3, -5.4)]], "gap", lift=.12, mirror=False)
    for i in range(4):      # each slat tips up at the back, so each catches the light
        x = -5.8 - 1.62 * i
        z = b.car.z(x - .7, 0)
        b.boxes(f"Louvre {i + 1}", "ink", [(x - 1.5, x, -5.0 - .08 * i, 5.0 + .08 * i, z + .16, z + .42, 17)], .06)
    b.patch("Roof slots", [[(-3.9, y), (-3.9, y + .34), (-5.1, y + .34), (-5.1, y)] for y in (2.3, 3.0, 3.7)], "gap", lift=.13)
    b.patch("Bonnet slots", [[(x, .25), (x, 1.9 - .06 * i), (x - .42, 1.95 - .06 * i), (x - .42, .25)]
                             for i, x in enumerate(12.2 + .72 * k for k in range(6))], "gap", lift=.13)
    b.patch("Side grilles", [[(-7.6, 7.0), (-7.6, 7.5), (-15.4, 7.6), (-15.4, 7.1)]], "mesh", lift=.12)
    b.patch("Lamp strips", [[(18.35, 3.4), (18.2, 6.5), (17.75, 6.7), (17.9, 3.3)]], "lamp", lift=.12)
    b.patch("Tail lamps", [[(-18.9, 3.2), (-18.9, 6.9), (-18.45, 6.9), (-18.45, 3.2)]], "tail", lift=.12)
    b.patch("Panel lines", [q for line in (
        [(17.4, 0), (17.4, 3.0), (16.9, 3.1), (10.6, 4.4), (10.4, 0)],
        [(17.2, 3.8), (17.0, 6.3), (15.0, 6.4), (15.1, 4.0), (17.2, 3.8)],
        [(-3.3, 0), (-3.3, 5.4), (-3.0, 8.3)], [(6.2, 7.0), (6.6, 8.6)]) for q in strip(line, .22)], "gap", lift=.10, cell=.5)
    b.boxes("Wing", "ink", [(-18.9, -16.2, -8.2, 8.2, 10.0, 10.4, 6)], .12)
    b.boxes("Wing ends", "paint", [(-19, -14.8, *sorted((s * 8.2, s * 8.55)), 7.4, 10.8) for s in (1, -1)], .08)
    b.boxes("Splitter", "ink", [(15.5, 19, -7.0, 7.0, 1.6, 2.1), (-18.8, -16.5, -6.6, 6.6, 1.9, 3.2)])
    b.mirrors(6.3, 7.0, 8.9, 8.4, "ink")


if __name__ == "__main__":
    run("garage-car-wedge", "Wedge", build_car)
