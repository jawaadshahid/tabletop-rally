import assert from 'node:assert/strict'
import test from 'node:test'
import { fixedStep, stepCar } from '../src/driving.ts'
const createCar = () => ({ x: 0, y: 285, vx: 0, vy: 0, heading: 0 })

const spawn = createCar()
const idle = { left: false, right: false, gas: false, brake: false }
const gas = { ...idle, gas: true }
const speed = car => Math.hypot(car.vx, car.vy)
function run(car, controls, steps) {
  for (let i = 0; i < steps; i++) stepCar(car, controls)
}

test('rest, acceleration, coasting and braking', () => {
  const car = createCar()
  run(car, idle, 120)
  assert.deepEqual(car, spawn)
  run(car, gas, 65)
  assert.ok(car.x > spawn.x + 40)
  const moving = speed(car)
  run(car, idle, 25)
  assert.ok(speed(car) > 0 && speed(car) < moving)
  run(car, { ...gas, brake: true }, 75)
  assert.equal(speed(car), 0)
})

test('steering turns in either direction while moving', () => {
  for (const direction of ['left', 'right']) {
    const car = createCar()
    run(car, gas, 30)
    run(car, { ...gas, [direction]: true }, 33)
    const sign = direction === 'right' ? 1 : -1
    assert.ok(car.heading * sign > 0.4)
    assert.ok((car.y - spawn.y) * sign > 4)
  }
})

test('full lock gets more turning power while half steering stays close to its previous rate', () => {
  for (const sign of [-1, 1]) {
    const start = { ...spawn, vx: 150 }
    const half = { ...start }
    const full = { ...start }
    const digital = { ...start }
    run(half, { ...gas, steering: sign * .5 }, 1)
    run(full, { ...gas, steering: sign }, 1)
    run(digital, { ...gas, left: sign < 0, right: sign > 0 }, 1)

    const halfRate = (half.heading - start.heading) * sign / fixedStep
    const fullRate = (full.heading - start.heading) * sign / fixedStep
    assert.ok(halfRate > 1.57 && halfRate < 1.61)
    assert.ok(fullRate > 3.9 && fullRate < 4)
    assert.equal(digital.heading, full.heading)
  }
})

test('partial pedal travel accelerates and brakes less than full travel', () => {
  const gentle = createCar()
  const full = createCar()
  run(gentle, { ...gas, pedal: .5 }, 30)
  run(full, gas, 30)
  assert.ok(speed(gentle) > 0 && speed(gentle) < speed(full))

  const gentleBrake = { ...full }
  run(gentleBrake, { ...idle, brake: true, pedal: .5 }, 6)
  run(full, { ...idle, brake: true }, 6)
  assert.ok(speed(gentleBrake) > speed(full))
})

test('a regular shoulder has the same acceleration as the road', () => {
  const road = { ...spawn, vx: 150 }
  const shoulder = { ...road, y: spawn.y - 99 }
  run(road, gas, 30)
  run(shoulder, gas, 30)
  assert.equal(speed(shoulder), speed(road))
})

test('holding the brake reverses a stopped car with a bounded speed', () => {
  const car = createCar()
  run(car, { ...idle, brake: true }, 120)
  assert.ok(car.x < spawn.x - 20)
  assert.ok(car.vx < 0 && car.vx >= -95)
})

test('boost supplies throttle, drains under load and requires release to refill', () => {
  const boosted = createCar(), normal = createCar()
  run(boosted, { ...idle, boost: true }, 150)
  run(normal, gas, 150)
  assert.ok(speed(boosted) > speed(normal) + 80)
  assert.ok(Math.abs(boosted.charge - (1 - 150 / 360)) < 1e-6)
  run(boosted, { ...gas, right: true, boost: true }, 240)
  assert.equal(boosted.charge, 0)
  run(boosted, idle, 120)
  assert.ok(Math.abs(boosted.charge - .04) < 1e-6)
  run(boosted, idle, 3200)
  assert.equal(boosted.charge, 1)
})

test('a slower full-lock entry needs a recent brake tap even if speed builds later', () => {
  const brake = { ...idle, brake: true }
  for (const boost of [false, true]) {
    const car = { ...spawn, vx: 420, charge: 1 }
    run(car, { ...gas, boost, right: true }, 90)
    assert.equal(car.slide ?? 0, 0)
    assert.equal(car.rearSlip ?? 0, 0)
  }
  const car = { ...spawn, vx: 420 }
  run(car, brake, 14)
  run(car, { ...brake, right: true }, 6)
  run(car, { ...gas, right: true }, 12)
  assert.equal(car.slide ?? 0, 0)
})

