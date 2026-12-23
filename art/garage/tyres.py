"""Car tyres for the Garage Shed, used by build_garage_blend.py and model_props.py: a bulging sidewall, a rounded
shoulder and tread blocks cut right through to the edge, so the outline is notched like a real one. The "tyre" picture
is laid on as the shape is made, so the cuts fall where the picture has them."""
import math

import bmesh

from spun import START, layer_of, sides, spin

BLOCKS = 6              # slanting cuts to a tile of the picture, and how far they lean: the same as in tyre() in
LEAN = 1.3              # make_surface_textures.py
DEPTH = .0062


def tyre_bmesh(outer, inner, width, hollow=False):
    """Round Z. hollow: an empty tyre lying about, open inside; otherwise its bore is closed, for cars to drive on."""
    high, half = outer - inner, width / 2
    tiles = max(1, round(2 * math.pi * outer / (2 * width)))
    # (radius, height, how far across the tread from its middle: 0 to .5, or None on the sidewall)
    side = [(inner, .60), (inner + .015 * high, .72), (inner + .07 * high, .785), (inner + .10 * high, .80), (inner + .27 * high, .915), (inner + .47 * high, .99),
            (inner + .62 * high, 1.0), (inner + .78 * high, .965), (inner + .885 * high, .90)]
    tread = [(outer - .034 * high, .835, .5), (outer - .012 * high, .755, .45), (outer - .004 * high, .66, .385), (outer - .001 * high, .44, .24), (outer, .22, .13)]
    line = [(r, z * half, None) for r, z in side] + [(r, z * half, a) for r, z, a in tread]
    line = line + [(r, -z, None if a is None else -a) for r, z, a in line[::-1]]
    inside = None
    if hollow:                          # plain inside: no need for the tread's many corners
        t = .011
        inside = [(inner + t * .5, -.50 * half, None), (inner + .12 * high, -(.80 * half - t), None), (inner + .55 * high, -(half - t), None), (outer - .13 * high, -.72 * half, None),
                 (outer - .10 * high, 0, None),
                  (outer - .13 * high, .72 * half, None), (inner + .55 * high, half - t, None), (inner + .12 * high, .80 * half - t, None), (inner + t * .5, .50 * half, None)]
        inside = [(line[-1][0], line[-1][1])] + [(r, z) for r, z, _ in inside] + [(line[0][0], line[0][1])]
    bm = bmesh.new()
    layer, flat = bm.loops.layers.uv.new("UVMap"), layer_of(bm)
    lengths = [START]
    for (r0, z0, _), (r1, z1, _) in zip(line, line[1:] + line[:1]):
        lengths.append(lengths[-1] + math.hypot(r1 - r0, z1 - z0))
    rings = []
    for k in range(tiles * BLOCKS):
        for phase, low in ((.385, 0), (.42, 1), (.58, 1), (.615, 0)):
            ring = []
            for r, z, a in line:
                across = .5 if a is None else abs(a)
                u = (k + phase - LEAN * across) / BLOCKS
                cut = 0 if a is None else DEPTH * min(1, max(0, (across - .13) / .11))
                angle = 2 * math.pi * u / tiles
                ring.append((bm.verts.new(((r - low * cut) * math.cos(angle), (r - low * cut) * math.sin(angle), z)), u, r))
            rings.append(ring)
    count = len(line)
    for i, ring in enumerate(rings):
        after = rings[(i + 1) % len(rings)]
        for j in range(count - 1 if hollow else count):
            n = (j + 1) % count
            quad = (ring[j], after[j], after[n], ring[n])
            f = bm.faces.new([q[0] for q in quad])
            f.smooth = True
            on_tread = line[j][2] is not None and line[n][2] is not None
            up = (line[j][1] + line[n][1]) > 0
            last = i == len(rings) - 1
            for loop, (_, u, r), a, far, gone in zip(f.loops, quad, (line[j][2], line[j][2], line[n][2], line[n][2]), (j, j, j + 1, j + 1), (0, 1, 1, 0)):
                if last and gone:
                    u += tiles
                loop[flat].uv = (START + 1 + u * 2 * math.pi * outer / tiles, lengths[far])
                if on_tread:
                    loop[layer].uv = (u, .01 + .48 * (.5 + a))
                else:                                               # its lettering reads the right way round on both sides
                    loop[layer].uv = (-u if up else u, .51 + .48 * min(1, max(0, (r - inner) / (high * .97))))
    if inside:
        old = set(bm.faces)
        spin(bm, inside, sides(inner))
        for f in bm.faces:
            if f not in old:
                for loop in f.loops:            # plain rubber: the bare band between two ribs of the picture
                    x, y = loop[flat].uv
                    loop[layer].uv = (x * 2.2, .51 + .48 * (.20 + .06 * math.sin(40 * y)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
