"""Draws what is printed or scribbled on paper in the Nursery, on one sheet: textures/prints.png. Run headless after changing one:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/nursery/make_prints.py

  four drawings in wax crayon, by somebody of about three        the covers of the two big books cars drive past and over
Where each lies on the sheet is in PRINTS in pieces.py. All of it is our own. Lettering is not here: it is modelled, so that it stays sharp."""
import math
import os

import numpy as np

SIZE = 1024
pick = np.random.default_rng(3)
Y, X = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)


def noise(cells, seed, n=SIZE):
    grid = np.random.default_rng(seed).random((cells + 1, cells + 1)).astype(np.float32)
    t = np.arange(n) * cells / n
    i, f = t.astype(int), (t % 1).astype(np.float32)
    f = f * f * (3 - 2 * f)
    a = grid[i][:, i] * (1 - f) + grid[i][:, i + 1] * f
    b = grid[i + 1][:, i] * (1 - f) + grid[i + 1][:, i + 1] * f
    return a * (1 - f[:, None]) + b * f[:, None]


def ink(c):
    return np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


TOOTH = .5 * noise(420, 1) + .3 * noise(230, 2) + .2 * noise(90, 3)        # the grain of the paper, which wax catches on
sheet = np.ones((SIZE, SIZE, 3), np.float32) * ink("#f7f3e8")


class Page:
    """A piece of the sheet, drawn on in its own units: x from -1 to 1 across it, y up."""

    def __init__(self, x0, y0, x1, y1, paper=None):
        self.box = x0, y0, x1, y1
        self.cx, self.cy, self.k = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2
        self.tall = (y1 - y0) / (x1 - x0)
        self.at = np.s_[y0:y1, x0:x1]
        self.x, self.y = (X[self.at] - self.cx) / self.k, -(Y[self.at] - self.cy) / self.k
        if paper:
            sheet[self.at] = ink(paper)

    def lay(self, colour, cover):
        part = sheet[self.at]
        c = ink(colour) if isinstance(colour, str) else colour
        part[:] = part * (1 - cover[:, :, None]) + c * cover[:, :, None]

    # ---- wax crayon
    def crayon(self, colour, line, wide=.022, press=.62, shake=.010):
        """One stroke along `line`: it wanders, and leaves the hollows of the paper bare."""
        pts = np.array(line, np.float32)
        step = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
        n = max(3, int(step[-1] / .035))
        t = np.linspace(0, step[-1], n)
        pts = np.stack([np.interp(t, step, pts[:, k]) for k in (0, 1)], 1)
        a, b = pick.uniform(0, 6, 2)
        pts += shake * np.stack([np.sin(t * 9 + a) + .5 * np.sin(t * 23 + b), np.sin(t * 11 + b) + .5 * np.sin(t * 19 + a)], 1)
        cover = np.zeros_like(self.x)
        tooth = TOOTH[self.at]
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            m = wide * 1.6
            x0, x1 = (int((v + s * m) * self.k + self.k) for v, s in ((min(ax, bx), -1), (max(ax, bx), 1)))
            y0, y1 = (int((self.tall - v) * self.k) for v in (max(ay, by) + m, min(ay, by) - m))
            here = np.s_[max(0, y0):max(0, y1) + 1, max(0, x0):max(0, x1) + 1]
            x, y = self.x[here], self.y[here]
            if not x.size:
                continue
            dx, dy = bx - ax, by - ay
            u = np.clip(((x - ax) * dx + (y - ay) * dy) / max(1e-9, dx * dx + dy * dy), 0, 1)
            d = np.hypot(x - ax - u * dx, y - ay - u * dy) / wide
            hard = press + .25 * (1 - d ** 2)
            cover[here] = np.maximum(cover[here], np.clip((hard - tooth[here]) * 6, 0, 1) * np.clip((1 - d) * 5, 0, 1))
        self.lay(colour, cover * .93)

    def scribble(self, colour, inside, lean=.7, every=.040, wide=.026, press=.60):
        """Coloured in, to and fro, by somebody in a hurry: over the line here, short of it there."""
        c, s = math.cos(lean), math.sin(lean)
        t = np.arange(-1.6, 1.6, .012)
        for k, v in enumerate(np.arange(-1.6, 1.6, every)):
            x, y = t * c - v * s, t * s + v * c
            on = inside(x, y)
            if not on.any():
                continue
            cuts = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(int), [0]])))
            for a, b in zip(cuts[::2], cuts[1::2]):
                p, q = t[a] + pick.uniform(-.035, .025), t[min(b, len(t) - 1)] + pick.uniform(-.025, .035)
                if q - p > .02:
                    self.crayon(colour, [(p * c - v * s, p * s + v * c), (q * c - (v + every * .5) * s, q * s + (v + every * .5) * c)], wide, press, .004)

    # ---- printer's ink
    def fill(self, colour, d, soft=1.2, grain=.0, shade=None):
        """Everything where `d` is below nothing, its edge a dot or so wide."""
        cover = np.clip(.5 - d * self.k / soft, 0, 1)
        c = ink(colour) * np.ones_like(sheet[self.at])
        if grain:
            c = c * (1 + grain * (TOOTH[self.at] - .5))[:, :, None]
        if shade is not None:
            c = c * shade[:, :, None]
        part = sheet[self.at]
        part[:] = part * (1 - cover[:, :, None]) + c * cover[:, :, None]


