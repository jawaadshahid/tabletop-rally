// The Supermarket in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the
// game's own room code.
import assert from 'node:assert/strict'
import test from 'node:test'

const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { supermarketRace } = await import('../server/supermarket-race.ts')
const { stepElimination } = await import('../server/elimination.ts')
const { courses } = await import('../src/courses.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { supermarket } = await import('../src/supermarket/supermarket-course.ts')
const { supermarketBetween, packSupermarket } = await import('../src/supermarket/supermarket-motion.ts')
const { hazardFree, restingClock } = await import('../src/supermarket/hazards.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const course = courses.supermarket, n = course.points.length, route = garageCourse(supermarket.track)
const gas = { ...idleControls, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))

/** A room full of simulated drivers. They hold a lane, wander a little, brake for bends and back out when they are stopped. They look out for nothing. */
function roomOf(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'supermarket', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
    players: new Map(Array.from({ length: size }, (_, slot) => [slot, { slot, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }])) }
  const minds = Array.from({ length: size }, () => ({ off: 0, wish: 0, back: 0, slow: 0, steer: 0, top: top * (.8 + .2 * random()) }))
  let tick = 0
  startRace(room, tick, mode)
  function step() {
    tick++
    for (const [slot, player] of room.players) {
      const mind = minds[slot], driver = room.desk.driver(slot), car = driver?.car
      if (!car) continue
      player.inputExpires = tick + 9
      if (room.phase !== 'racing') { mind.back = mind.slow = 0; continue }
      const { sample } = driver, speed = Math.hypot(car.vx, car.vy)
      if (tick % 60 === 0) mind.wish = (random() * 2 - 1) * rough
      mind.off += (mind.wish - mind.off) * .02
      if (mind.back-- > 0) {
        player.controls = { ...idleControls, brake: true, steering: mind.steer }
        continue
      }
      mind.slow = speed < 25 && car.phase !== 'crashed' ? mind.slow + 1 : 0
      if (mind.slow > 120) Object.assign(mind, { slow: 0, back: 40 + random() * 70, steer: random() * 2 - 1 })
      const p = route.pose(sample + (70 + speed * .16) / 21.8)
      const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * mind.off - car.y, p.x - Math.sin(p.heading) * mind.off - car.x) - car.heading)
      const sharp = Math.abs(turned(route.pose(sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(mind.top, sharp > 1.5 ? 240 : sharp > 1 ? 310 : sharp > .6 ? 385 : mind.top)
      player.controls = { ...idleControls, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 }
    }
    stepRoom(room, tick)
  }
  return { room, step, players: [...room.players.values()], get tick() { return tick } }
}

test('the Supermarket is one of the game’s tracks, and four cars line up on it clear of each other', () => {
  assert.equal(course.name, 'Supermarket')
  const race = supermarketRace(), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(hazardFree(supermarket.hazards, car))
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
  assert.deepEqual(room.desk.propChanges(), [])
  assert.deepEqual(room.desk.garageState().supermarket, packSupermarket(restingClock()))
})

for (const seed of [1, 3, 6]) test('an Elimination runs to its end, with every round starting clear of everything, seed ' + seed, () => {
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
        assert.ok(hazardFree(supermarket.hazards, car), 'out of reach of the hazards')
        assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
      }
    } else if (view) assert.ok(Math.hypot(x - view.x, y - view.y) < 40, 'the shared camera never jumps')
    view = { x, y }
  }
  assert.equal(room.phase, 'finished')
  assert.ok(rounds >= 2)
  assert.equal(new Set(room.order).size, 4)
})

