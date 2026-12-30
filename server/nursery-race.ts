// The Nursery in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { lightBooks } from '../src/garage/loose-books.ts'
import { hazardFree, nurseryHazards } from '../src/nursery/hazards.ts'
import { nursery } from '../src/nursery/nursery-course.ts'
import { packNursery } from '../src/nursery/nursery-motion.ts'
import { nurseryRescue } from '../src/nursery/rescue.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `seed` is what the baby's day comes from: a new one for every race. */
export const nurseryRace = (seed = 1 + Math.floor(Math.random() * 1e9)) => trackRace(nursery.track, ({ world, course }) => {
  const hazards = nurseryHazards(nursery.hazards, seed, world)
  const shove = lightBooks(nursery.track, world)
  let left = 0
  return {
    step(cars, busy) {
      shove(cars)
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver: session => nurseryRescue(session, sample => nursery.edges[sample]),
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < nursery.edges[Math.floor(spot.sample)] - 12 && hazardFree(nursery.hazards, car)
    },
    get moving() { return left > 0 },
    state: drivers => ({ nursery: packNursery(hazards, drivers) }),
  }
}, sample => nursery.edges[sample])
