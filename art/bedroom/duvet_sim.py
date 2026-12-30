"""Lays the duvet over whoever is asleep, as cloth: once for each way they lie (art/bedroom/duvet-bodies.mjs writes those). Blender's cloth is
dropped on to the bed, the sleeper, the pillows and the heap beyond the foot of the bed, and left to settle. Out of that come

  src/assets/bedroom/bedroom-duvet.bin    the cloth as the game draws it: one mesh, and where each corner of it is in each pose, with how
                                          much light gets into the folds there. The game moves between them (src/bedroom/duvet-view.ts).
  src/assets/bedroom/bedroom-duvet.json   how high the cloth lies over the plan in each pose, smoothed, for cars to drive on (sleeper.ts).

    python3 art/bedroom/run.py art/bedroom/duvet_sim.py            (-- --only back0 --look out.png   for one pose, and a picture of it)
"""
import base64, json, math, os, struct, sys, time

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "src", "assets", "bedroom")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
U = 1 / 545                                                 # a unit of the game's, in metres
track = json.load(open(os.path.join(OUT, "bedroom-track.json")))
bodies = json.load(open(os.path.join(HERE, "duvet-bodies.json")))
bed = bodies["bed"]
X0, Y0, X1, Y1, BED = bed["x0"] * U, bed["y0"] * U, bed["x1"] * U, bed["y1"] * U, bed["z"] * U
A, B, C, D = ([p[0] * U, p[1] * U] for p in bed["spill"])   # the heap: its top edge on the bed's foot, a to b, and its end on the floor, d to c
HEAP = .8                                                   # it reaches the floor this far down, as build-bedroom.mjs lays it
STEP = .036                                                 # between the cloth's corners as it is laid: the game's has twice as many each way
SIDES, FOOT, LONG = .14, .80, 1.62                          # how far it hangs over each side of the bed, and how much of it is past the foot: at its left edge, and where the road goes down it
SLOPE = ((C[0] + D[0]) / 2 - (A[0] + B[0]) / 2) / ((C[1] + D[1]) / 2 - Y1)      # how far the heap goes to the right for each metre towards the player
at = lambda x, y, z: Vector((x, -y, z))                     # the plan's y runs towards the player


def thing(name, bm, collide=True, thick=.004):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    if collide:
        o.modifiers.new("Collision", "COLLISION")
        o.collision.thickness_outer, o.collision.cloth_friction, o.collision.damping = thick, 40, .9
    return o


