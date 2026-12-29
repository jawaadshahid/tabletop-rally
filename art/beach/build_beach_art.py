"""Build, light and export what the Beach looks like, from its layout. Run headless after build-beach.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/beach/build_beach_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --count      only builds, and says where the triangles go
    ... -- --save       also write beach.blend beside this script, to look round in Blender

Where Blender is a Python module instead (pip install bpy), art/bedroom/run.py runs it:
    python3 art/bedroom/run.py art/beach/build_beach_art.py -- --quick

It works as art/garden/build_garden_art.py does, with the office's light, packing and export. The models are in beach_models.py,
what a family brought in beach_props.py and what grows in beach_plants.py. It writes, into src/assets/beach: beach-room.glb (everything
solid, the sheets of the sea and of the still water among it), beach-plants.glb (marram grass and seaweed, lit at each corner),
beach-lightmap.webp, beach-shade.webp, beach-env.webp and beach-light.json (which layout this was built from). What moves is made by
build_beach_things.py."""
import hashlib
import json
import math
import os
import shutil
import sys
import tempfile
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "garden")]
import build_office_art as office                                       # noqa: E402
import making                                                           # noqa: E402
from making import FINISHES, Maker                                      # noqa: E402
sys.path.insert(0, HERE)
from beach_plan import *                                                # noqa: E402,F401,F403
from beach_plan import back, data, shapes, track                        # noqa: E402
import beach_models as models                                           # noqa: E402
import beach_plants                                                     # noqa: E402
sys.path.append(os.path.join(HERE, "..", "nursery"))
import light as cleaning                                                # noqa: E402  (art/nursery/light.py)

ARGS, QUICK = office.ARGS, office.QUICK
DRAFT = tempfile.mkdtemp()
PATCH = 2.4                                                            # metres: the game draws the beach in squares this big, those in the picture only

office.OUT, office.track, office.shapes = DRAFT, track, shapes
office.SIZE, office.SAMPLES, office.SHADE_SIZE, office.SHADE_SAMPLES = (2048, 6, 2048, 6) if QUICK else (2048, 96, 3072, 64)
# A summer's afternoon by the sea: these must match beach-look.ts.
office.SUN, office.SUN_COLOUR, office.SUN_WIDE = 2.6, (1, .88, .72), math.radians(1.3)
office.SKY, office.SKY_COLOUR = .68, (.76, .85, 1)
office.at_the_wall = lambda: 1e6                                        # no wall lets the sun through here


class NoWindow:
    """The office's bake lights a big window, which a beach has not: put it out whenever the bake sets its lamps."""
    def __setattr__(self, *_):
        bpy.data.objects["Window"].hide_render = True


office.LAMPS.append(NoWindow())


def save_shade(shadows):
    """As the office's."""
    path, size = os.path.join(DRAFT, "office-shade.webp"), office.SHADE_SIZE
    image = bpy.data.images.new("_shade", size, size, alpha=False)
    image.colorspace_settings.is_data = True
    grey = shadows[::-1, :, None]
    image.pixels.foreach_set(np.concatenate([grey, grey, grey, np.ones_like(grey)], 2).astype(np.float32).ravel())
    image.file_format, image.filepath_raw = "WEBP", path
    image.save(quality=62)
    bpy.data.images.remove(image)


