"""Paint the Bedroom's own cloth into textures/. Every one repeats without a seam. Run headless after changing one:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/bedroom/make_textures.py
    (or: python3 art/bedroom/run.py art/bedroom/make_textures.py)

  duvet   the duvet cover and pillowcases: a brushed-cotton check     sheet   plain white cotton, slept on
  cord    wide corduroy, for the beanbag                              denim   twill, for the long pillow and the jeans
  carpet  the rug's loop pile, with its pattern                       mesh    the chair's sports mesh

How the pictures are made, and saved, is the Nursery's (art/nursery/make_textures.py).
"""
import math
import os

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")


def save(name, rgb, plain=False):
    h, w = rgb.shape[:2]
    image = bpy.data.images.new(name, w, h, alpha=False)
    if plain:
        image.colorspace_settings.is_data = True
    image.pixels.foreach_set(np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1))], 2)[::-1].astype(np.float32).ravel())
    image.file_format, image.filepath_raw = "PNG", os.path.join(OUT, name + ".png")
    image.save()


def noise(n, cells, seed):
    """Soft random waves that repeat across the picture."""
    grid = np.random.default_rng(seed).random((cells, cells))
    t = np.arange(n) * cells / n
    i, f = t.astype(int), t % 1
    f, j = f * f * (3 - 2 * f), (i + 1) % cells
    a = grid[i][:, i] * (1 - f) + grid[i][:, j] * f
    b = grid[j][:, i] * (1 - f) + grid[j][:, j] * f
    return a * (1 - f[:, None]) + b * f[:, None]


def relief(height, strength):
    """A normal map from heights in dots."""
    dx, dy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * strength, (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2 * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], 2)
    return n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5


def colour(c):
    return np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 1.0


def twill(n, every=4):
    """Threads over two and under two, each row a step along: the slanting rib of denim and brushed cotton."""
    y, x = np.mgrid[0:n, 0:n]
    return .5 + .5 * np.sin((x + y) * 2 * math.pi / every)


