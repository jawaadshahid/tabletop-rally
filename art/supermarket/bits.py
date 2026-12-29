"""The smaller things that stand about Ledge Mart: the pallet of drinks, the stock trolley and the three ramps, the displays at the ends
of the shelves, and what is by the door and on the open floor. Each is built once, in the plan's own metres, from where the layout
says its boxes are; fixtures.py has the big cabinets."""
import math
import random

import bmesh
from mathutils import Vector

import goods
import moving
from fixtures import BLACK, CHARCOAL, STEEL, TEAL, more, nothing
from pieces import LABELS, MID, MODELS, Pile, data, mixed, model, on, plan, rect_of, toned
from making import FRONT, RIGHT, U, kraft

for name in ("Banana box", "Sale banner", "Ironing board", "Bread tray", "Stock trolley", "Trolley handle", "Drinks pallet", "Price board", "Loose bottle", "Tin pyramid", "Crisp stand", "Sweet machines",
             "Door mat", "Flower buckets", "Basket stack", "Mop bucket", "Wet floor sign", "Trolley bay", "Bread crates", "Water packs", "Fruit crates", "Dropped carton", "pallet", "truck"):
    MODELS[name] = nothing
KRAFT = ("#b48a56", "#a97f4c", "#bd9460", "#a2784a", "#c09a66")


def carton(m, pick, size, at, turn=0.0, tape=True, colour=None):
    """A brown cardboard box, taped along the middle of its top, with a label on one end."""
    w, d, h = size
    with m.moved(at, turn=turn):
        m.box("board", kraft(colour or pick.choice(KRAFT)), (w, d, h), soft=.004)
        if tape:
            m.box("tape", "#d9c9a0", (w + .002, .05, .0006), (0, 0, h), soft=0)
            for side in (-1, 1):
                m.box("tape", "#d9c9a0", (.0006, .05, .06), (side * (w / 2 + .0006), 0, h - .06), soft=0)
        if pick.random() < .7:
            m.printed_label("barcode", (.09, .045), (pick.uniform(-.25, .25) * w, -d / 2 - .0008, h * pick.uniform(.35, .65)), FRONT)


def sack(p, label, w, long, thick, at, turn=0.0):
    """A full paper sack lying flat, its print up."""
    make, _ = goods.bag(label, w, long, thick * 2, "#22201e", lying=True)
    make(p, (at[0], at[1], at[2] - thick * .0), turn)


# ------------------------------------------------------------------ the three ramps, and the bread tray
@model("ramp")
def ramp(m, s, *_):
    top = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
    low, high = (top[0] + top[3]) / 2, (top[1] + top[2]) / 2
    if low.z > high.z:
        low, high = high, low
        top = [top[1], top[0], top[3], top[2]]
    way, across = (high - low), (top[3] - top[0])
    long, wide, pick = way.length, across.length, random.Random(int(low.x * 100))
    flat, rise = Vector((way.x, way.y, 0)).normalized(), high.z - low.z
    side = Vector((-flat.y, flat.x, 0))
    turn = math.atan2(flat.y, flat.x)
    pitch = math.atan2(rise, Vector((way.x, way.y, 0)).length)
    middle = (low + high) / 2

    def board(material, colour, thick, label=None, inset=0.0, lift=0.0, spin=0):
        """A board lying on the slope, its top `lift` over the road."""
        with m.moved(middle + Vector((0, 0, lift)), turn=turn, tip=pitch):
            m.box(material, colour, (long - inset, wide - inset, thick), (0, 0, -thick), soft=.002)
            if label:
                m.printed_label(label, (long - inset - .02, wide - inset - .02), (0, 0, .0006), spin=spin)
    if s["c"] == "#b48a56":
        # A pile of boxes that somebody has flattened, each pulled a little further out than the one under it; a banana box lies on top.
        n = 16
        for k in range(n):
            reach = long * (1 - (k + 1.9) / n) * math.cos(pitch) - .008 * (k % 2)
            if reach < .05:
                break
            at = high - flat * (reach / 2 + pick.uniform(0, .01)) + side * pick.uniform(-.012, .012)
            with m.moved((at.x, at.y, low.z + k * rise / n), turn=turn + pick.uniform(-.03, .03)):
                m.box("board", kraft(pick.choice(KRAFT)), (reach, wide - pick.uniform(.01, .04), rise / n - .002), soft=.002)
        # The boxes' lids, three of them lapped like tiles, so that a car always runs off the edge of one and never up against it.
        each = long / 3 + .035
        for k in range(3):
            along = -long / 2 + each / 2 + k * (long - each) / 2
            with m.moved(middle, turn=turn, tip=pitch):
                with m.moved((along, pick.uniform(-.006, .006), .001 - .0035 * (k == 0)), turn=pick.uniform(-.015, .015), tip=-.012):
                    m.box("board", kraft("#c69a5c"), (each, wide - .008, .005), (0, 0, -.005), soft=.0015)
                    m.printed_label("banana_box", (each - .008, wide - .016), (0, 0, .0006), spin=2 if flat.x < 0 else 0)
    elif s["c"] == "#d5402a":
        # Boxes of stock in four stacks, each higher than the last, with the sale banner laid over them.
        n = 4
        for k in range(n):
            a, b = low + way * (k / n), low + way * ((k + 1) / n)
            under, at, base = min(a.z, b.z) - .012, (a + b) / 2, 0.0
            heights = []
            while under - base > .32:
                heights.append(pick.choice((.2, .24, .16)))
                base += heights[-1]
            heights.append(under - base)
            base = 0.0
            for i, h in enumerate(heights):
                carton(m, pick, (long / n - pick.uniform(.012, .03), wide - pick.uniform(.02, .05), h - .002), (at.x + pick.uniform(-.006, .006), at.y + pick.uniform(-.008, .008), base), turn + pick.uniform(-.04, .04), tape=i == len(heights) - 1)
                base += h
        board("card", "#f1ece0", .008, "sale_banner", spin=2 if flat.x < 0 else 0)
    else:
        # Sacks of charcoal in steps, and an ironing board out of its wrapper laid down them.
        p = Pile(m)
        for k, y in enumerate((.17, .5, .83)):
            at = high - flat * (long * math.cos(pitch) * y)
            under = high.z - rise * y - .2 * rise
            for i in range(max(0, int(under / .11))):
                sack(p, "charcoal", wide - .04, long * math.cos(pitch) / 3 - .03, .055, (at.x + pick.uniform(-.01, .01), at.y + pick.uniform(-.01, .01), i * .11), turn + math.pi / 2 + pick.uniform(-.06, .06))
        p.done()
        with m.moved(middle, turn=turn, tip=pitch):
            nose = [(long / 2 - .26 + .26 * math.cos(a) ** .9 if abs(a) < 1.57 else long / 2 - .26, (wide / 2 - .005) * math.sin(a)) for a in (i * math.pi / 18 - math.pi / 2 for i in range(19))]
            outline = [(-long / 2, -wide / 2 + .005), *nose, (-long / 2, wide / 2 - .005)]
            m.cut("satin", "#d9dde0", outline, .018, (0, 0, -.018), soft=.004)
            x0, y0, x1, y1 = LABELS["ironing"]
            bm = bmesh.new()
            layer = bm.loops.layers.uv.new("UVMap")
            f = bm.faces.new([bm.verts.new((x * .985, y * .95, .0012)) for x, y in outline])
            for loop in f.loops:
                loop[layer].uv = (x0 + (x1 - x0) * (loop.vert.co.x / long + .5), y0 + (y1 - y0) * (loop.vert.co.y / wide + .5))
            m.faced(m.add(bm, "label", "#ffffff", smooth=False, own_uv=True, as_drawn=True))
            for y in (-wide / 2 + .03, wide / 2 - .03):     # its legs, folded flat underneath
                m.rod("alloy", STEEL, (-long / 2 + .1, y, -.03), (long / 2 - .3, -y, -.03), .008)


