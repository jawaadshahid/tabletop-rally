import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses } from '../src/courses.ts'
import { restartCar } from '../server/laps.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { bathroom, bathroomSession } from '../src/bathroom/bathroom-course.ts'
import { cycle } from '../src/bathroom/hazards.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/bathroom/build-bathroom.mjs has them. */
const plan = (x, y) => [(x - 3.2) * metre, (y - 2.6) * metre]
const { points } = bathroom.track, n = points.length
const bodyOf = car => ({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) })
const inside = (p, x, y) => p.reduce((odd, a, i) => { const b = p[(i + 1) % p.length]; return (a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0] ? !odd : odd }, false)
/** How far round the lap a spot on the road is, 0 to 1, for startAt. */
const partOf = (course, sample) => ((sample - course.finishSample + n) % n) / n

/** Drives laps along a line `off` units to one side of the middle, kept inside the road. `wild` drivers wander, boost at random and back out when stopped. */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1, clock = 0 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = bathroomSession(), { state, course } = session, { car } = state, crashes = []
  session.hazards.clock.time = clock
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const most = wild || bathroom.edges[Math.floor(at) % n] - 16, side = Math.max(-most, Math.min(most, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const [tight, bend, easy] = wild ? [270, 340, 400] : [230, 300, 380], limitSpeed = Math.min(top, sharp > 1.5 ? tight : sharp > 1 ? bend : sharp > .6 ? easy : top)
    slow = wild && speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < limitSpeed, brake: speed > limitSpeed + 60, boost: eager && sharp < .3 && speed < 600 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push([car.x / metre + 3.2, car.y / metre + 2.6, car.z / metre].map(v => +v.toFixed(2)))
    was = car.phase
  }
  return { session, state, time, crashes }
}

test('the game knows the Bathroom by the same road, and its lab page stays out of the build', () => {
  const { bathroom: course } = courses
  assert.equal(course.points.length, n)
  assert.ok(course.points.every((p, i) => Math.hypot(p.x - points[i][0], p.y - points[i][1]) < 1e-6))
  assert.ok([0, 100.5, n - 1].every(at => course.widthAt(at) === bathroom.edges[Math.floor(at)]))
  assert.doesNotMatch(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /bathroom\.html/)
})

test('the Bathroom track file is what its generator writes', () => {
  const file = new URL('../src/assets/bathroom/bathroom-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/bathroom/build-bathroom.mjs', import.meta.url))])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the lap is 40 to 53 m long, on five levels', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 40 && length < 53, length + ' m')
  for (const level of [0, .42, .52, .78, .88]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 4).length > 8, 'level ' + level)
})

test('laps count down the middle, along both edges, slowly and on boost, without a crash', () => {
  for (const how of [{ laps: 2, seconds: 200 }, { off: 55 }, { off: -55 }, { top: 300 }, { boost: true }]) {
    const { session, state, crashes, time } = drive(how)
    assert.equal(state.laps, how.laps ?? 1, `${JSON.stringify(how)}: ${state.missed ?? state.nextGate} after ${time.toFixed(0)} s, ${JSON.stringify(crashes)}`)
    assert.deepEqual(crashes, [], JSON.stringify(how))
    assert.equal(session.skipped.count, 0, 'nothing taken for a cut')
    if (how.laps) assert.ok(state.last > 50 && state.last < 95, 'lap of ' + state.last)
  }
})

test('whenever the hazards run, a driver who pays them no attention gets round, with a mishap or two at most', () => {
  const times = []
  for (let k = 0; k < 12; k++) {
    const { state, crashes, time } = drive({ clock: k * cycle / 12, off: [0, 40, -40][k % 3] })
    assert.equal(state.laps, 1, `clock ${k}: ${state.missed ?? state.nextGate}, ${JSON.stringify(crashes)}`)
    assert.ok(crashes.length <= 2, `clock ${k}: ${JSON.stringify(crashes)}`)
    times.push(time)
  }
  assert.ok(Math.max(...times) - Math.min(...times) < 14, 'no moment ruins a lap: ' + times.map(t => t.toFixed(1)))
})

test('careless drivers who wander over the edges, crash and back out still get round', () => {
  let crashes = 0
  for (let seed = 1; seed <= 16; seed++) {
    const run = drive({ wild: 130, seed, seconds: 240 })
    crashes += run.crashes.length
    assert.equal(run.state.laps, 1, `driver ${seed}: ${run.state.missed ?? run.state.nextGate}, ${JSON.stringify(run.crashes)}`)
  }
  assert.ok(crashes > 3, 'they are careless enough to crash')
})

