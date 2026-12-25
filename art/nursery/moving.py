"""What moves in the Nursery. Each thing hangs from the point the game places it by (src/nursery/nursery-render.ts)."""
import math

import bmesh
from mathutils import Matrix, Vector

import making
from making import FRONT, U, Maker, ring, toned
from pieces import BEECH, OAK, data, grid, mixed, sculpt, wrapped                                     # noqa: E402

MADE = {}
SKIN, ROSY = "#efc0a2", "#e2917c"


def start(name):
    MADE[name] = Maker(name, "")
    return MADE[name]


# ------------------------------------------------------------------ the mobile
def mobile_parts():
    """Each hangs from its own middle: the shapes from the mattress up, the cross from where it turns."""
    hub = data["hazards"]["mobile"]
    m = start("Mobile")
    arm = hub["arm"] * U
    for turn in (0, math.pi / 2):
        a = Vector((math.cos(turn), math.sin(turn), 0))
        m.rod("timber", BEECH, -a * (arm + .008), a * (arm + .008), .0048, 12)
        for e in (-1, 1):
            m.pebble("satin", ("#d9835f", "#6f96a0")[turn > 0], (.018, .018, .018), a * e * (arm + .010) - Vector((0, 0, .009)), square=0, cuts=4)
    m.turned("satin", "#e6b451", [(0, -.010), (.016, -.008), (.019, 0), (.016, .008), (0, .010)], sides=20)
    r = hub["radius"] * U * .96

    def outline_of(kind):
        n, out = 72, []
        for k in range(n):
            a = 2 * math.pi * k / n
            if kind == "star":
                t = abs((a / (2 * math.pi / 5)) % 1 - .5) * 2
                q = r * (.60 + .40 * (3 * t * t - 2 * t ** 3))
                out.append((q * math.cos(a), q * math.sin(a)))
            elif kind == "cloud":
                blobs = ((-.52, -.14, .40), (-.05, .16, .56), (.50, -.08, .43), (0, -.24, .36))
                q = max((r * (bx * math.cos(a) + by * math.sin(a) + math.sqrt(max(0, br ** 2 - (bx * math.sin(a) - by * math.cos(a)) ** 2))) if br ** 2 > (bx * math.sin(a) - by * math.cos(a)) ** 2 else 0) for bx, by, br in blobs)
                out.append((q * math.cos(a), max(q * math.sin(a), -.50 * r)))
            elif kind == "moon":
                half = n // 2
                if k < half:
                    b = math.radians(50) + math.radians(260) * k / half
                    out.append((r * math.cos(b), r * math.sin(b)))
                else:
                    b = math.radians(-66) - math.radians(228) * (k - half) / half
                    out.append((r * (.36 + .72 * math.cos(b)), r * .80 * math.sin(b)))
            else:                                                       # a heart
                x, y = 16 * math.sin(a) ** 3, 13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)
                out.append((x / 17.5 * r, (y + 2) / 17.5 * r))
        return out
    for i, (kind, colour, thread) in enumerate((("star", "#e6b451", "#fff3d6"), ("cloud", "#8db3c6", "#ffffff"), ("heart", "#d9785f", "#ffe3d6"), ("moon", "#f0e6cf", "#c79f62"))):
        m, thick, low = start(f"Felt {i}"), .022, 4 * U
        outline = outline_of(kind)
        cx, cy = (sum(p[k] for p in outline) / len(outline) for k in (0, 1))
        if kind == "moon":
            cx = -.55 * r
        shrink = lambda f: [(cx + (x - cx) * f, cy + (y - cy) * f) for x, y in outline]
        if kind == "moon":                                              # too bent to shrink towards a point
            shrink = lambda f: [(x - (x - .64 * r * math.cos(math.atan2(y, x)) * 1.0) * (1 - f), y - (y - .80 * r * math.sin(math.atan2(y, x))) * (1 - f)) for x, y in outline]
        steps = [(.90, 0), (.975, .12), (1, .5), (.975, .88), (.90, 1), (.55, 1.13)]
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        rims = [[bm.verts.new((x, y, low + thick * h)) for x, y in shrink(f)] for f, h in steps]
        for a, b in zip(rims, rims[1:]):
            for k in range(len(a)):
                bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
        bm.faces.new(rims[0])
        bmesh.ops.triangulate(bm, faces=[bm.faces.new(rims[-1])])
        bm.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            for loop in f.loops:
                loop[layer].uv = (loop.vert.co.x + loop.vert.co.z) / .1, (loop.vert.co.y + loop.vert.co.z) / .1
        m.add(bm, "felt", colour, own_uv=True)
        stitch = shrink(.82)
        for k in range(0, len(stitch), 3):                              # running stitch round the edge
            (ax, ay), (bx, by) = stitch[k], stitch[(k + 2) % len(stitch)]
            if math.dist((ax, ay), (bx, by)) < r * .5:
                m.rod("satin", thread, (ax, ay, low + thick * 1.05), (bx, by, low + thick * 1.05), .0011, 5)
        px, py = (-.72 * r, 0) if kind == "moon" else (0, 0)
        m.rod("satin", "#f3ecdc", (px, py, low + thick), (0, 0, 175 * U), .0009, 5)
        m.pebble("satin", ("#6f96a0", "#d9835f", "#e6b451", "#a5bd97")[i], (.013, .013, .013), (0, 0, .150), square=0, cuts=3)


