// The Supermarket's task and boss on roads of their own (src/campaign/layouts/supermarket.ts), each driven by a computer driver. Nobody plays them here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'
import { campaignEvent, rules } from '../src/campaign/events.ts'
import { shoppingSpots, supermarketLayouts, trolleyRun } from '../src/campaign/layouts/supermarket.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { groceries, listed, shoppingList } from '../src/campaign/shopping.ts'
import { supermarket } from '../src/supermarket/supermarket-course.ts'

const events = ['task', 'boss'], seeds = [1, 2, 3, 4, 5, 6, 7, 8]
function play(event, seed, driver = {}) {
  const game = campaignEvent('supermarket', event, { seed }), drive = campaignPilot(game, driver)
  let crashes = 0, was = '', missed = 0
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    const { phase } = game.me.car
    if (phase === 'crashed' && was !== 'crashed') crashes++
    was = phase
    missed += game.run.moments.splice(0).filter(moment => moment === 'dud').length
  }
  assert.equal(game.run.phase, 'done', `${event}, seed ${seed}: never over`)
  return { game, stars: game.run.result.stars, crashes, time: game.run.time, taken: game.run.taken, missed }
}
/** How far this spot is from a box, in units: nothing inside it. */
const from = (box, x, y) => {
  const dx = x - box.x, dy = y - box.y, cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0)
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY))
}
const long = points => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]) }, 0)
/** What the race built to drive on, and these roads drive on or lean a board against. */
const stoodOn = new Set(['Drinks pallet', 'Chest freezer', 'Checkout', 'Chute base', 'Packing shelf', 'Ironing board'])
/** The two walls behind the camera are not drawn (art/supermarket/fixtures.py). */
const unseen = new Set(['Wall.front', 'Wall.right'])

test('the Supermarket’s task and boss each have a road of their own right round the shop, over what the race drives on and another way round', () => {
  const race = supermarket.track.points
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1), { points } = track
    assert.equal(campaignEvent('supermarket', event, { seed: 1 }).own, true, event)
    assert.equal(edges.length, points.length)
    assert.deepEqual(track.gates, [])
    // A real lap of the shop: most of the length of the race's own, and wide.
    assert.ok(long(points) > .85 * long(race), `${event}: ${long(points).toFixed(0)} units against the race’s ${long(race).toFixed(0)}`)
    assert.ok(edges.every(edge => edge >= 60), event)
    // Evenly laid.
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length], gap = Math.hypot(q[0] - p[0], q[1] - p[1])
      assert.ok(gap > 20 && gap < 23.5, `${event}: point ${i}`)
    })
    // Front and back of the shop, both ends, and off the floor.
    for (const [where, has] of [['the front wall', p => p[1] > 1500], ['the back aisle', p => p[1] < -1100], ['the fruit and vegetables', p => p[0] < -1800 && Math.abs(p[1]) < 800], ['the far end', p => p[0] > 2100], ['the packing shelf', p => p[2] > 300]])
      assert.ok(points.some(has), `${event} does not get to ${where}`)
  }
  const way = (points, here) => { const i = points.findIndex(here), a = points[i], b = points[i + 1]; return [Math.sign(Math.round(b[0] - a[0])), Math.sign(Math.round(b[1] - a[1]))] }
  const shopping = supermarketLayouts.task(1).track.points, chase = supermarketLayouts.boss(1).track.points
  // The shopping trip: the race's lids and belt the race's way, and its floor backwards.
  assert.ok(shopping.some(p => p[2] === 425.1 && p[0] > -1000 && p[0] < 200) && shopping.some(p => p[2] === 468.7))
  assert.deepEqual(way(shopping, p => p[2] === 468.7 && p[0] > 600), [1, 0])
  assert.deepEqual([way(race, p => p[1] < -1300 && Math.abs(p[0]) < 300), way(shopping, p => p[1] < -1200 && Math.abs(p[0]) < 300 && p[2] === 0)], [[1, 0], [-1, 0]])
  assert.deepEqual([way(race, p => p[0] < -1800 && Math.abs(p[1]) < 300), way(shopping, p => p[0] < -1800 && Math.abs(p[1]) < 300)], [[0, -1], [0, 1]])
  // The chase: down the race's ironing board, and along the tills, where the race never goes.
  assert.deepEqual(way(chase, p => p[0] === 2180 && p[2] > 100 && p[2] < 200), [0, 1])
  assert.ok(chase.some(p => p[1] === 741 && p[0] > 600 && p[0] < 1300) && !race.some(p => p[2] === 0 && p[1] > 500 && p[1] < 1000 && p[0] > 0 && p[0] < 2000))
  // The race itself is where it was.
  assert.equal(campaignEvent('supermarket', 'race', { seed: 1 }).own, false)
})

