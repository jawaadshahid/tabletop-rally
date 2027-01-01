// The Kitchen's task and boss on roads of their own (../layouts.ts says what a layout is). Both are built out of the race's own road:
// its worktops, the table and its leaf, the ironing board and the floor, taken another way and joined by boards and by new road on the floor.
// The egg goes from the egg box to the frying pan, and dinner is served the whole way round the room against the way the race goes.
// Nothing is modelled: boards, pencils for rails, kerbs, and road painted on the floor.
import type { GarageCollider, GarageSurfaceGroup } from '../../garage/garage-physics.ts'
import { burnerAt } from '../../kitchen/hazards.ts'
import { kitchen } from '../../kitchen/kitchen-course.ts'
import { ribbon } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

type Spot3 = [x: number, y: number, z: number]
const { track } = kitchen, race = track.points as Spot3[], lap = race.length, gap = 21.8
/** Is this place on the race's shortcut, or within `more` units of its edge: the cheese, the toaster, and the forks down to the trolley? */
export function isShortcut(x: number, y: number, more = 0) {
  // Its first and last legs are bare worktop, before the cheese and after the forks.
  const { path, half } = kitchen.shortcut, { toaster } = kitchen.hazards, up = path.slice(1, -1)
  return Math.abs(x - toaster.x) < toaster.halfX + more && Math.abs(y - toaster.y) < toaster.halfY + more || up.slice(1).some(([bx, by], i) => {
    const [ax, ay] = up[i], dx = bx - ax, dy = by - ay, q = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(ax + q * dx - x, ay + q * dy - y) < half + more
  })
}
/** The room that both roads are laid in: the race's, without its shortcut. There is nothing of it left to drive on or to run into, and
 *  nothing is drawn of it (../no-shortcut.ts). */
const room = { ...track, colliders: track.colliders.filter(({ name }) => name !== 'Cheese' && name !== 'Toaster'),
  surfaces: track.surfaces.map(group => ({ ...group, tris: group.tris.filter((_, i, all) => { const k = i - i % 9; return ![0, 3, 6].every(c => all[k + c + 2] >= kitchen.shortcut.path[0][2] - .1 && isShortcut(all[k + c], all[k + c + 1], 10)) }) })) }
const wrapped = (i: number) => ((i % lap) + lap) % lap

/** The race's own road from one of its points to another: with `to` before `from` it is driven against the way the race goes. */
const along = (from: number, to: number): Spot3[] => Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => race[wrapped(from + Math.sign(to - from) * k)])
/** How wide the race's road is there, either side of its middle. */
const wide = (from: number, to: number) => Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => kitchen.edges[wrapped(from + Math.sign(to - from) * k)])

/** A new stretch of road from the first of these corners to the last, cut round at the ones between. Its height runs evenly from each to the next. */
function link(corners: readonly Corner[]): Spot3[] {
  const fine: Spot3[] = [], leg = (a: Corner, b: Corner) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / l, y: (b.y - a.y) / l, l } }
  corners.forEach((b, i) => {
    if (!i || i === corners.length - 1) return void fine.push([b.x, b.y, b.z])
    const a = corners[i - 1], c = corners[i + 1], into = leg(a, b), out = leg(b, c)
    const turn = Math.atan2(into.x * out.y - into.y * out.x, into.x * out.x + into.y * out.y), half = Math.tan(Math.abs(turn) / 2)
    const back = Math.min((b.round ?? 0) * half, into.l / (i === 1 ? 1 : 2), out.l / (i === corners.length - 2 ? 1 : 2))
    if (back < 1) return void fine.push([b.x, b.y, b.z])
    const r = back / half, side = Math.sign(turn), from = { x: b.x - into.x * back, y: b.y - into.y * back }, centre = { x: from.x - into.y * side * r, y: from.y + into.x * side * r }
    const steps = Math.max(2, Math.ceil(Math.abs(turn) * r / 12))
    for (let k = 0; k <= steps; k++) {
      const angle = turn * k / steps, dx = from.x - centre.x, dy = from.y - centre.y, part = k / steps
      const z = part < .5 ? b.z + (a.z - b.z) * back * (1 - 2 * part) / into.l : b.z + (c.z - b.z) * back * (2 * part - 1) / out.l
      fine.push([centre.x + dx * Math.cos(angle) - dy * Math.sin(angle), centre.y + dx * Math.sin(angle) + dy * Math.cos(angle), z])
    }
  })
  return fine
}

