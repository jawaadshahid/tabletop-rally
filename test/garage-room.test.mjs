import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { garageRace } from '../server/garage-race.ts'
import { attachRooms, handleRoomAction, removeDriver, startRace, stepRoom } from '../server/rooms.ts'
import { carOverlap } from '../src/car-bounds.ts'
import { courses } from '../src/courses.ts'
import { garageCar, garageCourse, garageSession, garageWorld, jetOn } from '../src/garage/garage-physics.ts'
import { soloTrack } from '../src/launch.ts'
import { hitLevel, materialOf } from '../src/garage/impacts.ts'
import { decodeSnapshot, encodeSnapshot, isRoomTrack, parseCarPick } from '../src/room-protocol.ts'
import trackData from '../src/assets/garage/garage-track.json' with { type: 'json' }

const track = trackData, metres = track.unitsPerMetre
const idle = { left: false, right: false, gas: false, brake: false }
const course = garageCourse(track), world = garageWorld(track)
const all = (controls, ...slots) => slots.map(slot => ({ slot, controls }))

function put(race, slot, x, y, heading, speed = 0, z = 0) {
  Object.assign(race.driver(slot).car, garageCar(world, x, y, heading, z), { vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed })
}

function steer(car, sample, fast) {
  const target = course.pose(sample + 5), want = Math.atan2(target.y - car.y, target.x - car.x)
  const error = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  return { ...idle, gas: Math.hypot(car.vx, car.vy) < fast, steering: Math.max(-1, Math.min(1, error * 3)) }
}

test('four drivers start apart, on the ground and behind the line', () => {
  const race = garageRace()
  const cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    assert.ok(world.support(car.x, car.y, car.z), 'car ' + i + ' stands on something')
    for (const other of cars.slice(i + 1)) assert.equal(carOverlap(car, other), undefined)
    assert.ok(race.driver(i).distance <= 0, 'car ' + i + ' has not started its lap')
  }
})

test('a driver alone in a room drives exactly as they do solo', () => {
  const race = garageRace(), session = garageSession(track)
  const { car } = race.join(0)
  put(race, 0, track.start.x, track.start.y, track.start.heading)
  for (let step = 0; step < 120 * 20; step++) {
    const controls = steer(session.state.car, session.state.sample, 300)
    session.tick(controls)
    race.step(all(controls, 0))
  }
  for (const key of ['x', 'y', 'z', 'heading', 'vx', 'vy']) assert.equal(car[key], session.state.car[key], key)
  assert.equal(race.driver(0).gate, session.state.nextGate)
})

test('cars bump each other, but not across floors', () => {
  const race = garageRace(), { x, y } = track.start
  race.join(0); race.join(1)
  put(race, 0, x, y, 0, 300)
  put(race, 1, x + 60, y, 0)
  for (let step = 0; step < 30; step++) race.step(all(idle, 0, 1))
  assert.ok(race.driver(1).car.vx > 80, 'the parked car is shunted forward')
  const knocks = race.garageState().hits.filter(([, name]) => name === 'Car')
  assert.deepEqual(knocks.map(([slot]) => slot).sort(), [0, 1], 'both drivers hear it')
  assert.equal(materialOf('Car'), 'bodywork')
  assert.ok(hitLevel('bodywork', knocks[0][2]) > .2)
  assert.ok(race.driver(0).car.vx < 200, 'the other loses speed')
  assert.equal(carOverlap(race.driver(0).car, race.driver(1).car), undefined)

  const above = track.points.find(p => p[2] > .6 * metres && world.support(...p)?.kind === 'bench' && world.support(p[0], p[1], 0)?.kind === 'floor')
  assert.ok(above, 'the course runs over open floor')
  const [bx, by, bz] = above
  put(race, 0, bx, by, 0, 0, bz)
  put(race, 1, bx, by, 0, 0, 0)
  race.step(all(idle, 0, 1))
  assert.ok(race.driver(0).car.z - race.driver(1).car.z > .5 * metres)
  assert.ok(Math.abs(race.driver(0).car.x - bx) < .1, 'a car on the bench does not touch one under it')
})

