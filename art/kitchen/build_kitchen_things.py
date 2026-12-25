"""What moves in the kitchen: the kettle and its lid, the shopping bag, the washing-up bottle, the rolling pin, the knife and its carrot,
the toast and the toaster's lever, and the loose spoons, eggs, peas, grapes and ice. Run headless after changing a hazard's size:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/build_kitchen_things.py

It writes src/assets/kitchen/kitchen-things.glb: a mesh for each, by name, standing on its own spot. They carry their colours in
their corners and no pictures, since the game lights them live. Sizes come from kitchen-track.json."""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kitchen_models import BRASS, FINISHES, FRONT, RIGHT, STEEL, Maker, U, bmesh, data, dented, lumps, mixed, shapes, tinted, toned        # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "kitchen", "kitchen-things.glb")
hazards, loose = data["hazards"], {i["name"]: i for i in data["track"]["loose"]}
FINISHES.update({"paper": dict(rough=.8), "wood": dict(rough=.5), "ice": dict(rough=.05, shiny=.9, clear=.88), "crumb": dict(rough=.85), "bottle": dict(rough=.05, shiny=.7, clear=.30), "soap": dict(rough=.08, shiny=.6), "bone": dict(rough=.46, shiny=.4), "blade": dict(rough=.22, metal=.75), "foam": dict(rough=.12, shiny=.7, clear=.72)})
bpy.ops.wm.read_factory_settings(use_empty=True)
things = []


def thing(name):
    m = Maker(name, None)
    things.append(m)
    return m


of = lambda name: next(s for s in shapes if s["n"] == name)

# The kettle: cream enamel and brass, its spout to the right, where the steam comes out; its base stays with it.
s = of("Kettle")
r, h, m = s["halfX"] * U, (s["z1"] - s["z0"]) * U, thing("kettle")
m.turned("satin", "#26282d", [(r - .002, 0), (r, .003), (r, .012), (r - .006, .015)], sides=40)
m.turned("enamel", "#efe4cd", [(r - .008, .015), (r - .002, .024), (r - .0005, .045), (r - .008, h * .62), (r * .66, h - .012), (r * .62, h - .006), (r * .60, h - .004), (0, h - .004)], sides=44)
m.turned("alloy", BRASS, [(r - .0012, .022), (r + .0002, .028), (r - .0002, .034)], sides=44)
m.turned("alloy", BRASS, [(r * .66, h - .013), (r * .665, h - .008), (r * .62, h - .004)], sides=36)
m.hose("enamel", "#efe4cd", [(r * .55, 0, h * .42), (r * .95, 0, h * .50), (r * 1.12, 0, h * .60), (r * 1.22, 0, h * .655)], [.021, .016, .012, .010], 16)
m.hose("alloy", BRASS, [(r * 1.19, 0, h * .640), (r * 1.25, 0, h * .668)], [.0112, .0108], 16)
m.hose("wood", "#5a3420", [(-r * .55, 0, h * .93), (-r * .95, 0, h * .99), (-r * 1.32, 0, h * .88), (-r * 1.36, 0, h * .62), (-r * 1.10, 0, h * .36), (-r * .82, 0, h * .32)], [.007, .009, .0095, .0095, .0085, .007], 12)
m.box("satin", "#c0392b", (.012, .016, .006), (-r * .93, 0, h * .20), .002)
m = thing("kettle lid")
m.turned("enamel", "#efe4cd", [(r * .60, 0), (r * .58, .004), (r * .34, .011), (0, .014)], sides=36)
m.turned("wood", "#5a3420", [(.005, .012), (.004, .018), (.011, .025), (.012, .031), (.008, .036), (0, .037)], sides=20)

