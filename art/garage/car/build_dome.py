"""The white race coupe with a domed bonnet, three-colour stripes and a tall wing: dome.blend, garage-car-dome.glb and its menu picture.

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


class Dome(Shape):
    # Wide stepped arches, a big glasshouse and a broad dome that narrows down the bonnet to the nose.
    square, cabin_square = 3.8, 4.4
    outline = [(-18.6, 6.8), (-17.4, 8.0), (-15.6, 9.2), (-14.4, 9.75), (-9.6, 9.8), (-7.4, 9.2), (-6.2, 8.6), (-1, 8.5), (5.2, 8.6),
               (6.4, 9.2), (7.6, 9.75), (13.4, 9.8), (14.6, 9.5), (15.46, 9.0), (16.06, 8.0), (16.6, 7.0),
               (17.04, 6.0), (17.42, 5.0), (17.74, 4.0), (18.0, 2.9)]
    deck = [(-18.6, 8.7), (-15, 8.8), (-6, 8.1), (3, 7.8), (8, 7.5), (13, 7.0), (16.6, 6.5), (18.0, 6.1)]
    waist = [(-18.6, 6.6), (-15, 7.4), (-9, 7.3), (-5, 6.2), (2, 5.9), (7.4, 6.8), (13.4, 6.6), (15.5, 6.0), (18.0, 5.4)]
    bumps = [(-11.2, 8.3, .7, 4.6, 1.5), (11, 8.2, .7, 5, 1.4)]
    cabin_width = [(-15.9, 6.6), (-10, 6.8), (-4, 7.15), (1, 7.6), (6.0, 7.8)]
    cabin_top = [(-15.9, 8.8), (-10.2, 11.4), (-7.6, 11.9), (-2.4, 12.0), (-.8, 11.6), (6.0, 7.7)]
    cuts = (-6.8, 5.8, 15.6, 15.9, 17.2, 17.5, 17.65, 17.85)

    def hull(self, x, y):
        body, deck = super().hull(x, y)
        half = 5.0 - .21 * max(0, x - 5)
        rise = .85 * ease((half + .3 - abs(y)) / 1.3) * ease((15.7 - x) / 1.6) * ease((x - 2) / 4)
        return body + rise, deck + rise


def face(b, name, material, outlines, proud=.09):
    """Lay outlines, as (y, z) points for one side, on the upright front of the car. Both sides, following its curve;
    points higher than the front edge fold back over the bonnet."""
    bm = bmesh.new()
    for outline in outlines:
        for side in (1, -1):
            bm.faces.new([bm.verts.new((0, side * y, z)) for y, z in outline])
    for axis, start, stop, step in ((1, -9.6, 9.6, .5), (2, 2.4, 7.4, .16)):
        normal = [float(k == axis) for k in range(3)]
        while start < stop:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                   plane_co=[start * n for n in normal], plane_no=normal)
            start += step
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        x = front = min(18.0, 18.3 - .035 * v.co.y ** 2)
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


def number(corner, digits, wide, tall, thick, gap):
    """Square race digits, laid flat so they read from in front of the car: `corner` is the lower left one."""
    half = tall / 2
    bars = {"top": (0, wide, tall - thick, tall), "middle": (0, wide, half - thick / 2, half + thick / 2), "bottom": (0, wide, 0, thick),
            "left": (0, thick, thick, tall - thick), "right": (wide - thick, wide, thick, tall - thick),
            "upper left": (0, thick, half + thick / 2, tall - thick), "lower right": (wide - thick, wide, thick, half - thick / 2)}
    shapes = {"5": ("top", "upper left", "middle", "lower right", "bottom"), "0": ("top", "left", "right", "bottom")}
    out = []
    for i, digit in enumerate(digits):
        for u0, u1, v0, v1 in (bars[key] for key in shapes[digit]):
            y = corner[1] + i * (wide + gap)
            out.append([(corner[0] - v, y + u) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])
    return out


def build_car(col):
    b = Builder(Dome(), col, materials(paint=colour(0xf2f3f4), paint_rough=.3, rim=(.62, .63, .66), extra={
        "ink": ("Black trim", 0x101113, .4, 0, 0), "cabin": ("Cabin", 0x262a2e, .45, 0, 1), "sky": ("Light blue stripe", 0x2f8fe6, .3, 0, 1),
        "navy": ("Navy stripe", 0x17298c, .3, 0, 1), "scarlet": ("Red stripe", 0xe8281c, .3, 0, 1),
        "yellow": ("Yellow lamp", 0xe6ff1e, .15, 0, 1)}))
    glow = next(n for n in b.mats["yellow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    glow.inputs["Emission Color"].default_value, glow.inputs["Emission Strength"].default_value = (.45, .55, .02, 1), 1
    b.body()
    b.wheels()
    b.underside()

    front = [(-.9, -5.2), (-.6, -3), (-.5, 0), (-.6, 3), (-.9, 5.2), (1.6, 5.85), (4.0, 6.5), (4.9, 5.2), (5.5, 2.8), (5.7, 0),
             (5.5, -2.8), (4.9, -5.2), (4.0, -6.5), (1.6, -5.85)]
    rear = [(-9.6, -4.7), (-9.4, 0), (-9.6, 4.7), (-10.0, 5.0), (-14.2, 5.35), (-14.8, 5.0), (-15.1, 3), (-15.2, 0),
            (-15.1, -3), (-14.8, -5.0), (-14.2, -5.35), (-10.0, -5.0)]

    def inset(points, by):
        middle = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
        return [(p[0] - (by if p[0] > middle else -by), p[1] * (1 - by / 6)) for p in points]
    b.patch("Window surround", [front, rear], "ink", mirror=False, lift=.11, reach=1.8)
    b.patch("Windscreen", [inset(front, .22)], "glass", mirror=False, lift=.17, reach=2)
    b.patch("Rear glass", [inset(rear, .22)], "glass", mirror=False, lift=.17, reach=1.6)
    b.patch("Dashboard", [rounded([(5.0, 0), (4.6, -4.2), (3.7, -5.4), (2.7, -4.9), (2.2, -3.2), (2.8, -1.6), (3.2, 0), (2.8, 1.6),
                                   (2.2, 3.2), (2.7, 4.9), (3.7, 5.4), (4.6, 4.2)], 3)], "cabin", mirror=False, lift=.21, reach=2)
    b.patch("Window seals", [rounded([(3.9, 7.66), (1.6, 7.05), (-2, 6.55), (-6, 6.25), (-9.4, 6.15), (-11.3, 6.4), (-9.6, 6.68),
                                      (-5, 6.95), (-1, 7.25), (2, 7.55)], 3)], "ink", lift=.10)
    b.patch("Side glass", [[(3.0, 7.5), (1.2, 7.1), (-3.4, 6.55), (-3.4, 6.95), (0, 7.2)],
                           [(-3.9, 6.9), (-3.9, 6.5), (-9.2, 6.28), (-10.4, 6.4), (-9.2, 6.56)]], "glass", lift=.16)
    b.patch("Wipers", [q for line in ([(5.4, .4), (4.5, 5.0)], [(5.4, -4.8), (4.8, -.2)]) for q in strip(line, .2)], "ink",
            mirror=False, lift=.25)

    # Light blue, navy and red run side by side: along the roof rails to the tail, down the bonnet, and over each arch.
    def trail(name, points, width, lift=.09):
        for i, key in enumerate(("sky", "navy", "scarlet")):
            b.patch(f"{name}, {key}", strip([(x, y + (1 - i) * width) for x, y in points], width), key, lift=lift, cell=.5, reach=.3)
    trail("Rail stripe", [(4.5, 7.12), (1.6, 6.45), (-.9, 5.88), (-4, 5.76), (-8, 5.66), (-10, 5.68), (-12.4, 6.0), (-15, 6.35), (-17, 6.5)], .27)
    trail("Bonnet stripe", [(5.0, 7.2), (9.0, 6.55)], .42)
    trail("Lamp stripe", [(11.0, 6.7), (12.4, 6.3)], .5)
    for name, x0, x1 in (("Front arch stripe", 6.8, 14.6), ("Rear arch stripe", -15.4, -7.2)):
        trail(name, [(x, smooth(b.car.outline, x) * .955 - .16) for x in (x0 + (x1 - x0) * i / 12 for i in range(13))], .17)
    b.patch("Roof number", number((-3.6, -4.15), "50", 3.9, 3.0, .72, .5), "ink", mirror=False, lift=.1, reach=2)
    b.patch("Roof ribs", strip([(-7.1, 1.7), (-9.0, 1.7)], .14), "gap", lift=.08)
    b.patch("Wing slits", strip([(6.0, 8.0), (10.6, 7.75)], .3), "ink", lift=.1)
    b.patch("Panel lines", [q for line in (
        [(15.5, 0), (15.3, 2.6), (14.7, 4.4)], [(-15.7, 0), (-15.65, 3.6), (-15.5, 5.6)]) for q in strip(line, .18)], "gap", lift=.09, cell=.5)
    b.patch("Dome creases", strip([(6.0, 4.75), (9.6, 4.05), (13.8, 3.0)], .1), "mesh", lift=.07, cell=.5)

    # Wide angular lamps that start on the front and sweep back over the wings, with yellow outlines inside.
    face(b, "Lamp housings", "ink", [[(4.5, 4.95), (4.7, 5.9), (6.5, 6.3), (8.5, 6.95), (8.95, 5.8), (8.4, 4.8), (6.2, 4.6)]])
    face(b, "Lamp outlines", "yellow", [q for line in (
        [(5.05, 5.75), (5.25, 5.1), (6.3, 4.95), (6.75, 5.75)], [(7.1, 5.9), (7.2, 5.15), (8.2, 5.2), (8.6, 6.2), (8.35, 6.6)])
        for q in strip(line, .18)], .18)

    both = lambda x0, x1, y0, y1, z0, z1: [(x0, x1, *sorted((s * y0, s * y1)), z0, z1) for s in (1, -1)]  # noqa: E731
    # The face: a tall pair of slatted angular openings that fold over onto the bonnet, a wide low intake with three
    # coloured tabs, an intake in each corner and a thin splitter under it all.
    face(b, "Bumper", "paint", [[(0, 2.5), (0, 4.35), (9.2, 4.35), (9.2, 2.5)]], .04)
    face(b, "Grille", "gap", [[(.35, 4.0), (.35, 6.35), (2.8, 6.35), (3.9, 6.05), (4.15, 5.4), (3.6, 4.3), (2.9, 3.95)]], .1)
    face(b, "Grille slats", "mesh", [[(y, 4.2), (y, 6.25), (y + .13, 6.25), (y + .13, 4.2)] for y in (.7, 1.2, 1.7, 2.2, 2.7)]
         + [[(3.2, 4.3), (3.2, 6.1), (3.33, 6.1), (3.33, 4.3)]], .17)
    face(b, "Lower intake", "gap", [[(0, 2.6), (0, 3.6), (4.6, 3.6), (5.3, 3.1), (4.7, 2.6)]])
    face(b, "Corner intakes", "gap", [[(6.3, 2.6), (6.7, 3.5), (9.1, 3.75), (9.1, 2.5)]])
    face(b, "Corner slats", "mesh", [[(6.7, z), (6.8, z + .12), (8.9, z + .16), (8.9, z)] for z in (2.8, 3.15)], .16)
    for i, key in enumerate(("sky", "navy", "scarlet")):
        b.boxes("Tab, " + key, key, [(17.8, 18.3, (i - 1) * 1.7 - .5, (i - 1) * 1.7 + .5, 2.8, 3.35)], .08)
        y = 8.6 - 1.05 * i
        face(b, "Corner stripe, " + key, key, [[(y - .75, 3.8), (y - .1, 4.5), (y + .85, 4.55), (y + .3, 3.85)]])
    rim = [(14.2, 9.9), (15.4, 9.75), (16.3, 8.9), (17.2, 7.3), (18.2, 5.0), (18.75, 3.0), (19, 0)]
    b.sheet("Splitter", "ink", [[(x, -y) for x, y in rim] + rim[-2::-1]], 1.75, .5)
    b.boxes("Sills", "ink", both(-7.0, 6.4, 8.2, 9.3, 1.9, 2.7), .2)
    b.boxes("Door lines", "gap", both(4.6, 4.8, 8.3, 8.68, 2.7, 5.7) + both(-4.6, -4.4, 8.3, 8.68, 2.7, 6.0), 0)
    b.boxes("Door handles", "paint", both(-4.0, -2.6, 8.3, 8.76, 5.3, 5.6), .05)

    # A lip over the rear window, and a wing on two swept blades that stand on the hips.
    b.boxes("Roof spoiler", "paint", [(-10.9, -9.0, -5.0, 5.0, 11.75, 12.05, -4)], .12)
    b.boxes("Roof spoiler edge", "ink", [(-11.0, -10.7, -4.9, 4.9, 11.7, 11.95)], .04)
    b.sheet("Wing", "paint", [[(-15.2, -7.2), (-15.0, 0), (-15.2, 7.2), (-18.5, 7.2), (-18.5, -7.2)]], 11.6, .45)
    b.boxes("Wing edge", "ink", [(-18.95, -18.4, -7.25, 7.25, 11.7, 12.4)], .08)
    for side in (1, -1):
        blade = bmesh.new()
        ring = [(-13.4, 8.4, 8.0), (-17.4, 8.0, 8.0), (-18.7, 7.2, 12.1), (-15.0, 7.2, 12.1)]
        inner, outer = ([blade.verts.new((x, side * (y + d), z)) for x, y, z in ring] for d in (0, .35))
        blade.faces.new(inner)
        blade.faces.new(outer[::-1])
        for i in range(4):
            blade.faces.new((inner[i], outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4]))
        bmesh.ops.recalc_face_normals(blade, faces=blade.faces)
        b.finish("Wing blade " + ("left" if side > 0 else "right"), blade, "paint", .06)
    b.boxes("Tail panel", "paint", [(-18.75, -17.0, -6.9, 6.9, 3.6, 8.4)], .3)
    b.boxes("Tail lamps", "tail", both(-18.9, -18.5, 3.2, 6.7, 6.2, 7.7), .15)
    b.boxes("Rear bumper", "ink", [(-18.8, -16.4, -7.0, 7.0, 2.0, 3.7)], .25)
    b.discs("Tailpipes", "silver", [(-18.98, -17, y, 2.9, .5) for y in (.75, 2.0)])
    b.mirrors(1.5, 7.2, 8.95, 8.9)


if __name__ == "__main__":
    run("garage-car-dome", "Dome", build_car)
