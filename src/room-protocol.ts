import { defaultCourse, isCourseId } from './courses.ts'
import type { CourseId } from './courses.ts'
import type { CarState, Controls } from './driving.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'

/** The Garage Shed is a preview: its rooms open from its own page and are not among the game's courses. */
export type RoomTrack = CourseId | 'garage'
export const isRoomTrack = (value: unknown): value is RoomTrack => value === 'garage' || isCourseId(value)

export const roomPath = '/rally-room'
export const roomCodePattern = /^[a-f0-9]{16}$/

export const driverNameLimit = 24

export function parseDriverName(value: unknown) {
  if (typeof value !== 'string') return
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  if (name && name.length <= driverNameLimit) return name
}

/** A driver's pick of car in the garage. The pages know the cars; the server only passes the pick on. */
export function parseCarPick(value: unknown) {
  if (typeof value === 'string' && /^[a-z]{1,16}$/.test(value)) return value
}

export type RaceMode = 'laps' | 'elimination'
export interface RaceSetup {
  mode: RaceMode
  track?: RoomTrack
  revision: number
  returnedBy?: number
  ready: number[]
}

export type RaceSetupCommand =
  | { action: 'mode'; mode: RaceMode }
  | { action: 'track'; track: CourseId }
  | { action: 'ready'; ready: boolean }
  | { action: 'start' | 'rematch' | 'lobby' }

export const eliminationGrace = 1
export const startingLives = 3
export const maxDrivers = 4
export const reconnectGraceMs = 15_000

export type Recovery = [slot: number, secondsLeft: number]

export interface SharedCamera {
  x: number
  y: number
  z?: number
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
  roundVictory?: RoundVictory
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
  pick?: string
  reconnecting?: boolean
  car: CarState
  laps: number
  appliedSteeringProbe?: number
  desk?: DeskCarMotion
}

export type DeskCarMotion = Pick<LabCar, 'pitch' | 'roll' | 'phase' | 'slide'> & { recovery: number; missed?: string }
export type RoundVictory = {
  car: CarState
  camera: Pick<SharedCamera, 'x' | 'y' | 'z'>
  desk?: Pick<DeskCarMotion, 'pitch' | 'roll' | 'phase'>
}
export type DeskPropChange = [id: number] | [id: number, x: number, y: number, height: number, heading?: number]
/** What only the Garage Shed has: the mower blade, the pressure washer, how each car sits or fades, and what cars ran into. */
export interface GarageState {
  blade: [angle: number, speed: number]
  /** The washer's clock is null until it is first set off. */
  water: [clock: number | null, fired: number, pressed: boolean]
  cars: [slot: number, lift: number, fade: number, towards?: number, angle?: number][]
  hits?: [slot: number, name: string, speed: number][]
  /** Seconds since the race began, and those each driver took to finish it. */
  clock: number
  times: [slot: number, seconds: number][]
}
type WireDeskCar = [slot: number, pitch: number, roll: number, phase: LabCar['phase'], recovery: number, missed?: string | null, slide?: number]

export interface RoomSnapshot {
  time: number
  idle?: boolean
  round: number
  players: PlayerState[]
  race: RaceState
  deskProps?: DeskPropChange[]
  garage?: GarageState
}

type WirePlayer = [slot: number, name: string | null, laps: number, x: number, y: number,
  heading: number, vx: number, vy: number, probe?: number | null, z?: number, charge?: number]

type WireCamera = [x: number, y: number, outsideSlot?: number | null, secondsLeft?: number | null, recoveries?: Recovery[]]

export interface WireSnapshot {
  roundVictory?: RoundVictory
  track?: RoomTrack
  garage?: GarageState
  picks?: [slot: number, car: string][]
  lobbyReturn?: number
  reconnecting?: number[]
  outOfRound?: number[]
  deskProps?: DeskPropChange[]
  deskCars?: WireDeskCar[]
  deskCameraHeight?: number
  s: [time: number, round: number, idle: boolean, players: WirePlayer[],
    mode: RaceMode, setupMode: RaceMode, revision: number, ready: number[],
    phase: RacePhase, countdown: number, order: number[], interrupted: boolean, camera?: WireCamera, lives?: number[], roundWinner?: number]
}

