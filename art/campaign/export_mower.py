"""Export the Garage's own mower, the right way up and ready to mow, for the campaign's film (src/campaign/real-mower.ts).

    blender -b art/garage/props.blend -P art/campaign/export_mower.py
    node scripts/compress-models.mjs src/assets/campaign/mower.glb

It only reads props.blend and never saves it. In the Garage the mower lies upside down with its handle folded and its grass catcher off;
here the handle is swung up and the catcher is on. Refine the mower itself in props.blend, and run this again.

What it writes faces along +X with its front edge at x = 0 and its wheels on the ground, in metres. One mesh a colour, no pictures: a few
draw calls, and nothing more for a phone to hold.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "assets", "campaign", "mower.glb")
FRONT = -.337                          # the bumper, in the mower's own frame, where -Y is forwards
KNOB = Vector((0, .5, .427))           # where the handle folds
SLOPE = math.atan2(.427 - .17, .5 - .27)
# sRGB, how rough, how metallic. As the Garage's pictures of them look, seen from a car's length away.
LOOKS = {
    "Mower green": ("#1f6b35", .32, 0), "Black plastic": ("#1d1e1f", .5, 0), "Tyre rubber": ("#191a1a", .85, 0), "Mower wheel hub grey": ("#a9aba4", .45, 0),
    "Brushed steel": ("#b9bcbd", .35, .6), "Mower engine alloy": ("#8d9194", .45, .4), "Mower engine shroud": ("#2b2d2f", .3, 0), "Tool handle yellow": ("#e9b51e", .4, 0),
    "Tool chest red": ("#b5211c", .3, 0), "Mower fuel tank": ("#d8cfb2", .35, 0), "Mower muffler": ("#5b4f47", .7, .3), "Mop strings": ("#dcd8c8", .9, 0),
    "Grass catcher fabric": ("#30382f", .95, 0), "Caked grass under the deck": ("#3f4a22", .95, 0),
}
LEFT_OUT = ("clippings", "clump", "cable", "axle", "spindle", "blade", "airfilter.rib", "muffler.slot", "lever")


def linear(c):
    return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4


def look(name):
    material = bpy.data.materials.new("Film " + name)
    material.use_nodes = True
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    colour, rough, metal = LOOKS[name]
    shader.inputs["Base Color"].default_value = [linear(int(colour[i:i + 2], 16) / 255) for i in (1, 3, 5)] + [1]
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    return material


swing = Matrix.Translation(KNOB) @ Matrix.Rotation(SLOPE, 4, "X") @ Matrix.Translation(-KNOB)
place = Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Translation((0, -FRONT, 0))
groups = {}
for source in bpy.data.collections["Prop.Mower"].all_objects:
    if source.type != "MESH" or any(word in source.name for word in LEFT_OUT):
        continue
    # A tyre's tread is not seen at this size.
    if source.name.endswith("tyre"):
        thin = source.modifiers.new("Thin", "DECIMATE")
        thin.ratio = .3
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    turn = swing if any(word in source.name for word in ("handle.upper", "handle.grip", "bail")) else Matrix()
    # The catcher hangs between the handle's two tubes.
    if "catcher" in source.name:
        turn = Matrix.Diagonal((.88, 1, 1, 1))
    mesh.transform(place @ turn @ source.matrix_basis)
    for polygon in mesh.polygons:
        name = source.material_slots[polygon.material_index].material.name
        groups.setdefault(name, []).append((mesh, polygon.index))

bpy.ops.object.select_all(action="DESELECT")
total = 0
for name, faces in groups.items():
    whole = bmesh.new()
    by_mesh = {}
    for mesh, index in faces:
        by_mesh.setdefault(mesh, set()).add(index)
    for mesh, wanted in by_mesh.items():
        part = bmesh.new()
        part.from_mesh(mesh)
        part.faces.ensure_lookup_table()
        bmesh.ops.delete(part, geom=[f for f in part.faces if f.index not in wanted], context="FACES")
        alone = bpy.data.meshes.new("part")
        part.to_mesh(alone)
        part.free()
        whole.from_mesh(alone)
    joined = bpy.data.meshes.new("Mower " + name)
    whole.to_mesh(joined)
    whole.free()
    joined.materials.clear()
    joined.materials.append(look(name))
    for polygon in joined.polygons:
        polygon.material_index = 0
    joined.calc_loop_triangles()
    total += len(joined.loop_triangles)
    node = bpy.data.objects.new("Mower " + name, joined)
    bpy.context.scene.collection.objects.link(node)
    node.select_set(True)

bpy.ops.export_scene.gltf(filepath=os.path.normpath(OUT), export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_apply=False)
print("mower:", total, "triangles in", len(groups), "meshes")
