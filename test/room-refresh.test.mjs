import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { decodeSnapshot } from '../src/room-protocol.ts'
import { carCount } from '../src/car-bounds.ts'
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

test('voice signalling stays between opted-in drivers and drops the old connection on refresh', { timeout: 4500 }, async t => {
  const env = process.env
  process.env = { ...env, CLOUDFLARE_TURN_KEY_ID: 'test-id', CLOUDFLARE_TURN_API_TOKEN: 'secret-key' }
  t.after(() => { process.env = env })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => Response.json({ iceServers: [
    { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'driver-' + calls++, credential: 'short-lived' },
  ] }))
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const host = new WebSocket(url, 'a'.repeat(32))
  await nextMessage(host, msg => msg.slot === 0)
  const guest = new WebSocket(url, 'b'.repeat(32))
  await nextMessage(guest, msg => msg.slot === 1)
  const send = (socket, message) => socket.send(JSON.stringify(message))
  const silent = []
  guest.on('message', data => {
    const message = JSON.parse(data)
    if (message.voice) silent.push(message)
  })
  const hostJoined = nextMessage(host, msg => msg.voice === 'roster')
  send(host, { voice: 'join' })
  const first = await hostJoined
  assert.deepEqual(first.slots, [0])
  assert.equal(first.iceServers.at(-1).username, 'driver-0')
  assert.ok(!JSON.stringify(first).includes('secret-key'))
  const updated = nextMessage(host, msg => msg.voice === 'roster')
  const signal = { type: 'offer', sdp: 'v=0' }
  send(host, { voice: 'signal', to: 1, signal })
  const guestJoined = nextMessage(guest, msg => msg.voice === 'roster')
  send(guest, { voice: 'join' })
  const second = await guestJoined
  assert.deepEqual(second.slots, [0, 1])
  assert.equal(second.iceServers.at(-1).username, 'driver-1')
  assert.deepEqual((await updated).iceServers, first.iceServers)
  assert.equal(calls, 2)
  assert.equal(silent.length, 1)
  const forwarded = nextMessage(guest, msg => msg.voice === 'signal')
  send(host, { voice: 'signal', to: 1, from: 2, signal })
  assert.deepEqual(await forwarded, { voice: 'signal', from: 0, signal })
  const hostRefreshed = nextMessage(guest, msg => msg.voice === 'roster')
  const replacement = new WebSocket(url, 'a'.repeat(32))
  assert.equal((await nextMessage(replacement, msg => 'slot' in msg)).slot, 0)
  assert.deepEqual((await hostRefreshed).slots, [1])
})

for (const track of ['desk', 'garage']) test(track + ' four room clients race and reconnect with shared 3D state', { timeout: 8500 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const keys = [...'abcd'].map(letter => letter.repeat(32))
  const peers = []
  for (const [slot, key] of keys.entries()) {
    const peer = new WebSocket(url, key)
    assert.equal((await nextMessage(peer, msg => 'slot' in msg)).slot, slot)
    peers.push(peer)
  }
  const [host, guest] = peers
  const lobby = await nextMessage(host, msg => msg.players?.length === 4)
  const send = (peer, command) => peer.send(JSON.stringify(command))
  const selected = nextMessage(host, msg => msg.deskProps !== undefined && (msg.race.setup.track ?? 'desk') === track)
  send(host, { action: 'track', track, revision: lobby.race.setup.revision })
  const { race: { setup: { revision } } } = await selected
  send(guest, { model: carCount - 1 })
  send(guest, { model: carCount })       // past the end of the list: refused
  const everyoneReady = nextMessage(host, msg => msg.race?.setup.ready.length === 3)
  for (const peer of peers.slice(1)) send(peer, { action: 'ready', ready: true, revision })
  await everyoneReady
  const racing = nextMessage(host, msg => msg.race?.phase === 'racing')
  send(host, { action: 'start', revision })
  const opening = await racing
  assert.equal(opening.players.find(p => p.slot === 1).model, carCount - 1)
  assert.ok(opening.players.every(player => (track === 'garage' ? player.car.z === 0 : player.car.z > 0) && player.desk.phase === 'surface'))
  assert.deepEqual(opening.deskProps, [])
  const moving = msg => msg.players?.some(({ slot, car }) => slot === 0 && Math.hypot(car.vx, car.vy) > 10)
  const driving = [host, guest].map(peer => nextMessage(peer, moving))
  send(host, { round: opening.round, controls: { gas: true, brake: false, left: false, right: false } })
  const [a, b] = await Promise.all(driving)
  assert.equal(a.time, b.time)
  assert.deepEqual(a.players, b.players)
  if (track === 'garage') {
    assert.ok(a.garage)
    assert.deepEqual(a.garage, b.garage)
  }
  const resumed = new WebSocket(url, keys[1])
  assert.equal((await nextMessage(resumed, msg => 'slot' in msg)).slot, 1)
  const rejoined = await nextMessage(resumed, msg => msg.race?.phase === 'racing')
  assert.equal(rejoined.round, opening.round)
  assert.equal(rejoined.players.find(p => p.slot === 1).model, carCount - 1)
  assert.deepEqual(rejoined.deskProps, [])
})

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

