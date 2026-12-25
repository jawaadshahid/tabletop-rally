import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocket } from 'ws'
import { attachRooms } from '../server/rooms.ts'
import { roomPath } from '../src/room-protocol.ts'

test('four-driver rooms coexist at 20 and 30 Hz, including normal development rooms', async t => {
  const server = createServer()
  const closeRooms = attachRooms(server, { experiments: true })
  const clients = []
  const errors = []
  let timer
  t.after(() => {
    clearInterval(timer)
    for (const { ws } of clients) ws.terminate()
    closeRooms()
    server.close()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const host = 'ws://127.0.0.1:' + server.address().port + roomPath
  for (const [i, rate] of [0, 20, 30, 30].entries()) {
    const track = i % 2 ? 'kitchen' : 'desk'
    const code = String(i).padStart(16, '0')
    for (let slot = 0; slot < 4; slot++) {
      const ws = new WebSocket(host + '?room=' + code + '&track=' + track + '&experiment=' + rate)
      const client = { ws, rate, track, slot, samples: [] }
      clients.push(client)
      ws.on('error', error => errors.push(error.message))
      ws.on('message', data => {
        const packet = JSON.parse(data.toString())
        if (!packet.s || packet.s[2] || packet.s[3].length !== 4) return
        client.samples.push({ time: packet.s[0], rate: packet.experiment?.[0] ?? 0,
          bytes: data.length, arrival: performance.now() })
      })
    }
  }
  await Promise.all(clients.map(c => once(c.ws, 'open')))
  let step = 0
  timer = setInterval(() => {
    step++
    for (const { ws, slot } of clients) if (ws.readyState === 1) {
      const left = (Math.floor(step / 12) + slot) % 2 === 0
      ws.send(JSON.stringify({ round: 0, controls: { gas: true, left, right: !left, brake: false } }))
    }
  }, 50)
  await new Promise(resolve => setTimeout(resolve, 5000))
  assert.deepEqual(errors, [])
  for (const { ws, samples, rate, track, slot } of clients) {
    assert.equal(ws.readyState, 1)
    assert.ok(samples.length > 5)
    assert.ok(samples.every(s => s.rate === rate))
    const gaps = samples.slice(1).map((s, i) => s.time - samples[i].time).sort((a, b) => a - b)
    const median = gaps[Math.floor(gaps.length / 2)]
    assert.ok(Math.abs(median - 1000 / (rate || 20)) < 10, String(median))
    if (slot === 0) {
      const elapsed = samples.at(-1).arrival - samples[0].arrival
      const bytes = samples.slice(1).reduce((sum, s) => sum + s.bytes, 0)
      t.diagnostic(`${track} ${rate || 'default'} · ${(gaps.length * 1000 / elapsed).toFixed(1)} Hz · ${(bytes / elapsed).toFixed(1)} kB/s per sampled driver`)
    }
  }
})

test('production ignores requests for experimental broadcasts', async t => {
  const server = createServer()
  const close = attachRooms(server)
  t.after(() => { close(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + roomPath + '?room=1111111111111111&experiment=30')
  t.after(() => ws.terminate())
  const result = await new Promise((resolve, reject) => {
    ws.on('error', reject)
    ws.on('message', data => {
      const wire = JSON.parse(data.toString())
      if (wire.s) resolve(wire)
    })
    ws.on('close', () => reject(new Error('connection closed')))
  })
  assert.equal(result.experiment, undefined)
})
