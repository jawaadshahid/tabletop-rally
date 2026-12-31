// An event's own road is read back out of its boxes and drawn in one piece (src/campaign/paving.ts).
import assert from 'node:assert/strict'
import test from 'node:test'
import { roomLayouts } from '../src/campaign/room-layouts.ts'
import { pave } from '../src/campaign/paving.ts'

const roadKinds = new Set(['bed', 'bedPale', 'bedSand', 'lane', 'kerbRed', 'kerbWhite'])
for (const [room, layouts] of Object.entries(roomLayouts)) for (const event of ['task', 'boss']) {
  const layout = layouts?.[event]?.(1)
  if (!layout) continue
  test(`${room} ${event}: its road is drawn in one piece`, () => {
    const boxes = layout.things.filter(thing => roadKinds.has(thing.kind)).length, { rest, paving } = pave(layout.track, layout.things)
    const left = rest.filter(thing => roadKinds.has(thing.kind)).length
    assert.ok(boxes > 100, 'the layout has a road')
    assert.ok(left <= boxes * .1, `${left} of ${boxes} boxes of road are still boxes`)
    assert.ok(paving.lines.length + paving.kerbs.length > 0 && paving.arrows.length > 10 && paving.starts.length >= 1)
    for (const strip of [...paving.beds, ...paving.lines, ...paving.kerbs]) {
      assert.ok(strip.a.length > 1 && strip.a.length === strip.b.length && strip.a.length === strip.along.length)
      assert.ok(strip.a.flat().concat(strip.b.flat(), strip.along).every(Number.isFinite))
      // No piece of a strip is longer than a few points of road: it follows the road and jumps nowhere.
      for (let i = 1; i < strip.a.length; i++) assert.ok(Math.hypot(strip.a[i][0] - strip.a[i - 1][0], strip.a[i][1] - strip.a[i - 1][1]) < 120)
    }
  })
}
