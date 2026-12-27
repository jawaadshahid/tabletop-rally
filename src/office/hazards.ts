// What gets in the way in the home office. Everything runs off one clock that repeats every `officeCycle` seconds, so
// that everyone in a room could later see the same thing; only the ruler and the charging pad wait for a car.
// art/office/build-office.mjs places them.
import { clearDrift, fixedStep } from '../driving.ts'
import { beltAt, gymCycle, knockOff, vacuumAt, vacuumCycle } from '../garage/gym.ts'
import type { GarageTreadmill } from '../garage/gym.ts'
import { noteHit } from '../garage/garage-physics.ts'
import type { GarageCar, GarageWorld } from '../garage/garage-physics.ts'

type Spot = { x: number; y: number }
type Patch = Spot & { halfX: number; halfY: number; z: number }
export type OfficeHazards = {
  /** Balls in a row along x, on strings this `long`; `swing` is how far the end ones go, in radians, `bar` how far the bars are to
   *  either side of the row, and `posts` how far out along it the frame stands. */
  cradle: Spot & { z: number; balls: number; radius: number; long: number; swing: number; bar: number; posts: number }
  fan: Patch
  /** A round charging pad let into the desk; its magnet draws cars in from `reach`. */
  charger: Spot & { z: number; radius: number; reach: number }
  /** The path is evenly spaced spots; `radius` is the full roll, `empty` when it is all laid, `half` half the tape's width. */
  tape: { path: [number, number][]; radius: number; empty: number; half: number }
  /** `from` and `to` are the way it points at rest and when it has swung; `pad` sets it off. */
  ruler: Spot & { z: number; long: number; from: number; to: number; pad: Patch }
  chair: Spot & { arm: number; wheel: number; column: number }
  sub: Spot & { reach: number }
  shredder: { mouth: [number, number]; reach: number }
  paper: Omit<GarageTreadmill, 'name' | 'tile'>
}
/** `swung` is how long ago the ruler was set off; `held` how long the charging pad has held a car, and `zapped` how long ago it let one go. */
export type OfficeClock = { time: number; swung: number; held: number; zapped: number }

export const officeCycle = gymCycle              // 19.2 s: the parcel tape out and back, and whole numbers of everything else
const swing = 3.2                                // s: one end ball out and back, then the other
const cradleRoll = 260                          // units/s sideways
const fanEvery = 4.8, fanWarn = .5, fanBlow = 1.7
const fanPush = 550                              // units/s² across the keyboard bridge; the tyres hold against most of it
const chairSeconds = officeCycle                // once round: a wheel moves at about 50 units/s
const swingWait = .12, swingTime = .3, swingHold = .2, swingBack = .7, swingAgain = 4     // s
const swingKnock = 330                          // units/s: the most it throws a car at, wherever along it the car is
const beatEvery = 1.2, beatHop = 200, beatShove = 90
const shredPull = 6620                          // units/s² at its mouth, falling to nothing at the end of its reach
const magnetPull = 2600, magnetGrab = 15        // units/s² at the pad, nothing at the end of its reach; and how near its middle a car sticks
const snapTime = .09                            // s in which a stuck car is drawn on to the middle
export const chargeSeconds = .95                // it is held this long, while its boost fills up
const zapHop = 175, zapSpeed = 190, zapAgain = 1.2      // units/s it jumps up and forwards at when the pad shocks it, and s until the pad works again
export const pageEvery = 1.6, pageOut = .8       // s from one printed page to the next, and that each takes to slide out
const tapeRest = 1, tapeEase = .7               // s the roll waits at each end, and takes to get going and to stop
const stickAbove = 120, stickDrag = 5           // units/s the tape lets a car do, and how hard it holds one that does more
const onGround = (car: GarageCar) => car.phase === 'surface' || car.phase === 'landed'
const within = (car: GarageCar, p: Patch) => Math.abs(car.x - p.x) < p.halfX && Math.abs(car.y - p.y) < p.halfY && Math.abs(car.z - p.z) < 25

