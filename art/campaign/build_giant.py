"""The Bedroom's sleeper once they are up: the head, hair and arm that art/bedroom/sleeper_body.py sculpts, the arm a second time the other way round, a whole
T-shirt, pyjama trousers and socks. Written in the same form, with joints for all of them; src/campaign/giant-view.ts bends it.

Standing, facing +x, their left at +y and the middle of the head at the origin. Metres.

    Blender -b --python art/campaign/build_giant.py                writes src/assets/campaign/giant.bin and giant.webp
    ... -- --look out.png [front|back|side]                         only a picture of them"""
import math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "bedroom"), os.path.join(HERE, "..", "nursery")]
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import sleeper_body as body
from sleeper_body import SHOULDER, ELBOW, WRIST, step
from baby import arrays, limb, made, melted, rgb, thinned, wander

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.join(HERE, "..", "..", "src", "assets", "campaign", "giant.bin")
V = lambda *a: Vector(a)
other = lambda q: V(q.x, -q.y, q.z)
HIP, KNEE, ANKLE = V(-.050, .088, -.760), V(-.036, .100, -1.140), V(-.056, .104, -1.510)
KNUCKLES = WRIST + V(0, .083, 0)
SOLE, HEM, WAIST = -1.585, -.735, V(-.050, 0, -.640)
body.JOINTS = [("chest", None, V(-.04, 0, -.33)), ("head", "chest", V(-.030, 0, -.105)), ("upperArm", "chest", SHOULDER), ("foreArm", "upperArm", ELBOW), ("hand", "foreArm", WRIST), ("shoulder", "chest", SHOULDER),
               ("fingers", "hand", KNUCKLES), ("upperArmR", "chest", other(SHOULDER)), ("foreArmR", "upperArmR", other(ELBOW)), ("handR", "foreArmR", other(WRIST)), ("shoulderR", "chest", other(SHOULDER)), ("fingersR", "handR", other(KNUCKLES)),
               ("pelvis", "chest", V(-.050, 0, -.760)), ("thigh", "pelvis", HIP), ("shin", "thigh", KNEE), ("foot", "shin", ANKLE), ("thighR", "pelvis", other(HIP)), ("shinR", "thighR", other(KNEE)), ("footR", "shinR", other(ANKLE))]
body.INDEX = I = {j[0]: i for i, j in enumerate(body.JOINTS)}
ARM = ["upperArm", "foreArm", "hand", "shoulder", "fingers"]


def mirrored(obj):
    copy = bpy.data.objects.new(obj.name + " R", obj.data.copy())
    bpy.context.scene.collection.objects.link(copy)
    bm = bmesh.new()
    bm.from_mesh(copy.data)
    for v in bm.verts:
        v.co.y = -v.co.y
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(copy.data)
    bm.free()
    return copy


def swapped(w):
    """The shares of what lies the other way round."""
    out = w.copy()
    for name in ARM:
        out[:, I[name + "R"]], out[:, I[name]] = w[:, I[name]], w[:, I[name + "R"]]
    return out


flip = lambda p: p * (1, -1, 1)


def arm_shares(p):
    w = body.arm_shares(p)
    k = step(p[:, 1], KNUCKLES.y - .014, KNUCKLES.y + .014) * step(-p[:, 2], -WRIST.z - .20, -WRIST.z - .10)
    thumb = step(-p[:, 2], -WRIST.z + .036, -WRIST.z + .046)                                       # the thumb goes with the palm
    k = k * (1 - thumb)
    w[:, I["fingers"]] = w[:, I["hand"]] * k
    w[:, I["hand"]] *= 1 - k
    return w


def cut(obj, gone):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if gone(v.co)], context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def band(cloth, points, wide, thick, out):
    """A flat band sewn along an edge."""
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


def tree_of(obj):
    p, _ = arrays(obj.data)
    return BVHTree.FromPolygons([Vector(q) for q in p], [list(f.vertices) for f in obj.data.polygons])


def eased(line, times=5):
    for _ in range(times):
        line = [(line[i - 1] + line[i] * 2 + line[(i + 1) % len(line)]) / 4 for i in range(len(line))]
    return line


