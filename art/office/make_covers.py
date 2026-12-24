"""Book covers, magazines, comics and open pages, printed on one picture.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/make_covers.py

Writes textures/covers.png and textures/covers.json, and into the .json's "books" the colour of each one's cloth, which its
spine and back take. All of them are made up: no real title, author or publisher."""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printing import OUT, Cell, photograph                                    # noqa: E402

sin, cos, pi = math.sin, math.cos, math.pi
WIDE, TALL = 170, 256
wave = lambda x0, x1, y, high, long, at=0.0, n=30: [(x0 + (x1 - x0) * i / n, y + high * sin((x0 + (x1 - x0) * i / n) / long * 2 * pi + at)) for i in range(n + 1)]
arc = lambda x, y, r, a, b, n=20, flat=1.0: [(x + r * cos(a + (b - a) * i / n), y + r * flat * sin(a + (b - a) * i / n)) for i in range(n + 1)]
ground = lambda line, w=WIDE: [*line, (w + 9, -9), (-9, -9)]
books = {}


# ------------------------------------------------------------------ what is drawn on a cover: c the cover, a and b two inks
def target(c, a, b):
    for k, r in enumerate((58, 46, 34, 22, 10)):
        c.disc(85, 104, r, a if k % 2 == 0 else b)


def hills(c, a, b):
    c.disc(116, 132, 25, a)
    for k, colour in enumerate((b, mixed(b, "#101418", .30), mixed(b, "#101418", .58))):
        c.shape(ground([(x, y + 7 * sin(x * .13 + k)) for x, y in wave(-9, 180, 98 - k * 28, 15, 118 - 17 * k, k * 2.2)]), colour)


def boat(c, a, b):
    c.disc(122, 150, 14, b)
    c.shape([(84, 78), (84, 156), (44, 84)], a)
    c.shape([(89, 78), (89, 146), (120, 84)], mixed(a, b, .5))
    c.shape([(38, 74), (130, 74), (114, 56), (54, 56)], a)
    for k in range(4):
        c.stroke(wave(-9, 180, 48 - k * 13, 3.4, 34, k * 1.6), 2.6, b)


def brackets(c, a, b):
    c.text("{ }", 85, 92, 62, "narrow", a)
    for k, (x, long) in enumerate(((34, 60), (48, 74), (48, 42), (34, 50), (48, 66), (34, 24))):
        c.rect(x, 62 - k * 9, x + long, 66 - k * 9, b if k % 2 else a)


def plan(c, a, b):
    """The plan of a small flat."""
    for box in ((28, 40, 142, 45), (28, 150, 142, 155), (28, 40, 33, 155), (137, 40, 142, 155), (28, 96, 78, 100), (92, 96, 142, 100), (92, 96, 96, 122), (92, 138, 96, 155)):
        c.rect(*box, a)
    c.rect(42, 50, 72, 84, b)
    c.rect(106, 108, 130, 144, b)
    c.disc(114, 70, 14, b)
    c.stroke(arc(78, 100, 14, 0, pi / 2, 8), 1.4, a)


def loaf(c, a, b):
    c.shape([(26, 74), *arc(85, 92, 60, pi * .96, pi * .04, 24, .82), (144, 74), (136, 64), (34, 64)], a)
    for k in range(4):
        x = 52 + k * 22
        c.shape([(x, 98), (x + 8, 124), (x + 14, 122), (x + 7, 96)], b)
    for x, y in ((40, 42), (70, 36), (104, 44), (132, 36), (88, 48)):
        c.disc(x, y, 2.2, a)


def tracks(c, a, b):
    c.disc(85, 166, 24, a)
    c.disc(95, 172, 21, c.cloth)
    c.shape([(79, 142), (91, 142), (146, -9), (24, -9)], b)
    for k in range(9):
        y, t = 134 - 15 * k - k * k * .6, k / 8
        c.rect(85 - 12 - 46 * t, y, 85 + 12 + 46 * t, y + 2.5 + 4 * t, c.cloth)
    for s in (-1, 1):
        c.stroke([(85 + s * 4, 142), (85 + s * 44, -9)], 3, a)


def compass(c, a, b):
    c.disc(85, 104, 56, a, 53)
    c.disc(85, 104, 48, a, 47)
    for k in range(8):
        t, r = k * pi / 4, 46 if k % 2 == 0 else 28
        for s, ink in ((1, a), (-1, b)):
            c.shape([(85, 104), (85 + r * cos(t), 104 + r * sin(t)), (85 + 11 * cos(t + s * pi / 8), 104 + 11 * sin(t + s * pi / 8))], ink)


def lighthouse(c, a, b):
    c.shape([(85, 158), (190, 190), (190, 128)], mixed(c.cloth, a, .35))
    c.shape([(85, 158), (-20, 190), (-20, 128)], mixed(c.cloth, a, .35))
    c.shape([(72, 150), (98, 150), (106, 46), (64, 46)], a)
    for y0, y1 in ((68, 88), (108, 128)):
        s0, s1 = 21 - (y0 - 46) * .077, 21 - (y1 - 46) * .077
        c.shape([(85 - s0, y0), (85 + s0, y0), (85 + s1, y1), (85 - s1, y1)], b)
    c.rect(75, 150, 95, 166, "#f3dc8e")
    c.shape([(71, 166), (99, 166), (85, 180)], b)
    c.shape(ground(wave(-9, 180, 44, 8, 90, 1)), mixed(b, "#101418", .45))


def bars(c, a, b):
    for k, high in enumerate((30, 48, 40, 66, 82, 104)):
        c.rect(26 + k * 20, 44, 40 + k * 20, 44 + high, b if k == 5 else a)
    c.rect(20, 40, 150, 43, a)


def arches(c, a, b):
    for row in range(3):
        for k in range(3):
            x, y, ink = 40 + k * 45, 38 + row * 46, a if (row + k) % 2 else b
            c.shape([(x - 17, y - 14), *arc(x, y + 8, 17, pi, 0, 14), (x + 17, y - 14)], ink)


def fox(c, a, b):
    """On the stairs."""
    for k in range(5):
        c.rect(-9 + k * 38, -9, 190, 24 + k * 20, mixed(c.cloth, "#101418", .12 + .10 * k))
    c.shape([(60, 74), (66, 118), (54, 146), (76, 134), (98, 146), (87, 118), (96, 74)], a)
    c.shape([(76, 134), (68, 118), (76, 108), (85, 118)], b)
    c.shape([(96, 74), (122, 82), (134, 112), (126, 78), (108, 64), (92, 64)], a)
    c.shape([(134, 112), (128, 98), (133, 93), (138, 104)], b)
    for x in (69, 84):
        c.disc(x, 124, 1.8, "#15171a")
    c.disc(76.5, 109, 2, "#15171a")


