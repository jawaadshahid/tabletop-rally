// The Garden's task on a road of its own (../layouts.ts says what a layout is): the bee line. Its boss, the finale, keeps the race's road.
//
// It is as long a drive as the race's lap, over the whole garden, and made of the race's own pieces in another order, joined by new ones.
// The race's road is shut in by edging on both sides, so wherever this one leaves it or comes back there are boards over the edging:
//
//   the sweeps, the wrong way round > boards over their edging > the lawn by the pond, west along one lane and back east along the
//   other > boards over the ants' nest > round the lawn in front of the picnic table > boards on to the pond's own boards > the log,
//   the plank and the rope bridge > round the tree > the trampoline, the picnic table and the slide > the gravel between the vegetable
//   beds > one long run of boards over their edging and over the way down into the nest > the lawn inside the sweeps > boards back
//   on to them.
//
// On the lawn the road is a dirt track between kerbs that a car cannot cross. Honey stands where `honeyAt` says: at the far edge of the
// road, on the outside of a bend or out in a lay-by, so that whoever keeps to the quick way round misses it (honey.ts).
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { garden } from '../../garden/garden-course.ts'
import { ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

type Spot3 = [x: number, y: number, z: number]
type Spot2 = [x: number, y: number]

/** Half the road on the lawn, half the boards, and how high their rails stand. */
const half = 60, boards = 56, rail = 14
const kerbHigh = 13, kerbThick = 5
const race = garden.track.points as Spot3[]

/** The race's own road from one of its points to another, forwards or backwards, as corners. */
const along = (from: number, to: number): Corner[] => Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => { const [x, y, z] = race[from + Math.sign(to - from) * k]; return { x, y, z } })
const flat = ([x, y]: Spot2, round?: number): Corner => ({ x, y, z: 0, round })

/** Boards in a straight line from `a` towards `b`, over whatever of the room stands in between: up to clear the tallest of it, level
 *  across, and down again. `up` and `down` are how steep, and `least` the
 *  lowest it may be, for one over a cut. Only what stands between `from` and `to` units along the line counts, and
 *  `lands` is how high what it comes down on to is. */
function over(a: Spot2, b: Spot2, { up = .25, down = 0, least = 0, from = 0, to = Infinity, lands = 0 } = {}) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / long, uy = (b[1] - a[1]) / long, reach = boards
  let first = Infinity, last = -Infinity, tallest = least
  for (let t = Math.max(0, from); t <= Math.min(long, to); t += 3) {
    const x = a[0] + ux * t, y = a[1] + uy * t
    for (const solid of garden.track.colliders) {
      if (solid.z0 > 20 || solid.z1 > 70) continue
      const dx = x - solid.x, dy = y - solid.y, cos = Math.cos(solid.heading), sin = Math.sin(solid.heading)
      // The line across the boards here, against the solid's box.
      const px = dx * cos + dy * sin, py = dy * cos - dx * sin, wx = (-uy * cos + ux * sin) * reach, wy = (ux * cos + uy * sin) * reach
      let hit = false
      for (let k = -1; k <= 1 && !hit; k += .1) hit = Math.abs(px + wx * k) < solid.halfX + 2 && Math.abs(py + wy * k) < solid.halfY + 2
      if (!hit) continue
      first = Math.min(first, t)
      last = Math.max(last, t)
      tallest = Math.max(tallest, solid.z1)
    }
  }
  const deck = Math.round(tallest + 3), on = first - 6, off = last + 6, spot = (t: number, z: number, round?: number): Corner => ({ x: a[0] + ux * t, y: a[1] + uy * t, z, round })
  return { deck, foot: spot(on - deck / up, 0), on: spot(on, deck), off: spot(off, deck), end: spot(off + (deck - lands) / (down || up), lands), at: (t: number): Spot2 => [a[0] + ux * t, a[1] + uy * t], on_t: on, off_t: off }
}
type Boards = ReturnType<typeof over>
function xy([x, y]: Spot2) { return { x, y } }
/** The point of the race's road nearest a spot on the ground. */
const raceAt = ({ x, y }: { x: number; y: number }) => race.reduce((best, p, i) => p[2] < 30 && Math.hypot(p[0] - x, p[1] - y) < Math.hypot(race[best][0] - x, race[best][1] - y) ? i : best, 0)
const corners = ({ foot, on, off, end }: Boards, round: [foot?: number, end?: number] = []): Corner[] => [{ ...foot, round: round[0] }, on, off, { ...end, round: round[1] }]
const spot = ({ x, y }: Corner, round?: number): Corner => ({ x, y, z: 0, round })

