// What the baby in the crib does: it naps, sits, crawls to one side or another, lies down against the bars and reaches out for cars.
// It all follows from a seed and the time since the start, so everyone in a room sees the same baby and nobody can learn it by heart.
// One thing a car does changes it: the lullaby (hazards.ts), which sends it to sleep for a while. How it moves to do these things is drawn by baby-rig.ts.
type Spot = { x: number; y: number; z: number }
type Way = [number, number]
/** A place where the hand can reach out over the road beside the crib: `rail` is where the arm comes out, `out` and `ahead` which way
 *  that is and which way cars go. The hand drifts about over `grab`, and leaves a car at `put`. */
export type BabySpot = { side: string; rail: Way; out: Way; ahead: Way; grab: Spot; put: Spot }
export type BabySpec = { floor: number; pen: { x0: number; y0: number; x1: number; y1: number }; radius: number; spots: BabySpot[] }
/** Where it is: the middle of its chest over the mattress, and which way it faces; lying down, that is where its head points. */
export type BabyPlace = { x: number; y: number; heading: number }
export type BabyAct = { kind: 'sit' | 'nap' | 'crawl' | 'reach'; from: number; long: number; a: BabyPlace; b: BabyPlace
  /** Reaching: at each of these spots in turn, with its right arm (1) or its left (-1). */
  spots: { spot: BabySpot; place: BabyPlace }[]; arm: 1 | -1
  /** Sitting: s into it that something beside it goes bang, as in the campaign: it jumps, and then claps. */
  jolt?: number
  /** Crawling after something that moves, as the campaign's baby does, rather than from `a` to `b`: where it is now, and where it was after so many metres. */
  path?: { at(t: number): { place: BabyPlace; gone: number; going: number; ahead: number; settled: number }; where(gone: number): BabyPlace; over?(): Over } }
/** How the campaign's baby gets over things, in units: all of it tipped head down by so many radians and raised so far over the mattress
 *  (or floor) of its spec, `under` how high what lies at a spot is, and how much of its hands is still on the edge at `y` it lets itself down from. */
export type Over = { tip: number; rise: number; under(x: number, y: number): number; holds?: { much: number; y: number } }

const metre = 545
export const crawlSpeed = .34 * metre
/** s it takes to get on to its hands and knees and to settle again, half at each end of a crawl. */
export const crawlRests = 1.5
/** Reaching: s to lie down, for each go at a car, and to get up again. Within a go: hand out, after cars, on its way back in, in. */
export const lieDown = .9, eachGo = 4.5, getUp = .5
export const go = { out: .55, hunts: 1.2, back: 3.05, in: 3.85 }
/** Its shoulders, lying on its front: how far inside the bars, over the mattress, and to either side of its chest. */
export const shoulder = { inside: 24, high: 41, wide: 42 }

/** A lullaby: s from its start until the baby wakes again, which is long enough to drive from the button to past the crib; and s until there can be another. */
export const calm = 18, lullabyAgain = 40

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
/** The whole of its day, made up as far as it is asked for. `lulls`: when the last two lullabies began. What it does after one follows
 *  from the seed and that moment alone, so nobody needs to be told of any before those. */
export function babyLife(spec: BabySpec, seed: number, lulls: readonly number[] = []) {
  let r = (seed ^ 0x5bd1e995) >>> 0
  const random = () => { r = r + 0x6d2b79f5 >>> 0; let t = Math.imul(r ^ r >>> 15, 1 | r); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const between = (a: number, b: number) => a + (b - a) * random(), { pen, spots } = spec, sides = [...new Set(spots.map(s => s.side))]
  const middle = (): BabyPlace => ({ x: between(pen.x0 * .62 + pen.x1 * .38, pen.x0 * .3 + pen.x1 * .7), y: between(pen.y0 * .56 + pen.y1 * .44, pen.y0 * .4 + pen.y1 * .6), heading: Math.PI / 2 + between(-.9, .9) })
  /** It always naps in the same place. */
  const bed: BabyPlace = { x: (pen.x0 + pen.x1) / 2, y: (pen.y0 + pen.y1) / 2, heading: Math.PI / 2 }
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
    if (since > 5 || since > 2 && next < .15) { crawl(bed); add('nap', between(6, 8)); since = 0 } else { crawl(middle()); if (next < .6) add('sit', between(2.2, 3.6)) }       // by way of the middle, or its feet would go through the bars
  }
  function indexAt(time: number) {
    while (seconds(acts) <= time) more()
    let i = acts.length - 1
    while (i > 0 && acts[i].from > time) i--
    return i
  }
  // A lullaby: it finishes what it is in the middle of, so that nothing jumps, takes its hand in, crawls to its bed and naps until the calm is over.
  for (const time of lulls) {
    const i = indexAt(time), act = acts[i], wakes = time + calm
    acts.length = i + 1
    if (act.kind === 'nap') act.long = wakes - act.from
    else {
      if (act.kind === 'reach') {
        // The car or the bit of air it is after, and the next one only if it is on its way there already.
        const t = time - act.from - lieDown, k = Math.max(0, Math.floor(t / eachGo)), spots = act.spots.slice(0, k + (t - k * eachGo > go.in ? 2 : 1))
        Object.assign(act, { spots, long: lieDown + spots.length * eachGo + getUp, b: spots.at(-1)!.place })
      }
      at = act.b
      if (at !== bed) crawl(bed)
      add('nap', wakes - seconds(acts))
    }
    at = bed
    side = ''
    since = 0
    r = (seed ^ Math.imul(Math.round(time * 1000), 0x9e3779b1)) >>> 0
  }
  function actAt(time: number) {
    const i = indexAt(time)
    return { act: acts[i], before: acts[i - 1] as BabyAct | undefined, t: time - acts[i].from }
  }
  return { actAt }
}
/** `sucks`: since when it has had its dummy in its mouth, which only the campaign's baby ever does. */
export type BabyLife = ReturnType<typeof babyLife> & { sucks?: number }