def swatches(c, a, b):
    inks = ("#c8453a", "#e08a3c", "#e6c24a", "#6f9a5a", "#3e8a8a", "#3a62a0", "#6a4a8a", "#b8577e", "#2a2d33")
    for k, ink in enumerate(inks):
        x, y = 27 + k % 3 * 41, 126 - k // 3 * 45
        c.rect(x, y, x + 34, y + 38, ink)


def grid(c, a, b):
    for k in range(6):
        c.rect(20 + k * 26, 30, 20.8 + k * 26, 168, b)
        c.rect(20, 30 + k * 27.6, 150, 30.8 + k * 27.6, b)
    c.disc(72, 85, 26, a)
    c.rect(98.5, 113, 150, 168, a)


def orchard(c, a, b):
    for x, y, r in ((44, 118, 27), (118, 126, 31), (82, 92, 29)):
        c.rect(x - 3, y - r - 34, x + 3, y, mixed(b, "#3a2a1c", .7))
        c.disc(x, y, r, b)
        for k in range(6):
            t = k * 1.05 + x
            c.disc(x + r * .58 * cos(t), y + r * .58 * sin(t), 4, a)
    c.shape(ground(wave(-9, 180, 40, 4, 120)), mixed(b, "#101418", .35))


def moon(c, a, b):
    c.disc(104, 138, 34, a)
    for x, y, r in ((94, 146, 6), (112, 128, 8), (116, 150, 4)):
        c.disc(x, y, r, mixed(a, c.cloth, .16))
    x = -4
    for k, (wide, high) in enumerate(((30, 44), (22, 66), (34, 38), (26, 58), (38, 46), (34, 30))):
        c.rect(x, -9, x + wide, high, b)
        c.shape([(x - 3, high), (x + wide + 3, high), (x + wide / 2, high + 15)], b)
        for q in range(2):
            c.rect(x + 6 + q * 10, high - 17, x + 11 + q * 10, high - 10, "#f0cf78" if (k + q) % 3 else mixed(b, "#ffffff", .12))
        x += wide


def bubbles(c, a, b):
    for x0, y0, x1, y1, ink, tail in ((24, 108, 112, 160, a, 40), (58, 48, 148, 98, b, 128)):
        c.rect(x0, y0 + 6, x1, y1 - 6, ink)
        c.rect(x0 + 6, y0, x1 - 6, y1, ink)
        for x in (x0 + 6, x1 - 6):
            for y in (y0 + 6, y1 - 6):
                c.disc(x, y, 6, ink)
        c.shape([(tail, y0 + 2), (tail + 16, y0 + 2), (tail + (2 if tail < 80 else 16), y0 - 14)], ink)
        for k in range(3):
            c.disc((x0 + x1) / 2 + (k - 1) * 16, (y0 + y1) / 2, 4, c.cloth)


def monstera(c, a, b):
    leaf = [(85, 34)]
    for k in range(9):
        t = k / 8
        half = 62 * sin(pi * min(1, .10 + .86 * t) ** .85) + 4
        y = 46 + 118 * t
        leaf += [(85 + half, y), (85 + half * .98, y + 7), (85 + half * .36, y + 9.5)]
    right = [p for p in leaf if p[1] < 168]
    c.shape([*right, (85, 172), *[(170 - x, y) for x, y in reversed(right[1:])]], a)
    c.stroke([(85, 20), (85, 166)], 3, b)
    for k in range(7):
        y = 54 + k * 15
        for s in (-1, 1):
            c.stroke([(85, y), (85 + s * 38 * sin(pi * (.2 + .1 * k)), y + 15)], 1.6, b)


def swimmer(c, a, b):
    for k in range(9):
        c.stroke(wave(-9, 180, 28 + k * 16, 4, 48, k * .9), 5, mixed(c.cloth, a, .22 + .05 * k))
    c.disc(104, 112, 11, b)
    c.stroke([(96, 106), (74, 100), (48, 104)], 10, a)
    c.stroke([(112, 104), (126, 122), (142, 118)], 5, a)


def road(c, a, b):
    c.disc(56, 150, 18, a)
    c.shape(ground(wave(-9, 180, 124, 9, 160, 1.2)), b)
    line = [(108, 126), (88, 112), (104, 92), (72, 66), (96, 34), (60, -9)]
    for (x0, y0), (x1, y1) in zip(line, line[1:]):
        w0, w1 = 2 + (126 - y0) * .16, 2 + (126 - y1) * .16
        c.shape([(x0 - w0, y0), (x0 + w0, y0), (x1 + w1, y1), (x1 - w1, y1)], mixed(b, "#101418", .55))
        c.stroke([(x0, y0), ((x0 + x1) / 2, (y0 + y1) / 2)], .6 + w0 * .10, a)


def ampersand(c, a, b):
    c.text("&", 85, 48, 104, "didot", a)


def dovetail(c, a, b):
    c.rect(-9, 40, 190, 96, a)
    c.rect(-9, 104, 190, 160, b)
    for k in range(4):
        x = 20 + k * 44
        c.shape([(x - 9, 95), (x + 9, 95), (x + 15, 130), (x - 15, 130)], a)
    for y in (52, 64, 78, 114 + 28, 152):
        c.stroke(wave(-9, 180, y, 1.6, 70, y), 1, mixed(a if y < 100 else b, "#2a1c10", .35))


def whale(c, a, b):
    c.shape([(22, 100), *arc(74, 98, 52, pi, .12, 22, .58), (138, 112), (150, 138), (158, 118), (150, 100), (128, 88), (92, 72), (52, 72), (30, 82)], a)
    c.shape([(26, 92), (60, 86), (100, 80), (92, 72), (52, 72), (30, 82)], b)
    c.disc(42, 102, 2.6, c.cloth)
    for k in range(3):
        c.stroke(arc(62 + (k - 1) * 9, 142, 9, pi * (.5 if k == 1 else (1 - k / 2)), pi * (.5 if k == 1 else .5), 6), 2.4, a)
    for k in range(3):
        c.stroke(wave(-9, 180, 54 - k * 14, 3, 40, k), 2, b)


def stars(c, a, b):
    spots = ((34, 66), (58, 92), (52, 126), (86, 140), (112, 116), (138, 134), (124, 74))
    for p, q in zip(spots, spots[1:]):
        c.stroke([p, q], 1.2, b)
    for k, (x, y) in enumerate(spots):
        r = 7 if k % 3 else 10
        c.shape([(x + (r if i % 2 == 0 else r * .36) * cos(i * pi / 4), y + (r if i % 2 == 0 else r * .36) * sin(i * pi / 4)) for i in range(8)], a)
    for _ in range(40):
        c.disc(c.pick.uniform(8, 162), c.pick.uniform(8, 168), c.pick.uniform(.5, 1.2), b)


