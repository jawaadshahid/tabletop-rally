import test from 'node:test'
import assert from 'node:assert/strict'
import { newPair, settingsFor } from '../src/blind-drive.ts'
import { SnapshotTimeline } from '../src/snapshot-timeline.ts'
import { inboundTransit } from '../src/solo-network.ts'

test('counterbalanced choices isolate frequency, buffering or both', () => {
  assert.deepEqual(newPair('combined', () => .1).order, ['baseline', 'combined'])
  assert.deepEqual(newPair('combined', () => .9).order, ['combined', 'baseline'])
  assert.deepEqual(settingsFor('rate'), { hz: 30, responsive: false })
  assert.deepEqual(settingsFor('buffer'), { hz: 20, responsive: true })
  assert.deepEqual(settingsFor('baseline'), { hz: 20, responsive: false })
  assert.deepEqual(settingsFor('combined'), { hz: 30, responsive: true })
})

test('30 Hz injects one spike per second of active snapshots', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const receive = inboundTransit({ readyState: 1 }, 80, 30, 30)
  let seen = 0
  for (let i = 0; i < 30; i++) receive(true, () => seen++)
  t.mock.timers.tick(40)
  assert.equal(seen, 29)
  t.mock.timers.tick(30)
  assert.equal(seen, 30)
})

test('responsive playback grows on starvation, protects sustained gaps, then recovers', () => {
  const clock = new SnapshotTimeline(true)
  let time = 0
  const push = (arrival) => {
    clock.push({ time, round: 0 }, arrival)
    time += 50
    return clock.frame(16).bufferTargetMs
  }
  assert.equal(push(0), 50)
  for (let i = 1; i <= 9; i++) {
    for (let j = 0; j < 10; j++) clock.frame(16)
    assert.ok(push(i * 160) <= 150)
  }
  assert.ok(clock.frame(0).bufferTargetMs > 100)
  for (let i = 1; i <= 360; i++) {
    push(1440 + i * 50)
    clock.frame(34)
  }
  assert.equal(clock.frame(0).bufferTargetMs, 50)
  clock.clear()
  assert.equal(push(22000), 50)
})
