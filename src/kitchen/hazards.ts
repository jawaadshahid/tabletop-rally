// What gets in the way in the Kitchen. art/kitchen/build-kitchen.mjs places it all. Nearly everything runs off one clock that
// repeats every `kitchenCycle` seconds. Only the washing-up bottle waits for a car, and the ice melts where it was pushed to.
import { clearDrift, fixedStep } from '../driving.ts'
import { boxOverlap, carBody } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld, LooseProp } from '../garage/garage-physics.ts'
import { planTumble, restingLift } from '../garage/tumble.ts'

type Spot = { x: number; y: number; z: number }
type Patch = Spot & { halfX: number; halfY: number }
export type KitchenHazards = {
  burners: (Spot & { pan: number; reach: number })[]
  hood: Patch & { foot: number; lip: number; down: number }
  bottle: Patch & { high: number; slicks: (Spot & { rx: number; ry: number })[] }
  ice: Spot & { from: Spot; wet: number }
  susan: Spot & { radius: number }
  pin: Spot & { from: number; to: number; radius: number; half: number }
  kettle: Spot & { long: number; half: number }
  toaster: Patch & { aim: Spot; way: number }
  knife: Patch & { high: number }
}
/** `squirted` is how long ago the bottle was driven over, `aim` which of its slicks it made, `pin` how far the
 *  rolling pin is from where it lies at rest, and `wet` where the ice cubes melted last. */
export type KitchenClock = { time: number; squirted: number; aim: number; pin: number; wet: [number, number][] }

/** Everything on the clock fits into this many seconds a whole number of times. */
export const kitchenCycle = 24
const gravity = 1250
const part = (time: number, every: number, late = 0) => ((time - late) % every + every) % every
const clamp = (v: number) => Math.max(0, Math.min(1, v))
/** 0 before `from`, then up to 1 at `to`. */
const rise = (t: number, from: number, to: number) => clamp((t - from) / (to - from))

// ---------------------------------------------------------------- where everything is at a moment
const burnerEvery = 6, burnerSparks = .45, burnerWarn = 1.3, burnerOn = 1.5
/** The burners go one after the other, the way the cars drive. `glow` is the warning, 0 to 1, and `flame` how far the fire is out. */
export function burnerAt(i: number, time: number) {
  const t = part(time, burnerEvery, i * 2)
  // It clicks and sparks, the gas catches low and blue, and then it burns. `glow` is its light, over all that it burns.
  return { spark: t < burnerSparks, gas: Math.min(rise(t, burnerSparks, burnerSparks + .2), 1 - rise(t, burnerWarn + burnerOn, burnerWarn + burnerOn + .3)),
    glow: t < burnerWarn + burnerOn ? clamp(t / .25) : clamp(1 - (t - burnerWarn - burnerOn) / .6),
    flame: Math.min(rise(t, burnerWarn, burnerWarn + .15), 1 - rise(t, burnerWarn + burnerOn - .2, burnerWarn + burnerOn)) }
}
/** How hard the extractor fan pulls, 0 to 1: it winds up slowly, so it can be seen coming. */
export function hoodAt(time: number) {
  const t = part(time, 8)
  return Math.min(rise(t, 2, 3.6) ** 2, 1 - rise(t, 6.6, 8))
}
/** The kettle shakes first, then blows, and swings round from across the road to along it. `angle` is a heading. */
export function kettleAt(time: number) {
  const t = part(time, 6, 1), swung = rise(t, 1.7, 3)
  return { rumble: t < 1.4 ? t / 1.4 : 0, jet: Math.min(rise(t, 1.4, 1.55), 1 - rise(t, 3.5, 3.7)), angle: -steamSwing * swung * swung * (3 - 2 * swung) * (1 - rise(t, 4, 5)) }
}
const susanEvery = 6, susanSpin = 1.75
/** The turntable jerks to and fro, spins up, and stops again. `spin` is in rad/s, and `way` the way it goes this time. */
export function susanAt(time: number) {
  const t = part(time, susanEvery), way = part(time, 2 * susanEvery) < susanEvery ? 1 : -1
  return { warning: t < 1.2, way, spin: way * susanSpin * Math.min(rise(t, 1.2, 1.7), 1 - rise(t, 5, 5.6)) }
}
/** How far round it is, for drawing: it ends each time where the last one began. */
export function susanTurn(time: number) {
  const t = part(time, susanEvery), far = t < 1.2 ? 0 : t < 1.7 ? (t - 1.2) ** 2 : t < 5 ? .25 + t - 1.7 : t < 5.6 ? 3.55 + (t - 5) - (t - 5) ** 2 / 1.2 : 3.85
  const { way } = susanAt(time), whole = susanSpin * 3.85
  return way > 0 ? susanSpin * far : whole - susanSpin * far
}
export const toastEvery = 6
const toastGlow = 2.4, toastHigh = 150          // seconds, and how far over the forks it throws a car
/** The lever goes down and the slots glow brighter and brighter; then the toast pops, and stands up for a moment. */
export function toastAt(time: number) {
  const t = part(time, toastEvery), pop = toastEvery - t
  return { glow: rise(t, toastEvery - toastGlow, toastEvery), pop, up: t < .7 && time >= 0 ? 1 - rise(t, .35, .7) : 0 }
}
const iceEvery = 12, iceWarn = 1.2, iceStays = 6.2, iceMelts = .8, wetStays = 2.6
export const knifeEvery = 4
const knifeUp = 1.5, knifeDrop = .09
/** The knife lies on the board, a low wall. Then it lifts, hangs there shaking, and chops: `up` is how far it is off the board, 0 to
 *  1, and `since` how long ago it came down. */
