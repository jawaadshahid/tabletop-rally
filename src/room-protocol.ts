import type { SteeringTiming } from './steering-timing.ts'
import { defaultCourse, isCourseId } from './courses.ts'
import type { CourseId } from './courses.ts'
import type { SharedView } from './track-camera.ts'
import type { CarState, Controls } from './driving.ts'
import type { BathroomMotion } from './bathroom/bathroom-motion.ts'
import type { BeachMotion } from './beach/beach-motion.ts'
import type { GarageCar } from './garage/garage-physics.ts'
import type { GardenMotion } from './garden/garden-motion.ts'
import type { KitchenMotion } from './kitchen/kitchen-motion.ts'
import type { LivingMotion } from './living/living-motion.ts'
import type { SupermarketMotion } from './supermarket/supermarket-motion.ts'
import type { NurseryMotion } from './nursery/nursery-motion.ts'
import type { BedroomMotion } from './bedroom/bedroom-motion.ts'
import type { OfficeMotion } from './office/office-motion.ts'

export const roomPath = '/rally-room'
export const roomCodePattern = /^[a-f0-9]{16}$/

export const driverNameLimit = 24

export function parseDriverName(value: unknown) {
  if (typeof value !== 'string') return
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  if (name && name.length <= driverNameLimit) return name
}

export type RaceMode = 'laps' | 'elimination' | 'battle'
export interface RaceSetup {
  mode: RaceMode
  track?: CourseId
  revision: number
  returnedBy?: number
  ready: number[]
  /** Overrides for currently occupied driver slots; missing slots use the default. */
  startingLivesBySlot?: Partial<Record<number, number>>
  /** Power-ups on the road in the race. The host can switch them off. */
  powerUps?: boolean
  /** How many computer drivers are in the room. The host sets it in the lobby. */
  computers?: number
}

export type RaceSetupCommand =
  | { action: 'mode'; mode: RaceMode }
  | { action: 'track'; track: CourseId }
  | { action: 'lives'; driverSlot: number; lives: number }
  | { action: 'powerUps'; on: boolean }
  | { action: 'computers'; count: number }
  | { action: 'ready'; ready: boolean }
  | { action: 'start' | 'rematch' | 'lobby' }

export const eliminationGrace = 1
export const startingLives = 3
export const maxStartingLives = 10

export function startingLivesFor(setup: RaceSetup, slot: number) {
  return setup.startingLivesBySlot?.[slot] ?? startingLives
}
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
  boundary?: SharedView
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
  model?: number
  name?: string
  reconnecting?: boolean
  /** Is this a computer driver? */
  computer?: boolean
  car: CarState
  laps: number
  appliedSteeringProbe?: number
  desk?: DeskCarMotion
}

export type DeskCarMotion = Pick<GarageCar, 'pitch' | 'roll' | 'phase' | 'slide'> & { recovery: number; missed?: string }
export type RoundVictory = {
  car: CarState
  camera: Pick<SharedCamera, 'x' | 'y' | 'z'>
  desk?: Pick<DeskCarMotion, 'pitch' | 'roll' | 'phase'>
}
export type DeskPropChange = [id: number] | [id: number, x: number, y: number, height: number, heading?: number]
type WireDeskCar = [slot: number, pitch: number, roll: number, phase: GarageCar['phase'], recovery: number, missed?: string | null, slide?: number]

export type GarageMotion = {
  blade: number
  bladeSpeed?: number
  hits?: [slot: number, material: import('./garage/impacts.ts').MaterialName, speed: number][]
  water: { clock: number; fired: number; pressed: boolean }
  gym: number
  flips?: Record<number, [towards: number, angle: number]>
  fade: number[]
  lift: number[]
  /** Only in a race with power-ups: power-ups.ts. */
  pick?: import('./power-ups.ts').PowerUpMotion
  /** Only on Home Office. */
  office?: OfficeMotion
  /** Only in the Games Room: games-motion.ts says what they are. */
  games?: number[]
  /** Only in the campaign, which never sends them: the air hockey puck, and the pool table. */
  puck?: number[]
  /** The same: the Garage's robot vacuum when it has gone rogue. */
  rogue?: import('./garage/gym.ts').RogueRobot
  /** And how much faster than usual its treadmill runs, units/s. */
  belt?: number
  /** And that the Kitchen's toaster is not there, for the events without its shortcut. */
  noToaster?: boolean
  pool?: number[]
  /** Only in the Bathroom. */
  bathroom?: BathroomMotion
  /** Only in the Garden. */
  garden?: GardenMotion
  /** Only on the Beach. */
  beach?: BeachMotion
  /** Only in the Kitchen. */
  kitchen?: KitchenMotion
  /** Only in the Nursery. */
  nursery?: NurseryMotion
  /** Only in the Living Room. */
  living?: LivingMotion
  /** Only in the Supermarket. */
  supermarket?: SupermarketMotion
  /** Only in the Bedroom. */
  bedroom?: BedroomMotion
  /** What each driver who has just been put back had skipped. */
  skipped?: Record<number, string>
}

