"""The baby in the crib: one soft body in a sleepsuit, with a head and two hands, and 28 joints inside for baby-rig.ts to move.
It is modelled sitting up with its arms and legs held away from it, so that every bend starts from half way. Metres; x is the way it
faces, y to its left, z up, as in src/nursery/baby-bones.json. A real one is 72 cm long; this one is 94, as the crib is as big."""
import json
import math
import os
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree, noise

HERE = os.path.dirname(os.path.abspath(__file__))
BONES = json.load(open(os.path.join(HERE, "..", "..", "src", "nursery", "baby-bones.json")))
SKIN, ROSY, LIP, HAIR, HAIR_LIGHT = "#f0c3a4", "#e08f78", "#cc7467", "#6f5440", "#a98a6a"
SUIT, SUIT_DEEP, TRIM = "#9dbfb6", "#7ba39b", "#f3ead9"
HEAD = Vector((.030, 0, .392))                                          # the middle of its head


def rgb(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def bones():
    """(name, parent, at, to, r) for every joint, the left ones and their mirrors, then its eyes, upper eyelids and jaw."""
    out = [(b["name"], b["parent"], Vector(b["at"]), Vector(b["to"]), b["r"]) for b in BONES["middle"]]
    middle = {b["name"] for b in BONES["middle"]}
    for side, k in (("L", 1), ("R", -1)):
        for b in BONES["sides"]:
            flip = lambda p: Vector((p[0], p[1] * k, p[2]))
            out.append((b["name"] + side, b["parent"] if b["parent"] in middle else b["parent"] + side, flip(b["at"]), flip(b["to"]), b["r"]))
    for kind in ("eye", "lid"):
        for side, k in (("L", 1), ("R", -1)):
            at = Vector((BONES["eye"]["at"][0], BONES["eye"]["at"][1] * k, BONES["eye"]["at"][2]))
            out.append((kind + side, "head", at, at, 0))
    out.append(("jaw", "head", Vector(BONES["jaw"]["at"]), Vector(BONES["jaw"]["at"]), 0))
    return out


ALL = bones()
HAIRY = {}                                                              # for a part with hair on it: how much grows where, which is not to shine
LIT = set()                                                             # parts that cloth covers as it is made and a bend uncovers: not shaded as if shut in
INDEX = {b[0]: i for i, b in enumerate(ALL)}
JOINT = {b[0]: b for b in ALL}


# ------------------------------------------------------------------ clay
def melted(blobs, fine, smooth, dents=None, after=0):
    """Round things melted into one skin, then pushed about by `dents`, a function of (points, normals) to moves."""
    bm = bmesh.new()
    for blob in blobs:
        centre, radii, turn = (*blob, (0, 0, 0))[:3]
        spin = Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
        radii = radii if hasattr(radii, "__len__") else (radii,) * 3
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1, matrix=Matrix.Translation(centre) @ spin @ Matrix.Diagonal((*radii, 1)))
    mesh = bpy.data.meshes.new("Clay")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Clay", mesh)
    bpy.context.scene.collection.objects.link(obj)
    melt = obj.modifiers.new("Melt", "REMESH")
    melt.mode, melt.voxel_size = "VOXEL", fine
    soft = obj.modifiers.new("Soft", "SMOOTH")
    soft.factor, soft.iterations = .5, smooth
    settle(obj)
    if dents:
        for step in dents:
            p, n = arrays(obj.data)
            obj.data.vertices.foreach_set("co", (p + step(p, n)).ravel())
            obj.data.update()
        if after:                                                       # deep folds must not leave the skin crossing itself
            soft = obj.modifiers.new("Soft", "SMOOTH")
            soft.factor, soft.iterations = .5, after
            settle(obj)
    return obj


def settle(obj):
    shape = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    obj.data = shape


def thinned(obj, faces):
    have = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if have > faces:
        thin = obj.modifiers.new("Thin", "DECIMATE")
        thin.ratio = faces / have
        settle(obj)
    return obj


def welded(obj, others, fine, smooth):
    """Other pieces grown into one skin with it, so that no seam shows where they meet."""
    bm = bmesh.new()
    for o in (obj, *others):
        bm.from_mesh(o.data)
    bm.to_mesh(obj.data)
    bm.free()
    for o in others:
        bpy.data.objects.remove(o)
    melt = obj.modifiers.new("Melt", "REMESH")
    melt.mode, melt.voxel_size = "VOXEL", fine
    soft = obj.modifiers.new("Soft", "SMOOTH")
    soft.factor, soft.iterations = .5, smooth
    settle(obj)
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj


def faired(obj, faces, fine):
    """Fewer faces, but none so big that a round head shows corners: the plain parts are melted again more coarsely first."""
    p, _ = arrays(obj.data)
    keep = fine(p)
    group = obj.vertex_groups.new(name="Plain")
    for i, k in enumerate(keep):
        group.add([i], float(1 - k), "REPLACE")
    have = sum(len(f.vertices) - 2 for f in obj.data.polygons)
    for part in (.30, None):                                            # first everything a little, then only as much as it takes
        thin = obj.modifiers.new("Thin", "DECIMATE")
        thin.ratio = part or min(1, faces / have)
        if part:
            thin.vertex_group, thin.vertex_group_factor = "Plain", .12
        settle(obj)
        have = sum(len(f.vertices) - 2 for f in obj.data.polygons)
    return obj


def arrays(mesh):
    p, n = np.empty(len(mesh.vertices) * 3), np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", p)
    mesh.vertex_normals.foreach_get("vector", n)
    return p.reshape(-1, 3), n.reshape(-1, 3)


def bell(p, centre, radii):
    """1 at the centre, falling away over an egg of these radii."""
    return np.exp(-(((p - np.array(centre)) / np.array(radii)) ** 2).sum(1))


def wander(p, scale, seed=0.0):
    return np.array([noise.noise(Vector((x * scale + seed, y * scale, z * scale))) for x, y, z in p])


def limb(a, b, ra, rb, n=7, bulge=0.0):
    return [(a.lerp(b, i / n), ra + (rb - ra) * i / n + bulge * math.sin(math.pi * i / n)) for i in range(n + 1)]


# ------------------------------------------------------------------ the head
SCULPT = os.path.join(HERE, "baby-head.glb")


