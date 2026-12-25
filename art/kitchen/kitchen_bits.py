"""More of what lines the road, so that no stretch is a row of the same shopping: a child's toys under the table, what is used for
cleaning near the dishwasher, and the baking on the table. Each maker fills a box `w` long, `d` deep and `h` high from the middle
of its foot, as those in kitchen_rest.py do."""
from kitchen_models import *                                            # noqa: F403
from kitchen_models import Vector, curved, dented, leaf, lumps, math, mixed, tinted, toned

TOY = ("#d2473d", "#e9b637", "#3f86c4", "#55a064", "#e8853a", "#f1ead8")
BEECH = "#e3c79c"


def ball_shape(r, n=9):
    return [(r * math.sin(k * math.pi / n), r - r * math.cos(k * math.pi / n)) for k in range(n + 1)]


# ------------------------------------------------------------------ toys
def toy_blocks(m, w, d, h):
    """A child's wooden blocks, left where the game ended: cubes, drums, roofs, and one on another."""
    n = max(1, round(w / .052))
    for k in range(n):
        x, s = -w / 2 + (k + .5) * w / n, min(w / n, d) - .005
        pick = m.random.randrange(6)
        colour, kind, turn = TOY[pick], m.random.choice((0, 0, 0, 4, 4, 1, 2, 3)), (0, 0, m.random.uniform(-.14, .14))
        tall = min(s, h)
        if kind == 0:
            m.box("timber", BEECH, (s, s, tall), (x, 0, 0), .003, turn)
            m.box("satin", colour, (s * .62, s * .62, .0003), (x, 0, tall), 0, turn)
        elif kind == 1:
            m.turned("satin", colour, [(0, 0), (s / 2 - .002, 0), (s / 2, .002), (s / 2, h - .002), (s / 2 - .002, h), (0, h)], (x, 0, 0), sides=24)
        elif kind == 2:
            m.box("satin", colour, (s, s, tall * .5), (x, 0, 0), .003)
            m.box("timber", BEECH, (s * .9, s * .55, tall * .42), (x, 0, tall * .5), .003, turn)
        elif kind == 3:
            roof = min(h - tall * .5, s * .6)
            m.box("satin", TOY[(pick + 2) % 6], (s, s, tall * .5), (x, 0, 0), .003)
            m.cut("satin", colour, [(-s / 2, 0), (s / 2, 0), (0, roof)], s, (x, s / 2, tall * .5), (math.pi / 2, 0, 0))
        else:
            m.box("satin", colour, (s, s, tall), (x, 0, 0), .003, turn)


def toy_cube(m, w, d, h):
    s = min(w, d, h) - .004
    turn = (0, 0, m.random.uniform(-.5, .5))
    m.box("timber", BEECH, (s, s, s), (0, 0, 0), .003, turn)
    m.box("satin", TOY[m.random.randrange(5)], (s * .64, s * .64, .0003), (0, 0, s), 0, turn)


def toy_train(m, w, d, h):
    """A wooden engine and its wagons, coupled up."""
    n = max(2, round(w / .068))
    each, wide, r = w / n, min(d - .016, .034), .0095
    for k in range(n):
        x, long, colour = -w / 2 + (k + .5) * each, each - .010, TOY[(k + round(w * 97)) % 5]
        m.box("satin", colour, (long, wide, .013), (x, 0, r * .9), .003)
        for sx in (-1, 1):
            for sy in (-1, 1):
                y = sy * (wide / 2 + .0006)
                m.turned("timber", BEECH, [(0, 0), (r, 0), (r, .0055), (0, .0055)], (x + sx * long * .28, y + (sy < 0) * sy * .0055, r), (-math.pi / 2, 0, 0), 12)
        if k + 1 < n:
            m.rod("alloy", "#b9bec2", (x + long / 2, 0, r * 1.5), (x + each - long / 2, 0, r * 1.5), .002, 6)
        top = r * .9 + .013
        if k == n - 1:
            boiler = min(wide * .40, (h - top) * .40)
            m.rod("satin", TOY[(k + 2) % 5], (x - long * .10, 0, top + boiler), (x + long * .5, 0, top + boiler), boiler, 18, .003)
            m.turned("satin", "#2b2e33", [(boiler * .34, 0), (boiler * .34, boiler * .8), (boiler * .52, boiler * 1.25), (0, boiler * 1.25)], (x + long * .30, 0, top + boiler * 1.9), sides=12)
            m.box("satin", colour, (long * .36, wide, min(h - top, boiler * 2.6)), (x - long * .30, 0, top), .003)
        elif k % 2:
            for sy in (-1, 0, 1):
                m.hose("timber", "#b98a55", [(x - long * .42, sy * wide * .27, top + .0048), (x + long * .42, sy * wide * .27, top + .0048)], .0048, 8)
        else:
            m.box("timber", BEECH, (long * .5, wide * .8, min(h - top, .018)), (x, 0, top), .003, (0, 0, .2))


