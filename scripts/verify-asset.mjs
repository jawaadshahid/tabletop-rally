import assert from 'node:assert/strict'
import { extname } from 'node:path'
import { assetOrigin, deliveryKey, deliveryTypes } from '../server/asset-delivery.ts'

// Never approve a partial or transformed release object. Check actual range bytes
// as well as headers so a proxy that ignores Range cannot pass the audio trial.
export async function verifyAsset(name, bytes, origin, request = fetch) {
  const key = deliveryKey(name, bytes)
  assert.ok(key, name)
  assert.equal(new URL(origin).origin, origin)
  const ext = extname(name)
  async function get(range) {
    const headers = { Origin: origin }
    if (range) headers.Range = range
    const res = await request(assetOrigin + '/' + key, { headers, redirect: 'error' })
    assert.equal(res.status, range ? 206 : 200, name)
    assert.ok(['*', origin].includes(res.headers.get('access-control-allow-origin')), 'CORS: ' + name)
    assert.equal(res.headers.get('content-type')?.split(';')[0].trim().toLowerCase(), deliveryTypes[ext], name)
    return res
  }
  const full = await get()
  assert.match(full.headers.get('cache-control') ?? '', /\bimmutable\b/i)
  assert.equal(deliveryKey(name, Buffer.from(await full.arrayBuffer())), key, name)
  if (ext === '.m4a') {
    const end = bytes.length - 1
    const start = Math.floor(bytes.length / 2)
    for (const [a, b] of [[0, Math.min(1, end)], [start, Math.min(start + 31, end)]]) {
      const part = await get('bytes=' + a + '-' + b)
      assert.equal(part.headers.get('content-range'), 'bytes ' + a + '-' + b + '/' + bytes.length, name)
      assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(a, b + 1), name)
    }
  }
  return key
}