# ------------------------------------------------------------------ the baby
def baby():
    """It lies on its front, head to the right along x, its face turned to the room. Everything hangs from the middle of its head, but
    the body, which stands on the mattress .165 behind that. A hand hangs from its wrist, its fingers along x."""
    m = start("Baby body")
    # A sleepsuit: a round back, a padded bottom, knees tucked under.
    suit = [((.045, 0, .056), (.068, .060, .050)), ((-.03, 0, .060), (.080, .062, .054)), ((-.115, 0, .066), (.074, .068, .062)), ((.105, 0, .054), (.040, .046, .040))]
    for k in (-1, 1):
        suit += [((.075, k * .056, .040), (.038, .025, .026)), ((-.135, k * .048, .034), (.052, .030, .031), (0, 0, k * .2)), ((-.195, k * .040, .024), (.036, .020, .021))]
    sculpt(m, "knit", suit, .0045, "#a9c3b4", faces=4200, tile=.085)
    m.hose("knit", "#f0e8d8", [(.128 + .004 * math.cos(a), .036 * math.cos(a), .056 + .034 * math.sin(a)) for a in (i * math.pi / 12 for i in range(24))], .0075, sides=8, closed=True)
    for x in (.070, .034, -.002):                                       # buttons down its back
        m.turned("satin", "#e6b451", [(0, 0), (.0066, 0), (.0066, .0016), (.0052, .0030), (0, .0024)], (x, 0, .1052 + .012 * (.070 - x) / .1), sides=14)
    # A striped blanket, tucked round it: at each place along it, half an oval a little bigger than what is under it.
    shape = [(-.035, .070, .121), (-.075, .080, .134), (-.115, .084, .139), (-.150, .085, .126), (-.185, .080, .092), (-.215, .074, .060), (-.238, .066, .046), (-.250, .058, .030), (-.254, .050, .004)]
    line = making.curved([Vector(p) for p in shape], 4)
    rows, tints, run = [], [], 0
    bands = ["#f3ead8"] * 3 + ["#dd9a7c"] * 2 + ["#f3ead8"] * 2 + ["#e8bf72"] * 2
    for i, p in enumerate(line):
        run += (p - line[i - 1]).length if i else 0
        row = []
        for j in range(41):
            a = math.pi * j / 40
            fold = 1 + .035 * math.sin(a * 9 + 40 * p.x) * abs(math.cos(a)) + .018 * math.sin(a * 4 + p.x * 90)
            y, z = -p.y * math.cos(a) * fold, p.z * math.sin(a) ** .8 * fold
            if j in (0, 40):
                y, z = y * 1.10, .001                                   # its edge lies out on the sheet
            row.append((Vector((p.x + .005 * math.sin(a * 5), y, max(.001, z))), (a * .085, run)))
        rows.append(row)
        tints.append(bands[i % len(bands)])
    grid(m, "knit", "#ffffff", rows, tints=tints)
    m.hose("knit", "#f3ead8", [p for p, _ in rows[0]], .0060, sides=8)

    # The head, its face to the player and turned up a little.
    def held(name):
        m = start(name)
        m.at = m.at @ Matrix.Rotation(-.62, 4, "X")
        return m
    m = held("Baby head")
    skull = [((0, .010, .010), (.065, .066, .061)), ((0, -.020, -.014), (.054, .043, .040)), ((0, -.036, .020), (.046, .024, .028)), ((0, -.043, -.040), (.017, .014, .012))]
    for k in (-1, 1):
        skull += [((k * .031, -.041, -.021), (.0215, .0195, .0195)), ((k * .064, .006, -.004), (.007, .013, .017), (0, 0, k * .4)), ((k * .069, .009, .002), (.0045, .010, .011))]
    skull += [((0, -.0655, -.0085), (.0070, .0065, .0058)), ((0, -.0595, -.0285), (.0105, .0050, .0036)), ((0, -.0580, -.0345), (.0085, .0050, .0036))]

    def blush(p):
        cheek = sum(math.exp(-((p.x - k * .036) ** 2 + (p.y + .056) ** 2 + (p.z + .020) ** 2) / .00022) for k in (-1, 1))
        lips = math.exp(-(p.x / .0105) ** 4 - ((p.z + .0315) / .0058) ** 4) * (p.y < -.055)
        tip = math.exp(-(p.x ** 2 + (p.y + .070) ** 2 + (p.z + .0085) ** 2) / .00005)
        ears = max(0, abs(p.x) - .066) / .010
        return mixed(mixed(SKIN, ROSY, .50 * cheek + .25 * tip + .35 * min(1, ears)), "#cf7467", .8 * lips)
    sculpt(m, "satin", skull, .0025, SKIN, smooth=3, faces=6000, paint=blush)
    # Fine hair, brushed round from a crown, and one curl that will not lie down.
    hair = [((0, .019, .017), (.0655, .0640, .0600)), ((0, .044, .004), (.056, .040, .052)), ((.012, -.026, .058), (.026, .020, .012), (.45, 0, .5)), ((-.008, -.036, .052), (.016, .012, .009), (.6, 0, .2))]
    sculpt(m, "hair", hair, .0032, "#8a5b3c", smooth=3, faces=2400, paint=lambda p: mixed("#7b4f33", "#a87450", .5 + .5 * math.sin(math.atan2(p.x, p.y - .01) * 17 + 30 * math.hypot(p.x, p.y))))
    curl = making.curved([Vector((.004, -.012, .070)), Vector((.008, -.022, .082)), Vector((.018, -.024, .088)), Vector((.024, -.014, .086)), Vector((.018, -.008, .082))], 5)
    m.hose("hair", "#8a5b3c", curl, [.0058 - .0044 * i / (len(curl) - 1) for i in range(len(curl))], sides=8)
    for k in (-1, 1):                                                   # brows, hardly there: raised in the middle, never cross
        m.hose("hair", "#b07d58", [(k * (.0150 + .0145 * t), -.0590 + .0080 * t * t, .0250 - .0045 * t * t) for t in (i / 5 for i in range(6))], .0011, sides=5)

    m = held("Baby awake")
    for k in (-1, 1):
        way = Vector((k * .28, -1, .02)).normalized()
        spot = Vector((k * .0235, -.0530, .0045))
        tilt = way.to_track_quat("Z", "Y").to_euler()
        m.pebble("gloss", "#fbf8f2", (.0230, .0230, .0125), spot, square=0, turn=tilt, cuts=6)
        face = spot + way * .0112
        m.turned("gloss", "#5f86a0", [(0, .0014), (.0056, .0010), (.0084, -.0006)], face, tilt, sides=22)
        m.turned("gloss", "#17120f", [(0, .0019), (.0052, .0014)], face, tilt, sides=18)
        m.pebble("lit", "#ffffff", (.0034, .0034, .0018), face + way * .0014 + Vector((-.0024, 0, .0032)), square=0, turn=tilt, cuts=2)
        m.hose("hair", "#6d4630", [spot + Vector((k * .0126 * math.cos(a), 0, .0120 * math.sin(a) + .0006)) + way * (.0075 - .0035 * abs(math.cos(a))) for a in (math.pi * (i / 10) for i in range(11))], .0010, sides=5)
    m = held("Baby asleep")
    for k in (-1, 1):
        spot, way = Vector((k * .0235, -.0530, .0025)), Vector((k * .28, -1, .02)).normalized()
        m.pebble("satin", toned(SKIN, .985), (.0225, .0225, .0105), spot, square=0, turn=way.to_track_quat("Z", "Y").to_euler(), cuts=6)
        lash = [spot + Vector((k * .0118 * math.cos(a), 0, -.0050 * math.sin(a) - .0008)) + way * (.0104 - .0046 * abs(math.cos(a))) for a in (math.pi * i / 10 for i in range(11))]
        m.hose("hair", "#6d4630", lash, .0012, sides=5)

    for name, curl, spread in (("Hand open", .10, 1.0), ("Hand half", .55, .55), ("Hand grip", 1.05, .25)):
        # Palm down: short fingers, tapering, with dimples where the knuckles are.
        m = start(name)
        blobs = [((.014, 0, 0), (.022, .021, .0125)), ((.027, .004, -.001), (.015, .021, .0115)), ((-.006, 0, 0), (.018, .0140, .0125))]
        for i, y in enumerate((-.0165, -.0055, .0058, .0165)):
            aim, bend, p = (i - 1.5) * .17 * spread, 0, Vector((.034 - .0035 * abs(i - 1.4), y, 0))
            for j, (long, thick) in enumerate(((.0115, .0068), (.0100, .0062), (.0080, .0055))):
                bend += curl * (.55, .9, .7)[j]
                way = Vector((math.cos(aim) * math.cos(bend), math.sin(aim) * math.cos(bend), -math.sin(bend)))
                blobs += [(p + way * long * t, thick) for t in (.25, .75)]
                p = p + way * long
        p = Vector((.004, -.017, -.002))
        for j, (long, thick) in enumerate(((.012, .0080), (.011, .0068), (.008, .0058))):
            a = -1.05 * (.45 + .55 * spread) + .42 * j * curl
            way = Vector((math.cos(a), math.sin(a), -.35 * curl)).normalized()
            blobs += [(p + way * long * t, thick) for t in (.25, .75)]
            p = p + way * long
        sculpt(m, "satin", blobs, .0019, SKIN, smooth=2, faces=2600, paint=lambda p: mixed(SKIN, ROSY, .42 * max(0, min(1, (p.x - .030) / .035))))


