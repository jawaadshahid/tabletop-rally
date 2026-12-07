import { fixedStep, stepCar } from './driving.ts'
import type { CarState, Controls } from './driving.ts'
import { courses } from './courses.ts'
import { roadHalfWidth } from './track.ts'

export const laneWidth = roadHalfWidth * 2

export const waypoints = [[-523, 91], [-375, 91], [-332, 84], [-288, 62], [-219, 17],
  [-172, 0], [-65, 0], [25, 0], [560, 0], [820, 0]] as const

export const surfaces = [
  { kind: 'ruler', x0: -65, x1: 25, y0: -59, y1: 59, height: 155, rise: 0 },
  { kind: 'ramp', x0: 380, x1: 560, y0: -89, y1: 89, height: 155, rise: 54 },
  { kind: 'oak', x0: -585, x1: -65, y0: -150, y1: 275, height: 155, rise: 0 },
  { kind: 'blue', x0: 25, x1: 560, y0: -220, y1: 220, height: 155, rise: 0 },
  { kind: 'sage', x0: 675, x1: 1125, y0: -200, y1: 240, height: 125, rise: 0 },
] as const

export const labHandling: typeof courses.workshop = { ...courses.workshop, open: true }
const gravity = 1250

export type LabCar = CarState & {
  z: number
  vz: number
  pitch: number
  roll: number
  phase: 'surface' | 'jump' | 'fall' | 'landed' | 'crashed'
  airborneFor: number
  pitchAtTakeoff: number
  tumble: number
}

export function labSurface(x: number, y: number) {
  const surface = surfaces.find(s => x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1)
  if (!surface) return
  const slope = surface.rise / (surface.x1 - surface.x0)
  return { height: surface.height + slope * (x - surface.x0), slope, kind: surface.kind }
}

export function labCar(x: number, y: number, heading = 0, speed = 0): LabCar {
  return { x, y, heading, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading),
    z: labSurface(x, y)?.height ?? 155, vz: 0, pitch: 0, roll: 0,
    phase: 'surface', airborneFor: 0, pitchAtTakeoff: 0, tumble: 1 }
}

export function stepLabCar(car: LabCar, controls: Controls) {
  if (car.phase === 'crashed') return
  const before = labSurface(car.x, car.y)
  const onGround = car.phase === 'surface' || car.phase === 'landed'
  if (onGround) stepCar(car, controls, labHandling)
  else {
    car.x += car.vx * fixedStep
    car.y += car.vy * fixedStep
  }
  const after = labSurface(car.x, car.y)
  if (onGround && after && Math.abs(car.z - after.height) < 6) {
    car.z = after.height
    car.pitch += (Math.atan(after.slope * Math.cos(car.heading)) - car.pitch) * .25
    car.roll *= .82
    return
  }
  const launch = before?.kind === 'ramp' && car.vx > 0 && car.x > surfaces[1].x1 ? car.vx * before.slope : 0
  advanceAir(car, onGround, after?.height, launch)
}

export function advanceAir(car: LabCar, leavingSurface: boolean, landingHeight: number | undefined, launch: number) {
  if (leavingSurface) {
    car.phase = launch > 0 ? 'jump' : 'fall'
    car.vz = launch
    car.pitchAtTakeoff = car.pitch
    car.airborneFor = 0
    car.tumble = Math.sign(Math.cos(car.heading) * car.vy - Math.sin(car.heading) * car.vx) || 1
  }
  car.airborneFor += fixedStep
  const nextZ = car.z + (car.vz - gravity * fixedStep / 2) * fixedStep
  car.vz -= gravity * fixedStep
  if (car.vz < 0 && landingHeight !== undefined && car.z >= landingHeight && nextZ <= landingHeight) {
    car.z = landingHeight
    car.vz = 0
    car.phase = 'landed'
    car.pitch = -.14
    return
  }
  car.z = Math.max(0, nextZ)
  if (car.phase === 'jump') {
    car.pitch = Math.max(-.38, Math.atan2(car.vz, Math.hypot(car.vx, car.vy)) * .58)
  } else {
    car.pitch = Math.max(-1.12, car.pitchAtTakeoff - car.airborneFor * 2.5)
    car.roll = car.tumble * Math.min(.95, car.airborneFor * 2.4)
  }
  if (nextZ <= 0) {
    car.phase = 'crashed'
    car.vx = 0
    car.vy = 0
  }
}