def cogs(c, a, b):
    for x, y, r, n, ink, at in ((66, 118, 34, 12, a, 0), (118, 72, 25, 9, b, .2), (50, 56, 17, 8, b, .1)):
        teeth = []
        for k in range(n):
            t = at + k * 2 * pi / n
            teeth += [((x + q * cos(t + d)), (y + q * sin(t + d))) for q, d in ((r, -.42 * pi / n), (r + 7, -.28 * pi / n), (r + 7, .28 * pi / n), (r, .42 * pi / n))]
        c.shape(teeth, ink)
        c.disc(x, y, r * .62, c.cloth)
        for k in range(4):
            c.stroke([(x, y), (x + r * .7 * cos(k * pi / 2 + at), y + r * .7 * sin(k * pi / 2 + at))], 4, ink)
        c.disc(x, y, 5, ink)


def pan(c, a, b):
    c.stroke([(108, 128), (156, 172)], 11, b)
    c.disc(76, 98, 52, b)
    c.disc(76, 98, 45, mixed(b, "#ffffff", .16))
    for x, y in ((56, 112), (92, 116), (72, 78), (102, 88), (48, 84)):
        c.disc(x, y, 12, a)
        c.disc(x, y, 7.5, mixed(a, "#f6dfa0", .45))
    for k in range(7):
        t = k * .9
        c.disc(76 + 22 * cos(t), 98 + 26 * sin(t), 3.6, "#5f8a4a")


def mushrooms(c, a, b):
    for x, y, s in ((66, 70, 1.15), (118, 58, .82), (34, 50, .6)):
        c.shape([(x - 9 * s, y - 40 * s), (x + 11 * s, y - 40 * s), (x + 8 * s, y + 4), (x - 8 * s, y + 4)], b)
        c.shape([(x - 38 * s, y), *arc(x, y, 38 * s, pi, 0, 20, 1.18), (x + 38 * s, y)], a)
        for q, w in ((-.5, .26), (.1, .62), (.55, .22), (-.12, .22)):
            c.disc(x + 38 * s * q, y + 38 * s * w * 1.1, 4.6 * s, b)
    c.shape(ground(wave(-9, 180, 24, 4, 60)), mixed(a, "#101418", .55))


def city(c, a, b):
    for row, (base, ink, seed) in enumerate(((96, mixed(c.cloth, a, .45), 3), (64, a, 5), (30, b, 7))):
        x = -9
        k = 0
        while x < 175:
            wide, high = 15 + (seed * (k + 3) * 7) % 15, base + (seed * (k + 1) * 13) % 46
            c.rect(x, -9, x + wide, high, ink)
            if row:
                for w in range(int((high - 12) / 11)):
                    if (w + k) % 3:
                        c.rect(x + 4, high - 10 - w * 11, x + wide - 4, high - 6 - w * 11, mixed(ink, c.cloth, .42))
            x, k = x + wide + 1.5, k + 1


def globe(c, a, b):
    c.disc(85, 104, 52, b)
    for dx, dy, s in ((-22, 22, 1.0), (16, 6, 1.2), (-8, -26, .7), (30, 34, .5)):
        c.shape([(85 + dx + s * r * cos(t), 104 + dy + s * r * .8 * sin(t)) for t, r in ((k * .63, 11 + 4.5 * sin(k * 2.7 + dx)) for k in range(10))], a)
    for k in (-1, 0, 1):
        c.stroke([(85 + math.sqrt(max(0, 52 ** 2 - (k * 24) ** 2)) * q / 10, 104 + k * 24) for q in range(-10, 11)], .9, c.cloth)
        c.stroke([(85 + k * 28 * cos(t), 104 + 52 * sin(t)) for t in (q * pi / 16 - pi / 2 for q in range(17))], .9, c.cloth)
    c.disc(85, 104, 55, a, 52)


def bird(c, a, b):
    """Folded from paper."""
    for points, ink in ((((22, 118), (72, 104), (62, 78)), a), (((72, 104), (62, 78), (104, 66)), mixed(a, "#101418", .22)), (((72, 104), (92, 164), (104, 66)), mixed(a, "#ffffff", .35)),
                        (((72, 104), (92, 164), (56, 150)), mixed(a, "#101418", .10)), (((104, 66), (150, 96), (112, 92)), b), (((22, 118), (12, 108), (40, 112)), b)):
        c.shape(points, ink)


def sprout(c, a, b):
    c.shape(ground([(-9, 62), (178, 62)]), b)
    c.stroke([(85, 62), (85, 92), (88, 116)], 4, a)
    for s in (-1, 1):
        c.shape([(87, 112), (87 + s * 22, 122), (87 + s * 44, 146), (87 + s * 22, 146), (87 + s * 6, 134)], a)
    c.disc(85, 40, 9, a)
    c.stroke([(85, 50), (85, 62)], 2.4, a)


def kite(c, a, b):
    c.shape([(104, 168), (138, 128), (92, 84), (70, 134)], a)
    c.shape([(104, 168), (138, 128), (92, 84)], mixed(a, "#101418", .20))
    tail = [(92 - k * 5, 84 - k * 7 + 5 * sin(k * 1.1)) for k in range(12)]
    c.stroke(tail, 1.6, b)
    for k in (3, 6, 9):
        x, y = tail[k]
        c.shape([(x - 8, y + 4), (x + 8, y - 4), (x + 8, y + 4), (x - 8, y - 4)], b)


def bicycle(c, a, b):
    c.disc(85, 104, 54, a, 48)
    c.disc(85, 104, 46, b, 45)
    for k in range(24):
        t = k * pi / 12
        c.stroke([(85 + 7 * cos(t + .7 * (-1) ** k), 104 + 7 * sin(t + .7 * (-1) ** k)), (85 + 48 * cos(t), 104 + 48 * sin(t))], .9, b)
    c.disc(85, 104, 8, a)


def window(c, a, b):
    """One lit window in a dark house."""
    c.shape([(26, -9), (26, 108), (85, 156), (144, 108), (144, -9)], b)
    c.rect(112, 124, 126, 160, b)
    for x in (44, 100):
        for y in (24, 72):
            lit = x == 100 and y == 72
            c.rect(x, y, x + 26, y + 30, a if lit else mixed(b, "#ffffff", .08))
            c.rect(x + 12, y, x + 14, y + 30, b)
            c.rect(x, y + 14, x + 26, y + 16, b)


