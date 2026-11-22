import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceLap } from '../server/laps.ts'
import { centerline } from '../src/track.ts'

test('a clockwise circuit counts once and can be repeated', () => {
  const state = { laps: 0, nextGate: 0 }
  const start = centerline.findIndex(({ x, y }) => x >= 712 && y < 320)
  assert.ok(start >= 0)
  for (let lap = 1; lap <= 3; lap++) {
    for (let step = 0; step < centerline.length; step++) {
      const index = (start + step) % centerline.length
      advanceLap(state, centerline[index], centerline[(index + 1) % centerline.length])
    }
    assert.deepEqual(state, { laps: lap, nextGate: 0 })
  }
})

test('crossing the finish early or driving a reverse circuit does not count', () => {
  const state = { laps: 0, nextGate: 0 }
  advanceLap(state, { x: 711, y: 285 }, { x: 713, y: 285 })
  for (let index = centerline.length - 1; index >= 0; index--) {
    advanceLap(state, centerline[(index + 1) % centerline.length], centerline[index])
  }
  assert.equal(state.laps, 0)
  assert.equal(state.nextGate, 0)
})

test('a crossing outside the barriers does not advance progress', () => {
  const state = { laps: 0, nextGate: 0 }
  const gate = centerline[64]
  advanceLap(state, { x: gate.x - 4, y: gate.y + 300 }, { x: gate.x + 4, y: gate.y + 300 })
  assert.equal(state.nextGate, 0)
})
