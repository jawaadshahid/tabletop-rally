// What gets in the way in the Bedroom. art/bedroom/build-bedroom.mjs places it all. Everything runs off one clock that starts with
// the race, and whoever is asleep in the bed off that and a seed (sleeper.ts). Cars change the rest: where the hamster's ball has been
// knocked to, how far the wardrobe's door has swung, which balls of dust they have driven off with, and what the snake and the dart
// blaster are after. That is all a room has to send.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { boostedMost, clearDrift, fixedStep } from '../driving.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageCourse, GarageWorld } from '../garage/garage-physics.ts'
import { knockOff } from '../garage/gym.ts'
import { alarmAt, armLong, duvetAt, duvetOver, duvetTop, framesOf, headOf, joints, poised, sleeperLife, smooth } from './sleeper.ts'
import type { BedSpec, Duvet, Leaving, SleeperSpec } from './sleeper.ts'

type Spot = { x: number; y: number; z: number }
type Way = [number, number]
export type BedroomHazards = {
  bed: BedSpec
  sleeper: SleeperSpec
  pillow: { x0: number; y0: number; x1: number; y1: number; z: number }
  /** Behind the pillow: where the hand comes down. */
  phone: Spot & { long: number; wide: number; turn: number }
  /** The wardrobe's door, at its hinge: shut it lies to the left of that, along the wardrobe. */
  door: Spot & { wide: number; thick: number; high: number }
  sticky: Spot & { rx: number; ry: number; turn: number }
  /** Round and round by these corners. */
  hamster: { radius: number; path: Way[] }
  dust: (Spot & { radius: number })[]
  /** On the desk, lying in the road. */
  keyboard: { x0: number; y0: number; x1: number; y1: number; z: number }
  /** On its tripod: `aim` is the way it points at rest, `muzzle` how far in front of its middle the darts leave it and `reach` how far they fly at most. */
  blaster: Spot & { muzzle: number; reach: number; aim: number }
  /** The computer's fans, blowing to the right across the desk. */
  fans: Spot & { reach: number; wide: number }
  /** The snake: how long and how thick it is, and the loop it goes round its tank by; the middle of the road through the tank, and the tank. */
  snake: { long: number; radius: number; path: Way[]; lane: number; tank: { x0: number; y0: number; x1: number; y1: number; high: number } }
  /** The can of body spray, spurting to the left down the back lane. */
  spray: Spot & { reach: number; wide: number }
}
/** `time` is the seconds since the start and `seed` what the sleeper's night comes from. `ball` is how far the hamster's ball is off its path, and how fast that
 *  changes; `door` how far the wardrobe's door stands open, in radians; `dust` which balls of fluff are gone until they gather again. */
export type BedroomClock = { time: number; seed: number; ball: { x: number; y: number; vx: number; vy: number }; door: number; dust: boolean[]; snake: SnakeState; gun: GunState }
/** The snake: how far round its loop its nose has come, when it last drew back to strike, and the spot it strikes at. */
export type SnakeState = { nose: number; at: number; x: number; y: number }
/** The blaster: which way it points, when it last began to wind up, and for each dart of that burst which way and how far it went. */
export type GunState = { turn: number; at: number; far: number; shots: { turn: number; far: number }[] }
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))

// ---------------------------------------------------------------- where everything is at a moment
const loops = new WeakMap<{ path: Way[] }, { points: Way[]; far: number[]; long: number }>()
/** The hamster's round, or the snake's, smoothed off through its corners. */
function loopOf(spec: { path: Way[] }) {
  let loop = loops.get(spec)
  if (!loop) {
    const { path } = spec, n = path.length, points: Way[] = [], far = [0]
    for (let i = 0; i < n; i++) for (let k = 0; k < 12; k++) {
      const [p, q, r, s] = [-1, 0, 1, 2].map(j => path[(i + j + n) % n]), t = k / 12
      points.push([0, 1].map(j => .5 * (2 * q[j] + (r[j] - p[j]) * t + (2 * p[j] - 5 * q[j] + 4 * r[j] - s[j]) * t * t + (3 * q[j] - p[j] - 3 * r[j] + s[j]) * t ** 3)) as Way)
    }
    for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; far.push(far[i] + Math.hypot(b[0] - a[0], b[1] - a[1])) }
    loops.set(spec, loop = { points, far, long: far.at(-1)! })
  }
  return loop
}
const hamsterRuns = 3.4, hamsterSits = .9, hamsterSpeed = 150
/** How far round it has run by now: it scurries, then sits up and sniffs, and nobody can push it along. */
const hamsterFar = (time: number) => {
  const turn = hamsterRuns + hamsterSits, t = time % turn, ease = .35, each = hamsterSpeed * (hamsterRuns - ease)
  const ran = t < ease ? t * t / (2 * ease) : t < hamsterRuns - ease ? t - ease / 2 : t < hamsterRuns ? hamsterRuns - ease - (hamsterRuns - t) ** 2 / (2 * ease) : hamsterRuns - ease
  return Math.floor(time / turn) * each + ran * hamsterSpeed
}
/** The ball on its round, before any car has touched it, and whether the hamster is running in it. */
export function hamsterOn(spec: BedroomHazards['hamster'], time: number) {
  const { points, far, long } = loopOf(spec), d = hamsterFar(time) % long
  let i = 0, top = points.length
  while (top - i > 1) { const mid = i + top >> 1; if (far[mid] <= d) i = mid; else top = mid }
  const a = points[i], b = points[(i + 1) % points.length], k = (d - far[i]) / (far[i + 1] - far[i] || 1), speed = (hamsterFar(time + fixedStep) - hamsterFar(time)) / fixedStep, way = Math.atan2(b[1] - a[1], b[0] - a[0])
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, heading: way, vx: speed * Math.cos(way), vy: speed * Math.sin(way), running: speed > 20, rolled: hamsterFar(time) }
}
export function hamsterAt(spec: BedroomHazards['hamster'], { time, ball }: Pick<BedroomClock, 'time' | 'ball'>) {
  const on = hamsterOn(spec, time)
  return { ...on, x: on.x + ball.x, y: on.y + ball.y, vx: on.vx + ball.vx, vy: on.vy + ball.vy, radius: spec.radius }
}