/** Puts a car down here, going this way, and waits until it is back on the road. */
function fall(session, from, place) {
  const { state, course } = session, { car } = state
  assert.ok(session.recoverNear(from))
  const placed = state.sample
  Object.assign(car, place)
  let crashed = false, time = 0
  for (; time < 8 && !(crashed && car.phase === 'surface'); time += 1 / 120) {
    session.tick(idle)
    crashed ||= car.phase === 'crashed'
  }
  return { crashed, time, placed }
}

test('a car in the bath water is back on the near side within three seconds, and gains nothing', () => {
  const session = bathroomSession(), { state, course } = session, { car } = state, [nearSide] = plan(1.83, 0)
  for (const [x, y] of [[1.5, .12], [1.5, .7], [1.4, .95], [.95, .12], [.95, .7], [.85, .95]]) {
    const [px, py] = plan(x, y), run = fall(session, course.locate(...plan(1.9, .4), .52 * metre).sample, { x: px, y: py, z: .53 * metre, vx: 0, vy: 0, phase: 'fall' })
    assert.ok(run.crashed && car.phase === 'surface', `${x}, ${y}: ${car.phase}`)
    assert.ok(run.time < 3, `${x}, ${y} takes ${run.time.toFixed(1)} s`)
    assert.ok(car.x > nearSide && car.z > .5 * metre, `${x}, ${y}: back at ${(car.x / metre + 3.2).toFixed(2)}`)
  }
})

test('both sides of the toilet seat are a way round, and the bowl gives a car back before it', () => {
  for (const side of [-1, 1]) {
    const session = bathroomSession(), { state, course } = session, { car } = state
    session.startAt(partOf(course, course.locate(...plan(2.55, 1.5), .3 * metre).sample))
    state.nextGate = course.gates.findIndex(g => g.label === 'the toilet')
    session.hazards.clock.time = 4.8       // between flushes; bathroom-hazards.test.mjs has the rest
    const line = [[2.55, 1.2], [2.59 + side * .24, 1.05], [2.59 + side * .27, .86], [2.59 + side * .24, .62], [2.84, .57], [3.3, .57], [4, .6]].map(p => plan(...p))
    for (let i = 0, k = 0; i < 1200 && k < line.length; i++) {
      const [x, y] = line[k], speed = Math.hypot(car.vx, car.vy)
      if (Math.hypot(x - car.x, y - car.y) < 22) { k++; continue }
      session.tick({ ...idle, steering: limit(turned(Math.atan2(y - car.y, x - car.x) - car.heading) * 3), gas: speed < 170, brake: speed > 220 })
      assert.notEqual(car.phase, 'crashed', `side ${side} at ${(car.x / metre + 3.2).toFixed(2)}, ${(car.y / metre + 2.6).toFixed(2)}`)
    }
    assert.ok(Math.abs(car.z - .78 * metre) < 8, `side ${side} reaches the vanity: ${car.z}`)
    assert.equal(course.gates[state.nextGate].label, 'the sink', 'and it counts')
  }
  const session = bathroomSession(), { state, course } = session, { car } = state, [x, y] = plan(2.59, .86)
  const run = fall(session, course.locate(...plan(2.55, 1.3), .4 * metre).sample, { x, y, z: .42 * metre, vx: 0, vy: 0, phase: 'fall' })
  assert.ok(run.crashed && run.time < 3 && car.phase === 'surface')
  assert.ok(turned((state.sample - run.placed) * 2 * Math.PI / n) <= .01 && car.z > .2 * metre, 'back just before the bowl')
})

test('nobody up on the toilet, the vanity or the bath is told they are off the course', () => {
  const session = bathroomSession(), { state, course, world } = session, { car } = state
  const stand = (x, y, z) => {
    session.startAt(.5)
    Object.assign(car, garageCar(world, x, y, 0, z))
    state.sample = course.locate(x, y, z).sample
    session.tick(idle)
    return car.phase === 'surface' || car.phase === 'landed'
  }
  let tried = 0
  for (let x = .05; x < 6.4; x += .05) for (let y = .05; y < 1.3; y += .05) for (const from of [.95, .6, .47]) {
    const [px, py] = plan(x, y), ground = world.support(px, py, from * metre)
    if (!ground || ground.height < 100 || ground.kind === 'pit' || !stand(px, py, ground.height)) continue
    tried++
    assert.ok(!state.lost, `told off at ${x.toFixed(2)}, ${y.toFixed(2)}, ${(car.z / metre).toFixed(2)} up`)
  }
  assert.ok(tried > 1000, 'tried ' + tried)
  // The left of the seat, where a driver was told to use Recover.
  assert.ok(stand(...plan(2.35, .6), .42 * metre) && !state.lost)
})

