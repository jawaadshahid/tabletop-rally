"""Pictures for the main menu's showroom, in src/assets/showroom/: the empty games table (table.webp), and each car by
itself with its shadow, on a clear background, so that the cars can slide over the table. Every picture has the same
camera and lights. Needs no .blend open:

    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/garage/car/make_showroom.py

About fifteen minutes for all of them. Name some to make only those: `-- table dome`. Run it for a car after changing how it
looks, and add new cars to NAMES. The table, dice and pawns are made here, so edit them in this script.
"""
import importlib
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

NAMES = ['coupe', 'hyper', 'endurance', 'wedge', 'stealth', 'classic', 'speedster', 'fin', 'rally', 'muscle', 'truck', 'dome', 'widebody']
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import show_wheels  # noqa: E402

# SHOWROOM_OUT sends a trial somewhere else.
OUT = os.environ.get('SHOWROOM_OUT') or os.path.join(HERE, '..', '..', '..', 'src', 'assets', 'showroom')
WIDTH, SAMPLES = 2560, 40
names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['table'] + NAMES

bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def lin(t): return tuple((c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for c in ((t>>s&255)/255 for s in (16,8,0)))+(1,)
def mat(n,t,r=.3,coat=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=lin(t); b.inputs['Roughness'].default_value=r; b.inputs['Coat Weight'].default_value=coat; return m,b
def add(n,bm,m,loc=(0,0,0),rz=0,smooth=False,bevel=0):
    me=bpy.data.meshes.new(n); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(n,me); sc.collection.objects.link(o)
    me.materials.append(m); o.location=loc; o.rotation_euler.z=rz
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    if bevel:
        k=o.modifiers.new('b','BEVEL'); k.width=bevel; k.segments=6; me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
wood,b=mat('Wood',0x6b3413,.28,.4); nt=wood.node_tree; L=nt.links.new
tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2]=math.radians(35)
br=nt.nodes.new('ShaderNodeTexBrick'); br.inputs['Color1'].default_value=lin(0x8a4a1f); br.inputs['Color2'].default_value=lin(0x5e2e12); br.inputs['Mortar'].default_value=lin(0x1c0d05)
br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=9; br.inputs['Row Height'].default_value=1.5; br.inputs['Mortar Size'].default_value=.012
mp2=nt.nodes.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value=(.35,7,1); no=nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=1.6; no.inputs['Detail'].default_value=8
mix=nt.nodes.new('ShaderNodeMix'); mix.data_type='RGBA'; mix.blend_type='MULTIPLY'; mix.inputs['Factor'].default_value=.75
L(tc.outputs['Object'],mp.inputs[0]); L(mp.outputs[0],br.inputs['Vector']); L(mp.outputs[0],mp2.inputs[0]); L(mp2.outputs[0],no.inputs['Vector'])
rgba=[i for i in mix.inputs if i.type=='RGBA']; L(br.outputs['Color'],rgba[0])
ramp=nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position=.35; ramp.color_ramp.elements[0].color=(.25,.2,.18,1); ramp.color_ramp.elements[1].position=.65
L(no.outputs[0],ramp.inputs[0]); L(ramp.outputs[0],rgba[1]); L(next(o for o in mix.outputs if o.type=='RGBA'),b.inputs['Base Color'])
bm=bmesh.new(); bmesh.ops.create_grid(bm,x_segments=1,y_segments=1,size=40); add('Table',bm,wood)
red,_=mat('Dice',0xb01014,.18,1); white,_=mat('Pip',0xfff4e2,.3)
def die(x,y,s,rz):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=s); add('Die',bm,red,(x,y,s/2),rz,bevel=s*.12)
    h=s/2; q=s*.25
    P={'top':[(-q,-q),(q,q),(0,0),(-q,q),(q,-q)],'x':[(-q,-q),(q,q),(-q,q),(q,-q)],'y':[(-q,-q),(q,q),(0,0)]}
    bm=bmesh.new()
    for f,ps in P.items():
        for u,v in ps:
            vs=bmesh.ops.create_uvsphere(bm,u_segments=20,v_segments=10,radius=s*.095)['verts']
            fl={'top':(1,1,.12),'x':(.12,1,1),'y':(1,.12,1)}[f]; c={'top':(u,v,h),'x':(h,u,v),'y':(u,-h,v)}[f]
            for k in vs: k.co=Vector((k.co.x*fl[0]+c[0],k.co.y*fl[1]+c[1],k.co.z*fl[2]+c[2]))
    add('Pips',bm,white,(x,y,h),rz,True)