export const doorEvery = 9
/** In each turn: s it stays shut, rattles, takes to fly open, and stands open. Then it swings shut, when nobody is in its way. */
export const doorTimes = { shut: 4.6, rattles: 1.2, opens: .42, stays: 1.9 }
export const doorOpen = 1.5, doorShuts = 1.5       // radians it opens to, and a second on its way back
/** What the door is about: how hard it is rattling, 0 to 1, and whether it wants to be open. */
export function doorWants(time: number) {
  const t = time % doorEvery, { shut, rattles, opens, stays } = doorTimes
  return { rattle: t > shut && t < shut + rattles ? Math.sin(Math.PI * (t - shut) / rattles) ** .5 * (.5 + .5 * Math.sin(t * 43)) : 0, open: t >= shut + rattles && t < shut + rattles + opens + stays }
}
/** Along the door from its hinge, and the way each part of it moves as it opens. Shut it points left; open, towards the player. */
export const doorWay = (angle: number): { along: Way; swing: Way } => ({ along: [-Math.cos(angle), Math.sin(angle)], swing: [Math.sin(angle), Math.cos(angle)] })

const dustGathers = 7
/** A ball of dust drifting about its place. */
export function dustAt({ x, y, z, radius }: BedroomHazards['dust'][number], i: number, time: number) {
  return { x: x + 13 * Math.sin(time * .7 + i * 2.1), y: y + 9 * Math.sin(time * .53 + i * 1.3), z, radius }
}

/** Something that builds up for `warns` seconds and then blows for `lasts`, once every so often: how far built up it is and how hard it blows, both 0 to 1. */
function gust(time: number, every: number, warns: number, lasts: number, late: number) {
  const t = (time + every - late) % every, quiet = every - warns - lasts, out = t - quiet - warns
  return { warn: t > quiet && out < 0 ? (t - quiet) / warns : 0, blows: out >= 0 ? Math.min(1, out / .15, (lasts - out) / .25) : 0, since: out }
}
export const fansAt = (time: number) => gust(time, 7.5, 1.3, 1.6, 0)
export const sprayAt = (time: number) => gust(time, 6, .9, 1.8, 2)

/** The blaster picks the nearest car in front of it, follows it with a red dot for most of a second, aiming at where it will be, and lets off four darts, each aimed again. */
export const darts = 4, gunWinds = .85, dartGap = .17
const gunRests = 1.9, gunSwings = 1.25, gunQuick = 3.4, dartFast = 1050, dartFalls = .75
/** How long a burst takes, from its first wind-up to its last dart gone. */
export const gunTakes = gunWinds + darts * dartGap + .45 + dartFalls
export function blasterAt(spec: BedroomHazards['blaster'], { turn, at, far, shots }: GunState, time: number) {
  const t = time - at, muzzle = (way: number): Spot => ({ x: spec.x + spec.muzzle * Math.cos(way), y: spec.y + spec.muzzle * Math.sin(way), z: spec.z })
  const flying = Array.from({ length: darts }, (_, i) => {
    const since = t - gunWinds - i * dartGap, shot = shots[i], flies = shot ? shot.far / dartFast : 0
    if (!shot || since < 0 || since > flies + dartFalls) return
    // Straight, and down on to what it was aimed at. Whatever it meets, it springs back from and drops.
    const from = muzzle(shot.turn), k = Math.min(1, since / flies), after = Math.max(0, since - flies), back = Math.min(1, after / .3)
    const out = shot.far * k - 50 * back * (2 - back), end = 9
    return { x: from.x + out * Math.cos(shot.turn), y: from.y + out * Math.sin(shot.turn), z: after ? Math.max(4, end + 60 * after - 420 * after * after) : from.z + (end - from.z) * k, turn: shot.turn, flying: !after, after, tumbles: after * 9 }
  })
  const from = muzzle(turn), winding = t >= 0 && t < gunWinds ? t / gunWinds : 0, firing = t >= gunWinds && t < gunWinds + darts * dartGap, last = winding || firing ? far : spec.reach * .7
  return { turn, winding, firing, shots: t < gunWinds || t > gunTakes ? 0 : Math.min(darts, Math.ceil((t - gunWinds) / dartGap)),
    kick: Math.max(0, ...flying.map((_, i) => { const s = t - gunWinds - i * dartGap; return s >= 0 && s < .1 ? 1 - s / .1 : 0 })), dot: { x: from.x + last * Math.cos(turn), y: from.y + last * Math.sin(turn), z: 0 }, darts: flying }
}

