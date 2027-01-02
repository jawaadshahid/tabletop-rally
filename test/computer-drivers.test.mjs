import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { aiDriver } from '../server/ai-driver.ts'
import { bathroomRace } from '../server/bathroom-race.ts'
import { bedroomRace } from '../server/bedroom-race.ts'
import { gamesRace } from '../server/games-race.ts'
import { garageRace } from '../server/garage-race.ts'
import { gardenRace } from '../server/garden-race.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { beachRace } from '../server/beach-race.ts'
import { nurseryRace } from '../server/nursery-race.ts'
import { livingRace } from '../server/living-race.ts'
import { supermarketRace } from '../server/supermarket-race.ts'
import { officeRace } from '../server/office-race.ts'
import { track as shed } from '../src/garage/garage-course.ts'
import { garageCar, garageWorld } from '../src/garage/garage-physics.ts'
import { beltSpeed, vacuumAt, vacuumCycle } from '../src/garage/gym.ts'
import { aiNames, pickAiNames } from '../server/ai-names.ts'
import { addComputerDrivers, attachRooms, computerPaces, handleRoomAction, startRace, stepRoom } from '../server/rooms.ts'
import { decodeSnapshot, idleControls, raceLaps } from '../src/room-protocol.ts'

const second = 120 // steps

/** The game makes up the baby's day and the mole's anew for every race, and now and then one of them holds a computer driver up for long
 *  enough to spoil a comparison of their paces. Here chance runs the same way each time. */
function sameChance(seed = 7) {
  let r = seed * 7919 + 13
  Math.random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
}
sameChance()

const races = { garage: garageRace, desk: officeRace, games: () => gamesRace(7), bathroom: bathroomRace, garden: gardenRace, kitchen: kitchenRace, nursery: () => nurseryRace(7), bedroom: () => bedroomRace(7), living: () => livingRace(7), supermarket: () => supermarketRace(7), beach: () => beachRace(7) }

test('automated laps: on every track three computer drivers finish a three-lap race round a car left parked on the grid', () => {
  // No person drives here. The computer drivers are worked exactly as a room works them: the controls they answer with go into the
  // same race step a person's do. The slowest of them took 282 s in the runs this limit was set from.
  for (const [track, start] of Object.entries(races)) {
    const race = start(), slots = [1, 2, 3]
    race.join(0)
    const minds = new Map(slots.map(slot => [slot, aiDriver(race.course, 10 + slot)]))
    for (const slot of slots) race.join(slot)
    let racing = [...slots]
    for (let step = 0; step < 330 * second && racing.length; step++) {
      race.step([{ slot: 0, controls: idleControls }, ...racing.map(slot => ({ slot, controls: minds.get(slot).drive(race.driver(slot)) }))], true, true)
      racing = racing.filter(slot => race.driver(slot).laps < raceLaps)
    }
    assert.deepEqual(slots.map(slot => race.driver(slot).laps), [raceLaps, raceLaps, raceLaps], track)
  }
})

test('a computer driver steers for the road ahead, slows for a bend, and backs out when it has come to a stop', () => {
  const race = gardenRace(), driver = race.join(0), mind = aiDriver(race.course, 3)
  const from = controls => ({ gas: controls.gas, brake: controls.brake })
  assert.deepEqual(from(mind.drive(driver)), { gas: true, brake: false }, 'away from the grid')
  // Far too fast for the hairpin it is told it is looking at: a road that doubles back.
  const hairpin = { ...race.course, pose: sample => ({ ...race.course.pose(sample), heading: driver.car.heading + (sample > driver.sample + 3 ? 3 : 0) }) }
  const quick = { car: { ...driver.car, vx: 420 * Math.cos(driver.car.heading), vy: 420 * Math.sin(driver.car.heading) }, sample: driver.sample }
  assert.deepEqual(from(aiDriver(hairpin, 3).drive(quick)), { gas: false, brake: true })
  // Held against something for over a second, it reverses with the wheel turned, then tries again.
  const stuck = { car: { ...driver.car, vx: 0, vy: 0 }, sample: driver.sample }
  let reversed = 0
  for (let step = 0; step < 3 * second; step++) if (mind.drive(stuck).brake) reversed++
  assert.ok(reversed > 30 && reversed < 2.5 * second, reversed + ' steps in reverse')
  mind.rest()
  assert.equal(mind.drive(stuck).brake, false, 'put back on the grid, it has forgotten')
})

