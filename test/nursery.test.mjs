import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses, listedCourses } from '../src/courses.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { nursery, nurserySession } from '../src/nursery/nursery-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/nursery/build-nursery.mjs has them. */
const plan = (x, y) => [(x - 4.1) * metre, (y - 3.15) * metre]
const where = p => `(${(p[0] / metre + 4.1).toFixed(2)}, ${(p[1] / metre + 3.15).toFixed(2)}, ${(p[2] / metre).toFixed(2)})`
const { points } = nursery.track, n = points.length
const body = car => ({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) })
/** How sharply the road bends just ahead, and how fast a sensible driver takes that. */
const pace = (course, state, speed, [tight, bend, easy], top) => {
  const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - state.car.heading))
  return { sharp, most: Math.min(top, sharp > 1.5 ? tight : sharp > 1 ? bend : sharp > .6 ? easy : top) }
}

/** Drives laps `off` units to one side of the middle, kept inside the road. `wild` drivers wander, boost at random and back out when they are stopped. */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = nurserySession(), { state, course } = session, { car } = state, crashes = []
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const edge = wild || nursery.edges[Math.floor(at) % n] - 16, side = Math.max(-edge, Math.min(edge, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const { sharp, most } = pace(course, state, speed, wild ? [270, 340, 400] : [230, 300, 380], top)
    slow = wild && speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60, boost: eager && sharp < .3 && speed < 600 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push(where([car.x, car.y, car.z]))
    was = car.phase
  }
  return { session, state, time, crashes }
}

test('the Nursery is still being tried: rooms can race on it, but the picker, solo play and the launch do not offer it', () => {
  assert.ok(courses.nursery)
  assert.ok(!listedCourses.includes(courses.nursery))
  for (const file of ['vite.config.ts', 'index.html', 'src/solo-drive.ts']) {
    assert.doesNotMatch(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), /nursery/i, file)
  }
})

test('the Nursery track file is what its generator writes', () => {
  const file = new URL('../src/assets/nursery/nursery-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/nursery/build-nursery.mjs', import.meta.url))])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the lap is 40 to 53 metres, on several levels', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 40 && length < 53, length + ' m')
  for (const level of [0, .14, .15, .2, .3, .4, .46, .8]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 10, 'level ' + level)
})

test('laps count down the middle, along both edges, slowly and on boost, without a crash', () => {
  for (const how of [{ laps: 2, seconds: 200 }, { off: 55 }, { off: -55 }, { top: 300 }, { boost: true }]) {
    const { state, crashes, time } = drive(how)
    if (process.env.TELL) console.log(how, state.last, crashes)
    assert.equal(state.laps, how.laps ?? 1, `${JSON.stringify(how)}: ${state.missed ?? state.nextGate} after ${time.toFixed(0)} s at ${where([state.car.x, state.car.y, state.car.z])}`)
    assert.deepEqual(crashes, [], JSON.stringify(how))
    if (how.laps) assert.ok(state.last > 50 && state.last < 95, 'lap of ' + state.last)
  }
})

test('careless drivers who wander over the edges, crash and back out still get round', () => {
  let helped = 0
  for (let seed = 1; seed <= 16; seed++) {
    const run = drive({ wild: 260, seed })
    helped += run.state.recoveries
    if (process.env.TELL) console.log(seed, run.time.toFixed(0), run.state.recoveries, run.crashes.join(' '))
    assert.equal(run.state.laps, 1, `driver ${seed}: ${run.state.missed ?? run.state.nextGate}`)
  }
  assert.ok(helped > 3, 'they are careless enough to need help')
})

test('a car that drives off anything high crashes and comes back up there, no further on', () => {
  const session = nurserySession(), { state, course, world } = session, { car } = state
  let falls = 0
  for (let i = 0; i < n; i += 4) {
    if (points[i][2] < 100) continue
    for (const side of [-1, 1]) {
      const p = course.pose(i)
      session.startAt(((i - course.finishSample + n) % n) / n)
      const heading = p.heading + side * 1.2
      Object.assign(car, { heading, vx: 300 * Math.cos(heading), vy: 300 * Math.sin(heading) })
      let crashed = false
      for (let k = 0; k < 120 * 6 && !(crashed && car.phase === 'surface'); k++) {
        session.tick({ ...idle, gas: !crashed && k < 150 })
        crashed ||= car.phase === 'crashed'
      }
      if (!crashed) continue
      falls++
      const spot = `off point ${i} ${where(points[i])}, side ${side}`
      assert.ok(car.phase === 'surface' && car.z > 40, `${spot}: ${car.phase} at height ${car.z}`)
      assert.ok(turned((state.sample - i) * 2 * Math.PI / n) < .2, `${spot}: put on from ${i} to ${state.sample}`)
      assert.ok(Math.abs((world.support(car.x, car.y, car.z)?.height ?? -99) - car.z) < 2, spot)
    }
  }
  assert.ok(falls > 12, falls + ' falls')
})

test('a car that misses the jump to the daybed gets a long enough run-up to make it next time', () => {
  const session = nurserySession(), { state, course } = session, { car } = state
  for (let x = 1.1; x < 2.4; x += .1) {
    assert.ok(session.recoverNear(course.locate(...plan(x, .56), .8 * metre).sample))
    let crashed = false
    for (let k = 0; k < 120 * 8 && !crashed && car.x < plan(2.9, 0)[0]; k++) {
      const p = course.pose(state.sample + 4)
      session.tick({ ...idle, gas: true, steering: limit(turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading) * 2.6) })
      crashed = car.phase === 'crashed'
    }
    assert.ok(!crashed && car.x >= plan(2.9, 0)[0], 'from ' + x.toFixed(1))
  }
})

