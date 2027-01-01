// The Nursery's task on a road of its own (../layouts.ts says what a layout is). Its boss runs on the road of its race.
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { nursery, shownAs } from '../../nursery/nursery-course.ts'
import { ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

type Spot3 = [x: number, y: number, z: number]
const { track, kinds } = nursery, lap = track.points as Spot3[]

// ---------------------------------------------------------------- Bubble trouble: the race's lap the other way round, by the floor
/** The whole room, out of the race's own road: most of its lap backwards, without the climb to the changing table and the way down
 *  through the crib, and with four links of its own where the race's road cannot be driven backwards or does not go.
 *
 *  From the long straight under the window: off it by the baby monitor and on to the open floor, out and back above the pouffe and
 *  down past it, round a hairpin to the foot of the book hump. Over the hump and the level crossing, as the race goes. Off the sweeps to
 *  the right, back to the long straight, and round the far hairpin the wrong way. Off the sweeps again by a boardwalk over the row of
 *  toys, and round to the brick bridge, which is driven backwards: through the bubble machine's bubbles, which carry a car back the way
 *  it came. On by the laundry basket, under the daybed and along the bricks behind the crib, past the rocking horse, and up a second
 *  boardwalk that turns in front of the doll's house and comes down where the race's road goes under the crib. Under the crib, up on the
 *  bricks in front of it and down their ramp, through the ball pit, and back to the long straight.
 *
 *  It is drawn as a road: a dark bed on the floor, a line down each edge, arrows, and a red and white kerb wherever the race's road has
 *  only tape and wherever the road is new. A kerb is solid. On the race's bricks, hump and ledges there is no bed, only the lines and
 *  the arrows: they have walls already. */
const own = { half: 80, least: 48, raced: 80, kerb: { high: 13, thick: 5 } }
/** A boardwalk: planks to drive on with a rail down each side, as high as this where it goes over the toys (the tallest is 46). */
const walk = { half: 62, high: 58, rail: 16, edge: 50 }
const deg = Math.PI / 180

/** A stretch of the race's road, from one of its points to another, either way. */
const raced = (from: number, to: number): Corner[] => Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => { const [x, y, z] = lap[from + Math.sign(to - from) * k]; return { x, y, z } })
/** A bend round `cx, cy`, from one bearing from there to another, in degrees. Its height runs from `z0` to `z1` over the first `by` of it. */
const bend = (cx: number, cy: number, r: number, from: number, to: number, z0 = 0, z1 = z0, by = 1): Corner[] =>
  Array.from({ length: Math.ceil(Math.abs(to - from) / 6) + 1 }, (_, k) => { const part = k / Math.ceil(Math.abs(to - from) / 6), a = (from + (to - from) * part) * deg; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), z: z0 + (z1 - z0) * Math.min(1, part / by) } })

/** Off the sweeps and over the toys beside them to the brick bridge: up along the race's road, round to the right over the row, down,
 *  and a hairpin on the floor to the foot of the bridge's ramp. */
const overToys: Corner[] = [{ x: -1278, y: 744, z: 0 }, { x: -1242, y: 598, z: walk.high }, ...bend(-1368, 567, 130, 13.8, -90, walk.high).slice(1), { x: -1420, y: 437, z: walk.high }, ...bend(-1420, 260, 177, 90, 171, walk.high, 0).slice(1)]
const toBridge: Corner[] = bend(-1420, 260, 177, 171, 270).slice(1)
/** From behind the crib to under it: up past the rocking horse, turning; along in front of the doll's house, over the two rows of toys
 *  that shut the lane in; round to the left, and down along the race's road. */
const pastHorse: Corner = { x: 880, y: -1358, z: 0 }, pastHouse: Corner[] = [...bend(960, -1248, 110, -90, 0, 0, walk.high, .85), ...bend(940, -752, 130, 0, 125, walk.high), { x: 734, y: -736, z: 0 }]
/** Off the long straight at the baby monitor: out towards the ball pit and back, down between the hump and the pouffe, and a hairpin
 *  to the foot of the hump. */
const roundPouffe: Corner[] = [{ x: 620, y: 1499, z: 0, round: 170 }, { x: 620, y: 1195, z: 0, round: 125 }, { x: 1150, y: 1195, z: 0, round: 170 }, { x: 1150, y: 845, z: 0, round: 170 },
  { x: 590, y: 845, z: 0, round: 130 }, { x: 590, y: -140, z: 0, round: 190 }, { x: 196, y: -140, z: 0, round: 190 }]