test('everyone shares the loose things and the traps', () => {
  const race = garageRace()
  race.join(0); race.join(1)
  assert.deepEqual(race.propChanges(), [])
  const { x, y, z } = track.loose[0]
  put(race, 0, x - 50, y, 0, 250, z)
  for (let step = 0; step < 40; step++) race.step(all(idle, 0, 1))
  assert.ok(race.propChanges().some(([id]) => id === 0), 'a knocked object is reported to everyone')
  const { washer } = track
  put(race, 0, washer.x, washer.y, 0)
  race.step(all(idle, 0, 1))
  assert.equal(race.garageState().water[1], 1, 'one driver sets off the washer')
  assert.ok(race.moving, 'and the others are kept up to date while it runs')
})

test('a car is not put back on top of another', () => {
  const race = garageRace()
  race.join(0); race.join(1)
  const home = { ...race.driver(0).car }
  put(race, 1, home.x, home.y, home.heading)
  race.driver(0).recover()
  assert.equal(carOverlap(race.driver(0).car, race.driver(1).car), undefined)
  assert.equal(race.driver(0).recovery, 1)
})

test('the server reports a crash, its fade and its sound once', () => {
  const race = garageRace()
  race.join(0)
  const { car } = race.driver(0)
  const high = track.points.findIndex(p => p[2] > .6 * metres)
  put(race, 0, track.start.x, track.start.y, 0)
  car.z = track.points[high][2] + 300
  car.phase = 'fall'
  let faded = 1, crashed = false, heard = 0
  for (let step = 0; step < 120 * 6; step++) {
    race.step(all(idle, 0))
    if (step % 6) continue
    const state = race.garageState()
    if (car.phase === 'crashed') {
      crashed = true
      faded = Math.min(faded, state.cars[0][2])
      assert.ok(Math.abs(state.cars[0][4] - car.wreck.angle) < .001, 'how far over it is')
    } else assert.equal(state.cars[0].length, 3)
    heard += state.hits?.length ?? 0
  }
  assert.ok(crashed)
  assert.ok(faded < .5, 'the wreck fades')
  assert.ok(heard > 0 && heard < 40)
  assert.notEqual(car.phase, 'crashed', 'and the car comes back')
})

test('garage rooms stay in the garage, and the main game does not list it', () => {
  assert.ok(isRoomTrack('garage') && isRoomTrack('desk') && !isRoomTrack('kitchen'))
  assert.deepEqual(Object.keys(courses), ['desk', 'games'])
  assert.notEqual(soloTrack('garage'), 'garage')
  const race = garageRace()
  const players = new Map([0, 1].map(slot => [slot, { slot, car: race.join(slot).car, controls: idle, inputExpires: 0, laps: 0, nextGate: 0 }]))
  const room = { desk: race, players, setup: { mode: 'laps', track: 'garage', revision: 0, ready: [] }, phase: 'practice', round: 0, order: [], mode: 'laps' }
  handleRoomAction(room, 0, 0, { action: 'track', track: 'desk', revision: 0 })
  assert.equal(room.setup.track, 'garage')
  handleRoomAction(room, 0, 0, { action: 'mode', mode: 'elimination', revision: 0 })
  assert.equal(room.setup.mode, 'elimination')
  // The other tracks' lobby cannot move into it either.
  const desk = { ...room, setup: { mode: 'laps', track: 'desk', revision: 0, ready: [] } }
  handleRoomAction(desk, 0, 0, { action: 'track', track: 'garage', revision: 0 })
  assert.equal(desk.setup.track, 'desk')
  startRace(room, 0, 'laps')
  for (let tick = 0; tick < 500; tick++) stepRoom(room, tick)
  assert.equal(room.phase, 'racing')
})

