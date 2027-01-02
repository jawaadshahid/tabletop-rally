// Packs the geometry inside the room models so each room is a smaller download. Nothing a driver sees changes: every position, normal,
// UV and colour unpacks to the same numbers the art scripts exported, and names, materials and the pixels of textures are left alone.
// Blender 5 labels every texture as sRGB with a 488-byte colour profile. That is what the game takes them for anyway, so the label goes.
// Run it after an art script has written a room model again: node scripts/compress-models.mjs
// Name files to pack others: node scripts/compress-models.mjs src/assets/office/office-cat.glb
// A model that is already packed is left as it is, so running it twice is harmless. Name one to drop its texture labels too.
// The Garage Shed's two models are prepared first (garage-models.mjs): the shed is cut into sections, and its pictures move to
// a file of their own, which the props use too. Then art/garage/phone_pictures.py makes the phone's copy of that file.
// The pictures of the Living Room, Garden, Beach, Bedroom and Kitchen move to files of their own as well, and art/phone_pictures.py makes the
// phone's copies. Plants get a lighter copy for phones here.
//
// It writes the glTF extension EXT_meshopt_compression. The game unpacks it with the decoder in src/model-decoder.ts.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { assert, bytesIn, pad, parts, read, write } from './glb.mjs'
import { bathroomWidths, closeWidths, gardenWidths, livingWidths, markOf, nurseryWidths, ordered, phonePlants, sections, sharePictures, takePictures } from './garage-models.mjs'

const rooms = ['garage/garage-shed', 'garage/garage-loose', 'office/office-room', 'kitchen/kitchen-room', 'games/games-room', 'garden/garden-room', 'garden/garden-plants', 'garden/garden-things',
  'nursery/nursery-room', 'bathroom/bathroom-room', 'bedroom/bedroom-room', 'bedroom/bedroom-things', 'living/living-room', 'living/living-things', 'supermarket/supermarket-room', 'supermarket/supermarket-things', 'beach/beach-room', 'beach/beach-plants', 'beach/beach-things', 'kitchen/kitchen-things', 'bathroom/bathroom-things', 'games/games-things', 'nursery/nursery-things'].map(name => new URL(`../src/assets/${name}.glb`, import.meta.url))
/** Rooms whose models are also put in the order that packs best. */
const lighter = new Set(['garden', 'beach', 'bedroom', 'kitchen', 'bathroom', 'games', 'office', 'nursery'])
const widthsOf = { living: livingWidths, garden: gardenWidths, bathroom: bathroomWidths, nursery: nurseryWidths }
const extension = 'EXT_meshopt_compression'
const megabytes = bytes => (bytes / 1e6).toFixed(1) + ' MB'
const pack = (source, { count, stride, mode }) => Buffer.from(MeshoptEncoder.encodeGltfBuffer(source, count, stride, mode))
function unpack(packed, { count, stride, mode }) {
  const data = new Uint8Array(count * stride)
  MeshoptDecoder.decodeGltfBuffer(data, count, stride, packed, mode)
  return data
}

/** How a buffer view can be packed, or undefined to leave it as it is: pictures, and any layout the codec does not take. */
function packing(gltf, index, source) {
  const view = gltf.bufferViews[index]
  const accessors = gltf.accessors.filter(accessor => accessor.bufferView === index)
  // Several only where they share each corner between them, one field after another.
  if (!accessors.length || accessors.some(({ sparse, count }) => sparse || count !== accessors[0].count)) return
  if (accessors.length > 1 ? !view.byteStride : accessors[0].byteOffset) return
  const [accessor] = accessors, size = bytesIn[accessor.componentType] * parts[accessor.type]
  const drawn = gltf.meshes.flatMap(mesh => mesh.primitives).filter(part => gltf.accessors[part.indices] === accessor)
  if (drawn.length) {
    // Lists of corners. The triangle codec packs them best, but may start a triangle at another of its corners. Where it would, the other
    // one is used, which returns every number in its place.
    if (view.byteStride || view.byteLength !== accessor.count * size) return
    const how = { mode: 'TRIANGLES', stride: size, count: accessor.count }
    if (accessor.count % 3 === 0 && Buffer.compare(source, unpack(pack(source, how), how)) === 0) return how
    return { ...how, mode: 'INDICES' }
  }
  const stride = view.byteStride ?? size
  if (stride % 4 || stride > 256 || view.byteLength % stride) return
  return { mode: 'ATTRIBUTES', stride, count: view.byteLength / stride }
}

