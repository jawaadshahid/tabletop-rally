import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination } from '../server/elimination.ts'
import { fixedStep } from '../src/driving.ts'
import { sharedView } from '../src/room-protocol.ts'

const graceTicks = Math.round(1 / fixedStep)
const driver = (slot, x, y = 285, nextGate = 0) => ({
  slot, car: { x, y }, nextGate, laps: 0,
})

test('the follower gets a full second outside the shared view', () => {
  const camera = { x: 800, y: 285, outsideTicks: 0 }
  const leader = driver(0, 800)
  const follower = driver(1, leader.car.x - sharedView.width / 2 - 1)
  for (let i = 1; i < graceTicks; i++) {
    assert.equal(stepElimination(camera, leader, follower), undefined)
  }
  assert.deepEqual(stepElimination(camera, leader, follower), [0, 1])
  assert.equal(camera.secondsLeft, 0)
})

test('returning to the shared view resets the grace period', () => {
  const camera = { x: 800, y: 285, outsideTicks: 0 }
  const leader = driver(0, 800)
  const follower = driver(1, leader.car.x - sharedView.width / 2 - 1)
  for (let i = 0; i < graceTicks - 1; i++) stepElimination(camera, leader, follower)
  assert.equal(stepElimination(camera, leader, driver(1, leader.car.x - sharedView.width / 2 + 1)), undefined)
  assert.equal(camera.outsideSlot, undefined)
  assert.equal(stepElimination(camera, leader, follower), undefined)
  assert.equal(camera.outsideTicks, 1)
})

test('ordered checkpoint progress outranks proximity to the next gate', () => {
  const camera = { x: 800, y: 285, outsideTicks: 0 }
  stepElimination(camera, driver(0, 810), driver(1, 940, 355, 1))
  assert.ok(camera.x > 805)
})