def sky():
    """The sky and the beach all round, painted: only car roofs, wet sand and water show it."""
    h, w = 256, 512
    up = (.5 - (np.arange(h) + .5) / h)[:, None] * math.pi
    round_ = ((np.arange(w) + .5) / w - .5)[None, :] * 2 * math.pi
    way = np.stack([np.cos(up) * np.cos(round_), np.sin(up) * np.ones_like(round_), np.cos(up) * np.sin(round_)], -1)
    high = way[..., 1:2]
    blue = np.array((.18, .40, .95)) * (1 - np.clip(high, 0, 1)) ** .3 + np.array((.80, .84, .86)) * np.clip(1 - high * 2.0, 0, 1) ** 2
    rng = np.random.default_rng(11)
    puffs = sum(np.sin(way @ (rng.uniform(-1, 1, 3) * k) + rng.uniform(0, 6.28)) / k ** .5 for k in (3, 5, 8, 13, 21, 34))[..., None]
    blue = blue + np.clip(puffs - .5, 0, 1) * np.clip(high * 3, 0, 1) * np.array((1.3, 1.26, 1.2))
    # The dunes behind (z less than 0 in the game's axes) and the sea in front, to the horizon.
    dune = .09 + .04 * np.sin(round_ * 5)[..., None] + .02 * np.sin(round_ * 17 + 1)[..., None]
    land = way[..., 2:3] < 0
    low = np.where(land, np.array((.42, .36, .22)) * (1 + .25 * puffs), np.array((.10, .30, .36)) * (1 + .15 * puffs))
    out = np.where(high > np.where(land, dune, .0), blue, np.where(high > -.03, low, np.array((.46, .40, .28))))
    to = np.array(track["toSun"]) / np.linalg.norm(track["toSun"])
    near = (way @ to)[..., None]
    out = out + np.exp((near - 1) * 900) * 40 * np.array((1, .9, .74)) + np.exp((near - 1) * 12) * .5 * np.array((1, .88, .66))
    office.kit.save_rgbm(os.path.join(DRAFT, "env.webp"), np.clip(out, .01, 60).astype(np.float32))