test('the garage state survives the wire, and other tracks do not carry it', () => {
  const race = garageRace(), { car } = race.join(0)
  const base = { time: 1, round: 0, idle: false, race: { phase: 'practice', mode: 'laps', order: [], interrupted: false, setup: { mode: 'laps', track: 'garage', revision: 0, ready: [] } } }
  const players = [{ slot: 0, car, laps: 0, nextGate: 0, desk: { pitch: 0, roll: 0, phase: 'surface', recovery: 0 } }]
  const garage = race.garageState()
  assert.equal(garage.water[0], null, 'a washer that never ran survives JSON')
  const back = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ ...base, players, deskProps: [], garage }))))
  assert.deepEqual(back.garage, garage)
  assert.equal(back.race.setup.track, 'garage')
  assert.ok(!('garage' in encodeSnapshot({ ...base, players, deskProps: [] })))
})

test('two connections drive in one garage, and a main-game link cannot open it', { timeout: 6000 }, async t => {
  const server = createServer(), closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef`
  const latest = {}
  const connect = async (key, name) => {
    const socket = new WebSocket(url + '&track=garage', key.repeat(32))
    socket.on('message', data => { const wire = JSON.parse(data); if ('s' in wire) latest[name] = decodeSnapshot(wire) })
    await once(socket, 'open')
    return socket
  }
  const host = await connect('a', 'host')
  await connect('b', 'guest')
  const stranger = new WebSocket(url, 'c'.repeat(32))
  assert.equal((await once(stranger, 'close'))[0], 4004)
  const until = async check => { while (!check()) await new Promise(resolve => setTimeout(resolve, 20)) }
  await until(() => latest.host?.players.length === 2 && latest.guest?.players.length === 2)
  const from = latest.guest.players[0].car.x
  const drive = setInterval(() => host.send(JSON.stringify({ round: latest.host.round, controls: { ...idle, gas: true } })), 50)
  t.after(() => clearInterval(drive))
  await until(() => latest.guest.players[0].car.x > from + 40)
  assert.ok(latest.guest.garage.blade, 'the guest sees the host drive, and the traps')
  assert.ok(!jetOn(garageWorld(track).water))
})

test('everyone sees the car each driver picked, also after a reconnection', { timeout: 6000 }, async t => {
  assert.equal(parseCarPick('hyper'), 'hyper')
  for (const bad of ['', 'Hyper', '../x', 'a'.repeat(17), 7, null]) assert.equal(parseCarPick(bad), undefined)
  const server = createServer(), closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let latest
  const connect = async key => {
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcded&track=garage`, key.repeat(32))
    socket.on('message', data => { const wire = JSON.parse(data); if ('s' in wire) latest = decodeSnapshot(wire) })
    await once(socket, 'open')
    return socket
  }
  const until = async check => { while (!check()) await new Promise(resolve => setTimeout(resolve, 20)) }
  const host = await connect('a')
  await until(() => latest?.players.length === 1)
  const guest = await connect('b')
  await until(() => latest.players.length === 2)
  assert.ok(latest.players.every(player => !('pick' in player)), 'nobody has picked yet')
  host.send(JSON.stringify({ pick: 'fin' }))
  guest.send(JSON.stringify({ pick: 'fin' }))
  await until(() => latest.players.every(player => player.pick === 'fin'))
  guest.send(JSON.stringify({ pick: '<b>' }))
  guest.send(JSON.stringify({ pick: 'wedge' }))
  await until(() => latest.players.find(player => player.slot === 1).pick === 'wedge')
  guest.terminate()
  await until(() => latest.players.find(player => player.slot === 1).reconnecting)
  await connect('b')
  await until(() => !latest.players.find(player => player.slot === 1).reconnecting)
  assert.equal(latest.players.find(player => player.slot === 1).pick, 'wedge')
})

