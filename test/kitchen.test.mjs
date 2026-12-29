import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses } from '../src/courses.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/kitchen/build-kitchen.mjs has them. */
const plan = (x, y) => [(x - 4.1) * metre, (y - 2.5) * metre]
const { points } = kitchen.track, n = points.length

/**
 * Drives laps along a line `off` units to one side of the middle (kept inside the road). `wild` drivers wander, boost at random
 * and back out when they are stopped.
 */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1, from, until, calm = false } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = kitchenSession(calm), { state, course } = session, { car } = state, crashes = []
  if (from !== undefined) session.startAt((from - course.finishSample + n) % n / n)
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (until !== undefined && state.sample >= until && state.sample < until + 30) break
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const most = wild ? wild : kitchen.edges[Math.floor(at) % n] - 16, side = Math.max(-most, Math.min(most, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const [tight, bend, easy] = wild ? [270, 340, 400] : [230, 300, 380], limitSpeed = Math.min(top, sharp > 1.5 ? tight : sharp > 1 ? bend : sharp > .6 ? easy : top)
    slow = wild && speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < limitSpeed, brake: speed > limitSpeed + 60, boost: eager && sharp < .3 && speed < 600 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push([car.x, car.y, car.z])
    was = car.phase
  }
  return { session, state, time, crashes }
}

test('the game knows the Kitchen by the same road, and its lab page stays out of the build', () => {
  const { kitchen: course } = courses
  assert.equal(course.points.length, n)
  assert.ok(course.points.every((p, i) => Math.hypot(p.x - points[i][0], p.y - points[i][1]) < 1e-6))
  assert.ok([0, 100.5, n - 1].every(at => course.widthAt(at) === kitchen.edges[Math.floor(at)]))
  assert.doesNotMatch(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /kitchen\.html/)
})

test('the Kitchen track file is what its generator writes', () => {
  const file = new URL('../src/assets/kitchen/kitchen-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/kitchen/build-kitchen.mjs', import.meta.url))])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the lap is longer than Home Office and shorter than Garage Shed, on several levels', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 40 && length < 53, length + ' m')
  for (const level of [0, .74, .9, 1.09]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 12, 'level ' + level)
})

// The layout by itself. test/kitchen-hazards.test.mjs has laps down the middle with the hazards, at every point of their cycle.
test('laps count down the middle, along both edges, slowly and on boost, without a crash', () => {
  for (const how of [{ laps: 2, seconds: 200 }, { off: 55 }, { off: -55 }, { top: 300 }, { boost: true }]) {
    const { state, crashes, time } = drive({ ...how, calm: true })
    assert.equal(state.laps, how.laps ?? 1, `${JSON.stringify(how)}: ${state.missed ?? state.nextGate} after ${time.toFixed(0)} s`)
    assert.deepEqual(crashes, [], JSON.stringify(how))
    if (how.laps) assert.ok(state.last > 55 && state.last < 95, 'lap of ' + state.last)
  }
})

test('careless drivers who wander over the edges, crash and back out still get round', () => {
  let crashes = 0
  for (let seed = 1; seed <= 16; seed++) {
    const run = drive({ wild: 130, seed })
    crashes += run.crashes.length
    assert.equal(run.state.laps, 1, `driver ${seed}: ${run.state.missed ?? run.state.nextGate}`)
  }
  assert.ok(crashes > 3, 'they are careless enough to crash')
})

test('a car that goes into the sink is back on the worktop within three seconds, no further on', () => {
  const session = kitchenSession(), { state, course } = session, { car } = state
  for (const side of [-1, 1]) {
    const from = course.locate(...plan(7.85, 1.5), .9 * metre).sample
    session.startAt((from - course.finishSample + n) % n / n)
    Object.assign(car, { heading: car.heading + side * .8, vx: -side * 250, vy: 250 })
    let crashed = false, k = 0
    for (; k < 360 && !(crashed && car.phase === 'surface'); k++) {
      session.tick(idle)
      crashed ||= car.phase === 'crashed'
    }
    assert.ok(crashed && car.phase === 'surface', 'side ' + side)
    assert.ok(Math.abs(car.z - .9 * metre) < 2 && turned((state.sample - from) * 2 * Math.PI / n) <= .001)
  }
})

