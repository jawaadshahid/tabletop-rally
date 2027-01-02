// What only the Garage Shed's models need, done by compress-models.mjs before it packs them. None of it changes a triangle or a picture's
// pixels.
//
// Sections: Blender exports the shed as one mesh for each material, all of it in view wherever the car is. Here each is cut into squares
// of the floor, so the game leaves out the squares that are off the screen: a quarter of the triangles are left to draw.
//
// Pictures: the shed's move to a file of their own, garage-pictures.glb, and the shed names them there (garage-pictures.glb#steel). The
// movable props are made of the same materials, so they name them too, and each is downloaded and kept in graphics memory once. A phone
// loads garage-pictures-phone.glb in its place, which art/garage/phone_pictures.py makes, at the sizes worked out here.
//
// The pictures of the Living Room, Garden, Beach, Bedroom and Kitchen move to files of their own in the same way, and art/phone_pictures.py
// makes the phone's. The last four also have the corners and triangles of every mesh put in the order that packs best (`ordered`).
import { createHash } from 'node:crypto'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { assert, bytesIn, pad, parts, read, write } from './glb.mjs'

const extension = 'EXT_meshopt_compression'
/** The side of a section, in metres. Smaller ones draw little less and make a bigger file with more pieces. */
export const sectionMetres = 2

/** The bytes of each buffer view, unpacked. */
function contents({ gltf, bin }) {
  return gltf.bufferViews.map(view => {
    const packed = view.extensions?.[extension], from = packed ?? view, source = bin.subarray(from.byteOffset ?? 0, (from.byteOffset ?? 0) + from.byteLength)
    if (!packed) return source
    const data = new Uint8Array(packed.count * packed.byteStride)
    MeshoptDecoder.decodeGltfBuffer(data, packed.count, packed.byteStride, source, packed.mode)
    return Buffer.from(data.buffer)
  })
}

/** The same triangles in the same order, each starting at the corner that the codec for triangles would start it at. Then that codec gives
 *  back every number in its place, and takes a third of the room. */
function settled(indices) {
  const packed = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(indices.buffer), indices.length, 4, 'TRIANGLES'), data = new Uint8Array(indices.length * 4)
  MeshoptDecoder.decodeGltfBuffer(data, indices.length, 4, packed, 'TRIANGLES')
  return new Uint32Array(data.buffer)
}

/** The model as one unpacked file, holding only what its accessors and pictures still use. */
function assemble(gltf, data) {
  const views = [], pieces = [], moved = new Map()
  let length = 0
  const keep = index => {
    if (!moved.has(index)) {
      const { extensions, ...view } = gltf.bufferViews[index], piece = data[index]
      moved.set(index, views.length)
      views.push({ ...view, buffer: 0, byteOffset: length, byteLength: piece.length })
      pieces.push(piece, Buffer.alloc(pad(piece.length) - piece.length))
      length += pad(piece.length)
    }
    return moved.get(index)
  }
  const held = item => item.bufferView === undefined ? item : { ...item, bufferView: keep(item.bufferView) }
  const accessors = gltf.accessors.map(held), images = gltf.images?.map(held), without = list => list?.filter(name => name !== extension)
  return write({ ...gltf, accessors, images, bufferViews: views, buffers: [{ byteLength: length }],
    extensionsUsed: without(gltf.extensionsUsed), extensionsRequired: without(gltf.extensionsRequired) }, Buffer.concat(pieces))
}

const indicesOf = (accessor, data) => Uint32Array.from({ length: accessor.count }, (_, i) => bytesIn[accessor.componentType] === 2 ? data.readUInt16LE(i * 2) : data.readUInt32LE(i * 4))
const strideOf = (gltf, accessor) => gltf.bufferViews[accessor.bufferView].byteStride ?? bytesIn[accessor.componentType] * parts[accessor.type]