PIPS = {0: (), 1: ((0, 0),), 2: ((-1, -1), (1, 1)), 3: ((-1, -1), (0, 0), (1, 1)), 4: ((-1, -1), (1, 1), (-1, 1), (1, -1)),
        5: ((-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)), 6: ((-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0))}


def dominoes(m, w, d, h):
    """A domino run stood up beside the road. One or two have gone over."""
    n = max(2, round(w / .0175))
    tall, thick = min(h, .050), .0072
    wide, ivory, ink = min(d - .010, tall * .5), "#f1e9d4", "#23262b"
    seen = -1 if math.cos(m.view + (math.pi if math.sin(m.view) <= -.05 else 0)) > 0 else 1        # the face the camera looks at
    for k in range(n):
        x = -w / 2 + (k + .5) * w / n
        if 0 < k < n - 1 and m.random.random() < .09:
            m.box("satin", ivory, (tall, wide, thick), (x, 0, 0), .0012, (0, 0, m.random.uniform(-.5, .5)))
            continue
        with m.moved((x, 0, 0), m.random.uniform(-.10, .10)):
            m.box("satin", ivory, (thick, wide, tall), (0, 0, 0), .0012)
            for face in (seen,):
                turn = (0, face * math.pi / 2, 0)
                m.box("satin", ink, (.0008, wide * .8, .0002), (face * (thick / 2 + .0002), 0, tall / 2), 0, turn)
                for half in (-1, 1):
                    for py, pz in PIPS[m.random.randrange(7)]:
                        m.box("satin", ink, (.0040, .0040, .0002), (face * (thick / 2 + .0002), py * wide * .27, tall / 2 + half * tall * .25 + pz * tall * .14), 0, turn)


CRAYONS = ("#d43d2f", "#f08a24", "#f2c92e", "#4f9a48", "#3b78c2", "#7a4fa3", "#8a5a3a", "#e77fa2")


def crayons(m, w, d, h):
    """Wax crayons in a heap."""
    r, groups = .0050, max(1, round(w / .105))
    for g in range(groups):
        mid, n = -w / 2 + (g + .5) * w / groups, max(3, int((d - .008) / (2 * r + .001)))
        long = min(w / groups - .012, .090)
        for layer in range(min(3, max(1, int(h / .017)))):
            for k in range(n - layer):
                y, z = (k - (n - layer - 1) / 2) * (2 * r + .0008), r + layer * r * 1.74
                x0 = mid - long / 2 + m.random.uniform(-.005, .005)
                colour, way = CRAYONS[m.random.randrange(8)], m.random.choice((-1, 1))
                a, b = (x0, x0 + long) if way > 0 else (x0 + long, x0)
                m.hose("matte", colour, [(a, y, z), (a + (b - a) * .84, y, z), (a + (b - a) * .88, y, z), (b, y, z)], [r, r, r * .8, r * .22], 7)
                m.hose("card", toned(colour, .8, .25), [(a + (b - a) * .16, y, z), (a + (b - a) * .70, y, z)], r + .0003, 7)


