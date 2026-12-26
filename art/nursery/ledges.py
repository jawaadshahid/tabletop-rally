"""What is past the two low walls, where the camera looks in: a window seat along the front, a long low shelf down the right.
Nothing here is reached by cars. All of it stays low, so that it never comes between the camera and the road."""
import math
import random

from mathutils import Vector

import making
from making import FRONT, U, ring, toned
from pieces import BEECH, OAK, grid, on, plan, printed, wrapped

pick = random.Random(11)
SEAT = .150                                                             # how high the cushions come


def pad(m, x0, y0, x1, y1, z, puff, material, colour, piping, stripes=None, buttons=(), nx=42, ny=19, tile=None):
    """A stuffed cushion seen from above: rounded over at its edge, pulled down at its buttons, piped round."""
    w, d, rows = x1 - x0, y1 - y0, []
    ease = lambda i, n: .5 - .5 * math.cos(math.pi * i / n) * (1 - .22 * math.sin(math.pi * i / n) ** 2)
    def spot(u, v):
        e = max(0, 1 - abs(2 * u - 1) ** (w / d * 7)) ** .42 * max(0, 1 - abs(2 * v - 1) ** 7) ** .42
        x, y = x0 + u * w, y0 + v * d
        lift = puff * e + .0035 * math.sin(x * 17 + 2 * math.sin(y * 9)) * math.sin(y * 13 + x * 3) * e
        for bx, by in buttons:
            q = math.hypot(x - bx, y - by)
            lift -= puff * .60 * math.exp(-(q / .062) ** 1.3)
        return on(x, y, z + lift)
    for i in range(nx + 1):
        u = ease(i, nx)
        rows.append([(spot(u, ease(k, ny)), (u * w, ease(k, ny) * d)) for k in range(ny + 1)])
    grid(m, material, colour, rows, tile, tints=[stripes[i % len(stripes)] for i in range(nx)] if stripes else None, flip=False)
    r = .030
    rim = [on(cx + r * math.cos(a), cy + r * math.sin(a), z + .006) for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)) for a in (math.radians(a0 + 22.5 * k) for k in range(5))]
    m.hose("felt", piping, rim, .0075, sides=8, closed=True)
    # Its side, down to what it lies on.
    walls = [(*p[:2], i) for i, p in enumerate([*rim, rim[0]])]
    grid(m, material, toned(stripes[0] if stripes else colour, .92), [[((x, y, z + dz), (i * .06, dz)) for x, y, i in walls] for dz in (.004, -.055)], tile, flip=True)
    for bx, by in buttons:
        m.turned("felt", toned(piping, 1.15), [(.020, 0), (.019, .0045), (.012, .0075), (0, .0085)], on(bx, by, z + puff * .44), sides=18)


def pillow(m, x, y, z, size, turn, material, colour, piping, thick=.052, stripes=None, tile=None):
    """Thrown down: plump in the middle, its corners like ears, its sides drawn in between them."""
    c, s, n = math.cos(turn), math.sin(turn), 14
    def spot(u, v):
        a, b = 2 * u - 1, 2 * v - 1
        px, py = a * (1 - .10 * (1 - b * b) * abs(a) ** 3) * size / 2, b * (1 - .10 * (1 - a * a) * abs(b) ** 3) * size / 2
        lift = thick * (max(0, 1 - a * a) * max(0, 1 - b * b)) ** .42 + .003 * math.sin(a * 9 + b * 4) * (1 - a ** 4) * (1 - b ** 4)
        return on(x + px * c - py * s, y + px * s + py * c, z + .010 + lift)
    ease = [.5 - .5 * math.cos(math.pi * i / n) for i in range(n + 1)]
    grid(m, material, colour, [[(spot(u, v), (u * size, v * size)) for v in ease] for u in ease], tile, tints=[stripes[i % len(stripes)] for i in range(n)] if stripes else None)
    rim = [spot(u, 0) for u in ease[:-1]] + [spot(1, v) for v in ease[:-1]] + [spot(u, 1) for u in ease[:0:-1]] + [spot(0, v) for v in ease[:0:-1]]
    m.hose("felt", piping, [(x, y, q + .002) for x, y, q in rim], .0065, sides=7, closed=True)


