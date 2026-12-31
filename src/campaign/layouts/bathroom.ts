// The Bathroom's task and boss on roads of their own (../layouts.ts says what a layout is). The race laps the room by the toilet, the
// vanity, the shelf and the bath. These two stay off all of that but the basin: they go behind the step stool, where the race never is,
// over the race's road on a bridge of planks, and the boss goes up to the basin and down again on two long boards.
import { bathroom } from '../../bathroom/bathroom-course.ts'
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

type Spot3 = [x: number, y: number, z: number]
const { track, hazards } = bathroom, { sink } = hazards
/** The top of the vanity, and how far forward it comes. */
const counter = { z: sink.rim, front: -801 }
/** How high the basin is here: level at its rim and in the middle (art/bathroom/build-bathroom.mjs). */
function bowl(x: number, y: number) {
  const part = Math.hypot((x - sink.x) / sink.rx, (y - sink.y) / sink.ry)
  return part >= 1 ? sink.rim : sink.rim - (sink.rim - sink.z) * (1 + Math.cos(Math.PI * Math.max(.02, part))) / 2
}
/** The hairbrush that lies in the lane beyond the rolled towels, bristles down: a ramp to jump off, as high as this at its far end. */
const brush = { x0: 1025, x1: 1210, y0: -27, y1: 136, high: 30 }
/** How high whatever the room has to drive on is here, for a road laid at `z`: the floor, the hairbrush, the vanity or its basin. */
const ground = (x: number, y: number, z: number) => z > counter.z - .5 ? bowl(x, y) : z < .5 && x > brush.x0 && x < brush.x1 && y > brush.y0 && y < brush.y1 ? brush.high * (y - brush.y0) / (brush.y1 - brush.y0) : z
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y)

// ---------------------------------------------------------------- what both roads are made of
/** The bridge: up from the open floor, level over the toiletries either side of the race's road to the toilet-roll ramp, and down by the
 *  laundry lane. It is one straight line, and the road comes to it along that line. */
const bridge = { foot: { x: -81, y: -25.1 }, far: { x: -620.4, y: 171.2 }, high: 56, up: 150, down: 152, half: 48, rail: 14 }
const span = dist(bridge.foot, bridge.far), along = (s: number, z = 0): Corner => ({ x: bridge.foot.x + (bridge.far.x - bridge.foot.x) * s / span, y: bridge.foot.y + (bridge.far.y - bridge.foot.y) * s / span, z })
/** Where the line of the bridge is at this `x`, out on the floor before it. */
const onLine = (x: number): Corner => along((x - bridge.foot.x) / (bridge.far.x - bridge.foot.x) * span)
const overRace: Corner[] = [along(0), along(bridge.up, bridge.high), along(span - bridge.down, bridge.high), along(span)]
/** Out of the shower lane by its other end, round the end of its wall and along behind the step stool, between it and the bath mat. */
const behindStool: Corner[] = [{ x: -1499, y: 1139, z: 0, round: 109 }, { x: -1290, y: 1139, z: 0, round: 90 }, { x: -1150, y: 955, z: 0, round: 90 }, { x: -160, y: 955, z: 0, round: 120 }, { x: 60, y: 885, z: 0, round: 120 }]

/** How near the nearest thing in the room that a car at this height would run into is. */
function clear([x, y, z]: Spot3) {
  let least = Infinity
  for (const box of track.colliders) {
    if (box.z1 < z + 2 || box.z0 > z + 26) continue
    const cos = Math.cos(box.heading), sin = Math.sin(box.heading), dx = x - box.x, dy = y - box.y
    least = Math.min(least, Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY)))
  }
  return least
}
/** How much room the tape leaves between itself and whatever stands beside the road. */
const margin = 13, narrowest = 16