def ball(kind):
    def make(m, w, d, h):
        r = min(w, d, h) / 2 - .001
        if kind == "tennis":
            m.turned("matte", "#c6d84a", ball_shape(r), sides=22)
            seam = []
            for k in range(48):
                t = k * math.pi / 24
                v = Vector((math.cos(t) + .42 * math.cos(3 * t), math.sin(t) - .42 * math.sin(3 * t), 1.25 * math.sin(2 * t))).normalized() * (r + .0002)
                seam.append((v.x, v.y, v.z + r))
            m.hose("matte", "#f3f3e6", seam, .0011, 4, closed=True)
        else:
            parts, shape = (("#d2473d", 0, 4), ("#f1ead8", 4, 5), ("#3f86c4", 5, 9)), ball_shape(r)
            for colour, a, b in parts:
                m.turned("gloss", colour, shape[a:b + 1], sides=22)
    return make


def spinning_top(m, w, d, h):
    r = min(w, d) / 2 - .003
    high = min(h, r * 2.1)
    line = [(0, 0), (r * .14, high * .08), (r * .92, high * .40), (r, high * .47), (r * .90, high * .54), (r * .26, high * .68), (r * .13, high * .74), (r * .12, high * .96), (0, high)]
    with m.moved((r * .35, 0, .001), m.random.uniform(0, 6), .55):
        for colour, a, b in ((BEECH, 0, 2), ("#d2473d", 2, 4), ("#e9b637", 4, 5), ("#3f86c4", 5, 6), (BEECH, 6, 8)):
            m.turned("satin", colour, line[a:b + 1], sides=22)


# ------------------------------------------------------------------ cleaning
def hand_brush(m, w, d, h):
    """A dustpan brush lying on its bristles."""
    head, back = w * .56, min(.016, h * .3)
    tuft, x = h - back, -w / 2 + w * .28
    m.box("matte", "#3d3a35", (head - .006, d - .012, tuft), (x, 0, 0), .003)
    for k in range(9):
        m.box("matte", "#57524a", (.0016, d - .010, tuft * .9), (x - head * .44 + k * head * .11, 0, 0), 0)
    m.pebble("timber", "#d9b684", (head + .004, d - .006, back + .004), (x, 0, tuft - .004), .72, cuts=4)
    grip = [(x + head * .46, 0, tuft + back * .4), (x + head * .62, 0, tuft + back * .45), (w * .20, 0, tuft + back * .5), (w * .40, 0, tuft + back * .45), (w / 2 - .003, 0, tuft + back * .4)]
    m.hose("timber", "#d9b684", grip, [.0105, .0080, .0098, .0108, .0050], 12)
    m.turned("satin", "#3d3a35", [(.0032, 0), (.0032, .0214)], (w * .43, 0, tuft + back * .4 - .0107), sides=8)


def sponges(m, w, d, h):
    n = max(1, round(w / .10))
    for k in range(n):
        x, wide = -w / 2 + (k + .5) * w / n, w / n - .004
        tall = min(h, .034)
        m.box("matte", ("#f0c534", "#8fc7b0")[k % 2], (wide, d - .004, tall * .72), (x, 0, 0), .006, (0, 0, m.random.uniform(-.08, .08)), steps=2)
        m.box("cloth", ("#3f7a4a", "#4b5f6a")[k % 2], (wide, d - .004, tall * .28), (x, 0, tall * .72), .003, (0, 0, m.random.uniform(-.08, .08)))


def cloths(m, w, d, h):
    """Dishcloths, folded and stacked."""
    n = max(2, round(h / .011))
    for k in range(n):
        colour = ("#eef0ea", "#c9584a", "#eef0ea", "#4f7fa8", "#e6ddc8")[k % 5]
        m.box("cloth", colour, (w - .004 - .004 * (k % 2), d - .004 - .003 * (k % 3), h / n), (m.random.uniform(-.002, .002), 0, k * h / n), min(.004, h / n * .45), (0, 0, m.random.uniform(-.03, .03)), steps=2)


def soap(m, w, d, h):
    tall = min(h, .020)
    m.box("satin", "#e7eaea", (w - .002, d * .78, .004), (0, 0, 0), .002, corner=.010)
    m.pebble("satin", ("#e9d6b0", "#bcd9c6", "#e3bfc8")[m.random.randrange(3)], (w * .80, d * .56, tall), (0, 0, .003), .7, (0, 0, m.random.uniform(-.3, .3)), 5)