/** The cradle's balls: how far each has swung (radians, towards +x) and its speed. The middle ones only pass the knock on. */
export function cradleAt({ x, y, balls, radius, long, swing: most }: OfficeHazards['cradle'], time: number) {
  const turn = 2 * Math.PI * time / swing, out = most * Math.sin(turn), rate = most * Math.cos(turn) * 2 * Math.PI / swing
  return Array.from({ length: balls }, (_, i) => {
    const swings = i === 0 ? out < 0 : i === balls - 1 && out > 0, angle = swings ? out : 0, hang = x + (i - (balls - 1) / 2) * 2 * radius
    return { hang, angle, x: hang + long * Math.sin(angle), y, vx: swings ? long * Math.cos(angle) * rate : 0, vy: 0, radius }
  })
}
/** How hard the fans blow (0 to 1) and whether they are about to. */
export function fanAt({ time }: Pick<OfficeClock, 'time'>) {
  const t = time % fanEvery
  const blow = t < fanWarn ? 0 : Math.min(1, (t - fanWarn) / .2, Math.max(0, fanWarn + fanBlow - t) / .2)
  return { blow, warning: t < fanWarn || t > fanEvery - .3 }
}
/** The page the printer is on, counting round the cycle, and how much of it is out. */
export function pageAt(time: number) {
  const t = time % officeCycle
  return { page: Math.floor(t / pageEvery), out: Math.min(1, t % pageEvery / pageOut) }
}
export const pagesInCycle = Math.round(officeCycle / pageEvery)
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

/** The roll of parcel tape: where it is, how far it has rolled (units, and steps of its path) and how big it still is. */
export function tapeAt({ path, radius, empty }: OfficeHazards['tape'], time: number) {
  const steps = path.length - 1, every = Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]), run = officeCycle / 2 - tapeRest
  const t = time % officeCycle, back = t >= officeCycle / 2, now = Math.min(run, t % (officeCycle / 2)), top = 1 / (run - tapeEase)
  // Up to speed, along, and to a stop.
  const speed = top * Math.max(0, Math.min(1, now / tapeEase, (run - now) / tapeEase))
  const gone = now < tapeEase ? top * now * now / tapeEase / 2 : now > run - tapeEase ? 1 - top * (run - now) ** 2 / tapeEase / 2 : top * (now - tapeEase / 2)
  const part = back ? 1 - gone : gone, laid = part * steps, i = Math.min(steps - 1, Math.floor(laid)), [ax, ay] = path[i], [bx, by] = path[i + 1]
  const heading = Math.atan2(by - ay, bx - ax), v = (back ? -1 : 1) * speed * steps * every
  return { x: ax + (bx - ax) * (laid - i), y: ay + (by - ay) * (laid - i), heading, vx: v * Math.cos(heading), vy: v * Math.sin(heading), laid, rolled: laid * every, r: radius + (empty - radius) * part }
}
/** The sprung ruler: which way it points, how fast it is turning, whether it is hitting things and whether it can be set off again. */
export function rulerAt({ from, to }: OfficeHazards['ruler'], swung: number) {
  const t = swung - swingWait, out = Math.max(0, Math.min(1, t / swingTime)), back = Math.max(0, Math.min(1, (t - swingTime - swingHold) / swingBack))
  const hits = t > 0 && t < swingTime + swingHold
  return { angle: from + (to - from) * (out - back), turning: hits && out < 1 ? (to - from) / swingTime : 0, hits, ready: swung >= swingAgain }
}
/** Is this spot on the tape that is lying on the floor? */
export function onTape({ path, half }: OfficeHazards['tape'], laid: number, x: number, y: number) {
  for (let i = 0; i <= laid; i++) if (Math.hypot(path[i][0] - x, path[i][1] - y) < half + 4) return true
  return false
}

