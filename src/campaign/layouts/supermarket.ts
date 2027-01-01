// The Supermarket's task and boss on roads of their own (../layouts.ts says what a layout is). Each goes right round the shop, on the
// floor and over what the race drives on, in another order and the other way: the shopping trip climbs a board to the pallet of drinks,
// takes the freezers' lids and the checkout's belt as the race does, comes down a board at the far end and drives the race's floor
// backwards; the trolley's chase takes the floor the race's way round, but hops over the packing shelf by that same board and comes
// back through the tills. Nothing on the floor crosses from the front of the shop to the back but the gap by the fruit and vegetables
// and what stands in the middle, so each road has the gap in it once, and one way over the middle.
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { supermarket } from '../../supermarket/supermarket-course.ts'
import { floorRoute, ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

const { track } = supermarket
type Spot3 = [x: number, y: number, z: number]
const at = (x: number, y: number, round = 0, z = 0): Corner => ({ x, y, z, round })

// ---------------------------------------------------------------- what the race has built, that these roads drive over too
/** How high the race's own road stands: the pallet of drinks and the chest freezers' lids, the checkout's belt, and the packing shelf. */
const high = { pallet: 425.1, belt: 468.7, shelf: 305.2 }
/** Along the middle of the freezers' lids and the checkout: the rail between the lids, the baker's tray, the belt, the scanner and the chute. */
const till = { y: 245.25, lids: -1062.75, tray: 245.25, belt: 436, chute: 1580.5, shelf: 2016.5 }
/** The packing shelf, and the ironing board from it down to the front of the shop. */
const shelf = { x0: 2016.5, x1: 2376.2, y0: 27.25, y1: 512.3, board: { x: 2180, top: 490.5, foot: 1308 } }
/** The pallet of drinks: its edge towards the front of the shop. */
const pallet = { y1: 512.3 }

// ---------------------------------------------------------------- boards, and how a road that is partly off the floor is drawn
/** A board from the floor up to something: where its foot is on the floor, and where its top meets what it leans on. */
type Board = { foot: [number, number]; top: Spot3 }
/** Further than the road on each side, and how high its rails stand. */
const boardSpare = 12, rail = 16
/** Which points of a road are on this board. */
const onBoard = (points: readonly Spot3[], { foot, top }: Board) => {
  const long = Math.hypot(top[0] - foot[0], top[1] - foot[1]), ux = (top[0] - foot[0]) / long, uy = (top[1] - foot[1]) / long
  return points.flatMap(([x, y], i) => { const along = (x - foot[0]) * ux + (y - foot[1]) * uy, off = Math.abs((y - foot[1]) * ux - (x - foot[0]) * uy); return along > -1 && along < long + 1 && off < 30 ? [i] : [] })
}
/** What a board is: something to drive on, a rail down each side, and what there is to see of it, with a trestle under it here and there. */
function lean(board: Board, half: number) {
  const { foot, top } = board, long = Math.hypot(top[0] - foot[0], top[1] - foot[1]), ux = (top[0] - foot[0]) / long, uy = (top[1] - foot[1]) / long, parts = Math.ceil(long / 44)
  // A little on to what it leans on, so that there is no step.
  const line: Spot3[] = Array.from({ length: parts + 2 }, (_, k) => { const t = Math.min(1 + 20 / long, k / parts); return [foot[0] + ux * long * t, foot[1] + uy * long * t, top[2] * Math.min(1, t)] })
  const wide = half + boardSpare, heading = Math.atan2(uy, ux), tilt = -Math.atan2(top[2], long), slope = Math.hypot(long, top[2])
  const surfaces: GarageSurfaceGroup[] = [{ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(line, wide) }]
  const colliders: GarageCollider[] = [-1, 1].flatMap(side => line.slice(0, -1).map((a, i): GarageCollider => {
    const b = line[i + 1], out = (wide + 3) * side
    return { name: 'Edge block', x: (a[0] + b[0]) / 2 - uy * out, y: (a[1] + b[1]) / 2 + ux * out, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + rail, halfX: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 1, halfY: 3, heading }
  }))
  const middle = { x: (foot[0] + top[0]) / 2, y: (foot[1] + top[1]) / 2, z: top[2] / 2 }
  const things: Thing[] = [{ kind: 'plank', ...middle, z: middle.z - 3, heading, tilt, size: [slope + 20, wide * 2, 5] },
    ...[-1, 1].map((side): Thing => ({ kind: 'pencil', x: middle.x - uy * (wide + 3) * side, y: middle.y + ux * (wide + 3) * side, z: middle.z + rail / 2, heading, tilt, size: [slope + 20, 6, rail] }))]
  // Trestles: two legs and a bar across, wherever it is high enough to want one.
  for (let t = .28; t < 1; t += .24) {
    const x = foot[0] + ux * long * t, y = foot[1] + uy * long * t, z = top[2] * t - 6
    if (z < 50) continue
    for (const side of [-1, 1]) things.push({ kind: 'plank', x: x - uy * (wide - 10) * side, y: y + ux * (wide - 10) * side, z: z / 2, heading, size: [12, 12, z] })
    things.push({ kind: 'plank', x, y, z: z - 6, heading, size: [12, wide * 2 - 8, 10] })
  }
  return { surfaces, colliders, things }
}
/** A rail along the edge of something that the road turns on, from one spot to another. */
function fenced(from: Spot3, to: Spot3): { collider: GarageCollider; thing: Thing } {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), heading = Math.atan2(to[1] - from[1], to[0] - from[0]), x = (from[0] + to[0]) / 2, y = (from[1] + to[1]) / 2, z = from[2]
  return { collider: { name: 'Edge block', x, y, z0: z - 2, z1: z + rail, halfX: long / 2, halfY: 3, heading }, thing: { kind: 'pencil', x, y, z: z + rail / 2, heading, size: [long, 6, rail] } }
}

