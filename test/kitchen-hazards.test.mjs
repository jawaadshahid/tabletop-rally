import assert from 'node:assert/strict'
import test from 'node:test'
import { boxOverlap, carBody, garageCar, stepGarageCar } from '../src/garage/garage-physics.ts'
import { burnerAt, carrotAt, hazardFree, hoodAt, iceAt, kettleAt, kitchenCycle, knifeAt, knifeEvery, toastAt, toasted, wetAt } from '../src/kitchen/hazards.ts'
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
  for (const at of [t => burnerAt(1, t).flame, hoodAt, t => kettleAt(t).jet, t => kettleAt(t).angle, t => carrotAt(t).cuts, t => toastAt(t).glow, t => iceAt(t).size])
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
  warned(t => knifeAt(t).falling, t => knifeAt(t).warning, 1, 'knife')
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
    assert.ok(toasted(spec, car))
    let time = 0
    for (; time < 4 && car.phase !== 'surface'; time += 1 / 120) session.tick(idle)
    assert.ok(time < 3, time + ' s')
    assert.ok(turned((state.sample - sample) * 2 * Math.PI / n) < .06)
    for (let k = 0; k < kitchenCycle * 120; k++) { session.tick(idle); assert.notEqual(car.phase, 'crashed', 'burnt again') }
  }
})

test('the flames toast a car where it stands: it is never turned over or thrown up, while the knife still throws one', () => {
  for (const speed of [0, 200, 420]) {
    const [, b] = spec.burners, lit = times.find(t => burnerAt(1, t).flame > .9), { session, car } = at(b.x / metre + 4.1, .35, .9, { time: lit, speed })
    Object.assign(car, { x: b.x, y: b.y + b.reach - 12 })
    const { x } = car
    for (let k = 0; k < 20 && car.phase !== 'crashed'; k++) session.tick(idle)
    let shown = 0
    for (; car.phase === 'crashed' && shown < 400; shown++) {
      assert.ok(toasted(spec, car), 'all the while')
      assert.ok(car.wreck.angle === 0 && Math.abs(car.z - b.z) < 3 && Math.abs(car.pitch) < .1)
      assert.ok(car.x - x < 130, 'it soon stops')
      session.tick(idle)
    }
    assert.ok(shown > 180 && shown < 300, `${shown / 120} s`)
    assert.ok(!toasted(spec, car))
  }
  const { session, car } = at(2.4, 3.24, .75, { time: 2.6 })
  Object.assign(car, { x: spec.knife.x, y: spec.knife.y })
  let most = 0
  for (let k = 0; k < 60; k++) { session.tick(idle); most = Math.max(most, Math.abs(car.wreck?.angle ?? 0)) }
  assert.ok(car.phase === 'crashed' && most > 1 && !toasted(spec, car), 'thrown over ' + most)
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

test('every ramp is solid: no car gets inside one, whatever it does at it and however hard the fan pulls', () => {
  const { world } = kitchenSession(), slopes = kitchen.track.surfaces.filter(s => s.kind === 'ramp').flatMap(s => Array.from({ length: s.tris.length / 9 }, (_, i) => s.tris.slice(i * 9, i * 9 + 9)))
  /** How far below a slope a car is, where 6 units is what one climbs by itself: a road that passes well beneath one does not count. */
  const inside = car => {
    const over = world.support(car.x, car.y, car.z, 40)
    return over?.kind === 'ramp' && car.phase !== 'crashed' ? over.height - car.z : 0
  }
  let tried = 0
  const send = (x, y, z, heading, speed, time, pedals, seconds) => {
    const { session, car, clock } = at(x / metre + 4.1, y / metre + 2.5, z / metre, { time })
    Object.assign(car, { x, y, z, heading, vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) })
    clock.time = time
    tried++
    for (let k = 0; k < seconds * 120; k++) {
      session.tick({ ...idle, ...pedals })
      assert.ok(inside(car) < 6, `${inside(car).toFixed(0)} units inside a ramp at ${(car.x / metre + 4.1).toFixed(2)}, ${(car.y / metre + 2.5).toFixed(2)}: ${speed} units/s at ${time.toFixed(1)}`)
    }
  }
  // Up the board under the fan, at every moment that it winds up and down.
  for (let time = 1.8; time < 8; time += .3) for (const speed of [130, 240, 430]) for (const off of [-.14, .14]) send(...plan(6.42, .35 + off), .9 * metre, 0, speed, time, { gas: speed > 200 }, 1.2)
  // At the sides and ends of every ramp, wherever there is something to drive on there.
  for (const t of slopes) for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) for (const part of [.15, .4, .65, .9]) {
    const x = t[a] + (t[b] - t[a]) * part, y = t[a + 1] + (t[b + 1] - t[a + 1]) * part, mx = (t[0] + t[3] + t[6]) / 3, my = (t[1] + t[4] + t[7]) / 3
    const long = Math.hypot(t[b] - t[a], t[b + 1] - t[a + 1]), side = Math.sign((x - mx) * (t[b + 1] - t[a + 1]) - (y - my) * (t[b] - t[a])), ox = side * (t[b + 1] - t[a + 1]) / long, oy = -side * (t[b] - t[a]) / long
    const px = x + ox * 34, py = y + oy * 34, z = t[a + 2] + (t[b + 2] - t[a + 2]) * part
    // The line between a ramp's two halves is no side; and nothing starts inside something else.
    if (world.support(x + ox * 2, y + oy * 2, z, 40)?.kind === 'ramp') continue
    const ground = world.support(px, py, z)
    if (!ground || z - ground.height > 60 || world.solids.some(c => boxOverlap(carBody({ x: px, y: py, z: ground.height, heading: Math.atan2(-oy, -ox) }), c))) continue
    for (const turn of [0, .6]) for (const back of [0, Math.PI]) send(px, py, ground.height, Math.atan2(my - y, mx - x) + turn + back, back ? -160 : 160, 0, back ? { brake: true } : { gas: true }, .8)
  }
  assert.ok(tried > 200, tried + ' tries')
})