test('two drivers race three laps, and the results have the order and the times', () => {
  const race = garageRace()
  const players = new Map([0, 1].map(slot => [slot, { slot, car: race.join(slot).car, controls: idle, inputExpires: Infinity, laps: 0, nextGate: 0 }]))
  const room = { desk: race, players, setup: { mode: 'laps', track: 'garage', revision: 0, ready: [] }, phase: 'practice', round: 0, order: [], mode: 'laps' }
  handleRoomAction(room, 0, 0, { action: 'start', revision: 0 })
  assert.equal(room.phase, 'practice', 'the host cannot start before the guest is ready')
  handleRoomAction(room, 0, 1, { action: 'ready', ready: true, revision: 0 })
  handleRoomAction(room, 0, 0, { action: 'start', revision: 0 })
  assert.equal(room.phase, 'countdown')
  const samples = [undefined, undefined]
  let tick = 0, waited
  for (; room.phase !== 'finished' && tick < 120 * 600; tick++) {
    for (const player of players.values()) {
      const { car } = room.desk.driver(player.slot)
      samples[player.slot] = course.locate(car.x, car.y, car.z, car.phase === 'crashed' ? undefined : samples[player.slot]).sample
      const blade = car.y > 1.1 * metres && car.x < .5 * metres && car.x > -1.5 * metres
      player.controls = steer(car, samples[player.slot], blade ? 440 : player.slot ? 260 : 300)
      player.inputExpires = Infinity
    }
    stepRoom(room, tick)
    if (room.order.length === 1) waited ??= room.phase
  }
  assert.equal(room.phase, 'finished')
  assert.equal(waited, 'racing', 'the race goes on until everyone is home')
  const { times } = room.desk.garageState(), taken = new Map(times)
  assert.deepEqual([...room.order].sort(), [0, 1])
  assert.ok(taken.get(room.order[0]) < taken.get(room.order[1]))
  assert.ok(taken.get(room.order[0]) > 90, 'three laps take a while')
  // Everyone asks for another race and it starts at once, from the grid.
  for (const slot of [0, 1]) handleRoomAction(room, tick, slot, { action: 'rematch', revision: room.setup.revision })
  assert.equal(room.phase, 'countdown')
  assert.deepEqual(room.desk.garageState().times, [])
  assert.equal(room.players.get(0).laps, 0)
})

test('a race ends once the only driver still out on the track has left', () => {
  const race = garageRace()
  const players = new Map([0, 1, 2].map(slot => [slot, { slot, car: race.join(slot).car, controls: idle, inputExpires: 0, laps: 0, nextGate: 0 }]))
  const room = { desk: race, players, setup: { mode: 'laps', track: 'garage', revision: 0, ready: [] }, phase: 'racing', round: 1, order: [2, 0], mode: 'laps', interrupted: false }
  for (const slot of [2, 0]) players.get(slot).laps = 3
  removeDriver(room, 1)
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.order, [2, 0])
  // The results stay up for two, and go with the last rival.
  room.players.set(1, { ...players.get(0), slot: 1, car: race.join(1).car })
  room.order.push(1)
  removeDriver(room, 2)
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.order, [0, 1])
  removeDriver(room, 1)
  assert.equal(room.phase, 'practice')
  assert.equal(room.interrupted, false)
})