def sculpted():
    """Its head as it was sculpted and painted (baby-head.glb), set on its neck: turned to face +x, and made the size of the crib's baby.
    Its skin's picture is kept in the corners' colours, so the face is cut finer, and round the eyes and mouth finer again."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SCULPT)
    obj = next(o for o in set(bpy.data.objects) - before if o.type == "MESH")
    for o in set(bpy.data.objects) - before - {obj}:
        bpy.data.objects.remove(o)
    obj.parent = None
    mesh = obj.data
    image = next(n.image for n in mesh.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "diffuse" in n.image.name)
    wide, high = image.size
    picture = np.empty(wide * high * 4, np.float32)
    image.pixels.foreach_get(picture)
    picture = picture.reshape(high, wide, 4)[:, :, :3]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)             # it comes cut along the edges of its picture
    detail = lambda q: q.y < -.50 and ((-.16 < q.z < .13 and .10 < abs(q.x) < .46) or (-.52 < q.z < -.28 and abs(q.x) < .26))
    for near in (detail, detail):
        edges = {e for f in bm.faces if near(f.calc_center_median()) for e in f.edges}
        bmesh.ops.subdivide_edges(bm, edges=list(edges), cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces)
    # The plain round of its skull, and its neck, need far fewer corners than they came with.
    bm.to_mesh(mesh)
    bm.free()
    plain = obj.vertex_groups.new(name="Plain")
    for v in mesh.vertices:
        plain.add([v.index], float(v.co.y > -.30 and abs(v.co.x) < .60 or v.co.z > .42 or v.co.z < -.70), "REPLACE")
    thin = obj.modifiers.new("Thin", "DECIMATE")
    share = sum(all(plain.weight(i) > .5 for i in f.vertices) for f in mesh.polygons) / len(mesh.polygons)
    thin.ratio, thin.vertex_group = 1 - .62 * share, "Plain"           # the ratio is of the whole head, and only the plain part gives
    settle(obj)
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    uv = bm.loops.layers.uv.active
    tone = np.zeros((len(bm.verts), 3))
    count = np.zeros(len(bm.verts))
    for f in bm.faces:
        for loop in f.loops:
            u, v = loop[uv].uv
            tone[loop.vert.index] += picture[min(high - 1, max(0, int(v % 1 * high))), min(wide - 1, max(0, int(u % 1 * wide)))]
            count[loop.vert.index] += 1
    tone /= np.maximum(count, 1)[:, None]
    size, turn = .128, Matrix.Rotation(math.pi / 2, 4, "Z")
    bm.transform(Matrix.Translation(HEAD + Vector((-.004, 0, .012))) @ turn @ Matrix.Scale(size, 4) @ obj.matrix_world)
    made_ = made(bm)
    bpy.data.objects.remove(obj)
    return [(made_, "skin", lambda p, n: tone if len(p) == len(tone) else np.tile(rgb(SKIN), (len(p), 1)), "head")]


def head():
    if os.path.exists(SCULPT):
        return sculpted()
    c = HEAD
    at = lambda x, y, z: c + Vector((x, y, z))
    blobs = [(at(-.022, 0, .040), (.112, .091, .095)), (at(.010, 0, .000), (.080, .076, .078)), (at(.018, 0, -.045), (.058, .060, .050)), (at(.035, 0, .042), (.067, .073, .064)), (at(.040, 0, -.028), (.058, .058, .050)), (at(.053, 0, -.071), (.022, .026, .020))]
    for k in (-1, 1):
        blobs += [(at(.046, k * .034, -.047), (.039, .037, .036)), (at(.040, k * .036, -.030), (.040, .038, .036))]
    for k in (-1, 1):                                                   # where the ears grow from
        blobs += [(at(.000, k * .0715, -.008), (.021, .0105, .026))]
    # A short neck, down inside the collar.
    blobs += limb(Vector((.012, 0, .335)), Vector((-.006, 0, .245)), .052, .050)
    eye, er = Vector(BONES["eye"]["at"]), BONES["eye"]["r"]

    def shape(p, n):
        q = p - np.array(c)
        x, y, z = q.T
        m = np.zeros_like(p)
        front = np.clip((x - .02) / .03, 0, 1)
        ey, ez = eye.y, eye.z - c.z
        for k in (-1, 1):
            # The hollows the eyes lie in, deepest by the nose.
            m[:, 0] -= .0080 * bell(q, (.088, k * (ey - .003), ez + .002), (.034, .0190, .0130)) * front
            m[:, 0] -= .0050 * bell(q, (.090, k * .017, ez + .003), (.03, .009, .011)) * front
        m[:, 0] -= .0030 * bell(q, (.098, 0, ez + .004), (.03, .016, .013)) * front        # a low bridge
        return m

    def nose(p, n):
        q = p - np.array(c)
        m = np.zeros_like(p)
        m[:, 0] += .0112 * bell(q, (.090, 0, -.0315), (.04, .0112, .0098)) + .0030 * bell(q, (.090, 0, -.017), (.04, .0090, .015))
        for k in (-1, 1):
            m[:, 0] += .0074 * bell(q, (.090, k * .0118, -.0345), (.04, .0058, .0060))
        # Lips: a bow above, a fuller one below, corners tucked into the cheeks; and the dip under the nose.
        y, z = q[:, 1], q[:, 2]
        front = q[:, 0] > .05
        line = -.0590 + .0016 * np.cos(y / .0045) * np.exp(-(y / .012) ** 2) + .00001 * y + 9.0 * y ** 2       # corners turned up
        wide = np.exp(-(y / .0170) ** 4)
        m[:, 0] += front * wide * (.0052 * np.exp(-((z - line - .0040) / .0042) ** 2) + .0062 * np.exp(-((z - line + .0046) / .0046) ** 2) - .0034 * np.exp(-((z - line) / .0014) ** 2))
        m[:, 0] -= front * .0020 * np.exp(-(y / .0030) ** 2 - ((z + .0465) / .0055) ** 2)
        for k in (-1, 1):
            m[:, 0] -= front * .0028 * bell(q, (.085, k * .0215, -.0555), (.04, .0052, .0060))
            m[:, 0] += front * .0030 * bell(q, (.075, k * .036, -.046), (.05, .014, .016))
        m[:, 0] -= front * .0045 * np.exp(-(y / .016) ** 2 - ((z + .0715) / .0050) ** 2)         # under the lower lip
        return m

    def lids(p, n):
        """The skin is pushed out round the eyeballs, and drawn in to lie on them."""
        m = np.zeros_like(p)
        for k in (-1, 1):
            e = np.array((eye.x, eye.y * k, eye.z))
            d = p - e
            r = np.linalg.norm(d, axis=1)
            hole = np.clip(1 - np.abs(d[:, 1] / .0165) ** 2.2 - np.abs((d[:, 2] - .0002) / .0105) ** 2, -1, 1)
            near = r < er * 2.2
            want = np.where(hole > 0, er - .0045 * np.clip(hole * 3, 0, 1), er + .0016)
            pull = np.where(hole > 0, 1, np.exp(-(np.clip(r - er, 0, 1) / .0045) ** 2)) * near * (d[:, 0] > -.002)
            m += (d / np.maximum(r, 1e-6)[:, None]) * ((want - r) * pull)[:, None]
        return m

    def soft(p, n):
        return n * (.0004 * wander(p, 60))[:, None]
    skull = melted(blobs, .0021, 34, [shape, nose, lids, soft])

    # Ears: a rim round a hollow bowl, a fold inside it, a flap before the hole, a lobe. Their tops are level with the brows and their
    # lobes with the end of the nose; they lean back a little, join the head at the front and stand off it behind.
    ears = []
    for k in (-1, 1):
        def on(back, up, off, k=k):
            """A point of the ear: how far back from its front, how far up from its middle, how far off the head."""
            return at(.008 - back - .22 * up, k * (.0772 + off + .50 * back + .10 * max(up, 0)), -.004 + up)
        rim = []
        for i in range(49):
            a = math.radians(-78 + 300 * i / 48)                            # from the lobe, up the back, over the top and down to the hole
            narrow = 1 - .14 * max(0, -math.sin(a)) ** 1.5                  # narrower below than above
            thick = .0036 + .0008 * math.sin(a) - .0012 * (i > 40) * (i - 40) / 8
            rim.append((on(.0160 + .0160 * math.cos(a) * narrow, .0255 * math.sin(a), .0030), thick))
        fold = [(on(.0175 + .0080 * math.cos(math.radians(a)), -.002 + .0140 * math.sin(math.radians(a)), .0024), .0027) for a in range(-75, 100, 7)]
        fold += [(on(.0175 - .0080 * t, .0120 + .0080 * t, .0024), .0024) for t in (.25, .5, .75, 1)]          # its upper branch, forward under the rim
        bowl = [(on(.0160, 0, -.0020), (.0165, .0060, .0230), (0, -.22, k * .30)), (on(.0010, -.0050, .0040), (.0036, .0034, .0052))]
        lobe = [(on(.0105, -.0225, .0008), (.0090, .0038, .0080)), (on(.0040, -.0160, .0004), (.0060, .0034, .0085))]
        ears.append(melted(rim + fold + bowl + lobe, .0010, 8))

    # Fine short hair, thicker on top, combed forward from the crown: part of the skin, so that it thins out into it.
    crown = c + Vector((-.070, .012, .085))

    def hairline(p):
        """How much hair grows here: none on the face and the neck, a ragged edge between."""
        q = p - np.array(c)
        x, y, z = q.T
        edge = .062 - .55 * np.clip(-x + .058, 0, 1) - .9 * np.clip(np.abs(y) - .045, 0, 1) * (x > .0) + .010 * np.cos(y / .018) * (x > .04)
        edge = np.where(x < -.03, np.maximum(edge - .35 * np.clip(-x - .03, 0, 1), -.052), edge)
        ear = np.clip((np.abs(y) - .0800) / .0040, 0, 1) * np.exp(-((x + .013) / .027) ** 4 - ((z + .004) / .031) ** 4)        # none on its ears
        return np.clip((z - edge + .003 * wander(p, 95, 3) + .002 * wander(p, 210, 9)) / .050, 0, 1) ** 1.4 * (1 - ear)

    def strands(p):
        """Ridges running away from the crown."""
        d = p - np.array(crown)
        turn = np.arctan2(d[:, 1], d[:, 0]) + .35 * np.linalg.norm(d, axis=1) / .1
        swirl = 2.2 * wander(p, 26, 5)
        return .5 + .16 * np.sin(turn * 23 + swirl * 2.0) + .20 * np.sin(turn * 61 + swirl * 4) + .14 * np.sin(turn * 113 + swirl * 7)

    def comb(p, n):
        return n * (hairline(p) * (.0010 + .0005 * strands(p)))[:, None]
    p, n = arrays(skull.data)
    skull.data.vertices.foreach_set("co", (p + comb(p, n)).ravel())
    skull.data.update()
    skull = welded(skull, ears, .0012, 3)
    skull = faired(skull, 10400, lambda p: np.maximum(np.clip((p[:, 0] - c.x - .045) / .02, 0, 1) * np.clip((c.z + .055 - p[:, 2]) / .02, 0, 1), (np.abs(p[:, 1]) > .076) * (p[:, 2] < c.z + .036) * (p[:, 2] > c.z - .042) * (p[:, 0] < c.x + .018)))

    def paint(p, n):
        q = p - np.array(c)
        x, y, z = q.T
        front = np.clip((x - .04) / .02, 0, 1)
        skin = np.tile(rgb(SKIN), (len(p), 1))
        def wash(colour, k):
            nonlocal skin
            skin = skin + (rgb(colour) - skin) * np.clip(k, 0, 1)[:, None]
        for k in (-1, 1):
            wash(ROSY, .66 * bell(q, (.078, k * .047, -.045), (.05, .028, .025)) * front)
            wash("#d98f7a", .22 * bell(q, (.095, k * eye.y, eye.z - c.z), (.03, .021, .0135)) * front)
            wash(ROSY, .30 * np.clip((np.abs(y) - .074) / .008, 0, 1) * (z < .03) * (z > -.045) * (x < .02))      # ears, pinker at their edges
            wash("#a9604f", .75 * bell(q, (.100, k * .0052, -.0385), (.012, .0030, .0020)))          # nostrils
        wash(ROSY, .30 * bell(q, (.110, 0, -.031), (.02, .011, .009)))
        wash("#dba084", .35 * np.clip((-.078 - z) / .02, 0, 1))
        line = -.0590 + .0016 * np.cos(y / .0045) * np.exp(-(y / .012) ** 2) + 9.0 * y ** 2
        lips = np.exp(-(y / .0180) ** 6) * np.clip(1.25 - np.abs((z - line + .0004) / .0092) ** 3, 0, 1) * front
        wash(LIP, .82 * lips)
        wash("#8c423c", .85 * np.exp(-((z - line) / .0014) ** 2 - (y / .0165) ** 6) * front)
        hair = hairline(p)
        lit = strands(p)
        tone = rgb(HAIR) + (rgb(HAIR_LIGHT) - rgb(HAIR)) * np.clip(lit * .55 + .12 + .45 * np.abs(wander(p, 330, 1)), 0, 1)[:, None]
        skin = skin + (tone - skin) * (np.clip(hair * 1.1, 0, 1) ** 1.25 * (.36 + .10 * lit))[:, None]             # fine, so the scalp shows through it
        # Brows: a soft smudge, a little darker than the skin.
        for k in (-1, 1):
            t = (y * k - .013) / .030
            brow = np.exp(-((z - (eye.z - c.z) - .0215 - .0070 * np.sin(np.clip(t, 0, 1) * math.pi * .8)) / .0024) ** 2) * (t > 0) * (t < 1) * np.sin(np.clip(t, 0, 1) * math.pi) ** .5 * front
            wash("#9c6d4b", .50 * brow)
        return skin
    HAIRY[skull.name] = hairline
    return [(skull, "skin", paint, "head")]


def eyes():
    """Eyeballs that turn, and upper lids that slide down over them. The iris is a dish under a clear bulge."""
    out = []
    er = BONES["eye"]["r"]
    for side, k in (("L", 1), ("R", -1)):
        at = JOINT["eye" + side][2]
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=22, radius=er, matrix=Matrix.Translation(at) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
        ball = made(bm)
        iris, pupil = er * .74, er * .36

        def paint(p, n, at=at):
            d = p - np.array(at)
            r = np.where(d[:, 0] > 0, np.hypot(d[:, 1], d[:, 2]), 1)
            white = np.tile(rgb("#f6f1ec"), (len(p), 1))
            blue = rgb("#4f7796") + (rgb("#8fb4c9") - rgb("#4f7796")) * np.clip((r - pupil) / (iris - pupil), 0, 1)[:, None] * .9
            tone = np.where((r < iris)[:, None], blue, white)
            tone = np.where(((r > iris * .86) & (r < iris * 1.08))[:, None], rgb("#2f4656"), tone)
            return np.where((r < pupil * 1.05)[:, None], rgb("#120e0d"), tone)
        # Rings just where the colours change, so that they are sharp.
        p, _ = arrays(ball.data)
        out.append((ball, "eye", paint, "eye" + side))
        # The lid: part of a ball a little bigger, from its edge up and back.
        bm = bmesh.new()
        rows = []
        for i in range(9):
            up = math.radians(-6 + 112 * i / 8)
            row = []
            for j in range(19):
                a = math.radians(-86 + 172 * j / 18)
                r = er * 1.055 + (.0009 if i == 0 else 0)
                droop = up - math.radians(10) * (abs(a) / 1.5) ** 2 * (1 - i / 8)
                row.append(bm.verts.new(at + Vector((r * math.cos(droop) * math.cos(a), r * math.cos(droop) * math.sin(a), r * math.sin(droop)))))
            rows.append(row)
        inner = [bm.verts.new(at + (v.co - at) * .95) for v in rows[0]]
        for a, b in zip([inner] + rows, rows):
            for j in range(18):
                bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
        lid = made(bm)

        def lid_paint(p, n, at=at):
            d = p - np.array(at)
            up = np.degrees(np.arctan2(d[:, 2], np.hypot(d[:, 0], d[:, 1])))
            tone = rgb(SKIN) + (rgb("#dc9a83") - rgb(SKIN)) * .45
            edge = np.clip((1 - up) / 5, 0, 1)
            return tone + (rgb("#6b4530") - tone) * (edge * .85)[:, None]
        out.append((lid, "skin", lid_paint, "lid" + side))
        # Lashes along its edge.
        bm = bmesh.new()
        for j in range(13):
            a = math.radians(-62 + 124 * j / 12)
            low = math.radians(-6 - 10 * (abs(a) / 1.5) ** 2)
            root = Vector((math.cos(low) * math.cos(a), math.cos(low) * math.sin(a), math.sin(low)))
            tip = Vector((math.cos(low) * math.cos(a * 1.12), math.cos(low) * math.sin(a * 1.12), math.sin(low) + .06))
            across = Vector((0, 1, 0)) * .00042
            foot, end = at + root * er * 1.06, at + tip * (er * 1.06 + .0036)
            v = [bm.verts.new(q) for q in (foot - across, foot + across, end)]
            bm.faces.new(v)
            bm.faces.new([bm.verts.new(q) for q in (foot + across, foot - across, end)])
        out.append((made(bm), "skin", lambda p, n: np.tile(rgb("#5a3a28"), (len(p), 1)), "lid" + side))
    return out


def made(bm):
    mesh = bpy.data.meshes.new("Made")
    bm.to_mesh(mesh)
    bm.free()
    for f in mesh.polygons:
        f.use_smooth = True
    obj = bpy.data.objects.new("Made", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ------------------------------------------------------------------ the hands
# How long its fingers are, first to little: a baby's are short and fat, well under the length of its palm.
FINGERS = (.0315, .035, .033, .026)


def hand(side, k):
    wrist, knuckle, bend, tip, thumb, thumb_end = (JOINT["hand" + side][2], JOINT["fingers" + side][2], JOINT["tips" + side][2], JOINT["tips" + side][3], JOINT["thumb" + side][2], JOINT["thumb" + side][3])
    f = (tip - wrist).normalized()
    s = Vector((0, 0, 1)).cross(f).normalized() * -k                        # towards the thumb
    up = f.cross(s).normalized() * k
    up = up if up.z > 0 else -up
    fore = (wrist - JOINT["foreArm" + side][2]).normalized()
    H = .84                                                                # a baby's hand is small: all of it but its wrist is brought down by this
    at = lambda a, b, c=0.0: wrist + (f * a + s * b + up * c) * H
    blobs = limb(wrist - fore * .055, wrist - fore * .012, .0275, .0232, 6) + limb(wrist - fore * .008, at(.010, 0), .0222, .0208, 3)
    blobs += [(centre, r * H) for centre, r in [(at(.022, .010, .001), (.0178)), (at(.022, -.010, .001), (.0172)), (at(.034, .013), .0156), (at(.034, 0, .003), .0160), (at(.034, -.013), .0148), (at(.016, .019, -.006), .0165), (at(.026, .021, -.006), .0140), (at(.018, -.016, -.004), .0150), (at(.038, .007, -.003), .0135), (at(.038, -.008, -.003), .0130),
              (at(.011, .015), .0172), (at(.011, -.015), .0172), (at(.037, .0205, .001), .0132), (at(.037, -.0205, .001), .0130), (at(.024, -.0195, .001), .0150)]]
    # Four short fat fingers, a little apart, and dimples over the knuckles.
    dimples, creases = [], []
    for i, across in enumerate((.0252, .0086, -.0086, -.0248)):
        long, aim = FINGERS[i] * H, (.22, .06, -.08, -.26)[i]
        way = (f * math.cos(aim) + s * math.sin(aim)).normalized()
        root = at(.044, across)
        dimples.append(root + up * .012)
        # Each is three fat segments, with a crease between one and the next, and a round end.
        for j, t in enumerate((0, .13, .26, .40, .52, .64, .76, .88, 1)):
            r = (.0073, .0082, .0089, .0087, .0089, .0087, .0082, .0080, .0071)[j] * (1, 1.03, 1, .90)[i] * H * 1.06
            blobs.append((root + way * long * t - up * (.0052 * t * t), r))
            if j in (3, 6):
                creases.append((root + way * long * t - up * (.0052 * t * t), way))
    aim = (thumb_end - thumb).normalized()
    # Its thumb stands out from the side of its hand, a finger of its own.
    aim = (aim + s * .45).normalized()
    blobs += [(thumb + aim * .040 * H * t, r * H) for t, r in ((0, .0128), (.2, .0120), (.4, .0110), (.55, .0104), (.7, .0104), (.85, .0100), (1, .0088))]
    creases.append((thumb + aim * .040 * H * .55, aim))
    nails = [(at(.041, a) + (f * math.cos(q) + s * math.sin(q)) * (l * H + .001) + up * (.0066 - .0052) * H, up) for a, l, q in zip((.0252, .0086, -.0086, -.0248), FINGERS, (.22, .06, -.08, -.26))]

    def dents(p, n):
        m = np.zeros_like(p)
        for d in dimples:
            m -= n * (.0021 * np.exp(-((p - np.array(d)) ** 2).sum(1) / .0042 ** 2))[:, None]
        along = (p - np.array(wrist)) @ np.array(fore)
        for spot, deep in ((-.002, .0034), (-.036, .0026)):                 # the crease of a fat wrist, and one more above it
            m -= n * (deep * np.exp(-((along - spot) / .0030) ** 2))[:, None]
        for a, b in ((.0169, .22), (0, 0), (-.0167, -.22)):                 # the clefts between its fingers, cut back to its palm
            d = p - np.array(at(.049, a))
            m -= n * (.0034 * np.exp(-((d @ np.array(s)) / .0024) ** 2 - ((d @ np.array(f)) / .0075) ** 2))[:, None]
        for spot, way in creases:                                           # the folds of its fingers, deepest underneath
            d = p - np.array(spot)
            on = d @ np.array(way)
            m -= n * (.0011 * np.clip(-(n @ np.array(up)) + .15, 0, 1) * np.exp(-(on / .0016) ** 2) * (np.linalg.norm(d, axis=1) < .013))[:, None]
        return m
    obj = thinned(melted(blobs, .0011, 4, [dents]), 4200)

    def paint(p, n):
        skin = np.tile(rgb(SKIN), (len(p), 1))
        along = (p - np.array(wrist)) @ np.array(f)
        under = np.clip(-(n @ np.array(up)), 0, 1)
        k = .30 * np.clip((along - .050) / .020, 0, 1) + .16 * under * (along > 0)
        for d in dimples:
            k = k + .30 * np.exp(-((p - np.array(d)) ** 2).sum(1) / .0050 ** 2)
        skin = skin + (rgb(ROSY) - skin) * np.clip(k, 0, .8)[:, None]
        for spot in (-.002, -.036):
            crease = np.exp(-((((p - np.array(wrist)) @ np.array(fore)) - spot) / .0022) ** 2) * (along < .01)
            skin = skin + (rgb("#cf8a72") - skin) * (.6 * crease)[:, None]
        for spot, way in creases:
            d = p - np.array(spot)
            fold = np.exp(-((d @ np.array(way)) / .0012) ** 2) * (np.linalg.norm(d, axis=1) < .013) * np.clip(-(n @ np.array(up)) + .35, 0, 1)
            skin = skin + (rgb("#cf8a72") - skin) * (.45 * fold)[:, None]
        for spot, _ in nails:
            d = np.linalg.norm(p - np.array(spot), axis=1)
            skin = skin + (rgb("#f7d9cc") - skin) * (np.clip(1.4 - d / .0045, 0, 1) * (n @ np.array(up) > .3) * .8)[:, None]
        return skin
    return obj, "skin", paint, None


# ------------------------------------------------------------------ the sleepsuit
def suit():
    j = lambda name: JOINT[name][2]
    # Its trunk is one smooth pear, widest at the tummy: many rounds close together, so that none of them shows as a ring.
    keys = ((-.010, -.004, .088, .098), (.058, .010, .089, .097), (.125, .007, .081, .092), (.185, 0, .068, .084), (.226, -.002, .055, .074))
    blobs = [(Vector((-.016, 0, -.024)), (.084, .104, .062)), (Vector((.002, 0, .254)), (.056, .057, .026)), (Vector((.003, 0, .270)), (.058, .062, .027))]
    for i in range(17):
        z = -.010 + .236 * i / 16
        k = max(n for n in range(len(keys) - 1) if keys[n][0] <= z + 1e-9)
        t = (z - keys[k][0]) / (keys[k + 1][0] - keys[k][0])
        t = t * t * (3 - 2 * t)
        x, rx, ry = (keys[k][c] + (keys[k + 1][c] - keys[k][c]) * t for c in (1, 2, 3))
        blobs.append((Vector((x, 0, z)), (rx, ry, .072 - .036 * max(0, (z - .15) / .076))))
    for side, k in (("L", 1), ("R", -1)):
        shoulder, elbow, wrist, hip, knee, ankle, toe = j("upperArm" + side), j("foreArm" + side), j("hand" + side), j("thigh" + side), j("shin" + side), j("foot" + side), JOINT["foot" + side][3]
        cuff = elbow.lerp(wrist, .50)
        blobs += limb(shoulder - Vector((0, k * .018, 0)), elbow, .044, .0345, 8, .002) + limb(elbow, cuff, .0350, .0305, 6, .0025)
        blobs += limb(hip, knee, .066, .049, 9, .003) + limb(knee, ankle, .0475, .0330, 9, .0045)
        heel = ankle + Vector((-.012, 0, -.006))
        blobs += [(heel, .0290)] + limb(ankle + Vector((.004, 0, -.006)), toe + Vector((-.012, 0, .000)), .0285, .0265, 5) + [(toe + Vector((-.012, k * -.006, -.001)), (.0270, .0270, .0205))]

    def folds(p, n):
        """Cloth gathers inside a bend and drapes between: ridges across each limb near its joints, softer elsewhere."""
        m = np.zeros(len(p))
        for side in "LR":
            for a, b, r, joint_at in (("upperArm", "foreArm", .050, 1), ("foreArm", "hand", .045, 0), ("thigh", "shin", .080, 1), ("shin", "foot", .060, 0), ("shin", "foot", .055, 1), ("thigh", "shin", .085, 0), ("upperArm", "foreArm", .060, 0)):
                A, B = np.array(j(a + side)), np.array(j(b + side))
                d = B - A
                long = np.linalg.norm(d)
                d /= long
                along = (p - A) @ d
                off = np.linalg.norm(p - A - along[:, None] * d, axis=1)
                here = np.exp(-(((along - joint_at * long) / (r * .75)) ** 2)) * (off < r)
                m += here * .0011 * np.sin(along * 215 + 5 * np.sin(p[:, 1] * 60 + p[:, 2] * 45) + joint_at * 2) * (.55 + .45 * np.sin(p[:, 0] * 70 + p[:, 2] * 40))
        m += .0016 * wander(p, 24, 2) + .0010 * wander(p, 60, 7)
        # The nappy under it, and the crease where each leg starts.
        m += .0055 * np.exp(-((p[:, 2] + .020) / .040) ** 2) * (np.hypot(p[:, 0], p[:, 1]) < .13)
        # A seam down the front with a flap over it.
        front = (p[:, 0] > .03) * (p[:, 2] > -.03) * (p[:, 2] < .235)
        m += .0021 * front * np.exp(-((p[:, 1] - .004) / .0135) ** 6)
        return n * m[:, None]
    obj = thinned(melted(blobs, .0042, 7, [folds], 3), 7600)

    def paint(p, n):
        tone = np.tile(rgb(SUIT), (len(p), 1))
        # Thin stripes round it, as they are printed: across the body, across each limb.
        run = p[:, 2].copy()
        for side in "LR":
            for a, b in (("upperArm", "foreArm"), ("foreArm", "hand"), ("thigh", "shin"), ("shin", "foot")):
                pass
        return tone * (1 + .05 * wander(p, 14, 4))[:, None]
    parts = [(obj, "suit", paint, None)]

    def hose(points, radius, colour, flat=1.0, bone=None, sides=8, material="suit"):
        bm = bmesh.new()
        rows, n = [], len(points)
        for i, q in enumerate(points):
            ahead = (points[(i + 1) % n] - points[i - 1]).normalized()
            out = (q - sum(points, Vector()) / n).normalized()
            side = ahead.cross(out).normalized()
            rows.append([bm.verts.new(q + out * radius * flat * math.cos(a) + side * radius * math.sin(a)) for a in (2 * math.pi * t / sides for t in range(sides))])
        for i in range(n):
            for t in range(sides):
                bm.faces.new((rows[i][t], rows[(i + 1) % n][t], rows[(i + 1) % n][(t + 1) % sides], rows[i][(t + 1) % sides]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append((made(bm), material, lambda p, n: np.tile(rgb(colour), (len(p), 1)), bone))

    def round_limb(a, b, t, r, colour, thick, flat):
        way = (b - a).normalized()
        u = way.cross(Vector((0, 0, 1))).normalized()
        v = way.cross(u)
        hose([a.lerp(b, t) + (u * math.cos(q) + v * math.sin(q)) * r for q in (2 * math.pi * i / 22 for i in range(22))], thick, colour, flat)
    for side in "LR":
        elbow, wrist = j("foreArm" + side), j("hand" + side)
        round_limb(elbow, wrist, .660, .0290, TRIM, .0072, .75)
        round_limb(elbow, wrist, .740, .0278, TRIM, .0066, .75)
    # Its collar.
    hose([Vector((.003 + .0530 * math.cos(q), .0560 * math.sin(q), .2900 - .0110 * math.cos(q))) for q in (2 * math.pi * i / 30 for i in range(30))], .0090, TRIM, .9)
    # Poppers down the flap, set on the cloth.
    tree = obj.data
    bm = bmesh.new()
    for z in (.205, .160, .115, .070, .025):
        hit, at, normal, _ = obj.ray_cast(Vector((.3, .004, z)), Vector((-1, 0, 0)))
        if hit:
            spin = normal.to_track_quat("Z", "Y").to_matrix().to_4x4()
            last = None
            for r, h in ((.0056, -.001), (.0056, .0012), (.0040, .0024), (.0022, .0019)):
                row = [bm.verts.new(at + spin.to_3x3() @ Vector((r * math.cos(q), r * math.sin(q), h))) for q in (2 * math.pi * i / 12 for i in range(12))]
                if last:
                    for i in range(12):
                        bm.faces.new((last[i], last[(i + 1) % 12], row[(i + 1) % 12], row[i]))
                last = row
            bm.faces.new(last)
    parts.append((made(bm), "eye", lambda p, n: np.tile(rgb("#f6f1e6"), (len(p), 1)), None))
    return parts


# ------------------------------------------------------------------ joints
def shares(p, allowed):
    """How much each joint moves each point: by how near its bone is, for how thick the body is there. Four at most."""
    w = np.zeros((len(p), len(ALL)))
    for name, _, a, b, r in ALL:
        if name not in allowed:
            continue
        a, b = np.array(a), np.array(b)
        d = b - a
        t = np.clip(((p - a) @ d) / max(1e-9, d @ d), 0, 1)
        off = np.linalg.norm(p - a - t[:, None] * d, axis=1)
        w[:, INDEX[name]] = np.exp(-np.minimum(60, 5.5 * (off / r) ** 2)) + 1e-30 * np.exp(-off * 50)
    return w


def relaxed(obj, w, times, whole=True):
    """Shares smoothed over the skin, so that no bend is sharper than cloth or a fat arm would be."""
    mesh = obj.data
    edges = np.empty(len(mesh.edges) * 2, int)
    mesh.edges.foreach_get("vertices", edges)
    a, b = edges.reshape(-1, 2).T
    count = np.bincount(np.concatenate((a, b)), minlength=len(mesh.vertices))[:, None]
    for _ in range(times):
        total = np.zeros_like(w)
        np.add.at(total, a, w[b])
        np.add.at(total, b, w[a])
        w = w * .5 + total / np.maximum(1, count) * .5
        w = w / w.sum(1, keepdims=True) if whole else w
    return w


def body_shares(obj, times, allowed):
    p, _ = arrays(obj.data)
    w = shares(p, allowed)
    # An arm belongs to its own side, and to nothing across the gap from it.
    for side, k in (("L", 1), ("R", -1)):
        for name in ALL:
            if name[0].endswith(side) and name[0][:-1] in ("upperArm", "foreArm", "hand", "fingers", "tips", "thumb", "thigh", "shin", "foot"):
                w[:, INDEX[name[0]]] *= np.clip(p[:, 1] * k / .02 + .5, 0, 1)
    w /= np.maximum(1e-300, w.sum(1, keepdims=True))
    return relaxed(obj, w, times)


def build():
    """Every part, with its colours and its joints' shares."""
    limbs = lambda *names: {n + s for n in names for s in "LR"}
    parts = []
    if os.path.exists(BODY):
        parts, skin, blue, hair, nape_tone = modelled()
        for side, k in (("L", 1), ("R", -1)):
            obj, material, paint, _ = hand(side, k)
            # Its hands are between the colour of the ones the model came with and that of its neck, so that they are not redder than its face.
            wrist, fore = JOINT["hand" + side][2], (JOINT["hand" + side][2] - JOINT["foreArm" + side][2]).normalized()
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            # Its forearm goes on up inside the sleeve, a little thinner there so that it does not show through the cloth: but only past
            # its cuff, which its wrist fills.
            for v in bm.verts:
                back = -(v.co - wrist).dot(fore)
                if back > .030:
                    on = wrist - fore * back
                    v.co = on + (v.co - on) * (1 - .22 * min(1, (back - .030) / .015))
            bm.to_mesh(obj.data)
            bm.free()
            parts.append((obj, material, (lambda paint: lambda p, n: paint(p, n) * (skin + nape_tone) / 2 / rgb(SKIN))(paint), relaxed(obj, hand_shares(obj, side), 3)))
        # The model's sleeves stop at a cut edge, open and wider than a wrist. A gathered cuff closes each down on to its wrist.
        for side in "LR":
            wrist, fore = JOINT["hand" + side][2], (JOINT["hand" + side][2] - JOINT["foreArm" + side][2]).normalized()
            u = fore.cross(Vector((0, 0, 1))).normalized()
            w_ = fore.cross(u)
            rounds = ((.044, .0285, .0082), (.034, .0290, .0086), (.024, .0284, .0084), (.015, .0256, .0074), (.008, .0222, .0060))
            cuff = thinned(melted([(wrist - fore * back + (u * math.cos(q) + w_ * math.sin(q)) * ring, r) for back, ring, r in rounds for q in (math.tau * i / 20 for i in range(20))], .0022, 5), 700)
            v = np.zeros((len(cuff.data.vertices), len(ALL)))
            v[:, INDEX["foreArm" + side]] = 1
            def gathered(q, n, wrist=np.array(wrist), fore=np.array(fore)):
                back = -(q - wrist) @ fore                                  # the rib: a darker line where it gathers
                return np.clip(blue * 1.02, 0, 1) * (1 - .10 * np.exp(-((back - .013) / .004) ** 2))[:, None]
            parts.append((cuff, "suit", gathered, v))
            LIT.add(cuff.name)
        # The model's head and sleepsuit are two shells, which part when it sits up: a neck of its own joins them. It is narrow under
        # the skull and broadens into the shoulders; up its nape it is the colour of the hair, so the skull's lower edge does not show on it.
        blobs = limb(Vector((.026, 0, .356)), Vector((.012, 0, .300)), .045, .046, 5) + limb(Vector((.012, 0, .300)), Vector((.004, 0, .262)), .046, .054, 4)
        blobs += [(Vector((-.016, k * .026, .262)), (.027, .027, .020)) for k in (1, -1)] + [(Vector((.000, 0, .248)), (.050, .054, .024))]
        # Under the back of its skull, which the model leaves open, is the rest of its head.
        blobs += [(Vector((-.010, 0, .356)), (.040, .052, .038)), (Vector((-.002, 0, .336)), (.043, .050, .030))]
        neck = thinned(melted(blobs, .0035, 6), 900)
        p, _ = arrays(neck.data)
        v = np.zeros((len(p), len(ALL)))
        up, low = np.clip((p[:, 2] - .290) / .05, 0, 1), np.clip((.298 - p[:, 2]) / .034, 0, 1)
        v[:, INDEX["head"]], v[:, INDEX["neck"]], v[:, INDEX["chest"]] = up, (1 - up) * (1 - low), (1 - up) * low
        def nape(p, n):
            return nape_tone + (hair - nape_tone) * hairline(p)[:, None]
        parts.append((neck, "skin", nape, v))
        HAIRY[neck.name] = hairline
        LIT.add(neck.name)
        # Its legs are a baby's: a thick thigh that narrows little, a knee that is a soft round and no joint to see, a short shin
        # with its calf behind, a crease where the sleepsuit gathers at the ankle, and a foot that is short, broad and deep.
        for side, k in (("L", 1), ("R", -1)):
            hip, knee, ankle, toe = JOINT["thigh" + side][2], JOINT["shin" + side][2], JOINT["foot" + side][2], JOINT["foot" + side][3]
            along, down, back = (toe - ankle).normalized(), Vector((0, 0, -1)), (knee - hip).cross(ankle - knee).cross(ankle - knee).normalized()
            if back.dot(Vector((-1, 0, 0))) < 0:
                back = -back
            blobs = limb(hip.lerp(knee, .06), knee.lerp(hip, .16), .060, .050, 6, .004) + [(knee.lerp(hip, .04) - back * .004, .046)]
            blobs += limb(knee.lerp(ankle, .16), ankle.lerp(knee, .18), .041, .031, 5, .003) + [(knee.lerp(ankle, .40) + back * .010, .034)]
            blobs += [(ankle.lerp(knee, .06), .0265), (ankle - along * .016 + down * .012, (.025, .026, .023)), (ankle.lerp(toe, .30) + down * .010, (.030, .030, .023)),
                      (ankle.lerp(toe, .62) + down * .012, (.028, .033, .019)), (ankle.lerp(toe, .80) + down * .013, (.022, .034, .016))]
            leg = thinned(melted(blobs, .004, 6), 1500)
            q, _ = arrays(leg.data)
            def share(a, b):                                            # how far along a to b, 0 to 1 and beyond
                a, b = np.array(a), np.array(b)
                return (q - a) @ (b - a) / ((b - a) @ (b - a))
            t1, t2, t3 = share(hip, knee), share(knee, ankle), share(ankle, toe)
            ease = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
            foot, shin = ease(t3 * 3 + .5), ease((t1 - 1) * 4 + .5)
            body = 1 - ease(t1 * 3.2 + .15)
            v = np.zeros((len(q), len(ALL)))
            v[:, INDEX["foot" + side]] = foot
            v[:, INDEX["shin" + side]] = (1 - foot) * shin
            v[:, INDEX["thigh" + side]] = (1 - foot) * (1 - shin) * (1 - body)
            v[:, INDEX["hips"]] = (1 - foot) * (1 - shin) * body
            def cloth(q, n, ankle=np.array(ankle), shank=np.array((knee - ankle).normalized())):
                up = (q - ankle) @ shank                                # the gathered cuff: a darker line round the ankle
                return np.clip(blue * 1.02, 0, 1) * (1 - .10 * np.exp(-((up - .012) / .004) ** 2))[:, None]
            parts.append((leg, "suit", cloth, v))
            LIT.add(leg.name)
        # Between its legs and its body is its seat, round with a nappy.
        seat = thinned(melted([(Vector((-.004, 0, .082)), (.068, .090, .042)), (Vector((.015, 0, .058)), (.084, .098, .044)), (Vector((.013, 0, .040)), (.0955, .1085, .050)), (Vector((.008, 0, .004)), (.090, .104, .064)), (Vector((-.026, 0, -.012)), (.076, .098, .064)), (Vector((.000, 0, -.024)), (.070, .100, .054))], .004, 6), 1200)
        q, _ = arrays(seat.data)
        v = np.zeros((len(q), len(ALL)))
        v[:, INDEX["spine"]] = np.clip((q[:, 2] - .040) / .050, 0, 1)      # its top bends with the cloth it goes into
        v[:, INDEX["hips"]] = 1 - v[:, INDEX["spine"]]
        LIT.add(seat.name)
        parts.append((seat, "suit", lambda p, n: np.tile(np.clip(blue * 1.02, 0, 1), (len(p), 1)), v))
        # Its neckline is a thin rib round its neck, lower under its chin, on a yoke that lies flat over the cut edge of the model's cloth.
        ring = []
        for i in range(96):
            q = i / 96 * math.tau
            ring.append((Vector((.002 + .057 * math.cos(q), .060 * math.sin(q), .2770 - .007 * math.cos(q))), .0046))
        band = thinned(melted(ring + [(Vector((.000, 0, .262)), (.060, .063, .014)), (Vector((.022, 0, .258)), (.052, .050, .014)), (Vector((.040, 0, .246)), (.036, .048, .018))], .0025, 8), 1400)
        v = np.zeros((len(band.data.vertices), len(ALL)))
        v[:, INDEX["chest"]], v[:, INDEX["neck"]] = .7, .3
        LIT.add(band.name)
        parts.append((band, "suit", lambda p, n: np.tile(np.clip(blue * 1.04, 0, 1), (len(p), 1)), v))
        return parts
    first = suit()
    cloth = first[0][0]
    allowed = {"hips", "spine", "chest", "neck"} | limbs("upperArm", "foreArm", "thigh", "shin", "foot")
    w = body_shares(cloth, 7, allowed)
    p, _ = arrays(cloth.data)
    tree = kdtree.KDTree(len(p))
    for i, q in enumerate(p):
        tree.insert(q, i)
    tree.balance()
    near = lambda q: w[tree.find(q)[1]]
    parts.append((*first[0][:3], w))
    for obj, material, paint, _ in first[1:]:
        parts.append((obj, material, paint, np.array([near(q) for q in arrays(obj.data)[0]])))
    for side, k in (("L", 1), ("R", -1)):
        obj, material, paint, _ = hand(side, k)
        # Fingers are shared out by how far along the hand they are; the thumb is a joint of its own.
        parts.append((obj, material, paint, relaxed(obj, hand_shares(obj, side), 3)))
    # A sculpted head has its own eyes, painted on it.
    for obj, material, paint, bone in head() + ([] if os.path.exists(SCULPT) else eyes()):
        p, _ = arrays(obj.data)
        v = np.zeros((len(p), len(ALL)))
        if bone == "head":
            low = np.clip((.315 - p[:, 2]) / .035, 0, 1) * np.clip((.075 - p[:, 0]) / .03, 0, 1)
            lower = np.clip((.298 - p[:, 2]) / .034, 0, 1)
            v[:, INDEX["head"]], v[:, INDEX["neck"]], v[:, INDEX["chest"]] = 1 - low, low * (1 - lower), low * lower
        else:
            v[:, INDEX[bone]] = 1
        parts.append((obj, material, paint, v))
    return parts


