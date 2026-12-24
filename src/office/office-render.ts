// Draws the home office preview with plain coloured shapes: no textures and no baked light, so the layout can change
// freely. The camera is the shared one (desk-drop-camera.ts); the cars are the Garage Shed's.
import {
  Application, Asset, BLEND_NORMAL, Color, CULLFACE_NONE, DEVICETYPE_WEBGL2, Entity, EnvLighting, GAMMA_SRGB, Mesh, MeshInstance,
  PIXELFORMAT_RGBA8, Quat, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import envUrl from '../assets/garage/garage-car-env.webp?url&no-inline'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import { cameraPitch } from '../isometric.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { paintTracks } from '../garage/paint-tracks.ts'
import { beatAt, chairAt, cradleAt, fanAt, rulerAt, shredderAt, tapeAt } from './hazards.ts'
import { laptopPage, laptopScreen } from './laptop.ts'
import { office } from './office-course.ts'
import type { officeSession, OfficeShape } from './office-course.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
type Session = ReturnType<typeof officeSession>
type Box = Extract<OfficeShape, { k: 'box' | 'can' }>
const { track, hazards: spec, shapes, parents } = office
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .14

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
  box({ x, y, z0, z1, halfX, halfY, heading }: Omit<Box, 'k' | 'c'>) {
    const cos = Math.cos(heading), sin = Math.sin(heading)
    this.prism([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * halfX * cos - b * halfY * sin, y + a * halfX * sin + b * halfY * cos]), z0, z1)
  }
  can(x: number, y: number, z0: number, z1: number, r: number, sides = 24) {
    this.prism(Array.from({ length: sides }, (_, i) => [x + r * Math.cos(i * 2 * Math.PI / sides), y + r * Math.sin(i * 2 * Math.PI / sides)]), z0, z1)
  }
  /** A wheel standing on its edge, its axle along y. */
  wheel(r: number, y0: number, y1: number, sides = 28) {
    const at = (i: number, y: number): Point => [r * Math.sin(i * 2 * Math.PI / sides), y, r * Math.cos(i * 2 * Math.PI / sides)], ring = Array.from({ length: sides }, (_, i) => i)
    this.face(...ring.map(i => at(i, y1)))
    this.face(...ring.map(i => at(-i, y0)))
    for (const i of ring) this.face(at(i, y0), at(i + 1, y0), at(i + 1, y1), at(i, y1))
  }
  /** A thin square rod between two points. */
  rod(a: Point, b: Point, half: number) {
    const way = new Vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const p = new Vec3().cross(way, Math.abs(way.x) < .9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)).normalize(), q = new Vec3().cross(way, p)
    const corner = (end: Point, k: number): Point => {
      const [u, v] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][k % 4].map(n => n * half)
      return [end[0] + p.x * u + q.x * v, end[1] + p.y * u + q.y * v, end[2] + p.z * u + q.z * v]
    }
    for (let k = 0; k < 4; k++) this.face(corner(a, k), corner(a, k + 1), corner(b, k + 1), corner(b, k))
  }
  ball(r: number) {
    const at = (i: number, j: number): Point => {
      const up = Math.PI * i / 12, round = Math.PI * j / 12
      return [r * Math.sin(up) * Math.cos(round), r * Math.sin(up) * Math.sin(round), r * Math.cos(up)]
    }
    for (let i = 0; i < 12; i++) for (let j = 0; j < 24; j++) {
      if (i === 11) this.face(at(i, j), at(i + 1, j), at(i, j + 1))
      else this.face(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
    }
    // Round, not faceted: every corner faces straight out from the middle.
    this.normals = this.positions.map(v => v / (r * metres))
  }
}

