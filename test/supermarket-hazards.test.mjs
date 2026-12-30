// The Supermarket's hazards, each by itself and all together, through the game's own session.
import assert from 'node:assert/strict'
import test from 'node:test'
import { garageCar } from '../src/garage/garage-physics.ts'
import { beltAt, beltSpeed, hazardFree, lidAt, lidEvery, lidPlace, mistAt, mistEvery, nextLid, orangeEvery, orangesAt, overHole, shopCycle, supermarketHazards, trolleyAt, trolleyEvery, trolleyWheels } from '../src/supermarket/hazards.ts'
import { supermarket, supermarketSession } from '../src/supermarket/supermarket-course.ts'
import { packSupermarket, supermarketBetween } from '../src/supermarket/supermarket-motion.ts'

const idle = { left: false, right: false, gas: false, brake: false }, gas = { ...idle, gas: true }, step = 1 / 120
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const { points } = supermarket.track, n = points.length, { trolley, oranges, lids, belt, scanner, mist, milk, jam } = supermarket.hazards
const seeded = seed => { let r = seed * 7919 + 13; return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296 }
/** A session with a car standing here, and the hazards' clock at `time`. */
function standing(x, y, z, heading = 0, time = 0, speed = 0) {
  const session = supermarketSession(false, seeded(1)), { car } = session.state
  session.hazards.clock.time = time
  Object.assign(car, garageCar(session.world, x, y, heading, z), { vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) })
  session.state.sample = session.course.locate(x, y, z).sample
  return { session, car }
}
/** One lap down a line `off` to one side, with the hazards' clock starting at `at`. */
function lap({ at = 0, off = 0, seed = 1, seconds = 200, top = 435 } = {}) {
  const session = supermarketSession(false, seeded(seed)), { state, course } = session, { car } = state
  session.hazards.clock.time = at
  let time = 0, crashes = 0, was = car.phase
  for (; state.laps < 1 && time < seconds; time += step) {
    const speed = Math.hypot(car.vx, car.vy), ahead = state.sample + (70 + speed * .16) / 21.8, p = course.pose(ahead), side = Math.max(-1, Math.min(1, off / 60)) * Math.max(0, supermarket.edges[Math.floor(ahead) % n] - 34)
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : top)
    session.tick({ ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes++
    was = car.phase
  }
  return { laps: state.laps, time, crashes, missed: state.missed }
}

test('the trolley rolls to the front of the shop and back without a jump, right across the straight', () => {
  let was = trolleyAt(trolley, 0), low = Infinity, high = -Infinity
  for (let t = step; t <= shopCycle + 1e-9; t += step) {
    const now = trolleyAt(trolley, t), moved = Math.hypot(now.x - was.x, now.y - was.y)
    assert.ok(moved < 4, 'no jump at ' + t.toFixed(2))
    assert.ok(Math.abs(Math.hypot(now.vx, now.vy) - moved / step) < 6, 'its speed is what it says, at ' + t.toFixed(2))
    low = Math.min(low, now.y)
    high = Math.max(high, now.y)
    was = now
  }
  assert.ok(shopCycle % trolleyEvery === 0)
  const road = points.filter(p => Math.abs(p[0] - trolley.x) < 12 && p[2] < 5).map(p => p[1])
  assert.ok(road.length && low < road[0] - 200 && high > road[0] + 100, 'from behind the road to past its middle')
  const end = trolleyAt(trolley, shopCycle), start = trolleyAt(trolley, 0)
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y) < 1e-6)
})

test('a car can pass under the trolley between its wheels, and a wheel knocks one that it meets', () => {
  // When its middle is over the middle of the road, the wheels stand clear of the road on either side.
  const y = points.find(p => Math.abs(p[0] - trolley.x) < 12 && p[2] < 5)[1]
  let when = 0
  for (let t = 0; t < trolleyEvery / 2; t += step) if (Math.abs(trolleyAt(trolley, t).y - y) < Math.abs(trolleyAt(trolley, when).y - y)) when = t
  const { session, car } = standing(trolley.x + 160, y, 0, Math.PI, when - .3, 380)
  for (let i = 0; i < .9 / step; i++) session.tick({ ...gas })
  assert.ok(car.x < trolley.x - 60 && Math.abs(car.y - y) < 12 && Math.hypot(car.vx, car.vy) > 300, 'straight through: ' + Math.round(car.x - trolley.x) + ', ' + Math.round(car.y - y))
  // A car standing in a wheel's way is shoved along.
  const wheel = trolleyWheels(trolley, trolleyAt(trolley, 2))[2], waiting = standing(wheel.x, wheel.y + 26, 0, 0, 2)
  for (let i = 0; i < 1 / step; i++) waiting.session.tick(idle)
  assert.ok(waiting.car.y > wheel.y + 60, 'pushed ' + Math.round(waiting.car.y - wheel.y))
  assert.equal(waiting.car.phase, 'surface')
})

