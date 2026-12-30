import assert from 'node:assert/strict'
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { verifyAsset } from './verify-asset.mjs'
import { deliveryKey, deliveryTypes } from '../server/asset-delivery.ts'

const [action = 'report', target, ...patterns] = process.argv.slice(2)
assert.ok(['report', 'stage', 'verify'].includes(action))
if (action !== 'report') assert.ok(target && patterns.length, 'Supply output directory or game origin, then filename prefixes')
const dir = new URL('../dist/assets/', import.meta.url)
const rows = []
for (const item of await readdir(dir, { withFileTypes: true })) {
  if (!item.isFile()) continue
  const bytes = await readFile(new URL(encodeURIComponent(item.name), dir))
  const key = deliveryKey(item.name, bytes)
  rows.push({ name: item.name, size: bytes.length, key })
}
rows.sort((a,b) => b.size - a.size)
const total = list => list.reduce((n, item) => n + item.size, 0)
const selected = rows.filter(r => r.key && (!patterns.length || patterns.some(p => r.name.startsWith(p))))
if (action === 'report') {
  console.log('Built bytes (not per visit):', total(rows), 'Eligible bytes:', total(selected))
  for (const ext of new Set(rows.map(r => extname(r.name)))) {
    console.log(ext, total(rows.filter(r => extname(r.name) === ext)), 'eligible:', total(selected.filter(r => extname(r.name) === ext)))
  }
  for (const r of rows) console.log(r.size, r.key ? 'eligible' : 'local', r.name)
} else {
  assert.ok(selected.length, 'No matching built assets')
  const verified = []
  for (const { name, key } of selected) {
    const bytes = await readFile(new URL(name, dir))
    assert.equal(deliveryKey(name, bytes), key)
    if (action === 'stage') {
      const [digest] = key.split('/')
      await mkdir(join(target, digest), { recursive: true })
      await writeFile(join(target, key), bytes, { flag: 'wx' })
      console.log(key, deliveryTypes[extname(name)])
      continue
    }
    verified.push(await verifyAsset(name, bytes, target))
  }
  if (verified.length) console.log('RALLY_R2_KEYS=' + verified.join(','))
}
