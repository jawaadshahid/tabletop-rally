// What gets in the way in the home office. Everything runs off one clock that repeats every `officeCycle` seconds, so
// that everyone in a room could later see the same thing; only the gaming mouse's extra gust depends on the cars.
// art/office/build-office.mjs places them.
import { fixedStep } from '../driving.ts'
import { beltAt, gymCycle, knockOff, robotAt, vacuumAt, vacuumCycle } from '../garage/gym.ts'
import type { GarageRobot, GarageTreadmill } from '../garage/gym.ts'
import type { GarageCar } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number }
type Patch = Spot & { halfX: number; halfY: number; z: number }
export type OfficeHazards = {
  cradle: Spot & { z: number; radius: number; reach: number; tall: number }
  fan: Patch
  mouse: Patch
  mop: GarageRobot
  chair: Spot & { arm: number; wheel: number; column: number }
  sub: Spot & { reach: number }
  shredder: { mouth: [number, number]; reach: number }
  paper: Omit<GarageTreadmill, 'name' | 'tile'>
}
export type OfficeClock = { time: number; turbo: number; pressed: boolean }

export const officeCycle = gymCycle              // 19.2 s: once round for the mop, and whole numbers of everything else
const swing = 2.4                                // s, the steel ball there and back
const fanEvery = 4.8, fanWarn = .5, fanBlow = 1.7
export const turboSeconds = 3.2
const fanPush = 700, turboPush = 1700            // units/s² across the keyboard bridge; the tyres hold against most of it
const chairSeconds = officeCycle                // once round: a wheel moves at about 50 units/s
const beatEvery = 1.2, beatHop = 200, beatShove = 90
const shredPull = 5200
const wetSeconds = 5, wetGrip = .32
const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: GarageCar, p: Patch) => Math.abs(car.x - p.x) < p.halfX && Math.abs(car.y - p.y) < p.halfY && Math.abs(car.z - p.z) < 25

/** The steel ball: how far along x it has swung, its height over the desk and its speed. */
export function cradleAt({ x, y, z, radius, reach, tall }: OfficeHazards['cradle'], time: number) {
  const turn = 2 * Math.PI * time / swing, aside = reach * Math.sin(turn), string = tall - radius - 4
  return { x: x + aside, y, z: z + tall - Math.sqrt(string ** 2 - aside ** 2), vx: reach * Math.cos(turn) * 2 * Math.PI / swing, vy: 0, radius }
}
/** How hard the fans blow (0 to 1, and more when a driver has set them off) and whether they are about to. */
export function fanAt({ time, turbo }: OfficeClock) {
  const t = time % fanEvery
  const usual = t < fanWarn ? 0 : Math.min(1, (t - fanWarn) / .2, Math.max(0, fanWarn + fanBlow - t) / .2)
  const extra = Math.min(1, turbo / .3)
  return { blow: Math.max(usual, extra * turboPush / fanPush), warning: t < fanWarn || t > fanEvery - .3 }
}
/** How far the chair has turned, its five wheels and the column in the middle: everything of it that reaches the floor. */
export function chairAt({ x, y, arm, wheel, column }: OfficeHazards['chair'], time: number) {
  const spin = -2 * Math.PI / chairSeconds, angle = spin * time
  const wheels = Array.from({ length: 5 }, (_, i) => {
    const a = angle + i * 2 * Math.PI / 5
    return { x: x + arm * Math.cos(a), y: y + arm * Math.sin(a), vx: -arm * spin * Math.sin(a), vy: arm * spin * Math.cos(a), radius: wheel }
  })
  return { x, y, angle, wheels, column: { x, y, vx: 0, vy: 0, radius: column } }
}
/** Seconds since the last beat. */
export const beatAt = (time: number) => time % beatEvery
export const shredderAt = (time: number) => vacuumAt(time % vacuumCycle)

/** The mop's wet trail: where it has been over the last few seconds, newest first, and how wet it still is there (1 to 0). */
export function wetTrail(mop: GarageRobot) {
  const every = .1, steps = Math.round(officeCycle / every)
  const spots = Array.from({ length: steps }, (_, i) => robotAt(mop, i * every))
  return (time: number) => {
    const now = Math.floor(time / every)
    return Array.from({ length: wetSeconds / every }, (_, i) => {
      const { x, y } = spots[(now - i + steps) % steps]
      return { x, y, wet: 1 - (i + time / every - now) * every / wetSeconds }
    })
  }
}

