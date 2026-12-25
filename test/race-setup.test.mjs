import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRaceSetup, resetReadiness } from '../server/race-setup.ts'
import { handleRoomAction, startRace, stepRoom } from '../server/rooms.ts'
import { carOverlap } from '../src/car-bounds.ts'
import { stepElimination as step } from '../server/elimination.ts'
import { fixedStep } from '../src/driving.ts'
import { deskSharedView as sharedView } from '../src/desk-drop-camera.ts'
import { courses } from '../src/courses.ts'
import { eliminationGrace, startingLivesFor } from '../src/room-protocol.ts'
import { flatCourse } from './flat-course.mjs'

const stepElimination = (camera, drivers) => step(camera, drivers, flatCourse)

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

test('elimination uses the configured frame and keeps the out-of-view grace period', () => {
  const car = { x: 800, y: 285, heading: 0, vx: 0, vy: 0 }
  const leader = { slot: 0, car, laps: 1, nextGate: 0 }
  const inside = (sharedView.width / 2 - 1) * Math.SQRT1_2
  const follower = { slot: 1, car: { ...car, x: car.x - inside, y: car.y + inside }, laps: 0, nextGate: 0 }
  const camera = { x: car.x, y: car.y, outsideTicks: [] }
  stepElimination(camera, [leader, follower])
  assert.equal(camera.outsideTicks[1], 0)
  const diagonal = (sharedView.width / 2 + 1) * Math.SQRT1_2
  follower.car.x = car.x - diagonal
  follower.car.y = car.y + diagonal
  for (let tick = 1; tick < Math.round(eliminationGrace / fixedStep); tick++) {
    assert.equal(stepElimination(camera, [leader, follower]), undefined)
  }
  assert.deepEqual(stepElimination(camera, [leader, follower]), { winner: leader, losers: [1] })
})

test('either driver can return both to the lobby before or after a rematch request', () => {
  for (const slot of [0, 1]) {
    for (const requested of [false, true]) {
      const players = new Map([0, 1, 2, 3].map(slot => [slot, { slot, laps: 3, nextGate: 8 }]))
      const room = { mode: 'laps', phase: 'finished', round: 4, order: [1, 0, 2, 3], players,
        setup: { mode: 'laps', revision: 5, ready: [] } }
      const send = (driver, action) => handleRoomAction(room, 10, driver, { action, revision: 5 })
      if (requested) send(1 - slot, 'rematch')
      send(slot, 'lobby')
      send(1 - slot, 'rematch')
      assert.equal(room.phase, 'practice')
      assert.deepEqual(room.setup, { mode: 'laps', revision: 6, ready: [], returnedBy: slot })
      assert.equal(room.players, players)
      for (const player of players.values()) {
        assert.equal(player.laps, 0)
        assert.equal(player.nextGate, 0)
        assert.equal(player.car.vx, 0)
      }
    }
  }
})

test('larger lap fields require every guest to ready up and every driver to accept a rematch', () => {
  for (const size of [3, 4]) {
    const slots = Array.from({ length: size }, (_, slot) => slot)
    const setup = { mode: 'laps', revision: 0, ready: [] }
    const send = (slot, action, finished = false) =>
      applyRaceSetup(setup, slot, { action, revision: setup.revision, ready: true }, finished, slots)
    for (const slot of slots.slice(1, -1)) send(slot, 'ready')
    assert.equal(send(0, 'start'), false)
    send(slots.at(-1), 'ready')
    assert.equal(send(0, 'start'), true)
    resetReadiness(setup)
    for (const slot of slots.slice(0, -1)) assert.equal(send(slot, 'rematch', true), false)
    assert.equal(send(slots.at(-1), 'rematch', true), true)
  }
})