export function knifeAt(time: number) {
  const t = part(time, knifeEvery, 1.3)
  return { up: t < knifeUp ? Math.min(rise(t, 0, .4), 1 - rise(t, knifeUp - knifeDrop, knifeUp)) : 0, warning: t < knifeUp - knifeDrop, falling: t >= knifeUp - knifeDrop && t < knifeUp, since: t - knifeUp }
}
/** The bag shakes, the cubes shoot out over the road, melt after a while, and leave puddles that dry. */
export function iceAt(time: number) {
  const t = part(time, iceEvery, 2) - iceWarn, gone = iceStays + iceMelts
  return { shaking: t < 0, out: t >= 0 && t < gone, size: 1 - .7 * rise(t, iceStays, gone), wet: t < gone ? 0 : 1 - rise(t, gone + wetStays - .6, gone + wetStays), since: t }
}
export const soapWarn = .15, soapStays = 5, soapAgain = 9
/** How big the puddle of washing-up liquid is, 0 to 1. */
export const soapAt = (squirted: number) => Math.min(rise(squirted, soapWarn, soapWarn + .5), 1 - rise(squirted, soapStays, soapStays + 1.2))

// ---------------------------------------------------------------- what they do to cars
const touch = 13                                // units: nearer to a flame than this, a car is burnt
// The fan: how fast it lifts a car, over what the board's slope gives it; the share of its weight it takes, and gives back to set it
// down; and how it keeps it in the middle of the draught, so that a car that flies a little crooked still lands on the worktop.
const hoodLift = 42, boardRises = .34, hoodLifts = .86, hoodSettles = 1.5, hoodMiddle = 5, hoodSteadies = 3.2
const steamSwing = 1.25, steamPush = 1500, steamTop = 560   // radians, units/s², and the fastest it blows a car along
const susanTurns = .45                          // of its turning that a car takes on: tyres scrub
const wetGrip = .35, soapGrip = .28
const soapTurn = .4, soapHop = 150              // rad/s: turning faster than this aims the bottle to that side
const soapedFor = 1.6, soapedGrip = .5, soapShove = 90   // a car that the jet itself hits is knocked aside, and has soap on its tyres
// The rolling pin lies where the dough is thinnest, and moves only when a car knocks it. The dough is thicker towards its ends, so the
// pin slows, rolls back and settles.
const pinWeighs = .5, pinTop = 330              // of a car, and the fastest a knock sends it
const doughRises = 1.1, doughSlows = .75, doughHolds = 13   // 1/s² for each unit from the middle, 1/s, and units/s²: it stops for good below this
const pinSlips = 200                            // units/s: how fast a car that pushes it slides off along the round wood, to its free end
const floats = .8                               // the fan carries cars once it pulls this hard: with less they would sink into the board
const honeyDrag = 3.4, honeyCrawl = 95          // 1/s, down to this speed: a slow car is never held
const iceSlide = 1.013                          // of its speed a step: ice keeps going where other loose things stop
const iceWay = [[-.5, -1], [-.22, -1.12], [0, -.92], [.24, -1.1], [.52, -.98]], iceSpeed = 290
const hidden = -218
// Peas and grapes give: a car keeps this share of the speed that hitting one would have cost it. So do the rounds of carrot.
const gives: Record<string, number> = { Pea: .9, Grape: .75, Slice: .8 }
const sliceFlies = 190