/** Steps the hazards after the car itself has been stepped. `before` is how the car was before that. */
export function officeHazards(spec: OfficeHazards) {
  const clock: OfficeClock = { time: 0, turbo: 0, pressed: false }
  const trail = wetTrail(spec.mop)
  let beats = 0
  function step(cars: { car: GarageCar; before: Pick<GarageCar, 'vx' | 'vy'> }[]) {
    const last = beatAt(clock.time)
    clock.time = (clock.time + fixedStep) % officeCycle
    clock.turbo = Math.max(0, clock.turbo - fixedStep)
    const beat = beatAt(clock.time) < last
    if (beat) beats++
    clock.pressed = cars.some(({ car }) => onGround(car) && within(car, spec.mouse))
    if (clock.pressed) clock.turbo = turboSeconds

    const ball = cradleAt(spec.cradle, clock.time), mop = robotAt(spec.mop, clock.time), chair = chairAt(spec.chair, clock.time)
    const { blow } = fanAt(clock), { pull } = shredderAt(clock.time)
    const wetSpots = trail(clock.time)
    for (const { car, before } of cars) {
      if (car.phase === 'crashed') continue
      if (Math.abs(car.z - spec.cradle.z) < 40) knockOff(car, ball)
      const floor = car.z < 60
      if (floor) {
        for (const part of [...chair.wheels, chair.column]) shove(car, part)
        if (car.z < spec.mop.height) shove(car, { ...mop, radius: spec.mop.radius })
      }
      if (!onGround(car)) continue
      if (within(car, spec.fan)) {
        // Gentler on a slow car, or one that has just been put back here would be blown straight off again.
        const forward = Math.abs(car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading))
        push(car, 0, fanPush * blow * fixedStep * (.35 + .65 * Math.min(1, forward / 250)))
      }
      if (Math.abs(car.z - spec.paper.z) < 6) {
        const { x, y, half, length } = spec.paper
        if (Math.abs(car.x - x) < half && car.y < y && car.y > y - length) {
          const [vx, vy] = beltAt({ ...spec.paper, name: '', tile: 1 }, car.x, car.y)
          car.x += vx * fixedStep
          car.y += vy * fixedStep
        }
      }
      if (!floor || car.z > 20) continue
      const wet = wetSpots.reduce((most, p) => Math.hypot(p.x - car.x, p.y - car.y) < spec.mop.radius * .8 ? Math.max(most, p.wet) : most, 0)
      if (wet) {
        // Only part of the grip the tyres found in this step.
        const grip = 1 - (1 - wetGrip) * Math.min(1, wet * 2)
        car.vx = before.vx + (car.vx - before.vx) * grip
        car.vy = before.vy + (car.vy - before.vy) * grip
      }
      if (pull) {
        const dx = spec.shredder.mouth[0] - car.x, dy = spec.shredder.mouth[1] - car.y, far = Math.hypot(dx, dy)
        if (far < spec.shredder.reach && far > 20) {
          const force = shredPull * pull * (1 - far / spec.shredder.reach) / far * fixedStep
          push(car, dx * force, dy * force)
        }
      }
      if (beat) {
        const dx = car.x - spec.sub.x, dy = car.y - spec.sub.y, far = Math.hypot(dx, dy)
        if (far < spec.sub.reach) {
          const force = .45 + .55 * (1 - far / spec.sub.reach)
          car.phase = 'jump'
          car.vz = beatHop * force
          car.pitchAtTakeoff = car.pitch
          car.airborneFor = 0
          car.launchKind = 'floor'
          car.vx += dx / Math.max(1, far) * beatShove * force
          car.vy += dy / Math.max(1, far) * beatShove * force
        }
      }
    }
  }
  return { clock, step, trail, get beats() { return beats } }
}

/** Air pushing or pulling a car: sideways it drags the tyres along, lengthwise it hardly helps or holds, so a parked car can still leave. */
function push(car: GarageCar, x: number, y: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const along = (x * cos + y * sin) * .2, across = y * cos - x * sin
  car.vx += along * cos - across * sin
  car.vy += along * sin + across * cos
}

/** Something that will not stop for a car: it knocks the car and moves it out of the way. */
function shove(car: GarageCar, thing: Parameters<typeof knockOff>[1]) {
  const struck = knockOff(car, thing)
  if (!struck) return
  const aside = Math.min(6, struck.depth)
  car.x += struck.nx * aside
  car.y += struck.ny * aside
}
