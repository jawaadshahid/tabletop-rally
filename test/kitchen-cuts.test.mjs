import test from 'node:test'
import assert from 'node:assert/strict'
import { kitchen } from '../src/kitchen/kitchen-course.ts'
import { floorCuts } from './floor-cuts.mjs'

// The toaster is up on the worktop: no way over the floor is meant to be found.
test('no cut over the Kitchen floor gains ground that the game lets a driver keep', () => {
  const { tried, kept } = floorCuts(kitchen, { x: 8.2, y: 5 }, [])
  assert.ok(tried > 50, 'ways over the floor are looked for: ' + tried)
  assert.deepEqual(kept, [])
})
