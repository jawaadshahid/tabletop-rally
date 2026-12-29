"""What Ledge Mart sells: every packet, tin, bottle and fruit, each a few faces added to a Pile (pieces.py), and ways to fill a shelf
with them. Sizes are those of the real things; the printing is on textures/labels.png (make_labels.py)."""
import math

from pieces import LABELS, toned

WHITE, STEEL, GLASS = "#f4f4ef", "#c3c8cc", "#dfe9e6"


def _third(rgb, k):
    return [min(1, c * k) for c in toned(rgb)]


# ------------------------------------------------------------------ one of each. Every one is given the Pile, where the middle of its
# foot is, and how far it is turned; and says nothing. `SIZES` has how wide, deep and high each is.
def box(front, w, d, h, side, top=None, side_print=None, back=True):
    def make(p, at, turn=0.0):
        p.box("matte", side, (w, d, h), at, turn, front=front, back=front if back else None, top=top, side=side_print)
    return make, (w, d, h)


def flat_box(top, w, d, h, side):
    """A box that lies on its back, its printing up."""
    def make(p, at, turn=0.0):
        p.box("matte", side, (w, d, h), at, turn, top=top)
    return make, (w, d, h)


def tin(label, r=.037, h=.085, sides=12):
    def make(p, at, turn=0.0):
        p.lathe("alloy", STEEL, [(r, 0), (r, h), (r * .93, h), (r * .9, h - .003), (r * .62, h - .003), (r * .58, h - .0015), (0, h - .0015)], at, sides)
        p.wrap(label, r + .0004, .012, h - .012, at, sides, front=.25, turn=turn)
    return make, (2 * r, 2 * r, h)


def jar(label, lid, inside, r=.035, h=.115, sides=12):
    def make(p, at, turn=0.0):
        p.lathe("gloss", inside, [(r * .9, 0), (r, .008), (r, h * .78), (r * .8, h * .86), (r * .8, h * .9)], at, sides)
        p.lathe("satin", lid, [(r * .84, h * .88), (r * .84, h), (0, h)], at, sides)
        p.wrap(label, r + .0004, h * .2, h * .2 + .05, at, sides, arc=min(5.5, .05 * 224 / 96 / r), turn=turn)
    return make, (2 * r, 2 * r, h)


def bottle(label, body, cap, r=.05, h=.32, sides=12, finish="gloss", arc=2 * math.pi, band=(.3, .6), neck=.3):
    def make(p, at, turn=0.0):
        p.lathe(finish, body, [(r * .88, 0), (r, .012), (r, h * .68), (r * .78, h * .8), (r * neck, h * .9), (r * neck, h * .955)], at, sides)
        p.lathe("satin", cap, [(r * neck * 1.15, h * .945), (r * neck * 1.15, h), (0, h)], at, sides)
        p.wrap(label, r + .0005, h * band[0], h * band[1], at, sides, arc=arc, turn=turn)
    return make, (2 * r, 2 * r, h)


def carton(label, w, h, cap):
    """Milk or juice: square, with a roof and a screw cap."""
    def make(p, at, turn=0.0):
        body = h * .82
        p.box("satin", WHITE, (w, w, body), at, turn, front=label, back=label)
        cos, sin = math.cos(turn), math.sin(turn)
        q = lambda x, y, z: (at[0] + x * cos - y * sin, at[1] + x * sin + y * cos, at[2] + z)
        a, b = w / 2, h - body
        for s in (-1, 1):                                   # the roof's two slopes, and its two gable ends
            p.face("satin", [q(-a, s * a, body), q(a, s * a, body), q(a, 0, h), q(-a, 0, h)][::-s], WHITE)
            p.face("satin", [q(s * a, -a, body), q(s * a, a, body), q(s * a, 0, h)][::s], WHITE)
        p.face("satin", [q(-a, -.004, h), q(a, -.004, h), q(a, .004, h), q(-a, .004, h)], _third(WHITE, .9))
        p.lathe("satin", cap, [(.013, 0), (.013, .012), (0, .012)], q(0, -a * .5, body + b * .5 - .004), 8)
    return make, (w, w, h)


