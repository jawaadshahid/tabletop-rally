// The Living Room's hazards, each by itself and all together, through the game's own session.
import assert from 'node:assert/strict'
import test from 'node:test'
import { garageCar } from '../src/garage/garage-physics.ts'
import { bassAt, bookAt, bookEvery, emberAt, emberEvery, footrestAt, hazardFree, keyUnder, livingCycle, livingHazards, nextSpot, recordTurns, restGoes, restReady, vacuumAt } from '../src/living/hazards.ts'
import { living, livingSession } from '../src/living/living-course.ts'
import { noteOf } from '../src/living/living-sounds.ts'
import { fastest, pullOn, recordPlayer, slowest } from '../src/living/record-player.ts'

const idle = { left: false, right: false, gas: false, brake: false }, gas = { ...idle, gas: true }, metre = 545, step = 1 / 120
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const { points } = living.track, n = points.length, { vacuum, embers, books, footrest, piano, speaker, record } = living.hazards
const seeded = seed => { let r = seed * 7919 + 13; return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296 }
/** A session with a car standing here, and the hazards' clock at `time`. */
function standing(x, y, z, heading = 0, time = 0, speed = 0) {
  const session = livingSession(false, seeded(1)), { car } = session.state
  Object.assign(car, garageCar(session.world, x, y, heading, z), { vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) })
  session.state.sample = session.course.locate(x, y, z).sample
  session.hazards.clock.time = time
  return { session, car }
}
/** One lap down a line `off` to one side, with the hazards' clock starting at `at`. */
function lap({ at = 0, off = 0, seed = 1, seconds = 150, top = 435 } = {}) {
  const session = livingSession(false, seeded(seed)), { state, course } = session, { car } = state
  session.hazards.clock.time = at
  let time = 0, crashes = 0, was = car.phase
  for (; state.laps < 1 && time < seconds; time += step) {
    const speed = Math.hypot(car.vx, car.vy), ahead = state.sample + (70 + speed * .16) / 21.8, p = course.pose(ahead), side = Math.max(-1, Math.min(1, off / 60)) * Math.max(0, living.edges[Math.floor(ahead) % n] - 34)
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : top)
    session.tick({ ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes++
    was = car.phase
  }
  return { laps: state.laps, time, crashes, missed: state.missed }
}

test('the robot vacuum goes round and round at one pace, and crosses the front straight twice in each round', () => {
  let crossings = 0, was = vacuumAt(vacuum, 0)
  const speeds = []
  for (let t = step; t <= livingCycle + 1e-9; t += step) {
    const now = vacuumAt(vacuum, t), moved = Math.hypot(now.x - was.x, now.y - was.y)
    speeds.push(moved / step)
    assert.ok(Math.abs(Math.hypot(now.vx, now.vy) - moved / step) < 3, 'its speed is what it says, at ' + t.toFixed(2))
    // The middle of the straight.
    const line = points[100][1]
    if ((was.y - line) * (now.y - line) < 0) crossings++
    was = now
  }
  const start = vacuumAt(vacuum, 0), end = vacuumAt(vacuum, livingCycle)
  assert.ok(Math.hypot(start.x - end.x, start.y - end.y) < 1, 'its round closes')
  assert.equal(crossings, 2)
  assert.ok(Math.max(...speeds) - Math.min(...speeds) < 4 && speeds[0] > 120 && speeds[0] < 200, 'a steady ' + speeds[0].toFixed(0) + ' units a second')
  // Slow enough to drive round: a car is three times as fast.
  assert.ok(speeds[0] < 435 / 2.5)
})

test('a car in the vacuum\'s way is pushed along or aside, never crashed, lifted or shut in', () => {
  for (let at = 0; at < livingCycle; at += 1.5) {
    const ahead = vacuumAt(vacuum, at + .6), { session, car } = standing(ahead.x, ahead.y, 0, 1, at)
    let moved = 0
    const from = { x: car.x, y: car.y }
    for (let k = 0; k < 120 * 5; k++) {
      session.tick(idle)
      assert.notEqual(car.phase, 'crashed', 'at ' + at)
      assert.ok(car.z < 8, 'on the floor')
      moved = Math.max(moved, Math.hypot(car.x - from.x, car.y - from.y))
    }
    assert.ok(moved > 30, 'it was moved, from ' + at)
    const robot = vacuumAt(vacuum, session.hazards.clock.time)
    assert.ok(Math.hypot(car.x - robot.x, car.y - robot.y) > vacuum.radius - 2, 'and is not inside it')
    // It can drive away afterwards.
    const there = { x: car.x, y: car.y }
    for (let k = 0; k < 240; k++) session.tick(gas)
    assert.ok(Math.hypot(car.x - there.x, car.y - there.y) > 60 || car.phase === 'crashed', 'free to go, from ' + at)
  }
})

test('embers land on one half of the hearth\'s road or the other, burn a tyre that touches them, and leave the other half alone', () => {
  const route = livingSession().course
  for (const [i, spot] of embers.spots.entries()) {
    const at = route.locate(spot.x, spot.y, spot.z)
    assert.ok(Math.abs(at.dz) < 4 && Math.abs(at.lateral) > 30 && Math.abs(at.lateral) < living.edges[Math.floor(at.sample)] - embers.radius, 'spot ' + i + ' is on one half: ' + at.lateral)
    // On it while it glows: up it goes, and slower.
    const fire = (side, time) => {
      const p = route.pose(at.sample), x = p.x - Math.sin(p.heading) * at.lateral * side, y = p.y + Math.cos(p.heading) * at.lateral * side
      const { session, car } = standing(x, y, spot.z, p.heading, time, 300)
      session.hazards.clock.embers = [i, -1]
      let hopped = false
      for (let k = 0; k < 40; k++) {
        session.tick(gas)
        hopped ||= car.phase === 'jump' && car.launchKind === 'ember'
      }
      return { hopped, speed: Math.hypot(car.vx, car.vy), phase: car.phase }
    }
    const glowing = 1.6, burnt = fire(1, glowing), spared = fire(-1, glowing), early = fire(1, .2)
    assert.ok(burnt.hopped && burnt.speed < 235, `spot ${i} burns: ${JSON.stringify(burnt)}`)
    assert.ok(!spared.hopped && spared.speed > 280, `the other half of the road at spot ${i} is free: ${JSON.stringify(spared)}`)
    assert.ok(!early.hopped, 'nothing burns before the ember has landed')
  }
  const timing = Array.from({ length: emberEvery * 20 }, (_, k) => emberAt(k / 20))
  assert.ok(timing.findIndex(e => e.hot) / 20 > 1.1, 'more than a second of warning')
  assert.ok(timing.filter(e => e.hot).length / 20 < emberEvery / 2, 'and it glows for less than half its turn')
})

test('the next ember and the next book never land where the last one did, and the server\'s choice is the same for the same seed', () => {
  for (const spots of [embers.spots, books.spots]) {
    const random = seeded(5)
    let now = 0
    const seen = new Set()
    for (let k = 0; k < 200; k++) {
      const next = nextSpot(spots, now, random)
      assert.ok(next !== now && Math.hypot(spots[next].x - spots[now].x, spots[next].y - spots[now].y) > 200)
      seen.add(now = next)
    }
    assert.equal(seen.size, spots.length, 'every spot has its turn')
  }
  const run = seed => { const h = livingHazards(living.hazards, { support: () => undefined }, [], seeded(seed)), out = []; for (let k = 0; k < 120 * 30; k++) { h.step([]); if (k % 120 === 0) out.push(...h.clock.embers, ...h.clock.books) } return out.join() }
  assert.equal(run(3), run(3))
  assert.notEqual(run(3), run(4))
})

test('a book that lands on a car crashes it; lying there it is a low wall across its half of the road, and the other half is free', () => {
  const route = livingSession().course, landing = 1.3 + .32
  for (const [i, spot] of books.spots.entries()) {
    const at = route.locate(spot.x, spot.y, 0), p = route.pose(at.sample)
    assert.ok(Math.abs(at.lateral) > 25, 'spot ' + i + ' is in one half')
    const under = (side, time, speed = 0) => {
      const x = p.x - Math.sin(p.heading) * at.lateral * side - Math.cos(p.heading) * speed * .25, y = p.y + Math.cos(p.heading) * at.lateral * side - Math.sin(p.heading) * speed * .25
      const { session, car } = standing(x, y, 0, p.heading, time, speed)
      session.hazards.clock.books = [i, -1]
      let crashed = false
      for (let k = 0; k < 60; k++) {
        session.tick(speed ? gas : idle)
        crashed ||= car.phase === 'crashed'
      }
      return { crashed, on: route.locate(car.x, car.y, 0).sample - at.sample, speed: Math.hypot(car.vx, car.vy) }
    }
    assert.ok(under(1, landing - .2).crashed, 'under book ' + i + ' as it lands')
    assert.ok(!under(-1, landing - .2).crashed, 'beside book ' + i)
    assert.ok(!under(1, .3).crashed, 'under its shelf long before')
    // Driving at it once it lies there: stopped short. In the other half: straight past.
    const stopped = under(1, landing + .3, 300), past = under(-1, landing + .3, 300)
    assert.ok(!stopped.crashed && stopped.on < 2 && stopped.speed < 120, `book ${i} stops a car: ${JSON.stringify(stopped)}`)
    assert.ok(!past.crashed && past.on > 2 && past.speed > 250, `the other half is free at book ${i}: ${JSON.stringify(past)}`)
  }
  assert.ok(Array.from({ length: bookEvery * 20 }, (_, k) => bookAt(k / 20)).findIndex(b => b.lies) / 20 > 1.4, 'a second and a half of warning')
})

test('a car that drives on to the footrest sets it off, sits on top of it, and is thrown to the plank half a second later', () => {
  assert.equal(footrestAt(restReady).up, 0)
  assert.equal(footrestAt(restReady).give, 0)
  for (const speed of [120, 250, 435, 520]) for (const off of [-80, -40, 0, 40, 80]) {
    const { session, car } = standing(footrest.x + off, footrest.nose + 60, 0, -Math.PI / 2, 5)
    car.vy = -speed
    let on = 0, wait = 0, flew = false, peak = 0, low = 99
    const from = `${speed} units/s, ${off} to the side`
    for (let k = 0; k < 120 * 5 && !(flew && car.phase === 'surface'); k++) {
      session.tick(flew || Math.hypot(car.vx, car.vy) > speed ? idle : gas)
      if (!flew && session.hazards.clock.rest < restGoes) { on++; if (car.phase !== 'jump') low = Math.min(low, car.z) }
      if (!flew && car.launchKind === 'footrest' && car.phase === 'jump') { flew = true; wait = on * step }
      peak = Math.max(peak, car.z)
      assert.notEqual(car.phase, 'crashed', from)
    }
    assert.ok(flew && Math.abs(wait - restGoes) < .03, `${from}: thrown after ${wait.toFixed(2)} s`)
    assert.ok(low > footrest.z - 1, `${from}: on top of the pad, not in it: ${low}`)
    assert.ok(Math.abs(car.z - footrest.aim.z) < 3 && Math.hypot(car.x - footrest.aim.x, car.y - footrest.aim.y) < 120, from + ': down on the plank')
    assert.ok(peak - footrest.aim.z < 215, 'not from so high that it would crash')
    assert.ok(Math.abs(turned(car.heading - footrest.way)) < .05 && Math.hypot(car.vx, car.vy) < 240, 'facing the sofa, and not too fast')
    assert.ok(!session.state.lost)
  }
  // Nobody there, or only driving by: it lies still.
  const { session, car } = standing(footrest.x, footrest.nose + 60, 0, 0, 0)
  for (let k = 0; k < 120 * 10; k++) session.tick(idle)
  assert.equal(session.hazards.clock.rest, restReady)
  assert.equal(car.phase, 'surface')
})

test('a car that is put back while the footrest has it in the air stands still on the road, facing along it', () => {
  for (const wait of [1, 20, 60, 90, 110]) {
    const { session, car } = standing(footrest.x, footrest.y, footrest.z, Math.PI / 2), { course, state } = session
    for (let k = 0; car.phase !== 'jump'; k++) { assert.ok(k < 120); session.tick(idle) }
    for (let k = 0; k < wait; k++) session.tick(idle)
    assert.equal(car.phase, 'jump')
    session.recover()
    assert.equal(state.recoveries, 1)
    const { x, y, z, heading } = car, along = course.pose(course.locate(x, y, z).sample).heading
    for (let k = 0; k < 60; k++) session.tick(idle)
    assert.ok(Math.hypot(car.x - x, car.y - y) < 1 && Math.abs(turned(car.heading - heading)) < .01, `after ${wait} steps in the air it moved on by ${Math.hypot(car.x - x, car.y - y).toFixed(0)}`)
    assert.ok(Math.abs(turned(car.heading - along)) < .1)
    // And the next throw is as good as the first.
    Object.assign(car, garageCar(session.world, footrest.x, footrest.y, Math.PI / 2, footrest.z))
    for (let k = 0; k < 120 * 4 && !(car.launchKind === 'footrest' && car.phase === 'surface'); k++) session.tick(idle)
    assert.ok(Math.hypot(car.x - footrest.aim.x, car.y - footrest.aim.y) < 120 && Math.abs(car.z - footrest.aim.z) < 3)
  }
})

test('a car that is put back in the middle of the popcorn is not sent on at its old speed', () => {
  let knocks = 0
  const names = livingSession(true).props.filter(item => item.name.startsWith('Popcorn')).map(item => item.name)
  for (const name of names) for (const late of [0, 1, 3, 6]) {
    const there = livingSession(true), item = there.props.find(item => item.name === name), p = there.course.pose(there.course.locate(item.x, item.y, item.z0).sample), cos = Math.cos(p.heading), sin = Math.sin(p.heading)
    const { session, car } = standing(item.x - cos * 60, item.y - sin * 60, item.z0, p.heading, 0, 300), own = session.props.find(item => item.name === name)
    for (let k = 0; k < 40 && !own.vx && !own.vy; k++) session.tick(gas)
    if (!own.vx && !own.vy) continue
    for (let k = 0; k < late; k++) session.tick(gas)
    session.recover()
    if (!session.state.recoveries) continue
    knocks++
    session.tick(idle)
    assert.ok(Math.hypot(car.vx, car.vy) < 12, `${name}, ${late} steps later: ${Math.hypot(car.vx, car.vy).toFixed(0)} units/s`)
  }
  assert.ok(knocks > 8, knocks + ' tries')
})

test('the footrest shortcut counts for the lap, saves about two seconds', () => {
  /** From the rug's right side to the sofa's arm: seconds. `cut` drives on to the footrest. */
  const run = (cut, at = 0) => {
    const session = livingSession(false, seeded(2)), { state, course } = session, { car } = state
    const from = course.locate((6.6 - 4.3) * metre, (4.4 - 3.3) * metre, 0).sample, arm = course.gates.findIndex(g => g.label === 'the sofa’s arm')
    session.startAt((from - course.finishSample + n) % n / n)
    session.hazards.clock.time = at
    state.nextGate = course.gates.findIndex(g => g.label === 'the armchair')
    let time = 0, thrown = false
    // Until the checkpoint on the sofa's arm has counted.
    for (; time < 40 && state.nextGate <= arm; time += step) {
      const speed = Math.hypot(car.vx, car.vy), sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
      let aim = course.pose(state.sample + (70 + speed * .16) / 21.8), most = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435
      thrown ||= car.launchKind === 'footrest' && car.phase === 'jump'
      if (cut && !thrown) {
        aim = { x: footrest.x, y: footrest.y }
        most = 300
      }
      session.tick({ ...idle, steering: speed > 15 ? limit(turned(Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading) * 3) : 0, gas: speed < most, brake: speed > most + 20 })
      assert.notEqual(car.phase, 'crashed')
    }
    return { time, thrown, gate: state.nextGate, skipped: session.skipped.count }
  }
  const road = run(false), cuts = Array.from({ length: 8 }, (_, i) => run(true, 3 * i))
  assert.ok(!road.thrown && road.time > 12 && road.time < 24, 'by road it takes ' + road.time.toFixed(1) + ' s')
  for (const r of cuts) assert.deepEqual([r.thrown, r.gate, r.skipped], [true, road.gate, 0], 'the same checkpoints, and the game does not take it for a cut')
  const saved = cuts.map(r => road.time - r.time)
  assert.ok(Math.min(...saved) > 1.2 && Math.max(...saved) < 3, `it saves from ${Math.min(...saved).toFixed(2)} to ${Math.max(...saved).toFixed(2)} s`)
})

test('the bass lifts cars on the speaker at every thump, and only there', () => {
  const on = Array.from({ length: 160 }, (_, k) => bassAt(k / 20))
  assert.ok(on.findIndex(b => b.on) / 20 >= 2 && on.filter(b => b.lights > 0 && !b.on).length >= 15, 'its lights climb for a second first')
  const { session, car } = standing(speaker.x, speaker.y + 40, speaker.z, 0, 1.9)
  let hops = 0, was = car.phase
  for (let k = 0; k < 120 * 5; k++) {
    session.tick(idle)
    if (car.phase === 'jump' && was !== 'jump') hops++
    was = car.phase
    assert.notEqual(car.phase, 'crashed')
    assert.ok(car.z - speaker.z < 12 && Math.hypot(car.x - speaker.x, car.y - speaker.y - 40) < 60, 'it stays on the speaker')
  }
  assert.equal(hops, 8)
  const off = standing((7.2 - 4.3) * metre, (.62 - 3.3) * metre, piano.z, 0, 1.9)
  for (let k = 0; k < 120 * 5; k++) { off.session.tick(idle); assert.equal(off.car.phase, 'surface') }
})

test('the record carries a car on with it on the wall\'s side and back on the other, and a car that drives straight over stays on the sideboard', () => {
  const drift = dx => {
    const { session, car } = standing(record.x + dx, record.y, record.z, Math.PI / 2)
    for (let k = 0; k < 60; k++) session.tick(idle)
    return car.y - record.y
  }
  assert.ok(drift(60) > 20, 'the wall\'s side goes the cars\' way: ' + drift(60))
  assert.ok(drift(-60) < -20, 'the open side goes against them: ' + drift(-60))
  assert.ok(recordTurns * livingCycle / (2 * Math.PI) % 1 < 1e-9, 'a whole number of turns in a cycle, so the picture never jumps')
  for (const dx of [-55, 0, 55]) {
    const { session, car } = standing(record.x + dx, record.y - 420, 272.5, Math.PI / 2)
    let turnedBy = 0
    for (let k = 0; k < 120 * 2.2; k++) {
      session.tick(gas)
      assert.notEqual(car.phase, 'crashed', 'from ' + dx)
      if (Math.abs(car.y - record.y) < 2) turnedBy = car.heading - Math.PI / 2
    }
    assert.ok(car.y > record.y + record.radius && car.z > 250, 'over it and still up there, from ' + dx)
    assert.ok(Math.abs(turnedBy) < .2)
  }
})

// The record player, with ears: what it plays, and how the song bends.
function listening(random = seeded(3)) {
  const heard = [], bends = []
  const deck = recordPlayer(record, { ready() {}, play: (file, loud, pace) => { heard.push({ file, loud, pace }); return true }, bend: (pace, loud) => bends.push({ pace, loud }) },
    { fast: 'fast', slow: 'slow', needle: 'needle' }, random)
  return { deck, heard, bends, files: () => heard.map(h => h.file).join(' '), paces: () => bends.map(b => b.pace) }
}
/** A flat-out drive over the record `dx` from its middle, and the two seconds after it. */
function crossing(dx) {
  const ears = listening(), { session, car } = standing(record.x + dx, record.y - 420, 272.5, Math.PI / 2)
  for (let k = 0; k < 120 * 5; k++) { if (car.y < record.y + record.radius + 120) session.tick(gas); ears.deck.step(car, step) }
  for (let k = 0; k < 120 * 2; k++) ears.deck.step(car, step)
  return ears
}

test('the song hurries under a car that the record carries forwards and drags under one it carries back, then the needle settles', () => {
  const wall = crossing(65), open = crossing(-65)
  assert.equal(wall.files(), 'fast needle')
  assert.equal(open.files(), 'slow needle')
  assert.ok(Math.max(...wall.paces()) > 1.4 && Math.max(...wall.paces()) <= fastest && Math.min(...wall.paces()) >= 1, 'fast: ' + Math.max(...wall.paces()))
  assert.ok(Math.min(...open.paces()) < .6 && Math.min(...open.paces()) >= slowest && Math.max(...open.paces()) <= 1, 'slow: ' + Math.min(...open.paces()))
  for (const { bends, heard } of [wall, open]) {
    assert.deepEqual(bends.at(-1), { pace: 1, loud: 1 })
    assert.ok(bends.some(b => b.loud === .7), 'the song makes room for the scratch')
    assert.ok(heard.every(h => Math.abs(h.pace - 1) <= .08))
  }
  // It is the car's heading that counts, not the side: the other way round the same place carries it the other way.
  const spot = { x: record.x + 65, y: record.y, z: record.z, phase: 'surface' }
  assert.equal(pullOn(record, { ...spot, heading: Math.PI / 2 }), 1)
  assert.equal(pullOn(record, { ...spot, heading: -Math.PI / 2 }), -1)
  assert.ok(Math.abs(pullOn(record, { ...spot, heading: 0 })) < 1e-9)
})

test('a clipped edge only wobbles the song, and a car that stands or spins on the record scratches once', () => {
  const clip = listening()
  for (let k = -60; k < 240; k++) clip.deck.step({ x: record.x + record.radius - 4, y: record.y + k * 3.6, z: record.z, heading: Math.PI / 2, phase: 'surface' }, step)
  assert.ok(Math.max(...clip.paces()) > 1.02 && Math.max(...clip.paces()) < 1.2, 'wobble: ' + Math.max(...clip.paces()))
  assert.ok(!clip.files().includes('fast'))
  const still = listening(), car = { x: record.x + 65, y: record.y, z: record.z, heading: Math.PI / 2, phase: 'surface' }
  for (let k = 0; k < 120 * 6; k++) still.deck.step(car, step)
  assert.equal(still.files(), 'fast')
  assert.ok(Math.abs(still.deck.pace - fastest) < .01, 'and the song stays bent')
  const spinning = listening()
  for (let k = 0; k < 120 * 6; k++) spinning.deck.step({ ...car, heading: k / 20 }, step)
  assert.equal(spinning.files().split(' ').length, 1)
  // In and out over the edge, four times a second: never two scratches within a second.
  const hasty = listening(), at = []
  for (let k = 0; k < 120 * 5; k++) { const n = hasty.files(); hasty.deck.step({ ...car, x: car.x + (k % 60 < 30 ? 0 : 75) }, step); if (hasty.files() !== n && hasty.heard.at(-1).file === 'fast') at.push(k * step) }
  assert.ok(at.length > 1 && at.every((t, i) => !i || t - at[i - 1] >= .99), at.join())
})

test('the song always comes back to its own pace: after a crash, a reset, or with nobody listening, and nobody else bends it', () => {
  const car = { x: record.x - 65, y: record.y, z: record.z, heading: Math.PI / 2, phase: 'surface' }
  for (const after of [{ ...car, phase: 'crashed' }, { ...car, x: embers.from.x, y: embers.from.y }, { ...car, x: record.x, y: record.y - 250 }, undefined]) {
    const ears = listening()
    for (let k = 0; k < 60; k++) ears.deck.step(car, step)
    assert.ok(ears.deck.pace < .7)
    for (let k = 0; k < 120; k++) ears.deck.step(after, step)
    assert.equal(ears.deck.pace, 1)
    assert.equal(ears.files(), 'slow', 'no needle: the car did not drive off')
  }
  // Under the sideboard, or in the air over it.
  assert.equal(pullOn(record, { ...car, z: record.z - 200 }), 0)
  assert.equal(pullOn(record, { ...car, phase: 'jump' }), 0)
})

test('seat cushions give under the wheels: a car is slower along the sofa than on the piano\'s keys', () => {
  const run = (x, y, z, heading) => {
    const { session, car } = standing((x - 4.3) * metre, (y - 3.3) * metre, z * metre, heading, 0, 420)
    // Without the popcorn, which a car knocks away for nearly nothing.
    for (const item of session.props) item.fallen = true
    for (let k = 0; k < 60; k++) session.tick(gas)
    return Math.hypot(car.vx, car.vy)
  }
  const sofa = run(4.25, .62, .45, 0), keys = run(6.7, .62, .72, 0)
  assert.ok(sofa < keys - 40 && sofa > 200, `${sofa.toFixed(0)} on the cushion, ${keys.toFixed(0)} on the piano's keys`)
})

test('each white key of the piano is under the road, and plays the scale of C upwards', () => {
  assert.equal(piano.keys, 20)
  const road = points.filter(p => Math.abs(p[2] - piano.z) < 2 && p[0] > piano.x && p[0] < piano.x + piano.keys * piano.key)
  const played = new Set(road.map(([x, y, z]) => keyUnder(living.hazards, { x, y, z })))
  assert.equal(played.size, piano.keys)
  assert.equal(keyUnder(living.hazards, { x: piano.x - 5, y: road[0][1], z: piano.z }), undefined)
  assert.equal(keyUnder(living.hazards, { x: road[0][0], y: road[0][1], z: 0 }), undefined, 'not from the floor under them')
  assert.ok(Math.abs(noteOf(0) - 261.63) < .01 && Math.abs(noteOf(5) - 440) < .01 && Math.abs(noteOf(7) - 523.25) < .02 && Math.abs(noteOf(14) - 1046.5) < .05)
  for (let key = 1; key < piano.keys; key++) assert.ok(noteOf(key) > noteOf(key - 1))
})

test('a lap counts whenever in the hazards\' cycle it starts, down the middle and along either edge', () => {
  let crashes = 0, runs = 0
  for (let at = 0; at < livingCycle; at += 2) for (const off of [0, 40, -40]) {
    const run = lap({ at, off, seed: 1 + at })
    assert.equal(run.laps, 1, `from ${at}, ${off} off the middle: ${run.missed} after ${run.time.toFixed(0)} s`)
    assert.ok(run.time < 95, `from ${at}, ${off}: ${run.time.toFixed(1)} s`)
    crashes += run.crashes
    runs++
  }
  // A driver who looks out for nothing is caught now and then, and no more.
  assert.ok(crashes < runs * .8, crashes + ' crashes in ' + runs + ' laps')
})

test('a car left standing anywhere on the road that is out of the hazards\' reach is never touched by them', () => {
  const session = livingSession(false, seeded(9)), { state, course } = session, { car } = state
  let tried = 0
  for (let i = 0; i < n; i += 6) {
    const p = course.pose(i)
    // Not where popcorn or wool lies: that is knocked about, and knocks back.
    if (!hazardFree(living.hazards, p) || session.world.support(p.x, p.y, p.z)?.noRecover || living.track.loose.some(l => Math.hypot(l.x - p.x, l.y - p.y) < 70)) continue
    session.startAt((i - course.finishSample + n) % n / n)
    const from = { x: car.x, y: car.y, z: car.z }, slope = Math.abs(course.pose(i + 2).z - course.pose(i - 2).z) > 1
    if (slope) continue
    tried++
    for (let k = 0; k < 120 * 6; k++) session.tick(idle)
    assert.equal(car.phase, 'surface', 'at point ' + i)
    assert.ok(Math.hypot(car.x - from.x, car.y - from.y) < 6 && Math.abs(car.z - from.z) < 3, `moved at point ${i}: ${(car.x - from.x).toFixed(1)}, ${(car.y - from.y).toFixed(1)}`)
  }
  assert.ok(tried > 60, tried + ' places')
})
