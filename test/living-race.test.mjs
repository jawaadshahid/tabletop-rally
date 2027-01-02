// The Living Room in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the
// game's own room code.
import assert from 'node:assert/strict'
import test from 'node:test'

const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { livingRace } = await import('../server/living-race.ts')
const { stepElimination } = await import('../server/elimination.ts')
const { courses } = await import('../src/courses.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { living } = await import('../src/living/living-course.ts')
const { livingBetween, packLiving } = await import('../src/living/living-motion.ts')
const { hazardFree, livingCycle, restingClock, restGoes, restReady } = await import('../src/living/hazards.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const course = courses.living, n = course.points.length, route = garageCourse(living.track), { footrest } = living.hazards
const gas = { ...idleControls, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))

/** A room full of simulated drivers. They hold a lane, wander a little, brake for bends and back out when they are stopped. They look out for nothing. */
function roomOf(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'living', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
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

test('the Living Room is one of the game’s tracks, and four cars line up on it clear of each other', () => {
  assert.equal(course.name, 'Living Room')
  const race = livingRace(), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(hazardFree(living.hazards, car))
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
  assert.deepEqual(room.desk.garageState().living, packLiving(restingClock()))
})

for (const seed of [1, 3, 6]) test('an Elimination runs to its end, with every round starting clear of everything, seed ' + seed, () => {
  const { room, step } = roomOf(4, 'elimination', { seed, lives: 3 })
  let { round } = room, rounds = 0, view
  // Two drivers as even as these can keep it up for a quarter of an hour, and the hazards' timing differs from run to run.
  for (let i = 0; i < 120 * 2400 && room.phase !== 'finished'; i++) {
    step()
    const { x, y } = room.elimination
    if (room.round !== round) {
      round = room.round
      rounds++
      const cars = [...room.players.keys()].filter(slot => room.lives[slot]).map(slot => room.desk.driver(slot).car)
      for (const [i, car] of cars.entries()) {
        assert.equal(car.phase, 'surface')
        assert.ok(hazardFree(living.hazards, car), 'out of reach of the hazards')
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
  const race = livingRace(), tried = new Set()
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), at = course.locate(site.x, site.y, site.z).sample, back = (sample - at + n) % n
    assert.ok(back * course.length / n < 8 * 545, 'from ' + sample + ' it is ' + (back * course.length / n / 545).toFixed(1) + ' m back')
    if (tried.has(Math.round(at))) continue
    tried.add(Math.round(at))
    const alone = livingRace(), mine = alone.join(0, site), { car } = mine
    // Long enough for the vacuum to cross in front of it once.
    for (let i = 0; i < 16 / fixedStep && (mine.sample - at + n) % n < 110; i++) {
      const speed = Math.hypot(car.vx, car.vy), p = route.pose(mine.sample + (70 + speed * .16) / 21.8), turn = turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading)
      alone.step([{ slot: 0, controls: { ...gas, steering: limit(turn * 2.6), gas: speed < 300 } }], true, true)
    }
    assert.ok((mine.sample - at + n) % n >= 110, 'gets on from ' + Math.round(at))
  }
})

/** A car set down here, on its wheels. */
const put = (car, x, y, z, heading, speed = 0) => Object.assign(car, { x, y, z, heading, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading), vz: 0, phase: 'surface' })

test('two cars on the footrest are both thrown to the plank, and come down clear of each other', () => {
  const race = livingRace(3), [a, b] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  put(a.car, footrest.x - 45, footrest.y + 30, footrest.z, -Math.PI / 2)
  put(b.car, footrest.x + 45, footrest.y - 30, footrest.z, -Math.PI / 2)
  let flew = 0, told = 0
  for (let i = 0; i < 4 / fixedStep; i++) {
    race.step(inputs, true, true)
    if (race.garageState().living[5] < restGoes) told++
    flew = Math.max(flew, [a, b].filter(d => d.car.phase === 'jump' && d.car.z > 200).length)
  }
  assert.equal(flew, 2)
  for (const { car } of [a, b]) {
    assert.equal(car.phase, 'surface')
    assert.ok(car.z > footrest.aim.z - 3 && course.locate(car.x, car.y, car.z).distance < 60, 'on the plank: ' + car.z)
  }
  assert.ok(!carOverlap(a.car, b.car))
  assert.ok(Math.abs(told * fixedStep - restGoes) < .03, 'everybody is told that it is about to go')
  assert.equal(race.garageState().living[5], restReady)
})

test('on the server too, a car that is put back out of the footrest’s throw stands still, and the other one flies on', () => {
  const race = livingRace(3), [a, b] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  for (const [driver, side] of [[a, -40], [b, 40]]) Object.assign(driver.car, { x: footrest.x + side, y: footrest.y, z: footrest.z, heading: Math.PI / 2, vx: 0, vy: 0, vz: 0 })
  for (let k = 0; a.car.phase !== 'jump' || b.car.phase !== 'jump'; k++) { assert.ok(k < 120); race.step(inputs, true, true) }
  for (let k = 0; k < 40; k++) race.step(inputs, true, true)
  a.recover()
  const { x, y, heading } = a.car
  for (let k = 0; k < 180; k++) race.step(inputs, true, true)
  assert.ok(Math.hypot(a.car.x - x, a.car.y - y) < 1 && Math.abs(turned(a.car.heading - heading)) < .01)
  assert.ok(Math.abs(b.car.z - footrest.aim.z) < 3 && Math.hypot(b.car.x - footrest.aim.x, b.car.y - footrest.aim.y) < 200)
})

test('a car thrown on to the plank does not knock whoever is there off its side', () => {
  for (const aside of [-14, 0, 14]) for (const along of [-60, -30, 0, 30, 60]) {
    const race = livingRace(3), [thrown, there] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
    put(thrown.car, footrest.x, footrest.y, footrest.z, -Math.PI / 2)
    put(there.car, footrest.aim.x + aside, footrest.aim.y + along, footrest.aim.z, -Math.PI / 2)
    for (let i = 0; i < 3 / fixedStep; i++) {
      race.step(inputs, true, true)
      for (const { car } of [thrown, there]) assert.ok(car.phase !== 'crashed' && car.phase !== 'fall', `${aside}, ${along}: ${car.phase}`)
    }
    assert.ok(!carOverlap(thrown.car, there.car))
  }
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  // From the rug's left side straight over the rug to its right side.
  const first = route.gates.findIndex(g => g.label === 'the ruck in the rug'), last = route.gates.findIndex(g => g.label === 'the armchair')
  assert.ok(first >= 0 && last > first)
  const from = route.gates[first].sample - 12, race = livingRace()
  const cutter = race.join(0, { ...course.pose(from), z: route.pose(from).z, nextGate: first }, 0), honest = race.join(1, { ...course.pose(from + 45), z: route.pose(from + 45).z, nextGate: first }, 0), { car } = cutter
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls })), camera = { x: car.x, y: car.y, z: car.z, outsideTicks: [] }
  const run = () => {
    race.step(inputs, true, true)
    stepElimination(camera, [cutter, honest].map((driver, slot) => ({ slot, car: driver.car, laps: driver.laps, nextGate: driver.gate, sample: driver.sample, leadSample: driver.leadSample, blockedBranch: driver.blockedBranch })), course)
    assert.equal(camera.leaderSlot, 1)
  }
  run()
  // Round the coffee table and the atlas, which are solid: over the open rug behind them.
  const to = route.pose(route.gates[last].sample), plan = (x, y) => ({ x: (x - 4.3) * 545, y: (y - 3.3) * 545 })
  for (const aim of [plan(3.3, 2.6), plan(5.9, 2.6), plan(6.5, 3.05), to]) {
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
  const race = livingRace()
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
  const { living: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().living, still)
})

