"""Whoever is asleep: a teenager on their back, head to chest and one whole arm, sculpted in the way of the Nursery's baby (art/nursery/baby.py, whose
clay tools these are). Skin, T-shirt and hair are each one surface, bent by five joints in src/bedroom/sleeper-model.ts, so nothing has a seam.

They are sculpted standing up, facing +x, with their left at +y and the middle of their head at the origin, their left arm straight out. `lying` then
puts them on their back: the top of the head towards -x, their feet towards +x and their face up. Metres.

    python3 art/bedroom/run.py art/bedroom/sleeper_body.py                 writes src/assets/bedroom/bedroom-sleeper.bin
    ... -- --look out.png [face|top|arm]                                   only a picture of them"""
import json, math, os, random, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
sys.path[:0] = [HERE, os.path.join(HERE, "..", "nursery")]
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, kdtree
import baby as clay
from baby import arrays, bell, limb, linear, made, melted, rgb, settle, thinned, wander

OUT = os.path.join(HERE, "..", "..", "src", "assets", "bedroom", "bedroom-sleeper.bin")
SKIN, ROSY, LIP, DEEP = "#d2a68b", "#c4806d", "#ac675d", "#9d6d58"
HAIR, HAIR_LIGHT, HAIR_DARK = "#5f432d", "#a37e55", "#2b1d13"
STRANDS = 512                                                          # the picture of locks of hair, which every ribbon of it wears: this many dots each way
TEE, RIB = "#4c505a", "#3c4049"
LEVEL = .104                                                           # how far over the model's own floor the middle of the head lies
# The joints, standing: name, the one it hangs from, and where it is. sleeper.ts has the same numbers, for the arm that reaches for the phone.
SHOULDER, ELBOW, WRIST = Vector((-.040, .168, -.232)), Vector((-.040, .452, -.232)), Vector((-.036, .702, -.232))
JOINTS = [("chest", None, Vector((-.04, 0, -.33))), ("head", "chest", Vector((-.030, 0, -.105))), ("upperArm", "chest", SHOULDER), ("foreArm", "upperArm", ELBOW), ("hand", "foreArm", WRIST), ("shoulder", "chest", SHOULDER)]          # the last turns half as far as the arm does, so that a sleeve does not fold up on itself
INDEX = {j[0]: i for i, j in enumerate(JOINTS)}
lying = lambda p: np.stack([-p[:, 2], p[:, 1], p[:, 0] + LEVEL], 1)
EYE, EYE_R = np.array((.0580, .0315, .0025)), .0128


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ the head
def lash_line(y):
    """How high the edge of a shut upper lid is, this far to the side of the eye's middle: it hangs in a curve."""
    return EYE[2] - .0072 + .0048 * (y / .0145) ** 2 + .0006 * (y / .0145)


