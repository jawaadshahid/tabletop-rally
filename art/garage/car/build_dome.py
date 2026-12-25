"""The green race coupe with a domed bonnet, cream and gold stripes, a 67 on the roof and a tall wing: dome.blend, garage-car-dome.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from sculpt import Builder, Shape, colour, materials, run, smooth, strip  # noqa: E402


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


STRIPES = ("cream", "gold", "cream")       # from the outside of the car inwards


class Dome(Shape):
    # A wide two-door coupe: a broad nose, a bonnet whose middle narrows forwards between two sunken panels, and big windows.
    square, chin = 4.6, .75
    outline = [(-18.6, 7.4), (-17.6, 8.5), (-15.8, 9.4), (-14.4, 9.75), (-9.6, 9.8), (-7.4, 9.4), (-6.0, 9.0), (-1, 8.85), (5.0, 8.95),
               (6.4, 9.3), (7.6, 9.75), (13.4, 9.8), (14.8, 9.6), (15.8, 9.1), (16.6, 8.2), (17.2, 7.0), (17.6, 5.6), (17.85, 4.2), (18.0, 2.8)]
    deck = [(-18.6, 9.3), (-15, 9.5), (-6, 9.0), (3, 8.7), (7, 8.4), (12, 7.9), (15.5, 7.35), (17, 6.95), (18.0, 6.5)]
    waist = [(-18.6, 7.3), (-15, 7.9), (-9, 7.7), (-5, 7.0), (2, 6.8), (7.4, 7.1), (13.4, 6.7), (15.8, 6.2), (18.0, 5.7)]
    bumps = [(-11.4, 8.4, .35, 4.6, 1.3), (11, 8.4, .3, 5, 1.2)]
    panel = [(7.8, 8.1), (10.2, 5.2), (14.1, 3.7), (13.3, 6.2), (12.7, 8.1)]    # sunk into the bonnet on each side: x, y
    cabin_width = [(-14.6, 6.6), (-9, 7.3), (-3, 7.9), (2, 8.0), (6.6, 7.8)]
    belt = [(-9, 8.8), (4, 8.4)]
    lean = .38
    ease = 2.0
    pillar = 0.95
    roofline = [(-15.0, 9.0), (-7.6, 12.6), (-1.6, 12.9), (6.6, 8.3)]
    cuts = (-6.0, 5.0, 15.2, 15.8, 16.2, 16.9, 17.4, 17.6, 17.75, 17.93)

    def hull(self, x, y):
        body, deck = super().hull(x, y)
        # The middle of the bonnet stands above its sides, and narrows towards the grille.
        rise = .4 * ease((5.3 - .2 * max(0, x - 6) - abs(y)) / .55) * ease((17.4 - x) / 2.5) * ease((x - 4) / 4)
        inside = 9
        for (ax, ay), (bx, by) in zip(self.panel, self.panel[1:] + self.panel[:1]):
            dx, dy = bx - ax, by - ay
            inside = min(inside, ((abs(y) - ay) * dx - (x - ax) * dy) / (dx * dx + dy * dy) ** .5)
        rise -= .5 * ease(inside / .4)
        return body + rise, deck + rise


# The openings in the nose, as (y, z) outlines of one side: slim lamps that run into a wide low pair of grilles, a broad
# intake under them, and one in each corner.
LAMP = [(4.95, 5.2), (5.0, 5.75), (6.6, 6.5), (8.3, 7.0), (9.15, 7.0), (9.3, 6.4), (8.95, 5.75), (7.6, 5.3), (6.0, 5.0)]
GUIDES = [[(5.75, 5.95), (5.8, 5.4), (6.85, 5.5), (7.15, 6.3)], [(7.45, 6.25), (7.45, 5.75), (8.6, 6.0), (8.95, 6.5), (8.85, 6.85)]]
GRILLE = [(.3, 4.4), (.3, 6.35), (.8, 6.6), (3.2, 6.55), (4.35, 6.1), (4.6, 5.5), (4.0, 4.5), (3.3, 4.1), (.8, 4.05)]
INTAKE = [(0, 1.75), (0, 3.75), (4.7, 3.75), (5.9, 1.75)]
# Cream, gold and cream leave the grille as thin lines and open out into blocks round the corner of the bumper.
FAN = [[(4.95, 4.62), (6.6, 4.75), (7.6, 5.0), (8.6, 4.95), (9.35, 4.4)], [(4.93, 4.45), (6.5, 4.52), (7.3, 4.6), (8.4, 3.8), (9.35, 3.0)],
       [(4.9, 4.28), (6.4, 4.29), (7.0, 4.2), (7.7, 3.4), (8.75, 2.15)], [(4.85, 4.11), (6.3, 4.06), (6.6, 3.7), (7.0, 2.9), (7.6, 2.05)]]
DUCT = [(8.0, 4.45), (8.3, 4.8), (8.9, 4.75), (9.15, 4.4), (8.8, 4.15), (8.3, 4.15)]
BONNET = [(16.9, 0), (16.8, 2.4), (16.45, 4.4), (15.6, 6.3), (14.6, 8.0), (13.4, 8.45), (6.9, 8.3)]
SLOT = [(8.3, 8.6), (8.3, 8.8), (12.6, 8.95), (12.9, 8.75), (12.6, 8.6)]


def build_car(col):
    b = Builder(Dome(), col, materials(paint=colour(0x0b5a36), paint_rough=.3, rim=(.62, .63, .66), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0), "cream": ("Cream stripe", 0xf4ead0, .3, 0, 1),
        "gold": ("Gold stripe", 0xd9a520, .3, 0, 1)}))
    b.body()
    b.wheels()
    b.underside()

    b.windows((-4.2, 99, 0.2), (-10.4, -4.5, 1.6), surround='ink')

    # Cream, gold and cream run side by side: down the roof's edges and the windscreen pillars to the bonnet, over each
    # arch, and in a short slash above each lamp.
    def trail(name, points, width, lift=.09):
        for i, key in enumerate(STRIPES):
            b.patch(f"{name}, {key}", strip([(x, y + (1 - i) * width) for x, y in points], width), key, lift=lift, cell=.5, reach=.3)
    trail("Rail stripe", [(x, b.car.edge(x) - .42) for x in (-8.4 + 1.4 * i for i in range(11))] + [(6.8, 7.45), (8.2, 7.6)], .17)
    for i, key in enumerate(STRIPES):
        b.patch("Lamp slash, " + key, [[(15.0 - .3 * i, 7.35 - .55 * i), (13.5 - .1 * i, 7.75 - .55 * i), (13.4, 7.2 - .55 * i),
                                        (14.7 - .3 * i, 6.8 - .55 * i)][::-1]], key, lift=.1, cell=.4)
    for name, x0, x1 in (("Front arch stripe", 7.0, 14.6), ("Rear arch stripe", -15.4, -7.2)):
        trail(name, [(x, smooth(b.car.outline, x) * .955 - .16) for x in (x0 + (x1 - x0) * i / 12 for i in range(13))], .17)
    # The car's number on the roof, the right way up seen from in front of the car, as the menus show it.
    for name, left, line in (("6", -3.15, [(2.5, 3.6), (.75, 3.6), (.4, 3.25), (.4, .75), (.75, .4), (2.05, .4), (2.4, .75), (2.4, 1.85), (2.05, 2.2), (.4, 2.2)]),
                             ("7", .4, [(0, 3.6), (2.3, 3.6), (2.3, 3.1), (1.0, 0)])):
        for key, width, lift in (("cream", .96, .09), ("gold", .32, .16)):      # striped like the rest: cream, gold, cream
            b.patch(f"Roof number {name}, {key}", strip([(-2.7 - v, left + u) for u, v in line], width), key, mirror=False, lift=lift, reach=2, cell=.5)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    for y, key in ((-1.5, "cream"), (0, "gold"), (1.5, "cream")):
        b.boxes("Tow tab, " + key, key, [(17.9, 18.45, y - .55, y + .55, 3.05, 3.7)], .12)
    rim = [(14.8, 9.9), (15.9, 9.6), (16.9, 8.7), (17.8, 7.3), (18.4, 5.4), (18.8, 3.0), (18.9, 0)]
    b.sheet("Splitter", "ink", [[(x, -y) for x, y in rim] + rim[-2::-1]], 1.15, .42)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.6, 9.65, 1.8, 2.6), .2)

    # A wing on two swept blades that stand on the hips.
    b.sheet("Wing", "paint", [[(-15.6, -7.2), (-15.4, 0), (-15.6, 7.2), (-18.5, 7.2), (-18.5, -7.2)]], 12.1, .4)
    b.boxes("Wing edge", "ink", [(-18.95, -18.4, -7.25, 7.25, 12.15, 12.8)], .08)
    for side in (1, -1):
        blade = bmesh.new()
        ring = [(-14.0, 7.6, 8.8), (-17.4, 7.4, 8.8), (-18.7, 6.9, 12.6), (-15.4, 6.9, 12.6)]
        inner, outer = ([blade.verts.new((x, side * (y + d), z)) for x, y, z in ring] for d in (0, .35))
        blade.faces.new(inner)
        blade.faces.new(outer[::-1])
        for i in range(4):
            blade.faces.new((inner[i], outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4]))
        bmesh.ops.recalc_face_normals(blade, faces=blade.faces)
        b.finish("Wing blade " + ("left" if side > 0 else "right"), blade, "paint", .06)
    b.boxes("Tail panel", "paint", [(-18.75, -17.0, -7.4, 7.4, 3.6, 8.9)], .3)
    b.boxes("Tail lamps", "tail", both(-18.9, -18.5, 3.4, 7.2, 6.9, 8.1), .15)
    b.boxes("Rear bumper", "ink", [(-18.8, -16.4, -7.6, 7.6, 2.0, 3.7)], .25)
    b.discs("Tailpipes", "silver", [(-18.98, -17, y, 2.9, .5) for y in (4.2, 5.5)])
    b.mirrors(3.6, 7.4, 8.9, 9.45)


if __name__ == "__main__":
    run("garage-car-dome", "Dome", build_car)
