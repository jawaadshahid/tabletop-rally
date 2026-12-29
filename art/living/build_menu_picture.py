"""The Living Room's picture in the menus, in the style of the four in src/assets/brand/rooms.webp and the Kitchen's: a rug from
straight above, living-room things round its edges, lamp light and a chequered line. The track card shows the top of it. Run headless:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/living/build_menu_picture.py
    ... -- --quick      small and grainy, into the folder for temporary files

It writes src/assets/brand/living.webp from the track's own models (living_models.py)."""
import math
import os
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
from living_models import MODELS, Maker, U, things                      # noqa: E402
from making import linear                                               # noqa: E402

QUICK = "--quick" in sys.argv
WIDE, TALL = .50, .50 * 1672 / 941                                      # metres of rug in the picture
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def put(name, make, x, y, size, turn=0.0, grow=1.0, round=0, **how):
    """One thing, its middle this far right of and above the picture's middle, in metres, turned by degrees. The track's models are
    cut for a phone: `round` smooths them for a picture."""
    m = Maker(name, None, x / U, -y / U, 0, -math.radians(turn))
    if isinstance(make, str):
        MODELS[make](m, {"n": make, "x": 0, "y": 0, "z0": 0, "halfX": size[0] / 2 / U, "halfY": size[1] / 2 / U}, *size)
    else:
        make(m, *size, **how)
    for o in m.made if round else ():
        o.modifiers.new("Round", "SUBSURF").render_levels = round
    if grow != 1:
        middle = Vector((x, y, 0))
        for o in m.made:
            o.matrix_world = o.matrix_world.copy()
            o.location = middle + (o.location - middle) * grow
            o.scale = (grow, grow, grow)
    return m


