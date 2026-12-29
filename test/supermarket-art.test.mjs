// What the Supermarket looks like belongs to the layout it was built from.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { supermarket } from '../src/supermarket/supermarket-course.ts'

const folder = new URL('../src/assets/supermarket/', import.meta.url), drawn = JSON.parse(readFileSync(new URL('supermarket-track.json', folder), 'utf8'))
const glb = name => { const raw = readFileSync(new URL(name, folder)); return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12))) }

test('the shop in Blender was built from this layout', () => {
  // The same mark as layout_mark in art/office/build_office_art.py: if this fails, run art/supermarket/build_supermarket_art.py again.
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v
  const { shapes, kinds, edges, track } = drawn, { layout, every, light } = JSON.parse(readFileSync(new URL('supermarket-light.json', folder), 'utf8'))
  assert.equal(layout, createHash('sha256').update(JSON.stringify(sorted([shapes, null, kinds, edges]))).digest('hex').slice(0, 16))
  assert.equal(light.length, Math.ceil(track.points.length / every))
  assert.ok(light.every(rgb => rgb.every(v => v > .25 && v < 2.5)), 'neither dark nor burnt out anywhere along the road')
})

test('everything that fades has a mesh of its own', () => {
  const meshes = glb('supermarket-room.glb').meshes.map(m => m.name)
  for (const g of new Set(supermarket.shapes.filter(s => s.roof && s.g).map(s => s.g))) assert.ok(meshes.includes('room.' + g), g)
})

test('everything that moves has been modelled', () => {
  const parts = glb('supermarket-things.glb').nodes.map(node => node.name)
  const sweets = new Set(supermarket.track.loose.filter(item => item.name.startsWith('Gumball')).map(item => 'gumball_' + item.c.slice(1)))
  const tins = supermarket.track.loose.filter(item => item.name.startsWith('Tin')).map(item => 'tin_' + item.name.split('.')[1])
  for (const name of ['trolley', 'lid', 'orange', ...supermarket.hazards.belt.items.map((_, i) => 'shopping_' + i), ...sweets, ...tins]) assert.ok(parts.includes(name), name)
})

test('every label that a model asks for is on the printed sheet, and the sheet is what was packed', () => {
  const labels = JSON.parse(readFileSync(new URL('../art/supermarket/textures/labels.json', import.meta.url), 'utf8'))
  for (const file of ['goods.py', 'fixtures.py', 'bits.py', 'moving.py']) {
    const source = readFileSync(new URL('../art/supermarket/' + file, import.meta.url), 'utf8')
    for (const [, name] of source.matchAll(/printed(?:_label)?\("([a-z_]+)"/g)) assert.ok(labels[name], name + ' in ' + file)
  }
  for (const [x0, y0, x1, y1] of Object.values(labels)) assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 1 && y1 <= 1 && x1 > x0 && y1 > y0)
})

test('the Supermarket stays within its download budget', () => {
  const size = readdirSync(folder).reduce((sum, file) => sum + statSync(new URL(file, folder)).size, 0)
  assert.ok(size < 9.5e6, (size / 1e6).toFixed(2) + ' MB is over the Supermarket\'s 9.5 MB')
})