/** A road through these stretches one after another, as points `gap` apart, and how wide it is at each. `closed` comes back to its first point. */
function laid(parts: { points: Spot3[]; half: number | number[] }[], closed: boolean) {
  const line: (Spot3 & { half?: number })[] = []
  for (const { points, half } of parts) points.forEach((p, i) => {
    const last = line.at(-1)
    if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 4) return
    line.push(Object.assign([...p] as Spot3, { half: typeof half === 'number' ? half : half[Math.min(i, half.length - 1)] }))
  })
  if (closed) line.push(line[0])
  const lengths = line.slice(1).map((q, i) => Math.hypot(q[0] - line[i][0], q[1] - line[i][1])), total = lengths.reduce((a, b) => a + b, 0), count = Math.round(total / gap)
  const points: Spot3[] = [], edges: number[] = []
  for (let i = 0, run = 0; i < lengths.length; i++) {
    const a = line[i], b = line[i + 1]
    while (run <= lengths[i] && points.length < count + (closed ? 0 : 1)) {
      const t = lengths[i] ? run / lengths[i] : 0
      points.push([0, 1, 2].map(k => Math.round((a[k] + (b[k] - a[k]) * t) * 100) / 100) as Spot3)
      edges.push(Math.round((a.half! + (b.half! - a.half!) * t) * 10) / 10)
      run += total / count
    }
    run -= lengths[i]
  }
  return { points, edges }
}

// ---------------------------------------------------------------- boards
/** A board to drive up: from the middle of one end to the middle of the other, `half` wide either side, with `rail` this high down each side
 *  from `clear` along it. `ends` are its four corners where they are not square to it: near left, near right, far right, far left. */
type Board = { from: Spot3; to: Spot3; half: number; rail?: number; clear?: number; ends?: [Spot3, Spot3, Spot3, Spot3]
  /** What it stands on, where a car could otherwise drive in under it from the side: it is solid down to there, as the race's own ramps are. */ under?: number }
