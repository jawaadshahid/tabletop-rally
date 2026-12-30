"""Reusable Loft finishes derived from the approved Home Office and Garage Shed art.
Run from the repository root with Blender: blender -b -t 2 --python art/loft/build_storage_finishes.py.
The output has one unit floor plane and a carton centred on X/Y, grounded at Z=0.
The game scales the carton to the existing wall footprint; it never changes physics.
"""
from pathlib import Path
import sys
import json
import math
import numpy as np
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'art/garage'))
from cartons import carton

bpy.ops.wm.read_factory_settings(use_empty=True)

def image(file, limit, data=False):
    im = bpy.data.images.load(str(ROOT / file))
    if data:
        im.colorspace_settings.name = 'Non-Color'
    w,h = im.size
    ratio = min(1,limit/max(w,h))
    if ratio < 1:
        im.scale(round(w*ratio),round(h*ratio))
    im.pack()
    return im

def finish(name, colour, rough, base=None, normal=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*colour,1)
    shader.inputs['Roughness'].default_value=rough
    if base:
        node=mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=base
        mat.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
    if normal:
        node=mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=normal
        n=mat.node_tree.nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value=.5
        mat.node_tree.links.new(node.outputs['Color'],n.inputs['Color'])
        mat.node_tree.links.new(n.outputs['Normal'],shader.inputs['Normal'])
    return mat

# Bake procedural board ends, subtle nail impressions and uneven patina
# into the original shared oak map. No full-screen transparent floor layer
# in the game. Texture resolution stays 1024; the normal map repeats twice
# across the width without a duplicate map.
oak=image('art/office/textures/planks.png',1024)
pixels=np.array(oak.pixels[:],dtype=np.float32).reshape(1024,1024,4)
data=np.tile(pixels[:,:,:],(2,1,1))[::2,:,:].copy()
# Sixteen rows at the identical position as the repeated oak grain.
yy,xx=np.mgrid[0:1024,0:1024]
rng=np.random.default_rng(137)
age=np.ones((1024,1024),np.float32)
for row in range(16):
    y0=row*64
    x0=90+(row*127)%290
    for x in range(x0,1024,320+(row%3)*46):
        age[y0+2:y0+62,max(0,x-1):min(1024,x+1)]*=.73
        age[y0+3:y0+61,min(1023,x+1):min(1024,x+3)]*=1.05
        for nx in [x-6,x+8]:
            for ny in [y0+9,y0+53]:
                ylo=max(0,ny-3);yhi=min(1024,ny+4);xlo=max(0,nx-3);xhi=min(1024,nx+4)
                d2=(xx[ylo:yhi,xlo:xhi]-nx)**2+(yy[ylo:yhi,xlo:xhi]-ny)**2
                age[ylo:yhi,xlo:xhi]*=1-.24*np.exp(-d2/2.5)
for i in range(30):
    x=rng.uniform(0,1024);y=rng.uniform(0,1024);r=rng.uniform(22,112)
    age+=rng.uniform(-.09,.05)*np.exp(-((xx-x)**2+(yy-y)**2)/(r*r))
age*=1-.08*np.maximum(0,(np.abs(yy-512)-320)/192)
data[:,:,:3]*=age[:,:,None]
data=np.clip(data,0,1)
aged=bpy.data.images.new('Loft aged oak',width=1024,height=1024)
aged.pixels.foreach_set(data.ravel());aged.pack()
wood=finish('Aged oak boards',(1,1,1),.82,aged,image('art/office/textures/planks-nrm.png',512,True))
timber=finish('Loft rough sawn timber',(1,1,1),.85,image('art/garage/textures/timber.png',256),
    image('art/garage/textures/timber-nrm.png',128,True))
bpy.ops.mesh.primitive_plane_add(size=1)
floor=bpy.context.object
floor.name='LoftFloor'
floor.data.materials.append(wood)

paper=finish('Garage corrugated card',(1,1,1),.9,
    image('art/garage/textures/cardboard.png',256),
    image('art/garage/textures/cardboard-nrm.png',128,True))
