"""Blender 4.3.2. From the repo root run blender -b --factory-startup -P art/campaign/driver.py
Dimensions in metres, Z up, facing +Y (-Z in PlayCanvas). The rest axes are
parallel so the runtime can layer stride, landing and turn poses on the same rig.
"""
from pathlib import Path
from math import cos, sin, pi
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
root = Path(__file__).resolve().parents[2]
bpy.ops.object.armature_add(enter_editmode=True)
rig = bpy.context.object
rig.name = 'Pilot'
bones = rig.data.edit_bones
bones.remove(bones[0])


def bone(name, parent, x, z):
    b = bones.new(name)
    b.head, b.tail = (x, 0, z), (x, 0, z + .07)
    if parent:
        b.parent = bones[parent]


bone('Hips', None, 0, .91)
bone('Chest', 'Hips', 0, 1.04)
bone('Head', 'Chest', 0, 1.515)
for side, sign in [('L', 1), ('R', -1)]:
    for name, parent, x, z in [
        ('Arm', 'Chest', .216, 1.415), ('Elbow', 'Arm'+side, .246, 1.105),
        ('Hand', 'Elbow'+side, .258, .848), ('Thigh', 'Hips', .095, .91),
        ('Knee', 'Thigh'+side, .105, .494), ('Foot', 'Knee'+side, .11, .091)]:
        bone(name+side, parent, sign*x, z)
bpy.ops.object.mode_set(mode='OBJECT')
vertices, faces, paints, weights = [], [], [], []


def loft(rows, n=16):
    # Horizontal sections with an optional colour change partway around the ring.
    start = len(vertices)
    for i, (x, y, z, w, d, skin, paint) in enumerate(rows):
        for j in range(n):
            a = 2*pi*j/n
            vertices.append((x+w*cos(a), y+d*sin(a), z))
            weights.append(skin if isinstance(skin, dict) else {skin: 1})
            if i:
                k, l = start+(i-1)*n+j, start+(i-1)*n+(j+1)%n
                faces.append((k,l,l+n,k+n))
                paints.append(paint(j,n) if callable(paint) else paint)
    faces.extend([tuple(reversed(range(start,start+n))), tuple(range(len(vertices)-n,len(vertices)))])
    paints.extend([0,0])


def suit(z,w,d,skin,paint=0,y=0):
    return (0,y,z,w,d,skin,paint)


red, navy, ivory, glass, trim = range(5)
stripe = lambda j,n: ivory if j in (0,n//2-1) else red
loft([suit(z,w,d,b,p) for z,w,d,b,p in [
    (.815,.131,.092,'Hips',navy), (.89,.176,.131,'Hips',navy),
    (.99,.157,.12,{'Hips':.75,'Chest':.25},red), (1.015,.162,.125,'Hips',navy),
    (1.07,.155,.119,{'Hips':.35,'Chest':.65},navy), (1.09,.155,.12,'Chest',ivory),
    (1.17,.158,.122,'Chest',stripe), (1.335,.196,.137,'Chest',stripe),
    (1.397,.212,.117,'Chest',ivory), (1.44,.206,.10,'Chest',red),
    (1.49,.092,.078,'Chest',red), (1.533,.075,.07,'Chest',navy)]])
# Full-face helmet with chin guard, rubber gasket, inset visor and a centre stripe.
visor = lambda j,n: glass if 0 <= j < n//2 else ivory
shell = lambda j,n: red if j in (5,6,17,18) else ivory
loft([suit(z,w,d,'Head',p,y) for z,w,d,y,p in [
    (1.508,.094,.098,.026,navy),(1.52,.114,.143,.028,navy),
    (1.562,.13,.155,.024,shell),(1.591,.136,.158,.019,red),
    (1.60,.138,.152,.013,navy),(1.65,.141,.156,.006,visor),
    (1.686,.138,.15,.002,visor),(1.696,.138,.15,.002,navy),
    (1.735,.12,.134,0,shell),(1.77,.087,.097,0,shell),
    (1.793,.044,.045,0,shell),(1.799,.012,.012,0,shell)]],24)
for side, sign in [('L',1),('R',-1)]:
    def limb(rows):
        def joint(s):
            return s+side if isinstance(s,str) else {k+side:v for k,v in s.items()}
        loft([(x*sign,y,z,w,d,joint(b),p) for z,x,y,w,d,b,p in rows],12)
    elbow = {'Arm':.5,'Elbow':.5}
    limb([
        (.694,.26,.025,.026,.037,'Hand',navy),(.735,.26,.021,.045,.059,'Hand',navy),
        (.796,.26,.012,.043,.055,'Hand',ivory),(.825,.26,0,.046,.049,'Hand',navy),
        (.866,.258,0,.047,.048,'Elbow',ivory),(.995,.25,0,.061,.064,'Elbow',red),
        (1.08,.246,0,.054,.058,'Elbow',red),(1.105,.246,0,.059,.064,elbow,navy),
        (1.137,.243,0,.056,.057,'Arm',navy),(1.271,.23,0,.069,.071,'Arm',red),
        (1.309,.226,0,.068,.073,'Arm',ivory),(1.41,.21,0,.074,.084,'Arm',red),
        (1.46,.195,0,.054,.055,'Arm',red),(1.473,.19,0,.024,.03,'Arm',red)])
    knee = {'Knee':.5,'Thigh':.5}
    limb([
        (.002,.11,.058,.06,.135,'Foot',navy),(.024,.11,.058,.062,.137,'Foot',navy),
        (.057,.11,.056,.061,.135,'Foot',ivory),(.09,.11,.024,.057,.097,'Foot',navy),
        (.123,.11,0,.055,.067,{'Foot':.5,'Knee':.5},navy),
        (.169,.11,0,.055,.065,'Knee',ivory),(.33,.11,-.014,.072,.089,'Knee',stripe),
        (.428,.106,0,.067,.072,'Knee',red),(.494,.105,.008,.071,.077,knee,navy),
        (.55,.104,0,.074,.084,'Thigh',navy),(.692,.1,0,.086,.094,'Thigh',stripe),
        (.84,.093,0,.094,.112,'Thigh',stripe),(.93,.09,0,.084,.094,'Thigh',navy)])

mesh = bpy.data.meshes.new('Racing suit')
mesh.from_pydata(vertices,[],faces)
body = bpy.data.objects.new('Driver',mesh)
bpy.context.collection.objects.link(body)
for name,rgb,rough,metal in [('Vermilion',(.78,.027,.012),.52,0),('Ink',(.013,.021,.042),.53,0),
                           ('Porcelain',(.94,.914,.81),.29,0),('Visor',(.021,.088,.16),.13,.74)]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    inputs = mat.node_tree.nodes.get('Principled BSDF').inputs
    inputs['Base Color'].default_value = (*rgb,1)
    inputs['Roughness'].default_value = rough
    inputs['Metallic'].default_value = metal
    mesh.materials.append(mat)
for poly,paint in zip(mesh.polygons,paints):
    poly.use_smooth = True
    poly.material_index = paint
for b in rig.data.bones:
    group = body.vertex_groups.new(name=b.name)
    for i,row in enumerate(weights):
        if b.name in row:
            group.add([i],row[b.name],'REPLACE')
body.parent = rig
body.modifiers.new('Skeleton','ARMATURE').object = rig
bpy.ops.export_scene.gltf(filepath=str(root/'src/assets/campaign/driver.glb'),export_format='GLB',
                          export_animations=False,export_yup=True)
