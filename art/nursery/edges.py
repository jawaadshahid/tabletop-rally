"""What lines the road where it runs over the floor: some four hundred toys, no two stretches of road alike. Each fills the box that cars hit."""
import itertools
import math

from making import FRONT, U, toned
from moving import beam
from furniture import BUTTER, CORAL, CREAM, LILAC, PINK, SAGE, SKY, book, star_shape, studs
from pieces import BEECH, OAK, mixed, model
from making import ring

WOODS = [BEECH, "#e3c08c", "#d9a970"]
PAINTS = [CORAL, BUTTER, SKY, SAGE, CREAM, LILAC, PINK]
TITLES = ["OWL AND OTTER", "TEN TIRED TEDDIES", "WHO WOKE THE WHALE?", "MUD!", "THE HAT THAT HICCUPED", "GOODNIGHT GUMBOOTS", "A PEAR FOR A BEAR", "ONE MORE STORY"]


COVERS = ["#5d8f7f", "#c9674f", "#4f7f9c", "#d79a45", "#7d6fa8", "#b9586a", "#6d8a5a"]
books = itertools.count()                               # taken in turn, so that no two alike lie near each other


def lying_book(m, w, d, h):
    turn = next(books)
    c = COVERS[turn * 3 % len(COVERS)]
    book(m, w, d, h, c, "")
    m.text("matte", "#fbf1dc", TITLES[turn * 3 % len(TITLES)], min(.0119, d * .24), (0, 0, h + .0006), wide=w * .82)
    for k in (-1, 1):                                                   # bands on its spine
        m.box("matte", "#fbf1dc", (.004, .0012, h - .004), (k * w * .36, -d / 2, .002), 0)


def crayon(m, w, d, h):
    """A fat wax one, as thick as the box is deep."""
    r, c = min(d, h) / 2 - .001, m.random.choice(["#d25a4a", "#e2a23c", "#4f8fb8", "#6aa36d", "#8b76b8", "#dd7f94", "#4b9c9a"])
    a, b = -w / 2, w / 2
    m.turned("satin", c, [(0, 0), (r, 0), (r, w * .86), (r * .62, w * .87), (r * .34, w - .002), (0, w)], (a, 0, r + .0005), (0, math.pi / 2, 0), sides=11)
    m.turned("card", toned(c, 1.12, .25), [(r + .0006, w * .10), (r + .0006, w * .74)], (a, 0, r + .0005), (0, math.pi / 2, 0), sides=11)
    for t in (.14, .70):
        m.turned("satin", "#35302c", [(r + .0010, w * t - .003), (r + .0010, w * t + .003)], (a, 0, r + .0005), (0, math.pi / 2, 0), sides=11)
    del b


def inlaid(m, w, d, h, over):
    """What is painted along the top of a plain bar, seen from above: stars, spots, moons or stripes."""
    kind, n = m.random.randrange(4), max(2, round(w / (d * 1.5)))
    for i in range(n):
        x, r = -w / 2 + (i + .5) * w / n, d * .27
        circle = [(r * math.cos(a), r * math.sin(a)) for a in (k * math.pi / 7 for k in range(14))]
        moon = [(r * math.cos(a), r * math.sin(a)) for a in (.7 + k * 4.9 / 9 for k in range(10))] + [(r * .42 + r * .72 * math.cos(a), r * .72 * math.sin(a)) for a in (5.1 - k * 3.9 / 6 for k in range(7))]
        shape = star_shape(r * 1.15) if kind == 0 else circle if kind == 1 else moon if kind == 2 else [(-r * .3, -d * .42), (r * .3, -d * .42), (r * .3, d * .42), (-r * .3, d * .42)]
        m.flat("satin", over, shape, (x, 0, h + .0006), (0, 0, m.random.uniform(-.2, .2) if kind == 0 else 0))


def plank_block(m, w, d, h):
    c = m.random.choice(PAINTS)
    m.box("timber", m.random.choice(WOODS), (w, d, h), soft=.004, steps=2)
    if m.random.random() < .6:
        m.box("satin", c, (w * .30, d + .0012, h + .0008), (m.random.choice((-1, 0, 1)) * w * .30, 0, 0), .004, steps=2)
    else:
        inlaid(m, w, d, h, c)


