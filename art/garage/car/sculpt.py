"""The modelling kit the Garage Shed's cars share. Each build_<name>.py describes one car with it.

Each car's script (coupe here; the same for the others):
    blender -b -P art/garage/car/build_coupe.py                build coupe.blend if it is missing, and export it
    blender -b -P art/garage/car/build_coupe.py -- --force     rebuild coupe.blend, losing any hand edits
    blender -b art/garage/car/coupe.blend -P art/garage/car/build_coupe.py -- --export     export hand edits
    blender -b art/garage/car/coupe.blend -P art/garage/car/build_coupe.py -- --picture    only the menu picture
    blender -b art/garage/car/coupe.blend -P art/garage/car/make_shadow.py                 then bake its ground shadow

They write <name>.glb and <name>-picture.webp (for the car menu) into src/assets/garage/. src/garage/cars.ts lists
the cars the game offers.

Scale and axes are build_racer.py's: 1 Blender metre = 10 game units, +X is the nose, tyres touch Z = 0, and a car
stays inside 38 x 20 units (src/car-bounds.ts). Sizes are in game units.

How a shape works: Shape.z(x, y) is the height of the body at any point seen from above. The body is a grid dropped
onto that surface; windows, vents, lamps and panel lines are flat outlines laid on top of it. Change a car's tables
(outline, deck, roofline, belt) and everything on it follows, windows included.

Materials the game relies on, by name:
  Paint   the car's colour in game comes from src/garage/cars.ts, so its colour here is a preview
  others  keep their look in game
"""
import importlib
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(HERE))), "src", "assets", "garage")
sys.path.insert(0, HERE)
import build_racer as kit  # noqa: E402  (material, box, cylinder and mesh helpers)

TYRE_R, TYRE_HW = 3.55, 1.25
COLUMNS = 60                # points across the body


# ---------------------------------------------------------------- shape
def smooth(table, x):
    """A smooth curve through [(x, value), ...] that never overshoots its points."""
    if x <= table[0][0]:
        return table[0][1]
    if x >= table[-1][0]:
        return table[-1][1]
    i = next(k for k in range(len(table) - 1) if x <= table[k + 1][0])
    (x0, v0), (x1, v1) = table[i], table[i + 1]
    span = x1 - x0
    t = (x - x0) / span

    def slope(j):
        if j == 0 or j == len(table) - 1:
            return (v1 - v0) / span
        left = (table[j][1] - table[j - 1][1]) / (table[j][0] - table[j - 1][0])
        right = (table[j + 1][1] - table[j][1]) / (table[j + 1][0] - table[j][0])
        return 0 if left * right <= 0 else 2 * left * right / (left + right)
    m0, m1 = slope(i) * span, slope(i + 1) * span
    return ((2 * t ** 3 - 3 * t * t + 1) * v0 + (t ** 3 - 2 * t * t + t) * m0
            + (-2 * t ** 3 + 3 * t * t) * v1 + (t ** 3 - t * t) * m1)


def bell(d, width):
    return math.exp(-(d / width) ** 2)


