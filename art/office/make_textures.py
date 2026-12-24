"""Paint the home office's own surfaces into art/office/textures, with the Garage Shed's brushes. Run headless:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/make_textures.py
    ... -- walnut rug          only those
Same layout as the garage's pictures: <name>.png colour, -orm.png roughness and metal, -nrm.png relief."""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "garage"))
import make_surface_textures as kit                                    # noqa: E402
from make_surface_textures import Brush, beside, lay, save, step  # noqa: E402

kit.TEX = os.path.join(HERE, "textures")


def grain(b, dark, mid, light, warp, figure=1.0, pores=.5, offset=None):
    """Sliced veneer: long fine lines along U that drift and pinch together. Every line is a row of one long random
    barcode, looked up through a slowly bending height, so lines never cross. warp: how far they bend, in tiles.
    offset: a whole picture of shifts, for boards that each come from another tree. Returns colour, height, tone."""
    s = b.s
    n = 4096
    f = np.abs(np.fft.fftfreq(n) * n)

    def barcode(low, high, rough):
        amp = np.where((f >= low) & (f <= high), 1 / np.maximum(f, 1) ** rough, 0)
        line = np.real(np.fft.ifft(np.fft.fft(b.rng.standard_normal(n)) * amp))
        return line / line.std()

    bend = warp * b.noise(3, (1.6, 1), .8) + warp * .22 * b.noise(12, (4, 1), .8) + .0012 * b.noise(60, (10, 1), .5)
    q = (b.y + bend + (0 if offset is None else offset)) % 1 * n
    lo = np.floor(q).astype(int)
    mix = q - lo
    look = lambda line: line[lo % n] * (1 - mix) + line[(lo + 1) % n] * mix
    broad, line, fine = look(barcode(3, 26, .5)), look(barcode(26, 150, .3)), look(barcode(150, 700, .1))
    # Each line starts and stops along the board.
    fade = .65 + .35 * b.noise(14, (5, 1), .5)
    t = .56 + figure * (.13 * broad + .085 * line * fade + .035 * fine) + .05 * b.noise(5, (2, 1))
    rgb = kit.ramp(np.clip(t, 0, 1), dark, mid, light)
    dash = b.noise(500, (22, 1), .0)[lo % s, np.arange(s)[None, :] * np.ones((s, 1), int)]
    dash = step(.52, .95, dash) * (.4 + .6 * step(-.4, .8, -line))
    rgb = rgb * (1 - pores * .5 * dash)[..., None]
    return rgb, .6 + .05 * line - .35 * dash, t


def walnut():
    """The desk top: oiled walnut veneer, book-matched leaves with hardly a seam. Clean, with the faint rings and
    hairlines of a used desk."""
    b = Brush("walnut 5", 2048)
    leaf = np.floor(b.y * 3)
    offset = np.array([0, .37, .71])[leaf.astype(int)]
    rgb, h, tone = grain(b, (.210, .115, .070), (.420, .258, .160), (.610, .420, .280), .050, 1.05, .55, offset)
    rgb = rgb * (1 + .02 * b.noise(18, (.8, 2), .7))[..., None]      # shimmer across the grain
    seam = np.abs((b.y * 3 + .5) % 1 - .5) < .0012
    rgb = lay(rgb, (.16, .09, .055), seam * .45)
    hair = b.scratches(110, (.01, .08), width=.6, bend=.3)
    rgb = lay(rgb, (.68, .52, .39), hair * .10)
    rough = .46 - .06 * np.clip(tone, 0, 1) + .05 * b.noise(6) + .08 * hair
    for x, y, r in ((.24, .30, .036), (.71, .60, .036)):               # where a cup stood
        d = np.hypot((b.x - x + .5) % 1 - .5, (b.y - y + .5) % 1 - .5)
        ring = np.exp(-((d - r) / .0014) ** 2) * step(-.5, .5, b.noise(9))
        rgb = lay(rgb, (.20, .11, .065), ring * .28)
        rough = rough + .12 * ring
    save("walnut", rgb, rough, None, h, 2.6, size=1024)