test('nothing catches a car at the top of the plank, wherever and however it comes up', () => {
  for (const boost of [false, true]) for (const turn of [-.25, 0, .25]) for (let y = .46; y < .69; y += .02) {
    const session = bathroomSession(), { car } = session.state, { world, course } = session, [x, py] = plan(3.6, y), top = plan(3.82, 0)[0], over = plan(4.05, 0)[0]
    session.startAt(.5)
    Object.assign(car, garageCar(world, x, py, 0, world.support(x, py, .75 * metre).height))
    session.state.sample = course.locate(car.x, car.y, car.z).sample
    let turnedYet = false, lost = 0, seconds = 0
    for (; car.x < over && seconds < 3; seconds += 1 / 120) {
      if (!turnedYet && car.x > top) {
        turnedYet = true
        const speed = Math.hypot(car.vx, car.vy)
        Object.assign(car, { heading: car.heading + turn, vx: speed * Math.cos(car.heading + turn), vy: speed * Math.sin(car.heading + turn) })
      }
      const speed = Math.hypot(car.vx, car.vy)
      session.tick({ ...idle, gas: true, boost })
      // Only the lip: along its left side stands the front of the shelf, and a car may scrape that.
      if (y > .53) lost = Math.max(lost, speed - Math.hypot(car.vx, car.vy))
    }
    assert.ok(seconds < 3 && lost < 30, `from ${y.toFixed(2)}, turned ${turn}, boost ${boost}: ${seconds.toFixed(1)} s, lost ${lost.toFixed()}`)
  }
})

test('no car slips under the shelf from the plank, the basin or the ramp behind the toothbrush', () => {
  for (const [x, y, z] of [[3.1, .5, .5], [3.4, .5, .63], [3.7, .5, .74], [4.2, .5, .8], [5.32, .5, .8], [5.4, .48, .82], [5.5, .48, .85], [5.6, .48, .87]]) for (const heading of [-.4, -.8, -1.57, -2.3, -2.8]) {
    const session = bathroomSession(), { car } = session.state, { world, course } = session, [px, py] = plan(x, y)
    session.startAt(.5)
    Object.assign(car, garageCar(world, px, py, heading, world.support(px, py, z * metre).height), { vx: 250 * Math.cos(heading), vy: 250 * Math.sin(heading) })
    session.state.sample = course.locate(car.x, car.y, car.z).sample
    for (let k = 0; k < 100; k++) {
      session.tick({ ...idle, gas: true })
      const up = car.y < plan(0, .42)[1] && car.x > plan(2.98, 0)[0] ? .86 : 0
      assert.ok(car.phase !== 'crashed' && car.z > up * metre, `from ${x}, ${y} at ${heading}: under the shelf at ${(car.x / metre + 3.2).toFixed(2)}`)
    }
  }
})

test('a car that stops anywhere in the basin can drive out', () => {
  for (const [x, y] of [[4.84, .78], [4.6, .78], [5.05, .78], [4.84, .6], [4.84, .96]]) for (const heading of [0, 1.5, 3, -1.5]) {
    const session = bathroomSession(), { car } = session.state, [px, py] = plan(x, y)
    session.recoverNear(session.course.locate(...plan(4.3, .78), .78 * metre).sample)
    Object.assign(car, { x: px, y: py, z: session.world.support(px, py, .78 * metre).height, heading, vx: 0, vy: 0 })
    let i = 0, slow = 0, back = 0
    for (; i < 1200 && car.phase === 'surface' && car.x < plan(5.4, 0)[0]; i++) {
      const [ax, ay] = plan(5.6, .78)
      const steering = limit(turned(Math.atan2(ay - car.y, ax - car.x) - car.heading) * 3)
      // Nose against the wall: back off, as a driver would.
      slow = Math.hypot(car.vx, car.vy) < 20 && back <= 0 ? slow + 1 : 0
      if (slow > 60) back = 80
      session.tick(back-- > 0 ? { ...idle, brake: true, steering: -steering } : { ...idle, steering, gas: true })
    }
    assert.ok(car.x >= plan(5.4, 0)[0], `from ${x}, ${y} facing ${heading}: ${car.phase} at ${(car.x / metre + 3.2).toFixed(2)}, ${(car.y / metre + 2.6).toFixed(2)}`)
  }
})

