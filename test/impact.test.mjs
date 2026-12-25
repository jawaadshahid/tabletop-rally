import test from 'node:test'
import assert from 'node:assert/strict'
import { garageCar, garageWorld, stepGarageCar } from '../src/garage/garage-physics.ts'
import track from '../src/assets/garage/garage-track.json' with { type: 'json' }

test('a square impact leaves steering room with gas still held', () => {
  const world = garageWorld(track)
  const car = garageCar(world, -3.9 * track.unitsPerMetre, -.3 * track.unitsPerMetre, Math.PI)
  car.vx = -400
  const gas = { left: false, right: false, gas: true, brake: false }
  for (let i = 0; i < 60 && car.vx < 0; i++) stepGarageCar(world, car, gas)
  assert.ok(car.vx > 150 && car.vx <= 220)
  const contact = car.x
  for (let i = 0; i < 36; i++) stepGarageCar(world, car, gas)
  assert.ok(car.x - contact > 30)
})

test('a hard hit launches a loose prop and kicks the car back', () => {
  const world = garageWorld(track)
  const car = garageCar(world, track.start.x, track.start.y, 0)
  const box = { x: car.x + 26, y: car.y, z0: car.z, z1: car.z + 25,
    cos: 1, sin: 0, halfX: 5, halfY: 10, fallen: false, vx: 0, vy: 0, spin: 0 }
  car.vx = 420
  stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false }, [box])
  assert.ok(box.vx > 200)
  assert.ok(car.vx < -20)
})
