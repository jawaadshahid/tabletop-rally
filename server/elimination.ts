import { deskCrashed } from '../src/desk-drop.ts'
import { courses, defaultCourse, isPastRoad, projectedPosition } from '../src/courses.ts'
import type { Point } from '../src/courses.ts'
import { groundPoint, groundScale } from '../src/isometric.ts'
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace, sharedView } from '../src/room-protocol.ts'
import type { PlayerState, Recovery, SharedCamera } from '../src/room-protocol.ts'
import { compareTrackProgress } from './laps.ts'
import type { LapProgress } from './laps.ts'

export interface EliminationState extends SharedCamera {
  outsideTicks: number[]
}

type Driver = PlayerState & LapProgress

const graceTicks = Math.round(eliminationGrace / fixedStep)
const follow = 1 - Math.exp(-fixedStep / 0.15)

export function stepElimination(camera: EliminationState, drivers: Driver[], course = courses[defaultCourse], anchor?:Point) {
  const ranked = [...drivers].sort((a, b) => compareTrackProgress(a, b, course) || a.slot - b.slot)
  const positions = new Map(ranked.map(driver => [driver.slot,course.open ? course.locate(driver.car.x,driver.car.y) : undefined]))
  const far = (driver:Driver) => {
    const location = positions.get(driver.slot)
    return location ? isPastRoad(course,location,76) : false
  }
  const hasFallen = (driver:Driver) => course.id === 'desk' && deskCrashed(driver.car)
  const remaining = ranked.filter(driver=>!hasFallen(driver))
  const eligible = remaining.length ? remaining : ranked
  const leader = eligible.find(driver => !driver.inPortal && !far(driver)) ??
    eligible.find(driver => driver.inPortal) ??
    eligible.reduce((best,driver)=>(positions.get(driver.slot)?.distance ?? 0) < (positions.get(best.slot)?.distance ?? 0) ? driver : best)
  const followers = ranked.filter(driver=>driver !== leader)
  const target = anchor ?? projectedPosition(course,leader.car.x,leader.car.y,leader.car.z)
  camera.x += (target.x - camera.x) * follow
  camera.y += (target.y - camera.y) * follow
  camera.outsideTicks[leader.slot] = 0

  const recoveries: Recovery[] = []
  const losers: number[] = []
  // On a simultaneous expiry, the lowest-ranked car goes out first.
  for (const driver of followers.reverse()) {
    const { slot,car,inPortal } = driver
    if (hasFallen(driver)) { losers.push(slot); continue }
    if (inPortal) { camera.outsideTicks[slot]=0; continue }
    const pos = projectedPosition(course,car.x,car.y,car.z)
    const offset = groundPoint(pos.x - camera.x, pos.y - camera.y)
    const outside = far(driver) || Math.abs(offset.x) > sharedView.width / 2 ||
      Math.abs(offset.y * groundScale) > sharedView.height / 2
    const ticks = outside ? (camera.outsideTicks[slot] ?? 0) + 1 : 0
    camera.outsideTicks[slot] = ticks
    if (ticks >= graceTicks) losers.push(slot)
    else if (ticks > 0) recoveries.push([slot, (graceTicks - ticks) * fixedStep])
  }
  camera.recoveries = recoveries
  if (losers.length) return { winner: leader, losers }
}
