"""Build, light and export what the home office looks like, from the layout. Run headless after build-office.mjs:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/office/build_office_art.py
    ... -- --quick      a small, grainy light bake, to look at shapes and materials
    ... -- --keep-light the same shapes with new materials or reflections: no bake
    ... -- --save       also write art/office/office.blend, to look round in Blender

It reads src/assets/office/office-track.json, so what you see always stands where the cars hit it. Every named shape there
becomes a model (MODELS below) or, if it has none yet, a plain box with softened edges. It writes, into src/assets/office:
  office-room.glb         everything that stands still, one mesh for each group that fades together
  office-lightmap.webp    soft daylight and light bounced off things. The sun itself is not in it: the game casts that
                          live, so moving things throw true shadows (sun and sky below must match office-render.ts)
  office-env.webp         the room all round, for reflections
  office-light.json       the soft light along the road, for the cars, and which layout this was built from
"""
import hashlib
import json
import math
import os
import random
import struct
import sys
import tempfile
import zlib

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
sys.path.insert(0, os.path.join(HERE, "..", "garage"))
import export_garage as kit                                             # noqa: E402

QUICK = "--quick" in ARGS
SIZE, SAMPLES = (1024, 24) if QUICK else (2048, 160)
OUT = os.path.join(HERE, "..", "..", "src", "assets", "office")
TEX, GARAGE_TEX = os.path.join(HERE, "textures"), os.path.join(HERE, "..", "garage", "textures")
data = json.load(open(os.path.join(OUT, "office-track.json")))
track, shapes = data["track"], data["shapes"]
U = 1 / track["unitsPerMetre"]
SUN, SUN_COLOUR = 1.75, (1, .93, .83)                 # the game's sun: office-render.ts
SKY, SKY_COLOUR = .86, (.76, .88, 1)

# ------------------------------------------------------------------ materials
# finish: picture, metres it covers, roughness times, metal, how it lies (box_project in export_garage.py), relief.
# Every finish takes its colour from the model's own vertex colours, so one material does for many things.
FINISHES = {
    "walnut": dict(tex="walnut", tile=.944, uv="grain", relief=.6, long=2.013, boards=8),
    "planks": dict(tex="planks", tile=1.24, uv="grain", relief=.8, long=2.097, boards=8),
    "rug": dict(tex="rug", tile=.40, uv="", relief=1),
    "ground": dict(tex="paving", tile=1.8, uv="", relief=.8),
    "wall": dict(tex="roller", tile=.35, uv="", relief=.5),
    "card": dict(tex="card", tile=.16, uv="vary", relief=.7),
    "pages": dict(tex="pages", tile=.09, uv="grain", relief=.8),
    "board": dict(tex="cardboard", tile=.6, uv="vary", relief=.7),
    "timber": dict(tex="ply", tile=1.0, uv="grain", relief=.5, long=1.4),
    "painted": dict(tex="painted", tile=.6, uv="grain", relief=.7, long=1.4),
    "plastic": dict(tex="plastic", tile=.35, uv="vary", relief=.35, shine=.85),
    "gloss": dict(rough=.16),
    "glass": dict(rough=.05),
    "satin": dict(rough=.42),
    "matte": dict(rough=.72),
    "cloth": dict(tex="fabric", tile=.12, uv="vary", relief=.7),
    "alloy": dict(rough=.34, metal=.85),
    "steel": dict(tex="steel", tile=.4, uv="grain", metal=.9, relief=.4),
    "chrome": dict(rough=.08, metal=1),
    "liquid": dict(rough=.10, shiny=.22),
    "spilt": dict(rough=.08, shiny=.45, clear=.60),                    # what it lies on shows through
    "print": dict(tex="print", rough=.55, tile=1, uv="own"),            # pieces of one printed sheet: make_print.py
    "glint": dict(rough=.3, clear=.55),
    "tape": dict(tex="masking", tile=.3, uv="own", relief=.7),
}


PRINT = json.load(open(os.path.join(TEX, "print.json")))


def picture(name, plain=False):
    for folder in (TEX, GARAGE_TEX):
        path = os.path.join(folder, name + ".png")
        if os.path.exists(path):
            image = bpy.data.images.load(path, check_existing=True)
            if plain:
                image.colorspace_settings.name = "Non-Color"
            return image
    return None


def finish(name):
    known = bpy.data.materials.get(name)
    if known:
        return known
    look = FINISHES[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = mat.use_backface_culling = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = look.get("rough", .6)
    bsdf.inputs["Metallic"].default_value = look.get("metal", 0)
    bsdf.inputs["Specular IOR Level"].default_value = look.get("shiny", .5)
    bsdf.inputs["Alpha"].default_value = look.get("clear", 1)
    tint = nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Tint"
    if "tex" not in look:
        links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        where = nodes.new("ShaderNodeUVMap")
        where.uv_map = "UVMap"

        def tex(suffix, plain):
            image = picture(look["tex"] + suffix, plain)
            if not image:
                return None
            node = nodes.new("ShaderNodeTexImage")
            node.image = image
            links.new(where.outputs["UV"], node.inputs["Vector"])
            return node
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 1
        links.new(tex("", False).outputs["Color"], mix.inputs[6])
        links.new(tint.outputs["Color"], mix.inputs[7])
        links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        orm = tex("-orm", True)
        if orm:
            split = nodes.new("ShaderNodeSeparateColor")
            links.new(orm.outputs["Color"], split.inputs["Color"])
            rough = split.outputs["Green"]
            if "shine" in look:
                times = nodes.new("ShaderNodeMath")
                times.operation = "MULTIPLY"
                times.inputs[1].default_value = look["shine"]
                links.new(rough, times.inputs[0])
                rough = times.outputs[0]
            links.new(rough, bsdf.inputs["Roughness"])
            if look.get("metal"):
                links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
        relief = tex("-nrm", True)
        if relief:
            bump = nodes.new("ShaderNodeNormalMap")
            bump.uv_map = "UVMap"
            bump.inputs["Strength"].default_value = look["relief"]
            links.new(relief.outputs["Color"], bump.inputs["Color"])
            links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        mat["tile"] = look["tile"]
        if look["uv"] in ("vary", "grain"):
            mat["uv"] = look["uv"]
        for key in ("long", "boards"):
            if key in look:
                mat[key] = look[key]
    return mat


def linear(colour):
    """'#rrggbb' or an sRGB triple, as the linear numbers light works with."""
    if isinstance(colour, str):
        colour = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in colour]


def toned(colour, times=1.0, grey=0.0):
    """A colour made lighter or darker, and greyer: real paint and card are never as pure as a layout's markers."""
    rgb = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)] if isinstance(colour, str) else list(colour)
    mid = .3 * rgb[0] + .59 * rgb[1] + .11 * rgb[2]
    return [min(1, (c + (mid - c) * grey) * times) for c in rgb]


# ------------------------------------------------------------------ making things
def lettering():
    path = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"                # comes with macOS
    return bpy.data.fonts.load(path, check_existing=True)


class Maker:
    """Builds one thing in its own space: metres, x along its width, y away from the player, z up, from the middle of its foot."""

    def __init__(self, name, group, x=0, y=0, z=0, heading=0):
        self.name, self.group, self.parts, self.names = name, group, 0, []
        self.at = Matrix.Translation((x * U, -y * U, z * U)) @ Matrix.Rotation(-heading, 4, "Z")
        self.random = random.Random(zlib.crc32(f"{name}{x:.0f}{y:.0f}".encode()))

    def add(self, bm, material, colour, at=(0, 0, 0), turn=(0, 0, 0), smooth=True, own_uv=False, as_drawn=False):
        mesh = bpy.data.meshes.new(self.name)
        if len(bm.faces) > 1 and not as_drawn:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = smooth
        mesh.materials.append(finish(material))
        tint = mesh.color_attributes.new("Tint", "FLOAT_COLOR", "CORNER")
        tint.data.foreach_set("color", [*linear(colour), 1] * len(mesh.loops))
        obj = bpy.data.objects.new(f"{self.name}.{self.parts}", mesh)
        self.parts += 1
        turned = Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
        obj.matrix_world = self.at @ Matrix.Translation(at) @ turned
        obj["group"] = self.group or ""
        self.names.append(obj.name)
        if own_uv:
            obj["custom_uv"] = True
        bpy.context.scene.collection.objects.link(obj)
        return obj

    def box(self, material, colour, size, at=(0, 0, 0), soft=.0025, turn=(0, 0, 0), steps=1, corner=0):
        """at: the middle of its foot. soft: how far the edges are rounded. corner: a bigger radius for the upright edges."""
        w, d, h = size
        bm = bmesh.new()
        if h < .0006 and not soft and not corner:            # print: only its face, or thousands of invisible sides are sent
            bm.faces.new([bm.verts.new((x * w / 2, y * d / 2, h)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            return self.add(bm, material, colour, at, turn)
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
        if corner:
            upright = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > h * .9]
            bmesh.ops.bevel(bm, geom=upright, offset=min(corner, .49 * min(w, d)), segments=5, profile=.5, affect="EDGES")
        soft = min(soft, .3 * min(w, d, h))
        if soft > .0002:
            flat = [e for e in bm.edges if e.calc_face_angle(0) > .8]
            bmesh.ops.bevel(bm, geom=flat, offset=soft, segments=steps, profile=.5, affect="EDGES")
        return self.add(bm, material, colour, at, turn)

    def boards(self, material, colour, size, at=(0, 0, 0), soft=.004, wide=None):
        """A top glued up from staves side by side, their grain along x, each from its own piece of the picture."""
        w, d, h = size
        look = FINISHES[material]
        wide = wide or look["tile"] / look["boards"]
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=soft, segments=3, profile=.5, affect="EDGES")
        start = -d / 2 - self.random.uniform(.2, .8) * wide
        rows = int(d / wide) + 2
        for k in range(1, rows):
            y = start + k * wide
            if -d / 2 + soft * 2 < y < d / 2 - soft * 2:
                bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, y, 0), plane_no=(0, 1, 0))
        layer = bm.loops.layers.uv.new("UVMap")
        order = list(range(look["boards"]))
        self.random.shuffle(order)
        shift = [self.random.random() for _ in range(rows + 1)]
        bm.normal_update()
        for f in bm.faces:
            c = f.calc_center_median()
            k = max(0, min(rows, int((c.y - start) / wide)))
            # The front edge is the same stave turning down; sawn ends show it end on.
            for loop in f.loops:
                p = loop.vert.co
                across = min(.995, max(.005, (p.y - start) / wide - k)) if abs(f.normal.y) < .8 else .2 + .6 * p.z / wide
                along = p.x if abs(f.normal.x) < .8 else p.z * .3
                loop[layer].uv = (along / look["tile"] / look["long"] + shift[k], (order[k % len(order)] + across) / look["boards"])
        return self.add(bm, material, colour, at, own_uv=True)

    def turned(self, material, colour, profile, at=(0, 0, 0), turn=(0, 0, 0), sides=28):
        """Something round: `profile` is its outline from the middle of its foot upwards, as (radius, height). One that is
        open at an end faces outwards and up as it runs; a flat disc always faces up."""
        opened = profile[0][0] > 1e-6 or profile[-1][0] > 1e-6
        if profile[0][0] < 1e-6 and len({h for _, h in profile}) == 1:
            profile = profile[::-1]
        bm = bmesh.new()
        rings = []
        for r, h in profile:
            if r < 1e-6:
                rings.append([bm.verts.new((0, 0, h))])
            else:
                rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), h)) for a in (i * 2 * math.pi / sides for i in range(sides))])
        for low, high in zip(rings, rings[1:]):
            for i in range(sides):
                k = (i + 1) % sides
                if len(low) == 1 and len(high) == 1:
                    break
                corners = [low[0], high[k], high[i]] if len(low) == 1 else [low[i], low[k], high[0]] if len(high) == 1 else [low[i], low[k], high[k], high[i]]
                bm.faces.new(corners)
        obj = self.add(bm, material, colour, at, turn, as_drawn=opened)
        p, q = Vector(profile[0]), Vector(profile[-1])
        obj["axle"] = (0, 0, 0, 0, 0, 1)
        return obj

    def rod(self, material, colour, a, b, radius, sides=12, soft=0.0):
        a, b = Vector(a), Vector(b)
        long = (b - a).length
        way = (b - a).to_track_quat("Z", "Y").to_euler()
        soft = soft or radius * .3
        return self.turned(material, colour, [(0, 0), (radius - soft, 0), (radius, soft), (radius, long - soft), (radius - soft, long), (0, long)], a, way, sides)

    def pebble(self, material, colour, size, at=(0, 0, 0), square=.55, turn=(0, 0, 0), cuts=7):
        """A smooth shape between an egg and a box, flat underneath."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=cuts, use_grid_fill=True)
        for v in bm.verts:
            c = v.co
            v.co = c * (1 - square) / max(c.length, 1e-6) + c * square * (1 / max(1, (abs(c.x) ** 4 + abs(c.y) ** 4 + abs(c.z) ** 4) ** .25))
            v.co = Vector((v.co.x * size[0] / 2, v.co.y * size[1] / 2, max(0, (v.co.z + .35) / 1.35) * size[2]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        return self.add(bm, material, colour, at, turn)

    def faced(self, obj):
        """Print is seen from one side only: make sure it is the side with the writing on."""
        for p in obj.data.polygons:
            if p.normal.z < 0:
                p.flip()
        return obj

    def flat(self, material, colour, outline, at=(0, 0, 0), turn=(0, 0, 0)):
        """A printed shape from its outline, as (x, y)."""
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline])
        bm.normal_update()
        return self.faced(self.add(bm, material, colour, at, turn, smooth=False))

    def text(self, material, colour, words, high, at=(0, 0, 0), turn=(0, 0, 0), wide=None):
        """Lettering, its capitals `high` tall, centred on `at` and never longer than `wide`."""
        curve = bpy.data.curves.new("Lettering", "FONT")
        curve.body, curve.size, curve.resolution_u, curve.font = words, high / .716, 2 if high > .012 else 1, lettering()
        curve.align_x = "CENTER"
        holder = bpy.data.objects.new("Lettering", curve)
        bpy.context.scene.collection.objects.link(holder)
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(holder.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(holder)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=high * .01)
        long = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
        squeeze = min(1, wide / long) if wide else 1
        for v in bm.verts:
            v.co = Vector((v.co.x * squeeze, v.co.y - high / 2, 0))
        return self.faced(self.add(bm, material, colour, at, turn, smooth=False))

    def printed(self, name, size, at=(0, 0, 0), turn=(0, 0, 0), colour="#ffffff", spin=0):
        """A piece of the printed sheet, lying face up around `at`; `colour` is that of its paper. spin: quarter turns."""
        (w, d), (x0, y0, x1, y1) = size, PRINT[name]
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        f = bm.faces.new([bm.verts.new((x * w / 2, y * d / 2, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        uvs = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        for i, loop in enumerate(f.loops):
            loop[layer].uv = uvs[(i - spin) % 4]
        return self.add(bm, "print", colour, at, turn, smooth=False, own_uv=True, as_drawn=True)

    def sheet(self, material, colour, corners, smooth=False, uvs=None):
        """A flat piece from its corners, in the thing's own space."""
        bm = bmesh.new()
        face = bm.faces.new([bm.verts.new(c) for c in corners])
        if face.normal.z < 0:
            face.normal_flip()
        face.normal_update()
        if uvs:
            layer = bm.loops.layers.uv.new("UVMap")
            for loop in face.loops:
                loop[layer].uv = min(zip(corners, uvs), key=lambda pair: (Vector(pair[0]) - loop.vert.co).length)[1]
        mesh = self.add(bm, material, colour, smooth=smooth, own_uv=bool(uvs))
        if mesh.data.polygons[0].normal.z < 0:
            mesh.data.flip_normals()
        return mesh


# ------------------------------------------------------------------ the models
MODELS = {}


def model(*names):
    def keep(make):
        for name in names:
            MODELS[name] = make
        return make
    return keep


def book(m, colour, w, d, h, lift=0, spine=-1, title=True, cloth="card"):
    """A closed hardback lying down; its spine runs along its width, on the near side when spine is -1."""
    cover = min(.0035, h * .16)
    m.box("pages", "#f3ead6", (w - .008, d - .008, h - 2 * cover), (0, -.003 * spine, lift + cover), .0008)
    m.box(cloth, colour, (w, d, cover), (0, 0, lift), .0012)
    m.box(cloth, colour, (w, d, cover), (0, 0, lift + h - cover), .0012)
    m.box(cloth, colour, (w, cover * 1.6, h), (0, spine * (d / 2 - cover * .8), lift), .0025, steps=2)
    if title:
        k = min(range(8), key=lambda i: (abs(sum(a - b for a, b in zip(linear(colour), linear(COVERS[i])))) * .2 + sum(abs(a - b) for a, b in zip(linear(colour), linear(COVERS[i]))), i))
        if k in covers_out[-3:]:
            k = next(i for i in range(8) if i not in covers_out[-3:])
        covers_out.append(k)
        for part, share in zip(m_parts(m, 3), (1, 1, 1)):  # the cloth is dyed to match what is printed on it
            for c in part.data.color_attributes["Tint"].data:
                c.color = (*linear(COVERS[k]), 1)
        m.printed(f"book{k}", (w - .003, d - .003), (0, 0, lift + h + .0002), spin=0 if spine < 0 else 2)
        m.printed(f"spine{k}", (w - .004, h * .72), (0, spine * (d / 2 + .0003), lift + h * .5), FRONT if spine < 0 else (math.pi / 2, 0, math.pi))


COVERS = ("#33475c", "#4b6147", "#8c3f34", "#c39a57", "#2b2e38", "#6d5668", "#d8cdb8", "#517680")    # BOOKS in make_print.py
covers_out = []


def m_parts(m, n):
    """The last few pieces this maker has added."""
    return [bpy.data.objects[name] for name in m.names[-n:]]


@model("Work desk", "Side desk")
def desk_top(m, s, w, d, h):
    m.boards("walnut", "#fff8f2", (w, d, h))


@model("Gaming desk", "Gaming side desk")
def dark_top(m, s, w, d, h):
    m.boards("walnut", "#9a9390", (w, d, h))          # the same boards as the work desk, stained charcoal


@model("Desk leg")
def leg(m, s, w, d, h):
    m.box("satin", "#2a2826", (w, d, h), soft=.004, steps=2)
    m.box("satin", "#171614", (w * 1.02, d * 1.02, .012), soft=.002)


