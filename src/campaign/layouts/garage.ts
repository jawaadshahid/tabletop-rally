// The Garage's boss on a road of its own (../layouts.ts says what a layout is): the robot vacuum hunts the car all the way round the shed.
// It is the floor of the race driven another way about, joined up with boards: off the gym floor and down the lane beside it, round under
// the workbench (whose top fades while a car is under it, as it does in the race: `overhead` in the track), up past the pressure washer
// and its pedal, along by the garage door, over the ladder on a board, across the gym floor, over the next ladder, down the lane by the
// scooter, round the bicycle, back up through the slalom the wrong way, and home over a long bridge of boards that crosses its own road.
//
// The task, the gym circuit, keeps the road of the race: its treadmill, pads, kettlebell and plates stand one after another in a pen of
// rollers and bars with one way through it, which is the race's, so there is no other road to lay between them (workout.ts).
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { track } from '../../garage/garage-course.ts'
import { floorRoute, ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

/** Half the road, half of every board under it, and how high the rail down each side of a board stands. */
const half = 60, boards = { half: 68, rail: 14 }
/** The lane past the washer: to one side of its pedal, so that a driver has to mean to go over it. */
const washer = { x: -1876 }
/** The lane down the other side of the timber, and the two ways along the gym floor: out along the far one, home along the near one. */
const lane = { x: -1380 }, gym = { out: 950, home: 790 }
/** How high a board is over a ladder, and how high the bridge is over the road: a car and the vacuum both go under that. */
const over = { ladder: 28, road: 60 }
/** The bridge home: up off the front straight, round over the ladder, down the shed at `x`, and round again to cross the next ladder at `y`. */
const bridge = { x: 896, y: 582 }
/** The board out over the same ladder, further up the shed. */
const plank = { y: 734 }

/** A stretch of the race's own road, from one of its points to another, backwards if that is the way, as corners every `every` points. */
function raced(from: number, to: number, every = 6, round = 160): Corner[] {
  const way = Math.sign(to - from), list: Corner[] = []
  for (let i = from; way * (to - i) >= 0; i += way * every) { const [x, y] = track.points[i]; list.push({ x, y, z: 0, round }) }
  return list
}
/** The corners, the way it is driven, from the gym floor. */
const corners: Corner[] = [
  // Home along the gym floor, beside the bar and the roller, and round into the lane.
  { x: -300, y: gym.home, z: 0 }, { x: -690, y: gym.home, z: 0, round: 220 }, { x: -880, y: 752, z: 0, round: 220 }, { x: -1262, y: 606, z: 0, round: 200 }, { x: lane.x, y: 400, z: 0, round: 170 },
  // Off the lane over the ladder, round the floor behind the treadmill, and back over the ladder to the workbench.
  { x: lane.x, y: -235, z: 0, round: 160 }, { x: -1315, y: -307, z: 0 }, { x: -1215, y: -407, z: over.ladder }, { x: -1075, y: -547, z: over.ladder }, { x: -975, y: -647, z: 0 },
  { x: -779, y: -843, z: 0, round: 80 }, { x: -958, y: -950, z: 0 }, { x: -1075, y: -1020, z: over.ladder }, { x: -1215, y: -1104, z: over.ladder }, { x: -1345, y: -1182, z: 0 },
  // Under the workbench, as the race goes, and out past the washer.
  ...raced(1164, 1200), { x: washer.x, y: -900, z: 0, round: 200 },
  // By the door, and down over the ladder on to the gym floor again.
  { x: washer.x, y: 1640, z: 0, round: 210 }, { x: -1420, y: 1640, z: 0, round: 170 }, { x: -1335, y: 1310, z: 0 }, { x: -1302, y: 1162, z: over.ladder }, { x: -1240, y: 1024, z: over.ladder }, { x: -1128, y: gym.out - 12, z: 0, round: 110 },
  { x: -900, y: gym.out, z: 0, round: 200 }, { x: -101, y: gym.out, z: 0, round: 190 }, { x: 212, y: plank.y, z: 0, round: 100 },
  // Over the ladder, under the bridge, and down the lane by the scooter.
  { x: 392, y: plank.y, z: 0 }, { x: 528, y: plank.y, z: over.ladder }, { x: 632, y: plank.y, z: over.ladder }, { x: 780, y: plank.y, z: 0 }, { x: 1040, y: plank.y, z: 0, round: 120 }, { x: 1044, y: 420, z: 0, round: 200 },
  // Round the bicycle and up through the slalom: the race's road, the other way.
  ...raced(392, 348), { x: 1078, y: -1080, z: 0, round: 220 }, { x: 1190, y: -1400, z: 0, round: 170 }, { x: 1400, y: -1476, z: 0, round: 200 }, { x: 1655, y: -1420, z: 0, round: 170 }, // Wide of the oil drum, which would stand between the car and the camera.
  ...raced(288, 164, 4, 80).map(corner => corner.y > -330 && corner.y < 70 ? { ...corner, x: corner.x - (corner.y > -210 ? 44 : 28) } : corner),
  // Along the front wall, and home over the bridge.
  { x: 1896, y: 1664, z: 0, round: 140 }, { x: 1530, y: 1664, z: 0, round: 140 }, { x: 1530, y: 1262, z: 0, round: 140 }, { x: 1170, y: 1262, z: 0, round: 140 }, { x: 1170, y: 1664, z: 0, round: 130 }, { x: bridge.x, y: 1664, z: 0, round: 130 }, { x: bridge.x, y: 1420, z: 0 }, { x: bridge.x, y: 1160, z: 52 }, { x: bridge.x, y: 1010, z: over.road }, { x: bridge.x, y: bridge.y, z: over.road, round: 150 },
  { x: 690, y: bridge.y, z: over.road }, { x: 300, y: bridge.y, z: 0 }, { x: 197, y: bridge.y, z: 0, round: 150 }, { x: -104, y: gym.home, z: 0, round: 200 },
]
/** Kerbs: from where to where on the floor, and on which side of the road, 1 for its left. */
const kerbs: [x0: number, y0: number, x1: number, y1: number, side: -1 | 1][] = [
  // Between the two ways along the gym floor, and on the outside of the bend into the lane.
  [-860, 560, 290, 860, -1], [-1500, 380, -1150, 760, -1],
  // Round the back of the treadmill.
  [-960, -960, -700, -660, 1],
  // By the door, on the outside.
  [-2000, 1450, -1380, 1760, 1],
  // After the board, where the bridge comes down beside the road, and the outside of the bend into the lane by the scooter.
  [640, 660, 1200, 830, 1],
  // The three hairpins along the front wall, on the outside of each.
  [1780, 1420, 2100, 1760, -1], [1380, 1420, 1700, 1760, -1], [1380, 1180, 1700, 1420, 1], [1020, 1180, 1330, 1420, 1], [1020, 1420, 1330, 1760, -1], [780, 1500, 1040, 1760, -1],
]
/** Where it starts, 0 to 1 round the corners: on the gym floor, where the vacuum does its rounds. */
const from = 0

function shedRound(): Layout {
  const points = road(corners), n = points.length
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
  // The boards, a length at a time, every other one a hair lower where they overlap round a bend, and their rails.
  const more: Thing[] = []
  for (const run of runs) run.slice(0, -1).forEach((a, i) => {
    const b = run[i + 1], { x, y, z, heading, tilt, slope } = beside(a, b, 0)
    more.push({ kind: 'plank', x, y, z: z - 3 - (i % 2) * .35, heading, tilt, size: [slope + 4, boards.half * 2, 5] })
    for (const side of [-1, 1]) { const rail = beside(a, b, (boards.half + 3) * side); more.push({ kind: 'pencil', x: rail.x, y: rail.y, z: z + boards.rail / 2, heading, tilt, size: [slope + 2, 6, boards.rail] }) }
  })
  // Kerbs where there is room to run wide and nothing of the shed's to stop it: each is a stretch of floor, and the side of the road it is on.
  const kerb = (i: number, side: -1 | 1) => { const [x, y, z] = points[i]; return z === 0 && kerbs.some(([x0, y0, x1, y1, on]) => on === side && x > x0 && x < x1 && y > y0 && y < y1) }
  return floorRoute(track, corners, { half, from, more, colliders: rails, surfaces, look: { bed: 'bed', arrows: true, kerb } })
}

export const garageLayouts: RoomLayouts = { boss: shedRound }
