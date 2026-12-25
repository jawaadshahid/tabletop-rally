"""The boards that are big enough to drive on, on one picture: the property game, the boards that make the stairs and the ramp down to
the television, the air hockey table and the property game's lid.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/games/make_boards.py

Writes textures/games-boards.png and .json. Every game, place and name on them is made up."""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "office"))
import printing                                                         # noqa: E402
from printing import Cell, photograph                                   # noqa: E402

printing.OUT = os.path.join(HERE, "textures")
INK, PAPER, LEAF, GOLD = "#22332d", "#efe8d2", "#a9cbb0", "#d2a24a"


# ------------------------------------------------------------------ the property game: Haven Row
# The road runs round its outer ring, so that is where the squares are. In print the way round is clockwise from the top right.
W, H, RING = 1000, 970, 182
c = Cell("haven", W, H, "#bcd8bd")
c.rect(RING, RING, W - RING, H - RING, "#9cc4a6")
c.rect(RING + 10, RING + 10, W - RING - 10, H - RING - 10, "#aed0b4")


def turned(side):
    """A square's own space, x along its edge and y in from the board's rim, on the sheet. Sides: 0 bottom, 1 right, 2 top, 3 left."""
    return {0: (lambda x, y: (x, y), 0), 1: (lambda x, y: (W - y, x), math.pi / 2), 2: (lambda x, y: (W - x, H - y), math.pi), 3: (lambda x, y: (y, H - x), -math.pi / 2)}[side]


def tile(side, k, colour, name, price, icon=None):
    at, turn = turned(side)
    long = (W if side % 2 == 0 else H) - 2 * RING
    a, b = RING + k * long / 5, RING + (k + 1) * long / 5
    m = (a + b) / 2
    quad = lambda x0, y0, x1, y1, col: c.shape([at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], col)
    quad(a, 0, b, RING, INK)
    quad(a + 1.5, 4, b - 1.5, RING - 1.5, PAPER)
    if colour:
        quad(a + 1.5, RING - 42, b - 1.5, RING - 1.5, colour)
        quad(a + 1.5, RING - 45, b - 1.5, RING - 42, INK)
    for j, word in enumerate(name.split("|")):
        c.text(word, *at(m, 108 - j * 19), 12, "futura", INK, wide=b - a - 14, turn=turn)
    if price:
        c.text(price, *at(m, 20), 11, "serif", INK, wide=b - a - 20, turn=turn)
    if icon == "dip":
        c.shape([at(m + 30 * math.cos(t * math.pi / 3), 84 + 30 * math.sin(t * math.pi / 3)) for t in range(6)], "#3b7fa6")
        c.text("?", *at(m, 68), 32, "serif bold", PAPER, turn=turn)
    if icon == "tram":
        quad(m - 34, 50, m + 34, 84, "#c8372d")
        for e in (-24, -4, 16):
            quad(m + e, 64, m + e + 12, 78, PAPER)
        for e in (-20, 20):
            c.shape([at(m + e + 8 * math.cos(t * math.pi / 8), 48 + 8 * math.sin(t * math.pi / 8)) for t in range(16)], INK)
    if icon == "water":
        for j in range(3):
            c.stroke([at(m - 36 + t * 9, 46 + j * 14 + 4 * math.sin(t * 1.6)) for t in range(9)], 4, "#3b7fa6")