BODY = os.path.join(HERE, "baby-body.glb")
def hairline(p):
    """How far each point is under the hair at the back of its head, 0 to 1: it grows down to its nape, higher towards its ears."""
    wide = np.clip((np.abs(p[:, 1]) - .034) / .030, 0, 1)
    line = .309 + .052 * wide ** 2 + .002 * np.sin(p[:, 1] * 900) * np.sin(p[:, 1] * 370 + 1)    # level across its nape, then up behind each ear
    grown = np.clip((p[:, 2] - line) / .022, 0, 1) * np.clip((.012 - p[:, 0]) / .020, 0, 1) * (np.abs(p[:, 1]) < .068)    # and it thins out to nothing
    return grown * grown * (3 - 2 * grown)


# Where its joints are inside baby-body.glb, which is modelled crawling: turned to face +x, in the file's own units, left-hand ones.
# Middle joints have where they are and how far their part leans forward from upright, in degrees; the others where they start and end.
CRAWL = {"size": .30, "head size": .25,
         "hips": ((-.27, 0, -.40), 47), "spine": ((-.12, 0, -.26), 47), "chest": ((.076, 0, -.08), 47), "neck": ((.27, 0, .10), 20), "head": ((.464, 0, .044), 0),
         "upperArm": ((.27, .36, .02), (.38, .52, -.42)), "foreArm": ((.38, .52, -.42), (.57, .52, -.80)),
         "thigh": ((-.30, .20, -.36), (-.12, .22, -.74)), "shin": ((-.12, .22, -.74), (-.76, .20, -.66)), "foot": ((-.76, .20, -.66), (-.88, .17, -.92))}


