import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { bedroom, bedroomSession } from '../src/bedroom/bedroom-course.ts'
import { bedroomBetween, packBedroom } from '../src/bedroom/bedroom-motion.ts'
import { alarmAt, alarmEvery, duvetAt, duvetOver, duvetTop, framesOf, headOf, poseAt, sleeperLife } from '../src/bedroom/sleeper.ts'
import { armAt, blasterAt, darts, doorEvery, doorWants, fansAt, gunWinds, hamsterAt, snakeAt, snakeTimes, sprayAt } from '../src/bedroom/hazards.ts'
import { bedroomRace } from '../server/bedroom-race.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { idleControls } from '../src/room-protocol.ts'
import { garageCar } from '../src/garage/garage-physics.ts'
import { matchesGenerator } from './track-generator.mjs'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/bedroom/build-bedroom.mjs has them. */
const where = c => `(${(c.x / metre + 4.2).toFixed(2)}, ${(c.y / metre + 3.2).toFixed(2)}, ${(c.z / metre).toFixed(2)})`
const { points } = bedroom.track, n = points.length, { hazards } = bedroom

/** Drives laps `off` units to one side of the middle, kept inside the road. `wild` drivers wander, boost at random and back out when they are stopped. */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1, from = 0, night = 0, putBack = false } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = bedroomSession(seed), { state, course } = session, { car } = state, crashes = [], flights = []
  if (from) session.startAt(from)
  if (putBack) assert.ok(session.recoverNear(state.sample))
  if (night) session.hazards.clock.time = night
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase, air
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    // Even a careless driver lines up with a ramp: from just before one and all the way up.
    const climbs = [0, 4, 8, 12].some(k => points[Math.floor(at + k) % n][2] > 5), edge = wild && !climbs ? wild : bedroom.edges[Math.floor(at) % n] - 16, side = Math.max(-edge, Math.min(edge, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const most = Math.min(top, sharp > 1.5 ? (wild ? 270 : 230) : sharp > 1 ? (wild ? 340 : 300) : sharp > .6 ? (wild ? 400 : 380) : top)
    slow = wild && speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60, boost: eager && sharp < .3 && speed < 600 })
    const flying = car.phase === 'jump' || car.phase === 'fall'
    if (flying && !air) air = { x: car.x, y: car.y }
    if (!flying && air) { flights.push(Math.hypot(car.x - air.x, car.y - air.y)); air = undefined }
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push(where(car))
    was = car.phase
  }
  return { session, state, time, crashes, flights }
}
/** The first time from `after` at which `is` holds, and goes on holding for `long` seconds. */
function when(life, is, long = 2.4, after = 0) {
  for (let t = after; t < after + 600; t += .05) if (is(poseAt(life, t)) && is(poseAt(life, t + long))) return t
  assert.fail('never')
}

test('the Bedroom is one of the game’s tracks, and its own page is not in the build', () => {
  assert.equal(courses.bedroom.name, 'Bedroom')
  assert.equal(courses.bedroom.id, 'bedroom')
  assert.doesNotMatch(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /bedroom/i)
})

test('the Bedroom track file is what its generator writes', () => {
  matchesGenerator('bedroom', ['src/assets/bedroom/bedroom-track.json'])
})

test('the lap is 36 to 53 metres: floor, under the bed, the bed and the desk', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 36 && length < 53, length + ' m')
  for (const level of [0, .5, .74]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 10, 'level ' + level)
})

test('automated laps: a tidy driver gets round on any night, in the middle, to either side, slowly and on boost', () => {
  for (const seed of [1, 2, 3]) for (const how of [{ laps: 2 }, { off: 40 }, { off: -40 }, { top: 300 }, { boost: true }]) {
    const { state, crashes, time } = drive({ ...how, seed })
    assert.equal(state.laps, how.laps ?? 1, `night ${seed}, ${JSON.stringify(how)}: ${time.toFixed(0)} s`)
    assert.deepEqual(crashes, [], `night ${seed}, ${JSON.stringify(how)}`)
  }
})