test('a full room can switch to Elimination, start and reload an occupied slot', { timeout: 7000 }, async t => {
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
  const hostUpdate = nextMessage(peers[0], message => message.race?.setup.mode === 'elimination')
  peers[0].send(JSON.stringify({ action: 'mode', mode: 'elimination', revision: snapshot.race.setup.revision }))
  let revision = (await hostUpdate).race.setup.revision
  // Configure different allocations and receive them on a guest socket.
  for (const [driverSlot, lives] of [[0, 1], [1, 5], [2, 10]]) {
    const updated = nextMessage(peers[1], message => message.race?.setup.startingLivesBySlot?.[driverSlot] === lives)
    peers[0].send(JSON.stringify({ action: 'lives', driverSlot, lives, revision }))
    revision = (await updated).race.setup.revision
  }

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
  assert.equal(resumed.race.mode, 'elimination')
  assert.deepEqual(resumed.race.lives, [1, 5, 10, 3])
  assert.deepEqual(resumed.race.setup.startingLivesBySlot, { 0: 1, 1: 5, 2: 10 })

  // Permanent departure clears the old slot's settings; replacement starts on default.
  const departed = nextMessage(peers[0], msg => msg.race?.phase === 'practice' && msg.players?.length === 3)
  replacement.close(1000, 'Left room')
  assert.deepEqual((await departed).race.setup.startingLivesBySlot, { 0: 1, 1: 5 })
  const newcomer = new WebSocket(url, 'e'.repeat(32))
  assert.equal((await nextMessage(newcomer, msg => 'slot' in msg)).slot, 2)
  const rejoined = await nextMessage(newcomer, msg => msg.players?.length === 4)
  assert.deepEqual(rejoined.race.setup.startingLivesBySlot, { 0: 1, 1: 5 })
})

test('an unexpected disconnect preserves the race and the reserved driver can rejoin', { timeout: 5000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const host = new WebSocket(url, 'a'.repeat(32))
  await nextMessage(host, message => message.slot === 0)
  const key = 'b'.repeat(32)
  const guest = new WebSocket(url, key)
  await nextMessage(guest, message => message.slot === 1)
  const inLobby = await nextMessage(host, message => message.players?.length === 2)
  const revision = inLobby.race.setup.revision
  const ready = nextMessage(host, message => message.race?.setup.ready.includes(1))
  guest.send(JSON.stringify({ action: 'ready', ready: true, revision }))
  await ready
  const countdown = nextMessage(host, message => message.race?.phase === 'countdown')
  host.send(JSON.stringify({ action: 'start', revision }))
  const started = await countdown

  const away = nextMessage(host, message => message.players?.[1].reconnecting)
  guest.terminate()
  assert.equal((await away).round, started.round)

  const replacement = new WebSocket(url, key)
  assert.equal((await nextMessage(replacement, message => 'slot' in message)).slot, 1)
  const resumed = await nextMessage(replacement, message => message.players?.length === 2)
  assert.equal(resumed.players[1].reconnecting, undefined)
  assert.equal(resumed.round, started.round)
  assert.equal(resumed.race.phase, 'countdown')

  const lobby = nextMessage(host, message => message.race?.phase === 'practice')
  replacement.close(1000, 'Left room')
  assert.equal((await lobby).race.interrupted, true)
})

test('a new room inherits the solo track and ignores conflicting guest choices', { timeout: 5000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=`
  for (const [i, track] of ['games', 'desk', 'invalid'].entries()) {
    const room = url + String(i).repeat(16)
    const host = new WebSocket(room + '&track=' + track)
    const initial = await nextMessage(host, msg => msg.race)
    const expected = track === 'games' ? 'games' : 'desk'
    assert.equal(initial.race.setup.track ?? 'desk', expected)
    const guest = new WebSocket(room + '&track=' + (expected === 'desk' ? 'games' : 'desk'))
    const joined = await nextMessage(guest, msg => msg.players?.length === 2)
    assert.equal(joined.race.setup.track ?? 'desk', expected)
    assert.equal(joined.race.setup.revision, initial.race.setup.revision + 1)
  }
})

test('all room clients receive the same negotiated boundary; resize and reconnect cannot change an active round', { timeout: 7000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const host = new WebSocket(url, 'a'.repeat(32))
  await nextMessage(host, msg => msg.slot === 0)
  const guest = new WebSocket(url, 'b'.repeat(32))
  const lobby = nextMessage(host, msg => msg.players?.length === 2)
  await nextMessage(guest, msg => msg.slot === 1)
  const { race: { setup } } = await lobby
  const send = (socket, message) => socket.send(JSON.stringify(message))
  send(host, { viewport: { width: 840, height: 280 } })
  const selected = nextMessage(host, msg => msg.race?.setup.mode === 'elimination')
  send(host, { action: 'mode', mode: 'elimination', revision: setup.revision })
  const { race: { setup: { revision } } } = await selected
  send(guest, { viewport: { width: 280, height: 840 } })
  // A malformed follow-up must not replace the valid report.
  send(guest, { viewport: { width: 0, height: 1000 } })
  const ready = nextMessage(host, msg => msg.race?.setup.ready.includes(1))
  send(guest, { action: 'ready', ready: true, revision })
  await ready
  const opening = [host, guest].map(peer => nextMessage(peer, msg => msg.race?.phase === 'countdown'))
  send(host, { action: 'start', revision })
  const [a, b] = await Promise.all(opening)
  assert.deepEqual(a.race.camera.boundary, { width: 570, height: 570 })
  assert.deepEqual(a.race.camera.boundary, b.race.camera.boundary)
  send(guest, { viewport: { width: 840, height: 280 } })
  const racing = await nextMessage(host, msg => msg.race?.phase === 'racing')
  assert.equal(racing.round, a.round)
  assert.deepEqual(racing.race.camera.boundary, a.race.camera.boundary)
  const replacement = new WebSocket(url, 'b'.repeat(32))
  await nextMessage(replacement, msg => msg.slot === 1)
  send(replacement, { viewport: { width: 840, height: 280 } })
  const rejoined = await nextMessage(replacement, msg => msg.race?.phase === 'racing')
  assert.equal(rejoined.round, a.round)
  assert.deepEqual(rejoined.race.camera.boundary, a.race.camera.boundary)
})