class Shape:
    """A car's body. Each table is [(x, value), ...] from tail to nose."""
    outline = deck = waist = ()             # half width, height of the spine, height where the sides begin
    bumps = ()                              # swellings: x, y (both sides), height, length, width
    square = 3.0                            # how boxy the body is across
    cabin_width = ()                        # half width of the cabin at its belt line
    roofline = ()                           # (x, height) corners along its middle: the last two are the windscreen
    rear = 0                                # which stretch of the roofline holds the rear window
    belt = ()                               # two points (x, height) on the line under the side windows
    lean, bow, pillar, ease = .42, 1.5, .5, 1.0    # sides' lean per unit up, curve of the glass, pillar width, softness of the corners
    cuts = ()                               # extra places along the car where the body needs a clean edge
    chin = 0                                # how far the front bumper reaches below the sills
    folds = ()                              # sharp ridges, or grooves if the height is negative: x0, y0, x1, y1 (both sides), height, width

    def inside(self, x, y):
        """Is this point in an open cockpit? Those faces are trim, not paint."""
        return False

    def z(self, x, y):
        """Height of the body here."""
        return self.skin(x, y)

    def skin(self, x, y):
        """The outer surface: what windows, stripes and reflections follow, even across an open cockpit."""
        return max(self.hull(x, y)[0], self.cabin(x, y))

    # The cabin is five flat-sided panels that meet in clean edges: a windscreen, a roof and a rear, which follow
    # `roofline`, and two sides that lean in from `belt`. Everything on it is found from those, windows included.
    def profile(self, u):
        """Height of the cabin along the middle of the car: straight lines through `roofline`, eased where they meet."""
        line, total = self.roofline, 0
        for k in range(-3, 4):
            x = u + k * self.ease / 6
            i = max(1, next((n for n, p in enumerate(line) if x <= p[0]), len(line) - 1))
            (x0, z0), (x1, z1) = line[i - 1], line[i]
            total += z0 + (z1 - z0) * (x - x0) / (x1 - x0)
        return total / 7

    def side(self, x, y):
        """Height of the cabin's leaning side here."""
        return self.level(x) + (smooth(self.cabin_width, x) - abs(y)) / self.lean

    def level(self, x):
        """The belt line under the windows: straight from front to back."""
        (x0, z0), (x1, z1) = self.belt
        return z0 + (z1 - z0) * (x - x0) / (x1 - x0)

    def roof(self, x, y):
        """Height of the windscreen, roof and rear, which curve back a little towards the sides."""
        out = (y / 7) ** 2
        return min(self.profile(x + self.bow * out), self.profile(x - self.bow * .5 * out)) - .35 * out

    def cabin(self, x, y):
        a, b = self.roof(x, y), self.side(x, y)
        blend = max(0, .35 - abs(a - b)) / .35      # takes the sharpness off the edge between them
        return min(a, b) - blend * blend * .0875

    def edge(self, x):
        """How far from the middle the roof or windscreen meets the side."""
        low, high = 0, smooth(self.cabin_width, x) + 1
        for _ in range(18):
            y = (low + high) / 2
            low, high = (y, high) if self.roof(x, y) < self.side(x, y) else (low, y)
        return low

    def foot(self, x):
        """How far from the middle the cabin's side meets the body."""
        low, high = self.edge(x), smooth(self.outline, x) * .97
        for _ in range(18):
            y = (low + high) / 2
            low, high = (y, high) if self.side(x, y) > self.hull(x, y)[0] else (low, y)
        return low

    def screen(self, grow=0, front=True):
        """The windscreen's outline seen from above, or the rear window's. `grow` widens it, for its surround."""
        line = self.roofline
        if front:
            top, base, bend, step = line[-2][0] + .55 - grow, line[-1][0] + 2, self.bow, .1
        else:
            (x0, _), (x1, _) = line[self.rear], line[self.rear + 1]
            top, base, bend, step = x1 - .5 + grow, x0 + .4 - grow, -self.bow * .5, -.1

        def at(u, y):
            return u - bend * (y / 7) ** 2

        def clear(u, y):
            x = at(u, y)
            z = self.roof(x, y)
            return z <= self.side(x, y) and z > self.hull(x, y)[0] + .22 - grow * .5
        rows = []
        u = top
        while (u - base) * step < 0 and clear(u, 0):
            low, high = 0, 9
            for _ in range(16):
                y = (low + high) / 2
                low, high = (y, high) if clear(u, y) else (low, y)
            rows.append((u, low - self.pillar + grow))
            u += step
        rows = [r for r in rows if r[1] > 1]
        # The bottom follows the bonnet, and stays a smooth line.
        half = [(at(u, y), y) for u, y in rows[::4] + rows[-1:]]
        across = [k / 8 for k in range(-7, 8)]
        (u0, y0), (u1, y1) = rows[0], rows[-1]
        return ([(at(u0, y0 * t), y0 * t) for t in across] + half + [(at(u1, y1 * t), y1 * t) for t in across[::-1]]
                + [(x, -y) for x, y in half[::-1]])

    def pane(self, start, end=99, lean=0, grow=0):
        """A side window's outline seen from above, from x = `start` forwards to `end` or to where it runs out in a point at
        the pillar. Its ends slope: the top is `lean` further forwards than the bottom."""
        low, high = [], []
        start, end = start - grow, end + grow
        x = start - 1.5
        while x < min(end + 1.5, self.roofline[-1][0]):
            z0, z1 = self.level(x) + .42 - grow, self.side(x, self.edge(x)) - .5 + grow
            foot = smooth(self.cabin_width, x)
            z0 = max(z0, self.hull(x, foot - (z0 - self.level(x)) * self.lean)[0] + .2 - grow * .5)
            if z1 - z0 > .12:
                a, b = (foot - (z - self.level(x)) * self.lean for z in (z0, z1))
                tall = 3.5
                if start <= x <= end:
                    low.append((x, a))
                if start <= x - lean * (z1 - z0) / tall <= end:
                    high.append((x, b))
            x += .25
        return low + high[::-1]

    def nose(self, y):
        """How far forward the upright front reaches at this distance from the middle."""
        high = self.outline[-1][0]
        low = max(self.outline, key=lambda p: (p[0] > 0, p[1]))[0]
        if abs(y) <= self.outline[-1][1]:
            return high
        for _ in range(20):
            x = (low + high) / 2
            low, high = (x, high) if smooth(self.outline, x) >= abs(y) else (low, x)
        return low

    def hull(self, x, y):
        """Height of the body without its cabin, and of the deck there."""
        width = smooth(self.outline, x)
        deck = smooth(self.deck, x)
        for cx, cy, height, length, across in self.bumps:
            deck += height * bell(x - cx, length) * bell(abs(y) - cy, across)
        for x0, y0, x1, y1, height, across in self.folds:
            t = (x - x0) / (x1 - x0)
            if 0 < t < 1:
                off = abs(abs(y) - (y0 + (y1 - y0) * t)) / across
                deck += height * max(0, 1 - off) * min(1, 5 * t, 5 * (1 - t))
        low = smooth(self.waist, x)
        square = self.square + 4.5 * max(bell(x - axle, 3.6) for axle in kit.AXLES)
        body = low + (deck - low) * (1 - min(1, abs(y) / width) ** square) ** (1 / square)
        return body, deck

    def slope(self, x, y, reach):
        """Which way the surface faces at a point, averaged over `reach` units, so reflections run in clean lines."""
        gx = gy = total = 0
        for i in range(-2, 3):
            for j in range(-2, 3):
                dx, dy = i * reach / 2, j * reach / 2
                weight = math.exp(-(i * i + j * j) / 2)
                h = max(.08, reach / 4)
                gx += weight * (self.skin(x + dx + h, y + dy) - self.skin(x + dx - h, y + dy)) / (2 * h)
                gy += weight * (self.skin(x + dx, y + dy + h) - self.skin(x + dx, y + dy - h)) / (2 * h)
                total += weight
        return Vector((-gx / total, -gy / total, 1)).normalized()


