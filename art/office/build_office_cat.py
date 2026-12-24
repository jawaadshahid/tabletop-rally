"""The home office's cat and its ball of yarn: writes src/assets/office/office-cat.glb.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/build_office_cat.py

Metres. The cat faces +x with z up and stands on z = 0; its yarn lies in front of it. It is one soft shape blended from
simple ones, turned into a mesh, and its fur is painted from where each spot is on the body, so it has no seams.
It is sculpted half crouching, its legs neither folded nor stretched, because the game does both: it bends at the joints in
JOINTS, and src/office/cat-moves.ts moves them. Add "-- --quick" for a rough one in a few seconds.
"""
import json
import math
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "src", "assets", "office", "office-cat.glb")
QUICK = "--quick" in sys.argv
STEP, FACES, SIZE = (.0036, 6400, 1024) if QUICK else (.0022, 7200, 1536)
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


SPINE = curve([(-.170, 0, .108, .034), (-.126, 0, .113, .047), (-.055, 0, .115, .0455), (.018, 0, .106, .0520), (.078, 0, .111, .0450), (.120, 0, .132, .0350), (.148, 0, .150, .0310)], 12)
TAIL = curve([(-.196, 0, .112, .0165), (-.240, -.018, .084, .0140), (-.263, -.060, .048, .0130), (-.260, -.110, .025, .0125), (-.228, -.150, .018, .0120), (-.180, -.169, .017, .0110), (-.132, -.165, .016, .0080)], 24)
HEAD = Matrix.Translation((.181, 0, .167)) @ Matrix.Rotation(math.radians(14), 4, "Y")
LEGS = {                        # (x, y, z, how thick) from the body down; each corner is a joint
    **{f"hind {name}": [(-.116, y * .032, .112, .036), (-.052, y * .048, .080, .0290), (-.146, y * .050, .054, .0135), (-.080, y * .053, .0155, .0120), (-.062, y * .053, .0148, .0140)] for name, y in (("left", 1), ("right", -1))},
    **{f"front {name}": [(.090, y * .031, .114, .030), (.036, y * .040, .068, .0205), (.121, y * .043, .027, .0130), (.146, y * .042, .0160, .0142)] for name, y in (("left", 1), ("right", -1))},
}


def in_head(p):
    back = np.array(HEAD.inverted())
    return p @ back[:3, :3].T + back[:3, 3]


def ear(q, side):
    """A hollow, leaning cone: `q` is in the head's own space."""
    foot, tip = np.array((-.010, side * .0275, .022)), np.array((-.010, side * .0445, .0760))
    up = (tip - foot) / np.linalg.norm(tip - foot)
    out = np.array((.62, side * .78, 0)) - up * (np.array((.62, side * .78, 0)) @ up)
    out /= np.linalg.norm(out)
    wide = np.cross(up, out)
    t = (q - foot) @ up / np.linalg.norm(tip - foot)
    half = np.maximum(.0265 * (1 - np.clip(t, 0, 1)) ** .66, .0016)
    u, v = (q - foot) @ wide, (q - foot) @ out
    shape = lambda grow, on: (np.sqrt((u / (half + grow)) ** 2 + ((v - on) / (half * .62 + grow)) ** 2) - 1) * half * .62
    whole = np.maximum(shape(0, 0), np.maximum(-t - .2, t - .97) * .054)
    hollow = np.maximum(shape(-.0004, .0062), (.10 - t) * .054)
    return np.maximum(whole, -hollow), hollow


def egg(p, at, r, down=0.0, out=0.0):
    """A ball stretched to `r`, its front end turned down and outwards by so many degrees."""
    turn = np.array((Matrix.Rotation(math.radians(out), 3, "Z") @ Matrix.Rotation(math.radians(down), 3, "Y")))
    return ball((p - at) @ turn, 0, r)


