"""What lines the road: the small things of a home office, one arrangement for each place in the layout's rows of edge blocks.

Every model fills the front of the space a car can hit, which is 48 mm deep, and may reach back from the road as far as there
is room. It is drawn with the road on its near side (-y) and gets: how wide its space is, how deep, how high, and how far
back it may go, all in metres. PLACES at the end says what stands where."""
import math

import bmesh
import numpy as np
from mathutils import Matrix, Vector

from making import CLOTH, COAL, FRONT, LYING, RIGHT, U, Maker, blade, curved, data, leaf, linear, ribbon, ring, toned

NEAR, LEFT = -.024, (math.pi / 2, 0, -math.pi / 2)                       # the side of its space the road is on
PI, sin, cos = math.pi, math.sin, math.cos
round_line = lambda x, y, r, n=16, z=0.0, flat=1.0, at=0.0: [Vector((x + r * cos(at + k * 2 * PI / n), y + r * flat * sin(at + k * 2 * PI / n), z)) for k in range(n)]


def upright(m, turns):
    """Of these ways to lie, the one whose print is easiest to read from the driver's seat."""
    return max(turns, key=lambda a: cos(a + PI / 2 - m.view))


# ------------------------------------------------------------------ books
def volume(m, k, w, d, h, z=0.0, hard=True):
    """A closed book on its back: the top of its cover is towards +y, its spine at -x."""
    name = f"cover{k}" if isinstance(k, int) else k
    cloth = CLOTH[name]
    if hard:
        t = .0026
        m.box("card", cloth, (w, d, t), (0, 0, z), 0)
        m.box("pages", "#efe5cf", (w - .009, d - .009, h - 2 * t), (.0005, 0, z + t), 0)
        m.box("card", cloth, (w, d, t), (0, 0, z + h - t), .0008)
        m.box("card", cloth, (.0062, d, h), (-w / 2 + .0021, 0, z), .0026, steps=2)
        m.printed(name, (w - .010, d - .0030), (.0040, 0, z + h + .0002))
        m.box("matte", toned(cloth, .62), (.0014, d - .002, .0001), (-w / 2 + .0078, 0, z + h), 0)
        if isinstance(k, int):
            m.printed(f"back{k}", (d - .006, h * .74), (-w / 2 - .0013, 0, z + h * .5), LEFT)
        else:
            for y in (-.42, -.36, .36, .42):
                m.box("satin", "#e9dcb4", (.0003, d * .008, h * .9), (-w / 2 - .0012, d * y, z + h * .05), 0)
    else:
        m.box("pages", "#efe6d2", (w - .0010, d - .0016, h - .0008), (0, 0, z), 0)
        curl = m.random.uniform(.0008, .0034)
        m.bent(name, (w, d), lambda u: curl * u ** 3 + .0002, (0, 0, z + h))
        m.printed(f"back{k}", (d, h), (-w / 2 - .0002, 0, z + h * .5), LEFT)


def shares(m, n, total):
    parts = [m.random.uniform(.72, 1.28) for _ in range(n)]
    return [p * total / sum(parts) for p in parts]


def fit(size, w, room):
    """The largest a cover this size can lie here, and whether that is with its short side to the road. It may be printed up
    to a tenth narrower or wider than drawn."""
    short, long = size
    shape = short / long
    best = None
    for deep in (True, False):
        a, b = (min(short, w + .012), min(long, room)) if deep else (min(short, room), min(long, w + .012))
        a, b = min(a, b * shape * 1.1), min(b, a / shape * 1.1)
        filled = a if deep else b                                         # it has to fill the space a car can hit
        if best is None or (filled > w * .92, a * b) > best[0]:
            best = (filled > w * .92, a * b), (a, b, deep)
    return best[1]


def pile(m, w, d, h, room, covers=(0,), size=(.114, .178), hard=None, wild=.07, top=None):
    """Books lying one on another, `covers` from the bottom up."""
    short, long, deep = fit(size, w, room)
    wide, back, turns = (short, long, (0, PI)) if deep else (long, short, (PI / 2, -PI / 2))
    z = 0
    for i, (k, tall) in enumerate(zip(covers, shares(m, len(covers), h))):
        less = 1 - .035 * i * m.random.random() - (.03 if i else 0)
        lean = 0 if i == 0 else m.random.uniform(-wild, wild)
        turn = upright(m, turns)
        if i and i < len(covers) - 1 and m.random.random() < .4:
            turn += PI                                                 # its spine the other way: that is how a pile stays level
        size = (back * less, wide * less) if not deep else (wide * less, back * less)
        slip = (m.random.uniform(-.004, .004) if i else 0, NEAR + back / 2 + (m.random.uniform(-.002, .005) if i else 0), z)
        with m.moved(slip, turn + lean):
            volume(m, k, size[0], size[1], tall - .0006, hard=(m.random.random() < .55 if hard is None else hard))
        z += tall
    if top:
        with m.moved((0, NEAR + back / 2, z), 0):
            top(m, wide, back)


def extruded(m, material, colour, line, long, smooth=True):
    """A closed outline, as (y, z), drawn out along x."""
    bm = bmesh.new()
    ends = [[bm.verts.new((x, y, z)) for y, z in line] for x in (-long / 2, long / 2)]
    for i in range(len(line)):
        k = (i + 1) % len(line)
        bm.faces.new((ends[0][i], ends[0][k], ends[1][k], ends[1][i]))
    bm.faces.new(ends[0])
    bm.faces.new(ends[1])
    return m.add(bm, material, colour, smooth=smooth)


def big_pile(m, w, d, h):
    """The heap of large books on the rug, the best of them on top."""
    z, looks = 0, ((12, .24, 1.0, .0), (35, .20, .95, .03), (24, .17, .88, -.04), (26, .15, .82, .05), ("atlas", .24, .76, -.10))
    deep = d > w
    for i, (k, tall, size, lean) in enumerate(looks):
        a, b = sorted((w, d))
        b = min(b, a * 1.42)
        with m.moved((0, 0, z), upright(m, (0, PI) if deep else (PI / 2, -PI / 2)) + lean):
            volume(m, k, a * size - .006, b * size - .006, h * tall - .0006, hard=True)
        z += h * tall


def tent(m, w, d, h, room, cover=0):
    """A book left open, face down, to keep the page."""
    run = min(.108, room / 2 - .002)
    long, name, cloth = min(.178, w + .010, run * 1.8), f"cover{cover}", CLOTH[f"cover{cover}"]
    middle, high = NEAR + run, min(h, .046)
    fall = lambda u: high * (1 - u) ** 1.25 * .93 + .0040 - .0030 * u                    # u: from the spine to an outer edge
    line = [fall(k / 6) for k in range(7)]
    outer = [(-run * k / 6, line[k]) for k in range(6, -1, -1)] + [(run * k / 6, line[k]) for k in range(1, 7)]
    inner = [(y * .97, z - .0010) for y, z in outer] + [(run * .95, .0004), (run * .30, .0004), (0, high * .42), (-run * .30, .0004), (-run * .95, .0004)]
    with m.moved((0, middle, 0)):
        extruded(m, "pages", "#efe6d2", inner, long - .005)
        turn = upright(m, (PI / 2, -PI / 2))                             # the front of the cover, on whichever side reads best
        side = 1 if turn > 0 else -1
        with m.moved((0, side * run / 2, 0), turn):                      # there, x runs from the spine outwards
            m.bent(name, (run, long), fall, (0, 0, .0004))
        with m.moved((0, -side * run / 2, 0), turn + PI):
            bm = bmesh.new()
            rows = [[bm.verts.new(((k / 6 - .5) * run, e * long / 2, fall(k / 6) + .0004)) for e in (-1, 1)] for k in range(7)]
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[0], b[0], b[1], a[1]))
            m.add(bm, "card", cloth, as_drawn=True)
        m.box("card", cloth, (long, .0070, .0024), (0, 0, high * .93 + .0032), .0009)


def open_book(m, w, d, h, room, page=0, cover=3, pen=False):
    """Lying open at a page; its spine runs away from the road, or along it where there is not the width."""
    cloth, along = CLOTH[f"cover{cover}"], w < .2
    half, tall = (min(.112, room / 2 - .002), min(.182, w + .012)) if along else (min(.150, w / 2), min(.212, room))
    turns = (PI / 2, -PI / 2) if along else (0, PI)
    thick = min(h, .036) - .004
    rise = lambda u: thick * (1 - .60 * math.exp(-u * 9) - .20 * u ** 2)                 # u: from the fold to the outer edge
    with m.moved((0, NEAR + (half if along else tall / 2), 0), upright(m, turns)):
        m.box("card", cloth, (2 * half + .006, tall + .006, .0028), (0, 0, 0), .0008)
        for side in (-1, 1):
            line = [(side * half * k / 8, .0030 + rise(k / 8)) for k in range(9)]
            with m.moved((0, 0, 0), PI / 2):                              # drawn out along what is now its height
                extruded(m, "pages", "#efe6d2", [(-y, z) for y, z in line] + [(-side * half, .0028), (0, .0028)], tall)
            m.bent(f"page{page}{'L' if side < 0 else 'R'}", (half, tall), (lambda u: rise(1 - u)) if side < 0 else rise, (side * half / 2, 0, .0034), n=8)
        if pen:
            biro(m, (half * .10, -tall * .30, thick + .008), (half * .86, tall * .22, thick + .006), "#2f5f8f")
        else:
            m.box("satin", "#a5332c", (.0040, tall * .34, .0003), (.010, -tall * .36, rise(.09) + .0040), 0, turn=(0, 0, .05))


def toppled(m, w, d, h, room, covers=(0, 1, 2, 3)):
    """A row of books that has gone over like dominoes, each leaning on the next."""
    n, back = len(covers), min(.114, room)
    long = min(.178, w * .5)
    pitch = (w - long) / (n - 1)
    thick = min(.024, h * .46)
    way = 1 if cos(PI / 2 - PI / 2 - m.view) > 0 else -1                  # the ends that show are the tops of the covers
    lean = math.atan2(thick, pitch)
    for i, k in enumerate(covers):
        x = way * (-w / 2 + i * pitch)
        last = i == n - 1
        with m.moved((x, NEAR + back / 2 + (0 if i % 2 else .003), 0), 0 if way > 0 else PI, tip=0 if last else lean):
            with m.moved((long / 2, 0, 0), -PI / 2 + m.random.uniform(-.03, .03)):
                volume(m, k, back * (1 - .08 * m.random.random()), long * (1 - .05 * m.random.random()), thick * m.random.uniform(.8, 1), hard=i % 2 == 0)


def magazines(m, w, d, h, room, names=("mag0", "mag1"), size=(.166, .218)):
    """A stack of them, the top ones slipped askew."""
    n = max(3, round(h / .009))
    a, b, deep = fit(size, w, room)
    back, z, thick = (b if deep else a), 0, h / n
    for i in range(n):
        name = names[max(0, i - (n - len(names)))] if i >= n - len(names) else names[0]
        lean = (0 if i == 0 else m.random.uniform(-.05, .05)) + (.09 * (-1) ** i if i >= n - len(names) + 1 else 0)
        with m.moved((m.random.uniform(-.003, .003) * (i > 0), NEAR + back / 2 + .002 * (i % 2), z), upright(m, (0, PI) if deep else (PI / 2, -PI / 2)) + lean):
            m.box("pages", ("#ece8de", "#e2ddd0", "#f2efe6")[i % 3], (a, b, thick - .0006), (0, 0, 0), 0)
            if i >= n - len(names):
                curl = m.random.uniform(.001, .005)
                m.bent(name, (a, b), lambda u: curl * u ** 4 + .0002, (0, 0, thick - .0004))
        z += thick


def cases(m, w, d, h, room, covers=("comic0", "comic3")):
    """Two games in their boxes."""
    a, b, deep = fit((.135, .190), w, room)
    n = max(2, round(h / .0145))
    for i in range(n):
        tall, name = h / n, covers[i % len(covers)]
        with m.moved((.003 * (i % 2), NEAR + (b if deep else a) / 2 + .002 * (i % 2), i * tall), upright(m, (0, PI) if deep else (PI / 2, -PI / 2)) + (0, .05, -.04, .03)[i % 4] + (.08 if i == n - 1 else 0)):
            m.box("satin", ("#24508a", "#1f2126", "#2f7a4a")[i % 3], (a, b, tall - .0006), (0, 0, 0), .0012)
            if i < n - 2:
                continue
            m.printed(name, (a * .90, b * .84), (a * .02, -b * .055, tall - .0002))
            m.box("satin", "#dfe6ee", (a * .90, b * .10, .0002), (a * .02, b * .43, tall - .0006), 0)


# ------------------------------------------------------------------ notebooks and paper
def biro(m, a, b, colour, cap=True):
    a, b = Vector(a), Vector(b)
    m.rod("satin", colour, a, b, .0042, 8, .0010)
    way = (b - a).normalized()
    if cap:
        m.rod("satin", COAL, b - way * .040, b + way * .002, .0050, 8, .0012)
        m.rod("alloy", "#c9cdd2", b - way * .036 + Vector((0, 0, .0058)), b - way * .004 + Vector((0, 0, .0058)), .0011, 5, .0002)
    else:
        m.rod("alloy", "#c9cdd2", a - way * .010, a, .0022, 6, .0008)


def notebooks(m, w, d, h, room, colours=("#26282d",), pen=None, deep=False):
    """Hard-backed ones with an elastic round them."""
    wide, back = (min(.148, w + .010), min(.210, room)) if deep else (min(.205, w + .010), min(.134, room))
    z = 0
    for i, (c, tall) in enumerate(zip(colours, shares(m, len(colours), h))):
        with m.moved((.003 * i, NEAR + back / 2 + .002 * i, z), m.random.uniform(-.09, .09) if i else 0):
            s = 1 - .10 * i
            a, b = wide * s, back * s
            m.box("pages", "#f0e8d6", (a - .004, b - .003, tall - .003), (0, 0, .0015), 0)
            m.box("satin", c, (a, b, .0022), (0, 0, 0), 0, corner=.007)
            m.box("satin", c, (a, b, .0022), (0, 0, tall - .0028), .0007, corner=.007)
            m.box("satin", c, (a, .0040, tall - .0008), (0, b / 2 - .0020, 0), .0010)
            m.box("cloth", toned(c, .55), (a + .0012, .0058, tall + .0004), (0, -b * .36, -.0002), 0)                  # the elastic
            m.box("satin", "#c9543a", (.0045, .024, .0004), (a * .18, b / 2 + .006, .002), 0, turn=(0, 0, .2))            # and the ribbon
        z += tall
    if pen:
        biro(m, (-wide * .30, NEAR + back * .30, z + .0046), (wide * .26, NEAR + back * .66, z + .0046), pen)


def spiral(m, w, d, h, room, colour="#b99b6b", top=None, deep=False):
    """A wire-bound pad, its wire on the side away from the road."""
    wide, back = min(.148 if deep else .200, w + .010), min(.205 if deep else .142, room - .004)
    with m.moved((0, NEAR + back / 2, 0)):
        m.box("pages", "#f2eee4", (wide - .002, back - .002, h - .0030), (0, 0, .0012), 0)
        m.box("card", toned(colour, .8), (wide, back, .0012), (0, 0, 0), 0, corner=.004)
        m.box("card", colour, (wide, back, .0014), (0, 0, h - .0020), .0003, corner=.004)
        m.box("pages", "#f6f3ea", (wide * .46, back * .30, .0003), (0, back * .02, h - .0006), 0)
        for k in range(3):
            m.box("matte", "#8a8f98", (wide * .38, .0008, .0001), (0, back * (.09 - .055 * k), h - .0003), 0)
        n, r = round(wide / .0115), h * .5 + .0012
        for i in range(n):
            x = (i - (n - 1) / 2) * wide / n
            m.hose("steel", "#5b6068", [(x + .002 * (k / 5 - .5), back / 2 - .004 + r * .62 * sin(k * PI / 5) - .002, h * .5 - r * cos(k * PI / 5)) for k in range(6)], .0010, 4)
        if top:
            with m.moved((0, 0, h - .0004)):
                top(m, wide, back)
        else:
            wooden_pencil(m, (-wide * .36, -back * .34, h + .0034), (wide * .34, back * .10, h + .0034), "#d9a62e")


def wooden_pencil(m, a, b, colour, radius=.0036, packed=False):
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    if packed:                                                             # one of many: only what shows
        turn = way.to_track_quat("Z", "Y").to_euler()
        for c, stuff, line in ((colour, "satin", [(radius, .008), (radius, (b - a).length - .016)]), ("#d98f86", "satin", [(0, 0), (radius * .94, .0006), (radius * .94, .006)]), ("#c9a95e", "alloy", [(radius * 1.05, .005), (radius * 1.05, .010)])):
            m.turned(stuff, c, line, a, turn, 6)
        m.turned("timber", "#e6c99a", [(radius, 0), (radius * .26, .0125)], b - way * .016, turn, 6)
        return m.turned("satin", colour if colour != "#d9a62e" else "#2a2b2f", [(radius * .28, 0), (0, .0042)], b - way * .0036, turn, 5)
    m.rod("satin", colour, a + way * .008, b - way * .016, radius, 6, .0002)
    m.rod("satin", "#d98f86", a, a + way * .006, radius * .98, 6, .0004)
    m.rod("alloy", "#c9a95e", a + way * .005, a + way * .011, radius * 1.06, 6, .0002)
    turn = way.to_track_quat("Z", "Y").to_euler()
    m.turned("timber", "#e6c99a", [(radius, 0), (radius * .26, .0125)], b - way * .016, turn, 6)
    m.turned("satin", colour if colour != "#d9a62e" else "#2a2b2f", [(radius * .28, 0), (0, .0042)], b - way * .0036, turn, 6)


def exercise_books(m, w, d, h, room, colours=("#7a8f5a", "#3f6f9a", "#c24f3a"), plain=None):
    """School books, the marbled one on top."""
    wide, back, z = min(.200, w + .010), min(.150, room), 0
    n = max(3, round(h / .009))
    for i in range(n):
        with m.moved((0 if i == 0 else m.random.uniform(-.004, .004), NEAR + back / 2 + m.random.uniform(0, .004), z), (0 if i == 0 else m.random.uniform(-.05, .05)) + (.05 if i == n - 1 else 0)):
            tall = h / n
            if i == n - 1:
                turn = upright(m, (PI / 2, -PI / 2))
                with m.moved((0, 0, 0), turn):
                    m.box("pages", "#f2eee4", (back - .002, wide - .002, tall - .0006), (0, 0, 0), 0)
                    if plain:
                        m.box("card", plain, (back, wide, .0008), (0, 0, tall - .0012), 0)
                        m.box("cloth", toned(plain, .55), (.012, wide + .0004, .0003), (-back / 2 + .0060, 0, tall - .0004), 0)
                        m.printed("school", (back * .62, back * .62 * .62), (.004, wide * .16, tall + .0002))
                    else:
                        m.printed("marbled", (back, wide), (0, 0, tall - .0004))
            else:
                m.box("pages", "#eeeae0", (wide - .002, back - .002, tall - .0010), (0, 0, 0), 0)
                m.box("card", colours[i % len(colours)], (wide, back, .0008), (0, 0, tall - .0012), 0)
        z += h / n


letters_out = []


def post(m, w, d, h, room, deep=False):
    """Letters in a rubber band."""
    wide, back = min(.162, w + .008), min(.114, room)
    n, z = max(4, round(h / .008)), 0
    for i in range(n):
        tall = h / n
        c = ("#efe8d8", "#d6bd94", "#f6f3ea", "#dfe3e8")[(i + m.random.randrange(2)) % 4]
        with m.moved((m.random.uniform(-.003, .003) * (i > 0), NEAR + back / 2 + m.random.uniform(-.001, .003), z), m.random.uniform(-.03, .03) * (i > 0)):
            m.box("pages", c, (wide, back, tall - .0010), (0, 0, 0), 0)
            if i == n - 1:
                k = len(letters_out) % 3
                letters_out.append(k)
                m.printed(f"post{k}", (wide - .004, back - .004), (0, 0, tall - .0008), (0, 0, upright(m, (0, PI))), ("#f4f1e8", "#f1e6cf", "#eef0f1")[k])
        z += h / n
    m.box("cloth", "#a8553f", (.0036, back + .0030, h + .0008), (-wide * .32, NEAR + back / 2, 0), 0)


def folders(m, w, d, h, room, colours=("#d9b777", "#cfae70", "#dcc08a", "#b9c2a0")):
    """Card folders with papers in, their tabs along the back."""
    wide, back, z = min(.166, w + .012), min(.236, room), 0
    n = max(4, round(h / .009))
    for i in range(n):
        tall, x = h / n, (-.05, 0, .05)[i % 3]
        with m.moved((m.random.uniform(-.004, .004) * (i > 0), NEAR + back / 2, z), m.random.uniform(-.035, .035) * (i > 0)):
            m.box("pages", "#f4f1e8", (wide - .010, back - .010, tall - .0014), (.003, -.002, .0004), 0)
            c = colours[i % len(colours)]
            m.box("card", c, (wide, back - .008, .0009), (0, -.004, tall - .0014), 0)
            m.box("card", c, (.044, .012, .0009), (x, back / 2 - .006, tall - .0014), 0)
            m.box("pages", "#f7f5ee", (.034, .0075, .0002), (x, back / 2 - .006, tall - .0004), 0)
        z += h / n
    m.box("steel", "#c3c7cc", (.0060, .024, .0014), (wide * .30, NEAR + back - .020, z), .0004)
    m.printed("folder", (wide * .80, wide * .80 * .24), (-wide * .02, NEAR + back * .40, z + .0004), (0, 0, upright(m, (0, PI))), "#f4ecd9")


def strip(m, name, corners, part):
    """Part of a printed piece, across four corners."""
    from making import COVERS, PRINT
    x0, y0, x1, y1 = PRINT[name] if name in PRINT else COVERS[name]
    u = lambda t: x0 + (x1 - x0) * t
    v = lambda t: y0 + (y1 - y0) * t
    a, b, c, e = part
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new(p) for p in corners])
    for loop, uv in zip(f.loops, ((u(a), v(b)), (u(c), v(b)), (u(c), v(e)), (u(a), v(e)))):
        loop[layer].uv = uv
    m.add(bm, "print" if name in PRINT else "cover", "#ffffff", own_uv=True, as_drawn=True)


def drawings(m, w, d, h, room):
    """Rolled-up plans, two below and one on top."""
    r, long = min(.017, h * .30), w
    for i, (y, z, c, s) in enumerate(((NEAR + r, r, "#eef0ec", 1), (NEAR + 3 * r + .001, r, "#c9d6e2", .92), (NEAR + 2 * r, r * 2.74, "#f4f1e6", .96))):
        a, x = long * s, (.008, -.010, 0)[i]
        m.turned("pages", c, [(r * .72, .0012), (r * .97, 0), (r, .001), (r, a - .001), (r * .97, a), (r * .72, a - .0012)], (x - a / 2, y, z), LYING, 16)
        m.turned("matte", "#4a4c50", [(0, a - .004), (r * .74, a - .004)], (x - a / 2, y, z), LYING, 12)
        m.hose("pages", toned(c, .86), [(x - a / 2 - .0004, y + r * (.93 - .030 * k) * cos(k * .8), z + r * (.93 - .030 * k) * sin(k * .8)) for k in range(16)], .0007, 3)
        m.turned("cloth", ("#a5483a", "#2f5f8f", "#c9a24a")[i], [(r + .0002, 0), (r + .0013, .0008), (r + .0013, .0032), (r + .0002, .004)], (x + long * (.22, -.2, .05)[i], y, z), LYING, 16)


def photographs(m, w, d, h, room):
    """A block of instant photographs."""
    a, z, n = min(.079, w + .014), 0, 5
    b = min(a * 1.2, room)
    for i in range(n):
        tall = h * .8 / n if i < n - 1 else .0016
        with m.moved((0, NEAR + b / 2, z), upright(m, (0, PI)) + (0 if i == 0 else (-1) ** i * (.03 + .025 * i * (i > 2)))):
            m.box("pages", "#f1eee5", (a, b, tall - .0003), (0, 0, 0), 0)
            if i > 1:
                m.printed(f"photo{i - 2}", (a, b), (0, 0, tall - .0001))
        z += tall


def passports(m, w, d, h, room):
    (a, b, deep), n, z = fit((.088, .125), w, room), 3, 0
    for i in range(n):
        with m.moved((0, NEAR + (b if deep else a) / 2, z), upright(m, (0, PI) if deep else (PI / 2, -PI / 2)) + (0, -.06, .09)[i]):
            m.box("pages", "#efe9da", (a - .002, b - .002, h / n - .0004), (0, 0, 0), 0)
            m.printed("passport", (a, b), (0, 0, h / n - .0002), colour="#ffffff" if i != 1 else "#8fb0d8")
        z += h / n


def road_map(m, w, d, h, room, cover=27):
    """A map half unfolded over a guide book."""
    pile(m, w, d, h * .72, room, (cover,), hard=False)
    wide, back, folds = min(.166, w + .012), min(.108, room), 5
    for i in range(folds):
        x0, x1 = ((k / folds - .5) * wide for k in (i, i + 1))
        up, down = h * .74 + .007, h * .74
        z0, z1 = (down, up) if i % 2 == 0 else (up, down)
        y0, y1 = NEAR + .004, NEAR + back - .004
        strip(m, "map", [(x0, y0, z0), (x1, y0, z1), (x1, y1 + .003, z1), (x0, y1 + .003, z0)], (i / folds, 0, (i + 1) / folds, 1))


def playing_cards(m, w, d, h, room, spread=True):
    a, b = min(.063, w + .010), min(.088, room)
    with m.moved((0, NEAR + b / 2, 0), upright(m, (0, PI))):
        m.box("card", "#b23a30", (a + .003, b + .003, h * .5), (0, 0, 0), .0010)
        m.box("pages", "#f2efe6", (a, b, h * .44), (0, 0, h * .5), 0)
        for i in range(4 if spread else 1):
            c = i == (3 if spread else 0)
            with m.moved((.002 * i, .002 * i, h * .94 + i * .0008), -.055 * i):
                m.box("pages", "#fbfaf5", (a, b, .0005), (0, 0, 0), 0)
                m.printed("cards" if c else "cardback", (a, b), (0, 0, .0006))


def cassettes(m, w, d, h, room, n=None):
    """Mix tapes, in and out of their boxes."""
    a, b = min(.109, w + .006), min(.069, room)
    rows = max(2, round(h / .017))
    for i in range(rows):
        with m.moved((0 if i == 0 else m.random.uniform(-.006, .006), NEAR + b / 2 + .001 * (i % 2), i * h / rows), 0 if i == 0 else m.random.uniform(-.07, .07)):
            cassette(m, a, b, h / rows - .0008, i % 3)
    if w > .14:                                                           # and one more beside them, end on
        with m.moved((w / 2 - .022, NEAR + b / 2, 0), PI / 2 + .06):
            cassette(m, min(b, .066), .040, h * .55, 1)


