"""Everything in the Supermarket with print on it, on one picture: python3 art/supermarket/make_labels.py

Writes textures/labels.png and labels.json (where each piece lies on it: left, bottom, right, top, as shares). Every name on it is
made up; the shop is "Ledge Mart". Drawn with Pillow at twice the size and brought down, so that small letters stay clean. The lettering
is Fredoka, which is in the repository (art/nursery/textures), and a few open fonts that most Linux systems carry; where one is
missing Fredoka stands in."""
import json
import math
import os
import random
import subprocess

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
SIZE, GAP, S = 2048, 6, 2                                  # the sheet, the space between pieces, and how many times finer each is drawn
FREDOKA = os.path.join(HERE, "..", "nursery", "textures", "Fredoka-SemiBold.ttf")
WANTED = {"round": None, "impact": "Anton", "black": "Archivo Black", "sans": "Fira Sans:bold", "italic": "Fira Sans:bold:italic", "slab": "Bitter:bold", "serif": "Crimson Text:bold:italic", "mono": "DejaVu Sans Mono:bold"}


def find(family):
    if not family:
        return FREDOKA
    try:
        path = subprocess.run(["fc-match", "-f", "%{file}|%{family}", family], capture_output=True, text=True, timeout=10).stdout.split("|")
        return path[0] if path[0] and family.split(":")[0].lower() in path[1].lower() else FREDOKA
    except Exception:
        return FREDOKA


FONTS = {k: find(v) for k, v in WANTED.items()}
cells = []
INK, CREAM, WHITE = "#22252b", "#f7f0dc", "#ffffff"
TEAL, SUN = "#0f7a6c", "#f2c230"                           # Ledge Mart's own colours


def font(kind, high):
    f = ImageFont.truetype(FONTS[kind], max(4, int(high)))
    if "Bitter" in FONTS[kind] or "DM" in FONTS[kind]:
        try:
            f.set_variation_by_name("Bold")
        except Exception:
            pass
    return f


class Cell:
    """One piece of print, `w` by `h` dots on the sheet, drawn from its top left corner."""

    def __init__(self, name, w, h, paper=WHITE):
        self.name, self.w, self.h = name, w, h
        self.im = Image.new("RGB", (w * S, h * S), paper)
        self.d = ImageDraw.Draw(self.im)
        self.pick = random.Random(name)
        cells.append(self)

    def rect(self, x0, y0, x1, y1, colour, round_=0):
        self.d.rounded_rectangle([x0 * S, y0 * S, x1 * S, y1 * S], round_ * S, fill=colour)

    def disc(self, x, y, r, colour, squash=1.0, outline=None, wide=0):
        self.d.ellipse([(x - r) * S, (y - r * squash) * S, (x + r) * S, (y + r * squash) * S], fill=colour, outline=outline, width=int(wide * S))

    def shape(self, points, colour):
        self.d.polygon([(x * S, y * S) for x, y in points], fill=colour)

    def line(self, points, colour, wide):
        self.d.line([(x * S, y * S) for x, y in points], fill=colour, width=max(1, int(wide * S)), joint="curve")

    def burst(self, x, y, r, colour, points=14, deep=.78, turn=0.0):
        self.shape([(x + (r if k % 2 == 0 else r * deep) * math.cos(turn + k * math.pi / points), y + (r if k % 2 == 0 else r * deep) * math.sin(turn + k * math.pi / points)) for k in range(points * 2)], colour)

    def wave(self, y, high, colour, n=3, below=True, phase=0.0):
        top = [(self.w * k / 60, y + high * math.sin(phase + k * n * math.pi / 30)) for k in range(61)]
        self.shape(top + ([(self.w, self.h), (0, self.h)] if below else [(self.w, 0), (0, 0)]), colour)

    def text(self, words, x, y, high, kind="round", colour=INK, wide=None, anchor="mm", turn=0, edge=None, edge_wide=0, lean=0.0):
        """Capitals about `high` tall, centred on (x, y) unless `anchor` says otherwise, squeezed to fit within `wide`."""
        f = font(kind, high * S * 1.38)
        box = f.getbbox(words, anchor="ls")
        tw, th = box[2] - box[0], box[3] - box[1]
        pad = int(edge_wide * S) + 4
        layer = Image.new("RGBA", (tw + 2 * pad, th + 2 * pad), (0, 0, 0, 0))
        ImageDraw.Draw(layer).text((pad - box[0], pad - box[1]), words, font=f, fill=colour, anchor="ls", stroke_width=int(edge_wide * S), stroke_fill=edge or colour)
        if wide and tw > wide * S:
            layer = layer.resize((max(1, int(layer.width * wide * S / tw)), layer.height), Image.LANCZOS)
        if lean:
            layer = layer.transform((layer.width + int(abs(lean) * layer.height), layer.height), Image.AFFINE, (1, lean, -lean * layer.height if lean > 0 else 0, 0, 1, 0), Image.BICUBIC)
        if turn:
            layer = layer.rotate(turn, expand=True, resample=Image.BICUBIC)
        ax = {"l": 0, "m": layer.width / 2, "r": layer.width}[anchor[0]]
        ay = {"t": 0, "m": layer.height / 2, "b": layer.height}[anchor[1]]
        self.im.paste(layer, (int(x * S - ax), int(y * S - ay)), layer)

    def lines(self, x0, y0, x1, rows, gap, colour="#9a9ca0", wide=1.2):
        for k in range(rows):
            self.line([(x0, y0 + k * gap), (x0 + (x1 - x0) * self.pick.uniform(.55, 1), y0 + k * gap)], colour, wide)

    def barcode(self, x, y, w, h, colour=INK):
        self.rect(x - 3, y - 3, x + w + 3, y + h + 3, WHITE)
        at = x
        while at < x + w - 1:
            bar = self.pick.choice((1, 1, 2, 3)) * w / 60
            if self.pick.random() < .55:
                self.rect(at, y, min(x + w, at + bar), y + h, colour)
            at += bar