def round_edge(tree, middle, u, v, far, n=72, lift=.0012):
    """The cloth's edge, found from outside all the way round `middle`."""
    line = []
    for i in range(n):
        a = i * 2 * math.pi / n
        way = u * math.cos(a) + v * math.sin(a)
        hit = tree.ray_cast(middle + way * far, -way)[0]
        line.append((hit or middle + way * far * .6) + way * lift)
    return eased(line)


def opening(cloth, near):
    """The edge of the hole in the cloth nearest to a spot, made even: all the way round, in order."""
    bm = bmesh.new()
    bm.from_mesh(cloth.data)
    left, loops = {e for e in bm.edges if e.is_boundary}, []
    while left:
        e = left.pop()
        loop = [e.verts[0], e.verts[1]]
        while True:
            on = next((x for x in loop[-1].link_edges if x in left), None)
            if on is None:
                break
            left.discard(on)
            loop.append(on.other_vert(loop[-1]))
        loops.append(loop[:-1] if loop[0] is loop[-1] else loop)
    around = [q for q in loops if len(q) > 40]
    hole = min(around, key=lambda q: (sum((v.co for v in q), V(0, 0, 0)) / len(q) - near).length)
    line = eased([v.co.copy() for v in hole], 60)
    for v, q in zip(hole, line):
        v.co = q
    rim = [v.index for v in hole]
    bm.to_mesh(cloth.data)
    bm.free()
    # As many places as a band needs, evenly far apart.
    long = [0]
    for a, b in zip(line, line[1:] + line[:1]):
        long.append(long[-1] + (b - a).length)
    out = []
    for i in range(96):
        t = i / 96 * long[-1]
        k = max(j for j in range(len(line)) if long[j] <= t)
        out.append(line[k].lerp(line[(k + 1) % len(line)], (t - long[k]) / max(1e-9, long[k + 1] - long[k])))
    return eased(out, 4), rim


