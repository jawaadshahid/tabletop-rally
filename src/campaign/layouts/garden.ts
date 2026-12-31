// The Garden's task on a road of its own (../layouts.ts says what a layout is): the bee line. Its boss, the finale, keeps the race's road.
//
// The race goes all the way round the garden, and its road is shut in by edging on both sides. What it leaves alone is the lawn in the
// middle: the grass between the pond and the flower bed, the tongue of lawn that the sweeps go round, the strip beside the vegetable beds
// and the big lawn in front of the slide and the picnic table. The ants' nest lies between them, an open cut with turf drawn over it,
// so the bee line crosses that twice on boards. It is a tour, and no stretch of it is seen twice:
//
//   north lane (west, by the flower bed) > round the end of the divider > south lane (east, past the pond) > boards over the nest
//   > the lawn in front of the picnic table and back > up beside the vegetable beds > boards over the way down into the nest
//   > up the tongue of lawn and down again > north lane.
//
// The lawn is open, so what keeps a car to the road is boards on edge: between two lanes that lie side by side, and wherever the turf
// hides a drop into the nest. Twice the road bows out and comes back ("lay-by"), with only lawn inside the bow: honey.ts stands a jar in
// each, the first and the fifth, and whoever drives straight on misses it.
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { garden } from '../../garden/garden-course.ts'
import { ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

type Spot3 = [x: number, y: number, z: number]
type Spot2 = [x: number, y: number]

/** The boards over the nest lie on its turf, which is drawn this high (art/garden/build-garden.mjs: 'Turf'). */
const deck = 21
/** Half the road on the lawn, half the boards, and how high their rails and the boards on edge stand. */
const half = 60, boards = 72, rail = 14, high = 20

/** The two lay-bys: where the road would have gone, and how far out it goes instead. A jar stands 46 either side of the road's middle and
 *  is knocked over from 42 away (honey.ts), so from the straight line it is out of reach on either side. */
export const layBys = [
  { name: 'by the pond', from: [-476, 95] as Spot2, to: [149, 42] as Spot2, out: [[-250, -25], [20, -25]] as Spot2[] },
  { name: 'by the picnic table', from: [270, -1190] as Spot2, to: [1032, -1190] as Spot2, out: [[486, -1300], [816, -1300]] as Spot2[] },
]

/** Boards over the ants' nest: up from the lawn at `foot`, level from `on` to `off`, and down to the lawn at `end`. Where the road
 *  turns at a foot (`round`), the boards begin half way round the bend. */
const bridges: { name: string; foot: Spot2; on: Spot2; off: Spot2; end: Spot2; round: [foot: number, end: number] }[] = [
  { name: 'the nest', foot: [830, -390], on: [830, -505], off: [830, -787], end: [830, -990], round: [0, 90] },
  { name: 'the way down', foot: [1400, -170], on: [1269, -71], off: [1035, 105], end: [905, 203], round: [90, 90] },
]
const over = ({ foot, on, off, end, round }: (typeof bridges)[number]): Corner[] => [{ x: foot[0], y: foot[1], z: 0, round: round[0] }, { x: on[0], y: on[1], z: deck }, { x: off[0], y: off[1], z: deck }, { x: end[0], y: end[1], z: 0, round: round[1] }]
const flat = ([x, y]: Spot2, round?: number): Corner => ({ x, y, z: 0, round })

/** The road, from where the north lane begins. */
const corners: Corner[] = [
  // West along the north lane, round the end of the divider, and back east along the south lane, out round the first lay-by.
  flat([-200, 285], 100), flat([-745, 285], 95), flat([-745, 95], 95),
  flat(layBys[0].from, 100), ...layBys[0].out.map(spot => flat(spot, 100)), flat(layBys[0].to, 100),
  // Over the nest to the big lawn, west along it, round the end of its divider and back east past the picnic table and the slide.
  flat([830, 42], 90), ...over(bridges[0]), flat([140, -990], 95), flat([140, -1190], 95),
  flat(layBys[1].from, 140), ...layBys[1].out.map(spot => flat(spot, 140)), flat(layBys[1].to, 140),
  // Up beside the vegetable beds, and over the way down into the nest.
  flat([1290, -1190], 100), flat([1290, -560], 160), flat([1400, -335], 160), ...over(bridges[1]),
  // Up the tongue of lawn, round the top of its divider, down again and into the north lane.
  flat([905, 545], 90), flat([725, 545], 90), flat([725, 188], 100), flat([-20, 188], 100),
]

/** Boards on edge, from spot to spot: between lanes, and along the nest where its turf hides the drop. */
const fences: Spot2[][] = [
  // Between the north lane and the south, and on between the bridge off the vegetable beds and the one to the big lawn.
  [[-610, 190], [-250, 190], [-100, 115], [815, 115], [954, -60]],
  // Down the middle of the tongue.
  [[815, 115], [815, 470]],
  // South of the south lane: along the pond, across the strip of lawn between the pond and the nest, along the nest, and down to the boards.
  [[-795, 48], [-720, 22], [-586, 30], [-512, 31], [-281, -83], [-262, -112], [-222, -172], [8, -168], [48, -112], [98, -64], [140, -58], [165, -28], [530, -28], [708, -70], [708, -340], [752, -392]],
  [[954, -60], [954, -340], [908, -392]],
  // The mouth of the lawn between two arms of the nest, which leads nowhere, and the far side of the nest.
  [[290, -715], [575, -715], [598, -772], [763, -772]],
  // The divider of the big lawn, and its ends: nobody drives under the picnic table.
  [[897, -772], [1090, -772], [1090, -1090], [226, -1090]],
  [[60, -985], [60, -1368], [900, -1368]],
  // Beside the vegetable beds, along the way down into the nest, as far as the second boards; and beyond them.
  [[1090, -772], [1178, -772], [1178, -165], [1226, -133]], [[1300, 2], [1312, 26], [1336, 52]],
  // Where those boards come down: along the nest on both sides of them.
  [[954, -60], [978, -26], [1022, 22]], [[1100, 150], [1118, 205]],
]

const near = (points: readonly Spot3[], [x, y]: Spot2) => points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(points[best][0] - x, points[best][1] - y) ? i : best, 0)

