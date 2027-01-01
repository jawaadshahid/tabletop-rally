// Puts a car back on a raised road that it has been knocked off. Down on the floor under it there is no way up again but the whole way round,
// and among what the boards stand on a car can be shut in. So it is back where it was on them as soon as it has been seen to fall, as on
// the Study's paper (paper-feed.ts). One that is off the road for long, or jammed, is helped too, as in the other rooms (office/unstick.ts).
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { garageSession } from '../garage/garage-physics.ts'
import { officeUnstick } from '../office/unstick.ts'
import { down } from './rules.ts'
import type { Spot } from './rules.ts'

/** In units and s. A car this much below the road, or this far from the middle of it, is off it. It is put back after `fallen` if the road is
 *  above it, after `beside` at the foot of boards, where it can only push against the side of them, and after `strayed` anywhere else. */
const off = { below: 12, wide: 74, fallen: .5, beside: 1.5, strayed: 4 }
/** How many points of the road it is followed over at once, how many from it the boards may begin, and how near to a place in `clear` no car is put. */
const window = 16, foot = 6, room = 90

/** `clear` are places on the road where something swings that would only knock the car off again. */
export function onBoards(session: ReturnType<typeof garageSession>, clear: readonly Spot[] = []) {
  const { state, course } = session, { car } = state, { n, points } = course
  /** The last point of the road that the car was on. Unlike the race's own it does not go over to another stretch of it underneath. */
  let last = state.sample, under = 0, away = 0, seen = state.recoveries
  const height = (sample: number) => points[((Math.round(sample) % n) + n) % n].z
  const on = (spot: ReturnType<typeof course.locate>) => Math.abs(spot.dz) < off.below && spot.score - 2.5 * Math.abs(spot.dz) < off.wide
  function back() {
    let to = Math.round(last)
    for (let k = 0; k < 12 && clear.some(({ x, y, z }) => { const at = course.pose(to); return Math.abs(at.z - z) < 30 && Math.hypot(at.x - x, at.y - y) < room }); k++) to--
    under = away = 0
    session.recoverNear((to + n) % n)
  }
  const unstick = officeUnstick({ ...session, recover: back })
  return { step(controls: Controls) {
    if (seen !== state.recoveries) { seen = state.recoveries; last = state.sample; under = away = 0 }
    if (!down(car)) return
    let spot = course.locate(car.x, car.y, car.z, last, window)
    // On the floor it may have cut a corner, but has not gone over to a stretch that is half the way round from here.
    if (!on(spot) && height(last) < off.below) {
      const any = course.locate(car.x, car.y, car.z), far = Math.abs(any.sample - last)
      if (Math.min(far, n - far) < n / 4) spot = any
    }
    if (on(spot)) { last = spot.sample; under = away = 0 } else {
      away += fixedStep
      under = car.z < height(last) - off.below ? under + fixedStep : 0
      if (under > off.fallen || away > (Math.max(height(last - foot), height(last + foot)) > off.below ? off.beside : off.strayed)) return back()
    }
    // Keeping its place on the treadmill it is getting nowhere, and is not stuck.
    if (state.surface !== 'treadmill') unstick.step(controls)
  } }
}