def head():
    V = lambda *a: Vector(a)
    blobs = [(V(-.018, 0, .034), (.099, .0765, .080)), (V(-.034, 0, .014), (.082, .073, .076)), (V(.016, 0, .028), (.069, .068, .071)), (V(.022, 0, -.024), (.055, .0605, .064)),
             (V(.032, 0, -.048), (.046, .046, .046)), (V(.018, 0, -.074), (.050, .044, .027)), (V(.046, 0, -.092), (.0265, .026, .0200))]
    for k in (-1, 1):
        blobs += [(V(.036, k * .029, -.036), (.034, .032, .038)), (V(.028, k * .030, -.064), (.034, .026, .030))]
        blobs += limb(V(-.004, k * .0490, -.052), V(.044, k * .010, -.092), .0205, .0205, 12)       # the jaw, from under the ear to the chin
    blobs += limb(V(-.022, 0, -.070), V(-.040, 0, -.215), .052, .055, 9)
    for k in (-1, 1):                                                   # the two cords down the sides of the neck, and the collar bones they run to
        blobs += limb(V(-.016, k * .043, -.060), V(.002, k * .014, -.196), .0165, .012, 8)
        blobs += limb(V(.002, k * .016, -.206), V(-.030, k * .110, -.212), .0125, .011, 8)
    blobs += [(V(-.045, 0, -.240), (.060, .105, .045)), (V(-.060, 0, -.195), (.042, .070, .045))]

    def features(p, n):
        x, y, z = p.T
        m, front = np.zeros_like(p), step(x, .015, .045)
        for k in (-1, 1):
            m[:, 0] -= .0040 * bell(p, (.080, k * .031, .004), (.05, .0195, .0135)) * front       # the sockets, deepest by the nose
            m[:, 0] -= .0008 * bell(p, (.080, k * .0165, .008), (.05, .0090, .011)) * front
            m[:, 0] += .0014 * bell(p, (.075, k * .033, .0265), (.05, .024, .0080)) * front        # brow bones
            m[:, 0] += .0016 * bell(p, (.068, k * .040, -.026), (.05, .021, .017)) * front         # cheeks
        m[:, 0] -= .0022 * bell(p, (.085, 0, .012), (.05, .013, .010)) * front                      # the root of the nose
        return m

    def nose(p, n):
        x, y, z = p.T
        m, front = np.zeros_like(p), step(x, .03, .055)
        ridge = np.interp(z, [-.050, -.042, -.035, -.025, -.010, .004, .016, .026], [0, .008, .0205, .0180, .0112, .0062, .0020, 0])
        wide = np.interp(z, [-.045, -.034, -.022, 0, .02], [.0095, .0095, .0082, .0074, .0085])
        m[:, 0] += front * ridge * np.exp(-np.abs(y / wide) ** 2.3)
        m[:, 0] += .0030 * bell(p, (.093, 0, -.0335), (.05, .0078, .0072)) * front                  # its tip
        for k in (-1, 1):
            m[:, 0] += .0092 * bell(p, (.080, k * .0128, -.0365), (.05, .0052, .0062)) * front      # its wings
            m[:, 0] -= .0026 * bell(p, (.085, k * .0188, -.0345), (.05, .0030, .0075)) * front
        return m

    def mouth(p, n):
        x, y, z = p.T
        m, front = np.zeros_like(p), step(x, .03, .05)
        # Asleep, and a little open: a bow above, a fuller lip below, the corners slack.
        gap = .0016 * np.clip(1 - (y / .015) ** 2, 0, 1)
        line = -.0615 + .0012 * np.cos(y / .0052) * np.exp(-(y / .011) ** 2) - 2.5 * y ** 2
        wide = np.exp(-(y / .0215) ** 4)
        m[:, 0] += front * wide * (.0056 * np.exp(-((z - line - gap - .0042) / .0042) ** 2) + .0072 * np.exp(-((z - line + gap + .0052) / .0052) ** 2) - .0050 * np.exp(-((z - line) / (.0019 + gap)) ** 2))
        m[:, 0] += front * .0032 * bell(p, (.080, 0, -.060), (.05, .027, .022))                      # the teeth behind them
        m[:, 0] -= front * .0018 * np.exp(-(y / .0034) ** 2 - ((z + .0495) / .0050) ** 2)            # the groove under the nose
        for k in (-1, 1):
            m[:, 0] += front * .0010 * np.exp(-((y - k * .0052) / .0017) ** 2 - ((z + .0495) / .0050) ** 2)
            m[:, 0] -= front * .0030 * bell(p, (.075, k * .0245, -.0640), (.05, .0045, .0060))
            m[:, 0] -= front * .0004 * np.exp(-((np.abs(y) - (.0195 + .30 * np.clip(-.040 - z, 0, .03))) / .0030) ** 2) * step(-z, .036, .044) * (1 - step(-z, .056, .068)) * (y * k > 0)
        m[:, 0] -= front * .0048 * np.exp(-(y / .017) ** 2 - ((z + .0795) / .0052) ** 2)
        return m

    def lids(p, n):
        """The skin lies on the eyeballs: the upper lid all the way down over them, its fold above, its edge along the lashes."""
        m = np.zeros_like(p)
        for k in (-1, 1):
            e = EYE * (1, k, 1)
            d = p - e
            r = np.linalg.norm(d, axis=1)
            near = np.exp(-(np.abs(d[:, 1]) / .0175) ** 4 - (np.abs(d[:, 2] - .0005) / .0132) ** 4) * (d[:, 0] > 0)
            want = EYE_R + .0012 - (d[:, 2] < lash_line(d[:, 1] * k) - EYE[2]) * .0008
            m += (d / np.maximum(r, 1e-6)[:, None]) * (np.clip(want - r, -.0008, .02) * near)[:, None]
            across = np.exp(-(d[:, 1] / .0172) ** 6) * (d[:, 0] > 0)
            m[:, 0] -= .0017 * np.exp(-((p[:, 2] - lash_line(d[:, 1] * k)) / .0011) ** 2) * across
            m[:, 0] -= .0013 * np.exp(-((p[:, 2] - EYE[2] - .0098 + .0035 * (d[:, 1] / .0165) ** 2) / .0015) ** 2) * across     # the fold
            m[:, 0] -= .0005 * np.exp(-((p[:, 2] - EYE[2] + .0145 - .0040 * (d[:, 1] / .0165) ** 2) / .0022) ** 2) * across     # tired
        return m
    pores = lambda p, n: n * (.00035 * wander(p, 70) + .00016 * wander(p, 260, 4))[:, None]
    skull = melted(blobs, .0021, 60, [features, nose, mouth, lids, pores])
    # The nostrils, by carving.
    p, n = arrays(skull.data)
    for k in (-1, 1):
        p[:, 2] += .0052 * bell(p, (.0800, k * .0062, -.0440), (.0060, .0030, .0040))
    skull.data.vertices.foreach_set("co", p.ravel())
    skull.data.update()
    fine = lambda p: step(p[:, 0], .030, .050) * step(p[:, 2], -.10, -.085) * (1 - step(p[:, 2], .045, .065))
    skull = clay.faired(skull, 15000, fine)

    ears = []
    for k in (-1, 1):
        at = lambda x, y, z: V(-.012 + x, k * (.0695 + y), -.012 + z)
        rim = []
        for i in range(56):
            a = math.radians(-100 + 330 * i / 55)
            big = 1 - .30 * max(0, 1 - i / 14)
            rim.append((at(-.0045 - .0150 * math.cos(a) * big, .0070 - .0050 * math.cos(a) * big, .0045 + .0275 * math.sin(a) * big), .0026 + .0006 * math.sin(a)))
        lobe = [(at(.0015, .0075, -.0290), (.0080, .0038, .0095)), (at(-.0030, .0080, -.0215), (.0080, .0036, .0080))]
        fold = [(at(-.006 - .0085 * math.cos(math.radians(a)), .0070 - .003 * math.cos(math.radians(a)), .0045 + .0165 * math.sin(math.radians(a))), .0025) for a in range(-75, 135, 6)]
        bowl = [(at(-.0045, .0010, .0035), (.0165, .0062, .0275), (0, 0, k * .32)), (at(-.0020, .0030, -.0190), (.0095, .0050, .0110)), (at(.0085, .0050, -.0060), (.0040, .0040, .0062))]
        ears.append(thinned(melted(rim + lobe + fold + bowl, .0011, 7), 1300))

    freckle = np.random.default_rng(3)
    spots = [(freckle.normal(0, .034), freckle.normal(-.020, .012), freckle.uniform(.0007, .0014)) for _ in range(90)]

    def paint(p, n):
        x, y, z = p.T
        front, skin = step(x, .02, .05), np.tile(rgb(SKIN), (len(p), 1))
        def wash(colour, k):
            nonlocal skin
            skin = skin + (rgb(colour) - skin) * np.clip(k, 0, 1)[:, None]
        wash("#e6bb9d", .5 * bell(p, (.08, 0, .045), (.06, .05, .025)) * front)                       # a face is paler on the brow, redder in the middle, and greyer at the jaw
        wash("#c79a83", .45 * bell(p, (.05, 0, -.088), (.06, .055, .024)) * front)
        wash(DEEP, .20 * np.clip(wander(p, 45, 7) + .1, 0, 1))
        wash("#b98570", .30 * np.clip(wander(p, 150, 17), 0, 1))                                         # skin is mottled, and has pores
        wash("#8a5b48", .22 * np.clip(wander(p, 900, 23) - .15, 0, 1) * front)
        for k in (-1, 1):
            e = EYE * (1, k, 1)
            wash(ROSY, .46 * bell(p, (.070, k * .043, -.030), (.05, .022, .018)) * front)
            wash("#c08878", .30 * bell(p, (.085, k * e[1], e[2] + .001), (.05, .018, .0105)) * front)  # lids, and what is under tired eyes
            wash("#9a6a6a", .40 * bell(p, (.085, k * .029, e[2] - .0125), (.05, .014, .0050)) * front)
            wash(ROSY, .28 * (np.abs(y) > .0755) * (z < .035) * (z > -.055))
            wash("#5e2f27", .92 * bell(p, (.0830, k * .0062, -.0425), (.0085, .0036, .0024)))
            across = np.exp(-((y - k * e[1]) / .0168) ** 6) * front
            wash("#33211a", .90 * np.exp(-((z - lash_line((y - k * e[1]) * k)) / .00125) ** 2) * across)
            wash("#8a5446", .45 * np.exp(-((z - e[2] - .0098 + .0035 * ((y - k * e[1]) / .0165) ** 2) / .0013) ** 2) * across)
        wash(ROSY, .42 * bell(p, (.098, 0, -.035), (.03, .013, .011)))
        for fy, fz, r in spots:
            wash("#a06a4c", .28 * np.exp(-((y - fy) ** 2 + (z - fz) ** 2) / r ** 2) * front * (np.abs(fy) > .006))
        gap = .0016 * np.clip(1 - (y / .015) ** 2, 0, 1)
        line = -.0615 + .0012 * np.cos(y / .0052) * np.exp(-(y / .011) ** 2) - 2.5 * y ** 2
        half = np.where(z > line, .0082, .0108)
        wash(LIP, .80 * np.exp(-(y / .0222) ** 6) * np.clip(1.3 - np.abs((z - line) / half) ** 3, 0, 1) * front)
        wash("#4a1c1b", .95 * np.exp(-((z - line) / (.0013 + gap)) ** 2 - (y / .0195) ** 6) * front)
        # Brows: hairs that lie outwards, thickest a third of the way along.
        for k in (-1, 1):
            t = (y * k - .0125) / .040
            high = .0265 + .0062 * np.sin(np.clip(t, 0, 1) * math.pi * .72) - .0035 * np.clip(t - .7, 0, 1) / .3
            thick = .0036 * np.clip(np.sin(np.clip(t * .9 + .12, 0, 1) * math.pi), 0, 1) ** .6
            wash(HAIR, .80 * np.exp(-((z - high) / np.maximum(thick, 1e-4)) ** 2) * (t > 0) * (t < 1) * front * (.74 + .30 * np.sin((y * k * .55 - z) * 5200 + 7 * wander(p, 200, 2))))
        wash("#2f2015", .97 * step(hairline(p), -.004, .003))
        return skin

    def shares(p):
        w = np.zeros((len(p), len(JOINTS)))
        k = step(p[:, 2], -.195, -.085) * (1 - .0)
        w[:, INDEX["head"]], w[:, INDEX["chest"]] = k, 1 - k
        return w
    return [(skull, "skin", paint, shares)] + [(e, "skin", paint, shares) for e in ears]