def throw(m, x, y, z, wide, deep, turn):
    """A blanket folded in four, its ribs along it and a fringe at one end."""
    bands = ["#ede2cd"] * 4 + ["#6f96a0"] * 2 + ["#ede2cd"] * 2 + ["#d99a5b"] + ["#ede2cd"] * 2 + ["#c46d55"] * 2
    with m.moved(on(x, y, z), turn):
        for i in range(3):
            w, d, h, rows = wide - i * .012, deep - i * .010, .016, []
            for a in range(27):
                u = a / 26 - .5
                section = [(-d / 2, 0), (-d / 2 - .004, h * .5), (-d / 2 + .004, h * .94), (-d / 4, h), (0, h * 1.04), (d / 4, h), (d / 2 - .004, h * .94), (d / 2 + .004, h * .5), (d / 2, 0)]
                rows.append([(Vector((u * w, q + .004 * math.sin(u * 11 + i * 2), .001 + i * h + p * (1 - .5 * (abs(u) > .49)) + .0016 * math.sin(u * 23 + q * 20 + i))), (u * w, q + p)) for q, p in section])
            grid(m, "knit", "#ffffff", rows, flip=True, tints=[bands[(a + i) % len(bands)] for a in range(26)])
        for k in range(16):
            q = (k / 15 - .5) * (deep - .02)
            m.hose("knit", "#ede2cd", [(-wide / 2 + .004, q, .012), (-wide / 2 - .020, q + .003 * math.sin(k * 3), .005), (-wide / 2 - .044, q + .006 * math.sin(k * 5), .003)], [.0040, .0034, .0026], sides=5)


def open_book(m, x, y, z, turn):
    """Left open at its place, two pages of pictures showing."""
    with m.moved(on(x, y, z), turn):
        m.box("card", "#c46a55", (.322, .222, .004), soft=.0015)
        for side, art in ((-1, "night"), (1, "snail")):
            rise = lambda t: .0078 + .017 * math.sin(math.pi * min(1, t * 1.25 + .06)) ** .6 * (1 - .55 * t)
            n = 9
            uv = {"night": (30, 655, 330, 965), "snail": (772, 640, 1024, 892)}[art]
            rows = [[(Vector((side * t * .155, q * .104, rise(t))), ((uv[0] + (uv[2] - uv[0]) * (.5 + side * (t - .5) * .98)) / 1024, 1 - ((uv[1] + uv[3]) / 2 - q * (uv[3] - uv[1]) * .49) / 1024)) for q in (-1, 1)] for t in (k / n for k in range(n + 1))]
            grid(m, "prints", "#ffffff", rows, tile=1, flip=side > 0)
            m.box("pages", "#f5ecd8", (.150, .208, .0035), (side * .079, 0, .003), .001)


def bear(m, x, y, z, turn, fur="#b98a5e", pale="#ecd9b8", scarf="#5f8f98"):
    """A felt bear, flat on its back, where somebody let go of it."""
    with m.moved(on(x, y, z), turn):
        body = lambda c, r, colour=fur, n=9, **more: wrapped(m, "felt", colour, c, r, n=n, **more)
        body((0, 0, .046), (.062, .076, .046), n=11)
        body((0, -.004, .066), (.040, .050, .030), pale)
        body((0, .116, .050), (.058, .052, .046), n=11)
        body((0, .104, .084), (.024, .020, .018), pale)
        m.pebble("felt", "#4a372c", (.017, .012, .008), (0, .110, .098), square=.2, cuts=3)
        for k in (-1, 1):
            body((k * .046, .155, .044), (.021, .021, .013), n=8)
            body((k * .046, .154, .053), (.012, .012, .007), pale, n=8)
            body((k * .080, .044, .030), (.042, .021, .021), turn=(0, 0, k * .55), n=8)
            body((k * .046, -.092, .030), (.025, .044, .024), turn=(0, 0, k * .22), n=8)
            body((k * .054, -.128, .042), (.021, .013, .019), pale, n=8)
            m.pebble("gloss", "#2f2522", (.009, .009, .006), (k * .023, .124, .090), square=0, cuts=2)
        m.hose("knit", scarf, [(.043 * math.cos(a), .068 + .012 * math.sin(a), .050 + .040 * math.sin(a)) for a in (k * math.pi / 10 for k in range(20))], .011, sides=8, closed=True)
        m.hose("knit", scarf, [(.020, .070, .092), (.050, .052, .078), (.066, .020, .046), (.074, -.012, .014)], [.010, .012, .012, .011], sides=8, flat=.5)


