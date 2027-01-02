// A road of an event's own (layouts.ts) is laid out of short boxes: lengths of bed, of edge line and of kerb, two points of the road at
// a time. That is what a car meets, but drawn as boxes it shows a gap or an overlap at every bend. This reads the boxes back into what
// they stand for (where the road has a bed, a line or a kerb down each side, an arrow, a line across) so that it can be drawn in one
// piece (road-view.ts). What it cannot place on the road stays a box.
import type { GarageTrack } from '../garage/garage-physics.ts'
import type { Thing } from './rules.ts'

type Spot3 = [number, number, number]
/** Two edges of a strip, point for point, and how far along the road each pair is (units). */
export type Strip = { a: Spot3[]; b: Spot3[]; along: number[] }
export type Paving = {
  /** Whose road it is, for a room that has a look of its own (road-view.ts). */
  room?: string
  beds: (Strip & { kind: 'bed' | 'bedPale' | 'bedSand' })[]
  lines: Strip[]
  /** Where the road is on something of the room's own and has no bed: a shade of one between its edges, that the room shows through. */
  washes: Strip[]
  /** `a` is the foot of the kerb on the road's side and `b` its foot on the far side; `high` is how far it stands up. */
  kerbs: (Strip & { high: number })[]
  /** Boards that the road goes over something on: the top of them, edge to edge. And the rails down their sides, as kerbs are. */
  decks: Strip[]
  rails: (Strip & { high: number })[]
  arrows: { x: number; y: number; z: number; heading: number; climb: number; wide: number }[]
  starts: { x: number; y: number; z: number; heading: number; wide: number }[]
}
const roadKinds = new Set(['bed', 'bedPale', 'bedSand', 'lane', 'kerbRed', 'kerbWhite', 'plank', 'pencil'])
type Edge = { off: number; lift: number; thick: number; high: number }

/** Where two pieces of an edge cross, seen from above. */
function crossing(a: Spot3, b: Spot3, c: Spot3, d: Spot3): [number, number] | undefined {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], over = ux * vy - uy * vx
  if (Math.abs(over) < 1e-9) return
  const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / over, u = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / over
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + ux * t, a[1] + uy * t] : undefined
}
/** How many points of an edge are looked through, either side of where it runs backwards, for the crossing of its loop. */
const loop = 16
/** An edge without the loop it makes on the inside of a bend tighter than the edge is far from the road's middle. There it would pass
 *  the bend's centre, run backwards and cross itself: all the points of the loop go to where it crosses, and the road fans out from that
 *  corner. `ways` is which way the road goes at each point. Every point keeps its height, and an edge with no loop is as it was. */
export function unfold(line: readonly Spot3[], ways: readonly number[][]): Spot3[] {
  const out = line.map(at => [...at] as Spot3)
  const backwards = (i: number) => (out[i][0] - out[i - 1][0]) * (ways[i][0] + ways[i - 1][0]) + (out[i][1] - out[i - 1][1]) * (ways[i][1] + ways[i - 1][1]) < -1e-6
  const pin = (from: number, to: number, [x, y]: readonly number[]) => { for (let k = from; k <= to; k++) { out[k][0] = x; out[k][1] = y } }
  // Each turn takes one loop out. A turn can leave a smaller one beside it, so there are more turns than an edge has points.
  for (let turn = 0, i = 1; i < out.length && turn < out.length * 4;) {
    if (!backwards(i)) { i++; continue }
    turn++
    let last = i
    while (last + 1 < out.length && backwards(last + 1)) last++
    let found = false
    // The smallest loop round the backward stretch: from a piece before it to a piece after it.
    for (let size = 2; size <= loop * 2 && !found; size++) for (let before = Math.max(1, size - loop); before <= Math.min(loop, size - 1) && !found; before++) {
      const p = i - before, q = last + size - before
      if (p < 1 || q >= out.length) continue
      const at = crossing(out[p - 1], out[p], out[q - 1], out[q])
      if (at) { pin(p, q - 1, at); found = true }
    }
    // A strip that starts or ends inside the bend has no crossing: it waits at the furthest point it has been to, or sets out from there.
    if (!found) { if (i - 1 < out.length - 1 - last) pin(i - 1, last - 1, out[last]); else pin(i, last, out[i - 1]) }
    i = Math.max(1, i - loop)
  }
  return out
}

