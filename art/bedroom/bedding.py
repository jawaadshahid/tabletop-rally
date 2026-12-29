"""The bed and what lies on it that does not move: mattress, pillows, the long pillow down its side, and the heap of clothes the
duvet has slid down over. The duvet and whoever is under it are the game's (src/bedroom/duvet-view.ts), from the same heights cars drive on."""
import math
import random

import bmesh
from mathutils import Matrix, Vector, noise

import making
from making import FRONT, U, Maker, linear, ring, toned
from pieces import MID, MODELS, PINE, WHITE, data, grid, model, on, plan, room_kit, where, wrapped

BED = {k: v * U + MID[i % 2] for i, (k, v) in enumerate((k, data["hazards"]["bed"][k]) for k in ("x0", "y0", "x1", "y1"))}
TOP = data["hazards"]["bed"]["z"] * U
skip = lambda *_: None
MODELS.update({"duvet": skip, "Clothes heap": skip})      # the duvet is the game's; what is under it where it has slid off is heap(), below


def cushion(m, x, y, z, w, d, thick, turn, material, colour, dent=None, piping=None, tile=None, n=22):
    """A pillow lying flat: plump in the middle, its corners like ears, its sides drawn in between them. `dent` is where a head has
    pressed it down: (across, along, how deep), across and along from -1 to 1."""
    c, s = math.cos(turn), math.sin(turn)
    def spot(u, v, under=False):
        a, b = 2 * u - 1, 2 * v - 1
        px, py = a * (1 - .07 * (1 - b * b) * abs(a) ** 3) * w / 2, b * (1 - .09 * (1 - a * a) * abs(b) ** 3) * d / 2
        lift = thick * (max(0, 1 - a * a) * max(0, 1 - b * b)) ** .36 + .004 * math.sin(a * 7 + b * 3) * (1 - a ** 4) * (1 - b ** 4)
        if dent:
            lift -= dent[2] * math.exp(-(((a - dent[0]) / .42) ** 2 + ((b - dent[1]) / .62) ** 2))
        return on(x + px * c - py * s, y + px * s + py * c, z + (.004 if under else .012 + lift))
    ease = [.5 - .5 * math.cos(math.pi * i / n) for i in range(n + 1)]
    grid(m, material, colour, [[(spot(u, v), (u * w, v * d)) for v in ease] for u in ease], tile)
    rim = [spot(u, 0) for u in ease[:-1]] + [spot(1, v) for v in ease[:-1]] + [spot(u, 1) for u in ease[:0:-1]] + [spot(0, v) for v in ease[:0:-1]]
    # Its seam, and under that its other side, of which only the edge is ever seen.
    m.hose("cloth", piping or toned(colour, .86), [(px, py, q - .003) for px, py, q in rim], .0055, sides=6, closed=True)
    low = [spot(u, 0, True) for u in ease[:-1]] + [spot(1, v, True) for v in ease[:-1]] + [spot(u, 1, True) for u in ease[:0:-1]] + [spot(0, v, True) for v in ease[:0:-1]]
    grid(m, material, toned(colour, .9), [[(p, (i * .02, 0)) for i, p in enumerate([*rim, rim[0]])], [(p, (i * .02, .02)) for i, p in enumerate([*low, low[0]])]], tile)


