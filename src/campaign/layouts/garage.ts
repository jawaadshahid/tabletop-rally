// The Garage's boss on a road of its own (../layouts.ts says what a layout is): the robot vacuum hunts the car all the way round the shed.
// It is the floor of the race driven another way about, joined up with boards: off the gym floor and down the lane beside it, round under
// the workbench (whose top fades while a car is under it, as it does in the race: `overhead` in the track), up past the pressure washer
// and its pedal, along by the garage door, over the ladder on a board, across the gym floor, over the next ladder, down the lane by the
// scooter, round the bicycle, back up through the slalom the wrong way, and home over a long bridge of boards that crosses its own road.
//
// The task, the gym circuit (`gymCircuit`, below), has a road of its own too. workout.ts runs what moves on it.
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

type Spot3 = [number, number, number]
/** What a road stands on wherever it is off the floor: boards `wide` either side of it and a rail down each side. `bare` says where the
 *  room has something of its own there to drive on. */
function boardwalk(points: Spot3[], wide: number, bare = (_point: Spot3) => false) {
  const n = points.length
  // Wherever the road is off the floor there are boards under it, from the point before to the point after.
  const raised = (i: number) => points[(i + n) % n][2] > 0 && !bare(points[(i + n) % n]), runs: [number, number, number][][] = []
  for (let i = 0; i < n; i++) if (raised(i) && !raised(i - 1)) {
    const run = [points[(i - 1 + n) % n]]
    for (let j = i; raised(j); j++) run.push(points[j % n])
    runs.push([...run, points[(i + run.length - 1) % n]])
  }
  const surfaces: GarageSurfaceGroup[] = runs.map(run => ({ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(run, wide) }))
  /** A length of rail, or of anything else, beside one length of a run of boards. */
  const beside = (a: [number, number, number], b: [number, number, number], out: number) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { x: (a[0] + b[0]) / 2 - (b[1] - a[1]) / long * out, y: (a[1] + b[1]) / 2 + (b[0] - a[0]) / long * out, z: (a[2] + b[2]) / 2, long, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: -Math.atan2(b[2] - a[2], long), slope: Math.hypot(long, b[2] - a[2]) }
  }
  const rails: GarageCollider[] = runs.flatMap(run => [-1, 1].flatMap(side => run.slice(0, -1).map((a, i): GarageCollider => {
    const b = run[i + 1], { x, y, long, heading } = beside(a, b, (wide + 3) * side)
    return { name: 'Edge block', x, y, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + boards.rail, halfX: long / 2 + 1, halfY: 3, heading }
  })))
  // The boards, a length at a time, every other one a hair lower where they overlap round a bend, and their rails.
  const more: Thing[] = []
  for (const run of runs) run.slice(0, -1).forEach((a, i) => {
    const b = run[i + 1], { x, y, z, heading, tilt, slope } = beside(a, b, 0)
    more.push({ kind: 'plank', x, y, z: z - 3 - (i % 2) * .35, heading, tilt, size: [slope + 4, wide * 2, 5] })
    for (const side of [-1, 1]) { const rail = beside(a, b, (wide + 3) * side); more.push({ kind: 'pencil', x: rail.x, y: rail.y, z: z + boards.rail / 2, heading, tilt, size: [slope + 2, 6, boards.rail] }) }
  })
  return { surfaces, rails, more, runs }
}

function shedRound(): Layout {
  const { surfaces, rails, more } = boardwalk(road(corners), boards.half)
  // Kerbs where there is room to run wide and nothing of the shed's to stop it: each is a stretch of floor, and the side of the road it is on.
  const points = road(corners), kerb = (i: number, side: -1 | 1) => { const [x, y, z] = points[i]; return z === 0 && kerbs.some(([x0, y0, x1, y1, on]) => on === side && x > x0 && x < x1 && y > y0 && y < y1) }
  const layout = floorRoute(track, corners, { half, from, more, colliders: rails, surfaces, look: { bed: 'bed', arrows: true, kerb } })
  // In the race no car is put back on the vacuum's round of the gym floor. Here it is not on that round, and this road goes all along it.
  return { ...layout, track: { ...layout.track, noRecover: layout.track.noRecover?.filter(({ name }) => name !== 'NoRecover.Robot') } }
}

