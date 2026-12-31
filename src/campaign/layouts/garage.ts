// The Garage's boss on a road of its own (../layouts.ts says what a layout is): the robot vacuum hunts the car round and round the row of
// timber, boxes and cans that stands between the pressure washer and the gym floor, and never out into the rest of the shed.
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
const door = { y: 1520, half: 66 }
/** A board over the ladder that lies across the way back down: up from `foot` to `on`, level as far as `off`, and down to `end`, all at
 *  `x`. It is `half` wide, `high` in the middle, and has a rail down each side. */
const board = { x: -1150, foot: 1312, on: 1152, off: 1028, end: 868, high: 27, half: 78, rail: 14 }
/** Under the workbench it turns back, round the end of the timber. */
const bench = { y: -1550 }

/** The corners, the way it is driven: up past the washer, across by the door, over the board, down by the gym and back under the bench. */
const corners: Corner[] = [
  { x: lanes.washer, y: bench.y, z: 0, round: 190 },
  { x: lanes.washer, y: pedal.from - 170, z: 0, round: 200 }, { x: pedal.x, y: pedal.from, z: 0, round: 200 },
  { x: pedal.x, y: pedal.to, z: 0, round: 200 }, { x: lanes.washer, y: pedal.to + 170, z: 0, round: 200 },
  // Out of the washer's lane short of the work light, and along by the door.
  { x: lanes.washer, y: 1180, z: 0, round: 250 }, { x: -1720, y: door.y, z: 0, round: 200 }, { x: board.x, y: door.y, z: 0, round: 120 },
  { x: board.x, y: board.foot, z: 0 }, { x: board.x, y: board.on, z: board.high }, { x: board.x, y: board.off, z: board.high }, { x: board.x, y: board.end, z: 0 },
  { x: board.x, y: 800, z: 0, round: 220 }, { x: lanes.gym, y: 560, z: 0, round: 220 },
  { x: lanes.gym, y: bench.y, z: 0, round: 190 },
]
/** Where it starts: by the door, facing the board. The vacuum comes up from the washer behind it. */
const grid = { x: -1590, y: door.y }

function washerRound(): Layout {
  const laid = road(corners), n = laid.length
  const nearest = (list: typeof laid, x: number, y: number) => list.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(list[best][0] - x, list[best][1] - y) ? i : best, 0)
  // The campaign starts this event a set number of points round the road, whichever road it is (`starts` in rules.ts): the points are
  // counted from wherever puts the grid there.
  const first = nearest(laid, grid.x, grid.y), from = (starts['garage/boss'] ?? 0) % n
  const points = laid.map((_, i) => laid[(i - from + first + 2 * n) % n]), start = points[from], next = points[(from + 1) % n], heading = Math.atan2(next[1] - start[1], next[0] - start[0])
  const stretch = (a: number, b: number) => Array.from({ length: ((b - a + n) % n) + 1 }, (_, k) => points[(a + k) % n])
  // The board, from the point before its foot to the one after its end.
  const over = stretch((nearest(points, board.x, board.foot) + n - 1) % n, (nearest(points, board.x, board.end) + 1) % n)
  const onBoard = (y: number) => y < board.foot + 4 && y > board.end - 4
  const surfaces: GarageSurfaceGroup[] = [{ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(over, board.half) }]
  const rails: GarageCollider[] = [-1, 1].flatMap(side => over.slice(0, -1).map((a, i): GarageCollider => {
    const b = over[i + 1], long = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { name: 'Edge block', x: (a[0] + b[0]) / 2 - (b[1] - a[1]) / long * (board.half + 3) * side, y: (a[1] + b[1]) / 2 + (b[0] - a[0]) / long * (board.half + 3) * side, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + board.rail, halfX: long / 2 + 1, halfY: 3, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
  }))
  const edges = points.map(([x, y]) => onBoard(y) && Math.abs(x - board.x) < 5 ? board.half - 8 : Math.round(lanes.half + (door.half - lanes.half) * Math.max(0, Math.min(1, (y - 1250) / 150))))
  const things: Thing[] = []
  // A line of tape down each edge, but not along the board: that has its rails.
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]), half = (edges[i] + edges[(i + 2) % n]) / 2
    if (a[2] > 0 || b[2] > 0 || Math.abs(a[0] - board.x) < 5 && onBoard((a[1] + b[1]) / 2)) continue
    for (const side of [-1, 1]) things.push({ kind: 'lane', x: (a[0] + b[0]) / 2 - Math.sin(way) * half * side, y: (a[1] + b[1]) / 2 + Math.cos(way) * half * side, z: .7, heading: way, size: [long + 3, 5, .8] })
  }
  things.push({ kind: 'grid', x: start[0], y: start[1], z: .8, heading: heading + Math.PI / 2, size: [edges[from] * 2, 9, .8] })
  // The board in three lengths, and its rails.
  const lay = (list: [number, number, number][], kind: Thing['kind'], wide: number, thick: number, lift: number, aside = 0) => {
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      things.push({ kind, x: (a[0] + b[0]) / 2 + aside, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2 + lift, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: -Math.atan2(b[2] - a[2], long), size: [Math.hypot(long, b[2] - a[2]) + 1.5, wide, thick] })
    }
  }
  const lengths: [number, number, number][] = [[board.x, board.foot, 0], [board.x, board.on, board.high], [board.x, board.off, board.high], [board.x, board.end, 0]]
  lay(lengths, 'plank', board.half * 2, 5, -3)
  for (const side of [-1, 1]) lay(lengths, 'pencil', 6, board.rail, board.rail / 2, (board.half + 3) * side)
  return {
    track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading }, gates: [], halfWidth: lanes.half, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...rails] },
    edges, things,
  }
}

export const garageLayouts: RoomLayouts = { boss: washerRound }