/** Every triangle of each material, as the bytes of its three corners, whatever order they are kept in. For comparing two models. */
export function triangles(file) {
  const model = read(file), { gltf } = model, data = contents(model), found = new Map()
  for (const part of gltf.meshes.flatMap(mesh => mesh.primitives)) {
    const indices = indicesOf(gltf.accessors[part.indices], data[gltf.accessors[part.indices].bufferView])
    const corners = Object.keys(part.attributes).sort().map(name => gltf.accessors[part.attributes[name]])
    const corner = index => corners.map(accessor => {
      const at = (accessor.byteOffset ?? 0) + index * strideOf(gltf, accessor)
      return data[accessor.bufferView].toString('latin1', at, at + bytesIn[accessor.componentType] * parts[accessor.type])
    }).join('')
    const list = found.get(part.material) ?? []
    found.set(part.material, list)
    for (let i = 0; i < indices.length; i += 3) {
      // Turned so that it starts at the same corner each time. Which way it faces stays as it is.
      const [a, b, c] = [corner(indices[i]), corner(indices[i + 1]), corner(indices[i + 2])]
      list.push([a + b + c, b + c + a, c + a + b].sort()[0])
    }
  }
  return new Map([...found].map(([material, list]) => [material, { count: list.length, print: createHash('sha256').update(list.sort().join(), 'latin1').digest('hex') }]))
}

/** The shed, each material cut into sections. */
export function sections(file) {
  const model = read(file), { gltf } = model
  if (gltf.asset.extras?.sectionMetres === sectionMetres) return file
  const data = contents(model), accessors = [], bufferViews = gltf.images.map(image => gltf.bufferViews[image.bufferView]), pieces = gltf.images.map(image => data[image.bufferView])
  const images = gltf.images.map((image, index) => ({ ...image, bufferView: index }))
  const nodes = gltf.nodes.filter(node => node.mesh !== undefined)
  assert(nodes.length === 1 && gltf.meshes.length === 1 && !nodes[0].rotation && !nodes[0].matrix, 'expected the shed to be one mesh, not turned')
  const [{ scale = [1, 1, 1], translation = [0, 0, 0] }] = nodes
  const cut = part => {
    const material = gltf.materials[part.material], all = indicesOf(gltf.accessors[part.indices], data[gltf.accessors[part.indices].bufferView])
    const points = gltf.accessors[part.attributes.POSITION], stride = strideOf(gltf, points), from = data[points.bufferView]
    const coordinate = points.componentType === 5126 ? (i, axis) => from.readFloatLE(i * stride + axis * 4) : (i, axis) => from.readUInt16LE(i * stride + axis * 2)
    assert([5123, 5126].includes(points.componentType), 'unexpected kind of position')
    const metres = (i, axis) => coordinate(i, axis) / (points.normalized ? 65535 : 1) * scale[axis] + translation[axis]
    // Where things are see-through, the order they are drawn in shows. Those stay whole: the ones that fade over a car, and glass.
    const whole = material.name.endsWith(' (overhead)') || material.alphaMode === 'BLEND'
    const squares = new Map()
    for (let i = 0; i < all.length; i += 3) {
      const corners = all.subarray(i, i + 3), middle = axis => corners.reduce((sum, corner) => sum + metres(corner, axis), 0) / 3
      const key = whole ? '' : [0, 2].map(axis => Math.floor(middle(axis) / sectionMetres)).join()
      if (!squares.has(key)) squares.set(key, [])
      squares.get(key).push(...corners)
    }
    return [...squares.values()].map(list => {
      const indices = Uint32Array.from(list)
      let order, count
      if (whole) {
        count = points.count
        order = Uint32Array.from({ length: count }, (_, i) => i)
      } else [order, count] = MeshoptEncoder.reorderMesh(indices, true, true)    // and numbers the corners again in `indices`
      // What is known of a corner lies together, so that a section is two pieces in the file: its corners and its triangles.
      const fields = Object.entries(part.attributes).map(([name, index]) => ({ name, accessor: gltf.accessors[index], size: strideOf(gltf, gltf.accessors[index]) }))
      const byteStride = fields.reduce((sum, { size }) => sum + size, 0), corners = Buffer.alloc(count * byteStride), view = bufferViews.length, attributes = {}
      let byteOffset = 0
      for (const { name, accessor: { min, max, ...accessor }, size } of fields) {
        assert(!accessor.byteOffset && !accessor.sparse, 'expected each field in a piece of its own')
        const source = data[accessor.bufferView]
        order.forEach((to, i) => { if (to !== 0xffffffff) source.copy(corners, to * byteStride + byteOffset, i * size, i * size + size) })
        if (name === 'POSITION') {
          const used = [...order.keys()].filter(i => order[i] !== 0xffffffff), ends = pick => [0, 1, 2].map(axis => used.reduce((end, i) => pick(end, coordinate(i, axis)), coordinate(used[0], axis)))
          Object.assign(accessor, { min: ends(Math.min), max: ends(Math.max) })
        }
        attributes[name] = accessors.push({ ...accessor, bufferView: view, byteOffset, count }) - 1
        byteOffset += size
      }
      const narrow = count <= 65535, kept = settled(indices)
      bufferViews.push({ byteStride, target: 34962 }, { target: 34963 })
      pieces.push(corners, Buffer.from((narrow ? Uint16Array.from(kept) : kept).buffer))
      return { ...part, attributes, indices: accessors.push({ bufferView: view + 1, componentType: narrow ? 5123 : 5125, count: kept.length, type: 'SCALAR' }) - 1 }
    })
  }
  const meshes = gltf.meshes.map(mesh => ({ ...mesh, primitives: mesh.primitives.flatMap(cut) }))
  const result = assemble({ ...gltf, asset: { ...gltf.asset, extras: { ...gltf.asset.extras, sectionMetres } }, images, meshes, accessors, bufferViews }, pieces)
  assert(JSON.stringify([...triangles(file)]) === JSON.stringify([...triangles(result)]), 'a triangle changed')
  return result
}

