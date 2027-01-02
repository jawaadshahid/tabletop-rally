import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { madeFrom } from '../src/garage/impacts.ts'
import { living, livingSession } from '../src/living/living-course.ts'
import { matchesGenerator } from './track-generator.mjs'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/living/build-living.mjs has them. */
const plan = (x, y) => [(x - 4.3) * metre, (y - 3.3) * metre]
const { points } = living.track, n = points.length

/**
 * Drives laps along a line `off` units to one side of the middle (kept inside the road). `wild` drivers wander, boost at random
 * and back out when they are stopped.
 */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1, from, until, calm = false } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = livingSession(calm, random), { state, course } = session, { car } = state, crashes = []
  if (from !== undefined) session.startAt((from - course.finishSample + n) % n / n)
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (until !== undefined && state.sample >= until && state.sample < until + 30) break
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const most = wild ? wild : Math.max(0, living.edges[Math.floor(at) % n] - 30), side = Math.max(-most, Math.min(most, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const [tight, bend, easy] = wild ? [270, 340, 400] : [230, 300, 380], limitSpeed = Math.min(top, sharp > 1.5 ? tight : sharp > 1 ? bend : sharp > .6 ? easy : top)
    slow = wild && speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < limitSpeed, brake: speed > limitSpeed + 60, boost: eager && sharp < .3 && speed < 600 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push([car.x, car.y, car.z].map(Math.round))
    was = car.phase
  }
  return { session, state, time, crashes }
}

test('the game knows the Living Room by the same road, and its lab page stays out of the build', () => {
  const { living: course } = courses
  assert.equal(course.points.length, n)
  assert.ok(course.points.every((p, i) => Math.hypot(p.x - points[i][0], p.y - points[i][1]) < 1e-6))
  assert.ok([0, 100.5, n - 1].every(at => course.widthAt(at) === living.edges[Math.floor(at)]))
  assert.doesNotMatch(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /living\.html/)
})

test('the Living Room track file is what its generator writes', () => {
  matchesGenerator('living', ['src/assets/living/living-track.json'])
})

test('the lap is a little shorter than the Kitchen\'s, on seven levels from the floor to the piano', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 35 && length < 42, length + ' m')
  for (const level of [0, .06, .45, .62, .72, .5, .536]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 12, 'level ' + level)
})

// The layout by itself. test/living-hazards.test.mjs has laps with the hazards, at every point of their cycle.
test('laps count down the middle, along both edges, slowly and on boost, without a crash', () => {
  for (const how of [{ laps: 2, seconds: 200 }, { off: 45 }, { off: -45 }, { top: 300 }, { boost: true }]) {
    const { state, crashes, time } = drive({ ...how, calm: true })
    assert.equal(state.laps, how.laps ?? 1, `${JSON.stringify(how)}: ${state.missed ?? state.nextGate} after ${time.toFixed(0)} s`)
    assert.deepEqual(crashes, [], JSON.stringify(how))
    if (how.laps) assert.ok(state.last > 50 && state.last < 80, 'lap of ' + state.last)
  }
})

test('careless drivers who wander over the edges, crash and back out still get round', () => {
  let crashes = 0
  for (let seed = 1; seed <= 16; seed++) {
    const run = drive({ wild: 130, seed, seconds: 240 })
    crashes += run.crashes.length
    assert.equal(run.state.laps, 1, `driver ${seed}: ${run.state.missed ?? run.state.nextGate} at ${Math.round(run.state.sample)}`)
  }
  assert.ok(crashes > 3, 'they are careless enough to crash')
})

test('a car that drives off the table, the plank, the sofa, the piano or the sideboard crashes and comes back up there, no further on', () => {
  const session = livingSession(true), { state, course, world } = session, { car } = state
  let falls = 0
  for (let i = 0; i < n; i += 9) {
    if (points[i][2] < 120) continue
    for (const side of [-1, 1]) {
      const p = course.pose(i)
      session.startAt(((i - course.finishSample + n) % n) / n)
      const heading = p.heading + side * 1.2
      Object.assign(car, { heading, vx: 300 * Math.cos(heading), vy: 300 * Math.sin(heading) })
      let crashed = false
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
  const session = livingSession(true), { state, course, world } = session
  for (let i = 0; i < n; i += 5) {
    const before = state.recoveries
    assert.ok(session.recoverNear(i), 'nowhere from ' + i)
    assert.equal(state.recoveries, before + 1)
    const back = ((i - state.sample) % n + n) % n
    assert.ok(back < 48, `from ${i} back ${back}`)
    const { car } = state, body = { x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) }
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(body, s)), 'inside something at ' + course.pose(i).x)
  }
})

/** Is this spot past the edge of the road at its nearest point, on a side where that edge is tape? */
const overTape = (x, y, low) => {
  const [i, away] = low.reduce((best, p) => { const d = Math.hypot(p[0] - x, p[1] - y) - p[3]; return d < best[1] ? [p[4], d] : best }, [0, Infinity])
  const p = points[i], q = points[(i + 1) % n], left = (y - p[1]) * (q[0] - p[0]) - (x - p[0]) * (q[1] - p[1]) < 0
  return away > 0 && living.kinds[i][left ? 0 : 1] === 'T'
}

