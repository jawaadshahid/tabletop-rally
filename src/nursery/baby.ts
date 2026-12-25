// What the baby in the crib does: it naps, sits, crawls to one side or another, lies down against the bars and reaches out for cars.
// Nothing a car does changes that. It all follows from a seed and the time since the start, so everyone in a room sees the same baby
// and nobody can learn it by heart. How it moves to do these things is drawn by baby-rig.ts.
type Spot = { x: number; y: number; z: number }
type Way = [number, number]
/** A place where the hand can come down on the road beside the crib: `rail` is where the arm comes out, `out` and `ahead` which way
 *  that is and which way cars go. The hand comes down at `grab`, and leaves a car at `put`. */
export type BabySpot = { side: string; rail: Way; out: Way; ahead: Way; grab: Spot; put: Spot }
export type BabySpec = { floor: number; pen: { x0: number; y0: number; x1: number; y1: number }; radius: number; spots: BabySpot[] }
/** Where it is: the middle of its chest over the mattress, and which way it faces; lying down, that is where its head points. */
export type BabyPlace = { x: number; y: number; heading: number }
export type BabyAct = { kind: 'sit' | 'nap' | 'crawl' | 'reach'; from: number; long: number; a: BabyPlace; b: BabyPlace
  /** Reaching: at each of these spots in turn, with its right arm (1) or its left (-1). */
  spots: { spot: BabySpot; place: BabyPlace }[]; arm: 1 | -1 }

const metre = 545
export const crawlSpeed = .34 * metre
/** s it takes to get on to its hands and knees and to settle again, half at each end of a crawl. */
export const crawlRests = 1.5
/** Reaching: s to lie down, for each go at a car, and to get up again. Within a go: hand out, hanging open over the road, down, up. */
export const lieDown = .9, eachGo = 4.5, getUp = .5
export const go = { out: .55, down: 1.65, up: 3.2, in: 3.85, along: 4.25 }
/** Its shoulders, lying on its front: how far inside the bars, over the mattress, and to either side of its chest. */
export const shoulder = { inside: 24, high: 41, wide: 42 }

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
export const turnBy = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** How it lies to reach out at this spot: along the bars, its near shoulder up against them and its head just clear. */
export function lying(pen: BabySpec['pen'], { rail, out, ahead }: BabySpot, facing?: number): { place: BabyPlace; arm: 1 | -1 } {
  const tries = [1, -1].map(way => {
    const lean = -.06, hx = ahead[0] * way * Math.cos(lean) + out[0] * Math.sin(lean), hy = ahead[1] * way * Math.cos(lean) + out[1] * Math.sin(lean), heading = Math.atan2(hy, hx)
    const arm = (-hy * out[0] + hx * out[1] > 0 ? 1 : -1) as 1 | -1
    // The shoulder is between where the hand takes a car and where it leaves it.
    const sx = rail[0] - out[0] * shoulder.inside + ahead[0] * 11, sy = rail[1] - out[1] * shoulder.inside + ahead[1] * 11
    const place = { x: sx + hy * arm * shoulder.wide, y: sy - hx * arm * shoulder.wide, heading }
    // Room for its head in front of it and its legs behind.
    const ends = [[place.x + hx * 120, place.y + hy * 120], [place.x - hx * 255, place.y - hy * 255]]
    const room = Math.min(...ends.flatMap(([x, y]) => Math.abs(ahead[0]) > .5 ? [x - pen.x0, pen.x1 - x] : [y - pen.y0, pen.y1 - y]))
    return { place, arm, room }
  })
  // Whichever way there is room for; if there is for both, the way it need turn least.
  const [a, b] = tries, enough = 24, turn = (p: BabyPlace) => Math.abs(turnBy(facing ?? 0, p.heading))
  if (facing !== undefined && a.room > enough && b.room > enough) return turn(a.place) < turn(b.place) ? a : b
  return a.room >= b.room ? a : b
}

/** How it crawls from one place to another: it turns the way it is going as it sets off, and to how it means to end up as it
 *  arrives. Seconds for each of those turns, for the crossing between, and for it all; and which way it faces on the way. */
export function crossing(a: BabyPlace, b: BabyPlace) {
  const far = Math.hypot(b.x - a.x, b.y - a.y), there = far > 110 ? Math.atan2(b.y - a.y, b.x - a.x) : b.heading, first = turnBy(a.heading, there), last = turnBy(there, b.heading)
  const setOff = Math.abs(first) * .9, arrive = Math.abs(last) * .9, over = Math.max(far / crawlSpeed * 1.2, (setOff + arrive) / 2, .5)
  return { far, there, first, last, setOff, arrive, over, all: over + (setOff + arrive) / 2 }
}

