"""Look over the finished shed for two faults that are easy to make and hard to spot:

  1. Flicker: two visible faces in exactly the same plane. The game draws one or the other at random, frame by
     frame. Move one of the parts a millimetre or two, or make the boards meet instead of overlapping.
  2. Driving through things: places a car can reach where what you see is not where the car drives. Some of
     what it lists is harmless (gaps between crate boards, loose grass, the crash pit inside the mower).

    blender -b art/garage/garage-shed.blend -P art/garage/check_geometry.py

Run build_garage_blend.py first. It changes nothing, and fails only for flicker. Sizes are metres.
"""
import collections
import math
import os
import re
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import export_garage  # noqa: E402

GAP = .00025            # faces closer than this flicker
LEAST = .5              # square centimetres of overlap worth fixing
CLIMB, HEADROOM = .011, .022     # what a car climbs without a ramp, and how tall it is
PITCH, ORBIT = math.radians(70), -math.pi / 4      # the game camera
TO_CAMERA = Vector((math.cos(PITCH) * math.cos(ORBIT), math.cos(PITCH) * math.sin(ORBIT), math.sin(PITCH)))


def visible_triangles():
    hidden = {o.name for c in ("Surfaces", "Collision", "Markers", "Route", "BakeOnly", "Loose") if c in bpy.data.collections
              for o in bpy.data.collections[c].all_objects}
    corners, tris, names = [], [], []
    for inst in bpy.context.evaluated_depsgraph_get().object_instances:
        o, parent = inst.object, inst.parent.original.name if inst.is_instance else ""
        if o.type != "MESH" or o.original.name in hidden or parent in hidden or (not parent and o.original.hide_render):
            continue
        mesh, start, world = o.to_mesh(), len(corners), inst.matrix_world.copy()
        mesh.calc_loop_triangles()
        corners += [world @ v.co for v in mesh.vertices]
        for t in mesh.loop_triangles:
            tris.append(tuple(start + k for k in t.vertices))
            names.append(o.original.name)
        o.to_mesh_clear()
    return corners, tris, names


def clip(shape, tool):
    """The part of one convex outline inside another."""
    for (x0, y0), (x1, y1) in zip(tool, tool[1:] + tool[:1]):
        side = [(x1 - x0) * (y - y0) - (y1 - y0) * (x - x0) for x, y in shape]
        out = []
        for i, p in enumerate(shape):
            j = (i + 1) % len(shape)
            if side[i] >= 0:
                out.append(p)
            if (side[i] >= 0) != (side[j] >= 0):
                t = side[i] / (side[i] - side[j])
                out.append((p[0] + t * (shape[j][0] - p[0]), p[1] + t * (shape[j][1] - p[1])))
        shape = out
        if len(shape) < 3:
            return None
    return shape


def flicker(corners, tris, names, tree):
    points = np.array([tuple(c) for c in corners])[np.array(tris)]
    normal = np.cross(points[:, 1] - points[:, 0], points[:, 2] - points[:, 0])
    size = np.linalg.norm(normal, axis=1)
    real = size > 4e-6
    normal[real] /= size[real, None]
    offset = (normal * points.mean(1)).sum(1)
    planes = collections.defaultdict(list)
    for k in np.nonzero(real & (normal @ np.array(TO_CAMERA) > .05))[0]:
        planes[(*(round(v * 25) for v in normal[k]), round(offset[k] / .002))].append(k)
    found = collections.defaultdict(lambda: [0, None])
    for (a, b, c, d), members in planes.items():
        near = np.array([j for step in (-1, 0, 1) for j in planes.get((a, b, c, d + step), ())])
        low, high = points[near].min(1), points[near].max(1)
        for k in members:
            n = normal[k]
            close = ((low <= points[k].max(0) + 1e-4) & (high >= points[k].min(0) - 1e-4)).all(1)
            level = np.abs((points[near] - points[k].mean(0)) @ n).max(1) < GAP
            u = np.cross(n, [1, 0, 0] if abs(n[0]) < .8 else [0, 1, 0])
            u /= np.linalg.norm(u)
            w, origin = np.cross(n, u), points[k][0]
            for j in near[close & level & (near > k)]:
                if set(tris[k]) & set(tris[j]):
                    continue
                shape = clip(*([(float((p - origin) @ u), float((p - origin) @ w)) for p in points[i]] for i in (k, j)))
                if not shape:
                    continue
                area = abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(shape, shape[1:] + shape[:1]))) / 2
                middle = origin + u * np.mean([p[0] for p in shape]) + w * np.mean([p[1] for p in shape])
                if area < 2e-7 or tree.ray_cast(Vector(middle) + Vector(n) * .0006, TO_CAMERA, 4)[0]:
                    continue        # a sliver, or something else hides it
                entry = found[tuple(sorted((names[k], names[j])))]
                entry[0] += area * 1e4
                entry[1] = [round(float(v), 2) for v in middle]
    return sorted(((area, pair, where) for pair, (area, where) in found.items() if area >= LEAST), reverse=True)


