import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRaceSetup } from '../server/race-setup.ts'
import { bathroomRace } from '../server/bathroom-race.ts'
import { gamesRace } from '../server/games-race.ts'
import { garageRace } from '../server/garage-race.ts'
import { gardenRace } from '../server/garden-race.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { nurseryRace } from '../server/nursery-race.ts'
import { officeRace } from '../server/office-race.ts'
import { addComputerDrivers, startRace, stepRoom } from '../server/rooms.ts'
import { fixedStep } from '../src/driving.ts'
import { gardenSession } from '../src/garden/garden-course.ts'
import { capsuleSpots, powerUpKinds, powerUps, slickRadius, stickyFor } from '../src/power-ups.ts'
import { decodeSnapshot, encodeSnapshot, idleControls, powerUpWords, raceLaps } from '../src/room-protocol.ts'

const second = 120 // steps
// A straight, level road 6000 units round: a point every 20 units. Capsules stand every 1000 units from 500.
const straight = { n: 300, pose: sample => ({ x: ((sample % 300) + 300) % 300 * 20, y: 0, z: 0, heading: 0 }) }
const car = (x, more = {}) => ({ x, y: 0, z: 0, heading: 0, vx: 300, vy: 0, phase: 'surface', charge: .2, ...more })
/** A driver whose rescues are counted. */
const driver = (slot, x, more) => {
  const made = { slot, car: car(x, more), rescued: 0, recover() { made.rescued++; made.car.phase = 'surface' } }
  return made
}
/** A race whose first capsule holds `kind`. */
function holding(kind) {
  for (let seed = 1; seed < 200; seed++) {
    const picks = powerUps(straight, seed), probe = driver(9, 500)
    picks.step([probe])
    if (picks.motion().events[0][1] === kind) return powerUps(straight, seed)
  }
  assert.fail('no seed opens with ' + kind)
}
const wait = (picks, seconds, drivers = []) => { for (let step = 0; step < seconds * second; step++) picks.step(drivers) }

test('capsules stand spread round the lap on calm, level road, clear of the grid', () => {
  const spots = capsuleSpots(straight)
  assert.deepEqual(spots.map(spot => spot.x), [500, 1500, 2500, 3500, 4500, 5500])
  // A road that never stops turning has nowhere calm enough: a circle a car would be steering round all the way.
  const circle = { n: 300, pose: sample => ({ x: 300 * Math.cos(sample / 300 * 2 * Math.PI), y: 300 * Math.sin(sample / 300 * 2 * Math.PI), z: 0, heading: sample / 300 * 2 * Math.PI + Math.PI / 2 }) }
  assert.deepEqual(capsuleSpots(circle), [])
  // Nor on a ramp, nor where the room says one cannot stand: the nearest good place in that sixth of the lap is taken instead.
  const ramp = { n: 300, pose: sample => ({ ...straight.pose(sample), z: Math.abs(straight.pose(sample).x - 500) < 150 ? 40 - Math.abs(straight.pose(sample).x - 500) / 4 : 0 }) }
  assert.ok(Math.abs(capsuleSpots(ramp)[0].x - 500) > 150)
  const blocked = capsuleSpots(straight, spot => Math.abs(spot.x - 2500) > 60)
  assert.equal(blocked.length, 6)
  assert.ok(Math.abs(blocked[2].x - 2500) > 60 && Math.abs(blocked[2].x - 2500) < 100, 'moved just clear: ' + blocked[2].x)
  // The grid, behind the line and just over it, is kept clear: on this road nothing stands within 70 units past the line or 190 before it.
  for (const { x } of capsuleSpots(straight, spot => spot.x < 300 || spot.x > 5700)) assert.ok(x >= 70 && x <= 6000 - 190, 'one at ' + x)
})

test('every track has five or six capsules, each where a car could stand, on dry road and apart from the others', () => {
  const races = { garage: garageRace, desk: officeRace, games: () => gamesRace(7), bathroom: bathroomRace, garden: gardenRace, kitchen: kitchenRace, nursery: () => nurseryRace(7) }
  for (const [track, start] of Object.entries(races)) {
    const race = start()
    assert.equal(race.garageState().pick, undefined, track + ': none until the race asks for them')
    race.usePowerUps(1)
    const { spots, ready } = race.garageState().pick, n = race.course.n
    assert.ok(spots.length >= 5 && spots.length <= 6, track + ' has ' + spots.length)
    assert.equal(ready, (1 << spots.length) - 1, track + ': all there at the start')
    const gaps = spots.map((sample, i) => (spots[(i + 1) % spots.length] - sample + n) % n)
    assert.ok(Math.min(...gaps) > 30, track + ': two capsules ' + Math.min(...gaps) + ' samples apart')
    for (const sample of spots) assert.ok(sample > 3 && sample < n - 8, track + ': one on the grid at ' + sample)
  }
})

