"""How things for the home office are made: its finishes, a Maker that builds one thing in its own space, and some shapes that
many models share. build_office_art.py and desk_things.py use it."""
from contextlib import contextmanager
import json
import math
import os
import random
import zlib

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TEX, GARAGE_TEX = os.path.join(HERE, "textures"), os.path.join(HERE, "..", "garage", "textures")
data = json.load(open(os.path.join(HERE, "..", "..", "src", "assets", "office", "office-track.json")))
U = 1 / data["track"]["unitsPerMetre"]
FRONT, RIGHT, LYING = (math.pi / 2, 0, 0), (math.pi / 2, 0, math.pi / 2), (0, math.pi / 2, 0)     # print that faces the player, or the right; a round thing on its side, along its width
BLACK, COAL = "#17181b", "#26282d"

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
    "cover": dict(tex="covers", rough=.42, tile=1, uv="own"),           # and of the other: make_covers.py
    "glint": dict(rough=.3, clear=.55),
    "tape": dict(tex="masking", tile=.3, uv="own", relief=.7),
}


PRINT = json.load(open(os.path.join(TEX, "print.json")))
COVERS = json.load(open(os.path.join(TEX, "covers.json")))              # book covers and the like: make_covers.py
CLOTH, COVERS = COVERS["books"], COVERS["where"]                        # the colour of each one's spine and back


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
    if not os.path.exists(path):                                              # drawn to the same widths, and free: where there is no macOS
        path = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
    return bpy.data.fonts.load(path, check_existing=True)


def round_enough(radius):
    """How many sides a round thing needs before its corners stop showing: they stand off the circle by a fifth of a millimetre."""
    return max(5, math.ceil(math.pi / math.acos(max(0, 1 - .00019 / max(radius, .0003)))))


class Maker:
    """Builds one thing in its own space: metres, x along its width, y away from the player, z up, from the middle of its foot."""

    def __init__(self, name, group, x=0, y=0, z=0, heading=0):
        self.name, self.group, self.parts, self.names, self.made = name, group, 0, [], []
        self.at = Matrix.Translation((x * U, -y * U, z * U)) @ Matrix.Rotation(-heading, 4, "Z")
        self.view = 3 * math.pi / 4 + heading               # in its own space, which way is up on the driver's screen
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
        self.made.append(obj)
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
        opened, sides = profile[0][0] > 1e-6 or profile[-1][0] > 1e-6, min(sides, round_enough(max(r for r, _ in profile)))
        if profile[0][0] < 1e-6 and profile[-1][0] > 1e-6 and (len(profile) == 2 or max(h for _, h in profile) <= profile[0][1]):
            profile = profile[::-1]                                       # soil in a pot, coffee in a mug: seen from above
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
        (w, d), (x0, y0, x1, y1) = size, PRINT[name] if name in PRINT else COVERS[name]
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        f = bm.faces.new([bm.verts.new((x * w / 2, y * d / 2, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        uvs = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        for i, loop in enumerate(f.loops):
            loop[layer].uv = uvs[(i - spin) % 4]
        return self.add(bm, "print" if name in PRINT else "cover", colour, at, turn, smooth=False, own_uv=True, as_drawn=True)

    def bent(self, name, size, rise, at=(0, 0, 0), n=6, colour="#ffffff"):
        """A printed piece that is not flat: `rise(u)` is how high it stands u of the way along its width."""
        (w, d), (x0, y0, x1, y1) = size, PRINT[name] if name in PRINT else COVERS[name]
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        rows = [[bm.verts.new(((k / n - .5) * w, e * d / 2, rise(k / n))) for e in (-1, 1)] for k in range(n + 1)]
        for k, (a, b) in enumerate(zip(rows, rows[1:])):
            f = bm.faces.new((a[0], b[0], b[1], a[1]))
            for loop, (u, v) in zip(f.loops, ((k, y0), (k + 1, y0), (k + 1, y1), (k, y1))):
                loop[layer].uv = (x0 + (x1 - x0) * u / n, v)
        return self.add(bm, "print" if name in PRINT else "cover", colour, at, smooth=True, own_uv=True, as_drawn=True)

    @contextmanager
    def moved(self, at=(0, 0, 0), turn=0.0, tip=0.0, roll=0.0):
        """Whatever is made inside stands here, turned this way; `tip` lifts its right-hand end, `roll` its far side."""
        was = self.at
        self.at = was @ Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(-tip, 4, "Y") @ Matrix.Rotation(roll, 4, "X")
        yield self
        self.at = was

    def hose(self, material, colour, points, radius, sides=8, closed=False, flat=1.0):
        """A tube along a line: one radius, or one for each point. flat: how high it is for its width."""
        points = [Vector(p) for p in points]
        n = len(points)
        radii = radius if isinstance(radius, (list, tuple)) else [radius] * n
        sides = min(sides, round_enough(max(radii)))
        bm, rings, side = bmesh.new(), [], None
        for i, p in enumerate(points):
            ahead = (points[(i + 1) % n] if closed or i + 1 < n else p) - (points[i - 1] if closed or i else p)
            ahead.normalize()
            if side is None:
                side = ahead.cross(Vector((0, 0, 1))) if abs(ahead.z) < .9 else ahead.cross(Vector((1, 0, 0)))
            side = (side - ahead * side.dot(ahead)).normalized()
            up = side.cross(ahead)
            rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a) * flat) * radii[i]) for a in (k * 2 * math.pi / sides for k in range(sides))])
        for a, b in zip(rings, [*rings[1:], rings[0]] if closed else rings[1:]):
            for k in range(sides):
                bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
        if not closed:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
        return self.add(bm, material, colour)

    def cut(self, material, colour, outline, high, at=(0, 0, 0), turn=(0, 0, 0), soft=0.0, smooth=False):
        """A shape cut from a board, from its outline as (x, y), standing `high`."""
        bm = bmesh.new()
        low, top = ([bm.verts.new((x, y, z)) for x, y in outline] for z in (0, high))
        lid = bm.faces.new(top)
        for i in range(len(low)):
            k = (i + 1) % len(low)
            bm.faces.new((low[i], low[k], top[k], top[i]))
        if soft:
            bmesh.ops.bevel(bm, geom=list(lid.edges), offset=soft, segments=1, profile=.5, affect="EDGES")
        bm.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if sum(f.normal.z * f.calc_area() for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        return self.add(bm, material, colour, at, turn, smooth=smooth, as_drawn=True)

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


# ------------------------------------------------------------------ shapes that many models share
def kraft(colour):
    """Real cardboard is greyer than its picture."""
    r, g, b = (int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return "#" + "".join(f"{round(255 * min(1, c)):02x}" for c in (r * .93, min(1, g * 1.04), min(1, b * 1.36)))


def ring(radius, wide=1.0, sides=20):
    return [(radius * wide * math.cos(a), radius * math.sin(a)) for a in (i * 2 * math.pi / sides for i in range(sides))]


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


def ribbon(m, colour, line, wide):
    """A flat ribbon stood on its edge along `line`, seen from both sides."""
    for face in (1, -1):
        bm = bmesh.new()
        rows = [[bm.verts.new(p + Vector((0, 0, e * wide / 2))) for e in (-1, 1)] for p in line]
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[0], b[0], b[1], a[1]) if face > 0 else (a[1], b[1], b[0], a[0]))
        m.add(bm, "satin", colour, as_drawn=True)