/** A WebP picture without its colour profile. The compressed pixels are copied as they are. */
function unlabelled(picture) {
  if (picture.toString('latin1', 0, 4) !== 'RIFF' || picture.toString('latin1', 8, 12) !== 'WEBP') return picture
  const kept = [picture.subarray(0, 12)]
  for (let at = 12; at + 8 <= picture.length;) {
    const next = at + 8 + (picture.readUInt32LE(at + 4) + 1 & ~1), name = picture.toString('latin1', at, at + 4)
    if (name !== 'ICCP') kept.push(picture.subarray(at, next))
    at = next
  }
  if (kept.length < 2) return picture
  const out = Buffer.concat(kept)
  out.writeUInt32LE(out.length - 8, 4)
  if (out.toString('latin1', 12, 16) === 'VP8X') out[20] &= ~0x20
  return out
}

/** The same model with every texture unlabelled, or the file itself when none of them has a label. */
function withoutLabels(file) {
  const { gltf, bin } = read(file), pictures = new Set((gltf.images ?? []).map(image => image.bufferView)), pieces = []
  let length = 0, saved = 0
  const bufferViews = gltf.bufferViews.map((view, index) => {
    const packed = view.extensions?.[extension], from = packed ?? view, start = from.byteOffset ?? 0
    const source = bin.subarray(start, start + from.byteLength), data = pictures.has(index) ? unlabelled(source) : source, byteOffset = length
    saved += source.length - data.length
    pieces.push(data, Buffer.alloc(pad(data.length) - data.length))
    length += pad(data.length)
    return packed ? { ...view, extensions: { ...view.extensions, [extension]: { ...packed, byteOffset } } } : { ...view, byteOffset, byteLength: data.length }
  })
  if (!saved) return file
  return write({ ...gltf, bufferViews, buffers: [{ ...gltf.buffers[0], byteLength: length }, ...gltf.buffers.slice(1)] }, Buffer.concat(pieces))
}

function compress(file) {
  const { gltf, bin } = read(file)
  if (gltf.extensionsUsed?.includes(extension)) return
  assert(gltf.buffers.length === 1 && !gltf.buffers[0].uri, 'expected one buffer, inside the file')
  const pieces = []
  let length = 0, unpacked = 0
  const bufferViews = gltf.bufferViews.map((view, index) => {
    const source = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), how = packing(gltf, index, source)
    const packed = how ? pack(source, how) : source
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
      data = unpack(to.bin.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength), { ...packed, stride: packed.byteStride })
    }
    assert(Buffer.compare(source, data) === 0, `buffer view ${index} does not unpack to what it was`)
  })
}

function prepared(name, path, file) {
  const beside = other => path instanceof URL ? new URL(other, path) : join(dirname(path), other), pictures = 'garage-pictures.glb'
  if (name === 'garage-shed.glb') {
    const shed = sections(file), taken = takePictures(shed, [readFileSync(beside('garage-loose.glb'))], pictures)
    if (!taken) return shed
    writeFileSync(beside(pictures), taken.pictures)
    console.log(pictures, megabytes(taken.pictures.length), '- now make the phone\'s: blender -b -P art/garage/phone_pictures.py')
    return taken.shed
  }
  const room = name.split('-')[0], living = room === 'living'
  if (name.endsWith('-room.glb') && (living || lighter.has(room))) {
    const pictures = room + '-pictures.glb', taken = takePictures(file, [], pictures, widthsOf[room] ?? closeWidths, living), plain = taken?.shed ?? file
    if (taken) {
      writeFileSync(beside(pictures), taken.pictures)
      console.log(pictures, megabytes(taken.pictures.length), `- now make the phone's: python3 art/phone_pictures.py ${room}`)
    }
    return living ? plain : ordered(plain)
  }
  if (lighter.has(room)) return ordered(file)
  return name === 'garage-loose.glb' ? sharePictures(file, readFileSync(beside(pictures)), pictures) : file
}

/** A lighter copy of a room's plants for phones, unless there is one of these very plants. */
function phoneCopy(path, file) {
  const small = String(path).replace('.glb', '-phone.glb'), at = path instanceof URL ? new URL(small) : small
  if (existsSync(at) && read(readFileSync(at)).gltf.asset.extras.from === markOf(file)) return
  const phone = compress(phonePlants(file))
  writeFileSync(at, phone)
  console.log(small.split('/').pop(), megabytes(phone.length))
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
const named = process.argv.slice(2)
for (const path of named.length ? named : rooms) {
  const file = readFileSync(path), name = String(path).split('/').pop(), plain = prepared(name, path, withoutLabels(file))
  const result = compress(plain) ?? (named.length && plain !== file ? plain : undefined)
  if (result) {
    writeFileSync(path, result)
    console.log(name, megabytes(file.length), '→', megabytes(result.length))
  } else console.log(name, 'is already packed, or has nothing to pack')
  if (name.endsWith('-plants.glb')) phoneCopy(path, result ?? file)
}
