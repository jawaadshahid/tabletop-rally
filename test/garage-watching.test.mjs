import assert from 'node:assert/strict'
import test from 'node:test'
import { spectator } from '../src/garage/watching.ts'

test('a driver who is home watches the leader of those still racing', () => {
  const whom = spectator()
  assert.equal(whom(0, [0, 1, 2, 3], [], 0, 0), undefined, 'still racing')
  assert.equal(whom(0, [0, 1, 2, 3], [], 1, 10), undefined, 'and steering is only steering')
  assert.equal(whom(0, [0, 2, 1, 3], [0], 0, 1000), undefined, 'their own finish first')
  assert.equal(whom(0, [0, 2, 1, 3], [0], 0, 3600), 2)
  assert.equal(whom(0, [0, 1, 2, 3], [0], 0, 4000), 2, 'an overtake does not change the view')
  assert.equal(whom(0, [0, 2, 1, 3], [0, 2], 0, 5000), 2, 'they are seen coming home')
  assert.equal(whom(0, [0, 2, 1, 3], [0, 2], 0, 7100), 1, 'then the next one')
  assert.equal(whom(0, [0, 2, 3], [0, 2], 0, 7200), 3, 'or whoever is left when that one leaves')
  assert.equal(whom(0, [0, 2, 3], [0, 2, 3], 0, 9900), 3, 'the last one home stays in view behind the results')
  assert.equal(whom(0, [0, 2, 3], [], 0, 10_000), undefined, 'a new race')
  assert.equal(whom(0, [0, 2, 3], [0], 0, 10_100), undefined)
})

test('the arrows go round everyone still racing, and only them', () => {
  const whom = spectator()
  whom(1, [1, 3, 0, 2], [1], 0, 0)
  const at = (step, drivers = [1, 3, 0, 2], order = [1]) => whom(1, drivers, order, step, 3000)
  assert.equal(at(0), 3)
  assert.deepEqual([at(1), at(1), at(1)], [0, 2, 3])
  assert.equal(at(-1), 2)
  assert.equal(at(1, [1, 3, 0, 2], [1, 2]), 3, 'from one who is home to the leader')
  assert.equal(at(1, [1, 0], [1]), 0, 'only one left')
  assert.equal(at(1, [1, 0], [1]), 0)
})
