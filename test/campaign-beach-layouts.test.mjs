// The Beach's task and boss on roads of their own (src/campaign/layouts/beach.ts), driven by the game's computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import test from 'node:test'
import { beach } from '../src/beach/beach-course.ts'
import { campaignEvent, rules } from '../src/campaign/events.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'
import { beachLayouts, tideDecks } from '../src/campaign/layouts/beach.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { trackRace } from '../server/garage-race.ts'

// Nothing on the Beach is drawn by lot, so every seed is the same drive: what differs between drivers is how fast they are.
const seeds = [1, 2, 3, 4, 5, 6, 7, 8], quick = [1, .98, .96, .94, .92, .9], slow = [.76, .74, .72, .7, .68, .66]
function play(event, seed, driver = {}) {
  const game = campaignEvent('beach', event, { seed }), drive = campaignPilot(game, driver)
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
  assert.equal(game.run.phase, 'done', `beach ${event}, seed ${seed}`)
  return game
}
const lengthOf = points => points.reduce((sum, point, i) => { const next = points[(i + 1) % points.length]; return sum + Math.hypot(next[0] - point[0], next[1] - point[1]) }, 0)
/** How far a spot is from a collider's footprint: 0 inside it. */
function far(c, x, y) {
  const dx = x - c.x, dy = y - c.y, cos = Math.cos(c.heading ?? 0), sin = Math.sin(c.heading ?? 0), along = dx * cos + dy * sin, across = dy * cos - dx * sin
  return c.outline ? Math.max(0, Math.hypot(along, across) - c.halfX) : Math.hypot(Math.max(0, Math.abs(along) - c.halfX), Math.max(0, Math.abs(across) - c.halfY))
}
const room = new Set(beach.track.colliders)

test('the Beach’s task and boss each have a road of their own, all the way round the beach', () => {
  const race = lengthOf(beach.track.points)
  for (const event of ['task', 'boss']) {
    const { track, edges, things } = beachLayouts[event](1), long = lengthOf(track.points), xs = track.points.map(point => point[0]), ys = track.points.map(point => point[1])
    assert.ok(long >= race * .7, `${event}: ${long.toFixed(0)} long, the race is ${race.toFixed(0)}`)
    // From the groyne to the rocks, and from the duckboards under the dune to the water's edge.
    assert.ok(Math.min(...xs) < -2300 && Math.max(...xs) > 2200 && Math.min(...ys) < -1300 && Math.max(...ys) > 900, event)
    assert.equal(edges.length, track.points.length)
    assert.ok(Math.min(...edges) >= 60, `${event}: ${Math.min(...edges)} at its narrowest`)
    assert.equal(track.gates.length, 0)
    // A bed under it wherever it is on the sand, edges, and arrows the way it goes.
    for (const kind of ['bedSand', 'deck', 'lane', 'grid']) assert.ok(things.some(thing => thing.kind === kind), `${event}: no ${kind}`)
    assert.ok(things.filter(thing => thing.kind === 'grid').length >= track.points.length / 10, `${event}: arrows`)
    assert.equal(campaignEvent('beach', event, { seed: 1 }).own, true)
    assert.equal(campaignEvent('beach', event, { seed: 1 }).race.course.n, track.points.length)
  }
  assert.equal(campaignEvent('beach', 'race', { seed: 1 }).own, false)
  assert.equal(campaignEvent('beach', 'race', { seed: 1 }).race.course.n, beach.track.points.length)
})

test('both roads keep clear of what stands on the beach, have ground under all of their width, and never go behind anything', () => {
  for (const event of ['task', 'boss']) {
    const { track, edges } = beachLayouts[event](1), { points } = track, n = points.length, world = garageWorld(track)
    points.forEach(([x, y, z], i) => {
      for (const c of track.colliders) {
        // Nothing of the room's that a car cannot climb or go under stands in the car's way down the middle of the road. (The road's own
        // kerbs, rails and boulders are another matter: those are what there is to hit.)
        if (room.has(c) && c.z1 > z + 8 && c.z0 <= z + 40) assert.ok(far(c, x, y) >= 50, `${event}: point ${i} is ${far(c, x, y).toFixed(0)} from ${c.name}`)
        // The car is never behind anything: the camera looks down from +x, +y at 70 degrees, so the line from the car to it rises 2.75 for
        // every unit it goes that way. Nothing that stands more than 60 above the road is on that line.
        if (c.z1 > z + 60) for (let s = 0; s <= (c.z1 - z) / 2.75; s += 4) {
          const up = z + s * 2.75
          assert.ok(up < c.z0 || far(c, x + s * Math.SQRT1_2, y + s * Math.SQRT1_2) > 0, `${event}: point ${i} is behind ${c.name}`)
        }
      }
      // Never over the moat, the dug hole, a pool or the sea, nor half on a step.
      const a = points[(i + n - 1) % n], b = points[(i + 1) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (const side of [-1, 0, 1]) {
        const px = x - (b[1] - a[1]) / long * (edges[i] - 4) * side, py = y + (b[0] - a[0]) / long * (edges[i] - 4) * side
        const under = world.support(px, py, z + 40, 1000)
        assert.ok(under && under.kind !== 'pit' && Math.abs(under.height - z) < 30, `${event}: point ${i}, ${side} of the road, is over ${under ? under.kind + ' at ' + under.height.toFixed(0) : 'nothing'}`)
      }
    })
    // Two stretches of the road at the same height are never close enough to take one for the other.
    for (let i = 0; i < n; i++) for (let j = i + 28; j < n; j++) {
      if (n - (j - i) < 28 || Math.abs(points[i][2] - points[j][2]) > 30) continue
      const apart = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) / Math.max(edges[i], edges[j])
      assert.ok(apart >= 2.5, `${event}: points ${i} and ${j} are ${apart.toFixed(2)} half widths apart`)
    }
  }
})

