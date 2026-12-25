import assert from 'node:assert/strict'
import test from 'node:test'
import { handleRoomAction, startRace, stepRoom } from '../server/rooms.ts'
import { courses } from '../src/courses.ts'
const nearestRoad = courses.games.locate
/** A car standing on the road at this sample. Whoever is further along the road leads. */
const roadAt = sample => {
  const at = (sample + courses.games.points.length) % courses.games.points.length
  return { ...courses.games.pose(at), z: courses.games.heightAt(at), vx: 0, vy: 0, phase: 'surface' }
}
const anchorPoint = roadAt(26)
// Behind the start, well outside the shared view.
const distantPoint = roadAt(-34)
import { fixedStep } from '../src/driving.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import { negotiateSharedView } from '../src/desk-drop-camera.ts'
import { carOverlap } from '../src/car-bounds.ts'

test('three losses end the match; earlier losses regrid both cars near the winner', () => {
  const leader = { slot: 0 }, follower = { slot: 1 }
  const room = { players: new Map([[0, leader], [1, follower]]), round: 0,
    setup: { track:'games', mode: 'elimination', revision: 0, ready: [0, 1] } }
  let tick = 0
  startRace(room, tick, 'elimination')
  assert.deepEqual(room.lives, [3, 3])
  for (let remaining = 2; remaining >= 0; remaining--) {
    tick = room.startTick
    const anchor = anchorPoint
    Object.assign(leader.car, anchor)
    Object.assign(follower.car, distantPoint)
    Object.assign(room.elimination, anchor)
    for (let i = 1; i < Math.round(eliminationGrace / fixedStep); i++) stepRoom(room, tick++)
    assert.equal(room.phase, 'racing')
    assert.equal(room.lives[1], remaining + 1)
    stepRoom(room, tick++)
    assert.deepEqual(room.lives, [3, remaining])
    if (remaining) {
      assert.equal(room.phase, 'countdown')
      assert.equal(room.round, 4 - remaining)
      assert.deepEqual(room.order, [])
      assert.equal(room.roundWinner, 0)
      assert.equal(leader.nextGate, follower.nextGate)
      assert.equal(leader.car.heading, follower.car.heading)
      assert.ok(Math.abs(Math.hypot(leader.car.x - follower.car.x, leader.car.y - follower.car.y) - 32) < 0.001)
      for (const { car } of room.players.values()) {
        assert.ok(Math.hypot(car.x - anchor.x, car.y - anchor.y) < 60)
        assert.ok(nearestRoad(car.x, car.y, car.z).distance < 20)
        assert.equal(car.vx, 0)
        assert.equal(car.vy, 0)
      }
    }
  }
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.order, [0, 1])
  stepRoom(room, tick++)
  assert.deepEqual(room.lives, [3, 0])
  startRace(room, tick, 'elimination')
  assert.deepEqual(room.lives, [3, 3])
  assert.equal(room.roundWinner, undefined)
  startRace(room, tick, 'laps')
  assert.equal(room.lives, undefined)
  assert.equal(room.elimination, undefined)
})

test('drivers sit out after losing a life and only eligible drivers rejoin the next round', () => {
  const drivers = Array.from({ length: 4 }, (_, slot) => ({ slot }))
  const room = { players: new Map(drivers.map(driver => [driver.slot, driver])), round: 0,
    setup: { track:'games', mode: 'elimination', revision: 0, ready: [], startingLivesBySlot: { 1: 2, 2: 1, 3: 1 } } }
  startRace(room, 0, 'elimination')
  assert.deepEqual(room.lives, [3, 2, 1, 1])
  const [leader, second, third, fourth] = drivers
  const anchor = anchorPoint
  const far = distantPoint
  let tick = room.startTick
  const grace = Math.round(eliminationGrace / fixedStep)
  function placeField() {
    Object.assign(leader.car, anchor)
    Object.assign(second.car, roadAt(23.5))
    Object.assign(third.car, roadAt(21))
    Object.assign(room.elimination, anchor)
  }
  function stepGrace() {
    for (let i = 0; i < grace; i++) stepRoom(room, tick++)
  }
  placeField()
  Object.assign(fourth.car, far)
  stepGrace()
  assert.equal(room.phase, 'racing')
  assert.deepEqual(room.outOfRound, [3])
  assert.deepEqual(room.lives, [3, 2, 1, 0])
  assert.deepEqual(room.order, [3])

  Object.assign(second.car, far)
  stepGrace()
  assert.equal(room.phase, 'racing')
  assert.deepEqual(room.outOfRound, [3, 1])
  assert.deepEqual(room.lives, [3, 1, 1, 0])
  const parked = { ...second.car }
  second.controls = { gas: true, brake: false, left: false, right: false }
  second.inputExpires = Infinity
  Object.assign(third.car, far)
  stepRoom(room, tick++)
  assert.deepEqual(second.car, parked)
  for (let i = 1; i < grace; i++) stepRoom(room, tick++)
  assert.equal(room.phase, 'countdown')
  assert.deepEqual(room.lives, [3, 1, 0, 0])
  assert.deepEqual(room.order, [2, 3])
  assert.equal(room.roundWinner, 0)
  assert.equal(room.outOfRound, undefined)
  assert.equal(second.nextGate, leader.nextGate)
  assert.ok(Math.hypot(second.car.x - leader.car.x, second.car.y - leader.car.y) < 33)

  tick = room.startTick
  Object.assign(leader.car, anchor)
  Object.assign(second.car, far)
  Object.assign(room.elimination, anchor)
  stepGrace()
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.order, [0, 1, 2, 3])
})