/** The snake prowls round its tank, over the road at both ends. When a car comes in, or is about to, it hurries round after it; once that is near enough it draws its neck back, hissing, and strikes at where the car will be. */
export const snakeTimes = { coils: .5, strikes: .12, holds: .12, draws: .45 }
export const snakeTakes = snakeTimes.coils + snakeTimes.strikes + snakeTimes.holds + snakeTimes.draws
/** It stops following the car this long before its head gets there: time to brake or swerve. */
const snakeSettles = .2, snakeWaits = .75, snakeReach = 160, snakeProwls = 85, snakeHunts = 430, snakeSees = 330
/** How much of it, from the nose, rears up to strike, in parts of its length; and into how many joints it is cut. */
const snakeNeck = .4, snakeJoints = 44
/** A spot so far round the snake's loop. */
function onLoop(spec: BedroomHazards['snake'], d: number): Way {
  const { points, far, long } = loopOf(spec), s = (d % long + long) % long
  let i = 0, top = points.length
  while (top - i > 1) { const mid = i + top >> 1; if (far[mid] <= s) i = mid; else top = mid }
  const a = points[i], b = points[(i + 1) % points.length], k = (s - far[i]) / (far[i + 1] - far[i] || 1)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
}
/** `body` runs from its nose to the tip of its tail, each with the height of its underside. `coil` is how far it is drawn back, `strike` how far out, both 0 to 1. `struck`: its head is on the way out. */
export function snakeAt(spec: BedroomHazards['snake'], { nose, at, x, y }: SnakeState, time: number) {
  const { coils, strikes, holds, draws } = snakeTimes, since = time - at, out = since - coils, on = since >= 0 && since < snakeTakes
  const strike = !on || out < 0 ? 0 : out < strikes ? smooth(out / strikes) : out < strikes + holds ? 1 : 1 - smooth((out - strikes - holds) / draws)
  const coil = !on ? 0 : since < coils ? smooth(since / (coils * .7)) : 1 - smooth((out - strikes - holds - draws * .25) / (draws * .75))
  const neck = spec.long * snakeNeck, held = onLoop(spec, nose - neck), tip = onLoop(spec, nose), { tank } = spec
  const inside = ([px, py]: Way): Way => [clamp(px, tank.x0 + 30, tank.x1 - 30), clamp(py, tank.y0 + 34, tank.y1 - 34)]
  // Drawn back, its head is over its own body, and a little towards what it is after. Struck, it is there, or as near as its neck lets it.
  let hx = x - held[0], hy = y - held[1]
  const off = Math.hypot(hx, hy) || 1, most = Math.min(off, neck * .97)
  hx = hx / off * most; hy = hy / off * most
  const back = inside([held[0] + (tip[0] - held[0]) * .66 + hx / most * 18, held[1] + (tip[1] - held[1]) * .66 + hy / most * 18]), hit = inside([held[0] + hx, held[1] + hy])
  const head: Way = [back[0] + (hit[0] - back[0]) * strike, back[1] + (hit[1] - back[1]) * strike], cx = head[0] - held[0], cy = head[1] - held[1], chord = Math.hypot(cx, cy) || 1
  // It leaves the rest of its body the way that lies, and bends round to its head: no corner where the one becomes the other.
  const ahead = onLoop(spec, nose - neck + 12), tl = Math.hypot(ahead[0] - held[0], ahead[1] - held[1]) || 1, bow = Math.min(chord * .5, 90)
  const slack = Math.min(40, Math.sqrt(Math.max(0, (neck / chord) ** 2 - 1)) * chord * .23), middle = (tank.y0 + tank.y1) / 2
  const body = Array.from({ length: snakeJoints + 1 }, (_, i) => {
    const u = (i / snakeJoints) ** 1.15, d = u * spec.long, [px, py] = onLoop(spec, nose - d)
    if (d >= neck || coil <= 0) return { x: px, y: py, z: 0 }
    // Its neck in an S between where it is held and its head, which rears up.
    const k = 1 - d / neck, side = Math.sin(k * 2 * Math.PI) * slack * (1 - .25 * k) * (1 - .9 * strike), kink = bow * 3 * k * (1 - k) ** 2, ease = 1 - (1 - k) ** 3 - 3 * k * (1 - k) ** 2 * .5
    const [sx, sy] = inside([held[0] + cx * ease + (ahead[0] - held[0]) / tl * kink - cy / chord * side, held[1] + cy * ease + (ahead[1] - held[1]) / tl * kink + cx / chord * side + Math.sign(middle - held[1]) * Math.abs(side) * .45])      // away from the glass
    // Whatever its neck does, its head looks at what it is after.
    const lies = (1 - k) * Math.min(neck, chord * 1.2) * .8, [fx, fy] = inside([head[0] - hx / most * lies, head[1] - hy / most * lies]), looks = smooth((k - .30) / .62), ax = sx + (fx - sx) * looks, ay = sy + (fy - sy) * looks
    return { x: px + (ax - px) * coil, y: py + (ay - py) * coil, z: coil * (k ** 1.6 * (38 - 20 * strike) + Math.abs(side) * .12) }
  })
  const way: Way = [cx / chord, cy / chord]
  return { body, coil, strike, way, struck: on && out >= 0 && out < strikes + holds * .6, since: out, warns: on && out < 0 }
}

export const onKeys = (keys: BedroomHazards['keyboard'], car: Spot) => Math.abs(car.z - keys.z) < 14 && car.x > keys.x0 && car.x < keys.x1 && car.y > keys.y0 && car.y < keys.y1

/** Their left arm, which comes round to stop the alarm and otherwise lies along them, under the duvet: its shoulder, elbow, wrist and the middle of its hand, in the
 *  game's units. `reach` is how far round it is. It swings about the shoulder as an arm does, out to the side and up past their head, and stays as long as it is; the elbow
 *  points up and outwards all the way, so that nothing in it ever twists. */
