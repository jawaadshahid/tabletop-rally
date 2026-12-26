"""Make the Garden's own surfaces, into art/garden/textures. Run headless:

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -t 5 -P art/garden/make_textures.py
    ... -- mown soil           only those (several runs can go side by side)

Grass, soil, the trodden path and bark are modelled: thousands of blades, crumbs and plates of bark, scattered so that they run on over the
picture's edges, and looked at from straight above. The light on them is even with a little more from where the sun stands, and the
gaps between them are dark. TILE is how many metres each picture covers."""
import math
import os
import sys
import zlib

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "garage"))
import make_surface_textures as kit                                    # noqa: E402

TEX = kit.TEX = os.path.join(HERE, "textures")
TILE = {"mown": .9, "lawn": .9, "soil": .6, "path": .7, "bark": .2, "gravel": .4, "hedge": .4, "pond": .8, "rock": .22, "brick": .16}
SIZE = 1024
TO_SUN = (.5, .35, .66)                                                # x, y away from the player, up: toSun in build-garden.mjs


def linear(colour):
    c = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c]


class Heap:
    """Many small pieces in one mesh, each with its own colour. Whatever hangs over an edge is there again at the other side."""

    def __init__(self, name):
        self.tile, self.verts, self.faces, self.tints, self.count = TILE[name], [], [], [], 0
        self.rng = np.random.default_rng(zlib.crc32(name.encode()))

    def put(self, verts, faces, tints, reach):
        """verts: corners of one piece; tints: a colour for each; reach: how far it can hang over."""
        verts = np.asarray(verts, float)
        half, (x, y) = self.tile / 2, verts[:, :2].mean(axis=0)
        for dx in (-self.tile, 0, self.tile):
            for dy in (-self.tile, 0, self.tile):
                if abs(x + dx) < half + reach and abs(y + dy) < half + reach:
                    self.verts.append(verts + (dx, dy, 0))
                    self.faces += [tuple(i + self.count for i in f) for f in faces]
                    self.tints.append(np.asarray(tints, float))
                    self.count += len(verts)

    def photograph(self, name, ground, sky=.74, sun=1.0):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(np.concatenate(self.verts).tolist(), [], self.faces)
        layer = mesh.color_attributes.new("Tint", "FLOAT_COLOR", "POINT")
        tints = np.concatenate(self.tints)
        layer.data.foreach_set("color", np.concatenate([tints, np.ones((len(tints), 1))], 1).astype(np.float32).ravel())
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        tint, look, out = nodes.new("ShaderNodeVertexColor"), nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeOutputMaterial")
        tint.layer_name = "Tint"
        links.new(tint.outputs[0], look.inputs[0])
        links.new(look.outputs[0], out.inputs[0])
        mesh.materials.append(mat)
        scene.collection.objects.link(bpy.data.objects.new(name, mesh))
        under = bpy.data.meshes.new("Ground")
        r = self.tile
        under.from_pydata([(-r, -r, 0), (r, -r, 0), (r, r, 0), (-r, r, 0)], [], [(0, 1, 2, 3)])
        dirt = bpy.data.materials.new("Ground")
        dirt.use_nodes = True
        bare = next(n for n in dirt.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bare.inputs["Base Color"].default_value, bare.inputs["Specular IOR Level"].default_value = (*linear(ground), 1), 0
        under.materials.append(dirt)
        scene.collection.objects.link(bpy.data.objects.new("Ground", under))
        world = scene.world = bpy.data.worlds.new("Sky")
        world.use_nodes = True
        next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (1, 1, 1, 1)
        next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = sky
        lamp = bpy.data.lights.new("Sun", "SUN")
        lamp.energy, lamp.angle = sun, .5
        lamp = bpy.data.objects.new("Sun", lamp)
        from mathutils import Vector
        lamp.rotation_euler = Vector(TO_SUN).to_track_quat("Z", "Y").to_euler()
        scene.collection.objects.link(lamp)
        view = bpy.data.cameras.new("Above")
        view.type, view.ortho_scale = "ORTHO", self.tile
        view = bpy.data.objects.new("Above", view)
        view.location = (0, 0, 1)
        scene.collection.objects.link(view)
        scene.camera = view
        scene.render.engine = "CYCLES"
        scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.max_bounces = 48, False, 3
        scene.render.resolution_x = scene.render.resolution_y = SIZE
        scene.view_settings.view_transform = "Standard"
        scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGB"
        scene.render.filepath = os.path.join(TEX, name + ".png")
        bpy.ops.render.render(write_still=True)
        print(name, self.count, "corners", flush=True)


def blade(rng, x, y, long, wide, lean, aim, bend, foot, tip):
    """One blade of grass: it rises, bows over towards `aim` and ends in a point."""
    out, side = np.array((math.cos(aim), math.sin(aim), 0)), np.array((-math.sin(aim), math.cos(aim), 0))
    p, rows, tints, n = np.array((x, y, 0.0)), [], [], 4
    foot, tip = np.array(foot), np.array(tip)
    for k in range(n):
        t = k / n
        half = wide / 2 * (1 - t ** 3 * .6)
        ridge = np.array((0, 0, -wide * .22))
        rows += [p + side * half, p + ridge, p - side * half]
        tints += [foot + (tip - foot) * t ** .7] * 3
        a = lean + bend * t
        p = p + (out * math.sin(a) + np.array((0, 0, math.cos(a)))) * long / n
    rows.append(p)
    tints.append(tip * 1.08)
    faces = []
    for k in range(n - 1):
        a, b = 3 * k, 3 * k + 3
        faces += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1)]
    e = 3 * (n - 1)
    faces += [(e, e + 1, 3 * n), (e + 1, e + 2, 3 * n)]
    return rows, faces, tints


