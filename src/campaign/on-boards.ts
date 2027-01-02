// Puts a car back on a raised road that it has been knocked off. Down on the floor under it there is no way up again but the whole way round,
// and among what the boards stand on a car can be shut in. So it is back where it was on them as soon as it has been seen to fall, as on
// the Study's paper (paper-feed.ts). One that is off the road for long, or jammed, is helped too, as in the other rooms (office/unstick.ts).
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar, garageSession } from '../garage/garage-physics.ts'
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
/** On a room's own road, and where something carries the car: how many points further on it may have jumped to, as off a ramp. */
const leapt = 60

/** `clear` are places on the road where something swings that would only knock the car off again. `chased` is for a boss where something
 *  comes after the car: it is helped sooner where it lies against the foot of boards, since it has no time to find its own way out. With
 *  `waits` it is helped only at the boards: on the floor away from them it may wait beside the road, as by the washer's pedal in the
 *  Garage. `edges` is half the road at each point, where that may be more than usual, and `over` says that the event has been decided:
 *  then the car stays where it is. `roams` is for a room's own road, with the whole of its floor round it: there a car that is off the road is
 *  only put back where it has come off something raised. `own` is then the help that the room's race gives, and goes on giving, and
 *  `aside` says whether a car is on the room's short cut. `carried` is for where something may take the car back along the road. */
export function onBoards(session: ReturnType<typeof garageSession>, { clear = [], chased = false, waits = false, roams = false, carried = false, edges, over, own, aside }: { clear?: readonly Spot[]; chased?: boolean; waits?: boolean; roams?: boolean; carried?: boolean; edges?: readonly number[]; over?: () => boolean; own?: { step(controls: Controls): unknown }; aside?: (car: GarageCar) => boolean } = {}) {
  const { state, course } = session, { car } = state, { n, points } = course
  /** The last point of the road that the car was on. Unlike the race's own it does not go over to another stretch of it underneath. */
  let last = state.sample, under = 0, away = 0, seen = state.recoveries, fell = false, low = false, cut = false, since = Infinity
  const at = (sample: number) => ((Math.round(sample) % n) + n) % n, height = (sample: number) => points[at(sample)].z
  const boards = () => Math.max(height(last - foot), height(last + foot)) > off.below
  const on = (spot: ReturnType<typeof course.locate>) => Math.abs(spot.dz) < off.below && spot.score - 2.5 * Math.abs(spot.dz) < Math.max(off.wide, edges?.[at(spot.sample)] ?? 0)
  function back() {
    let to = Math.round(last)
    for (let k = 0; k < 12 && clear.some(({ x, y, z }) => { const at = course.pose(to); return Math.abs(at.z - z) < 30 && Math.hypot(at.x - x, at.y - y) < room }); k++) to--
    under = away = 0
    fell = cut = false
    since = 0
    session.recoverNear((to + n) % n)
  }
  const unstick = own ?? officeUnstick({ ...session, recover: back })
  return { /** Where on the road it came off, while it lies below that: how far it has come is counted from there, and not from whatever road runs by down there. */
    get fell() { return fell ? last : undefined }, /** s since a fall was last put right. */ get since() { return since }, step(controls: Controls) {
    since += fixedStep
    // The room's own help is there whatever this makes of it.
    own?.step(controls)
    if (car.phase === 'crashed' && car.z < height(last) - off.below) low = true
    if (seen !== state.recoveries) {
      seen = state.recoveries
      // Wrecked down there, it has been put on whatever road it was lying on: as a rule that is where it came off.
      const astray = Math.abs(((state.sample - last) % n + n * 1.5) % n - n / 2)
      if (fell || low && !cut && astray > leapt) { back(); seen = state.recoveries } else if (low) since = 0
      low = cut = false
      last = state.sample
      under = away = 0
    }
    if (!down(car) || over?.()) return
    let spot = course.locate(car.x, car.y, car.z, last, window), gone = false
    if (aside?.(car)) { cut = true; under = away = 0; fell = false; return }
    // Further on by the road, down a jump or off the short cut, or carried back along it: where the race has it, that is where it is.
    if ((roams || carried) && !on(spot)) {
      const any = course.locate(car.x, car.y, car.z), far = ((any.sample - last) % n + n * 1.5) % n - n / 2, race = Math.abs(((any.sample - state.sample) % n + n * 1.5) % n - n / 2) < 4
      if (on(any) && (cut || far < leapt && race || roams && height(last) > off.below && Math.abs(car.z - height(last)) < off.below)) { spot = any; gone = true; cut = false }
    }
    // On the floor it may have cut a corner, but has not gone over to a stretch that is half the way round from here.
    if (!on(spot) && height(last) < off.below) {
      const any = course.locate(car.x, car.y, car.z), far = Math.abs(any.sample - last)
      if (Math.min(far, n - far) < n / 4) spot = any
    }
    // Against the side of the boards, or under their low end, it can be as near to the road at the foot of them: but what is nearest is over it.
    const centre = Math.floor(last) + n, near = project(points, car.x, car.y, centre - window, centre + window).sample, above = height(near) - car.z, beside = chased && !gone && above > off.below
    if (on(spot) && !beside) { last = spot.sample; under = away = 0; fell = cut = false } else {
      away += fixedStep
      // Up on what the road is laid on and as high as the road is there, it has only gone wide: it is given time, and followed.
      const mid = course.pose(near), wide = height(near) > off.below && Math.abs(above) < off.below && (roams || Math.hypot(car.x - mid.x, car.y - mid.y) < off.same)
      if (wide) last = near
      fell = !cut && car.z < height(last) - off.below
      under = fell ? under + fixedStep : 0
      if (under > off.fallen || away > (cut ? off.strayed : boards() && !wide ? off.beside : waits || roams && !wide ? Infinity : roams && chased ? off.beside : off.strayed)) return back()
    }
    if (own || waits && !boards()) return
    // Keeping its place on the treadmill it is getting nowhere, and is not stuck.
    if (state.surface !== 'treadmill') unstick.step(controls)
  } }
}
