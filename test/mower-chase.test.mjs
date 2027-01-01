import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chaseTuning, flatOut, mowerChase } from '../src/campaign/mower-chase.ts'
import { mowerRun, nestMouth } from '../src/campaign/mower-run.ts'
import { garden } from '../src/garden/garden-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, step = 1 / 120, n = garden.track.points.length
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
// The Garden's mole comes up where chance has it. Here chance is the same every time, and a test that depends on it tries several.
const chance = seed => { let r = seed * 7919 + 13; Math.random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296 }
chance(1)

/**
 * One try at the chase, down the middle of the road, braking for bends as the Garden's own test drivers do. `top` is the driver's best
 * speed, and `pause` is seconds spent standing still from the sixth second on: a mistake.
 */
function attempt({ top = 435, pause = 0, run = mowerRun() } = {}) {
  const { session, rules } = run, { state, course } = session, { car } = state
  let least = Infinity
  for (let k = 0; k < 120 * 90; k++) {
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const turn = turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const cap = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : top)
    const resting = rules.chase.time > 6 && rules.chase.time < 6 + pause
    session.tick(resting ? idle : { ...idle, steering: limit(turn * 2.6), gas: speed < cap, brake: speed > cap + 60 })
    const phase = rules.step(run.car(), true)
    if (rules.chase.time > 2) least = Math.min(least, rules.chase.gap)
    if (phase !== 'running') return { phase, time: rules.chase.time, least, sample: state.sample, run }
  }
  assert.fail('the chase never ended')
}

test('the mower chase is a page of its own: built and served for hosted previews, and no menu leads to it', () => {
  assert.match(read('../vite.config.ts'), /mowerChase: 'mower-chase\.html'/)
  assert.match(read('../server/start.ts'), /path === '\/mower-chase\.html'/)
  for (const file of ['../index.html', '../garage-shed.html', '../src/main.ts', '../src/courses.ts', '../server/rooms.ts']) assert.doesNotMatch(file === '../index.html' ? read(file).replace(/<!--[^>]*hidden way in[^>]*-->\s*|<a class="home-secret" href="\.\/campaign\.html" tabindex="-1" draggable="false">/g, '') : read(file), /mower-chase|campaign/i, file)
  assert.match(read('../mower-chase.html'), /src\/campaign\/mower-chase-page\.ts/)
})

test('the mower waits for the driver to set off, and then for its engine to catch', () => {
  const { chase, step: tick, tuning } = mowerChase(9000)
  for (let k = 0; k < 240; k++) tick(0, false)
  assert.equal(chase.phase, 'waiting')
  assert.equal(chase.mower, -tuning.headStart)
  assert.equal(chase.time, 0)
  for (let t = 0; t < tuning.wake - .05; t += step) tick(0, true)
  assert.equal(chase.phase, 'running')
  assert.equal(chase.mower, -tuning.headStart, 'still starting up')
  for (let k = 0; k < 60; k++) tick(0, true)
  assert.ok(chase.mower > -tuning.headStart && chase.speed > 0, 'under way')
})

test('a car that never moves off the grid is caught within a few seconds', () => {
  const { chase, step: tick, danger } = mowerChase(9000)
  let heard = 0
  while (tick(0, true) === 'running') {
    assert.ok(chase.time < 5, 'it takes too long to arrive')
    assert.ok(danger() >= heard - 1e-9, 'it only gets nearer')
    heard = danger()
  }
  assert.equal(chase.phase, 'caught')
  assert.equal(chase.catches, 1)
  assert.ok(chase.time > 2.5, 'the driver has time to see it coming: ' + chase.time.toFixed(1) + ' s')
  assert.ok(heard > .95)
  const was = chase.mower
  tick(0, true)
  assert.equal(chase.mower, was, 'and it stops there')
})

