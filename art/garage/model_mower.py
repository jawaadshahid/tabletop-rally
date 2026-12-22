"""Model the petrol rotary lawn mower in props.blend (collection Prop.Mower).

    blender -b art/garage/props.blend -P art/garage/model_mower.py

Replaces everything in Prop.Mower, so only re-run it to start the mower over.
After that, refine the mower by hand in props.blend.

The mower lies upside down across the start straight, resting on its engine and
folded handle, grass catcher off. Its blade spans the open deck like a bridge:
the cars drive up a plank, across the blade and off its bent tip.

Empties:
  Mower.root   the prop's place in the shed: floor level, X along the track.
               The blade, grass catcher and clippings hang off it, the right way up.
  Mower.body   the mower itself, modelled upright (X across the deck, -Y forwards,
               Z up, origin mid-deck on the floor) and turned over by this empty.

The blade's driving face is gameplay: keep it where it is (top .401 m above the
floor, from x -.26 to +.26, the last .06 bent up by .015). The invisible faces the
cars really drive on are in garage-shed.blend, made by build_garage_blend.py (MOWER).
"""
import math
import random

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

H = .438   # height of the engine shroud top, the mower's highest point when upright
BLADE = {"half": .26, "w": .035, "top": .401, "thick": .006, "kick": .06, "rise": .015}
random.seed(3)


# ------------------------------------------------------------- materials
def material(name, colour, roughness=.5, metallic=0., tile=.4):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    mat["tile"] = tile
    return mat


M = {
    "deck": bpy.data.materials["Mower green"],
    "black": bpy.data.materials["Black plastic"],
    "rubber": bpy.data.materials["Tyre rubber"],
    "steel": bpy.data.materials["Brushed steel"],
    "chrome": bpy.data.materials["Chrome"],
    "yellow": bpy.data.materials["Tool handle yellow"],
    "red": bpy.data.materials["Tool chest red"],
    "rope": bpy.data.materials["Mop strings"],
    "engine": material("Mower engine alloy", (.32, .33, .34), roughness=.45, metallic=.7),
    "shroud": material("Mower engine shroud", (.06, .065, .07), roughness=.35),
    "hub": material("Mower wheel hub grey", (.2, .21, .2), roughness=.5),
    "tank": material("Mower fuel tank", (.72, .68, .56), roughness=.35),
    "muffler": material("Mower muffler", (.16, .13, .11), roughness=.7, metallic=.6),
    "bag": material("Grass catcher fabric", (.07, .09, .075), roughness=.95),
    "label": material("Mower label cream", (.86, .82, .7), roughness=.4),
    "grass": material("Grass clippings", (.2, .38, .08), roughness=.9),
    "grass_dry": material("Grass clippings dry", (.26, .3, .1), roughness=.9),
    "caked": material("Caked grass under the deck", (.1, .14, .05), roughness=.95),
    "blade": material("Mower blade steel", (.4, .41, .42), roughness=.38, metallic=1., tile=.25),
}


# --------------------------------------------------------------- helpers
col = bpy.data.collections["Prop.Mower"]
for o in list(col.objects):
    bpy.data.objects.remove(o)
root = bpy.data.objects.new("Mower.root", None)
root.empty_display_size = .3
root.location = col.instance_offset
col.objects.link(root)
body = bpy.data.objects.new("Mower.body", None)
body.empty_display_size = .2
body.location = (0, 0, H)
body.rotation_euler = (0, math.pi, 0)   # upside down; X still runs along the track
col.objects.link(body)
body.parent = root
catcher = bpy.data.objects.new("Mower.catcher", None)
catcher.empty_display_size = .15
catcher.location = (-.14, .71, 0)
catcher.rotation_euler[2] = 1.9
col.objects.link(catcher)
catcher.parent = root
PARENT = body


def finish(name, bm, mat, smooth=True, bevel=0.0, mats=None):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    for m in [mat] + (mats or []):
        mesh.materials.append(m)
    col.objects.link(obj)
    obj.parent = PARENT
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.harden_normals = smooth
    return obj


def rbox(name, centre, size, mat, bevel=.006, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(centre) @ euler(rot), verts=bm.verts)
    return finish(name, bm, mat, smooth=False, bevel=bevel)


def euler(rot):
    return Euler(rot).to_matrix().to_4x4()