def cat(p, parts=False):
    q = in_head(p)
    slim = p * np.array((1, 1.07, 1))
    body, along = chain(slim, SPINE, .010)
    body = smooth(body, egg(p, (-.030, 0, .088), (.105, .046, .032)), .026)                  # the belly
    body = smooth(body, ball(p, (.112, 0, .100), (.030, .034, .036)), .020)                   # the ruff
    hams, blades = {}, {}
    for name, y in (("left", 1), ("right", -1)):
        hams[name] = egg(p, (-.100, y * .039, .096), (.062, .0340, .048), 34, y * 6)
        blades[name] = egg(p, (.074, y * .029, .122), (.036, .0150, .033), 42, y * -6)
        blades[name] = smooth(blades[name], egg(p, (.062, y * .040, .094), (.037, .0170, .024), -44, y * -10), .012)
    tail, tail_at = chain(p, TAIL, .003)
    far = body
    for name in hams:
        far = smooth(smooth(far, hams[name], .014), blades[name], .011)
    far = smooth(far, tail, .014)
    legs = {}
    for name, spots in LEGS.items():
        d, t = chain(p, spots, .007)
        toe, way = np.array(spots[-1][:3]), np.array(spots[-1][:3]) - np.array(spots[-2][:3])
        way = np.array((way[0], way[1], 0)) / np.hypot(way[0], way[1])
        side = np.cross((0, 0, 1), way)
        d = smooth(d, ball(p, toe + way * .004, (.0170, .0150, .0125)), .006)
        for k in (-1.5, -.5, .5, 1.5):
            d = smooth(d, ball(p, toe + way * (.0150 - .0022 * abs(k) ** 1.6) + side * k * .0076 - np.array((0, 0, .0045)), (.0088, .0068, .0080)), .0028)
        legs[name] = d, t
        far = smooth(far, d, .011)
    head = ball(q, (-.002, 0, .002), (.0465, .0435, .0395))
    for y in (-1, 1):
        head = smooth(head, ball(q, (.006, y * .0260, -.012), (.0290, .0215, .0235)), .010)   # cheeks
        head = smooth(head, ball(q, (.0445, y * .0090, -.0155), (.0135, .0120, .0100)), .005)  # where the whiskers grow
        head = smooth(head, ball(q, (.0260, y * .0190, .0150), (.0160, .0120, .0085)), .008)   # brows
    head = smooth(head, ball(q, (.0400, 0, -.0250), (.0105, .0095, .0075)), .006)
    head = smooth(head, limb(q, (.018, 0, .014), (.0520, 0, -.0045), .0150, .0060)[0], .009)
    for y in (-1, 1):                                                                # sockets for the eyes
        head = -smooth(-head, ball(q, (.0430, y * .0212, .0050), (.0088, .0096, .0078)), .004)
    far = smooth(far, head, .015)
    ears, hollow = ear(q, -1)
    other, hole = ear(q, 1)
    ears, hollow = np.minimum(ears, other), np.minimum(hollow, hole)
    whole = np.maximum(smooth(far, ears, .005), .0006 - p[..., 2])
    return (whole, dict(q=q, body=body, along=along, hams=hams, blades=blades, tail=tail, tail_at=tail_at, legs=legs, head=head, ears=ears, hollow=hollow)) if parts else whole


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


GINGER, PALE, DARK, CREAM, PINK = (204, 143, 89), (231, 192, 142), (140, 73, 36), (240, 227, 206), (214, 150, 138)
# The stripes down each side: where along the back each starts, how it leans, how wide it is and how far down it goes.
STRIPES = {side: [(.045 + .076 * i + rng.uniform(-.018, .018), rng.uniform(-.060, .015), rng.uniform(.0085, .0150), rng.uniform(.60, 1.05), rng.uniform(0, 9), rng.random() < .45) for i in range(12)] for side in (-1, 1)}


def bars(x, every, wide, soft=.12):
    """1 on dark bars that take up `wide` of each step, 0 between them."""
    off = np.abs((x / every) % 1 - .5) * 2
    return step(wide + soft, wide - soft, off)