@model("tray")
def bread_tray(m, s, *_):
    """A baker's tray, upside down: a lattice of plastic, its rim hanging down at each side."""
    top = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
    low, high = (top[0] + top[3]) / 2, (top[1] + top[2]) / 2
    way, across = high - low, top[3] - top[0]
    long, wide = way.length, across.length
    with m.moved((low + high) / 2, turn=math.atan2(way.y, way.x), tip=math.atan2(way.z, Vector((way.x, way.y, 0)).length)):
        m.box("plastic", "#c8742c", (long + .05, wide, .008), (0, 0, -.008), soft=.002)
        for k in range(9):
            m.box("plastic", "#a85f22", (.006, wide - .06, .0008), ((k - 4) * long / 9, 0, 0), soft=0)
        for y in (-wide / 2 + .008, wide / 2 - .008):
            m.box("plastic", "#c8742c", (long + .05, .016, .05), (0, y, -.05), soft=.004)
        for x in (-long / 2 - .017, long / 2 + .017):
            m.box("plastic", "#c8742c", (.016, wide, .05), (x, 0, -.05), soft=.004)


# ------------------------------------------------------------------ the stock trolley and the pallet of drinks
@more
def stock_trolley():
    x0, y0, x1, y1, _, top = rect_of("Stock trolley")
    top += .004
    m, pick = plan("Stock trolley"), random.Random(31)
    mid, middle = (x0 + x1) / 2, (y0 + y1) / 2
    m.box("satin", "#2f66b3", (x1 - x0, y1 - y0, .03), on(mid, middle, .13), soft=.006)
    for x in (x0 + .09, x1 - .09):
        for y in (y0 + .07, y1 - .07):
            m.turned("rubber", "#2a2c30", [(0, 0), (.05, 0), (.05, .03), (0, .03)], on(x, y + .015, .05), (math.pi / 2, 0, 0), 14)
            m.box("alloy", STEEL, (.05, .05, .035), on(x, y, .1), soft=.004)
    for i, (cx, w) in enumerate(((x0 + (x1 - x0) * .27, (x1 - x0) * .52), (x0 + (x1 - x0) * .76, (x1 - x0) * .44))):
        carton(m, pick, (w - .012, y1 - y0 - .02 - i * .02, top - .16 - .0005), on(cx, middle, .16), pick.uniform(-.02, .02))


