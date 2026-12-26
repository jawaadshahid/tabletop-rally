import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocket } from 'ws'
import { attachRooms } from '../server/rooms.ts'
import { roomPath } from '../src/room-protocol.ts'
import { DeliveryTrace } from '../src/delivery-trace.ts'
import { afterTransit, inboundTransit } from '../src/solo-network.ts'
import { scriptedInput } from '../src/delivery-test.ts'

async function fixture(t, enabled) {
  const server = createServer()
  const close = attachRooms(server, { delivery: enabled })
  const clients = []
  t.after(() => {
    for (const ws of clients) ws.terminate()
    close()
    server.close()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return (id, diagnostic = true) => {
    const code = String(id).padStart(16, '0')
    const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + roomPath +
      '?track=desk&room=' + code + (diagnostic ? '&delivery=1' : ''))
    clients.push(ws)
    return ws
  }
}

function firstSnapshot(ws) {
  return new Promise((resolve, reject) => {
    ws.on('error', reject)
    ws.on('close', () => reject(new Error('closed before first snapshot')))
    ws.on('message', bytes => {
      const message = JSON.parse(bytes.toString())
      if (message.s) resolve(message)
    })
  })
}

test('server opt-in and new-room isolation are both required', { timeout: 15000 }, async t => {
  const disabled = await fixture(t, false)
  assert.equal((await firstSnapshot(disabled(1))).delivery, undefined)
  const open = await fixture(t, true)
  assert.equal((await firstSnapshot(open(1, false))).delivery, undefined)
  assert.equal((await once(open(1), 'close'))[0], 4001)
  const packet = await firstSnapshot(open(2))
  assert.ok(packet.delivery.every(Number.isFinite))
  assert.equal((await once(open(2, false), 'close'))[0], 4001)
})

test('real loopback rooms record the two emulator legs at 0 and 80 ms', { timeout: 20000 }, async t => {
  const open = await fixture(t, true)
  for (const delay of [0, 80]) {
    const ws = open(delay)
    const trace = new DeliveryTrace(delay)
    const receive = inboundTransit(ws, delay, 0)
    await firstSnapshot(ws)
    const start = performance.now()
    trace.begin(start)
    ws.on('message', bytes => {
      const raw = performance.now()
      const message = JSON.parse(bytes.toString())
      const queued = performance.now()
      if (message.s) receive(true, () => trace.snapshot(message.delivery, message.s[2], raw, queued,
        performance.now(), performance.now()))
    })
    const timer = setInterval(() => {
      const now = performance.now()
      afterTransit(ws, delay, () => {
        trace.input(now, performance.now())
        ws.send(JSON.stringify({ round: 0, controls: scriptedInput(now - start) }))
      })
    }, 50)
    try {
      await new Promise(resolve => setTimeout(resolve, 3000))
    } finally {
      clearInterval(timer)
      ws.terminate()
    }
    const report = trace.finish(performance.now())
    assert.ok(report.activeIntervals > 5)
    assert.ok(report.inboundDelay.mean >= delay / 2 - 2)
    assert.ok(report.outboundDelay.mean >= delay / 2 - 2)
    t.diagnostic(`Delivery +${delay} ms · ${report.activeIntervals} intervals · mean send / raw / playback gaps ${report.serverSend.mean} / ${report.rawDispatch.mean} / ${report.playbackArrival.mean} ms · inbound / outbound timers ${report.inboundDelay.mean} / ${report.outboundDelay.mean} ms`)
  }
})
