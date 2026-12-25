import assert from 'node:assert/strict'
import test from 'node:test'
import { boxOverlap, carBody } from '../src/garage/garage-physics.ts'
import { burnerAt, hazardFree, hoodAt, iceAt, kettleAt, kitchenCycle, pinAt, soapAt, soapStays, susanAt, susanTurn, toastAt, wetAt } from '../src/kitchen/hazards.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545, spec = kitchen.hazards
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const plan = (x, y) => [(x - 4.1) * metre, (y - 2.5) * metre]
const { points } = kitchen.track, n = points.length
const times = Array.from({ length: kitchenCycle * 20 }, (_, i) => i / 20)

/** A session with a car on the road next to this spot, `off` units to one side of the middle, with the clock at `time`. */
function at(x, y, z, { time = 0, off = 0, speed = 0, calm = false } = {}) {
  const session = kitchenSession(calm), { state, course } = session, { sample } = course.locate(...plan(x, y), z * metre), p = course.pose(sample)
  session.startAt((sample - course.finishSample + n) % n / n)
  session.hazards.clock.time = time
  Object.assign(state.car, { x: p.x - Math.sin(p.heading) * off, y: p.y + Math.cos(p.heading) * off, vx: speed * Math.cos(p.heading), vy: speed * Math.sin(p.heading) })
  return { session, state, course, car: state.car, clock: session.hazards.clock, sample }
}
/** Drives along the road, `off` to one side, for some seconds or until `done`. */
function follow({ session, state, course, car }, { seconds = 5, off = 0, top = 435, done = () => false } = {}) {
  let time = 0, crashes = 0, was = car.phase
  for (; time < seconds && !done(car); time += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy), ahead = state.sample + (70 + speed * .16) / 21.8, p = course.pose(ahead)
    const most = kitchen.edges[Math.floor(ahead) % n] - 16, side = Math.max(-most, Math.min(most, off))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading)), fast = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : top)
    session.tick({ ...idle, steering: limit(turn * 2.6), gas: speed < fast, brake: speed > fast + 60 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes++
    was = car.phase
  }
  return { time, crashes }
}

test('the middle of the road is safe at every point of the hazards’ cycle: whole laps without a crash', () => {
  for (let time = 0; time < kitchenCycle; time += 2) {
    const session = kitchenSession(), { state } = session
    session.hazards.clock.time = time
    const run = follow({ session, state, course: session.course, car: state.car }, { seconds: 110, done: () => state.laps > 0 })
    assert.equal(state.laps, 1, `from ${time}: ${state.missed}`)
    assert.equal(run.crashes + session.skipped.count, 0, 'from ' + time)
    assert.ok(state.last < 95, `from ${time}: ${state.last}`)
  }
})

test('everything repeats with the cycle, and nothing starts without a second’s warning', () => {
  for (const at of [t => burnerAt(1, t).flame, hoodAt, t => kettleAt(t).jet, t => kettleAt(t).angle, t => susanAt(t).spin, susanTurn, t => pinAt(spec.pin, t).x, t => toastAt(t).glow, t => iceAt(t).size])
    for (const t of [0, 1.3, 7.7]) assert.ok(Math.abs(at(t) - at(t + kitchenCycle)) < 1e-6)
  const warned = (danger, warning, least, name) => {
    let run = 0, starts = 0
    for (const t of [...times, ...times.map(t => t + kitchenCycle)]) {
      if (danger(t)) { if (run) { starts++; assert.ok(run / 20 >= least, `${name}: ${run / 20} s at ${t}`) } run = 0 } else run = warning(t) ? run + 1 : 0
    }
    assert.ok(starts > 1, name)
  }
  for (const i of [0, 1, 2]) warned(t => burnerAt(i, t).flame > 0, t => burnerAt(i, t).glow > 0, 1.1, 'burner ' + i)
  warned(t => kettleAt(t).jet > 0, t => kettleAt(t).rumble > 0, 1.1, 'kettle')
  warned(t => susanAt(t).spin !== 0, t => susanAt(t).warning, 1, 'turntable')
  warned(t => iceAt(t).out, t => iceAt(t).shaking, 1, 'ice')
})

