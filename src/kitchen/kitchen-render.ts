// Draws the Kitchen: the baked room from art/kitchen/build_kitchen_art.py, and everything that moves in it, whose models are from
// build_kitchen_things.py. kitchen-effects.ts moves them with the hazards.
// The camera is the shared one (track-camera.ts), and light and fading work as in the home office (office-render.ts).
import {
  ADDRESS_CLAMP_TO_EDGE, Application, Asset, BLEND_NORMAL, BoundingBox, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer,
  MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial,
  TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import envUrl from '../assets/kitchen/kitchen-env.webp?url&no-inline'
import lightUrl from '../assets/kitchen/kitchen-lightmap.webp?url&no-inline'
import shadeUrl from '../assets/kitchen/kitchen-shade.webp?url&no-inline'
import roomUrl from '../assets/kitchen/kitchen-room.glb?url'
import '../model-decoder.ts'
import thingsUrl from '../assets/kitchen/kitchen-things.glb?url'
import roadLight from '../assets/kitchen/kitchen-light.json' with { type: 'json' }
import { hazardSounds, hazardVoices } from '../audio.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import { changeShader } from '../garage/room-light.ts'
import { paintTracks } from '../garage/paint-tracks.ts'
import { roomLines, shadeLift } from '../games/room-look.ts'
import { cameraPitch } from '../isometric.ts'
import { carried, toasted } from './hazards.ts'
import { feelUnder, sway } from './surfaces.ts'
import type { KitchenClock } from './hazards.ts'
import { kitchen } from './kitchen-course.ts'
import type { kitchenSession, KitchenShape } from './kitchen-course.ts'
import { kitchenEffects } from './kitchen-effects.ts'
import { kitchenSounds } from './kitchen-sounds.ts'
import { Sketch } from './sketch.ts'

type View = { x: number; y: number; z: number }
type Session = Pick<ReturnType<typeof kitchenSession>, 'world'> & { hazards: { clock: KitchenClock } }
export type KitchenPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'> & Partial<Pick<GarageCar, 'lift' | 'slide' | 'vx' | 'vy'>> & { wreck?: { towards: number; angle: number; fade: number } }
/** `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type KitchenDrawing = { mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
type Props = Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[]
type Box = Extract<KitchenShape, { k: 'box' | 'can' }>
const { track, shapes, clears } = kitchen
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .08
const route = garageCourse(track)
/** Cars never get darker than this, so that nobody loses theirs under the table. */
const carLeast = .8

const colourOf = (hex: string) => new Color().fromString(hex)

export async function kitchenRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  const { support } = session.world
  const [room, things, lightPicture, shadePicture, envPicture] = await Promise.all([loadKit(app, 'Kitchen', roomUrl), loadKit(app, 'Kitchen things', thingsUrl), plainPicture(lightUrl), plainPicture(shadeUrl), plainPicture(envUrl)])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 256 }), reflections = app.scene.envAtlas = EnvLighting.generateAtlas(lighting, { size: 1024 })
  lighting.destroy()
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun, as strong and warm as office.SUN in art/kitchen/build_kitchen_art.py. It shines twice: on what moves, past everything, and
  // on the room, past only what moves, since the still things' soft shadows are baked.
  const sunshine = (name: string, mask: number, shadowBias: number, normalOffsetBias: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'directional', color: new Color(1, .924, .811), intensity: 1.75, mask, castShadows: true, shadowType: SHADOW_PCF3_32F,
      shadowResolution: 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias, normalOffsetBias })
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

  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.13, .14, .17), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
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
  const lightmap = pictureOf('Kitchen light', lightPicture, PIXELFORMAT_RGBA8), shadows = pictureOf('Kitchen shadows', shadePicture, PIXELFORMAT_R8)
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
        for (const map of [material.diffuseMap, material.normalMap, material.metalnessMap]) if (map) map.anisotropy = 8
        changeShader(device, material, roomLines)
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
      for (let k = 0; k < order.length; k++) {
        const i = order[k]
        where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole), spot)
        solid.push(spot.x, spot.y, spot.z)
        if (k % 3 === 2 && Math.max(solid.at(-1)!, solid.at(-4)!, solid.at(-7)!) < atTheWall) solid.length -= 9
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
  const kinds: Record<string, (i: number) => string> = { Teaspoon: () => 'teaspoon', Pea: i => i % 3 ? 'pea' : 'pea_pale', Grape: () => 'grape', Ice: () => 'ice', Slice: () => 'slice', Egg: i => 'egg_' + i }
  const loose = new Map(track.loose.map(item => {
    const [kind, i] = item.name.split('.')
    return [item.name, model(kinds[kind](Number(i)))]
  }))

  const effects = kitchenEffects(app, kitchen.hazards, shapes, { thing, model, place })

  // ---------------------------------------------------------------- the cars
  const cars = chosen.map((_, i) => {
    const node = new Entity('Car ' + (i + 1), app)
    app.root.addChild(node)
    return { node, body: undefined as Entity | undefined, painted: [] as StandardMaterial[], colours: [] as Color[], done: 0, at: 0, foot: contactShadow(app, 'Car', { halfX: 19, halfY: 9, round: 4 }, metres), lit: [1, 1, 1], shone: [0, 0, 0], fresh: true }
  })
  const kits = new Map<string, Promise<Kit>>()
  /** Give a driver another car, on the spot. */
  async function setCar(i: number, model: GarageCarModel) {
    if (!kits.has(model.model)) kits.set(model.model, loadKit(app, model.name, model.model))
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
    car.colours = car.painted.map(material => material.diffuse.clone())
    car.shone.fill(0)
    car.node.addChild(car.body = next)
  }
  await Promise.all(chosen.map((model, i) => setCar(i, model)))
  /** Toasts a car's paint, 0 to 1: golden, brown, then burnt, though never so black that it is lost on the black hob. Whatever else it is made of only darkens. */
  function cook({ painted, colours }: typeof cars[number], done: number) {
    const brown = Math.min(1, done / .35), black = Math.max(0, (done - .55) / .45), dim = 1 - .45 * brown * (1 - black) - .7 * black
    for (const [k, material] of painted.entries()) {
      const was = colours[k], paint = material.name === 'Paint'
      const tone = (from: number, crust: number, soot: number) => paint ? (from + (crust - from) * brown) * (1 - black) + soot * black : from * dim
      material.diffuse = new Color(tone(was.r, .86, .27), tone(was.g, .52, .15), tone(was.b, .20, .085))
      material.reflectivity = 1 - .75 * done                       // soot does not shine
      material.update()
    }
  }

  // Each car's tyre marks lie on the level that car is on.
  const heights = cars.map(() => 0), trails = cars.map((_, i) => driftEffects(app, (x, y) => support(x, y, heights[i]), metres))
  // Flour comes off on the tyres as paint does in the Garage Shed, but it is dry: it makes no sound of wet paint.
  // (The sound listens to the track's own surfaces, and these are only added here, for the marks.)
  const floury: typeof support = (x, y, z, reach) => {
    const under = support(x, y, z, reach)
    if (under?.kind === 'flour') return { ...under, paint: [.93, .9, .82] }
    return under
  }
  const paint = paintTracks(app, () => [1, 1, 1], floury, metres, cars.length)

  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3(), iceSize = new Vec3()
  const orbit = Math.atan2(toCamera[1], toCamera[0]), offset = new Vec3()
  let width = 0, height = 0
  canvas.dataset.course = 'kitchen'
  const sounds = kitchenSounds(kitchen.hazards, hazardSounds(), support, hazardVoices())

  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  function draw(view: View, poses: (KitchenPose | undefined)[], props: Props, scene: KitchenDrawing = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { mine, shared, identify, effect } = scene, { clock } = session.hazards
    const cooked: { x: number; y: number; z: number; done: number }[] = []
    const seen = poses.filter(pose => !!pose), own = shared || mine === undefined ? undefined : poses[mine], watched = own ? [own] : seen
    for (const [i, car] of cars.entries()) {
      const pose = poses[i], { node, foot, lit, shone } = car
      node.enabled = !!pose && (pose.wreck?.fade ?? 1) > .3
      foot.enabled = node.enabled && !pose!.wreck && pose!.phase === 'surface' && !(pose!.lift ?? 0)
      if (pose) heights[i] = pose.z
      trails[i]([pose])
      const under = node.enabled && carried(kitchen.hazards, clock, pose!) ? support(pose!.x, pose!.y, pose!.z) : undefined
      if (!pose) {
        car.fresh = true
        continue
      }
      // Toasting takes about a second, and whoever is put back on the road is clean again.
      const passed = Math.min(.1, Math.max(0, clock.time - car.at)), done = toasted(kitchen.hazards, pose) ? Math.min(1, car.done + passed / 1.15) : 0
      car.at = clock.time
      if (done !== car.done) cook(car, car.done = done)
      if (done) cooked.push({ x: pose.x, y: pose.y, z: pose.z, done })
      const feel = pose.wreck ? undefined : feelUnder(kitchen.hazards, support, pose), shake = feel && sway(feel, pose)
      if (shake) {
        const { up, side, yaw } = shake
        place(node, pose.x - side * Math.sin(pose.heading), pose.y + side * Math.cos(pose.heading), pose.z + (pose.lift ?? 0) + up, pose.heading + yaw, pose.pitch + shake.pitch, pose.roll + shake.roll)
      } else place(node, pose.x, pose.y, pose.z + (pose.lift ?? 0), pose.heading, pose.pitch, pose.roll)
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
      place(foot, pose.x, pose.y, pose.z + .5, pose.heading)
      if (under) {
        // One that the fan carries keeps its shadow right below it, which shows where it will come down.
        const high = Math.min(1, (pose.z - under.height) / 130), bob = high * Math.sin(performance.now() / 170 + i * 1.9)
        foot.enabled = true
        place(foot, pose.x, pose.y, under.height + 1.2, pose.heading)
        place(node, pose.x, pose.y, pose.z + 2 * bob, pose.heading, pose.pitch * .5 + .05 * bob, pose.roll + .11 * bob)
      }
      // Cars take the soft light of wherever they are: bright under the hood's lamps, dim beneath the table.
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
    paint(poses, 1)
    fadeWhatHides(watched)
    effects.draw(clock, watched, cooked)
    sounds(clock, view, poses)
    // In a shared view things on a faded table go when any car is far below them.
    const lowest = Math.min(...watched.map(pose => pose.z))
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      // Whatever lies on a table that has faded goes with it.
      node.enabled = !item.fallen && item.z0 > -50 && !(item.z0 > lowest + 60 && hidden.size > 0)
      if (!node.enabled) continue
      place(node, item.x, item.y, item.z0, item.heading)
      if (item.name.startsWith('Ice.')) node.setLocalScale(iceSize.set(1, 1, 1).mulScalar(effects.iceSize(clock)))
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
  function measure(view: View, pose: KitchenPose, props: Props, times = 90) {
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

type Kit = { instantiateRenderEntity(): Entity }
function loadKit(app: Application, name: string, url: string) {
  const asset = new Asset(name, 'container', { url })
  app.assets.add(asset)
  return new Promise<Kit>((resolve, reject) => {
    asset.once('load', () => resolve(asset.resource as unknown as Kit))
    asset.once('error', reject)
    app.assets.load(asset)
  })
}
/** A picture whose numbers must reach the GPU untouched: no colour management, no premultiplied alpha. */
const plainPicture = async (url: string) => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
const roofs = () => shapes.filter((s): s is Box & KitchenShape => !!s.roof && s.k === 'box')
