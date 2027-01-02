// Draws the Bathroom: the room from Blender (bathroom-art.ts), its water and hazards, and the cars. The camera is the shared one (track-camera.ts); the cars are the Garage Shed's.
import {
  Application, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, GAMMA_SRGB, PIXELFORMAT_RGBA8,
  Quat, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import envUrl from '../assets/bathroom/bathroom-env.webp?url&no-inline'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import { paintTracks } from '../garage/paint-tracks.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { cameraPitch } from '../isometric.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
import { bathroomSounds } from './bathroom-sounds.ts'
import { bathroom } from './bathroom-course.ts'
import type { bathroomSession, BathroomShape } from './bathroom-course.ts'
import { bathroomArt } from './bathroom-art.ts'
import { hazardRenderer } from './hazard-render.ts'
import { inPaste } from './hazards.ts'

type View = { x: number; y: number; z: number }
type Session = Pick<ReturnType<typeof bathroomSession>, 'world' | 'hazards'>
export type BathroomPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'> & Partial<Pick<GarageCar, 'lift' | 'slide' | 'vx' | 'vy'>> & { wreck?: { towards: number; angle: number; fade: number } }
/** `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type BathroomDrawing = { mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
type Box = Extract<BathroomShape, { k: 'box' | 'can' }>
const { track, shapes } = bathroom
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres

export async function bathroomRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session, water = true) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  const { support } = session.world

  // Light: a window's sun with shadows, and a soft fill.
  app.scene.ambientLight = new Color(.85, .88, .98)
  const sun = new Entity('Sun', app)
  sun.addComponent('light', { type: 'directional', color: new Color(1, .968, .92), intensity: 1.75, castShadows: true, shadowType: SHADOW_PCF3_32F,
    shadowResolution: smallPictures(garageQuality()) ? 1024 : 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: .25, normalOffsetBias: .04 })
  sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
  app.root.addChild(sun)

  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.13, .14, .17), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  app.root.addChild(camera)

  // The room all round, for what shines and for the soft light on what moves.
  const picture = await createImageBitmap(await download(envUrl), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const panorama = new Texture(device, { width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(picture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 128 }), reflections = EnvLighting.generateAtlas(lighting, { size: 512 })
  lighting.destroy()
  panorama.destroy()
  const art = await bathroomArt(app, sun, reflections)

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
  const loose = new Map(track.loose.map((item, i) => {
    const node = art.things.get(i % 3 ? 'Ear bud' : 'Ear bud blue')!.clone()
    app.root.addChild(node)
    return [item.name, node]
  }))
  for (const name of ['Ear bud', 'Ear bud blue']) art.things.get(name)!.enabled = false

  const showHazards = water ? hazardRenderer(app, place, session.hazards, art.things, reflections) : undefined

  // ---------------------------------------------------------------- the cars
  const cars = chosen.map((_, i) => {
    const node = new Entity('Car ' + (i + 1), app)
    app.root.addChild(node)
    return { node, body: undefined as Entity | undefined, painted: [] as StandardMaterial[] }
  })
  type Kit = { instantiateRenderEntity(): Entity }
  const kits = new Map<string, Promise<Kit>>()
  /** Give a driver another car, on the spot. */
  async function setCar(i: number, model: GarageCarModel) {
    if (!kits.has(model.model)) kits.set(model.model, loadModel(app, model.name, model.model))
    const kit = await kits.get(model.model)!.catch(error => { kits.delete(model.model); throw error })
    const car = cars[i], next = kit.instantiateRenderEntity(), copies = new Map<StandardMaterial, StandardMaterial>()
    next.setLocalScale(carScale, carScale, carScale)
    for (const render of next.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        const from = instance.material as StandardMaterial, material = copies.get(from) ?? from.clone()
        if (!copies.has(from)) {
          copies.set(from, material)
          if (material.name === 'Paint') material.diffuse = new Color((model.tint >> 16 & 255) / 255, (model.tint >> 8 & 255) / 255, (model.tint & 255) / 255)
          material.envAtlas = reflections
          material.reflectivity = .5
          material.update()
        }
        instance.material = material
        // Lamps, slats and what is underneath add nothing to its shadow, and each costs a call for either sun.
        instance.castShadows = !/lines|lamp|louvre|vent|grille|slats|mesh|rim|wheel|exhaust|silencer|suspension|ribs|strips|intakes/i.test(instance.node.name)
      }
    }
    car.body?.destroy()
    car.painted.forEach(material => material.destroy())
    car.painted = [...copies.values()]
    car.node.addChild(car.body = next)
  }
  await Promise.all(chosen.map((model, i) => setCar(i, model)))

  // Each car's tyre marks lie on the level that car is on.
  const heights = cars.map(() => 0), trails = cars.map((_, i) => driftEffects(app, (x, y) => support(x, y, heights[i]), metres))
  // Toothpaste comes off on the tyres, as paint does in the Garage Shed.
  const pasty: typeof support = (x, y, z, reach) => {
    const on = support(x, y, z, reach)
    return on && inPaste(bathroom.hazards, x, y, on.height) ? { ...on, paint: [.80, .92, .90] } : on
  }
  const prints = paintTracks(app, () => [1, 1, 1], pasty, metres, cars.length)
  /** Above this a car is on the vanity or the shelf, among the hazards there. */
  const { brush, shaver, paste, sink } = bathroom.hazards, upThere = Math.min(brush.z, shaver.z, paste.gel.z, sink.z) - 20

  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3()
  const orbit = Math.atan2(toCamera[1], toCamera[0]), offset = new Vec3()
  let width = 0, height = 0
  canvas.dataset.course = 'bathroom'
  const sounds = bathroomSounds(bathroom.hazards, hazardSounds(), hazardVoices())

  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  function draw(view: View, poses: (BathroomPose | undefined)[], props: Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[], scene: BathroomDrawing = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { mine, shared, identify, effect } = scene
    const seen = poses.filter(pose => !!pose), own = shared || mine === undefined ? undefined : poses[mine], watched = own ? [own] : seen
    const under = hiding.some(r => watched.some(pose => hides(r, pose)))
    art.fade(under)
    // What is on the vanity goes with it, unless someone in this view is up there and has to dodge it.
    showHazards?.(performance.now() / 1000, seen, under && !watched.some(pose => pose.z > upThere))
    sounds(session.hazards.clock, session.hazards.splashes, view)
    for (const [i, { node }] of cars.entries()) {
      const pose = poses[i]
      node.enabled = !!pose && (pose.wreck?.fade ?? 1) > .3
      if (pose) heights[i] = pose.z
      trails[i]([pose])
      if (!pose) continue
      // A bath toy gives under the car.
      place(node, pose.x, pose.y, pose.z + (pose.lift ?? 0) - session.hazards.dipAt(pose) * 8, pose.heading, pose.pitch, pose.roll)
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
    }
    prints(poses, under && !watched.some(pose => pose.z > upThere) ? 0 : 1)
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      node.enabled = !item.fallen
      if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
    }

    camera.camera!.fov = trackFov(w, h, shared ?? false, effect?.zoom)
    const angle = orbit + (effect?.orbit ?? 0)
    offset.set(Math.cos(cameraPitch) * Math.cos(angle), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(angle)).mulScalar(distance)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    camera.lookAt(focus)
    app.render()
    if (identify) {
      const screen = camera.camera!.worldToScreen(focus.set(identify.x * metres, identify.z * metres + .045, identify.y * metres), eye, w, h)
      if (screen.z > 0 && screen.x > 12 && screen.x < w - 12 && screen.y > 16 && screen.y < h) return { x: screen.x, y: screen.y }
    }
  }
  // Building a shader stops the game for a moment on a phone, so everything is drawn once before the first lap, solid and faded.
  {
    const all = (app.root.findComponents('render') as RenderComponent[]).flatMap(c => c.meshInstances ?? []), culled = all.map(i => i.cull)
    const off = (app.root.find((e: unknown) => e instanceof Entity && !e.enabled) as Entity[]).filter(e => !!e.render)
    for (const node of off) node.enabled = true
    for (const instance of all) instance.cull = false
    app.render()
    art.fade(true, true)
    app.render()
    art.fade(false, true)
    all.forEach((instance, i) => { instance.cull = culled[i] })
    for (const node of off) node.enabled = false
  }
  forgetPictures(app)
  return { draw, setCar, app }
}

const roofs = () => shapes.filter((s): s is Box & BathroomShape => !!s.roof && s.k === 'box')
