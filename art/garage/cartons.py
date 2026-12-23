"""A shut cardboard box for the Garage Shed, used by build_garage_blend.py and model_props.py: square corners, a little
crushed, two long flaps that meet in the middle, and parcel tape along the join and down both ends."""
import random

import bmesh
from mathutils import Vector


def block(bm, centre, size, bevel, crush=0.0, rng=None):
    made = bmesh.ops.create_cube(bm, size=1)["verts"]
    for v in made:
        v.co = Vector(centre) + Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if crush:                       # knocked corners
            v.co -= Vector((v.co.x - centre[0], v.co.y - centre[1], v.co.z - centre[2])).normalized() * crush * rng.random() ** 2
    if bevel:
        edges = {e for v in made for e in v.link_edges}
        bmesh.ops.bevel(bm, geom=list(edges), offset=bevel, segments=2, affect="EDGES", profile=.5)


def carton(size, seed=0):
    """(cardboard, tape): two bmeshes, standing on the ground, long side along X."""
    x, y, z = size
    rng = random.Random(seed)
    card, tape = bmesh.new(), bmesh.new()
    block(card, (0, 0, z / 2 - .0022), (x, y, z - .0044), .0020, .004, rng)
    for s in (1, -1):
        block(card, (rng.uniform(-.0008, .0008), s * (y / 4 + .0003), z - .0022), (x + .0005, y / 2 - .0022, .0044), .0019)       # folded over the edge, so no gap shows at the ends
    wide, slip = .048, rng.uniform(-.003, .003)
    block(tape, (0, slip, z + .0003), (x + .0012, wide, .0006), 0)
    for s in (1, -1):
        down = min(rng.uniform(.045, .07), z * .7)
        block(tape, (s * (x / 2 + .0002), slip + rng.uniform(-.002, .002), z - down / 2 + .0006), (.0006, wide, down), 0)
    return card, tape