# ------------------------------------------------------------------ small pictures
def tomato(c, x, y, r):
    c.disc(x, y, r, "#d8322a", .92)
    c.disc(x - r * .3, y - r * .3, r * .28, "#ef6a5c", .8)
    c.burst(x, y - r * .78, r * .36, "#3f8f3a", 5, .35, -math.pi / 2)


def orange(c, x, y, r, colour="#f08a1c"):
    c.disc(x, y, r, colour)
    c.disc(x - r * .3, y - r * .32, r * .26, "#f7b45a", .8)
    c.disc(x + r * .1, y - r * .86, r * .1, "#4d7a2a")


def leaf(c, x, y, long, turn, colour="#3f8f3a"):
    way, side = (math.cos(turn), math.sin(turn)), (-math.sin(turn), math.cos(turn))
    c.shape([(x + way[0] * long * t + side[0] * long * .28 * math.sin(math.pi * t) * s, y + way[1] * long * t + side[1] * long * .28 * math.sin(math.pi * t) * s) for s in (1, -1) for t in ([k / 8 for k in range(9)] if s == 1 else [1 - k / 8 for k in range(9)])], colour)


def bowl(c, x, y, r, dish="#f7f3ea", inside="#fff8e0", bits=()):
    c.disc(x, y, r, dish, .62)
    c.disc(x, y - r * .08, r * .84, inside, .5)
    for k in range(34):
        a, q = c.pick.uniform(0, 2 * math.pi), r * .72 * math.sqrt(c.pick.random())
        bit = c.pick.choice(bits)
        px, py = x + q * math.cos(a), y - r * .1 + q * .52 * math.sin(a)
        if bit[0] == "o":
            c.disc(px, py, r * .12, bit[1], .8, outline=bit[2], wide=r * .05)
            c.disc(px, py, r * .04, inside, .8)
        else:
            c.shape([(px + r * .13 * math.cos(t + a) * (1 + .25 * math.sin(3 * t)), py + r * .1 * math.sin(t + a)) for t in (i * math.pi / 5 for i in range(10))], bit[1])


def fish(c, x, y, long, colour):
    c.shape([(x - long / 2 + long * .78 * t, y - long * .2 * math.sin(math.pi * t) * s) for s in (1, -1) for t in ([k / 10 for k in range(11)] if s == 1 else [1 - k / 10 for k in range(11)])], colour)
    c.shape([(x + long * .22, y), (x + long * .5, y - long * .2), (x + long * .5, y + long * .2)], colour)
    c.disc(x - long * .3, y - long * .03, long * .03, INK)


def snowflake(c, x, y, r, colour, wide=2.2):
    for k in range(6):
        a = k * math.pi / 3
        c.line([(x, y), (x + r * math.cos(a), y + r * math.sin(a))], colour, wide)
        for s in (-1, 1):
            c.line([(x + r * .6 * math.cos(a), y + r * .6 * math.sin(a)), (x + r * .6 * math.cos(a) + r * .3 * math.cos(a + s * .9), y + r * .6 * math.sin(a) + r * .3 * math.sin(a + s * .9))], colour, wide)


def logo(c, x, y, high, light=WHITE, mark=SUN):
    """Ledge Mart: its name, and a little car's wheel for the dot."""
    c.text("Ledge", x - high * .1, y, high, "round", light, anchor="rm")
    c.text("Mart", x + high * .1, y, high, "round", mark, anchor="lm")


# ------------------------------------------------------------------ boxes: the front of each, 192 by 256
def cereal(name, title, sub, paper, band, ink, bits, mark):
    c = Cell(name, 192, 256, paper)
    c.wave(190, 9, band, 2)
    bowl(c, 96, 178, 70, bits=bits)
    c.text(title[0], 96, 44, 34, "black", ink, wide=168, edge=WHITE, edge_wide=3)
    if len(title) > 1:
        c.text(title[1], 96, 88, 34, "black", ink, wide=168, edge=WHITE, edge_wide=3)
    c.burst(152, 128, 27, mark, 12, .8, .2)
    c.text(sub, 152, 128, 11, "impact", WHITE if mark != SUN else INK, wide=40)
    return c


cereal("cereal_hoops", ("HONEY", "HOOPS"), "NEW!", "#f6c22f", "#e8961c", "#b3361c", [("o", "#e2a13b", "#b97722")], "#d8322a")
cereal("cereal_flakes", ("SUNNY", "FLAKES"), "7 VITS", "#2f6fbe", "#1d4f96", "#f6c22f", [("f", "#f0b84a"), ("f", "#e39a2c")], SUN)
cereal("cereal_choco", ("COCO", "POPPETS"), "YUM!", "#7a3f22", "#5a2c15", "#f6c22f", [("f", "#5a2f18"), ("f", "#7d4a26")], "#e8731c")
c = Cell("muesli", 192, 256, "#d9c39a")
c.rect(0, 0, 192, 70, "#2f6b3f")
c.text("OAT & BERRY", 96, 24, 20, "slab", CREAM, wide=170)
c.text("muesli", 96, 50, 16, "serif", "#cfe3b8")
bowl(c, 96, 168, 72, "#f1e6cf", "#efe0bb", [("f", "#c9a15a"), ("f", "#a13a4f"), ("f", "#e3c888"), ("f", "#6b2c4a")])
c.text("no added sugar", 96, 238, 11, "sans", "#5a4a2c")
c = Cell("pasta", 192, 256, "#1f3f7a")
c.rect(26, 92, 166, 214, "#f3dfa0", 14)
for k in range(40):
    x, y, a = c.pick.uniform(40, 152), c.pick.uniform(104, 202), c.pick.uniform(0, math.pi)
    c.line([(x - 11 * math.cos(a), y - 11 * math.sin(a)), (x + 11 * math.cos(a), y + 11 * math.sin(a))], c.pick.choice(("#e8b84a", "#dba63a", "#f0c865")), 5.5)