test('each computer driver has a pace of its own: one to chase, one to race and one to beat', () => {
  assert.deepEqual(computerPaces, { 1: [.87], 2: [.95, .78], 3: [.95, .87, .78] })
  for (const count of [1, 2, 3]) assert.deepEqual([...room('garden', 'laps', count).players.values()].slice(1).map(player => player.ai.pace), computerPaces[count])
  // On a straight a slower one lifts sooner: at that share of the top speed. The quickest never lifts.
  const race = gardenRace(), driver = race.join(0), along = speed => ({ car: { ...driver.car, vx: speed * Math.cos(driver.car.heading), vy: speed * Math.sin(driver.car.heading) }, sample: driver.sample })
  assert.equal(aiDriver(race.course, 3, 1).drive(along(600)).gas, true)
  assert.equal(aiDriver(race.course, 3, .78).drive(along(330)).gas, true)
  assert.equal(aiDriver(race.course, 3, .78).drive(along(345)).gas, false)
  // Automated race, nobody driving: on the Garden and the Nursery they come home in that order, well apart.
  for (const track of ['garden', 'nursery']) {
    const made = room(track), home = []
    handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
    for (let tick = 1; tick < 400 * second && home.length < 3; tick++) {
      stepRoom(made, tick)
      for (const slot of [1, 2, 3]) if (made.players.get(slot).laps >= raceLaps && !home.some(([driver]) => driver === slot)) home.push([slot, tick / second])
    }
    assert.deepEqual(home.map(([slot]) => slot), [1, 2, 3], track)
    assert.ok(home[1][1] - home[0][1] > 8 && home[2][1] - home[1][1] > 8, track + ': ' + home.map(([, at]) => at.toFixed(1)).join(', ') + ' s')
  }
})

/** A room as the tests of rooms make one: a person in the host's place and, after a first grid, computer drivers in the rest. */
function room(track, mode = 'laps', computers = 3) {
  sameChance()
  const made = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track, revision: 0, ready: [] }, players: new Map([[0, { slot: 0, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }]]) }
  startRace(made, 0, mode)
  made.phase = 'practice'
  addComputerDrivers(made, computers, 5)
  return made
}

test('computer drivers are ready as soon as they are on the grid, so the host alone starts the race and the rematch', () => {
  const made = room('nursery')
  const names = [...made.players.values()].map(player => player.name)
  assert.equal(names[0], undefined)
  assert.ok(names.slice(1).every(name => aiNames.includes(name)), names.join())
  assert.equal(new Set(names).size, 4, 'no two alike')
  assert.deepEqual(made.setup.ready, [1, 2, 3])
  // Changing the mode clears everyone's "ready". The computer drivers are ready again at once.
  handleRoomAction(made, 0, 0, { action: 'mode', mode: 'elimination', revision: made.setup.revision })
  assert.equal(made.setup.mode, 'elimination')
  assert.deepEqual(made.setup.ready, [1, 2, 3])
  handleRoomAction(made, 0, 0, { action: 'mode', mode: 'laps', revision: made.setup.revision })
  handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
  assert.equal(made.phase, 'countdown')
  assert.deepEqual(made.setup.ready, [], 'nobody is shown asking for a rematch during a race')
  made.phase = 'finished'
  handleRoomAction(made, 500, 0, { action: 'rematch', revision: made.setup.revision })
  assert.equal(made.phase, 'countdown', 'the person asked, and that was enough')
  assert.deepEqual([...made.players.values()].map(player => player.name), names, 'the same drivers race again')
})

