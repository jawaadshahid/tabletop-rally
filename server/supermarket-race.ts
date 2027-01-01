// The Supermarket in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { hazardFree, supermarketHazards } from '../src/supermarket/hazards.ts'
import { supermarket } from '../src/supermarket/supermarket-course.ts'
import { packSupermarket } from '../src/supermarket/supermarket-motion.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'
import type { Laid } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `seed` makes the same freezer lids open each time, for the tests. */
/** `laid` is the campaign's: the same room with another road through it (src/campaign/layouts.ts). */
export const supermarketRace = (seed?: number, laid?: Laid) => trackRace(laid?.track ?? supermarket.track, ({ world, props, course }) => {
  let r = (seed ?? 0) * 7919 + 13
  const random = seed === undefined ? Math.random : () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const hazards = supermarketHazards(supermarket.hazards, world, props, random)
  let left = 0
  return {
    step(cars, busy) {
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the sweets and the tins where they were.
      hazards.settle()
      return officeUnstick(session)
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < supermarket.edges[Math.floor(spot.sample)] - 12 && hazardFree(supermarket.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ supermarket: packSupermarket(hazards.clock) }),
  }
}, sample => (laid?.edges ?? supermarket.edges)[sample])