const boardLong = ({ from, to }: Board) => Math.hypot(to[0] - from[0], to[1] - from[1])
/** How high the board is under this place, if it is under it. */
function boardAt(board: Board, x: number, y: number) {
  const { from, to, half } = board, long = boardLong(board), ux = (to[0] - from[0]) / long, uy = (to[1] - from[1]) / long, s = (x - from[0]) * ux + (y - from[1]) * uy
  return s < 0 || s > long || Math.abs((y - from[1]) * ux - (x - from[0]) * uy) > half ? undefined : from[2] + (to[2] - from[2]) * s / long
}
/** Puts a road's points on the boards it goes over. */
const onBoards = (points: Spot3[], boards: Board[]) => points.map(([x, y, z]): Spot3 => [x, y, Math.round(Math.max(z, ...boards.map(board => boardAt(board, x, y) ?? -Infinity)) * 100) / 100])
function boardSurface(board: Board): GarageSurfaceGroup {
  const [a, b, c, d] = board.ends ?? (() => {
    const { from, to, half } = board, long = boardLong(board), nx = -(to[1] - from[1]) / long * half, ny = (to[0] - from[0]) / long * half
    return [[from[0] + nx, from[1] + ny, from[2]], [from[0] - nx, from[1] - ny, from[2]], [to[0] - nx, to[1] - ny, to[2]], [to[0] + nx, to[1] + ny, to[2]]] as Spot3[]
  })()
  return { kind: 'ramp', grip: 1, noRecover: true, tris: [...a, ...b, ...c, ...a, ...c, ...d].map(v => Math.round(v * 100) / 100) }
}
/** What is seen of a board, and its rails: a car that comes on to it crooked is kept on it. */
function boardThings(board: Board, parts = 1): { things: Thing[]; rails: GarageCollider[] } {
  const { from, to, half, rail = 0, clear = 0, under } = board, long = boardLong(board), heading = Math.atan2(to[1] - from[1], to[0] - from[0]), rise = to[2] - from[2], tilt = -Math.atan2(rise, long)
  const at = (s: number, off = 0): Spot3 => [from[0] + (to[0] - from[0]) * s / long - Math.sin(heading) * off, from[1] + (to[1] - from[1]) * s / long + Math.cos(heading) * off, from[2] + rise * s / long]
  const [x, y, z] = at(long / 2), things: Thing[] = [{ kind: 'plank', x, y, z: z - 3.2, heading, tilt, size: [Math.hypot(long, rise) + 2, half * 2, 5] }], rails: GarageCollider[] = []
  if (rail) for (const side of [-1, 1]) for (let k = 0; k < parts; k++) {
    const s0 = clear + (long - clear) * k / parts, s1 = clear + (long - clear) * (k + 1) / parts, [mx, my, mz] = at((s0 + s1) / 2, (half + 3) * side), low = at(s0)[2], high = at(s1)[2]
    things.push({ kind: 'pencil', x: mx, y: my, z: mz + rail / 2, heading, tilt, size: [Math.hypot(s1 - s0, high - low) + 1, 6, rail] })
    rails.push({ name: 'Edge block', x: mx, y: my, z0: Math.min(low, high) - 2, z1: Math.max(low, high) + rail, halfX: (s1 - s0) / 2 + 1, halfY: 3, heading })
  }
  // Blocks under it, each well short of the board at its lower end: a car on the board has its nose over the next one.
  if (under !== undefined) for (let s = 0, step = 16; s < long; s += step) {
    const [mx, my] = at(Math.min(long, s + step / 2)), top = Math.min(at(s)[2], at(Math.min(long, s + step))[2]) - 13
    if (top > under + 3) rails.push({ name: 'Edge block', x: mx, y: my, z0: under, z1: top, halfX: step / 2, halfY: half, heading })
  }
  return { things, rails }
}

// ---------------------------------------------------------------- painting a road
type Paint = { /** Is the road here painted on: a dark bed, as on a floor? */ bed?: (i: number) => boolean; /** Has it a kerb on this side here, that a car cannot cross? */ kerb?: (i: number, side: -1 | 1) => boolean; /** Lines down its edges here? */ lines?: (i: number) => boolean }
const kerbHigh = 13, kerbThick = 5
/** A road as it is seen, from its point `from` to its point `to`: a bed where it is on the floor, a line or a kerb down each edge, and arrows the way it goes. */
function paint(points: Spot3[], edges: number[], from: number, to: number, { bed = () => false, kerb = () => false, lines = () => true }: Paint = {}) {
  const n = points.length, things: Thing[] = [], walls: GarageCollider[] = []
  for (let i = from; i + 2 <= to; i += 2) {
    const a = points[i % n], b = points[(i + 2) % n], half = (edges[i % n] + edges[(i + 2) % n]) / 2, long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]), tilt = -Math.atan2(b[2] - a[2], long)
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, level = Math.abs(b[2] - a[2]) < 3
    if (bed(i)) things.push({ kind: 'bed', x, y, z: z + .35, heading: way, tilt, size: [long + 34, half * 2, .5] })
    for (const side of [-1, 1] as const) {
      const ex = x - Math.sin(way) * half * side, ey = y + Math.cos(way) * half * side
      if (kerb(i, side)) {
        const out = half + kerbThick, kx = x - Math.sin(way) * out * side, ky = y + Math.cos(way) * out * side
        things.push({ kind: (i - from) % 4 ? 'kerbWhite' : 'kerbRed', x: kx, y: ky, z: z + kerbHigh / 2, heading: way, tilt, size: [long + 2, kerbThick * 2, kerbHigh] })
        walls.push({ name: 'Edge block', x: kx, y: ky, z0: z - 2, z1: z + kerbHigh, halfX: long / 2 + 1, halfY: kerbThick, heading: way })
      } else if (lines(i)) things.push({ kind: 'lane', x: ex, y: ey, z: z + .9, heading: way, tilt, size: [long + 3, 5, .8] })
    }
    // An arrowhead every so often, the way the road goes.
    if ((i - from) % 12 === 6 && level) for (const side of [-1, 1]) things.push({ kind: 'grid', x: x - Math.sin(way) * 11 * side - Math.cos(way) * 8, y: y + Math.cos(way) * 11 * side - Math.sin(way) * 8, z: z + 1, heading: way - side * .7, size: [34, 6, .8] })
  }
  return { things, walls }
}
/** A line across the road at one of its points. */
const lineAcross = (points: Spot3[], edges: number[], i: number): Thing => {
  const n = points.length, a = points[(i + n - 1) % n], b = points[(i + 1) % n], [x, y, z] = points[i % n]
  return { kind: 'grid', x, y, z: z + 1.1, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, size: [edges[i % n] * 2, 9, .8] }
}
const heading = (points: Spot3[], i: number) => Math.atan2(points[i + 1][1] - points[i][1], points[i + 1][0] - points[i][0])