// ---------------------------------------------------------------- the gym circuit
const belt = track.gym!.treadmill, along = { x: Math.cos(belt.heading), y: Math.sin(belt.heading) }
/** A spot on the treadmill, this far from its front. It runs downhill, all the way at the same slope. */
const onBelt = (ahead: number): Corner => ({ x: belt.x + along.x * ahead, y: belt.y + along.y * ahead, z: belt.z * (1 - ahead / 675) })
/** What stands along it and where. workout.ts moves the plates, the racks and the kettlebells. */
export const circuit = {
  half: 64, boards: 70,
  /** Bumper plates that roll from side to side of the lane by the scooter: where along it, how far either way, and s there and back. They are
   *  there because that lane goes up a phone's screen: along the gym floor, what comes next is under the pedals. */
  plates: { x: 1065, y: [230, 0, -230, -460], far: 44, every: 2.5 },
  /** Racks across the front straight, whose loaded bar is heaved up and dropped: s for the whole of it, and how high it is held. */
  racks: { y: 1625, x: [570, 780, 990], every: 2.7, high: 74 },
  /** Dumbbells that lie across one side of the front straight, before the racks, and on the other side of each a mat. They and the racks are
   *  there because that straight goes up a phone's screen: on the lane down to it, what comes next is under the steering pad. */
  weave: { y: 1625, x: [1680, 1440, 1200], off: 58, mat: 32 },
  /** The lane down to the front straight, and the way back along it from its far end to the ladder. */
  front: { x: 1900, far: 440, back: 1400 },
  /** Mats through the slalom: how far to the side of the road, going on. */
  mats: [[1560, -505, 34], [1735, -200, -34], [1430, 190, 34], [1562, 465, -34]] as [number, number, number][],
  /** A ramp on the straight along the gym floor, and the two rows of dumbbells behind it. A car clears them on its boost, and flat out without
   *  it drops just short. It wants no steering, and the arrows before it start early, so it can be where the plates could not. */
  jump: { y: 870, from: -710, lip: -530, high: 62, rows: [-410, -364] },
  /** The boards home, over the top of the race's jump: how high, and the kettlebells that swing across them. */
  beam: { x: 437, high: 60, bells: [[437, 60], [437, -190], [437, -440]] as [number, number][], far: 74, every: 2.3 },
  /** Where the robot vacuum is put away while this is on: under the workbench. */
  robot: { x: 200, y: -1520, z: 0, heading: 0, pitch: 0, lit: 0 },
}
const { beam, jump: hop, front, plates: { x: scooter } } = circuit
/** Round it, from the treadmill and back on to the treadmill. */
const laps: Corner[] = [
  onBelt(275), onBelt(634),
  // Straight off its foot and up over the plank that shuts the race's road in, and left down the lane.
  { x: -1028, y: 103, z: 0 }, { x: -1170, y: 204, z: 54 }, { x: -1288, y: 287, z: 56 }, { x: -1415, y: 377, z: 16, round: 150 }, { x: -1415, y: 480, z: 0 },
  // Back along the gym floor, the other way from the race and wide of it.
  { x: -1400, y: 590, z: 0, round: 150 }, { x: -1170, y: hop.y, z: 0, round: 190 }, { x: 20, y: hop.y, z: 0, round: 150 }, { x: 235, y: 570, z: 0, round: 130 },
  // Over the ladder, under the boards home, and up the lane by the scooter, which the race comes down.
  { x: 405, y: 570, z: 0 }, { x: 528, y: 570, z: over.ladder }, { x: 632, y: 570, z: over.ladder }, { x: 755, y: 570, z: 0 }, { x: scooter, y: 570, z: 0, round: 130 },
  { x: scooter, y: -690, z: 0, round: 120 }, { x: scooter - 65, y: -850, z: 0, round: 70 },
  // Over the ladder by the bicycle, and down through the slalom against the race.
  { x: 1085, y: -850, z: 0 }, { x: 1176, y: -850, z: over.ladder }, { x: 1254, y: -850, z: over.ladder }, { x: 1345, y: -850, z: 0 }, { x: 1432, y: -850, z: 0, round: 150 },
  ...raced(264, 180, 4, 80),
  // Down to the front of the shed, all along it, round a hairpin, and back over the ladder there.
  { x: front.x, y: 690, z: 0, round: 130 }, { x: front.x, y: circuit.racks.y, z: 0, round: 170 }, { x: front.far, y: circuit.racks.y, z: 0, round: 110 }, { x: front.far, y: front.back, z: 0, round: 110 },
  { x: 900, y: front.back, z: 0, round: 110 }, { x: 900, y: 1250, z: 0 }, { x: 900, y: 1144, z: over.ladder }, { x: 900, y: 1036, z: over.ladder }, { x: 900, y: 930, z: 0 }, { x: 900, y: 734, z: 0, round: 130 },
  // One long run of boards home: over the ladder, over its own road and the race's jump, up round the vacuum, and over the rim of the tray
  // to the treadmill.
  { x: 765, y: 734, z: 0 }, { x: 640, y: 734, z: 34 }, { x: beam.x, y: 734, z: 70, round: 125 }, { x: beam.x, y: 560, z: 80 }, { x: beam.x, y: 300, z: beam.high }, { x: beam.x, y: -540, z: beam.high },
  { x: beam.x, y: -900, z: 112, round: 170 }, { x: -95, y: -900, z: 178, round: 150 }, { x: -95, y: -730, z: 178 }, { ...onBelt(-470), z: 150, round: 110 }, { ...onBelt(-225), z: 147 }, { ...onBelt(-70), z: 147 }, { ...onBelt(0) },
]
/** Is this on the tray or the treadmill, which are the room's own? */
const own = ([x, y, z]: Spot3) => x > -1030 && x < -150 && y > -500 && y < 110 && z > 0
/** Where a wall of tins stands: stretches of floor, and the side of the road or both. */
const walls: [x0: number, y0: number, x1: number, y1: number, side: -1 | 0 | 1][] = [
  [-1160, 760, -60, 1000, 0], [-1480, 440, -1160, 1000, 1], [1000, -560, 1140, 380, 0], [960, 380, 1200, 680, 1], [1800, 1430, 2000, 1740, -1], [540, 1500, 1110, 1740, 0], [300, 1300, 560, 1740, -1], [780, 1290, 1000, 1480, 1], [830, 600, 1000, 900, 1],
]
function gymCircuit(): Layout {
  const points = road(laps), { half, boards: wide, robot } = circuit, { surfaces, rails, more, runs } = boardwalk(points, wide, own)
  const bar = (name: string, x: number, y: number, halfX: number, halfY: number, heading: number, z1: number): GarageCollider => ({ name, x, y, z0: 0, z1, halfX, halfY, heading })
  const colliders = [...rails, bar('Robot.parked', robot.x, robot.y, 82, 82, 0, 42),
    ...circuit.racks.x.flatMap(x => [-1, 1].map(side => bar('Bar.rack', x, circuit.racks.y + side * (half + 22), 8, 8, 0, 150)))]
  // The ramp up to the jump: the only boards that end in the air.
  const ramp: Spot3[] = [[hop.from, hop.y, 0], [hop.lip, hop.y, hop.high]], long = hop.lip - hop.from, slope = Math.atan2(hop.high, long)
  surfaces.push({ kind: 'ramp', grip: 1, noRecover: true, tris: ribbon(ramp, half - 2) })
  more.push({ kind: 'plank', x: (hop.from + hop.lip) / 2, y: hop.y, z: hop.high / 2 - 3, heading: 0, tilt: -slope, size: [Math.hypot(long, hop.high), half * 2 - 4, 7] },
    { kind: 'plank', x: hop.lip - 6, y: hop.y, z: hop.high / 2 - 4, heading: 0, size: [8, half * 2 - 12, hop.high - 9] })
  for (const k of [0, 1, 2, 3, 4]) more.push({ kind: 'pointer', x: hop.from - 60 - k * 70, y: hop.y, z: 3, heading: 0 })
  // Trestles under the boards, where they are high and there is floor to stand on.
  for (const run of runs) run.forEach(([x, y, z], i) => {
    if (i % 5 !== 2 || z < 40 || i + 1 >= run.length || track.colliders.some(box => box.z0 < z && Math.hypot(box.x - x, box.y - y) < Math.hypot(box.halfX, box.halfY) + wide)) return
    if (points.some(p => p[2] < z - 30 && Math.hypot(p[0] - x, p[1] - y) < wide + half)) return
    more.push({ kind: 'plank', x, y, z: (z - 5) / 2, heading: Math.atan2(run[i + 1][1] - y, run[i + 1][0] - x), size: [9, wide * 2 - 14, z - 5] })
  })
  const kerb = (i: number, side: -1 | 1) => { const [x, y, z] = points[i]; return z === 0 && walls.some(([x0, y0, x1, y1, on]) => (!on || on === side) && x > x0 && x < x1 && y > y0 && y < y1) }
  const foot = onBelt(belt.length)
  const layout = floorRoute(track, laps, { half, more, colliders, surfaces, look: { bed: 'bed', arrows: true, kerb } })
  // No tape on the treadmill, nor on the tray before it, nor a stub of it over the edge of either.
  const things = layout.things.filter(({ kind, x, y, z }) => !['bed', 'lane', 'grid'].includes(kind) || !own([x, y, z]) && !(Math.hypot(x - foot.x, y - foot.y) < 90))
    // The ramp has arrows of its own, and the road's would lie across them.
    .filter(({ kind, x, y }) => kind !== 'grid' || Math.abs(y - hop.y) > 20 || x < hop.from - 400 || x > hop.lip)
  // So the line that it starts from is on the first boards, once the warm-up is over.
  const first = points.findIndex(([x, , z]) => x < -1210 && z > 50), [x, y, z] = points[first], [ahead, aside] = points[first + 1]
  things.push({ kind: 'grid', x, y, z: z + .8, heading: Math.atan2(aside - y, ahead - x) + Math.PI / 2, size: [wide * 2 - 8, 9, .8] })
  return { ...layout, things }
}

export const garageLayouts: RoomLayouts = { task: gymCircuit, boss: shedRound }
