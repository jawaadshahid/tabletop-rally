// Draws the Nursery preview with plain coloured shapes: no textures and no baked light, so the layout can change
// freely. The camera is the shared one (desk-drop-camera.ts); the cars are the Garage Shed's.
import {
  BUFFER_DYNAMIC, VertexBuffer, VertexFormat,
  Application, Asset, BLEND_NORMAL, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, GAMMA_SRGB, Mesh, MeshInstance,
  PIXELFORMAT_RGBA8, Quat, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import { ballPit, ballStep } from './balls.ts'
import { horseAt, jackAt, mobileAt, monitorAt, trainAt } from './hazards.ts'
import envUrl from '../assets/garage/garage-car-env.webp?url&no-inline'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { cameraPitch } from '../isometric.ts'
import { nursery } from './nursery-course.ts'
import type { nurserySession, NurseryShape } from './nursery-course.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
type Session = ReturnType<typeof nurserySession>
type Box = Extract<NurseryShape, { k: 'box' | 'can' }>
const { track, shapes, hazards: spec } = nursery
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .08

const colourOf = (hex: string) => new Color().fromString(hex)

/** Gathers triangles in game units (x, y on the plan, z up) and makes one flat-shaded mesh of them. */
class Sketch {
  positions: number[] = []
  normals: number[] = []
  face(...p: Point[]) {
    const [a, b, c] = p
    const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...n) || 1
    for (let i = 1; i + 1 < p.length; i++) {
      // The plan's y runs towards the player, so the engine's axes are x, z, y and the winding turns over.
      for (const [x, y, z] of [p[0], p[i + 1], p[i]]) {
        this.positions.push(x * metres, z * metres, y * metres)
        this.normals.push(n[0] / length, n[2] / length, n[1] / length)
      }
    }
  }
  /** Something with this outline (anticlockwise on the plan, x to y) from z0 to z1. */
  prism(outline: [number, number][], z0: number, z1: number) {
    this.face(...outline.map(([x, y]): Point => [x, y, z1]))
    outline.forEach(([x, y], i) => {
      const [nx, ny] = outline[(i + 1) % outline.length]
      this.face([x, y, z0], [nx, ny, z0], [nx, ny, z1], [x, y, z1])
    })
  }
  box({ x, y, z0, z1, halfX, halfY, heading }: Omit<Box, 'k' | 'c' | 'n'>) {
    const cos = Math.cos(heading), sin = Math.sin(heading)
    this.prism([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * halfX * cos - b * halfY * sin, y + a * halfX * sin + b * halfY * cos]), z0, z1)
  }
  can(x: number, y: number, z0: number, z1: number, r: number, sides = 24) {
    this.prism(Array.from({ length: sides }, (_, i) => [x + r * Math.cos(i * 2 * Math.PI / sides), y + r * Math.sin(i * 2 * Math.PI / sides)]), z0, z1)
  }
}