test('neither road comes nearer than its edge and a little to anything that stands beside it', () => {
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1)
    track.points.forEach(([x, y, z], i) => {
      // Not its own kerbs and rails, and not what it is on top of or climbing on to.
      for (const box of supermarket.track.colliders) if (!stoodOn.has(box.name) && box.z0 <= z + 30 && box.z1 >= z + 3)
        assert.ok(from(box, x, y) >= edges[i] + 12, `${event}: point ${i} at ${x}, ${y}, ${z} is ${from(box, x, y).toFixed(0)} from ${box.name}`)
    })
  }
})

test('the car can be seen all the way round both: nothing that is drawn stands between the road and the camera', () => {
  // The camera looks from +x, +y, 70 degrees above the floor (supermarket-render.ts). Whatever is more than 60 above the road counts.
  const tan = Math.tan(70 * Math.PI / 180), side = Math.SQRT1_2
  for (const event of events) {
    supermarketLayouts[event](1).track.points.forEach(([x, y, z], i) => {
      for (const box of supermarket.track.colliders) {
        if (unseen.has(box.name) || box.z1 < z + 60) continue
        for (let s = 2; z + s * tan <= box.z1; s += 4) assert.ok(z + s * tan < box.z0 || from(box, x + side * s, y + side * s) > 0, `${event}: point ${i} at ${x}, ${y}, ${z} is behind ${box.name}`)
      }
    })
  }
})

test('no stretch of either road lies near enough to another to wander into', () => {
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1), { points } = track, n = points.length
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (Math.min(j - i, n - j + i) * 21.8 < 500 || Math.abs(points[i][2] - points[j][2]) > 60) continue
      const gap = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1])
      assert.ok(gap >= 2.5 * edges[i], `${event}: points ${i} and ${j} are ${gap.toFixed(0)} apart`)
    }
    // And on the floor there is a kerb down both sides, but where the shop's own trolley and its oranges cross.
    const kerbs = track.colliders.filter(box => box.name === 'Edge block' && box.z0 === -2 && box.z1 === 13).length, floor = points.filter(p => p[2] === 0).length
    assert.ok(kerbs > .85 * floor, `${event}: ${kerbs} kerbs for ${floor} points on the floor`)
  }
})

test('a slow lap of each road by itself is clean: no crash, never put back, never far from the road, and off the ground only over the ironing board’s lip', () => {
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1), race = trackRace(track, undefined, sample => edges[sample])
    race.join(0)
    const me = race.driver(0), mind = aiDriver(race.course, 5, .6), { n } = race.course, put = me.recovery
    let came = 0, before = me.sample, far = 0, k = 0
    for (; k < 200 * 120 && came < n + 10; k++) {
      race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
      const moved = ((me.sample - before) % n + n) % n, { car } = me
      came += moved > n / 2 ? moved - n : moved
      before = me.sample
      // The race's own way down from the packing shelf drops away under a car: a moment in the air, and on.
      const lip = event === 'boss' && car.x > 2100 && car.y > 480 && car.y < 700 && car.z > 200
      assert.ok(car.phase === 'surface' || car.phase === 'landed' || lip && car.phase === 'fall', `${event}: ${car.phase} at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}, ${car.z.toFixed(0)}`)
      far = Math.max(far, race.course.locate(car.x, car.y, car.z).score)
    }
    assert.ok(came >= n, `${event}: got ${came} of ${n} points round`)
    assert.equal(me.recovery, put, event)
    assert.ok(far < edges[0] - 20, `${event}: ${far.toFixed(0)} units off the road`)
  }
})