export function armAt({ phone, sleeper, bed, pillow }: BedroomHazards, seed: number, time: number, side = 0) {
  const ring = alarmAt(seed, time), k = ring.reach, over = smooth(k / poised), falls = clamp((k - poised) / (1 - poised)), { upper, fore, palm } = armLong, long = upper + fore
  const joint = framesOf(sleeper, { side }, pillow.z - bed.z, over).spot(joints.shoulder), shoulder = { x: joint.x, y: joint.y, z: bed.z + Math.max(22, joint.z - 12 * (1 - over)) }
  // Where its wrist is, as seen from the shoulder: which way on the plan (0 is out to the side, below 0 towards the head), how far off, and how high.
  const hx = phone.x - shoulder.x, hy = phone.y - shoulder.y, far = Math.hypot(hx, hy), down = bed.z + 17 - shoulder.z, rest = 1.42, there = Math.atan2(hy, hx)
  const turn = rest + (there - rest) * over, last = Math.min(long * .985, Math.hypot(far - palm, down)), bent = long * (.995 - .13 * Math.sin(Math.PI * Math.min(1, over * .62 + .0)) ** 2)
  const reach = over < 1 || falls < 1 ? bent + (last - bent) * (over ** 4 * .55 + falls * .45) : last
  // It stays down under the duvet until it is out past its top edge; then up over the pillow, and down flat at the end.
  const low = Math.max(-shoulder.z + bed.z + 11, -reach * .9), top = 92 * smooth((over - .5) / .4), high = (low * (1 - over) + top) * (1 - falls) + down * falls
  const up = clamp(high / reach, -.95, .95), flat = Math.sqrt(1 - up * up), ux = Math.cos(turn) * flat, uy = Math.sin(turn) * flat, uz = up
  const wrist = { x: shoulder.x + ux * reach, y: shoulder.y + uy * reach, z: shoulder.z + uz * reach }
  // The elbow is off the line from shoulder to wrist by as much as the two lengths leave.
  const a = (reach * reach + upper * upper - fore * fore) / (2 * reach), out = Math.sqrt(Math.max(0, upper * upper - a * a)), poleX = .55, poleY = .25, poleZ = .12 + .88 * smooth((over - .55) / .4), s = poleX * ux + poleY * uy + poleZ * uz
  const px = poleX - s * ux, py = poleY - s * uy, pz = poleZ - s * uz, p = Math.hypot(px, py, pz) || 1, bend = { x: px / p, y: py / p, z: pz / p }
  const elbow = { x: shoulder.x + ux * a + bend.x * out, y: shoulder.y + uy * a + bend.y * out, z: shoulder.z + uz * a + bend.z * out }
  const fx = wrist.x - elbow.x, fy = wrist.y - elbow.y, along = Math.hypot(fx, fy) || 1
  return { ...ring, leans: over, shoulder, elbow, wrist, bend, hand: k === 1 ? { x: wrist.x + fx / along * palm, y: wrist.y + fy / along * palm, z: bed.z + 9 } : { x: wrist.x + fx / fore * palm, y: wrist.y + fy / fore * palm, z: wrist.z } }
}

// ---------------------------------------------------------------- what they do to cars
const gravity = 1250                              // the driving's own: garage-physics.ts
const slopePull = 230                             // units/s² for each unit of slope: the duvet's hills slow a car on the way up and hurry it on the way down
const leapLeast = 70, softDrop = 150              // units/s upwards before a crest throws a car; and no fall on to bedding is longer than this
const handRound = 34, slapKeeps = .22, slapHop = 120
const headRound = 56
const stickyDrag = 5.5, stickyCrawl = 150
const ballKnock = 200, ballGive = .6, ballStray = 110, ballSlows = 1.4, ballBack = 1.1
const doorMost = 430                              // the door never sends a car off faster than this
const dustDrag = 4.5, dustCrawl = 190, dustClings = 1.1
const keyDrag = .3, keyTurn = .45
const fanPush = 1150, sprayPush = 1500, sprayMost = 560     // units/s², straight in front; and no faster than about a boost
const dartKnock = 125, dartTurn = .17
const snakeKnock = 330, snakeKeeps = .32, snakeTurn = .8, snakeBump = 95, snakeSlows = .86     // struck: units/s away from it, how much of its own speed a car keeps, and how far round it is thrown; and going over its body
/** Where a car feels the folds in front of it, along and across; and how far they may stand over its wheels there before they stop it. */
const foldFeels = [[19, 9], [19, -9], [0, 10], [0, -10], [-19, 9], [-19, -9]] as const, foldClimb = 11
const again = 1.2

const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
function throwUp(car: GarageCar, vz: number, kind: string) {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz, airborneFor: 0, pitchAtTakeoff: car.pitch, peak: car.z, launchKind: kind, foretold: true, doomed: undefined })
}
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
export const newClock = (spec: BedroomHazards, seed: number): BedroomClock => ({ time: 0, seed, ball: { x: 0, y: 0, vx: 0, vy: 0 }, door: 0, dust: spec.dust.map(() => false),
  snake: { nose: spec.snake.long, at: -9, x: 0, y: 0 }, gun: { turn: spec.blaster.aim, at: -9, far: spec.blaster.reach * .7, shots: [] } })