def revolve(name, profile, mat, centre=(0, 0, 0), axis="Z", segments=32, bumps=None, smooth=True, rot=(0, 0, 0)):
    """profile: (radius, height) pairs, revolved around axis. bumps(k, i) -> extra radius (tread)."""
    bm = bmesh.new()
    rings = []
    for k in range(segments):
        a = 2 * math.pi * k / segments
        ring = []
        for i, (r, h) in enumerate(profile):
            r = r + (bumps(k, i) if bumps else 0)
            p = {"Z": (r * math.cos(a), r * math.sin(a), h),
                 "X": (h, r * math.cos(a), r * math.sin(a)),
                 "Y": (r * math.cos(a), h, r * math.sin(a))}[axis]
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for k in range(segments):
        a, b = rings[k], rings[(k + 1) % segments]
        for i in range(len(profile) - 1):
            quad = [a[i], b[i], b[i + 1], a[i + 1]]
            if len({v.co.to_tuple(6) for v in quad}) >= 3:
                try:
                    bm.faces.new(quad)
                except ValueError:
                    pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(centre) @ euler(rot), verts=bm.verts)
    return finish(name, bm, mat, smooth=smooth)


def rounded_path(points, radius, steps=5):
    """Replace each inner corner of a polyline with a circular-ish arc."""
    pts = [Vector(p) for p in points]
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = pts[i - 1], pts[i], pts[i + 1]
        d1, d2 = (b - a), (c - b)
        r = min(radius, d1.length / 2.1, d2.length / 2.1)
        p0, p1 = b - d1.normalized() * r, b + d2.normalized() * r
        for s in range(steps + 1):
            t = s / steps
            out.append((1 - t) ** 2 * p0 + 2 * (1 - t) * t * b + t ** 2 * p1)
    out.append(pts[-1])
    return out


def sweep(name, points, radius, mat, segments=12, corner=.05, caps=True):
    """A tube along a polyline, corners rounded, frames carried along without twisting."""
    path = rounded_path(points, corner) if corner else [Vector(p) for p in points]
    bm = bmesh.new()
    rings = []
    tangent = (path[1] - path[0]).normalized()
    normal = tangent.orthogonal().normalized()
    for i, p in enumerate(path):
        t_new = ((path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])).normalized()
        axis = tangent.cross(t_new)
        if axis.length > 1e-6:
            normal = Matrix.Rotation(tangent.angle(t_new), 3, axis.normalized()) @ normal
        tangent = t_new
        binormal = tangent.cross(normal)
        rings.append([bm.verts.new(p + radius * (math.cos(2 * math.pi * k / segments) * normal +
                                                 math.sin(2 * math.pi * k / segments) * binormal))
                      for k in range(segments)])
    for a, b in zip(rings, rings[1:]):
        for k in range(segments):
            bm.faces.new([a[k], a[(k + 1) % segments], b[(k + 1) % segments], b[k]])
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return finish(name, bm, mat)


def loft(name, rings, mat, cap_start=False, cap_end=True, smooth=True):
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for k in range(n):
            bm.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    for ring, on in ((vs[0], cap_start), (vs[-1], cap_end)):
        if on:
            c = bm.verts.new(sum((v.co for v in ring), Vector()) / n)
            for k in range(n):
                bm.faces.new([ring[k], ring[(k + 1) % n], c])
    return finish(name, bm, mat, smooth=smooth)


def outline(w, l, r_front, r_back, steps=6):
    """Rounded rectangle in XY, front at -Y. Returns a closed CCW list of (x, y)."""
    pts = []
    corners = [((w / 2 - r_back, l / 2 - r_back), r_back, 0), ((-w / 2 + r_back, l / 2 - r_back), r_back, 90),
               ((-w / 2 + r_front, -l / 2 + r_front), r_front, 180), ((w / 2 - r_front, -l / 2 + r_front), r_front, 270)]
    for (cx, cy), r, start in corners:
        for s in range(steps + 1):
            a = math.radians(start + 90 * s / steps)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def blob(name, centre, radius, mat, height=.004, seed=0, wobble=.35, segments=18):
    rnd = random.Random(seed)
    phase = [rnd.uniform(0, 6.3) for _ in range(3)]
    ring = []
    for k in range(segments):
        a = 2 * math.pi * k / segments
        r = radius * (1 + wobble * (.5 * math.sin(2 * a + phase[0]) + .3 * math.sin(3 * a + phase[1]) +
                                    .2 * math.sin(5 * a + phase[2])))
        ring.append((centre[0] + r * math.cos(a), centre[1] + r * math.sin(a)))
    rings = [[(x, y, .0006) for x, y in ring],
             [(centre[0] + (x - centre[0]) * .6, centre[1] + (y - centre[1]) * .6, height) for x, y in ring]]
    return loft(name, rings, mat)


