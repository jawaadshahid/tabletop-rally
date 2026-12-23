"""The print on things in the Garage Shed: bags, boxes, tins, stickers. All of it on one picture, textures/labels.png,
with made-up brands. Repaint it after a change with

    blender -b --factory-startup -P art/garage/labels.py

LABELS says where each label lies on the picture, in pixels from its top left corner: x, y, width, height.
label_mesh() cuts one out, flat or bent round a tin.
"""
import math
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(bpy.data.filepath)
SIZE = 1024
LABELS = {
    "compost": (0, 0, 512, 344), "tomato": (512, 0, 512, 344),
    "parcel": (0, 344, 256, 176), "fragile": (256, 344, 256, 112), "up": (256, 456, 128, 64), "petrol": (512, 344, 176, 176),
    "danger": (688, 344, 208, 120), "drum": (0, 520, 256, 256), "gloss": (256, 520, 384, 128), "satin": (256, 648, 384, 128),
    "primer": (640, 520, 384, 128), "badge": (640, 648, 256, 64), "stride": (640, 712, 256, 48), "glass": (896, 648, 128, 160),
    "shampoo": (0, 776, 160, 176), "wax": (160, 776, 176, 176), "xmas": (336, 776, 304, 48), "camping": (336, 824, 304, 48),
    "cables": (336, 872, 304, 48), "tyre": (640, 808, 384, 48), "washer": (640, 760, 256, 48), "guide": (640, 856, 176, 168),
    "plug": (896, 344, 128, 120), "size": (688, 464, 208, 56),
    "weight": (832, 864, 144, 144),
}


def label_mesh(name, key, width, round_r=0.0, up=None):
    """A label this wide (m), facing up in its own XY, or wrapped round the Z axis at radius round_r and facing out."""
    x, y, w, h = LABELS[key]
    tall = up or width * h / w
    inset = 1.5
    u0, u1, v0, v1 = (x + inset) / SIZE, (x + w - inset) / SIZE, 1 - (y + h - inset) / SIZE, 1 - (y + inset) / SIZE
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    cuts = max(1, round(width / round_r / .16)) if round_r else 1
    columns = []
    for i in range(cuts + 1):
        t = i / cuts
        if round_r:
            a = (t - .5) * width / round_r
            columns.append([bm.verts.new((round_r * math.cos(a), round_r * math.sin(a), (s - .5) * tall)) for s in (0, 1)])
        else:
            columns.append([bm.verts.new(((t - .5) * width, (s - .5) * tall, 0)) for s in (0, 1)])
    for i in range(cuts):
        f = bm.faces.new((columns[i][0], columns[i + 1][0], columns[i + 1][1], columns[i][1]))
        f.smooth = True
        for loop, (t, s) in zip(f.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))):
            loop[layer].uv = (u0 + (u1 - u0) * t / cuts, v0 + (v1 - v0) * s)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


