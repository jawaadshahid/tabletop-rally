"""The Supermarket's own surfaces, drawn with numpy: python3 art/supermarket/make_textures.py

  vinyl.png, -nrm, -orm    the shop floor: speckled vinyl tiles 30 cm square, polished, with the scuffs of trolley wheels. 2.4 m a side.
  perf.png, -nrm           the shelves' back panels: cream steel punched with rows of small holes. 20 cm a side.
  mat.png lives in the Nursery; nothing else here needs a picture of its own.

Each repeats without a seam. Colours are sRGB; -orm holds how rough each spot is in green, and -nrm which way it faces."""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
rng = np.random.default_rng(7)


def noise(size, cells, octaves=4, fall=.5):
    """Smooth noise that repeats, about -1 to 1: lumps `size / cells` dots across, and finer ones on top."""
    total, weight = np.zeros((size, size)), 0
    for o in range(octaves):
        n = cells * 2 ** o
        grid = rng.standard_normal((n, n))
        ys, xs = np.meshgrid(np.arange(size) * n / size, np.arange(size) * n / size, indexing="ij")
        x0, y0 = xs.astype(int), ys.astype(int)
        fx, fy = xs - x0, ys - y0
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        a, b = grid[y0 % n, x0 % n], grid[y0 % n, (x0 + 1) % n]
        c, d = grid[(y0 + 1) % n, x0 % n], grid[(y0 + 1) % n, (x0 + 1) % n]
        total += ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) * fall ** o
        weight += fall ** o
    return total / weight


def save(name, rgb):
    Image.fromarray(np.clip(rgb * 255 + .5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + ".png"), optimize=True)


def normals(height, strength):
    """Which way a surface of this height faces, as a picture."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], 2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * .5 + .5


def vinyl(size=2048, tiles=8):
    tile = size // tiles
    ys, xs = np.mgrid[0:size, 0:size]
    tx, ty = xs // tile, ys // tile
    u, v = (xs % tile) / tile, (ys % tile) / tile
    # Each tile is cut from the same roll but laid turned a different way: a shade of its own, and its marbling running along or across.
    shade = rng.uniform(-.018, .018, (tiles, tiles))[ty, tx]
    turned = rng.integers(0, 2, (tiles, tiles))[ty, tx].astype(bool)
    streaks = noise(size, 6, 5, .62)
    marbled = np.where(turned, streaks, streaks.T)
    stretched = np.where(turned, noise(size, 40, 3), noise(size, 40, 3).T)
    base = np.array([.865, .852, .815])                              # a warm off-white
    colour = base + shade[..., None] + .022 * marbled[..., None] * np.array([1, .96, .86]) + .012 * stretched[..., None]
    # Chips of colour pressed into it: most a little darker than the tile, some grey-blue, a few rust.
    for count, radius, ink, strength in ((5200, 2.2, (.60, .58, .54), .5), (2600, 3.0, (.52, .57, .62), .42), (1300, 2.4, (.66, .50, .40), .4), (3800, 1.6, (.97, .97, .95), .5)):
        chips = np.zeros((size, size))
        py, px = rng.integers(0, size, count), rng.integers(0, size, count)
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                chips[(py + dy) % size, (px + dx) % size] = np.maximum(chips[(py + dy) % size, (px + dx) % size], np.clip(1.2 - np.hypot(dx * rng.uniform(.6, 1.4), dy) / radius, 0, 1))
        colour = colour * (1 - strength * chips[..., None]) + np.array(ink) * strength * chips[..., None]
    # The joints: a hair's width, dark with the dirt that the polisher leaves in them.
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) * tile
    joint = np.clip(1 - edge / 1.6, 0, 1)
    grime = np.clip(1 - edge / 9, 0, 1) ** 2 * (.5 + .5 * noise(size, 24, 3))
    colour = colour * (1 - .5 * joint[..., None]) * (1 - .05 * grime[..., None])
    # Where trolleys go: long faint grey scuffs, and the odd black heel mark.
    scuffs = np.zeros((size, size))
    for _ in range(70):
        x, y, a, long = rng.uniform(0, size), rng.uniform(0, size), rng.uniform(0, np.pi), rng.uniform(60, 420)
        wide, dark = rng.uniform(1.2, 3.5), rng.uniform(.12, .5)
        t = np.arange(0, long, .7)
        bend = rng.uniform(-.0012, .0012)
        px = (x + np.cos(a + bend * t) * t) % size
        py = (y + np.sin(a + bend * t) * t) % size
        fade = np.sin(np.pi * t / long) ** .6
        for off in np.arange(-wide, wide + .1, .7):
            qx, qy = (px - np.sin(a) * off).astype(int) % size, (py + np.cos(a) * off).astype(int) % size
            np.maximum.at(scuffs, (qy, qx), dark * fade * (1 - abs(off) / (wide + .5)))
    colour *= (1 - .16 * scuffs[..., None])
    save("vinyl", colour)
    # Polished: shiny, with the dull swirls of the machine's pad, duller in the scuffs and the joints.
    swirl = noise(size, 5, 4, .6)
    rough = .2 + .07 * swirl + .05 * stretched + .25 * scuffs + .34 * joint + .1 * grime
    orm = np.stack([np.ones_like(rough), np.clip(rough, .08, 1), np.zeros_like(rough)], 2)
    save("vinyl-orm", orm)
    height = -1.0 * joint + .05 * noise(size, 160, 2) + .08 * marbled
    save("vinyl-nrm", normals(height, 1.6))


def perf(size=256, holes=16):
    ys, xs = np.mgrid[0:size, 0:size]
    step = size / holes
    cx, cy = (xs % step) - step / 2, (ys % step) - step / 2
    hole = np.clip(1.5 - np.hypot(cx, cy) / (step * .17), 0, 1)
    colour = np.array([.93, .9, .82]) * (1 - .02 * noise(size, 8, 3)[..., None]) * (1 - .78 * hole[..., None])
    save("perf", colour)
    save("perf-nrm", normals(-hole, 2.0))


if __name__ == "__main__":
    vinyl()
    perf()
    print("textures written to", OUT)