# ------------------------------------------------------------------ tall things
def wine(m, w, d, h):
    r = min(w, d) / 2 - .001
    m.turned("gloss", "#22382a", [(r - .003, 0), (r, .004), (r, h * .58), (r * .78, h * .68), (r * .36, h * .80), (r * .34, h * .95)], sides=24)
    m.turned("satin", "#6d1f2b", [(r * .37, h * .86), (r * .37, h), (0, h)], sides=16)
    m.turned("card", "#f1e9d6", [(r + .0004, h * .18), (r + .0004, h * .46)], sides=24)
    m.turned("satin", "#6d1f2b", [(r + .0006, h * .36), (r + .0006, h * .39)], sides=24)


def milk_bottle(m, w, d, h):
    r = min(w, d) / 2 - .001
    m.turned("gloss", "#f3f1e8", [(r - .003, 0), (r, .004), (r, h * .60), (r * .62, h * .80), (r * .55, h * .93), (r * .62, h * .95), (r * .62, h * .98)], sides=24)
    m.turned("alloy", "#c9ced2", [(r * .66, h * .955), (r * .66, h * .99), (r * .5, h), (0, h)], sides=18)


def kitchen_roll(m, w, d, h):
    r = min(w, d) / 2 - .001
    m.turned("matte", "#f4f2ec", [(r - .002, 0), (r, .002), (r, h - .002), (r - .002, h), (r * .42, h)], sides=28)
    m.turned("card", "#b89a6c", [(r * .42, h), (r * .42, h * .5)], sides=16)
    m.turned("matte", "#3a322a", [(r * .42, h * .5), (0, h * .5)], sides=16)
    for k in range(1, 4):
        m.turned("matte", "#dcd9d0", [(r + .0002, k * h / 4 - .0006), (r + .0002, k * h / 4 + .0006)], sides=28)


def pepper_mill(m, w, d, h):
    r = min(w, d) / 2 - .004
    line = [(r * .92, 0), (r, .004), (r * .86, h * .12), (r * .62, h * .34), (r * .80, h * .52), (r * .86, h * .60), (r * .60, h * .68), (r * .58, h * .72), (r * .86, h * .80), (r * .90, h * .90), (r * .55, h * .985), (0, h)]
    m.turned("timber", "#7a4a2a", line[:8], sides=22)
    m.turned("timber", "#8d5932", line[7:], sides=22)


def squash(m, w, d, h):
    r = min(w, d) / 2 - .001
    m.turned("gloss", "#e2902c", [(r - .003, 0), (r, .004), (r, h * .30), (r * .86, h * .38), (r, h * .46), (r, h * .66), (r * .42, h * .84), (r * .40, h * .92)], sides=24)
    m.turned("satin", "#f1ead8", [(r * .48, h * .90), (r * .48, h), (0, h)], sides=16)
    m.turned("card", "#2f6b4d", [(r + .0004, h * .47), (r + .0004, h * .65)], sides=24)


# ------------------------------------------------------------------ baking, on the table
def chocolate(m, w, d, h):
    """A bar of cooking chocolate, half out of its foil; two squares are missing."""
    long, wide, thick = w - .006, d - .008, .0085
    nx, ny = max(3, round(long / .021)), 2
    m.box("satin", "#d9dcde", (long * .62, wide + .004, .0006), (-long * .19, 0, 0), 0)
    m.box("card", "#3b2a4a", (long * .44, wide + .005, thick + .002), (-long * .28, 0, 0), .0015)
    m.box("card", "#e6c46a", (long * .20, wide * .5, .0003), (-long * .28, 0, thick + .002), 0)
    for i in range(nx):
        for j in range(ny):
            if i < nx * .46 or (i, j) == (nx - 1, 1) or (i, j) == (nx - 2, 1) and nx > 4:
                continue
            m.box("satin", "#4a2a1a", (long / nx - .0012, wide / ny - .0012, thick), (-long / 2 + (i + .5) * long / nx, (j - .5) * wide / ny, .0006), .0022, steps=2)


