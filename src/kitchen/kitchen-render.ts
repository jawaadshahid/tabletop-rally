// Draws the Kitchen preview with plain coloured shapes: no textures and no baked light, so the layout can change
// freely. The camera is the shared one (desk-drop-camera.ts); the cars are the Garage Shed's.
import {
  Application, Asset, BLEND_NORMAL, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, GAMMA_SRGB, Mesh, MeshInstance,
  PIXELFORMAT_RGBA8, Quat, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import envUrl from '../assets/garage/garage-car-env.webp?url&no-inline'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { cameraPitch } from '../isometric.ts'
import { kitchen } from './kitchen-course.ts'
import type { kitchenSession, KitchenShape } from './kitchen-course.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
type Session = ReturnType<typeof kitchenSession>
type Box = Extract<KitchenShape, { k: 'box' | 'can' }>
const { track, shapes, clears } = kitchen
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
  ball(r: number) {
    const at = (i: number, j: number): Point => {
      const up = Math.PI * i / 12, round = Math.PI * j / 12
      return [r * Math.sin(up) * Math.cos(round), r * Math.sin(up) * Math.sin(round), r * Math.cos(up)]
    }
    for (let i = 0; i < 12; i++) for (let j = 0; j < 24; j++) {
      if (i === 11) this.face(at(i, j), at(i + 1, j), at(i, j + 1))
      else this.face(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
    }
  }
}

export async function kitchenRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel, session: Session) {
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
  const hiding = roofs()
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
  let hidden = new Set<string>(), fadedAt = -Infinity
  const fadedBy = new Map<string, number>()
  const isHidden = (g: string) => hidden.has(g)
  function fadeWhatHides(car: View) {
    hidden = new Set([...hiding.filter(r => r.g && hides(r, car)).map(r => r.g!),
      ...clears.filter(c => Math.abs(car.x - c.x) < c.halfX && Math.abs(car.y - c.y) < c.halfY && car.z > c.z0 && car.z < c.z1).map(c => c.g)])
    // A quarter of a second either way, so that nothing pops.
    const now = performance.now(), step = (now - fadedAt) / 250
    fadedAt = now
    for (const [g, parts] of fading) {
      const was = fadedBy.get(g) ?? 0, goal = isHidden(g) ? 1 : 0, by = goal > was ? Math.min(goal, was + step) : Math.max(goal, was - step)
      if (by === was) continue
      fadedBy.set(g, by)
      for (const { instance, solid, glass } of parts) {
        instance.material = by ? glass : solid
        glass.opacity = 1 - (1 - faded) * by * by * (3 - 2 * by)
        glass.update()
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
  canvas.dataset.course = 'kitchen'

  function draw(view: View, pose: GarageCar, props: LooseProp[]) {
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
const roofs = () => shapes.filter((s): s is Box & KitchenShape => !!s.roof && s.k === 'box')
