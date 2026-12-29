"""Cleans the baked light, and lets the sun in through a window.

A baked picture is cut into thousands of small pieces, packed side by side in no order. An ordinary denoiser takes neighbours in the picture for
neighbours in the room, and smears what is on one piece into the next: rainbow stains on the wall, black smudges on the tiles. This one knows
where in the room every dot is, and only ever averages dots that really lie together and face the same way."""
import math

import bmesh
import bpy
import numpy as np

SPOTS = {}                                                 # for each size of picture: where each dot is, which way it faces, which dots are used


def survey(objects, size):
    """Where in the room each dot of a picture of this size is, and which way it faces."""
    scene = bpy.context.scene
    scene.render.engine, scene.cycles.device, scene.cycles.samples = "CYCLES", "CPU", 1
    image = bpy.data.images.new("Survey", size, size, float_buffer=True, alpha=True)
    image.colorspace_settings.is_data = True
    added = []
    for mat in {slot.material for o in objects for slot in o.material_slots}:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        mat.node_tree.nodes.active = node
        added.append((mat.node_tree, node))
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    settings, found = scene.render.bake, []
    settings.margin, settings.target, settings.use_clear, settings.normal_space = 0, "IMAGE_TEXTURES", False, "OBJECT"
    nowhere = np.full(size * size * 4, -99, np.float32)
    for kind in ("POSITION", "NORMAL"):
        image.pixels.foreach_set(nowhere)
        bpy.ops.object.bake(type=kind, uv_layer="Lightmap")
        px = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(px)
        found.append(px.reshape(size, size, 4)[:, :, :3].copy())
    place, way = found
    used = place[:, :, 0] > -50
    settings.use_clear = True
    for nt, node in added:
        nt.nodes.remove(node)
    bpy.data.images.remove(image)
    SPOTS[size] = place, way * 2 - 1, used


def peeled(points, view):
    """A small thing laid out flat in one piece, as if its skin were drawn down from the top and spread: what is lower comes further out, so its
    sides lie round its top. In metres. None of what the camera can see ends up on top of anything else, or next to nothing does."""
    side = np.cross(view, (0, 0, 1.0))
    side /= np.linalg.norm(side)
    flat, deep = points @ np.stack([side, np.cross(side, view)], 1), points @ view
    flat = flat - (flat.max(0) + flat.min(0)) / 2
    _, ways = np.linalg.eigh(flat.T @ flat + np.diag([1e-12, 0]))       # along its longest side
    flat = flat @ ways
    flat = flat - (flat.max(0) + flat.min(0)) / 2
    half = np.maximum(np.abs(flat).max(0), 1e-5)
    return flat + flat / half * ((deep.max() - deep) * .7)[:, None]