def fur(p):
    """The colour of the coat at each spot: a ginger tabby, seen mostly from above."""
    _, on = cat(p, parts=True)
    q, wob, lump, fine = on["q"], noise(p * 38), noise(p * 17 + 5), noise(p * np.array((90, 260, 260)) + 3)
    legs = np.stack([d for d, _ in on["legs"].values()])
    leg_at = np.take_along_axis(np.stack([t for _, t in on["legs"].values()]), legs.argmin(0)[None], 0)[0]
    legs = legs.min(0)
    ham, blade = np.minimum(*on["hams"].values()), np.minimum(*on["blades"].values())
    trunk = np.minimum(np.minimum(on["body"], blade), ham)
    part = np.stack([trunk, on["tail"], legs, np.minimum(on["head"], on["ears"])]).argmin(0)
    trunk_, tail_, legs_, head_ = (part == i for i in range(4))
    # Ticked: every hair is pale at its root and ginger at its tip, so the coat is never one flat colour.
    lie = p * np.array((150, 620, 620)) + 1.5 * wob[..., None]
    hair = .6 * noise(lie) + .4 * noise(lie * 1.9 + 11)
    base = mix(np.broadcast_to(np.array(GINGER, float), p.shape), PALE, np.clip(.30 + .75 * hair + .22 * lump, 0, 1) * .75)
    spine = np.interp(p[..., 0], SPINE[:, 0], SPINE[:, 2])
    off, down = np.abs(p[..., 1]), np.arctan2(np.abs(p[..., 1]), np.maximum(p[..., 2] - spine, -.2)) / np.pi            # 0 on the back, 1 under the belly
    base = mix(base, PALE, .60 * step(.42, .74, down) * trunk_)                                                            # paler down the flanks
    # Along the back: one dark line, frayed, with a thinner broken one on either side.
    ragged = off + .0032 * wob + .0022 * fine
    dark = step(.0088, .0040, ragged) * step(-.35, .15, lump + .9)
    dark = np.maximum(dark, .75 * step(.0042, .0016, np.abs(ragged - .0175 - .004 * lump)) * step(-.30, .25, noise(p * np.array((55, 9, 9)) + 21)))
    dark = dark * step(.128, .108, p[..., 0])
    # Down the sides: narrow stripes that wander, thin out and here and there divide.
    for side, stripes in STRIPES.items():
        here, ribs = (p[..., 1] * side > 0) * trunk_, np.zeros(p.shape[:-1])
        for at, lean, wide, low, seed, forked in stripes:
            sway = .020 * noise(np.stack([down * 5 + seed, on["along"] * 3 + seed, 0 * down + seed], -1)) + .006 * wob
            away = on["along"] - at - lean * down - sway
            if forked:
                away = np.minimum(np.abs(away - .020 * step(.26, .50, down)), np.abs(away + .016 * step(.26, .50, down)))
            half = wide * step(.055, .13, down) * step(low, low - .42, down) * (.80 + .35 * lump)
            ribs = np.maximum(ribs, step(.0065, -.0040, np.abs(away) - half + .0045 * fine))
        dark = np.maximum(dark, ribs * here * np.clip(.86 + .30 * noise(p * 30 + 60), .35, 1))
    # The haunches carry arcs of their own, the tail rings and a dark tip, the legs bars.
    ring_ = np.hypot(p[..., 0] + .092, (p[..., 2] - .070) * 1.1)
    arcs = bars(ring_ + .0045 * wob + .003 * fine, .0195, .34, .20) * step(.012, .026, ring_) * step(.082, .064, ring_)
    dark = np.where((ham < on["body"] - .001) & trunk_, np.maximum(.35 * dark, .80 * arcs), dark) * trunk_
    dark = np.maximum(dark, .85 * bars(on["tail_at"] + .006 * wob + .003 * fine, .092, .42, .16) * tail_)
    dark = np.maximum(dark, step(.90, .95, on["tail_at"]) * tail_)
    dark = np.maximum(dark, .62 * bars(leg_at + .012 * wob + .008 * fine, .115, .32, .20) * legs_ * step(.76, .62, leg_at))
    # The face: an M over the eyes that runs back over the head in lines, and two lines across each cheek.
    x, y, z = q[..., 0], np.abs(q[..., 1]), q[..., 2]
    crown = step(.35, .80, np.cos((y + .0016 * wob) * 2 * np.pi / .0135)) * step(.010, .020, z) * step(.046, .038, x + .5 * np.abs(y - .012)) * step(.029, .024, y)
    temple = step(.0034, .0012, np.abs(z - .004 + .55 * (x - .02) * -1 + .0012 * wob - .010 * (y > .036))) * step(.026, .032, y) * step(.036, .026, x) * step(-.030, -.010, x)
    jaw = step(.0030, .0010, np.abs(z + .0135 - .45 * (.012 - x) + .0012 * wob)) * step(.028, .034, y) * step(.024, .016, x) * step(-.030, -.012, x)
    dark = np.maximum(dark, np.maximum(.95 * crown, .75 * np.maximum(temple, jaw)) * head_ * (on["head"] < on["ears"] + .001))
    out = mix(base, DARK, np.clip(dark, 0, 1) * (.82 + .14 * hair))
    # Cream: underneath, the feet, the muzzle, the chin and round the eyes.
    pale = step(.80, .93, down + .03 * wob) * trunk_ * step(.12, .10, p[..., 0])
    pale = np.maximum(pale, step(.74, .83, leg_at + .025 * wob) * legs_)
    pale = np.maximum(pale, step(.106, .126, p[..., 0]) * step(.118, .098, p[..., 2] + .004 * wob) * trunk_)
    muzzle = np.minimum(np.linalg.norm((q - (.047, 0, -.019)) / (.022, .025, .0135), axis=-1), np.linalg.norm((np.stack([x, y, z], -1) - (.040, .0205, .0055)) / (.012, .0145, .0135), axis=-1))
    pale = np.maximum(pale, step(1.15, .80, muzzle + .10 * wob) * head_)
    out = mix(out, CREAM, pale * (.93 + .07 * hair))
    # Pink inside the ears, with pale hairs across, and on the nose; the mouth is a thin dark line.
    inside = step(.0012, -.0008, on["hollow"]) * head_
    out = mix(out, PINK, inside * .80)
    out = mix(out, CREAM, inside * .55 * step(.10, .55, noise(q * np.array((260, 260, 60)) + 4)) * step(.058, .040, z))
    out = mix(out, DARK, .55 * step(.0030, .0008, np.abs(on["hollow"])) * head_ * step(.036, .050, z))
    nose = np.linalg.norm((q - (.0575, 0, -.0060)) / (.0052, .0058, .0042), axis=-1)
    out = mix(out, (190, 108, 98), step(1.1, .8, nose))
    lip = step(.0011, .0004, y) * step(-.008, -.010, z) * step(-.022, -.018, z) * (x > .048)
    out = mix(out, (120, 66, 54), .8 * lip)
    rim = np.linalg.norm((np.stack([x, y, z], -1) - (.0430, .0212, .0050)) / (.0102, .0118, .0098), axis=-1)
    out = mix(out, (58, 34, 24), .88 * step(1.10, .98, rim) * step(.0125, .0165, y) * head_)
    # Darker between the toes and where the legs meet the body.
    crease = 1 - .20 * step(.006, 0, np.abs(legs - trunk)) * (np.maximum(legs, trunk) < .008)
    for spots in LEGS.values():
        toe, way = np.array(spots[-1][:3]), np.array(spots[-1][:3]) - np.array(spots[-2][:3])
        way = np.array((way[0], way[1], 0)) / np.hypot(way[0], way[1])
        side = np.cross((0, 0, 1), way)
        ahead, aside = (p - toe) @ way, (p - toe) @ side
        gap = np.minimum(np.abs(np.abs(aside) - .0076), np.abs(aside))
        crease = crease - .45 * step(.0015, .0004, gap) * step(.007, .014, ahead) * (np.linalg.norm(p - toe, axis=-1) < .032)
    return out * (1 + .16 * hair)[..., None] * crease[..., None]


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
def corner(leg, i):
    return LEGS[leg][i][:3]


