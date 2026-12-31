// A campaign event with a layout of its own: the same room, with another road through it and whatever the event has put there. The room's
// race keeps its lap. Nothing here is modelled or baked: the road is laid out of paper and a board, the fences out of rulers and pencils,
// and thing-view.ts draws them from `things`. No drawing here, so that a test can drive it.
import type { GarageCollider, GarageSurfaceGroup, GarageTrack } from '../garage/garage-physics.ts'
import { office } from '../office/office-course.ts'
import type { Thing } from './rules.ts'

/** A corner of a road: where, how high, and how wide it is cut round. With no `round` the road goes straight through. */
export type Corner = { x: number; y: number; z: number; round?: number }
type Spot3 = [x: number, y: number, z: number]
const gap = 21.8

/** A closed road through these corners, as points about `gap` apart. Its height runs evenly from each corner to the next. */
export function road(corners: readonly Corner[], every = gap): Spot3[] {
  const n = corners.length, fine: Spot3[] = []
  const leg = (a: Corner, b: Corner) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / l, y: (b.y - a.y) / l, l } }
  corners.forEach((b, i) => {
    const a = corners[(i + n - 1) % n], c = corners[(i + 1) % n], into = leg(a, b), out = leg(b, c)
    const turn = Math.atan2(into.x * out.y - into.y * out.x, into.x * out.x + into.y * out.y), back = Math.min((b.round ?? 0) * Math.tan(Math.abs(turn) / 2), into.l / 2, out.l / 2)
    if (back < 1) fine.push([b.x, b.y, b.z])
    else {
      // An arc from `back` before the corner to `back` after it. Its height is that of the legs it replaces.
      const r = back / Math.tan(Math.abs(turn) / 2), side = Math.sign(turn), from = { x: b.x - into.x * back, y: b.y - into.y * back }, centre = { x: from.x - into.y * side * r, y: from.y + into.x * side * r }
      const steps = Math.max(2, Math.ceil(Math.abs(turn) * r / 12))
      for (let k = 0; k <= steps; k++) {
        const angle = turn * k / steps, dx = from.x - centre.x, dy = from.y - centre.y, part = k / steps
        const z = part < .5 ? b.z + (a.z - b.z) * back * (1 - 2 * part) / into.l : b.z + (c.z - b.z) * back * (2 * part - 1) / out.l
        fine.push([centre.x + dx * Math.cos(angle) - dy * Math.sin(angle), centre.y + dx * Math.sin(angle) + dy * Math.cos(angle), z])
      }
    }
  })
  const lengths = fine.map((p, i) => { const q = fine[(i + 1) % fine.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) }), total = lengths.reduce((a, b) => a + b, 0), count = Math.round(total / every)
  const points: Spot3[] = []
  for (let i = 0, run = 0; i < fine.length && points.length < count; i++) {
    const a = fine[i], b = fine[(i + 1) % fine.length]
    while (run <= lengths[i] && points.length < count) {
      const t = lengths[i] ? run / lengths[i] : 0
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t])
      run += total / count
    }
    run -= lengths[i]
  }
  return points.map(p => p.map(v => Math.round(v * 100) / 100) as Spot3)
}

/** Something flat to drive on, `half` either side of these points of a road: a strip of paper, a board. */
export function ribbon(points: readonly Spot3[], wide: number | ((i: number) => number)): number[] {
  const side = (i: number, way: number): Spot3 => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, y, z] = points[i], half = typeof wide === 'number' ? wide : wide(i)
    return [x - (b[1] - a[1]) / l * half * way, y + (b[0] - a[0]) / l * half * way, z]
  }
  const tris: number[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [side(i, -1), side(i + 1, -1), side(i + 1, 1), side(i, 1)]
    tris.push(...a, ...b, ...c, ...a, ...c, ...d)
  }
  return tris.map(v => Math.round(v * 100) / 100)
}

/** What a layout puts in the room that a car cannot drive through. */
export type Fence = { x: number; y: number; z: number; halfX: number; halfY: number; heading: number; high: number; look: 'ruler' }
const collider = ({ x, y, z, halfX, halfY, heading, high }: Fence): GarageCollider => ({ name: 'Edge block', x, y, z0: z, z1: z + high, halfX, halfY, heading })
/** A fence from one spot on the floor to another: a ruler on its edge. */
const fence = (from: [number, number], to: [number, number], look: Fence['look'] = 'ruler', high = 22, thick = 4): Fence =>
  ({ x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, z: 0, halfX: Math.hypot(to[0] - from[0], to[1] - from[1]) / 2, halfY: thick, heading: Math.atan2(to[1] - from[1], to[0] - from[0]), high, look })

