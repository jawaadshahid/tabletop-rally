import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const assets = new URL('../src/assets/', import.meta.url), source = new URL('../src/', import.meta.url)
const files = (folder, ends) => readdirSync(folder, { recursive: true }).map(String).filter(name => name.endsWith(ends))
const packed = files(assets, '.glb').filter(name => {
  const raw = readFileSync(new URL(name, assets))
  return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12))).extensionsUsed?.includes('EXT_meshopt_compression')
})

test('the rooms are packed, and whatever loads a packed model brings the decoder that unpacks it', () => {
  // Packed by scripts/compress-models.mjs. Without src/model-decoder.ts the engine cannot read them, and the room fails to load.
  for (const room of ['garage/garage-shed', 'office/office-room', 'kitchen/kitchen-room', 'games/games-room', 'garden/garden-room', 'garden/garden-plants',
    'nursery/nursery-room', 'bathroom/bathroom-room', 'bedroom/bedroom-room', 'living/living-room', 'supermarket/supermarket-room', 'beach/beach-room', 'beach/beach-plants']) assert.ok(packed.includes(room + '.glb'), room + ': run node scripts/compress-models.mjs')
  const code = files(source, '.ts').map(name => [name, readFileSync(new URL(name, source), 'utf8')])
  for (const model of packed) {
    const loaders = code.filter(([, text]) => text.includes(`assets/${model}?url`))
    assert.ok(loaders.length, model + ' is loaded somewhere')
    for (const [name, text] of loaders) assert.match(text, /^import '(\.\.?\/)+model-decoder\.ts'$/m, name + ' loads ' + model)
  }
})
