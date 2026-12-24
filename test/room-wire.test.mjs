import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeSnapshot, decodeSnapshot } from '../src/room-protocol.ts'
import { RoomPlayback } from '../src/room-playback.ts'

const snapshot = {
  time: 50, round: 1, idle: false,
  players: [
    { slot: 0, name: 'Driver A', laps: 1, car: { x: 690.123456789, y: 285, heading: 0.123456789, vx: -10, vy: 4 }, appliedSteeringProbe: 123 },
    { slot: 1, name: undefined, laps: 0, car: { x: 690, y: 315, heading: 0, vx: 0, vy: 0 }, appliedSteeringProbe: undefined },
  ],
  race: { mode: 'elimination', setup: { mode: 'laps', revision: 2, ready: [] },
    phase: 'racing', countdown: 0, order: [], interrupted: false, lives: [2, 3], roundWinner: 1,
    camera: { x: 690, y: 300, outsideSlot: 1, secondsLeft: 0.75 } },
}

test('compact snapshots preserve state and full numeric precision', () => {
  const wire = JSON.stringify(encodeSnapshot(snapshot))
  assert.deepEqual(decodeSnapshot(JSON.parse(wire)), snapshot)
  assert.ok(Buffer.byteLength(wire) < Buffer.byteLength(JSON.stringify(snapshot)))
})

test('idle frames do not count as holds and waking discards the idle interpolation gap', () => {
  const playback = new RoomPlayback()
  playback.push({ ...snapshot, idle: true }, 50)
  assert.equal(playback.frame(16, 0).holding, false)
  const wake = { ...snapshot, time: 550, players: [
    { ...snapshot.players[0], car: { ...snapshot.players[0].car, x: 700 } },
    snapshot.players[1],
  ] }
  playback.push(wake, 550)
  assert.equal(playback.frame(16, 0).cars[0].x, 700)
})

test('simultaneous warnings and round sit-outs survive compact snapshots', () => {
  const race = { ...snapshot.race, outOfRound: [3], camera: {
    x: 690, y: 300, outsideSlot: undefined, secondsLeft: undefined, recoveries: [[0, 1.8], [2, 0.5]],
  } }
  assert.deepEqual(decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ ...snapshot, race })))).race, race)
})

test('each room driver gets the right boost level including an empty meter', () => {
  const state = structuredClone(snapshot)
  state.players[0].car.charge = 0
  state.players[1].car.charge = .67
  const decoded = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(state))))
  assert.deepEqual(decoded.players, state.players)
})

test('drift strength travels with each driver independently of missed gates', () => {
  const state = structuredClone(snapshot)
  state.deskProps = []
  state.players[0].desk = { pitch: 0, roll: 0, phase: 'surface', recovery: 0, slide: .75 }
  state.players[1].desk = { pitch: 0, roll: 0, phase: 'surface', recovery: 1, missed: 'exit' }
  const decoded = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(state))))
  assert.deepEqual(decoded.players, state.players)
})

test('the negotiated boundary survives wire encoding and playback interpolation', () => {
  const boundary = { width: 570, height: 570 }
  const state = structuredClone(snapshot)
  state.race.camera.boundary = boundary
  state.race.camera.z = 10
  const decoded = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(state))))
  assert.deepEqual(decoded.race.camera.boundary, boundary)
  const playback = new RoomPlayback()
  playback.push(decoded, 50)
  playback.push({ ...decoded, time: 100 }, 100)
  assert.deepEqual(playback.frame(16, 0).camera.boundary, boundary)
  // Next round snaps to its new boundary rather than interpolating game rules.
  playback.push({ ...decoded, time: 150, round: 2, race: {
    ...decoded.race, camera: { ...decoded.race.camera, boundary: { width: 760, height: 427.5 } },
  } }, 150)
  assert.deepEqual(playback.frame(16, 0).camera.boundary, { width: 760, height: 427.5 })
})


test('starting allocations survive compact snapshots independently of remaining lives', () => {
  const state = structuredClone(snapshot)
  state.race.setup = { mode: 'elimination', revision: 4, ready: [], startingLivesBySlot: { 0: 5, 1: 1 } }
  state.race.lives = [4, 0]
  const wire = JSON.parse(JSON.stringify(encodeSnapshot(state)))
  assert.deepEqual(decodeSnapshot(wire), state)
  assert.equal(encodeSnapshot(snapshot).startingLivesBySlot, undefined, 'default rooms keep the original wire shape')
})
