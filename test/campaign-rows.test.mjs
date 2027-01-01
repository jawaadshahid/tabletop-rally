// The rows along a road of an event's own are cut out of the room's own model (src/campaign/rows.ts): each thing has to be there, whole,
// and has to stand where its collider is.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { MeshoptDecoder } from 'meshoptimizer'
import { pave } from '../src/campaign/paving.ts'
import { roomLayouts } from '../src/campaign/room-layouts.ts'
import { middles, rowLooks, solidRows, standRows } from '../src/campaign/rows.ts'

await MeshoptDecoder.ready
/** The triangles of a room's model in game units, x and y on the plan and z up, with the name of each one's material. */
function trianglesOf(path) {
  const file = fs.readFileSync(path), long = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + long)), bytes = file.subarray(28 + long)
  const reads = { 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }, sizes = { 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, most = { 5121: 255, 5122: 32767, 5123: 65535 }
  const numbers = (index, wide) => {
    const { bufferView, byteOffset = 0, componentType, count, normalized } = json.accessors[index], view = json.bufferViews[bufferView], packed = view.extensions?.EXT_meshopt_compression, out = []
    let data = bytes.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), stride = view.byteStride
    if (packed) {
      data = new Uint8Array(packed.count * packed.byteStride)
      stride = packed.byteStride
      MeshoptDecoder.decodeGltfBuffer(data, packed.count, stride, bytes.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength), packed.mode, packed.filter)
    }
    const view8 = new DataView(data.buffer, data.byteOffset, data.byteLength)
    for (let i = 0; i < count; i++) for (let c = 0; c < wide; c++) out.push(view8[reads[componentType]](byteOffset + i * (stride || sizes[componentType] * wide) + c * sizes[componentType], true) / (normalized ? most[componentType] : 1))
    return out
  }
  const above = new Map(json.nodes.flatMap((node, i) => (node.children ?? []).map(child => [child, i]))), found = []
  json.nodes.forEach((node, n) => {
    for (const part of node.mesh === undefined ? [] : json.meshes[node.mesh].primitives) {
      const at = numbers(part.attributes.POSITION, 3), order = numbers(part.indices, 1), name = json.materials[part.material].name
      for (let k = n; k !== undefined; k = above.get(k)) { const { scale = [1, 1, 1], translation = [0, 0, 0] } = json.nodes[k]; for (let i = 0; i < at.length; i++) at[i] = at[i] * scale[i % 3] + translation[i % 3] }
      for (let i = 0; i < order.length; i += 3) found.push({ name, corners: [0, 1, 2].map(c => { const v = order[i + c] * 3; return [at[v] * 545, at[v + 2] * 545, at[v + 1] * 545] }) })
    }
  })
  return found
}

const cut = {}
for (const [room, { pieces, ground = [], scale }] of Object.entries(rowLooks)) test(`${room}: everything in its rows is in the room's own model`, () => {
  const near = trianglesOf(`src/assets/${room}/${room === 'garage' ? 'garage-shed' : room + '-room'}.glb`).filter(({ name }) => !ground.includes(name))
  cut[room] = pieces.map(([x, y, z, long, deep, high, turn, own = scale]) => {
    const cos = Math.cos(turn), sin = Math.sin(turn), low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity]
    let count = 0
    for (const { corners } of near) {
      if (Math.abs(corners[0][0] - x) > 300 || Math.abs(corners[0][1] - y) > 300) continue
      const own = corners.map(([cx, cy, cz]) => [(cx - x) * cos + (cy - y) * sin, (cy - y) * cos - (cx - x) * sin, cz - z])
      if (own.some(([a, b, c]) => Math.abs(a) > long / 2 + 2 || Math.abs(b) > deep / 2 + 2 || c < -1 || c > high + 8) || own.every(([, , c]) => c < .8)) continue
      count++
      for (const corner of own) corner.forEach((v, a) => { low[a] = Math.min(low[a], v); top[a] = Math.max(top[a], v) })
    }
    const size = top.map((v, a) => (v - low[a]) * own), what = `the thing at ${x}, ${y}`
    assert.ok(count >= 8, `${what} is there`)
    assert.ok(Math.abs(low[2] * own) < 3.5, `${what} stands on its foot`)
    assert.ok(size[2] > 13, `${what} is ${size[2].toFixed(1)} high: a car's driver sees that it cannot be crossed`)
    assert.ok(size[1] < 27.5, `${what} is ${size[1].toFixed(1)} deep, about as deep as its collider`)
    return { long: size[0], deep: size[1], turn }
  })
})

for (const [room, layouts] of Object.entries(roomLayouts)) for (const event of ['task', 'boss']) {
  const layout = layouts[event]?.(1), paving = layout && pave(layout.track, layout.things, room).paving
  if (!paving?.kerbs.length) continue
  test(`${room} ${event}: what stands in a row is where its collider is`, () => {
    const solid = solidRows(layout.track.colliders, paving), rows = paving.kerbs.map(({ a, b }) => ({ face: a, back: b })), stood = standRows(rows, cut[room], middles(paving.lines))
    const long = rows.reduce((sum, { face }) => sum + face.slice(1).reduce((s, to, i) => s + Math.hypot(to[0] - face[i][0], to[1] - face[i][1]), 0), 0)
    assert.ok(stood.reduce((sum, { piece }) => sum + cut[room][piece].long, 0) > long * .7, 'no row has wide gaps')
    const inside = (x, y, z, spare) => solid.some(box => {
      const dx = x - box.x, dy = y - box.y, cos = Math.cos(box.heading), sin = Math.sin(box.heading)
      return Math.abs(dx * cos + dy * sin) < box.halfX + spare && Math.abs(dy * cos - dx * sin) < box.halfY + spare && z + 5 > box.z0 && z < box.z1
    })
    for (const { piece, x, y, z } of stood) assert.ok(inside(x, y, z, 2), `the thing at ${x.toFixed(0)}, ${y.toFixed(0)} is solid`)
    // And the row is solid from end to end, from its near side on: nothing of a collider stands out into the road, and no gap is left.
    for (const { face, back } of rows) face.slice(1).forEach((to, i) => {
      const from = face[i], long = Math.hypot(to[0] - from[0], to[1] - from[1])
      if (long < 1) return
      const nx = back[i + 1][0] - to[0] + back[i][0] - from[0], ny = back[i + 1][1] - to[1] + back[i][1] - from[1], ux = (to[0] - from[0]) / long, uy = (to[1] - from[1]) / long, side = nx * -uy + ny * ux < 0 ? -1 : 1
      for (const t of [.02, .25, .5, .75, .98]) for (const into of [1, 5, 9]) {
        const x = from[0] + (to[0] - from[0]) * t - uy * side * into, y = from[1] + (to[1] - from[1]) * t + ux * side * into
        assert.ok(inside(x, y, from[2], .5), `the row is solid at ${x.toFixed(0)}, ${y.toFixed(0)}`)
      }
    })
    const road = layout.track.points
    for (const box of solid) if (!layout.track.colliders.includes(box)) {
      const clear = Math.min(...road.filter(([, , z]) => Math.abs(z - box.z0) < 20).map(([x, y]) => { const dx = x - box.x, dy = y - box.y, cos = Math.cos(box.heading), sin = Math.sin(box.heading); return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - box.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - box.halfY)) }))
      assert.ok(clear > 35, `a row leaves the road free at ${box.x.toFixed(0)}, ${box.y.toFixed(0)}: ${clear.toFixed(0)}`)
    }
  })
}
