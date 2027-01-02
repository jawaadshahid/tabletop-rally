"""The Nursery's big things: bricks, foam, the toy chest and its climb, the doll's house, the railway and what stands about the room."""
import math

import bmesh
from mathutils import Matrix, Vector

import making
from making import FRONT, U, Maker, ring, toned
from moving import beam
from pieces import BEECH, MODELS, OAK, WHITE, data, grid, mixed, model, on, plan, print_disc, printed, sculpt, wrapped

CORAL, BUTTER, SKY, SAGE, CREAM, LILAC, PINK = "#d9745f", "#e6b655", "#6f9fc2", "#86ab86", "#efe5cf", "#9d8cc0", "#dd9aa0"
skip = lambda *_: None
MODELS.update({"Brick ramp": skip, "Climb": skip, "Hump": skip, "Brick corner": skip, "Bouncer": skip, "Railway": skip, "bench": skip})   # what cars hit under a top that has a model


# ------------------------------------------------------------------ bricks of our own: round-shouldered, with wide flat studs
RAILS = [(s["x"] * U + 4.1, s["y"] * U + 3.15, s["heading"], s["halfX"] * U) for s in data["shapes"] if s["n"] == "Low wall"]


def by_a_rail(p, room):
    """Whether something this big round, here in the room, would stick out from under one of the rails along the road."""
    for x, y, turn, half in RAILS:
        dx, dy = p.x + 4.1 - x, 3.15 - p.y - y
        if abs(dx * math.cos(turn) + dy * math.sin(turn)) < half + room and abs(dy * math.cos(turn) - dx * math.sin(turn)) < .0101 + room:
            return True
    return False


def studs(m, colour, corner, along, across, pitch=.0667, r=.0205, high=.0046, sides=18):
    """Studs all over a flat piece, from one corner along its two edges, but for where a rail stands."""
    along, across, corner = Vector(along), Vector(across), Vector(corner)
    a, b, up = along.length, across.length, along.cross(across).normalized()
    if up.z < 0:
        up = -up
    na, nb = round(a / pitch), round(b / pitch)
    u, v = along / a, across / b
    bm = bmesh.new()
    for i in range(na):
        for k in range(nb):
            c = corner + u * (i + .5) * a / na + v * (k + .5) * b / nb
            if by_a_rail(m.at @ c, r * 1.05):
                continue
            rims = [[bm.verts.new(c + (u * math.cos(t) + v * math.sin(t)) * r * f + up * h) for t in (j * 2 * math.pi / sides for j in range(sides))] for f, h in ((1.02, 0), (.90, high))]
            for p, q in zip(rims, rims[1:]):
                for j in range(sides):
                    bm.faces.new((p[j], p[(j + 1) % sides], q[(j + 1) % sides], q[j]))
            bm.faces.new(rims[-1])
    return m.add(bm, "gloss", colour) if bm.verts else bm.free()


def brickwork(m, w, d, h, paints, courses):
    """The two sides that are ever seen, laid brick by brick, the joints of each course over the middles of the last."""
    high = h / courses
    m.box("gloss", toned(paints[0], .8), (w - .012, d - .012, h - .004), soft=0)
    for c in range(courses):
        for long, put in ((w, lambda t, l: ((t, -d / 2 + .012, c * high), (l, .024))), (d, lambda t, l: ((w / 2 - .012, t, c * high), (.024, l)))):
            n = max(1, round(long / .15))
            cuts = [-long / 2] + [(-long / 2 + (i + (.5 if c % 2 else 1)) * long / n) for i in range(n if c % 2 else n - 1)] + [long / 2]
            for a, b in zip(cuts, cuts[1:]):
                at, (sw, sd) = put((a + b) / 2, b - a - .0016)
                m.box("gloss", toned(m.random.choice(paints), m.random.uniform(.95, 1.04)), (sw, sd, high - .0012), at, .0028, steps=2)


def bend():
    """The deck where the road turns in along the front of the crib: a plate cut to the bend, on bricks."""
    s = next(s for s in data["shapes"] if s["n"] == "bench" and len(s["p"]) == 6)
    top = [Vector(on(x * U + 4.1, y * U + 3.15, z * U)) for x, y, z in s["p"]]
    for v in top[2:4]:                                                  # what cars drive on laps 7 mm over the ramp: drawn so, the lip is a dark line
        v += Vector((-.005, .005, 0))
    m = plan("Brick bend")
    for c, paint in enumerate((CORAL, CREAM, BUTTER)):                  # three courses, each its own colour
        solid(m, "gloss", paint, [Vector((v.x, v.y, .046 * (c + 1) - .001)) for v in top], .046 * c)
    solid(m, "gloss", "#86ab86", top, .138)
    plate, inside = [(v.x, v.y) for v in top], []
    for i in range(12):
        for k in range(11):
            x, y = 4.754 + i * .0667, -2.025 - k * .0667
            within, far = False, 1
            for (ax, ay), (bx, by) in zip(plate, plate[1:] + plate[:1]):
                if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                    within = not within
                t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / math.dist((ax, ay), (bx, by)) ** 2))
                far = min(far, math.dist((x, y), (ax + (bx - ax) * t, ay + (by - ay) * t)))
            if within and far > .022:
                inside.append((x, y))
    for x, y in inside:
        studs(m, toned("#86ab86", 1.05), (x - .033, y - .033, top[0].z), (.0667, 0, 0), (0, .0667, 0))


def joints(s):
    """Which edges of a deck the road goes on over, to a ramp or to another deck as high: (axis, side) in the deck's own space."""
    found = []
    for r in (r for r in data["shapes"] if r["n"] == "ramp"):
        head = [p for p in r["p"] if 0 < p[2] - s["z1"] < 5]
        for side in (-1, 1):
            if len(head) == 2 and all(abs(x - s["x"] - side * s["halfX"]) < 1 and abs(y - s["y"]) < s["halfY"] + 1 for x, y, _ in head):
                found.append((0, side))
    for t in (t for t in data["shapes"] if t["n"] == s["n"] and t is not s and abs(t["z1"] - s["z1"]) < 1):
        x, y, wide, deep = t["x"] - s["x"], t["y"] - s["y"], t["halfX"] + s["halfX"], t["halfY"] + s["halfY"]
        if abs(abs(x) - wide) < 1 and abs(y) < deep - 1:
            found.append((0, 1 if x > 0 else -1))
        if abs(abs(y) - deep) < 1 and abs(x) < wide - 1:
            found.append((1, -1 if y > 0 else 1))
    return found


def top_plate(m, colour, w, d, z, square):
    """What lies on the bricks, its edges rounded but for the top ones in `square`, which the road goes on over. Rounded there too,
    they would leave a groove along the joint, which the baked light turns into a dark line across the road."""
    bm, half = bmesh.new(), (w / 2, d / 2)
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, .016), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, .008), verts=bm.verts)
    joint = lambda e: any(all(v.co[axis] * side > half[axis] - 1e-5 and v.co.z > .0159 for v in e.verts) for axis, side in square)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if not joint(e)], offset=.003, segments=2, profile=.5, affect="EDGES")
    for e in bm.edges:
        e.smooth = not joint(e)                                         # so that the top is lit as flat right up to it
    return m.add(bm, "gloss", colour, (0, 0, z))


@model("Brick deck", "Brick bridge")
def brick_deck(m, s, w, d, h):
    if s["n"] == "Brick deck" and s["y"] * U + 3.15 > 1.9 and 4.6 < s["x"] * U + 4.1 < 5.3:
        return bend()
    bridge = s["n"] == "Brick bridge"
    paints, plate = ([CREAM, SKY, "#5b87ab", "#7fb0d0"], "#dd806a") if bridge else ([BUTTER, "#efc877", CORAL, CREAM], "#86ab86")
    brickwork(m, w, d, h - .012, paints, 2 if bridge else 3)
    top_plate(m, plate, w, d, h - .012, joints(s))
    studs(m, toned(plate, 1.05), (-w / 2, -d / 2, h + .004), (w, 0, 0), (0, d, 0))