/** The lay-by by the pond: where the road would have gone, and how far out it goes instead. */
export const layBys = [
  { name: 'by the pond', from: [-476, 95] as Spot2, to: [149, 42] as Spot2, out: [[-250, -25], [20, -25]] as Spot2[] },
  { name: 'by the picnic table', from: [1010, -1200] as Spot2, to: [330, -1150] as Spot2, out: [[816, -1300], [486, -1300]] as Spot2[] },
]

// ---------------------------------------------------------------- the boards
/** Off the sweeps at their north-west corner, north-west over the edging on to the lawn by the pond. */
const offSweeps = over([14, 520], [-286, 256])
/** Over the ants' nest, on its turf, from the lawn by the pond to the one in front of the picnic table. */
const overNest = { deck: 21, foot: { x: 830, y: -390, z: 0 }, on: { x: 830, y: -505, z: 21 }, off: { x: 830, y: -787, z: 21 }, end: { x: 830, y: -990, z: 0 } } as Boards
/** Off the picnic table's lawn over two rows of edging, down between the walls where the pond's own boards begin. */
const toPond = over([230, -1090], [-190, -850], { down: .3, lands: 17 })
/** Off the gravel where it turns between the vegetable beds: straight on over the edging, over the lawn behind it and over the way down
 *  into the nest, all in one run, to the lawn inside the sweeps. */
const bridge = { from: [1690, -625] as Spot2, to: [964, 200] as Spot2, edging: 420 }
const high = over(bridge.from, bridge.to, { to: bridge.edging, up: .27 }), low = over(bridge.from, bridge.to, { from: bridge.edging, to: 975, least: 24, down: .3 })
/** It comes down from the height of the edging to that of the nest's walls as soon as it is over the lawn. */
const longRun = { ...low, foot: high.foot, on: high.on, deck: high.deck, sag: [high.off, { ...low.on, ...xy(high.at(high.off_t + (high.deck - low.deck) / .16)) }] }
/** Back on to the sweeps, over the edging of their east side. */
const turn = longRun.at(longRun.off_t + low.deck / .3 + 82)
const toSweeps = over(turn, [1146 + (1146 - turn[0]) * .6, 473 + (473 - turn[1]) * .6], { up: .27, down: .34, to: Math.hypot(1146 - turn[0], 473 - turn[1]) + 50 })
export const allBoards = { offSweeps, overNest, toPond, longRun, toSweeps }

/** The road, from the sweeps' east side. */
const route: Corner[] = [
  // The sweeps the wrong way round: south, round to the west, north-west and west again.
  ...along(raceAt(toSweeps.end) - 3, raceAt(offSweeps.foot) + 2),
  ...corners(offSweeps, [110]), flat([-300, 245], 110),
  // West along the north lane, round the end, and back east along the pond, out round the lay-by.
  flat([-748, 258], 82), flat([-748, 95], 82),
  flat(layBys[0].from, 100), ...layBys[0].out.map(spot => flat(spot, 100)), flat(layBys[0].to, 100),
  flat([830, 42], 90), ...corners(overNest, [0, 90]),
  // East, round, and back west along the picnic table, out round its lay-by.
  flat([1150, -990], 95), flat([1150, -1200], 95),
  flat(layBys[1].from, 140), ...layBys[1].out.map(spot => flat(spot, 140)), flat(layBys[1].to, 140),
  ...corners(toPond, [0, 80]),
  // The race's road from the pond to the vegetable beds.
  ...along(raceAt(toPond.end) + 2, raceAt(longRun.foot) - 2),
  longRun.foot, longRun.on, ...longRun.sag, longRun.off, longRun.end, flat(turn, 85),
  ...corners(toSweeps, [0, 100]),
]

const near = (points: readonly Spot3[], [x, y]: Spot2 | Spot3) => points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(points[best][0] - x, points[best][1] - y) ? i : best, 0)
/** Which point of the race's road this is, if it is one. */
function onRace([x, y, z]: Spot3) {
  let best = -1, least = 14
  race.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y) + Math.abs(p[2] - z); if (d < least) { least = d; best = i } })
  return best
}