def scribble(c, a, b):
    c.stroke([(85 + (18 + k * .26) * cos(k * .42) * 1.05, 112 + (16 + k * .22) * sin(k * .42 + .3 * sin(k * .1))) for k in range(150)], 1.5, b)
    c.shape([(118, 38), (128, 30), (156, 66), (146, 74)], a)
    c.shape([(118, 38), (128, 30), (114, 24)], "#e8cfa4")
    c.shape([(117.2, 29.5), (120.5, 26.8), (114, 24)], "#26282d")


def peaks(c, a, b):
    for x, y, s, ink in ((118, 138, 78, mixed(b, c.cloth, .45)), (56, 156, 92, b)):
        c.shape([(x - s, y - s * 1.35), (x, y), (x + s, y - s * 1.35)], ink)
        c.shape([(x - 15, y - 20), (x, y), (x + 15, y - 20), (x + 6, y - 27), (x, y - 19), (x - 7, y - 28)], a)
    c.shape(ground(wave(-9, 180, 44, 5, 80)), mixed(b, "#101418", .5))
    c.stroke([(20 + k * 9, 14 + 7 * sin(k * .8)) for k in range(16)], 2.2, a)


def chessboard(c, a, b):
    for i in range(6):
        for k in range(4):
            if (i + k) % 2:
                c.rect(13 + i * 24, 20 + k * 24, 37 + i * 24, 44 + k * 24, b)
    c.shape([(58, 46), (112, 46), (108, 62), (100, 76), (108, 104), (106, 132), (92, 152), (86, 162), (82, 150), (64, 132), (50, 108), (56, 98), (68, 102), (80, 108), (66, 78), (62, 62)], a)
    c.disc(80, 132, 3, c.cloth)


def bear(c, a, b):
    for s in (-1, 1):
        c.disc(85 + s * 38, 142, 17, a)
        c.disc(85 + s * 38, 142, 9, b)
    c.disc(85, 104, 52, a)
    c.disc(85, 88, 22, b)
    c.disc(85, 96, 7, "#26282d")
    c.stroke([(85, 90), (85, 82)], 2.4, "#26282d")
    c.stroke(arc(85, 88, 9, pi * 1.15, pi * 1.85, 8), 2.4, "#26282d")
    for s in (-1, 1):
        c.disc(85 + s * 20, 118, 4.6, "#26282d")


def bus(c, a, b):
    c.rect(-9, 40, 190, 52, "#4a4e56")
    c.rect(22, 62, 150, 158, a)
    c.rect(22, 104, 150, 109, b)
    for k in range(4):
        c.rect(30 + k * 30, 116, 52 + k * 30, 142, "#cfe3ea")
        if k < 3:
            c.rect(30 + k * 30, 74, 52 + k * 30, 98, "#cfe3ea")
    c.rect(122, 64, 142, 98, b)
    for x in (52, 116):
        c.disc(x, 58, 13, "#26282d")
        c.disc(x, 58, 5.5, b)


def ducks(c, a, b):
    c.shape(ground(wave(-9, 180, 78, 4, 44)), b)
    for x, y, s in ((58, 86, 1.25), (112, 84, .7), (142, 82, .5)):
        c.shape([(x - 30 * s, y + 14 * s), *arc(x, y + 8 * s, 28 * s, pi, 2 * pi, 14, .72), (x + 28 * s, y + 10 * s), (x + 10 * s, y + 12 * s)], a)
        c.disc(x + 17 * s, y + 24 * s, 13 * s, a)
        c.shape([(x + 28 * s, y + 28 * s), (x + 41 * s, y + 23 * s), (x + 28 * s, y + 19 * s)], "#d9743a")
        c.disc(x + 20 * s, y + 27 * s, 2.2 * s, "#26282d")


def blocks(c, a, b):
    for k, (x, y, kind) in enumerate(((20, 126, 0), (65, 126, 1), (110, 126, 2), (20, 81, 2), (65, 81, 0), (110, 81, 1), (20, 36, 1), (65, 36, 2), (110, 36, 0))):
        ink = (a, b, mixed(a, b, .5))[k % 3]
        if kind == 0:
            c.shape([(x, y), *arc(x, y, 40, 0, pi / 2, 12)], ink)
        elif kind == 1:
            c.disc(x + 20, y + 20, 20, ink)
        else:
            c.shape([(x, y), (x + 40, y), (x, y + 40)], ink)


def feather(c, a, b):
    line = [(44 + 78 * t, 36 + 118 * t + 9 * sin(t * 3)) for t in (k / 14 for k in range(15))]
    for k, (x, y) in enumerate(line[3:], 3):
        long = 30 * sin(pi * (k - 2) / 13.4) + 4
        c.shape([(x, y), (x - long, y + 3), (x - long * .8, y + 13), (x + 5, y + 9)], a)
        c.shape([(x, y), (x + long * .7, y - 13), (x + long * .85, y - 3), (x + 5, y + 9)], mixed(a, b, .35))
    c.stroke(line, 2, b)


def envelope(c, a, b):
    c.shape([(26, 58), (144, 58), (144, 138), (26, 138)], a)
    c.stroke([(26, 138), (85, 92), (144, 138)], 2.4, b)
    c.stroke([(26, 58), (72, 102)], 1.6, b)
    c.stroke([(144, 58), (98, 102)], 1.6, b)
    c.disc(85, 94, 9, "#b5483c")


def mixed(one, other, much):
    a, b = ([int(q[i:i + 2], 16) for i in (1, 3, 5)] for q in (one, other))
    return "#" + "".join(f"{round(x + (y - x) * much):02x}" for x, y in zip(a, b))