@model("Mattress")
def mattress(m, s, w, d, h):
    """A fitted sheet pulled over it: flat where cars drive, gathered round the edge. Under it the mattress, and the frame it lies in."""
    m = plan("Mattress", s["g"])
    x0, y0, x1, y1, z = BED["x0"], BED["y0"], BED["x1"], BED["y1"], TOP
    nx, ny, soft = 60, 76, .026
    spread = lambda n, size: [size * (.5 - .5 * math.cos(math.pi * (i / n))) * .35 + size * i / n * .65 for i in range(n + 1)]
    xs, ys, rows = spread(nx, x1 - x0), spread(ny, y1 - y0), []

    def high(x, y):
        rim = min(x, x1 - x0 - x, y, y1 - y0 - y)
        # Slack that has gathered into long soft creases, most of them on the slant. None at the edge, where the next thing meets it.
        bend = noise.noise(Vector((x * 2.1, y * 2.1, 7))) * .22
        ridge = lambda a, b, k, seed: (1 - abs(noise.noise(Vector(((x * a + y * b + bend) * k, (y * a - x * b) * 1.7, seed))))) ** 9
        slack = .45 + .55 * max(0, noise.noise(Vector((x * 1.9, y * 1.9, 2))) * 1.6 + .4)
        crease = -.0036 * min(1, max(0, rim - .03) / .09) * slack * (1 - max(ridge(.80, .60, 5.2, 1), .8 * ridge(.35, -.94, 6.4, 5)))
        drop = soft * (1 - math.sqrt(max(0, 1 - (1 - min(1, rim / soft)) ** 2)))
        return z - .0006 + min(0, crease) - drop
    for y in ys:
        rows.append([(on(x0 + x, y0 + y, high(x, y)), (x, -y)) for x in xs])
    grid(m, "sheet", "#ffffff", rows, flip=True)
    # Its side, with the gathers an elastic makes, down to the frame.
    walls, corners = [], [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    for (ax, ay), (bx, by) in zip(corners, corners[1:]):
        long = math.dist((ax, ay), (bx, by))
        out = ((by - ay) / long, -(bx - ax) / long)
        for i in range(int(long / .02)):
            t = i * .02 / long
            walls.append((ax + (bx - ax) * t, ay + (by - ay) * t, out, len(walls) * .02))
    walls.append((*walls[0][:3], len(walls) * .02))
    rows = []
    for k, dz in enumerate((.0255, .045, .075, .105, .13)):
        rows.append([(on(x + o[0] * .0012 * math.sin(u * 38 + 3 * math.sin(u * 7)) * k / 4, y + o[1] * .0012 * math.sin(u * 38 + 3 * math.sin(u * 7)) * k / 4, z - dz), (u, dz)) for x, y, o, u in walls])
    grid(m, "sheet", "#f1eee8", rows, flip=True)
    m.box("cloth", "#d9d4c9", (x1 - x0 - .02, y1 - y0 - .02, .08), on((x0 + x1) / 2, (y0 + y1) / 2, z - .2), .02, steps=2)


@model("Bed base")
def bed_base(m, s, w, d, h):
    """Pine rails round the mattress, their ends let into the legs, and the slats it lies on."""
    rail, tall = .028, .17
    for y in (-d / 2 + rail / 2, d / 2 - rail / 2):
        m.box("timber", PINE, (w - .05, rail, tall), (0, y, -.03), .006, steps=2)
    for x in (-w / 2 + rail / 2, w / 2 - rail / 2):
        m.box("timber", toned(PINE, .97), (rail, d - .05, tall + .002), (x, 0, -.03), .006, steps=2)
    for i in range(11):
        m.box("timber", toned(PINE, 1.03), (w - .06, .07, .016), (0, -d / 2 + .12 + i * (d - .24) / 10, .0), .002)


@model("Bed leg")
def bed_leg(m, s, w, d, h):
    m.box("timber", toned(PINE, .95), (w, d, h + .14), (0, 0, 0), .008, steps=2)


@model("Headboard")
def headboard(m, s, w, d, h):
    """A pine frame with a padded panel, buttoned."""
    m.box("timber", PINE, (w, d * .5, h), (0, d * .25, 0), .008, steps=2)
    m.box("timber", toned(PINE, 1.04), (w + .02, d * .7, .04), (0, d * .15, h - .02), .012, steps=3)
    pad_w, pad_h, z0 = w - .16, h - .62, .5
    rows, nx, nz = [], 40, 12
    cols, lines = 6, 2
    for i in range(nx + 1):
        u, row = i / nx, []
        for k in range(nz + 1):
            v = k / nz
            puff = .028 * (max(0, 1 - abs(2 * u - 1) ** 10) * max(0, 1 - abs(2 * v - 1) ** 6)) ** .5
            for a in range(cols):
                for b in range(lines):
                    q = math.hypot((u - (a + .5) / cols) * pad_w, (v - (b + .5) / lines) * pad_h)
                    puff -= .016 * math.exp(-(q / .05) ** 1.4)
            row.append(((-pad_w / 2 + u * pad_w, -d * .02 - puff, z0 + v * pad_h), (u * pad_w, v * pad_h)))
        rows.append(row)
    grid(m, "cloth", "#5f6b7a", rows, flip=True)
    for a in range(cols):
        for b in range(lines):
            m.turned("cloth", "#4f5a68", [(.013, 0), (.012, .004), (0, .006)], (-pad_w / 2 + (a + .5) / cols * pad_w, -d * .02 - .012, z0 + (b + .5) / lines * pad_h), FRONT, sides=14)


@model("Pillow")
def pillow(m, s, w, d, h):
    """Under their head, in the same cover as the duvet."""
    x, y = where(s)
    cushion(plan("Pillow", s["g"]), x, y, TOP, w + .02, d + .03, h - .03, 0, "duvet", "#ffffff", dent=(.0, .35, h * .42), piping="#2b426b")


@model("Second pillow")
def second_pillow(m, s, w, d, h):
    x, y = where(s)
    cushion(plan("Second pillow", s["g"]), x, y, TOP, w + .03, d + .03, h - .02, s["heading"], "sheet", "#f6f3ee", piping="#d9d4c9")


@model("Bolster")
def bolster(m, s, w, d, h):
    """A long pillow in a denim cover, pushed up against the edge: buttoned at one end, and squashed where it has been lain on."""
    n, rows = 40, []
    for i in range(n + 1):
        t = i / n
        y = -d / 2 + d * t
        ends = min(t, 1 - t) * d
        fat = math.sqrt(max(0, 1 - (1 - min(1, ends / .07)) ** 2)) * (1 - .10 * math.exp(-((t - .42) / .12) ** 2) + .03 * math.sin(t * 23))
        fat *= 1 - .45 * max(0, .5 - t) / .5 if s["y"] else 1               # lower towards the foot of the bed, where the duvet lies over it
        row = []
        for k in range(17):
            a = math.pi * k / 16
            row.append(((-math.cos(a) * w / 2 * (.35 + .65 * fat) * 1.04, y, .004 + math.sin(a) * h * fat), (y, a * w / 2)))
        rows.append(row)
    grid(m, "denim", "#6f8db8", rows, flip=True)
    for y in (-d / 2 + .06, -d / 2 + .12, -d / 2 + .18):                 # the buttons that close its cover
        m.turned("gloss", "#e9e2d0", [(.0085, 0), (.0085, .002), (.006, .0035), (0, .003)], (0, y, h - .0015), sides=14)
    m.hose("denim", "#4d6a95", [(-math.cos(a) * w / 2 * 1.03, -d / 2 + .225, .004 + math.sin(a) * h * .995) for a in (math.pi * k / 12 for k in range(13))], .004, sides=6)


# ------------------------------------------------------------------ clothes in a heap
GARMENTS = [("cloth", "#c7533f"), ("denim", "#6f8db8"), ("knit", "#e3d9c2"), ("cloth", "#3f8f8a"), ("cloth", "#2f3a52"), ("knit", "#d9a441"), ("cloth", "#8a7fb5"), ("denim", "#4d6a95"), ("cloth", "#e9e4d8")]


def garment(m, pick, at, size, turn):
    """Something dropped, not folded: a soft lump with a sleeve or a leg thrown out of it. `at` is in Blender's metres."""
    material, colour = pick.choice(GARMENTS)
    x, y, z = at
    wrapped(m, material, toned(colour, pick.uniform(.9, 1.06)), (x, y, z + size * .26), (size * pick.uniform(.8, 1.1), size * pick.uniform(.6, .9), size * pick.uniform(.26, .36)), square=.25, turn=(pick.uniform(-.15, .15), pick.uniform(-.15, .15), turn), n=9)
    a = turn + pick.uniform(-.8, .8)
    line = [Vector((x + math.cos(a) * size * t * 1.5, y + math.sin(a) * size * t * 1.5, max(.012, z + size * .3 * (1 - t) ** 2 + .012))) for t in (.2, .45, .7, .9, 1.05)]
    m.hose(material, toned(colour, pick.uniform(.86, 1.0)), line, [size * .22, size * .2, size * .17, size * .15, size * .12], sides=8, flat=.5)


def heap(name, group, top, seed, lift=.03, spread=.09, loose=5):
    """Clothes piled up under a slope, from the floor to just under it: `top` is the slope's four corners on the plan, in metres, its
    high edge first. Each side of it is one mound, in patches the colours of what was thrown on it, with a few things lying on top that
    can be told apart. It bulges out at the sides, and never comes up through the slope."""
    m, pick = plan(name, group), random.Random(seed)
    a, b, c, d = (Vector(on(*p)) for p in top)
    long = ((c + d) / 2 - (a + b) / 2).length
    for side, (hi, lo, other_hi, other_lo) in enumerate(((a, d, b, c), (b, c, a, d))):
        n, rows, tints = max(6, int(long / .05)), [], []
        for i in range(n + 1):
            t = i / n
            edge, far = hi.lerp(lo, t), other_hi.lerp(other_lo, t)
            out = (edge - far).xy.normalized().to_3d()
            high = max(0, edge.z - lift)
            row = []
            for k in range(7):
                v = k / 6
                lump = noise.noise(Vector((edge.x * 9 + seed, edge.y * 9, v * 2.3 + side))) * .028 + noise.noise(Vector((edge.x * 21, edge.y * 21 + seed, v * 5))) * .012
                bulge = spread * math.sin(math.pi * min(1, v * 1.15)) ** .8 * min(1, high / .12 + .35) + lump
                p = edge - out * .03 + out * (bulge + .035 * v) + Vector((0, 0, -edge.z + high * (1 - v) ** 1.25 + max(0, lump) * (1 - v)))
                row.append((Vector((p.x, p.y, max(.002, p.z))), (t * long, v * .3)))
            rows.append(row)
        patches = [pick.choice(GARMENTS) for _ in range(40)]
        made = {}
        for material in {g[0] for g in patches}:
            # One cloth for each kind of stuff, drawn only where a patch of that stuff lies.
            bm = bmesh.new()
            layer, size = bm.loops.layers.uv.new("UVMap"), making.FINISHES[material].get("tile", 1)
            verts = [[bm.verts.new(p) for p, _ in row] for row in rows]
            shades = []
            for i in range(n):
                for k in range(6):
                    which = patches[int((noise.noise(Vector((i * .23 + seed, k * .5 + side * 7, 0))) + 1) * 11 + i // 3) % len(patches)]
                    if which[0] != material:
                        continue
                    spots = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)] if side else [(i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)]
                    f = bm.faces.new([verts[p][q] for p, q in spots])
                    for loop, (p, q) in zip(f.loops, spots):
                        u, v = rows[p][q][1]
                        loop[layer].uv = u / size, v / size
                    shades.append(toned(which[1], .92 + .12 * ((i * 7 + k * 3) % 5) / 5))
            if not shades:
                bm.free()
                continue
            obj = m.add(bm, material, "#ffffff", own_uv=True, as_drawn=True)
            tint = obj.data.color_attributes["Tint"].data
            for face, shade in zip(obj.data.polygons, shades):
                for i in face.loop_indices:
                    tint[i].color = (*shade, 1)
    # A few things lying about its foot and up its sides.
    for i in range(loose):
        t, side = (i + .5) / loose, i % 2
        edge = (a.lerp(d, t) if side == 0 else b.lerp(c, t))
        far = (b.lerp(c, t) if side == 0 else a.lerp(d, t))
        out = (edge - far).xy.normalized().to_3d()
        p = edge + out * (spread * .75 + pick.uniform(0, .03))
        garment(m, pick, (p.x, p.y, max(0, edge.z - lift - .1) * .45), pick.uniform(.07, .095), pick.uniform(0, 6.28))
    return m


def spill_heap():
    """What the duvet lies over, where it has slid off the foot of the bed."""
    (ax, ay), (bx, by), (cx, cy), (dx, dy) = ([p[0] * U + MID[0], p[1] * U + MID[1]] for p in data["hazards"]["bed"]["spill"])
    # Its last fifth lies flat on the floor: the heap ends before that.
    k = .81
    heap("Clothes heap", "", [(ax, ay, TOP), (bx, by, TOP), (bx + (cx - bx) * k, by + (cy - by) * k, 0), (ax + (dx - ax) * k, ay + (dy - ay) * k, 0)], 5, lift=.05)


MORE = []                                              # spill_heap() is what the duvet used to show under its edge: now it reaches the floor