def hairline(p):
    """How far inside the hair a spot on the head is, in metres: below 0 is bare skin."""
    x, y, z = p.T
    front = z - (.053 - .030 * step(np.abs(y), .030, .062) + .004 * np.cos(y / .009))                     # across the forehead, down at the temples
    side = z - np.interp(x, [-.11, -.075, -.045, -.020, .000, .020, .040], [-.078, -.072, -.050, .004, -.012, .020, .060])      # over and behind the ears
    return np.where(x > .034, front, np.where(x > .0, np.minimum(np.maximum(front, side), side + .02), side))


def scalp(p):
    return step(hairline(p), -.006, .010)


# ------------------------------------------------------------------ the hair
CROWN = Vector((-.082, .014, .092))


def flow(p, wild=0.0, seed=0.0):
    """Which way hair grows at a spot: away from the crown, turning; and, lying down, back off the face and out over the pillow."""
    d = p - CROWN
    out = Vector((d.x, d.y, d.z)).normalized()
    turned_ = Matrix.Rotation(.75, 3, Vector((-.3, 0, .95)).normalized()) @ out
    falls = Vector((-1.15, .55 * (1 if p.y > 0 else -1) * min(1, abs(p.y) / .03), .10))
    way = turned_ * .75 + falls * (.35 + 1.1 * max(0, min(1, (p.x + .02) / .07)))
    return way