test('a car that drives off any table or bridge crashes and comes back up there, no further on', () => {
  const session = kitchenSession(), { state, course, world } = session, { car } = state
  let falls = 0
  for (let i = 0; i < n; i += 9) {
    if (points[i][2] < 120) continue
    for (const side of [-1, 1]) {
      const p = course.pose(i)
      session.startAt(((i - course.finishSample + n) % n) / n)
      const heading = p.heading + side * 1.2
      Object.assign(car, { heading, vx: 300 * Math.cos(heading), vy: 300 * Math.sin(heading) })
      let crashed = false
      // Long enough for a car with frost on its tyres to roll to the edge, fall and be put back.
      for (let k = 0; k < 120 * 8 && !(crashed && car.phase === 'surface'); k++) {
        session.tick({ ...idle, gas: !crashed && k < 150 })
        crashed ||= car.phase === 'crashed'
      }
      if (!crashed) continue
      falls++
      const where = `off point ${i}, side ${side}`
      assert.ok(car.phase === 'surface' && car.z > 60, `${where}: ${car.phase} at height ${car.z}`)
      assert.ok(turned((state.sample - i) * 2 * Math.PI / n) < .2, `${where}: put on from ${i} to ${state.sample}`)
      assert.ok(Math.abs((world.support(car.x, car.y, car.z)?.height ?? -99) - car.z) < 2, where)
    }
  }
  assert.ok(falls > 15, falls + ' falls')
})

test('Recover finds a safe spot close behind from anywhere on the lap', () => {
  const session = kitchenSession(), { state, course, world } = session
  for (let i = 0; i < n; i += 5) {
    const before = state.recoveries
    assert.ok(session.recoverNear(i), 'nowhere from ' + i)
    assert.equal(state.recoveries, before + 1)
    const back = ((i - state.sample) % n + n) % n
    assert.ok(back < 42, `from ${i} back ${back}`)
    const { car } = state, body = { x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) }
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(body, s)), 'inside something at ' + course.pose(i).x)
  }
})

/** Is this spot past the edge of the road at its nearest point, on a side where that edge is tape? */
const overTape = (x, y, low) => {
  const [i, away] = low.reduce((best, p) => { const d = Math.hypot(p[0] - x, p[1] - y) - p[3]; return d < best[1] ? [p[4], d] : best }, [0, Infinity])
  const p = points[i], q = points[(i + 1) % n], left = (y - p[1]) * (q[0] - p[0]) - (x - p[0]) * (q[1] - p[1]) < 0
  return away > 0 && kitchen.kinds[i][left ? 0 : 1] === 'T'
}

test('the only way off the road on the floor is over the tape: no gap between the objects lets a car out', () => {
  const { world } = kitchenSession(), step = 7, seen = new Set(), low = points.map((p, i) => [...p, kitchen.edges[i], i]).filter(p => p[2] < 20)
  const next = low.filter(p => p[2] < 2).map(p => [Math.round(p[0] / step), Math.round(p[1] / step)]), outside = new Set()
  while (next.length) {
    const [i, j] = next.pop(), key = i + ',' + j, x = i * step, y = j * step
    if (seen.has(key)) continue
    seen.add(key)
    // Something a car wide, whichever way it points.
    if (Math.abs((world.support(x, y, 3)?.height ?? -99)) > 7 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    if (world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 10.5, halfY: 10.5, cos: 1, sin: 0 }, s))) continue
    if (overTape(x, y, low)) continue
    if (low.every(p => Math.hypot(p[0] - x, p[1] - y) > p[3] + 75)) outside.add(key)
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 5000, 'the search went round the road')
  assert.equal(outside.size, 0, [...outside].slice(0, 5).join(' '))
})

test('the road is made of tape, objects, drops and, along the worktops, the wall', () => {
  const sides = kitchen.kinds.join(''), share = kind => sides.split(kind).length / sides.length
  assert.ok(share('T') > .2 && share('T') < .4 && share('H') < .45 && share('D') > .2 && share('W') < .15, ['T', 'H', 'D', 'W', 'O'].map(share).join(' '))
  assert.ok(share('O') < .02, 'only the hob is open, where the flames are')
  // Tape is laid flat: nothing solid stands on it or just inside it.
  const { world } = kitchenSession()
  for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
    if (kitchen.kinds[i][side < 0 ? 0 : 1] !== 'T' || points[i][2] > 20) continue
    const p = points[i], q = points[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), off = side * (kitchen.edges[i] - 14)
    const x = p[0] - (q[1] - p[1]) / l * off, y = p[1] + (q[0] - p[0]) / l * off
    assert.ok(!world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 3, z1: 12, halfX: 9, halfY: 9, cos: 1, sin: 0 }, s)), `point ${i}, side ${side}`)
  }
})

