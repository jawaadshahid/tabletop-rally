// Reads and writes binary glTF files for the scripts that prepare models.
const magic = 0x46546c67, jsonChunk = 0x4e4f534a, binChunk = 0x004e4942
export const pad = n => n + 3 & ~3
export const bytesIn = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, parts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

export function assert(ok, why) { if (!ok) throw Error(why) }

export function read(file) {
  assert(file.readUInt32LE(0) === magic && file.readUInt32LE(4) === 2, 'not a binary glTF 2 file')
  const jsonLength = file.readUInt32LE(12)
  assert(file.readUInt32LE(16) === jsonChunk, 'no JSON chunk')
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString()), at = 20 + jsonLength
  assert(file.readUInt32LE(at + 4) === binChunk, 'no binary chunk')
  return { gltf, bin: file.subarray(at + 8, at + 8 + file.readUInt32LE(at)) }
}

export function write(gltf, bin) {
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