@more
def drinks_pallet():
    x0, y0, x1, y1, _, top = rect_of("Drinks pallet")
    top += .004
    m, pick = plan("Drinks pallet"), random.Random(33)
    p = Pile(m)
    mid, middle = (x0 + x1) / 2, (y0 + y1) / 2
    # The pallet itself: three bearers, boards over them and under.
    for y in (y0 + .06, middle, y1 - .06):
        m.box("timber", "#d6c29a", (x1 - x0 - .02, .1, .09), on(mid, y, .022), soft=.003)
    for k in range(7):
        m.box("timber", pick.choice(("#dcc8a0", "#cdb88e", "#e2d0aa")), (.125, y1 - y0 - .01, .022), on(x0 + .075 + k * (x1 - x0 - .15) / 6, middle, .112), soft=.003)
    for x in (x0 + .07, mid, x1 - .07):
        m.box("timber", "#cdb88e", (.1, y1 - y0 - .01, .022), on(x, middle, 0), soft=.003)
    # Four layers of packs in their wrapping: cola on one half, water on the other.
    base, layers, nx, ny = .134, 4, 3, 6
    high, w, d = (top - .012 - base) / layers, (x1 - x0 - .03) / nx, (y1 - y0 - .03) / ny
    for layer in range(layers):
        for i in range(nx):
            for k in range(ny):
                name = "cola_pack" if (k < ny / 2) == (layer % 2 == 0) or layer > 1 and k < ny / 2 else "water_pack"
                body = "#b51c18" if name == "cola_pack" else "#cfe4ee"
                jog = (pick.uniform(-.004, .004), pick.uniform(-.004, .004))
                p.box("gloss", body, (w - .008, d - .008, high - .003), on(x0 + .015 + (i + .5) * w + jog[0], y0 + .015 + (k + .5) * d + jog[1], base + layer * high),
                      front=name if k == ny - 1 else None, side=None)
                if i == nx - 1:                            # the end that faces the camera's right
                    cx, cy, cz = on(x0 + .015 + (i + 1) * w - .003 + jog[0], y0 + .015 + (k + .5) * d + jog[1], base + layer * high)
                    p.printed(name, [(cx, cy - d / 2 + .012, cz + .004), (cx, cy + d / 2 - .012, cz + .004), (cx, cy + d / 2 - .012, cz + high - .008), (cx, cy - d / 2 + .012, cz + high - .008)])
    p.done()
    # A sheet of card over the top layer, which is what cars drive on, and the corner posts that keep the load square.
    m.box("satin", "#8f9ba1", (x1 - x0 - .004, y1 - y0 - .004, .012), on(mid, middle, top - .012), soft=.003)
    for i in range(nx):                                     # wound in film, so that the packs under it show, paler
        for k in range(ny):
            cx, cy = x0 + .015 + (i + .5) * w, y0 + .015 + (k + .5) * d
            cola, haze = k < ny / 2, pick.uniform(-.05, .05)
            m.box("satin", mixed("#c3ccd0", "#a8302a" if cola else "#a9cbdc", .5 + haze), (w - .009, d - .009, .0005), on(cx, cy, top), soft=0)["lies"] = True
            for u in range(6 if cola else 3):               # two dozen can tops to a pack of cola, six caps to one of water
                for v in range(4 if cola else 2):
                    px, py = cx + (u - (2.5 if cola else 1)) * (w - .02) / (6 if cola else 3), cy + (v - (1.5 if cola else .5)) * (d - .02) / (4 if cola else 2)
                    for r, tone, up in (((.024, "#d9dee0", .0007), (.017, "#b7bfc3", .0008)) if cola else ((.042, "#c9dfe9", .0007), (.017, "#5d93c4", .0008))):
                        m.sheet("satin", mixed(tone, "#e4eaec", .25 + haze), [on(px + r * math.cos(q * math.pi / 5), py + r * math.sin(q * math.pi / 5), top + up) for q in range(10)][::-1])["lies"] = True
    for _ in range(26):                                     # and creased where it was pulled tight
        cx, cy, a, long = pick.uniform(x0 + .15, x1 - .15), pick.uniform(y0 + .15, y1 - .15), pick.gauss(.5, .25), pick.uniform(.12, .26)
        dx, dy, t = long / 2 * math.cos(a), long / 2 * math.sin(a), pick.uniform(.0015, .004)
        m.sheet("glint", "#ffffff", [on(cx - dx, cy - dy, top + .0012), on(cx + dy * t * 8, cy - dx * t * 8, top + .0012), on(cx + dx, cy + dy, top + .0012), on(cx - dy * t * 8, cy + dx * t * 8, top + .0012)])["lies"] = True
    for ax, ay, wx, wy in ((mid, y0 + .018, x1 - x0, .036), (mid, y1 - .018, x1 - x0, .036), (x0 + .018, middle, .036, y1 - y0 - .074), (x1 - .018, middle, .036, y1 - y0 - .074)):       # card edging, folded over
        m.box("matte", "#f6f4ec", (wx - .002, wy, .0008), on(ax, ay, top + .0002), soft=0)["lies"] = True
    # Banded down with blue strapping, each band pulled through its buckle; and the depot's paperwork in a pouch.
    for x in (x0 + .3, x1 - .3):
        m.box("satin", "#24272b", (.014, y1 - y0 + .006, .0012), on(x, middle, top + .0003), soft=0)
        m.box("alloy", STEEL, (.03, .022, .004), on(x, y0 + .5, top + .001), soft=.001)
    m.box("satin", "#24272b", (x1 - x0 + .006, .014, .0012), on(mid, y1 - .34, top + .0012), soft=0)
    m.box("alloy", STEEL, (.022, .03, .004), on(x0 + .62, y1 - .34, top + .002), soft=.001)
    with m.moved(on(x0 + .2, y0 + .24, top + .0014), turn=.12):
        m.box("matte", "#f4f1e8", (.22, .3, .0006), (0, 0, 0), soft=0)
        m.printed_label("crate_label", (.18, .072), (0, .09, .0012))
        m.printed_label("barcode", (.12, .06), (.02, -.02, .0012))
        m.printed_label("receipt", (.058, .155), (-.07, -.05, .0016), (0, 0, .5))
        m.box("glint", "#e9f2f5", (.26, .34, .0006), (0, 0, .0022), soft=0)
    with m.moved(on(x1 - .22, y1 - .14, top + .0016), turn=math.pi / 2 - .06):
        m.printed_label("ledge_mart", (.36, .079), (0, 0, 0))
    for at, turn in (((mid - .2, y0 + .9), .3), ((x1 - .18, y0 + .7), -.5), ((x0 + .5, y1 - .7), 1.2)):       # scuffs where boxes were dragged
        m.box("matte", "#9aa3a5", (pick.uniform(.12, .22), .004, .0005), on(*at, top + .0012), soft=0, turn=(0, 0, turn))
    for x in (x0 + .012, x1 - .012):
        for y in (y0 + .012, y1 - .012):
            m.box("card", "#e9e2d0", (.05, .05, top - base - .024), on(x, y, base), soft=.004)
    # A price on a stand, facing the tills, and a bottle that somebody put down.
    bx0, by0, bx1, by1, bz0, bz1 = rect_of("Price board")
    m.box("satin", CHARCOAL, (bx1 - bx0, by1 - by0, .02), on((bx0 + bx1) / 2, (by0 + by1) / 2, bz0), soft=.003)
    m.box("satin", CHARCOAL, (.012, by1 - by0, bz1 - bz0), on(bx0 + .02, (by0 + by1) / 2, bz0), soft=.003)
    m.printed_label("price_board", (by1 - by0 - .03, bz1 - bz0 - .04), on(bx0 + .0268, (by0 + by1) / 2, (bz0 + bz1) / 2 + .01), RIGHT)
    lx0, ly0, lx1, ly1, lz0, _ = rect_of("Loose bottle")
    q = Pile(m)
    goods.put(q, "lemon", on((lx0 + lx1) / 2, (ly0 + ly1) / 2, lz0), .8)
    q.done()