test('a lap of each road with nothing going on is clean at an easy pace: no crash, no rescue, and never off the road', () => {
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

test('the shell trail: its shells lie on the road in order, to one side and the other, clear of everything', () => {
  const { track, edges, pickups } = beachLayouts.task(1), game = campaignEvent('beach', 'task', { seed: 1 })
  assert.equal(pickups.length, rules.shells.count)
  assert.equal(game.pickups.length, rules.shells.count)
  pickups.forEach((shell, i) => {
    if (i) assert.ok(shell.sample > pickups[i - 1].sample + 8, `shell ${i} is at ${shell.sample}, the one before at ${pickups[i - 1].sample}`)
    assert.ok(Math.abs(shell.off) >= 20 && Math.abs(shell.off) <= edges[shell.sample] - 22, `shell ${i} is ${shell.off.toFixed(0)} over on a road ${edges[shell.sample]} wide`)
    for (const c of track.colliders) if (c.z1 > shell.z + 6 && c.z0 <= shell.z + 40) assert.ok(far(c, shell.x, shell.y) >= 30, `shell ${i} is ${far(c, shell.x, shell.y).toFixed(0)} from ${c.name}`)
  })
  assert.ok(pickups.some(shell => shell.off > 0) && pickups.some(shell => shell.off < 0))
  // The first two are out at the start, and the rest come out two at a time.
  assert.deepEqual(game.pickups.map(shell => shell.shown).slice(0, 3), [true, true, false])
})

test('the shell trail: the game’s driver has them all in 45 to 90 seconds, a slower one runs out of time, and a careless one finds none', () => {
  for (const seed of seeds) {
    const careful = play('task', seed), careless = play('task', seed, { careless: true })
    assert.equal(careful.run.result.stars, 3, `seed ${seed}: ${careful.run.result.line}`)
    assert.ok(careful.run.time >= 45 && careful.run.time <= 90, `seed ${seed}: ${careful.run.time.toFixed(1)} s`)
    assert.equal(careful.me.recovery, 0)
    assert.ok(careless.run.result.stars <= 1, `seed ${seed}: careless ${careless.run.result.line}`)
  }
  for (const pace of quick) assert.ok(play('task', 1, { pace }).run.result.stars >= 2, `pace ${pace}`)
  const slower = slow.map(pace => play('task', 1, { pace }).run.result.stars)
  assert.ok(slower.every(stars => stars <= 2) && slower.filter(stars => stars >= 1).length > slow.length / 2, `stars at paces ${slow}: ${slower}`)
})

test('the tide: high ground, boards and a few mounds to choose between, and nothing at all between the castle and the rocks', () => {
  const game = campaignEvent('beach', 'boss', { seed: 1 }), { course } = game.race, { points } = beachLayouts.boss(1).track
  // High ground on the road itself: the duckboards do not count (16), the castle, the rocks, the boardwalks and the groyne do.
  const high = points.filter(point => point[2] > 38).length
  assert.ok(high > points.length * .2 && high < points.length * .6, `${high} of ${points.length} points are high ground`)
  assert.ok(tideDecks.length >= 1)
  // The mounds are only shown as the car comes to them: drive the lap and gather them.
  const drive = campaignPilot(game), mounds = new Map()
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    for (const mark of game.rule.marks()) if (mark.tone === 'safe') mounds.set(`${Math.round(mark.x)},${Math.round(mark.y)}`, mark)
  }
  assert.ok(mounds.size >= 3 && mounds.size <= 8, `${mounds.size} mounds`)
  for (const mark of mounds.values()) {
    assert.ok(!(mark.y > 100 && mark.x > -300 && mark.x < 2000), `a mound at ${mark.x.toFixed(0)}, ${mark.y.toFixed(0)}, on the run from the castle to the rocks`)
    assert.ok(course.locate(mark.x, mark.y, 0).score < 40, 'a mound off the road')
  }
})

test('the tide: the game’s driver is high and dry in 45 to 90 seconds, a slower one is washed off, and one who never stops is out', () => {
  for (const seed of seeds) {
    const careful = play('boss', seed), careless = play('boss', seed, { careless: true })
    assert.equal(careful.run.result.stars, 3, `seed ${seed}: ${careful.run.result.line}`)
    assert.ok(careful.run.time >= 45 && careful.run.time <= 90, `seed ${seed}: ${careful.run.time.toFixed(1)} s`)
    assert.ok(careless.run.result.stars <= 1, `seed ${seed}: careless ${careless.run.result.line}`)
  }
  for (const pace of quick) assert.ok(play('boss', 1, { pace }).run.result.stars >= 2, `pace ${pace}`)
  for (const pace of slow) {
    const game = play('boss', 1, { pace })
    assert.ok(game.run.result.stars >= 1 && game.run.result.stars <= 2, `pace ${pace}: ${game.run.result.line}`)
    assert.ok(game.me.recovery >= 1, `pace ${pace}: never washed off`)
  }
})