// ---------------------------------------------------------------- the boards both roads go up, against the way the race comes down
/** Up the ironing board the race comes down. Its top is a step below the dishwasher's rack: a board over the upper half of it, cut to the rack's edge. */
const toRack: Board = { from: [1115.6, 873.2, 120.8], to: [1466, 588.5, 328.2], half: 95,
  ends: [[1175, 947.4, 120.8], [1056.2, 799, 120.8], [1466, 467, 328.2], [1466, 710, 328.2]] }
/** From the rack up to the worktop, over the cutlery basket, to where the race's own slope of plates starts down. */
const toWorktop: Board = { from: [1476, 545, 327.6], to: [1740, 545, 443], half: 100, rail: 12, clear: 60, under: 327 }
/** Over the serving board from behind: the race jumps off its high end, which is a wall from this side. */
const overBoard: Board = { from: [1640, -1171.75, 490.7], to: [1449, -1171.75, 542.4], half: 100, under: 490.5 }
const climb = [toRack, toWorktop, overBoard]

// ---------------------------------------------------------------- special delivery: from the egg box to the frying pan
/** The board from the table to the worktop at the back, over the floor that the race crosses: one car wide and a little more, with pencils
 *  for rails once it is clear of the table. It leaves the table beyond the end of the rolling pin's run. */
export const eggPlank: Board = { from: [-1077.8, -158, 404], to: [-800, -1030, 491], half: 46, rail: 16, clear: 150 }
/** The new road on the floor: off the front of the room and three times across the open floor in front of the dishwasher, each time back on
 *  itself; up the room under the open drawer, between the table's leg and its leaf; and along the far side of the leaf to the race's road, a
 *  bend before the leaf's foot. One car wide and a half, with kerbs. */
export const eggFloor = { half: 60, corners: [[470, 1088, 110], [470, 860, 110], [170, 860, 110], [170, 640, 110], [960, 640, 110], [960, 420, 110], [-90, 420, 110], [-90, -270, 110], [950, -270, 160], [1200, -490, 160]] as [number, number, number][] }
/** Humps in that road, each two short boards from kerb to kerb: up one and down the other. A car that lifts off for it rides over. One that
 *  does not is thrown up by it and comes down with a bump. */
export const eggHumps = { long: 80, high: 30, at: [[450, 640], [460, -270]] as [number, number][] }
const humps: Board[] = eggHumps.at.flatMap(([x, y]): Board[] => [{ from: [x - eggHumps.long, y, 0], to: [x, y, eggHumps.high], half: eggFloor.half }, { from: [x, y, eggHumps.high], to: [x + eggHumps.long, y, 0], half: eggFloor.half }])
/** Where the egg goes. It is loaded beside the egg box, at the front of the room on the left, and is driven round the box and along the front
 *  of the room against the way the race comes; round the new road on the floor; up the table's leaf and through the drawer as the race does;
 *  across the table through the flour, past the rolling pin; off the back of the table over the board; and the length of the worktop to the
 *  hob, between the burners, to the frying pan. */