test('Recover finds a safe spot close behind from anywhere on the lap', () => {
  const session = nurserySession(), { state, course, world } = session
  for (let i = 0; i < n; i += 5) {
    assert.ok(session.recoverNear(i), 'nowhere from ' + i)
    const back = ((i - state.sample) % n + n) % n
    assert.ok(back < 48, `from ${where(points[i])} back ${back}`)
    assert.ok(!world.solidsNear(state.car.x, state.car.y).some(s => boxOverlap(body(state.car), s)), 'inside something at ' + where(points[i]))
  }
})

test('no gap beside the road on the floor lets a car out: no short cuts, and nowhere to get lost', () => {
  const { world } = nurserySession(), step = 7, seen = new Set(), low = points.map((p, i) => [...p, nursery.edges[i]]).filter(p => p[2] < 20)
  const next = low.filter(p => p[2] < 2).map(p => [Math.round(p[0] / step), Math.round(p[1] / step)]), outside = new Set(), { shortcut } = nursery, { pit } = nursery.hazards
  const line = shortcut.path.flatMap(([x, y], i) => i ? [0, .25, .5, .75].map(t => [x + (shortcut.path[i - 1][0] - x) * t, y + (shortcut.path[i - 1][1] - y) * t]) : [[x, y]])
  while (next.length && outside.size < 40) {
    const [i, j] = next.pop(), key = i + ',' + j, x = i * step, y = j * step
    if (seen.has(key)) continue
    seen.add(key)
    // Something a car wide, whichever way it points.
    if (Math.abs((world.support(x, y, 3)?.height ?? -99)) > 7 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    if (world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 10.5, halfY: 10.5, cos: 1, sin: 0 }, s))) continue
    if (Math.hypot(x - pit.x, y - pit.y) > pit.radius && low.every(p => Math.hypot(p[0] - x, p[1] - y) > p[3] + 75) && line.every(p => Math.hypot(p[0] - x, p[1] - y) > 100)) outside.add(where([x, y, 0]))
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 5000, 'the search went round the road')
  assert.equal(outside.size, 0, [...outside].slice(0, 8).join(' '))
})

/** From the daybed to where the shortcut has joined the road again: seconds, and crashes. */
function bends(cut, top = 435, boost = false) {
  const session = nurserySession(), { state, course } = session, { car } = state
  const from = course.locate(...plan(3.5, .88), .46 * metre).sample, to = course.locate(...plan(2.6, 4.15), 0).sample, end = course.pose(to)
  session.startAt((from - course.finishSample + n) % n / n)
  Object.assign(car, { vx: Math.cos(car.heading) * 200, vy: Math.sin(car.heading) * 200 })
  state.nextGate = course.gates.findIndex(gate => gate.label === 'the slide')
  const line = [plan(3.46, 2.6), ...nursery.shortcut.path]
  let time = 0, k = 0, crashed = false, joined = false
  for (; time < 15 && !crashed && !(state.sample >= to && state.sample < to + 60 && Math.hypot(car.x - end.x, car.y - end.y) < 130); time += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy)
    let aim = course.pose(state.sample + (70 + speed * .16) / 21.8), { most } = pace(course, state, speed, [230, 300, 380], top)
    if (cut && car.y < plan(0, 4.68)[1] && !joined) {
      while (k < line.length - 1 && Math.hypot(line[k][0] - car.x, line[k][1] - car.y) < 90) k++
      aim = { x: line[k][0], y: line[k][1] }
      most = car.y > plan(0, 4.3)[1] ? 330 : top
    } else joined = cut
    session.tick({ ...idle, steering: limit(turned(Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50, boost: boost && k < 3 })
    crashed = car.phase === 'crashed'
    if (process.env.TRACE && cut && Math.round(time * 120) % 30 === 0) console.log('trace', top, time.toFixed(2), where([car.x, car.y, car.z]), speed.toFixed(0), k, state.sample.toFixed(0))
  }
  return { time, crashed, missed: session.skipped.count }
}
test('the shortcut counts, saves a bold driver about two seconds, and a slow one little', () => {
  const road = bends(false), bold = bends(true), slow = bends(true, 230)
  if (process.env.TELL) console.log({ road, bold, slow })
  assert.ok(!road.crashed && !bold.crashed && !slow.crashed)
  assert.equal(bold.missed + slow.missed, 0, 'the game does not take it for a cut')
  assert.ok(road.time - bold.time > 1.5 && road.time - bold.time < 2.7, `saves ${(road.time - bold.time).toFixed(2)} s`)
  assert.ok(road.time - slow.time < 1, `saves a slow car ${(road.time - slow.time).toFixed(2)} s`)
})

test('there is one long straight, wide enough to pass on, and four cars fit on the grid', () => {
  const heading = i => Math.atan2(points[(i + 1) % n][1] - points[i % n][1], points[(i + 1) % n][0] - points[i % n][0])
  const runs = []
  for (let i = 0, from = 0; i < n; i++) if (Math.abs(turned(heading(i + 1) - heading(i))) > .05) { runs.push([i - from, from]); from = i + 1 }
  const [longest] = runs.toSorted((a, b) => b[0] - a[0])
  assert.ok(longest[0] * 21.8 > 2400, 'the longest straight is ' + (longest[0] * 21.8 / metre).toFixed(1) + ' m')
  assert.ok(Array.from({ length: longest[0] }, (_, i) => nursery.edges[longest[1] + i]).every(edge => edge > 110))
  const { world } = nurserySession(), { start } = nursery.track
  for (const back of [0, 60]) for (const side of [-45, 45]) {
    const car = garageCar(world, start.x - back, start.y + side, 0, start.z)
    assert.ok(Math.abs(car.z - start.z) < 1)
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(body(car), s)))
  }
})
