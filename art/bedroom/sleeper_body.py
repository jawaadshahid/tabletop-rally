"""Makes the first sleeper.blend: a teenager's head (sleeper_head.py), one whole arm, and a T-shirt, sculpted in the way of the Nursery's baby (art/nursery/baby.py, whose
clay tools these are), unwrapped, painted and hung on the joints that src/bedroom/sleeper-model.ts bends.

This is only the start. sleeper.blend is the one to edit, by hand, and export_sleeper.py takes it into the game. So this will not write over a sleeper.blend that is there,
unless it is told --fresh, which throws away whatever was done to it by hand.

They stand, facing +x, with their left at +y and the middle of their head at the origin, their left arm straight out. Metres.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/bedroom/sleeper_body.py -- --fresh"""
import json, math, os, random, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
sys.path[:0] = [HERE, os.path.join(HERE, "..", "nursery")]
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, kdtree
import baby as clay
import sleeper_head
from baby import arrays, bell, limb, linear, made, melted, rgb, settle, thinned, wander

OUT = os.path.join(HERE, "sleeper.blend")
SKIN, ROSY, LIP, DEEP = "#d2a68b", "#c4806d", "#ac675d", "#9d6d58"
HAIR, HAIR_LIGHT, HAIR_DARK = "#5f432d", "#a37e55", "#2b1d13"
STRANDS = 512                                                          # the picture of locks of hair, which every ribbon of it wears: this many dots each way
TEE, RIB = "#4c505a", "#3c4049"
# The joints, standing: name, the one it hangs from, and where it is. sleeper.ts has the same numbers, for the arm that reaches for the phone.
SHOULDER, ELBOW, WRIST = Vector((-.040, .168, -.232)), Vector((-.040, .452, -.232)), Vector((-.036, .702, -.232))
JOINTS = [("chest", None, Vector((-.04, 0, -.33))), ("head", "chest", Vector((-.030, 0, -.105))), ("upperArm", "chest", SHOULDER), ("foreArm", "upperArm", ELBOW), ("hand", "foreArm", WRIST), ("shoulder", "chest", SHOULDER)]          # the last turns half as far as the arm does, so that a sleeve does not fold up on itself
INDEX = {j[0]: i for i, j in enumerate(JOINTS)}


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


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
    neck, axis = V(-.036, 0, -.196), V(.30, 0, 1).normalized()
    ring = lambda a: neck + axis * (-.010 * math.cos(a)) + V(0, 1, 0) * .076 * math.sin(a) + V(0, 1, 0).cross(axis) * .076 * math.cos(a)
    for i in range(25):                                                   # cloth up to the collar behind the neck, and down the back from there
        a = math.radians(90 + 180 * i / 24)
        out = (ring(a) - neck).normalized()
        blobs += limb(ring(a) + out * .001 - axis * .024, V(-.078, ring(a).y * 1.4, -.300), .0190, .052, 8)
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
    def gone(q):
        d = q - neck
        return d.dot(axis) > -.040 and (d - axis * d.dot(axis)).length < .071 or q.y > SHOULDER.y + .138
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if gone(v.co)], context="VERTS")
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
        line.append(near + axis * .0030)
    for _ in range(16):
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


def picture(name, dots):
    """Kept inside the .blend, where it can be painted on."""
    image = bpy.data.images.new(name, dots.shape[1], dots.shape[0], alpha=dots.shape[2] == 4)
    image.alpha_mode = "CHANNEL_PACKED"
    if dots.shape[2] == 3:
        dots = np.dstack([dots, np.ones(dots.shape[:2])])
    image.pixels.foreach_set(dots.astype(np.float32).ravel())
    image.pack()
    return image


def build():
    face, source = sleeper_head.head(SKIN, ROSY, LIP, HAIR, len(JOINTS), INDEX)
    return face + sleeper_head.hair(face[0][0], source, (HAIR, HAIR_LIGHT, HAIR_DARK), STRANDS, len(JOINTS), INDEX) + arm() + shirt()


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