# ------------------------------------------------------------------ deck
# A pressed steel shell: skirt, rounded shoulder and a low dome, wider than long.
W, L = .5, .56
shape = outline(W, L, .15, .07)
deck_rings = [[(x * s, y * s, z) for x, y in shape] for s, z in
              ((1.0, .045), (1.0, .055), (1.0, .16), (.985, .19), (.95, .208), (.88, .222), (.7, .232), (.45, .236))]
deck = loft("Mower.deck", deck_rings, M["deck"])
deck.data.materials.append(M["caked"])
solid = deck.modifiers.new("Solidify", "SOLIDIFY")
solid.thickness = .002
solid.material_offset = 1   # the inside of the shell: caked grass
# Rolled lip around the bottom of the skirt, and a front bumper.
sweep("Mower.deck.lip", [(x * 1.012, y * 1.012, .05) for x, y in shape] + [(shape[0][0] * 1.012, shape[0][1] * 1.012, .05)],
      .007, M["deck"], segments=8, corner=0, caps=False)
sweep("Mower.bumper", [(-.18, -.305, .12), (-.07, -.325, .12), (.07, -.325, .12), (.18, -.305, .12)], .012, M["black"], corner=.06)
for x in (-.18, .18):
    rbox(f"Mower.bumper.mount.{x}", (x, -.29, .12), (.03, .03, .03), M["black"], bevel=.004)
# Rear discharge chute where the catcher clips on.
rbox("Mower.chute", (0, .285, .13), (.3, .05, .13), M["black"], bevel=.01)

# ---------------------------------------------------------------- wheels
def wheel(name, x, y, r, w):
    side = 1 if x > 0 else -1
    tread = lambda k, i: .0035 if (i in (2, 3) and k % 2) else 0
    prof = [(r * .62, -w / 2), (r * .88, -w / 2), (r * .98, -w * .38), (r, -w * .2), (r, w * .2), (r * .98, w * .38),
            (r * .88, w / 2), (r * .62, w / 2)]
    revolve(f"{name}.tyre", prof, M["rubber"], centre=(x, y, r), axis="X", segments=36, bumps=tread)
    revolve(f"{name}.hub", [(0, -w * .42), (r * .63, -w * .42), (r * .63, w * .42), (r * .3, w * .46), (0, w * .46)],
            M["hub"], centre=(x, y, r), axis="X", segments=24, rot=(0, 0, 0 if side > 0 else math.pi))
    revolve(f"{name}.cap", [(0, w * .47), (r * .28, w * .47), (r * .22, w * .56), (0, w * .58)], M["deck"],
            centre=(x, y, r), axis="X", segments=20, rot=(0, 0, 0 if side > 0 else math.pi))
    # Height adjuster: a steel lever up the deck side with a black knob.
    sweep(f"{name}.lever", [(x - side * .025, y, r), (x - side * .03, y + .03, r + .06), (x - side * .03, y + .045, r + .1)],
          .005, M["steel"], segments=8, corner=.02)
    revolve(f"{name}.lever.knob", [(0, -.012), (.009, -.012), (.011, 0), (.009, .014), (0, .016)], M["black"],
            centre=(x - side * .03, y + .045, r + .11), segments=12)


for x in (-.275, .275):
    wheel(f"Mower.wheel.front.{'L' if x < 0 else 'R'}", x, -.19, .085, .045)
    wheel(f"Mower.wheel.rear.{'L' if x < 0 else 'R'}", x, .2, .1, .05)
# Each wheel turns on a short stub axle bolted to the deck side, so nothing crosses the open deck.
for x in (-.255, .255):
    for y, r in ((-.19, .085), (.2, .1)):
        sweep(f"Mower.axle.{x}.{y}", [(x * .96, y, r), (x * 1.04, y, r)], .008, M["steel"], segments=8, corner=0)