# ------------------------------------------------------------------ at the ends of the shelves
@more
def tin_pyramid():
    x0, y0, x1, y1, _, top = rect_of("Tin pyramid")
    m, pick = plan("Tin pyramid"), random.Random(35)
    p = Pile(m)
    mid, middle, stand = (x0 + x1) / 2, (y0 + y1) / 2, .26
    m.box("satin", "#d8322a", (x1 - x0, y1 - y0, stand), on(mid, middle, 0), soft=.008)
    m.box("satin", "#f6c81f", (x1 - x0 + .004, y1 - y0 + .004, .03), on(mid, middle, stand - .06), soft=.002)
    m.printed_label("price_board", (.2, .2), on(mid, y1 + .0015, .12), FRONT)
    r = .037
    for layer, kind in enumerate(("tomato", "beans", "soup", "tomato")):
        nx, ny = 5 - layer, 8 - layer
        if nx < 1:
            break
        for i in range(nx):
            for k in range(ny):
                if layer == 3 and pick.random() < .3:      # a few have gone: the ones on the floor
                    continue
                goods.put(p, kind, on(mid + (i - (nx - 1) / 2) * 2.06 * r + pick.uniform(-.002, .002), middle + (k - (ny - 1) / 2) * 2.06 * r + pick.uniform(-.002, .002), stand + layer * .0855), pick.uniform(-.5, .5))
    p.done()


@more
def crisp_stand():
    x0, y0, x1, y1, _, top = rect_of("Crisp stand")
    m, pick = plan("Crisp stand", "gondola"), random.Random(37)
    p = Pile(m)
    mid = (x0 + x1) / 2
    m.box("satin", "#f2c230", (x1 - x0, y1 - y0, .1), on(mid, (y0 + y1) / 2, 0), soft=.006)
    for x in (x0 + .012, x1 - .012):
        m.box("satin", "#f2c230", (.024, y1 - y0, top - .1), on(x, (y0 + y1) / 2, .1), soft=.004)
    m.box("satin", "#f2c230", (x1 - x0, .02, top - .1), on(mid, y0 + .01, .1), soft=.003)
    kinds = ("salted", "cheese onion", "vinegar", "prawn")
    for k in range(4):                                      # four steps, the lowest furthest forward, with a row or two of packets on each
        z, front = .16 + k * .26, y1 - .02 - k * .14
        m.box("satin", "#e3b21f", (x1 - x0 - .05, .2, .012), on(mid, front - .1, z - .012), soft=0)
        m.box("satin", "#d8322a", (x1 - x0 - .05, .01, .05), on(mid, front + .004, z - .012), soft=0)
        for row in range(2):
            for i in range(2):
                name = kinds[(k + i + row) % 4]
                goods.GOODS[name][0](p, on(x0 + .115 + i * .17 + pick.uniform(-.01, .01), front - .045 - row * .075, z), pick.uniform(-.12, .12), lean=pick.uniform(.2, .34))
    p.done()


# ------------------------------------------------------------------ by the door
@more
def sweet_machines():
    x0, y0, x1, y1, _, top = rect_of("Sweet machines")
    m, pick = plan("Sweet machines"), random.Random(39)
    p = Pile(m)
    sweets = ("#e23b3b", "#f2c230", "#3f9a55", "#2f66b3", "#f08a2c", "#f4f2ec", "#b24fb0")
    m.box("alloy", STEEL, (.06, y1 - y0 - .06, .03), on((x0 + x1) / 2, (y0 + y1) / 2, 0), soft=.004)
    for k, y in enumerate((y0 + .14, y1 - .14)):
        cx, r = (x0 + x1) / 2, .125
        m.turned("alloy", STEEL, [(0, 0), (.12, 0), (.13, .015), (.035, .04), (.03, .62), (.06, .66), (0, .66)], on(cx, y, 0), sides=20)
        m.box("gloss", "#d5402a", (.21, .21, .22), on(cx, y, .66), soft=.02)
        m.printed_label("coin_slot", (.07, .07), on(cx + .1058, y, .78), RIGHT)
        m.box("alloy", STEEL, (.03, .07, .05), on(cx + .11, y, .68), soft=.006)
        # The globe: sweets to within a hand of the top, and the glass over them.
        for i in range(120):
            a, up = pick.uniform(0, 6.283), pick.uniform(-.7, .62)
            q = r * .86 * math.sqrt(max(0, 1 - up * up)) * math.sqrt(pick.random()) if i % 3 else r * .86 * math.sqrt(max(0, 1 - up * up))
            p.ball("gloss", pick.choice(sweets), .014, on(cx + q * math.cos(a), y + q * math.sin(a), .88 + r + up * r * .86 - .014), rings=4, sides=7)
        m.turned("pane", "#e9f4f7", [(r * math.sin(a), r - r * math.cos(a)) for a in (i * math.pi / 12 for i in range(1, 12))], on(cx, y, .88), sides=20)
        m.turned("gloss", "#d5402a", [(.036, 0), (.042, .01), (.03, .03), (0, .034)], on(cx, y, .88 + 2 * r - .012), sides=18)
    m.printed_label("gumball_sign", (.3, .18), on(x1 - .05, (y0 + y1) / 2, .36), RIGHT)
    m.box("satin", "#b52f22", (.012, .32, .2), on(x1 - .058, (y0 + y1) / 2, .26), soft=.003)
    p.done()