# ------------------------------------------------------------------ shapes these share
def beam(m, material, colour, line, wide, high, up=Vector((0, 0, 1)), soft=.25):
    """A bar with rounded edges along a line: `wide` across it, `high` towards `up`."""
    line = [Vector(p) for p in line]
    c = soft * min(wide, high)
    corner = [(sx * (wide / 2 - c) + c * math.cos(a), sy * (high / 2 - c) + c * math.sin(a)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in (math.radians(a0 + t) for t in (0, 45, 90))]
    bm, rows, run = bmesh.new(), [], 0
    layer = bm.loops.layers.uv.new("UVMap")
    along = []
    for i, p in enumerate(line):
        ahead = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        side = ahead.cross(up).normalized()
        top = side.cross(ahead)
        run += (p - line[i - 1]).length if i else 0
        along.append(run)
        rows.append([bm.verts.new(p + side * u + top * v) for u, v in corner])
    n = len(corner)
    for i in range(len(rows) - 1):
        for k in range(n):
            f = bm.faces.new((rows[i][k], rows[i][(k + 1) % n], rows[i + 1][(k + 1) % n], rows[i + 1][k]))
            for loop, (r, c) in zip(f.loops, ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k))):
                loop[layer].uv = along[r] / 1.4, .2 + c * .012
    for row in (rows[0], rows[-1]):
        bm.faces.new(row)
    return m.add(bm, material, colour, own_uv=True)


