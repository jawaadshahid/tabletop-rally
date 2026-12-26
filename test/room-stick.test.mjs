import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { attachRooms, startRace, stepRoom } from '../server/rooms.ts'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { decodeSnapshot, idleControls } from '../src/room-protocol.ts'

const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle))

function race(track, mode) {
  const drivers = [0, 1].map(slot => ({ slot, controls: idleControls, inputExpires: 0 }))
  const room = { players: new Map(drivers.map(driver => [driver.slot, driver])), round: 0,
    setup: { track, mode, revision: 0, ready: [] } }
  startRace(room, 0, mode)
  return { room, driver: drivers[0] }
}

for (const track of Object.keys(courses)) {
  for (const mode of ['laps', 'elimination']) {
    test(`the server steers to the stick's aim: ${track}, ${mode}`, () => {
      const { room, driver } = race(track, mode)
      let tick = room.startTick
      const aim = turned(driver.car.heading + .4)
      driver.controls = { ...idleControls, gas: true, aim }
      driver.inputExpires = Infinity
      for (let i = 0; i < .6 / fixedStep; i++) stepRoom(room, tick++)
      assert.equal(room.phase, 'racing')
      assert.ok(Math.abs(turned(aim - driver.car.heading)) < .08, `off by ${turned(aim - driver.car.heading)}`)
    })
  }
}

test('a thumb held one way does not weave, however late the driver sees the car', () => {
  const { room, driver } = race('nursery', 'laps')
  let tick = room.startTick, swings = 0, side = 0
  const aim = turned(driver.car.heading + .4)
  // The aim is a place to face, not a correction, so delay only moves when it starts.
  driver.inputExpires = Infinity
  for (let i = 0; i < 1 / fixedStep; i++) {
    driver.controls = i < .2 / fixedStep ? { ...idleControls, gas: true } : { ...idleControls, gas: true, aim }
    stepRoom(room, tick++)
    const off = turned(aim - driver.car.heading), now = Math.abs(off) < .03 ? 0 : Math.sign(off)
    if (now && side && now !== side) swings++
    side = now || side
  }
  assert.equal(swings, 0)
})

test('a room takes an aim over the wire, still takes the bar, and refuses a bad aim', { timeout: 6000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?track=nursery&room=`
  const drive = (code, controls, enough) => new Promise((resolve, reject) => {
    const socket = new WebSocket(url + code)
    let start
    socket.on('close', status => resolve(status))
    socket.on('error', reject)
    socket.on('message', data => {
      const wire = JSON.parse(data)
      if (!('s' in wire)) return
      const { round, players: [{ car }] } = decodeSnapshot(wire)
      start ??= car.heading
      if (enough(turned(car.heading - start))) { socket.close(); return }
      socket.send(JSON.stringify({ round, controls: { ...idleControls, gas: true, ...controls(start) } }))
    })
  })
  const [aimed, bar, bad] = await Promise.all([
    drive('a'.repeat(16), start => ({ aim: turned(start + .3) }), by => by > .25),
    drive('b'.repeat(16), () => ({ left: true, steering: -1 }), by => by < -.25),
    drive('c'.repeat(16), () => ({ aim: 'left' }), () => false),
  ])
  assert.notEqual(aimed, 1008)
  assert.notEqual(bar, 1008)
  assert.equal(bad, 1008)
})
