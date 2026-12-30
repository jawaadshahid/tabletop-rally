"""What moves on the Beach: the beach ball, the shore crab, the herring gull, the sandcastle's flag and a razor clam's hole. Run headless:

    python3 art/bedroom/run.py art/beach/build_beach_things.py

It writes src/assets/beach/beach-things.glb: a mesh for each part, by name, standing on its own spot and looking along x (a gull's
neck and head lie along x from their joints, so the game can stretch and turn them). They carry their colours in their corners and no
pictures, since the game lights them live (src/beach/beach-things.ts). Sizes come from beach-track.json."""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "garden")]
import build_office_art as office                                       # noqa: E402,F401
import bmesh                                                            # noqa: E402
import bpy                                                              # noqa: E402
from mathutils import Matrix, Vector                                    # noqa: E402
from beach_plan import OUT, U, hazards                                  # noqa: E402
from making import FINISHES, Maker, curved as smooth, linear            # noqa: E402

curved = lambda points, steps=4: smooth([Vector(p) for p in points], steps)
FINISHES["lit"] = dict(rough=.5)
bpy.ops.wm.read_factory_settings(use_empty=True)
things = []


def thing(name):
    m = Maker(name, None)
    things.append(m)
    return m


def paint(o, colour):
    """colour(where a corner is, in the thing's own space, which way its face looks) gives each corner its own."""
    tint = o.data.color_attributes["Tint"].data
    for poly in o.data.polygons:
        for i in poly.loop_indices:
            c = colour(o.matrix_world @ o.data.vertices[o.data.loops[i].vertex_index].co, o.matrix_world.to_3x3() @ poly.normal)
            tint[i].color = (*(linear(c) if isinstance(c, str) else c), 1)
    return o


