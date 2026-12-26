"""Everything in the kitchen away from the hob: the room itself, the fridge, the sink and dishwasher, the left worktop, the table,
the trolley, the shopping on the floor and all that lines the road. Each thing fills the space that a car hits."""
import kitchen_bits as bits
import kitchen_models
from kitchen_models import *                                            # noqa: F403
from kitchen_models import MODELS, SPICES, Vector, bmesh, curved, data, door, jar, jars, leaf, making, math, model, one_jar, packet, stock_cubes, toned

WHITE, OAK, PINE, CHEESE = "#eef0ee", "#c89658", "#dcb27a", "#eeb23a"
FINISHES.update({
    "checks": dict(tex="checks", tile=.8, uv="", relief=.7),
    "frost": dict(tex="frost", tile=.30, uv="", relief=.8),
    "staves": dict(tex="ply", tile=.6, uv="grain", relief=.5, long=1.4, boards=7),       # pale boards, glued side by side
    "dust": dict(rough=.95, shiny=0, clear=.32),
    "clear": dict(rough=.06, shiny=.45, clear=.34),
    "icy": dict(rough=.05, shiny=.8),
    "shelfglass": dict(rough=.05, shiny=.9, clear=.66),
    "honey": dict(rough=.06, shiny=.6, clear=.86),
    "dishwater": dict(rough=.07, shiny=.5, clear=.80),
    "eggwhite": dict(rough=.05, shiny=.8, clear=.46),
    "yolk": dict(rough=.09, shiny=.7),
    "dough": dict(tex="dough", tile=.26, uv="", relief=1.0),
    "snow": dict(tex="frost", tile=.12, uv="vary", relief=1.4),
    "scorch": dict(rough=.9, shiny=0, clear=.62),
    "foam": dict(rough=.45, shiny=.3),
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
    m.box("dishwater", "#a9cdc8", (w - .002, d - .002, .001), (0, 0, z + wet), 0)
    for k in range(22):                                    # suds: heaps of bubbles of every size, on both sides of the rack
        side = 1 if k % 2 else -1
        x, y, wide = side * m.random.uniform(.195, .262), m.random.uniform(-.47, .47) * d, m.random.uniform(.026, .050)
        for i in range(10):
            a, far = m.random.uniform(0, 6.28), wide * m.random.uniform(0, 1) ** .7
            r = max(.0035, (wide - far) * m.random.uniform(.28, .50))
            bx, by = x + far * math.cos(a), y + far * 1.5 * math.sin(a)
            if .163 + r * .5 < abs(bx) < w / 2 - .003 and abs(by) < d / 2 - .004:
                m.turned("gloss" if r < .006 else "foam", "#fbfdfd", [(r, 0), (r * .78, r * .58), (0, r * .93)], (bx, by, z + wet), sides=7)
    for x, y, turn in ((.228, -.235, .5), (.236, -.228, .62), (-.232, .125, -.4)):                # cutlery waiting its turn
        with m.moved((x, y, z + wet - .004), turn, .10):
            m.box("alloy", "#c9ced2", (.085, .0075, .0022), (0, 0, 0), .0008)
    dishes = (.215, -.30, .062, "#e9e4d6"), (.205, -.17, .070, "#5f8fa8"), (.215, .27, .060, "#e9e4d6"), (-.215, .20, .066, "#e9e4d6"), (-.205, .06, .058, "#d98a5a"), (-.215, -.26, .064, "#5f8fa8")
    for x, y, r, colour in dishes:
        for k in range(3):
            m.turned("enamel", colour, [(r * .6, 0), (r, .010), (r - .002, .012), (r * .6, .004), (0, .004)], (x + .003 * math.sin(k * 5 + x), y, z + wet - .010 + k * .007), (.06 * math.sin(k + y * 9), .05, 0), 32)
            if k == 2:                                     # a line round the rim, and what was not eaten
                m.turned("enamel", toned(colour, .72), [(r - .006, .0118), (r - .010, .0098)], (x + .003 * math.sin(k * 5 + x), y, z + wet - .010 + k * .007), (.06 * math.sin(k + y * 9), .05, 0), 32)
                m.pebble("food", ("#b5432a", "#d9b23a", "#6f8a3a")[int(abs(y) * 40) % 3], (r * .5, r * .34, .004), (x + r * .12, y - r * .1, z + wet + .008), .2, (0, 0, y * 30), 3)
    m.turned("enamel", "#c65a34", [(.034, 0), (.036, .040), (.033, .040), (.031, .004), (0, .004)], (-.20, -.13, z + wet - .012), (.4, .2, 0), 26)
    m.pebble("cloth", "#f0c534", (.055, .080, .024), (.225, .06, z + wet - .006), .8, (0, 0, .3), 3)


@sheet(("bridge", "right", "#b4bcc3"))
def sink_rack(name, g, faces):
    """The drying rack: steel wires from side to side, close enough for the smallest wheel."""
    (x, y, z, w, d), = spans(faces)
    m, r = Maker("Sink rack", g, x / U, -y / U, z / U), .0026
    n = round(d / .0135)
    for k in range(n + 1):
        m.hose("alloy", "#c5cacd", [(-w / 2, -d / 2 + k * d / n, -r), (w / 2, -d / 2 + k * d / n, -r)], r, 7)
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
        m.hose("satin", wire, [(x, -d / 2 + .002, 0), (x, -d / 2 + .002, h - .002)], .0018, 5)
    for k in range(20):
        y = -d / 2 + (k + .5) * d / 20
        m.hose("satin", wire, [(w / 2 - .002, y, 0), (w / 2 - .002, y, h - .002)], .0018, 5)
        m.hose("satin", wire, [(-w / 2 + .002, y, 0), (-w / 2 + .002, y, h - .002)], .0018, 5)
    for x in (-.24, .24):
        for y in (-d / 2, d / 2):
            m.turned("satin", "#5d6b76", [(.016, -.006), (.018, -.004), (.018, .004), (.016, .006), (0, .006)], (x, y, .004), FRONT, 18)


@sheet(("bench", "rack", "#c3cad0"))
def rack_floor(name, g, faces):
    (x, y, z, w, d), = spans(faces)
    m = Maker("Rack floor", g, x / U, -y / U, z / U)
    m.box("satin", "#6f7f8c", (w - .008, d - .008, .002), (0, 0, -.0042), 0)
    for k in range(40):
        m.box("satin", "#d5dde3", (.0042, d - .006, .003), (-w / 2 + (k + .5) * w / 40, 0, -.003), 0)
    for k in range(9):
        m.box("satin", "#d5dde3", (w - .006, .0042, .003), (0, -d / 2 + (k + .5) * d / 9, -.003), 0)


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
       ("ramp", "ironing", "#7fa3c7"), ("ramp", "", "#f2c24c"), ("ramp", "middle", "#f2c24c"), ("ramp", "forks", "#b4bcc3"))
def ramps(name, g, faces):
    for face in faces:
        RAMPS[g](g, *slope("Ramp " + (g or "cheese"), g, face))


def plank(material, colour, line, thick=.012, groove=True, scars=None):
    """A wooden board with a line round it."""
    def make(g, m, long, wide):
        (m.boards if "boards" in FINISHES[material] else m.box)(material, colour, (long, wide, thick), (long / 2, 0, -thick), .003)
        if groove:
            for side in (-1, 1):
                m.box("satin", line, (long - .05, .0035, .0003), (long / 2, side * (wide / 2 - .022), 0), 0)
            for x in (.025, long - .025):
                m.box("satin", line, (.0035, wide - .044, .0003), (x, 0, 0), 0)
        for k in range(round(long * 22) if scars else 0):  # years of knives
            a = m.random.uniform(-.3, .3) + (1.2 if k % 4 == 0 else 0)
            m.box("satin", scars, (m.random.uniform(.04, .13), .001, .0002), (m.random.uniform(.08, long - .08), m.random.uniform(-.38, .38) * wide, .0001), 0, (0, 0, a))
    return make


def ironing(g, m, long, wide):
    """Its cover: pale blue cotton with a small white print, piped along both sides, and the mark of an iron left on it too long."""
    m.box("cloth", "#a4bfd6", (long, wide, .016), (long / 2, 0, -.016), .006, steps=2)
    for side in (-1, 1):
        m.box("cloth", "#557b9d", (long - .012, .008, .0004), (long / 2, side * (wide / 2 - .010), 0), 0)
    step = .046
    for i in range(int((long - .05) / step)):
        for j in range(int((wide - .05) / step) + 1):
            y = -wide / 2 + .032 + j * step + (step / 2 if i % 2 else 0)
            if y < wide / 2 - .028:
                m.box("cloth", "#eef3f5", (.0075, .0075, .0003), (.03 + i * step, y, 0), 0, (0, 0, math.pi / 4))
    for side in (-1, 1):                                   # the padded edge, rolled under
        m.hose("cloth", "#8fb0cc", [(0, side * wide / 2, -.007), (long, side * wide / 2, -.007)], .0085, 8)
    iron = [(0, 0), (.030, .026), (.075, .043), (.140, .048), (.160, .044), (.166, .034), (.166, -.034), (.160, -.044), (.140, -.048), (.075, -.043), (.030, -.026)]
    with m.moved((long * .60, .035, 0), .35):
        m.flat("scorch", "#4a2810", iron, (0, 0, .0005))
        m.flat("scorch", "#a9865a", [(x * .86 + .012, y * .82) for x, y in iron], (0, 0, .0007))
        for i in range(4):
            for j in (-1, 0, 1):
                m.box("scorch", "#4a2810", (.005, .005, .0002), (.060 + i * .024, j * .016 * (1 + i * .25), .0008), 0)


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
        m.box("alloy", "#c6cbcf", (long - .52, each * .92, .005), (.30 + (long - .52) / 2, y, -.005), .0015)
        for k in (-1, 0, 1):
            m.box("alloy", "#c6cbcf", (.23, each * .25, .005), (long - .115, y + k * each * .335, -.005), .0015)


RAMPS = {
    "rack": plank("plastic", "#cfe6d2", "#7fae8a", .010, scars="#a9cdb0"), "table": plank("walnut", "#ffe9cf", "#6b4022"), "board": plank("walnut", "#fff0d8", "#7c4d28", .016),
    "leaf": table_leaf, "entry": plank("staves", "#eac38c", "#a9743c", .018, scars="#b98a55"), "ironing": ironing, "": cheese, "middle": cheese, "forks": forks,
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


def rime(m, along, deep, z, n, size=1.0, material="frost"):
    """Ice that has grown on something: lumps of every size run together along x, from -along/2 to along/2."""
    for k in range(n):
        x = -along / 2 + along * (k + m.random.uniform(.2, .8)) / n
        w, h = m.random.uniform(.05, .11) * size, m.random.uniform(.018, .046) * size
        m.pebble(material, m.random.choice(("#ffffff", "#eaf6fd", "#d9eefa")), (w, deep * m.random.uniform(.8, 1.25), h), (x, m.random.uniform(-.1, .1) * deep, z), .12, (0, 0, m.random.uniform(-.3, .3)), 3)


LIT = {"4": "bcfg", "1": "bc", "8": "abcdefg", "-": "g", "*": "abfg"}


def digits(m, words, high, at):
    """A lit display, facing the driver: each figure from its seven strips, and * for a degree sign."""
    wide, thick, step = high * .5, high * .13, high * .74
    for k, one in enumerate(words):
        x, size = at[0] + (k - (len(words) - 1) / 2) * step, .45 if one == "*" else 1
        w, h, low = wide * size * (1.5 if one == "*" else 1), high * size * (1.35 if one == "*" else 1), at[2] + (high - high * size * 1.35 if one == "*" else 0)
        for bar in LIT[one]:
            flat = bar in "adg"
            bx = 0 if flat else w / 2 * (1 if bar in "bc" else -1)
            bz = {"a": h, "g": h / 2, "d": 0, "b": h * .5, "f": h * .5, "c": 0, "e": 0}[bar]
            m.box("ember", "#9be7ff", (w - thick if flat else thick, .0012, thick if flat else h / 2), (x + bx, at[1], low + bz - (thick / 2 if flat else 0)), 0)


def icicles(m, along, z, n, longest):
    """Hanging in a row along x: each a bent cone of clear ice."""
    for k in range(n):
        x, long, r = -along / 2 + along * (k + m.random.uniform(.15, .85)) / n, longest * m.random.uniform(.3, 1), m.random.uniform(.0045, .0085)
        m.hose("icy", m.random.choice(("#d8f0fc", "#eefaff", "#c3e6f8")), [(x, 0, z), (x + .001, 0, z - long * .35), (x, -.001, z - long * .75), (x + .001, 0, z - long)], [r * 1.25, r * .8, r * .42, r * .08], 6)


@model("Fridge side")
def fridge_side(m, s, w, d, h):
    """Its thick white walls. Inside, the moulded liner: ledges for the shelves, and frost where the freezer is."""
    m.box("enamel", WHITE, (w, d, h), soft=.005, steps=2)
    inner = -1 if s["x"] * U + 4.1 > .6 else 1
    with m.moved((inner * w / 2, 0, 0), RIGHT_SIDE if inner > 0 else -RIGHT_SIDE):
        m.box("satin", "#f1f8fb", (d - .012, .002, h - .43), (0, -.001, .42), 0)
        m.box("satin", "#cfe8f6", (d - .012, .002, .40), (0, -.001, .01), 0)
        for z in (.425, .60, .69, .78, .87):                  # ledges, that a shelf slides in on
            m.box("satin", "#ffffff", (d - .09, .010, .014), (-.02, -.005, z), .004, steps=2)
            m.box("satin", "#b7cdd8", (d - .09, .008, .003), (-.02, -.004, z - .003), 0)
        m.box("satin", "#ffffff", (.016, .012, h - .02), (d / 2 - .012, -.006, .01), .004, steps=2)       # the lip round the opening
        m.box("satin", "#8fa3ae", (.006, .014, h - .02), (d / 2 - .001, -.006, .01), 0)
        with m.moved((0, -.004, 0)):
            rime(m, d - .10, .022, .235, 9)
            rime(m, d - .16, .018, .34, 6, .8)
            icicles(m, d - .20, .42, 9, .085)
    if inner < 0:                                          # its outside: what a family sticks there
        with m.moved((w / 2, .08, 0), RIGHT_SIDE):
            for name, size, at, lean in (("shopping list", (.115, .150), (-.20, .62), .05), ("drawing", (.20, .150), (.05, .68), -.04), ("calendar", (.14, .172), (.24, .50), .02)):
                m.printed(name, size, (at[0], -.0012, at[1]), (math.pi / 2, lean, 0))
                m.turned("gloss", {"drawing": "#d9482b", "calendar": "#e8b83a"}.get(name, "#3f7fbf"), [(.013, 0), (.012, .006), (.006, .009), (0, .0095)], (at[0], -.001, at[1] + size[1] / 2 - .015), FRONT, 20)
            for k, colour in enumerate(("#4f9a63", "#d9482b", "#e8b83a", "#8a5fb0")):
                m.pebble("gloss", colour, (.030, .030, .008), (-.02 + k * .052, 0, .36 + .02 * (k % 2)), .3, FRONT, 3)


@model("Fridge back")
def fridge_back(m, s, w, d, h):
    """What a driver faces all the way through: above, a ribbed white liner with strips of light, the cold air's grille and the
    dial; below a thick shelf of insulation, the freezer's cooling plate, buried in ice."""
    y = -d / 2
    m.box("satin", "#f3f9fc", (w, d, h), soft=0)
    for k in range(23):
        x = -w * .455 + k * w * .91 / 22
        if abs(x) > .135 and abs(abs(x) - .375) > .028:
            m.box("satin", "#ffffff", (.013, .006, .50), (x, y - .003, .475), .003, steps=2)
            m.box("satin", "#c3d6e0", (.004, .001, .50), (x + .0095, y - .0006, .475), 0)
    for x in (-.375, .375):                                # the light: two tall strips
        m.box("satin", "#ffffff", (.052, .008, .52), (x, y - .004, .465), .004, steps=2)
        m.box("ember", "#eefaff", (.036, .003, .50), (x, y - .0085, .475), .001)
    m.box("satin", "#fbfdfe", (.236, .016, .52), (0, y - .008, .465), .008, steps=3)
    m.turned("satin", "#dbe6ec", [(.074, 0), (.072, .006), (.064, .007), (.062, .002)], (0, y - .016, .84), FRONT, 40)
    m.turned("satin", "#33434d", [(.063, .001), (0, .001)], (0, y - .016, .84), FRONT, 36)
    for k in range(5):
        a = k * 2 * math.pi / 5
        m.pebble("satin", "#6d808c", (.052, .026, .004), (.030 * math.cos(a), y - .0165, .84 + .030 * math.sin(a)), .2, (FRONT[0], -a + .4, 0), 3)
    for k in (.020, .034, .048):
        m.turned("alloy", "#dfe5e8", [(k + .0010, .006), (k + .0010, .0075), (k - .0010, .0075), (k - .0010, .006)], (0, y - .016, .84), FRONT, 32)
    for k in range(5):
        m.box("satin", "#33434d", (.17, .001, .007), (0, y - .0165, .665 + k * .017), 0)
    m.box("gloss", "#14202a", (.150, .004, .060), (0, y - .018, .545), .004, steps=2)
    digits(m, "4*", .034, (-.026, y - .0206, .558))
    for k in range(3):                                     # a snowflake beside it
        a = k * math.pi / 3
        m.rod("ember", "#8fe3ff", (.046 - .014 * math.cos(a), y - .0226, .575 - .014 * math.sin(a)), (.046 + .014 * math.cos(a), y - .0226, .575 + .014 * math.sin(a)), .0014, 5)
    # The floor between fridge and freezer.
    m.box("satin", "#ffffff", (w, .030, .030), (0, y - .015, .405), .006, steps=3)
    # The freezer: a blue plate with its pipe going to and fro, and the ice of years on it.
    m.box("satin", "#a9d3ea", (w, .004, .40), (0, y - .002, .004), 0)
    pipe = []
    for k in range(5):
        z, side = .265 + k * .028, 1 if k % 2 else -1
        pipe += [(-side * .42, y - .010, z), (side * .42, y - .010, z)]
    m.hose("alloy", "#cfe0ea", pipe, .0055, 8)
    with m.moved((0, y - .006, 0)):
        rime(m, w - .02, .046, .225, 15, 1.15)
        rime(m, w - .06, .034, .262, 11, .9)
        rime(m, w - .06, .026, .335, 9, .75)
        rime(m, w - .02, .034, .372, 13, .8)
    with m.moved((0, y - .022, 0)):
        icicles(m, w - .05, .408, 26, .125)
    m.box("satin", "#ffffff", (.150, .062, .062), (.24, y - .031, .292), .006, steps=2)
    m.box("gloss", "#14202a", (.134, .004, .048), (.24, y - .063, .299), .004, steps=2)
    digits(m, "-18*", .030, (.24, y - .0654, .308))


@model("Fridge roof")
def fridge_roof(m, s, w, d, h):
    m.box("enamel", WHITE, (w, d, h), soft=.008, steps=3)
    m.box("board", "#d8b48a", (.30, .22, .11), (-.25, .10, h), .003)
    m.turned("timber", "#b98a55", [(.11, 0), (.15, .075), (.155, .08), (.147, .08), (.105, .008), (0, .008)], (.22, .05, h), sides=32)


def door_bottle(m, kind, x, z):
    """What stands in the door, by its shape."""
    y = -.036
    if kind == "milk":
        m.turned("gloss", "#f7f8f6", [(.024, 0), (.027, .004), (.027, .105), (.023, .130), (.015, .150), (.0145, .172)], (x, y, z), sides=22)
        m.turned("satin", "#2f6fae", [(.0165, .166), (.0165, .181), (0, .181)], (x, y, z), sides=18)
        m.turned("satin", "#5fa3d6", [(.0274, .040), (.0274, .085)], (x, y, z), sides=22)
    elif kind in ("ketchup", "mustard", "mayo"):
        body, top = {"ketchup": ("#c0261c", "#f4f1e6"), "mustard": ("#e6ad1e", "#b8322a"), "mayo": ("#f4efdc", "#2f6fae")}[kind]
        m.turned("gloss", body, [(.021, .020), (.026, .026), (.027, .060), (.024, .095), (.027, .120), (.018, .148)], (x, y, z), sides=22)
        m.turned("satin", top, [(.021, 0), (.022, .003), (.021, .021), (0, .021)], (x, y, z), sides=20)
        m.turned("satin", "#fbf8ee", [(.0274, .046), (.0262, .080)], (x, y, z), sides=22)
        m.turned("gloss", body, [(.018, .148), (.010, .152), (0, .152)], (x, y, z), sides=16)
    elif kind in ("juice", "water", "tonic"):
        body, top = {"juice": ("#e8892a", "#4f9a3c"), "water": ("#a8d5ea", "#2f6fae"), "tonic": ("#3f8a56", "#e8b83a")}[kind]
        m.turned("glass", body, [(.024, 0), (.026, .004), (.026, .110), (.021, .140), (.011, .165), (.0105, .190)], (x, y, z), sides=22)
        m.turned("satin", top, [(.0125, .186), (.0125, .202), (0, .202)], (x, y, z), sides=16)
        m.turned("satin", "#fdfcf5", [(.0264, .050), (.0264, .092)], (x, y, z), sides=22)
        m.turned("satin", top, [(.0267, .062), (.0267, .080)], (x, y, z), sides=22)
    elif kind == "jam":
        m.turned("gloss", "#8f1f33", [(.024, 0), (.026, .003), (.026, .055), (.022, .064)], (x, y, z), sides=22)
        m.turned("satin", "#e9d9b0", [(.024, .063), (.024, .078), (0, .078)], (x, y, z), sides=20)
        m.turned("satin", "#fdfcf5", [(.0264, .016), (.0264, .046)], (x, y, z), sides=22)
    else:                                                  # an egg in its hollow
        m.turned("matte", ("#e2b48c", "#efd3b4")[kind == "pale egg"], [(.010, .004), (.0185, .018), (.0195, .028), (.015, .042), (.007, .051), (0, .053)], (x, y, z), sides=18)


@model("Fridge door")
def fridge_door(m, s, w, d, h):
    """Open against the wall, so its inside is seen: a soft grey seal all round, a moulded liner, and bottles, jars and eggs in its racks, high over the road."""
    m.box("enamel", WHITE, (w - .012, d, h), (-.006, 0, 0), .008, steps=3)
    with m.moved((w / 2, 0, 0), RIGHT_SIDE):
        for x, wide, z, high in ((-d / 2 + .018, .022, .012, h - .024), (d / 2 - .018, .022, .012, h - .024), (0, d - .03, .012, .022), (0, d - .03, h - .034, .022)):
            m.box("satin", "#8d9ca6", (wide, .010, high), (x, .003, z), .003, steps=2)
            m.box("satin", "#5f6e78", (wide * .35 if wide < .1 else wide - .02, .001, high if wide < .1 else high * .35), (x, -.0025, z if wide < .1 else z + .007), 0)
        m.box("satin", "#f6fafc", (d - .085, .010, h - .09), (0, .001, .045), .006, steps=3)
        for z in (.66, 1.20):
            m.box("satin", "#dbe7ee", (d - .16, .001, .30 if z < 1 else .07), (0, -.0045, z), .0)
        racks = ((1.315, ("milk", "ketchup", "juice", "milk", "mustard", "water", "mayo", "tonic", "juice", "ketchup", "milk", "water")),
                 (1.555, ("egg", "pale egg", "egg", "egg", "pale egg", "egg", "jam", "jam", "mustard", "jam", "mayo", "jam")),
                 (.28, ("juice", "tonic", "water", "milk", "tonic", "juice", "water", "tonic", "milk", "juice", "water", "tonic")))
        for z, row in racks:
            m.box("satin", "#ffffff", (d - .10, .070, .006), (0, -.038, z), .002)
            m.box("clear", "#bfe3f4", (d - .10, .004, .058), (0, -.071, z), .001)
            m.box("satin", "#ffffff", (d - .10, .009, .009), (0, -.071, z + .056), .003, steps=2)
            m.box("alloy", "#dfe5e8", (d - .10, .0095, .0022), (0, -.0712, z + .0595), 0)
            for x in (-1, 1):
                m.box("satin", "#ffffff", (.006, .070, .064), (x * (d / 2 - .052), -.038, z), .002)
            for k, kind in enumerate(row):
                door_bottle(m, kind, -.396 + k * .072, z + .006)


@sheet(("spill", "middle", "#c5e4f5"))
def frosty(name, g, faces):
    """The shelf with the road on it, white with frost that nobody can see through. Outside the tape snow has gathered in low drifts, so
    that the road looks swept: a car goes over them."""
    m = Maker("Frost", g)
    for x, y, z, w, d in spans(faces):
        m.box("frost", "#d3e8f6", (w, d, .0004), (x, y, z - .0004), 0)
    z = 1.09
    def drift(x0, y0, x1, y1, wide, high=.015):
        """Snow in one long low bank, blown together: its edge wanders, and it comes and goes."""
        a, b = Vector((x0 - 4.1, 2.5 - y0, z - .0012)), Vector((x1 - 4.1, 2.5 - y1, z - .0012))
        n, way = max(6, round((b - a).length / .011)), (b - a).normalized()
        side, bm, rows = Vector((-way.y, way.x, 0)), bmesh.new(), []
        for k in range(n + 1):
            p, end = a + (b - a) * k / n, min(1, 6 * k / n, 6 * (n - k) / n) ** .5
            wander, broad, tall = .35 * wide * lumps(p, .05, 1), wide * end * (1 + .45 * lumps(p, .035, 2)), high * end * (.75 + .5 * lumps(p, .04, 3))
            row = []
            for j in range(9):
                u = j / 4 - 1
                q = p + side * (wander + u * broad)
                row.append(bm.verts.new(q + Vector((0, 0, max(0, tall * (1 - u * u) ** .8 * (1 + .30 * lumps(q, .012, 4)))))))
            rows.append(row)
        for p, q in zip(rows, rows[1:]):
            for j in range(8):
                bm.faces.new((p[j], q[j], q[j + 1], p[j + 1]))
        bm.normal_update()
        if sum(f.normal.z for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        tinted(m.add(bm, "snow", "#ffffff", as_drawn=True), lambda x, y, up: mixed("#cfe3f0", "#ffffff", (up - z) / high * 1.6 + .25))
    drift(.160, .71, .160, .13, .020)
    drift(1.072, .41, 1.072, .13, .017)
    drift(.15, .105, .29, .080, .022, .018)                # deepest in its two back corners
    drift(1.08, .105, .96, .080, .022, .018)
    drift(.545, .72, .545, 1.06, .014, .011)


@model("Top shelf", "Middle shelf", "Shelf front")
def shelf(m, s, w, d, h):
    """The white rim round a shelf, glass for the one along the back; and beneath the road's, the salad drawer."""
    if s["n"] == "Top shelf":
        m.box("shelfglass", "#9fc9c6", (w, d, .004), (0, 0, .006), 0)
    for sy in (-1, 1):
        m.box("satin", "#ffffff", (w, .016, .017), (0, sy * (d / 2 - .008), -.008), .004, steps=2)
        m.box("alloy", "#dfe5e8", (w, .003, .0022), (0, sy * (d / 2 - .0145), .0092), 0)
    for sx in (-1, 1):
        m.box("satin", "#ffffff", (.014, d, .017), (sx * (w / 2 - .007), 0, -.008), .004, steps=2)
    if s["n"] != "Middle shelf":
        return
    with m.moved((0, -d / 2 + .004, 0)):                      # ice hangs from its front edge
        icicles(m, w - .06, -.004, 11, .06)
    floor, x, y = -(s["z0"] * U - .862), -.03, .13
    for k in range(9):
        r = (.042, .034, .05)[k % 3]
        m.pebble("satin", ("#6fa04a", "#c0392b", "#8dbb5a")[k % 3], (2 * r, 2 * r, 1.7 * r), (x - .17 + (k % 5) * .085, y - .09 + (k // 5) * .13, floor + .01), .15, (0, 0, k), 4)
    for sx, sy, wide in ((0, -1, .44), (1, 0, .32), (-1, 0, .32)):
        with m.moved((x + sx * .22, y + sy * .16, floor), math.atan2(sy, sx) + math.pi / 2):
            m.box("clear", "#cfe8f4", (wide, .004, .15), (0, 0, 0), .001)
            m.box("satin", "#f4fafc", (wide, .010, .010), (0, 0, .145), .003)


@model("Shelf edge")
def shelf_edge(m, s, w, d, h):
    m.box("clear", "#9fd0ea", (w, d, h), soft=.003, steps=2)
    m.box("satin", "#ffffff", (w + .003, d + .003, .010), (0, 0, h - .010), .004, steps=2)
    m.box("satin", "#ffffff", (w + .002, d + .002, .008), (0, 0, 0), .003, steps=2)


@model("Juice")
def juice(m, s, w, d, h):
    """Two tall cartons with a screw cap in their sloping tops."""
    for k, x in enumerate((0,)):
        body = h * .78
        m.box("card", "#f08a1d", (w, d, body), (x, 0, 0), .002)
        m.printed("juice", (w - .006, min(body - .006, (w - .006) * 1.4)), (x, -d / 2 - .0005, body * .5), FRONT)
        with m.moved((x, 0, 0), RIGHT_SIDE):
            m.printed("juice", (d - .006, min(body - .006, (d - .006) * 1.4)), (0, -w / 2 - .0005, body * .5), FRONT)
        bm = bmesh.new()
        low = [bm.verts.new((sx * w / 2, sy * d / 2, body)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        high = [bm.verts.new((sx * w / 2, sy * .002, h - .020)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for j in range(4):
            bm.faces.new((low[j], low[(j + 1) % 4], high[(j + 1) % 4], high[j]))
        bm.faces.new(high)
        m.add(bm, "card", "#f6a544", smooth=False)
        m.box("card", "#e07a12", (w, .005, .020), (x, 0, h - .020), .0008)
        m.turned("satin", "#4f9a3c", [(.013, 0), (.013, .012), (.011, .014), (0, .014)], (x, -d * .25, body + (h - .02 - body) * .5 - .002), (math.radians(35), 0, 0), 20)


@model("Leftovers")
def leftovers(m, s, w, d, h):
    """Last night's pasta in a glass box, under a blue lid that clips on."""
    m.box("food", "#d9702b", (w - .012, d - .012, h * .62), (0, 0, .003), .010, steps=2)
    for k in range(16):
        a = k * 2.1
        m.rod("food", ("#f2d487", "#eac46c")[k % 2], (-w * .36 + (k % 5) * w * .18, -d * .34 + (k // 5) * d * .2, h * .62), (-w * .36 + (k % 5) * w * .18 + .024 * math.cos(a), -d * .34 + (k // 5) * d * .2 + .024 * math.sin(a), h * .66), .0055, 8)
    m.box("clear", "#cfe8f4", (w, d, h - .010), (0, 0, 0), .006, steps=2, corner=.016)
    m.box("satin", "#3f86c4", (w + .004, d + .004, .010), (0, 0, h - .010), .004, steps=2, corner=.018)
    m.box("satin", "#6aa8dc", (w - .030, d - .030, .0025), (0, 0, h), .001, corner=.012)
    for y in (-1, 1):
        m.box("satin", "#2f6fae", (w * .42, .006, .020), (0, y * (d / 2 + .003), h - .018), .002)


@model("Pickles")
def pickles(m, s, w, d, h):
    r = min(w, d) / 2
    for k in range(6):
        a = k * math.pi / 3
        x, y = r * .56 * math.cos(a), r * .56 * math.sin(a)
        m.hose("food", ("#7f9a3c", "#6b8a30")[k % 2], [(x, y, .008), (x * 1.05, y * 1.05, h * .35), (x, y, h * .70)], [r * .20, r * .30, r * .16], 10)
    m.turned("clear", "#d5e6a4", [(r * .92, 0), (r, .005), (r, h * .74), (r * .80, h * .85)], sides=30)
    m.turned("satin", "#fbf8ea", [(r * 1.006, h * .20), (r * 1.006, h * .52)], sides=30)
    m.turned("satin", "#5f8a34", [(r * 1.012, h * .27), (r * 1.012, h * .33)], sides=30)
    m.turned("alloy", BRASS, [(r * .86, h * .84), (r * .90, h * .86), (r * .90, h * .98), (r * .84, h), (0, h)], sides=30)


@model("Strawberries")
def strawberries(m, s, w, d, h):
    for k in range(17):
        x, y = -w * .36 + (k % 5) * w * .18, -d * .34 + (k // 5) * d * .21
        with m.moved((x, y, h * .40 + .006 * (k % 3)), k * 1.9, .5 * math.sin(k)):
            berry = m.turned("gloss", "#d3202b", [(0, 0), (.006, .0025), (.010, .006), (.0150, .014), (.0185, .022), (.0190, .027), (.0175, .031), (.0140, .0345), (.009, .036), (0, .036)], sides=20)
            tinted(berry, lambda x, y, z: mixed("#e8352f" if (int(9 * math.atan2(y, x) / math.pi) + int(z * 260)) % 2 else "#a5121f", "#f3b08a", max(0, z - .031) * 130))
            for j in range(5):
                a = j * 1.257
                m.flat("satin", "#4f9a3c", [(0, 0), (.009 * math.cos(a - .35), .009 * math.sin(a - .35)), (.016 * math.cos(a), .016 * math.sin(a)), (.009 * math.cos(a + .35), .009 * math.sin(a + .35))], (0, 0, .0368 + .0001 * j))
    m.box("food", "#a81722", (w - .02, d - .02, h * .45), (0, 0, .003), .010)
    m.box("clear", "#e2f2f8", (w, d, h * .82), (0, 0, 0), .005, steps=2, corner=.014)
    m.box("satin", "#fdfcf5", (w * .55, .0012, h * .42), (0, -d / 2 - .0006, h * .20), 0)
    m.box("satin", "#d3202b", (w * .55, .0014, h * .13), (0, -d / 2 - .0008, h * .34), 0)


@model("Jam")
def jam(m, s, w, d, h):
    """Homemade, a red checked cloth tied over its lid."""
    r = min(w, d) / 2
    m.turned("gloss", "#7d1428", [(r * .88, 0), (r * .96, .005), (r * .96, h * .70), (r * .8, h * .78)], sides=28)
    m.turned("satin", "#fdfcf5", [(r * .966, h * .16), (r * .966, h * .52)], sides=28)
    m.turned("cloth", "#d9423a", [(r * 1.04, h * .70), (r * .84, h * .80), (r * .88, h * .97), (r * .76, h), (0, h)], sides=24)
    for k in range(-2, 3):
        long = 2 * math.sqrt(max(0, (r * .74) ** 2 - (k * r * .30) ** 2))
        m.box("cloth", "#fbf3ec", (long, r * .12, .0006), (0, k * r * .30, h), 0)
        m.box("cloth", "#fbf3ec", (r * .12, long, .0005), (k * r * .30, 0, h), 0)
    m.turned("cloth", "#e8dcc0", [(r * .87, h * .785), (r * .90, h * .80), (r * .87, h * .815)], sides=24)


@model("Blue bowl")
def blue_bowl(m, s, w, d, h):
    """Grapes in an enamel bowl."""
    r = min(w, d) / 2
    m.turned("enamel", "#2f6fae", [(r * .45, 0), (r * .50, .003), (r * .84, h * .42), (r, h * .74), (r * .97, h * .75), (r * .80, h * .44), (0, h * .16)], sides=36)
    m.turned("enamel", "#ffffff", [(r * 1.004, h * .715), (r * 1.004, h * .755), (r * .965, h * .755)], sides=36)
    for k in range(34):
        a, far, up = k * 2.4, r * .80 * math.sqrt((k % 22 + .5) / 22), 1 if k > 21 else 0
        far = far if not up else far * .62
        grape = m.pebble("gloss", ("#7fae3e", "#93bf4e", "#6d9c34")[k % 3], (.025, .025, .026), (far * math.cos(a), far * math.sin(a), h * .50 + up * .017), .02, cuts=4)
        tinted(grape, lambda x, y, z: mixed("#5f8f2c", "#c2d982", z / .026 * .6 + .35 * lumps((x, y, z), .012, k)))
    m.hose("matte", "#7a6a3a", [(0, 0, h * .85), (.012, .006, h * .98), (.030, .008, h * .99)], .0018, 6)


@model("Fish fingers")
def fish_fingers(m, s, w, d, h):
    """Two boxes, one on the other, with ice on top."""
    packet("fish", "#2b6f95", "#24607f", .002)(m, w, d, h * .5)
    with m.moved((0, 0, h * .5), .07):
        packet("fish", "#2b6f95", "#24607f", .002)(m, w * .96, d * .94, h * .5)
    with m.moved((-w * .30, d * .22, 0)):
        rime(m, w * .4, .06, h - .004, 3, .6)


@model("Frozen peas")
def frozen_peas(m, s, w, d, h):
    """A plump bag, crimped at both ends, stiff with frost."""
    seed = m.random.uniform(0, 50)
    film = m.pebble("gloss", "#2f8f4e", (w * .97, d * .84, h * .92), (0, 0, 0), .60, cuts=15)
    # Full of peas, which show through it, and pulled into creases towards its two seams.
    crease = lambda x, y: math.sin(150 * x + 9 * lumps((x, y, 0), .05, seed)) * max(0, abs(y) / (d * .42) - .45) * 1.8
    dented(film, lambda x, y, z: .0016 * lumps((x, y, z), .011, seed) + .0022 * crease(x, y) * (z > .004))
    tinted(film, lambda x, y, z: mixed("#2c8a4a", "#8fd0a0", .10 + .45 * max(0, lumps((x, y, z), .012, seed)) * .6 + .35 * max(0, crease(x, y))))
    for y in (-1, 1):
        m.box("satin", "#dff2e2", (w * .84, d * .10, .004), (0, y * d * .44, h * .30), .001)
        for k in range(9):
            m.box("satin", "#a9d6b4", (.003, d * .10, .0046), (-w * .38 + k * w * .095, y * d * .44, h * .30), 0)
    with m.moved((0, 0, h * .925)):
        with upright(m):
            wide = min(w, d * 1.15) * .66
            m.bent("peas", (wide, wide * .87), lambda u: .003 - .011 * (2 * u - 1) ** 2 + .0012)
    with m.moved((w * .33, d * .27, 0)):
        rime(m, .05, .04, h * .60, 2, .55)


@model("Ice cream")
def ice_cream(m, s, w, d, h):
    r = min(w, d) / 2
    m.turned("card", "#f7ecd0", [(r * .80, 0), (r * .82, .003), (r * .95, h * .84)], sides=40)
    m.turned("satin", "#7a3b5e", [(r * .845, h * .16), (r * .885, h * .42)], sides=40)
    m.turned("satin", "#e58aa2", [(r * .890, h * .46), (r * .905, h * .54)], sides=40)
    m.turned("card", "#7a3b5e", [(r * .985, h * .80), (r, h * .82), (r, h * .97), (r * .97, h)], sides=40)
    m.turned("card", "#f7ecd0", [(r * .97, h), (0, h)], sides=40)
    with upright(m):
        m.printed("vanilla", (r * 1.36, r * 1.36), (0, 0, h + .0006))
    for k in range(9):
        a = 2.4 + k * .27
        m.pebble("frost", ("#ffffff", "#e6f5fd")[k % 2], (.022, .022, .009), (r * .93 * math.cos(a), r * .93 * math.sin(a), h - .003), .1, cuts=3)


@model("Ice tray")
def ice_tray(m, s, w, d, h):
    """Blue rubber, with its cubes in; two have been pushed out."""
    m.box("satin", "#2f86c9", (w, d, h * .80), (0, 0, 0), .006, steps=2, corner=.010)
    for i in range(4):
        for j in range(3):
            x, y, a = (i - 1.5) * w * .232, (j - 1) * d * .30, .0
            out = (i, j) in ((3, 0), (1, 2))
            m.box("satin", "#1f6aa6", (w * .205, d * .265, .001), (x, y, h * .80), 0)
            m.box("icy", "#e4f6ff", (w * .185, d * .235, h * .34), (x, y, h * .72 if not out else h * .84), .004, turn=(0, 0, .35 if out else 0), steps=2)


@model("Cutlery basket")
def cutlery_basket(m, s, w, d, h):
    m.box("satin", "#8d99a2", (w, d, h), (0, 0, 0), .006, steps=2)
    for sy in (-1, 1):
        for k in range(8):
            for z in range(3):
                m.box("satin", "#4d5860", (w * .075, .001, h * .20), (-w * .42 + k * w * .12, sy * (d / 2 + .0004), h * (.10 + .29 * z)), 0)


@model("Bread board wedge")
def bread_wedge(m, s, w, d, h):
    m.box("timber", "#b98544", (w, d, h), (0, 0, 0), .001)


@model("Spice rack")
def spice_rack(m, s, w, d, h):
    """A low wooden rack against the tiles, full of little jars."""
    rows = 2 if d > .1 else 1
    m.box("timber", "#a9713f", (w, d, .010), (0, 0, 0), .002)
    n, names = max(2, round(w / .058)), list(SPICES)
    for j in range(rows):
        y = ((j + .5) / rows - .5) * (d - .012)
        r = min(w / n / 2 - .001, (d - .014) / rows / 2 - .001)
        for k in range(n):
            jar(m, names[(k * 3 + j * 5) % len(names)], r, h - .012 - .003 * ((k + j) % 2), (-w / 2 + (k + .5) * w / n, y, .010))
    for y in (-1, 1):
        m.box("timber", "#b98148", (w, .007, .024), (0, y * (d / 2 - .0035), .006), .002, steps=2)
    for x in (-1, 1):
        m.box("timber", "#b98148", (.009, d, h * .72), (x * (w / 2 - .0045), 0, 0), .003, steps=2)


@model("Pasta jar")
def pasta_jar(m, s, w, d, h):
    r = w / 2
    m.turned("food", "#ecc877", [(r * .86, .004), (r * .86, h * .66), (0, h * .67)], sides=26)
    for k in range(int(r * 520)):
        a, z = k * 2.4, .01 + (k * 7 % 20) / 20 * h * .60
        m.rod("food", ("#f4d88f", "#dcb257")[k % 2], (r * .875 * math.cos(a), r * .875 * math.sin(a), z), (r * .875 * math.cos(a + .35), r * .875 * math.sin(a + .35), z + .014), .0038, 6)
    m.turned("clear", "#dbeaf0", [(r * .94, 0), (r, .005), (r, h * .80), (r * .92, h * .86)], sides=32)
    m.turned("timber", "#b07a48", [(r * .90, h * .85), (r * .96, h * .87), (r * .96, h * .98), (r * .92, h), (0, h)], sides=32)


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
    m.turned("food", colour, [(0, 0), (r * .60, h * .06), (r * .94, h * .30), (r, h * .5), (r * .92, h * .72), (r * .58, h * .93), (0, h * .985)], sides=14)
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
    metal = ("alloy", "#dfe2e4")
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
    """Biscuit dough rolled out on a floured table: flour thrown wide and thin, the sheet of dough on it with its soft thick edge,
    dusted, with the rounds the cutter has pressed and two it has taken out."""
    m, z, line = Maker("Flour", g), faces[0][0][2] * U, smooth_edge(faces[0])
    mid = sum(line, Vector()) / len(line)
    # The sheet of dough: longer than wide, its edge split and pulled about by the pin, thicker there, and dimpled all over.
    n, edge = 132, []
    for i in range(n):
        t = i * len(line) / n
        p = line[int(t)].lerp(line[(int(t) + 1) % len(line)], t % 1)
        a = i * 2 * math.pi / n
        split = max(0, math.sin(a * 9 + 2 * math.sin(3 * a))) ** 10 * .055
        s = .90 + .035 * lumps((math.cos(a), math.sin(a), 0), .45, 5) + .014 * lumps((math.cos(a), math.sin(a), 0), .10, 6) - split
        edge.append(Vector((mid.x + (p.x - mid.x) * s, mid.y + (p.y - mid.y) * s * .97, 0)))
    def high(p, rim):
        up = .0040 * (1 - (1 - min(1, rim / .0065)) ** 2) ** .5
        roll = .0013 * math.exp(-((rim - .009) / .006) ** 2)
        return up + roll + .0007 * lumps(p, .035, 1) * min(1, rim / .02) + .0004 * lumps(p, .012, 2) * min(1, rim / .01)
    def hue(x, y, up):
        wash = lumps((x, y, 0), .09, 8)
        return mixed("#dcc692" if up - z < .0022 else "#fff4d6", "#fffdf4", .4 + .5 * wash)
    spread(m, "dough", "#f4e6c2", edge, z, high, 18, hue)
    # Flour thrown over the table: thick near the dough and thinner further out, and a heap that is still to be used.
    fine = []
    for k in range(1500):
        p, out = edge[m.random.randrange(n)], abs(m.random.gauss(0, 1)) * .13 + (.6 if k % 9 == 0 else 0) * m.random.random() ** 2 * .5
        fine.append((mid.x + (p.x - mid.x) * (1 + out) + m.random.gauss(0, .004), mid.y + (p.y - mid.y) * (1 + out * 1.2) + m.random.gauss(0, .004), z, m.random.uniform(.0006, .0016 if k % 6 else .0030)))
    specks(m, "matte", "#fbf7ec", fine)
    specks(m, "matte", "#fffdf6", [(mid.x + m.random.uniform(-.42, .42), mid.y + m.random.gauss(0, .045), z + .0042, m.random.uniform(.0006, .0018)) for k in range(170)])
    # What the cutter has done: rings pressed in, and two rounds taken out, with the floured table at the bottom of the hole.
    for dx, dy, out in ((-.35, -.004, False), (-.245, .030, True), (-.14, -.030, False), (.12, .034, False), (.23, -.022, True), (.345, .014, False)):
        r, at = .036, (mid.x + dx, mid.y + dy, z + .0040)
        if out:
            tinted(m.turned("timber", "#7a5535", [(r - .0012, .00055), (0, .00055)], at, sides=34), lambda x, y, up: 1.0 + .35 * lumps((x, y, 0), .012, dx))
            m.turned("dough", "#b9a06c", [(r + .0002, .0009), (r - .0030, .0006)], at, sides=34)      # the cut edge, in shade
            m.turned("dough", "#fbf0d2", [(r + .0050, -.0003), (r + .0028, .0011), (r + .0006, .0012), (r - .0002, .0006)], at, sides=34)
            specks(m, "matte", "#fbf7ec", [(at[0] + r * .8 * m.random.uniform(-1, 1) * .7, at[1] + r * .8 * m.random.uniform(-1, 1) * .7, at[2] + .0006, m.random.uniform(.0006, .0016)) for _ in range(46)])
        else:
            m.turned("dough", "#d2bd8c", [(r + .0010, .0008), (r - .0010, .0008)], at, sides=34)
            m.turned("dough", "#fbf0d2", [(r + .0040, -.0003), (r + .0020, .0011), (r + .0009, .0008)], at, sides=34)
    # Offcuts, curled up on the table.
    for k, (dx, dy, long, turn) in enumerate(((-.47, .075, .050, .5), (.44, -.085, .060, -.4), (.49, .050, .034, 1.2))):
        with m.moved((mid.x + dx, mid.y + dy, z), turn):
            strip = m.hose("dough", "#efdfb6", [(-long / 2, 0, .0022), (-long * .2, .006, .0028), (long * .15, .003, .0024), (long * .4, -.006, .0030), (long / 2, -.002, .0052)], [.0024, .0052, .0056, .0044, .0014], 10, flat=.45)
            dented(strip, lambda x, y, up: .0006 * lumps((x, y, up), .010, k))


@sheet(("honey", "table", "#e09a1c"))
def honey(name, g, faces):
    m, z, line = Maker("Honey", g), faces[0][0][2] * U, smooth_edge(faces[0])
    full = [a.lerp(b, t) for a, b in zip(line, line[1:] + line[:1]) for t in (0, .5)]
    # Thick and slow: it stands up at its edge, and folds where it ran down off the spoon.
    def high(p, rim):
        fold = math.sin(26 * (p - Vector((.02, .02, 0))).length / .30 + 1.5 * lumps(p, .10, 2))
        return .0042 * (1 - (1 - min(1, rim / .014)) ** 2) ** .5 + .0005 * fold * min(1, rim / .03) + .0008 * lumps(p, .06, 3) * min(1, rim / .02)
    spread(m, "honey", "#d98a14", full, z, high, 16,
           lambda x, y, up: mixed(mixed("#5f2a02", "#cf7a10", (up - z) / .0040), "#ffd668", min(1, (up - z) / .004) * (.10 + .55 * max(0, math.sin(26 * math.hypot(x - .02, y - .02) / .30 + 1.5 * lumps((x, y, z), .10, 2))) ** 3)))


@sheet(("soap", "", "#35b45c"))
def soap(name, g, faces):
    """Nothing: src/kitchen/soap.ts paints the pool round the bottle."""


@sheet(("egg", "", "#f2ecd2"))
def dropped_egg(name, g, faces):
    """An egg that fell on the floor and broke: clear white run out wide, thicker round the yolk, and the shell in pieces."""
    m, z, line = Maker("Dropped egg", g), faces[0][0][2] * U, smooth_edge(faces[0])
    mid = sum(line, Vector()) / len(line)
    full = [a.lerp(b, t) for a, b in zip(line, line[1:] + line[:1]) for t in (0, .5)]
    run = [mid + (p - mid) * (.97 + .09 * lumps(p - mid, .05, 1) + .035 * lumps(p - mid, .02, 2)) for p in full]
    round_ = lambda deep, wide: lambda p, rim: deep * (1 - (1 - min(1, rim / wide)) ** 2) ** .5
    edge, thickest = round_(.0024, .007), round_(.0040, .016)
    spread(m, "eggwhite", "#f4efd8", run, z, lambda p, rim: edge(p, rim) + .0003 * lumps(p, .02, 3), 10)
    heart = mid + Vector((.010, -.004, 0))
    spread(m, "eggwhite", "#fbf5dc", [heart + (p - mid) * (.52 + .10 * lumps(p - mid, .05, 4)) for p in full], z + .0014, thickest, 9)
    yolk = m.turned("yolk", "#f2a010", [(.0245, 0), (.0262, .0030), (.0252, .0070), (.0215, .0108), (.0150, .0134), (.0075, .0146), (0, .0150)], (heart.x, heart.y, z + .002), sides=36)
    tinted(yolk, lambda x, y, up: mixed("#dd7a06", "#fbb924", up / .015 * 1.2))
    m.hose("yolk", "#f0a11a", [(heart.x + .022, heart.y - .008, z + .0044), (heart.x + .046, heart.y - .020, z + .0040), (heart.x + .068, heart.y - .022, z + .0030)], [.0060, .0042, .0010], 8, flat=.45)
    # Two halves of the shell, broken unevenly, one on its side; and splinters.
    def half_shell(at, turn, tip, colour, tall):
        n, r = 26, .0235
        with m.moved(at, turn, tip):
            for inside in (0, 1):
                bm, rows, q = bmesh.new(), [], r - .0007 * inside
                for k in range(9):
                    a = k / 8 * math.pi / 2
                    ring = []
                    for j in range(n):
                        b = j * 2 * math.pi / n
                        jag = 1 + (.16 * (1 if j % 2 else -1) * (.4 + abs(lumps((math.cos(b), math.sin(b), 0), .3, 3))) if k == 8 else 0)
                        ring.append(bm.verts.new((q * math.sin(a) * math.cos(b), q * math.sin(a) * math.sin(b), r - q * math.cos(a) + (tall * (k / 8) ** 3) * jag)))
                    rows.append(ring)
                for p, o in zip(rows, rows[1:]):
                    for j in range(n):
                        f = (p[j], p[(j + 1) % n], o[(j + 1) % n], o[j])
                        bm.faces.new(f[::-1] if inside else f)
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
                m.add(bm, "matte", "#fbf5ea" if inside else colour, as_drawn=True)
    half_shell((mid.x - .072, mid.y + .036, z + .001), .8, .30, "#cf9866", .004)
    half_shell((mid.x + .070, mid.y + .046, z + .006), 2.2, .75, "#cf9866", .004)
    for k in range(13):
        a, far = k * 2.4, m.random.uniform(.045, .105)
        x, y, r = mid.x + far * 1.1 * math.cos(a), mid.y + far * .85 * math.sin(a), m.random.uniform(.0022, .0058)
        m.cut("matte", ("#cf9866", "#fbf5ea")[k % 3 == 0], [(r * m.random.uniform(.6, 1.2) * math.cos(t), r * m.random.uniform(.6, 1.2) * math.sin(t)) for t in (0, 1.4, 2.7, 4.2, 5.3)], .0008, (x, y, z + .0026), (m.random.uniform(-.3, .3), m.random.uniform(-.3, .3), a))


@model("Biscuit")
def biscuit(m, s, w, d, h):
    """A chocolate chip cookie: never quite round, cracked on top, browner at its edge. Cars drive over them."""
    r, spin, seed = w / 2, m.random.uniform(0, 6.28), m.random.uniform(0, 50)
    with m.moved((m.random.uniform(-.002, .002), m.random.uniform(-.002, .002), 0), spin):
        top = m.turned("crumb", "#d79c55", [(r * .93, 0), (r, h * .40), (r * .985, h * .75), (r * .90, h + .0008), (r * .72, h + .0014), (r * .48, h + .0022), (r * .24, h + .0024), (0, h + .0026)], sides=26)
        dented(top, lambda x, y, z: .0011 * lumps((x, y, 0), .016, seed) + .0006 * lumps((x, y, 0), .007, seed))
        tinted(top, lambda x, y, z: mixed("#e9bd78", "#a8662c", (math.hypot(x, y) / r - .55) * 1.9 + .30 * lumps((x, y, 0), .014, seed)))
        for k in range(5):                                 # cracks, open and paler inside
            a, far, long = k * 1.3 + m.random.uniform(0, .6), r * m.random.uniform(.2, .62), r * m.random.uniform(.30, .55)
            m.hose("crumb", "#8a5426", [(far * math.cos(a) + q * long * math.cos(a + 1.2 + q), far * math.sin(a) + q * long * math.sin(a + 1.2 + q), h + .0019) for q in (-.5, 0, .5)], [.0003, .0011, .0003], 4, flat=.6)
        for k in range(8):                                 # chips, half sunk and never the same
            a, far, size = k * 2.4 + .4, r * (.14 + .64 * ((k * .37) % 1)), r * m.random.uniform(.11, .18)
            chip = m.pebble("satin", ("#3b2114", "#4a2a18")[k % 2], (2 * size, 1.6 * size, .0042), (far * math.cos(a), far * math.sin(a), h + .0004), .3, (0, 0, a * 3), 1)
            dented(chip, lambda x, y, z: .12 * size * lumps((x, y, z), .004, k))


@sheet(("bench", "table", "#d9b27c"))
def chopping_board(name, g, faces):
    (x, y, z, w, d), = spans(faces)
    m, thick = Maker("Chopping board", g, x / U, -y / U, z / U), .009
    m.boards("staves", "#efca94", (w, d, thick), (0, 0, -thick), .003, wide=.07)
    for side in (-1, 1):
        m.box("satin", "#a9743c", (w - .036, .004, .0003), (0, side * (d / 2 - .018), 0), 0)
        m.box("satin", "#a9743c", (.004, d - .036, .0003), (side * (w / 2 - .018), 0, 0), 0)
    for k in range(30):                                    # years of knives
        a = m.random.uniform(-.3, .3) + (1.3 if k % 4 == 0 else 0)
        m.box("satin", "#c79a62", (m.random.uniform(.04, .12), .001, .0002), (m.random.uniform(-.44, .44) * w, m.random.uniform(-.38, .38) * d, .0001), 0, (0, 0, a))
    for k in range(34):                                    # what is left of the chopping: no thicker than a leaf
        px, py = m.random.uniform(-.46, .46) * w, m.random.uniform(-.44, .44) * d
        r = m.random.uniform(.003, .008)
        if k % 3 == 0:
            m.turned("food", "#ea8b34", [(r, .0008), (0, .0008)], (px, py, 0), sides=12)
        else:
            m.flat("satin", ("#4f8a3a", "#6fa04a")[k % 2], [(r * (1 + .4 * math.sin(3 * a)) * math.cos(a), r * (1 + .4 * math.sin(3 * a)) * math.sin(a)) for a in (j * math.pi / 6 for j in range(12))], (px, py, .0006))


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
    lid = TOP - s["z0"] * U + .0002                         # the top that cars drive on lies a little above the wood
    # What lies on it is flat, and driven over: a tea towel, the shopping list, a child's drawing, and crumbs from the bread.
    m.printed("towel", (.17, .226), (.40, -.12, lid + .0008), (0, 0, 1.25))
    m.printed("shopping list", (.085, .11), (-.50, .19, lid + .0008), (0, 0, -.25))
    m.printed("drawing", (.15, .112), (-.22, .20, lid + .0008), (0, 0, .12))
    m.turned("satin", "#2f6b4d", [(.0035, 0), (.0035, .0008), (0, .0008)], (-.50, .255, lid + .0008), sides=8)
    with m.moved((-.36, .16, lid), .5):
        m.hose("satin", "#d9b23a", [(-.07, 0, .0045), (.055, 0, .0045), (.07, 0, .0045)], [.0042, .0042, .0006], 6)
        m.hose("satin", "#e7a0a8", [(-.085, 0, .0045), (-.07, 0, .0045)], .0042, 6)
    for k in range(60):
        a, far = m.random.uniform(0, 6.28), m.random.uniform(0, 1) ** .6
        size = m.random.uniform(.0012, .0036)
        m.turned("matte", ("#d9b074", "#c49354", "#ead2a4")[k % 3], [(size, 0), (size * .6, size * .5), (0, size * .6)], (.05 + .30 * far * math.cos(a), .05 + .17 * far * math.sin(a), lid), sides=5)
    for k in range(14):                                    # where the bread knife has been
        a = m.random.uniform(-.25, .25) + (.9 if k % 3 == 0 else 0)
        m.box("matte", "#4f331d", (m.random.uniform(.04, .12), .0009, .0002), (m.random.uniform(-.1, .22), m.random.uniform(-.12, .2), lid + .0003), 0, (0, 0, a))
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


# ------------------------------------------------------------------ what lines the road
def tin(m, name, colour, r, h, at=(0, 0, 0)):
    with m.moved(at):
        m.turned("alloy", "#cfd3d6", [(r - .001, 0), (r, .001), (r, .003), (r - .0012, .004)], sides=16)
        m.turned("satin", colour, [(r - .0012, .004), (r - .0012, h - .004)], sides=16)
        m.turned("alloy", "#cfd3d6", [(r - .0012, h - .004), (r, h - .003), (r, h - .0006), (r - .002, h), (r - .003, h - .002), (0, h - .002)], sides=16)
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
    seed = m.random.uniform(0, 50)
    crust = m.pebble("crumb", "#c98a45", (w, d, h), (0, 0, 0), .42, cuts=8)
    dented(crust, lambda x, y, z: .0014 * lumps((x, y, z), .030, seed))
    tinted(crust, lambda x, y, z: mixed(mixed("#e2b472", "#b8702e", z / h * 1.1 + .28 * lumps((x, y, z), .025, seed)), "#8a4a1c", (abs(x) / w - .40) * 7))
    n = max(2, round(w / .042))
    for k in range(n):                                     # each slash has opened: pale inside, one lip lifted and burnt
        x, long = -w * .36 + k * w * .72 / (n - 1), min(.042, w / n * 1.05)
        with m.moved((x, 0, h * .93), .62):
            open_ = m.pebble("crumb", "#f1dcae", (long, d * .34, .0062), (0, 0, 0), .12, cuts=4)
            tinted(open_, lambda x, y, z: mixed("#f6e4ba", "#cf9850", abs(y) / (d * .17) * 1.1 + .3 * lumps((x, y, z), .008, k)))
            m.hose("crumb", "#9c5a24", [(-long * .45, d * .10, .0020), (0, d * .185, .0058), (long * .45, d * .10, .0020)], [.0005, .0017, .0005], 6)


def cucumber(m, w, d, h):
    r = min(d, h) / 2
    ends = [(-w / 2, .35), (-w * .47, .75), (-w * .38, .97), (-w * .1, 1), (w * .2, .98), (w * .42, .9), (w * .485, .6), (w / 2, .25)]
    skin = m.hose("food", "#3f6b2c", [(x, .003 * math.sin(x * 14), r) for x, _ in ends], [r * k for _, k in ends], 16)
    tinted(skin, lambda x, y, z: mixed("#3a6629", "#86a656", .30 + .5 * math.cos(9 * math.atan2(z - r, y)) * .6 + max(0, x / w - .30) * 2))
    for k in range(9):
        a = m.random.uniform(.2, 2.9)
        m.hose("satin", "#5d8a42", [(-w * .40, r * .97 * math.cos(a), r + r * .97 * math.sin(a)), (w * .38, r * .92 * math.cos(a), r + r * .92 * math.sin(a))], .0009, 4)


def ringed(root, w, seed):
    """The rings round a carrot, and its colour, which is never even."""
    dented(root, lambda x, y, z: -.0009 * max(0, math.sin(x / w * 95 + 2 * lumps((x, 0, 0), .03, seed))) ** 8 + .0005 * lumps((x, y, z), .015, seed))
    tinted(root, lambda x, y, z: mixed("#ef8a30", "#c65a16", .30 + .30 * lumps((x, y, z), .018, seed) + .55 * max(0, math.sin(x / w * 95 + 2 * lumps((x, 0, 0), .03, seed))) ** 8))


def carrots(m, w, d, h):
    """A bunch, their leaves cut short."""
    for k, (y, z) in enumerate(((-.27, .26), (.27, .26), (0, .68))):
        r, y, z = min(d * .25, h * .27), y * d, z * h
        along = [-.30, -.285, -.26, -.18, -.08, .02, .12, .22, .32, .41, .49]
        root = m.hose("food", "#e87d28", [(w * t, y * (1 - .6 * (t + .3)), z * (1 - .19 * (t + .3))) for t in along], [r * max(.12, (.62 if j == 0 else .92 if j == 1 else 1) * (1 - 1.05 * max(0, t + .24)) ** .8) for j, t in enumerate(along)], 14)
        ringed(root, w, k)
        m.hose("satin", "#6c9a45", [(-w * .29, y, z), (-w * .40, y * 1.1, z * 1.02), (-w * .49, y * 1.2, z * 1.1)], [r * .3, r * .2, r * .3], 6)


def courgettes(m, w, d, h):
    for k in (-1, 1):
        r = min(d / 4, h / 2)
        line = [(-w * .49, .4), (-w * .44, .72), (-w * .2, .92), (w * .25, 1), (w * .44, .85), (w * .49, .35)]
        m.hose("satin", ("#5f8a3c", "#4c7634")[k > 0], [(x * k, k * d / 4, r) for x, _ in line], [r * q for _, q in line], 12)
        m.rod("satin", "#a9b878", (-k * w * .475, k * d / 4, r), (-k * w * .5, k * d / 4, r), r * .42, 8)


def salami(m, w, d, h):
    r = min(d, h) / 2 - .0006
    m.hose("food", "#8f4234", [(-w * .485, 0, r), (-w * .455, 0, r), (w * .455, 0, r), (w * .485, 0, r)], [r * .5, r, r, r * .5], 18)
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
    m.rod("cloth", "#eef0ea", (-w / 2, 0, r), (w / 2, 0, r), r, 14)
    for k in range(7):
        x = -w * .45 + k * w * .15
        m.rod("cloth", "#5f8fa8" if k % 2 else "#c96f4a", (x - .004, 0, r), (x + .004, 0, r), r + .0005, 14, .0002)
    for x in (-w / 2 - .0002, w / 2 + .0002):
        line = [(x, r * t / 26 * math.cos(t * .75), r + r * t / 26 * math.sin(t * .75)) for t in range(2, 25, 2)]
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
        m.turned("enamel", colour, [(r * .62, 0), (r * .66, .003), (r * .95, h * .5), (r, h - .001), (r - .0018, h), (r - .0036, h - .002), (r * .86, h * .72)], (x, 0, 0), sides=14)
        m.turned("liquid", "#4a2614", [(r * .88, h * .78), (0, h * .78)], (x, 0, 0), sides=14)
        m.turned("liquid", "#b9824a", [(r * .88, h * .782), (r * .70, h * .782)], (x, 0, 0), sides=14)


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
            seed = m.random.uniform(0, 50)
            whole = dented(m.pebble("food", colour, (w * .96, d * .86, h * .96), (0, 0, 0), .15, (0, 0, m.random.uniform(0, 3)), 8), lambda x, y, z: .0022 * lumps((x, y, z), .022, seed) - .0016 * max(0, lumps((x, y, z), .010, seed + 3) - .7) * 3)
            return tinted(whole, lambda x, y, z: mixed("#d3ae76", "#8d6536", .32 + .38 * lumps((x, y, z), .014, seed) + max(0, lumps((x, y, z), .010, seed + 3) - .7) * 2))
        shape = {"apple": [(0, h * .05), (r * .45, 0), (r * .88, h * .26), (r, h * .56), (r * .80, h * .86), (r * .36, h * .97), (0, h * .86)],
                 "onion": [(0, 0), (r * .5, h * .04), (r * .95, h * .28), (r, h * .44), (r * .78, h * .66), (r * .30, h * .84), (r * .12, h * .95), (r * .10, h), (0, h)],
                 "tomato": [(0, 0), (r * .6, h * .05), (r * .97, h * .33), (r, h * .55), (r * .80, h * .86), (r * .35, h * .96), (0, h * .92)]}[kind]
        seed, body = m.random.uniform(0, 50), m.turned("food", colour, [q for a, b in zip(shape, shape[1:]) for q in (a, ((a[0] + b[0]) / 2 * (1.015 if a[0] and b[0] else 1), (a[1] + b[1]) / 2))] + [shape[-1]], sides=24)
        turn = lambda x, y: math.atan2(y, x)
        if kind == "tomato":
            dented(body, lambda x, y, z: .0016 * math.cos(5 * turn(x, y)) * (z / h) ** 2)
            tinted(body, lambda x, y, z: mixed("#c62a1a", "#e8742c", max(0, z / h - .82) * 2.6 + .18 * lumps((x, y, z), .02, seed)))
        elif kind == "onion":
            tinted(body, lambda x, y, z: mixed("#d79a52", "#94562a", .30 + .45 * math.sin(11 * turn(x, y) + 2 * lumps((x, y, z), .03, seed)) ** 6 + max(0, z / h - .8) * 2 + .15 * lumps((x, y, z), .02, seed)))
        else:                                              # streaked, and yellower round its stalk and on the side away from the sun
            pale = "#e3c15a" if colour == "#b8301f" else "#c9c766"
            tinted(body, lambda x, y, z: mixed(colour, pale, .16 + .40 * math.cos(turn(x, y) + seed) * .5 + .28 * lumps((8 * math.cos(turn(x, y)), 8 * math.sin(turn(x, y)), z * 20), 1.1, seed) + max(0, z / h - .84) * 4))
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
    m.turned("food", "#efe3d0", [(r * .42, 0), (r * .36, h * .3), (r * .40, h * .5)], sides=14)
    m.turned("food", "#e2cdb0", [(r * .4, h * .42), (r * .95, h * .40), (r, h * .5), (r * .86, h * .78), (r * .45, h * .97), (0, h)], sides=20)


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
# Lying along the road. On the floor it is the shopping near the bag, a child's toys under and round the table, and what is used
# for cleaning near the dishwasher; on the table, the baking; on the worktops, what is cooked with.
LONG = {
    "floor": (PASTA, bits.bananas, cucumber, row_of_tins(0), bits.leek, CRACKERS, carrots, bits.peppers, TEA, loaf, bits.sausages, FISH, eggs, bits.corn, SPAGHETTI, courgettes, bits.aubergine,
              row_of_tins(2), SUGAR, bits.rolls, salami, FOIL, bits.cheese_wedge, RICE, COCOA, BUTTER),
    "toys": (bits.toy_blocks, books, bits.dominoes, bits.toy_train, bits.bananas, tea_towel, bits.crayons, bits.rolls, CRACKERS, bits.toy_blocks, books, bits.corn, loaf),
    "cleaning": (bits.hand_brush, bits.sponges, bits.cloths, tea_towel, FILM, bits.hand_brush, PAPER, bits.cloths, FOIL, bits.sponges),
    "table": (COCOA, bits.biscuits, SUGAR, books, bits.chocolate, jars("cinnamon", "paprika", "turmeric", "cumin"), bits.cutters, bits.whisk, BUTTER, eggs, bits.grater, espresso, PAPER, bits.rolls,
              bits.biscuits, tea_towel, bits.spoons, bits.cheese_wedge, bits.chocolate, CRACKERS, bits.bananas, bits.cutters),
    "top": (TEA, jars("oregano", "pepper", "chilli", "thyme"), bits.herb_pots, espresso, SPAGHETTI, row_of_tins(1), bits.whisk, bits.shakers, sponges, bits.peppers, books, bits.spoons, bits.grater, CRACKERS, bits.leek,
            jars("turmeric", "cumin", "cinnamon", "paprika", lid="#2f3b40"), FOIL, cheese_block, bits.herb_pots, COCOA, tea_towel, RICE),
}
SMALL = {
    "floor": (TOMATO, one_tin(0), ONION, bits.bell, APPLE, mushroom, bits.egg, LEMON, one_tin(1), POTATO, ORANGE, PEAR_APPLE, one_tin(3), LIME),
    "toys": (bits.ball("tennis"), bits.toy_cube, APPLE, bits.cotton_reel, bits.ball("rubber"), ORANGE, bits.cupcake, bits.toy_cube, POTATO),
    "cleaning": (bits.soap, LEMON, one_tin(2), bits.ball("tennis"), POTATO, bits.soap, ONION),
    "table": (egg_cup, LEMON, bits.walnut, bits.cupcake, one_jar("cinnamon"), bits.egg, APPLE, bits.walnut, espresso, stock_cubes),
    "top": (one_jar("paprika"), LEMON, bits.egg, one_tin(2), kitchen_models.garlic, bits.bell, espresso, ONION, one_jar("oregano", BRASS), TOMATO, egg_cup, bits.shakers),
}
TALL = tall_box("cereal", "#f2b632", "#d9482b"), tall_box("oats", "#efe3c8", "#3f7050")
THIN = bottle, bits.wine, bits.kitchen_roll, bits.milk_bottle, bottle, bits.squash, bits.pepper_mill, bits.wine


def zone(x, y):
    """Which part of the floor a spot is in, in metres from the room's back left corner."""
    if x < 3.75 and 1.45 < y < 3.72 or x < 1.25 and y > 3.6:
        return "toys"
    if x > 4.9 and y > 3.3 or x > 6.45 and y > 2.2:
        return "cleaning"
    return "floor"


BLOCKS = {id(s): k for k, s in enumerate([s for s in shapes if s["n"] == "Edge block"])}
hob_blocks = kitchen_models.edge_block


PLACED = []


def unlike(pool, first, x, y, z):
    """The next thing in the pool that nothing close by already is. There is one toy train."""
    for far in (1.6, 1.2, .9, .6, .42, 0):
        for k in range(len(pool)):
            make = pool[(first + k) % len(pool)]
            if make is bits.toy_train and any(other is make for other, *_ in PLACED):
                continue
            if not any(other is make and abs(oz - z) < .1 and math.hypot(ox - x, oy - y) < far for other, ox, oy, oz in PLACED):
                break
        else:
            continue
        break
    PLACED.append((make, x, y, z))
    return make


@model("Edge block")
def edge_block(m, s, w, d, h):
    x, y, z = s["x"] * U + 4.1, s["y"] * U + 2.5, s["z0"] * U
    m.turned_by = 0
    if y < .30 and abs(z - TOP) < .02 and min(abs(k - 100 * x) for k in kitchen_models.BESIDE) < .8:
        return hob_blocks(m, s, w, d, h)
    k, where = BLOCKS[id(s)], zone(x, y) if z < .1 else "table" if .7 < z < .8 else "top"
    with upright(m):
        turned = math.sin(m.view) <= -.05
        m.turned_by = -s.get("heading", 0) + (math.pi if turned else 0)
        if h > .10:
            (TALL[k % 2] if w > .08 else THIN[k * 3 % len(THIN)])(m, w, d, h)
        elif w > .08:
            with m.moved((0, 0, 0), m.random.uniform(-.055, .055)):                 # nothing was put down with a ruler
                unlike(LONG[where], k * 7, x, y, z)(m, w, d, h)
        else:
            unlike(SMALL[where], k * 5, x, y, z)(m, w, d, h)
