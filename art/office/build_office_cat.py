"""The home office's cat and its ball of yarn: writes src/assets/office/office-cat.glb.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/build_office_cat.py

Metres. The cat faces +x with z up and stands on z = 0; its yarn lies in front of it. It is one soft shape blended from
simple ones, turned into a mesh, and its fur is painted from where each spot is on the body, so it has no seams.
It bends at the joints in JOINTS; src/office/cat-moves.ts moves them.
"""
import json
import math
import os
import struct

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "src", "assets", "office", "office-cat.glb")
STEP, FACES, SIZE = .0025, 5400, 1024
YARN, YARN_R = np.array((.300, .030, .046)), .046
CAT_PART = .80                  # how much of the picture's height is fur; the yarn has the rest


# ------------------------------------------------------------------ soft shapes: how far a spot is from each
def smooth(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def ball(p, at, r):
    r = np.broadcast_to(np.asarray(r, float), 3)
    q = p - at
    near, slope = np.linalg.norm(q / r, axis=-1), np.linalg.norm(q / r ** 2, axis=-1)
    return near * (near - 1) / np.maximum(slope, 1e-9)


def limb(p, a, b, ra, rb):
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * t), t


def chain(p, spots, k):
    """Limbs end to end, and how far along the whole a spot is, 0 to 1."""
    far, along, best = None, None, None
    for i, (a, b) in enumerate(zip(spots, spots[1:])):
        d, t = limb(p, a[:3], b[:3], a[3], b[3])
        t = (i + t) / (len(spots) - 1)
        if far is None:
            far, along, best = d, t, d
        else:
            along, best = np.where(d < best, t, along), np.minimum(d, best)
            far = smooth(far, d, k)
    return far, along