# ---------------------------------------------------------------- engine
EZ = .232   # deck top
ey = -.015
revolve("Mower.engine.base", [(0, EZ + .004), (.11, EZ + .004), (.115, EZ + .012), (.105, EZ + .022), (0, EZ + .022)], M["engine"],
        centre=(0, ey, 0), segments=24)
rbox("Mower.engine.block", (0, ey + .01, EZ + .07), (.2, .2, .1), M["engine"], bevel=.015)
for i in range(4):   # cooling fins on the cylinder head at the back
    rbox(f"Mower.engine.fin.{i}", (-.035, ey + .115, EZ + .045 + i * .02), (.11, .03, .006), M["engine"], bevel=.002)
# Engine shroud with the recoil starter dome on top.
revolve("Mower.shroud", [(0, EZ + .1), (.13, EZ + .1), (.135, EZ + .11), (.132, EZ + .16), (.12, EZ + .185), (.09, EZ + .2),
                          (.05, EZ + .205), (0, EZ + .206)], M["shroud"], centre=(0, ey, 0), segments=40)
revolve("Mower.shroud.vents", [(.1, EZ + .1955), (.106, EZ + .1935)], M["engine"], centre=(0, ey, 0), segments=40, smooth=False)
revolve("Mower.badge.top", [(0, EZ + .2065), (.045, EZ + .2065), (.044, EZ + .208), (0, EZ + .2085)], M["yellow"],
        centre=(0, ey, 0), segments=28)
revolve("Mower.badge.top.ring", [(.046, EZ + .2066), (.052, EZ + .2066), (.052, EZ + .2072), (.046, EZ + .2072)], M["red"],
        centre=(0, ey, 0), segments=28)
# Starter rope guide at the back of the shroud.
rbox("Mower.rope.guide", (.06, ey + .125, EZ + .15), (.03, .02, .02), M["black"], bevel=.004)
# Fuel tank (translucent-looking plastic) with a black cap, front left.
rbox("Mower.tank", (-.08, ey - .125, EZ + .135), (.13, .07, .08), M["tank"], bevel=.018)
revolve("Mower.tank.cap", [(0, 0), (.02, 0), (.021, .012), (.018, .02), (0, .021)], M["black"],
        centre=(-.1, ey - .125, EZ + .175), segments=16)
# Air filter cover, front right, with ribs and a wing nut.
rbox("Mower.airfilter", (.075, ey - .125, EZ + .125), (.1, .07, .1), M["black"], bevel=.012)
for i in range(3):
    rbox(f"Mower.airfilter.rib.{i}", (.075, ey - .162, EZ + .1 + i * .025), (.08, .006, .006), M["black"], bevel=.002)
revolve("Mower.airfilter.nut", [(0, 0), (.01, 0), (.01, .01), (0, .012)], M["steel"], centre=(.075, ey - .125, EZ + .175), segments=10)
# Primer bulb and choke lever.
revolve("Mower.primer", [(0, 0), (.013, 0), (.012, .008), (.007, .013), (0, .014)], M["red"],
        centre=(.01, ey - .14, EZ + .1), segments=16, rot=(math.radians(-60), 0, 0))
# Muffler with a perforated heat guard (steel box with slots) on the right.
rbox("Mower.muffler", (.13, ey + .06, EZ + .055), (.06, .11, .07), M["muffler"], bevel=.01)
rbox("Mower.muffler.guard", (.165, ey + .06, EZ + .058), (.012, .12, .08), M["steel"], bevel=.004)
for i in range(4):
    rbox(f"Mower.muffler.slot.{i}", (.1715, ey + .02 + i * .027, EZ + .058), (.002, .012, .05), M["black"], bevel=0)
# Spark plug and boot on the cylinder head.
sweep("Mower.plug", [(-.09, ey + .13, EZ + .07), (-.12, ey + .15, EZ + .07)], .007, M["steel"], segments=10, corner=0)
sweep("Mower.plug.boot", [(-.12, ey + .15, EZ + .07), (-.135, ey + .16, EZ + .075), (-.13, ey + .12, EZ + .12)], .009,
      M["black"], segments=10, corner=.015)
# Oil filler cap.
revolve("Mower.oilcap", [(0, 0), (.012, 0), (.012, .02), (.018, .022), (.018, .03), (0, .031)], M["yellow"],
        centre=(-.11, ey + .03, EZ + .01), segments=14)