const seconds = (acts: BabyAct[]) => acts.length ? acts.at(-1)!.from + acts.at(-1)!.long : 0
/** The whole of its day, made up as far as it is asked for. */
export function babyLife(spec: BabySpec, seed: number) {
  let r = (seed ^ 0x5bd1e995) >>> 0
  const random = () => { r = r + 0x6d2b79f5 >>> 0; let t = Math.imul(r ^ r >>> 15, 1 | r); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const between = (a: number, b: number) => a + (b - a) * random(), { pen, spots } = spec, sides = [...new Set(spots.map(s => s.side))]
  const middle = (): BabyPlace => ({ x: between(pen.x0 * .62 + pen.x1 * .38, pen.x0 * .3 + pen.x1 * .7), y: between(pen.y0 * .56 + pen.y1 * .44, pen.y0 * .4 + pen.y1 * .6), heading: Math.PI / 2 + between(-.9, .9) })
  const acts: BabyAct[] = []
  let at: BabyPlace = { ...middle(), heading: Math.PI / 2 }, side = '', since = 0
  const add = (kind: BabyAct['kind'], long: number, to = at, more: Partial<BabyAct> = {}) => { acts.push({ kind, from: seconds(acts), long, a: at, b: to, spots: [], arm: 1, ...more }); at = to }
  const crawl = (to: BabyPlace) => add('crawl', crawlRests + crossing(at, to).all, to)
  add('sit', between(1.5, 2.5))
  function more() {
    side = sides.filter(s => s !== side)[Math.floor(random() * (sides.length - (side ? 1 : 0)))]
    const here = spots.filter(s => s.side === side), goes = random() < .5 ? 5 : 4
    let i = Math.floor(random() * here.length)
    const visit = Array.from({ length: goes }, () => { const spot = here[i], { place, arm } = lying(pen, spot, at.heading); i = clamp(i + (random() < .5 ? -1 : 1), 0, here.length - 1); return { spot, place, arm } })
    // It lies the same way round for all of them.
    const [{ arm }] = visit, stay = visit.filter(v => v.arm === arm)
    crawl(stay[0].place)
    add('reach', lieDown + stay.length * eachGo + getUp, stay.at(-1)!.place, { spots: stay, arm })
    since++
    const next = random()
    // Mostly it goes straight to the next side. Now and then it sits up for a moment, and seldom it naps.
    if (since > 5 || since > 2 && next < .15) { crawl(middle()); add('nap', between(6, 8)); since = 0 } else { crawl(middle()); if (next < .6) add('sit', between(2.2, 3.6)) }       // by way of the middle, or its feet would go through the bars
  }
  function actAt(time: number) {
    while (seconds(acts) <= time) more()
    let i = acts.length - 1
    while (i > 0 && acts[i].from > time) i--
    return { act: acts[i], before: acts[i - 1] as BabyAct | undefined, t: time - acts[i].from }
  }
  return { actAt }
}
export type BabyLife = ReturnType<typeof babyLife>

const mix = (a: Spot, b: Spot, k: number, rise = 0): Spot => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k + rise * Math.sin(Math.PI * k) })
const hover = 52
/** The hand that reaches out, while it does: it comes out open over the road and hangs there, comes down, feels about, and goes back. */
export function handAt(spec: BabySpec, life: BabyLife, time: number) {
  const { act, t } = life.actAt(time), k = Math.floor((t - lieDown) / eachGo)
  if (act.kind !== 'reach' || t < lieDown || k >= act.spots.length) return undefined
  const { spot } = act.spots[k], s = t - lieDown - k * eachGo, { rail, out, grab } = spot
  const rest = { x: rail[0] + out[0] * 14, y: rail[1] + out[1] * 14, z: spec.floor + 26 }, over = { ...grab, z: grab.z + hover }, low = { ...grab, z: grab.z + 13 }
  const at = s < go.out ? mix(rest, over, smooth(s / go.out), 12) : s < go.down ? { ...over, x: over.x + 3 * Math.sin(s * 9), y: over.y + 2 * Math.sin(s * 7) }
    : s < go.up ? mix(over, low, smooth((s - go.down) / .14)) : mix(low, rest, smooth((s - go.up) / (go.in - go.up)), 30)
  return { ...at, spot, open: s < go.down ? smooth(s / go.out) : s < go.up ? .35 + .25 * Math.sin(s * 11) : .3 * smooth((s - go.up) / .5), warning: s < go.down + .08, grabbing: s >= go.down + .08 && s < go.up }
}
/** How many of the monitor's five lights are on: one while it naps, all of them while its hand is out. */
export function monitorLights(life: BabyLife, time: number) {
  const { act, t } = life.actAt(time)
  return act.kind === 'nap' ? 1 : act.kind === 'sit' ? 2 : act.kind === 'crawl' ? 3 : t < lieDown || t > act.long - getUp ? 4 : 5
}
