from pathlib import Path
import bpy
from mathutils import Vector
p=Path.cwd()
bpy.ops.wm.read_factory_settings(use_empty=True)
names=['Rocking horse','Engine','thrown_die.0']
for row, paths in enumerate([['nursery/nursery-things.glb','games/games-things.glb'],['loft/loft-toys.glb']]):
    previous=set(bpy.data.objects)
    for path in paths:
        bpy.ops.import_scene.gltf(filepath=str(p/'src/assets'/path))
    now=set(bpy.data.objects)-previous
    for i,name in enumerate(names):
        o=next(o for o in now if o.name==name or o.name.startswith(name+'.'))
        o.parent=None
        o.name=f'{row}-{name}'
        bpy.context.view_layer.update()
        points=[o.matrix_world@Vector(c) for c in o.bound_box]
        lo=Vector([min(v[j] for v in points) for j in range(3)])
        hi=Vector([max(v[j] for v in points) for j in range(3)])
        mid=(lo+hi)/2
        scale=1.15/max(hi-lo)
        o.scale*=scale
        o.location=(o.location-Vector((mid.x,mid.y,lo.z)))*scale+Vector((i*1.8,(1-row)*1.75,0))
        now.remove(o)
    for o in now: bpy.data.objects.remove(o,do_unlink=True)
bpy.ops.mesh.primitive_plane_add(size=200)
mat=bpy.data.materials.new('Neutral matte floor');mat.diffuse_color=(.24,.22,.19,1)
mat.use_nodes=True;mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.24,.22,.19,1)
bpy.context.object.data.materials.append(mat)
bpy.ops.object.camera_add(location=(2.7,-4.2,8.8))
cam=bpy.context.object;cam.rotation_euler=(Vector((1.8,.85,.25))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=6.5
s=bpy.context.scene;s.camera=cam
bpy.ops.object.light_add(type='AREA',location=(-3,-3,7))
bpy.context.object.data.energy=1800;bpy.context.object.data.shape='DISK';bpy.context.object.data.size=5
bpy.context.object.rotation_euler=(Vector((1.8,.85,0))-bpy.context.object.location).to_track_quat('-Z','Y').to_euler()
s.world=bpy.data.worlds.new('world');s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs[0].default_value=(.3,.3,.3,1);s.world.node_tree.nodes['Background'].inputs[1].default_value=.6
s.render.engine='CYCLES';s.cycles.samples=32;s.cycles.use_denoising=False
s.render.resolution_x=1100;s.render.resolution_y=750;s.render.resolution_percentage=100
s.render.filepath='/tmp/loft-prop-review.png';bpy.ops.render.render(write_still=True)