test('a brake tap allows time to move back to gas and countersteering ends the drift', () => {
  const car = { ...spawn, vx: 420 }
  const brake = { ...idle, brake: true }
  run(car, { ...brake, right: true }, 6)
  assert.ok(car.slide > .1)
  run(car, { ...idle, right: true }, 6)
  run(car, { ...gas, right: true }, 60)
  assert.ok(car.slide > .5)
  run(car, { ...gas, steering: -.8 }, 60)
  assert.equal(car.slide, 0)
})

test('a mobile brake tap and a short gap before gas preserve momentum without adding speed', () => {
  const car = { ...spawn, vx: 350 }
  run(car, { ...idle, brake: true, right: true }, 20)
  const afterBrake = speed(car)
  run(car, { ...idle, right: true }, 8)
  assert.ok(speed(car) <= afterBrake && afterBrake < 350)
  assert.ok(speed(car) > 350 * .92 && car.slide > .1)
  run(car, { ...gas, right: true }, 32)
  assert.ok(car.slide > .5)
})

test('holding the brake slows and reverses, and a late throttle cannot revive a drift', () => {
  const car = { ...spawn, vx: 420 }
  const brake = { ...idle, brake: true, left: true }
  run(car, brake, 10)
  assert.ok(car.slide > 0)
  run(car, { ...idle, left: true }, 36)
  run(car, { ...gas, left: true }, 90)
  assert.equal(car.slide, 0)
  run(car, brake, 180)
  assert.ok(car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading) < 0)
  assert.equal(car.slide, 0)
})

test('full lock without braking never initiates a drift, even under boost', () => {
  for (const sign of [-1, 1]) {
    for (const vx of [434, 435, 520]) {
      for (const lock of [.95, 1]) {
        const car = { ...spawn, vx }
        for (let i = 0; i < 120; i++) {
          stepCar(car, { ...gas, steering: sign * lock, boost: vx > 435 })
          assert.equal(car.slide ?? 0, 0)
          assert.equal(car.rearSlip ?? 0, 0)
        }
      }
    }
  }
})

test('straight wheel lock leaves skid marks without earning drift charge or changing heading', () => {
  const car = { ...spawn, vx: 445, charge: .2 }
  run(car, { ...idle, brake: true }, 12)
  assert.ok(car.slide > .5 && car.vx < 445)
  assert.equal(car.heading, 0)
  assert.ok(Math.abs(car.charge - .204) < 1e-6)
  run(car, { ...idle, brake: true }, 24)
  assert.equal(car.slide, 0)
  assert.ok(car.vx < 300)
})

test('brake and gas can overlap with either order of brake and steering', () => {
  for (const brakeFirst of [false, true]) {
    const car = { ...spawn, vx: 400 }
    run(car, { ...gas, brake: brakeFirst, right: !brakeFirst }, 6)
    run(car, { ...gas, brake: true, right: true }, 10)
    assert.ok(car.slide > .1)
    run(car, { ...gas, right: true }, 45)
    assert.ok(car.slide > .5)
  }
})

test('a short brake tap tightens the travelled line and retains entry speed', () => {
  function corner(vx, tap) {
    const car = { ...spawn, vx }
    for (let i = 0; i < 100; i++) {
      const brake = tap && i < 12
      stepCar(car, { ...idle, brake, gas: !brake, right: true })
      if (tap && i === 11) assert.ok(speed(car) > vx * .9 && speed(car) <= vx)
      if (car.vx <= 0) return { steps: i + 1, reach: car.x }
    }
    assert.fail('travel direction never reached 90 degrees')
  }
  for (const vx of [320, 400, 445]) {
    const normal = corner(vx, false), drift = corner(vx, true)
    assert.ok(drift.steps < normal.steps && drift.reach < normal.reach * .92)
  }
})

