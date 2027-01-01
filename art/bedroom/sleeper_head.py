"""The sleeper's head, from a supplied model: teenage-boy-character.glb, a standing boy in a hoodie. His face and the shape of his hair are kept. Here they are cut from the
rest, smoothed, put on the sculpted neck, and his eyes are shut. What the model only had as a blurred picture (lids, lips, brows, nostrils) is sculpted and painted again.

sleeper_body.py calls `head` and `hair`; both stand as everything there does: facing +x, their left at +y, the middle of the head at the origin, in metres."""
import math, os, random
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import baby as clay
from baby import arrays, bell, limb, made, melted, rgb, thinned, wander

FROM = os.path.join(os.path.dirname(os.path.abspath(__file__)), "teenage-boy-character.glb")
SIZE, BACK, DOWN = .84, .038, .660                                     # how the model comes to the sleeper's size, and where
EYE, EYE_R = np.array((.0440, .0322, .0025)), .0135
MOUTH, NOSTRIL = -.0560, np.array((.0850, .0070, -.0345))
GROWN, MOVED = 1.07, np.array((-.004, 0, -.003))                       # all of the head is made a little small, then brought to its size and place; the neck is not
PART = -.016                                                           # the parting, to their right of the middle
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


small = lambda p: (np.asarray(p) - MOVED) / GROWN                      # from where a spot on him is to where it was while his head was made


def grown(obj):
    p, _ = arrays(obj.data)
    obj.data.vertices.foreach_set("co", (p * GROWN + MOVED).ravel())
    obj.data.update()
    return obj


