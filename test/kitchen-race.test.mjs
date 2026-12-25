// The Kitchen in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the
// game's own room code.
import assert from 'node:assert/strict'
import test from 'node:test'

const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { kitchenRace } = await import('../server/kitchen-race.ts')
const { stepElimination } = await import('../server/elimination.ts')
const { courses } = await import('../src/courses.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { kitchen } = await import('../src/kitchen/kitchen-course.ts')
const { kitchenBetween, packKitchen } = await import('../src/kitchen/kitchen-motion.ts')
const { hazardFree, kitchenCycle, restingClock, soapAgain } = await import('../src/kitchen/hazards.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const course = courses.kitchen, n = course.points.length, route = garageCourse(kitchen.track), { bottle, burners } = kitchen.hazards
const gas = { ...idleControls, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))

/** A room full of simulated drivers. They hold a lane, wander a little, brake for bends and back out when they are stopped. They look out for nothing. */
function roomOf(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'kitchen', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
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

test('the Kitchen is one of the game’s tracks, and four cars line up on it clear of each other', () => {
  assert.equal(course.name, 'Kitchen')
  const race = kitchenRace(), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
    assert.ok(hazardFree(kitchen.hazards, car))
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
  assert.deepEqual(room.desk.garageState().kitchen, packKitchen(restingClock()))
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
        assert.ok(hazardFree(kitchen.hazards, car), 'out of reach of the hazards')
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
  const race = kitchenRace(), tried = new Set()
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), at = course.locate(site.x, site.y, site.z).sample, back = (sample - at + n) % n
    assert.ok(back * course.length / n < 8 * 545, 'from ' + sample + ' it is ' + (back * course.length / n / 545).toFixed(1) + ' m back')
    if (tried.has(Math.round(at))) continue
    tried.add(Math.round(at))
    const alone = kitchenRace(), mine = alone.join(0, site), { car } = mine
    for (let i = 0; i < 12 / fixedStep && (mine.sample - at + n) % n < 110; i++) {
      const speed = Math.hypot(car.vx, car.vy), p = route.pose(mine.sample + (70 + speed * .16) / 21.8), turn = turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading)
      alone.step([{ slot: 0, controls: { ...gas, steering: limit(turn * 2.6), gas: speed < 300 } }], true, true)
    }
    assert.ok((mine.sample - at + n) % n >= 110, 'gets on from ' + Math.round(at))
  }
})

/** A car set down here, on its wheels. */
const put = (car, x, y, z, heading, speed = 0) => Object.assign(car, { x, y, z, heading, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading), vz: 0, phase: 'surface' })

test('two cars in the flames both crash: put back clear of each other in a Lap Race, a life each in Elimination', () => {
  const [ring] = burners, race = kitchenRace(), [a, b] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  // Beside the pan on the road's side, as far apart as two cars need.
  const there = (car, side) => { const angle = Math.PI / 2 + side; put(car, ring.x + (ring.reach - 6) * Math.cos(angle), ring.y + (ring.reach - 6) * Math.sin(angle), ring.z, 0) }
  there(a.car, -.4)
  there(b.car, .4)
  for (let i = 0; i < 8 / fixedStep && !(a.recovery && b.recovery); i++) race.step(inputs, true, true)
  for (const { car, recovery } of [a, b]) {
    assert.equal(car.phase, 'surface')
    assert.equal(recovery, 1)
  }
  assert.ok(!carOverlap(a.car, b.car))
  const { room, players } = roomOf(2, 'elimination')
  stepRoom(room, room.startTick)
  there(players[0].car, 0)
  for (let i = 1; i < 6 / fixedStep && room.phase === 'racing'; i++) stepRoom(room, room.startTick + i)
  assert.deepEqual(room.lives, [2, 3])
  assert.equal(room.phase, 'countdown')
})

