// The Garden in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the game's own
// room code. The Garden is not one of the game's tracks yet, so it is put among them here, for these tests alone.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const racers = 'bathroom: bathroomRace }'
registerHooks({ load(url, context, next) {
  const loaded = next(url, context)
  if (!url.endsWith('/server/rooms.ts')) return loaded
  const source = String(loaded.source)
  assert.equal(source.split(racers).length, 2, 'where rooms.ts lists its races')
  return { ...loaded, source: `import { gardenRace } from './garden-race.ts'\n` + source.replace(racers, 'bathroom: bathroomRace, garden: gardenRace }') }
} })
const { courses } = await import('../src/courses.ts')
const { gardenRoomCourse: course } = await import('../src/garden/garden-room-course.ts')
courses.garden = course
const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { gardenRace } = await import('../server/garden-race.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { garden } = await import('../src/garden/garden-course.ts')
const { gardenDriver } = await import('../src/garden/garden-drivers.ts')
const { gardenBetween, packGarden } = await import('../src/garden/garden-motion.ts')
const { gardenCycle, hazardFree, newClock, pigeonAt, plankOf } = await import('../src/garden/hazards.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const n = course.points.length, route = garageCourse(garden.track), { hazards: spec } = garden
const free = car => hazardFree(spec, route, car)
const gas = { ...idleControls, gas: true }

function roomOf(size, mode, { seed = 1, lives } = {}) {
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'garden', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
    players: new Map(Array.from({ length: size }, (_, slot) => [slot, { slot, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }])) }
  const minds = Array.from({ length: size }, (_, slot) => gardenDriver(seed * 10 + slot))
  let tick = 0
  startRace(room, tick, mode)
  function step() {
    tick++
    for (const [slot, player] of room.players) {
      const driver = room.desk.driver(slot)
      if (!driver) continue
      player.inputExpires = tick + 9
      player.controls = minds[slot](driver.car, driver.sample, room.phase === 'racing')
    }
    stepRoom(room, tick)
  }
  return { room, step, players: [...room.players.values()], get tick() { return tick } }
}

test('four cars line up clear of each other and of every hazard', () => {
  const race = gardenRace(), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(free(car))
    assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
  }
})

for (const seed of [1, 4]) test('four drivers finish a Lap Race, and a rematch starts everything afresh, seed ' + seed, () => {
  const { room, step, players, tick } = roomOf(4, 'laps', { seed })
  for (let i = 0; i < 120 * 600 && room.phase !== 'finished'; i++) step()
  assert.equal(room.phase, 'finished')
  assert.deepEqual(players.map(p => p.laps), [3, 3, 3, 3])
  assert.deepEqual([...room.order].sort(), [0, 1, 2, 3])
  const before = room.desk
  for (const { slot } of players) {
    assert.equal(room.phase, 'finished', 'waiting for everyone')
    handleRoomAction(room, tick, slot, { action: 'rematch', revision: room.setup.revision })
  }
  assert.equal(room.phase, 'countdown')
  assert.notEqual(room.desk, before)
  assert.deepEqual(players.map(p => p.laps), [0, 0, 0, 0])
  assert.deepEqual(room.order, [])
  assert.deepEqual(room.desk.garageState().garden, packGarden(newClock(spec)))
})

for (const seed of [1, 3, 5]) test('an Elimination runs to its end, with every round starting clear of everything, seed ' + seed, () => {
  const { room, step } = roomOf(4, 'elimination', { seed, lives: 3 })
  let { round } = room, rounds = 0, view
  for (let i = 0; i < 120 * 600 && room.phase !== 'finished'; i++) {
    step()
    const { x, y } = room.elimination
    if (room.round !== round) {
      round = room.round
      rounds++
      const cars = [...room.players.keys()].filter(slot => room.lives[slot]).map(slot => room.desk.driver(slot).car)
      for (const [i, car] of cars.entries()) {
        assert.equal(car.phase, 'surface')
        assert.ok(free(car), 'out of reach of the hazards')
        assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
      }
      const { bees, tilt } = gardenBetween(room.desk.garageState().garden)
      assert.deepEqual([bees.mood, tilt], ['home', 1], 'no bees left over from the last round')
    } else if (view) assert.ok(Math.hypot(x - view.x, y - view.y) < 40, 'the shared camera never jumps')
    view = { x, y }
  }
  assert.equal(room.phase, 'finished')
  assert.ok(rounds >= 2)
  assert.equal(new Set(room.order).size, 4)
})

test('a round can start again near any part of the road, for as many as are left', () => {
  const race = gardenRace()
  let most = 0
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), back = (sample - course.locate(site.x, site.y, site.z).sample + n) % n * course.length / n / 545
    most = Math.max(most, back)
    assert.ok(back < 8, `from ${sample} it is ${back.toFixed(1)} m back`)
  }
  assert.ok(most > 0)
})

