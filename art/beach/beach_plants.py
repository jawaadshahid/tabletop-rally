"""What grows on the Beach, and what the sea has left: marram grass along the dune, sea holly and thrift at its foot, and bladderwrack,
kelp and sea lettuce on the wrack line and the rocks. Each is thin sheets with a colour at every corner, as the Garden's plants are
(art/garden/plants.py), and lit the same way: once, at each corner, so in the game it costs no lighting. What stands sways in the
wind; what lies on the sand or the rock does not."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from beach_plan import *                                                # noqa: F401,F403
from beach_plan import ROAD, X, Y, back, in_pool, off_road, on_rocks
import plants

LYING = []                                                             # (x, y, radius) of what lies flat: it does not sway
srgb = lambda c: [min(1, 1.055 * max(0, v) ** (1 / 2.4) - .055 if v > .0031308 else v * 12.92) for v in c]     # for what takes its colours as the eye sees them


class Shore(plants.Plants):
    def marram(self, x, y, z=0.0, tall=.34, blades=26, spread=.035):
        """A tussock of marram grass: stiff rolled blades, grey-green, the longest bowing right over; a few dead straw ones among them."""
        for k in range(blades):
            a, far = random.uniform(0, 6.283), spread * math.sqrt(random.random())
            long = tall * random.uniform(.45, 1.0) * (1 - .5 * far / spread)
            lean = random.uniform(.10, .55) + far / spread * .35
            colour = random.choice(("#8fa368", "#7d9458", "#a3b27a", "#6f8850", "#9aa66e")) if random.random() > .16 else random.choice(("#cdbf8a", "#b9a873", "#d8cc9c"))
            foot, out = (x + far * math.cos(a), y + far * math.sin(a), z), (math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean))
            tip = Vector(foot) + Vector(out) * long * .8
            if self.clear(tip.x, tip.y, tip.z, .012):
                self.sheet(foot, out, (math.cos(a), math.sin(a), -.4), long, random.uniform(.0045, .0075), colour, curl=random.uniform(.5, 1.5), n=5, base=.42, tip=1.12, shape=.5)

    def holly(self, x, y, z=0.0, r=.05):
        """Sea holly: a low rosette of spiny blue-grey leaves, with a thistle head or two."""
        for k in range(13):
            a, tilt = k * 2.4, .25 + .55 * (1 - k / 13)
            self.sheet((x, y, z + .004), (math.cos(a) * math.cos(tilt), math.sin(a) * math.cos(tilt), math.sin(tilt)), (0, 0, 1), r * random.uniform(.8, 1.15), r * .62, random.choice(("#9fb6b0", "#8ea9a6", "#b3c6bd")), curl=-.5, cup=.3, n=3, base=.6, tip=1.1, shape=1.2, notch=.12)
        for k in range(random.randint(1, 2)):
            a = random.uniform(0, 6.283)
            head = (x + .5 * r * math.cos(a), y + .5 * r * math.sin(a), z + r * 1.1)
            self.stalk((x, y, z), head, .0018, "#93aaa2", .15, n=2)
            self.dome(head, (0, 0, 1), .009, .012, "#7f9fc4", "#5f7fa8", rings=2, sides=7, rough=.2)
            self.ring(head, (0, 0, 1), 7, .016, .006, "#9fb7c9", .25, a, curl=-.3, n=2, base=.8)

    def thrift(self, x, y, z=0.0):
        """Thrift: a cushion of fine dark leaves, and pink heads on thin stalks."""
        for k in range(30):
            a, far = random.uniform(0, 6.283), .013 * math.sqrt(random.random())
            self.sheet((x + far * math.cos(a), y + far * math.sin(a), z + .002), (math.cos(a), math.sin(a), .35), (0, 0, 1), random.uniform(.016, .028), .0026, random.choice(("#4f7a45", "#5f8a4f", "#44703f")), curl=-.6, n=2, base=.5, tip=1.1)
        for k in range(random.randint(3, 6)):
            a, far = random.uniform(0, 6.283), random.uniform(.004, .028)
            head = (x + far * math.cos(a), y + far * math.sin(a), z + random.uniform(.045, .07))
            if self.clear(*head, .012):
                self.stalk((x + far * .5 * math.cos(a), y + far * .5 * math.sin(a), z), head, .0011, "#7f9a5f", .12, n=2)
                self.dome(head, (0, 0, 1), .0085, .006, random.choice(("#e88fb4", "#f0a9c6", "#dc79a4")), "#c95f8f", rings=2, sides=8, rough=.35)

    def ribbon(self, path, wide, colour, ruffle=0.0, base=.8, tip=1.0, rib=1.0, blunt=.12):
        """A limp strap lying along a path: as wide all the way, its end round, its edges going up and down by `ruffle`.
        rib: how light its middle is beside its edges."""
        path, n, phase = [Vector(p) for p in path], len(path), random.uniform(0, 6.28)
        colour = Vector(plants.linear(colour)) if isinstance(colour, str) else colour
        verts, tints, faces = [], [], []
        for k, p in enumerate(path):
            t = k / (n - 1)
            way = path[min(k + 1, n - 1)] - path[max(k - 1, 0)]
            side = Vector((-way.y, way.x, 0)).normalized()
            half = wide / 2 * min(1, .55 + 3 * t) * (math.sqrt(max(.04, 1 - ((t - 1 + blunt) / blunt) ** 2)) if t > 1 - blunt else 1)
            wave, tone = ruffle * math.sin(k * 2.3 + phase), colour * (base + (tip - base) * t)
            verts += [p - side * half + Vector((0, 0, wave)), p + Vector((0, 0, .0012 * rib)), p + side * half - Vector((0, 0, wave * .8))]
            tints += [tone * (.9 + 4 * wave / max(wide, .001)), tone * rib, tone * (.86 - 4 * wave / max(wide, .001))]
        for k in range(n - 1):
            a, b = 3 * k, 3 * k + 3
            faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2)]
        self.add(verts, faces, tints)

    def frond(self, foot, way, long, wide, colour, forks=2, bladders=True, lift=.004):
        """One branch of bladderwrack: a flat strap with a rib, that forks in two again and again, a pair of bladders along it, and
        at the last fork the swollen yellow tips it breeds from."""
        foot, way = Vector(foot), Vector((way[0], way[1], 0)).normalized()
        side, bow = Vector((-way.y, way.x, 0)), random.uniform(-.22, .22)
        path = [foot + way * long * t + side * long * bow * math.sin(math.pi * t) + Vector((0, 0, lift + .002 * math.sin(math.pi * t))) for t in (0, .34, .67, 1)]
        self.ribbon(path, wide, colour, ruffle=wide * .08, base=.8, tip=1.0, rib=.72, blunt=.3 if not forks else .02)
        if bladders and long > .02 and forks:
            for s in (-1, 1):
                at = path[2] + side * s * wide * .27 + Vector((0, 0, .002))
                self.dome(tuple(at), (0, 0, 1), wide * .17, wide * .11, srgb(colour * 1.4), srgb(colour * .9), rings=2, sides=6)
        tip = path[-1]
        if forks:
            for s in (-1, 1):
                a = s * random.uniform(.22, .55) + bow
                turned = Vector((way.x * math.cos(a) - way.y * math.sin(a), way.x * math.sin(a) + way.y * math.cos(a), 0))
                self.frond(tuple(tip - Vector((0, 0, lift))), turned, long * random.uniform(.6, .8), wide * .86, colour * random.uniform(.92, 1.1), forks - 1, bladders, lift + .0012)
        else:
            self.dome(tuple(tip - way * wide * .2 + Vector((0, 0, .001))), (0, 0, 1), wide * .3, wide * .12, srgb(colour * 1.35 + Vector((.025, .02, 0))), srgb(colour), rings=2, sides=6)

    def wrack(self, x, y, z=0.0, r=.07, fronds=5, colour=None):
        """A clump of bladderwrack thrown up by the tide, lying in a heap: brown going to olive at its tips, nearly black where it
        is piled thick and still wet. Under it the sand is dark with the wet it holds."""
        tone = Vector(plants.linear(colour or random.choice(("#5a4e2a", "#6a572e", "#4a4524", "#6f5a2e", "#2c2618", "#3a2f1e"))))
        for k in range(fronds + 5):
            a, far = random.uniform(0, 6.283), r * .45 * math.sqrt(random.random())
            out = a + random.uniform(-1.1, 1.1)
            self.frond((x + far * math.cos(a), y + far * math.sin(a), z), (math.cos(out), math.sin(out)), r * random.uniform(.36, .56), r * random.uniform(.15, .2), tone * random.uniform(.6, 1.15), forks=random.choice((1, 2, 2)), lift=.0022 + .0007 * k)
        LYING.append((x, y, r * 1.6))

    def kelp(self, x, y, turn, long=.4, z=0.0):
        """Sugar kelp torn off its rock: the claw it held on by, a short stalk, and one long strap, yellow-brown, limp on the sand,
        crinkled all down its middle and frilled along its edges."""
        tone = Vector(plants.linear(random.choice(("#5a4a22", "#4c3d1c", "#66552a"))))
        way, side = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
        foot, bend, swing = Vector((x, y, z + .004)), random.uniform(0, 6.28), random.uniform(.08, .2)
        along = lambda t: foot + way * long * t + side * long * swing * math.sin(t * 5.1 + bend) + Vector((0, 0, .002 + .0035 * abs(math.sin(t * 23 + bend))))
        for k in range(11):                                      # the holdfast: a knot of little roots
            a = math.atan2(-way.y, -way.x) + random.uniform(-1.5, 1.5)
            self.stalk(tuple(foot), tuple(foot + Vector((math.cos(a), math.sin(a), 0)) * random.uniform(.005, .012)), .0021, srgb(tone * random.uniform(.6, 1)), .4, sides=4, n=3)
        self.stalk(tuple(foot), tuple(along(.12)), .0032, srgb(tone * .75), .1, sides=5, n=2)
        n = 30
        path, verts, tints, faces = [along(.12 + .88 * k / n) for k in range(n + 1)], [], [], []
        for k, p in enumerate(path):
            t = k / n
            ahead = (path[min(k + 1, n)] - path[max(k - 1, 0)])
            across = Vector((-ahead.y, ahead.x, 0)).normalized()
            half = long * .06 * min(1, .25 + 6 * t) * math.sin(math.pi * (.06 + .9 * t) ** .7) ** .6
            frill = .004 * math.sin(k * 1.7 + bend)
            verts += [p - across * half * (1 + .05 * math.sin(k * 1.1 + bend)) + Vector((0, 0, frill)), p - across * half * .45, p + across * half * .45 + Vector((0, 0, .0015 * math.cos(k * 2.2))), p + across * half * (1 + .05 * math.cos(k * .9 + bend)) - Vector((0, 0, frill))]
            shade = 1 + .34 * math.sin(k * 2.2 + bend)             # the crinkles down its middle catch the light
            tints += [tone * (.62 + .2 * math.sin(k * 1.3)), tone * 1.05 * shade, tone * 1.15 / shade, tone * (.74 + .2 * math.cos(k * 1.1))]
        for k in range(n):
            a, b = 4 * k, 4 * k + 4
            faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2), (a + 2, b + 2, b + 3, a + 3)]
        self.add(verts, faces, tints)
        LYING.append((x + way.x * long * .5, y + way.y * long * .5, long * .75))

    def lettuce(self, x, y, z=0.0, r=.03):
        """Sea lettuce: a thin green rag, crumpled, paler where it has dried."""
        for k in range(5):
            a = random.uniform(0, 6.283)
            self.sheet((x, y, z + .003), (math.cos(a), math.sin(a), random.uniform(0, .3)), (0, 0, 1), r * random.uniform(.7, 1.2), r * random.uniform(.6, .9), random.choice(("#5f8f3a", "#74a045", "#557f34", "#8aa85a")), curl=random.uniform(-.7, .5), cup=random.uniform(-.3, .3), n=3, base=.8, tip=1.05, shape=.9)
        LYING.append((x, y, r * 1.5))

    def feather(self, x, y, turn, long=.07, z=0.0):
        """A gull's feather: white with a grey tip, its two vanes either side of the quill."""
        way = Vector((math.cos(turn), math.sin(turn), .12))
        self.stalk((x, y, z + .003), tuple(Vector((x, y, z + .003)) + way * long), .0007, "#e9e4d8", .08, n=2)
        for s in (-1, 1):
            self.sheet((x + way.x * long * .22, y + way.y * long * .22, z + .004), tuple(way + Vector((-way.y, way.x, 0)) * s * .16), (0, 0, 1), long * .8, long * .2, Vector(plants.linear("#f4f1ea")), curl=-.15, n=4, base=1.0, tip=.62, shape=.8, fold=.93)
        LYING.append((x, y, long))


