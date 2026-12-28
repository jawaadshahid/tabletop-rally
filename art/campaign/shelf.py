"""Blender 4.3.2. Run blender -b --factory-startup -P art/campaign/shelf.py
Toy chest trophy stand and route marker. The open face points down local -Y.
"""
import bpy
from pathlib import Path
from math import pi

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = []
mats = {}
for name, rgb in [('Oak',(.48,.19,.065)),('Honey',(.91,.48,.15)),('Enamel',(.015,.22,.24)),
                  ('Gold',(.98,.55,.055)),('Ink',(.016,.037,.068)),('Ivory',(.96,.88,.68))]:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    pins = material.node_tree.nodes.get('Principled BSDF').inputs
    pins['Base Color'].default_value = (*rgb,1)
    pins['Roughness'].default_value = .29
    pins['Metallic'].default_value = .56 if name=='Gold' else .04
    mats[name] = material


def piece(kind, paint, pos, size):
    if kind=='wood':
        bpy.ops.mesh.primitive_cube_add(size=1)
    elif kind=='ring':
        bpy.ops.mesh.primitive_torus_add(major_radius=.9,minor_radius=.12,major_segments=20,minor_segments=6)
        bpy.context.object.rotation_euler.x=pi/2
    elif kind=='bowl':
        bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=.19,radius2=.5)
    else:
        bpy.ops.mesh.primitive_cylinder_add(vertices=20)
    o=bpy.context.object
    o.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    if kind=='wood':
        mod=o.modifiers.new('Edges','BEVEL')
        mod.width=min(size)*.12
        mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.location=pos
    o.data.materials.append(mats[paint])
    parts.append(o)
    return o


def finish(name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts: obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.join()
    bpy.context.object.name=name
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    parts.clear()


piece('wood','Oak',(0,0,.135),(2.5,.94,.27))
piece('wood','Honey',(0,0,.284),(2.6,1,.08))
piece('wood','Enamel',(0,.403,.995),(2.4,.12,1.45))
for side in [-1,1]:
    piece('wood','Oak',(side*1.136,0,.99),(.125,.885,1.4))
    piece('wood','Honey',(side*.91,.31,1.02),(.038,.025,1.3))
piece('wood','Honey',(0,.018,1.718),(2.62,1,.123))
for i in range(14):
    piece('wood','Ivory' if i%2 else 'Ink',((i-6.5)*.16,-.477,.134),(.16,.026,.153))
piece('wood','Ink',(0,-.07,.39),(.72,.62,.14))
finish('Shelf')
piece('disc','Gold',(0,-.07,.505),(.46,.46,.09))
piece('disc','Gold',(0,-.07,.675),(.109,.109,.30))
piece('bowl','Gold',(0,-.07,1.015),(.69,.69,.53))
piece('disc','Gold',(0,-.07,1.285),(.736,.736,.056))
for side in [-1,1]:
    piece('ring','Gold',(side*.32,-.07,1.059),(.38,.062,.354))
finish('Cup')
piece('disc','Ink',(0,0,.041),(.32,.32,.082))
piece('disc','Honey',(0,0,.52),(.05,.05,1.04))
piece('disc','Gold',(0,0,1.07),(.099,.099,.086))
for i in range(6):
    piece('wood','Enamel',(.05+.1*i,0,.79),(.101,.028,.45-.069*i))
piece('wood','Ivory',(.18,-.017,.79),(.115,.013,.115)).rotation_euler.y=pi/4
finish('Pennant')
bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[2]/'src/assets/campaign/shelf.glb'),
                          export_format='GLB',export_animations=False)