export async function nurseryRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel, session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  const { support } = session.world

  // Light: a window's sun with shadows, and a soft fill.
  app.scene.ambientLight = new Color(.85, .88, .98)
  const sun = new Entity('Sun', app)
  sun.addComponent('light', { type: 'directional', color: new Color(1, .94, .84), intensity: 1.35, castShadows: true, shadowType: SHADOW_PCF3_32F,
    shadowResolution: 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: .25, normalOffsetBias: .04 })
  sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
  app.root.addChild(sun)

  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.13, .14, .17), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  app.root.addChild(camera)

  // Every colour in a fade group is one mesh. Fading swaps in a see-through copy of its material.
  const groups = new Map<string, { sketch: Sketch; g: string; c: string }>()
  const sketchFor = (c: string, g = '') => {
    const key = [c, g].join('|')
    if (!groups.has(key)) groups.set(key, { sketch: new Sketch(), g, c })
    return groups.get(key)!.sketch
  }
  for (const shape of shapes) {
    const sketch = sketchFor(shape.c, shape.g)
    if (shape.k === 'box') sketch.box(shape)
    else if (shape.k === 'can') sketch.can(shape.x, shape.y, shape.z0, shape.z1, shape.halfX)
    else {
      // Faces come from ramps running every way: turn over the ones that would face down.
      const [[ax, ay], [bx, by], [cx, cy]] = shape.p, up = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0
      sketch.face(...(up ? shape.p : [...shape.p].reverse()))
    }
  }
  roadMarks((g, c) => sketchFor(c, g))

  const materialFor = (c: string) => {
    const material = new StandardMaterial()
    material.diffuse = colourOf(c)
    material.useSkybox = false
    material.gloss = .3
    // The cream shines, even in the shade.
    if (c === '#fffdf6') material.emissive = new Color(.3, .3, .28)
    material.specular = new Color(.04, .04, .04)
    material.update()
    return material
  }
  const seeThrough = (solid: StandardMaterial) => {
    const glass = solid.clone()
    glass.opacity = faded
    glass.blendType = BLEND_NORMAL
    glass.update()
    return glass
  }
  const meshOf = (sketch: Sketch) => {
    const mesh = new Mesh(device)
    mesh.setPositions(sketch.positions)
    mesh.setNormals(sketch.normals)
    mesh.update()
    return mesh
  }
  type Part = { instance: MeshInstance; solid: StandardMaterial; glass: StandardMaterial }
  const fading = new Map<string, Part[]>()
  function add(name: string, sketch: Sketch, material: StandardMaterial, parent: Entity = app.root as Entity, g?: string) {
    const node = new Entity(name, app), instance = new MeshInstance(meshOf(sketch), material)
    node.addComponent('render', { meshInstances: [instance], castShadows: true })
    parent.addChild(node)
    if (g) fading.set(g, [...fading.get(g) ?? [], { instance, solid: material, glass: seeThrough(material) }])
    return node
  }
  for (const { sketch, g, c } of groups.values()) add(c + ' ' + g, sketch, materialFor(c), undefined, g)

  // ---------------------------------------------------------------- what hides the car fades
  const hiding = [...roofs(), { x: spec.horse.x, y: spec.horse.y1 + 60, z0: 90, z1: 290, halfX: 45, halfY: 160, heading: 0, g: 'horse' }] as (Box & { g?: string })[]
  const toCamera = [Math.cos(cameraPitch) * Math.SQRT1_2, Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch)] as const
  function hides(b: Box, car: View) {
    const cos = Math.cos(b.heading), sin = Math.sin(b.heading), dx = car.x - b.x, dy = car.y - b.y
    const from = [dx * cos + dy * sin, dy * cos - dx * sin, car.z + 14 - (b.z0 + b.z1) / 2]
    const way = [toCamera[0] * cos + toCamera[1] * sin, toCamera[1] * cos - toCamera[0] * sin, toCamera[2]]
    const size = [b.halfX + 16, b.halfY + 16, (b.z1 - b.z0) / 2]
    let near = 0, far = Infinity
    for (let i = 0; i < 3; i++) {
      const a = (-size[i] - from[i]) / way[i], c = (size[i] - from[i]) / way[i]
      near = Math.max(near, Math.min(a, c))
      far = Math.min(far, Math.max(a, c))
    }
    return near < far
  }
  let hidden = new Set<string>()
  const isHidden = (g: string) => hidden.has(g)
  function fadeWhatHides(car: View) {
    const next = new Set(hiding.filter(r => r.g && hides(r, car)).map(r => r.g!))
    if (next.size === hidden.size && [...next].every(g => hidden.has(g))) return
    hidden = next
    for (const [g, parts] of fading) {
      const gone = isHidden(g)
      for (const { instance, solid, glass } of parts) {
        instance.material = gone ? glass : solid
      }
    }
  }

  // ---------------------------------------------------------------- loose things and the car
  const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
  function place(entity: Entity, x: number, y: number, z: number, heading = 0, tilt = 0, lean = 0) {
    entity.setPosition(x * metres, z * metres, y * metres)
    yaw.setFromAxisAngle(Vec3.UP, -heading * deg)
    pitch.setFromAxisAngle(Vec3.FORWARD, -tilt * deg)
    roll.setFromAxisAngle(Vec3.RIGHT, lean * deg)
    entity.setRotation(yaw.mul(pitch).mul(roll))
  }
  const thing = (name: string, g: string | undefined, ...parts: [string, (sketch: Sketch) => void][]) => {
    const node = new Entity(name, app)
    app.root.addChild(node)
    for (const [c, make] of parts) {
      const sketch = new Sketch()
      make(sketch)
      add(name, sketch, materialFor(c), node, g)
    }
    return node
  }
  const plain = { x: 0, y: 0, heading: 0 }
  const loose = new Map(track.loose.map(item => {
    const { c } = item as typeof item & { c: string }
    return [item.name, thing(item.name, undefined, [c, s => s.box({ ...plain, z0: 0, z1: item.top, halfX: item.halfX, halfY: item.halfY })])]
  }))

  // ---------------------------------------------------------------- what moves
  const own = { x: 0, y: 0, heading: 0 }
  const lit = (c: string) => { const material = materialFor(c); material.emissive = colourOf(c); material.update(); return material }
  const lamps = { off: materialFor('#4a4f52'), green: lit('#4fd06a'), amber: lit('#ffb02e'), red: lit('#ff4a3d') }
  const lamp = (parent: Entity, radius: number, thick: number) => {
    const s = new Sketch()
    s.can(0, 0, 0, thick, radius, 14)
    return add('Lamp', s, lamps.off, parent)
  }
  const light = (node: Entity, material: StandardMaterial) => { const [instance] = node.render!.meshInstances; if (instance.material !== material) instance.material = material }
  // The monitor's five lights, and three rings of noise on the floor.
  const monitorLights = Array.from({ length: 5 }, (_, i) => { const node = lamp(app.root as Entity, 6, 3); place(node, spec.monitor.x + (i - 2) * 16, spec.monitor.y - 16, 109); return node })
  // The same five again as night-lights along the road before it: at speed on a phone, the monitor itself comes into view too late.
  const nightLights = Array.from({ length: 5 }, (_, i) => { const node = lamp(app.root as Entity, 13, 1.2); node.render!.castShadows = false; place(node, spec.monitor.x + (i - 5.6) * 150, spec.monitor.y + 78, 0); return node })
  const rings = Array.from({ length: 3 }, () => {
    const s = new Sketch()
    for (let i = 0; i < 20; i++) {
      const [a, b] = [i, i + 1].map(k => .25 + k * (Math.PI - .5) / 20), at = (angle: number, d: number): Point => [d * Math.cos(angle), d * Math.sin(angle), 0]
      s.face(at(a, .94), at(a, 1), at(b, 1), at(b, .94))
    }
    const node = add('Noise', s, lamps.red)
    node.render!.castShadows = false
    return node
  })
  // The rocking horse tips about a line across the lane's edge, so that its ends come down on the road.
  const horse = new Entity('Rocking horse', app), { apart } = spec.horse, length = spec.horse.y1 - spec.horse.y
  app.root.addChild(horse)
  for (const [c, make] of [
    ['#c99a62', s => { for (const side of [-1, 1]) for (let i = 0; i < 9; i++) s.box({ ...own, x: side * apart, y: -length + 14 + i * 42, z0: 4 + (i - 3.5) ** 2 * .9 * (i > 3.5 ? 1 : 0), z1: 16 + (i - 3.5) ** 2 * .9 * (i > 3.5 ? 1 : 0), halfX: 6, halfY: 22 }) }],
    ['#e58a72', s => { s.box({ ...own, y: 160, z0: 120, z1: 200, halfX: 42, halfY: 95 }); s.box({ ...own, y: 60, z0: 180, z1: 280, halfX: 26, halfY: 30 }); s.box({ ...own, y: 25, z0: 235, z1: 285, halfX: 22, halfY: 40 }) }],
    ['#f2efe8', s => { for (const side of [-1, 1]) for (const y of [90, 230]) s.box({ ...own, x: side * 50, y, z0: 12, z1: 130, halfX: 9, halfY: 9 }) }],
  ] as [string, (s: Sketch) => void][]) { const s = new Sketch(); make(s); add(c, s, materialFor(c), horse, 'horse') }
  // Where its ends will land.
  const footprints = [-1, 1].map(side => { const s = new Sketch(); s.face([-9, 0, 0], [9, 0, 0], [9, length, 0], [-9, length, 0]); const node = add('Shadow', s, materialFor('#6e6152')); node.render!.castShadows = false; place(node, spec.horse.x + side * apart, spec.horse.y, .5); return node })
  // The jack-in-the-box: a lid in the bridge, a clown on a spring, and a handle outside.
  const { jack } = spec, lid = thing('Lid', undefined, ['#f0c24b', s => s.box({ ...own, x: -jack.half, z0: 0, z1: 3, halfX: jack.half, halfY: jack.half })], ['#8a5fb0', s => s.box({ ...own, x: -jack.half, z0: 3, z1: 3.6, halfX: jack.half * .5, halfY: jack.half * .5 })])
  const clown = thing('Clown', undefined, ['#d9d9de', s => s.can(0, 0, -60, 34, 9)], ['#e0524a', s => s.can(0, 0, 34, 62, 20)], ['#f6d9c0', s => s.can(0, 0, 62, 92, 17)], ['#4f7fc0', s => s.can(0, 0, 92, 108, 11)])
  const handle = thing('Handle', undefined, ['#c8483c', s => { s.box({ ...own, y: 0, z0: -4, z1: 4, halfX: 4, halfY: 26 }); s.box({ ...own, x: 9, y: 24, z0: -6, z1: 6, halfX: 12, halfY: 6 }) }])
  // The mobile: a cross of wood and four felt shapes, low over the mattress. The cross is thin, and never hides a car.
  const mobileTop = spec.mobile.z + 175, cross = thing('Mobile', undefined, ['#c99a62', s => { for (const a of [0, Math.PI / 2]) s.box({ ...own, heading: a, z0: -3, z1: 3, halfX: spec.mobile.arm, halfY: 3 }) }])
  const felt = ['#f0c24b', '#7fb0d2', '#e58a72', '#9dbf9a'].map((c, i) => thing('Felt ' + i, undefined, [c, s => s.can(0, 0, 4, 34, spec.mobile.radius, [5, 24, 4, 6][i])], ['#e9e2d3', s => s.box({ ...own, z0: 34, z1: 175, halfX: .8, halfY: .8 })]))
  // Rolled nappies.
  for (const [i, nappy] of spec.nappies.entries()) place(thing('Nappy ' + i, undefined, [i % 2 ? '#fbf8f0' : '#e6eef2', s => s.can(0, 0, 0, 52, nappy.radius)], ['#9cc3dd', s => s.can(0, 0, 20, 30, nappy.radius + .8)]), nappy.x, nappy.y, nappy.z)
  // The train, its lamps and its barrier.
  const wagons = ['#d9483c', '#3f7fbf', '#f0c24b'].map((c, i) => thing('Wagon ' + i, undefined, [c, s => { s.box({ ...own, z0: 9, z1: i ? 34 : 30, halfX: 32, halfY: 20 }); if (!i) s.box({ ...own, x: -16, z0: 30, z1: 48, halfX: 15, halfY: 18 }) }],
    ['#2e3136', s => { s.box({ ...own, z0: 2, z1: 10, halfX: 26, halfY: 22 }); if (!i) s.can(16, 0, 30, 46, 7) }]))
  const { barrier } = spec.train, off = (u: number, v: number) => [barrier.x + u * Math.cos(barrier.heading) - v * Math.sin(barrier.heading), barrier.y + u * Math.sin(barrier.heading) + v * Math.cos(barrier.heading)] as const
  const [postX, postY] = off(0, -barrier.half - 8), arm = thing('Barrier', undefined, ['#ffffff', s => { for (const k of [0, 2, 4]) s.box({ ...own, y: 12 + k * 21, z0: -3, z1: 3, halfX: 3.5, halfY: 10.5 }) }], ['#d9483c', s => { for (const k of [1, 3, 5]) s.box({ ...own, y: 12 + k * 21, z0: -3, z1: 3, halfX: 3.5, halfY: 10.5 }) }])
  place(thing('Barrier post', undefined, ['#f2efe8', s => s.can(0, 0, 0, 60, 6)]), postX, postY, 0)
  const flashers = [off(-4, -barrier.half - 8), off(-4, barrier.half + 8)].map(([x, y]) => [0, 1].map(k => { const node = lamp(app.root as Entity, 9, 5); place(node, x + (k ? 11 : -11), y, 62); return node }))

  // The balls: one mesh for each colour, drawn once for all of them.
  const balls = ballPit(spec.pit), { ball } = spec.pit, paints = ['#e8635a', '#f3c046', '#5fb37c', '#5d95d3', '#f4efe4']
  const round = new Sketch()
  for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) {
    const at = (a: number, b: number): Point => { const up = Math.PI * a / 6, turn = Math.PI * b / 6; return [ball * Math.sin(up) * Math.cos(turn), ball * Math.sin(up) * Math.sin(turn), ball * Math.cos(up)] }
    if (!i) round.face(at(0, 0), at(1, j), at(1, j + 1))
    else if (i === 5) round.face(at(5, j), at(6, 0), at(5, j + 1))
    else round.face(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
  }
  // A ball is lit as a round thing, not as flat faces.
  round.normals = round.positions.map(v => v / (ball * metres))
  const format = VertexFormat.getDefaultInstancingFormat(device)
  const piles = paints.map((c, k) => {
    const mine = Array.from({ length: balls.count }, (_, i) => i).filter(i => i % paints.length === k), matrices = new Float32Array(mine.length * 16), node = add('Balls ' + c, round, materialFor(c)), [instance] = node.render!.meshInstances
    mine.forEach((_, i) => { for (const d of [0, 5, 10, 15]) matrices[i * 16 + d] = 1 })
    const buffer = new VertexBuffer(device, format, mine.length, { usage: BUFFER_DYNAMIC, data: matrices.buffer as ArrayBuffer })
    instance.setInstancing(buffer)
    instance.cull = false
    return { mine, matrices, buffer }
  })
  let rolled = 0, drawnBalls = false
  function rollBalls(cars: readonly GarageCar[], seconds: number) {
    rolled = Math.min(rolled + seconds, 3 * ballStep)
    while (rolled >= ballStep) { balls.step(cars); rolled -= ballStep }
    if (drawnBalls && !balls.awake) return
    drawnBalls = true
    for (const { mine, matrices, buffer } of piles) {
      mine.forEach((ballAt, i) => { matrices[i * 16 + 12] = balls.x[ballAt] * metres; matrices[i * 16 + 13] = ball * metres; matrices[i * 16 + 14] = balls.y[ballAt] * metres })
      buffer.setData(matrices.buffer as ArrayBuffer)
    }
  }
  const tip = new Quat()
  function drawHazards(time: number) {
    const cry = monitorAt(time), { monitor } = spec
    for (const row of [monitorLights, nightLights]) row.forEach((node, i) => light(node, i >= cry.lights ? lamps.off : i < 2 ? lamps.green : i < 4 ? lamps.amber : lamps.red))
    rings.forEach((node, i) => {
      node.enabled = cry.loud > 0
      if (!node.enabled) return
      const part = (time * 3.2 + i / 3) % 1
      place(node, monitor.x, monitor.y, 1 + i * .3)
      node.setLocalScale(.1 * monitor.reach + part * monitor.reach * .9, 1, .1 * monitor.reach + part * monitor.reach * .9)
    })
    const { up, falling } = horseAt(time)
    place(horse, spec.horse.x, spec.horse.y1, 0)
    horse.setRotation(tip.setFromAxisAngle(Vec3.RIGHT, up * 33))
    footprints.forEach(node => { node.enabled = falling && up < .8 })
    const box = jackAt(time), shake = box.shaking * Math.sin(time * 70)
    place(lid, jack.x + jack.half, jack.y, jack.z + .6 + Math.abs(shake) * 1.5, 0, -box.open * 1.9)
    clown.enabled = box.open > .05
    place(clown, jack.x + 14, jack.y, jack.z - 60 + 60 * box.open, 0, Math.sin(time * 21) * .14 * box.open)
    place(handle, jack.x + jack.half + 26, jack.y, jack.z - 8)
    handle.setRotation(tip.setFromAxisAngle(Vec3.RIGHT, box.handle * deg))
    const hung = mobileAt(spec.mobile, time)
    hung.forEach((shape, i) => place(felt[i], shape.x, shape.y, spec.mobile.z, time))
    place(cross, spec.mobile.x, spec.mobile.y, mobileTop, Math.atan2(hung[0].y - spec.mobile.y, hung[0].x - spec.mobile.x))
    const rail = trainAt(spec.train, time)
    rail.cars.forEach((c, i) => place(wagons[i], c.x, c.y, 0, c.heading))
    place(arm, postX, postY, 34, barrier.heading)
    arm.rotateLocal(-78 * (1 - rail.down), 0, 0)
    flashers.forEach(pair => pair.forEach((node, k) => light(node, rail.warning && Math.floor(time * 4) % 2 === k ? lamps.red : lamps.off)))
  }

  // ---------------------------------------------------------------- the car
  const picture = await createImageBitmap(await (await fetch(envUrl)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const panorama = new Texture(device, { width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(picture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 128 }), reflections = EnvLighting.generateAtlas(lighting, { size: 512 })
  lighting.destroy()
  panorama.destroy()
  const car = new Entity('Car', app)
  app.root.addChild(car)
  let body: Entity | undefined
  async function setCar(model: GarageCarModel) {
    const asset = new Asset(model.name, 'container', { url: model.model })
    app.assets.add(asset)
    await new Promise((resolve, reject) => {
      asset.once('load', resolve)
      asset.once('error', reject)
      app.assets.load(asset)
    })
    const next = (asset.resource as unknown as { instantiateRenderEntity(): Entity }).instantiateRenderEntity()
    next.setLocalScale(carScale, carScale, carScale)
    for (const render of next.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        const material = (instance.material as StandardMaterial).clone()
        if (material.name === 'Paint') material.diffuse = new Color((model.tint >> 16 & 255) / 255, (model.tint >> 8 & 255) / 255, (model.tint & 255) / 255)
        material.envAtlas = reflections
        material.reflectivity = .5
        material.update()
        instance.material = material
        instance.castShadows = true
      }
    }
    body?.destroy()
    car.addChild(body = next)
  }
  await setCar(chosen)

  let markHeight = 0
  const marks = driftEffects(app, (x, y) => support(x, y, markHeight), metres)

  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3()
  const offset = new Vec3(toCamera[0], toCamera[2], toCamera[1]).mulScalar(distance)
  let width = 0, height = 0
  canvas.dataset.course = 'nursery'

  let drawnAt = 0
  function draw(view: View, pose: GarageCar, props: LooseProp[], time = 0) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    place(car, pose.x, pose.y, pose.z + (pose.lift ?? 0), pose.heading, pose.pitch, pose.roll)
    if (pose.wreck) {
      over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
      car.setRotation(over.mul(car.getRotation()))
    }
    car.enabled = (pose.wreck?.fade ?? 1) > .3
    const shown = performance.now()
    rollBalls([pose], Math.min(.05, (shown - drawnAt) / 1000))
    drawnAt = shown
    drawHazards(time)
    markHeight = pose.z
    marks([pose])
    fadeWhatHides(pose)
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      // Whatever lies on a table that has faded goes with it.
      node.enabled = !item.fallen && !(item.z0 > pose.z + 60 && hidden.size > 0)
      if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
    }

    camera.camera!.fov = trackFov(w, h, false)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    camera.lookAt(focus)
    app.render()
  }
  return { draw, setCar }
}

