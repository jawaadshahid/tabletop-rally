// What gets in the way on the Beach, and how its different grounds feel. art/beach/build-beach.mjs places it all. The sea, the spray
// over the groyne, the razor clams, the jellyfish, the gull, the crab and the wind run off one clock that repeats every `beachCycle` seconds.
// What cars change (the ball's place) and where chance sends the clam and the gull stand in the same `clock`, a few plain numbers,
// so that a room's server can decide it for everyone.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { knockOff } from '../garage/gym.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld, GarageZone } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
export type BeachHazards = {
  /** The water's edge when the sea has drawn right back (`low`) and when the biggest wave is right up (`high`): y on the plan, the
   *  sea being where y is greater. Waves run between x `from` and `to`. `spray` is where each one bursts over the groyne's foot. */
  sea: { low: number; high: number; from: number; to: number; spray: GarageZone }
  /** Everywhere on the wet sand that a razor clam may squirt. */
  squirts: Spot[]
  /** Where a wave may leave the jellyfish, how big its bell is, how far from a car's side a tentacle takes hold, and how far out to
   *  sea (y on the plan) it is when it comes and when it has gone. */
  jelly: { spots: Spot[]; radius: number; reach: number; out: number }
  /** Where the gull stands, how big its beak is, and the spots on the towel it pecks at. */
  gull: Spot & { radius: number; spots: Spot[] }
  crab: { from: Spot; to: Spot; radius: number }
  /** Where the wind blows, and which way. */
  wind: GarageZone & { way: [number, number] }
  ball: { from: Spot; to: Spot; radius: number }
  /** Where boards lie across the road, how far apart, and which way along it they follow each other. Cars rattle over them. */
  boards: (GarageZone & { every: number; along: 'x' | 'y'; loose: boolean })[]
  /** Only to look at: the flag on the sandcastle's keep, and the channel the sea runs up to its moat. */
  flag: Spot
  channel: [number, number][]
}
export type BeachClock = {
  time: number
  /** How far the ball is off its usual path, and how fast that changes. */
  ball: { x: number; y: number; vx: number; vy: number }
  /** Which of its spots the clam squirts from in this turn, and where it did in the one before: -1 for nowhere. */
  squirts: [now: number, was: number]
  /** Which of its spots the gull pecks at in this turn, and where it did before. */
  gull: [now: number, was: number]
  /** Which of its spots this wave brings the jellyfish to, and whom it has hold of: a bit for each driver's place, the first being 1. */
  jelly: number
  held: number
  /** How far along the beach it has gone from that spot after somebody. */
  creep: number
}
export const beachCycle = 24
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
export const smoothstep = smooth

// ---------------------------------------------------------------- where everything is at a moment
export const waveEvery = 8
/** A wave runs up fast and slows, hangs, slides back, and leaves the sand bare for a while. */
export const waveRuns = 1.7, waveHangs = .45, waveDrains = 3.1
/** Every third wave is a big one: how much of the way up each of the three comes. */
const reaches = [.76, .9, 1]
/** The wave at this moment: which of the three it is, how far up the sand its edge has come (0 drawn back, 1 right up) and how
 *  fast that changes, per second. `runs` while it is on its way up. */
export function waveAt(time: number) {
  const t = (time % waveEvery + waveEvery) % waveEvery, turn = Math.floor(((time % beachCycle + beachCycle) % beachCycle) / waveEvery) % 3, reach = reaches[turn]
  if (t < waveRuns) { const u = t / waveRuns; return { turn, reach, up: 1 - (1 - u) ** 2.2, rate: 2.2 * (1 - u) ** 1.2 / waveRuns, runs: true, t } }
  if (t < waveRuns + waveHangs) return { turn, reach, up: 1, rate: 0, runs: false, t }
  const u = (t - waveRuns - waveHangs) / waveDrains
  if (u >= 1) return { turn, reach, up: 0, rate: 0, runs: false, t }
  return { turn, reach, up: 1 - smooth(u), rate: -6 * u * (1 - u) / waveDrains, runs: false, t }
}
/** No wave comes up the sand in a straight line: its edge is in rounded tongues with points between them, different for each of the
 *  three. As a share of the way up. beach-sea.ts draws the same. */
