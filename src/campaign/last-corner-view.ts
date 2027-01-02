// Draws the bit of the Garden that the last straight starts from (last-corner.ts). It is the Garden's own: the same corners, pictures and light,
// already on the graphics card, of which only a list of the faces near by is made again, turned so that the road runs along the straight. Nothing
// is downloaded for it. Behind Nine is the Garden's fence, with a gate in it that the mower comes in by.
import { Entity, INDEXFORMAT_UINT32, Mesh, MeshInstance, SEMANTIC_POSITION, StandardMaterial, TYPE_FLOAT32 } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import { corner, gate, mownFrom } from './last-corner.ts'
import { straight } from './last-straight.ts'
import { wildGrass } from './wild-grass.ts'

const { half } = straight, { min, max, abs, sin, hypot } = Math
/** units from where Nine is that a race's picture reaches, the long way of a wide screen, and how far the fence goes on. */
const near = 900, fence = 1700
/** What lies flat on the ground, which the mown grass can be laid over. Whatever else is on the way of the straight is only there while the road is seen from above. */
const flat = new Set(['gravel', 'lawn', 'mown', 'path', 'soil'])
/** Boards and hedges, whose faces are as long as they are. */
const long = new Set(['old', 'new', 'wood', 'hedge'])
type Held = ArrayBuffer | ArrayBufferView

