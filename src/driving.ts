export interface Controls {
  left: boolean
  right: boolean
  gas: boolean
  brake: boolean
  steering?: number
  pedal?: number
  boost?: boolean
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
  charge?: number
  slide?: number
}

export const fixedStep = 1 / 120
export const roadHalfWidth = 91
const maxRoadSpeed = 435

const ramp = (value: number) => Math.min(1, Math.max(0, value))

export function stepCar(car: CarState, controls: Controls) {
  const dt = fixedStep
  const cos = Math.cos(car.heading)
  const sin = Math.sin(car.heading)
  let forward = car.vx * cos + car.vy * sin
  let sideways = -car.vx * sin + car.vy * cos

  const steering = controls.steering ?? (Number(controls.right) - Number(controls.left))
  const charge = car.charge ?? 1
  const boosting = controls.boost && !controls.brake && charge > 0
  const gas = controls.gas || controls.boost
  const pedal = controls.pedal ?? 1
  // Ease out the rear tyres under power at high speed and high steering lock.
  const drift = gas && !controls.brake
    ? ramp((forward - 265) / 120) * ramp((Math.abs(steering) - .48) / .42) * pedal : 0
  // Reward actual slip opposite the turn, never a stationary wheel or a boost.
  const slide = drift * ramp((-sideways * Math.sign(steering) - 40) / 70)
  if (slide || car.slide) car.slide = slide
  if (boosting) car.charge = Math.max(0, charge - dt / 3)
  else if (!controls.boost && charge < 1) car.charge = Math.min(1, charge + dt * (.04 + .24 * slide))

  if (controls.brake) {
    if (forward > 0 || gas) {
      forward = Math.max(0, forward - 780 * pedal * dt)
    } else {
      forward = Math.max(-95, forward - 230 * pedal * dt)
    }
  } else if (gas) {
    forward += (boosting ? 625 : 410) * pedal * dt
  }
  forward *= Math.exp(-(gas ? 1.3 - .62 * pedal : 1.3) * dt)
  const limit = boosting ? 540 : maxRoadSpeed
  if (forward > limit) {
    forward = limit + (forward - limit) * Math.exp(-8 * dt)
  }
  sideways *= Math.exp(-(7.5 - 4.1 * drift) * dt)

  const steeringRate = 3.15 * (1 + .25 * steering ** 4)
  const turn = steering * steeringRate * Math.sign(forward) * Math.min(1, Math.abs(forward) / 115) * dt
  car.heading += turn
  sideways -= forward * turn * (.8 + .25 * drift)
  // Lateral slip should not turn a sustained drift into a free speed boost.
  if (drift > 0) {
    const speed = Math.hypot(forward, sideways)
    const excess = Math.max(0, speed - limit - 15)
    const scale = 1 - excess / speed * (1 - Math.exp(-(8 + 16 * drift) * dt))
    forward *= scale
    sideways *= scale
  }
  const fx = Math.cos(car.heading)
  const fy = Math.sin(car.heading)
  car.vx = fx * forward - fy * sideways
  car.vy = fy * forward + fx * sideways
  car.x += car.vx * dt
  car.y += car.vy * dt
}
