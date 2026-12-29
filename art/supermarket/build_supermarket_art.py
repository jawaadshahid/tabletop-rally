"""Build, light and export what the Supermarket looks like, from its layout. Run after build-supermarket.mjs, where Blender is a Python
module (pip install bpy; made with 5.3):

    python3 art/bedroom/run.py art/supermarket/build_supermarket_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials or reflections: no bake
    ... -- --tally      only builds, and says where the corners go
    ... -- --peek 3.4,1.5,2.4 out.png   only a quick look at the models round that spot on the plan, so many metres across
    ... -- --save       also write art/supermarket/supermarket.blend, to look round in Blender

or with Blender itself: Blender -b --factory-startup -P art/supermarket/build_supermarket_art.py -- --quick

It reads src/assets/supermarket/supermarket-track.json, so what you see always stands where the cars hit it. Every named shape there
becomes a model (MODELS) or, until it has one, stays a plain shape with softened edges. It writes, into src/assets/supermarket:
  supermarket-room.glb       everything that stands still, one mesh for each group that fades together
  supermarket-things.glb     what moves and has a model: each hangs from a node of its own name (moving.py)
  supermarket-lightmap.webp  the soft light of the shop and its cabinets, and supermarket-shade.webp, how much of the lights overhead reaches each spot
  supermarket-env.webp       the shop all round, for reflections
  supermarket-light.json     the soft light along the road, for the cars, and which layout this was built from

How things are made (art/office/making.py) and how a room is joined, lit and packed (art/office/build_office_art.py) are Home
Office's; how the baked light is cleaned (art/nursery/light.py) is the Nursery's; room.py is the Bedroom's way of putting them together.
"""
import json
import os
import shutil
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import ARGS, HERE, MODELS, OUT, WORK, data, room_kit, shrink_pictures    # noqa: E402
import moving                                                            # noqa: E402
import fixtures                                                          # noqa: E402  (its models add themselves to MODELS)
import bits                                                              # noqa: E402,F401  (and these)
import marks                                                             # noqa: E402
import room as rooms                                                     # noqa: E402
import light as cleaning                                                 # noqa: E402  (art/nursery/light.py)
from making import U, Maker                                              # noqa: E402


def build():
    waiting, corners, tally = set(), lambda: sum(len(me.vertices) for me in bpy.data.meshes), {}

    def counted(name, make, *more):
        before = corners()
        make(*more)
        tally[name] = tally.get(name, 0) + corners() - before
    for s in data["shapes"]:
        m = Maker(s["n"], s.get("g"), s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        size = (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U) if "halfX" in s else (0, 0, 0)
        make = MODELS.get(s["n"])
        if not make:
            waiting.add(s["n"])
        counted(s["n"], make or rooms.plain, m, s, *size)
    for make in (*fixtures.MORE, marks.road_marks):
        counted(make.__name__, make)
    if "--tally" in ARGS:                                               # where the download goes, before any light is baked
        for name, n in sorted(tally.items(), key=lambda t: -t[1]):
            print(f"TALLY {n:7d} {name}")
        print("TALLY", corners(), "in all")
        sys.exit()
    print("Still plain:", ", ".join(sorted(waiting)))


if "--peek" in ARGS:                                                    # only a look at the models; nothing else is written
    bpy.ops.wm.read_factory_settings(use_empty=True)
    at = [float(v) for v in ARGS[ARGS.index("--peek") + 1].split(",")]
    build()
    rooms.peek(*at, ARGS[ARGS.index("--peek") + 2] if len(ARGS) > ARGS.index("--peek") + 2 else os.path.join(WORK, "peek.png"))
    sys.exit()

bpy.ops.wm.read_factory_settings(use_empty=True)
rooms.export_things(moving.everything())
build()
if "--save" in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "supermarket.blend"), compress=True)
kit = room_kit.kit
room, lying = room_kit.join()
for o in lying:
    o.hide_render = True
for o in room:                                                          # a square of shade with nothing in the picture to explain it
    if o.name == "room.lane":
        o.visible_shadow = o.visible_diffuse = False
rooms.find_unseen(room)
cleaning.pack(room, room_kit)
room_kit.LAMPS[:] = fixtures.lamps()
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = kit.load_light(os.path.join(OUT, "supermarket-lightmap.webp"))[::-1]
    room_kit.SIZE = light.shape[0]
else:
    for size in {room_kit.SIZE, room_kit.SHADE_SIZE}:
        cleaning.survey(room, size)
    x, up, y = data["track"]["toSun"]
    cleaning.through_window = lambda place, to_sun, back: np.ones(place.shape[:2], np.float32)       # no window: the lights are overhead
    kit.denoise_image = cleaning.cleaner(room_kit.SIZE, room_kit.SHADE_SIZE, (x, -y, up), room_kit.at_the_wall(), room)
    light, shadows = room_kit.bake(room)
    room_kit.save_shade(shadows)
    light = np.sqrt(np.square(light) + .1 ** 2)             # the darkest places a little lighter, for a phone out of doors, and the rest as it is
    kit.save_light(os.path.join(WORK, "office-lightmap.webp"), light)
room_kit.lay_down(room, lying)
if "--quick" not in ARGS or not os.path.exists(os.path.join(OUT, "supermarket-env.webp")):
    fixtures.render_env()
along = {"layout": room_kit.layout_mark(), "every": 4, "light": room_kit.light_along(room, light)}
json.dump(along, open(os.path.join(OUT, "supermarket-light.json"), "w"), separators=(",", ":"))
shrink_pictures()
rooms.leave_out(room)
room_kit.export(room)
rooms.weld(os.path.join(WORK, "office-room.glb"))
for name in os.listdir(WORK):
    shutil.move(os.path.join(WORK, name), os.path.join(OUT, name.replace("office-", "supermarket-")))
print("Total:", round(sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT)) / 1e6, 2), "MB")