def grass(name, count, long, wide, lean, way, greens, foot):
    """way: where the mower has laid it, and how strictly."""
    h = Heap(name)
    rng, half = h.rng, h.tile / 2
    greens, foot = [linear(c) for c in greens], np.array(linear(foot))
    for _ in range(count):
        x, y = rng.uniform(-half, half, 2)
        aim = way[0] + rng.normal(0, way[1])
        tip = np.array(greens[rng.integers(len(greens))]) * rng.uniform(.78, 1.2)
        size = rng.uniform(*long)
        h.put(*blade(rng, x, y, size, rng.uniform(*wide), rng.uniform(*lean), aim, rng.uniform(.3, 1.1), foot * rng.uniform(.8, 1.2), tip), size)
    return h


def clover(h, count):
    """Little three-leaved plants here and there in the long grass, each leaflet with its pale mark."""
    rng, half = h.rng, h.tile / 2
    for _ in range(count):
        cx, cy = rng.uniform(-half, half, 2)
        for _ in range(rng.integers(3, 8)):
            x, y, z, turn, r = cx + rng.normal(0, .020), cy + rng.normal(0, .020), rng.uniform(.024, .036), rng.uniform(0, 6.28), rng.uniform(.0065, .0095)
            green = np.array(linear("#5f9a48")) * rng.uniform(.8, 1.15)
            for k in range(3):
                a = turn + k * 2 * math.pi / 3
                out, side = np.array((math.cos(a), math.sin(a), .12)), np.array((-math.sin(a), math.cos(a), 0))
                at = np.array((x, y, z))
                rim = [(0, 0), (.55, .52), (1.15, .60), (1.45, .28), (1.34, 0), (1.45, -.28), (1.15, -.60), (.55, -.52)]
                verts = [at + out * r * .72] + [at + (out * u + side * v) * r for u, v in rim]
                h.put(verts, [(0, i, i % 8 + 1) for i in range(1, 9)], [green * 1.45] + [green] * 8, .02)


def mown():
    # The mower's stripes are the models' own tints; here every blade leans much the same way.
    return grass("mown", 74000, (.013, .022), (.0016, .0027), (.25, .75), (2.2, .75), ("#a3c45f", "#93b954", "#b4ce6c", "#86ad4e", "#c3cf82"), "#48662b"), "#4a5a26"


def lawn():
    h = grass("lawn", 40000, (.028, .052), (.0021, .0036), (.10, .75), (2.2, 1.5), ("#7fae4a", "#6d9f42", "#8fb856", "#5d8f3b", "#a2b662"), "#29431b")
    clover(h, 26)
    return h, "#332d18"


