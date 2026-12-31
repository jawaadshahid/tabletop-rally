// The Garage's boss on its own road (src/campaign/layouts/garage.ts), driven by a computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignEvent } from '../src/campaign/events.ts'
import { garageLayouts } from '../src/campaign/layouts/garage.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { maxRoadSpeed } from '../src/driving.ts'
import { track } from '../src/garage/garage-course.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'

function play(driver, seed) {
  const game = campaignEvent('garage', 'boss', { seed }), drive = campaignPilot(game, driver)
  for (let k = 0; k < 200 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
  assert.equal(game.run.phase, 'done', 'seed ' + seed)
  return game
}
/** How far a spot is from a box that lies on the floor. */
function clear(box, x, y) {
  const cos = Math.cos(box.heading ?? 0), sin = Math.sin(box.heading ?? 0), dx = x - box.x, dy = y - box.y
  const along = Math.abs(dx * cos + dy * sin) - box.halfX, across = Math.abs(dy * cos - dx * sin) - box.halfY
  return Math.hypot(Math.max(along, 0), Math.max(across, 0)) + Math.min(0, Math.max(along, across))
}
const lengthOf = points => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]) }, 0)

test('the vacuum has a road of its own round the washer, and the gym circuit keeps the road of the race', () => {
  assert.equal(garageLayouts.task, undefined)
  const { track: own, edges } = garageLayouts.boss(1), { points } = own
  assert.equal(edges.length, points.length)
  const shared = points.filter(([x, y, z]) => track.points.some(p => Math.abs(p[2] - z) < 40 && Math.hypot(p[0] - x, p[1] - y) < 60)).length / points.length
  assert.ok(shared < .4, `${Math.round(shared * 100)}% of it is the road of the race`)
  assert.ok(lengthOf(points) < lengthOf(track.points) / 3)
  // Nothing in the shed that is as low as the road stands in it, or within 12 of its edge. The rails of its own board are not the shed's.
  // Its board is the one place where it is off the floor: there it goes over the ladder, and is clear of the top of it wherever a car is over it.
  const ladder = track.colliders.find(box => box.name === 'Collide.Ladder.24'), raised = points.filter(p => p[2] > 0)
  let tightest = Infinity
  points.forEach(([x, y, z], i) => { for (const box of track.colliders) if (box.z0 < z + 30 && box.z1 > z + 2 && !(z > 0 && box === ladder)) tightest = Math.min(tightest, clear(box, x, y) - edges[i]) })
  assert.ok(tightest >= 12, 'the nearest thing is ' + tightest.toFixed(1) + ' from its edge')
  assert.ok(raised.length > 12 && raised.some(([x, y]) => clear(ladder, x, y) < 0))
  for (const [x, y, z] of raised) assert.ok(clear(ladder, x, y) > 24 || z > ladder.z1 + 4, `${x}, ${y}, ${z}`)
})

test('its road goes by the pedal and not over it, and comes to it only after the vacuum can be soaked', () => {
  const { points } = garageLayouts.boss(1).track, { trigger, jet } = track.washer, n = points.length
  const game = campaignEvent('garage', 'boss', { seed: 1 }), { course } = game.race, per = course.length / n
  const near = points.reduce((best, p, i) => Math.hypot(p[0] - trigger.x, p[1] - trigger.y) < Math.hypot(points[best][0] - trigger.x, points[best][1] - trigger.y) ? i : best, 0), [x, y] = points[near]
  // To one side of it, further than a driver wanders, and near enough to swing over.
  assert.ok(Math.abs(x - trigger.x) > trigger.halfX + 30 && Math.abs(x - trigger.x) < 130 && Math.abs(y - trigger.y) < 12, `${x}, ${y}`)
  // Up the shed, so that the jet is behind a car on the pedal, where the vacuum is.
  const before = points[(near - 8 + n) % n]
  assert.ok(before[1] < jet.y + jet.halfY && Math.abs(before[0] - jet.x) < jet.halfX)
  // The vacuum cannot be soaked in the first 12 s (rules.ts). Nobody gets to the pedal sooner, and from the pedal there is time to see it stop
  // before the third lap is up.
  const ahead = ((near - game.me.sample + n) % n) * per
  assert.ok(ahead > 12.5 * maxRoadSpeed, Math.round(ahead) + ' to the pedal')
  assert.ok(course.length - ahead > 2.5 * maxRoadSpeed)
  // It starts on the road, facing along it, with nothing in the way.
  const { car } = game.me, at = course.locate(car.x, car.y, car.z), pose = course.pose(at.sample)
  assert.ok(at.score < 30 && Math.abs(Math.atan2(Math.sin(car.heading - pose.heading), Math.cos(car.heading - pose.heading))) < .1)
})

test('a driver who goes over the pedal shorts the vacuum out, and one who keeps to the middle of the road never does', () => {
  for (const seed of [1, 2, 3, 4]) {
    const careful = play({ pace: 1 }, seed), careless = play({ pace: 1, careless: true }, seed)
    assert.ok(careful.run.result.stars >= 2, `seed ${seed}: ${careful.run.result.stars} stars, ${careful.run.result.line}`)
    assert.ok(careless.run.result.stars <= careful.run.result.stars)
    assert.equal(careless.run.result.stars, 0)
    assert.ok(careful.run.time < 60, careful.run.time.toFixed(0) + ' s')
  }
  // A slower one too.
  assert.ok(play({ pace: .75 }, 5).run.result.stars >= 2)
})

test('twice round it with nothing after the car: no crash, no fall, nobody put back, and never far from the road', () => {
  const layout = garageLayouts.boss(1), { gym } = layout.track
  const race = trackRace({ ...layout.track, gym: gym && { ...gym, robot: { ...gym.robot, height: -1 } } }, undefined, sample => layout.edges[sample])
  race.join(0)
  const me = race.driver(0), mind = aiDriver(race.course, 5, .6), { n } = race.course, phases = new Set()
  let came = 0, before = me.sample, far = 0, top = 0
  for (let k = 0; k < 120 * 120 && came < n * 2.05; k++) {
    race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
    const moved = (((me.sample - before) % n) + n) % n
    came += moved > n / 2 ? moved - n : moved
    before = me.sample
    phases.add(me.car.phase)
    far = Math.max(far, race.course.locate(me.car.x, me.car.y, me.car.z).score)
    top = Math.max(top, me.car.z)
  }
  assert.ok(came >= n * 2.05, 'it got ' + (came / n).toFixed(2) + ' times round')
  assert.deepEqual([...phases], ['surface'])
  assert.equal(me.recovery, 0)
  assert.ok(far < 45, far.toFixed(0) + ' from the road')
  // Over the ladder on the board, and no higher.
  assert.ok(top > 25 && top < 30, top.toFixed(1))
})
