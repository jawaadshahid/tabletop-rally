"""Everything in the kitchen away from the hob: the room itself, the fridge, the sink and dishwasher, the left worktop, the table,
the trolley, the shopping on the floor and all that lines the road. Each thing fills the space that a car hits."""
import kitchen_models
from kitchen_models import *                                            # noqa: F403
from kitchen_models import MODELS, Vector, bmesh, curved, data, door, jar, jars, leaf, making, math, model, one_jar, packet, stock_cubes, toned

WHITE, OAK, PINE, CHEESE = "#eef0ee", "#c89658", "#dcb27a", "#eeb23a"
FINISHES.update({
    "checks": dict(tex="checks", tile=.8, uv="", relief=.7),
    "frost": dict(tex="frost", tile=.30, uv="", relief=.8),
    "staves": dict(tex="ply", tile=.6, uv="grain", relief=.5, long=1.4, boards=7),       # pale boards, glued side by side
    "dust": dict(rough=.95, shiny=0, clear=.32),
    "clear": dict(rough=.06, shiny=.45, clear=.34),
    "honey": dict(rough=.06, shiny=.6, clear=.86),
})
SHEETS = {}
RIGHT_SIDE = math.pi / 2                                                # turned so, what faced the player faces right


def sheet(*keys):
    """A model for flat faces, by their name, group and colour in the layout."""
    def keep(make):
        for key in keys:
            SHEETS[key] = make
        return make
    return keep


def spans(faces):
    """Each flat rectangle, in metres in the room: its middle, its top and its size."""
    for p in faces:
        x0, y0, x1, y1 = (f(c[k] for c in p) * U for f in (min, max) for k in (0, 1))
        yield (x0 + x1) / 2, -(y0 + y1) / 2, p[0][2] * U, x1 - x0, y1 - y0


def slabs(name, g, faces, material, colour, thick, soft=0.0, boards=False):
    m = Maker(name, g or None)
    for x, y, z, w, d in spans(faces):
        if boards:
            m.boards(material, colour, (w, d, thick), (x, y, z - thick), soft or .003)
        else:
            m.box(material, colour, (w, d, thick), (x, y, z - thick), soft, steps=2)
    return m


def slope(name, g, face):
    """A ramp from its four corners: a Maker that stands at the middle of its foot, its x running up it; and its length and width."""
    p = sorted((Vector((x * U, -y * U, z * U)) for x, y, z in face), key=lambda v: v.z)
    a, b = (p[0] + p[1]) / 2, (p[2] + p[3]) / 2
    run = b - a
    m = Maker(name, g or None)
    m.at = m.at @ making.Matrix.Translation(a) @ making.Matrix.Rotation(math.atan2(run.y, run.x), 4, "Z") @ making.Matrix.Rotation(-math.atan2(run.z, math.hypot(run.x, run.y)), 4, "Y")
    return m, run.length, (p[0] - p[1]).length


def upright(m):
    """Turned about, if need be, so that print is the right way up for the driver. Everything on the edges looks the same both ways round."""
    return m.moved((0, 0, 0), 0 if math.sin(m.view) > -.05 else math.pi)


# ------------------------------------------------------------------ the room
@sheet(("floor", "", "#b9a68d"))
def floor(name, g, faces):
    m = Maker("Floor", None)
    m.sheet("checks", "#ffffff", [(x * U, -y * U, z * U) for x, y, z in faces[0]])
    # A cotton runner before the oven, off the road.
    x, y = 6.20 - 4.1, 2.5 - 1.01
    m.box("rug", "#d9cdb4", (1.35, .44, .0032), (x, y, 0), .001)
    for k in (-1, 1):
        for j, wide in ((.61, .030), (.555, .012), (.50, .012)):
            m.box("cloth", "#b5533a" if j > .6 else "#5f8078", (wide, .44, .0036), (x + k * j, y, 0), .0005)
        for t in range(30):
            m.box("cloth", "#e6dcc6", (.022, .005, .0018), (x + k * .685, y - .21 + t * .0145, 0), 0, (0, 0, .15 * math.sin(t * 7)))


@model("Wall.left")
def left_wall(m, s, w, d, h):
    """Tiles over the worktop, a shelf with the best plates, and a panelled wall with a hook for the apron."""
    m.box("wall", "#d9cbb2", (w, d, 2.5), soft=0)
    with m.moved((w / 2, 0, 0), RIGHT_SIDE):
        at = lambda y: 2.5 - y
        m.box("tiles", "#ffffff", (1.65, .008, .44), (at(2.775), -.004, .885), 0)
        m.box("painted", CREAM, (1.65, .016, .018), (at(2.775), -.008, 1.325), .004)
        m.box("timber", OAK, (1.30, .10, .020), (at(2.80), -.05, 1.44), .003)
        for y in (2.35, 3.25):
            m.box("alloy", BRASS, (.014, .085, .004), (at(y), -.043, 1.435), .001)
            m.box("alloy", BRASS, (.014, .004, .075), (at(y), -.002, 1.362), .001)
        for k in range(5):                                 # plates on edge
            y = at(2.36 + k * .045)
            m.turned("enamel", ("#e9e4d6", "#5f8fa8")[k % 2], [(.052, 0), (.070, .007), (.068, .009), (.050, .003), (0, .003)], (y, -.052, 1.532), (0, math.pi / 2 - .12, 0), 32)
        for k, colour in enumerate(("#c65a34", "#e9dfc8", "#3e6f7c")):
            r = .034 + .006 * k
            m.turned("enamel", colour, [(r - .003, 0), (r, .004), (r, .066 + .016 * k), (r - .006, .076 + .016 * k), (.007, .080 + .016 * k), (.009, .092 + .016 * k), (0, .095 + .016 * k)], (at(2.72 + k * .10), -.050, 1.46), sides=26)
        jar(m, "paprika", .026, .075, (at(3.06), -.05, 1.46))
        jar(m, "turmeric", .026, .075, (at(3.13), -.05, 1.46))
        plant(m, (at(3.32), -.05, 1.46), .042)
        # Boards to the height of a chair, in the green of the cupboards, and a rail.
        for k in range(15):
            m.box("painted", GREEN, (.0930, .010, .84), (at(3.655 + k * .0955), -.005, .06), .002)
        m.box("painted", GREEN, (1.44, .020, .035), (at(4.32), -.010, .90), .005, steps=2)
        m.box("painted", GREEN, (1.44, .016, .10), (at(4.32), -.008, 0), .003)
        m.box("timber", OAK, (.62, .012, .055), (at(4.30), -.006, 1.12), .003)
        for k in range(4):
            y = at(4.07 + k * .155)
            m.hose("alloy", BRASS, [(y, -.012, 1.155), (y, -.035, 1.150), (y, -.046, 1.163)], .0040, 8)
        # The apron: its straps over a hook, its folds hanging.
        y = at(4.225)
        for k in (-1, 1):
            m.hose("cloth", "#2f5f86", [(y + k * .004, -.040, 1.160), (y + k * .040, -.030, 1.07), (y + k * .055, -.026, .985)], .004, 6, flat=.4)
        m.cut("cloth", "#3f7396", [(-.055, 0), (.055, 0), (.075, -.14), (.135, -.20), (.128, -.52), (-.128, -.52), (-.135, -.20), (-.075, -.14)], .010, (y, -.018, .99), FRONT, .003)
        m.box("cloth", "#2f5f86", (.15, .004, .10), (y, -.030, .60), .001)
        for k in (-.075, -.03, .03, .08):
            m.hose("cloth", "#386a8c", [(y + k * .8, -.029, .80), (y + k, -.031, .62), (y + k * 1.25, -.029, .475)], [.003, .006, .008], 6, flat=.6)
        m.printed("calendar", (.21, .26), (at(3.86), -.0012, 1.16), FRONT)


def plant(m, at, r, colour="#4f7f43"):
    """Basil in a clay pot."""
    with m.moved(at):
        m.turned("matte", "#b9643e", [(r * .72, 0), (r * .95, r * 1.45), (r * 1.06, r * 1.45), (r * 1.06, r * 1.8), (r * .92, r * 1.8), (r * .90, r * 1.5)], sides=24)
        m.turned("matte", "#3a2a1e", [(r * .92, r * 1.6), (0, r * 1.6)], sides=20)
        for k in range(16):
            a = k * 2.4
            leaf(m, toned(colour, m.random.uniform(.8, 1.2)), (r * .3 * math.cos(a), r * .3 * math.sin(a), r * 1.55), a, .15 + .055 * k, r * m.random.uniform(1.5, 2.1), r * .8, 1.0, 4)


@model("Skirting")
def skirting(m, s, w, d, h):
    m.box("painted", CREAM, (w, d, h), soft=.004, steps=2)