type Board = { from: Spot3; to: Spot3; half: number; rail: number; /** The end that lies on something level, cut square to the room and not to the board. */ square?: 'from' | 'to' }
/** A board to drive on, with a rail down each side: what holds a car up, what keeps it on, and what is drawn. */
function board({ from, to, half, rail, square }: Board) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / long, uy = (to[1] - from[1]) / long, heading = Math.atan2(uy, ux), rise = to[2] - from[2]
  // Across the board at an end: square to it, or along the edge of the counter it lies on.
  const end = (p: Spot3, cut: boolean, side: number): Spot3 => cut ? [p[0] - Math.sign(uy) * side * half / Math.abs(uy), p[1], p[2]] : [p[0] - uy * side * half, p[1] + ux * side * half, p[2]]
  const [a, b, c, d] = [end(from, square === 'from', -1), end(to, square === 'to', -1), end(to, square === 'to', 1), end(from, square === 'from', 1)]
  const surface: GarageSurfaceGroup = { kind: 'ramp', grip: 1, noRecover: false, tris: [...a, ...b, ...c, ...a, ...c, ...d].map(v => Math.round(v * 100) / 100) }
  const steps = Math.max(1, Math.round(long / 22)), at = (t: number): Spot3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + rise * t]
  // The rails begin a little way up, so that a car coming on crooked meets the board and not the end of a rail.
  const rails: GarageCollider[] = [-1, 1].flatMap(side => Array.from({ length: steps }, (_, i) => i).filter(i => !rise || (i > 0 && i < steps - 1)).map((i): GarageCollider => {
    const p = at(i / steps), q = at((i + 1) / steps), out = (half + 3) * side
    return { name: 'Edge block', x: (p[0] + q[0]) / 2 - uy * out, y: (p[1] + q[1]) / 2 + ux * out, z0: Math.min(p[2], q[2]) - 2, z1: Math.max(p[2], q[2]) + rail, halfX: long / steps / 2 + 1, halfY: 3, heading }
  }))
  const slope = Math.hypot(long, rise), tilt = -Math.atan2(rise, long), mid = at(.5), inset = rise ? 1 / steps : 0, low = at(inset), high = at(1 - inset)
  const things: Thing[] = [{ kind: 'plank', x: mid[0], y: mid[1], z: mid[2] - 3, heading, tilt, size: [slope + 1.5, half * 2, 5] },
    ...[-1, 1].map((side): Thing => ({ kind: 'pencil', x: (low[0] + high[0]) / 2 - uy * (half + 3) * side, y: (low[1] + high[1]) / 2 + ux * (half + 3) * side, z: (low[2] + high[2]) / 2 + rail / 2, heading, tilt, size: [slope * (1 - 2 * inset), 6, rail] }))]
  return { surface, rails, things }
}

/** A road for an event, through these corners and back to the first. `boards` are the stretches of it that are up on boards, each from
 *  one spot of the road to another; `want` is half the road where nothing stands in its way. `from` is where on it the car starts, and
 *  `first` a spot to number its points from (rules.ts knows some places in this room by the number of the road's point). */
function route(corners: Corner[], { boards, want, from, first, more = [] as Thing[] }: { boards: Board[]; want: (p: Spot3) => number; from: { x: number; y: number }; first?: { spot: { x: number; y: number }; index: number }; more?: Thing[] }): Layout {
  let points = road(corners).map(([x, y, z]): Spot3 => [x, y, Math.round(ground(x, y, z) * 100) / 100])
  const n = points.length, near = (list: Spot3[], x: number, y: number, z?: number) => list.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) + (z === undefined ? 0 : Math.abs(p[2] - z)) < Math.hypot(list[best][0] - x, list[best][1] - y) + (z === undefined ? 0 : Math.abs(list[best][2] - z)) ? i : best, 0)
  if (first) { const by = (near(points, first.spot.x, first.spot.y) - first.index + 2 * n) % n; points = [...points.slice(by), ...points.slice(0, by)] }
  const built = boards.map(board)
  // On a board the road is the board, less its rails. On the floor it is as wide as wanted, or as what stands beside it leaves.
  const on = boards.map(({ from, to }) => [near(points, ...from), near(points, ...to)]), boarded = (i: number) => on.some(([a, b]) => ((i - a + n) % n) <= ((b - a + n) % n))
  const edges = points.map((p, i) => boarded(i) ? boards[on.findIndex(([a, b]) => ((i - a + n) % n) <= ((b - a + n) % n))].half - 6 : Math.round(Math.max(narrowest, Math.min(want(p), clear(p) - margin))))
  const at = near(points, from.x, from.y), start = points[at], next = points[(at + 1) % n], heading = Math.atan2(next[1] - start[1], next[0] - start[0])
  const things: Thing[] = [...more, ...built.flatMap(b => b.things)]
  // Tape down each edge of it, but for the boards.
  for (let i = 0; i < n; i += 2) {
    if (boarded(i) && boarded((i + 2) % n)) continue
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]), half = (edges[i] + edges[(i + 2) % n]) / 2
    for (const side of [-1, 1]) things.push({ kind: 'lane', x: (a[0] + b[0]) / 2 - Math.sin(way) * half * side, y: (a[1] + b[1]) / 2 + Math.cos(way) * half * side, z: (a[2] + b[2]) / 2 + .7, heading: way, tilt: -Math.atan2(b[2] - a[2], long), size: [long + 3, 5, .8] })
  }
  things.push({ kind: 'grid', x: start[0], y: start[1], z: start[2] + .8, heading: heading + Math.PI / 2, size: [edges[at] * 2, 9, .8] })
  return {
    track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading }, gates: [], halfWidth: 60, surfaces: [...track.surfaces, ...built.map(b => b.surface)], colliders: [...track.colliders, ...built.flatMap(b => b.rails)] },
    edges, things,
  }
}
const spot = ({ x, y, z }: Corner): Spot3 => [x, y, z]
/** The bridge's three boards, and the two trestles it stands on. */
const bridgeBoards: Board[] = [0, 1, 2].map(i => ({ from: spot(overRace[i]), to: spot(overRace[i + 1]), half: bridge.half, rail: bridge.rail }))
const trestles: Thing[] = [overRace[1], overRace[2]].map(({ x, y }) => ({ kind: 'plank', x, y, z: (bridge.high - 5) / 2, heading: Math.atan2(bridge.far.y - bridge.foot.y, bridge.far.x - bridge.foot.x), size: [10, bridge.half * 2 - 8, bridge.high - 5] }))
/** Where both begin: behind the step stool, with the shower lane's other end just behind. */
const grid = { x: -900, y: 955 }