JOINTS = {
    "hips": (None, (-.126, 0, .112)), "loin": ("hips", (-.066, 0, .122)), "chest": ("loin", (.004, 0, .116)), "ribs": ("chest", (.022, 0, .104)),
    "neck": ("chest", (.098, 0, .122)), "head": ("neck", (.150, 0, .152)),
    "ear left": ("head", HEAD @ Vector((-.010, .0275, .026))), "ear right": ("head", HEAD @ Vector((-.010, -.0275, .026))), "eyes": ("head", HEAD @ Vector((.0400, 0, .0050))),
    **{f"{joint} {side}": (parent if parent == "chest" else f"{parent} {side}", corner(f"front {side}", i)) for side in ("left", "right") for i, (joint, parent) in enumerate((("arm", "chest"), ("fore", "arm"), ("paw", "fore")))},
    **{f"{joint} {side}": (parent if parent == "hips" else f"{parent} {side}", corner(f"hind {side}", i)) for side in ("left", "right") for i, (joint, parent) in enumerate((("thigh", "hips"), ("shank", "thigh"), ("foot", "shank")))},
    **{f"tail {i + 1}": ("hips" if not i else f"tail {i}", TAIL[k][:3]) for i, k in enumerate(range(0, 24, 4))},
}


def holds(p, edges):
    """How much each joint carries each corner along, by which part of the body it is on; then evened out over the skin."""
    _, on = cat(p, parts=True)
    ramp = lambda x, *at: [step(a, b, x) for a, b in at]
    names, groups = list(JOINTS), []
    l, c, n = ramp(on["along"], (.14, .34), (.34, .56), (.68, .86))
    swell = .85 * step(.34, .48, on["along"]) * step(.72, .56, on["along"])
    groups.append((on["body"], {"hips": 1 - l, "loin": l - c, "chest": (c - n) * (1 - swell), "ribs": (c - n) * swell, "neck": n}))
    groups.append((on["head"], {"head": np.ones(len(p))}))
    cuts = ramp(on["tail_at"], *[(i / 6 - .05, i / 6 + .05) for i in range(1, 6)])
    groups.append((on["tail"], {f"tail {i + 1}": (cuts[i - 1] if i else 1) - (cuts[i] if i < 5 else 0) for i in range(6)}))
    for name, (dist, t) in on["legs"].items():
        kind, side = name.split()
        a, b = ramp(t, (.18, .32), (.44, .56)) if kind == "hind" else ramp(t, (.24, .42), (.60, .73))
        first, second, third = (f"{k} {side}" for k in (("thigh", "shank", "foot") if kind == "hind" else ("arm", "fore", "paw")))
        groups.append((dist, {first: 1 - a, second: a - b, third: b}))
    for side in ("left", "right"):
        groups.append((on["hams"][side] + .002, {f"thigh {side}": .62 * np.ones(len(p)), "hips": .38 * np.ones(len(p))}))
        groups.append((on["blades"][side] + .002, {f"arm {side}": .50 * np.ones(len(p)), "chest": .50 * np.ones(len(p))}))
    for name, y in (("left", 1), ("right", -1)):
        groups.append((ear(on["q"], y)[0] - .002, {f"ear {name}": np.ones(len(p))}))
    near = np.stack([dist for dist, _ in groups])
    pull = np.exp(-(near - near.min(0)) / .0052)
    out = np.zeros((len(p), len(names)))
    for w, (_, share) in zip(pull / pull.sum(0), groups):
        for name, part in share.items():
            out[:, names.index(name)] += w * part
    # Skin slides: share it out between neighbours, but not on the head and the feet, which keep their shape.
    firm = step(.55, .95, out[:, [names.index(k) for k in ("head", "paw left", "paw right", "foot left", "foot right", "ear left", "ear right")]].max(1))[:, None]
    for _ in range(9):
        total, count = np.zeros_like(out), np.zeros(len(p))
        for a, b in (edges.T, edges.T[::-1]):
            np.add.at(total, a, out[b])
            np.add.at(count, a, 1)
        out = out * firm + (1 - firm) * (.5 * out + .5 * total / np.maximum(count, 1)[:, None])
    # The game reads four for each corner.
    least = np.sort(out, 1)[:, -4][:, None]
    out = np.where(out >= least, out, 0)
    return out / out.sum(1, keepdims=True)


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

