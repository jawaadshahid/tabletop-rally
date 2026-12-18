import assert from 'node:assert/strict'
import test from 'node:test'
import { stepElimination as step } from '../server/elimination.ts'
import { fixedStep } from '../src/driving.ts'
import { groundScale } from '../src/isometric.ts'
import { deskSharedView as sharedView, deskCameraDistance } from '../src/desk-drop-camera.ts'
import { courses } from '../src/courses.ts'
import { eliminationGrace } from '../src/room-protocol.ts'

const stepElimination = (camera, drivers) => step(camera, drivers, courses.games)

// Move along the screen's horizontal axis in world coordinates.
function horizontalOffset(centre, distance) {
  const delta = distance * Math.SQRT1_2
  return driver(1, centre.x + delta, centre.y - delta)
}

const graceTicks = Math.round(eliminationGrace / fixedStep)
const driver = (slot, x, y = 285, nextGate = 0) => ({
  slot, car: { x, y }, nextGate, laps: 0,
})

test('the follower gets one full second outside the shared view', () => {
  const camera = { x: 800, y: 285, outsideTicks: [] }
  const leader = { ...driver(0, 800), laps: 1 }
  const follower = horizontalOffset(leader.car, -sharedView.width / 2 - 1)
  for (let i = 1; i < graceTicks; i++) {
    assert.equal(stepElimination(camera, [leader, follower]), undefined)
  }
  assert.deepEqual(stepElimination(camera, [leader, follower]), { winner: leader, losers: [1] })
  assert.deepEqual(camera.recoveries, [])
})

test('returning to the shared view resets the grace period', () => {
  const camera = { x: 800, y: 285, outsideTicks: [] }
  const leader = { ...driver(0, 800), laps: 1 }
  const follower = horizontalOffset(leader.car, -sharedView.width / 2 - 1)
  for (let i = 0; i < graceTicks - 1; i++) stepElimination(camera, [leader, follower])
  assert.equal(stepElimination(camera, [leader, horizontalOffset(leader.car, -sharedView.width / 2 + 1)]), undefined)
  assert.deepEqual(camera.recoveries, [])
  assert.equal(stepElimination(camera, [leader, follower]), undefined)
  assert.equal(camera.outsideTicks[1], 1)
})

test('ordered checkpoint progress outranks proximity to the next gate', () => {
  const camera = { x: 800, y: 285, outsideTicks: [] }
  stepElimination(camera, [driver(0, 810), driver(1, 940, 355, 1)])
  assert.ok(camera.x > 805)
})

test('both vertical isometric edges match the visible frame', () => {
  const leader = { ...driver(0, 800), laps: 1 }
  for (const sign of [-1, 1]) {
    for (const margin of [-1, 1]) {
      const camera = { ...leader.car, outsideTicks: [] }
      const edge = sign * (sharedView.height / 2 + margin)
      const delta = edge / ((groundScale + edge * Math.sqrt(1-groundScale**2) / deskCameraDistance) * Math.SQRT2)
      stepElimination(camera, [leader, driver(1, camera.x + delta, camera.y + delta)])
      assert.equal(camera.outsideTicks[1], margin > 0 ? 1 : 0)
    }
  }
})

test('multiple off-screen drivers have independent recovery clocks', () => {
  const leader = { ...driver(0, 800), laps: 1 }
  const camera = { ...leader.car, outsideTicks: [] }
  const first = horizontalOffset(leader.car, -sharedView.width / 2 - 20)
  const second = { ...horizontalOffset(leader.car, -sharedView.width / 2 - 40), slot: 2 }
  stepElimination(camera, [leader, first])
  stepElimination(camera, [leader, first, second])
  const secondsBySlot = new Map(camera.recoveries)
  assert.equal(secondsBySlot.size, 2)
  assert.ok(secondsBySlot.get(1) < secondsBySlot.get(2))
  first.car = leader.car
  stepElimination(camera, [leader, first, second])
  assert.deepEqual(camera.recoveries.map(([slot]) => slot), [2])
  assert.equal(camera.outsideTicks[1], 0)
  assert.equal(camera.outsideTicks[2], 2)
})