function eggRun(): Layout & { /** The point of the road beside the frying pan, where it ends. */ ends: number; /** Its points on the board, and on the new road on the floor. */ plank: [number, number]; fresh: [number, number]; /** Its points at the tops of the humps. */ humps: number[] } {
  const first = race[301], foot = race[683], off = race[848], on = race[16], turn = { x: -1090, y: off[1], z: off[2], round: 75 }
  const floor = link([{ x: first[0], y: first[1], z: 0 }, ...eggFloor.corners.map(([x, y, round]) => ({ x, y, z: 0, round })), { x: foot[0], y: foot[1], z: 0 }])
  const [bx, by, bz] = eggPlank.to, long = Math.hypot(bx - turn.x, by - turn.y), reach = (on[1] - by) / ((by - turn.y) / long)
  const across = link([{ x: off[0], y: off[1], z: off[2] }, turn, { x: bx, y: by, z: bz }, { x: bx + (bx - turn.x) / long * reach, y: on[1], z: on[2], round: 150 }, { x: on[0], y: on[1], z: on[2] }])
  const parts = [{ points: along(440, 301), half: wide(440, 301) }, { points: floor, half: eggFloor.half }, { points: along(683, 848), half: wide(683, 848) }, { points: across, half: eggPlank.half + 20 }, { points: along(16, 100), half: wide(16, 100) }]
  const drive = laid(parts, false), there = onBoards(drive.points, [eggPlank, ...humps]), ends = there.length - 1
  // The road is a ring to the race that runs on it (garage-physics.ts). This one ends, so the rest of the ring is the same road back, far
  // above the room where no car is ever taken for being on it.
  const points = [...there, ...there.slice(1, -1).reverse().map(([x, y, z]): Spot3 => [x, y, z + 3000])], edges = [...drive.edges, ...drive.edges.slice(1, -1).reverse()]
  const count = (k: number) => Math.round(parts.slice(0, k).reduce((sum, { points }) => sum + points.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - points[i][0], q[1] - points[i][1]), 0), 0) / gap)
  const own = [count(1), count(2)], over = there.map((p, i) => boardAt(eggPlank, p[0], p[1]) === undefined ? -1 : i).filter(i => i >= 0), plank = [over[0], over.at(-1)!] as [number, number]
  const isFloor = (i: number) => there[i][2] < 1 && there[Math.min(ends, i + 2)][2] < 1, isNew = (i: number) => i >= own[0] - 1 && i < own[1]
  // Kerbs down both sides of the new road.
  const road = paint(there, edges, 0, ends, { bed: isFloor, kerb: i => isNew(i) && isFloor(i), lines: i => i < plank[0] - 2 || i > plank[1] })
  const board = boardThings(eggPlank, 8), bumps = humps.flatMap(hump => boardThings(hump).things)
  return {
    track: { ...track, points, start: { x: there[0][0], y: there[0][1], z: there[0][2], heading: heading(there, 0) }, gates: [], halfWidth: 60,
      surfaces: [...room.surfaces, ...[eggPlank, ...humps].map(boardSurface)], colliders: [...room.colliders, ...road.walls, ...board.rails] },
    edges, things: [...road.things, ...board.things, ...bumps, lineAcross(there, edges, 0), lineAcross(there, edges, ends), lineAcross(there, edges, ends - 1)], ends, plank, fresh: [own[0], own[1]],
    humps: eggHumps.at.map(([x, y]) => there.reduce((best, p, i) => p[2] < 400 && Math.hypot(p[0] - x, p[1] - y) < Math.hypot(there[best][0] - x, there[best][1] - y) ? i : best, own[0])),
  }
}

// ---------------------------------------------------------------- dinner rush: the race's lap, the other way round
/** How much of that lap dinner is served for: it sets off from the end of the hob and is over at the far side of the sink, so nobody has to
 *  come at the burners from behind, where they light in the wrong order to be driven through. */
export const dinnerLap = .92
/** The whole of the race's road, driven against the way the race goes: from the hob back along the worktop, over the trolley and up the cheese
 *  into the fridge, down the bread board, across the table and down its leaf, round the floor, up the ironing board and the dishwasher, and
 *  back along the worktop past the sink. Three boards make the three places that the race drops down passable from below. Only the last
 *  of them is past where dinner ends: the road goes on round to its start, as a road does, and is not marked there. */
