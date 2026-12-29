// What gets in the way in the Bedroom. art/bedroom/build-bedroom.mjs places it all. Everything runs off one clock that starts with
// the race, and whoever is asleep in the bed off that and a seed (sleeper.ts). Cars change three more things: where the hamster's
// ball has been knocked to, how far the wardrobe's door has swung, and which balls of dust they have driven off with. That is
// all a room has to send.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { boostedMost, clearDrift, fixedStep } from '../driving.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageCourse, GarageWorld } from '../garage/garage-physics.ts'
import { knockOff } from '../garage/gym.ts'
import { alarmAt, duvetAt, duvetOver, headOf, sleeperLife, smooth } from './sleeper.ts'
import type { BedSpec, Duvet, SleeperSpec } from './sleeper.ts'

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
  /** By the right wall, facing into the room: its bass reaches this far across the road. */
  speaker: Spot & { reach: number }
  /** On its tripod: `aim` is the way it points at rest, `muzzle` how far in front of its middle the darts leave it and `reach` how far they fly. */
  blaster: Spot & { muzzle: number; reach: number; aim: number }
  /** The computer's fans, blowing to the right across the desk. */
  fans: Spot & { reach: number; wide: number }
  /** The can of body spray, spurting to the left down the back lane. */
  spray: Spot & { reach: number; wide: number }
}
/** `time` is the seconds since the start and `seed` what the sleeper's night comes from. `ball` is how far the hamster's ball is off its path, and how fast that
 *  changes; `door` how far the wardrobe's door stands open, in radians; `dust` which balls of fluff are gone until they gather again. */
export type BedroomClock = { time: number; seed: number; ball: { x: number; y: number; vx: number; vy: number }; door: number; dust: boolean[] }
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))