/** What the game draws solid, though its file calls it see-through: the plants' one material (leafyMaterial in src/garden/garden-light.ts). */
const solid = new Set(['leafy'])

/** The same triangles, with those that meet next to each other in the file, and their corners in the order they come up. That packs smaller and a
 *  graphics chip gets through it sooner. Where things are see-through the order they are drawn in shows, so those triangles stay in theirs. */
export function ordered(file) {
  const model = read(file), { gltf } = model
  if (gltf.asset.extras?.ordered) return file
  const data = contents(model), accessors = [], images = gltf.images ?? [], held = images.filter(image => image.bufferView !== undefined)
  const bufferViews = held.map(image => gltf.bufferViews[image.bufferView]), pieces = held.map(image => data[image.bufferView])
  const meshes = gltf.meshes.map(mesh => ({ ...mesh, primitives: mesh.primitives.map(part => {
    assert(part.indices !== undefined && (part.mode ?? 4) === 4 && !part.targets, 'expected plain triangles')
    const list = gltf.accessors[part.indices], material = gltf.materials?.[part.material], keeps = material?.alphaMode === 'BLEND' && !solid.has(material.name)
    assert(!list.byteOffset && list.componentType !== 5121, 'expected a list of corners in a piece of its own')
    const indices = indicesOf(list, data[list.bufferView]), [order, count] = MeshoptEncoder.reorderMesh(indices, !keeps, true)
    // What is known of a corner lies together, each field at a multiple of four bytes, so that a mesh is two pieces in the file.
    let byteStride = 0
    const fields = Object.entries(part.attributes).map(([name, index]) => {
      const accessor = gltf.accessors[index], size = bytesIn[accessor.componentType] * parts[accessor.type], at = byteStride
      assert(!accessor.sparse, 'expected every number in the file')
      byteStride += pad(size)
      return { name, accessor, size, at }
    })
    const corners = Buffer.alloc(count * byteStride), view = bufferViews.length, attributes = {}
    for (const { name, accessor, size, at } of fields) {
      const source = data[accessor.bufferView], stride = strideOf(gltf, accessor), from = accessor.byteOffset ?? 0
      order.forEach((to, i) => { if (to !== 0xffffffff) source.copy(corners, to * byteStride + at, from + i * stride, from + i * stride + size) })
      attributes[name] = accessors.push({ ...accessor, bufferView: view, byteOffset: at, count }) - 1
    }
    const narrow = count <= 65535, kept = settled(indices)
    bufferViews.push({ byteStride, target: 34962 }, { target: 34963 })
    pieces.push(corners, Buffer.from((narrow ? Uint16Array.from(kept) : kept).buffer))
    return { ...part, attributes, indices: accessors.push({ bufferView: view + 1, componentType: narrow ? 5123 : 5125, count: kept.length, type: 'SCALAR' }) - 1 }
  }) }))
  const again = { ...gltf, asset: { ...gltf.asset, extras: { ...gltf.asset.extras, ordered: true } }, meshes, accessors, bufferViews }
  if (gltf.images) again.images = images.map(image => image.bufferView === undefined ? image : { ...image, bufferView: held.indexOf(image) })
  const result = assemble(again, pieces)
  assert(JSON.stringify([...triangles(file)]) === JSON.stringify([...triangles(result)]), 'a triangle changed')
  return result
}

