import assert from 'node:assert/strict'
import test from 'node:test'
import { RoomPlayback } from '../src/room-playback.ts'

const snapshot = (time, x, round = 0) => ({
  time, round,
  players: [0, 1].map(slot => ({
    slot, laps: 0, car: { x: x + slot * 38, y: 0, heading: 0, vx: 100, vy: 0 },
  })),
  race: { camera: { x, y: 0 } },
})

test('both cars and the shared camera use the same interpolation and stop at the newest snapshot', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 100))
  playback.push(snapshot(50, 110))
  playback.push(snapshot(100, 120))
  playback.frame(50, 0)
  const frame = playback.frame(50, 0)
  assert.ok(frame.car.x > 100 && frame.car.x < 110)
  assert.equal(frame.remote.x - frame.car.x, 38)
  assert.equal(frame.camera.x, frame.car.x)
  for (let i = 0; i < 10; i++) playback.frame(50, 0)
  assert.equal(playback.frame(50, 0).car.x, 120)
})

test('a new round does not interpolate from the previous finish position', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 100))
  playback.push(snapshot(50, 500, 1))
  assert.equal(playback.frame(16, 0).car.x, 500)
})

test('steering probes follow the rendered timeline and playback reports a hold at the newest snapshot', () => {
  const playback = new RoomPlayback()
  const latest = snapshot(50, 110)
  latest.players[0].appliedSteeringProbe = 123
  playback.push(snapshot(0, 100))
  playback.push(latest)

  assert.equal(playback.frame(50, 0).appliedSteeringProbe, undefined)
  for (let i = 0; i < 4; i++) playback.frame(50, 0)
  const frame = playback.frame(16, 0)
  assert.equal(frame.appliedSteeringProbe, 123)
  assert.equal(frame.holding, true)
})
