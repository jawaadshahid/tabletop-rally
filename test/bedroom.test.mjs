import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses } from '../src/courses.ts'
import { bedroom, bedroomSession } from '../src/bedroom/bedroom-course.ts'
import { bedroomBetween, packBedroom } from '../src/bedroom/bedroom-motion.ts'
import { alarmAt, alarmEvery, duvetAt, duvetOver, poseAt, sleeperLife } from '../src/bedroom/sleeper.ts'
import { blastEvery, blasterAt, darts, doorEvery, doorWants, fansAt, hamsterAt, snakeAt, snakeEvery, sprayAt } from '../src/bedroom/hazards.ts'
import { bedroomRace } from '../server/bedroom-race.ts'
import { idleControls } from '../src/room-protocol.ts'
import { garageCar } from '../src/garage/garage-physics.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/bedroom/build-bedroom.mjs has them. */
const where = c => `(${(c.x / metre + 4.2).toFixed(2)}, ${(c.y / metre + 3.2).toFixed(2)}, ${(c.z / metre).toFixed(2)})`
const { points } = bedroom.track, n = points.length, { hazards } = bedroom

/** Drives laps `off` units to one side of the middle, kept inside the road. `wild` drivers wander, boost at random and back out when they are stopped. */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1, from = 0, night = 0 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = bedroomSession(seed), { state, course } = session, { car } = state, crashes = [], flights = []
  if (from) session.startAt(from)
  if (night) session.hazards.clock.time = night
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase, air
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const edge = wild || bedroom.edges[Math.floor(at) % n] - 16, side = Math.max(-edge, Math.min(edge, aside))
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
  const file = new URL('../src/assets/bedroom/bedroom-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/bedroom/build-bedroom.mjs', import.meta.url))])
  assert.equal(readFileSync(file, 'utf8'), before)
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
  for (const seed of [2, 3, 4, 5, 6, 7]) {
    const { state, time } = drive({ wild: 260, seed, seconds: 300 })
    assert.equal(state.laps, 1, `driver ${seed} was still out after ${time.toFixed(0)} s`)
  }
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
    const { flights, crashes } = drive({ from: .615, night: how.night, top: how.top, boost: how.boost, seconds: 4 })
    assert.deepEqual(crashes, [], JSON.stringify(how))
    return Math.max(0, ...flights)
  }
  const knee = leap({ night: up, top: 435 }), boosted = leap({ night: up, top: 600, boost: true }), lying = leap({ night: flat, top: 435 })
  assert.ok(knee > 200, `${Math.round(knee)} units over a raised knee`)
  assert.ok(boosted > knee + 100, `${Math.round(boosted)} on boost, ${Math.round(knee)} without`)
  assert.ok(knee > lying + 60, `${Math.round(knee)} over a knee, ${Math.round(lying)} over legs lying flat`)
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

test('the dart blaster winds up before it fires, and its darts knock a car across the straight without wrecking it', () => {
  const { blaster } = hazards, fires = first(t => blasterAt(blaster, t).firing)
  assert.ok(blasterAt(blaster, fires - .5).winding > .3 && blasterAt(blaster, fires - .5).darts.every(d => !d), 'a red dot before any dart')
  const seen = new Set()
  for (let t = fires; t < fires + 2; t += .02) blasterAt(blaster, t).darts.forEach((d, i) => { if (d?.flying) seen.add(i) })
  assert.equal(seen.size, darts)
  assert.ok(blasterAt(blaster, fires - 1.6 + blastEvery).darts.every(d => !d), 'the last lot is gone before the next')
  // Stood where the first dart comes down.
  const dart = blasterAt(blaster, fires + .3).darts[0], hit = stood(dart.x / metre + 4.2, dart.y / metre + 3.2, 0, Math.PI, fires - .3, 2)
  assert.ok(hit.dy > 6 && hit.dy < 160, `moved ${hit.dy.toFixed(0)} units`)
  assert.notEqual(hit.car.phase, 'crashed')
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

test('the snake stays in its tank, never jumps from one place to another, and coils up for a second before it strikes', () => {
  const { snake } = hazards, { tank } = snake
  let before, strikes = 0
  for (let t = 0; t < snakeEvery * 4; t += 1 / 60) {
    const now = snakeAt(snake, t)
    for (const [i, p] of now.body.entries()) {
      assert.ok(p.x > tank.x0 + 12 && p.x < tank.x1 - 12 && p.y > tank.y0 + 16 && p.y < tank.y1 - 16, `out of its tank at ${t.toFixed(2)} s: ${where(p)}`)
      if (before) assert.ok(Math.hypot(p.x - before.body[i].x, p.y - before.body[i].y) < (now.strike || before.strike ? 40 : 16), `it jumped at ${t.toFixed(2)} s`)
    }
    if (now.struck && !before?.struck) { strikes++; for (const early of [.2, .5, .8]) assert.ok(snakeAt(snake, t - early).warns, `struck at ${t.toFixed(2)} s without warning`) }
    // Lying still it leaves the road free, but for the tip of its tail.
    if (!now.gliding && !now.strike) for (const p of now.body.slice(0, 36)) assert.ok(Math.abs(p.y - snake.lane) > 45, `lying in the road at ${t.toFixed(2)} s`)
    before = now
  }
  assert.equal(strikes, 4)
})

test('the snake throws a car it strikes across the road, a car hops over its body, and neither wrecks anybody', () => {
  const { snake } = hazards, strikes = first(t => snakeAt(snake, t).struck), head = snakeAt(snake, strikes + .14).body[0], metresX = x => x / metre + 4.2, metresY = y => y / metre + 3.2
  const hit = stood(metresX(head.x), metresY(head.y), 0, 0, strikes - .3, 1.2)
  assert.ok(Math.abs(hit.dy) + Math.abs(hit.dx) > 12, `moved ${hit.dx.toFixed(0)}, ${hit.dy.toFixed(0)} units`)
  assert.notEqual(hit.car.phase, 'crashed')
  const session = bedroomSession(1), { world, state } = session, crossing = first(t => snakeAt(snake, t).body.slice(8, 20).some(p => Math.abs(p.y - snake.lane) < 12)), at = snakeAt(snake, crossing).body.find(p => Math.abs(p.y - snake.lane) < 30)
  Object.assign(state.car, garageCar(world, at.x - 150, snake.lane, 0, 0), { vx: 420, vy: 0 })
  session.hazards.clock.time = crossing - .3
  let hopped = false
  for (let i = 0; i < 120; i++) { session.tick({ ...idle, gas: true }); hopped ||= state.car.launchKind === 'snake' && state.car.phase === 'jump' }
  assert.ok(hopped, 'it drives through the snake')
  assert.notEqual(state.car.phase, 'crashed')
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