/** How far round a road this spot is, 0 to 1. */
const share = (corners: readonly Corner[], [x, y]: [number, number]) => { const points = road(corners); return points.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(points[best][0] - x, points[best][1] - y) ? i : best, 0) / points.length }

/** A kerb as layouts.ts makes one: how high, and half how thick. */
const kerb = { high: 13, thick: 5 }
type Plan = { corners: Corner[]; half: number; from: number; boards: Board[]; fences?: [Spot3, Spot3][]
  /** Where nothing is laid on the road, because what it runs over there moves: the freezers' lids, and the belt. */
  bare(x: number, y: number, z: number): boolean
  /** Where the road has tape for a kerb, because something of the shop's crosses it there and would pin a car against one. */
  crossed?(x: number, y: number): boolean }
/** A road round the shop, on the floor and off it. On the floor it is a road with a kerb down each side; on a board, and on whatever of
 *  the race's it crosses, it is two lines of tape and arrows. */
function laid({ corners, half, from, boards, fences = [], bare, crossed = () => false }: Plan): Layout {
  const leant = boards.map(board => lean(board, half)), rails = fences.map(([a, b]) => fenced(a, b))
  const points = road(corners), n = points.length
  const floor = (i: number) => points[i][2] === 0 && points[(i + 2) % n][2] === 0, kerbed = (i: number) => floor(i) && !crossed(points[i][0], points[i][1])
  const again = floorRoute(track, corners, { half, from, more: [...leant.flatMap(each => each.things), ...rails.map(each => each.thing)],
    colliders: [...leant.flatMap(each => each.colliders), ...rails.map(each => each.collider)], surfaces: leant.flatMap(each => each.surfaces),
    look: { arrows: true, kerb: kerbed } })
  // The kerbs are drawn again below, in longer pieces: there are a great many of them.
  const things = again.things.filter(({ kind, x, y, z }) => kind !== 'kerbRed' && kind !== 'kerbWhite' && !((kind === 'lane' || kind === 'grid') && bare(x, y, z)))
  const way = (k: number) => Math.atan2(points[(k + 2) % n][1] - points[k][1], points[(k + 2) % n][0] - points[k][0])
  // Red and white by turns, each as long as two of the pieces that a car runs into (layouts.ts) where the road is straight.
  for (let i = 0, stripe = 0; i < n; stripe++) {
    if (!kerbed(i)) { i += 2; continue }
    const two = i + 2 < n && kerbed(i + 2) && Math.abs(way(i + 2) - way(i)) < 1e-4, a = points[i], b = points[(i + (two ? 4 : 2)) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), heading = way(i)
    for (const side of [-1, 1]) things.push({ kind: stripe % 2 ? 'kerbWhite' : 'kerbRed', x: (a[0] + b[0]) / 2 - Math.sin(heading) * (half + kerb.thick) * side, y: (a[1] + b[1]) / 2 + Math.cos(heading) * (half + kerb.thick) * side, z: kerb.high / 2, heading, size: [long + 2, kerb.thick * 2, kerb.high] })
    i += two ? 4 : 2
  }
  // The road's bed, on the floor only: one length of it for each straight, and a piece at a time round the bends.
  for (let i = 0; i < n;) {
    if (!floor(i)) { i += 2; continue }
    const a = points[i]
    let j = i + 2
    while (j < n && floor(j) && Math.abs(way(j) - way(i)) < 1e-4) j += 2
    const b = points[j % n], long = Math.hypot(b[0] - a[0], b[1] - a[1])
    things.push({ kind: 'bed', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: .35, heading: way(i), size: [long + 34, half * 2, .5] })
    i = j
  }
  return { track: again.track, edges: again.edges, things }
}
/** Where the shop's loose trolley rolls up and down the front, and where the oranges roll off the rack across the gap. */
const { trolley, oranges } = supermarket.hazards
const loose = (x: number, y: number) => Math.abs(x - trolley.x) < trolley.halfWide + 90 && y > trolley.y0 - trolley.halfLong - 60
const rolling = (x: number, y: number) => x > oranges.x0 - 60 && x < oranges.x1 + 60 && y > oranges.lanes[0] - 70 && y < oranges.lanes.at(-1)! + 70
/** Over the lids, the tray, the belt and the scanner. */
const overTills = (x: number, y: number, z: number) => z > 400 && x > till.lids - 10 && x < till.chute + 10 && Math.abs(y - till.y) < 240

