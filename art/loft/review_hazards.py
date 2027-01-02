"""Offline inspection of the original compact hazard templates at driving scale."""
import bpy, math, sys
from mathutils import Vector
from pathlib import Path
p=Path.cwd()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(p/'src/assets/loft/loft-finishes.glb'))
floor=bpy.data.objects['LoftFloor']
storage='--storage' in sys.argv
bpy.data.objects.remove(bpy.data.objects['LoftBooksAlt'],do_unlink=True)
if not storage:
    for name in ['LoftCarton','LoftCase','LoftCrate','LoftBooks']:
        bpy.data.objects.remove(bpy.data.objects[name],do_unlink=True)
floor.scale=(1.3,.95,1)
if not storage:bpy.ops.import_scene.gltf(filepath=str(p/'src/assets/loft/loft-hazards.glb'))
u=1/545
def pose(name,x,y,z,w,d,h,rot=(0,0,0)):
    o=bpy.data.objects[name]
    o.location=(x*u,y*u,z*u);o.scale=(w*u,d*u,h*u);o.rotation_euler=rot
if storage:
    pose('LoftCarton',-110,70,0,98,92,39)
    pose('LoftCase',110,70,0,100,91,38,(0,0,.15))
    pose('LoftCrate',-110,-66,0,98,91,51,(0,0,-.08))
    pose('LoftBooks',110,-66,0,98,91,28,(0,0,.16))
else:
    pose('LoftVHS',-155,75,0,65,12,70,(math.radians(-32),0,.2))
    pose('LoftPendant',-12,75,50,50,50,35)
    pose('LoftPaperRoll',105,75,16,32,32,32,(0,math.pi/2,.35))
    pose('LoftPackingScatter',-110,-75,0,180,106,95)
    pose('LoftInsulation',110,-75,0,40,84,45)
s=bpy.context.scene
bpy.ops.object.camera_add(location=(0,-.32,1.0))
cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,.04))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=.84;s.camera=cam
bpy.ops.object.light_add(type='SUN',location=(-1,-1,2))
bpy.context.object.data.energy=2.2;bpy.context.object.data.angle=math.radians(14)
bpy.context.object.rotation_euler=(Vector((0,0,0))-bpy.context.object.location).to_track_quat('-Z','Y').to_euler()
s.world=bpy.data.worlds.new('Ambient');s.world.use_nodes=True
s.world.node_tree.nodes['Background'].inputs[0].default_value=(.36,.31,.26,1)
s.world.node_tree.nodes['Background'].inputs[1].default_value=.8
s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=False
s.render.resolution_x=960;s.render.resolution_y=540;s.render.resolution_percentage=100
s.render.filepath='/tmp/loft-storage-study.png' if storage else '/tmp/loft-hazard-study.png';bpy.ops.render.render(write_still=True)