TITLES = ["Head", "Ear right", "Ear left", "Scalp", "Hair", "Lashes", "Arm", "Shirt", "Collar", "Cuff"]


def sliders(obj):
    """Shape keys on the head: each from -1 to 1, all at 0. The exporter writes the face as the sliders leave it."""
    p, n = arrays(obj.data)
    x, y, z = sleeper_head.small(p).T
    front, side = step(x, .0, .04), np.sign(y)
    M = sleeper_head.MOUTH
    below = step(-z, -M - .0010, -M + .0010)
    def key(name, move):
        k = obj.shape_key_add(name=name, from_mix=False)
        k.slider_min, k.slider_max, k.value = -1, 1, 0
        k.data.foreach_set("co", (p + move).astype(np.float32).ravel())
    way = lambda a, b, c: np.stack([np.broadcast_to(v, x.shape) for v in (a, b, c)], 1)
    obj.shape_key_add(name="Basis", from_mix=False)
    jaw = front * below * np.exp(-(y / .040) ** 4) * step(z, -.112, -.085)
    key("Mouth open", way(-.0010 * jaw, 0, -.0055 * jaw * np.exp(-(y / .024) ** 2)))
    corner = np.exp(-((np.abs(y) - .021) / .012) ** 2 - ((z - M) / .013) ** 2) * front
    key("Smile", way(-.0012 * corner, side * .0020 * corner, .0034 * corner))
    lip = np.exp(-(y / .022) ** 4 - ((z - M) / .011) ** 2) * front
    key("Lips fuller", way(.0022 * lip, 0, 0))
    nose = np.exp(-(y / .017) ** 4 - ((z + .024) / .018) ** 2) * front
    key("Nose bigger", way(.0045 * nose, y * .22 * nose, 0))
    cheek = np.exp(-((np.abs(y) - .045) / .020) ** 2 - ((z + .032) / .024) ** 2) * front
    key("Cheeks fuller", way(.0025 * cheek, side * .0030 * cheek, 0))
    low = np.exp(-((z + .070) / .026) ** 2) * step(x, -.01, .02)
    key("Jaw wider", way(0, y * .09 * low, 0))
    chin = np.exp(-(y / .022) ** 2 - ((z + .084) / .016) ** 2) * front
    key("Chin longer", way(.0016 * chin, 0, -.0050 * chin))


