// The Beach's task and boss on roads of their own (../layouts.ts says what a layout is). The race keeps its lap: along the duckboards, over
// the towel, up the plank and down the groyne, through the sandcastle, along the water's edge and over the rocks. Both of these are laps of
// the whole beach as well, out of the same pieces, taken the other way and joined up differently.
//
// The road is always there to see. On sand it is a causeway of packed sand a little higher than the beach, so that neither the ripples in
// the sand nor the sea's sheet lies over it; where the sea reaches, it is duckboards; and on the race's own pieces (boards, towel, plank,
// groyne, castle, slate, rocks) it is a line down each edge and arrows. Wherever it follows the race's road over sand it is as wide as that
// road and more, so that the lines the race has drawn in the sand are under it, and it crosses them nowhere else but squarely.
import { beach } from '../../beach/beach-course.ts'
import { garageWorld } from '../../garage/garage-physics.ts'
import type { GarageCollider, GarageSurfaceGroup, GarageWorld } from '../../garage/garage-physics.ts'
import { ribbon, road } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

const { track } = beach
type Spot3 = [x: number, y: number, z: number]
let world: GarageWorld | undefined
const under = (x: number, y: number) => (world ??= garageWorld(track)).support(x, y, 300, 1000)
type Turn = [x: number, y: number, round?: number]

/** Sand of one kind or another, level with the beach: where the road is a causeway. Everything else is something the race built. */
const soft = new Set(['sand', 'damp', 'track', 'wrack'])
/** How much higher than the beach the causeway is: more than the sand's ripples and the sea's sheet, and no more than a car climbs
 *  without noticing (stepUp in garage-physics.ts is 6). */
const raised = 5
/** Half the road where it is new, and how much wider than the race's road it is where it lies over that. */
const narrow = 68, over = 10
/** Further down the beach than this the sea comes and goes, and the road is boards. */
const wetFrom = beach.hazards.sea.high - 40
const kerbHigh = 13, kerbThick = 5

/** Where the drawbridge meets the sandcastle's mound there is a crack between them, and the moat under it. A car coming off the bridge
 *  as the race does drops a hair on to the mound and never knows; one going the other way would have the bridge's edge above its wheels,
 *  and go down the crack. This lies over it, a hair above both. */
const seam: GarageSurfaceGroup = (() => {
  const [x0, x1, y0, y1, z] = [-1032, -1000, beach.plan.castle.y - 58, beach.plan.castle.y + 58, beach.plan.castle.z + .32]
  return { kind: 'bridge', grip: 1, noRecover: true, tris: [x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z] }
})()
type Board = { from: Spot3; to: Spot3; half: number; /** Is it a walk on posts over the race's road, and not a way up something? */ over?: boolean }
type Rock = { x: number; y: number; z: number; r: number }
type Plan = {
  /** Where the car starts: the point of the road nearest to here. */
  from: [number, number]
  /** Where a bend of one of its own ways has a kerb round the outside of it: a short one, that a car which has left the road can get round. */
  kerbs?: (x: number, y: number) => boolean
  /** Half the road at a place on a way of its own, where that is not `narrow`. */
  half?: (x: number, y: number) => number | undefined
  /** Boards laid for this road, from one end to the other, where the race's own way is a drop and this goes up it. */
  boards?: Board[]
  /** Boulders on the road, given the road: something to steer round. */
  rocks?: (points: readonly Spot3[], half: readonly number[]) => Rock[]
}