test('automated laps: careless drivers get round too, wandering right across the road and boosting whenever', () => {
  const out = []
  for (let seed = 2; seed < 12; seed++) { const { state } = drive({ wild: 260, seed, seconds: 300 }); if (!state.laps) out.push(`driver ${seed} at ${where(state.car)}`) }
  // Where they end up hangs on the last digit of the arithmetic, which is not the same on every computer: so one of ten may be out of luck.
  assert.ok(out.length <= 1, 'still out after five minutes: ' + out.join(', '))
})

test('the sleeper has a night of their own for each seed: the same for everyone in a race, and all of it warned of', () => {
  const night = seed => { const life = sleeperLife(seed); return Array.from({ length: 600 }, (_, i) => poseAt(life, i * .3)) }
  assert.deepEqual(night(5), night(5))
  assert.notDeepEqual(night(5).map(p => p.next), night(6).map(p => p.next))
  for (const seed of [1, 2, 3, 4]) {
    const life = sleeperLife(seed), seen = new Set()
    let warned = 0, moved = 0, before = poseAt(life, 0)
    for (let t = .05; t < 180; t += .05) {
      const pose = poseAt(life, t)
      if (pose.stir > 0) { warned++; seen.add(pose.next) }
      // Nothing rises or rolls that was not stirring a moment before. (A knee going back down needs no warning.)
      const begins = (a, b) => Math.abs(b.side - a.side) > 1e-6 || b.knee - a.knee > 1e-6
      if (begins(before, pose) && !begins(poseAt(life, t - .1), before)) {
        moved++
        assert.ok(poseAt(life, t - .1).stir > 0 || before.stir > 0, `night ${seed}: moved at ${t.toFixed(2)} s without stirring first`)
      }
      before = pose
    }
    assert.ok(moved > 8, `night ${seed}: ${moved} moves in three minutes`)
    for (const kind of ['roll', 'knee', 'tug']) assert.ok(seen.has(kind), `night ${seed}: no ${kind} in three minutes`)
  }
})

test('the duvet lies over whoever is under it: flat at the mattress’s edge, a hill at a raised knee, and never a wall', () => {
  const { bed, sleeper } = hazards, life = sleeperLife(1)
  const flat = when(life, p => Math.abs(p.side) < .01 && p.knee < .01), up = when(life, p => p.knee > .99, 1)
  const over = (time, x, y) => duvetOver(bed, duvetAt(bed, sleeper, life, time), x, y)
  const knee = [sleeper.x, sleeper.knees]
  assert.ok(over(up, ...knee) - over(flat, ...knee) > 60, `a knee lifts it ${Math.round(over(up, ...knee) - over(flat, ...knee))} units`)
  assert.ok(over(up, ...knee) > 120 && over(up, ...knee) < 420, Math.round(over(up, ...knee)) + ' units high')
  for (const time of [flat, up, up - .2, when(life, p => p.side < -.99), when(life, p => p.side > .99)]) {
    const duvet = duvetAt(bed, sleeper, life, time)
    for (let y = bed.y0 + 4; y < bed.y1 - 9; y += 9) for (let x = bed.x0 + 4; x < bed.x1 - 9; x += 9) {
      const here = duvetOver(bed, duvet, x, y), slope = Math.hypot(duvetOver(bed, duvet, x + 9, y) - here, duvetOver(bed, duvet, x, y + 9) - here) / 9
      assert.ok(here >= 0 && Number.isFinite(here))
      // Where the road crosses: over their hips and legs. Over their chest and at its top edge it falls as steeply as cloth does, and so it does over the foot of the bed and the long pillow down its left.
      assert.ok(slope < 2.2 || y < sleeper.hips - 40 || y > bed.y1 - 30 || x < bed.x0 + 92, `as steep as ${slope.toFixed(2)} at ${where({ x, y, z: here })}`)
    }
    for (let y = bed.y0; y <= bed.y1; y += 20) for (const [x, most] of [[bed.x0 + .5, 95], [bed.x1 - .5, 40]]) assert.ok(duvetOver(bed, duvet, x, y) < most,      // down the left the duvet lies over the long pillow, which is solid
      'the bed’s edge at ' + where({ x, y, z: 0 }))
  }
})