# ------------------------------------------------------------------ the rocking horse
def horse():
    """It hangs from the line it tips about, on the floor; its head and the front of its rockers reach out over the road (away from the player)."""
    m = start("Rocking horse")
    apart = data["hazards"]["horse"]["apart"] * U
    coat, mane, red = "#efe5d3", "#8c5a3a", "#c9584a"
    # y here runs away from the player: the front.
    for k in (-1, 1):
        curve = [Vector((k * apart, .225, .021)), Vector((k * apart, .12, .018)), Vector((k * apart, 0, .018)), Vector((k * apart, -.12, .020)), Vector((k * apart, -.22, .028)), Vector((k * apart, -.32, .046)), Vector((k * apart, -.40, .072))]
        beam(m, "timber", OAK, making.curved(curve, 5), .022, .030)
        m.pebble("timber", OAK, (.026, .034, .034), (k * apart, .228, .005), square=.2, cuts=5)
    for y, z in ((.10, .038), (-.05, .038), (-.24, .050)):
        m.box("timber", BEECH, (2 * apart + .02, .032, .012), (0, y, z), .004, steps=2)
    # Its body, neck and head, all of a piece, and legs that end in dark hooves.
    body = [((0, -.30, .285), (.062, .145, .068)), ((0, -.41, .290), (.064, .070, .070)), ((0, -.18, .292), (.060, .070, .070))]
    for t in range(6):
        f = t / 5
        body.append(((0, -.155 + .080 * f, .335 + .115 * f), (.044 - .012 * f, .062 - .018 * f, .046 - .006 * f)))
    body += [((0, -.055, .470), (.034, .044, .038)), ((0, -.020, .452), (.028, .042, .029)), ((0, .022, .430), (.024, .030, .024)), ((0, .040, .424), (.023, .020, .021))]
    legs = []
    for k in (-1, 1):
        for y0, y1 in ((-.18, -.05), (-.41, -.50 + .26)):
            hip, foot = Vector((k * .040, y0, .27)), Vector((k * (apart - .008), y1 if y0 > -.3 else -.42, .060))
            for t in range(19):
                f = t / 18
                p = hip.lerp(foot, f)
                r = .034 * (1 - f) + .016 * f + .004 * math.exp(-((f - .55) / .1) ** 2)
                body.append((p, r))
            legs.append(foot)
    dapple = lambda p: mixed(coat, "#cdbda3", .55 * max(0, math.sin(p.y * 95 + 2 * math.sin(p.z * 60)) * math.sin(p.z * 88 + p.x * 70)) * (p.y < -.12) + .5 * max(0, .10 - p.z) / .04)
    sculpt(m, "satin", body, .0065, coat, smooth=5, faces=4600, paint=dapple)
    for p in legs:
        m.turned("satin", "#4a3a30", [(0, -.026), (.023, -.026), (.021, -.004), (.017, .004), (0, .004)], p, sides=16)
    for k in (-1, 1):
        wrapped(m, "felt", coat, (k * .021, -.075, .512), (.008, .013, .026), turn=(.25, k * .25, 0), n=8)
        m.pebble("gloss", "#221a16", (.013, .013, .012), (k * .0305, -.030, .462), square=0, cuts=3)
        m.pebble("satin", "#6d4a3c", (.006, .007, .006), (k * .0165, .052, .432), square=0, cuts=2)
    # Mane, forelock and tail in thick wool.
    for i in range(17):
        f = i / 16
        root = Vector((0, -.195 + .125 * f, .372 + .128 * f))
        for k in (-1, 1):
            out = [root, root + Vector((k * .028, -.016, .008)), root + Vector((k * (.047 - .008 * f), -.026, -.022)), root + Vector((k * (.050 - .010 * f), -.030 + .006 * math.sin(i * 2), -.056 - .008 * math.sin(i * 3)))]
            m.hose("knit", toned(mane, .92 + .16 * ((i * 7 + (k > 0)) % 5) / 4), making.curved(out, 2), .0060, sides=5)
    for i in range(6):
        a = -.5 + i * .2
        m.hose("knit", toned(mane, 1.05), making.curved([Vector((0, -.075, .505)), Vector((.02 * math.sin(a * 3), -.045, .512)), Vector((.030 * math.sin(a * 3), -.018, .492)), Vector((.032 * math.sin(a * 3), -.004, .474))], 3), .0050, sides=6)
    for i in range(12):
        a = i * math.pi / 6
        m.hose("knit", toned(mane, .92 + .04 * (i % 5)), making.curved([Vector((.005 * math.cos(a), -.470, .325)), Vector((.014 * math.cos(a), -.515, .335 + .010 * math.sin(a))), Vector((.026 * math.cos(a), -.550, .270 + .012 * math.sin(a))), Vector((.020 * math.cos(a), -.555 + .014 * math.sin(a), .175 + .014 * math.sin(i * 5)))], 3), .0070, sides=5)
    # A felt saddle on a blanket, with its girth, and a bridle.
    for rx, half, z, colour in ((.070, .085, .0, "#5f8f98"), (.074, .062, .004, red)):
        rows = [[(Vector((rx * math.sin(a), -.295 + y, .285 + z + (rx + .004) * math.cos(a) + .30 * y * y * 6)), (a * rx, y)) for a in (math.radians(-104 + 208 * j / 20) for j in range(21))] for y in (half * (2 * i / 8 - 1) for i in range(9))]
        grid(m, "felt", colour, rows)
        m.hose("satin", "#f0dcae", [p for p, _ in rows[0]], .0022, sides=5)
        m.hose("satin", "#f0dcae", [p for p, _ in rows[-1]], .0022, sides=5)
    m.pebble("felt", red, (.070, .030, .034), (0, -.350, .352), square=.3, cuts=5)
    m.pebble("felt", red, (.040, .024, .028), (0, -.240, .355), square=.2, cuts=5)
    for y, z, rx, rz in ((.012, .433, .0285, .0290), (-.052, .468, .0365, .0420)):
        m.hose("satin", "#7a4630", [(rx * math.cos(a), y - .010 * math.sin(a), z + rz * math.sin(a)) for a in (i * math.pi / 10 for i in range(20))], .0032, sides=6, closed=True)
    for k in (-1, 1):
        m.hose("satin", "#7a4630", making.curved([Vector((k * .029, .010, .430)), Vector((k * .045, -.07, .40)), Vector((k * .036, -.17, .395)), Vector((0, -.235, .385))], 4), .0028, sides=6)
        m.turned("alloy", "#d9b25a", [(0, .003), (.0065, .002), (.0075, 0)], (k * .0290, .012, .434), (0, k * math.pi / 2, 0), sides=14)
        m.rod("timber", BEECH, (0, -.112, .432), (k * .092, -.112, .432), .0085, 14)      # handles