# ------------------------------------------------------------------ cupboards and worktops
def panels(m, wide, high, n, foot=.10, knob=.80):
    """A run of framed doors, facing the player from y = 0."""
    each = wide / n
    m.box("painted", toned(GREEN, .55), (wide, .010, foot), (0, .035, 0), 0)
    for k in range(n):
        x = -wide / 2 + (k + .5) * each
        door(m, x, 0, foot + .006, each - .006, high - foot - .012)
        m.turned("alloy", BRASS, [(.005, 0), (.004, .010), (.011, .017), (.013, .023), (.010, .028), (0, .029)], (x + (each / 2 - .045) * (1 if k % 2 == 0 else -1), .002, high * knob), FRONT, 18)


@model("Left cupboards")
def left_cupboards(m, s, w, d, h):
    body = .024
    m.box("painted", toned(GREEN, .92), (w - body, d - body, h - .034), (-body / 2, body / 2, 0), 0)
    with m.moved((0, -d / 2, 0)):
        panels(m, w, h - .030, 2 if w > .5 else 1)
    with m.moved((w / 2, 0, 0), RIGHT_SIDE):
        panels(m, d, h - .030, 4 if d > 1 else 2)


@model("Right cupboards")
def right_cupboards(m, s, w, d, h):
    """Only their near end is ever seen."""
    m.box("painted", toned(GREEN, .92), (w, d - .024, h), (0, .012, 0), 0)
    with m.moved((0, -d / 2, 0)):
        panels(m, w, h, 2)


@model("Worktop edge")
def worktop_edge(m, s, w, d, h):
    m.box("painted", GREEN, (w, d, h), soft=.003)


@sheet(("bench", "", "#d9d3c7"), ("bench", "right", "#d9d3c7"))
def stone(name, g, faces):
    """One slab, though the layout has it in pieces: only its outer edges are rounded."""
    slabs("Worktop", g, faces, "stone", "#ece9e4", .034)


# ------------------------------------------------------------------ the sink
@sheet(("pit", "right", "#8fc0d0"))
def basin(name, g, faces):
    """A steel basin, half full: dishwater, suds, and the plates that wait in it on both sides of the rack."""
    (x, y, z, w, d), = spans(faces)
    m = Maker("Sink", g, x / U, -y / U)
    steel, deep, wet = "#b9bec2", TOP - z, .052
    m.box("steel", steel, (w, d, .002), (0, 0, z - .002), 0)
    for sx, sy, long in ((1, 0, d), (-1, 0, d), (0, 1, w), (0, -1, w)):
        with m.moved((sx * w / 2, sy * d / 2, 0), math.atan2(sy, sx)):
            m.box("steel", steel, (.004, long, deep + .0008), (.001, 0, z), 0)
            m.box("alloy", "#c9cdd0", (.012, long + .024, .0020), (.004, 0, TOP - .0004), .0005)
    m.box("liquid", "#7fb3bd", (w - .002, d - .002, .001), (0, 0, z + wet), 0)
    foam = "#eef6f7"
    for k in range(90):                                    # suds gather along the sides
        side, along = 1 if k % 2 else -1, m.random.uniform(-.48, .48) * d
        r = m.random.uniform(.004, .015)
        m.turned("gloss", foam, [(r, 0), (r * .85, r * .45), (r * .45, r * .72), (0, r * .8)], (side * (w / 2 - .010 - abs(m.random.gauss(0, .028))), along, z + wet), sides=10)
    dishes = (.215, -.30, .062, "#e9e4d6"), (.205, -.17, .070, "#5f8fa8"), (.215, .27, .060, "#e9e4d6"), (-.215, .20, .066, "#e9e4d6"), (-.205, .06, .058, "#d98a5a"), (-.215, -.26, .064, "#5f8fa8")
    for x, y, r, colour in dishes:
        for k in range(3):
            m.turned("enamel", colour, [(r * .6, 0), (r, .010), (r - .002, .012), (r * .6, .004), (0, .004)], (x + .003 * math.sin(k * 5 + x), y, z + wet - .010 + k * .007), (.06 * math.sin(k + y * 9), .05, 0), 32)
    m.turned("enamel", "#c65a34", [(.034, 0), (.036, .040), (.033, .040), (.031, .004), (0, .004)], (-.20, -.13, z + wet - .012), (.4, .2, 0), 26)
    m.pebble("cloth", "#f0c534", (.055, .080, .024), (.225, .06, z + wet - .006), .8, (0, 0, .3), 3)


@sheet(("bridge", "right", "#b4bcc3"))
def sink_rack(name, g, faces):
    """The drying rack: steel wires from side to side, close enough for the smallest wheel."""
    (x, y, z, w, d), = spans(faces)
    m, r = Maker("Sink rack", g, x / U, -y / U, z / U), .0026
    n = round(d / .0135)
    for k in range(n + 1):
        m.rod("alloy", "#c5cacd", (-w / 2, -d / 2 + k * d / n, -r), (w / 2, -d / 2 + k * d / n, -r), r, 7)
    for sx in (-1, -.5, 0, .5, 1):
        m.rod("alloy", "#aab0b5", (sx * (w / 2 - .003), -d / 2 - .02, -r * 2.6), (sx * (w / 2 - .003), d / 2 + .02, -r * 2.6), .0040, 10)


@model("Tap")
def tap(m, s, w, d, h):
    """Brushed brass, left running: the water falls into the basin beside the rack."""
    m.turned("alloy", BRASS, [(.025, 0), (.025, .006), (.016, .010), (.015, .06), (.013, .064), (.0115, .07)], sides=26)
    line = curved([Vector(p) for p in [(0, 0, .06), (0, 0, .17), (-.020, 0, .232), (-.062, 0, .244), (-.092, 0, .205), (-.094, 0, .180)]], 4)
    m.hose("alloy", BRASS, line, .0105, 14)
    m.hose("alloy", BRASS, [(0, -.012, .045), (0, -.035, .055), (0, -.060, .075)], [.007, .0050, .0065], 10)
    m.hose("clear", "#dff2f7", [(-.094, 0, .182), (-.094, .0005, .08), (-.0945, 0, -.02), (-.094, 0, -.090)], [.0070, .0056, .0062, .0095], 10)
    for k in range(12):
        a = k * 2.4
        r = .004 + .004 * (k % 3)
        m.turned("gloss", "#f1f8f9", [(r, 0), (r * .8, r * .5), (0, r * .8)], (-.094 + .021 * math.cos(a), .021 * math.sin(a), -.0885), sides=9)