export type Layout = {
  /** The room's own track with this road, start and checkpoints, and with what was put there to drive on and to run into. */
  track: GarageTrack
  /** Half the road at each of its points. */
  edges: number[]
  /** What there is to draw of it that never moves. */
  things: Thing[]
  /** Is a car here down on the floor with the road high above it? It has fallen off, and there is no driving back on from there. */
  fallen?(car: { x: number; y: number; z: number }): boolean
}

/** A room's task and boss on roads of their own, where it has them (layouts/). Each is made anew for every try. */
export type RoomLayouts = { task?: (seed: number) => Layout; boss?: (seed: number) => Layout }

/** How a road that an event lays for itself is drawn (thing-view.ts): `bed` is what it is made of, and `kerb` whether it has a low
 *  wall down each side that a car cannot cross, red and white. Without `bed` it is two lines of tape and nothing between them. */
export type RoadLook = { bed?: 'bed' | 'bedPale' | 'bedSand'; kerb?: boolean | ((point: number, side: -1 | 1) => boolean); arrows?: boolean }
const kerbHigh = 13, kerbThick = 5
/** A road of an event's own on a room's floor, or over whatever these corners stand on: through them and back to the first, `half` wide
 *  either side. It is drawn as a road: its bed, a line down each edge, arrows the way it goes, a line across where the car starts, and
 *  kerbs where `look.kerb` says. `from` is how far round the start is, 0 to 1. It has no checkpoints. Everything else in the room stays
 *  as it is, so the corners have to go round it or over it (test with a driver). The race's own tape and arrows are not drawn
 *  (room-view.ts). */
export function floorRoute(track: GarageTrack, corners: readonly Corner[], { half = 70, from = 0, more = [] as Thing[], colliders = [] as GarageCollider[], surfaces = [] as GarageSurfaceGroup[], look = { bed: 'bed', arrows: true } as RoadLook, lift = 0, ground = undefined as ((x: number, y: number) => number) | undefined } = {}): Layout {
  // `ground` says how high the room stands at a place, for a road over ground that is not level.
  const points = ground ? road(corners).map(([x, y]): [number, number, number] => [x, y, Math.round(ground(x, y) * 100) / 100]) : road(corners), n = points.length, at = Math.round(from * n) % n, start = points[at], next = points[(at + 1) % n], heading = Math.atan2(next[1] - start[1], next[0] - start[0])
  const things: Thing[] = [...more], walls: GarageCollider[] = []
  const kerbed = (i: number, side: -1 | 1) => typeof look.kerb === 'function' ? look.kerb(i, side) : !!look.kerb
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[(i + 2) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]), tilt = -Math.atan2(b[2] - a[2], long)
    // `lift` is for ground that is drawn higher than it is driven on, such as rippled sand.
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2 + lift
    if (look.bed) things.push({ kind: look.bed, x, y, z: z + .35, heading: way, tilt, size: [long + 34, half * 2, .5] })
    for (const side of [-1, 1] as const) {
      const ex = x - Math.sin(way) * half * side, ey = y + Math.cos(way) * half * side
      if (kerbed(i, side)) {
        const out = half + kerbThick, kx = x - Math.sin(way) * out * side, ky = y + Math.cos(way) * out * side
        things.push({ kind: i % 4 ? 'kerbWhite' : 'kerbRed', x: kx, y: ky, z: z + kerbHigh / 2, heading: way, tilt, size: [long + 2, kerbThick * 2, kerbHigh] })
        walls.push({ name: 'Edge block', x: kx, y: ky, z0: z - 2, z1: z + kerbHigh, halfX: long / 2 + 1, halfY: kerbThick, heading: way })
      } else things.push({ kind: 'lane', x: ex, y: ey, z: z + .7, heading: way, tilt, size: [long + 3, 5, .8] })
    }
    // An arrowhead every so often, the way the road goes.
    if (look.arrows && i % 16 === 8 && Math.abs(b[2] - a[2]) < 3) for (const side of [-1, 1]) things.push({ kind: 'grid', x: x - Math.sin(way) * 11 * side - Math.cos(way) * 8, y: y + Math.cos(way) * 11 * side - Math.sin(way) * 8, z: z + .75, heading: way - side * .7, size: [34, 6, .8] })
  }
  things.push({ kind: 'grid', x: start[0], y: start[1], z: start[2] + .8, heading: heading + Math.PI / 2, size: [half * 2, 9, .8] })
  return { track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading }, gates: [], halfWidth: half, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...colliders, ...walls] }, edges: points.map(() => half), things }
}

// ---------------------------------------------------------------- the Study's paper round: a road of paper from the printer to the shredder
const top = 228.9, { track } = office
/** The paper: off the ream on the cabinet, over the cabinet's edge, out across the room and into the slot on top of the shredder, all in
 *  one line. The road joins it on the cabinet and leaves it at `turn`, down a sheet of its own to the floor. */
