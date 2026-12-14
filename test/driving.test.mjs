import assert from 'node:assert/strict'
import test from 'node:test'
import { createCar, stepCar } from '../src/driving.ts'
import { nearestRoad, wallDistance } from '../src/track.ts'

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

test('both barriers contain the car and damp impact', () => {
  for (const sign of [-1, 1]) {
    const car = { ...spawn, y: spawn.y + 110 * sign, heading: sign * Math.PI / 2, vy: 410 * sign }
    run(car, gas, 1)
    assert.ok(speed(car) < 80)
    run(car, gas, 480)
    assert.ok(nearestRoad(car.x, car.y).distance <= wallDistance - 19 + 1e-6)
  }
})

test('holding the brake reverses a stopped car with a bounded speed', () => {
  const car = createCar()
  run(car, { ...idle, brake: true }, 120)
  assert.ok(car.x < spawn.x - 20)
  assert.ok(car.vx < 0 && car.vx >= -95)
})

test('a glancing rail hit preserves most of the speed along the rail', () => {
  const car = { ...spawn, x: 645, y: spawn.y - 110.5, vx: 200, vy: -100 }
  run(car, idle, 1)
  assert.ok(car.vx > 175)
  assert.ok(car.vy > 0)
})
