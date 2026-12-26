// The Garden's lawns beside the road are shut in by its edging, and there is no way back from them. Whoever lands on one all the same, over
// the edging or off the climb, is soon put back on the road, in rooms too. For the rest a stuck car is helped as in Home Office.
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'
import { officeUnstick } from '../office/unstick.ts'
import { garden } from './garden-course.ts'

const beyond = 85          // units past the edge of the road: behind whatever stands there, also where a painted line leaves some lawn before it
const behind = 43          // ...and once there, right up against the back of it
const strayedFor = 1.5     // s

/** Is this spot on a lawn that has no way out? The seesaw's foot and the pocket behind it lead back to the road. */
export function shutIn({ world, course }: Pick<ReturnType<typeof garageSession>, 'world' | 'course'>, { x, y, z }: { x: number; y: number; z: number }, past = beyond) {
  if (world.support(x, y, z)?.kind !== 'grass') return false
  const { sample, score } = course.locate(x, y, z), { path: [[footX, footY]], pocket } = garden.shortcut
  return score > garden.edges[Math.floor(sample) % garden.edges.length] + past && Math.hypot(footX - x, footY - y) > 150 && pocket.every(([px, py, r]) => Math.hypot(px - x, py - y) > r + 30)
}

export function gardenUnstick(session: ReturnType<typeof garageSession>) {
  const { state: { car }, recover } = session, help = officeUnstick(session)
  let strayed = 0
  /** True when it has just put the car back. */
  function step(controls: Controls) {
    if (help.step(controls)) {
      strayed = 0
      return true
    }
    if (car.phase === 'jump' || car.phase === 'fall') return false
    strayed = car.phase !== 'crashed' && shutIn(session, car, strayed ? behind : beyond) ? strayed + fixedStep : 0
    if (strayed < strayedFor) return false
    strayed = 0
    recover()
    return true
  }
  return { step }
}