export function tongues(x: number, turn: number) {
  const arc = (v: number) => Math.sqrt(Math.sin(v) ** 2 + .05) - .667
  return .11 * arc(x * .00524 + turn * 2.4) + .06 * arc(x * .01153 + turn * 4.1 + 1.3) + .018 * Math.sin(x * .031 + turn * 1.7 + 2.2)
}
/** Where the water's edge is, along the line through x: y on the plan. Further up the beach is less. */
export function edgeAt({ sea }: BeachHazards, time: number, x: number) {
  const { up, reach, turn } = waveAt(time)
  return sea.low + (sea.high - sea.low) * up * (reach + tongues(x, turn))
}
/** How deep the water is here, in the layout's units of the way down the beach from its edge: 0 and less where it is dry. */
export function waterAt(spec: BeachHazards, time: number, x: number, y: number) {
  return x < spec.sea.from || x > spec.sea.to ? 0 : y - edgeAt(spec, time, x)
}
export const wetFor = 2.6
/** How wet the sand is here, 0 to 1: 1 under water, then drying once the wave has left it. */
export function wetAt(spec: BeachHazards, time: number, x: number, y: number) {
  if (x < spec.sea.from || x > spec.sea.to || y < spec.sea.high - 80) return 0
  for (let ago = 0; ago <= wetFor; ago += .2) if (y > edgeAt(spec, time - ago, x)) return 1 - ago / wetFor
  return 0
}
/** The spray over the groyne's foot: each wave strikes it as it comes in. How much of it is in the air, 0 to 1. */
export const sprayFrom = .35, sprayFor = .9
export function sprayAt(time: number) {
  const { t, reach } = waveAt(time), since = t - sprayFrom
  return since < 0 || since > sprayFor ? 0 : Math.sin(Math.PI * Math.min(1, since / sprayFor) ** .6) * reach
}
export const squirtEvery = 4
export const squirtWarns = 1.3, squirtFor = .55
/** The razor clam's turn: how far its hole has opened and bubbles as a warning, how high its jet stands (0 to 1), and the seconds
 *  since the jet began. */
export function squirtAt(time: number) {
  const t = time % squirtEvery, since = t - squirtWarns
  return { warn: since < 0 ? smooth(t / .4) : clamp(1 - (since - squirtFor) / .8), jet: since < 0 || since > squirtFor ? 0 : Math.sin(Math.PI * (since / squirtFor) ** .55), since }
}
const squirtApart = 150
/** Where it squirts next: anywhere but near where it just did, so that nobody can tell. */
export function nextSquirt({ squirts }: BeachHazards, now: number, random = Math.random, cars: readonly { x: number; y: number; z: number; vx: number; vy: number; phase: string }[] = []) {
  // One feels a car coming, and lets go as it passes over: the keyhole nearest to where it is heading.
  const felt = cars.flatMap(car => {
    const x = car.x + car.vx * (squirtWarns + .05), y = car.y + car.vy * (squirtWarns + .05), near = squirts.map((s, i) => ({ i, far: Math.hypot(s.x - x, s.y - y) })).sort((a, b) => a.far - b.far)[0]
    return car.phase === 'crashed' || car.z > 40 || near.far > squirtApart ? [] : [near.i]
  })
  if (felt.length) return felt[Math.floor(random() * felt.length)]
  const from = squirts[now], far = squirts.flatMap((s, i) => Math.hypot(s.x - from.x, s.y - from.y) < squirtApart ? [] : [i])
  return far[Math.floor(random() * far.length)]
}
/** The jellyfish: a wave brings it up the sand, it lies on the road with its tentacles up, and the sea takes it out again. Seconds into
 *  the wave: when it has come to rest, when its tentacles begin to rise, from when to when they take hold, and when it sets off back
 *  and is gone. */
const jellyRests = 1.35, jellyRises = 1
export const jellyFrom = 1.7, jellyTo = 4.1
const jellyLeaves = 2.9, jellyGone = 5.7
const jellySees = 160                            // units along the beach either side of where it lies that it means to grab over
const waveMeets = .4                              // s for a wave to reach the road
/** Where it is, how fast it goes up or down the beach, how high its tentacles are up (0 to 1) and how much of it is out of the water.
 *  `grabs` while they take hold of whoever comes near, and `holds` until it is out at sea. */
