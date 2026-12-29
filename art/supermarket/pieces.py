"""What every part of the Supermarket's artwork shares: the office's tools with this track's own data, finishes of its own, and a few
shapes that many of its models are made from. build_supermarket_art.py runs it all."""
import json
import math
import os
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OFFICE, NURSERY, OUT = os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "nursery"), os.path.join(HERE, "..", "..", "src", "assets", "supermarket")
sys.path[:0] = [OFFICE, os.path.join(HERE, "..", "garage")]
sys.path.append(NURSERY)                                  # for its light.py alone, which asks nothing of the room it is in
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
data = json.load(open(os.path.join(OUT, "supermarket-track.json")))

import making                                                           # noqa: E402
from making import FRONT, RIGHT, U, Maker, linear, ring, toned          # noqa: E402,F401

import build_office_art as room_kit                                     # noqa: E402

ROOM = (9.2, 7.0)                                        # as in build-supermarket.mjs
MID = (ROOM[0] / 2, ROOM[1] / 2)
SUN_COLOUR = (1, .965, .91)                              # the lights over the shop floor, as one: the same in supermarket-render.ts
WORK = tempfile.mkdtemp()
# The shop all round is looked at from over the middle aisle, for what shines to reflect.
room_kit.__dict__.update(data={**data, "hazards": {"cradle": {"x": .4 / U, "y": .6 / U, "z": .9 / U}}, "laptop": None}, track=data["track"], shapes=data["shapes"], OUT=WORK,
                         SUN=1.15, SUN_COLOUR=SUN_COLOUR, SUN_WIDE=math.radians(7), SKY=.42, SKY_COLOUR=(.93, .96, 1))

# ------------------------------------------------------------------ finishes of its own
MINE, THEIRS = os.path.join(HERE, "textures"), os.path.join(NURSERY, "textures")
office_picture = making.picture


def picture(name, plain=False):
    for folder in (MINE, THEIRS):
        path = os.path.join(folder, name + ".png")
        if os.path.exists(path):
            image = bpy.data.images.load(path, check_existing=True)
            if plain:
                image.colorspace_settings.name = "Non-Color"
            return image
    return office_picture(name, plain)


making.picture = picture
# Lettering that is the same on every computer: the Nursery's Fredoka, under the SIL Open Font Licence beside it.
making.lettering = lambda: bpy.data.fonts.load(os.path.join(THEIRS, "Fredoka-SemiBold.ttf"), check_existing=True)
if os.path.exists(os.path.join(MINE, "labels.json")):
    making.PRINT.update(json.load(open(os.path.join(MINE, "labels.json"))))
making.FINISHES.update({
    "vinyl": dict(tex="vinyl", tile=2.4, uv="", relief=.25, rough=.3),          # the shop floor: make_textures.py
    "label": dict(tex="labels", rough=.5, tile=1, uv="own"),                    # every packet's printing, on one sheet
    "enamel": dict(rough=.3, shiny=.5),                                         # white cabinets
    "rubber": dict(rough=.85),
    "wire": dict(rough=.22, metal=.95),
    "frost": dict(rough=.35, shiny=.4, clear=.42),                              # a freezer's glass, misted
    "pane": dict(rough=.04, shiny=.6, clear=.16),
    "peel": dict(rough=.5, shiny=.35),
    "leafy": dict(rough=.6),
    "lit": dict(rough=.2),
    "ice": dict(rough=.25, shiny=.6),
    "perf": dict(tex="perf", tile=.2, uv="", relief=.6, rough=.5),
})
MODELS = {}


def model(*names):
    def keep(make):
        MODELS.update(dict.fromkeys(names, make))
        return make
    return keep


def plan(name, group=""):
    """A Maker whose x and y are the plan's metres, y turned over: see `on`."""
    m = Maker(name, group)
    m.at = Matrix.Translation((-MID[0], MID[1], 0))
    return m


def on(x, y, z=0.0):
    return x, -y, z


def where(s):
    """Where a shape of the layout is on the plan, in metres."""
    if "p" in s:
        return sum(p[0] for p in s["p"]) / len(s["p"]) * U + MID[0], sum(p[1] for p in s["p"]) / len(s["p"]) * U + MID[1]
    return s["x"] * U + MID[0], s["y"] * U + MID[1]


def shrink_pictures():
    """Smaller pictures where nobody could tell, to keep the download down."""
    for image in bpy.data.images:
        name = os.path.splitext(os.path.basename(image.filepath))[0]
        size = {"vinyl-nrm": 512, "vinyl-orm": 512}.get(name)
        if size and image.size[0] > size:
            image.scale(size, size)