/** So that it can be told when a file has changed since another was made from it. */
export const markOf = file => createHash('sha256').update(file).digest('hex').slice(0, 16)

/** How far a leaf or petal may move on a phone, in metres, and how finely its corners are placed. A phone shows about one dot to a millimetre. */
const slight = .001, grain = .0004
/** A room's plants for a phone: fewer and larger triangles wherever the shape and its colours stay within `slight`. A corner only goes
 *  where another one was, and takes that one's colour. */
export function phonePlants(file) {
  const model = read(file), { gltf } = model, data = contents(model), accessors = [], bufferViews = [], pieces = [], scales = new Map()
  const meshes = gltf.meshes.map((mesh, m) => {
    const [part] = mesh.primitives, nodes = gltf.nodes.filter(node => node.mesh === m), fields = ['POSITION', 'COLOR_0'].map(name => gltf.accessors[part.attributes[name]])
    assert(mesh.primitives.length === 1 && nodes.length === 1 && Object.keys(part.attributes).length === 2 && fields[0].componentType === 5123 && fields[1].componentType === 5121, 'expected plants to be places and colours only')
    const [scale = 1] = nodes[0].scale ?? [], [places, colours] = fields.map(accessor => { const from = data[accessor.bufferView], stride = strideOf(gltf, accessor), start = accessor.byteOffset ?? 0
      return accessor.componentType === 5123 ? (i, k) => from.readUInt16LE(start + i * stride + k * 2) : (i, k) => from[start + i * stride + k] })
    const step = Math.max(1, Math.round(grain / scale * 65535)), same = new Map(), place = [], colour = [], list = []
    scales.set(nodes[0], scale * step)
    const moved = Array.from({ length: fields[0].count }, (_, i) => {
      const at = [0, 1, 2].map(k => Math.round(places(i, k) / step)), c = [0, 1, 2, 3].map(k => colours(i, k)), key = at + '|' + c
      if (!same.has(key)) { same.set(key, same.size); place.push(...at); colour.push(...c) }
      return same.get(key)
    })
    const all = indicesOf(gltf.accessors[part.indices], data[gltf.accessors[part.indices].bufferView])
    for (let i = 0; i < all.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => moved[all[i + k]]); if (a !== b && b !== c && c !== a) list.push(a, b, c) }
    const metre = scale * step / 65535
    const [kept] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(list), Float32Array.from(place, v => v * metre), 3, Float32Array.from(colour, v => v / 255), 4, [.004, .004, .004, .002], null, 0, slight, ['ErrorAbsolute'])
    const count = same.size, corners = Buffer.alloc(count * 12), ends = pick => [0, 1, 2].map(k => place.reduce((end, v, i) => i % 3 === k ? pick(end, v) : end, place[k]))
    for (let i = 0; i < count; i++) { for (let k = 0; k < 3; k++) corners.writeUInt16LE(place[i * 3 + k], i * 12 + k * 2); for (let k = 0; k < 4; k++) corners[i * 12 + 8 + k] = colour[i * 4 + k] }
    const view = bufferViews.push({ byteStride: 12, target: 34962 }, { target: 34963 }) - 2, first = accessors.length
    pieces.push(corners, Buffer.from(Uint32Array.from(kept).buffer))
    accessors.push({ bufferView: view, componentType: 5123, normalized: true, count, type: 'VEC3', min: ends(Math.min), max: ends(Math.max) },
      { bufferView: view, byteOffset: 8, componentType: 5121, normalized: true, count, type: 'VEC4' }, { bufferView: view + 1, componentType: 5125, count: kept.length, type: 'SCALAR' })
    return { ...mesh, primitives: [{ ...part, attributes: { POSITION: first, COLOR_0: first + 1 }, indices: first + 2 }] }
  })
  const nodes = gltf.nodes.map(node => scales.has(node) ? { ...node, scale: Array(3).fill(scales.get(node)) } : node), { ordered: _, ...extras } = gltf.asset.extras ?? {}
  return ordered(assemble({ ...gltf, asset: { ...gltf.asset, extras: { ...extras, from: markOf(file) } }, nodes, meshes, accessors, bufferViews }, pieces))
}

