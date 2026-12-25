// What the Nursery looks like belongs to the layout it was built from.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { nursery } from '../src/nursery/nursery-course.ts'

const folder = new URL('../src/assets/nursery/', import.meta.url)
const glb = name => { const raw = readFileSync(new URL(name, folder)); return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12))) }

test('the room in Blender was built from this layout', () => {
  // The same mark as layout_mark in art/office/build_office_art.py: if this fails, run art/nursery/build_nursery_art.py again.
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v
  const { shapes, kinds, edges, track } = nursery, { layout, every, light } = JSON.parse(readFileSync(new URL('nursery-light.json', folder), 'utf8'))
  assert.equal(layout, createHash('sha256').update(JSON.stringify(sorted([shapes, null, kinds, edges]))).digest('hex').slice(0, 16))
  assert.equal(light.length, Math.ceil(track.points.length / every))
})

test('everything that fades has a mesh of its own, and the mobile has all its parts', () => {
  const meshes = glb('nursery-room.glb').meshes.map(m => m.name)
  for (const g of new Set(nursery.shapes.filter(s => s.roof && s.g).map(s => s.g))) assert.ok(meshes.includes('room.' + g), g)
  const parts = glb('nursery-things.glb').nodes.map(node => node.name)
  for (const name of ['Mobile', 'Felt 0', 'Felt 1', 'Felt 2', 'Felt 3']) assert.ok(parts.includes(name), name)
})

test('everything the game looks for by name has been modelled', () => {
  const parts = glb('nursery-things.glb').nodes.map(node => node.name), source = readFileSync(new URL('../src/nursery/nursery-render.ts', import.meta.url), 'utf8')
  const wanted = [...source.matchAll(/part\('([^']+)'\)/g)].map(([, name]) => name)
  // The baby is a file of its own, and is not looked for here.
  assert.ok(wanted.length >= 5)
  for (const name of [...wanted, 'Engine', 'Wagon 1', 'Wagon 2', 'Letter block.0', 'Letter block.5']) assert.ok(parts.includes(name), name)
})

test('the Nursery is no bigger to download than the home office', () => {
  const size = name => { const at = new URL('../src/assets/' + name + '/', import.meta.url); return readdirSync(at).reduce((sum, file) => sum + statSync(new URL(file, at)).size, 0) }
  assert.ok(size('nursery') <= size('office'), (size('nursery') / 1e6).toFixed(1) + ' MB')
})