def pot(lid, colour, r=.032, h=.07):
    def make(p, at, turn=0.0):
        p.lathe("satin", colour, [(r * .78, 0), (r, h), (0, h)], at, 10)
        p.disc(lid, r * .97, (at[0], at[1], at[2] + h + .0006), 10, turn)
    return make, (2 * r, 2 * r, h)


def tub(lid, colour, r=.06, h=.09):
    def make(p, at, turn=0.0):
        p.lathe("satin", colour, [(r * .86, 0), (r, h * .9), (r * 1.03, h * .9), (r * 1.03, h), (0, h)], at, 14)
        p.disc(lid, r, (at[0], at[1], at[2] + h + .0006), 14, turn)
    return make, (2 * r * 1.03, 2 * r * 1.03, h)


def bag(label, w, h, d, colour, lying=False):
    """A packet blown up like a pillow and crimped at both ends: crisps standing, frozen peas lying down."""
    def make(p, at, turn=0.0, lean=.12):
        x0, y0, x1, y1 = LABELS[label]
        n, cos, sin = 6, math.cos(turn), math.sin(turn)

        def spot(i, k, side):
            u, v = i / n, k / n
            fat = d / 2 * (1 - abs(2 * u - 1) ** 2.4) * (1 - abs(2 * v - 1) ** 3) ** .7 + .0015
            x, across, up = (u - .5) * w, side * fat, v * h
            if lying:
                x, y, z = x, (v - .5) * h, d / 2 + side * fat
            else:
                x, y, z = x, -across + lean * up, up
            return at[0] + x * cos - y * sin, at[1] + x * sin + y * cos, at[2] + z
        for i in range(n):
            for k in range(n):
                uv = lambda a, b: (x0 + (x1 - x0) * a / n, y0 + (y1 - y0) * b / n)
                front = [spot(i, k, 1), spot(i + 1, k, 1), spot(i + 1, k + 1, 1), spot(i, k + 1, 1)]
                p.face("label", front, "#ffffff", [uv(i, k), uv(i + 1, k), uv(i + 1, k + 1), uv(i, k + 1)], smooth=True)
                if not lying:
                    p.face("satin", [spot(i, k, -1), spot(i, k + 1, -1), spot(i + 1, k + 1, -1), spot(i + 1, k, -1)], colour, smooth=True)
    return make, ((w, h, d) if lying else (w, d, h))