/** Told to a driver who cut past a gate and has just been put back. */
export const skippedWords = (what: string) => what === 'leap' ? 'Your jump can’t skip part of the track, so you’re back on the road before it.' : 'You skipped ' + what + ', so you’re back where you left the road.'

/** Told to a driver whom the Beach's jellyfish has hold of: src/beach/beach-motion.ts keeps a bit for each driver's place. */
export const heldWords = 'Grabbed! Boost to break free.'
/** ...and to one who carries something that would do it as well. */
export const heldArmedWords = 'Grabbed! Boost or use your power-up.'
export const heldInRoom = (garage: GarageMotion | undefined, slot: number) => !!((garage?.beach?.[10] ?? 0) >> slot & 1)

export interface RoomSnapshot {
  battleAvailable?: boolean
  battle?: import('./arena.ts').BattleView
  time: number
  idle?: boolean
  round: number
  players: PlayerState[]
  race: RaceState
  garage?: GarageMotion
  deskProps?: DeskPropChange[]
}

type WirePlayer = [slot: number, name: string | null, laps: number, x: number, y: number,
  heading: number, vx: number, vy: number, probe?: number | null, z?: number, charge?: number | null, model?: number]

type WireCamera = [x: number, y: number, outsideSlot?: number | null, secondsLeft?: number | null, recoveries?: Recovery[]]

export interface WireSnapshot {
  battleAvailable?: boolean
  battle?: import('./arena.ts').BattleView
  timings?: Record<number, SteeringTiming>
  roundVictory?: RoundVictory
  track?: CourseId
  lobbyReturn?: number
  startingLivesBySlot?: RaceSetup['startingLivesBySlot']
  /** Present, and true, while the host has power-ups on. */
  powerUps?: true
  computers?: number
  /** The places computer drivers have. */
  ai?: number[]
  reconnecting?: number[]
  outOfRound?: number[]
  garage?: GarageMotion
  deskProps?: DeskPropChange[]
  deskCars?: WireDeskCar[]
  deskCameraHeight?: number
  eliminationBoundary?: SharedView
  s: [time: number, round: number, idle: boolean, players: WirePlayer[],
    mode: RaceMode, setupMode: RaceMode, revision: number, ready: number[],
    phase: RacePhase, countdown: number, order: number[], interrupted: boolean, camera?: WireCamera, lives?: number[], roundWinner?: number]
}