test('a car may cross the tape and come back, but one that cuts over the floor to a later stretch goes back to where it left', () => {
  /** Drives from one place on the lap straight at others, over whatever is between. */
  const go = (from, ...aims) => {
    const session = kitchenSession(true), { state, course } = session, { car } = state
    session.startAt((from - course.finishSample + n) % n / n)
    state.nextGate = course.gates.findIndex(gate => course.ahead(gate.sample) > course.ahead(from))
    let k = 0
    const passed = []
    for (const [x, y] of aims) for (const end = k + 120 * 14; k < end && Math.hypot(x - car.x, y - car.y) > 30 && !session.skipped.count; k++) {
      const wrong = turned(Math.atan2(y - car.y, x - car.x) - car.heading), speed = Math.hypot(car.vx, car.vy)
      const gate = state.nextGate
      session.tick({ ...idle, steering: limit(wrong * 3), gas: speed < 220, brake: speed > 260 })
      if (state.nextGate !== gate) passed.push(course.gates[gate].label)
    }
    for (let i = 0; i < 60; i++) session.tick(idle)
    return { skipped: session.skipped.count, sample: state.sample, recoveries: state.recoveries, passed }
  }
  const at = (x, y) => kitchenSession().course.locate(...plan(x, y), 0).sample
  // Out over the front tape, on along the bare floor, and in again.
  const out = go(at(5, 4.48), plan(4.7, 4.78), plan(4.1, 4.78), plan(3.8, 4.55))
  assert.equal(out.skipped + out.recoveries, 0)
  assert.ok(Math.abs(out.sample - at(3.8, 4.55)) < 8, 'it is on its way again: ' + out.sample)
  // Past a checkpoint out beyond the tape: it still counts.
  for (const [label, from, ...aims] of [['the aisle', at(3.9, 1.2), plan(4.05, .85), plan(4.5, .82), plan(5, 1.38)], ['under the table', at(2.65, 2.6), plan(2.9, 3), plan(3.15, 3.08), plan(3.47, 2.6)],
    ['the shopping', at(3.3, 4.1), plan(3.1, 3.55), plan(2.5, 3.55), plan(2.25, 4.1)]]) {
    const wide = go(from, ...aims)
    assert.deepEqual([wide.skipped, wide.recoveries, wide.passed.includes(label)], [0, 0, true], label)
  }
  // From the front of the room under the table to the way out from under it, and from there over to the aisle.
  for (const [from, ...aims] of [[at(5, 4.48), plan(4.5, 3.4), plan(3.9, 2.4), plan(3.47, 2.3)], [at(1.9, 1.7), plan(2, 1.2), plan(2.9, .85), plan(4, .8), plan(4.3, 1.2)]]) {
    const cut = go(from, ...aims)
    assert.equal(cut.skipped, 1, `from ${from}: at ${cut.sample}`)
    assert.ok(Math.abs(cut.sample - from) < 45, `from ${from} put back at ${cut.sample}`)
  }
})

test('the fridge: up the board, once round the milk, and out on the trolley, along every line and on boost', () => {
  const session = kitchenSession(), { course } = session, inside = points.filter(p => p[0] < plan(1.09, 0)[0] && p[1] < plan(0, 1.05)[1] && p[2] > .89 * metre)
  assert.ok(inside.length * 21.8 / metre > 1.8, 'nearly two metres of it')
  // Its road never crosses itself or runs over another part of itself, so there is only ever one way to see.
  for (const [i, p] of inside.entries()) for (const q of inside.slice(i + 22)) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 200, `${p} and ${q}`)
  // Whatever is overhead leaves room for a car.
  for (const [x, y, z] of inside) assert.ok((session.world.support(x, y, z + 7, 48)?.height ?? z) < z + 7, `${x}, ${y}, ${z} has headroom`)
  const last = course.locate(...plan(1.25, 1.08), .9 * metre).sample
  for (const how of [{}, { off: 40 }, { off: -40 }, { boost: true }]) assert.deepEqual(drive({ ...how, from: course.locate(...plan(.9, 3.28), .9 * metre).sample, until: last }).crashes, [], JSON.stringify(how))
})

