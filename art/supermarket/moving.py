"""What moves in the Supermarket, each a model the game puts where its hazards say (src/supermarket/supermarket-effects.ts): the runaway
trolley, the freezers' lids, the oranges, the shopping on the belt, and the loose sweets and tins. `everything()` makes them all, each
about its own middle at the floor, facing along x. bits.py stands more trolleys in their bay, made the same way."""
import math

import goods
from pieces import Pile, U, Maker, data

HAZARDS = data["hazards"]
WIRE, RED = "#c9ced2", "#d5402a"


def wire(p, a, b, r=.0028, colour=WIRE, finish="wire"):
    """A length of wire or tube from a to b: four-sided, which is round enough at this size."""
    ax, ay, az = a
    bx, by, bz = b
    dx, dy, dz = bx - ax, by - ay, bz - az
    long = math.sqrt(dx * dx + dy * dy + dz * dz) or 1
    ux, uy, uz = dx / long, dy / long, dz / long
    # Two directions square to it and to each other.
    sx, sy, sz = (-uy, ux, 0) if abs(uz) < .9 else (1, 0, 0)
    sl = math.sqrt(sx * sx + sy * sy + sz * sz)
    sx, sy, sz = sx / sl, sy / sl, sz / sl
    tx, ty, tz = uy * sz - uz * sy, uz * sx - ux * sz, ux * sy - uy * sx
    ring = [(r * (sx * c + tx * s), r * (sy * c + ty * s), r * (sz * c + tz * s)) for c, s in ((1, 0), (0, 1), (-1, 0), (0, -1))]
    for i in range(4):
        (x0, y0, z0), (x1, y1, z1) = ring[i], ring[(i + 1) % 4]
        p.face(finish, [(ax + x0, ay + y0, az + z0), (ax + x1, ay + y1, az + z1), (bx + x1, by + y1, bz + z1), (bx + x0, by + y0, bz + z0)], colour, smooth=True)


def trolley_into(m, p, at=(0, 0, 0), turn=0.0, long=.36, wide=.2, r=.045, handle=RED, load=None):
    """A shopping trolley: its wheels `long` and `wide` from its middle, the handle at the back (-x). Wire, from the Pile `p`; wheels and
    plastic from the Maker `m`."""
    cos, sin = math.cos(turn), math.sin(turn)
    q = lambda x, y, z: (at[0] + x * cos - y * sin, at[1] + x * sin + y * cos, at[2] + z)
    tube = lambda a, b, radius=.009, colour=WIRE, finish="wire": wire(p, q(*a), q(*b), radius, colour, finish)
    # Four castors, each in its fork.
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.turned("rubber", "#2a2c30", [(0, 0), (r * .86, 0), (r, .006), (r, .022), (r * .86, .028), (0, .028)], q(sx * long, sy * wide + .014, r), (math.pi / 2, 0, turn), 14)
            m.turned("satin", "#8d9297", [(0, 0), (r * .45, 0), (r * .45, .03), (0, .03)], q(sx * long, sy * wide + .015, r), (math.pi / 2, 0, turn), 8)
            tube((sx * long, sy * wide, r * 1.9), (sx * long, sy * wide, .2), .01)
    # The frame: two rails that rise to the back, and the tray under the basket.
    for sy in (-1, 1):
        tube((long + .06, sy * (wide - .03), .19), (-long - .04, sy * wide, .21), .011)
        tube((-long - .04, sy * wide, .21), (-long - .1, sy * (wide + .03), .98), .011)
        tube((long + .06, sy * (wide - .03), .19), (long + .1, sy * (wide - .05), .52), .009)
    for k in range(6):
        x = -long + .06 + k * (2 * long) / 5
        tube((x, -wide + .01, .2), (x, wide - .01, .2), .004)
    # The basket: wider and higher at the back than the front, of wire all round and underneath.
    back, front, low, high = -long - .08, long + .12, .5, .96
    half = lambda x: (wide + .04) - .05 * (x - back) / (front - back)
    floor = lambda x: low
    top = lambda x: high - .1 * (x - back) / (front - back)
    for sy in (-1, 1):
        for k in range(5):                                 # along each side
            t = k / 4
            tube((back, sy * half(back), floor(back) + (top(back) - floor(back)) * t), (front, sy * half(front), floor(front) + (top(front) - floor(front)) * t), .0035 if 0 < k < 4 else .006)
        for k in range(15):                                # and up it
            x = back + (front - back) * k / 14
            tube((x, sy * half(x), floor(x)), (x, sy * half(x), top(x)), .0028)
    for x, n in ((front, 8), (back, 8)):                   # the two ends
        for k in range(n + 1):
            y = -half(x) + 2 * half(x) * k / n
            tube((x, y, floor(x)), (x, y, top(x)), .0028)
        for k in range(5):
            z = floor(x) + (top(x) - floor(x)) * k / 4
            tube((x, -half(x), z), (x, half(x), z), .0035 if 0 < k < 4 else .006)
    for k in range(13):                                    # underneath
        x = back + (front - back) * (k + .5) / 13
        tube((x, -half(x), low), (x, half(x), low), .0028)
    for k in range(5):
        y = (k / 4 * 2 - 1)
        tube((back, y * half(back), low), (front, y * half(front), low), .0028)
    # The handle, with the shop's name on it, and the flap of the child's seat.
    with m.moved(q(back - .03, 0, .985), turn=turn):
        m.rod("plastic", handle, (0, -wide - .05, 0), (0, wide + .05, 0), .016)
        m.box("plastic", handle, (.05, .07, .035), (.0, wide - .05, -.02), soft=.006)
    with m.moved(q(back + .1, 0, .62), turn=turn, tip=1.15):
        m.box("plastic", handle, (.3, 2 * wide - .02, .008), (0, 0, 0), soft=.003)
    if load:
        load(q)


