"""The yellow desert pickup: truck.blend, garage-car-truck.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Matrix  # noqa: E402
from sculpt import Builder, Shape, colour, kit, materials, run, strip  # noqa: E402

BED = (-16.6, -5.4, 6.4, 5.6)       # the open load bed: tail end, cab end, half width, height of its floor


class Truck(Shape):
    # A short tall cab in the middle, a square bonnet and an open bed.
    square, cabin_square = 7.0, 6.5
    outline = [(-18, 8.6), (-16.6, 8.7), (-15.6, 9.6), (-15, 9.8), (-8.3, 9.8), (-7.4, 9.5), (-6.5, 8.7), (5.6, 8.7), (6.6, 9.5),
               (7.4, 9.8), (14.7, 9.8), (15.6, 9.3), (16.5, 8.5), (17.8, 8.3)]
    deck = [(-18, 8.8), (-4, 8.8), (6, 8.8), (17.8, 7.9)]
    waist = [(-18, 7.8), (-14.6, 8.1), (-8.6, 8.1), (-6.4, 7.5), (5.6, 7.5), (7.6, 8.0), (14.6, 7.7), (17.8, 6.8)]
    bumps = [(12, 0, .5, 6, 3.6)]
    cabin_width = [(-5.0, 6.4), (-3, 7.3), (2, 7.5), (6.4, 7.6)]
    cabin_top = [(-5.0, 8.8), (-4.5, 12.6), (-3.4, 13.1), (1.2, 13.1), (2.4, 12.6), (6.4, 8.6)]
    cuts = (BED[0] - .05, BED[0] + .05, BED[1] - .05, BED[1] + .05, -4.9, -4.7, -4.5, -4.2)

    def inside(self, x, y):
        return BED[0] < x < BED[1] and abs(y) < BED[2] - .01

    def z(self, x, y):
        return BED[3] if self.inside(x, y) else self.skin(x, y)


def spare(b, x, z, tilt):
    """A spare wheel strapped down in the bed."""
    for name, material, radius, half in (("Spare tyre", "tyre", 3.3, 1.1), ("Spare wheel", "rim", 1.9, 1.18)):
        bm = bmesh.new()
        verts = kit.cylinder_y(bm, 0, -half, half, 0, radius, 26)
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(tilt), 3, "Y"))
        bmesh.ops.translate(bm, verts=verts, vec=(x, 0, z))
        b.finish(name, bm, material, .3 if material == "tyre" else .1)


def build_car(col):
    b = Builder(Truck(), col, materials(paint=colour(0xf5b400), paint_rough=.3, rim=(.75, .76, .78), extra={
        "trim": ("Bed liner", 0x1b1c1e, .8, 0, 0), "ink": ("Black trim", 0x101113, .45, 0, 0),
        "amber": ("Amber lamp", 0xff7a0a, .2, 0, 1), "strap": ("Strap", 0xd6271c, .7, 0, 0)}))
    b.body()
    b.wheels()
    b.underside()
    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731

    b.patch("Windscreen", [[(2.6, -5.9), (2.6, 5.9), (5.8, 6.7), (5.8, -6.7)]], "glass", mirror=False, lift=.14, reach=1.2)
    b.patch("Side glass", [[(4.4, 7.4), (2.2, 6.5), (-3.0, 6.3), (-3.0, 7.05), (1, 7.28)]], "glass", lift=.12)
    b.boxes("Rear window", "glass", [(-5.05, -4.6, -4.9, 4.9, 9.7, 12.0)], .1)
    b.patch("Bonnet panel", [[(15.6, -4.2), (15.6, 4.2), (8.2, 5.0), (8.2, -5.0)]], "ink", mirror=False, lift=.08)
    b.patch("Bonnet vents", [[(x, 1.0), (x, 3.6), (x - .5, 3.7), (x - .5, 1.0)] for x in (13.6, 12.6, 11.6)], "mesh", lift=.18)
    b.patch("Panel lines", [q for line in ([(17.0, 0), (17.0, 7.2), (7.0, 7.7), (6.9, 0)],) for q in strip(line, .2)], "gap",
            lift=.09, cell=.5)

    b.boxes("Nose", "ink", [(16.6, 18.1, -8.2, 8.2, 4.2, 7.6)], .25)
    b.boxes("Grille bars", "mesh", [(18.0, 18.3, y - .22, y + .22, 4.9, 7.0) for y in (-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6)], .05)
    b.boxes("Lamp rims", "silver", both(17.9, 18.25, 4.9, 7.6, 5.1, 6.9), .1)
    b.boxes("Lamps", "lamp", both(18.1, 18.4, 5.15, 7.35, 5.35, 6.65), .1)
    b.boxes("Front bumper", "ink", [(16.0, 18.7, -9.0, 9.0, 2.7, 4.4)], .3)
    b.boxes("Skid plate", "silver", [(16.6, 18.9, -4.2, 4.2, 1.9, 3.3, 0)], .2)
    b.discs("Fog lamps", "amber", [(18.5, 18.85, 6.4, 3.6, .55)])
    b.boxes("Bull bar", "ink", [(18.4, 18.95, -4.6, 4.6, 5.2, 5.6)] + both(18.3, 18.95, 4.2, 4.6, 3.8, 5.6), .1)

    # A roof rack of lamps, and the hoop behind the cab that the spare leans on.
    b.boxes("Light bar", "ink", [(.4, 1.5, -5.6, 5.6, 13.0, 13.5)], .1)
    b.discs("Roof lamps", "ink", [(.4, 1.6, y, 14.1, .85) for y in (1.4, 4.2)])
    b.discs("Roof lamp faces", "lamp", [(1.5, 1.75, y, 14.1, .7) for y in (1.4, 4.2)])
    b.boxes("Hoop", "ink", both(-6.6, -5.9, 5.7, 6.35, 5.6, 12.9) + [(-6.6, -5.9, -6.35, 6.35, 12.4, 13.0)], .15)
    for side in (1, -1):
        b.boxes("Hoop stay " + ("left" if side > 0 else "right"), "ink",
                [(-16.2, -5.6, *sorted((side * 5.75, side * 6.3)), 9.6, 10.15, -33)], .12)
    spare(b, -10.6, 7.6, -14)
    b.boxes("Spare strap", "strap", [(-14.1, -7.1, -.45, .45, 8.72, 8.9, -14)], .05)
    b.boxes("Bed rails", "ink", both(-16.8, -5.4, 6.4, 7.3, 8.7, 9.05), .1)

    b.boxes("Tailgate", "ink", [(-18.3, -17.6, -6.0, 6.0, 5.2, 8.0)], .15)
    b.boxes("Tail lamps", "tail", both(-18.4, -17.7, 6.5, 8.2, 5.2, 8.0), .12)
    b.boxes("Rear bumper", "ink", [(-18.9, -16.6, -8.8, 8.8, 2.8, 4.5)], .25)
    b.boxes("Mud flaps", "strap", both(-16.4, -16.1, 6.2, 9.3, 1.2, 3.6), .05)
    b.boxes("Steps", "ink", both(-6.6, 6.2, 8.2, 9.5, 2.0, 2.7), .15)
    b.boxes("Door lines", "gap", both(4.8, 5.0, 8.4, 8.74, 2.8, 7.4) + both(-4.0, -3.8, 8.4, 8.74, 2.8, 7.4), 0)
    b.boxes("Door handles", "ink", both(-3.4, -2.0, 8.4, 8.85, 6.4, 6.75), .05)
    b.mirrors(4.6, 7.3, 9.0, 9.7, "ink")


if __name__ == "__main__":
    run("garage-car-truck", "Truck", build_car)
