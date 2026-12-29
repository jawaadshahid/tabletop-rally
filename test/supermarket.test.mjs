// The Supermarket's layout by itself. test/supermarket-hazards.test.mjs has what gets in the way, and test/supermarket-race.test.mjs the rooms.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses } from '../src/courses.ts'
import { madeFrom } from '../src/garage/impacts.ts'
import { supermarket, supermarketSession } from '../src/supermarket/supermarket-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/supermarket/build-supermarket.mjs has them. */
const plan = (x, y) => [(x - 4.6) * metre, (y - 3.5) * metre]
const { points } = supermarket.track, n = points.length

/** Drives laps along a line `off` units to one side of the middle (kept inside the road). `wild` drivers wander and boost at random. */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1, calm = false } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = supermarketSession(calm, random), { state, course } = session, { car } = state, crashes = []
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const most = Math.max(0, supermarket.edges[Math.floor(at) % n] - 30), side = Math.max(-most, Math.min(most, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const limitSpeed = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : top)
    slow = speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < limitSpeed, brake: speed > limitSpeed + 60, boost: eager && sharp < .3 && speed < 600 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push([car.x, car.y, car.z].map(Math.round))
    was = car.phase
  }
  return { session, state, time, crashes }
}

test('the game knows the Supermarket by the same road, and its lab page stays out of the build', () => {
  const { supermarket: course } = courses
  assert.equal(course.name, 'Supermarket')
  assert.equal(course.points.length, n)
  assert.ok(course.points.every((p, i) => Math.hypot(p.x - points[i][0], p.y - points[i][1]) < 1e-6))
  assert.ok([0, 100.5, n - 1].every(at => course.widthAt(at) === supermarket.edges[Math.floor(at)]))
  assert.doesNotMatch(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /supermarket\.html/)
})

test('the Supermarket track file is what its generator writes', () => {
  const file = new URL('../src/assets/supermarket/supermarket-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/supermarket/build-supermarket.mjs', import.meta.url))])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the lap is about as long as the Living Room\'s, on five levels from the shop floor to the checkout\'s belt', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 34 && length < 42, length + ' m')
  for (const level of [0, .42, .78, .86, .56]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 8, 'level ' + level)
})

test('with nothing in the way a careful driver laps without a crash, down the middle and along either edge', () => {
  for (const off of [0, 60, -60]) {
    const { state, crashes, time } = drive({ laps: 2, off, calm: true, seconds: 200 })
    assert.equal(state.laps, 2, 'two laps at ' + off)
    assert.deepEqual(crashes, [], 'at ' + off)
    assert.equal(state.recoveries, 0)
    assert.ok(time / 2 > 40 && time / 2 < 80, (time / 2).toFixed(1) + ' s a lap')
  }
})

test('wild drivers who boost wherever they can still get round, and are never left stuck', () => {
  for (const seed of [1, 2, 3]) {
    const { state } = drive({ laps: 2, wild: 70, seed, seconds: 400 })
    assert.equal(state.laps, 2, 'seed ' + seed)
  }
})

test('every gate is on the road and they come in the order of the lap', () => {
  const { course } = supermarketSession(true)
  const samples = course.gates.map(g => (g.sample - course.finishSample + n) % n)
  assert.ok(samples.every((s, i) => i === 0 || s > samples[i - 1]), samples.join())
  for (const g of supermarket.track.gates) assert.ok(course.locate(g.x, g.y, g.z).score < 30, g.label)
})

test('a fixture stands along every edge that is said to be one, and every drop is a drop', () => {
  const { world } = supermarketSession(true)
  for (const [i, p] of points.entries()) for (const [k, side] of [[0, -1], [1, 1]]) {
    const q = points[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), off = side * (supermarket.edges[i] + 60)
    const x = p[0] - (q[1] - p[1]) / l * off, y = p[1] + (q[0] - p[0]) / l * off, kind = supermarket.kinds[i][k]
    // Off a level stretch a car either stays on the same thing or falls far enough to crash (220 units): never a step down to drive on from.
    if (kind === 'D' && Math.abs(q[2] - p[2]) < .5 && Math.abs(points[(i + n - 1) % n][2] - p[2]) < .5) {
      const under = world.support(x, y, p[2] + 4)
      assert.ok(!under || under.height < p[2] - 220 || under.height > p[2] - 20, 'a short drop that is no crash at ' + i)
    }
  }
  const sides = supermarket.kinds.join(''), share = kind => (sides.split(kind).length - 1) / sides.length
  assert.ok(share('T') > .4 && share('D') > .2 && share('W') > .15)
})

test('everything a car can hit is known for what it is made of, and nothing solid stands in the road', () => {
  for (const { name } of [...supermarket.track.colliders, ...supermarket.track.loose]) assert.ok(madeFrom(name), name)
  const driven = /^(Banana box|Sale banner|Ironing board|Stock trolley|Drinks pallet|Chest freezer|Checkout|Chute base|Packing shelf)$/
  for (const c of supermarket.track.colliders.filter(c => !driven.test(c.name))) for (const [i, p] of points.entries()) {
    if (c.z1 < p[2] + 6 || c.z0 > p[2] + 14) continue
    const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = p[0] - c.x, dy = p[1] - c.y
    const away = c.outline ? Math.hypot(dx, dy) - c.halfX : Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY))
    assert.ok(away > supermarket.edges[i] - 8, c.name + ' is ' + Math.round(away) + ' from the middle of the road at ' + i)
  }
})

test('the start is on a long straight, clear of the trolley, with room for four', () => {
  const { start } = supermarket.track, { hazards } = supermarket
  assert.ok(Math.abs(start.x - hazards.trolley.x) > 900, 'well away from where the trolley crosses')
  const [x, y] = plan(7.3, 6.3)
  assert.ok(Math.hypot(start.x - x, start.y - y) < 2)
})