export const feed = { ream: { x: -1376, y: 127.04, z: top }, edge: { x: -1098, y: 110, z: top }, turn: { x: 100, y: 36.6, z: 205 }, slot: { x: 452, y: 15, z: 190 },
  /** Half the paper: it is listing paper, as wide as nine cars. Half of it where it goes into the slot, and how much of its end is the slot: a car that gets there is shredded. */
  half: 96, narrow: 52, eats: 62,
  /** How much of the way from the turn to the slot it is level with the sheet that the road takes. */
  level: .72,
  /** units/s the paper runs at when the round starts, and by the time the last piece is on it (paper-feed.ts). A car does 447 flat out. */
  speed: 90, fastest: 215 }
/** The sheet down to the floor leaves the paper like one arm of a Y. It is level until it is clear of the other arm, and steep after that. */
const slide = { lip: { x: 336, y: 187 }, foot: { x: 620, y: 368 }, half: 78 }
/** The way back: one long board from the floor behind the schoolbag up on to the cabinet, over the blocks at the edge of the race's road, past
 *  the office chair and over where the roll of parcel tape runs. It has a rail down each side this high. */
const board = { foot: { x: 380, y: 548 }, top: { x: -1098, y: 520 }, rail: 16,
  /** Half of it at `x`: narrow between the chair's wheels and the rolled rug. */
  half: (x: number) => x > 150 ? 60 : x > 100 ? 46 + (x - 100) / 50 * 14 : x > -380 ? 46 : x > -560 ? 46 + (-380 - x) / 180 * 26 : 72 }
function paperRound(): Layout & { /** The points of the road that are on the moving paper. */ belt: [number, number] } {
  const corners: Corner[] = [
    { x: -1200, y: 116.3, z: top, round: 85 }, { ...feed.edge }, { ...feed.turn, round: 160 }, { ...slide.lip, z: feed.turn.z }, { ...slide.foot, z: 0 },
    // Round on the floor between the guitar case and the schoolbag, and back along the room up the board.
    { x: 735, y: 441.3, z: 0, round: 75 }, { x: 650, y: board.foot.y, z: 0, round: 100 }, { ...board.foot, z: 0 }, { ...board.top, z: top }, { x: -1200, y: board.top.y - 2, z: top, round: 85 }]
  const points = road(corners), n = points.length
  const nearest = (x: number, y: number, high: boolean) => points.reduce((best, p, i) => (p[2] > 100) === high && Math.hypot(p[0] - x, p[1] - y) < Math.hypot(points[best][0] - x, points[best][1] - y) ? i : best, points.findIndex(p => (p[2] > 100) === high))
  const off = nearest(feed.edge.x, feed.edge.y, true), turned = nearest(feed.turn.x, feed.turn.y, true), down = nearest(slide.foot.x, slide.foot.y, false), up = nearest(board.foot.x, board.foot.y, false), on = nearest(board.top.x, board.top.y, true)
  const stretch = (from: number, to: number) => Array.from({ length: ((to - from + n) % n) + 1 }, (_, k) => points[(from + k + n) % n])
  const climb = stretch(up - 1, on + 1), planks = (i: number) => board.half(climb[i][0])
  // The paper is narrower where the road has turned off it, down to the floor.
  const out = stretch(off - 1, down + 1), bend = turned - off + 1, sides = (i: number) => i <= bend ? feed.half : Math.max(slide.half, feed.half - (i - bend) * 3)
  // What the road leaves behind: the paper going on into the slot. It holds a car up, as far as the slot.
  const last = points[turned - 3], reach = Math.hypot(feed.slot.x - last[0], feed.slot.y - last[1]), parts = 10, at = (t: number): Spot3 => [last[0] + (feed.slot.x - last[0]) * t, last[1] + (feed.slot.y - last[1]) * t, feed.turn.z + (feed.slot.z - feed.turn.z) * Math.max(0, t - feed.level) / (1 - feed.level)]
  const into = Array.from({ length: parts + 1 }, (_, k) => at(k / parts * (1 - feed.eats / reach))), slot = [at(1 - feed.eats / reach), at(1 + 30 / reach)]
  const taper = (i: number) => feed.half + (feed.narrow - feed.half) * i / parts
  const surfaces: GarageSurfaceGroup[] = [
    { kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(out, sides) },
    { kind: 'ramp', grip: 1, noRecover: true, tris: ribbon(into, taper) },
    // The engine's own word for somewhere a car does not drive out of (garage-physics.ts).
    { kind: 'pit', grip: 1, noRecover: true, tris: ribbon(slot, feed.narrow) },
    { kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(climb, planks) }]
  // The rails: a car that comes on to the board crooked is kept on it.
  const rails: GarageCollider[] = [-1, 1].flatMap(side => climb.slice(0, -1).map((a, i): GarageCollider => {
    const b = climb[i + 1], long = Math.hypot(b[0] - a[0], b[1] - a[1]), out = (planks(i) + planks(i + 1)) / 2 + 3
    return { name: 'Edge block', x: (a[0] + b[0]) / 2 - (b[1] - a[1]) / long * out * side, y: (a[1] + b[1]) / 2 + (b[0] - a[0]) / long * out * side, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + board.rail, halfX: long / 2 + 1, halfY: 3, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
  }))
  const edges = points.map((p, i) => { const along = (i - off + n) % n, rise = (i - up + 1 + n) % n; return along <= (down - off + n) % n ? sides(along + 1) - 6 : rise < climb.length ? planks(rise) - 8 : p[2] < 1 ? 70 : 93 })
  const gate = (label: string, at: number, halfWidth = 170) => ({ label, x: points[at][0], y: points[at][1], z: points[at][2], halfWidth })
  const start = points[(off - 3 + n) % n], next = points[(off - 2 + n) % n]
  const things: Thing[] = []
  // The paper, a stretch at a time, and the board with its rails.
  const lay = (list: Spot3[], wide: number | ((i: number) => number), kind: Thing['kind'], every: number, thick: number) => {
    for (let i = 0; i + 1 < list.length; i += every) {
      const j = Math.min(list.length - 1, i + every), a = list[i], b = list[j], long = Math.hypot(b[0] - a[0], b[1] - a[1]), half = typeof wide === 'number' ? wide : (wide(i) + wide(j)) / 2
      // Every other one a hair lower: round a bend they overlap.
      things.push({ kind, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2 - thick * .6 - (i / every % 2) * .35, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: -Math.atan2(b[2] - a[2], long), size: [Math.hypot(long, b[2] - a[2]) + 1.5, half * 2, thick] })
    }
  }
  lay([[feed.ream.x, feed.ream.y, top + 1.4], [feed.edge.x, feed.edge.y, top + 1.4]], feed.half, 'paper', 1, 1.6)
  lay(out, sides, 'paper', 2, 1.6)
  // A hair lower, where it lies beside the sheet that the road takes.
  lay([...into, at(1)].map(([x, y, z]): Spot3 => [x, y, z - 1]), i => taper(Math.min(i, parts)), 'paper', 1, 1.6)
  lay(climb, planks, 'plank', 1, 5)
  for (const side of [-1, 1]) lay(climb.map(([x, y, z], i): Spot3 => { const a = climb[Math.max(0, i - 1)], b = climb[Math.min(climb.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]), out = (planks(i) + 3) * side; return [x - (b[1] - a[1]) / long * out, y + (b[0] - a[0]) / long * out, z + board.rail / 2 + 3] }), 3, 'pencil', 1, board.rail)
  // Where the road is on the floor, or near enough to it to drive on to.
  const low = points.filter(p => p[2] < 45)
  return {
    fallen: ({ x, y, z }) => z < 30 && !low.some(p => Math.hypot(p[0] - x, p[1] - y) < 170),
    track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading: Math.atan2(next[1] - start[1], next[0] - start[0]) },
      // No checkpoints: the car spends the round driving against the paper, which is back down its own road.
      gates: [],
      surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...rails] },
    edges, things, belt: [off, turned],
  }
}

