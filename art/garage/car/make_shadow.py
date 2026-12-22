"""Bake a car's ground shadow for the Garage Shed: src/assets/garage/garage-car-shadow.png for the coupe,
garage-car-<name>-shadow.png for the others. Open the car's own .blend with it:

    /Applications/Blender.app/Contents/MacOS/Blender -b art/garage/car/coupe.blend -P art/garage/car/make_shadow.py

The sun in the shed never moves, so the car's shadow depends only on which way the car points.
This renders the car from straight above, lit by the shed's sun plus sky light, once for each
of 36 headings (every 10 degrees), and keeps how much darker the floor is with the car there
than without it: a soft cast shadow, plus the darkening right under the body and tyres where the
sky is blocked. The game picks the cell nearest the car's heading and lays it on the floor.

The picture is a 6 x 6 grid of 192 px cells (row 0 at the top, heading 0 first, left to right).
Each cell shows the car's own frame, nose to the right, 8 m square (x -4..4 m, y -4..4 m).
Only the alpha channel matters; the colour is black.
"""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))

# Each car's collection, and the name its files have in the game.
NAMES = {"Coupe": "garage-car", **{name: "garage-car-" + name.lower() for name in (
    "Hyper", "Endurance", "Wedge", "Stealth", "Classic", "Speedster", "Fin")}}
CAR = next(name for name in NAMES if name in bpy.data.collections)
OUT = os.path.join(REPO, "src", "assets", "garage", NAMES[CAR] + "-shadow.png")
CELL, GRID, STEPS, EXTENT = 192, 6, 36, 8.0
SUN = Vector((0.2208, 0.7827, 0.582))   # toward the sun, Blender axes (garage-track.json toSun, y/z swapped)
SUN_STRENGTH, SKY_STRENGTH, SUN_SPREAD = 4.0, 1.0, math.radians(4)
SAMPLES = 96

scene = bpy.context.scene
# Only the car: drop the preview stage that the file keeps for its own renders.
for obj in list(bpy.data.objects):
    if CAR not in {c.name for c in obj.users_collection}:
        bpy.data.objects.remove(obj, do_unlink=True)
car = [o for o in bpy.data.collections[CAR].all_objects]
for obj in car:
    obj.hide_render = False

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = CELL
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.cycles.max_bounces = 3

world = bpy.data.worlds.new("ShadowSky")
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
background.inputs["Color"].default_value = (1, 1, 1, 1)
background.inputs["Strength"].default_value = SKY_STRENGTH
scene.world = world

floor_mesh = bpy.data.meshes.new("ShadowFloor")
floor_mesh.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
floor = bpy.data.objects.new("ShadowFloor", floor_mesh)
scene.collection.objects.link(floor)
floor.location.z = -0.002
mat = bpy.data.materials.new("ShadowFloor")
mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (.8, .8, .8, 1)
bsdf.inputs["Roughness"].default_value = 1
floor.data.materials.append(mat)

cam_data = bpy.data.cameras.new("ShadowCam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = EXTENT
cam = bpy.data.objects.new("ShadowCam", cam_data)
scene.collection.objects.link(cam)
cam.location = (0, 0, 10)
cam.rotation_euler = (0, 0, 0)          # looking down, image right = +X (the nose), image up = +Y
scene.camera = cam

sun_data = bpy.data.lights.new("ShadowSun", "SUN")
sun_data.energy = SUN_STRENGTH
sun_data.angle = SUN_SPREAD
sun = bpy.data.objects.new("ShadowSun", sun_data)
scene.collection.objects.link(sun)


def render(channel=1):
    path = os.path.join(bpy.app.tempdir, "shadow.png")
    scene.render.filepath = path
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.array(img.pixels[:], np.float32).reshape(CELL, CELL, 4)[..., channel]
    bpy.data.images.remove(img)
    return px


def silhouette():
    """Where the car is, seen from above (the game's camera looks at it from an angle, so the floor
    just inside its outline is visible under the body: it should be dark, not lit)."""
    scene.render.film_transparent = True
    floor.hide_render = True
    samples = scene.cycles.samples
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    mask = render(3)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    floor.hide_render = False
    scene.render.film_transparent = False
    return mask


def aim(direction):
    sun.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()


# The sun as the car sees it when it points at heading h: rotate the world by +h about Z.
def toward_sun(heading):
    c, s = math.cos(heading), math.sin(heading)
    return Vector((c * SUN.x - s * SUN.y, s * SUN.x + c * SUN.y, SUN.z))


for obj in car:
    obj.hide_render = True
aim(toward_sun(0))
bare = render()          # an empty floor under the same sun: the reference for 'no shadow'
for obj in car:
    obj.hide_render = False

body = silhouette()
atlas = np.zeros((GRID * CELL, GRID * CELL, 4), np.uint8)
for step in range(STEPS):
    heading = math.radians(step * 360 / STEPS)
    aim(toward_sun(heading))
    # A flat floor is lit the same whichever way the sun turns (only its height matters), so the
    # one bare render is the reference for every heading.
    shadowed = render()
    alpha = np.clip(1 - shadowed / np.maximum(bare, 1e-4), 0, 1)
    # Denoising leaves a faint haze over the whole floor: cut it, then lift what is left.
    alpha = np.clip((alpha - .05) / .95, 0, 1)
    alpha = np.maximum(np.clip(alpha * 1.2, 0, 1), body * .95)
    # The edges of the picture are far from the car: fade the last few pixels to nothing.
    edge = np.minimum.reduce(np.meshgrid(np.minimum(np.arange(CELL), CELL - 1 - np.arange(CELL)),
                                         np.minimum(np.arange(CELL), CELL - 1 - np.arange(CELL))))
    alpha *= np.clip(edge / 28, 0, 1) ** 2
    row, col = divmod(step, GRID)
    # Blender's image rows run bottom to top; the file's run top to bottom.
    atlas[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL, 3] = np.rint(alpha[::-1] * 255).astype(np.uint8)
    print(f"heading {step * 360 // STEPS:3d}: peak shadow {alpha.max():.2f}")

picture = bpy.data.images.new("ShadowAtlas", GRID * CELL, GRID * CELL, alpha=True)
picture.colorspace_settings.is_data = True
picture.alpha_mode = "CHANNEL_PACKED"
picture.pixels.foreach_set((atlas[::-1] / 255).astype(np.float32).ravel())
picture.file_format = "PNG"
picture.filepath_raw = OUT
picture.save()
print("Wrote", OUT, os.path.getsize(OUT), "bytes")