# ---------------------------------------------------------------- materials
def weave():
    """A tileable carbon twill."""
    n = 64
    image = bpy.data.images.new("Carbon weave", n, n)
    pixels = []
    for v in range(n):
        for u in range(n):
            warp = (u // 8 + v // 8) % 4 < 2
            thread = .55 + .45 * math.sin(math.pi * ((v if warp else u) % 8 + .5) / 8)
            c = (.030 if warp else .009) * thread
            pixels += [c, c * 1.02, c * 1.08, 1]
    image.colorspace_settings.name = "Non-Color"
    image.pixels = pixels
    image.pack()
    return image


def colour(tint):
    """A screen colour, 0xrrggbb as in src/garage/cars.ts, as Blender's linear numbers."""
    return tuple((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)
                 for c in ((tint >> shift & 255) / 255 for shift in (16, 8, 0)))


def materials(paint, paint_metal=0, paint_rough=.35, rim=(.8, .81, .83), coat=1, coat_rough=.02, extra=None):
    """Every car's materials: the paint and wheels differ, and `extra` adds a car's own as name: (label, 0xrrggbb,
    roughness, metal, lacquer)."""
    def make(name, colour, rough, metal=0, coat=0, coat_rough=.03, emission=None, image=None):
        mat = kit.material(name, colour, roughness=rough, metallic=metal, coat=coat, emission=emission)
        tree = mat.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
        if image:
            texture = tree.nodes.new("ShaderNodeTexImage")
            texture.image = image
            tree.links.new(texture.outputs[0], bsdf.inputs["Base Color"])
        return mat
    return {
        "paint": make("Paint", paint, paint_rough, paint_metal, coat, coat_rough),
        "carbon": make("Carbon", (.03, .03, .033), .42, 0, 1, .05, image=weave()),
        "gap": make("Gap", (.012, .012, .014), .7),
        "glass": make("Glass", (.006, .009, .012), .03, 0, 1, 0),
        "tyre": make("Tyre", (.012, .012, .013), .8),
        "rim": make("Rim", rim, .22, .95),
        "lamp": make("Lamp", (1, 1, 1), .08, 0, 1, 0, emission=(.4, .42, .45)),
        "tail": make("Tail lamp", (.40, .003, .003), .1, 0, 1, 0, emission=(.10, .001, .001)),
        "silver": make("Metal", (.75, .76, .78), .18, 1),
        "mesh": make("Mesh", (.03, .031, .034), .55, .3),
        **{key: make(label, colour(tint), rough, metal, lacquer)
           for key, (label, tint, rough, metal, lacquer) in (extra or {}).items()},
    }


# ---------------------------------------------------------------- building blocks
class Builder:
    laid = {}               # the outlines of what was laid on the body, by name

    def __init__(self, shape, collection, mats):
        self.car, self.col, self.mats = shape, collection, mats

    def finish(self, name, bm, material, bevel=0):
        return kit.finish(name, bm, self.col, {material: self.mats[material]}, lambda *_: material, bevel=bevel)

    def shade(self, ob, reach, patch):
        """Light the mesh as the sculpted surface it stands for, not as its triangles."""
        me = ob.data
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.update()
        normals = []
        for v in me.vertices:
            x, y = v.co.x / kit.TO_METRES, v.co.y / kit.TO_METRES
            width = smooth(self.car.outline, x)
            on_top = patch or (abs(y) < width * .93 and v.co.z / kit.TO_METRES > smooth(self.car.waist, x) + .05)
            follows = on_top and abs(y) < width - .06 and abs(x) < 18.9
            normals.append(self.car.slope(x, y, reach) if follows else v.normal.copy())
        me.normals_split_custom_set_from_vertices(normals)

    def stations(self):
        """The places along the car where its body and floor have a row of points."""
        places = {round(-19 + 38 * i / 90, 3) for i in range(91)}
        places |= {a + d for a in kit.AXLES for d in (-4.09, -3.6, -2.6, 2.6, 3.6, 4.09)}
        places |= set(self.car.cuts)
        return sorted(x for x in places if self.car.outline[0][0] <= x <= self.car.outline[-1][0])

    def sill(self, x):
        """Height of the body's lower edge: the sills, rising into an arch over each wheel."""
        from_axle = min(abs(x - a) for a in kit.AXLES)
        arch = TYRE_R + math.sqrt(max(0, 16.8 - from_axle ** 2)) if from_axle < 4.1 else 0
        low = 2.3 + max(0, (x - 17) * .3) - self.car.chin * max(0, min(1, (x - 14.5) / 1.5))
        return min(max(low, arch), smooth(self.car.waist, x) - .15)

    def body(self):
        car = self.car
        bm = bmesh.new()
        rows = []
        for x in self.stations():
            width, low = smooth(car.outline, x), smooth(car.waist, x)
            # Columns run along the foot of the cabin and the edge of its roof, so the creases there are clean lines.
            foot, edge = min(car.foot(x), .9 * width), car.edge(x)
            edge = min(edge, foot * .97)
            if foot < 2 or car.cabin(x, 0) < car.hull(x, 0)[0]:
                foot, edge = .72 * width, .43 * width
            bottom = self.sill(x)
            top = []
            for k in range(COLUMNS + 1):
                t = -1 + 2 * k / COLUMNS
                f = abs(t)
                y = edge * f / .3 if f <= .3 else edge + (foot - edge) * (f - .3) / .2 if f <= .5 else (
                    foot + (width - foot) * math.sin((f - .5) * math.pi) * (.999 if f < 1 else 1))
                y = math.copysign(y, t)
                top.append(bm.verts.new((x, y, car.z(x, y))))
            left, right = ([bm.verts.new((x, s * width, (low + bottom) / 2)),
                            bm.verts.new((x, s * width * .985, bottom))] for s in (-1, 1))
            rows.append(left[::-1] + top + right)
        for a, b in zip(rows, rows[1:]):
            for j in range(len(a) - 1):
                bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

        def material(c, *_):
            sill = c.z < smooth(car.waist, c.x) - .9 and c.z < 3.4 and abs(c.y) > smooth(car.outline, c.x) * .9
            return "trim" if car.inside(c.x, c.y) else "carbon" if sill else "paint"
        used = ("paint", "carbon", "trim") if "trim" in self.mats else ("paint", "carbon")
        self.shade(kit.finish("Body", bm, self.col, {k: self.mats[k] for k in used}, material, 0), .3, False)

    def band(self, name, material, low, high, start, end, lift=.06, step=.8):
        """A painted stripe from x = start to end, between y = low(x) and high(x), stopping short of the body's edge."""
        pieces = []
        count = max(1, round((end - start) / step))
        xs = [start + (end - start) * i / count for i in range(count + 1)]

        def ends(x):
            edge = smooth(self.car.outline, x) * .955
            return max(-edge, min(edge, low(x))), max(-edge, min(edge, high(x)))
        for a, b in zip(xs, xs[1:]):
            (a0, a1), (b0, b1) = ends(a), ends(b)
            corners = [p for p in ((a, a0), (b, b0), (b, b1), (a, a1))]
            if a1 - a0 < .02:
                corners.pop(3)
            if b1 - b0 < .02:
                corners.pop(1)
            if len(corners) > 2:
                pieces.append(corners)
        self.patch(name, pieces, material, lift=lift, mirror=False, reach=.3)

    def sheet(self, name, material, outlines, z, thick):
        """Flat outlines as a level plate, for wings that are not straight."""
        bm = bmesh.new()
        for outline in outlines:
            area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, [*outline[1:], outline[0]]))
            ring = outline if area > 0 else outline[::-1]
            top, under = ([bm.verts.new((p[0], p[1], h)) for p in ring] for h in (z + thick, z))
            bm.faces.new(top)
            bm.faces.new(under[::-1])
            for i in range(len(ring)):
                j = (i + 1) % len(ring)
                bm.faces.new((under[i], under[j], top[j], top[i]))
        self.finish(name, bm, material)

    def lip(self, material, start=14.4, out=.35, z=1.5, thick=.4):
        """A splitter that follows the car's nose, standing `out` from it."""
        rim = [(start, smooth(self.car.outline, start) - .6)]
        rim += [(min(19.05, x + out * x / 19), y + out) for x, y in self.car.outline if x > start + .8]
        self.sheet("Splitter", material, [[(x, -y) for x, y in rim] + rim[::-1]], z, thick)

    def fin(self, name, material, profile, thick):
        """An upright blade along the middle of the car: its outline as (x, z) points."""
        bm = bmesh.new()
        left, right = ([bm.verts.new((x, y, z)) for x, z in profile] for y in (thick / 2, -thick / 2))
        bm.faces.new(left)
        bm.faces.new(right[::-1])
        for i in range(len(profile)):
            j = (i + 1) % len(profile)
            bm.faces.new((left[i], right[i], right[j], left[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.finish(name, bm, material, .05)

    def ring(self, name, material, centre, radius, thick, tilt):
        """A steering wheel."""
        bm = bmesh.new()
        turns, sides = 24, 8
        rows = [[bm.verts.new(((radius + thick * math.cos(v)) * math.cos(u), (radius + thick * math.cos(v)) * math.sin(u),
                               thick * math.sin(v))) for v in (2 * math.pi * k / sides for k in range(sides))]
                for u in (2 * math.pi * i / turns for i in range(turns))]
        for i in range(turns):
            for k in range(sides):
                a, b = rows[i], rows[(i + 1) % turns]
                bm.faces.new((a[k], b[k], b[(k + 1) % sides], a[(k + 1) % sides]))
        kit.box(bm, -.2, .2, -radius, radius, -.1, .1)
        verts = bm.verts[:]
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(tilt), 3, "Y"))
        bmesh.ops.translate(bm, verts=verts, vec=centre)
        self.finish(name, bm, material)

    def pads(self, name, material, specs):
        """Soft padded shapes for a cockpit: (x, y, z, half length, half width, half height, tilt in degrees)."""
        bm = bmesh.new()
        for x, y, z, a, b, c, tilt in specs:
            verts = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1)["verts"]
            for v in verts:     # swell the ball towards a box
                v.co = Vector([math.copysign(abs(k) ** .55, k) for k in v.co])
            bmesh.ops.scale(bm, vec=(a, b, c), verts=verts)
            bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(tilt), 3, "Y"))
            bmesh.ops.translate(bm, verts=verts, vec=(x, y, z))
        ob = self.finish(name, bm, material)
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))

    def patch(self, name, outlines, material, lift=.07, cell=.7, mirror=True, reach=.5):
        """Lay flat outlines on the body: cut into small cells, then dropped onto its surface."""
        self.laid[name] = outlines
        bm = bmesh.new()
        for outline in outlines:
            for side in ((1, -1) if mirror else (1,)):
                bm.faces.new([bm.verts.new((p[0], p[1] * side, 0)) for p in outline])
        for i in (0, 1):
            low, high = min(v.co[i] for v in bm.verts), max(v.co[i] for v in bm.verts)
            normal = [float(k == i) for k in range(3)]
            at = low + cell
            while at < high:
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                       plane_co=[at * n for n in normal], plane_no=normal)
                at += cell
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for v in bm.verts:
            # On a steep flank a straight-up lift barely clears the paint, so it grows with the slope.
            steep = max(.3, self.car.slope(v.co.x, v.co.y, .3).z)
            v.co.z = self.car.skin(v.co.x, v.co.y) + lift / steep
        for f in bm.faces:
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        self.shade(self.finish(name, bm, material), reach, True)

    def boxes(self, name, material, specs, bevel=.08):
        """Boxes as (x0, x1, y0, y1, z0, z1[, tilt in degrees])."""
        bm = bmesh.new()
        for spec in specs:
            verts = kit.box(bm, *spec[:6])
            if len(spec) > 6:
                centre = ((spec[0] + spec[1]) / 2, 0, (spec[4] + spec[5]) / 2)
                bmesh.ops.rotate(bm, verts=verts, cent=centre, matrix=Matrix.Rotation(math.radians(spec[6]), 3, "Y"))
        self.finish(name, bm, material, bevel)

    def discs(self, name, material, specs, segments=20):
        """Round things that face forwards or back, such as lamps and tailpipes: (x0, x1, y, z, radius), both sides."""
        bm = bmesh.new()
        for x0, x1, y, z, r in specs:
            for side in ((1, -1) if y else (1,)):
                disc = kit.cylinder_y(bm, 0, x0, x1, 0, r, segments)
                bmesh.ops.rotate(bm, verts=disc, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, "Z"))
                bmesh.ops.translate(bm, verts=disc, vec=(0, side * y, z))
        self.finish(name, bm, material)

    def windows(self, *panes, rear=True, surround=None):
        """The windscreen, the rear window and side `panes` as (start, end, lean) for Shape.pane, all from the cabin's own
        lines, with a border of the material `surround`."""
        if surround:
            self.patch("Window surround", [self.car.screen(.22)] + ([self.car.screen(.22, False)] if rear else []), surround, mirror=False, lift=.1, reach=.6)
            self.patch("Window seals", [self.car.pane(*p, grow=.2) for p in panes], surround, lift=.1, cell=.5)
        self.patch("Windscreen", [self.car.screen()], "glass", mirror=False, lift=.15, reach=.8)
        if rear:
            self.patch("Rear glass", [self.car.screen(0, False)], "glass", mirror=False, lift=.15, reach=.8)
        if panes:
            self.patch("Side glass", [self.car.pane(*p) for p in panes], "glass", lift=.15, cell=.5)

    def underside(self):
        """Close the car from below, for when it ends up on its roof: a floor between the sills with a well around each
        wheel, and the running gear on it. Nothing hangs lower than the splitter."""
        car, level = self.car, 2.3
        bm = bmesh.new()
        rows = []
        for x in self.stations():
            edge, bottom = smooth(car.outline, x) * .985, self.sill(x)
            floor = min(level + max(0, (x - 17) * .3), bottom)
            inner = min(edge * .98, min(smooth(car.outline, a) for a in kit.AXLES) - .32 - 2 * TYRE_HW - .35)
            rows.append([bm.verts.new((x, y, z)) for y, z in (
                (-edge, bottom), (-inner, bottom), (-inner, floor), (inner, floor), (inner, bottom), (edge, bottom))])
        for a, b in zip(rows, rows[1:]):
            for j in range(5):
                if (a[j].co - a[j + 1].co).length + (b[j].co - b[j + 1].co).length > 1e-6:
                    bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        self.finish("Floor pan", bm, "mesh")
        # Everything from here on stands out below the floor.
        bm = bmesh.new()
        for side in (-1, 1):
            for x0, x1, y, z, r in ((-13, 6, 1.0, 2.2, .42), (-18.2, -16, 2.6, 2.25, .5)):
                pipe = kit.cylinder_y(bm, 0, x0, x1, 0, r, 10)
                bmesh.ops.rotate(bm, verts=pipe, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, "Z"))
                bmesh.ops.translate(bm, verts=pipe, vec=(0, side * y, z))
        self.finish("Exhaust pipes", bm, "silver")
        gear = [(-16.2, -13, -3.6, 3.6, 1.85, 2.6), (6, 10, -1.9, 1.9, 1.9, 2.6)]      # silencer and engine sump
        self.boxes("Silencer and sump", "mesh", gear, .25)   # dull: flat bright metal mirrors a lamp as a white hole
        arms, panels = [], []
        for axle in kit.AXLES:
            for side in (-1, 1):
                for along in (-1.5, 1.1):
                    arms.append((axle + along, axle + along + .45, *sorted((side * 2.6, side * 6.9)), 2.0, 2.4))
        for side in (-1, 1):
            for y in (3.0, 4.5, 6.0):
                panels.append((-6.8, 5.8, *sorted((side * y, side * (y + .3))), 2.08, 2.4))
        self.boxes("Suspension arms", "gap", arms, 0)
        self.boxes("Floor ribs", "gap", panels, 0)

    def wheels(self):
        for axle in kit.AXLES:
            for side in (-1, 1):
                tag = ("F" if axle > 0 else "R") + ("L" if side > 0 else "R")
                face = smooth(self.car.outline, axle) - .32
                bm = bmesh.new()
                kit.cylinder_y(bm, axle, side * (face - 2 * TYRE_HW), side * face, TYRE_R, TYRE_R, 28)
                self.finish("Tyre." + tag, bm, "tyre", .4)
                bm = bmesh.new()
                kit.cylinder_y(bm, axle, side * (face - .2), side * (face + .02), TYRE_R, 2.75, 24)
                self.finish("Wheel." + tag, bm, "carbon")
                bm = bmesh.new()
                for k in range(10):
                    spoke = kit.box(bm, -.17, .17, 0, .14, .5, 2.7)
                    bmesh.ops.rotate(bm, verts=spoke, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi * k / 5, 3, "Y"))
                    bmesh.ops.translate(bm, verts=spoke, vec=(axle, side * face + (.02 if side > 0 else -.16), TYRE_R))
                kit.cylinder_y(bm, axle, side * face, side * (face + .2), TYRE_R, .7, 14)
                self.finish("Rim." + tag, bm, "rim")

    def mirrors(self, x, inner, outer, z, material="paint"):
        """Their stalks reach in to the glass."""
        inner = smooth(self.car.cabin_width, x) - (z - self.car.level(x)) * self.car.lean - .1
        bm = bmesh.new()
        for side in (1, -1):
            verts = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1)["verts"]
            bmesh.ops.scale(bm, vec=(.75, 1.05, .5), verts=verts)
            bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(side * .35, 3, "Z"))
            bmesh.ops.translate(bm, verts=verts, vec=(x, side * outer, z))
        ob = self.finish("Mirrors", bm, material)
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.boxes("Mirror stalks", "carbon", [(x - .25, x + .2, *sorted((s * inner, s * outer)), z - .35, z - .05)
                                               for s in (1, -1)], .04)