def block(name, corners, z0, z1, **more):
    """A solid with a flat top: `corners` go round it on the plan."""
    bm = bmesh.new()
    low, high = [bm.verts.new(at(x, y, z0)) for x, y in corners], [bm.verts.new(at(x, y, z1)) for x, y in corners]
    bm.faces.new(high)
    bm.faces.new(low[::-1])
    for i in range(len(corners)):
        k = (i + 1) % len(corners)
        bm.faces.new((low[i], low[k], high[k], high[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return thing(name, bm, **more)


def capsule(name, a, b, r):
    bm = bmesh.new()
    a, b = Vector(a), Vector(b)
    way = (b - a)
    long = way.length
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r)
    turn = (way.normalized() if long > 1e-6 else Vector((0, 0, 1))).to_track_quat("Z", "Y").to_matrix()
    for v in bm.verts:
        v.co = a + turn @ (v.co + Vector((0, 0, long if v.co.z > 0 else 0)))
    return thing(name, bm)


def room():
    """What the cloth lies on, whoever is under it."""
    made = [block("Floor", [(X0 - 3, Y0 - 3), (X1 + 3, Y0 - 3), (X1 + 3, Y1 + 4), (X0 - 3, Y1 + 4)], -.2, 0),
            block("Mattress", [(X0, Y0), (X1, Y0), (X1, Y1), (X0, Y1)], .28, BED)]
    for s in track["shapes"]:
        if s["n"] in ("Pillow", "Second pillow", "Bolster"):
            cos, sin = math.cos(s["heading"]), math.sin(s["heading"])
            fit = 1.03 if s["n"] == "Bolster" else 1.05 if s["n"] == "Second pillow" else .9
            hx, hy = s["halfX"] * fit, s["halfY"] * fit
            made.append(block(s["n"], [((s["x"] + cos * u * hx - sin * v * hy) * U, (s["y"] + sin * u * hx + cos * v * hy) * U) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], BED - .01, s["z1"] * U * (1.02 if s["n"] != "Pillow" else .92)))
    # The heap of clothes: wider at the floor than on top, where the road is, with a roll along its right edge that keeps cars on it.
    bm = bmesh.new()
    n, rows = 24, []
    for i in range(n + 1):
        t = i / n * HEAP
        z = BED * (1 - t / HEAP)
        l, r = [A[k] + (D[k] - A[k]) * t for k in (0, 1)], [B[k] + (C[k] - B[k]) * t for k in (0, 1)]
        out = [(r[0] - l[0]), (r[1] - l[1])]
        wide = math.hypot(*out)
        out = [out[0] / wide, out[1] / wide]
        spread = .05 + z * .85                              # soft sides, that a duvet lies over in a slope
        rows.append([bm.verts.new(at(l[0] - out[0] * spread, l[1] - out[1] * spread, -.01)), bm.verts.new(at(l[0] - out[0] * .012, l[1] - out[1] * .012, z)),
                     bm.verts.new(at(r[0] + out[0] * .012, r[1] + out[1] * .012, z)), bm.verts.new(at(r[0] + out[0] * spread, r[1] + out[1] * spread, -.01))])
    for a, b in zip(rows, rows[1:]):
        for k in range(3):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bm.faces.new(rows[0])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    made.append(thing("Heap", bm))
    for side, (p, q) in (("right", (B, C)),):                    # its left has none: the cloth is drawn tight over that edge
        for i in range(10):
            t0, t1 = HEAP * (.04 + .96 * i / 10), HEAP * (.04 + .96 * (i + 1) / 10)
            ends = [at(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, BED * (1 - t / HEAP) + .006) for t in (t0, t1)]
            made.append(capsule("Roll " + side, ends[0], ends[1], .016))
    return made


def layout(pose):
    """Where each corner of the cloth starts, above where it will lie. Its top edge is at their chest or their chin; past the foot of the bed most of
    it only hangs, and the right of it goes on down the heap. Returns the corners (column, row), their places, and the squares between them."""
    hem, across = pose["hem"] * U, pose["across"] * U
    cols = round((X1 - X0 + 2 * SIDES) / STEP)
    xs = [X0 - SIDES + i * (X1 - X0 + 2 * SIDES) / cols for i in range(cols + 1)]
    longest = bed["y1"] * U - track["hazards"]["sleeper"]["hem"][0] * U       # from its top edge to the foot of the bed, when it is down
    corners, places = [], {}
    middle = (C[1] + D[1]) / 2 - Y1
    soft = lambda v: max(0, min(1, v)) ** 2 * (3 - 2 * max(0, min(1, v)))
    for i in range(cols + 1):
        # One duvet, all its width: it has slid off the foot of the bed towards the right, so more and more of it is past the foot from left to right.
        goes = soft((xs[i] - (A[0] - 1.05)) / .78)
        rows = round((longest + FOOT + (LONG - FOOT) * goes) / STEP)
        for j in range(rows + 1):
            y = hem + j * STEP
            past = max(0, y - Y1)
            slid = across * (1 - min(1, past / .3))
            # Past the foot its left is drawn in, so that there is more of it than lies flat and it folds; its right spreads out over the floor.
            centre = (A[0] + B[0]) / 2 + SLOPE * past
            x = xs[i] + slid + SLOPE * past * goes
            x += ((centre - x) * .07 * (1 - soft((past - .75) / .35)) if x < centre else (x - centre) * .22) * soft(past / .9)
            down = past * goes + (.12 * past + .85 * max(0, past - .48)) * (1 - goes)      # on the left it drops down the end of the bed, and then lies on
            t = past / middle
            under = BED if not past else max(0, BED * (1 - t / HEAP)) * goes + max(0, BED * (1 - past / .5)) * (1 - goes)
            lift = .44 - .30 * min(1, past / .35)
            ruck = .022 * soft(past / .4) * math.sin(i * .95 + .9 * math.sin(j * .21)) + .02 * math.sin(i * .37) * math.sin(j * .29)
            places[(i, j)] = at(x, min(y, Y1) + down, under + lift + ruck)
            corners.append((i, j))
    squares = [(a, b) for a, b in corners if (a + 1, b) in places and (a, b + 1) in places and (a + 1, b + 1) in places]
    return corners, places, squares, (xs[0], xs[-1], longest + LONG)


def settle(pose, frames=150):
    corners, places, squares, (left, _, _) = layout(pose)
    index = {c: n for n, c in enumerate(corners)}
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    verts = [bm.verts.new(places[c]) for c in corners]
    for i, j in squares:
        f = bm.faces.new((verts[index[(i, j + 1)]], verts[index[(i + 1, j + 1)]], verts[index[(i + 1, j)]], verts[index[(i, j)]]))      # facing up
        for loop, (a, b) in zip(f.loops, ((i, j + 1), (i + 1, j + 1), (i + 1, j), (i, j))):
            loop[layer].uv = a * STEP, b * STEP                 # where on the cloth, in metres: its cover's picture goes by this
    cloth = thing("Duvet", bm, collide=False)
    made = [capsule("Body", (l["ax"] * U, -l["ay"] * U, BED + l["az"] * U), (l["bx"] * U, -l["by"] * U, BED + l["bz"] * U), l["r"] * U) for l in pose["limbs"]]
    m = cloth.modifiers.new("Cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    # A duvet, not a sheet: heavy, thick, slow to bend, and a little more of it than lies flat, so that it rucks up.
    s.quality, s.mass, s.air_damping, s.shrink_min = 10, .5, 4, -.035
    s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness = 14, 14, 5, 3.5
    s.tension_damping, s.compression_damping, s.shear_damping, s.bending_damping = 12, 12, 8, 2
    c.distance_min, c.collision_quality, c.use_self_collision = .014, 5, False
    # Laid coarse and then rounded: a duvet's folds are fat ones.
    ease = cloth.modifiers.new("Ease", "SMOOTH")
    ease.factor, ease.iterations = .5, 3
    cloth.modifiers.new("Fine", "SUBSURF").levels = 1
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end, m.point_cache.frame_end = 1, frames, frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    shape = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    shape.calc_loop_triangles()
    points = [v.co.copy() for v in shape.vertices]
    tris = [tuple(t.vertices) for t in shape.loop_triangles]
    uvs = [None] * len(points)
    for loop, uv in zip(shape.loops, shape.uv_layers[0].data):
        uvs[loop.vertex_index] = tuple(uv.uv)
    # It is stuffed: each of the squares it is stitched into stands up in the middle, less where the cars go, and it is thick right to its edge.
    normals = [Vector() for _ in points]
    for a, b, c_ in tris:
        n = (points[b] - points[a]).cross(points[c_] - points[a])
        for k in (a, b, c_):
            normals[k] += n
    for k, (u, v) in enumerate(uvs):
        plump = (abs(math.sin(u * math.pi / .36)) * abs(math.sin(v * math.pi / .36))) ** .5
        n = normals[k].normalized() if normals[k].length else Vector((0, 0, 1))
        points[k] = points[k] + n * .013 * plump
    for o in made:
        bpy.data.objects.remove(o)
    bpy.data.objects.remove(cloth)
    return points, tris, uvs


def shade(points, tris, solids):
    """How open each corner is to the sky: 1 on a crest, less down in a fold or against the bed."""
    cloth = BVHTree.FromPolygons(points, tris)
    normals = [Vector() for _ in points]
    for a, b, c in tris:
        n = (points[b] - points[a]).cross(points[c] - points[a])
        for k in (a, b, c):
            normals[k] += n
    ways = []
    for ring, lean in ((1, .25), (6, .95), (8, 1.35)):
        for k in range(ring):
            a = k * 2 * math.pi / ring + lean
            ways.append(Vector((math.sin(lean) * math.cos(a), math.sin(lean) * math.sin(a), math.cos(lean))))
    out = []
    for p, n in zip(points, normals):
        n = n.normalized() if n.length else Vector((0, 0, 1))
        if n.z < 0:
            n = -n
        start, open_ = p + n * .004, 0.0
        for w in ways:
            hit = min((d for d in (t.ray_cast(start, w, .22)[3] for t in (cloth, solids)) if d is not None), default=None)
            open_ += 1 if hit is None else (hit / .22) ** .6
        out.append(open_ / len(ways))
    return out


def heights(points, tris, cell=.03):
    """The top of the cloth over the plan, a little smoothed: 0 where there is none."""
    cloth = BVHTree.FromPolygons(points, tris)
    # All the ground it could cover, whoever lies how: past the foot it is ground for cars wherever it is.
    x0, y0, x1, y1 = X0 - .24, Y0, max(C[0], D[0]) + .85, max(C[1], D[1]) + .55
    nx, ny = int((x1 - x0) / cell) + 1, int((y1 - y0) / cell) + 1
    grid = np.zeros((ny, nx))
    for j in range(ny):
        for i in range(nx):
            hit = cloth.ray_cast(Vector((x0 + i * cell, -(y0 + j * cell), 3)), Vector((0, 0, -1)))[0]
            grid[j, i] = hit.z if hit else 0
    has = (grid > 0).astype(float)
    blur = lambda g: sum(np.roll(np.roll(g, a, 0), b, 1) * w for a, b, w in ((0, 0, 4), (1, 0, 2), (-1, 0, 2), (0, 1, 2), (0, -1, 2), (1, 1, 1), (1, -1, 1), (-1, 1, 1), (-1, -1, 1))) / 16
    for _ in range(2):
        grid = np.where(has > 0, blur(grid * has) / np.maximum(blur(has), 1e-6), 0)
    return (x0, y0, cell, nx, ny), grid


def look(points, tris, path):
    """A picture of the cloth as it lies, from where the game's camera is."""
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    for t in tris:
        bm.faces.new([verts[k] for k in t])
    o = thing("Seen", bm, collide=False)
    for p in o.data.polygons:
        p.use_smooth = True
    mat = bpy.data.materials.new("Cloth")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.25, .36, .55, 1)
    o.data.materials.append(mat)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (.62, .66, .80, 1), .6
    lamp = bpy.data.lights.new("Sun", "SUN")
    lamp.energy, lamp.angle = 3.2, .05
    sun = bpy.data.objects.new("Sun", lamp)
    sun.rotation_mode = "QUATERNION"
    sun.rotation_quaternion = Vector((.25, .74, .62)).to_track_quat("Z", "Y")
    lens = bpy.data.cameras.new("Eye")
    lens.type, lens.ortho_scale = "ORTHO", 3.4
    eye = bpy.data.objects.new("Eye", lens)
    back = Vector((math.cos(math.radians(70)) * math.sqrt(.5), -math.cos(math.radians(70)) * math.sqrt(.5), math.sin(math.radians(70))))
    eye.location = at((X0 + X1) / 2 + .6, (Y0 + Y1) / 2 + 1.5, .3) + back * 9
    eye.rotation_mode = "QUATERNION"
    eye.rotation_quaternion = back.to_track_quat("Z", "Y")
    for x in (sun, eye):
        scene.collection.objects.link(x)
    scene.camera = eye
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.filepath = "CYCLES", 1100, 900, path
    scene.cycles.samples, scene.cycles.use_denoising = 24, True
    bpy.ops.render.render(write_still=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
solid_things = room()
verts, faces = [], []
for o in solid_things:
    first = len(verts)
    verts += [v.co.copy() for v in o.data.vertices]
    faces += [[first + i for i in p.vertices] for p in o.data.polygons]
solids = BVHTree.FromPolygons(verts, faces)
poses = [p for p in bodies["poses"] if "--only" not in ARGS or p["name"] == ARGS[ARGS.index("--only") + 1]]
laid, field = [], None
for pose in poses:
    began = time.perf_counter()
    points, tris, uvs = settle(pose)
    body = solids
    open_ = shade(points, tris, body)
    field, high = heights(points, tris)
    laid.append((pose, points, open_, high))
    print(f"DUVET {pose['name']}: {len(points)} corners, top {max(p.z for p in points):.3f} m, lowest {min(p.z for p in points):.3f}, {time.perf_counter() - began:.0f} s", flush=True)
    if "--look" in ARGS:
        look(points, tris, ARGS[ARGS.index("--look") + 1])

if "--only" not in ARGS:
    head = {"corners": len(points), "triangles": len(tris), "poses": [p["name"] for p, *_ in laid], "scale": 8}
    text = json.dumps(head).encode()
    text += b" " * (-len(text) % 4)
    blob = struct.pack("<I", len(text)) + text
    blob += np.array(tris, dtype="<u2").tobytes()
    blob += b"\0" * (-len(blob) % 4)
    blob += np.array(uvs, dtype="<f4").tobytes()
    for _, points, open_, _ in laid:
        blob += np.array([(round(p.x / U * 8), round(-p.y / U * 8), round(p.z / U * 8)) for p in points], dtype="<i2").tobytes()
    for _, _, open_, _ in laid:
        blob += np.array([round(255 * max(0, min(1, v))) for v in open_], dtype="u1").tobytes()
    open(os.path.join(OUT, "bedroom-duvet.bin"), "wb").write(blob)
    x0, y0, cell, nx, ny = field
    json.dump({"x0": round(x0 / U, 2), "y0": round(y0 / U, 2), "cell": round(cell / U, 3), "nx": nx, "ny": ny, "scale": 16,
               "poses": {p["name"]: base64.b64encode(np.clip(np.round(high / U * 16), 0, 65535).astype("<u2").tobytes()).decode() for p, _, _, high in laid}},
              open(os.path.join(OUT, "bedroom-duvet.json"), "w"), separators=(",", ":"))
    print(f"DUVET: {len(blob) / 1e6:.2f} MB to draw, {os.path.getsize(os.path.join(OUT, 'bedroom-duvet.json')) / 1e6:.2f} MB to drive on")