# ------------------------------------------------------------------ the T-shirt
def shirt(skull):
    skin = tree_of(skull)
    blobs = [(V(-.045, 0, -.30 - .02 * i), (.098 - .0008 * i, .158 - .0012 * i, .060)) for i in range(8)] + [(V(-.050, 0, -.262), (.078, .150, .056))]
    blobs += [(V(-.047, 0, -.46 - .03 * i), (.100 + .0034 * i, .151 + .0046 * i, .060)) for i in range(11)]                  # and hanging loose down over the hips
    for k in (-1, 1):
        blobs += limb(V(-.048, k * .050, -.212), V(-.042, k * .160, -.232), .050, .058, 9)
        blobs += [(V(-.030, k * .070, -.330), (.092, .085, .075))] + limb(V(-.044, k * .085, -.222), V(-.040, k * .150, -.235), .044, .056, 6)
        blobs += [(V(q.x, k * q.y, q.z), (.0600 + .004 * i / 9, .030, .0600 + .006 * i / 9)) for i, q in ((i, SHOULDER.lerp(SHOULDER + V(0, .150, 0), i / 9)) for i in range(10))]

    def folds(p, n):
        x, y, z = p.T
        a = np.abs(y)
        m = .0022 * wander(p, 13, 3) + .0012 * wander(p, 31, 6)
        for k in (-1, 1):
            d = p - np.array((-.020, k * .118, -.292))
            r, t = np.linalg.norm(d, axis=1), np.arctan2(d[:, 2], -k * d[:, 1])
            m += .0036 * np.sin(t * 6 + 2.6 * wander(p, 14, 9) + r * 14) * np.exp(-((r - .085) / .050) ** 2)
        m += step(a, .15, .20) * .0032 * np.sin((z - .55 * (a - .2)) * 95 + 5 * wander(p, 12, 1))
        # Long soft folds down it, deeper towards the hem; and it bags a little over the waist.
        around = np.arctan2(y, x + .047)
        m += .0075 * np.sin(around * 7 + 2.2 * wander(p, 5, 8) + z * 5) * step(-z, .46, .74)
        m += .0042 * np.sin(z * 46 + 4 * wander(p, 8, 2) + 2 * around) * step(-z, .36, .46) * (1 - step(-z, .60, .70))
        return n * m[:, None]
    neck, axis = V(-.036, 0, -.196), V(.30, 0, 1).normalized()

    def gone(q):
        d = q - neck
        return d.dot(axis) > np.interp(q.x, (-.085, -.045), (.030, -.040)) and (d - axis * d.dot(axis)).length < .071 or abs(q.y) > SHOULDER.y + .138 or q.z < HEM
    cloth = thinned(cut(melted(blobs, .0044, 30, [folds]), gone), 9000)
    tree = tree_of(cloth)
    line = []
    places, rim = opening(cloth, neck)
    for q in places:                                        # on their skin and never in it
        q = q + (q - V(-.045, 0, -.27)).normalized() * .002
        near, out, *_ = skin.find_nearest(q)
        line.append(near + out * .0055 if (q - near).dot(out) < .0055 and (q - near).length < .06 else q)
    line = eased(line, 14)
    for i in rim:                                                         # and the cloth comes up to it
        v = cloth.data.vertices[i]
        v.co = min(line, key=lambda q: (q - v.co).length)
    near_rim = set(rim)
    for _ in range(3):                                                    # what is next to that comes some of the way, so that it does not crease
        beside = {}
        for e in cloth.data.edges:
            a, b = e.vertices
            for i, j in ((a, b), (b, a)):
                if j in near_rim and i not in near_rim:
                    beside.setdefault(i, []).append(j)
        for i, js in beside.items():
            v = cloth.data.vertices[i]
            mid = sum((cloth.data.vertices[j].co for j in js), V(0, 0, 0)) / len(js)
            on, out, *_ = skin.find_nearest(v.co)
            if (v.co - on).dot(out) < .004 and (v.co - on).length < .05:
                v.co = on + out * .004
        near_rim |= set(beside)
    collar = band(cloth, line, .0105, .0034, lambda q: skin.find_nearest(q)[1] if q.x < -.03 else (q - V(-.050, 0, -.30)).normalized())
    cuffs = []
    for k in (1, -1):
        end = V(SHOULDER.x, k * (SHOULDER.y + .134), SHOULDER.z)
        cuffs.append(band(cloth, round_edge(tree, end, V(1, 0, 0), V(0, 0, 1), .12), .0085, .0022, lambda q, end=end: V(q.x - end.x, 0, q.z - end.z).normalized()))
    low = V(-.047, 0, HEM + .006)
    hem = band(cloth, round_edge(tree, low, V(1, 0, 0), V(0, 1, 0), .30, 110, .0006), .0080, .0018, lambda q: V(q.x - low.x, q.y, 0).normalized())

    def paint(p, n):
        k = .5 + .5 * wander(p, 26, 11)
        tone = rgb(body.TEE) * (.94 + .16 * k)[:, None]
        d, a = np.hypot(p[:, 1], p[:, 2] + .365), np.arctan2(p[:, 2] + .365, p[:, 1])
        ink = ((d < .028) | ((d > .036) & (d < .062) & (np.sin(a * 12) > .15))) & (p[:, 0] > 0)
        worn = step(wander(p, 130, 4) + .55 * wander(p, 60, 1), -.42, -.12)
        return tone + (rgb("#e0a35a") - tone) * (ink * worn * .85)[:, None]
    rib = lambda p, n: rgb(body.RIB) * (.92 + .18 * (.5 + .5 * wander(p, 60)))[:, None]

    def shares(p):
        w = np.zeros((len(p), len(body.JOINTS)))
        for k, end in ((1, ""), (-1, "R")):
            y = p[:, 1] * k
            a, q = step(y, SHOULDER.y - .085, SHOULDER.y - .005), step(y, SHOULDER.y + .005, SHOULDER.y + .085)
            a = a * np.maximum(step(p[:, 2], -.345, -.285), step(y, SHOULDER.y + .02, SHOULDER.y + .06))
            w[:, I["shoulder" + end]], w[:, I["upperArm" + end]] = a * (1 - q), a * q
        rest = 1 - w.sum(1)
        low = step(-p[:, 2], .42, .70)
        # The front and back of it swing a little with each thigh.
        swing = .35 * step(-p[:, 2], .64, .76)
        left = step(p[:, 1], -.06, .06)
        w[:, I["chest"]] = rest * (1 - low)
        w[:, I["pelvis"]] = rest * low * (1 - swing)
        w[:, I["thigh"]], w[:, I["thighR"]] = rest * low * swing * left, rest * low * swing * (1 - left)
        return w
    only = lambda j: lambda p: np.eye(len(body.JOINTS))[np.full(len(p), I[j])]
    return [(cloth, "shirt", paint, shares), (collar, "shirt", rib, only("chest")), (cuffs[0], "shirt", rib, only("upperArm")), (cuffs[1], "shirt", rib, only("upperArmR")), (hem, "shirt", rib, shares)]


