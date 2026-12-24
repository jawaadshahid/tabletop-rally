"""Everything in the room that has writing on it, printed on one picture: notes, labels, book covers, calendars, envelopes.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/make_print.py

Writes textures/print.png and textures/print.json (where on it each piece lies: left, bottom, right, top, as shares).
The lettering uses fonts that come with macOS. White paper takes its colour from the model (build_office_art.py)."""
import json
import math
import os
import random

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
SIZE, GAP = 2048, 8
EXTRA = "/System/Library/Fonts/Supplemental/"
FONTS = {"hand": EXTRA + "Bradley Hand Bold.ttf", "marker": "/System/Library/Fonts/MarkerFelt.ttc", "note": "/System/Library/Fonts/Noteworthy.ttc",
         "serif": EXTRA + "Georgia.ttf", "serif bold": EXTRA + "Georgia Bold.ttf", "italic": EXTRA + "Georgia Italic.ttf", "narrow": EXTRA + "DIN Condensed Bold.ttf",
         "din": EXTRA + "DIN Alternate Bold.ttf", "futura": EXTRA + "Futura.ttc", "type": EXTRA + "AmericanTypewriter.ttc", "didot": EXTRA + "Didot.ttc", "rock": EXTRA + "Rockwell.ttc"}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
fonts, inks, cells = {k: bpy.data.fonts.load(v) for k, v in FONTS.items()}, {}, []


def ink(colour):
    if colour not in inks:
        mat = inks[colour] = bpy.data.materials.new(colour)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        nodes.clear()
        glow, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
        rgb = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        glow.inputs[0].default_value = (*(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb), 1)
        mat.node_tree.links.new(glow.outputs[0], out.inputs[0])
    return inks[colour]


class Cell:
    """One piece of print, drawn in its own pixels from its bottom left corner."""

    def __init__(self, name, w, h, paper="#ffffff"):
        self.name, self.w, self.h, self.things, self.up = name, w, h, [], 0
        self.pick = random.Random(name)
        self.shape([(-GAP / 2, -GAP / 2), (w + GAP / 2, -GAP / 2), (w + GAP / 2, h + GAP / 2), (-GAP / 2, h + GAP / 2)], paper)
        cells.append(self)

    def shape(self, outline, colour):
        mesh = bpy.data.meshes.new(self.name)
        self.up += .001
        mesh.from_pydata([(x, y, self.up) for x, y in outline], [], [range(len(outline))])
        mesh.materials.append(ink(colour))
        self.put(bpy.data.objects.new(self.name, mesh))

    def put(self, obj):
        scene.collection.objects.link(obj)
        self.things.append(obj)

    def rect(self, x0, y0, x1, y1, colour):
        self.shape([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], colour)

    def frame(self, inset, thick, colour):
        a, w, h = inset, self.w, self.h
        for box in ((a, a, w - a, a + thick), (a, h - a - thick, w - a, h - a), (a, a, a + thick, h - a), (w - a - thick, a, w - a, h - a)):
            self.rect(*box, colour)

    def disc(self, x, y, r, colour, hole=0):
        n = 48
        if not hole:
            return self.shape([(x + r * math.cos(i * 2 * math.pi / n), y + r * math.sin(i * 2 * math.pi / n)) for i in range(n)], colour)
        for i in range(n):
            a, b = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n
            self.shape([(x + q * math.cos(t), y + q * math.sin(t)) for q, t in ((hole, a), (r, a), (r, b), (hole, b))], colour)

    def stroke(self, points, thick, colour):
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            long = math.hypot(x1 - x0, y1 - y0) or 1
            dx, dy = -(y1 - y0) / long * thick / 2, (x1 - x0) / long * thick / 2
            self.shape([(x0 + dx, y0 + dy), (x1 + dx, y1 + dy), (x1 - dx, y1 - dy), (x0 - dx, y0 - dy)], colour)

    def text(self, words, x, y, high, font, colour="#2b2d33", align="CENTER", wide=None, turn=0.0):
        """`high`: how tall its capitals are, about. `wide`: squeezed to fit within this."""
        curve = bpy.data.curves.new(self.name, "FONT")
        curve.body, curve.size, curve.font, curve.align_x = words, high * 1.4, fonts[font], align
        curve.materials.append(ink(colour))
        obj = bpy.data.objects.new(self.name, curve)
        self.up += .001
        obj.location, obj.rotation_euler = (x, y, self.up), (0, 0, turn)
        self.put(obj)
        bpy.context.view_layer.update()
        if wide and obj.dimensions.x > wide:
            obj.scale = (wide / obj.dimensions.x,) * 3
        if font == "hx":                                 # a pen, not a hair: the same again, a touch to every side
            for a in range(4):
                more = obj.copy()
                more.location.x += high * .035 * math.cos(a * math.pi / 2)
                more.location.y += high * .035 * math.sin(a * math.pi / 2)
                self.put(more)

    def written(self, lines, top, high, colour="#2c4270", left=None, font="note", step=1.55):
        """Handwriting: no two lines quite level."""
        left = left or self.w * .10
        for i, line in enumerate(lines):
            self.text(line, left + self.pick.uniform(-2, 4), top - i * high * step, high, font, colour, "LEFT", self.w - left - self.w * .06, self.pick.uniform(-.02, .035))