// ---------------------------------------------------------------- the dry run: a figure of eight through everything wet on the floor
/** The puddle between the toy crate and the rolled towels. The road goes down the middle of that lane, through it, and the dry way is
 *  to the right: rules.ts (`dryWays`) tells the game's own driver so for points 386 to 420 of the road, so the puddle is given point 405. */
const puddle = { spot: { x: 763, y: 360 }, index: 405 }
/** The same list moves the driver to the right again from point 446 to 474: that is on the way down the open floor in front of the
 *  toilet, and there this road has a spill of its own, as slippery as the room's two. `at` is the point of the road in the middle of
 *  it, `left` how far left of the road its own middle is, and it is this long and wide, halved. The dry way is 62 to the right. */
const spill = { at: 459, left: 21, long: 105, wide: 56, grip: .3 }
/** The spill, as the wet floor that it is and as it is drawn: slabs of water one on another, each shorter and wider than the last, so
 *  that it is round at the ends and deepest in the middle. */
function spilt(points: Spot3[]) {
  const [x, y] = points[spill.at], before = points[spill.at - 1], after = points[spill.at + 1], heading = Math.atan2(after[1] - before[1], after[0] - before[0]), cos = Math.cos(heading), sin = Math.sin(heading)
  const mid = { x: x - sin * spill.left, y: y + cos * spill.left }, place = (a: number, b: number): Spot3 => [Math.round((mid.x + cos * a - sin * b) * 100) / 100, Math.round((mid.y + sin * a + cos * b) * 100) / 100, 0]
  const slabs = [18, 38, 58, 78].map(degrees => ({ a: spill.long * Math.cos(degrees * Math.PI / 180), b: spill.wide * Math.sin(degrees * Math.PI / 180) }))
  const surface: GarageSurfaceGroup = { kind: 'wet', grip: spill.grip, noRecover: true, tris: slabs.flatMap(({ a, b }) => [place(-a, -b), place(a, -b), place(a, b), place(-a, -b), place(a, b), place(-a, b)].flat()) }
  const things: Thing[] = slabs.map(({ a, b }, i) => ({ kind: 'print', x: mid.x, y: mid.y, z: (30 + i * 8) / 100, heading, size: [Math.round(a * 2), Math.round(b * 2), .3] }))
  return { surface, things }
}
/** The middle of the dry board along the back of the shower tray, between the wet and the bottles that stand behind it. */
const strip = 799
/** Down past the first puddle on its dry side, round to the far lane and over the hairbrush, back down through the second puddle, across
 *  its own road, round a spill on the open floor and over the bridge, up the laundry lane and along the dry board in the shower. */