/** A road over the beach through these turns and back to the first. */
function lay(turns: readonly Turn[], plan: Plan): Layout & { rocks: Rock[]; own: boolean[] } {
  let flat = road(turns.map(([x, y, round]): Corner => ({ x, y, z: 0, round })))
  // From where the car starts.
  const first = flat.reduce((best, p, i) => Math.hypot(p[0] - plan.from[0], p[1] - plan.from[1]) < Math.hypot(flat[best][0] - plan.from[0], flat[best][1] - plan.from[1]) ? i : best, 0)
  flat = [...flat.slice(first), ...flat.slice(0, first)]
  const n = flat.length, at = (i: number) => ((i % n) + n) % n
  const ground = flat.map(([x, y]) => { const here = under(x, y); return { kind: here?.kind ?? 'pit', height: here?.height ?? 0 } })
  /** The board a point of the road is on, and how far up it. */
  const boarded = flat.map(([x, y]) => {
    for (const board of plan.boards ?? []) {
      const { from, to } = board, dx = to[0] - from[0], dy = to[1] - from[1], t = ((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy)
      if (t >= 0 && t <= 1 && Math.abs((x - from[0]) * dy - (y - from[1]) * dx) / Math.hypot(dx, dy) < 30) return { board, height: from[2] + (to[2] - from[2]) * t }
    }
    return undefined
  })
  const sandy = ground.map(({ kind, height }, i) => !boarded[i] && soft.has(kind) && Math.abs(height) < 1)
  /** How many points it is to the nearest that is not sand, up to 3: the causeway comes down to meet whatever the race built. */
  const inland = sandy.map((is, i) => is ? [1, 2, 3].find(k => !sandy[at(i - k)] || !sandy[at(i + k)]) ?? 4 : 0)
  const points = flat.map(([x, y], i): Spot3 => [x, y, Math.round((boarded[i]?.height ?? (sandy[i] ? raised * Math.min(1, (inland[i] - 1) / 2) : ground[i].height)) * 100) / 100])
  // Is this the race's road, and how wide is that here?
  const race = points.map(([x, y, z], i) => {
    let best = -1, far = 46
    beach.track.points.forEach((p, k) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < far && Math.abs(p[2] - (sandy[i] || boarded[i]?.board.over ? 0 : z)) < 25) { far = d; best = k } })
    return best < 0 ? undefined : beach.edges[best]
  })
  const wished = points.map(([x, y], i) => boarded[i] ? boarded[i]!.board.half - 8 : race[i] === undefined ? plan.half?.(x, y) ?? narrow : sandy[i] ? race[i]! + over : Math.min(race[i]!, 96))
  // No sudden change of width: the least of it nearby, then evened out.
  const least = wished.map((_, i) => Math.min(...[-3, -2, -1, 0, 1, 2, 3].map(k => wished[at(i + k)])))
  const half = least.map((_, i) => Math.round([-3, -2, -1, 0, 1, 2, 3].reduce((sum, k) => sum + least[at(i + k)], 0) / 7 * 10) / 10)
  const wet = points.map(([, y], i) => sandy[i] && y > wetFrom)
  /** Under a board that stands over the race's road, the sand is boarded over as wide as that road, as it is either side of the board. */
  const beneath = points.map(([x, y], i) => boarded[i] && boarded[i]!.board.over && race[i] !== undefined ? race[i]! + over : 0)

  // What a car drives on: firm all the way, where the dry sand beside it is soft and slows a car down.
  const surfaces: GarageSurfaceGroup[] = [seam]
  const dry = sandy.indexOf(false)
  for (let k = 1; k <= n; k++) {
    const i = dry + k
    if (!sandy[at(i)] || sandy[at(i - 1)]) continue
    let j = i
    while (sandy[at(j + 1)]) j++
    const run = Array.from({ length: j - i + 3 }, (_, step) => points[at(i - 1 + step)]), wide = (step: number) => half[at(i - 1 + step)] + 3
    surfaces.push({ kind: 'track', grip: 1, noRecover: false, tris: ribbon(run, wide) })
  }

  const things: Thing[] = [], walls: GarageCollider[] = []
  const way = (i: number) => { const a = points[at(i - 1)], b = points[at(i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  /** Which side the outside of a bend is here: 1 is the left. Nothing where the road is straight enough. */
  const outside = points.map((_, i) => { const turn = way(i + 3) - way(i - 3), bend = Math.atan2(Math.sin(turn), Math.cos(turn)); return Math.abs(bend) > .2 ? -Math.sign(bend) : 0 })
  const kerbed = points.map(([x, y], i) => sandy[i] && !wet[i] && race[i] === undefined && !!plan.kerbs?.(x, y) ? outside[i] : 0)
  // Two points at a time: half as much to draw, and no bend here is tight enough to show it.
  for (let i = 0; i < n; i += 2) {
    const a = points[i], b = points[at(i + 2)], long = Math.hypot(b[0] - a[0], b[1] - a[1]), heading = Math.atan2(b[1] - a[1], b[0] - a[0]), tilt = -Math.atan2(b[2] - a[2], long)
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, wide = (half[i] + half[at(i + 2)]) / 2, all = [i, at(i + 1), at(i + 2)]
    const aside = (out: number, along = 0): [number, number] => [x - Math.sin(heading) * out + Math.cos(heading) * along, y + Math.cos(heading) * out + Math.sin(heading) * along]
    if (all.every(k => sandy[k] || boarded[k] && beneath[k])) {
      // Boards across the road with a gap between each and the next, on two bearers; or packed sand, darker than the beach.
      const low = boarded[i] ? raised : z, lie = boarded[i] ? 0 : tilt, broad = boarded[i] ? beneath[i] : wide
      if (wet[i] || boarded[i]) {
        for (const along of [-.25, .25]) { const [bx, by] = aside(0, along * long); things.push({ kind: 'deck', x: bx, y: by, z: low - .4, heading, tilt: lie, size: [long / 2 - 5, broad * 2 + 10, 3] }) }
        for (const side of [-1, 1]) { const [bx, by] = aside(broad * .62 * side); things.push({ kind: 'bearer', x: bx, y: by, z: low - 2.4, heading, tilt: lie, size: [long + 2, 12, 3] }) }
      } else things.push({ kind: 'bedSand', x, y, z: z - 1.2 - (i % 4) * .1, heading, tilt, size: [long + 16, wide * 2 + 8, 3.4] })
    }
    for (const side of [-1, 1] as const) {
      if (all.every(k => kerbed[k] === side)) {
        const [kx, ky] = aside((wide + kerbThick) * side)
        things.push({ kind: i % 4 ? 'kerbWhite' : 'kerbRed', x: kx, y: ky, z: z + kerbHigh / 2, heading, tilt, size: [long + 2, kerbThick * 2, kerbHigh] })
        walls.push({ name: 'Edge block', x: kx, y: ky, z0: z - 2, z1: z + kerbHigh, halfX: long / 2 + 1, halfY: kerbThick, heading })
      } else { const [ex, ey] = aside((wide - 4) * side); things.push({ kind: 'lane', x: ex, y: ey, z: z + 1.1, heading, tilt, size: [long + 3, 6, .8] }) }
    }
    // An arrowhead every so often, the way the road goes: on the level, and bigger where the road is.
    if (i % 8 === 4 && Math.abs(b[2] - a[2]) < 5) {
      const reach = Math.min(48, wide * .5)
      for (const side of [-1, 1]) { const [ax, ay] = aside(reach * .36 * side, -reach * .3); things.push({ kind: 'grid', x: ax, y: ay, z: z + 1.2, heading: heading - side * .75, size: [reach, 8, .8] }) }
    }
  }
  // A board with a rail down each side, on top of whatever is there.
  for (const { from, to, half: wide } of plan.boards ?? []) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]), heading = Math.atan2(to[1] - from[1], to[0] - from[0]), tilt = -Math.atan2(to[2] - from[2], long), parts = Math.ceil(long / 40)
    const run = Array.from({ length: parts + 1 }, (_, k): Spot3 => [from[0] + (to[0] - from[0]) * k / parts, from[1] + (to[1] - from[1]) * k / parts, from[2] + (to[2] - from[2]) * k / parts])
    surfaces.push({ kind: 'ramp', grip: 1, noRecover: false, tris: ribbon(run, wide) })
    run.slice(0, -1).forEach((a, k) => {
      const b = run[k + 1], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, each = long / parts
      things.push({ kind: 'plank', x, y, z: z - 2.6 - (k % 2) * .3, heading, tilt, size: [Math.hypot(each, b[2] - a[2]) - 3, wide * 2, 5] })
      for (const side of [-1, 1]) {
        const rx = x - Math.sin(heading) * (wide + 3) * side, ry = y + Math.cos(heading) * (wide + 3) * side
        // On posts, where it stands clear of the sand.
        if (z > 16 && k % 2 === 0) things.push({ kind: 'bearer', x: x - Math.sin(heading) * (wide - 8) * side, y: y + Math.cos(heading) * (wide - 8) * side, z: z / 2 - 2, heading, size: [9, 9, z - 3] })
        things.push({ kind: 'bearer', x: rx, y: ry, z: z + 6, heading, tilt, size: [each + 1, 6, 14] })
        walls.push({ name: 'Edge block', x: rx, y: ry, z0: Math.min(a[2], b[2]) - 2, z1: Math.max(a[2], b[2]) + 14, halfX: each / 2 + 1, halfY: 3, heading })
      }
    })
  }
  const rocks = plan.rocks?.(points, half) ?? []
  for (const { x, y, z, r } of rocks) {
    things.push({ kind: 'boulder', x, y, z, heading: x * .7 + y, size: [r * 2.1, r * 2.1, r * 1.5] })
    walls.push({ name: 'Boulder', x, y, z0: z - 2, z1: z + r * 1.1, halfX: r * .8, halfY: r * .8, heading: Math.PI / 4 })
  }
  const start = points[0], heading = way(0)
  things.push({ kind: 'grid', x: start[0], y: start[1], z: start[2] + 1.3, heading: heading + Math.PI / 2, size: [half[0] * 2 - 8, 10, .8] })
  return {
    track: { ...track, points, start: { x: start[0], y: start[1], z: start[2], heading }, gates: [], halfWidth: narrow, surfaces: [...track.surfaces, ...surfaces], colliders: [...track.colliders, ...walls] },
    edges: half, things, rocks, own: race.map(edge => edge === undefined),
  }
}

