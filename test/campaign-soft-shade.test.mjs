// The shade on a board that an event lays in a room: soft at its edge, as the room's baked shadows are, and softer the further what throws it is.
import assert from 'node:assert/strict'
import test from 'node:test'
import { Vec3 } from 'playcanvas'
import { roomShade, sunPast } from '../src/campaign/soft-shade.ts'

/** A room with one square plate in it, two metres wide and this high, its edge over x = 0, under a sun this far over to one side. */
function plateAt(high, up = new Vec3(0, 1, 0)) {
  const at = [0, high, -1, 2, high, -1, 2, high, 1, 0, high, -1, 2, high, 1, 0, high, 1]
  const nodes = { 'Room shadows': { findComponents: () => [{ meshInstances: [{ mesh: { getPositions: into => into.push(...at) } }] }] }, 'Sun on what moves': { up } }
  return sunPast({ root: { findByName: name => nodes[name] ?? null } })
}
/** How wide the edge of its shadow is on the floor, in metres. */
const edge = high => { const xs = Array.from({ length: 401 }, (_, i) => -.1 + i * .0005), lit = plateAt(high)(xs.flatMap(x => [x, 0, 0])); return lit.filter(v => v > 0 && v < 1).length * .0005 }

test('a shadow has a dark middle and a soft edge, wider the further it falls', () => {
  const [out, half, under] = plateAt(1)([-.1, 0, 0, 0, 0, 0, .1, 0, 0])
  assert.deepEqual([out, under], [1, 0])
  assert.ok(half > .3 && half < .7)
  // The sun is 2.4 degrees wide, as the one that the room's own shadows are baked with.
  assert.ok(Math.abs(edge(1) - .042) < .01, 'at a metre ' + edge(1))
  assert.ok(Math.abs(edge(.5) - .021) < .006, 'at half a metre ' + edge(.5))
})
test('what a board lies on does not shade it, and a low sun throws the shadow over', () => {
  assert.deepEqual(plateAt(1)([1, 1, 0, 1, .995, 0, 1, 1.5, 0]), [1, 1, 1])
  const leant = plateAt(1, new Vec3(1, 1, 0).normalize())
  assert.deepEqual(leant([-.5, 0, 0, 1.5, 0, 0]), [0, 1])
  assert.deepEqual(leant([-.5, 0, 0, 1.5, 0, 0]), [0, 1], 'and again, from what it knows')
})
test('every room with such boards keeps its shade in sight: neither black nor as bright as in the sun', () => {
  for (const [room, { inShade, inSun }] of Object.entries(roomShade)) for (const k of [0, 1, 2]) assert.ok(inShade[k] > .5 && inSun[k] > .5, room)
})
