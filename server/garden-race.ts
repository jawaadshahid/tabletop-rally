// The Garden in rooms: the Garage Shed's race on this track, with its hazards, the football and the wet ground decided here for everyone.
import { fixedStep } from '../src/driving.ts'
import { garden } from '../src/garden/garden-course.ts'
import { packGarden } from '../src/garden/garden-motion.ts'
import { gardenHazards, hazardFree } from '../src/garden/hazards.ts'
import { gardenUnstick } from '../src/garden/unstick.ts'
import { trackRace } from './garage-race.ts'
import type { Laid } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `laid` is the campaign's: the same room with another road through it (src/campaign/layouts.ts). */
/** With a seed, as the campaign gives, the mole comes up in the same places each time the seed is the same; without one nobody can tell. */
export const gardenRace = (laid?: Laid, seed?: number) => trackRace(laid?.track ?? garden.track, ({ world, course }) => {
  let r = (seed ?? 0) >>> 0
  const random = seed === undefined ? Math.random : () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const hazards = gardenHazards(garden.hazards, world, course, garden.edges, random)
  let left = 0
  return {
    step(cars, busy) {
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the bees at home, the seesaw down and the ball on its path.
      hazards.settle()
      return gardenUnstick(session)
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < garden.edges[Math.floor(spot.sample)] - 12 && hazardFree(garden.hazards, course, car)
    },
    get moving() { return left > 0 },
    state: () => ({ garden: packGarden(hazards.clock) }),
  }
}, sample => (laid?.edges ?? garden.edges)[sample])
