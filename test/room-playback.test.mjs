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
  assert.ok(frame.cars[0].x > 100 && frame.cars[0].x < 110)
  assert.equal(frame.cars[1].x - frame.cars[0].x, 38)
  assert.equal(frame.camera.x, frame.cars[0].x)
  for (let i = 0; i < 10; i++) playback.frame(50, 0)
  assert.equal(playback.frame(50, 0).cars[0].x, 120)
})

test('a new round does not interpolate from the previous finish position', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 100), 0)
  playback.push(snapshot(50, 500, 1), 50)
  assert.equal(playback.frame(16, 0).cars[0].x, 500)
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
  for (let i = 0; i < 148; i++) push(50, 1)
  assert.equal(push(50, 1), 75)

  for (let i = 0; i < 30; i++) push(50, 1)
  assert.equal(push(50, 1), 60)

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
  assert.ok(frame.cars[0].x > 100 && frame.cars[0].x < 105)
  assert.ok(Math.abs(frame.cars[1].x - frame.cars[0].x - 38) < 1e-9)
  assert.equal(frame.camera.x, frame.cars[0].x)
})

test('a long outage bounds the backlog and resumes from snapshots the client retains', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 100), 0)
  for (let i = 0; i < 10; i++) playback.frame(16, 0)

  for (let time = 50; time <= 1000; time += 50) {
    playback.push(snapshot(time, 100 + time / 5), 1000)
  }

  const frame = playback.frame(16, 0)
  assert.ok(frame.cars[0].x > 200 && frame.cars[0].x < 205)
  assert.equal(frame.camera.x, frame.cars[0].x)
})

test('playback interpolates each car by slot even when the running order changes', () => {
  const playback = new RoomPlayback()
  const sample = (time, slots) => ({
    time, round: 0,
    players: slots.map(slot => ({ slot, laps: 0, car: { x: time / 5 + slot * 20, y: 100, heading: 0, vx: 0, vy: 0 } })),
    race: { mode: 'laps', setup: { mode: 'laps', revision: 0, ready: [] }, phase: 'racing', countdown: 0, order: [], interrupted: false },
  })
  playback.push(sample(100, [0, 1, 2, 3]), 100)
  playback.push(sample(150, [3, 2, 1, 0]), 150)
  playback.frame(50, 3)
  const { cars } = playback.frame(40, 3)
  assert.ok(cars[0].x > 20 && cars[0].x < 30)
  for (const slot of [1, 2, 3]) assert.ok(Math.abs(cars[slot].x - cars[0].x - slot * 20) < 1e-8)
})

test('recovered jitter stays near one snapshot of buffering and repeated gaps warn until stable', () => {
  const playback = new RoomPlayback()
  for (let i = 0; i <= 200; i++) {
    const time = i * 50
    const arrival = time + (i && i % 20 === 0 ? 30 : 0)
    playback.push(snapshot(time, 0), arrival)
    const frame = playback.frame(16, 0, arrival)
    assert.ok(frame.bufferTargetMs <= 75)
    assert.equal(frame.unstable, false)
  }
  playback.push(snapshot(10050, 0), 10140)
  assert.equal(playback.frame(16, 0, 10140).unstable, false)
  playback.push(snapshot(10100, 0), 10250)
  assert.equal(playback.frame(16, 0, 10250).unstable, true)
  for (let i = 1; i <= 60; i++) {
    playback.push(snapshot(10100 + i * 50, 0), 10250 + i * 50)
    assert.equal(playback.frame(50, 0, 10250 + i * 50).unstable, i < 60)
  }
})

test('a live hold warns before packets resume and idle, round and reconnect reset it', () => {
  const playback = new RoomPlayback()
  playback.push(snapshot(0, 0), 0)
  for (let i = 1; i <= 4; i++) playback.frame(50, 0, i * 50)
  assert.equal(playback.frame(16, 0, 216).unstable, true)
  playback.push(snapshot(50, 0, 1), 220)
  assert.equal(playback.frame(16, 0, 220).unstable, false)
  playback.push(snapshot(100, 0, 1), 420)
  assert.equal(playback.frame(16, 0, 420).unstable, true)
  playback.push({ ...snapshot(150, 0, 1), idle: true }, 470)
  assert.equal(playback.frame(50, 0, 1500).unstable, false)
  playback.push(snapshot(200, 0, 1), 1550)
  assert.equal(playback.frame(16, 0, 1550).unstable, false)
  playback.clear()
  assert.equal(playback.frame(16, 0, 1566), undefined)
})

function straight(time, track = 'desk') {
  const s = snapshot(time, time * .4)
  s.race = { mode: 'laps', phase: 'racing', setup: { track } }
  s.players.length = 1
  s.players[0].car.vx = 400
  s.players[0].desk = { phase: 'surface', recovery: 0, pitch: 0, roll: 0 }
  s.players[0].appliedSteeringProbe = time
  return s
}

function reachLatest(playback, latest) {
  playback.push(straight(0, latest.race.setup.track), 0)
  playback.push(latest, 50)
  for (let i = 0; i < 3; i++) playback.frame(50, 0)
}