const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: Spot, p: Patch, more = 0) => Math.abs(car.z - p.z) < 6 && Math.abs(car.x - p.x) < p.halfX + more && Math.abs(car.y - p.y) < p.halfY + more
const isIce = (item: LooseProp) => item.name.startsWith('Ice.')

/** A car over the flames goes up in the air and tumbles, like any crash, and then comes back. */
function burn(car: GarageCar, from: Spot) {
  const away = Math.atan2(car.y - from.y, car.x - from.x)
  car.vx = .4 * car.vx + 70 * Math.cos(away)
  car.vy = .4 * car.vy + 70 * Math.sin(away)
  const tumble = planTumble(car, 420)
  clearDrift(car)
  car.phase = 'crashed'
  car.wreck = { ...tumble, clock: 0, fade: 1, angle: 0, from: { pitch: car.pitch, roll: car.roll, heading: car.heading } }
  car.vz = 130
  car.lift = restingLift(car, tumble.towards, 0)
}
function hop(car: GarageCar, speed: number, kind: string) {
  clearDrift(car)
  Object.assign(car, { phase: 'jump', vz: speed, pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: kind, peak: car.z })
}
/** Air on a car: it drags it sideways, and hardly helps or holds it lengthwise. */
function push(car: GarageCar, x: number, y: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading), along = (x * cos + y * sin) * .3, across = y * cos - x * sin
  car.vx += along * cos - across * sin
  car.vy += along * sin + across * cos
}
/** Something solid that moves, and will not stop for a car: the car goes with it, or is moved out of its way. */
function shove(car: GarageCar, thing: Patch & { high: number; vx: number; vy: number }) {
  const hit = boxOverlap(carBody(car), { x: thing.x, y: thing.y, z0: thing.z, z1: thing.z + thing.high, cos: 1, sin: 0, halfX: thing.halfX, halfY: thing.halfY })
  if (!hit) return false
  car.x += hit.nx * hit.depth
  car.y += hit.ny * hit.depth
  const speed = Math.min(0, (car.vx - thing.vx) * hit.nx + (car.vy - thing.vy) * hit.ny)
  car.vx -= 1.15 * speed * hit.nx
  car.vy -= 1.15 * speed * hit.ny
  return true
}
/** Is the fan holding this car up? */
export const carried = ({ hood }: KitchenHazards, { time }: KitchenClock, car: Spot & Pick<GarageCar, 'phase'>) =>
  car.phase === 'jump' && hoodAt(time) > 0 && car.z > hood.z - 6 && Math.abs(car.x - hood.x) < hood.halfX && Math.abs(car.y - hood.y) < hood.halfY