test('the toast shortcut counts, saves more than a second for whoever just waits for the toast and more when it is timed right, and gains nothing over the side', () => {
  /** From the left worktop to where the trolley ends: seconds, and whether it crashed. `at` is where the hazards' clock starts. */
  const run = (cut, { at = 0, wait = false } = {}) => {
    const session = kitchenSession(), { state, course } = session, { car } = state
    const from = course.locate(...plan(1.15, 3.28), .9 * metre).sample, to = course.locate(...plan(1.72, .46), .9 * metre).sample
    session.startAt((from - course.finishSample + n) % n / n)
    session.hazards.clock.time = at
    Object.assign(car, { vx: Math.cos(car.heading) * 250, vy: Math.sin(car.heading) * 250 })
    state.nextGate = course.gates.findIndex(gate => gate.label === 'the left worktop')
    const up = [plan(.86, 3.27), plan(.75, 3.12), plan(.75, 2.7), plan(.75, 2.5)], on = [plan(1.05, 1.65), plan(1.17, 1.29), plan(1.36, .74)]
    let time = 0, k = cut ? 0 : 9, j = 0, thrown = false, crashed = false
    for (; time < 20 && !crashed && !(state.sample >= to && state.sample < to + 60); time += 1 / 120) {
      const speed = Math.hypot(car.vx, car.vy), sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
      let aim = course.pose(state.sample + (70 + speed * .16) / 21.8), most = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435, over = 50
      thrown ||= car.launchKind === 'toast' && car.phase === 'jump'
      if (!thrown && k < 4) {
        while (k < 3 && Math.hypot(up[k][0] - car.x, up[k][1] - car.y) < 34) k++
        aim = { x: up[k][0], y: up[k][1] }
        most = k < 2 ? 200 : 330
        if (wait && k === 3) {
          const left = Math.hypot(aim.x - car.x, aim.y - car.y)
          most = left < 14 ? 0 : Math.min(200, left * 3)
          over = 10
        }
      } else if (thrown && j < 3) {
        while (j < 3 && car.phase !== 'jump' && Math.hypot(on[j][0] - car.x, on[j][1] - car.y) < 34) j++
        if (j < 3) aim = { x: on[j][0], y: on[j][1] }
        most = 400
      }
      session.tick({ ...idle, steering: speed > 15 ? limit(turned(Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading) * 3) : 0, gas: speed < most, brake: speed > most + over })
      crashed = car.phase === 'crashed'
    }
    return { time, crashed, thrown, missed: session.skipped.count, gate: state.nextGate }
  }
  const road = run(false), timed = Array.from({ length: 24 }, (_, i) => run(true, { at: i / 4 })).filter(r => r.thrown && !r.crashed)
  assert.ok(!road.crashed && !road.thrown)
  assert.ok(timed.length > 0 && timed.length < 6, timed.length + ' of 24 moments are right')
  const best = Math.min(...timed.map(r => r.time))
  assert.ok(road.time - best > 1.5 && road.time - best < 5, `saves ${(road.time - best).toFixed(2)} s`)
  const waited = []
  for (let at = 0; at < 6; at += .25) {
    const patient = run(true, { at, wait: true })
    assert.ok(patient.thrown && !patient.crashed && patient.time < road.time + 1.7, `waiting from ${at}: ${JSON.stringify(patient)}`)
    timed.push(patient)
    waited.push(road.time - patient.time)
  }
  const usual = waited.reduce((sum, v) => sum + v) / waited.length
  assert.ok(usual > 1.1 && usual < 2.6, `whoever waits saves ${usual.toFixed(2)} s on average`)
  for (const r of timed) assert.deepEqual([r.missed, r.gate], [0, road.gate], 'the same checkpoints, and the game does not take it for a cut')
  // Over the side it is down to the floor, from where the game puts it back. (Their last bit is over the trolley, where they end.)
  for (const [x, y] of [[.967, 1.9], [1.017, 1.75], [1.067, 1.6]]) for (const side of [-1, 1]) {
    const session = kitchenSession(), { state, course, world } = session, { car } = state, [px, py] = plan(x, y)
    const from = course.locate(...plan(.3, 2.6), .9 * metre).sample
    session.startAt((from - course.finishSample + n) % n / n)
    // Long enough on the road for the game to know where it was last safe.
    for (let k = 0; k < 30; k++) session.tick({ ...idle, gas: true })
    Object.assign(car, { x: px, y: py, z: world.support(px, py, 1.3 * metre).height, vx: side * 200, vy: -150, heading: Math.atan2(-150, side * 200) })
    let crashed = false
    for (let k = 0; k < 480; k++) { session.tick(idle); crashed ||= car.phase === 'crashed' }
    assert.ok(crashed || session.skipped.count > 0, `off the forks at ${x}, ${y}, side ${side}`)
    assert.ok(turned((state.sample - from) * 2 * Math.PI / n) < .2, `${x}, ${y}, side ${side}: put on from ${from} to ${state.sample}`)
  }
})

