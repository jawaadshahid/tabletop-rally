// A near miss fills the boost meter in the campaign's bosses, as a close shave does on the stripes (long-grass.ts): whatever would have
// cost a life came down, went by or closed in, and did not get the car. Each boss's rules say when; this is how near counts and what it gives.
import type { GarageCar } from '../garage/garage-physics.ts'

export const nearMiss = {
  /** How much of the boost meter one fills. */
  charge: .25,
  /** units from being caught, for something that lands or goes past. A car is 38 long. */
  within: 30,
  /** What follows the car: units beyond its bite that it has to come, units more that it has to be left behind for that to count, and s
   *  until it can count again. A gap that opens by more than `jump` units in one step is its own doing (it has been soaked, or has
   *  dropped back after a hit), and is no escape. */
  gap: 50, clear: 40, rests: 4, jump: 40,
  /** s to spare getting off a floor that is about to turn, and s after it has that a car still in the air may come down dry. */
  spare: .7, late: .9,
}
type Spot = { x: number; y: number; z: number }

/** The car got away with it. */
export function closeCall(car: GarageCar, moment: (name: 'close') => void) {
  car.charge = Math.min(1, (car.charge ?? 1) + nearMiss.charge)
  moment('close')
}

/** Something that has a car within `reach` units of `spot` has just come down there. Did it only just miss one it could have had? */
export function justMissed(car: GarageCar, spot: Spot, reach: number, high = 40) {
  const far = Math.hypot(car.x - spot.x, car.y - spot.y)
  return car.phase !== 'crashed' && Math.abs(car.z - spot.z) < high && far >= reach && far < reach + nearMiss.within
}

/** For what follows the car (chase.ts), which has it at `bite` units. Call it every step with how far behind it is and whether it has just
 *  caught the car: it says when the car has got away from within `gap` units of that. */
export function narrowEscapes(bite: number) {
  let near = false, rested = nearMiss.rests, last = Infinity
  return (gap: number, caught: boolean, seconds: number) => {
    rested += seconds
    const fell = gap - last > nearMiss.jump
    last = gap
    if (caught || fell) { near = false; return false }
    if (gap < bite + nearMiss.gap) { near = true; return false }
    if (!near || gap < bite + nearMiss.gap + nearMiss.clear) return false
    near = false
    if (rested < nearMiss.rests) return false
    rested = 0
    return true
  }
}

/** For a floor that turns on the car (the tide, the lava). Call it every step with the seconds until it does, less than nothing once it
 *  has, whether the car is somewhere dry, and whether it has just been caught. It says, once each time, when a car that was still on
 *  the floor with under `spare` s to go is dry after all, no more than `late` s after it turned. */
export function lastMoment() {
  let late = false, given = false
  return (left: number, dry: boolean, caught = false) => {
    if (left > nearMiss.spare) { late = given = false; return false }
    if (caught || left < -nearMiss.late) given = true
    if (given) return false
    if (!dry) { late = true; return false }
    if (!late) return false
    return given = true
  }
}