def mismatches(names, tree, step=.012, cell=.02):
    track, unit = export_garage.track_json(), export_garage.UNITS_PER_METRE
    faces = []
    for group in track["surfaces"]:
        t = group["tris"]
        for k in range(0, len(t), 9):
            a, b, c = ((t[k + q] / unit, -t[k + q + 1] / unit, t[k + q + 2] / unit) for q in (0, 3, 6))
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) > 1e-9:
                faces.append((group["kind"], a, b, c, d))

    def height(face, x, y):
        _, a, b, c, d = face
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
        return None if u < -1e-6 or v < -1e-6 or u + v > 1 + 1e-6 else a[2] * u + b[2] * v + c[2] * (1 - u - v)

    def heights(x, y):
        return [h for h in (height(f, x, y) for f in faces) if h is not None]

    solids = [(c["x"] / unit, -c["y"] / unit, math.cos(c["heading"]), -math.sin(c["heading"]), c["halfX"] / unit + .0184,
               c["halfY"] / unit + .0184, c["z0"] / unit, c["z1"] / unit) for c in track["colliders"]]

    def blocked(x, y, h):
        return any(z1 > h + .004 and z0 < h + HEADROOM and abs((x - sx) * c + (y - sy) * s) < hx and abs((y - sy) * c - (x - sx) * s) < hy
                   for sx, sy, c, s, hx, hy, z0, z1 in solids)

    # Spread out from the start line to find everywhere a car can get to.
    levels, cache = collections.defaultdict(set), {}
    todo = [(round(track["start"]["x"] / unit / cell), round(-track["start"]["y"] / unit / cell), 0.0)]
    while todo:
        i, j, h = todo.pop()
        if round(h, 3) in levels[i, j]:
            continue
        levels[i, j].add(round(h, 3))
        for spot in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
            if spot not in cache:
                cache[spot] = heights(spot[0] * cell, spot[1] * cell)
            z = max((z for z in cache[spot] if z <= h + CLIMB), default=None)
            low = any(h + CLIMB < z2 < h + .0257 for z2 in cache[spot])
            if z is not None and h - z < .4 and not low and not blocked(spot[0] * cell, spot[1] * cell, z):
                todo.append((*spot, z))

    found = collections.defaultdict(lambda: [0, 0, None])
    for face in faces:
        kind, a, b, c, _ = face
        for i in range(math.ceil(min(a[0], b[0], c[0]) / step), math.floor(max(a[0], b[0], c[0]) / step) + 1):
            for j in range(math.ceil(min(a[1], b[1], c[1]) / step), math.floor(max(a[1], b[1], c[1]) / step) + 1):
                x, y = i * step + .0003, j * step + .0003
                h = height(face, x, y)
                if h is None or not any(abs(z - h) < .013 for z in levels.get((round(x / cell), round(y / cell)), ())):
                    continue
                up = tree.ray_cast(Vector((x, y, h + .005)), Vector((0, 0, 1)), 1.5)
                down = tree.ray_cast(Vector((x, y, h + .021)), Vector((0, 0, -1)), .6)
                if up[0] and up[1].z > .02:
                    fault, part, by = "inside", names[up[2]], up[0].z - h
                elif down[0] and down[0].z - h > .004:
                    fault, part, by = "through", names[down[2]], down[0].z - h
                elif down[0] and down[0].z - h < -.006:
                    fault, part, by = "floats over", names[down[2]], h - down[0].z
                else:
                    continue
                if any(h + .0005 < z < h + .0257 for z in heights(x, y)):
                    continue        # under a ramp or a bump: the car drives on that instead
                entry = found[fault, kind, re.sub(r"\.\d+$", "", part)]
                entry[0] += 1
                if by > entry[1] or entry[2] is None:
                    entry[1:] = max(by, entry[1]), (round(x, 2), round(y, 2))
    return sorted(((count * (step * 100) ** 2, by, *key, where) for key, (count, by, where) in found.items()), reverse=True)


def main():
    corners, tris, names = visible_triangles()
    tree = BVHTree.FromPolygons(corners, tris)
    shared = flicker(corners, tris, names, tree)
    print(f"FLICKER: {len(shared)} pairs of parts share a plane")
    for area, pair, where in shared:
        print(f"  {area:6.1f} cm2  {' / '.join(pair)}  at {where}")
    print("WHERE THE CAR DOES NOT TOUCH WHAT YOU SEE (over 10 cm2)")
    for area, by, fault, kind, part, where in mismatches(names, tree):
        if area >= 10:
            print(f"  {area:6.0f} cm2  up to {by * 100:4.1f} cm  car on '{kind}' {fault} {part}  at {where}")
    if shared:
        sys.exit(1)


if __name__ == "__main__":
    main()
