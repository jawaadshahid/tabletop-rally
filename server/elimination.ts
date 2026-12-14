import { deskCrashed } from '../src/desk-drop.ts'
import { courses, defaultCourse, isPastRoad, projectedPosition } from '../src/courses.ts'
import type { Point } from '../src/courses.ts'
import { groundPoint, groundScale } from '../src/isometric.ts'
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace, sharedView } from '../src/room-protocol.ts'
import type { PlayerState, Recovery, SharedCamera } from '../src/room-protocol.ts'
import { compareTrackProgress, safeSample } from './laps.ts'
import { checkmateLocation, checkmateSupport } from './checkmate-race.ts'
import type { LapProgress } from './laps.ts'
import { insideDeskView } from '../src/desk-drop-camera.ts'
import { circuit, soloSurface } from '../src/desk-drop-solo-physics.ts'
import type { LabCar } from '../src/desk-drop-lab-physics.ts'
import { advanceDeskLead, deskRouteDistance } from './desk-drop-progress.ts'
import type { DeskLeadProgress } from './desk-drop-progress.ts'

export interface EliminationState extends SharedCamera {
  outsideTicks: number[]
  deskProgress?: DeskLeadProgress[]
}

type Driver = PlayerState & LapProgress & { routeBranch?: boolean }

const graceTicks = Math.round(eliminationGrace / fixedStep)
const follow = 1 - Math.exp(-fixedStep / 0.15)

export function stepElimination(camera: EliminationState, drivers: Driver[], course = courses[defaultCourse], anchor?:Point) {
  if (drivers.length < 2) return
  const desk = course === circuit
  const games = course.id === 'games'
  const spatial = desk || games
  const positions = new Map(drivers.map(driver => [driver.slot,games
    ? checkmateLocation(driver.car.x,driver.car.y,!!driver.routeBranch)
    : course.open ? course.locate(driver.car.x,driver.car.y) : undefined]))
  const far = (driver:Driver) => {
    const location = positions.get(driver.slot)
    if (!location) return false
    return isPastRoad(course,location,76)
  }
  const hasFallen = (driver:Driver) => spatial ? (driver.car as LabCar).phase === 'crashed' :
    course.id === 'desk' && deskCrashed(driver.car)
  const ranking = desk ? updateDeskProgress(camera, drivers, far) : undefined
  const bypassed = (driver: Driver) => {
    if (!games) return ranking?.[driver.slot].bypassed === true
    const location=positions.get(driver.slot)
    if (!location || driver.routeBranch || safeSample(course,driver.nextGate,location.sample)) return false
    const gate=course.pose(course.gateSamples[driver.nextGate] ?? course.finishSample)
    return (driver.car.x-gate.x)*Math.cos(gate.heading)+(driver.car.y-gate.y)*Math.sin(gate.heading)>100
  }
  const checkmateProgress = (driver: Driver) => {
    const sample = positions.get(driver.slot)?.sample ?? 0
    return driver.nextGate === 0 && sample > course.points.length - 25 ? sample - course.points.length : sample
  }
  const ranked = [...drivers].sort((a, b) =>
    (ranking ? ranking[b.slot].distance - ranking[a.slot].distance : games
      ? b.laps-a.laps || b.nextGate-a.nextGate || checkmateProgress(b)-checkmateProgress(a)
      : compareTrackProgress(a, b, course)) || a.slot - b.slot)
  const remaining = ranked.filter(driver=>!hasFallen(driver))
  const eligible = remaining.length ? remaining : ranked
  const allBypassed = spatial && eligible.every(bypassed)
  const leader = eligible.find(driver => !driver.inPortal && !far(driver) && !bypassed(driver) &&
    (!spatial || (driver.car as LabCar).phase !== 'fall')) ??
    (spatial ? eligible.filter(driver => (driver.car as LabCar).phase !== 'fall' && !bypassed(driver)).reduce<Driver | undefined>(
      (best, driver) => !best || positions.get(driver.slot)!.distance < positions.get(best.slot)!.distance ? driver : best, undefined) : undefined) ??
    eligible.find(driver => driver.inPortal) ??
    (allBypassed ? eligible[0] : undefined) ??
    eligible.reduce((best,driver)=>(positions.get(driver.slot)?.distance ?? 0) < (positions.get(best.slot)?.distance ?? 0) ? driver : best)
  const followers = ranked.filter(driver=>driver !== leader)
  const target = spatial ? leader.car : anchor ?? projectedPosition(course,leader.car.x,leader.car.y,leader.car.z)
  if (!allBypassed) {
    camera.x += (target.x - camera.x) * follow
    camera.y += (target.y - camera.y) * follow
  }
  if (spatial && !allBypassed) {
    const height = camera.z ?? leader.car.z ?? 0
    const support = games ? checkmateSupport(leader.car.x,leader.car.y,leader.car.z ?? 0) : soloSurface(leader.car.x, leader.car.y)?.height
    camera.z = height + ((support ?? height) - height) * follow
  }
  camera.outsideTicks[leader.slot] = 0

  const recoveries: Recovery[] = []
  const losers: number[] = []
  // On a simultaneous expiry, the lowest-ranked car goes out first.
  for (const driver of followers.reverse()) {
    const { slot,car,inPortal } = driver
    if (hasFallen(driver)) { losers.push(slot); continue }
    if (inPortal) { camera.outsideTicks[slot]=0; continue }
    const pos = spatial ? undefined : projectedPosition(course,car.x,car.y,car.z)
    const offset = pos && groundPoint(pos.x - camera.x, pos.y - camera.y)
    const outside = !allBypassed && (far(driver) || bypassed(driver) || (offset ? Math.abs(offset.x) > sharedView.width / 2 ||
      Math.abs(offset.y * groundScale) > sharedView.height / 2 :
      !insideDeskView({ ...camera, z: camera.z ?? 0 }, { ...car, z: car.z ?? 0 })))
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
