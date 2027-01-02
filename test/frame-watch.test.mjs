import test from 'node:test'
import assert from 'node:assert/strict'
import { frameWatch } from '../src/garage/frame-watch.ts'

/**
 * The changes of picture asked for in a minute, or longer. `frame` gives each frame's time from its number, the seconds so far
 * and the picture. `hidden` tells which of those times the page was hidden for.
 */
function drive(frame, { seconds = 60, hidden = () => false, saving = false } = {}) {
  const watch = frameWatch(() => saving), changes = []
  let now = 1000, picture = 'sharper', returned = false
  for (let i = 0; now < 1000 + seconds * 1000; i++) {
    const change = watch(now, returned), at = (now - 1000) / 1000
    if (change) {
      changes.push([change, at])
      picture = change
    }
    now += frame(i, at, picture)
    returned = hidden(i)
  }
  return changes
}
const names = changes => changes.map(([change]) => change)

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
  assert.deepEqual(drive((i, at) => i % 120 === 119 ? 5000 : at % 7 < 1 ? 40 : 16.7, { hidden: i => i % 120 === 119 }), [])
  assert.ok(drive(i => i === 100 ? 30000 : 33.3, { hidden: i => i === 100 })[0][1] > 30)
})

test('a long gap nobody explained is one hitch, not a slow phone', () => {
  assert.deepEqual(drive(i => i % 400 === 399 ? 5000 : 16.7), [])
})

test('a phone drawing three frames a second is slow, not hidden', () => {
  for (const took of [260, 300, 600]) {
    const changes = drive((i, at, picture) => picture === 'lighter' ? 16.7 : took)
    assert.deepEqual(names(changes), ['lighter'], took + ' ms a frame')
    assert.ok(changes[0][1] < 15, String(changes[0][1]))
  }
})

test('a phone that slows down after a trial that did not help gets another', () => {
  // Low Power Mode at first, then warm: 20 frames a second sharp, 60 with the lighter picture.
  const changes = drive((i, at, picture) => at < 15 ? 33.3 : picture === 'lighter' ? 16.7 : 50)
  assert.deepEqual(names(changes), ['lighter', 'sharper', 'lighter'])
  assert.ok(changes[2][1] - changes[1][1] >= 20 && changes[2][1] < 40, String(changes[2][1]))
})

test('slow, quick and slow again to the same speed also gets another', () => {
  const changes = drive((i, at, picture) => at < 15 ? 33.3 : at < 25 || picture === 'lighter' ? 16.7 : 33.3)
  assert.deepEqual(names(changes), ['lighter', 'sharper', 'lighter'])
})

test('Low Power Mode is tried once in ten minutes, and nothing makes the picture flip back and forth', () => {
  const seconds = 600
  assert.deepEqual(names(drive(() => 33.3, { seconds })), ['lighter', 'sharper'])
  // Speeds that wander between 60 and 15 frames a second whatever the picture.
  for (const every of [5, 12, 30]) {
    const changes = drive((i, at) => [16.7, 33.3, 50, 25, 66][Math.floor(at / every) % 5], { seconds })
    const trials = changes.filter(([change]) => change === 'lighter').map(([, at]) => at)
    assert.ok(trials.length <= 5, `${trials.length} trials`)
    trials.forEach((at, i) => i && assert.ok(at - trials[i - 1] >= 20, `${at - trials[i - 1]} s apart`))
  }
})

test('a phone known to be saving its battery keeps the sharp picture at 30 frames a second, and still gets the lighter one when slower', () => {
  assert.deepEqual(drive(() => 33.3, { saving: true, seconds: 600 }), [])
  assert.deepEqual(names(drive((i, at, picture) => picture === 'lighter' ? 33.3 : 66.7, { saving: true })), ['lighter'])
})