function dinnerRound(): Layout & { /** The point of the road at which dinner is over. */ ends: number } {
  const first = 60, drive = laid([{ points: along(first + lap, first + 1), half: wide(first + lap, first + 1) }], true), points = onBoards(drive.points, climb), { edges } = drive, n = points.length, ends = Math.round(dinnerLap * n)
  const road = paint(points, edges, 0, ends, { bed: i => points[i][2] < 1 && points[(i + 2) % n][2] < 1 }), boards = climb.map(board => boardThings(board, 3))
  return {
    track: { ...track, points, start: { x: points[0][0], y: points[0][1], z: points[0][2], heading: heading(points, 0) }, gates: [], surfaces: [...room.surfaces, ...climb.map(boardSurface)], colliders: [...room.colliders, ...boards.flatMap(board => board.rails)] },
    edges, things: [...road.things, ...boards.flatMap(board => board.things), lineAcross(points, edges, 0), lineAcross(points, edges, ends), lineAcross(points, edges, ends - 1)], ends,
  }
}

/** How far to one side of the road a driver who knows the room keeps here, to the left positive: the far side from a burner, where one is
 *  nearer than the other; the side of the dough that the rolling pin leaves alone; and the wall's side of the washing-up bottle that lies in
 *  the middle of the worktop. */
export function hobSide({ x, y, z, heading }: { x: number; y: number; z: number; heading: number }) {
  const { burners, bottle, pin } = kitchen.hazards, left = (at: { x: number; y: number }) => (at.y - y) * Math.cos(heading) - (at.x - x) * Math.sin(heading)
  const [near, next] = burners.filter(b => Math.abs(z - b.z) < 40).map(b => ({ b, clear: Math.hypot(b.x - x, b.y - y) - b.reach })).sort((a, b) => a.clear - b.clear)
  if (near && near.clear < 120) return (left(near.b) > 0 ? -46 : 46) * Math.max(0, Math.min(1, ((next?.clear ?? Infinity) - near.clear) / 50))
  if (Math.abs(z - pin.z) < 40 && x > pin.from - 80 && x < pin.to + 80 && Math.abs(y - pin.y) < 190) return Math.cos(heading) > 0 ? 40 : -40
  return Math.abs(z - bottle.z) < 40 && Math.hypot(bottle.x - x, bottle.y - y) < 190 ? Math.sin(heading) < 0 ? 52 : -52 : 0
}
/** The first two burners' flames all but meet, and the road goes between them: nobody gets through while either burns. This is what a
 *  driver who knows it does at a place on a road, with the hazards' clock at `time`: slows down short of them, and stops clear of all three,
 *  until it would be dark as the car got there. Against the way the race goes the place to wait is beside the frying pan, straight after
 *  the serving board, so it comes over that slowly. */
export function hobWatch(course: { locate(x: number, y: number, z: number): { sample: number }; pose(sample: number): { heading: number }; n: number; length: number }) {
  const [a, b] = kitchen.hazards.burners, gap = course.locate((a.x + b.x) / 2, (a.y + b.y) / 2, a.z).sample, per = course.length / course.n, against = Math.cos(course.pose(gap).heading) < 0
  return (sample: number, speed: number, time: number): 'go' | 'slow' | 'stop' => {
    const ahead = (((gap - sample) % course.n) + course.n) % course.n * per
    if (ahead < 200 || ahead > (against ? 760 : 420)) return 'go'
    if (against && ahead > 290) return 'slow'
    // Both are passed on the way to the gap, so both have to stay dark from now until the car is through it.
    const takes = ahead / Math.max(speed, 150) + .4, dark = [0, 1].every(i => Array.from({ length: Math.ceil(takes / .15) + 1 }, (_, k) => time + Math.min(takes, k * .15)).every(at => burnerAt(i, at).flame === 0))
    return dark ? 'go' : ahead < 270 ? 'stop' : 'slow'
  }
}
/** What that driver's hands do while it waits. */
export const hobWaits = (speed: number) => ({ left: false, right: false, gas: false, brake: speed > 15 })

export const kitchenRoads = { eggRun, dinnerRound }
export const kitchenLayouts: RoomLayouts = { task: eggRun, boss: dinnerRound }