# ------------------------------------------------------------------ notes in someone's hand
for i, (lines, colour) in enumerate(((("Ring the", "dentist", "9:40 Thurs"), "#27406e"), (("Milk", "Stamps", "Cat food!"), "#2f3238"), (("Invoice 118", "send by Fri"), "#9b2f2a"),
                                     (("Back up", "the laptop"), "#27406e"), (("Ideas:", "bigger ramp", "less glue"), "#2f3238"), (("Order ink", "x2 black"), "#27406e"))):
    c = Cell(f"note{i}", 176, 176)
    c.written(lines, 122, 24, colour)
    if i == 1:
        c.stroke([(14, 74), (70, 80), (112, 75)], 3, colour)
    if i == 2:
        c.stroke([(16, 62), (90, 58), (150, 64)], 3, colour)
        c.stroke([(20, 54), (94, 51)], 3, colour)
    if i == 4:
        c.disc(136, 32, 15, colour, 12.5)
c = Cell("label", 320, 160)                                # on the front of the notebook
c.rect(0, 118, 320, 121, "#a5483a")
c.text("NOTES", 24, 130, 17, "futura", "#a5483a", "LEFT")
c.text("No. 7", 296, 130, 13, "hand", "#2c4270", "RIGHT")
for y in (30, 62, 94):
    c.rect(22, y, 298, y + 1.5, "#8a94a3")
c.written(("Lap times", "& other plans"), 66, 26, "#1f3566", left=30, step=1.32)

# ------------------------------------------------------------------ post
for i, (name, colour, art) in enumerate(((("The Occupier", "14 Alder Row", "Millbrook"), "#2c4270", "#b2473b"), (("Studio Nine", "Unit 3, Old Dairy", "Fernhill"), "#26282d", "#3f6f8f"),
                                         (("Accounts Dept.", "PO Box 220", "Harbour Quay"), "#26282d", "#5b7d58"))):
    c = Cell(f"post{i}", 400, 200)
    c.written(name, 104, 17, colour, 150, "note" if i == 0 else "type")
    x, y = 336, 132
    c.rect(x - 4, y - 4, x + 44, y + 54, "#fbfaf5")
    c.rect(x, y, x + 40, y + 50, art)
    c.disc(x + 20, y + 26, 12, "#f3e7c9")
    c.text("1st", x + 20, y + 4, 8, "serif bold", "#fbfaf5")
    for r in (31, 22):
        c.disc(302, 158, r, "#6a6c74", r - 1.8)
    c.text("24 OCT", 302, 154, 7, "din", "#6a6c74")
    for k in range(4):
        c.stroke([(334 + t * 5, 141 + k * 10 + 2.4 * math.sin(t * 1.2)) for t in range(12)], 1.6, "#6a6c74")
    c.text(("From: 8 Mill Lane", "STUDIO NINE", "If undelivered please return")[i], 14, 176, 8, "din", "#73767e", "LEFT")
