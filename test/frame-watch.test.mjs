import test from 'node:test'
import assert from 'node:assert/strict'
import { frameWatch } from '../src/garage/frame-watch.ts'

/** The changes of picture asked for in a minute. `frame` gives each frame's time from its number, the seconds so far and the picture. */
function drive(frame) {
  const watch = frameWatch(), changes = []
  let now = 1000, picture = 'sharper'
  for (let i = 0; now < 61000; i++) {
    const change = watch(now), at = (now - 1000) / 1000
    if (change) {
      changes.push([change, at])
      picture = change
    }
    now += frame(i, at, picture)
  }
  return changes
}

test('a phone keeping up is left alone, at 60, 50 or 120 frames a second', () => {
  for (const took of [16.7, 20, 8.3]) assert.deepEqual(drive(() => took), [])
})

test('a slow phone gets the lighter picture within ten seconds, and keeps it when it helps', () => {
  for (const lighter of [16.7, 25]) {
    const changes = drive((i, at, picture) => picture === 'lighter' ? lighter : i % 3 ? 33.3 : 25)
    assert.equal(changes.length, 1)
    assert.equal(changes[0][0], 'lighter')
    assert.ok(changes[0][1] > 5 && changes[0][1] < 10, String(changes[0][1]))
  }
})

test('Low Power Mode holds every picture to 30 frames a second, so the sharp one comes back', () => {
  const changes = drive(() => 33.3)
  assert.deepEqual(changes.map(([change]) => change), ['lighter', 'sharper'])
  assert.ok(changes[1][1] - changes[0][1] < 3.5)
})

test('hitches, slow loading and one short slow spell do not count', () => {
  assert.deepEqual(drive(i => i % 20 ? 16.7 : 120), [])
  assert.deepEqual(drive((i, at) => at < 3 ? 60 : 16.7), [])
  assert.deepEqual(drive((i, at) => at > 20 && at < 22 ? 40 : 16.7), [])
})

test('coming back from a locked phone starts the watch afresh', () => {
  assert.deepEqual(drive((i, at) => i % 120 === 119 ? 5000 : at % 7 < 1 ? 40 : 16.7), [])
  assert.ok(drive(i => i === 100 ? 30000 : 33.3)[0][1] > 30)
})
