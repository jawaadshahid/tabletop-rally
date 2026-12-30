"""What moves in the Bedroom and has a model: each is made about its own middle, and the game puts it where it is
(src/bedroom/bedroom-render.ts). Along x is the way each points: the door from its hinge, a can along its
length. The sleeper is sleeper_body.py's."""
import math
import random

import bmesh
from mathutils import Matrix, Vector

import making
from making import FRONT, U, Maker, linear, ring, toned
from pieces import PINE, data, grid, sculpt, wrapped


def door(m):
    """The wardrobe's right-hand door: white, with a pine knob, and inside it a hook with a dressing gown's belt. Its hinge is at x = 0 and it lies to the left of that."""
    wide, tall, t, foot = .47, 1.76, .018, .1
    m.box("painted", "#f1ede4", (wide - .006, t, tall), (-wide / 2, 0, foot), .004, steps=2)
    m.box("painted", "#e6e1d6", (wide - .09, .003, tall - .17), (-wide / 2, -t / 2 - .001, foot + .08), .001)
    m.turned("timber", PINE, [(.008, 0), (.008, .012), (.017, .018), (.018, .026), (.012, .032), (0, .034)], (-wide + .05, -t / 2, .95), FRONT, sides=18)
    m.box("alloy", "#b9bdc4", (.014, .004, .1), (-.012, -t / 2 - .001, foot + .2), .001)
    m.box("alloy", "#b9bdc4", (.014, .004, .1), (-.012, -t / 2 - .001, foot + tall - .3), .001)


def ball_shell(m):
    """The hamster's ball: clear plastic in two halves with a lid, and slots to breathe through. The game makes it see-through."""
    r, n = .075, 28
    rows = [[((r * math.sin(a) * math.cos(b), r * math.sin(a) * math.sin(b), r * math.cos(a)), (b * r, a * r)) for b in (k * 2 * math.pi / n for k in range(n + 1))] for a in (i * math.pi / 16 for i in range(17))]
    grid(m, "glass", "#bfe6f0", rows)
    m.hose("plastic", "#4fa7c9", [(r * 1.004 * math.cos(a), r * 1.004 * math.sin(a), 0) for a in (k * math.pi / 16 for k in range(32))], .004, sides=6, closed=True)
    for z in (-1, 1):
        m.turned("plastic", "#4fa7c9", [(0, 0), (.024, 0), (.022, .004), (0, .005)], (0, 0, z * r * 1.0 - (.005 if z > 0 else 0)), (0, 0 if z > 0 else math.pi, 0), sides=16)
    for a in range(6):
        for z in (-.4, .4):
            b = a * math.pi / 3 + (.5 if z > 0 else 0)
            q = math.sqrt(1 - z * z) * r * 1.003
            m.box("plastic", "#4fa7c9", (.004, .02, .006), (q * math.cos(b), q * math.sin(b), z * r - .003), .001, turn=(0, 0, b))


def hamster(m):
    """Golden, with a white belly, running: its nose along x, its feet at the bottom of the ball."""
    gold, pale = "#d8a05c", "#f3e7d3"
    paint = lambda p: pale if p.z < -.045 or (p.x > .028 and p.z < -.02) else gold
    sculpt(m, "hair", [((-.008, 0, -.032), (.04, .03, .03)), ((.03, 0, -.022), (.024, .022, .021)), ((.048, 0, -.026), (.012, .012, .011))], fine=.0035, colour="#ffffff", smooth=3, faces=1500, paint=paint)
    for y in (-1, 1):
        m.turned("skin", "#e0a79a", [(0, 0), (.009, .001), (.008, .004), (0, .003)], (.026, y * .016, -.004), (y * -.5, -.4, 0), sides=10)
        m.pebble("gloss", "#120d0b", (.0052, .0052, .0052), (.043, y * .011, -.017), square=0, cuts=2)
        for x in (-.028, .022):
            m.pebble("skin", "#e9b9ae", (.012, .008, .006), (x, y * .018, -.064), square=0, cuts=2)
    m.pebble("skin", "#e58f8a", (.005, .006, .004), (.0595, 0, -.026), square=0, cuts=2)