test('the host chooses how many computer drivers there are, from none to as many as there are places, and only in the lobby', () => {
  const made = room('garden')
  const computers = () => [...made.players.values()].filter(player => player.ai).map(({ slot, ai }) => [slot, ai.pace])
  const ask = (count, slot = 0) => handleRoomAction(made, 0, slot, { action: 'computers', count, revision: made.setup.revision })
  assert.equal(made.setup.computers, 3)
  ask(1)
  assert.deepEqual(computers(), [[1, computerPaces[1][0]]], 'one to duel, at the middle pace')
  assert.equal(made.setup.computers, 1)
  assert.deepEqual(made.setup.ready, [1])
  ask(2)
  assert.deepEqual(computers(), [[1, computerPaces[2][0]], [2, computerPaces[2][1]]])
  ask(0)
  assert.deepEqual(computers(), [])
  assert.equal(made.setup.computers, undefined)
  ask(3)
  assert.equal(computers().length, 3)
  // Not a guest, not a number out of range, and not once the race is on.
  for (const refused of [() => ask(1, 1), () => ask(4), () => ask(-1), () => ask(1.5), () => ask('2')]) {
    refused()
    assert.equal(computers().length, 3)
  }
  handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
  ask(1)
  assert.equal(computers().length, 3, 'the grid is fixed once the countdown starts')

  // A friend in the room keeps their place: computer drivers only take what is free.
  const shared = room('garden', 'laps', 0)
  shared.players.set(1, { slot: 1, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: shared.desk.join(1).car, socket: { readyState: 3 } })
  handleRoomAction(shared, 0, 0, { action: 'computers', count: 3, revision: shared.setup.revision })
  assert.deepEqual([...shared.players.values()].map(player => !!player.ai), [false, false, true, true])
  assert.equal(shared.setup.computers, 2)
  assert.deepEqual([...shared.players.values()].filter(player => player.ai).map(player => player.ai.pace), computerPaces[2])
})

test('on the grid they wait and in a race they drive', () => {
  const made = room('garden')
  const places = () => [...made.players.values()].map(({ car }) => [car.x, car.y])
  const moved = (from, to) => from.map(([x, y], slot) => Math.hypot(to[slot][0] - x, to[slot][1] - y))
  const grid = places()
  for (let tick = 1; tick <= 2 * second; tick++) stepRoom(made, tick)
  assert.deepEqual(places(), grid, 'in the lobby nobody moves')
  handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
  for (let tick = 1; tick <= made.startTick + 4 * second; tick++) stepRoom(made, tick)
  assert.equal(made.phase, 'racing')
  const [person, ...computers] = moved(grid, places())
  for (const [index, distance] of computers.entries()) assert.ok(distance > 80, 'computer driver ' + (index + 1) + ' is under way')
  // The person has not touched the controls, with a computer driver lined up right behind. It goes round. Before it looked where it
  // was going it pushed the parked car 600 units down the road in these four seconds.
  assert.ok(person < 150, 'the parked car was moved ' + Math.round(person) + ' units')
})

test('a Lap Race ends when the person finishes: computer drivers still out are placed as they run, and one that finishes first waits', () => {
  const made = room('games')
  handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
  // The track itself says who crosses the line: as in race-setup.test.mjs, each crossing here is their last lap.
  const { desk } = made, laps = [2, 2, 2, 2], progress = { 1: 40, 2: 90, 3: 60 }
  let crossing
  made.desk = Object.create(desk, {
    driver: { value: slot => Object.create(desk.driver(slot), { laps: { get: () => laps[slot] }, sample: { get: () => progress[slot] ?? 0 } }) },
    step: { value: (inputs, ...rest) => {
      desk.step(inputs, ...rest)
      if (crossing === undefined) return []
      laps[crossing]++
      const finished = [{ slot: crossing, fraction: .5 }]
      crossing = undefined
      return finished
    } },
  })
  crossing = 3
  stepRoom(made, made.startTick)
  assert.equal(made.phase, 'racing', 'a computer driver home first does not end it')
  assert.deepEqual(made.order, [3])
  stepRoom(made, made.startTick + 1)
  assert.equal(made.phase, 'racing')
  crossing = 0
  stepRoom(made, made.startTick + 2)
  assert.equal(made.phase, 'finished')
  assert.deepEqual(made.order, [3, 0, 2, 1], 'the two still out, furthest round first')
})