// ---------------------------------------------------------------- the Study's boss: the open floor by the cabinet, fenced in
/** The cat's floor, between the cabinet, the yoga mat and the rolled rug: where the yarn and the cat stay. The fences stand just outside it. */
export const den = { x0: -1085, x1: -512, y0: 40, y1: 594 }
function catArena(): Layout & { fences: Fence[] } {
  // Along the foot of the race's ramp to the cabinet, down from the yoga mat to the rug, and across the way out to the front of the room.
  const fences: Fence[] = [fence([-962, 26], [-524, 26], 'ruler'), fence([-500, 92], [-440, 608], 'ruler'), fence([-1096, 606], [-756, 606], 'ruler')]
  // A road only because every race has one: round the edge of the floor, so that the map shows where the fences are.
  const inset = 46, points = road([[den.x0 + inset, den.y0 + inset], [den.x1 - inset, den.y0 + inset], [den.x1 - inset, den.y1 - inset], [den.x0 + inset, den.y1 - inset]].map(([x, y]) => ({ x, y, z: 0, round: 90 })), 44)
  const things: Thing[] = fences.map(({ x, y, z, halfX, halfY, heading, high }) => ({ kind: 'ruler', x, y, z: z + high / 2, heading, size: [halfX * 2, halfY * 2, high] }))
  return {
    track: { ...track, points, start: { x: -720, y: 500, z: 0, heading: Math.PI }, gates: [], colliders: [...track.colliders, ...fences.map(collider)] },
    edges: points.map(() => 200), things, fences,
  }
}

export const studyLayouts = { paperRound, catArena }