def biscuits(m, w, d, h):
    """Stacks of biscuits just off the tray."""
    n = max(1, round(w / .052))
    for k in range(n):
        x, r = -w / 2 + (k + .5) * w / n, min(d, w / n) / 2 - .003
        many = max(1, min(int(h / .0085), 2 + (k * 3 + round(w * 61)) % 4))
        for i in range(many):
            ox, oy = m.random.uniform(-.003, .003), m.random.uniform(-.003, .003)
            m.turned("crumb", toned("#d9a05a", m.random.uniform(.9, 1.06)), [(r * .9, 0), (r, .0025), (r * .97, .0062), (r * .7, .0082), (r * .35, .0085), (0, .0085)], (x + ox, oy, i * .0080), sides=18)
            if i == many - 1:
                for c in range(5):
                    a, far = m.random.uniform(0, 6.28), r * m.random.uniform(.1, .72)
                    m.turned("satin", "#3e2416", [(.0030, 0), (.0020, .0022), (0, .0028)], (x + ox + far * math.cos(a), oy + far * math.sin(a), i * .0080 + .0074), sides=5)


def cutters(m, w, d, h):
    """Biscuit cutters: a round one, a star and a heart."""
    n = max(1, round(w / .052))
    for k in range(n):
        x, r, kind = -w / 2 + (k + .5) * w / n, min(d, w / n) / 2 - .004, (k + round(w * 53)) % 3
        if kind == 0:
            line = [(r * math.cos(a), r * math.sin(a)) for a in (i * math.pi / 14 for i in range(28))]
        elif kind == 1:
            line = [((r if i % 2 == 0 else r * .46) * math.cos(i * math.pi / 5 + .3), (r if i % 2 == 0 else r * .46) * math.sin(i * math.pi / 5 + .3)) for i in range(10)]
        else:
            line = [(r * .92 * 16 * math.sin(t) ** 3 / 16, r * .92 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16) for t in (i * math.pi / 14 for i in range(28))]
        band = min(.009, h / 2)
        m.hose("alloy", ("#c9ced2", "#c58a5a")[k % 2], [(x + px, py, band) for px, py in line], .0007, 4, closed=True, flat=band / .0007)


def walnut(m, w, d, h):
    r = min(w, d) / 2 - .004
    shell = m.pebble("food", "#b08558", (r * 2, r * 1.7, min(h, r * 1.6)), (0, 0, 0), .12, (0, 0, m.random.uniform(0, 3)), 9)
    dented(shell, lambda x, y, z: .0016 * lumps((x, y * 2.4, z * 2.4), .012, 3))
    tinted(shell, lambda x, y, z: mixed("#c39a68", "#7c5630", .4 + .5 * lumps((x, y * 2.4, z * 2.4), .012, 3)))
    m.hose("matte", "#8a6238", [(r * .98 * math.cos(a), 0, min(h, r * 1.6) * (.5 + .5 * math.sin(a))) for a in (i * math.pi / 8 for i in range(9))], .0011, 4)


# ------------------------------------------------------------------ on the worktops
def herb_pots(m, w, d, h):
    """Herbs in clay pots: basil, mostly."""
    n = max(1, round(w / .054))
    for k in range(n):
        x, r = -w / 2 + (k + .5) * w / n, min(d, w / n) / 2 - .002
        pot = min(h * .62, r * 1.7)
        m.turned("matte", "#b9683f", [(r * .64, 0), (r * .88, pot * .78), (r, pot * .78), (r, pot), (r * .88, pot), (r * .84, pot * .90), (0, pot * .90)], (x, 0, 0), sides=22)
        m.turned("matte", "#33261d", [(r * .84, pot * .905), (0, pot * .905)], (x, 0, 0), sides=16)
        green = ("#4f8a3a", "#5f9a44", "#467a3a")[k % 3]
        for i in range(8):
            a, far = i * 2.4 + k, r * (.15 + .5 * (i % 3) / 2)
            foot = (x + far * math.cos(a), far * math.sin(a), pot * .90)
            leaf(m, toned(green, m.random.uniform(.85, 1.12)), foot, a, .25 + .5 * (i % 3) / 2, max(.012, (h - pot) * m.random.uniform(.75, 1.05)), r * .62, .9, 4)