c.text("PENNE", 96, 40, 34, "serif", CREAM, wide=160)
c.text("di grano duro", 96, 72, 12, "serif", "#f3dfa0")
c.rect(0, 226, 64, 256, "#2f8f4a")
c.rect(64, 226, 128, 256, WHITE)
c.rect(128, 226, 192, 256, "#d8322a")
c = Cell("rice", 192, 256, WHITE)
c.rect(0, 0, 192, 96, "#2f8f4a")
c.text("LONG GRAIN", 96, 34, 22, "black", WHITE, wide=170)
c.text("RICE", 96, 70, 30, "black", SUN, wide=170)
for k in range(90):
    x, y, a = c.pick.uniform(20, 172), c.pick.uniform(116, 236), c.pick.uniform(0, math.pi)
    c.line([(x - 6 * math.cos(a), y - 6 * math.sin(a)), (x + 6 * math.cos(a), y + 6 * math.sin(a))], "#e9e4d2", 3)
c.text("1 kg", 160, 238, 14, "sans", "#2f8f4a")
c = Cell("washing", 192, 256, "#12a5c9")
c.burst(96, 118, 92, "#f6c22f", 18, .7)
c.burst(96, 118, 68, "#f08a1c", 18, .78, .15)
c.text("BRITE", 96, 110, 44, "impact", WHITE, wide=150, edge="#1a3f8a", edge_wide=4, lean=-.18)
c.text("WASHING POWDER", 96, 222, 13, "black", WHITE, wide=176)
c.text("40 washes", 96, 26, 15, "italic", WHITE)
c = Cell("crackers", 192, 256, "#c8322f")
c.rect(14, 14, 178, 96, CREAM, 10)
c.text("CRISPO", 96, 44, 32, "slab", "#c8322f", wide=150)
c.text("cream crackers", 96, 78, 13, "serif", "#7a2a22")
for k, (x, y) in enumerate(((60, 150), (124, 160), (86, 204))):
    c.rect(x - 34, y - 30, x + 34, y + 30, "#e9c88a", 6)
    for i in range(3):
        for j in range(3):
            c.disc(x - 20 + i * 20, y - 18 + j * 18, 2.2, "#b98a4a")
c = Cell("tea", 256, 160, "#b3261e")
c.rect(10, 10, 246, 150, None)
c.d.rounded_rectangle([10 * S, 10 * S, 246 * S, 150 * S], 8 * S, outline="#e7c36a", width=3 * S)
c.text("BREW HOUSE", 128, 52, 28, "slab", "#f3e2b0", wide=210)
c.text("80 tea bags", 128, 92, 14, "serif", "#f3e2b0")
c.disc(128, 124, 14, "#f3e2b0")
leaf(c, 122, 130, 20, -1.0, "#2f6b3f")
c = Cell("biscuits", 256, 160, "#2a4f9a")
c.disc(196, 84, 56, "#d9a55a")
c.disc(196, 84, 48, "#e3b56c")
for k in range(16):
    c.disc(196 + 36 * math.cos(k * math.pi / 8), 84 + 36 * math.sin(k * math.pi / 8), 2.4, "#b98440")
c.text("DIGBY'S", 82, 50, 26, "black", WHITE, wide=130)
c.text("digestives", 82, 86, 17, "serif", "#f6c22f")
c.text("the dunking kind", 82, 122, 10, "sans", "#c9d6f2")
# What goes on any box's side: what is in it, in writing too small to read, and a barcode.
c = Cell("box_side", 96, 256, "#f4f1e8")
c.text("NUTRITION", 48, 20, 10, "sans", INK, wide=80)
c.rect(8, 32, 88, 150, None)
c.d.rectangle([8 * S, 32 * S, 88 * S, 150 * S], outline="#5a5c60", width=S)
for k in range(8):
    c.line([(8, 46 + k * 13), (88, 46 + k * 13)], "#8a8c90", .8)
    c.line([(12, 40 + k * 13), (12 + c.pick.uniform(24, 44), 40 + k * 13)], "#5a5c60", 1.6)
    c.line([(66, 40 + k * 13), (84, 40 + k * 13)], "#5a5c60", 1.6)
c.lines(8, 164, 88, 5, 7)
c.barcode(16, 208, 64, 32)

# ------------------------------------------------------------------ tins: the label that goes round, 384 by 96, and a lid
def tin(name, paper, band, title, sub, ink, picture):
    c = Cell(name, 384, 96, paper)
    c.rect(0, 0, 384, 12, band)
    c.rect(0, 84, 384, 96, band)
    for x in (0, 192):
        picture(c, x + 150, 50)
        c.text(title, x + 66, 36, 17, "black", ink, wide=112)
        c.text(sub, x + 66, 64, 11, "serif", ink, wide=112)
    return c


