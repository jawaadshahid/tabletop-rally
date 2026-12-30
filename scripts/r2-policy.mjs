import assert from 'node:assert/strict'
import { fingerprint, deliveryTypes } from '../server/asset-delivery.ts'
import { extname } from 'node:path'

const grace = 30 * 86400000
const sha = /^[0-9a-f]{40}$/
const id = /^[0-9a-f]{64}$/
const validIds = ids => Array.isArray(ids) && ids.length > 0 && ids.every(value => typeof value === 'string' && id.test(value))

export function validate(state) {
  assert.equal(state.version, 1)
  assert.ok(sha.test(state.current.commit) && validIds(state.current.ids))
  assert.ok(Array.isArray(state.managed) && state.managed.every(value => id.test(value)))
  assert.ok(Array.isArray(state.history))
  for (const release of state.history) {
    assert.ok(sha.test(release.commit) && validIds(release.ids))
    assert.ok(Number.isSafeInteger(release.retired) && release.retired > 0)
  }
  return state
}

export function retained(state, pins, now) {
  validate(state)
  for (const pin of pins) {
    assert.ok([state.current, ...state.history].some(r => r.commit === pin), 'Unknown pinned release: ' + pin)
  }
  return state.history.filter(r => now - r.retired < grace || pins.includes(r.commit))
}

export function nextRelease(previous, commit, keys, created, pins, now) {
  const current = { commit, ids: keys.map(fingerprint).sort() }
  if (!previous) assert.equal(pins.length, 0, 'Cannot find pinned releases')
  const history = previous ? retained(previous, pins, now) : []
  if (previous && previous.current.commit !== commit) history.push({ ...previous.current, retired: now })
  if (previous?.current.commit === commit) assert.deepEqual(previous.current.ids, current.ids, 'Build changed within one commit')
  return validate({ version: 1, current, history,
    managed: [...new Set([...(previous?.managed ?? []), ...created.map(fingerprint)])] })
}

// Never touch unrelated bucket objects, pre-existing uploads or an active release.
export function cleanupPlan(state, objects, pins, now) {
  const keep = new Set([...state.current.ids, ...retained(state, pins, now).flatMap(r => r.ids)])
  const managed = new Set(state.managed)
  return objects.filter(({ Key, LastModified }) => {
    if (!/^[a-f0-9]{64}\/[\w.-]+-[\w-]{8,}\.[a-z0-9]+$/.test(Key) || !Object.hasOwn(deliveryTypes, extname(Key))) return false
    const value = fingerprint(Key)
    return managed.has(value) && !keep.has(value) && now - Date.parse(LastModified) >= grace
  })
}

export function trialFiles(files) {
  return [/^garage-shed-[\w-]{8,}\.glb$/, /^garage-[\w-]{8,}\.m4a$/].map(pattern => {
    const matches = files.filter(name => pattern.test(name))
    assert.equal(matches.length, 1, 'Expected exactly one ' + pattern)
    return matches[0]
  })
}

// The apex redirects. Require the canonical production host to answer directly.
export async function confirmActiveRelease(state, commit, request = fetch) {
  assert.equal(commit, state.current.commit, 'Current main must be published first')
  const live = await request('https://www.ledgegp.com/healthz', {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
  })
  assert.equal(live.status, 200, 'Production health check failed')
  assert.equal(live.headers.get('x-ledge-release'), commit, 'Cannot confirm active production release')
}