def circle(cx, cy, r, squash=1.0):
    return lambda x, y: np.hypot((x - cx) / squash, y - cy) < r


def round_line(cx, cy, r, squash=1.0, a=0, b=2 * math.pi, n=40):
    return [(cx + squash * r * math.cos(a + (b - a) * i / n), cy + r * math.sin(a + (b - a) * i / n)) for i in range(n + 1)]


def within(poly):
    """Whether points lie inside a shape with straight sides."""
    def test(x, y):
        inside = np.zeros(np.shape(x), bool)
        for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
            inside ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
        return inside
    return test


RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE, BROWN, INK = "#d8503f", "#ea8a3c", "#efbf36", "#5f9d58", "#4683b8", "#8a6bb5", "#8a5a3a", "#3b3a44"


def house(p):
    p.scribble("#8cc4e0", lambda x, y: (y > .42) & (np.abs(x) < .97) & (y < .66), lean=.05, every=.065, press=.48)
    walls = [(-.50, -.42), (.18, -.42), (.18, .06), (-.50, .06)]
    p.scribble(RED, within(walls), lean=.5)
    p.crayon(RED, [*walls, walls[0]], .020, .8)
    top = [(-.60, .06), (.28, .06), (-.16, .46)]
    p.scribble(BLUE, within(top), lean=-.8)
    p.crayon(BLUE, [*top, top[0]], .020, .8)
    door = [(-.24, -.42), (-.24, -.12), (-.06, -.12), (-.06, -.42)]
    p.scribble(BROWN, within(door), lean=1.5, every=.034)
    for x in (-.40, .06):
        p.scribble(YELLOW, within([(x - .055, -.12), (x + .055, -.12), (x + .055, 0), (x - .055, 0)]), lean=.2, every=.03)
        p.crayon(INK, [(x - .06, -.12), (x + .06, -.12), (x + .06, 0), (x - .06, 0), (x - .06, -.12)], .010, .75)
        p.crayon(INK, [(x, -.12), (x, 0)], .008, .7)
    p.scribble(GREEN, lambda x, y: (y < -.42 + .03 * np.sin(x * 9)) & (y > -.60) & (np.abs(x) < .95), lean=1.35, every=.045)
    p.scribble(YELLOW, circle(.70, .42, .12), lean=.4, every=.036)
    for k in range(9):
        a = k * 2 * math.pi / 9
        p.crayon(YELLOW, [(.70 + .16 * math.cos(a), .42 + .16 * math.sin(a)), (.70 + .25 * math.cos(a), .42 + .25 * math.sin(a))], .016, .75)
    for x, c in ((.42, RED), (.60, PURPLE), (.78, ORANGE)):                # flowers as tall as the door
        p.crayon(GREEN, [(x, -.42), (x + .01, -.20)], .014, .8)
        for k in range(5):
            a = k * 2 * math.pi / 5
            p.crayon(c, [(x, -.17), (x + .055 * math.cos(a), -.17 + .055 * math.sin(a))], .020, .8)


