// The Beach's task and boss on roads of their own (src/campaign/layouts/beach.ts), driven by the game's computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { beach } from '../src/beach/beach-course.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'
import { beachLayouts } from '../src/campaign/layouts/beach.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'

const seeds = [1, 2, 3, 4]
function play(event, seed, driver = {}) {
  const game = campaignEvent('beach', event, { seed }), drive = campaignPilot(game, driver)
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
  assert.equal(game.run.phase, 'done', `beach ${event}, seed ${seed}`)
  return game
}

test('the Beach has a road of its own for its task and for its boss, and neither is the road of its race', () => {
  for (const event of ['task', 'boss']) {
    const { track, edges, things } = beachLayouts[event](1), shared = track.points.filter(p => beach.track.points.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 60)).length
    assert.ok(shared < track.points.length * .4, `${event}: ${shared} of ${track.points.length} points are on the race's road`)
    assert.equal(edges.length, track.points.length)
    assert.equal(track.gates.length, 0)
    assert.ok(things.some(thing => thing.kind === 'lane') && things.some(thing => thing.kind === 'grid'))
    assert.equal(campaignEvent('beach', event, { seed: 1 }).own, true)
    assert.equal(campaignEvent('beach', event, { seed: 1 }).race.course.n, track.points.length)
  }
  assert.equal(campaignEvent('beach', 'race', { seed: 1 }).own, false)
})

test('both of the Beach’s roads keep clear of what stands on the sand, and have sand under all of their width', () => {
  for (const event of ['task', 'boss']) {
    const { track, edges } = beachLayouts[event](1), { points } = track, n = points.length, world = garageWorld(track)
    points.forEach(([x, y, z], i) => {
      for (const c of track.colliders) {
        // What a car climbs without noticing, or goes under, is not in its way.
        if (c.z1 <= z + 6 || c.z0 > z + 40) continue
        const dx = x - c.x, dy = y - c.y, cos = Math.cos(c.heading), sin = Math.sin(c.heading), along = dx * cos + dy * sin, across = dy * cos - dx * sin
        const far = c.outline ? Math.hypot(along, across) - c.halfX : Math.hypot(Math.max(0, Math.abs(along) - c.halfX), Math.max(0, Math.abs(across) - c.halfY))
        assert.ok(far >= edges[i] + 12, `${event}: point ${i} is ${far.toFixed(0)} from ${c.name}`)
      }
      // Never in the moat, the dug hole, a pool or the sea.
      const a = points[(i + n - 1) % n], b = points[(i + 1) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (const side of [-1, 0, 1]) {
        const px = x - (b[1] - a[1]) / long * edges[i] * side, py = y + (b[0] - a[0]) / long * edges[i] * side
        const under = world.support(px, py, z + 40, 0)
        assert.ok(under && under.kind !== 'pit' && Math.abs(under.height - z) < (side ? 30 : 2), `${event}: point ${i}, ${side} of the road, is over ${under ? under.kind + ' at ' + under.height.toFixed(0) : 'nothing'}`)
      }
    })
  }
})
test('a lap of each of the Beach’s roads with nothing going on is clean: no crash, no rescue, and never far from the road', () => {
  for (const event of ['task', 'boss']) {
    const { track, edges } = beachLayouts[event](1), race = trackRace(track, undefined, sample => edges[sample])
    race.join(0)
    const me = race.driver(0), mind = aiDriver(race.course, 5, .6), { n } = race.course
    let came = 0, before = me.sample, farthest = 0
    for (let k = 0; k < 200 * 120 && came < n + 5; k++) {
      race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
      assert.notEqual(me.car.phase, 'crashed', `${event}: crashed at ${me.car.x.toFixed(0)}, ${me.car.y.toFixed(0)}`)
      farthest = Math.max(farthest, race.course.locate(me.car.x, me.car.y, me.car.z).score)
      const moved = ((me.sample - before) % n + n) % n
      came += moved > n / 2 ? moved - n : moved
      before = me.sample
    }
    assert.ok(came >= n, `${event}: it got ${came} of ${n} points round`)
    assert.equal(me.recovery, 0, event)
    assert.ok(farthest < Math.min(...edges), `${event}: ${farthest.toFixed(0)} from the middle of the road`)
  }
})

test('the shell trail: the game’s driver finds every shell on it, and one who never moves over for them does not', () => {
  for (const seed of seeds) {
    const careful = play('task', seed), careless = play('task', seed, { careless: true })
    assert.equal(careful.pickups.length, 13)
    assert.ok(careful.run.result.stars >= 2, `seed ${seed}: ${careful.run.result.line}`)
    assert.ok(careless.run.result.stars < careful.run.result.stars, `seed ${seed}: careless ${careless.run.result.stars}, careful ${careful.run.result.stars}`)
    assert.equal(careful.me.recovery, 0)
  }
})

test('the tide: there is a mound on the foot of the slate, the game’s driver is high and dry, and one who never stops is not', () => {
  // The way out of the castle: the mound there reaches the car before it is down among the water (38 units is high ground).
  const game = campaignEvent('beach', 'boss', { seed: 1 }), drive = campaignPilot(game), { course } = game.race, first = course.pose(0)
  // The mounds are shown as the car comes to them: drive to the castle.
  for (let k = 0; k < 60 * 120 && game.me.car.z < 38; k++) game.step(drive())
  assert.equal(game.rule.marks().filter(mark => mark.tone === 'safe' && Math.hypot(mark.x - first.x, mark.y - first.y) < 1).length, 1)
  assert.ok(first.z > 8 && first.z < 26, 'the first point of the road is ' + first.z + ' high')
  assert.ok(game.race.course.points.some(point => point.z > 38), 'the road goes over high ground')
  for (const seed of seeds) {
    const careful = play('boss', seed), careless = play('boss', seed, { careless: true })
    assert.ok(careful.run.result.stars >= 2, `seed ${seed}: ${careful.run.result.line}`)
    assert.ok(careless.run.result.stars < careful.run.result.stars, `seed ${seed}: careless ${careless.run.result.stars}, careful ${careful.run.result.stars}`)
  }
})