c = Cell("parcel", 240, 320)                               # a carrier's label
c.frame(4, 2.5, "#26282d")
c.text("PRIORITY", 16, 284, 24, "narrow", align="LEFT")
c.text("48", 224, 280, 30, "narrow", align="RIGHT")
for y in (268, 166, 112):
    c.rect(4, y, 236, y + 2.5, "#26282d")
c.text("DELIVER TO", 16, 250, 7, "din", align="LEFT")
c.written(("HOME OFFICE", "14 Alder Row", "Millbrook"), 226, 16, "#26282d", 16, "din", 1.5)
c.text("1 of 1", 16, 134, 16, "din", align="LEFT")
c.text("KEEP DRY", 224, 134, 13, "din", "#a5483a", align="RIGHT")
x = 20
while x < 216:
    wide = c.pick.choice((3, 3, 4.5, 6))
    c.rect(x, 34, x + wide, 100, "#33353b")
    x += wide + c.pick.choice((3, 4.5, 6))
c.text("JD 0148 2270 9315", 120, 14, 9, "din")

c = Cell("report", 330, 440)                               # the top page of a stack of papers
c.text("Annual report", 28, 396, 19, "serif bold", "#26313f", "LEFT")
c.text("Year to 31 March, figures in thousands", 28, 378, 7, "italic", "#5a616b", "LEFT")
c.rect(28, 370, 302, 371.5, "#a5483a")
WORDS = ("sales rose in the second half as orders from the new shop came in ahead of plan while the cost of paper and post went on up "
         "stock was counted twice and found to be short by nine boxes which have since turned up behind the printer the board agreed to "
         "keep prices as they are until spring and to look again at the van the roof and the lease").split()


def page(x, top, wide, lines, start=0, high=5.4):
    """Lines of small type, the last of them short."""
    k = start
    for i in range(lines):
        line = ""
        while len(line) * high * .74 < wide * (.45 if i == lines - 1 else .93):
            line += (" " if line else "") + WORDS[k % len(WORDS)]
            k += 1
        c.text(line[0].upper() + line[1:] if i == 0 else line, x, top - i * high * 1.75, high, "serif bold", "#24262b", "LEFT", wide)
    return k


k = page(28, 354, 274, 6)
page(28, 290, 128, 8, k)
c.frame(0, .5, "#e4e0d6")
for i, tall in enumerate((22, 31, 27, 44, 39, 58)):        # and a chart of how it went
    c.rect(176 + i * 21, 224, 190 + i * 21, 224 + tall, "#5b7f9e" if i < 5 else "#a5483a")
c.rect(170, 222.5, 302, 224, "#3a3d43")
c.text("Orders by quarter", 170, 290, 6, "serif bold", "#26313f", "LEFT")
c.text("What comes next", 28, 196, 10, "serif bold", "#26313f", "LEFT")
page(28, 180, 274, 5, 40)
page(28, 126, 274, 6, 11)
c.disc(258, 62, 27, "#cdb497", 25)                         # a mug stood here
c.disc(257, 63, 28, "#dccab2", 27)
c.text("4", 165, 18, 6, "serif", "#5a616b")

# ------------------------------------------------------------------ books: whole front covers, title to the top
BOOKS = (("THE QUIET", "HARBOUR", "E. M. Alder", "#33475c", "#e4cf9c", "serif bold"), ("Woodland", "Birds", "A Field Guide", "#4b6147", "#efe6cd", "didot"),
         ("SMALL", "ENGINES", "Repair and care", "#8c3f34", "#f1dfbd", "narrow"), ("A Year of", "Bread", "Nell Forrest", "#c39a57", "#3b2a1c", "rock"),
         ("NIGHT", "TRAINS", "I. Sorensen", "#2b2e38", "#d8a25a", "futura"), ("Letters", "Home", "Collected", "#6d5668", "#ecdfd3", "italic"),
         ("DRAWING", "MACHINES", "Second edition", "#d8cdb8", "#a13f31", "din"), ("Tides", "and Maps", "R. Calloway", "#517680", "#f0ead9", "serif"))