tin("tin_tomato", "#f3e9d2", "#c8322f", "CHOPPED", "tomatoes", "#a3241c", lambda c, x, y: (tomato(c, x - 8, y + 4, 22), tomato(c, x + 20, y - 4, 16)))
tin("tin_beans", "#16938a", "#0c5f5a", "BAKED BEANS", "in tomato sauce", WHITE, lambda c, x, y: [c.disc(x + 26 * math.cos(k * 1.3) * (k % 3) / 2, y + 16 * math.sin(k * 2.1), 7, "#e8843a", .66) for k in range(9)])
tin("tin_soup", "#d8322a", "#f3e9d2", "TOMATO", "cream soup", WHITE, lambda c, x, y: (c.disc(x, y, 26, "#f3e9d2", .5), c.disc(x, y - 2, 21, "#e2562c", .46), c.line([(x - 8, y - 2), (x, y - 6), (x + 8, y - 2)], "#f7d9b0", 2)))
tin("tin_peach", "#f6c22f", "#e8961c", "PEACH", "slices in juice", "#8a3a12", lambda c, x, y: (c.disc(x, y, 24, "#f7a23c"), c.disc(x + 6, y - 6, 14, "#f9c05c"), leaf(c, x + 6, y - 22, 18, -.4)))
tin("tin_corn", "#2f8f4a", "#f6c22f", "SWEETCORN", "crisp & sweet", WHITE, lambda c, x, y: [c.disc(x - 20 + (k % 6) * 8, y - 14 + (k // 6) * 9, 4.2, "#f6d23f", .9) for k in range(24)])
tin("tin_tuna", "#1f5fae", "#f3e9d2", "TUNA", "chunks in brine", WHITE, lambda c, x, y: fish(c, x, y, 62, "#bcd6ee"))
tin("tin_coconut", "#f3f0e6", "#4a3526", "COCONUT", "milk", "#4a3526", lambda c, x, y: (c.disc(x, y, 24, "#6a4a32"), c.disc(x, y, 18, "#fbf8ee"), leaf(c, x - 30, y - 8, 22, -.6, "#2f8f4a")))
c = Cell("tin_lid", 96, 96, "#9aa0a6")
for r, colour in ((47, "#c5cbd0"), (41, "#aab0b6"), (38, "#d3d8dc"), (26, "#bcc2c8"), (23, "#d9dde0")):
    c.disc(48, 48, r, colour)
c.disc(48, 30, 9, "#8f959b", .62)
c.disc(48, 30, 6, "#c5cbd0", .55)

# ------------------------------------------------------------------ jars and bottles: labels that go part of the way round
def wrap(name, w, h, paper, title, sub, ink, kind="slab", more=None):
    c = Cell(name, w, h, paper)
    if more:
        more(c)
    c.text(title, w / 2, h * .4, h * .26, kind, ink, wide=w * .84)
    c.text(sub, w / 2, h * .74, h * .13, "serif", ink, wide=w * .8)
    return c


wrap("jar_jam", 224, 96, "#fbf3e4", "STRAWBERRY", "extra jam", "#b3261e", more=lambda c: (c.rect(0, 0, 224, 8, "#b3261e"), c.rect(0, 88, 224, 96, "#b3261e"), tomato(c, 22, 50, 0), c.disc(200, 50, 12, "#d8322a", 1.15), leaf(c, 200, 36, 12, -1.2)))
wrap("jar_honey", 224, 96, "#f6c22f", "HONEY", "clear & runny", "#5a3a12", "black", lambda c: [c.shape([(22 + 20 * i + 9 * math.cos(k * math.pi / 3), 78 + (10 if i % 2 else 0) - 60 * (j) + 9 * math.sin(k * math.pi / 3)) for k in range(6)], "#f0b02a") for i in range(10) for j in range(2)])
wrap("jar_pickle", 224, 96, "#2f6b3f", "PICKLE", "sandwich", "#f3e9d2", "slab", lambda c: c.rect(8, 8, 216, 88, "#3d7f4c", 8))
wrap("jar_peanut", 224, 96, "#c8873a", "PEANUT", "crunchy butter", "#fbf3e4", "black", lambda c: c.wave(70, 6, "#a96a26", 4))
wrap("jar_coffee", 224, 96, "#2a1d16", "ROAST", "instant coffee", "#e7c36a", "serif", lambda c: c.d.rounded_rectangle([8 * S, 8 * S, 216 * S, 88 * S], 8 * S, outline="#e7c36a", width=2 * S))
wrap("bottle_cola", 256, 80, "#c8201c", "KOLA", "the fizzy one", WHITE, "impact", lambda c: c.wave(60, 7, "#a31612", 3))
wrap("bottle_lemon", 256, 80, "#f6dc3a", "FIZZ", "cloudy lemonade", "#2f6b3f", "black", lambda c: (orange(c, 30, 40, 20, "#f2e34a"), orange(c, 228, 40, 20, "#f2e34a")))
wrap("bottle_water", 256, 80, "#dff1fa", "GLEN", "still spring water", "#1f5fae", "serif", lambda c: (c.shape([(0, 80), (50, 30), (90, 62), (140, 18), (196, 60), (230, 36), (256, 70), (256, 80)], "#9cc9e6")))
wrap("bottle_ketchup", 192, 112, "#fbf3e4", "KETCHUP", "tomato", "#b3261e", "black", lambda c: (c.rect(0, 0, 192, 10, "#2f8f4a"), tomato(c, 22, 60, 11), tomato(c, 170, 60, 11)))
wrap("bottle_oil", 192, 112, "#e9e2c0", "OLIVE OIL", "extra virgin", "#3a5a22", "serif", lambda c: (leaf(c, 60, 96, 34, -.3, "#5a7f2f"), leaf(c, 132, 96, 34, math.pi + .3, "#5a7f2f"), c.disc(96, 94, 7, "#3a3f1c", 1.3)))
wrap("bottle_washup", 192, 112, "#33b36a", "ZESTY", "washing-up liquid", WHITE, "impact", lambda c: (orange(c, 22, 24, 13, "#f2e34a"), [c.disc(168 + 10 * math.cos(k * 2.2), 26 + 10 * math.sin(k * 1.7), 4 + k % 3 * 2, "#bff0d2") for k in range(6)]))
wrap("bottle_bleach", 192, 112, "#1f5fae", "BLITZ", "thick bleach", WHITE, "impact", lambda c: c.burst(96, 46, 62, "#3f86d9", 16, .72))

# ------------------------------------------------------------------ the dairy cabinet
def carton(name, paper, cap, title, sub, picture=None):
    c = Cell(name, 128, 224, paper)
    c.rect(0, 0, 128, 52, cap)
    c.text(title, 64, 26, 20, "black", WHITE, wide=110)
    c.text(sub, 64, 76, 12, "sans", cap, wide=110)
    if picture:
        picture(c)
    else:                                                   # a cow's patches, and a splash
        for x, y, r in ((30, 130, 20), (92, 118, 15), (70, 168, 22), (104, 186, 11), (20, 196, 12)):
            c.shape([(x + r * (1 + .3 * math.sin(3 * t + x)) * math.cos(t), y + r * .8 * (1 + .25 * math.cos(2 * t + y)) * math.sin(t)) for t in (k * math.pi / 12 for k in range(24))], "#2b2d33")
    c.text("2 pints", 64, 212, 9, "sans", "#5a5c60")
    return c


carton("milk_whole", "#fbfbf7", "#1f5fae", "MILK", "whole")
carton("milk_semi", "#fbfbf7", "#2f8f4a", "MILK", "semi-skimmed")
carton("milk_skim", "#fbfbf7", "#c8322f", "MILK", "skimmed")
carton("juice_orange", "#f7a71c", "#e8731c", "ORANGE", "juice with bits", lambda c: (orange(c, 64, 144, 40), leaf(c, 70, 104, 26, -.5)))
carton("juice_apple", "#b9d857", "#4f8f2a", "APPLE", "pressed juice", lambda c: (orange(c, 64, 148, 38, "#d8322a"), leaf(c, 68, 110, 24, -.7)))
for name, colour, word in (("yog_straw", "#e2567a", "STRAWBERRY"), ("yog_vanilla", "#e9cf7a", "VANILLA"), ("yog_blue", "#5a5fb3", "BLUEBERRY"), ("yog_plain", "#7fc4d9", "NATURAL")):
    c = Cell(name, 96, 96, "#d9dde0")
    c.disc(48, 48, 46, "#f4f4f0")
    c.disc(48, 48, 40, colour)
    c.text("YO!", 48, 38, 19, "black", WHITE)
    c.text(word, 48, 62, 7, "sans", WHITE, wide=64)
c = Cell("butter", 192, 96, "#f3d86a")
c.rect(8, 8, 184, 88, None)
c.d.rounded_rectangle([8 * S, 8 * S, 184 * S, 88 * S], 6 * S, outline="#2f6b3f", width=2 * S)
c.text("MEADOW", 96, 36, 22, "slab", "#2f6b3f", wide=150)
c.text("salted butter", 96, 66, 12, "serif", "#2f6b3f")
c = Cell("cheese", 192, 96, "#f0a52c")
c.shape([(0, 96), (192, 96), (192, 60), (0, 80)], "#d9861c")
c.text("CHEDDAR", 96, 38, 24, "black", WHITE, wide=160)
c.text("mature", 96, 70, 12, "italic", "#5a3a12")
c = Cell("eggs", 224, 112, "#d9c9a8")
c.rect(10, 10, 214, 102, "#fbf3e4", 8)
c.text("6 FREE RANGE", 112, 38, 16, "slab", "#7a5a2c", wide=180)
c.text("EGGS", 112, 72, 26, "slab", "#7a5a2c", wide=180)
for x in (30, 194):
    c.disc(x, 72, 11, "#e3b58a", 1.3)

# ------------------------------------------------------------------ the freezers
c = Cell("pizza", 224, 224, "#1d6b3a")
c.disc(112, 122, 88, "#e0b56a")
c.disc(112, 122, 78, "#c8322f")
c.disc(112, 122, 74, "#f0cf6a")
for k in range(9):
    a, q = k * 2.4, 22 + (k * 17) % 44
    c.disc(112 + q * math.cos(a), 122 + q * math.sin(a), 12, "#b3261e")
for k in range(12):
    leaf(c, 112 + 52 * math.cos(k * 1.7), 122 + 52 * math.sin(k * 1.7), 14, k * 2.0, "#2f8f4a")
c.rect(0, 0, 224, 40, "#f3e9d2")
c.text("PEPPERONI PIZZA", 112, 20, 16, "black", "#b3261e", wide=206)
c = Cell("peas", 160, 208, "#2f9a4f")
c.wave(60, 8, "#237a3d", 2)
c.text("GARDEN", 80, 24, 20, "black", WHITE, wide=140)
c.text("PEAS", 80, 96, 30, "black", "#eaf7c8", wide=140)
for k in range(26):
    c.disc(c.pick.uniform(18, 142), c.pick.uniform(126, 192), 8, c.pick.choice(("#7fd04f", "#6bbf3f", "#93dc62")))
snowflake(c, 136, 24, 13, WHITE)
c = Cell("fishfingers", 224, 128, "#1f5fae")
c.wave(92, 6, "#3f86d9", 3)
for k in range(4):
    c.rect(118 + k * 24, 24, 136 + k * 24, 98, "#e0a23c", 7)
c.text("FISH", 58, 34, 26, "black", WHITE, wide=96)
c.text("FINGERS", 58, 70, 20, "black", SUN, wide=96)
c.text("x 10", 58, 106, 11, "sans", WHITE)
c = Cell("chips", 160, 208, "#d8322a")
c.rect(12, 12, 148, 86, "#f6c22f", 10)
c.text("OVEN", 80, 34, 20, "impact", "#b3261e")
c.text("CHIPS", 80, 64, 24, "impact", "#b3261e")
for k in range(16):
    x, y, a = c.pick.uniform(28, 132), c.pick.uniform(112, 186), c.pick.uniform(-.5, .5)
    c.line([(x - 20 * math.cos(a), y - 20 * math.sin(a)), (x + 20 * math.cos(a), y + 20 * math.sin(a))], c.pick.choice(("#f3cf5a", "#e9bb3f")), 7)
for name, colour, word, swirl in (("ice_vanilla", "#f3e2a8", "VANILLA", "#fff8e0"), ("ice_choc", "#6a3f22", "CHOCOLATE", "#8a5a36"), ("ice_straw", "#e8869c", "STRAWBERRY", "#f4b3c0")):
    c = Cell(name, 128, 128, "#e9edf0")
    c.disc(64, 64, 62, colour)
    for k in range(40):
        t = k / 40 * 4 * math.pi
        c.disc(64 + (6 + 4 * t) * math.cos(t) * .9, 64 + (6 + 4 * t) * math.sin(t) * .9, 5, swirl)
    c.rect(18, 50, 110, 78, WHITE, 10)
    c.text("SCOOPS", 64, 59, 10, "black", INK, wide=80)
    c.text(word, 64, 71, 6.5, "sans", INK, wide=80)
c = Cell("lollies", 224, 128, "#18a7b8")
for k, colour in enumerate(("#f2577a", "#f6c22f", "#7fd04f", "#f08a1c")):
    c.rect(126 + k * 23, 20, 144 + k * 23, 84, colour, 9)
    c.rect(133 + k * 23, 84, 137 + k * 23, 110, "#e9cf9a", 1)
c.text("ICE POPS", 64, 46, 20, "black", WHITE, wide=108)
c.text("6 fruity lollies", 64, 80, 10, "sans", WHITE, wide=108)
c = Cell("freezer_sticker", 96, 96, "#e9f6fb")
c.disc(48, 48, 44, "#1f7fc0")
snowflake(c, 48, 40, 22, WHITE, 2.6)
c.text("-18°C", 48, 74, 11, "sans", WHITE)

# ------------------------------------------------------------------ crisps, sweets, and what stands by the till
for name, colour, word, sub in (("crisps_salted", "#d8322a", "READY", "SALTED"), ("crisps_cheese", "#2f8f4a", "CHEESE", "& ONION"), ("crisps_vinegar", "#1f6fc0", "SALT &", "VINEGAR"), ("crisps_prawn", "#e2567a", "PRAWN", "COCKTAIL")):
    c = Cell(name, 144, 192, colour)
    c.burst(72, 62, 54, WHITE, 16, .86)
    c.text("CRUNCH", 72, 54, 19, "impact", colour, wide=84, lean=-.15)
    c.text("crisps", 72, 78, 11, "serif", colour)
    c.text(word, 72, 136, 15, "black", WHITE, wide=124)
    c.text(sub, 72, 162, 15, "black", WHITE, wide=124)
for name, colour, word, ink in (("bar_choc", "#5a2f8a", "DAIRY DREAM", "#f6c22f"), ("bar_nut", "#c8322f", "NUTTO", WHITE), ("bar_mint", "#1d8f6a", "MINT CRISP", WHITE), ("bar_caramel", "#e8961c", "GOLDIE", "#5a2f12"), ("bar_wafer", "#2a4f9a", "KRACKA", "#f6c22f"), ("bar_fruit", "#e2567a", "CHEWZ", WHITE)):
    c = Cell(name, 160, 56, colour)
    c.text(word, 80, 27, 21, "impact", ink, wide=140, lean=-.12)
c = Cell("gum", 96, 56, "#18a7b8")
c.text("POLAR", 48, 20, 15, "black", WHITE, wide=84)
c.text("gum", 48, 40, 10, "sans", WHITE)
c = Cell("till_screen", 224, 144, "#10202a")
c.rect(0, 0, 224, 24, TEAL)
logo(c, 112, 12, 11)
for k, (item, price) in enumerate((("HONEY HOOPS", "2.40"), ("MILK 2PT", "1.25"), ("TOY CAR", "0.99"), ("ORANGES x4", "1.60"))):
    c.text(item, 12, 40 + k * 17, 9, "mono", "#bfe8d9", anchor="lm")
    c.text(price, 212, 40 + k * 17, 9, "mono", "#bfe8d9", anchor="rm")
c.rect(8, 108, 216, 136, "#1c3a48", 5)
c.text("TOTAL", 18, 122, 12, "sans", WHITE, anchor="lm")
c.text("£6.24", 208, 122, 15, "sans", SUN, anchor="rm")
c = Cell("card_screen", 80, 64, "#12303f")
c.text("INSERT", 40, 22, 10, "sans", "#bfe8d9")
c.text("CARD", 40, 42, 12, "sans", WHITE)
c = Cell("card_keys", 80, 96, "#22252b")
for i in range(3):
    for j in range(4):
        c.rect(8 + i * 23, 8 + j * 22, 26 + i * 23, 24 + j * 22, "#4a4f57" if j < 3 else ("#c8322f", "#f6c22f", "#2f8f4a")[i], 3)
        if j < 3:
            c.text(str(j * 3 + i + 1), 17 + i * 23, 16 + j * 22, 7, "sans", WHITE)
c = Cell("receipt", 96, 256, "#fbfbf6")
logo(c, 48, 16, 9, INK, TEAL)
c.lines(10, 36, 86, 22, 8, "#6a6c70", 1.3)
c.text("TOTAL  £6.24", 48, 220, 9, "mono", INK)
c.barcode(16, 232, 64, 16)
c = Cell("lane_number", 128, 128, TEAL)
c.disc(64, 64, 54, WHITE)
c.text("3", 64, 62, 60, "black", TEAL)
c = Cell("next_customer", 320, 40, "#d8322a")
c.text("NEXT CUSTOMER PLEASE", 160, 20, 14, "black", WHITE, wide=296)
c = Cell("bag", 160, 192, "#f4f1e8")
c.rect(0, 120, 160, 192, TEAL)
c.wave(120, 8, TEAL, 2)
logo(c, 80, 70, 17, TEAL, "#e8961c")
c.text("bag for life", 80, 164, 11, "serif", WHITE)
c = Cell("gumball_sign", 160, 96, "#d8322a")
c.text("SWEETS", 80, 34, 24, "black", WHITE, wide=140)
c.rect(40, 58, 120, 86, SUN, 12)
c.text("20p a go", 80, 72, 12, "black", INK)
c = Cell("charcoal", 192, 256, "#1c1c1f")
c.shape([(96, 60), (136, 130), (118, 124), (126, 172), (96, 196), (66, 172), (74, 124), (56, 130)], "#f08a1c")
c.shape([(96, 100), (116, 146), (106, 142), (110, 174), (96, 186), (82, 174), (86, 142), (76, 146)], "#f6c22f")
c.text("BBQ", 96, 30, 30, "impact", WHITE)
c.text("LUMPWOOD CHARCOAL", 96, 226, 12, "black", "#f08a1c", wide=176)
c = Cell("cola_pack", 320, 208, "#c8201c")
c.wave(150, 12, "#a31612", 2)
c.text("KOLA", 160, 80, 70, "impact", WHITE, wide=270, lean=-.1)
c.text("24 x 330 ml", 160, 180, 16, "sans", WHITE)
c = Cell("water_pack", 320, 208, "#dff1fa")
c.shape([(0, 208), (70, 90), (130, 160), (190, 60), (260, 150), (320, 100), (320, 208)], "#9cc9e6")
c.text("GLEN", 160, 54, 46, "serif", "#1f5fae")
c.text("6 x 2 litre", 160, 188, 14, "sans", "#1f5fae")

# ------------------------------------------------------------------ signs
def sign(name, words, paper=TEAL, ink=WHITE, w=640, h=104, picture=None):
    c = Cell(name, w, h, paper)
    c.rect(0, h - 10, w, h, SUN)
    c.text(words, w / 2 + (h * .3 if picture else 0), h / 2 - 4, h * .42, "round", ink, wide=w * .78)
    if picture:
        picture(c, h * .62, h / 2 - 5)
    return c


sign("sign_frozen", "FROZEN", "#1f6fae", picture=lambda c, x, y: snowflake(c, x, y, 30, WHITE, 4))
sign("sign_dairy", "DAIRY & EGGS", "#2f8f9a", picture=lambda c, x, y: (c.rect(x - 16, y - 22, x + 16, y + 30, WHITE, 4), c.shape([(x - 16, y - 22), (x, y - 38), (x + 16, y - 22)], WHITE), c.rect(x - 16, y - 6, x + 16, y + 8, "#1f5fae")))
sign("sign_fresh", "FRESH FRUIT & VEG", "#3f8f3a", picture=lambda c, x, y: (orange(c, x - 8, y + 6, 22, "#d8322a"), leaf(c, x + 6, y - 20, 26, -.5, "#bfe38a")))
c = Cell("aisle_sign", 320, 144, TEAL)
c.disc(56, 72, 44, WHITE)
c.text("3", 56, 70, 50, "black", TEAL)
for k, word in enumerate(("Cereals", "Tins & Jars", "Pasta & Rice")):
    c.text(word, 116, 36 + k * 36, 17, "round", WHITE, anchor="lm", wide=190)
c = Cell("wet_floor", 176, 288, "#f6c81f")
c.rect(0, 0, 176, 56, INK)
c.text("CAUTION", 88, 28, 26, "impact", "#f6c81f", wide=156)
c.shape([(88, 76), (150, 184), (26, 184)], INK)
c.shape([(88, 96), (132, 174), (44, 174)], "#f6c81f")
c.disc(96, 118, 8, INK)                                    # somebody going over backwards
c.line([(92, 128), (80, 146), (96, 160)], INK, 6)
c.line([(88, 134), (108, 136)], INK, 5)
c.line([(80, 146), (64, 152)], INK, 5)
c.line([(56, 170), (120, 170)], INK, 3)
c.text("WET FLOOR", 88, 216, 24, "impact", INK, wide=156)
c.text("CLEANING IN PROGRESS", 88, 254, 11, "sans", INK, wide=150)
c = Cell("sale_banner", 896, 176, "#d8201c")
for x in (86, 810):
    c.burst(x, 88, 74, SUN, 16, .76, .1)
    c.text("50%", x, 76, 30, "impact", "#d8201c")
    c.text("OFF", x, 112, 18, "impact", "#d8201c")
c.text("MEGA DEALS", 448, 82, 84, "impact", WHITE, wide=560, edge="#8a1410", edge_wide=5, lean=-.12)
c.text("when they're gone, they're gone", 448, 150, 16, "italic", "#ffd9c9")
c = Cell("banana_box", 256, 224, "#c69a5c")               # the lid of a banana box: a slot for each hand, and round holes for the air
c.rect(0, 0, 256, 38, "#2a5f9a")
c.rect(0, 186, 256, 224, "#2a5f9a")
c.text("BANANAS", 128, 88, 44, "impact", "#2a5f9a", wide=200)
for k in range(4):
    c.d.arc([(70 + k * 15) * S, 78 * S, (150 + k * 15) * S, 158 * S], 25, 145, fill="#f2d23a", width=9 * S)
c.text("PREMIUM  ·  KEEP COOL  ·  18 kg", 128, 205, 10, "sans", "#f3e2b0", wide=230)
c.text("THIS WAY UP", 128, 19, 12, "sans", "#f3e2b0")
for x in (14, 242):
    c.d.rounded_rectangle([(x - 7) * S, 88 * S, (x + 7) * S, 136 * S], 7 * S, fill="#3b2a18")
for x, y in ((40, 56), (216, 56), (40, 168), (216, 168)):
    c.disc(x, y, 8, "#3b2a18")
c = Cell("price_board", 192, 192, "#f6c81f")
c.text("ANY", 96, 40, 30, "impact", INK)
c.text("2 for", 96, 88, 34, "impact", "#d8201c")
c.text("£5", 96, 148, 54, "impact", "#d8201c")
# Two stickers on the floor, each round: what is left in the corners of its square is never seen.
c = Cell("floor_fresh", 320, 320, "#3f8f3a")
c.disc(160, 160, 150, WHITE)
c.disc(160, 160, 138, "#3f8f3a")
c.text("FRESH", 160, 112, 50, "black", WHITE, wide=210)
c.text("fruit & veg this way", 160, 160, 17, "round", "#dff2c8", wide=220)
c.shape([(96, 204), (196, 204), (196, 186), (240, 218), (196, 250), (196, 232), (96, 232)], SUN)
orange(c, 78, 218, 15, "#d8322a")
c = Cell("floor_deals", 320, 320, "#d8322a")
c.disc(160, 160, 150, SUN)
c.disc(160, 160, 138, "#d8322a")
c.burst(160, 112, 58, SUN, 12, .8, .1)
c.text("3", 160, 110, 52, "black", "#d8322a")
c.text("MEGA DEALS", 160, 196, 30, "black", WHITE, wide=216)
c.text("in aisle three", 160, 236, 16, "round", "#ffe3d6", wide=170)
c = Cell("mat", 384, 352, "#3a3d42")
for k in range(0, 384, 6):
    c.line([(k, 0), (k, 352)], "#33363b", 1.6)
c.d.rounded_rectangle([14 * S, 14 * S, 370 * S, 338 * S], 10 * S, outline="#22252b", width=10 * S)
c.text("WELCOME", 192, 150, 62, "round", "#8f949b", wide=310)
logo(c, 192, 236, 26, "#8f949b", "#c9a23a")
c = Cell("ironing", 512, 160, "#7fb3c9")
for i in range(18):
    for j in range(6):
        c.disc(14 + i * 29 + (j % 2) * 14.5, 14 + j * 27, 5.5, "#eef7fa")
# The strips along the shelves' edges: a ticket under every product, white with the price in black, a few yellow ones for offers.
for n in range(3):
    c = Cell("tags_" + "abc"[n], 512, 40, "#e9e4d6")
    c.rect(0, 0, 512, 5, "#cfc9ba")
    x = 6
    while x < 500:
        w = c.pick.choice((44, 52, 60))
        offer = c.pick.random() < .22
        c.rect(x, 7, x + w, 36, "#f6c81f" if offer else WHITE, 2)
        c.text("£" + c.pick.choice(("0.85", "1.20", "2.40", "1.75", "0.99", "3.50", "1.10", "2.00")), x + w / 2, 18, 9.5, "sans", "#d8201c" if offer else INK, wide=w - 8)
        c.line([(x + 6, 30), (x + w - 6, 30)], "#8a8c90", 1.2)
        x += w + c.pick.choice((6, 10, 18))
# Chalk on little blackboards, stuck in the fruit.
for name, price in (("apples", "40p each"), ("oranges", "4 for £1.60"), ("bananas", "£1.10 kg"), ("lemons", "35p each"), ("tomatoes", "£2.20 kg"), ("lettuce", "85p"), ("carrots", "65p kg"), ("melons", "£2.50"), ("peppers", "60p each"), ("potatoes", "£1.50 bag")):
    c = Cell("chalk_" + name, 144, 96, "#26292c")
    c.d.rectangle([0, 0, 144 * S - 1, 96 * S - 1], outline="#b98a4a", width=5 * S)
    c.text(name.upper(), 72, 34, 16, "round", "#f4f1e8", wide=120, turn=c.pick.uniform(-3, 3))
    c.text(price, 72, 66, 14, "round", "#f6dc6a", wide=120, turn=c.pick.uniform(-3, 3))
c = Cell("barcode", 128, 64, WHITE)
c.barcode(10, 8, 108, 40)
c.text("5 012345 678900", 64, 56, 6, "mono", INK)
c = Cell("crate_label", 160, 64, "#f4f1e8")
logo(c, 80, 22, 15, TEAL, "#e8961c")
c.text("RETURN TO DEPOT", 80, 48, 9, "sans", INK)
c = Cell("ledge_mart", 512, 112, TEAL)
logo(c, 256, 52, 62)
c = Cell("coin_slot", 64, 64, "#c9ced2")
c.disc(32, 32, 26, "#8f959b")
c.rect(28, 14, 36, 50, INK, 3)

# ------------------------------------------------------------------ all on one sheet
def photograph():
    sheet, where, sky = Image.new("RGB", (SIZE, SIZE), "#808080"), {}, [[GAP, GAP, SIZE - GAP]]
    for c in sorted(cells, key=lambda c: (-c.h, -c.w)):
        best = None
        for i in range(len(sky)):                         # as high up the sheet as it will go
            x, room, y, k = sky[i][0], 0, 0, i
            while room < c.w + GAP and k < len(sky):
                room, y, k = room + sky[k][2], max(y, sky[k][1]), k + 1
            if room >= c.w + GAP and (best is None or (y, x) < best):
                best = (y, x)
        assert best and best[0] + c.h + GAP < SIZE, "the sheet is full at " + c.name
        y, x = best
        laid = []
        for x0, y0, long in sky:
            for a, b in ((x0, min(x0 + long, x)), (max(x0, x + c.w + GAP), x0 + long)):
                if b > a:
                    laid.append([a, y0, b - a])
        sky = sorted([*laid, [x, y + c.h + GAP, c.w + GAP]])
        small = c.im.resize((c.w, c.h), Image.LANCZOS)
        # Its own colours run a little way past its edge, so that nothing of its neighbours shows at a distance.
        edge = small.resize((c.w + GAP, c.h + GAP), Image.BILINEAR)
        sheet.paste(edge, (x - GAP // 2, y - GAP // 2))
        sheet.paste(small, (x, y))
        where[c.name] = [round(v / SIZE, 6) for v in (x + .5, SIZE - (y + c.h) + .5, x + c.w - .5, SIZE - y - .5)]
    sheet.save(os.path.join(OUT, "labels.png"), optimize=True)
    json.dump(where, open(os.path.join(OUT, "labels.json"), "w"), indent=0)
    print("printed", len(cells), "pieces, sheet used down to", round(max(y for _, y, _ in sky) / SIZE, 2), "| fonts:", {k: os.path.basename(v) for k, v in FONTS.items()})


if __name__ == "__main__":
    photograph()