export async function officeRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel, session: Session) {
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
  const groups = new Map<string, { sketch: Sketch; g: string; c: string; wet: boolean }>()
  const sketchFor = (c: string, g = '', wet = false) => {
    const key = [c, g, wet].join('|')
    if (!groups.has(key)) groups.set(key, { sketch: new Sketch(), g, c, wet })
    return groups.get(key)!.sketch
  }
  for (const shape of shapes) {
    const sketch = sketchFor(shape.c, shape.g, shape.wet)
    if (shape.k === 'box') sketch.box(shape)
    else if (shape.k === 'can') sketch.can(shape.x, shape.y, shape.z0, shape.z1, shape.halfX)
    else if (shape.k === 'sheet') sketch.face(...shape.p.map(([x, y, z]): Point => [x, y, z + .35]))
    else {
      const top = shape.p, under = top.map(([x, y, z]): Point => [x, y, z - shape.t])
      sketch.face(...top)
      top.forEach((p, i) => { const k = (i + 1) % 4; sketch.face(under[i], under[k], top[k], p) })
    }
  }
  roadMarks((g, c) => sketchFor(c, g))

  const materialFor = (c: string, wet = false) => {
    const material = new StandardMaterial()
    material.diffuse = colourOf(c)
    material.useSkybox = false
    material.gloss = wet ? .9 : .3
    material.specular = new Color(wet ? .5 : .04, wet ? .5 : .04, wet ? .5 : .04)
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
  for (const { sketch, g, c, wet } of groups.values()) {
    const node = add(c + ' ' + g, sketch, materialFor(c, wet), undefined, g)
    if (wet) node.render!.castShadows = false
  }

  // ---------------------------------------------------------------- what hides the car fades
  const roofs = shapes.filter((s): s is Box & OfficeShape => !!s.roof && s.k === 'box')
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
  const isHidden = (g?: string): boolean => !!g && (hidden.has(g) || isHidden(parents[g]))
  function fadeWhatHides(car: View) {
    const next = new Set(roofs.filter(r => r.g && hides(r, car)).map(r => r.g!))
    if (next.size === hidden.size && [...next].every(g => hidden.has(g))) return
    hidden = next
    for (const [g, parts] of fading) {
      const gone = isHidden(g)
      for (const { instance, solid, glass } of parts) {
        instance.material = gone ? glass : solid
      }
    }
  }

  // ---------------------------------------------------------------- moving things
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
  const { cradle, tape, ruler, chair, sub, paper, fan, mouse, shredder } = spec
  const cradleTop = 6 + cradle.radius + cradle.long
  const frame = thing('Cradle frame', 'cradle', ['#8d959e', s => {
    for (const y of [-cradle.bar, cradle.bar]) s.rod([-cradle.posts, y, cradleTop], [cradle.posts, y, cradleTop], 2.4)
    for (const x of [-cradle.posts, cradle.posts]) s.rod([x, -cradle.bar, cradleTop], [x, cradle.bar, cradleTop], 2.4)
  }])
  place(frame, cradle.x, cradle.y, cradle.z)
  // Each ball hangs from both bars, so its strings make a V; ball and strings turn about the line between the bars.
  const chrome = materialFor('#f4f7fa')
  const pendulums = cradleAt(cradle, 0).map(() => {
    const node = thing('Cradle strings', 'work', ['#15181d', s => {
      const { long, radius, bar } = cradle
      for (const y of [-bar, bar]) s.rod([0, y, 0], [0, 0, radius + 2 - long], .8)
      s.can(0, 0, radius - 2 - long, radius + 3 - long, 3.5, 10)
    }])
    const sketch = new Sketch()
    sketch.ball(cradle.radius)
    const ball = add('Cradle ball', sketch, chrome, node, 'work')
    ball.setLocalPosition(0, -cradle.long * metres, 0)
    return node
  })
  // Parcel tape: the roll with its cardboard middle, and marks that show it turning.
  const tapeRoll = thing('Parcel tape', undefined,
    ['#b06f2c', s => s.wheel(tape.radius, -tape.half, tape.half)], ['#ead2a4', s => s.wheel(tape.radius * .62, -tape.half - 1, tape.half + 1)],
    ['#3b2818', s => s.wheel(tape.radius * .48, -tape.half - 2, tape.half + 2)],
    ['#d8402f', s => {
      const r = tape.radius + 1
      for (let i = 0; i < 5; i++) {
        const [a, b] = [i, i + .28].map(k => k * 2 * Math.PI / 5)
        s.face([r * Math.sin(a), -10, r * Math.cos(a)], [r * Math.sin(b), -10, r * Math.cos(b)], [r * Math.sin(b), 10, r * Math.cos(b)], [r * Math.sin(a), 10, r * Math.cos(a)])
      }
    }])
  const sprung = thing('Sprung ruler', 'work', ['#ffd23f', s => s.box({ ...plain, x: ruler.long / 2, z0: 5, z1: 21, halfX: ruler.long / 2, halfY: 8 })],
    ['#3a2d10', s => { for (let i = 1; i < 12; i++) s.box({ ...plain, x: i * ruler.long / 12, y: 4, z0: 21, z1: 21.6, halfX: 1.2, halfY: i % 3 ? 2.5 : 4 }) }])
  const pad = thing('Ruler pad', 'work', ['#ffd23f', s => s.box({ ...plain, z0: 0, z1: 2, halfX: ruler.pad.halfX, halfY: ruler.pad.halfY })])
  const padTop = thing('Ruler pad top', 'work', ['#d8402f', s => s.can(0, 0, 2, 6, ruler.pad.halfY - 6, 24)])
  place(pad, ruler.pad.x, ruler.pad.y, ruler.pad.z)
  const seat = thing('Chair seat', 'chair',
    ['#39424f', s => { s.can(0, 0, 235, 262, 128, 32); s.box({ ...plain, x: -120, z0: 262, z1: 470, halfX: 11, halfY: 95 }) }])
  // Its legs pass over the car, so they fade with the seat; the wheels and the column are what a driver has to miss.
  const legs = thing('Chair legs', 'chair', ['#1d2026', s => {
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * Math.PI / 5
      s.box({ x: chair.arm / 2 * Math.cos(a), y: chair.arm / 2 * Math.sin(a), heading: a, z0: 34, z1: 50, halfX: chair.arm / 2, halfY: 11 })
    }
  }])
  const base = thing('Chair wheels', undefined, ['#ff7a2f', s => {
    s.can(0, 0, 0, 60, chair.column, 16)
    for (let i = 0; i < 5; i++) s.can(chair.arm * Math.cos(i * 2 * Math.PI / 5), chair.arm * Math.sin(i * 2 * Math.PI / 5), 0, 40, chair.wheel, 16)
  }])
  fading.set('chair', fading.get('chair')!)
  const cone = thing('Speaker cone', undefined, ['#ffb52e', s => s.can(0, 0, 0, 4, 50, 28)])
  const stripes = thing('Paper lines', 'printerpaper', ['#8fa2b5', s => {
    for (let i = 0; i < 9; i++) s.box({ ...plain, y: i * paper.length / 8, z0: 0, z1: .5, halfX: paper.half * .72, halfY: 2.4 })
  }])
  const sheet = thing('Paper', 'printerpaper', ['#fbfbf8', s => s.box({ ...plain, x: paper.x, y: paper.y - paper.length / 2, z0: paper.z - 1, z1: paper.z + .3, halfX: paper.half, halfY: paper.length / 2 })])
  sheet.setPosition(0, 0, 0)
  const mouseNode = thing('Gaming mouse', 'game', ['#22e0a1', s => { s.box({ ...plain, z0: 0, z1: 2, halfX: mouse.halfX, halfY: mouse.halfY }) }],
    ['#12151b', s => { s.box({ ...plain, z0: 2, z1: 3.5, halfX: mouse.halfX - 6, halfY: mouse.halfY - 6 }); s.box({ ...plain, y: -20, z0: 3.5, z1: 5, halfX: 3, halfY: 13 }) }])
  const fans = [0, 1, 2].map(i => {
    const node = thing('Fan ' + i, 'pc', ['#7d4dff', s => {
      for (let k = 0; k < 3; k++) s.box({ ...plain, heading: k * Math.PI / 3, z0: 0, z1: 1.5, halfX: 34, halfY: 6 })
    }])
    return { node, z: spec.fan.z + 80 }
  })
  // The laptop's keys, which light up as a lap is finished.
  const { laptop } = office, screen = laptopScreen(app, metres)
  const keySketch = new Sketch(), keyWide = (laptop.x1 - laptop.x0 - 20) / 12, keyDeep = (laptop.y1 - laptop.y) * .11
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) keySketch.box({ x: laptop.x0 + 10 + (i + .5) * keyWide, y: laptop.y + 14 + (j + .5) * keyDeep, heading: 0, z0: laptop.z, z1: laptop.z + 1, halfX: keyWide * .42, halfY: keyDeep * .42 })
  keySketch.box({ ...plain, x: (laptop.x0 + laptop.x1) / 2, y: laptop.y1 - 30, z0: laptop.z, z1: laptop.z + .4, halfX: 34, halfY: 20 })
  const keyMaterial = materialFor('#2b2f38')
  add('Laptop keys', keySketch, keyMaterial).render!.castShadows = false
  let lit = false
  const pc = shapes.find((s): s is Box & OfficeShape => s.g === 'pc' && !!s.roof)!

  const glow = (hex: string, opacity: number) => {
    const material = new StandardMaterial()
    material.useLighting = material.useSkybox = false
    material.diffuse = Color.BLACK
    material.emissive = colourOf(hex)
    material.opacity = opacity
    material.blendType = BLEND_NORMAL
    material.depthWrite = false
    material.cull = CULLFACE_NONE
    material.update()
    return material
  }
  const effect = (name: string, material: StandardMaterial, make: (s: Sketch) => void) => {
    const sketch = new Sketch()
    make(sketch)
    const node = add(name, sketch, material)
    node.render!.castShadows = false
    return node
  }
  const gustMaterial = glow('#d9f1ff', .5)
  const gusts = Array.from({ length: 9 }, (_, i) => ({ node: effect('Gust', gustMaterial, s => s.box({ ...plain, z0: 0, z1: 1, halfX: 3, halfY: 42 })), across: (i % 3 - 1) * .55 + (i * .37 % 1 - .5) * .3, phase: i / 9 }))
  const ringMaterial = glow('#ffb52e', .5)
  const ring = effect('Beat', ringMaterial, s => {
    for (let i = 0; i < 40; i++) {
      const [a, b] = [i, i + 1].map(k => k * Math.PI / 20)
      s.face([.9 * Math.cos(a), .9 * Math.sin(a), 0], [Math.cos(a), Math.sin(a), 0], [Math.cos(b), Math.sin(b), 0], [.9 * Math.cos(b), .9 * Math.sin(b), 0])
    }
  })
  // The tape on the floor is one mesh from end to end, of which only as much is drawn as has been laid.
  const strips = [{ c: '#c98a3f', half: tape.half, z: 1.1, shown: () => true }, { c: '#d8402f', half: 9, z: 1.5, shown: (i: number) => i % 5 < 2 }].map(({ c, half, z, shown }) => {
    const { path } = tape, sketch = new Sketch(), pieces = path.slice(1).map((_, i) => i).filter(shown)
    const edge = (i: number, side: number): Point => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      return [path[i][0] - (b[1] - a[1]) / long * side, path[i][1] + (b[0] - a[0]) / long * side, z]
    }
    for (const i of pieces) sketch.face(edge(i, -half), edge(i + 1, -half), edge(i + 1, half), edge(i, half))
    const node = add('Laid tape', sketch, materialFor(c, true))
    node.render!.castShadows = false
    return { node, mesh: node.render!.meshInstances[0].mesh!, pieces }
  })
  const lamp = glow('#ff3b2e', .9)
  const lampNode = effect('Shredder lamp', lamp, s => s.can(0, 0, 0, 5, 14, 14))
  const suctionMaterial = glow('#ff8a70', .35)
  const suction = [0, 1, 2].map(i => ({ phase: i / 3, node: effect('Suction', suctionMaterial, s => {
    for (let k = 0; k < 32; k++) {
      const [a, b] = [k, k + 1].map(n => n * Math.PI / 16)
      s.face([.94 * Math.cos(a), .94 * Math.sin(a), 0], [Math.cos(a), Math.sin(a), 0], [Math.cos(b), Math.sin(b), 0], [.94 * Math.cos(b), .94 * Math.sin(b), 0])
    }
  }) }))
  const shredderBox = shapes.find((s): s is Box & OfficeShape => s.g === 'shredder' && !!s.roof)!

  const loose = new Map(track.loose.map(item => {
    const { c } = item as typeof item & { c: string }
    return [item.name, thing(item.name, undefined, [c, s => s.box({ ...plain, z0: 0, z1: item.top, halfX: item.halfX, halfY: item.halfY })])]
  }))

  // ---------------------------------------------------------------- the car
  const picture = await createImageBitmap(await (await fetch(envUrl)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const panorama = new Texture(device, { width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(picture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 128 }), reflections = EnvLighting.generateAtlas(lighting, { size: 512 })
  lighting.destroy()
  panorama.destroy()
  // The cradle's balls are mirrors, like the cars' chrome.
  for (const material of [chrome, ...fading.get('work')!.filter(part => part.solid === chrome).map(part => part.glass)]) {
    material.useMetalness = true
    material.metalness = .7        // the room they reflect is the dark garage: a little plain white under it keeps them bright
    material.emissive = new Color(.1, .11, .12)
    material.gloss = .96
    material.envAtlas = reflections
    material.update()
  }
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
  const paint = paintTracks(app, () => [1, 1, 1], support, metres, 1)

  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3()
  const offset = new Vec3(toCamera[0], toCamera[2], toCamera[1]).mulScalar(distance)
  let width = 0, height = 0
  canvas.dataset.course = 'office'

  function draw(view: View, pose: GarageCar, props: LooseProp[]) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { clock } = session.hazards, { time } = clock
    place(car, pose.x, pose.y, pose.z + (pose.lift ?? 0), pose.heading, pose.pitch, pose.roll)
    if (pose.wreck) {
      over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
      car.setRotation(over.mul(car.getRotation()))
    }
    car.enabled = (pose.wreck?.fade ?? 1) > .3
    markHeight = pose.z
    marks([pose])
    paint([pose], 1)
    fadeWhatHides(pose)
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      // Whatever lies on a desk that has faded goes with it.
      node.enabled = !item.fallen && !(item.z0 > pose.z + 150 && (hidden.has('work') || hidden.has('game')))
      if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
    }

    cradleAt(cradle, time).forEach(({ hang, angle }, i) => place(pendulums[i], hang, cradle.y, cradle.z + cradleTop, 0, angle))

    // Too small to read from further off, and a new picture costs a little.
    screen.node.enabled = !isHidden('work')
    if (Math.hypot(pose.x - laptop.x0, pose.y - laptop.y) < 1100) screen.show(laptopPage(session.state))
    const flash = session.state.laps > 0 && session.state.time < 1.5 && session.state.time * 6 % 1 < .6
    if (flash !== lit) {
      lit = flash
      keyMaterial.emissive = flash ? new Color(.2, 1, .5) : Color.BLACK
      keyMaterial.update()
    }

    // Its bars pass over the car, so they go see-through while it drives beneath.
    const beneath = Math.abs(pose.x - cradle.x) < cradle.posts + 40 && Math.abs(pose.y - cradle.y) < 170 && pose.z > 200
    for (const { instance, solid, glass } of fading.get('cradle')!) instance.material = beneath || isHidden('cradle') ? glass : solid

    const t = tapeAt(tape, time)
    place(tapeRoll, t.x, t.y, t.r, t.heading, -t.rolled / t.r)
    tapeRoll.setLocalScale(t.r / tape.radius, t.r / tape.radius, 1)
    for (const { node, mesh, pieces } of strips) {
      const count = pieces.filter(i => i < t.laid).length
      node.enabled = count > 0
      mesh.primitive[0].count = count * 6
    }

    const sweep = rulerAt(ruler, clock.swung)
    place(sprung, ruler.x, ruler.y, ruler.z, sweep.angle)
    // Down while the ruler is out or the spring winds up: it can be set off when the red button is up.
    place(padTop, ruler.pad.x, ruler.pad.y, ruler.pad.z - (sweep.ready ? 0 : 3.6))

    const c = chairAt(chair, time)
    for (const part of [legs, base]) place(part, c.x, c.y, 0, c.angle)
    place(seat, c.x, c.y, 0, c.angle)
    const near = Math.hypot(pose.x - c.x, pose.y - c.y) < 420 && pose.z < 200
    for (const { instance, solid, glass } of fading.get('chair')!) instance.material = near ? glass : solid

    const beat = beatAt(time), kick = Math.exp(-beat * 9)
    cone.setPosition(sub.x * metres, 74 * metres, (sub.y - 41 + kick * 8) * metres)
    cone.setLocalEulerAngles(90, 0, 0)
    cone.setLocalScale(1 + .15 * kick, 1, 1 + .15 * kick)
    const spread = beat / .45
    ring.enabled = spread < 1
    if (ring.enabled) {
      place(ring, sub.x, sub.y, 1.2)
      const size = 40 + sub.reach * spread
      ring.setLocalScale(size, 1, size)
      ringMaterial.opacity = .6 * (1 - spread)
      ringMaterial.update()
    }

    const line = (time * 300) % (paper.length / 8)
    place(stripes, paper.x, paper.y - paper.length + Math.max(0, line - 2), paper.z)
    stripes.setLocalScale(1, 1, .98)

    const { blow, warning } = fanAt(clock)
    fans.forEach(({ node, z }, i) => {
      node.setPosition((fan.x + (i - 1) * 78) * metres, z * metres, (pc.y + pc.halfY + 3) * metres)
      node.setLocalEulerAngles(90, 0, 0)
      node.rotateLocal(0, (performance.now() / 1000 * (blow ? 1500 : warning ? 700 : 160) + i * 40) % 360, 0)
    })
    gustMaterial.opacity = Math.min(.9, .7 * blow + (warning ? .15 : 0))
    gustMaterial.update()
    for (const { node, across, phase } of gusts) {
      node.enabled = blow > .02 || warning
      const run = (performance.now() / 1000 * (blow > 1 ? 2.4 : 1.5) + phase) % 1
      place(node, fan.x + across * fan.halfX, fan.y - fan.halfY + run * 2 * fan.halfY, fan.z + 9 + 14 * Math.abs(across))
      if (isHidden('game')) node.enabled = false
    }
    place(mouseNode, mouse.x, mouse.y, mouse.z - (clock.pressed ? 1.5 : 0))

    const shred = shredderAt(time)
    place(lampNode, shredderBox.x, shredderBox.y, shredderBox.z1 + 2)
    lampNode.enabled = shred.pull > 0 || (shred.warning && time * 6 % 1 < .5)
    for (const { node, phase } of suction) {
      node.enabled = shred.pull > .05
      const run = 1 - (time * 1.6 + phase) % 1
      place(node, shredder.mouth[0], shredder.mouth[1], 1.4)
      node.setLocalScale(20 + run * (shredder.reach - 60), 1, 20 + run * (shredder.reach - 60))
    }

    camera.camera!.fov = trackFov(w, h, false)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    camera.lookAt(focus)
    app.render()
  }
  return { draw, setCar }
}