def rounded(points, steps=5):
    """A smooth closed outline through the points."""
    out = []
    for i in range(len(points)):
        a, b, c, d = (Vector(points[(i + k - 1) % len(points)]) for k in range(4))
        for j in range(steps):
            t = j / steps
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def strip(points, width):
    """A thin line along the points, as one four-cornered piece per stretch."""
    points = [Vector(p) for p in points]
    left, right = [], []
    for i, p in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        across = Vector((-along.y, along.x)) * width / 2
        left.append(p + across)
        right.append(p - across)
    return [[left[i], left[i + 1], right[i + 1], right[i]] for i in range(len(points) - 1)]


def ellipse(cx, cy, a, b, turn=0, n=24):
    c, s = math.cos(turn), math.sin(turn)
    angles = [2 * math.pi * k / n for k in range(n)]
    return [(cx + a * math.cos(t) * c - b * math.sin(t) * s, cy + a * math.cos(t) * s + b * math.sin(t) * c) for t in angles]


def lay_weave(ob):
    """Texture coordinates along whichever two axes a face lies flat to: the carbon weave stays one size."""
    me = ob.data
    layer = me.uv_layers[0] if me.uv_layers else me.uv_layers.new(name="UVMap")
    for face in me.polygons:
        steep = max(range(3), key=lambda i: abs(face.normal[i]))
        i, j = [(1, 2), (0, 2), (0, 1)][steep]
        for loop in face.loop_indices:
            co = me.vertices[me.loops[loop].vertex_index].co
            layer.data[loop].uv = (co[i] * 5, co[j] * 5)