test('the only ways off the road on the floor are over the tape and on to the footrest: no gap between the objects lets a car out', () => {
  const { world } = livingSession(), step = 7, seen = new Set(), low = points.map((p, i) => [...p, living.edges[i], i]).filter(p => p[2] < 40)
  const next = low.filter(p => p[2] < 2).map(p => [Math.round(p[0] / step), Math.round(p[1] / step)]), outside = new Set()
  const rest = living.hazards.footrest, vacuum = living.hazards.vacuum
  const beside = ([ax, ay], [bx, by], x, y) => { const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) }
  /** Where the layout keeps the floor clear on purpose: the footrest and the way on to it, and where the vacuum goes. */
  const meant = (x, y) => Math.abs(x - rest.x) < rest.halfX + 20 && y > rest.y - rest.halfY - 20 && y < rest.y + rest.halfY + 360 ||
    vacuum.path.some((a, i) => beside(a, vacuum.path[(i + 1) % vacuum.path.length], x, y) < vacuum.radius + 14)
  while (next.length) {
    const [i, j] = next.pop(), key = i + ',' + j, x = i * step, y = j * step
    if (seen.has(key)) continue
    seen.add(key)
    // Something a car wide, whichever way it points.
    if (Math.abs((world.support(x, y, 3)?.height ?? -99)) > 7 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    if (world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 10.5, halfY: 10.5, cos: 1, sin: 0 }, s))) continue
    if (overTape(x, y, low) || meant(x, y)) continue
    if (low.every(p => Math.hypot(p[0] - x, p[1] - y) > p[3] + 75)) outside.add(key)
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 5000, 'the search went round the road')
  assert.equal(outside.size, 0, [...outside].slice(0, 5).join(' '))
})

test('the road is made of tape, objects, drops and furniture, and nothing stands on the tape', () => {
  const sides = living.kinds.join(''), share = kind => (sides.split(kind).length - 1) / sides.length
  assert.ok(share('T') > .2 && share('T') < .4 && share('H') < .45 && share('D') > .2 && share('W') < .15, ['T', 'H', 'D', 'W'].map(share).join(' '))
  const { world } = livingSession()
  for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
    if (living.kinds[i][side < 0 ? 0 : 1] !== 'T' || points[i][2] > 20) continue
    const p = points[i], q = points[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), off = side * (living.edges[i] - 14)
    const x = p[0] - (q[1] - p[1]) / l * off, y = p[1] + (q[0] - p[0]) / l * off
    assert.ok(!world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 3, z1: 12, halfX: 9, halfY: 9, cos: 1, sin: 0 }, s)), `point ${i}, side ${side}`)
  }
})

test('nothing that lines the road comes twice: every hard edge is a row of one-off things, each with something to hit and a sound', () => {
  const runs = living.shapes.filter(s => s.n === 'Edge run'), small = living.shapes.filter(s => s.n === 'Edge block')
  const names = [...runs.map(s => s.kind), ...small.map(s => s.thing)]
  assert.ok(runs.length > 20 && small.length > 8, `${runs.length} long things, ${small.length} small ones`)
  assert.equal(new Set(names).size, names.length, names.filter((name, i) => names.indexOf(name) !== i).join(', ') + ' twice')
  assert.ok(names.every(Boolean), 'each has a name')
  for (const run of runs) {
    const solid = living.track.colliders.filter(c => c.name === 'Edge ' + run.kind)
    assert.ok(solid.length >= run.path.length - 1, run.kind + ' is solid all along')
    assert.ok(madeFrom('Edge ' + run.kind), run.kind + ' has a sound')
    // Its line stays off the road: the nearest point of the middle is further away than the road is wide there.
    for (const [x, y] of run.path) {
      const near = points.reduce((best, p, i) => Math.abs(p[2] - run.z0) < 60 && Math.hypot(p[0] - x, p[1] - y) < best[0] ? [Math.hypot(p[0] - x, p[1] - y), i] : best, [Infinity, 0])
      assert.ok(near[0] > living.edges[near[1]] + 2, `${run.kind} at ${x}, ${y}`)
    }
  }
  // Nothing else in the layout is there more than once but what a piece of furniture is made of, or what belongs in numbers.
  const many = new Set(['Sofa arm', 'Seat cushion', 'Back cushion', 'Side table leg', 'Piano leg', 'Black key', 'Coffee table leg', 'Armchair arm', 'Candlestick', 'Hearth kerb', 'Skirting', 'Rug fringe'])
  const counts = new Map()
  for (const s of living.shapes) if (s.k !== 'sheet' && !/^(Edge|Popcorn|Wool|Toboggan|Guitar case|Flat pack|Music book|Pillow)/.test(s.n)) counts.set(s.n, (counts.get(s.n) ?? 0) + 1)
  assert.deepEqual([...counts].filter(([name, count]) => count > 1 && !many.has(name)).map(([name]) => name), [])
})

