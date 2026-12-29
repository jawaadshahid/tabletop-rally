import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses } from '../src/courses.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { garden, gardenSession } from '../src/garden/garden-course.ts'
import { shutIn } from '../src/garden/unstick.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/games/build-garden.mjs has them. */
const plan = (x, y) => [(x - 4.375) * metre, (y - 3.385) * metre]
const { points } = garden.track, n = points.length

/**
 * Drives laps along a line `off` units to one side of the middle (kept inside the road). `wild` drivers wander, boost at random
 * and back out when they are stopped.
 */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = gardenSession(), { state, course } = session, { car } = state, crashes = []
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const most = wild ? wild : garden.edges[Math.floor(at) % n] - 16, side = Math.max(-most, Math.min(most, aside))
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

test('the Garden is one of the game’s tracks, and its preview page stays out of the build', () => {
  const { garden: course } = courses
  assert.equal(course.name, 'Garden')
  assert.ok(course.levels && course.points.length === n)
  assert.doesNotMatch(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /garden/i)
})

test('the Garden track file is what its generator writes', () => {
  const files = ['../src/assets/garden/garden-track.json', '../art/garden/garden-layout.json'].map(path => new URL(path, import.meta.url)), before = files.map(file => readFileSync(file, 'utf8'))
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/garden/build-garden.mjs', import.meta.url))])
  files.forEach((file, i) => assert.equal(readFileSync(file, 'utf8'), before[i]))
})

test('the lap is 40 to 53 m long, from under the lawn up to the tree house', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 40 && length < 53, length + ' m')
  for (const level of [-.17, 0, .06, .08, .62, .8, 1.1]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 15, 'level ' + level)
})

test('laps count down the middle, along both edges, slowly and on boost, without a crash', () => {
  for (const how of [{ laps: 2, seconds: 200 }, { off: 55 }, { off: -55 }, { top: 300 }, { top: 200 }, { boost: true }]) {
    const { state, crashes, time } = drive(how)
    assert.equal(state.laps, how.laps ?? 1, `${JSON.stringify(how)}: ${state.missed ?? state.nextGate} after ${time.toFixed(0)} s`)
    assert.deepEqual(crashes, [], JSON.stringify(how))
    assert.equal(state.recoveries, 0, JSON.stringify(how) + ' never has to be put back')
    if (how.laps) assert.ok(state.last > 50 && state.last < 95, 'lap of ' + state.last)
  }
})

test('careless drivers who wander over the edges, crash and back out still get round', () => {
  let crashes = 0
  for (let seed = 1; seed <= 16; seed++) {
    const run = drive({ wild: 130, seed, seconds: 220 })
    crashes += run.crashes.length
    assert.equal(run.state.laps, 1, `driver ${seed}: ${run.state.missed ?? run.state.nextGate}`)
  }
  assert.ok(crashes > 3, 'they are careless enough to crash')
})

/** Sends a car off the road at every fifth point that `which` picks, to both sides. Returns how many crashed. */
function sendOff(which, floor) {
  const session = gardenSession(), { state, course, world } = session, { car } = state
  let falls = 0
  for (let i = 0; i < n; i += 5) {
    if (!which(points[i], i)) continue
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
      const where = `off point ${i}, side ${side}`
      assert.ok(car.phase === 'surface' && car.z > floor, `${where}: ${car.phase} at height ${car.z}`)
      assert.ok(turned((state.sample - i) * 2 * Math.PI / n) < .2, `${where}: put on from ${i} to ${state.sample}`)
      assert.ok(Math.abs((world.support(car.x, car.y, car.z)?.height ?? -99) - car.z) < 2, where)
    }
  }
  return falls
}
test('a car that falls off the climb, the tree house, the trampoline, the table or the slide comes back, no further on', () => {
  const falls = sendOff(p => p[2] > 120, 0)
  assert.ok(falls > 40, falls + ' falls')
})
test('a car that goes into the pond is put back on the way over it, no further on', () => {
  const [from, to] = [plan(3.8, 1.84), plan(3, 2.9)].map(([x, y]) => gardenSession().course.locate(x, y, .03 * metre).sample)
  const falls = sendOff((_, i) => i > from && i < to, -1)
  assert.ok(falls > 8, falls + ' falls')
})

test('the ant nest is a smooth way down and up, wide enough to pass in, and cannot be left but by its two ends', () => {
  const { world, course } = gardenSession(), nest = points.map((p, i) => i).filter(i => points[i][2] < -1)
  for (const i of nest) {
    const next = points[(i + 1) % n], slope = Math.abs(next[2] - points[i][2]) / Math.hypot(next[0] - points[i][0], next[1] - points[i][1])
    assert.ok(slope < .3, 'slope ' + slope)
    assert.ok(garden.edges[i] > 85)
    const p = course.pose(i)
    for (const side of [-1, 1]) {
      const reach = garden.edges[i] + 16, x = p.x - Math.sin(p.heading) * reach * side, y = p.y + Math.cos(p.heading) * reach * side
      assert.ok(world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: p.z + 2, z1: p.z + 12, halfX: 8, halfY: 8, cos: 1, sin: 0 }, s)), `no wall at point ${i}, side ${side}`)
    }
  }
})

