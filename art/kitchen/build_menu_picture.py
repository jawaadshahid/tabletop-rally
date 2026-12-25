"""The Kitchen's picture in the menus, in the style of the four in src/assets/brand/rooms.webp: a checked cloth from straight above,
cooking things round its edges, late sun and a chequered line. The track card shows the top of it. Run headless:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/kitchen/build_menu_picture.py
    ... -- --quick      small and grainy, into the folder for temporary files

It writes src/assets/brand/kitchen.webp from the track's own models: kitchen_models.py, kitchen_bits.py and kitchen_rest.py."""
import math
import os
import sys
import tempfile

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
import kitchen_bits as bits                                             # noqa: E402
from kitchen_models import MODELS, Maker, U, garlic, lemon              # noqa: E402
import kitchen_rest                                                     # noqa: E402,F401
from making import linear                                               # noqa: E402

QUICK = "--quick" in sys.argv
WIDE, TALL = .50, .50 * 1672 / 941                                      # metres of cloth in the picture
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def put(name, make, x, y, size, turn=0.0, grow=1.0, registered=False, round=0):
    """One thing, its middle this far right of and above the picture's middle, in metres, turned by degrees. The track's models are
    cut for a phone: `round` smooths them for a picture."""
    m = Maker(name, None, x / U, -y / U, 0, -math.radians(turn))
    if registered:
        MODELS[make](m, {"n": make, "x": 0, "y": 0, "z0": 0, "halfX": size[0] / 2 / U, "halfY": size[1] / 2 / U}, *size)
    else:
        make(m, *size)
    for o in m.made if round else ():
        o.modifiers.new("Round", "SUBSURF").render_levels = round
    if grow != 1:
        middle = Vector((x, y, 0))
        for o in m.made:
            o.matrix_world = o.matrix_world.copy()
            o.location = middle + (o.location - middle) * grow
            o.scale = (grow, grow, grow)