function beeLine(): Layout {
  const { track } = garden
  const laid = road(corners), n = laid.length
  // The race's own goal net is worked out by how far round its road a car is (src/garden/hazards.ts: `net`), and pushes a car in that
  // is as far out as the race's road is wide there. Here those numbers fall on the first boards and the fenced way on to them, where
  // that is beyond the rails: there is nothing for it to do.
  const turn = (near(laid, [830, -650]) - Math.round((garden.hazards.net.from + garden.hazards.net.to) / 2) + n) % n
  const points = [...laid.slice(turn), ...laid.slice(0, turn)]
  const stretch = (from: number, to: number) => Array.from({ length: ((to - from + n) % n) + 1 }, (_, k) => points[(from + k) % n])
  const spans = bridges.map(bridge => ({ foot: near(points, bridge.foot), end: near(points, bridge.end) }))
  const onBoards = (i: number) => spans.some(({ foot, end }) => (i - foot + n) % n <= (end - foot + n) % n)

  const things: Thing[] = [], colliders: GarageCollider[] = [], surfaces: GarageSurfaceGroup[] = []
  /** A box from one spot to another, lying along the line between them. */
  const box = (kind: Thing['kind'], a: Spot3, b: Spot3, wide: number, thick: number, lift = 0) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    things.push({ kind, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2 + lift, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: -Math.atan2(b[2] - a[2], long), size: [Math.hypot(long, b[2] - a[2]) + 1.5, wide, thick] })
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

  // The boards over the nest, with a rail down each side: a car that comes on to them crooked is kept on them.
  for (const { foot, end } of spans) {
    const way = stretch(foot - 1, end + 1)
    surfaces.push({ kind: 'boards', grip: 1, noRecover: false, tris: ribbon(way, boards) })
    for (let i = 0; i + 1 < way.length; i++) {
      // Every other board a hair lower: they overlap where the slope changes.
      box('plank', way[i], way[i + 1], boards * 2, 4, -2.4 - (i % 2) * .35)
      for (const side of [-1, 1]) {
        const a = beside(way, i, (boards + 3) * side), b = beside(way, i + 1, (boards + 3) * side), top = Math.max(a[2], b[2])
        // Boarded in down to the lawn: nobody drives in under the boards from the side, and so into the nest.
        colliders.push({ ...wall(a, b, rail), z0: -2 })
        box('plank', a, b, 6, rail, rail / 2)
        if (top > 2) box('plank', [a[0], a[1], 0], [b[0], b[1], 0], 4, top, top / 2)
      }
    }
  }
  // The boards on edge.
  for (const line of fences) for (let i = 0; i + 1 < line.length; i++) {
    const a: Spot3 = [...line[i], 0], b: Spot3 = [...line[i + 1], 0]
    colliders.push(wall(a, b, high, 4))
    box('plank', a, b, 8, high, high / 2)
  }
  // A line of tape down each edge of the road on the lawn, and one across where the car starts.
  for (let i = 0; i < n; i += 2) {
    if (onBoards(i) || onBoards((i + 2) % n)) continue
    const here = [points[i], points[(i + 1) % n], points[(i + 2) % n]]
    for (const side of [-1, 1]) box('lane', beside(here, 0, half * side, .7), beside(here, 2, half * side, .7), 5, .8)
  }
  const at = near(points, start), from = points[at], next = points[(at + 1) % n], heading = Math.atan2(next[1] - from[1], next[0] - from[0])
  things.push({ kind: 'grid', x: from[0], y: from[1], z: from[2] + .8, heading: heading + Math.PI / 2, size: [half * 2, 9, .8] })
  return {
    track: { ...track, points, start: { x: from[0], y: from[1], z: from[2], heading }, gates: [], halfWidth: half, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...colliders] },
    edges: points.map((_, i) => onBoards(i) ? boards - 8 : half), things,
  }
}
/** Where the car starts: on the north lane, with the first lay-by the first jar's place (honey.ts: `first`). */
const start: Spot2 = [-242, 285]

export const gardenLayouts: RoomLayouts = { task: beeLine }
