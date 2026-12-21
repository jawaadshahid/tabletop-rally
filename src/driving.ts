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
  rearSlip?: number
  brakeHeld?: boolean
  driftDirection?: number
  driftGrace?: number
}

export const fixedStep = 1 / 120
export const roadHalfWidth = 91
const maxRoadSpeed = 435

const ramp = (value: number) => Math.min(1, Math.max(0, value))

export function clearDrift(car: CarState) {
  car.driftDirection = car.driftGrace = car.rearSlip = car.slide = 0
}

function brakeDrift(car: CarState, controls: Controls, forward: number, steering: number) {
  const pressed = controls.brake && !car.brakeHeld
  if (controls.brake || car.brakeHeld) car.brakeHeld = controls.brake
  if (pressed && forward >= 265 && Math.abs(steering) > .48) {
    car.driftDirection = Math.sign(steering)
    // Allow the pedal thumb to travel from brake back to gas or boost.
    car.driftGrace = .22
  }
  if (!car.driftDirection) return 0
  const power = !controls.brake && (controls.gas || controls.boost)
  const lock = steering * car.driftDirection
  if (forward <= 175 || lock <= .32 || (!power && !car.driftGrace)) {
    car.driftDirection = car.driftGrace = 0
    return 0
  }
  car.driftGrace = power ? 0 : Math.max(0, (car.driftGrace ?? 0) - fixedStep)
  return ramp((forward - 175) / 230) * ramp((lock - .32) / .58)
}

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
  const drift = brakeDrift(car, controls, forward, steering) * pedal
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
  // The rear tyres break loose quickly and regain traction over a longer interval.
  const previous = car.rearSlip ?? 0
  const response = drift > previous ? 24 : 8
  const slip = drift + (previous - drift) * Math.exp(-response * dt)
  const rearSlip = forward > 115 && slip > .001 ? slip : 0
  if (rearSlip || previous) car.rearSlip = rearSlip
  const frontGrip = 7.5 - 2.6 * drift
  // The brake tap reduces rear traction immediately. Residual slip fades after lifting.
  const rearGrip = 7.5 - 4.6 * drift - 2 * rearSlip
  sideways *= Math.exp(-.5 * (frontGrip + rearGrip) * dt)

  const steeringRate = 3.15 * (1 + .25 * steering ** 4)
  const steerRate = steering * steeringRate * Math.sign(forward) * Math.min(1, Math.abs(forward) / 115)
  // Extra yaw comes from the grip imbalance. Steer gently towards the velocity
  // at large slip angles, leaving the driver in charge when countersteering.
  const oversteer = .35 * (frontGrip - rearGrip) * steering * slide
  const angle = Math.atan2(sideways, forward)
  const correction = ramp(Math.abs(angle) / .42 - Math.abs(steering)) * rearSlip * 1.25
  const manualCorrection = Math.max(0, Math.sign(angle) * steerRate)
  const assist = Math.sign(angle) * Math.max(0, correction - manualCorrection)
  const turn = (steerRate + oversteer + assist) * dt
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