// ---------------------------------------------------------------- the two boards
/** From the far end of the shop, by the bread, up on to the packing shelf between the carrier bags and the roll of them. */
const farBoard: Board = { foot: [2215.5, -800], top: [2215.5, shelf.y0, high.shelf] }
/** From the front of the shop up on to the pallet of drinks. */
const palletBoard: Board = { foot: [-1300, 1480], top: [-1300, pallet.y1, high.pallet] }

// ---------------------------------------------------------------- the shopping list: right round the shop, the other way from the race
/** Half the road. The list lies up to 54 either side of its middle (events.ts). */
const aisle = 72
/** In at the door and along the front wall, across the way of the shop's loose trolley, round and back across it, up the board to the pallet of drinks, across the chest
 *  freezers by the rail between their lids, over the baker's tray and along the checkout's belt, past the scanner, down the chute to
 *  the packing shelf, off it down the far board to the bread, back along the dairy cabinet and the freezers, and home down past the
 *  fruit and vegetables. One lane all the way: where two stretches of it lie side by side, at the front, each has its own kerbs. */
const shoppingTrip: Corner[] = [
  // Along the front wall from the door, round short of the ironing board, and back.
  at(-1932, 1820, 150), at(1500, 1820, 100), at(1500, 1610, 100), at(palletBoard.foot[0], 1610, 130),
  // Up the board, and round on the pallet.
  at(...palletBoard.foot), at(palletBoard.top[0], palletBoard.top[1], 0, high.pallet), at(palletBoard.top[0], till.y, 150, high.pallet),
  // The lids, the tray, the belt and the scanner, and the chute.
  at(till.lids, till.y, 0, high.pallet), at(till.tray, till.y, 0, high.pallet), at(till.belt, till.y, 0, high.belt), at(till.chute, till.y, 0, high.belt), at(till.shelf, till.y, 0, high.shelf),
  // Round on the packing shelf and down the far board.
  at(farBoard.top[0], till.y, 150, high.shelf), at(farBoard.top[0], farBoard.top[1], 0, high.shelf), at(...farBoard.foot),
  // Back along the dairy cabinet: the shelves' side of the jam, the cabinet's side of the wet floor sign, and a swing out and back along the freezers.
  at(2215.5, -1175, 170), at(1270, -1175, 420), at(960, -1275, 420), at(-380, -1275, 420), at(-700, -1180, 420), at(-1180, -1180, 420), at(-1500, -1275, 420),
  // Down past the fruit and vegetables.
  at(-1932, -1275, 170),
]
const tripFrom = share(shoppingTrip, [-1640, 1820])
/** The line is a little ahead of where the car stands (garage-physics.ts), and events.ts counts from the line. */
const lineFrom = share(shoppingTrip, [-1640 + .25 * track.unitsPerMetre, 1820])
/** The list (shopping.ts), in order: where on the road each thing lies, as a share of the way round from the start, and how far to a driver's
 *  left of the middle. Each is where the shop keeps it; those on the freezers' lids and the checkout's belt lie in the middle. */
