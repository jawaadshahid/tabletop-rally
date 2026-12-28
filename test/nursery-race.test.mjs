// The Nursery in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the
// game's own room code.
import assert from 'node:assert/strict'
import test from 'node:test'

const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { nurseryRace } = await import('../server/nursery-race.ts')
const { stepElimination } = await import('../server/elimination.ts')
const { courses } = await import('../src/courses.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { nursery } = await import('../src/nursery/nursery-course.ts')
const { nurseryBetween, packNursery } = await import('../src/nursery/nursery-motion.ts')
const { bubblesAt, hazardFree, nurseryHazards } = await import('../src/nursery/hazards.ts')
const { babyLife, calm, handAt } = await import('../src/nursery/baby.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const course = courses.nursery, n = course.points.length, route = garageCourse(nursery.track), spec = nursery.hazards
const gas = { ...idleControls, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const step = course.length / n

/** A room full of simulated drivers. They hold a lane, wander a little, brake for bends and back out when they are stopped. They look out for nothing. */
function roomOf(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'nursery', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
    players: new Map(Array.from({ length: size }, (_, slot) => [slot, { slot, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }])) }
  const minds = Array.from({ length: size }, () => ({ off: 0, wish: 0, back: 0, slow: 0, steer: 0, top: top * (.8 + .2 * random()) }))
  let tick = 0
  startRace(room, tick, mode)
  // The same baby every time, so that a failure can be looked into.
  room.desk = nurseryRace(seed)
  for (const player of room.players.values()) player.car = room.desk.join(player.slot).car
  function go() {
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
      mind.slow = speed < 25 && car.phase === 'surface' ? mind.slow + 1 : 0
      if (mind.slow > 120) Object.assign(mind, { slow: 0, back: 40 + random() * 70, steer: random() * 2 - 1 })
      const p = route.pose(sample + (70 + speed * .16) / step)
      const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * mind.off - car.y, p.x - Math.sin(p.heading) * mind.off - car.x) - car.heading)
      const sharp = Math.abs(turned(route.pose(sample + (120 + speed * .45) / step).heading - car.heading)), most = Math.min(mind.top, sharp > 1.5 ? 240 : sharp > 1 ? 310 : sharp > .6 ? 385 : mind.top)
      player.controls = { ...idleControls, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 }
    }
    stepRoom(room, tick)
  }
  return { room, step: go, players: [...room.players.values()], get tick() { return tick } }
}

test('four cars line up on the Nursery’s start clear of each other and of every hazard', () => {
  assert.equal(course.name, 'Nursery')
  const race = nurseryRace(1), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(hazardFree(spec, car))
    assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
  }
})

for (const seed of [1, 4]) test('four drivers finish a Lap Race, and a rematch starts everything afresh, seed ' + seed, () => {
  const { room, step, players, tick } = roomOf(4, 'laps', { seed })
  let ridden = false
  for (let i = 0; i < 120 * 600 && room.phase !== 'finished'; i++) {
    step()
    ridden ||= !!room.desk.garageState().nursery.rides
  }
  assert.equal(room.phase, 'finished')
  assert.ok(ridden, 'somebody was carried by the baby or a bubble')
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
  const { clock: [time, baby, popped], rides } = room.desk.garageState().nursery
  assert.deepEqual([time, popped, rides], [0, 0, undefined])
  assert.notEqual(baby, seed, 'the baby has another day')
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
        assert.ok(hazardFree(spec, car), 'out of reach of the hazards')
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
  const race = nurseryRace(1)
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), back = (sample - course.locate(site.x, site.y, site.z).sample + n) % n
    assert.ok(Math.hypot(site.x - spec.pit.x, site.y - spec.pit.y) > spec.pit.radius, 'never among the balls')
    assert.ok(back * step < 6 * 545, 'from ' + sample + ' it is ' + (back * step / 545).toFixed(1) + ' m back')
  }
})

/** Until the baby's hand is out over the road, with one car waiting under it and any others parked far away. */
function caught(race, others = 0) {
  const watch = nurseryHazards(spec, race.garageState().nursery.clock[1]), drivers = Array.from({ length: 1 + others }, (_, slot) => race.join(slot))
  const inputs = drivers.map((_, slot) => ({ slot, controls: idleControls }))
  for (let i = 0; i < 90 / fixedStep; i++) {
    race.step(inputs, true, true)
    const { clock: [time] } = race.garageState().nursery, hand = handAt(spec.baby, watch.baby(), time)
    if (!hand?.warning || hand.open < .7) continue
    const { grab, ahead } = hand.spot, { car } = drivers[0]
    Object.assign(car, { x: grab.x, y: grab.y, z: grab.z, heading: Math.atan2(ahead[1], ahead[0]), vx: 0, vy: 0, vz: 0, phase: 'surface' })
    for (let k = 0; k < 2 / fixedStep; k++) {
      race.step(inputs, true, true)
      if (race.garageState().nursery.rides) return { drivers, inputs, hand }
    }
  }
  assert.fail('never caught')
}

