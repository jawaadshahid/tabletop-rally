import test from 'node:test'
import assert from 'node:assert/strict'
import { afterTransit, practiceRtt } from '../src/solo-network.ts'

test('network practice requires explicit valid development solo settings', () => {
  const parse = (value, dev = true) => practiceRtt(new URL('http://localhost/?' + value), dev)
  for (const query of ['', 'rtt=', 'rtt=-10', 'rtt=501', 'rtt=1e2', 'rtt=50&room=abc', 'room=&rtt=0'])
    assert.equal(parse(query), undefined)
  assert.equal(parse('rtt=100', false), undefined)
  for (const delay of [0, 80, 500]) assert.equal(parse('rtt=' + delay), delay)
})

test('two ordered legs add one RTT and disconnect drops queued traffic', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const socket = { readyState: 1 }, seen = []
  const send = (msg, delay = 80) => afterTransit(socket, delay, () => seen.push(msg))
  send('baseline', 0)
  send('brake')
  send('gas')
  t.mock.timers.tick(39)
  assert.deepEqual(seen, ['baseline'])
  t.mock.timers.tick(1)
  assert.deepEqual(seen, ['baseline', 'brake', 'gas'])
  send('snapshot')
  t.mock.timers.tick(40)
  assert.equal(seen.at(-1), 'snapshot')
  send('stale')
  socket.readyState = 3
  t.mock.timers.tick(40)
  assert.equal(seen.at(-1), 'snapshot')
})
