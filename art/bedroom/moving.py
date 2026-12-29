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

SKIN, HAIR, SHIRT = "#d9a382", "#4a3226", "#b9b7b2"
LIMB = 100 * U                                           # how long an arm's two parts are made: the game stretches each to fit


def door(m):
    """The wardrobe's right-hand door: white, with a pine knob, and inside it a hook with a dressing gown's belt. Its hinge is at x = 0 and it lies to the left of that."""
    wide, tall, t, foot = .47, 1.76, .018, .1
    m.box("painted", "#f1ede4", (wide - .006, t, tall), (-wide / 2, 0, foot), .004, steps=2)
    m.box("painted", "#e6e1d6", (wide - .09, .003, tall - .17), (-wide / 2, -t / 2 - .001, foot + .08), .001)
    m.turned("timber", PINE, [(.008, 0), (.008, .012), (.017, .018), (.018, .026), (.012, .032), (0, .034)], (-wide + .05, -t / 2, .95), FRONT, sides=18)
    m.box("alloy", "#b9bdc4", (.014, .004, .1), (-.012, -t / 2 - .001, foot + .2), .001)
    m.box("alloy", "#b9bdc4", (.014, .004, .1), (-.012, -t / 2 - .001, foot + tall - .3), .001)


def soft(p, middle, wide):
    """How near a spot is to another: 1 there, and nothing much `wide` away."""
    return math.exp(-sum(((a - b) / wide) ** 2 for a, b in zip(p, middle)))


def blended(base, other, k):
    a, b = (([int(c[i:i + 2], 16) for i in (1, 3, 5)]) for c in (base, other))
    return "#" + "".join(f"{round(max(0, min(255, x + (y - x) * k))):02x}" for x, y in zip(a, b))