class Source:
    """The supplied model, in the sleeper's place: its surface, and its colour at any spot."""
    def __init__(self):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=FROM)
        new = [o for o in bpy.data.objects if o not in before]
        self.obj = next(o for o in new if o.type == "MESH")
        mesh = self.obj.data
        mesh.transform(self.obj.matrix_world)
        self.obj.parent, self.obj.matrix_world = None, Matrix()
        node = next(n for n in mesh.materials[0].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node
        while node.type != "TEX_IMAGE":
            node = next(i for i in node.inputs if i.type == "RGBA" and i.links).links[0].from_node
        w, h = node.image.size
        dots = np.empty(w * h * 4, np.float32)
        node.image.pixels.foreach_get(dots)
        self.dots = dots.reshape(h, w, 4)[:, :, :3]
        p, _ = arrays(mesh)
        p = np.stack([-p[:, 1] * SIZE - BACK, p[:, 0] * SIZE, p[:, 2] * SIZE - DOWN], 1)
        mesh.vertices.foreach_set("co", p.ravel())
        mesh.update()
        mesh.calc_loop_triangles()
        t, l = np.empty(len(mesh.loop_triangles) * 3, int), np.empty(len(mesh.loop_triangles) * 3, int)
        mesh.loop_triangles.foreach_get("vertices", t)
        mesh.loop_triangles.foreach_get("loops", l)
        uv = np.empty(len(mesh.loops) * 2)
        mesh.uv_layers[0].data.foreach_get("uv", uv)
        self.p, self.t, self.uv = p, t.reshape(-1, 3), uv.reshape(-1, 2)[l].reshape(-1, 3, 2)
        self.tree = BVHTree.FromPolygons(p.tolist(), self.t.tolist())
        ask = np.array([(.06, k * y, z) for k in (-1, 1) for y in (.030, .040, .048) for z in (-.022, -.030, -.040)])
        self.tone = np.median(self.raw(ask), 0)                           # his cheeks, which are made the colour of the sleeper's arm

    def raw(self, p):
        near, face = np.empty((len(p), 3)), np.empty(len(p), int)
        for i, q in enumerate(p.tolist()):
            at, _, f, _ = self.tree.find_nearest(q)
            near[i], face[i] = at, f
        a, b, c = (self.p[self.t[face, k]] for k in range(3))
        u, v, w = b - a, c - a, near - a
        uu, uv, vv, wu, wv = (u * u).sum(1), (u * v).sum(1), (v * v).sum(1), (w * u).sum(1), (w * v).sum(1)
        d = np.where(np.abs(uu * vv - uv * uv) < 1e-20, 1, uu * vv - uv * uv)
        s, t = np.clip((vv * wu - uv * wv) / d, 0, 1), np.clip((uu * wv - uv * wu) / d, 0, 1)
        at = self.uv[face, 0] * (1 - s - t)[:, None] + self.uv[face, 1] * s[:, None] + self.uv[face, 2] * t[:, None]
        h, w_, _ = self.dots.shape
        x, y = np.clip(at[:, 0] * w_ - .5, 0, w_ - 1.001), np.clip(at[:, 1] * h - .5, 0, h - 1.001)
        i, j = x.astype(int), y.astype(int)
        x, y = (x - i)[:, None], (y - j)[:, None]
        D = self.dots
        return (D[j, i] * (1 - x) + D[j, i + 1] * x) * (1 - y) + (D[j + 1, i] * (1 - x) + D[j + 1, i + 1] * x) * y


def neck_line(p):
    """How far over the cut through his neck a spot is: below it are the hood and the T-shirt."""
    return p[:, 2] + .112 + .375 * (p[:, 0] - .018)


def lumps(p):
    """Where his own ears were: little more than bumps, which make way for sculpted ones."""
    return np.clip(1.5 * np.maximum(*(bell(p, (.000, k * .074, -.016), (.016, .016, .018)) for k in (-1, 1))), 0, 1)


def round_ear(p):
    """Where his hair is tucked back round an ear, all but its top."""
    return np.exp(-((p[:, 0] + .003) / .0175) ** 4 - ((p[:, 2] + .0140) / .0215) ** 4)


def lobed(u, v, w):
    """The bottom of an ear, which narrowed to a point, made a round, soft lobe: shorter, fuller and thicker. The rest of it stays as it is."""
    low = min(1, max(0, -v / .030))
    if not low:
        return u, v, w
    half = .0172 if u + .0040 * low ** 1.5 > 0 else .0135
    across = (u + .0040 * low ** 1.5) / (1 - .36 * low ** 1.3)            # where it would be if the ear did not narrow
    r = min(1, math.hypot(across / half, low))
    full = ((1 - low ** 2.5) ** .4 + 1e-4) / (math.sqrt(1 - low ** 2) + 1e-4) * (1 - .20 * low ** 1.5)
    fat = .0016 * float(step(low, .30, .75)) * math.sqrt(max(0, 1 - r ** 4))
    return across * full - .0030 * low ** 1.5, v + .0045 * low ** 2.5, w + (fat if w >= 0 else -fat)


def ear(k):
    """An ear, as a relief over its own outline: u runs to the back of the head, v up and w outwards. The rim curls round from the front, the second fold lies inside it, then the bowl."""
    rings, spokes, bm = 26, 84, bmesh.new()
    def place_(u, v, w):
        a, lean = math.radians(27), math.radians(-11)                     # it stands out at the back, and leans back at the top
        u, v = u * math.cos(lean) - v * math.sin(lean) * -1, v * math.cos(lean) + u * math.sin(lean) * -1
        u += .0125
        return Vector((.0085 - (u * math.cos(a) - w * math.sin(a)), k * (.0705 + u * math.sin(a) + w * math.cos(a)), -.0095 + v))
    def relief(u, v, r, turn):
        sweep = step(turn, -75, -35) * (1 - step(turn, 150, 185))
        h = .0036 * sweep * math.exp(-((r - .89) / .085) ** 2) - .0016 * sweep * math.exp(-((r - .735) / .07) ** 2)
        h += .0032 * step(turn, -80, -45) * (1 - step(turn, 70, 110)) * math.exp(-((r - .56) / .10) ** 2)
        h -= .0068 * math.exp(-((u + .0025) / .0064) ** 2 - ((v + .0025) / .0092) ** 2)
        h += .0048 * math.exp(-((u + .0112) / .0030) ** 2 - ((v + .0040) / .0046) ** 2)                # the flap in front of the bowl, and the knob below it
        h += .0024 * math.exp(-((u - .0015) / .0036) ** 2 - ((v + .0140) / .0032) ** 2)
        return h + .0014 * math.exp(-((u + .003) / .007) ** 2 - ((v + .0235) / .006) ** 2)
    sides = []
    for front in (True, False):
        rows = []
        for i in range(rings + 1):
            r, row = i / rings, []
            for j in range(spokes if i else 1):
                t = 2 * math.pi * j / spokes
                turn = (math.degrees(t) + 90) % 360 - 90
                v = r * math.sin(t) * (.0285 if math.sin(t) > 0 else .0300)
                low = max(0, -v / .030)
                u = r * math.cos(t) * (.0172 if math.cos(t) > 0 else .0135) * (1 - .36 * low ** 1.3) * (1 + .10 * max(0, v / .0285)) - .0040 * low ** 1.5
                edge = math.sqrt(max(0, 1 - r ** 8))
                row.append(bm.verts.new(place_(*lobed(u, v, (relief(u, v, r, turn) + .0014) * edge if front else -.0030 * edge))))
            rows.append(row)
        sides.append(rows)
    for rows, out in zip(sides, (1, -1)):
        for i in range(rings):
            for j in range(spokes):
                a, b, c, d = rows[i][j % len(rows[i])], rows[i][(j + 1) % len(rows[i])], rows[i + 1][(j + 1) % spokes], rows[i + 1][j]
                bm.faces.new((a, d, c) if i == 0 else (a, d, c, b))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    return thinned(made(bm), 2200)


def hairy(p, colour):
    """1 in his hair, 0 on his skin, told by its colour: but not the eyes, brows, nostrils and mouth."""
    light = colour @ np.array((.3, .59, .11))
    face = (p[:, 0] > .028) & (np.abs(p[:, 1]) < .066) & (p[:, 2] < np.where(p[:, 1] > .045, .0125, .022))
    return (1 - step(light, .44, .56)) * ~face * (neck_line(p) > -.004)


def lash_line(y):
    return EYE[2] - .0052 + .0040 * (y / .0145) ** 2 + .0005 * (y / .0145)


def lips(y):
    """How high the line between the lips is, and how far they are parted."""
    return MOUTH + .0010 * np.cos(y / .0052) * np.exp(-(y / .011) ** 2) - 2.0 * y ** 2, .0005 * np.clip(1 - (y / .012) ** 2, 0, 1)


def head(skin_tone, rosy, lip, hair_tone, joints, index):
    V, source = (lambda *a: Vector(a)), Source()
    bm = bmesh.new()
    bm.from_mesh(source.obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    cut = bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(.018, 0, -.112), plane_no=Vector((.375, 0, 1)).normalized(), clear_inner=True)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    face = made(bm)
    bpy.data.objects.remove(source.obj)
    soft = face.modifiers.new("Soft", "SUBSURF")
    soft.levels = 2
    clay.settle(face)
    p, _ = arrays(face.data)
    tree = BVHTree.FromPolygons(p.tolist(), [list(f.vertices) for f in face.data.polygons])

    # The neck, its cords and the collar bones, as they were: the T-shirt and the duvet lie over them.
    blobs = limb(V(-.024, 0, -.085), V(-.036, 0, -.150), .0545, .0475, 7) + limb(V(-.036, 0, -.150), V(-.042, 0, -.215), .0475, .0520, 6)
    for k in (-1, 1):
        blobs += limb(V(-.018, k * .034, -.095), V(-.006, k * .016, -.200), .0165, .0140, 9)
        blobs += limb(V(.002, k * .016, -.206), V(-.030, k * .110, -.212), .0125, .011, 8)
        blobs += limb(V(-.044, k * .020, -.140), V(-.050, k * .088, -.222), .0300, .0150, 12)        # from the neck out to the shoulders
    blobs += [(V(-.045, 0, -.240), (.060, .105, .045)), (V(-.060, 0, -.195), (.042, .070, .045))]
    blobs = [(Vector(small(q)), tuple(v / GROWN for v in r) if hasattr(r, "__len__") else r / GROWN) for q, r, *_ in blobs]
    bm = bmesh.new()
    bm.from_mesh(face.data)
    neck = melted(blobs, .0025, 20)
    bm.from_mesh(neck.data)
    both = made(bm)
    bpy.data.objects.remove(neck)
    bpy.data.objects.remove(face)
    for kind, name in (("REMESH", "One"), ("SMOOTH", "Rest")):
        m = both.modifiers.new(name, kind)
        if kind == "REMESH":
            m.mode, m.voxel_size = "VOXEL", .0017
        else:
            m.iterations, m.factor = 10, .5
        clay.settle(both)
    p, _ = arrays(both.data)                                          # where the two meet there is a ledge, most of all under the ears: it is rubbed away
    band, rub = both.vertex_groups.new(name="Join"), both.modifiers.new("Rub", "SMOOTH")
    for i, k in enumerate(np.maximum(np.exp(-((neck_line(p) + .002) / .020) ** 4), lumps(p))):
        if k > .01:
            band.add([i], float(k), "REPLACE")
    rub.vertex_group, rub.iterations, rub.factor = "Join", 200, .5
    clay.settle(both)
    both.vertex_groups.clear()
    # Back on to his own face, which melting wore down a little, and eased into the neck.
    p, n = arrays(both.data)
    keep = step(neck_line(p), .018, .038) * (1 - lumps(p))
    for i in np.nonzero(keep > 0)[0]:
        at, *_ = tree.find_nearest(p[i])
        if at is not None and (at - Vector(p[i])).length < .004:
            p[i] += (np.array(at) - p[i]) * keep[i]

    x, y, z = p.T
    front = step(x, .030, .048)
    for k in (-1, 1):                                                   # lids: down over the eyes, with a fold above and an edge along the lashes
        d = p - EYE * (1, k, 1)
        r = np.linalg.norm(d, axis=1)
        near = np.exp(-(np.abs(d[:, 1]) / .0170) ** 4 - (np.abs(d[:, 2]) / .0112) ** 4) * (d[:, 0] > 0)
        lower = d[:, 2] < lash_line(d[:, 1] * k) - EYE[2]
        p += d / np.maximum(r, 1e-6)[:, None] * (np.clip(EYE_R + .0010 - lower * .0009 - r, -.0015, .02) * near)[:, None]
        across = np.exp(-(d[:, 1] / .0160) ** 6) * (d[:, 0] > 0)
        p[:, 0] -= .0014 * np.exp(-((z - lash_line(d[:, 1] * k)) / .0012) ** 2) * across
        p[:, 0] -= .0011 * np.exp(-((z - EYE[2] - .0088 + .0035 * (d[:, 1] / .0165) ** 2) / .0015) ** 2) * across
        p[:, 2] += .0042 * bell(p, NOSTRIL * (1, k, 1), (.0060, .0030, .0038))
        p[:, 0] += front * .0026 * bell(p, (.082, k * .0125, -.0300), (.05, .0045, .0055))         # the wings of the nose
    p[:, 1] += np.sign(y) * (np.minimum(np.abs(y), .0695) - np.abs(y)) * round_ear(p)
    line, gap = lips(y)
    wide = np.exp(-(y / .0215) ** 4)
    p[:, 0] += front * wide * (.0019 * np.exp(-((z - line - gap - .0040) / .0040) ** 2) + .0031 * np.exp(-((z - line + gap + .0050) / .0050) ** 2) - .0028 * np.exp(-((z - line) / (.0015 + gap)) ** 2))
    p[:, 0] -= front * .0012 * np.exp(-(y / .0034) ** 2 - ((z - MOUTH - .0120) / .0048) ** 2)
    p[:, 0] -= front * .0022 * np.exp(-(y / .016) ** 2 - ((z - MOUTH + .0165) / .0050) ** 2)
    both.data.vertices.foreach_set("co", p.ravel())
    both.data.update()
    skull = clay.faired(both, 15000, lambda p: step(p[:, 0], .025, .045) * step(p[:, 2], -.085, -.070) * (1 - step(p[:, 2], .020, .035)))

    ears = [grown(ear(k)) for k in (-1, 1)]

    freckle = np.random.default_rng(3)
    spots = [(freckle.normal(0, .032), freckle.normal(-.016, .010), freckle.uniform(.0006, .0012)) for _ in range(60)]

    def paint(p, n):
        p = small(p)
        x, y, z = p.T
        front, base = step(x, .025, .045), np.tile(rgb(skin_tone), (len(p), 1))
        own = source.raw(p)
        mine = hairy(p, own)
        seen = own * (rgb(skin_tone) / source.tone)
        skin = base + (seen - base) * (.80 * step(neck_line(p), .004, .026))[:, None]
        def wash(colour, k):
            nonlocal skin
            colour = rgb(colour) if isinstance(colour, str) else colour
            skin = skin + (colour - skin) * np.clip(k, 0, 1)[:, None]
        for k in (-1, 1):                                                # his open eyes and his mouth are only painted on: they go
            wash(base, 1.4 * np.exp(-(np.abs(y - k * EYE[1]) / .0205) ** 6 - (np.abs(z - EYE[2] + .0005) / .0100) ** 6) * front)
        wash(base, 1.4 * np.exp(-(y / .0330) ** 8 - (np.abs(z - MOUTH + .001) / .0115) ** 6) * front)
        wash("#b98570", .22 * np.clip(wander(p, 150, 17), 0, 1))
        wash("#8a5b48", .14 * np.clip(wander(p, 900, 23) - .15, 0, 1) * front)
        wash(rosy, .16 * bell(p, (.082, 0, -.028), (.05, .016, .013)))
        for k in (-1, 1):
            u = y * k - EYE[1]
            wash(rosy, .30 * bell(p, (.060, k * .041, -.026), (.05, .020, .015)) * front)
            wash("#c08878", .30 * bell(p, (.07, k * EYE[1], EYE[2] + .001), (.05, .016, .0085)) * front)
            wash("#9a6a6a", .26 * bell(p, (.07, k * .030, EYE[2] - .0110), (.05, .013, .0042)) * front)
            wash("#5e2f27", .90 * bell(p, NOSTRIL * (1, k, 1), (.0085, .0036, .0022)))
            across = np.exp(-(u / .0158) ** 6) * front
            wash("#33211a", .90 * np.exp(-((z - lash_line(u)) / .0012) ** 2) * across)
            wash("#8a5446", .40 * np.exp(-((z - EYE[2] - .0088 + .0035 * (u / .0165) ** 2) / .0012) ** 2) * across)
            t = (y * k - .0130) / .039                                   # brows, hair by hair, along his own
            high = .0158 + .0042 * np.sin(np.clip(t, 0, 1) * math.pi * .72) - .0040 * np.clip(t - .7, 0, 1) / .3
            thick = .0034 * np.clip(np.sin(np.clip(t * .9 + .12, 0, 1) * math.pi), 0, 1) ** .6
            wash(hair_tone, .78 * np.exp(-((z - high) / np.maximum(thick, 1e-4)) ** 2) * (t > 0) * (t < 1) * front * (.74 + .30 * np.sin((y * k * .55 - z) * 5200 + 7 * wander(p, 200, 2))))
        for fy, fz, r in spots:
            wash("#a06a4c", .24 * np.exp(-((y - fy) ** 2 + (z - fz) ** 2) / r ** 2) * front * (np.abs(fy) > .006))
        line, gap = lips(y)
        half = np.where(z > line, .0070, .0094)
        wash(lip, .72 * np.exp(-(y / .0222) ** 6) * np.clip(1.3 - np.abs((z - line) / half) ** 3, 0, 1) * front)
        wash("#4a1c1b", .92 * np.exp(-((z - line) / (.0011 + gap)) ** 2 - (y / .0200) ** 6) * front)
        return skin + (rgb("#3a281b") - skin) * mine[:, None]

    def ear_paint(p, n):
        out = np.tile(rgb(skin_tone), (len(p), 1))
        return out + (rgb(rosy) - out) * np.clip(.30 + .25 * wander(p, 60, 3), 0, 1)[:, None]

    def shares(p):
        w = np.zeros((len(p), joints))
        # All of the face and jaw go with the head. In bed that lies 27 mm nearer to the chest than here, and the whole neck takes that up, evenly.
        k = np.clip((neck_line(small(p)) + .098) / .098, 0, 1)
        w[:, index["head"]], w[:, index["chest"]] = k, 1 - k
        return w
    return [(grown(skull), "skin", paint, shares)] + [(e, "skin", ear_paint, shares) for e in ears], source


def hair(skull, source, tones, strands, joints, index):
    """Locks over the shape his hair has: each a soft ribbon that lies along it, away from the parting, and wears a picture of some forty hairs."""
    V, pick = (lambda *a: Vector(a)), random.Random(12)
    p, n = arrays(skull.data)
    p = small(p)
    tree = BVHTree.FromPolygons(p.tolist(), [list(f.vertices) for f in skull.data.polygons])
    mine = hairy(p, source.raw(p))
    faces = [list(f.vertices) for f in skull.data.polygons]
    def inside(face):
        return float(np.mean(mine[faces[face]]))

    def flow(q):
        """Down from the parting to both sides; forward over the brow, back behind the ears."""
        k = 1 if q.y > PART else -1
        aside, ahead = min(1, abs(q.y - PART) / .05), max(0, min(1, (q.x + .01) / .07))
        behind = max(0, min(1, (-q.x - .050) / .035))                     # the parting ends at the crown: behind it all of it falls
        return V(.95 * ahead - .55 * (1 - ahead), k * (1.15 - .55 * aside) * (1 - behind) + 2.5 * q.y * behind, -.30 - 1.1 * max(aside, behind) - .5 * max(0, -q.x / .1))

    base, light, dark = (Vector(rgb(c)) for c in tones)
    some = [f for f in range(len(faces)) if inside(f) > .6]
    areas = [skull.data.polygons[f].area for f in some]
    chosen = []
    for want, room, kind in ((620, .0062, "lock"), (50, .012, "stray")):
        got, tries = [], 0
        while len(got) < want and tries < 20000:
            tries += 1
            f = pick.choices(some, areas)[0] if tries % 50 else some[0]
            q = Vector(small(skull.data.polygons[f].center))
            if skull.data.polygons[f].normal.dot((q - V(-.03, 0, .01)).normalized()) < .45:
                continue                                                 # in under the edge of his hair, where a lock would only tangle
            if all((q - o).length > room for o in got):
                got.append(q)
        chosen += [(q, kind) for q in got]
    chosen.sort(key=lambda c: (c[1] != "lock", c[0].z - .25 * abs(c[0].y - PART)))                 # laid as tiles are, the top ones last
    bm, rows = bmesh.new(), 8
    shade, soft, place = bm.verts.layers.float_color.new("Lock"), bm.verts.layers.float_vector.new("Soft"), bm.verts.layers.float_vector.new("Place")
    for hit, kind in chosen:
        long, wide = (pick.uniform(.050, .085), pick.uniform(.0070, .0110)) if kind == "lock" else (pick.uniform(.040, .070), pick.uniform(.0030, .0050))
        curl = .30 * float(wander(np.array([hit]), 24, 41)[0]) + (pick.uniform(-.10, .10) if kind == "lock" else pick.uniform(-.5, .5))
        at, line, ups, out = hit.copy(), [], [], 0
        for i in range(rows):
            t = i / (rows - 1)
            near, nn, f, _ = tree.find_nearest(at)
            if ups and nn.dot(ups[-1]) < .55:
                break                                                    # round a corner, in under the edge
            if abs(near.y) > .05 and round_ear(np.array([near]))[0] > .45:
                break
            if inside(f) < .35:
                out += 1
                if out > 1:
                    break
            line.append(near + nn * (-.0008 + .0030 * math.sin(math.pi * min(1, .12 + t * .9)) + pick.uniform(0, .0004) + (.0012 * t * t if kind == "lock" else .012 * t * t)))
            ups.append(nn)
            g = flow(near)
            g = Matrix.Rotation(curl * (t - .2), 3, nn) @ (g - nn * g.dot(nn)).normalized()
            at = near + g * long / (rows - 1)
        if len(line) < 4:
            continue
        last = len(line) - 1
        for _ in range(3):
            line = [line[0]] + [(a + b * 2 + c) / 4 for a, b, c in zip(line, line[1:], line[2:])] + [line[-1]]
        glow, grey, lock, over, rings = pick.random(), pick.uniform(.90, 1.08), pick.randrange(4), pick.random() < .5, []
        for i, (q, up) in enumerate(zip(line, ups)):
            along, t = (line[min(last, i + 1)] - line[max(0, i - 1)]).normalized(), i / last
            side = along.cross(up)
            side = side.normalized() if side.length > 1e-4 else V(0, 1, 0)
            w = wide * (.80 + .20 * math.sin(math.pi * min(1, t * 1.2))) * (1 - .35 * t ** 3)
            tone = dark.lerp(base, min(1, .45 + t * 1.3)).lerp(light, glow ** 2 * (.12 + .40 * t)) * grey
            ring = []
            for a, h in ((-1, 0), (0, .26), (1, 0)):
                v = bm.verts.new(q + side * w * a + up * w * h)
                v[shade], v[soft] = (*tone, 1), (up + side * a * .35).normalized()
                v[place] = ((lock + .02 + .96 * (.5 + a * .5 * (-1 if over else 1))) * 124 / strands, .01 + .98 * t, 1)
                ring.append(v)
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for k in range(2):
                f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
                f.normal_update()
                if f.normal.dot(ups[0]) < 0:
                    f.normal_flip()
    locks = made(bm)

    def lock_paint(p, n):
        out = np.empty(len(p) * 4)
        locks.data.attributes["Lock"].data.foreach_get("color", out)
        return out.reshape(-1, 4)[:, :3]
    bm = bmesh.new()                                                    # lashes, on the edge of each lid, lying down over the cheek
    for k in (-1, 1):
        for i in range(24):
            u = -.0140 + .028 * i / 23
            y, z = k * (EYE[1] + u), lash_line(u)
            root, *_ = tree.ray_cast(V(.2, y, z), V(-1, 0, 0))
            tip = root + V(.60, k * (u / .0155) * .55 + pick.uniform(-.12, .12), -.64).normalized() * .0050 * (.55 + .45 * (u / .014 + 1) / 2) * pick.uniform(.8, 1.1)
            mid, o = root.lerp(tip, .55) + V(0, 0, -.0009), V(0, .00034, 0)
            v = [bm.verts.new(q) for q in (root - o, root + o, mid + o * .7, mid - o * .7, tip)]
            bm.faces.new((v[0], v[1], v[2], v[3]))
            bm.faces.new((v[3], v[2], v[4]))
    lashes = made(bm)
    # What is hair under the locks leaves the skin for a piece of its own: it should not shine as skin does.
    bm = bmesh.new()
    bm.from_mesh(skull.data)
    soft = bm.verts.layers.float_vector.new("Soft")
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    for v, way in zip(bm.verts, n):
        v[soft] = way
    if bm.verts.layers.deform:                                           # what the thinning went by, which would be taken for joints
        bm.verts.layers.deform.remove(bm.verts.layers.deform.active)
    gone = {f for f in range(len(faces)) if min(mine[v] for v in faces[f]) > .5}
    under = bm.copy()
    under.faces.ensure_lookup_table()
    bmesh.ops.delete(under, geom=[f for f in under.faces if f.index not in gone], context="FACES")
    scalp = made(under)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index in gone], context="FACES")
    bm.verts.layers.float_vector.remove(bm.verts.layers.float_vector["Soft"])
    bm.to_mesh(skull.data)
    bm.free()
    scalp_paint = lambda p, n: (np.array(dark) * .75 + np.array(base) * .25)[None] * (1 + .12 * wander(p, 160, 8))[:, None]
    whole = lambda p: np.eye(joints)[np.full(len(p), index["head"])]
    return [(scalp, "hair", scalp_paint, whole), (grown(locks), "hair", lock_paint, whole), (grown(lashes), "hair", lambda p, n: np.tile(rgb("#2b1c15"), (len(p), 1)), whole)]