test('four drivers have clear grid positions and all must finish to end a lap race', () => {
  const drivers = Array.from({ length: 4 }, (_, slot) => ({ slot }))
  const room = { round: 0, players: new Map(drivers.map(driver => [driver.slot, driver])),
    setup: { mode: 'laps', revision: 0, ready: [] } }
  room.setup.track = 'games'
  startRace(room, 0, 'laps')
  for (const [i, driver] of drivers.entries()) {
    for (const other of drivers.slice(i + 1)) assert.equal(carOverlap(driver.car, other.car), undefined)
  }
  // The track itself says who crosses the line, one driver at a time on their last lap; games-race.test.mjs drives whole races.
  const { desk } = room, laps = [2, 2, 2, 2]
  let crossing
  room.desk = Object.create(desk, {
    driver: { value: slot => Object.create(desk.driver(slot), { laps: { get: () => laps[slot] } }) },
    step: { value: (inputs, ...rest) => {
      desk.step(inputs, ...rest)
      assert.ok(inputs.some(({ slot }) => slot === crossing), 'still racing')
      laps[crossing]++
      return [{ slot: crossing, fraction: .5 }]
    } },
  })
  for (const [i, slot] of [2, 0, 3, 1].entries()) {
    crossing = slot
    stepRoom(room, room.startTick + i)
    assert.equal(room.phase, i === 3 ? 'finished' : 'racing')
  }
  assert.deepEqual(room.order, [2, 0, 3, 1])
})


test('only the host may set an occupied driver’s integer lives during Elimination setup', () => {
  const setup = { mode: 'elimination', revision: 8, ready: [1, 3] }
  const slots = [0, 1, 3]
  const set = (sender, driverSlot, lives, revision = setup.revision, finished = false) =>
    applyRaceSetup(setup, sender, { action: 'lives', driverSlot, lives, revision }, finished, slots)
  for (const [sender, slot, lives] of [[1, 1, 7], [0, 2, 5], [0, 4, 5], [0, '1', 5],
    [0, 1, 0], [0, 1, -1], [0, 1, 11], [0, 1, 2.5], [0, 1, '5'], [0, 1, null]]) {
    set(sender, slot, lives)
  }
  set(0, 1, 5, 7)
  set(0, 1, 5, 8, true)
  set(0, 1, 3)
  assert.deepEqual(setup, { mode: 'elimination', revision: 8, ready: [1, 3] })
  set(0, 0, 1)
  assert.equal(setup.revision, 9)
  assert.deepEqual(setup.ready, [])
  set(0, 3, 10)
  assert.deepEqual([0, 1, 3].map(slot => startingLivesFor(setup, slot)), [1, 3, 10])
  applyRaceSetup(setup, 1, { action: 'ready', revision: 8, ready: true }, false, slots)
  assert.deepEqual(setup.ready, [])
  set(0, 3, 3)
  set(0, 0, 3)
  assert.equal(setup.startingLivesBySlot, undefined)
  assert.equal(setup.revision, 12)
  setup.mode = 'laps'
  set(0, 1, 5)
  assert.equal(setup.startingLivesBySlot, undefined)
})

test('returning mid-race keeps the group and rejects stale lobby requests', () => {
  for (const mode of ['laps', 'elimination']) for (const phase of ['countdown', 'racing']) {
    const players = new Map([0, 1, 2, 3].map(slot => [slot, { slot, voice: [], model: slot }]))
    const room = { players, round: 0, setup: { mode, track: 'games', revision: 0, ready: [] } }
    startRace(room, 0, mode)
    room.phase = phase
    const revision = room.setup.revision
    const back = revision => handleRoomAction(room, 1, 2, { action: 'lobby', revision })
    back(revision - 1)
    assert.equal(room.phase, phase)
    back(revision)
    assert.equal(room.phase, 'practice')
    assert.equal(room.elimination, undefined)
    assert.equal(room.lives, undefined)
    assert.equal(room.players, players)
    assert.equal(room.setup.returnedBy, 2)
    assert.ok([...players.values()].every(p => p.voice && p.slot === p.model))
    back(revision + 1)
    assert.equal(room.setup.revision, revision + 1)
    handleRoomAction(room, 2, 0, { action: 'track', track: 'garage', revision: revision + 1 })
    assert.equal(room.setup.track, 'garage')
  }
})
