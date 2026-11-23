import { createCar, stepCar } from './driving.ts'
import type { CarState, Controls } from './driving.ts'

export const roomPath = '/rally-room'
export const roomCodePattern = /^[a-f0-9]{16}$/

export type RaceMode = 'laps' | 'elimination'
export const sharedView = { width: 740, height: 490 }
export const eliminationGrace = 1

export interface SharedCamera {
  x: number
  y: number
  outsideSlot?: number
  secondsLeft?: number
}

export const raceLaps = 3
export type RacePhase = 'practice' | 'countdown' | 'racing' | 'finished'

export interface RaceState {
  mode: RaceMode
  camera?: SharedCamera
  phase: RacePhase
  countdown: number
  order: number[]
  interrupted: boolean
}

export interface InputTick {
  sequence: number
  controls: Controls
  reset: boolean
}

export interface PlayerState {
  slot: number
  car: CarState
  acknowledged: number
  laps: number
}

export interface RoomSnapshot {
  rearBumpTrailingSlot?: number
  players: PlayerState[]
  race: RaceState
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
