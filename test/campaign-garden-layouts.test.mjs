// The Garden's bee line on a road of its own (src/campaign/layouts/garden.ts), driven by the game's computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { carHalfWidth } from '../src/car-bounds.ts'
import { gardenRace } from '../server/garden-race.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { honey } from '../src/campaign/honey.ts'
import { gardenLayouts, layBys } from '../src/campaign/layouts/garden.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { garageSession } from '../src/garage/garage-physics.ts'
import { garden } from '../src/garden/garden-course.ts'

function play(seed, driver = {}) {
  const game = campaignEvent('garden', 'task', { seed }), drive = campaignPilot(game, driver)
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
  assert.equal(game.run.phase, 'done', 'seed ' + seed)
  return game
}
/** How far a spot is from a solid of the room, 0 inside it. */
function away(solid, x, y) {
  const dx = x - solid.x, dy = y - solid.y, cos = Math.cos(solid.heading), sin = Math.sin(solid.heading)
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - solid.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - solid.halfY))
}

test('the Garden has a road of its own for its task, and none for its boss', () => {
  assert.equal(gardenLayouts.boss, undefined)
  const { track: { points } } = gardenLayouts.task(1), race = garden.track.points
  const shared = points.filter(([x, y, z]) => race.some(p => Math.hypot(p[0] - x, p[1] - y) < 60 && Math.abs(p[2] - z) < 40)).length
  assert.ok(shared < .4 * points.length, `${shared} of ${points.length} points are on the race's road`)
  assert.ok(points.length * 21.8 > 8000, 'a tour of the lawns, not a lap of one of them')
  assert.equal(campaignEvent('garden', 'task', { seed: 1 }).own, true)
  assert.equal(campaignEvent('garden', 'boss', { seed: 1 }).own, false)
})

test('what the room works out from how far round its own road a car is finds nothing to do on this one', () => {
  const { track: { points }, edges } = gardenLayouts.task(1), { bees, net } = garden.hazards
  // The hive's own bees wake as a car passes their point of the race's road: this road has no such point.
  assert.ok(points.length < bees.from)
  // The goal's net pushes a car in that is as far out as the race's road is wide at those points. Here they are the first boards and
  // the fenced way on to them, and that is beyond the edge of this road: between the rails nothing is ever pushed.
  let boarded = 0
  for (let i = net.from; i <= net.to; i++) {
    assert.ok(garden.edges[i] - carHalfWidth - 11 > edges[i], 'point ' + i)
    boarded += points[i][2] > 0 ? 1 : 0
  }
  assert.ok(boarded > .7 * (net.to - net.from + 1))
})

test('every point of the bee line stands on something, clear of what is in the room', () => {
  const { track, edges } = gardenLayouts.task(1), { world } = garageSession(track)
  let tightest = Infinity
  track.points.forEach(([x, y, z], i) => {
    const under = world.support(x, y, z + 8, 12)
    assert.ok(under && Math.abs(under.height - z) < 3 && under.kind !== 'pit', `point ${i} at ${x}, ${y}, ${z} stands on ${under?.kind} at ${under?.height}`)
    for (const solid of garden.track.colliders) if (solid.z1 >= z + 3 && solid.z0 <= z + 40) tightest = Math.min(tightest, away(solid, x, y) - edges[i])
  })
  assert.ok(tightest >= 12, `${tightest.toFixed(1)} units between the road's edge and the nearest solid`)
})

test('a lap of the bee line with nothing after the car is clean', () => {
  const race = gardenRace(gardenLayouts.task(1)), me = race.join(0), mind = aiDriver(race.course, 5, .6), { n } = race.course
  let went = 0, before = me.sample, widest = 0
  for (let k = 0; k < 120 * 120 && went < n; k++) {
    race.step([{ slot: 0, controls: mind.drive(me) }])
    const { car } = me, step = ((me.sample - before + n * 1.5) % n) - n / 2
    went += step
    before = me.sample
    assert.ok(car.phase !== 'crashed' && car.phase !== 'fall', `${car.phase} at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}`)
    widest = Math.max(widest, race.course.locate(car.x, car.y, car.z).score)
  }
  assert.ok(went >= n, 'it gets round')
  assert.equal(me.recovery, 0)
  assert.ok(widest < 45, `${widest.toFixed(0)} units from the middle of the road`)
})

test('the game\'s driver gets its honey on the bee line, and one that never moves over does no better', () => {
  for (const seed of [1, 2, 3, 4]) {
    const careful = play(seed), careless = play(seed, { careless: true })
    assert.ok(careful.run.result.stars >= 2, `seed ${seed}: ${careful.run.result.line}`)
    assert.equal(careful.me.recovery, 0)
    assert.ok(careless.run.result.stars <= careful.run.result.stars, 'seed ' + seed)
    const spilt = game => game.rule.jars().filter(jar => jar.since >= 0).length
    assert.equal(spilt(careful), honey.jars)
    assert.ok(spilt(careless) < spilt(careful), 'seed ' + seed)
  }
})

test('the first jar and the fifth stand in the lay-bys, out of reach of whoever drives straight on', () => {
  for (const seed of [1, 2, 5, 8]) {
    const jars = campaignEvent('garden', 'task', { seed }).rule.jars()
    for (const [which, { from, to, out, name }] of [[0, layBys[0]], [4, layBys[1]]]) {
      const jar = jars[which], long = Math.hypot(to[0] - from[0], to[1] - from[1])
      // Between the two ends of the bow that the road makes, and how far from the line between them.
      assert.ok(jar.x > out[0][0] && jar.x < out[1][0], `seed ${seed}: jar ${which} is at ${jar.x.toFixed(0)}, ${jar.y.toFixed(0)}, not ${name}`)
      const off = Math.abs((jar.x - from[0]) * (to[1] - from[1]) - (jar.y - from[1]) * (to[0] - from[0])) / long
      assert.ok(off > honey.reach, `seed ${seed}: jar ${which} is ${off.toFixed(0)} from the straight line`)
    }
  }
})