def mesh_of(points, faces, name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(q) for q in points], [], [tuple(int(i) for i in f) for f in faces])
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# Its skin's picture as it came, and for each skin that wears it (by name) where each corner of each face lies on it and what colour it is
# painted over it: white where the picture is to show as it is.
PICTURE, PICTURED = {}, {}


def crawling():
    """baby-body.glb as corners, their colours off its picture, faces, and where each face's corners lie on that picture: facing +x, in
    metres, still crawling. The hands it came with are left out: the baby's own have fingers that bend."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=BODY)
    obj = next(o for o in set(bpy.data.objects) - before if o.type == "MESH")
    for o in set(bpy.data.objects) - before - {obj}:
        bpy.data.objects.remove(o)
    mesh = obj.data
    image = next(n.image for n in mesh.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "diffuse" in n.image.name)
    wide, high = image.size
    picture = np.empty(wide * high * 4, np.float32)
    image.pixels.foreach_get(picture)
    picture = picture.reshape(high, wide, 4)[:, :, :3]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.transform(Matrix.Rotation(math.pi / 2, 4, "Z") @ obj.matrix_world)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.active
    where, tone, faces, places = {}, [], [], []
    # Corners in one place are one corner, whatever part of the picture they are cut from; the colour is the mean.
    for f in bm.faces:
        ring, place = [], []
        for loop in f.loops:
            key = tuple(round(v, 5) for v in loop.vert.co)
            i = where.setdefault(key, len(where))
            if i == len(tone):
                tone.append([np.zeros(3), 0])
            u, v = loop[uv].uv
            tone[i][0] += picture[min(high - 1, max(0, int(v % 1 * high))), min(wide - 1, max(0, int(u % 1 * wide)))]
            tone[i][1] += 1
            ring.append(i)
            place.append((u % 1, v % 1))
        if len(set(ring)) == 3:
            faces.append(ring)
            places.append(place)
    bm.free()
    bpy.data.objects.remove(obj)
    points, tone, faces = np.array(list(where)), np.array([t / c for t, c in tone]), np.array(faces)
    cloth = tone[:, 2] > tone[:, 0] + .02
    hands = ~cloth & (points[:, 2] < -.55) & (points[:, 0] > .3)
    kept = ~hands[faces].any(1)
    PICTURE["from"] = picture
    return points * CRAWL["size"], tone, faces[kept], cloth, tone[hands].mean(0), np.array(places)[kept]


def fitted():
    """For each joint, what takes its part of the baby as modelled (baby-bones.json) to where that part is in the crawling one."""
    size, lean = CRAWL["size"], lambda deg: np.array(Matrix.Rotation(math.radians(deg), 3, "Y"))
    out, ends = {}, {}
    def put(name, turn, stretch, rest, crawl):
        m = np.eye(4)
        m[:3, :3] = turn @ stretch
        m[:3, 3] = np.array(crawl) - m[:3, :3] @ np.array(rest)
        out[name] = m
    body = lean(CRAWL["hips"][1])
    long = np.linalg.norm(np.array(CRAWL["neck"][0]) - np.array(CRAWL["hips"][0])) * size / (JOINT["neck"][2] - JOINT["hips"][2]).length
    for name in ("hips", "spine", "chest", "neck", "head"):
        at, deg = CRAWL[name]
        z = np.array([0, 0, 1.0])
        stretch = np.eye(3) * (size / CRAWL["head size"]) if name == "head" else np.eye(3) + (long - 1) * np.outer(z, z) if name != "neck" else np.eye(3)
        put(name, lean(deg), stretch, JOINT[name][2], np.array(at) * size)
        ends[name] = (np.array(at) * size, np.array(at) * size + lean(deg) @ stretch @ np.array(JOINT[name][3] - JOINT[name][2]))
    for side, k in (("L", 1), ("R", -1)):
        for name in ("upperArm", "foreArm", "thigh", "shin", "foot"):
            a, b = (np.array(q) * (1, k, 1) * size for q in CRAWL[name])
            ra, rb = np.array(JOINT[name + side][2]), np.array(JOINT[name + side][3])
            d, to = (rb - ra) / np.linalg.norm(rb - ra), (b - a) / np.linalg.norm(b - a)
            # As little turning as takes it there from how the body lies: nothing says how a sleeve is twisted.
            turn = np.array(Vector(body @ d).rotation_difference(Vector(to)).to_matrix()) @ body
            put(name + side, turn, np.eye(3) + (np.linalg.norm(b - a) / np.linalg.norm(rb - ra) - 1) * np.outer(d, d), ra, a)
            ends[name + side] = (a, b)
    return out, ends


def modelled():
    """The baby out of baby-body.glb, made to sit as baby-bones.json has it: each corner goes back by what its joints did to it.
    Its sleepsuit and its skin, each with the joints' shares."""
    points, tone, faces, cloth, hands, places = crawling()
    came = tone.copy()                                                  # what the picture itself shows at each corner
    fit, ends = fitted()
    whole = mesh_of(points, faces, "Crawling")
    w = np.zeros((len(points), len(ALL)))
    for name, (a, b) in ends.items():
        if name == "head":
            continue
        d = b - a
        t = np.clip(((points - a) @ d) / (d @ d), 0, 1)
        off = np.linalg.norm(points - a - t[:, None] * d, axis=1)
        r = JOINT[name][4]
        w[:, INDEX[name]] = np.exp(-np.minimum(60, 5.5 * (off / r) ** 2)) + 1e-30 * np.exp(-off * 50)
        if name[-1] in "LR" and name[:-1] in ("upperArm", "foreArm", "thigh", "shin", "foot"):
            w[:, INDEX[name]] *= np.clip(points[:, 1] * (1 if name[-1] == "L" else -1) / .02 + .5, 0, 1)
    # Whatever is not sleepsuit is its head, and turns with it whole.
    w[~cloth] = 0
    w[~cloth, INDEX["head"]] = 1
    w /= np.maximum(1e-300, w.sum(1, keepdims=True))
    w = relaxed(whole, w, 10)
    # Its neck gives between the two; from its chin and the nape of its neck up, its head is one piece.
    hard = ~cloth & (points[:, 2] > CRAWL["head"][0][2] * CRAWL["size"] + .045 - .25 * (points[:, 0] - CRAWL["head"][0][0] * CRAWL["size"]))
    w[hard] = 0
    w[hard, INDEX["head"]] = 1
    # Its collar stays on its shoulders: cloth does not go up with its head.
    w[cloth, INDEX["head"]] = 0
    w /= np.maximum(1e-300, w.sum(1, keepdims=True))
    # Its collar stays on its shoulders: cloth does not go up with its head.
    w[cloth, INDEX["head"]] = 0
    w /= np.maximum(1e-300, w.sum(1, keepdims=True))
    # Its neck was folded away under its chin and its hair as it crawled, in their shadow: sitting up, it is plain skin.
    size = CRAWL["size"]
    bare = np.median(tone[~cloth & (points[:, 0] > .74 * size) & (points[:, 2] > .10 * size) & (points[:, 2] < .20 * size) & (np.abs(points[:, 1]) > .12 * size)], 0)
    tone = tone.copy()
    tone[~cloth & ~hard] = bare
    # Its collar stays on its shoulders: cloth does not go up with its head.
    w[cloth, INDEX["head"]] = 0
    w /= np.maximum(1e-300, w.sum(1, keepdims=True))
    # Its neck was folded away under its chin and its hair as it crawled, in their shadow: sitting up, it is plain skin.
    size = CRAWL["size"]
    bare = np.median(tone[~cloth & (points[:, 0] > .74 * size) & (points[:, 2] > .10 * size) & (points[:, 2] < .20 * size) & (np.abs(points[:, 1]) > .12 * size)], 0)
    tone = tone.copy()
    tone[~cloth & ~hard] = bare
    pairs = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    pairs, near = np.concatenate([pairs, pairs[:, ::-1]]), cloth.copy()
    for _ in range(3):
        near[pairs[near[pairs[:, 0]], 1]] = True
    tone[near & ~cloth] = bare
    bpy.data.objects.remove(whole)
    blend = np.zeros((len(points), 4, 4))
    for name, m in fit.items():
        blend += w[:, INDEX[name], None, None] * m
    rest = np.einsum("nij,nj->ni", np.linalg.inv(blend), np.concatenate([points, np.ones((len(points), 1))], 1))[:, :3]
    # Its face moves a little, though its eyes and mouth are painted on. The skin over each eye goes with that eye's lid, which the
    # game holds up by .52 of a turn when the eye is open: so it is modelled that much lower. Its chin and lower lip go with its jaw.
    step = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    face = ~cloth & (rest[:, 0] > .055)
    for side, k in (("L", 1), ("R", -1)):
        eye = np.array([.106, k * .0375, .3905])
        up = rest[:, 2] - eye[2]
        share = face * .44 * step((up + .003) / .009) * (1 - step((up - .006) / .011)) * np.exp(-((rest[:, 1] - eye[1]) / .024) ** 2)
        pivot, turn = np.array(JOINT["lid" + side][2]), np.array(Matrix.Rotation(-.52, 3, "Y"))
        held = np.eye(4)
        held[:3, :3], held[:3, 3] = turn, pivot - turn @ pivot
        blend = share[:, None, None] * held + (1 - share)[:, None, None] * np.eye(4)
        rest = np.einsum("nij,nj->ni", np.linalg.inv(blend), np.concatenate([rest, np.ones((len(rest), 1))], 1))[:, :3]
        w[:, INDEX["lid" + side]], w[:, INDEX["head"]] = share, w[:, INDEX["head"]] - share
    chin = face * step((.334 - rest[:, 2]) / .010) * step((rest[:, 2] - .292) / .014) * step((rest[:, 0] - .062) / .030) * np.exp(-(rest[:, 1] / .045) ** 2)
    chin = np.minimum(chin, w[:, INDEX["head"]])
    w[:, INDEX["jaw"]], w[:, INDEX["head"]] = chin, w[:, INDEX["head"]] - chin
    # Its head is an open shell, and its cut edge would stand off its neck like the rim of a mask: the skin is carried on from that
    # edge in to its neck and a little way inside it, going from the edge's own colour to the neck's.
    # First what the collar and the neck will cover is cut away: the cloth's ragged top edge, which would stand up through the collar
    # in lumps, and the slivers of the model's own neck, which sitting up pulls out of shape.
    off = np.hypot(rest[:, 0] - .004, rest[:, 1])
    ragged = cloth[faces].all(1) & ((rest[faces, 2] > .284) & (off[faces] < .082)).any(1)
    slivers = (~cloth)[faces].all(1) & ((rest[faces, 2] < .312) & (rest[faces, 0] < .058)).all(1)
    # Its arms came reaching down and forward, and bringing them out bunches the cloth over its shoulders into folds: it is evened out.
    near = np.zeros(len(rest), bool)
    for side in "LR":
        near |= np.linalg.norm(rest - np.array(JOINT["upperArm" + side][2]), axis=1) < .075
    near &= cloth
    both = faces[cloth[faces].all(1)]
    pairs = np.concatenate([both[:, [0, 1]], both[:, [1, 2]], both[:, [2, 0]]])
    pairs = np.concatenate([pairs, pairs[:, ::-1]])
    pairs = pairs[near[pairs[:, 0]]]
    for _ in range(14):
        total, count = np.zeros_like(rest), np.zeros(len(rest))
        np.add.at(total, pairs[:, 0], rest[pairs[:, 1]])
        np.add.at(count, pairs[:, 0], 1)
        rest[count > 0] = rest[count > 0] * .45 + total[count > 0] / count[count > 0, None] * .55
    # Its legs came bent double under it, and straightening them pulled the cloth into pipes: the baby has legs of its own (see build).
    legs = sum(w[:, INDEX[part + side]] for part in ("thigh", "shin", "foot") for side in "LR")
    # The cloth's cut edge above its seat is drawn in, so that it goes into the seat all the way round and no hem hangs off its back.
    waist = cloth & (w[:, INDEX["hips"]] + w[:, INDEX["spine"]] > .5) & (rest[:, 2] < .085)
    rest[waist, :2] = np.array([.013, 0]) + (rest[waist, :2] - np.array([.013, 0])) * (1 - .07 * np.clip((.085 - rest[waist, 2]) / .04, 0, 1))[:, None]
    rise = cloth & (off < .100) & (rest[:, 2] > .270)                 # what is left of the cloth's top edge lies flat, under its yoke
    rest[rise, 2] = .270 + (rest[rise, 2] - .270) * .25
    stays = ~ragged & ~slivers & ~(legs[faces] > .2).any(1) & ~(cloth[faces].all(1) & ((rest[faces, 2] < .030) & (w[:, INDEX["hips"]] + w[:, INDEX["spine"]] > .5)[faces]).any(1))    # and its seat
    faces, places = faces[stays], places[stays]
    # The cloth's own edge is brought in to its neck, as a neckline lower under its chin, and the cloth behind it evened out to follow.
    suit = faces[cloth[faces].all(1)]
    ends = np.concatenate([suit[:, [0, 1]], suit[:, [1, 2]], suit[:, [2, 0]]])
    once = {}
    for a_, b_ in ends:
        once[(min(a_, b_), max(a_, b_))] = once.get((min(a_, b_), max(a_, b_)), 0) + 1
    line = np.array(sorted({i for pair, n in once.items() if n == 1 for i in pair if off[i] < .105 and rest[i, 2] > .255}), int)
    # The edge above its seat is what is left of the cloth's leg holes, ragged and high at its hips, where it showed as tears: the edge
    # itself, and nothing else, is taken down and in, well inside its seat. The cloth above keeps its shape, so there is no ledge there.
    hem = np.array(sorted({i for pair, n in once.items() if n == 1 for i in pair if rest[i, 2] < .135 and w[i, INDEX["hips"]] + w[i, INDEX["spine"]] > .5}), int)
    if len(hem):
        rest[hem, :2] = np.array([.013, 0]) + (rest[hem, :2] - np.array([.013, 0])) * .84
        rest[hem, 2] = np.minimum(rest[hem, 2], .052)
    if len(line):
        q = np.arctan2(rest[line, 1], rest[line, 0] - .002)
        rest[line] = np.stack([.002 + .055 * np.cos(q), .058 * np.sin(q), .2765 - .007 * np.cos(q)], 1)
        fixed = np.zeros(len(rest), bool)
        fixed[line] = True
        loose = cloth & ~fixed & (np.hypot(rest[:, 0] - .004, rest[:, 1]) < .125) & (rest[:, 2] > .235)
        pairs = np.concatenate([ends, ends[:, ::-1]])
        pairs = pairs[loose[pairs[:, 0]]]
        for _ in range(24):
            total, count = np.zeros_like(rest), np.zeros(len(rest))
            np.add.at(total, pairs[:, 0], rest[pairs[:, 1]])
            np.add.at(count, pairs[:, 0], 1)
            rest[count > 0] = rest[count > 0] * .4 + total[count > 0] / count[count > 0, None] * .6
    skin = faces[(~cloth)[faces].all(1)]
    sides = np.concatenate([skin[:, [0, 1]], skin[:, [1, 2]], skin[:, [2, 0]]])
    seen = {}
    for a_, b_ in sides:
        seen[(min(a_, b_), max(a_, b_))] = seen.get((min(a_, b_), max(a_, b_)), 0) + 1
    rim = [(a_, b_) for a_, b_ in sides if seen[(min(a_, b_), max(a_, b_))] == 1 and rest[a_, 2] < .372 and rest[b_, 2] < .372 and rest[a_, 0] < .058 and rest[b_, 0] < .058]    # round the back and sides: under its chin the neck itself shows
    group = {}
    def root(i):
        while group.setdefault(i, i) != i:
            group[i] = group[group[i]]
            i = group[i]
        return i
    for a_, b_ in rim:
        group[root(a_)] = root(b_)
    size_of = {}
    for a_, b_ in rim:
        size_of[root(a_)] = size_of.get(root(a_), 0) + 1
    rim = [(a_, b_) for a_, b_ in rim if size_of[root(a_)] >= 12]         # the opening under its head, not a pinhole in its skin
    top, foot = np.array([.026, 0, .356]), np.array([.004, 0, .262])
    # Its neck is the colour of the skin at that edge, not of its hands: the two are one skin.
    edge = np.array(sorted({i for pair in rim for i in pair}))
    fair = edge[(rest[edge, 0] < .0) & (tone[edge, 2] > .45)] if len(edge) else edge    # the skin below its hair, at the back
    fair = fair[tone[fair].sum(1) >= np.median(tone[fair].sum(1))] if len(fair) else fair
    nape = np.median(tone[fair], 0) if len(fair) else hands
    more, new_p, new_c, new_w, new_f, rings = {}, [], [], [], [], 5
    def under(i):
        if i not in more:
            more[i] = len(rest) + len(new_p)
            first = max(.298, rest[i, 2] - .036)
            for t, z, r in ((.5, None, None), (1, first, .0475), (1, max(.297, first - .008), .047), (1, max(.296, first - .014), .043), (1, max(.295, first - .018), .034)):    # in to its neck, down it a little, then inside it above its shoulders
                on = foot + (top - foot) * ((z or first) - foot[2]) / (top[2] - foot[2])
                out = rest[i] - np.array([on[0], on[1], rest[i, 2]])
                out[2] = 0
                wide = r or .045
                to = np.array([on[0], on[1], z or first]) + out / max(1e-9, np.linalg.norm(out)) * wide
                q = rest[i] + (to - rest[i]) * t
                share = np.zeros(len(ALL))
                up, low = np.clip((q[2] - .290) / .05, 0, 1), np.clip((.298 - q[2]) / .034, 0, 1)
                share[INDEX["head"]], share[INDEX["neck"]], share[INDEX["chest"]] = up, (1 - up) * (1 - low), (1 - up) * low
                # Under its jaw the skin goes with its head: hung between head and neck it would stretch into a flat flap
                # either side of its throat when its head tips back. Behind, it goes with the neck as the neck's own skin does.
                front = min(1, max(0, (rest[i, 0] + .004) / .030))
                share = share * (1 - front) + np.eye(len(ALL))[INDEX["head"]] * front
                new_p.append(q)
                new_c.append(tone[i] + (nape - tone[i]) * (.5 if z is None else 1))
                new_w.append(w[i] * .5 + share * .5 if z is None else share)
        return more[i]
    for a_, b_ in rim:
        a1, b1 = under(a_), under(b_)
        new_f += [[b_, a_, a1], [b_, a1, b1]]
        for k in range(rings - 1):
            new_f += [[b1 + k, a1 + k, a1 + k + 1], [b1 + k, a1 + k + 1, b1 + k + 1]]
    if new_p:
        rest, tone, w = np.concatenate([rest, new_p]), np.concatenate([tone, new_c]), np.concatenate([w, new_w])
        cloth, faces = np.concatenate([cloth, np.zeros(len(new_p), bool)]), np.concatenate([faces, new_f])
        came = np.concatenate([came, np.full((len(new_p), 3), np.nan)])    # new skin has no place on the picture: it is painted
        places = np.concatenate([places, np.zeros((len(new_f), 3, 2))])
        # The cut edge is ragged; it and the skin either side of it are evened out, so that no crack shows where they meet.
        soft = np.zeros(len(rest), bool)
        soft[edge] = True
        for i in more.values():
            soft[i:i + 3] = True
        mine = faces[(~cloth)[faces].all(1)]
        pairs = np.concatenate([mine[:, [0, 1]], mine[:, [1, 2]], mine[:, [2, 0]]])
        pairs = np.concatenate([pairs, pairs[:, ::-1]])
        pairs = pairs[soft[pairs[:, 0]]]
        for _ in range(12):
            for what in ("rest", "tone"):
                v = rest if what == "rest" else tone
                total, count = np.zeros_like(v), np.zeros(len(v))
                np.add.at(total, pairs[:, 0], v[pairs[:, 1]])
                np.add.at(count, pairs[:, 0], 1)
                v[count > 0] = v[count > 0] * .5 + total[count > 0] / count[count > 0, None] * .5
    if new_p:
        # Each new face looks out from its neck. The game lights both sides of its skin by the way a face looks, so one that looked
        # in would be lit from inside: a dark flap under its jaw.
        made = faces[-len(new_f):]
        mid = rest[made].mean(1)
        along = np.clip((top[2] - mid[:, 2]) / (top[2] - foot[2]), 0, 1)[:, None]
        away = mid - (top + (foot - top) * along)
        looks = np.cross(rest[made[:, 1]] - rest[made[:, 0]], rest[made[:, 2]] - rest[made[:, 0]])
        wrong = (looks * away).sum(1) < 0
        made[wrong] = made[wrong][:, ::-1]
        print("SKIRT turned", int(wrong.sum()), "of", len(made))
    size, n = CRAWL["size"], len(points)
    hair = np.median(tone[:n][~cloth[:n] & (points[:, 0] < .22 * size) & (points[:, 2] > .55 * size) & (points[:, 2] < .85 * size)], 0)
    under = hairline(rest)[:, None] * (~cloth)[:, None]
    tone = tone + (hair - tone) * under
    parts = []
    for look, mine in (("suit", cloth), ("skin", ~cloth)):
        kept = mine[faces].all(1)                                       # a face between cloth and skin is neither: it only stretches
        keep = faces[kept]
        used, back = np.unique(keep, return_inverse=True)
        obj, colours = mesh_of(rest[used], back.reshape(-1, 3), "Baby " + look), tone[used]
        if look == "skin":
            HAIRY[obj.name] = hairline
        if look == "skin":
            # A face shows the picture where none of its corners has been given another colour: its face, ears and scalp. The rest is
            # painted by corner as before: the hair brought down its nape, and the skin carried on in to its neck.
            with np.errstate(invalid="ignore"):
                own = ~(np.abs(tone - came).max(1) < .03)
            painted = own[keep].any(1)
            PICTURED[obj.name] = (np.where(painted[:, None, None], -1, places[kept]).reshape(-1, 2), np.where(painted[:, None, None], tone[keep], 1).reshape(-1, 3))
            print("PICTURE shows on", int((~painted).sum()), "of", len(keep), "faces")
        colours = np.clip(colours * 1.25, 0, 1) if look == "suit" else colours    # its knitting darkens the cloth
        parts.append((obj, look, (lambda c: lambda p, n: c)(colours), w[used]))
    return parts, hands, np.median(tone[cloth], 0) * 1.25, hair, nape


