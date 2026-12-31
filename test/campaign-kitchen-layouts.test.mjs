// The Kitchen's task and boss on roads of their own (src/campaign/layouts/kitchen.ts), driven by the game's computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { rush } from '../src/campaign/crockery.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { kitchenFloors, kitchenLayouts, underDrawer } from '../src/campaign/layouts/kitchen.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { kitchen } from '../src/kitchen/kitchen-course.ts'

const floors = Object.entries(kitchenFloors).map(([name, make]) => ({ name, laid: make(1) }))
function play(event, driver = {}, seed = 3) {
  const game = campaignEvent('kitchen', event, { seed }), drive = campaignPilot(game, driver)
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
  assert.equal(game.run.phase, 'done', 'kitchen ' + event)
  return game.run.result.stars
}
/** The egg's round by a driver who keeps this far to one side of the road. */
function eggTo(side) {
  const game = campaignEvent('kitchen', 'task', { seed: 3 }), { course } = game.race
  const mind = aiDriver({ ...course, pose(sample) { const pose = course.pose(sample); return { ...pose, x: pose.x - Math.sin(pose.heading) * side, y: pose.y + Math.cos(pose.heading) * side } } }, 5, 1)
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) game.step(mind.drive(game.me))
  return game.run.result?.stars ?? 0
}

test('the egg goes round the floor on a road of its own, the race keeps its lap, and dinner rush waits for laps enough', () => {
  const race = kitchen.track.points, { track, edges, things } = kitchenLayouts.task(1)
  assert.equal(campaignEvent('kitchen', 'race', { seed: 3 }).race.course.n, race.length)
  assert.equal(campaignEvent('kitchen', 'task', { seed: 3 }).race.course.n, track.points.length)
  for (const { name, laid } of floors) {
    const { points, start, gates } = laid.track, shared = points.filter(([x, y]) => race.some(p => Math.hypot(p[0] - x, p[1] - y) < 60)).length
    assert.ok(shared < points.length * .4, `${name} is somewhere else: ${shared} of ${points.length} points are the race's`)
    assert.ok(points.every(p => p[2] === 0), name + ' is on the floor')
    assert.equal(gates.length, 0)
    assert.equal(laid.edges.length, points.length)
    // It starts on its road, facing along it, with a straight ahead.
    const at = points.findIndex(p => p[0] === start.x && p[1] === start.y), ahead = points[(at + 12) % points.length]
    assert.ok(at >= 0 && Math.hypot(ahead[0] - start.x - Math.cos(start.heading) * 12 * 21.8, ahead[1] - start.y - Math.sin(start.heading) * 12 * 21.8) < 3, name + ' starts on a straight')
  }
  assert.ok(track.points.length * 21.8 < race.length * 21.8 * .5, 'a third of the race’s lap, not all of it')
  // The two ways under the drawer have rulers between them, and each is wide enough for a car and the tape.
  const rulers = things.filter(thing => thing.kind === 'ruler'), [down, up] = underDrawer.lanes
  assert.equal(rulers.length, 2)
  assert.ok(rulers.every(ruler => ruler.x === underDrawer.fence) && down + edges[0] < underDrawer.fence - underDrawer.thick && underDrawer.fence + underDrawer.thick < up - edges[0])
  assert.equal(track.colliders.length, kitchen.track.colliders.length + 2)
  // The floor in front of the dishwasher is a ninth of the race's lap: too little for two laps of dinner.
  assert.ok(!kitchenLayouts.boss || rush.laps >= 5, 'dinner rush on its floor needs more laps than two')
  assert.ok(floors[1].laid.edges.every(half => half >= 2 * rush.reach.plate), 'room to move out from under a plate, either way')
})

test('no road of the Kitchen’s own comes nearer than its tape and a little more to anything that stands on the floor', () => {
  for (const { name, laid } of floors) {
    let tightest = Infinity
    laid.track.points.forEach(([x, y, z], i) => {
      for (const box of laid.track.colliders) {
        if (box.z0 >= z + 30 || box.z1 <= z + 2) continue
        const cos = Math.cos(box.heading), sin = Math.sin(box.heading), dx = x - box.x, dy = y - box.y
        tightest = Math.min(tightest, Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY)) - laid.edges[i])
      }
    })
    assert.ok(tightest >= 12, `${name}: ${tightest.toFixed(1)} clear of its tape`)
  }
})

test('a lap of each of them is clean: no crash, no fall, nothing to be put back from, and never off the road', () => {
  for (const { name, laid } of floors) {
    const race = kitchenRace(laid)
    race.join(0)
    const me = race.driver(0), mind = aiDriver(race.course, 5, .6), put = me.recovery
    let off = 0, steps = 0
    // Over the line it starts behind, and round to it again.
    for (; me.laps < 2 && steps < 120 * 120; steps++) {
      race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
      const { car } = me
      assert.ok(car.phase !== 'crashed' && car.phase !== 'fall' && car.phase !== 'jump', `${name}: ${car.phase} at ${Math.round(car.x)}, ${Math.round(car.y)}`)
      assert.ok(Math.abs(car.z) < 2, name + ' stays on the floor')
      off = Math.max(off, race.course.locate(car.x, car.y, car.z).score)
    }
    assert.equal(me.laps, 2, name + ' was driven all the way round')
    assert.equal(me.recovery, put, name)
    assert.ok(off < laid.edges[0] * .6, `${name}: ${off.toFixed(0)} from the middle at most`)
  }
})

test('special delivery: down the middle the egg arrives whole, out on the tape it cracks, and beyond it it is scrambled', () => {
  for (const seed of [1, 2, 3, 4]) {
    const careful = play('task', {}, seed)
    assert.ok(careful >= 2, 'seed ' + seed)
    assert.ok(play('task', { careless: true }, seed) <= careful, 'seed ' + seed)
  }
  assert.equal(play('task'), 3)
  // Nothing in its rules moves a driver over, so the careless one is the same driver. One who cannot keep to the road is not.
  for (const side of [-1, 1]) {
    assert.ok(eggTo(side * 60) < 3, 'on the tape')
    assert.equal(eggTo(side * 85), 0, 'outside it')
  }
})