for i, (one, two, by, cloth, gilt, font) in enumerate(BOOKS):
    c = Cell(f"book{i}", 400, 200, cloth)
    if i % 4 == 0:
        c.frame(10, 2, gilt)
        c.frame(16, 1, gilt)
        c.stroke([(40 + t * 8, 40 + 5 * math.sin(t * .8)) for t in range(12)], 2, gilt)
    elif i % 4 == 1:
        for k in range(9):                                 # a sprig
            c.stroke([(52, 34 + k * 14), (52 + 26 * (-1) ** k, 50 + k * 14)], 3, gilt)
        c.stroke([(52, 24), (52, 172)], 3, gilt)
    elif i % 4 == 2:
        c.rect(0, 0, 92, 200, gilt)
        for r in (34, 22, 10):
            c.disc(46, 100, r, cloth, r - 5)
    else:
        for k in range(6):
            c.stroke([(t * 9 + 10, 30 + k * 22 + 7 * math.sin(t * .7 + k)) for t in range(11)], 2.4, gilt)
    for words, y in ((one, 122), (two, 78)):
        c.text(words, 248, y, 30, font, gilt, wide=250)
    c.text(by, 248, 34, 13, "italic" if i % 2 else "futura", gilt, wide=230)
for i, words in enumerate(("THE QUIET HARBOUR   ALDER", "WOODLAND BIRDS", "SMALL ENGINES", "A YEAR OF BREAD   FORREST", "NIGHT TRAINS   SORENSEN", "LETTERS HOME", "DRAWING MACHINES", "TIDES AND MAPS")):
    c = Cell(f"spine{i}", 400, 36, BOOKS[i][3])
    c.text(words, 200, 11, 14, "serif bold" if i % 2 else "futura", BOOKS[i][4], wide=300)
    for x in (16, 22, 376, 382):
        c.rect(x, 0, x + 2.5, 36, BOOKS[i][4])

