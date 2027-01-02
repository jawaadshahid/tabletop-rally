import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { attachRooms } from '../server/rooms.ts'
import { decodeSnapshot } from '../src/room-protocol.ts'
async function lobby(t, n, dev = true) {
  const prior = process.env.LEDGE_BATTLE
  delete process.env.LEDGE_BATTLE
  const server = createServer(),
    stop = attachRooms(server, dev)
  if (prior !== undefined) process.env.LEDGE_BATTLE = prior
  const sockets = []
  t.after(() => {
    for (const s of sockets) s.terminate()
    stop()
    server.close()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'ws://127.0.0.1:' + server.address().port + '/rally-room?room=abcdefab12345678'
  async function join(i) {
    const socket = new WebSocket(url, String(i + 1).repeat(32))
    sockets[i] = socket
    await once(socket, 'open')
  }
  for (let i = 0; i < n; i++) await join(i)
  const read = async (check) => {
    for (;;) {
      const [raw] = await once(sockets[0], 'message')
      const wire = JSON.parse(raw)
      if (wire.s) {
        const s = decodeSnapshot(wire)
        if (check(s)) return s
      }
    }
  }
  const send = (i, revision, action, extra = {}) => sockets[i].send(JSON.stringify({ action, revision, ...extra }))
  const s = await read((s) => s.players.length === n)
  send(0, s.race.setup.revision, 'mode', { mode: 'battle' })
  return { join, read, send, sockets }
}
for (const n of [2, 3, 4])
  test('Battle with ' + n + ' human connections: ready, reconnect, forfeit', { timeout: 30000 }, async (t) => {
    const { join, read, send, sockets } = await lobby(t, n)
    const s = await read((s) => s.race.setup.mode === 'battle'),
      rev = s.race.setup.revision
    send(0, rev, 'computers', { count: 1 })
    for (let i = 1; i < n; i++) send(i, rev, 'ready', { ready: true })
    await read((s) => s.race.setup.ready.length === n - 1)
    send(0, rev, 'start')
    const first = await read((s) => s.race.phase === 'racing')
    assert.deepEqual(first.race.lives, Array(n).fill(3))
    send(1, rev, 'fire', { round: first.round, seq: 1 })
    await read((s) => s.battle?.ack[1] === 1)
    sockets[1].terminate()
    await read((s) => s.players.some((p) => p.reconnecting))
    await join(1)
    const next = await read((s) => !s.players.some((p) => p.reconnecting))
    assert.equal(next.battle.ack[1], 1)
    for (let i = n - 1; i > 0; i--) {
      sockets[i].close(1000, 'Left room')
      const left = await read((s) => s.players.length === i)
      assert.equal(left.race.lives[i], 0)
      assert.equal(left.race.phase, i === 1 ? 'finished' : 'racing')
    }
  })
test('public server ignores battle and debug requests by default', { timeout: 15000 }, async (t) => {
  const { send, read } = await lobby(t, 2, false)
  send(0, 2, 'debug', { tick: 100000 })
  const s = await read(() => true)
  assert.equal(s.race.setup.mode, 'laps')
  assert.equal(s.battle, undefined)
})