test('Elimination: computer drivers do not race on for nobody, in a round or in a match', () => {
  // Automated: the person's car is left on the grid, is left behind every round, and so loses all three lives.
  const made = room('bathroom', 'elimination')
  handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
  let tick = 0, rounds = 1, round = made.round
  const lost = []
  while (made.phase !== 'finished' && tick < 120 * second) {
    stepRoom(made, ++tick)
    if (made.round !== round) {
      round = made.round
      rounds++
      // The round ended the moment the person was out of it: its leader won, and the computer drivers behind lost a life as well.
      lost.push(made.lives.join())
    }
  }
  assert.equal(made.phase, 'finished', 'well inside two minutes: three short rounds')
  assert.equal(rounds, 3)
  assert.equal(lost[0].split(',')[0], '2')
  assert.equal(lost[0].split(',').filter(lives => lives === '3').length, 1, 'one computer driver won the first round: ' + lost[0])
  assert.deepEqual([...made.order].sort(), [0, 1, 2, 3], 'everyone is placed')
  assert.equal(made.lives[0], 0)
  assert.notEqual(made.order[0], 0, 'a computer driver won')
  const lives = made.order.map(slot => made.lives[slot])
  assert.deepEqual(lives, [...lives].sort((a, b) => b - a), 'placed by the lives they kept: ' + lives)
})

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

test('only whoever opens a room can ask for computer drivers; they fill it, race when the host starts, and go when the host goes', { timeout: 20000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = `ws://127.0.0.1:${server.address().port}/rally-room?track=garden&room=`
  const open = (query, key) => new WebSocket(address + query, key.repeat(32))
  const lobby = message => message.players && message.race.phase === 'practice'

  const host = open('0123456789abcdef&cpu=3', 'a')
  const first = await nextMessage(host, message => lobby(message) && message.players.length === 4)
  assert.deepEqual(first.players.map(player => player.computer), [undefined, true, true, true], 'everyone can be told who is a computer driver')
  assert.deepEqual(first.race.setup.ready, [1, 2, 3])
  const grid = first.players.map(({ car }) => [car.x, car.y])

  // The grid is full: there is no place for anyone else.
  const late = open('0123456789abcdef', 'b')
  const [code, reason] = await once(late, 'close')
  assert.deepEqual([code, reason.toString()], [4001, 'Room is full'])

  host.send(JSON.stringify({ action: 'start', revision: first.race.setup.revision }))
  await nextMessage(host, message => message.race?.phase === 'racing')
  const racing = await nextMessage(host, message => message.race?.phase === 'racing' &&
    message.players.filter(({ slot, car }) => slot > 0 && Math.hypot(car.x - grid[slot][0], car.y - grid[slot][1]) > 60).length === 3)
  const mine = racing.players.find(player => player.slot === 0).car
  assert.ok(Math.hypot(mine.x - grid[0][0], mine.y - grid[0][1]) < 150, 'the host, who has not touched the controls, was not pushed down the road')

  // When the host leaves, the room goes with them: the same address opens a new, empty one.
  host.close(1000, 'Left room')
  await once(host, 'close')
  const again = open('0123456789abcdef', 'c')
  const fresh = await nextMessage(again, message => lobby(message))
  assert.deepEqual(fresh.players.map(player => player.slot), [0])

  // A guest cannot bring computer drivers into someone else's room, and a number that makes no sense brings none.
  const guest = open('0123456789abcdef&cpu=3', 'd')
  const joined = await nextMessage(guest, message => lobby(message) && message.players.length > 1)
  assert.deepEqual(joined.players.map(player => player.name), [undefined, undefined])
  for (const [index, cpu] of ['0', '4', '1.5', 'many', '-1'].entries()) {
    const alone = open(`${index}000000000000000&cpu=${cpu}`, 'e')
    const room = await nextMessage(alone, message => lobby(message))
    assert.equal(room.players.length, 1, 'cpu=' + cpu)
    alone.terminate()
  }
  guest.terminate()
  again.terminate()
})

