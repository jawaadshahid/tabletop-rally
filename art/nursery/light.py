"""Cleans the baked light, and lets the sun in through a window.

A baked picture is cut into thousands of small pieces, packed side by side in no order. An ordinary denoiser takes neighbours in the picture for
neighbours in the room, and smears what is on one piece into the next: rainbow stains on the wall, black smudges on the tiles. This one knows
where in the room every dot is, and only ever averages dots that really lie together and face the same way."""
import math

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


def cleaner(size, shade_size, to_sun, back):
    """What takes the place of the ordinary denoiser: it works on the picture as it is, in place."""
    def clean(image):
        w = image.size[0]
        px = np.empty(w * w * 4, np.float32)
        image.pixels.foreach_get(px)
        px = px.reshape(w, w, 4)
        is_shade = w == shade_size and image.name.startswith("OfficeShade")
        rgb = px[:, :, :1] if is_shade else px[:, :, :3]
        if is_shade:
            rgb = smooth(rgb, w, (1,), 1.5) * through_window(SPOTS[w][0], to_sun, back)[:, :, None]
        else:
            # A stray bright dot counts for no more than half as much again as those round it.
            around = smooth(rgb, w, (1,))
            rgb = smooth(np.minimum(rgb, around * 1.5 + .01), w, (1, 2, 3))
        px[:, :, :3] = bled(rgb, w)
        px[:, :, 3] = 1
        image.pixels.foreach_set(px.ravel())
        image.update()
    return clean
