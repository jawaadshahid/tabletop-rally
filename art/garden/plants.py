"""The Garden's plants: flowers, leaves, lawn daisies and fallen petals. Each is thin sheets with a colour at every corner. Their
light, some of it shining through them, is worked out for each corner too (build_garden_art.py), so in the game they cost no lighting."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from making import linear

# How far a thing shifts up the picture, both ways on the plan, for each metre it stands over the road: the camera looks down at 70 degrees.
SHIFT = math.cos(math.radians(70)) / math.sin(math.radians(70)) * math.sqrt(.5)


class Plants:
    def __init__(self, road):
        """road: (x, y, half its width) at every point near by, in metres, y away from the player."""
        self.road, self.verts, self.faces, self.tints, self.pieces, self.blooms = np.array(road), [], [], [], [], []

    def clear(self, x, y, up, r):
        """Would something this big here leave the road in the picture free? up: how high over the road."""
        px, py = x - SHIFT * up, y + SHIFT * up
        return (np.hypot(self.road[:, 0] - px, self.road[:, 1] - py) - self.road[:, 2]).min() > r - .012

    def add(self, verts, faces, tints):
        n = len(self.verts)
        self.pieces.append((n, len(verts), len(self.faces), len(faces)))
        self.verts += [tuple(v) for v in verts]
        self.faces += [tuple(i + n for i in f) for f in faces]
        self.tints += [tuple(t) for t in tints]

    def sheet(self, foot, out, up, long, wide, colour, curl=0.0, cup=0.0, n=3, tip=1.0, base=.75, shape=.7, notch=0.0):
        """A petal or leaf from its foot along `out`, bending towards `up` by `curl`; its edges lift by `cup`. shape: below 1
        it is broadest near its foot. base, tip: how light it is there."""
        out, up = Vector(out).normalized(), Vector(up)
        up = (up - out * up.dot(out)).normalized()
        side, colour = up.cross(out), Vector(linear(colour))
        p, verts, tints, faces = Vector(foot), [], [], []
        for k in range(n + 1):
            t = k / n
            half = wide / 2 * (math.sin(math.pi * (.10 + .82 * t ** shape)) if k < n else (.42 if notch else .10))
            a = curl * t
            ahead, lift = out * math.cos(a) + up * math.sin(a), up * math.cos(a) - out * math.sin(a)
            tone = colour * (base + (tip - base) * t)
            verts += [p - side * half + lift * cup * half, p - ahead * (notch * long if k == n else 0), p + side * half + lift * cup * half]
            tints += [tone, tone * .88, tone]
            p = p + ahead * long / n
        for k in range(n):
            a, b = 3 * k, 3 * k + 3
            faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2)]
        self.add(verts, faces, tints)

    def stalk(self, a, b, r, colour, bow=.0, sides=4, n=4):
        """A stem from a to b, bowing outwards on the way."""
        a, b, tone = Vector(a), Vector(b), Vector(linear(colour))
        flat = Vector((b.x - a.x, b.y - a.y, 0))
        verts, tints, faces = [], [], []
        for k in range(n + 1):
            t = k / n
            p = a.lerp(b, t) + flat * bow * math.sin(math.pi * t) * .5
            for j in range(sides):
                q = 2 * math.pi * j / sides
                verts.append(p + Vector((math.cos(q), math.sin(q), 0)) * r * (1.15 - .4 * t))
                tints.append(tone * (.6 + .4 * t))
        for k in range(n):
            for j in range(sides):
                i = (j + 1) % sides
                faces.append((k * sides + j, k * sides + i, (k + 1) * sides + i, (k + 1) * sides + j))
        self.add(verts, faces, tints)

    def dome(self, at, up, r, high, colour, rim, rings=3, sides=10, rough=0.0):
        """The middle of a flower: a low dome, darker or lighter at its rim."""
        up = Vector(up).normalized()
        a = up.orthogonal().normalized()
        b, inner, outer = up.cross(a), Vector(linear(colour)), Vector(linear(rim))
        verts, tints, faces = [Vector(at) + up * high], [inner], []
        for k in range(1, rings + 1):
            t = k / rings
            for j in range(sides):
                q = 2 * math.pi * (j + .5 * (k % 2)) / sides
                bump = 1 + rough * (random.random() - .5)
                verts.append(Vector(at) + (a * math.cos(q) + b * math.sin(q)) * r * t * bump + up * high * (1 - t * t) * bump)
                tints.append(inner.lerp(outer, t) * random.uniform(.85, 1.1))
        faces += [(0, 1 + j, 1 + (j + 1) % sides) for j in range(sides)]
        for k in range(rings - 1):
            for j in range(sides):
                i = (j + 1) % sides
                x, y = 1 + k * sides, 1 + (k + 1) * sides
                faces.append((x + j, y + j, y + i, x + i))
        self.add(verts, faces, tints)

    # ---------------------------------------------------------------- blooms: where, which way they face, how big
    def ring(self, at, up, count, long, wide, colour, rise, turn=0.0, start=0.0, **more):
        up = Vector(up).normalized()
        a = up.orthogonal().normalized()
        b = up.cross(a)
        for k in range(count):
            q = turn + 2 * math.pi * k / count + random.uniform(-.06, .06)
            flat = a * math.cos(q) + b * math.sin(q)
            way = flat * math.cos(rise) + up * math.sin(rise)
            self.sheet(Vector(at) + flat * start, way, up, long * random.uniform(.92, 1.06), wide, colour, **more)

    def daisy(self, at, up, r):
        for k, rise in enumerate((.02, .14)):
            self.ring(at, up, 13, r, r * .27, "#fbfaf4" if k else "#e9e9e2", rise, k * .24, curl=-.22, cup=.15, n=3, base=.80, shape=1.0)
        self.dome(Vector(at) + Vector(up).normalized() * r * .05, up, r * .33, r * .17, "#f3a81c", "#ffd23c", rough=.10)

    def cosmos(self, at, up, r, colour="#e0669c"):
        self.ring(at, up, 8, r, r * .74, colour, .16, random.random(), curl=.10, cup=.14, n=4, base=.62, shape=1.25, notch=.10)
        self.dome(Vector(at) + Vector(up).normalized() * r * .05, up, r * .19, r * .13, "#c98312", "#ffcf33", rough=.25)

    def zinnia(self, at, up, r, colour="#d7263d"):
        for k, (count, long, rise) in enumerate(((13, 1.0, .02), (11, .80, .26), (9, .58, .52), (6, .36, .85))):
            self.ring(Vector(at) + Vector(up).normalized() * r * .05 * k, up, count, r * long, r * .34, colour, rise, k * .29, curl=-.25, cup=.22, n=3, base=.62, tip=1.05, shape=1.1)
        self.dome(Vector(at) + Vector(up).normalized() * r * .20, up, r * .15, r * .12, "#ffd84a", "#c97a1c", rings=2, sides=8, rough=.3)

    def marigold(self, at, up, r, colour="#f58a0c"):
        for k, (count, long, rise) in enumerate(((14, .98, -.12), (14, .88, .20), (12, .72, .52), (10, .55, .84), (7, .36, 1.18))):
            self.ring(Vector(at) + Vector(up).normalized() * r * .09 * k, up, count, r * long, r * .50, colour if k % 2 else "#ffb02a", rise, k * .37, curl=.40, cup=-.25, n=2, base=.66, tip=1.1, shape=1.6, notch=.12)

    BLOOMS = {"daisy": daisy, "cosmos": cosmos, "zinnia": zinnia, "marigold": marigold}

    # ---------------------------------------------------------------- whole plants
    def flower(self, kind, x, y, z, over, high, count, r, spread, colours, leaves=16, leaf=(.050, .017), leafy="#4d8a3a"):
        """over: the ground's height over the road there. Leaves and blooms that would hide the road are left out."""
        rng = random
        for k in range(leaves):
            t = k / max(1, leaves - 1)
            a, up = k * 2.4 + rng.uniform(-.3, .3), over + high * (.06 + .62 * t)
            long = leaf[0] * rng.uniform(.8, 1.25) * (1.15 - .45 * t)
            tipx, tipy = x + long * .8 * math.cos(a), y + long * .8 * math.sin(a)
            if not self.clear(tipx, tipy, up, leaf[1] * .5):
                continue
            self.sheet((x, y, z + up - over), (math.cos(a), math.sin(a), rng.uniform(.25, .7)), (0, 0, 1), long, leaf[1] * rng.uniform(.85, 1.2) * (1.1 - .3 * t), leafy, curl=-.8, cup=.22, n=3, base=.62, tip=1.12, shape=.85)
        done, tries = 0, 0
        while done < count and tries < 60:
            tries += 1
            a, far, up = done * 2.4 + rng.uniform(-.5, .5) + tries * .3, spread * math.sqrt((done + .3) / count), high * rng.uniform(.80, 1.06) * (1.04 - .22 * done / count)
            size = r * rng.uniform(.82, 1.1)
            bx, by = x + far * math.cos(a), y + far * math.sin(a)
            if not self.clear(bx, by, over + up, size) or any(math.hypot(bx - p[0], by - p[1]) < (size + p[2]) * .72 for p in self.near(x, y)):
                continue
            face = Vector((.22 + .45 * math.cos(a) * far / spread, -.22 + .45 * math.sin(a) * far / spread, 1))
            self.stalk((x + .006 * math.cos(a), y + .006 * math.sin(a), z), (bx, by, z + up), .0021, "#5d9440", .35)
            self.BLOOMS[kind](self, (bx, by, z + up), face, size, *([colours[done % len(colours)]] if colours else []))
            self.placed.append((bx, by, size))
            self.blooms.append((bx, by, z + up, size))
            done += 1

    placed = []

    def near(self, x, y):
        return [p for p in self.placed if abs(p[0] - x) < .25 and abs(p[1] - y) < .25]

    def lavender(self, x, y, z, high, spikes=11, r=.030):
        for k in range(11):
            a = k * 2.4
            self.sheet((x + r * .4 * math.cos(a), y + r * .4 * math.sin(a), z), (math.cos(a) * .55, math.sin(a) * .55, 1), (math.cos(a), math.sin(a), 0), high * random.uniform(.45, .68), .0052, "#7f9a72", curl=.7, n=2, base=.55, tip=1.1)
        for k in range(spikes):
            a, far = k * 2.4 + random.uniform(-.3, .3), r * math.sqrt((k + .4) / spikes) * 1.35
            up = high * random.uniform(.84, 1.08)
            foot, top = Vector((x + far * .3 * math.cos(a), y + far * .3 * math.sin(a), z)), Vector((x + far * math.cos(a), y + far * math.sin(a), z + up))
            self.stalk(foot, top, .0011, "#83a06c", .2, sides=3, n=2)
            way, colour = (top - foot).normalized(), random.choice(("#7a5bc0", "#8e6bd0", "#6a4fb4"))
            for j in range(4):                              # whorls of buds up the spike
                at = top - way * high * .30 * (1 - j / 3.3)
                self.ring(at, way, 4, .0095 * (1.12 - .15 * j), .0075, colour, .75, j * .6, curl=.3, cup=.2, n=1, base=.72, tip=1.15)

    def low(self, x, y, z, over, r=.034, colour="#fbf7fb"):
        """A cushion of tiny flowers."""
        for k in range(12):
            a = k * 2.4
            self.sheet((x, y, z + .010), (math.cos(a), math.sin(a), .7), (0, 0, 1), r * random.uniform(.8, 1.1), .010, "#588f45", curl=-.6, n=2, base=.6)
        for k in range(20):
            t = (k + .5) / 20
            a, far = k * 2.4, r * math.sqrt(t)
            at = (x + far * math.cos(a), y + far * math.sin(a), z + .040 * math.sqrt(max(.05, 1 - .8 * t)) + random.uniform(-.003, .003))
            self.ring(at, (math.cos(a) * t, math.sin(a) * t, 1), 5, .0076, .0072, colour, .15, random.random(), n=2, base=.86, shape=1.3)

    def cover(self, x, y, z):
        """Small round leaves close to the soil, low enough to drive over."""
        green = random.choice(("#5f9a48", "#6fa653", "#4c8a45"))
        for k in range(random.randint(7, 12)):
            a, far = k * 2.4, .0065 * math.sqrt(k + .3)
            self.sheet((x + far * math.cos(a), y + far * math.sin(a), z + random.uniform(.005, .010)), (math.cos(a), math.sin(a), .15), (0, 0, 1), random.uniform(.010, .015), .012, green, curl=-.3, cup=.2, n=2, base=.6, tip=1.15, shape=1.1)

    def lawn_daisy(self, x, y):
        for _ in range(random.randint(2, 5)):
            px, py, up = x + random.gauss(0, .020), y + random.gauss(0, .020), random.uniform(.020, .036)
            if not self.clear(px, py, up, .014):
                continue
            self.stalk((px, py, 0), (px, py, up), .0008, "#7fa552", sides=3, n=1)
            r, face = random.uniform(.0075, .0105), (random.uniform(-.2, .3), random.uniform(-.3, .2), 1)
            self.ring((px, py, up), face, 12, r, r * .34, "#fdfcf8", .12, random.random(), n=1, base=.9, shape=1.1)
            self.dome((px, py, up + .0006), face, r * .36, r * .2, "#f4b01e", "#ffd640", rings=1, sides=7)

    def petal(self, x, y, z, colour):
        a = random.uniform(0, 6.28)
        self.sheet((x, y, z), (math.cos(a), math.sin(a), .1), (0, 0, 1), random.uniform(.010, .018), .008, colour, curl=.4, cup=.3, n=2, base=.8)

    def patches(self, size=.45):
        """The same plants in square patches, so that the game draws only those in the picture. A phone likes fewer than 65536 corners each."""
        out = {}
        for first, corners, face, faces in self.pieces:
            x, y = self.verts[first][:2]
            part = out.setdefault((math.floor(x / size), math.floor(y / size)), Plants(self.road))
            move = len(part.verts) - first
            part.verts += self.verts[first:first + corners]
            part.tints += self.tints[first:first + corners]
            part.faces += [tuple(i + move for i in f) for f in self.faces[face:face + faces]]
        assert all(len(part.verts) < 65536 for part in out.values())
        return [out[key] for key in sorted(out)]

    def mesh(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        for layer in ("Tint", "Light"):
            mesh.color_attributes.new(layer, "FLOAT_COLOR", "POINT")
        tints = np.ones((len(self.tints), 4), np.float32)
        tints[:, :3] = np.clip(self.tints, 0, .92)
        mesh.color_attributes["Tint"].data.foreach_set("color", tints.ravel())
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        o = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(o)
        return o