def lump(m, colour, size, at=(0, 0, 0), turn=(0, 0, 0), fine=2):
    """An egg round `at`."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=fine, radius=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0] / 2, v.co.y * size[1] / 2, v.co.z * size[2] / 2))
    return m.add(bm, "lit", colour, at, turn)


def skin(m, colour, rings, ends=True):
    """A skin over rings of points, each as many as the others: a body, a neck, a wing."""
    bm = bmesh.new()
    made = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(made[0])
    for a, b in zip(made, made[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if ends:
        bm.faces.new(made[0][::-1])
        bm.faces.new(made[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return m.add(bm, "lit", colour)


def finer(spine, times=3):
    """More rings along a body than were written down, on a smooth curve through those that were."""
    out = []
    for i in range(len(spine) - 1):
        a, b, c, d = spine[max(i - 1, 0)], spine[i], spine[i + 1], spine[min(i + 2, len(spine) - 1)]
        for k in range(times):
            t = k / times
            out.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - u) * t * t + (3 * q - p - 3 * r + u) * t ** 3) for p, q, r, u in zip(a, b, c, d)))
    return out + [spine[-1]]


def oval(x, wide, high, z, n=12, flat=0.0):
    """A ring across a body at x: `wide` across and `high` up and down round height z; flat makes its underside flatter."""
    out = []
    for k in range(n):
        a = k * 2 * math.pi / n
        s = math.sin(a)
        out.append((x, wide / 2 * math.cos(a), z + high / 2 * (s if s > 0 else s * (1 - flat))))
    return out


# ------------------------------------------------------------------ the beach ball
# Six panels from pole to pole, three colours and white between them, and a white cap at each pole with the valve in one.
m, r = thing("ball"), hazards["ball"]["radius"] * U
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=18, radius=r)
ball = m.add(bm, "lit", "#ffffff")
PANELS = ("#e8402f", "#f7f3ea", "#f6c62d", "#f7f3ea", "#2f7fd0", "#f7f3ea")


def ball_colour(p, n):
    middle = p + n * 1e-4                                       # of its face: so a panel's edge is sharp, not smeared across one
    if abs(middle.z) > r * .93:
        return "#f7f3ea"
    return PANELS[int((math.atan2(middle.y, middle.x) + math.pi) / (2 * math.pi) * 6 - 1e-6) % 6]


def face_paint(o, colour):
    tint = o.data.color_attributes["Tint"].data
    for poly in o.data.polygons:
        c = colour(o.matrix_world @ poly.center, poly.normal)
        for i in poly.loop_indices:
            tint[i].color = (*(linear(c) if isinstance(c, str) else c), 1)


face_paint(ball, ball_colour)
m.turned("lit", "#e9e4d6", [(.011, 0), (.011, .002), (.006, .0035), (0, .0035)], (0, 0, r - .0012), sides=10)

# ------------------------------------------------------------------ the shore crab
# Looking along x, as everything here does; but a crab walks sideways, so the game turns it across the way it goes. Its shell is
# broadest at the front, five teeth along each front edge, olive green and mottled; its legs are banded; the claws are the game's to lift.
c = hazards["crab"]["radius"] * U                                # half the width of its shell
SHELL, LEG, PALE = "#2b3020", "#3a3a22", "#8f8762"
rng = random.Random(5)
m = thing("crab")
# Half its outline from above: three lobes between the eyes, five teeth along the front edge to its widest, then in to a narrow back.
outline = [(.60, 0), (.55, .07), (.60, .14), (.53, .22), (.47, .33), (.56, .43), (.47, .49), (.50, .60), (.38, .64), (.38, .76), (.26, .78), (.24, .90), (.12, .89), (.08, 1.02), (-.05, .92), (-.22, .74), (-.40, .52), (-.54, .30), (-.58, .12), (-.58, 0)]
outline = outline + [(x, -y) for x, y in outline[-2:0:-1]]
rings = []
for share, high in ((.97, .0), (1.0, .10), (.93, .20), (.80, .29), (.62, .355), (.42, .39), (.2, .40)):
    soft = 0 if share > .9 else min(1, (.93 - share) / .3)       # the teeth are only at its edge: further in it is smooth
    ring_ = []
    for x, y in outline:
        a = math.atan2(y, x)
        round_ = (.52 * math.cos(a), .92 * math.sin(a))
        ring_.append(((x + (round_[0] - x) * soft) * c * share, (y + (round_[1] - y) * soft) * c * share, c * (.15 + high) + c * .018 * soft * math.cos(a * 2) + c * .02 * soft * math.sin(a * 5) ** 2))
    rings.append(ring_)
shell = skin(m, SHELL, rings)
mottle = [(rng.uniform(-.5, .5) * c, rng.uniform(-.8, .8) * c, rng.uniform(.05, .16) * c, rng.choice((.55, .7, 1.35, 1.7))) for _ in range(60)]


def shell_colour(p, n):
    """Dark olive, freckled and blotched, browner to the front, a pale W pressed into its middle as shore crabs have."""
    tone = Vector(linear(SHELL)).lerp(Vector(linear("#6b4a24")), min(1, max(0, .35 + p.x / c * .8)))
    for x, y, size, much in mottle:
        if math.hypot(p.x - x, p.y - y) < size:
            tone = tone * much
    if abs(abs(p.y) / c - .22 - .2 * abs(p.x / c + .05)) < .05 and abs(p.x / c) < .3:
        tone = tone * .5
    if n.z < -.3:
        return linear(PALE)
    return tuple(min(1, v) for v in tone * (.8 + .5 * max(0, p.z / c - .3)))


paint(shell, shell_colour)
for s in (-1, 1):                                                # eyes on short stalks, at the front
    m.rod("lit", "#3d3520", (c * .46, s * c * .24, c * .30), (c * .56, s * c * .26, c * .40), c * .04, 6)
    lump(m, "#0d0d0c", (c * .09, c * .09, c * .1), (c * .57, s * c * .26, c * .42), fine=2)


def leg(m, side, k, reach=1.0, lift=0.0):
    """A walking leg: three stiff parts, flattened, banded, the last a point. k: which of the four along the side, from the front."""
    turn = (.75 - k * .5) * 1.0
    foot = Vector((c * .2 - k * c * .2, side * c * .74, c * .2))
    way = Vector((math.sin(turn) * .6, side * math.cos(turn * .6), 0)).normalized()
    knee = foot + way * c * .55 * reach + Vector((0, 0, c * (.34 + lift)))
    ankle = knee + way * c * .46 * reach + Vector((0, 0, -c * .22))
    toe = ankle + way * c * .36 * reach + Vector((0, 0, -c * (.32 + lift * .4)))
    for a, b, thick, colour in ((foot, knee, .125, LEG), (knee, ankle, .105, "#6a5430"), (ankle, toe, .07, "#a5814a")):
        m.hose("lit", colour, [a, a.lerp(b, .3) + Vector((0, 0, c * .03)), a.lerp(b, .7) + Vector((0, 0, c * .02)), b], [c * thick * .8, c * thick, c * thick * .85, c * thick * (.6 if b is not toe else .08)], 7)


# Its eight legs go in two sets that the game rocks one against the other: the first and third of one side with the second and
# fourth of the other, as a crab steps.
for name, mine in (("crab.legs.a", ((1, 0), (1, 2), (-1, 1), (-1, 3))), ("crab.legs.b", ((1, 1), (1, 3), (-1, 0), (-1, 2)))):
    m = thing(name)
    for side, k in mine:
        leg(m, side, k)
# One claw, the left: the right is this one turned over by the game. Its joint is at its own middle, at the shell's front corner.
m = thing("crab.claw")
m.hose("lit", "#8a5a2c", [Vector((0, 0, 0)), Vector((c * .2, c * .2, c * .05)), Vector((c * .42, c * .22, c * .04))], [c * .11, c * .15, c * .15], 8)
bend = lambda x, y: y + c * .16 - max(0, x - c * .44) * .42
HAND = "#c4632a"
hand = skin(m, HAND, [oval(c * x, c * w, c * h, c * .02, 12) for x, w, h in finer(((.36, .2, .18), (.5, .42, .34), (.68, .5, .40), (.88, .42, .36), (1.02, .24, .24)), 3)])
for v in hand.data.vertices:
    v.co.y = bend(v.co.x, v.co.y)
paint(hand, lambda p, n: tuple(v * (1.0 + .25 * math.sin(p.x / c * 31) * math.sin(p.y / c * 37)) for v in linear(HAND if n.z > -.1 else "#e8b06a")))
for side, colour, thick, away in ((-1, "#d0713a", .115, .05), (1, "#b85825", .13, .12)):     # its two fingers: they close on one another
    pts = [Vector((c * x, bend(c * x, 0) + side * c * (.10 + away * math.sin((x - .92) / .58 * math.pi)), c * .03)) for x in (.92, 1.06, 1.2, 1.36, 1.5)]
    pts[-1].y = bend(c * 1.5, 0)
    m.hose("lit", colour, pts, [c * thick, c * thick * .92, c * thick * .75, c * thick * .5, c * thick * .12], 8)
    m.hose("lit", "#2a1a12", [pts[3].lerp(pts[4], .3), pts[4]], [c * thick * .44, c * thick * .14], 7)

# ------------------------------------------------------------------ the herring gull
# Full grown: white, with a pale grey back, black wing tips spotted white, a yellow bill with a red spot, pink legs. About 55 cm from
# bill to tail. Its parts: body (with tail), a folded wing and an open one (the left: the right is turned over), a leg (the same),
# the neck and the head. Neck and head start at their joints and lie along x.
G = .0095                                                       # a gull's "unit": its body is 30 of these long
WHITE, GREY, BLACK, BILL, PINK = "#fbfaf6", "#bcc3ca", "#1d1d20", "#eec22e", "#e3a59a"
m = thing("gull.body")
SPINE = ((-17, 2.0, 1.2, 15.5), (-13, 6.5, 3.6, 16), (-8, 10.5, 8.5, 17.5), (-2, 12.5, 11.5, 18.5), (4, 12.5, 12, 19.5), (9, 10.5, 10.5, 21), (13, 7.5, 8, 22.5), (15.5, 5, 6, 23.5))
body = skin(m, WHITE, [oval(x * G, w * G, h * G, z * G, 26, .25) for x, w, h, z in finer(SPINE, 6)])


def scales(x, y, long, wide):
    """Rows of feathers lying over one another like tiles: 0 in the shade at the root of each, 1 at its pale edge."""
    row = math.floor(x / long)
    u, v = x / long - row, y / wide + .5 * (row % 2)
    v = abs(v - math.floor(v) - .5) * 2
    return min(1, max(0, 1 - u + .35 * v * v))


def body_colour(p, n):
    """White below, in front and behind; over its back the pale grey mantle, in rows of feathers each with a lighter edge."""
    x, y, z = p.x / G, p.y / G, p.z / G
    if n.z > .3 and -10 < x < 10.5 - abs(y) * .5 and abs(y) < 6.8:
        return tuple(v * (.80 + .30 * scales(x, y, 2.3, 2.1)) for v in linear(GREY))
    return tuple(min(1, v * (.84 + .12 * min(1, max(0, (z - 13) / 6)) + .06 * scales(x, y, 1.8, 1.5))) for v in linear(WHITE))


paint(body, body_colour)
tail = skin(m, WHITE, [[(-15 * G, -3 * G, 15.8 * G), (-15 * G, 3 * G, 15.8 * G), (-15 * G, 3 * G, 16.4 * G), (-15 * G, -3 * G, 16.4 * G)],
                       [(-25 * G, -5.5 * G, 15.2 * G), (-25 * G, 5.5 * G, 15.2 * G), (-25 * G, 5.5 * G, 15.6 * G), (-25 * G, -5.5 * G, 15.6 * G)]])

m = thing("gull.fold")                                          # the left wing, folded along its side: grey, the black tips crossing over the tail
rows = []
for x, y0, y1, z in ((10, 4.5, 7.2, 20.5), (4, 5.0, 8.6, 20.3), (-3, 4.6, 8.9, 19.4), (-10, 3.0, 7.6, 18.0), (-17, 1.2, 5.4, 16.9), (-24, .2, 2.8, 16.4), (-30, .0, .9, 16.2)):
    rows.append([(x * G, y0 * G, (z + .9) * G), (x * G, (y0 + y1) / 2 * G, (z + 1.3) * G), (x * G, y1 * G, (z - .6) * G), (x * G, y1 * G, (z - 6.5 if x > -12 else z - 1.2) * G), (x * G, y0 * G, (z - 1.5) * G)])
fine_rows = []
for i in range(len(rows) - 1):
    for k in range(6):
        t = k / 6
        ring_ = [Vector(p).lerp(Vector(q), t) for p, q in zip(rows[i], rows[i + 1])]
        ring_ = [ring_[0], ring_[0].lerp(ring_[1], .5) + Vector((0, 0, .25 * G)), ring_[1], ring_[1].lerp(ring_[2], .35) + Vector((0, .1 * G, .1 * G)), ring_[1].lerp(ring_[2], .7) + Vector((0, .35 * G, .05 * G)), ring_[2], ring_[2].lerp(ring_[3], .33) + Vector((0, .3 * G, 0)), ring_[2].lerp(ring_[3], .66), ring_[3], ring_[4]]
        fine_rows.append([tuple(p) for p in ring_])
fine_rows.append(fine_rows[-1])
fold = skin(m, GREY, fine_rows[:-1])


def wing_colour(p, n):
    x = p.x / G
    if x < -17:                                                  # the long black feathers, each with a white spot at its end
        return linear(WHITE) if (x < -28.5 or -23.2 < x < -22.2 or -19.4 < x < -18.6) else linear(BLACK)
    if n.z < -.3:
        return linear(WHITE)
    if x < -13.5 and p.z / G < 17.6:                             # the white edge that shows along the folded feathers
        return linear(WHITE)
    across = p.y / G - p.z / G * .8
    return tuple(v * (.76 + .34 * scales(x, across, 3.4 if x < -2 else 2.4, 1.7)) for v in linear(GREY))


paint(fold, wing_colour)

m = thing("gull.wing")                                          # the left wing, open: from its shoulder (0, 0, 0) out along y
span, bm = 62 * G, bmesh.new()
rows = []
for k in range(13):
    t = k / 12
    y = span * t
    front = (4.5 - 9 * t ** 2.2 + 6 * math.sin(t * math.pi) * .35) * G             # swept back towards its tip
    chord = (15.5 - 5 * t - 9 * t ** 6) * G * (1 if t < 1 else .25)
    arch = (2.2 * math.sin(t * math.pi * .9) + 1.5 * t) * G
    rows.append([bm.verts.new((front - chord * s, y, arch + (.9 * math.sin(s * math.pi) - .6 * s) * G * (1 - .5 * t))) for s in (0, .3, .65, 1)])
for a, b in zip(rows, rows[1:]):
    for i in range(3):
        bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
wing = m.add(bm, "lit", GREY)


def open_colour(p, n):
    t, back = p.y / span, p.x / G
    if t > .74:                                                  # black at its end, with white mirrors
        return linear(WHITE) if (t > .965 or (.86 < t < .9 and back > -8)) else linear(BLACK)
    if back < -9.2 + 4 * t:                                      # the white edge all along the back of it
        return linear(WHITE)
    return tuple(v * (.78 + .32 * scales(back, p.y / G, 3.6, 2.6)) for v in linear(GREY))


paint(wing, open_colour)

m = thing("gull.leg")                                           # the left leg, from its hip (0, 0, 0) down: pink, a webbed foot
knee, ankle = Vector((-1.2 * G, 0, -6.5 * G)), Vector((.6 * G, 0, -13.2 * G))
m.hose("lit", WHITE, [Vector((0, 0, 1.5 * G)), Vector((-.6 * G, 0, -3 * G)), knee], [2.6 * G, 2.0 * G, .9 * G], 6)
m.hose("lit", PINK, [knee, (knee + ankle) / 2, ankle], [.75 * G, .62 * G, .7 * G], 5)
web = [(0, 0), (5.6, 3.2), (6.4, 1.2), (6.2, 0), (6.4, -1.2), (5.6, -3.2)]
foot = m.cut("lit", PINK, [(.4 * G + x * G, y * G) for x, y in web], .35 * G, (ankle.x, 0, ankle.z - .5 * G))
for a in (-.5, 0, .5):
    m.hose("lit", "#d98f84", [ankle + Vector((0, 0, -.1 * G)), ankle + Vector((6.3 * G * math.cos(a), 6.3 * G * math.sin(a), -.15 * G))], [.5 * G, .3 * G], 4)

m = thing("gull.neck")                                          # from the shoulders (0, 0, 0) along x: the game makes it longer and turns it
skin(m, WHITE, [oval(x * G, w * G, w * G, 0, 14) for x, w in finer(((-2.5, 9.4), (0, 8.8), (3, 7.4), (6, 6.3), (9, 5.7), (10, 5.6)), 2)])

m = thing("gull.head")                                          # from the top of the neck (0, 0, 0) along x
skull = skin(m, WHITE, [oval(x * G, w * G, h * G, z * G, 14) for x, w, h, z in finer(((-2.4, 4.6, 4.8, -.2), (0, 6.2, 6.4, .1), (2.6, 6.8, 6.8, .5), (5, 5.8, 5.6, .3), (7.0, 3.4, 3.6, -.3)))])
bill = skin(m, BILL, [oval(x * G, w * G, h * G, z * G, 10) for x, w, h, z in finer(((6.4, 2.6, 3.0, -.5), (9, 2.3, 2.9, -.7), (11.5, 2.0, 3.0, -1.0), (13, 1.3, 2.2, -1.5), (13.8, .3, .7, -2.3)), 2)])
paint(bill, lambda p, n: linear("#d8362a") if (10.2 < p.x / G < 12 and p.z / G < -1.5) else linear("#f6d95a") if p.x / G > 12.6 else linear(BILL))
for s in (-1, 1):
    lump(m, "#e9d98a", (1.3 * G, .5 * G, 1.3 * G), (4.1 * G, s * 2.92 * G, 1.3 * G), fine=2)
    lump(m, "#111111", (.75 * G, .4 * G, .75 * G), (4.15 * G, s * 3.05 * G, 1.32 * G), fine=2)

# ------------------------------------------------------------------ the flag on the sandcastle, and a razor clam's hole
m = thing("flag")                                               # paper on a cocktail stick: from its foot (0, 0, 0); the game waves the paper
m.rod("lit", "#d9c08a", (0, 0, 0), (0, 0, .15), .0016, 5)
m = thing("flag.paper")                                         # from the stick along x, in strips so that it can ripple
bm, cols = bmesh.new(), []
for k in range(9):
    x = .078 * k / 8
    cols.append([bm.verts.new((x, 0, z if k < 8 else z * .0 + .0)) for z in (-.026 + .0 * k, .026)] if k < 8 else [bm.verts.new((x - .018, 0, 0))] * 2)
for k in range(7):
    bm.faces.new((cols[k][0], cols[k + 1][0], cols[k + 1][1], cols[k][1]))
bm.faces.new((cols[7][0], cols[8][0], cols[7][1]))
bm.verts.new((.078, 0, -.026)), bm.verts.new((.078, 0, .026))
paper = m.add(bm, "lit", "#e8402f")
paint(paper, lambda p, n: linear("#f7f3ea") if abs(p.z) < .0085 else linear("#e8402f"))

m = thing("clam")                                               # the keyhole a razor clam leaves in wet sand: two dimples that touch
for x, r2 in ((-.006, .0075), (.007, .0055)):
    m.turned("lit", "#5a4a30", [(r2 * 1.5, .0006), (r2, .0012), (r2 * .7, .0002), (0, .0001)], (x, 0, 0), sides=10)
    m.turned("lit", "#15110a", [(r2 * .62, .0013), (0, .0013)], (x, 0, 0), sides=10)

# In the parasol's shade nothing live tells one side of a thing from another, so each carries a little of its own shading: lighter where
# it faces the sky, darker and warmer underneath, where only the sand lights it. The gull's white also has its feathers faintly.
for m in things:
    if not (m.name.startswith("gull") or m.name.startswith("crab") or m.name == "ball"):
        continue
    deep = .30 if m.name.startswith("gull") else .22 if m.name.startswith("crab") else .10
    for o in m.made:
        tint, turn = o.data.color_attributes["Tint"].data, o.matrix_world.to_3x3()
        lit = {}
        for poly in o.data.polygons:                            # smooth: each corner by all the faces round it
            for i in poly.vertices:
                lit[i] = lit.get(i, Vector()) + turn @ poly.normal * poly.area
        for loop in o.data.loops:
            n, at_ = lit[loop.vertex_index].normalized(), o.matrix_world @ o.data.vertices[loop.vertex_index].co
            shade = 1 - deep * (1 - max(0, n.z)) ** 1.3 - .25 * deep * max(0, -n.z)
            if m.name in ("gull.neck", "gull.head"):
                shade *= 1 - .07 * (.5 + .5 * math.sin(at_.x / G * 3.1 + 3 * math.sin(at_.y / G * 2.3)) * math.cos(at_.y / G * 2.9))
            c = tint[loop.index].color
            tint[loop.index].color = (c[0] * shade, c[1] * shade ** 1.06, c[2] * shade ** 1.14, 1)

# ------------------------------------------------------------------ out
bpy.context.view_layer.update()
out = []
for m in things:
    bpy.ops.object.select_all(action="DESELECT")
    for o in m.made:
        o.select_set(True)
    bpy.context.view_layer.objects.active = m.made[0]
    if len(m.made) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = m.name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    out.append(o)
bpy.ops.object.select_all(action="DESELECT")
for o in out:
    o.select_set(True)
path = os.path.join(OUT, "beach-things.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_normals=True, export_materials="EXPORT",
                          export_vertex_color="MATERIAL", export_lights=False, export_cameras=False, export_extras=False)
print(f"Things: {os.path.getsize(path) / 1e6:.2f} MB,", ", ".join(f"{o.name} {sum(len(p.vertices) - 2 for p in o.data.polygons)}" for o in out))