/** The start line, and an arrow lying on the road every so often. */
function roadMarks(sketch: (g: string | undefined, c: string) => Sketch) {
  const { points, start } = track, n = points.length, line = start.x + .25 * track.unitsPerMetre, square = 17
  for (let row = 0; row < 3; row++) for (let k = -7; k < 7; k++) {
    const x = line + row * square, y = start.y + k * square, z = (start.z ?? 0) + .8
    sketch(undefined, (row + k) % 2 ? '#15171c' : '#ffffff').face([x, y, z], [x + square, y, z], [x + square, y + square, z], [x, y + square, z])
  }
  const place = (i: number, side: number): Point => {
    const [x, y, z] = points[(i + n) % n], [ax, ay] = points[(i - 1 + n) % n], [bx, by] = points[(i + 1) % n], length = Math.hypot(bx - ax, by - ay)
    return [x - (by - ay) / length * side, y + (bx - ax) / length * side, z + .7]
  }
  for (let i = 13; i < n; i += 26) {
    // Only where the road is level for the length of the arrow, or it would sink into a ramp.
    if ([-2, -1, 1, 2].some(d => Math.abs(points[(i + d + n) % n][2] - points[i][2]) > .5)) continue
    const g = roofs().find(r => Math.abs(r.x - points[i][0]) < r.halfX && Math.abs(r.y - points[i][1]) < r.halfY && Math.abs(r.z1 - points[i][2]) < 30)?.g
    sketch(g, '#f0561d').face(place(i - 1, -26), place(i + 2, 0), place(i, 0))
    sketch(g, '#f0561d').face(place(i - 1, 26), place(i, 0), place(i + 2, 0))
  }
}
const roofs = () => shapes.filter((s): s is Box & NurseryShape => !!s.roof && s.k === 'box')