/** `world` and `course` are the track's own: the duvet becomes the ground on the bed, however it lies, and a car's place on the road is told from the sheet under it. */
export function bedroomHazards(spec: BedroomHazards, seed = 1, world?: GarageWorld, course?: GarageCourse) {
  const clock = newClock(spec, seed), { bed, sleeper, door, hamster, fans, spray, blaster } = spec
  let now = 0, life = sleeperLife(seed), lifeOf = seed, duvet: Duvet = duvetAt(bed, sleeper, life, 0)
  /** The duvet as it lies at the clock's time: made again whenever that has moved on, or the sleeper is another. */
  let duvetFor = 0
  /** How the sleeper is getting out from under it (the campaign's boss), and when they began: what they last did to it is how it stays. */
  let leaving: Leaving | undefined, left = 0
  function lies() {
    if (clock.seed !== lifeOf) { lifeOf = clock.seed; life = sleeperLife(lifeOf); duvetFor = -1 }
    if (duvetFor !== clock.time) { duvetFor = clock.time; duvet = leaving ? duvetAt(bed, sleeper, life, left, leaving) : duvetAt(bed, sleeper, life, clock.time) }
    return duvet
  }
  const lift = (x: number, y: number) => duvetOver(bed, duvet, x, y)

  if (world) {
    const ground = world.support
    world.support = (x, y, z, reach) => {
      const under = ground(x, y, z, reach), high = under?.kind === 'duvet' ? lift(x, y) : 0, stands = under ? under.height + high : -Infinity
      // Past the foot of the bed it lies wider than the road does. All of that holds a car too, and what is too steep to drive up stops it (stepFolds).
      const top = y > bed.y1 ? duvetTop(bed, duvet, x, y) : 0
      if (top >= 1 && top > stands && top <= z + (reach ?? 6)) {
        const to = (px: number, py: number) => duvetTop(bed, duvet, px, Math.max(bed.y1 + 1, py))
        return { height: top, gx: (to(x + 3, y) - to(x - 3, y)) / 6, gy: (to(x, y + 3) - to(x, y - 3)) / 6, kind: 'duvet', grip: 1, noRecover: true, paint: undefined }
      }
      if (!under || high < .02) return under
      return { ...under, height: stands, gx: under.gx + (lift(x + 2, y) - lift(x - 2, y)) / 4, gy: under.gy + (lift(x, y + 2) - lift(x, y - 2)) / 4 }
    }
  }
  /** Is this spot, at this height, on or over the bedding and not under the bed? Then how high the duvet stands there. */
  const bedding = (x: number, y: number, z: number) => x >= bed.x0 && x <= bed.x1 && y >= bed.y0 && y <= bed.y1 && z < bed.z - 30 ? 0 : lift(x, y)
  if (course) {
    // The road's own height on the bed is the sheet's. Wherever a car is on the duvet, it is as far along the road as the sheet beneath.
    const locate = course.locate
    course.locate = (x, y, z, around, window) => locate(x, y, z - bedding(x, y, z), around, window)
  }

  const hits = new WeakMap<GarageCar, Map<string, number>>()
  const ready = (car: GarageCar, name: string, wait = again) => {
    if (!hits.has(car)) hits.set(car, new Map())
    const mine = hits.get(car)!, last = mine.get(name)
    if (last !== undefined && now - last < wait) return false
    mine.set(name, now)
    return true
  }
  const recent = (car: GarageCar, name: string, within: number) => now - (hits.get(car)?.get(name) ?? -99) < within
  /** Where each car was a step ago on the duvet, and how fast it was rising; and how many times it had been put back on the road by then. */
  const was = new WeakMap<GarageCar, { z: number; climb: number; recoveries?: number }>()
  const drivers = new WeakMap<GarageCar, { readonly recoveries: number }>()
  /** Every driver is made known here, or a car that is put back higher up the duvet than it was would seem to have been thrown up there. */
  const follow = ({ state }: { state: { car: GarageCar; readonly recoveries: number } }) => { drivers.set(state.car, state) }

  function stepDuvet(car: GarageCar) {
    const airborne = car.phase === 'jump' || car.phase === 'fall'
    if (airborne) {
      was.delete(car)
      // Bedding is soft: nobody is wrecked by coming down on it, from however high. Off the bed altogether it is the floor that counts.
      const over = world?.support(car.x, car.y, car.z + 400, 0)
      if (over?.kind === 'duvet' && over.height > car.z - 400) car.peak = Math.min(car.peak, car.z + softDrop)
      return
    }
    if (!onGround(car) || !world) { was.delete(car); return }
    let under = world.support(car.x, car.y, car.z)
    if (under?.kind !== 'duvet' || Math.abs(under.height - car.z) > 8) { was.delete(car); return }
    const high = lift(car.x, car.y)
    if (high > .5 || car.y > bed.y1) {
      // Pulled along with the duvet, wherever it lies under the car, and no further than there is duvet to stand on.
      const [px, py] = duvet.pose.pull
      if (px || py) {
        const to = world.support(car.x + px * fixedStep, car.y + py * fixedStep, car.z + 12, 0)
        if (to?.kind === 'duvet' && Math.abs(to.height - car.z) < 14) { car.x += px * fixedStep; car.y += py * fixedStep; car.z = to.height; under = to }
      }
      // Its hills: only what the sleeper makes of it, not the slope it lies on beyond the bed.
      const gx = (lift(car.x + 2, car.y) - lift(car.x - 2, car.y)) / 4, gy = (lift(car.x, car.y + 2) - lift(car.x, car.y - 2)) / 4
      car.vx -= slopePull * gx * fixedStep
      car.vy -= slopePull * gy * fixedStep
    }
    const { recoveries } = drivers.get(car) ?? {}, last = was.get(car), before = last?.recoveries === recoveries ? last : undefined, climb = before ? (car.z - before.z) / fixedStep : 0
    // Over a crest that falls away faster than a car can fall, it flies: off a knee, or off a ruck in the duvet.
    if (before && before.climb > leapLeast && before.climb - climb > gravity * fixedStep * 1.5 && ready(car, 'leap', .25)) {
      const speed = Math.hypot(car.vx, car.vy)
      if (speed > boostedMost) { car.vx *= boostedMost / speed; car.vy *= boostedMost / speed }
      car.z = Math.max(car.z, before.z + (before.climb - gravity * fixedStep / 2) * fixedStep)
      throwUp(car, before.climb - gravity * fixedStep, 'duvet')
      was.delete(car)
      return
    }
    was.set(car, { z: car.z, climb, recoveries })
  }

  function stepBall(cars: readonly GarageCar[], before: ReturnType<typeof hamsterAt>) {
    const own = clock.ball
    for (const car of cars) {
      if (car.phase === 'crashed' || car.z > 2 * hamster.radius) continue
      const hit = knockOff(car, before)
      if (!hit) continue
      // Both give way, so that a car is never held between the ball and anything else.
      car.x += hit.nx * hit.depth * .5
      car.y += hit.ny * hit.depth * .5
      own.x -= hit.nx * hit.depth * .5
      own.y -= hit.ny * hit.depth * .5
      own.vx -= hit.nx * hit.knock * ballGive
      own.vy -= hit.ny * hit.knock * ballGive
      if (hit.knock > 40) noteHit(world ?? { hits: [] }, 'Hamster ball', hit.knock, car)
      if (hit.knock > ballKnock * 2 && Math.hypot(car.vx - before.vx, car.vy - before.vy) > ballKnock) drag(car, 20, ballKnock)
    }
    own.x += own.vx * fixedStep
    own.y += own.vy * fixedStep
    const slow = Math.exp(-ballSlows * fixedStep), home = Math.exp(-ballBack * fixedStep), away = Math.hypot(own.x, own.y)
    own.vx *= slow * home
    own.vy *= slow * home
    own.x *= home
    own.y *= home
    if (away > ballStray) { own.x *= ballStray / away; own.y *= ballStray / away; own.vx *= .9; own.vy *= .9 }
    if (Math.abs(own.x) + Math.abs(own.y) + Math.abs(own.vx) + Math.abs(own.vy) < .02) Object.assign(own, { x: 0, y: 0, vx: 0, vy: 0 })
  }

  /** The spots along the door that cars are pushed off, with how fast each is moving. */
  const leaf = (angle: number, turning: number) => {
    const { along, swing } = doorWay(angle)
    return Array.from({ length: 10 }, (_, i) => { const s = 14 + i * (door.wide - 26) / 9; return { x: door.x + along[0] * s, y: door.y + along[1] * s, vx: swing[0] * s * turning, vy: swing[1] * s * turning, radius: 13 } })
  }
  function stepDoor(cars: readonly GarageCar[]) {
    const wants = doorWants(clock.time), low = cars.filter(car => car.phase !== 'crashed' && car.z < door.high)
    let turning = 0
    if (wants.open) turning = Math.min(doorOpen / doorTimes.opens, (doorOpen - clock.door) / fixedStep)
    else if (clock.door > 0) {
      // It never shuts on a car: one that is between it and the wardrobe holds it open.
      const { along, swing } = doorWay(clock.door)
      const held = low.some(car => { const dx = car.x - door.x, dy = car.y - door.y, s = dx * along[0] + dy * along[1], off = -(dx * swing[0] + dy * swing[1]); return s > -20 && s < door.wide + 30 && off > -4 && off < 70 })
      if (!held) turning = -Math.min(doorOpen / doorShuts, clock.door / fixedStep)
    }
    clock.door = clamp(clock.door + turning * fixedStep, 0, doorOpen)
    if (clock.door < .002 && !turning) return
    for (const car of low) for (const part of leaf(clock.door, turning)) {
      const hit = knockOff(car, part)
      if (!hit) continue
      car.x += hit.nx * hit.depth
      car.y += hit.ny * hit.depth
      const speed = Math.hypot(car.vx, car.vy)
      if (speed > doorMost && turning > 0) { car.vx *= doorMost / speed; car.vy *= doorMost / speed }
      if (hit.knock > 60 && ready(car, 'door', .4)) noteHit(world ?? { hits: [] }, 'Wardrobe door', hit.knock, car)
    }
  }

  /** Where a car will be so many seconds from now, going as it is. */
  const soon = (car: GarageCar, wait: number) => ({ x: car.x + car.vx * wait, y: car.y + car.vy * wait })
  let crawl = 0
  function stepSnake(cars: readonly GarageCar[]) {
    const own = clock.snake, { tank, lane } = spec.snake, since = clock.time - own.at, { coils, strikes } = snakeTimes, busy = since >= 0 && since < snakeTakes
    const [hx, hy] = onLoop(spec.snake, own.nose), near = (car: GarageCar) => Math.hypot(car.x - hx, car.y - hy)
    // Whoever is in the tank, or on the way in: the one nearest to its head.
    const prey = cars.filter(car => car.phase !== 'crashed' && car.z < 60 && car.y > tank.y0 && car.y < tank.y1 && car.x > tank.x0 - snakeSees && car.x < tank.x1 + snakeSees).sort((a, b) => near(a) - near(b))[0]
    const aim = (car: GarageCar, wait: number) => { const to = soon(car, wait); return { x: clamp(to.x, tank.x0 + 30, tank.x1 - 30), y: clamp(to.y, lane - 95, lane + 95) } }
    if (busy) {
      crawl = 0
      if (prey && since < coils + strikes - snakeSettles) Object.assign(own, aim(prey, coils + strikes - since))
      return
    }
    let want = snakeProwls * (1 + .55 * Math.sin(clock.time * .9))
    if (prey) {
      const to = aim(prey, coils + strikes), away = Math.hypot(to.x - hx, to.y - hy), inside = to.x > tank.x0 + 40 && to.x < tank.x1 - 40
      if (away < snakeReach && inside && since > snakeTakes + snakeWaits) { Object.assign(own, to, { at: clock.time }); return }
      want = away < snakeReach * .7 ? 0 : snakeHunts
    }
    crawl += clamp(want - crawl, -1500 * fixedStep, 900 * fixedStep)
    own.nose += crawl * fixedStep
  }
  function stepGun(cars: readonly GarageCar[]) {
    const own = clock.gun, since = clock.time - own.at, winding = since >= 0 && since < gunWinds, shot = Math.floor((since - gunWinds) / dartGap + 1e-6), firing = since >= gunWinds && shot < darts
    const bearing = (to: { x: number; y: number }) => Math.atan2(to.y - blaster.y, to.x - blaster.x), swing = (turn: number) => Math.atan2(Math.sin(turn - blaster.aim), Math.cos(turn - blaster.aim)), far = (to: { x: number; y: number }) => Math.hypot(to.x - blaster.x, to.y - blaster.y)
    const seen = cars.filter(car => car.phase !== 'crashed' && car.z < 60 && far(car) < blaster.muzzle + blaster.reach + 60 && Math.abs(swing(bearing(car))) < gunSwings + .15).sort((a, b) => far(a) - far(b))[0]
    // It leads its mark by as long as a dart takes to get there.
    const to = seen && soon(seen, (far(seen) - blaster.muzzle) / dartFast + .03), want = to ? clamp(swing(bearing(to)), -gunSwings, gunSwings) : winding || firing ? swing(own.turn) : .5 * Math.sin(clock.time * .8)
    const quick = to ? gunQuick : 1.2, now = swing(own.turn)
    own.turn = blaster.aim + now + clamp(want - now, -quick * fixedStep, quick * fixedStep)
    if (to) own.far = clamp(far(to) - blaster.muzzle, 60, blaster.reach)
    if (firing && own.shots.length === shot) own.shots = [...own.shots, { turn: own.turn, far: own.far }]
    if (seen && (since < 0 || since > gunTakes + gunRests - dartFalls)) Object.assign(own, { at: clock.time, shots: [] })
  }

  /** Where the duvet comes down steeply past the foot of the bed, it stops a car that runs into it from beside it, softly, and turns it out again: nobody drives in under it. */
  function stepFolds(car: GarageCar) {
    // A fold that has come down round a car lifts it on to itself.
    const on = car.y > bed.y1 ? duvetTop(bed, duvet, car.x, car.y) : 0
    if (onGround(car) && on > car.z + 5 && on < car.z + 27) car.z = on
    if (car.y < bed.y1 - 30 || car.x < bed.x0 - 260 || car.x > bed.x1 + 700 || car.y > bed.y1 + 900) return
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading), nose = Math.sin(car.pitch)
    for (const [along, across] of foldFeels) {
      const x = car.x + along * cos - across * sin, y = car.y + along * sin + across * cos
      if (y <= bed.y1) continue
      const top = duvetTop(bed, duvet, x, y), over = top - (car.z + along * nose) - foldClimb
      if (top < 1 || over <= 0) continue
      const gx = (duvetTop(bed, duvet, x + 14, y) - duvetTop(bed, duvet, x - 14, y)) / 28, gy = (duvetTop(bed, duvet, x, Math.max(bed.y1 + 1, y + 14)) - duvetTop(bed, duvet, x, Math.max(bed.y1 + 1, y - 14))) / 28, steep = Math.hypot(gx, gy)
      if (steep < .2) continue
      const nx = -gx / steep, ny = -gy / steep, inward = car.vx * nx + car.vy * ny, out = Math.min(4, over / steep * .5)
      car.x += nx * out
      car.y += ny * out
      if (inward < 0) { car.vx -= inward * 1.12 * nx; car.vy -= inward * 1.12 * ny }
    }
  }

  function step(cars: readonly GarageCar[]) {
    const ballWas = hamsterAt(hamster, clock), rang = alarmAt(clock.seed, clock.time)
    now += fixedStep
    // On the exact step each time, so that everyone who counts from the same start has the same duvet under them.
    clock.time = Math.round((clock.time + fixedStep) / fixedStep) * fixedStep
    lies()
    const { time } = clock, arm = armAt(spec, clock.seed, time, duvet.pose.side), head = headOf(sleeper, duvet.pose, arm.leans), fan = fansAt(time), jet = sprayAt(time), { tank } = spec.snake
    stepSnake(cars)
    stepGun(cars)
    const shooter = blasterAt(blaster, clock.gun, time), viper = snakeAt(spec.snake, clock.snake, time)
    // All of the dust gathers again together, every so often.
    if (Math.floor(time / dustGathers) !== Math.floor((time - fixedStep) / dustGathers)) clock.dust.fill(false)
    for (const car of cars) {
      if (car.phase === 'crashed') { was.delete(car); continue }
      stepDuvet(car)
      stepFolds(car)
      const ground = onGround(car), onBed = Math.abs(car.z - bed.z) < 70 && car.y < bed.y1
      if (ground && world?.support(car.x, car.y, car.z)?.kind === 'sticky') drag(car, stickyDrag, stickyCrawl)
      // The keys rattle under a car: they cost it a little speed and nudge its nose about.
      if (ground && onKeys(spec.keyboard, car)) {
        const speed = Math.hypot(car.vx, car.vy)
        if (speed > 120) { drag(car, keyDrag, 120); car.heading += keyTurn * Math.min(1, speed / 435) * Math.sin(car.x * .37) * Math.cos(car.y * .33) * fixedStep }
      }
      // The computer's fans blow whoever is on the desk in front of them towards its edge.
      if (fan.blows && Math.abs(car.z - fans.z) < 45) {
        const out = car.x - fans.x, off = Math.abs(car.y - fans.y)
        if (out > 0 && out < fans.reach && off < fans.wide) car.vx += fanPush * fan.blows * (1 - out / fans.reach) * (1 - (off / fans.wide) ** 2) * fixedStep
      }
      // The body spray is worth waiting for: it pushes a car along the way it is going, down the lane.
      if (jet.blows && car.z < 60) {
        const out = spray.x - car.x, off = Math.abs(car.y - spray.y)
        if (out > 0 && out < spray.reach && off < spray.wide && car.vx > -sprayMost) car.vx -= sprayPush * jet.blows * (1 - .6 * out / spray.reach) * (1 - (off / spray.wide) ** 2) * fixedStep
      }
      for (const [i, dart] of shooter.darts.entries()) {
        if (!dart?.flying || dart.z > car.z + 18 || dart.z < car.z - 4 || apart(car, dart.x, dart.y) > 9 || !ready(car, 'dart' + i, .6)) continue
        noteHit(world ?? { hits: [] }, 'Foam dart', 190, car)
        car.vx += dartKnock * Math.cos(dart.turn)
        car.vy += dartKnock * Math.sin(dart.turn)
        // It turns a car it catches off its middle: by the nose one way, by the tail the other.
        const along = (dart.x - car.x) * Math.cos(car.heading) + (dart.y - car.y) * Math.sin(car.heading)
        car.heading += dartTurn * Math.max(-1, Math.min(1, along / 14)) * Math.sign(Math.sin(dart.turn - car.heading))
      }
      if (car.z < 70 && car.x > tank.x0 - 40 && car.x < tank.x1 + 40 && car.y > tank.y0 && car.y < tank.y1) {
        const head = viper.body[0]
        if (viper.struck && car.z < 40 && apart(car, head.x, head.y) < 19 && ready(car, 'bitten', .7)) {
          noteHit(world ?? { hits: [] }, 'Snake', 330, car)
          car.vx = car.vx * snakeKeeps + viper.way[0] * snakeKnock
          car.vy = car.vy * snakeKeeps + viper.way[1] * snakeKnock
          car.heading += snakeTurn * (Math.sign(viper.way[1] * Math.cos(car.heading) - viper.way[0] * Math.sin(car.heading)) || 1)
        } else if (ground) {
          // Its body is a rope in the road: a car bumps over it.
          for (let i = 2; i < viper.body.length - 3; i++) {
            const part = viper.body[i]
            if (part.z > 12 || apart(car, part.x, part.y) > spec.snake.radius * .6 || !ready(car, 'snake', .7)) continue
            noteHit(world ?? { hits: [] }, 'Snake', 90, car)
            const speed = Math.hypot(car.vx, car.vy)
            car.vx *= snakeSlows
            car.vy *= snakeSlows
            throwUp(car, Math.min(snakeBump, 40 + speed * .2), 'snake')
            break
          }
        }
      }
      if (onBed && !leaving) {
        // Nobody drives over their face.
        const hit = knockOff(car, { ...head, vx: 0, vy: 0, radius: headRound })
        if (hit) { car.x += hit.nx * hit.depth; car.y += hit.ny * hit.depth }
        // The hand comes down flat on whoever is on the phone, and lies there in the way for a moment.
        if (arm.down && !rang.down && apart(car, arm.hand.x, arm.hand.y) < handRound && ready(car, 'hand')) {
          noteHit(world ?? { hits: [] }, 'Hand', 320, car)
          car.vx *= slapKeeps
          car.vy *= slapKeeps
          if (ground) throwUp(car, slapHop, 'hand')
        } else if (arm.down) {
          for (const k of [1, .72, .46]) {
            const hit = knockOff(car, { x: arm.elbow.x + (arm.hand.x - arm.elbow.x) * k, y: arm.elbow.y + (arm.hand.y - arm.elbow.y) * k, vx: 0, vy: 0, radius: k === 1 ? handRound - 6 : 20 })
            if (hit) { car.x += hit.nx * hit.depth; car.y += hit.ny * hit.depth }
          }
        }
      }
      // Dust clings to whoever drives through it, and slows them until it has blown off.
      if (car.z < 20) for (const [i, ball] of spec.dust.entries()) {
        const fluff = dustAt(ball, i, time)
        if (!clock.dust[i] && apart(car, fluff.x, fluff.y) < fluff.radius && ready(car, 'dust', dustClings)) clock.dust[i] = true
      }
      if (recent(car, 'dust', dustClings)) drag(car, dustDrag, dustCrawl)
    }
    stepBall(cars, ballWas)
    stepDoor(cars)
  }
  /** What a room's server says it is, or a moment between two steps, for drawing. */
  const show = (to: BedroomClock) => { Object.assign(clock, to); lies() }
  const rise = (by?: Leaving) => {
    if (by?.back === leaving?.back && by?.open === leaving?.open && by?.flat === leaving?.flat) return
    if (!leaving) left = clock.time
    leaving = by
    duvetFor = -1
    lies()
  }
  return { clock, step, follow, show, spec, rise, /** Is the sleeper up, or getting up? */ get risen() { return !!leaving }, get duvet() { return lies() }, lift: (x: number, y: number) => { lies(); return lift(x, y) } }
}