GOODS = {
    "hoops": box("cereal_hoops", .19, .065, .253, "#e8a51c", side_print=None), "flakes": box("cereal_flakes", .19, .065, .253, "#2a62ab"), "choco": box("cereal_choco", .19, .065, .253, "#6a361c"),
    "muesli": box("muesli", .165, .06, .22, "#2f6b3f"), "pasta": box("pasta", .12, .05, .16, "#1f3f7a"), "rice": box("rice", .12, .05, .16, "#2f8f4a"),
    "washing": box("washing", .21, .1, .28, "#0f8fb0"), "crackers": box("crackers", .09, .09, .12, "#c8322f"), "tea": box("tea", .16, .08, .1, "#9a1f18"),
    "biscuits": box("biscuits", .2, .055, .125, "#2a4f9a"),
    "tomato": tin("tin_tomato"), "beans": tin("tin_beans"), "soup": tin("tin_soup"), "peach": tin("tin_peach"), "corn": tin("tin_corn"), "tuna": tin("tin_tuna", .043, .045),
    "coconut": tin("tin_coconut"),
    "jam": jar("jar_jam", "#c8322f", "#8a1626"), "honey": jar("jar_honey", "#e8b02a", "#c9861c"), "pickle": jar("jar_pickle", "#e9e2c0", "#5a4a22"),
    "peanut": jar("jar_peanut", "#2a4f9a", "#b9803a"), "coffee": jar("jar_coffee", "#1c1c1f", "#3a2418", .04, .14),
    "cola": bottle("bottle_cola", "#2a1410", "#c8201c"), "lemon": bottle("bottle_lemon", "#e9e6b8", "#f6dc3a"), "water": bottle("bottle_water", "#cfe6f2", "#2f7fc0", finish="glass"),
    "ketchup": bottle("bottle_ketchup", "#b3261e", "#f4f4ef", .034, .2, arc=3.4, band=(.22, .62), neck=.42), "oil": bottle("bottle_oil", "#b9a83a", "#2f4a1c", .034, .27, arc=3.4, band=(.2, .5)),
    "washup": bottle("bottle_washup", "#7fe0a2", "#f4f4ef", .034, .24, arc=3.4, band=(.2, .52), neck=.4), "bleach": bottle("bottle_bleach", "#1f5fae", "#c8322f", .042, .26, arc=2.9, band=(.2, .56), neck=.45),
    "whole": carton("milk_whole", .09, .225, "#1f5fae"), "semi": carton("milk_semi", .09, .225, "#2f8f4a"), "skim": carton("milk_skim", .09, .225, "#c8322f"),
    "orange juice": carton("juice_orange", .075, .21, "#e8731c"), "apple juice": carton("juice_apple", .075, .21, "#4f8f2a"),
    "straw": pot("yog_straw", "#f4f4ef"), "vanilla": pot("yog_vanilla", "#f4f4ef"), "blue": pot("yog_blue", "#f4f4ef"), "natural": pot("yog_plain", "#f4f4ef"),
    "butter": flat_box("butter", .11, .055, .035, "#e9c84a"), "cheese": flat_box("cheese", .13, .065, .04, "#e89a1c"), "eggs": flat_box("eggs", .15, .075, .065, "#cdbb96"),
    "pizza": flat_box("pizza", .25, .25, .032, "#1d6b3a"), "fish": flat_box("fishfingers", .2, .114, .035, "#1f5fae"), "lollies": flat_box("lollies", .2, .114, .05, "#18a7b8"),
    "ice vanilla": tub("ice_vanilla", "#f1ead2"), "ice choc": tub("ice_choc", "#f1ead2"), "ice straw": tub("ice_straw", "#f1ead2"),
    "peas": bag("peas", .16, .2, .045, "#2f9a4f", lying=True), "chips": bag("chips", .16, .2, .05, "#d8322a", lying=True),
    "salted": bag("crisps_salted", .14, .19, .055, "#b8241e"), "cheese onion": bag("crisps_cheese", .14, .19, .055, "#23783a"), "vinegar": bag("crisps_vinegar", .14, .19, .055, "#185aa3"),
    "prawn": bag("crisps_prawn", .14, .19, .055, "#c8406a"),
    "bar choc": flat_box("bar_choc", .1, .035, .014, "#5a2f8a"), "bar nut": flat_box("bar_nut", .1, .035, .014, "#c8322f"), "bar mint": flat_box("bar_mint", .1, .035, .014, "#1d8f6a"),
    "bar caramel": flat_box("bar_caramel", .1, .035, .014, "#e8961c"), "bar wafer": flat_box("bar_wafer", .1, .035, .014, "#2a4f9a"), "bar fruit": flat_box("bar_fruit", .1, .035, .014, "#e2567a"),
    "gum": flat_box("gum", .06, .035, .012, "#18a7b8"),
}


def put(p, name, at, turn=0.0):
    GOODS[name][0](p, at, turn)


def size(name):
    return GOODS[name][1]


def facings(p, pick, kinds, x0, x1, y, z, deep, room=None, away=1, spare=.012, gaps=.07, block=(2, 4), tight=False):
    """A shelf filled from x0 to x1: its front edge at `y`, `deep` towards the back (the way `away` points along y: 1 for a shelf that
    faces the player). Each kind in turn takes a few facings side by side, row behind row, with now and then a gap where one has been
    bought. `room` is how much height there is: taller things are left out."""
    x, k = x0 + pick.uniform(.004, .02), pick.randrange(len(kinds))
    tried, was = 0, x
    while x < x1 - .03:
        name = kinds[k % len(kinds)]
        k += 1
        tried, was = (tried + 1 if x == was else 0), x
        if tried > len(kinds):                              # nothing left is narrow enough
            break
        w, d, h = size(name)
        if room and h > room:
            continue
        for _ in range(pick.randint(*block)):
            if x + w > x1:
                break
            rows = max(1, int(deep / (d + spare)))
            sold = pick.random() < gaps
            for row in range(rows):
                if sold and row == 0 or pick.random() < gaps * .4 * row:
                    continue
                jog = pick.uniform(-.004, .004)
                put(p, name, (x + w / 2 + jog * .5, y + away * (d / 2 + .008 + row * (d + spare) + abs(jog)), z), (0 if away > 0 else math.pi) + pick.uniform(-.06, .06))
            x += w + spare
        x += 0 if tight else pick.choice((0, 0, .01, .03))


