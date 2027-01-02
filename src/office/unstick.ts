// Puts a stuck car back on the road: a driver who keeps trying and gets nowhere is not left there. In the Garage Shed only races have
// it: solo drive and the campaign have a Recover button, and leave a person's car to that.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'

const wedged = { room: 34, tries: 2.6 }         // units the car has moved, and s on the pedals: jammed on the spot
const penned = { room: 115, tries: 6 }          // room to shuffle to and fro off the road, but no way out

export function officeUnstick(session: ReturnType<typeof garageSession>) {
  const { state, course, recover } = session, { car } = state
  const watches = [wedged, penned].map(limit => ({ ...limit, x: car.x, y: car.y, z: car.z, time: 0 }))
  const restart = (w: typeof watches[number]) => Object.assign(w, { x: car.x, y: car.y, z: car.z, time: 0 })
  /** True when it has just put the car back. */
  function step(controls: Controls) {
    if (car.phase === 'crashed') {
      watches.forEach(restart)
      return false
    }
    const trying = controls.gas || controls.brake || !!controls.boost
    for (const w of watches) {
      if (Math.hypot(car.x - w.x, car.y - w.y) > w.room || Math.abs(car.z - w.z) > 20) restart(w)
      else if (trying) w.time += fixedStep
      if (w.time < w.tries) continue
      // On the road there is always a way on, however long the driver takes to turn round.
      if (w.room === penned.room && Math.abs(course.locate(car.x, car.y, car.z).lateral) < course.halfWidth) {
        restart(w)
        continue
      }
      recover()
      watches.forEach(restart)
      return true
    }
    return false
  }
  return { step, /** Counts from here again, as for a car that has only been standing. */ rest() { watches.forEach(restart) } }
}