def lock(m, line, normals, wide, shade):
    """A lock of hair: flat against what it lies on, widest a third of the way along, and drawn out to a point."""
    bm, rings, n = bmesh.new(), [], len(line)
    for i, (p, up) in enumerate(zip(line, normals)):
        along = (line[min(n - 1, i + 1)] - line[max(0, i - 1)]).normalized()
        side = along.cross(up).normalized()
        up = side.cross(along)
        t = i / (n - 1)
        w = wide * (.55 + .45 * math.sin(math.pi * min(1, t * 1.5))) * (1 - t ** 2.4) + .0006
        rings.append([bm.verts.new(p + side * w * math.cos(a) + up * w * .42 * math.sin(a)) for a in (k * math.pi / 3 for k in range(6))])
    for a, b in zip(rings, rings[1:]):
        for k in range(6):
            bm.faces.new((a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k]))
    bm.normal_update()
    if sum((f.calc_center_median() - (line[0] + line[-1]) / 2).dot(f.normal) for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    m.add(bm, "hair", toned(HAIR, shade), as_drawn=True)


def bust(m):
    """All of them that shows above the duvet, in one piece: head, neck, and the shoulders and chest of an old grey T-shirt, so that
    nothing can come apart as they turn over. They lie along x on their back, face up: the middle of their head is over the middle, the
    underside of it at the foot, and their shoulders 20 cm along. Asleep: eyes shut, mouth a little open."""
    pick, sides = random.Random(4), (-1, 1)
    # Skin: one body melted together out of a skull, a jaw, a face, a neck and what it stands on.
    blobs = [((-.004, 0, .092), (.1, .077, .087)), ((.045, 0, .086), (.056, .06, .068)), ((.082, 0, .112), (.022, .028, .028)), ((-.004, 0, .15), (.032, .056, .024)),
             ((.012, 0, .168), (.018, .0085, .014)), ((.028, 0, .176), (.016, .0095, .015)), ((.041, 0, .181), (.0115, .0125, .012)),
             ((.066, 0, .15), (.012, .022, .011)), ((.0665, 0, .1572), (.0045, .0125, .005)), ((.0755, 0, .155), (.005, .011, .0055)),
             ((.2, 0, .012), (.055, .06, .055))]
    for k in range(16):                                                   # the neck, wider at its foot
        t = k / 15
        blobs.append(((.068 + .125 * t, 0, .074 - .046 * t), (.034, .0445 + .009 * t ** 2, .049 - .002 * t)))
    for y in sides:
        blobs += [((.044, y * .036, .127), (.034, .027, .031)), ((.0425, y * .0105, .174), (.0085, .0068, .0075)), ((.013, y * .0325, .1555), (.0135, .0175, .0125)),
                  ((.01, y * .0785, .084), (.0225, .0065, .03), (0, 0, y * -.18)), ((.19, y * .035, .006), (.045, .035, .03))]
    def paint(p):
        c = SKIN
        for y in sides:
            c = blended(c, "#d9796a", .26 * soft(p, (.046, y * .046, .14), .026))
            c = blended(c, "#cf7a68", .4 * soft(p, (.016, y * .086, .09), .02))
            c = blended(c, "#b98272", .35 * soft(p, (.012, y * .0325, .166), .013))      # lids
        c = blended(c, "#d9826e", .4 * soft(p, (.044, 0, .19), .012))
        lips = max(soft(p, (.0665, 0, .162), .0058), soft(p, (.0667, .0065, .161), .0052), soft(p, (.0667, -.0065, .161), .0052), soft(p, (.0757, 0, .16), .0062), soft(p, (.0757, .005, .159), .0052), soft(p, (.0757, -.005, .159), .0052))
        c = blended(c, "#c0655c", .72 * min(1, lips * 1.15))
        return blended(c, "#9c6a52", .5 * max(0, min(1, (.055 - p.z) / .07)))              # darker underneath, where the light does not get
    sculpt(m, "skin", blobs, fine=.0036, colour="#ffffff", smooth=3, faces=7200, paint=paint)
    m.pebble("matte", "#4a1f20", (.004, .0135, .003), (.0712, 0, .1585), square=.1, cuts=2)              # between the lips
    for y in sides:
        # Shut: a line of lashes that bows towards the cheek, and a brow of short hairs.
        arc = [Vector((.0215 - .0055 * u * u, y * (.0325 + .0165 * u), .1672 - .0058 * u * u - .001 * u)) for u in (k / 4 - 1 for k in range(9))]
        m.hose("matte", "#2f201a", arc, [.0006, .0011, .0014, .0015, .0015, .0015, .0014, .0012, .0006], sides=5)
        for k in range(6):
            u = k / 5 * 1.7 - .85
            a = Vector((.0215 - .0055 * u * u, y * (.0325 + .0165 * u), .1668 - .0058 * u * u))
            m.hose("matte", "#2f201a", [a, a + Vector((.0052, y * .0022 * u, -.0012))], [.0006, .0002], sides=4)
        for k in range(9):
            u = k / 8
            a = Vector((-.0145 - .0065 * math.sin(u * 2.4), y * (.0135 + .038 * u), .1735 - .011 * u * u))
            lock(m, [a, a + Vector((-.0008, y * .006, 0)), a + Vector((.0004, y * .0125, -.0016))], [Vector((0, y * .25 * u, 1))] * 3, .0026 - .0011 * u, pick.uniform(.85, 1.1))
        m.hose("skin", toned(SKIN, .8), [(.009 + .013 * math.cos(a), y * .0858, .087 + .018 * math.sin(a)) for a in (k * math.pi / 5 for k in range(8))], .0024, sides=5)
    # Hair: over the skull, in locks that grow out from the crown, lie on one another, and stick up where they have been slept on.
    middle, size = Vector((-.014, 0, .094)), Vector((.103, .085, .093))
    crown = Vector((-.72, .18, .66)).normalized()
    sculpt(m, "hair", [((-.036, 0, .09), (.087, .082, .091)), ((-.052, 0, .075), (.07, .084, .072))], fine=.006, colour=toned(HAIR, .92), smooth=3, faces=900)
    on_head = lambda d, out: middle + Vector((d.x * size.x, d.y * size.y, d.z * size.z)) * out
    def bare(d):                                                         # the face, the ears and the nape have none
        q = on_head(d, 1)
        return q.z > .02 and q.x > .006 - .14 * abs(q.y) + (.016 if q.z < .1 else 0) or q.x > .04
    made = 0
    for n in range(2600):
        if made >= 250:
            break
        turn, far = pick.uniform(0, 2 * math.pi), pick.uniform(.05, 2.5)
        a = crown.orthogonal().normalized()
        b = crown.cross(a)
        way = a * math.cos(turn) + b * math.sin(turn)
        root = crown * math.cos(far) + way * math.sin(far)
        if bare(root) or on_head(root, 1).z < .01:
            continue
        long, swirl, wild = pick.uniform(.42, .72), pick.uniform(.1, .55), pick.random() < .22
        line, ups = [], []
        for k in range(7):
            t = k / 6
            bend = turn + swirl * t
            out = a * math.cos(bend) + b * math.sin(bend)
            d = (crown * math.cos(far + long * t) + out * math.sin(far + long * t)).normalized()
            q = on_head(d, 1.0 + .045 * math.sin(math.pi * t) + (.26 * t * t if wild else .05 * t) + pick.uniform(-.004, .004))
            if q.z < .008:                                                # on the pillow it spreads out flat
                q = Vector((q.x + d.x * (.008 - q.z) * .9, q.y + d.y * (.008 - q.z) * .9, .008 + pick.uniform(0, .004)))
            line.append(q)
            ups.append((d + Vector((0, 0, .15))).normalized())
        if line[-1].x > .012 and line[-1].z > .1 and abs(line[-1].y) < .06 or line[-1].x > .024:    # not down over the eyes, or the ears
            continue
        lock(m, line, ups, pick.uniform(.0075, .0125), pick.uniform(.8, 1.42))
        made += 1
    # The T-shirt, and the ribbed band round its neck that the skin goes into.
    shirt = [((.31, 0, .012), (.17, .168, .098)), ((.222, 0, .004), (.05, .115, .068))]
    for y in sides:
        shirt += [((.21, y * .1, .008), (.05, .062, .06)), ((.225, y * .172, -.002), (.06, .046, .054)), ((.275, y * .195, -.012), (.08, .042, .048))]
    sculpt(m, "knit", shirt, fine=.008, colour=SHIRT, smooth=5, faces=3000, tile=.075)
    ring_ = []
    for k in range(22):
        a = k * 2 * math.pi / 22
        ring_.append((.1745 + .012 * math.sin(a) - .006 * math.cos(2 * a), .0625 * math.cos(a), .028 + .0575 * math.sin(a)))
    m.hose("knit", toned(SHIRT, .84), ring_, .0085, sides=8, closed=True)


def upper_arm(m):
    """From the shoulder to the elbow: a short sleeve with a hem, and the arm that comes out of it."""
    sculpt(m, "skin", [((LIMB * (.35 + .65 * k / 11), 0, 0), (.03, .0375 - .0025 * k / 11, .0355 - .0025 * k / 11)) for k in range(12)], fine=.005, colour=SKIN, smooth=3, faces=500)
    sculpt(m, "knit", [((LIMB * (-.02 + .5 * k / 9), 0, 0), (.026, .054 - .002 * k / 9, .052 - .002 * k / 9)) for k in range(10)], fine=.006, colour=SHIRT, smooth=3, faces=600, tile=.075)
    m.hose("knit", toned(SHIRT, .84), [(LIMB * .56, .05 * math.cos(a), .048 * math.sin(a)) for a in (k * math.pi / 8 for k in range(16))], .0045, sides=6, closed=True)


def forearm(m):
    """From the elbow to the wrist: fullest a third of the way down, and flatter at the wrist."""
    blobs = []
    for k in range(16):
        t = k / 15
        r = .034 + .006 * math.sin(math.pi * min(1, t * 1.6)) - .0125 * max(0, t - .3) / .7
        blobs.append(((LIMB * t, 0, 0), (.026, r, r * (.95 - .16 * t))))
    sculpt(m, "skin", blobs, fine=.0048, colour=SKIN, smooth=3, faces=900)


def hand(m):
    """Flat on whatever it came down on: palm down, fingers a little apart and the thumb out. The palm is at the middle, the fingers lie along x, and the wrist runs back into the forearm."""
    blobs = [((.004, 0, .012), (.044, .039, .015)), ((-.026, 0, .015), (.032, .031, .018)), ((-.058, 0, .02), (.028, .026, .02))]
    for y, long, out in ((-.03, .046, -.2), (-.0105, .057, -.06), (.0105, .054, .07), (.0295, .042, .2)):
        for k in range(5):
            t = k / 4
            blobs.append(((.036 + long * t, y + math.sin(out) * long * t, .0125 + .005 * math.sin(math.pi * t) - .003 * t), (.0125, .0092 - .0014 * t, .0092 - .0014 * t)))
    for k in range(5):
        t = k / 4
        blobs.append(((-.008 + .044 * t, .036 + .03 * t - .006 * t * t, .012 - .002 * t), (.0125, .0105 - .001 * t, .0095)))
    paint = lambda p: blended(blended(SKIN, "#d58a78", .35 * max(0, min(1, (p.x - .05) / .05))), "#9c6a52", .4 * max(0, min(1, (.008 - p.z) / .012)))
    sculpt(m, "skin", blobs, fine=.0034, colour="#ffffff", smooth=3, faces=2600, paint=paint)
    for y, long, out in ((-.03, .046, -.2), (-.0105, .057, -.06), (.0105, .054, .07), (.0295, .042, .2)):
        m.pebble("satin", "#eec3b4", (.0105, .0085, .003), (.036 + long * .96, y + math.sin(out) * long * .96, .0155), square=.3, turn=(0, .18, out), cuts=2)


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


def everything():
    made = {}
    def thing(name, make, *more):
        made[name] = Maker(name, "")
        make(made[name], *more)
    thing("Wardrobe door", door)
    thing("Sleeper", bust)
    thing("Sleeper upper arm", upper_arm)
    thing("Sleeper forearm", forearm)
    thing("Sleeper hand", hand)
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
    return made
