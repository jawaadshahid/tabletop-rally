// The Bathroom's task and boss on roads of their own (../layouts.ts says what a layout is). Between them they are the race's whole road,
// shared out: the dry run has the floor, the other way round, and the big wave has everything that is up high, the way the race goes,
// because the bath toys only throw a car one way. Each leaves the other's half out by a boardwalk of its own over the toiletries.
import { bathroom } from '../../bathroom/bathroom-course.ts'
import { garageWorld } from '../../garage/garage-physics.ts'
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

type Spot3 = [x: number, y: number, z: number]
const { track, kinds } = bathroom, lap = track.points as Spot3[], widths = bathroom.edges
/** A road of an event's own here: this wide where it is new and nothing stands in its way, never wider than this on the race's road
 *  (which keeps a little of its own width back), and with a kerb this big wherever a slip should cost. */
const own = { half: 76, least: 46, raced: 80, inside: 8, kerb: { high: 13, thick: 5 } }
/** A boardwalk: planks to drive on with a rail down each side, as high as this where it goes over the toiletries (the tallest is 44). */
const walk = { half: 62, high: 58, rail: 16, edge: 50 }
const deg = Math.PI / 180

/** A stretch of the race's road, from one of its points to another, either way. */
const raced = (from: number, to: number): Corner[] => Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => { const [x, y, z] = lap[from + Math.sign(to - from) * k]; return { x, y, z } })
/** A bend round `cx, cy`, from one bearing from there to another, in degrees, at one height. */
const bend = (cx: number, cy: number, r: number, from: number, to: number, z = 0): Corner[] =>
  Array.from({ length: Math.ceil(Math.abs(to - from) / 6) + 1 }, (_, k) => { const a = (from + (to - from) * k / Math.ceil(Math.abs(to - from) / 6)) * deg; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), z } })
/** How near the nearest thing that a car at this height would run into is. */
function clear([x, y, z]: Spot3) {
  let least = Infinity
  for (const box of track.colliders) {
    if (box.z1 < z + 2 || box.z0 > z + 26) continue
    const cos = Math.cos(box.heading), sin = Math.sin(box.heading), dx = x - box.x, dy = y - box.y
    least = Math.min(least, Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY)))
  }
  return least
}
const room = garageWorld(track)

/** Water on the floor that an event has spilt for itself, as slippery as the room's two puddles: at this point of the race's road, this
 *  far to the left of the middle of it, and this long and wide, halved. */
type Spill = { at: number; left: number; long: number; wide: number }
const wetGrip = .3
/** A spill, as the wet floor that it is and as it is drawn: slabs of water one on another, each shorter and wider than the last, so that
 *  it is round at the ends and deepest in the middle. */
function spilt({ at, left, long, wide }: Spill) {
  const [x, y] = lap[at], before = lap[at - 1], after = lap[at + 1], heading = Math.atan2(after[1] - before[1], after[0] - before[0]), cos = Math.cos(heading), sin = Math.sin(heading)
  const mid = { x: x - sin * left, y: y + cos * left }, place = (a: number, b: number): Spot3 => [Math.round((mid.x + cos * a - sin * b) * 100) / 100, Math.round((mid.y + sin * a + cos * b) * 100) / 100, 0]
  const slabs = [18, 38, 58, 78].map(degrees => ({ a: long * Math.cos(degrees * deg), b: wide * Math.sin(degrees * deg) }))
  const surface: GarageSurfaceGroup = { kind: 'wet', grip: wetGrip, noRecover: true, tris: slabs.flatMap(({ a, b }) => [place(-a, -b), place(a, -b), place(a, b), place(-a, -b), place(a, b), place(-a, b)].flat()) }
  const things: Thing[] = slabs.map(({ a, b }, i) => ({ kind: 'print', x: mid.x, y: mid.y, z: (30 + i * 8) / 100, heading, size: [Math.round(a * 2), Math.round(b * 2), .3] }))
  return { surface, things }
}

/** A road through these corners and back to the first. `walks` are its boardwalks, each from one spot of it to another, and `from` the
 *  point of the race's road that the car starts at. It is drawn as a road: a dark bed on the floor, a line down each edge wherever
 *  there is something under that edge, arrows, and a red and white kerb wherever the race's road has only tape and wherever the road
 *  is new. A kerb is solid. Up on the furniture there is no bed, only the lines and the arrows. */
