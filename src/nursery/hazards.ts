// What gets in the way in the Nursery. art/nursery/build-nursery.mjs places it all. Everything that moves runs off one clock that
// starts with the race, and from a seed for the baby (baby.ts). Cars change two more things: which bubbles have popped, and when the
// lullaby last played. That is all a room has to send.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld } from '../garage/garage-physics.ts'
import { knockOff } from '../garage/gym.ts'
import { babyLife, handAt, inDanger, lullabyAt } from './baby.ts'
import type { BabyLife, BabySpec, BabySpot } from './baby.ts'
import type { Pit } from './balls.ts'
import { inPocket } from './balls.ts'
import { onStuds } from './bricks.ts'

type Spot = { x: number; y: number; z: number }
type Area = { x0: number; y0: number; x1: number; y1: number }
export type NurseryHazards = {
  pit: Pit & Spot
  monitor: Spot
  /** The button that has the monitor play a lullaby. */
  lullaby: Spot & { radius: number }
  baby: BabySpec
  /** The rockers' ends come down from y to y1, `apart` to either side of x. */
  horse: Spot & { y1: number; apart: number; radius: number }
  /** From the machine across the road to x `to`, at each of `rows` in turn. */
  bubbles: Spot & { to: number; rows: number[]; radius: number; path: [number, number, number][] }
  mobile: Spot & { arm: number; radius: number }
  mattress: Area & { z: number }
  nappies: (Spot & { radius: number })[]
  /** Round a circle; on the road between the angles `from` and `to`. */
  train: Spot & { r: number; from: number; to: number; half: number; barrier: Spot & { heading: number; half: number } }
  studs: Area[]
}

/** `time` is the seconds since the start; `seed` is what the baby's day comes from; `popped` which bubbles are gone until the machine blows them again;
 *  `lulls` when the last two lullabies began, to a thousandth of a second. */
export type NurseryClock = { time: number; seed: number; popped: boolean[]; lulls: number[] }
/** What is carrying a car: a bubble, or the baby's hand at one of its spots. */
export type NurseryRide = { by: 'hand' | 'bubble'; spot?: BabySpot }
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

// ---------------------------------------------------------------- where everything is at a moment
const mix = (a: Spot, b: Spot, k: number): Spot => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k })
const bubbleEvery = 6, bubbleGrows = .8, bubbleLasts = 4.2
/** The bubbles: how old each is, where, and how big from 0 to 1. One that has reached the far wall is gone. */
export function bubblesAt({ x, y, z, to, rows, radius }: NurseryHazards['bubbles'], time: number) {
  return rows.map((row, i) => {
    const age = (time + bubbleEvery - i * bubbleEvery / rows.length) % bubbleEvery, gone = age >= bubbleLasts
    const k = clamp((age - bubbleGrows) / (bubbleLasts - bubbleGrows)), out = x - 34
    return { x: out + (to - out) * k, y: y + (row - y) * smooth(k * 2.2), z: z + 26 + 5 * Math.sin(age * 2.6), age, gone, size: gone ? 0 : smooth(age / bubbleGrows), radius }
  })
}
const rockEvery = 2.4, rockLeast = 12
/** How far up the ends of the rockers are, 0 (on the floor) to 1, and whether they are on their way down. */
export function horseAt(time: number) {
  const a = 2 * Math.PI * time / rockEvery
  return { up: (1 + Math.sin(a)) / 2, falling: Math.cos(a) < 0 }
}
/** The ends of the rockers as a car meets them, once they are low enough. */
const rockHigh = 80
export const rockersLow = (time: number) => horseAt(time).up * rockHigh < rockLeast
const mobileTurn = 12
/** The four shapes that hang from the mobile, only to be looked at. */
export function mobileAt({ x, y, arm, radius }: NurseryHazards['mobile'], time: number) {
  const spin = 2 * Math.PI / mobileTurn
  return Array.from({ length: 4 }, (_, i) => {
    const a = spin * time + i * Math.PI / 2
    return { x: x + arm * Math.cos(a), y: y + arm * Math.sin(a), vx: -arm * spin * Math.sin(a), vy: arm * spin * Math.cos(a), radius }
  })
}
const trainEvery = 8, trainWarns = 1.8, carGap = 74
export const trainCars = 3
/** The train's engine and two wagons, whether the lamps flash, and how far down the barrier is. */
export function trainAt({ x, y, r, from, to, half }: NurseryHazards['train'], time: number) {
  const spin = -2 * Math.PI / trainEvery, length = 34 / r
  // The engine's nose comes out of the tunnel at t = 4.
  const angle = from + length + spin * (time % trainEvery - 4)
  const cars = Array.from({ length: trainCars }, (_, i) => {
    const a = angle + i * carGap / r
    return { x: x + r * Math.cos(a), y: y + r * Math.sin(a), heading: a - Math.PI / 2, vx: r * -spin * Math.sin(a), vy: -r * -spin * Math.cos(a), radius: half * .82 }
  })
  const t = time % trainEvery - 4, clear = (from - to + 2 * length + (trainCars - 1) * carGap / r) / -spin
  return { cars, warning: t > -trainWarns && t < clear, down: smooth((t + trainWarns - .3) / .5) * (1 - smooth((t - clear) / .5)) }
}