export const restingClock = (): KitchenClock => ({ time: 0, squirted: soapAgain, aim: 0, pin: 0, wet: [] })
/** How slippery the puddles that come and go make this spot: the share of their grip tyres keep. */
export function wetAt(spec: KitchenHazards, { time, squirted, aim, wet }: KitchenClock, { x, y, z }: Spot) {
  const puddle = spec.bottle.slicks[aim], soap = soapAt(squirted), water = iceAt(time).wet
  if (soap > .1 && Math.abs(z - puddle.z) < 6 && Math.hypot((x - puddle.x) / puddle.rx, (y - puddle.y) / puddle.ry) < soap) return soapGrip
  if (water > .1 && Math.abs(z - spec.ice.z) < 6 && wet.some(([wx, wy]) => Math.hypot(x - wx, y - wy) < spec.ice.wet)) return wetGrip
  return 1
}

/** Steps the hazards, once the cars and the loose things have been stepped. */
export function kitchenHazards(spec: KitchenHazards, world: Pick<GarageWorld, 'support'>, props: LooseProp[]) {
  const clock = restingClock(), cubes = props.filter(isIce), bagged = cubes.map(({ x, y, heading, cos, sin }) => ({ x, y, heading, cos, sin }))
  const home = new Map(props.filter(p => !isIce(p)).map(p => [p, { x: p.x, y: p.y, z0: p.z0, z1: p.z1, heading: p.heading, cos: p.cos, sin: p.sin }]))
  const last = new WeakMap<GarageCar, { x: number; y: number; z: number; vx: number; vy: number }>(), soaped = new WeakMap<GarageCar, number>(), alone = new Map<LooseProp, number>()
  const squashy = props.flatMap(item => { const give = gives[item.name.split('.')[0]]; return give ? [{ item, give }] : [] })
  const slices = props.filter(p => p.name.startsWith('Slice.')), cut = slices.map(({ x, y, z0, z1, heading, cos, sin }) => ({ x, y, z0, z1, heading, cos, sin }))
  let spilt = false, squirter: GarageCar | undefined, rolls = 0

  function rollPin() {
    const { x, from, to } = spec.pin, back = -doughRises * clock.pin
    if (Math.abs(rolls) < 1 && Math.abs(back) < doughHolds) rolls = 0
    else {
      rolls += (back - doughSlows * rolls) * fixedStep
      rolls -= Math.sign(rolls) * Math.min(Math.abs(rolls), doughHolds * fixedStep)
    }
    const at = clock.pin + rolls * fixedStep
    clock.pin = Math.max(from - x, Math.min(to - x, at))
    if (clock.pin !== at) rolls = 0
  }
  /** A car and the pin knock each other, by what they weigh. */
  function knockPin(car: GarageCar) {
    const { pin } = spec, hit = boxOverlap(carBody(car), { x: pin.x + clock.pin, y: pin.y, z0: pin.z, z1: pin.z + 2 * pin.radius, cos: 1, sin: 0, halfX: pin.radius, halfY: pin.half })
    if (!hit) return
    car.x += hit.nx * hit.depth
    car.y += hit.ny * hit.depth
    const closing = Math.min(0, (car.vx - rolls) * hit.nx + car.vy * hit.ny), knock = -1.15 * closing / (1 + hit.nx * hit.nx / pinWeighs)
    car.vx += knock * hit.nx
    car.vy += knock * hit.ny
    if (knock > .5 && Math.abs(hit.nx) > .7) car.y += pinSlips * fixedStep
    rolls = Math.max(-pinTop, Math.min(pinTop, rolls - knock * hit.nx / pinWeighs))
  }

  function stepIce() {
    const ice = iceAt(clock.time)
    if (ice.out && !spilt) {
      spilt = true
      clock.wet = []
      for (const [i, cube] of cubes.entries()) {
        const [x, y] = iceWay[i % iceWay.length]
        Object.assign(cube, { x: spec.ice.from.x + (i - 2) * 30, y: spec.ice.from.y, z0: spec.ice.from.z, z1: spec.ice.from.z + cube.top, vx: .5 * x * iceSpeed, vy: y * iceSpeed, vz: 60, spin: 3 * x, fallen: false })
      }
    }
    if (!ice.out && spilt) {
      spilt = false
      clock.wet = cubes.filter(c => Math.abs(c.z0 - spec.ice.z) < 6).map(c => [Math.round(c.x), Math.round(c.y)])
      for (const [i, cube] of cubes.entries()) Object.assign(cube, bagged[i], { z0: hidden, z1: hidden + cube.top, vx: 0, vy: 0, vz: 0, spin: 0, fallen: false })
    }
    if (spilt) for (const cube of cubes) if (!cube.vz) {
      cube.vx *= iceSlide
      cube.vy *= iceSlide
    }
  }
  /** Loose things go back to their places once nobody has been near them, or their places, for a while. */
  function tidy(cars: GarageCar[]) {
    for (const [item, place] of home) {
      const moved = item.fallen || Math.hypot(item.x - place.x, item.y - place.y) > 3
      const near = cars.some(car => Math.hypot(car.x - place.x, car.y - place.y) < 420 || !item.fallen && Math.hypot(car.x - item.x, car.y - item.y) < 420)
      const time = moved && !near ? (alone.get(item) ?? 0) + fixedStep : 0
      alone.set(item, time)
      if (time > 3) Object.assign(item, place, { vx: 0, vy: 0, vz: 0, spin: 0, fallen: false })
    }
  }

  function step(cars: GarageCar[]) {
    const before = toastAt(clock.time).pop, uncut = knifeAt(clock.time).since < 0
    clock.time = (clock.time + fixedStep) % kitchenCycle
    clock.squirted = Math.min(soapAgain, clock.squirted + fixedStep)
    const popped = toastAt(clock.time).pop > before + 1, pull = hoodAt(clock.time), { jet, angle } = kettleAt(clock.time)
    const { spin } = susanAt(clock.time)
    const chop = knifeAt(clock.time), chopped = uncut && chop.since >= 0, blade = { ...spec.knife, z0: spec.knife.z, z1: spec.knife.z + spec.knife.high, cos: 1, sin: 0 }
    // Each chop cuts new rounds off the carrot, and they fly across the road.
    if (chopped) for (const [i, slice] of slices.entries()) Object.assign(slice, cut[i], { vx: (i - 1) * 60 - 30, vy: -sliceFlies - 45 * i, vz: 170, spin: 5 - 3 * i, fallen: false })
    stepIce()
    rollPin()
    tidy(cars)
    squirt(cars)
    for (const car of cars) {
      const was = last.get(car)
      if (car.phase !== 'crashed') act(car, was)
      last.set(car, { x: car.x, y: car.y, z: car.z, vx: car.vx, vy: car.vy })
    }
    function act(car: GarageCar, was?: { x: number; y: number; z: number; vx: number; vy: number }) {
      if (was && !onGround(car)) holdUp(car, was)
      // What is soft is knocked away and hardly slows a car.
      if (was) for (const { item, give } of squashy) {
        if (item.fallen || !(item.vx || item.vy) || Math.hypot(item.x - car.x, item.y - car.y) > 34 || car.vx * was.vx + car.vy * was.vy > was.vx * was.vx + was.vy * was.vy - 1) continue
        car.vx += (was.vx - car.vx) * give
        car.vy += (was.vy - car.vy) * give
      }
      // Under the knife as it comes down is a crash; while it lies on the board it is a wall across half the road.
      if (Math.abs(car.z - spec.knife.z) < 20) {
        if ((chopped || chop.falling) && boxOverlap(carBody(car), blade)) return burn(car, { ...spec.knife, y: spec.knife.y + spec.knife.halfY })
        if (chop.up < .05) shove(car, { ...spec.knife, vx: 0, vy: 0 })
      }
      const burnt = spec.burners.find((b, i) => burnerAt(i, clock.time).flame > .5 && car.z - b.z > -4 && car.z - b.z < 45 && Math.hypot(car.x - b.x, car.y - b.y) < b.reach + touch)
      if (burnt) return burn(car, burnt)

      const { hood } = spec
      if (pull && car.z > hood.z - 6 && Math.abs(car.x - hood.x) < hood.halfX && Math.abs(car.y - hood.y) < hood.halfY) {
        // Only a car that is on its way through is lifted, and once: it lands past the place where that happens.
        if (onGround(car) && pull > floats && car.x > hood.foot && car.x < hood.lip && car.vx > 120) hop(car, boardRises * car.vx + hoodLift, 'fan')
        else if (!onGround(car)) {
          // Weightless until it is over the board's lip, then as light as on the moon, and set down again before the corner. Its speed is its own.
          const light = car.x < hood.lip ? 1 : hoodLifts - hoodSettles * rise(car.x, hood.down, hood.x + hood.halfX)
          car.vz += gravity * light * pull * fixedStep
          car.vy += ((hood.y - car.y) * hoodMiddle - car.vy * hoodSteadies) * pull * fixedStep
        }
      }
      if (Math.abs(car.z - spec.pin.z) < 20) knockPin(car)
      if (!onGround(car)) return

      // The toast throws whoever is on the toaster up to the forks, however they got there. One that is only half on it is knocked off.
      if (popped && within(car, spec.toaster, 8)) return pop(car)
      if (clock.squirted >= soapAgain && within(car, spec.bottle, 6)) {
        clock.squirted = 0
        clock.aim = Math.abs(car.turn) < soapTurn ? 0 : car.turn < 0 ? 1 : 2
        squirter = car
        hop(car, soapHop, 'bottle')
        return
      }

      const { susan } = spec
      if (spin && car.z < 6 && Math.hypot(car.x - susan.x, car.y - susan.y) < susan.radius) {
        const dx = car.x - susan.x, dy = car.y - susan.y
        car.x -= dy * spin * fixedStep
        car.y += dx * spin * fixedStep
        car.heading += susanTurns * spin * fixedStep
      }
      const { kettle } = spec
      if (jet && Math.abs(car.z - kettle.z) < 20) {
        const cos = Math.cos(angle), sin = Math.sin(angle), dx = car.x - kettle.x, dy = car.y - kettle.y, along = dx * cos + dy * sin
        if (along > 0 && along < kettle.long && Math.abs(dy * cos - dx * sin) < kettle.half) {
          // Gentler on a slow car, or one that has just been put back here would be blown off again. A car it catches from behind is
          // blown along, up to a good boost's speed.
          const force = steamPush * jet * fixedStep * (.3 + .7 * clamp(Math.hypot(car.vx, car.vy) / 250)), behind = Math.cos(car.heading - angle)
          if (behind < .7) push(car, force * cos, force * sin)
          else if (car.vx * cos + car.vy * sin < steamTop) {
            car.vx += .6 * force * cos
            car.vy += .6 * force * sin
          }
        }
      }
      const speed = Math.hypot(car.vx, car.vy)
      if (speed > honeyCrawl && world.support(car.x, car.y, car.z)?.kind === 'honey') {
        const keep = 1 - (1 - honeyCrawl / speed) * honeyDrag * fixedStep
        car.vx *= keep
        car.vy *= keep
      }
      const left = soaped.get(car) ?? 0, grip = Math.min(wetAt(spec, clock, car), left > 0 ? soapedGrip : 1)
      if (left > 0) soaped.set(car, left - fixedStep)
      if (grip < 1 && was && Math.hypot(car.x - was.x, car.y - was.y) < 20) {
        // Slippery: only part of what the tyres did in this step.
        const vx = was.vx + (car.vx - was.vx) * grip, vy = was.vy + (car.vy - was.vy) * grip
        car.x += (vx - car.vx) * fixedStep
        car.y += (vy - car.vy) * fixedStep
        car.vx = vx
        car.vy = vy
      }
    }
  }

  /** Ramps are solid from above, whichever way a car comes down on one: one that drops slower than the slope rises lands on it. */
  function holdUp(car: GarageCar, was: Spot) {
    const slope = world.support(car.x, car.y, car.z, 40)
    if (slope?.kind !== 'ramp' || slope.height <= car.z) return
    const before = slope.height - slope.gx * (car.x - was.x) - slope.gy * (car.y - was.y)
    if (was.z < before - .5 || Math.hypot(car.x - was.x, car.y - was.y) > 20) return
    clearDrift(car)
    Object.assign(car, { z: slope.height, vz: 0, phase: 'landed', peak: slope.height })
  }
  /** While the soap is in the air it hits whoever is in its way, once: all but the car that sent it. */
  function squirt(cars: GarageCar[]) {
    const { squirted } = clock, { x, y, z } = spec.bottle, slick = spec.bottle.slicks[clock.aim]
    if (squirted < soapWarn || squirted > soapWarn + .55) return
    for (const car of cars) {
      if (car === squirter || car.phase === 'crashed' || (soaped.get(car) ?? 0) > 0 || Math.abs(car.z - z) > 20) continue
      if (Math.hypot((car.x - slick.x) / (slick.rx + 10), (car.y - slick.y) / (slick.ry + 10)) > 1) continue
      const far = Math.hypot(car.x - x, car.y - y) || 1
      soaped.set(car, soapedFor)
      push(car, soapShove * (car.x - x) / far, soapShove * (car.y - y) / far)
    }
  }

  function pop(car: GarageCar) {
    const { toaster } = spec, { aim } = toaster, half = !within(car, { ...toaster, halfX: toaster.halfX - 1, halfY: toaster.halfY - 1 })
    hop(car, 0, 'toast')
    if (half) {
      // Down on to the open worktop, on the road's side.
      car.vz = 260
      car.vx = -170
      car.vy *= .5
      return
    }
    // As high as it takes to come down on the forks from above, whatever the speed it came with.
    const top = aim.z - car.z + toastHigh, down = Math.sqrt(2 * toastHigh / gravity)
    car.vz = Math.sqrt(2 * gravity * top)
    const time = car.vz / gravity + down
    car.vx = (aim.x - car.x) / time
    car.vy = (aim.y - car.y) / time
    // Set down facing along the forks, so that it only has to drive on.
    car.heading = toaster.way
  }
  /** As a new round finds it: the bottle is full, its puddle has gone, and the pin lies still. */
  function settle() {
    clock.squirted = soapAgain
    squirter = undefined
    clock.pin = rolls = 0
  }
  return { clock, step, settle, get rolling() { return rolls !== 0 }, soaped: (car: GarageCar) => (soaped.get(car) ?? 0) > 0 }
}