/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again. */
export function hazardFree({ bed, door, hamster, dust, phone, sticky, blaster, spray, fans, snake: { tank } }: BedroomHazards, car: Spot) {
  const far = (at: { x: number; y: number }, reach: number) => Math.hypot(car.x - at.x, car.y - at.y) > reach + 24
  // Nobody starts a round on the duvet: it will not be lying as it does now.
  if (car.z > bed.z - 40 && (car.y > phone.y + 60 || Math.abs(car.x - phone.x) < 130)) return false
  if (car.z > 20 && car.y > bed.y1) return false
  if (car.z < 40 && car.x > tank.x0 - 45 && car.x < tank.x1 + 45 && car.y > tank.y0 && car.y < tank.y1) return false
  if (car.y > blaster.y && Math.abs(car.x - blaster.x) < blaster.reach * .8 + 30) return false
  if (car.x > spray.x - spray.reach - 30 && Math.abs(car.y - spray.y) < spray.wide + 24) return false
  if (Math.abs(car.z - fans.z) < 60 && car.x < fans.x + fans.reach && Math.abs(car.y - fans.y) < fans.wide + 24) return false
  const { points } = loopOf(hamster)
  return far(door, door.wide + 30) && far(sticky, sticky.rx) && dust.every(d => far(d, d.radius + 15)) && points.every(([x, y]) => far({ x, y }, hamster.radius + ballStray))
}