/** Off the sweeps and back to the long straight, past the big book. */
const toStraight: Corner[] = [{ x: -640, y: 973, z: 0, round: 170 }, { x: -640, y: 1499, z: 0, round: 170 }]

const corners: Corner[] = [
  // The long straight, towards the monitor, and off it.
  ...raced(155, 134), ...roundPouffe,
  // The hump and the crossing as the race takes them, and the first of the sweeps.
  ...raced(987, 1047), ...toStraight,
  // The rest of the straight, the hairpin and the last of the sweeps, backwards.
  ...raced(56, 0), ...raced(1154, 1113), ...overToys, ...toBridge,
  // The brick bridge, the daybed and the back of the crib, backwards.
  ...raced(698, 487), pastHorse, ...pastHouse,
  // Under the crib, the bricks in front of it, the ball pit and the bend home, backwards.
  ...raced(357, 156),
]

/** The bubbles drift from side to side of the road: this far either way of where they began, once in this many seconds, each in its
 *  own time. events.ts lays them and calls this every step. */
const drift = { far: 22, every: 3.2, inside: 34 }
type Floating = { sample: number; off: number; x: number; y: number }
export function bubbleDrift(pickups: Floating[], pose: (sample: number) => { x: number; y: number; heading: number }, half: (sample: number) => number) {
  const began = pickups.map(pickup => pickup.off)
  return (seconds: number) => pickups.forEach((pickup, i) => {
    // Never nearer the edge of the road than a car is wide: on a boardwalk that leaves it the middle.
    const { x, y, heading } = pose(pickup.sample), most = Math.max(0, half(Math.round(pickup.sample)) - drift.inside), off = Math.max(-most, Math.min(most, began[i] + drift.far * Math.sin(seconds * 2 * Math.PI / drift.every + i * 2.4)))
    Object.assign(pickup, { off, x: x - Math.sin(heading) * off, y: y + Math.cos(heading) * off })
  })
}
/** The baby's hand and the machine's bubbles turn a car the way the race goes as they carry it. Here that is backwards, so a car they
 *  have is kept facing the way this road goes, and is let go that way. */
export function carriedAlong(course: { locate(x: number, y: number, z: number): { sample: number }; pose(sample: number): { heading: number } }) {
  return (car: { x: number; y: number; z: number; heading: number; vx: number; vy: number }) => {
    const { heading } = course.pose(course.locate(car.x, car.y, car.z).sample), speed = Math.hypot(car.vx, car.vy)
    Object.assign(car, { heading, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) })
  }
}

/** How near the nearest thing on the floor that a car would run into is. */
function clear([x, y, z]: Spot3) {
  let least = Infinity
  for (const box of track.colliders) {
    if (box.z1 < z + 2 || box.z0 > z + 26) continue
    const cos = Math.cos(box.heading), sin = Math.sin(box.heading), dx = x - box.x, dy = y - box.y
    least = Math.min(least, Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY)))
  }
  return least
}

/** The race's bubble machine is not in the room for this (room-view.ts takes it out of the picture), so there is nothing there to hit. */
export const bubbleMachine = 'Bubble machine'