def planks():
    """Pale oak floorboards with staggered ends, eased edges and a matt lacquer."""
    b = Brush("planks 4", 2048)
    s, boards = 2048, 10
    which = np.zeros((s, s))
    edge, ends = np.zeros((s, s)), np.zeros((s, s))
    for k in range(boards):
        lo, hi = round(k * s / boards), round((k + 1) * s / boards)
        cut = int(((k * .382 + .11) % 1) * s)
        which[lo:hi, :cut], which[lo:hi, cut:] = k * 2, k * 2 + 1
        ends[lo:hi, (cut - 1) % s:(cut + 1) % s + 1] = 1
        edge[lo:lo + 2] = 1
    pick = which.astype(int)
    rgb, h, tone = grain(b, (.485, .370, .262), (.675, .548, .412), (.800, .690, .560), .018, .85, .42, b.rng.random(boards * 2)[pick])
    rgb = rgb * b.rng.uniform(.88, 1.06, boards * 2)[pick][..., None]
    rgb = rgb * (1 + (b.rng.uniform(-.02, .02, boards * 2)[pick])[..., None] * np.array([1, 0, -1.6]))
    edge = np.clip(edge + ends, 0, 1)
    rgb = lay(rgb, (.23, .16, .105), edge * .72)
    rgb = lay(rgb, (.42, .31, .22), beside(b, edge, 4) * .16)
    rgb = lay(rgb, (.80, .70, .58), b.scratches(200, (.01, .08), width=.6, bend=.2) * .10)
    save("planks", rgb, .56 + .05 * b.noise(8) + .2 * edge, None, h * .6 + .3 - .7 * b.blur(edge, 1.6), 3.4, size=1024)


def rug():
    """A flat-woven wool rug in two close greys: rows of plump stitches."""
    b = Brush("rug", 1024)
    n = 64
    u, v = b.x * n, b.y * n * 1.5
    row = np.floor(v)
    a = (u + .5 * (row % 2)) % 1 - .5
    c = v % 1 - .5
    stitch = np.sqrt(np.clip(1 - (a / .52) ** 2 - (c / .54) ** 2, 0, 1))
    twist = .5 + .5 * np.sin(2 * np.pi * (a * 3 + c * 2.2))
    fuzz = b.noise(400, (1, 1), .2)
    cell = (np.floor(u + .5 * (row % 2)) * 37 + row * 91).astype(int) % 997
    tone = np.random.default_rng(5).uniform(-1, 1, 997)[cell]
    t = .60 + .30 * stitch + .06 * twist * stitch + .07 * tone + .05 * fuzz + .05 * b.noise(5)
    save("rug", np.stack([t, t, t], -1), .93 + 0 * t, None, .85 * stitch + .08 * twist * stitch + .05 * fuzz, 7, size=512)


def roller():
    """Emulsion paint put on with a roller: nearly plain, with its fine orange peel."""
    b = Brush("roller", 512)
    peel = b.noise(70, (1, 1), .4)
    t = .945 + .012 * peel + .018 * b.noise(4)
    save("roller", np.stack([t, t, t], -1), .80 + .05 * peel, None, peel * .5 + .5, 2.2, size=256)


def card():
    """Uncoated card and book cloth: a fine weave under a little rubbing. Tinted by whatever it covers."""
    b = Brush("card", 512)
    weave = .5 + .25 * (np.sin(2 * np.pi * b.x * 128) + np.sin(2 * np.pi * b.y * 128))
    fleck = b.noise(200, (1, 1), .3)
    rub = b.scratches(60, (.02, .12), width=.7, bend=.4)
    t = .87 + .05 * weave + .04 * fleck + .03 * b.noise(5) + .06 * rub
    save("card", np.stack([t, t, t], -1), .76 - .08 * rub + .05 * fleck, None, weave * .7 + fleck * .2, 1.6, size=256)


def pages():
    """The edges of a block of paper: hundreds of fine lines along U."""
    b = Brush("pages", 512)
    line = b.noise(240, (60, 1), .1)
    t = .87 + .09 * line + .03 * b.noise(10, (3, 1))
    save("pages", np.stack([t, t * .975, t * .92], -1), .9 + 0 * t, None, line * .5 + .5, 1.6, size=256)


ALL = (walnut, planks, rug, roller, card, pages)
if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for paint in ALL:
        if not only or paint.__name__ in only:
            paint()
            print("painted", paint.__name__, flush=True)