/** The start line, tape wherever the track says its edge is tape, and an arrow every so often. */
function roadMarks(sketch: (g: string | undefined, c: string) => Sketch) {
  const { points, halfWidth } = track, { edges, kinds } = office, n = points.length
  // The start line, where laps are counted: a quarter of a metre past the grid.
  const { start } = track, line = start.x + .25 * track.unitsPerMetre, square = halfWidth / 6
  for (let row = 0; row < 3; row++) for (let k = -6; k < 6; k++) {
    const x = line + row * square, y = start.y + k * square, z = office.laptop.z + 1.6
    sketch('work', (row + k) % 2 ? '#15171c' : '#ffffff').face([x, y, z], [x + square, y, z], [x + square, y + square, z], [x, y + square, z])
  }
  const place = (i: number, side: number): Point => {
    const [x, y, z] = points[(i + n) % n], [ax, ay] = points[(i - 1 + n) % n], [bx, by] = points[(i + 1) % n], length = Math.hypot(bx - ax, by - ay)
    return [x - (by - ay) / length * side, y + (bx - ax) / length * side, z + .7]
  }
  const level = (z: number) => z > 395 || Math.abs(z - .6 * 545) < 2 ? 'work' : z > 370 ? 'game' : undefined
  for (let i = 0; i < n; i++) {
    const z = points[i][2], flat = [-1, 1].every(d => Math.abs(points[(i + d + n) % n][2] - z) < .5)
    if (!flat) continue
    const g = level(z), c = z < 5 ? '#f3efe2' : z > 395 ? '#fff3d6' : '#e9edf5'
    // Flat puddles, keys and sheets lie a little higher than the desk; the marks stop there.
    if (g === 'game' && Math.abs(z - .7 * 545) > 1) continue
    for (const side of [-1, 1]) {
      if (kinds[i][side < 0 ? 0 : 1] !== 'T') continue
      const line = (k: number) => { const far = edges[k % n]; return side > 0 ? [far - 5, far] : [-far, 5 - far] }
      const [[a, b], [c1, d]] = [line(i), line(i + 1)]
      sketch(g, c).face(place(i, a), place(i + 1, c1), place(i + 1, d), place(i, b))
    }
    const { laptop } = office, onKeys = z > 395 && points[i][1] < laptop.y1 && points[i][0] > laptop.x0 - 40 && points[i][0] < laptop.x1 + 40
    if (i % 26 === 13 && !onKeys) {
      const [tip, back] = [i + 1.6, i - 1].map(k => Math.round(k)), middle = place(i, 0)
      sketch(g, '#ffb52e').face(place(back, -26), place(tip, 0), middle)
      sketch(g, '#ffb52e').face(place(back, 26), middle, place(tip, 0))
    }
  }
}
