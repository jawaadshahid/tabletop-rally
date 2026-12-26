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
        """road: (x, y, half its width, how high it is) at every point, in metres, y away from the player."""
        self.road, self.verts, self.faces, self.tints, self.pieces, self.blooms = np.array(road), [], [], [], [], []

    def clear(self, x, y, z, r):
        """Would something this big at this height leave the road in the picture free? What it hides lies further back the lower the road is."""
        up = z - self.road[:, 3]
        px, py = x - SHIFT * up, y + SHIFT * up
        return (np.hypot(self.road[:, 0] - px, self.road[:, 1] - py) - self.road[:, 2])[up > .005].min(initial=9) > r - .012

    def add(self, verts, faces, tints):
        n = len(self.verts)
        self.pieces.append((n, len(verts), len(self.faces), len(faces)))
        self.verts += [tuple(v) for v in verts]
        self.faces += [tuple(i + n for i in f) for f in faces]
        self.tints += [tuple(t) for t in tints]

    def sheet(self, foot, out, up, long, wide, colour, curl=0.0, cup=0.0, n=3, tip=1.0, base=.75, shape=.7, notch=0.0, fold=.9):
        """A petal or leaf from its foot along `out`, bending towards `up` by `curl`; its edges lift by `cup`. shape: below 1
        it is broadest near its foot. base, tip: how light it is there. fold: how light one half is beside the other, in a flat one."""
        out, up = Vector(out).normalized(), Vector(up)
        up = (up - out * up.dot(out)).normalized()
        side, colour = up.cross(out), Vector(linear(colour)) if isinstance(colour, str) else colour
        p, verts, tints, faces = Vector(foot), [], [], []
        for k in range(n + 1):
            t = k / n
            half = wide / 2 * (math.sin(math.pi * (.10 + .82 * t ** shape)) if k < n else (.42 if notch else .10))
            a = curl * t
            ahead, lift = out * math.cos(a) + up * math.sin(a), up * math.cos(a) - out * math.sin(a)
            tone = colour * (base + (tip - base) * t)
            if cup:
                verts += [p - side * half + lift * cup * half, p - ahead * (notch * long if k == n else 0), p + side * half + lift * cup * half]
                tints += [tone, tone * .88, tone]
            else:                                            # no fold down its middle: half the corners
                verts += [p - side * half, p + side * half]
                tints += [tone, tone * fold]
            p = p + ahead * long / n
        for k in range(n):
            if cup:
                a, b = 3 * k, 3 * k + 3
                faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2)]
            else:
                faces.append((2 * k, 2 * k + 2, 2 * k + 3, 2 * k + 1))
        self.add(verts, faces, tints)

    def leaf(self, foot, out, up, long, wide, colour, curl=-.4, fold=.80, n=4):
        """A tree's leaf: broadest a third of the way up and drawn out to a point, creased along its middle vein, one half turned to the light."""
        out, up = Vector(out).normalized(), Vector(up)
        up = (up - out * up.dot(out)).normalized()
        side, p, verts, tints, faces = up.cross(out), Vector(foot), [Vector(foot)], [colour * .55], []
        for k in range(1, n):
            t = k / n
            half, a = wide / 2 * math.sin(math.pi * t ** .78) ** .72, curl * t
            ahead, lift = out * math.cos(a) + up * math.sin(a), up * math.cos(a) - out * math.sin(a)
            p = p + ahead * long / n
            verts += [p - side * half + lift * half * .30, Vector(p), p + side * half + lift * half * .30]
            tints += [colour * (.86 + .18 * t), colour * .70, colour * fold * (.86 + .18 * t)]
        verts.append(p + (out * math.cos(curl) + up * math.sin(curl)) * long / n)
        tints.append(colour * 1.02)
        faces += [(0, 1, 2), (0, 2, 3)]
        for k in range(n - 2):
            a = 1 + 3 * k
            faces += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
        a = 1 + 3 * (n - 2)
        faces += [(a, a + 3, a + 1), (a + 1, a + 3, a + 2)]
        self.add(verts, faces, tints)

    def round_leaf(self, foot, out, r, colour, long=1.15, sides=8, tilt=.0):
        """A small round leaf that lies nearly flat: darker where it joins its stem. out: an angle."""
        colour = Vector(linear(colour)) if isinstance(colour, str) else colour
        a, b, foot = Vector((math.cos(out), math.sin(out), tilt)), Vector((-math.sin(out), math.cos(out), 0)), Vector(foot)
        verts, tints = [foot + a * r * .35 - Vector((0, 0, r * .10))], [colour * .60]
        for k in range(sides):
            q = 2 * math.pi * (k + .5) / sides
            verts.append(foot + a * r * long * (1 - math.cos(q)) + b * r * math.sin(q))
            tints.append(colour * (.90 + .16 * math.sin(q) - .14 * math.cos(q)))
        self.add(verts, [(0, (k + 1) % sides + 1, k + 1) for k in range(sides)], tints)

    def stalk(self, a, b, r, colour, bow=.0, sides=3, n=3):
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
            self.ring(at, up, 13, r, r * .27, "#fbfaf4" if k else "#e9e9e2", rise, k * .24, curl=-.22, cup=.15, n=2, base=.80, shape=1.0)
        self.dome(Vector(at) + Vector(up).normalized() * r * .05, up, r * .33, r * .17, "#f3a81c", "#ffd23c", rough=.10)

    def cosmos(self, at, up, r, colour="#e0669c"):
        self.ring(at, up, 8, r, r * .74, colour, .16, random.random(), curl=.10, cup=.14, n=3, base=.62, shape=1.25, notch=.10)
        self.dome(Vector(at) + Vector(up).normalized() * r * .05, up, r * .19, r * .13, "#c98312", "#ffcf33", rough=.25)

    def zinnia(self, at, up, r, colour="#d7263d"):
        for k, (count, long, rise) in enumerate(((13, 1.0, .02), (11, .80, .26), (9, .58, .52), (6, .36, .85))):
            self.ring(Vector(at) + Vector(up).normalized() * r * .05 * k, up, count, r * long, r * .34, colour, rise, k * .29, curl=-.25, cup=.22, n=2, base=.62, tip=1.05, shape=1.1)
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
            if not self.clear(tipx, tipy, z + up - over, leaf[1] * .5):
                continue
            self.sheet((x, y, z + up - over), (math.cos(a), math.sin(a), rng.uniform(.25, .7)), (0, 0, 1), long, leaf[1] * rng.uniform(.85, 1.2) * (1.1 - .3 * t), leafy, curl=-.8, cup=.22, n=2, base=.62, tip=1.12, shape=.85)
        done, tries = 0, 0
        while done < count and tries < 60:
            tries += 1
            a, far, up = done * 2.4 + rng.uniform(-.5, .5) + tries * .3, spread * math.sqrt((done + .3) / count), high * rng.uniform(.80, 1.06) * (1.04 - .22 * done / count)
            size = r * rng.uniform(.82, 1.1)
            bx, by = x + far * math.cos(a), y + far * math.sin(a)
            if not self.clear(bx, by, z + up, size) or any(math.hypot(bx - p[0], by - p[1]) < (size + p[2]) * .72 for p in self.near(x, y)):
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
        for k in range(18):
            t = (k + .5) / 18
            a, far = k * 2.4, r * math.sqrt(t)
            at = (x + far * math.cos(a), y + far * math.sin(a), z + .040 * math.sqrt(max(.05, 1 - .8 * t)) + random.uniform(-.003, .003))
            self.ring(at, (math.cos(a) * t, math.sin(a) * t, 1), 5, .0082, .0086, colour, .15, random.random(), n=2, base=.80, tip=1.05, shape=1.25)

    def cover(self, x, y, z):
        """Small round leaves close to the soil, low enough to drive over."""
        green = random.choice(("#5f9a48", "#6fa653", "#4c8a45"))
        for k in range(random.randint(3, 5)):               # sprigs side by side, each with leaves in pairs, crosswise, the youngest on top
            a, far = k * 2.4 + random.uniform(-.3, .3), .013 * math.sqrt(k)
            px, py, turn = x + far * math.cos(a), y + far * math.sin(a), random.uniform(0, 3.14)
            for level, (r, up, tone) in enumerate(((.0078, .004, .82), (.0068, .0075, 1.0), (.0040, .0105, 1.28))):
                for way in (0, math.pi):
                    q = turn + level * 1.57 + way + random.uniform(-.2, .2)
                    self.round_leaf((px + .0012 * math.cos(q), py + .0012 * math.sin(q), z + up), q, r * random.uniform(.88, 1.1), Vector(linear(green)) * tone, tilt=.12)

    def lawn_daisy(self, x, y):
        for _ in range(random.randint(2, 5)):
            px, py, up = x + random.gauss(0, .020), y + random.gauss(0, .020), random.uniform(.020, .036)
            if not self.clear(px, py, up, .014):
                continue
            self.star(px, py, up, random.uniform(.0075, .0105), 12, "#fdfcf8", "#f8bf2a")

    def star(self, x, y, up, r, count, colour, middle):
        """A small flower as one star with a coloured heart, for lawns."""
        a0, white, heart = random.uniform(0, 6.28), Vector(linear(colour)), Vector(linear(middle))
        verts, tints = [(x, y, up + .0022)], [heart * 1.1]
        for by, h, tone in ((.32, .0016, heart), (.66, .0006, white * .92)):
            verts += [(x + r * by * math.cos(a0 + math.pi * k / count * 2), y + r * by * math.sin(a0 + math.pi * k / count * 2), up + h) for k in range(count)]
            tints += [tone] * count
        verts += [(x + r * math.cos(a0 + math.pi * (k + .5) / count * 2), y + r * math.sin(a0 + math.pi * (k + .5) / count * 2), up) for k in range(count)]
        tints += [white] * count
        faces = []
        for k in range(count):
            n = (k + 1) % count
            faces += [(0, 1 + k, 1 + n), (1 + count + k, 1 + 2 * count + k, 1 + count + n)]
        faces.append(tuple(1 + count + k for k in range(count)))
        self.add(verts, faces, tints)

    def dandelion(self, x, y):
        for k in range(8):
            a = k * .785 + random.uniform(-.2, .2)
            self.sheet((x, y, .003), (math.cos(a), math.sin(a), .22), (0, 0, 1), random.uniform(.030, .046), .012, "#5a9440", curl=-.3, n=2, base=.6)
        for _ in range(random.randint(1, 3)):
            px, py, up = x + random.gauss(0, .014), y + random.gauss(0, .014), random.uniform(.030, .045)
            if self.clear(px, py, up, .014):
                self.star(px, py, up, .0125, 16, "#fbd22a", "#f3a916")

    # ---------------------------------------------------------------- the rest of the garden
    def rosette(self, x, y, z, colours, turns, long, wide, lean, curl, cup=.35, n=2):
        """Leaves round a middle, the inner ones shorter and more upright. lean: how far from upright, inner and outer."""
        for k in range(turns):
            t, a = 1 - k / turns, k * 2.4
            tilt = lean[0] + (lean[1] - lean[0]) * t
            self.sheet((x, y, z + .004 + .010 * (1 - t)), (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)), (-math.cos(a), -math.sin(a), 1), long * (.5 + .5 * t) * random.uniform(.9, 1.1), wide * (.55 + .45 * t), colours[k % len(colours)], curl=curl, cup=cup, n=n, base=.66, tip=1.12, shape=1.3, notch=.10)

    def vegetable(self, kind, x, y, z):
        if kind == "cabbage":
            self.rosette(x, y, z, ("#7fa58a", "#8fb596", "#6f9a7c"), 13, .062, .060, (.35, 1.35), .75, n=3)
            self.dome((x, y, z + .012), (0, 0, 1), .024, .026, "#b9d3a8", "#93b98e", rings=2, sides=9, rough=.12)
        elif kind == "lettuce":
            self.rosette(x, y, z, random.choice((("#a5cf52", "#b9dc6a", "#93c047"), ("#9a5560", "#8c4a52", "#a8606a"))), 19, .052, .056, (.2, 1.3), .45, cup=.30, n=3)
        elif kind == "carrot":
            for k in range(7):
                a, tilt = k * 2.4, random.uniform(.25, .8)
                out, long = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))), random.uniform(.050, .075)
                foot = Vector((x, y, z))
                for j in range(3):                          # feathery: leaflets up each stalk
                    at, side = foot + out * long * (.35 + .25 * j), out.cross(Vector((0, 0, 1))).normalized()
                    for s in (-1, 1):
                        self.sheet(at, out * .7 + side * s, (0, 0, 1), long * .30 * (1.1 - .2 * j), .010, "#6cae45", n=2, base=.8)
                self.sheet(foot, out, (0, 0, 1), long * 1.1, .006, "#7fbb52", n=2, base=.6)
            self.dome((x, y, z - .002), (0, 0, 1), .008, .009, "#ee7f22", "#e36f16", rings=1, sides=7)
        else:
            for k in range(11):
                a, far = k * 2.4, .034 * math.sqrt(k / 11)
                p = Vector((x + far * math.cos(a), y + far * math.sin(a), z + .024 + random.uniform(-.005, .008)))
                for j in (-1, 0, 1):
                    q = a + j * 1.0
                    self.sheet(p, (math.cos(q), math.sin(q), .1), (0, 0, 1), .022, .019, ("#4f9440", "#5b9d48", "#478838")[k % 3], curl=-.3, cup=.2, n=2, base=.65)
            for k in range(3):
                a = k * 2.1 + random.random()
                self.dome((x + .036 * math.cos(a), y + .036 * math.sin(a), z + .006), (0, 0, 1), .0085, .012, "#e0262c", "#b9161f", rings=2, sides=7)
            for k in range(2):
                a = k * 2.7 + random.random()
                self.star(x + .022 * math.cos(a), y + .022 * math.sin(a), z + .036, .0085, 5, "#fbfaf4", "#f0cf3a")

    def spray(self, foot, way, long, green, size, fine=4):
        """A twig with a leaf at its tip and more to its left and right by turns, as they grow; each hangs over a little."""
        foot, way = Vector(foot), Vector(way).normalized()
        side = way.cross(Vector((0, 0, 1))).normalized()
        count = max(3, round(long / size * 2.3))
        end = foot + way * long - Vector((0, 0, long * .18))
        shown = 0
        for k in range(count + 1):
            t = (k + .6) / (count + .6)
            at = foot.lerp(end, t) + Vector((0, 0, .05 * long * math.sin(math.pi * t)))
            s = 0 if k == count else 1 if k % 2 else -1
            out = way * (.62 if s else 1) + side * s * .85 + Vector((random.uniform(-.2, .2), random.uniform(-.2, .2), random.uniform(-.30, .16)))
            leaf = size * random.uniform(.78, 1.12) * (1.08 - .30 * abs(t - .45))
            tip = at + out.normalized() * leaf
            if not (self.clear(at.x, at.y, at.z, .014) and self.clear(tip.x, tip.y, tip.z, .014)):
                continue
            shown += 1
            tone, age = Vector(linear(green)) * random.uniform(.80, 1.16), random.random()
            if age < .10:                                    # young leaves are yellower, a few old ones have turned
                tone = tone.lerp(Vector(linear("#b5cc5a")), .55)
            elif age > .992:
                tone = Vector(linear("#c2a848"))
            up = Vector((random.uniform(-.35, .35), random.uniform(-.35, .35), 1))
            self.leaf(at, out, up, leaf, leaf * .60, tone, curl=random.uniform(-.75, -.25), fold=random.uniform(.70, .92), n=fine)
        if shown > 2:
            self.stalk(foot, foot.lerp(end, .9), .0016, "#6b5640", n=1)

    def leaves(self, x, y, z, top=True):
        """A clump of the tree's leaves: sprays reaching out all round and up, and a darker layer of plain leaves underneath that shuts
        out the light. top: one the camera sees well."""
        green = random.choice(("#5d8a34", "#4f7b30", "#6c9a3c", "#577f39"))
        for k in range(7 if top else 4):
            a, tilt = k * 2.4 + random.uniform(-.4, .4), random.uniform(.05, .75)
            way = (math.cos(a) * math.cos(tilt), math.sin(a) * math.cos(tilt), math.sin(tilt))
            foot = (x + random.gauss(0, .028), y + random.gauss(0, .028), z + random.uniform(-.02, .035))
            self.spray(foot, way, random.uniform(.075, .125), green, random.uniform(.033, .042), 4 if top else 3)
        for _ in range(9):
            lx, ly, lz, a = x + random.gauss(0, .060), y + random.gauss(0, .060), z - random.uniform(.03, .08), random.uniform(0, 6.28)
            if self.clear(lx, ly, lz, .035):
                self.leaf((lx, ly, lz), (math.cos(a), math.sin(a), random.uniform(-.2, .2)), (0, 0, 1), random.uniform(.040, .052), .030, Vector(linear("#3b5c27")), n=3)

    def apple(self, x, y, z, r=.021):
        """An apple among the leaves, red where the sun gets at it."""
        if not self.clear(x, y, z, r + .01):
            return
        n = len(self.tints)
        self.dome((x, y, z - r * .5), (random.uniform(-.3, .3), random.uniform(-.3, .3), 1), r, r * 1.45, "#7c3a22", "#a9b83e", rings=5, sides=14)
        green, red, streak = Vector(linear("#a89a34")), Vector(linear("#8c0f14")), random.uniform(0, 6.28)
        for k in range(1, len(self.tints) - n):
            v = Vector(self.verts[n + k]) - Vector((x, y, z))
            ripe = max(0, min(1, .55 + (v.x * .6 + v.y * .5 + v.z * .5) / r * .6 + .12 * math.sin(math.atan2(v.y, v.x) * 9 + streak)))
            self.tints[n + k] = tuple(green.lerp(red, ripe))
        self.stalk((x, y, z + r * .88), (x + .004, y + .003, z + r * 1.35), .0011, "#4b3825", n=1)

    def creeper(self, x, y, z, reach, flowers=None):
        """Low growth between stones: little round leaves in a loose mat, some with a few flowers in it."""
        green = random.choice(("#5f8f3c", "#4d7d38", "#7a9a44", "#6a8f58"))
        for k in range(random.randint(10, 15)):
            a, far = random.uniform(0, 6.28), reach * math.sqrt(random.random())
            px, py, up = x + far * math.cos(a), y + far * math.sin(a), z + random.uniform(.004, .014) * (1.3 - far / reach)
            if self.clear(px, py, up + .004, .012):
                self.round_leaf((px, py, up), a + random.uniform(-.8, .8), random.uniform(.0060, .0094), Vector(linear(green)) * random.uniform(.72, 1.18), sides=6, tilt=.15)
        for _ in range(random.randint(3, 7) if flowers else 0):
            a, far = random.uniform(0, 6.28), reach * math.sqrt(random.random()) * .9
            px, py = x + far * math.cos(a), y + far * math.sin(a)
            if self.clear(px, py, z + .018, .012):
                self.star(px, py, z + .018, .0065, 5, flowers, "#f3d34a")

    def leafy(self, kind, x, y, z):
        """Plants grown for their leaves, or tall by the water. What would hide the road is left out."""
        def sheet(foot, out, long, wide, colour, **more):
            tip = Vector(foot) + Vector(out).normalized() * long * .8
            if self.clear(tip.x, tip.y, tip.z, wide * .5) and self.clear(*(Vector(foot) + Vector(out).normalized() * long * .45), wide * .4):
                self.sheet(foot, out, (0, 0, 1), long, wide, colour, **more)
        if kind in ("reed", "iris"):
            for k in range(20):
                a, far = k * 2.4, .045 * math.sqrt(k / 20)
                sheet((x + far * math.cos(a), y + far * math.sin(a), z), (.32 * math.cos(a), .32 * math.sin(a), 1), random.uniform(.13, .27), .0095, random.choice(("#6f9a48", "#86ab55", "#5b873f")), curl=-.55, n=3, base=.5, tip=1.1)
            for k in range(3 if kind == "iris" else 2):
                a = k * 2.2
                px, py, up = x + .04 * math.cos(a), y + .04 * math.sin(a), z + random.uniform(.17, .23)
                if not self.clear(px, py, up, .03):
                    continue
                self.stalk((x, y, z), (px, py, up), .0022, "#6d9446", .2, n=2)
                if kind == "iris":
                    self.ring((px, py, up), (0, 0, 1), 3, .030, .022, "#6b4fc0", -.1, k, curl=-.5, n=3, base=.7)
                    self.ring((px, py, up + .004), (0, 0, 1), 3, .022, .014, "#8a70d8", 1.1, k + 1, curl=.3, n=2, base=.8)
                else:
                    self.stalk((px, py, up - .01), (px * 1.001, py, up + .042), .0062, "#6b4327", n=1, sides=6)
        elif kind == "fern":
            for k in range(11):
                a, tilt, long = k * 2.4, random.uniform(.6, 1.15), random.uniform(.13, .20)
                out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
                p = Vector((x, y, z + .01))
                for j in range(9):
                    t, lean = j / 9, tilt + .9 * j / 9
                    p = p + (out * math.sin(lean) + Vector((0, 0, math.cos(lean)))) * long / 9
                    for s in (-1, 1):
                        sheet(tuple(p), side * s + out * .45, .042 * math.sin(math.pi * (.16 + .80 * t)), .012, "#5f9a3f", n=2, base=.72, tip=1.08)
        else:
            self_colours = ("#5a8f58", "#6d9f62", "#4f8450")
            for k in range(15):
                t, a = 1 - k / 15, k * 2.4
                tilt = .35 + .8 * t
                sheet((x + .01 * math.cos(a), y + .01 * math.sin(a), z + .02), (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)), random.uniform(.09, .13), .062, self_colours[k % 3], curl=-.7, cup=.2, n=3, base=.62, tip=1.15, shape=1.0)

    def potful(self, x, y, z, r):
        """Geraniums: round leaves, and heads of small red or pink flowers."""
        for k in range(24):
            a, far = k * 2.4, r * 1.15 * math.sqrt((k + .5) / 24)
            self.round_leaf((x + far * .7 * math.cos(a), y + far * .7 * math.sin(a), z + .035 - .02 * far / r + random.uniform(-.004, .004)), a, random.uniform(.017, .022), Vector(linear("#5b9444")) * random.uniform(.78, 1.12), sides=11, tilt=-.15)
        colour = random.choice(("#d62839", "#ea5a86", "#e8452f"))
        for k in range(6):
            a, far = k * 2.4 + .5, r * .85 * math.sqrt((k + .3) / 6)
            c = Vector((x + far * math.cos(a), y + far * math.sin(a), z + .075))
            for j in range(9):
                t, b = math.sqrt((j + .3) / 9), j * 2.4
                self.ring(c + Vector((.021 * t * math.cos(b), .021 * t * math.sin(b), .012 * (1 - t))), (t * math.cos(b), t * math.sin(b), 1), 5, .0095, .0098, colour, .15, j, n=2, base=.70, tip=1.08, shape=1.25)

    def petal(self, x, y, z, colour):
        a = random.uniform(0, 6.28)
        self.sheet((x, y, z), (math.cos(a), math.sin(a), .1), (0, 0, 1), random.uniform(.010, .018), .008, colour, curl=.4, cup=.3, n=2, base=.8)

    def patches(self, size=.45):
        """The same plants in square patches, so that the game draws only those in the picture. A phone likes fewer than 65536 corners each."""
        out = {}
        for first, corners, face, faces in self.pieces:
            x, y = self.verts[first][:2]
            key, more = (math.floor(x / size), math.floor(y / size)), 0
            while (key, more) in out and len(out[key, more].verts) + corners > 65535:
                more += 1
            part = out.setdefault((key, more), Plants(self.road))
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
