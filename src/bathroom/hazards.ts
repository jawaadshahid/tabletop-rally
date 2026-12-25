// What gets in the way in the bathroom, and where the floor is slippery. Everything that moves by itself runs off one clock
// that repeats every `cycle` seconds, so that everyone in a room could later see the same thing. The toothpaste, the scales and
// the floating mats answer to cars. art/bathroom/build-bathroom.mjs places them all.
import { clearDrift, fixedStep } from '../driving.ts'
import { gymCycle, knockOff } from '../garage/gym.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number; z: number }
type Patch = Spot & { halfX: number; halfY: number }
export type Float = Patch & { c: string; quick: boolean }
export type BathroomHazards = {
  /** The toilet: the middle of the bowl, and how far out the current is felt. */
  flush: Spot & { reachX: number; reachY: number }
  /** A tube of toothpaste: drive over its belly and it squirts the patch in front of it. */
  paste: { pad: Patch; gel: Patch }
  /** The basin; z is its bottom. */
  sink: Spot & { rx: number; ry: number; plug: number }
  /** The electric toothbrush: where its head is, and how far off a car is shaken. */
  brush: Spot & { radius: number; reach: number }
  /** The shaver goes from x0 to x1 and back along y. */
  shaver: { x0: number; x1: number; y: number; z: number; radius: number }
  floats: Float[]
  /** The bathroom scales; past `spring` they throw a car on. */
  scales: Patch & { spring: number }
  /** The shower tray. In front of `dry` stands a raised strip that stays dry. */
  shower: Patch & { dry: number }
}

export const cycle = gymCycle                    // 19.2 s, and a whole number of everything below
const flushEvery = 9.6, flushWarn = 1.3, flushPull = 2.8
const flushForce = 1050, flushSwirl = 450        // units/s² towards the bowl and round it, next to the water
const sinkEvery = 6.4, sinkWarn = 1.8, sinkGush = 2.2, sinkSpin = .9    // s: drips, gush, and how long the whirlpool takes to die down
const sinkForce = 1050, sinkSwirl = 480, sinkSlow = 85                 // ...and the plughole swallows only a car slower than this
const brushEvery = 4.8, brushWarn = .7, brushBuzz = 1.9, brushForce = 15000, brushBeat = 4.5   // units/s², shakes a second
const shaverKnock = 170                          // units/s: the most it throws a car sideways
const shaverRoll = 260                           // ...and how fast its heads roll one off towards the open side
const shaverTurn = 2.5                           // radians/s: and turns its nose that way
const showerEvery = 9.6, showerAt = 4, showerWarn = 1.6, showerSpray = 2.6, showerDry = 2.6, showerForce = 1300
const pasteWait = .15, pasteSquirt = .35, pasteStays = 4.5, pasteAgain = 7
const slow = 60                                  // units/s: slower than this is as good as standing on a float
export const matHolds = 1.5, spongeHolds = .7    // s a float bears a car that stands on it
const springUp = 230, springNeeds = 250          // units/s it throws a car up at, and the speed that takes
const budReach = 21, budGrip = .55, budKick = .75   // ear buds: how near a car's middle they get under its wheels, the grip left on them, and how fast they roll off
const wetGrip = .3, gelGrip = .22, swirlGrip = .6, wetDrag = .5
const through = 20                               // units
const jolt = 30                                  // units/s in one step: a knock, which wet tyres do not soften

const grounded = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: GarageCar, p: Patch) => Math.abs(car.x - p.x) < p.halfX && Math.abs(car.y - p.y) < p.halfY && Math.abs(car.z - p.z) < 12
const share = (v: number) => Math.max(0, Math.min(1, v))
/** Up over `rise` seconds from 0, down again before `end`. */
const swell = (t: number, end: number, rise = .3) => t < 0 || t > end ? 0 : Math.min(1, t / rise, (end - t) / rise)