die(-1.6,5.6,2.7,.35); die(-5.6,5.2,1.8,-.3)
def pawn(x,y,m,s=1):
    bm=bmesh.new(); prof=[(.62,0),(.62,.18),(.48,.3),(.3,.75),(.2,1.25),(.3,1.35),(.2,1.42)]; n=28
    rows=[[bm.verts.new((r*s*math.cos(2*math.pi*i/n),r*s*math.sin(2*math.pi*i/n),z*s)) for i in range(n)] for r,z in prof]
    for p,q in zip(rows,rows[1:]):
        for i in range(n): bm.faces.new((p[i],p[(i+1)%n],q[(i+1)%n],q[i]))
    vs=bmesh.ops.create_uvsphere(bm,u_segments=24,v_segments=14,radius=.42*s)['verts']
    for k in vs: k.co.z+=1.75*s
    add('Pawn',bm,m,(x,y,0),0,True)
pawn(-8.2,3.6,mat('Y',0xe8a010,.25,1)[0]); pawn(-7.0,5.6,mat('B',0x1648a8,.25,1)[0],1.1)
for i,t in enumerate((0xa81418,0x1a3f8c,0xa81418,0xd89a18)):
    bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=48,radius1=.95,radius2=.95,depth=.26)
    add('Chip',bm,mat('C',t,.35)[0],(2.6+.05*(i%2),5.0,.14+.28*i),0,bevel=.04)
chk,_=mat('W',0xf4ead6,.4); blk,_=mat('K',0x111214,.4)
for i in range(16):
    for j in range(2):
        bm=bmesh.new(); bmesh.ops.create_grid(bm,x_segments=1,y_segments=1,size=.275); add('Line',bm,chk if (i+j)%2 else blk,(3.4+.55*j,-4.5+.55*i,.004))
def area(loc,to,size,p,c):
    l=bpy.data.lights.new('A','AREA'); l.size=size; l.energy=p; l.color=c; o=bpy.data.objects.new('A',l); sc.collection.objects.link(o)
    o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
area((2,6.5,7),(0,0,.4),1.6,1500,(1,.68,.36)); area((7,-3.5,5),(0,0,.5),3,430,(1,.82,.62)); area((-6,-6,4),(-1,0,.5),3,260,(.45,.62,1)); area((-4,9,3),(-3,5,1),2,160,(1,.6,.3))
wd=bpy.data.worlds.new('W'); wd.use_nodes=True; g=next(n for n in wd.node_tree.nodes if n.type=='BACKGROUND'); g.inputs[0].default_value=lin(0x16233f); g.inputs[1].default_value=.22; sc.world=wd
cd=bpy.data.cameras.new('C'); cam=bpy.data.objects.new('C',cd); sc.collection.objects.link(cam); sc.camera=cam
cam.location=(7.9,-7.4,2.5); t=Vector((0,0,.75)); cam.rotation_euler=(t-cam.location).to_track_quat('-Z','Y').to_euler()
cd.angle=math.radians(39); cd.shift_x=-.045; cd.shift_y=-.02; cd.dof.use_dof=True; cd.dof.focus_distance=(Vector((1.4,-.7,.5))-cam.location).length; cd.dof.aperture_fstop=.16
try: sc.render.engine='CYCLES'
except TypeError: pass
sc.cycles.samples=SAMPLES; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5
sc.view_settings.view_transform='AgX'
looks=[i.identifier for i in sc.view_settings.bl_rna.properties['look'].enum_items]
for k in ('AgX - Medium High Contrast','AgX - High Contrast'):
    try: sc.view_settings.look=k; break
    except TypeError: pass
sc.view_settings.exposure=.45
sc.render.resolution_x,sc.render.resolution_y=WIDTH,round(WIDTH*9/16)
sc.render.image_settings.file_format='WEBP'; sc.render.image_settings.quality=82

def load(name):
    """The car from its own .blend, or rebuilt in finer detail if it has a show_<name>.py."""
    if os.path.exists(os.path.join(HERE, f'show_{name}.py')):
        for m in bpy.data.materials:        # Each script finds its car's materials by name.
            m.name = 'Used ' + m.name
        car = bpy.data.collections.new(name.capitalize())
        importlib.import_module('show_' + name).build(car)
        return car
    with bpy.data.libraries.load(os.path.join(HERE, name + '.blend')) as (_, wanted):
        wanted.collections = [name.capitalize()]
    return wanted.collections[0]


def shoot(name):
    sc.render.filepath = os.path.join(OUT, name + '.webp')
    bpy.ops.render.render(write_still=True)
    print('DONE', name)


table = bpy.data.objects['Table']
props = [o for o in sc.objects if o.type == 'MESH' and o != table]
if 'table' in names:
    # A wider aperture than the cars': what stands behind them is well out of focus.
    cd.dof.aperture_fstop = .09
    shoot('table')
cd.dof.aperture_fstop = .6
for o in props:
    o.hide_render = True
table.is_shadow_catcher = True
sc.render.film_transparent = True
sc.render.image_settings.color_mode = 'RGBA'
for name in names:
    if name == 'table':
        continue
    car = load(name)
    sc.collection.children.link(car)
    bpy.context.view_layer.update()
    show_wheels.fit(car, name)
    shoot(name)
    sc.collection.children.unlink(car)