test('the pigeon throws a car over the shortcut in a room too, and it keeps its place', () => {
  const plank = plankOf(spec.seesaw)
  const race = gardenRace(), [flyer, other] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  while (!pigeonAt(race.garageState().garden[0] + .1).sits) race.step(inputs, true, true)
  const foot = route.locate(spec.seesaw.foot.x, spec.seesaw.foot.y, 0).sample
  flyer.route.reset(foot)
  Object.assign(flyer.car, { x: plank.x - plank.ux * plank.half * .6, y: plank.y - plank.uy * plank.half * .6, z: plank.z * .4, vx: 0, vy: 0, heading: Math.atan2(plank.uy, plank.ux), phase: 'surface' })
  let flew = false
  for (let i = 0; i < 3 / fixedStep; i++) {
    race.step(inputs, true, true)
    flew ||= flyer.car.phase === 'jump'
  }
  assert.ok(flew, 'the pigeon throws a car in a room too')
  assert.equal(flyer.recovery, 0, 'the shortcut is allowed')
  assert.equal(other.recovery, 0)
})

test('driving straight across the garden to a later piece of road never moves a driver up, and puts most of them back', () => {
  let tries = 0, back = 0
  for (let from = 0; from < n; from += 80) for (const ahead of [120, 300, 560]) {
    const race = gardenRace(), driver = race.join(0, { ...route.pose(from), nextGate: route.gates.filter(g => route.ahead(g.sample) < route.ahead(from)).length }, 0), { car } = driver, to = route.pose((from + ahead) % n)
    let last = driver.leadSample, stuck = 0, reverse = 0
    tries++
    for (let i = 0; i < 12 / fixedStep && !driver.recovery && Math.hypot(to.x - car.x, to.y - car.y) > 40; i++) {
      stuck = Math.hypot(car.vx, car.vy) < 25 ? stuck + 1 : 0
      if (stuck > 60) { reverse = 50; stuck = 0 }
      const off = Math.atan2(to.y - car.y, to.x - car.x) - car.heading, turn = Math.atan2(Math.sin(off), Math.cos(off))
      race.step([{ slot: 0, controls: reverse-- > 0 ? { ...idleControls, brake: true, steering: .7 } : { ...gas, steering: Math.max(-1, Math.min(1, turn * 2.6)) } }], true, true)
      const gained = ((driver.leadSample - last + n / 2) % n + n) % n - n / 2
      assert.ok(gained < 25 || driver.recovery, `from ${from} towards ${from + ahead}: ${last.toFixed()} to ${driver.leadSample.toFixed()}`)
      last = driver.leadSample
    }
    if (driver.recovery) back++
  }
  assert.ok(back > tries / 2, `${back} of ${tries} put back`)
})

test('before a race the room goes quiet a few seconds after the last car stops', () => {
  const race = gardenRace(), { car } = race.join(0)
  assert.equal(race.moving, false)
  for (let i = 0; i < 30; i++) race.step([{ slot: 0, controls: gas }])
  assert.equal(race.moving, true)
  for (let i = 0; i < 20 / fixedStep && race.moving; i++) {
    car.vx = car.vy = 0
    race.step([{ slot: 0, controls: idleControls }])
  }
  assert.equal(race.moving, false)
  const { garden: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().garden, still)
})

test('everyone is told where the hazards are, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  for (let i = 0; i < 90; i++) stepRoom(room, room.startTick + i)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(got.race.setup.track, 'garden')
  assert.deepEqual(got.garage.garden, room.desk.garageState().garden)
  assert.ok(JSON.stringify(got.garage).length < 400)
  assert.deepEqual(packGarden(gardenBetween(got.garage.garden)), got.garage.garden, 'what is drawn is what was sent')
  const from = newClock(spec), to = newClock(spec)
  Object.assign(from, { time: gardenCycle - .02, tilt: 1 })
  Object.assign(to, { time: .03, tilt: .8 })
  Object.assign(from.ball, { x: 10, scored: 8 })
  Object.assign(to.ball, { x: 20, scored: .02 })
  Object.assign(from.bees, { mood: 'warn', since: 1.29 })
  Object.assign(to.bees, { mood: 'chase', since: .04 })
  const half = gardenBetween(packGarden(from), packGarden(to), .5)
  assert.ok(Math.abs(half.time - .005) < .002, 'over the end of its cycle')
  assert.ok(Math.abs(half.tilt - .9) < .001 && Math.abs(half.ball.x - 15) < .001)
  assert.equal(half.ball.scored, 8, 'a goal in between is told with the next report')
  assert.deepEqual([half.bees.mood, half.bees.since], ['warn', 1.29])
})