def on_sand(kind):
    """The same plant, stood on the sand as it lies there: given at nought, soft sand would bury its foot."""
    def stand(self, x, y, *more, **others):
        from beach_models import sand_high
        z = more[0] if more else others.pop('z', 0.0)
        return kind(self, x, y, z if z else sand_high(*back(x, y)) + .001, *more[1:], **others)
    return stand


def planting(quick):
    """Plants everything, and gives back the meshes and what lights them once the room is ready."""
    import beach_models
    random.seed(31)
    for name in ('holly', 'thrift', 'wrack', 'lettuce'):
        setattr(Shore, name, on_sand(getattr(Shore, name)))
    shore = Shore([p[1:3] + (p[4], p[3]) for p in ROAD])
    # The dune along the back: marram thick behind the fence and thinner in front of it, with thrift and sea holly at its foot.
    for _ in range(190):
        x, y = random.uniform(.7, WIDE + .6), random.gauss(.16, .16)
        if y < .5 and off_road(X(x), Y(y)) > .12:
            shore.marram(X(x), Y(y), max(0, (.34 - y) * .35), tall=random.uniform(.2, .42), blades=random.randint(16, 30))
    for x, y, kind in ((1.2, .52, "holly"), (3.6, .5, "thrift"), (5.3, .48, "holly"), (6.9, .5, "thrift"), (7.6, .46, "thrift"), (9.2, .62, "holly"), (9.3, 2.0, "thrift"), (.82, 2.3, "holly"), (9.32, 3.3, "holly")):
        if off_road(X(x), Y(y)) > .12:
            getattr(shore, kind)(X(x), Y(y))
    # The wrack line: what the last high tide left, in a wavering band right across the beach.
    for _ in range(150):
        x = random.uniform(.7, 9.5)
        if math.hypot(x - CASTLE["x"], DRY_TO - .12 - CASTLE["y"]) < CASTLE["moat"] + .3:
            continue
        y = DRY_TO - .12 + .07 * math.sin(x * 2.3) + .04 * math.sin(x * 5.9 + 1) + random.gauss(0, .045)
        if off_road(X(x), Y(y)) > .05 and not on_rocks(x, y):
            luck = random.random()
            if luck < .62:
                shore.wrack(X(x), Y(y), 0, random.uniform(.04, .085), random.randint(3, 6))
            elif luck < .74:
                shore.lettuce(X(x), Y(y))
            elif luck < .82:
                shore.feather(X(x), Y(y), random.uniform(0, 6.283), random.uniform(.05, .08), beach_models.sand_high(x, y))
            elif luck < .9:
                shore.kelp(X(x), Y(y), random.uniform(0, 6.283), random.uniform(.22, .4), beach_models.sand_high(x, y))
    # The heaps of it on the road there: one for each patch the layout calls `wrack`.
    for s in (s for s in shapes if s["k"] == "sheet" and s["n"] == "wrack"):
        cx, cy = sum(p[0] for p in s["p"]) / 4 * U, -sum(p[1] for p in s["p"]) / 4 * U
        for _ in range(3):
            shore.wrack(cx + random.gauss(0, .014), cy + random.gauss(0, .016), .001, random.uniform(.045, .07), random.randint(4, 6))
    # On the rocks: wrack where the layout says it is slippery, and tufts of it and of lettuce round the pools.
    for s in (s for s in shapes if s["k"] == "sheet" and s["n"] == "weed"):
        cx, cy = sum(p[0] for p in s["p"]) / 4 * U, -sum(p[1] for p in s["p"]) / 4 * U
        for _ in range(3):
            shore.wrack(cx + random.gauss(0, .03), cy + random.gauss(0, .03), ROCK + .001, random.uniform(.05, .08), random.randint(4, 6), random.choice(("#4a4a22", "#3f3d1e", "#56522a")))
    for _ in range(110):
        x, y = random.uniform(7.3, WIDE), random.uniform(3.9, DEEP)
        if on_rocks(x, y) and not in_pool(x, y, .02) and off_road(X(x), Y(y), ROCK) > .06 and (in_pool(x, y, .12) or random.random() < .25):
            (shore.wrack if random.random() < .7 else shore.lettuce)(X(x), Y(y), ROCK + .001)
    done = shore.patches(.8)
    print("Plants:", [len(part.verts) for part in done], "corners,", sum(len(part.faces) for part in done), "faces")
    grown = [part.mesh(f"Plants {k}") for k, part in enumerate(done)]
    return grown, leaf_light(grown, quick)


