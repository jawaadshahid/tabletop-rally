// The Bathroom's task and boss on roads of their own (src/campaign/layouts/bathroom.ts), each driven by a computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'
import { bathroom } from '../src/bathroom/bathroom-course.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { bathroomLayouts } from '../src/campaign/layouts/bathroom.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'

const events = ['task', 'boss'], seeds = [1, 2, 3, 4], sink = bathroom.hazards.sink
function play(event, driver, seed) {
  const game = campaignEvent('bathroom', event, { seed }), drive = campaignPilot(game, driver), start = game.me.recovery
  let crashes = 0, was = '', splashes = 0
  for (let k = 0; k < 200 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    if (game.me.car.phase === 'crashed' && was !== 'crashed') crashes++
    was = game.me.car.phase
    splashes += game.run.moments.splice(0).filter(moment => moment === 'grab').length
  }
  assert.equal(game.run.phase, 'done', event)
  return { game, stars: game.run.result.stars, time: game.run.time, crashes, recoveries: game.me.recovery - start, splashes }
}
/** How near this spot is to a box, seen from above. */
const gap = (box, x, y) => {
  const cos = Math.cos(box.heading), sin = Math.sin(box.heading), dx = x - box.x, dy = y - box.y
  return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY))
}
/** What a layout has put there to drive on, by itself. */
const boards = layout => garageWorld({ ...layout.track, surfaces: layout.track.surfaces.slice(bathroom.track.surfaces.length) })

test('the Bathroom’s task and boss each have a road that is not the race’s', () => {
  const race = bathroom.track.points
  for (const event of events) {
    const { track, edges } = bathroomLayouts[event](1), { points } = track
    const shared = points.filter(p => race.some(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 60)).length
    assert.ok(shared < points.length * .4, `${event}: ${shared} of ${points.length} points are on the race’s road`)
    assert.equal(edges.length, points.length)
    assert.equal(track.gates.length, 0)
    const length = points.reduce((sum, p, i) => sum + Math.hypot(points[(i + 1) % points.length][0] - p[0], points[(i + 1) % points.length][1] - p[1]), 0)
    assert.ok(length > 9000 && length < 12000, `${event}: ${length.toFixed(0)} units round`)
    assert.ok(campaignEvent('bathroom', event).own)
  }
  assert.ok(!campaignEvent('bathroom', 'race').own)
})

test('every point of both roads stands on something, clear of what is in the room', () => {
  for (const event of events) {
    const layout = bathroomLayouts[event](1), { track, edges } = layout, world = garageWorld(track), own = boards(layout)
    track.points.forEach(([x, y, z], i) => {
      const under = world.support(x, y, z + 6)
      assert.ok(under && Math.abs(under.height - z) <= 3, `${event}: point ${i} at ${x}, ${y}, ${z} has ${under?.height} under it`)
      const board = own.support(x, y, z + 3), onBoard = !!board && Math.abs(board.height - z) < 3
      // On the floor and the vanity, the tape keeps its distance from whatever a car there would run into.
      if (!onBoard) for (const box of bathroom.track.colliders) {
        if (box.z1 < z + 2 || box.z0 > z + 26) continue
        assert.ok(gap(box, x, y) >= edges[i] + 12, `${event}: point ${i} at ${x}, ${y} is ${gap(box, x, y).toFixed(0)} from ${box.name}, with ${edges[i]} of road`)
      }
      assert.ok(edges[i] >= 16)
    })
    // A board is higher than anything it goes over, by more than it is thick.
    for (const box of bathroom.track.colliders) {
      const cos = Math.cos(box.heading), sin = Math.sin(box.heading)
      for (let u = -1; u <= 1; u += .25) for (let v = -1; v <= 1; v += .5) {
        const x = box.x + u * box.halfX * cos - v * box.halfY * sin, y = box.y + u * box.halfX * sin + v * box.halfY * cos, over = own.support(x, y, 1e4)
        if (over && box.z0 < over.height) assert.ok(over.height - box.z1 > 5.5, `${event}: ${box.name} at ${box.x}, ${box.y} reaches ${box.z1} under a board at ${over.height.toFixed(1)}`)
      }
    }
  }
})

test('a lap of each road with nothing else going on is a clean one', () => {
  for (const event of events) {
    const { track, edges } = bathroomLayouts[event](1), race = trackRace(track, undefined, sample => edges[sample]), me = race.join(0), mind = aiDriver(race.course, 5, .6), { n } = race.course
    let came = 0, before = me.sample, crashes = 0, falls = 0, far = 0, was = ''
    for (let k = 0; k < 120 * 120 && came < n * 1.1; k++) {
      race.step([{ slot: 0, controls: mind.drive(me) }], true, true)
      const moved = ((me.sample - before) % n + n) % n, { car } = me
      came += moved > n / 2 ? moved - n : moved
      before = me.sample
      if (car.phase === 'crashed' && was !== 'crashed') crashes++
      if (car.phase === 'fall' && was !== 'fall') falls++
      was = car.phase
      far = Math.max(far, Math.abs(race.course.locate(car.x, car.y, car.z, me.sample).lateral))
    }
    assert.ok(came >= n * 1.1, `${event}: it got ${(came / n).toFixed(2)} of the way round`)
    assert.deepEqual({ crashes, falls, recoveries: me.recovery }, { crashes: 0, falls: 0, recoveries: 0 }, event)
    assert.ok(far < 40, `${event}: ${far.toFixed(0)} units from the middle of its road`)
  }
})

