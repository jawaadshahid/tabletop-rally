// Every hazard in the Nursery: it warns, it does something, there is a way past, and nobody is trapped by it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { trackRace } from '../server/garage-race.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { ballPit, ballStep } from '../src/nursery/balls.ts'
import { horseAt, inBalls, jackAt, mobileAt, monitorAt, noiseAt, nurseryCycle, nurseryHazards, onRails, rockersLow, trainAt } from '../src/nursery/hazards.ts'
import { nursery, nurserySession } from '../src/nursery/nursery-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545, { points } = nursery.track, n = points.length, spec = nursery.hazards
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const plan = (x, y) => [(x - 4.1) * metre, (y - 3.15) * metre], where = p => `(${(p.x / metre + 4.1).toFixed(2)}, ${(p.y / metre + 3.15).toFixed(2)}, ${(p.z / metre).toFixed(2)})`
const times = (every, count = 24) => Array.from({ length: count }, (_, i) => i * every / count)
const near = (x, y, z) => { const { course } = nurserySession(); return course.locate(...plan(x, y), z * metre).sample }

/** Drives from one spot on the road to another, `off` units to the right of its middle, starting at `time` on the clock. With `swing` it
 *  goes out to there and comes back in for the end, as it must where the way out is narrower. */
function pass([from, to], { off: wide = 0, time = 0, top = 400, seconds = 14, swing = false } = {}) {
  const session = nurserySession(), { state, course } = session, { car } = state
  session.recoverNear(from)
  session.startAt(((from - course.finishSample + n) % n) / n)
  const offAt = sample => swing ? wide * Math.max(0, Math.sin(Math.PI * Math.max(0, Math.min(1, ((sample - from + n) % n) / ((to - from + n) % n))))) : wide, off = offAt(from)
  const h = car.heading
  Object.assign(car, { x: car.x - Math.sin(h) * off, y: car.y + Math.cos(h) * off, vx: Math.cos(h) * top * .8, vy: Math.sin(h) * top * .8 })
  session.hazards.clock.time = time
  let t = 0, crashed = 0, jolts = 0, slowest = Infinity
  for (; t < seconds && (to - state.sample + n) % n < n / 2; t += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy), p = course.pose(state.sample + (55 + speed * .14) / 21.8)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .4) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.2 ? 260 : sharp > .7 ? 330 : top)
    const aside = offAt(state.sample + (55 + speed * .14) / 21.8), x = p.x - Math.sin(p.heading) * aside, y = p.y + Math.cos(p.heading) * aside, was = { vx: car.vx, vy: car.vy, phase: car.phase }
    session.tick({ ...idle, steering: limit(turned(Math.atan2(y - car.y, x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50 })
    if (car.phase === 'crashed' && was.phase !== 'crashed') crashed++
    if (car.phase !== 'crashed' && Math.hypot(car.vx - was.vx, car.vy - was.vy) > 60) jolts++
    slowest = Math.min(slowest, speed)
  }
  return { t, through: t < seconds, crashed, jolts, slowest, hit: crashed + jolts > 0 }
}
const stretches = { monitor: [near(4.0, 5.9, 0), near(6.0, 5.9, 0)], pit: [near(7.4, 5.0, 0), near(6.5, 3.1, 0)], horse: [near(5.6, .72, 0), near(4.4, .72, 0)], jack: [near(2.3, 2.55, .14), near(2.3, 3.3, .14)],
  table: [near(.7, .56, .8), near(2.7, .56, .46)], mobile: [near(2.75, .56, .46), near(3.6, 1.05, .46)], train: [near(4.5, 3.6, 0), near(3.4, 4.92, 0)] }

test('everything repeats exactly with the clock, so that a room can keep it with one number', () => {
  for (const t of times(nurseryCycle, 50)) for (const [name, at] of Object.entries({ monitorAt, horseAt, jackAt, mobile: s => mobileAt(spec.mobile, s), train: s => trainAt(spec.train, s) })) {
    const a = JSON.stringify(at(t), (_, v) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v), b = JSON.stringify(at(t + nurseryCycle), (_, v) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v)
    if (name === 'mobile' || name === 'train') { const [p, q] = [at(t), at(t + nurseryCycle)].map(v => v.cars ?? v); p.forEach((c, i) => assert.ok(Math.hypot(c.x - q[i].x, c.y - q[i].y) < .01, name)) } else assert.equal(a, b, name)
  }
})

test('each one warns before it does anything', () => {
  /** Seconds from the first sign to the act. */
  const notice = (every, sign, act) => { const step = 1 / 120; let worst = Infinity
    for (let t = 0; t < every * 2; t += step) if (act(t) && !act(t - step + every)) { let back = 0; while (sign(t - back + every * 2) || act(t - back + every * 2)) { back += step; if (back > every) break } worst = Math.min(worst, back) }
    return worst }
  assert.ok(notice(6, t => monitorAt(t).lights > 0, t => monitorAt(t).loud > 0) > 2)
  assert.ok(notice(8, t => jackAt(t).handle > 0 && !jackAt(t).open, t => jackAt(t).popping) > 3)
  assert.ok(notice(8, t => trainAt(spec.train, t).warning, t => onRails(spec.train, trainAt(spec.train, t).cars[0])) > 1.2)
  assert.ok(notice(2.4, t => horseAt(t).falling, rockersLow) > .5)
})

test('the ball pit is slow going off the lane, clear on it, and never stops a car', () => {
  const lane = pass(stretches.pit), deep = pass(stretches.pit, { off: -230, swing: true })
  assert.ok(lane.through && lane.slowest > 200, 'on the lane ' + lane.slowest)
  console.log('  pit: lane ' + lane.t.toFixed(2) + ' s, balls ' + deep.t.toFixed(2) + ' s, slowest ' + deep.slowest.toFixed(0))
  assert.ok(deep.through && deep.slowest > 40 && deep.t > lane.t * 1.35, `lane ${lane.t.toFixed(2)} s, balls ${deep.t.toFixed(2)} s`)
  for (const turn of [0, 1.5, 3, 4.5]) {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, ...plan(6.5, 4.3), turn, 0))
    assert.ok(inBalls(spec.pit, car) > .9)
    const from = { ...car }
    for (let i = 0; i < 100; i++) session.tick({ ...idle, gas: true })
    assert.ok(Math.hypot(car.x - from.x, car.y - from.y) > 40, 'pulls away')
  }
})