test('a race goes on after one of three drivers leaves', { timeout: 9000 }, async t => {
  const server = createServer(), closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let latest
  const sockets = []
  for (const key of 'abc') {
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdef&track=garage`, key.repeat(32))
    sockets.push(socket)
    socket.on('message', data => {
      const wire = JSON.parse(data)
      if ('s' in wire) latest = decodeSnapshot(wire)
    })
    await once(socket, 'message')
  }
  const until = async check => { while (!check()) await new Promise(resolve => setTimeout(resolve, 20)) }
  const send = (socket, message) => socket.send(JSON.stringify(message))
  await until(() => latest?.players.length === 3)
  const { revision } = latest.race.setup
  for (const guest of sockets.slice(1)) send(guest, { action: 'ready', ready: true, revision })
  await until(() => latest.race.setup.ready.length === 2)
  send(sockets[0], { action: 'start', revision: latest.race.setup.revision })
  await until(() => latest.race.phase === 'racing')
  const { round } = latest
  sockets[1].close(1000, 'Left room')
  await until(() => latest.players.length === 2)
  assert.equal(latest.race.phase, 'racing')
  assert.equal(latest.round, round, 'nobody is put back on the grid')
  assert.equal(latest.race.interrupted, false)
  sockets[2].close(1000, 'Left room')
  await until(() => latest.players.length === 1)
  assert.equal(latest.race.phase, 'practice')
  assert.equal(latest.race.interrupted, true, 'nobody left to race')
})

test('a wedged driver can be put back on the track during a race', { timeout: 9000 }, async t => {
  const server = createServer(), closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let latest
  const sockets = await Promise.all(['a', 'b'].map(async key => {
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/rally-room?room=0123456789abcdee&track=garage`, key.repeat(32))
    socket.on('message', data => {
      const wire = JSON.parse(data)
      if ('s' in wire) latest = decodeSnapshot(wire)
      else if (wire.slot !== undefined) socket.slot = wire.slot
    })
    await once(socket, 'open')
    return socket
  }))
  const until = async check => { while (!check()) await new Promise(resolve => setTimeout(resolve, 20)) }
  await until(() => latest?.players.length === 2 && sockets.every(socket => socket.slot !== undefined))
  const [host, guest] = sockets.sort((a, b) => a.slot - b.slot)
  const send = (socket, message) => socket.send(JSON.stringify(message))
  send(guest, { action: 'ready', ready: true, revision: latest.race.setup.revision })
  await until(() => latest.race.setup.ready.includes(1))
  send(host, { action: 'start', revision: latest.race.setup.revision })
  await until(() => latest.race.phase === 'countdown')
  send(host, 'reset')
  await until(() => latest.race.phase === 'racing')
  const recovery = slot => latest.players.find(player => player.slot === slot).desk.recovery
  assert.equal(recovery(0), 0, 'not during the countdown')
  send(host, 'reset')
  await until(() => recovery(0) === 1)
  assert.equal(latest.race.phase, 'racing')
  assert.ok(latest.garage.clock < 2, 'the race clock starts with the race')
})

// Carry a car along the centreline by hand, forwards or back, and let the course judge it.
function carried() {
  const race = garageRace(), { car } = race.join(0), driver = race.driver(0)
  const to = (from, end, by, wide = 0) => {
    for (let ahead = from; by > 0 ? ahead <= end : ahead >= end; ahead += by) {
      const { x: onX, y: onY, z, heading } = course.pose((course.finishSample + ahead + course.n) % course.n)
      const x = onX - Math.sin(heading) * wide, y = onY + Math.cos(heading) * wide
      Object.assign(car, garageCar(world, x, y, heading, z), { wreck: undefined })
      if (Math.abs(car.z - z) > 5) Object.assign(car, { z, phase: 'jump' })   // held up where the course jumps
      race.step(all(idle, 0))
    }
  }
  return { driver, to, n: course.n }
}

test('reversing over the finish line and crossing it again is harmless', () => {
  const { driver, to, n } = carried()
  to(-4, n + 4, 1)
  assert.equal(driver.laps, 1)
  to(4, -4, -1)
  to(-4, 4, 1)
  assert.equal(driver.laps, 1, 'no second lap for it')
  assert.equal(driver.missed, undefined)
})

test('a checkpoint missed on the first lap is pointed out, but not to a car leaving the grid', () => {
  const { driver, to, n } = carried()
  to(-4, 4, 1)
  assert.equal(driver.missed, undefined)
  const skipped = course.ahead(course.gates[2].sample)
  to(5, skipped - 2, 1)
  to(skipped - 1, skipped + 1, 1, 150)
  to(skipped + 2, n + 4, 1)
  assert.equal(driver.laps, 0)
  assert.equal(driver.missed, course.gates[2].label)
})
