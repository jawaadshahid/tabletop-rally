// The Games Room in rooms: Lap Race, Elimination and rematch, with its hazards run by the server. Everything here goes through the
// game's own room code.
import assert from 'node:assert/strict'
import test from 'node:test'

const { startRace, stepRoom, handleRoomAction } = await import('../server/rooms.ts')
const { gamesRace } = await import('../server/games-race.ts')
const { stepElimination } = await import('../server/elimination.ts')
const { courses } = await import('../src/courses.ts')
const { carOverlap } = await import('../src/car-bounds.ts')
const { fixedStep } = await import('../src/driving.ts')
const { garageCourse } = await import('../src/garage/garage-physics.ts')
const { games } = await import('../src/games/games-course.ts')
const { gamesBetween, packGames } = await import('../src/games/games-motion.ts')
const { gamesCycle, hazardFree, looseBlocks, toppleAgain } = await import('../src/games/hazards.ts')
const { decodeSnapshot, encodeSnapshot, idleControls } = await import('../src/room-protocol.ts')

const course = courses.games, n = course.points.length, route = garageCourse(games.track)
const { bridge } = games.hazards, middle = (bridge.y0 + bridge.y1) / 2, edge = bridge.x0 + (Math.max(...bridge.loose.flat()) + 1) * bridge.cell
const gas = { ...idleControls, gas: true }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))

/** A room full of simulated drivers. They hold a lane, wander a little, brake for bends and back out when they are stopped; they steer for the painted half of the bridge where a block is bare, and look out for nothing else. */
function roomOf(size, mode, { seed = 1, lives, rough = 25, top = 435 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode, track: 'games', revision: 0, ready: [], ...(lives && { startingLivesBySlot: Array(size).fill(lives) }) },
    players: new Map(Array.from({ length: size }, (_, slot) => [slot, { slot, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }])) }
  const minds = Array.from({ length: size }, () => ({ off: 0, wish: 0, back: 0, slow: 0, steer: 0, top: top * (.8 + .2 * random()) }))
  let tick = 0
  Math.random = random      // the race picks its loose blocks with it, and a test must go the same way every time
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
      const bare = Math.abs(car.z - bridge.z) < 10 && Math.cos(p.heading) < -.8 && looseBlocks(bridge, room.desk.garageState().games[2]).map(b => ({ ...b, ahead: car.x - bridge.x0 - b.row * bridge.cell }))
        .filter(b => b.ahead > 0 && b.ahead < 420).sort((a, b) => a.ahead - b.ahead)[0]
      if (bare) mind.off = (bridge.y0 + (bare.half ? .38 : .62) * (bridge.y1 - bridge.y0) - p.y) / Math.cos(p.heading)
      const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * mind.off - car.y, p.x - Math.sin(p.heading) * mind.off - car.x) - car.heading)
      const sharp = Math.abs(turned(route.pose(sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(mind.top, sharp > 1.5 ? 250 : sharp > 1 ? 320 : sharp > .6 ? 390 : mind.top)
      player.controls = { ...idleControls, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 }
    }
    stepRoom(room, tick)
  }
  return { room, step, players: [...room.players.values()], get tick() { return tick } }
}

test('the Games Room is one of the game’s tracks, and four cars line up on it clear of each other', () => {
  assert.equal(course.name, 'Games Room')
  const race = gamesRace(1), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    const spot = course.locate(car.x, car.y, car.z)
    assert.ok(Math.abs(car.z - course.start.z) < 1)
    assert.ok(spot.distance < course.widthAt(spot.sample) - 12)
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
  for (const { slot } of players) handleRoomAction(room, tick, slot, { action: 'ready', ready: true, revision: room.setup.revision })
  startRace(room, 0, 'laps')
  assert.notEqual(room.desk, before)
  assert.deepEqual(players.map(p => p.laps), [0, 0, 0, 0])
  assert.deepEqual(room.order, [])
  assert.deepEqual(room.desk.propChanges(), [])
  const { games: fresh } = room.desk.garageState()
  assert.equal(fresh[0], 0)
  assert.ok(fresh[1] >= toppleAgain && fresh.slice(3).every(t => t === 99), 'dominoes up and blocks in place')
})