test('the burners light one after the other, and always leave a lane wider than a car', () => {
  for (const t of times) assert.ok([0, 1, 2].filter(i => burnerAt(i, t).flame > 0).length < 2, 'one at a time')
  const lit = i => times.find(t => burnerAt(i, t).flame > .5 && burnerAt(i, t - .05).flame <= .5)
  assert.deepEqual([1, 2].map(i => Math.round((lit(i) - lit(i - 1) + 6) % 6)), [2, 2], 'the way the cars drive')
  const { course } = kitchenSession()
  for (const b of spec.burners) for (let i = 0; i < n; i++) {
    const p = course.pose(i)
    if (Math.hypot(p.x - b.x, p.y - b.y) > 260 || Math.abs(p.z - b.z) > 5) continue
    let clear = 0, best = 0
    for (let off = -kitchen.edges[i]; off <= kitchen.edges[i]; off += 2) {
      clear = Math.hypot(p.x - Math.sin(p.heading) * off - b.x, p.y + Math.cos(p.heading) * off - b.y) > b.reach + 13 ? clear + 2 : 0
      best = Math.max(best, clear)
    }
    assert.ok(best > 40, `${best} units past ${b.x} at ${i}`)
  }
})

test('a car in the flames crashes, is back within three seconds, no further on, and is not burnt again there', () => {
  for (const [i, b] of spec.burners.entries()) {
    const lit = times.find(t => burnerAt(i, t).flame > .9), { session, state, car, sample } = at(b.x / metre + 4.1, .35, .9, { time: lit })
    Object.assign(car, { x: b.x, y: b.y + Math.sign(points[Math.floor(sample)][1] - b.y) * (b.reach - 6), vx: 0, vy: 0 })
    session.tick(idle)
    assert.equal(car.phase, 'crashed', 'burner ' + i)
    let time = 0
    for (; time < 4 && car.phase !== 'surface'; time += 1 / 120) session.tick(idle)
    assert.ok(time < 3, time + ' s')
    assert.ok(turned((state.sample - sample) * 2 * Math.PI / n) < .06)
    for (let k = 0; k < kitchenCycle * 120; k++) { session.tick(idle); assert.notEqual(car.phase, 'crashed', 'burnt again') }
  }
})

test('a car left standing anywhere on the road never crashes, and can still drive off after a whole cycle', () => {
  for (let i = 0; i < n; i += 9) {
    const session = kitchenSession(), { state, course } = session, { car } = state
    if (!session.recoverNear(i)) continue
    // Out of reach of everything nothing can happen to it: a few such places will do.
    if (hazardFree(spec, car) && i % 81) continue
    const from = state.sample
    for (let k = 0; k < kitchenCycle * 120; k += 1) session.tick(idle)
    assert.notEqual(car.phase, 'crashed', 'standing at ' + i)
    follow({ session, state, course, car }, { seconds: 6 })
    assert.ok((state.sample - from + n) % n > 8 && (state.sample - from + n) % n < n / 2, `from ${i}: ${from} to ${state.sample}`)
  }
})