test('the dry run threads the wet: the game’s driver stays dry, and one who never moves over does not', () => {
  const { track, things } = bathroomLayouts.task(1), { points } = track, world = garageWorld(track)
  // rules.ts moves the game's driver to the right for points 386 to 420 of a road here, and for 446 to 474. The puddle between the crate
  // and the towels has to be in the first, and the road's own spill in the second, with room to the right of it. Everywhere else the
  // middle of the road is dry.
  const wet = points.flatMap(([x, y, z], i) => world.support(x, y, z + 6)?.kind === 'wet' ? [i] : []), first = wet.filter(i => i < 430), second = wet.filter(i => i >= 430)
  assert.ok(first.length > 8 && first[0] >= 390 && first.at(-1) <= 416, `the road is wet at points ${first[0]} to ${first.at(-1)}`)
  assert.ok(second.length > 5 && second[0] >= 450 && second.at(-1) <= 470, `the road is wet at points ${second[0]} to ${second.at(-1)}`)
  for (let i = 446; i < points.length; i++) {
    const [x, y] = points[i], [nx, ny] = points[(i + 1) % points.length], long = Math.hypot(nx - x, ny - y), dry = [x + (ny - y) / long * 62, y - (nx - x) / long * 62]
    assert.ok(world.support(dry[0], dry[1], 6)?.kind !== 'wet', `62 to the right of point ${i} is wet`)
    assert.ok(bathroom.track.colliders.every(box => box.z0 > 26 || gap(box, dry[0], dry[1]) > 40), `62 to the right of point ${i} something stands`)
  }
  // The spill is drawn where it is wet.
  const drawn = things.filter(thing => thing.kind === 'print'), [sx, sy] = points[Math.round((second[0] + second.at(-1)) / 2)]
  assert.ok(drawn.length >= 3 && drawn.every(slab => Math.hypot(slab.x - sx, slab.y - sy) < 40), 'the spill')
  assert.ok(points.length < 628)
  // The shower's tray is never the road: the dry board behind it is.
  const { shower } = bathroom.hazards
  for (const [x, y] of points) assert.ok(!(Math.abs(x - shower.x) < shower.halfX && Math.abs(y - shower.y) < shower.halfY && y < shower.dry + 12), `${x}, ${y} is in the shower`)
  for (const seed of seeds) {
    const careful = play('task', { pace: 1, careless: false }, seed), careless = play('task', { pace: 1, careless: true }, seed)
    assert.deepEqual([careful.stars, careful.splashes, careful.crashes, careful.recoveries], [3, 0, 0, 0], 'seed ' + seed)
    assert.deepEqual([careless.stars, careless.splashes], [0, 4], 'careless, seed ' + seed)
    assert.ok(careful.time < 100, careful.time.toFixed(0) + ' s')
  }
  // It does not depend on when the shower and the tap come on: slower drivers stay dry too.
  for (const pace of [.85, .7, .55]) assert.equal(play('task', { pace, careless: false }, 1).stars, 3, 'pace ' + pace)
})

test('the big wave is outrun up to the basin, and ends over its plughole', () => {
  const game = campaignEvent('bathroom', 'boss'), { course } = game.race, plug = course.locate(sink.x, sink.y, sink.z)
  assert.ok(plug.score < 5, `the road is ${plug.score.toFixed(0)} from the plughole`)
  // Past the plughole once, and round to it again.
  const laps = ((plug.sample - course.finishSample + course.n) % course.n + course.n) / course.n
  assert.ok(laps > 1.25 && laps < 1.6, laps.toFixed(2) + ' laps')
  for (const seed of seeds) {
    const careful = play('boss', { pace: 1, careless: false }, seed), careless = play('boss', { pace: 1, careless: true }, seed)
    assert.deepEqual([careful.stars, careful.crashes, careful.recoveries], [3, 0, 0], 'seed ' + seed)
    assert.ok(careless.stars <= careful.stars)
    assert.ok(Math.hypot(careful.game.me.car.x - sink.x, careful.game.me.car.y - sink.y) < 700 && careful.game.me.car.z > 380, 'it ends on the vanity')
    assert.ok(careful.time > 30 && careful.time < 60, careful.time.toFixed(0) + ' s')
  }
  assert.ok(play('boss', { pace: .75, careless: false }, 1).stars >= 2)
  // Too slow a driver is caught, as on the race's road.
  assert.equal(play('boss', { pace: .5, careless: false }, 1).stars, 0)
})