# ------------------------------------------------------------------ dates and labels
for i, (month, first, days, colour) in enumerate((("MARCH", 6, 31, "#a5483a"), ("JUNE", 0, 30, "#39607a"), ("OCTOBER", 3, 31, "#4d6a5c"))):
    c = Cell(f"month{i}", 340, 200)
    c.rect(-4, 156, 344, 204, colour)
    c.text(month, 170, 167, 21, "futura", "#f6f2e8")
    for k, day in enumerate("MTWTFSS"):
        c.text(day, 34 + k * 45, 137, 9, "din", colour if k > 4 else "#6d7078")
    for d in range(days):
        k = d + first
        c.text(str(d + 1), 34 + k % 7 * 45, 112 - k // 7 * 23, 11.5, "din", colour if k % 7 > 4 else "#33363d")
    c.disc(34 + 3 * 45, 95, 14, "#b2332a", 11.8)
c = Cell("folder", 420, 100, "#f4ecd9")
c.rect(0, 0, 14, 100, "#39607a")
c.text("HOUSE + STUDIO", 34, 58, 21, "din", "#33363d", "LEFT")
c.written(("receipts, plans, manuals",), 24, 17, "#1f3566", 34)
c = Cell("ink", 180, 90)
c.frame(5, 1.5, "#39506a")
c.text("PERMANENT", 90, 58, 9, "futura", "#39506a")
c.text("Blue Black", 90, 32, 18, "italic", "#24303f")
c.text("50 ml", 90, 14, 8, "futura", "#39506a")
c = Cell("matches", 220, 140)
c.frame(5, 3, "#a5362b")
c.text("SWALLOW", 110, 100, 18, "rock", "#a5362b", wide=190)
c.shape([(60, 62), (100, 72), (150, 88), (124, 66), (166, 58), (118, 54), (96, 40), (98, 58)], "#24303f")
c.text("SAFETY MATCHES", 110, 16, 9, "futura", "#a5362b")
c = Cell("stamp", 200, 60)
c.text("RECEIVED", 100, 20, 21, "type", "#8b3a34")
c = Cell("bulb", 160, 160)
c.disc(80, 92, 34, "#e3b94a")
c.disc(72, 100, 10, "#f6e3a6")
c.rect(68, 40, 92, 62, "#7a7e86")
for y in (45, 52, 59):
    c.rect(66, y, 94, y + 3, "#565a62")
for k in range(8):
    a = k * math.pi / 4
    c.stroke([(80 + 44 * math.cos(a), 92 + 44 * math.sin(a)), (80 + 54 * math.cos(a), 92 + 54 * math.sin(a))], 4, "#e3b94a")
c.text("E27  8W", 80, 14, 12, "din", "#4a4e56")
c = Cell("board", 240, 90, "#f3f1ea")
c.text("CLEANWIPE", 120, 46, 21, "narrow", "#33506e")
c.text("whiteboard eraser", 120, 22, 9, "futura", "#6d7078")
c.rect(20, 12, 220, 15, "#c8693f")
c = Cell("tissue", 360, 180, "#dfe6e2")
for k in range(16):
    x, y = c.pick.uniform(10, 350), c.pick.uniform(10, 170)
    for a in range(5):
        c.disc(x + 7 * math.cos(a * 1.257 + k), y + 7 * math.sin(a * 1.257 + k), 5, ("#8fa9a0", "#b9c8b4", "#c49a8e")[k % 3])
    c.disc(x, y, 3.4, "#efe6c9")
c.text("softly", 180, 14, 15, "italic", "#6b8580")

# ------------------------------------------------------------------ the two big ones: a cutting mat and a poster
c = Cell("mat", 1400, 492, "#2f5d50")
step = 1400 / 90                                           # a centimetre
for i in range(1, 90):
    big = i % 5 == 0
    x = i * step
    if 2 <= i <= 88:
        c.rect(x - (.9 if big else .5), 2 * step, x + (.9 if big else .5), 492 - 2 * step, "#b9c9a4" if big else "#54806f")
    if 2 <= i <= 88 and (i - 2) % 5 == 0:
        if i < 70:
            c.text(str(i - 2), x, 1.0 * step, 9, "din", "#d5dcb6")
        c.text(str(i - 2), x, 492 - 1.55 * step, 9, "din", "#d5dcb6")
    for k in range(5):
        x = (i + k / 5) * step
        if 2 <= i < 88 and k:
            c.rect(x - .4, 2 * step, x + .4, 2.35 * step, "#b9c9a4")
rows = int(492 / step) - 3
for i in range(0, rows + 1):
    y, big = 2 * step + i * (492 - 4 * step) / rows, i % 5 == 0
    c.rect(2 * step, y - (.9 if big else .5), 88 * step, y + (.9 if big else .5), "#b9c9a4" if big else "#54806f")
for a, x in ((60, 14), (45, 22), (30, 34)):
    long = (492 - 4 * step) / math.sin(math.radians(a))
    c.stroke([(x * step, 2 * step), (x * step + long * math.cos(math.radians(a)), 492 - 2 * step)], 1.6, "#c9d3ac")
    c.text(f"{a}\N{DEGREE SIGN}", (x + 1.6) * step, 2.5 * step, 11, "din", "#d5dcb6")
c.text("PRECISION CUTTING MAT", 86 * step, .95 * step, 10, "din", "#d5dcb6", "RIGHT")
for k in range(70):                                        # knife marks, most of them near the middle
    x, y, a, long = c.pick.gauss(760, 260), c.pick.gauss(250, 90), c.pick.choice((0, 0, 1.571, .3, 2.2)) + c.pick.gauss(0, .05), c.pick.uniform(40, 230)
    ends = [(x + s * long / 2 * math.cos(a), y + s * long / 2 * math.sin(a)) for s in (-1, 1)]
    if all(8 < px < 1392 and 8 < py < 484 for px, py in ends):
        c.stroke(ends, 1.1, c.pick.choice(("#274d43", "#41705f", "#274d43")))
c = Cell("poster", 1100, 300, "#f3e5c4")                   # hung long side up: its left end is the top of the ramp
c.rect(22, 22, 1078, 278, "#eea866")
for k, colour in enumerate(("#f0b673", "#f3c587", "#f6d49c")):
    c.rect(22, 22, 700 - k * 110, 278, colour)
c.disc(420, 150, 74, "#f8e8bd")
for k, (base, colour) in enumerate(((560, "#d98a5c"), (650, "#b5614e"), (745, "#7d4350"), (850, "#4a3350"))):
    edge = [(base + 34 * math.sin(t * .37 + k * 2.1) + 22 * math.sin(t * .81 + k) + 6 * math.sin(t * 2.3), 22 + t * 8) for t in range(33)]
    c.shape([*edge, (1078, 278), (1078, 22)], colour)
c.text("HIGHLAND PASS", 1010, 150, 30, "futura", "#f6dfae", turn=math.pi / 2, wide=230)
c.text("BY OPEN ROAD", 1050, 150, 13, "futura", "#f6dfae", turn=math.pi / 2, wide=230)

# ------------------------------------------------------------------ on the walls
c = Cell("arches", 196, 256, "#efe6d4")
for x, y, r, colour in ((98, 96, 62, "#c4694a"), (98, 96, 46, "#e3a876"), (98, 96, 30, "#efe6d4"), (98, 96, 16, "#54706c")):
    c.shape([(x + r * math.cos(k * math.pi / 24), y + r * math.sin(k * math.pi / 24)) for k in range(25)] + [(x - r, 40), (x + r, 40)], colour)
c.disc(150, 206, 20, "#d9a441")
c.rect(24, 34, 172, 40, "#54706c")
c = Cell("racer", 372, 256, "#23405c")                     # a drawing of an old racing car, side on
line = "#dbe6ee"
c.frame(12, 1.5, line)
for k in range(1, 18):
    c.rect(12 + k * 20, 12, 12.6 + k * 20, 244, "#33526f")
for k in range(1, 12):
    c.rect(12, 12 + k * 20, 360, 12.6 + k * 20, "#33526f")
body = [(52, 100), (58, 122), (92, 134), (140, 140), (168, 143), (182, 162), (206, 166), (232, 152), (262, 146), (300, 138), (322, 122), (326, 100)]
c.stroke([*body, (52, 100)], 2.6, line)
c.stroke([(140, 140), (150, 116), (238, 116), (262, 146)], 1.6, line)
for x in (102, 274):
    c.disc(x, 98, 27, "#23405c")
    c.disc(x, 98, 27, line, 24.5)
    c.disc(x, 98, 16, line, 14.6)
    for k in range(8):
        a = k * math.pi / 4
        c.stroke([(x + 4 * math.cos(a), 98 + 4 * math.sin(a)), (x + 15 * math.cos(a), 98 + 15 * math.sin(a))], 1.4, line)
c.disc(200, 128, 13, line, 11.4)
c.text("7", 200, 121, 14, "futura", line)
c.stroke([(102, 56), (274, 56)], 1.2, line)
for x in (102, 274):
    c.stroke([(x, 50), (x, 68)], 1.2, line)
c.text("2 410", 188, 60, 9, "din", line)
c.text("GRAND PRIX  No. 7", 26, 214, 16, "futura", line, "LEFT")
c.text("side elevation  1 : 20", 26, 198, 8, "din", line, "LEFT")

# ------------------------------------------------------------------ laid out on the sheet, tallest first, and photographed
x = y = GAP
row = 0
where = {}
for c in sorted(cells, key=lambda c: -c.h):
    if x + c.w + GAP > SIZE:
        x, y, row = GAP, y + row + GAP, 0
    row = max(row, c.h)
    for obj in c.things:
        obj.location.x += x
        obj.location.y += y
    where[c.name] = [round(v / SIZE, 6) for v in (x + 1, y + 1, x + c.w - 1, y + c.h - 1)]
    x += c.w + GAP
assert y + row < SIZE, "the sheet is full"
camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
camera.data.type, camera.data.ortho_scale, camera.location = "ORTHO", SIZE, (SIZE / 2, SIZE / 2, 50)
scene.collection.objects.link(camera)
scene.camera, scene.world = camera, bpy.data.worlds.new("White")
scene.render.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", 24, False
scene.cycles.max_bounces = 0
scene.world.color = (1, 1, 1)
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGB"
scene.render.filepath = os.path.join(OUT, "print.png")
bpy.ops.render.render(write_still=True)
json.dump(where, open(os.path.join(OUT, "print.json"), "w"), indent=0)
print("printed", len(cells), "pieces, sheet used up to", round((y + row) / SIZE, 2))