# The shopping bag: brown paper, its top open, folds down its sides, two string handles, and ice cubes showing.
s = of("Shopping bag")
w, d, h, m = 2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U, thing("bag")
kraft, inner = "#c49a68", "#8a673f"
for side in (0, 1):
    bm, thick = bmesh.new(), .003 * side
    rows = []
    for k in range(7):
        z, belly = h * k / 6, .010 * math.sin(math.pi * k / 6)
        line = []
        for ax, ay, n in ((-1, -1, "x"), (1, -1, "y"), (1, 1, "x"), (-1, 1, "y")):
            for t in range(6):
                q = 2 * t / 6
                x, y = (ax + (q if ax < 0 else -q), ay) if n == "x" else (ax, ay + (q if ay < 0 else -q))
                crease = .012 * (k / 6) * (1 - abs(q - 1)) if n == "y" else 0
                wave = .004 * math.sin(5 * t + 2.1 * k + ax * 3)
                line.append(bm.verts.new((x * (w / 2 - thick - .006 - crease) + (belly * x), y * (d / 2 - thick - .006) + belly * y + wave * (n == "x") * (k > 0), z + (.006 * math.sin(3 * t + ax) if k == 6 else 0))))
        rows.append(line)
    for a, b in zip(rows, rows[1:]):
        for i in range(24):
            j = (i + 1) % 24
            bm.faces.new((a[i], a[j], b[j], b[i])[::1 if side == 0 else -1])
    outline = [[tuple(v.co) for v in line] for line in rows]
    if side:
        m.add(bm, "paper", inner, smooth=False, as_drawn=True)
    else:
        top = [v.co.copy() for v in rows[-1]]
        m.add(bm, "paper", kraft, smooth=True, as_drawn=True)
        m.hose("paper", "#b0895a", top, .0032, 6, closed=True)                                  # its rim, folded over
        for k in (1, 7, 13, 19):                                                                 # the creases at its corners
            m.hose("paper", "#a9824f", [(x * 1.004, y * 1.004, z) for x, y, z in [rows_xyz[k] for rows_xyz in outline]], .0012, 4)
        m.box("paper", "#2f6b4d", (w * .62, .0006, h * .30), (0, -d / 2 + .0015, h * .30), 0)   # the grocer's band, and its mark
        m.turned("paper", "#f1ead8", [(h * .10, 0), (0, 0)], (0, -d / 2 + .0006, h * .45), (math.pi / 2, 0, 0), 24)
        m.turned("paper", "#d9482b", [(h * .055, 0), (0, 0)], (0, -d / 2 + .0002, h * .45), (math.pi / 2, 0, 0), 20)
m.box("paper", "#6f5433", (w - .03, d - .03, .002), (0, 0, h * .70), 0)
for k in range(11):
    a, q = k * 2.4, math.sqrt((k + .5) / 11)
    m.box("ice", ("#eaf8ff", "#d2eefa")[k % 2], (.040, .040, .036), (q * (w / 2 - .055) * math.cos(a), q * (d / 2 - .055) * math.sin(a), h * .70 + .006 * (k % 3)), .006, (.3 * math.sin(k), .3 * math.cos(k * 2), k), 2)
for side in (-1, 1):
    y = side * (d / 2 - .008)
    m.hose("paper", "#9c7444", [(-.07, y, h * .90), (-.068, y + side * .012, h * 1.06), (-.035, y + side * .020, h * 1.16), (.035, y + side * .020, h * 1.16), (.068, y + side * .012, h * 1.06), (.07, y, h * .90)], .0048, 8)
    m.box("paper", "#b38a58", (.19, .002, .045), (0, side * (d / 2 + .006), h * .85), 0)
for front, turn, size in ((d / 2 + .0075, FRONT, .085), (w / 2 + .0075, RIGHT, .080)):         # a pear, stamped in green
    at = (0, -front) if turn == FRONT else (front, 0)
    pear = [(size * (.55 + .20 * math.cos(2 * t) * (math.sin(t) < 0) + (0 if math.sin(t) < 0 else -.18 * math.sin(t))) * math.cos(t), size * 1.05 * math.sin(t)) for t in (k * math.pi / 16 for k in range(32))]
    m.flat("paper", "#4f7a4a", pear, (*at, h * .46), turn)
    m.flat("paper", "#4f7a4a", [(.004, size * 1.0), (.040, size * 1.22), (.062, size * 1.52), (.024, size * 1.42)], (*at, h * .46), turn)