def cassette(m, a, b, h, k):
    m.box("satin", ("#2a2c31", "#d9d4c6", "#33363d")[k], (a, b, h), (0, 0, 0), .0008)
    with m.moved((0, 0, h), upright(m, (0, PI))):
        m.printed(f"tape{k}", (a * .88, b * .50), (0, b * .13, .0002))
        m.box("matte", "#0f1012", (a * .56, b * .20, .0003), (0, b * .02, .0003), 0, corner=b * .06)
        for x in (-1, 1):
            m.flat("satin", "#d9d7cf", ring(b * .078, 1, 14), (x * a * .195, b * .02, .0008))
            m.flat("matte", "#0f1012", [(b * (.050 if q % 2 else .032) * cos(q * PI / 6), b * (.050 if q % 2 else .032) * sin(q * PI / 6)) for q in range(12)], (x * a * .195, b * .02, .0010))
        m.box("satin", "#5a3a2a", (a * .13, b * .10, .0002), (0, b * .02, .0007), 0)
        m.cut("satin", toned(("#2a2c31", "#d9d4c6", "#33363d")[k], .9), [(-a * .30, -b * .48), (a * .30, -b * .48), (a * .26, -b * .28), (-a * .26, -b * .28)], .0012)


def e_reader(m, w, d, h, room, cover=11):
    """On top of a book."""
    pile(m, w, d, h * .78, room, (cover,), size=(.148, .210), hard=True)
    a, b, deep = fit((.110, .158), w, room)
    with m.moved((.004, NEAR + (b if deep else a) / 2 + .004, h * .78), upright(m, (0, PI) if deep else (PI / 2, -PI / 2)) + .12):
        m.box("satin", "#24262a", (a, b, .0080), (0, 0, 0), .0012, corner=.006)
        m.printed("page0R", (a * .82, b * .80), (0, b * .035, .0083), colour="#d9dad4")
        m.flat("satin", "#4a4d53", ring(.0050, 1, 14), (0, -b * .44, .0083))


# ------------------------------------------------------------------ things put down on top of books
def glasses(m, wide, back, colour="#5a3a24"):
    """Reading glasses, folded."""
    with m.moved((wide * .04, 0, .0060), upright(m, (0, PI)) + .22, roll=.42):
        for x in (-1, 1):
            rim = [Vector((x * .031 + .0245 * abs(cos(t)) ** .72 * (1 if cos(t) > 0 else -1), .0195 * abs(sin(t)) ** .72 * (1 if sin(t) > 0 else -1) + .010, .004)) for t in (k * PI / 10 for k in range(20))]
            m.hose("gloss", colour, rim, .0021, 6, closed=True)
            m.flat("glint", "#dfeaf0", [(p.x, p.y) for p in rim], (0, 0, .0036))
            m.hose("gloss", colour, [(x * .055, .018, .003), (x * .056, .020, -.002), (x * .040, .012, -.0062), (-x * .040, .004 + .004 * x, -.0074), (-x * .052, -.002, -.0066)], .0017, 6)
        m.hose("gloss", colour, [(-.008, .016, .005), (0, .019, .0066), (.008, .016, .005)], .0017, 6)


def scissors(m, wide, back, colour="#c4442f"):
    with m.moved((0, 0, .0004), .5 if back > .09 else .16):
        for s in (-1, 1):
            with m.moved((.006, 0, .0016 * (s > 0)), s * .15):
                m.cut("steel", "#cdd1d6", [(-.012, -.0060 * s), (.082, .0004 * s), (.082, -.0010 * s), (.060, .0062 * s), (-.012, .0062 * s)], .0016)
                m.hose("satin", colour, [Vector((-.044 + .026 * cos(t), s * .012 + (.0150 if s > 0 else .0135) * sin(t), .0036)) for t in (k * PI / 8 for k in range(16))], .0042, 6, closed=True, flat=.7)
                m.hose("satin", colour, [(-.021, s * .008, .0034), (-.006, s * .001, .0030)], .0046, 6, flat=.6)
        m.turned("steel", "#9da2a9", [(.0040, 0), (.0036, .0016), (0, .0020)], (.006, 0, .0034), sides=12)


def pen_on(colour):
    return lambda m, wide, back: biro(m, (-wide * .28, -back * .18, .0046), (wide * .30, back * .20, .0046), colour)


def key_ring(m, wide, back):
    m.hose("steel", "#c5c9ce", round_line(0, 0, .013, 16, .0014), .0011, 5, closed=True)
    for i, (a, c) in enumerate(((.5, "#cfa94f"), (1.3, "#c9cdd2"), (2.2, "#b9bdc4"))):
        with m.moved((.013 * cos(a), .013 * sin(a), .0012 + .0012 * i), a):
            m.cut("steel", c, [(.002, -.0100), (.018, -.0100), (.022, -.0040), (.046, -.0036), (.049, 0), (.046, .0036), (.040, .0036), (.038, .0020), (.034, .0038), (.030, .0018), (.026, .0038), (.022, .0040), (.018, .0100), (.002, .0100)], .0018)
            m.flat("matte", "#26282d", ring(.0030, 1, 8), (.0065, 0, .0020))
    with m.moved((-.012, -.008, .001), 3.7):
        m.box("cloth", "#8c3f34", (.046, .016, .0030), (.024, 0, 0), .0010, corner=.006)


def coins(m, wide, back):
    """Loose change: a rim, a number and a ring of dots on each."""
    for i, (x, y, r, c, word) in enumerate(((-.034, .012, .0138, "#cda24a", "50"), (-.008, -.014, .0116, "#c6cace", "10"), (.022, .010, .0126, "#c9824e", "2"), (.040, -.014, .0098, "#c9824e", "1"), (-.024, -.004, .0126, "#c6cace", "20"))):
        z, turn = .0019 * (i == 4), m.view - PI / 2 + .5 * (i - 2)
        with m.moved((x, y, z), turn):
            m.turned("steel", c, [(r * .98, 0), (r, .0003), (r, .0017), (r * .97, .0020), (r * .87, .0020), (r * .85, .0014), (0, .0014)], sides=26)
            m.text("steel", toned(c, .50), word, r * .82, (0, 0, .0017), wide=r * 1.15)


# ------------------------------------------------------------------ writing and drawing
RAINBOW = ("#c93a32", "#e0702f", "#e8b53a", "#8fae3f", "#3f8a57", "#2f8f9a", "#2f62a8", "#4d3f8f", "#a03f78", "#6b4630", "#22242a", "#e9a8b0")


def pencil_tin(m, w, d, h, room):
    """A flat tin of coloured pencils with its lid off, standing on the lid."""
    long, back, low = min(.186, w + .008), min(.086, room), h * .62
    with m.moved((0, NEAR + back / 2, 0)):
        m.box("satin", "#1f3f6b", (long, back, low), (0, 0, 0), .0030, corner=.007)
        m.box("steel", "#c5c9ce", (long, back, h - low - .0060), (0, 0, low), .0010, corner=.007)
        m.box("matte", "#e8e3d6", (long - .005, back - .005, .0002), (0, 0, h - .0060), 0)
        for s in (-1, 1):
            m.box("steel", "#d3d7db", (long, .0016, .0070), (0, s * (back / 2 - .0008), h - .0064), 0)
            m.box("steel", "#d3d7db", (.0016, back, .0070), (s * (long / 2 - .0008), 0, h - .0064), 0)
        n = int((back - .008) / .0078)
        for i in range(n):
            y, c = (i - (n - 1) / 2) * .0078, RAINBOW[i % 12]
            short = m.random.uniform(0, .016)
            x0, x1 = -long / 2 + .005, long / 2 - .006 - short
            m.rod("satin", c, (x0, y, h - .0022), (x1 - .014, y, h - .0022), .0037, 6, .0002)
            m.turned("timber", "#e8cd9f", [(.0037, 0), (.0012, .0105)], (x1 - .014, y, h - .0022), LYING, 6)
            m.turned("satin", c, [(.0013, 0), (0, .0040)], (x1 - .0036, y, h - .0022), LYING, 6)


def paint_box(m, w, d, h, room):
    """Watercolours, a good few of them used."""
    long, back = min(.178, w + .008), min(.080, room)
    with m.moved((0, NEAR + back / 2, 0)):
        m.box("satin", "#20232a", (long, back, h - .010), (0, 0, 0), .0030, steps=2, corner=.006)
        m.box("gloss", "#eceae4", (long - .006, back - .006, .0040), (0, 0, h - .010), .0008, corner=.005)
        rows, n = (2, 8) if back > .062 else (1, 8)
        for r in range(rows):
            for i in range(n):
                x, y = (i - (n - 1) / 2) * long * .112, (r - (rows - 1) / 2) * back * .36 + back * .06
                m.box("matte", RAINBOW[(i + r * 5) % 12], (long * .088, back * (.28 if rows > 1 else .42), .0016), (x, y, h - .0062), .0005)
                if (i * 3 + r) % 4 == 0:
                    m.flat("matte", "#d9d4c8", ring(.0026, 1.3, 8), (x + .002, y - .001, h - .0045))
        with m.moved((0, -back * .36, h - .0022), .03):
            m.rod("satin", "#8c2f2a", (-long * .44, 0, 0), (long * .18, 0, 0), .0024, 7)
            m.rod("steel", "#c9cdd2", (long * .18, 0, 0), (long * .27, 0, 0), .0025, 7, .0003)
            m.turned("matte", "#3a2a20", [(.0024, 0), (.0033, .005), (0, .017)], (long * .27, 0, 0), LYING, 7)


def crayons(m, w, d, h, room):
    """An open box of wax crayons, some of them out."""
    long, back = min(.118, w * .74), min(.080, room)
    x0 = -w / 2 + long / 2
    m.box("card", "#e9b62f", (long, back, h * .70), (x0, NEAR + back / 2, 0), .0006)
    m.box("card", "#2f7a4a", (long + .0006, back + .0006, h * .20), (x0, NEAR + back / 2, h * .12), 0)
    m.text("satin", "#2f7a4a", "CRAYONS", .015, (x0 - long * .10, NEAR + back / 2, h * .70 + .0004), (0, 0, upright(m, (0, PI))), wide=long * .60)
    for i in range(int(back / .0098)):
        y, c = NEAR + .006 + i * .0098, RAINBOW[(i * 5) % 12]
        wax(m, (x0 + long / 2 - .006, y, h * .35), (x0 + long / 2 + .020 + .010 * (i % 3), y, h * .35), c)
    for i, (x, y, a) in enumerate(((.052, .010, .4), (.050, .034, -.5), (.060, .052, 1.0))):
        if NEAR + y < NEAR + back:
            wax(m, (x - .030 * cos(a), NEAR + y - .016 * sin(a), .0046), (x + .026 * cos(a), NEAR + y + .016 * sin(a), .0046), RAINBOW[(i * 4 + 1) % 12])


def wax(m, a, b, c):
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    m.rod("matte", c, a, b - way * .006, .0045, 8, .0003)
    m.turned("matte", c, [(.0036, 0), (.0020, .008), (0, .0085)], b - way * .006, way.to_track_quat("Z", "Y").to_euler(), 8)


def pencil_bundle(m, w, d, h, room):
    """Sharpened pencils in a rubber band."""
    long, r = min(.178, w + .010), .0037
    spots = [(NEAR + r + .0001 + i * 2 * r + (row % 2) * r, r + row * r * 1.74) for row in range(5) for i in range(6 - row % 2)]
    for k, (y, z) in enumerate(spots):
        c = ("#d9a62e", "#d9a62e", "#a8382e", "#2f5f8f", "#d9a62e", "#2f6b4a")[(k * 5) % 6]
        slip = m.random.uniform(-.005, .005)
        if z > r * 5 or y < NEAR + .012 or y > NEAR + .034:
            wooden_pencil(m, (-long / 2 + slip, y, z), (long / 2 + slip, y, z), c, r, True)
    half, high = 6 * r + .0008, r * 9.2
    line = [(-half, .003), (-half, high * .82), (-half * .8, high), (half * .8, high), (half, high * .82), (half, .003)]
    for x in (-.034, .040):
        m.hose("cloth", "#b5583f", [(x + .002 * (k % 2), NEAR + 6 * r + y, z) for k, (y, z) in enumerate(line)], .0015, 5)


def highlighters(m, w, d, h, room):
    """A clear wallet of them."""
    long, n = min(.138, w), min(5, int(room / .0200))
    for i in range(n):
        y, c = NEAR + .0105 + i * .0200, ("#e4e04a", "#f08a9c", "#8fd07a", "#7cc0e4", "#f0a850")[i]
        turn = 1 if i % 2 == 0 else -1
        for layer in range(2):
            z = .0092 + layer * .0184
            m.hose("satin", c, [(-long / 2 * turn, y, z), (long * .16 * turn, y, z)], .0092, 8, flat=.9)
            m.hose("satin", toned(c, .72), [(long * .16 * turn, y, z), (long * .47 * turn, y, z)], .0098, 8, flat=.9)
            m.box("satin", COAL, (.030, .008, .0002), (-long * .16 * turn, y, z + .0086), 0)
            m.box("satin", toned(c, .6), (long * .20, .0040, .0024), (long * .33 * turn, y, z + .0080), .0006)


def pen_case(m, w, d, h, room, colour="#31566b"):
    """A soft case, unzipped, with what is in it showing."""
    long, back = min(.215, w + .012), min(.084, room)
    high = min(h, .050)
    with m.moved((0, NEAR + back / 2, 0)):
        n = 22
        rim = [(long / 2 * abs(cos(t)) ** .42 * (1 if cos(t) >= 0 else -1), back / 2 * abs(sin(t)) ** .55 * (1 if sin(t) >= 0 else -1)) for t in (k * 2 * PI / n for k in range(n))]
        bm = bmesh.new()
        rings = [[bm.verts.new((x * s, y * s, z)) for x, y in rim] for s, z in ((.94, 0), (1, high * .30), (.99, high * .70), (.90, high * .92), (.80, high * .90))]
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                k = (i + 1) % n
                bm.faces.new((a[i], a[k], b[k], b[i]))
        m.add(bm, "cloth", colour, as_drawn=True)
        m.flat("matte", "#1d2226", [(x * .82, y * .82) for x, y in rim], (0, 0, high * .66))
        m.hose("alloy", "#b9a26a", [(x * .85, y * .85, high * .915) for x, y in rim], .0017, 4, closed=True)
        m.box("alloy", "#c9b27a", (.017, .006, .0028), (long * .40, -back * .20, high * .90), .0008, turn=(0, 0, .5))
        for i in range(max(4, int(back * .7 / .0095))):
            y = (i - (int(back * .7 / .0095) - 1) / 2) * .0095
            a, b = Vector((-long * .37 + .006 * (i % 3), y, high * .74 + .002 * (i % 2))), Vector((long * .36 - .010 * (i % 2), y * .92, high * .78 + .003 * ((i + 1) % 2)))
            if i % 3 == 1:
                wooden_pencil(m, a, b, RAINBOW[(i * 3) % 12])
            else:
                biro(m, a, b, ("#2f5f8f", "#b5382f", "#e4e04a", "#26282d")[i % 4])


def glasses_case(m, w, d, h, room, colour="#5e3026"):
    """A hard case for spectacles, shut, with the corner of its cloth caught in the lid. The loose battery lies past that end of it."""
    long, back, high, n = w - .024, .0475, min(h, .047), 40
    power = lambda v, k: math.copysign(abs(v) ** k, v)
    rim = [(long / 2 * power(cos(t), .50), back / 2 * power(sin(t), .74)) for t in (k * 2 * PI / n for k in range(n))]
    half = lambda *line: [(s, z * high) for s, z in line]
    inset = lambda s, x, y: (x - math.copysign(min(abs(x), (1 - s) * back * .5), x), y * s)       # as far in at the ends as at the sides
    with m.moved((.011, NEAR + back / 2, 0)):
        for tone, line in ((1, half((.80, 0), (.93, .06), (.99, .20), (1, .36), (1, .535), (.95, .555))), (1.06, half((.95, .555), (1, .575), (1, .66), (.965, .79), (.86, .905), (.68, .975), (.40, 1), (.05, 1.006)))):
            bm = bmesh.new()
            rings = [[bm.verts.new((*inset(s, x, y), z)) for x, y in rim] for s, z in line]
            for a, b in zip(rings, rings[1:]):
                for i in range(n):
                    k = (i + 1) % n
                    bm.faces.new((a[i], a[k], b[k], b[i]))
            if tone > 1:
                bm.faces.new(rings[-1])
            m.add(bm, "plastic", toned(colour, tone), as_drawn=True)
        m.hose("satin", "#c79a62", [(*inset(1.006, x, y), high * .625) for x, y in rim], .0006, 4, closed=True)                    # its stitching
        m.box("alloy", "#c9a85a", (.013, .0022, .0100), (0, -back / 2 - .0002, high * .50), .0008)                                 # and its catch
        for q in (-1, 1):
            m.box("alloy", "#c9a85a", (.016, .0022, .0080), (q * long * .26, back / 2, high * .51), .0008)
        m.flat("satin", "#c9a85a", [(x, y * .30) for x, y in ring(.0095, 1, 20)], (long * .27, 0, high * 1.0068))                  # a maker's mark in gold
        cloth = [(-.010, -.012, 0), (.0130, -.0040, -.0035), (.0145, .0030, -.0050), (-.010, .012, 0)]
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((-long * .5 - x + .004, y, high * .556 + z)) for x, y, z in reversed(cloth)])
        m.add(bm, "cloth", "#8fb0c4", as_drawn=True)


def calculator(m, w, d, h, room, colour="#50565e", ink="#2a2d33"):
    """A desk one, its display tipped up at the back."""
    long, back = min(.150, w), min(.150, room)
    low, high = h * .42, h * .92
    with m.moved((0, NEAR + back / 2, 0)):
        line = [(-back / 2, 0), (-back / 2, low * .8), (-back / 2 + .003, low), (back / 2 - .004, high), (back / 2, high * .92), (back / 2, 0)]
        extruded(m, "satin", colour, line, long, smooth=False)
        slope = math.atan2(high - low, back - .007)
        with m.moved((0, -back / 2 + .003, low), 0, roll=slope):
            run = (back - .007) / cos(slope)
            face = lambda t: run * t
            m.box("glass", "#1d2420", (long * .88, run * .20, .0008), (0, face(.84), 0), 0)
            m.box("gloss", "#a9b8a0", (long * .80, run * .135, .0002), (0, face(.84), .0008), 0)
            m.text("satin", "#26302a", "1 024.50", run * .070, (long * .16, face(.84), .0012), wide=long * .46)
            rows, cols = 4, 5
            for r in range(rows):
                for c in range(cols):
                    kind = "#d9552f" if (r, c) == (0, 4) else ink if c == 4 else "#8a8f98" if c == 3 else "#f2f0e9"
                    x, y = (c - 2) * long * .178, face(.10 + r * .175)
                    m.box("satin", kind, (long * .145, run * .125, .0050), (x, y, -.0004), .0012)
                    if c < 3:
                        m.text("satin", COAL, "0.%" [c] if r == 0 else str((r - 1) * 3 + c + 1), run * .055, (x, y, .0049))


def stapler(m, w, d, h, room, colour="#a8322a"):
    """A desk stapler, its arm a little raised."""
    long, wide = min(.158, w + .004), .040
    y = NEAR + .024
    m.cut("satin", COAL, [(x, y + s) for x, s in ((-long / 2, -.016), (long / 2 - .006, -.019), (long / 2, -.012), (long / 2, .012), (long / 2 - .006, .019), (-long / 2, .016))], .0070, soft=.0016)
    m.box("steel", "#b9bdc4", (.030, .020, .0010), (long * .38, y, .0070), .0002)
    with m.moved((-long * .42, y, .020), 0, tip=.10):
        m.box("steel", "#cfd3d8", (long * .84, .0150, .0120), (long * .43, 0, 0), .0008)
        bm = bmesh.new()
        n, rows = 12, []
        for k in range(n + 1):
            t = k / n
            x = long * (-.05 + .94 * t)
            wide_, tall = .0150 * (1 - .24 * t ** 3), h * (.30 + .10 * sin(PI * min(1, t * 1.25))) * (1 - .45 * max(0, t - .72) / .28)
            rows.append([bm.verts.new((x, a * wide_, .0100 + b * tall)) for a, b in ((-1, 0), (-1, .62), (-.62, 1), (.62, 1), (1, .62), (1, 0))])
        for a, b in zip(rows, rows[1:]):
            for i in range(5):
                bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
        m.add(bm, "gloss", colour)
        m.box("satin", COAL, (long * .30, .0120, .0014), (long * .66, 0, .0100 + h * .335), .0008)
    m.box("satin", COAL, (.020, .034, .026), (-long * .43, y, .006), .003)


def tape_dispenser(m, w, d, h, room, colour="#2f6b72"):
    long, wide, y = min(.152, w), .046, NEAR + .024
    line = [(-long / 2, 0), (long / 2, 0), (long / 2, h * .46), (long * .40, h * .50), (long * .16, h * .34), (-long * .02, h * .34), (-long * .08, h * .44), (-long * .40, h * .44), (-long / 2, h * .30)]
    bm = bmesh.new()
    ends = [[bm.verts.new((x, e, z)) for x, z in line] for e in (-wide / 2, wide / 2)]
    for i in range(len(line)):
        k = (i + 1) % len(line)
        bm.faces.new((ends[0][i], ends[0][k], ends[1][k], ends[1][i]))
    for e in ends:
        bm.faces.new(e)
    m.add(bm, "satin", colour, (0, y, 0), smooth=False)
    r, x, z = h * .46, -long * .23, h * .56
    m.turned("tape", "#e6d9a8", [(r * .60, -.011), (r, -.011), (r, .011), (r * .60, .011)], (x, y, z), FRONT, 24)
    m.turned("satin", "#e9e6dc", [(r * .60, -.012), (r * .30, -.012), (r * .30, .012), (r * .60, .012)], (x, y, z), FRONT, 18)
    m.rod("satin", COAL, (x, y - wide * .5, z), (x, y + wide * .5, z), r * .28, 10)
    m.sheet("tape", "#e9ddb0", [(x + r * .55, y - .010, z + r * .84), (x + r * .55, y + .010, z + r * .84), (long * .44, y + .010, h * .56), (long * .44, y - .010, h * .56)])
    m.box("steel", "#d3d7db", (.004, .026, .010), (long * .455, y, h * .48), .0004)


def hole_punch(m, w, d, h, room, colour="#33475c"):
    long, y = min(.126, w), NEAR + .026
    back = min(.060, room)
    m.box("satin", COAL, (long, back, .010), (0, NEAR + back / 2, 0), .002)
    m.box("steel", "#c3c7cc", (long * .96, .026, .0014), (0, NEAR + .014, .010), .0003)
    for x in (-1, 1):
        m.box("satin", toned(colour, .8), (.022, .030, h * .52), (x * .040, y + .004, .010), .003)
        m.turned("steel", "#dfe2e6", [(.0055, 0), (.0055, .010), (0, .011)], (x * .040, NEAR + .013, h * .40), sides=10)
        m.flat("matte", "#0c0c0d", ring(.0036, 1, 10), (x * .040, NEAR + .0060, .0119))
    with m.moved((0, y + .012, h * .60), 0, roll=-.20):
        m.box("gloss", colour, (long * .98, .034, .0080), (0, -.010, 0), .0034, steps=2, corner=.010)
        m.box("satin", COAL, (long * .60, .012, .0012), (0, -.016, .0080), .0005)


def binder_clips(m, w, d, h, room):
    """A heap of clips, one of them big."""
    clip(m, (0, NEAR + .020, 0), .05, min(.050, w), h * .80, "#1b1c1f")
    if room > .060:
        clip(m, (-.014, NEAR + .050, 0), 1.0, .026, .020, "#b5382f")
        clip(m, (.018, NEAR + .054, 0), -.5, .026, .020, "#2f5f8f")


def clip(m, at, turn, wide, h, colour):
    with m.moved(at, turn):
        half, low = h * .34, h * .72
        extruded(m, "matte", colour, [(-half, 0), (-.0012, low), (.0012, low), (half, 0)], wide, smooth=False)
        for s in (-1, 1):
            y0, y1 = s * h * .10, s * h * .30
            a = [(-wide * .30, y0, low * .84), (-wide * .13, (y0 + y1) / 2, h * .98), (-wide * .20, y1, h * 1.18), (0, y1 * 1.1, h * 1.27), (wide * .20, y1, h * 1.18), (wide * .13, (y0 + y1) / 2, h * .98), (wide * .30, y0, low * .84)]
            m.hose("steel", "#cdd1d6", a, max(.0009, h * .030), 5)


def pin_pot(m, w, d, h, room, colour="#e4ddcc"):
    r = min(.031, room / 2)
    y, tall = NEAR + r, h * .72
    m.turned("satin", colour, [(r * .92, 0), (r, .003), (r, tall), (r * .92, tall), (r * .90, tall * .72)], (0, y, 0), sides=18)
    m.turned("cloth", "#6a5a48", [(0, tall * .82), (r * .91, tall * .80)], (0, y, 0), sides=14)
    for i in range(11):
        a, far, c = i * 2.4, r * .74 * (i / 11) ** .5, RAINBOW[(i * 5) % 9]
        x, q = far * cos(a), far * sin(a)
        m.turned("gloss", c, [(.0036, 0), (.0022, .0024), (.0022, .0060), (.0046, .0084), (0, .0092)], (x, y + q, tall * .84), (.5 * sin(i * 1.7), .5 * cos(i * 2.1), 0), 8)


def band_ball(m, w, d, h, room):
    """Rubber bands wound into a ball."""
    r = min(h, .054) / 2
    y = NEAR + r + .001
    m.turned("matte", "#a88a5a", [(r * .95 * sin(PI * k / 8), r - r * .95 * cos(PI * k / 8)) for k in range(9)], (0, y, 0), sides=14)
    for i in range(15):
        turn = Matrix.Rotation(i * 1.13, 4, "Z") @ Matrix.Rotation(.35 + i * .47, 4, "X")
        off = (i % 5 - 2) * r * .14
        q = math.sqrt(max(0, r * r - off * off)) * .985
        line = [(turn @ Vector((q * cos(k * PI / 8), q * sin(k * PI / 8), off))) + Vector((0, y, r)) for k in range(16)]
        m.hose("satin", ("#c9a46a", "#b5382f", "#2f62a8", "#3f8a57", "#d9b24a", "#c9a46a", "#a03f78")[i % 7], line, .0021, 4, closed=True, flat=.8)


