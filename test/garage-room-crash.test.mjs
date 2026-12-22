// What a page shows of a friend's crash, from the server's reports of it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { garageRace } from '../server/garage-race.ts'
import { garageCar, garageWorld } from '../src/garage/garage-physics.ts'
import { garageRoom } from '../src/garage/garage-room.ts'
import { encodeSnapshot, idleControls } from '../src/room-protocol.ts'
import trackData from '../src/assets/garage/garage-track.json' with { type: 'json' }

test('a friend’s car goes over smoothly, all the way and in the right direction', { timeout: 15_000 }, async t => {
  let line
  class Line extends EventTarget {
    static OPEN = 1
    static CLOSING = 2
    readyState = 1
    bufferedAmount = 0
    constructor() { super(); line = this }
    send() {}
    close() { this.readyState = 3 }
    hear(message) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })) }
  }
  const before = globalThis.WebSocket
  globalThis.WebSocket = Line
  globalThis.location = new URL('http://localhost/garage-shed.html')
  const room = garageRoom(trackData, '0123456789abcdef', 'Sam', undefined, () => {})
  t.after(() => { room.leave(); globalThis.WebSocket = before })
  line.hear({ slot: 0 })

  const race = garageRace(), metres = trackData.unitsPerMetre
  race.join(0)
  const friend = race.join(1).car
  Object.assign(friend, garageCar(garageWorld(trackData), .6 * metres, -2.5 * metres, Math.PI / 2, .62 * metres), { vy: 300, turn: .8 })
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  let most = 0, towards, shown = 0, last = 0, biggest = 0
  for (let tick = 0; tick < 480 && !race.driver(1).recovery; tick += 6) {
    for (let i = 0; i < 6; i++) race.step(inputs)
    if (friend.wreck) { most = Math.max(most, friend.wreck.angle); towards = friend.wreck.towards }
    line.hear(encodeSnapshot({
      time: tick * 1000 / 120, round: 0, garage: race.garageState(), deskProps: race.propChanges(),
      players: [0, 1].map(slot => {
        const { car, recovery, missed } = race.driver(slot)
        return { slot, laps: 0, car, desk: { pitch: car.pitch, roll: car.roll, phase: car.phase, recovery, missed, slide: 0 } }
      }),
      race: { mode: 'laps', setup: { mode: 'laps', track: 'garage', revision: 0, ready: [] }, phase: 'practice', countdown: 0, order: [], interrupted: false },
    }))
    for (let i = 0; i < 3; i++) {
      await new Promise(resolve => setTimeout(resolve, 16))
      const { wreck } = room.frame(17)?.cars[1] ?? {}
      if (!wreck) continue
      assert.ok(wreck.angle >= last - .001, 'never backwards')
      biggest = Math.max(biggest, wreck.angle - last)
      last = wreck.angle
      shown = Math.max(shown, wreck.angle)
      if (wreck.angle) assert.ok(Math.abs(wreck.towards - towards) < .01)
    }
  }
  assert.ok(most > 6, 'the friend did go over')
  assert.ok(Math.abs(shown - most) < .05, `shown ${shown}, was ${most}`)
  assert.ok(biggest < .6, 'no jumps: ' + biggest)
})

test('a driver who has lost a life still sees the round, and has a car again in the next', { timeout: 15_000 }, async t => {
  let line
  class Line extends EventTarget {
    static OPEN = 1
    static CLOSING = 2
    readyState = 1
    bufferedAmount = 0
    constructor() { super(); line = this }
    send() {}
    close() { this.readyState = 3 }
    hear(message) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })) }
  }
  const before = globalThis.WebSocket
  globalThis.WebSocket = Line
  globalThis.location = new URL('http://localhost/garage-shed.html')
  const room = garageRoom(trackData, '0123456789abcdee', 'Sam', undefined, () => {})
  t.after(() => { room.leave(); globalThis.WebSocket = before })
  line.hear({ slot: 0 })
  const race = garageRace()
  for (const slot of [0, 1, 2]) race.join(slot)
  let time = 0
  const show = async (round, outOfRound) => {
    let now
    for (let i = 0; i < 12; i++) {
      line.hear(encodeSnapshot({ time: time += 50, round, garage: race.garageState(), deskProps: [],
        players: [0, 1, 2].map(slot => { const { car } = race.driver(slot); return { slot, laps: 0, car, desk: { pitch: 0, roll: 0, phase: 'surface', recovery: 0, slide: 0 } } }),
        race: { mode: 'elimination', setup: { mode: 'elimination', track: 'garage', revision: 0, ready: [] }, phase: 'racing', countdown: 0, order: [], interrupted: false,
          lives: [2, 3, 3], outOfRound, camera: { x: 0, y: 0, z: 0, outsideTicks: [] } } }))
      await new Promise(resolve => setTimeout(resolve, 50))
      now = room.frame(50, 2)
    }
    return now
  }
  const watching = await show(1, [0])
  assert.ok(watching, 'the picture goes on')
  assert.equal(watching.seat, 2)
  assert.equal(watching.cars[0], undefined, 'their own car is gone')
  assert.equal(watching.camera.z, 0)
  assert.ok((await show(2, [])).cars[0], 'and back in the next round')
})
