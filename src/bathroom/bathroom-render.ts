// Draws the Bathroom preview: the room from Blender (bathroom-art.ts), its water and hazards, and the car. The camera is the shared one (desk-drop-camera.ts); the cars are the Garage Shed's.
import {
  Application, Asset, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, GAMMA_SRGB, Mesh, MeshInstance,
  PIXELFORMAT_RGBA8, Quat, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import envUrl from '../assets/bathroom/bathroom-env.webp?url&no-inline'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { cameraPitch } from '../isometric.ts'
import { bathroom } from './bathroom-course.ts'
import type { bathroomSession, BathroomShape } from './bathroom-course.ts'
import { bathroomArt } from './bathroom-art.ts'
import { hazardRenderer } from './hazard-render.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
type Session = ReturnType<typeof bathroomSession>
type Box = Extract<BathroomShape, { k: 'box' | 'can' }>
const { track, shapes } = bathroom
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres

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

export async function bathroomRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel, session: Session, water = true) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  const { support } = session.world

  // Light: a window's sun with shadows, and a soft fill.
  app.scene.ambientLight = new Color(.85, .88, .98)
  const sun = new Entity('Sun', app)
  sun.addComponent('light', { type: 'directional', color: new Color(1, .968, .92), intensity: 1.75, castShadows: true, shadowType: SHADOW_PCF3_32F,
    shadowResolution: 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: .25, normalOffsetBias: .04 })
  sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
  app.root.addChild(sun)

  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.13, .14, .17), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  app.root.addChild(camera)

  // The room all round, for what shines and for the soft light on what moves.
  const picture = await createImageBitmap(await (await fetch(envUrl)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const panorama = new Texture(device, { width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(picture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 128 }), reflections = EnvLighting.generateAtlas(lighting, { size: 512 })
  lighting.destroy()
  panorama.destroy()
  const art = await bathroomArt(app, sun, reflections)

  const materialFor = (c: string) => {
    const material = new StandardMaterial()
    material.diffuse = colourOf(c)
    material.useSkybox = false
    material.gloss = .3
    material.specular = new Color(.04, .04, .04)
    material.update()
    return material
  }
  const meshOf = (sketch: Sketch) => {
    const mesh = new Mesh(device)
    mesh.setPositions(sketch.positions)
    mesh.setNormals(sketch.normals)
    mesh.update()
    return mesh
  }
  function add(name: string, sketch: Sketch, material: StandardMaterial, parent: Entity) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(meshOf(sketch), material)], castShadows: true })
    parent.addChild(node)
  }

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
  // ---------------------------------------------------------------- loose things and the car
  const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
  function place(entity: Entity, x: number, y: number, z: number, heading = 0, tilt = 0, lean = 0) {
    entity.setPosition(x * metres, z * metres, y * metres)
    yaw.setFromAxisAngle(Vec3.UP, -heading * deg)
    pitch.setFromAxisAngle(Vec3.FORWARD, -tilt * deg)
    roll.setFromAxisAngle(Vec3.RIGHT, lean * deg)
    entity.setRotation(yaw.mul(pitch).mul(roll))
  }
  const thing = (name: string, ...parts: [string, (sketch: Sketch) => void][]) => {
    const node = new Entity(name, app)
    app.root.addChild(node)
    for (const [c, make] of parts) {
      const sketch = new Sketch()
      make(sketch)
      add(name, sketch, materialFor(c), node)
    }
    return node
  }
  const loose = new Map(track.loose.map((item, i) => {
    const node = art.things.get(i % 3 ? 'Ear bud' : 'Ear bud blue')!.clone()
    app.root.addChild(node)
    return [item.name, node]
  }))
  for (const name of ['Ear bud', 'Ear bud blue']) art.things.get(name)!.enabled = false

  const showHazards = water ? hazardRenderer(app, thing, place, session.hazards, art.things) : undefined

  // ---------------------------------------------------------------- the car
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
  canvas.dataset.course = 'bathroom'

  function draw(view: View, pose: GarageCar, props: LooseProp[]) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const under = hiding.some(r => hides(r, pose))
    art.fade(under)
    showHazards?.(performance.now() / 1000, pose, under)
    // A float gives under the car.
    place(car, pose.x, pose.y, pose.z + (pose.lift ?? 0) - session.hazards.dipAt(pose) * 8, pose.heading, pose.pitch, pose.roll)
    if (pose.wreck) {
      over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
      car.setRotation(over.mul(car.getRotation()))
    }
    car.enabled = (pose.wreck?.fade ?? 1) > .3
    markHeight = pose.z
    marks([pose])
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      node.enabled = !item.fallen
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

const roofs = () => shapes.filter((s): s is Box & BathroomShape => !!s.roof && s.k === 'box')
