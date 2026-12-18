import assert from 'node:assert/strict'
import { test } from 'node:test'
import { labCar, labSurface, laneWidth, stepLabCar } from '../src/desk-drop-lab-physics.ts'
import { roadHalfWidth } from '../src/driving.ts'

const coast = { gas: false, brake: false, left: false, right: false }
const accelerate = { ...coast, gas: true }

test('the Desk Drop prototype uses the Workshop lane width and a narrower ruler', () => {
  assert.equal(laneWidth, roadHalfWidth * 2)
  assert.equal(labSurface(-24, 0).kind, 'ruler')
  assert.equal(labSurface(-24, laneWidth / 2), undefined)
})

test('the ramp launches the car upward before it descends onto the lower desk', () => {
  const car = labCar(224, 0, 0, 328)
  for (let i = 0; i < 120 && car.phase === 'surface'; i++) stepLabCar(car, accelerate)
  assert.equal(car.phase, 'jump')
  assert.ok(car.vz > 0)
  const takeoffHeight = car.z
  let peak = takeoffHeight
  for (let i = 0; i < 120 && car.phase === 'jump'; i++) {
    stepLabCar(car, accelerate)
    peak = Math.max(peak, car.z)
  }
  assert.ok(peak > takeoffHeight)
  assert.equal(car.phase, 'landed')
  assert.equal(labSurface(car.x, car.y).kind, 'sage')
  assert.equal(car.z, 125)
})

test('a low-speed ramp attempt falls short and a ruler fall tilts before hitting the floor', () => {
  const short = labCar(559.8, 0, 0, 55)
  for (let i = 0; i < 120; i++) stepLabCar(short, coast)
  assert.equal(short.phase, 'crashed')
  assert.ok(short.x < 675)

  const falling = labCar(-24, -37, Math.PI / 2, 255)
  for (let i = 0; i < 120 && falling.phase === 'surface'; i++) stepLabCar(falling, accelerate)
  assert.equal(falling.phase, 'fall')
  for (let i = 0; i < 21; i++) stepLabCar(falling, accelerate)
  assert.ok(falling.z > 0 && falling.z < 155)
  assert.ok(falling.pitch < -.3 && Math.abs(falling.roll) > .3)
  for (let i = 0; i < 100 && falling.phase !== 'crashed'; i++) stepLabCar(falling, accelerate)
  assert.equal(falling.phase, 'crashed')
  assert.equal(falling.z, 0)
})
