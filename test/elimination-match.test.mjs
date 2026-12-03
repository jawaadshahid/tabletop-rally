import assert from 'node:assert/strict'
import test from 'node:test'
import { startRace, stepRoom } from '../server/rooms.ts'
import { centerline, nearestRoad } from '../src/track.ts'
import { fixedStep } from '../src/driving.ts'

test('three losses end the match; earlier losses regrid both cars near the winner', () => {
  const leader = { slot: 0 }, follower = { slot: 1 }
  const room = { players: new Map([[0, leader], [1, follower]]), round: 0,
    setup: { mode: 'elimination', revision: 0, ready: [0, 1] } }
  let tick = 0
  startRace(room, tick, 'elimination')
  assert.deepEqual(room.lives, [3, 3])
  for (let remaining = 2; remaining >= 0; remaining--) {
    tick = room.startTick
    const anchor = centerline[113]
    Object.assign(leader.car, anchor)
    Object.assign(follower.car, centerline[35])
    leader.laps = 1
    Object.assign(room.elimination, anchor)
    for (let i = 1; i < Math.round(3 / fixedStep); i++) stepRoom(room, tick++)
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
        assert.ok(nearestRoad(car.x, car.y).distance < 20)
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