def rainbow(p):
    for i, c in enumerate((RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE)):
        for k in range(2):
            p.crayon(c, round_line(0, -.38, .80 - i * .085 - k * .034, 1, .10, math.pi - .08), .027, .68, .008)
    for x in (-.60, .60):
        for dx, dy, r in ((-.16, 0, .10), (0, .06, .13), (.16, 0, .10)):
            p.lay("#f7f3e8", np.clip(.5 - (np.hypot(p.x - x - dx, p.y + .36 - dy) - r) * p.k / 2, 0, 1))
        p.crayon("#7fa9c9", [(x - .28, -.42), (x - .27, -.33), (x - .19, -.27), (x - .12, -.24), (x - .05, -.17), (x + .06, -.17), (x + .12, -.25), (x + .22, -.27), (x + .28, -.35), (x + .26, -.44), (x, -.46), (x - .28, -.42)], .018, .72)
    for x, y in ((-.15, -.30), (.12, -.12), (.02, -.44)):
        p.crayon(RED, [(x, y), (x - .05, y + .06), (x - .02, y + .09), (x, y + .055), (x + .03, y + .09), (x + .05, y + .05), (x, y)], .013, .8)


def cat(p):
    p.scribble(PURPLE, circle(-.05, -.02, .36, 1.12), lean=.9, every=.042)
    p.crayon(PURPLE, round_line(-.05, -.02, .37, 1.12), .022, .82, .016)
    for k in (-1, 1):
        ear = [(-.05 + k * .38, .14), (-.05 + k * .15, .32), (-.05 + k * .37, .56)]
        p.scribble(PURPLE, within(ear), lean=.4, every=.036)
        p.crayon(PURPLE, [*ear, ear[0]], .020, .82)
        p.crayon(INK, round_line(-.05 + k * .15, .07, .035), .022, .9)
        for a in (-.12, .02, .16):
            p.crayon(INK, [(-.05 + k * .16, -.10 + a * .2), (-.05 + k * .56, -.10 + a * .9)], .010, .74)
    p.scribble("#e2738a", circle(-.05, -.05, .045), lean=0, every=.024)
    p.crayon(INK, [(-.05, -.09), (-.05, -.16), (-.13, -.21), (-.19, -.17)], .013, .8)
    p.crayon(INK, [(-.05, -.16), (.03, -.21), (.09, -.17)], .013, .8)
    p.crayon(ORANGE, [(.62, -.48), (.72, -.30), (.66, -.12), (.78, .06), (.74, .24)], .030, .7, .02)
    p.crayon(GREEN, [(-.92, -.56), (-.4, -.53), (.2, -.57), (.92, -.54)], .030, .66, .02)


def people(p):
    """Everybody, and the dog."""
    for x, high, c, hair in ((-.62, .34, BLUE, BROWN), (-.12, .28, RED, ORANGE), (.30, .06, YELLOW, BROWN)):
        r = .125 if high > .1 else .115
        p.scribble("#f0c3a0", circle(x, high, r), lean=.3, every=.034, press=.52)
        p.crayon(INK, round_line(x, high, r), .012, .8, .008)
        foot, hip = -.50, high - r - (.40 if high > .1 else .24)
        p.scribble(c, within([(x - .07, high - r), (x + .07, high - r), (x + .15, hip), (x - .15, hip)]), lean=1.2, every=.036)
        for k in (-1, 1):
            p.crayon(INK, [(x + k * .06, hip), (x + k * .08, foot), (x + k * .15, foot - .01)], .014, .8)
            p.crayon(INK, [(x + k * .07, high - r - .08), (x + k * .24, high - r - .15)], .014, .8)
            p.crayon(INK, [(x + k * .045, high + .03), (x + k * .045, high + .02)], .015, .9)
        p.crayon(INK, round_line(x, high - .01, .06, 1, math.pi * 1.15, math.pi * 1.85, 10), .010, .8, .003)
        for k in range(7):
            a = .35 + k * .40
            p.crayon(hair, [(x + r * math.cos(a), high + r * math.sin(a)), (x + (r + .06) * math.cos(a + .1), high + (r + .06) * math.sin(a + .1))], .016, .8)
    dog = circle(.70, -.30, .10, 1.7)
    p.scribble(BROWN, dog, lean=.2, every=.036)
    p.scribble(BROWN, circle(.88, -.17, .075), lean=1, every=.034)
    for x in (.58, .66, .76, .82):
        p.crayon(BROWN, [(x, -.36), (x, -.50)], .017, .82)
    p.crayon(BROWN, [(.54, -.26), (.46, -.14), (.50, -.08)], .016, .8)
    p.crayon(INK, [(.90, -.15), (.90, -.16)], .012, .9)
    p.crayon(GREEN, [(-.94, -.54), (-.3, -.52), (.3, -.55), (.95, -.53)], .034, .66, .02)
    p.scribble(YELLOW, circle(.82, .46, .10), lean=.4, every=.034)


