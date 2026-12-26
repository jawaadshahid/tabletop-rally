import test from 'node:test'
import assert from 'node:assert/strict'
import { bathroom } from '../src/bathroom/bathroom-course.ts'
import { floorCuts } from './floor-cuts.mjs'

// The way over the scales is meant to be found, so it is shut here.
test('no cut over the Bathroom floor gains ground that the game lets a driver keep, but for the scales', () => {
  const { tried, kept } = floorCuts(bathroom, { x: 6.4, y: 5.2 }, [[1.44, 2.6, .1], [1.44, 2.7, .1]])
  assert.ok(tried > 50, 'ways over the floor are looked for: ' + tried)
  assert.deepEqual(kept, [])
})
