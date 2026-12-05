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

test('the Elimination opening gives a driver room to turn back onto the road', () => {
  const car = besideTrack(88, 110)
  const gas = { ...idleControls, gas: true }
  for (let i = 0; i < 130; i++) stepCar(car, gas, true)
  assert.ok(nearestRoad(car.x, car.y).distance > wallDistance)
  assert.ok(Math.hypot(car.vx, car.vy) < 70)

  const brake = { ...idleControls, brake: true }
  for (let i = 0; i < 240 && nearestRoad(car.x, car.y).distance >= roadHalfWidth; i++) {
    stepCar(car, brake, true)
  }
  assert.ok(nearestRoad(car.x, car.y).distance < roadHalfWidth)
})

test('the inner rail and the outer rail away from the opening still contain cars', () => {
  for (const [sample, offset] of [[88, -140], [76, 140], [108, 140]]) {
    const car = besideTrack(sample, offset)
    containCar(car, true)
    assert.ok(nearestRoad(car.x, car.y).distance <= wallDistance - 19 + 1e-6)
  }
})

test('the server keeps the opening after car contact only in Elimination', () => {
  for (const mode of ['laps', 'elimination']) {
    const drivers = [{ slot: 0 }, { slot: 1 }]
    const room = { players: new Map(drivers.map(driver => [driver.slot, driver])), round: 0,
      setup: { mode, revision: 0, ready: [] } }
    startRace(room, 0, mode)
    Object.assign(drivers[0].car, besideTrack(88, 146))
    Object.assign(drivers[1].car, besideTrack(88, 150))
    stepRoom(room, room.startTick)
    const distance = nearestRoad(drivers[1].car.x, drivers[1].car.y).distance
    assert.equal(distance > wallDistance, mode === 'elimination')
  }
})

test('the checkpoint counts a legal wide line through the opening', () => {
  const car = besideTrack(88, 155)
  const dx = -Math.sin(car.heading)
  const dy = Math.cos(car.heading)
  const previous = { x: car.x - dx, y: car.y - dy }
  const current = { x: car.x + dx, y: car.y + dy }
  for (const openRunoff of [false, true]) {
    const progress = { nextGate: 1, laps: 0 }
    advanceLap(progress, previous, current, openRunoff)
    assert.equal(progress.nextGate, openRunoff ? 2 : 1)
  }
})