tape=finish('Old parcel tape',(.48,.25,.095),.48)
# Box and tape are the same proven Garage Shed generator, not painted-on sides.
card,taped=carton((.18,.16,.07),17)
objects=[]
for name,bm,mat in [('Card',card,paper),('Tape',taped,tape)]:
    bm.normal_update()
    uv=bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        n=f.normal
        axis=max(range(3),key=lambda i:abs(n[i]))
        axes=[i for i in range(3) if i!=axis]
        for loop in f.loops:
            co=loop.vert.co
            loop[uv].uv=(co[axes[0]]/.18+.5,co[axes[1]]/.16+.5)
    mesh=bpy.data.meshes.new(name)
    bm.to_mesh(mesh);bm.free()
    mesh.validate()
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    # Normalise full size, without moving the grounded origin.
    for v in mesh.vertices:
        v.co=Vector((v.co.x/.1812,v.co.y/.1605,v.co.z/.0706))
    mesh.update()
    objects.append(obj)

bpy.ops.object.select_all(action='DESELECT')
for obj in objects: obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.object.join()
box=bpy.context.object;box.name='LoftCarton'
# A fabric travel case, modelled at actual driving silhouette. Three material
# slots serve the entire mesh, not individual straps/locks. No new collider.
fabric=finish('Travel case canvas',(1,1,1),.94,
    image('art/garage/textures/fabric.png',256))
