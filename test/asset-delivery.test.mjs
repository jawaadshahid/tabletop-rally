import test from 'node:test'
import assert from 'node:assert/strict'
import { deliveryKey, deliveryUrl } from '../server/asset-delivery.ts'

test('only verified models and textures from this build leave the game origin', () => {
  const data = Buffer.from('test')
  for (const name of ['song-12345678.m4a','app-12345678.js','room.glb','../a-12345678.webp','file-12345678.png']) {
    assert.equal(deliveryKey(name, data), undefined)
  }
  for (const name of ['room-12345678.glb', 'env-Z3r9_q-F.webp']) {
    const key = deliveryKey(name, data)
    assert.ok(key)
    const approved = new Set([key])
    assert.equal(deliveryUrl(name, data, approved), 'https://assets.ledgegp.com/' + key)
    assert.equal(deliveryUrl(name, data, new Set()), undefined)
    assert.equal(deliveryUrl(name, Buffer.from('changed'), approved), undefined)
    assert.equal(deliveryUrl('other-' + name, data, approved), undefined)
  }
})
