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
  playback.push(snapshot(0, 100), 0)
  playback.push(snapshot(50, 110), 50)
  playback.push(snapshot(100, 120), 100)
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
  playback.push(snapshot(0, 100), 0)
  playback.push(snapshot(50, 500, 1), 50)
  assert.equal(playback.frame(16, 0).car.x, 500)
})

test('steering probes follow the rendered timeline and playback reports a hold at the newest snapshot', () => {
  const playback = new RoomPlayback()
  const latest = snapshot(50, 110)
  latest.players[0].appliedSteeringProbe = 123
  playback.push(snapshot(0, 100), 0)
  playback.push(latest, 50)

  assert.equal(playback.frame(50, 0).appliedSteeringProbe, undefined)
  for (let i = 0; i < 4; i++) playback.frame(50, 0)
  const frame = playback.frame(16, 0)
  assert.equal(frame.appliedSteeringProbe, 123)
  assert.equal(frame.holding, true)
})

test('the playback target rises on repeated late arrivals and eases back after a quiet period', () => {
  const playback = new RoomPlayback()
  let time = 0
  let arrival = 0
  playback.push(snapshot(time, 100), arrival)
  const push = (gap, round = 0) => {
    time += 50
    arrival += gap
    playback.push(snapshot(time, 100, round), arrival)
    return playback.frame(16, 0).bufferTargetMs
  }

  assert.equal(push(600), 75)
  assert.equal(push(100), 100)
  assert.equal(push(100), 125)
  assert.equal(push(100), 150)
  assert.equal(push(100, 1), 150)
  for (let i = 0; i < 59; i++) assert.equal(push(50, 1), 150)
  assert.equal(push(50, 1), 150)
  assert.equal(push(50, 1), 149.5)
  for (let i = 0; i < 149; i++) push(50, 1)
  assert.equal(push(50, 1), 75)

  playback.clear()
  assert.equal(push(50), 75)
})

test('a burst after a short stall resumes motion without skipping ahead', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 100), 0)
  for (let i = 0; i < 10; i++) playback.frame(16, 0)
  assert.equal(playback.frame(16, 0).holding, true)

  for (let time = 50; time <= 350; time += 50) {
    playback.push(snapshot(time, 100 + time / 5), 350)
  }

  const frame = playback.frame(16, 0)
  assert.ok(frame.car.x > 100 && frame.car.x < 105)
  assert.ok(Math.abs(frame.remote.x - frame.car.x - 38) < 1e-9)
  assert.equal(frame.camera.x, frame.car.x)
})

test('a long outage bounds the backlog and resumes from snapshots the client retains', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 100), 0)
  for (let i = 0; i < 10; i++) playback.frame(16, 0)

  for (let time = 50; time <= 1000; time += 50) {
    playback.push(snapshot(time, 100 + time / 5), 1000)
  }

  const frame = playback.frame(16, 0)
  assert.ok(frame.car.x > 200 && frame.car.x < 205)
  assert.equal(frame.camera.x, frame.car.x)
})