RUST, SKY, PLUM, SUN, MOSS = "#c8623a", "#5b9ec4", "#7b4b86", "#e6b93c", "#5d8a4a"
tile(1, 4, RUST, "LANTERN|LANE", "60 crowns")
tile(1, 3, RUST, "COPPER|QUAY", "70 crowns")
tile(1, 2, None, "TRAM STOP", "100 crowns", "tram")
tile(1, 1, SKY, "MILL|RACE", "110 crowns")
tile(1, 0, SKY, "FOX|HOLLOW", "120 crowns")
tile(0, 4, PLUM, "TANNERS|ROW", "140 crowns")
tile(0, 3, None, "RESERVOIR", "150 crowns", "water")
tile(0, 2, PLUM, "ORCHARD|END", "160 crowns")
tile(0, 1, SUN, "BELL|YARD", "180 crowns")
tile(0, 0, SUN, "HARBOUR|STEPS", "190 crowns")
tile(3, 4, SUN, "CLOCK|HILL", "200 crowns")
tile(3, 3, MOSS, "KILN|STREET", "220 crowns")
tile(3, 2, None, "LUCKY DIP", "", "dip")
tile(3, 1, MOSS, "WEAVERS|WALK", "240 crowns")
tile(3, 0, MOSS, "NORTH|PIER", "260 crowns")
tile(2, 4, None, "TRAM STOP", "100 crowns", "tram")
tile(2, 3, RUST, "LARCH|AVENUE", "280 crowns")
tile(2, 2, PLUM, "THE|CRESCENT", "300 crowns")
tile(2, 1, SKY, "OLD|MINT", "350 crowns")
tile(2, 0, None, "REPAIRS", "pay 50")
for x, y, turn, colour, lines in ((W - RING / 2, H - RING / 2, math.pi / 4, "#c8372d", ("START", "take 100")), (W - RING / 2, RING / 2, math.pi / 4, "#3d4650", ("LOCK-UP", "miss a turn")),
                                  (RING / 2, RING / 2, math.pi / 4, "#c98a2e", ("MARKET", "sell a house")), (RING / 2, H - RING / 2, math.pi / 4, "#3b7f6a", ("DAY OFF", "rest a while"))):
    half = RING / 2 - 2
    c.rect(x - RING / 2, y - RING / 2, x + RING / 2, y + RING / 2, INK)
    c.rect(x - half, y - half, x + half, y + half, PAPER)
    c.disc(x, y, 74, colour)
    c.disc(x, y, 66, PAPER, 63)
    up = (-math.sin(turn), math.cos(turn))
    c.text(lines[0], x + up[0] * 2, y + up[1] * 2, 21, "futura", PAPER, wide=116, turn=turn)
    c.text(lines[1], x - up[0] * 25, y - up[1] * 25, 12, "italic", PAPER, wide=92, turn=turn)
c.frame(0, 4, INK)
c.text("HAVEN ROW", W / 2, 215, 32, "didot", INK, wide=320)

# ------------------------------------------------------------------ boards that make the stairs
c = Cell("board race", 640, 342, "#5f9a58")                             # a winding road of coloured stones, over hills
pick = random.Random(4)
for k in range(24):
    c.disc(pick.uniform(0, 640), pick.uniform(0, 342), pick.uniform(24, 62), pick.choice(("#6aa862", "#568f51", "#74b069")))
c.stroke([(t * 20, 210 + 44 * math.sin(t * .31) + 26 * math.sin(t * .13)) for t in range(34)], 24, "#6fb6cf")
line = [(38 + t * 5.7, 171 + 112 * math.sin(t * .118)) for t in range(100)]
c.stroke(line, 52, "#f1e4c2")
for k, (x, y) in enumerate(line[::4]):
    c.disc(x, y, 19, INK)
    c.disc(x, y, 17, ("#d8432f", "#f0b92f", "#3a78b8", "#f3efe2", "#7b4b86")[k % 5])
for _ in range(20):
    x, y = pick.uniform(20, 620), pick.uniform(20, 322)
    if min(math.hypot(x - a, y - b) for a, b in line) > 46:
        c.shape([(x - 11, y - 12), (x + 11, y - 12), (x, y + 18)], "#2f5b3a")
c.frame(0, 9, "#f1e4c2")

c = Cell("board stars", 640, 342, "#141c38")                            # a map of the stars, in hexagons
for i in range(15):
    for j in range(8):
        x, y, r = i * 46, j * 53 + (i % 2) * 26.5, 28
        c.shape([(x + r * math.cos(t * math.pi / 3), y + r * math.sin(t * math.pi / 3)) for t in range(6)], ("#1b2750", "#223163", "#182145")[(i * 5 + j * 3) % 3])
for k in range(130):
    c.disc(pick.uniform(0, 640), pick.uniform(0, 342), pick.uniform(.8, 2.4), pick.choice(("#e8ecff", "#ffe6b8", "#a9c1ff")))
for x, y, r, colour, band in ((110, 230, 46, "#e07a45", "#f2b277"), (330, 108, 60, "#3f8fa8", "#8fd0d6"), (540, 236, 38, "#b9a2dc", "#e6dbf5")):
    c.disc(x, y, r, colour)
    for j in (-.45, .1, .5):
        half = r * math.sqrt(1 - j * j) * .98
        c.rect(x - half, y + j * r - 4, x + half, y + j * r + 4, band)
c.stroke([(110, 230), (330, 108), (540, 236)], 3, "#f2c14e")
c.frame(0, 9, "#f2c14e")