const mix = (a: Spot, b: Spot, k: number, rise = 0): Spot => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k + rise * Math.sin(Math.PI * k) })
/** The hand hangs this high over the road, and wanders this far along it and across it; `middle` is how far along from `grab` it does so. */
const hover = { high: 50, along: 48, across: 11, middle: 21 }
/** How far from the hand a car is in danger, and how far from the bars the arm still gets hold of one: the far side of the road is always free. */
const danger = { round: 58, out: 145 }
/** A number from 0 to 1 that depends only on n. */
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/** The hand that reaches out, while it does. It comes out open over the road and drifts about there, never the same way twice, until it
 *  goes back in. It is after whatever comes near for as long as it is `grabbing`; `quick` is how many s a car has to be near before it snatches. */
export function handAt(spec: BabySpec, life: BabyLife, time: number) {
  const { act, t } = life.actAt(time), k = Math.floor((t - lieDown) / eachGo)
  if (act.kind !== 'reach' || t < lieDown || k >= act.spots.length) return undefined
  const { spot } = act.spots[k], s = t - lieDown - k * eachGo, { rail, out, ahead, grab } = spot, mood = Math.round(act.from * 100) + k * 7.3
  const [a, b, c, d] = [0, 1, 2, 3].map(i => chance(mood + i * 1.7)), turn = 2 * Math.PI
  const along = hover.middle + hover.along * (.7 * Math.sin(s * (1.5 + a) + b * turn) + .3 * Math.sin(s * (3.4 + b) + c * turn)), across = hover.across * Math.sin(s * (2 + c) + d * turn)
  const over = { x: grab.x + ahead[0] * along + out[0] * across, y: grab.y + ahead[1] * along + out[1] * across, z: grab.z + hover.high + 5 * Math.sin(s * 3.1 + a * turn) }
  const rest = { x: rail[0] + out[0] * 14, y: rail[1] + out[1] * 14, z: spec.floor + 26 }
  const at = s < go.out ? mix(rest, over, smooth(s / go.out), 12) : s < go.back ? over : mix(over, rest, smooth((s - go.back) / (go.in - go.back)), 14)
  return { ...at, spot, open: s < go.back ? smooth(s / go.out) * (.88 + .12 * Math.sin(s * 7 + d * turn)) : .88 - .5 * smooth((s - go.back) / .5), warning: s < go.hunts, grabbing: s >= go.hunts && s < go.back, quick: .02 + .13 * d }
}
/** Is a car here near enough to this hand to be snatched? */
export function inDanger(hand: NonNullable<ReturnType<typeof handAt>>, car: Spot) {
  const { rail, out, grab } = hand.spot
  return Math.abs(car.z - grab.z) < 40 && Math.hypot(car.x - hand.x, car.y - hand.y) < danger.round && (car.x - rail[0]) * out[0] + (car.y - rail[1]) * out[1] < danger.out
}
/** The button by the monitor: whether it is `ready`, how much of the calm is `left` (1 to 0), how far it is on the way to being ready
 *  again, and the seconds `since` the lullaby began. */
export function lullabyAt(lulls: readonly number[], time: number) {
  const since = time - (lulls.at(-1) ?? -Infinity)
  return { since, ready: since >= lullabyAgain, left: clamp(1 - since / calm), back: clamp((since - calm) / (lullabyAgain - calm)) }
}
