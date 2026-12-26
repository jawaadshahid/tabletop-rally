"""The Garden's layout for the scripts that make its art: where the road runs, in metres, and how to get from one set of axes to another.
The plan has x to the right and y towards the player, from the back left corner, as in build-garden.mjs. Blender has the middle of the
garden at 0, 0 and y running away from the player."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if os.path.join(HERE, "..", "office") not in sys.path:
    sys.path[:0] = [HERE, os.path.join(HERE, "..", "office")]
from mathutils import Vector                                            # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "garden")
data = {**json.load(open(os.path.join(OUT, "garden-track.json"))), **json.load(open(os.path.join(HERE, "garden-layout.json")))}
track, shapes, edges, hazards, points = data["track"], data["shapes"], data["edges"], data["hazards"], data["track"]["points"]
U = 1 / track["unitsPerMetre"]
WIDE, DEEP, BED, N = 8.75, 6.77, .06, len(points)
X, Y = lambda x: x - WIDE / 2, lambda y: DEEP / 2 - y                  # from the plan to Blender
plan = lambda x, y: (x * U + WIDE / 2, y * U + DEEP / 2)               # from the layout file to the plan
back = lambda x, y: (x + WIDE / 2, DEEP / 2 - y)                       # from Blender to the plan
BED_AT = (1.5, 4.12, 3.35, 5.66)
on_bed = lambda x, y, more=0: BED_AT[0] - more < x < BED_AT[2] + more and BED_AT[1] - more < y < BED_AT[3] + more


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
    """The number of the point of the road nearest to a spot on the plan, in metres: as in build-garden.mjs."""
    return min(range(N), key=lambda i: math.hypot(ROAD[i][1] - X(x), ROAD[i][2] - Y(y)) + 2.5 * abs(ROAD[i][3] - z))


def beside(i, off, up=0.0):
    """A spot `off` metres to the right of the middle of point i, `up` above the road."""
    _, x, y, z, _, rx, ry = ROAD[i % N]
    return Vector((x + rx * off, y + ry * off, z + up))


def run(a, b):
    """The numbers from one point to another, both included, over the start line too."""
    return [i % N for i in range(a, (b if b >= a else b + N) + 1)]


PATIO_END, BED_IN, BED_OUT = nearest(5.95, 6.18, 0), nearest(1.25, 5.19, 0), nearest(3.6, 5.33, 0)
_down = [i for i in range(N) if points[i][2] < -1]
DOWN, UP = _down[0], _down[-1] + 1
BOARDS, BANK, LOG, TREE = nearest(4.12, 1.85, 0), nearest(2.72, 3.36, 0), nearest(2, 3.8, 0), nearest(.55, 1.84, 1.1)
FOOT, PATIO = nearest(6.6, .55, 0), nearest(7.9, 5.3, 0)
VERGE = {*run(PATIO_END + 2, nearest(1.75, 6.18, 0)), *run(nearest(4.1, 5.0, 0), DOWN - 12)}       # where long grass grows in from both sides
UNDER = {i for i in range(N) if points[i][2] < -20}


def off_road(x, y, z=0.0):
    """How far a spot in Blender's axes is outside the road, of what lies less than 20 cm above it or below."""
    return min(math.hypot(x - p[1], y - p[2]) - p[4] for p in ROAD if abs(p[3] - z) < .2)


LANDING = [Vector((x, -y, z)) * U for a, b in data["shortcut"]["landing"] for t in range(9) for x, y, z in [[p + (q - p) * t / 8 for p, q in zip(a, b)]]]


def on_landing(x, y, more=0.0):
    """Is this spot (Blender's axes) on the boards between the road and the seesaw's foot, or within `more` metres of them?"""
    return min(math.hypot(x - p.x, y - p.y) for p in LANDING) < .024 + more


def shortcut_near(x, y, more):
    """Is this spot (Blender's axes) on the seesaw's run-up or in the pocket behind it?"""
    if on_landing(x, y, more):
        return True
    s, (px, py) = data["shortcut"], (x / U, -y / U)
    if any(math.hypot(px - a, py - b) < r + more / U for a, b, r in s["pocket"]):
        return True
    (ax, ay, _), (bx, by, _) = s["path"][0], s["path"][1]
    ax, ay = ax - (bx - ax) * .3, ay - (by - ay) * .3
    t = max(0, min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
    return math.hypot(px - ax - (bx - ax) * t, py - ay - (by - ay) * t) < (hazards["seesaw"]["mouth"][1] if t < .5 else s["half"]) + more / U