export function jellyAt({ jelly: { spots, out } }: Pick<BeachHazards, 'jelly'>, time: number, now: number, creep = 0) {
  const { x, y: rest, z } = spots[now] ?? spots[0], t = (time % waveEvery + waveEvery) % waveEvery
  const from = (t: number) => rest + (out - rest) * (t < jellyRests ? (1 - t / jellyRests) ** 2.2 : smooth((t - jellyLeaves) / (jellyGone - jellyLeaves)))
  return { x: x + creep, y: from(t), z, vy: (from(t + fixedStep) - from(t)) / fixedStep, up: smooth((t - jellyRises) / (jellyFrom - jellyRises)) * (1 - smooth((t - jellyTo) / .5)),
    out: smooth(t / .5) * (1 - smooth((t - jellyGone + .5) / .5)), grabs: t >= jellyFrom && t < jellyTo, holds: t >= jellyFrom && t < jellyGone, t }
}
/** Where the next wave leaves it: in the way of as many as it can of those driving along the water's edge, where the wave will have slowed them to by then, so braking,
 *  boosting or keeping to the top of the road saves them. With nobody coming, anywhere but where it just was. */
export function nextJelly({ jelly: { spots } }: BeachHazards, now: number, random = Math.random, cars: readonly { x: number; y: number; z: number; vx: number; vy: number; phase: string }[] = []) {
  const chased = cars.flatMap(car => {
    // At its own pace until the wave is round its wheels, and at a wade from then on.
    const x = car.x + car.vx * waveMeets + (Math.abs(car.vx) < 40 ? 0 : Math.sign(car.vx) * wadesAt * (jellyFrom + .1 - waveMeets)), far = spots.map(s => Math.abs(s.x - x))
    return car.phase === 'crashed' || car.z > 40 || Math.abs(car.y - spots[0].y) > 220 || Math.min(...far) > 130 ? [] : [far]
  })
  if (chased.length) {
    // The most cars, and of the spots that catch as many, the one that lies nearest to them all.
    const worth = spots.map((_, i) => chased.reduce((sum, far) => sum + (far[i] < jellySees ? 10 - far[i] / jellySees : 0), 0))
    return worth.indexOf(Math.max(...worth))
  }
  const other = spots.flatMap((_, i) => i === now ? [] : [i])
  return other[Math.floor(random() * other.length)]
}
export const gullEvery = 3
export const gullAims = .85, gullWarns = .95, gullHolds = .6
/** The gull's turn: `aim` goes from 0 to 1 as it draws its head back over the spot, `down` is how far its beak has come down
 *  (1 on the towel), and `struck` says that it has just hit. */
export function gullAt(time: number) {
  const t = time % gullEvery, since = t - gullAims - gullWarns
  const down = since < 0 ? 0 : since < .09 ? since / .09 : since < gullHolds ? 1 : clamp(1 - (since - gullHolds) / .35)
  return { aim: t < gullAims ? 0 : since < 0 ? smooth((t - gullAims) / gullWarns) : since < gullHolds ? 1 : clamp(1 - (since - gullHolds) / .5), down, struck: since >= .07 && since < .22, since }
}
/** How far off a car may be, in units along the towel, for the gull to go after it. */
const gullSees = 260
/** Where it pecks next. It goes for somebody on the towel, or about to be: it aims at where they will be when its beak comes down if
 *  they carry on as they are, so slowing, speeding up or changing sides saves them. With nobody there, anywhere but where it just did. */
export function nextPeck({ gull }: BeachHazards, now: number, random = Math.random, cars: readonly { x: number; y: number; z: number; vx: number; vy: number; phase: string }[] = []) {
  const xs = gull.spots.map(s => s.x), first = Math.max(...xs), last = Math.min(...xs)
  const chased = cars.flatMap(car => {
    const x = car.x + car.vx * (gullAims + gullWarns + .1), y = car.y + car.vy * (gullAims + gullWarns + .1) * .3
    if (car.phase === 'crashed' || car.z > 40 || Math.abs(car.y - gull.spots[0].y) > 200 || car.x < last - 60 || x > first + gullSees || x < last - gullSees) return []
    return [gull.spots.map((s, i) => ({ i, far: Math.hypot(s.x - x, s.y - y) })).sort((a, b) => a.far - b.far)[0].i]
  })
  if (chased.length) return chased[Math.floor(random() * chased.length)]
  const other = gull.spots.flatMap((_, i) => i === now ? [] : [i])
  return other[Math.floor(random() * other.length)]
}
export const crabEvery = 4
const crabRests = .6, crabWalks = crabEvery - crabRests, crabStarts = .35, crabSwivels = .2
/** The crab: always there, walking from one pool over the road to the other and back again for ever, at one steady pace, with a short rest
 *  at each end. `part` is how far over it is from `from` to `to`, `crossing` says that it is walking, and `claws` how high it holds them.
 *  It walks sideways, so it need not turn round: it keeps its face to whoever comes up on to the rocks in a race, a little towards where
 *  it is going. What it hits (below) and what is drawn and heard are all worked out from this. */