# ------------------------------------------------------------------ fruit and vegetables
def apple(colour, blush):
    def make(p, at, pick):
        r = pick.uniform(.034, .039)
        turn = pick.uniform(0, 6.3)
        p.ball("peel", colour, r, at, (1, 1, .88), 6, 12, lambda up, round_: blush if math.sin(round_ * 6.283 + turn) > .2 and up < .75 else colour, turn)
        p.lathe("matte", "#5a4020", [(.0016, 0), (.0012, .014), (0, .014)], (at[0] + pick.uniform(-.004, .004), at[1], at[2] + 2 * r * .86), 4)
        return r
    return make


def citrus(colour, r0, r1, long=1.0):
    def make(p, at, pick):
        r = pick.uniform(r0, r1)
        p.ball("peel", colour, r, at, (long, 1, .96), 6, 11, turn=pick.uniform(0, 3.1))
        p.lathe("matte", "#4d7a2a", [(.0035, 0), (0, .002)], (at[0], at[1], at[2] + 2 * r * .955), 5)
        return r
    return make


def tomato_(p, at, pick):
    r = pick.uniform(.03, .035)
    p.ball("gloss", "#d8322a", r, at, (1, 1, .85), 6, 11)
    for k in range(5):
        a = k * 1.2566 + at[0] * 40
        p.face("leafy", [(at[0], at[1], at[2] + 2 * r * .86), (at[0] + .012 * math.cos(a - .3), at[1] + .012 * math.sin(a - .3), at[2] + 2 * r * .84), (at[0] + .017 * math.cos(a), at[1] + .017 * math.sin(a), at[2] + 2 * r * .8)], "#3f8f3a")
    return r


def melon(p, at, pick):
    r = pick.uniform(.105, .12)
    p.ball("peel", "#2f7a3a", r, at, (1.12, 1, .96), 7, 14, lambda up, round_: "#2f7a3a" if int(round_ * 14) % 2 else "#1f5a2a", pick.uniform(0, 3.1))
    return r


def lettuce(p, at, pick):
    r = pick.uniform(.065, .075)
    turn = pick.uniform(0, 6.3)
    for i, (share, green) in enumerate(((1, "#5fa83a"), (.8, "#79bf4a"), (.56, "#a3d867"), (.3, "#cfe89a"))):
        p.ball("leafy", green, r * share, (at[0], at[1], at[2] + r * (1 - share) * 1.5), (1, 1, .62 + .1 * i), 4, 9, lambda up, round_, g=green, i=i: _third(g, .86 + .28 * ((int(round_ * 9) + i) % 2)), turn + i)
    return r * .8


def pepper(colour):
    def make(p, at, pick):
        r = pick.uniform(.036, .042)
        p.ball("gloss", colour, r, at, (1, 1, 1.25), 6, 10, turn=pick.uniform(0, 6.3))
        p.lathe("leafy", "#3f7f2f", [(.007, 0), (.004, .016), (0, .016)], (at[0], at[1], at[2] + 2 * r * 1.2), 5)
        return r
    return make


def potato(p, at, pick):
    r = pick.uniform(.03, .04)
    p.ball("matte", pick.choice(("#b8935a", "#a9824c", "#c4a069")), r, at, (pick.uniform(1.2, 1.5), 1, .8), 6, 11, turn=pick.uniform(0, 3.1))
    return r