test('computer drivers get different names, and none that a person in the room goes by', () => {
  for (const random of [() => 0, () => .5, () => .999]) {
    const names = pickAiNames(3, [undefined, ' dusty ', 'Sam'], random)
    assert.equal(new Set(names).size, 3)
    for (const name of names) assert.ok(aiNames.includes(name) && name !== 'Dusty', name)
  }
  const all = new Set(Array.from({ length: 500 }, () => pickAiNames(3)).flat())
  assert.equal(all.size, aiNames.length, 'every name turns up')
})

/** A car driven by the computer brain for half a minute from inside the bump of the mower's folded handle, where a car that lands just short of
 *  clearing it can end up. `from` is where it set out from, for Recover to go back to. */
function onTheHandle(computer, racing = true) {
  const race = garageRace(), driver = race.join(1), mind = aiDriver(race.course, 2, .87), { trigger } = shed.spinner, before = []
  const from = race.course.locate(-1000, trigger.y, 0).sample, pose = race.course.pose(from)
  Object.assign(driver.car, garageCar(garageWorld(shed), pose.x, pose.y, pose.heading, 0))
  for (let step = 0; step < 30; step++) race.step([{ slot: 1, controls: { ...idleControls, gas: true }, computer }], true, racing)
  Object.assign(driver.car, garageCar(garageWorld(shed), 542, trigger.y, 0, 0), { z: 0 })
  let spins = 0, turning = false, putBack
  for (let step = 0; step < 30 * second; step++) {
    const { recovery, sample } = driver
    race.step([{ slot: 1, controls: mind.drive(driver), computer }], true, racing)
    const { x, y, z } = driver.car, turns = !!race.garageState().bladeSpeed
    if (turns && !turning) spins++
    turning = turns
    if (driver.recovery !== recovery) putBack ??= { after: step / second, from: sample, to: race.course.locate(x, y, z).sample, spins }
  }
  return { spins, putBack, car: driver.car }
}

test('Garage Shed: a car jammed on the mower’s handle is put back on the road before it, and no longer keeps the blade turning', () => {
  // Where there is a Recover button, a person's car is left to it: this is what became of every car once.
  const practice = onTheHandle(false, false)
  assert.equal(practice.putBack, undefined)
  assert.ok(Math.hypot(practice.car.x - 542, practice.car.y - shed.spinner.trigger.y) < 60, 'still on the handle')
  assert.ok(practice.spins > 10, practice.spins + ' turns of the blade in half a minute')
  // In a race it is put back, once it has been 2.6 s on the gas: what it backs up for does not count.
  const person = onTheHandle(false).putBack
  assert.ok(person.after > 2.6 && person.after < 6, `put back after ${person.after} s`)
  assert.ok(person.to < person.from, `no further round the road: ${person.to} from ${person.from}`)
  const { putBack, spins } = onTheHandle(true)
  assert.ok(putBack.after < 3, `put back after ${putBack.after} s`)
  assert.ok(putBack.to < putBack.from, `no further round the road: ${putBack.to} from ${putBack.from}`)
  assert.ok(putBack.spins <= 2, putBack.spins + ' turns of the blade before it was')
  assert.ok(spins <= 4, spins + ' turns in all, with one more go at the jump')
})