export function crabAt({ from, to }: BeachHazards['crab'], time: number) {
  const shifted = time + crabEvery / 2, back = Math.floor(shifted / crabEvery) % 2 === 1, t = shifted % crabEvery, walked = t - crabRests
  const pace = 1 / (crabWalks - crabStarts), left = crabWalks - walked
  const done = walked <= 0 ? 0 : walked < crabStarts ? pace * walked ** 2 / (2 * crabStarts) : left < crabStarts ? 1 - pace * left ** 2 / (2 * crabStarts) : pace * (walked - crabStarts / 2)
  const part = back ? 1 - done : done, swivel = crabSwivels * (2 * smooth(t / crabRests) - 1) * (back ? 1 : -1)
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, z: from.z, part, crossing: walked > 0,
    claws: .6 + (walked < 0 ? .4 * Math.sin(Math.PI * t / crabRests) : 0), heading: Math.atan2(from.y - to.y, from.x - to.x) - Math.PI / 2 + swivel }
}
export const gustEvery = 12
const gustFrom = 4, gustFor = 3.4, gustWarns = 1.3
/** The wind: how hard it blows, 0 to 1, and how much it has got up as a warning. */
export function gustAt(time: number) {
  const t = time % gustEvery
  return { blows: smooth((t - gustFrom) / .5) * (1 - smooth((t - gustFrom - gustFor) / .8)), warn: smooth((t - gustFrom + gustWarns) / gustWarns) * (1 - smooth((t - gustFrom - gustFor) / .8)) }
}
const ballRound = 4
/** The ball on its usual path, before any car has touched it: part of the way across, 0 to 1. The breeze never lets it lie: it goes
 *  to and fro over the road, and a gust of wind drives it harder. */
export function ballPart(time: number) {
  return .5 - .5 * Math.cos(2 * Math.PI * time / ballRound)
}
export function ballAt({ ball: { from, to, radius } }: BeachHazards, { time, ball }: Pick<BeachClock, 'time' | 'ball'>) {
  const p = ballPart(time), dx = to.x - from.x, dy = to.y - from.y, rate = (ballPart(time + fixedStep) - p) / fixedStep
  // It is light, and bounces as it goes: three times each way, highest in the middle of the road and in a gust.
  const hop = Math.abs(Math.sin(p * 3 * Math.PI)) * (26 + 22 * gustAt(time).blows) * Math.sin(Math.PI * p)
  return { x: from.x + dx * p + ball.x, y: from.y + dy * p + ball.y, z: radius + hop, vx: dx * rate + ball.vx, vy: dy * rate + ball.vy }
}
export const newClock = (): BeachClock => ({ time: 0, ball: { x: 0, y: 0, vx: 0, vy: 0 }, squirts: [0, -1], gull: [0, -1], jelly: 0, held: 0, creep: 0 })

/** Which board a car here is on, counted along the road, with how far over it the car is as the fraction. Nothing where there are none. */
export function boardAt({ boards }: BeachHazards, { x, y, z }: Spot) {
  const zone = boards.find(b => Math.abs(x - b.x) < b.halfX && Math.abs(y - b.y) < b.halfY && z > b.z0 && z < b.z1)
  return zone && { at: (zone.along === 'x' ? x - zone.x + zone.halfX : y - zone.y + zone.halfY) / zone.every, loose: zone.loose }
}

