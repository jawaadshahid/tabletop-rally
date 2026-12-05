import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceLap } from '../server/laps.ts'
import { startRace, stepRoom } from '../server/rooms.ts'
import { containCar, stepCar } from '../src/driving.ts'
import { idleControls } from '../src/room-protocol.ts'
import { centerline, nearestRoad, roadHalfWidth, wallDistance } from '../src/track.ts'

function besideTrack(sample, offset) {
  const { x, y } = centerline[sample]
  const dx = centerline[sample + 1].x - centerline[sample - 1].x
  const dy = centerline[sample + 1].y - centerline[sample - 1].y
  const length = Math.hypot(dx, dy)
  const heading = Math.atan2(-dx, dy)
  return { x: x + dy / length * offset, y: y - dx / length * offset, heading, vx: 0, vy: 0 }
}

test('crossing the painted edge preserves speed and leaves room to reverse onto the road', () => {
  const car = besideTrack(88, 80)
  const road = besideTrack(88, 0)
  const gas = { ...idleControls, gas: true }
  for (let i = 0; i < 65; i++) {
    stepCar(car, gas)
    stepCar(road, gas)
  }
  assert.ok(nearestRoad(car.x, car.y).distance > wallDistance)
  assert.equal(car.vx, road.vx)
  assert.equal(car.vy, road.vy)

  const brake = { ...idleControls, brake: true }
  for (let i = 0; i < 240 && nearestRoad(car.x, car.y).distance >= roadHalfWidth; i++) {
    stepCar(car, brake)
  }
  assert.ok(nearestRoad(car.x, car.y).distance < roadHalfWidth)
})

test('the inner rail, outer rails, and far bumper contain cars at their marked boundaries', () => {
  for (const [sample, offset, limit] of [[88, -140, 111], [76, 140, 111], [108, 140, 111], [88, 215, 183]]) {
    const car = besideTrack(sample, offset)
    containCar(car)
    assert.ok(Math.abs(nearestRoad(car.x, car.y).distance - limit) < 1e-6)
  }
})

test('the opening works after car contact in practice, Lap Race, and Elimination', () => {
  const distances = []
  for (const mode of ['practice', 'laps', 'elimination']) {
    const drivers = [{ slot: 0 }, { slot: 1 }]
    const room = { players: new Map(drivers.map(driver => [driver.slot, driver])), round: 0,
      setup: { mode, revision: 0, ready: [] } }
    startRace(room, 0, mode === 'elimination' ? mode : 'laps')
    if (mode === 'practice') room.phase = 'practice'
    Object.assign(drivers[0].car, besideTrack(88, 146))
    Object.assign(drivers[1].car, besideTrack(88, 150))
    stepRoom(room, room.startTick)
    const distance = nearestRoad(drivers[1].car.x, drivers[1].car.y).distance
    assert.ok(distance > wallDistance, mode)
    distances.push(distance)
  }
  assert.deepEqual(distances, [distances[0], distances[0], distances[0]])
})

test('the checkpoint counts a legal wide line through the opening', () => {
  const car = besideTrack(88, 155)
  const dx = -Math.sin(car.heading)
  const dy = Math.cos(car.heading)
  const previous = { x: car.x - dx, y: car.y - dy }
  const current = { x: car.x + dx, y: car.y + dy }
  const progress = { nextGate: 1, laps: 0 }
  advanceLap(progress, previous, current)
  assert.equal(progress.nextGate, 2)
})
