import { createCar } from './driving.ts'
import type { CarState, Controls } from './driving.ts'

export const roomPath = '/rally-room'
export const roomCodePattern = /^[a-f0-9]{16}$/

export const driverNameLimit = 24

export function parseDriverName(value: unknown) {
  if (typeof value !== 'string') return
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  if (name && name.length <= driverNameLimit) return name
}

export type RaceMode = 'laps' | 'elimination'
export interface RaceSetup {
  mode: RaceMode
  revision: number
  ready: number[]
}

export type RaceSetupCommand =
  | { action: 'mode'; mode: RaceMode }
  | { action: 'ready'; ready: boolean }
  | { action: 'start' }

export const sharedView = { width: 1120, height: 630 }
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
  setup: RaceSetup
  camera?: SharedCamera
  phase: RacePhase
  countdown: number
  order: number[]
  interrupted: boolean
}

export interface DriveInput {
  round: number
  controls: Controls
  steeringProbe?: number
}

export const idleControls: Controls = { left: false, right: false, gas: false, brake: false }

export interface PlayerState {
  slot: number
  name?: string
  car: CarState
  laps: number
  appliedSteeringProbe?: number
}

export interface RoomSnapshot {
  time: number
  round: number
  players: PlayerState[]
  race: RaceState
}

export function spawnForSlot(slot: number): CarState {
  const car = createCar()
  car.y += slot * 30
  return car
}

