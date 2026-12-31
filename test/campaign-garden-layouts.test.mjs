// The Garden's bee line on a road of its own (src/campaign/layouts/garden.ts): the race's road pieces in another order, joined by boards
// and kerbed lanes. Driven by the game's computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { carHalfWidth } from '../src/car-bounds.ts'
import { gardenRace } from '../server/garden-race.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { honey } from '../src/campaign/honey.ts'
import { gardenLayouts, honeyAt } from '../src/campaign/layouts/garden.ts'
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

const idle = { steering: 0, gas: false, brake: false, left: false, right: false }
/** Whether a point is one of the race's own, where the race's road already answers for what stands round it. */
const raced = ([x, y, z]) => garden.track.points.some(p => Math.hypot(p[0] - x, p[1] - y) < 30 && Math.abs(p[2] - z) < 30)
function inside(solid, x, y) {
  const dx = x - solid.x, dy = y - solid.y, cos = Math.cos(solid.heading), sin = Math.sin(solid.heading)
  return Math.abs(dx * cos + dy * sin) <= solid.halfX && Math.abs(dy * cos - dx * sin) <= solid.halfY
}

test('the Garden has a road of its own for its task, and none for its boss: a lap of the whole garden on the race\'s pieces', () => {
  assert.equal(gardenLayouts.boss, undefined)
  const { track: { points } } = gardenLayouts.task(1), race = garden.track.points
  const long = list => list.reduce((sum, p, i) => sum + Math.hypot(list[(i + 1) % list.length][0] - p[0], list[(i + 1) % list.length][1] - p[1]), 0)
  assert.ok(long(points) >= .7 * long(race), `${long(points).toFixed(0)} units against the race's ${long(race).toFixed(0)}`)
  // It reaches every side of the garden.
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  assert.ok(Math.min(...xs) < -2000 && Math.max(...xs) > 2000 && Math.min(...ys) < -1500 && Math.max(...ys) > 850)
  // Much of it is the race's road, and much is not; and the sweeps are driven the other way round.
  const shared = points.filter(raced).length
  assert.ok(shared > .35 * points.length && shared < .75 * points.length, `${shared} of ${points.length} points are on the race's road`)
  const at = spot => points.findIndex(p => Math.hypot(p[0] - spot[0], p[1] - spot[1]) < 25), n = points.length
  const [first, later] = [race[395], race[345]].map(at)
  assert.ok(first >= 0 && later >= 0 && (later - first + n) % n < n / 2, 'the sweeps are backwards')
  assert.equal(campaignEvent('garden', 'task', { seed: 1 }).own, true)
  assert.equal(campaignEvent('garden', 'boss', { seed: 1 }).own, false)
})

test('what the room works out from how far round its own road a car is finds nothing to do on this one', () => {
  const { track: { points }, edges } = gardenLayouts.task(1), { bees, net } = garden.hazards
  // The hive's own bees wake as a car passes their point of the race's road: this road has no such point.
  assert.ok(points.length < bees.from)
  // The goal's net pushes a car in that is as far out as the race's road is wide at those points. Here they are the kerbed lane by the
  // pond, and that is beyond its kerbs: between them nothing is ever pushed.
  for (let i = net.from; i <= net.to; i++) {
    assert.ok(garden.edges[i] - carHalfWidth - 11 > edges[i], 'point ' + i)
    assert.equal(points[i][2], 0, 'point ' + i)
  }
})

test('every point of the bee line stands on something, clear of what is in the room, and is wide enough', () => {
  const { track, edges } = gardenLayouts.task(1), { world } = garageSession(track)
  let tightest = Infinity, leaps = 0
  track.points.forEach(([x, y, z], i) => {
    const under = world.support(x, y, z + 8, 12), own = !raced([x, y, z])
    // Only the race's own leap, from the tree to the trampoline and off it, has nothing under it.
    if (!under || Math.abs(under.height - z) > 5 || under.kind === 'pit') { assert.ok(!own && z > 300, `point ${i} at ${x}, ${y}, ${z} stands on ${under?.kind} at ${under?.height}`); leaps++ }
    // Between the rails of the boards it is 48 to either side; on the lawns 60, between kerbs.
    assert.ok(edges[i] >= 48, `point ${i} is ${edges[i]} wide`)
    if (own) for (const solid of garden.track.colliders) if (solid.z1 >= z + 3 && solid.z0 <= z + 40) tightest = Math.min(tightest, away(solid, x, y) - edges[i])
  })
  assert.ok(leaps < 12, leaps + ' points in the air')
  assert.ok(tightest >= 8, `${tightest.toFixed(1)} units between the road's edge and the nearest solid`)
})

test('nothing in the room stands between the camera and the bee line\'s own stretches', () => {
  // The camera looks from +x, +y, 70 degrees up from the ground: what is h above the road hides it for .364 h on its -x, -y side.
  const { track: { points } } = gardenLayouts.task(1), hidden = []
  points.forEach(([x, y, z], i) => {
    if (raced([x, y, z])) return
    for (const solid of garden.track.colliders) {
      if (solid.z1 <= z + 60) continue
      for (let t = 0; t <= .364 * (solid.z1 - z); t += 6) if (z + t / .364 >= solid.z0 - 2 && inside(solid, x + t * Math.SQRT1_2, y + t * Math.SQRT1_2)) { hidden.push(`${i} behind ${solid.name}`); break }
    }
  })
  assert.deepEqual(hidden, [])
})

