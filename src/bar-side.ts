// A design experiment, for solo drives opened with ?bar=screen: left and right on the steering bar are the screen's, not the
// car's, so they stay the same way round when the car drives towards the driver. The camera is the usual still one.
import { groundPoint } from './isometric.ts'

// How far up or down the screen the car must be heading, as the sine of the angle, before the bar changes over: about 20
// degrees. Driving straight across the screen neither side is left or right, so the bar stays as it last was.
const clear = .35

export const screenBarWanted = (page: URL) => page.searchParams.get('bar') === 'screen'

export function screenBar() {
  /** The car is coming towards the driver, so its right is the screen's left. */
  let towards: boolean | undefined
  /** The side the thumb is on, and whether that press is changed over. */
  let side = 0, swapped = false
  /** Call once for every picture. `amount` is the bar's push, -1 to 1. Gives the car's own steering. */
  return (amount: number, car: { heading: number } | undefined) => {
    if (car) {
      const down = groundPoint(Math.cos(car.heading), Math.sin(car.heading)).y
      if (towards === undefined || Math.abs(down) > clear) towards = down > 0
    }
    // A press keeps its meaning until the thumb lifts or changes side. Otherwise a held turn would stop half way round a hairpin.
    if (Math.sign(amount) !== side) {
      side = Math.sign(amount)
      swapped = !!towards
    }
    return swapped ? -amount || 0 : amount
  }
}