def curve(spots, n):
    """A smooth line through these, as n + 1 spots."""
    s = np.array([spots[0], *spots, spots[-1]], float)
    out = []
    for u in np.linspace(0, len(spots) - 1, n + 1):
        i = min(int(u), len(spots) - 2)
        t, (a, b, c, d) = u - i, s[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


SPINE = curve([(-.175, .012, .070, .062), (-.090, .006, .082, .066), (.010, -.002, .086, .062), (.085, 0, .094, .051), (.130, .004, .122, .037)], 8)
TAIL = curve([(-.205, .006, .050, .022), (-.262, -.040, .024, .0175), (-.262, -.112, .018, .0165), (-.196, -.160, .017, .0155), (-.112, -.158, .016, .0135), (-.075, -.140, .016, .0105)], 14)
HEAD = Matrix.Translation((.172, .008, .150)) @ Matrix.Rotation(math.radians(9), 4, "Z") @ Matrix.Rotation(math.radians(20), 4, "Y")
LEGS = {                        # (x, y, z, how thick) from the body down
    "hind right": [(-.150, -.082, .040, .024), (-.150, -.092, .020, .0175), (-.075, -.096, .0165, .0150), (-.048, -.096, .0165, .0175)],
    "hind left": [(-.150, .082, .040, .024), (-.150, .092, .020, .0175), (-.075, .096, .0165, .0150), (-.048, .096, .0165, .0175)],
    "front right": [(.078, -.040, .078, .033), (.044, -.058, .032, .0235), (.120, -.050, .0175, .0165), (.186, -.044, .0165, .0175)],
    "front left": [(.082, .040, .080, .033), (.092, .064, .044, .0235), (.168, .058, .052, .0160), (.228, .044, .068, .0170)],
}


def in_head(p):
    back = np.array(HEAD.inverted())
    return p @ back[:3, :3].T + back[:3, 3]


def ear(q, side):
    """A hollow, leaning cone: `q` is in the head's own space."""
    foot, tip = np.array((-.008, side * .0255, .020)), np.array((-.012, side * .0400, .0690))
    up = (tip - foot) / np.linalg.norm(tip - foot)
    out = np.array((.50, side * .85, 0)) - up * (np.array((.50, side * .85, 0)) @ up)
    out /= np.linalg.norm(out)
    wide = np.cross(up, out)
    t = (q - foot) @ up / np.linalg.norm(tip - foot)
    half = np.maximum(.0245 * (1 - np.clip(t, 0, 1)) ** .72, .0016)
    u, v = (q - foot) @ wide, (q - foot) @ out
    shape = lambda grow, on: (np.sqrt((u / (half + grow)) ** 2 + ((v - on) / (half * .62 + grow)) ** 2) - 1) * half * .62
    whole = np.maximum(shape(0, 0), np.maximum(-t - .2, t - .97) * .049)
    hollow = np.maximum(shape(-.0004, .0058), (.10 - t) * .049)
    return np.maximum(whole, -hollow), hollow


def cat(p, parts=False):
    q = in_head(p)
    body, along = chain(p, SPINE, .012)
    for y in (-1, 1):
        body = smooth(body, ball(p, (-.146, .006 + y * .060, .062), (.068, .038, .058)), .013)
        body = smooth(body, ball(p, (.066, y * .036, .092), (.042, .028, .046)), .013)
    body = smooth(body, ball(p, (.112, .002, .082), (.034, .036, .036)), .024)       # the chest's ruff
    tail, tail_at = chain(p, TAIL, .003)
    far = smooth(body, tail, .016)
    legs = {}
    for name, spots in LEGS.items():
        d, t = chain(p, spots, .010)
        toe, way = np.array(spots[-1][:3]), np.array(spots[-1][:3]) - np.array(spots[-2][:3])
        way /= np.linalg.norm(way)
        side = np.cross((0, 0, 1), way)
        for k in (-1.5, -.5, .5, 1.5):
            d = smooth(d, ball(p, toe + way * (.0150 - .0022 * abs(k) ** 1.6) + side * k * .0078 - np.array((0, 0, .0035)), .0078), .0035)
        legs[name] = d, t
        far = smooth(far, d, .014)
    head = ball(q, (0, 0, 0), (.0450, .0415, .0385))
    for y in (-1, 1):
        head = smooth(head, ball(q, (.010, y * .0215, -.012), (.0270, .0215, .0215)), .010)
        head = smooth(head, ball(q, (.0410, y * .0088, -.0150), (.0135, .0115, .0100)), .006)
    head = smooth(head, ball(q, (.0370, 0, -.0235), (.0105, .0090, .0075)), .006)
    head = smooth(head, limb(q, (.018, 0, .014), (.0480, 0, -.0045), .0150, .0062)[0], .010)
    for y in (-1, 1):                                                                # sockets for the eyes
        head = -smooth(-head, ball(q, (.0400, y * .0205, .0055), (.0085, .0090, .0072)), .004)
    far = smooth(far, head, .016)
    ears, hollow = ear(q, -1)
    other, hole = ear(q, 1)
    ears, hollow = np.minimum(ears, other), np.minimum(hollow, hole)
    whole = np.maximum(smooth(far, ears, .005), .0006 - p[..., 2])
    return (whole, dict(q=q, body=body, along=along, tail=tail, tail_at=tail_at, legs=legs, head=head, ears=ears, hollow=hollow)) if parts else whole


def skin(field, low, step):
    """The surface where the field is nothing: a corner in every cell it passes through, a face over every edge it crosses."""
    inside = field < 0
    cells = [inside[i:inside.shape[0] - 1 + i, j:inside.shape[1] - 1 + j, k:inside.shape[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    crossed = np.logical_or.reduce(cells) & ~np.logical_and.reduce(cells)
    where = np.argwhere(crossed)
    number = np.full(crossed.shape, -1)
    number[crossed] = np.arange(len(where))
    total, hits = np.zeros((len(where), 3)), np.zeros(len(where))
    faces = []
    for axis in range(3):
        one = np.eye(3, dtype=int)[axis]
        u, v = np.eye(3, dtype=int)[(axis + 1) % 3], np.eye(3, dtype=int)[(axis + 2) % 3]
        for a in (0, 1):
            for b in (0, 1):
                at = where + a * u + b * v
                f, g = field[tuple(at.T)], field[tuple((at + one).T)]
                cut = (f < 0) != (g < 0)
                t = f[cut] / (f[cut] - g[cut])
                total[cut] += (at[cut] + t[:, None] * one)
                hits[cut] += 1
        f, g = inside[tuple(slice(None, -1) if i == axis else slice(None) for i in range(3))], inside[tuple(slice(1, None) if i == axis else slice(None) for i in range(3))]
        for flip in (False, True):
            at = np.argwhere(g & ~f if flip else f & ~g)
            at = at[(at[:, (axis + 1) % 3] > 0) & (at[:, (axis + 2) % 3] > 0)]
            quad = [number[tuple((at - x).T)] for x in (u + v, v, 0 * u, u)]
            faces.append(np.stack(quad[::-1] if flip else quad, 1))
    return low + step * total / hits[:, None], np.concatenate(faces)


# ------------------------------------------------------------------ the picture
rng = np.random.default_rng(7)
lattice = rng.random((64, 64, 64))


def noise(p):
    """Soft lumps, -1 to 1."""
    i = np.floor(p).astype(int)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                out = out + w * lattice[(i[..., 0] + a) % 64, (i[..., 1] + b) % 64, (i[..., 2] + c) % 64]
    return out * 2 - 1


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (np.asarray(b, float) - a) * t[..., None]


GINGER, DARK, CREAM, PINK = (208, 137, 76), (142, 74, 34), (243, 226, 200), (222, 150, 138)


def fur(p):
    """The colour of the coat at each spot: a ginger tabby."""
    _, on = cat(p, parts=True)
    q, wob = on["q"], noise(p * 38)
    base = np.broadcast_to(np.array(GINGER, float), p.shape) * (1 + .07 * noise(p * 22))[..., None]
    legs = np.stack([d for d, _ in on["legs"].values()])
    leg_at = np.take_along_axis(np.stack([t for _, t in on["legs"].values()]), legs.argmin(0)[None], 0)[0]
    legs = legs.min(0)
    every = np.stack([on["body"], on["tail"], legs, np.minimum(on["head"], on["ears"])])
    part = every.argmin(0)
    # Stripes: hoops round the body that thin out down its sides, rings on tail and legs, lines back over the head.
    lump, fine = noise(p * 17 + 5), noise(p * np.array((90, 260, 260)) + 3)
    hoop = np.sin(on["along"] * 2 * np.pi * 10.5 + 2.1 * wob + 1.1 * lump + 14 * np.abs(p[..., 1]))
    side = step(.030, .066, p[..., 2])
    stripe = step(.30, .85, hoop + .30 * fine + .22 * lump) * side * (part == 0) * (.72 + .28 * lump)
    middle = np.interp(p[..., 0], SPINE[:, 0], SPINE[:, 1])
    stripe = np.maximum(stripe, .85 * step(.0120, .0035, np.abs(p[..., 1] - middle) + .004 * wob + .003 * fine) * (part == 0) * step(.10, .13, p[..., 2]))
    base = mix(base, (232, 172, 108), .45 * step(.105, .045, p[..., 2]) * (part != 3))                  # paler down the sides
    stripe = np.maximum(stripe, .85 * step(.0, .7, np.sin(on["tail_at"] * 2 * np.pi * 7.5 + .8 * wob) + .3 * fine) * (part == 1))
    stripe = np.maximum(stripe, step(.90, .95, on["tail_at"]) * (part == 1))
    stripe = np.maximum(stripe, .62 * step(.3, .95, np.sin(leg_at * 2 * np.pi * 6.5 + 1.6 * wob) + .3 * fine) * (part == 2) * step(.88, .72, leg_at))
    brow = step(.25, .75, np.cos(q[..., 1] * 2 * np.pi / .0165 + .5 * wob)) * step(.006, .014, q[..., 2]) * step(.040, .030, q[..., 0])
    cheek = step(.3, .8, np.sin(q[..., 2] * 2 * np.pi / .0145 + 2.2 + 55 * q[..., 0])) * step(.024, .032, np.abs(q[..., 1])) * step(.012, .004, q[..., 2])
    stripe = np.maximum(stripe, np.maximum(brow, .8 * cheek) * (part == 3) * (on["head"] < on["ears"] + .001))
    out = mix(base, DARK, .74 * stripe)
    # Cream underneath, on the paws, the muzzle, the chin and round the eyes.
    pale = step(.034, .018, p[..., 2] + .004 * wob) * (part == 0) * step(.062, .050, np.abs(p[..., 1]))
    pale = np.maximum(pale, step(.80, .90, leg_at + .03 * wob) * (part == 2))
    pale = np.maximum(pale, step(.100, .124, p[..., 0]) * step(.105, .085, p[..., 2]) * (part == 0))
    muzzle = np.minimum(np.linalg.norm((q - (.044, 0, -.018)) / (.022, .024, .013), axis=-1), np.linalg.norm((np.stack([q[..., 0], np.abs(q[..., 1]), q[..., 2]], -1) - (.037, .0200, .0060)) / (.012, .0135, .0125), axis=-1))
    pale = np.maximum(pale, step(1.15, .80, muzzle + .10 * wob) * (part == 3))
    out = mix(out, CREAM, pale)
    # Pink inside the ears and on the nose; the mouth is a thin dark line.
    out = mix(out, PINK, step(.0012, -.0008, on["hollow"]) * (part == 3) * .85)
    nose = np.linalg.norm((q - (.0535, 0, -.0060)) / (.0055, .0056, .0042), axis=-1)
    out = mix(out, (196, 104, 96), step(1.1, .8, nose))
    lip = step(.0011, .0004, np.abs(q[..., 1])) * step(-.008, -.010, q[..., 2]) * step(-.021, -.018, q[..., 2]) * (q[..., 0] > .046)
    out = mix(out, (120, 66, 54), .8 * lip)
    rim = np.linalg.norm((np.stack([q[..., 0], np.abs(q[..., 1]), q[..., 2]], -1) - (.0400, .0205, .0055)) / (.0100, .0112, .0092), axis=-1)
    out = mix(out, (72, 40, 26), .85 * step(1.22, 1.02, rim) * (part == 3))
    # Hairs: fine streaks lying along the body, and darker where parts meet.
    lie = p * np.array((150, 620, 620)) + 1.5 * wob[..., None]
    hair = .6 * noise(lie) + .4 * noise(lie * 1.9 + 11)
    crease = np.ones(p.shape[:-1])
    for spots in LEGS.values():                                                        # the gaps between the toes
        toe, way = np.array(spots[-1][:3]), np.array(spots[-1][:3]) - np.array(spots[-2][:3])
        way /= np.linalg.norm(way)
        side = np.cross((0, 0, 1), way)
        ahead, off = (p - toe) @ way, (p - toe) @ side
        gap = np.minimum(np.abs(np.abs(off) - .0078), np.abs(off))
        crease = crease - .42 * step(.0016, .0004, gap) * step(.006, .013, ahead) * (np.linalg.norm(p - toe, axis=-1) < .032)
    return out * (1 + .24 * hair)[..., None] * crease[..., None]


BANDS = [(rng.normal(size=3), rng.uniform(-.012, .012), rng.uniform(.010, .017)) for _ in range(26)]
BANDS = [(a / np.linalg.norm(a), o, w) for a, o, w in BANDS]


def wound(p):
    """The yarn: which of its bands lies on top at each spot, how high, and where across a strand that is."""
    high, shade = np.zeros(p.shape[:-1]), np.zeros(p.shape[:-1])
    n = p / np.linalg.norm(p, axis=-1, keepdims=True) * YARN_R
    for i, (a, o, w) in enumerate(BANDS):
        across = n @ a - o
        on = np.abs(across) < w
        high = np.where(on, .0004 + .0022 * np.sqrt(np.clip(1 - (across / w) ** 2, 0, 1)), high * .85)
        strand = np.abs(np.sin(across * np.pi / .0030))
        twist = .10 * np.sin((n @ np.cross(a, (.31, .52, .79))) * 2600 + across * 2000)
        shade = np.where(on, (.52 + .48 * strand + twist) * step(1.0, .86, np.abs(across) / w) ** .3 * (.92 + .16 * ((i * 7) % 5) / 4), shade)
    return high, np.where(shade == 0, .5, shade)


def paint(mesh, colour, size):
    """Paints a mesh's part of the picture: for every dot, the spot on the surface it covers."""
    image, done = np.zeros((size, size, 3)), np.zeros((size, size), bool)
    mesh.calc_loop_triangles()
    uv = np.array([l.uv for l in mesh.uv_layers.active.data]) * size - .5
    at = np.array([v.co for v in mesh.vertices])
    spots, dots = [], []
    for tri in mesh.loop_triangles:
        t, c = uv[list(tri.loops)], at[list(tri.vertices)]
        lo, hi = np.maximum(np.floor(t.min(0)).astype(int) - 2, 0), np.minimum(np.ceil(t.max(0)).astype(int) + 3, size)
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        e, f = t[1] - t[0], t[2] - t[0]
        area = e[0] * f[1] - e[1] * f[0]
        if abs(area) < 1e-9:
            continue
        dx, dy = x - t[0, 0], y - t[0, 1]
        b, g = (dx * f[1] - dy * f[0]) / area, (dy * e[0] - dx * e[1]) / area
        out = np.maximum.reduce([-b, -g, b + g - 1]) * math.sqrt(abs(area))       # about how many dots outside the triangle
        w = np.clip(np.stack([1 - b - g, b, g], -1), 0, 1)
        w /= w.sum(-1, keepdims=True)
        for near in (False, True):
            use = (out <= .05) if near else (out > .05) & (out < 2.5) & ~done[y, x]
            spots.append((w @ c)[use])
            dots.append(np.stack([y[use], x[use]], 1))
            if near:
                done[y[use], x[use]] = True
    spots, dots = np.concatenate(spots), np.concatenate(dots)
    for i in range(0, len(spots), 200000):
        image[tuple(dots[i:i + 200000].T)] = np.clip(colour(spots[i:i + 200000]), 0, 255)
    return image


# ------------------------------------------------------------------ building it
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def thing(name, corners, faces, material, flat=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(c) for c in corners], [], [tuple(int(i) for i in f) for f in faces])
    mesh.materials.append(material)
    mesh.polygons.foreach_set("use_smooth", [not flat] * len(mesh.polygons))
    o = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(o)
    return o


# Each joint: what it hangs from and where it turns. All of them lie square to the cat, so a turn means the same for every one.
JOINTS = {
    "hips": (None, (-.140, 0, .060)), "chest": ("hips", (-.030, 0, .080)), "neck": ("chest", (.100, .002, .105)), "head": ("neck", (.145, .006, .138)),
    "ear left": ("head", HEAD @ Vector((-.008, .0255, .024))), "ear right": ("head", HEAD @ Vector((-.008, -.0255, .024))),
    "arm left": ("chest", (.084, .044, .080)), "fore left": ("arm left", (.092, .064, .044)), "paw left": ("fore left", (.168, .058, .052)),
    "arm right": ("chest", (.078, -.044, .078)), "fore right": ("arm right", (.044, -.058, .032)),
    **{f"tail {i + 1}": ("hips" if not i else f"tail {i}", TAIL[k][:3]) for i, k in enumerate((0, 3, 6, 10))},
}


def holds(p):
    """How much each joint carries each corner along, by which part of the body it is on."""
    _, on = cat(p, parts=True)
    ramp = lambda x, *at: [step(a, b, x) for a, b in at]
    names, far = list(JOINTS), {}
    trunk, back = on["body"], on["along"]
    c, n = ramp(back, (.35, .62), (.80, .96))
    share = {"hips": 1 - c, "chest": c - n, "neck": n}
    groups = [(trunk, share), (on["head"], {"head": np.ones(len(p))})]
    a, b, d = ramp(on["tail_at"], (.14, .28), (.36, .50), (.64, .78))
    groups.append((on["tail"], {"tail 1": 1 - a, "tail 2": a - b, "tail 3": b - d, "tail 4": d}))
    for name, (dist, t) in on["legs"].items():
        kind, side = name.split()
        if kind == "hind":
            groups.append((dist, {"hips": np.ones(len(p))}))
            continue
        root, bend, wrist = ramp(t, (.0, .16), (.26, .42), (.60, .74))
        wrist = wrist if side == "left" else 0 * wrist
        groups.append((dist, {"chest": 1 - root, f"arm {side}": root - bend, f"fore {side}": bend - wrist, **({"paw left": wrist} if side == "left" else {})}))
    for name, y in (("left", 1), ("right", -1)):
        groups.append((ear(on["q"], y)[0] - .002, {f"ear {name}": np.ones(len(p))}))
    near = np.stack([dist for dist, _ in groups])
    pull = np.exp(-(near - near.min(0)) / .0045)
    out = np.zeros((len(p), len(names)))
    for w, (_, share) in zip(pull / pull.sum(0), groups):
        for name, part in share.items():
            out[:, names.index(name)] += w * part
    return out


def look(name, colour=(1, 1, 1), rough=.8, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Base Color"].default_value = (*[(c / 255) ** 2.2 for c in colour], 1)
    if image:
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        m.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    return m


def only(*objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def tube(line, r, sides=5):
    line = np.asarray(line, float)
    corners, faces = [], []
    for i, at in enumerate(line):
        way = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]
        way /= np.linalg.norm(way)
        u = np.cross(way, (0, 0, 1) if abs(way[2]) < .9 else (1, 0, 0))
        u /= np.linalg.norm(u)
        v, thick = np.cross(u, way), r[i] if hasattr(r, "__len__") else r
        corners += [at + thick * (math.cos(a) * u + math.sin(a) * v) for a in np.arange(sides) * 2 * math.pi / sides]
        if i:
            faces += [((i - 1) * sides + k, (i - 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides, i * sides + k) for k in range(sides)]
    return corners, [f[::-1] for f in faces]


def orb(at, r, turn, across=10, down=6):
    corners, faces = [], []
    for j in range(down + 1):
        for i in range(across):
            a, b = 2 * math.pi * i / across, math.pi * j / down
            corners.append(turn @ Vector((at[0] + r[0] * math.cos(b), at[1] + r[1] * math.sin(b) * math.cos(a), at[2] + r[2] * math.sin(b) * math.sin(a))))
            if j:
                faces.append(((j - 1) * across + i, (j - 1) * across + (i + 1) % across, j * across + (i + 1) % across, j * across + i))
    return corners, faces


picture = bpy.data.images.new("Cat and yarn", SIZE, SIZE)
coat, wool = look("Fur", rough=.92, image=picture), look("Yarn", rough=.95, image=picture)

low, high = np.array((-.300, -.190, -.005)), np.array((.265, .125, .260))
grid = np.stack(np.meshgrid(*[np.arange(a, b, STEP) for a, b in zip(low, high)], indexing="ij"), -1)
field = np.concatenate([cat(part) for part in np.array_split(grid, 12)])
body = thing("Cat", *skin(field, low, STEP), coat)
print("Sculpted:", len(body.data.polygons), "faces")
only(body)
thin = body.modifiers.new("Fewer faces", "DECIMATE")
thin.ratio = FACES / (2 * len(body.data.polygons))
bpy.ops.object.modifier_apply(modifier=thin.name)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.006)
bpy.ops.object.mode_set(mode="OBJECT")
for l in body.data.uv_layers.active.data:
    l.uv = l.uv[0], l.uv[1] * CAT_PART

# The ball of yarn, and the end that has come off it.
across, down = 28, 16
corners, faces, uvs = [], [], []
for j in range(down + 1):
    for i in range(across + 1):
        a, b = 2 * math.pi * i / across, math.pi * j / down
        corners.append(YARN_R * np.array((math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b))))
        uvs.append((.004 + .60 * i / across, CAT_PART + .008 + (.188 * (1 - j / down))))
        if j and i:
            here = j * (across + 1) + i
            faces.append((here - across - 2, here - 1, here, here - across - 1))
corners = np.array(corners)
corners *= ((YARN_R - .0016 + wound(corners)[0]) / YARN_R)[:, None]
yarn = thing("Yarn", corners, faces, wool)
layer = yarn.data.uv_layers.new(name="UVMap")
for l in yarn.data.loops:
    layer.data[l.index].uv = uvs[l.vertex_index]

image = paint(body.data, fur, SIZE) + paint(yarn.data, lambda p: np.array((196, 44, 48)) * wound(p)[1][..., None] * (1 + .10 * noise(p * 700))[..., None], SIZE)
image[int(SIZE * .85):, int(SIZE * .70):] = (176, 38, 42)
full = np.ones((SIZE, SIZE, 4), np.float32)
full[..., :3] = image / 255
picture.pixels.foreach_set(full.ravel())
picture.pack()

end = curve([(.034, -.026, .012), (.0470, .002, -.008), (.0500, .020, -.034), (.075, .040, -.0445), (.060, .085, -.0445), (.005, .080, -.0445), (.000, .125, -.0445), (.055, .150, -.0445), (.085, .200, -.0445)], 32)
loops = [end]
for a, o, _ in BANDS[-3:]:                                                             # strands that stand a little proud
    u = np.cross(a, (.2, .5, .8))
    u /= np.linalg.norm(u)
    v, r = np.cross(a, u), math.sqrt(YARN_R ** 2 - o * o) + .0012
    loops.append(np.array([a * o + r * (math.cos(t) * u + math.sin(t) * v) for t in np.linspace(.4, 4.6, 18)]))
for n, line in enumerate(loops):
    o = thing("Strand" if n else "Loose end", *tube(line, .0017, 4), wool)
    layer = o.data.uv_layers.new(name="UVMap")
    for l in layer.data:
        l.uv = .85, .92
    if n:
        only(yarn, o)
        bpy.ops.object.join()
    else:
        loose = o
yarn.location = loose.location = YARN

# Eyes and whiskers.
extra = []
amber, black, white = look("Eye", (198, 150, 40), .08), look("Pupil", (10, 10, 12), .06), look("Whisker", (246, 242, 234), .5)
for y in (-1, 1):
    extra.append(thing("Eye", *orb((.0322, y * .0192, .0052), (.0092, .0092, .0084), HEAD, 20, 10), amber))
    extra.append(thing("Pupil", *orb((.0378, y * .0206, .0054), (.0048, .0044, .0062), HEAD, 24, 12), black))
    for i in range(5):
        root, out = Vector((.0470, y * .0125, -.0135 - .0022 * (i % 3))), Vector((.010 - .008 * i, y * (.056 - .004 * abs(i - 2)), .010 - .0065 * i))
        line = [HEAD @ (root + out * t + Vector((0, 0, -.010 * t * t))) for t in np.linspace(0, 1, 5)]
        extra.append(thing("Whisker", *tube(line, np.linspace(.00055, .00025, 5), 3), white))
weights = [holds(np.array([v.co for v in body.data.vertices]))] + [np.tile([float(n == "head") for n in JOINTS], (len(o.data.vertices), 1)) for o in extra]
only(body, *extra)
bpy.ops.object.join()
weights = np.concatenate(weights)
assert len(weights) == len(body.data.vertices)

bones = bpy.data.objects.new("Joints", bpy.data.armatures.new("Joints"))
scene.collection.objects.link(bones)
only(bones)
bpy.ops.object.mode_set(mode="EDIT")
for name, (parent, at) in JOINTS.items():
    bone = bones.data.edit_bones.new(name)
    bone.head, bone.tail = Vector(at), Vector(at) + Vector((0, .02, 0))
    bone.parent = bones.data.edit_bones[parent] if parent else None
bpy.ops.object.mode_set(mode="OBJECT")
for i, name in enumerate(JOINTS):
    group = body.vertex_groups.new(name=name)
    for v in np.nonzero(weights[:, i] > .01)[0]:
        group.add([int(v)], float(weights[v, i]), "REPLACE")
body.parent = bones
body.modifiers.new("Joints", "ARMATURE").object = bones

only(body, bones, yarn, loose)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_image_format="WEBP", export_image_quality=70, export_animations=False, export_skins=True, export_rest_position_armature=True,
                          export_yup=True)


def tighten(path):
    """Directions, places on the picture and joint weights as small whole numbers: the game reads them as they are."""
    data = open(path, "rb").read()
    size = struct.unpack("<I", data[12:16])[0]
    doc, blob = json.loads(data[20:20 + size]), data[28 + size:]
    views = [blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in doc["bufferViews"]]
    done = set()
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        for name, wide, kind, code, most in (("NORMAL", 3, "<i1", 5120, 127), ("TEXCOORD_0", 2, "<u2", 5123, 65535), ("WEIGHTS_0", 4, "<u1", 5121, 255)):
            if name not in prim["attributes"] or prim["attributes"][name] in done:
                continue
            done.add(prim["attributes"][name])
            accessor = doc["accessors"][prim["attributes"][name]]
            values = np.frombuffer(views[accessor["bufferView"]], "<f4").reshape(-1, wide)
            assert np.abs(values).max() < 1.0001 and (most == 127 or values.min() > -.0001), name
            whole = np.zeros((len(values), 4 if wide == 3 else wide), kind)
            whole[:, :wide] = np.round(values * most)
            if name == "WEIGHTS_0":                                                    # they have to add up exactly
                whole[np.arange(len(whole)), whole.argmax(1)] += (255 - whole.astype(int).sum(1)).astype("u1")
            views[accessor["bufferView"]] = whole.tobytes()
            doc["bufferViews"][accessor["bufferView"]]["byteStride"] = whole.shape[1] * whole.itemsize
            accessor.update(componentType=code, normalized=True)
            accessor.pop("min", None), accessor.pop("max", None)
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted({*doc.get(key, []), "KHR_mesh_quantization"})
    out = b""
    for v, part in zip(doc["bufferViews"], views):
        v.update(byteOffset=len(out), byteLength=len(part))
        out += part + b"\0" * (-len(part) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(out)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(out), b"BIN\0") + out)


tighten(OUT)
for o in (body, yarn):
    o.data.calc_loop_triangles()
print("Cat:", len(body.data.loop_triangles), "triangles, yarn:", len(yarn.data.loop_triangles), "| file", round(os.path.getsize(OUT) / 1e6, 3), "MB")
