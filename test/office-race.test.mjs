import assert from 'node:assert/strict'
import test from 'node:test'
import { officeRace } from '../server/office-race.ts'
import { startRace, stepRoom } from '../server/rooms.ts'
import { stepElimination } from '../server/elimination.ts'
import { carOverlap } from '../src/car-bounds.ts'
import { courses } from '../src/courses.ts'
import { fixedStep } from '../src/driving.ts'
import { catFree } from '../src/office/cat.ts'
import { chargeSeconds, hazardFree, officeCycle } from '../src/office/hazards.ts'
import { garageCourse } from '../src/garage/garage-physics.ts'
import { office } from '../src/office/office-course.ts'
import { officeBetween, packOffice } from '../src/office/office-motion.ts'
import { decodeSnapshot, encodeSnapshot, idleControls } from '../src/room-protocol.ts'
import { officeRoom } from './office-bots.mjs'

const course = courses.desk, n = course.points.length
const gas = { ...idleControls, gas: true }
const put = (car, sample) => {
  const { x, y, heading } = course.pose(sample)
  return Object.assign(car, { x, y, z: course.heightAt(sample), heading, vx: 0, vy: 0, vz: 0, phase: 'surface' })
}
const roomOf = (size, mode) => {
  const players = Array.from({ length: size }, (_, slot) => ({ slot }))
  const room = { players: new Map(players.map(p => [p.slot, p])), setup: { mode, track: 'desk', revision: 0, ready: [] }, round: 0 }
  startRace(room, 0, mode)
  return { room, players }
}

test('four cars line up on the laptop, on the road and clear of each other', () => {
  const race = officeRace(), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
  }
})

test('four drivers finish a Lap Race of three laps, and a rematch starts everything afresh', () => {
  const { room, step, ...race } = officeRoom(4, 'laps', { seed: 1 })
  for (let i = 0; i < 120 * 420 && room.phase !== 'finished'; i++) step()
  assert.equal(room.phase, 'finished')
  assert.deepEqual([...room.players.values()].map(p => p.laps), [3, 3, 3, 3])
  assert.deepEqual([...room.order].sort(), [0, 1, 2, 3])
  startRace(room, 0, 'laps')
  assert.deepEqual(room.desk.propChanges(), [])
  assert.equal(room.desk.garageState().office[0], 0)
})

for (const seed of [1, 5]) test('an Elimination runs to its end, with every round starting clear of everything, seed ' + seed, () => {
  const { room, step } = officeRoom(4, 'elimination', { seed, lives: 2 })
  let round = room.round, rounds = 0, view
  for (let i = 0; i < 120 * 400 && room.phase !== 'finished'; i++) {
    step()
    const { x, y } = room.elimination
    if (room.round !== round) {
      round = room.round
      rounds++
      const cars = [...room.players.keys()].filter(slot => room.lives[slot]).map(slot => room.desk.driver(slot).car)
      for (const [i, car] of cars.entries()) {
        assert.equal(car.phase, 'surface')
        assert.ok(hazardFree(office.hazards, car) && catFree(car), 'out of reach of what moves')
        assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
      }
    } else if (view) assert.ok(Math.hypot(x - view.x, y - view.y) < 40, 'the shared camera never jumps')
    view = { x, y }
  }
  assert.equal(room.phase, 'finished')
  assert.ok(rounds >= 2)
  assert.equal(new Set(room.order).size, 4)
})

test('a round can start again near any part of the road, for as many as are left', () => {
  const race = officeRace()
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), back = (sample - course.locate(site.x, site.y, site.z).sample + n) % n
    assert.ok(back * course.length / n < 3.2 * 545, 'from ' + sample + ' it is ' + back + ' back')
  }
})