test('everyone is told whose car the baby has, and it is set down for everyone', () => {
  const race = nurseryRace(2), { drivers, inputs } = caught(race, 1), { car } = drivers[0], { rides } = race.garageState().nursery
  assert.deepEqual(Object.keys(rides), ['0'])
  const told = nurseryBetween(race.garageState().nursery)
  assert.equal(told.rides[0].by, 'hand')
  assert.ok(Math.hypot(told.rides[0].spot.grab.x - car.x, told.rides[0].spot.grab.y - car.y) < 60)
  assert.equal(told.rides[1], undefined)
  for (let i = 0; i < 2 / fixedStep; i++) race.step(inputs, true, true)
  assert.equal(race.garageState().nursery.rides, undefined)
  assert.equal(car.phase, 'surface')
})

test('a driver who leaves, or joins the next round, while the baby holds their car does not leave its hand full', () => {
  for (const how of ['leaves', 'joins again']) {
    const race = nurseryRace(2)
    caught(race, 1)
    if (how === 'leaves') race.leave(0)
    else race.join(0)
    race.step([{ slot: 1, controls: idleControls }])
    assert.equal(race.garageState().nursery.rides, undefined)
    // It can take another car afterwards.
    const watch = nurseryHazards(spec, 2), { car } = race.driver(1)
    let again = false
    for (let i = 0; i < 90 / fixedStep && !again; i++) {
      const hand = handAt(spec.baby, watch.baby(), race.garageState().nursery.clock[0])
      if (hand?.warning && hand.open >= .7) Object.assign(car, { x: hand.spot.grab.x, y: hand.spot.grab.y, z: hand.spot.grab.z, vx: 0, vy: 0, vz: 0, phase: 'surface' })
      race.step([{ slot: 1, controls: idleControls }], true, true)
      again = !!race.garageState().nursery.rides?.[1]
    }
    assert.ok(again, how)
  }
})

test('a car set down on top of another ends up beside it, and both can drive on', () => {
  const race = nurseryRace(2), { drivers: [held, parked], inputs, hand: { spot: { put, ahead } } } = caught(race, 1)
  Object.assign(parked.car, { x: put.x, y: put.y, z: put.z, heading: Math.atan2(ahead[1], ahead[0]), vx: 0, vy: 0, vz: 0, phase: 'surface' })
  for (let i = 0; i < 2.5 / fixedStep; i++) race.step(inputs, true, true)
  assert.ok(!carOverlap(held.car, parked.car) || Math.abs(held.car.z - parked.car.z) > 15)
  const from = [held, parked].map(driver => driver.sample)
  const follow = ({ car, sample }) => { const p = route.pose(sample + 90 / step); return { ...gas, steering: limit(turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading) * 2.6) } }
  for (let i = 0; i < 4 / fixedStep; i++) race.step([held, parked].map((driver, slot) => ({ slot, controls: follow(driver) })), true, true)
  for (const [i, driver] of [held, parked].entries()) assert.ok((driver.sample - from[i] + n) % n * step > 300, 'car ' + i + ' drove on')
})

test('one car’s lullaby sends the baby to sleep for everybody, and a rematch has none', () => {
  const race = nurseryRace(2), drivers = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls })), { car } = drivers[1]
  for (let i = 0; i < 3 / fixedStep; i++) race.step(inputs, true, true)
  assert.equal(race.garageState().nursery.clock.length, 3)
  Object.assign(car, { x: spec.lullaby.x, y: spec.lullaby.y, z: 0, vx: 0, vy: 0, vz: 0, phase: 'surface' })
  race.step(inputs, true, true)
  // A phone that is only told the server's state draws the same baby.
  const phone = nurseryHazards(spec)
  let asleep = 0
  for (let i = 0; i < 40 / fixedStep; i++) {
    race.step(inputs, true, true)
    if (i % 60) continue
    const { clock } = nurseryBetween(race.garageState().nursery)
    phone.show(clock)
    assert.equal(clock.lulls.length, 1)
    const { act } = phone.baby().actAt(clock.time), since = clock.time - clock.lulls[0]
    assert.deepEqual(act, babyLife(spec.baby, 2, clock.lulls).actAt(clock.time).act)
    if (since > 6.5 && since < calm) assert.equal(handAt(spec.baby, phone.baby(), clock.time), undefined)
    asleep += act.kind === 'nap'
  }
  assert.ok(asleep > 10)
  assert.deepEqual(nurseryRace(3).garageState().nursery.clock.slice(3), [])
})

