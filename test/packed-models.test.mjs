import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { MeshoptDecoder } from 'meshoptimizer'
import { read } from '../scripts/glb.mjs'
import { phoneWidths, sectionMetres, sections, widthOf } from '../scripts/garage-models.mjs'

const assets = new URL('../src/assets/', import.meta.url), source = new URL('../src/', import.meta.url)
const files = (folder, ends) => readdirSync(folder, { recursive: true }).map(String).filter(name => name.endsWith(ends))
const packed = files(assets, '.glb').filter(name => {
  const raw = readFileSync(new URL(name, assets))
  return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12))).extensionsUsed?.includes('EXT_meshopt_compression')
})

test('the rooms are packed, and whatever loads a packed model brings the decoder that unpacks it', () => {
  // Packed by scripts/compress-models.mjs. Without src/model-decoder.ts the engine cannot read them, and the room fails to load.
  for (const room of ['garage/garage-shed', 'garage/garage-loose', 'office/office-room', 'kitchen/kitchen-room', 'games/games-room', 'garden/garden-room', 'garden/garden-plants',
    'nursery/nursery-room', 'bathroom/bathroom-room', 'bedroom/bedroom-room', 'living/living-room', 'supermarket/supermarket-room', 'beach/beach-room', 'beach/beach-plants']) assert.ok(packed.includes(room + '.glb'), room + ': run node scripts/compress-models.mjs')
  const code = files(source, '.ts').map(name => [name, readFileSync(new URL(name, source), 'utf8')])
  for (const model of packed) {
    const loaders = code.filter(([, text]) => text.includes(`assets/${model}?url`))
    assert.ok(loaders.length, model + ' is loaded somewhere')
    for (const [name, text] of loaders) assert.match(text, /^import '(\.\.?\/)+model-decoder\.ts'$/m, name + ' loads ' + model)
  }
})

const garage = name => readFileSync(new URL(`garage/${name}.glb`, assets)), again = ': run node scripts/compress-models.mjs'

test('the Garage Shed is cut into sections, so that what is off the screen is not drawn', async () => {
  await MeshoptDecoder.ready
  const file = garage('garage-shed'), { gltf } = read(file), [{ scale }] = gltf.nodes
  assert.equal(sections(file), file, 'garage-shed' + again)
  const wide = gltf.meshes[0].primitives.map(part => {
    const { min, max } = gltf.accessors[part.attributes.POSITION]
    return Math.max(...[0, 2].map(axis => (max[axis] - min[axis]) / 65535 * scale[axis]))
  })
  // A long plank may reach out of its section, but most pieces are no wider than one.
  assert.ok(wide.filter(metres => metres <= sectionMetres * 1.5).length > wide.length * .8)
})

/** What each picture is used as, by name. The engine reads a colour and a surface differently, and keeps how a picture repeats with it. */
function uses({ materials, textures, images, samplers }) {
  const found = new Map()
  const add = (info, colour) => {
    if (!info) return
    const texture = textures[info.index], { name } = images[texture.source ?? texture.extensions.EXT_texture_webp.source]
    found.set(name, (found.get(name) ?? new Set()).add(JSON.stringify([colour, samplers[texture.sampler]])))
  }
  for (const { pbrMetallicRoughness: look = {}, normalTexture, emissiveTexture } of materials) {
    add(look.baseColorTexture, true)
    add(emissiveTexture, true)
    add(look.metallicRoughnessTexture, false)
    add(normalTexture, false)
  }
  return found
}

test('the Garage Shed and its props share one file of pictures, each used for the same purpose', () => {
  const [shed, props, pictures] = ['garage-shed', 'garage-loose', 'garage-pictures'].map(name => read(garage(name)).gltf)
  const held = pictures.images.map(image => image.name), theirs = uses(shed), ours = uses(props), colours = uses(pictures)
  assert.equal(new Set(held).size, held.length, 'a picture is found by its name')
  assert.deepEqual(shed.images, held.map(name => ({ name, uri: 'garage-pictures.glb#' + name })), 'garage-shed' + again)
  const named = props.images.filter(image => image.uri)
  assert.ok(named.length > 20, 'garage-loose' + again)
  for (const { name, uri } of named) {
    assert.equal(uri, 'garage-pictures.glb#' + name)
    assert.deepEqual([...ours.get(name)], [...theirs.get(name)], name)
  }
  for (const [name, [use]] of theirs) assert.equal(colours.has(name), JSON.parse(use)[0], name + ' is a colour in both files, or in neither')
})

test('a phone has every Garage picture, made from the ones in use and at the size it needs', async () => {
  await MeshoptDecoder.ready
  const full = read(garage('garage-pictures')), phone = read(garage('garage-pictures-phone')), make = ': run blender -b -P art/garage/phone_pictures.py'
  const bytes = ({ gltf, bin }, image) => { const view = gltf.bufferViews[image.bufferView]; return bin.subarray(view.byteOffset, view.byteOffset + view.byteLength) }
  assert.ok(full.gltf.nodes.length, 'the engine cannot load a file with nothing in its scene')
  for (const key of ['nodes', 'scenes', 'textures', 'samplers', 'materials']) assert.deepEqual(phone.gltf[key], full.gltf[key], key + make)
  const wide = Object.fromEntries(full.gltf.images.map(image => [image.name, widthOf(bytes(full, image))]))
  const wanted = phoneWidths(wide, [garage('garage-shed'), garage('garage-loose')])
  assert.deepEqual(phone.gltf.images.map(image => image.name), Object.keys(wide))
  phone.gltf.images.forEach((image, index) => {
    const from = bytes(full, full.gltf.images[index])
    assert.equal(image.extras.from, createHash('sha256').update(from).digest('hex').slice(0, 16), image.name + ' has changed' + make)
    assert.equal(full.gltf.images[index].extras.phone, wanted[image.name], image.name + again)
    assert.equal(widthOf(bytes(phone, image)), wanted[image.name], image.name + make)
  })
})