test('a driver who crashes is put back on the road in a Lap Race, and loses a life in Elimination', () => {
  const lap = officeRace(), driver = lap.join(0)
  for (let i = 0; i < 60; i++) lap.step([{ slot: 0, controls: gas }], true, true)
  driver.car.phase = 'crashed'
  for (let i = 0; i < 3 / fixedStep && driver.car.phase === 'crashed'; i++) lap.step([{ slot: 0, controls: idleControls }], true, true)
  assert.equal(driver.car.phase, 'surface')
  assert.equal(driver.recovery, 1)
  const { room, players } = roomOf(2, 'elimination')
  stepRoom(room, room.startTick)
  Object.assign(players[0].car, { phase: 'crashed' })
  stepRoom(room, room.startTick + 1)
  assert.deepEqual(room.lives, [2, 3])
  assert.equal(room.phase, 'countdown')
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  // The same cut as in office.test.mjs: over the open floor from the chair to the way up to the cabinet.
  const race = officeRace(), gates = garageCourse(office.track).gates
  const chair = gates.findIndex(g => g.label === 'the chair'), from = gates[chair].sample - 12
  const site = { ...course.pose(from), z: 0, nextGate: chair }
  const cutter = race.join(0, site, 0), honest = race.join(1, { ...course.pose(from + 6), z: 0, nextGate: chair }, 0), { car } = cutter
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  const camera = { x: car.x, y: car.y, z: 0, outsideTicks: [] }
  const run = () => {
    race.step(inputs, true, true)
    stepElimination(camera, [cutter, honest].map((driver, slot) => ({ slot, car: driver.car, laps: driver.laps, nextGate: driver.gate, sample: driver.sample, leadSample: driver.leadSample, blockedBranch: driver.blockedBranch })), course)
    assert.equal(camera.leaderSlot, 1)
  }
  run()
  const { x, y } = car, later = course.pose(gates.find(g => g.label === 'the suitcase').sample), steps = Math.ceil(Math.hypot(later.x - x, later.y - y) / 10)
  for (let i = 1; i <= steps && !cutter.recovery; i++) {
    Object.assign(car, { x: x + (later.x - x) * i / steps, y: y + (later.y - y) * i / steps, z: 0, vx: 0, vy: 0, phase: 'surface' })
    run()
  }
  for (let i = 0; i < 40 && !cutter.recovery; i++) run()
  assert.equal(cutter.recovery, 1)
  assert.equal(race.garageState().skipped[0], 'the chair')
  assert.ok(Math.hypot(car.x - x, car.y - y) < 300, 'put back near where it left, with room to pull away')
})

test('the charging pad holds one car of two, and lets it go', () => {
  const race = officeRace(), [a, b] = [race.join(0).car, race.join(1).car], { charger } = office.hazards
  Object.assign(a, { x: charger.x, y: charger.y, z: charger.z, vx: 0, vy: 0, phase: 'surface' })
  Object.assign(b, { x: charger.x + 45, y: charger.y, z: charger.z, vx: 0, vy: 0, phase: 'surface' })
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  let held = 0, hopped = false
  for (let i = 0; i < (chargeSeconds + .5) / fixedStep; i++) {
    race.step(inputs, true, true)
    held = Math.max(held, race.garageState().office[2])
    hopped ||= a.phase === 'jump'
  }
  assert.ok(held > chargeSeconds * .9)
  assert.ok(hopped)
})

test('before a race the room goes quiet a few seconds after the last car stops', () => {
  const race = officeRace()
  race.join(0)
  assert.equal(race.moving, false)
  for (let i = 0; i < 30; i++) race.step([{ slot: 0, controls: gas }])
  assert.equal(race.moving, true)
  const car = race.driver(0).car
  for (let i = 0; i < 20 / fixedStep && race.moving; i++) {
    car.vx = car.vy = 0
    race.step([{ slot: 0, controls: idleControls }])
  }
  assert.equal(race.moving, false)
  const { office: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().office, still)
})

test('everyone is told where the moving things are, and they never run backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  for (let i = 0; i < 90; i++) stepRoom(room, room.startTick + i)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.deepEqual(got.garage.office, room.desk.garageState().office)
  assert.ok(JSON.stringify(got.garage).length < 400)
  const cat = { spot: 1, mood: 'swipe', since: .1, bearing: 3.1 }, clock = { time: officeCycle - .02, swung: 4, held: .9, zapped: 9 }
  const from = packOffice({ clock, cat }), to = packOffice({ clock: { time: .03, swung: .05, held: 0, zapped: .01 }, cat: { ...cat, since: .15, bearing: -3.1 } })
  const half = officeBetween(from, to, .5)
  assert.ok(Math.abs(half.clock.time - .005) < .002, 'over the end of its cycle')
  assert.equal(half.clock.swung, 4)
  assert.equal(half.clock.held, .9)
  assert.ok(Math.abs(half.cat.since - .125) < .001)
  assert.ok(Math.abs(half.cat.bearing) > 3.1)
})