def trolley():
    m = Maker("trolley", "")
    p = Pile(m)
    spec = HAZARDS["trolley"]

    def shopping(q):                                        # somebody's shopping is still in it
        for name, x, y, turn in (("hoops", .29, .06, 1.42), ("flakes", .15, -.08, 1.7), ("whole", -.1, .1, .2), ("cola", -.16, -.08, 0), ("tomato", .02, -.12, 0), ("beans", .02, .0, 0), ("pizza", -.3, .0, .1)):
            goods.put(p, name, q(x, y, .504), turn)
    trolley_into(m, p, long=spec["halfLong"] * U, wide=spec["halfWide"] * U, r=spec["wheel"] * U, load=shopping)
    p.done()
    return m


def lid():
    """A sliding lid: misted glass in a thin grey frame, with a finger grip along one edge."""
    m, spec = Maker("lid", ""), HAZARDS["lids"]
    long, deep = spec["long"] * U, spec["deep"] * U
    m.box("frost", "#e6f4f8", (long - .012, deep - .012, .006), (0, 0, -.007), soft=0)
    for w, d, at in ((long, .012, (0, deep / 2 - .006)), (long, .012, (0, -deep / 2 + .006)), (.012, deep, (long / 2 - .006, 0)), (.012, deep, (-long / 2 + .006, 0))):
        m.box("satin", "#8d949a", (w, d, .009), (*at, -.008), soft=.002)
    m.box("satin", "#5a6066", (.16, .018, .008), (0, -deep / 2 + .03, 0), soft=.003)
    return m


def orange():
    m, r = Maker("orange", ""), HAZARDS["oranges"]["radius"] * U
    p = Pile(m)
    p.ball("peel", "#f08a1c", r, (0, 0, 0), (1, 1, .96), 7, 12)
    p.lathe("matte", "#4d7a2a", [(.004, 0), (0, .002)], (0, 0, 2 * r * .958), 5)
    p.lathe("matte", "#d9781a", [(.005, 0), (0, -.0015)], (0, 0, .002), 5)
    p.done()
    return m


def shopping(i):
    m = Maker("shopping_" + str(i), "")
    p = Pile(m)
    goods.put(p, ("hoops", "beans", "semi")[i], (0, 0, 0), (.5, 0, -.4)[i])
    p.done()
    return m


def gumball(colour):
    m, r = Maker("gumball_" + colour.lstrip("#"), ""), .014
    p = Pile(m)
    p.ball("gloss", colour, r, (0, 0, 0), rings=6, sides=10)
    p.done()
    return m


def tin(i):
    m = Maker("tin_" + str(i), "")
    p = Pile(m)
    goods.put(p, ("tomato", "beans", "soup", "peach")[i % 4], (0, 0, 0))
    p.done()
    return m


def everything():
    made = [trolley(), lid(), orange(), *(shopping(i) for i in range(len(HAZARDS["belt"]["items"])))]
    colours = sorted({item["c"] for item in data["track"]["loose"] if item["name"].startswith("Gumball")})
    made += [gumball(c) for c in colours]
    made += [tin(int(item["name"].split(".")[1])) for item in data["track"]["loose"] if item["name"].startswith("Tin")]
    return {m.name: m for m in made}
