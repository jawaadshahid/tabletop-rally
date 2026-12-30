"""What stands along the road's hard edges in the living room. build-living.mjs gives each stretch of edge to a row of things, every
one of them one of a kind, and each thing a line to follow: here is a model for each, built along its line, bends and all. The
road is always on a thing's near side (-y in its own space), and nothing comes nearer the road than NEAR."""
import math
from contextlib import contextmanager

import bmesh
from mathutils import Matrix, Vector

import desk_things as things
from making import FRONT, RIGHT, Maker, U, ring, toned

PI = math.pi
NEAR = -.022                                                             # the face a car can touch
KINDS = {}
FACE = -.072                                                             # NEAR, as seen from the row the books stand in


def kind(name):
    def keep(make):
        KINDS[name] = make
        return make
    return keep


class Line:
    """A thing's line on the floor, in metres, smoothed, with the road on its right-hand side."""

    def __init__(self, path, route):
        points = [Vector((x * U, -y * U)) for x, y in path]
        if len(points) == 1:
            points.append(points[0] + Vector((.01, 0)))
        middle = points[len(points) // 2]
        near = min(route, key=lambda p: (Vector((p[0] * U, -p[1] * U)) - middle).length)
        ahead = points[min(len(points) - 1, len(points) // 2 + 1)] - points[max(0, len(points) // 2 - 1)]
        if ahead.x * (-near[1] * U - middle.y) - ahead.y * (near[0] * U - middle.x) > 0:
            points.reverse()
        for _ in range(3):                                                # round its corners
            points = [points[0], *[p for a, b in zip(points, points[1:]) for p in (a * .75 + b * .25, a * .25 + b * .75)], points[-1]]
        self.points, self.marks = points, [0.0]
        for a, b in zip(points, points[1:]):
            self.marks.append(self.marks[-1] + (b - a).length)
        self.long = self.marks[-1]

    def at(self, t):
        """Where it is `t` metres along, and which way it runs there."""
        t = max(0.0, min(self.long, t))
        k = max(1, next((i for i, mark in enumerate(self.marks) if mark >= t), len(self.marks) - 1))
        a, b = self.points[k - 1], self.points[k]
        f = (t - self.marks[k - 1]) / max(1e-9, self.marks[k] - self.marks[k - 1])
        before, after = self.points[max(0, k - 3)], self.points[min(len(self.points) - 1, k + 2)]
        return a + (b - a) * f, math.atan2(after.y - before.y, after.x - before.x)

    def pushed(self, back):
        """The same line, `back` metres further from the road."""
        out = Line.__new__(Line)
        ways = [(b - a).normalized() for a, b in zip(self.points, self.points[1:])]
        ways = [(a + b).normalized() for a, b in zip([ways[0], *ways], [*ways, ways[-1]])]
        out.points = [p + Vector((-w.y, w.x)) * back for p, w in zip(self.points, ways)]
        out.marks = [0.0]
        for a, b in zip(out.points, out.points[1:]):
            out.marks.append(out.marks[-1] + (b - a).length)
        out.long = out.marks[-1]
        return out

    def over(self, spots):
        """How far the furthest forward of these spots stands out past NEAR, into the road."""
        most = 0.0
        for q in spots:
            best, side = 9.0, 0.0
            for a, b in zip(self.points, self.points[1:]):
                way = b - a
                f = (q - a).dot(way) / max(1e-12, way.length_squared)
                if not -.02 <= f <= 1.02:                               # past the end of the row there is no near side
                    continue
                gap = (q - a - way * f).length
                if gap < best:
                    best, side = gap, (way.x * (q.y - a.y) - way.y * (q.x - a.x)) / max(1e-9, way.length)
            if best < .3:
                most = max(most, NEAR - side)
        return most

    def spot(self, t, y=0.0, z=0.0):
        p, a = self.at(t)
        return Vector((p.x - y * math.sin(a), p.y + y * math.cos(a), z))

    def bend(self):
        """How far it turns from end to end."""
        a, b = self.at(0)[1], self.at(self.long)[1]
        return abs(math.atan2(math.sin(b - a), math.cos(b - a)))

    @contextmanager
    def frame(self, m, t, y=0.0, turn=0.0, z=0.0, tip=0.0, roll=0.0):
        """Whatever is made inside stands `t` metres along the line, `y` back from it, its x along the line."""
        p, a = self.at(t)
        with m.moved((p.x - y * math.sin(a), p.y + y * math.cos(a), z), a + turn, tip, roll):
            yield m


@contextmanager
def scaled(m, by):
    was = m.at
    m.at = was @ Matrix.Scale(by, 4)
    yield m
    m.at = was


def strip(m, material, colour, line, wide, high, y=0.0, z=0.0, t0=0.0, t1=None, step=.03, soft=True):
    """A bar that follows the line: `wide` across, `high` up, its middle `y` back from the line."""
    t1 = line.long if t1 is None else t1
    n = max(1, round((t1 - t0) / step))
    bm, rows = bmesh.new(), []
    edge = min(wide, high) * (.18 if soft else 0)
    shape = [(-wide / 2, 0), (-wide / 2, high - edge), (-wide / 2 + edge, high), (wide / 2 - edge, high), (wide / 2, high - edge), (wide / 2, 0)]
    for i in range(n + 1):
        t = t0 + (t1 - t0) * i / n
        rows.append([bm.verts.new(line.spot(t, y + q, z + up)) for q, up in shape])
    for a, b in zip(rows, rows[1:]):
        for k in range(len(shape) - 1):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1][::-1])
    return m.add(bm, material, colour, smooth=False)


def tube(m, material, colour, line, radius, y=0.0, z=None, t0=0.0, t1=None, step=.02, sides=12, flat=1.0, radii=None):
    t1 = line.long if t1 is None else t1
    n = max(2, round((t1 - t0) / step))
    ts = [t0 + (t1 - t0) * i / n for i in range(n + 1)]
    r = [radii((t - t0) / (t1 - t0)) for t in ts] if radii else radius
    return m.hose(material, colour, [line.spot(t, y, (radius if z is None else z)) for t in ts], r, sides, flat=flat)


def dots(m, material, colour, spots):
    """Flat round spots, all one mesh: (middle, the way it faces, radius)."""
    bm = bmesh.new()
    for at, faces, r in spots:
        at, n = Vector(at), Vector(faces).normalized()
        u = n.cross(Vector((0, 0, 1))) if abs(n.z) < .9 else Vector((1, 0, 0))
        u.normalize()
        v = n.cross(u)
        bm.faces.new([bm.verts.new(at + n * .0003 + (u * math.cos(a) + v * math.sin(a)) * r) for a in (k * 2 * PI / 8 for k in range(8))])
    return m.add(bm, material, colour, smooth=False, as_drawn=True)


# ------------------------------------------------------------------ games and toys
@kind("dominoes")
def dominoes(m, line, high):
    """A run of them round the bend, set up for a chain: the far end has already gone over."""
    tall, wide, thick, step = .048, .024, .0085, .0295
    n, pips = int(line.long / step), ((0, 0), (-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0))
    flat, white = PI / 2 - math.asin(min(1, thick / step)) - .04, []
    for i in range(n):
        gone = max(0, i - (n - 12))                                          # how far along the fall this one is
        lean = 0 if not gone else flat if gone > 3 else flat * (.2, .5, .85)[gone - 1]
        with line.frame(m, (i + .5) * step, .004 + .0012 * ((i * 7) % 3 - 1), .04 * ((i * 5) % 3 - 1)):
            with m.moved((-thick / 2, 0, 0), 0, tip=-lean):
                m.box("satin", "#1b1c1f", (thick, wide, tall), (thick / 2, 0, 0), .0011)
                for face, way in ((0, -1), (thick, 1)):
                    here = m.at
                    spot = lambda x, y, z: here @ Vector((x, y, z))
                    white.append((spot(face, 0, tall / 2), spot(face + way, 0, tall / 2) - spot(face, 0, tall / 2), -1))
                    for half, count in ((.26, (i * 3 + face > 0) % 6 + 1), (.74, (i * 5) % 7)):
                        for a, b in (pips[1:1 + count] if count % 2 == 0 else (pips[0], *pips[1:count])):
                            white.append((spot(face, a * wide * .26, tall * half + b * tall * .13), spot(face + way, 0, 0) - spot(face, 0, 0), .0021))
    was, m.at = m.at, Matrix()
    dots(m, "satin", "#f1eee4", [w for w in white if w[2] > 0])
    m.at = was


@kind("chess")
def chess(m, line, high):
    """The pieces lined up along the bend, the two sides turn about, and a pawn that has been knocked over."""
    ivory, ebony = "#ead9b4", "#2d201a"
    row = ["rook", "knight", "bishop", "king", "bishop", "knight", "rook"]
    step = .062
    n = max(3, int(line.long / step))
    for i in range(n):
        piece = row[i % len(row)] if i % 3 else "pawn"
        c = ivory if (i // 2) % 2 == 0 else ebony
        t = (i + .5) * line.long / n
        if i == n - 2:
            with line.frame(m, t, .012, .5, z=.019, tip=PI / 2 - .12):
                with scaled(m, 1.7):
                    things.chess_piece(m, (0, 0, 0), "pawn", c, .052)
            continue
        with line.frame(m, t, .004 + .004 * (i % 2), PI if c == ebony else 0):
            with scaled(m, 1.7):
                things.chess_piece(m, (0, 0, 0), piece, c, {"pawn": .044, "king": .062, "rook": .048}.get(piece, .054))


@kind("train")
def train(m, line, high):
    """A wooden railway: a curve of track, and an engine pulling four trucks round it, each with its own load."""
    wood, y = "#e2c08c", .028
    strip(m, "timber", wood, line, .048, .012, y, step=.02)
    for q in (-.014, .014):                                               # the grooves its wheels run in
        strip(m, "matte", "#9c7a4e", line, .0065, .0006, y + q, .012, step=.02, soft=False)
    for t in (.004, line.long - .004):
        with line.frame(m, t, y):
            m.turned("timber", wood, [(.009, 0), (.009, .012), (0, .012)], sides=12)
    red, green, blue, yellow, black = "#b8382c", "#3f7d55", "#2f5f9e", "#e2b23a", "#25262b"
    r, floor = .011, .0125

    def wheels(xs, colour=black, size=r):
        for x in xs:
            for s in (-1, 1):
                m.turned("timber", colour, [(size, 0), (size, .006), (size * .45, .0075), (0, .0075)], (x, s * .019, floor + size * .7), (-s * PI / 2, 0, 0), 14)

    def bed(long, colour=wood):
        m.box("timber", colour, (long, .038, .010), (0, 0, floor + r * .7), .002)
        m.turned("alloy", "#b9bdc4", [(.005, 0), (.005, .004), (0, .004)], (long / 2, 0, floor + r * .8), (0, PI / 2, 0), 10)
        return floor + r * .7 + .010

    cars = ["engine", "logs", "tank", "blocks", "coach"]
    pitch = min(.128, (line.long - .06) / len(cars))
    start = (line.long - pitch * len(cars)) / 2 + pitch / 2
    for i, car in enumerate(cars):
        with line.frame(m, start + (len(cars) - 1 - i) * pitch, y):
            top = bed(pitch - .018)
            wheels((-.03, .03) if car != "engine" else (-.036, 0, .036))
            if car == "engine":
                m.rod("timber", red, (-.012, 0, top + .017), (.05, 0, top + .017), .0165, 18)
                m.turned("timber", black, [(.0165, 0), (.014, .003), (0, .003)], (.05, 0, top + .017), (0, PI / 2, 0), 18)
                m.box("timber", red, (.036, .04, .046), (-.034, 0, top), .0025)
                m.box("timber", blue, (.046, .048, .007), (-.034, 0, top + .046), .0025)
                for s in (-1, 1):
                    m.box("matte", "#1a1b1e", (.016, .0006, .016), (-.034, s * .0203, top + .022), 0)
                m.turned("timber", black, [(.0062, 0), (.0062, .014), (.0105, .024), (.0075, .024)], (.032, 0, top + .031), sides=14)
                m.turned("alloy", "#d9b85a", [(.0085, 0), (.0072, .006), (0, .009)], (.008, 0, top + .0325), sides=14)
            elif car == "logs":
                for k, (q, up) in enumerate(((-.011, 0), (.011, 0), (0, .017))):
                    m.rod("timber", ("#a8774a", "#96693f", "#b58555")[k], (-.042, q, top + .0105 + up), (.042, q, top + .0105 + up), .0098, 12, .001)
                for x in (-.03, .03):
                    for s in (-1, 1):
                        m.box("timber", green, (.006, .005, .03), (x, s * .0215, top), .001)
            elif car == "tank":
                m.rod("timber", yellow, (-.04, 0, top + .017), (.04, 0, top + .017), .0165, 18, .004)
                m.turned("timber", black, [(.007, 0), (.007, .006), (0, .006)], (0, 0, top + .033), sides=12)
                for x in (-.022, .022):
                    m.box("timber", black, (.008, .04, .006), (x, 0, top), .001)
            elif car == "blocks":
                for size, at in (((.092, .004, .02), (0, .017, 0)), ((.092, .004, .02), (0, -.017, 0)), ((.004, .034, .02), (.044, 0, 0)), ((.004, .034, .02), (-.044, 0, 0))):
                    m.box("timber", green, size, (at[0], at[1], top), .001)
                for k, c in enumerate((yellow, red, blue, "#efe6d2", red)):
                    m.box("timber", c, (.016, .014, .015), (-.03 + .015 * k, -.006 + .012 * (k % 2), top + .003 + .004 * (k % 3)), .0012, turn=(0, 0, .5 * k))
            else:
                m.box("timber", blue, (.09, .036, .034), (0, 0, top), .003)
                m.box("timber", "#efe6d2", (.094, .04, .006), (0, 0, top + .034), .003)
                for x in (-.028, 0, .028):
                    for s in (-1, 1):
                        m.box("matte", "#f6edc8", (.016, .0006, .014), (x, s * .0183, top + .014), 0)


@kind("dolls")
def dolls(m, line, high):
    """A set of nesting dolls stood in a row, biggest to smallest, each in its own colours."""
    looks = (("#c4342c", "#e0b02a", "#2f62a8"), ("#2f62a8", "#e9e2d0", "#c4342c"), ("#3f8a57", "#e0b02a", "#c4342c"), ("#e0b02a", "#c4342c", "#3f8a57"), ("#8a5fb0", "#e9e2d0", "#e0b02a"),
             ("#dd7a2b", "#2f62a8", "#e9e2d0"), ("#c4342c", "#3f8a57", "#e0b02a"))
    n = len(looks)
    sizes = [1 - .1 * k for k in range(n)]
    gap = (line.long - sum(.105 * s for s in sizes)) / (n + 1)
    t = gap
    for k, (body, scarf, flower) in enumerate(looks):
        s = sizes[k]
        tall, r = .2 * s, .05 * s
        with line.frame(m, t + r, r + NEAR + .006, .25 * math.sin(k * 2.1)):
            m.turned("gloss", body, [(0, 0), (r * .78, 0), (r * .98, tall * .10), (r, tall * .26), (r * .90, tall * .46), (r * .62, tall * .60)], sides=28)
            m.turned("gloss", scarf, [(r * .62, tall * .60), (r * .74, tall * .72), (r * .72, tall * .86), (r * .48, tall * .97), (0, tall)], sides=28)
            m.turned("gloss", "#1c1d20", [(r * .625, tall * .596), (r * .635, tall * .604)], sides=28)
            face = lambda q, z: (0, -q, z)
            m.flat("satin", "#f3d9bd", ring(r * .46, 1, 18), face(r * .705, tall * .77), (PI / 2 - .10, 0, 0))
            m.flat("satin", "#5a3a24", [(r * .46 * math.cos(a), r * .46 * math.sin(a) * (1 if a < PI else .0)) for a in (i * PI / 9 for i in range(10))][::-1] + [(r * .40 * math.cos(a), r * .26 * math.sin(a) + r * .2) for a in (i * PI / 9 for i in range(10))],
                   face(r * .712, tall * .77), (PI / 2 - .10, 0, 0))
            for q in (-1, 1):
                m.flat("satin", "#26282d", ring(r * .055, 1, 8), (q * r * .17, -r * .725, tall * .785), (PI / 2 - .1, 0, 0))
                m.flat("satin", "#e88a84", ring(r * .075, 1, 8), (q * r * .27, -r * .72, tall * .745), (PI / 2 - .1, 0, 0))
            m.flat("satin", "#c4342c", ring(r * .06, 1.8, 8), face(r * .745, tall * .725), (PI / 2 - .1, 0, 0))
            m.flat("satin", "#f0e6cf", ring(r * .60, .84, 20), face(r * 1.004, tall * .28), (PI / 2, 0, 0))
            for i in range(5):
                a = i * 2 * PI / 5
                m.flat("satin", flower, ring(r * .13, 1, 10), (r * .24 * math.cos(a), -r * 1.012, tall * .28 + r * .24 * math.sin(a)), (PI / 2, 0, 0))
            m.flat("satin", "#e0b02a" if flower != "#e0b02a" else "#c4342c", ring(r * .11, 1, 10), face(r * 1.02, tall * .28), (PI / 2, 0, 0))
        t += 2 * r + gap


@kind("skittles")
def skittles(m, line, high):
    """Wooden skittles, each with its own stripe, two of them down, and the ball that did it."""
    stripes = ("#c4342c", "#2f62a8", "#e0b02a", "#3f8a57", "#8a5fb0", "#dd7a2b")
    tall, r = .16, .026
    shape = [(0, 0), (r * .8, 0), (r, tall * .08), (r, tall * .32), (r * .62, tall * .58), (r * .5, tall * .68), (r * .66, tall * .80), (r * .6, tall * .93), (r * .3, tall), (0, tall)]
    n = max(3, int((line.long - .09) / .075))
    for k in range(n):
        t = .035 + k * (line.long - .1) / max(1, n - 1) * .86
        down = k in (1, n - 2)
        with line.frame(m, t, .008 + (.03 if down else .012 * (k % 2)), (.9 if k == 1 else -2.2) if down else 0, z=r if down else 0, tip=PI / 2 if down else 0):
            m.turned("timber", "#e8cf9f", shape, sides=24)
            m.turned("gloss", stripes[k % len(stripes)], [(r * .665, tall * .795), (r * .68, tall * .82), (r * .665, tall * .845)], sides=24)
            m.turned("gloss", stripes[k % len(stripes)], [(r * 1.004, tall * .12), (r * 1.004, tall * .2)], sides=24)
    with line.frame(m, line.long - .04, .012):
        m.turned("timber", "#b8382c", [(.034 * math.sin(a), .034 - .034 * math.cos(a)) for a in (i * PI / 12 for i in range(13))], sides=24)


@kind("cards")
def cards(m, line, high):
    """A fence of playing cards leant together in pairs round the corner, with a few that would not stand."""
    long, wide, lean = .089, .058, .42
    foot, top = long * math.sin(lean), long * math.cos(lean)
    reds = ("#c4342c", "#1c1d20")

    def card(face_up, k):
        m.box("card", "#f6f2e8", (wide, long, .0006), (0, 0, 0), 0)
        if face_up:
            c = reds[k % 2]
            for q in ((0, 0), (-.3, .3), (.3, -.3), (-.3, -.3), (.3, .3))[:1 + k % 5]:
                m.flat("satin", c, [(.007 * x, .009 * y) for x, y in ((0, 1), (-1, 0), (0, -1), (1, 0))] if k % 2 == 0 else ring(.006, 1, 10), (q[0] * wide, q[1] * long, .0008))
        else:
            m.box("card", "#2f5f9e", (wide - .007, long - .007, .0002), (0, 0, .0006), 0)
            m.box("card", "#e9e2d0", (wide - .022, long - .022, .0001), (0, 0, .0008), 0)
            m.box("card", "#2f5f9e", (wide - .028, long - .028, .0001), (0, 0, .0009), 0)

    pitch = wide + .012
    n = int((line.long - .1) / pitch)
    for k in range(n):
        with line.frame(m, .012 + (k + .5) * pitch, .004 + foot):
            for s in (-1, 1):
                with m.moved((0, s * foot / 2, top / 2), 0, 0, -s * (PI / 2 - lean)):
                    card(k % 3 == (0 if s < 0 else 1), k + (s > 0))
    for k in range(3):                                                    # the ones that fell
        with line.frame(m, line.long - .09 + .03 * k, .03 + .012 * k, .5 + .9 * k, z=.0008 * k + .0004):
            card(k != 1, k + 2)


@kind("games")
def games(m, line, high):
    """Board games in their boxes, stacked as they came out of the cupboard."""
    boxes = ((.40, .27, .05, "#2f5f9e", "SNAKES & LADDERS", "#f3e9c9"), (.37, .25, .045, "#b8382c", "LUDO", "#f6e7a8"), (.3, .21, .04, "#3f7d55", "DRAUGHTS", "#efe6d2"))
    z = 0
    for k, (w, d, h, c, name, ink) in enumerate(boxes):
        w = min(w, line.long - .03 * k)
        with line.frame(m, line.long / 2 + .01 * (k - 1), -NEAR * -1 + d / 2 + .012 * k - .022 + .0, .06 * (k - 1), z=z):
            m.box("board", toned(c, .8), (w - .006, d - .006, h * .5), (0, 0, 0), .002)
            m.box("board", c, (w, d, h * .62), (0, 0, h * .38), .003)
            m.box("matte", toned(c, 1.25, .1), (w - .03, d - .03, .0002), (0, 0, h + .0001), 0)
            m.text("matte", ink, name, min(.05, (w - .06) / max(4, len(name)) * 1.5), (0, -d * .12, h + .0004), wide=w - .06)
            m.box("matte", ink, (w * .5, .004, .0002), (0, -d * .3, h + .0003), 0)
        z += h + .0006


# ------------------------------------------------------------------ the fireside
@kind("fender")
def fender(m, line, high):
    """The hearth's brass fender: a moulded foot, a pierced gallery of little balusters, and a rail on turned posts."""
    brass, dark = "#c9a24a", "#a07c30"
    strip(m, "brass", brass, line, .034, .014, .008)
    strip(m, "brass", dark, line, .022, .006, .008, .014)
    strip(m, "brass", brass, line, .012, .005, .008, .058)
    n = max(2, round(line.long / .034))
    for i in range(n + 1):
        t = i * line.long / n
        if i % 9 == 0:
            continue
        with line.frame(m, t, .008):
            m.turned("brass", brass, [(.0028, .02), (.0045, .03), (.0026, .04), (.0045, .05), (.0028, .058)], sides=8)
    posts = max(2, round(line.long / .3))
    for i in range(posts + 1):
        with line.frame(m, min(line.long - .012, max(.012, i * line.long / posts)), .008):
            m.turned("brass", brass, [(0, 0), (.017, 0), (.017, .016), (.008, .022), (.0065, .06), (.0105, .068), (.0065, .078), (.006, .092), (.012, .1), (.013, .108), (.008, .116), (0, .118)], sides=16)
    tube(m, "brass", brass, line, .0062, .008, .092, .012, line.long - .012, sides=10)


# ------------------------------------------------------------------ books, records and papers
@kind("books")
def books(m, line, high):
    """What has come off the shelves, along the bookcase's foot: piles, a row gone over like dominoes, and one left open."""
    covers = list(range(40))
    k, t = 0, .01

    def next_cover():
        """Each cover once: when they are all out, the row is finished."""
        nonlocal k
        k += 1
        if k > 41:
            raise StopIteration
        return (k * 11) % 42

    def volume(w, d, h, z=0.0, turn=0.0, off=0.0, hard=True):
        with m.moved((0, off, 0), turn):
            try:
                things.volume(m, next_cover(), w, d, h, z, hard)
            except KeyError:
                things.volume(m, 0, w, d, h, z, hard)

    def pile(n, wild):
        def make():
            z = 0
            for i in range(n):
                h = (.03, .022, .036, .026, .018)[(i + k) % 5]
                volume(.2 - .012 * ((i + k) % 3), .135 - .01 * ((i * 2 + k) % 3), h, z, PI / 2 + wild * math.sin(1.7 * (i + k)), .005 * math.sin(i * 2.3))
                z += h
        return make, .15

    def leaning(n):
        def make():
            lean = .0
            for i in range(n):
                # Each on its back edge, leaning on the one before; the first lies on a book left flat.
                with m.moved(((i - (n - 1) / 2) * .042, 0, 0), 0, tip=-(.95 - .05 * i)):
                    volume(.19 - .01 * (i % 2), .13, .028, 0, PI / 2, 0)
        return make, n * .042 + .16

    def tent():
        with m.moved((0, FACE - things.NEAR, 0)):
            things.tent(m, .18, .14, .05, .24, cover=next_cover())

    def opened():
        with m.moved((0, FACE - things.NEAR, 0)):
            things.open_book(m, .3, .2, .03, .24)

    # `tent` and `open_book` lie behind their own near face, not round their middle.
    row = [pile(4, .12), leaning(5), (tent, .2), pile(3, .3), (opened, .32), pile(5, .08), leaning(4), pile(2, .5), (tent, .2), pile(3, .2), leaning(3), pile(4, .1)]
    for make, wide in row:
        if t + wide > line.long:
            continue
        try:
            with line.frame(m, t + wide / 2, .072 + NEAR + .004):
                make()
        except StopIteration:
            break
        t += wide + .012


@kind("records")
def records(m, line, high):
    """LPs out of their crate, each sleeve its own, leaning one on the next; the last has slid half out of its sleeve."""
    side, sleeves = .312, (("#d8b23a", "#1c1d20", 0), ("#2f5f9e", "#e9e2d0", 1), ("#b8382c", "#f3d98a", 2), ("#e9e2d0", "#c4342c", 3), ("#3f7d55", "#e3b233", 4), ("#26282d", "#dd7a2b", 5),
                           ("#8a5fb0", "#e9e2d0", 1), ("#dd7a2b", "#2f5f9e", 0), ("#7fa8a0", "#26282d", 3))
    lean = .98
    pitch = min(.085, (line.long - .2) / (len(sleeves) - 1))
    n = max(2, min(len(sleeves), int((line.long - .2) / pitch) + 1))
    for i in range(n):
        back, ink, art = sleeves[i]
        with line.frame(m, .05 + i * pitch, side / 2 + NEAR + .004, .03 * math.sin(i * 2.4)):
            with m.moved((0, 0, 0), 0, tip=(PI / 2 - lean) * (1 if i < n - 1 else .25)):
                if True:
                    # Now x is up the sleeve, and z out of its front, which looks back along the line and up.
                    with m.moved((side / 2, 0, 0)):
                        m.box("card", back, (side, side, .0035), (0, 0, 0), .0008)
                        z = .0037
                        if art == 0:
                            for r in (.12, .085, .05):
                                m.flat("matte", ink if r != .085 else back, ring(r, 1, 28), (0, 0, z + .0002 * (.13 - r) * 50))
                        elif art == 1:
                            for q in range(5):
                                m.box("matte", ink, (.03, side - .04, .0002), (-.1 + q * .05, 0, z), 0)
                        elif art == 2:
                            m.flat("matte", ink, [(-.13, -.13), (.13, -.13), (-.13, .13)], (0, 0, z))
                        elif art == 3:
                            m.flat("matte", ink, ring(.09, 1, 28), (.03, .03, z))
                            m.box("matte", "#1c1d20", (.008, side - .06, .0002), (-.11, 0, z), 0)
                        elif art == 4:
                            for q in range(4):
                                m.flat("matte", ink if q % 2 == 0 else toned(back, .6), ring(.13 - .03 * q, 1, 4), (0, 0, z + .0002 * q), (0, 0, PI / 4))
                        else:
                            m.box("matte", ink, (side - .05, .05, .0002), (0, .06, z), 0)
                            m.box("matte", toned(ink, .7), (side - .05, .02, .0002), (0, -.02, z), 0)
                        if i == n - 1:
                            m.turned("gloss", "#101012", [(0, .0045), (.15, .0045), (.15, .0058), (0, .0058)], (.1, .05, 0), sides=48)
                            m.turned("matte", "#c4342c", [(0, .006), (.05, .006)], (.1, .05, 0), sides=28)
                            m.turned("matte", "#efe6d2", [(0, .0062), (.004, .0062)], (.1, .05, 0), sides=10)


@kind("newspapers")
def newspapers(m, line, high):
    """The week's papers, tied up with string for the recycling."""
    w, d = min(.4, line.long - .04), .29
    with line.frame(m, line.long / 2, d / 2 + NEAR + .004, .05):
        z = 0
        for i in range(9):
            h = .009 + .003 * (i % 3)
            m.box("pages", ("#e6e1d3", "#dcd6c6", "#ece8dc")[i % 3], (w - .01 * (i % 2), d - .008 * ((i + 1) % 3), h), (.004 * math.sin(i * 2), .003 * math.cos(i * 3), z), .003, turn=(0, 0, .02 * math.sin(i * 1.7)))
            z += h
        m.text("matte", "#1f2125", "THE EVENING LAP", .032, (0, d * .3, z + .0003), wide=w - .05)
        m.box("matte", "#1f2125", (w - .05, .0022, .0002), (0, d * .2, z + .0002), 0)
        m.box("matte", "#8f8a7c", (w * .42, d * .3, .0002), (-w * .23, -d * .08, z + .0002), 0)
        for q in range(7):
            m.box("matte", "#55524a", (w * .4, .0028, .0002), (w * .24, d * .12 - q * d * .055, z + .0002), 0)
        for q in range(3):
            m.box("matte", "#55524a", (w - .06, .0028, .0002), (0, -d * .32 - q * d * .05, z + .0002), 0)
        for a, b in (((-w / 2 - .002, 0), (w / 2 + .002, 0)), ((0, -d / 2 - .002), (0, d / 2 + .002))):
            m.hose("matte", "#c2a06a", [(a[0], a[1], .002), (a[0], a[1], z + .002), (b[0], b[1], z + .002), (b[0], b[1], .002)], .0022, 6)
        m.hose("matte", "#c2a06a", [(0, 0, z + .003), (.03, .02, z + .012), (.05, .0, z + .004), (.0, 0, z + .004), (-.04, -.02, z + .012), (-.05, .01, z + .004)], .002, 6)


# ------------------------------------------------------------------ soft things
def soft_box(m, material, colour, size, at=(0, 0, 0), turn=(0, 0, 0), plump=.02, piping=None, buttons=0):
    """A cushion: a square pad with pinched corners, fattest in its middle."""
    w, d, h = size
    bm = bmesh.new()
    n = 10
    grid = {}
    for face in (-1, 1):
        for i in range(n + 1):
            for j in range(n + 1):
                u, v = i / n * 2 - 1, j / n * 2 - 1
                swell = (1 - u ** 4) * (1 - v ** 4)
                pinch = 1 - .06 * (abs(u) * abs(v)) ** 3
                rim = max(abs(u), abs(v)) ** 6
                grid[face, i, j] = bm.verts.new((u * w / 2 * pinch, v * d / 2 * pinch, h / 2 + face * (h / 2 * (1 - rim) * (.35 + .65 * swell ** .5) + plump * swell)))
        for i in range(n):
            for j in range(n):
                corners = [grid[face, i, j], grid[face, i + 1, j], grid[face, i + 1, j + 1], grid[face, i, j + 1]]
                bm.faces.new(corners if face > 0 else corners[::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    m.add(bm, material, colour, at, turn, as_drawn=True)
    if piping:
        edge = [(u * w / 2 * .985, v * d / 2 * .985, h / 2) for u, v in [(-1 + 2 * k / n, -1) for k in range(n)] + [(1, -1 + 2 * k / n) for k in range(n)] + [(1 - 2 * k / n, 1) for k in range(n)] + [(-1, 1 - 2 * k / n) for k in range(n)]]
        with m.moved(at, turn[2], -turn[1], turn[0]):
            m.hose("cloth", piping, edge, .004, 6, closed=True)
    if buttons:
        with m.moved(at, turn[2], -turn[1], turn[0]):
            m.turned("cloth", piping or toned(colour, .7), [(0, h + plump * .86), (.012, h + plump * .86), (.008, h + plump * .86 + .004), (0, h + plump * .86 + .005)], sides=12)


@kind("cushions")
def cushions(m, line, high):
    """The sofa's spare cushions on the rug, each its own cloth: a green velvet square lying flat, a striped bolster, and a
    knitted one stood on its edge against it."""
    t = .02
    with line.frame(m, t + .22, .23 + NEAR + .012, .12):
        soft_box(m, "felt", "#3f6b4a", (.43, .43, .11), plump=.04)
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.hose("cloth", "#d9a53a", [(sx * .2, sy * .2, .05), (sx * .23, sy * .23, .04), (sx * .25, sy * .25, .008)], [.006, .01, .004], 6)
    t += .47
    with line.frame(m, t + .2, .075 + NEAR + .006, .04):
        m.rod("cloth", "#b5533c", (-.19, 0, .075), (.19, 0, .075), .075, 24, .02)
        for s in (-1, 1):
            m.turned("cloth", "#e9e2d0", [(0, 0), (.014, 0), (.01, .006), (0, .007)], (s * .19, 0, .075), (0, s * PI / 2, 0), 12)
            for i in range(10):
                a = i * PI / 5
                m.hose("cloth", "#8f3f2e", [(s * .19, .014 * math.cos(a), .075 + .014 * math.sin(a)), (s * .184, .06 * math.cos(a), .075 + .06 * math.sin(a)), (s * .17, .075 * math.cos(a), .075 + .075 * math.sin(a))], .002, 5)
        for x in (-.1, 0, .1):
            m.turned("cloth", "#e9e2d0", [(.0755, 0), (.0755, .012)], (x - .006, 0, .075), (0, PI / 2, 0), 24)
    t += .43
    if t + .3 < line.long + .1:
        with line.frame(m, min(line.long - .2, t + .19), .2 + NEAR, -.08):
            with m.moved((0, 0, .17), 0, 0, PI / 2 - .28):
                soft_box(m, "knit", "#e9e2d0", (.36, .36, .1), (0, 0, -.05), plump=.03)


@kind("snake")
def snake(m, line, high):
    """A draught excluder: a long patchwork snake that has come away from the door."""
    r, patches = .043, ("#b5533c", "#d9a53a", "#3f6f78", "#e9e2d0", "#7d5aa6", "#4f8a63", "#c8483c", "#2f5f9e")
    y, body = r + NEAR + .003, line.long - .14
    n = max(3, round(body / .13))
    fat = lambda t: r * (.34 + .66 * min(1, (t / .28) ** .6)) if t < .28 else r * (1 + .05 * math.sin(t * 40))
    for i in range(n):
        a, b = i * body / n, (i + 1) * body / n
        steps = 7
        points = [line.spot(a + (b - a) * k / steps, y + .012 * math.sin((a + (b - a) * k / steps) * 9), 0) for k in range(steps + 1)]
        radii = [fat(a + (b - a) * k / steps) for k in range(steps + 1)]
        m.hose("cloth", patches[i % len(patches)], [(p.x, p.y, q * .86) for p, q in zip(points, radii)], radii, 14, flat=.86)
    with line.frame(m, body + .05, y + .012 * math.sin(body * 9), .06):
        m.pebble("cloth", "#4f8a63", (.16, .105, .075), (0, 0, 0), square=.25, cuts=6)
        for s in (-1, 1):
            m.turned("gloss", "#f3efe2", [(0, 0), (.011, 0), (.009, .004), (0, .005)], (.03, s * .03, .066), (s * -.5, .2, 0), 12)
            m.turned("gloss", "#1c1d20", [(0, .005), (.005, .005), (.003, .007), (0, .0075)], (.03, s * .03, .066), (s * -.5, .2, 0), 10)
        m.flat("cloth", "#c8342c", [(0, -.007), (.05, -.007), (.075, -.016), (.058, 0), (.075, .016), (.05, .007), (0, .007)], (.074, 0, .012))


@kind("yoga mat")
def yoga_mat(m, line, high):
    """A rolled exercise mat with its carrying strap."""
    long, r = min(.62, line.long - .04), .062
    with line.frame(m, line.long / 2, r + NEAR + .004):
        m.rod("matte", "#3f8f8a", (-long / 2, 0, r), (long / 2, 0, r), r, 28, .004)
        for s in (-1, 1):                                                 # the end of the roll: a spiral
            turns, pts = 4.2, []
            for k in range(90):
                a = k / 89 * turns * 2 * PI
                far = r * (.16 + .8 * k / 89)
                pts.append((s * (long / 2 + .0008), far * math.cos(a), r + far * math.sin(a)))
            m.hose("matte", "#2c6b67", pts, .0016, 4)
        for x in (-long * .28, long * .28):
            m.turned("cloth", "#26282d", [(r + .0015, 0), (r + .0015, .024)], (x - .012, 0, r), (0, PI / 2, 0), 28)
        m.hose("cloth", "#26282d", [(-long * .28, 0, 2 * r + .001), (-long * .1, .01, 2 * r + .022), (long * .1, -.01, 2 * r + .022), (long * .28, 0, 2 * r + .001)], .011, 6, flat=.18)


@kind("slippers")
def slippers(m, line, high):
    """A pair of tartan slippers, kicked off by the pouffe."""
    for k, (t, turn) in enumerate(((.3, .08), (.7, -.4))):
        with line.frame(m, line.long * t, .06 + NEAR + .004 + .045 * k, -PI / 2 + turn):
            # In here x is across the foot and y along it: they lie along the road's edge, one askew.
            m.pebble("matte", "#8a6a4a", (.105, .285, .012), (0, 0, 0), square=.35, cuts=5)
            m.pebble("cloth", "#7a2f2a", (.1, .28, .028), (0, 0, .008), square=.35, cuts=5)
            m.pebble("cloth", "#efe6d2", (.07, .13, .008), (0, -.06, .03), square=.3, cuts=4)
            m.pebble("cloth", "#8b3a33", (.108, .15, .075), (0, .065, .008), square=.3, cuts=6)
            m.hose("cloth", "#efe6d2", [(-.046, -.004, .034), (-.03, -.012, .05), (0, -.016, .058), (.03, -.012, .05), (.046, -.004, .034)], .009, 7)


# ------------------------------------------------------------------ what came in from the cold
@kind("umbrella")
def umbrella(m, line, high):
    """A long umbrella, rolled and strapped, lying along the skirting where it was dropped."""
    long = line.long - .05
    with line.frame(m, line.long / 2, .04 + NEAR + .006, .03):
        x0 = -long / 2
        bm, rows, sides = bmesh.new(), [], 16
        for k in range(9):                                                # the rolled cloth: fat by the handle, pleated all the way
            f = k / 8
            r = .03 - .017 * f
            rows.append([bm.verts.new((x0 + .14 + (long - .2) * f, r * (1 + .16 * (i % 2)) * math.cos(i * 2 * PI / sides + f), .034 + r * (1 + .16 * (i % 2)) * math.sin(i * 2 * PI / sides + f))) for i in range(sides)])
        for a, b in zip(rows, rows[1:]):
            for i in range(sides):
                bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
        m.add(bm, "cloth", "#26406b")
        m.turned("cloth", "#1c3154", [(.034, 0), (.034, .016)], (x0 + .14 + (long - .2) * .34, 0, .034), (0, PI / 2, 0), 16)
        m.rod("steel", "#b9bdc4", (x0 + long - .07, 0, .03), (x0 + long, 0, .026), .0045, 8)
        m.rod("timber", "#8a5a3a", (x0 + .05, 0, .034), (x0 + .15, 0, .034), .011, 10)
        m.hose("timber", "#8a5a3a", [(x0 + .05, 0, .034), (x0 + .02, .004, .034), (x0 + .004, .03, .03), (x0 + .02, .058, .024), (x0 + .05, .06, .02)], .011, 10)
        m.turned("brass", "#c9a24a", [(.0125, 0), (.0125, .012)], (x0 + .14, 0, .034), (0, PI / 2, 0), 12)


@kind("woollens")
def woollens(m, line, high):
    """Hat, scarf and mittens, shed on the way in from the snow: the scarf lies round the bend in its stripes."""
    stripes = ("#b5533c", "#e9e2d0", "#2f4a5e", "#e9e2d0", "#d9a53a", "#e9e2d0")
    n = max(6, round((line.long - .06) / .075))
    wave = lambda t: .085 + NEAR + .012 * math.sin(t * 11)
    for k in range(n):
        t0, t1 = .03 + (line.long - .06) * k / n, .03 + (line.long - .06) * (k + 1) / n
        bm, rows = bmesh.new(), []
        for i in range(5):
            t = t0 + (t1 - t0) * i / 4
            rise = .02 + .012 * math.sin(t * 17) ** 2                     # it lies in soft folds
            rows.append([bm.verts.new(line.spot(t, wave(t) + q * .075, z * rise)) for q, z in ((-1, 0), (-.92, .7), (-.5, 1), (0, .92), (.5, 1), (.92, .7), (1, 0))])
        for a, b in zip(rows, rows[1:]):
            for i in range(6):
                bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            if f.normal.z < 0:
                f.normal_flip()
        m.add(bm, "knit", stripes[k % len(stripes)], as_drawn=True)
    for t in (.03, line.long - .03):                                      # its tassels
        for q in range(9):
            a, b = line.spot(t, wave(t) + (q - 4) * .017, .012), line.spot(t + (.045 if t > .1 else -.045), wave(t) + (q - 4) * .02, .003)
            m.rod("knit", "#e9e2d0", a, b, .004, 5)
    with line.frame(m, line.long * .3, .085 + NEAR, .4):
        m.turned("knit", "#2f4a5e", [(0, 0), (.1, 0), (.105, .02), (.1, .045), (.086, .085), (.05, .12), (0, .13)], (0, 0, .03), sides=28)
        m.turned("knit", "#e9e2d0", [(.101, 0), (.11, .008), (.11, .04), (.101, .048)], (0, 0, .03), sides=28)
        m.pebble("knit", "#b5533c", (.07, .07, .06), (0, 0, .15), square=.0, cuts=4)
    for k, (share, turn) in enumerate(((.62, .5), (.74, -.3))):
        with line.frame(m, line.long * share, .085 + NEAR + .02 * k, turn):
            m.pebble("knit", "#b5533c", (.1, .17, .04), (0, 0, .03), square=.3, cuts=5)
            m.pebble("knit", "#b5533c", (.04, .07, .03), (.058, -.02, .03), square=.3, cuts=4, turn=(0, 0, -.5))
            m.turned("knit", "#e9e2d0", [(.05, 0), (.053, .03)], (0, -.085, .05), (PI / 2, 0, 0), 16)


@kind("tote bag")
def tote_bag(m, line, high):
    """A canvas shopping bag left where it was put down, slumped, with the weekend's magazines sticking out of it."""
    w = min(.36, line.long - .04)
    with line.frame(m, line.long / 2, .075 + NEAR + .006, .06):
        m.pebble("cloth", "#d9cdb0", (w, .15, .3), (0, 0, 0), square=.75, cuts=6)
        m.box("card", "#c8483c", (w * .6, .012, .1), (-.02, .01, .24), .002, turn=(0, .08, 0))
        m.box("card", "#2f5f9e", (w * .55, .01, .09), (.03, -.012, .25), .002, turn=(0, -.1, 0))
        for y in (-.07, .07):
            m.hose("cloth", "#b9ac8c", [(-w * .22, y, .27), (-w * .2, y * 1.1, .36), (0, y * 1.3, .39), (w * .2, y * 1.1, .36), (w * .22, y, .27)], .008, 6, flat=.35)
        m.text("matte", "#2f4a5e", "BOOKS", .05, (0, -.0765, .13), FRONT, wide=w * .6)
        m.box("matte", "#2f4a5e", (w * .6, .001, .006), (0, -.0762, .085), 0)


@kind("radio")
def radio(m, line, high):
    """A portable wireless on its back, as big as they used to be."""
    with line.frame(m, line.long / 2, -things.NEAR + NEAR):
        with scaled(m, 1.5):
            things.radio(m, min(.225, (line.long - .03) / 1.5), .13, .058, .13)


# ------------------------------------------------------------------ by the armchair
@kind("hamper")
def hamper(m, line, high):
    """A wicker hamper beside the armchair, where the blankets are kept: a lid on leather hinges, two straps with brass buckles,
    and a rope handle at each end."""
    w, d, tall = min(.62, line.long - .06), .38, .27
    with line.frame(m, line.long / 2, d / 2 + NEAR + .006, .05):
        body = m.box("wicker", "#b48a56", (w, d, tall), (0, 0, 0), .012, steps=2, corner=.03)
        m.box("wicker", "#a57c4a", (w + .016, d + .016, .05), (0, 0, tall - .012), .014, steps=3, corner=.034)
        for z in (.012, tall * .5):                                       # the bands the weaving is worked round
            m.box("wicker", "#8f6a3c", (w + .006, d + .006, .016), (0, 0, z), .005, corner=.031)
        for x in (-w * .26, w * .26):
            m.box("leather", "#5a3423", (.034, d + .022, .004), (x, 0, tall + .038), .001)
            m.box("leather", "#5a3423", (.034, .004, tall * .62), (x, -d / 2 - .009, tall * .42), .001)
            m.box("brass", "#c9a24a", (.044, .006, .034), (x, -d / 2 - .012, tall * .66), .002)
            m.box("leather", "#3f2418", (.022, .007, .016), (x, -d / 2 - .013, tall * .675), .001)
        for s in (-1, 1):
            m.hose("cloth", "#d9c9a2", [(s * (w / 2 + .004), -.07, tall * .7), (s * (w / 2 + .04), -.05, tall * .56), (s * (w / 2 + .046), 0, tall * .5), (s * (w / 2 + .04), .05, tall * .56),
                                        (s * (w / 2 + .004), .07, tall * .7)], .008, 7)
        # A corner of a tartan blanket that would not go in.
        for k, c in enumerate(("#7a2f2a", "#26402f", "#7a2f2a", "#d9b23a", "#7a2f2a")):
            m.box("cloth", c, (.028, .012, .1 - .008 * k), (w * .05 + k * .028, -d / 2 - .012, tall - .09 + .004 * k), .003)


@kind("tea tray")
def tea_tray(m, line, high):
    """Tea for two on a tray on the rug: the pot, a jug, a cup and a plate of biscuits."""
    w, d = min(.5, line.long - .04), .3
    with line.frame(m, line.long / 2, d / 2 + NEAR + .004):
        m.box("walnut", "#8a5a3a", (w, d, .012), (0, 0, 0), .003, corner=.03)
        for size, at in (((w - .04, .012, .03), (0, d / 2 - .006, .01)), ((w - .04, .012, .03), (0, -d / 2 + .006, .01)), ((.012, d - .04, .03), (w / 2 - .006, 0, .01)), ((.012, d - .04, .03), (-w / 2 + .006, 0, .01))):
            m.box("walnut", "#7a4d30", size, at, .004)
        china, blue = "#f4efe4", "#2f5f9e"
        # The teapot.
        with m.moved((-w * .24, .02, .012), .5):
            r = .062
            m.turned("gloss", china, [(0, 0), (r * .6, 0), (r * .66, .004), (r * .96, .03), (r, .055), (r * .9, .083), (r * .56, .1), (r * .5, .102), (0, .102)], sides=32)
            m.turned("gloss", blue, [(r * .985, .04), (r * 1.004, .055), (r * .96, .07)], sides=32)
            m.turned("gloss", china, [(r * .52, .101), (r * .5, .106), (r * .2, .114), (0, .115)], sides=28)
            m.turned("gloss", blue, [(0, .114), (.009, .116), (.012, .124), (.007, .131), (0, .132)], sides=14)
            m.hose("gloss", china, [(r * .82, 0, .03), (r * 1.25, 0, .045), (r * 1.5, 0, .078), (r * 1.72, 0, .1)], [.015, .012, .009, .007], 10)
            m.hose("gloss", china, [(-r * .86, 0, .083), (-r * 1.42, 0, .09), (-r * 1.62, 0, .058), (-r * 1.38, 0, .026), (-r * .9, 0, .028)], .0062, 8)
        # The milk jug.
        with m.moved((w * .0, -.07, .012), -.4):
            r = .03
            m.turned("gloss", china, [(0, 0), (r * .7, 0), (r, .02), (r * .96, .05), (r * .74, .064), (r * .86, .08), (r * .8, .08), (r * .7, .066), (r * .9, .05), (r * .9, .022), (0, .006)], sides=24)
            m.turned("liquid", "#f6f1e2", [(0, .058), (r * .76, .058)], sides=18)
            m.hose("gloss", china, [(-r * .92, 0, .066), (-r * 1.5, 0, .062), (-r * 1.5, 0, .03), (-r * .96, 0, .024)], .0042, 7)
            m.turned("gloss", blue, [(r * 1.004, .02), (r * 1.004, .028)], sides=24)
        # A cup of tea on its saucer.
        with m.moved((w * .08, .075, .012), 1.1):
            r = .041
            m.turned("gloss", china, [(0, .002), (r * .8, .002), (r * 1.75, .01), (r * 1.8, .013), (r * .8, .006), (0, .006)], sides=32)
            m.turned("gloss", china, [(0, .007), (r * .52, .007), (r * .58, .012), (r, .062), (r * .95, .062), (r * .52, .016), (0, .016)], sides=32)
            m.turned("liquid", "#8a4f22", [(0, .052), (r * .9, .052)], sides=24)
            m.turned("gloss", blue, [(r * 1.004, .05), (r * 1.006, .058)], sides=32)
            m.hose("gloss", china, [(r * .9, 0, .052), (r * 1.42, 0, .05), (r * 1.42, 0, .028), (r * .76, 0, .024)], .0042, 7)
            m.hose("alloy", "#c9ccd2", [(-r * 1.5, -.03, .014), (-r * 1.3, .0, .014), (-r * 1.1, .03, .015)], .0028, 6, flat=.4)
        # A plate of biscuits.
        with m.moved((w * .31, -.01, .012)):
            r = .078
            m.turned("gloss", china, [(0, .002), (r * .6, .002), (r, .013), (r * 1.02, .016), (r * .6, .006), (0, .006)], sides=36)
            m.turned("gloss", blue, [(r * .86, .0125), (r * .98, .0158)], sides=36)
            for i, (x, y, z, c) in enumerate(((-.022, .012, .007, "#d9a55a"), (.026, .02, .007, "#5a3423"), (0, -.028, .007, "#d9a55a"), (.006, .004, .016, "#e3b76c"))):
                m.turned("matte", c, [(0, 0), (.026, 0), (.027, .004), (.024, .008), (0, .009)], (x, y, z), (0, .12 * (i == 3), i), 16)
                if c != "#5a3423":
                    dots(m, "matte", "#5a3423", [((x + .012 * math.cos(a + i), y + .012 * math.sin(a + i), z + .009), (0, 0, 1), .0032) for a in (0, 2.1, 4.2)])
        for s in (-1, 1):
            m.hose("alloy", "#b9a26a", [(s * (w / 2 - .006), -.05, .04), (s * (w / 2 + .012), -.04, .05), (s * (w / 2 + .012), .04, .05), (s * (w / 2 - .006), .05, .04)], .005, 8)


@kind("boots")
def boots(m, line, high):
    """A pair of wellingtons by the armchair: one standing, the other fallen across it."""
    green, sole = "#3d5a3a", "#22261f"

    def boot():
        m.pebble("matte", sole, (.105, .29, .022), (0, .045, 0), square=.4, cuts=5)
        m.pebble("gloss", green, (.1, .28, .1), (0, .045, .012), square=.3, cuts=7)
        m.turned("gloss", green, [(.05, .07), (.047, .16), (.052, .3), (.058, .36), (.06, .365), (.055, .365), (.048, .3)], (0, -.035, 0), sides=24)
        m.turned("matte", "#1c1f1a", [(0, .1), (.047, .1)], (0, -.035, 0), sides=18)
        m.turned("gloss", toned(green, .8), [(.0585, .335), (.0605, .345), (.0585, .355)], (0, -.035, 0), sides=24)
        m.box("matte", "#e9e2d0", (.03, .001, .02), (0, -.094, .31), 0)

    with line.frame(m, line.long * .32, .09 + NEAR + .01, .25):
        boot()
    with line.frame(m, line.long * .7, .2 + NEAR, -1.2, z=.058, roll=0):
        with m.moved((0, 0, 0), 0, 0, PI / 2 - .04):
            boot()


@kind("lanterns")
def lanterns(m, line, high):
    """Three lanterns on the rug by the armchair, each its own: a black one with glass sides, a jar, and a tall glass with a pillar candle."""
    flame = lambda at, big=1.0: (m.turned("glow", "#ffd27a", [(0, 0), (.0045 * big, .006 * big), (.0035 * big, .014 * big), (0, .026 * big)], at, sides=10),
                                 m.turned("matte", "#2a2420", [(0, -.006), (.0008, -.006), (.0008, .002), (0, .002)], at, sides=5))
    spots = [line.long * f for f in (.2, .52, .82)]
    with line.frame(m, spots[0], .075 + NEAR + .006, .3):
        w, tall = .13, .2
        m.box("iron", "#1c1d20", (w + .016, w + .016, .012), (0, 0, 0), .002)
        m.box("iron", "#1c1d20", (w + .016, w + .016, .01), (0, 0, tall), .002)
        for x in (-1, 1):
            for y in (-1, 1):
                m.box("iron", "#1c1d20", (.01, .01, tall), (x * w / 2, y * w / 2, .01), .001)
        for a in range(4):
            with m.moved((0, 0, 0), a * PI / 2):
                m.box("pane", "#dfeaf0", (w - .01, .002, tall - .012), (0, w / 2, .012), 0)
        m.turned("iron", "#1c1d20", [(w * .62, tall + .01), (w * .3, tall + .05), (w * .12, tall + .058), (0, tall + .058)], sides=4, turn=(0, 0, PI / 4))
        m.hose("iron", "#1c1d20", [(-.03, 0, tall + .056), (-.03, 0, tall + .09), (0, 0, tall + .105), (.03, 0, tall + .09), (.03, 0, tall + .056)], .003, 6)
        m.turned("satin", "#f3ecd8", [(0, .012), (.032, .012), (.032, .09), (.026, .096), (0, .09)], sides=20)
        flame((0, 0, .096), 1.3)
    with line.frame(m, spots[1], .05 + NEAR + .006):
        r = .046
        m.turned("pane", "#e6f0ee", [(r * .9, 0), (r, .01), (r, .1), (r * .8, .116), (r * .8, .13), (r * .86, .13)], sides=28)
        m.turned("glint", "#e6f0ee", [(0, .001), (r * .9, .001)], sides=20)
        m.turned("alloy", "#c9ccd2", [(.02, .004), (.02, .017), (0, .017)], sides=16)
        m.turned("satin", "#f6f1e2", [(0, .0175), (.018, .0175)], sides=14)
        m.hose("matte", "#c2a06a", [(r * .83 * math.cos(a), r * .83 * math.sin(a), .122) for a in (i * PI / 8 for i in range(16))], .0022, 5, closed=True)
        flame((0, 0, .02))
    with line.frame(m, spots[2], .07 + NEAR + .006):
        r = .058
        m.turned("timber", "#6a4630", [(0, 0), (r * 1.25, 0), (r * 1.25, .012), (r * 1.1, .018), (0, .018)], sides=32)
        m.turned("pane", "#e9f1f2", [(r * .82, .018), (r, .08), (r * .92, .2), (r * .7, .3), (r * .74, .3)], sides=32)
        m.turned("satin", "#b23a2e", [(0, .018), (.036, .018), (.036, .15), (.03, .156), (0, .15)], sides=24)
        flame((0, 0, .156), 1.5)


# ------------------------------------------------------------------ growing things
@kind("plants")
def plants(m, line, high):
    """Three house plants in their pots beside the big one: a snake plant, a cactus in flower and a trailing ivy."""
    import making

    def pot(r, tall, colour, material="matte"):
        m.turned(material, colour, [(0, 0), (r * .68, 0), (r * .72, .004), (r * .93, tall * .8), (r, tall * .82), (r, tall), (r * .9, tall), (r * .86, tall * .84)], sides=32)
        m.turned("matte", "#3d3026", [(0, tall * .9), (r * .88, tall * .9)], sides=20)

    spots = [line.long * f for f in (.17, .52, .84)]
    with line.frame(m, spots[0], .1 + NEAR + .006):
        pot(.095, .17, "#b5653c")
        for i in range(11):
            a, lean = i * 2.4, .08 + .035 * (i % 4)
            long = .34 + .05 * math.sin(i * 1.9)
            making.blade(m, ("#3f6b4a", "#4d7a55", "#375f44")[i % 3], (.03 * math.cos(a), .03 * math.sin(a), .15), a, lean, long, .042, droop=.12)
            making.blade(m, "#c9c27a", (.03 * math.cos(a), .03 * math.sin(a), .1502), a, lean, long * .995, .008, droop=.12)
    with line.frame(m, spots[1], .075 + NEAR + .006):
        with scaled(m, 2.3):
            things.cactus(m, .06, .06, .06, .07, look=2)
    with line.frame(m, spots[2], .08 + NEAR + .006):
        pot(.075, .12, "#e2ddd0", "gloss")
        m.turned("gloss", "#54707a", [(.0705, .03), (.074, .06), (.0755, .09)], sides=32)
        for i in range(13):
            a = i * 2.4 + .3
            reach = .06 + .05 * ((i * 5) % 4) / 3
            stem = [(.03 * math.cos(a), .03 * math.sin(a), .11), (reach * .7 * math.cos(a), reach * .7 * math.sin(a), .15), (reach * 1.25 * math.cos(a), reach * 1.25 * math.sin(a), .11),
                    (reach * 1.5 * math.cos(a + .2), reach * 1.5 * math.sin(a + .2), .04 + .03 * (i % 3))]
            m.hose("matte", "#4f6b3a", stem, .0022, 5)
            for k, p in enumerate(stem[1:]):
                for s in (-1, 1):
                    making.leaf(m, ("#4f8a4d", "#5c9a58", "#437a45")[(i + k) % 3], p, a + s * 1.2, .5, .045, .036)


# ------------------------------------------------------------------ small things on the furniture: the home office's own, one of each
SMALL = {
    "glasses case": (things.glasses_case, {}), "harmonica": (things.harmonica, {}), "cassettes": (things.cassettes, {}), "camera": (things.old_camera, {}),
    "candle": (things.candle_jar, {}), "coin plant": (things.coin_plant, {}), "succulent": (things.succulent, {}), "dice cup": (things.dice_cup, {}),
    "marbles": (things.marbles, {}), "boat": (things.toy_boat, {}), "mug": (things.mug, dict(look="mustard", drink="tea")), "rings": (things.stacking_rings, {}),
    "robot": (things.robot, {}), "clock": (things.alarm_clock, {}), "reels": (things.cotton_reels, {}), "bricks": (things.play_bricks, {}), "letters": (things.letter_bricks, {}),
    "popcorn": (things.popcorn, {}), "chess set": (things.chess, {}), "polydice": (things.polydice, {}), "tea mug": (things.mug, {}), "toppled": (things.toppled, {}),
    "pile": (things.pile, dict(covers=(3, 14, 22))), "camera 2": (things.camera_lens, {}), "binoculars": (things.binoculars, {}), "jar": (things.jar, {}),
    "wallet": (things.wallet, {}), "torch": (things.torch, {}), "string": (things.string, {}), "tape measure": (things.tape_measure, {}),
}
