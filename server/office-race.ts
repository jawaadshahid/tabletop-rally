// Home Office in rooms: the Garage Shed race logic, with its own moving things and rules.
import { fixedStep } from '../src/driving.ts'
import { lightBooks } from '../src/garage/loose-books.ts'
import { catFree, officeCat } from '../src/office/cat.ts'
import { hazardFree, officeHazards } from '../src/office/hazards.ts'
import { officeLedges } from '../src/office/ledges.ts'
import { office } from '../src/office/office-course.ts'
import { packOffice } from '../src/office/office-motion.ts'
import { officeUnstick } from '../src/office/unstick.ts'
import { trackRace } from './garage-race.ts'

/** Before a race everything runs on for this long after the last car has stopped, and then the room goes quiet. */
const lingers = 4

export const officeRace = () => trackRace(office.track, ({ world, props, course }) => {
  const hazards = officeHazards(office.hazards, world), pet = officeCat(undefined, world), ledges = officeLedges(office.shapes)
  const shove = lightBooks(office.track, world)
  let left = 0
  return {
    step(cars, busy, laps) {
      shove(cars)
      ledges.step(cars, props)
      left = busy ? lingers : Math.max(0, left - fixedStep)
      if (!left) return
      hazards.step(cars)
      pet.step(cars, laps)
    },
    driver(session) {
      const unstick = officeUnstick(session)
      return {
        step(controls) {
          unstick.step(controls)
        },
      }
    },
    clear(car) {
      const spot = course.locate(car.x, car.y, car.z)
      return spot.score < office.edges[Math.floor(spot.sample)] - 12 && hazardFree(office.hazards, car) && catFree(car)
    },
    get moving() { return left > 0 },
    state: () => ({ office: packOffice({ clock: hazards.clock, cat: pet.cat }) }),
  }
}, sample => office.edges[sample])
