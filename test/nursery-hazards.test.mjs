// Every hazard in the Nursery: it warns, it does something, there is a way past, and nobody is trapped by it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { trackRace } from '../server/garage-race.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { ballPit, inPocket } from '../src/nursery/balls.ts'
import { awakeFor, bubblesAt, handAt, horseAt, inBalls, mobileAt, monitorLights, noiseOf, nurseryCycle, nurseryHazards, onRails, rockersLow, trainAt } from '../src/nursery/hazards.ts'
import { nursery, nurserySession } from '../src/nursery/nursery-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545, { points } = nursery.track, n = points.length, spec = nursery.hazards
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const plan = (x, y) => [(x - 4.1) * metre, (y - 3.15) * metre], where = p => `(${(p.x / metre + 4.1).toFixed(2)}, ${(p.y / metre + 3.15).toFixed(2)}, ${(p.z / metre).toFixed(2)})`
const times = (every, count = 24) => Array.from({ length: count }, (_, i) => i * every / count)
const near = (x, y, z) => { const { course } = nurserySession(); return course.locate(...plan(x, y), z * metre).sample }

/** Drives from one spot on the road to another, `off` units to the right of its middle, starting at `time` on the clock. With `swing` it
 *  goes out to there and comes back in for the end, as it must where the way out is narrower. */
