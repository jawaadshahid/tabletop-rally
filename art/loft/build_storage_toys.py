"""Build Loft-only LODs from the project's existing Nursery and Games Room props.

Run from the repository root: blender -b -t 2 --python art/loft/build_storage_toys.py
Source GLBs are never written. We retain the original shapes, vertex colours,
material assignments and base-colour maps at a size suited to the driving view.
"""
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/assets/loft/loft-toys.glb'
NAMES = {'Rocking horse': .17, 'Engine': .45, 'thrown_die.0': 1.0}
bpy.ops.wm.read_factory_settings(use_empty=True)
for path in ('src/assets/nursery/nursery-things.glb', 'src/assets/games/games-things.glb'):
    bpy.ops.import_scene.gltf(filepath=str(ROOT / path))

toys = [bpy.data.objects[name] for name in NAMES]
for obj in list(bpy.data.objects):
    if obj not in toys:
        bpy.data.objects.remove(obj, do_unlink=True)

bpy.ops.object.select_all(action='DESELECT')
for obj in toys:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    # The objects have their own transforms in the source room. Storage code
    # centres them individually, so preserve source axes and local scale.
    ratio = NAMES[obj.name]
    before = len(obj.data.polygons)
    if ratio < 1:
        modifier = obj.modifiers.new('Loft display-size LOD', 'DECIMATE')
        modifier.ratio = ratio
        modifier.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.data.validate(verbose=True)
        obj.data.update()
    print(f'{obj.name}: {before} -> {len(obj.data.polygons)} polygons')
    obj.select_set(False)

# The originals include 1024px plywood/steel for close-up props. At the Loft
# driving distance these toys are background decoration, not race landmarks.
# Downsample only images used by the remaining objects; retain vertex colours,
# roughness, base colour and the existing texture-coordinate transforms.
materials = {mat for obj in toys for mat in obj.data.materials if mat}
images = {node.image for mat in materials if mat.use_nodes
          for node in mat.node_tree.nodes if node.type == 'TEX_IMAGE' and node.image}
for image in sorted(images, key=lambda image: image.name):
    limit = 256 if image.name in {'ply', 'steel', 'felt', 'knit'} else 128
    w, h = image.size
    factor = min(1, limit / max(w, h))
    if factor < 1:
        image.scale(max(1, round(w * factor)), max(1, round(h * factor)))
        # Blender can retain the packed original bytes after a resize. Repack
        # the resized pixels so the GLB exporter cannot copy the full image.
        image.pack()
    print(f'{image.name}: {w}x{h} -> {image.size[0]}x{image.size[1]}')

for obj in toys:
    obj.select_set(True)
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB',
    use_selection=True, export_image_format='WEBP', export_image_quality=85,
    export_cameras=False, export_lights=False, export_animations=False)
print(f'{OUT}: {OUT.stat().st_size} bytes')
