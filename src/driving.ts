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
export const roadHalfWidth = 91
const maxRoadSpeed = 435

export function stepCar(car: CarState, controls: Controls) {
  const dt = fixedStep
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
  sideways *= Math.exp(-7.5 * dt)

  const steering = controls.steering ?? (Number(controls.right) - Number(controls.left))
  const steeringRate = 3.15 * (1 + .25 * steering ** 4)
  const turn = steering * steeringRate * Math.sign(forward) * Math.min(1, Math.abs(forward) / 115) * dt
  car.heading += turn
  sideways -= forward * turn * 0.8
  const fx = Math.cos(car.heading)
  const fy = Math.sin(car.heading)
  car.vx = fx * forward - fy * sideways
  car.vy = fy * forward + fx * sideways
  car.x += car.vx * dt
  car.y += car.vy * dt
}