/** `field` is the last straight (meadow.ts), all of it. */
export function lastCorner(app: AppBase, metres: number, field: Entity) {
  const root = new Entity('Last corner', app), onward = new Entity('The road on', app), hedge = new Entity('Top of the hedge', app), leaves = [-1, 1].map(() => new Entity('Gate', app))
  const numbers = (held: Held, Kind: typeof Uint16Array | typeof Uint32Array | typeof Float32Array, from = 0) => {
    const [whole, start] = ArrayBuffer.isView(held) ? [held.buffer, held.byteOffset] : [held, 0]
    return new Kind(whole as ArrayBuffer, start + from, Math.floor((held.byteLength - from) / Kind.BYTES_PER_ELEMENT))
  }
  // Where the road turns away is a part by itself, and so is each half of the gate. The rest stays.
  function whose(x: number, y: number, material: string) {
    if (x < gate.x + 30) {
      if (material !== 'old') return abs(y) > fence || x < gate.x - 700 || y > gate.from && y < gate.to ? undefined : material === 'hedge' && y < 0 ? hedge : root
      return abs(y) > fence ? undefined : y < gate.from || y > gate.to ? root : leaves[y < gate.middle ? 0 : 1]
    }
    if (hypot(x, y) > (long.has(material) ? fence : near)) return
    // On the side that a race is seen from the hedge is only a top, in the air.
    if (material === 'hedge' && y < 0) return hedge
    return x < mownFrom || x < mownFrom + (abs(y) > half + (flat.has(material) ? -20 : 20) ? 120 : flat.has(material) ? 50 : 0) && material !== 'chalk' ? root : onward
  }
  for (const { entity: from, meshInstances } of app.root.findComponents('render') as RenderComponent[]) {
    if (!/^room\.@|^Plants|^Tufts|^Final day part/.test(from.name) || from.isDescendantOf(field)) continue
    const size = from.getLocalScale(), at = from.getLocalPosition()
    for (const { mesh: whole, material: look, mask, aabb } of meshInstances) {
      const mesh = whole!, material = look!
      if (material.name === 'water' || hypot(max(0, abs(aabb.center.x / metres - corner.x) - aabb.halfExtents.x / metres), max(0, abs(aabb.center.z / metres - corner.y) - aabb.halfExtents.z / metres)) > fence + 200) continue
      const { vertexBuffer, indexBuffer: [index], primitive: [{ count }] } = mesh, spot = vertexBuffer.format.elements.find(({ name }) => name === SEMANTIC_POSITION) as unknown as { dataType: number; offset: number; stride: number }
      // The models have whole numbers, of which the largest is 1.
      const real = spot.dataType === TYPE_FLOAT32, spots = numbers(vertexBuffer.lock(), real ? Float32Array : Uint16Array, spot.offset), step = spot.stride / spots.BYTES_PER_ELEMENT, by = (real ? 1 : 1 / 65535) / 3
      const order = index && numbers(index.lock(), index.getFormat() === INDEXFORMAT_UINT32 ? Uint32Array : Uint16Array), picked = new Map<Entity, number[]>()
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = order ? [order[i], order[i + 1], order[i + 2]] : [i, i + 1, i + 2], middle = (k: number) => (spots[a * step + k] + spots[b * step + k] + spots[c * step + k]) * by
        const on = whose((middle(2) * size.z + at.z) / metres - corner.y, corner.x - (middle(0) * size.x + at.x) / metres, material.name)
        if (!on) continue
        if (!picked.has(on)) picked.set(on, [])
        picked.get(on)!.push(a, b, c)
      }
      for (const [on, faces] of picked) {
        const part = new Mesh(app.graphicsDevice), node = new Entity(from.name, app)
        part.vertexBuffer = vertexBuffer
        part.setIndices(faces)
        part.update()
        part.aabb = mesh.aabb
        node.addComponent('render', { meshInstances: [new MeshInstance(part, material)], castShadows: false, receiveShadows: true })
        node.render!.meshInstances[0].mask = mask
        node.setLocalPosition(at)
        node.setLocalScale(size)
        on.addChild(node)
      }
    }
  }
  // The bees with their hive, and the ants: as they were when the picture was last the race's.
  const held = (app.root.children as Entity[]).filter(({ name }) => /^(hive|bees\.|ants)/.test(name)).map(of => {
    const copy = new Entity(of.name, app)
    for (const render of of.findComponents('render') as RenderComponent[]) {
      const part = new Entity(of.name, app)
      part.addComponent('render', { meshInstances: render.meshInstances.map(({ mesh, material }) => new MeshInstance(mesh!, material!)), castShadows: true, receiveShadows: true })
      copy.addChild(part)
    }
    ;(of.name === 'hive' ? root : onward).addChild(copy)
    return { of, copy }
  })
  const garden = new Entity('Garden', app)
  garden.setLocalEulerAngles(0, 90, 0)
  garden.setLocalPosition(-corner.y * metres, 0, corner.x * metres)
  for (const part of [root, onward, hedge]) garden.addChild(part)
  field.addChild(garden)
  // Each half hangs on the last plank beside it, and stands open outwards.
  for (const [i, leaf] of leaves.entries()) {
    const hinge = new Entity('Hinge', app), y = i ? gate.to : gate.from, hung = new Entity('Garden', app)
    hinge.setLocalPosition(gate.x * metres, 0, y * metres)
    hung.setLocalEulerAngles(0, 90, 0)
    hung.setLocalPosition((-corner.y - gate.x) * metres, 0, (corner.x - y) * metres)
    hung.addChild(leaf)
    hinge.addChild(hung)
    hinge.setLocalEulerAngles(0, i ? -104 : 104, 0)
    field.addChild(hinge)
  }

  // ---------------------------------------------------------------- the end of the gravel, and what is outside the gate
  let seed = 23
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, { growth, heap, greens } = wildGrass(app, metres, random)
  const all = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? []), theirs = (name: string) => all.find(({ material }) => material?.name === name)?.material as StandardMaterial | undefined
  const leafy = (app.root.findByName('Tufts') as Entity | null)?.render?.meshInstances[0].material
  const ground = (name: string, tile: number, rows: [x: number, y: number, tint: number[]][][], up: number) => {
    const look = new StandardMaterial(), mesh = new Mesh(app.graphicsDevice), spots = rows.flat(), wide = rows[0].length, order: number[] = []
    Object.assign(look, { diffuseVertexColor: true, useSkybox: false, gloss: .2, diffuseMap: theirs(name)?.diffuseMap ?? null })
    look.specular.set(.03, .03, .03)
    look.update()
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < wide; k++) { const a = i * wide + k; order.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide) }
    mesh.setPositions(spots.flatMap(([x, y]) => [x * metres, up * metres, y * metres]))
    mesh.setNormals(spots.flatMap(() => [0, 1, 0]))
    mesh.setUvs(0, spots.flatMap(([x, y]) => [x / tile, y / tile]))
    mesh.setColors(spots.flatMap(([, , tint]) => [...tint, 1]))
    mesh.setIndices(order)
    mesh.update()
    const node = new Entity('Ground', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, look)], castShadows: false, receiveShadows: true })
    field.addChild(node)
    return node
  }
  // What is mown runs out on the gravel unevenly, as at the other end of the lawn a year later (finish-view.ts).
  const ends = (y: number) => mownFrom + 9 * sin(y * .06 + 1) + 6 * sin(y * .17), across = Array.from({ length: 25 }, (_, k) => (k / 12 - 1) * (half + 16))
  const green = (y: number) => [.92, 1, .74].map(v => v * (1 - .38 * max(0, abs(y) / (half + 16) - .72) / .28))
  const verge = ground('mown', 215, [across.map(y => [ends(y), y, green(y)]), across.map(y => [mownFrom + 130, y, green(y)])], 1.2)
  ground('lawn', 300, [[[-2600, -2600, [.4, .4, .4]], [-2600, 2600, [.4, .4, .4]]], [[gate.x + 20, -2600, [.4, .4, .4]], [gate.x + 20, 2600, [.4, .4, .4]]]], -1)
  ground('lawn', 300, [[[gate.x, -2600, [.3, .3, .3]], [gate.x, -470, [.3, .3, .3]]], [[900, -2600, [.3, .3, .3]], [900, -470, [.3, .3, .3]]]], -1)
  const plant = (of: ReturnType<typeof growth>) => { const node = new Entity('Plants', app); node.addComponent('render', { meshInstances: [new MeshInstance(of.mesh(), leafy!)], castShadows: false }); field.addChild(node); return node }
  const fringe = growth(), outside = growth(), leaf = heap(outside)
  for (let i = 0; i < 900; i++) { const y = (random() * 2 - 1) * (half + 14), loose = i % 9 === 0; fringe.blade(ends(y) + (loose ? -20 * random() ** 2 : 14 * random() ** 2 - 3), y, 5 + 9 * random(), 2 + 1.3 * random(), greens[Math.floor(random() * greens.length)], .6 + .3 * random(), undefined, 2) }
  for (let y = -900; y < 950; y += 170) leaf(-2250 + 120 * random(), y + 60 * random(), 190 + 80 * random(), 420 + 260 * random(), .5)
  for (let x = -2100; x < 900; x += 150) leaf(x + 50 * random(), -1000 - 60 * random(), 180 + 60 * random(), 330 + 160 * random(), .3)
  for (let i = 0; i < 700; i++) { const side = i % 2 ? 1 : -1; outside.blade(gate.x - 40 - 1300 * random(), gate.middle + side * (215 + 420 * random()), 26 + 60 * random(), 5 + 6 * random(), greens[Math.floor(random() * greens.length)], .8, undefined, 2) }
  const edge = leafy ? plant(fringe) : verge
  if (leafy) plant(outside)

  // The straight itself: all of it but the sky and what moves about, which has four corners or a part to itself.
  const strip = [verge, edge, ...(field.children as Entity[]).filter(({ name, render }) => name === 'Final day' || name === 'Last straight part' && render!.meshInstances[0].mesh!.vertexBuffer.numVertices > 4)]
  return {
    /** Away with what is only right from above, while it is out of the picture. */
    low() { hedge.enabled = false },
    /** Whether the road is seen to go on round its bend, as in the race, or the straight to begin there. It is changed while neither is in the picture. */
    roadOn(on: boolean) {
      onward.enabled = hedge.enabled = on
      for (const part of strip) part.enabled = !on
      if (on) for (const { of, copy } of held) { copy.setLocalPosition(of.getLocalPosition()); copy.setLocalRotation(of.getLocalRotation()); copy.setLocalScale(of.getLocalScale()) }
    },
  }
}