def hair(skull):
    """A mop that wants cutting, slept on: a soft mass with the partings and ridges of locks in it, and over that locks themselves, each a flat tapering
    ribbon that starts in the mass, lies along it and lets go of it at its end."""
    V = lambda *a: Vector(a)
    blobs = [(V(-.026, 0, .046), (.106, .0860, .082)), (V(-.044, 0, .010), (.086, .0835, .075)), (V(-.055, 0, -.030), (.062, .068, .045)), (V(.018, 0, .062), (.060, .068, .042))]

    def ridges(p):
        d = p - np.array(CROWN)
        a = np.arctan2(d[:, 1], d[:, 0] + .4 * d[:, 2]) + 3.2 * np.linalg.norm(d, axis=1)
        w = wander(p, 22, 5)
        return .5 + .27 * np.sin(a * 13 + 3.4 * w) + .16 * np.sin(a * 31 + 6 * w) + .10 * np.sin(a * 67 + 9 * w)

    def lift(p, n):
        inside = hairline(p)
        k = step(inside, .001, .020)
        return n * (-.022 * (1 - k) + k * (.0010 + .0085 * ridges(p) + .0060 * wander(p, 16, 2)))[:, None]
    mass = thinned(melted(blobs, .0028, 12, [lift]), 5200)

    def paint(p, n):
        r = ridges(p)
        t = np.clip((r - .22) / .6, 0, 1)
        tone = rgb(HAIR_DARK) + (rgb(HAIR) - rgb(HAIR_DARK)) * t[:, None]
        return (tone * .45 + rgb("#5a3c26") * .52) * (.92 + .16 * wander(p, 180, 8))[:, None]
    # The locks. Each is a soft ribbon that follows the way the hair grows over the mass, a little above it, and wears a picture of some forty hairs, ragged at the tip.
    from mathutils.bvhtree import BVHTree
    p, _ = arrays(mass.data)
    tree = BVHTree.FromPolygons([Vector(q) for q in p], [list(f.vertices) for f in mass.data.polygons])
    q_, _ = arrays(skull.data)
    bare = BVHTree.FromPolygons([Vector(q) for q in q_], [list(f.vertices) for f in skull.data.polygons])
    pick, bm = random.Random(12), bmesh.new()
    shade, soft, place = bm.verts.layers.float_color.new("Lock"), bm.verts.layers.float_vector.new("Soft"), bm.verts.layers.float_vector.new("Place")
    base, light, dark = (Vector(rgb(c)) for c in (HAIR, HAIR_LIGHT, HAIR_DARK))
    spots = [Vector(q) for q in p if hairline(np.array([q]))[0] > .001 and q[0] > -.125]
    noise_at = lambda q: float(wander(np.array([q]), 26, 41)[0])                              # neighbours lie alike
    # Laid as tiles are: first what lies lowest down the way it grows, and the crown last, over the rest of it.
    chosen = []
    for want, room, kind in ((560, .0062, "lock"), (120, .0036, "fringe"), (60, .010, "stray")):
        got, tries = [], 0
        while len(got) < want and tries < 60000:
            tries += 1
            q = pick.choice(spots)
            if kind == "fringe" and not (q.x > .020 and q.z > .046):
                continue
            if any((q - o).length < room for o in got):
                continue
            got.append(q)
        chosen += [(q, kind) for q in got]
    chosen.sort(key=lambda c: (c[1] != "lock", -(c[0] - CROWN).length))
    rows = 8
    for number, (hit, kind) in enumerate(chosen):
        hit, normal, *_ = tree.find_nearest(hit)
        crown = max(0, 1 - (hit - CROWN).length / .10)
        long, wide = {"lock": (pick.uniform(.066, .108), pick.uniform(.0066, .0105)), "fringe": (pick.uniform(.045, .078), pick.uniform(.0040, .0072)), "stray": (pick.uniform(.045, .080), pick.uniform(.0030, .0052))}[kind]
        at, line, ups, curl, drift = hit.copy(), [], [], (.55 * noise_at(hit) if kind == "lock" else pick.uniform(-.30, .30)) + pick.uniform(-.07, .07), pick.uniform(.35, 1.0)
        for i in range(rows):
            t = i / (rows - 1)
            near, nn, *_ = tree.find_nearest(at)
            if kind == "fringe":                                         # out over the forehead: on whichever is outermost
                skin, sn, *_ = bare.find_nearest(at)
                skin = skin + sn * .0040
                if (near - skin).dot(sn) < 0:
                    near, nn = skin, sn
            off = -.0010 + (.0030 + .0034 * crown) * math.sin(math.pi * min(1, .10 + t * .95)) + pick.uniform(0, .0004) + {"lock": .0016 * t ** 2, "fringe": .0045 * t ** 2, "stray": .021 * t * t}[kind]
            q = near + nn * off
            if q.x < -.118:                                              # against the pillow it spreads out flat
                q = V(-.118 + pick.uniform(0, .003), q.y + (.030 * t if q.y > 0 else -.030 * t), q.z + .012 * t)
            line.append(q)
            ups.append(nn)
            g = V(.10, drift, -1) if kind == "fringe" else flow(near)
            g = (g - nn * g.dot(nn)).normalized()
            g = Matrix.Rotation(curl * (t - .3), 3, nn) @ g
            at = near + g * long / (rows - 1)
        for _ in range(3):
            line = [line[0]] + [(a + b * 2 + c) / 4 for a, b, c in zip(line, line[1:], line[2:])] + [line[-1]]
        if kind != "fringe" and any(hairline(np.array([q]))[0] < -.010 and q.x > .02 for q in line):
            continue
        glow, grey, lock, turned_over = pick.random(), pick.uniform(.86, 1.10), pick.randrange(4), pick.random() < .5
        rings = []
        for i, (q, up) in enumerate(zip(line, ups)):
            along = (line[min(rows - 1, i + 1)] - line[max(0, i - 1)])
            if along.length < 1e-6:
                along = V(-1, 0, 0)
            along.normalize()
            side = along.cross(up)
            side = side.normalized() if side.length > 1e-4 else V(0, 1, 0)
            t = i / (rows - 1)
            w = wide * (.80 + .20 * math.sin(math.pi * min(1, t * 1.2))) * (1 - .35 * t ** 3)
            tone = (dark.lerp(base, min(1, .30 + t * 1.6)).lerp(light, glow ** 2.2 * (.18 + .62 * t))) * grey
            ring = []
            for a, h in ((-1, 0), (0, .30), (1, 0)):
                v = bm.verts.new(q + side * w * a + up * w * h)
                v[shade] = (*tone, 1)
                v[soft] = (up + side * a * .45).normalized()             # it is lit as the round lock it stands for
                u = .5 + a * .5 * (-1 if turned_over else 1)
                v[place] = ((lock + .02 + .96 * u) * 124 / STRANDS, .01 + .98 * t, 1)
                ring.append(v)
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for k in range(2):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bm.normal_update()
    for f in bm.faces:                                                   # all of them outwards
        if (f.calc_center_median() - V(-.02, 0, .02)).dot(f.normal) < 0:
            f.normal_flip()
    locks = made(bm)

    def lock_paint(p, n):
        out = np.empty(len(p) * 4)
        locks.data.attributes["Lock"].data.foreach_get("color", out)
        return out.reshape(-1, 4)[:, :3]
    # Lashes, on the edge of each lid, lying down over the cheek.
    bm = bmesh.new()
    for k in (-1, 1):
        for i in range(26):
            u = -.0155 + .031 * i / 25
            y, z = k * (EYE[1] + u), lash_line(u)
            x = EYE[0] + math.sqrt(max(1e-6, (EYE_R + .0006) ** 2 - u ** 2 * .75 - (z - EYE[2]) ** 2))
            root, long = V(x, y, z), .0062 * (.55 + .45 * (u / .0155 + 1) / 2) * pick.uniform(.8, 1.1)
            tip = root + V(.62, k * (u / .0155) * .55 + pick.uniform(-.12, .12), -.62).normalized() * long
            mid = root.lerp(tip, .55) + V(0, 0, -.0011)
            o = V(0, .00032, 0)
            v = [bm.verts.new(q) for q in (root - o, root + o, mid + o * .7, mid - o * .7, tip)]
            bm.faces.new((v[0], v[1], v[2], v[3]))
            bm.faces.new((v[3], v[2], v[4]))
    lashes = made(bm)
    whole = lambda p: np.eye(len(JOINTS))[np.full(len(p), INDEX["head"])]
    return [(mass, "hair", paint, whole), (locks, "hair", lock_paint, whole), (lashes, "hair", lambda p, n: np.tile(rgb("#2b1c15"), (len(p), 1)), whole)]