test('the shopping list: real things in the shop’s own places, fetched in order, and ticked off or crossed off', () => {
  const { count, stars, clock } = rules.shopping
  assert.deepEqual([groceries.length, shoppingSpots.length, count], [12, 12, 12])
  assert.equal(new Set(groceries.map(({ name }) => name)).size, 12)
  const game = campaignEvent('supermarket', 'task', { seed: 1 }), { pickups, run } = game, by = name => pickups[groceries.findIndex(each => each.name === name)]
  // In order along the road, each clear of everything, and each where it belongs.
  const { n, finishSample } = game.race.course, round = pickups.map(({ sample }) => ((sample - finishSample) % n + n) % n)
  round.forEach((far, i) => assert.ok(far > (round[i - 1] ?? 0) && far < n, 'item ' + i))
  for (const { x, y, z } of pickups) for (const box of supermarket.track.colliders) if (box.z0 <= z + 30 && box.z1 >= z + 3) assert.ok(from(box, x, y) > 30, `${box.name} at ${x.toFixed(0)}, ${y.toFixed(0)}`)
  assert.ok(by('pop').z === 425.1 && by('pop').x < -1100, 'the pop is on the pallet of drinks')
  assert.ok(by('ice lolly').z === 425.1 && Math.abs(by('ice lolly').y - 245.25) < 5, 'the lolly is on the rail between the freezers’ lids')
  assert.ok(by('bread').z === 468.7, 'the loaf is on the belt')
  assert.ok(by('milk').y < -1100 && by('milk').x > 0 && by('eggs').y < -1100 && by('eggs').x > 0, 'milk and eggs are by the dairy cabinet')
  assert.ok(by('pizza').y < -1100 && by('pizza').x < -200, 'the pizza is by the freezers')
  assert.ok(by('carrot').x < -1800 && by('bananas').x < -1800, 'carrot and bananas are by the fruit and vegetables')
  // Only the next two can be had. The list shows the next one, and what was fetched and what was driven past.
  assert.deepEqual(pickups.map(({ shown }) => shown).slice(0, 4), [true, true, false, false])
  assert.deepEqual(listed(pickups).slice(0, 3), ['next', 'later', 'later'])
  const idle = { left: false, right: false, gas: false, brake: false }
  while (run.phase === 'countdown') game.step(idle)
  // Something further down the list, driven through: nothing.
  Object.assign(game.me.car, { x: pickups[5].x, y: pickups[5].y, z: pickups[5].z })
  game.step(idle)
  assert.deepEqual([run.taken, pickups[5].taken], [0, false])
  // The second, driven through: the first is crossed off.
  Object.assign(game.me.car, { x: pickups[1].x, y: pickups[1].y, z: pickups[1].z })
  game.step(idle)
  assert.deepEqual([run.taken, listed(pickups).slice(0, 4)], [1, ['missed', 'got', 'next', 'later']])
  const drawn = shoppingList(listed(pickups))
  assert.ok(drawn.startsWith('<svg') && drawn.split('<g transform="translate(3 3)"').length === 13 && !/[A-Za-z]{4,} [a-z]{3,} [a-z]{3,}/.test(drawn.replace(/aria-label="[^"]*"/, '')), 'twelve pictures and no sentences')

  for (const seed of seeds) {
    const careful = play('task', seed), careless = play('task', seed, { careless: true }), slow = play('task', seed, { pace: .7 })
    assert.equal(careful.stars, 3, `seed ${seed}: ${careful.game.run.result.line}`)
    assert.ok(careful.time > 45 && careful.time < clock, `seed ${seed}: ${careful.time.toFixed(1)} s`)
    // Whoever keeps to the middle drives past most of it, and each of those is crossed off.
    assert.ok(careless.stars === 0 && careless.taken < stars[0] && careless.missed >= count - stars[0], `seed ${seed}: ${careless.taken} without trying`)
    // And a slow one runs out of time with the list part done.
    assert.ok(slow.stars >= 1 && slow.stars <= 2 && slow.taken < count, `seed ${seed}: ${slow.taken} slowly`)
  }
})

test('the runaway trolley: once round the shop to the trolley park ahead of it; it loses ground in the bends, and a careless driver is checked out by the tins', () => {
  // It starts and ends beside the trolley park, with nearly all of the road between.
  const share = (trolleyRun.to - trolleyRun.from + 1) % 1
  assert.ok(share > .95 && share < 1)
  const { points } = supermarketLayouts.boss(1).track, line = points[Math.round(trolleyRun.to * points.length)], bay = supermarket.track.colliders.find(box => box.name === 'Trolley bay')
  assert.ok(from(bay, line[0], line[1]) < 100 && Math.abs(line[1] - bay.y) < bay.halfY, 'the line is beside the trolley park')
  let clean = 0
  for (const seed of seeds) {
    const careful = play('boss', seed), careless = play('boss', seed, { careless: true }), slow = play('boss', seed, { pace: .7 })
    assert.ok(careful.stars >= 2, `seed ${seed}: ${careful.game.run.result.line}`)
    clean += careful.stars === 3
    assert.ok(careful.time > 45 && careful.time < 90, `seed ${seed}: ${careful.time.toFixed(1)} s`)
    assert.ok(careless.stars < careful.stars && careless.stars <= 1, `seed ${seed}`)
    // The tins find whoever does not look up, and each one costs a life.
    assert.ok(careless.crashes > careful.crashes, `seed ${seed}: ${careless.crashes} crashes against ${careful.crashes}`)
    assert.ok(slow.stars <= 2, `seed ${seed}: ${slow.stars} stars slowly`)
    // It is over beside the trolley park, and the car rolls on a little down the side of it.
    const { car } = careful.game.me
    assert.ok(car.x > -320 && car.x < -130 && car.y > 1000 && car.y < 1640, `seed ${seed}: it ended at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}`)
  }
  assert.ok(clean >= 6, `${clean} of ${seeds.length} without a scratch`)
  // The trolley in the back aisle, and round the corner into it: nowhere near as quick.
  const game = campaignEvent('supermarket', 'boss', { seed: 1 }), drive = campaignPilot(game)
  let was = game.rule.threat(), straight = 0, bend = Infinity
  while (game.run.phase !== 'done') {
    game.step(drive())
    const now = game.rule.threat(), speed = Math.hypot(now.x - was.x, now.y - was.y) * 120
    if (now.y < -1200 && now.x > -1200 && now.x < 700) straight = Math.max(straight, speed)
    if (now.x < -1800 && now.y < -1150 && now.y > -1250) bend = Math.min(bend, speed)
    was = now
  }
  assert.ok(straight > 380 && bend < .6 * straight, `${straight.toFixed(0)} units/s along the freezers, ${bend.toFixed(0)} into the bend`)
})
