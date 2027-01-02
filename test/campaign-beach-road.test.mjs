// How the Beach's task and boss mark their roads (src/campaign/sand-road.ts), what lies on the shell trail (seashells.ts), and what becomes of a
// car that drops off the ramp, the groyne, the boxes or the rocks (on-boards.ts).
import assert from 'node:assert/strict'
import test from 'node:test'
import { beach } from '../src/beach/beach-course.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { roomLayouts } from '../src/campaign/room-layouts.ts'
import { pave } from '../src/campaign/paving.ts'
import { besides, lies, scored, strokesOf } from '../src/campaign/sand-road.ts'
import { shellTriangles } from '../src/campaign/seashells.ts'
import { garageWorld } from '../src/garage/garage-physics.ts'

const { support } = garageWorld(beach.track), sand = new Set(['sand', 'damp', 'track', 'wrack', 'castle', 'bank'])
for (const event of ['task', 'boss']) test(`beach ${event}: its road is drawn in the sand, and in chalk on what is not sand`, () => {
  const { track, things } = roomLayouts.beach[event](1), { support } = garageWorld(track), { paving, rest } = pave(track, things), strokes = strokesOf(paving)
  // Nothing of it is left to be laid on the beach as strips and boxes.
  assert.equal(rest.filter(({ kind }) => kind === 'lane' || kind === 'deck').length, 0)
  const on = list => list.flatMap(({ line }) => line.filter((_, i) => i > 1 && i < line.length - 2)).map(([x, y, z]) => support(x, y, z + 14, 60)?.kind)
  const inSand = on(strokes.sand), chalked = on(strokes.chalk)
  assert.ok(inSand.length > 1500 && inSand.filter(kind => sand.has(kind)).length > inSand.length * .97, 'lines in the sand are in sand')
  assert.ok(chalked.length > 300 && chalked.filter(kind => !sand.has(kind)).length > chalked.length * .9, 'chalk is on boards and rock')
  const data = scored(strokes.sand, paving.beds), middles = strokes.sand.flatMap(({ line }) => line)
  for (const [x, y] of middles) {
    const col = Math.round((x / 545 / 9.6 + .5) * 1536 - .5), row = Math.round((y / 545 / 7.2 + .5) * 1152 - .5)
    assert.ok(data[2 * (row * 1536 + col)] < 60, `no line at ${x}, ${y}`)
  }
})
test('sand that one of the race’s shells was pressed into takes the light of clean sand near it', () => {
  const data = besides([{ corners: [300, 1040, 312, 1040, 300, 1050], round: 12 }]), moved = []
  for (let i = 0; i < data.length; i += 2) if (data[i] !== 128 || data[i + 1] !== 128) moved.push(Math.hypot(data[i] - 128, data[i + 1] - 128))
  assert.ok(moved.length > 15 && moved.length < 60 && Math.max(...moved) < 6)
})
test('the trail’s shells lie on what is under them, and two at once are light to draw', () => {
  const { pickups } = campaignEvent('beach', 'task', { seed: 1 })
  for (const { x, y, z } of pickups) { const { normal, lift } = lies(x, y, z); assert.ok(normal[2] > .9 && lift >= 0 && lift < 20) }
  assert.ok(pickups.some(({ x, y, z }) => lies(x, y, z).lift > 5), 'one lies on a book')
  assert.ok(Math.max(...shellTriangles()) < 1700)
})

/** What is below the road beside a point of it, on one side: a spot on the beach well under it that a car can fall to. */
function under(course, at, side) {
  const { x, y, z, heading } = course.pose(at)
  for (const off of [100, 80, 120]) {
    const to = { x: x - Math.sin(heading) * off * side, y: y + Math.cos(heading) * off * side }, on = support(to.x, to.y, z - 14, 0)
    if (on && on.height < z - 20) return { ...to, z: on.height }
  }
}
for (const event of ['race', 'task', 'boss']) test(`beach ${event}: a car that drops off either side of anything high is soon back on the road before it`, () => {
  let drops = 0
  for (const side of [-1, 1]) {
    // Driven round by the computer, and dropped over the side every so often: the ramp, the fish boxes, the groyne, the rocks.
    const game = campaignEvent('beach', event, { seed: 1 }), drive = campaignPilot(game), { me } = game, { car } = me, { course } = game.race
    let next = 0
    for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) {
      game.step(drive())
      const at = Math.round(me.sample) % course.n
      if (game.run.phase !== 'running' || car.phase !== 'surface' || k < next || course.pose(at).z < 30 || Math.abs(car.z - course.pose(at).z) > 6) continue
      const to = under(course, at, side)
      if (!to) continue
      drops++
      Object.assign(car, { ...to, vx: 0, vy: 0, vz: 0, phase: 'surface', peak: to.z })
      let t = 0, good = 0
      // On the road again, the right way round, and for half a second: nobody touches the controls.
      for (; t < 5 * 120 && good < 60 && game.run.phase !== 'done'; t++) {
        game.step({ left: false, right: false, gas: false, brake: false })
        const spot = course.locate(car.x, car.y, car.z)
        good = car.phase === 'surface' && Math.abs(spot.dz) < 12 && spot.score < 60 && Math.cos(car.heading - course.pose(spot.sample).heading) > .9 ? good + 1 : 0
      }
      if (game.run.phase === 'done') break
      assert.ok(t < 4.5 * 120, `${event} ${at} ${side}: not back after ${(t / 120).toFixed(1)} s`)
      const gained = ((me.sample - at) % course.n + course.n) % course.n
      assert.ok(gained < 4 || gained > course.n * .85, `${event} ${at} ${side}: put ${gained.toFixed(0)} on`)
      next = k + 5 * 120
    }
  }
  assert.ok(drops >= 8, `${drops} drops`)
})