def can(m):
    """An empty energy drink can, on its side: it lies along x, and cars knock it about."""
    r, long = .031, .12
    m.turned("alloy", "#c9cdd3", [(0, 0), (r * .8, 0), (r, .008), (r, long - .012), (r * .84, long - .002), (r * .8, long), (0, long - .004)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=24)
    m.turned("alloy", "#1c1e22", [(r + .0003, long * .1), (r + .0003, long * .86)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=24)
    for t in (.22, .74):
        m.turned("alloy", "#b7d334", [(r + .0006, 0), (r + .0006, long * .06)], (-long / 2 + long * t, 0, r), (0, math.pi / 2, 0), sides=24)


# What else is loose on the floor. Each lies about its own middle, on the floor, as long along x as the layout says it is.
def tennis_ball(m):
    r = .033
    wrapped(m, "felt", "#cfe04a", (0, 0, r), (r, r, r), n=12)
    m.hose("matte", "#f4f2ec", [(r * 1.01 * math.cos(a) * math.cos(.5 * math.sin(2 * a)), r * 1.01 * math.sin(a) * math.cos(.5 * math.sin(2 * a)), r + r * 1.01 * math.sin(.5 * math.sin(2 * a)) * 1.2) for a in (k * math.pi / 16 for k in range(32))], .0013, sides=4, closed=True)


def paper_cup(m):
    """On its side, a coffee shop's: a sleeve round it and the lid still on."""
    r, long = .037, .095
    m.turned("card", "#f4f2ec", [(0, 0), (r * .72, 0), (r, long * .9), (0, long * .9)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=18)
    m.turned("card", "#b98f63", [(r * .8 + .0006, long * .3), (r * .93 + .0006, long * .7)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=18)
    m.turned("plastic", "#23252b", [(r * 1.04, long * .9), (r * 1.04, long * .95), (r * .8, long), (0, long)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=18)


def foam_die(m):
    size = .07
    m.box("felt", "#e2574c", (size, size, size), (0, 0, 0), .008, steps=3)
    for face, n in (((0, 0, 1), 5), ((1, 0, 0), 3), ((0, -1, 0), 6), ((-1, 0, 0), 4), ((0, 1, 0), 1)):
        for px, py in [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0), (-1, 0), (1, 0)][:n] if n != 3 else [(-1, -1), (0, 0), (1, 1)]:
            u, v = px * size * .26, py * size * .26
            at = (u, v, size + .0004) if face[2] else (face[0] * (size / 2 + .0004), u * (1 if face[0] > 0 else -1), size / 2 + v) if face[0] else (u, face[1] * (size / 2 + .0004), size / 2 + v)
            turn = (0, 0, 0) if face[2] else (0, math.pi / 2 * face[0], 0) if face[0] else (-math.pi / 2 * face[1], 0, 0)
            m.turned("matte", "#f6f3ea", [(0, 0), (.0065, 0)], at, turn, sides=10)


def tape_roll(m):
    """Parcel tape, most of it used: flat on the floor."""
    m.turned("gloss", "#b98a52", [(.03, 0), (.045, 0), (.045, .034), (.03, .034), (.03, 0)], sides=24)
    m.turned("card", "#d9c9a8", [(.0296, 0), (.0296, .034)], sides=24)
    m.box("gloss", "#b98a52", (.03, .034, .0006), (.052, .012, .017), 0, turn=(math.pi / 2, 0, .9))


def rubber_duck(m):
    wrapped(m, "gloss", "#f2cf3a", (-.006, 0, .026), (.036, .03, .026), n=12)
    wrapped(m, "gloss", "#f2cf3a", (.018, 0, .052), (.02, .019, .019), n=10)
    m.pebble("gloss", "#e8793f", (.018, .016, .007), (.036, 0, .046), square=.2, cuts=2)
    wrapped(m, "gloss", "#f2cf3a", (-.04, 0, .036), (.012, .014, .012), n=6)
    for y in (-1, 1):
        m.pebble("gloss", "#17191c", (.004, .004, .004), (.03, y * .011, .056), square=0, cuts=1)
        wrapped(m, "gloss", "#eec22e", (-.008, y * .026, .028), (.022, .008, .014), n=6)


def sock_ball(m):
    wrapped(m, "knit", "#5f6b7a", (0, 0, .03), (.042, .037, .03), square=.15, n=11)
    m.hose("knit", "#c7533f", [(.026 * math.cos(a), .022 * math.sin(a), .054 + .004 * math.sin(a * 2)) for a in (k * math.pi / 6 for k in range(12))], .007, sides=6, closed=True)
    m.hose("knit", "#f1ede2", [(.03 * math.cos(a), .026 * math.sin(a), .046) for a in (k * math.pi / 6 for k in range(12))], .0035, sides=4, closed=True)


def pen_pot(m):
    """Knocked over, and two pens half out of it."""
    r, long = .035, .1
    m.turned("alloy", "#3f8f8a", [(0, 0), (r, 0), (r, long), (r * .94, long), (r * .94, .004), (0, .004)], (-long / 2, 0, r), (0, math.pi / 2, 0), sides=18)
    for i, (y, z, colour) in enumerate(((-.01, .012, "#e2574c"), (.008, .01, "#2b426b"), (0, .024, "#e3c15a"))):
        m.rod("satin", colour, (-.02, y, z), (.05 + .012 * i, y * 1.4, z * .8), .0045, 6)


def blaster_head(m):
    """A foam-dart blaster made to stand on a tripod and fire by itself: orange and grey, with a drum of darts on top, two barrels and a
    lamp that lights as it winds up. Its pivot is at the middle and it points along x."""
    m.box("plastic", "#e8703a", (.2, .062, .07), (.0, 0, -.02), .012, steps=3)
    m.box("plastic", "#3b4049", (.12, .068, .03), (-.02, 0, -.034), .008, steps=2)
    m.box("plastic", "#f1ede2", (.09, .0635, .016), (.035, 0, .012), .004, steps=2)
    for y in (-.017, .017):
        m.turned("plastic", "#3b4049", [(.0, 0), (.0135, 0), (.0135, .075), (.016, .079), (.016, .092), (.0095, .093), (.0095, .06), (0, .06)], (.077, y, .012), (0, math.pi / 2, 0), sides=16)
    m.turned("plastic", "#3b4049", [(0, 0), (.05, 0), (.054, .006), (.054, .036), (.05, .042), (0, .042)], (-.03, 0, .048), sides=28)          # the drum
    for k in range(12):
        a = k * math.pi / 6
        at = (-.03 + .04 * math.cos(a), .04 * math.sin(a), .088)
        m.turned("matte", "#2f7fd0", [(0, .0), (.0072, 0), (.0072, .012), (0, .012)], at, sides=10)
        m.turned("matte", "#e8703a", [(0, .012), (.0074, .012), (.0062, .018), (0, .02)], at, sides=10)
    m.turned("alloy", "#c9cdd3", [(0, .042), (.012, .042), (.01, .05), (0, .051)], (-.03, 0, .048), sides=14)
    m.box("plastic", "#e8703a", (.035, .026, .075), (-.075, 0, -.08), .008, steps=2, turn=(0, .3, 0))
    m.box("matte", "#17191c", (.05, .0636, .003), (-.045, 0, .002), 0)
    for k in range(3):                                                                          # vents down its sides
        m.box("matte", "#17191c", (.006, .0645, .022), (.02 + k * .016, 0, -.012), .001)


def foam_dart(m):
    """Blue foam with an orange tip, its middle at the middle, pointing along x."""
    m.turned("matte", "#2f7fd0", [(0, 0), (.0075, 0), (.0075, .058), (0, .058)], (-.036, 0, 0), (0, math.pi / 2, 0), sides=14)
    m.turned("matte", "#1d4f86", [(0, -.0003), (.0035, -.0003)], (-.036, 0, 0), (0, math.pi / 2, 0), sides=10)
    m.turned("satin", "#e8703a", [(.0078, .058), (.0082, .062), (.0078, .069), (.005, .0735), (0, .0745)], (-.036, 0, 0), (0, math.pi / 2, 0), sides=14)


def fan(m):
    """What turns in one of the computer's three fans: seven curved blades on a hub. It faces along x."""
    m.turned("plastic", "#2b2f37", [(0, 0), (.014, 0), (.013, .005), (0, .007)], (0, 0, 0), (0, math.pi / 2, 0), sides=18)
    m.turned("satin", "#ffb072", [(0, .0072), (.0075, .0072)], (0, 0, 0), (0, math.pi / 2, 0), sides=14)
    for k in range(9):
        a = k * 2 * math.pi / 9
        with m.moved(roll=a):
            m.box("plastic", "#8f9bab", (.0014, .0185, .027), (.003, 0, .0125), .0004, turn=(0, 0, .6))


COVERS = [("#c7533f", "#f3e3c0"), ("#2b426b", "#e3c15a"), ("#3f8f8a", "#f6f1e4"), ("#1f2126", "#e8793f"), ("#d9a441", "#2b2f3a"), ("#8a7fb5", "#f3e9d8"), ("#3d5a3a", "#d9c98f"), ("#e6dfcf", "#b23a2e"), ("#7a2636", "#e9c9b0"), ("#3fa7d6", "#fdf6e3"), ("#b9543a", "#fbe7c8")]


def book(m, w, d, thick, z, k, turn, pick, hard=False):
    """A book lying flat, its spine along the front: creased at the spine, its pages a little in from its boards, and something printed on its cover."""
    cover, ink = COVERS[k % len(COVERS)]
    board, lip = (.0022, .003) if hard else (.0009, .0008)
    with m.moved((0, 0, z), turn):
        m.box("pages", toned("#efe6d2", pick.uniform(.93, 1.02)), (w - lip * 2, d - lip, thick - board * 2), (0, lip / 2, board), .0006)
        for i in range(1, 4):                                                                # its leaves
            m.box("pages", "#d3c7ad", (w - lip * 2 + .0004, d - lip + .0004, .0004), (0, lip / 2, board + (thick - board * 2) * i / 4), 0)
        for up in (0, thick - board):
            m.box("card", cover, (w, d, board), (0, 0, up), .0004)
        m.box("card", toned(cover, .9), (w, .0022, thick), (0, -d / 2 + .0002, 0), .0010, steps=2)
        for x in (-.36, .36):
            m.box("card", ink, (.004, .0004, thick * .8), (w * x, -d / 2 - .0010, thick * .1), 0)
        m.box("card", ink, (w * .5, .0004, thick * .28), (0, -d / 2 - .0010, thick * .36), 0)
        m.box("card", toned(cover, .86), (w, .0012, .0003), (0, -d / 2 + .010, thick), 0)      # the crease it opens at
        t, kind = thick + .0002, k % 5
        flat = lambda colour, x, y, sx, sy, up=0.0: m.box("card", colour, (w * sx, d * sy, .0003), (w * x, d * y, t + up), 0)
        # Upright as you hold it, the cover's top is towards +x.
        flat(ink, .30, .02, .10, .70)
        flat(ink, .17, .02, .05, .44)
        if kind == 0:
            for r, c in ((.36, ink), (.27, cover), (.18, ink)):
                m.turned("card", c, [(0, .0003), (d * r, .0003), (d * r, 0)], (-w * .14, d * .02, t + .0003 * (.36 - r) * 10), sides=26)
        elif kind == 1:
            for i in range(5):
                flat(ink if i % 2 else toned(cover, 1.35), -.36 + i * .085, .02, .06, .78 - i * .11)
        elif kind == 2:
            for i in range(4):
                bm = bmesh.new()
                high, wide = w * (.16 + .07 * i), d * .2
                y = d * (-.30 + .2 * i)
                bm.faces.new([bm.verts.new(p) for p in ((-w * .40, y - wide / 2, .0003 + .0001 * i), (-w * .40, y + wide / 2, .0003 + .0001 * i), (-w * .40 + high, y, .0003 + .0001 * i))][::-1])
                m.add(bm, "card", ink if i % 2 else toned(cover, .7), (0, 0, t))
        elif kind == 3:
            flat(toned(ink, .95), -.17, .02, .42, .72)
            m.turned("card", cover, [(0, .0003), (d * .2, .0003), (d * .2, 0)], (-w * .10, d * .08, t + .0004), sides=24)
            flat(cover, -.30, .02, .10, .72, .0004)
        else:
            for i in range(3):
                for j in range(3):
                    flat(ink if (i + j) % 2 else toned(cover, 1.25), -.33 + i * .13, -.22 + j * .24, .11, .2)


def books(m, w, d, h, k):
    """A pile of a few, none square on the next, or one by itself. It fills w by d by h, which is what a car feels."""
    pick, n = random.Random(k * 7 + 3), max(1, round(h / .021))
    share = [pick.uniform(.75, 1.25) for _ in range(n)]
    z = 0.0
    for i in range(n):
        thick, small = h * share[i] / sum(share), 1 - .07 * i
        turn = 0 if not i else pick.uniform(-.13, .13)
        book(m, w * small * (.90 if i else .97), d * small * (.90 if i else .97), thick - .0004, z, k * 3 + i * 4, turn, pick, hard=pick.random() < .4)
        z += thick


def everything():
    made = {}
    def thing(name, make, *more):
        made[name] = Maker(name, "")
        make(made[name], *more)
    thing("Wardrobe door", door)
    thing("Ball shell", ball_shell)
    thing("Hamster", hamster)
    thing("Can", can)
    thing("Blaster head", blaster_head)
    thing("Foam dart", foam_dart)
    thing("Fan", fan)
    thing("Tennis ball", tennis_ball)
    thing("Paper cup", paper_cup)
    thing("Foam die", foam_die)
    thing("Tape roll", tape_roll)
    thing("Rubber duck", rubber_duck)
    thing("Sock ball", sock_ball)
    thing("Pen pot", pen_pot)
    for s in data["track"]["loose"]:                                # each pile of books is one of its own
        if s["name"].startswith("Books."):
            thing(s["name"].replace(".", "_"), books, 2 * s["halfX"] * U, 2 * s["halfY"] * U, s["top"] * U, int(s["name"].split(".")[1]))
    return made
