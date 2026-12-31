// The Supermarket's task and boss on roads of their own (src/campaign/layouts/supermarket.ts), each driven by a computer driver. Nobody plays them here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { supermarketLayouts } from '../src/campaign/layouts/supermarket.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { supermarket } from '../src/supermarket/supermarket-course.ts'

const events = ['task', 'boss'], seeds = [1, 2, 3, 4]
function play(event, seed, driver = {}) {
  const game = campaignEvent('supermarket', event, { seed }), drive = campaignPilot(game, driver)
  let crashes = 0, was = ''
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    const { phase } = game.me.car
    if (phase === 'crashed' && was !== 'crashed') crashes++
    was = phase
  }
  assert.equal(game.run.phase, 'done', `${event}, seed ${seed}`)
  return { game, stars: game.run.result.stars, crashes, time: game.run.time, taken: game.run.taken }
}
/** How far this spot is from a box, in units: nothing inside it. */
const from = (box, x, y) => {
  const dx = x - box.x, dy = y - box.y, cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0)
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY))
}

test('the Supermarket’s task and boss each have a road of their own, on other floor than the race’s', () => {
  const race = supermarket.track.points
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1), { points } = track
    assert.equal(campaignEvent('supermarket', event, { seed: 1 }).own, true, event)
    assert.equal(edges.length, points.length)
    assert.deepEqual(track.gates, [])
    const shared = points.filter(([x, y, z]) => race.some(p => Math.abs(p[2] - z) < 60 && Math.hypot(p[0] - x, p[1] - y) < 60)).length
    assert.ok(shared < .4 * points.length, `${event}: ${shared} of ${points.length} points are on the race’s road`)
    // Evenly laid, and all of it on the floor.
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length], gap = Math.hypot(q[0] - p[0], q[1] - p[1])
      assert.ok(gap > 20 && gap < 23.5 && p[2] === 0, `${event}: point ${i}`)
    })
  }
  // The race itself is where it was.
  assert.equal(campaignEvent('supermarket', 'race', { seed: 1 }).own, false)
})

test('neither road comes nearer than its edge and a little to anything that stands on the floor', () => {
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1)
    track.points.forEach(([x, y, z], i) => {
      for (const box of track.colliders) if (box.z0 <= z + 30 && box.z1 >= z + 3) assert.ok(from(box, x, y) >= edges[i] + 12, `${event}: point ${i} at ${x}, ${y} is ${from(box, x, y).toFixed(0)} from ${box.name}`)
    })
  }
})

test('a slow lap of each road by itself is clean: no crash, no fall, never put back, never far from the road', () => {
  for (const event of events) {
    const { track, edges } = supermarketLayouts[event](1), race = trackRace(track, undefined, sample => edges[sample])
    race.join(0)
    const me = race.driver(0), mind = aiDriver(race.course, 5, .6), { n } = race.course, put = me.recovery
    let came = 0, before = me.sample, far = 0, k = 0
    for (; k < 200 * 120 && came < n + 10; k++) {
      race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
      const moved = ((me.sample - before) % n + n) % n
      came += moved > n / 2 ? moved - n : moved
      before = me.sample
      assert.ok(me.car.phase === 'surface' || me.car.phase === 'landed', `${event}: ${me.car.phase} at ${me.car.x.toFixed(0)}, ${me.car.y.toFixed(0)}`)
      far = Math.max(far, race.course.locate(me.car.x, me.car.y, me.car.z).score)
    }
    assert.ok(came >= n, `${event}: got ${came} of ${n} points round`)
    assert.equal(me.recovery, put, event)
    assert.ok(far < edges[0] - 20, `${event}: ${far.toFixed(0)} units off the road`)
  }
})

test('the shopping trip: the game’s driver fetches the whole list in time, and one who keeps to the middle does not', () => {
  for (const seed of seeds) {
    const careful = play('task', seed), careless = play('task', seed, { careless: true })
    assert.equal(careful.stars, 3, `seed ${seed}: ${careful.game.run.result.line}`)
    assert.equal(careful.crashes, 0)
    assert.ok(careless.taken < careful.taken && careless.stars < careful.stars, `seed ${seed}: ${careless.taken} without trying`)
  }
  // The list lies clear of everything, all round the road, and the two lines of it in the dairy aisle are side by side.
  const { pickups } = campaignEvent('supermarket', 'task', { seed: 1 }), { colliders } = supermarket.track
  assert.equal(pickups.length, 14)
  for (const { x, y } of pickups) for (const box of colliders) if (box.z0 < 30) assert.ok(from(box, x, y) > 40, `${box.name} at ${x.toFixed(0)}, ${y.toFixed(0)}`)
  const aisle = pickups.filter(({ y }) => y < -1000)
  assert.ok(aisle.filter(a => aisle.some(b => a !== b && Math.hypot(a.x - b.x, a.y - b.y) < 330)).length >= 6)
})

test('the runaway trolley: the game’s driver gets round the front of the shop to the tills ahead of it, and a careless one is checked out by the tins', () => {
  for (const seed of seeds) {
    const careful = play('boss', seed), careless = play('boss', seed, { careless: true })
    assert.ok(careful.stars >= 2, `seed ${seed}: ${careful.game.run.result.line}`)
    assert.ok(careless.stars < careful.stars, `seed ${seed}`)
    // The tins find whoever does not look up, and each one costs a life.
    assert.ok(careless.crashes > careful.crashes, `seed ${seed}: ${careless.crashes} crashes against ${careful.crashes}`)
    // It ends in front of the checkout, facing the trolley park.
    const { car } = careful.game.me
    assert.ok(car.x > -200 && car.x < 1300 && car.y > 560 && car.y < 830, `seed ${seed}: it ended at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}`)
  }
})
