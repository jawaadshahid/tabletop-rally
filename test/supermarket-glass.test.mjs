// What settles on the freezers' lids: only a picture, but it has to follow the lid that opened.
import assert from 'node:assert/strict'
import test from 'node:test'
import { condensation } from '../src/supermarket/glass.ts'
import { lidEvery, shopCycle } from '../src/supermarket/hazards.ts'

const run = (settle, from, seconds, now) => { let lids; for (let t = 0; t <= seconds; t += 1 / 60) lids = settle((from + t) % shopCycle, now); return structuredClone(lids) }

test('a lid that opens mists over, wets the edge of its neighbour, and clears after it has shut, its beads last', () => {
  const settle = condensation(3), open = run(settle, 0, 2.6, 0)
  assert.ok(open[0].mist > .6 && open[0].beads > .35, 'misted and wet')
  assert.ok(open[1].left > .5 && open[1].right === 0 && open[1].mist === 0, 'the pane beside the hole, on that side alone')
  for (const i of [2, 3, 4, 5]) assert.deepEqual(open[i], { mist: 0, left: 0, right: 0, beads: 0 })
  run(settle, 2.6, lidEvery - 2.6, 0)
  const soon = run(settle, lidEvery, 2, 4), late = run(settle, lidEvery + 2, 14, 4)
  assert.ok(soon[0].mist > .35, 'still there when the next lid has its turn')
  assert.ok(late[0].mist < .15 && late[0].beads > late[0].mist, 'and gone in the end')
})

test('the last lid of a row slides the other way, and wets the other edge', () => {
  const lids = run(condensation(3), 0, 2.6, 2)
  assert.ok(lids[1].right > .5 && lids[1].left === 0)
  assert.ok(lids[3].left === 0, 'not the one that begins the next row')
})

test('a jump of the clock, as when a race starts again, neither mists nor clears anything by itself', () => {
  const settle = condensation(3), before = run(settle, 0, 2.6, 0), after = structuredClone(settle(14.5, 0))
  assert.deepEqual(after, before)
})