/** The things of a layout with its road taken out of them, and the road. */
export function pave(track: Pick<GarageTrack, 'points'>, things: readonly Thing[], room?: string): { rest: Thing[]; paving: Paving } {
  const points = track.points as Spot3[], n = points.length
  const tangent = points.map((_, i) => { const a = points[(i + n - 1) % n], b = points[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] })
  const along: number[] = [0]
  for (let i = 1; i <= n; i++) { const a = points[i - 1], b = points[i % n]; along.push(along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) }
  const bed: ({ kind: 'bed' | 'bedPale' | 'bedSand'; half: number; lift: number } | undefined)[] = Array(n).fill(undefined)
  const line: [(Edge | undefined)[], (Edge | undefined)[]] = [Array(n).fill(undefined), Array(n).fill(undefined)], kerb: typeof line = [Array(n).fill(undefined), Array(n).fill(undefined)], rail: typeof line = [Array(n).fill(undefined), Array(n).fill(undefined)]
  const deck: ({ half: number; lift: number } | undefined)[] = Array(n).fill(undefined)
  const arrowAt = new Map<number, { x: number; y: number; z: number; count: number; reach: number }>(), starts: Paving['starts'] = [], rest: Thing[] = []
  // A coarse grid of the road's points, to find those near a box.
  const cell = 120, grid = new Map<string, number[]>()
  points.forEach(([x, y], i) => { const key = Math.floor(x / cell) + ',' + Math.floor(y / cell); (grid.get(key) ?? grid.set(key, []).get(key)!).push(i) })
  const near = (x: number, y: number, reach: number) => {
    const found: number[] = []
    for (let cx = Math.floor((x - reach) / cell); cx <= Math.floor((x + reach) / cell); cx++) for (let cy = Math.floor((y - reach) / cell); cy <= Math.floor((y + reach) / cell); cy++) found.push(...grid.get(cx + ',' + cy) ?? [])
    return found
  }
  for (const thing of things) {
    const { kind, x, y, z, heading, tilt = 0, size } = thing
    if (kind === 'grid' && size && size[2] <= 1 && size[1] <= 12) {
      // A long one across the road is where the car starts; a short one is half of an arrowhead.
      const [i, far] = near(x, y, 80).reduce(([best, d], k) => { const e = Math.hypot(points[k][0] - x, points[k][1] - y, points[k][2] - z); return e < d ? [k, e] : [best, d] }, [-1, 60])
      if (i >= 0 && size[0] > 70 && far < 30) { starts.push({ x: points[i][0], y: points[i][1], z: z, heading: Math.atan2(tangent[i][1], tangent[i][0]), wide: size[0] }); continue }
      if (i >= 0 && size[0] <= 70) {
        // Both halves of an arrowhead are within a few points of each other; the next arrowhead is a dozen points on.
        const key = [...arrowAt.keys()].find(k => Math.min(Math.abs(k - i), n - Math.abs(k - i)) <= 4) ?? i, was = arrowAt.get(key) ?? { x: 0, y: 0, z: 0, count: 0, reach: size[0] }
        arrowAt.set(key, { x: was.x + x, y: was.y + y, z: was.z + z, count: was.count + 1, reach: size[0] })
        continue
      }
    }
    // A plank that stands on end is a post, and stays a box.
    if (!roadKinds.has(kind) || !size || kind === 'plank' && size[2] > 6.5) { rest.push(thing); continue }
    const cos = Math.cos(heading), sin = Math.sin(heading), slope = Math.tan(-tilt), half = size[0] / 2
    let placed = false
    for (const i of near(x, y, half + 150)) {
      const [px, py, pz] = points[i], [tx, ty] = tangent[i]
      // It lies the way the road goes there (the other lane of a road that comes back beside itself goes the other way).
      if (tx * cos + ty * sin < .78) continue
      const dx = px - x, dy = py - y, far = dx * cos + dy * sin
      if (Math.abs(far) > half + 1) continue
      const zAt = z + far * slope, top = zAt + size[2] / 2, across = -dx * sin + dy * cos
      if (Math.abs(pz - zAt) > 14 + size[2]) continue
      if (kind === 'bed' || kind === 'bedPale' || kind === 'bedSand') {
        if (Math.abs(across) > size[1] / 2) continue
        bed[i] = { kind, half: size[1] / 2, lift: Math.min(8, Math.max(.3, top - pz)) }
      } else if (kind === 'plank') {
        if (Math.abs(across) > size[1] / 2) continue
        deck[i] = { half: size[1] / 2, lift: Math.min(deck[i]?.lift ?? 9, top - pz) }
      } else {
        // The box is to one side of the road: how far, measured square to the road at this point.
        const off = dx * ty - dy * tx + far * (sin * tx - cos * ty), side = off > 0 ? 0 : 1
        if (Math.abs(off) < 20 || Math.abs(off) > 135) continue
        const edge = { off, lift: Math.max(.3, top - pz), thick: size[1] / 2, high: size[2] }
        if (kind === 'lane') line[side][i] = edge
        else if (kind === 'pencil') rail[side][i] = { ...edge, lift: zAt - size[2] / 2 - pz }
        else { kerb[side][i] = { ...edge, lift: zAt - size[2] / 2 - pz }; line[side][i] = undefined }
      }
      placed = true
    }
    if (!placed) rest.push(thing)
  }
  const edge = (i: number, off: number, up: number): Spot3 => { const k = (i % n + n) % n, [x, y, z] = points[k], [tx, ty] = tangent[k]; return [x - ty * off, y + tx * off, z + up] }
  /** The runs of points one after another, round the road, of which `has` is true. */
  function runs(has: (i: number) => boolean) {
    const found: number[][] = []
    if (points.every((_, i) => has(i))) return [[...points.keys(), 0]]
    const from = points.findIndex((_, i) => !has(i))
    if (from < 0) return found
    let run: number[] = []
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (has(i)) run.push(i); else { if (run.length > 1) found.push(run); run = [] } }
    return found
  }
  const far = (run: number[]) => { let d = along[run[0]]; return run.map((i, k) => { if (k) { const a = points[run[k - 1]], b = points[i]; d += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) } return d }) }
  /** One edge of a strip along a run of points, `off` to the side of the road's middle and `up` above it, with no loop in a tight bend. */
  const side = (run: number[], off: (i: number) => number, up: (i: number) => number) => unfold(run.map(i => edge(i, off(i), up(i))), run.map(i => tangent[i]))
  /** Both edges of a narrow line: its middle is taken round the bend, so that it is as wide in the corner as it is elsewhere. */
  const stripe = (run: number[], off: (i: number) => number, up: (i: number) => number, half: number) => {
    const middle = side(run, off, up), beside = (by: number) => middle.map(([x, y, z], k): Spot3 => { const [tx, ty] = tangent[run[k]]; return [x - ty * by, y + tx * by, z] })
    return { a: beside(half), b: beside(-half) }
  }
  const paving: Paving = { room, beds: [], lines: [], washes: [], kerbs: [], decks: [], rails: [], arrows: [], starts }
  for (const run of runs(i => !!deck[i])) paving.decks.push({ a: side(run, i => deck[i]!.half, i => deck[i]!.lift + .25), b: side(run, i => -deck[i]!.half, i => deck[i]!.lift + .25), along: far(run) })
  for (const kind of ['bed', 'bedPale', 'bedSand'] as const) for (const run of runs(i => bed[i]?.kind === kind))
    paving.beds.push({ kind, a: side(run, i => bed[i]!.half, i => bed[i]!.lift), b: side(run, i => -bed[i]!.half, i => bed[i]!.lift), along: far(run) })
  const sideOf = (i: number, left: 0 | 1) => line[left][i] ?? kerb[left][i], washed = (i: number) => !bed[i] && !deck[i] && !!sideOf(i, 0) && !!sideOf(i, 1)
  for (const run of runs(washed)) paving.washes.push({ a: side(run, i => sideOf(i, 0)!.off, () => .45), b: side(run, i => sideOf(i, 1)!.off, () => .45), along: far(run) })
  for (const hand of [0, 1] as const) {
    for (const run of runs(i => !!line[hand][i])) paving.lines.push({ ...stripe(run, i => line[hand][i]!.off, i => line[hand][i]!.lift, 2.6), along: far(run) })
    for (const [from, into] of [[kerb, paving.kerbs], [rail, paving.rails]] as const) for (const run of runs(i => !!from[hand][i])) {
      const sign = hand ? -1 : 1, at = (i: number) => from[hand][i]!, foot = (i: number) => into === paving.kerbs ? Math.max(0, at(i).lift) : at(i).lift
      into.push({ high: Math.max(...run.map(i => at(i).high)), along: far(run), a: side(run, i => at(i).off - sign * at(i).thick, foot), b: side(run, i => at(i).off + sign * at(i).thick, foot) })
    }
  }
  for (const { x, y, z, count, reach } of arrowAt.values()) {
    const ax = x / count, ay = y / count, az = z / count
    const i = near(ax, ay, 80).reduce(([best, d], k) => { const e = Math.hypot(points[k][0] - ax, points[k][1] - ay, points[k][2] - az); return e < d ? [k, e] : [best, d] }, [-1, 80])[0]
    if (i < 0) continue
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n]
    paving.arrows.push({ x: points[i][0], y: points[i][1], z: az, heading: Math.atan2(tangent[i][1], tangent[i][0]), climb: Math.atan2(b[2] - a[2], Math.hypot(b[0] - a[0], b[1] - a[1])), wide: reach * 1.9 })
  }
  return { rest, paving }
}