/** How far the handle is down (0 to 1), and how hard the water pulls. */
export function flushAt(time: number) {
  const t = time % flushEvery
  return { warning: t < flushWarn, handle: swell(t, flushWarn + .5, .25), pull: swell(t - flushWarn, flushPull, .45) }
}
/** The tap: when the last drip fell (0 to 1 through the one falling now), the gush, and the whirlpool it feeds. */
export function sinkAt(time: number) {
  const t = time % sinkEvery, quiet = sinkEvery - sinkWarn - sinkGush - sinkSpin
  // Slow drips, then faster ones just before it gushes.
  const drip = t < quiet ? t / (quiet / 2) % 1 : t < quiet + sinkWarn ? (t - quiet) / .3 % 1 : 0
  const on = t - quiet - sinkWarn
  return { drip, warning: t >= quiet && on < 0, gush: swell(on, sinkGush, .15), swirl: on < 0 ? 0 : Math.min(1, on / .5, share((sinkGush + sinkSpin - on) / sinkSpin)) }
}
export function brushAt(time: number) {
  const t = time % brushEvery
  return { warning: t < brushWarn, buzz: swell(t - brushWarn, brushBuzz, .15), shake: Math.sin(2 * Math.PI * brushBeat * t) }
}
/** The shaver: to and fro at a steady creep, turning gently at each end. */
export function shaverAt({ x0, x1, y }: BathroomHazards['shaver'], time: number) {
  const turn = 2 * Math.PI * time / cycle, half = (x1 - x0) / 2
  // Close to a steady speed, and never a sudden stop.
  const wave = (Math.sin(turn) + Math.sin(3 * turn) * -.11) / 1.11, rate = (Math.cos(turn) - Math.cos(3 * turn) * .33) / 1.11 * 2 * Math.PI / cycle
  return { x: x0 + half + half * wave, y, vx: half * rate, vy: 0 }
}
export function showerAtTime(time: number) {
  const t = (time + cycle - showerAt) % showerEvery, on = t - showerWarn
  return { warning: t < showerWarn, spray: swell(on, showerSpray, .3), wet: on < 0 ? 0 : Math.min(1, on / .3, share((showerSpray + showerDry - on) / showerDry)) }
}
/** Seconds since the tube was squeezed: how much of the stripe is out, and how slippery it still is. */
export const gelAt = (since: number) => ({ out: share((since - pasteWait) / pasteSquirt), slip: since < pasteWait ? 0 : Math.min(share((since - pasteWait) / pasteSquirt), share((pasteWait + pasteSquirt + pasteStays - since) / 1.2)) })

export type BathroomClock = { time: number; squeezed: number; sprung: number; pressed: number; dips: number[]; under: number[] }
/** Water thrown up where a car went in. */
export type Splash = Spot & { age: number }

