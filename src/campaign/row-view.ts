// Draws the rows along a road of an event's own (rows.ts): cuts each thing out of the room's model as it is on the screen already, and makes
// copies of it, all of those near each other in one mesh for each of their materials.
import { BLEND_NONE, Color, Entity, Mat4, Mesh, MeshInstance, SEMANTIC_COLOR, SEMANTIC_NORMAL, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import { rowLooks, standRows } from './rows.ts'
import type { RowLook } from './rows.ts'

/** One material's share of a thing: its corners from the middle of its foot, in metres, and its triangles. */
type Share = { at: number[]; normals: number[]; uvs: number[]; colours: number[]; order: number[] }
type Cut = { long: number; deep: number; turn: number; shares: Map<string, Share> }
const plain = 'plain'
/** About the colour of each picture that is left off, 0 to 1 and out of 255. */
const pictured: Record<string, number | readonly [number, number, number]> = {
  plastic: .8, felt: .93, card: .89, cloth: .72, terry: .78, raft: .73, painted: .93, pages: .85, paintwork: .93, canvas: .95, food: .86, crumb: .86, steel: .57, teak: [157, 131, 101], timber: [198, 165, 125],
  'Paint tin white': [209, 206, 195], 'Paint tin orange': [206, 109, 33], 'Black plastic': [41, 41, 41], 'Barbell steel': .8, 'Rubber wedge orange': .74, 'Printed label': [139, 124, 101], 'Parcel tape': .8, 'Jerry can red': [157, 28, 24], 'Brushed steel': .57,
}

function cutOut(app: AppBase, metres: number, { pieces, pictures, scale, model = 'room.', ground = [] }: RowLook) {
  const skins = new Map<string, StandardMaterial>(), spot = new Vec3(), flat = new Mat4()
  const boxes = pieces.map(([x, y, z, long, deep, high, turn, own = scale]) => ({ x, y, z, scale: own, cos: Math.cos(turn), sin: Math.sin(turn), long: long / 2 + 2, deep: deep / 2 + 2, high: high + 8, reach: Math.hypot(long, deep) / 2 + 3, shares: new Map<string, Share>(), turn }))
  for (const render of app.root.findComponents('render') as RenderComponent[]) {
    if (!render.entity.name.startsWith(model)) continue
    for (const { mesh, node, material: from } of render.meshInstances ?? []) {
      const material = from as StandardMaterial
      if (!mesh || !material || ground.includes(material.name)) continue
      const at: number[] = [], order: number[] = []
      mesh.getPositions(at); mesh.getIndices(order)
      // The file keeps numbers whole: 65535 is as far as a position goes, and a colour may be out of 255 or of 65535.
      const top = (semantic: string) => { const e = mesh.vertexBuffer.format.elements.find(e => e.name === semantic); return e?.normalize ? 2 ** (8 * e.size / e.numComponents) - 1 : 1 }
      const k = 1 / top(SEMANTIC_POSITION), where = node.getWorldTransform()
      // Each corner in game units, x and y on the plan and z up.
      const units = new Float32Array(at.length)
      for (let i = 0; i < at.length; i += 3) { where.transformPoint(spot.set(at[i] * k, at[i + 1] * k, at[i + 2] * k), spot); units[i] = spot.x / metres; units[i + 1] = spot.z / metres; units[i + 2] = spot.y / metres }
      let own: { normals: number[]; uvs: number[]; colours: number[]; wide: number; paint: number; tint: number[] } | undefined, key = ''
      const taken = boxes.map(() => new Map<number, number>())
      for (let t = 0; t < order.length; t += 3) {
        const x = units[order[t] * 3], y = units[order[t] * 3 + 1]
        boxes.forEach((box, b) => {
          if (Math.abs(x - box.x) > box.reach || Math.abs(y - box.y) > box.reach) return
          let up = -Infinity
          for (let c = 0; c < 3; c++) {
            const i = order[t + c] * 3, dx = units[i] - box.x, dy = units[i + 1] - box.y, dz = units[i + 2] - box.z
            if (Math.abs(dx * box.cos + dy * box.sin) > box.long || Math.abs(dy * box.cos - dx * box.sin) > box.deep || dz < -1 || dz > box.high) return
            up = Math.max(up, dz)
          }
          // What lies on the floor there, and not on it.
          if (up < .8) return
          if (!own) {
            const normals: number[] = [], uvs: number[] = [], colours: number[] = []
            mesh.getNormals(normals); mesh.getUvs(0, uvs); mesh.getColors(colours)
            const name = material.name.replace(' (overhead)', '')
            key = material.diffuseMap && pictures.includes(name) ? name : plain
            if (!skins.has(key)) skins.set(key, loose(material, key !== plain))
            own = { normals, uvs, colours, wide: colours.length / (at.length / 3), paint: 255 / top(SEMANTIC_COLOR), tint: [1, 1, 1] }
            // What is drawn in its colour alone has the picture's and the material's in it as well.
            if (key === plain) { const all = material.diffuseMap ? pictured[name] ?? .9 : 1, { r, g, b } = material.diffuse; own.tint = [r, g, b].map((v, i) => v * (typeof all === 'number' ? all : all[i] / 255)) }
            flat.copy(where).invert().transpose()
          }
          const share = box.shares.get(key) ?? box.shares.set(key, { at: [], normals: [], uvs: [], colours: [], order: [] }).get(key)!
          for (let c = 0; c < 3; c++) {
            const i = order[t + c], dx = units[i * 3] - box.x, dy = units[i * 3 + 1] - box.y
            let made = taken[b].get(i)
            if (made === undefined) {
              taken[b].set(i, made = share.at.length / 3)
              flat.transformVector(spot.set(own.normals[i * 3], own.normals[i * 3 + 1], own.normals[i * 3 + 2]), spot).normalize()
              share.at.push((dx * box.cos + dy * box.sin) * metres * box.scale, (units[i * 3 + 2] - box.z) * metres * box.scale, (dy * box.cos - dx * box.sin) * metres * box.scale)
              share.normals.push(spot.x * box.cos + spot.z * box.sin, spot.y, spot.z * box.cos - spot.x * box.sin)
              share.uvs.push((own.uvs[i * 2] ?? 0) / top(SEMANTIC_TEXCOORD0), (own.uvs[i * 2 + 1] ?? 0) / top(SEMANTIC_TEXCOORD0))
              for (let n = 0; n < 3; n++) share.colours.push(Math.round((own.wide ? own.colours[i * own.wide + n] * own.paint : 255) * own.tint[n]))
              share.colours.push(255)
            }
            share.order.push(made)
          }
        })
      }
    }
  }
  const cuts = boxes.filter(({ shares }) => shares.size).map(({ shares, turn }): Cut => {
    // The box it stands in is as big as the thing, and that is in the middle of it.
    const low = [Infinity, Infinity], high = [-Infinity, -Infinity]
    for (const { at } of shares.values()) for (let i = 0; i < at.length; i += 3) for (const a of [0, 1]) { low[a] = Math.min(low[a], at[i + a * 2]); high[a] = Math.max(high[a], at[i + a * 2]) }
    for (const { at } of shares.values()) for (let i = 0; i < at.length; i += 3) for (const a of [0, 1]) at[i + a * 2] -= (low[a] + high[a]) / 2
    return { long: (high[0] - low[0]) / metres, deep: (high[1] - low[1]) / metres, turn, shares }
  })
  return { cuts, skins }
}
/** A material of the room's for what was not there when its light was baked: lit by the sun and the sky as whatever moves is. */
function loose(from: StandardMaterial, picture: boolean) {
  const material = new StandardMaterial()
  if (picture) Object.assign(material, { diffuseMap: from.diffuseMap, diffuseMapTiling: from.diffuseMapTiling, diffuseMapOffset: from.diffuseMapOffset, diffuseMapRotation: from.diffuseMapRotation })
  Object.assign(material, { diffuse: picture ? from.diffuse.clone() : new Color(1, 1, 1), diffuseVertexColor: true, vertexColorGamma: true, useMetalness: true, metalness: 0, gloss: picture ? .2 : .55, blendType: BLEND_NONE })
  material.update()
  return material
}

const cell = 700
/** The rows of a road, hung from `node`. `lines` are its edges that a car may cross: nothing sticks out over those. */
export function rowView(app: AppBase, metres: number, room: string) {
  let cut: ReturnType<typeof cutOut> | undefined
  return (node: Entity, rows: Parameters<typeof standRows>[0], lines: Parameters<typeof standRows>[2]) => {
    if (!rows.length || !rowLooks[room]) return
    const { cuts, skins } = cut ??= cutOut(app, metres, rowLooks[room]), into = new Map<string, Share & { skin: StandardMaterial }>()
    if (!cuts.length) return
    for (const { piece, x, y, z, heading, scale } of standRows(rows, cuts, lines)) {
      const cos = Math.cos(heading), sin = Math.sin(heading)
      for (const [key, { at, normals, uvs, colours, order }] of cuts[piece].shares) {
        const name = key + '/' + Math.floor(x / cell) + '/' + Math.floor(y / cell), made = into.get(name) ?? into.set(name, { at: [], normals: [], uvs: [], colours: [], order: [], skin: skins.get(key)! }).get(name)!, first = made.at.length / 3
        for (let i = 0; i < at.length; i += 3) {
          made.at.push(x * metres + (at[i] * cos - at[i + 2] * sin) * scale, z * metres + at[i + 1] * scale, y * metres + (at[i] * sin + at[i + 2] * cos) * scale)
          made.normals.push(normals[i] * cos - normals[i + 2] * sin, normals[i + 1], normals[i] * sin + normals[i + 2] * cos)
        }
        for (const v of uvs) made.uvs.push(v)
        for (const v of colours) made.colours.push(v)
        for (const i of order) made.order.push(first + i)
      }
    }
    for (const { at, normals, uvs, colours, order, skin } of into.values()) {
      const mesh = new Mesh(app.graphicsDevice), part = new Entity('Row', app)
      mesh.setPositions(at)
      mesh.setNormals(normals)
      if (skin.diffuseMap) mesh.setUvs(0, uvs)
      mesh.setColors32(colours)
      mesh.setIndices(order)
      mesh.update()
      part.addComponent('render', { meshInstances: [new MeshInstance(mesh, skin)], castShadows: true, receiveShadows: true })
      node.addChild(part)
    }
  }
}