test('Garage Shed: a car that backed into where it is jammed is not put back further on, where it was last on the road', () => {
  const race = garageRace(), driver = race.join(0), world = garageWorld(shed), { course } = race, far = course.locate(-1000, shed.spinner.trigger.y, 0).sample
  const at = course.pose(far), behind = course.pose(far - 12), wide = course.halfWidth * .95
  Object.assign(driver.car, garageCar(world, at.x, at.y, at.heading, at.z))
  for (let step = 0; step < 30; step++) race.step([{ slot: 0, controls: { ...idleControls, gas: true } }], true, true)
  // At the edge of the road, where no place to go back to is noted, and held there as if it was jammed.
  const jam = { x: behind.x - Math.sin(behind.heading) * wide, y: behind.y + Math.cos(behind.heading) * wide, heading: behind.heading, vx: 0, vy: 0 }
  let from
  for (let step = 0; step < 5 * second && !driver.recovery; step++) {
    Object.assign(driver.car, jam)
    from = driver.sample
    race.step([{ slot: 0, controls: { ...idleControls, gas: true } }], true, true)
  }
  assert.ok(driver.recovery, 'it was put back')
  const { x, y, z } = driver.car, to = course.locate(x, y, z).sample
  assert.ok(from < far - 5 && to <= from + 1, `put at ${to} from ${from}, and it had been at ${far}`)
})

/** An automated race for the Garage Shed's three computer drivers, and a person's car that keeps to the grid. `helped` is as a room races them. */
function garageRound(seed, helped, seconds) {
  const race = garageRace(), slots = [1, 2, 3], all = [0, ...slots]
  for (const slot of all) {
    const { unstick } = race.join(slot)
    if (!helped) unstick.step = () => false
  }
  const minds = new Map(slots.map(slot => [slot, aiDriver(race.course, seed + slot, computerPaces[3][slot - 1])])), places = []
  const spots = new Map()
  let longest = 0
  for (let step = 0; step < seconds * second; step++) {
    race.step([{ slot: 0, controls: idleControls }, ...slots.map(slot => ({ slot, controls: minds.get(slot).drive(race.driver(slot)), ...(helped && { computer: true }) }))], true, true)
    for (const slot of all) {
      const { car, recovery } = race.driver(slot), spot = spots.get(slot)
      places.push(car.x, car.y, car.z, car.heading, car.vx, car.vy, recovery)
      if (!slot) continue
      if (!spot || spot.recovery !== recovery || Math.hypot(car.x - spot.x, car.y - spot.y) > 60) spots.set(slot, { x: car.x, y: car.y, recovery, since: step })
      longest = Math.max(longest, (step - spots.get(slot).since) / second)
    }
  }
  return { places, longest }
}

test('automated races in the Garage Shed: a computer driver that used to be jammed for 24 s is on its way in 4, and where none jams nothing changes', () => {
  // With this seed the quickest runs into the side of the workbench's drawer, a minute in.
  const before = garageRound(15, false, 62), after = garageRound(15, true, 62)
  assert.ok(before.longest > 20, before.longest + ' s')
  assert.ok(after.longest < 4, after.longest + ' s')
  // And with this one all three get round: every car is where it was, to the last digit, at every step.
  const plain = garageRound(10, false, 125), same = garageRound(10, true, 125)
  assert.equal(plain.places.length, same.places.length)
  assert.equal(plain.places.findIndex((value, i) => value !== same.places[i]), -1)
})

/** A person's car in a Garage Shed room's race, with a computer driver's: both are set down on the mower's handle. */
function jammedInARoom(mode = 'laps') {
  const made = room('garage', mode, 1)
  handleRoomAction(made, 0, 0, { action: 'start', revision: made.setup.revision })
  let tick = 0
  const drive = (seconds, controls) => {
    for (const end = tick + seconds * second; tick < end;) {
      Object.assign(made.players.get(0), { controls: { ...idleControls, ...controls(tick) }, inputExpires: tick + 2 })
      stepRoom(made, ++tick)
    }
  }
  const person = made.desk.driver(0), computer = made.desk.driver(1), { trigger } = shed.spinner
  const jam = () => { for (const [driver, side] of [[person, -32], [computer, 32]]) Object.assign(driver.car, garageCar(garageWorld(shed), 542, trigger.y + side, 0, 0), { z: 0 }) }
  return { made, person, computer, drive, jam, start() { while (made.phase !== 'racing') drive(1 / second, () => ({ gas: true })) } }
}