test('no two lanes of the bee line are near enough to be taken for each other, and it never crosses itself', () => {
  const { track: { points }, things } = gardenLayouts.task(1), n = points.length
  let least = Infinity
  for (let i = 0; i < n; i++) for (let j = i + 25; j < n; j++) {
    if (n - j + i < 25 || Math.abs(points[i][2] - points[j][2]) >= 40) continue
    least = Math.min(least, Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]))
  }
  // Two and a half half-widths of the lawn's lanes, and those have kerbs.
  assert.ok(least >= 150, least.toFixed(0) + ' units between two lanes')
  assert.ok(things.filter(({ kind }) => kind === 'kerbRed' || kind === 'kerbWhite').length > 150)
  assert.ok(things.filter(({ kind }) => kind === 'plank').length > 100)
})

test('a lap of the bee line with nothing after the car is clean', () => {
  const race = gardenRace(gardenLayouts.task(1)), me = race.join(0), mind = aiDriver(race.course, 5, .6), { n } = race.course
  let went = 0, before = me.sample, k = 0
  for (; k < 120 * 120 && went < n; k++) {
    race.step([{ slot: 0, controls: mind.drive(me) }])
    const { car } = me, step = ((me.sample - before + n * 1.5) % n) - n / 2
    went += step
    before = me.sample
    // It falls once, as the race does: off the tree on to the trampoline.
    assert.ok(car.phase !== 'crashed' && (car.phase !== 'fall' || car.z > 300), `${car.phase} at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}, ${car.z.toFixed(0)}`)
  }
  assert.ok(went >= n, 'it gets round')
  assert.equal(me.recovery, 0)
  assert.ok(k / 120 > 45 && k / 120 < 90, (k / 120).toFixed(1) + ' s')
})

test('the game\'s driver gets all its honey and is never stung; a slow one is stung; one that never moves over is carried off three times', () => {
  const spilt = game => game.rule.jars().filter(jar => jar.since >= 0).length
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const careful = play(seed)
    assert.equal(careful.run.result.stars, 3, `seed ${seed}: ${careful.run.result.line}`)
    assert.equal(careful.me.recovery, 0)
    assert.ok(careful.run.time > 45 && careful.run.time < 90, careful.run.time.toFixed(1) + ' s')
    assert.equal(spilt(careful), honeyAt().length)
  }
  // Seeds change nothing on this road, so it is the pace that is varied.
  const stars = pace => play(1, { pace }).run.result.stars
  for (const pace of [.9, .8]) assert.equal(stars(pace), 3, 'pace ' + pace)
  assert.ok(stars(.7) < 3 && stars(.7) >= 1, 'pace .7')
  assert.equal(stars(.6), 0)
  const careless = play(1, { careless: true })
  assert.deepEqual([careless.run.result.stars, spilt(careless)], [0, 0])
  assert.ok(careless.run.time < 40)
})

test('the honey stands at the edge of the road, out of reach of whoever keeps to the middle, and far enough apart to matter', () => {
  const game = campaignEvent('garden', 'task', { seed: 1 }), jars = game.rule.jars(), { course } = game.race
  assert.equal(jars.length, 9)
  jars.forEach((jar, i) => {
    const at = course.locate(jar.x, jar.y, jar.z)
    assert.ok(at.score > honey.reach + carHalfWidth, `jar ${i} is ${at.score.toFixed(0)} from the middle`)
    if (i) assert.ok(jar.units - jars[i - 1].units > 1200, `jar ${i} is ${(jar.units - jars[i - 1].units).toFixed(0)} after the one before`)
  })
})

test('the swarm picks the car up, carries it back down the road and puts it down, and the driver has no say meanwhile', () => {
  const game = campaignEvent('garden', 'task', { seed: 1 }), drive = campaignPilot(game)
  // Round to the lane by the pond, then stop.
  for (let k = 0; k < 14 * 120; k++) game.step(drive())
  let k = 0
  for (; k < 30 * 120 && !game.rule.swarm().carrying; k++) game.step(idle)
  assert.ok(game.rule.swarm().carrying && game.run.moments.includes('grab'))
  const from = { ...game.me.car }, units = game.run.along
  let peak = 0
  for (k = 0; k < 10 * 120 && game.rule.swarm().carrying; k++) {
    game.step({ ...idle, gas: true, steering: 1, right: true })
    peak = Math.max(peak, game.me.car.z - from.z)
  }
  const { car } = game.me
  assert.ok(peak > 40, 'lifted ' + peak.toFixed(0))
  assert.ok(Math.abs(k / 120 - honey.takes) < .1)
  assert.ok(Math.hypot(car.x - from.x, car.y - from.y) > 250, 'carried ' + Math.hypot(car.x - from.x, car.y - from.y).toFixed(0))
  // It lands, and is left alone long enough to get going again.
  for (k = 0; k < 60; k++) game.step(idle)
  const down = game.race.course.locate(car.x, car.y, car.z).score
  assert.ok(down < 20, 'put down ' + down.toFixed(0) + ' from the middle of the road')
  for (k = 0; k < 60; k++) game.step(drive())
  assert.ok(car.phase !== 'crashed' && game.me.recovery === 0 && !game.rule.swarm().carrying && game.rule.swarm().gap > 300)
})