# ------------------------------------------------------------------ pyjama trousers, and socks
def leg_shares(p):
    w = np.zeros((len(p), len(body.JOINTS)))
    left, z = step(p[:, 1], -.022, .022), -p[:, 2]
    a, b, c = step(z, .72, .86), step(z, -KNEE.z - .060, -KNEE.z + .060), step(z, -ANKLE.z - .022, -ANKLE.z + .022)
    for k, end in ((left, ""), (1 - left, "R")):
        w[:, I["thigh" + end]], w[:, I["shin" + end]], w[:, I["foot" + end]] = k * a * (1 - b), k * a * b * (1 - c), k * a * b * c
    w[:, I["pelvis"]] = 1 - a
    return w


def trousers():
    blobs = [(V(-.050, 0, -.640 - .02 * i), (.090 + .0022 * i, .134 + .003 * i, .045)) for i in range(7)] + [(V(-.075, k * .055, -.780), (.082, .082, .080)) for k in (-1, 1)]
    for k in (1, -1):
        at = lambda q: V(q.x, k * q.y, q.z)
        blobs += limb(at(HIP), at(KNEE), .092, .073, 16) + limb(at(KNEE), at(ANKLE) + V(0, 0, -.01), .073, .070, 16)

    def folds(p, n):
        x, y, z = p.T
        m = .0030 * wander(p, 9, 3) + .0014 * wander(p, 26, 6)
        side = np.where(y > 0, 1, -1)
        around = np.arctan2(np.abs(y) - .1, x + .045)
        m += .0052 * np.sin(z * 40 + 3 * np.sin(around + side) + 4 * wander(p, 6, 2)) * np.exp(-((z - KNEE.z) / .085) ** 2)       # rucked behind the knees
        m += .0068 * np.sin(z * 62 + 2.4 * np.sin(around * 2 + side) + 3 * wander(p, 7, 5)) * step(-z, 1.34, 1.47)                   # and in a heap over the feet
        m += .0050 * np.sin(around * 3 + 2 * wander(p, 5, 4) + z * 7) * step(-z, .84, .96)
        d = np.hypot(y / .05, (z + .84) / .06)
        m += .0045 * np.sin(np.arctan2(z + .84, np.abs(y) + .01) * 7) * np.exp(-((d - 1.6) / .9) ** 2)
        return n * m[:, None]
    end = ANKLE.z - .024
    cloth = thinned(cut(melted(blobs, .0046, 26, [folds]), lambda q: q.z < end or q.z > -.690), 9000)
    tree, cuffs = tree_of(cloth), []
    for k in (1, -1):
        mid = V(ANKLE.x, k * ANKLE.y, end + .005)
        line = []
        for i in range(64):
            a = i * 2 * math.pi / 64
            way = V(math.cos(a), math.sin(a), 0)
            hit = tree.ray_cast(mid, way)[0]
            line.append((hit or mid + way * .07) + way * .001)
        cuffs.append(band(cloth, eased(line, 4), .0110, .0028, lambda q, mid=mid: V(q.x - mid.x, q.y - mid.y, 0).normalized()))

    def paint(p, n):
        """A check: wide bands both ways, with a thin light line through them."""
        x, y, z = p.T
        around = np.where(np.abs(n[:, 0]) > .55, np.abs(y) - .10, x + .045)
        wave = lambda v, wide: np.abs(((v / wide) % 1) - .5) * 2
        tone = np.tile(rgb("#54719c"), (len(p), 1))
        for v in (z, around):
            broad, thin = np.clip((wave(v, .068) - .52) * 14, 0, 1), np.clip((wave(v + .017, .068) - .90) * 30, 0, 1)
            tone = tone * (1 - .42 * broad[:, None])
            tone = tone + (rgb("#e8dfc9") - tone) * (.72 * thin)[:, None]
        return tone * (.92 + .16 * (.5 + .5 * wander(p, 24, 5)))[:, None]
    plain = lambda p, n: np.tile(rgb("#3d5378"), (len(p), 1)) * (.92 + .16 * (.5 + .5 * wander(p, 60)))[:, None]
    return [(cloth, "shirt", paint, leg_shares)] + [(c, "shirt", plain, leg_shares) for c in cuffs]