# ------------------------------------------------------------------ the arm
def arm():
    """From the shoulder to the finger tips, in one piece. The palm faces back, so that it comes down flat on what is behind their head."""
    f, s, up = Vector((0, 1, 0)), Vector((0, 0, -1)), Vector((1, 0, 0))                   # along the fingers, towards the thumb, and out of the back of the hand
    at = lambda a, b, c=0.0: WRIST + f * a + s * b + up * c
    blobs = limb(SHOULDER - Vector((0, .03, 0)), SHOULDER + Vector((0, .07, 0)), .048, .044, 6) + limb(SHOULDER + Vector((0, .07, 0)), ELBOW - Vector((0, .03, 0)), .042, .0355, 10, .003)
    blobs += limb(ELBOW - Vector((0, .03, 0)), ELBOW + Vector((0, .03, 0)), .0355, .0365, 4) + [(ELBOW + Vector((.013, 0, 0)), .0265)]
    for i in range(34):                                                  # the forearm: round by the elbow, flat at the wrist
        t = i / 33
        q = ELBOW.lerp(WRIST, t)
        r = np.interp(t, [0, .22, .6, .9, 1], [.0365, .0405, .0325, .0260, .0252])
        blobs.append((q, (r * np.interp(t, [0, .5, 1], [1, .92, .74]), .024, r * np.interp(t, [0, 1], [1, 1.08]))))
    blobs.append((WRIST + Vector((.013, -.012, .014)), .0105))           # the knob on the outside of the wrist
    blobs += [(at(.018, 0), (.0165, .024, .0275)), (at(.040, .002), (.0150, .028, .0345)), (at(.064, .002, .001), (.0135, .024, .0385)), (at(.030, .026, -.004), (.0140, .026, .0130))]
    knuckles, nails, bends = [], [], []
    for across, long, aim, r in ((.0300, .0720, .10, .0088), (.0100, .0800, .03, .0090), (-.0095, .0750, -.05, .0086), (-.0275, .0600, -.15, .0076)):
        way = (f * math.cos(aim) + s * math.sin(aim)).normalized()
        root = at(.083, across, .001)
        knuckles.append(root - way * .004 + up * .0115)
        blobs.append((root - way * .006, r * 1.30))
        for j in range(17):
            t = j / 16
            curl = .0175 * math.sin(math.pi * min(1, t * 1.05)) * .55 - .010 * t * t                     # each a little bent
            fat = 1 + .10 * math.exp(-((t - .40) / .07) ** 2) + .06 * math.exp(-((t - .72) / .06) ** 2) - .26 * max(0, t - .8) / .2
            blobs.append((root + way * long * t + up * curl, r * fat * (1 - .14 * t)))
        bends += [(root + way * long * .40 + up * .0165, way), (root + way * long * .72 + up * .010, way)]
        nails.append((root + way * long * .95 + up * (-.0095 + r * .74), way))
    thumb = [at(.022, .030, -.002), at(.050, .050, -.004), at(.078, .062, -.004), at(.100, .066, -.003)]
    for a, b, ra, rb in ((thumb[0], thumb[1], .0150, .0118), (thumb[1], thumb[2], .0112, .0102), (thumb[2], thumb[3], .0104, .0080)):
        blobs += limb(a, b, ra, rb, 6)
    nails.append((thumb[3] + up * .0062, (thumb[3] - thumb[2]).normalized()))

    def dents(p, n):
        m = np.zeros_like(p)
        for q, way in bends:                                             # the creases over the finger joints
            d = p - np.array(q)
            m -= n * (.0009 * np.exp(-((d @ np.array(way)) / .0012) ** 2 - (np.linalg.norm(d, axis=1) / .0085) ** 4))[:, None]
        for a, b in zip(knuckles, knuckles[1:]):
            m -= n * (.0022 * np.exp(-((p - np.array((a + b) / 2)) ** 2).sum(1) / .0070 ** 2))[:, None]
        for q in knuckles:                                               # tendons
            d = p - np.array(q)
            along = -(d @ np.array(f))
            m += n * (.0010 * np.exp(-(d[:, 2] / .0034) ** 2) * (along > 0) * np.exp(-(along / .035) ** 2) * (n[:, 0] > .3))[:, None]
        for q, way in nails:
            d = p - np.array(q)
            r = np.sqrt((d @ np.array(way) / .0062) ** 2 + ((d - np.outer(d @ np.array(way), np.array(way)))[:, 2] / .0050) ** 2)
            m -= n * (.0009 * np.exp(-((r - 1) / .16) ** 2) * (np.linalg.norm(d, axis=1) < .011))[:, None]
        m += n * (.00028 * wander(p, 60))[:, None]
        return m
    obj = clay.faired(melted(blobs, .0021, 12, [dents]), 7600, lambda p: step(p[:, 1], WRIST.y - .01, WRIST.y + .03))

    bm = bmesh.new()                                                    # what the sleeve covers would only ever show by poking through it
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < SHOULDER.y + .06], context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()

    def paint(p, n):
        skin = np.tile(rgb(SKIN), (len(p), 1))
        def wash(colour, k):
            nonlocal skin
            skin = skin + (rgb(colour) - skin) * np.clip(k, 0, 1)[:, None]
        wash(DEEP, .22 * np.clip(wander(p, 30, 7) + .15, 0, 1))
        wash("#e8c2a8", .35 * np.clip(-n[:, 0], 0, 1))                   # the inside of an arm is paler
        wash(ROSY, .34 * np.exp(-((p - np.array(ELBOW + Vector((.035, 0, 0)))) ** 2).sum(1) / .03 ** 2))
        for q in knuckles + [b[0] for b in bends]:
            wash(ROSY, .40 * np.exp(-((p - np.array(q)) ** 2).sum(1) / .0085 ** 2))
        wash(ROSY, .30 * step(p[:, 1], WRIST.y + .125, WRIST.y + .165))
        vein = np.abs(p[:, 2] - WRIST.z - .010 * np.sin(p[:, 1] * 38) - .004)
        wash("#8d8f94", .16 * np.exp(-(vein / .0020) ** 2) * np.clip(n[:, 0], 0, 1) * step(p[:, 1], ELBOW.y + .08, ELBOW.y + .14))
        for q, way in nails:
            d = p - np.array(q)
            r = np.sqrt((d @ np.array(way) / .0062) ** 2 + ((d - np.outer(d @ np.array(way), np.array(way)))[:, 2] / .0050) ** 2)
            wash("#efcfc2", .85 * np.clip((1.05 - r) * 6, 0, 1) * (np.linalg.norm(d, axis=1) < .011) * (n[:, 0] > .2))
        return skin
    return [(obj, "skin", paint, arm_shares)]


def arm_shares(p):
    y, w = p[:, 1], np.zeros((len(p), len(JOINTS)))
    a, b, c = step(y, SHOULDER.y - .050, SHOULDER.y + .050), step(y, ELBOW.y - .042, ELBOW.y + .042), step(y, WRIST.y - .030, WRIST.y + .022)
    w[:, INDEX["chest"]], w[:, INDEX["upperArm"]], w[:, INDEX["foreArm"]], w[:, INDEX["hand"]] = 1 - a, a * (1 - b), a * b * (1 - c), a * b * c
    return w