test('two cars at one bubble: it takes one, and everyone sees it gone', () => {
  const race = nurseryRace(1), drivers = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  for (let i = 0; i < 2 / fixedStep; i++) race.step(inputs, true, true)
  const [b] = bubblesAt(spec.bubbles, race.garageState().nursery.clock[0])
  drivers.forEach(({ car }, k) => Object.assign(car, { x: b.x, y: b.y + (k ? 14 : -14), z: spec.bubbles.z, heading: 0, vx: 0, vy: 0, vz: 0, phase: 'surface' }))
  race.step(inputs, true, true)
  const { nursery: now } = race.garageState(), { clock, rides } = nurseryBetween(now)
  assert.equal(Object.values(now.rides).length, 1)
  assert.equal(rides.find(ride => ride).by, 'bubble')
  assert.deepEqual(clock.popped, spec.bubbles.rows.map((_, i) => i === 0))
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  // Over the toys from the lane that leads to the brick bridge to the one that leads away from it.
  const nextGate = route.gates.findIndex(gate => gate.label === 'the brick bridge'), from = route.gates[nextGate].sample - 44, later = from + 120
  const race = nurseryRace(1), cutter = race.join(0, { ...course.pose(from), z: 0, nextGate }, 0), honest = race.join(1, { ...course.pose(from + 12), z: 0, nextGate }, 0), { car } = cutter
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls })), camera = { x: car.x, y: car.y, z: 0, outsideTicks: [] }
  const run = () => {
    race.step(inputs, true, true)
    stepElimination(camera, [cutter, honest].map((driver, slot) => ({ slot, car: driver.car, laps: driver.laps, nextGate: driver.gate, sample: driver.sample, leadSample: driver.leadSample, blockedBranch: driver.blockedBranch })), course)
    assert.equal(camera.leaderSlot, 1)
  }
  run()
  const { x, y } = car, to = course.pose(later), steps = Math.ceil(Math.hypot(to.x - x, to.y - y) / 10)
  for (let i = 1; i <= steps && !cutter.recovery; i++) {
    Object.assign(car, { x: x + (to.x - x) * i / steps, y: y + (to.y - y) * i / steps, z: 0, vx: 0, vy: 0, phase: 'surface' })
    run()
  }
  for (let i = 0; i < 40 && !cutter.recovery; i++) run()
  assert.equal(cutter.recovery, 1)
  assert.equal(race.garageState().skipped[0], 'the brick bridge')
})

test('before a race the room goes quiet a few seconds after the last car stops', () => {
  const race = nurseryRace(1)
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
  const { nursery: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().nursery, still)
})

test('everyone is told where the hazards are in a few bytes, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  for (let i = 0; i < 90; i++) stepRoom(room, room.startTick + i)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(got.race.setup.track, 'nursery')
  assert.deepEqual(got.garage.nursery, room.desk.garageState().nursery)
  assert.ok(JSON.stringify(got.garage.nursery).length < 80)
  assert.ok(JSON.stringify({ clock: [1234.567, 123456789, 7, 1180.123, 1225.456], rides: { 2: -1 } }).length < 90, 'nor with two lullabies')
  const half = nurseryBetween({ clock: [10, 7, 2], rides: { 2: -1 } }, { clock: [10.05, 7, 3] }, .5)
  assert.ok(Math.abs(half.clock.time - 10.025) < 1e-6)
  assert.deepEqual(half.clock.popped, spec.bubbles.rows.map((_, i) => i === 1))
  assert.deepEqual(half.rides, [, , { by: 'bubble' }])
  assert.equal(nurseryBetween({ clock: [90, 7, 0] }, { clock: [0, 8, 0] }, .5).clock.time, 90, 'a rematch in between')
  // Drawn from what the server says, a room's hazards are the server's.
  const drawn = nurseryHazards(spec)
  drawn.show(nurseryBetween(got.garage.nursery).clock)
  assert.deepEqual(packNursery(drawn, []), got.garage.nursery)
})