function pass([from, to], { off: wide = 0, time = 0, top = 400, seconds = 14, swing = false, awake = 0, boost = false } = {}) {
  const session = nurserySession(), { state, course } = session, { car } = state
  session.recoverNear(from)
  session.startAt(((from - course.finishSample + n) % n) / n)
  const offAt = sample => swing ? wide * Math.max(0, Math.sin(Math.PI * Math.max(0, Math.min(1, ((sample - from + n) % n) / ((to - from + n) % n))))) : wide, off = offAt(from)
  const h = car.heading
  Object.assign(car, { x: car.x - Math.sin(h) * off, y: car.y + Math.cos(h) * off, vx: Math.cos(h) * top * .8, vy: Math.sin(h) * top * .8 })
  Object.assign(session.hazards.clock, { time, awake })
  let t = 0, crashed = 0, jolts = 0, slowest = Infinity, carried = 0
  for (; t < seconds && (to - state.sample + n) % n < n / 2; t += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy), p = course.pose(state.sample + (55 + speed * .14) / 21.8)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .4) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.2 ? 260 : sharp > .7 ? 330 : top)
    const aside = offAt(state.sample + (55 + speed * .14) / 21.8), x = p.x - Math.sin(p.heading) * aside, y = p.y + Math.cos(p.heading) * aside, was = { vx: car.vx, vy: car.vy, phase: car.phase }
    session.tick({ ...idle, steering: limit(turned(Math.atan2(y - car.y, x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50, boost })
    if (session.hazards.carried(car)) carried += 1 / 120
    if (car.phase === 'crashed' && was.phase !== 'crashed') crashed++
    if (car.phase !== 'crashed' && Math.hypot(car.vx - was.vx, car.vy - was.vy) > 60) jolts++
    slowest = Math.min(slowest, speed)
  }
  return { t, through: t < seconds, crashed, jolts, slowest, carried, woke: session.hazards.clock.awake > awake, noise: session.hazards.clock.noise, hit: crashed + jolts > 0 }
}
const stretches = { monitor: [near(4.0, 5.9, 0), near(6.0, 5.9, 0)], pit: [near(7.4, 5.0, 0), near(6.5, 3.1, 0)], horse: [near(5.6, .72, 0), near(4.4, .72, 0)], bubbles: [near(2.3, 2.55, .14), near(2.3, 3.3, .14)],
  table: [near(.7, .56, .8), near(2.7, .56, .46)], baby: [near(3.2, .59, .46), near(3.6, 2.2, .1)], train: [near(4.5, 3.6, 0), near(3.4, 4.92, 0)] }

test('everything that moves repeats exactly with the clock', () => {
  for (const t of times(nurseryCycle, 50).map(s => s + .0037)) for (const [name, at] of Object.entries({ horseAt, hand: s => handAt(spec.baby, s), bubbles: s => bubblesAt(spec.bubbles, s), mobile: s => mobileAt(spec.mobile, s), train: s => trainAt(spec.train, s) })) {
    const a = JSON.stringify(at(t), (_, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 + 0 : v), b = JSON.stringify(at(t + nurseryCycle), (_, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 + 0 : v)
    if (['mobile', 'train', 'bubbles'].includes(name)) { const [p, q] = [at(t), at(t + nurseryCycle)].map(v => v.cars ?? v); p.forEach((c, i) => assert.ok(Math.hypot(c.x - q[i].x, c.y - q[i].y) < .01, name)) } else assert.equal(a, b, name)
  }
})

test('each one warns before it does anything', () => {
  /** Seconds from the first sign to the act. */
  const notice = (every, sign, act) => { const step = 1 / 120; let worst = Infinity
    for (let t = 0; t < every * 2; t += step) if (act(t) && !act(t - step + every)) { let back = 0; while (sign(t - back + every * 2) || act(t - back + every * 2)) { back += step; if (back > every) break } worst = Math.min(worst, back) }
    return worst }
  assert.ok(notice(4, t => handAt(spec.baby, t).warning, t => handAt(spec.baby, t).grabbing) > 1.5)
  assert.ok(notice(8, t => trainAt(spec.train, t).warning, t => onRails(spec.train, trainAt(spec.train, t).cars[0])) > 1.2)
  assert.ok(notice(2.4, t => horseAt(t).falling, rockersLow) > .5)
})

const pitRoad = course => { const [from, to] = stretches.pit.map(Math.round); return Array.from({ length: (to - from + n) % n }, (_, i) => course.pose((from + i) % n)) }

test('no line through the pit is clear of balls: every one has to push through, and none is stopped', () => {
  const { course } = nurserySession(), clear = 3.15                  // s it takes from end to end without a ball in the way
  for (const off of [-120, -60, 0, 60, 120]) {
    const p = pass(stretches.pit, { off, swing: true })
    assert.ok(p.through && !p.crashed && p.slowest > 40, `${off}: slowest ${p.slowest.toFixed(0)}`)
    assert.ok(p.t > clear * 1.2 && p.t < clear * 2.6, `${off}: ${p.t.toFixed(2)} s`)
  }
  const plain = pass(stretches.pit), boosted = pass(stretches.pit, { boost: true, top: 600 })
  console.log('  pit: ' + plain.t.toFixed(2) + ' s, on boost ' + boosted.t.toFixed(2) + ' s')
  assert.ok(boosted.through && boosted.t < plain.t - .5, 'boost ploughs through')
  // There are pockets to breathe in on the road, and no way from one side to the other that stays in them.
  for (let off = -140; off <= 140; off += 20) {
    const deep = pitRoad(course).filter(p => Math.hypot(p.x - spec.pit.x, p.y - spec.pit.y) < spec.pit.radius).map(p => inBalls(spec.pit, { x: p.x - Math.sin(p.heading) * off, y: p.y + Math.cos(p.heading) * off, z: 0 })), share = deep.reduce((a, b) => a + b, 0) / deep.length
    assert.ok(share > .35, `${off}: ${(share * 100).toFixed(0)}% balls`)
    if (!off) assert.ok(share < .75 && Math.min(...deep.slice(4, -4)) === 0, `the middle: ${(share * 100).toFixed(0)}% balls`)
  }
  for (const turn of [0, 1.5, 3, 4.5]) {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, ...plan(6.6, 3.55), turn, 0))
    assert.ok(inBalls(spec.pit, car) > .9)
    const from = { ...car }
    for (let i = 0; i < 100; i++) session.tick({ ...idle, gas: true })
    assert.ok(Math.hypot(car.x - from.x, car.y - from.y) > 40, 'pulls away')
  }
})

test('the balls lie in drifts over the road, part for a car, stay in the pit and close in again behind it', () => {
  const balls = ballPit(spec.pit), { course } = nurserySession(), r = spec.pit.ball
  const road = []
  for (const p of pitRoad(course)) { if (Math.hypot(p.x - spec.pit.x, p.y - spec.pit.y) < spec.pit.radius - 40 && inPocket(spec.pit, p.x, p.y) < -r) road.push(p) }
  const empty = () => spec.pit.pockets.every(([px, py, pr]) => Array.from(balls.x).filter((x, i) => Math.hypot(x - px, balls.y[i] - py) < pr - 25).length < 3)
  assert.ok(balls.count < 460 && empty(), balls.count + ' balls, pockets clear')
  /** The barest spot on the road where a drift lies: how far it is from the nearest ball. */
  const barest = () => Math.max(...road.map(p => Math.min(...Array.from(balls.x, (x, i) => Math.hypot(x - p.x, balls.y[i] - p.y)))))
  assert.ok(road.length > 12 && barest() < 1.7 * r, 'covered ' + barest().toFixed(0))
  for (const p of road) for (let k = 0; k < 7; k++) balls.step([{ ...p, vx: 200 * Math.cos(p.heading), vy: 200 * Math.sin(p.heading) }])
  const { x, y } = road.at(-3)
  assert.ok(Array.from(balls.x).every((bx, i) => Math.hypot(bx - x, balls.y[i] - y) > r * .9), 'parted')
  let steps = 0
  while (balls.awake && steps < 60 * 25) { balls.step([]); steps++ }
  assert.ok(steps < 60 * 20, 'at rest after ' + (steps / 60).toFixed(0) + ' s')
  for (let i = 0; i < balls.count; i++) assert.ok(Math.hypot(balls.x[i] - spec.pit.x, balls.y[i] - spec.pit.y) <= spec.pit.radius)
  assert.ok(barest() < 2 * r, 'covered again ' + barest().toFixed(0))
  assert.ok(empty(), 'the pockets are pockets again')
})

test('the monitor hears a boost or a drift, and a car that only drives past never wakes the baby', () => {
  const past = more => times(4, 6).map(time => pass(stretches.monitor, { time, top: 435, ...more }))
  assert.ok(past({}).every(p => !p.woke && !p.hit), 'on the pedal alone')
  assert.ok(past({ boost: true, top: 700 }).every(p => p.woke), 'with boost all the way')
  // It climbs light by light, and falls again once it is quiet.
  const hazards = nurseryHazards(spec), car = garageCar(nurserySession().world, ...plan(4.95, 5.9), 0, 0), seen = []
  Object.assign(car, { vx: 0, charge: 1 })
  let woke = 0
  for (let i = 0; i < 240 && !hazards.clock.awake; i++) { car.charge -= .002; hazards.step([car]); woke = i / 120; const lights = hazards.clock.awake ? 5 : monitorLights(hazards.clock); if (seen.at(-1) !== lights) seen.push(lights) }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 5])
  assert.ok(woke > .6 && woke < 1, 'woken after ' + woke.toFixed(2) + ' s')
  hazards.clock.noise = .8
  hazards.clock.awake = 0
  for (let i = 0; i < 240; i++) hazards.step([car])
  assert.equal(monitorLights(hazards.clock), 0)
  assert.ok(noiseOf(spec.monitor, { ...car, slide: .9 }, false) > 1 && !noiseOf(spec.monitor, { ...car, x: car.x + spec.monitor.reach * 1.1, slide: .9 }, true))
})