test('automated runs: a raised knee is the big jump, further on boost, and every landing is on the bedding', () => {
  const life = sleeperLife(1), up = when(life, p => p.knee > .99) - .3, flat = when(life, p => Math.abs(p.side) < .01 && p.knee < .01 && !p.stir, 3) - .3
  const leap = how => {
    const { flights, crashes } = drive({ from: .615, night: how.night, top: how.top, boost: how.boost, putBack: how.putBack, seconds: 4 })
    assert.deepEqual(crashes, [], JSON.stringify(how))
    return Math.max(0, ...flights)
  }
  const knee = leap({ night: up, top: 435 }), boosted = leap({ night: up, top: 600, boost: true }), lying = leap({ night: flat, top: 435 })
  assert.ok(knee > 200, `${Math.round(knee)} units over a raised knee`)
  assert.ok(boosted > knee + 100, `${Math.round(boosted)} on boost, ${Math.round(knee)} without`)
  assert.ok(knee > lying + 60, `${Math.round(knee)} over a knee, ${Math.round(lying)} over legs lying flat`)
  const after = leap({ night: up, top: 435, putBack: true })
  assert.ok(after > 200, `${Math.round(after)} units over a raised knee by a car that has been put back on the road`)
})

/** The Bedroom in each way it is raced. In all of them the same `bedroomHazards` decides whether the duvet has thrown a car. */
const ways = {
  solo() { const session = bedroomSession(3), { state } = session; return { car: state.car, course: session.course, step: session.tick, recover: session.recover, put: () => state.recoveries } },
  ...Object.fromEntries([['a room, before the race', true, false], ['Lap Race', true, true], ['Elimination', false, true]].map(([name, falls, racing]) => [name, () => {
    const race = bedroomRace(3), driver = race.join(0)
    return { car: driver.car, course: race.course, step: controls => race.step([{ slot: 0, controls, computer: true }], falls, racing), recover: driver.recover, put: () => driver.recovery }
  }])),
  ...Object.fromEntries(['race', 'task', 'boss'].map(event => ['campaign ' + event, () => {
    const game = campaignEvent('bedroom', event, { seed: 3 }), { me } = game
    while (game.run.phase === 'countdown') game.step(idle)
    return { car: me.car, course: game.race.course, step: game.step, recover: me.recover, put: () => me.recovery }
  }])),
}
test('a car that is put back from the low end of the duvet to the top of the bed stays there, and is not thrown', () => {
  for (const [way, start] of Object.entries(ways)) for (const how of ['Recover', 'jammed']) for (const [sample, off] of [[772, -85], [772, 85], [780, 0], [790, -50], [790, 50], [806, 0]]) {
    const { car, course, step, recover, put } = start(), name = `${way}, ${how}, ${sample} ${off}`, from = course.locate(car.x, car.y, car.z).sample
    const set = (at, aside) => {
      const { x, y, z, heading } = course.pose(at)
      Object.assign(car, { x: x - Math.sin(heading) * aside, y: y + Math.cos(heading) * aside, z: z + 110, vx: 0, vy: 0, vz: 0, heading, pitch: 0, roll: 0, phase: 'fall', peak: z + 110 })
      for (let k = 0; k < (at > 750 ? 65 : 110); k++) step(idle)
    }
    // Round to the top of the bed by way of the lap from wherever it starts, and then down.
    step({ ...idle, gas: true })
    for (const at of [230, 460, 700].filter(at => at > from)) set(at, 0)
    set(sample, off)
    const low = car.z, before = put()
    assert.equal(car.phase, 'surface', name)
    if (how === 'Recover') recover()
    // On the pedals and getting nowhere, until the race helps.
    else for (let k = 0; k < 1200 && put() === before; k++) step({ ...idle, gas: true, brake: true })
    assert.equal(put(), before + 1, name)
    assert.ok(car.z > low + 30, `${name}: from ${Math.round(low)} to ${Math.round(car.z)}`)
    const { z } = car
    let top = 0
    for (let k = 0; k < 60; k++) { step(idle); top = Math.max(top, car.z - z) }
    assert.ok(top < 30, `${name}: ${Math.round(top)} units up`)
  }
})