test('the rolling balls stay in the pit, clear the lane and come to rest', () => {
  const balls = ballPit(spec.pit), car = { x: spec.pit.x - 250, y: spec.pit.y, z: 0, heading: 0, vx: 400, vy: 0 }
  for (let i = 0; i < 75; i++) { car.x += car.vx * ballStep; balls.step([car]) }
  assert.ok(balls.awake)
  let steps = 0
  while (balls.awake && steps < 60 * 25) { balls.step([]); steps++ }
  for (let i = 0; i < balls.count; i++) assert.ok(Math.hypot(balls.x[i] - spec.pit.x, balls.y[i] - spec.pit.y) <= spec.pit.radius)
  const onLane = Array.from(balls.x).filter((x, i) => !inBalls({ ...spec.pit, half: spec.pit.half - 20 }, { x, y: balls.y[i], z: 0 })).length
  assert.ok(onLane < 8, onLane + ' balls left on the lane')
})

test('the monitor shoves a car across the road, less so further off, and not at all behind the book', () => {
  const shoved = (x, y) => {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, ...plan(x, y), 0, 0))
    session.hazards.clock.time = 4.6
    const from = car.y
    for (let i = 0; i < 120; i++) session.tick(idle)
    return car.y - from
  }
  assert.ok(shoved(4.95, 5.85) > 40, 'close by ' + shoved(4.95, 5.85))
  assert.ok(shoved(4.95, 6.02) > 10)
  assert.ok(Math.abs(shoved(4.55, 5.87)) < 2, 'behind the book ' + shoved(4.55, 5.87))
  assert.ok(!noiseAt(spec.monitor, { x: plan(4.55, 5.87)[0], y: plan(4.55, 5.87)[1], z: 0 }))
  assert.ok(times(6).filter(time => !pass(stretches.monitor, { time }).crashed).length === 24, 'nobody crashes')
})