def night(p):
    """The big book's cover: a moon with mittens on, over hills."""
    up = p.y / p.tall
    sky = (ink("#51458c")[None, None] * (1 - np.clip(up * .5 + .5, 0, 1))[:, :, None] + ink("#2f2b63")[None, None] * np.clip(up * .5 + .5, 0, 1)[:, :, None])
    sheet[p.at] = sky * (1 + .10 * (noise(60, 21)[p.at] - .5) + .05 * (TOOTH[p.at] - .5))[:, :, None]
    glow = np.exp(-np.square(np.hypot(p.x + .52, p.y - .10) / .34))
    sheet[p.at] += glow[:, :, None] * ink("#5a4a2c") * .55
    for i, (c, base, high, k, a) in enumerate((("#4d4a8e", -.20, .070, 3.1, .4), ("#3d3d78", -.29, .055, 4.4, 2.0), ("#2c2c5c", -.37, .040, 6.0, 4.1))):
        p.fill(c, p.y - (base + high * np.sin(p.x * k + a)), 1.4, .16)
    for i in range(46):
        x, y, r = pick.uniform(-.97, .97), pick.uniform(-.10, .42), pick.choice([.0035, .005, .0075])
        if math.hypot(x + .52, y - .1) > .24:
            p.fill("#f4e6bd", np.hypot(p.x - x, p.y - y) - r)
    for x, y, r in ((.05, .30, .036), (.36, .34, .026), (.70, .28, .040), (.88, .06, .024), (-.90, .28, .028)):   # stars with points
        a = np.arctan2(p.x - x, p.y - y)
        d = np.hypot(p.x - x, p.y - y)
        w = (a / (2 * math.pi / 5)) % 1
        p.fill("#f7dd94", d - r * (.48 + .52 * np.abs(w - .5) * 2), 1.3)
    big, bite = np.hypot(p.x + .52, p.y - .10) - .205, np.hypot(p.x + .41, p.y - .145) - .165
    moon = np.maximum(big, -bite)
    p.fill("#f3d487", moon, 1.4, .10, 1 - .16 * np.clip((p.x + .62) * -3 + .4, 0, 1))
    p.fill("#5a4632", np.maximum(np.abs(np.hypot(p.x + .640, p.y - .075) - .020) - .0045, p.y - .078), 1.2)   # asleep
    p.fill("#e79c86", np.hypot((p.x + .612) / 1.3, p.y - .030) - .017, 2.5)
    for x, y, lean in ((-.735, -.075, .5), (-.355, -.105, -.6)):              # its mittens, hung from a thread
        c, s = math.cos(lean), math.sin(lean)
        u, v = (p.x - x) * c + (p.y - y) * s, (p.y - y) * c - (p.x - x) * s
        hand = np.minimum(np.hypot(u, np.maximum(0, np.abs(v) - .030)) - .038, np.hypot(u - .042, v + .004) - .018)
        p.fill("#d9604f", hand, 1.3, .16)
        p.fill("#f4ead2", np.maximum(np.abs(u) - .040, np.abs(v - .058) - .013), 1.3)
    p.fill("#d9c9a0", np.abs(np.maximum(np.abs(p.x) * 0 + np.abs(p.x) - .965, np.abs(p.y) - (p.tall - .035))) - .0030, 1.2)


