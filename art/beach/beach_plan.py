"""The Beach's layout for the scripts that make its art: where the road runs, in metres, and how to get from one set of axes to another.
The plan has x to the right and y towards the player and the sea, from the back left corner, as in build-beach.mjs. Blender has the
middle of the beach at 0, 0 and y running away from the player."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (os.path.join(HERE, "..", "office"), os.path.join(HERE, "..", "garden"), HERE):
    if folder not in sys.path:
        sys.path.insert(0, folder)
from mathutils import Vector                                            # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "beach")
data = json.load(open(os.path.join(OUT, "beach-track.json")))
track, shapes, edges, kinds, hazards, points, where = data["track"], data["shapes"], data["edges"], data["kinds"], data["hazards"], data["track"]["points"], data["plan"]
U = 1 / track["unitsPerMetre"]
WIDE, DEEP, N = 9.6, 7.2, len(points)
X, Y = lambda x: x - WIDE / 2, lambda y: DEEP / 2 - y                  # from the plan to Blender
plan = lambda x, y: (x * U + WIDE / 2, y * U + DEEP / 2)               # from the layout file to the plan
back = lambda x, y: (x + WIDE / 2, DEEP / 2 - y)                       # from Blender to the plan
at = lambda spot: Vector((spot["x"] * U, -spot["y"] * U, spot.get("z", 0) * U))     # a spot of the layout file, in Blender

# Heights and lines, as in build-beach.mjs.
BOARDS, PILE, TOP, FOOT, MOTTE, ROCK = .03, .008, .42, .05, .09, .1
LOW, HIGH, DRY_TO = (where["tide"]["low"] * U + DEEP / 2, where["tide"]["high"] * U + DEEP / 2, where["dryTo"] * U + DEEP / 2)
CASTLE = dict(x=where["castle"]["x"] * U + WIDE / 2, y=where["castle"]["y"] * U + DEEP / 2, wall=where["castle"]["wall"] * U, mound=where["castle"]["mound"] * U, moat=where["castle"]["moat"] * U)
POOLS = [dict(x=p["x"] * U + WIDE / 2, y=p["y"] * U + DEEP / 2, rx=p["rx"] * U, ry=p["ry"] * U) for p in where["pools"]]
HOLE = dict(x=where["hole"]["x"] * U + WIDE / 2, y=where["hole"]["y"] * U + DEEP / 2, r=where["hole"]["r"] * U)
TOWEL = [v * U + (DEEP / 2 if i % 2 else WIDE / 2) for i, v in enumerate(where["towel"])]
GROYNE = (.12, .58, 3.2, 5.52)                                         # its sides, where it begins to slope, and where its planks end
ROCKS = ((7.3, 4.4, WIDE, DEEP), (8.3, 3.9, WIDE, 4.4))


def low_water(x):
    """The water's edge with the sea drawn back, on the plan."""
    return LOW + .05 * math.sin(x * 1.7 + .6) + .025 * math.sin(x * 4.3 + 2)


on_rocks = lambda x, y: any(x0 <= x < x1 and y0 <= y < y1 for x0, y0, x1, y1 in ROCKS)
in_pool = lambda x, y, more=0.0: any(((x - p["x"]) / (p["rx"] + more)) ** 2 + ((y - p["y"]) / (p["ry"] + more)) ** 2 < 1 for p in POOLS)
from_castle = lambda x, y: math.hypot(x - CASTLE["x"], y - CASTLE["y"])
in_hole = lambda x, y, more=0.0: math.hypot(x - HOLE["x"], y - HOLE["y"]) < HOLE["r"] + more
on_towel = lambda x, y, more=0.0: TOWEL[0] - more < x < TOWEL[2] + more and TOWEL[1] - more < y < TOWEL[3] + more


def road():
    """Every point of the road: number, x, y, z, half its width, and the way to its right."""
    out = []
    for i, (x, y, z) in enumerate(points):
        a, b = points[i - 1], points[(i + 1) % N]
        way = Vector((b[0] - a[0], -(b[1] - a[1]))).normalized()
        out.append((i, x * U, -y * U, z * U, edges[i] * U, way.y, -way.x))
    return out


ROAD = road()


def nearest(x, y, z):
    """The number of the point of the road nearest to a spot on the plan, in metres: as in build-beach.mjs."""
    return min(range(N), key=lambda i: math.hypot(ROAD[i][1] - X(x), ROAD[i][2] - Y(y)) + 2.5 * abs(ROAD[i][3] - z))


def beside(i, off, up=0.0):
    """A spot `off` metres to the right of the middle of point i, `up` above the road."""
    _, x, y, z, _, rx, ry = ROAD[i % N]
    return Vector((x + rx * off, y + ry * off, z + up))


def run(a, b):
    """The numbers from one point to another, both included, over the start line too."""
    return [i % N for i in range(a, (b if b >= a else b + N) + 1)]


def off_road(x, y, z=0.0):
    """How far a spot in Blender's axes is outside the road, of what lies less than 20 cm above it or below."""
    return min(math.hypot(x - p[1], y - p[2]) - p[4] for p in ROAD if abs(p[3] - z) < .2)