# ---------------------------------------------------------------- handle
# Folded down to the floor (in body space the floor is z = H): the mower rests on it.
HR = .011   # handle tube radius
FZ = H - HR
for x in (-.205, .205):
    rbox(f"Mower.handle.bracket.{x}", (x, .27, .17), (.016, .05, .07), M["black"], bevel=.004)
    sweep(f"Mower.handle.lower.{x}", [(x, .27, .17), (x * 1.02, .5, FZ)], HR, M["black"], corner=0)
    side = 1 if x > 0 else -1
    revolve(f"Mower.handle.knob.{x}", [(0, 0), (.02, 0), (.022, .01), (.02, .02), (0, .02)], M["black"],
            centre=(x * 1.02 + side * .012, .5, FZ - .006), axis="X", segments=16, rot=(0, 0, 0 if side > 0 else math.pi))
sweep("Mower.handle.brace", [(-.205, .385, .3), (.205, .385, .3)], .008, M["black"], corner=0)
upper = [(-.209, .5, FZ), (-.215, .9, FZ), (.215, .9, FZ), (.209, .5, FZ)]
sweep("Mower.handle.upper", upper, HR, M["black"], corner=.06)
sweep("Mower.handle.grip", [(-.15, .9, FZ), (.15, .9, FZ)], HR * 1.45, M["rubber"], corner=0)
sweep("Mower.bail", [(-.2, .87, FZ + .004), (-.19, .845, FZ + .004), (.19, .845, FZ + .004), (.2, .87, FZ + .004)], .0055,
      M["red"], corner=.03, segments=8)
sweep("Mower.cable", [(.205, .86, FZ), (.228, .7, FZ), (.228, .52, FZ - .01), (.222, .4, .32), (.16, .25, .3),
                      (.12, ey + .08, EZ + .1)], .0035, M["black"], segments=6, corner=.08, caps=False)
for y, z in ((.7, FZ), (.45, .37)):
    rbox(f"Mower.cable.clip.{y}", (.22, y, z), (.02, .012, .02), M["black"], bevel=.003)
revolve("Mower.starter.grip", [(0, -.045), (.01, -.045), (.013, -.03), (.013, .03), (.01, .045), (0, .045)], M["black"],
        centre=(.207, .385, .3), axis="X", segments=14)
sweep("Mower.starter.rope", [(.19, .385, .3), (.12, .3, .32), (.06, ey + .135, EZ + .15)], .0025, M["rope"],
      segments=6, corner=.08, caps=False)

# ----------------------------------------------------------------- blade
# Back on the spindle, the right way up from here: across the deck rim, far tip bent up.
PARENT = root


