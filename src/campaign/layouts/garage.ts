// The Garage's boss on a road of its own (../layouts.ts says what a layout is): the robot vacuum hunts the car round and round the row of
// timber, boxes and cans that stands between the pressure washer and the gym floor, and never out into the rest of the shed. It keeps
// out from under the workbench, where a car cannot be seen.
//
// The task, the gym circuit, keeps the road of the race: its treadmill, pads, kettlebell and plates are all where the race's road goes, and
// its rules (workout.ts) find them by how far round that road they are. It is over once the car has jumped the plates, so there is no
// stretch of it left to lay anywhere else.
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { track } from '../../garage/garage-course.ts'
import { ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import { starts } from '../rules.ts'
import type { Thing } from '../rules.ts'

/** The two ways up and down the shed, either side of the row: `washer` past the pressure washer, which is driven up the shed, and `gym`
 *  back down it. Each is `half` wide. */
const lanes = { washer: -1930, gym: -1422, half: 58 }
/** Past the washer the road is not over its pedal but `x`, to one side of it: a driver has to mean to go over the pedal. */
const pedal = { x: -1885, from: 60, to: 370 }
/** By the garage door it turns across the top of the row, along `y`, `half` wide. */
const door = { y: 1655, half: 66 }
/** A board over the ladder that lies across the way back down: up from `foot` to `on`, level as far as `off`, and down to `end`, all at
 *  `x`, and `high` in the middle. */
const board = { x: -930, foot: 1312, on: 1152, off: 1028, end: 896, high: 27 }
/** The way back to the washer's side is a ramp of boards that turns over the end of the timber, short of the workbench: up from `foot`,
 *  round as far down the shed as `y`, `high` over the timber, and down to `foot` again on the other side. */
const bridge = { foot: -700, y: -1175, high: 60 }
/** Half of every board, and how high the rail down each side of it stands. */
const boards = { half: 78, rail: 14 }

/** The corners, the way it is driven: up past the washer, across by the door, over the board, down by the gym and back over the timber. */
const corners: Corner[] = [
  { x: lanes.washer, y: bridge.foot, z: 0 },
  { x: lanes.washer, y: pedal.from - 170, z: 0, round: 200 }, { x: pedal.x, y: pedal.from, z: 0, round: 200 },
  { x: pedal.x, y: pedal.to, z: 0, round: 200 }, { x: lanes.washer, y: pedal.to + 170, z: 0, round: 200 },
  // Out of the washer's lane short of the work light, and along by the door.
  { x: lanes.washer, y: 1180, z: 0, round: 250 }, { x: -1720, y: door.y, z: 0, round: 200 }, { x: board.x, y: door.y, z: 0, round: 120 },
  { x: board.x, y: board.foot, z: 0 }, { x: board.x, y: board.on, z: board.high }, { x: board.x, y: board.off, z: board.high }, { x: board.x, y: board.end, z: 0 },
  { x: board.x, y: 780, z: 0, round: 95 }, { x: lanes.gym, y: 560, z: 0, round: 220 },
  { x: lanes.gym, y: bridge.foot, z: 0 },
  { x: lanes.gym, y: bridge.y, z: bridge.high, round: (lanes.gym - lanes.washer) / 2 }, { x: lanes.washer, y: bridge.y, z: bridge.high, round: (lanes.gym - lanes.washer) / 2 },
]
/** Where it starts: by the door, facing along it. The vacuum comes up from the washer behind it. */
const grid = { x: -1540, y: door.y }

function washerRound(): Layout {
  const laid = road(corners), n = laid.length
  const nearest = (list: typeof laid, x: number, y: number) => list.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(list[best][0] - x, list[best][1] - y) ? i : best, 0)
  // The campaign starts this event a set number of points round the road, whichever road it is (`starts` in rules.ts): the points are
  // counted from wherever puts the grid there.
  const first = nearest(laid, grid.x, grid.y), from = (starts['garage/boss'] ?? 0) % n
  const points = laid.map((_, i) => laid[(i - from + first + 2 * n) % n]), start = points[from], next = points[(from + 1) % n], heading = Math.atan2(next[1] - start[1], next[0] - start[0])
  // Wherever the road is off the floor there are boards under it, from the point before to the point after.
  const raised = (i: number) => points[(i + n) % n][2] > 0, runs: [number, number, number][][] = []
  for (let i = 0; i < n; i++) if (raised(i) && !raised(i - 1)) {
    const run = [points[(i - 1 + n) % n]]
    for (let j = i; raised(j); j++) run.push(points[j % n])
    runs.push([...run, points[(i + run.length - 1) % n]])
  }
  const surfaces: GarageSurfaceGroup[] = runs.map(run => ({ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(run, boards.half) }))
  /** A length of rail, or of anything else, beside one length of a run of boards. */
  const beside = (a: [number, number, number], b: [number, number, number], out: number) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { x: (a[0] + b[0]) / 2 - (b[1] - a[1]) / long * out, y: (a[1] + b[1]) / 2 + (b[0] - a[0]) / long * out, z: (a[2] + b[2]) / 2, long, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: -Math.atan2(b[2] - a[2], long), slope: Math.hypot(long, b[2] - a[2]) }
  }
  const rails: GarageCollider[] = runs.flatMap(run => [-1, 1].flatMap(side => run.slice(0, -1).map((a, i): GarageCollider => {
    const b = run[i + 1], { x, y, long, heading } = beside(a, b, (boards.half + 3) * side)
    return { name: 'Edge block', x, y, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + boards.rail, halfX: long / 2 + 1, halfY: 3, heading }
  })))
  const edges = points.map(([, y, z]) => z > 0 ? boards.half - 8 : Math.round(lanes.half + (door.half - lanes.half) * Math.max(0, Math.min(1, (y - 1250) / 150))))
  const things: Thing[] = []
  // A line of tape down each edge, but not along the boards: they have their rails.
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]), half = (edges[i] + edges[(i + 2) % n]) / 2
    if (a[2] > 0 || b[2] > 0 || points[(i + 1) % n][2] > 0) continue
    for (const side of [-1, 1]) things.push({ kind: 'lane', x: (a[0] + b[0]) / 2 - Math.sin(way) * half * side, y: (a[1] + b[1]) / 2 + Math.cos(way) * half * side, z: .7, heading: way, size: [long + 3, 5, .8] })
  }
  things.push({ kind: 'grid', x: start[0], y: start[1], z: .8, heading: heading + Math.PI / 2, size: [edges[from] * 2, 9, .8] })
  // The boards, a length at a time, every other one a hair lower where they overlap round the bend, and their rails.
  for (const run of runs) run.slice(0, -1).forEach((a, i) => {
    const b = run[i + 1], { x, y, z, heading, tilt, slope } = beside(a, b, 0)
    things.push({ kind: 'plank', x, y, z: z - 3 - (i % 2) * .35, heading, tilt, size: [slope + 4, boards.half * 2, 5] })
    for (const side of [-1, 1]) { const rail = beside(a, b, (boards.half + 3) * side); things.push({ kind: 'pencil', x: rail.x, y: rail.y, z: z + boards.rail / 2, heading, tilt, size: [slope + 2, 6, boards.rail] }) }
  })
  return {
    track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading }, gates: [], halfWidth: lanes.half, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...rails] },
    edges, things,
  }
}

export const garageLayouts: RoomLayouts = { boss: washerRound }