export function bathroomHazards(spec: BathroomHazards) {
  const clock: BathroomClock = { time: 0, squeezed: pasteAgain, sprung: 9, pressed: 0, dips: spec.floats.map(() => 0), under: spec.floats.map(() => 0) }
  const splashes: Splash[] = [], last = new WeakMap<GarageCar, { vx: number; vy: number; crashed: boolean }>()
  const onBuds = new Set<GarageCar>()
  const holds = (f: Float) => f.quick ? spongeHolds : matHolds

  /** The grip at this spot: 1 is dry. Puddles that never dry are part of the track (`grip` in the layout), not counted here. */
  function gripAt(x: number, y: number, z: number) {
    const near = (p: Patch) => Math.abs(z - p.z) < 8 && ((x - p.x) / p.halfX) ** 4 + ((y - p.y) / p.halfY) ** 4 < 1
    if (near(spec.paste.gel)) return 1 - (1 - gelGrip) * gelAt(clock.squeezed).slip
    if (near(spec.shower) && y < spec.shower.dry) return 1 - (1 - wetGrip) * showerAtTime(clock.time).wet
    const { sink } = spec
    if (z > sink.z - 4 && z < sink.z + 40 && ((x - sink.x) / sink.rx) ** 2 + ((y - sink.y) / sink.ry) ** 2 < .8) return 1 - (1 - swirlGrip) * sinkAt(clock.time).swirl
    return 1
  }
  /** On a wet patch the tyres find only part of the grip they just used: the same rule as the Garage Shed's soaked floor. */
  function slip(car: GarageCar) {
    const was = last.get(car)
    if (!was || !grounded(car) || Math.hypot(car.vx - was.vx, car.vy - was.vy) > jolt) return
    const grip = Math.min(gripAt(car.x, car.y, car.z), onBuds.has(car) ? budGrip : 1)
    if (grip >= 1) return
    const drag = Math.exp(-wetDrag * (1 - grip) * fixedStep), vx = (was.vx + (car.vx - was.vx) * grip) * drag, vy = (was.vy + (car.vy - was.vy) * grip) * drag
    car.x += (vx - car.vx) * fixedStep
    car.y += (vy - car.vy) * fixedStep
    car.vx = vx
    car.vy = vy
  }

  /** Ear buds are too light to hold a car up. They skid about under its wheels, and roll off to either side. */
  function scatter(cars: GarageCar[], props: LooseProp[]) {
    onBuds.clear()
    for (const car of cars) {
      const speed = Math.hypot(car.vx, car.vy)
      if (!grounded(car) || speed < 25) continue
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      for (const [i, bud] of props.entries()) {
        const dx = bud.x - car.x, dy = bud.y - car.y
        if (bud.fallen || Math.abs(bud.z0 - car.z) > 6 || Math.abs(dx) > 60 || Math.abs(dy) > 60) continue
        const ahead = dx * cos + dy * sin, aside = dy * cos - dx * sin
        if (Math.abs(ahead) > budReach + 6 || Math.abs(aside) > budReach) continue
        onBuds.add(car)
        const way = Math.sign(aside) || (i % 2 ? 1 : -1), kick = speed * budKick, out = kick * (.35 + .1 * (i % 4))
        if (Math.hypot(bud.vx, bud.vy) > kick * .8) continue
        bud.vx = car.vx * budKick - sin * way * out
        bud.vy = car.vy * budKick + cos * way * out
        bud.spin = way * (5 + i % 5)
      }
    }
  }

  /** Lets a car down into the water under it, where the Garage Shed's crash and recovery take over: far enough that the sloping side of a basin or sponge does not catch it. */
  function sink(car: GarageCar) {
    clearDrift(car)
    car.phase = 'fall'
    car.z -= through
    car.peak = car.z
    car.vx = car.vy = car.vz = 0
    car.pitchAtTakeoff = car.airborneFor = 0
    car.launchKind = 'floor'
  }

  function current(car: GarageCar, time: number) {
    const { flush } = spec, { pull } = flushAt(time)
    if (!pull || Math.abs(car.z - flush.z) > 6) return
    const dx = flush.x - car.x, dy = flush.y - car.y, far = Math.hypot(dx / flush.reachX, dy / flush.reachY)
    if (far >= 1) return
    const near = Math.min(1, (1 - far) * 1.7) * pull * fixedStep / Math.max(1, Math.hypot(dx, dy))
    push(car, (dx * flushForce - dy * flushSwirl) * near, (dy * flushForce + dx * flushSwirl) * near)
  }
  function whirlpool(car: GarageCar, time: number) {
    const { sink: bowl } = spec, { swirl } = sinkAt(time)
    if (!swirl || car.z < bowl.z - 4 || car.z > bowl.z + 40) return
    const dx = bowl.x - car.x, dy = bowl.y - car.y, part = Math.hypot(dx / bowl.rx, dy / bowl.ry), far = Math.hypot(dx, dy)
    if (part >= 1) return
    if (far < bowl.plug && swirl > .5 && Math.hypot(car.vx, car.vy) < sinkSlow) return sink(car)
    const near = swirl * (1 - part * part) ** .5 * fixedStep / Math.max(1, far)
    push(car, (dx * sinkForce - dy * sinkSwirl) * near, (dy * sinkForce + dx * sinkSwirl) * near)
  }
  function float(cars: GarageCar[]) {
    spec.floats.forEach((f, i) => {
      const on = cars.filter(car => grounded(car) && within(car, f)), standing = on.filter(car => Math.hypot(car.vx, car.vy) < slow)
      clock.dips[i] = standing.length ? clock.dips[i] + fixedStep : Math.max(0, clock.dips[i] - 2 * fixedStep)
      // It gives a little under any car, however fast.
      clock.under[i] += (Math.min(1, on.length * .5) - clock.under[i]) * (1 - Math.exp(-fixedStep / .12))
      if (clock.dips[i] < holds(f)) return
      standing.forEach(sink)
      clock.dips[i] = holds(f) * .8
    })
  }

  function step(cars: GarageCar[], props: LooseProp[] = []) {
    clock.time = (clock.time + fixedStep) % cycle
    clock.squeezed = Math.min(pasteAgain, clock.squeezed + fixedStep)
    clock.sprung = Math.min(9, clock.sprung + fixedStep)
    for (const splash of splashes) splash.age += fixedStep
    while (splashes[0]?.age > 1.2) splashes.shift()
    if (clock.squeezed >= pasteAgain && cars.some(car => grounded(car) && within(car, spec.paste.pad))) clock.squeezed = 0
    scatter(cars, props)
    const { time } = clock, brush = brushAt(time), shaver = shaverAt(spec.shaver, time), shower = showerAtTime(time)
    const weighed = cars.some(car => grounded(car) && within(car, spec.scales))
    clock.pressed += (Number(weighed) - clock.pressed) * (1 - Math.exp(-fixedStep / .05))

    for (const car of cars) {
      const was = last.get(car)
      if (car.phase === 'crashed') {
        if (was && !was.crashed && inWater(car)) splashes.push({ x: car.x, y: car.y, z: car.z, age: 0 })
        last.set(car, { vx: 0, vy: 0, crashed: true })
        continue
      }
      slip(car)
      if (Math.abs(car.z - spec.shaver.z) < 25) {
        const { heading } = car, struck = knockOff(car, { ...shaver, radius: spec.shaver.radius })
        if (struck) {
          car.x += struck.nx * Math.min(6, struck.depth)
          // Its spinning heads roll a car off towards the open side, so it never pins one against the wall.
          car.y += struck.ny * Math.min(6, struck.depth) + shaverRoll * fixedStep
          car.vy = Math.max(-shaverKnock, Math.min(shaverKnock, car.vy))
          // They turn its nose that way too. A knock alone turns it to face the wall, where it would lean on the shaver.
          const out = Math.atan2(1, Math.cos(heading) < 0 ? -1 : 1) - heading
          car.heading = heading + Math.max(-shaverTurn, Math.min(shaverTurn, Math.atan2(Math.sin(out), Math.cos(out)))) * fixedStep
        }
      }
      if (grounded(car)) {
        current(car, time)
        whirlpool(car, time)
        if (brush.buzz && Math.abs(car.z - spec.brush.z) < 45) {
          const far = Math.hypot(car.x - spec.brush.x, car.y - spec.brush.y)
          if (far < spec.brush.reach) shakeAside(car, brush.shake * brush.buzz * brushForce * (1 - far / spec.brush.reach) * fixedStep)
        }
        if (shower.spray && within(car, spec.shower) && car.y < spec.shower.dry) {
          // Gusts that lean one way and then the other, with the water running back to the drain behind.
          push(car, 0, showerForce * shower.spray * (Math.sin(time * 5.5) * .7 - .45) * fixedStep)
        }
        const { scales } = spec, ahead = car.vx
        if (within(car, scales) && ahead > 120 && car.x >= scales.spring && car.x - ahead * fixedStep < scales.spring) {
          clearDrift(car)
          Object.assign(car, { phase: 'jump', vz: springUp * Math.min(1, ahead / springNeeds), pitchAtTakeoff: car.pitch, airborneFor: 0, launchKind: 'floor', peak: car.z })
          clock.sprung = 0
        }
      }
      last.set(car, { vx: car.vx, vy: car.vy, crashed: false })
    }
    float(cars.filter(car => car.phase !== 'crashed'))
  }
  const inWater = (car: GarageCar) => spec.floats.some(f => Math.abs(car.x - f.x) < 420 && Math.abs(car.y - f.y) < 260 && car.z > f.z - 60 && car.z < f.z - 20) ||
    Math.hypot(car.x - spec.flush.x, car.y - spec.flush.y) < 100 && Math.abs(car.z - spec.flush.z + 27) < 15 || Math.hypot(car.x - spec.sink.x, car.y - spec.sink.y) < 40 && car.z < spec.sink.z

  /** How far the float under this car has gone down, 0 to 1. */
  function dipAt(car: Pick<GarageCar, 'x' | 'y' | 'z'>) {
    return Math.max(0, ...spec.floats.map((f, i) => Math.abs(car.x - f.x) < f.halfX && Math.abs(car.y - f.y) < f.halfY && Math.abs(car.z - f.z) < 8 ? sunk(i) : 0))
  }
  const sunk = (i: number) => Math.min(1, clock.under[i] * .3 + clock.dips[i] / holds(spec.floats[i]) * .7)
  return { clock, step, gripAt, splashes, sunk, dipAt }
}

