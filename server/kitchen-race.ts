// The Kitchen in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { hazardFree, kitchenHazards } from '../src/kitchen/hazards.ts'
import { kitchen } from '../src/kitchen/kitchen-course.ts'
import { packKitchen } from '../src/kitchen/kitchen-motion.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

export const kitchenRace = () => trackRace(kitchen.track, ({ world, props, course }) => {
  const hazards = kitchenHazards(kitchen.hazards, world, props)
  let left = 0
  return {
    step(cars, busy) {
      left = busy || hazards.rolling ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the bottle full and its puddle gone.
      hazards.settle()
      return officeUnstick(session)
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < kitchen.edges[Math.floor(spot.sample)] - 12 && hazardFree(kitchen.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ kitchen: packKitchen(hazards.clock) }),
  }
}, sample => kitchen.edges[sample])