// ---------------------------------------------------------------- what they do to cars
/** Grip on each kind of ground, next to 1 on boards, towel and scraped sand. Soft sand also slows a car down: that is in the layout. */
export const grounds: Record<string, number> = { damp: .9, bank: .9, weed: .36, wrack: .6, rock: .92, castle: .9 }
const wetGrip = .5, awashGrip = .32
const awashAt = 26                                // units behind the water's edge at which it is over the wheels
const washHigh = 7                                // how high a wave stands on the sand (beach-sea.ts draws it so): what is higher is out of it
const carries = 3.4, carriesUp = .82, carriesBack = .66   // how fast a car takes up the water's speed, and how much of that speed
const wades = 1.5, wadesAt = 185                  // 1/s of speed lost in the water, down to this speed
const sprayPush = 2100, sprayTop = 235, sprayGrip = .3
const squirtRadius = 44, squirtHop = 205
const beakKnock = 150, peckHop = 215, peckTurn = 1.1, peckWide = 1.7
const jellyBreaks = .35                           // s of boost, all told, that tear a car free
const jellyFling = 380                            // units/s it then goes at, the way it points
const jellyClose = 50, jellyReels = 60            // it draws a car in to this many units from its middle, this many units/s
const jellyPull = 12, jellyTaut = 6               // 1/s: how fast a held car takes up its pace, and how hard the tentacles pull it in
const jellySlows = 150
const jellyChases = 190, jellyStrays = 220, jellyScents = 380   // units/s along the beach, how far from where it lay, and after whom
const crabKnock = 135, crabTurn = 1.25
const windPush = 520, windTop = 150
const rattlesFrom = 70, rattleSlows = .006, rattleTurns = .011, rattleShoves = 5   // over each slat: share of its speed lost, radians, units/s
const ballKnock = 170, ballShove = 95, ballGive = .8, ballStray = 190, ballSlows = .9, ballBack = 1.4
const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'

/** Throws a car up, with what is left of its speed over the ground. */
function hop(car: GarageCar, up: number, kind = 'floor') {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz: up, airborneFor: 0, peak: car.z, pitchAtTakeoff: car.pitch, launchKind: kind })
}
/** Slows a car towards a speed, never below it. */
function drag(car: GarageCar, rate: number, crawl: number) {
  const speed = Math.hypot(car.vx, car.vy)
  if (speed <= crawl) return
  const left = Math.max(crawl / speed, Math.exp(-rate * fixedStep))
  car.vx *= left
  car.vy *= left
}
/** How far something round is from a car's body. */
function apart(car: GarageCar, x: number, y: number) {
  const dx = x - car.x, dy = y - car.y, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - carHalfLength), Math.max(0, Math.abs(dy * cos - dx * sin) - carHalfWidth))
}
const within = (zone: GarageZone, { x, y, z }: Spot, more = 0) => Math.abs(x - zone.x) < zone.halfX + more && Math.abs(y - zone.y) < zone.halfY + more && z > zone.z0 - 6 && z < zone.z1
/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again. */
export function hazardFree(spec: BeachHazards, { x, y, z }: Spot) {
  const near = (p: Spot, reach: number) => Math.hypot(x - p.x, y - p.y) < reach + 24 && Math.abs(z - p.z) < 40, { sea, squirts, gull, crab, wind, ball } = spec
  const beside = (a: Spot, b: Spot) => { const t = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)); return Math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t) }
  if (z < 30 && x > sea.from && x < sea.to && y > sea.high + (sea.high - sea.low) * .2 - 30) return false
  if (within(sea.spray, { x, y, z }, 24) || within(wind, { x, y, z }, 24)) return false
  if (squirts.some(s => near(s, squirtRadius)) || gull.spots.some(s => near(s, gull.radius * peckWide))) return false
  return !(Math.abs(z - crab.from.z) < 40 && beside(crab.from, crab.to) < crab.radius + 30) && !(z < 60 && beside(ball.from, ball.to) < ball.radius + ballStray + 24)
}