// Two drivers of the same speed can lap side by side for minutes before one gets away, so it is given a quarter of an hour.
for (const seed of [1, 2, 3, 5, 6]) test('an Elimination runs to its end, nobody gets stuck, and every round starts clear of everything, seed ' + seed, () => {
  const { room, step } = roomOf(4, 'elimination', { seed, lives: 3 })
  let { round } = room, rounds = 0, view
  const seen = new Map()
  for (let i = 0; i < 120 * 900 && room.phase !== 'finished'; i++) {
    step()
    const { x, y } = room.elimination
    if (room.round !== round) {
      round = room.round
      rounds++
      const cars = [...room.players.keys()].filter(slot => room.lives[slot]).map(slot => room.desk.driver(slot).car)
      for (const [i, car] of cars.entries()) {
        assert.equal(car.phase, 'surface')
        assert.ok(hazardFree(games.hazards, car), 'out of reach of the hazards')
        assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
      }
    } else if (view) assert.ok(Math.hypot(x - view.x, y - view.y) < 40, 'the shared camera never jumps')
    view = { x, y }
    // Whoever is still in the round gets on: only cars that are out of it are parked.
    if (i % 1200 === 0) for (const slot of room.players.keys()) {
      const driver = room.desk.driver(slot), racing = room.phase === 'racing' && room.lives[slot] && !(room.elimination.outsideTicks[slot] >= 120)
      const was = seen.get(slot), now = racing ? { x: driver.car.x, y: driver.car.y, round } : undefined
      if (now && was?.round === round) assert.ok(Math.hypot(now.x - was.x, now.y - was.y) > 60, `driver ${slot} stuck at ${i / 120} s`)
      seen.set(slot, now)
    }
  }
  assert.equal(room.phase, 'finished')
  assert.ok(rounds >= 2)
  assert.equal(new Set(room.order).size, 4)
})

test('a driver who looks gets over the bridge at racing speed without touching a bare block, whichever they are', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { room, step } = roomOf(1, 'laps', { seed, top: 390 }), driver = () => room.desk.driver(0), from = course.locate(edge + 420, middle, bridge.z).sample, to = course.locate(bridge.x0 - 60, middle, bridge.z).sample
    while (room.phase !== 'racing') step()
    room.desk.join(0, { ...route.pose(from), nextGate: route.gates.filter(g => route.ahead(g.sample) < route.ahead(from)).length }, 0)
    const { car } = driver(), blocks = looseBlocks(bridge, room.desk.garageState().games[2])
    let quickest = 0
    for (let i = 0; i < 8 / fixedStep && driver().sample < to; i++) {
      step()
      quickest = Math.max(quickest, Math.hypot(car.vx, car.vy))
      assert.notEqual(car.phase, 'crashed', 'seed ' + seed)
      for (const b of blocks) assert.ok(!(Math.abs(car.z - bridge.z) < 5 && Math.floor((car.x - bridge.x0) / bridge.cell) === b.row && (car.y < middle ? 0 : 1) === b.half), 'seed ' + seed + ': over a bare block')
    }
    assert.ok(driver().sample >= to, 'seed ' + seed + ' got across')
    assert.ok(quickest > 300, 'at ' + quickest)
  }
})

test('a round starts with the bridge whole, and well back from it', () => {
  const race = gamesRace(1), at = course.locate(bridge.x0 + bridge.loose[0][0] * bridge.cell, middle, bridge.z).sample, site = race.restartNear(at, 4)
  assert.ok(Math.hypot(site.x - edge, site.y - middle) > 350)
  const { car } = race.join(0), [block] = looseBlocks(bridge, 1)
  Object.assign(car, { x: bridge.x0 + (block.row + .5) * bridge.cell, y: bridge.y0 + (block.half ? .75 : .25) * (bridge.y1 - bridge.y0), z: bridge.z, vx: 0, vy: 0, phase: 'surface' })
  for (let i = 0; i < 1 / fixedStep; i++) race.step([{ slot: 0, controls: idleControls }], false, true)
  assert.ok(race.garageState().games[3] < 2, 'it has given way')
  race.join(0, site)
  assert.equal(race.garageState().games[3], 99)
})

test('a round can start again near any part of the road, for as many as are left', () => {
  const race = gamesRace(1)
  let most = 0
  for (let sample = 0; sample < n; sample += 24) {
    const site = race.restartNear(sample, 3), back = (sample - course.locate(site.x, site.y, site.z).sample + n) % n
    most = Math.max(most, back * course.length / n / 545)
    assert.ok(back * course.length / n < 5 * 545, 'from ' + sample + ' it is ' + (back * course.length / n / 545).toFixed(1) + ' m back')
  }
})