# ------------------------------------------------------------------ the cloth: two crossing sets of stripes, woven, with a few soft folds
def cloth():
    n = 220
    points = []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = (i / n - .5) * WIDE * 1.5, (j / n - .5) * TALL * 1.3
            fold = .0022 * math.sin(9 * x + 5 * y + 1) + .0016 * math.sin(17 * x - 8 * y) + .0010 * math.sin(4 * x + 23 * y + 2)
            points.append((x, y, fold - .0046))
    mesh = bpy.data.meshes.new("Cloth")
    mesh.from_pydata(points, [], [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)])
    for p in mesh.polygons:
        p.use_smooth = True
    mat = bpy.data.materials.new("Cloth")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(k for k in nodes if k.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = .92
    bsdf.inputs["Specular IOR Level"].default_value = .15
    place, apart = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeSeparateXYZ")
    links.new(place.outputs["Position"], apart.inputs[0])

    def sums(kind, a, b):
        node = nodes.new("ShaderNodeMath")
        node.operation = kind
        for k, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                node.inputs[k].default_value = v
            else:
                links.new(v, node.inputs[k])
        return node.outputs[0]
    # Turned a little, as a cloth lies.
    c, s = math.cos(.42), math.sin(.42)
    x, y = apart.outputs[0], apart.outputs[1]
    along, over = sums("ADD", sums("MULTIPLY", x, c), sums("MULTIPLY", y, s)), sums("SUBTRACT", sums("MULTIPLY", y, c), sums("MULTIPLY", x, s))
    stripe = lambda v: sums("GREATER_THAN", sums("PINGPONG", v, .052), .026)
    both = sums("MULTIPLY", sums("ADD", stripe(along), stripe(over)), .5)
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*linear("#8f2a26"), 1)
    ramp.color_ramp.elements[1].color = (*linear("#521519"), 1)
    middle = ramp.color_ramp.elements.new(.5)
    middle.color = (*linear("#701d1f"), 1)
    links.new(both, ramp.inputs[0])
    links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    weave = sums("ADD", sums("SINE", sums("MULTIPLY", along, 5200), 0), sums("SINE", sums("MULTIPLY", over, 5200), 0))
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = .35, .0006
    links.new(weave, bump.inputs["Height"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new("Cloth", mesh))


def finish_line():
    """Two rows of squares across the cloth, where the other four pictures have it."""
    m = Maker("Finish line", None)
    way, square = math.radians(24.5), .0125
    d, u, at = Vector((math.cos(way), math.sin(way), 0)), Vector((-math.sin(way), math.cos(way), 0)), Vector((0, -.172, .0006))
    for row in range(2):
        for k in range(-30, 31):
            a = at + d * square * k + u * square * row
            m.flat("matte", "#efe6d0" if (row + k) % 2 else "#17171a", [tuple(p)[:2] for p in (a, a + d * square, a + d * square + u * square, a + u * square)], (0, 0, at.z))


cloth()
finish_line()
put("Pan", "Frying pan", .165, .345, (.150, .150, .034), 150, 1.35, registered=True)
put("Tomato", bits.peppers, -.205, .395, (.10, .07, .05), 20, 1.3)
put("Garlic", garlic, -.120, .418, (.046, .046, .042), 30, 1.15)
put("Lemon", lemon, -.215, .285, (.05, .04, .038), 60, 1.2)
put("Whisk", bits.whisk, -.215, .100, (.24, .055, .055), 78, round=2)
put("Cheese", bits.cheese_wedge, .215, .060, (.12, .06, .045), 105, 1.25)
for k, (x, y, turn) in enumerate(((.118, -.352, 20), (.214, -.300, 140), (.205, -.405, 250))):
    put(f"Biscuit {k}", "Biscuit", x, y, (.077, .077, .008), turn, 1.12, registered=True, round=1)
put("Spoons", bits.spoons, -.170, -.345, (.26, .06, .02), 62, 1.15)
put("Walnut", bits.walnut, -.205, -.120, (.034, .030, .026), 15, 1.1)

sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy, sun.data.color, sun.data.angle = 7.5, (1, .78, .52), .03
sun.rotation_euler = Vector((-.62, .55, .62)).to_track_quat("Z", "Y").to_euler()
fill = bpy.data.objects.new("Fill", bpy.data.lights.new("Fill", "AREA"))
fill.data.energy, fill.data.color, fill.data.size = 11, (.62, .74, 1), 1.2
fill.location = (.9, -.7, 1.1)
fill.rotation_euler = (fill.location).to_track_quat("Z", "Y").to_euler()
# The window's bars, far above, let the sun in as soft patches.
for k in range(7):
    bar = Maker("Window bar", None)
    bar.box("matte", "#ffffff", (3, (.020, .055)[k % 2], .01), (0, 0, 0))
    for o in bar.made:
        o.matrix_world = Matrix.Translation(Vector((-.62, .55, .62)) * 1.9 + Vector((0, (k - 3) * .19, 0))) @ Matrix.Rotation(.9, 4, "Z")
        o.visible_camera = False
view = bpy.data.objects.new("View", bpy.data.cameras.new("View"))
view.location, view.data.lens, view.data.sensor_fit, view.data.sensor_height = (0, 0, 2.2), 36 * 2.2 / TALL, "VERTICAL", 36
for o in (sun, fill, view):
    scene.collection.objects.link(o)
scene.camera = view
scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.30, .26, .30, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = (24, True) if QUICK else (400, True)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.resolution_x, scene.render.resolution_y = (470, 836) if QUICK else (706, 1254)
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.quality = 82
scene.render.filepath = os.path.join(tempfile.gettempdir(), "kitchen-menu.webp") if QUICK else os.path.join(HERE, "..", "..", "src", "assets", "brand", "kitchen.webp")
bpy.ops.render.render(write_still=True)
print("Wrote", scene.render.filepath)