test('in a Garage Shed race a person’s jammed car is put back like a computer driver’s, and not before the start', () => {
  const { made, person, computer, drive, jam, start } = jammedInARoom()
  // On the gas all through the countdown, nobody has been anywhere yet.
  assert.equal(made.phase, 'countdown')
  start()
  assert.equal(person.recovery, 0)
  jam()
  drive(2.5, () => ({ gas: true }))
  assert.equal(person.recovery, 0, 'not at once')
  drive(2.5, () => ({ gas: true }))
  assert.equal(computer.recovery, 1)
  assert.equal(person.recovery, 1)
  const apart = Math.hypot(person.car.x - computer.car.x, person.car.y - computer.car.y)
  assert.ok(apart > 40, `not on top of one another: ${apart}`)
  assert.ok(person.sample < 90 && person.gate <= 1 && person.laps === 0, 'it has gained nothing')
})

test('in a Garage Shed race nobody is put back who stands still, brakes, backs up, or is out', () => {
  const ways = {
    parked: () => ({}), 'on the brake': () => ({ brake: true }), 'on both pedals': () => ({ gas: true, brake: true }),
    'a touch of the brake now and then': tick => ({ brake: tick % 120 < 40 }),
    // Less than 2.6 s of trying, and then a pause: again and again.
    'having a go and thinking about it': tick => ({ gas: tick % 360 < 240 }),
  }
  for (const [name, controls] of Object.entries(ways)) {
    const { person, drive, jam, start } = jammedInARoom()
    start()
    jam()
    drive(20, controls)
    assert.equal(person.recovery, 0, name)
  }
  // Out of the round in Elimination its car is not in the race any more, whatever its driver does.
  const { made, person, drive, jam, start } = jammedInARoom('elimination')
  start()
  jam()
  made.outOfRound = [0]
  const { x, y } = person.car
  drive(1, () => ({ gas: true }))
  if (made.phase === 'racing') drive(5, () => ({ gas: true }))
  assert.equal(person.recovery, 0)
  assert.deepEqual([person.car.x, person.car.y], [x, y])
})

test('a person who keeps their place on the treadmill, or is in the pull of the shop vacuum, is not put back', () => {
  const world = garageWorld(shed), { treadmill: belt, vacuum } = shed.gym, cos = Math.cos(belt.heading), sin = Math.sin(belt.heading), middle = belt.length / 2
  const race = garageRace(), driver = race.join(0), { car } = driver, along = () => (car.x - belt.x) * cos + (car.y - belt.y) * sin
  Object.assign(car, garageCar(world, belt.x + middle * cos, belt.y + middle * sin, belt.heading, belt.z * .5 + 3), { vx: beltSpeed * cos, vy: beltSpeed * sin })
  for (let step = 0; step < 12 * second; step++) {
    race.step([{ slot: 0, controls: { ...idleControls, gas: along() < middle } }], true, true)
    assert.equal(driver.surface, 'treadmill')
    assert.ok(Math.abs(along() - middle) < 34, 'it keeps its place')
  }
  assert.equal(driver.recovery, 0)
  // Nose to the vacuum with a foot down: only once it has let go.
  const pulled = garageRace(), held = pulled.join(0), [x, y] = vacuum.mouth
  Object.assign(held.car, garageCar(world, x, y, 0, 0))
  let pulls = 0
  for (let step = 0; step < vacuumCycle * 2 * second; step++) {
    const { recovery } = held, near = Math.hypot(held.car.x - x, held.car.y - y) < vacuum.reach && held.car.phase !== 'crashed'
    pulled.step([{ slot: 0, controls: { ...idleControls, gas: true } }], true, true)
    if (!near || !vacuumAt(pulled.garageState().gym).pull) continue
    pulls++
    assert.equal(held.recovery, recovery)
  }
  assert.ok(pulls > second, pulls + ' steps in its pull')
})
