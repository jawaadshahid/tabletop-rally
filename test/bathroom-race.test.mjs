// The Bathroom in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the
// game's own room code.
import assert from 'node:assert/strict'
import test from 'node:test'

const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { bathroomRace } = await import('../server/bathroom-race.ts')
const { stepElimination } = await import('../server/elimination.ts')
const { courses } = await import('../src/courses.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { bathroom } = await import('../src/bathroom/bathroom-course.ts')
const { bathroomBetween, packBathroom } = await import('../src/bathroom/bathroom-motion.ts')
const { bathroomHazards, cycle, hazardFree } = await import('../src/bathroom/hazards.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const course = courses.bathroom, n = course.points.length, route = garageCourse(bathroom.track), { pads } = bathroom.hazards
const gas = { ...idleControls, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))

/** A room full of simulated drivers. They hold a lane, wander a little, brake for bends and back out when they are stopped. They look out for nothing, except that they aim for the bath toys. */
function roomOf(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'bathroom', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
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
      if (pads.some(pad => Math.hypot(p.x - pad.x, p.y - pad.y) < 160 && Math.abs(car.z - pad.z) < 60)) mind.off *= .9
      const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * mind.off - car.y, p.x - Math.sin(p.heading) * mind.off - car.x) - car.heading)
      const sharp = Math.abs(turned(route.pose(sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(mind.top, sharp > 1.5 ? 240 : sharp > 1 ? 310 : sharp > .6 ? 385 : mind.top)
      player.controls = { ...idleControls, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 }
    }
    stepRoom(room, tick)
  }
  return { room, step, players: [...room.players.values()], get tick() { return tick } }
}

test('the Bathroom is one of the game’s tracks, and four cars line up on it clear of each other', () => {
  assert.equal(course.name, 'Bathroom')
  const race = bathroomRace(), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(hazardFree(bathroom.hazards, car))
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
  assert.deepEqual(room.desk.garageState().bathroom, packBathroom(bathroomHazards(bathroom.hazards)))
})

for (const seed of [1, 3, 6]) test('an Elimination runs to its end, with every round starting clear of everything, seed ' + seed, () => {
  const { room, step } = roomOf(4, 'elimination', { seed, lives: 3 })
  let { round } = room, rounds = 0, view
  // Drivers as even as these can stay level for a long time before one goes wrong.
  for (let i = 0; i < 120 * 1500 && room.phase !== 'finished'; i++) {
    step()
    const { x, y } = room.elimination
    if (room.round !== round) {
      round = room.round
      rounds++
      const cars = [...room.players.keys()].filter(slot => room.lives[slot]).map(slot => room.desk.driver(slot).car)
      for (const [i, car] of cars.entries()) {
        assert.equal(car.phase, 'surface')
        assert.ok(hazardFree(bathroom.hazards, car), 'out of reach of the hazards')
        assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
      }
    } else if (view) assert.ok(Math.hypot(x - view.x, y - view.y) < 40, 'the shared camera never jumps')
    view = { x, y }
  }
  assert.equal(room.phase, 'finished')
  assert.ok(rounds >= 2)
  assert.equal(new Set(room.order).size, 4)
})

test('a round can start again near any part of the road, for as many as are left, and never leaves anyone on the bath toys', () => {
  const race = bathroomRace()
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), back = (sample - course.locate(site.x, site.y, site.z).sample + n) % n
    assert.ok(back * course.length / n < 6 * 545, 'from ' + sample + ' it is ' + (back * course.length / n / 545).toFixed(1) + ' m back')
    assert.ok(pads.every(pad => Math.abs(site.z - pad.z) > 20 || Math.hypot(site.x - pad.x, site.y - pad.y) > pad.radius + 60))
  }
})

test('from the restart nearest the bath, a driver who just puts their foot down gets up speed and over all the pads', () => {
  const race = bathroomRace(), at = course.locate(pads[0].x, pads[0].y, pads[0].z).sample, end = course.locate(bathroom.hazards.ashore.x, bathroom.hazards.ashore.y, bathroom.hazards.ashore.z).sample
  const driver = race.join(0, race.restartNear(at, 1)), { car } = driver
  for (let i = 0; i < 15 / fixedStep && ((driver.sample - end + n) % n) > n / 2; i++) {
    const p = route.pose(driver.sample + (70 + Math.hypot(car.vx, car.vy) * .16) / 21.8)
    race.step([{ slot: 0, controls: { ...gas, steering: limit(turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading) * 2.6) } }], false, true)
    assert.notEqual(car.phase, 'crashed')
  }
  assert.ok((driver.sample - end + n) % n < n / 2, 'got ashore')
})