def cotton(n):
    """Threads over and under one another."""
    y, x = np.mgrid[0:n, 0:n]
    a, b = np.sin(x * math.pi / 2) ** 2, np.sin(y * math.pi / 2) ** 2
    return np.where((x // 2 + y // 2) % 2 == 0, a, b)


def creases(n, seeds=(41, 43), lean=1):
    """Where cloth has been slept on: thin soft ridges that wander, more of them in some places than in others."""
    y, x = np.mgrid[0:n, 0:n].astype(int)
    out = np.zeros((n, n))
    for (cells, high), seed in zip(((3, 1), (5, .7)), seeds):
        sway = ((noise(n, 5, seed + 1) - .5) * n * .16).astype(int)
        field = noise(n, cells, seed)[(y + sway) % n, (x + lean * y + sway) % n]
        out += high * np.clip(1 - np.abs(field - .5) / .10, 0, 1) ** 1.3 * (.35 + .65 * noise(n, cells * 2, seed + 2))
    return out * np.clip(noise(n, 3, 51) * 2.2 - .5, 0, 1)


def rucked(n, seed=5, many=150):
    """Cloth that has been slept under, as heights in dots: long soft folds that wander, lie mostly one way and split, with short
    pinched ones between them; steeper on one side than on the other, as folds that have fallen over are. It repeats."""
    pick, out = np.random.default_rng(seed), np.zeros((n, n))
    flow = noise(n, 3, seed + 1) * 2.2 + noise(n, 5, seed + 2) * 1.1
    for k in range(many):
        big = k < many * .3
        long, wide = (pick.uniform(.22, .55) if big else pick.uniform(.05, .2)) * n, (pick.uniform(.012, .026) if big else pick.uniform(.0045, .011)) * n
        high = wide * pick.uniform(.28, .5)
        x, y = pick.uniform(0, n, 2)
        side, own = pick.choice((-1, 1)), pick.normal(0, .35) + (pick.choice((0, 1.45)) if not big else 0)
        steps = max(6, int(long / (wide * .55)))
        reach = int(wide * 3.4)
        gy, gx = np.mgrid[-reach:reach + 1, -reach:reach + 1]
        fold, count = np.zeros((n, n)), 0
        for i in range(steps):
            t = i / (steps - 1)
            a = flow[int(y) % n, int(x) % n] * 1.5 + own
            across = -gx * math.sin(a) + gy * math.cos(a)
            along = gx * math.cos(a) + gy * math.sin(a)
            w = np.where(across * side > 0, wide * .62, wide * 1.35)
            bump = high * math.sin(math.pi * t) ** .7 * np.exp(-(across / w) ** 2 - (along / (wide * .9)) ** 2)
            rows, cols = (int(y) + gy) % n, (int(x) + gx) % n
            fold[rows, cols] = np.maximum(fold[rows, cols], bump)
            x, y = x + math.cos(a) * long / steps, y + math.sin(a) * long / steps
        out = np.maximum(out, fold) + .35 * np.minimum(out, fold)
    return out


def blurred(field, wide):
    """Softened, round the edges as well."""
    n = field.shape[0]
    f = np.fft.fftfreq(n) * n
    fall = np.exp(-2 * (math.pi * wide / n) ** 2 * f ** 2)
    return np.fft.ifft2(np.fft.fft2(field) * fall[:, None] * fall[None, :]).real


def duvet(n=1024):
    """The duvet's cover, 1.44 m of it, so that it hardly repeats across a bed: washed slate-blue cotton with a wide, faint check woven in
    tone on tone, rucked up, over the soft squares its filling is stitched into. Quiet on purpose: the tape on it has to read first."""
    t = np.arange(n) / n
    band = np.clip((.25 - np.abs((t * 5) % 1 - .5)) * n / 5 / 2 + .5, 0, 1)
    pin = np.clip((.012 - np.abs((t * 5 + .5) % 1 - .5)) * n / 5 / 1.4 + .5, 0, 1)
    base = colour("#6b86a6")
    tone = 1 - .10 * (band[None, :] + band[:, None]) + .035
    rgb = base * tone[:, :, None]
    lines = np.maximum(pin[None, :], pin[:, None])[:, :, None] * .30
    rgb = rgb * (1 - lines) + colour("#c3d0dc") * lines
    # The filling's squares, 36 cm each, plump in the middle and drawn down along the stitching.
    u = np.abs(np.sin(np.arange(n) / n * 4 * math.pi))
    plump = (u[None, :] * u[:, None]) ** .42
    # Its big folds are real now (art/bedroom/duvet_sim.py): the picture keeps only the fine creases of cotton that has been slept under.
    folds = blurred(rucked(n, many=90), 1.4) * .32
    height = folds + plump * 5 + noise(n, 6, 5) * 3
    crest = np.clip((folds - blurred(folds, 10)) / 2.2, -1, 1)
    weave, nap = twill(n), noise(n, 220, 3)
    fade = 1 + .05 * np.clip(crest, 0, 1) - .09 * np.clip(-crest * 1.6, 0, 1) - .06 * (1 - plump) ** 2
    save("duvet", rgb * fade[:, :, None] * (.955 + .045 * weave[:, :, None]) * (.965 + .07 * (nap[:, :, None] - .5)) * (.97 + .06 * noise(n, 7, 9)[:, :, None]))
    save("duvet-nrm", relief(height + weave * .22, .95), True)


def sheet(n=1024):
    weave = cotton(n)
    rgb = np.ones((n, n, 3)) * colour("#f3f1ec")
    save("sheet", rgb * (.96 + .04 * weave[:, :, None]) * (.975 + .025 * noise(n, 7, 3)[:, :, None]))
    save("sheet-nrm", relief(weave * .35 + noise(n, 9, 5) * 6 + noise(n, 21, 6) * 2.5 + creases(n, (61, 67), -1) * 18, 1)[::2, ::2], True)


def cord(n=512, wales=14):
    """Wide ribs of pile with a shadow in each furrow."""
    y, x = np.mgrid[0:n, 0:n].astype(float)
    rib = .5 - .5 * np.cos(x * wales * 2 * math.pi / n)
    pile = noise(n, 200, 4) * .5 + noise(n, 90, 6) * .5
    shade = .62 + .38 * rib ** .6 + .06 * (pile - .5)
    save("cord", np.repeat(shade[:, :, None], 3, 2))
    save("cord-nrm", relief(rib ** .7 * 7 + pile * 1.2, 1), True)


def denim(n=512):
    y, x = np.mgrid[0:n, 0:n].astype(float)
    rib = .5 + .5 * np.sin((x + y) * 2 * math.pi / 5)
    # Blue threads one way and white the other: the white shows in specks and in streaks along the cloth.
    streak = noise(n, 3, 9)[:, :1] * .0 + np.repeat(noise(n, 60, 10)[:1, :], n, 0)
    speck = noise(n, 256, 11)
    shade = .78 + .16 * rib + .08 * (streak - .5) + .10 * (speck - .5)
    save("denim", np.repeat(shade[:, :, None], 3, 2))
    save("denim-nrm", relief(rib * 2.2 + speck * .8 + noise(n, 12, 12) * 3, 1), True)


def pile(n=512):
    """Fitted carpet: a short twist pile. Tufts in no order, each catching the light its own way, and the faint lanes a hoover leaves. Its colour comes from whatever wears it."""
    tufts = noise(n, 128, 31) * .55 + noise(n, 256, 32) * .45
    clumps = noise(n, 40, 33)
    y, x = np.mgrid[0:n, 0:n].astype(float)
    lanes = .5 + .5 * np.sin((x + 18 * noise(n, 4, 34)) * 2 * math.pi / (n / 2))
    shade = .86 + .14 * (tufts - .5) + .07 * (clumps - .5) + .04 * (lanes - .5)
    save("pile", np.repeat(shade[:, :, None], 3, 2) * np.array([1, .995, .985]))
    save("pile-nrm", relief(tufts * 3.2 + clumps * 2, 1), True)


def carpet(n=1024):
    """Loops of pile in rows, and woven into it a border and a scatter of slanting bars, as a cheap bright rug has."""
    y, x = np.mgrid[0:n, 0:n].astype(float)
    loops = .5 + .25 * np.sin(x * 2 * math.pi / 6) + .25 * np.sin((y + 3 * np.sin(x * 2 * math.pi / 12)) * 2 * math.pi / 6)
    fuzz = noise(n, 240, 13)
    rgb = np.ones((n, n, 3)) * colour("#2c5d63")
    inks = ["#3f7f80", "#356f78", "#4a8a82", "#2f6a70"]         # close to the ground colour: the tape and arrows must read first        # none of them the tape's orange or the arrows' white
    cells = 4
    pick = np.random.default_rng(21)
    for row in range(cells):
        for col in range(cells):
            cx, cy = (col + .5 + pick.uniform(-.18, .18)) * n / cells, (row + .5 + pick.uniform(-.18, .18)) * n / cells
            a, long, wide = pick.uniform(0, math.pi), n / cells * pick.uniform(.22, .36), n / cells * pick.uniform(.035, .06)
            dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
            u, v = dx * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dx * math.sin(a)
            d = np.maximum(np.abs(u) - long, np.abs(v) - wide)
            cover = np.clip(.5 - d / 2.5, 0, 1)[:, :, None]
            rgb = rgb * (1 - cover) + colour(inks[(row * 3 + col) % 4]) * cover
    save("carpet", rgb * (.80 + .20 * loops[:, :, None]) * (.94 + .12 * (fuzz[:, :, None] - .5)))
    save("carpet-nrm", relief(loops * 5 + fuzz * 2, 1)[::2, ::2], True)


def mesh(n=256):
    """Sports mesh: small round holes in rows that step along."""
    y, x = np.mgrid[0:n, 0:n].astype(float)
    cell = n / 16
    u, v = (x / cell + (np.floor(y / cell) % 2) * .5) % 1 - .5, y / cell % 1 - .5
    hole = np.clip((np.hypot(u, v) - .26) * 9, 0, 1)
    save("mesh", np.repeat((.42 + .58 * hole)[:, :, None], 3, 2))
    save("mesh-nrm", relief(hole * 5, 1), True)


os.makedirs(OUT, exist_ok=True)
duvet()
pile()
sheet()
cord()
denim()
carpet()
mesh()