def tape_roll(m, w, d, h, room, colours=("#b98343", "#7fa8a0", "#c9543a"), small=False):
    """Rolls of tape, one leaning on the others."""
    r = min(.0235 if small else .030, room / 2, (w + .010) / 2)
    n = max(2, round(h / .022))
    for i in range(n):
        z, tall, c = i * h / n, h / n - .0008, colours[i % len(colours)]
        with m.moved((.002 * (-1) ** i * (i > 0), NEAR + r, z)):
            m.turned("tape", c, [(r * .985, 0), (r, .001), (r, tall - .001), (r * .985, tall), (r * .66, tall)], sides=24)
            m.turned("card", "#a08560", [(r * .66, tall), (r * .60, tall), (r * .60, 0)], sides=20)
            if i == n - 1:
                m.turned("matte", "#3a3028", [(0, .0004), (r * .60, .0004)], sides=16)
    m.box("tape", toned(colours[(n - 1) % len(colours)], 1.05), (.016, h / n * .9, .0004), (r * .1, NEAR + .0002, h * (n - 1) / n + .012), 0, turn=(PI / 2, 0, 0))


def glue_and_ink(m, w, d, h, room):
    """A glue stick and a bottle of correction fluid."""
    r, x = .0135, -.014
    m.turned("satin", "#e8b52f", [(0, 0), (r, 0), (r, h * .66)], (x, NEAR + r, 0), sides=16)
    m.turned("satin", "#c9342c", [(r * 1.04, h * .66), (r * 1.04, h - .002), (r * .92, h), (0, h)], (x, NEAR + r, 0), sides=16)
    m.turned("satin", "#f4f4f1", [(0, 0), (r * .92, 0), (r * .92, h * .46), (r * .5, h * .56)], (.018, NEAR + r + .008, 0), sides=14)
    m.turned("satin", "#2f5f9a", [(r * .58, h * .54), (r * .50, h * .86), (0, h * .87)], (.018, NEAR + r + .008, 0), sides=12)
    m.box("satin", "#2f5f9a", (.0004, .016, h * .24), (.018 + r * .925, NEAR + r + .008, h * .10), 0)


def ink_bottle(m, w, d, h, room):
    y, back = NEAR + .024, .046
    m.box("glass", "#1d2f55", (.050, back, h * .66), (0, y, 0), soft=.007, steps=2)
    m.turned("satin", "#17181b", [(.0165, 0), (.0165, h * .28), (.0145, h * .32), (0, h * .32)], (0, y, h * .66), sides=18)
    m.turned("alloy", "#c9a95e", [(.0168, h * .02), (.0168, h * .07)], (0, y, h * .66), sides=18)
    m.printed("ink", (.038, h * .36), (0, y - back / 2 - .0004, h * .33), FRONT, "#f1ead8")
    if room > .10:                                                        # and the pen it fills
        with m.moved((.002, NEAR + .066, .0056), .35):
            m.rod("gloss", "#3a1f24", (-.060, 0, 0), (.040, 0, 0), .0056, 10)
            m.rod("alloy", "#cfae62", (.004, 0, 0), (.008, 0, 0), .0060, 10, .0002)
            m.cut("alloy", "#d9bb6a", [(.040, -.0036), (.040, .0036), (.050, .0030), (.062, 0), (.050, -.0030)], .0010)


def stamp(m, w, d, h, room):
    """A rubber stamp beside its pad."""
    wood = "#b07a45"
    m.box("matte", "#5c2a2a", (.050, .030, .004), (0, NEAR + .017, 0), 0)
    m.box("timber", wood, (.054, .034, h * .24), (0, NEAR + .017, .004), .002)
    r = .0125
    m.turned("timber", toned(wood, .82), [(r * .70, 0), (r * .46, h * .20), (r * .60, h * .34), (r, h * .52), (r * .90, h * .64), (r * .4, h * .68), (0, h * .68)], (0, NEAR + .017, h * .26), sides=14)
    if room > .085:
        with m.moved((.002, NEAR + .062, 0), .12):
            m.box("satin", "#33363d", (.066, .040, .008), (0, 0, 0), .0014)
            m.box("cloth", "#3a2f6b", (.056, .030, .0006), (0, 0, .008), 0)


notes_out = []


def note_cube(m, w, d, h, room):
    back = min(.066, room)
    wide = min(.066, w + .010)
    for i, c in enumerate(("#8fc4d6", "#e9a0a8", "#efd668")):
        m.box("pages", c, (wide, back, h * (.42, .33, .25)[i] - .0004), (.0008 * (i - 1), NEAR + back / 2, h * (0, .42, .75)[i]), .0002)
    notes_out.append(3 + len(notes_out) % 3)
    m.printed(f"note{notes_out[-1]}", (wide - .001, back - .001), (.0008, NEAR + back / 2, h + .0002), (0, 0, upright(m, (0, PI))), "#efd668")


def sharpener(m, w, d, h, room):
    """A desk pencil sharpener with a handle to turn, a pencil in it."""
    body, y = "#2f5a4a", .020                                              # the pencil goes in from the far side
    with m.moved((0, NEAR + .004, 0), PI / 2):
        m.box("satin", body, (.034, .046, h * .26), (.018, 0, 0), .003)
        m.box("satin", "#dfe6e2", (.022, .034, h * .30), (.018, 0, h * .24), .003)                       # its drawer, half full of shavings
        for i in range(5):
            m.turned("matte", ("#d9b07a", "#c98a4a")[i % 2], [(.0040, 0), (.0062, .0040)], (.012 + .003 * (i % 3), -.012 + .006 * i, h * .52), (.5 * i, .4, i), 9)
        r = h * .38
        m.turned("satin", body, [(r * .92, 0), (r, .003), (r, .026), (r * .86, .034), (r * .50, .038)], (.002, 0, h * .70), LYING, 24)
        m.turned("steel", "#c9cdd2", [(r * .44, .0385), (r * .30, .0385)], (.002, 0, h * .70), LYING, 16)
        m.hose("steel", "#c9cdd2", [(.003, 0, h * .70), (-.004, 0, h * .70), (-.0045, y * .4, h * .86), (-.0045, y, h * 1.06)], .0026, 7)
        m.turned("satin", "#1b1c1f", [(0, 0), (.0058, .001), (.0062, .010), (0, .013)], (-.0125, y, h * 1.06), LYING, 12)
        long = min(.082, max(.045, room - .062))
        wooden_pencil(m, (.040 + long, 0, h * .70), (.036, 0, h * .70), "#d9a62e")


def mints(m, w, d, h, room):
    """A round tin of mints, open."""
    r = min(.030, room / 2.4, w / 2 + .003)
    y = NEAR + r
    m.turned("steel", "#c4432f", [(r * .97, 0), (r, .002), (r, .017)], (0, y, 0), sides=34)
    m.turned("steel", "#d9dce0", [(r, .017), (r * .985, .0185), (r * .95, .0180), (r * .95, .003), (0, .003)], (0, y, 0), sides=34)
    for i in range(17):
        a, q = i * 2.4, r * .78 * ((i + .4) / 17) ** .5
        m.turned("matte", ("#fbfbf8", "#eaf3f1")[i % 2], [(.0052, 0), (.0062, .0014), (.0062, .0030), (.0050, .0044), (0, .0046)], (q * cos(a), y + q * sin(a), .0060 + .0056 * (1 - i / 17)), (.35 * sin(i), .30 * cos(i * 2), 0), 12)
    with m.moved((r * .30, y + r * .84, .0170), .35):                      # its lid leans on it
        with m.moved((0, 0, 0), 0, roll=.50):
            m.turned("steel", "#c4432f", [(r * 1.02, 0), (r * 1.03, .001), (r * 1.03, .006), (r * .98, .0075), (0, .0075)], (0, r * .20, 0), sides=34)
            m.turned("satin", "#f6efe0", [(r * .84, .0078), (r * .78, .0078)], (0, r * .20, 0), sides=30)
            with m.moved((0, r * .20, 0), m.view - PI / 2 - .35):
                m.text("satin", "#f6efe0", "MINTS", r * .34, (0, 0, .0080), wide=r * 1.25)