test('everyone is told where the hazards are, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  const embers = new Set(), books = new Set()
  for (let i = 0; i < 26 / fixedStep; i++) {
    stepRoom(room, room.startTick + i)
    const [, ember, , book] = room.desk.garageState().living
    embers.add(ember)
    books.add(book)
  }
  assert.ok(embers.size >= 3 && books.size >= 3, 'they land in different places: ' + embers.size + ', ' + books.size)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(got.race.setup.track, 'living')
  assert.deepEqual(got.garage.living, room.desk.garageState().living)
  assert.ok(JSON.stringify(got.garage).length < 400)
  assert.deepEqual(packLiving(livingBetween(got.garage.living)), got.garage.living)
  const half = livingBetween([livingCycle - .02, 3, 1, 4, 2, restReady], [.03, 5, 3, 6, 4, .01], .5)
  assert.ok(Math.abs(half.time - .005) < .002, 'over the end of its cycle')
  assert.deepEqual([half.embers, half.books], [[5, 3], [6, 4]], 'the new ember and the new book are there from the moment their turn begins')
  assert.equal(half.rest, restReady, 'the footrest was not set off until just before the second report')
  assert.ok(Math.abs(livingBetween([5, 3, 1, 4, 2, .2], [5.05, 3, 1, 4, 2, .25], .5).rest - .225) < 1e-9)
  const before = livingBetween([2.9, 3, 1, 4, 2], [2.95, 3, 1, 4, 2], .5)
  assert.deepEqual([before.embers, before.books], [[3, 1], [4, 2]])
})
