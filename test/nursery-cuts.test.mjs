import test from 'node:test'
import assert from 'node:assert/strict'
import { nursery } from '../src/nursery/nursery-course.ts'
import { floorCuts } from './floor-cuts.mjs'

// The way over the bouncer is meant to be found, so it is shut here.
test('no cut over the Nursery floor gains ground that the game lets a driver keep, but for the bouncer', () => {
  const { tried, kept } = floorCuts(nursery, { x: 8.2, y: 6.3 }, [[3.44, 3.34, .09], [3.44, 3.48, .09], [3.44, 3.62, .09]])
  assert.ok(tried > 50, 'ways over the floor are looked for: ' + tried)
  assert.deepEqual(kept, [])
})
