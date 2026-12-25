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
    m.turned("satin", c, [(0, 0), (r, 0), (r, w * .86), (r * .62, w * .87), (r * .34, w - .002), (0, w)], (a, 0, r + .0005), (0, math.pi / 2, 0), sides=14)
    m.turned("card", toned(c, 1.12, .25), [(r + .0006, w * .10), (r + .0006, w * .74)], (a, 0, r + .0005), (0, math.pi / 2, 0), sides=14)
    for t in (.14, .70):
        m.turned("satin", "#35302c", [(r + .0010, w * t - .003), (r + .0010, w * t + .003)], (a, 0, r + .0005), (0, math.pi / 2, 0), sides=14)
    del b


def plank_block(m, w, d, h):
    c = m.random.choice(PAINTS)
    m.box("timber", m.random.choice(WOODS), (w, d, h), soft=.004, steps=2)
    if m.random.random() < .6:
        m.box("satin", c, (w * .30, d + .0012, h + .0008), (m.random.choice((-1, 0, 1)) * w * .30, 0, 0), .004, steps=2)


def arches(m, w, d, h):
    """A bridge block over its own cut-out."""
    c, r, n = m.random.choice(PAINTS), h * .62, max(1, round(w / .13))
    outline = [(w / 2, 0), (w / 2, h), (-w / 2, h), (-w / 2, 0)]
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        q = min(r, w / n * .38)
        outline += [(x - q * math.cos(a), q * math.sin(a)) for a in (math.pi * k / 10 for k in range(11))]
    m.cut("satin", c, outline, d, (0, d / 2, 0), FRONT)


def foam_bar(m, w, d, h):
    c = m.random.choice(["#7fa9c9", "#8fb7a4", "#e6b655", "#d98a76", "#a797cf"])
    m.box("plastic", c, (w, d, h), soft=.012, steps=3)


def toy_bricks(m, w, d, h):
    n, left = max(1, round(w / .10)), -w / 2
    for i in range(n):
        c, long = m.random.choice([CORAL, BUTTER, SKY, SAGE, CREAM]), w / n
        m.box("gloss", c, (long - .0014, d, h - .006), (left + long / 2, 0, 0), .003, steps=2)
        studs(m, toned(c, 1.05), (left + .002, -d / 2, h - .006), (long - .004, 0, 0), (0, d, 0), pitch=.0275, r=.0088, high=.006, sides=7)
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
    m.hose("knit", c, [(-w / 2 + r * .15, 0, r), (-w / 2 + r * .5, 0, r), *[(-w / 2 + w * t, 0, r) for t in (.2, .4, .6, .8)], (w / 2 - r * .5, 0, r), (w / 2 - r * .15, 0, r)], [r * .45, r * .85, r, r, r, r, r * .85, r * .45], sides=14)
    for t in (-.28, 0, .28):
        m.turned("knit", CREAM, [(r * 1.015, -.008), (r * 1.015, .008)], (w * t, 0, r), (0, math.pi / 2, 0), sides=14)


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
    m.turned("satin", c, [(r * .94, .004), (r * .94, h - .006)], sides=16)
    m.turned("satin", CREAM, [(r, 0), (r, .008), (r * .94, .009)], sides=16)
    m.turned("satin", CREAM, [(r * .94, h - .012), (r, h - .011), (r, h - .002), (r * .92, h), (r * .90, h - .003), (0, h - .003)], sides=16)


def cup(m, w, d, h):
    """A stacking cup, upside down."""
    r, c = min(w, d) / 2, m.random.choice(["#d9745f", "#e6b655", "#6f9fc2", "#86ab86", "#9d8cc0", "#5fa6a0"])
    m.turned("plastic", c, [(r, 0), (r, .005), (r * .94, .006), (r * .80, h - .004), (r * .74, h), (0, h)], sides=18)
    m.turned("plastic", toned(c, 1.12), [(r * .5, h + .0008), (0, h + .0008)], sides=18)


def wool(m, w, d, h):
    r, c = min(w, d) / 2, m.random.choice(["#d98a76", "#7f9fb8", "#d9b45e", "#93b28f", "#a797cf"])
    m.pebble("knit", c, (2 * r, 2 * r, min(h, 2 * r)), (0, 0, 0), square=0, cuts=3)
    for k in range(3):
        a = k * 1.05
        q = r * .98
        m.hose("knit", toned(c, 1.1), [(q * math.cos(t) * math.cos(a), q * math.cos(t) * math.sin(a), min(h, 2 * r) * .5 + min(h, 2 * r) * .5 * math.sin(t)) for t in (math.pi * j / 10 for j in range(7))], .0022, sides=3)


def tree(m, w, d, h):
    r = min(w, d) / 2
    m.turned("timber", OAK, [(0, 0), (r * .55, 0), (r * .55, .006), (.006, .008), (.006, h * .4)], sides=14)
    c = m.random.choice(["#6d9160", "#86a873", "#5a8a6c"])
    m.turned("satin", c, [(r, h * .24), (r * .95, h * .30), (r * .5, h * .72), (r * .1, h * 1.08), (0, h * 1.09)], sides=18)


def pebble_toy(m, w, d, h):
    """A plump wooden bird."""
    c = m.random.choice([CORAL, SKY, BUTTER, SAGE])
    m.pebble("satin", c, (w, d * .86, h * .92), square=.15, cuts=3)
    m.pebble("satin", CREAM, (w * .5, d * .88, h * .44), (w * .10, 0, .001), square=0, cuts=2)
    m.turned("satin", "#e0913f", [(.006, 0), (0, .012)], (w * .46, 0, h * .56), (0, math.pi / 2, 0), sides=8)
    for y in (-1, 1):
        m.pebble("gloss", "#221c18", (.006, .006, .006), (w * .30, y * d * .30, h * .64), square=0, cuts=1)


# Where each belongs, along the lap: (what a spot has to satisfy, long ones, small ones).
ZONES = [
    (lambda x, y: x > 6.1 and y > 3.0, [foam_bar, foam_bar, crayon], [drum, cup, painted_cube]),
    (lambda x, y: x > 5.3 and y > 5.0, [crayon, lying_book, crayon, chimes], [cube, cup, painted_cube]),
    (lambda x, y: x > 5.2 and y > 1.5, [toy_bricks, toy_bricks, plank_block], [toy_bricks, cube]),
    (lambda x, y: x > 5.2, [hedge, fence, hedge], [tree, pebble_toy]),
    (lambda x, y: y < 2.5 and x > 2.2, [bolster, plank_block, bolster], [wool, pebble_toy, wool]),
    (lambda x, y: x < 2.2 and y < 3.4, [arches, toy_bricks, plank_block], [toy_bricks, cube, drum]),
    (lambda x, y: 3.3 < x < 5.3 and y < 5.35, [fence, plank_block, hedge], [tree, cube, pebble_toy]),
    (lambda x, y: x < 2.7 and y < 5.0, [chimes, crayon, bolster], [cup, wool, drum]),
    (lambda x, y: True, [lying_book, plank_block, lying_book, arches], [cube, cube, painted_cube, drum]),
]


@model("Edge block")
def edge(m, s, w, d, h):
    x, y = s["x"] * U + 4.1, s["y"] * U + 3.15
    long, small = next((a, b) for where, a, b in ZONES if where(x, y))
    m.random.choice(long if w > 1.45 * d else small)(m, w, d, h)