# ------------------------------------------------------------------ the T-shirt
def shirt():
    V = lambda *a: Vector(a)
    blobs = [(V(-.045, 0, -.30 - .02 * i), (.096 - .0008 * i, .156 - .0012 * i, .060)) for i in range(8)] + [(V(-.050, 0, -.262), (.078, .150, .056))]
    for k in (-1, 1):
        blobs += limb(V(-.048, k * .050, -.212), V(-.042, k * .160, -.232), .050, .058, 9)
    for k in (-1, 1):
        blobs += [(V(-.030, k * .070, -.330), (.092, .085, .075))] + limb(V(-.044, k * .085, -.222), V(-.040, k * .150, -.235), .044, .056, 6)
    blobs += [(q, (.0600 + .004 * i / 9, .030, .0600 + .006 * i / 9)) for i, q in ((i, SHOULDER.lerp(SHOULDER + V(0, .150, 0), i / 9)) for i in range(10))]      # the sleeve of the arm that shows
    blobs += [(q, .058) for q in (V(-.045, -.175, -.262), V(-.050, -.198, -.300), V(-.050, -.205, -.345))]                                                      # and the other, down by their side
    pits = [np.array((-.020, .118, -.292)), np.array((-.020, -.125, -.300))]

    def folds(p, n):
        """Drawn from the armpits across the chest, and rucked where the sleeve hangs."""
        x, y, z = p.T
        m = .0022 * wander(p, 13, 3) + .0012 * wander(p, 31, 6)
        for pit, k in zip(pits, (1, -1)):
            d = p - pit
            r, a = np.linalg.norm(d, axis=1), np.arctan2(d[:, 2], -k * d[:, 1])
            m += .0036 * np.sin(a * 6 + 2.6 * wander(p, 14, 9) + r * 14) * np.exp(-((r - .085) / .050) ** 2)
        sleeve = step(y, .15, .20)
        m += sleeve * .0032 * np.sin((z - .55 * (y - .2)) * 95 + 5 * wander(p, 12, 1))
        m += .0034 * np.sin(z * 58 + 16 * y * y * 6 + 5 * wander(p, 7, 2)) * step(-z, .30, .36)
        return n * m[:, None]
    cloth = melted(blobs, .0042, 30, [folds])
    # Open at the neck and at the end of the sleeve: what is past those is cut away, and each edge gets its band.
    bm = bmesh.new()
    bm.from_mesh(cloth.data)
    neck, axis = V(-.036, 0, -.196), V(.30, 0, 1).normalized()
    def gone(q):
        d = q - neck
        return d.dot(axis) > -.040 and (d - axis * d.dot(axis)).length < .071 or q.y > SHOULDER.y + .138
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if gone(v.co)], context="VERTS")
    # Its edges, pulled on to clean rings.
    ring = lambda a: neck + axis * (-.010 * math.cos(a)) + V(0, 1, 0) * .076 * math.sin(a) + V(0, 1, 0).cross(axis) * .076 * math.cos(a)
    bm.to_mesh(cloth.data)
    bm.free()
    cloth = thinned(cloth, 6800)
    from mathutils.bvhtree import BVHTree
    p, _ = arrays(cloth.data)
    tree = BVHTree.FromPolygons([Vector(q) for q in p], [list(f.vertices) for f in cloth.data.polygons])

    def band(points, wide, thick, out):
        """A flat ribbed band sewn along an edge."""
        bm, rows, n = bmesh.new(), [], len(points)
        for i, q in enumerate(points):
            along = (points[(i + 1) % n] - points[i - 1]).normalized()
            up = out(q)
            up = (up - along * up.dot(along)).normalized()
            side = along.cross(up)
            rows.append([bm.verts.new(q + side * wide * math.cos(a) + up * thick * (math.sin(a) + (.16 if i % 2 else 0))) for a in (k * math.pi / 5 for k in range(10))])
        for i in range(n):
            for k in range(10):
                bm.faces.new((rows[i][k], rows[i][(k + 1) % 10], rows[(i + 1) % n][(k + 1) % 10], rows[(i + 1) % n][k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return made(bm)
    line = []
    for i in range(96):
        a = i * 2 * math.pi / 96
        q = ring(a)
        near, nn, *_ = tree.ray_cast(q + axis * .2, -axis)                # straight down on to the shirt, a little outside the hole
        if near is None:
            near, nn, *_ = tree.find_nearest(q)
        line.append(near + axis * .0012)
    for _ in range(6):
        line = [(line[i - 1] + line[i] * 2 + line[(i + 1) % len(line)]) / 4 for i in range(len(line))]
    collar = band(line, .0105, .0032, lambda q: (q - V(-.050, 0, -.30)).normalized())
    end = SHOULDER + V(0, .137, 0)
    cuff_line = []
    for i in range(72):
        a = i * 2 * math.pi / 72
        way = V(math.cos(a), 0, math.sin(a))
        hit, nn, *_ = tree.ray_cast(end - V(0, .004, 0) + way * .12, -way)
        cuff_line.append((hit if hit else end + way * .062) + V(0, .004, 0))
    for _ in range(4):
        cuff_line = [(cuff_line[i - 1] + cuff_line[i] * 2 + cuff_line[(i + 1) % 72]) / 4 for i in range(72)]
    cuff = band(cuff_line, .0085, .0022, lambda q: V(q.x - end.x, 0, q.z - end.z).normalized())

    def paint(p, n):
        k = .5 + .5 * wander(p, 26, 11)
        tone = rgb(TEE) * (.94 + .16 * k)[:, None]
        # A print across the chest, cracked by the wash: a sun with rays.
        d = np.hypot(p[:, 1], (p[:, 2] + .365))
        a = np.arctan2(p[:, 2] + .365, p[:, 1])
        ink = ((d < .028) | ((d > .036) & (d < .062) & (np.sin(a * 12) > .15))) & (p[:, 0] > .0)
        worn = step(wander(p, 130, 4) + .55 * wander(p, 60, 1), -.42, -.12)
        return tone + (rgb("#e0a35a") - tone) * (ink * worn * .85)[:, None]
    rib = lambda p, n: rgb(RIB) * (.92 + .18 * (.5 + .5 * wander(p, 60)))[:, None]

    def shares(p):
        w = arm_shares(p)
        w[:, INDEX["foreArm"]] = w[:, INDEX["hand"]] = 0
        k, q = step(p[:, 1], SHOULDER.y - .085, SHOULDER.y - .005), step(p[:, 1], SHOULDER.y + .005, SHOULDER.y + .085)
        k = k * np.maximum(step(p[:, 2], -.345, -.285), step(p[:, 1], SHOULDER.y + .02, SHOULDER.y + .06))     # the side of the chest stays where it is
        w[:, INDEX["chest"]], w[:, INDEX["shoulder"]], w[:, INDEX["upperArm"]] = 1 - k, k * (1 - q), k * q
        return w
    only = lambda j: lambda p: np.eye(len(JOINTS))[np.full(len(p), INDEX[j])]
    return [(cloth, "shirt", paint, shares), (collar, "shirt", rib, only("chest")), (cuff, "shirt", rib, only("upperArm"))]


# ------------------------------------------------------------------ all of them
def strands():
    """The picture of hair: four locks side by side, root at the top, each of many fine hairs that wander, cross and end where they like; and at its right edge a strip that is
    solid, for what is not a lock. How light each hair is, and whether there is one."""
    n, pick = STRANDS, np.random.default_rng(4)
    light, there = np.full((n, n), .55), np.zeros((n, n))
    y = np.arange(n) / n
    x = np.arange(n)[None, :] + .5
    for lock in range(4):
        middle, half = lock * 124 + 62, 56
        for hair in range(95):
            root = pick.uniform(-1, 1)
            ends = pick.uniform(.62, 1.0) * (1 - .30 * abs(root) ** 2)
            way = root * (1 - .42 * y ** 1.6) + .05 * np.sin(y * pick.uniform(2, 6) + pick.uniform(0, 6)) * y + pick.uniform(-.10, .10) * y ** 2
            thick = pick.uniform(1.3, 2.6) * np.clip((ends - y) / .22, 0, 1) ** .6
            cover = np.clip(thick[:, None] * .5 + .5 - np.abs(x - (middle + way * half)[:, None]), 0, 1) * (y < ends)[:, None]
            round_ = 1 - .35 * np.clip(np.abs(x - (middle + way * half)[:, None]) / 1.4, 0, 1)
            tone = pick.uniform(.52, 1.0)
            light = light * (1 - cover) + tone * round_ * cover
            there = np.maximum(there, cover)
    light[:, 498:], there[:, 498:] = .80, 1
    return light, there


def solid(p):
    """Where what is no lock lies on that picture."""
    return np.tile(((STRANDS - 7) / STRANDS, .5), (len(p), 1))


def places(mesh, p):
    if "Place" not in mesh.attributes:
        return solid(p)
    out = np.empty(len(p) * 3)
    mesh.attributes["Place"].data.foreach_get("vector", out)
    return out.reshape(-1, 3)[:, :2]


def facing(mesh, n):
    if "Soft" not in mesh.attributes:
        return n
    out = np.empty(len(n) * 3)
    mesh.attributes["Soft"].data.foreach_get("vector", out)
    return out.reshape(-1, 3)


def strand_picture(path, kind):
    light, there = strands()
    image = bpy.data.images.new("Strands", STRANDS, STRANDS, alpha=True)
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(np.dstack([light, light, light, there])[::-1].astype(np.float32).ravel())          # its first row is the lowest
    image.file_format, image.filepath_raw = kind, path
    image.save(quality=80)
    return image


def build():
    face = head()
    return face + hair(face[0][0]) + arm() + shirt()


ATLAS = {"head": (0, 0, 1024, 1024), "arm": (1024, 0, 640, 1024), "shirt": (1664, 0, 384, 700), "ear0": (1664, 700, 128, 128), "ear1": (1792, 700, 128, 128), "collar": (1664, 828, 384, 98), "cuff": (1664, 926, 384, 98)}
WIDE, HIGH = 2048, 1024
NAMES = ["head", "ear0", "ear1", None, None, None, "arm", "shirt", "collar", "cuff"]          # as build() gives them; the hair has no picture


def tone_of(paint, look, p, n, ao):
    tone = np.clip(paint(p, n), 0, 1)
    ao = np.clip(.40 + .60 * ao, 0, 1)
    if look == "hair":
        ao = .55 + .45 * ao
    warm = np.stack([ao ** .72, ao, ao ** 1.15], 1) if look == "skin" else ao[:, None]
    return np.clip(tone * warm, 0, 1)


def painted(parts):
    """Skin and shirt are unwrapped on to one picture, and that is painted dot by dot, from where each dot is on them. Hair keeps a colour for each corner."""
    dark = [np.clip(a / max(.01, np.quantile(a, .9)), 0, 1) for a in clay.shade([(o, l, q, None) for o, l, q, _ in parts])]
    page, uvs, corner = np.zeros((HIGH, WIDE, 3)), [], []
    have = np.zeros((HIGH, WIDE), bool)
    for (obj, look, paint, _), ao, name in zip(parts, dark, NAMES):
        p, n = arrays(obj.data)
        if not name:
            uvs.append(None)
            corner.append(tone_of(paint, look, p, n, ao))
            continue
        corner.append(np.ones((len(p), 3)))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        if not obj.data.uv_layers:
            obj.data.uv_layers.new(name="UVMap")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=.006, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        mesh = obj.data
        mesh.calc_loop_triangles()
        uv = np.empty(len(mesh.loops) * 2)
        mesh.uv_layers.active.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        x0, y0, w, h = ATLAS[name]
        uv = (uv - uv.min(0)) / (uv.max(0) - uv.min(0)).max() if name in ("head", "ear0", "ear1") else (uv - uv.min(0)) / (uv.max(0) - uv.min(0))
        px = np.stack([x0 + 3 + uv[:, 0] * (w - 6), y0 + 3 + uv[:, 1] * (h - 6)], 1)
        uvs.append(px / (WIDE, HIGH))
        tri, vert = np.empty(len(mesh.loop_triangles) * 3, int), np.empty(len(mesh.loop_triangles) * 3, int)
        mesh.loop_triangles.foreach_get("loops", tri)
        mesh.loop_triangles.foreach_get("vertices", vert)
        P, N, A, X, Y = [], [], [], [], []
        for ls, vs in zip(tri.reshape(-1, 3), vert.reshape(-1, 3)):
            a, b, c = px[ls]
            det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(det) < 1e-9:
                continue
            lx, hx, ly, hy = int(min(a[0], b[0], c[0]) - 1), int(max(a[0], b[0], c[0]) + 2), int(min(a[1], b[1], c[1]) - 1), int(max(a[1], b[1], c[1]) + 2)
            gx, gy = np.meshgrid(np.arange(lx, hx), np.arange(ly, hy))
            u = ((gx + .5 - a[0]) * (c[1] - a[1]) - (gy + .5 - a[1]) * (c[0] - a[0])) / det
            v = ((b[0] - a[0]) * (gy + .5 - a[1]) - (b[1] - a[1]) * (gx + .5 - a[0])) / det
            ok = (u > -.002) & (v > -.002) & (u + v < 1.002) & (gx >= 0) & (gx < WIDE) & (gy >= 0) & (gy < HIGH)
            if not ok.any():
                continue
            k = np.stack([1 - u[ok] - v[ok], u[ok], v[ok]], 1)
            P.append(k @ p[vs]); N.append(k @ n[vs]); A.append(k @ ao[vs]); X.append(gx[ok]); Y.append(gy[ok])
        P, N, A, X, Y = (np.concatenate(v) for v in (P, N, A, X, Y))
        page[Y, X] = tone_of(paint, look, P, N, A)
        have[Y, X] = True
    for _ in range(8):                                                   # colour runs on past each piece's edge, so that no seam shows
        near, count = np.zeros_like(page), np.zeros((HIGH, WIDE))
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            h2 = np.roll(have, (dy, dx), (0, 1))
            near += np.roll(page, (dy, dx), (0, 1)) * h2[:, :, None]
            count += h2
        new = ~have & (count > 0)
        page[new] = near[new] / count[new][:, None]
        have |= new
    page[~have] = rgb(SKIN)
    return page, uvs, corner


def picture(page, path, kind="PNG"):
    image = bpy.data.images.new("Sleeper", WIDE, HIGH, alpha=False)
    image.pixels.foreach_set(np.concatenate([page, np.ones((HIGH, WIDE, 1))], 2).astype(np.float32).ravel())
    image.file_format, image.filepath_raw = kind, path
    image.save(quality=86)
    return image


def save(path):
    parts = build()
    page, uvs, corner = painted(parts)
    picture(page, path.replace(".bin", ".webp"), "WEBP")
    strand_picture(path.replace("sleeper.bin", "hair.webp"), "WEBP")
    looks = {}
    for (obj, look, _, shares), uv, colour in zip(parts, uvs, corner):
        mesh = obj.data
        mesh.calc_loop_triangles()
        tri = np.empty(len(mesh.loop_triangles) * 3, int)
        mesh.loop_triangles.foreach_get("vertices", tri)
        p, n = arrays(mesh)
        w = shares(p)
        if uv is None:
            uv, n = places(mesh, p) * (1, -1) + (0, 1), facing(mesh, n)          # the game reads v upwards
        else:                                                            # a corner is kept once for each place it has on the picture
            loops = np.empty(len(mesh.loop_triangles) * 3, int)
            mesh.loop_triangles.foreach_get("loops", loops)
            keys = np.concatenate([tri[:, None], np.round(uv[loops] * 65535).astype(int)], 1)
            keys, tri = np.unique(keys, axis=0, return_inverse=True)
            tri = tri.ravel()
            p, n, colour, w, uv = p[keys[:, 0]], n[keys[:, 0]], colour[keys[:, 0]], w[keys[:, 0]], keys[:, 1:] / 65535
        looks.setdefault(look, []).append((lying(p), np.stack([-n[:, 2], n[:, 1], n[:, 0]], 1), colour, w, tri, uv))
    head_, blob = [], b""
    for look, list_ in looks.items():
        base, all_ = 0, [[] for _ in range(6)]
        for p, n, c, w, t, uv in list_:
            for box, v in zip(all_, (p, n, c, w, t + base, uv)):
                box.append(v)
            base += len(p)
        P, N, C, W, T, UV = (np.concatenate(v) for v in all_)
        order = np.argsort(-W, 1)[:, :4]
        four = np.take_along_axis(W, order, 1)
        four = np.where(four < .01, 0, four)
        four = np.round(four / four.sum(1, keepdims=True) * 255)
        four[:, 0] += 255 - four.sum(1)
        order = np.where(four > 0, order, 0)
        lo, size = P.min(0), (P.max(0) - P.min(0)).max()
        assert len(P) < 65536
        head_.append({"look": look, "corners": len(P), "indices": len(T), "low": [round(float(v), 6) for v in lo], "size": round(float(size), 6)})
        for c in (np.round((P - lo) / size * 65535).astype("<u2"), np.round(N * 127).astype("i1"), np.round(C * 255).astype("u1"), order.astype("u1"), four.astype("u1"), np.round(UV * 65535).astype("<u2"), T.astype("<u2")):
            c = c.tobytes()
            blob += c + b"\0" * (-len(c) % 4)
        print("SLEEPER", look, len(P), "corners", len(T) // 3, "triangles")
    at = lying(np.array([j[2] for j in JOINTS]))
    text = json.dumps({"joints": [[j[0], [round(float(v), 5) for v in q]] for j, q in zip(JOINTS, at)], "looks": head_}, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    open(path, "wb").write(struct.pack("<I", len(text)) + text + blob)
    print("SLEEPER", os.path.getsize(path), "bytes and", os.path.getsize(path.replace(".bin", ".webp")), "for its picture")


def look_at(path, view):
    parts = build()
    scene = bpy.context.scene
    page, uvs, corner = painted(parts)
    image = picture(page, "/tmp/sleeper-page.png")
    for (obj, look, *_), uv, colour in zip(parts, uvs, corner):
        p, _ = arrays(obj.data)
        obj.data.vertices.foreach_set("co", lying(p).ravel())
        mat = bpy.data.materials.new(look)
        mat.use_nodes = True
        b = mat.node_tree.nodes["Principled BSDF"]
        if uv is None:
            attr = obj.data.color_attributes.new("Tint", "FLOAT_COLOR", "POINT")
            attr.data.foreach_set("color", np.concatenate([linear(colour), np.ones((len(p), 1))], 1).astype(np.float32).ravel())
            t = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            t.layer_name = "Tint"
            uv_ = places(obj.data, p) * (1, -1) + (0, 1)
            tri = np.empty(len(obj.data.loops), int)
            obj.data.loops.foreach_get("vertex_index", tri)
            obj.data.uv_layers.new(name="UVMap").data.foreach_set("uv", uv_[tri].astype(np.float32).ravel())
            hairs, times = mat.node_tree.nodes.new("ShaderNodeTexImage"), mat.node_tree.nodes.new("ShaderNodeMix")
            hairs.image = strand_picture("/tmp/strands.png", "PNG")
            times.data_type, times.blend_type, times.inputs["Factor"].default_value = "RGBA", "MULTIPLY", 1
            mat.node_tree.links.new(t.outputs["Color"], times.inputs[6])
            mat.node_tree.links.new(hairs.outputs["Color"], times.inputs[7])
            cut = mat.node_tree.nodes.new("ShaderNodeMath")
            cut.operation, cut.inputs[1].default_value = "GREATER_THAN", .4
            mat.node_tree.links.new(hairs.outputs["Alpha"], cut.inputs[0])
            mat.node_tree.links.new(cut.outputs[0], b.inputs["Alpha"])
        else:
            obj.data.uv_layers.active.data.foreach_set("uv", uv.astype(np.float32).ravel())
            t = mat.node_tree.nodes.new("ShaderNodeTexImage")
            t.image = image
        mat.node_tree.links.new(times.outputs[2] if uv is None else t.outputs["Color"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = {"skin": .5, "hair": .62, "shirt": .9}[look]
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        for f in obj.data.polygons:
            f.use_smooth = True
    bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, .03))
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    b = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    b.inputs[0].default_value, b.inputs[1].default_value = (.62, .66, .8, 1), .6
    sun = bpy.data.lights.new("s", "SUN")
    sun.energy, sun.color, sun.angle = 3.2, (1, .88, .72), .05
    so = bpy.data.objects.new("s", sun)
    so.rotation_mode = "QUATERNION"
    so.rotation_quaternion = Vector((-.74, .25, .62)).to_track_quat("Z", "Y")
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    aim, back, cam.ortho_scale = {"face": (Vector((.02, 0, .12)), Vector((.25, .25, .94)), .36), "top": (Vector((.13, .28, .05)), Vector((.24, .24, .94)), 1.05), "arm": (Vector((.23, .72, .05)), Vector((.24, .24, .94)), .42), "side": (Vector((0, 0, .1)), Vector((.2, .95, .25)), .4)}[view]
    eye = bpy.data.objects.new("c", cam)
    eye.location = aim + back.normalized() * 4
    eye.rotation_mode = "QUATERNION"
    eye.rotation_quaternion = back.to_track_quat("Z", "Y")
    if view != "arm":
        eye.rotation_quaternion = eye.rotation_quaternion @ Matrix.Rotation(0, 3, "Z").to_quaternion()
    for o in (so, eye):
        scene.collection.objects.link(o)
    scene.camera = eye
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.filepath = "CYCLES", 1000, 800, path
    scene.cycles.samples, scene.cycles.use_denoising = 32, True
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "--look" in ARGS:
        i = ARGS.index("--look")
        for view in (ARGS[i + 2:] or ["face"])[:1]:
            look_at(ARGS[i + 1], view)
    else:
        save(OUT)
