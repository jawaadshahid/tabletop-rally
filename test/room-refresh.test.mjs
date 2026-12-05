import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { decodeSnapshot } from '../src/room-protocol.ts'
import { attachRooms } from '../server/rooms.ts'

function nextMessage(socket, matches) {
  return new Promise(resolve => {
    const listener = data => {
      const wire = JSON.parse(data.toString())
      const message = 's' in wire ? decodeSnapshot(wire) : wire
      if (!matches(message)) return
      socket.off('message', listener)
      resolve(message)
    }
    socket.on('message', listener)
  })
}

test('refresh reclaims an occupied slot without removing the other driver', { timeout: 5000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const key = 'a'.repeat(32)
  const first = new WebSocket(url, key)
  assert.equal((await nextMessage(first, message => 'slot' in message)).slot, 0)
  first.send(JSON.stringify({ name: 'Driver One' }))
  const second = new WebSocket(url, 'b'.repeat(32))
  assert.equal((await nextMessage(second, message => 'slot' in message)).slot, 1)

  const oldClosed = once(first, 'close')
  const replacement = new WebSocket(url, key)
  assert.equal((await nextMessage(replacement, message => 'slot' in message)).slot, 0)
  await oldClosed
  const snapshot = await nextMessage(replacement, message => 'players' in message)
  assert.deepEqual(snapshot.players.map(player => player.slot), [0, 1])
  assert.equal(snapshot.players[0].name, 'Driver One')
  assert.equal(snapshot.idle, true)
  assert.equal(second.readyState, WebSocket.OPEN)
  const renamed = nextMessage(second, message => message.players?.some(player => player.name === 'New Name'))
  replacement.send(JSON.stringify({ name: 'New Name' }))
  assert.equal((await renamed).players[0].name, 'New Name')
  const driving = nextMessage(second, message => message.idle === false && message.players?.[0].car.vx > 0)
  replacement.send(JSON.stringify({
    round: snapshot.round,
    controls: { gas: true, brake: false, left: false, right: false },
  }))
  assert.equal((await driving).race.phase, 'practice')
})

test('a full lap room admits four drivers and reloads an occupied slot', { timeout: 7000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const peers = []
  for (const [slot, letter] of [...'abcd'].entries()) {
    const peer = new WebSocket(url, letter.repeat(32))
    assert.equal((await nextMessage(peer, message => 'slot' in message)).slot, slot)
    peers.push(peer)
  }
  assert.equal((await once(new WebSocket(url, 'e'.repeat(32)), 'close'))[0], 4001)
  const snapshot = await nextMessage(peers[0], message => message.players?.length === 4)
  const revision = snapshot.race.setup.revision
  const hostUpdate = nextMessage(peers[0], message => message.race?.setup.revision === revision)
  peers[0].send(JSON.stringify({ action: 'mode', mode: 'elimination', revision }))
  assert.equal((await hostUpdate).race.setup.mode, 'laps')

  const allReady = nextMessage(peers[0], message => message.race?.setup.ready.length === 3)
  for (const peer of peers.slice(1)) peer.send(JSON.stringify({ action: 'ready', ready: true, revision }))
  await allReady
  const countdown = nextMessage(peers[0], message => message.race?.phase === 'countdown')
  peers[0].send(JSON.stringify({ action: 'start', revision }))
  await countdown
  assert.equal((await once(new WebSocket(url, 'e'.repeat(32)), 'close'))[0], 4002)

  const oldClosed = once(peers[2], 'close')
  const replacement = new WebSocket(url, 'c'.repeat(32))
  assert.equal((await nextMessage(replacement, message => 'slot' in message)).slot, 2)
  await oldClosed
  const resumed = await nextMessage(replacement, message => message.players?.length === 4)
  assert.deepEqual(resumed.players.map(player => player.slot), [0, 1, 2, 3])
  assert.equal(resumed.race.phase, 'countdown')
})