// ---------------------------------------------------------------- where everything is at a moment
const loops = new WeakMap<BedroomHazards['hamster'], { points: Way[]; far: number[]; long: number }>()
/** The hamster's round, smoothed off through its corners. */
function loopOf(spec: BedroomHazards['hamster']) {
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

export const thumpEvery = 2.4
const thumpLasts = .16
/** The speaker's bass: how far out its cone is, 0 to 1, and the seconds since it last thumped. Two soft beats come before each one that pushes, so that it is heard coming. */
export function thumpAt(time: number) {
  const since = time % thumpEvery, soft = [thumpEvery * .5, thumpEvery * .75].map(at => since - at).find(t => t >= 0 && t < thumpLasts)
  return { since, out: since < thumpLasts ? Math.sin(Math.PI * since / thumpLasts) : soft !== undefined ? .35 * Math.sin(Math.PI * soft / thumpLasts) : 0, pushing: since < thumpLasts }
}
/** Is a car here on the keys? */
/** Something that builds up for `warns` seconds and then blows for `lasts`, once every so often: how far built up it is and how hard it blows, both 0 to 1. */
function gust(time: number, every: number, warns: number, lasts: number, late: number) {
  const t = (time + every - late) % every, quiet = every - warns - lasts, out = t - quiet - warns
  return { warn: t > quiet && out < 0 ? (t - quiet) / warns : 0, blows: out >= 0 ? Math.min(1, out / .15, (lasts - out) / .25) : 0, since: out }
}
export const fansAt = (time: number) => gust(time, 7.5, 1.3, 1.6, 0)
export const sprayAt = (time: number) => gust(time, 6, .9, 1.8, 2)

/** The blaster: it winds up for a second, sweeping, with a red dot where it is pointing; then four darts, one after another. */
export const blastEvery = 6.5, darts = 4
const blastWinds = 1.2, blastFrom = 3.6, dartGap = .24, dartFlies = .34, dartFalls = .75
export function blasterAt(spec: BedroomHazards['blaster'], time: number) {
  const t = time % blastEvery, aimed = (when: number) => spec.aim + .42 * Math.sin(when * 1.15)
  const muzzle = (when: number): Spot => ({ x: spec.x + spec.muzzle * Math.cos(aimed(when)), y: spec.y + spec.muzzle * Math.sin(aimed(when)), z: spec.z })
  const flying = Array.from({ length: darts }, (_, i) => {
    const since = t - blastFrom - i * dartGap
    if (since < 0 || since > dartFlies + dartFalls) return
    // Straight, and down towards the road, from where it was pointing as it went off. Whatever it meets, it springs back from and drops.
    const shot = time - since, turn = aimed(shot), from = muzzle(shot), k = Math.min(1, since / dartFlies), after = Math.max(0, since - dartFlies), back = Math.min(1, after / .3)
    const out = spec.reach * (k - .16 * back * (2 - back)), end = 9
    return { x: from.x + out * Math.cos(turn), y: from.y + out * Math.sin(turn), z: after ? Math.max(4, end + 60 * after - 420 * after * after) : from.z + (end - from.z) * k, turn, flying: !after, after, tumbles: after * 9 }
  })
  const turn = aimed(time), from = muzzle(time)
  return { turn, winding: t > blastFrom - blastWinds && t < blastFrom ? (t - blastFrom + blastWinds) / blastWinds : 0, firing: t >= blastFrom && t < blastFrom + darts * dartGap, shots: Math.max(0, Math.min(darts, Math.ceil((t - blastFrom) / dartGap))),
    kick: Math.max(0, ...flying.map((_, i) => { const s = t - blastFrom - i * dartGap; return s >= 0 && s < .12 ? 1 - s / .12 : 0 })), dot: { x: from.x + spec.reach * .74 * Math.cos(turn), y: from.y + spec.reach * .74 * Math.sin(turn), z: 0 }, darts: flying }
}

export const onKeys = (keys: BedroomHazards['keyboard'], car: Spot) => Math.abs(car.z - keys.z) < 14 && car.x > keys.x0 && car.x < keys.x1 && car.y > keys.y0 && car.y < keys.y1

/** The arm that comes over the pillow to stop the alarm: its shoulder, elbow and hand, in the game's units. `reach` is how far out it is. */
export function armAt({ phone, sleeper, bed, pillow }: BedroomHazards, seed: number, time: number, side = 0) {
  const ring = alarmAt(seed, time), k = ring.reach, head = headOf(sleeper, { side })
  const shoulder = { x: head.x + 74, y: sleeper.shoulders + 12, z: bed.z + 48 }, rest = { x: shoulder.x + 26, y: shoulder.y + 150, z: bed.z + 30 }
  // Up and over the pillow in an arc, and flat down on the phone.
  const over = { x: (shoulder.x + phone.x) / 2 + 30, y: (shoulder.y + phone.y) / 2, z: pillow.z + 120 }, down = { x: phone.x, y: phone.y, z: bed.z + 9 }
  const to = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
  const hand = k < .5 ? to(rest, over, smooth(k * 2)) : to(over, down, ((k - .5) * 2) ** 2), middle = to(shoulder, hand, .5)
  const elbow = { ...middle, x: middle.x + 34 * (1 - k), z: Math.max(middle.z, pillow.z + 22) + 40 * Math.sin(Math.PI * k) }
  return { ...ring, shoulder, elbow, hand }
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
const thumpPush = 2300, thumpWide = 95       // units/s² straight in front of the speaker, and how far to either side of that it reaches
const keyDrag = .3, keyTurn = .45
const fanPush = 1150, sprayPush = 1500, sprayMost = 560     // units/s², straight in front; and no faster than about a boost
const dartKnock = 95, dartTurn = .13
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
export const newClock = (spec: BedroomHazards, seed: number): BedroomClock => ({ time: 0, seed, ball: { x: 0, y: 0, vx: 0, vy: 0 }, door: 0, dust: spec.dust.map(() => false) })

/** `world` and `course` are the track's own: the duvet becomes the ground on the bed, however it lies, and a car's place on the road is told from the sheet under it. */
export function bedroomHazards(spec: BedroomHazards, seed = 1, world?: GarageWorld, course?: GarageCourse) {
  const clock = newClock(spec, seed), { bed, sleeper, door, hamster, speaker, fans, spray, blaster } = spec
  let now = 0, life = sleeperLife(seed), lifeOf = seed, duvet: Duvet = duvetAt(bed, sleeper, life, 0)
  /** The duvet as it lies at the clock's time: made again whenever that has moved on, or the sleeper is another. */
  let duvetFor = 0
  function lies() {
    if (clock.seed !== lifeOf) { lifeOf = clock.seed; life = sleeperLife(lifeOf); duvetFor = -1 }
    if (duvetFor !== clock.time) { duvetFor = clock.time; duvet = duvetAt(bed, sleeper, life, clock.time) }
    return duvet
  }
  const lift = (x: number, y: number) => duvetOver(bed, duvet, x, y)

  if (world) {
    const ground = world.support
    world.support = (x, y, z, reach) => {
      const under = ground(x, y, z, reach)
      if (under?.kind !== 'duvet') return under
      const high = lift(x, y)
      if (high < .02) return under
      return { ...under, height: under.height + high, gx: under.gx + (lift(x + 2, y) - lift(x - 2, y)) / 4, gy: under.gy + (lift(x, y + 2) - lift(x, y - 2)) / 4 }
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
  /** Where each car was a step ago on the duvet, and how fast it was rising. */
  const was = new WeakMap<GarageCar, { z: number; climb: number }>()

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
    const before = was.get(car), climb = before ? (car.z - before.z) / fixedStep : 0
    // Over a crest that falls away faster than a car can fall, it flies: off a knee, or off a ruck in the duvet.
    if (before && before.climb > leapLeast && before.climb - climb > gravity * fixedStep * 1.5 && ready(car, 'leap', .25)) {
      const speed = Math.hypot(car.vx, car.vy)
      if (speed > boostedMost) { car.vx *= boostedMost / speed; car.vy *= boostedMost / speed }
      car.z = Math.max(car.z, before.z + (before.climb - gravity * fixedStep / 2) * fixedStep)
      throwUp(car, before.climb - gravity * fixedStep, 'duvet')
      was.delete(car)
      return
    }
    was.set(car, { z: car.z, climb })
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

  function step(cars: readonly GarageCar[]) {
    const ballWas = hamsterAt(hamster, clock), rang = alarmAt(clock.seed, clock.time)
    now += fixedStep
    // On the exact step each time, so that everyone who counts from the same start has the same duvet under them.
    clock.time = Math.round((clock.time + fixedStep) / fixedStep) * fixedStep
    lies()
    const { time } = clock, arm = armAt(spec, clock.seed, time, duvet.pose.side), head = headOf(sleeper, duvet.pose), thump = thumpAt(time), fan = fansAt(time), jet = sprayAt(time), shooter = blasterAt(blaster, time)
    // All of the dust gathers again together, every so often.
    if (Math.floor(time / dustGathers) !== Math.floor((time - fixedStep) / dustGathers)) clock.dust.fill(false)
    for (const car of cars) {
      if (car.phase === 'crashed') { was.delete(car); continue }
      stepDuvet(car)
      const ground = onGround(car), onBed = Math.abs(car.z - bed.z) < 70 && car.y < bed.y1
      if (ground && world?.support(car.x, car.y, car.z)?.kind === 'sticky') drag(car, stickyDrag, stickyCrawl)
      // The keys rattle under a car: they cost it a little speed and nudge its nose about.
      if (ground && onKeys(spec.keyboard, car)) {
        const speed = Math.hypot(car.vx, car.vy)
        if (speed > 120) { drag(car, keyDrag, 120); car.heading += keyTurn * Math.min(1, speed / 435) * Math.sin(car.x * .37) * Math.cos(car.y * .33) * fixedStep }
      }
      // Each thump of the bass is a shove away from the speaker, hardest close to it.
      if (thump.pushing && car.z < 60) {
        const out = speaker.x - car.x, off = Math.abs(car.y - speaker.y)
        if (out > 0 && out < speaker.reach && off < thumpWide) car.vx -= thumpPush * (1 - out / speaker.reach) * (1 - off / thumpWide) * Math.sin(Math.PI * thump.since / thumpLasts) * fixedStep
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
      if (onBed) {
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
  return { clock, step, show, spec, get duvet() { return lies() }, lift: (x: number, y: number) => { lies(); return lift(x, y) } }
}

/** Is a car standing here out of reach of everything, whenever it comes? For where a round starts again. */
export function hazardFree({ bed, door, hamster, dust, phone, sticky, speaker, blaster, spray, fans }: BedroomHazards, car: Spot) {
  const far = (at: { x: number; y: number }, reach: number) => Math.hypot(car.x - at.x, car.y - at.y) > reach + 24
  // Nobody starts a round on the duvet: it will not be lying as it does now.
  if (car.z > bed.z - 40 && (car.y > phone.y + 60 || Math.abs(car.x - phone.x) < 130)) return false
  if (car.z > 20 && car.y > bed.y1) return false
  if (speaker.x - car.x < speaker.reach && Math.abs(car.y - speaker.y) < thumpWide + 24) return false
  if (car.y > blaster.y && Math.abs(car.x - blaster.x) < blaster.reach * .55 + 30) return false
  if (car.x > spray.x - spray.reach - 30 && Math.abs(car.y - spray.y) < spray.wide + 24) return false
  if (Math.abs(car.z - fans.z) < 60 && car.x < fans.x + fans.reach && Math.abs(car.y - fans.y) < fans.wide + 24) return false
  const { points } = loopOf(hamster)
  return far(door, door.wide + 30) && far(sticky, sticky.rx) && dust.every(d => far(d, d.radius + 15)) && points.every(([x, y]) => far({ x, y }, hamster.radius + ballStray))
}