# ------------------------------------------------------------------ the train and its crossing
def train():
    """A wooden train: each part hangs from the floor under its middle, its front along x."""
    u = U
    for i, (name, paint) in enumerate((("Engine", "#c8483c"), ("Wagon 1", "#4d86b0"), ("Wagon 2", "#e3ae45"))):
        m = start(name)
        m.box("timber", BEECH, (64 * u, 34 * u, 7 * u), (0, 0, 9 * u), .003, steps=2)
        for x in (-17, 17):
            m.rod("steel", "#b9bcbe", (x * u, -21 * u, 8 * u), (x * u, 21 * u, 8 * u), .0025, 8)
            for k in (-1, 1):
                m.turned("satin", "#3a3d42", [(0, -.0035), (8 * u, -.0035), (8 * u, .0030), (6.4 * u, .0042), (5.8 * u, .0028), (0, .0028)], (x * u, k * 18.6 * u, 8 * u), (-k * math.pi / 2, 0, 0), sides=22)
                m.turned("satin", "#efe2c4", [(0, .0060), (.0036, .0055), (.0046, .0025)], (x * u, k * 18.6 * u, 8 * u), (-k * math.pi / 2, 0, 0), sides=12)
        for e in (-1, 1):                                               # magnets
            m.turned("alloy", "#c9ccd0", [(0, .004), (.0055, .004), (.0065, 0)], (e * 32 * u, 0, 12.5 * u), (0, e * math.pi / 2, 0), sides=14)
        if i == 0:
            m.rod("satin", paint, (-6 * u, 0, 26 * u), (29 * u, 0, 26 * u), 11 * u, 28, soft=.003)
            m.turned("satin", "#2f3338", [(11.6 * u, -.003), (11.6 * u, .003), (9 * u, .006), (0, .007)], (28 * u, 0, 26 * u), (0, math.pi / 2, 0), sides=26)
            m.box("satin", paint, (24 * u, 33 * u, 24 * u), (-17 * u, 0, 16 * u), .004, steps=2)
            m.box("satin", "#2f3338", (30 * u, 40 * u, 4.5 * u), (-17 * u, 0, 43.5 * u), .004, steps=3, corner=.008)
            for k in (-1, 1):
                m.box("satin", "#f7edd3", (13 * u, .002, 11 * u), (-17 * u, k * 16.6 * u, 28 * u), .0006, corner=.003)
            m.turned("satin", "#2f3338", [(4.2 * u, 0), (3.8 * u, 8 * u), (5.6 * u, 12 * u), (5.6 * u, 14 * u), (3.6 * u, 14 * u), (3.4 * u, 9 * u), (0, 9 * u)], (20 * u, 0, 35 * u), sides=20)
            m.turned("alloy", "#dcb05a", [(5 * u, 0), (5 * u, 3 * u), (3.6 * u, 6.4 * u), (0, 7.6 * u)], (5 * u, 0, 35 * u), sides=20)
            m.turned("lit", "#fff3c8", [(0, .003), (.004, .0025), (.0055, 0)], (30.6 * u, 0, 29 * u), (0, math.pi / 2, 0), sides=16)
            for x in (0, 12):
                m.turned("satin", "#e3ae45", [(11.5 * u, -.0018), (11.7 * u, 0), (11.5 * u, .0018)], (x * u, 0, 26 * u), (0, math.pi / 2, 0), sides=28)
        elif i == 1:                                                    # a truck with a load of bricks and a bear's worth of acorns
            for k in (-1, 1):
                m.box("satin", paint, (62 * u, 3.4 * u, 14 * u), (0, k * 16 * u, 15 * u), .002, steps=2)
                m.box("satin", paint, (3.4 * u, 32 * u, 14 * u), (k * 29.5 * u, 0, 15 * u), .002, steps=2)
            for n, (x, y, z, c, t) in enumerate(((-18, -6, 16, "#e58a72", .2), (-17, 8, 16, "#efe2c4", -.1), (-1, 1, 16, "#8bb392", .5), (15, -7, 16, "#e3ae45", 0), (17, 7, 16, "#b9a6d3", .3), (-9, 0, 28, "#e3ae45", .7), (8, 1, 28, "#d9705c", -.3))):
                m.box("timber", c, (12.5 * u, 12.5 * u, 12.5 * u), (x * u, y * u, z * u), .0025, (0, 0, t), steps=2)
        else:                                                           # a coach
            m.box("satin", paint, (58 * u, 32 * u, 19 * u), (0, 0, 15 * u), .005, steps=2)
            m.box("satin", "#f4ead2", (62 * u, 37 * u, 4.5 * u), (0, 0, 34 * u), .006, steps=3, corner=.010)
            for x in (-18, 0, 18):
                for k in (-1, 1):
                    m.box("gloss", "#3b5260", (11 * u, .002, 9 * u), (x * u, k * 16.1 * u, 21 * u), .0006, corner=.0035)
    # The barrier reaches out along the player's side from its post, .064 up; both its posts carry two lamps.
    m, half = start("Barrier"), data["hazards"]["train"]["barrier"]["half"]
    for k in range(6):
        m.box("satin", "#f7f2e6" if k % 2 == 0 else "#cf4a3d", (8.6 * u, 21.6 * u, 7 * u), (0, -(12 + k * 21) * u, -3.5 * u), .0028, steps=2)
    m.turned("satin", "#cf4a3d", [(0, 0), (12 * u, 0), (12 * u, 2.4 * u), (0, 2.4 * u)], (0, -122 * u, 3.4 * u), sides=24)
    m.turned("satin", "#f7f2e6", [(0, 2.7 * u), (4.4 * u, 2.7 * u)], (0, -122 * u, 3.4 * u), sides=18)
    m.box("satin", "#3a3d42", (13 * u, 16 * u, 11 * u), (0, 12 * u, -5.5 * u), .003, steps=2)
    m.rod("alloy", "#c9ccd0", (-7 * u, 0, 0), (7 * u, 0, 0), 2.6 * u, 14)
    m = start("Crossing post")
    m.turned("timber", BEECH, [(0, 0), (13 * u, 0), (13 * u, 3 * u), (10 * u, 5 * u), (0, 5 * u)], sides=28)
    m.turned("satin", "#f7f2e6", [(5 * u, 4 * u), (5 * u, 57 * u), (0, 57 * u)], sides=18)
    m.turned("satin", "#cf4a3d", [(5.3 * u, 14 * u), (5.3 * u, 23 * u)], sides=18)
    m.box("satin", "#2f3338", (46 * u, 24 * u, 5 * u), (0, 0, 56.5 * u), .002, steps=2, corner=11.5 * u)
    del half