# ------------------------------------------------------------------ painting
def paint():
    import numpy as np
    sys.path.insert(0, HERE)
    from make_surface_textures import Brush, lay, step, write
    scene = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    fonts = {
        "plain": bpy.data.fonts.load(os.path.join(bpy.utils.system_resource("DATAFILES"), "fonts", "Inter.woff2")),
        "brand": bpy.data.fonts.load(os.path.join(HERE, "..", "..", "src", "assets", "garage", "font", "archivo-italic.woff2")),
    }
    paints, depth = {}, [0.0]
    linear = lambda c: tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c)

    def ink(colour):
        if colour not in paints:
            mat = bpy.data.materials.new("ink")
            mat.use_nodes = True
            nodes = mat.node_tree.nodes
            nodes.clear()
            glow, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
            glow.inputs[0].default_value = (*linear(colour), 1)
            mat.node_tree.links.new(glow.outputs[0], out.inputs[0])
            paints[colour] = mat
        return paints[colour]

    def add(data, colour):
        data.materials.append(ink(colour))
        obj = bpy.data.objects.new("print", data)
        depth[0] += .01
        obj.location.z = depth[0]
        scene.collection.objects.link(obj)
        return obj

    def shape(points, colour):
        mesh = bpy.data.meshes.new("shape")
        mesh.from_pydata([(x, -y, 0) for x, y in points], [], [list(range(len(points)))])
        return add(mesh, colour)

    def box(x, y, w, h, colour):
        return shape([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], colour)

    def disc(x, y, r, colour, squash=1.0):
        return shape([(x + r * math.cos(a), y + r * squash * math.sin(a)) for a in (2 * math.pi * k / 48 for k in range(48))], colour)

    def text(words, x, y, size, colour, font="plain", bold=0.0, align="LEFT", wide=1.0):
        """size: the height of a capital, in pixels; y: the line it stands on; bold: pixels added all round, by printing
        it over itself (Blender's own way of swelling a font leaves holes in it)."""
        for k in range(9 if bold else 1):
            data = bpy.data.curves.new("text", "FONT")
            data.body, data.font, data.size, data.align_x, data.space_character = words, fonts[font], size / .72, align, wide + .03 * bold
            obj = add(data, colour)
            reach = bold * (.95 if k else 0)
            obj.location.x, obj.location.y = x + reach * math.cos(k * math.pi / 4), -y + reach * math.sin(k * math.pi / 4)
        return obj

    def bars(x, y, w, h, seed):
        rng, at = np.random.default_rng(seed), x
        while at < x + w - 4:
            thick = rng.choice((1.4, 2.2, 3.4))
            box(at, y, thick, h, BLACK)
            at += thick + rng.choice((1.6, 2.4, 3.6))

    BLACK, WHITE, CREAM = (.07, .07, .075), (.93, .925, .90), (.90, .87, .78)
    cell = lambda key: LABELS[key][:2]

    x, y = cell("weight")
    box(x, y, 144, 144, BLACK)
    text("10", x + 72, y + 84, 62, WHITE, bold=2.2, align="CENTER")
    text("KG", x + 72, y + 126, 26, WHITE, bold=1.2, align="CENTER")

    x, y = cell("compost")
    box(x, y, 512, 344, (.13, .33, .17))
    box(x, y + 92, 512, 132, CREAM)
    text("MOORLAND", x + 28, y + 70, 42, CREAM, "brand", .9)
    text("MULTI-PURPOSE", x + 28, y + 146, 34, (.13, .33, .17), bold=1.1)
    text("COMPOST", x + 28, y + 200, 38, (.13, .33, .17), bold=1.3, wide=1.1)
    for k in range(5):
        a = math.radians(-90 + (k - 2) * 34)
        cx, cy, long = x + 432, y + 176, 58 - 7 * abs(k - 2)
        shape([(cx + long * t * math.cos(a) - side * 13 * math.sin(math.pi * t) * math.sin(a), cy + long * t * math.sin(a) + side * 13 * math.sin(math.pi * t) * math.cos(a))
               for side, ts in ((1, range(0, 11)), (-1, range(9, 0, -1))) for t in (i / 10 for i in ts)], (.27, .52, .20))
    text("Feeds for up to 6 weeks", x + 28, y + 264, 17, CREAM)
    text("For pots, borders and baskets", x + 28, y + 296, 17, CREAM)
    text("40 L", x + 484, y + 306, 46, CREAM, bold=1.4, align="RIGHT")

    x, y = cell("tomato")
    box(x, y, 512, 344, WHITE)
    box(x, y, 512, 84, (.72, .13, .09))
    box(x, y + 262, 512, 82, (.93, .62, .12))
    text("GROWELL", x + 26, y + 62, 40, WHITE, "brand", .9)
    text("TOMATO & VEG", x + 26, y + 142, 34, (.16, .30, .15), bold=1.1)
    text("GROWING BAG", x + 26, y + 194, 34, (.16, .30, .15), bold=1.1)
    text("Peat free   pH balanced", x + 26, y + 236, 16, (.25, .25, .24))
    for cx, cy, r in ((420, 150, 36), (468, 196, 30), (400, 214, 27)):
        disc(x + cx, y + cy, r, (.76, .16, .09))
        disc(x + cx - r * .3, y + cy - r * .35, r * .22, (.90, .45, .34))
    text("30 L", x + 484, y + 320, 38, (.20, .14, .06), bold=1.2, align="RIGHT")
    text("Store in a cool dry place", x + 26, y + 312, 16, (.20, .14, .06))

    x, y = cell("parcel")
    box(x, y, 256, 176, WHITE)
    box(x, y, 256, 34, BLACK)
    text("NORTHLINE PARCELS", x + 10, y + 23, 12.5, WHITE, bold=.4)
    text("48H", x + 246, y + 25, 17, WHITE, bold=.8, align="RIGHT")
    for k, line in enumerate(("The Garage", "Orchard Lane", "1 of 2     8.4 kg")):
        text(line, x + 10, y + 56 + 18 * k, 10.5, BLACK, bold=.2)
    bars(x + 10, y + 104, 176, 48, 4)
    text("NL 4471 0932 66", x + 10, y + 169, 9, BLACK)
    bars(x + 206, y + 46, 40, 40, 9)
    box(x + 204, y + 104, 42, 42, BLACK)
    text("7C", x + 225, y + 134, 19, WHITE, bold=.8, align="CENTER")

    x, y = cell("fragile")
    box(x, y, 256, 112, (.74, .12, .09))
    text("FRAGILE", x + 128, y + 58, 34, WHITE, bold=1.3, align="CENTER", wide=1.05)
    text("HANDLE WITH CARE", x + 128, y + 90, 14, WHITE, bold=.5, align="CENTER")
    x, y = cell("up")
    box(x, y, 128, 64, WHITE)
    for cx in (40, 88):
        shape([(x + cx, y + 10), (x + cx + 16, y + 30), (x + cx + 6, y + 30), (x + cx + 6, y + 48), (x + cx - 6, y + 48), (x + cx - 6, y + 30), (x + cx - 16, y + 30)], BLACK)
    box(x + 18, y + 53, 92, 4, BLACK)

    x, y = cell("petrol")
    box(x, y, 176, 176, WHITE)
    diamond = lambda r: [(x + 88, y + 74 - r), (x + 88 + r, y + 74), (x + 88, y + 74 + r), (x + 88 - r, y + 74)]
    shape(diamond(66), (.72, .11, .08))
    shape(diamond(56), WHITE)
    shape([(x + 88 + 20 * dx, y + 72 - 25 * dy) for dx, dy in ((0, 1.35), (.42, .75), (.40, .45), (.75, .60), (.95, .05), (.80, -.50), (.35, -.85), (-.35, -.85), (-.80, -.50), (-.95, .05), (-.62, .55), (-.40, .30), (-.25, .85))], BLACK)
    box(x + 62, y + 98, 52, 4, BLACK)
    text("PETROL 10 L", x + 88, y + 162, 15, BLACK, bold=.6, align="CENTER")

    x, y = cell("danger")
    box(x, y, 208, 120, (.94, .70, .07))
    box(x, y, 208, 40, BLACK)
    text("DANGER", x + 104, y + 29, 20, (.94, .70, .07), bold=.9, align="CENTER", wide=1.1)
    shape([(x + 34, y + 52), (x + 60, y + 100), (x + 8, y + 100)], BLACK)
    shape([(x + 34, y + 62), (x + 52, y + 95), (x + 16, y + 95)], (.94, .70, .07))
    box(x + 32, y + 72, 4, 13, BLACK)
    box(x + 32, y + 88, 4, 4, BLACK)
    for k, line in enumerate(("ROTATING BLADES", "KEEP HANDS AND", "FEET AWAY")):
        text(line, x + 72, y + 64 + 18 * k, 10.5, BLACK, bold=.4)

    x, y = cell("drum")
    box(x, y, 256, 256, (.86, .83, .74))
    box(x, y, 256, 76, (.10, .20, .38))
    text("HARROW", x + 128, y + 54, 34, WHITE, "brand", .9, "CENTER")
    text("TRACTOR OIL", x + 128, y + 116, 22, (.10, .20, .38), bold=.9, align="CENTER")
    text("15W-40", x + 128, y + 168, 34, (.62, .12, .08), bold=1.2, align="CENTER")
    text("205 LITRES", x + 128, y + 204, 14, BLACK, bold=.4, align="CENTER")
    bars(x + 60, y + 216, 136, 26, 12)

    for key, brand, kind, colour, second in (("gloss", "HEARTH", "GLOSS  WHITE", (.93, .925, .90), (.16, .18, .22)), ("satin", "HEARTH", "SATIN  FERN GREEN", (.13, .36, .20), (.93, .925, .90)),
                                             ("primer", "HEARTH", "MASONRY  TERRACOTTA", (.74, .33, .08), (.93, .925, .90))):
        x, y = cell(key)
        box(x, y, 384, 128, colour)
        box(x, y + 74, 384, 30, second)
        text(brand, x + 24, y + 56, 34, second, "brand", .8)
        text(kind, x + 24, y + 96, 14, colour, bold=.5)
        text("2.5 L", x + 360, y + 54, 26, second, bold=.8, align="RIGHT")

    x, y = cell("badge")
    box(x, y, 256, 64, (.13, .13, .14))
    box(x + 4, y + 4, 248, 56, (.66, .66, .65))
    box(x + 7, y + 7, 242, 50, (.13, .13, .14))
    text("STALWART", x + 128, y + 43, 25, (.80, .80, .78), "brand", .5, "CENTER")
    x, y = cell("stride")
    box(x, y, 256, 48, (.10, .10, .105))
    text("STRIDE", x + 14, y + 35, 22, (.90, .90, .88), "brand", .5)
    text("T500", x + 242, y + 34, 18, (.93, .52, .10), bold=.6, align="RIGHT")
    x, y = cell("washer")
    box(x, y, 256, 48, (.10, .10, .105))
    text("TORRENT 130", x + 128, y + 34, 20, (.94, .78, .12), "brand", .5, "CENTER")

    x, y = cell("glass")
    box(x, y, 128, 160, WHITE)
    box(x, y, 128, 52, (.10, .34, .62))
    text("CLEARA", x + 64, y + 35, 19, WHITE, "brand", .5, "CENTER")
    text("Glass &", x + 64, y + 82, 14, (.10, .34, .62), bold=.4, align="CENTER")
    text("mirror", x + 64, y + 104, 14, (.10, .34, .62), bold=.4, align="CENTER")
    disc(x + 64, y + 134, 13, (.45, .72, .88))
    x, y = cell("shampoo")
    box(x, y, 160, 176, (.10, .11, .13))
    text("SLICK", x + 80, y + 48, 27, (.95, .80, .16), "brand", .7, "CENTER")
    text("CAR SHAMPOO", x + 80, y + 78, 12, WHITE, bold=.3, align="CENTER")
    box(x + 20, y + 94, 120, 5, (.95, .80, .16))
    text("with wax   1 L", x + 80, y + 124, 11, WHITE, align="CENTER")
    bars(x + 40, y + 136, 80, 28, 3)

    x, y = cell("wax")
    box(x, y, 176, 176, (.74, .33, .08))
    disc(x + 88, y + 88, 84, (.12, .12, .13))
    disc(x + 88, y + 88, 78, (.74, .33, .08))
    text("LUSTRE", x + 88, y + 84, 27, CREAM, "brand", .7, "CENTER")
    text("PASTE WAX", x + 88, y + 110, 13, CREAM, bold=.4, align="CENTER")
    text("200 g", x + 88, y + 136, 11, CREAM, align="CENTER")

    for key, words, seed in (("xmas", "xmas lights", 1), ("camping", "camping stuff", 2), ("cables", "cables + misc", 3)):
        x, y = cell(key)
        box(x, y, 304, 48, (.80, .73, .56))
        rng, at = np.random.default_rng(seed), x + 26
        for letter in words:                          # marker pen, by hand: nothing quite level
            obj = text(letter, at, y + 34 + rng.uniform(-2, 2), 23 * rng.uniform(.92, 1.08), (.08, .08, .10), bold=.8)
            bpy.context.view_layer.update()
            at += (obj.dimensions.x if letter != " " else 8) + 5

    x, y = cell("tyre")                               # not colour: how far the sidewall's lettering stands out (tyre() in
    box(x, y, 384, 48, (0, 0, 0))                     # make_surface_textures.py)
    text("ROADHOLD", x + 16, y + 38, 27, (1, 1, 1), "brand", .5, wide=1.12)
    text("205/55 R16", x + 370, y + 36, 21, (1, 1, 1), bold=.5, align="RIGHT", wide=1.05)

    x, y = cell("guide")
    box(x, y, 176, 168, WHITE)
    text("ASSEMBLY", x + 14, y + 28, 14, BLACK, bold=.5)
    text("Page 7", x + 162, y + 28, 8, (.4, .4, .4), align="RIGHT")
    for k in range(2):
        for j in range(2):
            bx, by = x + 14 + 78 * j, y + 42 + 60 * k
            box(bx, by, 70, 52, (.35, .35, .36))
            box(bx + 1.5, by + 1.5, 67, 49, WHITE)
            box(bx + 14, by + 26 - 6 * j, 42, 6, (.55, .56, .58))
            box(bx + 20 + 10 * k, by + 12, 6, 32, (.35, .35, .36))
            text(str(1 + j + 2 * k), bx + 6, by + 14, 8, BLACK, bold=.3)

    x, y = cell("plug")
    box(x, y, 128, 120, (.93, .62, .12))
    text("DISCONNECT", x + 64, y + 40, 12.5, BLACK, bold=.5, align="CENTER")
    text("BEFORE", x + 64, y + 62, 12.5, BLACK, bold=.5, align="CENTER")
    text("SERVICING", x + 64, y + 84, 12.5, BLACK, bold=.5, align="CENTER")
    x, y = cell("size")
    box(x, y, 208, 56, WHITE)
    text("MAX LOAD 120 kg", x + 104, y + 36, 15, BLACK, bold=.5, align="CENTER")

    camera = bpy.data.cameras.new("Camera")
    camera.type, camera.ortho_scale, camera.clip_end = "ORTHO", SIZE, 1000
    eye = bpy.data.objects.new("Camera", camera)
    eye.location = (SIZE / 2, -SIZE / 2, 500)
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.engine, scene.cycles.device, scene.cycles.samples = "CYCLES", "CPU", 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    if scene.world:
        scene.world.use_nodes = False
        scene.world.color = (0, 0, 0)
    path = os.path.join(bpy.app.tempdir, "labels.png")
    scene.render.filepath = path
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    rgb = np.empty(SIZE * SIZE * 4, np.float32)
    image.pixels.foreach_get(rgb)
    rgb = rgb.reshape(SIZE, SIZE, 4)[::-1, :, :3].astype(float)

    # Handled, faded, dusty: but not the relief for the tyre.
    b = Brush("labels", SIZE)
    used = lay(rgb * .93 + .012, (.55, .52, .46), step(-.2, 1.1, b.noise(9) + .5 * b.noise(160, rough=.7)) * .22)
    used = lay(used, (.72, .70, .65), b.scratches(120, (.004, .04), width=.8) * .45)
    rubbed = step(.93, 1.0, b.noise(40, rough=.6) + .5 * b.noise(300, rough=.4))
    used = lay(used, (.70, .67, .60), rubbed * .5)
    x, y, w, h = LABELS["tyre"]
    used[y:y + h, x:x + w] = rgb[y:y + h, x:x + w]
    write("labels", used)


if __name__ == "__main__":
    paint()
