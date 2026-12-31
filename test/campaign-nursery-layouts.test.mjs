// The Nursery's task on a road of its own (src/campaign/layouts/nursery.ts): it is there, it is not the race's road, it stands clear of
// the room, and the game's own driver can drive it and pop every bubble on it. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { campaignEvent, rules } from '../src/campaign/events.ts'
import { nurseryLayouts } from '../src/campaign/layouts/nursery.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { nursery } from '../src/nursery/nursery-course.ts'

function play(driver, seed) {
  const game = campaignEvent('nursery', 'task', { seed }), drive = campaignPilot(game, driver)
  for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
  assert.equal(game.run.phase, 'done')
  return game.run
}
/** How far a spot is from a box that stands on the floor. */
function away(box, x, y) {
  const cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0), a = Math.abs((x - box.x) * cos + (y - box.y) * sin) - box.halfX, b = Math.abs((y - box.y) * cos - (x - box.x) * sin) - box.halfY
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0)
}

test('bubble trouble has a road of its own: on the floor, off the road of the race, and clear of everything in the room', () => {
  const { track, edges } = nurseryLayouts.task(1), { points } = track, race = nursery.track.points
  assert.ok(campaignEvent('nursery', 'task').own && !campaignEvent('nursery', 'race').own && !campaignEvent('nursery', 'boss').own)
  assert.equal(edges.length, points.length)
  assert.ok(points.every(([, , z]) => z === 0))
  // A fifth of the race's lap, and none of it.
  assert.ok(points.length > 200 && points.length < race.length / 4, String(points.length))
  const shared = points.filter(([x, y, z]) => race.some(p => Math.abs(p[2] - z) < 60 && Math.hypot(p[0] - x, p[1] - y) < 60)).length
  assert.ok(shared < points.length * .4, shared + ' of its points are on the road of the race')
  assert.equal(shared, 0)
  // Nothing that stands on the floor within the road and a little more: the blocks, the pouffe, the ball pit's wall, the baby monitor.
  const stands = [...track.colliders, ...track.loose.map(thing => ({ ...thing, z0: thing.z, z1: thing.z + thing.top }))].filter(box => box.z0 < 30 && box.z1 > 1)
  const tightest = Math.min(...points.map(([x, y], i) => Math.min(...stands.map(box => away(box, x, y))) - edges[i]))
  assert.ok(tightest >= 12, 'something is ' + tightest.toFixed(1) + ' from the edge of the road')
  // Out of the balls, off the train's line, and nowhere near the crib.
  const { pit, train, baby } = nursery.hazards
  for (const [x, y] of points) {
    assert.ok(Math.hypot(x - pit.x, y - pit.y) > pit.radius + 100)
    assert.ok(Math.hypot(x - train.x, y - train.y) < train.r - 100 || x > train.x)
    assert.ok(y > baby.pen.y1 + 600)
  }
  // The car starts on it, facing along it, with a straight in front.
  const { start } = track, ahead = points.filter(([x, y]) => Math.abs(y - start.y) < 1 && x < start.x && x > start.x - 180)
  assert.ok(Math.abs(Math.cos(start.heading) + 1) < 1e-6 && ahead.length >= 7)
})

test('bubble trouble on its own road: the driver pops every bubble with time to spare, and one who never moves over does not', () => {
  for (const seed of [1, 2, 3, 4]) {
    const good = play({}, seed), lazy = play({ careless: true }, seed)
    assert.deepEqual([good.result.stars, good.taken], [3, rules.bubbles.count], 'seed ' + seed)
    assert.ok(good.clock > rules.bubbles.clock / 4, good.clock.toFixed(1) + ' s left')
    assert.ok(lazy.result.stars === 0 && lazy.taken < rules.bubbles.stars[0], 'seed ' + seed + ': ' + lazy.taken)
  }
  // A slower driver has it too.
  for (const pace of [.9, .8, .7]) assert.equal(play({ pace }, 3).result.stars, 3, 'pace ' + pace)
})

test('a lap of the bubble road is clean: no crash, no fall, no being put back, and the car stays between the lines', () => {
  const game = campaignEvent('nursery', 'task', { seed: 2 }), { course } = game.race, { car } = game.me, mind = aiDriver(course, 5, .6), before = game.me.recovery
  let far = 0, went = 0, last = { x: car.x, y: car.y }
  for (let k = 0; k < 120 * 60 && went < course.length * 1.5; k++) {
    game.step(mind.drive(game.me))
    assert.ok(car.phase !== 'crashed' && car.phase !== 'fall' && Math.abs(car.z) < 1, car.phase + ' at ' + [car.x, car.y, car.z].map(Math.round))
    far = Math.max(far, Math.abs(course.locate(car.x, car.y, car.z).lateral))
    went += Math.hypot(car.x - last.x, car.y - last.y)
    last = { x: car.x, y: car.y }
  }
  assert.ok(went >= course.length * 1.5, 'it got ' + (went / course.length).toFixed(2) + ' of a lap')
  assert.equal(game.me.recovery, before)
  assert.ok(far < course.halfWidth, far.toFixed(1) + ' from the middle of the road')
  assert.equal(game.run.state.hits?.length ?? 0, 0)
})