# Title, author, cloth, lettering, two inks for the picture, font, picture. `|` starts a new line.
BOOKS = (("THE QUIET|HARBOUR", "E. M. ALDER", "#234058", "#f0dfb4", "#f0ead9", "#e0a44a", "serif bold", boat),
         ("LEARN|TO CODE", "Third edition", "#f2efe8", "#22252b", "#d4472f", "#2b6f9f", "sans", brackets),
         ("DEEP FOCUS", "Harriet Vane-Poole", "#e4563a", "#fbf3e2", "#fbf3e2", "#e4563a", "black", target),
         ("SMALL|SPACES", "40 homes under 40 m\u00b2", "#d9d3c6", "#2b2e33", "#2b2e33", "#b98f5c", "futura", plan),
         ("A Year of|Bread", "Nell Forrest", "#f3e6cd", "#5a3622", "#b8743a", "#f0d7a6", "rock", loaf),
         ("NIGHT|TRAINS", "I. SORENSEN", "#1f2436", "#e9b765", "#e9b765", "#3c4666", "futura", tracks),
         ("Tides & Maps", "R. Calloway", "#4d7f86", "#f4ecd8", "#f4ecd8", "#d9a24c", "didot", compass),
         ("THE LAST|LAMP", "Owen Marsh", "#35506e", "#f6efe0", "#f3eee2", "#b8402f", "narrow", lighthouse),
         ("Simple|Accounts", "for small businesses", "#f0c33c", "#24272c", "#24272c", "#c8402e", "sans", bars),
         ("HOW|WALLS STAND", "T. Okafor", "#e9dccb", "#7a3a2c", "#c4674a", "#d9a679", "futura", arches),
         ("The Fox|Upstairs", "Mina Hollis", "#7f9a8c", "#fbf5e6", "#d9702f", "#fbf1de", "serif bold", fox),
         ("COLOUR", "A working guide", "#fbfaf6", "#26282d", "#26282d", "#26282d", "black", swatches),
         ("GRIDS", "Layout for screens and paper", "#d8392b", "#ffffff", "#ffffff", "#ea8076", "sans", grid),
         ("The Orchard|Wall", "Joan Tarrant", "#efe5cb", "#3c4a30", "#c6452f", "#6f8f55", "didot", orchard),
         ("MILL LANE|BY MOONLIGHT", "D. K. Farrow", "#2d3552", "#f3e6bf", "#f3e6bf", "#171b2c", "narrow", moon),
         ("Better|Meetings", "Say less, finish sooner", "#2f8f83", "#ffffff", "#ffffff", "#f3c64a", "round", bubbles),
         ("HOUSEPLANTS", "How not to kill them", "#f1e9da", "#2f4a36", "#3f7350", "#a9c69a", "futura", monstera),
         ("COLD|WATER", "Astrid Lund", "#1f6a80", "#f5efe2", "#d9ecee", "#e3603c", "narrow", swimmer),
         ("The Long|Way Back", "Peter Amory", "#e08b4a", "#3a1f1a", "#fbe6b4", "#7a3b30", "serif bold", road),
         ("LETTERFORMS", "Second edition", "#17191d", "#f3efe5", "#f3efe5", "#f3efe5", "didot", ampersand),
         ("JOINTS", "Woodwork by hand", "#33443a", "#f0e2c4", "#d9b27c", "#a8743f", "rock", dovetail),
         ("Whale Road", "Sigrid Holm", "#cfdcdc", "#1f3346", "#2d4c66", "#8fa9b5", "serif bold", whale),
         ("Counting|Stars", "A pocket sky", "#1a2242", "#f6e7b0", "#f6e7b0", "#7f8fc0", "italic", stars),
         ("THE CLOCK|MENDER", "V. Ashdown", "#6f3b33", "#f0d9a4", "#dcae5c", "#b07a45", "rock", cogs),
         ("Weeknight|Suppers", "One pan, thirty minutes", "#fbf6ea", "#b23a2a", "#d2452f", "#33373d", "marker", pan),
         ("FIELD|MUSHROOMS", "What to pick, what to leave", "#5f6f4a", "#f6ecd2", "#c2492f", "#f6ecd2", "futura", mushrooms),
         ("CITY|SHAPES", "Lena Brandt", "#f0b43c", "#23252b", "#c9552f", "#23252b", "black", city),
         ("POCKET|ATLAS", "Tenth edition", "#8c2f2c", "#f4e3b8", "#d9c08a", "#2f5f7a", "serif bold", globe),
         ("Paper Birds", "Fifty folds", "#f4d9d3", "#6a2f45", "#c94f64", "#e8a24a", "futura", bird),
         ("START|SMALL", "Jo Merrick", "#fbf7ec", "#2f6b46", "#3c8a58", "#c9a87c", "black", sprout),
         ("Red Kite", "Tom Ferris", "#a9c8d8", "#22405a", "#cc3a2c", "#f7f1e2", "rock", kite),
         ("WHEELS", "Building and truing", "#26292e", "#f2f0ea", "#e3a72f", "#b9bdc4", "narrow", bicycle),
         ("THE ONLY|LIGHT ON", "S. J. Crane", "#54657a", "#f8f1dd", "#f6cf5c", "#1c222c", "narrow", window),
         ("Sketch|Every Day", "Ines Carvalho", "#fdfbf4", "#2b2d33", "#e3a72f", "#6d717a", "marker", scribble),
         ("THIRTY|WALKS", "Hills and valleys", "#dfe7df", "#26443c", "#fbf8ef", "#4f7f74", "futura", peaks),
         ("OPENINGS", "Chess for the patient", "#e6dcc6", "#2a2320", "#2a2320", "#b48a5c", "didot", chessboard),
         ("HELLO,|BEAR", "A picture book", "#f2c94f", "#5a3324", "#9a6238", "#f3dcb8", "round", bear),
         ("BIG RED|BUS", "Pip Larkin", "#a8d4d8", "#2a3f52", "#d23f30", "#f4d36a", "round", bus),
         ("Five Little|Ducks Out", "Count along", "#fbf3dc", "#2f6f8c", "#f0bd3a", "#6fb3c8", "round", ducks),
         ("SHAPES|AT WORK", "Notes on design", "#ece7dc", "#23252b", "#cf4a35", "#2f5f8f", "sans", blocks),
         ("Light as|Air", "Poems", "#e9ebe6", "#3c4a58", "#7f98a8", "#3c4a58", "italic", feather),
         ("LETTERS|HOME", "Collected 1961-1974", "#6a7f94", "#faf2df", "#faf2df", "#5a6675", "type", envelope))
for i, (title, by, cloth, ink, a, b, font, picture) in enumerate(BOOKS):
    c = Cell(f"cover{i}", WIDE, TALL, cloth)
    c.cloth = cloth
    picture(c, a, b)
    lines = title.split("|")
    high = {1: 21, 2: 20}[len(lines)]
    for k, line in enumerate(lines):
        c.text(line, 85, 222 - k * 27 - (6 if len(lines) == 1 else 0), high, font, ink, wide=144)
    if len(by) > 16:
        c.text(by, 85, 178 if len(lines) == 2 else 194, 6.5, "futura", ink, wide=140)
    else:
        c.rect(-4, -4, WIDE + 4, 20, cloth)
        c.text(by, 85, 7, 8, "futura", ink, wide=130)
    books[f"cover{i}"] = cloth
    s = Cell(f"back{i}", TALL, 24, cloth)                  # its spine
    s.text(title.replace("|", " "), 20, 7, 11, font, ink, "LEFT", wide=150)
    s.text(by if len(by) <= 16 else "MERIDIAN", TALL - 14, 8.5, 7, "futura", ink, "RIGHT", wide=66)
    s.rect(8, -4, 10.5, 28, a if a != cloth else ink)

