"""Make the Beach's own surfaces, into art/beach/textures. Plain Python with numpy and Pillow, no Blender:

    python3 art/beach/make_textures.py            all of them
    python3 art/beach/make_textures.py sand       only those named

sand       grains of every tone, a few dark ones and specks of shell, and its relief (sand-nrm): fine enough that no grain is ever
           seen, only that the sand is not paint. Its colour comes from the model's own corners, so this is nearly white.
barnacles  a crust of them on rock or timber, with its relief.
canvas     the weave of a windbreak or a deckchair, with its relief.
rockface   the top of a shelf of rock the sea has worn: pitted, cracked into blocks, with its relief.
churn      dry sand that feet have been through: trails of prints over older ones the wind has softened. For the game, not Blender.
ripple     the ridges a falling tide leaves in damp sand, forking and joining. For the game too.
The last two go straight to src/assets/beach as beach-churn.webp and beach-ripple.webp, and src/beach/beach-sand.ts lays them over the
sand: red and green are how the sand leans across and down the picture (LEAN is a lean of 1 in 1), blue how high it stands.
Each repeats without a seam: everything is drawn on a ring, by way of the picture's own waves (FFT). TILE is how many metres each covers."""
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "textures")
TILE = {"rockface": .6, "sand": .36, "barnacles": .14, "canvas": .05, "churn": 1.5, "ripple": 1.2}
OUT = os.path.join(HERE, "..", "..", "src", "assets", "beach")
LEAN = 1.25                                                             # as `lean` in beach-sand.ts
SIZE = 1024


def cloud(rng, size, low, high, slope=1.0):
    """Noise that repeats: only waves between `low` and `high` cycles across the picture, the longer ones stronger by `slope`."""
    fy, fx = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.rfftfreq(size) * size, indexing="ij")
    f = np.hypot(fx, fy)
    keep = (f >= low) & (f <= high)
    spectrum = (rng.normal(size=f.shape) + 1j * rng.normal(size=f.shape)) * keep / np.maximum(f, 1) ** slope
    out = np.fft.irfft2(spectrum, s=(size, size))
    return out / out.std()


def save(name, rgb):
    Image.fromarray(np.clip(np.rint(rgb * 255), 0, 255).astype(np.uint8)).save(os.path.join(TEX, name + ".png"), optimize=True)
    print(name, rgb.shape)