test('what else goes on: the alarm, the wardrobe door and the hamster keep their own time', () => {
  const rings = Array.from({ length: 600 }, (_, i) => alarmAt(3, i * .1)).filter(a => a.ringing).length
  assert.ok(rings > 10 * 60 / alarmEvery, 'the phone rings every ' + alarmEvery + ' s')
  assert.ok(Array.from({ length: doorEvery * 20 }, (_, i) => doorWants(i * .05)).some(door => door.open), 'the wardrobe door opens')
  assert.deepEqual(doorWants(0), { rattle: 0, open: false }, 'and is shut when the race starts')
  const a = hamsterAt(hazards.hamster, { time: 2, ball: { x: 0, y: 0, vx: 0, vy: 0 } }), b = hamsterAt(hazards.hamster, { time: 6, ball: { x: 0, y: 0, vx: 0, vy: 0 } })
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 100, 'the hamster’s ball rolls on round the rug')
})

/** A car stood still at a spot on the plan, in metres, while the hazards run from one time to another. */
function stood(x, y, z, heading, from, long) {
  const session = bedroomSession(1), { world, state } = session, { car } = state
  Object.assign(car, garageCar(world, (x - 4.2) * metre, (y - 3.2) * metre, heading, z * metre), { wreck: undefined })
  session.hazards.clock.time = from
  const start = { x: car.x, y: car.y }
  let quickest = 0
  for (let i = 0; i < long * 120; i++) { session.tick(idle); quickest = Math.max(quickest, Math.hypot(car.vx, car.vy)) }
  return { dx: car.x - start.x, dy: car.y - start.y, quickest, car }
}
const first = (is, long = 40) => { for (let t = 0; t < long; t += .02) if (is(t)) return t; assert.fail('never') }

/** Runs a car past or in front of something, and tells `each` what the hazards are doing at every step. */
function run({ x, y, heading, speed = 0, long, gas = false }, each) {
  const session = bedroomSession(1), { world, state } = session, { car } = state
  Object.assign(car, garageCar(world, x, y, heading, 0), { vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) })
  for (let i = 0; i < long * 120; i++) { session.tick({ ...idle, gas }); each(session.hazards.clock, car) }
  return car
}

test('the dart blaster follows a car with its red dot for most of a second, then hits it, and wrecks nobody', () => {
  const { blaster } = hazards, x = blaster.x + 40, y = blaster.y + (blaster.muzzle + blaster.reach) * .6, seen = new Set()
  let wound = 0, early = 0, quickest = 0
  const car = run({ x, y, heading: 0, long: 4 }, (clock, car) => {
    const now = blasterAt(blaster, clock.gun, clock.time)
    if (now.winding > 0) wound++
    if (clock.time < clock.gun.at + gunWinds) early += now.darts.filter(Boolean).length
    now.darts.forEach((d, i) => { if (d?.flying) seen.add(i) })
    quickest = Math.max(quickest, Math.hypot(car.vx, car.vy))
  })
  assert.ok(wound / 120 > gunWinds * .95, 'it winds up first')
  assert.equal(early, 0, 'no dart before that')
  assert.equal(seen.size, darts)
  assert.ok(quickest > 60, `knocked to ${quickest.toFixed(0)} units/s`)
  assert.notEqual(car.phase, 'crashed')
  // And one going by at racing speed is led, not shot behind.
  let hit = 0, before
  for (const speed of [250, 350, 435]) for (const from of [-1, 1]) {
    before = undefined
    run({ x: blaster.x - from * 420, y, heading: from > 0 ? 0 : Math.PI, speed, long: 2.4, gas: true }, (_, car) => { if (before !== undefined && Math.abs(car.vy - before) > 60) hit++; before = car.vy })
  }
  assert.ok(hit >= 2, `hit cars going by ${hit} times`)
})

test('the computer’s fans rev, then push a car on the desk towards its edge and never over it', () => {
  const blows = first(t => fansAt(t).blows > 0)
  assert.ok(fansAt(blows - .6).warn > .3)
  const { dx, car } = stood(.52, 2.8, .74, -Math.PI / 2, blows - .1, 2.2)
  assert.ok(dx > 10, `pushed ${dx.toFixed(0)} units`)
  assert.ok(car.phase !== 'crashed' && car.phase !== 'fall')
})