test('oranges come off the rack in volleys, each in a lane of its own, the same for everyone, and bowl a car aside', () => {
  assert.ok(shopCycle % orangeEvery === 0)
  const seen = new Set()
  for (let t = 0; t < shopCycle; t += step) {
    const { rolling, warn } = orangesAt(oranges, t)
    const out = rolling.filter(o => !!o)
    assert.ok(new Set(out.map(o => o.y)).size === out.length, 'no two in one lane')
    for (const o of out) {
      assert.ok(o.x >= oranges.x0 - 1 && o.x <= oranges.x1 + 1 && o.z >= oranges.z - 1e-6)
      seen.add(o.y)
    }
    if (part(t) < .9) assert.equal(out.length, 0, 'none before the warning is over, at ' + t.toFixed(2))
    if (part(t) > .2 && part(t) < .9) assert.ok(warn > 0)
  }
  assert.equal(seen.size, oranges.lanes.length)
  // The order differs from volley to volley.
  const first = volley => { const t = volley * orangeEvery + 1.1; return orangesAt(oranges, t).rolling.find(o => !!o).y }
  assert.ok(new Set([0, 1, 2, 3].map(first)).size > 1)
  // A car standing in a lane is knocked along the way the orange rolls.
  const lane = orangesAt(oranges, 1.6).rolling.find(o => !!o), middle = (oranges.x0 + oranges.x1) / 2
  const { session, car } = standing(middle, lane.y, 0, Math.PI / 2, 1)
  for (let i = 0; i < 3 / step; i++) session.tick(idle)
  assert.ok(car.x > middle + 25, 'bowled ' + Math.round(car.x - middle))
  assert.equal(car.phase, 'surface')
})
const part = t => t % orangeEvery

test('one freezer lid at a time rattles, slides open and shuts again, never the same one twice running', () => {
  assert.ok(shopCycle % lidEvery === 0)
  const before = lidAt(.5), open = lidAt(2.4), shut = lidAt(3.95)
  assert.ok(before.warn > 0 && before.open === 0 && open.open === 1 && shut.open < .02)
  const random = seeded(4), order = []
  let now = -1
  for (let i = 0; i < 200; i++) order.push(now = nextLid(lids, now, random))
  assert.ok(order.every((lid, i) => lid >= 0 && lid < 2 * lids.bays && lid !== order[i - 1]))
  assert.equal(new Set(order).size, 2 * lids.bays)
  // Each lies in its own place, and the hole is where it was.
  for (let which = 0; which < 2 * lids.bays; which++) {
    const lid = lidPlace(lids, which)
    assert.ok(overHole(lids, which, 1, lid.x - lid.way * (lid.halfX - 10), lid.y), 'open at its far end')
    assert.ok(!overHole(lids, which, 1, lid.x + lid.way * (lid.halfX - 10), lid.y), 'the lid still covers the end it slid to')
    assert.ok(!overHole(lids, which, 0, lid.x, lid.y) && !overHole(lids, which, 1, lid.x, lid.y + 2 * lid.halfY + lids.rail + 5), 'and nowhere else')
  }
})

test('a car that drives over an open lid falls into the freezer; one on a lid that slides is carried along; the middle rail is always safe', () => {
  const which = 1, lid = lidPlace(lids, which)
  // Into the hole.
  const fallen = standing(lid.x - lid.way * 60, lid.y, lids.z, 0, 2.2)
  fallen.session.hazards.clock.lids = [which, 0]
  for (let i = 0; i < 1 / step && fallen.car.phase !== 'crashed'; i++) fallen.session.tick(idle)
  assert.equal(fallen.car.phase, 'crashed')
  // Carried.
  const carried = standing(lid.x, lid.y, lids.z, Math.PI / 2, .9)
  carried.session.hazards.clock.lids = [which, 0]
  const from = carried.car.x
  for (let i = 0; i < 1.2 / step; i++) carried.session.tick(idle)
  assert.equal(carried.car.phase, 'surface')
  assert.ok(Math.abs(carried.car.x - from - lid.way * lids.slide) < 12, 'moved ' + Math.round(carried.car.x - from))
  // The rail between the two rows.
  const rail = lids.y + lids.deep + lids.rail / 2
  for (let lidNow = 0; lidNow < 2 * lids.bays; lidNow++) for (let x = lids.x + 10; x < lids.x + lids.bays * lids.long; x += 40) assert.ok(!overHole(lids, lidNow, 1, x, rail))
})

test('the belt carries a car and the shopping towards the till at one speed, and the shopping comes round without a jump', () => {
  const speed = beltSpeed(belt)
  assert.ok(Math.abs(speed * shopCycle / (2 * belt.halfX) - Math.round(speed * shopCycle / (2 * belt.halfX))) < 1e-9, 'a whole number of times round in a cycle')
  const { session, car } = standing(belt.x - belt.halfX + 60, belt.y + belt.halfY - 30, belt.z, 0, 0)
  const from = car.x
  for (let i = 0; i < 2 / step; i++) session.tick(idle)
  assert.ok(Math.abs(car.x - from - 2 * speed) < 25, 'carried ' + Math.round(car.x - from) + ' of ' + Math.round(2 * speed))
  const a = beltAt(belt, shopCycle - 1e-6), b = beltAt(belt, 0)
  // The same place a cycle later: or, for the one that is just being scanned, the two ends of the belt.
  for (const [i, item] of a.items.entries()) { const apart = Math.abs(item.x - b.items[i].x); assert.ok(apart < .01 || Math.abs(apart - 2 * belt.halfX) < .01) }
  for (const item of b.items) assert.ok(Math.abs(item.y - belt.y) + item.radius < belt.halfY, 'on the belt')
})