test('the baby stays awake for long enough to meet whoever woke it, and then sleeps again', () => {
  const way = ((stretches.baby[0] - stretches.monitor[1] + n) % n) * 42.6 * metre / n
  assert.ok(way / 435 < awakeFor && way / 330 > 20, 'a fast car is there after ' + (way / 435).toFixed(0) + ' s')
  const hazards = nurseryHazards(spec)
  hazards.clock.awake = awakeFor
  for (let i = 0; i < awakeFor * 120 + 5; i++) hazards.step([])
  assert.equal(hazards.clock.awake, 0)
})

test('the rockers hit a car under them, and the far side of the lane is always free', () => {
  const inWay = times(2.4).filter(time => pass(stretches.horse, { off: -40, time }).hit).length
  assert.ok(inWay > 3 && inWay < 20, inWay + ' of 24 on the near side')
  assert.equal(times(2.4).filter(time => pass(stretches.horse, { off: 62, time }).hit).length, 0)
})

test('asleep, the baby leaves everyone alone; awake, it takes cars on its own side of the slide only', () => {
  assert.deepEqual(times(4).map(time => pass(stretches.baby, { off: 46, time }).carried).filter(Boolean), [])
  const near = times(4).filter(time => pass(stretches.baby, { off: 46, time, awake: 30 }).carried).length
  assert.ok(near > 4 && near < 14, near + ' of 24 on its side')
  assert.equal(times(4).filter(time => pass(stretches.baby, { off: -45, time, awake: 30 }).hit).length, 0)
})