def mixed(a, b, k):
    """Between two colours."""
    p, q = toned(a), toned(b)
    return [x + (y - x) * max(0, min(1, k)) for x, y in zip(p, q)]


# ------------------------------------------------------------------ many small things in one mesh
LABELS = json.load(open(os.path.join(MINE, "labels.json"))) if os.path.exists(os.path.join(MINE, "labels.json")) else {}
PLAIN = ("satin", "gloss", "matte", "alloy", "chrome", "enamel", "rubber", "wire", "peel", "leafy", "lit", "glass", "pane", "frost", "ice", "liquid", "spilt", "glint")


class Pile:
    """Shelves full of packets are thousands of small things. A Pile gathers them into one mesh for each finish, every face with a colour
    of its own, and printed faces with their piece of the label sheet. Everything is in the Maker's own space: x along its width, y away
    from the player, z up. `done()` makes the meshes."""

    def __init__(self, m):
        self.m, self.parts = m, {}

    def _part(self, finish):
        assert finish == "label" or finish in PLAIN, finish + " needs a picture laid on it: make it with the Maker"
        if finish not in self.parts:
            bm = bmesh.new()
            self.parts[finish] = [bm, bm.loops.layers.uv.new("UVMap"), [], [], bm.faces.layers.int.new("which")]
        return self.parts[finish]

    def face(self, finish, corners, colour, uvs=None, smooth=False):
        """One face from its corners, anticlockwise as seen from outside."""
        bm, layer, tints, smooths, which = self._part(finish)
        f = bm.faces.new([bm.verts.new(c) for c in corners])
        f[which] = len(tints)
        if uvs:
            for loop, uv in zip(f.loops, uvs):
                loop[layer].uv = uv
        tints.append(colour if not isinstance(colour, str) else toned(colour))
        smooths.append(smooth)
        return f

    def printed(self, name, corners, colour="#ffffff", spin=0):
        """A piece of the label sheet on a four-cornered face: corners from its bottom left, anticlockwise."""
        x0, y0, x1, y1 = LABELS[name]
        uvs = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        return self.face("label", corners, colour, [uvs[(i - spin) % 4] for i in range(4)])

    def box(self, finish, colour, size, at=(0, 0, 0), turn=0.0, front=None, back=None, top=None, side=None, spin=0, bottom=False):
        """A box standing with the middle of its foot at `at`. `front`, `top` and `side` name labels for those faces; `back` too."""
        w, d, h = size
        cos, sin = math.cos(turn), math.sin(turn)
        p = lambda x, y, z: (at[0] + x * cos - y * sin, at[1] + x * sin + y * cos, at[2] + z)
        a, b, c, e = (-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)
        sides = ((a, b, front), (b, c, side), (c, e, back), (e, a, side))
        for (x0, y0), (x1, y1), label in sides:
            corners = [p(x0, y0, 0), p(x1, y1, 0), p(x1, y1, h), p(x0, y0, h)]
            if label:
                self.printed(label, corners)
            else:
                self.face(finish, corners, colour)
        lid = [p(*a, h), p(*b, h), p(*c, h), p(*e, h)]
        if top:
            self.printed(top, lid, spin=spin)
        else:
            self.face(finish, lid, colour)
        if bottom:
            self.face(finish, [p(*e, 0), p(*c, 0), p(*b, 0), p(*a, 0)], colour)

    def lathe(self, finish, colour, profile, at=(0, 0, 0), sides=12, smooth=True, squash=1.0, turn=0.0):
        """Something round from its outline, (radius, height) from the bottom up."""
        rings = []
        for r, z in profile:
            rings.append([(at[0] + r * math.cos(turn + k * 2 * math.pi / sides), at[1] + r * squash * math.sin(turn + k * 2 * math.pi / sides), at[2] + z) for k in range(sides)] if r > 1e-6 else None)
        for (low, (r0, z0)), (high, (r1, z1)) in zip(zip(rings, profile), zip(rings[1:], profile[1:])):
            for i in range(sides):
                k = (i + 1) % sides
                if low is None and high is None:
                    break
                if low is None:
                    self.face(finish, [(at[0], at[1], at[2] + z0), high[k], high[i]], colour, smooth=smooth)
                elif high is None:
                    self.face(finish, [low[i], low[k], (at[0], at[1], at[2] + z1)], colour, smooth=smooth)
                else:
                    self.face(finish, [low[i], low[k], high[k], high[i]], colour, smooth=smooth)

    def wrap(self, name, r, z0, z1, at=(0, 0, 0), sides=12, arc=2 * math.pi, front=.5, turn=0.0, colour="#ffffff"):
        """A label round something, `arc` radians of the way. `front` is which part of it, 0 to 1, faces the player."""
        x0, y0, x1, y1 = LABELS[name]
        start = -math.pi / 2 + turn - arc * front
        n = max(3, round(sides * arc / (2 * math.pi)))
        for i in range(n):
            a, b = start + arc * i / n, start + arc * (i + 1) / n
            u, v = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            self.face("label", [(at[0] + r * math.cos(a), at[1] + r * math.sin(a), at[2] + z0), (at[0] + r * math.cos(b), at[1] + r * math.sin(b), at[2] + z0),
                                (at[0] + r * math.cos(b), at[1] + r * math.sin(b), at[2] + z1), (at[0] + r * math.cos(a), at[1] + r * math.sin(a), at[2] + z1)], colour,
                      [(u, y0), (v, y0), (v, y1), (u, y1)], smooth=True)

    def disc(self, name, r, at=(0, 0, 0), sides=14, turn=0.0, colour="#ffffff"):
        """A round label lying flat, face up: the round middle of its piece of the sheet."""
        x0, y0, x1, y1 = LABELS[name]
        ring = [(math.cos(k * 2 * math.pi / sides), math.sin(k * 2 * math.pi / sides)) for k in range(sides)]
        cos, sin = math.cos(turn), math.sin(turn)
        self.face("label", [(at[0] + r * (x * cos - y * sin), at[1] + r * (x * sin + y * cos), at[2]) for x, y in ring], colour,
                  [((x0 + x1) / 2 + x * (x1 - x0) / 2, (y0 + y1) / 2 + y * (y1 - y0) / 2) for x, y in ring])

    def ball(self, finish, colour, r, at=(0, 0, 0), squash=(1, 1, 1), rings=5, sides=9, colour_at=None, turn=0.0):
        """A ball, or with `squash` an egg, its lowest point at `at`. `colour_at(share up it, angle round it)` may give each face its colour."""
        cos, sin = math.cos(turn), math.sin(turn)

        def spot(i, k):
            up, a = math.pi * i / rings, 2 * math.pi * k / sides
            x, y, z = r * squash[0] * math.sin(up) * math.cos(a), r * squash[1] * math.sin(up) * math.sin(a), r * squash[2] * (1 - math.cos(up))
            return at[0] + x * cos - y * sin, at[1] + x * sin + y * cos, at[2] + z
        for i in range(rings):
            for k in range(sides):
                c = colour_at(i / rings, k / sides) if colour_at else colour
                if i == 0:
                    self.face(finish, [spot(0, 0), spot(1, k + 1), spot(1, k)], c, smooth=True)
                elif i == rings - 1:
                    self.face(finish, [spot(i, k), spot(i, k + 1), spot(rings, 0)], c, smooth=True)
                else:
                    self.face(finish, [spot(i, k), spot(i, k + 1), spot(i + 1, k + 1), spot(i + 1, k)], c, smooth=True)

    def done(self):
        made = []
        for finish, (bm, _, tints, smooths, which) in self.parts.items():
            if finish != "label":                           # corners that meet are one corner, so that what is round is smooth
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
            # Welding can drop a face that lay exactly on another: colours go by what is left.
            left = [f[which] for f in bm.faces]
            obj = self.m.add(bm, finish, "#ffffff", own_uv=finish == "label", as_drawn=True)
            tint = obj.data.color_attributes["Tint"].data
            for p, i in zip(obj.data.polygons, left):
                p.use_smooth = smooths[i]
                rgb = linear(tints[i])
                for k in p.loop_indices:
                    tint[k].color = (*rgb, 1)
            made.append(obj)
        self.parts = {}
        return made


def rect_of(name, which=0):
    """Where one of the layout's boxes is on the plan, in metres: x0, y0, x1, y1, z0, z1."""
    s = [s for s in data["shapes"] if s["n"] == name][which]
    x, y = s["x"] * U + MID[0], s["y"] * U + MID[1]
    return x - s["halfX"] * U, y - s["halfY"] * U, x + s["halfX"] * U, y + s["halfY"] * U, s["z0"] * U, s["z1"] * U