def banana_hand(p, at, pick):
    """Four or five fingers from one stalk."""
    turn = pick.uniform(-.5, .5) + math.pi / 2
    for f in range(pick.randint(4, 5)):
        fan, n = (f - 2) * .2, 7
        rings = []
        for i in range(n + 1):
            t = i / n
            bend = t * 1.5 - .75
            along, lift = .085 * math.sin(bend) + .06, .05 * (1 - math.cos(bend)) + .012 + .004 * f
            aside = (f - 2) * .026 * (.35 + .65 * math.sin(math.pi * min(1, t * 1.1)))
            radius = .0155 * (.35 + .65 * math.sin(math.pi * (.08 + .84 * t)) ** .6)
            cx, cy = along * math.cos(turn + fan * .3) - aside * math.sin(turn), along * math.sin(turn + fan * .3) + aside * math.cos(turn)
            rings.append([(at[0] + cx + radius * math.cos(a) * -math.sin(turn), at[1] + cy + radius * math.cos(a) * math.cos(turn), at[2] + lift + radius * math.sin(a)) for a in (k * math.pi / 3 for k in range(6))])
        for i, (a, b) in enumerate(zip(rings, rings[1:])):
            colour = "#5a4a20" if i == n - 1 else "#7a8f2a" if i == 0 else "#f0cf3a"
            for k in range(6):
                p.face("peel", [a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k]], colour, smooth=True)
    return .05


def carrot_bunch(p, at, pick):
    turn = pick.uniform(-.4, .4)
    for f in range(5):
        a = turn + (f - 2) * .16
        cx, cy = at[0] + (f - 2) * .022, at[1]
        tip = (cx + .16 * math.sin(a), cy - .16 * math.cos(a), at[2] + .012 + .004 * (f % 2))
        ring = [(cx + .014 * math.cos(k * 1.047) * math.cos(a), cy + .014 * math.cos(k * 1.047) * math.sin(a), at[2] + .016 + .014 * math.sin(k * 1.047) + .006 * (f % 2)) for k in range(6)]
        for k in range(6):
            p.face("peel", [ring[k], ring[(k + 1) % 6], tip], "#f0862a", smooth=True)
        for g in range(3):
            b = a + (g - 1) * .5
            p.face("leafy", [(cx - .004, cy, at[2] + .02), (cx + .004, cy, at[2] + .02), (cx - .09 * math.sin(b) + .012, cy + .09 * math.cos(b), at[2] + .03 + .01 * g), (cx - .09 * math.sin(b) - .012, cy + .09 * math.cos(b), at[2] + .03 + .01 * g)], ("#3f8f3a", "#4fa246", "#357a30")[g])
    return .03


PRODUCE = {"apples": (apple("#c8322f", "#e0a04a"), .075), "green apples": (apple("#8fbf3a", "#a8cf52"), .075), "oranges": (citrus("#f08a1c", .036, .04), .08), "lemons": (citrus("#f2dc3a", .027, .031, 1.3), .07),
           "tomatoes": (tomato_, .062), "melons": (melon, .24), "lettuce": (lettuce, .125), "peppers": (pepper("#d8322a"), .085), "yellow peppers": (pepper("#f2c230"), .085),
           "potatoes": (potato, .08), "bananas": (banana_hand, .135), "carrots": (carrot_bunch, .115)}


def heap(p, pick, kind, x0, y0, x1, y1, z, layers=2, slope=0.0):
    """A bin heaped with one kind: side by side in rows, a second layer in the hollows of the first, none quite in line. `slope` is how
    much the bin's floor rises with y."""
    make, step = PRODUCE[kind]
    nx, ny = max(1, int((x1 - x0) / step)), max(1, int((y1 - y0) / step))
    for layer in range(layers):
        if layer and (nx - layer < 1 or ny - layer < 1):
            break
        for i in range(nx - layer):
            for k in range(ny - layer):
                if layer and pick.random() < .25:
                    continue
                x = x0 + (x1 - x0) * (i + .5 + layer * .5) / nx + pick.uniform(-.1, .1) * step
                y = y0 + (y1 - y0) * (k + .5 + layer * .5) / ny + pick.uniform(-.1, .1) * step
                make(p, (x, y, z + slope * (y - y0) + layer * step * .72), pick)