def shakers(m, w, d, h):
    """Salt and pepper, in pairs."""
    n = max(1, round(w / .05))
    for k in range(n):
        x, r = -w / 2 + (k + .5) * w / n, min(d, w / n) / 2 - .004
        high = h - .004 * (k % 2)
        m.turned("enamel", ("#f1ece0", "#4b5b66")[k % 2], [(r * .86, 0), (r, .003), (r * .92, high * .55), (r * .66, high * .80)], (x, 0, 0), sides=22)
        m.turned("alloy", "#c9ced2", [(r * .68, high * .79), (r * .68, high * .93), (r * .5, high), (0, high)], (x, 0, 0), sides=18)


def spoons(m, w, d, h):
    """Wooden spoons, used and put down."""
    for k, y in enumerate((-d * .22, d * .22)):
        way, wood = (1, -1)[k], ("#d9b684", "#c9a06a")[k]
        bowl = min(d * .42, .022)
        with m.moved((0, y, 0), m.random.uniform(-.05, .05)):
            m.hose("timber", wood, [(-way * w * .47, 0, .006), (-way * w * .1, 0, .0065), (way * w * .22, 0, .006)], [.0048, .0052, .0058], 10)
            m.pebble("timber", wood, (bowl * 2.5, bowl * 1.7, .011), (way * w * .34, 0, 0), .3, cuts=4)
            m.pebble("timber", toned(wood, .86), (bowl * 1.9, bowl * 1.2, .002), (way * w * .34, 0, .0098), .3, cuts=3)


# ------------------------------------------------------------------ more shopping, baking and cooking things: one of each on the lap
def bananas(m, w, d, h):
    for k in range(3):
        y = (k - 1) * .013
        line = [(-w * .44, y * .3 + .004, .014), (-w * .25, y - .010, .013), (0, y - .016, .013), (w * .25, y - .010, .013), (w * .42, y * .6 + .002, .015)]
        a = [Vector(p) for p in line]
        fine = [a[i].lerp(a[i + 1], t) for i in range(4) for t in (0, .34, .67)] + [a[4]]
        fat = [.0042, .0072, .0100, .0116, .0123, .0126, .0127, .0126, .0122, .0114, .0100, .0076, .0046]
        fruit = m.hose("food", "#e9c53a", fine, fat, 10)
        # Five flat sides with a darker line where they meet, green towards the ends, and brown where it has been knocked.
        tinted(fruit, lambda x, y, z: mixed(mixed("#f2cf45", "#b9b03a", (abs(x) / w - .30) * 4), "#6b4a1c", .9 * max(0, lumps((x, y, z), .010, k + 2) - .62) * 2.4 + max(0, abs(x) / w - .415) * 14))
        m.pebble("matte", "#4a3a1c", (.007, .007, .007), (w * .42, y * .6 + .002, .012), .3, cuts=2)
    m.pebble("matte", "#6b5a26", (.016, .020, .014), (-w * .45, .004, .006), .4, cuts=2)


def leek(m, w, d, h):
    r = min(d, h) * .28
    m.hose("food", "#eef0dc", [(-w * .47, 0, r), (-w * .30, 0, r), (-w * .06, 0, r)], [r * .8, r, r], 9)
    m.hose("food", "#8fb35a", [(-w * .06, 0, r), (w * .10, 0, r)], r, 9)
    for side in (-1, 0, 1):
        m.hose("food", ("#4f8a3a", "#5d9a44", "#437a32")[side + 1], [(w * .08, 0, r), (w * .26, side * .008, r), (w * .47, side * .017, r * .8)], [r, r * 1.05, r * .7], 6, flat=.45)
    for k in range(5):
        m.rod("matte", "#d8cfae", (-w * .47, (k - 2) * .003, r), (-w * .5, (k - 2) * .006, r * .5), .0008, 4)


