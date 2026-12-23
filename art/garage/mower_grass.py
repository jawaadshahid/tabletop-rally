"""Make the lawn mower's grass look like grass. Run inside props.blend (Scripting tab, or the
Blender MCP); it changes the open scene and does not save it.

    1. textures/grass.png and grass-dry.png come from make_grass_texture.py.
    2. The grass materials (fresh clippings, dry clippings, the mat caked under the deck) get
       a blade texture times a tint, the same way the mower's paint is wired, so the game's
       exporter picks it up.
    3. Every clump under the deck (Mower.deck.clump.*) gets a bundle of real curved blades lying
       across it, parented to the clump: Mower.grass.<clump>.
    4. Every pile on the floor (Mower.clippings.*) is nothing but blades: a loose drift, thick in the
       middle and straggling at the edges. The mound that marks it shrinks out of sight.

Safe to run again: it deletes the Mower.grass.* objects it made before and rebuilds them.
It never touches the blade's driving face, the deck or any other part.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(bpy.data.filepath)           # art/garage
sys.path.insert(0, HERE)
from export_garage import box_project  # noqa: E402

COL = bpy.data.collections["Prop.Mower"]


# ------------------------------------------------------------------ materials
def grassy(name, texture, tint, roughness, tile):
    mat = bpy.data.materials[name]
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    for n in [n for n in nodes if n.type in {"TEX_IMAGE", "MIX", "UVMAP"}]:
        nodes.remove(n)
    uv = nodes.new("ShaderNodeUVMap")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(HERE, "textures", texture), check_existing=True)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    mix.inputs[7].default_value = (*tint, 1)
    links.new(uv.outputs["UV"], tex.inputs["Vector"])
    links.new(tex.outputs["Color"], mix.inputs[6])
    links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    mat["tile"] = tile
    mat.diffuse_color = (*[c * .5 for c in tint], 1)


grassy("Grass clippings", "grass.png", (1.0, 1.0, .95), .85, .14)
grassy("Grass clippings dry", "grass-dry.png", (1.0, .98, .9), .9, .14)
grassy("Caked grass under the deck", "grass-dry.png", (.42, .4, .3), .95, .2)


# ---------------------------------------------------------------------- blades
def blade(bm, base, heading, length, width, lift, curl, segments=4):
    """One curved blade lying on the surface: rises a little, droops at the tip, tapers to a point."""
    d = Vector((math.cos(heading), math.sin(heading), 0))
    n = Vector((-d.y, d.x, 0))
    rows = []
    for i in range(segments + 1):
        t = i / segments
        centre = base + d * length * t + n * curl * length * (t * t) + Vector((0, 0, lift * math.sin(math.pi * min(1, t * .85 + .1))))
        if i == segments:
            tip = bm.verts.new(centre)
            rows.append((tip, tip))
        else:
            w = width * (1 - t) ** .7 / 2
            rows.append((bm.verts.new(centre + n * w), bm.verts.new(centre - n * w)))
    for (a, b), (c, e) in zip(rows, rows[1:]):
        face = bm.faces.new((a, b, c)) if c is e else bm.faces.new((a, b, e, c))
        face.normal_update()
        if face.normal.z < 0:
            face.normal_flip()


# Clean up an earlier run.
for o in [o for o in bpy.data.objects if o.name.startswith("Mower.grass.")]:
    mesh = o.data
    bpy.data.objects.remove(o, do_unlink=True)
    if mesh.users == 0:
        bpy.data.meshes.remove(mesh)

fresh = bpy.data.materials["Grass clippings"]
dry = bpy.data.materials["Grass clippings dry"]
made = 0
blades_total = 0
for clump in sorted((o for o in COL.all_objects if o.type == "MESH" and (o.name.startswith("Mower.clippings.") or o.name.startswith("Mower.deck.clump."))),
                    key=lambda o: o.name):
    rnd = random.Random(clump.name)
    verts = [v.co for v in clump.data.vertices]
    xs, ys, zs = [v.x for v in verts], [v.y for v in verts], [v.z for v in verts]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    radius = max(max(xs) - min(xs), max(ys) - min(ys)) / 2
    top, floor = max(zs), min(zs)
    pressed = clump.name.startswith("Mower.deck.clump.")        # caked on, so flatter and denser
    area = math.pi * radius * radius
    count = max(5, min(150, int(area / (5.5e-5 if pressed else 9e-5))))
    if not pressed:
        # The mound only says where the pile is and how big: remember that, then sink it into the floor.
        if "drift" not in clump:
            clump["drift"] = [cx, cy, radius]
            for v in clump.data.vertices:
                v.co = Vector((cx, cy, -.004)) + (v.co - Vector((cx, cy, 0))) * .02
        cx, cy, radius = clump["drift"]
        area = math.pi * radius * radius
    base_mat = (clump.data.materials[0] if clump.data.materials else fresh)
    material = dry if (pressed or "dry" in base_mat.name) else fresh

    bm = bmesh.new()
    if not pressed:
        # Cut by the mower and thrown: short pieces lying flat every way, thickest along a swath and thinning out from it.
        lean, thin, stretch = rnd.uniform(0, math.pi), rnd.uniform(.35, .6), rnd.uniform(1.2, 1.7)
        for _ in range(int(8 + area * 36000)):
            far = abs(rnd.gauss(0, .62)) if rnd.random() < .8 else rnd.uniform(.9, 3.2)
            a = rnd.uniform(0, 2 * math.pi)
            u, v = far * radius * stretch * math.cos(a), far * radius * thin * math.sin(a)
            px, py = cx + u * math.cos(lean) - v * math.sin(lean), cy + u * math.sin(lean) + v * math.cos(lean)
            heap = max(0, 1 - far) * min(.005, radius * .10)
            heading, length = rnd.uniform(0, 2 * math.pi), rnd.triangular(.004, .026, .009)
            middle = Vector((px - math.cos(heading) * length / 2, py - math.sin(heading) * length / 2, .0005 + heap * rnd.random()))
            blade(bm, middle, heading, length, rnd.uniform(.0014, .0027), rnd.uniform(.0002, .0012), rnd.gauss(0, .16), segments=2)
        count = 0
    for _ in range(count):
        # Denser towards the middle of the pile.
        d = radius * .92 * rnd.random() ** .8
        a = rnd.uniform(0, 2 * math.pi)
        px, py = cx + d * math.cos(a), cy + d * math.sin(a)
        mound = top if d < radius * .55 else max(floor, top * (1 - (d - radius * .55) / (radius * .45)))
        length = rnd.uniform(.014, .034) * (.7 if pressed else 1)
        blade(bm, Vector((px, py, mound + .0004)), rnd.uniform(0, 2 * math.pi), length,
              rnd.uniform(.0016, .0026), rnd.uniform(.0008, .0025 if pressed else .0055), rnd.uniform(-.35, .35))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    mesh = bpy.data.meshes.new("Mower.grass." + clump.name.split("Mower.", 1)[1])
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    if not pressed:
        # Cut on different days: some of every pile has dried out already.
        mesh.materials.append(fresh if material is dry else dry)
        island = {}
        for p in mesh.polygons:          # a blade's faces share corners
            known = next((island[v] for v in p.vertices if v in island), None)
            if known is None:
                known = 1 if rnd.random() < .30 else 0
            for v in p.vertices:
                island[v] = known
            p.material_index = known
    obj = bpy.data.objects.new(mesh.name, mesh)
    for c in clump.users_collection:
        c.objects.link(obj)
    obj.parent = clump
    made += 1
    blades_total += count if pressed else int(10 + area * 42000)
    # The clumps themselves use the textured grass too.
    if not pressed and clump.data.materials:
        clump.data.materials[0] = material

bpy.context.view_layer.update()
for o in COL.all_objects:
    if o.name.startswith("Mower.grass."):
        box_project(o)
print(f"Grass: {made} clumps, {blades_total} blades; materials textured.")