def pencil_cup(m, w, d, h, room, colour="#d9d2c2"):
    r = min(.036, room / 2)
    y, tall = NEAR + r, max(h, .070)
    m.turned("gloss", colour, [(r * .90, 0), (r * .96, .003), (r, tall), (r * .92, tall), (r * .88, tall * .4)], (0, y, 0), sides=20)
    m.turned("matte", "#1b1b1d", [(0, tall * .42), (r * .89, tall * .42)], (0, y, 0), sides=14)
    for i in range(7):
        a, far = i * 2.4 + .4, .62 + .24 * (i % 2)
        foot = Vector((-r * .4 * cos(a), y - r * .4 * sin(a), tall * .42))
        top = Vector((r * far * cos(a), y + r * far * sin(a), tall + .030 + .012 * (i % 3)))
        if i == 3:
            m.box("timber", "#d9b887", (.013, .0024, .070), (*top[:2], tall * .8), 0, turn=(.12, .10, a))
        elif i % 3 == 0:
            biro(m, foot, top, ("#b5382f", "#2f5f8f", "#26282d")[i // 3], cap=True)
        else:
            wooden_pencil(m, foot, top, RAINBOW[(i * 5) % 12])


# ------------------------------------------------------------------ cups, food and plants
MUGS = {"stripe": ("#ece6d8", "#2f5f7a"), "red": ("#b23a2e", None), "speckled": ("#d3cdbf", "#6a6258"), "blue": ("#33567a", None), "mustard": ("#cf9a35", "#efe6d2"), "green": ("#4d6b57", "#e6ddc8")}


def mug(m, w, d, h, room, look="stripe", drink="coffee"):
    colour, second = MUGS[look]
    r, tall = min(.040, room / 2), .082
    y = NEAR + r
    m.turned("gloss", colour, [(r * .80, 0), (r * .95, .004), (r, .012), (r, tall - .002), (r * .97, tall), (r * .92, tall - .001), (r * .90, tall * .5)], (0, y, 0), sides=28)
    top = tall * (.30 if drink == "none" else .84)
    m.turned("liquid", {"coffee": "#4a2a16", "tea": "#8a5a34", "latte": "#c79a68", "cocoa": "#6b4128", "none": "#3a2010"}[drink], [(0, top), (r * .905, top)], (0, y, 0), sides=28)
    if drink == "latte":                                                   # a heart poured in its foam
        heart = [(.0135 * 1.15 * sin(a) ** 3, .0135 * (.8125 * cos(a) - .3125 * cos(2 * a) - .125 * cos(3 * a) - .0625 * cos(4 * a))) for a in (k * 2 * PI / 28 for k in range(28))]
        for size, lift, c in ((1.55, .0006, "#e2c49c"), (1.15, .0016, "#f6ead6")):
            with m.moved((0, y, top), m.view - PI / 2):
                m.flat("satin", c, [(p * size, q * size) for p, q in heart], (0, 0, lift))
    if drink == "cocoa":                                                   # marshmallows
        for i in range(7):
            a, q = i * 2.4, r * .62 * (i / 7) ** .5
            m.pebble("matte", ("#fbf3ee", "#f3c4c4")[i % 3 == 1], (.0135, .0135, .0120), (q * cos(a), y + q * sin(a), top - .003 + .004 * (i % 2)), square=.7, cuts=3, turn=(.3 * (i % 2), .2, i * .9))
    if drink == "tea":                                                     # the bag is still in it, its string over the side
        over = -PI * .22 if sin(m.view) > 0 else PI * .78
        o = Vector((cos(over), sin(over), 0))
        c0 = Vector((0, y, 0))
        m.pebble("matte", "#7a4420", (.021, .026, .007), (o.x * r * .30, y + o.y * r * .30, top - .003), square=.6, cuts=3, turn=(0, 0, over))
        m.hose("matte", "#f3efe4", curved([c0 + o * r * .42 + Vector((0, 0, top + .003)), c0 + o * r * .84 + Vector((0, 0, tall * .97)), c0 + o * r * 1.0 + Vector((0, 0, tall + .0015)), c0 + o * r * 1.06 + Vector((0, 0, tall * .80)), c0 + o * r * 1.08 + Vector((0, 0, tall * .62))], 3), .0008, 4)
        with m.moved(tuple(c0 + o * r * 1.09 + Vector((0, 0, tall * .36))), over + PI / 2):
            m.box("satin", "#e2b23c", (.017, .0010, .021), (0, 0, 0), 0)
            m.box("satin", "#b5382f", (.009, .0012, .009), (0, 0, .006), 0)
    if drink == "none":                                                    # drunk, and the spoon left in it
        m.turned("gloss", "#5a3420", [(r * .915, tall * .60), (r * .905, tall * .57)], (0, y, 0), sides=28)
        a = m.view - .5
        out_ = Vector((cos(a), sin(a), 0))
        m.hose("steel", "#d3d6db", [Vector((0, y, 0)) - out_ * r * .55 + Vector((0, 0, tall * .34)), Vector((0, y, 0)) + out_ * r * .90 + Vector((0, 0, tall * 1.03)), Vector((0, y, 0)) + out_ * r * 1.62 + Vector((0, 0, tall * 1.38))], [.0016, .0020, .0034], 7, flat=.6)
    if second and look == "speckled":
        for i in range(26):
            a, z = i * 2.4, tall * (.10 + .86 * (i * .37 % 1))
            m.flat("satin", second, ring(.0011 + .0006 * (i % 3), 1.3, 5), ((r + .0004) * cos(a), y + (r + .0004) * sin(a), z), (PI / 2, 0, a + PI / 2))
    elif second:
        m.turned("gloss", second, [(r + .0003, tall * .66), (r + .0003, tall * .84)], (0, y, 0), sides=28)
    a = PI * .5 + (.35 if room > .085 else .8) * (1 if sin(m.view) > 0 else -1)                # its handle, out of the road's way
    out = Vector((cos(a), sin(a), 0))
    m.hose("gloss", colour, curved([Vector((0, y, z)) + out * (r + q) for q, z in ((-.002, tall * .80), (.016, tall * .82), (.026, tall * .64), (.024, tall * .40), (.010, tall * .22), (-.002, tall * .20))], 3), .0048, 8)


def apple(m, w, d, h, room, colour="#a8322a", blush="#c9a03a"):
    r = min(.036, room / 2)
    y, n = NEAR + r, 9
    line = [(r * .20, .002), (r * .62, 0), (r * .92, r * .42), (r, r * .95), (r * .90, r * 1.42), (r * .60, r * 1.74), (r * .30, r * 1.78), (r * .10, r * 1.60), (0, r * 1.52)]
    body = m.turned("gloss", colour, line, (0, y, 0), sides=20)
    tint = body.data.color_attributes["Tint"].data
    warm, cool = linear(blush), linear(colour)
    for loop in body.data.loops:                                          # paler round the stalk, and down one side
        v = body.data.vertices[loop.vertex_index].co
        much = max(0, min(1, (v.z / (r * 1.78) - .72) * 2.6)) * .7 + .22 * (.5 + .5 * v.x / r)
        tint[loop.index].color = (*(a + (b - a) * min(1, much) for a, b in zip(cool, warm)), 1)
    m.hose("matte", "#4a3420", [(0, y, r * 1.50), (.002, y, r * 1.80), (.007, y + .002, r * 2.08)], [.0016, .0013, .0019], 5)
    blade(m, "#5f7f45", (.003, y, r * 1.84), .6, 1.25, .026, .012, .3, 4)


def mandarin(m, w, d, h, room):
    """Two of them, one half peeled."""
    r = min(.029, room / 2)
    for x, y, c in ((-.004, NEAR + r, "#d9782a"),) + (((.012, NEAR + r * 2.95, "#e08a35"),) if room > .110 else ()):
        m.turned("satin", c, [(0, .001), (r * .55, .001), (r * .95, r * .55), (r, r * .90), (r * .84, r * 1.36), (r * .42, r * 1.62), (0, r * 1.60)], (x, y, 0), sides=20)
        m.turned("matte", "#4f6b35", [(.0034, 0), (.0024, .0012), (0, .0016)], (x, y, r * 1.60), sides=6)
    for i in range(3):
        blade(m, "#4f7a45", (-.004, NEAR + r, r * 1.62), 1 + i * 2.2, 1.3, .030, .014, .35, 4)


def banana(m, w, d, h, room):
    """Two bananas."""
    for i, (y, s) in enumerate(((NEAR + .020, 1.0), (NEAR + .046, .94))):
        if NEAR + room < y + .018:
            continue
        line = [Vector((s * .092 * sin(a), y + s * .070 * (1 - cos(a)) * (1 if room > .09 else .45), .0165 + .006 * i)) for a in (-.98 + 1.96 * k / 10 for k in range(11))]
        r = [.0048, .0095, .0150, .0168, .0174, .0176, .0174, .0168, .0150, .0098, .0045]
        m.hose("satin", ("#d9b437", "#cfae35")[i], line, r, 6)
        m.hose("matte", "#6b5a2a", [line[0], line[0] + (line[0] - line[1]).normalized() * .016], [.0046, .0038], 6)
        m.hose("matte", "#2f2718", [line[-1], line[-1] + (line[-1] - line[-2]).normalized() * .004], [.0046, .0030], 6)


def crisps(m, w, d, h, room):
    """An opened packet."""
    from making import COVERS
    long, back, n, k = min(.170, w + .010), min(.120, room), 16, 9
    x0, y0, x1, y1 = COVERS["crisps"]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    rows = []
    for i in range(n + 1):
        u = i / n * 2 - 1
        row = []
        for q in range(k + 1):
            v = q / k * 2 - 1
            puff = (1 - min(1, abs(u) / .90) ** 2.4) * (1 - abs(v) ** 3)
            crease = (.0022 * sin(8 * v + 3 * u) + .0016 * sin(13 * v)) * max(0, abs(u) - .45) / .55 + .0010 * sin(11 * u + 2 * v)
            row.append((bm.verts.new((u * long / 2 * (1 - .02 * v * v), v * back / 2 * (.92 + .08 * abs(u) ** 3), .004 + h * .84 * puff ** .60 + crease)), (i / n, q / k)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for q in range(k):
            f = bm.faces.new([p[0] for p in (a[q], b[q], b[q + 1], a[q + 1])])
            for loop, (_, (s, t)) in zip(f.loops, (a[q], b[q], b[q + 1], a[q + 1])):
                loop[layer].uv = (x0 + (x1 - x0) * s, y0 + (y1 - y0) * t)
    with m.moved((0, NEAR + back / 2, 0), upright(m, (0, PI))):
        m.add(bm, "cover", "#ffffff", own_uv=True, as_drawn=True)


def cactus(m, w, d, h, room, look=0):
    """A small one in its pot: a barrel, a tall one with arms, or a round one in flower."""
    r = min(.033, room / 2)
    y, tall = NEAR + r, .046
    pot, green = ("#b3684a", "#e2ddd0", "#54707a", "#d9b35a")[look % 4], ("#5a7d4e", "#4c7355", "#6f8f5a", "#557a5e")[look % 4]
    m.turned("matte" if look % 4 == 0 else "gloss", pot, [(r * .70, 0), (r * .90, tall * .72), (r, tall * .74), (r, tall), (r * .90, tall), (r * .88, tall * .8)], (0, y, 0), sides=20)
    m.turned("matte", "#4b3b2d", [(0, tall * .86), (r * .89, tall * .84)], (0, y, 0), sides=14)
    ribs = 11
    if look % 4 == 1:
        columns = ((0, 0, .0120, .062), (.012, .008, .0075, .030), (-.013, -.004, .0070, .022))
    elif look % 4 == 3:
        columns = ((-.010, .004, .0130, .030), (.012, -.006, .0115, .024), (.004, .014, .0100, .020))
    else:
        columns = ((0, 0, r * .78, .040),)
    for x, q, wide, high in columns:
        bm = bmesh.new()
        rings = []
        for t in (0, .35, .62, .85, 1):
            far = wide * ((.86 + .14 * sin(PI * t)) if t < .75 else math.sqrt(max(0, 1 - ((t - .70) / .30) ** 2)) * .95 + .05)
            rings.append([bm.verts.new((far * (1 if i % 2 else .84) * cos(i * PI / ribs), far * (1 if i % 2 else .84) * sin(i * PI / ribs), high * t)) for i in range(2 * ribs)])
        for a, b in zip(rings, rings[1:]):
            for i in range(2 * ribs):
                bm.faces.new((a[i], a[(i + 1) % (2 * ribs)], b[(i + 1) % (2 * ribs)], b[i]))
        bm.faces.new(rings[-1])
        m.add(bm, "satin", green, (x, y + q, tall * .84))
        for i in range(ribs):                                              # spines, a pale tuft here and there along each rib
            a = (2 * i + 1) * PI / ribs
            for t in ((.35, .72) if wide > .012 else (.6,)):
                m.flat("matte", "#efe8cf", ring(.0015, 1, 4), (x + wide * 1.02 * cos(a), y + q + wide * 1.02 * sin(a), tall * .84 + high * t), (.9, 0, a + PI / 2))
        if look % 4 in (0, 2):
            for i in range(5):
                a = i * 1.26
                m.pebble("satin", ("#d9486a", "#e9b83a")[look % 4 == 2], (.009, .006, .004), (x + .006 * cos(a), y + q + .006 * sin(a), tall * .84 + high * .98), turn=(0, 0, a), cuts=1)


def cacti(m, w, d, h, room, looks=(0, 1, 3)):
    """Three little pots in a row."""
    for i, look in enumerate(looks):
        with m.moved(((i - 1) * w * .345, 0, 0)):
            cactus(m, w / 3 - .010, d, h, min(room, .050), look)


def planter(m, w, d, h, room, colour="#d8d2c4"):
    """A trough of succulents."""
    long, back, tall = min(.170, w + .010), min(.070, room), h * .72
    with m.moved((0, NEAR + back / 2, 0)):
        for size, at in (((long, .006, tall), (0, -back / 2 + .003, 0)), ((long, .006, tall), (0, back / 2 - .003, 0)), ((.006, back, tall), (-long / 2 + .003, 0, 0)), ((.006, back, tall), (long / 2 - .003, 0, 0))):
            m.box("gloss", colour, size, at, .0015)
        m.box("matte", "#43352a", (long - .010, back - .010, .0004), (0, 0, tall * .80), 0)
        for i, (x, c, n, kind) in enumerate(((-.056, "#7fa38a", 9, 0), (-.012, "#5f8a5c", 11, 1), (.030, "#9a7f92", 9, 0), (.062, "#83a35f", 7, 1))):
            rosette(m, (x * long / .17, (-1) ** i * back * .10, tall * .80), c, n, kind, back * .40)


def petal(m, colour, size, at, turn):
    """A fat leaf of a succulent, standing on its end: a pointed lozenge, soft all round."""
    bm, rings = bmesh.new(), []
    for z, wide in ((0, .55), (.55, 1), (.86, .62)):
        rings.append([bm.verts.new((size[0] / 2 * wide * x, size[1] / 2 * wide * y, size[2] * z)) for x, y in ((1, 0), (0, 1), (-1, 0), (0, -1))])
    tip = bm.verts.new((0, 0, size[2]))
    for a, b in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
    for k in range(4):
        bm.faces.new((rings[-1][k], rings[-1][(k + 1) % 4], tip))
    m.add(bm, "satin", colour, at, turn)


def rosette(m, at, colour, n, kind, wide):
    for row, (count, lean, long) in enumerate(((n, 1.15, 1.0), (n - 3, .74, .80), (max(3, n - 5), .32, .56))):
        for i in range(count):
            a = i * 2 * PI / count + row * .45
            if kind:
                petal(m, toned(colour, .82 + .16 * row, .05), (wide * .24, wide * .13, wide * long * 1.25), at, (lean * .9, 0, a + PI / 2))
            else:
                petal(m, toned(colour, .82 + .14 * row, .05), (wide * .42, wide * .24, wide * long * 1.08), (at[0] + .003 * cos(a), at[1] + .003 * sin(a), at[2] - .002), (lean, 0, a + PI / 2))


def succulent(m, w, d, h, room, colour="#d9d4c9"):
    r = min(.036, room / 2)
    y, tall = NEAR + r, min(h, .056) * .80
    m.turned("gloss", colour, [(r * .72, 0), (r * .84, .003), (r * .98, tall * .92), (r, tall), (r * .90, tall), (r * .88, tall * .86)], (0, y, 0), sides=24)
    m.turned("matte", "#3b2d22", [(0, tall * .90), (r * .89, tall * .88)], (0, y, 0), sides=16)
    rosette(m, (0, y, tall * .86), "#6f9a78", 9, 0, r * 1.0)


def candle_jar(m, w, d, h, room, colour="#33463c"):
    r = min(.036, room / 2)
    y = NEAR + r
    m.turned("glass", colour, [(r * .95, 0), (r, .004), (r, h - .001), (r * .97, h), (r * .91, h - .001), (r * .90, h * .70)], (0, y, 0), sides=26)
    m.turned("satin", "#efe6cf", [(r * .905, h * .70), (r * .45, h * .685), (0, h * .69)], (0, y, 0), sides=20)
    m.rod("matte", "#1d1a18", (0, y, h * .68), (.002, y + .001, h * .84), .0011, 5)
    m.printed("stamp", (.034, .012), (0, y - r - .0006, h * .36), FRONT, "#f1ead8")


# ------------------------------------------------------------------ what else ends up on a desk or under it
def tissue(m, at, wide, high, colour="#fbfaf6"):
    """The one that is pulled up and waiting: gathered where it comes out of the slot, spreading out in folds, its corners drooping."""
    n, rows = 26, 9
    for part, (lean, slide) in enumerate(((1, 0), (-1, .6))):
        for face in (1, -1):
            bm, grid = bmesh.new(), []
            for k in range(rows + 1):
                t, row = k / rows, []
                for i in range(n + 1):
                    u = 2 * i / n - 1
                    edge = high * (1 - .16 * abs(u) ** 2 + .06 * cos(3 * u + slide))
                    fold = sin(u * 6.4 + slide * 3) * .50 + .40 * sin(u * 3.1 + 1 + slide)
                    fall = max(0, t - .55) / .45
                    row.append(bm.verts.new((at[0] + wide * u * (.40 + .60 * t ** .8 - .26 * fall ** 2 * abs(u) ** 3), at[1] + lean * (.0015 + high * (.34 * t ** 1.5 + .22 * fall ** 2)) + .0085 * fold * (.25 + t),
                                             at[2] + edge * (t - .34 * fall ** 2 * (1 + .5 * abs(u))))))
                grid.append(row)
            for a, b in zip(grid, grid[1:]):
                for i in range(n):
                    q = (a[i], a[i + 1], b[i + 1], b[i])
                    bm.faces.new(q if face > 0 else q[::-1])
            m.add(bm, "matte", colour, as_drawn=True)


def loaf(m, a, b, r):
    """A baguette, slashed along its top."""
    a, b = Vector(a), Vector(b)
    along, n = (b - a).normalized(), 14
    across = along.cross(Vector((0, 0, 1))).normalized()
    top = across.cross(along).normalized()
    wide = [r * max(.30, (1 - abs(2 * i / n - 1) ** 5) ** .5) * (1 + .035 * sin(i * 2.3)) for i in range(n + 1)]
    m.hose("matte", "#b97a38", [a.lerp(b, i / n) + top * .010 * sin(PI * i / n) for i in range(n + 1)], wide, 12)
    for k in range(5):                                                     # where it was slashed it opened, and is paler
        t = .16 + .17 * k
        p, rows = a.lerp(b, t) + top * .010 * sin(PI * t), []
        for i in range(7):
            u = i / 6 * 2 - 1
            side = u * 1.05
            rows.append(p + along * u * r * .95 + (across * sin(side) + top * cos(side)) * r * 1.012)
        m.hose("matte", "#e3bd82", rows, [r * (.03 + .20 * (1 - (i / 3 - 1) ** 2)) for i in range(7)], 5)


def shopping(m, x, h):
    """What is in the bag from the market: bread, milk, a lettuce, tomatoes, lemons."""
    low = h * .44
    loaf(m, (x - .020, .044, h * .30), (x + .148, .040, h * 1.30), .0285)
    loaf(m, (x - .012, .000, h * .36), (x + .128, -.002, h * 1.20), .0255)
    # Milk: a carton with a folded top.
    a, tall = .035, h * .96
    with m.moved((x - .076, .034, 0), .06):
        m.box("satin", "#eef1f3", (2 * a, 2 * a, tall - low), (0, 0, low), .0012)
        m.box("satin", "#2f6fae", (2 * a + .0008, 2 * a + .0008, h * .16), (0, 0, tall - h * .20), .0012)
        bm = bmesh.new()
        v = [bm.verts.new(p) for p in ((-a, -a, tall), (a, -a, tall), (a, a, tall), (-a, a, tall), (-a, 0, tall + .030), (a, 0, tall + .030), (-a + .017, 0, tall + .020), (a - .017, 0, tall + .020))]
        for q in ((0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 6), (3, 6, 4), (3, 0, 6), (1, 7, 5), (2, 5, 7), (1, 2, 7)):
            bm.faces.new([v[i] for i in q])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m.add(bm, "satin", "#eef1f3", smooth=False)
        m.box("satin", "#e2e6ea", (2 * a, .0026, .015), (0, 0, tall + .028), .0004)
        slope = math.atan2(.030, a)
        m.text("satin", "#2f6fae", "MILK", .014, (-.006, -a * .52, tall + .0148), (slope, 0, 0), wide=.036)
        m.turned("satin", "#c4342c", [(.0085, 0), (.0085, .007), (.0075, .009), (0, .009)], (.0225, -a * .52, tall + .0125), (slope, 0, 0), 14)
    # The lettuce: big frilled leaves round a tight heart.
    for ring_, (n, lean, long, wide, colour) in enumerate(((7, 1.10, .056, .056, "#5f8f35"), (6, .84, .049, .050, "#7aa845"), (5, .52, .040, .040, "#9bbf58"), (3, .25, .029, .028, "#bcd27a"))):
        for i in range(n):
            frilled(m, colour, (x - .066, -.026, low + .034 + .004 * ring_), i * 2 * PI / n + ring_ * .55 + m.random.uniform(-.12, .12), lean, long, wide, ring_ + i)
    for i, (px, py, z) in enumerate(((-.008, -.040, .010), (.040, -.043, .006), (.084, -.038, .010))):
        r = (.0235, .0250, .0240)[i]
        with m.moved((x + px, py, low + z), i * 1.3, tip=.12 * (-1) ** i):
            m.turned("gloss", ("#c5301f", "#cf3a22", "#bd2b1f")[i], [(0, 0), (r * .60, 0), (r * .93, r * .38), (r, r * .82), (r * .90, r * 1.25), (r * .60, r * 1.52), (r * .25, r * 1.56), (0, r * 1.46)], sides=20)
            for k in range(5):
                leaf(m, "#4f7a34", (0, 0, r * 1.50), k * 2 * PI / 5, 1.30, r * .72, r * .22, .5, 3)
            m.hose("matte", "#5f7f3c", [(0, 0, r * 1.46), (.001, 0, r * 1.70), (.004, .001, r * 1.92)], [.0017, .0014, .0020], 6)


def frilled(m, colour, foot, aim, lean, long, wide, seed):
    """A lettuce leaf: cupped, with a pale rib and a wavy edge."""
    out, side, foot = Vector((cos(aim), sin(aim), 0)), Vector((-sin(aim), cos(aim), 0)), Vector(foot)
    n, k_ = 5, 4
    for face in (1, -1):
        bm, p, rows, tints = bmesh.new(), foot.copy(), [], []
        for i in range(n + 1):
            t = i / n
            half = wide / 2 * sin(PI * min(.97, .16 + .80 * t)) ** .7
            a = lean - .55 * t
            up = Vector((-out.x * cos(a), -out.y * cos(a), sin(a)))
            row = []
            for k in range(k_ + 1):
                u = 2 * k / k_ - 1
                wave = .0050 * sin(seed + 5.5 * u + 7 * t) * abs(u) ** 1.5 * t + .0045 * (k % 2 - .5) * (abs(u) > .9 or i == n)
                row.append(bm.verts.new(p + side * half * u + up * (half * .55 * u * u + wave)))
            rows.append(row)
            p = p + (out * sin(a) + Vector((0, 0, cos(a)))) * long / n
        base, pale = linear(colour), linear("#dfe6b4")
        for i in range(n):
            for k in range(k_):
                q = (rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k])
                f = bm.faces.new(q if face > 0 else q[::-1])
                for loop in f.loops:
                    row = i if loop.vert in rows[i] else i + 1
                    much = .75 * max(0, 1 - 2.6 * abs(2 * rows[row].index(loop.vert) / k_ - 1)) * (1 - .6 * row / n)
                    tints += [*(c + (d - c) * much for c, d in zip(base, pale)), 1]
        m.add(bm, "satin", colour, as_drawn=True).data.color_attributes["Tint"].data.foreach_set("color", tints)


def wrapping(m, x, h):
    """Two rolls of gift paper stood in the bag, and a reel of ribbon."""
    low = h * .44
    for i, (a, b, r, one, two) in enumerate((((-.004, .046, .30), (.128, .044, 1.32), .0215, "#b8322c", "#f2e8d6"), ((.012, .000, .28), (.120, -.004, 1.16), .0195, "#2f6b5c", "#c9a24a"))):
        a, b = Vector((x + a[0], a[1], a[2] * h)), Vector((x + b[0], b[1], b[2] * h))
        n = 11
        for k in range(n):                                                 # striped
            m.rod("satin", one if k % 2 == 0 else two, a.lerp(b, k / n), a.lerp(b, (k + 1) / n), r, 20)
        turn = (b - a).to_track_quat("Z", "Y").to_euler()
        m.turned("matte", "#a9825a", [(r * .97, 0), (r * .97, .0006), (r * .70, .0006)], b, turn, 20)
        m.turned("matte", "#2a2019", [(r * .70, 0), (0, .0001)], b + (b - a).normalized() * .0005, turn, 20)
        for q in (.90, .80):
            m.turned("matte", "#f4f1ea", [(r * q, 0), (r * (q - .035), .0002)], b + (b - a).normalized() * .0007, turn, 20)
    with m.moved((x + .066, -.038, low + .004), .5, tip=.10):
        m.turned("satin", "#e9e3d6", [(0, 0), (.029, 0), (.029, .0016), (.012, .0016)], sides=26)
        m.turned("satin", "#c0392f", [(.025, .0016), (.0256, .009), (.025, .0165)], sides=26)
        m.turned("satin", "#e9e3d6", [(.029, .0165), (.029, .0182), (.0095, .0182), (.0090, .010)], sides=26)
        m.turned("matte", "#3a3430", [(.0092, .010), (0, .0101)], sides=16)
        ribbon(m, "#c0392f", curved([Vector(p) for p in ((.0250, 0, .009), (.026, .012, .009), (.032, .020, .012), (.036, .012, .010), (.038, .020, .006))], 4), .012)


def tissue_box(m, w, d, h, room, colour="#7f9aa0"):
    long, back, tall = min(.228, w + .006), min(.118, room), max(h, .062) * .92
    with m.moved((0, NEAR + back / 2, 0)):
        m.box("card", colour, (long, back, tall), (0, 0, 0), .0014)
        m.box("card", "#efeae0", (long + .0006, back + .0006, tall * .16), (0, 0, tall * .10), 0)
        for i in range(12):                                                # leaves printed on it
            a, x, y = i * 1.9, ((i * .618) % 1 - .5) * long * .88, ((i * .5698) % 1 - .5) * back * .82
            if abs(x) > .060 or abs(y) > .034:
                m.flat("card", toned(colour, 1.32, .1), [(x + p * cos(a) - q * sin(a), y + p * sin(a) + q * cos(a)) for p, q in ((.013 * cos(j * PI / 8), .0044 * sin(j * PI / 8) * abs(sin(j * PI / 8)) ** .5) for j in range(16))], (0, 0, tall + .0002))
        m.flat("satin", "#e9edf0", ring(.0205, 2.55, 32), (0, 0, tall + .0004))          # the slot, in its rim of film
        m.flat("matte", "#2b2b2d", ring(.0150, 2.95, 32), (0, 0, tall + .0007))
        tissue(m, (0, 0, tall + .0008), .046, .052)


def telephone(m, w, d, h, room, colour="#33373d"):
    """A desk telephone: a handset in its cradle, buttons, and a curly lead from one end of the handset."""
    long, back = min(.196, w), min(.180, room)
    with m.moved((0, NEAR + back / 2, 0), upright(m, (0, PI))):
        line = [(-back / 2, 0), (-back / 2, h * .34), (-back / 2 + .004, h * .42), (back / 2 - .006, h * .78), (back / 2, h * .70), (back / 2, 0)]
        with m.moved((.010, 0, 0)):
            extruded(m, "satin", colour, line, long - .020, smooth=False)
        slope = math.atan2(h * .36, back - .010)
        with m.moved((0, -back / 2 + .004, h * .42), 0, roll=slope):
            run = (back - .010) / cos(slope)
            x0, pale = -long * .28, toned(colour, 1.5)
            for y in (.13, .87):                                           # two cups in their hollows, and a flat bar between them
                m.box("satin", toned(colour, .6), (.056, .046, .0010), (x0, run * y, 0), 0, corner=.012)
                m.box("satin", pale, (.049, .041, .026), (x0, run * y, .003), .0055, steps=2, corner=.013)
            m.box("satin", pale, (.031, run * .74, .0125), (x0, run * .5, .0205), .0050, steps=2, corner=.004)
            m.box("satin", toned(colour, .9), (.0012, run * .60, .0002), (x0, run * .5, .0331), 0)
            m.box("glass", "#1f2a26", (long * .46, run * .17, .0010), (long * .21, run * .84, 0), 0)
            m.text("gloss", "#b8d9b0", "LINE 1", run * .062, (long * .21, run * .84, .0014))
            for r in range(4):
                for c in range(3):
                    x, y = long * (.07 + .14 * c), run * (.14 + .155 * r)
                    m.box("satin", "#e9e7e0", (long * .108, run * .110, .0042), (x, y, 0), .0011)
                    m.text("satin", COAL, "*0#789456123"[r * 3 + c], run * .060, (x, y, .0045))
        way = curved([Vector(p) for p in ((-long * .28, -back / 2 + .006, h * .42 + .012), (-long * .30, -back / 2 - .010, h * .30), (-long * .44, -back / 2 - .006, .010), (-long * .57, -back * .30, .007), (-long * .55, -back * .06, .008), (-long * .42, back * .02, .012))], 16)
        coil, turn = [], 0
        for i, (p, q) in enumerate(zip(way, way[1:])):                     # wound tight all the way
            along = (q - p).normalized()
            u = along.cross(Vector((0, 0, 1))).normalized()
            v = u.cross(along)
            for k in range(2):
                turn += 1.9
                coil.append(p.lerp(q, k / 2) + (u * cos(turn) + v * sin(turn)) * .0046)
        m.hose("satin", toned(colour, 1.25), [p if p.z > .0022 else Vector((p.x, p.y, .0022)) for p in coil], .0018, 3)


def light_bulb(m, w, d, h, room):
    """A light bulb, lying where it was put down."""
    r = min(.028, h / 2)
    with m.moved((0, NEAR + r * 1.8, r), PI / 2 - .3 if w < .1 else .25):
        glass = [(r * sin(a), r - r * cos(a)) for a in (k * PI * .64 / 9 for k in range(10))]
        glass += [(r * .80, r * 1.66), (r * .66, r * 1.96), (r * .56, r * 2.22), (r * .50, r * 2.50)]
        m.turned("gloss", "#f3f0e6", glass, (-r, 0, 0), LYING, 28)
        m.turned("satin", "#fbf9f2", [(0, r * .001), (r * .30, r * .045)], (-r - .0002, 0, 0), LYING, 16)
        q = r * .48
        m.turned("alloy", "#b9bdc4", [(q * 1.10, -.001), (q * 1.10, .001), *[(q * (1.06 if k % 2 else .92), .003 + k * .0028) for k in range(7)], (q * .5, .026), (0, .027)], (r * 1.5, 0, 0), LYING, 18)
        m.turned("satin", "#26282d", [(q * .50, .0262), (q * .30, .0285), (0, .0287)], (r * 1.5, 0, 0), LYING, 14)


def alarm_clock(m, w, d, h, room, colour="#3f7a78"):
    """A wind-up one with two bells, lying back on its feet so its face shows."""
    r = min(.035, h * .5 + .004)
    y = NEAR + .032
    turn = m.view - PI / 2                                                # it looks up at whoever drives by
    turn = max(-.35, min(.35, math.atan2(sin(turn), cos(turn)))) if abs(math.atan2(sin(turn), cos(turn))) < PI / 2 else 0
    with m.moved((0, y, r * .86 + .005), turn, roll=.62):
        m.turned("gloss", colour, [(r * .72, -.022), (r * .96, -.018), (r, -.010), (r, .010), (r * .95, .015)], sides=28)
        m.turned("alloy", "#d3c08a", [(r * .96, .013), (r * .97, .016), (r * .90, .017)], sides=28)
        m.turned("satin", "#f4efe1", [(0, .0140), (r * .91, .0140)], sides=24)
        for k in range(12):
            a = k * PI / 6
            m.box("satin", COAL, (.0016 if k % 3 else .0026, r * (.10 if k % 3 else .17), .0002), (r * .76 * sin(a), r * .76 * cos(a), .0143), 0, turn=(0, 0, -a))
        for a, long, wide in ((-1.05, .46, .0030), (1.05, .66, .0022)):
            m.box("satin", COAL, (wide, r * long, .0003), (r * long * .46 * sin(a), r * long * .46 * cos(a), .0150), 0, turn=(0, 0, -a))
        m.turned("alloy", "#c9a95e", [(.0030, .0150), (.0024, .0170), (0, .0172)], sides=10)
        for s in (-1, 1):
            m.turned("alloy", "#d9c078", [(r * .40, 0), (r * .38, r * .16), (r * .22, r * .28), (0, r * .31)], (s * r * .60, r * 1.02, -.004), (-PI / 2, 0, -s * .45), 16)
            m.rod("alloy", "#b9a26a", (s * r * .45, -r * .85, -.010), (s * r * .75, -r * 1.22, -.012), .0030, 8)
        m.hose("alloy", "#c9a95e", [(-r * .42, r * 1.30, -.004), (-r * .26, r * 1.55, -.004), (r * .26, r * 1.55, -.004), (r * .42, r * 1.30, -.004)], .0017, 6)


def globe(m, w, d, h, room):
    """A little globe of the world on its stand."""
    r = min(.031, room / 2)
    y, up = NEAR + r + .002, h * .30 + r
    m.turned("timber", "#7a4a2e", [(r * .78, 0), (r * .80, .003), (r * .60, .007), (.004, .011), (.004, h * .26), (0, h * .26)], (0, y, 0), sides=20)
    with m.moved((0, y, up), .6, roll=-.40):
        m.turned("gloss", "#3f7f9a", [(r * .92 * sin(PI * k / 10), -r * .92 * cos(PI * k / 10)) for k in range(11)], sides=22)
        pick = m.random
        for lat, lon, size in ((.75, .3, .42), (.95, 1.5, .55), (.35, 1.2, .40), (.1, 2.9, .34), (.8, 3.6, .60), (1.15, 5.2, .40), (.25, 4.4, .46), (.55, 5.9, .30), (-.2, .6, .3), (-.1, 4.0, .3)):
            land = []
            for k in range(9):
                t, q = k * 2 * PI / 9, size * pick.uniform(.55, 1.05)
                a, b = lat + q * sin(t) * .62, lon + q * cos(t) * .8
                land.append(Vector((r * .935 * cos(a) * cos(b), r * .935 * cos(a) * sin(b), r * .935 * sin(a))))
            bm = bmesh.new()
            mid = bm.verts.new(sum(land, Vector()).normalized() * r * .955)
            rim = [bm.verts.new(p) for p in land]
            for k in range(9):
                bm.faces.new((mid, rim[k], rim[(k + 1) % 9]))
            m.add(bm, "satin", ("#c9b56a", "#8fa35a", "#b98f55")[int(lon * 3) % 3], smooth=True, as_drawn=True)
        m.hose("alloy", "#c9a95e", [(r * 1.08 * cos(t), 0, r * 1.08 * sin(t)) for t in (-PI / 2 + k * PI / 9 for k in range(10))], .0017, 5)


def mouse(m, w, d, h, room, colour="#2c2e33"):
    long, wide = min(.100, room), min(.060, w + .004)
    with m.moved((0, NEAR + long / 2, 0), .06):
        m.pebble("satin", colour, (wide, long, min(h, .036)), square=.42, cuts=7)
        m.box("matte", "#0f1012", (.0014, long * .36, .0004), (0, long * .26, min(h, .036) * .93), 0, turn=(-.18, 0, 0))
        m.turned("matte", "#6a6e76", [(.0075, -.0035), (.0082, -.002), (.0082, .002), (.0075, .0035)], (0, long * .22, min(h, .036) * .88), (0, PI / 2, 0), 14)
        if room > .125:
            m.hose("matte", "#17181b", curved([Vector((0, long / 2 - .004, .010)), Vector((.004, long / 2 + .014, .0024)), Vector((.022, long / 2 + .022, .0022)), Vector((.034, long / 2 + .012, .0022)), Vector((.030, long / 2 - .010, .0022))], 4), .0019, 5)


def charger(m, w, d, h, room):
    """A laptop's power brick with its lead wound round it."""
    long, back, tall = min(.128, w), min(.054, room), min(h, .034)
    y = NEAR + back / 2
    m.box("satin", "#1f2125", (long, back, tall), (0, y, 0), .005, steps=2, corner=.008)
    m.box("satin", "#d9dbde", (long * .46, back * .44, .0002), (-long * .12, y, tall), 0)
    for k in range(3):
        m.box("matte", COAL, (long * (.38 - .08 * k), .0010, .0001), (-long * .12, y + back * (.10 - .10 * k), tall + .0002), 0)
    m.box("gloss", "#7de08c", (.003, .003, .0004), (long * .36, y, tall), 0)
    n, line = 3, []
    for k in range(18 * n):
        t = k * 2 * PI / 18
        q = .0035 * (k / 18)
        line.append(Vector((long * .30 + .004 * sin(t * .5) + (.010 + q) * cos(t) * .9, y + (back * .46 + q) * sin(t), tall + .003 + .0014 * (k / 18) + .002 * abs(cos(t)))))
    m.hose("matte", "#141518", line, .0024, 5)


def webcam(m, w, d, h, room):
    r, y = .021, NEAR + .024
    m.turned("satin", "#26282d", [(.024, 0), (.024, .003), (.010, .008), (.0045, .012), (.0045, h * .40), (0, h * .40)], (0, y, 0), sides=20)
    with m.moved((0, y, h * .38 + r * .8), 0, roll=.55):
        m.turned("satin", "#33363d", [(r * .7, -.012), (r, -.008), (r, .010), (r * .92, .014), (r * .62, .014)], sides=24)
        m.turned("glass", "#0b0d18", [(r * .62, .0130), (r * .3, .0150), (0, .0156)], sides=20)
        m.flat("gloss", "#7de08c", ring(.0014, 1, 8), (0, r * .80, .0145))


def camera_lens(m, w, d, h, room):
    r = min(.034, room / 2)
    y, tall = NEAR + r, h
    m.turned("satin", "#1b1c20", [(r * .84, 0), (r * .86, tall * .12), (r, tall * .16), (r, tall * .80), (r * .94, tall * .84), (r * .94, tall - .002), (r * .91, tall), (r * .82, tall - .004), (r * .72, tall * .84)], (0, y, 0), sides=32)
    m.turned("glass", "#161a30", [(r * .74, tall * .84), (r * .4, tall * .90), (0, tall * .92)], (0, y, 0), sides=24)
    m.flat("glint", "#6a4f9a", ring(r * .26, 1.25, 18), (r * .16, y + r * .22, tall * .925))
    m.flat("glint", "#8fb0c9", ring(r * .10, 1.3, 14), (-r * .22, y - r * .20, tall * .925))
    for k in range(28):                                                    # the grip
        a = k * PI / 14
        m.box("matte", "#0d0e10", (.0014, .0050, tall * .26), ((r + .0003) * cos(a), y + (r + .0003) * sin(a), tall * .42), 0, turn=(0, 0, a + PI / 2))
    m.turned("satin", "#c4442f", [(r + .0003, tall * .23), (r + .0003, tall * .26)], (0, y, 0), sides=32)


def film(m, w, d, h, room):
    """Rolls of film, one of them started."""
    for i, (x, c, lid) in enumerate(((-.038, "#d9b03a", "#26282d"), (.002, "#3f7f5a", "#26282d"), (.040, "#c9493a", "#26282d"))):
        r, y = .0125, NEAR + .0135 + .002 * (i % 2)
        m.turned("satin", c, [(r, .003), (r, .042)], (x, y, 0), sides=16)
        for z in (0, .042):
            m.turned("satin", lid, [(r * 1.05, z), (r * 1.05, z + .003), (0, z + .003)], (x, y, 0), sides=16)
        m.turned("matte", "#101113", [(.0055, .045), (.0055, .049), (0, .049)], (x, y, 0), sides=10)
        if i == 1 and room > .070:
            m.box("satin", "#2a2320", (.0008, .050, .035), (x + r, y + .028, .005), 0, turn=(0, 0, .12))


def old_camera(m, w, d, h, room, body="#2b2320"):
    """A film camera with its strap."""
    long, back, y, tall = min(.142, w), .036, NEAR + .040, max(h, .066)
    m.box("cloth", body, (long, back, tall * .76), (0, y, 0), .004, steps=2, corner=.012)
    m.box("alloy", "#c3c6cb", (long * .99, back * .98, tall * .20), (0, y, tall * .72), .003, steps=2, corner=.012)
    m.box("alloy", "#c3c6cb", (.040, back * .90, tall * .18), (0, y, tall * .90), .005, steps=2)
    for x, r, c in ((-.050, .011, "#c9ccd1"), (.046, .0125, "#33363d"), (.026, .006, "#dfe2e6")):
        m.turned("alloy", c, [(r, 0), (r, .006), (r * .9, .007), (0, .007)], (x, y, tall * .92), sides=18)
    r = tall * .36
    m.turned("alloy", "#b9bcc1", [(r, 0), (r, .010), (r * .92, .012)], (0, y - back / 2, tall * .42), FRONT, 24)
    m.turned("satin", "#1b1c20", [(r * .90, .008), (r * .90, .022), (r * .76, .024), (r * .70, .018)], (0, y - back / 2, tall * .42), FRONT, 24)
    m.turned("glass", "#141830", [(r * .72, .018), (0, .021)], (0, y - back / 2, tall * .42), FRONT, 18)
    if room > .085:
        strap = curved([Vector((-long / 2, y, tall * .74)), Vector((-long / 2 - .012, y + .024, tall * .3)), Vector((-long * .36, y + min(.052, room - .070), .004)), Vector((0, y + min(.044, room - .076), .003)),
                        Vector((long * .36, y + min(.056, room - .066), .004)), Vector((long / 2 + .010, y + .022, tall * .3)), Vector((long / 2, y, tall * .74))], 4)
        m.hose("cloth", "#5a3a28", strap, .0044, 5, flat=.35)


def radio(m, w, d, h, room, colour="#c2a26a"):
    """A portable radio on its back."""
    long, back, tall = min(.225, w), min(.130, room), min(h, .058)
    with m.moved((0, NEAR + back / 2, 0), upright(m, (0, PI))):
        m.box("walnut", "#cdbfae", (long, back, tall), (0, 0, 0), .005, steps=2, corner=.012)
        m.box("satin", "#efe8d6", (long - .012, back - .012, .0016), (0, 0, tall), .0006, corner=.008)
        for k in range(9):
            m.box("matte", "#5a5348", (long * .44, back * .050, .0004), (-long * .22, (k - 4) * back * .088, tall + .0016), 0)
        m.box("glass", "#f4ecd2", (long * .40, back * .26, .0008), (long * .24, back * .22, tall + .0016), 0)
        for k in range(9):
            m.box("satin", COAL, (.0008, back * (.10 if k % 2 else .15), .0002), (long * (.09 + .0375 * k), back * .22, tall + .0024), 0)
        m.box("satin", "#c4442f", (.0014, back * .24, .0003), (long * .29, back * .22, tall + .0025), 0)
        for x in (.14, .34):
            m.turned("satin", "#3a2f26", [(.0135, 0), (.0125, .009), (0, .010)], (long * x, -back * .22, tall + .0016), sides=20)
            m.box("alloy", "#d9c078", (.0016, .010, .0004), (long * x, -back * .22 + .005, tall + .0116), 0)
        m.hose("steel", "#d3d7db", [(-long * .42, back / 2 + .004, tall * .8), (long * .30, back / 2 + .004, tall * .8)], .0020, 6)


def binoculars(m, w, d, h, room):
    r = .0215
    with m.moved((0, NEAR + .040, 0), PI / 2 - .12):                      # along the road
        for s in (-1, 1):
            x = s * .031
            at, way = (x, -.046, r + .001), (-PI / 2, 0, 0)
            m.turned("satin", "#23272a", [(r * .90, 0), (r, .002), (r, .034), (r * .84, .046), (r * .74, .070), (r * .66, .088), (r * .74, .092), (r * .74, .108), (r * .62, .110)], at, way, 22)
            m.turned("satin", "#0f1113", [(r * .99, .0), (r * .84, .0004), (r * .82, -.003)], (x, -.046, r + .001), (PI / 2, 0, 0), 22)
            m.turned("glass", "#2a3a6a", [(r * .83, -.0030), (r * .5, -.0014), (0, -.0008)], (x, -.046, r + .001), (PI / 2, 0, 0), 20)
            m.turned("glass", "#101418", [(r * .62, .1080), (0, .1086)], at, way, 14)
            m.turned("cloth", "#3a4046", [(r + .0004, .006), (r + .0012, .008), (r + .0012, .030), (r + .0004, .032)], at, way, 22)
        m.box("satin", "#23272a", (.034, .018, .014), (0, .016, r * .9), .003)
        m.turned("matte", "#14161a", [(.0085, -.012), (.0092, -.010), (.0092, .010), (.0085, .012)], (0, .018, r * 1.75), (PI / 2, 0, 0), 14)
        m.box("alloy", "#c9ccd1", (.012, .0050, .0004), (0, .006, r * .9 + .014), 0)


def torch(m, w, d, h, room, colour="#c4442f"):
    r, long = min(.026, h / 2), min(.170, w + .010)
    at, way = (-long / 2, NEAR + r, r), LYING
    m.turned("satin", colour, [(0, 0), (r * .56, 0), (r * .64, .004), (r * .64, long * .62), (r, long * .78), (r, long * .985), (r * .92, long)], at, way, 20)
    m.turned("glass", "#f1ecd6", [(r * .90, long * .975), (0, long * .968)], at, way, 16)
    m.turned("alloy", "#c9ccd1", [(r * 1.01, long * .93), (r * 1.03, long * .94), (r * 1.03, long * .98), (r * 1.01, long * .99)], at, way, 20)
    for k in range(5):
        m.turned("matte", "#1b1c1f", [(r * .64 + .0004, long * (.10 + .085 * k)), (r * .64 + .0014, long * (.10 + .085 * k) + .003), (r * .64 + .0004, long * (.10 + .085 * k) + .006)], at, way, 14)
    m.box("satin", "#26282d", (.020, .010, .004), (long * .10, NEAR + r, r * 1.62), .0014)
    m.hose("cloth", "#26282d", [(-long / 2, NEAR + r, r), (-long / 2 - .005, NEAR + r + .012, .006), (-long / 2 + .004, NEAR + r + .024, .002), (-long / 2 + .016, NEAR + r + .018, .003), (-long / 2, NEAR + r, r)], .0014, 4)


def bottle(m, w, d, h, room, colour="#2f6b72"):
    """A steel water bottle on its side."""
    r, long = min(.032, max(h, .050) / 2, room / 2.3), min(.240, w + .012)
    at = (-long / 2, NEAR + r, r)
    m.turned("satin", colour, [(0, 0), (r * .90, 0), (r, .004), (r, long * .68), (r * .72, long * .78), (r * .60, long * .81)], at, LYING, 28)
    m.turned("steel", "#d0d4d9", [(r * .62, long * .81), (r * .62, long * .84)], at, LYING, 24)
    m.turned("satin", "#1b1c1f", [(r * .70, long * .84), (r * .72, long * .96), (r * .64, long * .99), (0, long * .99)], at, LYING, 24)
    m.hose("satin", "#1b1c1f", [(long * .36, NEAR + r + q, r + z) for q, z in ((r * .66, 0), (r * 1.1, r * .3), (r * 1.2, r * .9), (r * .9, r * 1.0))], .0030, 6)
    for k in range(3):                                                     # a mark on its side: hills, and the sun over them
        m.flat("satin", "#eceadf", [(x * r * .9, y * r * .9) for x, y in (((-.70, -.28), (-.36, .22), (-.04, -.28)), ((-.20, -.28), (.22, .38), (.62, -.28)), ((.50, .30), (.58, .38), (.68, .38), (.76, .30), (.76, .20), (.68, .12), (.58, .12), (.50, .20)))[k]], (-long * .16, NEAR + r, 2 * r + .0004))


def umbrella(m, w, d, h, room, colour="#26406b"):
    """Folded and strapped: a slim cone of twisted pleats, from its tip to the ends of its ribs."""
    r, long = min(.030, room / 2), w
    y, x0, run = NEAR + r, -long / 2 + long * .07, long * .63
    n, folds = 11, 8
    k_, twist = 3 * folds, 1.5
    bm, rings = bmesh.new(), []
    def around(t, q):                                                      # each pleat is a flat fold laid over the next
        wide = r * (.13 + .87 * min(1, t / .82) ** .85) * (1 - .16 * math.exp(-((t - .60) / .07) ** 2)) * (1 - .10 * max(0, t - .82) / .18)
        a, out = (q + (0, .22, .30)[q % 3]) * 2 * PI / k_ + t * twist, (1, .98, .70)[q % 3]
        return Vector((x0 + run * t + (.004 * (q % 3 == 0) if t == 1 else 0), wide * out * cos(a), r + wide * out * sin(a)))
    for i in range(n):
        rings.append([bm.verts.new(around(i / (n - 1), q)) for q in range(k_)])
    for a, b in zip(rings, rings[1:]):
        for q in range(k_):
            bm.faces.new((a[q], a[(q + 1) % k_], b[(q + 1) % k_], b[q]))
    m.add(bm, "cloth", colour, (0, y, 0))
    m.turned("matte", toned(colour, .30), [(0, run - .004), (r * .80, run - .004)], (x0, y, r), LYING, 16)
    for q in range(folds):                                                 # the steel ends of its ribs
        p = around(1, 3 * q) + Vector((0, y, 0))
        m.rod("steel", "#d5d8dc", p - Vector((.004, 0, 0)), p + Vector((.006, 0, 0)), .0016, 6)
    m.turned("cloth", toned(colour, .62), [(r * .80, 0), (r * .83, .001), (r * .83, .013), (r * .80, .014)], (x0 + run * .60 - .007, y, r), LYING, 18)
    m.turned("satin", "#d9dbdf", [(.0052, 0), (0, .0024)], (x0 + run * .60, y - r * .35, r + r * .76), sides=10)
    m.turned("steel", "#c9cdd2", [(0, 0), (.0022, .001), (.0034, .010), (.0046, long * .075)], (-long / 2, y, r), LYING, 10)
    m.rod("steel", "#c9cdd2", (x0 + run - .006, y, r), (long * .32, y, r), .0045, 8)
    m.turned("steel", "#c9a95e", [(.0078, 0), (.0084, .001), (.0084, .007), (.0078, .008)], (long * .29, y, r), LYING, 14)
    wide = 1 if room > .075 else .3
    hook = [Vector((long * .30, y, r)), Vector((long * .38, y, r))] + [Vector((long * .40 + .030 * sin(a), y + .026 * (1 - cos(a)) * wide, r - .010 * a / PI)) for a in (k * PI / 7 for k in range(1, 9))]
    m.hose("timber", "#7a4a2a", hook, [.0074, *[.0088] * 8, .0078], 10)


def remotes(m, w, d, h, room):
    """Two remote controls, one lying across the other."""
    for i, (y, c, turn, long) in enumerate(((.024, "#1d1f23", .04, .158), (.038, "#d4d5d6", -.16, .132))):
        with m.moved((.004 * i, NEAR + y, .0162 * i), turn):
            m.box("satin", c, (min(long, w), .038, .014), (0, 0, 0), .0040, steps=2, corner=.008)
            for k in range(4):
                for q in range(3):
                    m.box("matte", "#c9ccd1" if i == 0 else "#4a4d53", (.0068, .0060, .0014), (-.040 + k * .0125, (q - 1) * .0098, .014), .0006)
            m.turned("matte", "#c9ccd1" if i == 0 else "#4a4d53", [(.0115, 0), (.0110, .0014), (.0050, .0014), (.0046, .0004)], (.026, 0, .014), sides=18)
            m.turned("satin", "#c4342c", [(.0040, 0), (.0036, .0016), (0, .0016)], (.054, .008, .014), sides=10)


def wallet(m, w, d, h, room):
    a, b = min(.105, w + .008), min(.088, room)
    m.box("cloth", "#5a3824", (a, b, h * .42), (0, NEAR + b / 2, 0), .0030, steps=2, corner=.006)
    m.box("cloth", "#63402a", (a - .002, b - .001, h * .36), (0, NEAR + b / 2, h * .42), .0030, steps=2, corner=.006)
    for k, c in enumerate(("#2f6f9a", "#c9a24a")):
        m.box("satin", c, (a * .60, .010, .0014), (-a * .06, NEAR + b - .004 + .004 * k - .006, h * .74 + .001 - .002 * k), 0)
    for k, (c, turn) in enumerate((("#8fae8a", .10), ("#c98f7a", .02))):          # two banknotes, not quite put away
        with m.moved((a * .16 - .010 * k, NEAR + b * .52, h * .40 + .0006 * k), turn):
            m.box("pages", c, (a * .98, b * .62, .0006), (0, 0, 0), 0)
            m.box("satin", toned(c, .62), (.016, b * .50, .0002), (a * .38, 0, .0006), 0)


def tape_measure(m, w, d, h, room):
    y, back, tall = NEAR + .024, .038, min(h, .060)
    m.box("satin", "#d9a62e", (.058, back, tall), (-.002, y, 0), soft=.008, steps=2)
    m.box("matte", "#1b1c1f", (.060, back * .9, tall * .22), (-.002, y, 0), .002)
    m.turned("satin", "#26282d", [(tall * .33, 0), (tall * .31, .0010), (0, .0012)], (-.004, y - back / 2, tall * .52), FRONT, 20)
    m.box("satin", "#26282d", (.018, .018, .0040), (.008, y, tall - .0008), .0014)
    m.box("satin", "#e9cf4a", (.016, .018, .0006), (.029, y, .006), 0)
    for k in range(3):
        m.box("satin", COAL, (.0006, .009 if k % 2 else .014, .0001), (.029 + k * .0034, y - .002, .0066), 0)
    m.box("steel", "#c9cdd2", (.0012, .018, .010), (.037, y, 0), 0)


def string(m, w, d, h, room, colour="#c2a06a"):
    """A ball of parcel string."""
    r = min(h, .058, room) / 2
    y = NEAR + r
    m.turned("cloth", colour, [(r * .93 * sin(PI * k / 8), r - r * .93 * cos(PI * k / 8)) for k in range(9)], (0, y, 0), sides=14)
    for i in range(16):
        turn = Matrix.Rotation(i * .74, 4, "Z") @ Matrix.Rotation(.9 + .25 * sin(i * 1.3), 4, "X")
        off = (i % 5 - 2) * r * .13
        q = math.sqrt(max(0, r * r - off * off)) * .97
        m.hose("cloth", toned(colour, .86 + .07 * (i % 4)), [(turn @ Vector((q * cos(k * PI / 6), q * sin(k * PI / 6), off))) + Vector((0, y, r)) for k in range(12)], .0017, 3, closed=True)
    m.hose("cloth", colour, curved([Vector((r * .7, y, r * .4)), Vector((r * 1.15, y + .006, .002)), Vector((r * 1.35, y + r * .9, .0018)), Vector((r * .7, y + min(room - r, r * 1.5), .0018))], 4), .0016, 5)


def jar(m, w, d, h, room):
    """A jam jar of odd screws and buttons."""
    r = min(.033, room / 2)
    y = NEAR + r
    for i in range(20):
        a, far = i * 2.4, r * .70 * ((i % 10) / 10) ** .5
        c = ("#c9cdd2", "#c9a95e", "#8f949c", "#a8543a", "#3f6f8f")[i % 5]
        z = h * (.50 if i < 10 else .60)
        if i % 5 > 2:
            m.turned("satin", c, [(.0062, 0), (.0062, .0020), (0, .0016)], (far * cos(a), y + far * sin(a), z), (.4 * sin(i), .4 * cos(i), 0), 9)
        else:
            m.rod("steel", c, (far * cos(a) - .006, y + far * sin(a), z), (far * cos(a) + .008 * cos(i), y + far * sin(a) + .008 * sin(i), z + .004), .0018, 5)
    m.turned("matte", "#6a5f52", [(r * .90, 0), (r * .92, h * .52), (0, h * .54)], (0, y, 0), sides=18)
    m.turned("glint", "#cfe0e4", [(r * .96, 0), (r, .004), (r, h * .80), (r * .86, h * .90), (r * .86, h * .98), (r * .89, h), (r * .83, h)], (0, y, 0), sides=24)


# ------------------------------------------------------------------ games and toys
def pocket_game(m, w, d, h, room, cover=29):
    """An old handheld game on a paperback."""
    pile(m, w, d, h * .52, room, (cover,), hard=False)
    a, b, tall = min(.090, room), min(.148, w), .024
    with m.moved((0, NEAR + a / 2 + .006, h * .53), upright(m, (PI / 2, -PI / 2)) + .16):
        m.box("satin", "#c9c6bc", (a, b, tall), (0, 0, 0), .0030, steps=2, corner=.006)
        m.box("satin", "#5a5e6a", (a * .84, b * .40, .0006), (0, b * .24, tall), 0, corner=.008)
        m.box("gloss", "#93a35a", (a * .54, b * .29, .0004), (0, b * .235, tall + .0006), 0)
        for x, y, s in ((-.010, .222, 1), (.004, .255, 1), (.010, .205, 1), (-.002, .19, 2)):
            m.box("satin", "#3a4a2a", (.006 * s, .006, .0001), (x, b * y, tall + .0011), 0)
        for size in ((.024, .0080), (.0080, .024)):
            m.box("satin", "#1d1f23", (*size, .0030), (-a * .26, -b * .12, tall), .0008)
        for x, y in ((.32, -.08), (.15, -.15)):
            m.turned("satin", "#8f2f52", [(.0062, 0), (.0058, .0026), (0, .0030)], (a * x, b * y, tall), sides=14)
        for x in (-.09, .08):
            m.box("satin", "#6a6e76", (.013, .0040, .0014), (a * x, -b * .33, tall), .0006, turn=(0, 0, .45))
        for k in range(4):
            m.box("matte", "#4a4d53", (.0016, .017, .0002), (a * .20 + k * .0050, -b * .38, tall), 0, turn=(0, 0, -.5))


def arcade_stick(m, w, d, h, room):
    long, back, low = min(.158, w + .006), min(.112, room), h * .50
    with m.moved((0, NEAR + back / 2, 0)):
        m.box("satin", "#1f2126", (long, back, low), (0, 0, 0), .0030, steps=2, corner=.006)
        m.box("satin", "#c4442f", (long - .008, back - .008, .0008), (0, 0, low), 0, corner=.005)
        x = -long * .28
        m.turned("matte", "#101113", [(.0150, 0), (.0140, .0016), (0, .0016)], (x, 0, low), sides=20)
        m.rod("steel", "#c9cdd2", (x, 0, low), (x + .003, .001, low + h * .42), .0034, 8)
        r = .0125
        m.turned("gloss", "#17181b", [(r * sin(PI * k / 8), r - r * cos(PI * k / 8)) for k in range(9)], (x + .003, .001, low + h * .38), sides=16)
        for i in range(6):
            q = (long * (.04 + .15 * (i % 3)), back * (.17 - .32 * (i // 3)) + back * .05 * (i % 3 == 1))
            m.turned("satin", "#17181b", [(.0128, 0), (.0122, .0012), (.0108, .0012)], (*q, low + .0006), sides=18)
            m.turned("gloss", ("#e9c53a", "#efece4", "#2f6fa8")[i % 3], [(.0104, .0006), (.0100, .0036), (0, .0042)], (*q, low + .0006), sides=18)


def train(m, w, d, h, room):
    """A wooden engine and its truck."""
    y, r = NEAR + .023, .0095
    red, green, wood = "#b23a2e", "#3f7a55", "#dcb986"
    with m.moved((.028, y, 0)):
        m.box("timber", wood, (.092, .034, .009), (0, 0, r * .9), .002)
        m.rod("timber", red, (-.016, 0, r + .021), (.044, 0, r + .021), .0135, 16)
        m.turned("timber", "#26282d", [(.0135, 0), (.0120, .002), (0, .002)], (.044, 0, r + .021), LYING, 16)
        m.box("timber", red, (.030, .036, h * .62), (-.030, 0, r + .008), .0020)
        m.box("timber", "#26406b", (.038, .042, .006), (-.030, 0, r + .008 + h * .62), .0020)
        m.box("matte", "#1b1c1f", (.012, .0365, .014), (-.030, 0, r + .024), 0)
        m.turned("timber", "#26282d", [(.0050, 0), (.0050, .012), (.0085, .020), (.0060, .020)], (.028, 0, r + .032), sides=12)
        m.turned("alloy", "#d9b85a", [(.0070, 0), (.0060, .005), (0, .007)], (.006, 0, r + .033), sides=12)
        for x in (-.032, 0, .032):
            for s in (-1, 1):
                m.turned("timber", "#26282d", [(r, 0), (r, .005), (r * .4, .006), (0, .006)], (x, s * .017, r), (-s * PI / 2, 0, 0), 14)
    with m.moved((-.056, y, 0)):
        m.box("timber", wood, (.044, .034, .008), (0, 0, r * .9), .0016)
        for size, at in (((.044, .003, .016), (0, .0155, .016)), ((.044, .003, .016), (0, -.0155, .016)), ((.003, .034, .016), (.0205, 0, .016)), ((.003, .034, .016), (-.0205, 0, .016))):
            m.box("timber", green, size, at, .0008)
        for i, c in enumerate(("#e0b43a", "#b23a2e", "#2f62a8", "#e9e0cb")):
            m.box("timber", c, (.013, .012, .012), (-.010 + .019 * (i % 2), -.007 + .014 * (i // 2), .018 + .002 * (i % 3)), .0010, turn=(0, 0, .3 * i))
        for x in (-.013, .013):
            for s in (-1, 1):
                m.turned("timber", "#26282d", [(r * .86, 0), (r * .86, .005), (0, .006)], (x, s * .017, r * .86), (-s * PI / 2, 0, 0), 12)
        m.hose("steel", "#8f949c", [(.022, 0, r + .004), (.031, 0, r + .003), (.040, 0, r + .004)], .0014, 5)


def toy_bus(m, w, d, h, room, colour="#c23a2f", deck="#efe6cf"):
    """A wooden double-decker, or a plain one."""
    long, y, r, tall = min(.142, w), NEAR + .024, .0125, max(h, .052)
    m.box("timber", colour, (long, .044, tall - r * .7), (0, y, r * .7), .0050, steps=2)
    m.box("timber", deck, (long * .96, .0446, tall * .10), (0, y, tall * .50), .0004)
    m.box("timber", toned(colour, 1.08), (long * .90, .034, .0014), (0, y, tall), .0008, corner=.008)
    for k in range(3):
        m.box("satin", deck, (.016, .022, .0012), ((k - 1) * long * .28, y, tall + .0014), .0004, corner=.003)
    for s in (-1, 1):
        for k in range(5):
            m.box("matte", "#2a3540", (long * .135, .0004, tall * .20), ((k - 2) * long * .185, y + s * .0222, tall * .66), 0)
        for x in (-.32, .30):
            m.turned("timber", "#26282d", [(r, 0), (r, .005), (r * .5, .0065), (0, .0065)], (x * long, y + s * .021, r), (-s * PI / 2, 0, 0), 16)
    m.box("matte", "#2a3540", (.0004, .034, tall * .24), (long / 2 + .0002, y, tall * .62), 0)
    for s in (-1, 1):
        m.turned("satin", "#f2dc8a", [(.0040, 0), (.0034, .002), (0, .002)], (long / 2, y + s * .014, tall * .30), LYING, 10)


def tipper(m, w, d, h, room):
    """A toy lorry with a load of beads."""
    y, r, long = NEAR + .024, .0125, min(.150, w)
    m.box("satin", "#26282d", (long, .030, .008), (0, y, r * .9), .001)
    m.box("satin", "#e0a42a", (.040, .046, h * .62), (long * .35, y, r), .0050, steps=2)
    m.box("glass", "#22303a", (.0006, .036, h * .20), (long * .35 + .0202, y, r + h * .32), 0)
    m.box("glass", "#22303a", (.022, .0466, h * .18), (long * .37, y, r + h * .34), 0)
    m.box("satin", "#d08f1f", (.030, .040, .0020), (long * .35, y, r + h * .62), .0008)
    low = r + .006
    for size, at in (((long * .60, .003, h * .44), (-long * .17, y - .0215, low)), ((long * .60, .003, h * .44), (-long * .17, y + .0215, low)), ((.003, .046, h * .44), (-long * .465, y, low)), ((.003, .046, h * .56), (long * .125, y, low))):
        m.box("satin", "#c4342c", size, at, .0008)
    m.box("matte", "#7a5a3a", (long * .58, .040, .0006), (-long * .17, y, low + h * .26), 0)
    for i in range(16):
        x, q = -long * .17 + ((i * .7549) % 1 - .5) * long * .50, ((i * .5698) % 1 - .5) * .034
        m.turned("gloss", RAINBOW[(i * 5) % 9], [(.0052 * sin(PI * k / 5), .0052 - .0052 * cos(PI * k / 5)) for k in range(6)], (x, y + q, low + h * .25 + .004 * (i % 3 == 0)), sides=8)
    for x in (-.34, -.12, .33):
        for s in (-1, 1):
            m.turned("satin", "#1b1c1f", [(r, 0), (r, .007), (r * .6, .009), (0, .009)], (x * long, y + s * .016, r), (-s * PI / 2, 0, 0), 14)


def letter_bricks(m, w, d, h, room, word="ABC"):
    """Wooden letter blocks, dropped more or less in a row."""
    n = len(word)
    size = min(.044, w / n - .003, d)
    for i, letter in enumerate(word):
        c = ("#b23a2e", "#2f62a8", "#3f7a55", "#6a4a8a")[(i + ord(word[0])) % 4]
        with m.moved(((i - (n - 1) / 2) * w / n, NEAR + size / 2 + .003 * (i % 2), 0), (.10, -.14, .06, -.05)[i % 4]):
            m.box("timber", "#e3c795", (size, size, size), (0, 0, 0), .0022)
            t = upright(m, (0, PI / 2, PI, -PI / 2))
            m.box("satin", c, (size * .84, size * .84, .0002), (0, 0, size), 0)
            m.box("timber", "#ecd5a8", (size * .72, size * .72, .0002), (0, 0, size + .0002), 0)
            m.text("satin", c, letter, size * .50, (0, 0, size + .0006), (0, 0, t))
            m.text("satin", c, letter, size * .52, (0, -size / 2 - .0003, size * .5), FRONT)
    if room > .10:                                                         # one rolled away behind
        with m.moved((w * .16, NEAR + size + .030, 0), .7):
            m.box("timber", "#e3c795", (size, size, size), (0, 0, 0), .0022)
            m.text("satin", "#3f7a55", "KSR"[n % 3], size * .56, (0, 0, size + .0006), (0, 0, upright(m, (0, PI / 2, PI, -PI / 2))))


def play_bricks(m, w, d, h, room, colours=("#c4342c", "#e0b02a", "#2f62a8")):
    """Plastic building bricks, a few clicked together."""
    step = .0125                                                           # from stud to stud: the big ones
    layers = max(2, round(h / .019))
    tall = h / layers
    for k in range(layers):
        nx, ny = ((4, 3), (3, 3), (2, 3), (2, 2))[min(3, k)]
        c, x, y = colours[k % len(colours)], (0, -step / 2, step / 2, 0)[min(3, k)], NEAR + .020
        m.box("gloss", c, (nx * step - .0004, ny * step - .0004, tall - .0004), (x, y, k * tall), .0006)
        for i in range(nx):
            for q in range(ny):
                sx, sy = x + (i - (nx - 1) / 2) * step, y + (q - (ny - 1) / 2) * step
                m.turned("gloss", c, [(.0038, 0), (.0038, .0026), (.0034, .0030), (0, .0030)], (sx, sy, (k + 1) * tall - .0004), sides=9)
    if room > .085:
        with m.moved((.012, NEAR + .064, 0), .6):
            m.box("gloss", "#3f8a57", (4 * step, 2 * step, .015), (0, 0, 0), .0006)
            for i in range(8):
                m.turned("gloss", "#3f8a57", [(.0038, 0), (.0038, .0026), (.0034, .0030), (0, .0030)], ((i % 4 - 1.5) * step, (i // 4 - .5) * step, .015), sides=9)


def dinosaur(m, w, d, h, room, colour="#5f8a4a"):
    """A plastic long-neck, looking at the road."""
    with m.moved((0, NEAR + .062 * min(1, h / .070), 0), -PI / 2 + .12):
        long_neck(m, 0, min(1, h / .070), colour)


def long_neck(m, y, s, colour):
    m.hose("satin", colour, [(x * s, y + q, z * s) for x, q, z in ((-.060, .018, .010), (-.046, .010, .014), (-.030, .003, .024), (-.014, 0, .031), (.004, 0, .033), (.018, 0, .036), (.028, -.001, .046), (.034, -.003, .058), (.040, -.005, .066), (.050, -.007, .067), (.056, -.008, .064))],
           [r * s for r in (.0016, .0046, .0100, .0160, .0175, .0130, .0078, .0056, .0062, .0066, .0034)], 12)
    for x, q in ((-.016, -.009), (-.016, .009), (.010, -.009), (.010, .009)):
        m.hose("satin", toned(colour, .9), [(x * s, y + q, .026 * s), (x * s, y + q * 1.2, .012 * s), (x * s, y + q * 1.2, 0)], [.0078 * s, .0060 * s, .0066 * s], 8)
    for k in range(8):                                                     # darker patches along its back
        t = k / 7
        m.flat("satin", toned(colour, .66), ring(.0040 * (1 - .4 * abs(t - .5)), 1.3, 7), ((-.034 + .056 * t) * s, y + .004 * (-1) ** k, (.0340 + .0155 * sin(PI * (.15 + .7 * t))) * s), (.0, -.35 + .5 * t, 0))
    for q in (-1, 1):
        m.pebble("gloss", "#17181b", (.0024, .0018, .0024), (.049 * s, y - .007 + q * .0056, .069 * s), cuts=1)


def xylophone(m, w, d, h, room):
    """Eight bars, long to short, and its two beaters."""
    long, n = w, 8
    y, z = NEAR + .033, min(h, .044) * .62
    for q in (-1, 1):
        a, b = Vector((-long / 2, y + q * .021, 0)), Vector((long / 2, y + q * .010, 0))
        way = math.atan2(b.y - a.y, b.x - a.x)
        m.box("timber", "#dcb986", (long, .010, z), ((a.x + b.x) / 2, (a.y + b.y) / 2, 0), .002, turn=(0, 0, way))
    for i in range(n):
        x, deep = (i - (n - 1) / 2) * long / n, min(.066, room) * (1 - .058 * i)
        m.box("satin", RAINBOW[(0, 1, 2, 3, 4, 5, 6, 8)[i]], (long / n - .0045, deep, .0050), (x, y, z), .0012, corner=.003)
        for q in (-1, 1):
            m.turned("steel", "#d9dce0", [(.0030, 0), (.0026, .0018), (0, .0022)], (x, y + q * deep * .36, z + .0050), sides=9)
    for a, b in (((-long * .30, y - .014, z + .0104), (long * .20, y + .018, z + .0104)), ((-long * .12, y + .020, z + .0104), (long * .36, y - .008, z + .0104))):
        a, b = Vector(a), Vector(b)
        m.rod("timber", "#e3c795", a, b, .0026, 7)
        m.turned("satin", "#c4342c", [(.0072 * sin(PI * k / 7), .0072 - .0072 * cos(PI * k / 7)) for k in range(8)], b - Vector((0, 0, .0072 - .001)), sides=12)


def nesting_doll(m, w, d, h, room):
    """Painted wooden dolls, a big one and the next."""
    for x, y, s in ((-.012, NEAR + .022, 1.0), (.020, NEAR + .040, .70))[:2 if room > .062 else 1]:
        tall, r = max(h, .070) * s, .021 * s
        m.turned("gloss", "#c4342c", [(r * .80, 0), (r * .98, tall * .10), (r, tall * .26), (r * .90, tall * .46), (r * .62, tall * .60)], (x, y, 0), sides=20)
        m.turned("gloss", "#e0b02a", [(r * .62, tall * .60), (r * .74, tall * .72), (r * .72, tall * .86), (r * .48, tall * .97), (0, tall)], (x, y, 0), sides=20)
        a = -PI / 2 + max(-.7, min(.7, math.atan2(sin(m.view - PI / 2), cos(m.view - PI / 2))))
        front = lambda q, z, up=0.0: (x + q * cos(a), y + q * sin(a), z)
        m.flat("satin", "#f3d9bd", ring(r * .46, 1, 14), front(r * .70, tall * .77), (PI / 2 - .10, 0, a + PI / 2))
        for q in (-1, 1):
            m.flat("satin", "#26282d", ring(r * .055, 1, 7), (x + r * .72 * cos(a) - q * r * .17 * sin(a), y + r * .72 * sin(a) + q * r * .17 * cos(a), tall * .785), (PI / 2 - .1, 0, a + PI / 2))
        m.flat("satin", "#c4342c", ring(r * .06, 1.8, 7), front(r * .74, tall * .715), (PI / 2 - .1, 0, a + PI / 2))
        m.flat("satin", "#f0e6cf", ring(r * .60, .84, 16), front(r * 1.004, tall * .28), (PI / 2, 0, a + PI / 2))
        for k in range(5):
            t = k * 2 * PI / 5
            m.flat("satin", "#2f62a8", ring(r * .13, 1, 8), (x + r * 1.012 * cos(a) - r * .24 * cos(t) * sin(a), y + r * 1.012 * sin(a) + r * .24 * cos(t) * cos(a), tall * .28 + r * .24 * sin(t)), (PI / 2, 0, a + PI / 2))
        m.flat("satin", "#e0b02a", ring(r * .11, 1, 8), front(r * 1.02, tall * .28), (PI / 2, 0, a + PI / 2))


def stacking_rings(m, w, d, h, room):
    y, n = NEAR + .027, 5
    tall = max(h, .066)
    m.turned("timber", "#dcb986", [(.027, 0), (.028, .003), (.026, .008), (0, .008)], (0, y, 0), sides=22)
    for i in range(n):
        r, z, t = .026 - .0036 * i, .008 + i * tall * .155, tall * .0775
        m.turned("satin", ("#c4342c", "#e0802a", "#e0b83a", "#3f8a57", "#2f62a8")[i], [(r - t * .5, 0), (r + .0004, t * .4), (r + t * .16, t), (r + .0004, t * 1.6), (r - t * .5, t * 2), (r * .5, t * 2)], (0, y, z), sides=22)
    m.turned("satin", "#c4342c", [(.0050, 0), (.0098, .006), (.0085, .013), (0, .017)], (0, y, .008 + n * tall * .155), sides=14)


def spinning_top(m, w, d, h, room):
    y = NEAR + .026
    with m.moved((0, y, .020), .4, roll=.52):
        r = .025
        m.turned("timber", "#d8a24a", [(0, -.022), (.003, -.018), (r * .5, -.008)], sides=20)
        m.turned("satin", "#c4342c", [(r * .5, -.008), (r * .96, -.0005), (r, .003)], sides=24)
        m.turned("satin", "#efe3c4", [(r, .003), (r * .94, .007), (r * .72, .010)], sides=24)
        m.turned("satin", "#2f62a8", [(r * .72, .010), (r * .42, .0125)], sides=24)
        m.turned("timber", "#d8a24a", [(r * .42, .0125), (.0042, .0150), (.0036, .028), (.0050, .031), (0, .033)], sides=16)


def ball(m, w, d, h, room, look="tennis"):
    r = min(.033, max(h, .054) / 2 + .002, room / 2)
    y = NEAR + r
    sphere = [(r * sin(PI * k / 16), r - r * cos(PI * k / 16)) for k in range(17)]
    if look == "tennis":
        m.turned("cloth", "#c6d43a", sphere, (0, y, 0), sides=32)
        seam = [Vector((sin(t) * .78 + sin(3 * t) * .22, cos(t) * .78 - cos(3 * t) * .22, .82 * sin(2 * t))) for t in (k * 2 * PI / 64 for k in range(64))]
        turn = Matrix.Rotation(.7, 4, "X") @ Matrix.Rotation(.5, 4, "Y")
        m.hose("matte", "#eef0e2", [Vector((0, y, r)) + (turn @ p).normalized() * r * 1.004 for p in seam], .0013, 5, closed=True)
    else:                                                                  # a striped rubber one
        obj = m.turned("satin", "#efe9dc", sphere, (0, y, 0), sides=24)
        tint = obj.data.color_attributes["Tint"].data
        inks = [linear(c) for c in ("#c4342c", "#efe9dc", "#2f62a8", "#efe9dc", "#e0b02a", "#efe9dc")]
        for p in obj.data.polygons:
            c = p.center
            k = int((math.atan2(c.y, c.x) + PI) / (2 * PI) * 6 + .001) % 6
            for loop in p.loop_indices:
                tint[loop].color = (*inks[k], 1)
        m.turned("satin", "#c4342c", [(r * .24, 2 * r - r * .030), (0, 2 * r + .0004)], (0, y, 0), sides=14)


def duck(m, w, d, h, room):
    """A rubber one."""
    y, s, c = NEAR + .023, min(1.15, max(.9, h / .050)), "#e3b32c"
    m.pebble("gloss", c, (.050 * s, .042 * s, .028 * s), (-.002, y, 0), square=.16, cuts=7)
    m.hose("gloss", c, [(-.018 * s, y, .020 * s), (-.026 * s, y, .027 * s), (-.029 * s, y, .033 * s)], [.0100 * s, .0066 * s, .0018], 9)
    r, x, z = .0140 * s, .010 * s, .038 * s
    m.turned("gloss", c, [(r * sin(PI * k / 9), -r * cos(PI * k / 9)) for k in range(10)], (x, y, z), sides=16)
    m.pebble("satin", "#d9632a", (.013 * s, .013 * s, .0050 * s), (x + .0165 * s, y, z - .0040 * s), square=.3, cuts=3)
    for q in (-1, 1):
        m.pebble("gloss", c, (.028 * s, .007 * s, .015 * s), (-.006 * s, y + q * .0185 * s, .012 * s), square=.1, turn=(q * .25, 0, 0), cuts=3)
        m.turned("satin", "#17181b", [(.0022, 0), (.0018, .001), (0, .0012)], (x + .0085 * s, y + q * .0098 * s, z + .0042 * s), (-q * 1.1, .8, 0), 8)


def robot(m, w, d, h, room):
    """A tin wind-up robot."""
    y, tall = NEAR + .021, max(h, .072)
    for q in (-1, 1):
        m.box("satin", "#7a8a94", (.013, .024, tall * .10), (q * .0100, y - .002, 0), .0014)
        m.box("satin", "#aeb7bd", (.011, .013, tall * .24), (q * .0100, y, tall * .10), .0010)
        m.hose("satin", "#7a8a94", [(q * .0215, y, tall * .62), (q * .0270, y - .002, tall * .48), (q * .0265, y - .012, tall * .40)], .0036, 7)
        m.box("satin", "#c4342c", (.008, .010, .008), (q * .0265, y - .016, tall * .36), .0014)
    m.box("satin", "#4f7f93", (.036, .023, tall * .36), (0, y, tall * .32), .0022, steps=2)
    m.box("satin", "#e3d6a8", (.024, .0006, tall * .17), (0, y - .0118, tall * .42), 0)
    for k, c in enumerate(("#c4342c", "#e0b02a", "#3f8a57")):
        m.turned("satin", c, [(.0028, 0), (.0024, .0014), (0, .0014)], ((k - 1) * .0070, y - .0120, tall * .53), FRONT, 9)
    m.box("satin", "#aeb7bd", (.026, .020, tall * .22), (0, y, tall * .70), .0022, steps=2)
    for q in (-1, 1):
        m.turned("gloss", "#f0c84a", [(.0040, 0), (.0034, .0020), (0, .0024)], (q * .0062, y - .0100, tall * .83), FRONT, 12)
    m.box("matte", "#26282d", (.014, .0006, .0030), (0, y - .0102, tall * .735), 0)
    m.rod("steel", "#c9cdd2", (0, y, tall * .92), (0, y, tall * 1.02), .0012, 6)
    m.turned("gloss", "#c4342c", [(.0032 * sin(PI * k / 5), .0032 - .0032 * cos(PI * k / 5)) for k in range(6)], (0, y, tall * 1.01), sides=8)
    m.box("steel", "#c9a95e", (.0014, .014, .009), (0, y + .0180, tall * .46), .0004)


def trophy(m, w, d, h, room):
    y, tall = NEAR + .023, max(h, .072)
    m.box("walnut", "#b9a99a", (.040, .040, tall * .20), (0, y, 0), .0016)
    m.turned("alloy", "#d9b04a", [(.0120, 0), (.0110, .003), (.0040, tall * .12), (.0040, tall * .22), (.0100, tall * .30), (.0185, tall * .46), (.0205, tall * .76), (.0215, tall * .80), (.0190, tall * .80), (.0165, tall * .48), (0, tall * .36)], (0, y, tall * .20), sides=24)
    for q in (-1, 1):
        m.hose("alloy", "#d9b04a", [(q * (.0195 + a), y, tall * (.20 + b)) for a, b in ((0, .72), (.010, .74), (.0125, .60), (.0080, .46), (-.002, .42))], .0021, 7)
    m.box("alloy", "#d9b04a", (.026, .0006, tall * .10), (0, y - .0202, tall * .05), 0)


def dominoes(m, w, d, h, room):
    """A line of them, half of it already down."""
    n, wide, tall, thick = 11, .024, .048, .0085
    y, pips = NEAR + .024, ((0, 0), (-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0))
    for i in range(n):
        x = (i - (n - 1) / 2) * w / n * .98
        down = i < 6
        with m.moved((x + (thick / 2 if down else 0), y + .001 * (i % 3 - 1), 0), .03 * (i % 3 - 1), tip=0):
            lean = -(PI / 2 - .32 - .02 * i) if down else 0
            with m.moved((0, 0, 0), 0, tip=lean):
                m.box("satin", "#1c1d20", (thick, wide, tall), (-thick / 2 if down else 0, 0, 0), .0010)
                # The spots, on the side that shows: the near end of a fallen one looks up.
                out = -thick - .0002 if down else thick / 2 + .0002
                turn = (PI / 2, 0, -PI / 2) if down else (PI / 2, 0, PI / 2)
                m.box("satin", "#efece2", (.0002, wide * .84, .0007), (out, 0, tall / 2), 0)
                for half, count in ((.26, (i * 3) % 6 + 1), (.74, (i * 5) % 6)):
                    for a, b in (pips[1:1 + count] if count % 2 == 0 else (pips[0], *pips[1:count])):
                        m.flat("satin", "#efece2", ring(.0016, 1, 7), (out, a * wide * .25, tall * half + b * tall * .13), turn)
                if not down:
                    m.box("satin", "#1c1d20", (thick * .9, wide * .9, .0002), (0, 0, tall), 0)


def chess(m, w, d, h, room, white=True):
    """Five of the pieces on a strip of board."""
    long, back, low = w + .006, min(.066, room), h * .22
    cell = long / 6
    m.box("walnut", "#cfc2b4", (long, back, low), (0, NEAR + back / 2, 0), .0014)
    for i in range(6):
        for k in range(int(back / cell + .4)):
            m.box("timber", ("#e6cfa2", "#6b4028")[(i + k) % 2], (cell * .985, back / max(1, int(back / cell + .4)) - .0004, .0004), ((i - 2.5) * cell, NEAR + (k + .5) * back / max(1, int(back / cell + .4)), low), 0)
    ivory, ebony = "#e9dcbd", "#33241c"
    for i, (kind, c) in enumerate((("rook", ivory), ("knight", ebony), ("king", ivory), ("pawn", ebony), ("bishop", ivory))):
        chess_piece(m, ((i - 2) * long * .19, NEAR + .023 + .006 * (i % 2), low), kind, c, h * .95)


def chess_piece(m, at, kind, c, tall):
    r = .0110
    foot = [(r, 0), (r, .003), (r * .80, .0060), (r * .86, .0080), (r * .46, .0130)]
    with m.moved(at):
        if kind == "knight":
            m.turned("satin", c, [*foot[:4], (0, .0080)], sides=16)
            head = [(-.0080, 0), (.0078, 0), (.0070, .010), (.0030, .016), (.0110, .0190), (.0125, .0240), (.0060, .0320), (.0010, .0370), (-.0020, .0330), (-.0070, .0270), (-.0095, .0140)]
            with m.moved((0, .0038, .0080), 0):
                m.cut("satin", c, [(x, z * tall / .062) for x, z in head], .0076, turn=FRONT, soft=.0016)
            return
        body = {"pawn": [(r * .36, tall * .42), (r * .62, tall * .46), (r * .40, tall * .49), (r * .60, tall * .58), (r * .46, tall * .68), (0, tall * .72)],
                "rook": [(r * .52, tall * .50), (r * .84, tall * .56), (r * .84, tall * .72), (r * .58, tall * .72), (r * .56, tall * .67), (0, tall * .67)],
                "bishop": [(r * .34, tall * .55), (r * .66, tall * .59), (r * .40, tall * .63), (r * .60, tall * .72), (r * .40, tall * .85), (r * .12, tall * .91), (r * .20, tall * .94), (0, tall * .97)],
                "king": [(r * .38, tall * .62), (r * .74, tall * .67), (r * .46, tall * .71), (r * .74, tall * .88), (r * .60, tall * .92), (0, tall * .95)]}[kind]
        m.turned("satin", c, foot + body, sides=16)
        if kind == "king":
            m.box("satin", c, (.0030, .0030, tall * .13), (0, 0, tall * .94), .0004)
            m.box("satin", c, (.0090, .0030, .0030), (0, 0, tall * 1.01), .0004)
        if kind == "rook":
            for k in range(5):
                a = k * 2 * PI / 5
                m.box("matte", toned(c, .35), (.0040, .0020, .0004), (r * .71 * cos(a), r * .71 * sin(a), tall * .72), 0, turn=(0, 0, a))


def harmonica(m, w, d, h, room):
    """A mouth organ on its case."""
    long = min(.104, w)
    y = NEAR + .024
    m.box("cloth", "#3a2026", (long + .012, .046, h * .42), (0, y, 0), .006, steps=2, corner=.008)
    with m.moved((0, y, h * .42), .07):
        m.box("timber", "#8a3a2a", (long * .97, .026, .0100), (0, 0, .004), .0010)
        for z, low in ((0, True), (.0130, False)):
            m.box("steel", "#d6dade", (long, .029, .0052), (0, 0, z), .0022, steps=2)
        for k in range(10):
            m.box("matte", "#1b1210", (.0056, .0006, .0062), ((k - 4.5) * long * .088, -.0134, .0060), 0)
        m.text("satin", "#5a5f66", "ECHO", .0075, (0, 0, .0192), (0, 0, upright(m, (0, PI))))


def toy_plane(m, w, d, h, room, colour="#c4342c"):
    """A wooden aeroplane."""
    s = min(1, room / .098, (w + .030) / .090)
    with m.moved((0, NEAR + .049 * s, .013 * s), upright(m, (0, PI)) + .38):
        m.hose("satin", colour, [(0, y * s, z * s) for y, z in ((.046, 0), (.040, 0), (.020, .001), (-.010, .001), (-.034, .003), (-.047, .005))], [q * s for q in (.0070, .0095, .0110, .0100, .0060, .0030)], 14)
        m.cut("satin", "#f0e6cf", [(x * s, y * s) for x, y in ((-.046, .012), (-.043, .023), (-.012, .027), (.012, .027), (.043, .023), (.046, .012), (.040, .007), (-.040, .007))], .0042 * s, (0, 0, .0035 * s), soft=.0012 * s)
        for q in (-1, 1):
            m.flat("satin", colour, ring(.0052 * s, 1, 16), (q * .034 * s, .0155 * s, .0080 * s))
        m.cut("satin", "#f0e6cf", [(x * s, y * s) for x, y in ((-.018, -.044), (-.015, -.034), (.015, -.034), (.018, -.044))], .0030 * s, (0, 0, .0030 * s), soft=.0008 * s)
        m.box("satin", "#2f62a8", (.0030 * s, .014 * s, .014 * s), (0, -.040 * s, .0050 * s), .0010)
        m.turned("timber", "#e3c795", [(.0068 * s * sin(PI * k / 7), .0068 * s - .0068 * s * cos(PI * k / 7)) for k in range(8)], (0, -.002 * s, .0070 * s), sides=14)              # its pilot is a peg
        m.turned("satin", "#e0b02a", [(.0048 * s, 0), (.0040 * s, .0050 * s), (0, .0062 * s)], (0, .046 * s, 0), (-PI / 2, 0, 0), 14)
        with m.moved((0, .0495 * s, 0), roll=0):
            m.box("timber", "#d9b98a", (.034 * s, .0022 * s, .0052 * s), (0, 0, -.0026 * s), .0009, turn=(0, .55, 0))
        for q in (-1, 1):
            m.turned("satin", "#26282d", [(.0060 * s, 0), (.0060 * s, .0040 * s), (0, .0042 * s)], (q * .012 * s, .018 * s, -.0070 * s), (0, q * PI / 2, 0), 14)


def puzzle_cube(m, w, d, h, room):
    size, y = min(.056, max(h, .050)), NEAR + .028
    with m.moved((0, y, 0), .10):
        m.box("satin", "#111214", (size, size, size), soft=.002, steps=2)
        faces, cell = ("#e8e9e6", "#b5302a", "#2a5fa8", "#dcb32c", "#2f8a50", "#d5702a"), size / 3
        for i in range(27):
            a, b, side = (i % 3 - 1) * cell, (i // 3 % 3 - 1) * cell, i // 9
            at, turn = (((a, b, size + .0003), (0, 0, 0)), ((a, -size / 2 - .0003, size / 2 + b), FRONT), ((size / 2 + .0003, a, size / 2 + b), RIGHT))[side]
            k = cell * .43
            m.flat("satin", faces[m.random.randrange(6)], ((-k, -k), (k, -k), (k, k), (-k, k)), at, turn)


def yo_yo(m, w, d, h, room):
    r = min(.028, room / 2)
    with m.moved((0, NEAR + r, .020), .5, roll=.18):
        for z, q in ((.004, 1), (-.004, -1)):
            m.turned("gloss", "#b5302a", [(.006, z), (r * .96, z + q * .002), (r, z + q * .006), (r * .94, z + q * .011), (r * .5, z + q * .013), (0, z + q * .013)][::q], sides=26)
        m.turned("satin", "#efe3c4", [(r * .56, .0172), (0, .0174)], sides=20)
        m.flat("satin", "#2a5fa8", [((r * .44 if k % 2 == 0 else r * .19) * cos(k * PI / 5), (r * .44 if k % 2 == 0 else r * .19) * sin(k * PI / 5)) for k in range(10)], (0, 0, .0177))
    m.hose("cloth", "#efe9dc", curved([Vector((r * .7, NEAR + r * 1.2, .012)), Vector((r * 1.2, NEAR + r * 1.6, .002)), Vector((r * .9, NEAR + r * 2.2, .0014)), Vector((r * .2, NEAR + r * 2.1, .0014)), Vector((r * .1, NEAR + r * 2.5, .0014)), Vector((r * .5, NEAR + r * 2.6, .0014))], 4) if room > r * 2.8 else [(r * .7, NEAR + r * 1.5, .010), (r * 1.1, NEAR + r * 1.7, .002)], .0010, 4)


# ------------------------------------------------------------------ on the gaming desk
def power_strip(m, w, d, h, room=0):
    m.box("satin", "#dcdcd8", (w, d, h), soft=.004, steps=2, corner=.008)
    for i in range(3):
        x = -w * .36 + i * .038
        m.turned("satin", "#c6c7c4", [(.0180, 0), (.0172, .0010), (.0162, .0002)], (x, 0, h), sides=24)
        m.turned("matte", "#8b8d8c", [(0, .0003), (.0162, .0003)], (x, 0, h), sides=24)
        for y in (-1, 1):
            m.flat("matte", "#0d0d0e", ring(.0024, 1, 10), (x, y * .0070, h + .0005))
            m.box("steel", "#c9ccd0", (.005, .0030, .0010), (x, y * .0148, h), 0)
    m.box("matte", "#1b1c1f", (.018, .026, .0012), (w * .40, 0, h), .0004)
    m.box("gloss", "#b3352a", (.013, .021, .0032), (w * .40, 0, h + .0004), .0010, turn=(.06, 0, 0))
    m.rod("matte", "#dcdcd8", (-w / 2 - .010, 0, h * .4), (-w / 2 + .002, 0, h * .4), .0045, 10)


def battery_charger(m, w, d, h, room=0):
    m.box("satin", "#1f2125", (w, d, h * .72), soft=.004, steps=2, corner=.006)
    m.box("satin", "#1f2125", (w, d * .20, h), (0, d * .40, 0), .003, steps=2)
    r = .0072
    for i in range(6):
        x = -w * .40 + i * w * .16
        m.box("matte", "#0b0c0e", (.0165, d * .74, .0003), (x, -d * .08, h * .72), 0)
        ends = Vector((x, -d * .42, h * .72 + r * .75)), Vector((x, d * .24, h * .72 + r * .75))
        cut = ends[0].lerp(ends[1], .74)
        way = (ends[1] - ends[0]).to_track_quat("Z", "Y").to_euler()
        long, part = (ends[1] - ends[0]).length, (cut - ends[0]).length
        m.turned("satin", "#e7e8ea", [(0, 0), (r, 0), (r, part)], ends[0], way, 10)
        m.turned("satin", "#3d7f57", [(r, part), (r, long - .0008), (r * .4, long)], ends[0], way, 10)
        m.turned("steel", "#d6d9dd", [(r * .4, long), (r * .4, long + .0022), (0, long + .0022)], ends[0], way, 8)
        m.box("gloss", "#62d17a" if i != 4 else "#d8543f", (.0030, .0030, .0004), (x, d * .40, h), 0)


def cartridges(m, w, d, h, room=0):
    """Old game cartridges standing in a rack."""
    m.box("satin", "#1f2024", (w, d, h * .30), soft=.003, steps=2)
    labels = ("#a8453a", "#d9b45a", "#3f6d8c", "#efe9da", "#54785a", "#7b5a86", "#c9743c")
    for i, c in enumerate(labels):
        x = (i - 3) * w * .136
        m.box("satin", "#8f9196" if i != 3 else "#3a3c42", (.0145, d * .90, h * .92), (x, 0, h * (.08 if i % 3 else .05)), .0015)
        m.box("card", c, (.0100, d * .74, .0003), (x, 0, h * (1.0 if i % 3 else .97)), 0)
        m.box("card", c, (.0100, .0003, h * .46), (x, -d * .45 - .0002, h * .42), 0)


# ------------------------------------------------------------------ what stands where


def marker_pens(m, w, d, h, room):
    """Whiteboard pens in a heap: white barrels, coloured caps."""
    r, long = min(.0090, h / 4), min(.138, w)
    for i, (x, y, z, c, turn) in enumerate(((0, 0, 0, "#c4342c", .02), (-.004, 2.05, 0, "#2f62a8", -.02), (.004, 4.1, 0, "#26282d", .03), (.002, 1.0, 1.74, "#3f8a57", PI - .06), (-.003, 3.1, 1.74, "#d9762b", .07))):
        if NEAR + r + y * r + r > NEAR + room:
            continue
        with m.moved((x, NEAR + r + y * r, r + z * r), turn):
            m.turned("satin", "#efefec", [(0, 0), (r * .70, 0), (r * .92, .003), (r * .92, long * .60)], (-long / 2, 0, 0), LYING, 18)
            m.turned("satin", c, [(r, long * .58), (r, long * .90), (r * .78, long * .985), (r * .60, long), (0, long)], (-long / 2, 0, 0), LYING, 18)
            m.turned("satin", c, [(r * .935, long * .50), (r * .935, long * .53)], (-long / 2, 0, 0), LYING, 18)
            m.box("satin", c, (long * .24, .0032, .0022), (long * .22, 0, r * .92), .0008)
            m.box("satin", c, (long * .26, .0052, .0003), (-long * .22, 0, r * .92), 0)


def batteries(m, w, d, h, room):
    """A tray of batteries, two of them out of it."""
    r, long = .0072, .0500
    back = min(.066, room)
    m.box("satin", "#2b2e33", (w - .004, back, .004), (0, NEAR + back / 2, 0), .0015, corner=.006)
    n = int((w - .010) / (2 * r + .0006))
    for row in range(2):
        for i in range(n - row):
            x, z = (i - (n - 1 - row) / 2) * (2 * r + .0006), .004 + r + row * r * 1.72
            if row and i % 4 == 2:
                continue
            flip = -1 if (i * 3 + row) % 4 == 0 else 1
            with m.moved((x, NEAR + back / 2, z), PI / 2 * flip):
                m.turned("satin", "#1b1c1f", [(0, 0), (r * .94, 0), (r, long * .02), (r, long * .66)], (-long / 2, 0, 0), LYING, 12)
                m.turned("satin", "#c9793a", [(r, long * .66), (r, long * .97)], (-long / 2, 0, 0), LYING, 12)
                m.turned("steel", "#d9dce0", [(r * .98, long * .97), (r * .42, long * .977), (r * .40, long * 1.01), (0, long * 1.012)], (-long / 2, 0, 0), LYING, 9)


def glue_bottle(m, w, d, h, room):
    """White glue, lying on its side."""
    r, long = min(.030, h / 2.1, room / 2.2), min(.176, w + .012)
    at = (-long / 2, NEAR + r + .002, r)
    m.hose("gloss", "#f3f2ee", [Vector((at[0] + long * t, at[1], r * .92)) for t in (0, .012, .05, .30, .60, .66, .72)], [r * .80, r * .96, r, r, r * .98, r * .84, r * .46], 28, flat=.92)
    m.turned("satin", "#e0702f", [(r * .50, long * .72), (r * .52, long * .725), (r * .50, long * .80), (r * .30, long * .84), (r * .15, long * .985), (0, long)], at, LYING, 22)
    for k in range(14):
        a = k * 2 * PI / 14
        m.box("satin", "#c95a20", (long * .060, .0014, .0014), (at[0] + long * .762, at[1] + r * .52 * cos(a), r + r * .52 * sin(a) - .0007), 0)
    turn = upright(m, (0, PI))
    with m.moved((at[0] + long * .33, at[1], 0), turn):                      # its label goes round the top
        n = 8
        for i in range(n):
            a, b = (PI * (.90 - .80 * (i + q) / n) for q in (0, 1))
            f, g = (lambda v: (r + .0008) * cos(v)), (lambda v: r * .92 + (r * .92 + .0008) * sin(v))
            strip(m, "glue", [(-long * .25, f(a), g(a)), (long * .25, f(a), g(a)), (long * .25, f(b), g(b)), (-long * .25, f(b), g(b))], (0, i / n, 1, (i + 1) / n))


def clipboard(m, w, d, h, room):
    """A clipboard with a form that somebody has started to fill in."""
    wide, tall = min(.166, w + .012), min(.232, room)
    with m.moved((0, NEAR + tall / 2, 0), upright(m, (0, PI))):
        m.box("card", "#8a5a34", (wide, tall, .0042), (0, 0, 0), .0008, corner=.010)
        for i, (c, turn) in enumerate((("#f3f1ea", .012), ("#e9edf2", -.016), ("#f7f5ee", .004))):
            m.box("pages", c, (wide * .90, tall * .88, .0022), (.0010 * (i - 1), -tall * .035, .0042 + .0022 * i), 0, turn=(0, 0, turn))
        z = .0112
        m.printed("form", (wide * .90, tall * .88), (0, -tall * .035, z), (0, 0, .004))
        m.box("steel", "#cfd3d8", (wide * .46, .026, .0070), (0, tall / 2 - .018, .0048), .0022, corner=.005)
        m.box("steel", "#dfe2e6", (wide * .52, .012, .0030), (0, tall / 2 - .034, z + .0002), .0010)
        m.hose("steel", "#cfd3d8", [Vector((q * wide * .13, tall / 2 - .010 + s, .0120 + e)) for q, s, e in ((-1, 0, 0), (-1, .008, .006), (-.5, .014, .012), (.5, .014, .012), (1, .008, .006), (1, 0, 0))], .0022, 7)
        biro(m, (wide * .10, -tall * .34, z + .0044), (wide * .40, tall * .14, z + .0044), "#26282d")


def lunch(m, w, d, h, room):
    """A lunch box with its lid off: two halves of a sandwich, grapes, a biscuit."""
    wide, back, tall = min(.164, w + .010), min(.112, room), min(h, .046)
    with m.moved((0, NEAR + back / 2, 0), upright(m, (0, PI))):
        m.box("satin", "#4f9fb0", (wide, back, .003), (0, 0, 0), .0010, corner=.014)
        edge = [Vector((x, y, 0)) for x, y in ring_box(wide - .003, back - .003, .013)]
        bm = bmesh.new()                                                   # its wall, inside and out
        rows = [[bm.verts.new((p.x * q, p.y * q, z)) for p in edge] for q, z in ((.965, 0), (1, tall - .003), (1.012, tall), (.990, tall), (.945, .004))]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(edge)):
                bm.faces.new((a[i], a[(i + 1) % len(edge)], b[(i + 1) % len(edge)], b[i]))
        m.add(bm, "satin", "#4f9fb0", as_drawn=True)
        m.box("satin", "#3f8696", (.0026, back * .92, tall - .010), (wide * .16, 0, .003), .0008)
        side = min(back * .80, wide * .52)
        for k, (x, y, turn) in enumerate(((-wide * .190, -.001, 0), (-wide * .175, .003, PI + .07))):   # cut corner to corner
            with m.moved((x, y, .004), turn):
                def slab(material, colour, z, thick, grow=1.0):
                    a = side / 2 * grow
                    m.cut(material, colour, [(-a * .92, -a * .92), (-a * .92, a * .92), (-a * .74, a), (a * .92, -a * .74), (a * .80, -a * .92)], thick, (-side * .09, -side * .09, z), soft=.0008)
                slab("matte", "#c9924e", 0, .0125)
                slab("satin", "#7fae45", .0125, .0030, 1.045)
                slab("satin", "#d2452f", .0155, .0032, .99)
                slab("satin", "#f2cf5a", .0187, .0028, 1.02)
                slab("matte", "#c9924e", .0215, .0112)
                slab("matte", "#f3e4c2", .0216, .0121, .91)
        for i in range(13):                                                # grapes
            a, q = i * 2.4, .020 * (i / 13) ** .5
            m.pebble("gloss", ("#8fb04a", "#7da03c", "#a3bf5c")[i % 3], (.0148, .0140, .0140), (wide * .335 + q * cos(a), -back * .20 + q * 1.05 * sin(a), .004 + .010 * (1 - i / 13)), square=0, cuts=2, turn=(0, 0, a))
        with m.moved((wide * .335, back * .25, .010), .3, tip=.16):          # a biscuit, with chocolate in it
            m.turned("matte", "#c08a4a", [(0, 0), (.0185, 0), (.0205, .003), (.0190, .0065), (.0120, .0082), (0, .0086)], sides=22)
            for i in range(9):
                a, q = i * 2.4, .0155 * ((i + .4) / 9) ** .5
                m.pebble("satin", "#3f2414", (.0052, .0046, .0036), (q * cos(a), q * sin(a), .0066), cuts=2)


def ring_box(w, d, r, n=5):
    """A rectangle with round corners, as points."""
    return [(sx * (w / 2 - r) + r * cos(a0 + k * PI / 2 / n), sy * (d / 2 - r) + r * sin(a0 + k * PI / 2 / n)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, PI / 2), (-1, -1, PI), (1, -1, 1.5 * PI)) for k in range(n + 1)]


def desk_bell(m, w, d, h, room):
    """A bell to ring for service."""
    r = min(.034, room / 2, w / 2 + .006)
    at = (0, NEAR + r, 0)
    m.turned("satin", "#1b1c1f", [(r, 0), (r, .005), (r * .90, .010), (r * .40, .012)], at, sides=36)
    m.turned("chrome", "#e3e6ea", [(r * .93, .0115), (r * .95, .0130), (r * .90, .0215), (r * .76, .0300), (r * .52, .0365), (r * .22, .0398), (0, .0402)], at, sides=36)
    m.turned("chrome", "#d9b45c", [(.0052, .0395), (.0052, .0440), (.0075, .0460), (.0075, .0490), (.0050, .0510), (0, .0514)], at, sides=18)


def marbles(m, w, d, h, room):
    """A dish of glass marbles, and one that got away."""
    r = min(.036, room / 2, w / 2 + .007)
    y = NEAR + r
    m.turned("gloss", "#e9e3d4", [(r * .55, 0), (r * .60, .004), (r * .92, .018), (r, .026), (r * .97, .0275), (r * .90, .024), (r * .55, .009), (0, .007)], (0, y, 0), sides=32)
    inks = (("#2f7fc4", "#f3f1ea"), ("#c4342c", "#f2cf5a"), ("#3f9a5f", "#f3f1ea"), ("#e8a22e", "#b5382f"), ("#6a4fa0", "#9fd3e8"), ("#26282d", "#f3f1ea"), ("#2f9aa0", "#f2cf5a"))
    spots = [(.0, .0, .030)] + [(.0165 * cos(a), .0165 * sin(a), .0215) for a in (k * 2 * PI / 6 + .3 for k in range(6))] + [(.0265 * cos(a), .0265 * sin(a), .0270) for a in (.8, 2.5, 4.4)]
    for i, (px, py, z) in enumerate(spots):
        s, (one, two) = (.0082, .0076, .0090)[i % 3] * r / .036, inks[i % 7]
        with m.moved((px * r / .036, y + py * r / .036, z), i * 1.3, tip=.6 * (i % 3), roll=.5 * (i % 2)):
            m.turned("gloss", one, [(s * sin(PI * k / 8), -s * cos(PI * k / 8)) for k in range(9)], sides=12)
            for q in (0, PI):                                              # the twist inside
                m.hose("gloss", two, [Vector((s * 1.005 * sin(b) * cos(q + b * .9), s * 1.005 * sin(b) * sin(q + b * .9), -s * 1.005 * cos(b))) for b in (.5 + 2.1 * k / 5 for k in range(6))], [s * .06, *[s * .22] * 4, s * .06], 4, flat=.3)


def pear(m, w, d, h, room):
    r = min(.031, room / 2)
    y, colour, blush = NEAR + r, "#b9b33e", "#b5652f"
    with m.moved((0, y, 0), .4, tip=.10):
        body = m.turned("gloss", colour, [(0, .002), (r * .50, 0), (r * .88, r * .34), (r, r * .86), (r * .92, r * 1.34), (r * .66, r * 1.86), (r * .48, r * 2.28), (r * .34, r * 2.56), (r * .14, r * 2.66), (0, r * 2.60)], sides=24)
        tint, warm, cool = body.data.color_attributes["Tint"].data, linear(blush), linear(colour)
        for loop in body.data.loops:                                       # it has ripened on one side
            v = body.data.vertices[loop.vertex_index].co
            much = max(0, min(1, .25 + v.x / r * .7 + .1 * sin(v.z * 300)))
            tint[loop.index].color = (*(a + (b - a) * much * .8 for a, b in zip(cool, warm)), 1)
        m.hose("matte", "#4a3420", [(0, 0, r * 2.58), (.002, 0, r * 2.86), (.007, .002, r * 3.20)], [.0017, .0014, .0021], 6)


def coin_plant(m, w, d, h, room, colour="#d9d2c4"):
    """A plant with round leaves like coins on long stalks."""
    r = min(.036, room / 2, w / 2 + .008)
    y, tall = NEAR + r, max(h, .055)
    m.turned("matte", colour, [(r * .70, 0), (r * .76, .002), (r * .94, tall * .80), (r * .96, tall * .86), (r * .88, tall * .86), (r * .84, tall * .72)], (0, y, 0), sides=28)
    m.turned("matte", "#3a2a1e", [(0, tall * .76), (r * .86, tall * .74)], (0, y, 0), sides=20)
    for i in range(17):
        a, q = i * 2.4, (i + .6) / 17
        out, high = Vector((cos(a), sin(a), 0)), tall * (1.62 - .62 * q)
        foot, end = Vector((0, y, tall * .75)) + out * r * .12, Vector((0, y, high)) + out * r * (.18 + .92 * q ** .7)
        if end.y < NEAR + .004:
            end.y = NEAR + .004
        m.hose("satin", "#8f9a4a", [foot, foot.lerp(end, .5) + Vector((0, 0, tall * .10)), end], .0011, 4)
        size, lean = r * (.24 + .17 * q), .22 + .55 * q
        c = ("#4f8a3f", "#5f9a48", "#447a38", "#74a953")[i % 4]
        with m.moved(tuple(end), a, tip=-lean):
            m.turned("gloss", c, [(size, 0), (size * .96, .0006), (size * .5, .0002), (0, -.0008)], sides=16)
            m.turned("satin", "#a9c97a", [(size * .13, .0003), (0, .0004)], sides=8)


def parcel(m, w, d, h, room):
    """A small parcel in brown paper, tied with string."""
    wide, back = min(.160, w + .006), min(.112, room)
    y, kraft_ = NEAR + back / 2, "#a87a4a"
    m.box("board", kraft_, (wide, back, h), (0, y, 0), .0022, steps=2)
    m.box("board", toned(kraft_, .90), (wide * .52, back + .0008, .0004), (wide * .05, y, h), 0)
    for x in (-1, 1):                                                      # the paper is folded in at its ends
        m.cut("board", toned(kraft_, .84), [(-back * .46, 0), (back * .46, 0), (back * .20, h * .58), (-back * .20, h * .58)], .0006, (x * (wide / 2 + .0002), y, 0), (PI / 2, 0, PI / 2 * x))
    knot = Vector((wide * .10, y + back * .06, h + .0022))
    for off in (0, .0042):
        m.box("cloth", "#efe6d0", (.0022, back + .0034, h + .0020), (knot.x + off, y, 0), 0)
        m.box("cloth", "#efe6d0", (wide + .0034, .0022, h + .0024), (0, knot.y + off, 0), 0)
    for q in (-1, 1):
        for line in (curved([knot, knot + Vector((q * .010, .013, .007)), knot + Vector((q * .026, .016, .003)), knot + Vector((q * .024, .003, .002)), knot], 5), curved([knot, knot + Vector((q * .010, -.012, .003)), knot + Vector((q * .026, -.018, .0005))], 5)):
            m.hose("cloth", "#efe6d0", line, .0013, 5)
    m.pebble("cloth", "#efe6d0", (.0080, .0070, .0060), knot - Vector((0, 0, .002)), cuts=2)
    m.printed("post1", (wide * .40, wide * .20), (-wide * .26, y - back * .22 if m.view < PI else y + back * .22, h + .0010), (0, 0, upright(m, (0, PI))), "#f4f1e8")


def telescope(m, w, d, h, room):
    """A brass telescope pulled out to its full length."""
    r, long = min(.023, h / 2), min(.150, w)
    at = (-long / 2, NEAR + r, r)
    x = 0
    for i, (size, share, colour) in enumerate(((1.0, .40, "#5a2f26"), (.80, .32, "#6b3a2c"), (.62, .28, "#5a2f26"))):
        q, run = r * size, long * share
        m.turned("satin", colour, [(q * .94, x), (q * .94, x + run)], at, LYING, 26)
        for a, b, more in ((0, .012 + .004 * (i == 0), 1.03), (run - .010, run, 1.0)):
            m.turned("steel", "#d9ad55", [(q * .90, x + a), (q * more, x + a + .0008), (q * more, x + b - .0008), (q * .90, x + b)], at, LYING, 26)
        x += run
    m.turned("steel", "#d9ad55", [(r * .30, long + .0002), (r * .62, long)], at, LYING, 22)
    m.turned("glass", "#141a26", [(0, long + .0004), (r * .30, long + .0004)], at, LYING, 14)
    m.turned("glass", "#33507a", [(0, 0), (r * .92, 0)], (at[0] + .0012, at[1], at[2]), (0, -PI / 2, 0), 24)


def cupcake(m, w, d, h, room):
    """A cake in a paper case, iced in a swirl, with a cherry."""
    r = min(.034, room / 2, w / 2 + .006)
    y, n = NEAR + r, 28
    bm, rows = bmesh.new(), []
    for q, z in ((.72, 0), (.98, .036), (.96, .037)):                       # the case is pleated
        rows.append([bm.verts.new((r * q * (1 + (.035 if k % 2 else -.035)) * cos(k * PI / n), y + r * q * (1 + (.035 if k % 2 else -.035)) * sin(k * PI / n), z)) for k in range(2 * n)])
    for a, b in zip(rows, rows[1:]):
        for k in range(2 * n):
            bm.faces.new((a[k], a[(k + 1) % (2 * n)], b[(k + 1) % (2 * n)], b[k]))
    m.add(bm, "card", "#7fb8c4", smooth=False, as_drawn=True)
    m.turned("matte", "#b97f42", [(r * .95, .034), (r * .92, .042), (r * .60, .048), (0, .048)], (0, y, 0), sides=28)
    line, wide = [], []
    for k in range(66):
        t = k / 65
        a, q = t * 3.1 * 2 * PI, r * (.70 * (1 - t) ** .85)
        line.append(Vector((q * cos(a), y + q * sin(a), .046 + .028 * t)))
        wide.append(r * (.32 - .15 * t))
    m.hose("satin", "#f3b6c2", line, wide, 10)
    m.turned("gloss", "#b8202a", [(.0074 * sin(PI * k / 8), .0074 - .0074 * cos(PI * k / 8)) for k in range(9)], (0, y, .076), sides=16)
    m.hose("matte", "#5a6b2a", [(0, y, .0895), (.003, y, .098), (.010, y + .002, .104)], .0009, 5)
    for i in range(26):                                                    # sprinkles
        a, t = i * 2.4, (i + .5) / 26
        q, z = r * (.98 - .72 * t), .050 + .024 * t
        m.box("satin", ("#f2cf5a", "#ffffff", "#4f9fd0", "#7fb04a", "#e0523f")[i % 5], (.0050, .0014, .0014), (q * cos(a) * .95, y + q * sin(a) * .95, z + .001), 0, turn=(0, .5, a + i))


def brush_jar(m, w, d, h, room):
    """Paint brushes stood in a jam jar, bristles up."""
    r = min(.033, room / 2, w / 2 + .006)
    y, tall = NEAR + r, max(h, .068)
    m.turned("glint", "#dfe9ec", [(r * .90, 0), (r * .97, .003), (r * .97, tall * .78), (r * .84, tall * .88), (r * .84, tall), (r * .78, tall), (r * .78, tall * .86)], (0, y, 0), sides=30)
    m.turned("liquid", "#8fb0c4", [(0, tall * .56), (r * .92, tall * .56)], (0, y, 0), sides=26)
    for i, (paint, rod, size) in enumerate((("#c4342c", "#e2b23c", 1), ("#2f62a8", "#26282d", .8), ("#e8b53a", "#b5382f", 1.15), ("#3f8a57", "#d9b98a", .9), ("#f3efe4", "#3d6fa8", 1.0), ("#8a4f9a", "#26282d", .7))):
        a = i * 2 * PI / 6 + .4
        foot, top = Vector((-r * .5 * cos(a), y - r * .5 * sin(a), .006)), Vector((r * .95 * cos(a), y + r * .95 * sin(a), tall * (1.42 + .18 * (i % 3))))
        way = (top - foot).normalized()
        q = .0042 * size
        m.hose("gloss", rod, [foot, foot.lerp(top, .8)], [.0020, .0032], 8)
        m.hose("steel", "#cfd3d8", [foot.lerp(top, .80), foot.lerp(top, .92)], [.0034, q], 9)
        m.hose("matte", "#b98a55", [foot.lerp(top, .92), top], [q, q * 1.15], 9)
        m.hose("satin", paint, [top - way * .003, top + way * .007 * size, top + way * .017 * size], [q * 1.2, q * 1.0, q * .15], 9)


def desk_calendar(m, w, d, h, room, month=1):
    """A calendar that stands up like a tent, its leaves on a wire."""
    wide, back, tall = min(.164, w + .010), min(.086, room), .088
    y = NEAR + back / 2
    with m.moved((0, y, 0), upright(m, (0, PI))):
        slope = math.atan2(tall, back / 2)
        run = math.hypot(tall, back / 2)
        for q in (0, PI):
            with m.moved((0, 0, 0), q):
                with m.moved((0, -back / 2, 0), 0, roll=slope):
                    m.box("card", "#26282d", (wide, run, .0018), (0, run / 2, -.0018), 0)
                    if q == 0:
                        m.box("pages", "#f6f3ea", (wide * .96, run * .88, .0016), (0, run * .47, 0), 0)
                        m.printed(f"month{month}", (wide * .95, run * .87), (0, run * .47, .0018))
        for k in range(13):
            x = (k / 12 - .5) * wide * .86
            m.hose("steel", "#d3d6db", [Vector((x, .0062 * sin(a), tall - .004 + .0072 * cos(a))) for a in (j * PI / 5 for j in range(-4, 5))], .0009, 4)


def polydice(m, w, d, h, room):
    """Dice with more sides than usual, for a game that takes all evening."""
    gold = (1 + 5 ** .5) / 2
    shapes = {20: [(0, a, b * gold) for a in (-1, 1) for b in (-1, 1)] + [(a, b * gold, 0) for a in (-1, 1) for b in (-1, 1)] + [(b * gold, 0, a) for a in (-1, 1) for b in (-1, 1)],
              12: [(a, b, c) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)] + [(0, a / gold, b * gold) for a in (-1, 1) for b in (-1, 1)] + [(a / gold, b * gold, 0) for a in (-1, 1) for b in (-1, 1)] + [(b * gold, 0, a / gold) for a in (-1, 1) for b in (-1, 1)],
              8: [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], 6: [(a, b, c) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]}
    for i, (sides, x, y, r, colour, ink) in enumerate(((20, -.012, .022, .0200, "#8a2f3a", "#f2d28a"), (12, .022, .034, .0165, "#2f5f8f", "#ffffff"), (8, .020, .004, .0160, "#3f8a57", "#ffffff"), (6, -.018, .056, .0150, "#e2a32e", "#26282d"), (20, .012, .064, .0150, "#5a3f8a", "#ffffff"))):
        if y + .010 > room or abs(x) > w / 2 + .006:
            continue
        bm = bmesh.new()
        for p in shapes[sides]:
            bm.verts.new(Vector(p).normalized() * r)
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.dissolve_limit(bm, angle_limit=.02, verts=bm.verts, edges=bm.edges)
        bm.normal_update()
        face = max(bm.faces, key=lambda f: f.normal.z)
        bm.transform(face.normal.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4())       # it lies on one side, with another on top
        low, high = min(v.co.z for v in bm.verts), max(v.co.z for v in bm.verts)
        with m.moved((x, NEAR + y, -low), i * 1.1):
            m.add(bm, "gloss", colour, smooth=False)
            m.text("satin", ink, {20: "20", 12: "7", 8: "5", 6: "3"}[sides], r * (.42 if sides == 20 else .55), (0, 0, high + .0002), (0, 0, m.view - PI / 2 - i * 1.1 + .15 * i))


def popcorn(m, w, d, h, room, colour="#c4342c"):
    """A bowl of popcorn, a few pieces already on the floor."""
    r = min(.052, room / 2, (w + .016) / 2)
    y, tall = NEAR + r, min(h, .055)
    m.turned("gloss", colour, [(r * .50, 0), (r * .54, .003), (r * .80, tall * .40), (r * .97, tall * .92), (r, tall), (r * .955, tall), (r * .90, tall * .86)], (0, y, 0), sides=32)
    m.turned("gloss", "#f3efe4", [(r * 1.002, tall * .74), (r * 1.006, tall * .76), (r * 1.018, tall * .86)][::1], (0, y, -.001), sides=32)
    m.turned("matte", "#d9b45a", [(r * .92, tall * .84), (r * .60, tall * .98), (0, tall * 1.02)], (0, y, 0), sides=18)
    def piece(x, q, z, k):                                                 # each has burst into three or four lobes
        bm = bmesh.new()
        for i in range(3 + k % 2):
            a, size = i * 6.28 / (3 + k % 2) + k, r * (.13 + .03 * ((k + i) % 3))
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=size, matrix=Matrix.Translation((x + r * .11 * cos(a), q + r * .11 * sin(a), z + r * .05 * (i % 2))))
        m.add(bm, "matte", ("#f7efd8", "#f3e3b4", "#fbf6e8", "#eed79a")[k % 4])
    for k in range(17):
        a, far = k * 2.4, r * .82 * ((k + .5) / 17) ** .5
        piece(far * cos(a), y + far * sin(a), tall * (1.02 - .12 * (far / r) ** 2), k)
    if room > .115:
        piece(r * .75, y + r * .98, r * .12, 3)
        piece(-r * .98, y + r * .80, r * .12, 8)


def juice(m, w, d, h, room):
    """A glass of orange juice with a paper straw."""
    r, tall = min(.031, room / 2), max(h, .085)
    y = NEAR + r
    m.turned("glint", "#dfe9ec", [(r * .80, 0), (r * .82, .002), (r, tall - .001), (r * .985, tall), (r * .955, tall - .001), (r * .945, tall * .80)], (0, y, 0), sides=28)
    m.turned("satin", "#f0962e", [(r * .79, .004), (r * .935, tall * .80), (r * .90, tall * .805), (0, tall * .80)], (0, y, 0), sides=26)
    m.turned("satin", "#f7b45a", [(r * .925, 0), (r * .86, .0005)], (0, y, tall * .803), sides=26)
    a, b = Vector((r * .30, y - r * .25, tall * .78)), Vector((-r * .85, y + r * .55, tall * 1.36))
    for k in range(9):                                                     # the straw, striped
        m.rod("card", ("#f6f1e4", "#c4342c")[k % 2], a.lerp(b, k / 9), a.lerp(b, (k + 1) / 9), .0032, 8, .0001)
    with m.moved((r * .92, y + r * .10, tall - .013), .1, tip=0):          # a slice on the rim
        m.turned("satin", "#e88a22", [(.0165, 0), (.0165, .0032), (0, .0032)], turn=(PI / 2 - .5, 0, .4), sides=22)
        m.turned("satin", "#f8d9a0", [(.0150, 0), (.0144, .0002)], (0, 0, 0), turn=(PI / 2 - .5, 0, .4), sides=22)


def cotton_reels(m, w, d, h, room, colours=("#c4342c", "#2f6f9a", "#d9a62e")):
    """Sewing thread on wooden reels: two standing, one on its side with its end loose."""
    r = min(.0155, room / 4.2)
    def reel(c, at, turn=(0, 0, 0)):
        high = .036
        m.turned("timber", "#d9b98a", [(r * .3, 0), (r, 0), (r, .004), (r * .70, .0065)], at, turn, 16)
        m.turned("timber", "#d9b98a", [(r * .70, high - .0065), (r, high - .004), (r, high - .0006), (r * .94, high), (r * .32, high), (r * .28, high - .008)], at, turn, 16)
        m.turned("matte", "#2a221a", [(r * .30, high - .006), (0, high - .006)], at, turn, 12)
        line = []
        for k in range(6):                                                 # wound, so its side is ribbed
            line += [(r * .84, .0066 + k * (high - .0132) / 6), (r * .90, .0066 + (k + .5) * (high - .0132) / 6)]
        m.turned("cloth", c, [*line, (r * .84, high - .0066)], at, turn, 14)
    reel(colours[0], (-r * 1.15, NEAR + r, 0))
    reel(colours[1], (r * 1.05, NEAR + r * 1.1, 0))
    if room > 3.9 * r:
        reel(colours[2], (-.018, NEAR + 3.0 * r, r), (0, PI / 2, .30))
        m.hose("cloth", colours[2], curved([Vector((-.002, NEAR + 3.2 * r, .0012)), Vector((.012, NEAR + 3.6 * r, .0010)), Vector((.026, NEAR + 2.9 * r, .0010)), Vector((.034, NEAR + 3.5 * r, .0010))], 5), .0009, 4)


def magnifier(m, a, b):
    """A magnifying glass, put down on whatever is there."""
    r = min(a * .30, b * .30, .034)
    turn = upright(m, (0, PI) if b >= a else (PI / 2, -PI / 2)) + .30
    a, b = min(a, b), max(a, b)
    with m.moved((0, 0, 0), turn):
        at = (0, b * .10, .0045)
        m.turned("steel", "#c9cdd2", [(r * .90, -.0035), (r, -.0035), (r * 1.03, 0), (r, .0035), (r * .92, .0035), (r * .90, 0)], at, sides=36)
        m.turned("glint", "#e6f0f2", [(r * .90, .0008), (r * .5, .0022), (0, .0026)], at, sides=28)
        m.hose("steel", "#c9cdd2", [(0, b * .10 - r, .0048), (0, b * .10 - r - .010, .0050)], .0036, 10)
        m.hose("satin", "#1f2024", [(0, b * .10 - r - .008, .0052), (0, b * .10 - r - .014, .0060), (0, b * .10 - r - .036, .0064), (0, b * .10 - r - .050, .0062), (0, b * .10 - r - .054, .0060)], [.0044, .0058, .0056, .0062, .0040], 12)


def set_squares(m, w, d, h, room):
    """A squared pad with a set square, a protractor and a pair of compasses on it."""
    a, b, deep = fit((.148, .210), w, room)
    back = b if deep else a
    with m.moved((0, NEAR + back / 2, 0), upright(m, (0, PI) if deep else (PI / 2, -PI / 2))):
        n = max(2, round(h * .62 / .008))
        for i in range(n):
            m.box("pages", ("#eef0ee", "#e6e8e4")[i % 2], (a - .001 * (i % 2), b - .001 * (i % 2), h * .62 / n - .0004), (0, 0, i * h * .62 / n), 0)
        top = h * .62
        m.box("card", "#3f5f7a", (a + .001, b * .055, top + .0008), (0, b * .474, 0), 0)
        for k in range(1, 12):
            m.box("satin", "#a9c6d9", (.0005, b * .90, .0001), (-a / 2 + k * a / 12, -b * .03, top), 0)
        for k in range(17):
            m.box("satin", "#a9c6d9", (a * .98, .0005, .0001), (0, -b * .48 + k * b * .90 / 16, top), 0)
        side = min(a, b) * .74
        with m.moved((-a * .06, b * .06, top + .0006), .22):               # the set square: a frame of green plastic
            outer, inner = [(-side / 2, -side / 3), (side / 2, -side / 3), (-side / 2, side * .55)], [(-side * .36, -side * .19), (side * .17, -side * .19), (-side * .36, side * .25)]
            for i in range(3):
                k = (i + 1) % 3
                m.cut("gloss", "#4fa89a", [outer[i], outer[k], inner[k], inner[i]], .0016)
            for k in range(1, 13):
                m.box("satin", "#173f3a", (.0005, .0060 if k % 5 else .0090, .0001), (-side / 2 + k * side / 14, -side / 3 + (.0032 if k % 5 else .0046), .0017), 0)
        r = side * .36
        with m.moved((a * .14, -b * .26, top + .0026), -.35):              # and the protractor
            for i in range(12):
                p, q = i * PI / 12, (i + 1) * PI / 12
                m.cut("gloss", "#e0803a", [(r * cos(p), r * sin(p)), (r * cos(q), r * sin(q)), (r * .62 * cos(q), r * .62 * sin(q)), (r * .62 * cos(p), r * .62 * sin(p))], .0014)
            m.cut("gloss", "#e0803a", [(-r, -r * .16), (r, -r * .16), (r, 0), (-r, 0)], .0014)
            for k in range(1, 18):
                p = k * PI / 18
                m.box("satin", "#4a2410", (.0050, .0005, .0001), (r * .92 * cos(p), r * .92 * sin(p), .0015), 0, turn=(0, 0, p))


def dice_cup(m, w, d, h, room):
    """A leather cup on its side, and the dice that have come out of it."""
    r, tall = min(.028, room / 2.6), .062
    with m.moved((0, NEAR + tall / 2 + .004, r), PI / 2 - .14):              # its foot towards the road
        m.turned("cloth", "#6b3a22", [(0, 0), (r * .86, 0), (r * .92, .003), (r, tall - .002), (r * .985, tall), (r * .90, tall), (r * .80, .012)], (-tall / 2, 0, 0), LYING, 28)
        m.turned("matte", "#2a1712", [(r * .84, .030), (0, .022)], (-tall / 2, 0, 0), LYING, 20)
        for q in (.10, .90):
            m.turned("satin", "#c9a878", [(r * (.93 + .07 * q) + .0002, tall * q), (r * (.93 + .07 * q) + .0006, tall * q + .0008), (r * (.93 + .07 * q) + .0002, tall * q + .0016)], (-tall / 2, 0, 0), LYING, 28)
    spots = ((-.013, .080, .3, "#f3efe4", 5), (.011, .086, 1.0, "#c4342c", 3), (-.004, .105, .7, "#f3efe4", 2))
    for x, y, a, c, pips in spots:
        size = .0150
        with m.moved((x, NEAR + min(y, room - size), 0), a):
            m.box("gloss", c, (size, size, size), (0, 0, 0), .0022, steps=2)
            places = {2: ((-1, -1), (1, 1)), 3: ((-1, -1), (0, 0), (1, 1)), 5: ((-1, -1), (1, 1), (0, 0), (-1, 1), (1, -1))}
            for px, py in places[pips]:
                m.flat("matte", "#f3efe4" if c == "#c4342c" else "#1b1c1f", ring(size * .10, 1, 9), (px * size * .25, py * size * .25, size + .0002))
            for px, py in places[{2: 3, 3: 5, 5: 2}[pips]]:
                m.flat("matte", "#f3efe4" if c == "#c4342c" else "#1b1c1f", ring(size * .10, 1, 9), (px * size * .25, -size / 2 - .0002, size / 2 + py * size * .25), FRONT)


def screwdrivers(m, w, d, h, room):
    """A flat one and a cross one, put down head to tail."""
    r, long = min(.0125, room / 4.4), min(.165, w + .010)
    for i, c in enumerate(("#d9552f", "#2f6f9a")):
        y, way, big = NEAR + r + i * 2.15 * r, 1 if i == 0 else -1, 1 - .14 * i
        def line(*spots):
            return [(way * (x * long * big - long * big / 2), y, r) for x in spots]
        m.hose("gloss", c, line(0, .015, .06, .20, .36, .44, .47), [r * k for k in (.55, .86, 1, .92, 1, .72, .58)], 10)
        for k in range(5):                                                 # ribs, for the grip
            a = PI * (k + .5) / 5
            m.hose("satin", "#26282d", [(x, y - r * .96 * cos(a), r + r * .96 * sin(a)) for x, _, _ in line(.09, .33)], r * .12, 4)
        m.hose("steel", "#c9cdd2", line(.46, .92), r * .26, 8)
        if i:
            m.hose("steel", "#8f949c", line(.92, .97, 1), [r * .26, r * .30, r * .06], 6)
        else:
            m.box("steel", "#8f949c", (long * .08, r * .72, .0016), (way * (long * .96 - long / 2), y, r - .0008), .0004)


def toy_boat(m, w, d, h, room):
    """A wooden tug boat."""
    long, wide = min(.105, w + .012), min(.044, room)
    n, tall = 9, h * .42
    side = [(-1 + 2 * i / n, (1 - max(0, (-1 + 2 * i / n + .15) / 1.15) ** 2.6) * (1 - .22 * max(0, .55 - i / n))) for i in range(n + 1)]
    deck = [(x * long / 2, y * wide / 2) for x, y in side] + [(x * long / 2, -y * wide / 2) for x, y in side[-2::-1]]
    with m.moved((0, NEAR + wide / 2, 0), 0 if cos(m.view) >= 0 else PI):
        m.cut("satin", "#c4342c", [(x * .94, y * .84) for x, y in deck], tall * .45)
        m.cut("satin", "#f3efe4", deck, tall * .55, (0, 0, tall * .45), soft=.0014)
        m.cut("timber", "#d9b98a", [(x * .90, y * .82) for x, y in deck], .0004, (0, 0, tall))
        m.box("satin", "#2f62a8", (long * .34, wide * .58, h * .30), (-long * .10, 0, tall), .0024, steps=2)
        m.box("satin", "#f3efe4", (long * .40, wide * .68, .0030), (-long * .10, 0, tall + h * .30), .0010)
        for q in (-1, 1):
            for x in (-.17, -.03):
                m.turned("glass", "#22303a", [(.0040, 0), (0, .0002)], (x * long, q * wide * .291, tall + h * .17), (-q * PI / 2, 0, 0), 12)
        m.turned("satin", "#e0b02a", [(.0068, 0), (.0068, h * .20), (.0050, h * .20)], (-long * .14, 0, tall + h * .30), sides=16)
        m.turned("satin", "#1b1c1f", [(.0070, h * .13), (.0070, h * .19)], (-long * .14, 0, tall + h * .30), sides=16)
        m.turned("matte", "#101114", [(.0052, h * .185), (0, h * .18)], (-long * .14, 0, tall + h * .30), sides=12)
        m.turned("timber", "#a8794a", [(.0044, 0), (.0044, .0100), (.0052, .0110), (0, .0120)], (long * .30, 0, tall), sides=12)


# The rows of edge blocks, by their number in the layout; a pair or more of numbers is one thing as long as they are together.
# What reaches back is solid. Where a car can come down behind a row, as at 61 to 65 in the drawer and 83 to 86 on the storage
# box, nothing deep may close the way out: test/office.test.mjs drops cars there.
# "books": how many covers it takes from the pack, which goes round only once every one of them has been seen.
KIDS = (36, 37, 38)                                                       # the children's books
PLACES = {
    # the work desk
    0: (pile, dict(books=1, hard=True, size=(.129, .198), top=glasses)), 1: (pencil_tin, {}), 2: (pile, dict(books=3, hard=False)), 3: (band_ball, {}), 4: (pen_case, {}), 5: (calculator, {}),
    (6, 7): (tissue_box, {}), 146: (planter, {}),
    # the open drawer
    8: (glasses_case, {}), 9: (pin_pot, {}), 10: (webcam, {}), 61: (highlighters, {}), 62: (glue_and_ink, {}), 63: (stapler, {}),
    64: (tape_roll, dict(small=True)), 65: (batteries, {}), 66: (post, {}), 67: (binder_clips, {}),
    # the gaming desk
    11: (cases, dict(covers=("comic0", "comic2"))), 12: (puzzle_cube, {}), 13: (old_camera, dict(body="#26282d")), 14: (cactus, dict(look=0)), 15: (power_strip, {}),
    16: (pocket_game, dict(books=1)), 17: (crisps, {}), 18: (magazines, dict(names=("comic0", "comic2"), size=(.168, .256))), 68: (cases, dict(covers=("comic3", "comic1"))),
    69: (battery_charger, {}), 70: (charger, {}), 71: (cartridges, {}), 72: (remotes, {}), 73: (succulent, {}), 74: (radio, {}), 75: (yo_yo, {}),
    76: (magazines, dict(names=("comic3", "comic1"), size=(.168, .256))), 77: (arcade_stick, {}), 78: (cacti, {}), 79: (playing_cards, {}), 80: (pile, dict(books=2)), 81: (mouse, dict(colour="#e4e5e8")),
    82: (mug, dict(look="blue", drink="none")),
    # the green chest
    83: (bottle, {}), 84: (string, dict(colour="#b5b0a4")), 85: (torch, {}), 86: (globe, {}),
    # the rug
    19: (exercise_books, {}), 20: (train, {}), 21: (popcorn, {}), 87: (pile, dict(books=2, hard=False)), (88, 89, 90): (toppled, dict(books=5)),
    91: (ball, dict(look="striped")), 92: (photographs, {}), 93: (tipper, {}), 94: (pile, dict(books=3, hard=True)), 95: (e_reader, dict(books=1)), (96, 97): (letter_bricks, {}),
    (98, 99): (xylophone, {}), 100: (exercise_books, dict(colours=("#d9a24a", "#4f6f8a", "#a8453a"), plain="#5f7f5a")), 101: (marbles, {}), 102: (pencil_cup, dict(colour="#b3684a")),
    103: (tent, dict(cover=32)), 104: (set_squares, {}), 105: (spiral, dict(deep=True)), 106: (brush_jar, {}), 147: (pile, dict(covers=(38, 12, 37), size=(.129, .186), hard=True)),
    148: (dominoes, {}), 149: (pile, dict(books=2)), 150: (pencil_bundle, {}), 151: (open_book, dict(page=0, cover=5)), 152: (toy_plane, {}), 153: (play_bricks, {}), 154: (pile, dict(covers=(36,), size=(.200, .300), hard=True)),
    155: (duck, {}), 156: (spinning_top, {}), 157: (robot, {}),
    # the floor
    22: (notebooks, dict(colours=("#2f4a45",), pen="#c9a24a", deep=True)), 23: (folders, {}), 24: (pile, dict(books=1, hard=True, size=(.148, .210), top=pen_on("#26282d"))), 25: (binoculars, {}), 26: (light_bulb, {}),
    27: (pile, dict(books=2, hard=False)), 28: (mug, dict(look="speckled", drink="latte")), 29: (tape_roll, dict(colours=("#2a2c31", "#d9b24a", "#b98343"))), (30, 31, 32): (umbrella, {}), 33: (stamp, {}),
    34: (pencil_bundle, {}), (35, 36): (film, {}), 37: (old_camera, dict(body="#5a3826")), 38: (toy_bus, dict(colour="#3f6f55")), 39: (camera_lens, {}), 40: (hole_punch, {}),
    41: (cactus, dict(look=3)), 42: (pile, dict(books=2)), 43: (apple, {}), 44: (pile, dict(books=3)), 45: (banana, {}), 46: (magazines, dict(names=("mag0", "mag2"))), 47: (cotton_reels, {}),
    48: (string, {}), (49, 50, 51): (drawings, {}), 52: (ink_bottle, {}), 53: (paint_box, {}),
    54: (pile, dict(covers=(30, 6), size=(.111, .181), top=magnifier)), 55: (chess, {}), 56: (dice_cup, {}), 57: (pear, {}), 58: (lunch, {}), 59: (candle_jar, dict(colour="#8a5a2a")),
    60: (binder_clips, {}), 107: (magazines, dict(names=("mag3", "mag1"))), 108: (notebooks, dict(colours=("#26282d",), pen="#b5382f")), 109: (spiral, dict(colour="#3f5f6a", top=scissors)), 110: (pile, dict(books=4)),
    111: (mandarin, {}), 112: (tent, dict(cover=15)), 113: (mug, dict(look="red", drink="cocoa")), 114: (pile, dict(books=3, size=(.156, .232), top=coins)), 115: (tape_measure, {}), 116: (marker_pens, {}),
    117: (mug, dict(look="stripe", drink="tea")), 118: (cassettes, {}), 119: (open_book, dict(page=0, cover=17, pen=True)), 120: (harmonica, {}), 121: (pile, dict(books=2, hard=True)),
    122: (candle_jar, {}), 123: (pile, dict(books=1, hard=True, size=(.148, .210), top=key_ring)), 124: (juice, {}), 125: (binder_clips, {}), 126: (tape_dispenser, {}),
    127: (passports, {}), 128: (road_map, {}), 129: (magazines, dict(names=("mag4", "mag3"))), 130: (pile, dict(books=4, size=(.156, .232), hard=True)), (131, 132): (telephone, {}),
    133: (pile, dict(books=3, size=(.148, .210), top=glasses)), 134: (cupcake, {}), 135: (screwdrivers, {}), 136: (wallet, {}), 137: (parcel, {}), 138: (coin_plant, {}),
    139: (apple, dict(colour="#7f9a3a", blush="#b5762f")), 140: (note_cube, {}), 141: (glue_bottle, {}), 142: (tape_roll, dict(colours=("#2a2c31", "#c9543a"))),
    # the green cabinet
    143: (desk_calendar, {}), 144: (sharpener, {}), 145: (cactus, dict(look=2))}

ROUTE = np.array(data["track"]["points"])
EDGES, WIDTHS = [s for s in data["shapes"] if s["n"] == "Edge block"], np.array(data["edges"])
SHORTCUT = np.array(data["shortcut"]["path"])
taken = []                                                                # the ground already covered by things put down: (z, middle, along, half length, near, far)


def off_shortcut(px, py):
    """How far these spots are from the edge of the way through the toy arch; less than nothing on it."""
    a, b = SHORTCUT[:-1, None], SHORTCUT[1:, None] - SHORTCUT[:-1, None]
    p = np.stack([px, py], -1)[None]
    t = np.clip(((p - a) * b).sum(-1) / (b * b).sum(-1), 0, 1)[..., None]
    return np.linalg.norm(p - a - b * t, axis=-1).min(0) - data["shortcut"]["half"]


def beside(s):
    """Which way is away from the road here, and how far round the lap it is."""
    level = np.flatnonzero(np.abs(ROUTE[:, 2] - s["z0"]) < 25)
    q = level[np.hypot(ROUTE[level, 0] - s["x"], ROUTE[level, 1] - s["y"]).argmin()]
    side = (ROUTE[q, 1] - s["y"]) * math.cos(s["heading"]) - (ROUTE[q, 0] - s["x"]) * math.sin(s["heading"])
    return s["heading"] + (PI if side < 0 else 0), int(q)


def reach(x, y, z, heading, half, own, most=.30):
    """How far back from the road, in metres, there is nothing in the way: no other thing, no edge of a desk, no road."""
    ca, sa = math.cos(heading), math.sin(heading)
    u = np.linspace(-half, half, 9)
    near = [o for o in data["shapes"] if not any(o is s for s in own) and o["n"] not in ("Rug", "Floor", "spill", "oil") and "halfX" in o
            and math.hypot(o["x"] - x, o["y"] - y) < half + most / U + math.hypot(o["halfX"], o["halfY"])]
    solid = [o for o in near if o["z1"] > z + 2 and o["z0"] < z + 30]
    under = [o for o in near if z > 5 and o["k"] == "box" and abs(o["z1"] - z) < 2 and o["n"] not in ("Edge block", "Key")]
    loose = [o for o in data["track"]["loose"] if abs(o.get("z0", 0) - z) < 10]
    level = np.abs(ROUTE[:, 2] - z) < 25
    road, wide = ROUTE[level], WIDTHS[level]
    far = 13.0
    for step in np.arange(16, most / U - 13, 3):
        # y runs towards the player in the layout, and away from the road is -y here
        px, py = x + u * ca + step * sa, y + u * sa - step * ca
        inside = lambda o, more: (np.abs((px - o["x"]) * math.cos(o["heading"]) + (py - o["y"]) * math.sin(o["heading"])) < o["halfX"] + more) & (np.abs((py - o["y"]) * math.cos(o["heading"]) - (px - o["x"]) * math.sin(o["heading"])) < o["halfY"] + more)
        if any(inside(o, 2).any() for o in solid) or any((np.hypot(px - o["x"], py - o["y"]) < max(o.get("halfX", 10), o.get("halfY", 10)) + 3).any() for o in loose):
            break
        if under and not np.any([inside(o, -2) for o in under], axis=0).all():
            break
        if (np.hypot(road[:, 0, None] - px, road[:, 1, None] - py) - wide[:, None]).min() < 3 or z < 5 and off_shortcut(px, py).min() < 3:
            break
        stop = False
        for tz, tx, ty, th, thalf, near_, far_ in taken:                  # they may lean a little into the gaps between them
            if abs(tz - z) < 5:
                a, b = (px - tx) * math.cos(th) + (py - ty) * math.sin(th), (px - tx) * math.sin(th) - (py - ty) * math.cos(th)
                stop = stop or bool(((np.abs(a) < thalf - 7) & (b > near_ - 2) & (b < far_ + 2)).any())
        if stop:
            break
        far = step
    return (13 + far) * U


def who_goes_where():
    """Which books lie where: dealt round the lap, so the same cover does not come by twice until all have been seen."""
    kept = {*KIDS, *(how["cover"] for make, how in PLACES.values() if make is tent)}
    pack, under = [k for k in range(42) if k not in kept], [k for k in range(41, -1, -1) if k not in KIDS]
    share = {}
    for key, (make, how) in sorted(PLACES.items(), key=lambda p: beside(EDGES[p[0][0] if isinstance(p[0], tuple) else p[0]])[1]):
        how = dict(how)
        n = how.pop("books", 0)
        if n:
            shown = n if make is toppled else 1
            tops = [pack.pop(0) for _ in range(shown)]
            pack += tops
            rest = []
            while len(rest) < n - shown:                                  # below, only their spines are seen
                k = under.pop(0)
                under.append(k)
                if k not in tops and k not in pack[-3:]:
                    rest.append(k)
            how["covers" if make in (pile, toppled) else "cover"] = tuple(rest + tops) if make in (pile, toppled) else tops[0]
        for n in key if isinstance(key, tuple) else (key,):
            share[n] = (key if isinstance(key, tuple) else (key,), make, how)
    return share


def outer(points):
    """The corners of the smallest convex shape round these, in order."""
    points = sorted({(round(float(a), 5), round(float(b), 5)) for a, b in points})
    turn = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    half = []
    for way in (points, points[::-1]):
        side = []
        for p in way:
            while len(side) > 1 and turn(side[-2], side[-1], p) <= 0:
                side.pop()
            side.append(p)
        half += side[:-1]
    return half


def behind(key, t, s):
    """Note the outline of what stands behind its edge block, as high as a car reaches: build-office.mjs makes that solid too.
    What is lower than a car's floor does not stop it."""
    low, high, back = 2 * U, 14 * U, s["halfY"] * U
    spots, top = [], 0
    for o in t.made:
        at = t.at.inverted() @ o.matrix_world
        v = np.array([(at @ c.co)[:] for c in o.data.vertices])
        cut = [v[(v[:, 2] >= low) & (v[:, 2] <= high)]]
        ends = v[np.array([e.vertices[:] for e in o.data.edges], int).reshape(-1, 2)]
        for z in (low, high):                                             # where its sides pass through these heights
            a, b = ends[:, 0], ends[:, 1]
            across = (a[:, 2] - z) * (b[:, 2] - z) < 0
            a, b = a[across], b[across]
            cut.append(a + (b - a) * ((z - a[:, 2]) / (b[:, 2] - a[:, 2]))[:, None])
        cut = np.concatenate(cut)
        if not len(cut) or cut[:, 1].max() <= back:
            continue
        # The part of it behind the block, and a little way into the block, so that there is no crack between them.
        line, start = outer(cut[:, :2]), back - 4 * U
        for a, b in zip(line, line[1:] + line[:1]):
            if a[1] >= start:
                spots.append(a)
            if (a[1] - start) * (b[1] - start) < 0:
                spots.append((a[0] + (b[0] - a[0]) * (start - a[1]) / (b[1] - a[1]), start))
        top = max(top, v[v[:, 1] > start, 2].max(initial=high))
    if not spots or max(b for a, b in spots) < back + 3 * U:
        return
    line = outer(spots)
    while len(line) > 4:                                                  # corners that hardly show are left out
        off = [abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / max(1e-9, math.dist(a, c)) for a, b, c in zip(line[-1:] + line[:-1], line, line[1:] + line[:1])]
        if min(off) > .8 * U:
            break
        line.pop(off.index(min(off)))
    ground = [t.at @ Vector((a, b, 0)) for a, b in line]
    BACKS[key[0]] = {"what": t.name, "blocks": key, "p": [[round(p.x / U, 1), round(-p.y / U, 1)] for p in ground], "high": round(top / U, 1)}


def stand(m, s):
    """Put what belongs there in the place of this edge block."""
    if not SHARE:
        SHARE.update(who_goes_where())
        assert sorted(SHARE) == list(range(len(EDGES))), "every edge block needs its thing"
    n = next(i for i, e in enumerate(EDGES) if e is s)
    key, make, how = SHARE[n]
    if n != key[0]:
        return
    own = [EDGES[k] for k in key]
    heading, _ = beside(own[0])
    ca, sa = math.cos(heading), math.sin(heading)
    ends = [((o["x"] - s["x"]) * ca + (o["y"] - s["y"]) * sa + e * o["halfX"]) for o in own for e in (-1, 1)]
    x, y = (sum(v) / len(own) for v in zip(*((o["x"], o["y"]) for o in own)))
    middle, half = (min(ends) + max(ends)) / 2, (max(ends) - min(ends)) / 2
    x, y = s["x"] + middle * ca, s["y"] + middle * sa
    if len(own) > 1:                                                      # one after another round a bend: along the line between them
        off = [(o["y"] - y) * ca - (o["x"] - x) * sa for o in own]
        shift = max(off, key=abs) / 2 if len(own) == 2 else sum(off) / len(off)
        x, y = x - shift * sa, y + shift * ca
    room = reach(x, y, s["z0"], heading, half, own) - .003
    t = Maker(make.__name__, s.get("g"), x, y, s["z0"], heading)
    make(t, 2 * half * U, 2 * s["halfY"] * U, min(o["z1"] - o["z0"] for o in own) * U if make is tissue_box else (s["z1"] - s["z0"]) * U, room, **how)
    points = np.array([(t.at.inverted() @ o.matrix_world @ v.co)[:] for o in t.made for v in o.data.vertices])
    low, high = points.min(0), points.max(0)
    back = NEAR - low[1]
    if back > .0010:                                                      # nothing may stick out over the road
        for o in t.made:
            o.matrix_world = Matrix.Translation(t.at.to_3x3() @ Vector((0, back, 0))) @ o.matrix_world
        low[1], high[1] = low[1] + back, high[1] + back
    taken.append((s["z0"], x, y, heading, max(-low[0], high[0]) / U, low[1] / U, high[1] / U))
    behind(key, t, s)
    faults = [f"{what} {far * 1000:.0f} mm" for what, far, most in (("towards the road", NEAR - low[1], .0030), ("behind", high[1] - NEAR - max(room, .048), .006), ("along", max(-low[0], high[0]) - half * U, .0125), ("under", -low[2], .0015)) if far > most]
    if high[0] - low[0] < 2 * half * U * .72 or high[2] < (s["z1"] - s["z0"]) * U * .55:
        faults.append(f"only {1000 * (high[0] - low[0]):.0f} of {2000 * half * U:.0f} mm long, {1000 * high[2]:.0f} of {(s['z1'] - s['z0']) * U * 1000:.0f} high")
    print(f"place {n:3} {make.__name__:15} {sum(len(o.data.vertices) for o in t.made):5} corners, room {room * 1000:3.0f} mm, takes {(high[1] - NEAR) * 1000:3.0f} by {(high[0] - low[0]) * 1000:3.0f}", "OUT: " + ", ".join(faults) if faults else "")


SHARE = {}
BACKS = {}                                                                # by the number of its edge block: what stands behind it, seen from above
