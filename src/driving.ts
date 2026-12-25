export interface Controls {
  left: boolean
  right: boolean
  gas: boolean
  brake: boolean
  followHeading?: number
  steering?: number
  pedal?: number
  boost?: boolean
}
export type DigitalControl = Exclude<keyof Controls, 'steering' | 'pedal' | 'followHeading'>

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
  skidTime?: number
}

export const fixedStep = 1 / 120
export const roadHalfWidth = 91
export const maxRoadSpeed = 435
const driftHandoff = .26

const ramp = (value: number) => Math.min(1, Math.max(0, value))

export function clearDrift(car: CarState) {
  car.driftDirection = car.driftGrace = car.rearSlip = car.slide = car.skidTime = 0
}

function brakeDrift(car: CarState, controls: Controls, forward: number, steering: number, atSpeed: boolean) {
  const pressed = controls.brake && !car.brakeHeld
  if (controls.brake || car.brakeHeld) car.brakeHeld = controls.brake
  if (pressed && atSpeed) car.skidTime = .24
  if (car.skidTime) car.skidTime = controls.brake ? Math.max(0, car.skidTime - fixedStep) : 0
  // Accept either order of the brake and steering inputs within 100 ms.
  // The remaining grace period lets the pedal thumb travel back to gas.
  if (pressed && forward >= 265) car.driftGrace = driftHandoff
  if (car.driftGrace) car.driftGrace = Math.max(0, car.driftGrace - fixedStep)
  if (!car.driftDirection && ((car.driftGrace ?? 0) >= driftHandoff - .1 || car.skidTime) && Math.abs(steering) > .48) {
    car.driftDirection = Math.sign(steering)
  }
  if (!car.driftDirection) return 0
  const power = controls.gas || controls.boost
  const lock = steering * car.driftDirection
  if (forward <= 175 || lock <= .32 || (!power && !car.driftGrace)) {
    car.driftDirection = car.driftGrace = 0
    return 0
  }
  if (power && !controls.brake) car.driftGrace = 0
  return ramp((forward - 175) / 230) * ramp((lock - .32) / .58)
}

// Finger steering can rotate without tyre travel. Keep existing momentum in
// world space while braking for a U-turn, including any collision impulse.
function turnToFinger(car: CarState, heading: number) {
  const delta = heading - car.heading
  const error = Math.atan2(Math.sin(delta), Math.cos(delta))
  const step = 3 * Math.PI * fixedStep
  car.heading += Math.max(-step, Math.min(step, error))
  const speed = Math.hypot(car.vx, car.vy)
  if (Math.abs(error) <= step || (speed > 0 && Math.abs(error) < Math.PI / 2)) return false

  const keep = speed ? Math.max(0, 1 - 3600 * fixedStep / speed) : 0
  car.vx *= keep
  car.vy *= keep
  car.x += car.vx * fixedStep
  car.y += car.vy * fixedStep
  return true
}

export function stepCar(car: CarState, controls: Controls) {
  const { followHeading } = controls
  if (followHeading !== undefined) {
    clearDrift(car)
    car.brakeHeld = false
    if (turnToFinger(car, followHeading)) return
  }
  const dt = fixedStep
  const cos = Math.cos(car.heading)
  const sin = Math.sin(car.heading)
  let forward = car.vx * cos + car.vy * sin
  let sideways = -car.vx * sin + car.vy * cos

  const steering = followHeading !== undefined ? 0 : controls.steering ?? (Number(controls.right) - Number(controls.left))
  const charge = car.charge ?? 1
  const boosting = controls.boost && !controls.brake && charge > 0
  const gas = controls.gas || controls.boost
  const pedal = controls.pedal ?? 1
  const entrySpeed = Math.hypot(car.vx, car.vy)
  const atSpeed = forward > 0 && entrySpeed >= maxRoadSpeed
  const drift = brakeDrift(car, controls, forward, steering, atSpeed) * pedal
  // A straight wheel lock leaves rubber, but only lateral slip earns charge.
  const slide = drift * ramp((-sideways * Math.sign(steering) - 40) / 70)
  const skid = ramp((car.skidTime ?? 0) / .1) * pedal
  if (slide || skid || car.slide) car.slide = Math.max(slide, skid)
  if (boosting) car.charge = Math.max(0, charge - dt / 3)
  else if (!controls.boost && charge < 1) car.charge = Math.min(1, charge + dt * (.04 + .24 * slide))

  // Soften the initial bite on a skid, then restore normal stopping power.
  const biteTime = Math.max(drift ? car.driftGrace ?? 0 : 0, car.skidTime ?? 0)
  const softBrake = controls.brake ? ramp((biteTime - .04) / .08) : 0
  const initialBrake = drift ? 215 : 270
  const brakeForce = 780 * (1 - softBrake) + initialBrake * softBrake
  if (controls.brake) {
    if (forward > 0 || gas) {
      forward = Math.max(0, forward - brakeForce * pedal * dt)
    } else {
      forward = Math.max(-95, forward - 230 * pedal * dt)
    }
  } else if (gas) {
    forward += (boosting ? 625 : 410) * pedal * dt
  }
  // Coast gently while the pedal thumb crosses back to gas.
  const handoff = drift > 0 && !controls.brake && !gas && !!car.driftGrace
  const drag = gas || handoff ? 1.3 - .62 * pedal : 1.3
  forward *= Math.exp(-(drag + (.32 - drag) * softBrake) * dt)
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
  // Rotate the travel direction as well as the body so the slide tightens the line.
  const cornering = steering * slide * 1.1
  // Tighten the drift radius by 3% without changing lateral slip or speed.
  const radiusScale = drift > 0 ? .97 : 1
  car.heading += (turn + cornering * dt) / radiusScale
  sideways -= forward * turn * (.8 + .25 * drift)
  // Lateral slip should not turn a sustained drift into a free speed boost.
  if (drift > 0) {
    const speed = Math.hypot(forward, sideways)
    const excess = Math.max(0, speed - limit - 15)
    const capped = speed - excess * (1 - Math.exp(-(8 + 16 * drift) * dt))
    const scale = (controls.brake || handoff ? Math.min(capped, entrySpeed) : capped) / speed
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