def pot_plant(m, x, y, z, r, pot, seed, leaves=17):
    """Leaves on long stalks, arching out of a glazed pot in its saucer."""
    choose = random.Random(seed)
    with m.moved(on(x, y, z)):
        m.turned("gloss", toned(pot, .92), [(0, 0), (r * 1.15, 0), (r * 1.25, .010), (r * 1.18, .010), (r * 1.10, .004)], sides=30)
        m.turned("gloss", pot, [(r * .80, .004), (r * .98, r * .95), (r * 1.04, r * .97), (r * 1.04, r * 1.12), (r * .94, r * 1.12), (r * .92, r)], sides=32)
        m.turned("matte", "#4b382c", [(0, r * 1.0), (r * .93, r * 1.0)], sides=24)
        for i in range(leaves):
            a, out = i * 2.4 + choose.uniform(-.3, .3), r * (.55 + 1.5 * (i / leaves) ** .6)
            side = Vector((-math.sin(a), math.cos(a), 0))
            top, wide, rows = r * (2.05 - .75 * (i / leaves)) - choose.uniform(0, .01), r * choose.uniform(.34, .46), []
            long = out + r * .55
            for k in range(6):
                t = k / 5
                w = wide * math.sin(math.pi * min(1, .06 + .94 * t)) ** .75 * (1 - .35 * t)
                c = Vector((math.cos(a), math.sin(a), 0)) * (out * .30 + long * .72 * t) + Vector((0, 0, r + (top - r) * math.sin(math.pi * (.32 + .48 * t))))
                rows.append([(c + side * w * e + Vector((0, 0, abs(e) * w * .30)), (e * w, t * long)) for e in (-1, 0, 1)])
            green = choose.choice(["#6f9a5f", "#5c8a58", "#83a96c", "#4f7d55"])
            grid(m, "felt", green, rows, flip=True)


def wooden_rainbow(m, x, y, z, turn):
    """Arches that nest, lying as they were left: one has been taken out."""
    with m.moved(on(x, y, z), turn):
        for i, c in enumerate(("#c9604f", "#dd8f4c", "#e3b650", "#7fa877", "#5f90b0", "#8c78b0")):
            r, thick = .150 - i * .0225, .0190
            n = 22 - i * 2
            arch = [(r * math.cos(a), r * math.sin(a)) for a in (math.pi * k / n for k in range(n + 1))] + [((r - thick) * math.cos(a), (r - thick) * math.sin(a)) for a in (math.pi * k / n for k in range(n, -1, -1))]
            off = (.19, .05) if i == 4 else (0, 0)
            m.cut("painted", c, arch, .055, (*off, 0), (0, 0, .7 if i == 4 else 0), soft=.003, smooth=False)


def books(m, x, y, z, turn, lot):
    """A pile, each a little askew."""
    from furniture import book
    for i, (w, d, h, cover, title) in enumerate(lot):
        with m.moved(on(x + pick.uniform(-.008, .008), y + pick.uniform(-.008, .008), z), turn + pick.uniform(-.16, .16)):
            book(m, w, d, h, cover, "")
            if title and i == len(lot) - 1:
                m.box("matte", toned(cover, 1.25, .2), (w - .030, d - .030, .0002), (0, .004, h), 0)
                m.text("matte", "#fbf1dc", title, .019, (0, .022, h + .0010), wide=w * .72)
                m.flat("matte", "#f0cf7e", ring(.022, 1, 26), (0, -.036, h + .0010))
        z += h