# ------------------------------------------------------------------ the big one on top of the pile
c = Cell("atlas", 300, 460, "#3f5f50")
c.cloth = "#3f5f50"
c.frame(14, 2.4, "#e9dcb4")
c.frame(20, 1, "#e9dcb4")
for words, y, high in (("WOODLAND", 388, 30), ("BIRDS", 344, 30)):
    c.text(words, 150, y, high, "didot", "#f3e8c6", wide=236)
c.text("A FIELD GUIDE IN COLOUR", 150, 322, 8.5, "futura", "#e9dcb4")
c.stroke([(40, 116), (96, 128), (160, 122), (262, 150)], 7, "#5a4231")
c.stroke([(196, 132), (226, 108), (238, 92)], 4.5, "#5a4231")
for x, y, t in ((66, 126, 2.2), (92, 134, 1.2), (222, 146, 1.4), (248, 152, .7), (236, 92, -.9), (222, 108, -2.2)):
    c.shape([(x, y), (x + 16 * cos(t - .4), y + 16 * sin(t - .4)), (x + 30 * cos(t), y + 30 * sin(t)), (x + 16 * cos(t + .4), y + 16 * sin(t + .4))], "#86a36a")
c.shape([(178, 152), (206, 138), (240, 96), (222, 100), (196, 118), (172, 136)], "#33475e")                                       # a robin: tail, back, breast
c.shape(arc(152, 186, 48, 0, 2 * pi, 30, .92), "#75604c")
c.shape(arc(141, 180, 37, 0, 2 * pi, 26, .95), "#f0e6d2")
c.shape(arc(137, 204, 32, 0, 2 * pi, 26, .95), "#d8642f")
c.shape(arc(144, 232, 27, 0, 2 * pi, 26, .95), "#75604c")
c.shape(arc(134, 226, 21, 0, 2 * pi, 22, 1), "#d8642f")
c.shape([(117, 236), (117, 226), (98, 229)], "#2f3036")
c.disc(136, 238, 5, "#17181b")
c.disc(134.4, 239.8, 1.5, "#ffffff")
c.shape([(162, 206), (200, 182), (212, 148), (182, 156), (160, 178)], "#5c4a3a")
for x in (140, 156):
    c.stroke([(x, 146), (x + 2, 124)], 3, "#3a2c22")
c.text("M. L. HARCOURT", 150, 38, 11, "futura", "#f3e8c6")
books["atlas"] = "#3f5f50"

# ------------------------------------------------------------------ magazines
def masthead(name, title, paper, ink, words, foot):
    c = Cell(name, 190, 250, paper)
    c.cloth, c.big = paper, 1.4 if name == "mag0" else 1.2                       # they are the biggest covers there are
    c.after = lambda: (c.text(title, 95, 212, 32, "black" if len(title) < 6 else "didot", ink, wide=170), c.text(words[0], 14, 52, 11, "sans", ink, "LEFT", wide=130), c.text(words[1], 14, 37, 7.5, "futura", ink, "LEFT", wide=130),
                       c.text(words[2], 14, 24, 7.5, "futura", ink, "LEFT", wide=130), c.text(foot, 176, 200, 5.5, "din", ink, "RIGHT"),
                       c.rect(150, 12, 180, 32, "#ffffff"), [c.rect(153 + k * 2.6, 15, 154.3 + k * 2.6, 29, "#26282d") for k in range(10)])
    return c


c = masthead("mag0", "PLAN", "#c9b69a", "#33271f", ("Living with less", "Six studios, one room each", "The return of the pin board"), "No. 41")
c.shape(ground([(-9, 96), (200, 96)], 190), "#8f7658")
c.rect(-9, 96, 200, 254, "#b9a78c")
c.rect(20, 108, 26, 178, "#5a4634")
c.shape([(6, 176), (40, 176), (32, 196), (14, 196)], "#e8c87a")
c.shape([(62, 82), (160, 82), (160, 124), (62, 124)], "#a34a35")
c.shape([(56, 74), (72, 74), (72, 132), (56, 132)], "#8f3f2d")
c.shape([(150, 74), (166, 74), (166, 132), (150, 132)], "#8f3f2d")
c.rect(76, 124, 112, 146, "#d9b04a")
c.after()
c = masthead("mag1", "GARAGE", "#e2dfd6", "#1f2226", ("Built, not bought", "A barn find, back on the road", "Sharpening: the last word"), "WINTER")
c.shape(ground([(-9, 92), (200, 92)], 190), "#b8b2a6")
body = [(18, 92), (22, 116), (56, 124), (78, 150), (128, 150), (150, 126), (174, 118), (176, 92)]
c.shape(body, "#1f5a86")
c.shape([(64, 124), (82, 144), (102, 144), (102, 124)], "#cfe0e6")
c.shape([(108, 124), (108, 144), (126, 144), (142, 124)], "#cfe0e6")
c.rect(18, 100, 176, 104, "#f3efe4")
for x in (52, 142):
    c.disc(x, 92, 19, "#1c1d20")
    c.disc(x, 92, 11, "#c6c9ce")
c.after()
c = masthead("mag2", "SLOW", "#dfe3dc", "#2c3a33", ("The morning issue", "Twelve breakfasts worth waking for", "Notes from a lake"), "Vol. 9")
c.disc(95, 124, 54, "#f7f5ee")
c.disc(95, 124, 46, "#eceae1")
c.disc(95, 124, 33, "#5b3a22")
c.disc(95, 124, 30, "#7a4f2c")
c.stroke([(95 + (4 + k * .55) * cos(k * .5), 124 + (4 + k * .55) * sin(k * .5)) for k in range(38)], 2.4, "#d9b88c")
c.stroke(arc(150, 124, 11, -pi * .6, pi * .6, 12), 6, "#f7f5ee")
c.after()
c = masthead("mag3", "SIGNAL", "#25262e", "#f4d35a", ("Make it at home", "A weather station in an evening", "Fourteen fonts for the screen"), "ISSUE 88")
for k in range(9):
    c.stroke(wave(-9, 200, 84 + k * 13, 9 + k * 1.1, 58 + k * 4, k * .55), 2.6, mixed("#e0483a", "#3f8fb0", k / 8))
c.after()
c = masthead("mag4", "WALK", "#7fa8b8", "#fbf8ee", ("High ground", "Boots, tested to bits", "Where the path runs out"), "MAY")
for x, y, s, ink in ((140, 178, 74, "#6d8fa0"), (60, 190, 96, "#4a6b78"), (124, 142, 72, "#33505a")):
    c.shape([(x - s, y - s * 1.3), (x, y), (x + s, y - s * 1.3)], ink)
c.shape([(44, 170), (60, 190), (77, 168), (68, 162), (60, 171), (52, 161)], "#f4f5f1")
c.shape(ground(wave(-9, 200, 78, 6, 90), 190), "#22373a")
c.after()