low, high = np.array((-.300, -.195, -.005)), np.array((.262, .100, .262))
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
    extra.append(thing("Eye", *orb((.0350, y * .0198, .0052), (.0099, .0099, .0094), HEAD, 24, 12), amber))
    extra.append(thing("Pupil", *orb((.0384, y * .0217, .0068), (.0066, .0062, .0072), HEAD, 24, 12), black))
    for i in range(6):
        root, out = Vector((.0505, y * .0130, -.0135 - .0022 * (i % 3))), Vector((.014 - .010 * i, y * (.060 - .004 * abs(i - 2.5)), .012 - .0062 * i))
        line = [HEAD @ (root + out * t + Vector((0, 0, -.012 * t * t))) for t in np.linspace(0, 1, 5)]
        extra.append(thing("Whisker", *tube(line, np.linspace(.00050, .00018, 5), 3), white))
    for i in range(3):                                                                              # and over the eyes
        line = [HEAD @ (Vector((.0330, y * .0190, .0150)) + Vector((.010 - .008 * i, y * (.012 + .008 * i), .034 - .004 * i)) * t + Vector((-.010, 0, 0)) * t * t) for t in np.linspace(0, 1, 4)]
        extra.append(thing("Whisker", *tube(line, np.linspace(.00040, .00015, 4), 3), white))
sides = np.array([e.vertices for e in body.data.edges])
weights = [holds(np.array([v.co for v in body.data.vertices]), sides)] + [np.tile([float(n == ("eyes" if o.name.startswith(("Eye", "Pupil")) else "head")) for n in JOINTS], (len(o.data.vertices), 1)) for o in extra]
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