def yarn_basket(m, x, y, z, r=.105):
    with m.moved(on(x, y, z)):
        for i in range(7):
            q = r * (.86 + .14 * math.sin(math.pi * (i + 1) / 9))
            m.hose("cloth", "#c9a878" if i != 4 else "#8a6f4c", [(q * math.cos(a), q * math.sin(a), .008 + i * .012) for a in (k * math.pi / 14 for k in range(28))], .0075, sides=6, closed=True)
        m.turned("cloth", "#7d6548", [(0, .040), (r * .9, .040)], sides=24)
        for i, (c, a, q) in enumerate((("#c46d55", .4, .5), ("#e3b650", 2.4, .5), ("#6f96a0", 4.5, .5), ("#ede2cd", 0, .0))):
            ball, cx, cy, cz = .043, q * r * math.cos(a), q * r * math.sin(a), .066 + .022 * (i == 3)
            m.pebble("felt", toned(c, .94), (ball * 1.96, ball * 1.96, ball * 1.96), (cx, cy, cz - ball * .98), square=0, cuts=4)
            for wind in range(2):                                       # wound this way and that
                lean, line = wind * 1.05 + i, []
                for k in range(44):
                    t = k / 43
                    b, off = t * 2 * math.pi * 4, (t - .5) * 1.25
                    p = Vector((math.cos(b) * math.cos(off), math.sin(b) * math.cos(off), math.sin(off))) * ball
                    line.append(Vector((cx, cy, cz)) + Vector((p.x * math.cos(lean) - p.z * math.sin(lean), p.y, p.x * math.sin(lean) + p.z * math.cos(lean))))
                m.hose("cloth", c, line, .0040, sides=3)


def everything():
    seat()
    shelf()


def seat():
    m = plan("Window seat")
    x0, x1, front, back = -1.3, 9.6, 6.345, 7.02
    # The box it is built on, a moulding along its front, and past the cushions a deep window sill.
    m.box("painted", "#ebe6da", (x1 - x0, back - front + .7, .078), on((x0 + x1) / 2, (front + back + .7) / 2), .003)
    m.boards("planks", "#fff0dc", (x1 - x0, .56, .045), on((x0 + x1) / 2, back + .305, .078), .008)
    cloths = [("felt", "#8aa6ab", None, "#587882"), ("felt", "#ffffff", ["#efe8d9", "#efe8d9", "#efe8d9", "#9db4ba", "#efe8d9"], "#6f8d94")]
    long, gap, n = 1.50, .012, 7
    for i in range(n):
        a = -.98 + i * (long + gap)
        material, colour, stripes, piping = cloths[i % 2]
        buttons = [(a + long * f, (front + back) / 2 + .02 + e) for f in (.2, .5, .8) for e in (-.12, .12)]
        pad(m, a, front + .040, a + long, back - .006, .096, .058, material, colour, piping, stripes, buttons, nx=45)
    for x, y, size, turn, material, colour, piping, stripes in (
            (.42, 6.76, .34, .35, "knit", "#d9a44e", "#b9833a", None), (.16, 6.72, .30, -.5, "felt", "#ffffff", "#c46d55", ["#f0e6d4", "#d98f78"]),
            (3.02, 6.74, .33, .2, "felt", "#c8765f", "#9d5443", None), (5.02, 6.73, .30, .62, "felt", "#f0e6d4", "#7d989e", None),
            (5.32, 6.78, .35, -.25, "knit", "#7f9f97", "#587a73", None), (7.62, 6.74, .33, .5, "felt", "#d9b05c", "#b18837", None)):
        pillow(m, x, y, .134, size, turn, material, colour, piping, stripes=stripes)
    throw(m, 1.62, 6.72, .139, .40, .33, .22)
    throw(m, 6.62, 6.76, .139, .36, .30, -.35)
    open_book(m, 2.42, 6.68, .143, -.38)
    bear(m, 3.62, 6.70, .134, -.75)
    bear(m, 8.05, 6.66, .134, .5, "#a9a39a", "#e6e0d5", "#c46d55")
    books(m, 4.28, 6.72, .138, .4, [(.22, .17, .022, "#c46a55", ""), (.20, .16, .018, "#5d8f7f", ""), (.19, .15, .024, "#4f7f92", "BIG BUS")])
    for x, r, pot, seed in ((.72, .060, "#d8876a", 4), (2.66, .075, "#eee6d6", 9), (4.62, .062, "#7fa3a6", 5), (6.12, .078, "#d8876a", 7), (8.3, .070, "#eee6d6", 8)):
        pot_plant(m, x, 7.26, .123, r, pot, seed)