function bubbleRoad(): Layout {
  const points = road(corners) as Spot3[], n = points.length
  const near = (x: number, y: number, z: number) => points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < Math.hypot(points[best][0] - x, points[best][1] - y, points[best][2] - z) ? i : best, 0)
  const spans = [overToys, pastHouse].map(list => [near(list[0].x, list[0].y, list[0].z), near(list.at(-1)!.x, list.at(-1)!.y, list.at(-1)!.z)])
  const boarded = (i: number) => spans.some(([a, b]) => i >= a && i <= b)
  /** The point of the race's road that this one lies on, if it does. */
  const from = points.map(([x, y, z]) => { const i = lap.findIndex(p => Math.abs(p[2] - z) < 12 && Math.hypot(p[0] - x, p[1] - y) < 13); return i < 0 ? undefined : i })
  // A new stretch is as wide as what stands beside it leaves, less its kerb and a little.
  const edges = points.map((p, i) => boarded(i) ? walk.edge : from[i] === undefined ? Math.round(Math.max(own.least, Math.min(own.half, clear(p) - 2 * own.kerb.thick - 4))) : own.raced)
  const way = (i: number) => { const a = points[(i + n - 1) % n], b = points[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  /** A kerb where the road is new, and where the race's has tape and nothing else, whichever way it is being driven. */
  const kerbed = (i: number, side: -1 | 1) => {
    const on = from[i]
    if (on === undefined) return true
    const [qx, qy] = lap[(on + 1) % lap.length], [px, py] = lap[on], same = Math.cos(way(i) - Math.atan2(qy - py, qx - px)) > 0
    return kinds[on][(side === 1) === same ? 0 : 1] === 'T'
  }
  const things: Thing[] = [], walls: GarageCollider[] = [], { high, thick } = own.kerb
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), heading = Math.atan2(b[1] - a[1], b[0] - a[0]), tilt = -Math.atan2(b[2] - a[2], long)
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, half = Math.min(edges[i], edges[(i + 2) % n])
    if (boarded(i) && boarded((i + 2) % n)) continue
    if (a[2] < 1 && b[2] < 1) things.push({ kind: 'bed', x, y, z: z + .35, heading, tilt, size: [long + 34, half * 2, .5] })
    for (const side of [-1, 1] as const) {
      if (kerbed(i, side) && kerbed((i + 2) % n, side)) {
        const out = half + thick, kx = x - Math.sin(heading) * out * side, ky = y + Math.cos(heading) * out * side
        things.push({ kind: i % 4 ? 'kerbWhite' : 'kerbRed', x: kx, y: ky, z: z + high / 2, heading, tilt, size: [long + 2, thick * 2, high] })
        walls.push({ name: 'Edge block', x: kx, y: ky, z0: z - 2, z1: z + high, halfX: long / 2 + 1, halfY: thick, heading })
      } else things.push({ kind: 'lane', x: x - Math.sin(heading) * half * side, y: y + Math.cos(heading) * half * side, z: z + .7, heading, tilt, size: [long + 3, 5, .8] })
    }
    // An arrowhead every so often, the way the road goes.
    if (i % 12 === 6 && Math.abs(b[2] - a[2]) < 3) for (const side of [-1, 1]) things.push({ kind: 'grid', x: x - Math.sin(heading) * 11 * side - Math.cos(heading) * 8, y: y + Math.cos(heading) * 11 * side - Math.sin(heading) * 8, z: z + .75, heading: heading - side * .7, size: [34, 6, .8] })
  }
  // The boardwalks: planks, and a rail down each side that begins a little way up.
  const surfaces: GarageSurfaceGroup[] = []
  for (const [a, b] of spans) {
    const planks = points.slice(a - 1, b + 2)
    surfaces.push({ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(planks, walk.half) })
    for (let i = 0; i + 1 < planks.length; i++) {
      const p = planks[i], q = planks[i + 1], long = Math.hypot(q[0] - p[0], q[1] - p[1]), heading = Math.atan2(q[1] - p[1], q[0] - p[0]), tilt = -Math.atan2(q[2] - p[2], long), slope = Math.hypot(long, q[2] - p[2])
      const x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, z = (p[2] + q[2]) / 2
      things.push({ kind: 'plank', x, y, z: z - 3 - (i % 2) * .35, heading, tilt, size: [slope + 6, walk.half * 2, 5] })
      // A trestle under it every so often, where it is up.
      if (i % 5 === 2 && z > 30) things.push({ kind: 'plank', x, y, z: (z - 5) / 2, heading, size: [9, walk.half * 2 - 14, z - 5] })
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
  // A book or a toy that lies loose on this road is moved to its side: on the race's road it was out of the way.
  const loose = (track.loose ?? []).map(prop => {
    const reach = Math.max(prop.halfX, prop.halfY)
    let near = -1, least = Infinity
    points.forEach(([x, y, z], i) => { const far = Math.hypot(prop.x - x, prop.y - y); if (far < least && Math.abs(z - prop.z) < 30) { least = far; near = i } })
    if (near < 0 || least > edges[near] + reach) return prop
    const [x, y] = points[near], [bx, by] = points[(near + points.length - 1) % points.length], [ax, ay] = points[(near + 1) % points.length], long = Math.hypot(ax - bx, ay - by) || 1, nx = -(ay - by) / long, ny = (ax - bx) / long
    const side = (prop.x - x) * nx + (prop.y - y) * ny < 0 ? -1 : 1, out = edges[near] + reach + 14
    return { ...prop, x: x + nx * side * out, y: y + ny * side * out }
  })
  return { track: { ...track, loose, points, start: { x: sx, y: sy, z: sz, heading }, gates: [], halfWidth: own.half, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders.filter(({ name }) => !name || shownAs(name) !== bubbleMachine), ...walls] }, edges, things }
}

export const nurseryLayouts: RoomLayouts = { task: bubbleRoad }