/** Is a car standing here out of reach of everything? For where a round starts again: nobody should be hit before they have moved. */
export function hazardFree(spec: OfficeHazards, { x, y, z }: { x: number; y: number; z: number }) {
  const { cradle, fan, charger, tape, ruler, chair, sub, shredder, paper } = spec, body = 24
  const near = (at: Spot, reach: number) => Math.hypot(x - at.x, y - at.y) < reach + body
  const level = (at: { z: number }) => Math.abs(z - at.z) < 60
  const inside = (p: Patch) => level(p) && Math.abs(x - p.x) < p.halfX + body && Math.abs(y - p.y) < p.halfY + body
  if (inside({ ...cradle, halfX: cradle.posts, halfY: cradle.bar }) || inside(fan) || inside(ruler.pad) ||
    level(charger) && near(charger, charger.reach) || level(ruler) && near(ruler, ruler.long) ||
    inside({ x: paper.x, y: paper.y - paper.length / 2, z: paper.z, halfX: paper.half, halfY: paper.length / 2 })) return false
  return z > 60 || !near(chair, chair.arm + chair.wheel) && !near(sub, sub.reach) && !near({ x: shredder.mouth[0], y: shredder.mouth[1] }, shredder.reach) &&
    !tape.path.some(([px, py]) => near({ x: px, y: py }, tape.radius))
}

/** Steps the hazards after the car itself has been stepped. */
/** Knocks are noted in `world`, for their sound. */
export function officeHazards(spec: OfficeHazards, world: Pick<GarageWorld, 'hits'> = { hits: [] }) {
  const clock: OfficeClock = { time: 0, swung: swingAgain, held: 0, zapped: 9 }
  let stuck: GarageCar | undefined
  /** The magnet draws a car in, holds it while its boost fills up, and then lets go with a shock that makes it jump. */
  function charge(cars: GarageCar[]) {
    const { x, y, z, radius, reach } = spec.charger
    clock.zapped = Math.min(9, clock.zapped + fixedStep)
    if (stuck && (stuck.phase === 'crashed' || !cars.includes(stuck) || Math.hypot(stuck.x - x, stuck.y - y) > reach)) stuck = undefined
    if (stuck) {
      clock.held += fixedStep
      const near = 1 - Math.exp(-fixedStep / snapTime)
      stuck.x += (x - stuck.x) * near
      stuck.y += (y - stuck.y) * near
      stuck.vx = stuck.vy = 0
      stuck.charge = Math.max(stuck.charge ?? 1, Math.min(1, clock.held / chargeSeconds))
      if (clock.held < chargeSeconds) return
      stuck.vx = Math.cos(stuck.heading) * zapSpeed
      stuck.vy = Math.sin(stuck.heading) * zapSpeed
      hop(stuck, zapHop)
      stuck = undefined
      clock.held = clock.zapped = 0
      return
    }
    clock.held = 0
    if (clock.zapped < zapAgain) return
    for (const car of cars) {
      const dx = x - car.x, dy = y - car.y, far = Math.hypot(dx, dy)
      if (!onGround(car) || Math.abs(car.z - z) > 6 || far > reach) continue
      if (far < magnetGrab) {
        stuck = car
        clearDrift(car)
        return
      }
      const pull = magnetPull * Math.min(1, (reach - far) / (reach - radius)) * fixedStep / far
      car.vx += dx * pull
      car.vy += dy * pull
    }
  }
  let beats = 0
  function step(cars: GarageCar[]) {
    const last = beatAt(clock.time)
    clock.time = (clock.time + fixedStep) % officeCycle
    const beat = beatAt(clock.time) < last
    if (beat) beats++
    charge(cars)
    clock.swung = Math.min(swingAgain, clock.swung + fixedStep)
    if (clock.swung >= swingAgain && cars.some(car => onGround(car) && within(car, spec.ruler.pad))) clock.swung = 0

    const balls = cradleAt(spec.cradle, clock.time), roll = tapeAt(spec.tape, clock.time), chair = chairAt(spec.chair, clock.time)
    const ruler = rulerAt(spec.ruler, clock.swung)
    const { blow } = fanAt(clock), { pull } = shredderAt(clock.time)
    for (const car of cars) {
      if (car.phase === 'crashed') continue
      if (Math.abs(car.z - spec.cradle.z) < 40) {
        const struck = balls.filter(ball => {
          const knock = shove(car, ball)
          noteHit(world, 'Cradle', knock ?? 0, car)
          return knock !== undefined
        })
        // Nose against the balls that hang still: they roll it off towards the side that is open.
        if (struck.some(ball => !ball.angle)) car.x += (balls.at(-1)!.angle ? -1 : 1) * cradleRoll * fixedStep
      }
      if (ruler.hits && Math.abs(car.z - spec.ruler.z) < 25) noteHit(world, 'Ruler', sweep(car, spec.ruler, ruler) ?? 0, car)
      const floor = car.z < 60
      if (floor) {
        for (const part of [...chair.wheels, chair.column]) noteHit(world, 'Office chair', shove(car, part) ?? 0, car)
        if (car.z < 2 * roll.r) noteHit(world, 'Tape roll', shove(car, { ...roll, radius: spec.tape.half + 4 }) ?? 0, car)
      }
      if (!onGround(car)) continue
      if (within(car, spec.fan)) {
        // Gentler on a slow car, or one that has just been put back here would be blown straight off again.
        const forward = Math.abs(car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading))
        push(car, 0, fanPush * blow * fixedStep * (.35 + .65 * Math.min(1, forward / 250)))
      }
      if (Math.abs(car.z - spec.paper.z) < 6) {
        const { x, y, half, length } = spec.paper
        const { out } = pageAt(clock.time)
        // Only the page that is sliding out carries a car, and only once it has come this far.
        if (out < 1 && Math.abs(car.x - x) < half && car.y < y - length * (1 - out) && car.y > y - length) {
          const [vx, vy] = beltAt({ ...spec.paper, name: '', tile: 1 }, car.x, car.y)
          car.x += vx * fixedStep
          car.y += vy * fixedStep
        }
      }
      if (!floor || car.z > 20) continue
      const speed = Math.hypot(car.vx, car.vy)
      if (speed > stickAbove && onTape(spec.tape, roll.laid, car.x, car.y)) {
        // Sticky side up. A slow car is left alone, so nobody is ever held fast.
        const keep = 1 - (1 - stickAbove / speed) * stickDrag * fixedStep
        car.vx *= keep
        car.vy *= keep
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
          hop(car, beatHop * force)
          car.vx += dx / Math.max(1, far) * beatShove * force
          car.vy += dy / Math.max(1, far) * beatShove * force
        }
      }
    }
  }
  return { clock, step, get beats() { return beats } }
}