def skeleton(objects):
    """The game's six joints, to try how he bends. Posing is only for looking: the exporter writes him as he stands at rest, and the joints themselves are the game's."""
    data = bpy.data.armatures.new("Joints")
    rig = bpy.data.objects.new("Joints", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    ends = {"chest": Vector((-.04, 0, -.20)), "head": Vector((-.03, 0, .06)), "upperArm": ELBOW, "foreArm": WRIST, "hand": WRIST + Vector((0, .12, 0)), "shoulder": SHOULDER + Vector((0, 0, .05))}
    for name, parent, at in JOINTS:
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = at, ends[name]
        bone.parent = data.edit_bones[parent] if parent else None
    bpy.ops.object.mode_set(mode="OBJECT")
    half = rig.pose.bones["shoulder"].constraints.new("COPY_ROTATION")
    half.target, half.subtarget, half.influence = rig, "upperArm", .5
    data.display_type, rig.show_in_front = "STICK", True
    for o in objects:
        o.modifiers.new("Joints", "ARMATURE").object = rig
        o.parent = rig


def material(look, skin, hairs):
    mat = bpy.data.materials.new("Sleeper " + look)
    mat.use_nodes = True
    tree = mat.node_tree
    b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = {"skin": .5, "hair": .62, "shirt": .9}[look]
    t = tree.nodes.new("ShaderNodeTexImage")
    t.image = hairs if look == "hair" else skin
    if look == "hair":
        tint, times, cut = (tree.nodes.new(k) for k in ("ShaderNodeVertexColor", "ShaderNodeMix", "ShaderNodeMath"))
        tint.layer_name, times.data_type, times.blend_type, times.inputs[0].default_value = "Tint", "RGBA", "MULTIPLY", 1
        cut.operation, cut.inputs[1].default_value = "GREATER_THAN", .36
        tree.links.new(tint.outputs["Color"], times.inputs[6])
        tree.links.new(t.outputs["Color"], times.inputs[7])
        tree.links.new(t.outputs["Alpha"], cut.inputs[0])
        tree.links.new(cut.outputs[0], b.inputs["Alpha"])
        tree.links.new(times.outputs[2], b.inputs["Base Color"])
    else:
        tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    tree.nodes.active = t
    return mat


def studio():
    """A light and a camera over his face, as the game looks down on him."""
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs[0].default_value, sky.inputs[1].default_value = (.62, .66, .8, 1), .6
    sun, cam = bpy.data.lights.new("Sun", "SUN"), bpy.data.cameras.new("Face")
    sun.energy, sun.color, sun.angle, cam.type, cam.ortho_scale = 3.2, (1, .88, .72), .05, "ORTHO", .36
    up = Matrix(((0, 0, 1), (0, 1, 0), (-1, 0, 0)))                      # from lying on his back to standing
    for data, aim, back in ((sun, Vector(), Vector((-.74, .25, .62))), (cam, Vector((.016, 0, -.02)), Vector((.25, .25, .94)))):
        o = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(o)
        o.matrix_world = Matrix.Translation(aim + up @ back * 2) @ (up @ back.to_track_quat("Z", "Y").to_matrix()).to_4x4()
        if data is cam:
            scene.camera = o
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y = "CYCLES", 1000, 800
    scene.cycles.samples, scene.cycles.use_denoising = 32, True


def save(path):
    parts = build()
    page, uvs, corner = painted(parts)
    light, there = strands()
    skin, hairs = picture("Sleeper skin", page), picture("Sleeper hair", np.dstack([light, light, light, there])[::-1])
    mats = {k: material(k, skin, hairs) for k in ("skin", "hair", "shirt")}
    for (obj, look, _, shares), uv, colour, title in zip(parts, uvs, corner, TITLES):
        mesh, (p, _) = obj.data, arrays(obj.data)
        obj.name = mesh.name = title
        obj["look"] = look
        if uv is None:
            of = np.empty(len(mesh.loops), int)
            mesh.loops.foreach_get("vertex_index", of)
            uv = (places(mesh, p) * (1, -1) + (0, 1))[of]
            while mesh.uv_layers:
                mesh.uv_layers.remove(mesh.uv_layers[0])
            mesh.uv_layers.new(name="UVMap")
            for name in ("Lock", "Place"):
                if name in mesh.attributes:
                    mesh.attributes.remove(mesh.attributes[name])
            mesh.color_attributes.new("Tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.concatenate([linear(colour), np.ones((len(p), 1))], 1).astype(np.float32).ravel())
        mesh.uv_layers.active.data.foreach_set("uv", uv.astype(np.float32).ravel())
        if "Shade" in mesh.color_attributes:
            mesh.color_attributes.remove(mesh.color_attributes["Shade"])
        mesh.materials.clear()
        mesh.materials.append(mats[look])
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
        obj.vertex_groups.clear()
        w = shares(p)
        for j, (name, *_) in enumerate(JOINTS):
            group = obj.vertex_groups.new(name=name)
            for i in np.nonzero(w[:, j] > .004)[0]:
                group.add([int(i)], float(w[i, j]), "REPLACE")
    sliders(parts[0][0])
    skeleton([o for o, *_ in parts])
    studio()
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


if __name__ == "__main__":
    if os.path.exists(OUT) and "--fresh" not in ARGS:
        sys.exit("sleeper.blend is there already, and may have been edited by hand. Export it with export_sleeper.py, or start it again with --fresh.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    save(OUT)