test('the extractor fan lifts cars into a long float, keeps their speed, and sets them down on the road before the corner', () => {
  const jump = (time, speed, off = 0) => {
    const run = at(6.42, .35, .9, { time, speed, off }), { car } = run
    let flew = 0, before = 0, high = 0
    follow(run, { seconds: 3, done: () => {
      if (car.phase === 'jump') { if (!flew++) before = car.vx; high = Math.max(high, car.z - .9 * metre) }
      return flew && car.phase !== 'jump'
    } })
    assert.ok(car.phase === 'landed' && Math.abs(car.z - .9 * metre) < 4 && car.x < plan(7.8, 0)[0], `landed well from ${speed} at ${time}`)
    assert.ok(car.vx > before * .99, `${before.toFixed(0)} forward going in, ${car.vx.toFixed(0)} coming out`)
    return { air: flew / 120, high }
  }
  const calm = jump(0, 430)
  for (const speed of [300, 430, 560]) for (const off of [-90, 0, 90]) {
    const float = jump(4.5, speed, off)
    assert.ok(float.air > 2.4 * calm.air && float.air < 1.8, `${float.air.toFixed(2)} s, and ${calm.air.toFixed(2)} without`)
    assert.ok(float.high < 200, 'never up into the hood')
  }
})

test('the fan leaves a car alone that is not driving through, and lifts one only once', () => {
  const { session, car } = at(6.6, .35, .9, { time: 4 })
  for (let k = 0; k < 240; k++) { session.tick(idle); assert.notEqual(car.phase, 'jump') }
  const run = at(6.42, .35, .9, { time: 3.7, speed: 250 })
  let was = run.car.phase, flights = 0
  follow(run, { seconds: 4, done: () => { if (run.car.phase === 'jump' && was !== 'jump') flights++; was = run.car.phase; return false } })
  assert.equal(flights, 1)
})

test('cars that reach the fan crooked, slow or as it winds up and down still come through', () => {
  for (const time of [2.8, 4.5, 6.4, 7.2]) for (const speed of [130, 300, 580]) for (const angle of [-.3, 0, .3]) for (const off of [-90, 90]) {
    const run = at(6.42, .35, .9, { time, speed, off }), { car } = run
    Object.assign(car, { heading: angle, vx: speed * Math.cos(angle), vy: speed * Math.sin(angle) })
    assert.equal(follow(run, { seconds: 3 }).crashes, 0, `${speed} units/s, ${angle} rad, at ${time} s`)
  }
})

test('the washing-up bottle squirts when it is driven over, is slippery for a while, and dries', () => {
  const run = at(7.85, 2.15, .9, { off: -48, speed: 250 }), { session, clock, car } = run, { puddle } = spec.bottle
  assert.equal(soapAt(clock.squirted), 0)
  follow(run, { seconds: 1.5, off: -48, top: 260, done: () => clock.squirted < 1 })
  assert.ok(clock.squirted < 1, 'it went off')
  for (let k = 0; k < 120; k++) session.tick(idle)
  assert.ok(wetAt(spec, clock, puddle) < .4)
  assert.equal(wetAt(spec, clock, { ...puddle, x: puddle.x - puddle.rx - 20 }), 1, 'dry beside it')
  /** How far round a car gets in half a second of full lock. */
  const steers = soapy => {
    const { session, car, clock } = at(7.85, 2.5, .9, { speed: 330 })
    Object.assign(car, { x: puddle.x })
    if (soapy) clock.squirted = 1
    for (let k = 0; k < 40; k++) session.tick({ ...idle, gas: true, right: true })
    return Math.atan2(car.vx, car.vy)
  }
  assert.ok(Math.abs(steers(true)) < Math.abs(steers(false)) * .7, `${steers(true)} and ${steers(false)}`)
  assert.equal(soapAt(soapStays + 1.3), 0)
  assert.ok(car.phase !== 'crashed')
})