# ------------------------------------------------------------------ comics
for i, (title, sub, sky, ink, colour) in enumerate((("STAR PATROL", "No. 12  The silent moon", "#2a2f6a", "#ffe14a", "#e2492f"), ("IRON FOX", "No. 3  Rust never sleeps", "#e9b22f", "#22242a", "#a8322a"),
                                                    ("MOON DOG", "No. 7  Off the lead", "#2f8f9a", "#fff6df", "#f0eee6"), ("CAPTAIN TIDE", "No. 21  All hands", "#d8402f", "#ffffff", "#2a5f9a"))):
    c = Cell(f"comic{i}", 170, 256, sky)
    for k in range(18):                                    # a burst
        t = k * pi / 9
        c.shape([(85, 104), (85 + 230 * cos(t), 104 + 230 * sin(t)), (85 + 230 * cos(t + .17), 104 + 230 * sin(t + .17))], mixed(sky, "#ffffff", .16))
    if i == 0:
        c.disc(126, 158, 21, "#d9d3bd")
        c.shape([(60, 40), (78, 130), (88, 152), (98, 130), (112, 40)], colour)
        c.shape([(60, 70), (36, 34), (62, 40)], "#f4efe2")
        c.shape([(110, 70), (136, 34), (110, 40)], "#f4efe2")
        c.disc(88, 104, 11, "#bfe3ee")
        c.shape([(70, 40), (102, 40), (86, 6)], "#ffc23a")
    elif i == 1:
        c.shape([(38, 156), (58, 124), (112, 124), (132, 156), (128, 92), (85, 40), (42, 92)], colour)
        c.shape([(50, 104), (78, 96), (72, 86)], "#ffe9a0")
        c.shape([(120, 104), (92, 96), (98, 86)], "#ffe9a0")
        c.shape([(42, 92), (85, 62), (128, 92), (85, 40)], "#e9e4d8")
        c.disc(85, 46, 6, "#1b1c1f")
    elif i == 2:
        c.disc(85, 96, 62, "#f3dd9a")
        c.shape([(44, 70), (52, 118), (40, 150), (70, 132), (104, 132), (132, 150), (120, 116), (126, 70), (85, 48)], colour)
        c.shape([(40, 150), (52, 118), (66, 132)], "#4a4e56")
        c.shape([(104, 132), (120, 116), (126, 70), (108, 84), (98, 110)], "#4a4e56")
        c.disc(72, 104, 5, "#1b1c1f")
        c.disc(100, 104, 5, "#fbfaf4")
        c.disc(100, 104, 3, "#1b1c1f")
        c.disc(86, 82, 8, "#1b1c1f")
    else:
        c.shape(ground(wave(-9, 180, 66, 8, 50)), "#1f4a7a")
        c.shape([(50, 60), (60, 118), (110, 118), (120, 60)], colour)
        c.disc(85, 138, 21, "#e8b890")
        c.shape([(60, 146), (110, 146), (106, 166), (64, 166)], "#f7f4ea")
        c.rect(58, 143, 112, 149, "#22242a")
        c.shape([(68, 128), (102, 128), (96, 106), (85, 100), (74, 106)], "#efece2")
        c.disc(85, 92, 9, "#ffd24a")
    c.rect(-4, 194, 174, 260, mixed(sky, "#101218", .25) if i != 1 else "#d8402f")
    c.text(title, 85, 214, 25, "narrow", ink if i != 1 else "#fff3cf", wide=152)
    c.text(sub, 85, 200, 7.5, "sans", "#ffffff", wide=150)
    c.rect(8, 10, 34, 34, "#ffffff")
    c.text(("12", "3", "7", "21")[i], 21, 17, 10, "sans", "#22242a")

# ------------------------------------------------------------------ open pages, and what lies about
WORDS = ("the path went down between the walls and out on to the shore where the tide had left its line of weed and rope and she stood there a while with her "
         "hands in her pockets listening to the boats knock against each other it was colder than it had looked from the window nobody had lit the lamp yet").split()


def lines(c, x, top, wide, n, high=4.6, start=0, ink="#3a3732", gap=1.95):
    k = start
    for i in range(n):
        words = ""
        while len(words) * high * .72 < wide * (.5 if i == n - 1 else .94):
            words += (" " if words else "") + WORDS[k % len(WORDS)]
            k += 1
        c.text(words, x, top - i * high * gap, high, "sans", ink, "LEFT", wide)


for i in range(2):                                         # two pages: a story, and a book with pictures in it
    for side in "LR":
        c = Cell(f"page{i}{side}", 150, 216, "#f5eedd")
        for k in range(8):                                 # darker towards the fold
            x = k * 2.4 if side == "R" else 150 - (k + 1) * 2.4
            c.rect(x - (4 if side == "R" and not k else 0), -4, x + 2.4 + (4 if side == "L" and not k else 0), 220, mixed("#cdbfa3", "#f5eedd", (k + .5) / 8))
        if i == 0:
            if side == "R":
                c.text("SEVEN", 78, 178, 8, "futura", "#3a3732")
                lines(c, 22, 154, 112, 14, start=9)
            else:
                lines(c, 16, 194, 112, 19)
        elif side == "L":
            c.rect(14, 96, 128, 200, "#bcd0cf")
            for x, y, s, ink in ((92, 178, 62, "#6f9092"), (46, 164, 52, "#4b6c70")):
                c.shape([(max(14, x - s), 96), (x, y), (min(128, x + s), 96)], ink)
            lines(c, 14, 82, 112, 7, start=30)
        else:
            c.text("The high road", 22, 188, 9, "serif bold", "#8c3f34", "LEFT")
            lines(c, 22, 172, 110, 9, start=14)
            c.rect(22, 18, 134, 84, "#d9c49a")
            c.stroke([(28 + k * 7, 34 + 17 * sin(k * .55) + k) for k in range(15)], 2.4, "#a8432f")
            for x, y in ((28, 34), (77, 38), (126, 50)):
                c.disc(x, y, 3.6, "#33475c")
        c.text(str(40 + i * 72 + (side == "R")), 75, 8, 5, "serif bold", "#6d675c")

c = Cell("marbled", 170, 216, "#1f2024")                   # an exercise book
for _ in range(420):
    x, y, r, t = c.pick.uniform(0, 170), c.pick.uniform(0, 216), c.pick.uniform(1.2, 3.8), c.pick.uniform(0, 6.3)
    c.shape([(x + r * (1 + .7 * sin(k * 2.3 + t)) * cos(k * 1.05), y + r * (1 + .7 * sin(k * 2.3 + t)) * sin(k * 1.05)) for k in range(6)], "#e9e6dd")
