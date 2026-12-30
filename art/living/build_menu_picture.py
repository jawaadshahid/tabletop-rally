"""The Living Room's picture in the menus, in the style of the four in src/assets/brand/rooms.webp and the Kitchen's: the room's
rug on its parquet from straight above, living-room things round the edges, lamp light and a chequered line. The track card shows the top of it. Run headless:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/living/build_menu_picture.py
    ... -- --quick      small and grainy, into the folder for temporary files

It writes src/assets/brand/living.webp from the track's own models (living_models.py)."""
import math
import os
import subprocess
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


# ------------------------------------------------------------------ the room's own floor and rug
def pictured(name, corners, uvs, image, relief=None, strength=.8, rough=.6, knots=None):
    """A flat piece of the picture's ground with a picture on it. `knots` is how many knots of wool it is, across and up."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    layer = mesh.uv_layers.new(name="UVMap")
    for k, uv in enumerate(uvs):
        layer.data[k].uv = uv
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(k for k in nodes if k.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    colour = nodes.new("ShaderNodeTexImage")
    colour.image, colour.interpolation = bpy.data.images.load(image), "Closest" if knots else "Cubic"
    links.new(colour.outputs[0], bsdf.inputs["Base Color"])
    if relief:
        node, bump = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeNormalMap")
        node.image = bpy.data.images.load(relief)
        node.image.colorspace_settings.name = "Non-Color"
        bump.inputs["Strength"].default_value = strength
        links.new(node.outputs[0], bump.inputs["Color"])
        links.new(bump.outputs[0], bsdf.inputs["Normal"])
    if knots:                                                             # each knot is a little round tuft
        bsdf.inputs["Specular IOR Level"].default_value = .1
        at, apart, bump = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeBump")
        links.new(at.outputs[0], apart.inputs[0])
        waves = []
        for axis in (0, 1):
            times, wave, size = nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeMath")
            times.operation, wave.operation, size.operation = "MULTIPLY", "SINE", "ABSOLUTE"
            times.inputs[1].default_value = math.pi * knots[axis]
            links.new(apart.outputs[axis], times.inputs[0])
            links.new(times.outputs[0], wave.inputs[0])
            links.new(wave.outputs[0], size.inputs[0])
            waves.append(size.outputs[0])
        high = nodes.new("ShaderNodeMath")
        high.operation = "MULTIPLY"
        links.new(waves[0], high.inputs[0])
        links.new(waves[1], high.inputs[1])
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = .55, .0012
        links.new(high.outputs[0], bump.inputs["Height"])
        links.new(bump.outputs[0], bsdf.inputs["Normal"])
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))


def ground():
    """The herringbone floor, and a corner of the rug lying across it from the upper right, its fringe along the short side. Both
    are the track's own pictures, the rug a little smaller than life so that its border can be seen whole."""
    textures = os.path.join(HERE, "textures")
    half, tile, turn = 1.0, 2.1, math.radians(33)
    square = [(-half, -half), (half, -half), (half, half), (-half, half)]
    spin = lambda x, y, a: (x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))
    low = -.0052
    pictured("Parquet", [(x, y, low) for x, y in square], [tuple(c / tile * 1.25 for c in spin(x + .31, y + .12, math.radians(45) - turn)) for x, y in square],
             os.path.join(textures, "parquet.png"), os.path.join(textures, "parquet-nrm.png"), .7, .42)
    knots = os.path.join(tempfile.gettempdir(), "living-knots.png")
    subprocess.run(["python3", os.path.join(HERE, "make_rug.py"), "--knots", knots], check=True)
    # The rug's lower left corner, 1150 knots by 815, and which way its long side runs.
    across, up, size = 1150, 815, .0027
    corner = Vector((-.190, -.255, 0))
    out = lambda a, b, z: tuple(corner + Vector((*spin(a * size, b * size, turn), z)))
    pictured("Rug", [out(a, b, -.0006) for a, b in ((0, 0), (across, 0), (across, up), (0, up))], [(0, 0), (1, 0), (1, 1), (0, 1)], knots, rough=.95, knots=(across, up))
    m = Maker("Rug edge", None)
    thick = [out(a, b, z) for a, b, z in ((0, 0, -.0006), (across, 0, -.0006), (across, 0, low), (0, 0, low))], [out(a, b, z) for a, b, z in ((0, up, -.0006), (0, 0, -.0006), (0, 0, low), (0, up, low))]
    for face in thick:
        m.sheet("matte", "#cdbf9f", face)
    for k in range(0, up, 5):                                             # the fringe: the warp's ends, knotted in little bunches
        lean = 2.6 * math.sin(k * 1.7) + 1.4 * math.sin(k * .37)
        for q in (-1.3, 0, 1.3):
            m.hose("matte", ("#efe4cb", "#e2d5b8", "#f4ead4")[(k // 5) % 3], [out(1, k + 2.5 + q * .5, -.0018), out(-6, k + 2.5 + q * .2, -.0016), out(-15, k + 2.5 + q + lean * .5, low + .0012), out(-25 - 2 * math.sin(k), k + 2.5 + q * 1.5 + lean, low + .0010)], .0010, 5)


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


ground()
finish_line()
record(Maker("Record", None, .150 / U, -.330 / U, 0, 0), .15)
put("Popcorn", things.popcorn, -.165, .345, (.11, .11, .06), 10, 1.5, round=1, room=.2)
put("Remote", "Remote", -.215, .110, (.19, .05, .022), 76, 1.15, round=1)
put("Teacup", "Teacup", .205, .060, (.085, .085, .06), 200, 1.2, round=1)
put("Wool", "Knitting basket", -.150, -.370, (.2, .2, .1), 30, 1.0, round=1)
put("Books", things.pile, .170, -.350, (.19, .14, .07), 18, 1.0, room=.1, covers=(3, 14, 22))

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