/** Is a car standing here out of reach of everything? For where a round starts again. */
export function hazardFree({ burners, hood, bottle, ice, susan, pin, kettle, toaster, knife }: KitchenHazards, car: Spot) {
  const by = 24, near = (p: Patch) => within(car, p, by) || Math.abs(car.z - p.z) < 60 && Math.abs(car.x - p.x) < p.halfX + by && Math.abs(car.y - p.y) < p.halfY + by
  return !(burners.some(b => Math.abs(car.z - b.z) < 60 && Math.hypot(car.x - b.x, car.y - b.y) < b.reach + by) || near(hood) || near(toaster) || near(knife) ||
    bottle.slicks.some(s => near({ ...s, halfX: s.rx, halfY: s.ry })) || near(bottle) ||
    near({ ...ice, halfX: 180, halfY: 140 }) ||
    near({ ...susan, halfX: susan.radius, halfY: susan.radius }) ||
    near({ ...pin, x: (pin.from + pin.to) / 2, halfX: (pin.to - pin.from) / 2 + pin.radius, halfY: pin.half }) ||
    near({ ...kettle, x: kettle.x + kettle.long / 2, y: kettle.y - kettle.long / 2, halfX: kettle.long / 2, halfY: kettle.long / 2 + kettle.half }))
}
