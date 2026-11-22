import { createCar, stepCar } from './driving.ts'
import type { CarState, Controls } from './driving.ts'

export const roomPath = '/rally-room'
export const roomCodePattern = /^[a-f0-9]{16}$/

export interface InputTick {
  sequence: number
  controls: Controls
  reset: boolean
}

export interface PlayerState {
  slot: number
  car: CarState
  acknowledged: number
}

export interface RoomSnapshot {
  players: PlayerState[]
}

export function spawnForSlot(slot: number): CarState {
  const car = createCar()
  car.y += slot * 30
  return car
}

export function applyInput(car: CarState, slot: number, input: InputTick) {
  if (input.reset) Object.assign(car, spawnForSlot(slot))
  else stepCar(car, input.controls)
}