test('Recover finds a safe spot close behind from anywhere on the lap', () => {
  const session = gardenSession(), { state, course, world } = session
  for (let i = 0; i < n; i += 5) {
    const before = state.recoveries
    assert.ok(session.recoverNear(i), 'nowhere from ' + i)
    assert.equal(state.recoveries, before + 1)
    const back = ((i - state.sample) % n + n) % n
    assert.ok(back < 70, `from ${i} back ${back}`)
    const { car } = state, body = { x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) }
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(body, s)), 'inside something at ' + course.pose(i).x)
  }
})

test('no gap beside the road on the ground lets a car out: no cutting across the lawn, and nowhere to get lost', () => {
  const { world } = gardenSession(), step = 7, seen = new Set(), low = points.map((p, i) => [...p, garden.edges[i]]).filter(p => Math.abs(p[2]) < 50)
  // Turned every way, for slits that run at a slant, and well narrower than a car, 20 units: one that keeps pushing squeezes through a tight one.
  const ways = Array.from({ length: 6 }, (_, k) => ({ halfX: 7, halfY: 7, cos: Math.cos(k * Math.PI / 12), sin: Math.sin(k * Math.PI / 12) }))
  const next = low.filter(p => Math.abs(p[2]) < 2).map(p => [Math.round(p[0] / step), Math.round(p[1] / step)]), outside = new Set()
  while (next.length) {
    const [i, j] = next.pop(), key = i + ',' + j, x = i * step, y = j * step
    if (seen.has(key)) continue
    seen.add(key)
    // The pond and the bushes put a car back.
    const under = world.support(x, y, 3)
    if (Math.abs(under?.height ?? -99) > 7 || under.kind === 'pit' || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    const near = world.solidsNear(x, y)
    if (near.length && ways.every(way => near.some(s => boxOverlap({ x, y, z0: 2, z1: 12, ...way }, s)))) continue
    // The foot of the seesaw lies on the lawn too, and so does the pocket behind it, which leads back to the road.
    if (low.every(p => Math.hypot(p[0] - x, p[1] - y) > p[3] + 75) && Math.hypot(garden.shortcut.path[0][0] - x, garden.shortcut.path[0][1] - y) > 150 && garden.shortcut.pocket.every(([px, py, r]) => Math.hypot(px - x, py - y) > r + 22)) outside.add(key)
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 5000, 'the search went round the road')
  assert.equal(outside.size, 0, [...outside].slice(0, 5).map(k => k.split(',').map((v, a) => (v * step / metre + [4.375, 3.385][a]).toFixed(2)).join(' ')).join('; '))
})

test('whoever ends up on a lawn with no way out is soon put back; the road, its edges and the shortcut are left alone', () => {
  // By the sprinkler, below the climb and behind the vegetable beds.
  for (const [x, y] of [[5, 5.6], [4.2, 5.73], [1.2, 4.4], [8.5, 3.2]]) {
    const session = gardenSession(), { car } = session.state, [px, py] = plan(x, y)
    Object.assign(car, garageCar(session.world, px, py, 0, 0))
    assert.ok(shutIn(session, car), `shut in at ${x}, ${y}`)
    let steps = 0
    // It drives round in circles, so that it never counts as jammed.
    for (; !session.state.recoveries && steps < 1200; steps++) session.tick({ left: false, right: false, steering: .6, gas: Math.hypot(car.vx, car.vy) < 120, brake: false })
    assert.ok(steps < 240, `${x}, ${y}: put back after ${steps / 120} s`)
    const at = session.course.locate(car.x, car.y, car.z)
    assert.ok(at.score < garden.edges[Math.floor(at.sample)])
  }
  const session = gardenSession()
  points.forEach(([x, y, z], i) => { for (const off of [-1, 0, 1]) { const { heading } = session.course.pose(i); assert.ok(!shutIn(session, { x: x - Math.sin(heading) * off * garden.edges[i], y: y + Math.cos(heading) * off * garden.edges[i], z }), 'road at ' + i) } })
  for (const [x, y] of [garden.shortcut.path[0], ...garden.shortcut.pocket]) assert.ok(!shutIn(session, { x, y, z: 0 }))
})

test('cutting a bend of the flower bed across the soft soil is slower than its path', () => {
  const across = kind => {
    const { world } = gardenSession(), [x, y] = kind === 'path' ? plan(1.7, 5.19) : plan(1.6, 4.2)
    return world.support(x, y, .06 * metre + 2)
  }
  assert.equal(across('path').kind, 'path')
  assert.equal(across('path').grip, 1)
  assert.equal(across('soil').kind, 'soil')
  assert.ok(across('soil').grip < 1)
})

test('the seesaw throws whoever is on its near end as the pigeon lands, which counts and saves about two seconds', () => {
  const { path } = garden.shortcut
  /** From the pond to the rope bridge: seconds, and crashes. */
  const run = (cut, clock = 0) => {
    const top = 435, aside = 0
    const session = gardenSession(), { state, course } = session, { car } = state
    const from = course.locate(...plan(3, 2.6), 16).sample, to = course.locate(...plan(.55, 2.3), .9 * metre).sample
    session.startAt((from - course.finishSample + n) % n / n)
    Object.assign(car, { vx: Math.cos(car.heading) * 300, vy: Math.sin(car.heading) * 300 })
    session.hazards.clock.time = clock
    state.nextGate = course.gates.findIndex(gate => gate.label === 'the tree house')
    const line = [plan(2.93, 3.14), ...path.map(([x, y], i) => [x, y + (i > 1 ? aside : 0)]), plan(.6, 2.45), plan(.55, 2.1)]
    let time = 0, k = 0, crashed = false
    for (; time < 15 && !crashed && !(state.sample >= to && state.sample < to + 60); time += 1 / 120) {
      const speed = Math.hypot(car.vx, car.vy)
      let aim = course.pose(state.sample + (70 + speed * .16) / 21.8), most = top
      if (cut) {
        while (k < line.length - 1 && Math.hypot(line[k][0] - car.x, line[k][1] - car.y) < 60) k++
        aim = { x: line[k][0], y: line[k][1] }
        if (k < 2) most = Math.min(top, 330)
      } else {
        const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
        most = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435)
      }
      session.tick({ ...idle, steering: limit(turned(Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50 })
      crashed = car.phase === 'crashed'
    }
    return { time, crashed, missed: session.skipped.count, at: [car.x / metre + 4.375, car.y / metre + 3.385, car.z / metre].map(v => v.toFixed(2)).join(' ') }
  }
  const road = run(false)
  assert.ok(!road.crashed, 'road ' + road.at)
  const cuts = Array.from({ length: 40 }, (_, i) => run(true, i / 10)), thrown = cuts.filter(cut => !cut.crashed && road.time - cut.time > 1)
  assert.ok(thrown.length >= 5 && thrown.length <= 16, thrown.length + ' of 40 moments work: it takes timing')
  for (const cut of thrown) {
    assert.equal(cut.missed, 0, 'the game does not take it for a cut')
    assert.ok(road.time - cut.time > 1.4 && road.time - cut.time < 2.7, `saves ${(road.time - cut.time).toFixed(2)} s`)
  }
})

test('there is one long straight, wide enough to pass on, and four cars fit on the grid', () => {
  const heading = i => Math.atan2(points[(i + 1) % n][1] - points[i % n][1], points[(i + 1) % n][0] - points[i % n][0])
  const runs = []
  for (let i = 0, from = 0; i < n; i++) if (Math.abs(turned(heading(i + 1) - heading(i))) > .05) { runs.push([i - from, from]); from = i + 1 }
  const wide = runs.map(([length, from]) => Array.from({ length }, (_, i) => garden.edges[(from + i) % n]).filter(edge => edge > 110).length * 21.8)
  assert.ok(Math.max(...wide) > 1900, 'the longest wide straight is ' + (Math.max(...wide) / metre).toFixed(1) + ' m')
  const { world } = gardenSession(), { start } = garden.track
  for (const back of [0, 60]) for (const side of [-45, 45]) {
    const car = garageCar(world, start.x + back, start.y + side, Math.PI, start.z)
    assert.ok(Math.abs(car.z - start.z) < 1)
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: 1, sin: 0 }, s)))
  }
})