def standing(x, y, z):
    """How high the ground is under a plant: what lies flat is taken to be at its own height, and so does not sway."""
    if any(math.hypot(x - a, y - b) < r for a, b, r in LYING):
        return z
    px, py = back(x, y)
    return ROCK if on_rocks(px, py) else max(0, (.34 - py) * .35)


def leaf_light(grown, quick):
    """How plants look in the light, worked out at each corner; a third of it shines through from behind. As the Garden's."""
    mat = bpy.data.materials.new("leafy")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf, out = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"), next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    tint, front, behind, mix = (nodes.new(k) for k in ("ShaderNodeVertexColor", "ShaderNodeBsdfDiffuse", "ShaderNodeBsdfTranslucent", "ShaderNodeMixShader"))
    tint.layer_name, mix.inputs[0].default_value = "Tint", .33
    links.new(tint.outputs[0], front.inputs[0])
    links.new(tint.outputs[0], behind.inputs[0])
    links.new(front.outputs[0], mix.inputs[1])
    links.new(behind.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    for o in grown:
        o.data.materials.append(mat)

    def light():
        scene = bpy.context.scene
        bpy.data.objects["Window"].hide_render = True
        scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.transmission_bounces = 16 if quick else 96, 5, 4, 4
        scene.render.bake.target = "VERTEX_COLORS"
        settings = scene.render.bake
        settings.use_pass_direct = settings.use_pass_indirect = settings.use_pass_color = settings.use_pass_diffuse = settings.use_pass_transmission = True
        settings.use_pass_glossy = settings.use_pass_emit = False
        for o in grown:
            o.data.color_attributes.active_color = o.data.color_attributes["Light"]
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type="COMBINED")
            held = np.empty(len(o.data.vertices) * 4, np.float32)
            o.data.color_attributes["Light"].data.foreach_get("color", held)
            held = held.reshape(-1, 4)
            held[:, :3] = np.clip(held[:, :3] / 2, 0, 1)     # the game doubles it again: a white feather in the sun is brighter than 1
            held[:, 3] = 1
            o.data.color_attributes["Light"].data.foreach_set("color", held.ravel())
        for o in grown:                                      # how far the wind moves each corner: more, the higher it is over its own ground
            corners = np.empty(len(o.data.vertices) * 3, np.float32)
            o.data.vertices.foreach_get("co", corners)
            corners = corners.reshape(-1, 3)
            o.data.color_attributes["Light"].data.foreach_get("color", held := np.empty(len(corners) * 4, np.float32))
            held[3::4] = np.clip([z - standing(x, y, z) for x, y, z in corners], 0, .25) / .25
            o.data.color_attributes["Light"].data.foreach_set("color", held)
        tint.layer_name = "Light"
        for o in grown:
            o.data.color_attributes.remove(o.data.color_attributes["Tint"])
        for link in list(out.inputs["Surface"].links):
            links.remove(link)
        links.new(tint.outputs[0], bsdf.inputs["Base Color"])
        links.new(tint.outputs[1], bsdf.inputs["Alpha"])     # or the exporter leaves that number out
        links.new(bsdf.outputs[0], out.inputs["Surface"])
    return light