// ---------------------------------------------------------------- what they do to cars
const pocketEdge = 25                             // units in from a pocket's rim that a car is out of the balls
const pitDrag = 2.3, pitCrawl = 165, pitDeep = 70, pitJostle = .9, pitBoost = .45    // 1/s of speed lost in the balls, down to these units/s; units in from the rim to the full of it; rad/s; share of the drag that is left with boost
const handAgain = 5, held = { snatch: .15, up: .5, shaken: .95, down: 1.3 }, slides = .04, heldHigh = 48, putDown = 190
const floats = 1.4, floatSpeed = 150, floatHigh = 24, floatAgain = 3
const rockKnock = 190, rockKeeps = .55
const bounceShare = .3, bounceLeast = 220, bounceTop = 210       // of the speed a car lands on the mattress at; units/s
const bouncerShare = .36
const softPush = 210, softBack = .22              // units/s² for each unit a car is into a nappy, and how much of that it gives back
const trainAside = 250, trainHop = 150, armKeeps = .5
const studDrag = .22, studTurn = .5
const again = 1.2                                 // s before the same thing can hit the same car again

const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: Spot, a: Area, more = 0) => car.x > a.x0 - more && car.x < a.x1 + more && car.y > a.y0 - more && car.y < a.y1 + more
function throwUp(car: GarageCar, vz: number, kind: string) {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz, airborneFor: 0, pitchAtTakeoff: car.pitch, peak: car.z, launchKind: kind })
}
/** How deep in the balls a car is: from 0 at the rim or in a pocket to 1. They drift over the road as well, so everyone has to push through. */
export function inBalls(pit: NurseryHazards['pit'], car: Spot) {
  return car.z > 20 ? 0 : clamp((pit.radius - Math.hypot(car.x - pit.x, car.y - pit.y)) / pitDeep) * clamp((pocketEdge - inPocket(pit, car.x, car.y)) / 45)
}

/** Knocks are noted in `world`, for their sound. `other` is a baby that makes up its day some other way than from the seed: the
 *  campaign's, which is after one driver (src/campaign/awake-baby.ts). */