/** A picture's detail on a phone, in dots for each metre of the shed. Phones show 1000 to 1150, so this is very slightly soft. */
const phoneDetail = 800
const sourceOf = texture => texture.source ?? texture.extensions.EXT_texture_webp.source
const mapsOf = ({ pbrMetallicRoughness: look = {}, normalTexture, emissiveTexture }) => [[look.baseColorTexture, true], [emissiveTexture, true], [look.metallicRoughnessTexture, false], [normalTexture, false]].filter(([map]) => map)

/** How blender's exporter packs texture coordinates into whole numbers: each map says where in its picture they are. */
const transform = 'KHR_texture_transform'

/** How wide each of these pictures needs to be on a phone, by name: halved for as long as it keeps enough detail wherever it is used. */
export function phoneWidths(widths, files) {
  const detail = new Map()
  for (const model of files.map(read)) {
    const { gltf } = model, data = contents(model)
    const numbers = index => {
      const accessor = gltf.accessors[index], from = data[accessor.bufferView], stride = strideOf(gltf, accessor), size = bytesIn[accessor.componentType]
      return (i, k) => { const at = (accessor.byteOffset ?? 0) + i * stride + k * size; return accessor.componentType === 5126 ? from.readFloatLE(at) : from.readUInt16LE(at) / (accessor.normalized ? 65535 : 1) }
    }
    for (const node of gltf.nodes.filter(node => node.mesh !== undefined)) for (const part of gltf.meshes[node.mesh].primitives) {
      if (!mapsOf(gltf.materials[part.material]).length) continue
      const place = numbers(part.attributes.POSITION), uv = numbers(part.attributes.TEXCOORD_0), list = indicesOf(gltf.accessors[part.indices], data[gltf.accessors[part.indices].bufferView])
      const scale = node.scale?.[0] ?? 1, found = []
      for (let i = 0; i < list.length; i += 3) {
        const [a, b, c] = list.subarray(i, i + 3), u = [0, 1, 2].map(k => place(b, k) - place(a, k)), v = [0, 1, 2].map(k => place(c, k) - place(a, k))
        const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 * scale ** 2
        const covered = Math.abs((uv(b, 0) - uv(a, 0)) * (uv(c, 1) - uv(a, 1)) - (uv(b, 1) - uv(a, 1)) * (uv(c, 0) - uv(a, 0))) / 2
        if (area > 1e-12) found.push([Math.sqrt(covered / area), area])
      }
      // The most stretched tenth is left out: slivers and the edges of things.
      found.sort((one, other) => one[0] - other[0])
      let left = found.reduce((sum, [, area]) => sum + area, 0) / 10
      const [least] = found.find(([, area]) => (left -= area) <= 0) ?? [0]
      for (const [map] of mapsOf(gltf.materials[part.material])) {
        assert(!map.texCoord && Object.keys(map.extensions ?? {}).every(name => name === transform), 'expected plain texture coordinates')
        const { name } = gltf.images[sourceOf(gltf.textures[map.index])], [across, down] = map.extensions?.[transform].scale ?? [1, 1]
        detail.set(name, Math.min(detail.get(name) ?? Infinity, least * Math.sqrt(across * down)))
      }
    }
  }
  return Object.fromEntries(Object.entries(widths).map(([name, width]) => {
    while (width > 64 && width / 2 * (detail.get(name) ?? 0) >= phoneDetail) width /= 2
    return [name, width]
  }))
}

