import test from 'node:test'
import assert from 'node:assert/strict'
import { move, spawn, atGate } from '../src/campaign/motion.ts'

function run(p, frames) {
  for (let i = 0; i < frames; i++) move(p, 0, -1, 1/120)
}

test('the straight leads to the Nursery grid without requiring stars', () => {
  const p = spawn()
  assert.equal(atGate(p), false)
  run(p,312)
  assert.equal(atGate(p), true)
  run(p,60)
  assert.equal(atGate(p), false)
})

test('walk up books, jump to the high book and then the track alphabet block', () => {
  const p = { ...spawn(), x: -9, z: 13 }
  run(p,144)
  assert.equal(p.y,1.44)
  p.vy = 7.6
  p.grounded = false
  run(p,80)
  assert.equal(p.y,2.3)
  p.vy = 7.6
  p.grounded = false
  run(p,80)
  assert.ok(p.grounded && p.y > 3)
})