function route(corners: Corner[], { walks, from, spills = [] }: { walks: [Corner, Corner][]; from: number; spills?: Spill[] }): Layout {
  let points = road(corners) as Spot3[]
  const n = points.length, near = (x: number, y: number, z: number) => points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < Math.hypot(points[best][0] - x, points[best][1] - y, points[best][2] - z) ? i : best, 0)
  // The car starts at the first point.
  const first = near(...lap[from])
  points = [...points.slice(first), ...points.slice(0, first)]
  const spans = walks.map(([a, b]) => [near(a.x, a.y, a.z), near(b.x, b.y, b.z)]), boarded = (i: number) => spans.some(([a, b]) => i >= a && i <= b)
  /** The point of the race's road that this one lies on, if it does. */
  const on = points.map(([x, y, z]) => { const i = lap.findIndex(p => Math.abs(p[2] - z) < 12 && Math.hypot(p[0] - x, p[1] - y) < 13); return i < 0 ? undefined : i })
  const edges = points.map((p, i) => boarded(i) ? walk.edge : on[i] === undefined ? Math.round(Math.max(own.least, Math.min(own.half, clear(p) - 2 * own.kerb.thick - 4))) : Math.round(Math.min(own.raced, widths[on[i]!] - own.inside)))
  const way = (i: number) => { const a = points[(i + n - 1) % n], b = points[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  /** A kerb where the road is new and on the floor, and where the race's has tape and nothing else, whichever way it is being driven. */
  const kerbed = (i: number, side: -1 | 1) => {
    const at = on[i]
    if (at === undefined) return points[i][2] < 1
    const [qx, qy] = lap[(at + 1) % lap.length], [px, py] = lap[at], same = Math.cos(way(i) - Math.atan2(qy - py, qx - px)) > 0
    return 'TR'.includes(kinds[at][(side === 1) === same ? 0 : 1])
  }
  const water = spills.map(spilt), things: Thing[] = water.flatMap(spill => spill.things), walls: GarageCollider[] = [], { high, thick } = own.kerb
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), heading = Math.atan2(b[1] - a[1], b[0] - a[0]), tilt = -Math.atan2(b[2] - a[2], long)
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, half = Math.min(edges[i], edges[(i + 2) % n])
    if (boarded(i) && boarded((i + 2) % n)) continue
    if (a[2] < 5 && b[2] < 5) things.push({ kind: 'bed', x, y, z: z + .35, heading, tilt, size: [long + 34, half * 2, .5] })
    for (const side of [-1, 1] as const) {
      const ex = x - Math.sin(heading) * half * side, ey = y + Math.cos(heading) * half * side, under = room.support(ex, ey, z + 8)
      if (kerbed(i, side) && kerbed((i + 2) % n, side)) {
        const out = half + thick, kx = x - Math.sin(heading) * out * side, ky = y + Math.cos(heading) * out * side
        things.push({ kind: i % 4 ? 'kerbWhite' : 'kerbRed', x: kx, y: ky, z: z + high / 2, heading, tilt, size: [long + 2, thick * 2, high] })
        walls.push({ name: 'Edge block', x: kx, y: ky, z0: z - 2, z1: z + high, halfX: long / 2 + 1, halfY: thick, heading })
      // No line over thin air, or on the water of the bath.
      } else if (under && Math.abs(under.height - z) < 8 && under.kind !== 'float') things.push({ kind: 'lane', x: ex, y: ey, z: z + .7, heading, tilt, size: [long + 3, 5, .8] })
    }
    // An arrowhead every so often, the way the road goes.
    const under = room.support(x, y, z + 8)
    if (i % 12 === 6 && Math.abs(b[2] - a[2]) < 3 && under && Math.abs(under.height - z) < 4 && under.kind !== 'float') for (const side of [-1, 1]) things.push({ kind: 'grid', x: x - Math.sin(heading) * 11 * side - Math.cos(heading) * 8, y: y + Math.cos(heading) * 11 * side - Math.sin(heading) * 8, z: z + .75, heading: heading - side * .7, size: [34, 6, .8] })
  }
  // The boardwalks: planks, a trestle under them every so often, and a rail down each side that begins a little way up.
  const surfaces: GarageSurfaceGroup[] = water.map(spill => spill.surface)
  for (const [a, b] of spans) {
    const planks = points.slice(a - 1, b + 2)
    surfaces.push({ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(planks, walk.half) })
    for (let i = 0; i + 1 < planks.length; i++) {
      const p = planks[i], q = planks[i + 1], long = Math.hypot(q[0] - p[0], q[1] - p[1]), heading = Math.atan2(q[1] - p[1], q[0] - p[0]), tilt = -Math.atan2(q[2] - p[2], long), slope = Math.hypot(long, q[2] - p[2])
      const x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, z = (p[2] + q[2]) / 2
      things.push({ kind: 'plank', x, y, z: z - 3 - (i % 2) * .35, heading, tilt, size: [slope + 6, walk.half * 2, 5] })
      if (i % 5 === 2 && z > 45 && !lap.some(under => under[2] < 12 && Math.hypot(under[0] - x, under[1] - y) < 100)) things.push({ kind: 'plank', x, y, z: (z - 5) / 2, heading, size: [9, walk.half * 2 - 14, z - 5] })
      if (i < 2 || i > planks.length - 4) continue
      for (const side of [-1, 1]) {
        const out = (walk.half + 3) * side, rx = x - Math.sin(heading) * out, ry = y + Math.cos(heading) * out
        things.push({ kind: 'pencil', x: rx, y: ry, z: z + walk.rail / 2, heading, tilt, size: [slope + 4, 6, walk.rail] })
        walls.push({ name: 'Edge block', x: rx, y: ry, z0: Math.min(p[2], q[2]) - 2, z1: Math.max(p[2], q[2]) + walk.rail, halfX: long / 2 + 2, halfY: 3, heading })
      }
    }
  }
  const [sx, sy, sz] = points[0], heading = way(0)
  things.push({ kind: 'grid', x: sx, y: sy, z: sz + .8, heading: heading + Math.PI / 2, size: [edges[0] * 2, 9, .8] })
  return { track: { ...track, points, start: { x: sx, y: sy, z: sz, heading }, gates: [], halfWidth: own.half, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...walls] }, edges, things }
}

