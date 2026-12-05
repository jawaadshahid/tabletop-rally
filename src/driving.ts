import { nearestRoad, outerWallDistance, roadHalfWidth, wallDistance } from './track.ts'

export interface Controls {
  left: boolean
  right: boolean
  gas: boolean
  brake: boolean
}

export interface CarState {
  x: number
  y: number
  heading: number
  vx: number
  vy: number
}

export const fixedStep = 1 / 120
const bodyRadius = 19
const maxRoadSpeed = 435

export function createCar(): CarState {
  return { x: 690, y: 285, heading: 0, vx: 0, vy: 0 }
}

export function stepCar(car: CarState, controls: Controls, openRunoff = false) {
  const dt = fixedStep
  const { distance } = nearestRoad(car.x, car.y)
  const offRoad = distance > roadHalfWidth - 5
  const cos = Math.cos(car.heading)
  const sin = Math.sin(car.heading)
  let forward = car.vx * cos + car.vy * sin
  let sideways = -car.vx * sin + car.vy * cos

  if (controls.brake) {
    if (forward > 0 || controls.gas) {
      forward = Math.max(0, forward - 780 * dt)
    } else {
      forward = Math.max(-95, forward - 230 * dt)
    }
  } else if (controls.gas) {
    forward += (offRoad ? 240 : 410) * dt
  }
  forward *= Math.exp(-(offRoad ? 3.6 : controls.gas ? 0.68 : 1.3) * dt)
  const limit = offRoad ? 106 : maxRoadSpeed
  forward = Math.min(forward, limit + Math.max(0, forward - limit) * Math.exp(-8 * dt))
  sideways *= Math.exp(-(offRoad ? 4 : 7.5) * dt)

  const steering = Number(controls.right) - Number(controls.left)
  const turn = steering * 3.15 * Math.sign(forward) * Math.min(1, Math.abs(forward) / 115) * dt
  car.heading += turn
  sideways -= forward * turn * 0.8
  const fx = Math.cos(car.heading)
  const fy = Math.sin(car.heading)
  car.vx = fx * forward - fy * sideways
  car.vy = fy * forward + fx * sideways
  car.x += car.vx * dt
  car.y += car.vy * dt

  containCar(car, openRunoff)
}

export function containCar(car: CarState, openRunoff = false) {
  const edge = nearestRoad(car.x, car.y)
  const wall = openRunoff && edge.outside ? outerWallDistance(edge.sample) : wallDistance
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