def hand_shares(obj, side):
    p, _ = arrays(obj.data)
    j = lambda n: np.array(JOINT[n + side][2])
    w = np.zeros((len(p), len(ALL)))
    f = np.array(JOINT["tips" + side][3]) - j("hand")
    f /= np.linalg.norm(f)
    along = (p - j("hand")) @ f
    step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)
    one, two = (j("fingers") - j("hand")) @ f, (j("tips") - j("hand")) @ f
    tips, fingers, palm = step(along, two - .006, two + .007), step(along, one - .008, one + .007), step(along, -.030, .010)
    a, d = j("thumb"), np.array(JOINT["thumb" + side][3]) - j("thumb")
    t = ((p - a) @ d) / (d @ d)
    off = np.linalg.norm(p - a - np.clip(t, 0, 1)[:, None] * d, axis=1)
    thumb = step(t, .0, .40) * (off < .0145) * (1 - step(along, .058, .064))
    w[:, INDEX["foreArm" + side]] = 1 - palm
    w[:, INDEX["hand" + side]] = palm * (1 - fingers)
    w[:, INDEX["fingers" + side]] = palm * fingers * (1 - tips)
    w[:, INDEX["tips" + side]] = palm * fingers * tips
    w *= (1 - thumb)[:, None]
    w[:, INDEX["thumb" + side]] = thumb
    return w