# ------------------------------------------------------------------ bubbles, and the letter blocks
def small():
    u = U
    m = start("Hoop")
    m.hose("gloss", "#eeb93f", [(0, 24 * u * math.cos(a), 24 * u * math.sin(a)) for a in (i * math.pi / 20 for i in range(40))], 3.4 * u, sides=12, closed=True)
    for i in range(20):                                                 # teeth that hold the soap
        a = i * math.pi / 10
        m.rod("gloss", "#eeb93f", (0, 21.5 * u * math.cos(a), 21.5 * u * math.sin(a)), (0, 17.5 * u * math.cos(a), 17.5 * u * math.sin(a)), 1.3 * u, 6)
    m.rod("gloss", "#eeb93f", (0, 0, -24 * u), (0, 0, -34 * u), 3 * u, 12)
    m.rod("gloss", "#eeb93f", (0, 0, -32 * u), (38 * u, 0, -32 * u), 3 * u, 12)
    for i, item in enumerate(data["track"].get("loose") or data["loose"]):
        m, size = start(item["name"]), 2 * item["halfX"] * U
        paint = ("#d9705c", "#5b93b8", "#dba23a", "#6fa27c", "#c0668a", "#7d73b5")[i]
        letter = "KMBRSE"[i]
        m.box("timber", "#f1dcb8", (size, size, size), soft=.0030, steps=3)
        for turn in range(4):
            with m.moved((0, 0, size / 2), turn * math.pi / 2):
                m.text("satin", paint, letter, size * .52, (0, -size / 2 - .0004, 0), FRONT)
        t = size * .40
        for a, b, c, d in ((-t, -t, t, -t), (-t, t, t, t), (-t, -t, -t, t), (t, -t, t, t)):
            m.box("satin", paint, (abs(c - a) + .0022, abs(d - b) + .0022, .0005), ((a + c) / 2, (b + d) / 2, size), .0001)
        m.text("satin", paint, letter, size * .50, (0, 0, size + .0006), (0, 0, m.view - math.pi / 2))


def everything():
    mobile_parts()
    baby()
    horse()
    train()
    small()
    return MADE