/** Water pushing a car: sideways it drags the tyres along, lengthwise it helps or holds less, so a slow car can still leave. */
function push(car: GarageCar, x: number, y: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading), along = (x * cos + y * sin) * .35, across = y * cos - x * sin
  car.vx += along * cos - across * sin
  car.vy += along * sin + across * cos
}
function shakeAside(car: GarageCar, across: number) {
  car.vx -= across * Math.sin(car.heading)
  car.vy += across * Math.cos(car.heading)
}

/** May a car be put back here? Not where something would have it again before it can drive off. */
export function hazardFree(spec: BathroomHazards, { x, y, z }: Pick<GarageCar, 'x' | 'y' | 'z'>) {
  const { flush, shaver, brush, sink, shower } = spec
  return !(Math.abs(z - flush.z) < 20 && Math.hypot((x - flush.x) / flush.reachX, (y - flush.y) / flush.reachY) < 1.1 ||
    Math.abs(z - shaver.z) < 25 && x > shaver.x0 - 60 && x < shaver.x1 + 60 && y < shaver.y + shaver.radius + 25 ||
    Math.abs(z - brush.z) < 45 && Math.hypot(x - brush.x, y - brush.y) < brush.reach / 2 ||
    z > sink.z - 4 && z < sink.z + 40 && Math.hypot((x - sink.x) / sink.rx, (y - sink.y) / sink.ry) < 1 ||
    z < 20 && Math.abs(x - shower.x) < shower.halfX + 20 && Math.abs(y - shower.y) < shower.halfY + 20)
}
