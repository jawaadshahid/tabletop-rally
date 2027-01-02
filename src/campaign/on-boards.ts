// Puts a car back on a raised road that it has been knocked off. Down on the floor under it there is no way up again but the whole way round,
// and among what the boards stand on a car can be shut in. So it is back where it was on them as soon as it has been seen to fall, as on
// the Study's paper (paper-feed.ts). One that is off the road for long, or jammed, is helped too, as in the other rooms (office/unstick.ts).
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'
import { officeUnstick } from '../office/unstick.ts'
import { project } from '../route.ts'
import { down } from './rules.ts'
import type { Spot } from './rules.ts'

/** In units and s. A car this much below the road, or this far from the middle of it, is off it. It is put back after `fallen` if the road is
 *  above it, after `beside` at the foot of boards, where it can only push against the side of them, and after `strayed` anywhere else, as on a table
 *  top that the road crosses, no further than `same` from it. */
const off = { below: 12, wide: 74, fallen: .5, beside: 1.5, strayed: 4, same: 160 }
/** How many points of the road it is followed over at once, how many from it the boards may begin, and how near to a place in `clear` no car is put. */
const window = 16, foot = 6, room = 90

/** `clear` are places on the road where something swings that would only knock the car off again. `chased` is for a boss where something
 *  comes after the car: it is helped sooner where it lies against the foot of boards, since it has no time to find its own way out. With
 *  `waits` it is helped only at the boards: on the floor away from them it may wait beside the road, as by the washer's pedal in the
 *  Garage. `edges` is half the road at each point, where that may be more than usual, and `over` says that the event has been decided:
 *  then the car stays where it is. */
export function onBoards(session: ReturnType<typeof garageSession>, { clear = [], chased = false, waits = false, edges, over }: { clear?: readonly Spot[]; chased?: boolean; waits?: boolean; edges?: readonly number[]; over?: () => boolean } = {}) {
  const { state, course } = session, { car } = state, { n, points } = course
  /** The last point of the road that the car was on. Unlike the race's own it does not go over to another stretch of it underneath. */
  let last = state.sample, under = 0, away = 0, seen = state.recoveries, fell = false
  const at = (sample: number) => ((Math.round(sample) % n) + n) % n, height = (sample: number) => points[at(sample)].z
  const boards = () => Math.max(height(last - foot), height(last + foot)) > off.below
  const on = (spot: ReturnType<typeof course.locate>) => Math.abs(spot.dz) < off.below && spot.score - 2.5 * Math.abs(spot.dz) < Math.max(off.wide, edges?.[at(spot.sample)] ?? 0)
  function back() {
    let to = Math.round(last)
    for (let k = 0; k < 12 && clear.some(({ x, y, z }) => { const at = course.pose(to); return Math.abs(at.z - z) < 30 && Math.hypot(at.x - x, at.y - y) < room }); k++) to--
    under = away = 0
    fell = false
    session.recoverNear((to + n) % n)
  }
  const unstick = officeUnstick({ ...session, recover: back })
  return { /** Where on the road it came off, while it lies below that: how far it has come is counted from there, and not from whatever road runs by down there. */
    get fell() { return fell ? last : undefined }, step(controls: Controls) {
    if (seen !== state.recoveries) {
      seen = state.recoveries
      // Wrecked down there, it has been put on whatever road it was lying on.
      if (fell) { back(); seen = state.recoveries }
      last = state.sample
      under = away = 0
    }
    if (!down(car) || over?.()) return
    let spot = course.locate(car.x, car.y, car.z, last, window)
    // On the floor it may have cut a corner, but has not gone over to a stretch that is half the way round from here.
    if (!on(spot) && height(last) < off.below) {
      const any = course.locate(car.x, car.y, car.z), far = Math.abs(any.sample - last)
      if (Math.min(far, n - far) < n / 4) spot = any
    }
    // Against the side of the boards, or under their low end, it can be as near to the road at the foot of them: but what is nearest is over it.
    const centre = Math.floor(last) + n, near = project(points, car.x, car.y, centre - window, centre + window).sample, above = height(near) - car.z, beside = chased && above > off.below
    if (on(spot) && !beside) { last = spot.sample; under = away = 0; fell = false } else {
      away += fixedStep
      // Up on what the road is laid on and as high as the road is there, it has only gone wide: it is given time, and followed.
      const mid = course.pose(near), wide = height(near) > off.below && Math.abs(above) < off.below && Math.hypot(car.x - mid.x, car.y - mid.y) < off.same
      if (wide) last = near
      fell = car.z < height(last) - off.below
      under = fell ? under + fixedStep : 0
      if (under > off.fallen || away > (boards() && !wide ? off.beside : waits ? Infinity : off.strayed)) return back()
    }
    if (waits && !boards()) return
    // Keeping its place on the treadmill it is getting nowhere, and is not stuck.
    if (state.surface !== 'treadmill') unstick.step(controls)
  } }
}