test('a round can start again near any part of the road, and from there a driver who starts from a standstill gets on', () => {
  const race = supermarketRace(), tried = new Set()
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), at = course.locate(site.x, site.y, site.z).sample, back = (sample - at + n) % n
    assert.ok(back * course.length / n < 8 * 545, 'from ' + sample + ' it is ' + (back * course.length / n / 545).toFixed(1) + ' m back')
    if (tried.has(Math.round(at))) continue
    tried.add(Math.round(at))
    const alone = supermarketRace(), mine = alone.join(0, site), { car } = mine
    // Long enough for the trolley to cross in front of it once.
    for (let i = 0; i < 16 / fixedStep && (mine.sample - at + n) % n < 110; i++) {
      const speed = Math.hypot(car.vx, car.vy), p = route.pose(mine.sample + (70 + speed * .16) / 21.8), turn = turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading)
      alone.step([{ slot: 0, controls: { ...gas, steering: limit(turn * 2.6), gas: speed < 300 } }], true, true)
    }
    assert.ok((mine.sample - at + n) % n >= 110, 'gets on from ' + Math.round(at))
  }
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  // From beside the fruit, between the crisps and the pallet and along the front of the shelves, to where the road comes back.
  const first = route.gates.findIndex(g => g.label === 'the fruit and vegetables'), last = route.gates.findIndex(g => g.label === 'the stock trolley')
  assert.ok(first >= 0 && last > first)
  const from = route.gates[first].sample - 12, race = supermarketRace()
  const cutter = race.join(0, { ...course.pose(from), z: route.pose(from).z, nextGate: first }, 0), honest = race.join(1, { ...course.pose(from + 45), z: route.pose(from + 45).z, nextGate: first }, 0), { car } = cutter
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls })), camera = { x: car.x, y: car.y, z: car.z, outsideTicks: [] }
  const run = () => {
    race.step(inputs, true, true)
    stepElimination(camera, [cutter, honest].map((driver, slot) => ({ slot, car: driver.car, laps: driver.laps, nextGate: driver.gate, sample: driver.sample, leadSample: driver.leadSample, blockedBranch: driver.blockedBranch })), course)
    assert.equal(camera.leaderSlot, 1)
  }
  run()
  const plan = (x, y) => ({ x: (x - 4.6) * 545, y: (y - 3.5) * 545 })
  for (const aim of [plan(1.4, 2.6), plan(2.7, 2.66), plan(6.5, 2.68), plan(6.9, 3.02)]) {
    const { x, y } = car, steps = Math.ceil(Math.hypot(aim.x - x, aim.y - y) / 10)
    for (let i = 1; i <= steps && !cutter.recovery; i++) {
      Object.assign(car, { x: x + (aim.x - x) * i / steps, y: y + (aim.y - y) * i / steps, z: 0, vx: 0, vy: 0, phase: 'surface' })
      run()
    }
  }
  for (let i = 0; i < 40 && !cutter.recovery; i++) run()
  assert.equal(cutter.recovery, 1)
  assert.ok(race.garageState().skipped[0])
})

test('before a race the room goes quiet a few seconds after the last car stops', () => {
  const race = supermarketRace()
  race.join(0)
  assert.equal(race.moving, false)
  for (let i = 0; i < 30; i++) race.step([{ slot: 0, controls: gas }])
  assert.equal(race.moving, true)
  const { car } = race.driver(0)
  for (let i = 0; i < 20 / fixedStep && race.moving; i++) {
    car.vx = car.vy = 0
    race.step([{ slot: 0, controls: idleControls }])
  }
  assert.equal(race.moving, false)
  const { supermarket: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().supermarket, still)
})

test('everyone is told where the hazards are, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  const opened = new Set()
  for (let i = 0; i < 26 / fixedStep; i++) {
    stepRoom(room, room.startTick + i)
    opened.add(room.desk.garageState().supermarket[1])
  }
  assert.ok(opened.size >= 3, 'different lids open: ' + opened.size)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(got.race.setup.track, 'supermarket')
  assert.deepEqual(got.garage.supermarket, room.desk.garageState().supermarket)
  assert.ok(JSON.stringify(got.garage).length < 400)
  assert.deepEqual(packSupermarket(supermarketBetween(got.garage.supermarket)), got.garage.supermarket)
})
