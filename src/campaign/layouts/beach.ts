// The Beach's task and boss on roads of their own (../layouts.ts says what a layout is). The race keeps its lap: along the dune, down the
// groyne, through the sandcastle and over the rocks. Nothing here is built: both roads lie on the sand as it is, and go into the sandcastle
// by the ways it already has.
import { beach } from '../../beach/beach-course.ts'
import { garageWorld } from '../../garage/garage-physics.ts'
import type { GarageWorld } from '../../garage/garage-physics.ts'
import { road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

const { track } = beach
let world: GarageWorld | undefined
/** How high the beach is here: the sand, the sandcastle's mound, its drawbridge and the slate out of it. */
const ground = (x: number, y: number) => (world ??= garageWorld(track)).support(x, y, 300, 1000)?.height ?? 0
type Turn = [x: number, y: number, round?: number]

/** A road over the beach through these turns and back to the first, at whatever height the beach is there, with a line of tape down each
 *  edge and one across where the car starts. `half` is half its width at a place; `from` is which of its points the car starts on. */
function over(turns: readonly Turn[], half: (x: number, y: number) => number, from = 0): Layout {
  const points = road(turns.map(([x, y, round]): Corner => ({ x, y, z: 0, round }))).map(([x, y]): [number, number, number] => [x, y, Math.round(ground(x, y) * 100) / 100])
  const n = points.length, edges = points.map(([x, y]) => half(x, y)), start = points[from], next = points[(from + 1) % n], heading = Math.atan2(next[1] - start[1], next[0] - start[0])
  const things: Thing[] = []
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]), wide = (edges[i] + edges[(i + 2) % n]) / 2
    for (const side of [-1, 1]) things.push({ kind: 'lane', x: (a[0] + b[0]) / 2 - Math.sin(way) * wide * side, y: (a[1] + b[1]) / 2 + Math.cos(way) * wide * side, z: (a[2] + b[2]) / 2 + .7, heading: way, tilt: -Math.atan2(b[2] - a[2], long), size: [long + 3, 5, .8] })
  }
  things.push({ kind: 'grid', x: start[0], y: start[1], z: start[2] + .8, heading: heading + Math.PI / 2, size: [edges[from] * 2, 9, .8] })
  return { track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading }, gates: [], halfWidth: 70 }, edges, things }
}

// ---------------------------------------------------------------- the shell trail: along the water's edge and up through what the family left
/** In and out of the sea's reach along the wet sand, where the razor clams are; up the beach past the fishing net; between the dug hole and
 *  the flip-flops, and round three sides of the bucket and its sand pies; back along the dry sand and round the cool box; and down to the
 *  water again past the far end of the driftwood log, by the groyne. It is on the level all the way. The race goes nowhere near most of
 *  it, and crosses the rest. It starts on a straight, at the first turn here. */
const trail: Turn[] = [
  [-1690.7, 1083.7], [-1480, 1150, 200], [-1180, 880, 190], [-800, 1150, 190], [-420, 900, 190], [-40, 1150, 190], [340, 900, 190], [700, 1150, 190],
  [1010, 1000, 170], [1010, 330, 200], [790, -260, 200], [770, -560, 110], [520, -690, 110], [335, -800, 110], [335, -1095, 120],
  [-285, -1095, 130], [-285, -330, 170], [-800, -330, 200], [-1130, -800, 200], [-1180, -1040, 120], [-1620, -1040, 150], [-1720, -700, 200], [-1930, -270, 200], [-2180, -60, 150], [-2180, 330, 170], [-1870, 760, 200], [-1830, 1040, 150],
]
const shellTrail = () => over(trail, () => 62)

// ---------------------------------------------------------------- the tide: between the sea and the sandcastle
/** Out of the sandcastle down its slate, up the beach to the foot of the rocks, down to where the waves run out and back along there
 *  and round the moat, and up to the drawbridge: into the castle, and round the far side of the keep from the race. The castle's mound is
 *  the high ground, and the road goes through it; the slab up on to the rocks is a short way off it at the other end. The tide puts a
 *  mound every so far along a road from its first point (`called` in ../rules.ts), and a car coming out of the castle while the wave is
 *  in needs one before it is down: so the first turn is on the foot of the slate. The road keeps above where the sea's own waves are
 *  deep, or they carry a car off the mound it has stopped on. It starts with a mound just ahead, and comes to the castle about when the first wave does. */
const castle = { x: beach.plan.castle.x, y: beach.plan.castle.y, moat: beach.plan.castle.moat }
const loop: Turn[] = [
  [-222, 300], [-40, 300, 170], [850, 208, 200], [1040, 208, 210], [1040, 700, 220], [-140, 700, 300], [-480, 850, 300], [-1650, 850, 220], [-1650, 300, 180],
  [-1320, 300], [-1000, 300], [-886, 300, 70], [-841, 415, 120], [-708, 492, 140], [-575, 415, 120], [-530, 300, 70],
]
/** Narrow over the drawbridge, inside the walls and down the slate. */
const tideLoop = () => over(loop, (x, y) => Math.hypot(x - castle.x, y - castle.y) < castle.moat + 40 ? 56 : 70, 84)

export const beachLayouts: RoomLayouts = { task: shellTrail, boss: tideLoop }