/** What the Living Room's largest pictures keep on a phone. By the rule above all but the walnut would stay as they are, yet side by side on a
 *  phone's screen these look no different (art/living/README.md). The rug is already drawn larger than its picture, so it keeps all of it. */
const livingOnPhones = { parquet: 1536, 'parquet-nrm': 1024, covers: 1536, walnut: 1024, planks: 1024 }
export const livingWidths = (widths, files) => ({ ...phoneWidths(widths, files), ...livingOnPhones })

/** The Garden's largest picture, the mown stripes: 800 dots to a metre, which the steps below miss by a little. */
const gardenOnPhones = { mown: 768 }
/** The same rule with a step between: where a picture cannot be halved, three quarters of it will do if that keeps enough detail. */
export function closeWidths(widths, files) {
  const halved = phoneWidths(widths, files), between = phoneWidths(Object.fromEntries(Object.entries(widths).map(([name, width]) => [name, width * 1.5])), files)
  return Object.fromEntries(Object.entries(halved).map(([name, width]) => [name, between[name] < width && between[name] % 64 === 0 ? between[name] : width]))
}
export const gardenWidths = (widths, files) => ({ ...closeWidths(widths, files), ...gardenOnPhones })

/** The Bathroom's speckled worktop keeps all of its picture. At the 384 dots that the rule gives, its small coloured chips blurred. */
const bathroomOnPhones = { terrazzo: 1024 }
export const bathroomWidths = (widths, files) => ({ ...closeWidths(widths, files), ...bathroomOnPhones })

/** The Nursery's crayon drawings and book covers keep all of their picture, 1024 dots. At the 768 that the rule gives, the thin gold frame round a
 *  cover turned white on a phone. */
const nurseryOnPhones = { prints: 1024 }
export const nurseryWidths = (widths, files) => ({ ...closeWidths(widths, files), ...nurseryOnPhones })

/** The part of a picture that a model uses, [left, top, width, height] in dots, for one that it uses less than a quarter of. Each side is
 *  a multiple of 64, so that its smaller copies come out as the whole picture's would, and there are 32 dots or more to spare. */