test('driving through a capsule takes it; it is told once, and is back ten seconds later', () => {
  const picks = powerUps(straight, 3), me = driver(0, 400)
  picks.step([me])
  assert.deepEqual(picks.motion(), { spots: [25, 75, 125, 175, 225, 275], ready: 0b111111 }, 'not there yet')
  me.car.x = 490
  picks.step([me])
  const told = picks.motion()
  assert.equal(told.ready, 0b111110)
  assert.equal(told.events.length, 1)
  assert.equal(told.events[0][0], 0)
  assert.ok(powerUpKinds.includes(told.events[0][1]))
  picks.step([me])
  assert.equal(picks.motion().events, undefined, 'still on the spot: nothing more to take, nothing more to tell')
  wait(picks, 9.9, [driver(1, 0)])
  assert.equal(picks.motion().ready, 0b111110)
  wait(picks, .2)
  assert.equal(picks.motion().ready, 0b111111)
  // In the air over one, or on the level below it, a car takes nothing.
  for (const flying of [driver(2, 1500, { phase: 'jump' }), driver(3, 1500, { z: 40 }), driver(4, 1500, { phase: 'crashed' })]) picks.step([flying])
  assert.equal(picks.motion().ready, 0b111111)
})

test('the battery fills the boost', () => {
  const picks = holding('battery'), me = driver(0, 500)
  picks.step([me])
  assert.equal(me.car.charge, 1)
  assert.deepEqual(picks.motion().events, [[0, 'battery']])
})

test('sticky tyres: ten seconds in which nothing makes the car slide, and what was on the tyres is wiped off', () => {
  const picks = holding('sticky'), me = driver(0, 500, { tyres: [{ kind: 'oil', amount: 1 }] })
  picks.step([me])
  assert.equal(me.car.sticky, true)
  assert.equal(me.car.tyres, undefined)
  assert.deepEqual(picks.motion().held, { 0: [stickyFor, 0] })
  me.car.x = 900
  wait(picks, stickyFor - .5, [me])
  assert.equal(me.car.sticky, true)
  assert.deepEqual(picks.motion().held, { 0: [1, 0] }, 'the seconds left, rounded up')
  wait(picks, .6, [me])
  assert.equal(me.car.sticky, false)
  assert.equal(picks.motion().held, undefined)
  // What it does to the handling, on the Garden with oil on every tyre: with sticky tyres the car goes exactly where a clean one goes.
  const drive = prepare => {
    const session = gardenSession()
    for (let step = 0; step < 2.5 * second; step++) session.tick({ ...idleControls, gas: true })
    prepare(session.state.car)
    for (let step = 0; step < .6 * second; step++) session.tick({ ...idleControls, gas: true, steering: 1 })
    return [session.state.car.x, session.state.car.y, session.state.car.heading]
  }
  const oil = car => { car.tyres = [0, 1, 2, 3].map(() => ({ kind: 'oil', amount: .7 })) }
  const clean = drive(() => {}), oiled = drive(oil), sticky = drive(car => { car.sticky = true }), both = drive(car => { oil(car); car.sticky = true })
  assert.deepEqual(both, sticky, 'the oil makes no difference to sticky tyres')
  assert.ok(Math.hypot(oiled[0] - clean[0], oiled[1] - clean[1]) > 8, 'oil alone carries the car wide')
})

test('the safety catch puts the car back on the road after one fall, and only one', () => {
  const picks = holding('catch'), me = driver(0, 500)
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [0, 1] })
  me.car.x = 900
  me.car.phase = 'fall'
  picks.step([me])
  assert.equal(me.rescued, 0, 'still falling')
  me.car.phase = 'crashed'
  picks.step([me])
  assert.equal(me.rescued, 1)
  const told = picks.motion()
  assert.deepEqual(told.events.at(-1), [0, 'saved'])
  assert.equal(told.held, undefined, 'used up')
  me.car.phase = 'crashed'
  picks.step([me])
  assert.equal(me.rescued, 1, 'the next fall is the driver\'s own')
})

test('the oil: left behind the car that took it, it slows and oils whoever drives through, once each, and is gone in fifteen seconds', () => {
  const picks = holding('slick'), me = driver(0, 500), behind = driver(1, 300), sticky = driver(2, 300, { sticky: true })
  picks.step([me, behind, sticky])
  const [[x, y, z, left]] = picks.motion().slicks
  assert.deepEqual([x, y, z, left], [466, 0, 0, 15], 'on the road behind the car, where the capsule stood')
  // The car that dropped it is not caught by it, even reversing over it.
  me.car.x = 466
  picks.step([me, behind, sticky])
  assert.equal(me.car.tyres, undefined)
  assert.equal(me.car.vx, 300)
  // A car beside it misses; one through it does not.
  behind.car.x = 466
  behind.car.y = slickRadius + 3
  picks.step([me, behind, sticky])
  assert.equal(behind.car.tyres, undefined, 'steered round')
  behind.car.y = slickRadius - 3
  sticky.car.x = 466
  picks.step([me, behind, sticky])
  assert.deepEqual(behind.car.tyres, [0, 1, 2, 3].map(() => ({ kind: 'oil', amount: .7 })))
  assert.equal(behind.car.vx, 240, 'four fifths of its speed')
  assert.equal(sticky.car.tyres, undefined, 'sticky tyres roll over it')
  assert.equal(sticky.car.vx, 300)
  assert.deepEqual(picks.motion().events, [[1, 'oiled']])
  picks.step([me, behind, sticky])
  assert.equal(behind.car.vx, 240, 'not slowed again by the same oil')
  wait(picks, 14.5)
  assert.equal(picks.motion().slicks.length, 1)
  wait(picks, .6)
  assert.equal(picks.motion().slicks, undefined)
})