export function nurseryHazards(spec: NurseryHazards, seed = 1, world: Pick<GarageWorld, 'hits'> = { hits: [] }, other?: (clock: NurseryClock) => BabyLife) {
  const clock: NurseryClock = { time: 0, seed, popped: spec.bubbles.rows.map(() => false), lulls: [] }
  let now = 0, life = babyLife(spec.baby, seed), lifeOf = String(seed)
  /** The baby's day, made up again when the seed is a new one or a lullaby plays. */
  const baby = () => {
    if (other) return other(clock)
    const { seed, lulls } = clock, key = [seed, ...lulls].join()
    if (key !== lifeOf) { lifeOf = key; life = babyLife(spec.baby, seed, lulls) }
    return life
  }
  /** Cars on the lullaby's button: only driving on to it presses it, not standing there. */
  const pressing = new WeakSet<GarageCar>()
  /** Cars in the hand or in a bubble: since when, from what pose, and where they were last put, to tell when a driver has recovered. */
  type Ride = NurseryRide & { clock: number; from: GarageCar; along: number; x: number; y: number }
  const rides = new Map<GarageCar, Ride>(), charges = new WeakMap<GarageCar, number>()
  /** When each thing last hit each car, and how fast that car was falling a step ago. */
  const hits = new WeakMap<GarageCar, Map<string, number>>(), falls = new WeakMap<GarageCar, number>()
  /** For how long each car has been near the baby's hand. */
  const near = new WeakMap<GarageCar, number>()
  const ready = (car: GarageCar, name: string) => {
    if (!hits.has(car)) hits.set(car, new Map())
    const mine = hits.get(car)!, last = mine.get(name)
    if (last !== undefined && now - last < again) return false
    mine.set(name, now)
    return true
  }
  const recent = (car: GarageCar, name: string, within = again) => now - (hits.get(car)?.get(name) ?? -99) < within

  const { path } = spec.bubbles, far = [0]
  for (let i = 1; i < path.length; i++) far.push(far[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]))
  const nearest = (x: number, y: number) => path.reduce((best, p, i) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(path[best][0] - x, path[best][1] - y) ? i : best, 0)
  function pathAt(d: number) {
    const i = Math.min(path.length - 2, Math.max(0, far.findIndex(f => f > d) - 1)), k = (d - far[i]) / (far[i + 1] - far[i]), [a, b] = [path[i], path[i + 1]]
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
  }
  function pickUp(car: GarageCar, by: Ride['by'], spot?: BabySpot) {
    clearDrift(car)
    rides.set(car, { by, clock: 0, from: { ...car }, along: far[nearest(car.x, car.y)], spot, x: car.x, y: car.y })
  }
  /** Moves a car that is being carried, and lets it go at the end. False if it is not: it never was, or its driver has recovered. */
  function carry(car: GarageCar) {
    const ride = rides.get(car)
    if (!ride) return false
    if (car.phase === 'crashed' || Math.hypot(car.x - ride.x, car.y - ride.y) > 40) { rides.delete(car); return false }
    const t = ride.clock += fixedStep, { from, spot } = ride, turnTo = (h: number, k: number) => from.heading + Math.atan2(Math.sin(h - from.heading), Math.cos(h - from.heading)) * k
    let at: Spot, heading: number, roll = 0, speed = 0
    if (spot) {
      const { grab, put, ahead } = spot, top = { x: (grab.x + put.x) / 2, y: (grab.y + put.y) / 2, z: grab.z + heldHigh }, shaken = clamp((t - held.up) / (held.shaken - held.up))
      // It skids to a stop while the hand comes down on it, and goes up with it.
      const skid = slides * (1 - Math.exp(-t / slides)), stopped = { x: from.x + from.vx * skid, y: from.y + from.vy * skid, z: from.z }, lift = smooth((t - held.snatch) / (held.up - held.snatch))
      at = t < held.up ? mix(stopped, top, lift) : mix(top, { ...put, z: put.z + 4 }, smooth((t - held.shaken) / (held.down - held.shaken)))
      heading = turnTo(Math.atan2(ahead[1], ahead[0]), lift) + .22 * Math.sin(t * 21) * Math.sin(Math.PI * shaken)
      roll = .4 * Math.sin(t * 17) * Math.sin(Math.PI * shaken)
      if (t >= held.down) speed = putDown
    } else {
      const p = pathAt(ride.along + floatSpeed * t), start = path[nearest(from.x, from.y)], settle = 1 - smooth(t / .8)
      at = { x: p.x + (from.x - start[0]) * settle, y: p.y + (from.y - start[1]) * settle, z: p.z + floatHigh * smooth(t / .3) + 3 * Math.sin(t * 5) }
      heading = turnTo(p.heading, smooth(t / .6))
      roll = .12 * Math.sin(t * 4)
      if (t >= floats) speed = floatSpeed
    }
    const done = speed > 0
    Object.assign(car, { ...at, heading, roll: done ? 0 : roll, pitch: 0, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading), vz: 0, turn: 0, phase: 'jump', airborneFor: 0, pitchAtTakeoff: 0, peak: at.z, launchKind: ride.by })
    Object.assign(ride, { x: at.x, y: at.y })
    // From now, so that whatever let it go cannot take it straight back.
    hits.get(car)?.set(ride.by, now)
    if (done) rides.delete(car)
    return true
  }

  function step(cars: readonly GarageCar[]) {
    now += fixedStep
    clock.time += fixedStep
    for (const car of cars) {
      const on = onGround(car) && car.z < 15 && Math.hypot(car.x - spec.lullaby.x, car.y - spec.lullaby.y) < spec.lullaby.radius + carHalfWidth
      if (on && !pressing.has(car) && lullabyAt(clock.lulls, clock.time).ready) clock.lulls = [...clock.lulls.slice(-1), Math.round(clock.time * 1000) / 1000]
      if (on) pressing.add(car)
      else pressing.delete(car)
    }
    const { time } = clock, { pit, horse, mattress, nappies, train, studs } = spec
    const rocker = horseAt(time), hand = handAt(spec.baby, baby(), time), bubbles = bubblesAt(spec.bubbles, time), rail = trainAt(train, time)
    // A driver who has left, or is out of the round, lets go of whatever carried them, or the baby's hand would stay full.
    for (const car of rides.keys()) if (!cars.includes(car)) rides.delete(car)
    const boosting = new Set<GarageCar>()
    for (const car of cars) {
      const charge = car.charge ?? 1
      if (charge < (charges.get(car) ?? charge)) boosting.add(car)
      charges.set(car, charge)
    }
    bubbles.forEach((b, i) => { if (b.gone) clock.popped[i] = false })
    for (const car of cars) {
      const fell = falls.get(car) ?? 0
      falls.set(car, car.phase === 'crashed' ? 0 : car.vz)
      if (carry(car) || car.phase === 'crashed') continue
      const ground = onGround(car), speed = Math.hypot(car.vx, car.vy)

      // The ball pit: a drag that never quite stops a car, and a nudge this way and that. Boost ploughs through.
      const deep = ground ? inBalls(pit, car) : 0
      if (deep) {
        const keep = speed > pitCrawl ? Math.max(pitCrawl / speed, Math.exp(-pitDrag * (boosting.has(car) ? pitBoost : 1) * deep * fixedStep)) : 1
        car.vx *= keep
        car.vy *= keep
        car.heading += pitJostle * deep * Math.min(1, speed / 300) * Math.sin(car.x * .09 + car.y * .05) * Math.cos(car.y * .11) * fixedStep
      }
      if (speed > 120 && onStuds(studs, car)) {
        const keep = Math.exp(-studDrag * fixedStep)
        car.vx *= keep
        car.vy *= keep
        car.heading += studTurn * Math.min(1, speed / 435) * Math.sin(car.x * .31) * Math.cos(car.y * .29) * fixedStep
      }

      // The rockers knock a car on to the free part of the lane; they never push it against the wall.
      if (car.z < 20 && rocker.up * rockHigh < rockLeast && Math.abs(car.x - horse.x) < 160 && !recent(car, 'horse')) {
        for (const side of [-1, 1]) {
          const y = Math.max(horse.y + horse.radius, Math.min(horse.y1, car.y)), x = horse.x + side * horse.apart
          const reachX = Math.abs(Math.cos(car.heading)) * carHalfLength + Math.abs(Math.sin(car.heading)) * carHalfWidth, reachY = Math.abs(Math.sin(car.heading)) * carHalfLength + Math.abs(Math.cos(car.heading)) * carHalfWidth
          if (Math.abs(car.x - x) > reachX + 6 || Math.abs(car.y - y) > reachY + horse.radius || !ready(car, 'horse')) continue
          noteHit(world, 'Rocking horse', 260, car)
          car.vx *= rockKeeps
          car.vy = Math.min(car.vy, 0) * rockKeeps - rockKnock
          break
        }
      }

      // The hand snatches a car that stays near it for a moment too long, one at a time, and sets it down a little further on.
      near.set(car, hand?.grabbing && inDanger(hand, car) ? (near.get(car) ?? 0) + fixedStep : 0)
      if (hand && near.get(car)! > hand.quick
        && !recent(car, 'hand', handAgain) && ![...rides.values()].some(r => r.by === 'hand') && ready(car, 'hand')) { pickUp(car, 'hand', hand.spot); continue }

      const bubble = recent(car, 'bubble', floatAgain) ? -1 : bubbles.findIndex((b, i) => !clock.popped[i] && b.size > .9 && Math.abs(car.z + 8 - b.z) < b.radius + 8 && Math.hypot(car.x - b.x, car.y - b.y) < b.radius + 4)
      if (bubble >= 0 && ready(car, 'bubble')) { clock.popped[bubble] = true; pickUp(car, 'bubble'); continue }

      // The mattress gives, and gives back.
      if (car.phase === 'landed' && fell < -bounceLeast && within(car, mattress) && Math.abs(car.z - mattress.z) < 6 && ready(car, 'mattress')) throwUp(car, Math.min(bounceTop, -fell * bounceShare), 'mattress')

      for (const soft of nappies) {
        if (Math.abs(car.z - soft.z) > 30) continue
        const cos = Math.cos(car.heading), sin = Math.sin(car.heading), dx = soft.x - car.x, dy = soft.y - car.y
        const a = Math.max(-carHalfLength, Math.min(carHalfLength, dx * cos + dy * sin)), b = Math.max(-carHalfWidth, Math.min(carHalfWidth, dy * cos - dx * sin))
        const ox = a * cos - b * sin - dx, oy = a * sin + b * cos - dy, away = Math.hypot(ox, oy), into = soft.radius - away
        if (into <= 0) continue
        const nx = away > .5 ? ox / away : 0, ny = away > .5 ? oy / away : -1, out = car.vx * nx + car.vy * ny, push = softPush * into * (out > 0 ? softBack : 1) * fixedStep
        car.vx += nx * push
        car.vy += ny * push
      }

      // Off the end of the bouncer: the faster, the further.
      if (car.phase === 'jump' && car.launchKind === 'bouncer' && car.airborneFor <= fixedStep * 1.5 && car.vz > 20 && ready(car, 'bouncer')) car.vz += bouncerShare * speed

      if (car.z < 45) {
        if (rail.cars.some(c => Math.hypot(c.x - car.x, c.y - car.y) < 90) && !recent(car, 'train')) {
          const { barrier } = train, along = Math.cos(barrier.heading), across = Math.sin(barrier.heading)
          for (const wagon of rail.cars) {
            const probe = { ...car }
            if (!onRails(train, wagon) || !knockOff(probe, wagon) || !ready(car, 'train')) continue
            // Off the line, forwards or back along the road, never on ahead of the train into the tunnel.
            const side = Math.sign((car.x - wagon.x) * along + (car.y - wagon.y) * across) || 1
            noteHit(world, 'Train', 300, car)
            car.vx = along * side * trainAside + wagon.vx * .12
            car.vy = across * side * trainAside + wagon.vy * .12
            throwUp(car, trainHop, 'train')
            break
          }
        }
        // The barrier's arm covers the left of the road. It is light: a car loses speed, and it swings up again.
        const { barrier } = train, dx = car.x - barrier.x, dy = car.y - barrier.y, u = dx * Math.cos(barrier.heading) + dy * Math.sin(barrier.heading), v = dy * Math.cos(barrier.heading) - dx * Math.sin(barrier.heading)
        if (rail.down > .7 && ground && u > -carHalfLength - 4 && u < 0 && v < 18 && v > -barrier.half - 10 && speed > 60 && car.vx * Math.cos(barrier.heading) + car.vy * Math.sin(barrier.heading) > 0 && ready(car, 'arm')) { noteHit(world, 'Barrier', speed, car); car.vx *= armKeeps; car.vy *= armKeeps }
      }
    }
  }
  /** What is carrying this car, and for how long it has. */
  const carried = (car: GarageCar) => rides.get(car)
  /** What a room's server says it is, or a moment between two steps, for drawing. */
  const show = (now: NurseryClock) => { Object.assign(clock, now) }
  return { clock, step, spec, carried, baby, show }
}
/** Is this wagon out between the tunnels? */
export const onRails = ({ x, y, from, to }: NurseryHazards['train'], wagon: { x: number; y: number }) => {
  const a = Math.atan2(wagon.y - y, wagon.x - x), full = a < 0 ? a + 2 * Math.PI : a
  return full < from + .08 && full > to - .08
}
/** Is a car standing here out of reach of everything? For where a round starts again. */
export function hazardFree({ horse, baby, bubbles, train, pit }: NurseryHazards, car: Spot) {
  const far = (at: Spot, reach: number) => Math.abs(car.z - at.z) > 60 || Math.hypot(car.x - at.x, car.y - at.y) > reach + 24
  return far(horse, 150) && baby.spots.every(({ grab }) => far(grab, 130)) && far({ ...bubbles, x: (bubbles.x + bubbles.to) / 2 }, 190) && (Math.abs(Math.hypot(car.x - train.x, car.y - train.y) - train.r) > 60 || car.z > 45) && far(pit, pit.radius)
}