c.rect(36, 108, 140, 172, "#f6f3ea")
c.frame(-4, 0, "#1f2024")
c.text("Composition", 88, 150, 11, "serif bold", "#22242a", wide=90)
for y in (134, 120):
    c.rect(46, y, 130, y + 1.2, "#8a8f98")
c.written(("Physics",), 137, 10, "#27406e", 52)
c = Cell("cards", 124, 176, "#fbfaf5")                     # the ace of spades
c.text("A", 16, 146, 17, "serif bold", "#1b1c20")
c.text("A", 108, 30, 17, "serif bold", "#1b1c20", turn=pi)
c.shape([(62, 128), (88, 98), (92, 84), (84, 74), (70, 76), (64, 84), (70, 54), (54, 54), (60, 84), (54, 76), (40, 74), (32, 84), (36, 98)], "#1b1c20")
c = Cell("cardback", 124, 176, "#fbfaf5")
c.rect(8, 8, 116, 168, "#a5332c")
for i in range(8):
    for k in range(12):
        c.shape([(18 + i * 12.6 + dx, 18 + k * 12.8 + dy) for dx, dy in ((0, 4), (4, 0), (0, -4), (-4, 0))], "#f1d9cf")
c = Cell("passport", 120, 170, "#5a2230")
c.text("PASSPORT", 60, 134, 10.5, "serif bold", "#d9b86a")
c.disc(60, 88, 24, "#d9b86a", 21.5)
c.shape([(60 + (16 if k % 2 == 0 else 6.5) * cos(k * pi / 8), 88 + (16 if k % 2 == 0 else 6.5) * sin(k * pi / 8)) for k in range(16)], "#d9b86a")
c.rect(48, 24, 72, 38, "#d9b86a")
c.disc(60, 31, 4.6, "#5a2230")
c = Cell("map", 230, 150, "#eef0df")
c.shape([(-9, -9), (70, -9), (52, 40), (74, 84), (38, 120), (46, 160), (-9, 160)], "#a9cbd8")
c.shape(arc(170, 96, 34, 0, 2 * pi, 18, .8), "#cfe0ae")
for k in range(5):
    c.stroke(arc(168, 96, 8 + k * 6, 0, 2 * pi, 20, .72), .8, "#b98f62")
c.stroke([(58, 20), (96, 46), (128, 40), (160, 62), (239, 54)], 4, "#d9913a")
c.stroke([(96, 46), (104, 92), (90, 160)], 2.6, "#c9493a")
c.stroke([(74, 84), (120, 104), (140, 160)], 1.8, "#4f8fb8")
for k in range(5):
    c.rect(k * 57.5 - .5, -4, k * 57.5 + .5, 154, "#c9ccb8")
c.rect(-4, 74.5, 234, 75.5, "#c9ccb8")
for x, y, words in ((112, 28, "Alderby"), (176, 42, "Fernhill"), (118, 112, "Millbrook")):
    c.disc(x - 8, y + 12, 2.6, "#26282d")
    c.text(words, x + 6, y, 7, "sans", "#26282d")
for i, (one, two, ink) in enumerate((("MIX", "side A", "#d8502f"), ("ROAD", "songs", "#2f6f8c"), ("DEMO", "do not tape over!", "#3a3c42"))):
    c = Cell(f"tape{i}", 170, 62, "#f2ecdc")
    c.rect(-4, 40, 174, 66, ink)
    c.text(one, 12, 46, 10, "black", "#f6f1e4", "LEFT")
    c.written((two,), 16, 13, "#2c3550", 14, "hand")
for i, (sky, land, thing) in enumerate((("#9cc4d6", "#d9c58c", "#c9533c"), ("#e9a968", "#3a4a58", "#f6dc9a"), ("#c9d6c0", "#4f7a4a", "#f2efe4"))):
    c = Cell(f"photo{i}", 110, 132, "#f6f4ec")             # instant photographs
    c.rect(9, 30, 101, 122, sky)
    c.shape([(9, 30), (101, 30), (101, 58), *[(101 - k * 9.2, 58 + 7 * sin(k * .9 + i)) for k in range(11)]], land)
    if i == 0:
        c.shape([(52, 58), (52, 104), (80, 62)], thing)
        c.shape([(38, 56), (84, 56), (76, 47), (46, 47)], "#f4efe2")
    elif i == 1:
        c.disc(56, 80, 13, thing)
    else:
        c.rect(42, 54, 72, 78, thing)
        c.shape([(37, 78), (77, 78), (57, 96)], "#a8432f")
c = Cell("crisps", 260, 180, "#c2342c")                    # a packet, foil at both ends
for k in range(9):
    c.shape([(-9 + k * 34, -9), (4 + k * 34, -9), (40 + k * 34, 189), (27 + k * 34, 189)], "#ab2a25")
for x in (-9, 246):
    c.rect(x, -9, x + 23, 189, "#d9dce0")
    for k in range(5):
        c.rect(x + 1 + k * 4, -9, x + 2.4 + k * 4, 189, "#a9adb3")
c.shape(arc(130, 104, 84, 0, 2 * pi, 40, .62), "#f7edd2")
c.shape(arc(130, 104, 78, 0, 2 * pi, 40, .60), "#f2bd35")
c.text("CRISPS", 130, 90, 31, "black", "#a8241f", wide=132)
c.text("SEA SALT", 130, 74, 10, "sans", "#5a2418")
for x, y, r, t in ((66, 28, 17, .3), (96, 20, 15, 1.2), (184, 24, 17, 2.4), (212, 38, 13, .8)):
    c.shape([(x + r * cos(k * pi / 9) * cos(t) - r * .68 * sin(k * pi / 9) * sin(t), y + r * cos(k * pi / 9) * sin(t) + r * .68 * sin(k * pi / 9) * cos(t)) for k in range(18)], "#f0c552")
    c.disc(x + 2, y + 2, r * .34, "#e0ad3c")
c = Cell("disc", 100, 100, "#e8b04a")                      # the label of a record
c.disc(50, 50, 48, "#c4452f")
c.disc(50, 50, 48, "#f6dc9a", 44)
c.shape(ground(wave(4, 96, 38, 5, 50), 100)[:-2] + [(88, 20), (66, 7), (50, 4), (34, 7), (12, 20)], "#e87a3a")
c.text("SUNDAY", 50, 72, 11, "futura", "#f6dc9a", wide=60)
c.text("DRIVERS", 50, 59, 11, "futura", "#f6dc9a", wide=66)
c.text("33", 82, 45, 8, "sans", "#f6dc9a")

photograph("covers")
path = os.path.join(OUT, "covers.json")
json.dump({"where": json.load(open(path)), "books": books}, open(path, "w"), indent=0)
