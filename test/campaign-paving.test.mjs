// An event's own road is read back out of its boxes and drawn in one piece (src/campaign/paving.ts).
import assert from 'node:assert/strict'
import test from 'node:test'
import { roomLayouts } from '../src/campaign/room-layouts.ts'
import { pave, unfold } from '../src/campaign/paving.ts'

/** How many pieces of an edge run against the way the road goes there. `along` says which point of the road each point of the edge belongs to. */
const foldsIn = (line, along, points) => {
  const n = points.length, far = [0]
  for (let i = 1; i <= n; i++) far.push(far[i - 1] + Math.hypot(...points[i % n].map((v, k) => v - points[i - 1][k])))
  const ways = along.map(d => {
    const at = d > far[n] + .001 ? d - far[n] : d, i = far.findIndex(length => Math.abs(length - at) < .001)
    assert.ok(i >= 0, 'every point of an edge belongs to a point of the road')
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  })
  return backwards(line, ways)
}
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
    // On the inside of a tight bend no edge runs back over itself: a line's middle, and both sides of all else.
    for (const strip of [...paving.beds, ...paving.washes, ...paving.decks, ...paving.lines, ...paving.kerbs, ...paving.rails]) {
      const lines = paving.lines.includes(strip) ? [strip.a.map((at, i) => at.map((v, k) => (v + strip.b[i][k]) / 2))] : [strip.a, strip.b]
      for (const line of lines) assert.equal(foldsIn(line, strip.along, layout.track.points), 0, `an edge folds near ${line[0]}`)
    }
    for (const strip of [...paving.beds, ...paving.lines, ...paving.kerbs]) {
      assert.ok(strip.a.length > 1 && strip.a.length === strip.b.length && strip.a.length === strip.along.length)
      assert.ok(strip.a.flat().concat(strip.b.flat(), strip.along).every(Number.isFinite))
      // No piece of a strip is longer than a few points of road: it follows the road and jumps nowhere.
      for (let i = 1; i < strip.a.length; i++) assert.ok(Math.hypot(strip.a[i][0] - strip.a[i - 1][0], strip.a[i][1] - strip.a[i - 1][1]) < 120)
    }
  })
}

/** How many pieces of an edge run backwards along its road. */
const backwards = (line, ways) => line.filter((at, i) => i && (at[0] - line[i - 1][0]) * (ways[i][0] + ways[i - 1][0]) + (at[1] - line[i - 1][1]) * (ways[i][1] + ways[i - 1][1]) < -1e-6).length
/** A road along x that turns left through half a circle of this radius and comes back: its points, which way it goes at each, and the edge `off` to its left. */
function hairpin(radius, off) {
  const spots = []
  for (let x = -200; x < 0; x += 20) spots.push([x, 0, 0])
  for (let k = 0; k <= 8; k++) spots.push([radius * Math.sin(Math.PI * k / 8), radius - radius * Math.cos(Math.PI * k / 8), Math.PI * k / 8])
  for (let x = -20; x >= -200; x -= 20) spots.push([x, 2 * radius, Math.PI])
  const ways = spots.map(([, , turn]) => [Math.cos(turn), Math.sin(turn)])
  return { ways, edge: spots.map(([x, y], i) => [x - ways[i][1] * off, y + ways[i][0] * off, i]) }
}
test('the inside edge of a bend tighter than half the road is taken to one corner', () => {
  // Turning left through a right angle at a radius of 30, with an edge 80 in: the two straight edges meet at (-50, 80).
  const { ways, edge } = hairpin(30, 80), half = edge.findIndex((_, i) => ways[i][1] > .999), quarter = edge.slice(0, half + 1), on = Array.from({ length: 10 }, (_, k) => [30 - 80, 30 + 20 * (k + 1), half + 1 + k])
  const line = [...quarter, ...on], way = [...ways.slice(0, half + 1), ...on.map(() => [0, 1])], out = unfold(line, way)
  assert.ok(backwards(line, way) > 2, 'the edge folds over itself')
  assert.equal(backwards(out, way), 0)
  const corner = out.filter(([x, y]) => Math.hypot(x + 50, y - 80) < .01)
  assert.ok(corner.length > 4, `${corner.length} points at the corner`)
  assert.deepEqual(out.map(at => at[2]), line.map(at => at[2]), 'every point keeps its height')
  // What is clear of the bend stays where it was.
  assert.deepEqual(out[0], line[0])
  assert.deepEqual(out.at(-1), line.at(-1))
})
test('an edge that does not fold is left as it was', () => {
  for (const [radius, off] of [[100, 80], [30, -80]]) { const { ways, edge } = hairpin(radius, off); assert.deepEqual(unfold(edge, ways), edge) }
})
test('an edge that ends inside a tight bend waits at its furthest point', () => {
  const { ways, edge } = hairpin(30, 80), cut = 14
  assert.ok(backwards(edge.slice(0, cut), ways) > 0)
  assert.equal(backwards(unfold(edge.slice(0, cut), ways), ways), 0)
})