// ---------------------------------------------------------------- the shell trail: round the whole beach the other way
/** How many shells there are, evenly round the lap from 40 points after the start to 40 before it, and how far to one side each is:
 *  less where the road is narrow, and never on the drawbridge, where there is no room to go to one side at all. `rules.shells` in
 *  ../events.ts has the same count (the test says so). */
export const shellsAlong = { count: 24, offs: [54, -54, 50, -52, 48, -50], reach: 42 }
type Shell = { sample: number; off: number; x: number; y: number; z: number; taken: boolean; shown: boolean }
function shells(points: readonly Spot3[], half: readonly number[]): Shell[] {
  const n = points.length, { count, offs } = shellsAlong, { from, to } = beach.hazards.ball
  const ballNear = ([x, y]: Spot3) => { const t = Math.max(0, Math.min(1, ((x - from.x) * (to.x - from.x) + (y - from.y) * (to.y - from.y)) / ((to.x - from.x) ** 2 + (to.y - from.y) ** 2))); return Math.hypot(x - from.x - (to.x - from.x) * t, y - from.y - (to.y - from.y) * t) < 240 }
  const { spray } = beach.hazards.sea, sprayed = ([x, y]: Spot3) => Math.abs(x - spray.x) < spray.halfX + 150 && Math.abs(y - spray.y) < spray.halfY + 60
  // Evenly along what is left of the road: not on the drawbridge or the slate, where there is no room to go to one side, nor where the
  // ball bounces or the spray comes over the groyne's foot.
  const fit = points.flatMap((point, k) => k < 36 || k > n - 8 || half[k] < 68 || ballNear(point) || sprayed(point) ? [] : [k])
  return Array.from({ length: count }, (_, i) => {
    const sample = fit[Math.round(i * (fit.length - 1) / (count - 1))]
    // Whoever is on their way to a shell is already over on its side: so no further over than the narrowest of the road before it allows.
    const room = Math.min(half[sample] - 22, ...Array.from({ length: 30 }, (_, back) => half[sample - back] - 38))
    const [x, y, z] = points[sample], a = points[sample - 1], b = points[(sample + 1) % n], heading = Math.atan2(b[1] - a[1], b[0] - a[0]), off = Math.sign(offs[i % offs.length]) * Math.min(Math.abs(offs[i % offs.length]), room)
    return { sample, off, x: x - Math.sin(heading) * off, y: y + Math.cos(heading) * off, z, taken: false, shown: true }
  })
}

