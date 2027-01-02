import { blockAt, buttonAt, diceAt, dominoAt, onAir, poolNow, puckAt, topAt } from './hazards.ts'
import { looseBooks } from '../garage/loose-books-view.ts'
import { roomReflections } from '../reflections.ts'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
// Draws the Games Room: the baked room from art/games/build_games_art.py, and everything that moves in it, most of it made by
// art/games/build_games_things.py.
// The camera is the shared one (track-camera.ts), and light and fading work as in the home office (office-render.ts).
import {
  ADDRESS_CLAMP_TO_EDGE, Application, BLEND_NORMAL, BoundingBox, Color, DEVICETYPE_WEBGL2, Entity, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer,
  MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial,
  TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import envUrl from '../assets/games/games-env.webp?url&no-inline'
import lightUrl from '../assets/games/games-lightmap.webp?url&no-inline'
import shadeUrl from '../assets/games/games-shade.webp?url&no-inline'
import phoneShadeUrl from '../assets/games/games-shade-phone.webp?url&no-inline'
import picturesUrl from '../assets/games/games-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/games/games-pictures-phone.glb?url&no-inline'
import roomUrl from '../assets/games/games-room.glb?url'
import '../model-decoder.ts'
import thingsUrl from '../assets/games/games-things.glb?url'
import roadLight from '../assets/games/games-light.json' with { type: 'json' }
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView, Shot } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { changeShader } from '../garage/room-light.ts'
import { cameraPitch } from '../isometric.ts'
import { games } from './games-course.ts'
import type { gamesSession, GamesShape } from './games-course.ts'
import { hazardShapes } from './hazard-shapes.ts'
import { poolThings } from './pool-things.ts'
import { roomLines, shadeLift } from './room-look.ts'
import { television } from './television.ts'

type View = { x: number; y: number; z: number }
type Session = Pick<ReturnType<typeof gamesSession>, 'world' | 'hazards'>
export type GamesPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'> & Partial<Pick<GarageCar, 'lift' | 'slide' | 'vx' | 'vy'>> & { wreck?: { towards: number; angle: number; fade: number } }
/** `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type GamesDrawing = { mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
type Box = Extract<GamesShape, { k: 'box' | 'can' }>
const { track, shapes } = games
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .07
const route = garageCourse(track)
/** Cars never get darker than this, so that nobody loses theirs under a table. */
const carLeast = .8

