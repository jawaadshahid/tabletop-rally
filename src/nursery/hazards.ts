// What gets in the way in the Nursery. art/nursery/build-nursery.mjs places it all. Everything that moves runs off one clock that
// repeats every `nurseryCycle` seconds, so a room only ever has to send that one number: no hazard waits for a car.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { clearDrift, fixedStep } from '../driving.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { knockOff } from '../garage/gym.ts'
import { laneAt } from './balls.ts'
import type { Pit } from './balls.ts'

type Spot = { x: number; y: number; z: number }
type Area = { x0: number; y0: number; x1: number; y1: number }
export type NurseryHazards = {
  pit: Pit & Spot
  /** `book` is the two ends of the picture book that stops the noise. */
  monitor: Spot & { reach: number; book: [number, number][] }
  /** The rockers' ends come down from y to y1, `apart` to either side of x. */
  horse: Spot & { y1: number; apart: number; radius: number }
  jack: Spot & { half: number }
  mobile: Spot & { arm: number; radius: number }
  mattress: Area & { z: number }
  nappies: (Spot & { radius: number })[]
  /** Soft toys in the crib, which give in the same way. */
  cuddly: (Spot & { radius: number })[]
  /** Round a circle; on the road between the angles `from` and `to`. */
  train: Spot & { r: number; from: number; to: number; half: number; barrier: Spot & { heading: number; half: number } }
  studs: Area[]
}

export const nurseryCycle = 24
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

// ---------------------------------------------------------------- where everything is at a moment
const cryEvery = 6, cryLights = 2.2, cryLight = .5, cryAt = cryLights + 5 * cryLight, cryLasts = .55
/** How many of the monitor's five lights are on, and how loud it is, 0 to 1. */
export function monitorAt(time: number) {
  const t = time % cryEvery, since = t - cryAt
  return { lights: t < cryLights || since > cryLasts ? 0 : Math.min(5, 1 + Math.floor((t - cryLights) / cryLight)), loud: since < 0 || since > cryLasts ? 0 : Math.min(1, since / .06, (cryLasts - since) / .12) }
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
const jackEvery = 8, jackWinds = 1.2, jackPops = 5.6, jackStays = 1.1, jackShuts = .5
/** How far round the handle has turned, how much the lid shakes, and how far open it is. */
export function jackAt(time: number) {
  const t = time % jackEvery, wound = clamp((t - jackWinds) / (jackPops - jackWinds)), since = t - jackPops
  return { handle: 22 * wound * wound, shaking: wound < 1 ? clamp((t - jackPops + 1) / 1) : 0, open: since < 0 ? 0 : since < .08 ? since / .08 : 1 - smooth((since - jackStays) / jackShuts), popping: since >= 0 && since < .12 }
}
const mobileTurn = 12
/** The four shapes that hang from the mobile. */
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
const pitDrag = 2.6, pitCrawl = 150, pitDeep = 45, pitJostle = 1.1    // 1/s of speed lost in the balls, down to these units/s; units in from the lane to the full of it; rad/s
const cryPush = 3300, cryNear = 70                // units/s² this close to the monitor, falling to nothing at its reach
const rockKnock = 190, rockKeeps = .55
const popUp = 330, popKeeps = .75, popAside = 45
const shapeKnock = 130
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
const crosses = ([ax, ay]: number[], [bx, by]: number[], [cx, cy]: number[], [dx, dy]: number[]) => {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px))
  return side(ax, ay, bx, by, cx, cy) !== side(ax, ay, bx, by, dx, dy) && side(cx, cy, dx, dy, ax, ay) !== side(cx, cy, dx, dy, bx, by)
}
/** How hard the noise pushes here when it is at its loudest, and which way. */
export function noiseAt({ x, y, z, reach, book }: NurseryHazards['monitor'], car: Spot) {
  const dx = car.x - x, dy = car.y - y, away = Math.hypot(dx, dy)
  if (away >= reach || dy < 0 || Math.abs(car.z - z) > 40 || crosses([x, y], [car.x, car.y], book[0], book[1])) return
  const force = cryPush * Math.min(1, (reach - away) / (reach - cryNear))
  return { ax: force * dx / away, ay: force * dy / away }
}
/** How deep in the balls a car is, 0 on the lane to 1. */
export function inBalls(pit: NurseryHazards['pit'], car: Spot) {
  if (car.z > 20 || Math.hypot(car.x - pit.x, car.y - pit.y) > pit.radius) return 0
  return clamp((laneAt(pit, car.x, car.y).away - pit.half) / pitDeep)
}