// ---------------------------------------------------------------- the dry run: the floor, the other way round
/** Everything the race does on the floor, backwards. Up the lane with the ear buds and down the next past the first puddle, up past
 *  the second, and down the far lane, where a board goes up on to the high end of the hairbrush, so that the brush is a way down.
 *  Under the vanity, up the right-hand side past a spill, round on to the long straight and along it past another, and into the
 *  shower from its far end, where the wooden strip is on the left and the waves come the other way. Down the lane beyond it, on past
 *  the laundry basket where the race turns off, round behind the toilet rolls, over the row of toiletries and the race's road by a
 *  boardwalk, and down the open floor and back to the lanes.
 *  rules.ts looks along it for the wet and tells the game's own driver which side is dry. */
const behindRolls: Corner[] = [{ x: -763, y: -715, z: 0, round: 110 }, { x: -557, y: -715, z: 0, round: 105 }]
const overRow: Corner[] = [{ x: -557, y: -40, z: 0 }, { x: -557, y: 110, z: walk.high }, ...bend(-427, 110, 130, 180, 90, walk.high).slice(1), ...bend(-255, 110, 130, 90, 0, walk.high), { x: -125, y: -40, z: 0 }]
/** Down the open floor beside the toilet roll and back up it, with a kerb all the way, to the foot of the lane with the ear buds. */
const openFloor: Corner[] = [{ x: -125, y: -720, z: 0, round: 100 }, { x: 75, y: -720, z: 0, round: 100 }, { x: 75, y: -40, z: 0, round: 150 }, { x: 27, y: 160, z: 0, round: 150 }]
/** The hairbrush lies in the lane as a ramp that the race jumps off, 29 high at its far end. The board goes up to that end. */
const brush: Corner[] = [{ x: 1117, y: 330, z: 0 }, { x: 1117, y: 138, z: 29 }, { x: 1117, y: -27, z: 0 }]
const spills: Spill[] = [{ at: 186, left: -24, long: 105, wide: 56 }, { at: 66, left: 26, long: 120, wide: 60 }]
function dryRun(): Layout {
  return route([...raced(512, 352), ...brush, ...raced(332, 0), ...raced(1024, 946), ...behindRolls, ...overRow, ...openFloor], { walks: [[brush[0], brush[1]], [overRow[0], overRow.at(-1)!]], from: 500, spills })
}

// ---------------------------------------------------------------- the big wave: everything that is up high
/** Out of the basin and up to the shelf, along it past the shaver, down the towel, over the bath on its toys, down the bath mat and
 *  round the laundry basket. Then off the race's road by a bridge that turns over the toiletries and goes over the road to the
 *  toilet roll, down on to the open floor, where a kerbed road winds three times across; a second bridge over the fence of
 *  toiletries, and the race's four lanes, with the hairbrush and both puddles; under the first bridge, up the toilet roll, round the
 *  seat, up the plank and into the basin, where the wave that came up out of the plughole goes back down it. */
const south = 1 / Math.SQRT2
const overRoad: Corner[] = [{ x: -763, y: -60, z: 0 }, { x: -763, y: 90, z: walk.high }, ...bend(-633, 90, 130, 180, 90, walk.high).slice(1), ...bend(-480, 90, 130, 90, 45, walk.high), { x: -388 + 262 * south, y: 182 - 262 * south, z: walk.high }, { x: -388 + 412 * south, y: 182 - 412 * south, z: 0 }]
const acrossFloor: Corner[] = [{ x: 94, y: -300, z: 0, round: 120 }, { x: 360, y: -300, z: 0, round: 100 }, { x: 360, y: -500, z: 0, round: 100 }, { x: -120, y: -500, z: 0, round: 100 }, { x: -120, y: -700, z: 0, round: 100 }]
const overFence: Corner[] = [{ x: 190, y: -700, z: 0 }, { x: 340, y: -700, z: walk.high }, { x: 472, y: -700, z: walk.high }, ...bend(472, -570, 130, -90, 0).slice(1).map((corner, k, all) => ({ ...corner, z: Math.round(walk.high * (1 - (k + 1) / all.length)) }))]
function bigWave(): Layout {
  return route([...raced(653, 946), ...overRoad, ...acrossFloor, ...overFence, ...raced(293, 652)], { walks: [[overRoad[0], overRoad.at(-1)!], [overFence[0], overFence.at(-1)!]], from: 653 })
}

export const bathroomLayouts: RoomLayouts = { task: dryRun, boss: bigWave }
