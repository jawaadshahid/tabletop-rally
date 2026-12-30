"""Weaves the living room's rug: python3 art/living/make_rug.py writes art/living/textures/carpet.png.
A hand-knotted rug of the Heriz kind, drawn knot by knot: a madder field with a stepped medallion and corner pieces, a navy main
border of rosettes on a vine between two guard stripes, and the uneven dye (abrash) that such rugs have. One knot is 4 mm; the rug
is 4.6 m by 3.26 m in the layout (build-living.mjs), so 1150 knots by 815."""
import os
import sys

import numpy as np
from PIL import Image

W, H = 1150, 815
RED, NAVY, IVORY, GOLD, BLUE, SAGE, ROSE, BROWN = [np.array(c, float) for c in ((138, 50, 43), (34, 44, 66), (220, 205, 176), (190, 142, 62), (92, 120, 140), (118, 132, 102), (186, 108, 92), (92, 50, 40))]
rng = np.random.default_rng(7)
y, x = np.mgrid[0:H, 0:W]
u, v = np.abs(x - (W - 1) / 2), np.abs(y - (H - 1) / 2)                  # every quarter is the same
A, B = W / 2, H / 2
d = np.minimum(A - u, B - v)                                              # knots in from the edge
out = np.zeros((H, W, 3))
out[:] = RED


def paint(mask, colour):
    out[mask] = colour


def tri(s, period):
    """A zigzag from -1 to 1."""
    return 2 * np.abs((s / period) % 1 - .5) * 2 - 1


# ---- the field: small flowers on a diamond lattice, each with a stem, in three colourings
P = 44
gx, gy = x - (W - 1) / 2, y - (H - 1) / 2
row = np.floor((gy + P / 2) / (P / 2))
ax = (gx + (row % 2) * P / 2 + P / 2) % P - P / 2
ay = (gy + P / 2) % (P / 2) - P / 4
which = (np.floor((gx + (row % 2) * P / 2 + P / 2) / P) + row) % 3
flower = np.abs(ax) + np.abs(ay)
for k, (petal, heart) in enumerate(((IVORY, GOLD), (BLUE, IVORY), (GOLD, NAVY))):
    paint((flower < 5.5) & (which == k), petal)
    paint((flower < 2.5) & (which == k), heart)
    paint((np.maximum(np.abs(ax), np.abs(ay)) < 6.5) & (np.abs(np.abs(ax) - np.abs(ay)) < 1) & (flower >= 5.5) & (which == k), SAGE)
paint((np.abs(ax) < 1) & (ay > 5) & (ay < 10), NAVY)

# ---- the medallion: stepped lozenges one inside the next, with hooked edges, and a pendant at each end
m = u / 300 + v / 190
hook = .035 * np.sign(np.sin(u / 5) * np.sin(v / 5))
edge = m + hook
for limit, colour in ((1.0, NAVY), (.965, IVORY), (.93, NAVY), (.9, BLUE), (.66, NAVY), (.635, IVORY), (.61, RED), (.36, IVORY), (.335, NAVY), (.31, GOLD), (.14, NAVY), (.11, IVORY), (.07, RED)):
    paint(edge < limit, colour)
# What grows inside its bands.
band = (edge < .9) & (edge >= .66)
paint(band & (flower < 5.5), IVORY)
paint(band & (flower < 2.5), ROSE)
band = (edge < .61) & (edge >= .36)
paint(band & (flower < 5.5), GOLD)
paint(band & (flower < 2.5), NAVY)
paint(band & (np.abs(np.abs(ax) - np.abs(ay)) < 1) & (flower >= 5.5) & (flower < 12), BLUE)
for cx in (345,):
    p = np.abs(u - cx) / 46 + v / 34
    for limit, colour in ((1.0, NAVY), (.86, IVORY), (.72, BLUE), (.4, GOLD), (.18, NAVY)):
        paint(p + hook < limit, colour)
    paint((np.abs(v) < 1.5) & (u > 296) & (u < cx), NAVY)

# ---- the corner pieces: a quarter of another medallion in each corner of the field
field_a, field_b = A - 100, B - 100
c = (field_a - u) / 235 + (field_b - v) / 160
cedge = c + hook
inside = d >= 100
for limit, colour in ((1.0, IVORY), (.955, NAVY), (.6, IVORY), (.57, GOLD), (.3, NAVY), (.27, BLUE)):
    paint(inside & (cedge < limit), colour)
