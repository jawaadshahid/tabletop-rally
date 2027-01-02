"""Small reusable original Loft hazard silhouettes; no external assets.
All templates use local unit dimensions and preserve preview collision shapes.
blender -b -t 2 --python art/loft/build_hazards.py
"""
import bpy, math
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)

def matte(name,c,rough=.8,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*c,1)
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    return m
black=matte('Cassette moulded plastic',(.035,.038,.04),.68)
paper=matte('Aged cream paper',(.76,.64,.44),.85)
oxide=matte('Faded enamel red',(.43,.09,.045),.50)
metal=matte('Dull stamped metal',(.32,.29,.25),.42,.4)
bulb=matte('Warm frosted glass',(.94,.78,.46),.28)
core=matte('Worn kraft core',(.44,.29,.14),.95)
foam=matte('Packing foam',(.81,.76,.62),.95)
pink=matte('Dusty pink insulation',(.69,.30,.27),1)
light=matte('Exposed pink fibres',(.89,.49,.39),1)
parts=[]
def cube(loc,size,mat,bevel=.015):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object;o.scale=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('Edge rounding','BEVEL');mod.width=bevel;mod.segments=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mod=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
        bpy.ops.object.modifier_apply(modifier=mod.name)
    parts.append(o);return o
def sphere(loc,size,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=4,location=loc)
    o=bpy.context.object;o.scale=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(mat)
    for f in o.data.polygons:f.use_smooth=True
    parts.append(o);return o
def lathe(profile,mat,segments=20):
    verts=[(r*math.cos(i*2*math.pi/segments),r*math.sin(i*2*math.pi/segments),z) for r,z in profile for i in range(segments)]
    faces=[]
    for row in range(len(profile)-1):
        for i in range(segments):
            j=(i+1)%segments
            faces.append((row*segments+i,row*segments+j,(row+1)*segments+j,(row+1)*segments+i))
    mesh=bpy.data.meshes.new('Turned profile');mesh.from_pydata(verts,[],faces);mesh.validate()
    obj=bpy.data.objects.new('Turned profile',mesh);bpy.context.collection.objects.link(obj);mesh.materials.append(mat)
    for f in mesh.polygons:f.use_smooth=True
    parts.append(obj);return obj
def join(name):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:p.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.join()
    o=bpy.context.object;o.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    o.data.validate();parts.clear()
    return o
# VHS stands at the bottom edge and rotates about it when pushed. The
# visible broad face contains real recess-shaped reels and a paper label.
cube((0,0,.5),(.98,.96,.98),black,.025)
for y in [-.49,.49]:
    cube((0,y,.65),(.76,.035,.38),paper,.008)
    cube((0,y,.31),(.72,.038,.23),metal,.008)
    for x in [-.19,.19]:
        reel=lathe([(.095,-.012),(.105,0),(.105,.013),(.035,.013),(.035,-.012),(.095,-.012)],black,12)
        reel.rotation_euler.x=math.pi/2;reel.location=(x,y+math.copysign(.025,y),.31)
        for k in range(4):
            a=k*math.pi/2;cube((x+.059*math.cos(a),y+math.copysign(.041,y),.31+.059*math.sin(a)),(.032,.012,.025),paper,0)
    cube((0,y,.16),(.40,.035,.06),black,.006)
cube((0,0,.977),(.75,.82,.015),oxide,.006)
join('LoftVHS')
# Hollow enamel pendant shade, rolled rim and frosted bulb below.
lathe([(.49,-.10),(.50,-.06),(.49,.005),(.28,.27),(.16,.45),(.13,.48),(.12,.41),(.22,.24),(.44,-.04),(.46,-.10),(.49,-.10)],oxide)
lathe([(.49,-.10),(.50,-.08),(.49,-.055),(.46,-.055),(.46,-.1),(.49,-.1)],metal)
sphere((0,0,-.12),(.21,.21,.22),bulb)
lathe([(.11,.45),(.11,.58),(.06,.6),(.06,.45),(.11,.45)],metal,16)
join('LoftPendant')
# Hollow cylinder of rolled paper with a real paper core; the template is
# centred vertically so the existing horizontal axle pose can be reused.
lathe([(.49,-.5),(.50,-.46),(.50,.46),(.49,.5),(.22,.5),(.22,-.5),(.49,-.5)],oxide)
lathe([(.22,-.5),(.22,.5),(.17,.5),(.17,-.5),(.22,-.5)],core)
for z in [-.36,.36]:
    lathe([(.498,z-.055),(.503,z-.052),(.503,z+.052),(.498,z+.055)],paper)
