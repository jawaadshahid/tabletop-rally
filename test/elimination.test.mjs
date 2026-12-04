import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination } from '../server/elimination.ts'
import { fixedStep } from '../src/driving.ts'
import { sharedView } from '../src/room-protocol.ts'

// Move along the screen's horizontal axis in workshop coordinates.
function horizontalOffset(centre, distance) {
  const delta = distance * Math.SQRT1_2
  return driver(1, centre.x + delta, centre.y - delta)
}

const graceTicks = Math.round(3 / fixedStep)
const driver = (slot, x, y = 285, nextGate = 0) => ({
  slot, car: { x, y }, nextGate, laps: 0,
})

test('the follower gets three full seconds outside the shared view', () => {
  const camera = { x: 800, y: 285, outsideTicks: 0 }
  const leader = { ...driver(0, 800), laps: 1 }
  const follower = horizontalOffset(leader.car, -sharedView.width / 2 - 1)
  for (let i = 1; i < graceTicks; i++) {
    assert.equal(stepElimination(camera, leader, follower), undefined)
  }
  assert.deepEqual(stepElimination(camera, leader, follower), [0, 1])
  assert.equal(camera.secondsLeft, 0)
})

test('returning to the shared view resets the grace period', () => {
  const camera = { x: 800, y: 285, outsideTicks: 0 }
  const leader = { ...driver(0, 800), laps: 1 }
  const follower = horizontalOffset(leader.car, -sharedView.width / 2 - 1)
  for (let i = 0; i < graceTicks - 1; i++) stepElimination(camera, leader, follower)
  assert.equal(stepElimination(camera, leader, horizontalOffset(leader.car, -sharedView.width / 2 + 1)), undefined)
  assert.equal(camera.outsideSlot, undefined)
  assert.equal(stepElimination(camera, leader, follower), undefined)
  assert.equal(camera.outsideTicks, 1)
})

test('ordered checkpoint progress outranks proximity to the next gate', () => {
  const camera = { x: 800, y: 285, outsideTicks: 0 }
  stepElimination(camera, driver(0, 810), driver(1, 940, 355, 1))
  assert.ok(camera.x > 805)
})

test('both vertical isometric edges match the visible frame', () => {
  const leader = { ...driver(0, 800), laps: 1 }
  for (const sign of [-1, 1]) {
    for (const margin of [-1, 1]) {
      const camera = { ...leader.car, outsideTicks: 0 }
      const delta = sign * (sharedView.height / 2 + margin) * Math.sqrt(3 / 2)
      stepElimination(camera, leader, driver(1, camera.x + delta, camera.y + delta))
      assert.equal(camera.outsideTicks, margin > 0 ? 1 : 0)
    }
  }
})