# Washing-up liquid, lying on its side with its cap towards whoever drives up to it: a squeezy bottle of clear green plastic with a
# waist to hold it by, the soap and a little air inside, a label that goes round it, and a flip-top cap that has come open.
b, m = hazards["bottle"], thing("washing-up")
wide, long, high = b["halfX"] * U * 2, b["halfY"] * U * 2, b["high"] * U
OUTLINE = [(0, .70), (.012, .86), (.05, .97), (.12, 1), (.26, .985), (.36, .92), (.45, .83), (.53, .80), (.61, .83), (.69, .90), (.76, .90), (.82, .80), (.87, .62), (.905, .42), (.92, .32), (.955, .30)]
FOOT, BODY = -long * .5, long * .80


def across(t):
    """How far the bottle bulges, `t` of the way from its foot to its neck."""
    for (a, p), (b_, q) in zip(OUTLINE, OUTLINE[1:]):
        if t <= b_:
            return p + (q - p) * (.5 - .5 * math.cos(math.pi * (t - a) / (b_ - a)))
    return OUTLINE[-1][1]


def skin(t, a, out=0.0, size=1.0):
    """A point on it: `a` goes round from its right-hand side over the top."""
    k, square = across(t) * size, lambda v: math.copysign(abs(v) ** .82, v)
    return (square(math.cos(a)) * (k * wide / 2 + out), FOOT + t * BODY, high / 2 + square(math.sin(a)) * (min(1, k * 1.04) * high / 2 * (1 if size == 1 else .94) + out))