/** The race's lap backwards, by three ways of its own. From the foot of the plank over the towel, where the gull is, and along the
 *  duckboards; off their end and through the gap between the deckchair and the beach bag, across where the ball bounces and down the far
 *  side of the lilo; up the slab on to the rocks and between the pools, where the crab is; down to the water's edge and along it among
 *  boulders, in and out of the waves; up to the slate and into the sandcastle by its back door, round the keep on the side the race does
 *  not use, and out over the drawbridge; up the beach and round the driftwood log, down to the shallows; and up the whole of the
 *  groyne from its foot in the sea, over the fish boxes and down the plank. */
const trail: Turn[] = [
  // The plank's foot, the towel and the duckboards.
  [-1000, -1417],
  // Off the side of the duckboards and through the gap between the deckchair and the beach bag.
  [1822, -1417, 110],
  // Square across the ball's alley by the race's own road, round the end of the lilo, over the wrack line and up the slab.
  [1822, -708, 110], [2262, -708, 200], [2262, 769, 0],
  // Over the rocks between the two pools and down to the water's edge, as the race comes up.
  [2262, 927, 150], [1146, 927], [-20, 927, 0],
  // Up to the slate, through the sandcastle on the sea's side of the keep, and out over the drawbridge.
  [-109, 927, 110], [-109, 420, 0], [-109, 300, 90], [-409, 300], [-530, 300, 70], [-575, 415, 120], [-708, 492, 140], [-841, 415, 120], [-886, 300, 70], [-1276, 300],
  // Up the beach past the end of the driftwood log, round the top of it, back down through the gap between its other end and the
  // groyne, and across to the shallows and the foot of the groyne.
  [-1400, 300, 90], [-1400, -260, 190], [-2180, -260, 160], [-2180, 250, 150], [-1950, 560, 170], [-1950, 927, 170], [-2303, 927, 0], [-2425, 927, 105], [-2425, 665, 0],
  // The groyne, the fish boxes and the plank.
  [-2425, -1417, 105], [-2015, -1417],
]
/** The slab off the rocks to the wrack line is a drop at its top, for the race coming down. Both of these go up: by a board of their own. */
const upTheSlab: Board = { from: [2262, -6, .5], to: [2262, 172, 55.2], half: 84 }
const shellTrail = () => {
  const made = lay(trail, {
    boards: [upTheSlab],
    from: [-1090, -1417],
    // The way round the driftwood log is kerbed on the outside of its bends.
    kerbs: (x, y) => x < -1300 && y < 520 && x > -2300,
    // No wider than the gap.
    half: (x, y) => x > 1700 && y < -850 ? 60 : undefined,
    // Boulders along the water's edge, on one side and then the other: across the road from a shell where there is one.
    rocks(points, half) {
      const laid = shells(points, half), rocks: Rock[] = []
      let side = 1, last = -99
      points.forEach(([x, y, z], i) => {
        if (y < 900 || x > 1080 || x < 30 || i - last < 10) return
        const shell = laid.find(({ sample }) => Math.abs(sample - i) < 6), a = points[i - 1], b = points[i + 1], heading = Math.atan2(b[1] - a[1], b[0] - a[0])
        side = shell ? -Math.sign(shell.off) : -side
        const out = side * (half[i] - 60)
        rocks.push({ x: x - Math.sin(heading) * out, y: y + Math.cos(heading) * out, z, r: 34 })
        last = i
      })
      return rocks
    },
  })
  /** events.ts lays these in place of its own. */
  return { ...made, pickups: shells(made.track.points, made.edges) }
}

