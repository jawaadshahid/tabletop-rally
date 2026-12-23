"""What every material in the Garage Shed looks like: which pictures it uses and how they lie.

build_garage_blend.py calls dress() on the shed's materials. For props.blend, run this file inside it (Scripting
tab, or `blender -b art/garage/props.blend -P art/garage/surfaces.py -- --save`): it dresses every prop's
materials, softens hard edges with a Bevel modifier and lays the pictures along each part.
Safe to run again. It leaves the grass, the oil drum's colour and every mesh alone.

The pictures come from make_surface_textures.py. To restyle something, change its line in SURFACES
(tint, tile, shine), or repaint its picture there.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(bpy.data.filepath)
TEX = os.path.join(HERE, "textures")


def look(colour, tile=1.0, tint=None, maps=None, shine=None, uv="", boards=0, relief=1.0, long=0):
    """colour: picture name (None keeps the material's own colour). maps: whose -orm and -nrm to use, if not its own.
    tint: linear colour multiplied in. shine: multiplies the roughness, under 1 is glossier.
    uv, boards: see box_project in export_garage.py. long: draws the picture out along the grain, so it repeats less often."""
    return dict(colour=colour, tile=tile, tint=tint, maps=maps or colour, shine=shine, uv=uv, boards=boards,
                relief=relief, long=long)


def enamel(colour, tile, **kw):
    return look("enamel-" + colour, tile, maps="enamel", uv="vary", **kw)


SURFACES = {
    # the room
    "Concrete floor": look("concrete", 2.1),
    "Shed wall": look("plaster", .95),
    "Garage door": look("garage-door", .55),
    "Concrete block": look("concrete", .9, tint=(.74, .72, .68), uv="vary"),
    "Window frame": enamel("white", .6),
    # wood and board
    "Workbench timber": look("bench", .9, uv="grain", boards=6),
    "Pine batten": look("timber", .6, uv="grain", boards=4),
    "Sawn lumber": look("lumber", .42, uv="grain", boards=4),
    "Plywood plank": look("ply", .7, uv="grain", long=2.7),
    "Crate pine": look("crate", .45, uv="grain", boards=5),
    "Pegboard": look("pegboard", .5),
    "Cardboard": look("cardboard", .6, uv="vary"),
    "Parcel tape": look("plastic", .5, tint=(.46, .27, .115), shine=.6, uv="vary", relief=.12),
    "Varnished beech": look("timber", .56, tint=(.36, .205, .13), shine=.5, uv="grain", boards=4),
    "Printed label": look("labels"),
    # painted metal
    "Tool chest red": enamel("red", .5),
    "Jerry can red": enamel("red", .4, tint=(.85, .8, .8)),
    "Bike frame red": enamel("maroon", .4),
    "Mower green": enamel("green", .5),
    "Scooter teal": enamel("teal", .4),
    "Terracotta": look("plaster", .35, tint=(.60, .235, .115), uv="vary"),
    "Compost bag green": look("plastic", .35, tint=(.045, .20, .075), shine=.62, uv="vary"),
    "Drawer steel grey": enamel("grey", .85),
    "Paint tin green": enamel("tin-green", .3),
    "Paint tin white": enamel("white", .3),
    "Paint tin orange": enamel("orange", .3),
    "Oil drum rust": look(None, .8, maps="rust-paint"),
    # bare metal
    "Brushed steel": look("steel", .4, uv="grain"),
    "Mower blade steel": look("steel", .25, tint=(.30, .315, .335), uv="grain"),
    "Tinplate": look("tin", .3, uv="vary"),
    "Aluminium": look("aluminium", .4, uv="grain"),
    "Brass": look("tin", .2, tint=(.78, .55, .22), uv="vary"),
    "Chrome": look("chrome", .5),
    "Barbell grip": look("knurl", .0125),
    "Mower engine alloy": look("alloy", .3),
    "Galvanised steel": look("galvanised", .38, uv="vary"),
    "Bike chain": look("rust-paint", .12, tint=(.34, .31, .30), shine=.7),
    "Glazed mug": enamel("white", .5, shine=.4),
    "Mower muffler": look("rust-paint", .3, tint=(.5, .5, .5)),
    # rubber and plastic
    "Tyre rubber": look("tyre", .3, uv="wheel"),
    "Rubber wedge orange": look("ramp-rubber", .16, tint=(.85, .27, .05), uv="vary"),
    "Black plastic": look("plastic-black", .3, maps="plastic", uv="vary"),
    "Mower engine shroud": look("plastic-black", .3, maps="plastic", shine=.8),
    "Duct tape": look("fabric", .05, tint=(.60, .62, .64), shine=.62, relief=.35, uv="vary"),
    "Cable orange": look("plastic", .3, tint=(.85, .25, .04), uv="vary"),
    "Garden hose green": look("plastic", .3, tint=(.09, .40, .10)),
    "Tool handle yellow": look("plastic", .35, tint=(.86, .56, .045), uv="vary"),
    "Bottle blue": look("plastic", .35, tint=(.08, .25, .66), shine=.75, uv="vary"),
    "Bottle pink": look("plastic", .35, tint=(.82, .2, .4), shine=.75, uv="vary"),
    "Mower fuel tank": look("plastic", .3, tint=(.80, .76, .62)),
    "Mower wheel hub grey": look("plastic", .3, tint=(.24, .25, .24)),
    "Scooter grip tape": look("griptape", .2),
    "Kettlebell iron": look("alloy", .12, tint=(.16, .16, .17), uv="vary"),
    "Treadmill belt": look("belt"),
    # cloth and foam
    "Microfibre cloth blue": look("fabric", .16, tint=(.17, .38, .76)),
    "Foam roller blue": look("foam", .22, tint=(.115, .235, .46), uv="vary"),
    "Grass catcher fabric": look("fabric", .16, tint=(.10, .13, .115)),
    "Mop strings": look("rubber", .05, tint=(.66, .63, .55), uv="vary"),
    "Rope": look("fabric", .035, tint=(.80, .70, .52)),
    "Sponge yellow": look("sponge", .1, uv="vary"),
    # small things swept into corners
    "Dry leaf": look("leaf", tint=(.62, .33, .13)),
    "Dry leaf dark": look("leaf", tint=(.36, .205, .11)),
    "Dry leaf green": look("leaf", tint=(.46, .42, .15)),
    "Wood shaving": look("ply", .16, uv="vary"),
    "Sawdust": look("ply", .16, uv="vary"),
    "Grit": look("concrete", .3, tint=(.62, .58, .52), uv="vary"),
    "Yard": look("concrete", .8, tint=(.42, .36, .29), uv="vary"),
    # markings and spills
    "Hazard tape": look("hazard"),
    "Masking tape": look("masking"),
    "Floor paint white": look("floor-paint", .35),
    "Start chequer": look("chequer", maps="floor-paint"),
    "Spilt paint green": look("wet-paint", .25, tint=(.018, .165, .055)),
    "Spilt paint white": look("wet-paint", .25, tint=(.56, .55, .51)),
    "Spilt paint orange": look("wet-paint", .25, tint=(.56, .105, .008)),
    "Soapy water": look("wet-paint", .3, tint=(.40, .47, .48)),
    "Printed ink": look("oil", .3, tint=(.060, .046, .036)),
    "Coffee": look("oil", .3, tint=(.105, .046, .018)),
    "Oil stain": look("oil", .3, tint=(.0075, .0058, .0045)),
}


def picture(name, data=False):
    path = os.path.join(TEX, name + ".png")
    if not os.path.exists(path):
        return None
    img = bpy.data.images.load(path, check_existing=True)
    if data:
        img.colorspace_settings.name = "Non-Color"
    return img


def dress(mat):
    """Rebuild a material's nodes from its line in SURFACES. Materials that are not listed are left alone."""
    spec = SURFACES.get(mat.name.split(".0")[0])
    if spec is None or mat.library:
        return False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    keep = {bsdf} | {n for n in nodes if n.type == "OUTPUT_MATERIAL"}
    if spec["colour"] is None and bsdf.inputs["Base Color"].is_linked:
        todo = [bsdf.inputs["Base Color"].links[0].from_node]      # keep whatever feeds the colour
        while todo:
            n = todo.pop()
            keep.add(n)
            todo += [l.from_node for i in n.inputs for l in i.links]
    for n in [n for n in nodes if n not in keep]:
        nodes.remove(n)
    uv = nodes.new("ShaderNodeUVMap")
    uv.uv_map, uv.location = "UVMap", (-1000, 0)

    def tex(name, y, data=False):
        img = picture(name, data)
        if img is None:
            return None
        n = nodes.new("ShaderNodeTexImage")
        n.image, n.location = img, (-750, y)
        links.new(uv.outputs["UV"], n.inputs["Vector"])
        return n

    if spec["colour"]:
        c = tex(spec["colour"], 350)
        if spec["tint"]:
            mix = nodes.new("ShaderNodeMix")
            mix.data_type, mix.blend_type, mix.location = "RGBA", "MULTIPLY", (-350, 350)
            mix.inputs[0].default_value = 1
            mix.inputs[7].default_value = (*spec["tint"], 1)
            links.new(c.outputs["Color"], mix.inputs[6])
            links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            links.new(c.outputs["Color"], bsdf.inputs["Base Color"])
    orm = tex(spec["maps"] + "-orm", 0, True)
    if orm:
        split = nodes.new("ShaderNodeSeparateColor")
        split.location = (-450, 0)
        links.new(orm.outputs["Color"], split.inputs["Color"])
        rough = split.outputs["Green"]
        if spec["shine"]:
            times = nodes.new("ShaderNodeMath")
            times.operation, times.location = "MULTIPLY", (-250, 0)
            times.inputs[1].default_value = spec["shine"]
            links.new(rough, times.inputs[0])
            rough = times.outputs["Value"]
        links.new(rough, bsdf.inputs["Roughness"])
        links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
    nrm = tex(spec["maps"] + "-nrm", -350, True)
    if nrm:
        bump = nodes.new("ShaderNodeNormalMap")
        bump.uv_map, bump.location = "UVMap", (-350, -350)
        bump.inputs["Strength"].default_value = spec["relief"]
        links.new(nrm.outputs["Color"], bump.inputs["Color"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mat["tile"] = spec["tile"]
    for key in ("uv", "boards", "long"):
        if spec[key]:
            mat[key] = spec[key]
        elif key in mat:
            del mat[key]
    return True


# --------------------------------------------------------------- props.blend
def soften(obj):
    """A small Bevel modifier on hard-edged parts, so their edges catch the light."""
    mesh = obj.data
    if obj.modifiers or mesh.users > 1 or len(mesh.polygons) > 60 or len(mesh.polygons) < 5:
        return False
    thin = min(d * s for d, s in zip(obj.dimensions, (1, 1, 1)))
    if thin < .004:
        return False
    if len(mesh.polygons) not in (18, 34, 42, 30, 6, 5):          # boxes bevelled when they were made
        flat = False
    else:
        flat = True
    if flat:
        bevel = obj.modifiers.new("Bevel", "BEVEL")
        bevel.width, bevel.segments = min(.004, .14 * thin), 2
        bevel.limit_method, bevel.angle_limit = "ANGLE", .8
    for p in mesh.polygons:
        p.use_smooth = True
    normals = obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    normals.keep_sharp = True
    return True


def dress_props():
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from export_garage import box_project
    done = [m.name for m in bpy.data.materials if m.use_nodes and dress(m)]
    softened = 0
    for col in bpy.data.collections:
        if not col.name.startswith("Prop."):
            continue
        # The mower is modelled in detail already, and the pegboard and window light are flat sheets.
        if not col.name.startswith("Prop.Mower"):
            softened += sum(soften(o) for o in col.all_objects if o.type == "MESH" and not o.name.startswith(("Pegboard", "Mop.string", "GarageDoor.gap")))
    bpy.context.view_layer.update()
    for col in bpy.data.collections:
        if col.name.startswith("Prop."):
            for o in col.all_objects:
                if o.type == "MESH":
                    box_project(o)
    bpy.ops.file.make_paths_relative()
    left = sorted({s.material.name for c in bpy.data.collections for o in c.all_objects if o.type == "MESH"
                   for s in o.material_slots if s.material and s.material.name not in done})
    print(f"Dressed {len(done)} materials, softened {softened} parts. Left alone: {left}")


if __name__ == "__main__":
    dress_props()
    if "--save" in sys.argv:
        bpy.ops.wm.save_mainfile()
