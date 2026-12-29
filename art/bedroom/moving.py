"""What moves in the Bedroom and has a model: each is made about its own middle, and the game puts it where it is
(src/bedroom/bedroom-render.ts). Along x is the way each points: the sleeper's head and shoulders towards their feet, an arm from its
joint to the next, the door from its hinge, a can along its length."""
import math
import random

import bmesh
from mathutils import Matrix, Vector

import making
from making import FRONT, U, Maker, linear, ring, toned
from pieces import PINE, grid, sculpt, wrapped

SKIN, HAIR, SHIRT = "#e3b08e", "#4a3226", "#d8d4cb"
LIMB = 100 * U                                           # how long an arm's two parts are made: the game stretches each to fit


def door(m):
    """The wardrobe's right-hand door: white, with a pine knob, and inside it a hook with a dressing gown's belt. Its hinge is at x = 0 and it lies to the left of that."""
    wide, tall, t, foot = .47, 1.76, .018, .1
    m.box("painted", "#f1ede4", (wide - .006, t, tall), (-wide / 2, 0, foot), .004, steps=2)
    m.box("painted", "#e6e1d6", (wide - .09, .003, tall - .17), (-wide / 2, -t / 2 - .001, foot + .08), .001)
    m.turned("timber", PINE, [(.008, 0), (.008, .012), (.017, .018), (.018, .026), (.012, .032), (0, .034)], (-wide + .05, -t / 2, .95), FRONT, sides=18)
    m.box("alloy", "#b9bdc4", (.014, .004, .1), (-.012, -t / 2 - .001, foot + .2), .001)
    m.box("alloy", "#b9bdc4", (.014, .004, .1), (-.012, -t / 2 - .001, foot + tall - .3), .001)


def head(m):
    """Fast asleep on their back: hair every way on the pillow, eyes shut, mouth a little open. They lie along x, the top of their head at the low end."""
    pick = random.Random(4)
    wrapped(m, "skin", SKIN, (0, 0, .092), (.1, .078, .09), n=16)                                   # the skull
    wrapped(m, "skin", SKIN, (.062, 0, .084), (.058, .062, .074), n=14)                             # jaw and chin
    for y in (-1, 1):                                                                               # cheeks, a little flushed
        wrapped(m, "skin", toned("#e9a98c", 1.0), (.04, y * .04, .13), (.03, .026, .03), n=8)
        wrapped(m, "skin", toned(SKIN, .94), (.012, y * .079, .09), (.024, .009, .03), n=8)        # ears
        m.hose("skin", toned(SKIN, .84), [(.004 + .012 * math.cos(a), y * .0845, .09 + .016 * math.sin(a)) for a in (k * math.pi / 5 for k in range(7))], .003, sides=4)
    m.hose("skin", toned(SKIN, 1.03), [(-.004, 0, .176), (.02, 0, .186), (.04, 0, .192), (.05, 0, .184)], [.009, .01, .013, .009], sides=8)     # the nose
    # Shut eyes: the lid, its lashes down, and a brow over each.
    for y in (-1, 1):
        wrapped(m, "skin", toned(SKIN, .96), (.008, y * .034, .162), (.014, .019, .012), n=8)
        arc = [Vector((.014 + .004 * math.cos(a) ** 2, y * (.034 + .017 * math.cos(a)), .1725 - .005 * math.cos(a) ** 2)) for a in (k * math.pi / 8 for k in range(9))]
        m.hose("matte", "#3a2a22", arc, .0016, sides=4)
        m.hose("hair", toned(HAIR, 1.1), [Vector((-.012, y * .016, .176)), Vector((-.017, y * .034, .178)), Vector((-.012, y * .052, .171))], [.003, .0045, .002], sides=5, flat=.5)
    m.pebble("skin", "#b9635a", (.012, .024, .006), (.071, 0, .153), square=.1, cuts=2)             # the mouth, open a little
    m.pebble("matte", "#5a2a28", (.006, .014, .003), (.071, 0, .157), square=.1, cuts=2)
    m.hose("skin", SKIN, [(.085, 0, .072), (.12, 0, .062), (.15, 0, .054)], [.044, .041, .044], sides=12)  # the neck, on into the T-shirt
    # Hair: a thick cap, and over it tufts that go every way: out over the pillow, and a fringe down the forehead.
    wrapped(m, "hair", toned(HAIR, .92), (-.036, 0, .084), (.098, .09, .088), n=14)
    def tuft(root, tip, bend, thick, shade):
        a, b = Vector(root), Vector(tip)
        mid = (a + b) / 2 + Vector(bend)
        line = making.curved([a, mid, b], 4)
        m.hose("hair", toned(HAIR, shade), line, [thick * (1 - .8 * (i / (len(line) - 1)) ** 1.6) for i in range(len(line))], sides=5, flat=.42)
    for i in range(44):                                                                             # from the crown outwards
        a = math.pi * (.42 + 1.16 * i / 43) + pick.uniform(-.08, .08)
        long = pick.uniform(.05, .11)
        start = (-.04 + .07 * math.cos(a), .078 * math.sin(a), pick.uniform(.07, .15))
        end = (-.05 + (.1 + long) * math.cos(a) + pick.uniform(-.02, .02), (.09 + long * .7) * math.sin(a) + pick.uniform(-.02, .02), pick.uniform(.006, .03))
        tuft(start, end, (0, 0, pick.uniform(.01, .04)), pick.uniform(.009, .014), pick.uniform(.82, 1.25))
    for i in range(16):                                                                             # over the top of the head
        y = -.07 + .14 * i / 15 + pick.uniform(-.006, .006)
        tuft((-.09 + pick.uniform(-.01, .01), y * .8, .13), (-.03 + pick.uniform(-.012, .012), y + pick.uniform(-.02, .02), .176 - abs(y) * .5), (0, pick.uniform(-.012, .012), .022), pick.uniform(.01, .014), pick.uniform(.85, 1.3))
    for i in range(9):                                                                              # the fringe
        y = -.052 + .104 * i / 8
        tuft((-.05, y, .168 - abs(y) * .3), (-.012 + pick.uniform(-.008, .01), y + pick.uniform(-.014, .014), .181 - abs(y) * .45), (0, 0, .008), pick.uniform(.008, .011), pick.uniform(.9, 1.3))