test('the bottle squirts at an opponent in a room, everyone is told, and the next round finds it full', () => {
  const race = kitchenRace(), sender = race.join(0), other = race.join(1), [behind] = bottle.slicks
  // Along the road, from where the bottle's cap points to the bottle.
  const heading = Math.atan2(bottle.y - behind.y, bottle.x - behind.x)
  put(sender.car, bottle.x, bottle.y, bottle.z, heading, 200)
  // Side on, as one that is sliding: nose on, tyres roll with the jet and it does little.
  put(other.car, behind.x, behind.y, behind.z, heading + Math.PI / 2)
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  let knocked = 0
  for (let i = 0; i < 1 / fixedStep; i++) {
    race.step(inputs, true, true)
    knocked = Math.max(knocked, Math.hypot(other.car.vx, other.car.vy))
  }
  assert.ok(knocked > 40, 'knocked aside at ' + knocked.toFixed())
  assert.ok(race.garageState().kitchen[1] < 1.1)
  race.join(0)
  assert.equal(race.garageState().kitchen[1], soapAgain)
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  const low = i => Math.abs(route.pose(route.gates[i].sample).z) < 5, first = route.gates.findIndex((_, i) => low(i)), last = route.gates.findLastIndex((_, i) => low(i))
  assert.ok(last > first)
  const from = route.gates[first].sample - 12, race = kitchenRace()
  const cutter = race.join(0, { ...course.pose(from), z: route.pose(from).z, nextGate: first }, 0), honest = race.join(1, { ...course.pose(from + 45), z: route.pose(from + 45).z, nextGate: first }, 0), { car } = cutter
  const inputs = [0, 1].map(slot => ({ slot, controls: idleControls })), camera = { x: car.x, y: car.y, z: car.z, outsideTicks: [] }
  const run = () => {
    race.step(inputs, true, true)
    stepElimination(camera, [cutter, honest].map((driver, slot) => ({ slot, car: driver.car, laps: driver.laps, nextGate: driver.gate, sample: driver.sample, leadSample: driver.leadSample, blockedBranch: driver.blockedBranch })), course)
    assert.equal(camera.leaderSlot, 1)
  }
  run()
  const { x, y } = car, to = route.pose(route.gates[last].sample), steps = Math.ceil(Math.hypot(to.x - x, to.y - y) / 10)
  for (let i = 1; i <= steps && !cutter.recovery; i++) {
    Object.assign(car, { x: x + (to.x - x) * i / steps, y: y + (to.y - y) * i / steps, z: 0, vx: 0, vy: 0, phase: 'surface' })
    run()
  }
  for (let i = 0; i < 40 && !cutter.recovery; i++) run()
  assert.equal(cutter.recovery, 1)
  assert.ok(race.garageState().skipped[0])
})

test('before a race the room goes quiet a few seconds after the last car stops', () => {
  const race = kitchenRace()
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
  const { kitchen: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().kitchen, still)
})

test('everyone is told where the hazards and the ice are, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  let ice = 0, puddles = 0
  // Through a whole cycle: the ice spills, melts, and is back in its bag.
  for (let i = 0; i < 14 / fixedStep; i++) {
    stepRoom(room, room.startTick + i)
    ice = Math.max(ice, room.desk.propChanges().length)
    puddles = Math.max(puddles, (room.desk.garageState().kitchen.length - 4) / 2)
  }
  assert.ok(ice >= 5 && puddles >= 3, ice + ' cubes, ' + puddles + ' puddles')
  assert.deepEqual(room.desk.propChanges(), [], 'nothing to tell once the ice is gone')
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.equal(got.race.setup.track, 'kitchen')
  assert.deepEqual(got.garage.kitchen, room.desk.garageState().kitchen)
  assert.ok(JSON.stringify(got.garage).length < 400)
  assert.deepEqual(packKitchen(kitchenBetween(got.garage.kitchen)), got.garage.kitchen)
  const half = kitchenBetween([kitchenCycle - .02, 1, 2, -30, 10, 20], [.03, 1.05, 2, -40, 10, 20], .5)
  assert.ok(Math.abs(half.time - .005) < .002, 'over the end of its cycle')
  assert.ok(Math.abs(half.squirted - 1.025) < .001)
  assert.deepEqual([half.aim, half.pin, half.wet], [2, -35, [[10, 20]]])
  assert.equal(kitchenBetween([5, 9, 0, 0], [5.05, .02, 1, 0], .5).squirted, 9, 'squirted again in between')
})