test('it hurries after a car that gets away and eases off one it is close to, never outside its limits', () => {
  const { chase, step: tick, tuning } = mowerChase(1e9)
  // Far ahead, at the mower's own top speed: the gap stays wide, and it gives all it has.
  for (let k = 0, car = 3000; k < 120 * 8; k++, car += tuning.fastest * step) {
    tick(car, true)
    assert.ok(chase.speed <= tuning.fastest + 1e-9)
  }
  assert.ok(Math.abs(chase.speed - tuning.fastest) < 1, 'flat out: ' + chase.speed)
  // Now just ahead of it, at the pace it likes least.
  for (let k = 0; k < 120 * 8; k++) tick(chase.mower + 120, true)
  assert.ok(Math.abs(chase.speed - tuning.slowest) < 1, 'as slow as it goes: ' + chase.speed)
  assert.equal(chase.phase, 'running')
  assert.ok(tuning.slowest < 435 && tuning.fastest < 540, 'a car flat out beats its slowest, and one on boost its fastest')
})

test('getting to the end is an escape, and the quickest one is kept', () => {
  const { chase, step: tick, reset } = mowerChase(2000)
  let car = 0
  while (tick(car += 400 * step, true) === 'running');
  assert.equal(chase.phase, 'escaped')
  const first = chase.time
  assert.equal(chase.best, first)
  reset()
  assert.equal(chase.phase, 'waiting')
  car = 0
  while (tick(car += 150 * step, true) === 'running');
  assert.equal(chase.phase, 'caught', 'too slow this time')
  assert.equal(chase.best, first)
})

test('after three catches every further try is easier, down to a floor', () => {
  const { chase, step: tick, reset, tuning } = mowerChase(9000)
  const caught = () => { reset(); while (tick(0, true) === 'running'); return chase.time }
  const times = Array.from({ length: 9 }, caught)
  assert.equal(chase.catches, 9)
  assert.equal(times[0], times[2], 'the first three tries are alike')
  for (let i = 3; i < 7; i++) assert.ok(times[i] > times[i - 1], 'try ' + (i + 1) + ' gives more time')
  reset()
  assert.equal(chase.mower, -tuning.headStart * tuning.mercyStart)
  assert.equal(chase.eased, 7)
  // As slow as it will ever be made: the floor, not seven steps down.
  for (let k = 0; k < 120 * 10; k++) tick(chase.mower + 5000, true)
  assert.ok(Math.abs(chase.speed - tuning.fastest * tuning.mercyFloor) < 1, 'top speed ' + chase.speed)
})

test('the chase runs from the grid to the mouth of the ants’ nest, some 16 m of road', () => {
  const run = mowerRun(), { start } = garden.track
  assert.ok(run.rules.length > 14 * 545 && run.rules.length < 19 * 545, run.rules.length / 545 + ' m')
  assert.ok(Math.abs(run.car()) < 25, 'the car starts where the chase does')
  const grid = run.place(0), nest = run.place(run.rules.length)
  assert.ok(Math.hypot(grid.x - start.x, grid.y - start.y) < 25)
  assert.ok(nest.z < -20, 'the end is below the lawn: ' + nest.z)
  assert.ok(run.along(nestMouth) === run.rules.length && run.along(n - 5) < 0, 'behind the grid counts as less than nothing')
  // Wherever the mower stands, it is on the lawn or the beds, never up the tree.
  for (let units = -chaseTuning.headStart * chaseTuning.mercyStart; units < run.rules.length - 300; units += 100) assert.ok(Math.abs(run.place(units).z) < 60, 'at ' + units)
})

test('a clean driver reaches the nest with the mower in earshot all the way', () => {
  for (const top of [435, 400, 360]) for (let moles = 1; moles <= 6; moles++) {
    chance(moles)
    const { phase, time, least, sample, run } = attempt({ top }), told = top + ' units/s, moles ' + moles
    assert.equal(phase, 'escaped', told + ': caught at ' + sample.toFixed(0))
    assert.ok(least < chaseTuning.earshot / 2, told + ': nearest ' + least.toFixed(0))
    assert.ok(time > flatOut(run.rules.length) && time < 35, told + ': ' + time.toFixed(1) + ' s')
  }
  chance(1)
})

test('one second lost is forgiven, and two and a half are not', () => {
  assert.equal(attempt({ pause: 1 }).phase, 'escaped')
  assert.equal(attempt({ pause: 2.5 }).phase, 'caught')
})

