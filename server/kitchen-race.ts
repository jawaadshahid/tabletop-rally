// The Kitchen in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { hazardFree, kitchenHazards } from '../src/kitchen/hazards.ts'
import { kitchen } from '../src/kitchen/kitchen-course.ts'
import { packKitchen } from '../src/kitchen/kitchen-motion.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'
import type { Laid } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `laid` is the campaign's: the same room with another road through it (src/campaign/layouts.ts). */
export const kitchenRace = (laid?: Laid) => trackRace(laid?.track ?? kitchen.track, ({ world, props, course }) => {
  const hazards = kitchenHazards(kitchen.hazards, world, props)
  let left = 0
  return {
    step(cars, busy) {
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the rolling pin back in the middle.
      hazards.settle()
      return officeUnstick(session)
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < kitchen.edges[Math.floor(spot.sample)] - 12 && hazardFree(kitchen.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ kitchen: packKitchen(hazards.clock), ...laid && { noToaster: true } }),
  }
}, sample => (laid?.edges ?? kitchen.edges)[sample])