export async function gamesRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  const { support } = session.world
  // Phones have smaller pictures (On a phone, in art/games/README.md).
  const onPhone = smallPictures(garageQuality()), pictureFile = loadModel(app, 'Games room pictures', onPhone ? phonePicturesUrl : picturesUrl)
  const [room, things, lightPicture, shadePicture, envPicture] = await Promise.all([loadModel(app, 'Games room', roomUrl, pictureFile), loadModel(app, 'Games things', thingsUrl), plainPicture(lightUrl), plainPicture(onPhone ? phoneShadeUrl : shadeUrl), plainPicture(envUrl)])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const reflections = app.scene.envAtlas = roomReflections(device, panorama)
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun, as strong and warm as SUN in art/office/build_office_art.py. It shines twice: on what moves, past everything, and
  // on the room, past only what moves, since the still things' soft shadows are baked.
  const sunshine = (name: string, mask: number, shadowBias: number, normalOffsetBias: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'directional', color: new Color(1, .968, .92), intensity: 1.75, mask, castShadows: true, shadowType: SHADOW_PCF3_32F,
      shadowResolution: onPhone ? 1024 : 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias, normalOffsetBias })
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

  const seeThrough = (solid: StandardMaterial) => {
    const glass = solid.clone()
    glass.opacity = faded
    glass.blendType = BLEND_NORMAL
    glass.update()
    return glass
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
  function show(node: Entity, mesh: Mesh, material: StandardMaterial, g?: string) {
    const instance = new MeshInstance(mesh, material)
    node.addComponent('render', { meshInstances: [instance], castShadows: true })
    if (g) fades(g, node.render!, [{ instance, solid: material, glass: seeThrough(material), least: 0 }])
  }
  // ---------------------------------------------------------------- the room
  const pictureOf = (name: string, picture: ImageBitmap, format: number) => {
    const texture = new Texture(device, { name, width: picture.width, height: picture.height, format, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(picture)
    return texture
  }
  const lightmap = pictureOf('Games light', lightPicture, PIXELFORMAT_RGBA8), shadows = pictureOf('Games shadows', shadePicture, PIXELFORMAT_R8)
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
        for (const map of [material.diffuseMap, material.normalMap, material.metalnessMap]) if (map) map.anisotropy = onPhone ? 4 : 8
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
      // Whether a triangle belongs is settled before it is added. Taking it off the end again is slow in Safari, which copies the whole list.
      for (let k = 0; k < order.length; k += 3) {
        const [a, b, c] = [order[k], order[k + 1], order[k + 2]].map(i => where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)))
        if (Math.max(a.z, b.z, c.z) >= atTheWall) solid.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      }
      // What is printed or painted on a table goes altogether with it: its squares, tape and arrows would lie over the road underneath.
      parts.push({ instance, solid: material, glass: looks.get(material)!, least: ['cover', 'print', 'chalk', 'tape'].includes(material.name) ? 0 : faded })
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
  let hidden = new Set<string>()
  const isHidden = (g: string) => hidden.has(g)
  /** How far each group has faded, 0 to 1: it takes a fifth of a second either way, so that nothing pops. */
  const fadedBy = new Map<string, number>(), fadeTime = 200
  let fadedAt = -Infinity
  function fadeWhatHides(watched: View[]) {
    hidden = new Set(hiding.filter(r => r.g && watched.some(car => hides(r, car))).map(r => r.g!))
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

  // ---------------------------------------------------------------- loose things and the car
  const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
  function place(entity: Entity, x: number, y: number, z: number, heading = 0, tilt = 0, lean = 0) {
    entity.setPosition(x * metres, z * metres, y * metres)
    yaw.setFromAxisAngle(Vec3.UP, -heading * deg)
    pitch.setFromAxisAngle(Vec3.FORWARD, -tilt * deg)
    roll.setFromAxisAngle(Vec3.RIGHT, lean * deg)
    entity.setRotation(yaw.mul(pitch).mul(roll))
  }
  // Each model is taken out of the file once and copied for as many as there are.
  const models = new Map((things.instantiateRenderEntity().findComponents('render') as RenderComponent[]).map(render => [render.entity.name, render.meshInstances!]))
  const clear = new Map<StandardMaterial, StandardMaterial>()
  /** `seen`: how solid it is drawn, for a sleeve that fades away up the arm. */
  function model(name: string, g?: string, seen = 1) {
    const from = models.get(name)
    if (!from) throw new Error('No model called ' + name)
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: from.map(one => new MeshInstance(one.mesh!, one.material as StandardMaterial)), castShadows: true })
    app.root.addChild(node)
    if (seen < 1) for (const instance of node.render!.meshInstances!) {
      const faint = (instance.material as StandardMaterial).clone()
      faint.opacity = seen
      faint.blendType = BLEND_NORMAL
      faint.depthWrite = false
      faint.update()
      instance.material = faint
      instance.castShadow = false
    }
    if (g) fades(g, node.render!, node.render!.meshInstances!.map(instance => {
      const solid = instance.material as StandardMaterial
      if (!clear.has(solid)) clear.set(solid, seeThrough(solid))
      return { instance, solid, glass: clear.get(solid)!, least: 0 }
    }))
    return node
  }
  // Buttons that would throw a car up shine.
  for (const [name, colour] of [['button.0.lit', new Color(.03, .30, .62)], ['button.1.lit', new Color(.62, .09, .03)]] as const) {
    const [one] = models.get(name)!, material = (one.material as StandardMaterial).clone()
    material.emissive = colour
    material.update()
    one.material = material
  }
  const reds = ['#c8483c'], kinds: Record<string, (c: string) => string> = {
    Pawn: c => 'pawn.' + (c === '#f0e2c0' ? 'pale' : 'dark'), Domino: c => 'small_domino.' + (c === '#f5f0e2' ? 'pale' : 'dark'),
    Chalk: () => 'chalk', House: () => 'house', Hotel: () => 'hotel',
    Checker: c => 'checker.' + (reds.includes(c) ? 'red' : 'black'), Die: c => 'die.' + (reds.includes(c) ? 'red' : 'pale'),
  }
  const books = looseBooks(app, track, metres)
  const loose = new Map(track.loose.map(item => [item.name, books.get(item.name) ?? model(kinds[item.name.split('.')[0]]((item as typeof item & { c: string }).c))]))
  const screen = television(app, shapes.find(s => s.n === 'Television picture') as Box, metres)

  const hazards = hazardShapes(games.hazards, session.hazards, { model, place, pool: poolThings({ app, metres, show }),
    shadow: (name, radius) => contactShadow(app, name, { halfX: radius, halfY: radius, round: radius }, metres) })

  // ---------------------------------------------------------------- the cars
  const cars = chosen.map((_, i) => {
    const node = new Entity('Car ' + (i + 1), app)
    app.root.addChild(node)
    return { node, body: undefined as Entity | undefined, painted: [] as StandardMaterial[], foot: contactShadow(app, 'Car', { halfX: 19, halfY: 9, round: 4 }, metres),
      lit: [1, 1, 1], shone: [0, 0, 0], fresh: true, float: 0 }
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
  canvas.dataset.course = 'games-room'

  /** From over the two cars parked in front of the television to where its picture fills the screen, or the column down the middle of it on a
   *  phone held upright, between the clock and the pedals. */
  function watchTelevision(near: number, { eye: [ex, ey, ez], look: [lx, ly, lz], fov }: Shot, w: number, h: number) {
    const { x, y, z0, z1 } = middleOfScreen, upright = h > w, tall = z1 - z0, middle = (z0 + z1) / 2, half = Math.tan(25 / deg)
    const [top, bottom] = upright ? [.125, .7] : [.015, .985], points = Math.min((bottom - top) * h / tall, w / 304)
    const far = h / 2 / points / half, down = (h / 2 - (top + bottom) / 2 * h) / points, ease = near * near * (3 - 2 * near), mix = (a: number, b: number) => (a + (b - a) * ease)
    camera.camera!.fov = mix(fov, 2 * 25)
    focus.set(mix(lx, x) * metres, mix(lz, middle - down) * metres, mix(ly, y) * metres)
    camera.setPosition(mix(ex, x + far) * metres, mix(ez, middle - down) * metres, mix(ey, y) * metres)
    camera.lookAt(focus)
  }

  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  const sound = hazardSounds(), { knock, hold } = hazardVoices(), ways: number[] = []
  const nowhere = { x: 1e6, y: 1e6, z: 0 }, middleOfScreen = shapes.find(s => s.n === 'Television picture') as Box
  function draw(seenFrom: View, poses: (GamesPose | undefined)[], props: Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[], scene: GamesDrawing = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { mine, shared, identify, effect } = scene, set = (shared || undefined)?.television
    // Nothing in the room is heard over a game on the television.
    const view = set ? nowhere : seenFrom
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
      // On the air hockey table the air holds a car up a little, and it rides there unsteadily.
      const afloat = pose.phase === 'surface' && !pose.wreck && onAir(games.hazards.puck, pose) ? 1 : 0, now = session.hazards.clock.time * 2 * Math.PI + i
      car.float = car.fresh ? afloat : car.float + (afloat - car.float) * .12
      place(node, pose.x, pose.y, pose.z + (pose.lift ?? 0) + car.float * (4.2 + 1.1 * Math.sin(now * .75)), pose.heading,
        pose.pitch + car.float * .035 * Math.sin(now * .625), pose.roll + car.float * .05 * Math.sin(now * .5 + 1))
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
      place(foot, pose.x, pose.y, pose.z + .5, pose.heading)
      // Cars take the soft light of wherever they are: bright under the table's lamp, dim beneath the table.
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
    hazards.draw(isHidden)
    const { time, toppled, shaken } = session.hazards.clock
    const spec = games.hazards
    const [rackX, rackY] = spec.pool.balls[1].path[0], rack = { x: rackX, y: rackY }
    sound('break', !session.hazards.clock.pool && time % 12 >= 3 && time % 12 < 3.25, view, rack, 940, 310, .11)
    // Balls click whenever one is turned by another or by a cushion, and thud into a pocket.
    const table = poolNow(spec.pool, session.hazards.clock)
    table.balls.forEach((ball, i) => {
      const way = ball && (ball.vx || ball.vy) ? Math.atan2(ball.vy, ball.vx) : undefined, was = ways[i]
      const turned = way !== undefined && was !== undefined && Math.cos(way - was) < .9
      if (ball) knock('ball' + i, table.rolling && turned, view, ball, 'china', .35, .9)
      const path = spec.pool.balls[i].path, [px, py] = path[path.length - 1]
      knock('pocket' + i, table.rolling && !ball, view, session.hazards.clock.pool ? view : { x: px, y: py }, 'wood', .45, .7)
      ways[i] = way as number
    })
    hold('cue', table.warning ? .1 : 0, view, rack, 900)
    sound('rack', !session.hazards.clock.pool && time % 12 >= 3.12 && time % 12 < 3.42, view, rack, 3300, 640, .32, true)
    // Dice rattle in the hand, clack as they land; the top hums.
    const dice = diceAt(spec.dice, time), [die] = dice.dice
    if (die) {
      sound('rattle', dice.shaking && time % .17 < .05, view, die, 2900, 1700, .1, true)
      sound('dice', dice.landed, view, die, 1500, 420, .3, true)
      dice.dice.forEach((one, i) => knock('die' + i, one.solid && !!(one.vx || one.vy) && one.up > .02, view, one, 'plastic', .4, 1.2 + .15 * i))
    }
    // It whirs round on its point over the board.
    hold('top', .16, view, topAt(spec.top, time), 310 + 14 * Math.sin(time * 9), 'buzz')
    spec.buttons.forEach((button, i) => {
      const { up, pressed } = buttonAt(i, time)
      sound('slap' + i, pressed, view, button, 900, 260, .07, true)
      sound('button' + i, up > .4, view, button, 640, 1120, .12)
    })
    const puck = puckAt(spec.puck, time)
    const loosePuck = !session.hazards.clock.puck
    sound('puck', loosePuck && puck.bounced, view, puck, 1320, 390, .11)
    knock('rail', loosePuck && puck.bounced, view, puck, 'plastic', .55, .8)
    hold('slide', loosePuck ? .1 : 0, view, puck, 2400)
    // The hiss of the table's air, while the car being followed is on it: puffs of it for a car that is soon across, and for a whole match, where
    // those would tick like a clock, one quiet breath.
    hold('air', loosePuck ? 0 : .035, view, view, 4300)
    sound('air', loosePuck && onAir(spec.puck, view) && time % .3 < .15, view, view, 5200, 4600, .32, true)
    if (toppled < 5) spec.dominoes.row.forEach((tile, i) =>
      sound('tile' + i, dominoAt(i, toppled).falling, view, tile, 560 + i % 3 * 80, 170, .08))
    shaken.forEach((age, i) => sound('block' + i, blockAt(age).shaking, view,
      { x: spec.bridge.x0 + spec.bridge.cell * spec.bridge.loose[i][0], y: (spec.bridge.y0 + spec.bridge.y1) / 2 }, 720, 92, .38, true))
    shaken.forEach((age, i) => knock('fell' + i, blockAt(age).down > .95, view,
      { x: spec.bridge.x0 + spec.bridge.cell * spec.bridge.loose[i][0], y: (spec.bridge.y0 + spec.bridge.y1) / 2 }, 'wood', .7, .75))
    // In a shared view things on a faded table go when any car is far below them.
    const lowest = Math.min(...watched.map(pose => pose.z))
    screen.draw(session.hazards.clock.time, view, set)
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      // Whatever lies on a table that has faded goes with it.
      node.enabled = !item.fallen && !(item.z0 > lowest + 60 && hidden.size > 0)
      if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
    }

    if (set) watchTelevision(set.near, set.from, w, h)
    else {
    camera.camera!.fov = trackFov(w, h, shared ?? false, effect?.zoom)
    const angle = (shared && shared.angle !== undefined ? shared.angle : orbit) + (effect?.orbit ?? 0)
    offset.set(Math.cos(cameraPitch) * Math.cos(angle), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(angle)).mulScalar(distance)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    camera.lookAt(focus)
    }
    inView.center.set(focus.x, focus.y - .3, focus.z)
    sunOnRoom.shadowBounds = inView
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
  return { draw, setCar, app }
}

type Kit = { instantiateRenderEntity(): Entity }
/** A picture whose numbers must reach the GPU untouched: no colour management, no premultiplied alpha. */
const plainPicture = async (url: string) => createImageBitmap(await download(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
const roofs = () => shapes.filter((s): s is Box & GamesShape => !!s.roof && s.k === 'box')
