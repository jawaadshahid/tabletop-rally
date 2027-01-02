// Draws the Living Room: the baked room from art/living/build_living_art.py, and everything that moves in it, whose models are from
// build_living_things.py. living-effects.ts moves them with the hazards.
// The camera is the shared one (track-camera.ts), and light and fading work as in the Kitchen (kitchen-render.ts).
import { looseBooks } from '../garage/loose-books-view.ts'
import {
  ADDRESS_CLAMP_TO_EDGE, Application, BLEND_NORMAL, BoundingBox, Color, DEVICETYPE_WEBGL2, Entity, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer,
  MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial,
  TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import { roomReflections } from '../reflections.ts'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import envUrl from '../assets/living/living-env.webp?url&no-inline'
import lightUrl from '../assets/living/living-lightmap.webp?url&no-inline'
import shadeUrl from '../assets/living/living-shade.webp?url&no-inline'
import phoneLightUrl from '../assets/living/living-lightmap-phone.webp?url&no-inline'
import phoneShadeUrl from '../assets/living/living-shade-phone.webp?url&no-inline'
import roomUrl from '../assets/living/living-room.glb?url'
import picturesUrl from '../assets/living/living-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/living/living-pictures-phone.glb?url&no-inline'
import '../model-decoder.ts'
import thingsUrl from '../assets/living/living-things.glb?url'
import roadLight from '../assets/living/living-light.json' with { type: 'json' }
import { hazardSounds, hazardVoices } from '../audio.ts'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { changeShader } from '../garage/room-light.ts'
import { roomLines, shadeLift } from '../games/room-look.ts'
import { cameraPitch } from '../isometric.ts'
import type { LivingClock } from './hazards.ts'
import { living } from './living-course.ts'
import type { livingSession, LivingShape } from './living-course.ts'
import { livingEffects } from './living-effects.ts'
import { livingSounds } from './living-sounds.ts'
import { recordPlayer } from './record-player.ts'
import needleUrl from '../assets/living/record-needle.m4a?url&no-inline'
import fastUrl from '../assets/living/record-scratch-fast.m4a?url&no-inline'
import slowUrl from '../assets/living/record-scratch-slow.m4a?url&no-inline'
import { Sketch } from './sketch.ts'

type View = { x: number; y: number; z: number }
type Session = Pick<ReturnType<typeof livingSession>, 'world'> & { hazards: { clock: LivingClock } }
export type LivingPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'> & Partial<Pick<GarageCar, 'lift' | 'slide' | 'vx' | 'vy'>> & { wreck?: { towards: number; angle: number; fade: number } }
/** `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type LivingDrawing = { mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
type Props = Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[]
type Box = Extract<LivingShape, { k: 'box' | 'can' }>
const { track, shapes, clears } = living
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .08
const route = garageCourse(track)
/** Cars never get darker than this, so that nobody loses theirs in a dark corner. */
const carLeast = .8

/** Baked light falls on a surface as if it were smooth, so stone, cloth and wood would look flat wherever the sun does not reach. This tells
 *  each spot where most of its light comes from, the big windows, the fire or one of the two lamps, and lets the relief catch it. */
const reliefLines = [
  { chunk: 'lightmapPS', from: 'void getLightMap() {', to: `
    void leanTo(inout vec3 lean, vec3 lamp, float bright) { vec3 to = lamp - vPositionW; float far = dot(to, to) + .02; lean += to * (bright / (far * sqrt(far))); }
    float reliefLight() {
      #ifdef LIT_NEEDS_NORMAL
        vec3 lean = vec3(.10, .62, .78) * .55;
        leanTo(lean, vec3(-3.95, .32, .0), .85);
        leanTo(lean, vec3(1.78, 1.0, -2.96), .30);
        leanTo(lean, vec3(-3.545, 1.44, -3.1), .42);
        lean = normalize(lean);
        return clamp(1.0 + 1.25 * (dot(dNormalW, lean) - dot(dVertexNormalW, lean)), .45, 1.7);
      #else
        return 1.0;
      #endif
    }
    void getLightMap() {` },
  { chunk: 'lightmapPS', from: 'dLightmap = storedLight(dLightmap);', to: 'dLightmap = storedLight(dLightmap) * reliefLight();' },
] as const

const colourOf = (hex: string) => new Color().fromString(hex)

export async function livingRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  const { support } = session.world
  // Phones have smaller pictures, as in the Garage Shed (On a phone, in art/living/README.md).
  const phone = smallPictures(garageQuality())
  const pictureFile = loadModel<Lent>(app, 'Living Room pictures', phone ? phonePicturesUrl : picturesUrl)
  const [pictures, room, things, lightPicture, shadePicture, envPicture] = await Promise.all([pictureFile, loadModel(app, 'Living Room', roomUrl, pictureFile), loadModel(app, 'Living Room things', thingsUrl), plainPicture(phone ? phoneLightUrl : lightUrl), plainPicture(phone ? phoneShadeUrl : shadeUrl), plainPicture(envUrl)])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const reflections = app.scene.envAtlas = roomReflections(device, panorama)
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun, as strong and warm as office.SUN in art/living/build_living_art.py. It shines twice: on what moves, past everything, and
  // on the room, past only what moves, since the still things' soft shadows are baked.
  const sunshine = (name: string, mask: number, shadowBias: number, normalOffsetBias: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'directional', color: new Color(1, .828, .659), intensity: .85, mask, castShadows: true, shadowType: SHADOW_PCF3_32F,
      shadowResolution: phone ? 1024 : 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias, normalOffsetBias })
    node.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
    app.root.addChild(node)
    return node.light!
  }
  // What only throws a shadow has a layer of its own, which the first light sees and the camera does not.
  const shade = new Layer({ name: 'Shadows only' })
  app.scene.layers.push(shade)
  const sun = sunshine('Sun on what moves', MASK_AFFECT_DYNAMIC, .05, .010)
  sun.layers = [...sun.layers, shade.id]
  const sunOnRoom = sunshine('Sun on the room', MASK_AFFECT_LIGHTMAPPED, 0, 0), inView = new BoundingBox(new Vec3(), new Vec3(1, .4, 1))
  sunOnRoom.shadowBounds = inView

  // Nothing in the room comes nearer the camera than .7 m. The further off its range begins, the finer it can tell two surfaces apart.
  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .4, farClip: 20, clearColor: new Color(.1, .085, .08), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  camera.camera!.layers = camera.camera!.layers.filter(id => id !== LAYERID_SKYBOX)      // the panorama is for reflections only
  app.root.addChild(camera)

  const materialFor = (c: string) => {
    const material = new StandardMaterial()
    material.diffuse = colourOf(c)
    material.useMetalness = true
    material.metalness = 0
    material.gloss = .5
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
  // Something faded is drawn as one clean pane: first only how near it is, then its colour, so just its nearest layer shows.
  const nearest = new StandardMaterial()
  nearest.redWrite = nearest.greenWrite = nearest.blueWrite = nearest.alphaWrite = false
  nearest.blendType = BLEND_NORMAL
  nearest.depthWrite = true
  nearest.update()
  type Part = { instance: MeshInstance; solid: StandardMaterial; glass: StandardMaterial; front: MeshInstance; least: number }
  const fading = new Map<string, Part[]>()
  function fades(g: string, render: RenderComponent, parts: Omit<Part, 'front'>[]) {
    const whole = parts.map(part => {
      const front = new MeshInstance(part.instance.mesh!, nearest, part.instance.node)
      front.drawBucket = 101
      return { ...part, front }
    })
    const node = new Entity('Nearest of ' + render.entity.name, app)
    node.addComponent('render', { meshInstances: whole.map(part => part.front), castShadows: false })
    render.entity.addChild(node)
    for (const { front } of whole) front.visible = false
    fading.set(g, [...fading.get(g) ?? [], ...whole])
  }
  /** What moves on a table goes altogether when that fades, or its ghost would look like something to dodge. */
  function show(node: Entity, mesh: Mesh, material: StandardMaterial, g?: string, castShadows = true) {
    const instance = new MeshInstance(mesh, material)
    node.addComponent('render', { meshInstances: [instance], castShadows })
    if (g) fades(g, node.render!, [{ instance, solid: material, glass: seeThrough(material), least: 0 }])
  }
  function add(name: string, sketch: Sketch, material: StandardMaterial, parent: Entity, g?: string, castShadows = true) {
    const node = new Entity(name, app)
    parent.addChild(node)
    show(node, meshOf(sketch), material, g, castShadows)
  }

  // ---------------------------------------------------------------- the room
  const pictureOf = (name: string, picture: ImageBitmap, format: number) => {
    const texture = new Texture(device, { name, width: picture.width, height: picture.height, format, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(picture)
    return texture
  }
  const lightmap = pictureOf('Living Room light', lightPicture, PIXELFORMAT_RGBA8), shadows = pictureOf('Living Room shadows', shadePicture, PIXELFORMAT_R8)
  // A phone has only the part of a picture that the room uses. Where in the whole picture that was, its own material says.
  const cuts = new Map(pictures.materials.map(({ resource: { diffuseMap, diffuseMapTiling, diffuseMapOffset } }) => [diffuseMap, { size: diffuseMapTiling, from: diffuseMapOffset }]))
  const still = room.instantiateRenderEntity(), looks = new Map<StandardMaterial, StandardMaterial>()
  app.root.addChild(still)
  // The sun comes through the back wall as if it were glass (glass_wall in build_office_art.py).
  const wall = shapes.find(s => s.n === 'Wall.back') as Box, atTheWall = (wall.y + wall.halfY) * metres + .03
  const solid: number[] = [], spot = new Vec3()
  for (const render of still.findComponents('render') as RenderComponent[]) {
    // Each mesh is called "room." and the group it fades with.
    const g = render.entity.name.slice('room.'.length), parts: Omit<Part, 'front'>[] = []
    for (const instance of render.meshInstances ?? []) {
      const material = instance.material as StandardMaterial
      if (!looks.has(material)) {
        material.lightMap = lightmap
        material.lightMapUv = 1
        material.vertexColorGamma = true
        const cut = cuts.get(material.diffuseMap)
        if (cut) {
          material.diffuseMapOffset = material.diffuseMapOffset.clone().mul(cut.size).add(cut.from)
          material.diffuseMapTiling = material.diffuseMapTiling.clone().mul(cut.size)
        }
        for (const map of [material.diffuseMap, material.normalMap, material.metalnessMap]) if (map) map.anisotropy = phone ? 4 : 8
        changeShader(device, material, roomLines)
        changeShader(device, material, reliefLines)
        material.setParameter('gamesShade', shadows)
        material.update()
        const glass = seeThrough(material)
        glass.setParameter('gamesShade', shadows)
        looks.set(material, glass)
      }
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      const at: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
      instance.mesh!.getPositions(at)
      const whole = instance.mesh!.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      instance.mesh!.getIndices(order)
      // Whether a triangle belongs is settled before it is added. Taking it off the end again is slow in Safari, which copies the whole list.
      for (let k = 0; k < order.length; k += 3) {
        const [a, b, c] = [order[k], order[k + 1], order[k + 2]].map(i => where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)))
        if (Math.max(a.z, b.z, c.z) >= atTheWall) solid.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      }
      parts.push({ instance, solid: material, glass: looks.get(material)!, least: faded })
    }
    if (g) fades(g, render, parts)
  }
  { // The room's shade on what moves: never seen itself, and in pieces, so that each frame only deals with those near the car.
    const cells = new Map<string, number[]>(), unseen = new StandardMaterial(), piece = 1.1
    unseen.update()
    for (let i = 0; i < solid.length; i += 9) {
      const key = [0, 2].map(k => Math.floor((solid[i + k] + solid[i + 3 + k] + solid[i + 6 + k]) / 3 / piece)).join(), cell = cells.get(key) ?? []
      if (!cell.length) cells.set(key, cell)
      for (let k = 0; k < 9; k++) cell.push(solid[i + k])
    }
    const node = new Entity('Room shadows', app)
    node.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: [...cells.values()].map(cell => {
      const mesh = new Mesh(device)
      mesh.setPositions(cell)
      mesh.update()
      return new MeshInstance(mesh, unseen)
    }) })
    app.root.addChild(node)
  }

  // ---------------------------------------------------------------- what hides a car fades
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
  let hidden = new Set<string>()
  const isHidden = (g: string) => hidden.has(g)
  /** How far each group has faded, 0 to 1: it takes a fifth of a second either way, so that nothing pops. */
  const fadedBy = new Map<string, number>(), fadeTime = 200
  let fadedAt = -Infinity
  function fadeWhatHides(cars: View[]) {
    hidden = new Set([...hiding.filter(r => r.g && cars.some(car => hides(r, car))).map(r => r.g!),
      ...clears.filter(c => cars.some(car => Math.abs(car.x - c.x) < c.halfX && Math.abs(car.y - c.y) < c.halfY && car.z > c.z0 && car.z < c.z1)).map(c => c.g)])
    const now = performance.now(), step = (now - fadedAt) / fadeTime
    fadedAt = now
    for (const [g, parts] of fading) {
      const goal = isHidden(g) ? 1 : 0, was = fadedBy.get(g) ?? 0
      if (goal === was && (goal === 0 || step < 100)) continue
      const by = goal > was ? Math.min(goal, was + step) : Math.max(goal, was - step)
      fadedBy.set(g, by)
      for (const { instance, solid, glass, front, least } of parts) {
        instance.material = by ? glass : solid
        instance.drawBucket = by ? 100 : 127
        front.visible = by > 0
        if (by) instance.setParameter('material_opacity', solid.opacity * (1 - (1 - least) * by * by * (3 - 2 * by)))
        else instance.deleteParameter('material_opacity')
      }
    }
  }

  // ---------------------------------------------------------------- loose things
  const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
  function place(entity: Entity, x: number, y: number, z: number, heading = 0, tilt = 0, lean = 0) {
    entity.setPosition(x * metres, z * metres, y * metres)
    yaw.setFromAxisAngle(Vec3.UP, -heading * deg)
    pitch.setFromAxisAngle(Vec3.FORWARD, -tilt * deg)
    roll.setFromAxisAngle(Vec3.RIGHT, lean * deg)
    entity.setRotation(yaw.mul(pitch).mul(roll))
  }
  const thing = (name: string, g: string | undefined, ...parts: [string | StandardMaterial, (sketch: Sketch) => void][]) => {
    const node = new Entity(name, app)
    app.root.addChild(node)
    for (const [c, make] of parts) {
      const sketch = new Sketch()
      make(sketch)
      if (typeof c === 'string') add(name, sketch, materialFor(c), node, g)
      else add(name, sketch, c, node, g, false)
    }
    return node
  }
  // Each model is taken out of the file once and copied for as many as there are.
  const models = new Map((things.instantiateRenderEntity().findComponents('render') as RenderComponent[]).map(render => [render.entity.name, render.meshInstances!]))
  function model(name: string) {
    const from = models.get(name)
    if (!from) throw new Error('No model called ' + name)
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: from.map(one => new MeshInstance(one.mesh!, one.material as StandardMaterial)), castShadows: true })
    app.root.addChild(node)
    return node
  }
  const kinds: Record<string, (i: number) => string> = { Popcorn: i => 'popcorn_' + i % 2, Wool: i => 'wool_' + i }
  const books = looseBooks(app, track, metres)
  const loose = new Map(track.loose.map(item => {
    const [kind, i] = item.name.split('.'), book = books.get(item.name)
    if (book) return [item.name, book]
    return [item.name, model(kinds[kind](Number(i)))]
  }))

  const effects = livingEffects(app, living.hazards, { thing, model, place })

  // ---------------------------------------------------------------- the cars
  const cars = chosen.map((_, i) => {
    const node = new Entity('Car ' + (i + 1), app)
    app.root.addChild(node)
    return { node, body: undefined as Entity | undefined, painted: [] as StandardMaterial[], foot: contactShadow(app, 'Car', { halfX: 19, halfY: 9, round: 4 }, metres), lit: [1, 1, 1], shone: [0, 0, 0], fresh: true }
  })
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
    car.shone.fill(0)
    car.node.addChild(car.body = next)
  }
  await Promise.all(chosen.map((model, i) => setCar(i, model)))
  // Each car's tyre marks lie on the level that car is on.
  const heights = cars.map(() => 0), trails = cars.map((_, i) => driftEffects(app, (x, y) => support(x, y, heights[i]), metres))
  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3()
  const orbit = Math.atan2(toCamera[1], toCamera[0]), offset = new Vec3()
  let width = 0, height = 0
  canvas.dataset.course = 'living'
  const voices = hazardVoices(), sounds = livingSounds(living.hazards, hazardSounds(), voices)
  const deck = recordPlayer(living.hazards.record, voices, { fast: fastUrl, slow: slowUrl, needle: needleUrl })
  let playedTo: number | undefined

  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  function draw(view: View, poses: (LivingPose | undefined)[], props: Props, scene: LivingDrawing = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { mine, shared, identify, effect } = scene, { clock } = session.hazards
    const seen = poses.filter(pose => !!pose), own = shared || mine === undefined ? undefined : poses[mine], watched = own ? [own] : seen
    for (const [i, car] of cars.entries()) {
      const pose = poses[i], { node, foot, lit, shone } = car
      node.enabled = !!pose && (pose.wreck?.fade ?? 1) > .3
      foot.enabled = node.enabled && !pose!.wreck && pose!.phase === 'surface' && !(pose!.lift ?? 0)
      if (pose) heights[i] = pose.z
      trails[i]([pose])
      if (!pose) {
        car.fresh = true
        continue
      }
      place(node, pose.x, pose.y, pose.z + (pose.lift ?? 0), pose.heading, pose.pitch, pose.roll)
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
      place(foot, pose.x, pose.y, pose.z + .5, pose.heading)
      // Cars take the soft light of wherever they are: warm by the fire and the lamps, dim in the corners.
      const here = roadLight.light[Math.round(route.locate(pose.x, pose.y, pose.z).sample / roadLight.every) % roadLight.light.length]
      const lift = 1 + shadeLift * Math.exp(-(.3 * here[0] + .6 * here[1] + .1 * here[2]) / .35)
      lit.forEach((now, k) => { lit[k] = now + (Math.max(carLeast, here[k] * lift) - now) * (car.fresh ? 1 : .08) })
      car.fresh = false
      if (lit.some((now, k) => Math.abs(now - shone[k]) > .015)) {
        lit.forEach((now, k) => { shone[k] = now })
        for (const material of car.painted) {
          material.ambient = new Color(...shone as [number, number, number])
          material.update()
        }
      }
    }
    fadeWhatHides(watched)
    // The song bends under this driver's own car, whatever the picture shows, and under nobody else's.
    deck.step(mine === undefined ? undefined : poses[mine], playedTo === undefined ? 0 : Math.max(0, Math.min(.1, clock.time - playedTo)))
    playedTo = clock.time
    effects.draw(clock, watched, seen, deck)
    sounds(clock, view, poses)
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      node.enabled = !item.fallen && item.z0 > -50
      if (!node.enabled) continue
      place(node, item.x, item.y, item.z0, item.heading)
    }

    camera.camera!.fov = trackFov(w, h, shared ?? false, effect?.zoom)
    const angle = orbit + (effect?.orbit ?? 0)
    offset.set(Math.cos(cameraPitch) * Math.cos(angle), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(angle)).mulScalar(distance)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    camera.lookAt(focus)
    inView.center.set(focus.x, focus.y - .3, focus.z)
    sunOnRoom.shadowBounds = inView
    app.render()
    if (identify) {
      const screen = camera.camera!.worldToScreen(focus.set(identify.x * metres, identify.z * metres + .045, identify.y * metres), eye, w, h)
      if (screen.z > 0 && screen.x > 12 && screen.x < w - 12 && screen.y > 16 && screen.y < h) return { x: screen.x, y: screen.y }
    }
  }
  /** Milliseconds a picture takes with the graphics chip made to finish each one, in the slowest state of every place. */
  function measure(view: View, pose: LivingPose, props: Props, times = 90) {
    const { gl } = device as unknown as { gl: WebGL2RenderingContext }, pixel = new Uint8Array(4), took: number[] = []
    for (let i = 0; i < times; i++) {
      const from = performance.now()
      draw(view, [pose], props)
      // From the canvas itself: the engine's own picture has several samples a dot, which cannot be read, so nothing would wait.
      const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      gl.bindFramebuffer(gl.FRAMEBUFFER, bound)
      if (gl.getError()) throw new Error('The graphics chip was not waited for')
      took.push(performance.now() - from)
    }
    return took.slice(20).sort((a, b) => a - b)[Math.floor((times - 20) / 2)]
  }
  // Building a shader stops the game for a moment on a phone, so everything is drawn once before the first lap, solid and faded.
  {
    const all = (app.root.findComponents('render') as RenderComponent[]).flatMap(c => c.meshInstances ?? []), culled = all.map(i => i.cull)
    const off = (app.root.find((e: unknown) => e instanceof Entity && !e.enabled) as Entity[]).filter(e => !!e.render)
    for (const node of off) node.enabled = true
    for (const instance of all) instance.cull = false
    app.render()
    for (const { instance, glass, front } of [...fading.values()].flat()) {
      instance.material = glass
      instance.setParameter('material_opacity', .5)
      front.visible = true
    }
    app.render()
    for (const { instance, solid, front } of [...fading.values()].flat()) {
      instance.material = solid
      instance.deleteParameter('material_opacity')
      front.visible = false
    }
    all.forEach((instance, i) => { instance.cull = culled[i] })
    for (const node of off) node.enabled = false
  }
  forgetPictures(app)
  return { draw, setCar, measure, app }
}

type Lent = { materials: { resource: StandardMaterial }[] }
type Kit = { instantiateRenderEntity(): Entity }
/** A picture whose numbers must reach the GPU untouched: no colour management, no premultiplied alpha. */
const plainPicture = async (url: string) => createImageBitmap(await download(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
const roofs = () => shapes.filter((s): s is Box & LivingShape => !!s.roof && s.k === 'box')