def shoulders(m):
    """What shows of them above the duvet: a T-shirt's neck and shoulders. The base of their neck is at the middle, and they lie along x."""
    blobs = [((.14, 0, .1), (.17, .185, .1)), ((.03, .15, .085), (.075, .07, .068)), ((.03, -.15, .085), (.075, .07, .068)), ((.1, .2, .07), (.09, .055, .055)), ((.1, -.2, .07), (.09, .055, .055)), ((.27, 0, .1), (.12, .17, .1))]
    sculpt(m, "knit", blobs, fine=.009, colour=SHIRT, smooth=5, faces=2600, tile=.09)
    m.hose("knit", toned(SHIRT, .86), [(-.012 + .012 * math.cos(a), .062 * math.sin(a), .1 + .06 * math.cos(a)) for a in (k * math.pi / 8 for k in range(16))], .008, sides=6, closed=True)
    m.rod("skin", SKIN, (-.05, 0, .085), (.02, 0, .095), .048, 12)


def limb(m, material, colour, thick, thin):
    """Part of an arm, from its joint at the middle along x."""
    n = 8
    m.hose(material, colour, [(LIMB * i / n, 0, 0) for i in range(n + 1)], [thick + (thin - thick) * i / n for i in range(n + 1)], sides=12, flat=.92)
    wrapped(m, material, colour, (0, 0, 0), (thick, thick, thick * .92), n=7)


def hand(m):
    """Open, palm down, fingers together and thumb out: the palm is at the middle and the fingers lie along x."""
    blobs = [((0, 0, .008), (.045, .038, .014)), ((-.03, 0, .01), (.03, .028, .016))]
    for i, (y, long) in enumerate(((-.027, .05), (-.009, .06), (.009, .057), (.026, .045))):
        blobs.append(((.04 + long / 2, y, .008), (long / 2 + .008, .0095, .009)))
    blobs.append(((.0, .045, .008), (.03, .011, .01), (0, 0, .9)))
    sculpt(m, "skin", blobs, fine=.0045, colour=SKIN, smooth=3, faces=1400)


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


def everything():
    made = {}
    def thing(name, make, *more):
        made[name] = Maker(name, "")
        make(made[name], *more)
    thing("Wardrobe door", door)
    thing("Sleeper head", head)
    thing("Sleeper shoulders", shoulders)
    thing("Sleeper upper arm", limb, "knit", SHIRT, .052, .046)
    thing("Sleeper forearm", limb, "skin", SKIN, .042, .031)
    thing("Sleeper hand", hand)
    thing("Ball shell", ball_shell)
    thing("Hamster", hamster)
    thing("Can", can)
    thing("Tennis ball", tennis_ball)
    thing("Paper cup", paper_cup)
    thing("Foam die", foam_die)
    thing("Tape roll", tape_roll)
    thing("Rubber duck", rubber_duck)
    thing("Sock ball", sock_ball)
    thing("Pen pot", pen_pot)
    return made