def layout_mark():
    """Which layout the art was built from: test/beach.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "kinds", "edges")], separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


def split_up():
    """Gives each piece its patch of the beach, so that the game draws only those in the picture."""
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and not o["group"]:
            box = [o.matrix_world @ Vector(c) for c in o.bound_box]
            px, py = back(sum(c.x for c in box) / 8, sum(c.y for c in box) / 8)
            o["group"] = f"@{max(0, min(3, int(px / PATCH)))}{max(0, min(2, int(py / PATCH)))}"


def even_out(room):
    """The ground is made in tiles, and at a seam each tile only knows its own side of it: the light would show a line. Corners that
    stand on one spot are made to face one way, whichever tiles they are in."""
    held, totals = [], {}
    for o in room:
        names = [m.name for m in o.data.materials]
        way = np.array([c.vector[:] for c in o.data.corner_normals], np.float64).reshape(-1, 3)
        mine = [(k, names[p.material_index], tuple(round(v * 5000) for v in o.data.vertices[o.data.loops[k].vertex_index].co)) for p in o.data.polygons
                if names[p.material_index] in ("sand", "stone") and p.normal.z > .5 for k in p.loop_indices]
        for k, name, spot in mine:
            totals[name, spot] = totals.get((name, spot), 0) + way[k]
        held.append((o, way, mine))
    for o, way, mine in held:
        for k, name, spot in mine:
            total = totals[name, spot]
            way[k] = total / max(np.linalg.norm(total), 1e-9)
        if mine:
            o.data.normals_split_custom_set(way.tolist())


def edges_trued(picture, dots=5):
    """The last few dots at the edge of a tile of sand lie partly off it and bake dark, and a dark line shows where two tiles meet. They
    take their light from the dots further in instead."""
    size = picture.shape[0]
    place, way, used = cleaning.SPOTS[size]
    level = used & (way[:, :, 2] > .96) & (np.abs(place[:, :, 2]) < .02)
    sure = used.copy()                                       # a dent in the sand is no edge: only where a piece of the picture ends is one
    for _ in range(dots):
        edge = np.zeros_like(sure)
        edge[1:-1, 1:-1] = sure[:-2, 1:-1] & sure[2:, 1:-1] & sure[1:-1, :-2] & sure[1:-1, 2:]
        sure &= edge
    out = np.array(picture, copy=True)
    for _ in range(dots):
        total, count = np.zeros_like(out, np.float32), np.zeros(sure.shape, np.float32)
        for axis, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(sure, by, axis)
            near &= np.abs(np.roll(place, by, axis) - place).max(2) < .02
            total += np.roll(out, by, axis) * (near[:, :, None] if out.ndim == 3 else near)
            count += near
        fresh = level & ~sure & (count > 0)
        out[fresh] = (total[fresh].T / count[fresh]).T
        sure |= fresh
    # And past the edge, where the game still looks a little.
    rest = ~used
    for _ in range(3):
        total, count = np.zeros_like(out, np.float32), np.zeros(sure.shape, np.float32)
        for axis, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(sure, by, axis)
            total += np.roll(out, by, axis) * (near[:, :, None] if out.ndim == 3 else near)
            count += near
        fresh = rest & ~sure & (count > 0)
        out[fresh] = (total[fresh].T / count[fresh]).T
        sure |= fresh
    return out


GROUND = {"sand", "stone", "terry"}                                    # what lies as one sheet, and is to be lit as one
first_look = []                                                        # the meshes not yet looked at, in pack_light's order


def less_outside(bm, layer, theirs=office.islands):
    """How the beach's light picture is cut up. Blender lays each face flat along whichever of a handful of directions it faces most
    nearly, and a dent in the sand that happens to face the way a leaning plank does goes with the plank: one square of sand, cut out
    of the rest, lit from a few dots of its own that the cleaner then smears. So the first time a mesh is looked at, all of the ground
    that faces up is laid flat again, from straight above, at the size the rest has. And what lies outside the beach gets less."""
    if first_look:
        names = [m.name for m in first_look.pop(0).data.materials]
        flat = [f for f in bm.faces if f.normal.z > .7 and names[f.material_index] in GROUND]
        if flat:
            def size(f):
                uv = [loop[layer].uv for loop in f.loops]
                return abs(sum(uv[i].x * uv[(i + 1) % len(uv)].y - uv[(i + 1) % len(uv)].x * uv[i].y for i in range(len(uv)))) / 2
            scale = float(np.median([math.sqrt(size(f) / max(f.calc_area() * f.normal.z, 1e-12)) for f in flat[::7]]))
            for f in flat:
                for loop in f.loops:
                    loop[layer].uv = (loop.vert.co.x * scale, loop.vert.co.y * scale)
    for island in theirs(bm, layer):
        c = island[0].calc_center_median()
        px, py = back(c.x, c.y)
        if px < -.02 or py < -.02 or px > WIDE + .15 or py > DEEP + .05:
            for loop in (loop for f in island for loop in f.loops):
                loop[layer].uv *= .42
        yield island


def no_directions(doc, views):
    """Plants are lit already: which way their corners face need not be sent."""
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        prim["attributes"].pop("NORMAL", None)
    views[:] = office.only_used(doc, views)


if __name__ == "__main__":
    office.islands = less_outside
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "--zones" in ARGS or "--count" not in ARGS:           # where the sand is damp, ridged and trodden: beach-sand.ts draws that
        models.zones(os.path.join(OUT, "beach-zones.webp"))
        print("Zones written", f"{time.perf_counter() - office.began:.0f} s in")
        if "--zones" in ARGS:
            sys.exit()
    lost = models.build()
    print("Still plain:", ", ".join(sorted(lost)) or "nothing")
    count = {}
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            key = o.name.split(".")[0] + " " + o.data.materials[0].name
            count[key] = count.get(key, 0) + sum(len(p.vertices) - 2 for p in o.data.polygons)
    print("Triangles:", sum(count.values()), "-", ", ".join(f"{k} {n}" for k, n in sorted(count.items(), key=lambda kv: -kv[1])[:30]))
    if "--count" in ARGS:
        sys.exit()
    split_up()
    room, lying = office.join()
    even_out(room)
    print("Patches:", len(room), "faces:", sum(len(o.data.polygons) for o in room), "+", sum(len(o.data.polygons) for o in lying), f"{time.perf_counter() - office.began:.0f} s in")
    for o in lying:
        o.hide_render = True
    water = [o for o in room if o.name in ("room.sea", "room.pool")]
    for o in water:                                          # the sand under it is lit as if it were not there
        o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
    first_look[:] = room
    office.pack_light(room)
    if "--islands" in ARGS:                                  # how the light picture is cut up: small pieces of big flat things are suspect
        import bmesh
        for o in room:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            layer = bm.loops.layers.uv["Lightmap"]
            sizes, small = [], []
            for island in office.islands(bm, layer):
                sizes.append(len(island))
                if len(island) <= 2 and island[0].calc_area() > .0005 and abs(island[0].normal.z) > .8:
                    c = island[0].calc_center_median()
                    small.append((round(c.x + WIDE / 2, 2), round(DEEP / 2 - c.y, 2), round(c.z, 3), round(island[0].normal.z, 2), o.data.materials[island[0].material_index].name))
            print(o.name, "islands", len(sizes), "largest", max(sizes), "single flat ones", len(small), small[:12])
            bm.free()
        sys.exit()
    grown, light_plants = beach_plants.planting(QUICK)
    if "--save" in ARGS:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "beach.blend"), compress=True)
    # The Nursery's way of cleaning the baked light, which knows where in the world each dot of the picture is. No window here.
    for size in {office.SIZE, office.SHADE_SIZE}:
        cleaning.survey(room, size)
    x, up, y = track["toSun"]
    cleaning.through_window = lambda place, to_sun, wall: np.ones(place.shape[:2], np.float32)
    # Its second look at faces the sun grazes is for round things made of flat faces. Sand is nearly level and the sun is low: every
    # dent in it is "grazed", and the second look disagrees with the first by whole squares of the sand's mesh. The ground keeps the first.
    second_look = cleaning.grazed

    def grazed(shade, size, *more, **others):
        out, level = second_look(shade, size, *more, **others), cleaning.SPOTS[size][1][:, :, 2] > .8
        # But at the edge of a piece the first is wrong: the last dots lie half off it and can bake black, which would show as a line.
        inner = cleaning.SPOTS[size][2].copy()
        for _ in range(4):
            inner[1:-1, 1:-1] &= inner[:-2, 1:-1] & inner[2:, 1:-1] & inner[1:-1, :-2] & inner[1:-1, 2:]
        level &= inner
        out[level] = shade[level]
        return out
    cleaning.grazed = grazed
    office.kit.denoise_image = cleaning.cleaner(office.SIZE, office.SHADE_SIZE, (x, -y, up), 1e6, [o for o in room if o not in water])
    kept = os.path.join(tempfile.gettempdir(), "beach-raw.npz")
    if "--from-raw" in ARGS:                                 # the light of the last run with --raw: only if nothing that stands or lies has moved
        office.SAMPLES = office.SHADE_SAMPLES = 1            # it still sets up the sun and sky, which the plants are lit by
        office.bake(room)
        light, shadows = (np.load(kept)[name] for name in ("light", "shadows"))
    else:
        light, shadows = office.bake(room)
    if "--raw" in ARGS:                                      # an hour's work: kept, in case what follows is to be done again
        np.savez(kept, light=light, shadows=shadows)
    light, shadows = edges_trued(light), edges_trued(shadows, 2)
    save_shade(shadows)
    office.kit.save_light(os.path.join(DRAFT, "office-lightmap.webp"), np.maximum(light, .05))
    bpy.context.view_layer.update()
    print(f"{time.perf_counter() - office.began:.0f} s in")
    light_plants()
    office.lay_down(room, lying)
    office.export(room)
    shutil.move(os.path.join(DRAFT, "office-room.glb"), os.path.join(DRAFT, "room.glb"))
    office.kit.drop_unseen = no_directions
    office.export(grown)
    sky()
    with open(os.path.join(OUT, "beach-light.json"), "w") as f:
        json.dump({"layout": layout_mark()}, f, separators=(",", ":"))
    for old, new in (("room.glb", "room.glb"), ("office-room.glb", "plants.glb"), ("office-lightmap.webp", "lightmap.webp"), ("office-shade.webp", "shade.webp"), ("env.webp", "env.webp")):
        shutil.move(os.path.join(DRAFT, old), os.path.join(OUT, "beach-" + new))
        print(f"beach-{new}: {os.path.getsize(os.path.join(OUT, 'beach-' + new)) / 1e6:.2f} MB")
    shutil.rmtree(DRAFT)
    print(f"Done in {time.perf_counter() - office.began:.0f} s")