def shelf():
    """Seen from above: its top, what has been put down there, and the wall's own thickness past it."""
    m = plan("Low shelf")
    a, b, y0, y1, top = 8.248, 8.78, -.1, 6.36, .080
    m.box("painted", "#ebe6da", (.90, y1 - y0, top - .022), on(a + .45, (y0 + y1) / 2), .002)
    n = 4
    for i in range(n):                                                  # four shelves end to end, painted, a shadow between
        long = (y1 - y0) / n
        with m.moved(on((a + b) / 2, y0 + (i + .5) * long, top - .022), math.pi / 2):
            m.box("painted", "#a3b8ae", (long - .005, b - a, .022), soft=.004, steps=2)
    m.box("painted", "#f4efe4", (.030, y1 - y0, .035), on(b + .015, (y0 + y1) / 2, top - .010), .005, steps=2)
    m.box("wall", "#b9c8ba", (.85, y1 - y0, .060), on(b + .455, (y0 + y1) / 2, .015), 0)
    pot_plant(m, 8.50, .22, top, .070, "#eee6d6", 20)
    books(m, 8.45, .66, top, 1.3, [(.24, .19, .024, "#6d5f9a", ""), (.22, .18, .020, "#d08a4a", ""), (.21, .17, .022, "#5d8f7f", "TEN HENS")])
    wooden_rainbow(m, 8.50, 1.20, top, 1.05)
    blocks(m, ((8.40, 1.62, .4, "#dba23a", "K"), (8.52, 1.70, -.3, "#c95f4c", "3")), top)
    pot_plant(m, 8.48, 2.02, top, .072, "#d8876a", 21)
    yarn_basket(m, 8.46, 2.42, top)
    crayons(m, 8.42, 2.76, top, 5)
    books(m, 8.45, 3.08, top, 1.9, [(.23, .18, .022, "#4f7f92", ""), (.20, .16, .026, "#c46a55", "OH, OWL!")])
    pot_plant(m, 8.50, 3.46, top, .062, "#eee6d6", 23)
    throw(m, 8.48, 3.86, top, .30, .24, 1.45)
    bear(m, 8.47, 4.32, top, 2.2, "#c9a27a", "#f0e2c8", "#8c78b0")
    blocks(m, ((8.40, 4.72, .3, "#c95f4c", "R"), (8.50, 4.78, -.2, "#4f86a8", "M"), (8.44, 4.88, .6, "#6f9a72", "8")), top)
    pot_plant(m, 8.50, 5.18, top, .076, "#7fa3a6", 27)
    books(m, 8.44, 5.54, top, .2, [(.22, .17, .024, "#d9a44e", ""), (.20, .16, .020, "#7d6fa8", "MOLE")])
    yarn_basket(m, 8.46, 5.92, top, .095)


def blocks(m, lot, z):
    for x, y, turn, c, word in lot:
        with m.moved(on(x, y, z), turn):
            m.box("timber", "#f1dcb8", (.062, .062, .062), soft=.005, steps=2)
            m.box("satin", c, (.052, .052, .0010), (0, 0, .0616), 0)
            m.box("timber", "#f7e8cc", (.043, .043, .0010), (0, 0, .0621), 0)
            m.text("satin", c, word, .030, (0, 0, .0640), (0, 0, m.view - turn - math.pi / 2))


def crayons(m, x, y, z, n):
    """Tipped out, and left."""
    from edges import crayon
    for i in range(n):
        with m.moved(on(x + pick.uniform(-.05, .09), y + (i - n / 2) * .032, z), pick.uniform(-.5, .5) + math.pi * pick.randrange(2)):
            crayon(m, .105, .016, .016)