def sausages(m, w, d, h):
    n = max(2, round(w / .05))
    for k in range(n):
        x = (k - (n - 1) / 2) * w / n
        skin = m.hose("gloss", ("#b5563c", "#a84c36")[k % 2], [(x - w / n * .42, 0, .013), (x - w / n * .2, .002, .0135), (x + w / n * .2, -.002, .0135), (x + w / n * .42, 0, .013)], [.006, .0125, .0125, .006], 12)
        tinted(skin, lambda x, y, z: mixed("#c4674a", "#7c3322", .35 + .5 * lumps((x, y, z), .012, k)))
    m.hose("matte", "#e9dcc0", [(-w * .5, 0, .013), (-w * .46, .004, .013)], .0012, 4)


def corn(m, w, d, h):
    r = min(d, h) * .34
    with m.moved((-w * .40, 0, r), tip=-math.pi / 2):
        size = lambda t: r * min(1, .82 + 2 * t) * (1 - max(0, (t - .45) / .36) ** 2.2 * .75)
        ear = m.turned("gloss", "#f0c93a", [(0, 0)] + [(size(.8 * k / 30), w * (.004 + .79 * k / 30)) for k in range(31)] + [(0, w * .80)], sides=32)
        kernel = lambda x, y, z: abs(math.cos(8 * math.atan2(y, x))) ** .5 * abs(math.sin(math.pi * z / (w * .79 / 15))) ** .5
        dented(ear, lambda x, y, z: .0016 * (kernel(x, y, z) - .6))
        tinted(ear, lambda x, y, z: mixed("#b9821a", "#f8dc62", kernel(x, y, z) + .15 * lumps((x, y, z), .012, 1)))
    for side in (-1, 1):
        m.hose("food", "#7fa84a", [(-w * .46, 0, r), (-w * .30, side * r * .9, r * .8), (-w * .05, side * r * 1.15, r * .5), (w * .12, side * r * 1.5, .002)], [r * .5, r * .8, r * .6, r * .1], 5, flat=.3)


def aubergine(m, w, d, h):
    long = min(w * .8, .16)
    m.pebble("gloss", "#3a1d49", (long, min(d, .052), min(h, .048)), (long * .06, 0, 0), .12, cuts=5)
    m.pebble("food", "#5d8f3f", (.03, .034, .03), (-long * .44, 0, .008), .2, cuts=2)
    m.hose("food", "#6b8a3a", [(-long * .50, 0, .022), (-long * .60, .004, .026)], [.005, .0035], 5)


def peppers(m, w, d, h):
    n = max(1, min(3, round(w / .06)))
    for k in range(n):
        x, r = (k - (n - 1) / 2) * w / n, min(d, w / n) * .46
        colour = ("#c8321f", "#e9b422", "#4c8a34")[k % 3]
        with m.moved((x, 0, 0), k * 1.3):
            for lobe in range(3):
                a = lobe * 2.1
                m.pebble("gloss", colour, (r * 1.25, r * 1.25, min(h, r * 2.1)), (r * .3 * math.cos(a), r * .3 * math.sin(a), 0), .25, cuts=3)
            m.hose("food", "#4f7a2c", [(0, 0, min(h, r * 2.1) - .004), (.003, 0, min(h, r * 2.1) + .008)], [.0045, .003], 5)


def cheese_wedge(m, w, d, h):
    tall = min(h, .04)
    m.cut("food", "#e7b53a", [(-w * .42, -d * .46), (w * .44, 0), (-w * .42, d * .46)], tall, soft=.0015)
    m.box("food", "#c98f22", (.003, d * .9, tall), (-w * .42, 0, 0), .001)
    for k in range(5):
        x = -w * .3 + k * w * .12
        m.turned("food", "#c9952a", [(.005 - k * .0005, tall + .0004), (0, tall + .0004)], (x, (k % 2 - .5) * d * .3 * (1 - k / 6), 0), sides=8)


