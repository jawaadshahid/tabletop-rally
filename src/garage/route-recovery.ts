// A route is guidance, not a corridor. Only a discontinuous forward transition
// across a route landmark is suspect; passing a lap gate is NOT a condition
// for advancing along the same branch. Small cuts and same-sector alternatives
// (the tyre and toy arch) remain part of the physical level design.
import { fixedStep } from '../driving.ts'
import { project } from '../route.ts'
import { garageSession, type GarageTrack } from './garage-physics.ts'

const window = 16
const sureAfter = .2
const tellFor = 3.5
/** Told in place of what was skipped, when a leap on the jets came down too far on. */
export const tooFar = 'leap'

export function routeRecovery(session: ReturnType<typeof garageSession>, widthAt = (_sample: number) => session.course.halfWidth) {
  const { state, course } = session, { car } = state, { n } = course
  const told = { missed: undefined as string | undefined, left: 0, count: 0 }
  let kept = state.sample, lastRoad = kept, sample = kept, blocked = false, there = 0
  let wasX = car.x, wasY = car.y, recoveries = state.recoveries, leaps = state.leaps
  const ahead = (from: number, to: number) => ((to - from) % n + n) % n
  const width = (at: number) => widthAt(Math.floor(ahead(0, at)))
  const onRoad = (spot: ReturnType<typeof course.locate>, share: number) =>
    spot.score < width(spot.sample) * share && Math.abs(spot.dz) < 8
  // Include the seam as a landmark, but don't require a lap to have counted.
  const landmarks = [...course.gates, { sample: course.finishSample, label: 'the start line' }]

  function reset(at: number) {
    sample = kept = lastRoad = at
    blocked = false
    there = 0
    wasX = car.x
    wasY = car.y
    recoveries = state.recoveries
    leaps = state.leaps
  }

  function step() {
    told.left = Math.max(0, told.left - fixedStep)
    if (!told.left) told.missed = undefined
    // Recovery, preview spawn or test placement is not a driven transition.
    if (leaps !== state.leaps) {
      reset(state.sample)
      if (state.leapTooFar) Object.assign(told, { missed: tooFar, left: tellFor, count: told.count + 1 })
    }
    // Thrown by its jets it may leap what is in the way. Its place waits until it is on a road again: see garageSession.
    if (car.leaping) {
      wasX = car.x
      wasY = car.y
      return
    }
    if (recoveries !== state.recoveries || Math.hypot(car.x - wasX, car.y - wasY) > 100)
      reset(course.locate(car.x, car.y, car.z).sample)
    wasX = car.x
    wasY = car.y
    if (car.phase === 'crashed') return
    if (car.phase === 'jump' || car.phase === 'fall') {
      // Same horizontal tracking as the Elimination camera. Do not detect a cut
      // or recover a car in the air; landing on the branch is evaluated normally.
      const centre = Math.floor(kept) + n
      if (!blocked) sample = kept = project(course.points, car.x, car.y, centre - window, centre + window).sample
      there = 0
      return
    }
    const here = course.locate(car.x, car.y, car.z, kept, window)
    const far = course.locate(car.x, car.y, car.z)
    const forward = ahead(kept, far.sample)
    const landmark = forward > window + 1 && forward < n / 2
      ? landmarks.find(g => ahead(kept, g.sample) < forward)
      : undefined
    // A continuous local progression never needs a lap gate. If two branches
    // overlap, prefer the branch the car was just driving on.
    if (landmark && here.score < width(here.sample) * 1.3) {
      sample = kept = here.sample
      if (onRoad(here, .8)) lastRoad = here.sample
      blocked = false
      there = 0
      return
    }
    if (!landmark) {
      // Beside another lane is not on it: stay with this one until the car has settled on the other road.
      if (forward > window + 1 && forward < n - window - 1) {
        there = onRoad(far, .7) ? there + 1 : 0
        if (there < Math.ceil(sureAfter / fixedStep)) {
          sample = kept = here.sample
          blocked = false
          return
        }
      }
      sample = kept = far.sample
      if (onRoad(far, .8)) lastRoad = far.sample
      blocked = false
      there = 0
      return
    }
    // A distant forward branch across a landmark: keep the last reliable
    // progress until the car rejoins its own branch or a cut is confirmed.
    sample = kept
    blocked = true
    there = onRoad(far, .7) ? ++there : 0
    if (there < Math.ceil(sureAfter / fixedStep)) return
    there = 0 // If no safe position exists, retry after another confirmed interval.
    // Some stretches have nowhere safe that close: look as far back as Recover does, or the car would stay held.
    if (!session.recoverNear(lastRoad, 40) && !session.recoverNear(lastRoad)) return
    reset(state.sample)
    Object.assign(told, { missed: landmark.label, left: tellFor, count: told.count + 1 })
  }
  return { told, step, reset, get sample() { return sample }, get blocked() { return blocked } }
}

export function garageDrivingSession(track: GarageTrack) {
  const session = garageSession(track), recovery = routeRecovery(session)
  return { ...session, skipped: recovery.told, tick(controls: Parameters<typeof session.tick>[0]) {
    const result = session.tick(controls)
    recovery.step()
    return result
  } }
}