def sock():
    a = ANKLE
    blobs = limb(a + V(0, 0, .10), a + V(-.002, 0, -.01), .044, .040, 8) + limb(a + V(-.002, 0, -.01), a + V(-.018, 0, -.036), .040, .035, 5)
    for i in range(18):                                                  # along the foot: heel, arch, ball, toes
        t = i / 17
        r = np.interp(t, [0, .25, .5, .75, 1], [.034, .035, .036, .034, .022])
        wide = np.interp(t, [0, .25, .5, .75, 1], [.033, .035, .041, .049, .040])
        blobs.append((V(a.x - .030 + .205 * t, a.y + .010 * math.sin(math.pi * t) * 0 + .006 * t, SOLE + r * .92), (.034, wide, r)))

    def folds(p, n):
        m = .0012 * wander(p, 40, 2) + .0026 * np.sin(p[:, 2] * 190 + 3 * wander(p, 20, 1)) * np.exp(-((p[:, 2] - a.z + .005) / .030) ** 2)
        return n * m[:, None]
    foot = thinned(cut(melted(blobs, .0032, 18, [folds]), lambda q: q.z > a.z + .085), 3000)

    def paint(p, n):
        x, z = p[:, 0], p[:, 2]
        tone = np.tile(rgb("#e9e4d8"), (len(p), 1))
        end = np.clip((x - a.x - .118) * 160, 0, 1) + np.clip((a.x - .016 - x) * 160, 0, 1) * (z < a.z - .015)
        tone = tone + (rgb("#c8583f") - tone) * np.clip(end, 0, 1)[:, None]
        grey = step(-n[:, 2], .4, .9) * (.35 + .3 * wander(p, 30, 3))      # trodden about in all day
        return tone * (1 - .35 * np.clip(grey, 0, 1))[:, None] * (.95 + .10 * np.sin(p[:, 1] * 900))[:, None]
    return foot, paint


def awake(face):
    """The lids are cut open, and there are eyes behind them."""
    skull, eyes = face[0][0], []
    _, y, z = body.EYE
    cut(skull, lambda q: q.x > .045 and ((abs(q.y) - y) / .0104) ** 2 + ((q.z - z + .0012) / (.0062 if q.z > z - .0012 else .0050)) ** 2 < 1)
    for k in (-1, 1):
        middle = V(body.EYE[0] - .0008, k * y, z - .0010)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=body.EYE_R * .97, location=middle)
        ball = bpy.context.object
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

        def paint(p, n, middle=middle):
            r = np.hypot(p[:, 1] - middle.y, p[:, 2] - middle.z)
            tone = np.tile(rgb("#f2ede6"), (len(p), 1))
            for far, colour in ((.0060, "#2c4a55"), (.0053, "#5d93a3"), (.0026, "#0d0f12")):
                tone[(r < far) & (p[:, 0] > middle.x)] = rgb(colour)
            return tone
        eyes.append((ball, "skin", paint, face[0][3]))
    return eyes