@more
def door_mat():
    x0, y0, x1, y1, _, top = rect_of("Door mat")
    m = plan("Door mat")
    m.box("rubber", "#2a2c30", (x1 - x0 + .02, y1 - y0 + .02, .008), on((x0 + x1) / 2, (y0 + y1) / 2, 0), soft=.003)
    m.printed_label("mat", (y1 - y0, x1 - x0), on((x0 + x1) / 2, (y0 + y1) / 2, .0086), (0, 0, math.pi / 2))
    # Stickers on the floor inside the door, scuffed by a year of wheels.
    p = Pile(m)
    p.disc("floor_fresh", .3, on(2.45, 5.5, .0011), 40, math.radians(118))
    p.disc("floor_deals", .3, on(5.2, 5.45, .0011), 40, math.radians(-8))
    p.done()


@more
def flowers():
    x0, y0, x1, y1, _, top = rect_of("Flower buckets")
    m, pick = plan("Flower buckets"), random.Random(41)
    p = Pile(m)
    blooms = (("#e23b6a", "#f4a6bd"), ("#f2c230", "#f7e08a"), ("#f4f2ec", "#f2c230"), ("#e8731c", "#f6b06a"), ("#b24fb0", "#dba3da"))
    for k in range(4):
        cx, cy = x0 + .14 + k * (x1 - x0 - .28) / 3, (y0 + y1) / 2
        m.turned("plastic", "#1f2124", [(0, 0), (.095, 0), (.125, .26), (.13, .26), (.13, .275), (.118, .275), (.09, .012), (0, .012)], on(cx, cy, 0), sides=20)
        for b in range(3):
            a = b * 2.1 + k
            bx, by = cx + .05 * math.cos(a), cy + .05 * math.sin(a)
            lean = (math.cos(a) * .25, math.sin(a) * .25)
            petal, heart = blooms[(k + b) % len(blooms)]
            # A sleeve of paper, and the heads that show over it.
            paper = pick.choice(("#f1ece0", "#cfe3d2", "#f7d9d0"))
            foot, brim = [[on(bx + lean[0] * s + r * math.cos(q * math.pi / 7), by + lean[1] * s + r * math.sin(q * math.pi / 7), z + (.018 * (q % 2) if s else 0)) for q in range(15)] for s, r, z in ((0, .022, .1), (.3, .082, .4))]
            for q in range(14):
                p.face("matte", [foot[q + 1], foot[q], brim[q], brim[q + 1]], paper, smooth=True)
                p.face("matte", [foot[q], foot[q + 1], brim[q + 1], brim[q]], paper, smooth=True)
            for f in range(9):
                fa, fr = f * 2.4, .062 * math.sqrt((f + .4) / 9)
                at = on(bx + lean[0] * .31 + fr * math.cos(fa), by + lean[1] * .31 + fr * math.sin(fa), .425 - .3 * fr + .008 * (f % 2))
                p.ball("matte", petal, .026, at, (1, 1, .55), 5, 10)
                p.ball("matte", heart, .011, (at[0], at[1], at[2] + .02), (1, 1, .7), 3, 6)
            for f in range(4):
                fa = f * 1.57 + b
                p.face("leafy", [on(bx, by, .3), on(bx + .09 * math.cos(fa - .25), by + .09 * math.sin(fa - .25), .4), on(bx + .13 * math.cos(fa), by + .13 * math.sin(fa), .36)], "#3f8f3a")
    p.done()


@more
def water_packs():
    m = plan("Stacked goods")
    p = Pile(m)
    x0, y0, x1, y1, _, top = rect_of("Water packs")
    wide, deep, high = x1 - x0 - .02, (y1 - y0) / 3 - .012, top / 2 - .003
    for i in range(2):
        for k in range(3):
            # Six bottles shrunk into a pack: the wrap is tight over their shoulders, so from above a pack is six caps in six dimples.
            cx, cy, z = (x0 + x1) / 2, y0 + (k + .5) * (y1 - y0) / 3, i * top / 2
            p.box("gloss", "#cfe4ee", (wide, deep, high * .7), on(cx, cy, z), front="water_pack" if k == 2 else None)
            for u in (-1, 1):
                for v in (-1, 0, 1):
                    bx, by = cx + u * wide * .25, cy + v * deep * .32
                    if i == 1:
                        p.lathe("gloss", "#d9ecf4", [(wide * .23, high * .66), (wide * .21, high * .78), (.016, high * .93), (.016, high * .95)], on(bx, by, z), 12)
                        p.lathe("satin", "#1f6fae", [(.0165, high * .93), (.0165, high), (0, high)], on(bx, by, z), 10)
                    else:
                        p.lathe("gloss", "#d9ecf4", [(wide * .23, high * .66), (wide * .21, high * .78), (.016, high * .93)], on(bx, by, z), 8)
    p.done()