def relief(high, strong):
    """A picture of which way a surface faces, from how high it stands at each dot."""
    dx, dy = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) * strong, (np.roll(high, -1, 0) - np.roll(high, 1, 0)) * strong
    n = np.stack([-dx, dy, np.ones_like(high)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * .5 + .5


def sand():
    rng = np.random.default_rng(7)
    fine, grain, blotch = cloud(rng, SIZE, 180, 512, .2), cloud(rng, SIZE, 60, 240, .6), cloud(rng, SIZE, 3, 24, 1.2)
    tone = 1 + .075 * fine + .05 * grain + .028 * blotch
    rgb = np.stack([tone * .985, tone * .975, tone * .955], -1)
    # A grain in fifty is dark (ilmenite, weed, a chip of mussel), fewer are white shell or clear quartz, and a very few are rust red.
    luck = rng.random((SIZE, SIZE))
    near = lambda picture: np.maximum.reduce([picture, np.roll(picture, 1, 0) * .5, np.roll(picture, 1, 1) * .5])
    dark, pale, red = near((luck < .016).astype(float)), near(((luck > .016) & (luck < .026)).astype(float)), ((luck > .026) & (luck < .030)).astype(float)
    rgb *= (1 - .46 * dark * rng.uniform(.5, 1, (SIZE, SIZE)))[..., None]
    rgb += (.11 * pale)[..., None]
    rgb *= 1 - red[..., None] * np.array([.05, .30, .45])
    # Warm and cool grains: honey, grey, a little pink.
    hue = cloud(rng, SIZE, 120, 512, .1)
    rgb *= 1 + hue[..., None] * np.array([.018, .0, -.028])
    save("sand", np.clip(rgb, 0, 1))
    save("sand-nrm", relief(fine * .6 + grain * .5 - dark * 1.2, .55))


def barnacles():
    rng = np.random.default_rng(3)
    n, yy, xx = 520, *np.mgrid[0:SIZE, 0:SIZE]
    high, tone = np.zeros((SIZE, SIZE)), np.full((SIZE, SIZE), .30)
    for _ in range(n):
        cx, cy, r = rng.uniform(0, SIZE), rng.uniform(0, SIZE), rng.uniform(13, 30)
        dx, dy = (xx - cx + SIZE / 2) % SIZE - SIZE / 2, (yy - cy + SIZE / 2) % SIZE - SIZE / 2
        far = np.hypot(dx, dy) / r
        a = np.arctan2(dy, dx)
        cone = np.clip(1 - far, 0, 1) ** .7 * (1 + .12 * np.sin(a * 6 + rng.uniform(0, 6))) * r / 30       # six plates
        crater = np.clip(1 - far / .32, 0, 1)                                                          # and the hole it feeds through
        shell = cone * (1 - 1.5 * crater)
        on = shell > high
        high = np.where(on, shell, high)
        tone = np.where(on, np.clip(.60 + .34 * np.clip(1 - far, 0, 1) - .65 * crater + .05 * np.sin(a * 6), .08, 1), tone)
    tone *= 1 + .06 * cloud(rng, SIZE, 40, 300, .4)
    save("barnacles", np.clip(np.stack([tone * 1.0, tone * .985, tone * .93], -1), 0, 1))
    save("barnacles-nrm", relief(high, 9.0))


def canvas():
    size = 256
    y, x = np.mgrid[0:size, 0:size] / size * 2 * np.pi
    threads = 24
    warp, weft = np.sin(x * threads) * .5 + .5, np.sin(y * threads) * .5 + .5
    over = (np.sin(x * threads / 2) * np.sin(y * threads / 2)) > 0                 # which thread lies on top
    high = np.where(over, warp, weft)
    rng = np.random.default_rng(5)
    tone = .90 + .10 * high + .02 * cloud(rng, size, 8, 100, .3)
    save("canvas", np.clip(np.stack([tone] * 3, -1), 0, 1))
    save("canvas-nrm", relief(high, 1.6))


def rockface():
    rng = np.random.default_rng(21)
    yy, xx = np.mgrid[0:SIZE, 0:SIZE] / SIZE

    def cells(n, seed):
        """How far each dot is from the nearest of n spots and from the next nearest, going round the edges."""
        spots, near, next_ = np.random.default_rng(seed).random((n, 2)), np.full((SIZE, SIZE), 9.0), np.full((SIZE, SIZE), 9.0)
        for sx, sy in spots:
            far = np.hypot((xx - sx + .5) % 1 - .5, (yy - sy + .5) % 1 - .5)
            next_ = np.where(far < near, near, np.minimum(next_, far))
            near = np.minimum(near, far)
        return near, next_
    # Joints: the rock is cracked into blocks a hand or two across, and some of those into smaller ones.
    bend = .022 * cloud(rng, SIZE, 3, 14, 1)
    xx, yy = xx + bend, yy + np.roll(bend, 300, 0)
    a, b = cells(6, 1)
    wide = (b - a) * (1 + .5 * cloud(rng, SIZE, 4, 30, 1))
    joint = np.clip(1 - wide / .009, 0, 1) ** 1.5 * np.clip(.75 + .5 * cloud(rng, SIZE, 2, 7, 1), 0, 1)
    a2, b2 = cells(24, 2)
    hair = np.clip(1 - (b2 - a2) / .0035, 0, 1) * np.clip(cloud(rng, SIZE, 2, 9, 1) - .4, 0, 1)
    # Pits, where a softer grain has gone or a limpet has worn its home.
    pits = np.zeros((SIZE, SIZE))
    for _ in range(130):
        cx, cy, r = rng.random(), rng.random(), rng.choice((.004, .006, .009, .014)) * rng.uniform(.7, 1.3)
        far = np.hypot((xx - cx + .5) % 1 - .5, (yy - cy + .5) % 1 - .5) / r
        pits = np.maximum(pits, np.clip(1 - far ** 2, 0, 1) * rng.uniform(.4, 1))
    lumps, rough, fine = cloud(rng, SIZE, 3, 20, 1.3), cloud(rng, SIZE, 20, 120, 1.0), cloud(rng, SIZE, 100, 480, .4)
    high = .42 * lumps + .07 * rough + .008 * fine - 1.0 * joint - .45 * hair - .55 * pits
    tone = 1 + .07 * lumps + .06 * rough + .05 * fine - .30 * joint - .12 * hair - .20 * pits
    tone += .06 * np.clip(blurred(high, 6) - blurred(high, 30), -1, 1)          # paler where it stands proud and the weather gets at it
    warm = cloud(rng, SIZE, 2, 10, 1)
    rgb = np.stack([tone * (1 + .02 * warm), tone, tone * (1 - .03 * warm)], -1) * .93
    save("rockface", np.clip(rgb, 0, 1))
    save("rockface-nrm", relief(blurred(high, 1.4), 7.0))


def blurred(high, dots):
    """Softened, as wind softens sand: by `dots` of the picture, going round its edges."""
    fy, fx = np.meshgrid(np.fft.fftfreq(high.shape[0]), np.fft.rfftfreq(high.shape[1]), indexing="ij")
    return np.fft.irfft2(np.fft.rfft2(high) * np.exp(-2 * (np.pi * dots) ** 2 * (fx ** 2 + fy ** 2)), s=high.shape)


def lie(name, high, deep):
    """Save how sand lies: `high` in metres over a tile. Red and green lean, blue is how high between -deep and deep."""
    step = TILE[name] / high.shape[0]
    du, dv = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / (2 * step), (np.roll(high, -1, 0) - np.roll(high, 1, 0)) / (2 * step)
    print(name, "leans up to", round(float(np.abs(du).max()), 2), "mostly", round(float(np.abs(du).std()), 3), "high", round(float(high.min()), 4), round(float(high.max()), 4))
    rgb = np.stack([.5 - du / (2 * LEAN), .5 - dv / (2 * LEAN), .5 + high / (2 * deep)], -1)
    Image.fromarray(np.clip(np.rint(rgb * 255), 0, 255).astype(np.uint8)).save(os.path.join(OUT, f"beach-{name}.webp"), quality=92, method=6)


def churn():
    rng, tile = np.random.default_rng(11), TILE["churn"]
    yy, xx = np.mgrid[0:SIZE, 0:SIZE] * tile / SIZE

    def print_at(high, x, y, turn, long, wide, deep):
        """One footprint: heel and ball deeper than the arch, the sand it pushed out standing round it, most behind the toes."""
        dx, dy = (xx - x + tile / 2) % tile - tile / 2, (yy - y + tile / 2) % tile - tile / 2
        u, v = dx * np.cos(turn) + dy * np.sin(turn), -dx * np.sin(turn) + dy * np.cos(turn)
        far = np.sqrt((u / long) ** 2 + (v / wide) ** 2)
        dent = np.exp(-far ** 2.6) * (1 + .35 * np.cos(u / long * 2.4) - .2)
        rim = np.exp(-((far - 1.25) / .34) ** 2) * (1 + .5 * u / long / np.maximum(far, .3))
        return high - deep * dent + deep * .34 * rim

    def trails(high, n, deep, slack):
        for _ in range(n):
            x, y, way, step = rng.uniform(0, tile), rng.uniform(0, tile), rng.uniform(0, 2 * np.pi), rng.uniform(.5, .72)
            size = rng.uniform(.72, 1.05)                               # children's feet too
            for k in range(int(rng.uniform(4, 9))):
                way += rng.normal(0, .12)
                side = (k % 2 * 2 - 1) * .075 * size
                px, py = x + k * step * size * np.cos(way) - side * np.sin(way), y + k * step * size * np.sin(way) + side * np.cos(way)
                high = print_at(high, px, py, way + rng.normal(0, slack), .105 * size * rng.uniform(.9, 1.15), .046 * size * rng.uniform(.9, 1.2), deep * rng.uniform(.6, 1.1))
        return high

    high = trails(np.zeros((SIZE, SIZE)), 7, .012, .3)
    for _ in range(40):                                                 # scuffs, knees, where something was put down
        high = print_at(high, rng.uniform(0, tile), rng.uniform(0, tile), rng.uniform(0, 6.28), rng.uniform(.04, .1), rng.uniform(.03, .07), rng.uniform(.004, .012))
    high = blurred(high, 14)                                            # yesterday's, which the wind has been at
    high = trails(high, 6, .012, .2)
    high = blurred(high, 7)
    high = trails(high, 4, .013, .12)                                   # and this morning's
    high = blurred(high, 2.2)
    high += .0011 * cloud(rng, SIZE, 10, 60, 1.1) + .00012 * cloud(rng, SIZE, 60, 300, .6)
    lie("churn", high - high.mean(), .03)


def ripple():
    rng, tile = np.random.default_rng(4), TILE["ripple"]
    fy, fx = np.meshgrid(np.fft.fftfreq(SIZE) * SIZE, np.fft.rfftfreq(SIZE) * SIZE, indexing="ij")
    # Ridges about 6 cm apart that run across the picture, wandering a little: only those waves are kept, and noise does the rest.
    # Where two waves of the noise fall out of step a ridge forks or ends, as real ones do.
    keep = np.exp(-((np.abs(fy) - 19) / 2.6) ** 2 - (fx / 5.5) ** 2)
    wave = np.fft.irfft2((rng.normal(size=fx.shape) + 1j * rng.normal(size=fx.shape)) * keep, s=(SIZE, SIZE))
    wave /= wave.std()
    crest = np.tanh(wave * .9)                                          # evenly high: a faint ridge is still a ridge
    crest = crest + .22 * (crest ** 2 - .5)                             # narrow crests and broad hollows
    step = np.roll(crest, 3, 0)                                         # the lee side steeper than the side the water came up
    crest = .8 * crest + .2 * step
    high = .0042 * crest + .0005 * cloud(rng, SIZE, 4, 20, 1) + .00018 * cloud(rng, SIZE, 80, 300, .5)
    lie("ripple", blurred(high, 1.2), .008)


if __name__ == "__main__":
    os.makedirs(TEX, exist_ok=True)
    for name in sys.argv[1:] or ("sand", "barnacles", "canvas", "rockface", "churn", "ripple"):
        globals()[name]()