def bar(name, stations, half_w, thick, mat, y=0.0):
    """A flat bar along X: stations are (x, top z)."""
    bm = bmesh.new()
    rings = []
    for x, z in stations:
        rings.append([bm.verts.new(p) for p in ((x, y - half_w, z - thick), (x, y + half_w, z - thick),
                                                (x, y + half_w, z), (x, y - half_w, z))])
    for a, b in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new([a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return finish(name, bm, mat, smooth=False)


bd = BLADE
kx = bd["half"] - bd["kick"]
tip = [(-bd["half"], bd["top"]), (kx, bd["top"]), (bd["half"], bd["top"] + bd["rise"])]
bar("Mower.blade", tip, bd["w"], bd["thick"], M["blade"])
# Sharpened cutting edges, on opposite sides at each end, as on a real blade.
bar("Mower.blade.edge.near", [(-bd["half"], bd["top"] + .0006), (-bd["half"] + .09, bd["top"] + .0006)], .005, .001, M["chrome"],
    y=bd["w"] - .006)
bar("Mower.blade.edge.far", [(kx - .03, bd["top"] + .0006), (kx, bd["top"] + .0006), (bd["half"], bd["top"] + bd["rise"] + .0006)],
    .005, .001, M["chrome"], y=-bd["w"] + .006)
# Centre bolt, the adapter boss under the blade and the engine's crankshaft spindle.
revolve("Mower.blade.bolt", [(0, 0), (.012, 0), (.012, .003), (.009, .0045), (0, .0045)], M["steel"],
        centre=(0, 0, bd["top"]), segments=6, smooth=False)
revolve("Mower.blade.boss", [(.016, 0), (.034, 0), (.036, .015), (.03, .025), (.016, .025)], M["engine"],
        centre=(0, 0, bd["top"] - bd["thick"] - .025), segments=24)
revolve("Mower.spindle", [(0, 0), (.016, 0), (.016, .17), (0, .17)], M["steel"], centre=(0, 0, .205), segments=16)
# A few clumps of old grass stuck inside the deck.
for i, (x, y, r) in enumerate(((-.12, .14, .05), (.15, -.16, .04), (.18, .12, .03), (-.16, -.13, .035))):
    blob(f"Mower.deck.clump.{i}", (x, y), r, M["caked"], height=.008, seed=40 + i)
for o in [o for o in col.objects if o.name.startswith("Mower.deck.clump")]:
    o.location.z = .205

# --------------------------------------------------------- grass catcher
# Taken off and left on the floor beside the track. Fabric bag on a frame: soft sides
# that bulge and sag a little, hard plastic top.
PARENT = catcher
def bag_ring(y, w, z0, z1, sag=0.0, bulge=0.0, n=20):
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        cx, cz = math.cos(a), math.sin(a)
        # Superellipse cross-section in XZ.
        ex = math.copysign(abs(cx) ** .35, cx)
        ez = math.copysign(abs(cz) ** .35, cz)
        x = ex * (w / 2 + bulge * (1 - abs(ez)))
        z = (z0 + z1) / 2 + ez * (z1 - z0) / 2
        if ez > .5:
            z -= sag * (1 - abs(ex))
        pts.append((x, y, z))
    return pts


bag = [bag_ring(.31, .3, .09, .25), bag_ring(.36, .34, .07, .3, bulge=.01), bag_ring(.46, .37, .055, .33, .01, .018),
       bag_ring(.56, .38, .05, .335, .012, .02), bag_ring(.63, .36, .055, .32, .008, .012), bag_ring(.66, .3, .075, .29)]
loft("Mower.catcher.bag", bag, M["bag"])
# Seams along the bag's top edges.
for side in (-1, 1):
    sweep(f"Mower.catcher.seam.{side}", [(side * .15, .31, .25), (side * .185, .46, .325), (side * .19, .56, .33),
                                         (side * .15, .66, .29)], .004, M["black"], segments=6, corner=.04)
rbox("Mower.catcher.top", (0, .49, .335), (.3, .3, .02), M["black"], bevel=.012)
rbox("Mower.catcher.window", (0, .52, .3465), (.16, .12, .003), M["shroud"], bevel=0)
sweep("Mower.catcher.handle", [(-.08, .42, .345), (-.07, .44, .39), (.07, .44, .39), (.08, .42, .345)], .009, M["black"], corner=.025)
sweep("Mower.catcher.mouth", bag_ring(.305, .305, .085, .255, n=20) + [bag_ring(.305, .305, .085, .255, n=20)[0]],
      .008, M["black"], segments=8, corner=0, caps=False)

# ------------------------------------------------------- grass clippings
# Clumps knocked out of the deck when it was turned over, and a scatter of cuttings,
# kept off the road so they don't look like part of the course.
PARENT = root
for i, (x, y, r, mat) in enumerate(((-.36, .34, .05, "grass"), (.33, .36, .035, "grass_dry"), (.05, .42, .03, "grass"),
                                     (.38, -.32, .028, "grass"), (-.3, -.36, .04, "grass_dry"), (-.55, .95, .05, "grass"))):
    blob(f"Mower.clippings.{i}", (x, y), r, M[mat], height=.006 + r * .08, seed=i)
for i in range(18):
    a, d = random.uniform(0, 6.3), random.uniform(.34, .55)
    x, y = d * math.cos(a), d * math.sin(a) * 1.1
    if abs(y) < .24:
        y = math.copysign(.24 + random.uniform(0, .1), y)
    blob(f"Mower.clippings.bit.{i}", (x, y), random.uniform(.006, .012), M["grass"], height=.003, seed=20 + i, wobble=.5,
         segments=8)

# Apply the same world-space box UVs as the exporter, so textures look right in Blender too.
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export_garage import box_project
bpy.context.view_layer.update()
for o in col.objects:
    box_project(o)
tris = 0
for o in col.objects:
    if o.type == "MESH":
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
print(f"Mower: {len(col.objects) - 1} parts, about {tris} triangles before modifiers")
bpy.ops.wm.save_mainfile()
