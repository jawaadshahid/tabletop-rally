import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRaceSetup, resetReadiness } from '../server/race-setup.ts'
import { stepElimination } from '../server/elimination.ts'
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace, sharedView } from '../src/room-protocol.ts'

test('a race needs independent confirmations from both slots', () => {
  const setup = { mode: 'laps', revision: 0, ready: [] }
  const ready = { action: 'ready', revision: 0, ready: true }
  const start = { action: 'start', revision: 0 }
  assert.equal(applyRaceSetup(setup, 0, start), false)
  applyRaceSetup(setup, 0, ready)
  applyRaceSetup(setup, 0, ready)
  assert.equal(applyRaceSetup(setup, 0, start), false)
  applyRaceSetup(setup, 1, ready)
  assert.equal(applyRaceSetup(setup, 0, start), true)
  applyRaceSetup(setup, 1, { ...ready, ready: false })
  assert.equal(applyRaceSetup(setup, 0, start), false)
})

test('changing mode and resetting the lobby invalidate earlier confirmations', () => {
  const setup = { mode: 'laps', revision: 0, ready: [0, 1] }
  applyRaceSetup(setup, 0, { action: 'mode', revision: 0, mode: 'elimination' })
  assert.equal(setup.mode, 'elimination')
  assert.deepEqual(setup.ready, [])
  applyRaceSetup(setup, 1, { action: 'ready', revision: 0, ready: true })
  assert.deepEqual(setup.ready, [])
  applyRaceSetup(setup, 0, { action: 'ready', revision: 1, ready: true })
  assert.deepEqual(setup.ready, [0])
  resetReadiness(setup)
  assert.equal(setup.revision, 2)
  assert.deepEqual(setup.ready, [])
})

test('elimination uses the full widened frame and keeps the out-of-view grace period', () => {
  const car = { x: 800, y: 400, heading: 0, vx: 0, vy: 0 }
  const leader = { slot: 0, car, laps: 1, nextGate: 0 }
  const follower = { slot: 1, car: { ...car, x: car.x - 500 }, laps: 0, nextGate: 0 }
  const camera = { x: car.x, y: car.y, outsideTicks: 0 }
  stepElimination(camera, leader, follower)
  assert.equal(camera.outsideTicks, 0)
  const diagonal = (sharedView.width / 2 + 1) * Math.SQRT1_2
  follower.car.x = car.x - diagonal
  follower.car.y = car.y + diagonal
  for (let tick = 1; tick < Math.round(eliminationGrace / fixedStep); tick++) {
    assert.equal(stepElimination(camera, leader, follower), undefined)
  }
  assert.deepEqual(stepElimination(camera, leader, follower), [0, 1])
})
