// Draws the scenes that follow the Games Room's and the Garage's bosses (won-scene.ts). Nothing is fetched for them: they are made of what those
// rooms have already, and of a few plain shapes and small pictures drawn here. All of it is made while the loading screen is up (warm.ts).
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, BUFFER_STATIC, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, INDEXFORMAT_UINT16, INDEXFORMAT_UINT32, IndexBuffer, Mesh, MeshInstance, Mat4, PIXELFORMAT_SRGBA8, Quat, SEMANTIC_POSITION, StandardMaterial, Texture, Vec3 } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import type { Shot } from '../track-camera.ts'
import type { Spot, Thing } from './rules.ts'
import { blackBall, dying, fizz, garageShot, gamesShot, mowerPlace, remote, set, wayOut } from './won-scene.ts'
import type { WonRoom } from './won-scene.ts'

const { cos, sin, max, min, PI } = Math
const clamp = (v: number) => max(0, min(1, v))
type Scene = {
  /** Everything as it is before the scene. */
  reset(): void
  /** All that it ever shows, for the picture that is drawn behind the loading screen. */
  all(): void
  /** `last` is where the last ball went down, or where the vacuum is, and `start` how the room was seen just then. Gives back how the television is to be seen, in the Games Room. */
  draw(t: number, upright: boolean, last: Spot, start: Shot): { from: Shot; near: number } | undefined
  /** Plain things of it, drawn with the event's own (thing-view.ts). */
  things(t: number): Thing[]
}

/** How the room is being seen now. */
export function seenNow(app: AppBase, metres: number): Shot {
  const { entity, fov } = (app.root.findComponent('camera') as unknown as { entity: Entity; fov: number }), at = entity.getPosition(), way = entity.forward, far = 1200
  return { eye: [at.x / metres, at.z / metres, at.y / metres], look: [at.x / metres + way.x * far, at.z / metres + way.z * far, at.y / metres + way.y * far], fov }
}

function gamesScene(app: AppBase, metres: number): Scene {
  // The table's own black, once more: the renderer has put that one away.
  const black = (app.root.findByName('Ball 8') as Entity).clone() as Entity, turn = new Quat(), axle = new Vec3(), facing = new Quat(), up = new Vec3(0, 1, 0), aim = new Mat4()
  black.name = 'The last ball'
  // Down on the floor, under the table's edge, hardly any light reaches it: there it would be a dark hole with no number on it.
  for (const render of black.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances) {
    const lit = (instance.material as StandardMaterial).clone()
    lit.emissiveMap = lit.diffuseMap
    lit.emissive = new Color(.45, .45, .45)
    lit.update()
    instance.material = lit
  }
  black.enabled = false
  app.root.addChild(black)
  return {
    reset() { black.enabled = false },
    all() { /* drawOnce (warm.ts) switches it on. */ },
    draw(t, upright, last, start) {
      const at = blackBall(t, last), seen = gamesShot(t, upright, start), way = Math.atan2(remote.y - last.y, remote.x - last.x)
      // It spins end over end, with its number to the camera as it comes down on the remote: a black ball alone is only a dark disc there.
      const then = blackBall(set.lands, last), [ex, ey, ez] = gamesShot(set.lands, upright, start).from.eye
      facing.setFromMat4(aim.setLookAt(Vec3.ZERO, axle.set(ex - then.x, ez - then.z, ey - then.y), up))
      black.enabled = true
      black.setPosition(at.x * metres, at.z * metres, at.y * metres)
      black.children[0]!.setLocalRotation(turn.setFromAxisAngle(axle.set(sin(way), 0, -cos(way)), 157 * (min(t, 2.5) - set.lands)).mul(facing))
      return seen
    },
    things: t => [{ kind: t >= set.on ? 'remoteOn' : 'remote', ...remote }],
  }
}

/** The mower's own finishes, and the boxes that the rest of it and the planks up to it stand in: x, y and up, in units. */
const mowerOnly = /^(Mower |Caked grass|Grass catcher)/, stays = /^(Concrete floor|Dry leaf|Wood shaving|Sawdust|Oil stain|Grit|Masking tape|Shed wall)/
const mowerBoxes = [[-135, 255, 1105, 1455, .6, 330], [180, 530, 1140, 1420, .6, 330], [225, 480, 832, 1078, .6, 260], [-775, -80, 1190, 1372, -20, 250]]

