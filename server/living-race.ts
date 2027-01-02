// The Living Room in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { isLooseBook, lightBooks } from '../src/garage/loose-books.ts'
import { hazardFree, livingHazards } from '../src/living/hazards.ts'
import { living } from '../src/living/living-course.ts'
import { packLiving } from '../src/living/living-motion.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import type { GarageSurfaceGroup, GarageWorld } from '../src/garage/garage-physics.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

/** `seed` makes the same embers and books fall each time, for the tests. `parked` keeps the vacuum off the road, and `more` is
 *  something else to drive on instead of the loose books, both for the campaign; `built` is then told of the world that has it. */
export const livingRace = (seed?: number, parked = false, more: GarageSurfaceGroup[] = [], built?: (world: GarageWorld) => void) => trackRace(more.length ? { ...living.track, surfaces: [...living.track.surfaces, ...more] } : living.track, ({ world, props, course }) => {
  built?.(world)
  let r = (seed ?? 0) * 7919 + 13
  const random = seed === undefined ? Math.random : () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const hazards = livingHazards(living.hazards, world, props, random)
  if (parked) hazards.clock.parked = true
  const shove = lightBooks(living.track, world)
  const cleared = more.length ? props.filter(({ name }) => isLooseBook(name)) : []
  /** Again and again: whatever is off the road is put back on it after a while (hazards.ts). */
  const clearAway = () => { for (const book of cleared) book.fallen = true }
  clearAway()
  let left = 0
  return {
    step(cars, busy) {
      shove(cars)
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars)
      clearAway()
    },
    driver(session) {
      // Everyone joins again for each round, and finds the popcorn and the wool where they were.
      hazards.settle()
      hazards.follow(session)
      clearAway()
      return officeUnstick(session)
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < living.edges[Math.floor(spot.sample)] - 12 && hazardFree(living.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ living: packLiving(hazards.clock) }),
  }
}, sample => living.edges[sample])