def shade(parts):
    """Soft shadow where parts of it are close: under the chin, inside the elbows, between fingers. Kept in the colours."""
    scene = bpy.context.scene
    was = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.world = scene.world or bpy.data.worlds.new("Soft")
    scene.world.light_settings.distance = .06
    out = []
    for obj, *_ in parts:
        attr = obj.data.color_attributes.new("Shade", "FLOAT_COLOR", "POINT")
        obj.data.color_attributes.active_color = attr
        if not obj.data.materials:
            m = bpy.data.materials.new("Clay")
            m.use_nodes = True
            obj.data.materials.append(m)
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        got = np.empty(len(obj.data.vertices) * 4)
        attr.data.foreach_get("color", got)
        # Smoothed over the skin, so that no single corner in a crease is left as a dark speck.
        out.append(np.clip(relaxed(obj, got.reshape(-1, 4)[:, :1] + 1e-6, 2, False)[:, 0], 0, 1))
    scene.render.engine = was
    return out


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def pictured(places, path, most=1024):
    """Writes the part of its skin's picture that is worn, with a white band along the top for skin that is only painted, and gives
    back what takes a place on the picture as it came (or -1, -1 for nowhere) to its place on this one."""
    picture = PICTURE["from"]
    high, wide = picture.shape[:2]
    on = np.concatenate(places)
    on = on[on[:, 0] >= 0]
    x0, y0 = np.maximum(0, np.floor(on.min(0) * (wide, high)).astype(int) - 8)
    x1, y1 = np.minimum((wide, high), np.ceil(on.max(0) * (wide, high)).astype(int) + 8)
    by = max(1, -(-max(x1 - x0, y1 - y0) // most))
    x1, y1 = x0 + (x1 - x0) // by * by, y0 + (y1 - y0) // by * by
    small = picture[y0:y1, x0:x1].reshape((y1 - y0) // by, by, (x1 - x0) // by, by, 3).mean((1, 3))
    band = 16
    whole = np.concatenate([small, np.ones((band, small.shape[1], 3))])           # rows go upward, as the picture's do
    image = bpy.data.images.new("Baby skin", whole.shape[1], whole.shape[0], alpha=False)
    image.pixels.foreach_set(np.concatenate([whole, np.ones(whole.shape[:2] + (1,))], 2).astype(np.float32).ravel())
    image.filepath_raw, image.file_format = path, "WEBP"
    image.save()
    print("PICTURE", whole.shape[1], "x", whole.shape[0], "from", x1 - x0, "x", y1 - y0, os.path.getsize(path), "bytes")
    def cut(uv):
        there = uv[:, :1] >= 0
        at = (uv * (wide, high) - (x0, y0)) / by / (whole.shape[1], whole.shape[0])
        return np.where(there, at, (.5, 1 - band / 2 / whole.shape[0]))
    return cut


def save(path):
    """What the game reads: for each look, corners in whole numbers. See nursery-baby in baby-rig.ts for the order."""
    parts = build()
    dark = shade(parts)
    looks = {}
    for (obj, look, paint, w), ao in zip(parts, dark):
        mesh = obj.data
        mesh.calc_loop_triangles()
        tri = np.empty(len(mesh.loop_triangles) * 3, int)
        mesh.loop_triangles.foreach_get("vertices", tri)
        p, n = arrays(mesh)
        tone = np.clip(paint(p, n), 0, 1)
        ao = np.clip(.42 + .58 * ao / max(.01, np.quantile(ao, .9)), 0, 1)
        if look == "eye":
            ao = ao * 0 + 1
        if obj.name in LIT:
            ao = np.maximum(ao, .84)
        if look == "skin" and obj.name.startswith("Baby"):          # its head: its hands keep the shadow between their fingers
            ao = np.maximum(ao, .76)                                    # its chin lifts off its throat: the shadow there stays a soft one
            # Its eyelids are modelled lower than the game holds them, and throw shade down its cheeks that is not there with its eyes open.
            ao = np.maximum(ao, .95 * ((p[:, 0] > .070) & (p[:, 2] > .338) & (p[:, 2] < .408)))
        warm = np.stack([ao ** .75, ao, ao ** 1.12], 1) if look == "skin" else ao[:, None]
        colour, uv = np.clip(tone * warm, 0, 1), np.zeros((len(p), 2))
        if look == "suit":
            # Its knitting is laid on from the front, the side or above, whichever a face looks to most; corners between are kept twice.
            t = tri.reshape(-1, 3)
            flat = np.abs(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])).argmax(1)
            keys, tri = np.unique((t * 3 + flat[:, None]).ravel(), return_inverse=True)
            corner, axis = keys // 3, keys % 3
            p, n, colour, w = p[corner], n[corner], colour[corner], w[corner]
            uv = np.stack([np.where(axis == 0, p[:, 1], p[:, 0]), np.where(axis == 2, p[:, 1], p[:, 2])], 1) / .10
        if look == "skin" and obj.name.startswith("Baby"):
            # The game's sun is hard, and skin is not: lit by each face's own slope, the hollows beside its nose go grey, with an edge
            # like a tear's track from the corner of each eye. So the light sees its face as rounder than it is. Its shape is unchanged.
            t = tri.reshape(-1, 3)
            ends = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
            ends = np.concatenate([ends, ends[:, ::-1]])
            soft = np.clip((p[:, 0] - .062) / .016, 0, 1) * np.clip((p[:, 2] - .330) / .012, 0, 1) * np.clip((.412 - p[:, 2]) / .012, 0, 1)
            round_ = n.copy()
            for _ in range(24):
                total = np.zeros_like(round_)
                np.add.at(total, ends[:, 0], round_[ends[:, 1]])
                total = round_ * .4 + total / np.maximum(1e-9, np.linalg.norm(total, axis=1))[:, None] * .6
                round_ = total / np.maximum(1e-9, np.linalg.norm(total, axis=1))[:, None]
            n = n + (round_ - n) * soft[:, None]
            n = n / np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]
        if look == "skin":
            uv -= 1                                                     # nowhere on the picture: it is painted
        if obj.name in PICTURED:
            place, paint_ = PICTURED[obj.name]
            order_ = np.empty(len(mesh.loop_triangles) * 3, int)
            mesh.loop_triangles.foreach_get("loops", order_)
            place, paint_ = place[order_], paint_[order_]
            shown = np.clip(paint_ * warm[tri], 0, 1)
            keys, tri = np.unique(np.concatenate([tri[:, None], np.round(place * 8192), np.round(shown * 255)], 1).astype(np.int64), axis=0, return_inverse=True)
            tri = tri.ravel()
            corner = keys[:, 0]
            p, n, w, colour, uv = p[corner], n[corner], w[corner], keys[:, 3:] / 255, keys[:, 1:3] / 8192
        dull = np.clip(HAIRY[obj.name](p) * 1.6, 0, 1) if obj.name in HAIRY else np.zeros(len(p))
        looks.setdefault(look, []).append((p, n, colour, w, tri, uv, dull))
    head_, blob = [], b""
    cut = pictured([uv for list_ in looks.get("skin", []) for uv in [list_[5]]], os.path.splitext(path)[0] + ".webp") if PICTURE else None
    for look, list_ in looks.items():
        base, P, N, C, W, T, UV, DULL = 0, [], [], [], [], [], [], []
        for p, n, c, w, t, uv, dull in list_:
            P.append(p); N.append(n); C.append(c); W.append(w); T.append(t + base); UV.append(uv); DULL.append(dull)
            base += len(p)
        P, N, C, W, T = (np.concatenate(v) for v in (P, N, C, W, T))
        order = np.argsort(-W, 1)[:, :4]
        four = np.take_along_axis(W, order, 1)
        four = np.where(four < .01, 0, four)
        four = np.round(four / four.sum(1, keepdims=True) * 255)
        four[:, 0] += 255 - four.sum(1)
        order = np.where(four > 0, order, 0)
        lo, size = P.min(0), (P.max(0) - P.min(0)).max()
        assert len(P) < 65536
        chunks = [np.round((P - lo) / size * 65535).astype("<u2").tobytes(), np.round(N * 127).astype("i1").tobytes(), np.round(C * 255).astype("u1").tobytes(), order.astype("u1").tobytes(), four.astype("u1").tobytes(), *([np.round(np.concatenate(UV) * 2048).astype("<i2").tobytes()] if look == "suit" else [np.round(cut(np.concatenate(UV)) * 32767).astype("<i2").tobytes()] if look == "skin" and cut else []), T.astype("<u2").tobytes()]
        if look == "skin":                                              # last, after its corners' order: how far each is from shining
            chunks.append(np.round(np.concatenate(DULL) * 255).astype("u1").tobytes())
        head_.append({"look": look, "corners": len(P), "indices": len(T), "low": [round(float(v), 6) for v in lo], "size": round(float(size), 6)})
        for c in chunks:
            blob += c + b"\0" * (-len(c) % 4)
        print("BABY", look, len(P), "corners", len(T) // 3, "triangles")
    text = json.dumps({"bones": [[b[0], b[1], [round(v, 5) for v in b[2]]] for b in ALL], "looks": head_}, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<I", len(text)) + text + blob)
    print("BABY", os.path.getsize(path))
    for obj, *_ in parts:
        bpy.data.objects.remove(obj)
