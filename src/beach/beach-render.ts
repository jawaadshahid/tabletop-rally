// Draws the Beach preview: what stands still (beach-look.ts), what moves (beach-things.ts) and the cars. The camera is the shared one
// (track-camera.ts); the cars are the Garage Shed's.
import { looseBooks } from '../garage/loose-books-view.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import {
  Application, BLEND_NORMAL, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, GAMMA_SRGB, MASK_AFFECT_DYNAMIC, Mesh, MeshInstance,
  PIXELFORMAT_RGBA8, Quat, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import envUrl from '../assets/beach/beach-env.webp?url&no-inline'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { drawEverything } from '../garage/warm-up.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { cameraPitch } from '../isometric.ts'
import { beach } from './beach-course.ts'
import type { beachSession } from './beach-course.ts'
import { beachLook, sunColour, sunPower } from './beach-look.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
import { beachSounds } from './beach-sounds.ts'
import { beachThings } from './beach-things.ts'
import { boardAt } from './hazards.ts'
import type { BeachClock } from './hazards.ts'
import { Sketch } from './sketch.ts'

type View = { x: number; y: number; z: number }
type Session = Pick<ReturnType<typeof beachSession>, 'world'>
export type BeachPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'> & Partial<Pick<GarageCar, 'lift' | 'slide' | 'vx' | 'vy'>> & { wreck?: { towards: number; angle: number; fade: number } }
/** `mine` is whose view it is. */
/** A loose thing: where it is and which way round. */
export type BeachLoose = { name: string; x: number; y: number; z0: number; heading: number; fallen: boolean }
export type BeachDrawing = { props?: readonly BeachLoose[]; mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
const { track } = beach
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .07, fadeTime = 200

const colourOf = (hex: string) => new Color().fromString(hex)

export async function beachRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  const { support } = session.world

  // Light: the sun of a summer's afternoon with shadows, and the soft fill of open sky and bright sand.
  app.scene.ambientLight = new Color(.84, .82, .79)
  // Pale sand in full sun is the brightest thing in any of the game's places: the camera stops down for it, as one would on a beach.
  app.scene.exposure = Number(new URLSearchParams(location.search).get('exposure')) || .62
  const sun = new Entity('Sun', app)
  sun.addComponent('light', { type: 'directional', color: sunColour, intensity: sunPower, mask: MASK_AFFECT_DYNAMIC, castShadows: true, shadowType: SHADOW_PCF3_32F,
    shadowResolution: smallPictures(garageQuality()) ? 1024 : 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: .05, normalOffsetBias: .01 })
  sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
  app.root.addChild(sun)

  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.62, .55, .40), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  app.root.addChild(camera)

  // The sky, for what mirrors it.
  const picture = await createImageBitmap(await download(envUrl), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const panorama = new Texture(device, { width: picture.width, height: picture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(picture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 128 }), reflections = EnvLighting.generateAtlas(lighting, { size: 512 })
  lighting.destroy()
  panorama.destroy()

  const materialFor = (c: string) => {
    const material = new StandardMaterial()
    const { r, g, b } = colourOf(c)
    material.diffuse = new Color(r * .8, g * .8, b * .8)      // plain colours are too bright for this sun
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
  function add(name: string, sketch: Sketch, material: StandardMaterial, parent: Entity) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(meshOf(sketch), material)], castShadows: true })
    parent.addChild(node)
  }
  const { frame, fading } = await beachLook(app, sun)

  // ---------------------------------------------------------------- what moves
  const toCamera = [Math.cos(cameraPitch) * Math.SQRT1_2, Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch)] as const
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
  const things = await beachThings({ app, thing, place, sky: reflections, seeThrough: (node, opacity) => {
    for (const render of node.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) {
      const glass = seeThrough(instance.material as StandardMaterial)
      glass.opacity = opacity
      glass.depthWrite = false
      glass.update()
      instance.material = glass
      instance.castShadows = false
    }
  } })

  const sounds = beachSounds(beach.hazards, hazardSounds(), hazardVoices())

  // ---------------------------------------------------------------- the cars
  // What lies loose: books, and shells and pebbles half sunk in the sand.
  const loose = looseBooks(app, track, metres, material => { material.useSkybox = false; material.useMetalness = false; material.gloss = .25; material.specular = new Color(.04, .04, .04); material.diffuse = new Color(.8, .8, .8) })
  for (const item of track.loose as (GarageTrack['loose'][number] & { c: string })[]) {
    if (loose.has(item.name)) continue
    const node = new Entity(item.name, app), stone = new Entity(item.name, app)
    stone.addComponent('render', { type: 'sphere', material: materialFor(item.c) })
    stone.setLocalScale(item.halfX * 2 * metres, item.top * 2 * metres, item.halfY * 2 * metres)
    node.addChild(stone)
    app.root.addChild(node)
    loose.set(item.name, node)
  }
  for (const { name, x, y, z, heading } of track.loose) place(loose.get(name)!, x, y, z, heading)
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

  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3()
  const orbit = Math.atan2(toCamera[1], toCamera[0]), offset = new Vec3()
  let width = 0, height = 0
  const drove = cars.map(() => ({ x: 0, y: 0 }))
  canvas.dataset.course = 'beach'

  // Building a shader stops the game for a moment, and on a phone for up to half a second. So everything is drawn once behind the loading
  // screen, wherever it is, solid and then see-through: whatever comes into view later is ready.
  async function warm() {
    const { x, y } = track.start, was = app.root.children.length
    // Tyre marks share their shader with these, laid out of sight.
    const marks = driftEffects(app, () => ({ height: -200 }), metres), laid = app.root.children[was] as Entity
    for (let step = 0; step < 3; step++) {
      marks([{ x: x + step * 6, y, z: -200, heading: 0, phase: 'surface', slide: 1 }])
      await new Promise(resolve => setTimeout(resolve, 40))
    }
    camera.setPosition(focus.set(x * metres, 0, y * metres).add(offset.set(0, distance, .01)))
    camera.lookAt(focus.set(x * metres, 0, y * metres))
    frame(focus, camera.getPosition(), 0)
    const everything = () => drawEverything(app, camera.camera!, sun.light!)
    // What glows by itself takes a setting from whatever was drawn before it: whether the first sun reaches that (the engine never clears
    // it). So each is made both ways, as in the Home Office, or some would be built again on the road.
    const glowing = new Set((app.root.findComponents('render') as RenderComponent[]).flatMap(c => c.meshInstances ?? []).map(i => i.material)
      .filter((m): m is StandardMaterial => m instanceof StandardMaterial && !m.useLighting))
    for (const gone of [true, false]) {
      for (const { instance, solid, glass } of fading) {
        instance.material = gone ? glass : solid
        if (gone) instance.setParameter('material_opacity', .5)
        else instance.deleteParameter('material_opacity')
      }
      everything()
    }
    for (const reached of [0, 1]) {
      for (const material of glowing) {
        material.onUpdateShader = options => {
          options.litOptions.lightMaskDynamic = reached
          return options
        }
        material.clearVariants()
      }
      everything()
    }
    laid.destroy()
  }
  await warm()

  const grounded = (pose: BeachPose) => pose.phase === 'surface' || pose.phase === 'landed'
  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  function draw(view: View, poses: (BeachPose | undefined)[], clock: BeachClock, { props, mine, shared, identify, effect }: BeachDrawing = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const seen = poses.filter(pose => !!pose), own = shared || mine === undefined ? undefined : poses[mine]
    for (const [i, { node }] of cars.entries()) {
      const pose = poses[i]
      node.enabled = !!pose && (pose.wreck?.fade ?? 1) > .3
      if (pose) heights[i] = pose.z
      trails[i]([pose])
      if (!pose) continue
      // Over boards it shakes, nose and then tail: only to be seen, and not while it stands.
      const board = grounded(pose) ? boardAt(beach.hazards, pose) : undefined, moving = Math.min(1, Math.hypot(pose.x - drove[i].x, pose.y - drove[i].y) / 2.5)
      drove[i] = { x: pose.x, y: pose.y }
      const shake = board ? Math.sin(board.at * 2 * Math.PI) * moving * (board.loose ? 1 : .6) : 0
      place(node, pose.x, pose.y, pose.z + (pose.lift ?? 0) + Math.abs(shake) * .7, pose.heading, pose.pitch + shake * .035, pose.roll + (board?.loose ? shake * .03 * (Math.sin(Math.floor(board.at) * 12.9898) > 0 ? 1 : -1) : 0))
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
    }
    for (const { name, x, y, z0, heading, fallen } of props ?? []) {
      const node = loose.get(name)
      if (!node) continue
      node.enabled = !fallen
      place(node, x, y, z0, heading)
    }
    things(clock, poses)
    const heard = mine === undefined ? seen.length === 1 ? seen[0] : undefined : poses[mine]
    sounds(clock, view, heard && grounded(heard) ? heard : undefined)
    camera.camera!.fov = trackFov(w, h, shared ?? false, effect?.zoom)
    const angle = orbit + (effect?.orbit ?? 0)
    offset.set(Math.cos(cameraPitch) * Math.cos(angle), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(angle)).mulScalar(distance)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    camera.lookAt(focus)
    frame(focus, camera.getPosition(), clock.time, poses.map(pose => pose && grounded(pose) ? { x: pose.x * metres, y: pose.y * metres, z: pose.z * metres } : undefined))
    app.render()
    if (identify) {
      const screen = camera.camera!.worldToScreen(focus.set(identify.x * metres, identify.z * metres + .045, identify.y * metres), eye, w, h)
      if (screen.z > 0 && screen.x > 12 && screen.x < w - 12 && screen.y > 16 && screen.y < h) return { x: screen.x, y: screen.y }
    }
  }
  forgetPictures(app)
  return { draw, setCar, app }
}
