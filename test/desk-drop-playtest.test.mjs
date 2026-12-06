import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import WebSocket from 'ws'
import { attachDeskDropPlaytest } from '../server/desk-drop-playtest.ts'
import { createPropWorld } from '../server/desk-drop-props.ts'
import { labCar, stepLabCar } from '../src/desk-drop-lab-physics.ts'
import { playtestPath } from '../src/desk-drop-playtest-protocol.ts'

test('two PlayCanvas physics rooms keep independent book poses', () => {
  const a = createPropWorld(), b = createPropWorld()
  try {
    const car = labCar(65, -37)
    for (let i = 0; i < 145; i++) {
      stepLabCar(car, { gas: true, brake: false, left: false, right: false })
      a.step([car])
      b.step([])
    }
    assert.ok(a.pose()[0] > 265)
    assert.ok(Math.abs(b.pose()[0] - 186) < 2)
    a.reset()
    assert.ok(Math.abs(a.pose()[0] - 186) < 2)
  } finally {
    a.destroy()
    b.destroy()
  }
})

test('both clients receive the same server-simulated book and car positions', { timeout: 8000 }, async () => {
  const server = createServer()
  const closePlaytest = attachDeskDropPlaytest(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'ws://127.0.0.1:' + server.address().port + playtestPath + '?room=0123456789abcdef'
  const frames = [new Map(), new Map()]
  const sockets = frames.map(received => {
    const socket = new WebSocket(url)
    socket.on('message', payload => {
      const frame = JSON.parse(payload)
      received.set(frame.sequence, frame)
    })
    return socket
  })
  await Promise.all(sockets.map(socket => once(socket, 'open')))
  const gas = setInterval(() => sockets[0].send('1'), 35)
  try {
    let observed
    for (let i = 0; i < 80 && !observed; i++) {
      observed = [...frames[0].values()].find(frame => frame.book[0] > 250 && frames[1].has(frame.sequence))
      if (!observed) await sleep(35)
    }
    assert.ok(observed, 'driver moved the book on the server')
    assert.equal(observed.slot, 0)
    const other = frames[1].get(observed.sequence)
    assert.equal(other.slot, 1)
    assert.deepEqual(observed.book, other.book)
    assert.deepEqual(observed.cars, other.cars)
    assert.equal(observed.cars.filter(Boolean).length, 2)
  } finally {
    clearInterval(gas)
    closePlaytest()
    await new Promise(resolve => server.close(resolve))
  }
})