test('ice cubes spill over the road, slide when hit, melt into puddles, and are gone', () => {
  const session = kitchenSession(), { props, hazards: { clock }, state } = session, cubes = props.filter(p => p.name.startsWith('Ice.')), { course } = session
  const road = c => { const spot = course.locate(c.x, c.y, 0); return Math.abs(spot.lateral) < kitchen.edges[Math.floor(spot.sample)] + 15 }
  const wait = time => { while (clock.time < time) session.tick(idle) }
  assert.ok(cubes.length === 5 && cubes.every(c => c.z0 < -100))
  wait(5)
  assert.ok(cubes.every(c => Math.abs(c.z0) < 1 && road(c)), 'they lie on the road')
  const [cube] = cubes, from = [cube.x, cube.y]
  Object.assign(state.car, { x: cube.x + 45, y: cube.y, z: 0, heading: Math.PI, vx: -300, vy: 0, phase: 'surface' })
  for (let k = 0; k < 50; k++) session.tick(idle)
  assert.ok(Math.hypot(cube.x - from[0], cube.y - from[1]) > 40, 'it slides')
  wait(10.4)
  assert.ok(cubes.every(c => c.z0 < -100) && clock.wet.length >= 4)
  assert.ok(clock.wet.every(([x, y]) => wetAt(spec, clock, { x, y, z: 0 }) < 1))
  wait(13)
  assert.ok(clock.wet.every(([x, y]) => wetAt(spec, clock, { x, y, z: 0 }) === 1), 'dry again')
})

test('the turntable helps cars on one side and holds back those on the other, turn and turn about, and throws nobody off the road', () => {
  const { susan } = spec
  const across = (time, off) => {
    const run = at(3.95, 1.2, 0, { time, off, speed: 330 })
    const { time: took, crashes } = follow(run, { seconds: 4, off, top: 330, done: car => car.x > susan.x + susan.radius + 20 })
    assert.ok(!crashes && took < 4)
    return took
  }
  // Heading along +x. It spins from 1.7 s, and the other way from 7.7 s.
  const [oneSide, otherSide] = [across(2.2, -60), across(2.2, 60)], [thenOne, thenOther] = [across(8.2, -60), across(8.2, 60)], still = across(0, -60)
  assert.ok(oneSide < still - .05 && otherSide > still + .05, `${oneSide.toFixed(2)}, ${still.toFixed(2)}, ${otherSide.toFixed(2)}`)
  assert.ok(thenOne > still + .05 && thenOther < still - .05, `${thenOne.toFixed(2)}, ${still.toFixed(2)}, ${thenOther.toFixed(2)}`)
  // Drawn as far round as it has carried a car.
  let turned = 0
  for (let t = 0; t < 5.8; t += 1 / 1200) turned += susanAt(t).spin / 1200
  assert.ok(Math.abs(turned - susanTurn(5.8)) < .01 && Math.abs(susanTurn(11.9)) < .01)
  const { session, car } = at(4.3, 1.2, 0, { off: 70 }), { world } = session
  for (let k = 0; k < 24 * 120; k++) {
    session.tick(idle)
    assert.ok(car.phase === 'surface' && !world.solidsNear(car.x, car.y).some(s => (boxOverlap(carBody(car), s)?.depth ?? 0) > 6))
  }
})

test('the rolling pin moves a car out of its way, and leaves room to pass', () => {
  const { pin } = spec, { world } = kitchenSession()
  assert.ok(2.45 * metre - 2.5 * metre - (pin.y + pin.half) > 90)
  for (let time = 0; time < 8; time += 1) {
    const { session, car, clock } = at(2.8, 2.28, .74, { time })
    car.y = pin.y + pin.half - 14
    for (let k = 0; k < 8 * 120; k++) {
      session.tick(idle)
      assert.notEqual(car.phase, 'crashed')
      const body = carBody(car), hit = boxOverlap(body, { x: pinAt(pin, clock.time).x, y: pin.y, z0: pin.z, z1: pin.z + 2 * pin.radius, halfX: pin.radius, halfY: pin.half, cos: 1, sin: 0 })
      assert.ok(!hit || hit.depth < 5, 'never inside it')
      assert.ok(!world.solidsNear(car.x, car.y).some(s => (boxOverlap(body, s)?.depth ?? 0) > 6), 'nor squeezed into anything')
    }
  }
})