export function nurseryHazards(spec: NurseryHazards) {
  const clock = { time: 0 }
  let now = 0
  /** When each thing last hit each car, and how fast that car was falling a step ago. */
  const hits = new WeakMap<GarageCar, Map<string, number>>(), falls = new WeakMap<GarageCar, number>()
  const ready = (car: GarageCar, name: string) => {
    if (!hits.has(car)) hits.set(car, new Map())
    const mine = hits.get(car)!, last = mine.get(name)
    if (last !== undefined && now - last < again) return false
    mine.set(name, now)
    return true
  }
  const recent = (car: GarageCar, name: string) => now - (hits.get(car)?.get(name) ?? -9) < again

  function step(cars: readonly GarageCar[]) {
    now += fixedStep
    clock.time = (clock.time + fixedStep) % nurseryCycle
    const { time } = clock, { pit, monitor, horse, jack, mobile, mattress, nappies, train, studs } = spec
    const cry = monitorAt(time), rocker = horseAt(time), lid = jackAt(time), shapes = mobileAt(mobile, time), rail = trainAt(train, time)
    for (const car of cars) {
      const fell = falls.get(car) ?? 0
      falls.set(car, car.phase === 'crashed' ? 0 : car.vz)
      if (car.phase === 'crashed') continue
      const ground = onGround(car), speed = Math.hypot(car.vx, car.vy)

      // The ball pit: a drag that never quite stops a car, and a nudge this way and that.
      const deep = ground ? inBalls(pit, car) : 0
      if (deep) {
        const keep = speed > pitCrawl ? Math.max(pitCrawl / speed, Math.exp(-pitDrag * deep * fixedStep)) : 1
        car.vx *= keep
        car.vy *= keep
        car.heading += pitJostle * deep * Math.min(1, speed / 300) * Math.sin(car.x * .09 + car.y * .05) * Math.cos(car.y * .11) * fixedStep
      }
      if (ground && speed > 120 && studs.some(a => within(car, a)) && car.z > 3 && car.z < 120) {
        const keep = Math.exp(-studDrag * fixedStep)
        car.vx *= keep
        car.vy *= keep
        car.heading += studTurn * Math.min(1, speed / 435) * Math.sin(car.x * .31) * Math.cos(car.y * .29) * fixedStep
      }

      if (cry.loud) {
        const noise = noiseAt(monitor, car)
        if (noise) { car.vx += noise.ax * cry.loud * fixedStep; car.vy += noise.ay * cry.loud * fixedStep }
      }

      // The rockers knock a car on to the free part of the lane; they never push it against the wall.
      if (car.z < 20 && rocker.up * rockHigh < rockLeast && Math.abs(car.x - horse.x) < 160 && !recent(car, 'horse')) {
        for (const side of [-1, 1]) {
          const y = Math.max(horse.y + horse.radius, Math.min(horse.y1, car.y)), x = horse.x + side * horse.apart
          const reachX = Math.abs(Math.cos(car.heading)) * carHalfLength + Math.abs(Math.sin(car.heading)) * carHalfWidth, reachY = Math.abs(Math.sin(car.heading)) * carHalfLength + Math.abs(Math.cos(car.heading)) * carHalfWidth
          if (Math.abs(car.x - x) > reachX + 6 || Math.abs(car.y - y) > reachY + horse.radius || !ready(car, 'horse')) continue
          car.vx *= rockKeeps
          car.vy = Math.min(car.vy, 0) * rockKeeps - rockKnock
          break
        }
      }

      // The lid throws whatever stands on it on along the road, and a little towards the free half.
      if (lid.popping && ground && Math.abs(car.z - jack.z) < 8 && Math.abs(car.x - jack.x) < jack.half + 5 && Math.abs(car.y - jack.y) < jack.half + 8 && ready(car, 'jack')) {
        car.vx = car.vx * popKeeps - popAside
        car.vy *= popKeeps
        throwUp(car, popUp, 'jack')
      }
      if (lid.open > .3 && !lid.popping && Math.abs(car.z - jack.z) < 20 && !recent(car, 'jack')) knockOff(car, { x: jack.x + 14, y: jack.y, vx: 0, vy: 0, radius: 22 })

      if (Math.abs(car.z - mobile.z) < 26 && !recent(car, 'mobile')) {
        for (const shape of shapes) {
          const dx = car.x - shape.x, dy = car.y - shape.y, away = Math.hypot(dx, dy)
          if (away > shape.radius + 16 || !ready(car, 'mobile')) continue
          // Felt on a string: a shove the way it was going, and it swings out of the way.
          const fast = Math.hypot(shape.vx, shape.vy)
          car.vx = car.vx * .7 + (shape.vx / fast * .75 + dx / (away || 1) * .5) * shapeKnock
          car.vy = car.vy * .7 + (shape.vy / fast * .75 + dy / (away || 1) * .5) * shapeKnock
          break
        }
      }

      // The mattress gives, and gives back.
      if (car.phase === 'landed' && fell < -bounceLeast && within(car, mattress) && Math.abs(car.z - mattress.z) < 6 && ready(car, 'mattress')) throwUp(car, Math.min(bounceTop, -fell * bounceShare), 'mattress')

      for (const soft of [...nappies, ...spec.cuddly]) {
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
            car.vx = along * side * trainAside + wagon.vx * .12
            car.vy = across * side * trainAside + wagon.vy * .12
            throwUp(car, trainHop, 'train')
            break
          }
        }
        // The barrier's arm covers the left of the road. It is light: a car loses speed, and it swings up again.
        const { barrier } = train, dx = car.x - barrier.x, dy = car.y - barrier.y, u = dx * Math.cos(barrier.heading) + dy * Math.sin(barrier.heading), v = dy * Math.cos(barrier.heading) - dx * Math.sin(barrier.heading)
        if (rail.down > .7 && ground && u > -carHalfLength - 4 && u < 0 && v < 18 && v > -barrier.half - 10 && speed > 60 && car.vx * Math.cos(barrier.heading) + car.vy * Math.sin(barrier.heading) > 0 && ready(car, 'arm')) { car.vx *= armKeeps; car.vy *= armKeeps }
      }
    }
  }
  return { clock, step, spec }
}
/** Is this wagon out between the tunnels? */
export const onRails = ({ x, y, from, to }: NurseryHazards['train'], wagon: { x: number; y: number }) => {
  const a = Math.atan2(wagon.y - y, wagon.x - x), full = a < 0 ? a + 2 * Math.PI : a
  return full < from + .08 && full > to - .08
}
/** Is a car standing here out of reach of everything? For where a round starts again. */
export function hazardFree({ monitor, horse, jack, mobile, train, pit }: NurseryHazards, car: Spot) {
  const far = (at: Spot, reach: number) => Math.abs(car.z - at.z) > 60 || Math.hypot(car.x - at.x, car.y - at.y) > reach + 24
  return !noiseAt(monitor, car) && far(horse, 150) && far(jack, jack.half * 1.5) && far(mobile, mobile.arm + mobile.radius) && (Math.abs(Math.hypot(car.x - train.x, car.y - train.y) - train.r) > 60 || car.z > 45) && !inBalls(pit, car)
}