function dryRun(): Layout {
  const corners: Corner[] = [...behindStool,
    // Into the lane between the storage boxes and the toy crate, by the crate: the puddle is against the boxes.
    { x: 470, y: 885, z: 0, round: 170 }, { x: 470, y: -272, z: 0, round: 150 },
    // Round the foot of the rolled towels and up the far side of them, then back over their top, as the race does.
    { x: 1117, y: -272, z: 0, round: 200 }, { x: 1117, y: 845, z: 0, round: 177 }, { x: 763, y: 845, z: 0, round: 177 },
    // Out across the road it came down, round the open floor in front of the toilet, and on to the bridge.
    { x: 763, y: -127, z: 0, round: 100 }, { x: 330, y: -127, z: 0, round: 100 }, { x: 330, y: -900, z: 0, round: 160 }, { x: 10, y: -900, z: 0, round: 160 }, { ...onLine(10), round: 80 }, ...overRace,
    // The shower: on to the wooden strip at the back of the tray, which is all of it that stays dry.
    { x: -763, y: 223, z: 0, round: 100 }, { x: -763, y: 776, z: 0, round: 150 }, { x: -985, y: strip, z: 3 }, { x: -1499, y: strip, z: 3, round: 174 }]
  const laid = route(corners, { boards: bridgeBoards, more: trestles, from: grid, first: puddle, want: ([x, y]) => x > 640 && y > -60 ? 90 : 56 }), water = spilt(laid.track.points)
  return { ...laid, track: { ...laid.track, surfaces: [...laid.track.surfaces, water.surface] }, things: [...water.things, ...laid.things] }
}

// ---------------------------------------------------------------- the big wave: the same way round, and up through the basin
/** The board up to the vanity, from the lane by the toy crate, and the one down from it, over the little ramp beyond the rolled towels. */
const up = { turn: { x: 430, y: 225 }, top: { x: 708, y: counter.front - 2 }, half: 48, rail: 16 }, down = { foot: { x: 1112, y: 450 }, half: 50, rail: 16 }
function bigWave(): Layout {
  // Off the board and round through the basin, over the plughole: one curve that leaves the board as it lies and is heading along the
  // vanity at the plug. It ends heading out over the front again, where the other board is.
  const ux = (up.top.x - up.turn.x) / dist(up.turn, up.top), uy = (up.top.y - up.turn.y) / dist(up.turn, up.top), nx = -uy, ny = ux
  // up.top + t·u + r·n is the middle of the curve, and that is r above the plug.
  const r = ((sink.x - up.top.x) * uy - (sink.y - up.top.y) * ux) / (nx * uy - (ny - 1) * ux), t = (sink.x - up.top.x - nx * r) / ux
  const middle = { x: sink.x, y: sink.y + r }, begins = Math.atan2(up.top.y + uy * t - middle.y, up.top.x + ux * t - middle.x) + 2 * Math.PI, turns = 2 * Math.PI - begins
  const curve: Corner[] = Array.from({ length: 25 }, (_, i) => ({ x: middle.x + r * Math.cos(begins + turns * i / 24), y: middle.y + r * Math.sin(begins + turns * i / 24), z: counter.z }))
  const foot: Corner = { x: up.turn.x + ux * 40, y: up.turn.y + uy * 40, z: 0 }, leaves: Corner = { x: middle.x + r, y: counter.front - 2, z: counter.z }
  const corners: Corner[] = [...behindStool,
    { x: 486, y: 885, z: 0, round: 170 }, { ...up.turn, z: 0, round: 150 }, foot, { ...up.top, z: counter.z }, ...curve, leaves, { ...down.foot, z: 0 },
    // Round the top of the rolled towels and down beside the puddle, not through it.
    { x: 1117, y: 845, z: 0, round: 208 }, { x: 700, y: 845, z: 0, round: 208 }, { x: 700, y: -167, z: 0, round: 140 },
    // Round the open floor in front of the toilet, under the board it went up, and on to the bridge.
    { x: 400, y: -167, z: 0, round: 120 }, { x: 400, y: -530, z: 0, round: 130 }, { x: 140, y: -530, z: 0, round: 130 }, { ...onLine(140), round: 167 }, ...overRace,
    // Through the shower by the middle of the tray: it is on, and its waves go the same way.
    { x: -763, y: 223, z: 0, round: 100 }, { x: -763, y: 736, z: 0, round: 150 }, { x: -1499, y: 736, z: 0, round: 200 }]
  const boards: Board[] = [...bridgeBoards,
    { from: spot(foot), to: spot({ ...up.top, z: counter.z }), half: up.half, rail: up.rail, square: 'to' },
    { from: spot(leaves), to: spot({ ...down.foot, z: 0 }), half: down.half, rail: down.rail, square: 'from' }]
  return route(corners, { boards, more: trestles, from: grid, want: () => 70 })
}

export const bathroomLayouts: RoomLayouts = { task: dryRun, boss: bigWave }
