import assert from 'node:assert/strict'
import test from 'node:test'
import { approvedRelease, deliveryKey, fingerprint } from '../server/asset-delivery.ts'
import { cleanupPlan, confirmActiveRelease, nextRelease, trialFiles } from '../scripts/r2-policy.mjs'

const a = 'a'.repeat(40), b = 'b'.repeat(40), c = 'c'.repeat(40)
const key = text => deliveryKey('garage-a1234567.m4a', Buffer.from(text))
const first = key('first'), second = key('edited'), foreign = key('manual')
const day = 86400000
const objects = [first, second, foreign].map(Key => ({ Key, LastModified: new Date(0).toISOString() }))
const old = nextRelease(undefined, a, [first, foreign], [first], [], day)
const updated = nextRelease(old, b, [second], [second], [], 101 * day)

test('trial selects just the Garage Shed scene and track song', () => {
  const pair = ['garage-shed-12345678.glb', 'garage-12345678.m4a']
  assert.deepEqual(trialFiles([...pair, 'garage-env-12345678.webp', 'menu-12345678.m4a']), pair)
  assert.throws(() => trialFiles([]))
})

test('different bytes need fresh approval, mismatched releases stay local', () => {
  assert.notEqual(first, second)
  assert.deepEqual(approvedRelease(updated, b), new Set([fingerprint(second)]))
  assert.equal(approvedRelease(updated, a).size, 0)
  assert.equal(approvedRelease({}, b).size, 0)
  assert.throws(() => nextRelease(updated, b, [first], [], 102 * day))
})

test('protection starts at retirement, pins and rollbacks survive, foreign assets stay untouched', () => {
  assert.deepEqual(cleanupPlan(updated, objects, [], 130 * day), [])
  assert.deepEqual(cleanupPlan(updated, objects, [a], 132 * day), [])
  assert.deepEqual(cleanupPlan(updated, objects, [], 132 * day), [objects[0]])
  assert.throws(() => cleanupPlan(updated, objects, [c], 132 * day))
  assert.throws(() => cleanupPlan({ ...updated, current: {} }, objects, [], 132 * day))
  const back = nextRelease(updated, c, [first], [], [], 129 * day)
  assert.deepEqual(cleanupPlan(back, objects, [], 132 * day), [])
  assert.deepEqual(cleanupPlan(back, objects, [], 160 * day), [objects[1]])
})

test('cleanup requires the published revision directly from production', async () => {
  const response = (status, release) => new Response(null, {
    status, headers: release ? { 'X-Ledge-Release': release } : {},
  })
  await confirmActiveRelease(old, a, async (url, options) => {
    assert.equal(url, 'https://www.ledgegp.com/healthz')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    return response(200, a)
  })
  await assert.rejects(confirmActiveRelease(old, b, async () => assert.fail()), /main must be published/)
  for (const result of [response(301, a), response(503, a), response(200), response(200, b)]) {
    await assert.rejects(confirmActiveRelease(old, a, async () => result), /health check|active production/)
  }
})
