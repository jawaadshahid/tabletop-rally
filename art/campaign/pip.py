"""Blender 4.3.2. Run blender -b --factory-startup -P art/campaign/pip.py
Wind-up starter, cloth pennant and helmet trim. +Y faces the race grid approach.
"""
from pathlib import Path
import bpy
from math import pi

bpy.ops.wm.read_factory_settings(use_empty=True)
out = Path(__file__).resolve().parents[2] / 'src/assets/campaign/pip.glb'
mats = []
for name, rgb in [('Enamel',(.018,.34,.33)),('Butter',(.99,.84,.52)),('Ink',(.009,.018,.036)),
                  ('Brass',(.99,.48,.048)),('Coral',(.84,.06,.025)),('White',(.99,.98,.9))]:
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    pins=m.node_tree.nodes.get('Principled BSDF').inputs
    pins['Base Color'].default_value=(*rgb,1)
    pins['Roughness'].default_value=.28
    if name=='Brass': pins['Metallic'].default_value=.55
    mats.append(m)


def part(name, paint, xyz, size, kind='box'):
    if kind=='ball':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8)
    elif kind=='ring':
        bpy.ops.mesh.primitive_torus_add(major_radius=.72,minor_radius=.22,major_segments=16,minor_segments=6)
        bpy.context.object.rotation_euler.x=pi/2
    else:
        bpy.ops.mesh.primitive_cube_add(size=2)
    o=bpy.context.object
    o.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    if kind=='box' and name not in ('square','patch'):
        mod=o.modifiers.new('Soft corners','BEVEL')
        mod.width=min(size)*.16
        mod.segments=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    else:
        if kind != 'box': bpy.ops.object.shade_smooth()
    o.location=xyz
    o.data.materials.append(mats[paint])
    parts.append(o)
    return o


def finish(name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.join()
    bpy.context.object.name=name
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    parts.clear()


parts=[]
for side in [-1,1]:
    part('boot',2,(side*.116,.027,.072),(.202,.288,.144))
    part('leg',3,(side*.116,0,.17),(.1,.118,.148))
    part('ear',3,(side*.31,0,.71),(.085,.167,.184),'ball')
part('coat',0,(0,0,.366),(.46,.327,.36))
part('collar',4,(0,0,.54),(.482,.356,.081))
part('head',1,(0,0,.744),(.61,.416,.39))
part('face',2,(0,.201,.732),(.523,.067,.267))
for side in [-1,1]:
    part('eye',5,(side*.109,.239,.754),(.066,.028,.117),'ball')
    part('cheek',4,(side*.187,.235,.672),(.072,.023,.035),'ball')
for i in range(2):
    part('button',3,(0,.17,.322+i*.098),(.054,.023,.054),'ball')
part('cap',0,(0,0,.938),(.64,.462,.124))
part('peak',2,(0,.213,.902),(.51,.217,.042))
part('badge',3,(0,.235,.954),(.073,.024,.073),'ball')
finish('Pip')
part('stem',3,(0,0,.069),(.047,.056,.16))
for side in [-1,1]:
    part('loop',3,(side*.084,0,.174),(.18,.055,.166),'ring')
finish('Key')
part('sleeve',0,(0,0,-.093),(.139,.18,.266))
part('cuff',3,(0,0,-.194),(.151,.191,.056))
part('glove',5,(0,0,-.274),(.154,.166,.16),'ball')
finish('Arm')
part('staff',3,(0,0,.365),(.032,.032,.85))
part('finial',3,(0,0,.806),(.067,.067,.067),'ball')
for i in range(6):
    for j in range(4):
        part('square',2 if (i+j)%2 else 5,(.05+i*.1,0,.425+j*.1),(.1,.013,.1))
finish('Flag')
for i in range(8):
    for j in range(2):
        part('patch',2 if (i+j)%2 else 5,((i-3.5)*.021,-.157,.118+j*.021),(.021,.009,.021))
finish('Trim')
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_animations=False)