test('a car may cross the tape and come back, but one that cuts over the rug to a later stretch goes back to where it left', () => {
  /** Drives from one place on the lap straight at others, over whatever is between. */
  const go = (from, ...aims) => {
    const session = livingSession(true), { state, course } = session, { car } = state
    session.startAt((from - course.finishSample + n) % n / n)
    state.nextGate = course.gates.findIndex(gate => course.ahead(gate.sample) > course.ahead(from))
    let k = 0
    for (const [x, y] of aims) for (const end = k + 120 * 14; k < end && Math.hypot(x - car.x, y - car.y) > 30 && !session.skipped.count; k++) {
      const wrong = turned(Math.atan2(y - car.y, x - car.x) - car.heading), speed = Math.hypot(car.vx, car.vy)
      session.tick({ ...idle, steering: limit(wrong * 3), gas: speed < 220, brake: speed > 260 })
    }
    for (let i = 0; i < 60; i++) session.tick(idle)
    return { skipped: session.skipped.count, sample: state.sample, recoveries: state.recoveries }
  }
  const at = (x, y) => livingSession().course.locate(...plan(x, y), 0).sample
  // Out over the front tape, on along the bare boards, and in again.
  const out = go(at(6, 5.9), plan(5.8, 6.3), plan(4.6, 6.3), plan(4.2, 5.9))
  assert.equal(out.skipped + out.recoveries, 0)
  assert.ok(Math.abs(out.sample - at(4.2, 5.9)) < 8, 'it is on its way again: ' + out.sample)
  // From the rug's left side straight over the rug to its right side, past the whole of its front.
  const cut = go(at(2.85, 3.3), plan(3.4, 3), plan(4.6, 4.6), plan(6.4, 5), plan(6.6, 4.6))
  assert.equal(cut.skipped, 1, 'at ' + cut.sample)
  assert.ok(Math.abs(cut.sample - at(2.85, 3.3)) < 45, 'put back at ' + cut.sample)
})

test('there is one long straight along the front, wide enough to pass on, and four cars fit on the grid', () => {
  const heading = i => Math.atan2(points[(i + 1) % n][1] - points[i % n][1], points[(i + 1) % n][0] - points[i % n][0])
  const runs = []
  // Counted from the hearth, so that the start line does not cut the straight in two.
  const hearth = 400
  for (let i = hearth, from = hearth; i < n + hearth; i++) if (Math.abs(turned(heading(i + 1) - heading(i))) > .05) { runs.push([i - from, from]); from = i + 1 }
  const [longest] = runs.filter(([, from]) => [0, 10, 20].every(k => Math.abs(points[(from + k) % n][2] - points[from % n][2]) < 1)).toSorted((a, b) => b[0] - a[0])
  assert.equal(points[longest[1] % n][2], 0, 'it is on the floor')
  assert.ok(longest[0] * 21.8 > 3000, 'the longest straight is ' + (longest[0] * 21.8 / metre).toFixed(1) + ' m')
  assert.ok(Array.from({ length: longest[0] }, (_, i) => living.edges[(longest[1] + i) % n]).filter(edge => edge > 130).length * 21.8 > 2600)
  const { world } = livingSession(), { start } = living.track
  for (const back of [0, 60]) for (const side of [-45, 45]) {
    const car = garageCar(world, start.x + back, start.y + side, Math.PI, start.z)
    assert.ok(Math.abs(car.z - start.z) < 2)
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: 1, sin: 0 }, s)))
  }
})

test('the artwork was built from this layout, its light covers the lap, and the files stay within the Living Room\'s download budget', () => {
  const folder = new URL('../src/assets/living/', import.meta.url), read = name => JSON.parse(readFileSync(new URL(name, folder), 'utf8'))
  const { layout, every, light } = read('living-light.json'), data = read('living-track.json')
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
  const mark = createHash('sha256').update(JSON.stringify(sorted(['shapes', 'kinds', 'edges'].map(key => data[key])))).digest('hex').slice(0, 16)
  assert.equal(layout, mark, 'run art/living/build_living_art.py')
  assert.equal(light.length, Math.ceil(n / every))
  assert.ok(light.flat().every(v => v > .02 && v < 6))
  // What one driver downloads: a phone has files of its own in place of the full ones, and nobody has both. The Kitchen's budget: 9.5 MB.
  const names = readdirSync(folder), small = /-phone(?=\.)/, kept = { 'a large screen': name => !small.test(name), 'a phone': name => !names.includes(name.replace('.', '-phone.')) }
  for (const [who, has] of Object.entries(kept)) {
    const weight = names.filter(has).reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0) / 1e6
    assert.ok(weight < 9.5, `${weight.toFixed(2)} MB on ${who} is over the Living Room's 9.5 MB`)
  }
})

test('every slope has room over it for a car, all the way up', () => {
  const { world } = livingSession()
  for (const [i, [x, y, z]] of points.entries()) assert.ok((world.support(x, y, z + 7, 48)?.height ?? z) < z + 7, `point ${i} at ${x}, ${y}, ${z} has something low over it`)
})