// ---------------------------------------------------------------- the tide: from one piece of high ground to the next
/** Along the water's edge the sea comes and goes as well, and would carry a car off a mound: so there the high ground is three walks
 *  on posts, each with a board up to it and a board down, and the middle one over the channel that fills the moat. */
const walk = (from: number, to: number, down = .5): Board[] => { const y = 927, high = 44, slope = 175, way = Math.sign(to - from)
  return [{ from: [from, y, .5], to: [from + slope * way, y, high], half: 72, over: true }, { from: [from + slope * way, y, high], to: [to - slope * way, y, high], half: 72, over: true }, { from: [to - slope * way, y, high], to: [to, y, down], half: 72, over: true }] }
const walks = [...walk(770, 70), ...walk(-410, -1080), ...walk(-1540, -2045, 3)]
/** The duckboards stand clear of the sand, and the wave runs under them. */
export const tideDecks = beach.hazards.boards.filter(board => board.loose).map(({ x, y, halfX, halfY }) => ({ x, y, halfX, halfY }))

/** Down the plank, over the towel and along the duckboards; round the deckchair and back along the ball's alley, all against the race; then
 *  off over the dry sand above the flip-flops, down past the sand pies, and round to the drawbridge from the dune's side; through the
 *  sandcastle and out down the slate; straight on along the top of the damp sand to the wrack line, and up the slab on to the rocks;
 *  between the pools, down to the water's edge, and all the way along it under the castle to the shallows; and home up the groyne. */
const loop: Turn[] = [
  [-1000, -1417], [2262, -1417, 150], [2262, -708, 150], [1280, -708, 0],
  // Over the dry sand: above the flip-flops, down between the sand pies and the cool box.
  [1000, -780, 300], [760, -1110, 200], [-285, -1110, 200], [-285, -330, 200], [-900, -330, 240], [-1362, 0, 260], [-1362, 300, 80],
  // The drawbridge, the keep on the sea's side, and the slate.
  [-886, 300, 70], [-841, 415, 120], [-708, 492, 140], [-575, 415, 120], [-530, 300, 70], [-409, 300], [-200, 300, 0],
  // Along the top of the damp sand, up to the wrack line, and on to the rocks by the slab.
  [150, 215, 260], [1420, 215, 0], [1700, -82, 240], [2262, -82, 75], [2262, 769, 0],
  [2262, 927, 150], [1146, 927], [-1436, 927, 0], [-2303, 927, 0], [-2425, 927, 105], [-2425, 665, 0],
  [-2425, -1417, 105], [-2015, -1417],
]
const tideLoop = () => lay(loop, { from: [1240, -1417], boards: [upTheSlab, ...walks], kerbs: (x, y) => y < -850 && y > -1300 && x < 1000 || x < -600 && y < 120 && y > -500 })

export const beachLayouts: RoomLayouts = { task: shellTrail, boss: tideLoop }