test('a car that drives off any edge crashes and comes back up there, no further on', () => {
  const session = bathroomSession(), { state, course, world } = session, { car } = state
  let falls = 0
  for (let i = 0; i < n; i += 4) {
    if (points[i][2] < 120) continue
    for (const side of [-1, 1]) {
      const p = course.pose(i), heading = p.heading + side * 1.2
      session.startAt(partOf(course, i))
      Object.assign(car, { heading, vx: 300 * Math.cos(heading), vy: 300 * Math.sin(heading) })
      let crashed = false
      for (let k = 0; k < 120 * 9 && !(crashed && car.phase === 'surface'); k++) {
        session.tick({ ...idle, gas: !crashed && k < 150 })
        crashed ||= car.phase === 'crashed'
      }
      if (!crashed) continue
      falls++
      const where = `off point ${i}, side ${side}`
      assert.ok(car.phase === 'surface' && car.z > 40, `${where}: ${car.phase} at height ${car.z}`)
      assert.ok(turned((state.sample - i) * 2 * Math.PI / n) < .2, `${where}: put on from ${i} to ${state.sample}`)
      assert.ok(Math.abs((world.support(car.x, car.y, car.z)?.height ?? -99) - car.z) < 2, where)
    }
  }
  assert.ok(falls > 25, falls + ' falls')
})

test('wherever the road runs under something, that fades', () => {
  const roofs = bathroom.shapes.filter(s => s.roof)
  const triangles = bathroom.track.surfaces.flatMap(({ tris: t }) => Array.from({ length: t.length / 9 }, (_, i) => [0, 3, 6].map(k => t.slice(9 * i + k, 9 * i + k + 3))))
  let under = 0
  for (const [x, y, z] of points) {
    if (!triangles.some(t => t.every(p => p[2] > z + 60) && inside(t, x, y))) continue
    under++
    assert.ok(roofs.some(r => r.z0 > z + 40 && Math.abs(x - r.x) <= r.halfX && Math.abs(y - r.y) <= r.halfY), `${(x / metre + 3.2).toFixed(2)}, ${(y / metre + 2.6).toFixed(2)}`)
  }
  assert.ok(under > 20, under + ' points under something')
})

test('Recover finds a safe spot close behind from anywhere on the lap', () => {
  const session = bathroomSession(), { state, course, world } = session
  for (let i = 0; i < n; i += 5) {
    assert.ok(session.recoverNear(i), 'nowhere from ' + i)
    const back = ((i - state.sample) % n + n) % n, { car } = state
    assert.ok(back < 60, `from ${i} back ${back}`)
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(bodyOf(car), s)), 'inside something at ' + course.pose(i).x)
  }
})

test('every edge of the road is what the track says: tape or the bath mat on open floor, hard objects or a drop', () => {
  const rug = bathroom.shapes.find(s => s.n === 'Runner').p
  const { world } = bathroomSession(), { kinds, edges } = bathroom, floor = { T: 0, H: 0 }, wrong = { T: 0, H: 0, D: 0 }, drops = kinds.join('').split('D').length - 1
  for (let i = 0; i < n; i++) {
    const [x, y, z] = points[i], a = points[(i + n - 1) % n], b = points[(i + 1) % n], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (const side of [0, 1]) {
      const mat = kinds[i][side] === 'R', kind = mat ? 'T' : kinds[i][side], way = side ? 1 : -1, spot = off => [x - (b[1] - a[1]) / length * way * off, y + (b[0] - a[0]) / length * way * off]
      const near = (off, reach) => { const [px, py] = spot(off); return world.solids.some(s => s.z1 >= z + 8 && s.z0 <= z + 10 && boxOverlap({ x: px, y: py, z0: s.z0, z1: s.z1, halfX: reach, halfY: reach, cos: 1, sin: 0 }, s)) }
      assert.ok('THDO'.includes(kind), kind)
      if (mat) assert.ok(inside(rug, x, y), 'the mat is there to follow')
      if (z < 2 && kind in floor) floor[kind]++
      if (kind === 'H' && !near(edges[i] + 12, 50)) wrong.H++
      // Tape lies flat on the floor, with nothing standing on it.
      if (kind === 'T' && (z > 2 || Math.abs((world.support(...spot(edges[i]), z)?.height ?? -99) - z) > 4 || near(edges[i] - 4, 3))) wrong.T++
      if (kind === 'D' && [40, 75, 105].every(off => (world.support(...spot(edges[i] + off), z)?.height ?? -99) > z - 14)) wrong.D++
    }
  }
  assert.ok(floor.T > .35 * (floor.T + floor.H) && floor.H > .25 * (floor.T + floor.H), JSON.stringify(floor))
  assert.ok(wrong.H < .1 * floor.H && wrong.D < .15 * drops && wrong.T === 0, JSON.stringify({ wrong, floor, drops }))
})

