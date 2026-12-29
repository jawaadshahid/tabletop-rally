"""Paint the Nursery's own cloth into textures/. Every one repeats without a seam. Run headless after changing one:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/nursery/make_textures.py

  sheet   cotton printed with stars, moons, clouds and dots        mat    wipe-clean vinyl, quilted, with a small sprig
  knit    rows of knitted stitches                                 felt   pressed wool
"""
import math
import os

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
pick = np.random.default_rng(7)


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
    return np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def star(x, y, r):
    a = (np.arctan2(x, -y) + math.pi / 5) % (2 * math.pi / 5) - math.pi / 5
    d = np.hypot(x, y)
    # A straight line from the tip to the notch, its corners rounded off.
    tip, notch = np.array([r, 0]), np.array([.56 * r * math.cos(math.pi / 5), .56 * r * math.sin(math.pi / 5)])
    px, py = d * np.cos(a), np.abs(d * np.sin(a))
    ex, ey = notch - tip
    return ((px - tip[0]) * -ey + (py - tip[1]) * ex) / math.hypot(ex, ey) * -1


def moon(x, y, r):
    return np.maximum(np.hypot(x, y) - r, .84 * r - np.hypot(x - .42 * r, y + .12 * r))


def cloud(x, y, r):
    d = np.minimum.reduce([np.hypot(x + .62 * r, y - .12 * r) - .38 * r, np.hypot(x + .08 * r, y + .16 * r) - .54 * r, np.hypot(x - .58 * r, y - .06 * r) - .43 * r])
    return np.maximum(d, y - .42 * r)


def cotton(n):
    """Threads over and under one another."""
    y, x = np.mgrid[0:n, 0:n]
    a, b = np.sin(x * math.pi / 2) ** 2, np.sin(y * math.pi / 2) ** 2
    return np.where((x // 2 + y // 2) % 2 == 0, a, b)


def creases(n):
    """Where cotton has been folded and slept on: thin soft ridges that wander, more of them in some places than in others."""
    y, x = np.mgrid[0:n, 0:n].astype(int)
    out = np.zeros((n, n))
    for cells, seed, high in ((3, 41, 1), (5, 43, .7)):
        sway = ((noise(n, 5, seed + 1) - .5) * n * .16).astype(int)
        field = noise(n, cells, seed)[(y + sway) % n, (x + y + sway) % n]    # leaning over, and still the same at both edges
        out += high * np.clip(1 - np.abs(field - .5) / .10, 0, 1) ** 1.3 * (.35 + .65 * noise(n, cells * 2, seed + 2))
    return out * np.clip(noise(n, 3, 51) * 2.2 - .5, 0, 1)


def sheet(n=1024):
    y, x = np.mgrid[0:n, 0:n].astype(float)
    rgb = np.ones((n, n, 3)) * colour("#fbf9f4")
    inks = ["#c3d0d8", "#ecdcb8", "#ebcfc3", "#ccd8c6"]       # pale: what hangs from the mobile must stand out from it
    cells = 6
    for row in range(cells):
        for col in range(cells):
            cx, cy = (col + .5 + (row % 2) * .5 + pick.uniform(-.13, .13)) * n / cells, (row + .5 + pick.uniform(-.13, .13)) * n / cells
            kind = (row * 2 + col * 3 + (row * col) % 3) % 4
            r, a = n / cells * (.17, .15, .19, .055)[kind] * pick.uniform(.88, 1.1), pick.uniform(-.45, .45)
            dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
            u, v = dx * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dx * math.sin(a)
            d = (star, moon, cloud, lambda p, q, k: np.hypot(p, q) - k)[kind](u, v, r)
            d = d + (noise(n, 64, row * 9 + col) - .5) * 3                       # printed by hand, near enough
            ink = colour(inks[(row + 2 * col + kind) % 4])
            cover = np.clip(.5 - d / 1.6, 0, 1)[:, :, None] * (.82 + .12 * noise(n, 48, 90 + col)[:, :, None])
            rgb = rgb * (1 - cover) + ink * cover
    weave = cotton(n)
    save("sheet", rgb * (.965 + .035 * weave[:, :, None]) * (.985 + .015 * noise(n, 7, 3)[:, :, None]))
    save("sheet-nrm", relief(weave * .35 + noise(n, 9, 5) * 5 + noise(n, 21, 6) * 2 + creases(n) * 13, 1)[::2, ::2], True)


def mat(n=512):
    y, x = np.mgrid[0:n, 0:n].astype(float)
    u, v = (x + y) / n * 4 % 1, (x - y) / n * 4 % 1                            # quilted in lozenges
    seam = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    puff = 1 - np.exp(-seam * 9)
    rgb = np.ones((n, n, 3)) * colour("#8fc0b8")
    for k in range(4):
        for j in range(4):
            for shift in (0, .5):
                cx, cy = (k + shift + .25) % 4 * n / 4, (j + shift) % 4 * n / 4
                dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
                for a in (-.75, 0, .75):                                       # three small leaves on each lozenge
                    p, q = dx * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dx * math.sin(a)
                    leaf = np.hypot(p / 3.4, (q + 11) / 9) - 1
                    cover = np.clip(.5 - leaf * 3.2, 0, 1)[:, :, None] * .85
                    rgb = rgb * (1 - cover) + colour("#eef3e6") * cover
    save("mat", rgb * (.86 + .14 * puff[:, :, None]))
    save("mat-nrm", relief(puff * 16 + noise(n, 90, 8) * .5, 1), True)


def knit(n=512, stitches=16):
    y, x = np.mgrid[0:n, 0:n].astype(float)
    cell = n / stitches
    u, v = x / cell % 1, y / cell
    side = np.where(u < .5, u * 2, 2 - u * 2)                                  # two legs of a V, leaning together
    w = (v + side * .62) % 1
    across, along = np.abs(np.where(u < .5, u - .25, u - .75)) * 4, np.abs(w - .5) * 2
    height = np.sqrt(np.clip(1 - across ** 2 * .8, 0, 1)) * np.sqrt(np.clip(1 - along ** 2.6 * .85, 0, 1))
    strands = .5 + .5 * np.sin((w * 3 + across * 1.2) * 2 * math.pi)
    save("knit", np.repeat((.52 + .44 * height + .05 * strands * height + .05 * (noise(n, 170, 4) - .5))[:, :, None], 3, 2))
    save("knit-nrm", relief(height * 9 + strands * .9 + noise(n, 128, 12) * 1.5, 1), True)


def felt(n=512):
    fuzz = sum(noise(n, c, 20 + c) * w for c, w in ((31, .25), (90, .3), (200, .45)))
    save("felt", np.repeat((.86 + .14 * fuzz)[:, :, None], 3, 2))


os.makedirs(OUT, exist_ok=True)
sheet()
mat()
knit()
felt()