test('the body spray is a push along the road: quicker with it than without', () => {
  const blows = first(t => sprayAt(t).blows > 0), quiet = first(t => t > blows + 2.2 && !sprayAt(t).warn && !sprayAt(t).blows)
  assert.ok(sprayAt(blows - .4).warn > .2)
  const pushed = stood(7.6, .5, 0, Math.PI, blows - .1, 1.6), left = stood(7.6, .5, 0, Math.PI, quiet, 1.6)
  assert.ok(pushed.dx < -80 && pushed.quickest > 100, `sent ${(-pushed.dx).toFixed(0)} units along at up to ${pushed.quickest.toFixed(0)}`)
  assert.ok(pushed.quickest <= 580)
  assert.ok(Math.abs(left.dx) < 5)
})

test('the snake stays in its tank, never jumps from one place to another, and rears up before it strikes at a car', () => {
  const { snake } = hazards, { tank } = snake
  let before, strikes = 0, reared = 0
  const car = run({ x: (tank.x0 + tank.x1) / 2, y: snake.lane, heading: 0, long: 14 }, clock => {
    const now = snakeAt(snake, clock.snake, clock.time)
    for (const [i, p] of now.body.entries()) {
      assert.ok(p.x > tank.x0 + 12 && p.x < tank.x1 - 12 && p.y > tank.y0 + 16 && p.y < tank.y1 - 16, `out of its tank at ${clock.time.toFixed(2)} s: ${where(p)}`)
      if (before) assert.ok(Math.hypot(p.x - before.body[i].x, p.y - before.body[i].y) < (now.strike || before.strike ? 40 : 14), `it jumped at ${clock.time.toFixed(2)} s`)
    }
    reared = now.warns ? reared + 1 : reared
    if (now.struck && !before?.struck) { strikes++; assert.ok(reared / 120 > snakeTimes.coils * .9, 'it struck without warning'); reared = 0 }
    before = now
  })
  assert.ok(strikes >= 3, `struck ${strikes} times in 14 s`)
  assert.notEqual(car.phase, 'crashed')
})

test('the snake throws a car it strikes, goes for cars that drive by, and wrecks nobody', () => {
  const { snake } = hazards, { tank, lane } = snake
  let thrown = 0
  for (const speed of [200, 300, 400]) for (const wait of [0, 1, 2, 3]) {
    let strikes = 0, last = 0
    const car = run({ x: tank.x0 - 150 - wait * 40, y: lane, heading: 0, speed, long: 3, gas: true }, (clock, car) => {
      if (clock.snake.at > 0 && clock.snake.at !== last) { strikes++; last = clock.snake.at }
      if (Math.abs(car.vy) > 90) thrown++
    })
    assert.ok(strikes, `it let one go by at ${speed}`)
    assert.notEqual(car.phase, 'crashed')
  }
  assert.ok(thrown, 'it never hit anybody')
})

test('the arm that stops the alarm swings from its shoulder: its bones keep their length, and nothing in it jumps', () => {
  const life = sleeperLife(1), apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), first = armAt(hazards, 1, 0, 0), upper = apart(first.shoulder, first.elbow), fore = apart(first.elbow, first.wrist)
  let before, reached = 0
  for (let t = 0; t < 90; t += 1 / 60) {
    const arm = armAt(hazards, 1, t, poseAt(life, t).side)
    assert.ok(Math.abs(apart(arm.shoulder, arm.elbow) - upper) < 1 && Math.abs(apart(arm.elbow, arm.wrist) - fore) < 1, `stretched at ${t.toFixed(2)} s`)
    if (before) assert.ok(apart(arm.shoulder, before.shoulder) < 8 && apart(arm.elbow, before.elbow) < 27 && apart(arm.wrist, before.wrist) < 36, `it jerked at ${t.toFixed(2)} s: ${['shoulder', 'elbow', 'wrist'].map(k => apart(arm[k], before[k]).toFixed(0))}`)
    reached = Math.max(reached, arm.reach)
    before = arm
  }
  assert.equal(reached, 1)
})