band = inside & (cedge < .955) & (cedge >= .6)
paint(band & (flower < 5.5), ROSE)
paint(band & (flower < 2.5), NAVY)
paint(band & (np.abs(np.abs(ax) - np.abs(ay)) < 1) & (flower >= 5.5) & (flower < 11), SAGE)
band = inside & (cedge < .57) & (cedge >= .3)
paint(band & (flower < 4.5), RED)

# ---- the borders, from the field outwards
along = np.where(A - u < B - v, v, u)                                     # how far along its side a knot of the border is
for low, high, colour in ((96, 100, NAVY), (84, 96, GOLD), (80, 84, NAVY), (28, 80, NAVY), (24, 28, IVORY), (12, 24, ROSE), (8, 12, NAVY), (0, 8, IVORY)):
    paint((d >= low) & (d < high), colour)
# The inner guard: a row of little lozenges. The outer: a reciprocal zigzag.
g = (d >= 84) & (d < 96)
paint(g & (np.abs((along % 12) - 6) + np.abs(d - 90) < 4), RED)
paint(g & (np.abs((along % 12) - 6) + np.abs(d - 90) < 1.6), IVORY)
g = (d >= 12) & (d < 24)
paint(g & (d - 12 < 6 + 5 * tri(along, 16)), IVORY)
paint(g & (np.abs(d - 12 - 6 - 5 * tri(along, 16)) < 1.2), NAVY)
# The main border: rosettes and lozenges turn about on a vine, with a leaf either side of each.
main = (d >= 28) & (d < 80)
b = d - 54
Q = 68
s = along % Q - Q / 2
kind = np.floor(along / Q) % 2
vine = 13 * tri(along + Q / 4, Q * 2 / 2)
paint(main & (np.abs(b - vine) < 1.3), SAGE)
r = np.abs(s) + np.abs(b)
square = np.maximum(np.abs(s), np.abs(b))
rosette = main & (kind == 0)
for limit, colour in ((19, GOLD), (16, RED), (11, IVORY), (6, BLUE), (2.5, NAVY)):
    paint(rosette & (r < limit) & (square < 15), colour)
lozenge = main & (kind == 1)
for limit, colour in ((15, IVORY), (12.5, BLUE), (8, IVORY), (5, ROSE), (2, NAVY)):
    paint(lozenge & (square < limit) & (r < limit * 1.45), colour)
for side in (-1, 1):
    leaf = np.abs(np.abs(s) - 27) * 1.6 + np.abs(b - side * 15)
    paint(main & (leaf < 9), SAGE)
    paint(main & (leaf < 5), IVORY)
    paint(main & (leaf < 2), ROSE)
# Where two sides meet, the corner takes one rosette of its own.
corner = (A - u < 80) & (B - v < 80) & (d >= 28)
paint(corner, NAVY)
ca, cb = (A - u) - 54, (B - v) - 54
r, square = np.abs(ca) + np.abs(cb), np.maximum(np.abs(ca), np.abs(cb))
for limit, colour in ((24, IVORY), (21, NAVY), (19, GOLD), (16, RED), (11, IVORY), (6, BLUE), (2.5, NAVY)):
    paint(corner & (r < limit * 1.25) & (square < limit), colour)

# ---- the wool: bands of dye that came out a little different, and no two knots quite the same
abrash = np.interp(np.arange(H), np.linspace(0, H, 24), rng.normal(1, .045, 24))[:, None, None]
slow = rng.normal(1, .05, (H // 16 + 2, W // 16 + 2))
slow = np.array(Image.fromarray((slow * 128).clip(0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), float)[..., None] / 128
out *= .9 * abrash * slow * rng.normal(1, .035, (H, W, 1))
if "--knots" in sys.argv:                                                 # for the menu picture: the plain knots, one dot each
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(sys.argv[sys.argv.index("--knots") + 1])
    raise SystemExit
# Each knot is drawn two dots square, with the pile's shadow between the rows.
big = np.repeat(np.repeat(out, 2, axis=0), 2, axis=1)
big[1::2] *= .93
big[:, 1::2] *= .97
here = os.path.dirname(os.path.abspath(__file__))
Image.fromarray(big.clip(0, 255).astype(np.uint8)).resize((2048, 1452), Image.LANCZOS).save(os.path.join(here, "textures", "carpet.png"))
print("carpet.png", big.shape)
