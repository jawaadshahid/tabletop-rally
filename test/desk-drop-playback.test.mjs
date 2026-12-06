import assert from 'node:assert/strict'
import test from 'node:test'
import { DeskDropPlayback } from '../src/desk-drop-playtest-client.ts'

function frame(sequence, x, reset = 0) {
  return { sequence, reset, slot: 0,
    cars: [[x, 0, x + 30, 0, 0, 0, 'jump'], null],
    book: [x + 20, 0, 0, 0, 0, 0, 1] }
}

test('late and bunched packets never move a car or book backwards in Desk Drop', () => {
  const playback = new DeskDropPlayback()
  let previous = 0
  const arrivals = [0, 33, 66, 123, 187, 188, 200, 306, 307, 308, 333, 366]
  let sequence = 0
  let target = 75
  for (let timestamp = 0; timestamp <= 900; timestamp += 8) {
    while (arrivals[sequence] <= timestamp) {
      const arrival = arrivals[sequence]
      playback.push(frame(sequence, sequence * 10), arrival)
      sequence++
    }
    const current = playback.sample(8)
    const [car] = current.cars
    assert.ok(car[0] >= previous)
    assert.ok(car[0] <= (sequence - 1) * 10)
    assert.ok(Math.abs(car[2] - car[0] - 30) < .0001)
    assert.ok(Math.abs(current.book[0] - car[0] - 20) < .0001)
    if (timestamp >= 240 && timestamp <= 450) assert.ok(car[0] - previous < 8)
    previous = car[0]
    target = current.bufferTargetMs
  }
  assert.ok(target > 75)
  assert.equal(previous, 110)
  assert.equal(playback.sample(8).holding, true)
})

test('a room reset replaces the interpolated car and book together', () => {
  const playback = new DeskDropPlayback()
  playback.push(frame(0, 20), 0)
  playback.push(frame(1, 40), 33)
  playback.sample(16)
  playback.push(frame(2, 230, 1), 66)
  const reset = playback.sample(16)
  assert.equal(reset.reset, 1)
  assert.equal(reset.cars[0][0], 230)
  assert.equal(reset.book[0], 250)
})