export function partUsed(file, picture, width, height) {
  const model = read(file), { gltf } = model, data = contents(model), ends = [[Infinity, -Infinity], [Infinity, -Infinity]]
  for (const part of gltf.meshes.flatMap(mesh => mesh.primitives)) for (const [map] of mapsOf(gltf.materials[part.material])) {
    if (gltf.images[sourceOf(gltf.textures[map.index])].name !== picture) continue
    const accessor = gltf.accessors[part.attributes.TEXCOORD_0], from = data[accessor.bufferView], stride = strideOf(gltf, accessor), { offset = [0, 0], scale = [1, 1] } = map.extensions?.[transform] ?? {}
    for (let i = 0; i < accessor.count; i++) for (const k of [0, 1]) {
      const at = (accessor.byteOffset ?? 0) + i * stride + k * bytesIn[accessor.componentType]
      const along = (accessor.componentType === 5126 ? from.readFloatLE(at) : from.readUInt16LE(at) / (accessor.normalized ? 65535 : 1)) * scale[k] + offset[k]
      ends[k] = [Math.min(ends[k][0], along), Math.max(ends[k][1], along)]
    }
  }
  const sides = [width, height].map((size, k) => [Math.max(0, Math.floor((ends[k][0] * size - 32) / 64) * 64), Math.min(size, Math.ceil((ends[k][1] * size + 32) / 64) * 64)])
  const [wide, high] = sides.map(([from, to]) => to - from)
  // One that is repeated reaches past its own edge, and is used whole.
  if (ends.flat().every(along => along >= 0 && along <= 1) && wide * high < width * height / 4) return [sides[0][0], sides[1][0], wide, high]
}

/** How wide a WebP picture is. */
export function widthOf(picture) {
  const kind = picture.toString('latin1', 12, 16)
  if (kind === 'VP8X') return picture.readUIntLE(24, 3) + 1
  return kind === 'VP8L' ? (picture.readUInt32LE(21) & 0x3fff) + 1 : picture.readUInt16LE(26) & 0x3fff
}

export function heightOf(picture) {
  const kind = picture.toString('latin1', 12, 16)
  if (kind === 'VP8X') return picture.readUIntLE(27, 3) + 1
  return kind === 'VP8L' ? (picture.readUInt32LE(21) >> 14 & 0x3fff) + 1 : picture.readUInt16LE(28) & 0x3fff
}

/** The shed without its pictures, and the pictures in a file of their own. Each says how wide it is to be on a phone, and which `part` of it
 *  is used if that is all a phone needs. `others` are the other models made of the same materials. */
export function takePictures(shedFile, others, picturesName, widths = phoneWidths, parts = false) {
  const model = read(shedFile), { gltf } = model, data = contents(model)
  if (gltf.images.every(image => image.uri)) return
  assert(new Set(gltf.images.map(image => image.name)).size === gltf.images.length && gltf.images.every(image => image.bufferView !== undefined), 'expected every picture in the file, each with a name of its own')
  const phone = widths(Object.fromEntries(gltf.images.map(image => [image.name, widthOf(data[image.bufferView])])), [shedFile, ...others])
  // The engine learns from the materials which pictures are colours. It cannot load a file with nothing in its scene.
  const colours = new Set(gltf.materials.flatMap(mapsOf).filter(([, colour]) => colour).map(([map]) => map.index))
  const { asset: { version, generator }, textures, samplers, bufferViews } = gltf
  const pictures = assemble({ asset: { version, generator }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Pictures' }], accessors: [], bufferViews, textures, samplers, materials: [...colours].map(index => ({ pbrMetallicRoughness: { baseColorTexture: { index } } })),
    images: gltf.images.map(image => ({ ...image, extras: { phone: phone[image.name], part: parts ? partUsed(shedFile, image.name, widthOf(data[image.bufferView]), heightOf(data[image.bufferView])) : undefined } })), extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'] }, data)
  const shed = assemble({ ...gltf, images: gltf.images.map(({ name }) => ({ name, uri: picturesName + '#' + name })) }, data)
  return { shed, pictures }
}

/** The movable props without the pictures that the shed has too. */
export function sharePictures(file, picturesFile, picturesName) {
  const model = read(file), pictures = read(picturesFile), { gltf } = model, data = contents(model), theirs = contents(pictures)
  const images = gltf.images.map(image => {
    const same = image.bufferView !== undefined && pictures.gltf.images.some(({ name, bufferView }) => name === image.name && Buffer.compare(theirs[bufferView], data[image.bufferView]) === 0)
    return same ? { name: image.name, uri: picturesName + '#' + image.name } : image
  })
  return images.some((image, index) => image !== gltf.images[index]) ? assemble({ ...gltf, images }, data) : file
}