test('there is one long straight, wide enough to pass on, and four cars fit on the grid', () => {
  const heading = i => Math.atan2(points[(i + 1) % n][1] - points[i % n][1], points[(i + 1) % n][0] - points[i % n][0])
  const runs = []
  // Counted from the hob, so that the start line does not cut the straight in two.
  const hob = 90
  for (let i = hob, from = hob; i < n + hob; i++) if (Math.abs(turned(heading(i + 1) - heading(i))) > .05) { runs.push([i - from, from]); from = i + 1 }
  const [longest] = runs.filter(([, from]) => [0, 10, 20].every(k => Math.abs(points[(from + k) % n][2] - points[from % n][2]) < 1)).toSorted((a, b) => b[0] - a[0])
  assert.equal(points[longest[1] % n][2], .9 * metre, 'it is on the worktop')
  assert.ok(longest[0] * 21.8 > 1600, 'the longest straight is ' + (longest[0] * 21.8 / metre).toFixed(1) + ' m')
  assert.ok(Array.from({ length: longest[0] }, (_, i) => kitchen.edges[(longest[1] + i) % n]).filter(edge => edge > 110).length * 21.8 > 1300)
  const { world } = kitchenSession(), { start } = kitchen.track
  for (const back of [0, 60]) for (const side of [-45, 45]) {
    const car = garageCar(world, start.x - back, start.y + side, 0, start.z)
    assert.ok(Math.abs(car.z - start.z) < 1)
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: 1, sin: 0 }, s)))
  }
})

test('the artwork was built from this layout, its light covers the lap, and the files stay within the Kitchen\'s download budget', () => {
  const folder = new URL('../src/assets/kitchen/', import.meta.url), read = name => JSON.parse(readFileSync(new URL(name, folder), 'utf8'))
  const { layout, every, light } = read('kitchen-light.json'), data = read('kitchen-track.json')
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
  const mark = createHash('sha256').update(JSON.stringify(sorted(['shapes', 'kinds', 'edges'].map(key => data[key])))).digest('hex').slice(0, 16)
  assert.equal(layout, mark, 'run art/kitchen/build_kitchen_art.py')
  assert.equal(light.length, Math.ceil(n / every))
  assert.ok(light.flat().every(v => v > .02 && v < 6))
  const weigh = url => readdirSync(url).reduce((sum, name) => sum + statSync(new URL(name, url)).size, 0)
  // Home Office was the yardstick until the rooms were packed (scripts/compress-models.mjs). Both lost about 4 MB, but Home Office packs
  // a little smaller than the Kitchen, so the Kitchen has a budget of its own: 9.5 MB, where it weighs 9.3.
  assert.ok(weigh(folder) < 9.5e6, (weigh(folder) / 1e6).toFixed(2) + ' MB is over the Kitchen\'s 9.5 MB')
})

test('a car that falls into the sink crashes there and comes back, and the knife only catches a car in its own half of the board', () => {
  for (const steering of [-1, 1]) {
    const session = kitchenSession(), { car } = session.state
    session.startAt((session.course.locate(...plan(7.85, 1.08), .9 * metre).sample - session.course.finishSample + n) % n / n)
    let lowest = Infinity, crashed = false, back = false
    for (let k = 0; k < 120 * 6; k++) {
      session.tick({ ...idle, gas: true, steering: k > 40 ? steering : 0 })
      lowest = Math.min(lowest, car.z)
      crashed ||= car.phase === 'crashed'
      back ||= crashed && car.phase === 'surface'
    }
    assert.ok(crashed && back, 'it crashes and is put back')
    assert.ok(lowest > .7 * metre, 'it never goes through the basin: ' + Math.round(lowest))
  }
  const { knife } = kitchen.hazards
  for (const [aside, caught] of [[0, true], [-knife.halfY - 40, false]]) {
    const session = kitchenSession(), { car } = session.state
    Object.assign(car, garageCar(session.world, knife.x, knife.y + aside, Math.PI, knife.z))
    session.hazards.clock.time = 1.9
    let crashed = false
    for (let k = 0; k < 120 * 3; k++) {
      session.tick(idle)
      crashed ||= car.phase === 'crashed'
    }
    assert.equal(crashed, caught)
  }
})