c = Cell("board ropes", 640, 342, PAPER)                                # numbered squares, with ropes down and ladders up
for i in range(10):
    for j in range(5):
        x, y = 10 + i * 62, 10 + j * 64.4
        c.rect(x + 1, y + 1, x + 61, y + 63, ("#e98f5d", "#f3d382", "#8fc0b0", "#f1e9d3", "#d8737a")[(i + 2 * j) % 5])
        c.text(str(j * 10 + (i if j % 2 == 0 else 9 - i) + 1), x + 16, y + 44, 11, "futura", INK)
for (x0, y0), (x1, y1) in (((70, 40), (150, 230)), ((330, 60), (290, 300)), ((520, 30), (590, 190))):
    long = math.hypot(x1 - x0, y1 - y0)
    dx, dy = -(y1 - y0) / long * 11, (x1 - x0) / long * 11
    for e in (-1, 1):
        c.stroke([(x0 + e * dx, y0 + e * dy), (x1 + e * dx, y1 + e * dy)], 5, "#7a4a26")
    for k in range(1, int(long / 24)):
        t = k * 24 / long
        c.stroke([(x0 + (x1 - x0) * t - dx, y0 + (y1 - y0) * t - dy), (x0 + (x1 - x0) * t + dx, y0 + (y1 - y0) * t + dy)], 4, "#7a4a26")
for x0, y0, x1, y1, colour in ((220, 310, 190, 60, "#2f7d5b"), (450, 300, 400, 70, "#3a5fa8")):
    c.stroke([(x0 + (x1 - x0) * t / 24 + 24 * math.sin(t * .7), y0 + (y1 - y0) * t / 24) for t in range(25)], 11, colour)
c.frame(0, 8, "#7a2433")

c = Cell("board points", 700, 266, "#3a2417")                           # long points, light and dark: an old race game's board
c.rect(12, 12, 688, 254, "#c79a62")
for i in range(12):
    x0 = 16 + i * 55.6 + (4 if i > 5 else 0)
    for low in (0, 1):
        colour = ("#6d2a1f", "#efdcb4")[(i + low) % 2]
        c.shape([(x0, 12), (x0 + 53, 12), (x0 + 26.5, 118)] if low else [(x0, 254), (x0 + 53, 254), (x0 + 26.5, 148)], colour)
c.rect(343, 12, 357, 254, "#3a2417")

# ------------------------------------------------------------------ air hockey
c = Cell("hockey", 770, 420, "#eef4f6")
for i in range(1, 38):
    for j in range(1, 21):
        c.shape([(i * 20 + 5 + 1.7 * math.cos(t), j * 20 + 1.7 * math.sin(t)) for t in (k * math.pi / 3 for k in range(6))], "#9fb2bc")
for x in (385,):
    c.rect(x - 5, 0, x + 5, 420, "#d23b32")
for x in (150, 620):
    c.rect(x - 4, 0, x + 4, 420, "#2f64ad")
c.disc(385, 210, 80, "#2f64ad", 74)
c.disc(385, 210, 13, "#d23b32")
for x in (0, 770):
    c.disc(x, 210, 100, "#d23b32", 94)
for x in (150, 620):
    for y in (88, 332):
        c.disc(x, y, 34, "#d23b32", 30)
        c.disc(x, y, 7, "#d23b32")

# ------------------------------------------------------------------ the lid of the property game's box
c = Cell("haven lid", 470, 420, "#1f4d46")
c.disc(235, 150, 128, "#f0c869")
for k in range(9):
    x, tall = 30 + k * 47, 74 + (k * 37) % 62
    wall = ("#efe3c6", "#c8623a", "#8fb6c4", "#d9a14a", "#e8d9b8")[k % 5]
    c.rect(x, 62, x + 42, 62 + tall, wall)
    c.shape([(x - 4, 62 + tall), (x + 46, 62 + tall), (x + 21, 92 + tall)], ("#7a2f24", "#3a4650")[k % 2])
    for j in range(2):
        for i in range(2):
            c.rect(x + 7 + i * 17, 74 + j * 26, x + 18 + i * 17, 90 + j * 26, "#2b3b46")
c.rect(0, 44, 470, 62, "#12302b")
c.text("HAVEN ROW", 235, 336, 46, "didot", "#f6eccd", wide=400)
c.text("build a street, one house at a time", 235, 18, 14, "italic", "#f6eccd", wide=390)
c.frame(10, 3, GOLD)

photograph("games-boards")