/** Two cars dropped onto the first bath toy, too slow to be thrown on. */
const ontoPad = (car, aside) => Object.assign(car, { x: pads[0].x + pads[0].radius * .3, y: pads[0].y + aside, z: pads[0].z, vx: 0, vy: 0, vz: 0, phase: 'surface' })

test('cars that stop on a bath toy both go in: put back clear of each other in a Lap Race, a life each in Elimination', () => {
  const race = bathroomRace(), [a, b] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  ontoPad(a.car, -14)
  ontoPad(b.car, 14)
  for (let i = 0; i < 1 / fixedStep; i++) race.step(inputs, true, true)
  assert.ok([a, b].every(({ car }) => car.phase !== 'surface'))
  let told = false
  for (let i = 0; i < 6 / fixedStep; i++) {
    race.step(inputs, true, true)
    told ||= !!race.garageState().bathroom.splashes
  }
  assert.ok(told, 'everyone sees the splash')
  for (const { car, recovery } of [a, b]) {
    assert.equal(car.phase, 'surface')
    assert.equal(recovery, 1)
  }
  assert.ok(!carOverlap(a.car, b.car))
  const { room, players } = roomOf(2, 'elimination')
  stepRoom(room, room.startTick)
  ontoPad(players[0].car, 0)
  for (let i = 1; i < 4 / fixedStep && room.phase === 'racing'; i++) stepRoom(room, room.startTick + i)
  assert.deepEqual(room.lives, [2, 3])
  assert.equal(room.phase, 'countdown')
  assert.deepEqual(room.desk.garageState().bathroom.clock.slice(4), Array(8).fill(0), 'the next round finds the pads up')
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  const gates = route.gates.map((gate, i) => ({ ...gate, i, pose: route.pose(gate.sample) }))
  const first = gates.find(gate => gate.label === 'the pipes'), last = gates.find(gate => gate.label === 'the hairbrush'), from = first.sample - 12
  const race = bathroomRace(), cutter = race.join(0, { ...course.pose(from), z: 0, nextGate: first.i }, 0), honest = race.join(1, { ...course.pose(from + 45), z: 0, nextGate: first.i }, 0), { car } = cutter
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls })), camera = { x: car.x, y: car.y, z: 0, outsideTicks: [] }
  const run = () => {
    race.step(inputs, true, true)
    stepElimination(camera, [cutter, honest].map((driver, slot) => ({ slot, car: driver.car, laps: driver.laps, nextGate: driver.gate, sample: driver.sample, leadSample: driver.leadSample, blockedBranch: driver.blockedBranch })), course)
    assert.equal(camera.leaderSlot, 1)
  }
  run()
  const { x, y } = car, to = last.pose, steps = Math.ceil(Math.hypot(to.x - x, to.y - y) / 10)
  for (let i = 1; i <= steps && !cutter.recovery; i++) {
    Object.assign(car, { x: x + (to.x - x) * i / steps, y: y + (to.y - y) * i / steps, z: 0, vx: 0, vy: 0, phase: 'surface' })
    run()
  }
  for (let i = 0; i < 40 && !cutter.recovery; i++) run()
  assert.equal(cutter.recovery, 1)
  assert.ok(race.garageState().skipped[0])
})

test('before a race the room goes quiet a few seconds after the last car stops', () => {
  const race = bathroomRace()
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
  const { bathroom: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().bathroom, still)
})

test('everyone is told where the hazards are, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  for (let i = 0; i < 90; i++) stepRoom(room, room.startTick + i)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(got.race.setup.track, 'bathroom')
  assert.deepEqual(got.garage.bathroom, room.desk.garageState().bathroom)
  assert.ok(JSON.stringify(got.garage).length < 400)
  const zero = [0, 0, 0, 0]
  const from = { clock: [cycle - .02, 7, 1, 0, ...zero, ...zero], splashes: [[1, 2, 3, .5]] }, to = { clock: [.03, .02, 1.05, 1, .1, 0, 0, 0, .4, 0, 0, 0] }
  const half = bathroomBetween(from, to, .5)
  assert.ok(Math.abs(half.clock.time - .005) < .002, 'over the end of its cycle')
  assert.equal(half.clock.squeezed, 7, 'squeezed again in between')
  assert.ok(Math.abs(half.clock.sprung - 1.025) < .001 && Math.abs(half.clock.pressed - .5) < .001)
  assert.ok(Math.abs(half.clock.dips[0] - .05) < .001 && Math.abs(half.clock.under[0] - .2) < .001)
  assert.ok(Math.abs(half.splashes[0].age - .525) < .001)
  // Drawn from what the server says, a room's hazards are the server's.
  const drawn = bathroomHazards(bathroom.hazards)
  drawn.show(bathroomBetween(got.garage.bathroom))
  assert.deepEqual(packBathroom(drawn), got.garage.bathroom)
})