test('a car drives on to the duvet or is stopped by it, from wherever it comes at it, and never goes in under it', () => {
  const { bed, sleeper } = hazards, life = sleeperLife(1), [a, , c] = bed.spill, middle = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
  for (let k = 0; k < 48; k++) {
    const way = k * Math.PI / 24, x = middle[0] + 330 * Math.cos(way), y = middle[1] + 330 * Math.sin(way)
    if (y < bed.y1 + 20 || duvetTop(bed, duvetAt(bed, sleeper, life, 0), x, y)) continue
    run({ x, y, heading: way + Math.PI, speed: 380, long: 1.3, gas: true }, (clock, car) => {
      const over = duvetTop(bed, duvetAt(bed, sleeper, life, clock.time), car.x, car.y) - car.z
      assert.ok(over < 40, `${over.toFixed(0)} units inside it at ${where(car)}, coming from ${(k * 7.5).toFixed(0)}°`)
    })
  }
})

test('books are loose, light and everywhere: a car shoves each of them along and keeps going', () => {
  const books = bedroom.track.loose.filter(p => p.name.startsWith('Books'))
  assert.ok(books.length >= 10)
  assert.ok(!bedroom.track.colliders.some(c => /book(?!case)|Paperback|magazine/i.test(c.name)), 'none of them is fixed')
  let light = 0
  for (const b of books) {
    const session = bedroomSession(1), { world, state, course } = session, h = course.pose(course.locate(b.x, b.y, b.z).sample).heading
    Object.assign(state.car, garageCar(world, b.x - 110 * Math.cos(h), b.y - 110 * Math.sin(h), h, b.z), { vx: 400 * Math.cos(h), vy: 400 * Math.sin(h) })
    for (let i = 0; i < 40; i++) session.tick({ ...idle, gas: true })
    const now = session.props.find(p => p.name === b.name)
    assert.ok(Math.hypot(now.x - b.x, now.y - b.y) > 25, `${b.name} moved ${Math.hypot(now.x - b.x, now.y - b.y).toFixed(0)}`)
if (Math.hypot(state.car.vx, state.car.vy) > 150 || state.car.phase === 'jump') light++
  }
  assert.ok(light >= 8, `only ${light} of them left a car most of its speed`)
})

test('a car left on the grid is left alone, and what is sent to a room is enough to show the same night', () => {
  const session = bedroomSession(9), { car } = session.state, start = { x: car.x, y: car.y }
  for (let i = 0; i < 120 * 90; i++) session.tick(idle)
  assert.ok(Math.hypot(car.x - start.x, car.y - start.y) < 4 && car.phase === 'surface')
  const clock = session.hazards.clock, sent = JSON.parse(JSON.stringify(packBedroom(clock))), shown = bedroomBetween(sent)
  assert.equal(shown.seed, 9)
  assert.ok(Math.abs(shown.time - clock.time) < .02)
  assert.ok(Math.abs(shown.door - clock.door) < .02)
  assert.deepEqual(shown.dust, clock.dust)
})

test('a room’s race is the same race for everyone: the same seed gives the same night and the same cars', () => {
  const run = () => {
    const race = bedroomRace(11), driver = race.join(0)
    for (let i = 0; i < 120 * 20; i++) race.step([{ slot: 0, controls: { ...idleControls, gas: true, steering: Math.sin(i / 90) * .2 } }], true, true)
    return JSON.stringify([driver.car, race.motion?.()])
  }
  assert.equal(run(), run())
})

test('their head goes with their chest as they reach for the phone, so that the neck stays in the collar', () => {
  for (const side of [-1, 0, 1]) {
    const still = framesOf(hazards.sleeper, { side }), reaching = framesOf(hazards.sleeper, { side }, undefined, 1), head = headOf(hazards.sleeper, { side }, 1)
    for (const way of ['x', 'y']) assert.ok(Math.abs(reaching.head[way] - reaching.chest[way] - (still.head[way] - still.chest[way])) < 1e-9)
    assert.deepEqual([head.x, head.y], [reaching.head.x, reaching.head.y], 'what a car hits is where the head is seen')
  }
})
