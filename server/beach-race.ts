// The Beach in rooms: the Garage Shed's race on this track, with its hazards and the ball run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { lightBooks } from '../src/garage/loose-books.ts'
import { beach } from '../src/beach/beach-course.ts'
import { packBeach } from '../src/beach/beach-motion.ts'
import { beachHazards, hazardFree } from '../src/beach/hazards.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'
import type { Laid } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `seed` makes the razor clam and the gull strike at the same spots each time, for the tests. */
/** `laid` is the campaign's: the same room with another road through it (src/campaign/layouts.ts). */
export const beachRace = (seed?: number, laid?: Laid) => trackRace(laid?.track ?? beach.track, ({ world, course }) => {
  let r = (seed ?? 0) * 7919 + 13
  const random = seed === undefined ? Math.random : () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const hazards = beachHazards(beach.hazards, world, random)
  const shove = lightBooks(beach.track, world)
  let left = 0
  return {
    step(cars, busy) {
      shove(cars)
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the ball in its hollow.
      hazards.settle()
      return officeUnstick(session)
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < beach.edges[Math.floor(spot.sample)] - 12 && hazardFree(beach.hazards, car)
    },
    get moving() { return left > 0 },
    state: drivers => ({ beach: packBeach({ ...hazards.clock, held: [...drivers].reduce((bits, [slot, { car }]) => car.caught ? bits | 1 << slot : bits, 0) }) }),
  }
}, sample => (laid?.edges ?? beach.edges)[sample])
