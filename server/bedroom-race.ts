// The Bedroom in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { lightBooks } from '../src/garage/loose-books.ts'
import { bedroom } from '../src/bedroom/bedroom-course.ts'
import { packBedroom } from '../src/bedroom/bedroom-motion.ts'
import { bedroomHazards, hazardFree } from '../src/bedroom/hazards.ts'
import { bedroomRescue } from '../src/bedroom/rescue.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `seed` is what the sleeper's night comes from: a new one for every race. */
export const bedroomRace = (seed = 1 + Math.floor(Math.random() * 1e9)) => trackRace(bedroom.track, ({ world, course }) => {
  // They make the duvet the ground on the bed, for everyone in this race.
  const hazards = bedroomHazards(bedroom.hazards, seed, world, course)
  const shove = lightBooks(bedroom.track, world)
  let left = 0
  return {
    step(cars, busy) {
      shove(cars)
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver(session) { hazards.follow(session); return bedroomRescue(session) },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < bedroom.edges[Math.floor(spot.sample)] - 12 && hazardFree(bedroom.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ bedroom: packBedroom(hazards.clock) }),
  }
}, sample => bedroom.edges[sample])