def build():
    face = body.head()
    eyes = awake(face)
    [(left, look, skin, _)] = body.arm()
    foot, wool = sock()
    out = lambda paint: lambda p, n: paint(flip(p), flip(n))
    locks = body.hair(face[0][0])
    cut(face[0][0], lambda q: q.x < -.050 and q.z < -.222)                # their back would only come through the cloth
    parts = face + locks + [(left, look, skin, arm_shares), (mirrored(left), look, out(skin), lambda p: swapped(arm_shares(flip(p))))] + shirt(face[0][0]) + trousers()
    return parts + eyes + [(foot, "shirt", wool, leg_shares), (mirrored(foot), "shirt", out(wool), leg_shares)]


body.build = build
body.WIDE, body.HIGH = 2048, 2048
body.NAMES = ["head", "ear0", "ear1", None, None, None, "arm", "armR", "shirt", "collar", "cuff", "cuffR", "hem", "trousers", "end", "endR", "eye0", "eye1", "sock", "sockR"]
body.ATLAS = {"head": (0, 0, 768, 768), "ear0": (768, 0, 96, 96), "ear1": (768, 96, 96, 96), "collar": (768, 192, 256, 64), "cuff": (768, 256, 256, 64), "cuffR": (768, 320, 256, 64), "hem": (768, 384, 256, 64), "end": (768, 448, 256, 64), "endR": (768, 512, 256, 64),
              "eye0": (864, 0, 160, 96), "eye1": (864, 96, 160, 96), "arm": (0, 768, 512, 640), "armR": (512, 768, 512, 640), "sock": (0, 1408, 512, 640), "sockR": (512, 1408, 512, 640), "shirt": (1024, 0, 1024, 960), "trousers": (1024, 960, 1024, 1088)}


def look_at(path, view):
    parts = build()
    page, uvs, corner = body.painted(parts)
    image = body.picture(page, os.path.join(os.path.dirname(path), "giant-page.png"))
    for (obj, look, *_), uv, colour in zip(parts, uvs, corner):
        mat = bpy.data.materials.new(look)
        mat.use_nodes = True
        b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        if uv is None:
            b.inputs["Base Color"].default_value = (.12, .06, .03, 1)
        else:
            obj.data.uv_layers.active.data.foreach_set("uv", uv.astype(np.float32).ravel())
            t = mat.node_tree.nodes.new("ShaderNodeTexImage")
            t.image = image
            mat.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = .8
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        for f in obj.data.polygons:
            f.use_smooth = True
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    b = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    b.inputs[0].default_value, b.inputs[1].default_value = (.62, .66, .8, 1), .6
    way = {"front": V(1, .35, .25), "back": V(-1, .4, .4), "side": V(.1, 1, .1), "feet": V(1, .6, .5), "face": V(1, .3, .15), "nape": V(-1, .3, 1)}[view]
    sun = bpy.data.lights.new("s", "SUN")
    sun.energy, sun.angle = 3.2, .05
    so = bpy.data.objects.new("s", sun)
    so.rotation_mode = "QUATERNION"
    so.rotation_quaternion = (way + V(0, -.8, .8)).to_track_quat("Z", "Y")
    cam = bpy.data.cameras.new("c")
    cam.type, cam.ortho_scale = "ORTHO", .6 if view == "feet" else .55 if view in ("face", "nape") else 1.9
    eye = bpy.data.objects.new("c", cam)
    eye.location = V(0, 0, -1.40 if view == "feet" else -.1 if view in ("face", "nape") else -.74) + way.normalized() * 4
    eye.rotation_mode = "QUATERNION"
    eye.rotation_quaternion = way.to_track_quat("Z", "Y")
    for o in (so, eye):
        scene.collection.objects.link(o)
    scene.camera = eye
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.filepath = "CYCLES", 900, 900, path
    scene.cycles.samples, scene.cycles.use_denoising = 16, True
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "--look" in ARGS:
        i = ARGS.index("--look")
        look_at(ARGS[i + 1], (ARGS[i + 2:] or ["front"])[0])
    else:
        body.strand_picture = lambda *_: None                              # the hair's is the Bedroom's own
        body.save(OUT)