test('a car that comes to rest anywhere round the board and the roasting tin drives out again without help', () => {
  for (const [x, y] of [[6.39, .35], [6.6, .35], [6.745, .35], [6.9, .35], [6.9, .2], [6.9, .5], [6.6, .64], [6.9, .65]]) for (let a = 0; a < 8; a++) {
    const run = at(x, .35, .9), { session, state, course, car } = run, [px, py] = plan(x, y)
    Object.assign(car, { x: px, y: py, heading: a * Math.PI / 4, vx: 0, vy: 0 })
    let time = 0, back = 0, still = 0, fell = false
    for (; time < 9 && car.x < plan(7.3, 0)[0]; time += 1 / 120) {
      // As anyone would: forwards, turning to the way on; and when that gets nowhere, back a little.
      const p = course.pose(state.sample + 6), turn = turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading)
      still = Math.hypot(car.vx, car.vy) < 14 ? still + 1 : 0
      if (still > 30 && !back) back = 75
      if (back) back--
      session.tick(back ? { ...idle, brake: true, steering: -limit(turn * 2) } : { ...idle, gas: true, steering: limit(turn * 2) })
      // One that faces the front of the worktop may drive off it, like anywhere: that is no trap.
      if (car.phase === 'crashed') fell = true
      if (fell) break
    }
    assert.ok(fell || time < 9 && !state.recoveries, `from ${x}, ${y}, facing ${a * 45}: ${(car.x / metre + 4.1).toFixed(2)}, ${(car.y / metre + 2.5).toFixed(2)}`)
  }
})

test('the washing-up bottle is solid and never moves, and a car that drives straight at it slides past', () => {
  const { bottle } = spec, inside = car => boxOverlap(carBody(car), { x: bottle.x, y: bottle.y, z0: bottle.z, z1: bottle.z + bottle.high, halfX: bottle.halfX, halfY: bottle.halfY, cos: 1, sin: 0 })?.depth ?? 0
  for (const side of [1, -1]) for (const along of [.35, -.75]) {
    const { session, car } = at(7.85, 2.5, .9)
    Object.assign(car, { x: bottle.x + side * (bottle.halfX + 40), y: bottle.y + along * bottle.halfY, heading: side > 0 ? Math.PI : 0, vx: -side * 220, vy: 0 })
    for (let k = 0; k < 170; k++) {
      session.tick({ ...idle, gas: k < 40, brake: k > 40 && k < 60 })
      assert.ok(inside(car) < 6 && Math.abs(car.z - bottle.z) < 2 && car.phase !== 'crashed', `${inside(car).toFixed(1)} units inside it, at ${car.z}`)
    }
    assert.ok(side * (car.x - bottle.x) > bottle.halfX, 'still on its own side')
  }
  for (const off of [-16, -8, -2, 0, 2, 8, 16]) {
    const run = at(7.85, 2.3, .9, { speed: 330, off }), { time, crashes } = follow(run, { seconds: 4, off, done: car => car.y > bottle.y + bottle.halfY + 40 })
    assert.ok(!crashes && time < 2.6, `${off} aside it took ${time.toFixed(2)} s`)
  }
})

