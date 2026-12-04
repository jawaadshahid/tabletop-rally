import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRaceSetup, resetReadiness } from '../server/race-setup.ts'
import { handleRoomAction } from '../server/rooms.ts'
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

test('the guest cannot change mode or start, and a rematch needs two distinct drivers', () => {
  const setup = { mode: 'laps', revision: 7, ready: [1] }
  const command = action => ({ action, revision: 7 })
  applyRaceSetup(setup, 1, { ...command('mode'), mode: 'elimination' })
  assert.equal(setup.mode, 'laps')
  assert.equal(applyRaceSetup(setup, 1, command('start')), false)
  resetReadiness(setup)
  const rematch = { action: 'rematch', revision: 8 }
  assert.equal(applyRaceSetup(setup, 0, rematch, true), false)
  assert.equal(applyRaceSetup(setup, 0, rematch, true), false)
  assert.equal(applyRaceSetup(setup, 1, rematch, true), true)
})

test('changing mode and resetting the lobby invalidate earlier confirmations', () => {
  const setup = { mode: 'laps', revision: 0, ready: [0, 1] }
  applyRaceSetup(setup, 0, { action: 'mode', revision: 0, mode: 'elimination' })
  assert.equal(setup.mode, 'elimination')
  assert.deepEqual(setup.ready, [])
  applyRaceSetup(setup, 1, { action: 'ready', revision: 0, ready: true })
  assert.deepEqual(setup.ready, [])
  applyRaceSetup(setup, 0, { action: 'ready', revision: 1, ready: true })
  assert.deepEqual(setup.ready, [])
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

test('either driver can return both to the lobby before or after a rematch request', () => {
  for (const slot of [0, 1]) {
    for (const requested of [false, true]) {
      const room = { phase: 'finished', round: 4, order: [1, 0], players: new Map([[0, {}], [1, {}]]),
        setup: { mode: 'laps', revision: 5, ready: [] } }
      const send = (driver, action) => handleRoomAction(room, 10, driver, { action, revision: 5 })
      if (requested) send(1 - slot, 'rematch')
      send(slot, 'lobby')
      send(1 - slot, 'rematch')
      assert.equal(room.phase, 'practice')
      assert.deepEqual(room.setup, { mode: 'laps', revision: 6, ready: [], returnedBy: slot })
    }
  }
})