export function encodeSnapshot({ time, round, idle, players, race, deskProps, garage }: RoomSnapshot): WireSnapshot {
  const drivers: WirePlayer[] = players.map(({ slot, name, laps, car, appliedSteeringProbe }) => {
    const row: WirePlayer = [slot, name ?? null, laps, car.x, car.y, car.heading, car.vx, car.vy]
    if (car.z !== undefined) row.push(appliedSteeringProbe ?? null,car.z)
    else if (appliedSteeringProbe !== undefined) row.push(appliedSteeringProbe)
    if (car.charge !== undefined && car.charge < 1) row[10] = Math.round(car.charge * 100)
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
  const picks = players.flatMap(({ slot, pick }): [number, string][] => pick ? [[slot, pick]] : [])
  const deskCars = deskProps && players.flatMap(({ slot, desk }): WireDeskCar[] => {
    if (!desk) return []
    const row: WireDeskCar = [slot, desk.pitch, desk.roll, desk.phase, desk.recovery]
    if (desk.missed || desk.slide) row.push(desk.missed ?? null)
    if (desk.slide) row.push(Math.round(desk.slide * 100))
    return [row]
  })
  return { s, ...(setup.track && setup.track !== defaultCourse && { track: setup.track }),
    ...(race.roundVictory && { roundVictory: race.roundVictory }),
    ...(deskProps && { deskProps, deskCars }),
    ...(garage && { garage }),
    ...(picks.length && { picks }),
    ...(camera?.z !== undefined && { deskCameraHeight: camera.z }),
    ...(setup.returnedBy !== undefined && { lobbyReturn: setup.returnedBy }),
    ...(reconnecting.length && { reconnecting }),
    ...(race.outOfRound?.length && { outOfRound: race.outOfRound }) }
}

export function decodeSnapshot({ s, lobbyReturn, reconnecting, outOfRound, track, deskProps, deskCars, deskCameraHeight, roundVictory, garage, picks }: WireSnapshot): RoomSnapshot {
  const [time, round, idle, drivers, mode, setupMode, revision, ready, phase, countdown, order, interrupted, view, lives, roundWinner] = s
  return {
    time, round, idle, ...(deskProps && { deskProps }), ...(garage && { garage }),
    players: drivers.map(([slot, name, laps, x, y, heading, vx, vy, appliedSteeringProbe, z, charge]) =>
      {
        const motion = deskCars?.find(row => row[0] === slot)
        const desk = motion && { pitch: motion[1], roll: motion[2], phase: motion[3], recovery: motion[4],
          ...(motion[5] && { missed: motion[5] }), ...(motion[6] && { slide: motion[6] / 100 }) }
        const pick = picks?.find(row => row[0] === slot)?.[1]
        return { slot, name: name ?? undefined, ...(pick && { pick }), ...(reconnecting?.includes(slot) && { reconnecting: true }),
          laps, car: { x, y, heading, vx, vy, ...(z != null && {z}), ...(charge !== undefined && { charge: charge / 100 }) },
          appliedSteeringProbe: appliedSteeringProbe ?? undefined, ...(desk && { desk }) }
      }),
    race: {
      mode, setup: { mode: setupMode, revision, ready, ...(isRoomTrack(track) && { track }), ...(lobbyReturn !== undefined && { returnedBy: lobbyReturn }) }, phase, countdown, order, interrupted,
      ...(lives && { lives }),
      ...(roundWinner !== undefined && { roundWinner }),
      ...(roundVictory && { roundVictory }),
      ...(outOfRound && { outOfRound }),
      camera: view && { x: view[0], y: view[1], ...(deskCameraHeight !== undefined && { z: deskCameraHeight }), outsideSlot: view[2] ?? undefined,
        secondsLeft: view[3] ?? undefined, ...(view[4] && { recoveries: view[4] }) },
    },
  }
}