test('the rockers hit a car under them, and the far side of the lane is always free', () => {
  const inWay = times(2.4).filter(time => pass(stretches.horse, { off: -40, time }).hit).length
  assert.ok(inWay > 3 && inWay < 20, inWay + ' of 24 on the near side')
  assert.equal(times(2.4).filter(time => pass(stretches.horse, { off: 62, time }).hit).length, 0)
})

test('the lid throws a car that stands on it, and the inside of the bend is always free', () => {
  const session = nurserySession(), { car } = session.state
  Object.assign(car, garageCar(session.world, spec.jack.x, spec.jack.y, Math.PI / 2, spec.jack.z))
  session.hazards.clock.time = 5.5
  let high = 0
  for (let i = 0; i < 120; i++) { session.tick(idle); high = Math.max(high, car.z - spec.jack.z) }
  assert.ok(high > 25, 'thrown ' + high)
  assert.equal(times(8).filter(time => pass(stretches.jack, { off: 48, time, top: 260 }).hit).length, 0)
})

test('the mobile leaves gaps to drive through, and the jump on to the mattress bounces without a crash', () => {
  const clear = times(12, 48).filter(time => !pass(stretches.mobile, { time, top: 330 }).hit).length
  assert.ok(clear > 16 && clear < 46, clear + ' of 48 clear')
  assert.deepEqual(times(12).map(time => pass(stretches.table, { time, off: -35 }).crashed).filter(Boolean), [])
})

test('the train can be beaten or waited for, and throws a car clear of its line', () => {
  const clear = times(8, 32).filter(time => !pass(stretches.train, { time }).hit).length
  assert.ok(clear > 15 && clear < 31, clear + ' of 32 clear')
  for (const dx of [-30, -8, 8, 30]) {
    const session = nurserySession(), { car } = session.state, middle = (spec.train.from + spec.train.to) / 2
    Object.assign(car, garageCar(session.world, spec.train.x + spec.train.r * Math.cos(middle) + dx, spec.train.y + spec.train.r * Math.sin(middle), Math.PI, 0))
    session.hazards.clock.time = 3.5
    for (let i = 0; i < 360; i++) session.tick(idle)
    const off = Math.abs(Math.hypot(car.x - spec.train.x, car.y - spec.train.y) - spec.train.r)
    assert.ok(car.phase !== 'crashed' && off > 40, `from ${dx}: ${off.toFixed(0)} off the line at ${where(car)}`)
  }
})

test('a faster car flies further off the bouncer', () => {
  const flight = speed => {
    const session = nurserySession(), { car } = session.state, [x, y] = plan(3.52, 3.2)
    Object.assign(car, garageCar(session.world, x, y, Math.PI / 2, 0), { vy: speed })
    let from, to
    for (let i = 0; i < 240 && !to; i++) { session.tick({ ...idle, gas: Math.hypot(car.vx, car.vy) < speed }); if (!from && car.phase === 'jump') from = car.y; if (from && car.phase === 'landed') to = car.y }
    return (to - from) / metre
  }
  const [slow, steady, fast] = [220, 330, 435].map(flight)
  assert.ok(slow < steady && steady < fast && slow < .3 && fast > .45, [slow, steady, fast].map(v => v.toFixed(2)).join(', '))
})