def snail(p):
    """In the round window of the bedtime book: a snail asleep under a leaf."""
    r = np.hypot(p.x, p.y)
    sheet[p.at] = ink("#f4dfa9") * (1 + .10 * (TOOTH[p.at] - .5))[:, :, None]
    p.fill("#e9c98a", p.y + .38 + .05 * np.sin(p.x * 5), 1.6, .12)
    for x, y, s in ((-.62, .42, .05), (.10, .72, .04), (.62, .40, .055), (-.28, .60, .03)):
        a, d = np.arctan2(p.x - x, p.y - y), np.hypot(p.x - x, p.y - y)
        p.fill("#fff6dc", d - s * (.48 + .52 * np.abs((a / (2 * math.pi / 5)) % 1 - .5) * 2), 1.4)
    body = np.minimum.reduce([np.maximum(np.abs(p.y + .40 + .10 * np.clip(p.x - .1, 0, 1)) - .090 + .115 * np.clip((p.x - .05) / .60, 0, 1) ** 1.6, np.abs(p.x + .02) - .70), np.hypot(p.x + .56, p.y + .26) - .165, np.hypot(p.x + .50, p.y + .38) - .14])
    p.fill("#86a86f", body, 1.6, .14, 1 - .20 * np.clip(-(p.y + .36) * 6, 0, 1))
    for x, lean in ((-.66, -.16), (-.52, .06)):
        t = np.clip((p.y + .14) / .24, 0, 1)
        p.fill("#86a86f", np.maximum(np.abs(p.x - x - lean * t * .7) - .020, np.maximum(p.y - .10, -.16 - p.y)), 1.4)
        p.fill("#6f9159", np.hypot(p.x - x - lean * .7, p.y - .11) - .036, 1.4)
    cx, cy = .14, -.04
    d, a = np.hypot(p.x - cx, p.y - cy), np.arctan2(p.y - cy, p.x - cx)
    p.fill("#cf6a55", d - .385, 1.6, .12, 1.06 - .30 * np.clip(d / .385, 0, 1) ** 3)
    turn = (d / .118 - a / (2 * math.pi)) % 1
    line = np.where(d < .36, np.abs(turn - .5) - .13, 1)
    p.fill("#f0b795", line * .118, 1.6, .10)
    p.fill("#4a3f38", np.maximum(np.abs(np.hypot(p.x + .60, p.y + .225) - .042) - .011, p.y + .225), 1.4)      # asleep
    p.fill("#e39a86", np.hypot(p.x + .53, p.y + .30) - .032, 3)
    p.fill("#7d6a50", np.maximum(np.abs(p.x - .80 - .10 * p.y) - .012, np.abs(p.y - .1) - .50), 1.4)          # and the leaf
    lx, ly = p.x - .40, p.y - .60
    u, v = lx * .92 + ly * .39, ly * .92 - lx * .39
    leaf = np.maximum(np.hypot(u, v - .34) - .55, np.hypot(u, v + .34) - .55)
    p.fill("#6d9160", leaf, 1.6, .14, 1 - .10 * (np.abs((u * 9) % 1 - .5) < .10))
    p.fill("#8fae7a", np.maximum(np.abs(v) - .008, leaf + .02), 1.4)
    fade = np.clip((r - .95) * 16, 0, 1)
    sheet[p.at] = sheet[p.at] * (1 - fade[:, :, None]) + ink("#c98f56") * fade[:, :, None]


def main():
    import bpy
    house(Page(0, 0, 448, 316))
    rainbow(Page(448, 0, 896, 316))
    cat(Page(0, 316, 448, 632))
    people(Page(448, 316, 896, 632))
    night(Page(0, 640, 768, 978))
    snail(Page(772, 640, 1024, 892))
    for x0, y0 in ((0, 0), (448, 0), (0, 316), (448, 316)):                 # paper that has been carried about: soft creases and a smudge
        at = np.s_[y0:y0 + 316, x0:x0 + 448]
        sheet[at] *= (1 - .05 * noise(9, x0 + y0 + 5)[at])[:, :, None]
        x = X[at] - x0
        fold = 224 + 5 * np.sin((Y[at] - y0) / 60)
        sheet[at] *= (1 - .07 * np.exp(-np.square((x - fold) / 1.6)) + .03 * np.exp(-np.square((x - fold - 4) / 2.5)))[:, :, None]
    image = bpy.data.images.new("prints", SIZE, SIZE, alpha=False)
    image.pixels.foreach_set(np.concatenate([np.clip(sheet, 0, 1), np.ones((SIZE, SIZE, 1), np.float32)], 2)[::-1].astype(np.float32).ravel())
    image.file_format, image.filepath_raw = "PNG", os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures", "prints.png")
    image.save()


main()