test('the kettle’s steam swings round: it shoves a fast car aside first, and blows one along later', () => {
  const blowing = 1 + 1.6, along = 1 + 3.1
  assert.ok(kettleAt(blowing).jet === 1 && Math.abs(kettleAt(blowing).angle) < .1 && kettleAt(along).jet === 1 && kettleAt(along).angle < -1.2)
  const drive = (speed, time, { y = 2.84, off = 0 } = {}) => {
    const { car, session } = at(.3, y, .9, { time, speed, off }), { x } = car
    for (let k = 0; k < 24; k++) session.tick(speed ? { ...idle, gas: true } : idle)
    assert.notEqual(car.phase, 'crashed')
    return { aside: car.x - x, speed: Math.hypot(car.vx, car.vy) }
  }
  assert.ok(drive(300, blowing).aside > 8, 'shoved ' + drive(300, blowing).aside)
  assert.ok(drive(300, blowing).aside > drive(0, blowing).aside + 3)
  assert.ok(Math.abs(drive(300, 0).aside) < 3, 'nothing while it is quiet')
  // The road runs down the plan there, so the wall is on a car’s right, where the jet ends.
  const wall = { y: 2.66, off: -40 }, blown = drive(330, along, wall).speed, alone = drive(330, 0, wall).speed
  assert.ok(blown > alone + 60 && blown < 640, `${alone.toFixed(0)} and ${blown.toFixed(0)}`)
})

test('honey slows a car and never holds it; the biscuits over it do not', () => {
  const across = y => {
    const { session, car } = at(2.2, 2.75, .74, { time: 0 })
    Object.assign(car, { x: plan(2.1, 0)[0], y: plan(0, y)[1], heading: 0, vx: 350, vy: 0 })
    let time = 0
    for (; time < 5 && car.x < plan(2.98, 0)[0]; time += 1 / 120) session.tick({ ...idle, gas: true })
    return time
  }
  const bridge = across(2.67), honey = across(2.83)
  assert.ok(honey > bridge * 1.25 && honey < 4, `${bridge.toFixed(2)} and ${honey.toFixed(2)} s`)
  const stuck = at(2.55, 2.83, .74)
  Object.assign(stuck.car, { x: plan(2.55, 0)[0], y: plan(0, 2.84)[1], heading: 0 })
  for (let k = 0; k < 360; k++) stuck.session.tick({ ...idle, gas: true })
  assert.ok(stuck.car.x > plan(2.8, 0)[0], 'pulls away from a stop')
})

test('loose things that were knocked about go back once nobody is near, and not before', () => {
  const session = kitchenSession(), { props, state: { car } } = session, pea = props.find(p => p.name === 'Pea.0'), home = [pea.x, pea.y]
  Object.assign(pea, { x: pea.x + 60, vx: 40 })
  Object.assign(car, { x: home[0], y: home[1] + 60, z: 0, phase: 'surface' })
  for (let k = 0; k < 600; k++) session.tick(idle)
  assert.ok(Math.hypot(pea.x - home[0], pea.y - home[1]) > 30, 'left alone beside a car')
  session.startAt(0)
  for (let k = 0; k < 420; k++) session.tick(idle)
  assert.ok(Math.hypot(pea.x - home[0], pea.y - home[1]) < 1)
})

test('the start is clear of everything, and no more than a third of the lap is slippery', () => {
  const { start } = kitchen.track, { world } = kitchenSession()
  for (const back of [-120, 0, 60, 120]) for (const side of [-45, 45]) assert.ok(hazardFree(spec, { x: start.x - back, y: start.y + side, z: start.z }))
  assert.ok(!hazardFree(spec, spec.toaster) && !hazardFree(spec, spec.burners[0]))
  const slick = points.filter(([x, y, z]) => (world.support(x, y, z + 3)?.grip ?? 1) < 1).length, wet = (2 * spec.bottle.puddle.ry + 10 * spec.ice.wet) / 21.8
  assert.ok((slick + wet) / n < 1 / 3, `${((slick + wet) / n * 100).toFixed(0)}% of the lap`)
  assert.ok(slick > 60, 'the shelves are frosty')
})