test('bounded visual motion preserves snapshot positions, holds and confirmed steering across all tracks', () => {
  for (const track of ['desk', 'garage', 'games', 'bathroom', 'garden', 'kitchen', 'nursery', 'bedroom', 'living', 'supermarket', 'beach']) {
    const playback = new RoomPlayback()
    const latest = straight(50, track)
    reachLatest(playback, latest)
    const first = playback.frame(16, 0)
    assert.ok(first.holding && first.coasting)
    assert.ok(first.cars[0].x > 20 && first.cars[0].x < 25)
    assert.equal(playback.frame(24, 0).cars[0].x, 25)
    const frozen = playback.frame(50, 0)
    assert.equal(frozen.coasting, false)
    assert.equal(frozen.cars[0].x, 25)
    assert.equal(latest.players[0].car.x, 20)
    playback.push(straight(100, track), 250)
    const resumed = playback.frame(16, 0)
    assert.ok(resumed.cars[0].x > 25 && resumed.cars[0].x < 40)
    assert.equal(resumed.appliedSteeringProbe, 50)
    assert.equal(resumed.holding, false)
    assert.equal(playback.frame(50, 0).cars[0].x, 40)
  }
})

test('no coasting through discontinuities, turns, nearby cars, shared cameras or inactive phases', () => {
  for (const change of [
    s => { s.race.mode = 'elimination' },
    s => { s.race.camera = { x: 0, y: 0 } },
    s => { s.race.phase = 'countdown' },
    s => { s.race.phase = 'finished' },
    s => { s.players[0].desk.phase = 'jump' },
    s => { s.players[0].desk.phase = 'crashed' },
    s => { s.players[0].desk.recovery++ },
    s => { s.players[0].desk.slide = .3 },
    s => { s.players[0].car.vx = -400 },
    s => { s.players[0].car.heading = .4 },
    s => { s.players[0].car.x = 500 },
    s => { s.players[0].reconnecting = true },
    s => { s.players.push(snapshot(50, 20).players[1]) },
  ]) {
    const playback = new RoomPlayback()
    const latest = straight(50)
    change(latest)
    reachLatest(playback, latest)
    const frame = playback.frame(16, 0)
    assert.equal(frame.holding, true)
    assert.equal(frame.coasting, false)
    assert.equal(frame.cars[0].x, latest.players[0].car.x)
  }
})

test('60 Hz playback of a steady 20 Hz stream sheds latency without underruns', () => {
  for (const jitter of [0, 30, 40]) {
    const playback = new RoomPlayback()
    let next = 0
    let final
    for (let i = 0; i < 900; i++) {
      const now = i * 1000 / 60
      while (true) {
        const arrival = next + (next && next % 1000 === 0 ? jitter : 0)
        if (arrival > now) break
        playback.push(straight(next), arrival)
        next += 50
      }
      final = playback.frame(1000 / 60, 0, now)
      assert.equal(final.holding, false)
      assert.equal(final.unstable, false)
      assert.ok(final.appliedSteeringProbe < next)
    }
    assert.equal(final.bufferTargetMs, jitter === 0 ? 60 : jitter + 45)
  }
})

// A connection that goes quiet for `gap` ms every three seconds, then delivers all it held back at once.
function stalling(gap, seconds, quietAfter = Infinity) {
  const playback = new RoomPlayback()
  let next = 0, held = 0, late = 0, final
  for (let i = 0; i < seconds * 60; i++) {
    const now = i * 1000 / 60
    while (true) {
      const into = next % 3000
      const arrival = next >= 3000 && next < quietAfter && into < gap ? next - into + gap : next
      if (arrival > now) break
      playback.push(straight(next), arrival)
      next += 50
    }
    final = playback.frame(1000 / 60, 0, now)
    held = final.holding ? held + 1 : 0
    // The first stalls are how it finds out.
    if (now > 9000 && held > 1) late++
  }
  return { late, buffer: final.bufferTargetMs }
}

test('a connection that stalls every few seconds stops freezing the cars once it is known', () => {
  assert.deepEqual(stalling(200, 40), { late: 0, buffer: 245 })
  assert.equal(stalling(900, 40).buffer, 250)
})

test('the longer wait for a stalling connection goes once it has been steady', () => {
  assert.equal(stalling(200, 60, 12_000).buffer, 60)
})

test('one long gap by itself does not make steering later', () => {
  assert.ok(stalling(600, 8, 5000).buffer <= 150)
})

test('updates that come late one by one do not make the cars slow down and hurry on', () => {
  // About one update in twenty 50 to 90 ms late and the next on time: measured in a race on a laptop.
  const playback = new RoomPlayback()
  let next = 0, last = 0, x, held = 0
  const speeds = []
  for (let i = 0; i < 40 * 120; i++) {
    const now = i * 1000 / 120
    while (true) {
      const turn = next / 50
      const arrival = Math.max(last, next + (turn % 19 === 18 ? 50 + turn * 7 % 40 : 0))
      if (arrival > now) break
      playback.push(straight(next), arrival)
      last = arrival
      next += 50
    }
    const frame = playback.frame(1000 / 120, 0, now)
    if (now > 10_000) {
      if (frame.holding) held++
      speeds.push((frame.cars[0].x - x) / (1000 / 120) / .4)
    }
    x = frame.cars[0].x
  }
  assert.equal(held, 0)
  assert.ok(Math.min(...speeds) > .95, `slowest ${Math.min(...speeds)}`)
  assert.ok(Math.max(...speeds) < 1.05, `fastest ${Math.max(...speeds)}`)
})
