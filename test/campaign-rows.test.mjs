// The rows along a road of an event's own are cut out of the room's own model (src/campaign/rows.ts): each thing has to be there, whole,
// and has to stand where its collider is.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { MeshoptDecoder } from 'meshoptimizer'
import { pave } from '../src/campaign/paving.ts'
import { roomLayouts } from '../src/campaign/room-layouts.ts'
import { middles, rowLooks, solidRows, standRows } from '../src/campaign/rows.ts'
import { thin } from '../src/campaign/thin.ts'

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

/** Corners and triangles as row-view.ts cuts them out, in units: each face its own colour for its material, and facing its own way. */
function shareOf(faces) {
  const share = { at: [], normals: [], uvs: [], colours: [], order: [] }, paints = new Map()
  for (const { name, corners: [a, b, c] } of faces) {
    const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, paint = paints.get(name) ?? paints.set(name, paints.size * 90 % 256).get(name)
    for (const corner of [a, b, c]) { share.order.push(share.order.length); share.at.push(...corner); share.normals.push(...n.map(v => v / l)); share.colours.push(paint, 255 - paint, 128, 255) }
  }
  return share
}
const span = (at, axis) => { const all = at.filter((_, i) => i % 3 === axis); return [Math.min(...all), Math.max(...all)] }

test('a thing made lighter keeps its shape, its small parts and its colours, and grows nowhere', () => {
  // A ball with a label round it, and an eye stuck on.
  const ball = (x, y, z, r, around, up, name) => { const spot = (i, j) => { const a = i % around * 2 * Math.PI / around, e = (j / up - .5) * Math.PI; return [x + r * Math.cos(a) * Math.cos(e), y + r * Math.sin(e), z + r * Math.sin(a) * Math.cos(e)] }, faces = []; for (let j = 0; j < up; j++) for (let i = 0; i < around; i++) { const [a, b, c, d] = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)]; if (j) faces.push({ name: name(j), corners: [a, c, b] }); if (j < up - 1) faces.push({ name: name(j), corners: [a, d, c] }) } return faces }
  const from = shareOf([...ball(0, 20, 0, 20, 32, 16, j => j > 6 && j < 9 ? 'label' : 'skin'), ...ball(20, 25, 0, 1, 8, 6, () => 'eye')]), [to] = thin([from], 200, 2), count = share => share.order.length / 3
  assert.ok(count(to) <= 200 && count(to) > 40, `${count(from)} triangles are ${count(to)}`)
  for (const axis of [0, 1, 2]) { const [a, b] = span(from.at, axis), [c, d] = span(to.at, axis); assert.ok(c >= a - 1e-9 && d <= b + 1e-9, 'it sticks out no further'); assert.ok(c - a < 2 && b - d < 2, 'and hardly less') }
  const painted = (share, paint) => { let sum = 0; for (let i = 0; i < share.order.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => share.order[i + k]); if (share.colours[a * 4] !== paint) continue; const p = [a, b, c].map(k => share.at.slice(k * 3, k * 3 + 3)), u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((w, k) => w - p[0][k]); sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 } return sum }
  assert.ok(Math.abs(painted(to, 90) / painted(from, 90) - 1) < .25, 'its label is as big as it was')
  assert.ok(painted(to, 180) > 0, 'it still has its eye')
})

const cut = {}
for (const [room, { pieces, ground = [], scale, slight, most }] of Object.entries(rowLooks)) test(`${room}: everything in its rows is in the room's own model`, () => {
  const near = trianglesOf(`src/assets/${room}/${room === 'garage' ? 'garage-shed' : room + '-room'}.glb`).filter(({ name }) => !ground.includes(name))
  cut[room] = pieces.map(([x, y, z, long, deep, high, turn, own = scale, few]) => {
    const cos = Math.cos(turn), sin = Math.sin(turn), low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity]
    const faces = []
    let count = 0
    for (const { name, corners } of near) {
      if (Math.abs(corners[0][0] - x) > 300 || Math.abs(corners[0][1] - y) > 300) continue
      const spots = corners.map(([cx, cy, cz]) => [(cx - x) * cos + (cy - y) * sin, (cy - y) * cos - (cx - x) * sin, cz - z])
      if (spots.some(([a, b, c]) => Math.abs(a) > long / 2 + 2 || Math.abs(b) > deep / 2 + 2 || c < -1 || c > high + 8) || spots.every(([, , c]) => c < .8)) continue
      count++
      faces.push({ name, corners: spots.map(([a, b, c]) => [a * own, c * own, b * own]) })
      for (const corner of spots) corner.forEach((v, a) => { low[a] = Math.min(low[a], v); top[a] = Math.max(top[a], v) })
    }
    const size = top.map((v, a) => (v - low[a]) * own), what = `the thing at ${x}, ${y}`
    assert.ok(count >= 8, `${what} is there`)
    assert.ok(Math.abs(low[2] * own) < 3.5, `${what} stands on its foot`)
    assert.ok(size[2] > 13, `${what} is ${size[2].toFixed(1)} high: a car's driver sees that it cannot be crossed`)
    assert.ok(size[1] < 27.5, `${what} is ${size[1].toFixed(1)} deep, about as deep as its collider`)
    const from = shareOf(faces), [to] = thin([from], few ?? most * (.6 + size[0] / 100), slight)
    for (const [axis, v] of [[0, 'long'], [1, 'high'], [2, 'deep']]) { const [a, b] = span(from.at, axis), [c, d] = span(to.at, axis); assert.ok(c >= a - 1e-6 && d <= b + 1e-6 && d - c > b - a - 3, `${what} is as ${v} when it is lighter to draw: ${(b - a).toFixed(1)}, ${(d - c).toFixed(1)}`) }
    return { long: size[0], deep: size[1], turn, count: to.order.length / 3 }
  })
})

for (const [room, layouts] of Object.entries(roomLayouts)) for (const event of ['task', 'boss']) {
  const layout = layouts[event]?.(1), paving = layout && pave(layout.track, layout.things, room).paving
  if (!paving?.kerbs.length) continue
  test(`${room} ${event}: what stands in a row is where its collider is`, () => {
    const solid = solidRows(layout.track.colliders, paving), rows = paving.kerbs.map(({ a, b }) => ({ face: a, back: b })), stood = standRows(rows, cut[room], middles(paving.lines))
    const long = rows.reduce((sum, { face }) => sum + face.slice(1).reduce((s, to, i) => s + Math.hypot(to[0] - face[i][0], to[1] - face[i][1]), 0), 0)
    assert.ok(stood.reduce((sum, { piece }) => sum + cut[room][piece].long, 0) > long * .7, 'no row has wide gaps')
    const triangles = stood.reduce((sum, { piece }) => sum + cut[room][piece].count, 0)
    assert.ok(triangles <= 40000, `a phone can draw them: ${triangles} triangles`)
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