@model("Floor")
def floor(m, s, w, d, h):
    """Oak boards along the room, every one its own piece of tree, with ends that never line up. One sheet, so that the
    light on it is baked in one piece."""
    look, pick = FINISHES["planks"], random.Random(11)
    wide, gap, turn = look["tile"] / look["boards"], .0011, look["tile"] * look["long"]
    rows = int(d / wide) + 1
    cuts = []
    for k in range(rows):
        x, ends = -w / 2 - pick.uniform(0, 1.6), []
        while x < w / 2:
            x += pick.uniform(.95, 2.15)
            near = [e for e in (cuts[-1] if cuts else ()) if abs(e - x) < .22]
            x += .30 if near else 0
            ends.append(x)
        cuts.append([e for e in ends if -w / 2 + .1 < e < w / 2 - .1])
    bm = bmesh.new()
    layer, tone, known = bm.loops.layers.uv.new("UVMap"), [], {}

    def corner(x, y):
        key = round(x, 5), round(y, 5)
        if key not in known:
            known[key] = bm.verts.new((x, y, h))
        return known[key]
    level = [-d / 2 + k * wide for k in range(rows)] + [d / 2]
    for k in range(rows):
        stops = sorted([-w / 2, w / 2, *(e + side * gap / 2 for e in cuts[k] for side in (-1, 1))])
        beside = [sorted(e + side * gap / 2 for e in (cuts[j] if 0 <= j < rows else ()) for side in (-1, 1)) for j in (k - 1, k + 1)]
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            low = [a, *(x for x in beside[0] if a < x < b), b]
            high = [a, *(x for x in beside[1] if a < x < b), b]
            f = bm.faces.new([corner(x, level[k]) for x in low] + [corner(x, level[k + 1]) for x in reversed(high)])
            joint = i % 2 == 1
            board, shift, flip = pick.randrange(look["boards"]), pick.random(), pick.random() < .5
            tone.append((.17,) * 3 if joint else (pick.uniform(.90, 1.0),) * 3)
            for loop in f.loops:
                x, y = loop.vert.co.x, (loop.vert.co.y - level[k]) / wide
                loop[layer].uv = (x / turn + shift, (board + (1 - y if flip else y)) / look["boards"])
    bm.normal_update()
    obj = m.add(bm, "planks", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
    tint = obj.data.color_attributes["Tint"].data
    for p, c in zip(obj.data.polygons, tone):
        for i in p.loop_indices:
            tint[i].color = (*c, 1)


@model("Rug")
def rug(m, s, w, d, h):
    m.box("rug", "#7f90a6", (w, d, .0012), soft=0)
    for side in (-1, 1):                                   # a pale border and its bound edge
        for c, size, at in (("#d8d2c4", (w - .10, .025), (0, side * (d / 2 - .07))), ("#d8d2c4", (.025, d - .165), (side * (w / 2 - .0625), 0)),
                            ("#5f6f86", (w - .055, .006), (0, side * (d / 2 - .032))), ("#5f6f86", (.006, d - .070), (side * (w / 2 - .030), 0))):
            (x, y), (a, b) = at, size
            m.sheet("rug", c, [(x - a / 2, y - b / 2, .0015), (x + a / 2, y - b / 2, .0015), (x + a / 2, y + b / 2, .0015), (x - a / 2, y + b / 2, .0015)])["lies"] = True
        # The warp threads it was woven on, knotted in bunches: each a knot and a tassel of three cords side by side.
        for shade in range(2):
            bm = bmesh.new()
            n = int(d / .0125)
            for i in range(shade, n, 2):
                y0, sweep, long = -d / 2 + (i + .5) * d / n, m.random.gauss(0, .10), m.random.uniform(.034, .041)
                x0 = side * (w / 2 - .001)
                for cord in (-1, 0, 1):
                    fan, rows = cord * m.random.uniform(.05, .10) + sweep, []
                    reach = long * m.random.uniform(.92, 1.05)
                    for k in range(6):
                        t = k / 5
                        half = (.0016, .0027, .0015, .0021, .0023, .0016)[k]
                        x, y = x0 + side * reach * t, y0 + cord * (.0006 if k < 3 else .0022) + reach * t * fan + .0008 * math.sin(5 * t + i)
                        high = (.0014, .0044, .0026, .0028, .0023, .0010)[k]
                        rows.append([bm.verts.new((x, y - half, .0004)), bm.verts.new((x, y, high)), bm.verts.new((x, y + half, .0004))])
                    for a, b in zip(rows, rows[1:]):
                        for e in (0, 1):
                            q = (a[e], b[e], b[e + 1], a[e + 1])
                            bm.faces.new(q if side > 0 else q[::-1])
            m.add(bm, "cloth", ("#cfc4ae", "#bdb29c")[shade], as_drawn=True)["lies"] = True


TALL = 2.5                                                 # the walls the layout stops short, up to the ceiling


@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    m.box("wall", "#d3cec3", (w, d, TALL), soft=0)
    along = w > d                                          # a skirting board on the side that faces the room
    if along:
        m.box("satin", "#f4f0e8", (w, .014, .09), (0, -d / 2 - .007, 0), .004, steps=2)
    else:
        m.box("satin", "#f4f0e8", (.014, d, .09), (w / 2 + .007, 0, 0), .004, steps=2)
    # What hangs on it: u along the wall in the plan's units, z up it in metres.
    middle = s["x"] if along else s["y"]

    def on_wall(material, colour, u, z, wide, high, thick, out=0.0, soft=.002):
        t = (u - middle) * U
        if along:
            m.box(material, colour, (wide, thick, high), (t, -d / 2 - out - thick / 2, z - high / 2), soft)
        else:
            m.box(material, colour, (thick, wide, high), (w / 2 + out + thick / 2, -t, z - high / 2), soft)

    def print_on(name, u, z, size, out, colour="#ffffff", lean=0.0):
        t = (u - middle) * U
        m.printed(name, size, (t, -d / 2 - out, z) if along else (w / 2 + out, -t, z), (FRONT if along else RIGHT) if not lean else ((math.pi / 2, lean, 0) if along else (math.pi / 2, lean, math.pi / 2)), colour)

    def framed(name, u, z, wide, high, wood):
        on_wall("timber", wood, u, z, wide + .036, high + .036, .022)
        on_wall("matte", "#f3efe6", u, z, wide, high, .001, .022, 0)
        print_on(name, u, z, (wide * .82, high * .82), .0236)

    def socket(u, z=.30):
        on_wall("satin", "#f2f1ec", u, z, .150, .088, .009, soft=.003)
        for k in (-1, 1):
            t = (u - middle) * U + k * .036
            spot = lambda x, up, out: (t + x, -d / 2 - out, z + up) if along else (w / 2 + out, -t + x, z + up)
            for r1, colour, out in ((.0215, "#cfcec8", .0092), (.0195, "#dddcd6", .0094)):
                m.flat("satin", colour, ring(r1, 1, 24), spot(0, 0, out), FRONT if along else RIGHT)
            for x in (-.0095, .0095):
                m.flat("matte", "#2a2b2e", ring(.0026, 1, 10), spot(x, 0, .0097), FRONT if along else RIGHT)
    if along:
        wide, high = .86, .56                              # a cork board over the work desk, with what must not be forgotten
        u, z = -760, 1.22
        on_wall("timber", "#dcc7a4", u, z, wide + .04, high + .04, .018)
        on_wall("board", "#c9a071", u, z, wide, high, .002, .017, 0)
        for name, x, y, size, colour, lean in (("month0", -.26, .10, (.27, .16), "#ffffff", 0), ("note1", .02, .15, (.09, .09), "#f0db78", .05), ("note3", .13, .13, (.09, .09), "#a8d9ec", -.06),
                                               ("note2", .05, .03, (.09, .09), "#f1b2be", -.03), ("post0", -.24, -.13, (.22, .11), "#f3ead4", .04), ("racer", .27, -.10, (.26, .18), "#ffffff", -.02),
                                               ("label", .02, -.14, (.17, .085), "#f3ead8", -.05), ("tissue", .30, .14, (.16, .10), "#ffffff", .03)):
            print_on(name, u + x / U, z + y, size, .0215, colour, lean)
            for pin in (("#b2332a", "#2f5f94", "#d9a441")[len(name) % 3],):
                on_wall("gloss", pin, u + x / U, z + y + size[1] * .42, .010, .010, .009, .021, .003)
        framed("arches", 150, 1.30, .40, .52, "#8a6440")
        for u in (-420, 420, 1250):
            socket(u)
    else:
        framed("racer", -560, 1.16, .58, .40, "#33302c")
        framed("arches", 150, 1.24, .38, .50, "#c79f6a")
        for u in (-640, 330, 900):
            socket(u)


@model("Skirting.right", "Skirting.front")
def skirting(m, s, w, d, h):
    """The two sides towards the player are glass doors, slid open and out of the picture: a sill with its rails, and the
    paved yard outside."""
    along = w > d
    long, deep, out = max(w, d) + (.3 if along else 0), .085, -1 if along else 1
    at = lambda far, z: (0, out * far, z) if along else (out * far, 0, z)
    size = lambda a, b, c: (a, b, c) if along else (b, a, c)
    m.box("satin", "#e9e6df", size(long, min(w, d), h), soft=.004, steps=2)
    m.box("satin", "#3b3e42", size(long, deep, .030), at(min(w, d) / 2 + deep / 2, 0), soft=.002)
    for k in (.022, .050):
        m.box("alloy", "#a9adb2", size(long, .005, .012), at(min(w, d) / 2 + k, .030), soft=.0012)
    m.box("ground", "#ffffff", size(long + 6, 3.2, .010), at(min(w, d) / 2 + deep + 1.6, -.055), soft=0)


@model("Laptop")
def laptop(m, s, w, d, h):
    m.box("alloy", "#c3c6cb", (w, d, h), soft=.0025, steps=2, corner=.016)
    deep = .56                                             # the keys lie in a dark well; the game draws them (office-render.ts)
    m.box("satin", "#1b1d21", (w - .030, d * deep, .0003), (0, d / 2 - .020 - d * deep / 2, h), 0, corner=.006)
    m.box("alloy", "#a4a8ae", (.150, d * .27, .0003), (0, -d / 2 + .014 + d * .135, h), 0, corner=.006)
    m.box("satin", "#15161a", (w * .72, .006, .004), (0, d / 2 - .006, h - .001), .001)
    for side in (-1, 1):
        m.box("satin", "#54575c", (.003, d * .42, .0002), (side * (w / 2 - .007), d * .12, h), 0)


@model("Notebook")
def notebook(m, s, w, d, h):
    m.box("pages", "#f2ead8", (w - .010, d - .010, h - .007), (.002, 0, .0035), .002, corner=.010)
    for z in (0, h - .0035):
        m.box("card", toned("#2f4c86", .95, .1), (w, d, .0035), (0, 0, z), .0012, corner=.012)
    m.box("card", toned("#2f4c86", .95, .1), (.006, d - .004, h), (-w / 2 + .003, 0, 0), .0025, steps=2)
    m.box("cloth", "#1d2430", (.007, d + .001, h + .0012), (w * .36, 0, -.0002), .0008)


@model("Notebook label")
def label(m, s, w, d, h):
    m.box("card", "#efe6d2", (w, d, .0008), soft=.0002)
    m.printed("label", (w - .002, d - .002), (0, 0, .0011), colour="#f3ead8")


@model("Cradle post")
def post(m, s, w, d, h):
    """Only its rubber foot: the bars are drawn with the balls, by the game."""
    m.turned("satin", "#1b1c1f", [(0, 0), (w * 1.05, 0), (w * 1.2, .002), (w * 1.1, .006), (w * .5, .007)], sides=20)


@model("Work mouse")
def mouse(m, s, w, d, h):
    m.pebble("satin", "#e4e6e9", (w, d, h), square=.45)
    m.pebble("satin", "#9da2a9", (w * 1.01, d * 1.005, h * .30), square=.55)
    m.box("satin", "#83888f", (.0012, d * .42, .0015), (0, d * .26, h * .90), 0, turn=(-.16, 0, 0))
    m.rod("satin", "#2a2c30", (-.0035, d * .24, h * .88), (.0035, d * .24, h * .88), .0065, 16)


@model("Phone")
def phone(m, s, w, d, h):
    m.box("alloy", "#3a3d44", (w, d, h), soft=.0025, steps=2, corner=.011)
    m.box("glass", "#07080b", (w - .003, d - .003, .0004), (0, 0, h), 0, corner=.0095)
    m.box("satin", "#1d1f24", (.018, .005, .0002), (0, d / 2 - .010, h + .0004), 0, corner=.0024)
    m.box("alloy", "#54585f", (.0012, .018, .003), (w / 2 + .0002, d * .18, h * .4), .0004)


def pen(m, colour, a, b, radius=.0042, tip="#22252b"):
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    m.rod("gloss", colour, a, b, radius)
    m.turned("satin", tip, [(radius * .95, 0), (radius * .3, .011), (0, .013)], b, way.to_track_quat("Z", "Y").to_euler(), 12)


def pencil(m, colour, a, b, radius=.0036):
    a, b = Vector(a), Vector(b)
    turn = (b - a).normalized().to_track_quat("Z", "Y").to_euler()
    m.rod("satin", colour, a, b, radius, 6, .0002)
    m.turned("timber", "#e9c99a", [(radius, 0), (.0011, .013)], b, turn, 10)
    m.turned("satin", "#26262a", [(.0011, 0), (0, .004)], b + (b - a).normalized() * .013, turn, 8)


@model("Pen pot")
def pen_pot(m, s, w, d, h):
    r, wall = w / 2, .0035
    m.turned("gloss", "#2f6b52", [(0, 0), (r * .94, 0), (r, .004), (r, h - .001), (r - .001, h), (r - wall, h), (r - wall, .006), (0, .006)], sides=36)
    for i, (kind, colour, lean, turn, long) in enumerate(((pen, "#1f3f8f", .24, .4, .150), (pencil, "#e0a92e", .20, 1.7, .165), (pen, "#b8332b", .26, 2.9, .145),
                                                          (pencil, "#c4463a", .16, 4.0, .172), (pen, "#22252b", .22, 5.2, .150))):
        out = Vector((math.cos(turn), math.sin(turn), 0))
        foot, way = -out * r * .45 + Vector((0, 0, .008)), (out * lean + Vector((0, 0, 1))).normalized()
        kind(m, colour, foot, foot + way * long)


@model("Sticky notes")
def sticky(m, s, w, d, h):
    for i, (colour, share) in enumerate((("#f2d24b", .55), ("#f08fa9", .25), ("#9fd3e8", .20))):
        low = sum((.55, .25, .20)[:i]) * h
        m.box("pages", colour, (w, d, share * h - .0004), (.0012 * (i - 1), .001 * i, low), .0004)
    bm = bmesh.new()                                      # the top sheet has begun to curl
    rows = [[bm.verts.new((x * w / 2, (y / 4 - .5) * d, h + .0004 + .010 * max(0, (2 - y) / 2) ** 2)) for x in (-1, 1)] for y in range(5)]
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    bm.normal_update()
    top = m.add(bm, "pages", "#a8d9ec")
    if top.data.polygons[0].normal.z < 0:
        top.data.flip_normals()
    m.printed("note0", (w * .96, d * .72), (0, d * .13, h + .0008), colour="#a8d9ec")


@model("Stapler")
def stapler(m, s, w, d, h):
    m.box("satin", "#23252a", (w * .82, d, .008), soft=.003, steps=2, corner=.010)
    m.box("steel", "#cfd3d8", (w * .40, d * .86, .010), (0, .004, .012), .001)
    m.box("gloss", toned("#c8483c", .95), (w * .62, d * .96, .018), (0, .002, .023), .007, turn=(-.055, 0, 0), steps=3)
    m.box("satin", "#23252a", (w * .66, .030, .026), (0, d * .40, .006), .004, steps=2)


@model("Coffee mug")
def mug(m, s, w, d, h):
    r, wall = w / 2, .004
    m.turned("gloss", "#f0ebe1", [(0, 0), (r * .80, 0), (r * .92, .006), (r, .020), (r, h - .002), (r - .0015, h), (r - wall, h - .001), (r - wall, h * .80), (0, h * .80)], sides=40)
    m.turned("gloss", "#b0402f", [(r + .0003, h * .30), (r + .0003, h * .62)], sides=40)
    m.turned("liquid", "#2a1509", [(0, h * .80 + .0004), (r - wall, h * .80 + .0004)], sides=40)
    for i in range(8):
        a, b = (math.pi * (k / 8 - .5) for k in (i, i + 1))
        spot = lambda t: (r + .024 * math.cos(t) - .002, 0, h * .5 + .028 * math.sin(t))
        m.rod("gloss", "#f0ebe1", spot(a), spot(b), .0046, 10, .0001)


@model("Highlighter")
def highlighter(m, s, w, d, h):
    r = h / 2
    m.rod("satin", "#e7f04a", (-w / 2, 0, r), (w * .16, 0, r), r, 16)
    m.rod("plastic", "#22252a", (w * .16, 0, r), (w * .36, 0, r), r * .82, 16)
    m.rod("satin", "#d6e02c", (w * .36, 0, r), (w * .46, 0, r), r * .5, 12)
    m.box("satin", "#dbe53a", (w * .22, .004, .003), (-w * .36, 0, h - .001), .001)


@model("Desk organiser")
def organiser(m, s, w, d, h):
    wood, wall = "#e6c79c", .009
    for x in (-1, 1):
        m.box("timber", wood, (wall, d, h), (x * (w / 2 - wall / 2), 0, 0), .002)
    cuts = (-.5, -.22, .02, .30, .5)
    for k in cuts:
        m.box("timber", wood, (w - 2 * wall, wall, h * (1 if abs(k) == .5 else .94)), (0, k * d - math.copysign(wall / 2, k) * (abs(k) == .5), 0), .002)
    m.box("timber", toned(wood, .8), (w - .01, d - .01, .02), soft=0)
    inside = lambda i: ((cuts[i] + cuts[i + 1]) / 2 * d, (cuts[i + 1] - cuts[i]) * d - .02)
    y, long = inside(0)
    for i, colour in enumerate(("#c5483c", "#3d6fa8", "#e2b23c", "#f1ede4", "#4a8a63")):   # index cards on edge
        m.box("pages", colour, (w - .026, .010, h - .012 - .006 * (i % 3)), (0, y - long * .36 + i * long * .17, .02), .0008, turn=(.10, 0, 0))
    y, long = inside(1)
    for i, colour in enumerate(("#1f3f8f", "#e0a92e", "#b8332b", "#2c2f36", "#3f8f6b")):
        x = -w * .26 + i * w * .13
        (pencil if i % 2 else pen)(m, colour, (x, y - long * .44, h * .50 + .004 * (i % 2)), (x * .8, y + long * .36, h * .54))
    m.box("timber", toned(wood, .7), (w - 2 * wall, long + .01, .004), (0, y, h * .44), 0)
    y, long = inside(2)
    m.box("card", "#30343c", (w - .024, long * .92, h * .74), (0, y, .02), .003)           # a tin of clips
    m.box("alloy", "#c9ccd1", (w - .030, long * .86, .004), (0, y, .02 + h * .74), .0015)
    y, long = inside(3)
    for i in range(3):
        m.box("pages", ("#f2d24b", "#f08fa9", "#9fd3e8")[i], (w - .030, long * .30, .030), (0, y + (i - 1) * long * .33, h * .55), .0006)
    m.box("timber", toned(wood, .7), (w - 2 * wall, long + .01, .004), (0, y, h * .52), 0)


@model("Ruler spring")
def spring(m, s, w, d, h):
    m.box("satin", "#2a2c31", (w, d, .010), soft=.002)
    for i in range(6):
        m.turned("steel", "#d5d9de", [(w * .30, 0), (w * .38, .002), (w * .30, .004)], (0, 0, .011 + i * .0055), sides=20)
    m.box("gloss", "#c0392d", (w * .9, d * .9, .008), (0, 0, h - .008), .003, steps=2)


@model("spill", "oil")
def puddle(m, s, *_):
    """Drawn a hair above the desk, with a raised edge that catches the light."""
    rough = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
    rim, n = [], len(rough)
    for i in range(n):                                     # a liquid's edge has no corners
        a, b, c, e = (rough[(i + k) % n] for k in (-1, 0, 1, 2))
        for t in (0, .25, .5, .75):
            rim.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    middle = sum(rim, Vector()) / len(rim)
    coffee = s["n"] == "oil"
    bm = bmesh.new()
    at = lambda share, up: [bm.verts.new(middle + (p - middle) * share + Vector((0, 0, up))) for p in rim]
    # Thin and pale at the rim, swelling to full depth over the outer third: that curve is what catches the sun.
    depth = [(1.0, .0002), (.985, .0010), (.95, .0019), (.89, .0026), (.80, .0030), (.66, .0032), (.35, .0032)]
    rings = [at(*step) for step in depth]
    for low, high in zip(rings, rings[1:]):
        for i in range(len(rim)):
            k = (i + 1) % len(rim)
            bm.faces.new((low[i], low[k], high[k], high[i]))
    bm.faces.new(rings[-1])
    m.at = Matrix()
    thin, deep = ((.42, .20, .07), (.17, .072, .026)) if coffee else ((.78, .80, .16), (.52, .62, .02))
    obj = m.add(bm, "spilt", deep)
    if not coffee:                                         # it was fizzy: froth along the rim, and a few bubbles on it
        froth = random.Random(4)
        for _ in range(54):
            p, far = rim[froth.randrange(len(rim))], froth.choice((.96, .93, .90, froth.uniform(.2, .9)))
            spot, r = middle + (p - middle) * far, froth.uniform(.0010, .0030)
            m.turned("gloss", (.93, .95, .62), [(r, .0024), (r * .8, .0024 + r * .5), (0, .0024 + r * .8)], (spot.x, spot.y, middle.z), sides=9)
    if sum(p.normal.z * p.area for p in obj.data.polygons) < 0:
        obj.data.flip_normals()
    tint, reach = obj.data.color_attributes["Tint"].data, max((p - middle).length for p in rim)
    for loop in obj.data.loops:
        p = obj.data.vertices[loop.vertex_index].co
        share = min(1, max(0, (p.z - middle.z - .0002) / .0026)) ** 1.5
        tint[loop.index].color = (*linear([a + (b - a) * share for a, b in zip(thin, deep)]), 1)
    # Where the swollen rim turns towards the window it carries a bright line, thickest in the middle. Without it a wet
    # thing looks like coloured film.
    n, sun = len(rim), Vector((*track["toSun"][:2], 0)).normalized()
    sun.y = -sun.y
    facing = [max(0, ((p - middle).normalized()).dot(sun) - .15) / .85 for p in rim]
    for i in range(n):
        k = (i + 1) % n
        if facing[i] > 0 and facing[k] > 0:
            line = lambda j, e: middle + (rim[j] - middle) * (.905 + e * .022 * facing[j]) + Vector((0, 0, .0034))
            m.sheet("glint", "#ffffff", [line(i, -1), line(k, -1), line(k, 1), line(i, 1)])
    pick = random.Random(7 if coffee else 3)
    for _ in range(7):                                     # and the drops that got away
        a, r = pick.uniform(0, 6.28), pick.uniform(.0016, .0052)
        spot = middle + Vector((math.cos(a), math.sin(a), 0)) * reach * pick.uniform(1.04, 1.32)
        m.turned("spilt", thin if r < .003 else [(a + b) / 2 for a, b in zip(thin, deep)], [(r, .0001), (r * .9, r * .16), (r * .6, r * .28), (0, r * .34)], (spot.x, spot.y, middle.z), sides=16)


@model("Drawer")
def drawer(m, s, w, d, h):
    m.box("timber", "#efe3cf", (w, d, h), soft=.001)


@model("Drawer side")
def drawer_side(m, s, w, d, h):
    m.box("timber", "#e6d6bc", (w, d, h), soft=.002)


@model("Drawer front")
def drawer_front(m, s, w, d, h):
    m.box("walnut", "#dcd6d2", (w, d, h), soft=.004, steps=2)
    m.box("chrome", "#dfe3e8", (.14, .010, .010), (0, -d / 2 - .012, h * .55), .003, steps=2)
    for x in (-.06, .06):
        m.box("chrome", "#dfe3e8", (.008, .014, .008), (x, -d / 2 - .005, h * .55), .001)


@model("Hanging files")
def files(m, s, w, d, h):
    tabs = ("#d9573f", "#e5b63f", "#4b86bd", "#f2efe6")
    n = max(3, int(w / .010))
    for i in range(n):
        m.box("card", toned("#6f8f5e", 1 + .05 * (i % 2)), (.0035, d, h - .012 - .003 * (i % 2)), (-w / 2 + (i + .5) * w / n, 0, 0), .0008)
        for k in range(3):
            m.box("gloss", tabs[(i + k) % 4], (.002, .050, .012), (-w / 2 + (i + .5) * w / n, -d * .36 + (k * 1.1 + i * .37) % 3 * d * .27, h - .014), .0006)


@model("Tape dispenser")
def dispenser(m, s, w, d, h):
    m.box("satin", "#2f5f94", (w, d, h * .42), soft=.008, steps=3, corner=.014)
    m.box("satin", "#2f5f94", (w * .5, d, h * .45), (-w * .16, 0, h * .36), .010, steps=3)
    m.turned("gloss", "#e9e4d2", [(.012, 0), (.030, 0), (.030, .022), (.012, .022)], (-w * .14, .011, h * .62), (math.pi / 2, 0, 0), 28)
    m.box("steel", "#d9dde2", (.003, d * .5, .012), (w * .46, 0, h * .40), .0005)


@model("ramp")
def ramp(m, s, *_):
    top = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
    colour = s["c"]
    material, tint, thick = {"#d9564a": ("card", "#7f3a36", .0035), "#aeb6bd": ("satin", "#2f5d50", .004), "#e36f4a": ("card", "#efe2c4", .003),
                             "#d6a868": ("timber", "#fff3e2", .018), "#d9b44a": ("timber", "#f6e0bd", .009)}.get(colour, ("card", colour, .003))
    m.at = Matrix()
    way, across = (top[1] - top[0]), (top[3] - top[0])
    up = way.cross(across).normalized()
    if up.z < 0:
        up = -up

    def slab(material, tint, a, b, low, high, soft=.0012):
        """A piece of the board: a and b are shares along and across it, low and high heights above its top."""
        corner = lambda u, v, h: top[0] + way * u + across * v + up * h
        bm = bmesh.new()
        v = [bm.verts.new(corner(u, w, h)) for h in (low, high) for u, w in ((a[0], b[0]), (a[1], b[0]), (a[1], b[1]), (a[0], b[1]))]
        for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new([v[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if soft:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(soft, (high - low) * .3), segments=1, affect="EDGES")
        m.add(bm, material, tint)

    front = next(desk["y"] + desk["halfY"] for desk in shapes if desk["n"] == "Work desk") * U
    desk_z = next(desk["z1"] for desk in shapes if desk["n"] == "Work desk") * U
    if colour == "#d9b44a":
        # A shelf board leant against the desk at an angle: sawn off along the desk's edge, and the join taped over, so that
        # what is left of the step is a slope of tape.
        slab(material, tint, (0, 1), (0, 1), -thick, 0)
        board = bpy.data.objects[m.names[-1]]
        bm = bmesh.new()
        bm.from_mesh(board.data)
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, -front - .0005, 0), plane_no=(0, 1, 0), clear_outer=True)
        bm.to_mesh(board.data)
        bm.free()
        height = lambda x, y: top[0].z - (up.x * (x - top[0].x) + up.y * (y - top[0].y)) / up.z
        slope = across.y / across.x
        ends = []
        for base in (top[0], top[3]):                      # where the board's two long sides meet the desk's edge
            t = (-front - base.y) / way.y
            ends.append(base + way * t)
        bm = bmesh.new()
        rows, n = [], 14
        for back in (.030, .016, .0015, -.007, -.030):
            row = []
            for k in range(n + 1):
                x, y = ends[0].x + (ends[1].x - ends[0].x) * k / n, -front - back
                x += way.x / way.y * -back if back > 0 else 0
                board_z = height(x, y) + .0020
                z = board_z if back > .01 else max(board_z, desk_z + .0020) if back > 0 else desk_z + (.0020 if back > -.01 else .0006)
                row.append(bm.verts.new((x, y + .0003 * math.sin(k * 2.1 + back * 90) * (abs(back) == .030), z)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for k in range(n):
                f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
                f.normal_update()
                if f.normal.z < 0:
                    f.normal_flip()
        m.add(bm, "cloth", "#3a3c40", as_drawn=True)
    else:
        slab(material, tint, (0, 1), (0, 1), -thick, 0)
    if colour == "#d9564a":                                # a folder: papers peep out, a tab, a crease down the spine
        slab("pages", "#f6f1e6", (.03, .985), (.03, 1.012), -thick - .0018, -thick, 0)
        slab(material, toned(tint, .93), (0, 1), (0, .985), -thick - .0045, -thick - .002)
        slab(material, tint, (.62, .84), (.99, 1.055), -thick, -.0002)
        slab("satin", toned(tint, .72), (0, 1), (.052, .056), 0, .0002, 0)
        x0, y0, x1, y1 = PRINT["folder"]
        long, tall = .30, .30 * way.length / 4.2 / across.length
        m.sheet("print", "#ffffff", [top[0] + way * u + across * v + up * .0004 for u, v in ((.10, .92), (.10 + long, .92), (.10 + long, .92 - tall), (.10, .92 - tall))],
                uvs=((x0, y0), (x1, y0), (x1, y1), (x0, y1)))
    elif colour in ("#aeb6bd", "#e36f4a"):                 # a cutting mat on a stiff board, and a poster on its own
        name, turned = ("mat", False) if colour == "#aeb6bd" else ("poster", True)
        x0, y0, x1, y1 = PRINT[name]
        corner = lambda u, v: top[0] + way * u + across * v + up * .0003
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        places = ((.004, .008), (.996, .008), (.996, .992), (.004, .992))
        f = bm.faces.new([bm.verts.new(corner(u, v)) for u, v in places])
        # Seen from above, going up the page has to be anticlockwise from going along it.
        flip = way.cross(across).z < 0
        for loop, (u, v) in zip(f.loops, places):
            v = 1 - v if flip else v
            loop[layer].uv = (x0 + (x1 - x0) * (u if not turned else u), y0 + (y1 - y0) * v)
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        m.add(bm, "print", "#ffffff", own_uv=True, as_drawn=True)


SPINES = ("#a63d33", "#d39a35", "#35608f", "#3f7a56", "#e4dac6", "#6b4d86", "#24303f", "#c26a4a")


# ------------------------------------------------------------------ the gaming desk
FRONT, RIGHT = (math.pi / 2, 0, 0), (math.pi / 2, 0, math.pi / 2)         # print that faces the player, or the right
BLACK, COAL, GREY = "#17181b", "#26282d", "#4a4e56"


def kraft(colour):
    """Real cardboard is greyer than its picture."""
    r, g, b = (int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return "#" + "".join(f"{round(255 * min(1, c)):02x}" for c in (r * .93, min(1, g * 1.04), min(1, b * 1.36)))


def ring(radius, wide=1.0, sides=20):
    return [(radius * wide * math.cos(a), radius * math.sin(a)) for a in (i * 2 * math.pi / sides for i in range(sides))]


track_fan, track_paper = data["hazards"]["fan"], data["hazards"]["paper"]
ALL_KEYS = [k for k in shapes if k["n"] == "Key"]
KEY_ORIGIN = min(k["x"] for k in ALL_KEYS), min(k["y"] for k in ALL_KEYS)
KEY_STEP = (max(k["x"] for k in ALL_KEYS) - KEY_ORIGIN[0]) / 11, (max(k["y"] for k in ALL_KEYS) - KEY_ORIGIN[1]) / 3


@model("Gaming PC")
def gaming_pc(m, s, w, d, h):
    """A tower whose three front fans blow over the keyboard. The game draws the blades (office-render.ts)."""
    m.box("satin", "#1d1f23", (w, d, h), soft=.005, steps=2, corner=.010)
    face = -d / 2
    m.box("matte", "#0b0c0e", (w - .036, .0010, h - .06), (0, face, .03), 0)                        # the dark mesh front
    for x in (-1, 1):
        m.box("alloy", "#8d929a", (.005, .004, h - .05), (x * (w / 2 - .014), face - .001, .025), .001)
    for i in range(int((h - .36) / .022)):                                                         # intake slats low down
        m.box("satin", "#2c2f35", (w - .05, .005, .010), (0, face - .001, .05 + i * .022), .001)
    hub = track_fan_height()
    for x in (-.1431, 0, .1431):
        m.box("satin", "#24262b", (.140, .003, .140), (x, face - .0005, hub - .070), .001, corner=0)
        m.turned("matte", "#08090b", [(0, 0), (.0655, 0)], (x, face - .0022, hub), FRONT, 32)
        m.turned("satin", "#34373e", [(.0690, 0), (.0685, .008), (.0665, .010), (.0650, .008), (.0650, 0)], (x, face - .002, hub), FRONT, 36)
        for cx in (-1, 1):
            for cy in (-1, 1):
                m.turned("steel", "#b9bec6", [(.0034, 0), (.0028, .001), (0, .001)], (x + cx * .062, face - .0022, hub + cy * .062), FRONT, 10)
    m.text("alloy", "#c9cdd3", "VORTEX", .010, (0, face - .0022, h - .022), FRONT)
    # The top: a dust filter with slots, and the button and sockets by the front edge.
    m.box("matte", "#0c0d0f", (w - .10, d * .56, .0004), (-.02, d * .10, h), 0)
    for i in range(27):
        m.box("satin", "#2b2e34", (.0045, d * .56, .0016), (-.02 - (w - .11) / 2 + i * (w - .11) / 26, d * .10, h), 0)
    m.turned("alloy", "#c4c8ce", [(.0085, 0), (.0085, .002), (.0075, .0028), (0, .0028)], (w * .40, -d * .32, h), sides=24)
    for i in range(3):
        m.box("alloy", "#80858d", (.016, .008, .0008), (w * (.30 - .055 * i), -d * .33, h), 0)
        m.box("matte", "#1b57a8" if i else "#0a0a0b", (.0125, .0048, .0002), (w * (.30 - .055 * i), -d * .33, h + .0008), 0)
    # A glass side, with what glows inside showing dimly.
    m.box("glass", "#0a0c10", (.0008, d - .022, h * .80), (w / 2, 0, h * .16), 0)
    m.box("satin", "#30343c", (.0006, d * .60, .035), (w / 2 + .0006, 0, h * .60), 0)
    m.box("alloy", "#9aa0aa", (.0006, d * .30, .080), (w / 2 + .0006, 0, h * .74), 0)


def track_fan_height():
    return (track_fan["z"] + 80) * U


@model("Monitor")
def monitor(m, s, w, d, h):
    m.box("satin", "#1a1b1f", (w, d * .45, h), (0, -d * .275, 0), .003, steps=2, corner=0)
    m.box("satin", "#25272c", (w * .62, d * .55, h * .62), (0, d * .20, h * .16), .006, steps=2)
    m.box("satin", "#2b2d33", (w - .004, .0010, .013), (0, -d / 2, .001), 0)
    m.text("alloy", "#c9cdd3", "APEX 27", .0055, (0, -d / 2 - .0008, .0075), FRONT)
    m.box("gloss", "#e8f4ff", (.007, .0006, .0018), (w * .46, -d / 2 - .0006, .0065), 0)
    # A webcam sits on the top edge.
    m.box("satin", BLACK, (.074, .024, .022), (0, -.002, h), .006, steps=3)
    m.turned("glass", "#05060a", [(.0072, 0), (.0066, .0016), (0, .0020)], (0, -.014, h + .011), FRONT, 20)
    m.box("satin", "#54585f", (.030, .0004, .0012), (0, -.0142, h + .0185), 0)


@model("Monitor picture")
def monitor_glass(m, s, w, d, h):
    """Black glass: the game draws the picture just in front of it (src/office/monitor.ts)."""
    m.box("glass", "#07080b", (w, d, h), soft=0)


@model("Monitor stand")
def monitor_stand(m, s, w, d, h):
    m.box("alloy", "#3c3f46", (w, d, .009), soft=.002, steps=2, corner=.012)
    m.box("satin", "#1c1d21", (.056, .024, h + .03), (0, d * .22, .008), .005, steps=3)
    m.turned("matte", BLACK, [(.010, 0), (.010, .0008), (0, .0008)], (0, .012, h * .62), FRONT, 20)


@model("Gaming keyboard")
def keyboard(m, s, w, d, h):
    m.box("alloy", "#3b3e45", (w, d, h * .7), soft=.003, steps=2, corner=.010)
    m.box("matte", "#101114", (w - .006, d - .006, h * .3), (0, 0, h * .7), .001, corner=.008)


KEYS = ("1234567890-=", "QWERTYUIOP[]", "ASDFGHJKL;'#", "ZXCVBNM,./+*")


@model("Key")
def key(m, s, w, d, h):
    """A dished cap with its letter; the light between the caps is drawn by the game."""
    across, down = (s["x"] - KEY_ORIGIN[0]) / KEY_STEP[0], (s["y"] - KEY_ORIGIN[1]) / KEY_STEP[1]
    letter = KEYS[min(3, round(down))][min(11, round(across))]
    driver = letter in "WASD"
    cap = "#b8452f" if driver else "#24262b"
    wide, deep = w * 1.12, d * 1.12
    levels = ((1, 1, 0), (.99, .99, h * .35), (.86, .86, h * .94), (.82, .82, h))
    bm = bmesh.new()
    rings = []
    for a, b, z in levels:
        rings.append([])
        r = .005 * a
        for cx, cy, start in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
            for k in range(3):
                t = (start + k / 2) * math.pi / 2
                rings[-1].append(bm.verts.new((cx * (wide * a / 2 - r) + r * math.cos(t), cy * (deep * b / 2 - r) + r * math.sin(t), z)))
    for low, high in zip(rings, rings[1:]):
        for i in range(12):
            bm.faces.new((low[i], low[(i + 1) % 12], high[(i + 1) % 12], high[i]))
    bm.faces.new(rings[-1])
    m.add(bm, "satin", cap)
    m.text("satin", "#f3f1ec" if driver else "#c4c9d1", letter, .013, (-wide * .20, deep * .20, h + .0002), wide=.014)


CASE_ART = ("#c9c4b8", "#8f3a30", "#2c3e55", "#d0a14a", "#3f5a4a", "#191a1e", "#5b4a6b", "#b46a3c", "#e4e0d6", "#30566e")
TITLES = ("DRIFT KINGS", "NIGHT CIRCUIT", "STARFALL", "RALLY 7", "IRON VALLEY", "GOAL! 26", "DEEP ORBIT", "LAST LANTERN", "TURBO CLUB", "HOLLOW KEEP",
          "SKYLINE", "FROSTBOUND", "PIXEL FARM", "APEX LEGACY")


@model("Game cases")
def game_cases(m, s, w, d, h):
    """A row of console games on edge, their spines to the player; the shorter row is comics."""
    if w < .4:
        return comics(m, w, d, h)
    shell = "#2b3f63"
    n = round(w / .0155)
    step = w / n
    for i in range(n):
        x, tall, back = (i + .5) * step - w / 2, h - (.0025 if i % 5 == 3 else 0), .003 * (m.random.random() if 0 < i < n - 1 else 0)
        colour = CASE_ART[(i * 7 + n) % len(CASE_ART)]
        m.box("plastic", toned(shell, m.random.uniform(.92, 1.08)), (step - .0008, d - back, tall), (x, back / 2, 0), .0014)
        face = -d / 2 + back
        m.box("card", colour, (step - .0036, .0004, tall - .012), (x, face - .0002, .004), 0)
        m.box("satin", "#16181c", (step - .0036, .0004, .010), (x, face - .0005, tall - .020), 0)
        ink = "#f4f1ea" if sum(linear(colour)) < 1 else "#1d1e22"
        if i % 2:                                                                                    # every other title is only a bar: too small to read
            m.box("satin", ink, (.0050, .0002, tall * (.30 + .05 * (i % 4))), (x, face - .0006, tall * .24), 0)
        else:
            m.text("satin", ink, TITLES[(i * 5 + n) % len(TITLES)], .0062, (x, face - .0007, tall * .44), (math.pi / 2, math.pi / 2, 0), wide=tall * .66)
        m.box("satin", toned(shell, .55), (.0006, d - back - .006, .0002), (x, back / 2, tall), 0)          # where the case opens
    # The far end's cover shows from the road.
    at = (w / 2 - .0002, 0, h * .06)
    m.box("card", "#30566e", (.0006, d - .010, h * .82), at, 0)


def comics(m, w, d, h):
    """Paperback volumes, thick and thin, not quite level."""
    x, i, colours = -w / 2, 0, ("#ddd6c6", "#a5483a", "#ddd6c6", "#2d3138", "#d0a24c", "#456b7d", "#e6e1d5", "#5d7a5c")
    while w / 2 - x > .004:
        thick = m.random.uniform(.013, .030)
        if w / 2 - x - thick < .013:
            thick = w / 2 - x
        tall, back = h - .012 * m.random.random() * (i % 3 > 0), .008 * m.random.random() * (i % 2)
        cover, mid, face = colours[i % len(colours)], x + thick / 2, -d / 2 + back
        m.box("pages", "#efe6d0", (thick - .0024, d - back - .003, tall - .002), (mid, back / 2 + .001, 0), 0)
        for side in (-1, 1):
            m.box("card", cover, (.0010, d - back, tall), (mid + side * (thick / 2 - .0007), back / 2, 0), 0)
        m.box("card", cover, (thick - .0006, .0012, tall), (mid, face + .0006, 0), .0004)
        ink = "#f4f0e6" if sum(linear(cover)) < 1 else "#8f2f28"
        m.text("satin", ink, ("KAZE", "MOON DOG", "RONIN", "ORBIT", "IRON FOX", "HANA")[i % 6], min(.010, thick * .5), (mid, face - .0002, tall * .58), (math.pi / 2, math.pi / 2, 0), wide=tall * .55)
        m.text("satin", ink, str(i + 1), min(.011, thick * .55), (mid, face - .0002, tall * .14), FRONT, wide=thick * .7)
        x, i = x + thick, i + 1


@model("Energy drink")
def energy_drink(m, s, w, d, h):
    r = w / 2
    m.turned("alloy", "#c9cdd3", [(r * .74, 0), (r * .78, .002), (r * .98, .010), (r, .014)], sides=32)
    m.turned("alloy", "#1c1e22", [(r, .014), (r, h - .020)], sides=32)
    m.turned("alloy", "#b7d334", [(r + .0002, h * .20), (r + .0002, h * .27)], sides=32)
    m.turned("alloy", "#b7d334", [(r + .0002, h * .74), (r + .0002, h * .77)], sides=32)
    m.turned("alloy", "#cfd3d8", [(r, h - .020), (r * .99, h - .017), (r * .84, h - .004), (r * .86, h - .001), (r * .83, h), (r * .80, h - .001), (r * .78, h - .006), (0, h - .006)], sides=32)
    m.flat("satin", "#1a1b1d", ring(.0075, 1.25, 14), (0, -r * .36, h - .0057))                      # its opening, and the ring pull
    m.flat("steel", "#e4e7ea", ring(.0070, .75, 14), (0, r * .10, h - .0050))
    m.flat("satin", "#75797f", ring(.0036, .9, 12), (0, r * .20, h - .0047))
    bolt = ((.002, .020), (-.009, -.002), (-.001, -.002), (-.004, -.020), (.009, .004), (.001, .004))
    for turn in (0, .9, 1.8):                                                                         # a bolt, on the sides the driver sees
        a = turn - math.pi / 2
        m.flat("satin", "#d9ef5a", [(x * .9, y * 1.1) for x, y in bolt], ((r + .0016) * math.cos(a), (r + .0016) * math.sin(a), h * .50), (math.pi / 2, 0, turn))


def cone(m, r, at, turn=FRONT, colour="#2a2c31", cap="#3b3e45"):
    """A loudspeaker's driver, let into a panel."""
    m.turned("alloy", "#7d828a", [(r * 1.16, 0), (r * 1.14, .002), (r * 1.02, .0026), (r, .001)], at, turn, 32)
    m.turned("matte", "#101114", [(r, .001), (r * .95, .0034), (r * .86, .0010)], at, turn, 32)
    m.turned("matte", colour, [(r * .86, .0010), (r * .36, -.004 + .0046), (r * .34, .0008), (r * .20, .0040), (0, .0052)], at, turn, 32)
    m.turned("satin", cap, [(r * .33, .0010), (r * .20, .0044), (0, .0056)], at, turn, 24)


@model("Speaker")
def speaker(m, s, w, d, h):
    m.box("walnut", "#cfc6c0", (w, d, h), soft=.003, steps=2)
    face = -d / 2
    m.box("matte", "#1b1c20", (w - .006, .003, h - .006), (0, face - .001, .003), .001)
    cone(m, .036, (0, face - .0026, .064))
    cone(m, .015, (0, face - .0026, .138), colour="#3d4046", cap="#9da2aa")
    m.box("matte", "#060607", (.040, .0006, .008), (0, face - .0027, .172), 0, corner=0)
    m.turned("alloy", "#b9bdc4", [(.006, 0), (.0055, .005), (0, .005)], (.032, face - .0026, .172), FRONT, 18)
    m.box("gloss", "#dff3ff", (.0024, .0006, .0024), (-.034, face - .0027, .174), 0)


@model("Subwoofer")
def subwoofer(m, s, w, d, h):
    m.box("matte", "#232428", (w, d, h), soft=.006, steps=2)
    face = -d / 2
    m.box("satin", "#17181b", (w - .016, .004, h - .016), (0, face - .001, .008), .002)
    m.turned("alloy", "#6d7279", [(.112, 0), (.110, .004), (.100, .005), (.098, 0)], (0, face - .003, h * .53), FRONT, 40)    # the cone moves: the game draws it
    m.text("alloy", "#b9bdc4", "SUB 10", .009, (0, face - .0034, .022), FRONT)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("satin", BLACK, [(.014, 0), (.014, .003), (0, .003)], (x * (w / 2 - .03), y * (d / 2 - .03), h), sides=16)


@model("Game box")
def game_box(m, s, w, d, h):
    """The carton a controller came in."""
    m.box("card", "#24262c", (w, d, h), soft=.0016)
    m.box("card", "#d9a53c", (w * 1.001, d * 1.002, h * .16), (0, 0, h * .06), 0)
    m.box("card", "#1a1b20", (w - .004, .0004, .0002), (0, 0, h), 0)
    m.box("tape", "#d8c9a4", (.024, d, .0002), (w * .36, 0, h), 0)
    m.text("satin", "#f1ede2", "PRO PAD", .018, (-w * .13, d * .34, h + .0003), wide=w * .5)
    m.text("satin", "#d9a53c", "WIRELESS CONTROLLER", .0055, (-w * .13, d * .20, h + .0003), wide=w * .5)
    pad_picture(m, min(.62, d * .46 / .1), (-w * .13, -d * .24, h + .0003), (0, 0, 0))
    m.text("satin", "#f1ede2", "PRO PAD", .020, (-w * .20, -d / 2 - .0004, h * .62), FRONT)
    pad_picture(m, min(.40, h * .62 / .100), (w * .24, -d / 2 - .0004, h * .56), FRONT)
    m.text("satin", "#f1ede2", "PRO PAD", .011, (w / 2 + .0004, 0, h * .60), RIGHT)


def pad_picture(m, size, at, turn):
    """The controller, printed: `size` times as big as the real one."""
    spin = Matrix.Rotation(turn[0], 4, "X")
    def layer(up):
        return Vector(at) + spin @ Vector((0, 0, up))
    def spot(colour, outline, up):
        # The outline runs in and out, so it is cut up as a fan from its middle.
        bm = bmesh.new()
        mid = bm.verts.new((sum(x for x, _ in outline) / len(outline) * size, sum(y for _, y in outline) / len(outline) * size, 0))
        edge = [bm.verts.new((x * size, y * size, 0)) for x, y in outline]
        for a, b in zip(edge, edge[1:] + edge[:1]):
            bm.faces.new((mid, a, b))
        m.add(bm, "satin", colour, layer(up), turn, smooth=False, as_drawn=True)
    disc = lambda x, y, r, n=18: [(x + a, y + b) for a, b in ring(r, 1, n)]
    spot("#8f959d", pad_outline(56), 0)
    spot("#e6e8eb", [(x * .965, .012 + (y - .012) * .965) for x, y in pad_outline(56)], .0001)
    for x, y in ((-.044, .026), (.021, 0)):
        spot("#33363c", disc(x, y, .0125), .0002)
        spot("#686d76", disc(x, y, .0078), .0003)
    for a, b in ((.0100, .0034), (.0034, .0100)):
        spot("#33363c", [(-.021 - a, -b), (-.021 + a, -b), (-.021 + a, b), (-.021 - a, b)], .0002)
    for x, y, c in ((0, -1, "#5f9e58"), (1, 0, "#b8483c"), (-1, 0, "#3d6fa8"), (0, 1, "#d1a23a")):
        spot(c, disc(.044 + x * .0098, .026 + y * .0098, .0044, 12), .0002)
    spot("#9aa0a8", disc(0, .034, .0060, 14), .0002)


def pad_outline(n, inset=0.0):
    """The outline of a controller, its grips towards the player."""
    def far(x, y):
        x = abs(x)
        def rod(ax, ay, bx, by, r):
            t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
            return math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) - r
        a, b, k = rod(0, .016, .046, .016, .034), rod(.052, .010, .063, -.038, .0165), .018
        mix = max(0, min(1, .5 + .5 * (b - a) / k))
        return b + (a - b) * mix - k * mix * (1 - mix)
    out = []
    for i in range(n):
        t, r = i * 2 * math.pi / n, 0.0
        way = math.cos(t), math.sin(t)
        while far(way[0] * r, .012 + way[1] * r) < -inset and r < .11:
            r += .0005
        out.append((way[0] * r, .012 + way[1] * r))
    return out


@model("Controller")
def controller(m, s, w, d, h):
    white, body = "#e4e5e8", .025
    edge = pad_outline(72)
    bm = bmesh.new()
    rings = []
    for part, z in ((.90, 0), (.975, .004), (1, .010), (.985, .016), (.94, .0205), (.86, .0235), (.70, body), (.40, body + .0006)):
        rings.append([bm.verts.new((x * part, .012 + (y - .012) * part, z)) for x, y in edge])
    for low, high in zip(rings, rings[1:]):
        for i in range(72):
            bm.faces.new((low[i], low[(i + 1) % 72], high[(i + 1) % 72], high[i]))
    bm.faces.new(rings[-1])
    m.add(bm, "satin", white)
    top = body + .0002
    for x in (-1, 1):                                                                                 # triggers and shoulder buttons
        m.box("satin", BLACK, (.036, .014, .015), (x * .046, .049, .006), .005, turn=(0, 0, -x * .10), steps=2)
    def stick(x, y):
        m.turned("matte", "#0f1012", [(.0135, 0), (.0125, .0012), (0, .0012)], (x, y, top), sides=24)
        m.turned("matte", BLACK, [(.0050, 0), (.0050, .005), (.0090, .0065), (.0096, .0085), (.0084, .0098), (.0060, .0086), (0, .0082)], (x, y, top), sides=24)
    stick(-.044, .026)
    stick(.021, .000)
    m.turned("satin", "#c9ccd1", [(.0125, 0), (.0118, .0010), (0, .0010)], (-.021, .000, top), sides=24)
    for size in ((.019, .0062, .003), (.0062, .019, .003)):
        m.box("satin", BLACK, size, (-.021, .000, top + .0006), .001)
    for x, y, c in ((0, -1, "#5f9e58"), (1, 0, "#b8483c"), (-1, 0, "#3d6fa8"), (0, 1, "#d1a23a")):
        spot = (.044 + x * .0098, .026 + y * .0098, top)
        m.turned("gloss", BLACK, [(.0046, 0), (.0046, .0022), (.0036, .0032), (0, .0034)], spot, sides=16)
        m.flat("satin", c, ring(.0021, 1, 10), (spot[0], spot[1], top + .0036))
    m.turned("gloss", "#f7f8fa", [(.0070, 0), (.0066, .0012), (0, .0016)], (0, .034, top), sides=20)
    for x in (-1, 1):
        m.turned("satin", COAL, [(.0030, 0), (.0028, .0011), (0, .0012)], (x * .0135, .022, top), sides=12)


@model("Headset")
def headset(m, s, w, d, h):
    """Lying on its side: the band flat on the desk, the cups on edge at its ends."""
    mid, r, cup = h * .48, w / 2, h * .48
    bow = lambda t: Vector(((r - .010) * math.cos(t), -.010 + (r + .004) * math.sin(t), mid))
    def band(material, colour, start, end, inward, thick, tall, n=20):
        """A strap bent along the bow, its edges taken off."""
        bm, rows = bmesh.new(), []
        soft = min(thick, tall) * .3
        for i in range(n + 1):
            t = start + (end - start) * i / n
            p, out = bow(t), Vector((math.cos(t), math.sin(t), 0))
            rows.append([bm.verts.new(p + out * (a - inward) + Vector((0, 0, z))) for a, z in (
                (thick / 2, soft - tall / 2), (thick / 2, tall / 2 - soft), (thick / 2 - soft, tall / 2), (soft - thick / 2, tall / 2), (-thick / 2, tall / 2 - soft),
                (-thick / 2, soft - tall / 2), (soft - thick / 2, -tall / 2), (thick / 2 - soft, -tall / 2))])
        for low, high in zip(rows, rows[1:]):
            for k in range(8):
                bm.faces.new((low[k], high[k], high[(k + 1) % 8], low[(k + 1) % 8]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
        m.add(bm, material, colour)
    band("satin", COAL, 0, math.pi, 0, .007, .026)
    band("cloth", "#5c5f68", .65, math.pi - .65, .0075, .010, .022)
    for x in (-1, 1):
        out = (0, x * math.pi / 2, 0)
        at = Vector((x * (r - .028), -.026, mid))
        m.turned("cloth", "#3a3c43", [(cup * .50, -.012), (cup * .62, -.017), (cup * .86, -.016), (cup * .96, -.008), (cup * .94, 0)], at, out, 28)
        m.turned("matte", BLACK, [(0, -.009), (cup * .55, -.009)], at, (0, -x * math.pi / 2, 0), 24)
        m.turned("satin", "#202226", [(cup * .92, 0), (cup, .003), (cup, .013), (cup * .90, .019), (cup * .62, .021), (0, .021)], at, out, 32)
        m.turned("gloss", "#8d6fd1", [(cup * .60, .0214), (cup * .56, .0220), (cup * .50, .0220), (cup * .46, .0214)], at, out, 28)
        m.box("alloy", "#8a8f98", (.006, .030, .010), (x * (r - .011), -.010, mid - .005), .002)
    a = Vector((-(r - .016), -.040, mid - .010))                                                      # the microphone
    b, c = a + Vector((.014, -.022, -.006)), a + Vector((.044, -.026, -.010))
    m.rod("satin", BLACK, a, b, .0022, 8)
    m.rod("satin", BLACK, b, c, .0022, 8)
    m.pebble("matte", "#0e0f11", (.016, .010, .010), c - Vector((0, 0, .005)))


# What stands along the hard edges of the gaming desk: things that live on one, each filling the space a car can hit.
def power_strip(m, w, d, h):
    m.box("satin", "#dcdcd8", (w, d, h), soft=.004, steps=2, corner=.008)
    for i in range(3):
        x = -w * .27 + i * .040
        m.turned("satin", "#c6c7c4", [(.0180, 0), (.0172, .0010), (.0162, .0002)], (x, 0, h), sides=24)
        m.turned("matte", "#8b8d8c", [(0, .0003), (.0162, .0003)], (x, 0, h), sides=24)
        for y in (-1, 1):
            m.flat("matte", "#0d0d0e", ring(.0024, 1, 10), (x, y * .0070, h + .0005))
            m.box("steel", "#c9ccd0", (.005, .0030, .0010), (x, y * .0148, h), 0)
    m.box("matte", "#1b1c1f", (.018, .026, .0012), (w * .40, 0, h), .0004)
    m.box("gloss", "#b3352a", (.013, .021, .0032), (w * .40, 0, h + .0004), .0010, turn=(.06, 0, 0))
    m.rod("matte", "#dcdcd8", (-w / 2 - .010, 0, h * .4), (-w / 2 + .002, 0, h * .4), .0045, 10)


def battery_charger(m, w, d, h):
    m.box("satin", "#1f2125", (w, d, h * .72), soft=.004, steps=2, corner=.006)
    m.box("satin", "#1f2125", (w, d * .20, h), (0, d * .40, 0), .003, steps=2)
    r = .0072
    for i in range(6):
        x = -w * .40 + i * w * .16
        m.box("matte", "#0b0c0e", (.0165, d * .74, .0003), (x, -d * .08, h * .72), 0)
        ends = Vector((x, -d * .42, h * .72 + r * .75)), Vector((x, d * .24, h * .72 + r * .75))
        cut = ends[0].lerp(ends[1], .74)
        way = (ends[1] - ends[0]).to_track_quat("Z", "Y").to_euler()
        long, part = (ends[1] - ends[0]).length, (cut - ends[0]).length
        m.turned("satin", "#e7e8ea", [(0, 0), (r, 0), (r, part)], ends[0], way, 10)
        m.turned("satin", "#3d7f57", [(r, part), (r, long - .0008), (r * .4, long)], ends[0], way, 10)
        m.turned("steel", "#d6d9dd", [(r * .4, long), (r * .4, long + .0022), (0, long + .0022)], ends[0], way, 8)
        m.box("gloss", "#62d17a" if i != 4 else "#d8543f", (.0030, .0030, .0004), (x, d * .40, h), 0)


def travel_speaker(m, w, d, h):
    m.box("cloth", "#3c4148", (w - .012, d, h), soft=.016, steps=4)
    for x in (-1, 1):
        m.box("matte", BLACK, (.010, d * .94, h * .94), (x * (w / 2 - .005), 0, h * .03), .008, steps=2)
        m.turned("alloy", "#9aa0a8", [(h * .28, 0), (h * .25, .0010), (0, .0010)], (x * w / 2, 0, h * .5), (0, x * math.pi / 2, 0), 22)
    for i, size in enumerate((.010, .014, .010)):                                                     # minus, play, plus
        x = (i - 1) * .024
        m.box("matte", "#c3c7cd", (size * .7, .0016, .0005), (x, 0, h), 0)
        if i == 2:
            m.box("matte", "#c3c7cd", (.0016, size * .7, .0005), (x, 0, h), 0)
    for y in (-1, 1):
        m.box("satin", "#cfd2d6", (.026, .0008, .009), (0, y * d / 2, h * .42), .0002)


def handheld_dock(m, w, d, h):
    """A handheld console standing in its dock."""
    m.box("satin", "#1c1d21", (w * .72, d, h * .74), soft=.004, steps=2)
    m.box("matte", "#08090a", (w * .66, .017, .0003), (0, 0, h * .74), 0)
    m.box("satin", "#2a2c31", (w * .68, .013, h - .008), (0, 0, .008), .003, steps=2)
    for x, c in ((-1, "#566f86"), (1, "#a5523f")):
        m.box("satin", c, (w * .16, .016, h * .97), (x * w * .42, 0, h * .03), .006, steps=3)
        for y in (-1, 1):
            m.turned("matte", BLACK, [(.0062, 0), (.0062, .003), (.005, .004), (0, .0036)], (x * w * .42, y * .008, h * (.70 if x < 0 else .50)), (-y * math.pi / 2, 0, 0), 16)
            for bx, bz in ((0, .010), (0, -.010), (.006, 0), (-.006, 0)):
                spot = (x * w * .42 + bx, y * .0082, h * (.34 if x < 0 else .78) + bz * .6)
                m.turned("satin", BLACK, [(.0020, 0), (.0020, .001), (0, .001)], spot, (-y * math.pi / 2, 0, 0), 8)
    for y, turn in ((-1, FRONT), (1, (math.pi / 2, 0, math.pi))):
        m.text("satin", "#6d727a", "HANDHELD", .006, (0, y * (d / 2 + .0002), h * .36), turn)
    for i in range(9):
        m.box("matte", "#0a0b0c", (.0030, .0070, .0002), ((i - 4) * .009, d * .33, h * .74), 0)


def card_tray(m, w, d, h):
    """An open box of trading cards on edge, with dividers."""
    side = .0028
    for y in (-1, 1):
        m.box("board", kraft("#8d8f94"), (w, side, h * .72), (0, y * (d / 2 - side / 2), 0), .0006)
    for x in (-1, 1):
        m.box("board", kraft("#8d8f94"), (side, d, h * .72), (x * (w / 2 - side / 2), 0, 0), .0006)
    m.box("board", kraft("#6f7176"), (w - side, d - side, .003), soft=0)
    x, i = -w / 2 + .006, 0
    while x < w / 2 - .010:
        thick = m.random.uniform(.009, .017)
        thick = min(thick, w / 2 - .005 - x)
        m.box("pages", ("#e9e5db", "#d9d6cf", "#efece4")[i % 3], (thick - .001, d - .009, h * .90 - .003 * (i % 2)), (x + thick / 2, 0, .003), .0004)
        if i % 2:
            m.box("card", ("#4d6076", "#8a4a3e", "#5b6b52")[i // 2 % 3], (.0010, d - .009, h - .002), (x + thick, 0, .002), 0)
        x, i = x + thick, i + 1


def power_bank(m, w, d, h):
    m.box("matte", "#2a2c31", (w, d, h), soft=.006, steps=2, corner=.010)
    for i in range(4):
        m.box("gloss", "#cfe6ff" if i < 3 else "#50545b", (.0042, .0016, .0003), (w * .28 + i * .0070, d * .20, h), 0)
    m.text("satin", "#8d929a", "20000 mAh", .0062, (-w * .20, 0, h + .0002))
    for x in (-1, 1):
        m.box("matte", "#08090a", (.0004, .012, .005), (x * w / 2, d * .16, h * .45), 0)
        m.box("alloy", "#8d929a", (.0004, .009, .0034), (x * w / 2, -d * .18, h * .47), 0)


def guide_books(m, w, d, h):
    book(m, "#33363d", w, d, h * .54, spine=-1)
    book(m, "#7a3b32", w * .95, d * .95, h * .46, h * .54, spine=1)


def puzzle_cube(m, w, d, h):
    size = min(d, h) * .985
    m.box("satin", "#111214", (size, size, size), soft=.002, steps=2)
    faces = ("#d8d9d6", "#a83a30", "#33629a", "#c9a437", "#3d7d52", "#c26c33")
    cell = size / 3
    for i in range(27):
        a, b, side = (i % 3 - 1) * cell, (i // 3 % 3 - 1) * cell, i // 9
        at, turn = (((a, b, size + .0003), (0, 0, 0)), ((a, -size / 2 - .0003, size / 2 + b), FRONT), ((size / 2 + .0003, a, size / 2 + b), RIGHT))[side]
        k = cell * .43
        m.flat("satin", faces[m.random.randrange(6)], ((-k, -k), (k, -k), (k, k), (-k, k)), at, turn)


def earbuds(m, w, d, h):
    """An open case with both earbuds in it, its lid standing up behind them."""
    m.box("gloss", "#e4e5e8", (w, d * .80, h * .60), (0, -d * .10, 0), soft=.005, steps=2, corner=.014)
    m.box("matte", "#3a3c42", (w * .84, d * .60, .0002), (0, -d * .10, h * .60), 0, corner=.010)
    m.box("gloss", "#e4e5e8", (w, d * .20, h * .96), (0, d * .39, h * .04), soft=.004, steps=2, corner=.004)
    m.box("matte", "#3a3c42", (w * .84, .0004, h * .30), (0, d * .29, h * .62), 0)
    for x in (-1, 1):
        m.pebble("gloss", "#f3f4f6", (.017, .015, .011), (x * w * .20, -d * .14, h * .58), cuts=3)
        m.pebble("matte", "#55585f", (.0085, .0085, .007), (x * w * .20, -d * .32, h * .58), cuts=1)
    m.box("gloss", "#7be08f", (.0035, .0004, .0025), (0, -d * .5 - .0002, h * .34), 0)


def usb_hub(m, w, d, h):
    m.box("alloy", "#3f434b", (w, d, h), soft=.004, steps=2, corner=.007)
    for i in range(3):
        y = (i - 1) * d * .27
        m.box("alloy", "#b9bdc4", (.0165, .0075, .0008), (-w * .10, y, h), 0)
        m.box("matte", "#1b57a8", (.0130, .0044, .0002), (-w * .10, y, h + .0008), 0)
        m.box("gloss", "#8fd0ff", (.0022, .0022, .0004), (w * .24, y, h), 0)


def mint_tin(m, w, d, h):
    """Two tins of mints, one on the other."""
    for i, c in enumerate(("#8f979f", "#2f5a4c")):
        m.box("steel" if not i else "satin", c, (w, d, h * .46), (0, 0, i * h * .5), .0025, steps=2, corner=.009)
        m.box("steel", "#c3c8ce", (w + .0010, d + .0010, h * .06), (0, 0, i * h * .5 + h * .30), .0008, corner=.009)
    m.text("satin", "#e9e6da", "MINT", .010, (0, 0, h * .96 + .0003))


def succulent(m, w, d, h):
    r = d / 2
    m.turned("gloss", "#d9d4c9", [(0, 0), (r * .72, 0), (r * .80, .003), (r * .98, h * .50), (r, h * .56), (r * .90, h * .56), (r * .88, h * .50), (0, h * .50)], sides=28)
    m.turned("matte", "#3b2d22", [(0, h * .505), (r * .88, h * .505)], sides=28)
    for row, (n, lean, long) in enumerate(((9, 1.10, .024), (7, .75, .022), (5, .35, .020))):
        for i in range(n):
            a = i * 2 * math.pi / n + row * .4
            m.pebble("satin", toned("#6f9a78", .85 + .12 * row, .1), (.0095, .0045, long), (.004 * math.cos(a), .004 * math.sin(a), h * .50 + .004 * row),
                     turn=(lean, 0, a + math.pi / 2), cuts=1)


def glasses_case(m, w, d, h):
    m.box("cloth", "#5a4638", (w, d, h), soft=.014, steps=3, corner=.016)
    m.box("satin", "#2b211a", (w * 1.001, d * 1.002, .0012), (0, 0, h * .56), 0, corner=.016)
    m.box("alloy", "#c2a15c", (.016, .0010, .007), (0, -d / 2, h * .50), .0003)
    m.text("satin", "#c2a15c", "LUMEN", .006, (0, 0, h + .0002))


def drive_case(m, w, d, h):
    """An external drive in a finned metal case."""
    m.box("alloy", "#a9aeb6", (w, d, h * .84), soft=.003, steps=2, corner=.006)
    for i in range(5):
        m.box("alloy", "#a9aeb6", (w * .92, d * .11, h * .17), (0, (i - 2) * d * .18, h * .83), .0022, steps=2)
    for y in (-1, 1):
        m.box("gloss", "#7cc4ff", (.010, .0004, .0020), (w * .38, y * d / 2, h * .42), 0)
    m.text("satin", "#3a3d43", "4 TB", .010, (-w * .30, -d / 2 - .0003, h * .42), FRONT)


def screwdriver_kit(m, w, d, h):
    """A precision screwdriver, its bits in two rows."""
    m.box("satin", "#22252a", (w, d, h * .72), soft=.003, steps=2, corner=.005)
    m.box("matte", "#c2562f", (w - .008, d - .008, .0003), (0, 0, h * .72), 0, corner=.004)
    for row in range(2):
        for i in range(12):
            m.turned("steel", "#c5c9cf", [(.0030, 0), (.0030, h * .16), (.0014, h * .18), (.0010, h * .27), (0, h * .28)], (-w * .43 + i * w * .078, d * (.32 - row * .24), h * .72), sides=6)
    y, z = -d * .28, h * .72 + .0052
    m.rod("alloy", "#3b3f47", (-w * .42, y, z), (w * .20, y, z), .0052, 12)
    m.rod("satin", "#c2562f", (-w * .30, y, z), (-w * .26, y, z), .0055, 12)
    m.rod("steel", "#d3d7dc", (w * .20, y, z), (w * .42, y, z), .0020, 8)


def network_switch(m, w, d, h):
    m.box("satin", "#2f4152", (w, d, h), soft=.003, steps=2)
    for y, turn in ((-1, FRONT), (1, (math.pi / 2, 0, math.pi))):
        m.box("matte", "#14181d", (w - .010, .0006, h * .66), (0, y * d / 2, h * .16), 0)
        for i in range(5):
            m.box("alloy", "#b9bdc4", (.0170, .0006, .0150), ((i - 2) * .0265, y * (d / 2 + .0004), h * .22), 0)
            m.box("matte", "#050506", (.0135, .0006, .0110), ((i - 2) * .0265, y * (d / 2 + .0007), h * .25), 0)
            m.box("gloss", "#7de08c" if i != 3 else "#e3b04a", (.0030, .0006, .0016), ((i - 2) * .0265, y * (d / 2 + .0004), h * .66), 0)
    for i in range(12):
        m.box("matte", "#121a22", (.0030, d * .60, .0002), (w * .06 + i * .0055, 0, h), 0)
    m.text("satin", "#c9d3dc", "LINK 5", .010, (-w * .27, 0, h + .0002))


def steel_bottle(m, w, d, h):
    """A flask lying on its side against a pair of rubber feet."""
    r = min(d, h) / 2
    m.turned("satin", "#3d6b66", [(0, 0), (r * .90, 0), (r, .004), (r, w * .70), (r * .74, w * .80), (r * .70, w * .82)], (-w / 2, 0, r), (0, math.pi / 2, 0), 28)
    m.turned("steel", "#d0d4d9", [(r * .72, w * .81), (r * .72, w * .84)], (-w / 2, 0, r), (0, math.pi / 2, 0), 28)
    m.turned("matte", "#1b1c1f", [(r * .80, w * .84), (r * .82, w * .97), (r * .74, w), (0, w)], (-w / 2, 0, r), (0, math.pi / 2, 0), 28)
    m.box("matte", "#1b1c1f", (w * .60, d * .86, r * .34), (-w * .06, 0, 0), .002)


def alarm_clock(m, w, d, h):
    m.box("walnut", "#d6cbc2", (w, d, h), soft=.004, steps=3)
    for y, turn in ((-1, FRONT), (1, (math.pi / 2, 0, math.pi))):
        m.box("glass", "#07080a", (w - .014, .0008, h - .016), (0, y * d / 2, .008), 0)
        m.text("gloss", "#ffdf9a", "10:42", h * .44, (0, y * (d / 2 + .0008), h * .5), turn, wide=w * .74)
    m.box("matte", "#1d1a18", (w * .56, d * .34, .0016), (0, 0, h - .0004), .0005)
    for i in range(3):
        m.box("satin", "#8f8a84", (.010, .006, .0006), ((i - 1) * .024, 0, h + .0012), 0)


def snack_carton(m, w, d, h):
    """An open carton of cereal bars, a few already gone."""
    side = .0012
    for y, tall in ((-1, h * .66), (1, h)):
        m.box("card", "#c98a3a", (w, side, tall), (0, y * (d / 2 - side / 2), 0), 0)
    for x in (-1, 1):
        m.box("card", "#b87a2f", (side, d, h * .78), (x * (w / 2 - side / 2), 0, 0), 0)
    m.box("card", "#8a5a22", (w - side, d - side, .002), soft=0)
    for i in range(8):
        if i in (5, 6):
            continue
        m.box("satin", ("#e8e2d4", "#6b3f2a")[i % 2], (w * .098, d * .86, h * .80), (-w * .42 + i * w * .118, 0, .002), .003, turn=(0, .05 if i == 4 else 0, 0), steps=2)
    m.text("satin", "#fbf4e2", "OAT & HONEY", .014, (0, -d / 2 - .0003, h * .36), FRONT, wide=w * .86)


def cartridges(m, w, d, h):
    """Old game cartridges standing in a rack."""
    m.box("satin", "#1f2024", (w, d, h * .30), soft=.003, steps=2)
    labels = ("#a8453a", "#d9b45a", "#3f6d8c", "#efe9da", "#54785a", "#7b5a86", "#c9743c")
    for i, c in enumerate(labels):
        x = (i - 3) * w * .136
        m.box("satin", "#8f9196" if i != 3 else "#3a3c42", (.0145, d * .90, h * .92), (x, 0, h * (.08 if i % 3 else .05)), .0015)
        m.box("card", c, (.0100, d * .74, .0003), (x, 0, h * (1.0 if i % 3 else .97)), 0)
        m.box("card", c, (.0100, .0003, h * .46), (x, -d * .45 - .0002, h * .42), 0)


def camera(m, w, d, h):
    """A compact camera facing the road."""
    deep = d * .60
    m.box("satin", "#1d1e21", (w, deep, h * .80), (0, d * .20, 0), .006, steps=2, corner=.010)
    m.box("alloy", "#b9bcc1", (w * .985, deep * .97, h * .16), (0, d * .20, h * .66), .003, steps=2, corner=.010)
    m.box("alloy", "#b9bcc1", (w * .26, deep * .80, h * .20), (0, d * .20, h * .78), .005, steps=2)
    m.box("satin", "#26282c", (w * .13, deep * .34, .0030), (0, d * .22, h * .97), .0006)
    m.turned("alloy", "#8b8f96", [(.0085, 0), (.0085, .007), (.0075, .008), (0, .008)], (w * .28, d * .20, h * .81), sides=20)
    m.turned("steel", "#d9dce0", [(.0050, 0), (.0050, .006), (0, .0066)], (w * .40, d * .16, h * .81), sides=16)
    m.turned("matte", "#1a1b1e", [(.0070, 0), (.0070, .005), (0, .005)], (-w * .32, d * .20, h * .81), sides=16)
    front, z = d * .20 - deep / 2, h * .40
    m.turned("satin", "#17181b", [(h * .37, 0), (h * .37, d * .22), (h * .34, d * .24), (h * .34, d * .38), (h * .28, d * .395), (h * .25, d * .33)], (0, front, z), FRONT, 32)
    m.turned("glass", "#141026", [(h * .26, d * .33), (h * .14, d * .35), (0, d * .355)], (0, front, z), FRONT, 28)
    m.box("cloth", "#3a2e27", (.004, d * .30, h * .10), (w / 2, d * .20, h * .62), .001)


def espresso_cup(m, w, d, h):
    r = d / 2
    m.turned("gloss", "#e9e3d6", [(0, 0), (r * .60, 0), (r, .0045), (r * .98, .0058), (r * .55, .0030), (0, .0030)], sides=28)
    k = r * .74
    m.turned("gloss", "#2e4a5c", [(k * .60, .003), (k * .86, h * .30), (k, h - .001), (k * .97, h), (k * .90, h - .001), (k * .86, h * .80)], sides=28)
    m.turned("liquid", "#38200f", [(0, h * .82), (k * .88, h * .82)], sides=28)
    for a, b in (((k, h * .82), (k + .008, h * .74)), ((k + .008, h * .74), (k + .007, h * .48)), ((k + .007, h * .48), (k * .9, h * .40))):
        m.rod("gloss", "#2e4a5c", (a[0], 0, a[1]), (b[0], 0, b[1]), .0022, 8, .0001)


def action_camera(m, w, d, h):
    m.box("matte", "#3b3f45", (w, d * .72, h), (0, d * .08, 0), .005, steps=2)
    m.box("satin", "#15161a", (w * .44, d * .20, h * .52), (w * .20, -d * .30, h * .40), .004, steps=2)
    m.turned("glass", "#0a0c16", [(h * .19, 0), (h * .17, .002), (0, .0024)], (w * .20, -d * .40, h * .66), FRONT, 20)
    m.box("glass", "#0b0d12", (w * .34, .0006, h * .42), (-w * .22, -d * .28, h * .44), 0)
    m.box("satin", "#b3352a", (.013, .007, .0010), (-w * .20, d * .08, h), .0004)
    m.box("satin", "#b9bdc4", (w * .30, .0014, .0002), (w * .16, d * .08, h), 0)


def deck_box(m, w, d, h):
    """A flip-top box for a deck of cards."""
    m.box("cloth", "#6a2f33", (w, d, h * .60), soft=.002, steps=2)
    m.box("cloth", "#7a383c", (w + .0010, d + .0010, h * .42), (0, 0, h * .58), .003, steps=2)
    m.flat("satin", "#d4b468", ((0, .013), (-.010, 0), (0, -.013), (.010, 0)), (0, 0, h + .0002))
    m.box("alloy", "#c9a95e", (.010, .0008, .008), (0, -d / 2 - .0004, h * .52), .0002)


# One for every place along the road, by how high it stands there, so that nothing is seen twice.
LONG = {40: [power_strip, power_bank, glasses_case, drive_case], 48: [battery_charger, screwdriver_kit], 55: [travel_speaker, card_tray, network_switch, steel_bottle],
        70: [handheld_dock, camera, alarm_clock, guide_books, cartridges, snack_carton]}
SHORT = {40: [earbuds, usb_hub], 48: [puzzle_cube, action_camera, espresso_cup], 55: [mint_tin, deck_box], 70: [succulent]}


def gaming_block(m, w, d, h):
    choice = (LONG if w > .12 else SHORT)[min(LONG, key=lambda k: abs(k - h * 1000))]
    choice.pop(0)(m, w, d, h)                                # runs out, and stops the build, if the layout gains one: model another


# ------------------------------------------------------------------ the shredder
@model("Shredder")
def shredder(m, s, w, d, h):
    """A bin with a cutting head on it. The sheet in its slot, its light and the strips of paper are drawn by the game (office-render.ts)."""
    split, face = h * .68, -d / 2
    m.box("plastic", "#3a3d44", (w * .95, d * .94, split - .006), (0, 0, .006), .006, steps=2, corner=.014)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("matte", BLACK, [(.010, 0), (.010, .008), (0, .008)], (x * w * .38, y * d * .36, 0), sides=14)
    # The window in the bin: the game draws the strips behind it, too thin to hold baked light, and those on the floor.
    at = -d * .47
    m.box("matte", "#0d0e10", (w * .66, .0010, split * .62), (0, at, split * .16), 0)
    for x in (-1, 1):
        m.box("satin", "#24262b", (.007, .005, split * .66), (x * w * .335, at - .0015, split * .14), .0015)
    for z in (.14, .78):
        m.box("satin", "#24262b", (w * .69, .005, .007), (0, at - .0015, split * z), .0015)
    m.box("satin", "#1c1e22", (w * .30, .008, .014), (0, at - .002, split * .87), .004, steps=2)                    # the handle it pulls out by
    # The head, wider than the bin, with its top falling away to the front.
    m.box("satin", "#1f2125", (w * .97, d * .96, .008), (0, 0, split - .003), .001)
    m.box("satin", "#c3c6ca", (w, d, h - split - .005), (0, 0, split + .005), .010, steps=4, corner=.016)
    m.box("satin", "#2a2c31", (w * .86, d * .66, .0012), (0, 0, h - .0008), .0004, corner=.008)
    m.box("satin", "#2a2c31", (w * .80, .0012, .030), (0, face, split + .030), .0004)
    m.text("satin", "#d5d8dc", "SHREDMASTER 8", .0085, (-w * .14, face - .0010, split + .045), FRONT)
    for i in range(3):                                                                                              # forward, off, reverse
        m.box("satin", "#4c5058" if i != 1 else "#a83a30", (.015, .003, .012), (w * (.20 + .085 * i), face - .0010, split + .039), .001)
    # What not to put in it: a row of small warning signs on the top.
    for i in range(2):
        x, y = -w * .34 + i * .028, -d * .24
        m.flat("satin", "#d9b23c", ((x - .0110, y - .008), (x + .0110, y - .008), (x, y + .0110)), (0, 0, h + .0007))
        m.box("satin", "#1b1c1f", (.0024, .0080, .0002), (x, y - .0010, h + .0007), 0)
    m.text("satin", "#b9bdc4", "MAX 8 SHEETS", .0065, (w * .20, -d * .24, h + .0007))


@model("Shredder slot")
def shredder_slot(m, s, w, d, h):
    """A long throat with steel cutters just inside it."""
    m.box("satin", "#4a4e56", (w + .010, d + .012, h * .7), (0, 0, 0), .0012, steps=2, corner=.004)
    m.box("matte", "#050506", (w, d * .72, .0002), (0, 0, h * .7), 0)
    n = 38
    for i in range(n):
        m.box("steel", "#aeb3ba", (w / n * .45, d * .24, .0006), (-w / 2 + (i + .5) * w / n, (.19 if i % 2 else -.19) * d, h * .7), 0)


# ------------------------------------------------------------------ what stands on the floor, the storage chest and the cabinet
LYING = (0, math.pi / 2, 0)                                                # turns something round to lie along its width


def crumple(m, r, at, colour="#f4f2ea", fine=3):
    """A sheet screwed up into a ball: flat facets of every size between sharp ridges and deep folds. The folds are planes
    cut through the ball at random; each pushes one side out and leaves a crease."""
    pick = m.random
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=fine, radius=1)
    way = lambda: Vector((pick.gauss(0, 1), pick.gauss(0, 1), pick.gauss(0, 1))).normalized()
    # Facets: the ball is trimmed by many planes, so that it is made of flats that meet in ridges.
    flats = [(way(), pick.uniform(.74, .97)) for _ in range(30)]
    folds = [(way(), pick.uniform(-.55, .55), pick.uniform(.08, .22), pick.uniform(.05, .14)) for _ in range(9)]
    layer = bm.verts.layers.float.new("Deep")
    for v in bm.verts:
        n = v.co.normalized()
        far = min([1.02] + [d / n.dot(p) for p, d in flats if n.dot(p) > .25])
        cut = 0
        for p, d, reach, down in folds:
            x = n.dot(p) - d + .10 * math.sin(7 * n.dot(p.orthogonal()) + d * 9)
            if abs(x) < reach:
                cut = max(cut, down * (1 - abs(x) / reach) ** .7)
        v[layer] = cut
        v.co = n * (far - cut) * r
    bmesh.ops.dissolve_limit(bm, angle_limit=.16, verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    obj = m.add(bm, "matte", colour, at, smooth=False)
    base, held = linear(colour), obj.data.attributes["Deep"].data
    tint = obj.data.color_attributes["Tint"].data
    for loop in obj.data.loops:                            # the folds are in their own shade
        shade = 1 - 3.6 * min(.17, held[loop.vertex_index].value)
        tint[loop.index].color = (*(c * shade for c in base), 1)
    obj.data.attributes.remove(obj.data.attributes["Deep"])
    return obj


def curved(points, steps=4):
    """A smooth line through some points."""
    out, n = [], len(points)
    for i in range(n - 1):
        a, b, c, e = points[max(0, i - 1)], points[i], points[i + 1], points[min(n - 1, i + 2)]
        for k in range(steps):
            t = k / steps
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    return [*out, points[-1]]


def leaf(m, colour, foot, aim, lean, long, wide, droop=.6, n=5, material="satin"):
    """A blade from its foot: it sets off `lean` radians from upright and bends over by `droop`. Both its sides are seen."""
    for face in (1, -1):
        bm, p, rows = bmesh.new(), Vector(foot), []
        out, side = Vector((math.cos(aim), math.sin(aim), 0)), Vector((-math.sin(aim), math.cos(aim), 0))
        for k in range(n + 1):
            t = k / n
            half = wide / 2 * (math.sin(math.pi * min(1, .12 + .88 * t) ** .8) if k < n else .02)
            rows.append((bm.verts.new(p + side * half), bm.verts.new(p - side * half)))
            a = lean + droop * t
            p = p + (out * math.sin(a) + Vector((0, 0, math.cos(a)))) * long / n
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[0], a[1], b[1], b[0]) if face > 0 else (b[0], b[1], a[1], a[0]))
        m.add(bm, material, colour, as_drawn=True)


def stitched(m, colour, a, b, radius=.0012):
    m.rod("cloth", colour, a, b, radius, 6, .0001)


@model("Storage box")
def chest(m, s, w, d, h):
    """A painted chest: the road crosses its lid."""
    paint, dark = "#66756a", "#46524a"
    m.box("painted", paint, (w - .02, d - .02, h - .030), (0, 0, 0), .003)
    n = 7
    for i in range(n):                                                     # each board of the lid is its own piece, edges eased
        m.box("painted", toned(paint, 1.12 + .05 * math.sin(i * 2.3)), (w, d / n - .0014, .030), (0, ((i + .5) / n - .5) * d, h - .030), .0022, steps=2)
    m.box("satin", dark, (w - .006, d - .006, .020), (0, 0, h - .028), 0)
    for i in range(1, n):                                                  # the gaps between its boards
        m.box("matte", dark, (.0004, .003, h - .06), (w / 2 - .0098, (i / n - .5) * d, .02), 0)
        m.box("matte", dark, (.003, .0004, h - .06), ((i / n - .5) * w, -d / 2 + .0098, .02), 0)
    for x in (-1, 1):
        m.box("satin", "#3a3d3b", (.045, .003, .045), (x * (w / 2 - .034), -d / 2 + .0095, 0), .001)
        m.box("satin", "#3a3d3b", (.045, .003, .045), (x * (w / 2 - .034), -d / 2 + .0095, h - .078), .001)
    m.box("alloy", "#a58a52", (.070, .006, .055), (0, -d / 2 + .006, h - .070), .002)
    m.turned("alloy", "#a58a52", [(.013, 0), (.013, .004), (0, .005)], (0, -d / 2 + .003, h - .050), FRONT, 18)
    for a, b in (((-.07, 0), (-.05, -.035)), ((-.05, -.035), (.05, -.035)), ((.05, -.035), (.07, 0))):    # a rope handle at the end
        m.rod("cloth", "#cdbb96", (w / 2 + .004, a[0], h * .62 + a[1]), (w / 2 + .010, b[0], h * .62 + b[1]), .008, 8)


@model("Magazines")
def magazines(m, s, w, d, h):
    inks = ("#b2473a", "#2f4a5e", "#d8cdb8", "#517061", "#c99a45", "#e8e4da", "#3b3338", "#7f9aa8")
    n = 9
    for i in range(n):
        dx, dy, tall = m.random.uniform(-.006, .006), m.random.uniform(-.006, .006), h / n
        m.box("pages", "#efeae0", (w - .016, d - .016, tall - .0010), (dx, dy, i * tall), 0)
        m.box("gloss", inks[i % 8], (w - .014, d - .014, .0010), (dx, dy, (i + 1) * tall - .0010), 0)
        m.box("gloss", inks[i % 8], (w - .014, .0008, tall), (dx, dy - d / 2 + .007, i * tall), 0)
    m.at = m.at @ Matrix.Translation((dx, dy, 0))                          # the cover on top
    m.box("satin", "#d9b98a", (w * .86, d * .52, .0002), (0, -d * .14, h), 0)
    m.flat("satin", "#8f5a3c", [(x * w * .30, y * d * .16 - d * .20) for x, y in ((-1.3, -1), (1.3, -1), (.9, .3), (.3, 1), (-.2, .2), (-.7, .7))], (0, 0, h + .0003))
    m.text("satin", "#f3efe6", "INTERIOR", .030, (0, d * .33, h + .0003), wide=w * .82)
    m.text("satin", "#f3efe6", "42 IDEAS FOR A SMALLER DESK", .007, (0, d * .19, h + .0003), wide=w * .8)


@model("Candle")
def candle(m, s, w, d, h):
    r = w / 2
    m.turned("glass", "#6b4a34", [(0, 0), (r * .94, 0), (r, .005), (r, h - .001), (r - .001, h), (r - .004, h - .001), (r - .004, h * .74)], sides=36)
    m.turned("satin", "#eee4cd", [(r - .004, h * .74), (r * .5, h * .725), (0, h * .73)], sides=36)
    m.rod("matte", "#1d1a18", (0, 0, h * .72), (.002, .001, h * .86), .0012, 6)
    m.box("pages", "#efe8d8", (.052, .0006, .040), (0, -r - .0008, h * .24), 0)
    m.text("satin", "#4a3a2c", "CEDAR", .009, (0, -r - .0014, h * .48), FRONT)


@model("Plant pot")
def plant_pot(m, s, w, d, h):
    m.box("matte", "#a9684a", (w * .92, d * .92, h * .80), soft=.008, steps=2, corner=.02)
    m.box("matte", "#b3704f", (w, d, h * .24), (0, 0, h * .76), .006, steps=2, corner=.024)
    m.box("matte", "#33261d", (w * .88, d * .88, .0006), (0, 0, h), 0, corner=.018)
    soil(m, w * .42, h + .0004)
    for i in range(22):                                                    # a rubber plant: broad leaves off a few stems
        turn, up = i * 2.4, i / 21
        foot = Vector((.028 * math.cos(turn), .028 * math.sin(turn), h + .02 + .26 * up))
        m.rod("satin", "#5c6b3e", (foot.x * .4, foot.y * .4, h - .005 + .22 * up), foot, .0035, 6)
        blade(m, toned("#48704c", .78 + .34 * m.random.random(), .1), foot, turn, .95 - .60 * up, .20 - .05 * up, .085 - .02 * up, .75)
    m.rod("matte", "#6b5a44", (0, 0, h - .01), (.004, 0, h + .28), .007, 8)


def soil(m, r, z):
    """Crumbs of compost, and a few pale grains in it."""
    for i in range(46):
        a, far, size = m.random.uniform(0, 6.28), r * m.random.uniform(.05, .95) ** .5, m.random.uniform(.0025, .0062)
        m.pebble("matte", "#d8d2c4" if i % 11 == 0 else ("#3f2f24", "#2c2019", "#4b392b")[i % 3], (size, size * .8, size * .7), (far * math.cos(a), far * math.sin(a), z - size * .2), cuts=1)


def blade(m, colour, foot, aim, lean, long, wide, droop=.6, n=8, material="satin"):
    """A leaf with a paler rib down its middle, folded a little along it, its edge gently waved."""
    out, side = Vector((math.cos(aim), math.sin(aim), 0)), Vector((-math.sin(aim), math.cos(aim), 0))
    for face in (1, -1):
        bm, rib, rows, p = bmesh.new(), bmesh.new(), [], Vector(foot)
        spine = []
        for k in range(n + 1):
            t = k / n
            half = wide / 2 * (math.sin(math.pi * min(1, .06 + .94 * t) ** .72) if k < n else .02)
            a = lean + droop * t
            ahead = out * math.sin(a) + Vector((0, 0, math.cos(a)))
            up = side.cross(ahead) * -1
            up = up if up.z > 0 else -up
            wave = .05 * wide * math.sin(5 * t + aim)
            rows.append([bm.verts.new(p + side * half * e + up * (abs(e) * half * .30 + wave * e)) for e in (-1, -.5, 0, .5, 1)])
            spine.append((p + up * .0006, max(.0004, .0014 * (1 - t))))
            p = p + ahead * long / n
        for a, b in zip(rows, rows[1:]):
            for j in range(4):
                q = (a[j], a[j + 1], b[j + 1], b[j])
                bm.faces.new(q[::-1] if face > 0 else q)
        m.add(bm, material, colour, as_drawn=True)
        if face > 0:
            line = [[rib.verts.new(c + side * e * r) for e in (-1, 1)] for c, r in spine]
            for a, b in zip(line, line[1:]):
                rib.faces.new((a[1], a[0], b[0], b[1]))
            m.add(rib, material, toned(colour, 1.45, .15), as_drawn=True)


@model("Desk plant")
def desk_plant(m, s, w, d, h):
    r = w / 2
    m.turned("gloss", "#e2ddd1", [(0, 0), (r * .82, 0), (r * .98, h * .42), (r, h * .46), (r * .92, h * .46), (r * .90, h * .40)], sides=48)
    m.turned("matte", "#3b2d22", [(0, h * .41), (r * .91, h * .41)], sides=32)
    soil(m, r * .86, h * .41)
    for i in range(17):                                                    # a snake plant
        turn, out = i * 2.4, (i / 17) ** .5
        foot = (r * .55 * out * math.cos(turn), r * .55 * out * math.sin(turn), h * .40)
        blade(m, ("#4f7350", "#6d8a58", "#3f6248", "#5c7f55")[i % 4], foot, turn + m.random.uniform(-.4, .4), .12 + .42 * out, h * m.random.uniform(.55, .95), .022, .10 + .5 * out)


@model("Trainers")
def trainer(m, s, w, d, h):
    """One running shoe, its toe to the right: a rubber sole, a knitted upper open at the ankle, a tongue and laces."""
    def along(t, table):
        for (a, x), (b, y) in zip(table, table[1:]):
            if t <= b:
                u = (t - a) / (b - a)
                return x + (y - x) * u * u * (3 - 2 * u)
        return table[-1][1]
    plan = lambda t: along(t, ((0, .30), (.02, .50), (.07, .68), (.16, .76), (.38, .70), (.55, .80), (.72, .98), (.82, .97), (.91, .78), (.965, .52), (.99, .30), (1, .12)))
    skew = lambda t: .10 * d * math.sin(math.pi * min(1, max(0, (t - .3) / .7)))                   # a foot is not the same on both sides
    crown = lambda t: h * along(t, ((0, .80), (.05, .99), (.16, .86), (.30, .88), (.40, .97), (.55, .78), (.75, .52), (.90, .42), (1, .24)))
    open_ = lambda t: along(t, ((.05, 0), (.10, 1), (.33, 1), (.375, 0)))
    n, steps = 44, [0, .008, .022, .045, .07, .10, .13, .17, .21, .25, .29, .325, .35, .375, .41, .45, .50, .55, .60, .65, .70, .75, .80, .85, .89, .925, .955, .978, .992, 1]

    def loft(rows, material, shades):
        bm = bmesh.new()
        rings = [[bm.verts.new(p) for p in row] for row in rows]
        for a, b in zip(rings, rings[1:]):
            for j in range(len(a) - 1):
                bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        for end in (rings[0], rings[-1]):
            bm.faces.new(end)
        bm.normal_update()
        if max(bm.faces, key=lambda f: f.calc_center_median().z).normal.z < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        obj = m.add(bm, material, "#ffffff", as_drawn=True)
        tint, across = obj.data.color_attributes["Tint"].data, len(rows[0])
        for loop in obj.data.loops:
            tint[loop.index].color = (*linear(shades(loop.vertex_index // across, loop.vertex_index % across)), 1)
    # The sole: a thick pale wall with a rounded lip, a little proud of the upper.
    lip = ((-.93, 0), (-1.0, .15), (-1.03, .55), (-1.02, .85), (-.96, 1), (.96, 1), (1.02, .85), (1.03, .55), (1.0, .15), (.93, 0))
    sole = lambda t: .024 + .010 * along(t, ((0, 1), (.35, .3), (.7, 0), (1, .3)))
    lift = lambda t: .010 * max(0, (t - .80) / .20) ** 2
    loft([[((t - .5) * w, y * plan(t) * d / 2 + skew(t) * plan(t), lift(t) + z * (sole(t) - lift(t))) for y, z in lip] for t in steps], "matte",
         lambda i, j: "#8a9298" if j in (0, 9) else "#dcd8cd")
    # The upper: (share of the half width, share of the height, how far down the opening takes it).
    cut = ((.95, 0, 0), (1.0, .22, 0), (.99, .45, 0), (.93, .68, 0), (.82, .86, 0), (.70, .965, 0), (.60, 1.0, 0), (.50, 1.0, .06), (.43, 1.0, .45), (.38, 1.0, .74), (.20, 1.0, .76), (0, 1.0, .76))
    cut = [(-y, z, o) for y, z, o in cut] + [c for c in reversed(cut[:-1])]
    rows = []
    for t in steps:
        low, tall = sole(t) - .002, crown(t)
        rows.append([((t - .5) * w * .975, y * plan(t) * d / 2 * .95 + skew(t) * plan(t), low + (tall - low) * z * (1 - o * open_(t))) for y, z, o in cut])
    knit, dark, panel, tongue = "#4a5a6e", "#20262f", "#2f3b4a", "#69788b"

    def shades(i, j):
        t, (y, _, o) = steps[i], cut[j]
        if open_(t) > .5 and o > .4:
            return dark
        if .36 < t < .71 and abs(y) < .3:
            return tongue
        if .36 < t < .74 and abs(y) < .75 or t < .09 or .05 < t < .37 and abs(y) < .72:
            return panel
        return "#39465a" if t > .93 else knit
    loft(rows, "cloth", shades)
    spot = lambda t, y, up=.0012: Vector(((t - .5) * w * .975, y * plan(t) * d / 2 * .95 + skew(t) * plan(t), crown(t) * (1 - .06 * y * y) + up))
    lace = lambda a, b, r=.0017: [m.rod("cloth", "#ece8dd", p, q, r, 6) for p, q in zip((a, (a + b) / 2 + Vector((0, 0, .0022))), ((a + b) / 2 + Vector((0, 0, .0022)), b))]
    holes = (.44, .495, .55, .605, .66)
    for i, t in enumerate(holes):
        for y in (-1, 1):
            m.turned("satin", "#c9cdd2", [(.0030, 0), (.0026, .0008), (.0014, .0008)], spot(t, y * .47, .0004), sides=12)
        if i == len(holes) - 1:
            lace(spot(t, -.47), spot(t, .47))
        else:                                              # criss-cross, the left over the right
            lace(spot(t, -.47, .0008), spot(holes[i + 1], .47, .0008))
            lace(spot(t, .47, .0022), spot(holes[i + 1], -.47, .0022))
    knot = spot(.415, 0, .0030)
    for y in (-1, 1):                                      # tied in a bow
        loop = curved([knot, knot + Vector((-.006, y * .012, .004)), knot + Vector((-.002, y * .030, .001)), knot + Vector((.010, y * .026, 0)), knot + Vector((.006, y * .010, .002)), knot])
        loose = curved([knot, knot + Vector((.010, y * .008, .001)), knot + Vector((.024, y * .020, -.002)), knot + Vector((.030, y * .033, -.010))])
        for line in (loop, loose):
            for a, b in zip(line, line[1:]):
                m.rod("cloth", "#ece8dd", a, b, .0015, 6)
    m.pebble("cloth", "#e3dfd4", (.009, .008, .006), knot - Vector((0, 0, .003)), cuts=2)


def lever_file(m, x, y, w, d, h, colour, words):
    """A lever arch file standing with its spine to the player."""
    for side in (-1, 1):
        m.box("card", colour, (.0030, d, h), (x + side * (w / 2 - .0015), y, 0), .0006)
    m.box("card", colour, (w, .0030, h), (x, y - d / 2 + .0015, 0), .0006)
    m.box("pages", "#efece2", (w * .74, d - .020, h - .022), (x - w * .06, y + .004, .004), .001)
    for k in range(3):                                                     # dividers stand a little prouder than the paper
        m.box("card", ("#c9a24a", "#6f8fa3", "#b5594a")[k], (.0008, d - .012, h - .014), (x - w * .28 + k * w * .20, y + .002, .004), 0)
    m.box("pages", "#f1ede2", (w * .68, .0004, h * .40), (x, y - d / 2 - .0003, h * .46), 0)
    m.text("satin", "#2f3238", words, .014, (x, y - d / 2 - .0008, h * .66), (math.pi / 2, math.pi / 2, 0), wide=h * .36)
    m.turned("steel", "#c9cdd2", [(.0130, 0), (.0120, .0012), (.0095, .0004)], (x, y - d / 2, h * .22), FRONT, 22)
    m.turned("matte", "#0d0d0e", [(0, .0003), (.0098, .0003)], (x, y - d / 2, h * .22), FRONT, 22)


@model("Box file", "Box files")
def box_files(m, s, w, d, h):
    first, second, words = {"file1": ("#7d3a34", "#3a3d43", ("TAX", "HOUSE")), "file2": ("#4c6350", "#8a8577", ("BILLS", "BANK"))}.get(s["g"], ("#2f3339", "#51647a", ("WORK A-M", "WORK N-Z")))
    lever_file(m, 0, -d / 4, w, d / 2 - .002, h, first, words[0])
    lever_file(m, 0, d / 4, w, d / 2 - .002, h, second, words[1])


@model("Books")
def books_pile(m, s, w, d, h):
    if d < .2:                                                             # paperbacks on edge
        return comics(m, w, d, h)
    x, y = s["x"], s["y"]
    low, looks = 0, (("#39506a", .030, 1), ("#c7b796", .024, .94), ("#7b3a33", .036, .90), ("#4d5a4c", .030, .82))
    for i, (colour, tall, size) in enumerate(looks):
        tall = tall * h / .120
        pile = Maker("Books", s.get("g"), x, y, s["z0"] + low / U, s["heading"] + math.pi / 2 + (.0, .02, -.03, .06)[i])
        book(pile, colour, d * size - .01, w * size - .01, tall, spine=1)
        low += tall


@model("Extension lead")
def extension_lead(m, s, w, d, h):
    m.box("satin", "#2a2c30", (w, d, h * .78), soft=.005, steps=2, corner=.010)
    top = h * .78
    for i in range(5):
        x = -w * .36 + i * w * .165
        m.turned("matte", "#131416", [(.0205, 0), (.0195, .0012), (.0185, .0002)], (x, 0, top), sides=20)
        m.turned("matte", "#1d1f22", [(0, .0003), (.0185, .0003)], (x, 0, top), sides=20)
        if i in (1, 2):                                                    # two plugs in, their leads trailing off
            m.turned("satin", "#e2e1dc" if i == 1 else "#1a1b1e", [(.0175, 0), (.0170, h * .16), (.010, h * .21), (0, h * .215)], (x, 0, top), sides=18)
            points = [Vector((x, 0, top + h * .15)), Vector((x + .004, d * .45, top + h * .12)), Vector((x + .012, d * .72, top * .45)), Vector((x + .030, d * 1.1, .006)), Vector((x + .085, d * 1.7, .004))]
            for a, b in zip(points, points[1:]):
                m.rod("matte", "#dcdbd6" if i == 1 else "#1a1b1e", a, b, .0036, 8, .0002)
        else:
            for y in (-1, 1):
                m.flat("matte", "#050505", ring(.0026, 1, 8), (x, y * .0080, top + .0006))
    m.box("gloss", "#b3352a", (.016, .026, .0040), (w * .43, 0, top), .0012, turn=(.08, 0, 0))


@model("Toy crate")
def toy_crate(m, s, w, d, h):
    pine, t = "#dcbb88", .009
    for x in (-1, 1):
        for y in (-1, 1):
            m.box("timber", toned(pine, .9), (.018, .018, h), (x * (w / 2 - .016), y * (d / 2 - .016), 0), .001)
    for i in range(3):
        z = .006 + i * h * .33
        for y in (-1, 1):
            m.box("timber", pine, (w, t, h * .27), (0, y * (d / 2 - t / 2), z), .0015)
        for x in (-1, 1):
            m.box("timber", toned(pine, .95), (t, d - 2 * t, h * .27), (x * (w / 2 - t / 2), 0, z), .0015)
    m.box("matte", "#4b3a28", (w - .02, d - .02, .002), (0, 0, h * .35), 0)
    m.turned("satin", "#b8473a", [(.040 * math.sin(math.pi * k / 10), .040 - .040 * math.cos(math.pi * k / 10)) for k in range(11)], (-w * .30, -.012, h * .55), sides=22)
    m.pebble("cloth", "#a98660", (.085, .075, .070), (w * .06, .018, h * .55), square=.2)                    # a bear's head looks out
    for x in (-1, 1):
        m.pebble("cloth", "#8f6e4c", (.026, .016, .026), (w * .06 + x * .032, .024, h * .55 + .054), square=.1, cuts=3)
        m.pebble("gloss", "#141414", (.007, .005, .007), (w * .06 + x * .014, -.018, h * .55 + .040), cuts=1)
    m.pebble("cloth", "#d9c09a", (.036, .026, .026), (w * .06, -.016, h * .55 + .014), square=.1, cuts=3)
    m.pebble("satin", "#2a211b", (.011, .008, .008), (w * .06, -.028, h * .55 + .030), cuts=1)
    for i, c in enumerate(("#4f7ca0", "#d6a640", "#5f8a62")):              # and some bricks
        m.box("timber", c, (.034, .034, .034), (w * (.27 + .10 * (i % 2)), (-.030, .030, -.004)[i], h * (.62 + .13 * (i == 2))), .002, turn=(.2 * i, .15, .5 * i))


@model("Waste bin")
def waste_bin(m, s, w, d, h):
    r = w / 2
    m.turned("satin", "#3c4046", [(r * .78, 0), (r * .80, .012), (r * .97, h - .008)], sides=40)
    m.turned("alloy", "#8b9097", [(r * .97, h - .008), (r, h - .005), (r, h - .001), (r * .985, h), (r * .95, h - .002)], sides=40)
    m.turned("matte", "#1d1f22", [(r * .95, h - .002), (r * .86, h * .45)], sides=40)
    m.turned("matte", "#141517", [(0, h * .46), (r * .87, h * .46)], sides=40)
    for k in range(3):
        z = h * (.22 + .24 * k)
        m.turned("alloy", "#6a6f76", [(r * (.80 + .17 * z / h) + .0004, z), (r * (.80 + .17 * z / h) + .0022, z + .003), (r * (.80 + .17 * z / h) + .0008, z + .006)], sides=40)
    for i, (a, out, z) in enumerate(((.3, .45, .60), (2.2, .50, .58), (4.0, .48, .62), (5.3, .42, .74), (1.2, .12, .80), (3.1, .20, .70))):
        crumple(m, .034 + .004 * (i % 2), (r * out * math.cos(a), r * out * math.sin(a), h * z), ("#f4f2ea", "#ffffff", "#e8e2cf", "#d9e2ea")[i % 4])


@model("Schoolbag")
def schoolbag(m, s, w, d, h):
    blue, dark = "#3d566f", "#2a3a4b"
    m.box("cloth", blue, (w, d * .72, h * .96), (0, d * .12, 0), .045, steps=4, corner=.05)
    m.box("cloth", toned(blue, .92), (w * .74, d * .34, h * .56), (0, -d * .32, .004), .030, steps=4, corner=.03)
    m.box("cloth", dark, (w * 1.004, d * .725, h * .10), (0, d * .12, .012), .006, corner=.05)
    for z, wide, y in ((.50, .62, -d * .36), ):                            # the zips
        m.box("matte", "#17191c", (w * wide, .010, .005), (0, y, h * .50), .001)
    m.box("matte", "#17191c", (w * .74, .008, .0016), (0, d * .06, h * .96), 0)
    m.box("alloy", "#b9bdc4", (.006, .004, .018), (w * .22, -d * .49, h * .43), .001)
    m.box("satin", "#c8693f", (.050, .0012, .030), (0, -d * .49 - .0006, h * .24), .0004)
    m.text("satin", "#f1ede2", "NORTH", .008, (0, -d * .49 - .0022, h * .29), FRONT)
    for a, b in (((-.045, .030), (-.030, .055)), ((-.030, .055), (.030, .055)), ((.030, .055), (.045, .030))):                # the loop it is carried by
        m.rod("cloth", dark, (a[0], d * .22, h * .90 + a[1]), (b[0], d * .22, h * .90 + b[1]), .0065, 8)
    for x in (-1, 1):                                                      # its straps, over the back
        for k in range(5):
            t0, t1 = k / 5, (k + 1) / 5
            at = lambda t: Vector((x * w * (.16 + .10 * t), d * (.40 + .22 * math.sin(math.pi * t)), h * (.88 - .74 * t)))
            m.rod("cloth", dark, at(t0), at(t1), .013, 8, .001)
    m.rod("steel", "#c9cdd2", (w * .22, -d * .50, h * .42), (w * .23, -d * .52, h * .34), .0012, 6)
    m.pebble("gloss", "#d6a640", (.020, .012, .022), (w * .23, -d * .53, h * .25), cuts=3)


@model("Guitar case")
def guitar_case(m, s, w, d, h):
    skin = "#4b3527"
    m.box("cloth", skin, (w, d, h * .60), soft=.010, steps=2, corner=.045)
    m.box("cloth", toned(skin, 1.08), (w, d, h * .40), (0, 0, h * .60), .012, steps=3, corner=.045)
    m.box("alloy", "#b59a5e", (w + .001, d + .001, .005), (0, 0, h * .585), .0008, corner=.045)
    for y in (-.36, -.12, .16, .38):
        m.box("alloy", "#c4a968", (.005, .030, .030), (w / 2 + .001, y * d, h * .46), .0015)
        m.box("alloy", "#8f7844", (.004, .018, .010), (w / 2 + .004, y * d, h * .56), .001)
    for a, b in (((-.06, 0), (-.045, .016)), ((-.045, .016), (.045, .016)), ((.045, .016), (.06, 0))):
        m.rod("cloth", "#2a1d15", (w / 2 + .004 + a[1], .02 + a[0], h * .40), (w / 2 + .004 + b[1], .02 + b[0], h * .40), .008, 8)
    m.box("cloth", "#c2ab7c", (w * .58, .004, .0004), (0, d * .30, h), 0)
    for (x, y, turn, c, words) in ((-.018, -.20, .25, "#d9cfb8", "LIVE"), (.020, .05, -.18, "#a5483a", "LOUD"), (-.010, .22, .1, "#456b7d", "ROAD CREW")):
        m.box("card", c, (.074, .044, .0004), (x, y, h), 0, turn=(0, 0, turn + math.pi / 2))
        m.text("satin", "#f3efe6" if c != "#d9cfb8" else "#2a2a2c", words, .012, (x, y, h + .0006), (0, 0, turn + math.pi / 2), wide=.060)


@model("Rolled rug")
def rolled_rug(m, s, w, d, h):
    r = h / 2
    m.turned("rug", "#a97468", [(r * .96, 0), (r, .004), (r, w - .004), (r * .96, w)], (-w / 2, 0, r), LYING, 28)
    for k in range(5):                                                     # the coil shows at its end
        a, b = r * (.96 - k * .19), r * (.96 - k * .19 - .10)
        m.turned("cloth", "#8c5a50", [(a, w), (b, w + .0004)], (-w / 2, 0, r), LYING, 24)
        m.turned("matte", "#43302b", [(b, w + .0002), (max(.0001, b - r * .09), w - .003)], (-w / 2, 0, r), LYING, 24)
    for x in (-.42, -.38, .38, .42):                                       # woven bands
        m.turned("rug", "#dcd0bc", [(r + .0006, w * (x + .5)), (r + .0006, w * (x + .5) + .022)], (-w / 2, 0, r), LYING, 28)
    for x in (-.26, .24):                                                  # tied with string
        m.turned("cloth", "#cdb98f", [(r + .0002, w * (x + .5)), (r + .0028, w * (x + .5) + .003), (r + .0002, w * (x + .5) + .006)], (-w / 2, 0, r), LYING, 24)
        m.pebble("cloth", "#cdb98f", (.016, .020, .010), (x * w + .003, -.006, h - .002), cuts=2)


@model("Rolled projector screen")
def projector_screen(m, s, w, d, h):
    m.box("satin", "#b9b8b2", (w - .03, d, h), soft=.014, steps=3)
    for x in (-1, 1):
        m.box("satin", "#33363b", (.018, d * 1.0, h), (x * (w / 2 - .009), 0, 0), .010, steps=2)
        m.box("steel", "#c2c6cb", (.028, d * .30, .003), (x * (w / 2 - .06), 0, h - .001), .0008)
    m.box("satin", "#2b2d31", (w * .90, .010, .004), (0, -d * .43, .006), .001)
    m.box("satin", "#2b2d31", (.060, .010, .012), (0, -d * .5, h * .16), .003, steps=2)
    m.text("satin", "#7b7f85", "CINEVIEW 180", .013, (w * .36, -d / 2 - .0004, h * .52), FRONT)


@model("Rolled blind")
def rolled_blind(m, s, w, d, h):
    r = h / 2
    m.turned("cloth", "#9aa3a8", [(r * .985, .012), (r * .985, w - .012)], (-w / 2, 0, r), LYING, 26)
    m.box("cloth", "#8f989d", (w - .024, .016, .003), (0, -d * .36, h * .20), .0008, turn=(.9, 0, 0))                  # its loose edge
    m.rod("timber", "#cfa777", (-w / 2 + .02, -d * .44, .010), (w / 2 - .02, -d * .44, .010), .008, 8)
    for x in (-1, 1):
        m.turned("satin", "#e4e3de", [(0, 0), (r * .60, 0), (r * .60, .012), (0, .012)], (x * (w / 2 - .006) - .006, 0, r), LYING, 20)
        m.turned("steel", "#c2c6cb", [(0, 0), (.008, 0), (.008, .016), (0, .016)], (x * (w / 2 - .008) - .008, 0, r), LYING, 10)
    for i in range(16):                                                    # the bead chain
        m.pebble("satin", "#eceae4", (.007, .007, .007), (w * .43 + .004 * math.sin(i), -d * .52 - .006 * i, .001), cuts=1)


@model("Tripod bag")
def tripod_bag(m, s, w, d, h):
    r = h / 2
    m.turned("cloth", "#30343a", [(0, 0), (r * .84, 0), (r * .97, .010), (r, .03), (r, w - .03), (r * .97, w - .010), (r * .84, w), (0, w)], (-w / 2, 0, r), LYING, 26)
    m.box("matte", "#121316", (w * .86, .007, .0022), (0, -.010, h - .0012), .0006)
    m.box("alloy", "#b9bdc4", (.020, .006, .004), (w * .36, -.012, h), .001)
    for x in (-.24, .24):
        m.turned("cloth", "#17181b", [(r + .0012, w * (x + .5)), (r + .0012, w * (x + .5) + .026)], (-w / 2, 0, r), LYING, 26)
    for k in range(6):
        at = lambda t: Vector((-w * .24 + w * .48 * t + .013, -r * .72 - .020 * math.sin(math.pi * t), h * .80 + .010 * math.sin(math.pi * t)))
        m.rod("cloth", "#17181b", at(k / 6), at((k + 1) / 6), .0065, 6, .0004)
    m.box("satin", "#8f959d", (.070, .0010, .020), (w * .06, -r - .0004, r - .010), 0)


@model("Paper stack")
def paper_stack(m, s, w, d, h):
    low = 0
    for i, (share, turn, colour) in enumerate(((.30, 0, "#efebdf"), (.16, .035, "#f7f5ee"), (.20, -.03, "#e9e4d6"), (.12, .05, "#f7f5ee"), (.14, -.015, "#f2eee3"), (.08, .07, "#fbfaf5"))):
        m.box("pages", colour, (w * .93, d * .92, h * share - .0004), (.004 * (i % 3 - 1), .004 * (i % 2), low), .0006, turn=(0, 0, turn))
        low += h * share
    face = lambda x, y: (x * math.cos(.07) - y * math.sin(.07), x * math.sin(.07) + y * math.cos(.07) + .004, h - .0002)
    m.printed("report", (w * .925, d * .915), face(0, -.0001), (0, 0, .07), "#fbfaf5")
    m.box("steel", "#c3c7cc", (.0012, .012, .0006), face(-w * .43, d * .40), 0, turn=(0, 0, .8))                    # its staple
    m.printed("note2", (.050, .050), (*face(w * .33, d * .34)[:2], h + .0004), (0, 0, -.05), "#d9c44a")


@model("Cable box")
def cable_box(m, s, w, d, h):
    """An open carton of leads."""
    t = .005
    for y in (-1, 1):
        m.box("board", kraft("#c9a878"), (w, t, h * .96), (0, y * (d / 2 - t / 2), 0), .0008)
    for x in (-1, 1):
        m.box("board", kraft("#c09e6e"), (t, d - 2 * t, h * .96), (x * (w / 2 - t / 2), 0, 0), .0008)
    m.box("board", kraft("#8f7450"), (w - .01, d - .01, .003), (0, 0, h * .30), 0)
    for i, (x, y, r, c) in enumerate(((-.115, .045, .062, "#26282c"), (.030, -.040, .070, "#d8d7d2"), (.130, .055, .052, "#4c6f8c"), (-.105, -.075, .050, "#a5483a"), (.020, .080, .045, "#33363b"))):
        for k in range(3):                                                 # each lead in a coil, tied in the middle
            a = r - .007 * k
            m.turned("matte", c, [(a + .0040, 0), (a + .0040, .004), (a, .0075), (a - .0040, .004), (a - .0040, 0)], (x + .002 * k, y - .002 * k, h * .32 + .0062 * (2 - k) + .010 * (i % 2)), (.05 * (i % 3), .04 * k, 0), 40)
        m.box("satin", "#e8e5dd" if i % 2 else "#17181b", (.010, .030, .014), (x + r - .006, y, h * .34 + .010 * (i % 2)), .003)
    m.box("satin", "#1d1f23", (.052, .070, .034), (-.010, .015, h * .34), .005, steps=2, turn=(0, 0, .5))              # a charger
    m.box("pages", "#f1ede2", (.110, .0004, .046), (-w * .20, -d / 2 - .0003, h * .30), 0)
    m.text("satin", "#2f3238", "CABLES", .020, (-w * .20, -d / 2 - .0008, h * .49), FRONT, wide=.092)


@model("Console box")
def console_box(m, s, w, d, h):
    m.box("card", "#e4e5e8", (w, d, h), soft=.0018)
    m.box("card", "#2c4a78", (w + .0008, d * .20, h + .0006), (0, -d * .40, -.0001), 0)
    m.box("card", "#2c4a78", (w - .004, .0006, h), (0, -d / 2 - .0006, 0), 0)
    m.box("satin", "#1b1c20", (w * .50, d * .30, .0002), (-w * .04, d * .16, h), 0, corner=.012)                      # a picture of what is in it
    m.box("satin", "#f3f4f6", (w * .50, d * .028, .0002), (-w * .04, d * .16, h + .0003), 0)
    m.flat("satin", "#c4c8cf", [(x * .62, y * .62) for x, y in pad_outline(40)], (w * .20, -d * .10, h + .0005))
    m.text("satin", "#2c4a78", "ORBIT ONE", .032, (0, d * .40, h + .0003), wide=w * .80)
    m.text("satin", "#f3f4f6", "1 TB", .030, (-w * .28, -d * .40, h + .0008))
    m.text("satin", "#f3f4f6", "ORBIT ONE", .034, (0, -d / 2 - .0014, h * .55), FRONT, wide=w * .72)
    m.text("satin", "#2c4a78", "ORBIT ONE", .030, (w / 2 + .0006, d * .08, h * .55), RIGHT)
    m.box("satin", "#d9dde2", (.045, d + .001, .0002), (w * .39, 0, h + .0007), 0)


def carton_tape(m, w, d, h, along=True):
    size, front = ((.048, d + .001) if along else (w + .001, .048)), .055
    m.box("tape", "#d3b98a", (*size, .0003), (0, 0, h), 0)
    if along:
        m.box("tape", "#d3b98a", (.048, .0004, front), (0, -d / 2 - .0003, h - front), 0)
    else:
        m.box("tape", "#d3b98a", (.0004, .048, front), (w / 2 + .0003, 0, h - front), 0)


@model("Long box")
def long_box(m, s, w, d, h):
    m.box("board", kraft("#c2a070"), (w, d, h), soft=.0022)
    m.box("matte", "#8a6f49", (.0014, d - .004, .0002), (0, 0, h), 0)
    carton_tape(m, w, d, h)
    m.printed("parcel", (.117, .156), (.018, -d * .20, h + .0006), (0, 0, .04), "#f1eee6")
    m.text("satin", "#5d4a30", "SHELF 4 x 80", .022, (w / 2 + .0006, d * .10, h * .5), RIGHT)
    for k in range(2):                                                     # this way up
        y = -d * .24 + k * .045
        m.flat("satin", "#5d4a30", ((-.004, -.022), (.004, -.022), (.004, .004), (.014, .004), (0, .024), (-.014, .004), (-.004, .004)), (w / 2 + .0006, y, h * .5), RIGHT)


@model("Archive box")
def archive_box(m, s, w, d, h):
    m.box("board", kraft("#c7a97c"), (w - .010, d - .010, h * .80), soft=.002)
    m.box("board", kraft("#d0b388"), (w, d, h * .30), (0, 0, h * .70), .003, steps=2)
    for y, turn in ((-1, FRONT), ):
        m.flat("matte", "#2a1f14", ring(.018, 2.3, 24), (0, -d / 2 + .0044, h * .50), FRONT)
    m.flat("matte", "#2a1f14", ring(.018, 2.3, 24), (w / 2 - .0044, 0, h * .50), RIGHT)
    m.box("pages", "#f4f1e8", (.150, .0004, .050), (0, -d / 2 + .0046, h * .10), 0)
    m.text("satin", "#2f3a55", "2019 - 2021", .018, (0, -d / 2 + .0040, h * .215), FRONT)
    m.box("pages", "#f4f1e8", (.150, .090, .0004), (w * .10, -d * .22, h), 0, turn=(0, 0, .06))
    m.text("satin", "#2f3a55", "RECEIPTS", .022, (w * .10, -d * .22, h + .0007), (0, 0, .06), wide=.125)


@model("Suitcase")
def suitcase(m, s, w, d, h):
    shell = "#5d3a40"
    m.box("satin", shell, (w, d * .485, h - .022), (0, -d * .2525, .022), .024, steps=3, corner=.020)
    m.box("satin", toned(shell, .94), (w, d * .485, h - .022), (0, d * .2525, .022), .024, steps=3, corner=.020)
    m.box("matte", "#17181b", (w - .010, d * .05, h - .030), (0, 0, .026), .003)
    for i in range(9):                                                     # its ribs
        x = -w * .40 + i * w * .10
        m.box("satin", toned(shell, 1.12), (.012, .0040, h * .72), (x, -d * .495 - .0006, .022 + h * .11), .0018)
        m.box("satin", toned(shell, 1.12), (.012, d * .30, .0030), (x, -d * .25, h - .0010), .0012)
        m.box("satin", toned(shell, 1.06), (.012, d * .30, .0030), (x, d * .25, h - .0010), .0012)
    for x in (-1, 1):
        for y in (-1, 1):
            m.turned("matte", "#141517", [(0, 0), (.014, 0), (.014, .012), (0, .012)], (x * w * .42 - .006, y * d * .30, .014), LYING, 16)
    m.box("satin", "#1d1f22", (.15, .020, .010), (0, 0, h + .010), .004, steps=2)
    for x in (-1, 1):
        m.box("satin", "#1d1f22", (.014, .018, .014), (x * .070, 0, h - .001), .003)
        m.box("alloy", "#b9bdc4", (.034, .030, .005), (x * .17, 0, h - .001), .0014)
    m.box("card", "#d9cfb8", (.034, .070, .0012), (.115, -.050, h + .0022), .0003, turn=(0, 0, .3))
    m.box("card", "#456b7d", (.080, .0006, .054), (-w * .22, -d * .5 - .0032, h * .55), 0, turn=(0, .12, 0))
    m.text("satin", "#f3efe6", "LISBOA", .013, (-w * .22 + .004, -d * .5 - .0042, h * .55 + .027), (math.pi / 2, .12, 0))


@model("Drawer unit")
def drawer_unit(m, s, w, d, h):
    m.box("walnut", "#cfc8c3", (w, d, h), soft=.004, steps=2)
    for face, turn, wide, off in (("front", 0, w, d / 2), ):
        for i, (z, tall) in enumerate(((.70, .26), (.38, .29), (.05, .30))):
            m.box("walnut", "#e2dbd6", (w - .024, .010, h * tall), (0, -d / 2 - .003, h * z), .002)
            m.box("alloy", "#b9bdc4", (.120, .010, .006), (0, -d / 2 - .017, h * (z + tall * .62)), .002)
            for x in (-1, 1):
                m.box("alloy", "#b9bdc4", (.006, .012, .006), (x * .054, -d / 2 - .012, h * (z + tall * .62)), .001)
    m.turned("steel", "#c9cdd2", [(.009, 0), (.008, .002), (0, .002)], (w * .40, -d / 2 - .008, h * .91), FRONT, 16)
    m.box("matte", "#1d1a18", (w - .03, d - .03, .004), (0, 0, 0), 0)


@model("Paper sack")
def paper_sack(m, s, w, d, h):
    """Two shop bags side by side: creased paper, folded in at the sides, a soft rim."""
    for x, wide, colour, word in ((-w * .245, w * .49, "#bfa27c", "MARKET"), (w * .245, w * .49, "#dcd6c8", "STUDIO")):
        # Its wall in one strip all round, inside and out. The paper has been squashed flat and opened again: it is
        # pinched in half way along its sides, and every fold still shows.
        pick, rows, plan = random.Random(word), 7, []
        a, b = wide / 2 - .001, d / 2 - .002
        for (x0, y0), (x1, y1), n in (((-a, -b), (a, -b), 14), ((a, -b), (a, 0), 5), ((a, 0), (a, b), 5), ((a, b), (-a, b), 14), ((-a, b), (-a, 0), 5), ((-a, 0), (-a, -b), 5)):
            plan += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
        creases = [(pick.uniform(0, 6.28), pick.uniform(-.8, .8), pick.uniform(.0008, .0022)) for _ in range(16)]
        grid = []
        for k in range(rows + 1):
            t, row = k / rows, []
            for i, (px, py) in enumerate(plan):
                nx, ny = (px / a, 0) if abs(px) > a - 1e-5 and abs(py) < b - 1e-5 else (0, py / b)
                off = sum(deep * (1 - abs(((px * math.cos(way) + py * math.cos(way) + (t * h) * math.sin(way)) / .05 + at) % 2 - 1) * 2) for way, at, deep in creases) * .55
                off *= min(1, t * 3)
                pinch = .014 * t * max(0, 1 - abs(py) / b) if nx else 0
                corner_ = abs(px) > a - 1e-5 and abs(py) > b - 1e-5
                off = 0 if corner_ else max(-.004, min(.0008, off)) - pinch
                row.append(Vector((x + px + (1 if nx > 0 else -1 if nx else 0) * off, py + (0 if nx else (1 if ny > 0 else -1) * off), t * h + (.0016 * math.sin(i * 1.3) + pick.uniform(-.0012, .0012)) * (k == rows))))
            grid.append(row)
        middle = Vector((x, 0, 0))
        for inner in (0, 1):
            bm = bmesh.new()
            verts = [[bm.verts.new(p if not inner else Vector((middle.x + (p.x - middle.x) * .990, p.y * .988, p.z))) for p in row] for row in grid]
            for low, high in zip(verts, verts[1:]):
                for i in range(len(plan)):
                    j = (i + 1) % len(plan)
                    q = (low[i], low[j], high[j], high[i])
                    bm.faces.new(q[::-1] if inner else q)
            m.add(bm, "board", toned(kraft(colour), .80) if inner else kraft(colour), smooth=False, as_drawn=True)
        m.box("matte", toned(colour, .50), (wide - .012, d - .014, .002), (x, 0, h * .30), 0)
        m.text("satin", "#3a4a44" if word == "MARKET" else "#8a4138", word, .026, (x, -d / 2 - .0012, h * .48), FRONT, wide=wide * .66)
        for y in (-1, 1):                                  # twisted paper handles
            points = [Vector((x + a, y * (d / 2 - .008), h * .92 + b)) for a, b in ((-.045, 0), (-.040, .040), (-.018, .056), (.018, .056), (.040, .040), (.045, 0))]
            for a, b in zip(curved(points), curved(points)[1:]):
                m.rod("cloth", toned(colour, .8), a, b, .0026, 8, .0002)
        if word == "MARKET":
            for i, c in enumerate(("#efece4", "#dde4e8", "#ebe2d0")):                                 # tissue paper
                ruffle(m, c, (x + (i - 1) * wide * .22, .012 * (-1) ** i, h * .34), wide * .25, h * .46, 1.3 + 2.1 * i, 4 + i)
        else:                                              # a present in its paper, and tissue round it
            ruffle(m, "#f1eee7", (x + wide * .16, d * .16, h * .32), wide * .30, h * .40, .7, 5)
            ruffle(m, "#e9e5dc", (x + wide * .20, -d * .18, h * .32), wide * .26, h * .34, 3.1, 4)
            box, at = (wide * .40, d * .46, h * .34), (x - wide * .20, 0, h * .32)
            m.box("card", "#40566b", box, at, .0015, turn=(0, .05, .12))
            top = Vector(at) + Vector((0, 0, box[2]))
            for size in ((box[0] * 1.01, .012, box[2] + .001), (.012, box[1] * 1.01, box[2] + .001)):
                m.box("satin", "#d9c7a0", size, at, .0004, turn=(0, .05, .12))
            for y in (-1, 1):
                line = curved([top, top + Vector((-.006, y * .014, .012)), top + Vector((.006, y * .028, .008)), top + Vector((.010, y * .012, .003)), top])
                ribbon(m, "#d9c7a0", [p + Vector((0, 0, .005)) for p in line], .010)


@model("Cabinet")
def cabinet(m, s, w, d, h):
    """A low steel cabinet: the road crosses its top. Its drawers face the player, its doors the right."""
    paint = "#8b9299"
    m.box("satin", "#2a2c30", (w - .05, d - .05, .03), soft=.002)
    m.box("satin", paint, (w, d, h - .024), (0, 0, .024), .005, steps=2)
    m.box("satin", toned(paint, .90), (w - .004, d - .004, .0004), (0, 0, h), 0, corner=.008)
    wear = random.Random(8)
    for _ in range(46):                                    # fine scratches, most of them the way things are slid about
        a, long = wear.gauss(.2, .35), wear.uniform(.012, .11)
        x, y = wear.uniform(-.46, .46) * w, wear.uniform(-.44, .44) * d
        dx, dy = math.cos(a) * long / 2, math.sin(a) * long / 2
        nx, ny = -math.sin(a) * .00035, math.cos(a) * .00035
        m.sheet("satin", toned(paint, wear.choice((.95, 1.02, .74))), [(x - dx, y - dy, h + .0006), (x + nx, y + ny, h + .0006), (x + dx, y + dy, h + .0006), (x - nx, y - ny, h + .0006)])["lies"] = True
    def fronts(long, depth, turn, n, words):
        turned = Matrix.Rotation(turn, 4, "Z")
        was, m.at = m.at, m.at @ turned
        for i in range(n):
            wide = (long - .03) / n
            x = -long / 2 + .015 + (i + .5) * wide
            m.box("satin", toned(paint, 1.06), (wide - .008, .008, h - .060), (x, -depth / 2 - .003, .042), .002)
            m.box("alloy", "#c2c6cb", (.130, .012, .010), (x, -depth / 2 - .013, h * .66), .003, steps=2)
            m.box("alloy", "#c2c6cb", (.076, .002, .030), (x, -depth / 2 - .0075, h * .76), .0006)
            m.box("pages", "#f4f1e8", (.068, .0004, .022), (x, -depth / 2 - .0087, h * .77), 0)
            m.text("satin", "#2f3238", words[i], .011, (x, -depth / 2 - .0092, h * .77 + .011), FRONT)
        m.at = was
    fronts(w, d, 0, 3, ("A - H", "I - P", "Q - Z"))
    fronts(d, w, math.pi / 2, 3, ("PRINT", "POST", "SPARES"))


@model("Printer")
def printer_side(m, s, w, d, h):
    """One side of the printer: paper and cars go through between the two."""
    m.box("satin", "#d5d7d9", (w, d, h), soft=.006, steps=2)
    m.box("satin", "#3a3d43", (w + .001, d + .001, .018), (0, 0, .004), .002)
    if s["x"] > track_paper["x"]:                                          # the cartridges behind their little door
        m.box("satin", "#c4c7ca", (w * .80, .003, h * .52), (0, -d / 2 - .001, h * .16), .001)
        for i, c in enumerate(("#2f8fb0", "#b0447a", "#d9b63a", "#1d1e21")):
            m.box("gloss", c, (.014, .002, .024), ((i - 1.5) * .022, -d / 2 - .0028, h * .34), .0006)
        for i in range(6):
            m.box("matte", "#55585e", (.0006, d * .62, .004), (w / 2 + .0004, 0, h * (.26 + .07 * i)), 0)
    else:
        m.text("satin", "#5b6068", "INKWELL", .012, (0, -d / 2 - .0006, h * .50), FRONT, wide=w * .8)
        m.box("satin", "#2f6fa0", (w * .56, .0006, .004), (0, -d / 2 - .0004, h * .36), 0)


@model("Printer lid")
def printer_lid(m, s, w, d, h):
    m.box("satin", "#4a4d53", (w, d, h * .52), soft=.005, steps=2)
    m.box("satin", "#dcdee0", (w, d, h * .46), (0, 0, h * .54), .010, steps=3, corner=.014)
    m.box("satin", "#c9ccd0", (w * .60, d * .84, .0010), (-w * .14, .004, h), .0004, corner=.010)                    # the scanner's cover
    m.box("satin", "#25272c", (w * .24, d * .80, .0016), (w * .33, 0, h), .0006, corner=.008)                        # and its controls
    m.box("gloss", "#9fd0ea", (.070, .046, .0004), (w * .33, .030, h + .0016), 0, corner=.004)
    m.text("satin", "#16324a", "READY", .010, (w * .33, .036, h + .0022))
    for i in range(6):
        m.turned("satin", "#8d929a" if i != 5 else "#5fae6d", [(.0085, 0), (.0080, .0016), (0, .0018)], (w * .33 + (i % 3 - 1) * .032, -.022 - .028 * (i // 3), h + .0016), sides=16)
    m.box("matte", "#0c0d0f", (w * .52, .0010, .012), (0, -d / 2 - .0004, h * .12), 0)


@model("Paper ream")
def paper_ream(m, s, w, d, h):
    m.box("card", "#eceae4", (w, d, h), soft=.003, steps=2)
    m.box("card", "#37658a", (w + .0006, d * .34, h + .0004), (0, -d * .10, 0), 0)
    m.text("satin", "#f4f3ee", "A4", .036, (0, -d * .10, h + .0008))
    m.text("satin", "#37658a", "500 SHEETS", .012, (0, d * .20, h + .0004), wide=w * .82)
    m.text("satin", "#f4f3ee", "80 g/m2", .016, (w / 2 + .0008, -d * .10, h * .5), RIGHT)


@model("Ink box")
def ink_box(m, s, w, d, h):
    m.box("card", "#f0efec", (w, d, h), soft=.0014)
    m.box("card", "#23262b", (w + .0006, d * .36, h + .0004), (0, d * .32, 0), 0)
    m.text("satin", "#f4f3ee", "INK 4", .018, (0, d * .32, h + .0008), wide=w * .8)
    for i, c in enumerate(("#2f8fb0", "#b0447a", "#d9b63a", "#23262b")):
        m.flat("satin", c, ring(.0095, 1, 18), ((i - 1.5) * .022, -d * .12, h + .0004))
        m.flat("satin", c, ring(.0085, 1, 16), ((i - 1.5) * .022, -d / 2 - .0004, h * .5), FRONT)


# ------------------------------------------------------------------ what lines the rest of the road
# Small things from a home office, each filling the space a car can hit. There are over 150 of them, so they are kept light.
INKS = ("#7b3a33", "#39506a", "#4d5a4c", "#b08a4e", "#33363d", "#8a7f70", "#5b4a5e", "#c7b796", "#5f7f86", "#9a5a40")


used = []


def ink(m, *choices):
    """A colour for this one, not one its last few neighbours have where there is a choice."""
    choices = choices or INKS
    fresh = [c for c in choices if c not in used[-4:]]
    used.append(m.random.choice(fresh or [c for c in choices if c != used[-1]] or choices))
    return used[-1]


def one_book(m, w, d, h):
    book(m, ink(m), w, d, h, spine=m.random.choice((-1, 1)))


def two_books(m, w, d, h):
    first, second = m.random.sample(INKS, 2)
    book(m, first, w, d, h * .55, spine=-1)
    book(m, second, w * .93, d * .95, h * .45, h * .55, spine=1)


def ribbon(m, colour, line, wide):
    """A flat ribbon stood on its edge along `line`, seen from both sides."""
    for face in (1, -1):
        bm = bmesh.new()
        rows = [[bm.verts.new(p + Vector((0, 0, e * wide / 2))) for e in (-1, 1)] for p in line]
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[0], b[0], b[1], a[1]) if face > 0 else (a[1], b[1], b[0], a[0]))
        m.add(bm, "satin", colour, as_drawn=True)


def ruffle(m, colour, at, r, high, seed=0.0, waves=5):
    """The end of a tissue pulled up through a slot, or tissue paper stuffed in a bag: a cone that opens in soft folds."""
    n, rows = 48, 6
    for face in (1, -1):
        bm, rings = bmesh.new(), []
        for k in range(rows + 1):
            t, ring_ = k / rows, []
            for i in range(n):
                a = i * 2 * math.pi / n
                fold = .5 * math.sin(waves * a + seed) + .32 * math.sin((waves + 3) * a + 2.3 * seed + 2 * t) + .22 * math.sin(2 * a + seed)
                out = r * (.22 + .78 * t ** .8) * (1 + .36 * fold * t)
                up = high * (t ** .75) * (1 + .30 * math.sin(3 * a + 1.7 * seed)) - high * .55 * max(0, t - .72) * (1 + fold)
                ring_.append(bm.verts.new((at[0] + out * math.cos(a), at[1] + out * math.sin(a), at[2] + up)))
            rings.append(ring_)
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                q = (a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])
                bm.faces.new(q if face > 0 else q[::-1])
        m.add(bm, "matte", colour, as_drawn=True)


def tissue_box(m, w, d, h):
    tall, look = h * .74, ink(m, "#8fa3a0", "#c9b9a4", "#7f8fa6", "#b7a08f")
    m.box("card", look, (w, d, tall), soft=.0016)
    m.box("card", "#efeae0", (w + .0006, d + .0006, tall * .16), (0, 0, tall * .12), 0)
    if used[-1] == "#8fa3a0":
        m.printed("tissue", (w - .004, d - .004), (0, 0, tall + .0002))
    m.flat("matte", "#3d3c3b", ring(.010, 3.0, 28), (0, 0, tall + .0004))
    ruffle(m, "#f4f2ec", (0, 0, tall - .002), min(.021, d * .55), h * .34, m.random.uniform(0, 6), 2)


def pencil_case(m, w, d, h):
    m.box("cloth", ink(m, "#4c5d70", "#6b4a3c", "#5a6b55", "#3c3f46"), (w, d, h), soft=.014, steps=2)
    m.box("matte", "#17181b", (w * .90, .0060, .0010), (0, 0, h), 0)
    m.box("alloy", "#c2a15c", (.016, .005, .0035), (w * .34, .002, h), .0008)
    m.box("satin", "#c8a06a", (.030, .0006, .012), (-w * .24, -d / 2 - .0002, h * .40), 0)


def small_stapler(m, w, d, h):
    low = h * .16
    m.box("satin", "#23252a", (w, d * .80, low), soft=.002)
    m.box("steel", "#cfd3d8", (w * .84, d * .40, h * .20), (w * .03, 0, h * .34), .001)
    m.box("gloss", ink(m, "#33363d", "#7b3a33", "#39506a"), (w * .96, d * .62, h * .40), (-w * .01, 0, h * .55), .006, steps=2, turn=(0, .04, 0))
    m.box("satin", "#23252a", (w * .16, d * .70, h * .74), (-w * .41, 0, low), .003)


def hole_punch(m, w, d, h):
    m.box("satin", "#2a2c31", (w, d, h * .16), soft=.002)
    for x in (-1, 1):
        m.box("steel", "#b9bec5", (w * .15, d * .56, h * .50), (x * w * .28, d * .10, h * .16), .002)
        m.turned("steel", "#dfe2e6", [(.0050, 0), (.0050, h * .16), (0, h * .16)], (x * w * .28, d * .06, h * .66), sides=12)
    m.box("satin", ink(m, "#4a4e56", "#39506a", "#4d5a4c"), (w * .92, d * .66, h * .16), (0, -d * .02, h * .80), .004, steps=2, turn=(.10, 0, 0))


def envelopes(m, w, d, h):
    n, low = max(3, round(h / .013)), 0
    for i in range(n):
        tall = h / n
        m.box("pages", ("#efe8d8", "#d9c39c", "#f4f1e8", "#e3e6ea")[(i + m.random.randrange(2)) % 4], (w - .004 * (i % 2), d - .003 * (i % 3), tall - .0008), (.001 * (i % 3 - 1), 0, low), .0004)
        low += tall
    top = h - .0006
    post_out.append(len(post_out) % 3)
    m.printed(f"post{post_out[-1]}", (w - .008, d - .007), (0, 0, h - .0002), colour=("#f4f1e8", "#f1e6cf", "#eef0f1")[post_out[-1]])
    m.box("cloth", "#8a4a3e", (.0040, d + .0016, h + .0010), (-w * .30, 0, 0), 0)


def desk_calendar(m, w, d, h):
    slope, long = math.atan2(d * .44, h * .94), math.hypot(d * .44, h * .94)
    for y in (-1, 1):
        m.box("card", "#eeeae0", (w, .0016, long), (0, y * d * .46, 0), 0, turn=(-y * -slope if y > 0 else -slope, 0, 0))
    m.at = m.at @ Matrix.Translation((0, -d * .46 - .0010, 0)) @ Matrix.Rotation(-slope, 4, "X")
    months_out.append(len(months_out) % 3)
    m.printed(f"month{months_out[-1]}", (w * .97, long * .90), (0, -.0004, long * .47), FRONT)
    for i in range(11):                                                    # held by a wire along the top
        m.rod("steel", "#8f949c", ((i - 5) * w * .085, -.004, long * .955), ((i - 5) * w * .085, .006, long * .99), .0010, 6, .0001)


months_out = []


def felt_eraser(m, w, d, h):
    m.box("cloth", "#3a3d44", (w, d, h * .52), soft=.002)
    m.box("satin", ink(m, "#c9ccd1", "#5f7f86", "#b08a4e"), (w, d, h * .48), (0, 0, h * .52), .006)
    m.printed("board", (min(w * .62, d * .70 * 2.67), min(d * .70, w * .62 / 2.67)), (0, 0, h + .0002))


def spirit_level(m, w, d, h):
    m.box("satin", ink(m, "#b08a2e", "#a5483a", "#4d6a8a"), (w, d * .60, h), soft=.0015)
    for y in (-1, 1):
        m.box("alloy", "#b9bdc4", (w, d * .22, h * .16), (0, y * d * .39, 0), .0006)
        m.box("alloy", "#b9bdc4", (w, d * .22, h * .16), (0, y * d * .39, h * .84), .0006)
    m.box("matte", "#17181b", (w * .24, d * .40, .0004), (0, 0, h), 0)
    m.rod("gloss", "#c5dc52", (-w * .10, 0, h - .001), (w * .10, 0, h - .001), .0055, 10)
    for x in (-1, 1):
        m.box("matte", "#17181b", (.0010, d * .20, .0004), (x * w * .025, 0, h + .0046), 0)
        m.turned("gloss", "#c5dc52", [(h * .24, 0), (h * .22, .0008), (0, .0010)], (x * w * .34, -d * .30, h * .5), FRONT, 14)


def torch(m, w, d, h):
    r, body = min(d, h) / 2, ink(m, "#2b2d32", "#7b3a33", "#4a5a4c")
    at, way = (-w / 2, 0, r), LYING
    m.turned("satin", body, [(0, 0), (r * .56, 0), (r * .62, .003), (r * .62, w * .64), (r, w * .80), (r, w * .985), (r * .94, w)], at, way, 14)
    m.turned("glass", "#e9e6d2", [(r * .92, w * .985), (0, w * .975)], at, way, 14)
    for k in range(4):
        m.turned("matte", "#101113", [(r * .62 + .0004, w * (.14 + .09 * k)), (r * .62 + .0012, w * (.14 + .09 * k) + .003), (r * .62 + .0004, w * (.14 + .09 * k) + .006)], at, way, 12)
    m.box("satin", "#c8693f", (.014, .008, .003), (w * .10, 0, r * 1.60), .001)
    m.box("matte", "#17181b", (w * .30, d * .80, r * .42), (-w * .16, 0, 0), .002)


def letter_rack(m, w, d, h):
    wood = ink(m, "#c79f6a", "#8a6440", "#e0c79c")
    m.box("timber", wood, (w, d, .006), soft=.001)
    for y, tall in ((-.46, .52), (0, .66), (.46, .80)):
        m.box("timber", wood, (w, .0040, h * tall), (0, y * d, 0), .001)
    for i, (y, c) in enumerate(((-.32, "#efe8d8"), (-.18, "#dfe5ea"), (.14, "#d9c39c"), (.30, "#f4f1e8"))):
        m.box("pages", c, (w * (.90 - .06 * (i % 2)), .0022, h * (.86 + .04 * i) - .006), ((-1) ** i * w * .02, y * d, .006), 0)


def slide_box(m, w, d, h):
    """A wooden box with a sliding lid, for dominoes or paints."""
    wood = ink(m, "#b98a56", "#d8b887", "#7d573a")
    m.box("timber", wood, (w, d, h * .86), soft=.0014)
    m.box("timber", toned(wood, 1.12), (w * .97, d * .84, h * .12), (w * .012, 0, h * .86), .0010)
    m.flat("matte", "#3a281a", ring(.0065, 1.5, 14), (w * .38, 0, h * .98 + .0003))
    m.text("satin", "#3a281a", ("DOMINO", "PASTELS", "CHESS")[m.random.randrange(3)], d * .22, (-w * .10, 0, h * .98 + .0003), wide=w * .55)


def toy_train(m, w, d, h):
    red, wood = ink(m, "#a5483a", "#456b7d", "#5d7a5c"), "#d8b887"
    r = h * .20
    m.box("timber", wood, (w, d * .66, h * .18), (0, 0, r), .002)
    m.rod("timber", red, (-w * .10, 0, r + h * .36), (w * .46, 0, r + h * .36), min(d * .30, h * .24), 16)
    m.box("timber", red, (w * .30, d * .76, h * .56), (-w * .32, 0, r + h * .16), .002)
    m.box("timber", toned(wood, .8), (w * .36, d * .92, h * .08), (-w * .32, 0, h * .92), .002)
    m.turned("timber", "#3b3e45", [(.0065, 0), (.0065, h * .12), (.0095, h * .22), (0, h * .22)], (w * .32, 0, r + h * .54), sides=12)
    for x in (-.34, .02, .34):
        for y in (-1, 1):
            m.turned("timber", "#33363d", [(r, 0), (r, .005), (r * .3, .006), (0, .006)], (x * w, y * d * .36, r), (-y * math.pi / 2, 0, 0), 14)


def letter_bricks(m, w, d, h):
    """Wooden blocks with letters on them."""
    n = 3
    for i, letter in enumerate(m.random.sample("ABCDKRSTW", n)):
        c, wide = ("#a5483a", "#456b7d", "#5d7a5c", "#b08a2e")[(i + m.random.randrange(2)) % 4], w / n - .003
        x = (i - 1) * w / n
        m.box("timber", "#e0c493", (wide, d, h), (x, 0, 0), .0025)
        m.text("satin", c, letter, min(wide, d) * .56, (x, 0, h + .0003))
        m.text("satin", c, letter, min(wide, h) * .56, (x, -d / 2 - .0003, h * .5), FRONT)


# Shorter ones, near enough as wide as they are deep.
notes_out, post_out = [], []


def note_cube(m, w, d, h):
    for i, c in enumerate(m.random.sample(("#e6d27a", "#d9a3a0", "#a9c3cf", "#efece2", "#b9cba4"), 3)):
        m.box("pages", c, (w, d, h * (.5, .3, .2)[i] - .0004), (.0008 * (i - 1), 0, h * (0, .5, .8)[i]), .0003)
    notes_out.append(1 + len(notes_out) % 5)
    m.printed(f"note{notes_out[-1]}", (w - .0012, d - .0012), (.0008, 0, h + .0003), colour=c)


def ink_bottle(m, w, d, h):
    m.box("glass", ink(m, "#1d2a44", "#3a1f2a", "#1e3a34"), (w * .96, d, h * .68), soft=.007, steps=2)
    m.turned("satin", "#17181b", [(d * .34, 0), (d * .34, h * .30), (d * .30, h * .33), (0, h * .33)], (0, 0, h * .67), sides=16)
    m.printed("ink", (w * .74, h * .38), (0, -d / 2 - .0004, h * .33), FRONT, "#f1ead8")


def tape_rolls(m, w, d, h):
    r, n = d / 2, max(2, round(h / .018))
    for i, c in enumerate(m.random.sample(("#b98343", "#8fa3a0", "#a5483a", "#c7b796", "#5f7f86"), n)):
        z, tall = i * h / n, h / n
        m.turned("tape", c, [(r * (.96 + .04 * (i % 2)), z), (r * (.96 + .04 * (i % 2)), z + tall - .0008), (r * .62, z + tall - .0008)], sides=16)
    m.turned("matte", "#6e563a", [(r * .62, h - .0008), (r * .60, h * .5)], sides=16)
    m.turned("matte", "#2a221a", [(0, h * .5), (r * .62, h * .5)], sides=16)


def pencil_sharpener(m, w, d, h):
    m.box("satin", ink(m, "#4d5a4c", "#7b3a33", "#33363d"), (w * .84, d, h * .84), (-w * .06, 0, 0), .006)
    m.turned("alloy", "#b9bdc4", [(h * .26, 0), (h * .24, .003), (h * .10, .003)], (-w * .06, -d / 2, h * .46), FRONT, 16)
    m.turned("matte", "#0d0d0e", [(0, .0032), (h * .10, .0032)], (-w * .06, -d / 2, h * .46), FRONT, 12)
    m.box("alloy", "#c2c6cb", (.004, d * .16, h * .52), (w * .40, 0, h * .40), .001)
    m.rod("timber", "#c79f6a", (w * .36, 0, h * .92), (w * .50, 0, h * .92), h * .075, 10)


def clip_pot(m, w, d, h):
    r = d / 2
    m.turned("satin", ink(m, "#33363d", "#5f7f86", "#c7b796"), [(0, 0), (r * .94, 0), (r, .003), (r, h * .90), (r * .92, h * .90), (r * .90, h * .72)], sides=16)
    m.turned("matte", "#4a4d53", [(0, h * .74), (r * .91, h * .74)], sides=16)
    for i in range(7):
        a, x, y = i * 2.4, r * .45 * math.cos(i * 1.9), r * .45 * math.sin(i * 1.9)
        m.box("steel" if i % 3 else "satin", "#c9cdd2" if i % 3 else "#a5483a", (.016, .0045, .0010), (x, y, h * (.76 + .03 * (i % 4))), 0, turn=(0, .25 * (-1) ** i, a))


def binder_clip(m, w, d, h):
    m.box("matte", "#1b1c1f", (w, d * .86, h * .16), (0, 0, 0), .001)
    for y in (-1, 1):
        m.box("matte", "#1b1c1f", (w, .0014, h * .72), (0, y * d * .42, 0), 0, turn=(y * .48, 0, 0))
        for a, b in (((-.30, .62), (-.16, 1.0)), ((-.16, 1.0), (.16, 1.0)), ((.16, 1.0), (.30, .62))):
            m.rod("steel", "#c9cdd2", (a[0] * w, y * d * .10, a[1] * h - .001), (b[0] * w, y * d * .22, b[1] * h - .001), .0012, 6, .0001)


def wool(m, w, d, h):
    """A ball of wool, wound this way and that."""
    c, r = ink(m, "#a5584a", "#7f93a0", "#c9a24a", "#8a7391"), min(w, d) / 2
    m.turned("cloth", c, [(r * math.sin(math.pi * k / 9), h / 2 - h / 2 * math.cos(math.pi * k / 9)) for k in range(10)], sides=12)
    for i in range(5):
        turn, lean, a = i * .9, .5 + .28 * (i % 3), r * .97
        m.turned("cloth", toned(c, .82 + .06 * (i % 4)), [(a, -.0014), (a + .0016, 0), (a, .0014)], (0, 0, h / 2), (lean, 0, turn), 14)


def pencil_cup(m, w, d, h):
    r, tall = d / 2, h * .62
    m.turned("gloss", ink(m, "#5f7f86", "#c7b796", "#7b3a33", "#33363d"), [(0, 0), (r * .86, 0), (r * .90, .003), (r, tall), (r * .92, tall), (r * .84, tall * .3)], sides=16)
    m.turned("matte", "#1b1b1d", [(0, tall * .35), (r * .88, tall * .35)], sides=16)
    for i in range(4):
        a = i * 1.7
        pencil_like = ("#c9a24a", "#39506a", "#a5483a", "#33363d")[i]
        foot, top = Vector((-r * .3 * math.cos(a), -r * .3 * math.sin(a), tall * .4)), Vector((r * .66 * math.cos(a), r * .66 * math.sin(a), h * (1.0 - .05 * i)))
        m.rod("satin", pencil_like, foot, top, .0034, 6, .0002)


def matchbox(m, w, d, h):
    m.box("card", ink(m, "#a5483a", "#b08a2e", "#39506a"), (w, d, h), soft=.0008)
    m.printed("matches", (w * .92, d * .86), (0, 0, h + .0003), colour="#f0e4c6")
    for y in (-1, 1):
        m.box("matte", "#4b3a30", (w * .96, .0004, h * .66), (0, y * (d / 2 + .0002), h * .17), 0)
    m.box("card", "#cdb78d", (.0006, d * .92, h * .88), (w / 2, 0, h * .06), 0)


def duck(m, w, d, h):
    m.pebble("gloss", "#d9b03a", (w * .92, d * .92, h * .60), square=.2, cuts=3)
    m.pebble("gloss", "#d9b03a", (d * .60, d * .58, h * .50), (w * .12, 0, h * .50), square=.1, cuts=3)
    m.pebble("satin", "#c8693f", (.013, .015, .006), (w * .12 + d * .32, 0, h * .66), square=.3, cuts=1)
    for y in (-1, 1):
        m.pebble("gloss", "#17181b", (.0045, .0045, .0045), (w * .12 + d * .20, y * d * .17, h * .78), cuts=1)
    m.pebble("gloss", "#d9b03a", (.018, .014, .016), (-w * .38, 0, h * .42), cuts=1)


def kitchen_timer(m, w, d, h):
    r = d / 2
    m.turned("satin", ink(m, "#e4e0d6", "#a5483a", "#5f7f86"), [(0, 0), (r * .88, 0), (r, .005), (r, h * .60), (r * .94, h * .70), (r * .86, h * .72), (0, h * .72)], sides=16)
    for i in range(12):
        a = i * math.pi / 6
        m.box("satin", "#2a2c31", (.0050 if i % 3 == 0 else .0030, .0012, .0002), (r * .72 * math.cos(a), r * .72 * math.sin(a), h * .72), 0, turn=(0, 0, a))
    m.turned("satin", "#2a2c31", [(r * .42, h * .72), (r * .38, h * .98), (r * .34, h), (0, h)], sides=16)
    m.box("satin", "#e8e5dd", (r * .30, .0016, .0002), (r * .14, 0, h), 0)


def thread_spool(m, w, d, h):
    r = d / 2
    for z in (0, h * .88):
        m.turned("timber", "#d8b887", [(0, z), (r * .96, z), (r, z + h * .03), (r, z + h * .10), (r * .96, z + h * .12), (0, z + h * .12)], sides=16)
    c = ink(m, "#7b3a33", "#39506a", "#4d6a5c", "#b08a4e")
    m.turned("cloth", c, [(r * .74, h * .12), (r * .84, h * .30), (r * .80, h * .50), (r * .84, h * .70), (r * .74, h * .88)], sides=16)
    m.flat("matte", "#3a281a", ring(r * .22, 1, 12), (0, 0, h + .0003))


def tape_measure(m, w, d, h):
    m.box("satin", ink(m, "#c79a2e", "#33363d", "#7b3a33"), (w * .92, d, h), soft=.006)
    m.box("matte", "#1b1c1f", (w * .93, d * 1.004, h * .22), (0, 0, 0), 0)
    m.turned("satin", "#e4e0d6", [(h * .30, 0), (h * .28, .0008), (0, .0010)], (0, -d / 2, h * .54), FRONT, 18)
    m.box("satin", "#17181b", (w * .30, d * .40, .003), (w * .14, 0, h - .0006), .001)
    m.box("steel", "#d9c85a", (.012, d * .44, .0010), (w * .50, 0, .006), 0)


def rubber_stamp(m, w, d, h):
    wood = ink(m, "#8a5a36", "#c79f6a")
    m.box("matte", "#5c2a2a", (w * .94, d * .92, h * .06), soft=0)
    m.box("timber", wood, (w, d, h * .26), (0, 0, h * .06), .002)
    r = d * .30
    m.turned("timber", wood, [(r * .80, h * .32), (r * .50, h * .46), (r * .56, h * .60), (r, h * .78), (r * .96, h * .92), (r * .5, h), (0, h)], sides=12)
    m.printed("stamp", (w * .80, h * .20), (0, -d / 2 - .0004, h * .19), FRONT, "#f1ead8")


def bulb_box(m, w, d, h):
    look = ink(m, "#d9b03a", "#5f7f86", "#a5483a")
    m.box("card", "#f0ede4", (w, d, h), soft=.0008)
    m.box("card", look, (w + .0004, d + .0004, h * .30), (0, 0, 0), 0)
    m.printed("bulb", (min(w, d) * .9,) * 2, (0, 0, h + .0003), colour="#f0ede4")
    m.printed("bulb", (min(w * .8, h * .62),) * 2, (0, -d / 2 - .0005, h * .64), FRONT, "#f0ede4")


# What may stand where: the heights it looks right at (mm), and at most how many of the detailed ones there are.
OFFICE_LONG = {one_book: (40, 48, 55), two_books: (55, 70), tissue_box: (55, 70), pencil_case: (40, 48, 55), small_stapler: (48, 55), hole_punch: (55, 70), envelopes: (40, 48, 55, 70),
               desk_calendar: (70,), felt_eraser: (40, 48), letter_rack: (70,), slide_box: (40, 48, 55), spirit_level: (40, 48), torch: (40, 48, 55), glasses_case: (40, 48),
               steel_bottle: (48, 55), alarm_clock: (55, 70)}
TOYS_LONG = {toy_train: (48, 55, 70), letter_bricks: (40, 48, 55), cartridges: (55, 70)}
OFFICE_SHORT = {note_cube: (40, 48, 55, 70), ink_bottle: (48, 55, 70), tape_rolls: (40, 48, 55), pencil_sharpener: (48, 55, 70), clip_pot: (40, 48, 55), binder_clip: (40, 48), pencil_cup: (70,),
                matchbox: (40,), kitchen_timer: (48, 55, 70), thread_spool: (40, 48, 55, 70), tape_measure: (48, 55), rubber_stamp: (55, 70), bulb_box: (70, 55), deck_box: (40, 48, 55),
                succulent: (70,)}
TOYS_SHORT = {duck: (48, 55, 70), wool: (40, 48, 55, 70), puzzle_cube: (48, 55)}
FEW = {alarm_clock: 1, steel_bottle: 1, glasses_case: 1, cartridges: 1, succulent: 1, puzzle_cube: 1}
dealt = {}


def deal():
    """Who stands where, dealt in the order the road passes them: each place takes whatever was last put down furthest away."""
    points = np.array(track["points"])
    rug = next(s for s in shapes if s["n"] == "Rug")
    edge = [s for s in shapes if s["n"] == "Edge block" and s.get("g") != "game"]
    order = lambda s: int(np.argmin(np.hypot(points[:, 0] - s["x"], points[:, 1] - s["y"]) + 3 * np.abs(points[:, 2] - s["z0"])))
    placed = {}
    for s in sorted(edge, key=order):
        w, high = 2 * s["halfX"] * U, (s["z1"] - s["z0"]) * U * 1000
        if .08 < w < .12:
            pool = {envelopes: (40,)}
        else:
            pool = dict(OFFICE_LONG if w > .12 else OFFICE_SHORT)
            if s["z0"] < 5 and abs(s["x"] - rug["x"]) < rug["halfX"] and abs(s["y"] - rug["y"]) < rug["halfY"]:
                pool.update(TOYS_LONG if w > .12 else TOYS_SHORT)
        fits = [k for k, heights in pool.items() if min(abs(x - high) for x in heights) < 3.5 and len(placed.get(k, ())) < FEW.get(k, 99)]
        away = lambda k: min((math.hypot(x - s["x"], y - s["y"]) for x, y in placed.get(k, ())), default=1e9)
        best = max(fits, key=lambda k: (away(k) - 60 * len(placed.get(k, ())), -fits.index(k)))
        placed.setdefault(best, []).append((s["x"], s["y"]))
        dealt[s["x"], s["y"], s["z0"]] = best
    near = [(min(math.hypot(a[0] - b[0], a[1] - b[1]) for b in at if b is not a), k.__name__) for k, at in placed.items() if len(at) > 1 for a in at]
    print("Along the road:", len(edge), "places,", len(placed), "kinds; the nearest two alike:", ", ".join(f"{k} {far * U:.2f} m" for far, k in sorted(near)[:5:2]))


@model("Edge block")
def edge_block(m, s, w, d, h):
    if s.get("g") == "game":
        return gaming_block(m, w, d, h)
    if not dealt:
        deal()
    dealt[s["x"], s["y"], s["z0"]](m, w, d, h)


def plain(m, s, w, d, h):
    """Whatever has no model yet: its own shape with softened edges."""
    colour = toned(s["c"], .97, .14)
    if s["k"] == "can":
        r, soft = w / 2, min(.003, h * .1)
        return m.turned("satin", colour, [(0, 0), (r - soft, 0), (r, soft), (r, h - soft), (r - soft, h), (0, h)], sides=32)
    return m.box("satin", colour, (w, d, h), soft=min(.004, .1 * min(w, d, h)), steps=1)


# ------------------------------------------------------------------ marks on the road
def road_marks():
    """The start line, tape wherever the track says its edge is tape, and an arrow every so often: washi tape and paint."""
    points, edges, kinds, lid = track["points"], data["edges"], data["kinds"], data["laptop"]
    n, start = len(points), track["start"]
    makers = {}
    sheet = lambda g, *a, **k: makers.setdefault(g, Maker("Track mark", g)).sheet(*a, **k)
    metres = lambda p: (p[0] * U, -p[1] * U, p[2] * U)
    line, square = start["x"] + .25 / U, track["halfWidth"] / 6
    for row in range(3):
        for k in range(-6, 6):
            x, y, z = line + row * square, start["y"] + k * square, lid["z"] + 1.6
            sheet("work", "satin", "#17191d" if (row + k) % 2 else "#f4f2ec", [metres(p) for p in ((x, y, z), (x + square, y, z), (x + square, y + square, z), (x, y + square, z))])

    def place(i, side, up=.5):
        (x, y, z), a, b = points[i % n], points[(i - 1) % n], points[(i + 1) % n]
        long = math.hypot(b[0] - a[0], b[1] - a[1])
        return (x - (b[1] - a[1]) / long * side, y + (b[0] - a[0]) / long * side, z + up)

    def level(z):
        return "work" if z > 395 or abs(z - .6 * 545) < 2 else "game" if z > 370 else None
    pick = random.Random(5)
    strips = {}
    mat = next(s for s in shapes if s["n"] == "Rug")

    def on_rug(p):
        """The rug and its woven border are thicker than the tape is."""
        return abs(p.x / U - mat["x"]) < mat["halfX"] + 1 and abs(-p.y / U - mat["y"]) < mat["halfY"] + 1 and p.z < .01

    def tape(g, colour, a, b, wide, up, along=0.0):
        """One length pulled off the roll, pressed down and torn off: straight, with ragged ends."""
        a, b = Vector(a), Vector(b)
        way = (b - a).normalized()
        side = Vector((-way.y, way.x, 0))
        bm, layer = strips.setdefault(g, (lambda x: (x, x.loops.layers.uv.new("UVMap")))(bmesh.new()))
        shade = strips.setdefault((g, "tint"), [])
        teeth, slant = 7, pick.uniform(-.0022, .0022)
        rim = []
        for end, sign in ((a, -1), (b, 1)):
            for k in range(teeth + 1):
                t = (k / teeth - .5) * sign * -1
                rag = sign * (slant * t * 2 + pick.uniform(-.0007, .0009) * (1.6 if k % 2 else 1))
                p = end + side * wide * t + way * rag
                rim.append(p + Vector((0, 0, up + (.0014 if on_rug(end) else 0))))
        f = bm.faces.new([bm.verts.new(p) for p in rim])
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        for loop in f.loops:
            p = loop.vert.co - a
            loop[layer].uv = (along + p.dot(way) / .3, (p.dot(side) + wide / 2) / .3 + along)
        shade.append([c * pick.uniform(.93, 1.02) for c in linear(colour)])

    def lay_tape(g, colour, line):
        """Tape does not bend: round a corner it goes down in short lengths, each lapping over the last."""
        kept = [line[0]]                                   # the inside of a sharp corner has all its points in one spot
        for p in line[1:]:
            if (p - kept[-1]).length > .012:
                kept.append(p)
        line = kept
        if max((a - b).length for a in line for b in line) < .09:
            return
        wide, start, k = 6.5 * U, 0, 0
        while start < len(line) - 1:
            stop = start + 1
            while stop + 1 < len(line):
                a, b = line[start], line[stop + 1]
                chord = (b - a).normalized()
                off = max(((p - a) - chord * (p - a).dot(chord)).length for p in line[start:stop + 2])
                if off > .0018 or (b - a).length > .34 or on_rug(a) != on_rug(b):
                    break
                stop += 1
            a, b = line[start], line[stop]
            way = (b - a).normalized()
            jog = Vector((-way.y, way.x, 0)) * pick.uniform(-.0007, .0007)
            bare = a.z < .01 and not on_rug((a + b) / 2)       # painter's tape on the boards: it lifts off again, and it shows
            tape(g, "#3d7fae" if bare else colour, a - way * .007 + jog, b + way * .007 - jog, wide, (.0003, .0006)[k % 2], pick.random())
            start, k = stop, k + 1

    def taped(i, at):
        z = points[i % n][2]
        g = level(z)
        return kinds[i % n][at] == "T" and all(abs(points[(i + d) % n][2] - z) < .5 for d in (-1, 1)) and not (g == "game" and abs(z - .7 * 545) > 1)
    for side, at in ((-1, 0), (1, 1)):
        i = 0
        while i < n:
            if not taped(i, at):
                i += 1
                continue
            run = [i]
            g = level(points[i][2])
            while run[-1] + 1 < n and taped(run[-1] + 1, at) and level(points[run[-1] + 1][2]) == g:
                run.append(run[-1] + 1)
            i = run[-1] + 1
            line = [Vector(metres(place(k, side * (edges[k % n] - 3.25), .3))) for k in (*run, run[-1] + 1)]
            lay_tape(g, "#efe6cf" if g == "work" else "#e9edf2" if g else "#f3eee0", line)
    for i in range(13, n, 26):
        z = points[i][2]
        if not all(abs(points[(i + d) % n][2] - z) < .5 for d in (-1, 1)):
            continue
        g = level(z)
        on_keys = z > 395 and points[i][1] < lid["y1"] and lid["x0"] - 40 < points[i][0] < lid["x1"] + 40
        wet = any(s["k"] == "sheet" and math.hypot(points[i][0] - sum(p[0] for p in s["p"]) / len(s["p"]), points[i][1] - sum(p[1] for p in s["p"]) / len(s["p"])) < 150 for s in shapes)
        if on_keys or wet and g:
            continue
        # An arrow in three strips of orange tape.
        (x0, y0, z0), (x1, y1, _) = place(i - 1, 0, .3), place(i + 2, 0, .3)
        way = Vector((x1 - x0, y1 - y0, 0)).normalized()
        across, tip = Vector((-way.y, way.x, 0)), Vector((x1, y1, z0))
        point = lambda back, aside: Vector(metres(tip - way * back + across * aside))
        tape(g, "#e8912c", point(58, 0), point(5, 0), 8.5 * U, .0004, pick.random())
        for k, aside in enumerate((-1, 1)):
            tape(g, "#e8912c", point(31, aside * 28), point(-1, -aside * 2.5), 8.5 * U, .0007 + .0003 * k, pick.random())
    for g in [k for k in strips if not isinstance(k, tuple)]:
        obj = Maker("Road tape", g).add(strips[g][0], "tape", "#ffffff", smooth=False, own_uv=True, as_drawn=True)
        obj["lies"] = True
        tint = obj.data.color_attributes["Tint"].data
        for p, c in zip(obj.data.polygons, strips[g, "tint"]):
            for k in p.loop_indices:
                tint[k].color = (*c, 1)


def lid_back():
    """The laptop's screen: its shell and the black glass round the picture, which the game draws."""
    lid = data["laptop"]
    m = Maker("Laptop lid", "work")
    m.at = Matrix.Translation(((lid["x0"] + lid["x1"]) / 2 * U, -lid["y"] * U, lid["z"] * U)) @ Matrix.Rotation(lid["lean"], 4, "X")
    w, high = (lid["x1"] - lid["x0"]) * U, lid["high"] * U
    # Laid flat it reaches away from the hinge; the turn then stands it up.
    m.box("alloy", "#c3c6cb", (w, high, .0050), (0, high / 2, -.0052), .0018, steps=2, corner=.012)
    m.box("glass", "#0a0b0e", (w - .004, high - .004, .0004), (0, high / 2, -.0002), 0, corner=.010)


# ------------------------------------------------------------------ build
def build():
    lost = set()
    for s in shapes:
        if s["n"] == "Laptop lid":
            continue
        m = Maker(s["n"], s.get("g"), s.get("x", 0), s.get("y", 0), s.get("z0", 0), s.get("heading", 0))
        size = (2 * s["halfX"] * U, 2 * s["halfY"] * U, (s["z1"] - s["z0"]) * U) if "halfX" in s else (0, 0, 0)
        make = MODELS.get(s["n"])
        if not make:
            lost.add(s["n"])
        (make or plain)(m, s, *size)
    lid_back()
    road_marks()
    print("Still plain:", ", ".join(sorted(lost)))


def join():
    """One mesh for each group that fades together, its pictures laid and its corners rounded by the light."""
    bpy.context.view_layer.update()
    groups = {}
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH":
            kit.box_project(o)
            if o.data.uv_layers.get("UVMap") is None:
                o.data.uv_layers.new(name="UVMap")
            if "tex" not in FINISHES[o.data.materials[0].name]:                # no picture to lay: one place for all, so corners can be shared
                o.data.uv_layers["UVMap"].data.foreach_set("uv", [0.0] * (2 * len(o.data.loops)))
            groups.setdefault(("lies." if o.get("lies") else "room.") + o["group"], []).append(o)
    out = []
    for g, members in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in members:
            o.select_set(True)
        bpy.context.view_layer.objects.active = members[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = o.data.name = g
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        normals = o.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=normals.name)
        out.append(o)
    return [o for o in out if o.name.startswith("room.")], [o for o in out if o.name.startswith("lies.")]


def lay_down(room, lying):
    """What lies flat on something is lit as that is: it takes its place in the light picture from what is under it, and
    joins the room. Too thin to have any of its own, it would otherwise be baked from a dot or two."""
    corners, uvs, tris = [], [], []
    for o in room:
        layer = o.data.uv_layers["Lightmap"].data
        o.data.calc_loop_triangles()
        for t in o.data.loop_triangles:
            if t.normal.z > .9:
                tris.append([len(corners) + k for k in range(3)])
                corners += [o.data.vertices[i].co.copy() for i in t.vertices]
                uvs += [Vector((*layer[i].uv, 0)) for i in t.loops]
    tree = BVHTree.FromPolygons(corners, tris)
    for o in lying:
        light = o.data.uv_layers.new(name="Lightmap")
        for p in o.data.polygons:
            middle, held = Vector(p.center), None
            for loop in p.loop_indices:
                v = o.data.vertices[o.data.loops[loop].vertex_index].co
                spot, _, at, _ = tree.ray_cast(v + Vector((0, 0, .0012)), Vector((0, 0, -1)), .03)
                if spot is None:
                    spot, _, at, _ = tree.find_nearest(v)
                light.data[loop].uv = barycentric_transform(spot, *(corners[i] for i in tris[at]), *(uvs[i] for i in tris[at])).xy
                if held is None:
                    held, (a, b, c) = light.data[loop].uv.copy(), tris[at]
                    scale = max((uvs[i] - uvs[k]).length / max(1e-6, (corners[i] - corners[k]).length) for i, k in ((a, b), (b, c), (c, a)))
            # A piece half on one thing and half on another would be stretched right across the picture.
            here = lambda k: o.data.vertices[o.data.loops[k].vertex_index].co
            if any((light.data[k].uv - held).length > 1.6 * scale * (here(k) - here(p.loop_indices[0])).length + .002 for k in p.loop_indices):
                for k in p.loop_indices:
                    light.data[k].uv = held
        under = bpy.data.objects["room." + o.name[len("lies."):]]
        bpy.ops.object.select_all(action="DESELECT")
        o.hide_render = False
        o.select_set(True)
        under.select_set(True)
        bpy.context.view_layer.objects.active = under
        bpy.ops.object.join()


def islands(bm, layer):
    """The pieces the light picture is cut into."""
    seen = set()
    for start in bm.faces:
        if start in seen:
            continue
        island, stack = [], [start]
        seen.add(start)
        while stack:
            f = stack.pop()
            island.append(f)
            for loop in f.loops:
                for other in loop.edge.link_loops:
                    near = other.face
                    if near in seen or near is f:
                        continue
                    if (loop[layer].uv - other.link_loop_next[layer].uv).length < 1e-6 and (loop.link_loop_next[layer].uv - other[layer].uv).length < 1e-6:
                        seen.add(near)
                        stack.append(near)
        yield island


def widen(objects, least=2.4):
    """An edge a millimetre wide falls between the dots of the light picture, and shows as a black line: give every piece
    at least a couple of dots each way."""
    count = 0
    for o in objects:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer = bm.loops.layers.uv["Lightmap"]
        for island in islands(bm, layer):
            loops = [loop for f in island for loop in f.loops]
            uv = np.array([loop[layer].uv[:] for loop in loops])
            low, size = uv.min(axis=0), np.maximum(np.ptp(uv, axis=0), 1e-7)
            grow = np.maximum(1, least / SIZE / size)
            if (grow > 1).any():
                count += 1
                for loop, p in zip(loops, uv):
                    loop[layer].uv = low + (p - low) * grow
        bm.to_mesh(o.data)
        bm.free()
    print("Thin pieces widened in the light picture:", count)


def pack_light(objects):
    """Where each face finds its light: every face its share of one picture, more for what cars drive on."""
    for o in objects:
        o.data.uv_layers.new(name="Lightmap")
        o.data.uv_layers.active = o.data.uv_layers["Lightmap"]
        o.data.uv_layers["UVMap"].active_render = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=0, area_weight=.5, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    # The undersides are never seen and the walls hardly: they get less.
    for o in objects:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer = bm.loops.layers.uv["Lightmap"]
        for island in islands(bm, layer):
            area = sum(f.calc_area() for f in island)
            up = sum(f.normal.z * f.calc_area() for f in island) / max(area, 1e-12)
            share = .12 if up < -.5 else .6 if up < .4 else 1
            if o.name == "room." and area > 12:
                share *= .75                                 # the floor: big, and evenly lit
            for f in island:
                for loop in f.loops:
                    loop[layer].uv *= share
        bm.to_mesh(o.data)
        bm.free()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    pack = lambda: bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=2.2 / SIZE, shape_method="AABB")
    pack()
    bpy.ops.object.mode_set(mode="OBJECT")
    widen(objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    pack()
    bpy.ops.object.mode_set(mode="OBJECT")


# ------------------------------------------------------------------ light
def bake(objects):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"                              # baking on an Apple graphics chip crashes Blender 4.2
    scene.cycles.samples = SAMPLES
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 5
    image = bpy.data.images.new("OfficeLight", SIZE, SIZE, float_buffer=True, alpha=False)
    added, relief = [], []
    for mat in {slot.material for o in objects for slot in o.material_slots}:
        nt = mat.node_tree
        for link in [l for l in nt.links if l.to_socket.name == "Normal" and l.to_node.type == "BSDF_PRINCIPLED"]:
            relief.append((nt, link.from_socket, link.to_socket))
            nt.links.remove(link)
        # Bare metal takes no diffuse light, so it would bake black: bake it as paint.
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        for link in list(bsdf.inputs["Metallic"].links):
            relief.append((nt, link.from_socket, link.to_socket))
            nt.links.remove(link)
        bsdf["metal"] = bsdf.inputs["Metallic"].default_value
        bsdf.inputs["Metallic"].default_value = 0
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image
        nt.nodes.active = node
        added.append((nt, node, bsdf))
    settings = scene.render.bake
    settings.use_pass_color, settings.margin, settings.target = False, 4, "IMAGE_TEXTURES"
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    world = scene.world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs[0].default_value = (*SKY_COLOUR, 1)
    lamp = bpy.data.lights.new("Sun", "SUN")
    lamp.energy, lamp.color, lamp.angle = SUN * math.pi, SUN_COLOUR, .02
    sun = bpy.data.objects.new("Sun", lamp)
    x, up, y = track["toSun"]
    sun.rotation_euler = Vector((x, -y, up)).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    # Big windows on the player's side give the soft light a direction.
    glow = bpy.data.lights.new("Window", "AREA")
    glow.shape, glow.size, glow.size_y, glow.energy, glow.color = "RECTANGLE", 5.5, 2.2, 95, (.93, .97, 1)
    window = bpy.data.objects.new("Window", glow)
    window.location = (4.6, -4.2, 2.6)
    window.rotation_euler = (window.location - Vector((-.6, .4, .3))).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(window)
    total = np.zeros((SIZE, SIZE, 3), np.float32)
    for name, sky, sun_on, passes in (("sky", SKY, False, {"DIRECT", "INDIRECT"}), ("bounced sun", 0, True, {"INDIRECT"})):
        background.inputs[1].default_value = sky
        sun.hide_render, window.hide_render = not sun_on, sun_on
        print(f"Baking {name}: {SIZE}px, {SAMPLES} samples", flush=True)
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, uv_layer="Lightmap")
        kit.denoise_image(image)
        total += np.array(image.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[::-1, :, :3]
    for nt, node, bsdf in added:
        nt.nodes.remove(node)
        bsdf.inputs["Metallic"].default_value = bsdf["metal"]
    for nt, a, b in relief:
        nt.links.new(a, b)
    sun.hide_render = window.hide_render = False
    background.inputs[1].default_value = SKY
    return total


def light_along(objects, light):
    """The soft light on the ground at every fourth point of the road, for whatever drives there."""
    tris, uvs = [], []
    for o in objects:
        mesh, layer = o.data, o.data.uv_layers["Lightmap"].data
        mesh.calc_loop_triangles()
        for t in mesh.loop_triangles:
            if t.normal.z > .5:
                tris.append([mesh.vertices[i].co[:] for i in t.vertices])
                uvs.append([layer[i].uv[:] for i in t.loops])
    a, b, c = np.array(tris).transpose(1, 0, 2)
    uvs = np.array(uvs)
    area = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    area = np.where(np.abs(area) < 1e-12, 1e-12, area)
    out = []
    for x, y, z in track["points"][::4]:
        px, py, pz = x * U, -y * U, z * U
        u = ((b[:, 1] - c[:, 1]) * (px - c[:, 0]) + (c[:, 0] - b[:, 0]) * (py - c[:, 1])) / area
        v = ((c[:, 1] - a[:, 1]) * (px - c[:, 0]) + (a[:, 0] - c[:, 0]) * (py - c[:, 1])) / area
        h = u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2]
        inside = (u > -1e-4) & (v > -1e-4) & (u + v < 1 + 1e-4) & (h < pz + .012) & (h > pz - .3)
        if not inside.any():
            out.append(out[-1] if out else [.5, .5, .5])
            continue
        k = np.flatnonzero(inside)[np.argmax(h[inside])]
        s, t = uvs[k][0] * u[k] + uvs[k][1] * v[k] + uvs[k][2] * (1 - u[k] - v[k])
        out.append([round(float(n), 3) for n in light[min(SIZE - 1, int((1 - t) * SIZE)), min(SIZE - 1, int(s * SIZE))]])
    return out


def render_env():
    """The room all round, seen from over the first desk, with the ceiling and tall windows that the game never shows."""
    scene = bpy.context.scene
    extra = []

    def pane(name, corners, colour, strength):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        mat.node_tree.nodes.clear()
        emit, out = mat.node_tree.nodes.new("ShaderNodeEmission"), mat.node_tree.nodes.new("ShaderNodeOutputMaterial")
        emit.inputs[0].default_value, emit.inputs[1].default_value = (*colour, 1), strength
        mat.node_tree.links.new(emit.outputs[0], out.inputs[0])
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(corners, [], [tuple(range(len(corners)))])
        mesh.materials.append(mat)
        o = bpy.data.objects.new(name, mesh)
        o.visible_shadow = o.visible_diffuse = False
        scene.collection.objects.link(o)
        extra.append(o)
    x0, x1, y0, y1, top = -3.4, 3.6, -2.8, 2.7, 2.5
    pane("Ceiling", [(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], (1, .97, .92), .55)
    for a, b in (((x0, y1), (x1, y1)), ((x0, y0), (x0, y1)), ((x0, y0), (x1, y0)), ((x1, y0), (x1, y1))):
        low = 2.4 if a[1] == b[1] == y1 or a[0] == b[0] == x0 else 0
        pane("Upper wall", [(*a, low), (*b, low), (*b, top), (*a, top)], (.92, .88, .80), .34)
    for i in range(4):                                       # tall panes with bars between, right and in front
        y = y0 + .35 + i * 1.25
        for z in (.35, 1.35):
            pane("Pane", [(x1 - .02, y, z), (x1 - .02, y + 1.12, z), (x1 - .02, y + 1.12, z + .92), (x1 - .02, y, z + .92)], (.90, .96, 1), 7)
            x = x0 + 1.9 + i * 1.25
            pane("Pane", [(x, y0 + .02, z), (x + 1.12, y0 + .02, z), (x + 1.12, y0 + .02, z + .92), (x, y0 + .02, z + .92)], (.90, .96, 1), 5)
    # The game's camera looks down 20 degrees off vertical, so whatever lies flat mirrors the ceiling 20 degrees the other
    # way. A skylight in four panes hangs just off that spot: it slides over coffee, glass and car roofs as they go by.
    for i in range(2):
        for k in range(2):
            x, y = -3.22 + i * .40, 1.72 + k * .40
            pane("Pane", [(x, y, top - .02), (x + .38, y, top - .02), (x + .38, y + .38, top - .02), (x, y + .38, top - .02)], (.93, .97, 1), 3.2)
    cam_data = bpy.data.cameras.new("_Env")
    cam_data.type, cam_data.panorama_type = "PANO", "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("_Env", cam_data)
    spot = data["hazards"]["cradle"]
    cam.location = (spot["x"] * U + .35, -spot["y"] * U, spot["z"] * U + .30)
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1024, 512, 100
    scene.cycles.samples, scene.cycles.use_denoising = 32 if QUICK else 96, True
    scene.view_settings.view_transform = "Standard"
    raw = os.path.join(tempfile.gettempdir(), "office-env.exr")
    scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "16"
    scene.render.filepath = raw
    print("Rendering the panorama", flush=True)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(raw, check_existing=False)
    w, h = image.size
    pixels = np.array(image.pixels[:], np.float32).reshape(h, w, 4)
    os.remove(raw)
    rgb = pixels[::-1, :, :3].copy()
    # Below the horizon it sees the one notebook beside it: grey that, or all the chrome in the room turns blue.
    low = rgb[h // 2:]
    low += (low.mean(axis=2, keepdims=True) - low) * .65
    kit.save_rgbm(os.path.join(OUT, "office-env.webp"), rgb)
    for o in (cam, *extra):
        bpy.data.objects.remove(o)


def export(objects):
    for o in objects:                                        # what no camera sees from above need not be sent
        bm = bmesh.new()
        bm.from_mesh(o.data)
        hidden = [f for f in bm.faces if f.normal.z < -.6]
        bmesh.ops.delete(bm, geom=hidden, context="FACES")
        bm.to_mesh(o.data)
        bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    path = os.path.join(OUT, "office-room.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_vertex_color="MATERIAL", export_image_format="WEBP", export_image_quality=84, export_lights=False, export_cameras=False)
    kit.slim_glb(path)
    tighten(path)
    print(f"Room: {os.path.getsize(path) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in objects)} faces, {len(objects)} groups")


def only_used(doc, views):
    """Leave out the lists that no mesh or picture refers to any more, and number the rest again."""
    prims = [p for m in doc["meshes"] for p in m["primitives"]]
    kept = sorted({k for p in prims for k in (p["indices"], *p["attributes"].values())})
    place = {k: i for i, k in enumerate(kept)}
    for p in prims:
        p["indices"] = place[p["indices"]]
        p["attributes"] = {name: place[k] for name, k in p["attributes"].items()}
    doc["accessors"] = [doc["accessors"][k] for k in kept]
    holders = [*doc["accessors"], *doc.get("images", [])]
    held = sorted({h["bufferView"] for h in holders})
    place = {k: i for i, k in enumerate(held)}
    for h in {id(h): h for h in holders}.values():
        h["bufferView"] = place[h["bufferView"]]
    doc["bufferViews"] = [doc["bufferViews"][k] for k in held]
    return [views[k] for k in held]


def tighten(path):
    """Leave out what faces away from the game's camera, and store colours and corners as 16-bit numbers in place of full floats."""
    with open(path, "rb") as f:
        raw = f.read()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + length]), raw[28 + length:]
    views = [bytes(blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in doc["bufferViews"]]
    # Things of the same shape share their lists of corners in the file: give each its own, since the next step renumbers them.
    taken = set()
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        for holder, key in [(prim, "indices"), *((prim["attributes"], k) for k in prim["attributes"])]:
            accessor = doc["accessors"][holder[key]]
            if holder[key] in taken or accessor["bufferView"] in {doc["accessors"][k]["bufferView"] for k in taken}:
                views.append(views[accessor["bufferView"]])
                doc["bufferViews"].append(dict(doc["bufferViews"][accessor["bufferView"]]))
                doc["accessors"].append(dict(accessor, bufferView=len(views) - 1))
                holder[key] = len(doc["accessors"]) - 1
            taken.add(holder[key])
    for prim in (p for m in doc["meshes"] for p in m["primitives"]):
        if "tex" not in FINISHES[doc["materials"][prim["material"]]["name"]]:
            prim["attributes"].pop("TEXCOORD_0", None)       # it has no picture, so where one would lie need not be sent
    views = only_used(doc, views)
    kit.drop_unseen(doc, views)
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            accessor = doc["accessors"][prim["attributes"]["COLOR_0"]]
            if accessor["componentType"] == 5126:
                wide = 4 if accessor["type"] == "VEC4" else 3
                values = np.frombuffer(views[accessor["bufferView"]], "<f4").reshape(-1, wide)
                packed = np.full((len(values), 4), 65535, "<u2")
                packed[:, :wide] = np.round(np.clip(values, 0, 1) * 65535)
                views[accessor["bufferView"]] = packed.tobytes()
                accessor.update(componentType=5123, normalized=True, type="VEC4")
                accessor.pop("min", None)
                accessor.pop("max", None)
                doc["bufferViews"][accessor["bufferView"]]["byteStride"] = 8
        # Where its corners are, in 16-bit steps of a cube round the mesh (a tenth of a millimetre at most): its node carries the cube.
        places = [doc["accessors"][prim["attributes"]["POSITION"]] for prim in mesh["primitives"]]
        spots = [np.frombuffer(views[a["bufferView"]], "<f4").reshape(-1, 3).astype(np.float64) for a in places]
        low = np.min([p.min(axis=0) for p in spots], axis=0)
        size = float(np.max([p.max(axis=0) for p in spots] - low))
        for accessor, p in zip(places, spots):
            packed = np.zeros((len(p), 4), "<u2")
            packed[:, :3] = np.round((p - low) / size * 65535)
            views[accessor["bufferView"]] = packed.tobytes()
            doc["bufferViews"][accessor["bufferView"]]["byteStride"] = 8
            accessor.update(componentType=5123, normalized=True, min=packed[:, :3].min(axis=0).tolist(), max=packed[:, :3].max(axis=0).tolist())
        (node,) = [n for n in doc["nodes"] if n.get("mesh") == doc["meshes"].index(mesh)]
        assert not {"translation", "rotation", "scale", "matrix"} & set(node), "the room's meshes are exported where they stand"
        node.update(translation=low.tolist(), scale=[size] * 3)
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted({*doc.get(key, []), "KHR_mesh_quantization"})
    out = bytearray()
    for view, part in zip(doc["bufferViews"], views):
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(part)
        out += part
    out += b"\0" * (-len(out) % 4)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text
                + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))


def layout_mark():
    """Which layout the art was built from: test/office.test.mjs compares it with the track file."""
    return hashlib.sha256(json.dumps([data[k] for k in ("shapes", "laptop", "kinds", "edges")], separators=(",", ":"), sort_keys=True).encode()).hexdigest()[:16]


bpy.ops.wm.read_factory_settings(use_empty=True)
build()
if "--save" in ARGS:
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "office.blend"), compress=True)
room, lying = join()
for o in lying:
    o.hide_render = True
pack_light(room)
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = kit.load_light(os.path.join(OUT, "office-lightmap.webp"))[::-1]
    SIZE = light.shape[0]
else:
    light = np.maximum(bake(room), .06)                      # nowhere is quite black: what stands over the road fades to let a car be seen
    kit.save_light(os.path.join(OUT, "office-lightmap.webp"), light)
lay_down(room, lying)
if not QUICK:                                                # a draft keeps the reflections it has
    render_env()
json.dump({"layout": layout_mark(), "every": 4, "light": light_along(room, light)}, open(os.path.join(OUT, "office-light.json"), "w"), separators=(",", ":"))
export(room)
