// Nobody loses a lap by cutting across. The lap only counts with every gate passed, which a driver used to learn at the line,
// long after the mistake. Here a car that turns up on a later piece of the road with a gate still to pass goes straight back
// to where it left, and is told which part it missed.
import { clearDrift, fixedStep } from '../driving.ts'
import { boxOverlap, carBody, garageCar } from '../garage/garage-physics.ts'
import type { GarageCar, garageSession } from '../garage/garage-physics.ts'

const sureAfter = .2                            // s on the later road: a wheel over its edge in passing is not a cut
const tellFor = 3.5                             // s the words stay up

export function officeSkips(session: ReturnType<typeof garageSession>, edges: number[], occupied: (candidate: GarageCar) => boolean = () => false) {
  const { state, course, world, props } = session, { car } = state, { n } = course
  const told = { missed: undefined as string | undefined, left: 0, count: 0 }
  let kept = state.sample, there = 0, wasX = car.x, wasY = car.y
  const onRoad = (spot: ReturnType<typeof course.locate>, share: number) => spot.score < edges[Math.floor(spot.sample)] * share && Math.abs(spot.dz) < 8
  const ahead = (from: number, to: number) => (to - from + n) % n

  function putBack() {
    for (let back = 0; back < 40; back++) {
      const sample = (kept - back + n) % n, p = course.pose(sample), candidate = garageCar(world, p.x, p.y, p.heading, p.z), body = carBody(candidate)
      if (Math.abs(candidate.z - p.z) > 12 || world.support(p.x, p.y, candidate.z)?.noRecover) continue
      if ([...world.solidsNear(p.x, p.y), ...props.filter(o => !o.fallen)].some(o => boxOverlap(body, o)) || occupied(candidate)) continue
      clearDrift(car)
      Object.assign(car, candidate, { brakeHeld: false, wreck: undefined })
      state.sample = kept = sample
      state.recoveries++
      return true
    }
    return false
  }
  function step() {
    told.left = Math.max(0, told.left - fixedStep)
    if (!told.left) told.missed = undefined
    const jumped = Math.hypot(car.x - wasX, car.y - wasY) > 100
    wasX = car.x
    wasY = car.y
    if (jumped) {
      // Not driven here, but put here: after a crash, or by the Recover button.
      kept = course.locate(car.x, car.y, car.z).sample
      there = 0
    }
    if (car.phase !== 'surface' && car.phase !== 'landed') {
      there = 0
      return
    }
    const here = course.locate(car.x, car.y, car.z, kept)
    if (here.score < edges[Math.floor(here.sample)] * 1.3) {
      there = 0
      // The gate has to have counted before the road beyond it does.
      const gate = course.gates[state.nextGate]
      if (onRoad(here, .8) && (!gate || ahead(kept, here.sample) > n / 2 || ahead(kept, gate.sample) > ahead(kept, here.sample))) kept = here.sample
      return
    }
    const far = course.locate(car.x, car.y, car.z), gate = course.gates[state.nextGate]
    const on = ahead(kept, far.sample), skipped = gate && on < n * .6 && ahead(kept, gate.sample) < on
    there = onRoad(far, .7) && skipped ? there + fixedStep : 0
    if (onRoad(far, .7) && !skipped && on < 40) kept = far.sample
    if (there < sureAfter || !gate) return
    there = 0
    if (!putBack()) return
    Object.assign(told, { missed: gate.label, left: tellFor, count: told.count + 1 })
  }
  return {
    told, step,
    /** How far round this car is, for who leads: one that has cut past a gate is still where it left the road. */
    get sample() {
      const gate = course.gates[state.nextGate], on = ahead(kept, state.sample)
      return gate && on < n * .6 && ahead(kept, gate.sample) < on ? kept : state.sample
    },
  }
}