function garageScene(app: AppBase, metres: number): Scene {
  const device = app.graphicsDevice, root = new Entity('After the vacuum', app), camera = (app.root.findComponent('camera') as unknown as { entity: Entity; fov: number })
  app.root.addChild(root)
  // ---- the shed without the mower: what is only the mower's is not drawn, and what shares a finish with other things is drawn without its triangles.
  const gone: MeshInstance[] = [], instead: MeshInstance[] = [], open: MeshInstance[] = [], spot = new Vec3()
  const inBox = (x: number, y: number, z: number) => mowerBoxes.some(([x0, x1, y0, y1, z0, z1]) => x > x0 && x < x1 && y > y0 && y < y1 && z > z0 && z < z1)
  const shed = (app.root.findComponents('render') as RenderComponent[]).filter(render => render.entity.name === 'GarageStatic')
  for (const render of shed) {
    for (const instance of render.meshInstances ?? []) {
      const { mesh, material, node } = instance, { name } = material!
      if (name === 'Garage door' || name === 'Daylight under the door') open.push(instance)
      if (mowerOnly.test(name)) { gone.push(instance); continue }
      const box = instance.aabb, low = box.getMin(), high = box.getMax()
      if (stays.test(name) || name.includes('(overhead)') || !mowerBoxes.some(([x0, x1, y0, y1]) => low.x < x1 * metres && high.x > x0 * metres && low.z < y1 * metres && high.z > y0 * metres)) continue
      const at: number[] = [], order: number[] = [], where = node.getWorldTransform(), whole = mesh!.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      mesh!.getPositions(at); mesh!.getIndices(order)
      const inside = new Uint8Array(at.length / 3)
      for (let i = 0; i < inside.length; i++) { const p = where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)); inside[i] = Number(inBox(p.x / metres, p.z / metres, p.y / metres)) }
      const left: number[] = []
      for (let k = 0; k < order.length; k += 3) if (!(inside[order[k]] && inside[order[k + 1]] && inside[order[k + 2]])) left.push(order[k], order[k + 1], order[k + 2])
      if (left.length === order.length) continue
      gone.push(instance)
      if (!left.length) continue
      // The same corners, with only the triangles that stay.
      const rest = new Mesh(device), big = mesh!.vertexBuffer.numVertices > 65535
      rest.vertexBuffer = mesh!.vertexBuffer
      rest.indexBuffer = [new IndexBuffer(device, big ? INDEXFORMAT_UINT32 : INDEXFORMAT_UINT16, left.length, BUFFER_STATIC, (big ? new Uint32Array(left) : new Uint16Array(left)).buffer)]
      rest.primitive = [{ type: mesh!.primitive[0].type, base: 0, baseVertex: 0, count: left.length, indexed: true }]
      rest.aabb = mesh!.aabb
      const other = new MeshInstance(rest, material!, node)
      other.mask = instance.mask
      other.castShadows = false
      other.visible = false
      instead.push(other)
    }
  }
  const without = new Entity('Shed without the mower', app)
  without.addComponent('render', { meshInstances: instead, castShadows: false })
  app.root.addChild(without)
  const blade = app.root.findByName('Mower.blade.spin') as Entity | null, blades = ((blade?.findComponents('render') ?? []) as RenderComponent[]).flatMap(render => render.meshInstances ?? [])
  const mowed = (here: boolean) => { for (const one of [...gone, ...blades, ...open]) one.visible = here; for (const one of instead) one.visible = !here }

  // ---- what is painted here
  const painted = (wide: number, high: number, paint: (pen: CanvasRenderingContext2D) => void, repeats = false) => {
    const paper = document.createElement('canvas')
    paper.width = wide; paper.height = high
    paint(paper.getContext('2d')!)
    const edge = repeats ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE
    const texture = new Texture(device, { name: 'After the vacuum', width: wide, height: high, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: edge, addressV: edge })
    texture.setSource(paper)
    return texture
  }
  /** Nothing in the shed lights these: they are as bright as they are painted. */
  const plain = (map: Texture, seeThrough: boolean) => {
    const material = new StandardMaterial()
    Object.assign(material, { useLighting: false, useSkybox: false, diffuse: new Color(0, 0, 0), emissive: new Color(1, 1, 1), emissiveMap: map, cull: CULLFACE_NONE })
    if (seeThrough) Object.assign(material, { opacityMap: map, opacityMapChannel: 'a', blendType: BLEND_NORMAL, depthWrite: false })
    material.update()
    return material
  }
  const sheet = (material: StandardMaterial, corners: [number, number, number][], uvs: number[], indices: number[], order = 0) => {
    const mesh = new Mesh(device), node = new Entity('After the vacuum', app)
    mesh.setPositions(corners.flatMap(([x, y, z]) => [x * metres, z * metres, y * metres]))
    mesh.setNormals(corners.flatMap(() => [0, 1, 0]))
    mesh.setUvs(0, uvs)
    mesh.setIndices(indices)
    mesh.update()
    const instance = new MeshInstance(mesh, material)
    if (order) instance.drawBucket = order
    node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
    root.addChild(node)
    return node
  }
  const flat = (material: StandardMaterial, x: number, y: number, long: number, wide: number, z: number, order: number) =>
    sheet(material, [[x - long / 2, y - wide / 2, z], [x + long / 2, y - wide / 2, z], [x + long / 2, y + wide / 2, z], [x - long / 2, y + wide / 2, z]], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3], order)
  const chance = (i: number) => { const x = sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
  // Where it lay: the floor is clean in the shape of it, in a rim of dust and clippings, with oil where the engine was.
  const stain = painted(512, 512, pen => {
    const shape = (grow: number) => { pen.beginPath(); pen.roundRect(118 - grow, 128 - grow, 276 + 2 * grow, 256 + 2 * grow, 58 + grow) }
    for (let i = 14; i > 0; i--) { pen.fillStyle = 'rgba(150,138,112,.06)'; shape(2 + i * 4); pen.fill() }
    for (let i = 8; i > 0; i--) { pen.fillStyle = `rgba(138,131,119,${.34})`; shape(-9 + i * 1.6); pen.fill() }
    // Bare concrete: specks and scuffs.
    pen.save(); shape(-4); pen.clip()
    for (let i = 0; i < 2600; i++) { pen.fillStyle = i % 2 ? 'rgba(60,56,50,.16)' : 'rgba(226,218,200,.15)'; const r = 1 + 3 * chance(i + .9); pen.fillRect(110 + 290 * chance(i), 120 + 272 * chance(i + .5), r, r) }
    for (let i = 0; i < 9; i++) { pen.strokeStyle = 'rgba(70,64,56,.28)'; pen.lineWidth = 1.5 + 2 * chance(i); pen.beginPath(); const x = 140 + 220 * chance(i + 7), y = 150 + 200 * chance(i + 9); pen.moveTo(x, y); pen.lineTo(x + 70 * (chance(i + 3) - .5), y + 60 * (chance(i + 4) - .5)); pen.stroke() }
    pen.restore()
    // The edge of it, in dust that was swept up against the mower.
    pen.lineWidth = 3
    for (let i = 0; i < 420; i++) { const a = i / 420 * 6.283, c = cos(a), d = sin(a), k = (Math.abs(c) ** 5 + Math.abs(d) ** 5) ** -.2, off = 5 * (chance(i) - .5); pen.fillStyle = `rgba(206,194,166,${.15 + .4 * chance(i + .3)})`; pen.beginPath(); pen.arc(256 + (141 + off) * c * k, 256 + (131 + off) * d * k, 1 + 2.6 * chance(i + .6), 0, 7); pen.fill() }
    // Oil, soaked in at the edges.
    const oil = (x: number, y: number, r: number) => { const soak = pen.createRadialGradient(x, y, r * .55, x, y, r); soak.addColorStop(0, 'rgba(13,12,15,.96)'); soak.addColorStop(.72, 'rgba(18,16,18,.9)'); soak.addColorStop(.86, 'rgba(38,33,30,.5)'); soak.addColorStop(1, 'rgba(60,52,44,0)'); pen.fillStyle = soak; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill() }
    for (let i = 0; i < 15; i++) oil(276 + 40 * cos(i * 2.4) * chance(i + 2), 262 + 34 * sin(i * 2.4) * chance(i + 5), 20 + 20 * chance(i))
    for (const [x, y, r] of [[196, 300, 15], [344, 226, 11], [214, 214, 8], [318, 340, 13]]) oil(x, y, r)
    pen.strokeStyle = 'rgba(150,165,215,.4)'; pen.lineWidth = 5; pen.lineCap = 'round'; pen.beginPath(); pen.arc(270, 260, 44, 3.5, 4.7); pen.stroke()
    for (let i = 0; i < 240; i++) { const a = chance(i) * 6.283, c = cos(a), d = sin(a), k = (Math.abs(c) ** 5 + Math.abs(d) ** 5) ** -.2, far = 1.03 + .3 * chance(i + .4) ** 2; pen.fillStyle = i % 3 ? '#4f7434' : '#8b7c43'; pen.save(); pen.translate(256 + 140 * c * k * far, 256 + 130 * d * k * far); pen.rotate(chance(i + .7) * 6.283); pen.fillRect(-4, -1, 5 + 6 * chance(i + .2), 2); pen.restore() }
  })
  flat(plain(stain, true), mowerPlace.x + 6, mowerPlace.y, 590, 560, 1.4, 120)
  // The gold car's tyres, two lines of tread from there to the door.
  const tread = painted(64, 64, pen => { pen.clearRect(0, 0, 64, 64); pen.fillStyle = 'rgba(224,163,38,.5)'; pen.fillRect(4, 0, 56, 64); pen.fillStyle = '#ffc63d'; for (const y of [3, 35]) { pen.beginPath(); pen.moveTo(4, y + 15); pen.lineTo(32, y); pen.lineTo(60, y + 15); pen.lineTo(60, y + 26); pen.lineTo(32, y + 11); pen.lineTo(4, y + 26); pen.fill() } }, true)
  const way: [number, number][] = []
  for (let i = 0; i < wayOut.length - 1; i++) for (let k = 0; k < 14; k++) { const [a, b, c, d] = [-1, 0, 1, 2].map(j => wayOut[max(0, min(wayOut.length - 1, i + j))]), t = k / 14; way.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)) as [number, number]) }
  const spots: [number, number, number][] = [], uvs: number[] = [], order: number[] = []
  for (const side of [-1, 1]) {
    let far = 0
    const first = spots.length
    way.forEach(([x, y], i) => {
      const [fx, fy] = way[max(0, i - 1)], [tx, ty] = way[min(way.length - 1, i + 1)], long = Math.hypot(tx - fx, ty - fy) || 1, nx = -(ty - fy) / long, ny = (tx - fx) / long
      if (i) far += Math.hypot(x - way[i - 1][0], y - way[i - 1][1])
      for (const edge of [-1, 1]) { const off = side * 29 + edge * 15; spots.push([x + nx * off, y + ny * off, 2.6]); uvs.push((edge + 1) / 2, far / 30) }
      if (i) { const k = first + i * 2; order.push(k - 2, k - 1, k, k - 1, k + 1, k) }
    })
  }
  sheet(plain(tread, true), spots, uvs, order, 118)
  // The door is up. Outside is the afternoon, and the long grass.
  const outside = painted(1024, 512, pen => {
    const sky = pen.createLinearGradient(0, 0, 0, 300)
    sky.addColorStop(0, '#9fd0ea'); sky.addColorStop(1, '#fff1cf')
    pen.fillStyle = sky; pen.fillRect(0, 0, 1024, 512)
    for (const [foot, tall, colour, n] of [[330, 130, '#8fae58', 150], [380, 150, '#6c9a3f', 130], [430, 165, '#4d8133', 110]] as const) {
      pen.fillStyle = colour; pen.fillRect(0, foot, 1024, 512 - foot)
      for (let i = 0; i < n; i++) { const x = chance(i + foot) * 1024, up = tall * (.55 + .45 * chance(i * 1.7 + foot)), lean = 46 * (chance(i * 2.3 + foot) - .5), w = 4 + 5 * chance(i); pen.beginPath(); pen.moveTo(x - w, foot + 8); pen.quadraticCurveTo(x + lean * .2, foot - up * .6, x + lean, foot - up); pen.quadraticCurveTo(x + lean * .3 + w, foot - up * .5, x + w, foot + 8); pen.fill() }
    }
    pen.fillStyle = '#7cb556'; pen.fillRect(0, 462, 1024, 50)
  })
  const door = { x: -2290, y0: -920, y1: 1470, far: -3050, wide: 2900, high: 1560 }
  const day = plain(outside, false)
  day.emissiveIntensity = 1.5
  day.update()
  sheet(day, [[door.far, 275 + door.wide, -90], [door.far, 275 - door.wide, -90], [door.far, 275 - door.wide, door.high], [door.far, 275 + door.wide, door.high]], [0, 1, 1, 1, 1, 0, 0, 0], [0, 1, 2, 0, 2, 3])
  const lawn = painted(64, 64, pen => { pen.fillStyle = '#7cb556'; pen.fillRect(0, 0, 64, 64); for (let i = 0; i < 180; i++) { pen.fillStyle = i % 2 ? '#8cc463' : '#69a247'; pen.fillRect(chance(i) * 64, chance(i + .5) * 64, 2, 5) } }, true)
  sheet(plain(lawn, false), [[door.far, 275 - door.wide, 1], [door.x - 26, 275 - door.wide, 1], [door.x - 26, 275 + door.wide, 1], [door.far, 275 + door.wide, 1]], [0, 0, 6, 0, 6, 46, 0, 46], [0, 1, 2, 0, 2, 3])
  // And the light of it on the floor.
  const glow = painted(128, 64, pen => { const fall = pen.createLinearGradient(0, 0, 128, 0); fall.addColorStop(0, 'rgba(255,232,178,.62)'); fall.addColorStop(.35, 'rgba(255,226,166,.3)'); fall.addColorStop(1, 'rgba(255,226,166,0)'); pen.fillStyle = fall; pen.fillRect(0, 0, 128, 64) })
  sheet(plain(glow, true), [[door.x + 20, door.y0, 1.2], [door.x + 1500, door.y0 + 330, 1.2], [door.x + 1500, door.y1 + 60, 1.2], [door.x + 20, door.y1, 1.2]], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3], 121)

  // ---- dust: soft puffs that always face the camera
  const soft = painted(64, 64, pen => { const puff = pen.createRadialGradient(32, 32, 2, 32, 32, 31); puff.addColorStop(0, 'rgba(206,198,184,.9)'); puff.addColorStop(.5, 'rgba(196,188,174,.45)'); puff.addColorStop(1, 'rgba(196,188,174,0)'); pen.fillStyle = puff; pen.fillRect(0, 0, 64, 64) })
  const puffs = new Entity('Dust', app), dust = plain(soft, true), square = new Mesh(device)
  app.root.addChild(puffs)
  square.setPositions([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]); square.setNormals([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]); square.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0]); square.setIndices([0, 1, 2, 0, 2, 3]); square.update()
  const clouds = Array.from({ length: 22 }, (_, i) => {
    const node = new Entity('Puff', app), instance = new MeshInstance(square, dust)
    node.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false })
    puffs.addChild(node)
    return { node, instance, a: i * 2.399, late: .9 * chance(i + .1), far: .35 + .65 * chance(i + .3), size: 60 + 80 * chance(i + .6) }
  })
  function puff(t: number, last: Spot) {
    for (const { node, instance, a, late, far, size } of clouds) {
      // A wisp or two as it chokes, the cloud when it gives up, and that settling.
      const since = t - fizz.dies + .12 - late * .35 + (late > .8 ? .6 : 0), age = since / 1.5
      node.enabled = since > 0 && age < 1
      if (!node.enabled) continue
      const out = 150 * far * (1 - (1 - clamp(age)) ** 3), big = size * (.5 + 1.1 * (1 - (1 - age) ** 2))
      node.setPosition((last.x + cos(a) * out) * metres, (last.z + 26 + 95 * age * (1.1 - age) * (.4 + far)) * metres, (last.y + sin(a) * out) * metres)
      node.setLocalScale(big * metres, big * metres, big * metres)
      node.setRotation(camera.entity.getRotation())
      instance.setParameter('material_opacity', min(1, since * 9) * (1 - age) ** 1.3 * .85)
    }
  }

  // ---- the renderer's own camera only follows the car
  let shot: Shot | undefined
  const usual = camera.entity.lookAt.bind(camera.entity), to = new Vec3()
  camera.entity.lookAt = ((...args: Parameters<typeof usual>) => {
    if (!shot) return usual(...args)
    const [[ex, ey, ez], [lx, ly, lz]] = [shot.eye, shot.look]
    camera.fov = shot.fov
    camera.entity.setPosition(ex * metres, ez * metres, ey * metres)
    usual(to.set(lx * metres, lz * metres, ly * metres))
  }) as typeof camera.entity.lookAt
  const reset = () => { shot = undefined; root.enabled = puffs.enabled = false; for (const { node } of clouds) node.enabled = false; mowed(true) }
  reset()
  return {
    reset,
    all() { for (const one of instead) one.visible = true },
    draw(t, upright, last, start) {
      shot = garageShot(t, upright, start, last)
      const there = t >= fizz.cut
      if (root.enabled !== there) { root.enabled = there; mowed(!there) }
      puffs.enabled = !there
      if (!there) puff(t, last)
      return undefined
    },
    things: () => [],
  }
}

/** For the two rooms that have one (won-scene.ts). Made with the room, before the first drive. */
export const wonView = (app: AppBase, metres: number, room: WonRoom) => room === 'games' ? gamesScene(app, metres) : garageScene(app, metres)
export { dying }
