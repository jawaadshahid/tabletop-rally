import { groundPoint, groundScale } from '../src/isometric.ts'
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace, sharedView } from '../src/room-protocol.ts'
import type { PlayerState, SharedCamera } from '../src/room-protocol.ts'
import { compareTrackProgress } from './laps.ts'
import type { LapProgress } from './laps.ts'

export interface EliminationState extends SharedCamera {
  outsideTicks: number
}

type Driver = PlayerState & LapProgress

const graceTicks = Math.round(eliminationGrace / fixedStep)
const follow = 1 - Math.exp(-fixedStep / 0.15)

export function stepElimination(camera: EliminationState, a: Driver, b: Driver) {
  const rank = compareTrackProgress(a, b)
  const [leader, follower] = (rank || a.slot - b.slot) <= 0 ? [a, b] : [b, a]
  camera.x += (leader.car.x - camera.x) * follow
  camera.y += (leader.car.y - camera.y) * follow

  const offset = groundPoint(follower.car.x - camera.x, follower.car.y - camera.y)
  const outside = Math.abs(offset.x) > sharedView.width / 2 ||
    Math.abs(offset.y * groundScale) > sharedView.height / 2
  if (!outside) {
    camera.outsideSlot = undefined
    camera.secondsLeft = undefined
    camera.outsideTicks = 0
    return
  }
  if (camera.outsideSlot !== follower.slot) camera.outsideTicks = 0
  camera.outsideSlot = follower.slot
  camera.outsideTicks++
  camera.secondsLeft = Math.max(0, (graceTicks - camera.outsideTicks) * fixedStep)
  if (camera.outsideTicks >= graceTicks) return [leader.slot, follower.slot]
}