test('a car the baby picks up is set down on the slide a second or so later, rolling, and not taken again', () => {
  const free = pass(stretches.baby, { off: 46 }).t
  for (const time of times(4)) {
    const { through, crashed, carried, t } = pass(stretches.baby, { off: 46, time, awake: 30 })
    assert.ok(through && !crashed && carried < 1.4, `at ${time.toFixed(1)}: carried ${carried.toFixed(2)} s`)
    if (carried) assert.ok(t - free > .9 && t - free < 3, 'costs ' + (t - free).toFixed(1) + ' s')
  }
  // It has one hand.
  const session = nurserySession(), { hazards, world } = session, cars = [0, 1].map(k => garageCar(world, spec.baby.grab.x, spec.baby.grab.y + k * 12, Math.PI / 2, spec.baby.grab.z))
  Object.assign(hazards.clock, { time: 1.9, awake: 30 })
  hazards.step(cars)
  assert.equal(cars.filter(c => hazards.carried(c)).length, 1)
})

test('a driver who recovers is let go of at once', () => {
  for (const [name, at, clock] of [['hand', spec.baby.grab, { time: 1.9, awake: 30 }], ['bubble', { ...bubblesAt(spec.bubbles, 2)[0], z: spec.bubbles.z }, { time: 2 }]]) {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, at.x, at.y, Math.PI / 2, at.z))
    Object.assign(session.hazards.clock, clock)
    for (let i = 0; i < 30; i++) session.tick(idle)
    assert.equal(session.hazards.carried(car)?.by, name)
    session.recoverNear(near(4, 5.9, 0))
    session.recover()
    const put = { x: car.x, y: car.y }
    for (let i = 0; i < 30; i++) session.tick(idle)
    assert.ok(!session.hazards.carried(car) && Math.hypot(car.x - put.x, car.y - put.y) < 5, name)
  }
})

test('bubbles leave room to weave past, and carry a car slowly along the road before they pop', () => {
  const lines = [-60, -30, 0, 30, 60], runs = times(6).map(time => lines.map(off => pass(stretches.bubbles, { off, time, top: 300 })))
  assert.ok(runs.every(r => r.some(p => !p.hit && !p.carried)), 'at any moment one line is free')
  const caught = runs.flat().filter(p => p.carried), clear = runs.flat().filter(p => !p.carried && !p.crashed)
  assert.ok(caught.length > 12 && caught.length < 80, caught.length + ' of 120 caught')
  assert.ok(caught.every(p => p.through && !p.crashed && p.carried < 3), 'and all let go')
  const mean = list => list.reduce((sum, p) => sum + p.t, 0) / list.length
  assert.ok(mean(caught) - mean(clear) > .4 && mean(caught) - mean(clear) < 2.5, `costs ${(mean(caught) - mean(clear)).toFixed(1)} s`)
  // One that has popped stays gone until the machine blows it again.
  const hazards = nurseryHazards(spec), { world } = nurserySession(), [b] = bubblesAt(spec.bubbles, 2), one = garageCar(world, b.x, b.y, 0, spec.bubbles.z), two = garageCar(world, b.x, b.y, 0, spec.bubbles.z)
  hazards.clock.time = 2
  hazards.step([one, two])
  assert.ok(hazards.carried(one) && !hazards.carried(two) && hazards.clock.popped[0])
  for (let i = 0; i < 120 * 4.2; i++) hazards.step([])
  assert.ok(!hazards.clock.popped[0])
})

test('the mobile hangs clear of every car, and the jump on to the mattress bounces without a crash', () => {
  assert.ok(spec.mobile.z - spec.mattress.z > 45)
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
    const session = nurserySession(), { state, course, world } = session, { car } = state
    session.hazards.clock.awake = 60
    const at = Math.floor((from + ((to - from + n) % n) * k / 6) % n)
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
    Object.assign(session.hazards.clock, { time, awake: 60 })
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
for (const [name, nappy, way] of [['a rolled nappy', spec.nappies[1], 1], ['the rabbit', spec.cuddly[0], 1], ['the star cushion', spec.cuddly[1], -1], ['the baby', spec.baby.body[1], 1]]) test(name + ' stops a car softly and lets it go again', () => {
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
