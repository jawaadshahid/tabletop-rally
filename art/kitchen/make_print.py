"""Everything in the kitchen with print on it, on one picture: packets, jar labels, the oven's panel, a tea towel.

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

photograph("kitchen-print")