def pack(objects, room_kit, small=.42, more=1.45):
    """Each face its share of one light picture. The office's way cuts round things into slivers, and with this many toys all but a tenth of the
    picture went on the gaps between them: a toy was lit from three or four dots. Here a small thing is one piece, a face marked `unseen` gets
    nothing, and small things get `more` than their size, being what is looked at beside the road."""
    view = np.array(room_kit.kit.seen_from()).mean(0)
    view /= np.linalg.norm(view)
    whole = 0
    for o in objects:
        o.data.uv_layers.new(name="Lightmap")
        o.data.uv_layers.active = o.data.uv_layers["Lightmap"]
        o.data.uv_layers["UVMap"].active_render = True
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer, unseen = bm.loops.layers.uv["Lightmap"], bm.faces.layers.int["unseen"]
        done = bm.faces.layers.int.new("whole")
        seen = set()
        for start in bm.verts:
            if start in seen:
                continue
            seen.add(start)
            part, stack = [], [start]
            while stack:
                v = stack.pop()
                part.append(v)
                for e in v.link_edges:
                    w = e.other_vert(v)
                    if w not in seen:
                        seen.add(w)
                        stack.append(w)
            points = np.array([v.co[:] for v in part], np.float64)
            if np.ptp(points, axis=0).max() > small:
                continue
            faces = {f for v in part for f in v.link_faces if not f[unseen]}
            if not faces:
                continue
            first = next(iter(faces)).normal
            facing = np.array(first) if all(f.normal.dot(first) > .9999 for f in faces) else view
            if abs(facing[2]) > .9999:
                facing = np.array((0, .001, facing[2]))
                facing /= np.linalg.norm(facing)
            at = dict(zip(part, peeled(points, facing) * more))
            for f in faces:
                f[done] = 1
                for loop in f.loops:
                    loop[layer].uv = at[loop.vert]
            whole += 1
        for f in bm.faces:
            f.select_set(not f[unseen] and not f[done])
        bm.to_mesh(o.data)
        bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=0, area_weight=.5, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objects:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer, unseen, done = bm.loops.layers.uv["Lightmap"], bm.faces.layers.int["unseen"], bm.faces.layers.int["whole"]
        for f in bm.faces:
            if f[unseen]:
                for loop in f.loops:
                    loop[layer].uv = 0, 0
        for island in room_kit.islands(bm, layer):
            if island[0][unseen] or island[0][done]:
                continue
            area, up = sum(f.calc_area() for f in island), sum(f.normal.z * f.calc_area() for f in island)
            drawn = sum(abs(sum(a[layer].uv.cross(b[layer].uv) for a, b in zip(f.loops, [*f.loops[1:], f.loops[0]]))) / 2 for f in island)
            share = .5 if up < .4 * area else 1.05
            x, y = np.mean([f.calc_center_median()[:2] for f in island], 0)
            if y < -3.17 or x > 4.12:                                   # past the road: the window seat and the shelf
                share *= .7
            grow = math.sqrt(area / max(drawn, 1e-14))
            points, spots = (np.array([p[:] for p in ps]) for ps in zip(*((loop.vert.co, loop[layer].uv) for f in island for loop in f.loops)))
            wide = math.dist(points.min(0), points.max(0))
            if math.dist(spots.min(0), spots.max(0)) * grow > 1.5 * wide:           # a needle, which came out with no size to go by
                _, ways = np.linalg.eigh(np.cov((points - points.mean(0)).T))
                spots, grow = (points - points.mean(0)) @ ways[:, 1:], 1
            for loop, spot in zip((loop for f in island for loop in f.loops), spots * grow * share):
                loop[layer].uv = spot
        for f in bm.faces:
            f.select_set(not f[unseen])
        bm.to_mesh(o.data)
        bm.free()

    def settle():
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=2.2 / room_kit.SIZE, shape_method="AABB")
        bpy.ops.object.mode_set(mode="OBJECT")
    settle()
    room_kit.widen(objects)
    settle()
    print(f"Laid out for light: {whole} small things in one piece each", flush=True)