def build(blend, collection, build_car):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    col = bpy.data.collections.new(collection)
    scene.collection.children.link(col)
    build_car(col)
    for ob in col.all_objects:
        lay_weave(ob)
    # A dark floor and long soft lights, so the car looks right when the file is opened. None of it is exported.
    stage = bpy.data.collections.new("Stage (not exported)")
    scene.collection.children.link(stage)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6)
    me = bpy.data.meshes.new("Floor")
    bm.to_mesh(me)
    bm.free()
    floor = bpy.data.objects.new("Floor", me)
    floor.data.materials.append(kit.material("Floor", (.030, .031, .034), roughness=.32))
    stage.objects.link(floor)
    for x, y, z, length, width, power in ((0, -1.15, 5.5, 5, .45, 95), (0, 1.25, 5.5, 5, .22, 40), (7, -6, 7, 5, 3, 420)):
        lamp = bpy.data.objects.new("Softbox", bpy.data.lights.new("Softbox", "AREA"))
        lamp.data.shape = "RECTANGLE"
        lamp.data.size, lamp.data.size_y, lamp.data.energy = length, width, power
        lamp.location = (x, y, z)
        lamp.rotation_euler = (math.atan2(y, z) * -1, math.atan2(x, z), 0)
        stage.objects.link(lamp)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    camera.data.angle = math.radians(28)
    camera.location = (9.5, -4.5, 6.5)
    camera.rotation_euler = (Vector((0, 0, .3)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    stage.objects.link(camera)
    scene.camera = camera
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (.35, .42, .55, 1)
    background.inputs["Strength"].default_value = .1
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.view_settings.view_transform = "AgX"
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    print("Saved", blend)


def export(glb, collection):
    col = bpy.data.collections[collection]
    bpy.ops.object.select_all(action="DESELECT")
    # The game draws each part of a car on its own, so they go out as one mesh with a piece for each material. The .blend
    # keeps them apart.
    graph = bpy.context.evaluated_depsgraph_get()
    copies = []
    for ob in col.all_objects:
        copy = bpy.data.objects.new(ob.name, bpy.data.meshes.new_from_object(ob.evaluated_get(graph), depsgraph=graph))
        copy.matrix_world = ob.matrix_world
        bpy.context.scene.collection.objects.link(copy)
        copy.select_set(True)
        copies.append(copy)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply()
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_materials="EXPORT", export_lights=False, export_cameras=False)
    whole.data.calc_loop_triangles()
    print(f"Exported {glb}: {len(whole.data.loop_triangles)} triangles, {len(whole.data.materials)} materials")
    bpy.data.objects.remove(whole)


def picture(path, collection):
    """The car on its own for the game's car menu, three-quarters from the front, on a clear background."""
    scene = bpy.context.scene
    for ob in bpy.data.objects:
        if ob.type == "MESH" and collection not in {c.name for c in ob.users_collection}:
            ob.hide_render = True
    camera = scene.camera
    camera.data.angle = math.radians(26)
    camera.location = (8.2, -5.6, 5.2)
    camera.rotation_euler = (Vector((0, 0, .45)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = 384, 240
    scene.cycles.samples, scene.cycles.use_denoising = 128, True
    scene.view_settings.exposure = 1.1
    next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs["Strength"].default_value = .5
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.quality = "WEBP", "RGBA", 88
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("Wrote", path)


def run(name, collection, build_car):
    """What each car's script does: see the top of this file."""
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    blend = os.path.join(HERE, f"{collection.lower()}.blend")
    if os.path.exists(os.path.join(HERE, f"show_{collection.lower()}.py")):
        # This car's lamps, grille and trim are described once, for the game and for the main menu's picture.
        import show_parts
        details = importlib.import_module("show_" + collection.lower())
        build_car = lambda col: details.build(col, show_parts.Game)  # noqa: E731
    if "--export" not in args and "--picture" not in args:
        if os.path.exists(blend) and "--force" not in args:
            print(f"{blend} exists; keeping it (pass -- --force to rebuild). Exporting it as it is.")
            bpy.ops.wm.open_mainfile(filepath=blend)
        else:
            build(blend, collection, build_car)
    if "--picture" not in args:
        export(os.path.join(ASSETS, name + ".glb"), collection)
    picture(os.path.join(ASSETS, name + "-picture.webp"), collection)