export function encodeSnapshot({ battleAvailable, battle, time, round, idle, players, race, deskProps, garage }: RoomSnapshot): WireSnapshot {
  const drivers: WirePlayer[] = players.map(({ slot, model, name, laps, car, appliedSteeringProbe }) => {
    const row: WirePlayer = [slot, name ?? null, laps, car.x, car.y, car.heading, car.vx, car.vy]
    // The arena uses a separate canvas. Subpixel positions and milliradian angles suffice at its scale.
    if (battle) {
      row[3] = Math.round(car.x * 10) / 10
      row[4] = Math.round(car.y * 10) / 10
      row[5] = Math.round(car.heading * 1000) / 1000
      row[6] = Math.round(car.vx)
      row[7] = Math.round(car.vy)
    }
    if (car.z !== undefined) row.push(appliedSteeringProbe ?? null,battle ? Math.round(car.z) : car.z)
    else if (appliedSteeringProbe !== undefined) row.push(appliedSteeringProbe)
    if (car.charge !== undefined && car.charge < 1) row[10] = Math.round(car.charge * 100)
    if (model) row[11] = model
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
  const ai = players.filter(player => player.computer).map(player => player.slot)
  const deskCars = deskProps && players.flatMap(({ slot, desk }): WireDeskCar[] => {
    if (!desk) return []
    const row: WireDeskCar = [slot, desk.pitch, desk.roll, desk.phase, desk.recovery]
    if (desk.missed || desk.slide) row.push(desk.missed ?? null)
    if (desk.slide) row.push(Math.round(desk.slide * 100))
    return [row]
  })
  if (!camera && race.lives && mode === 'battle') s[13] = race.lives
  return { s, ...(battleAvailable && { battleAvailable }), ...(battle && { battle }), ...(setup.track && setup.track !== defaultCourse && { track: setup.track }),
    ...(race.roundVictory && { roundVictory: race.roundVictory }),
    ...(garage && { garage }), ...(deskProps && { deskProps, deskCars }),
    ...(camera?.z !== undefined && { deskCameraHeight: camera.z }),
    ...(camera?.boundary && { eliminationBoundary: camera.boundary }),
    ...(setup.returnedBy !== undefined && { lobbyReturn: setup.returnedBy }),
    ...(setup.startingLivesBySlot && { startingLivesBySlot: setup.startingLivesBySlot }),
    ...(setup.powerUps && { powerUps: true as const }),
    ...(setup.computers && { computers: setup.computers }),
    ...(ai.length && { ai }),
    ...(reconnecting.length && { reconnecting }),
    ...(race.outOfRound?.length && { outOfRound: race.outOfRound }) }
}

export function decodeSnapshot({ battleAvailable, battle, s, lobbyReturn, startingLivesBySlot, powerUps, computers, ai, reconnecting, outOfRound, track, garage, deskProps, deskCars, deskCameraHeight, eliminationBoundary, roundVictory }: WireSnapshot): RoomSnapshot {
  const [time, round, idle, drivers, mode, setupMode, revision, ready, phase, countdown, order, interrupted, view, lives, roundWinner] = s
  return {
    time, round, idle, ...(battleAvailable && { battleAvailable }), ...(battle && { battle }), ...(garage && { garage }), ...(deskProps && { deskProps }),
    players: drivers.map(([slot, name, laps, x, y, heading, vx, vy, appliedSteeringProbe, z, charge, model]) =>
      {
        const motion = deskCars?.find(row => row[0] === slot)
        const desk = motion && { pitch: motion[1], roll: motion[2], phase: motion[3], recovery: motion[4],
          ...(motion[5] && { missed: motion[5] }), ...(motion[6] && { slide: motion[6] / 100 }) }
        return { slot, ...(model && { model }), name: name ?? undefined, ...(reconnecting?.includes(slot) && { reconnecting: true }), ...(ai?.includes(slot) && { computer: true }),
          laps, car: { x, y, heading, vx, vy, ...(z != null && {z}), ...(charge != null && { charge: charge / 100 }) },
          appliedSteeringProbe: appliedSteeringProbe ?? undefined, ...(desk && { desk }) }
      }),
    race: {
      mode, setup: { mode: setupMode, revision, ready, ...(isCourseId(track) && { track }), ...(lobbyReturn !== undefined && { returnedBy: lobbyReturn }), ...(startingLivesBySlot && { startingLivesBySlot }), ...(powerUps && { powerUps }), ...(computers && { computers }) }, phase, countdown, order, interrupted,
      ...(lives && { lives }),
      ...(roundWinner !== undefined && { roundWinner }),
      ...(roundVictory && { roundVictory }),
      ...(outOfRound && { outOfRound }),
      camera: !view ? undefined : { x: view[0], y: view[1], ...(deskCameraHeight !== undefined && { z: deskCameraHeight }), outsideSlot: view[2] ?? undefined,
        secondsLeft: view[3] ?? undefined, ...(view[4] && { recoveries: view[4] }),
        ...(eliminationBoundary && { boundary: eliminationBoundary }) },
    },
  }
}

/** What a driver is told when a power-up does something to them. */
export const powerUpWords: Record<import('./power-ups.ts').PowerUpEvent, string> = {
  battery: 'Boost battery · Hold boost: faster, for twice as long',
  catch: 'Safety catch · Saves your next fall',
  slick: 'Oil slick · Press Oil to pour it behind you',
  jets: 'Jet pack · Press Jump to leap over what’s ahead',
  horn: 'Air horn · Press Horn to spin out cars close by',
  oiled: 'Oil! Spinning out',
  honked: 'Air horn! Spinning out',
  saved: 'Safety catch · Back on the road',
}