test('a simultaneous loss restarts four eligible drivers on a clear grid', () => {
  const drivers = Array.from({ length: 4 }, (_, slot) => ({ slot }))
  const room = { players: new Map(drivers.map(driver => [driver.slot, driver])), round: 0,
    setup: { track:'games', mode: 'elimination', revision: 0, ready: [] } }
  startRace(room, 0, 'elimination')
  const anchor = anchorPoint
  Object.assign(drivers[0].car, anchor)
  for (const [index, driver] of drivers.slice(1).entries()) {
    Object.assign(driver.car, roadAt(-34 - index * 3))
  }
  Object.assign(room.elimination, anchor)
  for (let offset = 0; offset < Math.round(eliminationGrace / fixedStep); offset++) {
    stepRoom(room, room.startTick + offset)
  }
  assert.equal(room.phase, 'countdown')
  assert.equal(room.round, 2)
  assert.deepEqual(room.lives, [3, 2, 2, 2])
  for (const [i, driver] of drivers.entries()) {
    assert.equal(driver.nextGate, drivers[0].nextGate)
    assert.ok(Math.hypot(driver.car.x - anchor.x, driver.car.y - anchor.y) < 100)
    assert.ok(nearestRoad(driver.car.x, driver.car.y, driver.car.z).distance < 72)
    for (const other of drivers.slice(i + 1)) assert.equal(carOverlap(driver.car, other.car), undefined)
  }
})

test('viewport changes are considered next round and eliminated drivers cannot influence the boundary', () => {
  const wide = { width: 840, height: 280 }, tall = { width: 280, height: 840 }
  const drivers = [{ slot: 0, viewport: wide }, { slot: 1, viewport: wide }, { slot: 2, viewport: tall }]
  const room = { players: new Map(drivers.map(p => [p.slot, p])), round: 0,
    setup: { track: 'games', mode: 'elimination', revision: 0, ready: [] } }
  startRace(room, 0, 'elimination')
  const mixed = negotiateSharedView([wide, wide, tall])
  assert.deepEqual(room.elimination.boundary, mixed)
  drivers[1].viewport = tall
  assert.deepEqual(room.elimination.boundary, mixed)
  const tablet = { width: 1024, height: 768 }
  drivers[1].viewport = tablet
  room.lives[2] = 1
  Object.assign(drivers[0].car, anchorPoint)
  Object.assign(drivers[1].car, distantPoint)
  Object.assign(drivers[2].car, distantPoint)
  Object.assign(room.elimination, anchorPoint)
  for (let i = 0; i < Math.round(eliminationGrace / fixedStep); i++) stepRoom(room, room.startTick + i)
  assert.equal(room.phase, 'countdown')
  assert.equal(room.lives[2], 0)
  assert.deepEqual(room.elimination.boundary, negotiateSharedView([wide, tablet]))
})


test('custom lives are match-local, rematches refill each allocation, and Lap Race ignores them', () => {
  const leader = { slot: 0 }, follower = { slot: 3 }
  const room = { players: new Map([[0, leader], [3, follower]]), round: 0,
    setup: { track: 'games', mode: 'elimination', revision: 0, ready: [], startingLivesBySlot: { 0: 5, 3: 1 } } }
  startRace(room, 0, 'elimination')
  assert.deepEqual(room.lives, [5, 0, 0, 1])
  // A racing/countdown client cannot alter the allocation.
  handleRoomAction(room, 0, 0, { action: 'lives', driverSlot: 3, lives: 9, revision: room.setup.revision })
  assert.deepEqual(room.setup.startingLivesBySlot, { 0: 5, 3: 1 })
  Object.assign(leader.car, anchorPoint)
  Object.assign(follower.car, distantPoint)
  Object.assign(room.elimination, anchorPoint)
  for (let i = 0; i < Math.round(eliminationGrace / fixedStep); i++) stepRoom(room, room.startTick + i)
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.lives, [5, 0, 0, 0])
  assert.deepEqual(room.order, [0, 3])
  const revision = room.setup.revision
  handleRoomAction(room, 1000, 0, { action: 'rematch', revision })
  handleRoomAction(room, 1000, 3, { action: 'rematch', revision })
  assert.equal(room.phase, 'countdown')
  assert.deepEqual(room.lives, [5, 0, 0, 1])
  startRace(room, 2000, 'laps')
  assert.equal(room.lives, undefined)
  assert.equal(room.elimination, undefined)
})