test('the artwork was made from the layout as it is now, and no flower stands on the road', () => {
  const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8')), track = { ...read('src/assets/garden/garden-track.json'), ...read('art/garden/garden-layout.json') }, grass = JSON.parse(readFileSync(new URL('../src/assets/garden/garden-grass.json', import.meta.url), 'utf8'))
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
  assert.equal(grass.layout, createHash('sha256').update(JSON.stringify(sorted([track.shapes, track.kinds, track.edges]))).digest('hex').slice(0, 16),
    'run build_garden_art.py again')
  const { points } = track.track
  assert.equal(grass.tufts.length % 4, 0)
  assert.equal(grass.fringe.length % 5, 0)
  for (let at = 0; at < grass.tufts.length; at += 4) { const [x, y] = grass.tufts.slice(at); assert.ok(points.every((p, i) => Math.abs(p[2]) > 40 || Math.hypot(p[0] - x, p[1] - y) > track.edges[i] - 26), `a tuft on the road at ${x} ${y}`) }
  for (const s of track.shapes.filter(s => ['Flower stem', 'Flower row', 'Plant label', 'Bed stone'].includes(s.n))) {
    assert.ok(points.every((p, i) => Math.hypot(Math.max(0, Math.abs(p[0] - s.x) - s.halfX), Math.max(0, Math.abs(p[1] - s.y) - s.halfY)) > track.edges[i]), `${s.n} on the road`)
  }
})
