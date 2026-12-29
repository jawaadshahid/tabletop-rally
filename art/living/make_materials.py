"""Makes the living room's own materials: python3 art/living/make_materials.py writes into art/living/textures/.

parquet   the floor: oak blocks in a herringbone, 70 by 350 mm, waxed and walked on for years. The grain of every block is cut
          from the home office's boards (art/office/textures/planks.png), each from another place. One picture is 2.1 m across.
twill     a woven cloth, for the upholstery, the pillow and the guitar case
basket    split willow, woven over and under, for the hamper and the baskets
hide      leather, with its grain and creases
slate     the hearth: riven flags half a metre across, split along their layers, with worn edges and sandy joints. One picture is 1 m.
Each comes with its relief (-nrm); the floor and the slate also with how dull they are (-orm). Cloth, willow and leather are pale, since the
colour of each thing is put on by its model."""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
rng = np.random.default_rng(29)


def save(name, rgb):
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + ".png"), optimize=True)


def normals(height, strong):
    """The relief of a height picture that repeats, as a normal map (green is up)."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strong
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strong
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def smooth(size, far, power=1.0):
    """Soft noise that repeats, about 0 with a spread of 1: `far` is how big its lumps are, in dots (one number, or down and across)."""
    down, across = (far, far) if np.isscalar(far) else far
    f = np.fft.fft2(rng.normal(size=(size, size)))
    fy, fx = np.fft.fftfreq(size)[:, None], np.fft.fftfreq(size)[None]
    out = np.fft.ifft2(f * np.exp(-2 * (np.pi ** 2) * ((fy * down) ** 2 + (fx * across) ** 2) * power)).real
    return (out - out.mean()) / out.std()


# ------------------------------------------------------------------ the floor
def parquet():
    size, long, cells = 2048, 5, 30                                       # a block is five squares long; 30 squares of 70 mm to a picture
    planks = np.asarray(Image.open(os.path.join(HERE, "..", "office", "textures", "planks.png")).convert("RGB"), float) / 255
    y, x = np.mgrid[0:size, 0:size] + .5
    gx, gy = x / size * cells, y / size * cells
    i, j = np.floor(gx).astype(int), np.floor(gy).astype(int)
    k = (i - j) % (2 * long)
    lying = k < long
    bi, bj = np.where(lying, i - k, i) % cells, np.where(lying, j, j - (2 * long - 1 - k)) % cells
    along = np.where(lying, k + gx - i, (2 * long - 1 - k) + gy - j) / long   # 0 to 1 down the block, and across it
    across = np.where(lying, gy - j, gx - i)
    block = bi + cells * bj + cells * cells * lying
    ids, which = np.unique(block, return_inverse=True)
    which = which.reshape(block.shape)
    n = len(ids)
    # Where on the boards each block is cut: inside one board of the eight, clear of its edges and its knots' worst.
    board, off = rng.integers(0, 8, n), rng.uniform(14, 118, n)
    start, flip = rng.uniform(0, 2048, n), rng.integers(0, 2, n)
    a = np.where(flip[which] == 1, 1 - along, along)
    u = (start[which] + a * 300) % 2048
    v = board[which] * 256 + off[which] + across * 122
    u0, v0 = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = (u - u0)[..., None], (v - v0)[..., None]
    at = lambda p, q: planks[np.minimum(q, 2047), p % 2048]
    wood = (at(u0, v0) * (1 - fu) + at(u0 + 1, v0) * fu) * (1 - fv) + (at(u0, v0 + 1) * (1 - fu) + at(u0 + 1, v0 + 1) * fu) * fv
    tone = wood.mean(-1)
    mean = np.bincount(which.ravel(), tone.ravel()) / np.bincount(which.ravel())
    grain = tone - mean[which]                                            # what is left is the figure alone
    # Old oak under wax: most blocks honey brown, some redder or darker, a few pale ones that were put in later.
    kinds = np.array([(.57, .385, .225), (.52, .34, .19), (.61, .425, .265), (.46, .295, .165), (.53, .33, .19)])
    colour = kinds[rng.choice(5, n, p=[.36, .24, .16, .13, .11])] * rng.normal(1, .055, (n, 1))
    rgb = colour[which] * (1 + 2.5 * grain)[..., None]
    # Fine pores along each block.
    pores_x, pores_y = smooth(size, (.5, 9)), smooth(size, (9, .5))
    pores = np.where(lying, pores_x, pores_y)
    rgb *= (1 - .045 * np.clip(pores, 0, 3))[..., None]
    # The joints: a hair's breadth, filled with years of wax, and each block's edge worn round.
    mm = 70.0
    side = np.minimum(np.minimum(across, 1 - across) * mm, np.minimum(along, 1 - along) * mm * long)
    joint = np.clip(1.15 - side / .75, 0, 1)
    worn = np.exp(-side / 2.6)
    rgb = rgb * (1 - .72 * joint)[..., None] * (1 - .16 * worn)[..., None]
    # Scuffs, and the wax worn thin in patches.
    wear = smooth(size, 90)
    rgb *= (1 + .035 * wear)[..., None]
    level = rng.normal(0, .35, n)[which]                                  # no two blocks lie quite level
    height = -2.2 * joint - .8 * worn + .5 * grain * 6 - .12 * np.clip(pores, 0, 3) + level * (1 - joint)
    save("parquet", rgb)
    save("parquet-nrm", normals(height, .33))
    rough = np.clip(.40 + .055 * wear - .5 * grain + .3 * joint + rng.normal(0, .03, n)[which] + .02 * pores, .2, .9)
    dull = np.stack([1 - .5 * joint, rough, np.zeros_like(rough)], -1)
    save("parquet-orm", dull.reshape(size // 2, 2, size // 2, 2, 3).mean((1, 3)))


# ------------------------------------------------------------------ cloth, willow and leather
def twill():
    """Two threads over, two under, one step along in every row."""
    size, threads = 512, 64
    y, x = np.mgrid[0:size, 0:size] / size * threads
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - i - .5, y - j - .5
    over = (i + j) % 4 < 2                                                # the warp on top, or the weft
    up = np.where(over, np.cos(fx * np.pi) ** .7, np.cos(fy * np.pi) ** .7)
    warp, weft = rng.normal(0, 1, threads), rng.normal(0, 1, threads)
    fleck = np.where(over, warp[i % threads], weft[j % threads])
    fuzz = smooth(size, 1.0)
    shade = (.60 + .30 * up) * (1 + .045 * fleck + .03 * fuzz) * np.where(over, 1.04, .95)
    save("twill", np.repeat(shade[..., None], 3, -1))
    save("twill-nrm", normals(up + .1 * fuzz, 1.1))


def basket():
    """Split willow round upright stakes: over one and under the next, the other way in the next row."""
    size, rows, stakes = 512, 16, 8
    y, x = np.mgrid[0:size, 0:size] / size
    row = np.floor(y * rows).astype(int)
    fy = y * rows - row - .5
    phase = np.cos((x * stakes + row % 2) * np.pi)                        # 1 where the cane is out in front, -1 behind a stake
    cane = np.clip(1 - (np.abs(fy) * 2.15) ** 2, 0, 1) ** .5
    near = np.abs(((x * stakes + .5) % 1) - .5) * 2                       # 0 at a stake
    stake = np.clip(1 - (near / .3) ** 2, 0, 1) ** .5
    height = np.maximum(cane * (.62 + .38 * phase), stake * .55)
    fibre = smooth(size, (.6, 14))
    tone = rng.normal(0, 1, rows)[row]
    shade = (.34 + .58 * height) * (1 + .05 * fibre + .055 * tone)
    warm = np.stack([shade, shade * (.985 - .02 * tone / 2), shade * .95], -1)
    save("basket", warm)
    save("basket-nrm", normals(height + .02 * fibre, 3.2))


def hide():
    """Leather: little pebbles between fine creases, and a few long folds."""
    size, count = 512, 1500
    p = rng.uniform(0, size, (count, 2))
    near, second = np.full((size, size), 1e9), np.full((size, size), 1e9)
    y, x = np.mgrid[0:size, 0:size]
    for a, b in p:
        dy, dx = np.abs(y - a), np.abs(x - b)
        dy, dx = np.minimum(dy, size - dy), np.minimum(dx, size - dx)
        d = np.sqrt(dx * dx + dy * dy)
        second = np.where(d < near, near, np.minimum(second, d))
        near = np.minimum(near, d)
    crease = np.exp(-(second - near) / 1.6)
    fold = np.exp(-np.abs(smooth(size, 34)) * 16) * np.clip(smooth(size, 60) + .4, 0, 1)
    shade = .88 * (1 - .07 * crease) * (1 - .12 * fold) * (1 + .012 * smooth(size, 40))
    save("hide", np.repeat(shade[..., None], 3, -1))
    save("hide-nrm", normals(-crease - 1.1 * fold, 1.0))


# ------------------------------------------------------------------ stone
def slate():
    """Riven slate: a flag splits along its layers, so its face is flat shelves with ragged little cliffs between them."""
    size = 1024
    y, x = np.mgrid[0:size, 0:size] / size
    row = np.floor(y * 2).astype(int)
    fx, fy = (x * 2 + .5 * row) % 2, y * 2
    flag = np.floor(fx).astype(int) + 2 * row                              # four flags to a picture, the second row half a flag along
    mm = 500.0
    ragged = .9 * smooth(size, 5) + .5 * smooth(size, 1.6)
    side = np.minimum(np.minimum(fx % 1, 1 - fx % 1), np.minimum(fy % 1, 1 - fy % 1)) * mm + ragged
    joint = np.clip((4.2 - side) / 1.6, 0, 1)
    worn = np.exp(-np.maximum(side - 4, 0) / 5)
    # The layers: the contours of a lumpy field, pulled out along the grain and torn at their edges, each flag its own.
    field = np.zeros((size, size))
    for k in range(4):
        lie = (150, 60) if k % 2 else (60, 150)
        one = .72 * smooth(size, lie) + .22 * smooth(size, 24) + .05 * smooth(size, 6) + .03 * smooth(size, 1.5)
        field = np.where(flag == k, one * (1.0, 1.35, .8, 1.15)[k], field)
    level = field * 1.7
    step = np.floor(level) + np.clip((level % 1 - .90) / .10, 0, 1)
    cliff = np.exp(-np.abs(level % 1 - .95) / .05)
    fine, dust, broad = smooth(size, (.7, 2.6)), smooth(size, .8), smooth(size, 70)
    chips = np.clip(smooth(size, 3) - 2.5, 0, 1)
    height = 2.2 * step + .20 * fine + .12 * smooth(size, 4) + .10 * dust - 1.4 * chips - 9 * joint - 2.4 * worn
    tone = np.array([[.70, .74, .80], [.76, .74, .77], [.66, .73, .73], [.80, .80, .81]])[flag]
    shade = 1 + .05 * (step - step.mean()) + .035 * broad + .035 * fine + .03 * dust - .16 * cliff + .09 * worn * (1 - joint) - .2 * chips
    rust = np.clip(smooth(size, (26, 40)) - 1.05, 0, 1) * np.clip(.7 + .5 * smooth(size, 3), 0, 1)
    rgb = tone * shade[..., None] * (1 - rust[..., None] * np.array([-.03, .035, .10]))
    vein = np.exp(-np.abs(smooth(size, (90, 40)) - .5) * 70) * np.clip(broad, 0, 1)
    rgb += .10 * vein[..., None]
    rgb = rgb * (1 - joint)[..., None] + (np.array([.44, .41, .37]) * (1 + .08 * dust)[..., None]) * joint[..., None]
    save("slate", rgb)
    save("slate-nrm", normals(height, .26))
    rough = np.clip(.50 + .05 * broad + .05 * fine + .16 * cliff + .42 * joint - .05 * worn, .3, .97)
    dull = np.stack([1 - .55 * joint - .2 * cliff, rough, np.zeros_like(rough)], -1)
    save("slate-orm", dull.reshape(size // 2, 2, size // 2, 2, 3).mean((1, 3)))


if __name__ == "__main__":
    for make in (parquet, twill, basket, hide, slate):
        make()
        print(make.__name__)