function hop(car: GarageCar, speed: number) {
  car.phase = 'jump'
  car.vz = speed
  car.pitchAtTakeoff = car.pitch
  car.airborneFor = 0
  car.launchKind = 'floor'
}

/** Air pushing or pulling a car: sideways it drags the tyres along, lengthwise it hardly helps or holds, so a parked car can still leave. */
function push(car: GarageCar, x: number, y: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const along = (x * cos + y * sin) * .2, across = y * cos - x * sin
  car.vx += along * cos - across * sin
  car.vy += along * sin + across * cos
}

/** The ruler catches a car with whichever part of it is nearest. */
function sweep(car: GarageCar, { x, y, long }: OfficeHazards['ruler'], { angle, turning }: ReturnType<typeof rulerAt>) {
  const cos = Math.cos(angle), sin = Math.sin(angle), out = Math.max(0, Math.min(long, (car.x - x) * cos + (car.y - y) * sin))
  const speed = Math.max(-swingKnock, Math.min(swingKnock, turning * out))
  return shove(car, { x: x + out * cos, y: y + out * sin, vx: -sin * speed, vy: cos * speed, radius: 12 })
}

/** Something that will not stop for a car: it knocks the car and moves it out of the way. Says how hard, if it touched. */
function shove(car: GarageCar, thing: Parameters<typeof knockOff>[1]) {
  const struck = knockOff(car, thing)
  if (!struck) return
  const aside = Math.min(6, struck.depth)
  car.x += struck.nx * aside
  car.y += struck.ny * aside
  return struck.knock
}
