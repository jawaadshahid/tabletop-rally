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
  returnedBy?: number
  ready: number[]
}

export type RaceSetupCommand =
  | { action: 'mode'; mode: RaceMode }
  | { action: 'ready'; ready: boolean }
  | { action: 'start' | 'rematch' | 'lobby' }

export const sharedView = { width: 784, height: 441 }
export const eliminationGrace = 3
export const startingLives = 3
export const maxDrivers = 4
export const reconnectGraceMs = 15_000

export type Recovery = [slot: number, secondsLeft: number]

export interface SharedCamera {
  x: number
  y: number
  outsideSlot?: number
  secondsLeft?: number
  recoveries?: Recovery[]
}

export const raceLaps = 3
export type RacePhase = 'practice' | 'countdown' | 'racing' | 'finished'

export interface RaceState {
  mode: RaceMode
  setup: RaceSetup
  lives?: number[]
  roundWinner?: number
  outOfRound?: number[]
  camera?: SharedCamera
  phase: RacePhase
  countdown: number
  order: number[]
  interrupted: boolean
}

export function isDriverOut(race: Pick<RaceState, 'lives' | 'outOfRound'>, slot: number) {
  return race.lives?.[slot] === 0 || !!race.outOfRound?.includes(slot)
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
  reconnecting?: boolean
  car: CarState
  laps: number
  appliedSteeringProbe?: number
}

export interface RoomSnapshot {
  time: number
  idle?: boolean
  round: number
  players: PlayerState[]
  race: RaceState
}

export function spawnForSlot(slot: number): CarState {
  const car = createCar()
  car.x -= Math.floor(slot / 2) * 48
  car.y += (slot % 2) * 30
  return car
}


type WirePlayer = [slot: number, name: string | null, laps: number, x: number, y: number,
  heading: number, vx: number, vy: number, probe?: number]

type WireCamera = [x: number, y: number, outsideSlot?: number | null, secondsLeft?: number | null, recoveries?: Recovery[]]

export interface WireSnapshot {
  lobbyReturn?: number
  reconnecting?: number[]
  outOfRound?: number[]
  s: [time: number, round: number, idle: boolean, players: WirePlayer[],
    mode: RaceMode, setupMode: RaceMode, revision: number, ready: number[],
    phase: RacePhase, countdown: number, order: number[], interrupted: boolean, camera?: WireCamera, lives?: number[], roundWinner?: number]
}

export function encodeSnapshot({ time, round, idle, players, race }: RoomSnapshot): WireSnapshot {
  const drivers: WirePlayer[] = players.map(({ slot, name, laps, car, appliedSteeringProbe }) => {
    const row: WirePlayer = [slot, name ?? null, laps, car.x, car.y, car.heading, car.vx, car.vy]
    if (appliedSteeringProbe !== undefined) row.push(appliedSteeringProbe)
    return row
  })
  const { mode, setup, phase, countdown, order, interrupted, camera } = race
  const s: WireSnapshot['s'] = [time, round, !!idle, drivers, mode, setup.mode, setup.revision,
    setup.ready, phase, countdown, order, interrupted]
  if (camera) {
    const view: WireCamera = [camera.x, camera.y]
    if (camera.outsideSlot !== undefined || camera.secondsLeft !== undefined) {
      view.push(camera.outsideSlot ?? null, camera.secondsLeft)
    }
    if (camera.recoveries?.length) view[4] = camera.recoveries
    s.push(view)
    if (race.lives) s.push(race.lives)
    if (race.roundWinner !== undefined) s.push(race.roundWinner)
  }
  const reconnecting = players.filter(player => player.reconnecting).map(player => player.slot)
  return { s, ...(setup.returnedBy !== undefined && { lobbyReturn: setup.returnedBy }),
    ...(reconnecting.length && { reconnecting }),
    ...(race.outOfRound?.length && { outOfRound: race.outOfRound }) }
}

export function decodeSnapshot({ s, lobbyReturn, reconnecting, outOfRound }: WireSnapshot): RoomSnapshot {
  const [time, round, idle, drivers, mode, setupMode, revision, ready, phase, countdown, order, interrupted, view, lives, roundWinner] = s
  return {
    time, round, idle,
    players: drivers.map(([slot, name, laps, x, y, heading, vx, vy, appliedSteeringProbe]) =>
      ({ slot, name: name ?? undefined, ...(reconnecting?.includes(slot) && { reconnecting: true }), laps, car: { x, y, heading, vx, vy }, appliedSteeringProbe })),
    race: {
      mode, setup: { mode: setupMode, revision, ready, ...(lobbyReturn !== undefined && { returnedBy: lobbyReturn }) }, phase, countdown, order, interrupted,
      ...(lives && { lives }),
      ...(roundWinner !== undefined && { roundWinner }),
      ...(outOfRound && { outOfRound }),
      camera: view && { x: view[0], y: view[1], outsideSlot: view[2] ?? undefined,
        secondsLeft: view[3] ?? undefined, ...(view[4] && { recoveries: view[4] }) },
    },
  }
}