test('a driver who dawdles is caught on the lawn, and gets there once it has been made easier', () => {
  const run = mowerRun()
  let tries = 0, last
  do {
    if (tries) run.again()
    last = attempt({ top: 300, run })
    tries++
    if (tries <= chaseTuning.mercyAfter) assert.equal(last.phase, 'caught', 'try ' + tries)
  } while (last.phase !== 'escaped' && tries < 12)
  assert.equal(last.phase, 'escaped')
  assert.ok(tries <= chaseTuning.mercyAfter + 3, tries + ' tries')
  assert.ok(run.rules.chase.eased > 0)
})

test('another try starts on the grid, standing still, with the mower back behind it', () => {
  const run = mowerRun(), { car } = run.session.state, { start } = garden.track
  attempt({ pause: 2.5, run })
  assert.ok(run.car() > 1000)
  run.again()
  assert.equal(run.rules.chase.phase, 'waiting')
  assert.equal(run.rules.chase.mower, -chaseTuning.headStart)
  assert.ok(Math.hypot(car.x - start.x, car.y - start.y) < 25 && Math.hypot(car.vx, car.vy) === 0)
  assert.ok(Math.abs(run.car()) < 25)
})

test('a try can start part of the way to the nest, with the mower as far behind as on the grid', () => {
  const run = mowerRun({ part: .6 }), { chase, length } = run.rules
  assert.ok(Math.abs(run.car() - .6 * length) < 25, 'the car is at ' + run.car().toFixed(0))
  assert.ok(Math.abs(chase.gap - chaseTuning.headStart) < 1e-6)
  assert.equal(attempt({ run }).phase, 'escaped')
  run.again()
  assert.ok(Math.abs(run.car() - .6 * length) < 25 && chase.phase === 'waiting')
  assert.ok(mowerRun({ part: 3 }).car() < length, 'never past the end')
})

test('caught: the mower rolls over the car, chokes, throws it up out of the grass box and shuts the lid on it', async () => {
  const { catchScene, catchTimes, rollOn, thrown, watchFor } = await import('../src/campaign/mower-catch.ts')
  const { over, pop, land, end } = catchTimes
  assert.ok(over < pop && pop < land && land < end && end <= 2.3, 'a little over two seconds, start to finish')
  assert.ok(watchFor < over, 'seen once, it can be cut short before the mower has even stopped')
  assert.ok(rollOn > chaseTuning.bite + 60, 'the deck ends up over the car')
  const first = catchScene(0)
  assert.deepEqual([first.car, first.roll, first.lid, first.height, first.shudder, first.done], ['hit', 0, 0, 0, 0, false])
  let rolled = 0, highest = 0
  const seen = []
  for (let t = 0; t <= end + .1; t += 1 / 120) {
    const scene = catchScene(t)
    assert.ok(scene.roll >= rolled - 1e-9 && scene.roll <= rollOn + 1e-9, 'it never rolls back')
    rolled = scene.roll
    if (seen.at(-1) !== scene.car) seen.push(scene.car)
    highest = Math.max(highest, scene.height)
    assert.equal(scene.height > 0, scene.car === 'thrown' && t > pop + 1e-9, 'only a thrown car is off the ground at ' + t.toFixed(2))
    if (scene.car === 'under') assert.ok(scene.lid === 0 && (t < over || scene.shudder > .3), 'once stopped it chokes, with the lid shut')
    if (scene.car === 'thrown' && t > pop + .12) assert.equal(scene.lid, 1, 'the lid is open while the car is out')
    assert.ok(scene.revs <= 1 && scene.revs >= .3)
    assert.equal(scene.done, t >= end)
  }
  assert.deepEqual(seen, ['hit', 'under', 'thrown', 'boxed'])
  assert.ok(Math.abs(rolled - rollOn) < 1e-9, 'stopped over the car')
  assert.ok(highest > thrown * .98 && highest <= thrown)
  const last = catchScene(end)
  assert.deepEqual([last.car, last.lid, last.height], ['boxed', 0, 0], 'it ends in the box with the lid shut')
})