BALL = None


def ball():
    """A rough little stone's corners and faces."""
    global BALL
    if BALL is None:
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        BALL = np.array([v.co[:] for v in bm.verts]), [tuple(v.index for v in f.verts) for f in bm.faces]
    return BALL


def crumb(h, x, y, z, size, flat, tint):
    rng = h.rng
    verts, faces = ball()
    verts = verts * rng.uniform(.72, 1.18, (len(verts), 1)) * (size, size * rng.uniform(.6, 1), size * flat)
    a = rng.uniform(0, 6.28)
    turned = np.array(((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1)))
    h.put(verts @ turned.T + (x, y, z), faces, [tint] * len(verts), size)


def soil():
    h = Heap("soil")
    rng, half = h.rng, h.tile / 2
    browns = [np.array(linear(c)) for c in ("#6b4a33", "#5a3d2a", "#7a563c", "#4b3324", "#86634a")]
    for size, count, high in (((.0012, .0026), 34000, .003), ((.0028, .0058), 6200, .006), ((.0065, .0125), 620, .006)):
        for _ in range(count):
            x, y = rng.uniform(-half, half, 2)
            crumb(h, x, y, rng.uniform(0, high), rng.uniform(*size), .8, browns[rng.integers(5)] * rng.uniform(.75, 1.25))
    for _ in range(150):                                                   # bits of bark, straw and pale grit
        x, y = rng.uniform(-half, half, 2)
        kind = rng.integers(3)
        tint = np.array(linear(("#a88758", "#8a5f3d", "#c9c0ae")[kind])) * rng.uniform(.8, 1.1)
        if kind == 2:
            crumb(h, x, y, .010, rng.uniform(.0015, .003), .8, tint)
            continue
        a, long, wide = rng.uniform(0, 6.28), rng.uniform(.008, .024), (.0012, .0045)[kind]
        out, side = np.array((math.cos(a), math.sin(a), rng.uniform(-.1, .1))), np.array((-math.sin(a), math.cos(a), 0))
        at = np.array((x, y, .0115))
        h.put([at - out * long / 2 + side * wide / 2, at - out * long / 2 - side * wide / 2, at + out * long / 2 - side * wide / 3, at + out * long / 2 + side * wide / 3], [(0, 1, 2, 3)], [tint] * 4, long)
    return h, "#3a281c"


