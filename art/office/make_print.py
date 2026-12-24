"""Everything in the room that has writing on it, printed on one picture: notes, labels, calendars, envelopes, the mat and the poster.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/make_print.py

Writes textures/print.png and textures/print.json (where on it each piece lies: left, bottom, right, top, as shares).
White paper takes its colour from the model (build_office_art.py). Book covers and magazines are on another sheet: make_covers.py."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printing import Cell, photograph                                    # noqa: E402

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
c.big = 1.1
c.rect(0, 112, 320, 116, "#a5483a")
c.text("NOTES", 20, 126, 22, "sans", "#a5483a", "LEFT")
c.text("No. 7", 300, 126, 18, "sans", "#2c4270", "RIGHT")
for y in (18, 62):
    c.rect(20, y, 300, y + 2.5, "#9aa3b0")
c.written(("Lap times", "& other plans"), 74, 31, "#1f3566", left=26, step=1.42)
c = Cell("school", 300, 186, "#fbfaf4")                    # and on a school book
c.frame(5, 3, "#33363d")
for i, (what, whose) in enumerate((("Name", "Robin"), ("Class", "4 B"), ("Subject", "Maths"))):
    y = 134 - i * 50
    c.text(what, 18, y, 15, "sans", "#5a5e66", "LEFT")
    c.rect(100, y - 7, 282, y - 4.5, "#8a94a3")
    c.written((whose,), y + 2, 27, "#1f3f8f", left=112)
c = Cell("glue", 300, 200, "#f7f6f2")                      # round a bottle
c.rect(0, 0, 300, 200, "#2f6fae")
c.rect(0, 40, 300, 160, "#f7f6f2")
c.text("GLUE", 150, 74, 58, "black", "#2f6fae")
c.text("FOR PAPER AND CARD", 150, 14, 15, "sans", "#f7f6f2")
c.text("STICKS FAST", 150, 172, 15, "sans", "#f7f6f2")
c = Cell("form", 300, 400, "#fdfcf8")                      # on a clipboard
c.rect(20, 350, 280, 382, "#2f5f7a")
c.text("BOOKING FORM", 32, 359, 15, "sans", "#ffffff", "LEFT")
for i, (what, said) in enumerate((("Name", "J. Fernley"), ("Car", "White, No. 7"), ("Day", "Saturday"))):
    y = 312 - i * 38
    c.text(what, 24, y, 12, "sans", "#33363d", "LEFT")
    c.rect(90, y - 5, 276, y - 3, "#8a94a3")
    c.written((said,), y + 2, 21, "#1f3f8f", left=98)
for i, what in enumerate(("Track", "Jumps", "Cat")):
    y = 188 - i * 30
    c.rect(24, y - 2, 42, y + 16, "#33363d")
    c.rect(26.5, y + .5, 39.5, y + 13.5, "#fdfcf8")
    c.text(what, 54, y, 12, "sans", "#33363d", "LEFT")
    if i != 1:
        c.stroke([(27, y + 8), (32, y + 2), (46, y + 21)], 3.2, "#1f3f8f")
for i in range(4):
    c.rect(150, 194 - i * 17, (276, 270, 276, 220)[i], 200 - i * 17, "#b4b8be")
c.text("Signed", 24, 58, 12, "sans", "#33363d", "LEFT")
c.rect(90, 53, 276, 55, "#8a94a3")
c.stroke([(100 + k * 5, 64 + 11 * math.sin(k * 1.25) * (1 - k / 34)) for k in range(26)], 2.6, "#1f3f8f")

# ------------------------------------------------------------------ post
for i, (name, colour, art) in enumerate(((("The Occupier", "14 Alder Row", "Millbrook"), "#2c4270", "#b2473b"), (("Studio Nine", "Unit 3, Old Dairy", "Fernhill"), "#26282d", "#3f6f8f"),
                                         (("Accounts Dept.", "PO Box 220", "Harbour Quay"), "#26282d", "#5b7d58"))):
    c = Cell(f"post{i}", 400, 200)
    c.written(name, 108, 28, colour, 56, "note" if i == 0 else "sans", 1.45)
    x, y = 336, 132
    c.rect(x - 4, y - 4, x + 44, y + 54, "#fbfaf5")
    c.rect(x, y, x + 40, y + 50, art)
    c.disc(x + 20, y + 26, 12, "#f3e7c9")
    c.text("1st", x + 20, y + 4, 8, "serif bold", "#fbfaf5")
    for r in (31, 22):
        c.disc(302, 158, r, "#4a4c54", r - 2.4)
    c.text("24 OCT", 302, 154, 7, "din", "#6a6c74")
    for k in range(4):
        c.stroke([(334 + t * 5, 141 + k * 10 + 2.4 * math.sin(t * 1.2)) for t in range(12)], 1.6, "#6a6c74")
    c.text(("From: 8 Mill Lane", "STUDIO NINE", "If undelivered please return")[i], 14, 172, 12, "sans", "#73767e", "LEFT")
c = Cell("parcel", 240, 320)                               # a carrier's label
c.frame(4, 2.5, "#26282d")
c.text("PRIORITY", 16, 284, 24, "narrow", align="LEFT")
c.text("48", 224, 280, 30, "narrow", align="RIGHT")
for y in (268, 166, 112):
    c.rect(4, y, 236, y + 2.5, "#26282d")
c.text("DELIVER TO", 16, 250, 7, "din", align="LEFT")
c.written(("HOME OFFICE", "14 Alder Row", "Millbrook"), 226, 19, "#26282d", 16, "sans", 1.4)
c.text("1 of 1", 16, 134, 16, "din", align="LEFT")
c.text("KEEP DRY", 224, 134, 13, "din", "#a5483a", align="RIGHT")
x = 20
while x < 216:
    wide = c.pick.choice((3, 3, 4.5, 6))
    c.rect(x, 34, x + wide, 100, "#33353b")
    x += wide + c.pick.choice((3, 4.5, 6))
c.text("JD 0148 2270 9315", 120, 14, 9, "din")

c = Cell("report", 330, 440)                               # the top page of a stack of papers
c.big = 1.4
c.text("Annual report", 28, 392, 27, "sans", "#26313f", "LEFT")
c.rect(28, 378, 302, 382, "#a5483a")
WORDS = ("sales rose in the second half as orders from the new shop came in ahead of plan while the cost of paper and post went on up "
         "stock was counted twice and found to be short by nine boxes which have since turned up behind the printer the board agreed to "
         "keep prices as they are until spring and to look again at the van the roof and the lease").split()


def page(x, top, wide, lines, start=0, high=8.2):
    """Lines of small type, the last of them short."""
    k = start
    for i in range(lines):
        line = ""
        while len(line) * high * .70 < wide * (.45 if i == lines - 1 else .93):
            line += (" " if line else "") + WORDS[k % len(WORDS)]
            k += 1
        c.text(line[0].upper() + line[1:] if i == 0 else line, x, top - i * high * 1.72, high, "sans", "#4a4d54", "LEFT", wide)
    return k


k = page(28, 356, 274, 4)
page(28, 288, 128, 7, k)
c.frame(0, .5, "#e4e0d6")
for i, tall in enumerate((22, 31, 27, 44, 39, 58)):        # and a chart of how it went
    c.rect(176 + i * 21, 224, 190 + i * 21, 224 + tall, "#5b7f9e" if i < 5 else "#a5483a")
c.rect(170, 222.5, 302, 224, "#3a3d43")
c.text("Orders", 172, 288, 11, "sans", "#26313f", "LEFT")
c.text("What comes next", 28, 170, 15, "sans", "#26313f", "LEFT")
page(28, 150, 274, 7, 40)
c.disc(258, 62, 27, "#cdb497", 25)                         # a mug stood here
c.disc(257, 63, 28, "#dccab2", 27)
c.text("4", 165, 18, 9, "sans", "#5a616b")

# ------------------------------------------------------------------ dates and labels
for i, (month, first, days, colour) in enumerate((("MARCH", 6, 31, "#a5483a"), ("JUNE", 0, 30, "#39607a"), ("OCTOBER", 3, 31, "#4d6a5c"))):
    c = Cell(f"month{i}", 340, 200)
    c.rect(-4, 156, 344, 204, colour)
    c.text(month, 170, 167, 21, "futura", "#f6f2e8")
    for k, day in enumerate("MTWTFSS"):
        c.text(day, 34 + k * 45, 137, 12, "sans", colour if k > 4 else "#6d7078")
    for d in range(days):
        k = d + first
        c.text(str(d + 1), 34 + k % 7 * 45, 111 - k // 7 * 23, 14.5, "sans", colour if k % 7 > 4 else "#33363d")
    c.disc(34 + 3 * 45, 95, 17, "#b2332a", 13.8)
c = Cell("folder", 420, 100, "#f4ecd9")
c.rect(0, 0, 14, 100, "#39607a")
c.text("HOUSE + STUDIO", 32, 55, 29, "sans", "#33363d", "LEFT")
c.written(("receipts, plans, manuals",), 18, 25, "#1f3566", 32)
c = Cell("ink", 180, 90)
c.frame(5, 1.5, "#39506a")
c.text("PERMANENT", 90, 58, 9, "futura", "#39506a")
c.text("Blue Black", 90, 32, 18, "italic", "#24303f")
c.text("50 ml", 90, 14, 8, "futura", "#39506a")
c = Cell("stamp", 200, 60)
c.text("RECEIVED", 100, 20, 21, "type", "#8b3a34")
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

photograph("print")
