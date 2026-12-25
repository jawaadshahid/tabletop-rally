"""Everything in the kitchen with print on it, on one picture: packets, tins, jar labels, the oven's panel, a tea towel, what is stuck on the fridge.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/make_print.py

Writes textures/kitchen-print.png and .json (where each piece lies on it). All names on it are made up. The printer is the home
office's: art/office/printing.py."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "office"))
import printing                                                         # noqa: E402
from printing import Cell, photograph                                   # noqa: E402

printing.OUT = os.path.join(HERE, "textures")
INK, CREAM = "#2a2622", "#f6eedc"


def waves(c, y, high, colour, n=9):
    c.shape([(0, 0), (c.w, 0)] + [(c.w * (1 - k / 40), y + high * math.sin(k * n * math.pi / 20)) for k in range(41)], colour)


# Long packets, 200 mm by about 50: one face, used on the front and on top.
c = Cell("film", 640, 156, "#2f6fae")
waves(c, 44, 12, "#7fc0e6")
c.text("WRAPWELL", 210, 74, 44, "futura", CREAM, wide=330)
c.text("kitchen film", 200, 18, 24, "italic", "#123a63")
c.disc(540, 78, 52, CREAM)
c.text("30 m", 540, 66, 30, "futura", "#2f6fae")
c = Cell("paper", 640, 156, "#e2c48c")
for k in range(16):
    c.rect(k * 40, 0, k * 40 + 20, 156, "#dabb80")
c.rect(60, 26, 580, 130, CREAM)
c.text("GOLDEN SHEET", 320, 74, 38, "rock", "#7a3d1c", wide=470)
c.text("baking paper, 20 sheets", 320, 40, 19, "italic", "#7a3d1c")
c = Cell("pasta", 640, 220, "#1f4f8a")
c.shape([(0, 0), (640, 0), (640, 62), (0, 100)], "#f0c23d")
c.text("PASTA ORSOLA", 250, 142, 42, "didot", CREAM, wide=420)
c.text("Rigatoni", 170, 100, 26, "italic", CREAM)
for k in range(9):                                                      # rigatoni, tumbling
    x, y, a = 330 + (k % 5) * 62, 44 + (k // 5) * 56 + (k * 37) % 22, .5 + k * 1.3
    d, e = (28 * math.cos(a), 28 * math.sin(a)), (-13 * math.sin(a), 13 * math.cos(a))
    c.shape([(x - d[0] - e[0], y - d[1] - e[1]), (x + d[0] - e[0], y + d[1] - e[1]), (x + d[0] + e[0], y + d[1] + e[1]), (x - d[0] + e[0], y - d[1] + e[1])], "#f6dc8c")
    for j in (-.4, .1):
        c.stroke([(x - d[0] + e[0] * j, y - d[1] + e[1] * j), (x + d[0] + e[0] * j, y + d[1] + e[1] * j)], 3, "#cf9f35")
    c.disc(x + d[0], y + d[1], 11, "#a87a22")
c = Cell("salt", 640, 220, "#e9eef0")
waves(c, 60, 14, "#4c8296", 7)
waves(c, 34, 12, "#24566b", 8)
c.text("GREY GULL", 250, 138, 46, "serif bold", "#24566b", wide=400)
c.text("flaked sea salt", 230, 94, 24, "italic", "#24566b")
for k in range(3):
    x, y = 500 + k * 44, 150 + (k % 2) * 26
    c.stroke([(x - 26, y + 10), (x - 12, y + 16), (x, y), (x + 12, y + 16), (x + 26, y + 10)], 5, INK)
c = Cell("butter", 640, 190, "#f4e3a0")
c.shape([(0, 0), (640, 0), (640, 44), (420, 70), (220, 36), (0, 62)], "#6fa04a")
c.text("LITTLE MEADOW", 300, 108, 42, "rock", "#a3321f", wide=470)
c.text("salted butter", 300, 74, 22, "italic", INK)
for k in range(7):
    x, y = 60 + k * 88, 28 + (k * 19) % 14
    for j in range(5):
        c.disc(x + 9 * math.cos(j * 1.257), y + 9 * math.sin(j * 1.257), 6, "#ffffff")
    c.disc(x, y, 5, "#e9a820")
c = Cell("matches", 500, 156, "#b8322a")
c.rect(14, 14, 486, 142, "#f0c65a")
c.rect(20, 20, 480, 136, "#b8322a")
c.text("LONG TOM", 210, 70, 42, "black", "#f7e3a6", wide=280)
c.text("cook's matches", 210, 38, 20, "italic", "#f7e3a6")
c.rect(390, 34, 397, 92, "#e9cf9c")
c.shape([(393, 128), (408, 104), (400, 86), (386, 86), (379, 104)], "#f7a823")
c = Cell("rice", 640, 190, "#2e6b4d")
c.shape([(320 + 300 * math.cos(k * math.pi / 24), 95 + 66 * math.sin(k * math.pi / 24)) for k in range(48)], CREAM)
c.text("RIVER ROW", 320, 88, 42, "didot", "#2e6b4d", wide=420)
c.text("long grain rice", 320, 56, 21, "italic", "#2e6b4d")
c = Cell("stock", 160, 150, "#d99a22")
c.rect(0, 96, 160, 150, "#7c2f1c")
c.text("SUNDAY", 80, 110, 25, "rock", CREAM, wide=140)
c.text("stock", 80, 62, 24, "italic", "#4b1d10")
c.text("8 cubes", 80, 26, 17, "sans", "#4b1d10")
for name, colour in (("Paprika", "#b23a1e"), ("Cumin", "#8a6a34"), ("Oregano", "#54682f"), ("Turmeric", "#cf9218"), ("Chilli", "#a3201a"), ("Thyme", "#6b7440"), ("Cinnamon", "#8a4c26"), ("Pepper", "#33302d")):
    c = Cell(name.lower(), 200, 150, CREAM)
    c.frame(9, 4, colour)
    c.text(name, 100, 66, 32, "serif bold", INK, wide=168)
    c.rect(40, 44, 160, 48, colour)

# The shopping: more long packets, two upright boxes, tins, and what is in the fridge.
c = Cell("crackers", 640, 156, "#c9462e")
c.rect(0, 0, 640, 30, "#f0c65a")
c.text("HARBOUR & RYE", 290, 84, 36, "rock", CREAM, wide=430)
c.text("seeded crackers", 290, 50, 20, "italic", CREAM)
for k in range(3):
    c.disc(530 + k * 34, 96 - k * 12, 34, ("#d99a4a", "#e6b066", "#d99a4a")[k])
    for j in range(6):
        c.disc(530 + k * 34 + 18 * math.cos(j * 1.05), 96 - k * 12 + 18 * math.sin(j * 1.05), 3, "#7a4a1e")
c = Cell("foil", 640, 156, "#e4e7ea")
c.shape([(0, 0), (240, 0), (320, 156), (0, 156)], "#d0482f")
c.text("BRIGHTSIDE", 440, 78, 38, "futura", "#d0482f", wide=300)
c.text("kitchen foil, 10 m", 440, 44, 19, "italic", INK)
c = Cell("spaghetti", 640, 156, "#24466b")
for k in range(15):
    c.rect(24, 22 + k * 8, 616, 27 + k * 8, "#f0d07a" if k % 2 else "#e2b94f")
c.rect(180, 16, 460, 140, "#24466b")
c.text("PASTA ORSOLA", 320, 84, 28, "didot", CREAM, wide=250)
c.text("Spaghetti", 320, 48, 24, "italic", "#f0d07a")
c = Cell("tea", 640, 220, "#6a2f45")
c.frame(12, 5, "#e0b45a")
c.text("LANTERN", 300, 122, 48, "didot", "#f3dfae", wide=400)
c.text("everyday tea, 80 bags", 300, 72, 22, "italic", "#f3dfae")
c.shape([(530, 60), (590, 60), (604, 140), (560, 176), (516, 140)], "#e0b45a")
c.shape([(544, 74), (576, 74), (586, 132), (560, 154), (534, 132)], "#f8e9b8")
c = Cell("fish", 640, 220, "#2b6f95")
waves(c, 70, 14, "#4d9bbd", 6)
c.text("ROCK POOL", 230, 140, 44, "black", CREAM, wide=380)
c.text("12 fish fingers", 220, 96, 26, "italic", CREAM)
for k in range(3):
    c.shape([(440, 34 + k * 44), (600, 44 + k * 44), (600, 76 + k * 44), (440, 66 + k * 44)], ("#e39a35", "#d98a28", "#e9a848")[k])
c = Cell("sugar", 640, 220, "#e9a9b4")
c.shape([(320 + 296 * math.cos(k * math.pi / 24), 110 + 84 * math.sin(k * math.pi / 24)) for k in range(48)], CREAM)
c.text("SWEETBRIAR", 320, 108, 44, "rock", "#a63a52", wide=430)
c.text("cane sugar", 320, 66, 24, "italic", "#a63a52")
c = Cell("cocoa", 640, 220, "#5a3221")
c.rect(0, 160, 640, 176, "#e0a94c")
c.rect(0, 40, 640, 48, "#e0a94c")
c.text("MIDNIGHT BEAR", 320, 92, 44, "didot", "#f1d9a6", wide=540)
c.text("cocoa powder", 320, 60, 20, "italic", "#f1d9a6")
c = Cell("cereal", 480, 480, "#f2b632")
c.shape([(0, 0), (480, 0), (480, 170), (240, 230), (0, 170)], "#d9482b")
c.text("GOLDEN", 240, 390, 52, "black", "#a02a17", wide=420)
c.text("GALLOP", 240, 318, 52, "black", "#a02a17", wide=420)
c.text("honey oat rings", 240, 268, 24, "italic", "#7a2413")
c.shape([(240 + 170 * math.cos(math.pi + k * math.pi / 20), 150 + 110 * math.sin(math.pi + k * math.pi / 20)) for k in range(21)], "#3a6fa5")
for k in range(16):
    x, y = 100 + (k * 71) % 280, 150 + (k * 37) % 44
    c.disc(x, y, 21, "#c98a35", 8)
c = Cell("oats", 480, 480, "#efe3c8")
c.rect(0, 330, 480, 480, "#3f7050")
c.text("HILLTOP", 240, 396, 56, "rock", CREAM, wide=420)
c.text("rolled oats", 240, 352, 26, "italic", CREAM)
for k in range(5):
    c.shape([(0, 0), (480, 0), (480, 40 + 24 * (4 - k)), (360, 130 + 26 * (4 - k)), (190, 60 + 30 * (4 - k)), (0, 110 + 22 * (4 - k))], ("#b9cfa0", "#9dbb82", "#80a566", "#648e4f", "#4b753c")[k])
c.disc(330, 268, 34, "#e8a33c")
for name, words, under, colour, dot in (("tomatoes", "POMODORI", "chopped tomatoes", "#b52a20", "#e8553c"), ("beans", "BIG BEN'S", "baked beans", "#2a7f8c", "#e88a3a"), ("corn", "SUNNYSIDE", "sweetcorn", "#3d7a3a", "#f3c83a"), ("chickpeas", "ZAYTOUN", "chickpeas", "#d98f2b", "#f0dcae")):
    c = Cell(name, 300, 130, colour)
    c.rect(0, 0, 300, 34, CREAM)
    c.text(words, 150, 76, 30, "rock", CREAM, wide=230)
    c.text(under, 150, 11, 17, "italic", INK, wide=270)
    for k in range(7):
        c.disc(24 + k * 42, 52, 8, dot)
c = Cell("milk", 180, 250, "#f7f8f6")
c.shape([(0, 0), (180, 0), (180, 60), (120, 92), (60, 62), (0, 86)], "#5c9a58")
c.text("LITTLE", 90, 200, 24, "rock", "#2b62a0", wide=150)
c.text("MEADOW", 90, 164, 24, "rock", "#2b62a0", wide=150)
c.text("milk", 90, 118, 30, "italic", "#2b62a0")
c = Cell("yoghurt", 260, 110, "#f6dfe6")
c.text("pip & petal", 130, 62, 28, "italic", "#a5345a", wide=230)
for k in range(8):
    c.disc(18 + k * 32, 26, 11, ("#c33a4f", "#7a3a78")[k % 2])
c = Cell("juice", 240, 110, "#f39a2b")
c.text("SQUEEZE ST.", 120, 62, 24, "black", CREAM, wide=210)
c.text("orange juice", 120, 30, 18, "italic", "#7a3410")
# What is stuck on the fridge.
c = Cell("shopping list", 200, 260, "#fdf3b0")
c.written(["eggs", "lemons", "ice!", "more pasta", "biscuits"], 210, 24)
c = Cell("drawing", 280, 210, "#fbfaf4")
c.rect(20, 20, 260, 52, "#7dbb52")
c.shape([(70, 52), (150, 52), (150, 110), (70, 110)], "#d9694a")
c.shape([(60, 110), (160, 110), (110, 156)], "#8a4a2a")
c.disc(222, 162, 22, "#f0b92e")
c.stroke([(196, 52), (196, 88)], 7, "#3f7fbf")
c.disc(196, 98, 13, "#e8b48a")
c = Cell("calendar", 260, 320, "#fbf8f0")
c.rect(0, 180, 260, 320, "#7ea3c0")
c.shape([(0, 180), (260, 180), (260, 226), (170, 262), (90, 214), (0, 244)], "#4f7a5a")
c.disc(196, 282, 18, "#f6dc8c")
for k in range(28):
    c.rect(18 + (k % 7) * 33, 132 - (k // 7) * 36, 40 + (k % 7) * 33, 156 - (k // 7) * 36, "#d9694a" if k == 12 else "#e4ddcc")

# The oven.
c = Cell("clock", 240, 90, "#07090b")
c.text("18:24", 120, 28, 44, "din", "#ff9c3a")
c = Cell("dial", 150, 150, "#d3d5d6")                                   # the marks round a knob
for k in range(11):
    a = math.radians(240 - k * 30)
    c.stroke([(75 + 52 * math.cos(a), 75 + 52 * math.sin(a)), (75 + (64 if k % 5 else 70) * math.cos(a), 75 + (64 if k % 5 else 70) * math.sin(a))], 4 if k % 5 else 7, "#3a3d42")

# A tea towel, seen flat: woven checks, a hem and a band.
c = Cell("towel", 420, 560, "#f3efe4")
for k in range(10):
    c.rect(20 + k * 40, 0, 32 + k * 40, 560, "#cfdce6")
for k in range(14):
    c.rect(0, 20 + k * 40, 420, 32 + k * 40, "#cfdce6")
for k in range(10):
    for j in range(14):
        c.rect(20 + k * 40, 20 + j * 40, 32 + k * 40, 32 + j * 40, "#7ea3c0")
for y in (52, 500):
    c.rect(0, y, 420, y + 16, "#2f5f86")
c = Cell("towel roll", 420, 120, "#f3efe4")                             # and folded small
for k in range(14):
    c.rect(10 + k * 30, 0, 20 + k * 30, 120, "#7ea3c0")
for y in (14, 54, 94):
    c.rect(0, y, 420, y + 10, "#2f5f86")

# What the fridge and its freezer keep.
c = Cell("peas", 460, 400, "#2f8f4e")
c.big = 0.56
c.shape([(0, 0), (460, 0), (460, 150), (230, 205), (0, 150)], "#f4f9f4")
c.text("FROSTY LANE", 230, 310, 50, "black", "#ffffff", wide=410)
c.text("garden peas", 230, 244, 36, "italic", "#e4f6c9", wide=300)
for k in range(17):
    x, y = 44 + (k % 9) * 46 + 20 * (k // 9), 104 - 52 * (k // 9)
    c.disc(x, y, 24, ("#5fae3c", "#79c04c", "#4e9a34")[k % 3])
    c.disc(x - 7, y + 8, 7, "#b5e08a")
c = Cell("vanilla", 420, 420, "#f7ecd0")
c.big = 0.56
c.disc(210, 210, 200, "#7a3b5e")
c.disc(210, 210, 182, "#f7ecd0")
c.text("PENGUIN PARADE", 210, 262, 38, "rock", "#7a3b5e", wide=310)
c.text("vanilla ice cream", 210, 214, 28, "italic", "#7a3b5e", wide=260)
for x, y, colour in ((168, 128, "#f3d27a"), (252, 128, "#e58aa2"), (210, 158, "#fff8e4")):
    c.disc(x, y, 42, colour)
c = Cell("juice", 300, 420, "#f08a1d")
c.big = 0.56
c.disc(150, 130, 108, "#ffd166")
c.disc(150, 130, 92, "#f9a52b")
for k in range(9):
    a = k * 2 * math.pi / 9
    c.stroke([(150, 130), (150 + 90 * math.cos(a), 130 + 90 * math.sin(a))], 5, "#ffd166")
c.text("SUNNY GATE", 150, 336, 44, "black", "#ffffff", wide=264)
c.text("orange juice", 150, 280, 32, "italic", "#7a3606", wide=230)

photograph("kitchen-print")
