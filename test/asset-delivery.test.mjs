import { verifyAsset } from '../scripts/verify-asset.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { deliveryKey, deliveryUrl } from '../server/asset-delivery.ts'

test('only verified public assets from this build leave the game origin', () => {
  const data = Buffer.from('test')
  for (const name of ['song.m4a','app-12345678.js','room.glb','../a-12345678.webp','file-12345678.css','OFL-12345678.txt','../song-12345678.m4a','unhashed.woff2']) {
    assert.equal(deliveryKey(name, data), undefined)
  }
  for (const name of ['room-12345678.glb', 'env-Z3r9_q-F.webp', 'song-12345678.m4a', 'file-12345678.png', 'font-12345678.woff2', 'model-12345678.bin']) {
    const key = deliveryKey(name, data)
    assert.ok(key)
    const approved = new Set([key])
    assert.equal(deliveryUrl(name, data, approved), 'https://assets.ledgegp.com/' + key)
    assert.equal(deliveryUrl(name, data, new Set()), undefined)
    assert.equal(deliveryUrl(name, Buffer.from('changed'), approved), undefined)
    assert.equal(deliveryUrl('other-' + name, data, approved), undefined)
  }
})

const origin = 'https://ledgegp.com'
const bytes = Buffer.from('abcdefghijklmnop')
const song = 'main-theme-12345678.m4a'

function remote(fault = '') {
  return async (url, { headers: { Origin, Range }, redirect }) => {
    assert.equal(Origin, origin)
    assert.equal(redirect, 'error')
    assert.equal(url, 'https://assets.ledgegp.com/' + deliveryKey(song, bytes))
    const headers = { 'content-type': fault === 'type' ? 'text/html' : 'audio/mp4',
      'access-control-allow-origin': origin, 'cache-control': 'public, immutable' }
    if (!Range || fault === 'ignored') return new Response(fault === 'digest' ? 'changed' : bytes, { headers })
    if (fault === 'cors') delete headers['access-control-allow-origin']
    const [a, b] = Range.slice(6).split('-').map(Number)
    headers['content-range'] = 'bytes ' + a + '-' + b + '/' + (fault === 'length' ? 0 : bytes.length)
    return new Response(fault === 'seek' && a > 0 ? 'wrong' : bytes.subarray(a, b + 1), { status: 206, headers })
  }
}

test('audio approval requires intact full, initial and seek responses', async () => {
  assert.equal(await verifyAsset(song, bytes, origin, remote()), deliveryKey(song, bytes))
  for (const fault of ['ignored', 'type', 'digest', 'cors', 'length', 'seek']) {
    await assert.rejects(verifyAsset(song, bytes, origin, remote(fault)), { name: 'AssertionError' })
  }
})