test('the floor under the sprays is slippery only while it is wet, spilt milk always, and jam is sticky', () => {
  assert.ok(shopCycle % mistEvery === 0)
  const { session } = standing(mist.floor.x, mist.floor.y, 0, 0, 6)
  assert.ok(session.world.support(mist.floor.x, mist.floor.y, 0).grip < .6)
  session.hazards.clock.time = 2
  assert.equal(session.world.support(mist.floor.x, mist.floor.y, 0).grip, 1)
  assert.equal(mistAt(2).wet, 0)
  assert.ok(session.world.support(milk.x, milk.y, 2).grip < .4)
  const slow = standing(jam.x - jam.halfX + 20, jam.y, 0, 0, 0, 400), free = standing(jam.x - jam.halfX + 20, jam.y - 3 * jam.halfY, 0, 0, 0, 400)
  for (let i = 0; i < .5 / step; i++) { slow.session.tick(idle); free.session.tick(idle) }
  assert.ok(Math.hypot(slow.car.vx, slow.car.vy) < Math.hypot(free.car.vx, free.car.vy) - 60)
})

test('laps at every point of the cycle: a driver who looks out for nothing still gets round', () => {
  let crashes = 0
  for (let at = 0; at < shopCycle; at += 3) for (const off of [0, 40, -40]) {
    const run = lap({ at, off, seed: at + 1 })
    assert.equal(run.laps, 1, 'from ' + at + ' at ' + off)
    assert.equal(run.missed, undefined)
    crashes += run.crashes
  }
  assert.ok(crashes < 24, crashes + ' crashes in 24 laps')
})

test('where a round may start again is out of reach of everything', () => {
  for (const [x, y, z] of [[trolley.x, trolley.y1, 0], [oranges.x0 + 100, oranges.lanes[0], 0], [lids.x + 50, lids.y + 50, lids.z], [belt.x, belt.y, belt.z]]) assert.ok(!hazardFree(supermarket.hazards, { x, y, z }))
  assert.ok(hazardFree(supermarket.hazards, { x: supermarket.track.start.x, y: supermarket.track.start.y, z: 0 }))
  assert.ok(hazardFree(supermarket.hazards, { x: scanner.x + 600, y: scanner.y - 500, z: 0 }))
})

test('the same seed opens the same lids, and what is told of them fits in three numbers', () => {
  const run = seed => { const h = supermarketHazards(supermarket.hazards, { support: () => undefined }, [], seeded(seed)), out = []; for (let k = 0; k < 120 * 30; k++) { h.step([]); if (k % 120 === 0) out.push(packSupermarket(h.clock).join()) } return out.join(';') }
  assert.equal(run(3), run(3))
  assert.notEqual(run(3), run(4))
  const half = supermarketBetween([shopCycle - .02, 3, 1], [.03, 5, 3], .5)
  assert.ok(Math.abs(half.time - .005) < .002, 'over the end of its cycle')
  assert.deepEqual(half.lids, [5, 3], 'the new lid has its turn from the moment that turn begins')
  assert.deepEqual(supermarketBetween([2.9, 3, 1], [2.95, 3, 1], .5).lids, [3, 1])
})

test('the freezer lids cost a car its steering and not its speed', () => {
  const drive = (x, y, z, steer) => {
    const session = supermarketSession(true, () => .5), { car } = session.state
    Object.assign(car, { x, y, z, heading: 0, vx: 300, vy: 0, phase: 'surface' })
    let slip = 0
    for (let i = 0; i < 84; i++) {
      session.tick({ ...gas, steering: i < 36 ? steer : 0 })
      slip = Math.max(slip, Math.abs(Math.atan2(car.vy, car.vx) - car.heading))
    }
    assert.equal(car.phase, 'surface')
    return { speed: Math.hypot(car.vx, car.vy), across: car.y - y, slip }
  }
  const lid = [lids.x + 55, lids.y + lids.deep * .6, lids.z], floor = [(4.2 - 4.6) * 545, (5 - 3.5) * 545, 0]
  assert.ok(Math.abs(drive(...lid, 0).speed - drive(...floor, 0).speed) < 1, 'as fast in a straight line')
  const ice = drive(...lid, .6), road = drive(...floor, .6)
  assert.ok(ice.speed > road.speed * .97, 'and through a swerve')
  assert.ok(ice.across < road.across * .75, `${ice.across.toFixed()} across on ice, ${road.across.toFixed()} on the floor`)
  assert.ok(ice.slip > road.slip * 1.7, 'sliding as it goes')
})