def arches(m, w, d, h):
    """A bridge block over its own cut-out."""
    c, r, n = m.random.choice(PAINTS), h * .62, max(1, round(w / .13))
    outline = [(w / 2, 0), (w / 2, h), (-w / 2, h), (-w / 2, 0)]
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        q = min(r, w / n * .38)
        outline += [(x - q * math.cos(a), q * math.sin(a)) for a in (math.pi * k / 10 for k in range(11))]
    m.cut("satin", c, outline, d, (0, d / 2, 0), FRONT)
    inlaid(m, w, d, h, CREAM if c != CREAM else CORAL)


def foam_bar(m, w, d, h):
    c = m.random.choice(["#7fa9c9", "#8fb7a4", "#e6b655", "#d98a76", "#a797cf"])
    m.box("plastic", c, (w, d, h), soft=.012, steps=3)
    inlaid(m, w, d, h, CREAM)


def toy_bricks(m, w, d, h):
    n, left = max(1, round(w / .10)), -w / 2
    for i in range(n):
        c, long = m.random.choice([CORAL, BUTTER, SKY, SAGE, CREAM]), w / n
        m.box("gloss", c, (long - .0014, d, h - .006), (left + long / 2, 0, 0), .003, steps=2)
        studs(m, toned(c, 1.05), (left + .002, -d / 2, h - .006), (long - .004, 0, 0), (0, d, 0), pitch=.0275, r=.0088, high=.006, sides=6)
        left += long


def fence(m, w, d, h):
    """Farmyard fence, on feet."""
    n = max(2, round(w / .055))
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        m.cut("satin", "#f3ecdd", [(-.012, 0), (.012, 0), (.012, h - .012), (0, h), (-.012, h - .012)], .010, (x, .005, 0), FRONT)
    for z in (.30, .66):
        m.box("satin", "#e6dcc6", (w, .008, .010), (0, .009, h * z), .001)
    m.box("felt", "#7d9f68", (w, d * .8, .007), soft=.002)


