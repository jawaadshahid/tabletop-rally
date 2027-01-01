// Where the mower chase is run in the Garden: from the grid, along the lawn, round the goal, over the flower bed and down the lawn's
// sweeps to the mouth of the ants' nest. The mower is far too big to follow a car underground.
import { garden, gardenSession } from '../garden/garden-course.ts'
import { mowerChase } from './mower-chase.ts'

const { points, start } = garden.track, n = points.length
const lap = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0)
/** units of road to a point of it. */
export const perSample = lap / n
/** The point of the road where the car is safe: a little way down the slope into the nest. */
export const nestMouth = 440

/** The Garden with a mower in it. `along` is how far down the chase's road a point of the lap is, in units: less than nothing behind the grid.
 *  `part` starts the car that much of the way to the nest, 0 to .95, with the mower as far behind it as on the grid. */
export function mowerRun({ part = 0, ...options }: Omit<NonNullable<Parameters<typeof mowerChase>[1]>, 'from'> & { part?: number } = {}) {
  const session = gardenSession(), { course, state } = session
  const from = course.locate(start.x, start.y, start.z ?? 0).sample
  const along = (sample: number) => {
    const ahead = ((sample - from) % n + n) % n
    return (ahead > n / 2 ? ahead - n : ahead) * perSample
  }
  const length = along(nestMouth), rules = mowerChase(length, { ...options, from: Math.max(0, Math.min(.95, part)) * length })
  /** Where a place on the chase's road is in the garden, and which way the road runs there. */
  const place = (units: number) => course.pose(from + units / perSample)
  /** Back to the start for another try, in a car that has not moved yet. The garden's own clock runs on. */
  function again() {
    session.startAt(((from + rules.from / perSample - course.finishSample) % n + n) % n / n)
    rules.reset()
  }
  if (rules.from) again()
  return { session, rules, along, place, again, car: () => along(state.sample) }
}