test('full-lock drift turns stay open while a brake tap still takes the inside line', () => {
  function turnWidth(tap, steering) {
    const car = { ...spawn, vx: 445 }
    for (let i = 0; i < 150; i++) {
      const brake = tap && i < 12
      stepCar(car, { ...idle, gas: !brake, brake, steering })
      if (car.vx < 0 && steering * car.vy <= 0) return Math.abs(car.y - spawn.y)
    }
    assert.fail('travel direction never reached 180 degrees')
  }
  for (const steering of [-1, 1]) {
    const normal = turnWidth(false, steering)
    const manual = turnWidth(true, steering)
    assert.ok(manual > 185 && manual < 210)
    assert.ok(manual < normal * .95)
  }
})

test('steady full-lock drift radius is 3% smaller with and without boost', () => {
  // Baseline radii measured before tightening brake drifts.
  for (const [boost, baseline] of [[false, 94.37], [true, 111.65]]) {
    const car = { ...spawn, vx: 400 }
    run(car, { ...idle, brake: true, right: true }, 12)
    const input = { ...gas, boost, right: true }
    run(car, input, 308)
    const direction = Math.atan2(car.vy, car.vx)
    stepCar(car, input)
    const turn = Math.atan2(car.vy, car.vx) - direction
    const radius = speed(car) * fixedStep / (2 * Math.abs(Math.sin(turn / 2)))
    assert.ok(Math.abs(radius / baseline - .97) < .001)
  }
})

test('fast brake-initiated corners earn extra charge and lifting restores grip', () => {
  const slip = c => Math.abs(c.vy * Math.cos(c.heading) - c.vx * Math.sin(c.heading))
  for (const sign of [-1, 1]) {
    const car = { ...spawn, vx: 420, charge: .2 }
    const gentle = { ...car }, slow = { ...car, vx: 45 }
    run(gentle, { ...idle, brake: true, steering: sign * .35 }, 1)
    run(slow, { ...idle, brake: true, steering: sign }, 1)
    run(car, { ...idle, brake: true, steering: sign }, 1)
    run(gentle, { ...gas, steering: sign * .35 }, 60)
    run(slow, { ...gas, steering: sign }, 60)
    let lateralTravel = 0
    for (let i = 0; i < 60; i++) {
      stepCar(car, { ...gas, steering: sign })
      lateralTravel += slip(car) * fixedStep
    }
    assert.ok(car.charge > .29 && gentle.charge < .221 && slow.charge < .221)
    const angle = Math.asin(slip(car) / speed(car)) * 180 / Math.PI
    assert.ok(angle > 35 && angle < 44)
    assert.ok(lateralTravel > 105 && speed(car) < 480)
    run(car, idle, 60)
    assert.ok(slip(car) < 7)
  }
})

test('powered oversteer rotates the rear out, then eases back without fighting countersteer', () => {
  for (const sign of [-1, 1]) {
    const car = { ...spawn, vx: 420 }
    run(car, { ...idle, brake: true, steering: sign }, 1)
    run(car, { ...gas, steering: sign }, 29)
    const rotation = sign * car.heading
    const slipAngle = rotation - sign * Math.atan2(car.vy, car.vx)
    assert.ok(rotation > 1.3 && rotation < 1.45)
    assert.ok(slipAngle > .65 && slipAngle < .78)
    const manual = { ...car }
    const initialSlip = car.rearSlip
    run(car, gas, 12)
    run(manual, { ...gas, steering: -sign }, 12)
    assert.ok(car.rearSlip > 0 && car.rearSlip < initialSlip)
    assert.ok(sign * car.heading < rotation && sign * car.heading > rotation - .12)
    assert.ok(sign * manual.heading < sign * car.heading)
    run(car, gas, 108)
    assert.equal(car.rearSlip, 0)
    const settled = car.heading
    run(car, gas, 30)
    assert.equal(car.heading, settled)
  }
})

test('sustained boosted oversteer stays controllable at full lock', () => {
  const car = { ...spawn, vx: 420 }
  stepCar(car, { ...idle, steering: 1, brake: true })
  for (let i = 0; i < 300; i++) {
    stepCar(car, { ...gas, steering: 1, boost: true })
    const forward = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
    assert.ok(forward > speed(car) * .62)
    assert.ok(speed(car) < 600)
  }
})

test('recovering on either track preserves the remaining charge', async () => {
  const { soloSession } = await import('../src/desk-drop-solo-physics.ts')
  const { gamesSession } = await import('../src/games/games-course.ts')
  const games = gamesSession()
  for (const driver of [soloSession(), { car: games.state.car, recover: games.recover }]) {
    driver.car.charge = .27
    driver.recover()
    assert.equal(driver.car.charge, .27)
  }
})
