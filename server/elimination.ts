import { checkmateSurface } from '../src/checkmate-course.ts'
import { courses, defaultCourse } from '../src/courses.ts'
import { project } from '../src/route.ts'
import { fixedStep } from '../src/driving.ts'
import { carHalfLength } from '../src/car-bounds.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import type { PlayerState, Recovery, SharedCamera } from '../src/room-protocol.ts'
import { compareTrackProgress } from './laps.ts'
import type { LapProgress } from './laps.ts'
import { insideDeskView } from '../src/desk-drop-camera.ts'
import { circuit, soloSurface } from '../src/desk-drop-solo-physics.ts'
import type { LabCar } from '../src/desk-drop-lab-physics.ts'
import { advanceDeskLead, deskRouteDistance } from './desk-drop-progress.ts'
import type { DeskLeadProgress } from './desk-drop-progress.ts'

export interface EliminationState extends SharedCamera {
  outsideTicks: number[]
  leaderSlot?: number
  leaderFarTicks?: number
  deskProgress?: DeskLeadProgress[]
  /** Unwrapped route samples, independent of Garage lap checkpoints. Reset each round. */
  garageProgress?: number[]
}

type Driver = PlayerState & LapProgress & { leadSample?: number; blockedBranch?: boolean }

const graceTicks = Math.round(eliminationGrace / fixedStep)
const leaderGraceTicks = Math.round(.5 / fixedStep)
const leaderTrackAllowance = 3 * 2 * carHalfLength
const follow = 1 - Math.exp(-fixedStep / 0.15)

export function stepElimination(camera: EliminationState, drivers: Driver[], course = courses[defaultCourse]) {
  if (drivers.length < 2) return
  const desk = course === circuit
  // Garage Shed and the home office: the road has levels, and being ahead is purely route progress.
  const garage = !!course.levels
  const positions = new Map(drivers.map(driver => {
    const car = driver.car as LabCar
    if (garage && driver.blockedBranch && driver.leadSample !== undefined) return [driver.slot, { sample: driver.leadSample, distance: 0 }] as const
    if (garage && (car.phase === 'jump' || car.phase === 'fall')) {
      // While airborne, height is not a measure of progress: the mower's blade
      // throws a car high above the descending route. Follow its horizontal
      // movement near its last route sample to stay on the same route branch.
      // A round normally starts grounded; seed from the height-aware route if
      // an airborne car has no previous sample (e.g. a newly initialised camera).
      const reference = camera.garageProgress?.[driver.slot] ??
        course.locate(car.x, car.y, (car.z ?? 0) < 60 ? 0 : car.z).sample
      const n = course.points.length
      const centre = ((Math.floor(reference) % n) + n) % n + n
      return [driver.slot, project(course.points, car.x, car.y, centre - 16, centre + 16)] as const
    }
    if (garage && driver.leadSample !== undefined) return [driver.slot, { sample: driver.leadSample, distance: 0 }] as const
    return [driver.slot, course.locate(car.x, car.y, car.z)] as const
  }))
  const far = (driver:Driver) => {
    if (garage) return false
    const location = positions.get(driver.slot)
    return !!location && location.distance > course.widthAt(location.sample) + leaderTrackAllowance && !course.allows?.(driver.car)
  }
  // Only an incumbent leader gets time to recover from straying. A driver already
  // outside the tolerance cannot become leader simply by cutting ahead.
  const incumbent = drivers.find(driver => driver.slot === camera.leaderSlot)
  const leaderFarTicks = incumbent && far(incumbent) ? (camera.leaderFarTicks ?? 0) + 1 : 0
  const withinLeaderTolerance = (driver: Driver) => !far(driver) ||
    (driver === incumbent && leaderFarTicks < leaderGraceTicks)
  const hasFallen = (driver:Driver) => (driver.car as LabCar).phase === 'crashed'
  const ranking = desk ? updateDeskProgress(camera, drivers, far) : undefined
  const garageRanking = garage ? updateGarageProgress(camera, drivers, positions, course) : undefined
  const bypassed = (driver: Driver) => ranking?.[driver.slot].bypassed === true
  const ranked = [...drivers].sort((a, b) =>
    (garageRanking ? garageRanking[b.slot] - garageRanking[a.slot] : ranking ? ranking[b.slot].distance - ranking[a.slot].distance : compareTrackProgress(a, b, course)) || a.slot - b.slot)
  const remaining = ranked.filter(driver=>!hasFallen(driver))
  const eligible = remaining.length ? remaining : ranked
  const allBypassed = desk && eligible.every(bypassed)
  // On Garage, being ahead is purely route progress, even outside the markings or
  // on a valid route branch. Airborne cars remain eligible until a confirmed crash.
  const leader = garage
    ? eligible[0]
    : eligible.find(driver => withinLeaderTolerance(driver) && !bypassed(driver) &&
    (driver.car as LabCar).phase !== 'fall') ??
    eligible.filter(driver => (driver.car as LabCar).phase !== 'fall' && !bypassed(driver)).reduce<Driver | undefined>(
      (best, driver) => !best || positions.get(driver.slot)!.distance < positions.get(best.slot)!.distance ? driver : best, undefined) ??
    (allBypassed ? eligible[0] : undefined) ??
    eligible.reduce((best,driver)=>(positions.get(driver.slot)?.distance ?? 0) < (positions.get(best.slot)?.distance ?? 0) ? driver : best)
  camera.leaderSlot = leader.slot
  camera.leaderFarTicks = leader === incumbent ? leaderFarTicks : far(leader) ? leaderGraceTicks : 0
  const followers = ranked.filter(driver=>driver !== leader)
  // If the current leader is crossing an unrelated branch, hold the camera
  // near its last valid route position instead of dragging other cars across.
  const blocked = garage && leader.blockedBranch
  const target = blocked ? { ...course.pose(positions.get(leader.slot)!.sample), z: course.heightAt(positions.get(leader.slot)!.sample) } : leader.car
  if (!allBypassed) {
    camera.x += (target.x - camera.x) * follow
    camera.y += (target.y - camera.y) * follow
    const height = camera.z ?? leader.car.z ?? 0
    const support = garage ? { height: target.z } : desk ? soloSurface(leader.car.x, leader.car.y) : checkmateSurface(leader.car.x,leader.car.y)
    camera.z = height + ((support?.height ?? height) - height) * follow
  }
  camera.outsideTicks[leader.slot] = 0

  const recoveries: Recovery[] = []
  const losers: number[] = []
  // On a simultaneous expiry, the lowest-ranked car goes out first.
  for (const driver of followers.reverse()) {
    const { slot,car } = driver
    if (hasFallen(driver)) { losers.push(slot); continue }
    // Only a confirmed crash or sustained shared-boundary exit costs a life.
    const outside = !insideDeskView({ ...camera, z: camera.z ?? 0 }, { ...car, z: car.z ?? 0 }, camera.boundary)
    const ticks = outside ? (camera.outsideTicks[slot] ?? 0) + 1 : 0
    camera.outsideTicks[slot] = ticks
    if (ticks >= graceTicks) losers.push(slot)
    else if (ticks > 0) recoveries.push([slot, (graceTicks - ticks) * fixedStep])
  }
  camera.recoveries = recoveries
  if (losers.length) return { winner: leader, losers }
}

