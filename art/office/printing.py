"""A printer for everything with writing on it: draws pieces of print in pixels and photographs them on one sheet.
make_print.py and make_covers.py use it. The lettering uses fonts that come with macOS."""
import json
import math
import os
import random

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
SIZE, GAP = 2048, 8
EXTRA = "/System/Library/Fonts/Supplemental/"
FONTS = {"hand": EXTRA + "Bradley Hand Bold.ttf", "marker": "/System/Library/Fonts/MarkerFelt.ttc", "note": "/System/Library/Fonts/Noteworthy.ttc",
         "serif": EXTRA + "Georgia.ttf", "serif bold": EXTRA + "Georgia Bold.ttf", "italic": EXTRA + "Georgia Italic.ttf", "narrow": EXTRA + "DIN Condensed Bold.ttf",
         "din": EXTRA + "DIN Alternate Bold.ttf", "futura": EXTRA + "Futura.ttc", "type": EXTRA + "AmericanTypewriter.ttc", "didot": EXTRA + "Didot.ttc", "rock": EXTRA + "Rockwell.ttc",
         "black": EXTRA + "Arial Black.ttf", "sans": EXTRA + "Arial Bold.ttf", "round": EXTRA + "Arial Rounded Bold.ttf"}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
fonts, inks, cells = {k: bpy.data.fonts.load(v) for k, v in FONTS.items()}, {}, []


def ink(colour):
    if colour not in inks:
        mat = inks[colour] = bpy.data.materials.new(colour)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        nodes.clear()
        glow, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
        rgb = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        glow.inputs[0].default_value = (*(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb), 1)
        mat.node_tree.links.new(glow.outputs[0], out.inputs[0])
    return inks[colour]


class Cell:
    """One piece of print, drawn in its own pixels from its bottom left corner."""

    def __init__(self, name, w, h, paper="#ffffff"):
        self.name, self.w, self.h, self.things, self.up, self.big = name, w, h, [], 0, 1          # big: printed so many times finer
        self.pick = random.Random(name)
        self.shape([(-GAP / 2, -GAP / 2), (w + GAP / 2, -GAP / 2), (w + GAP / 2, h + GAP / 2), (-GAP / 2, h + GAP / 2)], paper)
        cells.append(self)

    def shape(self, outline, colour):
        for axis, edge, side in ((0, -GAP / 2, 1), (0, self.w + GAP / 2, -1), (1, -GAP / 2, 1), (1, self.h + GAP / 2, -1)):       # cut off at the paper's edge
            kept = []
            for a, b in zip(outline, [*outline[1:], outline[0]]):
                da, db = (a[axis] - edge) * side, (b[axis] - edge) * side
                if da >= 0:
                    kept.append(a)
                if (da < 0) != (db < 0):
                    kept.append(tuple(p + (q - p) * da / (da - db) for p, q in zip(a, b)))
            outline = kept
            if len(outline) < 3:
                return
        mesh = bpy.data.meshes.new(self.name)
        self.up += .001
        mesh.from_pydata([(x, y, self.up) for x, y in outline], [], [range(len(outline))])
        mesh.materials.append(ink(colour))
        self.put(bpy.data.objects.new(self.name, mesh))

    def put(self, obj):
        scene.collection.objects.link(obj)
        self.things.append(obj)

    def rect(self, x0, y0, x1, y1, colour):
        self.shape([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], colour)

    def frame(self, inset, thick, colour):
        a, w, h = inset, self.w, self.h
        for box in ((a, a, w - a, a + thick), (a, h - a - thick, w - a, h - a), (a, a, a + thick, h - a), (w - a - thick, a, w - a, h - a)):
            self.rect(*box, colour)

    def disc(self, x, y, r, colour, hole=0):
        n = 48
        if not hole:
            return self.shape([(x + r * math.cos(i * 2 * math.pi / n), y + r * math.sin(i * 2 * math.pi / n)) for i in range(n)], colour)
        for i in range(n):
            a, b = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n
            self.shape([(x + q * math.cos(t), y + q * math.sin(t)) for q, t in ((hole, a), (r, a), (r, b), (hole, b))], colour)

    def stroke(self, points, thick, colour):
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            long = math.hypot(x1 - x0, y1 - y0) or 1
            dx, dy = -(y1 - y0) / long * thick / 2, (x1 - x0) / long * thick / 2
            self.shape([(x0 + dx, y0 + dy), (x1 + dx, y1 + dy), (x1 - dx, y1 - dy), (x0 - dx, y0 - dy)], colour)

    def text(self, words, x, y, high, font, colour="#2b2d33", align="CENTER", wide=None, turn=0.0):
        """`high`: how tall its capitals are, about. `wide`: squeezed to fit within this."""
        curve = bpy.data.curves.new(self.name, "FONT")
        curve.body, curve.size, curve.font, curve.align_x = words, high * 1.4, fonts[font], align
        curve.offset = high * .030 if font == "note" else 0             # a pen that shows from a car's height
        curve.materials.append(ink(colour))
        obj = bpy.data.objects.new(self.name, curve)
        self.up += .001
        obj.location, obj.rotation_euler = (x, y, self.up), (0, 0, turn)
        self.put(obj)
        bpy.context.view_layer.update()
        if wide and obj.dimensions.x > wide:
            obj.scale = (wide / obj.dimensions.x,) * 3
        if font == "hx":                                 # a pen, not a hair: the same again, a touch to every side
            for a in range(4):
                more = obj.copy()
                more.location.x += high * .035 * math.cos(a * math.pi / 2)
                more.location.y += high * .035 * math.sin(a * math.pi / 2)
                self.put(more)

    def written(self, lines, top, high, colour="#2c4270", left=None, font="note", step=1.55):
        """Handwriting: no two lines quite level."""
        left = left or self.w * .10
        for i, line in enumerate(lines):
            self.text(line, left + self.pick.uniform(-2, 4), top - i * high * step, high, font, colour, "LEFT", self.w - left - self.w * .06, self.pick.uniform(-.02, .035))


