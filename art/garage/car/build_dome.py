"""The green race coupe with a domed bonnet, cream and gold stripes, a 67 on the roof and a tall wing: dome.blend, garage-car-dome.glb and its menu picture.

An original design with no maker's badges. sculpt.py explains how to build, export and change it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from sculpt import Builder, Shape, colour, materials, rounded, run, smooth, strip  # noqa: E402


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


STRIPES = ("cream", "gold", "cream")       # from the outside of the car inwards


class Dome(Shape):
    # A wide two-door coupe: a broad nose, a bonnet whose middle narrows forwards between two sunken panels, and big windows.
    square, cabin_square, chin = 4.6, 3.3, .75
    outline = [(-18.6, 7.4), (-17.6, 8.5), (-15.8, 9.4), (-14.4, 9.75), (-9.6, 9.8), (-7.4, 9.4), (-6.0, 9.0), (-1, 8.85), (5.0, 8.95),
               (6.4, 9.3), (7.6, 9.75), (13.4, 9.8), (14.8, 9.6), (15.8, 9.1), (16.6, 8.2), (17.2, 7.0), (17.6, 5.6), (17.85, 4.2), (18.0, 2.8)]
    deck = [(-18.6, 9.3), (-15, 9.5), (-6, 9.0), (3, 8.7), (7, 8.4), (12, 7.9), (15.5, 7.35), (17, 6.95), (18.0, 6.5)]
    waist = [(-18.6, 7.3), (-15, 7.9), (-9, 7.7), (-5, 7.0), (2, 6.8), (7.4, 7.1), (13.4, 6.7), (15.8, 6.2), (18.0, 5.7)]
    bumps = [(-11.4, 8.4, .35, 4.6, 1.3), (11, 8.4, .3, 5, 1.2)]
    panel = [(7.8, 8.1), (10.2, 5.2), (14.1, 3.7), (13.3, 6.2), (12.7, 8.1)]    # sunk into the bonnet on each side: x, y
    cabin_width = [(-14.6, 6.5), (-9, 7.1), (-3, 7.6), (2, 7.75), (6.6, 7.6)]
    cabin_top = [(-14.6, 9.4), (-10.4, 11.6), (-7.4, 12.5), (-3.0, 12.75), (-.6, 12.4), (6.6, 8.4)]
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

    def nose(self, y):
        """How far forward the upright front reaches at this distance from the middle."""
        low, high = 14.8, 18.0
        if abs(y) <= smooth(self.outline, high):
            return high
        for _ in range(16):
            x = (low + high) / 2
            low, high = (x, high) if smooth(self.outline, x) >= abs(y) else (low, x)
        return low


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


# The side windows, seen from above: a front and a rear pane in one dark surround.
SEALS = [(4.3, 7.35), (2.0, 6.25), (-.4, 5.45), (-3.5, 5.35), (-7.0, 5.5), (-9.6, 6.05), (-10.6, 6.72), (-7, 7.1), (-3, 7.4), (1, 7.6)]
SIDES = [[(3.3, 7.2), (1.9, 6.45), (-.45, 5.65), (-4.0, 5.55), (-4.4, 7.05), (-3, 7.18), (1, 7.38)],
         [(-4.5, 5.57), (-6.9, 5.7), (-9.3, 6.2), (-9.9, 6.62), (-7, 6.88), (-4.9, 7.02)]]
SCREEN = [(-.5, -4.4), (-.25, -2.5), (-.2, 0), (-.25, 2.5), (-.5, 4.4), (1.8, 5.2), (4.7, 6.2), (5.5, 5.0), (6.0, 2.8), (6.2, 0),
          (6.0, -2.8), (5.5, -5.0), (4.7, -6.2), (1.8, -5.2)]
REAR = [(-8.6, -4.3), (-8.4, 0), (-8.6, 4.3), (-9.0, 4.6), (-12.9, 5.3), (-13.6, 4.9), (-13.9, 3), (-14.0, 0),
        (-13.9, -3), (-13.6, -4.9), (-12.9, -5.3), (-9.0, -4.6)]


def inset(points, by):
    middle = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
    return [(p[0] - (by if p[0] > middle else -by), p[1] * (1 - by / 6)) for p in points]


def face(b, name, material, outlines, proud=.09):
    """Lay outlines, as (y, z) points for one side, on the upright front of the car. Both sides, following its curve;
    points higher than the front edge fold back over the bonnet."""
    bm = bmesh.new()
    for outline in outlines:
        for side in (1, -1):
            bm.faces.new([bm.verts.new((0, side * y, z)) for y, z in outline])
    for axis, start, stop, step in ((1, -9.6, 9.6, .5), (2, 1.6, 7.4, .16)):
        normal = [float(k == axis) for k in range(3)]
        while start < stop:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                   plane_co=[start * n for n in normal], plane_no=normal)
            start += step
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        x = front = b.car.nose(v.co.y)
        while b.car.skin(x - .03, v.co.y) < v.co.z and front - x < 4:
            x -= .03
        v.co.x = x + proud * (1 + abs(v.co.y) / 9)
        v.co.z += proud * min(1, (front - x) / .3)
    for f in bm.faces:
        f.normal_update()
        if f.normal.x < 0:
            f.normal_flip()
    me = b.finish(name, bm, material).data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))


def build_car(col):
    b = Builder(Dome(), col, materials(paint=colour(0x0b5a36), paint_rough=.3, rim=(.62, .63, .66), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0), "cabin": ("Cabin", 0x262a2e, .45, 0, 1), "cream": ("Cream stripe", 0xf4ead0, .3, 0, 1),
        "gold": ("Gold stripe", 0xd9a520, .3, 0, 1),
        "yellow": ("Yellow lamp", 0xe6ff1e, .15, 0, 1)}))
    glow = next(n for n in b.mats["yellow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    glow.inputs["Emission Color"].default_value, glow.inputs["Emission Strength"].default_value = (.45, .55, .02, 1), 1
    b.body()
    b.wheels()
    b.underside()

    b.patch("Window surround", [SCREEN, REAR], "ink", mirror=False, lift=.11, reach=1.8)
    b.patch("Windscreen", [inset(SCREEN, .22)], "glass", mirror=False, lift=.17, reach=2)
    b.patch("Rear glass", [inset(REAR, .22)], "glass", mirror=False, lift=.17, reach=1.6)
    b.patch("Dashboard", [rounded([(5.6, 0), (5.2, -4.4), (4.4, -5.4), (3.5, -4.9), (3.2, -3.2), (3.6, -1.6), (3.8, 0), (3.6, 1.6),
                                   (3.2, 3.2), (3.5, 4.9), (4.4, 5.4), (5.2, 4.4)], 3)], "cabin", mirror=False, lift=.21, reach=2)
    b.patch("Window seals", [SEALS], "ink", lift=.10, cell=.5)
    b.patch("Side glass", SIDES, "glass", lift=.16, cell=.5)
    b.patch("Wipers", [q for line in ([(6.0, .4), (5.2, 5.0)], [(6.0, -4.8), (5.5, -.2)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.25)

    # Cream, gold and cream run side by side: down the roof's edges and the windscreen pillars to the bonnet, over each
    # arch, and in a short slash above each lamp.
    def trail(name, points, width, lift=.09):
        for i, key in enumerate(STRIPES):
            b.patch(f"{name}, {key}", strip([(x, y + (1 - i) * width) for x, y in points], width), key, lift=lift, cell=.5, reach=.3)
    trail("Rail stripe", [(-8.4, 5.05), (-3.5, 4.93), (-.6, 4.97), (1.8, 5.72), (4.6, 6.78), (6.6, 7.35), (8.2, 7.6)], .19)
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
    b.patch("Panel lines", [q for line in (BONNET, [(-14.7, 0), (-14.7, 5.6), (-15.2, 6.4), (-18.2, 6.6)])
                            for q in strip(line, .13)], "gap", lift=.09, cell=.5)
    b.patch("Bonnet slots", [SLOT], "gap", lift=.09, cell=.5)

    # Slim lamps that sweep back over the wings, with yellow outlines inside.
    face(b, "Lamp housings", "ink", [LAMP])
    face(b, "Lamp outlines", "yellow", [q for line in GUIDES for q in strip(line, .16)], .18)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    face(b, "Bumper", "paint", [[(0, 1.65), (0, 4.6), (9.3, 4.6), (9.3, 1.65)]], .04)
    face(b, "Grille", "gap", [GRILLE], .1)
    face(b, "Grille slats", "mesh", [[(y, 4.5), (y, 6.45), (y + .12, 6.45), (y + .12, 4.5)] for y in (.8, 1.35, 1.9, 2.45, 3.0, 3.55)], .17)
    face(b, "Lower intake", "gap", [INTAKE])
    for i, key in enumerate(STRIPES):
        face(b, "Corner stripe, " + key, key, [FAN[i] + FAN[i + 1][::-1]], .1)
    face(b, "Corner ducts", "gap", [DUCT], .16)
    for y, key in ((-1.5, "cream"), (0, "gold"), (1.5, "cream")):
        b.boxes("Tow tab, " + key, key, [(17.9, 18.45, y - .55, y + .55, 3.05, 3.7)], .12)
    rim = [(14.8, 9.9), (15.9, 9.6), (16.9, 8.7), (17.8, 7.3), (18.4, 5.4), (18.8, 3.0), (18.9, 0)]
    b.sheet("Splitter", "ink", [[(x, -y) for x, y in rim] + rim[-2::-1]], 1.15, .42)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.6, 9.65, 1.8, 2.6), .2)
    b.boxes("Door lines", "gap", both(5.1, 5.25, 8.6, 9.0, 2.7, 6.9) + both(-4.7, -4.55, 8.6, 8.98, 2.9, 6.9), 0)
    b.boxes("Door handles", "paint", both(-3.8, -2.3, 8.6, 9.06, 6.1, 6.4), .05)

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