def solid(m, material, colour, corners, base=0.0, lift=0.0):
    """What stands under a sloping top: straight down from its edges."""
    bm = bmesh.new()
    top = [bm.verts.new((x, y, max(base, z - lift))) for x, y, z in corners]
    low = [bm.verts.new((x, y, base)) for x, y, _ in corners]
    for i in range(len(top)):
        k = (i + 1) % len(top)
        if top[i].co.z - base > 1e-4 or top[k].co.z - base > 1e-4:
            bm.faces.new((low[i], low[k], top[k], top[i]))
    bm.faces.new(top)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return m.add(bm, material, colour, smooth=False)


def ramp(s):
    """Each sloping road, by where it is."""
    p = [(x * U + 4.1, y * U + 3.15, z * U) for x, y, z in s["p"]]
    x, y, top = min(q[0] for q in p), min(q[1] for q in p), [Vector(on(*q)) for q in p]
    if x > 1 and not (x > 4.2 and y > 3.6):                                         # bricks: a sloping plate with studs
        m, bridge = plan("Brick slope"), x < 3
        colour = BUTTER
        solid(m, "gloss", "#7fb0d0" if bridge else CORAL, top, lift=.012)
        up = max(range(4), key=lambda i: (top[i].z + top[(i + 1) % 4].z, -i))
        low = [top[(up + 2) % 4], top[(up + 3) % 4]]                    # its foot, then away up the slope from there
        a, b, c = low[0], low[1], top[(up + 1) % 4]
        m.sheet("gloss", colour, top)
        studs(m, toned(colour, 1.05), a, b - a, c - a)
        bm = bmesh.new()
        for i in range(4):                                              # its rim
            q, r = top[i], top[(i + 1) % 4]
            bm.faces.new([bm.verts.new(v) for v in (q - Vector((0, 0, min(.012, q.z))), r - Vector((0, 0, min(.012, r.z))) + Vector((1e-5, 0, 0)), r, q)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m.add(bm, "gloss", toned(colour, .92), smooth=False)
        return
    if x < 1:                                                           # the climb: planks, with a rubber grip every so often
        m = plan("Climb")
        base = 0
        solid(m, "painted", "#8fae9c", top, base, .014)
        m.sheet("satin", "#a98f63", [v - Vector((0, 0, .005)) for v in top])    # what shows between the planks
        (x0, x1), foot, head = (.30, .70), max(p, key=lambda q: q[1]), min(p, key=lambda q: q[1])
        n = 4
        for i in range(n):
            u = x0 + (i + .5) * (x1 - x0) / n
            beam(m, "painted", ("#f0e6cf", "#e8c98b")[i % 2], [on(u, foot[1] - t * (foot[1] - head[1]), foot[2] + t * (head[2] - foot[2]) - .007) for t in (0, 1)], (x1 - x0) / n - .0025, .014, soft=.16)
        long = foot[1] - head[1]
        for i in range(1, int(long / .16)):
            t = i * .16 / long
            spot = lambda dy, u: on(u, foot[1] - t * long + dy, foot[2] + (t - dy / long) * (head[2] - foot[2]) + .0011)
            m.sheet("satin", "#6c7f78", [spot(-.007, x0 + .03), spot(.007, x0 + .03), spot(.007, x1 - .03), spot(-.007, x1 - .03)])
        for i in range(5):                                              # portholes along the side that is seen
            t = .30 + i * .16
            high = (foot[2] + t * (head[2] - foot[2])) * .52
            r = min(.045, high * .55)
            m.turned("painted", "#5e7a6a", [(0, .0008), (r, .0008)], on(x1, foot[1] - t * long, high), (0, math.pi / 2, 0), sides=28)
            m.hose("painted", CREAM, [Vector(on(x1, foot[1] - t * long, high)) + Vector((.001, r * math.cos(a), r * math.sin(a))) for a in (k * math.pi / 12 for k in range(24))], .0042, sides=6, closed=True)
        return
    # The hump: a big board book, laid face down. Its far half, and the half towards the player that carries its picture.
    m, near, blue = plan("Board book"), y > 3.99, "#4f7f92"
    solid(m, "pages", "#f3ead6", [v + Vector((.012 if v.x < .4 + 4.1 else -.012, 0, 0)) for v in top], lift=.010)
    m.sheet("card", blue, top)
    (xa, xb) = 4.30, 4.70
    foot, head = (4.35, 4.07) if near else (3.70, 3.98)
    rim = [on(xa, foot, .003), on(xa, head, .1165)], [on(xb, foot, .003), on(xb, head, .1165)]
    for line in rim:
        beam(m, "card", toned(blue, .8), line, .008, .010)
    if near:
        m.sheet("card", toned(blue, .8), [on(xa, 3.98, .1206), on(xb, 3.98, .1206), on(xb, 4.07, .1206), on(xa, 4.07, .1206)])
        for u in (4.34, 4.66):
            m.sheet("satin", BUTTER, [on(u - .006, 3.985, .1212), on(u + .006, 3.985, .1212), on(u + .006, 4.065, .1212), on(u - .006, 4.065, .1212)])
        with m.moved(on(4.5, 4.21, .0610), 0, 0, math.atan2(.12, .28)):
            print_disc(m, "snail", .088, (0, -.012, .0006))
            m.hose("card", "#f2d9a0", [(.0895 * math.cos(t), -.012 + .0895 * math.sin(t), .0002) for t in (k * math.pi / 20 for k in range(40))], .0022, sides=6, closed=True, flat=.4)
            m.text("matte", "#fff6e2", "THE SLEEPY SNAIL", .024, (0, .100, .0008), wide=.34)
            m.text("matte", "#f2d9a0", "a bedtime book", .013, (0, -.112, .0008), wide=.2)
    else:
        with m.moved(on(4.5, 3.84, .0610), math.pi, 0, math.atan2(.12, .28)):
            for r, c in ((.070, "#6b9aab"), (.030, "#f2d9a0")):              # rings, as on the back of a bedtime book
                m.hose("card", c, [(r * math.cos(t), r * math.sin(t), .0002) for t in (k * math.pi / 20 for k in range(40))], .0040, sides=6, closed=True, flat=.2)
            for k in range(7):
                a = k * 2 * math.pi / 7
                m.flat("matte", "#f2d9a0", star_shape(.0075), (.050 * math.cos(a), .050 * math.sin(a), .0006))


@model("bouncer")
def bouncer(m, s, *_):
    """A foam wedge from a soft-play set."""
    m = plan("Foam wedge")
    top = [Vector((x * U + 4.1, -(y * U + 3.15), z * U)) for x, y, z in s["p"]]
    solid(m, "plastic", "#7f6fab", top)
    m.sheet("plastic", "#a797cf", top)
    for i in range(4):
        m.rod("plastic", "#6d5e98", top[i], top[(i + 1) % 4], .0036, 8)
    a, b, c, d = top
    for t in (.35, .6, .85):                                            # arrows up it
        mid = lambda u, v: (a.lerp(b, v)).lerp(d.lerp(c, v), u) + Vector((0, 0, .0011))
        m.sheet("satin", "#f1e9da", [mid(.25, t - .10), mid(.5, t), mid(.5, t - .06), mid(.25, t - .16)])
        m.sheet("satin", "#f1e9da", [mid(.75, t - .10), mid(.5, t), mid(.5, t - .06), mid(.75, t - .16)])


@model("plates")
def landing(m, s, *_):
    """A quilted mat to land on."""
    m = plan("Landing mat")
    p = [on(x * U + 4.1, y * U + 3.15, z * U) for x, y, z in s["p"]]
    m.sheet("mat", "#ffe9d0", p, uvs=[(q[0] / .3, q[1] / .3) for q in p])
    m.hose("plastic", "#e2ad6a", [Vector(q) for q in p], .0030, sides=6, closed=True, flat=.6)


@model("Shortcut post")
def skittle(m, s, w, d, h):
    r = w / 2
    m.turned("satin", "#c95f4c", [(0, 0), (r * .72, 0), (r * .80, .003), (r, h * .30), (r * .97, h * .42), (r * .62, h * .66), (r * .44, h * .76), (r * .40, h * .82), (r * .52, h * .90), (r * .56, h * .97), (r * .42, h * 1.05), (0, h * 1.09)], sides=32)
    m.turned("satin", CREAM, [(r * .75, h * .575), (r * .635, h * .655), (r * .555, h * .70)], sides=32)
    for a, b in ((0, 0), (math.pi / 2, .3)):
        m.turned("satin", CREAM, [(0, .003), (.017, .002), (.020, 0)], (r * .985 * math.cos(-.6 + a), r * .985 * math.sin(-.6 + a), h * .34), (0, math.pi / 2, -.6 + a), sides=18)


# ------------------------------------------------------------------ the ball pit
@model("Foam wall")
def foam(m, s, w, d, h):
    paint = ("#7fa9c9", "#efe5cf", "#8fb7a4", "#efe5cf")[round((s["heading"] - math.pi / 2) * 40 / (2 * math.pi) - .5) % 4]
    m.box("plastic", paint, (w + .006, d, h), soft=.020, steps=4)            # pressed against the next


@model("Pit floor")
def pit_floor(m, s, *_):
    m, p = plan("Pit floor"), [on(x * U + 4.1, y * U + 3.15, z * U) for x, y, z in s["p"]]
    cx, cy, n = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p), len(p)
    # A padded mat, quilted, with a piped seam where it meets the wall.
    m.sheet("mat", "#ffe4da", p, uvs=[(q[0] / .26, q[1] / .26) for q in p])
    m.hose("plastic", "#d9cfc2", [Vector((cx + (q[0] - cx) * .985, cy + (q[1] - cy) * .985, q[2] + .0012)) for q in p], .0035, sides=6, closed=True, flat=.6)


# ------------------------------------------------------------------ the toy chest
def star_shape(r, notch=.52, n=5):
    return [((r if k % 2 == 0 else r * notch) * math.sin(k * math.pi / n), (r if k % 2 == 0 else r * notch) * math.cos(k * math.pi / n)) for k in range(2 * n)]


@model("Toy chest")
def toy_chest(m, s, w, d, h):
    top, paint = h + .004, "#cf6f5a"
    m.box("painted", toned(paint, .62), (w - .05, d - .05, .05), soft=.002)
    m.box("painted", paint, (w - .020, d - .020, top - .085), (0, 0, .035), .005, steps=2)
    m.boards("planks", "#fff0dc", (w, d, .040), (0, 0, top - .0405), .010)
    for x in (-1, 1):                                                   # brass corners and a plinth
        for y in (-1, 1):
            m.box("alloy", "#c9a45c", (.040, .040, .040), (x * (w / 2 - .024), y * (d / 2 - .024), .038), .004, steps=2)
            m.box("alloy", "#c9a45c", (.040, .040, .040), (x * (w / 2 - .024), y * (d / 2 - .024), top - .088), .004, steps=2)
    m.box("painted", CREAM, (w - .10, .004, .19), (0, -d / 2 + .009, .095), .0015)
    m.box("painted", CREAM, (.004, d - .10, .19), (w / 2 - .009, 0, .095), .0015)
    for i, x in enumerate((-.235, -.12, .12, .235)):
        m.flat("matte", (BUTTER, SKY, SAGE, BUTTER)[i], star_shape(.034), (x, -d / 2 + .0062, .19), FRONT)
    m.text("matte", "#4f7f92", "TOYS", .062, (0, -d / 2 + .0062, .19), FRONT, wide=.17)
    side = (math.pi / 2, 0, math.pi / 2)
    from edges import crescent
    m.flat("matte", "#e9bd55", crescent(.050), (w / 2 - .0062, .01, .165), side)
    for y, z, r, c in ((-.13, .215, .020, SKY), (.14, .205, .022, SKY), (.075, .150, .012, CORAL), (-.085, .135, .012, SAGE), (.19, .140, .011, BUTTER), (-.19, .150, .011, BUTTER)):
        m.flat("matte", c, star_shape(r), (w / 2 - .0060, y, z), side)
    for z in (.268,):                                                   # a rope to lift it by
        m.hose("cloth", "#d9c39a", making.curved([Vector((w / 2 - .012, -.07, z + .03)), Vector((w / 2 + .010, -.05, z)), Vector((w / 2 + .014, 0, z - .016)), Vector((w / 2 + .010, .05, z)), Vector((w / 2 - .012, .07, z + .03))], 4), .0070, sides=8)


# ------------------------------------------------------------------ the doll's house
def window(m, x, z, wide, high, face, side=False, shutters="#5f8f98", flowers=True):
    """On the front at y = -face, or on the right at x = face."""
    with m.moved((face, x, z) if side else (x, -face, z), math.pi / 2 if side else 0):
        m.box("satin", WHITE, (wide + .022, .008, high + .022), (0, -.002, -.011), .0018)
        m.box("gloss", "#7d9fb0", (wide, .002, high), (0, -.0068, 0), 0)
        m.box("satin", WHITE, (.006, .004, high), (0, -.008, 0), .0008)
        m.box("satin", WHITE, (wide, .004, .006), (0, -.008, high * .55), .0008)
        for k in (-1, 1):
            if shutters:
                m.box("satin", shutters, (wide * .40, .007, high + .014), (k * (wide / 2 + .011 + wide * .20), -.001, -.007), .0015)
                for j in range(5):
                    m.box("satin", toned(shutters, .84), (wide * .28, .002, .0035), (k * (wide / 2 + .011 + wide * .20), -.0050, high * (.10 + .19 * j)), 0)
        if flowers:
            m.box("satin", "#a9684a", (wide + .010, .026, .020), (0, -.017, -.034), .003)
            for j in range(9):
                u = (j / 8 - .5) * wide
                m.pebble("matte", ("#7ba36a", "#6b9360")[j % 2], (.017, .016, .014), (u, -.018 + .004 * math.sin(j * 2), -.018), square=0, cuts=1)
                if j % 2 == 0:
                    m.pebble("matte", ("#e8a0a4", "#f0c95e", "#e9785f")[j // 2 % 3], (.011, .011, .009), (u + .004, -.022, -.008), square=0, cuts=1)


BLUSH, IVORY = "#e2a6a4", "#f5efe3"


def sidings(m, w, d, h, paint, rows):
    """Boards along the two sides that are seen, each a little over the one below."""
    m.box("painted", paint, (w - .004, d - .004, h), soft=0)
    for i in range(rows):
        z, high = i * h / rows, h / rows - .0012
        for size, at in (((w, .008, high), (0, -d / 2 + .003, z)), ((.008, d, high), (w / 2 - .003, 0, z))):
            m.box("painted", toned(paint, 1 + .02 * (i % 2)), size, at, .0022)


@model("House floor")
def play_table(m, s, w, d, h):
    """The low table it stands on, and its rooms' floors."""
    top = h + .004
    m.box("painted", IVORY, (w - .03, d - .03, h - .03), soft=.004)
    m.box("timber", BEECH, (w, d, .034), (0, 0, top - .0345), .006, steps=2)
    for i in range(3):
        x = -.36 * w + i * .27 * w
        if x < .09:
            m.box("painted", "#dce6df", (.24 * w, .010, h - .085), (x + .02, -d / 2 + .012, .028), .003)
            m.turned("timber", OAK, [(.007, 0), (.007, .010), (.015, .016), (.013, .024), (0, .026)], (x + .02, -d / 2 + .007, .095), FRONT, sides=18)
    for i in range(2):
        y = (-.25 + .5 * i) * d
        m.box("painted", "#dce6df", (.010, .42 * d, h - .085), (w / 2 - .012, y, .028), .003)
        m.turned("timber", OAK, [(.007, 0), (.007, .010), (.015, .016), (.013, .024), (0, .026)], (w / 2 - .007, y, .095), (0, math.pi / 2, 0), sides=18)
    z, split = top + .0006, 6.945 - 7.03
    n, k = 9, 14
    a, b = (split - .015 + w / 2 - .015) / n, (d - .03) / k
    for i in range(n):
        for j in range(k):
            x, y = -w / 2 + .015 + i * a, -d / 2 + .015 + j * b
            m.sheet("satin", "#efe8d8" if (i + j) % 2 else "#9fb9b6", [(x, y, z), (x + a, y, z), (x + a, y + b, z), (x, y + b, z)])
    x0, wide = split + .015, (w / 2 - .015 - split - .015) / 9
    for i in range(9):
        m.sheet("timber", toned("#fbeedb", .93 + .10 * ((i * 5) % 7) / 6), [(x0 + i * wide + .0008, -d / 2 + .015, z), (x0 + (i + 1) * wide - .0008, -d / 2 + .015, z), (x0 + (i + 1) * wide - .0008, d / 2 - .015, z), (x0 + i * wide + .0008, d / 2 - .015, z)])
    cx = (split + w / 2) / 2 - .01
    sizes = (.235, .215, .185, .120, .095)                              # its rug: rings side by side, never one on another, or they would flicker
    for i, c in enumerate(("#c9785f", "#f0e3c8", "#7fa3a6", "#f0e3c8", "#c9785f")):
        outer = [(cx + x, y - .02, z + .0007) for x, y in ring(sizes[i], 1.0, 44)]
        if i == 4:
            m.sheet("felt", c, outer)
            break
        inner = [(cx + x, y - .02, z + .0007) for x, y in ring(sizes[i + 1], 1.0, 44)]
        bm = bmesh.new()
        far, near = [bm.verts.new(p) for p in outer], [bm.verts.new(p) for p in inner]
        for k in range(44):
            bm.faces.new((far[k], far[(k + 1) % 44], near[(k + 1) % 44], near[k]))
        m.faced(m.add(bm, "felt", c, smooth=False))


def lapped(w, d, h):
    """Walls that run across are a hair bigger than those they meet at a corner: faces in one plane would flicker."""
    return (w + .003, d + .003, h + .0012) if w > d else (w, d, h)


@model("House wall")
def house_wall(m, s, w, d, h):
    w, d, h = lapped(w, d, h)
    inner = s["c"] == "#f2efe8"
    if inner:
        m.box("painted", "#e9dfc9", (w, d, h), soft=.001)
    else:
        sidings(m, w, d, h, BLUSH, 3)
    m.box("painted", IVORY, (w + .004, d + .004, .014), soft=.002)
    m.box("satin", IVORY, (w + .001, d + .001, .003), (0, 0, h - .0018), 0)


@model("House wall above")
def house_wall_above(m, s, w, d, h):
    w, d, h = lapped(w, d, h)
    if s["c"] == "#f2efe8":
        return m.box("painted", "#e9dfc9", (w, d, h), soft=.001)
    sidings(m, w, d, h, BLUSH, 5)
    if w > .9 and s["y"] * U + 3.15 > 1:                                # the front
        for x in (-.28, .10):
            window(m, x, .035, .12, .115, d / 2 + .002)
    if d > .9 and s["x"] * U + 4.1 > 7.5:                               # the side
        for y in (-.30, .24):
            window(m, y, .035, .13, .115, w / 2 + .002, True)
    for x in (-1, 1):
        for y in (-1, 1):
            m.box("satin", IVORY, (.018, .018, h), (x * (w / 2 - .007), y * (d / 2 - .007), 0), .002)


@model("House upper floor")
def terrace(m, s, w, d, h):
    m.box("satin", IVORY, (w + .02, d + .02, h - .004), soft=.004)
    front, back = -d / 2 + .012, .09
    n = 11
    for i in range(n):                                                  # decking
        y = front + .012 + (i + .5) * (back - front - .012) / n
        m.box("timber", toned(OAK, .95 + .10 * ((i * 3) % 5) / 4), (w - .02, (back - front) / n - .003, .006), (0, y, h - .005), .001)
    for a, b in (((-w / 2 + .012, front), (w / 2 - .012, front)), ((w / 2 - .012, front), (w / 2 - .012, back))):
        long = math.dist(a, b)
        k = round(long / .048)
        for i in range(k + 1):
            x, y = a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k
            m.rod("satin", WHITE, (x, y, h), (x, y, h + .062), .0034 if i % 6 else .0060, 6)
        beam(m, "satin", WHITE, [(*a, h + .064), (*b, h + .064)], .012, .008)
    # A table laid for two, and pots.
    with m.moved((-.30, -.22, h)):
        m.turned("satin", "#5f8f98", [(0, 0), (.030, 0), (.028, .004), (.006, .008), (.006, .056), (.066, .058), (.068, .064), (0, .064)], sides=30)
        for x in (-.022, .024):
            m.turned("gloss", CREAM, [(0, .065), (.012, .065), (.016, .069)], (x, .008, 0), sides=18)
        for k in (-1, 1):
            m.box("satin", CORAL, (.044, .044, .006), (k * .105, 0, .036), .002, corner=.008)
            m.box("satin", CORAL, (.006, .044, .050), (k * .126, 0, .040), .002)
            for px in (-1, 1):
                for py in (-1, 1):
                    m.rod("satin", CORAL, (k * .105 + px * .017, py * .017, 0), (k * .105 + px * .017, py * .017, .037), .0028, 6)
    for x, y, r in ((.62, -.42, .034), (.34, -.48, .026), (-.72, -.46, .030)):
        m.turned("matte", "#bf7a58", [(0, 0), (r * .7, 0), (r, r * 1.5), (r * 1.1, r * 1.5), (r * 1.1, r * 1.8), (r * .9, r * 1.8), (0, r * 1.6)], (x, y, h), sides=20)
        for i in range(9):
            a, f = i * 2.4, (i / 9) ** .5
            m.pebble("matte", ("#7ba36a", "#648a58", "#8db378")[i % 3], (r * 1.1, r * 1.1, r), (x + r * f * math.cos(a), y + r * f * math.sin(a), h + r * (2.2 + .9 * (1 - f))), square=0, cuts=2)


@model("House upper storey")
def upper_storey(m, s, w, d, h):
    sidings(m, w, d, h, "#ecc9bb", 7)
    for i, x in enumerate((-.62, -.21, .21, .62)):
        if i == 1:                                                      # the door out to the terrace
            m.box("satin", IVORY, (.150, .010, .215), (x, -d / 2 - .001, 0), .002)
            m.box("satin", "#5f8f98", (.124, .010, .200), (x, -d / 2 - .004, 0), .002)
            m.box("gloss", "#7d9fb0", (.080, .002, .090), (x, -d / 2 - .0092, .095), 0)
            m.pebble("alloy", "#d9b25a", (.011, .011, .011), (x + .045, -d / 2 - .012, .082), square=0, cuts=3)
        else:
            window(m, x, .085, .12, .125, d / 2 + .002)
    window(m, 0, .085, .13, .125, w / 2 + .002, True)


@model("House roof")
def roof(m, s, w, d, h):
    rise = .105
    gable = [(-d / 2 + .03, 0), (d / 2 - .03, 0), (0, rise)]
    m.box("satin", IVORY, (w - .02, d - .01, .016), soft=.003)
    m.cut("painted", "#ecc9bb", gable, w - .06, (-w / 2 + .03, 0, .012), (math.pi / 2, 0, math.pi / 2))
    slope = math.hypot(d / 2, rise)
    for k in (-1, 1):
        rows, count = 6, 22
        with m.moved((0, k * d / 2, .014), 0, 0, -k * math.atan2(rise, d / 2)):
            for r in range(rows):
                for i in range(count + (r % 2)):
                    x = -w / 2 + (i + (0 if r % 2 else .5)) * w / count
                    m.box("matte", mixed("#b9604a", "#d58466", m.random.random()), (w / count - .002 if 0 < i < count or not r % 2 else w / count / 2, slope / rows + .010, .007), (max(-w / 2 + .018, min(w / 2 - .018, x)), -k * ((r + .5) * slope / rows), .002 + .0008 * (r % 2)), 0 if k > 0 else .0012, (k * .06, 0, 0))
    beam(m, "matte", "#a5523e", [(-w / 2, 0, rise + .020), (w / 2, 0, rise + .020)], .030, .016)
    m.box("matte", "#c98f74", (.10, .09, .13), (.52, .02, rise - .055), .003)
    m.box("matte", IVORY, (.116, .106, .014), (.52, .02, rise + .070), .003)
    for x in (.50, .545):
        m.turned("matte", "#b9604a", [(.016, 0), (.013, .030), (.010, .030), (.010, .012), (0, .012)], (x, .02, rise + .084), sides=16)


@model("Doll sofa")
def sofa(m, s, w, d, h):
    c = "#8f86b8"
    m.box("felt", c, (w, d, .034), (0, 0, .010), .008, steps=2)
    m.box("felt", c, (w, .045, h), (0, d / 2 - .0225, 0), .014, steps=3)
    for k in (-1, 1):
        m.box("felt", c, (.040, d, .066), (k * (w / 2 - .020), 0, .002), .014, steps=3)
        m.box("felt", toned(c, 1.12), (w / 2 - .044, d - .052, .024), (k * (w / 4 - .020), -.020, .038), .010, steps=3)
        m.box("cloth", (BUTTER, CORAL)[k > 0], (.052, .018, .050), (k * .135, .018, .058), .008, (-.35, 0, k * .2), steps=3)


@model("Doll kitchen")
def kitchen(m, s, w, d, h):
    m.box("satin", "#7fa9b8", (w, d - .006, h - .012), (0, -.003, 0), .003)
    m.box("satin", IVORY, (w, d, .010), (0, 0, h - .012), .002)
    m.box("steel", "#d5d8da", (.110, .080, .002), (-.14, 0, h - .001), 0)
    m.box("satin", "#54666e", (.092, .062, .001), (-.14, 0, h + .0004), 0, corner=.010)
    m.hose("chrome", "#ffffff", [(-.14, .044, h), (-.14, .044, h + .034), (-.14, .030, h + .046), (-.14, .010, h + .040)], .0040, sides=8)
    m.box("gloss", "#2f3338", (.120, .100, .002), (.12, 0, h - .001), 0)
    for x in (.092, .148):
        for y in (-.024, .024):
            m.turned("satin", "#8a4a3a", [(0, .0016), (.017, .0016)], (x, y, h), sides=20)
    m.turned("satin", CORAL, [(.018, .002), (.020, .024), (.017, .024), (.016, .010), (0, .010)], (.148, .024, h), sides=20)
    m.turned("gloss", CREAM, [(0, .001), (.020, .001), (.026, .006)], (.21, .01, h), sides=20)
    for i, c in enumerate((CORAL, "#8db378", BUTTER)):
        m.pebble("satin", c, (.015, .015, .014), (.205 + .010 * i, .008 + .010 * (i % 2), h + .003), square=0, cuts=3)


@model("Doll stairs")
def stairs(m, s, w, d, h):
    n = 6
    for i in range(n):
        m.box("painted", IVORY, (w - .012, d / n, (i + 1) * h / n - .006), (0, -d / 2 + (i + .5) * d / n, 0), 0)
        m.box("timber", OAK, (w - .006, d / n + .006, .007), (0, -d / 2 + (i + .5) * d / n - .003, (i + 1) * h / n - .007), .0015)
        m.box("felt", "#c9785f", (w * .5, d / n + .007, .0012), (0, -d / 2 + (i + .5) * d / n - .003, (i + 1) * h / n - .0002), 0)
    for k in (-1, 1):
        m.box("painted", IVORY, (.008, .010, .045), (k * (w / 2 - .005), -d / 2 + .008, h / n), .0015)


@model("Doll dresser")
def dresser(m, s, w, d, h):
    m.box("timber", BEECH, (w - .006, d - .006, h * .62), (0, 0, 0), .003)
    m.box("timber", OAK, (w, d, .008), (0, 0, h * .62), .002)
    m.box("timber", BEECH, (.020, d - .02, h * .36), (w / 2 - .012, 0, h * .64), .002)
    for i in range(5):
        m.turned("gloss", (CREAM, "#a9c4d4", CREAM, "#e3b0a0", CREAM)[i], [(0, .002), (.015, .002), (.022, .005)], (w / 2 - .028, (i - 2) * .058, h * .81), (0, -math.pi / 2 + .15, 0), sides=20)
    m.turned("gloss", "#6f9fc2", [(0, 0), (.016, 0), (.020, .014), (.012, .028), (.015, .034)], (-.012, .08, h * .62 + .008), sides=20)
    for i in range(5):
        a = i * 1.26
        m.rod("matte", "#6b9360", (-.012, .08, h * .62 + .034), (-.012 + .014 * math.cos(a), .08 + .014 * math.sin(a), h * .62 + .062), .0012, 5)
        m.pebble("matte", (CORAL, BUTTER, PINK)[i % 3], (.014, .014, .011), (-.012 + .014 * math.cos(a), .08 + .014 * math.sin(a), h * .62 + .058), square=0, cuts=2)


# ------------------------------------------------------------------ the railway
def railway():
    """A ring of beech track, pieced from curves, two grooves worn in it. It lies flat: cars cross it."""
    t = data["hazards"]["train"]
    m, cx, cy, r = Maker("Track", ""), t["x"] * U, -t["y"] * U, t["r"] * U
    n, z = 96, .0016
    ring_at = lambda q, a, high: Vector((cx + q * math.cos(a), cy + q * math.sin(a), high))
    rows = [[(ring_at(q, i * 2 * math.pi / n, z), (i * 2 * math.pi / n * r / 1.4, .30 + (q - r) * .9)) for q in (r - .050, r - .047, r + .047, r + .050)] for i in range(n + 1)]
    obj = grid(m, "timber", BEECH, rows, tile=1, flip=True)
    if obj.data.polygons[5].normal.z < 0:
        obj.data.flip_normals()
    for q, wide, c in ((r - .0185 * 2, .009, "#8a6a45"), (r + .0185 * 2, .009, "#8a6a45")):
        obj = grid(m, "satin", c, [[(ring_at(q + e * wide / 2, i * 2 * math.pi / n, z + .0004), (0, 0)) for e in (-1, 1)] for i in range(n + 1)], tile=1, flip=True)
        if obj.data.polygons[5].normal.z < 0:
            obj.data.flip_normals()
    for i in range(12):                                                 # where one piece meets the next
        a = (i + .3) * math.pi / 6
        w = .0016 / r
        m.sheet("satin", "#7a5c3c", [ring_at(r - .05, a - w, z + .0006), ring_at(r + .05, a - w, z + .0006), ring_at(r + .05, a + w, z + .0006), ring_at(r - .05, a + w, z + .0006)])


@model("Tunnel")
def tunnel(m, s, w, d, h):
    """A block with an arch cut through it; the track runs along x."""
    first = s["x"] * U + 4.1 < 4.1
    paint, trim = ("#6f93a8", CREAM) if first else ("#8a9f74", "#e9d2a0")
    half, r = d / 2, .049
    arch = [(r * math.cos(a), .066 + r * math.sin(a)) for a in (math.pi * k / 14 for k in range(15))]
    outline = [(half, 0), (half, h - .012), (half - .012, h), (-half + .012, h), (-half, h - .012), (-half, 0), (-r, 0), *arch[::-1], (r, 0)]
    m.cut("painted", paint, outline, w, (-w / 2, 0, 0), (math.pi / 2, 0, math.pi / 2))
    for e in (-1, 1):                                                   # voussoirs
        for k in range(9):
            a = math.pi * (k + .5) / 9
            m.box("satin", trim if k % 2 else toned(trim, .86), (.007, .0195, .021), (e * w / 2, (r - .001) * math.cos(a), .066 + (r - .001) * math.sin(a)), .0015, (a - math.pi / 2, 0, 0))
    if first:
        for i in range(4):                                              # a little castle
            for y in (-1, 1):
                m.box("painted", toned(paint, 1.06), (.026, .020, .018), (-w / 2 + .013 + i * (w - .026) / 3, y * (half - .010), h), .002)
    else:                                                               # a green hill
        for i in range(7):
            a = i * 2.4
            m.pebble("felt", ("#8fae74", "#7d9d64", "#a2bd84")[i % 3], (.060, .056, .030), (.045 * math.cos(a) * (i / 7) ** .5 * 1.4, .040 * math.sin(a) * (i / 7) ** .5 * 1.3, h - .008), square=.1, cuts=4)


# ------------------------------------------------------------------ what lies on the floor and hangs on the walls
def rugs():
    """All flat: cars drive over them, and they are lit as the floor under them is."""
    def lay(m, material, colour, outline, z):
        m.sheet(material, colour, [on(x, y, z) for x, y in outline])["lies"] = True
    def band(m, colour, outer, inner=None):
        """What lies between two outlines: a rug's patterns lie side by side, never one on another, or they would flicker."""
        if not inner:
            return lay(m, "rug", colour, outer, z)
        for k in range(len(outer)):
            lay(m, "rug", colour, [outer[k], outer[(k + 1) % len(outer)], inner[(k + 1) % len(outer)], inner[k]], z)
    m = plan("Rug")
    z = .0006
    circle = lambda r: [(4.6 + r * math.cos(a), 4.65 + r * math.sin(a)) for a in (k * math.pi / 36 for k in range(72))]
    sizes = (.80, .765, .70, .50, .47, .26, .23)
    for i, (r, c) in enumerate(zip(sizes, ("#e9dcc3", "#7f9f97", "#e9dcc3", "#d8a08a", "#e9dcc3", "#7f9f97", "#e6c27a"))):
        band(m, c, circle(r), circle(sizes[i + 1]) if i < 6 else None)
    x0, y0, x1, y1 = .98, 3.62, 2.02, 4.86
    box = lambda a, b, c, d: [(a, b), (c, b), (c, d), (a, d)]
    inset = lambda e: box(x0 + e, y0 + e, x1 - e, y1 - e)
    band(m, "#e8dcc4", inset(0), inset(.05))
    band(m, "#8ba5b3", inset(.05), inset(.08))
    xm, half, deep, n = (x0 + x1) / 2, (x1 - x0) / 2 - .08, (y1 - y0 - .16) / 5, 5
    for i in range(n):                                                  # lozenges down its middle
        cy = y0 + .08 + (i + .5) * deep
        d = lambda f: [(xm - half * f, cy), (xm, cy - deep / 2 * f), (xm + half * f, cy), (xm, cy + deep / 2 * f)]
        for f, g, c in ((1, .82, "#e8dcc4"), (.82, .56, "#d9bd8c"), (.56, .30, "#e8dcc4"), (.30, None, "#93acb8")):
            band(m, c, d(f), d(g) if g else None)
        for sx in (-1, 1):
            for sy in (-1, 1):
                lay(m, "rug", "#e8dcc4" if (i + (sy > 0)) % 2 else "#b9c7c9", [(xm + sx * half, cy + sy * deep / 2), (xm + sx * half, cy), (xm, cy + sy * deep / 2)], z)
    # Foam tiles that lock together.
    size, x0, y0 = .23, 5.30, 2.52
    paints = ["#a9c7cf", "#efd9a3", "#e8b7a5", "#b7ceb0", "#cbbfdf"]
    for i in range(4):
        for k in range(4):
            if (i, k) in ((3, 0), (0, 3)):
                continue
            cx, cy, c = x0 + (i + .5) * size, y0 + (k + .5) * size, paints[(i * 2 + k * 3) % 5]
            lay(m, "plastic", c, box(cx - size / 2 + .001, cy - size / 2 + .001, cx + size / 2 - .001, cy + size / 2 - .001), z)
            for t in (-.27, 0, .27):                                    # tongues into the tile before it
                if i:
                    lay(m, "plastic", c, [(cx - size / 2 - .012 + .015 * math.cos(a), cy + t * size + .015 * math.sin(a)) for a in (j * math.pi / 7 for j in range(14))], z + .0003)
                if k:
                    lay(m, "plastic", c, [(cx + t * size + .015 * math.cos(a), cy - size / 2 - .012 + .015 * math.sin(a)) for a in (j * math.pi / 7 for j in range(14))], z + .0003)
    # Drawings somebody has left about, clear of the tape.
    for x, y, turn, kind in ((3.09, 4.36, .5, "house"), (5.62, 5.02, -.4, "rainbow"), (1.18, 3.10, 1.0, "cat"), (3.03, 3.95, -.9, "people")):
        turn += -math.pi / 4
        spot = lambda u, v: on(x + u * math.cos(turn) + v * math.sin(turn), y + u * math.sin(turn) - v * math.cos(turn), z + .0002)
        printed(m, kind, [spot(u, v) for u, v in box(-.128, -.090, .128, .090)])["lies"] = True


def on_walls():
    """Thin things only, on the two walls that stand."""
    m = plan("Wall things")
    # Along the back wall: bunting, and pictures under it.
    face, paints = .030, ["#d9745f", "#e6b655", "#6f9fc2", "#f1e6d0", "#86ab86"]
    line = lambda t: Vector(on(4.35 + 1.75 * t, face, .80 - .10 * math.sin(math.pi * (t * 2 % 1))))
    m.hose("cloth", "#f1e6d0", [line(t / 40) for t in range(40)] + [line(.99999)], .0022, sides=5)
    for i in range(16):
        t = (i + .5) / 16
        p, w = line(t), .042
        m.sheet("cloth", paints[i % 5], [p + Vector((-w, -.002, .001)), p + Vector((w, -.002, .001)), p + Vector((0, -.004, -.100))])
        o = m.made[-1].data
        if o.polygons[0].normal.y > 0:
            o.flip_normals()

    def frame(x, z, w, h, wood, paper, art):
        with m.moved(on(x, face - .004, z)):
            m.box("timber", wood, (w, .014, h), (0, 0, 0), .003, steps=2)
            m.box("matte", paper, (w - .030, .002, h - .030), (0, -.0075, .015), 0)
            art(m, h)

    def whale(m, h):
        m.flat("matte", "#6f9fc2", [(.052 * math.cos(a), .030 * math.sin(a)) for a in (k * math.pi / 14 for k in range(28))], (-.006, -.0092, h * .46), FRONT)
        m.flat("matte", "#6f9fc2", [(.040, -.004), (.074, .024), (.060, .026), (.056, .038), (.036, .010)], (0, -.0092, h * .46), FRONT)
        m.flat("matte", "#2f2a28", ring(.004, 1, 10), (-.032, -.0096, h * .50), FRONT)

    def pear(m, h):
        m.flat("matte", "#a9b765", [((.030 + .012 * math.cos(a) * 0 - .010 * math.sin(a)) * math.cos(a), .044 * math.sin(a)) for a in (k * math.pi / 14 for k in range(28))], (0, -.0092, h * .48), FRONT)
        m.flat("matte", "#6d4a34", [(-.002, .040), (.004, .040), (.008, .060), (.003, .060)], (0, -.0092, h * .48), FRONT)
    frame(4.75, .30, .20, .17, BEECH, "#f6eedd", whale)
    frame(5.45, .27, .15, .20, OAK, "#e9efe6", pear)
    # On the left wall: how tall somebody was, each birthday.
    m.at = m.at @ Matrix.Translation(on(.030, 2.98, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z")
    m.box("timber", BEECH, (.15, .012, .95), (0, -.004, .14), .004, steps=2)
    for i in range(19):
        m.box("matte", "#4f7f92", (.030 if i % 5 else .055, .001, .003), (-.075 + (.017 if i % 5 else .0295), -.0105, .16 + i * .048), 0)
        if i % 5 == 0:
            m.text("matte", "#4f7f92", str(i // 5 + 1), .026, (.006, -.0108, .165 + i * .048), FRONT)
    for z, c in ((.31, "#d9745f"), (.52, "#e6b655")):
        m.flat("matte", c, star_shape(.016), (.050, -.0108, z), FRONT)
    # A socket, with its cover on.
    m.box("satin", "#f7f4ea", (.088, .008, .088), (-1.05, -.006, .19), .003, steps=2, corner=0)
    m.turned("satin", "#e4e0d4", [(0, .002), (.024, .002), (.026, 0)], (-1.05, -.010, .234), FRONT, sides=22)


def lamps():
    """A light in each of the doll's rooms: with the roof on it would be dark in there, and cars must be easy to see."""
    import bpy
    made = []
    for x, wide in ((6.58, .55), (7.39, .70)):
        lamp = bpy.data.lights.new("Doll's light", "AREA")
        lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = "RECTANGLE", wide, .95, 2.4 * wide, (1, .92, .80)
        o = bpy.data.objects.new("Doll's light", lamp)
        o.location = on(x, .71, .492)
        o.location.x -= 4.1
        o.location.y += 3.15
        bpy.context.scene.collection.objects.link(o)
        made.append(o)
    return made


# ------------------------------------------------------------------ what stands about
@model("Pouffe")
def pouffe(m, s, w, d, h):
    r, n, k = w / 2, 48, 22
    rows = []
    for i in range(k + 1):
        t = i / k
        a = -math.pi / 2 + math.pi * t
        q, z = r * max(0, math.cos(a)) ** .42, h / 2 + h / 2 * math.copysign(abs(math.sin(a)) ** .62, math.sin(a)) * (1 - .07 * (t > .9) * (t - .9) / .1)
        rows.append([(Vector((q * (1 + .012 * math.cos(j * 2 * math.pi / n * 12)) * math.cos(b), q * (1 + .012 * math.cos(j * 2 * math.pi / n * 12)) * math.sin(b), z)), (b * r, t * .75)) for j, b in ((j, j * 2 * math.pi / n) for j in range(n + 1))])
    grid(m, "knit", "#d9a44e", rows, tile=.30)
    m.turned("knit", "#c28d3c", [(.034, h * .955), (.030, h * .975), (0, h * .985)], sides=20)


@model("Laundry basket")
def laundry(m, s, w, d, h):
    m.at = m.at @ Matrix.Diagonal((w / .5, d / .4, h / .32, 1))           # woven for a bigger basket
    w, d, h = .5, .4, .32
    path = lambda f, z: [Vector((sx * (w / 2 * f - .07) + .062 * math.cos(a), sy * (d / 2 * f - .07) + .062 * math.sin(a), z)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in (math.radians(a0 + 22.5 * k) for k in range(5))]
    n = 13
    for i in range(n):
        f = .93 + .07 * i / n
        m.hose("cloth", ("#cfa66c", "#dcb87f")[i % 2] if i not in (9, 10) else "#f3ead6", path(f, .012 + i * (h - .045) / n), .0135, sides=6, closed=True)
    m.hose("cloth", "#b98a50", path(1.0, h - .034), .015, sides=8, closed=True)
    m.box("cloth", "#8c7450", (w - .07, d - .07, .004), (0, 0, h - .10), 0)
    # Washing: cloths dropped in one on another, each fallen into folds of its own.
    for x, y, z, (a, b), rise, colour, cloth, turn, seed in (
            (-.12, .075, -.030, (.150, .115), .046, "#ffffff", "sheet", .4, 1.3), (.115, .085, -.034, (.140, .110), .044, "#8fb0c2", "felt", -.5, 2.9), (.135, -.075, -.036, (.125, .105), .046, "#e2a58c", "felt", .3, 4.1),
            (-.125, -.080, -.036, (.135, .105), .046, "#a9c2ae", "felt", 1.0, 5.6), (.005, -.015, -.012, (.135, .090), .044, "#efd9a4", "felt", -.7, 7.7), (.02, .100, .000, (.090, .060), .034, "#f1ebe0", "sheet", .2, 9.2)):
        n, rows = 25, []
        for i in range(n):
            row = []
            for k in range(n):
                u, v = 2 * i / (n - 1) - 1, 2 * k / (n - 1) - 1
                p, q = u * math.sqrt(1 - v * v / 2), v * math.sqrt(1 - u * u / 2)       # a square cloth, its corners tucked in
                far = min(1, math.hypot(p, q))
                bend = p * 3.1 + .9 * math.sin(q * 2.3 + seed) + .5 * math.sin(q * 5.1 + seed * 2)
                fold = (1 - abs(math.sin(bend + seed))) ** 1.6 * .017 + (1 - abs(math.sin(q * 2.7 - p * 1.4 + seed * 3))) ** 2 * .009
                edge = 1 + .07 * math.sin(math.atan2(q, p) * 5 + seed) + .04 * math.sin(math.atan2(q, p) * 9 + seed * 2)
                c, s = math.cos(turn), math.sin(turn)
                px, py = p * a * edge, q * b * edge
                row.append((Vector((x + px * c - py * s, y + px * s + py * c, h - .030 + z + rise * max(0, 1 - far ** 3.2) + fold * (1 - far ** 6) - .030 * far ** 8)), (u * a, v * b)))
            rows.append(row)
        grid(m, cloth, colour, rows, flip=True)
    # A sock over the side.
    line = making.curved([Vector((w / 2 - .06, .06, h - .02)), Vector((w / 2 - .01, .06, h + .004)), Vector((w / 2 + .012, .06, h - .03)), Vector((w / 2 + .014, .062, h - .085)), Vector((w / 2 + .014, .095, h - .105))], 4)
    m.hose("knit", "#d9745f", line, [.019] * 8 + [.020] * (len(line) - 10) + [.018, .009], sides=10, flat=.55)


@model("Stacking rings")
def rings(m, s, w, d, h):
    m.turned("timber", BEECH, [(0, 0), (w / 2 - .004, 0), (w / 2, .005), (w / 2 - .004, .022), (0, .022)], sides=40)
    paints, z = [CORAL, "#e29a5b", BUTTER, SAGE, SKY, LILAC], .022
    for i, c in enumerate(paints):
        big, r = w / 2 - .012 - i * .0155, .0205
        m.turned("satin", c, [(big - r + r * math.cos(a), z + r + r * math.sin(a)) for a in (-math.pi / 2 + math.pi * k / 10 for k in range(11))] + [(max(.012, big - 2 * r), z + r * 2)], sides=36)
        z += 2 * r
    m.pebble("satin", "#c95f4c", (.052, .052, .050), (0, 0, z - .006), square=0, cuts=7)


@model("Alphabet block")
def big_block(m, s, w, d, h):
    m.box("timber", "#f1dcb8", (w, d, h), soft=.008, steps=3)
    for turn, (word, paint) in enumerate((("b", "#c95f4c"), ("8", "#4f86a8"), ("k", "#dba23a"), ("3", "#6f9a72"))):
        with m.moved((0, 0, h / 2), turn * math.pi / 2):
            m.box("satin", paint, (w - .030, .003, h - .030), (0, -d / 2 + .0006, -h / 2 + .015), .001)
            m.box("timber", "#f7e8cc", (w - .046, .003, h - .046), (0, -d / 2 - .0002, -h / 2 + .023), .001)
            m.text("satin", paint, word, .080, (0, -d / 2 - .0020, 0), FRONT)
    m.box("satin", "#4f86a8", (w - .030, d - .030, .002), (0, 0, h - .0012), .0008)
    m.box("timber", "#f7e8cc", (w - .046, d - .046, .002), (0, 0, h - .0004), .0008)
    m.text("satin", "#c95f4c", "A", .090, (0, 0, h + .0020), (0, 0, m.view - math.pi / 2))


def book(m, w, d, h, cover, title, spine=True):
    """Lying down: its spine along the player's side, its title on top."""
    t = min(.005, h * .12)
    m.box("pages", "#f5ecd8", (w - .012, d - .010, h - 2 * t), (0, .002, t), .001)
    m.box("card", cover, (w, d, t), (0, 0, 0), .0012)
    m.box("card", cover, (w, d, t), (0, 0, h - t), .0012)
    m.box("card", toned(cover, .92), (w + .0012, .0066, h + .0007), (0, -d / 2 + .0027, 0), .002)


@model("Big book")
def big_book(m, s, w, d, h):
    book(m, w, d, h, "#4a4184", "")
    x, y = w / 2 - .012, d / 2 - .010
    printed(m, "night", [(-x, -y, h + .0005), (x, -y, h + .0005), (x, y, h + .0005), (-x, y, h + .0005)])
    m.text("matte", "#f8e8bf", "MOONS", .030, (.085, .046, h + .0010), wide=.22)
    m.text("matte", "#f8e8bf", "& MITTENS", .030, (.085, .002, h + .0010), wide=.26)
    m.text("matte", "#cfc3ea", "a very big book for bed", .011, (.085, -.034, h + .0010), wide=.24)
    m.text("matte", "#f8e8bf", "MOONS & MITTENS", .026, (0, -d / 2 - .0012, h / 2), FRONT, wide=.40)


@model("Picture book")
def picture_book(m, s, w, d, h):
    """Stood on end, a little open."""
    cover = "#5d8f7f"
    m.box("pages", "#f5ecd8", (w - .008, d - .008, h - .010), (0, 0, .004), .001)
    m.box("card", cover, (w, .004, h), (0, -d / 2 + .002, 0), .001)
    m.box("card", cover, (w, .004, h), (0, d / 2 - .002, 0), .001)
    m.box("card", toned(cover, .9), (.005, d, h), (w / 2 - .0025, 0, 0), .0015)
    y = -d / 2 - .0006
    m.flat("matte", "#f2dfae", ring(.056, 1, 34), (0, y, h * .42), FRONT)
    m.flat("matte", "#d9745f", [(-.034, -.024), (.034, -.024), (.024, .006), (-.024, .006)], (0, y - .0004, h * .42), FRONT)     # a boat
    m.flat("matte", "#fff8ea", [(-.002, .010), (.024, .010), (-.002, .046)], (0, y - .0004, h * .42), FRONT)
    m.flat("matte", "#6f9fc2", [(-.006, .010), (-.006, .040), (-.022, .010)], (0, y - .0004, h * .42), FRONT)
    m.text("matte", "#fff6e2", "PIP GOES", .020, (0, y, h * .86), FRONT, wide=.16)
    m.text("matte", "#fff6e2", "TO SEA", .020, (0, y, h * .74), FRONT, wide=.16)


@model("Baby monitor")
def monitor(m, s, w, d, h):
    """A walkie-talkie sort of thing, a stub of an aerial on it. Its lights are the game's: they stand along the front of its top."""
    m.box("plastic", "#f4f0e6", (w, d, h - .004), soft=.012, steps=4, corner=.022)
    m.box("satin", "#6fa59b", (w + .002, d + .002, .020), (0, 0, .030), .004, steps=2, corner=.022)
    m.turned("satin", "#5d7f79", [(.0125, 0), (.0115, .010), (.0085, .016), (.0075, .080), (.0090, .086), (.0060, .094), (0, .096)], (w / 2 - .026, .014, h - .006), sides=20)
    m.turned("satin", "#e2a24e", [(.0095, 0), (.0095, .007), (.0070, .010), (0, .010)], (-w / 2 + .030, .016, h - .005), sides=22)
    y = -d / 2 - .0004
    m.box("satin", "#dcebe4", (w - .040, .003, .046), (0, y + .001, .126), .001, corner=0)
    m.box("gloss", "#34505a", (w - .056, .003, .034), (0, y, .132), .001)
    for k in range(3):
        m.box("lit", "#9be3b0", (.008, .001, .008 + .006 * k), (-.026 + k * .013, y - .0018, .138), 0)
    m.flat("lit", "#f3e2a4", ring(.008, 1, 18), (.030, y - .0020, .149), FRONT)
    for r in range(5):                                                  # the grille it listens through
        for i in range(9 - abs(r - 2)):
            m.flat("satin", "#8d9a95", ring(.0028, 1, 8), ((i - (8 - abs(r - 2)) / 2) * .0105, y - .0002, .064 + r * .0100), FRONT)
    m.text("satin", "#f4f0e6", "LULLABEE", .0095, (0, -d / 2 - .0014, .040), FRONT, wide=.10)


@model("Bubble machine")
def bubble_machine(m, s, w, d, h):
    m.at, w = m.at @ Matrix.Translation((-.009, 0, 0)), w - .020               # clear of the slide's foot beside it
    m.box("plastic", "#69a8a0", (w, d, h * .72), soft=.014, steps=4, corner=.026)
    m.box("plastic", "#f3ead4", (w - .010, d - .010, h * .20), (0, 0, h * .70), .014, steps=4, corner=.024)
    m.box("gloss", "#9fd4e2", (w - .040, d * .42, .006), (0, -d * .20, h * .895), .002, corner=.012)
    for i in range(6):
        m.box("satin", "#4e837c", (w * .55, .003, .005), (0, -d / 2 + .0002, .040 + i * .013), .001)
    m.turned("satin", "#e07a5f", [(.016, 0), (.016, .008), (.012, .012), (0, .012)], (.006, .058, h * .90 - .002), sides=22)
    handle = making.curved([Vector((0, -.008, h * .89)), Vector((0, -.004, h * 1.10)), Vector((0, .034, h * 1.16)), Vector((0, .084, h * 1.10)), Vector((0, .088, h * .89))], 5)
    m.hose("plastic", "#eeb93f", handle, .0075, sides=10)
    m.text("satin", "#fff6e2", "BLOOP", .024, (0, -d / 2 - .0008, h * .62), FRONT, wide=.09)


@model("Rocking horse stand")
def horse_stand(m, s, w, d, h):
    """A low stage with slots that the rockers work in."""
    m.box("painted", "#7f9f97", (w, d, h - .014), soft=.004, steps=2)
    m.boards("planks", "#fff0dc", (w + .004, d + .004, .016), (0, 0, h - .0145), .004)
    apart = data["hazards"]["horse"]["apart"] * U
    for k in (-1, 1):
        m.box("matte", "#6b5647", (.050, d - .03, .0008), (k * apart, .012, h + .0012), 0)
    for i in range(6):
        m.flat("matte", (BUTTER, CREAM)[i % 2], star_shape(.022), ((i - 2.5) * .052, -d / 2 - .0008, h * .45), FRONT)
    for i in range(9):
        m.flat("matte", (BUTTER, CREAM)[i % 2], star_shape(.022), (w / 2 + .0008, (i - 4) * .060, h * .45), (math.pi / 2, 0, math.pi / 2))


@model("Skirting")
def skirting(m, s, w, d, h):
    """These two walls are cut away low, for the camera to look in. What is past them is in ledges.py."""
    m.box("painted", "#f4efe4", (w, d, h), soft=.006, steps=2)
    m.box("painted", "#ded8ca", (w + .008, d + .008, .012), soft=.003)