test('the pool round the bottle is always there and makes a car slide, with dry worktop on both sides', () => {
  const { world } = kitchenSession(), { bottle } = spec, grip = (dx, dy) => world.support(bottle.x + dx, bottle.y + dy, bottle.z + 3)?.grip ?? 1
  for (const [dx, dy] of [[45, 0], [-45, 0], [0, -95], [0, 88]]) assert.ok(grip(dx, dy) < .3, `soapy at ${dx}, ${dy}`)
  for (const side of [-1, 1]) for (let off = 80; off < 80 + 45; off += 5) assert.equal(grip(side * off, 0), 1, 'a lane wider than a car')
  /** How far round a car gets in a sixth of a second of full lock. */
  const steers = dx => {
    const { session, car } = at(7.85, 2.5, .9, { speed: 330 })
    Object.assign(car, { x: bottle.x + dx, y: bottle.y - 80 })
    for (let k = 0; k < 20; k++) session.tick({ ...idle, gas: true, steering: Math.sign(dx) })
    return Math.abs(Math.atan2(car.vx, car.vy))
  }
  assert.ok(steers(46) < steers(100) * .7, `${steers(46)} and ${steers(100)}`)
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

test('the dropped egg is slippery, with a dry lane on both sides, and the eggs that did not break roll away when hit', () => {
  const [x, y] = plan(4.3, 1.2), { world, props } = kitchenSession(), grip = (dx, dy) => world.support(x + dx, y + dy, 3)?.grip ?? 1
  assert.ok(grip(0, 0) < .5)
  const { course } = kitchenSession(), { sample } = course.locate(x, y, 0), most = kitchen.edges[Math.floor(sample)]
  for (const side of [-1, 1]) for (let off = 78; off < most; off += 6) assert.equal(grip(0, side * off), 1, `dry ${off} to the side`)
  const { session, car } = at(4.0, 1.2, 0), egg = session.props.find(p => p.name === 'Egg.0'), from = egg.x
  assert.equal(props.filter(p => p.name.startsWith('Egg.')).length, 3)
  Object.assign(car, { x: egg.x - 60, y: egg.y, heading: 0, vx: 300, vy: 0 })
  for (let k = 0; k < 60; k++) session.tick({ ...idle, gas: true })
  assert.ok(egg.x > from + 20 && car.vx > 180, `the egg went ${(egg.x - from).toFixed(0)}, the car goes ${car.vx.toFixed(0)}`)
})

test('the knife cuts the carrot shorter with every chop, until a new one takes its place, and it stays solid', () => {
  const chops = Array.from({ length: 6 }, (_, i) => 2.8 + i * knifeEvery)
  chops.forEach((time, i) => {
    assert.deepEqual([carrotAt(time - .05).cuts, carrotAt(time + .05).cuts], [i, i + 1])
    assert.equal(carrotAt(time - .3).feed, 1, 'pushed on under the knife before it falls')
  })
  assert.deepEqual([carrotAt(.2).cuts, carrotAt(.2).here], [0, 1])
  assert.ok(6 * spec.carrot.slice < .6 * spec.carrot.long)
  const { session, car } = at(2.6, 3.24, .75, { time: 3 }), { carrot } = spec
  Object.assign(car, { x: carrot.x + 45, y: carrot.y - 45, heading: Math.PI / 2, vx: 0, vy: 200 })
  for (let k = 0; k < 60; k++) session.tick({ ...idle, gas: true })
  assert.ok(car.y < carrot.y - carrot.half, 'it stops a car')
})

test('the rolling pin keeps rolling to and fro over the dough, and finds its pace again after a knock', () => {
  const { pin } = spec, y = pin.y + pin.half - 20
  const swing = (clock, tick, seconds) => {
    let least = Infinity, most = -Infinity, before = clock.pin, fastest = 0
    for (let k = 0; k < seconds * 120; k++) {
      tick()
      fastest = Math.max(fastest, Math.abs(clock.pin - before) * 120)
      before = clock.pin
      least = Math.min(least, before)
      most = Math.max(most, before)
    }
    assert.ok(least >= pin.from - pin.x && most <= pin.to - pin.x)
    return { least, most, fastest }
  }
  const quiet = at(2.8, 2.40, .74), tick = () => quiet.session.tick(idle)
  swing(quiet.clock, tick, 12)
  const usual = swing(quiet.clock, tick, 12)
  assert.ok(usual.least < -120 && usual.most > 120 && usual.fastest < 190, JSON.stringify(usual))
  for (const speed of [120, 250, 400]) {
    const { session, car, clock } = at(3.2, 2.28, .74, { speed })
    Object.assign(car, { x: pin.x + 90, y, heading: Math.PI, vx: -speed, vy: 0 })
    for (let k = 0; k < 60; k++) session.tick(idle)
    Object.assign(car, { y: pin.y + pin.half + 60, vx: 0, vy: 0 })
    assert.ok(swing(clock, () => session.tick(idle), 6).fastest < 340)
    swing(clock, () => session.tick(idle), 8)
    const after = swing(clock, () => session.tick(idle), 8)
    assert.ok(after.least < -110 && after.most > 110 && after.fastest < 200, `at ${speed}: ${JSON.stringify(after)}`)
    session.hazards.settle()
    assert.equal(clock.pin, 0)
  }
})

test('a car that drives straight at the rolling pin is slowed, never stopped by it', () => {
  const { pin } = spec, clear = off => {
    const car = at(3.45, 2.28, .74, { speed: 300, off }), { time, crashes } = follow(car, { seconds: 9, off, done: c => c.x < pin.from - 120 })
    assert.equal(crashes, 0)
    return time
  }
  const free = clear(-30)
  for (const off of [30, 45, 60]) {
    const time = clear(off)
    assert.ok(time - free < 1.6, `${off} aside it cost ${time - free} s`)
  }
})

test('the rolling pin never holds a car, and leaves room to pass', () => {
  const { pin } = spec, { world } = kitchenSession()
  assert.ok(2.45 * metre - 2.5 * metre - (pin.y + pin.half) > 90)
  for (let time = 0; time < 8; time += 1) {
    const { session, car, clock } = at(2.8, 2.28, .74, { time })
    car.y = pin.y + pin.half - 14
    clock.pin = -200 + 50 * time
    for (let k = 0; k < 8 * 120; k++) {
      session.tick(idle)
      assert.notEqual(car.phase, 'crashed')
      const body = carBody(car), hit = boxOverlap(body, { x: pin.x + clock.pin, y: pin.y, z0: pin.z, z1: pin.z + 2 * pin.radius, halfX: pin.radius, halfY: pin.half, cos: 1, sin: 0 })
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
  const slick = points.filter(([x, y, z]) => (world.support(x, y, z + 3)?.grip ?? 1) < 1).length, wet = (10 * spec.ice.wet) / 21.8
  assert.ok((slick + wet) / n < 1 / 3, `${((slick + wet) / n * 100).toFixed(0)}% of the lap`)
  assert.ok(slick > 30, 'the fridge is frosty')
})

test('the frost in the fridge costs a car some of its steering and none of its speed', () => {
  /** Speed after two thirds of a second straight along the back of the shelf, and how far it swerves; `with` changes what is under it. */
  const run = (steering, change = {}) => {
    const { session, car } = at(.36, .8, 1.09, { calm: true }), { world } = session, real = world.support, [x, y] = plan(.3, .3)
    world.support = (...where) => { const under = real(...where); return under && { ...under, ...change } }
    Object.assign(car, { x, y, heading: 0, vx: 120, vy: 0 })
    assert.ok(real(x, y, car.z)?.ice, 'on the shelf')
    for (let i = 0; i < 60; i++) {
      if (change.grip === 1) delete car.tyres           // or it would drive on with frost on its tyres, which slows it a little
      session.tick({ ...idle, gas: true, steering })
    }
    return { speed: Math.hypot(car.vx, car.vy), across: Math.abs(car.y - y) }
  }
  const frost = run(0), road = run(0, { kind: 'bench', paint: undefined, ice: false, grip: 1 }), wet = run(0, { ice: false })
  assert.ok(Math.abs(frost.speed - road.speed) < 1, `${frost.speed.toFixed()} on frost, ${road.speed.toFixed()} with full grip`)
  assert.ok(wet.speed < road.speed * .85, `${wet.speed.toFixed()} if it were only slippery`)
  assert.ok(run(.4).across < run(.4, { kind: 'bench', paint: undefined, ice: false, grip: 1 }).across, 'and it turns less sharply')
})
