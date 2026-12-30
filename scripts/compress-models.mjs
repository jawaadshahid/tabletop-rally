// Packs the geometry inside the room models so each room is a smaller download. Nothing a driver sees changes: every position, normal,
// UV and colour unpacks to the same numbers the art scripts exported, and textures, names and materials are left alone.
// Run it after an art script has written a room model again: node scripts/compress-models.mjs
// Name files to pack others: node scripts/compress-models.mjs src/assets/garage/garage-loose.glb
// A model that is already packed is left as it is, so running it twice is harmless.
//
// It writes the glTF extension EXT_meshopt_compression. The game unpacks it with the decoder in src/model-decoder.ts.
import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const rooms = ['garage/garage-shed', 'office/office-room', 'kitchen/kitchen-room', 'games/games-room', 'garden/garden-room', 'garden/garden-plants',
  'nursery/nursery-room', 'bathroom/bathroom-room', 'bedroom/bedroom-room', 'bedroom/bedroom-things', 'living/living-room', 'living/living-things', 'supermarket/supermarket-room', 'supermarket/supermarket-things', 'beach/beach-room', 'beach/beach-plants'].map(name => new URL(`../src/assets/${name}.glb`, import.meta.url))
const extension = 'EXT_meshopt_compression'
const bytesIn = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, parts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const magic = 0x46546c67, jsonChunk = 0x4e4f534a, binChunk = 0x004e4942
const pad = n => n + 3 & ~3

function read(file) {
  assert(file.readUInt32LE(0) === magic && file.readUInt32LE(4) === 2, 'not a binary glTF 2 file')
  const jsonLength = file.readUInt32LE(12)
  assert(file.readUInt32LE(16) === jsonChunk, 'no JSON chunk')
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString()), at = 20 + jsonLength
  assert(file.readUInt32LE(at + 4) === binChunk, 'no binary chunk')
  return { gltf, bin: file.subarray(at + 8, at + 8 + file.readUInt32LE(at)) }
}

function write(gltf, bin) {
  const text = Buffer.from(JSON.stringify(gltf)), json = Buffer.alloc(pad(text.length), ' '), data = Buffer.alloc(pad(bin.length))
  text.copy(json)
  bin.copy(data)
  const head = Buffer.alloc(12), jsonHead = Buffer.alloc(8), binHead = Buffer.alloc(8)
  head.writeUInt32LE(magic, 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + json.length + data.length, 8)
  jsonHead.writeUInt32LE(json.length, 0)
  jsonHead.writeUInt32LE(jsonChunk, 4)
  binHead.writeUInt32LE(data.length, 0)
  binHead.writeUInt32LE(binChunk, 4)
  return Buffer.concat([head, jsonHead, json, binHead, data])
}

function assert(ok, why) { if (!ok) throw Error(why) }

/** How a buffer view can be packed, or undefined to leave it as it is: pictures, and any layout the codec does not take. */
function packing(gltf, index) {
  const view = gltf.bufferViews[index]
  const accessors = gltf.accessors.filter(accessor => accessor.bufferView === index)
  if (accessors.length !== 1 || accessors[0].sparse || accessors[0].byteOffset) return
  const [accessor] = accessors, size = bytesIn[accessor.componentType] * parts[accessor.type]
  const drawn = gltf.meshes.flatMap(mesh => mesh.primitives).filter(part => gltf.accessors[part.indices] === accessor)
  if (drawn.length) {
    // Lists of corners. The triangle codec may start a triangle at another of its corners, so this keeps to the one that returns every
    // number in its place.
    if (view.byteStride || view.byteLength !== accessor.count * size) return
    return { mode: 'INDICES', stride: size, count: accessor.count }
  }
  const stride = view.byteStride ?? size
  if (stride % 4 || stride > 256 || view.byteLength % stride) return
  return { mode: 'ATTRIBUTES', stride, count: view.byteLength / stride }
}

function compress(file) {
  const { gltf, bin } = read(file)
  if (gltf.extensionsUsed?.includes(extension)) return
  assert(gltf.buffers.length === 1 && !gltf.buffers[0].uri, 'expected one buffer, inside the file')
  const pieces = []
  let length = 0, unpacked = 0
  const bufferViews = gltf.bufferViews.map((view, index) => {
    const source = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), how = packing(gltf, index)
    const packed = how ? Buffer.from(MeshoptEncoder.encodeGltfBuffer(source, how.count, how.stride, how.mode)) : source
    const byteOffset = length
    pieces.push(packed, Buffer.alloc(pad(packed.length) - packed.length))
    length += pad(packed.length)
    if (!how) return { ...view, buffer: 0, byteOffset }
    const fallback = unpacked
    unpacked += pad(view.byteLength)
    return { ...view, buffer: 1, byteOffset: fallback, extensions: { ...view.extensions,
      [extension]: { buffer: 0, byteOffset, byteLength: packed.length, byteStride: how.stride, count: how.count, mode: how.mode } } }
  })
  if (!unpacked) return
  const also = list => [...new Set([...list ?? [], extension])].sort()
  const out = { ...gltf, extensionsUsed: also(gltf.extensionsUsed), extensionsRequired: also(gltf.extensionsRequired), bufferViews,
    // The second buffer is where the geometry would lie unpacked. It holds nothing: a reader has to unpack.
    buffers: [{ byteLength: length }, { byteLength: unpacked, extensions: { [extension]: { fallback: true } } }] }
  const result = write(out, Buffer.concat(pieces))
  check(file, result)
  return result
}

/** Unpacks what was written and compares every byte with the model it came from. */
function check(before, after) {
  const from = read(before), to = read(after)
  const same = key => assert(JSON.stringify(from.gltf[key]) === JSON.stringify(to.gltf[key]), key + ' changed')
  for (const key of new Set([...Object.keys(from.gltf), ...Object.keys(to.gltf)])) if (!['buffers', 'bufferViews', 'extensionsUsed', 'extensionsRequired'].includes(key)) same(key)
  assert(from.gltf.bufferViews.length === to.gltf.bufferViews.length, 'buffer views were lost')
  from.gltf.bufferViews.forEach((view, index) => {
    const source = from.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), written = to.gltf.bufferViews[index]
    const packed = written.extensions?.[extension]
    assert(written.byteLength === view.byteLength && written.byteStride === view.byteStride && written.target === view.target, `buffer view ${index} changed shape`)
    let data = to.bin.subarray(written.byteOffset, written.byteOffset + written.byteLength)
    if (packed) {
      data = new Uint8Array(packed.count * packed.byteStride)
      MeshoptDecoder.decodeGltfBuffer(data, packed.count, packed.byteStride, to.bin.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength), packed.mode)
    }
    assert(Buffer.compare(source, data) === 0, `buffer view ${index} does not unpack to what it was`)
  })
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
const named = process.argv.slice(2)
const megabytes = bytes => (bytes / 1e6).toFixed(1) + ' MB'
for (const path of named.length ? named : rooms) {
  const file = readFileSync(path), name = String(path).split('/').pop(), result = compress(file)
  if (!result) { console.log(name, 'is already packed, or has nothing to pack'); continue }
  writeFileSync(path, result)
  console.log(name, megabytes(file.length), '→', megabytes(result.length))
}
