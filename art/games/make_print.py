"""Everything in the games room with print on it, on one picture: playing cards, boxes, the plate on the pool table.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/games/make_print.py

Writes textures/games-print.png and .json (where each piece lies on it). All names on it are made up. The printer is the home
office's: art/office/printing.py."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "office"))
import printing                                                         # noqa: E402
from printing import Cell, photograph                                   # noqa: E402

printing.OUT = os.path.join(HERE, "textures")
RED, BLACK, IVORY, GOLD, GREEN = "#b3262b", "#1d1f24", "#f7f3e8", "#c99a43", "#1f4a3a"


def heart(x, y, r, up=1):
    out = []
    for k in range(40):
        t = k * math.pi / 20
        out.append((x + r * .0625 * 16 * math.sin(t) ** 3, y + up * r * .0625 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2)))
    return out


def pip(c, suit, x, y, r, up=1):
    if suit == "heart":
        c.shape(heart(x, y, r, up), RED)
    elif suit == "diamond":
        c.shape([(x, y + r * 1.15), (x + r * .82, y), (x, y - r * 1.15), (x - r * .82, y)], RED)
    else:
        if suit == "spade":
            c.shape(heart(x, y + up * r * .10, r, -up), BLACK)
        else:
            for dx, dy in ((0, .55), (-.52, -.18), (.52, -.18)):
                c.disc(x + dx * r, y + up * dy * r, r * .47, BLACK)
        c.shape([(x - r * .10, y + up * r * .1), (x + r * .10, y + up * r * .1), (x + r * .40, y - up * r * 1.12), (x - r * .40, y - up * r * 1.12)], BLACK)


def index(c, suit, what, colour):
    """The corners: a value and its suit, both ways up."""
    for x, y, up in ((46, c.h - 74, 1), (c.w - 46, 74, -1)):
        c.text(what, x, y if up > 0 else y, 46, "serif bold", colour, turn=0 if up > 0 else math.pi, wide=58)
        pip(c, suit, x, y - up * 36, 19, up)


# Cards big enough to drive on. Each is printed as it lies, its top away from the player.
c = Cell("card first", 440, 688, IVORY)                                 # up off the end of the shuffleboard: an ace
c.frame(12, 3, "#d8cfb8")
pip(c, "spade", 220, 344, 128)
c.shape([(220, 408), (250, 366), (220, 324), (190, 366)], GOLD)
c.disc(220, 344, 196, "#d8cfb8", 192)
index(c, "spade", "A", BLACK)

c = Cell("card up", 620, 444, IVORY)                                    # over the pool table's rail: a six, on its side
c.frame(12, 3, "#e3cfc2")
for x in (150, 310, 470):
    for y in (148, 296):
        pip(c, "diamond", x, y, 48)
for x, y, turn in ((42, 60, math.pi / 2), (578, 384, -math.pi / 2)):
    c.text("6", x + (16 if turn > 0 else -16), y, 46, "serif bold", RED, turn=turn)
    pip(c, "diamond", x, y + (44 if turn > 0 else -44), 17)

c = Cell("card down", 520, 660, IVORY)                                  # and the back of one, down to the property game
c.rect(20, 20, 500, 640, "#a32a2c")
c.frame(32, 4, "#f0d9c0")
for i in range(9):
    for k in range(12):
        x, y = 60 + i * 50, 58 + k * 49.5
        c.shape([(x, y + 21), (x + 21, y), (x, y - 21), (x - 21, y)], "#c8504a")
        c.shape([(x, y + 9), (x + 9, y), (x, y - 9), (x - 9, y)], "#f0d9c0")
c.disc(260, 330, 116, "#f0d9c0")
c.disc(260, 330, 108, "#a32a2c")
for k in range(16):
    a = k * math.pi / 8
    c.shape([(260 + 98 * math.cos(a), 330 + 98 * math.sin(a)), (260 + 40 * math.cos(a + .16), 330 + 40 * math.sin(a + .16)), (260 + 40 * math.cos(a - .16), 330 + 40 * math.sin(a - .16))], "#f0d9c0")
c.disc(260, 330, 30, "#f0d9c0")
c.disc(260, 330, 20, "#a32a2c")

# Boxes.
c = Cell("ball box", 330, 450, GREEN)
c.frame(14, 4, GOLD)
c.frame(24, 1.5, GOLD)
colours = ("#e8b81f", "#2450a8", "#c8301f", "#5d2f86", "#e2701a", "#1c6b40", "#7a1f28", "#17181c")
for k, colour in enumerate(colours[:3] + colours[7:] + colours[4:6]):
    row = 0 if k < 1 else 1 if k < 3 else 2
    x, y = 165 + ((k - (0, 1, 3)[row]) - row / 2) * 72, 192 + row * 62
    c.disc(x, y, 34, colour)
    c.disc(x, y, 15, "#f7f3e8")
    c.text(str((1, 2, 3, 8, 5, 6)[k]), x, y - 6.5, 13, "sans", BLACK)
c.text("CORNER HOUSE", 165, 392, 25, "didot", IVORY, wide=250)
c.text("BILLIARD BALLS", 165, 120, 24, "futura", GOLD, wide=250)
c.text("One full set of sixteen", 165, 88, 15, "italic", IVORY, wide=230)
c.text("57 mm", 165, 52, 14, "futura", GOLD)
c = Cell("ball side", 330, 100, GREEN)
c.rect(0, 10, 330, 13, GOLD)
c.rect(0, 87, 330, 90, GOLD)
c.text("CORNER HOUSE", 165, 40, 22, "didot", IVORY, wide=270)
c = Cell("card box", 440, 640, "#8f2230")
c.frame(16, 5, GOLD)
c.frame(28, 2, GOLD)
pip(c, "diamond", 220, 330, 104)
c.shape([(220, 450), (305, 330), (220, 210), (135, 330)], GOLD)
c.shape([(220, 432), (292, 330), (220, 228), (148, 330)], "#8f2230")
c.text("GIANT", 220, 520, 48, "didot", IVORY, wide=300)
c.text("PLAYING CARDS", 220, 110, 30, "didot", IVORY, wide=320)
c = Cell("card box side", 440, 100, "#8f2230")
c.rect(0, 8, 440, 12, GOLD)
c.rect(0, 88, 440, 92, GOLD)
c.text("GIANT PLAYING CARDS", 220, 38, 26, "didot", IVORY, wide=360)
c = Cell("chalk", 120, 60, "#e7e2d2")
c.rect(0, 0, 120, 60, "#2d6ea3")
c.text("CUE CHALK", 60, 22, 15, "futura", IVORY, wide=100)

# On the table and the wall.
c = Cell("plate", 260, 90, "#c9a45c")
c.frame(6, 2, "#6d5326")
c.text("CORNER HOUSE", 130, 48, 19, "didot", "#3c2c12", wide=210)
c.text("No. 16", 130, 20, 14, "italic", "#3c2c12")
c = Cell("rules", 330, 440, "#efe6cf")
c.frame(14, 2, "#6b5a3c")
c.text("HOUSE RULES", 165, 386, 26, "didot", "#33291a", wide=260)
c.rect(60, 372, 270, 374, "#6b5a3c")
for k, line in enumerate(("Chalk your own cue", "No drinks on the cloth", "One foot on the floor", "Loser racks", "Mind the cars")):
    c.text(line, 165, 324 - k * 54, 20, "italic", "#33291a", wide=260)
c = Cell("triangle", 330, 440, "#23473b")                               # a poster: fifteen balls, seen from above
for row in range(5):
    for k in range(row + 1):
        c.disc(165 + (k - row / 2) * 48, 300 - row * 42, 22, (*colours, *colours)[(row * 3 + k * 5) % 15])
        c.disc(159 + (k - row / 2) * 48, 307 - row * 42, 5, "#f7f3e8")
c.disc(165, 374, 22, "#f7f3e8")
c.text("BREAK", 165, 44, 44, "futura", "#efe6cf", wide=250)

photograph("games-print")