test('a car in a pocket comes out of the ball return in a Lap Race, and loses a life in Elimination', () => {
  const { pool } = games.hazards, hole = games.holes.find(h => h.z > 300)
  const sink = car => Object.assign(car, { x: hole.x, y: hole.y, z: hole.z, vx: 0, vy: 0, vz: 0, phase: 'surface' })
  const race = gamesRace(1), [a, b] = [race.join(0), race.join(1)], inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  // Two at once: they must not be put back inside each other.
  sink(a.car)
  sink(b.car).x += 5
  for (let i = 0; i < 6 / fixedStep; i++) race.step(inputs, true, true)
  for (const { car } of [a, b]) {
    assert.equal(car.phase, 'surface')
    assert.ok(Math.abs(car.z - pool.z) < 2 && Math.hypot(car.x - pool.back.x, car.y - pool.back.y) < 300)
  }
  assert.ok(!carOverlap(a.car, b.car))
  const { room, players } = roomOf(2, 'elimination')
  stepRoom(room, room.startTick)
  sink(players[0].car)
  for (let i = 1; i < 3 / fixedStep && room.phase === 'racing'; i++) stepRoom(room, room.startTick + i)
  assert.deepEqual(room.lives, [2, 3])
  assert.equal(room.phase, 'countdown')
})

test('the hazards treat several cars alike: the dice knock both on, and both drive off', () => {
  const race = gamesRace(1), { dice } = games.hazards, [{ from, to }] = dice.throws[0], cars = [0, 1].map(slot => race.join(slot).car), inputs = [0, 1].map(slot => ({ slot, controls: idleControls }))
  const before = [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to]
  cars.forEach((car, i) => Object.assign(car, { x: before[i][0], y: before[i][1], z: dice.z, heading: 0, vx: 0, vy: 0, phase: 'surface' }))
  for (let i = 0; i < 9 / fixedStep; i++) {
    race.step(inputs, true, true)
    for (const car of cars) assert.notEqual(car.phase, 'crashed')
  }
  assert.ok(cars.every((car, i) => Math.hypot(car.x - before[i][0], car.y - before[i][1]) > 5), 'both were moved')
  const moved = cars.map(car => ({ x: car.x, y: car.y }))
  for (let i = 0; i < 2.5 / fixedStep; i++) race.step(inputs.map(input => ({ ...input, controls: gas })), true, true)
  assert.ok(cars.every((car, i) => Math.hypot(car.x - moved[i].x, car.y - moved[i].y) > 60), 'both have driven off')
})

test('cutting across to a later piece of road never takes the lead, and the driver is put back and told', () => {
  const race = gamesRace(1), { gates } = route
  const low = gates.map((gate, i) => ({ ...gate, i, pose: route.pose(gate.sample) })).filter(gate => gate.pose.z < 5)
  const first = low.find(gate => gate.label === 'the second sweep'), last = low.find(gate => gate.label === 'the property table'), from = first.sample - 12
  const cutter = race.join(0, { ...course.pose(from), z: 0, nextGate: first.i }, 0), honest = race.join(1, { ...course.pose(from + 45), z: 0, nextGate: first.i }, 0), { car } = cutter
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
  const race = gamesRace(1)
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
  const { games: still } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idleControls }])
  assert.deepEqual(race.garageState().games, still)
})

test('everyone is told where the hazards are and which blocks are loose, and nothing runs backwards', () => {
  const { room, players } = roomOf(2, 'laps')
  for (let i = 0; i < 90; i++) stepRoom(room, room.startTick + i)
  const snapshot = { time: 50, round: 1, players: players.map(p => ({ slot: p.slot, laps: 0, car: p.car })), deskProps: room.desk.propChanges(), garage: room.desk.garageState(),
    race: { mode: 'laps', setup: room.setup, phase: 'racing', countdown: 0, order: [], interrupted: false } }
  const got = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
  assert.deepEqual(got.garage.games, room.desk.garageState().games)
  assert.ok(JSON.stringify(got.garage).length < 400)
  const seeds = new Set(Array.from({ length: 12 }, () => JSON.stringify(looseBlocks(games.hazards.bridge, gamesRace().garageState().games[2]))))
  assert.ok(seeds.size > 2, 'other loose blocks each race')
  const from = packGames({ time: gamesCycle - .02, toppled: toppleAgain, seed: 5, shaken: [3, 99] }), to = packGames({ time: .03, toppled: .02, seed: 5, shaken: [3.05, .01] })
  const half = gamesBetween(from, to, .5)
  assert.ok(Math.abs(half.time - .005) < .002, 'over the end of its cycle')
  assert.equal(half.toppled, toppleAgain)
  assert.ok(Math.abs(half.shaken[0] - 3.025) < .001)
  assert.equal(half.shaken[1], 99)
  assert.deepEqual(gamesBetween(from, packGames({ time: 0, toppled: 1, seed: 6, shaken: [1, 1] }), .5).shaken, [3, 99], 'the next race is another one')
})
