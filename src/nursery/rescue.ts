// Puts a car back on the road that has come down where there is no driving out: Home Office's rules for one that is jammed or has no
// room to turn (office/unstick.ts), and here a patch of floor shut in by toys that is big enough to drive about in.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'
import { officeUnstick } from '../office/unstick.ts'

/** Floor with toys all round it: from the foot of the slide to the rug, inside the bend. test/nursery-stuck.test.mjs looks for any others. */
export const shutIn = [{ left: -262, right: 100, top: 52, bottom: 810 }]
const after = 1.5                               // s on that floor: long enough to see where the car has landed

export function nurseryRescue(session: ReturnType<typeof garageSession>, widthAt: (sample: number) => number) {
  const { state, course, recover } = session, { car } = state, unstick = officeUnstick(session)
  let time = 0
  const shut = () => {
    if (car.phase === 'crashed' || car.phase === 'jump' || car.phase === 'fall' || Math.abs(car.z) > 5) return false
    if (!shutIn.some(at => car.x > at.left && car.x < at.right && car.y > at.top && car.y < at.bottom)) return false
    const spot = course.locate(car.x, car.y, car.z)
    return spot.score > widthAt(Math.floor(spot.sample))
  }
  function step(controls: Controls) {
    unstick.step(controls)
    time = shut() ? time + fixedStep : 0
    if (time < after) return
    time = 0
    recover()
  }
  return { step }
}