join('LoftPaperRoll')
# A whole scatter patch, not 28 separate mesh instances. Each rounded
# S-shaped peanut has the original patch's approximate position and extent.
verts=[];faces=[]
for i in range(28):
    x=((i*71)%166-83)/180;y=((i*33)%92-46)/106
    a=i*1.8;offset=len(verts)
    # Five six-sided cross sections give rounded, curved ends and a
    # compressed middle, without intersecting separate spheroids.
    for j,(u,v,r) in enumerate([(-.045,-.006,.006),(-.028,-.014,.025),(0,.007,.021),(.028,.016,.025),(.045,.006,.006)]):
        for k in range(6):
            ang=k*math.tau/6
            dy=v+r*math.cos(ang)
            verts.append((x+u*math.cos(a)-dy*math.sin(a),y+u*math.sin(a)+dy*math.cos(a),.026+r*math.sin(ang)))
        if j:
            for k in range(6):
                l=(k+1)%6;m=offset+(j-1)*6
                faces.append((m+k,m+l,m+l+6,m+k+6))
    faces.append(tuple(offset+k for k in reversed(range(6))))
    faces.append(tuple(offset+24+k for k in range(6)))
mesh=bpy.data.meshes.new('Low-poly rounded packing pieces')
mesh.from_pydata(verts,[],faces);mesh.validate()
mesh.materials.append(foam)
for f in mesh.polygons:f.use_smooth=True
obj=bpy.data.objects.new('Packing scatter',mesh);bpy.context.collection.objects.link(obj);parts.append(obj)
join('LoftPackingScatter')
# A continuous torn blanket of fibrous insulation (rather than the first
# draft's pink boulders), with an original fine fibre texture. The same tiny
# image is shared by every patch.
import random
rng=random.Random(733)
size=128
rgb=[(.78,.41,.35)]*(size*size)
for y in range(size):
    for x in range(size):
        f=(rng.random()-.5)*.11+.024*math.sin(x*.41+y*.19)
        rgb[y*size+x]=(.72+f,.35+f,.30+f)
for k in range(870):
    x=rng.randrange(size);y=rng.randrange(size);length=rng.randrange(2,12)
    angle=rng.random()*math.pi*2;v=rng.uniform(.07,.22)*(-1 if k%4==0 else 1)
    for i in range(length):
        u=(x+round(i*math.cos(angle)+.45*math.sin(i*.8)))%size
        w=(y+round(i*math.sin(angle)))%size
        rgb[w*size+u]=tuple(min(1,max(0,c+v)) for c in rgb[w*size+u])
tex=bpy.data.images.new('Original Loft insulation fibres',width=size,height=size)
tex.pixels=[v for colour in rgb for v in (*colour,1)]
tex.pack()
shader=pink.node_tree.nodes.get('Principled BSDF')
texture=pink.node_tree.nodes.new('ShaderNodeTexImage');texture.image=tex
pink.node_tree.links.new(texture.outputs['Color'],shader.inputs['Base Color'])
nx,ny=13,9
vs=[];fs=[]
for j in range(ny):
    for i in range(nx):
        x=-.51+i/(nx-1)*1.02;y=-.5+j/(ny-1)
        if i in [0,nx-1]:x+=(rng.random()-.5)*.13
        if j in [0,ny-1]:y+=(rng.random()-.5)*.06
        z=.06+.055*math.sin(i*1.6+j*.8)**2+.045*math.sin(i*.5-j*.55)**2
        if i in [0,nx-1] or j in [0,ny-1]:z*=.32+rng.random()*.4
        vs.append((x,y,z))
for j in range(ny-1):
    for i in range(nx-1):
        k=j*nx+i;fs.append((k,k+1,k+nx+1,k+nx))
mesh=bpy.data.meshes.new('Torn wool blanket');mesh.from_pydata(vs,[],fs);mesh.validate()
uv=mesh.uv_layers.new(name='FibreUV')
for f in mesh.polygons:
    f.use_smooth=True
    for li in f.loop_indices:
        v=mesh.vertices[mesh.loops[li].vertex_index].co
        uv.data[li].uv=(v.x*1.5+.5,v.y*2+.5)
mesh.materials.append(pink)
obj=bpy.data.objects.new('Torn fibre mat',mesh);bpy.context.collection.objects.link(obj);parts.append(obj)
join('LoftInsulation')
out=ROOT/'src/assets/loft/loft-hazards.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_image_format='WEBP',export_image_quality=86,export_cameras=False,export_lights=False,export_animations=False)
print(f'{out}: {out.stat().st_size} bytes')