def hedge(m, w, d, h):
    n = max(3, round(w / .030))
    m.box("felt", "#5f8453", (w, d * .8, h * .72), soft=.010, steps=2)
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        m.pebble("felt", ("#7ea06a", "#6d9160", "#8fb078")[i % 3], (w / n * 1.35, d * m.random.uniform(.86, 1.0), h * m.random.uniform(.5, .62)), (x, m.random.uniform(-.002, .002), h * .42), square=.1, cuts=1)
        if i % 3 == 1:
            m.pebble("matte", (PINK, BUTTER, CREAM)[i // 3 % 3], (.010, .010, .008), (x, -d * .22, h * .90), square=0, cuts=1)


def chimes(m, w, d, h):
    """A xylophone: its bars across it, on two rails."""
    n = max(3, round(w / .034))
    for y in (-1, 1):
        m.box("timber", BEECH, (w, .010, h * .70), (0, y * d * .30, 0), .002)
    rainbow = ["#cf5a4b", "#e08a4a", "#e6b655", "#83ab7c", "#5f9fae", "#5f82b5", "#8c78b4"]
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        m.box("alloy", rainbow[i % 7], (w / n - .006, d * (1 - .22 * i / n), .008), (x, 0, h * .70), .0025)


def bolster(m, w, d, h):
    """A long knitted sausage of a snake, or its middle."""
    r, c = min(d, h) / 2, m.random.choice(["#8fb0a0", "#d99a7c", "#8fa9c6", "#d9b45e"])
    m.hose("knit", c, [(-w / 2 + r * .15, 0, r), (-w / 2 + r * .5, 0, r), *[(-w / 2 + w * t, 0, r) for t in (.2, .4, .6, .8)], (w / 2 - r * .5, 0, r), (w / 2 - r * .15, 0, r)], [r * .45, r * .85, r, r, r, r, r * .85, r * .45], sides=11)
    for t in (-.28, 0, .28):
        m.turned("knit", CREAM, [(r * 1.015, -.008), (r * 1.015, .008)], (w * t, 0, r), (0, math.pi / 2, 0), sides=11)


# ---- small ones, about as long as they are deep
def cube(m, w, d, h):
    c = m.random.choice(PAINTS)
    m.box("timber", m.random.choice(WOODS), (w, d, h), soft=.0035)
    kind = m.random.random()
    t = (0, 0, m.view - math.pi / 2)
    if kind < .45:
        m.text("satin", c if c != CREAM else CORAL, m.random.choice("abcdefghjkmnprstuvw23456789"), w * .52, (0, 0, h + .0005), t)
    elif kind < .7:
        m.flat("satin", c, star_shape(w * .36), (0, 0, h + .0005), t)


def painted_cube(m, w, d, h):
    m.box("satin", m.random.choice(PAINTS), (w, d, h), soft=.005)


def drum(m, w, d, h):
    r, c = min(w, d) / 2, m.random.choice([CORAL, SKY, SAGE, LILAC])
    m.turned("satin", c, [(r * .94, .004), (r * .94, h - .006)], sides=10)
    m.turned("satin", CREAM, [(r, 0), (r, .008), (r * .94, .009)], sides=10)
    m.turned("satin", CREAM, [(r * .94, h - .012), (r, h - .011), (r, h - .002), (r * .92, h), (r * .90, h - .003), (0, h - .003)], sides=10)


def cup(m, w, d, h):
    """A stacking cup, upside down."""
    r, c = min(w, d) / 2, m.random.choice(["#d9745f", "#e6b655", "#6f9fc2", "#86ab86", "#9d8cc0", "#5fa6a0"])
    m.turned("plastic", c, [(r, 0), (r, .005), (r * .94, .006), (r * .80, h - .004), (r * .74, h), (0, h)], sides=14)
    m.turned("plastic", toned(c, 1.12), [(r * .5, h + .0008), (0, h + .0008)], sides=14)


def wool(m, w, d, h):
    r, c = min(w, d) / 2, m.random.choice(["#d98a76", "#7f9fb8", "#d9b45e", "#93b28f", "#a797cf"])
    m.pebble("knit", c, (2 * r, 2 * r, min(h, 2 * r)), (0, 0, 0), square=0, cuts=3)
    for k in range(3):
        a = k * 1.05
        q = r * .98
        m.hose("knit", toned(c, 1.1), [(q * math.cos(t) * math.cos(a), q * math.cos(t) * math.sin(a), min(h, 2 * r) * .5 + min(h, 2 * r) * .5 * math.sin(t)) for t in (math.pi * j / 8 for j in range(6))], .0022, sides=3)


def tree(m, w, d, h):
    grown = m.random.uniform(.78, 1.12)                                  # no two the same height or girth
    r, h = min(w, d) / 2 * m.random.uniform(.84, 1), h * grown
    m.turned("timber", OAK, [(0, 0), (r * .55, 0), (r * .55, .006), (.006, .008), (.006, h * .4)], sides=11)
    c = toned(m.random.choice(["#6d9160", "#86a873", "#5a8a6c", "#7a9a52", "#4f7f62"]), m.random.uniform(.92, 1.08))
    m.turned("satin", c, [(r, h * .24), (r * .95, h * .30), (r * .5, h * .72), (r * .1, h * 1.08), (0, h * 1.09)], sides=14)


def pebble_toy(m, w, d, h):
    """A plump wooden bird."""
    c = m.random.choice([CORAL, SKY, BUTTER, SAGE])
    m.pebble("satin", c, (w, d * .86, h * .92), square=.15, cuts=2)
    m.pebble("satin", CREAM, (w * .5, d * .88, h * .44), (w * .10, 0, .001), square=0, cuts=2)
    m.turned("satin", "#e0913f", [(.006, 0), (0, .012)], (w * .46, 0, h * .56), (0, math.pi / 2, 0), sides=8)
    for y in (-1, 1):
        m.pebble("gloss", "#221c18", (.006, .006, .006), (w * .30, y * d * .30, h * .64), square=0, cuts=1)


# ---- more of what lies about a baby's room, so that few stretches of road show the same thing twice
LAID = (0, math.pi / 2, 0)                                 # something turned, lying along the road's edge
SOFT = ["#8fc4d9", "#e9a9b4", "#a8d0a6", "#f0cf7e", "#b9a6d3", "#f2b48a"]


def bottle(m, w, d, h):
    """A feeding bottle on its side: a collar and a teat."""
    r, c = min(d, h) / 2 - .001, m.random.choice(SOFT)
    m.turned("gloss", "#f4f1e8", [(0, 0), (r * .9, 0), (r, w * .04), (r, w * .56), (r * .8, w * .62)], (-w / 2, 0, r + .0005), LAID, sides=12)
    m.turned("plastic", c, [(r * 1.04, w * .60), (r * 1.04, w * .72), (r * .7, w * .74)], (-w / 2, 0, r + .0005), LAID, sides=12)
    m.turned("satin", "#e8c9a0", [(r * .62, w * .74), (r * .5, w * .84), (r * .2, w * .88), (r * .17, w * .97), (0, w)], (-w / 2, 0, r + .0005), LAID, sides=10)


def rattle(m, w, d, h):
    """Two balls on a handle."""
    r = min(d, h) / 2 - .001
    m.rod("timber", BEECH, (-w / 2 + r, 0, r), (w / 2 - r, 0, r), r * .30, 8)
    for k in (-1, 1):
        m.pebble("satin", m.random.choice(PAINTS), (2 * r, 2 * r, 2 * r), (k * (w / 2 - r), 0, 0), square=0, cuts=2)
    m.turned("satin", CREAM, [(r * .46, -.005), (r * .46, .005)], (0, 0, r), LAID, sides=8)


def abacus(m, w, d, h):
    """Beads on a rail between two posts."""
    r, z = min(d, h) * .34, h * .56
    for k in (-1, 1):
        m.box("timber", BEECH, (.012, d * .9, h), (k * (w / 2 - .006), 0, 0), .003)
    m.rod("timber", OAK, (-w / 2, 0, z), (w / 2, 0, z), .0035, 6)
    n = max(3, int((w - .04) / (r * 1.5)))
    for i in range(n):
        m.pebble("satin", m.random.choice(PAINTS), (r * 1.4, 2 * r, 2 * r), (-w / 2 + .02 + (i + .5) * (w - .04) / n, 0, z - r), square=0, cuts=1)


def boat(m, w, d, h):
    """A bath boat that came along: hull, cabin and funnel."""
    c = m.random.choice([CORAL, SKY, BUTTER, SAGE])
    m.pebble("plastic", c, (w, d * .9, h * .5), square=.45, cuts=2)
    m.box("plastic", CREAM, (w * .34, d * .55, h * .3), (-w * .06, 0, h * .46), .004)
    m.turned("plastic", "#d9584a", [(d * .13, 0), (d * .13, h * .26), (0, h * .26)], (-w * .06, 0, h * .75), sides=8)


def hairbrush(m, w, d, h):
    """A soft brush: a wooden back and a head of bristles."""
    m.pebble("timber", BEECH, (w * .5, d * .8, h * .5), (w * .22, 0, 0), square=.2, cuts=2)
    m.pebble("timber", BEECH, (w * .52, d * .32, h * .38), (-w * .22, 0, h * .04), square=.3, cuts=2)
    m.pebble("felt", CREAM, (w * .42, d * .66, h * .5), (w * .22, 0, h * .46), square=.5, cuts=2)


def ring_row(m, w, d, h):
    """Stacking rings off their peg, leaning one on the next."""
    r = min(d, h) / 2
    t, n, first = r * .28, max(2, int(w / (r * 1.15))), m.random.randrange(len(PAINTS))
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        m.hose("plastic", PAINTS[(first + i * 3) % len(PAINTS)], [(x + r * .35 * math.sin(a), (r - t) * math.cos(a), r + (r - t) * math.sin(a)) for a in (j * math.pi / 4 for j in range(8))], t, sides=5, closed=True)


def muslin(m, w, d, h):
    """A cloth, folded in three and a little askew."""
    c = m.random.choice(["#f3ead8", "#dbe7e4", "#f1d9d2", "#e3dcef"])
    for i in range(3):
        m.box("felt", toned(c, 1 - .05 * i), (w - .012 * i, d * (.96 - .05 * i), h / 3 - .001), (.004 * (i - 1), .003 * (1 - i), i * h / 3), .006, turn=(0, 0, .03 * (i - 1)), steps=2)


def duck(m, w, d, h):
    """A bath duck."""
    m.pebble("gloss", "#f2c53d", (w * .9, d * .8, h * .6), square=.1, cuts=2)
    m.pebble("gloss", "#f2c53d", (w * .5, d * .5, h * .5), (w * .2, 0, h * .45), square=0, cuts=2)
    m.turned("satin", "#e8833a", [(.007, 0), (0, .012)], (w * .43, 0, h * .68), LAID, sides=6)
    for y in (-1, 1):
        m.turned("gloss", "#221c18", [(0, 0), (.0025, .0012), (0, .0032)], (w * .34, y * d * .13, h * .78), (y * -1.1, 0, 0), sides=6)


def ring_stack(m, w, d, h):
    """Three rings on their peg."""
    r, first = min(w, d) / 2, m.random.randrange(len(PAINTS))
    m.turned("timber", BEECH, [(0, 0), (r * .9, 0), (r * .9, .006), (r * .16, .008), (r * .16, h), (0, h)], sides=10)
    for i in range(3):
        z, rr = .008 + i * h * .27, r * (.95 - .2 * i)
        m.turned("plastic", PAINTS[(first + i * 2) % len(PAINTS)], [(rr * .45, z + h * .03), (rr * .8, z), (rr, z + h * .12), (rr * .8, z + h * .24), (rr * .45, z + h * .21)], sides=10)


def sippy(m, w, d, h):
    """A beaker with a spout and two handles."""
    r, c = min(w, d) / 2 * .72, m.random.choice(SOFT)
    m.turned("plastic", c, [(r * .85, 0), (r, h * .1), (r, h * .62)], sides=12)
    m.turned("plastic", CREAM, [(r * 1.05, h * .6), (r * 1.05, h * .72), (r * .6, h * .82), (r * .3, h * .84), (r * .22, h), (0, h)], sides=12)
    for k in (-1, 1):
        m.hose("plastic", c, [(k * r, 0, h * .5), (k * r * 1.38, 0, h * .45), (k * r * 1.38, 0, h * .2), (k * r, 0, h * .15)], r * .12, sides=5)


def spinning_top(m, w, d, h):
    r, c = min(w, d) / 2, m.random.choice(PAINTS)
    m.turned("satin", c, [(0, 0), (r * .15, h * .05), (r, h * .5), (r * .85, h * .62), (r * .2, h * .7), (r * .12, h), (0, h)], sides=12)
    m.turned("satin", CREAM, [(r * 1.005, h * .47), (r * 1.005, h * .53)], sides=12)


def sorter_shape(m, w, d, h):
    """A piece from a shape sorter: a star, a triangle or a cross."""
    r, c, kind = min(w, d) / 2, m.random.choice(PAINTS), m.random.randrange(3)
    outline = star_shape(r) if kind == 0 else [(r * math.cos(a), r * math.sin(a)) for a in (m.view + k * 2 * math.pi / 3 for k in range(3))] if kind == 1 else \
        [(x * r, y * r) for x, y in ((.33, 1), (-.33, 1), (-.33, .33), (-1, .33), (-1, -.33), (-.33, -.33), (-.33, -1), (.33, -1), (.33, -.33), (1, -.33), (1, .33), (.33, .33))]
    m.cut("satin", c, outline, h * .7)


def dummy(m, w, d, h):
    """A dummy: its shield, its teat and the ring to hold it by."""
    r, c = min(w, d) / 2, m.random.choice(SOFT)
    m.pebble("plastic", c, (w * .9, d * .6, h * .28), square=.3, cuts=2)
    m.turned("satin", "#e8c9a0", [(r * .26, 0), (r * .36, h * .3), (0, h * .5)], (0, 0, h * .26), sides=8)
    m.hose("plastic", toned(c, .85), [(r * .5 * math.cos(a), -d * .32 + r * .5 * math.sin(a), h * .1) for a in (j * math.pi / 4 for j in range(8))], r * .09, sides=4, closed=True)


def soft_ball(m, w, d, h):
    r = min(w, d, h) / 2
    m.pebble("felt", m.random.choice(PAINTS), (2 * r, 2 * r, 2 * r), square=0, cuts=2)
    m.turned("felt", CREAM, [(r * 1.01, r * .9), (r * 1.01, r * 1.1)], sides=12)


def bootee(m, w, d, h):
    """A knitted bootee with a turned-down cuff."""
    c = m.random.choice(["#d98a76", "#7f9fb8", "#d9b45e", "#93b28f", "#a797cf", "#f3ead8"])
    m.pebble("knit", c, (w * .92, d * .62, h * .5), square=.2, cuts=2)
    m.turned("knit", c, [(d * .26, h * .3), (d * .27, h * .82)], (-w * .2, 0, 0), sides=10)
    m.turned("knit", CREAM, [(d * .30, h * .72), (d * .31, h * .92), (d * .24, h * .94)], (-w * .2, 0, 0), sides=10)



# Where each belongs, along the lap: (what a spot has to satisfy, long ones, small ones).
ZONES = [
    (lambda x, y: x > 6.1 and y > 3.0, [foam_bar, crayon, rattle, ring_row, muslin], [drum, cup, soft_ball, duck, ring_stack]),
    (lambda x, y: x > 5.3 and y > 5.0, [crayon, lying_book, chimes, abacus, bottle, hairbrush], [cube, cup, painted_cube, sippy, dummy, spinning_top]),
    (lambda x, y: x > 5.2 and y > 1.5, [toy_bricks, plank_block, arches, abacus, boat], [toy_bricks, cube, sorter_shape, spinning_top]),
    (lambda x, y: x > 5.2, [hedge, fence, plank_block, arches], [tree, pebble_toy, sorter_shape, cube]),
    (lambda x, y: y < 2.5 and x > 2.2, [bolster, plank_block, muslin, rattle, bottle], [wool, pebble_toy, bootee, soft_ball, dummy]),
    (lambda x, y: x < 2.2 and y < 3.4, [arches, toy_bricks, plank_block, boat, ring_row], [toy_bricks, cube, drum, sorter_shape, ring_stack]),
    (lambda x, y: 3.3 < x < 5.3 and y < 5.35, [fence, plank_block, hedge, boat], [tree, cube, pebble_toy, duck]),
    (lambda x, y: x < 2.7 and y < 5.0, [chimes, crayon, bolster, hairbrush, abacus, muslin], [cup, wool, drum, bootee, sippy, soft_ball]),
    (lambda x, y: True, [lying_book, plank_block, arches, bottle, rattle, ring_row], [cube, painted_cube, drum, spinning_top, duck, dummy]),
]
LONG, SMALL = ([*dict.fromkeys(f for zone in ZONES for f in zone[k])] for k in (1, 2))
placed = []                                                # what stands where already


@model("Edge block")
def edge(m, s, w, d, h):
    """What belongs here, if there is none like it within a metre; or else whatever is furthest from its like."""
    x, y = s["x"] * U + 4.1, s["y"] * U + 3.15
    is_long = w > 1.45 * d
    away = lambda f: min((math.hypot(x - a, y - b) for a, b, g in placed if g is f), default=9)
    fits = [f for f in next((a, b) for where, a, b in ZONES if where(x, y))[not is_long] if away(f) > 1]
    make = m.random.choice(fits) if fits else max(LONG if is_long else SMALL, key=away)
    placed.append((x, y, make))
    m.chosen = make.__name__
    make(m, w, d, h)
