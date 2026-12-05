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

export function stepElimination(camera: EliminationState, drivers: Driver[]) {
  const [leader, ...followers] = [...drivers].sort((a, b) => compareTrackProgress(a, b) || a.slot - b.slot)
  camera.x += (leader.car.x - camera.x) * follow
  camera.y += (leader.car.y - camera.y) * follow
  camera.outsideTicks[leader.slot] = 0

  const recoveries: Recovery[] = []
  const losers: number[] = []
  // On a simultaneous expiry, the lowest-ranked car goes out first.
  for (const { slot, car } of followers.reverse()) {
    const offset = groundPoint(car.x - camera.x, car.y - camera.y)
    const outside = Math.abs(offset.x) > sharedView.width / 2 ||
      Math.abs(offset.y * groundScale) > sharedView.height / 2
    const ticks = outside ? (camera.outsideTicks[slot] ?? 0) + 1 : 0
    camera.outsideTicks[slot] = ticks
    if (ticks >= graceTicks) losers.push(slot)
    else if (ticks > 0) recoveries.push([slot, (graceTicks - ticks) * fixedStep])
  }
  camera.recoveries = recoveries
  if (losers.length) return { winner: leader, losers }
}
