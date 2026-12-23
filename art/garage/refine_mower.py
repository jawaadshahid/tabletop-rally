"""Smooth the lawn mower's round parts in props.blend: its deck, the rolled lip round it and its tyres.

    blender -b art/garage/props.blend -P art/garage/refine_mower.py -- --save

Changes the shape of those parts and nothing else: where they stand, the blade, the grass and any work done by hand on
the rest of the mower stay as they are. Safe to run again. Without --save it only changes the open scene."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

W, L = .5, .56                  # the deck, as in model_mower.py
WHEELS = {"front": (.19, .085, .045), "rear": (.2, .1, .05)}
LUGS = 26


def outline(w, l, front, back, steps=14):
    """A rounded rectangle; its straight front edge has points along it too, for the opening in it."""
    points = []
    for (cx, cy), r, start in (((w / 2 - back, l / 2 - back), back, 0), ((-w / 2 + back, l / 2 - back), back, 90),
                               ((-w / 2 + front, -l / 2 + front), front, 180), ((w / 2 - front, -l / 2 + front), front, 270)):
        for s in range(steps + 1):
            a = math.radians(start + 90 * s / steps)
            points.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        if start == 180:
            points += [(cx + (w - 2 * front) * k / 5, -l / 2) for k in range(1, 5)]
    return points


def raised(x, y, z):
    """The front of the skirt is cut higher in the middle, as on a real deck, so that the grass is still standing when it
    meets the blade. Here the plank up to the blade rests in that opening."""
    t = min(1, max(0, (.222 - abs(x)) / .055)) * min(1, max(0, (-y - .10) / .06))
    return x, y, z + .034 * t * t * (3 - 2 * t) * max(0, 1 - (z - .045) / .115)


def put(name, bm, custom=False):
    """Give the part its new shape; its materials, modifiers and place are kept."""
    obj = bpy.data.objects[name]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(obj.data)
    bm.free()
    if custom:
        obj["custom_uv"] = True


def deck():
    bm = bmesh.new()
    shape = outline(W, L, .15, .07)
    rings = [[bm.verts.new(raised(x * s, y * s, z)) for x, y in shape] for s, z in
             ((1, .045), (1, .056), (1, .155), (.996, .172), (.985, .187), (.965, .201), (.935, .212), (.88, .222), (.7, .232), (.45, .236))]
    count = len(shape)
    for a, b in zip(rings, rings[1:]):
        for k in range(count):
            bm.faces.new((a[k], a[(k + 1) % count], b[(k + 1) % count], b[k]))
    middle = bm.verts.new((0, 0, .236))
    for k in range(count):
        bm.faces.new((rings[-1][k], rings[-1][(k + 1) % count], middle))
    put("Mower.deck", bm)


def lip():
    bm = bmesh.new()
    shape = [Vector(raised(x * 1.012, y * 1.012, .05)) for x, y in outline(W, L, .15, .07, 20)]
    count, rings = len(shape), []
    for k, p in enumerate(shape):
        ahead = (shape[(k + 1) % count] - shape[k - 1]).normalized()
        out = Vector((ahead.y, -ahead.x, 0))
        rings.append([bm.verts.new(p + .007 * (math.cos(a) * out + Vector((0, 0, math.sin(a))))) for a in (2 * math.pi * j / 10 for j in range(10))])
    for a, b in zip(rings, rings[1:] + rings[:1]):
        for j in range(10):
            bm.faces.new((a[j], a[(j + 1) % 10], b[(j + 1) % 10], b[j]))
    put("Mower.deck.lip", bm)


def tyre(name, x, y, r, w):
    """A hard rubber tyre with straight lugs across it, in two staggered rows."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    line = [(.62, -.45), (.86, -.5), (.95, -.465), (.99, -.38), (1.004, -.045), (.975, -.03),
            (.975, .03), (1.004, .045), (.99, .38), (.95, .465), (.86, .5), (.62, .45)]
    rings = []
    for k in range(LUGS):
        for phase, low in ((.33, 0), (.37, 1), (.63, 1), (.67, 0)):
            ring = []
            for i, (out, across) in enumerate(line):
                turn = (k + phase + (.5 if across > 0 else 0)) / LUGS * 2 * math.pi
                cut = .0036 * low * (abs(across) < .45 and out > .98)
                radius = r * out - cut
                ring.append(bm.verts.new((x + across * w, y + radius * math.cos(turn), r + radius * math.sin(turn))))
            rings.append(ring)
    for i, ring in enumerate(rings):
        after = rings[(i + 1) % len(rings)]
        for j in range(len(line)):
            n = (j + 1) % len(line)
            f = bm.faces.new((ring[j], after[j], after[n], ring[n]))
            for loop, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):     # plain rubber: see tyres.py
                loop[layer].uv = (a / len(rings) * 5, .51 + .48 * (.20 + .05 * math.sin(b)))
    put(name, bm, custom=True)


deck()
lip()
for end, (y, r, w) in WHEELS.items():
    for side, x in (("L", -.275), ("R", .275)):
        tyre(f"Mower.wheel.{end}.{side}.tyre", x, -y if end == "front" else y, r, w)
print("Mower smoothed")
if "--save" in sys.argv:
    bpy.ops.wm.save_mainfile()