export const shoppingSpots = ([
  // By the door, a lollipop; along the front wall, a toilet roll; on the way back, cereal.
  [-600, 1820, 54], [800, 1820, -54], [500, 1610, 54],
  // A bottle of pop on the pallet of drinks, an ice lolly on the chest freezers, and a loaf off the baker's tray, on the belt.
  [-1300, 440, 54], [-400, till.y, 0], [560, till.y, 0],
  // Beans by the pyramid of tins, eggs and milk along the dairy cabinet, a pizza from the freezers.
  [2215.5, -930, -54], [1500, -1175, 54], [250, -1275, -54], [-940, -1180, 54],
  // A carrot and bananas, past the fruit and vegetables.
  [-1932, -300, -54], [-1932, 1250, 54],
] as const).map(([x, y, off]) => ({ along: (share(shoppingTrip, [x, y]) - lineFrom + 1) % 1, off }))
function shoppingList(): Layout {
  const { x1, y0, y1 } = shelf, z = high.shelf
  return laid({ corners: shoppingTrip, half: aisle, from: tripFrom, boards: [palletBoard, farBoard], bare: overTills, crossed: (x, y) => loose(x, y) || rolling(x, y),
    // Round the packing shelf where the road turns on it: across the top of the ironing board, and down the wall's side.
    fences: [[[shelf.x0 + 20, y1 - 6, z], [x1 - 4, y1 - 6, z]], [[x1 - 4, y1 - 6, z], [x1 - 4, y0 + 6, z]]] })
}

// ---------------------------------------------------------------- the runaway trolley: all four sides of the shop, and through the tills
/** Half the road: wide, for tins to land on and be driven round. */
const front = 72
/** It starts beside the trolley park, with the trolley coming out of it behind. Along the front to the door and up past the fruit and
 *  vegetables; the freezers and the dairy cabinet, the longest straight in the shop, with a swerve round the jam; round at the bread and
 *  up the far board on to the packing shelf; straight over it and down the ironing board; along the front wall as far as the loose
 *  trolley's way, back up the middle of the floor, round by the flowers, along the tills past the sweets, and down beside the trolley
 *  park, where it ends. */
const chase: Corner[] = [
  at(-228, 1700, 120), at(-1926, 1700, 170), at(-1926, -1275, 170), at(940, -1275, 420), at(1240, -1175, 420), at(2215.5, -1175, 160),
  // Up the far board, straight over the packing shelf past the carrier bags, and down the ironing board.
  at(...farBoard.foot), at(farBoard.top[0], farBoard.top[1], 0, high.shelf), at(farBoard.top[0], 250, 0, high.shelf), at(shelf.board.x, shelf.board.top, 0, high.shelf), at(shelf.board.x, shelf.board.foot),
  // Along the front wall, back up the middle of the floor, and along the tills.
  at(shelf.board.x, 1720, 150), at(400, 1720, 150), at(400, 1330, 150), at(1880, 1330, 150), at(1880, 741, 140), at(520, 741, 300), at(150, 580, 300), at(-228, 580, 115),
]
/** Where it starts and where it ends, as shares of the way round from the first corner: both beside the trolley park. */
export const trolleyRun = { from: share(chase, [-228, 1440]), to: share(chase, [-228, 1060]) }
function trolleyChase(): Layout {
  const run = laid({ corners: chase, half: front, from: trolleyRun.from, boards: [farBoard], bare: () => false, crossed: rolling })
  // A line across the road where it ends, as there is one where it starts.
  const { points } = run.track, n = points.length, end = Math.round(trolleyRun.to * n) % n, here = points[end], next = points[(end + 1) % n]
  run.things.push({ kind: 'grid', x: here[0], y: here[1], z: here[2] + .8, heading: Math.atan2(next[1] - here[1], next[0] - here[0]) + Math.PI / 2, size: [front * 2, 9, .8] })
  return run
}

export const supermarketLayouts: RoomLayouts = { task: shoppingList, boss: trolleyChase }