def whisk(m, w, d, h):
    r = min(d, h) * .36
    m.hose("alloy", "#b9bfc4", [(-w * .47, 0, r), (-w * .10, 0, r)], .0055, 8)
    m.turned("alloy", "#8d959c", [(.0065, 0), (.0065, .004)], (-w * .10, 0, r), (0, math.pi / 2, 0), 8)
    for k in range(4):
        a = k * math.pi / 4
        c, s_ = math.cos(a) * r, math.sin(a) * r
        m.hose("alloy", "#d5dadd", [(-w * .10, 0, r), (w * .12, c * .9, r + s_ * .9), (w * .36, c, r + s_), (w * .47, 0, r), (w * .36, -c, r - s_), (w * .12, -c * .9, r - s_ * .9), (-w * .10, 0, r)], .0011, 4)


def rolls(m, w, d, h):
    n = max(1, round(w / .06))
    for k in range(n):
        x = (k - (n - 1) / 2) * w / n
        with m.moved((x, 0, 0), k * .8 + .3):
            high, seed = min(h, .034), m.random.uniform(0, 50)
            bun = dented(m.pebble("crumb", "#d39a57", (min(w / n, .058) * .95, min(d, .05), high), square=.15, cuts=10), lambda x, y, z: .0009 * lumps((x, y, z), .018, seed) - .0030 * math.exp(-(y / .0032) ** 2) * (z > high * .6) * (abs(x) < .017))
            tinted(bun, lambda x, y, z: mixed(mixed("#e8c288", "#b06a2a", z / high * 1.15 - .1 + .25 * lumps((x, y, z), .014, seed)), "#f5e2b6", math.exp(-(y / .0036) ** 2) * (z > high * .6) * (abs(x) < .019)))


def grater(m, w, d, h):
    long = min(w * .7, .15)
    m.box("alloy", "#c9ced2", (long, d * .9, .010), (w * .08, 0, 0), .002)
    for i in range(round(long / .014)):
        for j in (-1, 0, 1):
            m.box("satin", "#5c6368", (.006, .0035, .0003), (w * .08 - long / 2 + .012 + i * .014, j * d * .26 + (i % 2) * .004, .0101), 0)
    m.hose("satin", "#26282d", [(w * .08 - long / 2, -d * .25, .005), (-w * .46, -d * .2, .005), (-w * .46, d * .2, .005), (w * .08 - long / 2, d * .25, .005)], .0045, 7)


def cupcake(m, w, d, h):
    r = min(w, d) * .44
    tall = min(h, r * 2)
    m.turned("matte", m.random.choice(("#d9605a", "#5a8fc0", "#e3b23c")), [(r * .68, 0), (r * .98, tall * .5), (r, tall * .52)], sides=12)
    m.turned("food", "#f6e7dc", [(r, tall * .5), (r * 1.04, tall * .62), (r * .72, tall * .78), (r * .74, tall * .82), (r * .4, tall * .95), (0, tall)], sides=12)
    m.pebble("gloss", "#b3202a", (r * .42, r * .42, r * .38), (0, 0, tall * .96), .1, cuts=2)


def egg(m, w, d, h):
    r = min(w, d, h) * .36
    with m.moved((0, 0, r * .92), m.random.uniform(0, 3), tip=-math.pi / 2):
        m.turned("food", m.random.choice(("#e9c9a8", "#dfb891", "#f7ead8")), [(0, -r * 1.25), (r * .62, -r * .95), (r * .97, -r * .3), (r, .1 * r), (r * .8, r * .7), (r * .42, r * 1.1), (0, r * 1.25)], sides=20)


def bell(m, w, d, h):
    peppers(m, min(w, .058), d, h)


def cotton_reel(m, w, d, h):
    r = min(w, d) * .4
    tall = min(h, .04)
    m.turned("timber", "#d9b67e", [(r, 0), (r, .004), (r * .5, .006), (r * .5, tall - .006), (r, tall - .004), (r, tall), (0, tall)], sides=12)
    m.turned("cloth", m.random.choice(("#c8321f", "#2f74c0", "#3da05a")), [(r * .82, .006), (r * .86, tall / 2), (r * .82, tall - .006)], sides=12)
