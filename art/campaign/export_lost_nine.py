"""Nine as the campaign's finale finds him, after a year in the wild patch: src/assets/campaign/lost-nine.glb (src/campaign/lost-nine.ts).

    blender -b --factory-startup -P art/campaign/export_lost_nine.py
    node scripts/compress-models.mjs src/assets/campaign/lost-nine.glb

It is Redline's own model for the game with parts taken off and rust baked on, so rebuild Redline first if it has changed. Off are the left
mirror (its stalk is still there), the rear right wheel, which is a model of its own to lie in the grass, and the spoiler, which the mower
had in its blade all year. He leans on the bare hub. Everything but the glass is one mesh with one picture. Add `-- preview.png` for a look.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
CAR = os.path.normpath(os.path.join(HERE, "../../src/assets/garage/garage-car-classic.glb"))
OUT = os.path.normpath(os.path.join(HERE, "../../src/assets/campaign/lost-nine.glb"))
SIZE = 1024
RED = (.32, .012, .012)                 # what a year of sun has left of the paint
HUB = Vector((-1.16, -.74, .355))       # the rear right wheel's middle: forward is +X and left is +Y
SEE_THROUGH = ("Glass", "Headlamp")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=CAR)
car = next(o for o in bpy.data.objects if o.type == "MESH")
bpy.context.view_layer.objects.active = car
car.select_set(True)
bpy.ops.object.transform_apply()
names = [m.name for m in car.data.materials]

# ---------------------------------------------------------------- what is missing
bm = bmesh.new()
bm.from_mesh(car.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.faces.ensure_lookup_table()
seen, wheel, gone = set(), [], []
for first in bm.faces:
    if first in seen:
        continue
    seen.add(first)
    piece, queue = [], [first]
    while queue:
        face = queue.pop()
        piece.append(face)
        for edge in face.edges:
            for other in edge.link_faces:
                if other not in seen:
                    seen.add(other)
                    queue.append(other)
    points = [v.co for f in piece for v in f.verts]
    low, high = (Vector([pick(p[k] for p in points) for k in range(3)]) for pick in (min, max))
    if high.y < -.45 and all(math.hypot(p.x - HUB.x, p.z - HUB.z) < .375 for p in points):
        wheel += piece
    elif low.y > .7 and low.x > .3 and high.x < .6 and low.z > .74:
        gone += piece
    elif names[first.material_index] in ("Rubber", "Cream edge", "Paint", "Gap") and high.x < -1.35 and low.z > .74 and high.x - low.x < .55:
        gone += piece
print("taken off:", len(wheel), "faces of wheel,", len(gone), "of mirror and spoiler")
assert wheel and gone
loose = bpy.data.objects.new("Loose wheel", car.data.copy())
bpy.context.scene.collection.objects.link(loose)
off = {f.index for f in wheel}
other = bm.copy()
other.faces.ensure_lookup_table()
bmesh.ops.delete(other, geom=[f for f in other.faces if f.index not in off], context="FACES")
other.to_mesh(loose.data)
other.free()
bmesh.ops.delete(bm, geom=wheel + gone, context="FACES")
# The bare hub: a rusty disc and the stub it turned on.
for radius, y0, y1 in ((.2, -.7, -.66), (.075, -.8, -.6)):
    made = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=radius, radius2=radius, depth=y1 - y0,
                                 matrix=Matrix.Translation((HUB.x, (y0 + y1) / 2, HUB.z)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    for face in {f for v in made["verts"] for f in v.link_faces}:
        face.material_index = names.index("Metal")
bm.to_mesh(car.data)
bm.free()


# ---------------------------------------------------------------- what the weather did
def weather(material):
    """Emits what the baked picture is to show of this material."""
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    name, base = material.name, tuple(shader.inputs["Base Color"].default_value)[:3]
    tree = material.node_tree
    tree.nodes.clear()
    node = tree.nodes.new

    def noise(size, detail=6, stretch=(1, 1, 1), at=0.):
        place, texture = node("ShaderNodeMapping"), node("ShaderNodeTexNoise")
        place.inputs["Scale"].default_value = stretch
        place.inputs["Location"].default_value = (at, at * 1.7, at * .6)
        tree.links.new(where.outputs["Object"], place.inputs["Vector"])
        tree.links.new(place.outputs["Vector"], texture.inputs["Vector"])
        texture.inputs["Scale"].default_value, texture.inputs["Detail"].default_value, texture.inputs["Roughness"].default_value = size, detail, .65
        return texture.outputs["Fac"] if "Fac" in texture.outputs else texture.outputs[0]

    def ramp(value, low, high, a=0., b=1.):
        fit = node("ShaderNodeMapRange")
        for i, v in enumerate((low, high, a, b)):
            fit.inputs[i + 1].default_value = v
        tree.links.new(value, fit.inputs[0])
        return fit.outputs[0]

    def sums(kind, a, b):
        do = node("ShaderNodeMath")
        do.operation, do.use_clamp = kind, kind != "ADD"
        for i, v in enumerate((a, b)):
            if isinstance(v, float):
                do.inputs[i].default_value = v
            else:
                tree.links.new(v, do.inputs[i])
        return do.outputs[0]

    def mix(a, b, by):
        blend = node("ShaderNodeMixRGB")
        for i, v in ((0, by), (1, a), (2, b)):
            if isinstance(v, tuple):
                blend.inputs[i].default_value = (*v, 1)
            else:
                tree.links.new(v, blend.inputs[i])
        return blend.outputs[0]

    where, shape = node("ShaderNodeTexCoord"), node("ShaderNodeSeparateXYZ")
    tree.links.new(where.outputs["Object"], shape.inputs[0])
    low = ramp(shape.outputs["Z"], .75, .2)
    base = {"Paint": RED, "Carbon": (.03, .03, .032)}.get(name, base)
    # Sun has bleached it in clouds; water has run down the sides; what is low is muddy, and a little moss sits in it.
    bleached = tuple(min(1, c * .8 + .1) for c in base) if name == "Paint" else tuple(c * .72 + .02 for c in base)
    colour = mix(base, bleached, ramp(noise(3.1), .4, .7))
    rusts = {"Paint": .1, "Metal": .16, "Rim": .1, "Show caliper": .2, "Cream edge": .0, "Black trim": -.02}
    if name in rusts:
        size = noise(2.3, 9, at=3.)
        streaks = noise(6., 5, (1, 1, .16), 7.)
        amount = sums("ADD", sums("ADD", size, sums("MULTIPLY", streaks, .28)), sums("MULTIPLY", low, .1))
        edge = .795 - rusts[name]
        # A dark rim where the paint has lifted, then orange, then the deep brown in the middle.
        rust = mix((.30, .085, .018), (.085, .026, .012), ramp(noise(16., 8, at=11.), .38, .62))
        rust = mix((.46, .17, .04), rust, ramp(amount, edge + .012, edge + .07))
        colour = mix(colour, tuple(c * .4 for c in base), ramp(amount, edge - .035, edge - .005))
        colour = mix(colour, rust, ramp(amount, edge - .004, edge + .008))
    colour = mix(colour, (.115, .078, .042), sums("MULTIPLY", ramp(noise(7., at=5.), .42, .62), sums("MULTIPLY", low, .75)))
    colour = mix(colour, (.07, .1, .022), sums("MULTIPLY", ramp(noise(5., 8, at=17.), .6, .68), .7))
    glow, out, image = node("ShaderNodeEmission"), node("ShaderNodeOutputMaterial"), node("ShaderNodeTexImage")
    tree.links.new(colour, glow.inputs[0])
    tree.links.new(glow.outputs[0], out.inputs[0])
    image.image = picture
    tree.nodes.active = image


picture = bpy.data.images.new("Lost Nine", SIZE, SIZE)
bpy.ops.object.select_all(action="DESELECT")
for ob in (car, loose):
    ob.select_set(True)
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name="UVMap")
bpy.context.view_layer.objects.active = car
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.002, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")
for material in list(bpy.data.materials):
    if material.users and material.name not in SEE_THROUGH:
        weather(material)
for name in SEE_THROUGH:
    # The bake wants a picture in every material; what it paints for these is not used.
    tree = bpy.data.materials[name].node_tree
    image = tree.nodes.new("ShaderNodeTexImage")
    image.image = bpy.data.images.new("Not used", 8, 8)
    tree.nodes.active = image
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 8
scene.render.bake.margin = 6
bpy.ops.object.bake(type="EMIT", use_clear=True)


# ---------------------------------------------------------------- one mesh, one picture
def finish(name, colour=None, rough=.62, metal=0., alpha=1.):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value, shader.inputs["Metallic"].default_value, shader.inputs["Alpha"].default_value = rough, metal, alpha
    if colour:
        shader.inputs["Base Color"].default_value = (*colour, 1)
    else:
        image = tree.nodes.new("ShaderNodeTexImage")
        image.image = picture
        tree.links.new(image.outputs["Color"], shader.inputs["Base Color"])
    return material


weathered, murky = finish("Weathered"), finish("Murky glass", (.035, .04, .03), .38)
for ob in (car, loose):
    clear = [m.name in SEE_THROUGH for m in ob.data.materials]
    kinds = [int(clear[p.material_index]) for p in ob.data.polygons]
    ob.data.materials.clear()
    ob.data.materials.append(weathered)
    if any(kinds):
        ob.data.materials.append(murky)
    ob.data.polygons.foreach_set("material_index", kinds)
car.name = "Nine"
# Down on the hub, across the line between the front right wheel and the rear left one.
stands, across = Vector((1.1, -.75, 0)), (Vector((1.1, -.75, 0)) - Vector((HUB.x, .75, 0))).normalized()
drop = Matrix.Translation(stands) @ Matrix.Rotation(math.radians(-7), 4, across) @ Matrix.Translation(-stands)
if (drop @ HUB).z > HUB.z:
    drop = Matrix.Translation(stands) @ Matrix.Rotation(math.radians(7), 4, across) @ Matrix.Translation(-stands)
car.data.transform(drop)
# The wheel lies face up, about its own middle.
loose.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X") @ Matrix.Translation(-HUB))
loose.data.transform(Matrix.Translation((0, 0, -min(v.co.z for v in loose.data.vertices))))
for ob in (car, loose):
    ob.data.calc_loop_triangles()
    print(ob.name, len(ob.data.loop_triangles), "triangles")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_image_format="WEBP", export_image_quality=82)

if "--" in sys.argv:
    loose.location = (-2.0, -1.5, 0)
    scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (.5, .6, .75, 1)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy, sun.rotation_euler = 3.5, (.6, .3, 0)
    eye = bpy.data.objects.new("Eye", bpy.data.cameras.new("Eye"))
    bpy.ops.mesh.primitive_plane_add(size=30)
    for ob in (sun, eye):
        scene.collection.objects.link(ob)
    scene.camera, scene.cycles.samples = eye, 24
    scene.render.resolution_x, scene.render.resolution_y = 900, 560
    eye.data.angle = math.radians(32)
    for i, at in enumerate(((-6.5, -4, 3.6), (5.5, 5, 3.6), (0, -.01, 10))):
        eye.location = at
        eye.rotation_euler = (Vector((0, 0, .4)) - eye.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = sys.argv[-1].replace(".png", f"-{i}.png")
        bpy.ops.render.render(write_still=True)
