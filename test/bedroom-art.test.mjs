// What the Bedroom looks like belongs to the layout it was built from.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { bedroom } from '../src/bedroom/bedroom-course.ts'
import { duvetLies } from '../src/bedroom/sleeper.ts'

const folder = new URL('../src/assets/bedroom/', import.meta.url), drawn = JSON.parse(readFileSync(new URL('bedroom-track.json', folder), 'utf8'))
const glb = name => { const raw = readFileSync(new URL(name, folder)); return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12))) }

test('the room in Blender was built from this layout', () => {
  // The same mark as layout_mark in art/office/build_office_art.py: if this fails, run art/bedroom/build_bedroom_art.py again.
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v
  const { shapes, kinds, edges, track } = drawn, { layout, every, light } = JSON.parse(readFileSync(new URL('bedroom-light.json', folder), 'utf8'))
  assert.equal(layout, createHash('sha256').update(JSON.stringify(sorted([shapes, null, kinds, edges]))).digest('hex').slice(0, 16))
  assert.equal(light.length, Math.ceil(track.points.length / every))
})

test('everything that fades has a mesh of its own', () => {
  const meshes = glb('bedroom-room.glb').meshes.map(m => m.name)
  for (const g of new Set(bedroom.shapes.filter(s => s.roof && s.g).map(s => s.g))) assert.ok(meshes.includes('room.' + g), g)
})

test('everything that moves has been modelled', () => {
  const parts = glb('bedroom-things.glb').nodes.map(node => node.name)
  for (const name of ['Wardrobe door', 'Sleeper', 'Blaster head', 'Foam dart', 'Fan', 'Sleeper upper arm', 'Sleeper forearm', 'Sleeper hand', 'Ball shell', 'Hamster', 'Can']) assert.ok(parts.includes(name), name)
})

test('the duvet was laid for every way of lying, and what cars drive on is what is drawn', () => {
  const raw = readFileSync(new URL('bedroom-duvet.bin', folder)), head = JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)))
  const high = JSON.parse(readFileSync(new URL('bedroom-duvet.json', folder), 'utf8'))
  assert.deepEqual(head.poses, duvetLies)
  assert.deepEqual(Object.keys(high.poses), duvetLies)
  assert.ok(head.corners > 8000 && head.corners < 65536)
})

test('the Bedroom is no bigger to download than the home office', () => {
  const size = name => { const at = new URL('../src/assets/' + name + '/', import.meta.url); return readdirSync(at).reduce((sum, file) => sum + statSync(new URL(file, at)).size, 0) }
  assert.ok(size('bedroom') <= size('office'), (size('bedroom') / 1e6).toFixed(1) + ' MB')
})
