import test from 'node:test'
import assert from 'node:assert/strict'
import { SteeringClock } from '../src/steering-timing.ts'
import { PlaytestMetrics } from '../src/playtest-metrics.ts'

test('each probe times the first application and broadcast only', () => {
  const clock = new SteeringClock()
  clock.receive(1, 100)
  assert.equal(clock.sample(102), undefined)
  clock.receive(2, 103)
  clock.apply(107)
  clock.receive(2, 110)
  clock.apply(115)
  assert.deepEqual(clock.sample(145), [2, 4, 38])
  assert.equal(clock.sample(195), undefined)
})

test('confirmed steering separates server, transit and playback across clock origins', t => {
  const element = { setAttribute() {}, append() {}, addEventListener() {}, classList: { add() {} } }
  globalThis.document = { createElement: () => element, querySelector: () => element }
  t.after(() => { delete globalThis.document })
  const metrics = new PlaytestMetrics()
  metrics.pointer(-1, 88)
  const probe = metrics.steering({ left: true, right: false, steering: -.5 }, 100)
  metrics.received(probe, [probe, 4, 36], 220)
  metrics.received(probe, undefined, 270)
  metrics.frame(false, 75, probe, 300)
  metrics.frame(false, 75, probe, 316)
  metrics.setFinished(true)
  for (const [row, ms] of [['Touch → send', 12], ['Est. RTT', 80], ['Input → tick', 4],
    ['Tick → send', 36], ['Arrival → frame', 80], ['Steering', 200]]) {
    assert.match(metrics.finishedReport, new RegExp(row + ': +'+ ms + ' avg / ' + ms + ' max ms \\(n=1\\)'))
  }
  assert.match(metrics.finishedReport, /Steer p95 \/ p99: 200 \/ 200 ms/)
  metrics.setFinished(false)
  metrics.reset(400)
  metrics.received(probe, [probe, 4, 36], 420)
  metrics.frame(false, 75, probe, 450)
  metrics.setFinished(true)
  assert.match(metrics.finishedReport, /Est. RTT: +waiting for samples/)
  assert.match(metrics.finishedReport, /Steer p95 \/ p99: — \/ — ms/)
})

test('visual coasting stays counted in raw holds and resets between measurements', t => {
  const element = { setAttribute() {}, append() {}, addEventListener() {}, classList: { add() {} } }
  globalThis.document = { createElement: () => element, querySelector: () => element }
  t.after(() => { delete globalThis.document })
  const metrics = new PlaytestMetrics()
  metrics.frame(false, 75, undefined, 0)
  metrics.frame(true, 75, undefined, 16, true)
  metrics.frame(true, 75, undefined, 32, false)
  metrics.setFinished(true)
  assert.match(metrics.finishedReport, /Playback hold: ~32 ms \/ 2 frames/)
  assert.match(metrics.finishedReport, /Coasting: +1 of 2 frames/)
  metrics.setFinished(false)
  metrics.reset(45)
  metrics.setFinished(true)
  assert.match(metrics.finishedReport, /Coasting: +0 of 0 frames/)
})