def path():
    """Earth trodden hard: fine and pale, with grit pressed level into it."""
    h = Heap("path")
    rng, half, n = h.rng, h.tile / 2, 256
    b = kit.Brush("path", n)
    high = .0022 * b.noise(30, rough=.7) + .0011 * b.noise(100, rough=.3)
    tone = 1 + .13 * b.noise(7) + .10 * b.noise(60, rough=.4)
    base = np.array(linear("#b8966e"))
    grid = np.linspace(-half, half, n + 1)
    index = np.arange(n + 1) % n
    verts = [(x, y, .004 + high[index[j], index[i]]) for j, y in enumerate(grid) for i, x in enumerate(grid)]
    tints = [base * tone[index[j], index[i]] for j in range(n + 1) for i in range(n + 1)]
    h.verts.append(np.array(verts))
    h.tints.append(np.array(tints))
    h.faces += [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    h.count = len(verts)
    greys = [np.array(linear(c)) for c in ("#d8c7a6", "#a98d6b", "#bfae92", "#94775a", "#dccfb8")]
    for size, count in (((.0007, .0016), 11000), ((.0018, .0034), 3200), ((.0042, .0082), 190)):
        for _ in range(count):
            x, y = rng.uniform(-half, half, 2)
            r = rng.uniform(*size)
            crumb(h, x, y, .0038, r, .42, greys[rng.integers(5)] * rng.uniform(.8, 1.12))
    return h, "#b89568"


def relief(name, high, colour, n):
    """A surface from its height (metres) and its colour at n by n spots, to be photographed like the heaps, so that hollows fall dark."""
    h = Heap(name)
    grid, index = np.linspace(-h.tile / 2, h.tile / 2, n + 1), np.arange(n + 1) % n
    x, y = np.meshgrid(grid, grid)
    h.verts.append(np.stack([x, y, (high - high.min())[np.ix_(index, index)] + .001], -1).reshape(-1, 3))
    h.tints.append(colour[np.ix_(index, index)].reshape(-1, 3))
    first = (np.arange(n)[:, None] * (n + 1) + np.arange(n)[None, :]).ravel()
    h.faces += np.stack([first, first + 1, first + n + 2, first + n + 1], 1).tolist()
    h.count = (n + 1) ** 2
    return h


def plates(b, across, along, warp, jitter=.42):
    """Cells that repeat over the picture's edges: how far each spot is from the nearest seam, in cells, and a number of its cell's own."""
    x, y = b.x + warp[0], b.y + warp[1]
    u, v = x * across, y * along
    iu, iv, shift = np.floor(u).astype(int), np.floor(v).astype(int), b.rng.uniform(-jitter, jitter, (along, across, 2))
    own, near, next_, whose = b.rng.random((along, across)), np.full(x.shape, 9.0), np.full(x.shape, 9.0), np.zeros(x.shape)
    for dv in (-1, 0, 1):
        for du in (-2, -1, 0, 1, 2):
            cu, cv = iu + du, iv + dv
            move = shift[cv % along, cu % across]
            # Every other row is half a cell on, as bark and stones lie.
            d = np.hypot(u - cu - .5 - .5 * (cv % 2) - move[..., 0], v - cv - .5 - move[..., 1])
            closer = d < near
            next_ = np.where(closer, near, np.minimum(next_, d))
            whose = np.where(closer, own[cv % along, cu % across], whose)
            near = np.where(closer, d, near)
    return next_ - near, whose


def tones(t, *stops):
    return kit.ramp(np.clip(t, 0, 1), *[linear(c) for c in stops])


def bark():
    """Old bark: long ridges that part and meet again, grey where the weather has them, with deep furrows between. The trunk runs along U."""
    n = 700
    b = kit.Brush("bark", n)
    wander = .016 * b.noise(7, (1.6, .5)) + .005 * b.noise(30, (1.7, .5))
    seam, own = plates(b, 5, 30, (.05 * b.noise(12), wander))
    ridge = kit.step(.03, .42, seam + .10 * b.noise(60, (2, .6), rough=.4))
    cracks, _ = plates(b, 17, 52, (.02 * b.noise(24), wander + .004 * b.noise(40)))                    # each ridge splits across, not as deep
    fibre = b.noise(260, (7, .9), rough=.3)
    high = .0052 * ridge * (.70 + .5 * own) + .0011 * kit.step(.0, .22, cracks) * ridge + .00055 * fibre + .0008 * b.noise(40, (2, .7))
    t = .30 + .27 * ridge * (.62 + .55 * own) + .13 * fibre + .10 * b.noise(14)
    colour = tones(t, "#2f251d", "#5b4a3b", "#86725c", "#a8957d", "#c0b29c")
    mossy = kit.step(.30, .75, b.noise(7) + .35 * b.noise(60, rough=.4)) * (1 - .55 * ridge)
    colour = kit.lay(colour, linear("#6b7443"), .62 * mossy)
    pale = kit.step(.46, .60, b.noise(13, rough=.7)) * ridge * kit.step(-.2, .4, b.noise(90, rough=.2))  # lichen, on the ridges only
    return relief("bark", high, kit.lay(colour, linear("#a9ab92"), .30 * pale), n), "#2a1d14"


def rock():
    """Field stone: fine grain, pits, dark and glittering specks, and rounds of lichen. The models give it its colour."""
    n = 600
    b = kit.Brush("rock", n)
    pits, specks, light = b.dots(520, (.0020, .0060)), b.dots(1500, (.0010, .0032)), b.dots(1100, (.0010, .0026))
    grain = b.noise(220, rough=.25)
    high = .0011 * b.noise(9) + .0006 * b.noise(40, rough=.5) + .00022 * grain - .0009 * b.blur(pits, 1.2)
    tone = .74 + .11 * b.noise(6) + .09 * b.noise(34, rough=.5) + .075 * grain
    colour = np.clip(tone, .2, 1)[..., None] * np.array((1.0, .985, .955))
    colour = kit.lay(colour, (.30, .285, .27), .60 * b.blur(specks, .7))
    colour = kit.lay(colour, (.97, .96, .93), .55 * b.blur(light, .7))
    edge = .16 * b.noise(60, rough=.4)
    for tint, count, size, much in (("#c5cbb2", 9, (.035, .085), .66), ("#d0a24e", 5, (.018, .042), .58), ("#7f8a5c", 7, (.03, .07), .42)):
        spots = kit.step(.40, .58, b.blur(b.dots(count, size), 13) + 2.2 * edge)
        colour = kit.lay(colour, linear(tint), much * spots * (.75 + .25 * grain))
    return relief("rock", high, colour, n), "#808080"


def brick():
    """A hand-made brick after some winters: sandy, pitted, burnt darker here and there, with lime still on it and green in its pores."""
    n = 600
    b = kit.Brush("brick", n)
    pits, grit = b.dots(420, (.0030, .0100)), b.dots(1100, (.0010, .0030))
    grain, patch = b.noise(260, rough=.1), b.noise(5)
    creases = b.scratches(26, (.06, .30), (-.25, .25), 1.6, .5)
    high = .0007 * b.noise(14) + .00028 * grain - .0011 * b.blur(pits, 1.3) - .0007 * creases
    colour = tones(.50 + .24 * patch + .16 * b.noise(36, rough=.5) + .20 * grain, "#683a2e", "#8a4c3c", "#9f6450", "#b88a72")
    colour = kit.lay(colour, linear("#d9b592"), .55 * b.blur(grit, .8))
    colour = kit.lay(colour, linear("#4c2a22"), .55 * kit.step(.45, .95, b.noise(8) - .25 * grain))
    colour = kit.lay(colour, linear("#ddd2c0"), .62 * kit.step(.42, .85, b.noise(11, rough=.8) + .30 * b.noise(80, rough=.3)))
    colour = kit.lay(colour, linear("#6d7a45"), .55 * kit.step(.55, .95, b.noise(9) + .3 * b.blur(pits, 3) + .2 * grain))
    return relief("brick", high, colour, n), "#8a4c3c"


def pond():
    """The bed of the pond: silt with pebbles half sunk in it, green with algae, and a few of last year's leaves."""
    n = 256
    b = kit.Brush("pond", n)
    h = relief("pond", .004 * b.noise(9) + .0008 * b.noise(70, rough=.3), tones(.5 + .4 * b.noise(6) + .15 * b.noise(60, rough=.4), "#5c5236", "#7b6d49", "#988860"), n)
    rng, half = h.rng, h.tile / 2
    stones = [np.array(linear(c)) for c in ("#a59a84", "#857c6b", "#bdb199", "#6f6a5c", "#93835f", "#7f8660", "#cbbfa8")]
    for size, count in (((.003, .007), 5200), ((.008, .016), 1150), ((.018, .034), 120)):
        for _ in range(count):
            x, y = rng.uniform(-half, half, 2)
            r = rng.uniform(*size)
            crumb(h, x, y, .001 + r * .12, r, .55, stones[rng.integers(7)] * rng.uniform(.62, 1.1))
    for _ in range(34):
        x, y = rng.uniform(-half, half, 2)
        a, long, lie = rng.uniform(0, 6.28), rng.uniform(.030, .052), rng.uniform(.012, .020)
        out, side = np.array((math.cos(a), math.sin(a), 0)), np.array((-math.sin(a), math.cos(a), 0))
        rim = [(math.cos(t) * .5, math.sin(t) * .24 * (1 - .35 * math.cos(t))) for t in (k * math.pi / 7 for k in range(14))]
        tint = np.array(linear(("#8a6a3c", "#6f5230", "#9c8450")[rng.integers(3)]))
        h.put([np.array((x, y, lie))] + [np.array((x, y, lie - .003)) + (out * u + side * v) * long for u, v in rim], [(0, k + 1, (k + 1) % 14 + 1) for k in range(14)], [tint * 1.2] + [tint] * 14, long)
    return h, "#5c5236"


def gravel():
    """Rounded little stones, lying loose on each other."""
    h = Heap("gravel")
    rng, half = h.rng, h.tile / 2
    greys = [np.array(linear(c)) for c in ("#c9bfae", "#a89f92", "#d9cdb8", "#8f8a84", "#b59f86", "#e2dccf", "#9b8570")]
    for size, count, high in (((.0016, .0030), 9000, .002), ((.0032, .0060), 4200, .006), ((.0055, .0085), 620, .009)):
        for _ in range(count):
            x, y = rng.uniform(-half, half, 2)
            crumb(h, x, y, rng.uniform(0, high), rng.uniform(*size), .75, greys[rng.integers(7)] * rng.uniform(.72, 1.1))
    return h, "#6f675c"


def hedge():
    """A clipped hedge from close by: small glossy leaves lying every way, dark gaps between them."""
    h = Heap("hedge")
    rng, half = h.rng, h.tile / 2
    greens = [np.array(linear(c)) for c in ("#5b8f3c", "#4a7c34", "#74a84a", "#3f6d30", "#8dbb58")]
    for _ in range(6800):
        x, y, z = *rng.uniform(-half, half, 2), rng.uniform(0, 1) ** .7 * .035
        a, tilt, long = rng.uniform(0, 6.28), rng.normal(.1, .35), rng.uniform(.008, .014)
        out, side = np.array((math.cos(a) * math.cos(tilt), math.sin(a) * math.cos(tilt), math.sin(tilt))), np.array((-math.sin(a), math.cos(a), rng.normal(0, .25)))
        green, at, wide = greens[rng.integers(5)] * rng.uniform(.75, 1.2) * (.45 + 16 * z), np.array((x, y, z)), long * .30
        verts = [at, at + out * long * .3 + side * wide, at + out * long * .7 + side * wide * .85, at + out * long, at + out * long * .7 - side * wide * .85, at + out * long * .3 - side * wide, at + out * long * .5 - np.array((0, 0, long * .10))]
        h.put(verts, [(6, i, (i + 1) % 6) for i in range(6)], [green * k for k in (.8, 1, 1.05, 1.1, 1.05, 1, .82)], long)
    return h, "#16220e"


def sawn(size=192):
    """The end of a sawn log, filling the picture: drawn, not modelled."""
    y, x = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
    rng, a = np.random.default_rng(4), np.arctan2(y, x)
    r = np.hypot(x + .05, y - .04) * (1 + .025 * np.sin(3 * a + 1) + .012 * np.sin(7 * a))
    ring = .5 + .5 * np.sin(r * 58 + 1.2 * np.sin(r * 9))                                       # years, thick and thin
    pale, dark, bark = (np.array(linear(c)) for c in ("#e3c394", "#c79d66", "#8a6440"))
    out = pale + (dark - pale) * (.60 * ring ** 3 + .35 * np.clip(1 - r * 2.6, 0, 1))[..., None]
    for way, long in zip(rng.uniform(-np.pi, np.pi, 5), rng.uniform(.35, .9, 5)):               # it splits as it dries
        off = np.abs(np.angle(np.exp(1j * (a - way)))) * r
        out *= (1 - .55 * np.clip(1 - off / .016, 0, 1) * (r < long))[..., None]
    out *= (1 + rng.normal(0, .035, r.shape))[..., None]
    out += (bark - out) * np.clip((np.hypot(x, y) - .90) / .05, 0, 1)[..., None]
    out = np.clip(out, 0, 1)
    out = np.where(out <= .0031308, out * 12.92, 1.055 * out ** (1 / 2.4) - .055)
    image = bpy.data.images.new("sawn", size, size, alpha=False)
    image.pixels.foreach_set(np.concatenate([out, np.ones((size, size, 1))], 2).astype(np.float32).ravel())
    image.file_format, image.filepath_raw = "PNG", os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures", "sawn.png")
    image.save()


if __name__ == "__main__":
    asked = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(TILE)
    for name in asked + ([] if "--" in sys.argv else ["sawn"]):
        if name == "sawn":
            sawn()
            continue
        heap, ground = globals()[name]()
        heap.photograph(name, ground, *((1.0, 1.35) if name == "mown" else (.74, 1.0)))              # short grass lets more light in
