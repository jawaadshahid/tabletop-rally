// The Bathroom in rooms: the Garage Shed's race on this track, with its hazards run here for everyone.
import { fixedStep } from '../src/driving.ts'
import { bathroom } from '../src/bathroom/bathroom-course.ts'
import { packBathroom } from '../src/bathroom/bathroom-motion.ts'
import { bathroomHazards, hazardFree } from '../src/bathroom/hazards.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

export const bathroomRace = () => trackRace(bathroom.track, ({ world, props, course }) => {
  const hazards = bathroomHazards(bathroom.hazards, world)
  let left = 0
  return {
    step(cars, busy) {
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (left) hazards.step(cars, props)
    },
    driver(session) {
      // Everyone joins again for each round, and finds the bath toys up and the toothpaste dry.
      hazards.settle()
      const unstick = officeUnstick(session), { car } = session.state
      return {
        step(controls) {
          // The race leaves crashed cars out of what `step` is given.
          if (car.phase === 'crashed') hazards.gone(car)
          unstick.step(controls)
        },
      }
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < bathroom.edges[Math.floor(spot.sample)] - 12 && hazardFree(bathroom.hazards, car)
    },
    get moving() { return left > 0 },
    state: () => ({ bathroom: packBathroom(hazards) }),
  }
}, sample => bathroom.edges[sample])