# ------------------------------------------------------------------ on the open floor
def basket(m, at, turn=0.0, colour="#d5402a", handles=True):
    """A shopping basket: plastic, wider at the top, with two wire handles folded down."""
    w, d, h, t = .44, .3, .22, .006
    with m.moved(at, turn=turn):
        m.box("plastic", colour, (w - .05, d - .05, t), (0, 0, 0), soft=0)
        for size, where, lean in (((w, t, h), (0, -d / 2 + .012, 0), (.1, 0)), ((w, t, h), (0, d / 2 - .012, 0), (-.1, 0)), ((t, d, h), (-w / 2 + .012, 0, 0), (0, -.1)), ((t, d, h), (w / 2 - .012, 0, 0), (0, .1))):
            m.box("plastic", colour, size, where, soft=.002, turn=(lean[0], lean[1], 0))
        for size, where in (((w + .05, .014, .012), (0, -d / 2 - .012, h - .012)), ((w + .05, .014, .012), (0, d / 2 + .012, h - .012)), ((.014, d + .05, .012), (-w / 2 - .012, 0, h - .012)), ((.014, d + .05, .012), (w / 2 + .012, 0, h - .012))):
            m.box("plastic", colour, size, where, soft=.004)
        if handles:
            for side in (-1, 1):
                m.hose("satin", BLACK, [(-w / 2 + .07, side * (d / 2 - .0), h), (-w / 2 + .09, side * .03, h + .006), (w / 2 - .09, side * .03, h + .006), (w / 2 - .07, side * (d / 2 - .0), h)], .006, 6)


@more
def baskets():
    x0, y0, x1, y1, _, top = rect_of("Basket stack")
    m, pick = plan("Basket stack"), random.Random(45)
    m.box("satin", CHARCOAL, (x1 - x0, y1 - y0, .04), on((x0 + x1) / 2, (y0 + y1) / 2, 0), soft=.004)
    n = 9
    for k in range(n):
        basket(m, on((x0 + x1) / 2 + pick.uniform(-.006, .006), (y0 + y1) / 2 + pick.uniform(-.006, .006), .04 + k * (top - .04 - .22) / (n - 1)), pick.uniform(-.03, .03), handles=k == n - 1)