def moved(a, dy, dx, empty=0):
    """The picture shifted, with nothing coming in at the edges."""
    out = np.full_like(a, empty)
    h, w = a.shape[:2]
    out[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = a[max(0, -dy):h + min(0, -dy), max(0, -dx):w + min(0, -dx)]
    return out


def smooth(px, size, passes=(1, 2), reach=2.2):
    """Average each dot with those that lie near it in the room and face its way, first the nearest and then further out."""
    place, way, used = SPOTS[size]
    # How far apart neighbouring dots are here: some things have more light picture than others.
    apart = np.full(used.shape, 9, np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        apart = np.minimum(apart, np.where(moved(used, dy, dx, False), np.linalg.norm(moved(place, dy, dx) - place, axis=2), 9))
    apart = np.clip(apart, .0004, .03)
    for step in passes:
        total, weight = px * used[:, :, None], used.astype(np.float32)
        for dy in (-2, -1, 0, 1, 2):
            for dx in (-2, -1, 0, 1, 2):
                if dy == dx == 0:
                    continue
                y, x = dy * step, dx * step
                away = np.square(moved(place, y, x, -99) - place).sum(2) / np.square(apart * step * reach)
                alike = np.clip((moved(way, y, x) * way).sum(2), 0, 1) ** 8
                w = np.exp(-away) * alike * used
                total += moved(px, y, x) * w[:, :, None]
                weight += w
        px = total / np.maximum(weight, 1e-6)[:, :, None]
    return px


def bled(px, size, dots=6):
    """Each piece's own light carried a few dots past its edge, or the gaps between pieces would show as dark lines."""
    used = SPOTS[size][2].copy()
    px = px * used[:, :, None]
    for _ in range(dots):
        total, count = np.zeros_like(px), np.zeros(used.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            near = moved(used, dy, dx, False)
            total += moved(px, dy, dx) * near[:, :, None]
            count += near
        fresh = ~used & (count > 0)
        px[fresh] = total[fresh] / count[fresh][:, None]
        used |= fresh
    return np.where(used[:, :, None], px, px[SPOTS[size][2]].mean(0))


def through_window(place, to_sun, back):
    """How much of the sun gets past the window's bars and the tree outside it, 0 to 1. The sun comes in through the whole of the back wall, whose
    face is at `back`: tall panes with white bars, and leaves moving somewhere beyond. The further a shadow falls the softer it is, so the bars are
    plain near the window and all but gone by the front of the room."""
    x, y, z = (place[:, :, k] for k in range(3))
    sx, sy, sz = to_sun
    far = np.clip((back - y) / sy, .02, None)              # along the ray, to the wall
    u, v = x + sx * far, z + sz * far
    blur = far * .024 + .006

    def bars(t, every, wide, first=0.0):
        d = np.abs((t - first + every / 2) % every - every / 2)
        return .5 * (np.tanh((d + wide / 2) / blur) - np.tanh((d - wide / 2) / blur))
    lattice = 1 - (1 - .72 * bars(u, 1.36, .085, .30)) * (1 - .62 * bars(v, .92, .055, .10))

    # Leaves: soft blots of a few sizes, a good way outside.
    pick, leaves = np.random.default_rng(12), np.zeros_like(u)
    for scale, strong in ((.62, 1.0), (.33, .75), (.19, .40)):
        grid = pick.random((64, 64)).astype(np.float32)
        a, b = (u * .92 + v * .39) / scale + 23.7, (v * .92 - u * .39) / scale + 11.3
        i, j = np.floor(a).astype(int), np.floor(b).astype(int)
        f, g = a - i, b - j
        f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
        at = lambda p, q: grid[p % 64, q % 64]
        leaves += strong * ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g - .5)
    shade = np.clip((leaves - .10) / .55, 0, 1)
    return (1 - lattice) * (1 - .30 * shade * shade * (3 - 2 * shade))


def grazed(shade, size, to_sun, back, objects, wide=.02):
    """A round thing is drawn smooth but made of flat faces, and where the sun only just grazes it whole faces turn from it: they baked black, in
    blocks. There the way to the sun is looked for again, from a little above where the smooth surface would be."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    place, way, used = SPOTS[size]
    sun = np.array(to_sun, np.float32) / np.linalg.norm(to_sun)
    facing = way @ sun
    rows, cols = np.nonzero(used & (facing > .01) & (facing < .62) & (shade[:, :, 0] < .97))
    verts, faces = [], []
    for o in objects:
        first = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        faces += [[first + i for i in p.vertices] for p in o.data.polygons if (o.matrix_world @ p.center).y < back]
    tree = BVHTree.FromPolygons(verts, faces)
    across = Vector(sun).orthogonal().normalized()
    other = Vector(sun).cross(across)
    ways = [(Vector(sun) + across * (a * wide) + other * (b * wide)).normalized() for a, b in ((.6, .25), (-.25, .6), (-.6, -.25), (.25, -.6))]
    starts = place[rows, cols] + way[rows, cols] * .0022
    free = np.empty(len(rows), np.float32)
    cast = tree.ray_cast
    for i, p in enumerate(starts.tolist()):
        p = Vector(p)
        free[i] = sum(cast(p, w, 6)[0] is None for w in ways) / 4
    out = shade.copy()
    out[rows, cols, 0] = np.maximum(shade[rows, cols, 0], free)
    print(f"Grazed by the sun, looked at again: {len(rows)} dots of {used.sum()}, {np.mean(free > shade[rows, cols, 0] + .1):.2f} of them lighter", flush=True)
    return out


def cleaner(size, shade_size, to_sun, back, objects):
    """What takes the place of the ordinary denoiser: it works on the picture as it is, in place."""
    def clean(image):
        w = image.size[0]
        px = np.empty(w * w * 4, np.float32)
        image.pixels.foreach_get(px)
        px = px.reshape(w, w, 4)
        is_shade = w == shade_size and image.name.startswith("OfficeShade")
        rgb = px[:, :, :1] if is_shade else px[:, :, :3]
        if is_shade:
            rgb = smooth(grazed(rgb, w, to_sun, back, objects), w, (1,), 1.5) * through_window(SPOTS[w][0], to_sun, back)[:, :, None]
        else:
            # A stray bright dot counts for no more than half as much again as those round it.
            around = smooth(rgb, w, (1,))
            rgb = smooth(np.minimum(rgb, around * 1.5 + .01), w, (1, 2, 3))
            # Its colour is soft everywhere, so that is averaged much further: what is left of the noise shows as coloured clouds.
            grey = np.maximum(rgb @ np.array([.3, .6, .1], np.float32), 1e-4)[:, :, None]
            rgb = grey * smooth(rgb / grey, w, (2, 4, 7, 11))
        px[:, :, :3] = bled(rgb, w)
        px[:, :, 3] = 1
        image.pixels.foreach_set(px.ravel())
        image.update()
    return clean