test('nothing traps a car: parked anywhere near a hazard for a whole cycle, it can still drive off, and is never inside anything', () => {
  for (const [name, [from, to]] of Object.entries(stretches)) for (let k = 0; k < 6; k++) for (const off of [-55, 0, 55]) {
    const session = nurserySession(), { state, course, world } = session, { car } = state, at = Math.floor((from + ((to - from + n) % n) * k / 6) % n)
    session.recoverNear(at)
    const p = course.pose(at), spot = garageCar(world, p.x - Math.sin(p.heading) * off, p.y + Math.cos(p.heading) * off, p.heading, p.z)
    const body = c => ({ x: c.x, y: c.y, z0: c.z + 2, z1: c.z + 12, halfX: 19, halfY: 10, cos: Math.cos(c.heading), sin: Math.sin(c.heading) })
    if (Math.abs(spot.z - p.z) > 6 || world.solidsNear(spot.x, spot.y).some(s => boxOverlap(body(spot), s))) continue
    Object.assign(car, spot)
    state.sample = at
    for (let i = 0; i < 120 * 12; i++) session.tick(idle)
    const place = `${name} ${where(spot)}`
    assert.ok(!world.solidsNear(car.x, car.y).some(s => (boxOverlap(body(car), s)?.depth ?? 0) > 1.5), place + ' ends inside something')
    let gone = 0, t = 0, back = 0, still = 0
    const start = state.sample
    for (; t < 14 && gone < 14; t += 1 / 120) {
      const q = course.pose(state.sample + 4), speed = Math.hypot(car.vx, car.vy), turn = turned(Math.atan2(q.y - car.y, q.x - car.x) - car.heading)
      still = speed < 20 ? still + 1 : 0
      if (still > 40) { back = 80; still = 0 }
      session.tick(back-- > 0 ? { ...idle, brake: true, steering: limit(-turn * 2) } : { ...idle, steering: limit(turn * 2.6), gas: speed < 330, brake: false })
      gone = (state.sample - start + n * 1.5) % n - n / 2
    }
    assert.ok(gone >= 14, `${place} is still there after 14 s, at ${where(car)}`)
  }
})

test('nothing hits the same car twice within a second', () => {
  for (const [name, [from, to]] of Object.entries(stretches)) for (const time of times(24, 24)) {
    const session = nurserySession(), { state, course } = session, { car } = state, mid = course.pose(from + ((to - from + n) % n) * .5)
    session.recoverNear(Math.floor(from))
    Object.assign(car, garageCar(session.world, mid.x, mid.y, mid.heading, mid.z))
    session.hazards.clock.time = time
    let last = -9
    for (let i = 0; i < 600; i++) {
      const was = [car.vx, car.vy, car.vz, car.phase]
      session.hazards.step([car])
      if (car.phase !== 'crashed' && Math.hypot(car.vx - was[0], car.vy - was[1], was[3] === car.phase ? car.vz - was[2] : 0) > 60) { assert.ok(i - last > 118, `${name} at ${time.toFixed(1)} s: again after ${i - last} steps`); last = i }
    }
  }
})

test('four cars race through the pit and past everything, on the one clock', () => {
  let hazards
  const race = trackRace(nursery.track, () => ({ step(cars) { hazards.step(cars) }, driver: () => ({ step() {} }), clear: () => true, moving: true, state: () => ({}) }), s => nursery.edges[Math.floor(s) % n])
  hazards = nurseryHazards(spec)
  const drivers = [0, 1, 2, 3].map(slot => race.join(slot)), { course } = nurserySession(), aim = [-45, -15, 15, 45]
  let done = 0, t = 0
  for (; t < 110 && done < 4; t += 1 / 120) {
    race.step(drivers.map((d, slot) => {
      const { car } = d, speed = Math.hypot(car.vx, car.vy), p = course.pose(d.sample + (60 + speed * .15) / 21.8), sharp = Math.abs(turned(course.pose(d.sample + (120 + speed * .45) / 21.8).heading - car.heading))
      const most = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 370 : 425 - slot * 10
      return { slot, controls: { ...idle, steering: limit(turned(Math.atan2(p.y + Math.cos(p.heading) * aim[slot] - car.y, p.x - Math.sin(p.heading) * aim[slot] - car.x) - car.heading) * 2.6), gas: speed < most, brake: speed > most + 60 } }
    }), true, true)
    done = drivers.filter(d => d.laps > 0).length
  }
  assert.equal(done, 4, `after ${t.toFixed(0)} s: ${drivers.map(d => d.laps + ' ' + where(d.car)).join('; ')}`)
})