function updateDeskProgress(camera: EliminationState, drivers: Driver[], far: (driver: Driver) => boolean) {
  const progress = camera.deskProgress ??= []
  let roundStart: number | undefined
  for (const driver of drivers) {
    const previous = progress[driver.slot]
    const outside = far(driver)
    const reference = previous?.distance ?? (roundStart ??= deskRouteDistance(circuit.locate(camera.x, camera.y).sample))
    const car = driver.car as LabCar
    const grounded = car.phase !== 'fall' && car.phase !== 'crashed'
    progress[driver.slot] = advanceDeskLead(car, reference, outside, grounded, previous)
  }
  return progress
}

// Project each car onto the Garage route (height-aware on the ground,
// locally in plan while airborne) and unwrap only the seam
// of the closed loop. There are no lap-gate counts or tape-distance penalties in this ranking.
// The physics-side branch guard rejects discontinuous forward cuts. A fresh shared camera at each regrid supplies the common origin.
function updateGarageProgress(camera: EliminationState, drivers: Driver[],
  positions: Map<number, { sample: number }>, course: typeof courses[keyof typeof courses]) {
  const progress = camera.garageProgress ??= []
  const n = course.points.length
  let roundStart: number | undefined
  for (const { slot } of drivers) {
    const reference = progress[slot] ?? (roundStart ??= course.locate(camera.x, camera.y, camera.z).sample)
    const sample = positions.get(slot)!.sample
    const delta = ((sample - reference + n / 2) % n + n) % n - n / 2
    progress[slot] = reference + delta
  }
  return progress
}
