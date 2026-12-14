import { collideDeskProps, deskSurface, stepDeskHeight } from './desk-drop.ts'
import { courses, defaultCourse, nearestRoad, outerWallDistance, wallDistance } from './courses.ts'
import type { Course } from './courses.ts'

export interface Controls {
  left: boolean
  right: boolean
  gas: boolean
  brake: boolean
  steering?: number
  pedal?: number
}
export type DigitalControl = Exclude<keyof Controls, 'steering' | 'pedal'>

export interface CarState {
  x: number
  y: number
  heading: number
  vx: number
  vy: number
  z?: number
  vz?: number
}

export const fixedStep = 1 / 120
const bodyRadius = 19
const maxRoadSpeed = 435

export function createCar(course = courses[defaultCourse]): CarState {
  const car: CarState = { ...course.start, vx: 0, vy: 0 }
  if (course.id === 'desk') car.z=deskSurface(car.x,car.y)?.height
  return car
}

export function stepCar(car: CarState, controls: Controls, course = courses[defaultCourse], grip = 1) {
  const dt = fixedStep
  const desk = course.id === 'desk'
  const surface = desk ? deskSurface(car.x,car.y) : undefined
  if (desk && (!surface || Math.abs((car.z ?? surface.height)-surface.height)>=2)) {
    car.x+=car.vx*dt
    car.y+=car.vy*dt
    stepDeskHeight(car,surface,dt)
    return
  }
  const spill = course.spill
  const wet = spill && Math.hypot(car.x-spill.x,car.y-spill.y) < spill.radius
  if (wet) { car.vx *= .94; car.vy *= .94 }
  const cos = Math.cos(car.heading)
  const sin = Math.sin(car.heading)
  let forward = car.vx * cos + car.vy * sin
  let sideways = -car.vx * sin + car.vy * cos

  const pedal = controls.pedal ?? 1
  if (controls.brake) {
    if (forward > 0 || controls.gas) {
      forward = Math.max(0, forward - 780 * pedal * dt)
    } else {
      forward = Math.max(-95, forward - 230 * pedal * dt)
    }
  } else if (controls.gas) {
    forward += 410 * pedal * dt
  }
  forward *= Math.exp(-(controls.gas ? 1.3 - .62 * pedal : 1.3) * dt)
  if (forward > maxRoadSpeed) {
    forward = maxRoadSpeed + (forward - maxRoadSpeed) * Math.exp(-8 * dt)
  }
  sideways *= Math.exp(-7.5 * grip * dt)

  const steering = controls.steering ?? (Number(controls.right) - Number(controls.left))
  const steeringRate = 3.15 * (1 + .25 * steering ** 4)
  const turn = steering * grip * steeringRate * Math.sign(forward) * Math.min(1, Math.abs(forward) / 115) * dt
  car.heading += turn
  sideways -= forward * turn * 0.8
  const fx = Math.cos(car.heading)
  const fy = Math.sin(car.heading)
  car.vx = fx * forward - fy * sideways
  car.vy = fy * forward + fx * sideways
  car.x += car.vx * dt
  car.y += car.vy * dt

  containCar(car, course)
  if (desk) stepDeskHeight(car,surface,dt)
}

export function containCar(car: CarState, course: Course = courses[defaultCourse]) {
  if (course.id === 'desk') {
    collideDeskProps(car)
    return
  }
  if (course.open) {
    const solid = course.solid
    if (!solid) return
    const dx = car.x-solid.x, dy = car.y-solid.y
    const distance = Math.hypot(dx,dy)
    const boundary = solid.radius + bodyRadius
    if (distance >= boundary) return
    const nx = distance ? dx/distance : 1, ny = distance ? dy/distance : 0
    car.x = solid.x + nx*boundary
    car.y = solid.y + ny*boundary
    const impact = Math.min(0,car.vx*nx+car.vy*ny)
    car.vx -= 1.2*impact*nx
    car.vy -= 1.2*impact*ny
    return
  }
  const edge = nearestRoad(car.x, car.y)
  const wall = edge.outside ? outerWallDistance(edge.sample) : wallDistance
  const maxDistance = wall - bodyRadius
  if (edge.distance > maxDistance) {
    const nx = edge.offsetX / edge.distance
    const ny = edge.offsetY / edge.distance
    const correction = edge.distance - maxDistance
    car.x -= nx * correction
    car.y -= ny * correction
    const outward = Math.max(0, car.vx * nx + car.vy * ny)
    car.vx = (car.vx - outward * nx) * 0.97 - 0.18 * outward * nx
    car.vy = (car.vy - outward * ny) * 0.97 - 0.18 * outward * ny
  }
}