test('the cream is slippery, and there is room to steer round each smear', () => {
  const { world, course } = nurserySession(), smears = nursery.shapes.filter(s => s.n === 'oil').map(s => s.p)
  assert.equal(smears.length, 2)
  for (const ring of smears) {
    const xs = ring.map(p => p[0]), at = (Math.min(...xs) + Math.max(...xs)) / 2
    const { sample } = course.locate(at, plan(0, .56)[1], ring[0][2]), p = course.pose(sample), half = nursery.edges[Math.floor(sample)]
    let run = 0, best = 0
    for (let off = -half; off <= half; off++) { run = world.support(p.x - Math.sin(p.heading) * off, p.y + Math.cos(p.heading) * off, p.z + 3)?.kind === 'oil' ? 0 : run + 1; best = Math.max(best, run) }
    assert.ok(best > 40, 'only ' + best + ' units free')
  }
  /** How far a hard turn takes a car off its line. */
  const turn = (x, y) => {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, ...plan(x, y), 0, .8 * metre), { vx: 300 })
    for (let i = 0; i < 30; i++) session.tick({ ...idle, right: true })
    return Math.abs(Math.atan2(car.vy, car.vx))
  }
  assert.ok(turn(1.02, .61) < turn(1.02, .44) * .75, `cream ${turn(1.02, .61).toFixed(2)}, mat ${turn(1.02, .44).toFixed(2)}`)
})

// The cushion lies against the back rail, so a car comes at it from the other side.
for (const [name, nappy, way] of [['a rolled nappy', spec.nappies[1], 1], ['the rabbit', spec.cuddly[0], 1], ['the star cushion', spec.cuddly[1], -1]]) test(name + ' stops a car softly and lets it go again', () => {
  const session = nurserySession(), { car } = session.state
  session.recoverNear(near(nappy.x / metre + 4.1, nappy.y / metre + 3.15, nappy.z / metre))
  Object.assign(car, garageCar(session.world, nappy.x, nappy.y - 70 * way, way * Math.PI / 2, nappy.z), { vy: 300 * way })
  let hardest = 0, back = 0
  for (let i = 0; i < 120; i++) { const was = car.vy; session.tick(idle); hardest = Math.max(hardest, Math.abs(car.vy - was)); back = Math.min(back, car.vy * way) }
  assert.notEqual(car.phase, 'crashed')
  assert.ok(hardest < 60, 'no single jolt: ' + hardest.toFixed(0))
  assert.ok(back > -160, 'not flung back: ' + back.toFixed(0))
  assert.ok(Math.hypot(car.x - nappy.x, car.y - nappy.y) > nappy.radius * .8, 'not left inside it')
})

test('studs rattle a car and cost it a little speed, no more', () => {
  const run = studs => {
    const hazards = nurseryHazards({ ...spec, studs: studs ? spec.studs : [] }), car = garageCar(nurserySession().world, ...plan(2.5, 2.55), Math.PI, .14 * metre)
    car.vx = -400
    let wobble = 0
    for (let i = 0; i < 60; i++) { const was = car.heading; hazards.step([car]); car.x += car.vx / 120; wobble += Math.abs(car.heading - was) }
    return { speed: -car.vx, wobble, turned: Math.abs(car.heading - Math.PI) }
  }
  const rough = run(true), plain = run(false)
  assert.equal(plain.wobble, 0)
  assert.ok(rough.wobble > .02 && rough.turned < .15, JSON.stringify(rough))
  assert.ok(rough.speed < 390 && rough.speed > 320)
})