@more
def mop_and_signs():
    m, pick = plan("Cleaning"), random.Random(47)
    x0, y0, x1, y1, _, top = rect_of("Mop bucket")
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    m.turned("plastic", "#f2c230", [(0, 0), (.12, 0), (.148, top), (.142, top), (.115, .012), (0, .012)], on(cx, cy, 0), sides=20)
    m.turned("liquid", "#7f8a86", [(0, top * .6), (.133, top * .6)], on(cx, cy, 0), sides=20)
    m.box("plastic", "#e3b21f", (.16, .13, .1), on(cx + .03, cy - .06, top - .02), soft=.01)
    m.rod("timber", "#d8c9a6", on(cx - .04, cy + .04, .04), on(cx - .3, cy - .34, 1.12), .012)
    for k in range(14):
        a = k * .45
        m.rod("cloth", "#e9e6dc", on(cx - .04, cy + .04, .05), on(cx - .04 + .06 * math.cos(a), cy + .04 + .06 * math.sin(a), .2 + .03 * (k % 3)), .007, 5)
    for i in range(2):
        x0, y0, x1, y1, _, top = rect_of("Wet floor sign", i)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        turn = (.5, -.35)[i]
        for side in (-1, 1):                               # an A of two boards, hinged at the top
            with m.moved(on(cx, cy, 0), turn=turn):
                with m.moved((0, side * .1, 0), roll=side * .17):
                    m.box("plastic", "#f6c81f", (.26, .012, top), (0, 0, 0), soft=.006)
                    m.printed_label("wet_floor", (.24, .39), (0, side * .0068, top * .55), (math.pi / 2, 0, math.pi if side > 0 else 0))
    # What was dropped in the dairy aisle: a carton on its side and the milk that has run out of it, and a jar of jam in pieces.
    spec = data["hazards"]
    p = Pile(m)

    def dome(finish, colour, cx, cy, rx, ry, high, wander, turn=0.0, wavy=.05):
        """One round of something spilt: thickest in the middle, thin at its edge, which is never quite a circle."""
        phases = [wander.uniform(0, 6.3) for _ in range(2)]
        sides, rings = 48, ((.0, 1), (.5, .95), (.8, .68), (.94, .32), (1, 0))
        cos, sin = math.cos(turn), math.sin(turn)

        def spot(share, k):
            a = k * 2 * math.pi / sides
            reach = 1 + wavy * math.sin(2 * a + phases[0]) + wavy * .7 * math.sin(3 * a + phases[1])
            x, y = rx * share * reach * math.cos(a), ry * share * reach * math.sin(a)
            return on(cx + x * cos - y * sin, cy + x * sin + y * cos)[:2]
        for (r0, h0), (r1, h1) in zip(rings, rings[1:]):
            for k in range(sides):
                a, b = (*spot(r0, k), .0012 + high * h0), (*spot(r0, k + 1), .0012 + high * h0)
                c, d = (*spot(r1, k + 1), .0012 + high * h1), (*spot(r1, k), .0012 + high * h1)
                p.face(finish, [a, c, d] if r0 == 0 else [a, b, c, d], colour, smooth=True)

    def run(blobs, cell=.006, grow=0.0):
        """Rounds of something wet that have run together into one puddle with one edge.
        Each is (x, y, half long, half wide, turn). Gives quads of (x, y, how far in from the edge: 0 at it, 1 well inside)."""
        K = 1.5

        def depth(x, y):                                    # the log of the rounds added up: nought on the edge
            total = 0.0
            for bx, by, rx, ry, turn in blobs:
                cos, sin = math.cos(turn), math.sin(turn)
                u, v = ((x - bx) * cos + (y - by) * sin) / (rx + grow), (-(x - bx) * sin + (y - by) * cos) / (ry + grow)
                total += math.exp(-K * min(u * u + v * v, 40))
            return (math.log(max(total, 1e-30)) + K) / K
        x0, x1 = min(b[0] - 1.8 * max(b[2], b[3]) for b in blobs) - grow * 2, max(b[0] + 1.8 * max(b[2], b[3]) for b in blobs) + grow * 2
        y0, y1 = min(b[1] - 1.8 * max(b[2], b[3]) for b in blobs) - grow * 2, max(b[1] + 1.8 * max(b[2], b[3]) for b in blobs) + grow * 2
        nx, ny = int((x1 - x0) / cell) + 2, int((y1 - y0) / cell) + 2
        deep = [[depth(x0 + i * cell, y0 + j * cell) for j in range(ny)] for i in range(nx)]
        moved = {}

        def corner(i, j):
            if deep[i][j] >= 0:
                return x0 + i * cell, y0 + j * cell, deep[i][j]
            if (i, j) not in moved:                         # just outside: slide it down the slope onto the edge
                x, y = x0 + i * cell, y0 + j * cell
                for _ in range(4):
                    d, e = depth(x, y), cell * .05
                    gx, gy = (depth(x + e, y) - d) / e, (depth(x, y + e) - d) / e
                    g = gx * gx + gy * gy
                    if g < 1e-12:
                        break
                    step = max(-cell * 1.2, min(cell * 1.2, -d / math.sqrt(g)))
                    x, y = x + step * gx / math.sqrt(g), y + step * gy / math.sqrt(g)
                moved[i, j] = (x, y, 0.0)
            return moved[i, j]
        for i in range(nx - 1):
            for j in range(ny - 1):
                if max(deep[i][j], deep[i + 1][j], deep[i][j + 1], deep[i + 1][j + 1]) >= 0:
                    yield [corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j)]

    def pool(finish, colour, blobs, high, lip=.3, cell=.006):
        """A puddle: flat on top, round at its edge."""
        for quad in run(blobs, cell):
            corners = [on(x, y, .0012 + high * math.sqrt(1 - (1 - min(1, s / lip)) ** 2)) for x, y, s in quad]
            if len({(round(c[0], 5), round(c[1], 5)) for c in corners}) == 4:
                p.face(finish, corners, colour, smooth=True)

    def wet(colour, blobs, grow):
        """The floor dark with wet for a finger's width round a puddle."""
        bm = bmesh.new()
        for quad in run(blobs, .01, grow):
            if len({(round(x, 5), round(y, 5)) for x, y, _ in quad}) == 4:
                bm.faces.new([bm.verts.new(on(x, y, .0007)) for x, y, _ in quad])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0005)
        m.add(bm, "gloss", colour, as_drawn=True)["lies"] = True
    milk, jam = spec["milk"], spec["jam"]
    mx, my, jx, jy = milk["x"] * U + MID[0], milk["y"] * U + MID[1], jam["x"] * U + MID[0], jam["y"] * U + MID[1]
    mw, md = milk["halfX"] * U, milk["halfY"] * U
    # Milk out of the carton on its side: it has run both ways along the cabinet's foot and a tongue of it out into the road.
    lake = [(mx - .82 * mw, my + .01, .055, .05, 0), (mx - .58 * mw, my, .085, .07, 0), (mx - .3 * mw, my - .01, .1, .082, 0), (mx, my, .11, .09, .2), (mx + .3 * mw, my + .005, .1, .075, -.2),
            (mx + .58 * mw, my, .085, .066, 0), (mx + .8 * mw, my - .015, .06, .05, 0), (mx - .4 * mw, my + .1, .05, .034, .9), (mx + .12 * mw, my + .105, .06, .03, 1.2), (mx + .16 * mw, my + .16, .034, .024, 1.3),
            (mx + .62 * mw, my + .075, .04, .03, .5), (mx - .7 * mw, my - .07, .04, .03, -.4)]
    wet("#6f7a80", lake, .02)
    pool("liquid", "#fdfdf8", lake, .003)
    for k, (dx, dy, r) in enumerate(((.46, .05, .014), (.5, -.03, .009), (-.44, .12, .011), (-.3, -.13, .012), (.2, .215, .008), (.03, -.13, .01), (-.12, .17, .007))):
        dome("liquid", "#fdfdf8", mx + dx, my + dy, r, r * .8, .0016, random.Random(20 + k))
    # Jam goes nowhere: a thick middle where the jar landed, and arms thrown out from it.
    splat, throw = [(jx - .01, jy, .115, .078, .15)], random.Random(7)
    for k in range(8):
        a = k * math.pi / 4 + throw.uniform(-.25, .25)
        far, long = throw.uniform(.1, .16), throw.uniform(.034, .058)
        splat.append((jx - .01 + far * math.cos(a), jy + far * .66 * math.sin(a), long, long * throw.uniform(.42, .6), math.atan2(.66 * math.sin(a), math.cos(a))))
        if k % 3 == 0:
            splat.append((jx - .01 + (far + long * 1.15) * math.cos(a), jy + (far + long * 1.15) * .66 * math.sin(a), long * .4, long * .3, math.atan2(.66 * math.sin(a), math.cos(a))))
    pool("gloss", "#9a1626", splat, .009, .45, .004)
    for k, (dx, dy, r) in enumerate(((.27, .06, .017), (.3, -.04, .011), (-.27, .09, .014), (-.21, -.13, .018), (.1, .15, .011), (-.02, -.16, .009), (.22, .14, .008))):
        dome("gloss", "#9a1626", jx + dx, jy + dy, r, r * .85, .004, random.Random(40 + k))
    for k in range(9):                                      # the fruit in it
        a = k * 2.4
        p.ball("gloss", "#7a0f1c", .009 + .003 * (k % 3), on(jx + .12 * math.cos(a) * (.4 + .2 * (k % 3)), jy + .07 * math.sin(a) * (.4 + .2 * (k % 2)), .006), (1, 1, .7), 6, 10)
    x0, y0, x1, y1, _, top = rect_of("Dropped carton")
    with m.moved(on((x0 + x1) / 2, (y0 + y1) / 2, .045), turn=.35):
        m.box("satin", "#f4f4ef", (.19, .09, .09), (0, 0, -.045), soft=.004)
        m.printed_label("milk_semi", (.09, .1575), (.01, 0, .0456), (0, 0, math.pi / 2))
        m.turned("satin", "#2f8f4a", [(0, 0), (.013, 0), (.013, .012), (0, .012)], (-.095, .0, -.012), (0, -math.pi / 2, 0), 10)
    # The jar: its bottom half still standing in the jam, its lid a little way off, and the rest in pieces.
    p.lathe("gloss", "#8d1423", [(.0, .0), (.031, .0), (.031, .026), (.0, .03)], on(jx - .05, jy + .03, .008), 14)             # what is left in it
    p.lathe("glass", "#bfd9cf", [(.032, 0), (.035, .008), (.035, .034), (.0338, .034), (.0338, .008)], on(jx - .05, jy + .03, .006), 14)
    p.lathe("satin", "#c8322f", [(.036, 0), (.036, .014), (.03, .016), (0, .016)], on(jx + .21, jy - .09, 0), 14)
    shards = random.Random(8)
    for k in range(11):
        a = k * 2.3 + shards.uniform(0, 1)
        sx, sy, long = jx - .05 + (.07 + .05 * shards.random()) * math.cos(a), jy + .03 + (.06 + .05 * shards.random()) * math.sin(a), shards.uniform(.014, .034)
        tip = on(sx + long * math.cos(a + 1), sy + long * math.sin(a + 1), .0125 + shards.uniform(0, .006))
        low = [on(sx, sy, .0125), on(sx + long * .7 * math.cos(a + 2.6), sy + long * .7 * math.sin(a + 2.6), .0125)]
        p.face("glass", [low[0], low[1], tip], "#e9f3ee")
        p.face("glass", [low[1], low[0], tip], "#cfe2da")
    p.done()


