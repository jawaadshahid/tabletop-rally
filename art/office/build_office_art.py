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
SKY, SKY_COLOUR = .80, (.90, .95, 1)

# ------------------------------------------------------------------ materials
# finish: picture, metres it covers, roughness times, metal, how it lies (box_project in export_garage.py), relief.
# Every finish takes its colour from the model's own vertex colours, so one material does for many things.
FINISHES = {
    "walnut": dict(tex="walnut", tile=.95, uv="", relief=.6),
    "planks": dict(tex="planks", tile=1.55, uv="", relief=.7),
    "rug": dict(tex="rug", tile=.42, uv="", relief=1),
    "wall": dict(tex="roller", tile=.35, uv="", relief=.16),
    "card": dict(tex="card", tile=.16, uv="vary", relief=.7),
    "pages": dict(tex="pages", tile=.09, uv="grain", relief=.8),
    "board": dict(tex="cardboard", tile=.6, uv="vary", relief=.7),
    "timber": dict(tex="planks", tile=.9, uv="grain", relief=.4),
    "plastic": dict(tex="plastic", tile=.35, uv="vary", relief=.35, shine=.85),
    "gloss": dict(rough=.16),
    "glass": dict(rough=.05),
    "satin": dict(rough=.42),
    "cloth": dict(tex="fabric", tile=.12, uv="vary", relief=.7),
    "alloy": dict(rough=.34, metal=.85),
    "steel": dict(tex="steel", tile=.4, uv="grain", metal=.9, relief=.4),
    "chrome": dict(rough=.08, metal=1),
    "liquid": dict(rough=.06),
    "tape": dict(tex="masking", tile=.3, uv="own", relief=.7),
}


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
class Maker:
    """Builds one thing in its own space: metres, x along its width, y away from the player, z up, from the middle of its foot."""

    def __init__(self, name, group, x=0, y=0, z=0, heading=0):
        self.name, self.group, self.parts = name, group, 0
        self.at = Matrix.Translation((x * U, -y * U, z * U)) @ Matrix.Rotation(-heading, 4, "Z")
        self.random = random.Random(zlib.crc32(f"{name}{x:.0f}{y:.0f}".encode()))

    def add(self, bm, material, colour, at=(0, 0, 0), turn=(0, 0, 0), smooth=True, own_uv=False):
        mesh = bpy.data.meshes.new(self.name)
        if len(bm.faces) > 1:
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

    def turned(self, material, colour, profile, at=(0, 0, 0), turn=(0, 0, 0), sides=28):
        """Something round: `profile` is its outline from the middle of its foot upwards, as (radius, height)."""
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
        obj = self.add(bm, material, colour, at, turn)
        p, q = Vector(profile[0]), Vector(profile[-1])
        obj["axle"] = (0, 0, 0, 0, 0, 1)
        return obj

    def rod(self, material, colour, a, b, radius, sides=12, soft=0.0):
        a, b = Vector(a), Vector(b)
        long = (b - a).length
        way = (b - a).to_track_quat("Z", "Y").to_euler()
        soft = soft or radius * .3
        return self.turned(material, colour, [(0, 0), (radius - soft, 0), (radius, soft), (radius, long - soft), (radius - soft, long), (0, long)], a, way, sides)

    def pebble(self, material, colour, size, at=(0, 0, 0), square=.55, turn=(0, 0, 0)):
        """A smooth shape between an egg and a box, flat underneath."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=7, use_grid_fill=True)
        for v in bm.verts:
            c = v.co
            v.co = c * (1 - square) / max(c.length, 1e-6) + c * square * (1 / max(1, (abs(c.x) ** 4 + abs(c.y) ** 4 + abs(c.z) ** 4) ** .25))
            v.co = Vector((v.co.x * size[0] / 2, v.co.y * size[1] / 2, max(0, (v.co.z + .35) / 1.35) * size[2]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        return self.add(bm, material, colour, at, turn)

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
        gilt = "#e8cf94" if sum(linear(colour)) < 1.1 else "#4a3a2c"
        m.box("satin", gilt, (w * .42, .0004, h * .22), (-w * .08, spine * (d / 2 + .0001), lift + h * .40), 0)
        m.box("satin", gilt, (.003, .0004, h * .8), (w * .40, spine * (d / 2 + .0001), lift + h * .1), 0)
        m.box("satin", gilt, (.003, .0004, h * .8), (-w * .40, spine * (d / 2 + .0001), lift + h * .1), 0)
        # The front board: a ruled border, a title in two lines and the author under it.
        for x in (-1, 1):
            m.box("satin", gilt, (.0008, d * .80, .0002), (x * w * .455, 0, lift + h), 0)
        for y in (-1, 1):
            m.box("satin", gilt, (w * .91, .0008, .0002), (0, y * d * .40, lift + h), 0)
        for share, y, tall in ((.50, .14, .10), (.34, -.02, .10), (.20, -.24, .035)):
            m.box("satin", gilt, (w * share, d * tall, .0002), (0, d * y, lift + h), 0)


@model("Work desk", "Side desk")
def desk_top(m, s, w, d, h):
    m.box("walnut", "#dcd6d2", (w, d, h), soft=.005, steps=3)


@model("Gaming desk", "Gaming side desk")
def dark_top(m, s, w, d, h):
    m.box("timber", "#565b68", (w, d, h), soft=.004, steps=2)


@model("Desk leg")
def leg(m, s, w, d, h):
    m.box("satin", "#2a2826", (w, d, h), soft=.004, steps=2)
    m.box("satin", "#171614", (w * 1.02, d * 1.02, .012), soft=.002)


@model("Floor")
def floor(m, s, w, d, h):
    m.box("planks", "#ffffff", (w, d, h), soft=0)


@model("Rug")
def rug(m, s, w, d, h):
    m.box("rug", "#7f90a6", (w, d, .0012), soft=0)
    for side in (-1, 1):                                   # a pale border and its bound edge
        m.box("rug", "#d8d2c4", (w - .10, .025, .0004), (0, side * (d / 2 - .07), .0012), 0)
        m.box("rug", "#d8d2c4", (.025, d - .115, .0004), (side * (w / 2 - .0625), 0, .0012), 0)


@model("Wall.back", "Wall.left")
def wall(m, s, w, d, h):
    m.box("wall", "#e6ded0", (w, d, h), soft=0)
    along = w > d                                          # a skirting board on the side that faces the room
    if along:
        m.box("satin", "#f4f0e8", (w, .014, .09), (0, -d / 2 - .007, 0), .004, steps=2)
    else:
        m.box("satin", "#f4f0e8", (.014, d, .09), (w / 2 + .007, 0, 0), .004, steps=2)


@model("Skirting.right", "Skirting.front")
def skirting(m, s, w, d, h):
    m.box("satin", "#f4f0e8", (w, d, h), soft=.006, steps=2)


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
    m.box("satin", "#8b3b30", (w - .010, .0012, .0002), (0, d / 2 - .009, .0008), 0)
    for i in range(3):
        m.box("satin", "#565a63", (w * (.62, .70, .40)[i], .0014, .0002), (-w * (.10, .06, .21)[i], d * .10 - i * .012, .0008), 0)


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
    for i in range(3):
        m.box("satin", "#33507a", (w * (.62, .5, .3)[i], .0016, .0002), (-w * (.08, .14, .24)[i], d * (.24 - .15 * i), h + .0008), 0)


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
    rim = [Vector((x * U, -y * U, z * U)) for x, y, z in s["p"]]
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
    thin, deep = ((.50, .27, .12), (.13, .060, .028)) if coffee else ((.80, .92, .22), (.60, .80, .03))
    obj = m.add(bm, "liquid", deep)
    if sum(p.normal.z * p.area for p in obj.data.polygons) < 0:
        obj.data.flip_normals()
    tint, reach = obj.data.color_attributes["Tint"].data, max((p - middle).length for p in rim)
    for loop in obj.data.loops:
        p = obj.data.vertices[loop.vertex_index].co
        share = min(1, max(0, (p.z - middle.z - .0002) / .0026)) ** 1.5
        tint[loop.index].color = (*linear([a + (b - a) * share for a, b in zip(thin, deep)]), 1)
    pick = random.Random(7 if coffee else 3)
    for _ in range(7):                                     # and the drops that got away
        a, r = pick.uniform(0, 6.28), pick.uniform(.0016, .0052)
        spot = middle + Vector((math.cos(a), math.sin(a), 0)) * reach * pick.uniform(1.04, 1.32)
        m.turned("liquid", thin if r < .003 else [(a + b) / 2 for a, b in zip(thin, deep)], [(r, .0001), (r * .9, r * .16), (r * .6, r * .28), (0, r * .34)], (spot.x, spot.y, middle.z), sides=16)


@model("Drawer")
def drawer(m, s, w, d, h):
    m.box("timber", "#f3dcb6", (w, d, h), soft=.001)


@model("Drawer side")
def drawer_side(m, s, w, d, h):
    m.box("timber", "#e8cda2", (w, d, h), soft=.002)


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
    material, tint, thick = {"#d9564a": ("card", "#c4513f", .0035), "#aeb6bd": ("steel", "#ffffff", .003), "#e36f4a": ("card", "#e2683f", .003),
                             "#d6a868": ("timber", "#f0cf9e", .02), "#d9b44a": ("timber", "#e8c56a", .008)}.get(colour, ("card", colour, .003))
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

    slab(material, tint, (0, 1), (0, 1), -thick, 0)
    if colour == "#d9564a":                                # a folder: papers peep out, a tab, a crease down the spine
        slab("pages", "#f6f1e6", (.03, .985), (.03, 1.012), -thick - .0018, -thick, 0)
        slab(material, toned(tint, .93), (0, 1), (0, .985), -thick - .0045, -thick - .002)
        slab(material, tint, (.62, .84), (.99, 1.055), -thick, -.0002)
        slab("satin", toned(tint, .72), (0, 1), (.052, .056), 0, .0002, 0)
        slab("satin", "#f2ead8", (.10, .36), (.80, .90), 0, .0003, 0)
    elif colour == "#aeb6bd":                              # a steel ruler, marked along both edges
        for i in range(1, 80):
            deep = .11 if i % 10 == 0 else .075 if i % 5 == 0 else .045
            slab("satin", "#23272d", (i / 80 - .0007, i / 80 + .0007), (.004, deep), 0, .00015, 0)
            slab("satin", "#23272d", (i / 80 - .0007, i / 80 + .0007), (1 - deep, .996), 0, .00015, 0)
    elif colour == "#e36f4a":                              # a poster: a sun over hills
        slab("card", "#f3e3c3", (.04, .96), (.05, .95), 0, .0002, 0)
        for i, (c, u0, u1) in enumerate((("#e98f4e", .10, .42), ("#d2603f", .46, .62), ("#7f3b45", .64, .78), ("#3a2f4d", .80, .93))):
            slab("card", c, (u0, u1), (.09, .91), .0002, .0004, 0)


# What stands along the road's hard edges: things a desk has plenty of.
SPINES = ("#a63d33", "#d39a35", "#35608f", "#3f7a56", "#e4dac6", "#6b4d86", "#24303f", "#c26a4a")


@model("Edge block")
def edge_block(m, s, w, d, h):
    pick = m.random.randrange(1000)
    colour = toned(s["c"], .95, .16)
    if w > .12:                                            # one or two books
        if h > .058:
            first = h * m.random.uniform(.42, .58)
            book(m, colour, w, d, first, spine=-1 if pick % 2 else 1)
            other = SPINES[pick % len(SPINES)]
            m2 = w * m.random.uniform(.86, .98), d * .96
            book(m, other, *m2, h - first, first, spine=1 if pick % 3 else -1)
        else:
            book(m, colour, w, d, h, spine=-1 if pick % 2 else 1)
    elif w > .08:                                          # a box of something from the stationer's
        if pick % 2:
            m.box("card", colour, (w, d, h * .62), soft=.0016)
            m.box("card", toned(s["c"], .82, .16), (w + .0016, d + .0016, h * .40), (0, 0, h * .60), .0018)
            m.box("card", "#f4eee0", (w * .56, d * .56, .0004), (0, 0, h), 0)
            m.box("satin", toned(s["c"], .6, .1), (w * .36, .003, .0002), (0, d * .06, h + .0004), 0)
            m.box("satin", "#4b4f58", (w * .24, .002, .0002), (0, -d * .06, h + .0004), 0)
        else:
            book(m, colour, w, d, h * .5, spine=-1)
            book(m, SPINES[(pick // 7) % len(SPINES)], w * .94, d * .94, h * .5, h * .5, spine=1)
    elif pick % 3 == 0:                                    # a block of notes
        m.box("pages", colour, (w, d, h * .7), soft=.0006)
        m.box("pages", toned(s["c"], 1.15, .3), (w * .98, d * .98, h * .3), (.001, -.001, h * .7), .0006)
    elif pick % 3 == 1:                                    # an ink bottle's carton
        m.box("card", colour, (w, d, h), soft=.0014)
        m.box("card", "#f4eee0", (w * 1.004, d * 1.004, h * .34), (0, 0, h * .33), 0)
    else:                                                  # a wooden block
        m.box("timber", toned(s["c"], 1.1, .1), (w, d, h), soft=.004, steps=2)


# Things further round the lap, still simple: a finish and softened edges, until their turn comes.
PLAIN = {
    "Books": "book", "Paper stack": "pages", "Paper ream": "pages", "Magazines": "pages", "Suitcase": "cloth", "Schoolbag": "cloth", "Trainers": "cloth", "Rolled rug": "cloth",
    "Tripod bag": "cloth", "Archive box": "board", "Long box": "board", "Paper sack": "board", "Cable box": "card", "Console box": "card", "Game box": "card", "Game cases": "plastic",
    "Box file": "card", "Box files": "card", "Ink box": "card", "Storage box": "plastic", "Cabinet": "satin", "Drawer unit": "timber", "Toy crate": "timber", "Subwoofer": "plastic",
    "Guitar case": "plastic", "Shredder": "plastic", "Printer": "satin", "Printer lid": "satin", "Gaming PC": "satin", "Monitor": "satin", "Monitor picture": "glass", "Rolled blind": "cloth",
    "Rolled projector screen": "satin", "Gaming keyboard": "satin", "Key": "satin", "Controller": "satin", "Speaker": "plastic",
}


def plain(m, s, w, d, h):
    kind, colour = PLAIN.get(s["n"], "satin"), toned(s["c"], .97, .14)
    if s["k"] == "can":
        r, soft = w / 2, min(.003, h * .1)
        return m.turned(kind, colour, [(0, 0), (r - soft, 0), (r, soft), (r, h - soft), (r - soft, h), (0, h)], sides=32)
    if kind == "book":
        n = max(1, round(h / .045))
        for i in range(n):
            across = w < d
            obj = Maker(s["n"], s.get("g"), s["x"], s["y"], s["z0"] + i * (s["z1"] - s["z0"]) / n, s["heading"] + (math.pi / 2 if across else 0))
            book(obj, [colour, *SPINES][(i * 3) % 9], *((d, w) if across else (w, d)), h / n, spine=1 if across else -1)
        return None
    return m.box(kind, colour, (w, d, h), soft=min(.004, .1 * min(w, d, h)), steps=1)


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
    tapes = {}
    for i in range(n):
        z = points[i][2]
        if not all(abs(points[(i + d) % n][2] - z) < .5 for d in (-1, 1)):
            continue
        g = level(z)
        if g == "game" and abs(z - .7 * 545) > 1:
            continue
        colour = "#efe6cf" if g == "work" else "#e9edf2" if g else "#f3eee0"
        for side, at in ((-1, 0), (1, 1)):
            if kinds[i][at] != "T":
                continue
            ends = []
            for k in (i, i + 1):
                far = edges[k % n]
                ends.append((far - 6.5, far) if side > 0 else (-far, 6.5 - far))
            (a, b), (c, d) = ends
            quad = [metres(p) for p in (place(i, a), place(i + 1, c), place(i + 1, d), place(i, b))]
            along = i * .04 / .3
            tapes.setdefault((g, colour), []).append((quad, [(along, .02), (along + .04 / .3, .02), (along + .04 / .3, .06), (along, .06)]))
        on_keys = z > 395 and points[i][1] < lid["y1"] and lid["x0"] - 40 < points[i][0] < lid["x1"] + 40
        wet = any(s["k"] == "sheet" and math.hypot(points[i][0] - sum(p[0] for p in s["p"]) / len(s["p"]), points[i][1] - sum(p[1] for p in s["p"]) / len(s["p"])) < 150 for s in shapes)
        if i % 26 == 13 and not on_keys and not (wet and g):
            back, tip, middle = i - 1, i + 2, place(i, 0)
            for side in (-26, 26):
                sheet(g, "satin", "#dd9a34", [metres(p) for p in (place(back, side), place(tip, 0), middle)])
    # Each length of tape is one piece, so that it takes its light in one piece too.
    for (g, colour), quads in tapes.items():
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        for quad, uvs in quads:
            face = bm.faces.new([bm.verts.new(c) for c in quad])
            for loop, uv in zip(face.loops, uvs):
                loop[layer].uv = uv
            face.normal_update()
            if face.normal.z < 0:
                face.normal_flip()
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0002)
        strip = Maker("Road tape", g).add(bm, "tape", colour, own_uv=True)
        for p in strip.data.polygons:                      # each length was turned one way or the other: all face up
            if p.normal.z < 0:
                p.flip()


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
            groups.setdefault(o["group"], []).append(o)
    out = []
    for g, members in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in members:
            o.select_set(True)
        bpy.context.view_layer.objects.active = members[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = o.data.name = "room." + g
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        normals = o.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=normals.name)
        out.append(o)
    return out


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
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=2.2 / SIZE, shape_method="AABB")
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
        low = 1.1 if a[1] == b[1] == y1 or a[0] == b[0] == x0 else 0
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


def tighten(path):
    """Leave out what faces away from the game's camera, and store colours as 16-bit numbers in place of full floats."""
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
            places = doc["accessors"][prim["attributes"]["POSITION"]]
            spots = np.frombuffer(views[places["bufferView"]], "<f4").reshape(-1, 3)
            places.update(min=spots.min(axis=0).tolist(), max=spots.max(axis=0).tolist())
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
room = join()
pack_light(room)
if "--keep-light" in ARGS:
    bpy.context.scene.render.engine = "CYCLES"
    light = kit.load_light(os.path.join(OUT, "office-lightmap.webp"))[::-1]
    SIZE = light.shape[0]
else:
    light = bake(room)
    kit.save_light(os.path.join(OUT, "office-lightmap.webp"), light)
render_env()
json.dump({"layout": layout_mark(), "every": 4, "light": light_along(room, light)}, open(os.path.join(OUT, "office-light.json"), "w"), separators=(",", ":"))
export(room)