test('the same seed opens the same capsules, and every kind turns up', () => {
  const opened = seed => {
    const picks = powerUps(straight, seed), kinds = []
    for (let lap = 0; lap < 40; lap++) {
      picks.step([driver(0, 500 + lap % 6 * 1000, { phase: lap % 6 ? 'surface' : 'surface' })])
      kinds.push(...(picks.motion().events ?? []).map(([, kind]) => kind))
      wait(picks, 10.1)
    }
    return kinds
  }
  assert.deepEqual(opened(11), opened(11))
  assert.notDeepEqual(opened(11), opened(12))
  assert.deepEqual([...new Set(opened(11))].sort(), [...powerUpKinds].sort())
})

test('the host switches power-ups on and off in the lobby, and the choice travels with every picture of the room', () => {
  const setup = { mode: 'laps', revision: 0, ready: [1], powerUps: true }
  const send = (slot, on) => applyRaceSetup(setup, slot, { action: 'powerUps', on, revision: setup.revision }, false, [0, 1])
  send(1, false)
  assert.equal(setup.powerUps, true, 'not a guest\'s to change')
  send(0, true)
  assert.deepEqual(setup.ready, [1], 'no change, nobody unreadied')
  send(0, false)
  assert.equal(setup.powerUps, undefined)
  assert.deepEqual([setup.ready, setup.revision], [[], 1], 'everyone looks again before the start')
  send(0, 'yes')
  assert.equal(setup.powerUps, undefined)
  send(0, true)
  assert.equal(setup.powerUps, true)
  const picture = on => decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ time: 0, round: 1, idle: false, players: [],
    race: { mode: 'laps', setup: { mode: 'laps', revision: 3, ready: [], ...(on && { powerUps: true }) }, phase: 'practice', countdown: 0, order: [], interrupted: false },
    garage: { blade: 0, water: { clock: 12, fired: 0, pressed: false }, gym: 0, fade: [], lift: [], pick: { spots: [25, 75], ready: 0b10, slicks: [[466, 0, 0, 15]], held: { 1: [4, 1] }, events: [[1, 'oiled']] } } }))))
  assert.equal(picture(true).race.setup.powerUps, true)
  assert.equal(picture(false).race.setup.powerUps, undefined)
  assert.deepEqual(picture(true).garage.pick, { spots: [25, 75], ready: 0b10, slicks: [[466, 0, 0, 15]], held: { 1: [4, 1] }, events: [[1, 'oiled']] })
})

test('a driver is told in a few words about every power-up they take or meet, and both lobby choices travel together', () => {
  for (const what of [...powerUpKinds, 'oiled', 'saved']) assert.match(powerUpWords[what], /\S+ \S+/, what)
  assert.equal(Object.keys(powerUpWords).length, powerUpKinds.length + 2)
  const { setup } = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ time: 0, round: 1, idle: false, players: [],
    race: { mode: 'laps', setup: { mode: 'laps', revision: 1, ready: [], powerUps: true, computers: 2 }, phase: 'practice', countdown: 0, order: [], interrupted: false } })))).race
  assert.deepEqual([setup.powerUps, setup.computers], [true, 2])
})

test('automated race: with power-ups on, three computer drivers still finish three laps of the Bathroom, taking capsules as they go', () => {
  // No person drives. A room whose setup does not ask for power-ups has none: every older test of rooms runs without them.
  const room = on => {
    const made = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
      setup: { mode: 'laps', track: 'bathroom', revision: 0, ready: [], ...(on && { powerUps: true }) },
      players: new Map([[0, { slot: 0, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }]]) }
    startRace(made, 0, 'laps')
    made.phase = 'practice'
    addComputerDrivers(made, 3, 5)
    startRace(made, 0, 'laps')
    return made
  }
  assert.equal(room(false).desk.garageState().pick, undefined)
  const made = room(true), seen = {}
  assert.equal(made.desk.garageState().pick.ready, 0b11111)
  let tick = 0
  for (; tick < made.startTick; tick++) stepRoom(made, tick)
  assert.equal(made.desk.garageState().pick.events, undefined, 'nothing is taken on the grid during the countdown')
  for (; tick < 330 * second && [1, 2, 3].some(slot => made.players.get(slot).laps < raceLaps); tick++) {
    stepRoom(made, tick)
    if (tick % 6 === 0) for (const [, what] of made.desk.garageState().pick.events ?? []) seen[what] = (seen[what] ?? 0) + 1
  }
  assert.deepEqual([1, 2, 3].map(slot => made.players.get(slot).laps), [raceLaps, raceLaps, raceLaps])
  const taken = powerUpKinds.reduce((sum, kind) => sum + (seen[kind] ?? 0), 0)
  assert.ok(taken >= 8, taken + ' capsules taken: ' + JSON.stringify(seen))
})
