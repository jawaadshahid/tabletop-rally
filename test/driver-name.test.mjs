import assert from 'node:assert/strict'
import test from 'node:test'
import { driverNameLimit, parseDriverName } from '../src/room-protocol.ts'

test('driver names accept international text and trim spaces', () => {
  assert.equal(parseDriverName('  جميلة  '), 'جميلة')
  assert.equal(parseDriverName('A'.repeat(driverNameLimit)), 'A'.repeat(driverNameLimit))
})

test('driver names reject invalid input and remove invisible control characters', () => {
  assert.equal(parseDriverName(null), undefined)
  assert.equal(parseDriverName('   '), undefined)
  assert.equal(parseDriverName('A'.repeat(driverNameLimit + 1)), undefined)
  assert.equal(parseDriverName('Ra\u202ecer\u0000'), 'Racer')
})
