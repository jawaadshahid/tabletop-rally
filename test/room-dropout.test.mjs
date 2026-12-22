// A phone's Wi-Fi going away and coming back, with the page's own connection code behind a line that can go dead.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { connect, createServer as createLine } from 'node:net'
import test from 'node:test'
import { WebSocket as Friend } from 'ws'
import { attachRooms } from '../server/rooms.ts'

globalThis.sessionStorage ??= { getItem: () => null, setItem() {} }

/** A server and a line to it. A dead line stays open, but carries nothing, as with a phone out of range. */
async function setup(t) {
  const server = createServer(), closeRooms = attachRooms(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address(), ends = new Set()
  let dead = false
  const line = createLine(near => {
    const far = connect(port, '127.0.0.1')
    const link = { dead }
    ends.add({ near, far, link })
    near.on('data', data => { if (!link.dead) far.write(data) })
    far.on('data', data => { if (!link.dead) near.write(data) })
    for (const [a, b] of [[near, far], [far, near]]) {
      a.on('error', () => {})
      a.on('close', () => { if (!link.dead) b.destroy() })
    }
  })
  line.listen(0, '127.0.0.1')
  await once(line, 'listening')
  t.after(() => {
    for (const { near, far } of ends) { near.destroy(); far.destroy() }
    closeRooms(); line.close(); server.close()
  })
  globalThis.location = new URL(`http://127.0.0.1:${line.address().port}/garage-shed.html`)
  return { port, cut() { dead = true; for (const { link } of ends) link.dead = true }, mend() { dead = false } }
}
const until = async check => { while (!check()) await new Promise(resolve => setTimeout(resolve, 20)) }

test('a driver whose Wi-Fi goes dead notices, and gets the same place back', { timeout: 25_000 }, async t => {
  const { OnlineRoom } = await import('../src/online-room.ts')
  const wifi = await setup(t)
  let update = {}
  const room = new OnlineRoom('0123456789abcde1', 'Sam', next => { update = next }, undefined, 'garage', true)
  t.after(() => room.leave())
  await until(() => update.snapshot?.players[0].name === 'Sam')
  wifi.cut()
  await until(() => update.reconnecting)
  assert.equal(update.message, 'Reconnecting…')
  await new Promise(resolve => setTimeout(resolve, 1500))
  assert.ok(update.reconnecting, 'still trying')
  wifi.mend()
  await until(() => update.snapshot && !update.reconnecting)
  assert.equal(update.slot, 0)
  assert.equal(update.snapshot.players.length, 1)
})

test('a latecomer waits for the race to end and then joins', { timeout: 20_000 }, async t => {
  const { OnlineRoom } = await import('../src/online-room.ts')
  const { port } = await setup(t)
  const friends = []
  for (const key of 'ab') {
    const friend = new Friend(`ws://127.0.0.1:${port}/rally-room?room=0123456789abcde2&track=garage`, key.repeat(32))
    friends.push(friend)
    await once(friend, 'message')
  }
  const send = message => friends.forEach(friend => friend.send(JSON.stringify(message)))
  let race
  friends[0].on('message', data => { race = JSON.parse(data) })
  for (const revision of Array(12).keys()) send({ action: 'ready', ready: true, revision })
  await new Promise(resolve => setTimeout(resolve, 200))
  for (const revision of Array(12).keys()) friends[0].send(JSON.stringify({ action: 'start', revision }))
  await new Promise(resolve => setTimeout(resolve, 200))
  let update = {}
  const room = new OnlineRoom('0123456789abcde2', 'Sam', next => { update = next }, undefined, 'garage', true)
  t.after(() => room.leave())
  await until(() => update.message?.startsWith('Race in progress'))
  assert.ok(race)
  friends[1].close(1000, 'Left room')   // one driver left: back to the lobby
  await until(() => update.snapshot)
  assert.equal(update.slot, 1)
})
