import bpy,json,math,subprocess,sys
from pathlib import Path
from mathutils import Vector
p=Path.cwd()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(p/'src/assets/loft/loft-finishes.glb'))
floor=bpy.data.objects['LoftFloor'];floor.location=(1.1,0,0);floor.scale=(2.2,1.88,1)
carton=bpy.data.objects['LoftCarton']
section=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'box'
plan=json.loads(subprocess.check_output(['node','art/loft/layout.mjs',section,'4']))
case=bpy.data.objects['LoftCase']
def shade_variants(name,tints):
    variants=[]
    for tint in tints:
        mat=bpy.data.materials[name].copy()
        tree=mat.node_tree
        bsdf=tree.nodes.get('Principled BSDF')
        link=bsdf.inputs['Base Color'].links[0]
        source=link.from_socket
        tree.links.remove(link)
        mix=tree.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=1
        mix.inputs[2].default_value=(*tint,1)
        tree.links.new(source,mix.inputs[1]);tree.links.new(mix.outputs[0],bsdf.inputs['Base Color'])
        variants.append(mat)
    return variants
cards=shade_variants('Garage corrugated card',[(1,.91,.75),(.59,.48,.33),(.83,.65,.48)])
cases=shade_variants('Travel case canvas',[(.05,.13,.12),(.18,.08,.045),(.09,.095,.14)])
# Load the actual compact toy models and use them as scale decoration.
before=set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(p/'src/assets/loft/loft-toys.glb'))
toys=[bpy.data.objects[n] for n in ['Engine','thrown_die.0','Rocking horse']]
for toy in toys:
    toy.hide_render=True

paper=bpy.data.materials.new('Sticker');paper.diffuse_color=(.72,.63,.46,1)
ink=bpy.data.materials.new('Ink');ink.diffuse_color=(.04,.03,.02,1)
for i,w in enumerate(plan['walls']):
    is_case=(i%5!=0 if section=='luggage' else i%7==1)
    template=case if is_case else carton
    obj=template.copy();obj.data=template.data;bpy.context.collection.objects.link(obj)
    obj.location=(w['centre'][0], w['centre'][1],.002)
    obj.rotation_mode='XYZ';obj.rotation_euler.z=w['yaw']
    h=w['carton']['h']/545
    obj.scale=(w['carton']['w']/545,w['carton']['d']/545,h)
    inward=(1 if i%2 else -1)*(w['size'][1]/2-5/545)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(
        w['centre'][0]-math.sin(w['yaw'])*inward,
        w['centre'][1]+math.cos(w['yaw'])*inward,(2.7+i%5*.2)/545))
    rail=bpy.context.object;rail.rotation_euler.z=w['yaw']
    rail.scale=(w['size'][0],10/545,5/545)
    rail.data.materials.append(floor.data.materials[0])
    for slot in obj.material_slots:
        if slot.material.name=='Garage corrugated card':
            slot.link='OBJECT';slot.material=cards[(i//2+i%2)%3]
        elif slot.material.name=='Travel case canvas':
            slot.link='OBJECT';slot.material=cases[(i//2+i%2)%3]
    if not is_case and i%3==0:
        off=obj.scale.y*.28
        cx=obj.location.x-math.sin(w['yaw'])*off
        cy=obj.location.y+math.cos(w['yaw'])*off
        bpy.ops.mesh.primitive_plane_add(size=1,location=(cx,cy,h+.00257))
        label=bpy.context.object;label.rotation_euler.z=w['yaw'];label.scale=(obj.scale.x*.59,obj.scale.y*.26,1)
        label.data.materials.append(paper)
        bpy.ops.object.text_add(location=(cx,cy,h+.003))
        txt=bpy.context.object;txt.data.body=['XMAS 1998','KEEP','OLD TECH'][(i//3)%3]
        txt.data.align_x='CENTER';txt.data.align_y='CENTER';txt.data.size=.011
        txt.data.materials.append(ink);txt.rotation_euler.z=w['yaw']
    if i in [3,6,10,17,20]:
        source=toys[i%3]
        item=source.copy();item.data=source.data;bpy.context.collection.objects.link(item)
        item.hide_render=False
        bpy.context.view_layer.update()
        pts=[item.matrix_world@Vector(c) for c in item.bound_box]
        lo=Vector([min(v[j] for v in pts) for j in range(3)]);hi=Vector([max(v[j] for v in pts) for j in range(3)])
        scale=(42/545)/max(hi-lo)
        item.scale*=scale
        item.location=(item.location-Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z)))*scale+Vector((obj.location.x,obj.location.y,h+.003))
for o in [carton,case,*toys]: bpy.data.objects.remove(o,do_unlink=True)
# Add the project's actual car for scale.
before=set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(p/'src/assets/garage/garage-car.glb'))
cars=set(bpy.data.objects)-before
roots=[o for o in cars if o.parent not in cars]
parent=bpy.data.objects.new('Scale car',None);bpy.context.collection.objects.link(parent)
for o in roots:
    mat=o.matrix_world.copy();o.parent=parent;o.matrix_world=mat
bpy.context.view_layer.update()
pts=[o.matrix_world@Vector(c) for o in cars if o.type=='MESH' for c in o.bound_box]
lo=Vector([min(v[j] for v in pts) for j in range(3)]);hi=Vector([max(v[j] for v in pts) for j in range(3)])
scale=.074/max(hi-lo)
parent.scale=(scale,)*3;parent.location=(.95-(lo.x+hi.x)*scale/2,.14-(lo.y+hi.y)*scale/2,-lo.z*scale+.001)
s=bpy.context.scene
bpy.ops.object.camera_add(location=(1.1,-.65,1.8))
cam=bpy.context.object;cam.rotation_euler=(Vector((1.1,0,.04))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=1.31;s.camera=cam
bpy.ops.object.light_add(type='SUN',location=(-2,-2,4))
bpy.context.object.data.energy=2.2;bpy.context.object.data.angle=math.radians(11)
bpy.context.object.rotation_euler=(Vector((1.0,0,0))-bpy.context.object.location).to_track_quat('-Z','Y').to_euler()
s.world=bpy.data.worlds.new('ambient');s.world.use_nodes=True
s.world.node_tree.nodes['Background'].inputs[0].default_value=(.36,.31,.26,1);s.world.node_tree.nodes['Background'].inputs[1].default_value=.8
s.render.engine='CYCLES';s.cycles.samples=32;s.cycles.use_denoising=False
s.render.resolution_x=1100;s.render.resolution_y=700;s.render.resolution_percentage=100
s.render.filepath='/tmp/loft-'+section+'-review.png';bpy.ops.render.render(write_still=True)