test('nobody gains by crossing the tape: a car that cuts to a later piece of road goes back, or saves next to nothing', () => {
  const { kinds, edges, shortcut: { path: [[ax, ay], [bx]], half } } = bathroom, gains = []
  let tried = 0, back = 0
  for (const side of [0, 1]) for (let i = side; i < n; i += 4) if ('TR'.includes(kinds[i][side])) for (const lean of [-.7, 0, .7]) {
    const session = bathroomSession(), { state, course, skipped, world } = session, { car } = state, p = course.pose(i), way = p.heading + (side ? 1 : -1) * (Math.PI / 2 - lean)
    Object.assign(car, garageCar(world, p.x, p.y, p.heading, points[i][2]))
    state.sample = i
    const next = course.gates.map((g, k) => [(g.sample - i + n) % n, k]).sort((a, b) => a[0] - b[0])[0][1]
    state.nextGate = next
    session.tick(idle)
    // Straight over the tape until it is on another piece of road, or something is in the way.
    let far = 0, there = false
    for (let off = 10; off < 900 && !there; off += 10) {
      const x = p.x + Math.cos(way) * off, y = p.y + Math.sin(way) * off, body = { x, y, z0: 2, z1: 12, halfX: 19, halfY: 10, cos: Math.cos(way), sin: Math.sin(way) }
      if (Math.abs(world.support(x, y, 3)?.height ?? -99) > 7 || world.solidsNear(x, y).some(s => boxOverlap(body, s))) break
      if (Math.hypot(Math.max(0, ax - x, x - bx), y - ay) < half + 30) break       // the way over the scales is meant to be found
      Object.assign(car, { x, y, z: 0, vx: 0, vy: 0, heading: way, phase: 'surface' })
      session.tick(idle)
      if (skipped.count) break
      far = off
      const at = course.locate(x, y, 0), ahead = (at.sample - i + n) % n
      there = off > edges[i] && ahead > 12 && ahead < n / 2 && at.score < edges[Math.floor(at.sample) % n] * .5 && Math.abs(at.dz) < 8
    }
    if (!there && !skipped.count) continue
    for (let k = 0; k < 90 && !skipped.count; k++) session.tick(idle)
    tried++
    if (skipped.count) { back++; assert.equal(state.nextGate, next, 'and its lap still counts'); continue }
    gains.push([((state.sample - i + n) % n) * 21.8 / metre - far / metre, (p.x / metre + 3.2).toFixed(2), (p.y / metre + 2.6).toFixed(2)])
  }
  assert.ok(tried > 20 && back > 10, `${tried} cuts, ${back} put back`)
  gains.sort((a, b) => b[0] - a[0])
  assert.ok(!gains.length || gains[0][0] < 1.6, 'saves metres: ' + JSON.stringify(gains.slice(0, 8)))
})