@model("Waste bin")
def waste_bin(m, s, w, d, h):
    r = w / 2
    m.turned("plastic", "#5a6066", [(0, 0), (r * .86, 0), (r, .02), (r, h - .03), (r * 1.04, h - .03), (r * 1.04, h), (r * .93, h), (r * .9, h - .12)], sides=24)
    m.turned("gloss", "#17181b", [(r * .96, h - .012), (r * 1.07, h - .02), (r * 1.08, h - .1), (r * 1.05, h - .11)], sides=24)
    m.turned("gloss", "#17181b", [(0, h * .55), (r * .5, h * .6), (r * .92, h - .02)], sides=24)


@more
def trolley_bay():
    x0, y0, x1, y1, _, top = rect_of("Trolley bay")
    m = plan("Trolley bay")
    p = Pile(m)
    # Three trolleys pushed into one another, their handles towards the door, between two rails.
    for k in range(3):
        cx, cy, _ = on((x0 + x1) / 2, y0 + .5 + k * .27, 0)
        moving.trolley_into(m, p, (cx, cy, 0), math.pi / 2, long=.36, wide=.15, handle="#0f7a6c")
    for x in (x0, x1):
        moving.wire(p, on(x, y0, .5), on(x, y1, .5), .014, "#b9bfc4", "alloy")
        for y in (y0 + .03, (y0 + y1) / 2, y1 - .03):
            moving.wire(p, on(x, y, 0), on(x, y, .5), .014, "#b9bfc4", "alloy")
    p.done()


@more
def crates():
    m, pick = plan("Crates"), random.Random(49)
    p = Pile(m)
    x0, y0, x1, y1, _, top = rect_of("Bread crates")
    for i in range(2):
        for k in range(4):
            cy = y0 + (i + .5) * (y1 - y0) / 2
            wide, long, z = x1 - x0 - .01, (y1 - y0) / 2 - .02, k * .11
            for size, at in (((wide, .012, .1), (0, -long / 2 + .006)), ((wide, .012, .1), (0, long / 2 - .006)), ((.012, long, .1), (-wide / 2 + .006, 0)), ((.012, long, .1), (wide / 2 - .006, 0))):
                m.box("plastic", "#2c62a6", size, on((x0 + x1) / 2 + at[0], cy + at[1], z), soft=.003)
            m.box("plastic", "#234f88", (wide - .02, long - .02, .008), on((x0 + x1) / 2, cy, z), soft=0)
        for q in range(4):                                  # the top one still full: tin loaves, side by side
            ly = cy + (q - 1.5) * (long - .03) / 4
            p.box("matte", "#b9793a", (wide - .05, .092, .07), on((x0 + x1) / 2, ly, 3 * .11 + .009))
            for h, (inset, colour) in enumerate(((.0, "#c4843f"), (.012, "#cf9450"), (.03, "#d8a463"))):
                p.box("matte", colour, (wide - .05 - inset, .092 - inset, .012), on((x0 + x1) / 2, ly, 3 * .11 + .079 + h * .011))
    x0, y0, x1, y1, _, top = rect_of("Fruit crates")
    w, d, n = x1 - x0, (y1 - y0), 3
    for k in range(n):
        z = k * top / n
        for size, at in (((w, .012, top / n - .01), (0, -d / 2 + .006)), ((w, .012, top / n - .01), (0, d / 2 - .006)), ((.012, d, top / n - .01), (-w / 2 + .006, 0)), ((.012, d, top / n - .01), (w / 2 - .006, 0))):
            m.box("plastic", "#2f8f4a", size, on((x0 + x1) / 2 + at[0], (y0 + y1) / 2 + at[1], z), soft=.003)
        m.box("plastic", "#27783e", (w - .02, d - .02, .01), on((x0 + x1) / 2, (y0 + y1) / 2, z), soft=0)
    goods.heap(p, pick, "green apples", x0 + .02, -(y1 - .02), x1 - .02, -(y0 + .02), top - top / n + .012, 2)
    p.done()