leather=finish('Travel case edge',(.09,.043,.022),.65)
brass=finish('Travel case brass',(.48,.27,.095),.39)
brass.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.6
pieces=[]
def block(name,loc,scale,mat,bevel=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object
    o.name=name
    o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('Rounded travel case edges','BEVEL')
        mod.width=bevel;mod.segments=2 if 'shell' in name or name=='Canvas lid' else 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
        norm=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
        bpy.ops.object.modifier_apply(modifier=norm.name)
    pieces.append(o)
    return o

block('Canvas lower shell',(0,0,.39),(.97,.94,.76),fabric,.045)
block('Canvas lid',(0,0,.85),(.98,.95,.25),fabric,.045)
block('Leather base bead',(0,0,.065),(.99,.96,.13),leather,.035)
block('Leather lid piping',(0,0,.74),(.99,.96,.09),leather,.028)
for x in [-.29,.29]:
    block('Lid strap',(x,0,.978),(.075,.87,.024),leather,.009)
    for side in [-1,1]:
        block('Strap end',(x,side*.478,.64),(.073,.025,.22),leather,.009)
        block('Lock',(x,side*.493,.77),(.10,.022,.10),brass,.01)
        block('Lock centre',(x,side*.507,.77),(.055,.01,.04),leather,.004)
for x in [-.427,.427]:
    for y in [-.411,.411]:
        block('Corner cap',(x,y,.92),(.12,.12,.12),brass,.026)
# Side handle kept inside the footprint (lid is visible to the race camera).
for x in [-.12,.12]:
    block('Handle bracket',(x,.485,.49),(.048,.03,.065),brass,.008)
block('Folded handle',(0,.49,.49),(.27,.035,.042),leather,.012)
bpy.ops.object.select_all(action='DESELECT')
for obj in pieces: obj.select_set(True)
bpy.context.view_layer.objects.active=pieces[0]
bpy.ops.object.join()
case=bpy.context.object;case.name='LoftCase'
# Join keeps the first component's origin: apply to the original unit footprint.
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for v in case.data.vertices:
    v.co.y/=1.024
case.data.update()
# Two additional storage silhouettes: an open slatted timber crate with a
# folded cloth inside, and a slightly askew pile of hardback books. They use
# the already shared oak / fabric maps, and the original Office page texture.
# Every named kit object is one joined mesh; no per-slat scene nodes.
pages=finish('Old book pages',(.78,.70,.51),.94,image('art/office/textures/pages.png',128))
cloth=fabric.copy();cloth.name='Stored blanket'
cover=finish('Cloth book covers',(.072,.16,.13),.84)
bookArt=finish('Original Office book artwork',(1,1,1),.8,image('art/office/textures/covers.png',512))
coverUV=json.loads((ROOT/'art/office/textures/covers.json').read_text())['where']['atlas']
binding=finish('Book binding and foil',(.56,.35,.12),.69)

def joined(name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in pieces: obj.select_set(True)
    bpy.context.view_layer.objects.active=pieces[0]
    bpy.ops.object.join()
    obj=bpy.context.object
    obj.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    obj.data.validate()
    pieces.clear()
    return obj

pieces.clear()
# Vertical wooden side battens and horizontal ribs, open at the top. This is
# not an opaque cube painted with grooves; inner surfaces remain visible.
block('Crate base',(0,0,.08),(.98,.98,.16),timber,.014)
for x in [-.445,.445]:
    for y in [-.445,.445]:
        block('Crate corner post',(x,y,.53),(.10,.10,.94),timber,.01)
for z in [.24,.53,.82]:
    for y in [-.455,.455]:
        block('Crate long slat',(0,y,z),(.98,.073,.22),timber,.009)
    for x in [-.455,.455]:
        block('Crate end slat',(x,0,z),(.073,.86,.22),timber,.009)
for y in [-.395,.395]:
    block('Crate rim',(0,y,.955),(.96,.16,.09),timber,.016)
for x in [-.435,.435]:
    block('Crate end rim',(x,0,.955),(.09,.65,.09),timber,.016)
# Folded dusty textile, physically recessed from the rim. Shared silhouette;
# the creases are geometric rather than high frequency texture noise.
for n,(x,y,z,w,d) in enumerate([(-.16,.02,.28,.53,.73),(-.12,.00,.42,.51,.69),(-.16,.03,.55,.50,.64),(-.29,.02,.65,.15,.61)]):
    block('Folded blanket',(x,y,z),(w,d,.17),cloth,.06)
joined('LoftCrate')

for n,(height,w,d,x,y,angle) in enumerate([(.32,.73,.90,0,0,.02),(.31,.64,.81,-.025,.035,-.085),(.31,.59,.76,.065,-.04,.10)]):
    z=sum([.32,.31,.31][:n])
    # Set each whole volume's pose about its own centre.
    start=len(pieces)
    block('Page block',(x,y,z+height*.50),(w*.94,d*.88,height*.79),pages,.012)
    for dz in [height*.055,height*.945]:
        o=block('Hardback cover',(x,y,z+dz),(w,d,height*.11),cover,.012)
        if n==2 and dz>height*.5:
            o.data.materials.append(bookArt)
            layer=o.data.uv_layers.active
            u0,v0,u1,v1=coverUV
            for face in o.data.polygons:
                if face.normal.z<.95:continue
                face.material_index=1
                for li in face.loop_indices:
                    v=o.data.vertices[o.data.loops[li].vertex_index].co
                    layer.data[li].uv=(u0+(v.x/w+.5)*(u1-u0),v0+(v.y/d+.5)*(v1-v0))
    block('Spine',(x,y-d*.455,z+height*.5),(w,d*.10,height),cover,.018)
    for dx in [-.32,.32]:
        block('Spine gilding',(x+w*dx,y-d*.508,z+height*.50),(.018,.012,height*.67),binding,.003)
    for o in pieces[start:]:
        co=o.location.copy()
        co.x-=x;co.y-=y
        o.location.x=x+math.cos(angle)*co.x-math.sin(angle)*co.y
        o.location.y=y+math.sin(angle)*co.x+math.cos(angle)*co.y
        o.rotation_euler.z=angle
book=joined('LoftBooks')
# A second genuine cover from the existing Office atlas, sharing the same
# image and normal resources. Alternate used on different storage clusters.
alt=book.copy();alt.data=book.data.copy()
alt.name='LoftBooksAlt';bpy.context.collection.objects.link(alt)
u0,v0,u1,v1=coverUV
a0,b0,a1,b1=json.loads((ROOT/'art/office/textures/covers.json').read_text())['where']['cover21']
uv=alt.data.uv_layers.active
for f in alt.data.polygons:
    if alt.data.materials[f.material_index]!=bookArt:continue
    for li in f.loop_indices:
        p=uv.data[li].uv
        p.x=a0+(p.x-u0)/(u1-u0)*(a1-a0)
        p.y=b0+(p.y-v0)/(v1-v0)*(b1-b0)
out=ROOT/'src/assets/loft/loft-finishes.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_image_format='WEBP',export_image_quality=88,export_cameras=False,export_lights=False,export_animations=False)
print(f'{out}: {out.stat().st_size} bytes')
