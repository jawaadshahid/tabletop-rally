import test from 'node:test'
import assert from 'node:assert/strict'
import { afterTransit, applyPracticeDefaults, practiceRtt } from '../src/solo-network.ts'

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

test('network launch enables the recommended delay and metrics without changing invites or overrides', () => {
  const launch = (path) => {
    const url = new URL(path, 'http://localhost')
    applyPracticeDefaults(url)
    return url.pathname + url.search + url.hash
  }
  assert.equal(launch('/'), '/?rtt=80&metrics=1')
  assert.equal(launch('/?track=games&rtt=0'), '/?track=games&rtt=0&metrics=1')
  assert.equal(launch('/?metrics=0'), '/?metrics=0&rtt=80')
  assert.equal(launch('/?room=abc#create'), '/?room=abc#create')
})

import { inboundTransit, practiceJitter } from '../src/solo-network.ts'

test('jitter requires a development practice room and a bounded integer', () => {
  const parse = (query, dev = true) => practiceJitter(new URL('http://localhost/?' + query), dev)
  assert.equal(parse('rtt=0&jitter=250'), 250)
  assert.equal(parse('rtt=80&jitter=30', false), 0)
  for (const query of ['jitter=30', 'rtt=0&room=x&jitter=30', 'rtt=0&jitter=251', 'rtt=0&jitter=-1'])
    assert.equal(parse(query), 0)
})

test('jitter delays snapshot 20, preserves order across a burst and drops stale traffic', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const socket = { readyState: 1 }, seen = []
  const receive = inboundTransit(socket, 80, 95)
  receive(false, () => seen.push('slot'))
  for (let i = 1; i <= 20; i++) receive(true, () => seen.push(i))
  t.mock.timers.tick(50)
  assert.equal(seen.at(-1), 19)
  receive(true, () => seen.push(21))
  t.mock.timers.tick(84)
  assert.equal(seen.at(-1), 19)
  t.mock.timers.tick(1)
  assert.deepEqual(seen.slice(-2), [20, 21])
  receive(true, () => seen.push(22))
  socket.readyState = 3
  t.mock.timers.tick(100)
  assert.equal(seen.at(-1), 21)
})