# ------------------------------------------------------------------ the dishwasher and the ironing board
@model("Dishwasher rack")
def dish_rack(m, s, w, d, h):
    """A basket of coated wire. What cars drive on is a face just over it."""
    wire = "#8fa0ae"
    for z in (.004, h * .5, h - .004):
        m.hose("satin", wire, [(sx * (w / 2 - .003), sy * (d / 2 - .003), z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], .0030, 8, closed=True)
    n = 26
    for k in range(n):
        x = -w / 2 + (k + .5) * w / n
        m.rod("satin", wire, (x, -d / 2 + .002, 0), (x, -d / 2 + .002, h - .002), .0018, 6)
    for k in range(20):
        y = -d / 2 + (k + .5) * d / 20
        m.rod("satin", wire, (w / 2 - .002, y, 0), (w / 2 - .002, y, h - .002), .0018, 6)
        m.rod("satin", wire, (-w / 2 + .002, y, 0), (-w / 2 + .002, y, h - .002), .0018, 6)
    for x in (-.24, .24):
        for y in (-d / 2, d / 2):
            m.turned("satin", "#5d6b76", [(.016, -.006), (.018, -.004), (.018, .004), (.016, .006), (0, .006)], (x, y, .004), FRONT, 18)


@sheet(("bench", "rack", "#c3cad0"))
def rack_floor(name, g, faces):
    (x, y, z, w, d), = spans(faces)
    m = Maker("Rack floor", g, x / U, -y / U, z / U)
    m.box("satin", "#6f7f8c", (w - .008, d - .008, .002), (0, 0, -.0042), 0)
    for k in range(40):
        m.box("satin", "#d5dde3", (.0042, d - .006, .003), (-w / 2 + (k + .5) * w / 40, 0, -.003), .0012)
    for k in range(9):
        m.box("satin", "#d5dde3", (w - .006, .0042, .003), (0, -d / 2 + (k + .5) * d / 9, -.003), .0012)


@model("Dishwasher door")
def dishwasher_door(m, s, w, d, h):
    m.box("steel", STEEL, (w, d, h), soft=.004, steps=2)
    m.box("satin", "#dfe3e5", (w - .06, d - .06, .003), (.01, 0, h), .001, corner=.03)
    m.box("satin", "#c3c9cd", (.10, .08, .010), (-w * .18, -.10, h), .003)
    m.turned("satin", "#8fa0ae", [(.022, 0), (.022, .006), (.018, .008), (0, .008)], (-w * .18, .10, h), sides=22)


@model("Plates")
def washing_up(m, s, w, d, h):
    """Glasses, mugs and a bowl, upside down to dry, each as wide as the space it stands in."""
    n = 5
    for k in range(n):
        x, r = -w / 2 + (k + .5) * w / n, min(d, w / n) / 2 - .001
        if k % 2:
            colour = ("#d98a5a", "#5f8fa8")[k // 2]
            tall = .105
            m.turned("enamel", colour, [(r - .004, 0), (r, .003), (r - .001, tall - .008), (r - .006, tall), (r - .012, tall), (r - .013, tall - .004), (0, tall - .004)], (x, 0, 0), sides=30)
            m.hose("enamel", colour, [(x + .010, -r + .004, .080), (x + .016, -r - .006, .066), (x + .016, -r - .006, .042), (x + .010, -r + .004, .028)], .0050, 8)
        else:
            tall = h - .02 * (k // 2 % 2)
            m.turned("clear", "#cfe6ea", [(r - .001, 0), (r - .004, tall * .5), (r - .010, tall - .006), (r - .013, tall), (0, tall)], (x, 0, 0), sides=26)
            m.turned("clear", "#eaf6f8", [(r * .62, tall + .0002), (0, tall + .0002)], (x, 0, 0), sides=22)
            m.turned("gloss", "#e6f3f5", [(r + .0004, .0035), (r + .0004, 0)], (x, 0, 0), sides=26)


@model("Ironing board")
def ironing_pile(m, s, w, d, h):
    """What holds its low end up: the ironing, folded."""
    n = max(1, round(h / .024))
    for k in range(n):
        m.box("cloth", ("#efe8da", "#6f95b4", "#d9a48a", "#e6ddc8", "#7d9a86")[k % 5], (w - .003 * (k % 2), d - .014 * (k % 3), h / n), (0, 0, k * h / n), min(.007, h / n * .4), steps=2)


@model("Chair")
def step_stool(m, s, w, d, h):
    m.box("timber", OAK, (w, d, .026), (0, 0, h - .026), .006, steps=2, corner=.02)
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.hose("painted", CREAM, [(sx * (w / 2 - .016), sy * (d / 2 - .016), 0), (sx * (w / 2 - .030), sy * (d / 2 - .030), h - .02)], [.011, .015], 12)
        m.rod("painted", CREAM, (sx * (w / 2 - .02), -d / 2 + .02, .09), (sx * (w / 2 - .02), d / 2 - .02, .09), .008, 10)
        m.rod("painted", CREAM, (-w / 2 + .02, sx * (d / 2 - .02), .13), (w / 2 - .02, sx * (d / 2 - .02), .13), .008, 10)
    m.box("satin", "#8a6238", (.09, .020, .0006), (0, 0, h), 0)


# ------------------------------------------------------------------ ramps
@sheet(("ramp", "rack", "#b98a5a"), ("ramp", "table", "#b98a5a"), ("ramp", "board", "#e0b87c"), ("ramp", "leaf", "#c08a4e"), ("ramp", "entry", "#d8a868"),
       ("ramp", "ironing", "#7fa3c7"), ("ramp", "", "#f2c24c"), ("ramp", "shelf", "#f2c24c"), ("ramp", "middle", "#f2c24c"), ("ramp", "forks", "#b4bcc3"))
def ramps(name, g, faces):
    for face in faces:
        RAMPS[g](g, *slope("Ramp " + (g or "cheese"), g, face))


def plank(material, colour, line, thick=.012, groove=True):
    """A wooden board with a line round it."""
    def make(g, m, long, wide):
        (m.boards if "boards" in FINISHES[material] else m.box)(material, colour, (long, wide, thick), (long / 2, 0, -thick), .003)
        if groove:
            for side in (-1, 1):
                m.box("satin", line, (long - .05, .0035, .0003), (long / 2, side * (wide / 2 - .022), 0), 0)
            for x in (.025, long - .025):
                m.box("satin", line, (.0035, wide - .044, .0003), (x, 0, 0), 0)
    return make


def ironing(g, m, long, wide):
    """Its cover: blue ticking with a hem."""
    m.box("cloth", "#8fb0cc", (long, wide, .016), (long / 2, 0, -.016), .006, steps=2)
    for k in range(11):
        y = (k - 5) * wide / 12
        m.box("cloth", "#eef0ea" if k % 2 else "#5f86a8", (long - .02, .006 if k % 2 else .003, .0003), (long / 2, y, 0), 0)


def table_leaf(g, m, long, wide):
    """A leaf of the table, its hinge plates still on, leaning up to the drawer."""
    m.boards("staves", "#e2b67c", (long, wide, .020), (long / 2, 0, -.020), .004)
    for side in (-1, 1):
        m.box("timber", "#b98148", (long, .010, .0205), (long / 2, side * (wide / 2 - .005), -.0203), .002)
    for x in (.35, 1.29, 2.24):
        for side in (-1, 1):
            m.box("satin", "#d8b468", (.052, .013, .0006), (x, side * (wide / 2 - .018), 0), .0002)
            for k in (-1, 1):
                m.turned("satin", "#6e5426", [(.0032, .0009), (0, .0009)], (x + k * .017, side * (wide / 2 - .018), 0), sides=10)


def cheese(g, m, long, wide):
    """A wedge of cheese: its top is the ramp, with holes that go no deeper than their colour."""
    m.box("food", CHEESE, (long, wide, .012), (long / 2, 0, -.012), .003, steps=2)
    for k in range(max(6, round(long * wide * 170))):
        r = m.random.uniform(.004, .014)
        x, y = m.random.uniform(r + .008, long - r - .008), m.random.uniform(-1, 1) * (wide / 2 - r - .006)
        m.turned("food", "#c98a1e", [(r, .0002), (0, .0002)], (x, y, 0), sides=16)
        m.turned("food", "#dba02c", [(r * .72, .0004), (0, .0004)], (x - r * .16, y - r * .16, 0), sides=14)


def forks(g, m, long, wide):
    """Two long barbecue forks side by side."""
    each = wide / 2 - .0015
    for side in (-1, 1):
        y = side * wide / 4
        m.box("timber", "#8d5530", (.30, each, .009), (.15, y, -.009), .003, steps=2)
        for x in (.05, .15, .25):
            m.turned("alloy", BRASS, [(.006, .0004), (0, .0004)], (x, y, 0), sides=14)
        m.box("steel", "#c6cbcf", (long - .52, each * .92, .005), (.30 + (long - .52) / 2, y, -.005), .0015)
        for k in (-1, 0, 1):
            m.box("steel", "#c6cbcf", (.23, each * .25, .005), (long - .115, y + k * each * .335, -.005), .0015)


RAMPS = {
    "rack": plank("plastic", "#dfe8ea", "#8fb3bd", .010), "table": plank("walnut", "#ffe9cf", "#6b4022"), "board": plank("walnut", "#fff0d8", "#7c4d28", .016),
    "leaf": table_leaf, "entry": plank("staves", "#eac38c", "#a9743c", .018), "ironing": ironing, "": cheese, "shelf": cheese, "middle": cheese, "forks": forks,
}


@model("Table leaf")
def leaf_props(m, s, w, d, h):
    m.box("painted", toned(GREEN, .92), (w, d, h), soft=0)


@model("Board bridge", "Forks", "Trolley top")
def nothing(m, s, w, d, h):
    """Already there: the ramp over it is as thick as this."""


@model("Cheese", "Cheese wedge")
def cheese_body(m, s, w, d, h):
    m.box("food", toned(CHEESE, .97), (w, d, h), soft=0)
    if h > .03:
        for side in (-1, 1):
            r = min(.010, h * .28)
            m.turned("food", "#c98a1e", [(r, .0004), (0, .0004)], (m.random.uniform(-.3, .3) * w, side * d / 2, h * m.random.uniform(.35, .65)), FRONT if side < 0 else (-math.pi / 2, 0, 0), 14)


@model("Bread board edge")
def bread_board_edge(m, s, w, d, h):
    m.box("timber", "#b9854a", (w, d + .004, h), soft=.002)


# ------------------------------------------------------------------ the left worktop
@model("Toaster")
def toaster(m, s, w, d, h):
    """Red enamel and steel, with two long slots. The lever and the bread are the game's: build_kitchen_things.py."""
    m.box("satin", "#1f2124", (w - .010, d - .010, .008), soft=.002, corner=.03)
    m.box("enamel", "#a92c22", (w, d, h - .012), (0, 0, .006), .012, steps=4, corner=.034)
    m.box("alloy", "#c9cdd0", (w + .0008, d + .0008, .004), (0, 0, .020), 0, corner=.034)
    m.box("satin", "#17181b", (.030, .001, .105), (.030, -d / 2 - .0006, .045), 0)                       # the lever's track
    m.turned("alloy", "#c9cdd0", [(.0165, 0), (.0155, .010), (.014, .012), (0, .0125)], (-.045, -d / 2, .060), FRONT, 26)
    m.box("satin", "#c0392b", (.0025, .001, .011), (-.045, -d / 2 - .0129, .061), 0)
    for k in range(3):
        m.turned("alloy", "#e8c36a", [(.0050, 0), (.0046, .003), (0, .0032)], (-.063 + k * .018, -d / 2, .105), FRONT, 12)


@sheet(("bench", "", "#b4bcc3"))
def toaster_top(name, g, faces):
    (x, y, z, w, d), = spans(faces)
    m = Maker("Toaster top", g, x / U, -y / U, z / U)
    m.box("steel", "#eceeef", (w - .004, d - .004, .0075), (0, 0, -.0075), .002, steps=2, corner=.030)
    for x in (-.0404, .0404):
        m.box("satin", "#0f1012", (.036, d * .84, .0003), (x, 0, 0), 0)
        for side in (-1, 1):                                             # the wires that hold the bread, and a bright lip round the slot
            m.box("satin", "#8b8f93", (.0012, d * .82, .0003), (x + side * .0125, 0, .0002), 0)
            m.box("alloy", "#f2f3f4", (.0022, d * .85, .0010), (x + side * .0185, 0, 0), .0003)


@model("Egg box")
def egg_box(m, s, w, d, h):
    """A dozen, the lid off."""
    grey = "#9d9a8b"
    m.box("matte", grey, (w, d, h * .52), soft=.005, steps=2)
    for i in range(7):
        for sy in (-1, 0, 1):
            m.pebble("matte", grey, (.018, .018, h * .30), (-w / 2 + .014 + i * (w - .028) / 6, sy * (d / 2 - .012), h * .46), .4, cuts=2)
    for i in range(6):
        for j in (-1, 1):
            if (i, j) != (4, -1):
                egg(m, (-w / 2 + .014 + (i + .5) * (w - .028) / 6, j * d * .235, h * .30), .0215, h * .70, ("#d8a77c", "#e6c3a0", "#c98f62")[(i + j) % 3])
            else:
                m.turned("matte", "#77756a", [(.021, h * .525), (0, h * .525)], (-w / 2 + .014 + (i + .5) * (w - .028) / 6, j * d * .235, 0), sides=18)


def egg(m, at, r, h, colour):
    m.turned("satin", colour, [(0, 0), (r * .62, h * .10), (r, h * .38), (r * .93, h * .58), (r * .62, h * .84), (r * .30, h * .965), (0, h)], at, sides=18)


# ------------------------------------------------------------------ the fridge
@model("Fridge")
def fridge(m, s, w, d, h):
    """The freezer below: two drawers and a long handle on each. The shelves stand on top of it."""
    m.box("enamel", WHITE, (w, d - .030, h), (0, .015, 0), .006, steps=2)
    for z, high in ((.09, .36), (.46, .375)):
        m.box("enamel", WHITE, (w - .006, .028, high), (0, -d / 2 + .014, z), .008, steps=3)
        m.rod("alloy", STEEL, (-w * .30, -d / 2 - .020, z + high - .050), (w * .30, -d / 2 - .020, z + high - .050), .0080, 14)
        for x in (-w * .27, w * .27):
            m.rod("alloy", STEEL, (x, -d / 2, z + high - .050), (x, -d / 2 - .020, z + high - .050), .006, 10)
    m.box("satin", "#3a3f44", (w - .04, .010, .07), (0, -d / 2 + .02, .008), 0)
    m.text("satin", "#7c878e", "NORDLYS", .020, (0, -d / 2 - .0006, .79), FRONT)


@model("Fridge side")
def fridge_side(m, s, w, d, h):
    m.box("enamel", WHITE, (w, d, h), soft=.005, steps=2)
    inner = -1 if s["x"] * U + 4.1 > .6 else 1
    m.box("satin", "#d9eef8", (.001, d - .06, h - .05), (inner * w / 2, 0, .02), 0)
    if inner < 0:                                          # its outside: what a family sticks there
        with m.moved((w / 2, 0, 0), RIGHT_SIDE):
            for name, size, at, lean in (("shopping list", (.115, .150), (-.20, .62), .05), ("drawing", (.20, .150), (.05, .68), -.04), ("calendar", (.14, .172), (.24, .50), .02)):
                m.printed(name, size, (at[0], -.0012, at[1]), (math.pi / 2, lean, 0))
                m.turned("gloss", {"drawing": "#d9482b", "calendar": "#e8b83a"}.get(name, "#3f7fbf"), [(.013, 0), (.012, .006), (.006, .009), (0, .0095)], (at[0], -.001, at[1] + size[1] / 2 - .015), FRONT, 20)
            for k, colour in enumerate(("#4f9a63", "#d9482b", "#e8b83a", "#8a5fb0")):
                m.pebble("gloss", colour, (.030, .030, .008), (-.02 + k * .052, 0, .36 + .02 * (k % 2)), .3, FRONT, 3)


@model("Fridge back")
def fridge_back(m, s, w, d, h):
    m.box("satin", "#d9eef8", (w, d, h), soft=0)
    for k in range(5):
        m.box("satin", "#bfdceb", (w - .10, .002, .010), (0, -d / 2 - .001, .55 + k * .035), .001)
    m.box("ember", "#eafaff", (.16, .012, .055), (0, -d / 2 - .006, .88), .004)


@model("Fridge roof")
def fridge_roof(m, s, w, d, h):
    m.box("enamel", WHITE, (w, d, h), soft=.008, steps=3)
    m.box("board", "#d8b48a", (.30, .22, .11), (-.25, .10, h), .003)
    m.turned("timber", "#b98a55", [(.11, 0), (.15, .075), (.155, .08), (.147, .08), (.105, .008), (0, .008)], (.22, .05, h), sides=32)


@model("Fridge door")
def fridge_door(m, s, w, d, h):
    """Open against the wall, so its inside is seen: bottles and jars in its racks, high over the road."""
    m.box("enamel", WHITE, (w - .012, d, h), (-.006, 0, 0), .008, steps=3)
    with m.moved((w / 2, 0, 0), RIGHT_SIDE):
        m.box("satin", "#9fb0ba", (d - .02, .004, h - .02), (0, -.000, .01), 0)
        m.box("satin", "#e3f2f9", (d - .06, .004, h - .06), (0, -.003, .03), .001)
        for z in (1.32, .02 + .26):
            m.box("clear", "#cfe8f4", (d - .10, .004, .060), (0, -.062, z), .001)
            m.box("satin", "#e3f2f9", (d - .10, .060, .005), (0, -.033, z), .001)
            m.box("satin", "#f4fafc", (d - .10, .006, .006), (0, -.062, z + .058), .002)
            for k in range(7):
                x, colour = -.38 + k * .127, ("#4f7a3a", "#d9482b", "#e8c34a", "#6a2f45", "#e9e4d6", "#3f6f4a", "#c9762b")[(k * 3 + (z > 1) * 2) % 7]
                r, tall = .026 - .003 * (k % 2), (.17, .12, .20)[k % 3]
                m.turned("gloss", colour, [(r - .003, 0), (r, .004), (r, tall * .60), (r * .42, tall * .80), (r * .40, tall * .93)], (x, -.032, z + .005), sides=18)
                m.turned("satin", ("#f4f1e6", "#2b2e33", "#b8322a")[k % 3], [(r * .48, tall * .92), (r * .48, tall), (0, tall)], (x, -.032, z + .005), sides=14)
                m.turned("satin", "#f6eedc", [(r + .0004, tall * .18), (r + .0004, tall * .46)], (x, -.032, z + .005), sides=18)


@sheet(("spill", "shelf", "#dff1fb"), ("spill", "middle", "#c5e4f5"))
def frosty(name, g, faces):
    m = Maker("Frost", g)
    for x, y, z, w, d in spans(faces):
        m.box("frost", "#ffffff" if g == "shelf" else "#e3f1fa", (w, d, .004), (x, y, z - .004), 0)


@model("Top shelf", "Pulled-out tray", "Middle shelf")
def shelf(m, s, w, d, h):
    """The plastic rim under the ice; and beneath the middle shelf, the salad drawer."""
    for sy in (-1, 1):
        m.box("gloss", "#cfe3ee", (w, .012, .014), (0, sy * (d / 2 - .006), -.007), .002)
    for sx in (-1, 1):
        m.box("gloss", "#cfe3ee", (.012, d, .014), (sx * (w / 2 - .006), 0, -.007), .002)
    if s["n"] != "Middle shelf":
        return
    floor, x, y = -(s["z0"] * U - .862), -.03, .13
    for k in range(9):
        r = (.042, .034, .05)[k % 3]
        m.pebble("satin", ("#6fa04a", "#c0392b", "#8dbb5a")[k % 3], (2 * r, 2 * r, 1.7 * r), (x - .17 + (k % 5) * .085, y - .09 + (k // 5) * .13, floor + .01), .15, (0, 0, k), 4)
    for sx, sy, wide in ((0, -1, .44), (1, 0, .32), (-1, 0, .32)):
        with m.moved((x + sx * .22, y + sy * .16, floor), math.atan2(sy, sx) + math.pi / 2):
            m.box("clear", "#cfe8f4", (wide, .004, .15), (0, 0, 0), .001)
            m.box("satin", "#f4fafc", (wide, .010, .010), (0, 0, .145), .003)


@model("Shelf edge", "Tray edge")
def shelf_edge(m, s, w, d, h):
    m.box("clear", "#9fd0ea", (w, d, h), soft=.003, steps=2)
    m.box("gloss", "#e6f4fb", (w + .001, d + .001, .007), (0, 0, h - .007), .003, steps=2)


@model("Butter")
def butter_pack(m, s, w, d, h):
    with m.moved((0, 0, 0), RIGHT_SIDE):
        packet("butter", "#f4e3a0", "#ead58c", .004)(m, d, w, h)


@model("Milk")
def cartons(m, s, w, d, h):
    """Two cartons with folded tops, one behind the other."""
    deep, body = d / 2 - .002, h * .74
    for k in (-1, 1):
        y = k * d / 4
        m.box("card", "#f4f5f2", (w, deep, body), (0, y, 0), .002)
        for side in (-1, 1):
            with m.moved((0, y, 0), 0 if side < 0 else RIGHT_SIDE):
                reach = deep / 2 if side < 0 else w / 2
                wide = (w if side < 0 else deep) - .006
                m.printed("milk", (wide, min(body - .02, wide * 1.39)), (0, -reach - .0004, body * .5), FRONT)
        bm = bmesh.new()
        low = [bm.verts.new((x * w / 2, y + e * deep / 2, body)) for x, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        high = [bm.verts.new((x * w / 2, y + e * .002, h - .022)) for x, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for j in range(4):
            bm.faces.new((low[j], low[(j + 1) % 4], high[(j + 1) % 4], high[j]))
        bm.faces.new(high)
        m.add(bm, "card", "#eef0ec", smooth=False)
        m.box("card", "#2b62a0", (w, .005, .022), (0, y, h - .022), .0008)


@model("Yoghurt")
def yoghurt(m, s, w, d, h):
    r = w / 2
    m.turned("satin", "#f6dfe6", [(r * .80, 0), (r * .82, .003), (r * .96, h - .005)], sides=28)
    m.turned("alloy", "#dfe3e6", [(r * .96, h - .005), (r, h - .004), (r, h - .001), (0, h - .001)], sides=28)
    m.turned("satin", "#c33a4f", [(r * .7, h - .0005), (0, h - .0005)], sides=24)
    wide = 2 * r * math.sin(1.0) * .9
    with m.moved((0, 0, h * .5), math.radians(28), 0, math.pi / 2):
        m.bent("yoghurt", (wide, wide * .42), lambda u: math.sqrt(max(0, (r * .90 + .0006) ** 2 - ((u - .5) * wide) ** 2)), n=8)


@model("Lemon")
def whole_lemon(m, s, w, d, h):
    citrus(m, w / 2, h, "#efc12a")


def citrus(m, r, h, colour):
    m.turned("food", colour, [(0, 0), (r * .60, h * .06), (r * .94, h * .30), (r, h * .5), (r * .92, h * .72), (r * .58, h * .93), (0, h * .985)], sides=22)
    m.turned("satin", "#5f7a35", [(r * .13, h * .975), (r * .08, h), (0, h)], sides=8)


# ------------------------------------------------------------------ the table
@model("Table")
def table(m, s, w, d, h):
    """An oak table glued up from broad staves, with a painted apron under it."""
    m.boards("walnut", "#fff0dc", (w, d, h + .004), soft=.007, wide=.14)
    for sy in (-1, 1):
        m.box("painted", CREAM, (w - .10, .020, .075), (0, sy * (d / 2 - .045), -.075), .002)
    for sx in (-1, 1):
        m.box("painted", CREAM, (.020, d - .10, .075), (sx * (w / 2 - .045), 0, -.075), .002)


@sheet(("bench", "table", "#c99a62"), ("bench", "table", "#c98d4f"))
def table_top(name, g, faces):
    """Already there: the table's own top, and the biscuits'."""


@model("Table leg")
def table_leg(m, s, w, d, h):
    r = w / 2
    m.box("painted", CREAM, (w, d, .13), (0, 0, h - .13), .003)
    m.turned("painted", CREAM, [(0, 0), (r * .55, 0), (r * .62, .02), (r * .60, .10), (r * .82, .30), (r * .96, .50), (r * .74, .535), (r * .98, .550), (r * .98, .565), (r * .8, .575)], sides=22)


@sheet(("drawer", "table", "#e3c591"))
def drawer_floor(name, g, faces):
    """Lined with checked paper."""
    (x, y, z, w, d), = spans(faces)
    m = Maker("Drawer floor", g, x / U, -y / U, z / U)
    m.box("timber", PINE, (w, d, .004), (0, 0, -.004), 0)
    m.box("satin", "#dfe7e6", (w - .02, .33, .0003), (0, 0, 0), 0)
    for k in range(24):
        m.box("satin", "#a9c0bf", (.0022, .33, .0002), (-w / 2 + .02 + k * (w - .04) / 23, 0, .0003), 0)
    for k in range(16):
        m.box("satin", "#a9c0bf", (w - .02, .0022, .0002), (0, -.155 + k * .0207, .0004), 0)


@model("Drawer")
def drawer_box(m, s, w, d, h):
    m.box("timber", PINE, (w, d, h - .001), soft=.002)


@model("Cutlery tray")
def cutlery_tray(m, s, w, d, h):
    """A compartment each side of the road, full of knives, forks and spoons."""
    for sy in (-1, 1):
        m.box("timber", OAK, (w, .008, h), (0, sy * (d / 2 - .004), 0), .0015)
    for sx in (-1, 0, 1):
        m.box("timber", OAK, (.008, d - .016, h - .004), (sx * (w / 2 - .004), 0, 0), .0015)
    m.box("timber", toned(OAK, .8), (w - .01, d - .012, h * .45), soft=0)
    for side in (-1, 1):
        for k in range(9):
            y, z, x = m.random.uniform(-.38, .38) * d, h * .45 + .004 + .003 * (k % 4), side * w / 4 + m.random.uniform(-.012, .012)
            with m.moved((x, y, z), m.random.uniform(-.14, .14) + (math.pi if k % 2 else 0)):
                cutlery(m, ("spoon", "fork", "knife")[(k + (side > 0)) % 3], .20)


def cutlery(m, kind, long):
    metal = ("alloy", "#c9ced2")
    m.hose(*metal, [(-long / 2, 0, 0), (-long * .30, 0, .001), (long * .16, 0, .002)], [.0062, .0048, .0032], 7, flat=.35)
    if kind == "spoon":
        m.pebble(*metal, (long * .32, .034, .007), (long * .32, 0, 0), .05, cuts=4)
    elif kind == "knife":
        m.cut(*metal, [(long * .12, -.004), (long * .46, -.006), (long * .5, .002), (long * .44, .009), (long * .12, .009)], .0022, (0, 0, .001), soft=.0006)
    else:
        m.box(*metal, (long * .14, .024, .003), (long * .23, 0, .001), .001)
        for k in range(4):
            m.box(*metal, (long * .22, .0034, .0026), (long * .39, -.0100 + k * .0067, .001), .0008)


def smooth_edge(face):
    """A puddle's outline with its corners rounded off, in metres."""
    p = [Vector((x * U, -y * U, 0)) for x, y, z in face]
    n, out = len(p), []
    for i in range(n):
        a, b, c, e = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        for t in (0, 1 / 3, 2 / 3):
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    return out


def sheet_edges(m, material, colour, outline, z, scale=1.0, shift=(0, 0)):
    mid = sum(outline, Vector()) / len(outline)
    m.flat(material, colour, [((p.x - mid.x) * scale + mid.x + shift[0], (p.y - mid.y) * scale + mid.y + shift[1]) for p in outline], (0, 0, z))


@sheet(("flour", "table", "#f7f3ea"))
def flour(name, g, faces):
    """Thinner and thinner towards its edge, where the table shows through, with specks thrown wider."""
    m, z, line = Maker("Flour", g), faces[0][0][2] * U, smooth_edge(faces[0])
    for k, scale in enumerate((1.04, 1.015, .99, .965, .94, .915)):
        sheet_edges(m, "dust", "#f7f2e6", line, z + .0001 * k, scale)
    sheet_edges(m, "matte", "#f8f4ea", line, z + .0006, .89)
    mid = sum(line, Vector()) / len(line)
    for k in range(120):
        p = line[m.random.randrange(len(line))]
        out = m.random.uniform(1.0, 1.28)
        r = m.random.uniform(.0012, .0048)
        m.turned("matte", "#f7f2e6", [(r, .0003), (0, .0004)], (mid.x + (p.x - mid.x) * out, mid.y + (p.y - mid.y) * out, z), sides=7)


@sheet(("honey", "table", "#e09a1c"))
def honey(name, g, faces):
    m, z, line = Maker("Honey", g), faces[0][0][2] * U, smooth_edge(faces[0])
    sheet_edges(m, "honey", "#b86a0c", line, z)
    sheet_edges(m, "honey", "#e39b1e", line, z + .0003, .955)
    sheet_edges(m, "honey", "#f3b63a", line, z + .0005, .60, (-.03, .02))


@model("Biscuit")
def biscuit(m, s, w, d, h):
    """An oblong biscuit with a crimped edge and two rows of holes. Cars drive on it."""
    n, line = 9, []
    for sx, sy, long in ((0, -1, w), (1, 0, d), (0, 1, w), (-1, 0, d)):
        for k in range(n):
            t, out = (k / n - .5), .0022 * (k % 2)
            line.append(((t * long, -d / 2 + out) if sy == -1 else (w / 2 - out, t * long) if sx == 1 else (-t * long, d / 2 - out) if sy == 1 else (-w / 2 + out, -t * long)))
    m.cut("matte", "#cf9452", line, h + .001, soft=.0014)
    m.box("matte", "#dba665", (w - .022, d - .022, .0002), (0, 0, h + .001), 0)
    for i in range(5):
        for j in (-1, 0, 1):
            m.turned("matte", "#8d5a28", [(.0024, .0004), (0, .0004)], ((i - 2) * w * .17, j * d * .26, h + .001), sides=8)


@sheet(("bench", "table", "#d9b27c"))
def chopping_board(name, g, faces):
    (x, y, z, w, d), = spans(faces)
    m, thick = Maker("Chopping board", g, x / U, -y / U, z / U), .009
    m.boards("staves", "#efca94", (w, d, thick), (0, 0, -thick), .003, wide=.07)
    for side in (-1, 1):
        m.box("satin", "#a9743c", (w - .036, .004, .0003), (0, side * (d / 2 - .018), 0), 0)
        m.box("satin", "#a9743c", (.004, d - .036, .0003), (side * (w / 2 - .018), 0, 0), 0)
    for k in range(34):                                    # what is left of the chopping: no thicker than a leaf
        px, py = m.random.uniform(-.46, .46) * w, m.random.uniform(-.44, .44) * d
        r = m.random.uniform(.003, .008)
        if k % 3 == 0:
            m.turned("food", "#ea8b34", [(r, .0008), (0, .0008)], (px, py, 0), sides=12)
        else:
            m.flat("satin", ("#4f8a3a", "#6fa04a")[k % 2], [(r * (1 + .4 * math.sin(3 * a)) * math.cos(a), r * (1 + .4 * math.sin(3 * a)) * math.sin(a)) for a in (j * math.pi / 6 for j in range(12))], (px, py, .0006))


@model("Knife")
def knife(m, s, w, d, h):
    """Left standing with its point in the board."""
    m.cut("alloy", "#cdd2d5", [(-.004, 0), (d * .40, h * .16), (d * .46, h * .52), (-d * .46, h * .52), (-d * .40, h * .30)], .0024, (-.0012, 0, 0), (math.pi / 2, 0, math.pi / 2), .0008)
    m.box("alloy", "#a9afb3", (w, d * .52, .008), (0, -d * .10, h * .515), .002)
    m.pebble("satin", "#2b2522", (w * 1.25, d * .46, h * .50), (0, -d * .10, h * .55), .75, cuts=4)
    for k in range(3):
        m.turned("alloy", BRASS, [(.0032, 0), (0, .0008)], (w * .60, -d * .10, h * (.64 + .12 * k)), RIGHT, 10)


@model("Vegetable")
def vegetable(m, s, w, d, h):
    r = w / 2
    if s["c"] == "#e87722":                                # rounds of carrot, stacked
        for k in range(3):
            at = (.0016 * math.sin(k * 2), .0016 * math.cos(k * 2), k * h / 3)
            m.turned("food", "#e87d28", [(r - .002, 0), (r - .001, .002), (r - .001, h / 3 - .002), (r - .003, h / 3 - .0003), (0, h / 3 - .0003)], at, sides=24)
        m.turned("food", "#f3a24a", [(r * .52, h), (0, h)], sides=18)
        m.turned("food", "#d96a1c", [(r * .16, h + .0003), (0, h + .0003)], sides=10)
    else:                                                  # half a tomato
        m.turned("food", "#c42b1e", [(0, 0), (r * .72, h * .06), (r, h * .5), (r * .985, h - .001), (r * .96, h)], sides=26)
        m.turned("food", "#e8735a", [(r * .96, h), (0, h)], sides=26)
        for k in range(5):
            a = k * 2 * math.pi / 5
            m.pebble("liquid", "#c9341f", (r * .55, r * .36, .0016), (r * .55 * math.cos(a), r * .55 * math.sin(a), h - .0004), .1, (0, 0, a), 2)


# ------------------------------------------------------------------ the trolley
@sheet(("bench", "", "#c08d57"))
def trolley_top(name, g, faces):
    slabs("Trolley top", g, faces, "walnut", "#ffe6c8", .004, .0012, boards=True)


@model("Trolley")
def trolley(m, s, w, d, h):
    m.boards("walnut", "#f0d3b0", (w + .02, d + .01, .034), (0, 0, h - .034), .004)
    m.box("painted", CREAM, (w - .03, d - .03, h - .034), soft=.002)
    for k in range(3):
        x = (k - 1) * (w - .06) / 3
        m.box("painted", CREAM, ((w - .06) / 3 - .010, .006, h - .046), (x, -d / 2 + .014, .005), .002)
        m.turned("alloy", BRASS, [(.004, 0), (.004, .008), (.010, .014), (.011, .019), (0, .023)], (x, -d / 2 + .010, .030), FRONT, 16)
    low = .24 - s["z0"] * U                                # a shelf near the floor, well over the cars
    m.boards("staves", PINE, (w - .06, d - .06, .018), (0, 0, low), .003)
    for k, (x, r, colour) in enumerate(((-.42, .11, "#3e6f7c"), (-.08, .13, "#c65a34"), (.32, .12, "#e9dfc8"))):
        m.turned("enamel", colour, [(r - .010, 0), (r, .012), (r, .13), (r + .004, .134), (r - .004, .136), (r * .5, .150), (.016, .152), (.018, .168), (0, .172)], (x, 0, low + .018), sides=30)
        for side in (-1, 1):
            m.hose("enamel", colour, [(x + side * r, -.026, low + .118), (x + side * (r + .024), -.018, low + .120), (x + side * (r + .024), .018, low + .120), (x + side * r, .026, low + .118)], .006, 8)


@model("Trolley leg")
def trolley_leg(m, s, w, d, h):
    m.box("painted", CREAM, (w * .8, d * .8, h - .05), (0, 0, .05), .003)
    m.turned("satin", "#26282d", [(.022, -.008), (.0245, -.005), (.0245, .005), (.022, .008), (0, .008)], (0, 0, .0245), FRONT, 22)
    m.turned("alloy", "#8d959c", [(.011, .0085), (0, .0085)], (0, 0, .0245), FRONT, 14)


# ------------------------------------------------------------------ the tunnel in the aisle
@model("Paper cup")
def paper_cup(m, s, w, d, h):
    """A cup on its side with its bottom pushed out. One of its three parts in the layout draws it all."""
    if h > .02:
        return
    r, z, long, foot = .0575, .030, w, -s["z0"] * U
    down = -math.asin(z / r)
    for inside in (0, 1):
        q = r - .0022 * inside
        for a0, a1, colour in ((0, .16, "#c8482f"), (.16, .22, "#f3ead8"), (.22, .34, "#c8482f"), (.34, 1, "#f3ead8")) if not inside else ((0, 1, "#f7f2e6"),):
            bm = bmesh.new()
            rows = [[bm.verts.new((-long / 2 + long * t, q * math.cos(a), foot + z + q * math.sin(a))) for t in (a0, a1)] for a in (down + k * (math.pi - 2 * down) / 28 for k in range(29))]
            for p, n in zip(rows, rows[1:]):
                bm.faces.new((p[0], n[0], n[1], p[1])[::1 if inside else -1])
            for f in bm.faces:
                f.normal_update()
                c = f.calc_center_median()
                if (f.normal.y * c.y + f.normal.z * (c.z - foot - z) < 0) != bool(inside):
                    f.normal_flip()
            m.add(bm, "card", colour, as_drawn=True)
    for x in (-long / 2, long / 2):                        # its rolled lip, and the edge its bottom left
        thick = .0030 if x < 0 else .0014
        m.hose("card", "#fbf7ec", [(x, r * math.cos(a), foot + z + r * math.sin(a)) for a in (down + k * (math.pi - 2 * down) / 28 for k in range(29))], thick, 8)


# ------------------------------------------------------------------ what lines the road
def tin(m, name, colour, r, h, at=(0, 0, 0)):
    with m.moved(at):
        m.turned("alloy", "#cfd3d6", [(r - .001, 0), (r, .001), (r, .003), (r - .0012, .004)], sides=24)
        m.turned("satin", colour, [(r - .0012, .004), (r - .0012, h - .004)], sides=24)
        m.turned("alloy", "#cfd3d6", [(r - .0012, h - .004), (r, h - .003), (r, h - .0006), (r - .002, h), (r - .003, h - .002), (0, h - .002)], sides=24)
        wide, tall = 2 * r * math.sin(1.0), min(h - .010, 2 * r * math.sin(1.0) * .433)
        with m.moved((0, 0, h / 2), math.radians(28) - m.turned_by, 0, math.pi / 2):
            m.bent(name, (wide, tall), lambda u: math.sqrt(max(0, (r - .0008) ** 2 - ((u - .5) * wide) ** 2)), n=8)


TINS = (("tomatoes", "#b52a20"), ("beans", "#2a7f8c"), ("corn", "#3d7a3a"), ("chickpeas", "#d98f2b"))


def row_of_tins(first):
    def make(m, w, d, h):
        n = max(1, round(w / .05))
        for k in range(n):
            tin(m, *TINS[(first + k // 2) % 4], min(d, w / n) / 2 - .0006, h - .004 * ((k + first) % 2), (-w / 2 + (k + .5) * w / n, 0, 0))
    return make


def loaf(m, w, d, h):
    """A baguette, slashed along its top."""
    m.pebble("matte", "#c98a45", (w, d, h), (0, 0, 0), .45, cuts=6)
    n = max(2, round(w / .045))
    for k in range(n):
        x = -w * .36 + k * w * .72 / (n - 1)
        m.pebble("matte", "#efd3a0", (.030, d * .30, .004), (x, 0, h * .955), .2, (0, 0, .7), 2)


def cucumber(m, w, d, h):
    r = min(d, h) / 2
    ends = [(-w / 2, .35), (-w * .47, .75), (-w * .38, .97), (-w * .1, 1), (w * .2, .98), (w * .42, .9), (w * .485, .6), (w / 2, .25)]
    m.hose("satin", "#3f6b2c", [(x, .003 * math.sin(x * 14), r) for x, _ in ends], [r * k for _, k in ends], 14)
    for k in range(9):
        a = m.random.uniform(.2, 2.9)
        m.hose("satin", "#5d8a42", [(-w * .40, r * .97 * math.cos(a), r + r * .97 * math.sin(a)), (w * .38, r * .92 * math.cos(a), r + r * .92 * math.sin(a))], .0009, 4)


def carrots(m, w, d, h):
    """A bunch, their leaves cut short."""
    for k, (y, z) in enumerate(((-.27, .26), (.27, .26), (0, .68))):
        r, y, z = min(d * .25, h * .27), y * d, z * h
        m.hose("food", toned("#e87d28", 1 - .05 * k), [(-w * .30, y, z), (-w * .26, y, z), (0, y * .9, z * .97), (w * .3, y * .7, z * .92), (w * .49, y * .5, z * .85)], [r * .5, r, r * .86, r * .5, r * .12], 12)
        m.hose("satin", "#6c9a45", [(-w * .29, y, z), (-w * .40, y * 1.1, z * 1.02), (-w * .49, y * 1.2, z * 1.1)], [r * .3, r * .2, r * .3], 6)


def courgettes(m, w, d, h):
    for k in (-1, 1):
        r = min(d / 4, h / 2)
        line = [(-w * .49, .4), (-w * .44, .72), (-w * .2, .92), (w * .25, 1), (w * .44, .85), (w * .49, .35)]
        m.hose("satin", ("#5f8a3c", "#4c7634")[k > 0], [(x * k, k * d / 4, r) for x, _ in line], [r * q for _, q in line], 12)
        m.rod("satin", "#a9b878", (-k * w * .475, k * d / 4, r), (-k * w * .5, k * d / 4, r), r * .42, 8)


def salami(m, w, d, h):
    r = min(d, h) / 2 - .0006
    m.hose("matte", "#8a3d30", [(-w * .485, 0, r), (-w * .455, 0, r), (w * .455, 0, r), (w * .485, 0, r)], [r * .5, r, r, r * .5], 16)
    for k in range(9):
        x = -w * .44 + k * w * .11
        m.hose("cloth", "#e9dcc4", [(x + .010 * math.cos(a), (r + .0004) * math.sin(a), r + (r + .0004) * math.cos(a)) for a in (j * math.pi / 8 for j in range(16))], .0009, 4, closed=True)
    m.box("card", "#f3e3bd", (w * .30, .001, r * 1.0), (0, -r - .0008, r * .5), 0)


def sponges(m, w, d, h):
    n = max(1, round(w / .10))
    for k in range(n):
        x, wide = -w / 2 + (k + .5) * w / n, w / n - .003
        m.box("matte", ("#f0c534", "#e88aa0")[k % 2], (wide, d, h * .72), (x, 0, 0), .006, steps=2)
        m.box("cloth", ("#3f7a4a", "#3f6f9a")[k % 2], (wide, d, h * .26), (x, 0, h * .72), .003)


def tea_towel(m, w, d, h):
    """Rolled up, its band round the middle."""
    r = min(d, h) / 2
    m.rod("cloth", "#eef0ea", (-w / 2, 0, r), (w / 2, 0, r), r, 20)
    for k in range(7):
        x = -w * .45 + k * w * .15
        m.rod("cloth", "#5f8fa8" if k % 2 else "#c96f4a", (x - .004, 0, r), (x + .004, 0, r), r + .0005, 20, .0002)
    for x in (-w / 2 - .0002, w / 2 + .0002):
        line = [(x, r * t / 26 * math.cos(t * .75), r + r * t / 26 * math.sin(t * .75)) for t in range(2, 25)]
        m.hose("cloth", "#a9b4b2", line, .0010, 4)


def eggs(m, w, d, h):
    """Half a dozen in a row, the lid torn off."""
    n = max(2, round(w / .05))
    m.box("matte", "#9d9a8b", (w, d, h * .45), soft=.004, steps=2)
    for k in range(n):
        egg(m, (-w / 2 + (k + .5) * w / n, 0, h * .12), min(w / n, d) / 2 - .0025, h * .88, ("#d8a77c", "#e6c3a0", "#c98f62")[k % 3])


def cheese_block(m, w, d, h):
    m.box("food", CHEESE, (w, d, h), soft=.004, steps=2)
    m.box("satin", "#a3321f", (w * .55, d + .0008, h + .0008), (-w * .225, 0, 0), .004, steps=2)
    m.box("satin", "#f6eedc", (w * .30, d * .60, .0003), (-w * .23, 0, h + .0008), 0)


def espresso(m, w, d, h):
    """Small cups in a row, coffee still in them."""
    n = max(1, round(w / .05))
    for k in range(n):
        r, x = min(d, w / n) / 2 - .001, -w / 2 + (k + .5) * w / n
        colour = ("#e9e4d6", "#5f8fa8", "#d98a5a", "#7d9a86")[(k + n) % 4]
        m.turned("enamel", colour, [(r * .62, 0), (r * .66, .003), (r * .95, h * .5), (r, h - .001), (r - .0018, h), (r - .0036, h - .002), (r * .86, h * .72)], (x, 0, 0), sides=24)
        m.turned("liquid", "#4a2614", [(r * .88, h * .78), (0, h * .78)], (x, 0, 0), sides=20)
        m.turned("liquid", "#b9824a", [(r * .88, h * .782), (r * .70, h * .782)], (x, 0, 0), sides=20)


def books(m, w, d, h):
    """Two slim cookery books, one on the other."""
    for k, (cover, share) in enumerate((("#7d3a2c", .56), ("#4c7a68", .44))):
        z, tall, long = k * h * .56, h * share, w - .008 * k
        m.box("cloth", cover, (long, d, .003), (0, 0, z), .001)
        m.box("pages", "#f1e7d2", (long - .008, d - .005, tall - .006), (0, .001, z + .003), 0)
        m.box("cloth", cover, (long, d, .003), (0, 0, z + tall - .003), .001)
        m.box("cloth", cover, (long, .003, tall), (0, -d / 2 + .0015, z), .001)
        m.box("satin", "#e6c46a", (long * .5, .0006, tall * .28), (0, -d / 2 - .0002, z + tall * .36), 0)


# Small things, about five centimetres each way.
def fruit(colour, kind="apple"):
    def make(m, w, d, h):
        r = min(w, d) / 2
        if kind == "citrus":
            return citrus(m, r, h, colour)
        if kind == "potato":
            return m.pebble("matte", colour, (w, d * .92, h), (0, 0, 0), .15, (0, 0, m.random.uniform(0, 3)), 4)
        shape = {"apple": [(0, h * .05), (r * .45, 0), (r * .88, h * .26), (r, h * .56), (r * .80, h * .86), (r * .36, h * .97), (0, h * .86)],
                 "onion": [(0, 0), (r * .5, h * .04), (r * .95, h * .28), (r, h * .44), (r * .78, h * .66), (r * .30, h * .84), (r * .12, h * .95), (r * .10, h), (0, h)],
                 "tomato": [(0, 0), (r * .6, h * .05), (r * .97, h * .33), (r, h * .55), (r * .80, h * .86), (r * .35, h * .96), (0, h * .92)]}[kind]
        m.turned("matte" if kind == "onion" else "gloss", colour, shape, sides=20)
        if kind == "apple":
            m.hose("satin", "#5a3a20", [(0, 0, h * .86), (.002, .001, h * .97), (.004, .002, h * 1.06)], .0013, 5)
            leaf(m, "#5a8a3c", (.002, .001, h * .97), .6, 1.0, .022, .011, .5, 3)
        elif kind == "tomato":
            for k in range(5):
                a = k * 2 * math.pi / 5
                m.flat("satin", "#4f7f35", [(0, -.002), (r * .5, 0), (0, .002)], (0, 0, h * .965), (0, .12, a))
        else:
            for k in range(6):
                a = k * math.pi / 3
                m.hose("matte", toned(colour, .78), [(r * p * 1.004 * math.cos(a), r * p * 1.004 * math.sin(a), h * q) for p, q in ((.95, .28), (1, .44), (.78, .66), (.30, .84))], .0006, 4)
    return make


def mushroom(m, w, d, h):
    r = min(w, d) / 2
    m.turned("matte", "#efe3d0", [(r * .42, 0), (r * .36, h * .3), (r * .40, h * .5)], sides=14)
    m.turned("matte", "#e2cdb0", [(r * .4, h * .42), (r * .95, h * .40), (r, h * .5), (r * .86, h * .78), (r * .45, h * .97), (0, h)], sides=20)


def one_tin(k):
    return lambda m, w, d, h: tin(m, *TINS[k], min(w, d) / 2 - .0005, h)


def egg_cup(m, w, d, h):
    r = min(w, d) / 2
    m.turned("enamel", "#5f8fa8", [(r * .9, 0), (r * .85, .004), (r * .35, h * .14), (r * .4, h * .22), (r * .95, h * .5), (r * .88, h * .5), (r * .5, h * .3)], sides=22)
    egg(m, (0, 0, h * .24), r * .84, h * .76, "#d8a77c")


def tall_box(name, colour, end):
    """A big box stood up: its picture on the front, its edge on top."""
    def make(m, w, d, h):
        m.box("card", colour, (w, d, h), soft=.0015)
        size = min(w - .004, h - .004)
        m.printed(name, (size, size), (0, -d / 2 - .0004, h / 2), FRONT)
        m.box("card", end, (w - .02, d - .012, .0004), (0, 0, h), 0)
        m.box("card", toned(end, .7), (w - .02, .0012, .0003), (0, 0, h + .0004), 0)
    return make


def bottle(m, w, d, h):
    r = min(w, d) / 2 - .0005
    m.turned("gloss", "#7f8a2c", [(r - .003, 0), (r, .004), (r, h * .56), (r * .40, h * .76), (r * .36, h * .92)], sides=24)
    m.turned("satin", "#2b2e33", [(r * .44, h * .91), (r * .44, h), (0, h)], sides=16)
    m.turned("satin", "#f3e3bd", [(r + .0004, h * .14), (r + .0004, h * .44)], sides=24)


PASTA, FILM, RICE, SALT = packet("pasta", "#1f4f8a", "#f0c23d"), packet("film", "#2f6fae", "#7fc0e6"), packet("rice", "#2e6b4d", "#f6eedc"), packet("salt", "#e9eef0", "#4c8296")
BUTTER, PAPER, CRACKERS, FOIL = packet("butter", "#f4e3a0", "#ead58c", .004), packet("paper", "#e2c48c", "#c7a468"), packet("crackers", "#c9462e", "#f0c65a"), packet("foil", "#e4e7ea", "#d0482f")
SPAGHETTI, TEA, FISH, SUGAR = packet("spaghetti", "#24466b", "#f0d07a"), packet("tea", "#6a2f45", "#e0b45a"), packet("fish", "#2b6f95", "#f6eedc"), packet("sugar", "#e9a9b4", "#a63a52")
COCOA = packet("cocoa", "#5a3221", "#e0a94c")
APPLE, PEAR_APPLE, ONION, TOMATO = fruit("#b8301f"), fruit("#8fae3a"), fruit("#c98a4a", "onion"), fruit("#c8311f", "tomato")
LEMON, ORANGE, LIME, POTATO = fruit("#efc12a", "citrus"), fruit("#e8862a", "citrus"), fruit("#7fa83a", "citrus"), fruit("#c9a26a", "potato")
# Lying along the road, on the floor (what fell out of the shopping, and what is still to be put away), on the table, and on the worktops.
LONG = {
    "floor": (PASTA, cucumber, row_of_tins(0), CRACKERS, carrots, TEA, loaf, FISH, eggs, SPAGHETTI, courgettes, row_of_tins(2), SUGAR, salami, FOIL, RICE, tea_towel, COCOA, BUTTER),
    "table": (COCOA, espresso, SUGAR, books, jars("cinnamon", "paprika", "turmeric", "cumin"), BUTTER, eggs, PAPER, tea_towel, CRACKERS),
    "top": (TEA, jars("oregano", "pepper", "chilli", "thyme"), espresso, SPAGHETTI, row_of_tins(1), sponges, books, CRACKERS, jars("turmeric", "cumin", "cinnamon", "paprika", lid="#2f3b40"), FOIL, cheese_block, COCOA, tea_towel, RICE),
}
SMALL = {
    "floor": (TOMATO, one_tin(0), ONION, APPLE, mushroom, LEMON, one_tin(1), POTATO, ORANGE, PEAR_APPLE, one_tin(3), LIME),
    "table": (egg_cup, LEMON, one_jar("cinnamon"), APPLE, espresso, stock_cubes),
    "top": (one_jar("paprika"), LEMON, one_tin(2), espresso, ONION, one_jar("oregano", BRASS), TOMATO, egg_cup),
}
TALL = tall_box("cereal", "#f2b632", "#d9482b"), tall_box("oats", "#efe3c8", "#3f7050")
BLOCKS = {id(s): k for k, s in enumerate([s for s in shapes if s["n"] == "Edge block"])}
hob_blocks = kitchen_models.edge_block


@model("Edge block")
def edge_block(m, s, w, d, h):
    x, y, z = s["x"] * U + 4.1, s["y"] * U + 2.5, s["z0"] * U
    m.turned_by = 0
    if y < .30 and abs(z - TOP) < .02 and min(abs(k - 100 * x) for k in kitchen_models.BESIDE) < .8:
        return hob_blocks(m, s, w, d, h)
    k, where = BLOCKS[id(s)], "floor" if z < .1 else "table" if .7 < z < .8 else "top"
    with upright(m):
        turned = math.sin(m.view) <= -.05
        m.turned_by = -s.get("heading", 0) + (math.pi if turned else 0)
        if h > .10:
            (TALL[k % 2] if w > .08 else bottle)(m, w, d, h)
        elif w > .08:
            pool = LONG[where]
            pool[k * 7 % len(pool) if where == "floor" else k % len(pool)](m, w, d, h)
        else:
            pool = SMALL[where]
            pool[k * 5 % len(pool)](m, w, d, h)