# ------------------------------------------------------------------ the rug: deep teal wool, with diamonds woven in and a few soft folds
def rug():
    n = 220
    points = []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = (i / n - .5) * WIDE * 1.5, (j / n - .5) * TALL * 1.3
            fold = .0020 * math.sin(7 * x + 4 * y + 1) + .0012 * math.sin(15 * x - 9 * y)
            points.append((x, y, fold - .0040))
    mesh = bpy.data.meshes.new("Rug")
    mesh.from_pydata(points, [], [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)])
    for p in mesh.polygons:
        p.use_smooth = True
    mat = bpy.data.materials.new("Rug")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(k for k in nodes if k.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = .95
    bsdf.inputs["Specular IOR Level"].default_value = .1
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
    # Diamonds: two sets of slanting bands, and a thin line where they cross.
    x, y = apart.outputs[0], apart.outputs[1]
    one, two = sums("ADD", sums("MULTIPLY", x, .82), sums("MULTIPLY", y, .57)), sums("SUBTRACT", sums("MULTIPLY", x, .82), sums("MULTIPLY", y, .57))
    band = lambda v, wide: sums("LESS_THAN", sums("PINGPONG", v, .06), wide)
    lines = sums("MAXIMUM", band(one, .005), band(two, .005))
    fill = sums("MULTIPLY", sums("GREATER_THAN", sums("PINGPONG", one, .12), .06), sums("GREATER_THAN", sums("PINGPONG", two, .12), .06))
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*linear("#1d5a5f"), 1)
    ramp.color_ramp.elements[1].color = (*linear("#e2cf9f"), 1)
    middle = ramp.color_ramp.elements.new(.4)
    middle.color = (*linear("#123f46"), 1)
    links.new(sums("ADD", sums("MULTIPLY", fill, .4), lines), ramp.inputs[0])
    links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    tufts = sums("ADD", sums("SINE", sums("MULTIPLY", x, 4200), 0), sums("SINE", sums("MULTIPLY", y, 4200), 0))
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = .5, .0008
    links.new(tufts, bump.inputs["Height"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new("Rug", mesh))


def finish_line():
    """Two rows of squares across the rug, where the other pictures have it."""
    m = Maker("Finish line", None)
    way, square = math.radians(24.5), .0125
    d, u, at = Vector((math.cos(way), math.sin(way), 0)), Vector((-math.sin(way), math.cos(way), 0)), Vector((0, -.172, .0006))
    for row in range(2):
        for k in range(-30, 31):
            a = at + d * square * k + u * square * row
            m.flat("matte", "#efe6d0" if (row + k) % 2 else "#17171a", [tuple(p)[:2] for p in (a, a + d * square, a + d * square + u * square, a + u * square)], (0, 0, at.z))


def record(m, r):
    """A long player out of its sleeve: grooves that catch the light, and a red label."""
    bands = [(r, 0), (r * .985, 0), (r * .96, 1), (r * .82, 1), (r * .81, 2), (r * .68, 1), (r * .67, 2), (r * .55, 1), (r * .54, 2), (r * .44, 1), (r * .43, 0), (r * .34, 0)]
    n, bm, rings, looks = 128, bmesh.new(), [], []
    for far, kind in bands:
        rings.append([bm.verts.new((far * math.cos(i * 2 * math.pi / n), far * math.sin(i * 2 * math.pi / n), .002)) for i in range(n)])
    for (a, (_, kind)), b in zip(zip(rings, bands), rings[1:]):
        for i in range(n):
            bm.faces.new((b[i], a[i], a[(i + 1) % n], b[(i + 1) % n]))
            looks.append(kind)
    disc = m.add(bm, "gloss", "#ffffff", as_drawn=True)
    tint = disc.data.color_attributes["Tint"].data
    for p, kind in zip(disc.data.polygons, looks):
        for loop in p.loop_indices:
            c = disc.data.vertices[disc.data.loops[loop].vertex_index].co
            fan = abs(math.cos(math.atan2(c.y, c.x) - .9)) ** 12
            shade = (.012, .018 + .3 * fan, .006)[kind] + (.04 * fan if kind != 1 else 0)
            tint[loop].color = (shade, shade, shade * 1.08, 1)
    m.turned("gloss", "#101114", [(r, 0), (r, .002)], sides=96)
    m.turned("satin", "#c8402f", [(r * .34, .0022), (r * .05, .0022), (0, .0022)], sides=64)
    m.turned("satin", "#f1e3b8", [(r * .2, .0024), (r * .17, .0024)], sides=64)
    m.turned("alloy", "#d9dce0", [(r * .035, 0), (r * .035, .004), (0, .005)], sides=16)


rug()
finish_line()
record(Maker("Record", None, .150 / U, -.330 / U, 0, 0), .15)
put("Popcorn", things.popcorn, -.165, .345, (.11, .11, .06), 10, 1.5, round=1, room=.2)
put("Remote", "Remote", -.215, .110, (.19, .05, .022), 76, 1.15, round=1)
put("Teacup", "Teacup", .205, .060, (.085, .085, .06), 200, 1.2, round=1)
put("Wool", "Knitting basket", -.150, -.370, (.2, .2, .1), 30, 1.0, round=1)
put("Books", things.pile, .170, -.350, (.19, .14, .07), 18, 1.0, room=.1, covers=(3, 14, 22))
put("Coasters", "Coasters", -.215, -.110, (.09, .09, .014), 25, 1.0)

sun = bpy.data.objects.new("Lamp", bpy.data.lights.new("Lamp", "SUN"))
sun.data.energy, sun.data.color, sun.data.angle = 6.5, (1, .76, .5), .05
sun.rotation_euler = Vector((-.62, .55, .62)).to_track_quat("Z", "Y").to_euler()
fill = bpy.data.objects.new("Fill", bpy.data.lights.new("Fill", "AREA"))
fill.data.energy, fill.data.color, fill.data.size = 11, (.62, .74, 1), 1.2
fill.location = (.9, -.7, 1.1)
fill.rotation_euler = (fill.location).to_track_quat("Z", "Y").to_euler()
# The window's bars, far above, let the light in as soft patches.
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
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.30, .26, .24, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = (24, True) if QUICK else (400, True)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.resolution_x, scene.render.resolution_y = (470, 836) if QUICK else (706, 1254)
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.quality = 82
scene.render.filepath = os.path.join(tempfile.gettempdir(), "living-menu.webp") if QUICK else os.path.join(HERE, "..", "..", "src", "assets", "brand", "living.webp")
bpy.ops.render.render(write_still=True)
print("Wrote", scene.render.filepath)