def wrap(material, colour, t0, t1, a0, a1, out=0.0, rows=8, sides=20, size=1.0, level=9.0, ends=False):
    bm = bmesh.new()
    whole = a1 - a0 > 6.2
    grid = []
    for i in range(rows + 1):
        ring = [skin(t0 + (t1 - t0) * i / rows, a0 + (a1 - a0) * k / sides, out, size) for k in range(sides + (not whole))]
        grid.append([bm.verts.new((x, y, min(z, level))) for x, y, z in ring])
    for low, up in zip(grid, grid[1:]):
        for k in range(sides):
            n = (k + 1) % len(low)
            bm.faces.new((low[k], low[n], up[n], up[k]))
    if ends:
        bm.faces.new(grid[0][::-1])
        bm.faces.new(grid[-1])
    bm.normal_update()
    if not whole and sum(f.normal.z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return m.add(bm, material, colour, as_drawn=not whole)


def laid(material, colour, outline, t, x=0.0, out=.0007):
    """A flat shape stuck on top of the bottle, following its bulge: its outline is (along, across), towards the cap and the left."""
    bm = bmesh.new()
    ring = []
    for along, side in outline:
        y, sx = FOOT + t * BODY + along, x - side
        k = across((y - FOOT) / BODY)
        rise = max(0, 1 - min(1, abs(sx) / (k * wide / 2)) ** 2.4) ** .42
        ring.append(bm.verts.new((sx, y, high / 2 + rise * min(1, k * 1.04) * high / 2 + out)))
    f = bm.faces.new(ring)
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()
    return m.add(bm, material, colour, smooth=False, as_drawn=True)


def disc(r, n=20, at=(0, 0), squash=1.0):
    return [(at[0] + r * math.cos(k * 2 * math.pi / n), at[1] + r * squash * math.sin(k * 2 * math.pi / n)) for k in range(n)]


wrap("soap", "#1f9d4c", .015, .93, 0, 2 * math.pi, rows=26, sides=28, size=.90, level=high * .80, ends=True)       # the soap, level where the air begins
wrap("bottle", "#9fe3b0", 0, .955, 0, 2 * math.pi, rows=34, sides=32, ends=True)
for k, (x, t, r) in enumerate(((-.22, .72, .0022), (-.16, .75, .0014), (.20, .66, .0017), (.10, .80, .0013), (-.05, .845, .0018), (.26, .73, .0012))):
    m.pebble("satin", "#d8f7df", (2 * r, 2 * r, r), (x * wide, FOOT + t * BODY, high * .80), .05, cuts=2)              # bubbles on it
# The label: cream paper with a green foot and a yellow band; a lemon, a leaf, and the name along the bottle.
wrap("satin", "#fbf8ea", .085, .435, .42, math.pi - .42, .0003, rows=9, sides=18)
wrap("satin", "#2c8a4b", .085, .135, .42, math.pi - .42, .0006, rows=2, sides=18)
wrap("satin", "#f2c21f", .135, .152, .42, math.pi - .42, .0006, rows=1, sides=18)
wrap("satin", "#f2c21f", .425, .435, .42, math.pi - .42, .0006, rows=1, sides=18)


def words(colour, text, tall, t, x, most):
    o = m.text("satin", colour, text, tall, (x, FOOT + t * BODY, high + .0010), (0, 0, math.pi / 2), wide=most)
    return o


words("#1d6b3a", "PLINK", .0150, .292, .0005, .058)
words("#c8791a", "lemon & lime", .0050, .292, .0125, .050)
words("#1d6b3a", "washing-up liquid", .0040, .292, -.0120, .050)
laid("satin", "#e9b414", disc(.0088, at=(0, 0)), .182, -.0125)
laid("satin", "#fdf0a8", disc(.0074, at=(0, 0)), .182, -.0125, .0010)
for k in range(8):
    a = k * math.pi / 4 + .2
    laid("satin", "#f3cf3a", [(.0012 * math.cos(a), .0012 * math.sin(a)), (.0064 * math.cos(a - .30), .0064 * math.sin(a - .30)), (.0068 * math.cos(a), .0068 * math.sin(a)), (.0064 * math.cos(a + .30), .0064 * math.sin(a + .30))], .182, -.0125, .0013)
laid("satin", "#4e9d3c", [(0, 0), (.004, .0035), (.010, .0035), (.014, 0), (.010, -.003), (.004, -.003)], .172, -.002, .0010)
# Light caught along its shoulder and its side, as clear plastic has.
for t0, t1, a in ((.46, .80, 1.98), (.04, .40, 2.86), (.62, .84, 1.20)):
    wrap("satin", "#f2fff4", t0, t1, a - .045, a + .045, .0005, rows=8, sides=2)
# The cap: a white collar with ribs to grip, a spout, and its red lid folded back.
neck, ahead = FOOT + .945 * BODY, (-math.pi / 2, 0, 0)
r, z = wide * .215, high * .5
m.turned("satin", "#f4f3ee", [(r * .9, 0), (r, .0015), (r, .0150), (r * .90, .0175), (r * .52, .0185), (r * .42, .0230), (r * .34, .0300), (r * .20, .0310), (0, .0305)], (0, neck, z), ahead, 30)
for k in range(22):
    a = k * 2 * math.pi / 22
    m.box("satin", "#dcdbd4", (.0011, .0118, .0009), (r * math.sin(a), neck + .0082, z + r * math.cos(a)), 0, (0, a, 0))
m.turned("satin", "#1d6b3a", [(r * .17, .0312), (0, .0312)], (0, neck, z), ahead, 14)
m.box("satin", "#d8392b", (.006, .006, .0015), (0, neck + .0175, z + r * .98), .0004)
m.turned("satin", "#d8392b", [(0, 0), (r * .86, 0), (r * .95, .0012), (r * .95, .0075), (r * .85, .0078), (r * .82, .0025), (0, .0025)], (0, neck + .0195, z + r * .95 + r * .80), (math.pi / 2 - .35, 0, 0), 26)

# A cluster of the soap's bubbles.
m = thing("bubbles")
for k in range(11):
    a, far, r = k * 2.4, .0055 * math.sqrt(k), .0050 - .00028 * k
    m.pebble("foam", ("#f4fbff", "#dff4ea", "#eaf3ff")[k % 3], (2 * r, 2 * r, 1.6 * r), (far * math.cos(a), far * math.sin(a), 0), .02, cuts=3)

# The rolling pin, stood on end round its own middle: the game lays it down and rolls it.
p, m = hazards["pin"], thing("rolling pin")
r, half = p["radius"] * U, p["half"] * U
body = half * .78
wood = m.turned("wood", "#d9a566", [(0, -body), (r * .55, -body), (r * .92, -body + .003), (r, -body + .008)] + [(r, body * q / 10) for q in range(-8, 9)] + [(r, body - .008), (r * .92, body - .003), (r * .55, body), (0, body)], sides=40)
def grain(x, y, z):
    """Long grain with darker rings, and flour rubbed into the middle of it."""
    a = math.atan2(y, x)
    ring = math.sin(10 * a + 3.0 * lumps((math.cos(a), math.sin(a), z * 6), .8, 2))
    flour = max(0, lumps((x * 1.5, y * 1.5, z), .030, 4) + .35 - abs(z) / body * .9)
    return mixed(mixed("#e0b27a", "#b27a42", .35 + .35 * ring), "#fbf5e6", min(.85, flour * .9))
tinted(wood, grain)
for side in (-1, 1):
    m.turned("alloy", BRASS, [(r * .42, side * body - .001), (r * .42, side * body + .003)] if side > 0 else [(r * .42, side * body - .003), (r * .42, side * body + .001)], sides=18)
    ends = [(0, body), (r * .30, body), (r * .52, body + (half - body) * .35), (r * .56, body + (half - body) * .75), (r * .36, half), (0, half)]
    m.turned("enamel", "#b8322a", ends if side > 0 else [(q, -z) for q, z in reversed(ends)], sides=20)

# Toast: one slice, brown at its crust, its face to the right. The lever is a small white handle.
t, m = hazards["toaster"], thing("toast")
wide, tall, thick = t["halfY"] * U * 2 * .74, .108, .022
arch = [(-.5, 0), (.5, 0), (.5, .62), (.555, .72), (.55, .86), (.44, .97), (.22, 1), (0, .985), (-.22, 1), (-.44, .97), (-.55, .86), (-.555, .72), (-.5, .62)]
line = [(x * wide * .90, y * tall) for x, y in arch]
m.cut("crumb", "#8a4a1c", line, thick, (-thick / 2, 0, -.106), RIGHT, .0020)
for k, (shrink, colour) in enumerate(((.90, "#d59a4e"), (.62, "#c4833a"))):
    for side in (-1, 1):
        face = [(x * shrink * side, (y - tall / 2) * shrink + tall / 2) for x, y in line]
        m.flat("crumb", colour, face if side > 0 else face[::-1], (side * (thick / 2 + .0003 + .0003 * k), 0, -.106), RIGHT if side > 0 else (math.pi / 2, 0, -math.pi / 2))
m = thing("lever")
m.box("satin", "#f4f1e6", (.050, .026, .016), soft=.005, steps=3)
m.box("alloy", STEEL, (.010, .018, .008), (0, .018, .004), .001)

# Loose things.
size = lambda name: tuple(loose[name][k] * U for k in ("halfX", "halfY", "top"))
x, y, h = size("Teaspoon.0")
m = thing("teaspoon")
# A real one: a flat handle that widens to its end, a waist, and a bowl that is hollow.
bowl, neck = x * .62, x * .40                              # half its bowl's length, and where that begins
tinted(m.hose("alloy", "#dfe2e4", [(-x, 0, h * .30), (-x * .94, 0, h * .32), (-x * .70, 0, h * .36), (-x * .35, 0, h * .48), (0, 0, h * .60), (neck * .75, 0, h * .58), (neck + .004, 0, h * .42)],
              [y * .20, y * .40, y * .36, y * .20, y * .15, y * .17, y * .34], 14, flat=.38), lambda px, py, pz: 1.0 - .18 * (pz < h * .3))
bm, rows, across, along = bmesh.new(), [], 20, 7
for inside in (0, 1):
    for k in range(along + 1):
        far = k / along if not inside else 1 - k / along
        ring = []
        for j in range(across):
            a = j * 2 * math.pi / across
            egg = (1 + .16 * math.cos(a)) if math.cos(a) < 0 else 1
            depth = h * (.98 * far ** 2.2) + (.0010 if inside else 0)
            ring.append(bm.verts.new((neck + bowl * .5 + bowl * .5 * far * math.cos(a) * 1.0, y * .97 * far * math.sin(a) * egg, depth)))
        rows.append(ring)
for p, q in zip(rows, rows[1:]):
    for j in range(across):
        bm.faces.new((p[j], p[(j + 1) % across], q[(j + 1) % across], q[j]))
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
m.add(bm, "alloy", "#e4e7e9")
for name, colour in (("pea", "#63a83e"), ("pea pale", "#84ba56")):
    x, y, h = size("Pea.0")
    m = thing(name)
    m.turned("gloss", colour, [(0, 0), (x * .65, h * .10), (x, h * .45), (x * .85, h * .78), (x * .4, h * .97), (0, h)], sides=16)
    tinted(m.made[0], lambda px, py, pz: mixed(toned(colour, .82), toned(colour, 1.18), pz / h * .8 + .3 * lumps((px, py, pz), .006, 2)))
    m.turned("satin", toned(colour, .7), [(x * .16, h * .995), (0, h * 1.01)], sides=8)
x, y, h = size("Grape.0")
m = thing("grape")
m.pebble("gloss", "#6a3a78", (x * 2, y * 2, h), square=.02, cuts=6)
m.pebble("satin", "#8f629c", (x * .9, y * .8, h * .06), (-x * .1, -y * .2, h * .955), .1, cuts=3)
m.rod("satin", "#7a8a45", (x * .92, 0, h * .5), (x * 1.18, 0, h * .56), .0016, 7)
x, y, h = size("Slice.0")
m = thing("slice")
def cut_face(m, r, at, turn=(0, 0, 0)):
    """A carrot's cut end: a paler ring under its skin, and a yellow core with rays."""
    bm, rings = bmesh.new(), []
    for k in range(6):
        rings.append([bm.verts.new((r * (1 - k / 6) * math.cos(a), r * (1 - k / 6) * math.sin(a), 0)) for a in (j * math.pi / 16 for j in range(32))])
    middle = bm.verts.new((0, 0, 0))
    for p, q in zip(rings, rings[1:]):
        for j in range(32):
            bm.faces.new((p[j], p[(j + 1) % 32], q[(j + 1) % 32], q[j]))
    for j in range(32):
        bm.faces.new((rings[-1][j], rings[-1][(j + 1) % 32], middle))
    def hue(px, py, pz):
        far, ray = math.hypot(px, py) / r, math.cos(9 * math.atan2(py, px))
        return mixed(mixed("#fbb548", "#f27d1e", (far - .38 - .05 * ray) * 7), "#dd6a18", (far - .86) * 7)
    return tinted(m.add(bm, "gloss", "#f08a2c", at, turn, smooth=False, as_drawn=True), hue)
tinted(m.turned("gloss", "#e87d28", [(x * .97, 0), (x, h * .12), (x, h * .5), (x, h * .90), (x * .985, h)], sides=32), lambda px, py, pz: mixed("#ea842c", "#c8601a", .4 + .4 * lumps((px, py, pz), .010, 3)))
cut_face(m, x * .985, (0, 0, h))

# An egg, lying on its side: brown, with freckles.
x, y, h = size("Egg.0")
for k, colour in enumerate(("#d29a6a", "#dcae82", "#c98d5c")):
    m = thing(f"egg {k}")
    line = [(y * math.sin(t) * (1 - .10 * math.cos(t)), x * math.cos(t)) for t in (math.pi - j * math.pi / 18 for j in range(19))]
    shell = m.turned("bone", colour, [(0 if j in (0, 18) else q, z) for j, (q, z) in enumerate(line)], (0, 0, h / 2), (0, math.pi / 2, 0), 32)
    tinted(shell, lambda px, py, pz: toned(colour, 1.0 + .05 * lumps((px, py, pz), .016, k) - .28 * max(0, lumps((px, py, pz), .0045, k + 5) - .75) * 3))

# The kitchen knife, lying on its edge with its point at its own spot and its handle out along +x. The game lifts it by the handle.
# A cook's knife: a broad blade with a straight back and a curved edge, polished along the grind, a bolster, and a black riveted handle.
k, m = hazards["knife"], thing("knife")
long, tall, thick = 2 * k["halfY"] * U + .030, k["high"] * U, .0044
edge = lambda t: tall * .16 * max(0, 1 - t / .42) ** 2       # it curves up to the point
back = lambda t: tall * (.17 + .83 * min(1, t / .62) ** .72)
bm, rows = bmesh.new(), []
for j in range(21):
    t = (j / 20) ** 1.2
    low, high = edge(t), max(back(t), edge(t) + .0008)
    for_ = lambda q: low + (high - low) * q
    half = thick / 2 * (.55 + .45 * min(1, t * 2))
    rows.append([bm.verts.new((long * t, side * half * wide, for_(q))) for side, q, wide in ((1, 0, .06), (1, .16, .34), (1, .34, .72), (1, .9, 1), (1, 1, .8), (-1, 1, .8), (-1, .9, 1), (-1, .34, .72), (-1, .16, .34), (-1, 0, .06))])
for p, q in zip(rows, rows[1:]):
    for j in range(10):
        bm.faces.new((p[j], p[(j + 1) % 10], q[(j + 1) % 10], q[j]))
bm.faces.new(rows[0])
bm.faces.new(rows[-1][::-1])
blade = m.add(bm, "blade", "#e3e7ea")
tinted(blade, lambda px, py, pz: mixed("#f7f9fa", "#aeb6bc", (pz / tall - .20) * 2.2 + .10 * lumps((px * 8, 0, pz), .02, 1)))
m.box("blade", "#c3c9ce", (.014, .015, tall * .92), (long + .005, 0, tall * .06), .003, steps=2)
grip = m.hose("satin", "#2a2523", [(long + .012, 0, tall * .62), (long + .030, 0, tall * .60), (long + .065, 0, tall * .64), (long + .100, 0, tall * .60), (long + .124, 0, tall * .50), (long + .130, 0, tall * .46)], [.0098, .0092, .0106, .0100, .0112, .0060], 16, flat=1.30)
tinted(grip, lambda px, py, pz: mixed("#38302c", "#1c1817", .5 + .5 * lumps((px * .4, py * 3, pz * 3), .012, 2)))
for i in range(3):
    m.turned("alloy", BRASS, [(.0030, 0), (0, .0008)], (long + .036 + i * .032, -.0103, tall * .62), FRONT, 12)
    m.turned("alloy", BRASS, [(.0030, .0004), (0, .0010)], (long + .036 + i * .032, 0, tall * .62 + .0136), sides=12)

# The carrot it cuts, whole and after each chop: its cut end at its own spot, its point along +x, lying on the board.
c = hazards["carrot"]
whole, half, less = c["long"] * U, c["half"] * U, c["slice"] * U
size_at = lambda t: half * (.97 - .62 * t ** 1.5) * min(1, (1.004 - t) * 9) ** .6
for cuts in range(7):
    m, start = thing(f"carrot {cuts}"), cuts * less
    line = [(size_at(t), (t * whole - start)) for t in (start / whole + (1 - start / whole) * j / 34 for j in range(35))]
    root = m.turned("gloss", "#e87d28", [*line[:-1], (0, whole - start)], (0, 0, half * .97), (0, math.pi / 2, 0), 26)
    ring = lambda px: max(0, math.sin((px + start) * 560 + 3 * lumps((px + start, 0, 0), .02, 1))) ** 7
    dented(root, lambda px, py, pz: -.0008 * max(0, math.sin((pz + start) * 560 + 3 * lumps((pz + start, 0, 0), .02, 1))) ** 7)
    tinted(root, lambda px, py, pz: mixed("#ee7420", "#b8480c", .20 + .30 * lumps((px, py, pz + start), .014, 2) + .6 * ring(pz)))
    cut_face(m, line[0][0], (-.0002, 0, half * .97), (0, -math.pi / 2, 0))
    m.hose("gloss", "#c9651c", [(whole - start - .006, 0, half * .90), (whole - start + .010, .003, half * .60), (whole - start + .022, .001, .001)], [.0022, .0010, .0004], 6)

x, y, h = size("Ice.0")
m = thing("ice")
m.box("ice", "#cfeaf6", (2 * x, 2 * y, h), soft=.0050, steps=3)
m.box("ice", "#f4fbff", (1.25 * x, 1.25 * y, .0006), (0, 0, h), 0, corner=.004)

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
    o.name = o.data.name = m.name.replace(" ", "_")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lay = o.data.uv_layers
    while lay:
        lay.remove(lay[0])
    normals = o.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    normals.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=normals.name)
    out.append(o)
bpy.ops.object.select_all(action="DESELECT")
for o in out:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_normals=True, export_materials="EXPORT",
                          export_vertex_color="MATERIAL", export_lights=False, export_cameras=False, export_extras=False)
print(f"Things: {os.path.getsize(OUT) / 1e6:.2f} MB, {len(out)}, {sum(len(o.data.polygons) for o in out)} faces")
