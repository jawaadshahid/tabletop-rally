"""Round things for the Garage Shed, used by build_garage_blend.py and model_props.py. Each is made with a second UV layer,
"Unrolled": its surface rolled out flat, in metres. The exporter lays the baked light out by it, so that the light runs
round a tin or a cone without a seam (use_unrolled in export_garage.py)."""
import math

START = 1.0             # faces that were not unrolled have (0, 0) in the layer; the rest start well clear of that


def sides(r, least=12):
    """Enough sides that a circle this big looks round from the game's camera (within a fifth of a millimetre), and no
    more. Six or fewer are meant: a nut."""
    return least if least <= 6 or r < .0012 else min(72, max(8, round(math.pi / math.acos(1 - .0002 / r))))


def layer_of(bm):
    return bm.loops.layers.uv.get("Unrolled") or bm.loops.layers.uv.new("Unrolled")


def spin(bm, profile, seg, loop=False, centre=(0, 0), smooth=True):
    """Spin (radius, height) points round Z. A profile may end on radius 0; loop joins its ends, for a ring."""
    layer = layer_of(bm)
    widest = max(r for r, _ in profile)
    away = 3 * math.pi / 4                  # the join in the baked light goes to the side the game's camera does not see
    rings = []
    for r, z in profile:
        n = 1 if r < 1e-6 else seg
        rings.append([bm.verts.new((centre[0] + r * math.cos(away + 2 * math.pi * k / seg), centre[1] + r * math.sin(away + 2 * math.pi * k / seg), z)) for k in range(n)])
    pairs = list(zip(range(len(rings)), range(1, len(rings)))) + ([(len(rings) - 1, 0)] if loop else [])
    far = START
    for i, j in pairs:
        a, b, (r0, z0), (r1, z1) = rings[i], rings[j], profile[i], profile[j]
        near, far = far, far + math.hypot(r1 - r0, z1 - z0)
        lid = abs(z1 - z0) < .5 * abs(r1 - r0) and min(r0, r1) < .6 * max(r0, r1)       # better off as a flat disc
        for k in range(seg):
            corners = [(a[k % len(a)], k, near), (a[(k + 1) % len(a)], k + 1, near), (b[(k + 1) % len(b)], k + 1, far), (b[k % len(b)], k, far)]
            kept = [c for n, c in enumerate(corners) if all(c[0] is not d[0] for d in corners[:n])]
            if len(kept) < 3:
                continue
            f = bm.faces.new([c[0] for c in kept])
            f.smooth = smooth
            if not lid:
                for l, (_, turn, along) in zip(f.loops, kept):
                    l[layer].uv = (START + turn * 2 * math.pi * widest / seg, along)
    return rings


def unroll_walls(bm):
    """The same for a shape already made round Z: every face that does not look along Z."""
    layer = layer_of(bm)
    widest = max(v.co.xy.length for v in bm.verts)
    bm.normal_update()
    for f in bm.faces:
        if abs(f.normal.z) > .95:
            continue
        c = f.calc_center_median()
        middle = math.atan2(c.y, c.x)
        for l in f.loops:
            a = math.atan2(l.vert.co.y, l.vert.co.x)
            a = middle + (a - middle + math.pi) % (2 * math.pi) - math.pi
            l[layer].uv = (START + 4 * widest + a * widest, START + 10 + l.vert.co.z)