/** `world` is the track's own, for what cars stand on. `random` decides where the clam and the gull strike next. */
export function beachHazards(spec: BeachHazards, world: GarageWorld, random = Math.random) {
  const clock = newClock(), { sea, squirts, jelly, gull, crab, wind, ball } = spec
  const had = new WeakMap<GarageCar, Map<string, number>>()
  const last = new WeakMap<GarageCar, { vx: number; vy: number }>(), slats = new WeakMap<GarageCar, number>()
  /** Has this car not had this within the last while? Notes it down if so. */
  function once(car: GarageCar, what: string, again: number) {
    const mine = had.get(car) ?? new Map<string, number>()
    had.set(car, mine)
    if ((mine.get(what) ?? 0) > 0) return false
    mine.set(what, again)
    return true
  }
  /** Lets the tyres change the car's way only so far in this step. Bumps and crashes, which are sudden, count in full. */
  function slide(car: GarageCar, grip: number) {
    const was = last.get(car)
    if (!was || grip >= 1) return
    const dx = car.vx - was.vx, dy = car.vy - was.vy
    if (Math.hypot(dx, dy) > 22) return
    // Only across the way it points: loose ground takes nothing off the engine or the brakes.
    const nx = -Math.sin(car.heading), ny = Math.cos(car.heading), aside = (dx * nx + dy * ny) * (1 - grip)
    car.vx -= aside * nx
    car.vy -= aside * ny
  }

  /** The duckboards lie loose on the sand: each slat gives a little, one way or the other, as a car comes on to it. The groyne's are
   *  bolted down, and only slow it. */
  function rattle(car: GarageCar) {
    const board = boardAt(spec, car), was = slats.get(car), now = board && Math.floor(board.at)
    if (now === undefined) { slats.delete(car); return }
    slats.set(car, now)
    const speed = Math.hypot(car.vx, car.vy)
    if (was === undefined || was === now || speed < rattlesFrom) return
    car.vx *= 1 - rattleSlows
    car.vy *= 1 - rattleSlows
    if (!board!.loose) return
    // Always the same way for the same slat, so that a driver can learn them.
    const gives = Math.sin(now * 12.9898) > 0 ? 1 : -1, share = Math.min(1, speed / 400)
    car.heading += gives * rattleTurns * share
    car.vx -= Math.sin(car.heading) * gives * rattleShoves * share
    car.vy += Math.cos(car.heading) * gives * rattleShoves * share
  }

  /** Whom the jellyfish has hold of: how long a tentacle is, how much boost they had a step ago, and how long they have boosted. */
  const caught = new Map<GarageCar, { leash: number; charge: number; extra: number; fought: number }>()
  function letGo(car: GarageCar) {
    caught.delete(car)
    car.caught = car.fends = undefined
  }
  /** It goes along the beach after the nearest car it has not had yet, whoever it is holding. Gives back how fast. */
  function chase(cars: GarageCar[]) {
    const it = jellyAt(spec, clock.time, clock.jelly, clock.creep)
    if (it.t < jellyRises || it.t >= jellyTo) return 0
    const prey = cars.filter(car => onGround(car) && !car.caught && car.z < 30 && !((had.get(car)?.get('jelly') ?? 0) > 0) && Math.hypot(car.x - it.x, car.y - it.y) < jellyScents)
      .sort((a, b) => Math.abs(a.x - it.x) - Math.abs(b.x - it.x))[0]
    if (!prey) return 0
    const most = jellyChases * fixedStep, lay = jelly.spots[clock.jelly].x, xs = jelly.spots.map(s => s.x), was = clock.creep
    // Never up on to the slabs at either end.
    const to = Math.max(Math.min(...xs), Math.min(Math.max(...xs), it.x + Math.max(-most, Math.min(most, prey.x - it.x)))) - lay
    clock.creep = Math.max(-jellyStrays, Math.min(jellyStrays, to))
    return (clock.creep - was) / fixedStep
  }
  /** It takes hold of a car that is near, draws it in and takes it out to sea, where the bed drops away and the car is lost like any
   *  other that goes in. Boost tears it loose, and so does using oil or a horn (power-ups.ts), or anything that throws it into the air. */
  function sting(car: GarageCar, it: ReturnType<typeof jellyAt>, vx: number) {
    const charge = car.charge ?? 1, extra = car.supercharge ?? 0
    let dx = car.x - it.x, dy = car.y - it.y, far = Math.hypot(dx, dy) || 1
    const held = caught.get(car), fends = car.fends
    car.fends = undefined
    if (!held) {
      if (it.grabs && car.z < 30 && !car.leaping && apart(car, it.x, it.y) < jelly.reach && once(car, 'jelly', jellyGone)) {
        caught.set(car, { leash: far, charge, extra, fought: 0 })
        car.caught = true
        clearDrift(car)
        noteHit(world, 'Jellyfish', 190, car)
        return
      }
      const hit = it.out > .5 && car.z < 30 && knockOff(car, { x: it.x, y: it.y, vx: 0, vy: it.vy, radius: jelly.radius })
      if (!hit) return
      // Its bell is soft: a car that gets past the tentacles pushes round it, slowly.
      car.x += hit.nx * hit.depth
      car.y += hit.ny * hit.depth
      noteHit(world, 'Jellyfish', hit.knock * .6, car)
      drag(car, 8, jellySlows)
      return
    }
    // Only a car that is boosting uses any up. Put back on the road, or gone past the sea's edge with it, a car is out of its reach.
    if (charge < held.charge || extra < held.extra) held.fought += fixedStep
    Object.assign(held, { charge, extra })
    if (!it.holds || car.leaping || far > held.leash + 120) return letGo(car)
    if (fends || held.fought >= jellyBreaks) {
      letGo(car)
      clearDrift(car)
      const pace = Math.max(jellyFling, Math.hypot(car.vx, car.vy))
      Object.assign(car, { vx: Math.cos(car.heading) * pace, vy: Math.sin(car.heading) * pace })
      noteHit(world, 'Jellyfish', 120, car)
      return
    }
    held.leash = Math.max(Math.min(held.leash, jellyClose), held.leash - jellyReels * fixedStep)
    const over = (held.leash - far) * jellyTaut, share = 1 - Math.exp(-jellyPull * fixedStep)
    dx /= far
    dy /= far
    car.vx += (vx + dx * over - car.vx) * share
    car.vy += (it.vy + dy * over - car.vy) * share
  }

  function stepBall(cars: GarageCar[], before: ReturnType<typeof ballAt>) {
    const own = clock.ball, away = Math.hypot(own.x, own.y)
    for (const car of cars) {
      if (car.phase === 'crashed' || car.z > 2 * ball.radius) continue
      const hit = knockOff(car, { ...before, radius: ball.radius })
      if (!hit) continue
      // It is light but as big as four cars: it goes flying, and the car is bounced aside.
      car.x += hit.nx * hit.depth * .5
      car.y += hit.ny * hit.depth * .5
      own.x -= hit.nx * hit.depth * .5
      own.y -= hit.ny * hit.depth * .5
      own.vx -= hit.nx * (hit.knock + 60) * ballGive
      own.vy -= hit.ny * (hit.knock + 60) * ballGive
      noteHit(world, 'Beach ball', hit.knock, car)
      if (hit.knock > 60 && once(car, 'ball', .6)) {
        car.vx += hit.nx * ballShove
        car.vy += hit.ny * ballShove
        drag(car, 60, ballKnock)
      }
    }
    own.x += own.vx * fixedStep
    own.y += own.vy * fixedStep
    const slow = Math.exp(-ballSlows * fixedStep)
    own.vx *= slow
    own.vy *= slow
    // It finds its way back to where it always rolls, and never strays far from that.
    const home = Math.exp(-ballBack * fixedStep * (gustAt(clock.time).blows > .2 ? .4 : 1))
    own.x *= home
    own.y *= home
    if (away > ballStray) {
      own.x *= ballStray / away
      own.y *= ballStray / away
      own.vx *= .9
      own.vy *= .9
    }
  }

  function step(cars: GarageCar[]) {
    const ballWas = ballAt(spec, clock), turnOf = (every: number) => Math.floor(clock.time / every)
    const clam = turnOf(squirtEvery), bird = turnOf(gullEvery), swell = turnOf(waveEvery)
    // On the exact step each time: sums that fall a hair short would show a turn's end as the next one's start.
    clock.time = Math.round((clock.time + fixedStep) / fixedStep) * fixedStep % beachCycle
    if (turnOf(squirtEvery) !== clam) clock.squirts = [nextSquirt(spec, clock.squirts[0], random, cars), clock.squirts[0]]
    if (turnOf(gullEvery) !== bird) clock.gull = [nextPeck(spec, clock.gull[0], random, cars), clock.gull[0]]
    if (turnOf(waveEvery) !== swell) Object.assign(clock, { jelly: nextJelly(spec, clock.jelly, random, cars), creep: 0 })
    // A car that is out of the race is let go of where it stands.
    for (const car of [...caught.keys()]) if (!cars.includes(car)) letGo(car)
    const crawl = chase(cars)
    const { time } = clock, adrift = jellyAt(spec, time, clock.jelly, clock.creep), wave = waveAt(time), spray = sprayAt(time), hole = squirts[clock.squirts[0]], jet = squirtAt(time), peck = gullAt(time), chip = gull.spots[clock.gull[0]]
    const nipper = crabAt(crab, time), gust = gustAt(time), flow = (sea.high - sea.low) * wave.rate
    for (const car of cars) {
      const mine = had.get(car)
      if (mine) for (const [what, left] of mine) mine.set(what, left - fixedStep)
      if (car.caught && !onGround(car)) letGo(car)
      if (car.phase === 'crashed') { last.delete(car); continue }
      if (onGround(car)) {
        const under = world.support(car.x, car.y, car.z), low = clamp(1 - car.z / washHigh)
        rattle(car)
        // The sea: a wave carries whoever it catches up the sand with it, and takes them back down as it drains.
        // It runs round whatever stands higher than it, and leaves a car up there alone: on the slab up to the rocks, say.
        const deep = low ? waterAt(spec, time, car.x, car.y) : 0, awash = clamp(deep / awashAt) * low, wet = low ? Math.max(awash, wetAt(spec, time, car.x, car.y) * .999 * low) : 0
        slide(car, Math.min(grounds[under?.kind ?? ''] ?? 1, awash > 0 ? wetGrip - (wetGrip - awashGrip) * awash : 1 - (1 - wetGrip) * wet))
        if (awash > 0) {
          const taken = flow * (wave.rate < 0 ? carriesBack : carriesUp), share = 1 - Math.exp(-carries * awash * fixedStep)
          car.vy += (taken - car.vy) * share * (Math.abs(taken) > Math.abs(car.vy) || Math.sign(taken) !== Math.sign(car.vy) ? 1 : 0)
          drag(car, wades * awash, wadesAt)
        }
        // The spray: over the groyne's foot as each wave strikes it, and off the far side goes whoever is in it.
        if (spray > .05 && within(sea.spray, car)) {
          const more = Math.max(0, Math.min(sprayPush * spray * fixedStep, sprayTop - car.vx))
          car.vx += more
          slide(car, sprayGrip)
        }
        // A razor clam squirts: up goes whoever is over its hole.
        if (hole && jet.jet > .2 && jet.since < .4 && Math.abs(car.z - hole.z) < 20 && apart(car, hole.x, hole.y) < squirtRadius && once(car, 'squirt', 1.2)) {
          hop(car, squirtHop, 'squirt')
          noteHit(world, 'Squirt', 120, car)
        }
        if (onGround(car)) sting(car, adrift, crawl)
        // The gull's beak: it throws whoever it comes down on, and is in the way while it is down.
        if (chip && peck.down > .5 && Math.abs(car.z - chip.z) < 20) {
          if (peck.struck && apart(car, chip.x, chip.y) < gull.radius * peckWide && once(car, 'peck', 1.5)) {
            car.heading += (random() < .5 ? -1 : 1) * peckTurn
            drag(car, 200, 110)
            hop(car, peckHop, 'peck')
            noteHit(world, 'Gull', 200, car)
          } else {
            const hit = knockOff(car, { ...chip, vx: 0, vy: 0, radius: gull.radius })
            if (hit) {
              car.x += hit.nx * hit.depth
              car.y += hit.ny * hit.depth
              noteHit(world, 'Gull', hit.knock, car)
              drag(car, hit.knock > 60 ? 30 : 0, beakKnock)
            }
          }
        }
        // The crab nips: it turns whoever runs into it half round, and gives no ground.
        if (Math.abs(car.z - nipper.z) < 20) {
          const hit = knockOff(car, { x: nipper.x, y: nipper.y, vx: 0, vy: 0, radius: crab.radius })
          if (hit) {
            car.x += hit.nx * hit.depth
            car.y += hit.ny * hit.depth
            noteHit(world, 'Crab', hit.knock, car)
            if (hit.knock > 40 && once(car, 'crab', 1.2)) {
              car.heading += Math.sign(hit.nx * Math.sin(car.heading) - hit.ny * Math.cos(car.heading) || 1) * crabTurn
              drag(car, 200, crabKnock)
            }
          }
        }
      }
      // The wind takes a car in the air as well as one on the ground.
      if (gust.blows > .02 && within(wind, car)) {
        const [wx, wy] = wind.way, with_ = car.vx * wx + car.vy * wy, more = Math.max(0, Math.min(windPush * gust.blows * fixedStep, windTop * gust.blows - with_))
        car.vx += more * wx
        car.vy += more * wy
      }
      last.set(car, { vx: car.vx, vy: car.vy })
    }
    stepBall(cars, ballWas)
    for (const car of cars) if (last.has(car)) last.set(car, { vx: car.vx, vy: car.vy })
  }
  /** As everyone finds it when a round starts. The clock runs on: it is only what cars have changed that is put right. */
  function settle() {
    clock.ball = newClock().ball
    for (const car of [...caught.keys()]) letGo(car)
  }
  return { clock, step, settle }
}