def photograph(name):
    """Lay every piece out on one sheet, tallest first, and write textures/<name>.png, and .json with where each lies:
    left, bottom, right, top, as shares."""
    where, sky = {}, [[GAP, GAP, SIZE - GAP]]              # the outline of what is laid so far: from x, at this height, so far along
    for c in sorted(cells, key=lambda c: (-c.h * c.big, -c.w * c.big)):
        best, wide, tall = None, round(c.w * c.big), round(c.h * c.big)
        for i in range(len(sky)):                         # as low as it will go
            x, room, y, k = sky[i][0], 0, 0, i
            while room < wide + GAP and k < len(sky):
                room, y, k = room + sky[k][2], max(y, sky[k][1]), k + 1
            if room >= wide + GAP and (best is None or (y, x) < best[:2]):
                best = (y, x)
        assert best and best[0] + tall + GAP < SIZE, "the sheet is full"
        y, x = best
        laid = []
        for x0, y0, long in sky:                          # its top becomes part of the outline
            for a, b in ((x0, min(x0 + long, x)), (max(x0, x + wide + GAP), x0 + long)):
                if b > a:
                    laid.append([a, y0, b - a])
        sky = sorted([*laid, [x, y + tall + GAP, wide + GAP]])
        for obj in c.things:
            obj.location.x, obj.location.y = x + obj.location.x * c.big, y + obj.location.y * c.big
            obj.scale = (obj.scale.x * c.big, obj.scale.y * c.big, obj.scale.z)
        where[c.name] = [round(v / SIZE, 6) for v in (x + 1, y + 1, x + wide - 1, y + tall - 1)]
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    camera.data.type, camera.data.ortho_scale, camera.location = "ORTHO", SIZE, (SIZE / 2, SIZE / 2, 50)
    scene.collection.objects.link(camera)
    scene.camera, scene.world = camera, bpy.data.worlds.new("White")
    scene.render.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", 24, False
    scene.cycles.max_bounces = 0
    scene.world.color = (1, 1, 1)
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGB"
    scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    json.dump(where, open(os.path.join(OUT, name + ".json"), "w"), indent=0)
    print("printed", len(cells), "pieces, sheet used up to", round(max(y for _, y, _ in sky) / SIZE, 2))