/** Points of the race's road that are shut: beyond where this one leaves the sweeps and the gravel, and before where it comes on to the
 *  sweeps and the pond's boards. */
const shut = [raceAt(offSweeps.foot) - 7, raceAt(longRun.foot) + 12, raceAt(toSweeps.end) + 6, raceAt(toPond.end) - 12]
/** Where the car starts: on the sweeps, going west. */
const start: Spot2 = [816, 880]
/** Where honey stands, in the order the road comes to it: a spot of the road, and how far to its left. */
const honeySpots: { at: Spot2 | Spot3; off: number }[] = [
  { at: [-480, 245], off: -48 }, { at: [600, 42], off: -48 }, { at: [750, -1300], off: 48 }, { at: [-749, -580, 16], off: 56 }, { at: [-2040, 190, 250], off: -60 },
  { at: [-2085, -1250, 600], off: -68 }, { at: [0, -1545, 338], off: -66 }, { at: [1750, -1545], off: -70 }, { at: [985, 290], off: 48 },
]

function beeLine(): Layout & { jars: { x: number; y: number; z: number; off: number }[] } {
  const { track } = garden
  const laid = road(route), n = laid.length
  // The race's own goal net is worked out by how far round its road a car is (src/garden/hazards.ts: `net`), and pushes a car in that
  // is as far out as the race's road is wide there. Here those numbers fall on the lane by the pond, between its kerbs: there is
  // nothing for it to do.
  const shift = (near(laid, [-330, 248]) - garden.hazards.net.from + n) % n
  const points = [...laid.slice(shift), ...laid.slice(0, shift)]
  const stretch = (from: number, to: number) => Array.from({ length: ((to - from + n) % n) + 1 }, (_, k) => points[(from + k) % n])
  const spans = Object.values(allBoards).map(({ foot, end }) => ({ foot: near(points, [foot.x, foot.y]), end: near(points, [end.x, end.y]) }))
  const onBoards = (i: number) => spans.some(({ foot, end }) => (((i % n) + n) % n - foot + n) % n <= (end - foot + n) % n)
  const raced = points.map(onRace), kind = (i: number) => onBoards(i) ? 'boards' : raced[((i % n) + n) % n] >= 0 ? 'race' : 'lawn'

  const things: Thing[] = [], colliders: GarageCollider[] = [], surfaces: GarageSurfaceGroup[] = []
  /** A box from one spot to another, lying along the line between them. */
  const box = (kind: Thing['kind'], a: Spot3, b: Spot3, wide: number, thick: number, lift = 0, more = 1.5) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    things.push({ kind, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2 + lift, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: -Math.atan2(b[2] - a[2], long), size: [Math.hypot(long, b[2] - a[2]) + more, wide, thick] })
  }
  const wall = (a: Spot3, b: Spot3, tall: number, thick = 3): GarageCollider => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { name: 'Edge block', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + tall, halfX: long / 2 + 1, halfY: thick, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
  }
  /** A spot `out` to the left of the road at point `i` of this stretch of it. */
  const beside = (list: readonly Spot3[], i: number, out: number, up = 0): Spot3 => {
    const a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, y, z] = list[i]
    return [x - (b[1] - a[1]) / long * out, y + (b[0] - a[0]) / long * out, z + up]
  }

  // The boards, with a rail down each side: a car that comes on to them crooked is kept on them.
  for (const { foot, end } of spans) {
    const way = stretch(foot - 1, end + 1)
    surfaces.push({ kind: 'boards', grip: 1, noRecover: false, tris: ribbon(way, boards) })
    for (let i = 0; i + 1 < way.length; i++) {
      // Every other board a hair lower: they overlap where the slope changes.
      box('plank', way[i], way[i + 1], boards * 2, 4, -2.4 - (i % 2) * .35)
      for (const side of [-1, 1]) {
        const a = beside(way, i, (boards + 3) * side), b = beside(way, i + 1, (boards + 3) * side), top = Math.max(a[2], b[2])
        // Boarded in down to the ground: nobody drives in under the boards from the side.
        colliders.push({ ...wall(a, b, rail), z0: -2 })
        box('plank', a, b, 6, rail, rail / 2)
        if (top > 2) box('plank', [a[0], a[1], 0], [b[0], b[1], 0], 4, top, top / 2)
      }
    }
  }
  // The rest of it, two points at a time.
  for (let i = 0; i < n; i += 2) {
    const here = [points[i], points[(i + 1) % n], points[(i + 2) % n]], sort = kind(i), [a, , b] = here, level = Math.abs(b[2] - a[2]) < 3
    if (sort === 'lawn' && kind(i + 2) === 'lawn') {
      // A dirt track between kerbs, red and white.
      box('bedSand', [a[0], a[1], a[2] + .35], [b[0], b[1], b[2] + .35], half * 2, .5, 0, 34)
      for (const side of [-1, 1]) {
        const out = (half + kerbThick) * side, from = beside(here, 0, out), to = beside(here, 2, out)
        box(i % 4 ? 'kerbWhite' : 'kerbRed', from, to, kerbThick * 2, kerbHigh, kerbHigh / 2, 2)
        colliders.push(wall(from, to, kerbHigh, kerbThick))
      }
    } else if (sort === 'race' && kind(i + 2) === 'race' && level && a[2] < 3 && a[2] > -3) {
      // On the race's road where it lies on the ground: a line down each edge.
      const wide = garden.edges[raced[i]] - 7
      for (const side of [-1, 1]) box('lane', beside(here, 0, wide * side, .7), beside(here, 2, wide * side, .7), 5, .8, 0, 3)
    }
    // An arrowhead every so often, the way the road goes: not in the air, and not on the trampoline.
    if (i % 12 === 6 && Math.abs(b[2] - a[2]) < 16 && !(sort === 'race' && Math.abs(points[(i + 6) % n][2] - a[2]) > 60)) {
      const way = Math.atan2(b[1] - a[1], b[0] - a[0]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, tilt = -Math.atan2(b[2] - a[2], Math.hypot(b[0] - a[0], b[1] - a[1]))
      for (const side of [-1, 1]) things.push({ kind: 'grid', x: x - Math.sin(way) * 11 * side - Math.cos(way) * 8, y: y + Math.cos(way) * 11 * side - Math.sin(way) * 8, z: z + (sort === 'boards' ? 1.2 : .9), heading: way - side * .7, tilt, size: [34, 6, .8] })
    }
  }
  // Where this road leaves the race's, or comes on to it, the rest of the race's road is shut: a kerb right across it.
  for (const i of shut) {
    const [x, y, z] = race[i], [bx, by] = race[i + 1], way = Math.atan2(by - y, bx - x), wide = garden.edges[i] + 10, pieces = Math.round(wide / 16)
    colliders.push({ name: 'Edge block', x, y, z0: z - 2, z1: z + kerbHigh + 4, halfX: kerbThick, halfY: wide, heading: way })
    for (let k = 0; k < pieces; k++) { const out = -wide + (k + .5) * 2 * wide / pieces; things.push({ kind: k % 2 ? 'kerbWhite' : 'kerbRed', x: x - Math.sin(way) * out, y: y + Math.cos(way) * out, z: z + (kerbHigh + 4) / 2, heading: way, size: [kerbThick * 2, 2 * wide / pieces + .5, kerbHigh + 4] }) }
  }
  const at = near(points, start), from = points[at], next = points[(at + 1) % n], heading = Math.atan2(next[1] - from[1], next[0] - from[0])
  things.push({ kind: 'grid', x: from[0], y: from[1], z: from[2] + .8, heading: heading + Math.PI / 2, size: [170, 9, .8] })
  const edges = points.map((_, i) => kind(i) === 'boards' ? boards - 8 : kind(i) === 'race' ? garden.edges[raced[i]] : half)
  const jars = honeySpots.map(({ at, off }) => { const [x, y, z] = points[at.length === 3 ? points.reduce((best, p, i) => Math.hypot(p[0] - at[0], p[1] - at[1]) + Math.abs(p[2] - at[2]) < Math.hypot(points[best][0] - at[0], points[best][1] - at[1]) + Math.abs(points[best][2] - at[2]) ? i : best, 0) : near(points, at)]; return { x, y, z, off } })
  return {
    track: { ...track, points, start: { x: from[0], y: from[1], z: from[2], heading }, gates: [], surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...colliders] },
    edges, things, jars,
  }
}
/** Where the honey stands on the bee line: spots of its road, and how far to the left of each. */
export const honeyAt = () => beeLine().jars

export const gardenLayouts: RoomLayouts = { task: beeLine }