test('nowhere to get lost beyond the tape: from anywhere a car can reach on the floor, Recover has it back on the road', () => {
  const session = bathroomSession(), { world, state, course } = session, { car } = state, step = 7, seen = new Set(), outside = []
  const low = points.map((p, i) => [...p, bathroom.edges[i]]).filter(p => p[2] < 20), next = low.filter(p => p[2] < 2).map(p => [Math.round(p[0] / step), Math.round(p[1] / step)])
  while (next.length) {
    const [i, j] = next.pop(), key = i + ',' + j, x = i * step, y = j * step
    if (seen.has(key)) continue
    seen.add(key)
    // Something a car wide, whichever way it points.
    if (Math.abs(world.support(x, y, 3)?.height ?? -99) > 7 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    if (world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 10, halfY: 10, cos: 1, sin: 0 }, s))) continue
    if (low.every(p => Math.hypot(p[0] - x, p[1] - y) > p[3] + 30)) outside.push([x, y])
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 5000 && outside.length > 1000, 'the search went round the road and beyond')
  for (let k = 0; k < outside.length; k += 97) {
    const [x, y] = outside[k], spot = `${(x / metre + 3.2).toFixed(2)}, ${(y / metre + 2.6).toFixed(2)}`
    Object.assign(car, garageCar(world, x, y, k, 0))
    session.tick(idle)
    assert.ok(session.recoverNear(course.locate(x, y, 0).sample), 'from ' + spot)
    const at = course.locate(car.x, car.y, car.z)
    assert.ok(at.score < bathroom.edges[Math.floor(at.sample) % n], 'back on the road from ' + spot)
  }
})

/** From the foot of the bath mat to past the loop, over the scales or round: seconds. */
function loop(cut, top = 435) {
  const session = bathroomSession(), { state, course } = session, { car } = state
  session.startAt(partOf(course, course.locate(...plan(.4, 2.3), 5).sample))
  Object.assign(car, { vx: Math.cos(car.heading) * 200, vy: Math.sin(car.heading) * 200 })
  state.nextGate = course.gates.findIndex(gate => gate.label === 'the shower')
  const to = course.locate(...plan(1.8, 3.4), 0).sample, line = [plan(.42, 2.5), plan(.62, 2.65), plan(1.2, 2.65), plan(1.6, 2.65), plan(1.8, 2.95), plan(1.8, 3.6)]
  let time = 0, k = 0, hits = 0
  for (; time < 15 && !(state.sample >= to && state.sample < to + 60 && car.phase === 'surface'); time += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy)
    let aim = course.pose(state.sample + (70 + speed * .16) / 21.8), most = top
    if (cut) {
      while (k < line.length - 1 && Math.hypot(line[k][0] - car.x, line[k][1] - car.y) < 45) k++
      aim = { x: line[k][0], y: line[k][1] }
      if (k < 2) most = Math.min(top, 260)
    } else {
      const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
      most = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435
    }
    session.world.hits.length = 0
    session.tick({ ...idle, steering: limit(turned(Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50 })
    hits += session.world.hits.some(hit => hit.name === 'Toilet rolls')
  }
  return { time, hits, missed: session.skipped.count, crashed: car.phase === 'crashed' }
}

test('the scales shortcut saves about two seconds driven cleanly, and a slow car meets the rolls', () => {
  const road = loop(false), bold = loop(true), slow = loop(true, 150)
  assert.ok(!road.crashed && !bold.crashed && bold.hits === 0, JSON.stringify(bold))
  assert.equal(bold.missed, 0, 'the game does not take it for a cut')
  assert.ok(road.time - bold.time > 1.5 && road.time - bold.time < 2.7, `saves ${(road.time - bold.time).toFixed(2)} s`)
  assert.ok(slow.hits > 0, 'too slow and it hits the rolls')
})

test('there is one long straight, wide enough to pass on, and four cars fit on the grid', () => {
  const straight = points.map((p, i) => [p, bathroom.edges[i]]).filter(([p, edge]) => p[1] > plan(0, 4.79)[1] && edge > 110)
  assert.ok(straight.length * 21.8 > 4 * metre, straight.length * 21.8 / metre + ' m')
  const { world } = bathroomSession(), cars = [0, 1, 2, 3].map(i => { const { x, y, heading } = restartCar(bathroom.track.start, i); return garageCar(world, x, y, heading, 0) })
  for (const [i, car] of cars.entries()) {
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(bodyOf(car), s)), 'car ' + i)
    assert.ok(cars.every((other, j) => i === j || !boxOverlap(bodyOf(car), bodyOf(other))), 'cars apart')
  }
})

test('the room in Blender was built from this layout', () => {
  // The same mark as layout_mark in art/bathroom/build_bathroom_art.py: if this fails, run that script again.
  const read = name => JSON.parse(readFileSync(new URL(`../src/assets/bathroom/${name}.json`, import.meta.url), 'utf8'))
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v
  const { shapes, hazards } = read('bathroom-track'), { layout } = read('bathroom-art')
  assert.equal(layout, createHash('sha256').update(JSON.stringify(sorted([shapes, hazards]))).digest('hex').slice(0, 16))
})
