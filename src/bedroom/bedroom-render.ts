// Draws the Bedroom, for its preview page and for rooms. What stands still comes from Blender (art/bedroom/build_bedroom_art.py) with its soft light baked on;
// the sun is live, so whatever moves throws a true shadow. How the baked light, the two suns and the fading work is Home Office's
// (office-render.ts), by way of the Nursery. The duvet is made here (duvet-view.ts), and so are the dust, the hamster's ball and what glows.
import {
  ADDRESS_CLAMP_TO_EDGE, Application, BLEND_NORMAL, BoundingBox, CULLFACE_NONE, Color, DEVICETYPE_WEBGL2, Entity, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer,
  MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT,
  TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { GraphNode, RenderComponent } from 'playcanvas'
import { roomReflections } from '../reflections.ts'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
import { bobble, studSounds } from '../nursery/bricks.ts'
import { armAt, blasterAt, darts as dartCount, doorWants, doorWay, dustAt, fansAt, hamsterAt, onKeys, sprayAt, thumpAt, thumpEvery } from './hazards.ts'
import type { bedroomHazards } from './hazards.ts'
import { headOf } from './sleeper.ts'
import type { Limb } from './sleeper.ts'
import { duvetView } from './duvet-view.ts'
import envUrl from '../assets/bedroom/bedroom-env.webp?url&no-inline'
import lightUrl from '../assets/bedroom/bedroom-lightmap.webp?url&no-inline'
import roadLight from '../assets/bedroom/bedroom-light.json' with { type: 'json' }
import roomUrl from '../assets/bedroom/bedroom-room.glb?url'
import '../model-decoder.ts'
import shadeUrl from '../assets/bedroom/bedroom-shade.webp?url&no-inline'
import thingsUrl from '../assets/bedroom/bedroom-things.glb?url'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import type { GarageCar, garageWorld, LooseProp } from '../garage/garage-physics.ts'
import { changeShader, lightLevels, lightTop } from '../garage/room-light.ts'
import { cameraPitch } from '../isometric.ts'
import { bedroom, shownAs } from './bedroom-course.ts'
import type { BedroomShape } from './bedroom-course.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
/** `hazards` says what the time is and how the duvet lies. In a room that is what the server says. */
type Session = { world: ReturnType<typeof garageWorld>; hazards: Pick<ReturnType<typeof bedroomHazards>, 'clock' | 'duvet'> }
export type BedroomPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase' | 'vx' | 'vy'> & Partial<Pick<GarageCar, 'lift' | 'slide'>>
  & { wreck?: { towards: number; angle: number; fade: number } }
/** `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type BedroomDrawing = { mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
type Box = Extract<BedroomShape, { k: 'box' | 'can' }>
const { track, shapes, hazards: spec } = bedroom
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .12
/** Cars never get darker than this, so that nobody loses theirs under the bed. */
const carLeast = .8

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
  /** A smooth round thing, longer one way than another. */
  blob(x: number, y: number, z: number, rx: number, ry = rx, rz = rx, sides = 16) {
    const rings = sides / 2, at = (i: number, j: number) => { const up = Math.PI * i / rings, turn = 2 * Math.PI * j / sides; return [Math.sin(up) * Math.cos(turn), Math.sin(up) * Math.sin(turn), Math.cos(up)] }
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const corners = i === 0 ? [at(0, 0), at(1, j), at(1, j + 1)] : i === rings - 1 ? [at(i, j), at(rings, 0), at(i, j + 1)] : [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      this.face(...corners.map(([a, b, c]): Point => [x + a * rx, y + b * ry, z + c * rz]))
      this.normals.splice(-9 * (corners.length - 2))
      for (let k = 1; k + 1 < corners.length; k++) for (const [a, b, c] of [corners[0], corners[k + 1], corners[k]]) { const l = Math.hypot(a / rx, b / ry, c / rz); this.normals.push(a / rx / l, c / rz / l, b / ry / l) }
    }
  }
}

const shadeLift = 1.6
/** Engine lines the baked room swaps: it reads the lightmap's compact brightness scale (save_light in
 *  art/garage/export_garage.py), and shines less where little light arrives. */
const roomLines = [
  { chunk: 'lightmapPS', from: 'void getLightMap() {', to: `
    vec3 storedLight(vec3 stored) { return (exp2(stored * ${Math.log2(1 + lightTop * lightLevels).toFixed(6)}) - 1.0) / ${lightLevels.toFixed(1)}; }
    uniform sampler2D bedroomShade;
    float lightArriving = 1.0;
    float sunArriving = 1.0;
    void getLightMap() {` },
  { chunk: 'lightmapPS', from: 'dLightmap *= {STD_LIGHT_TEXTURE_DECODE}(', to: 'dLightmap *= (' },
  { chunk: 'lightmapPS', from: '#ifdef STD_LIGHT_VERTEX', to: `
      dLightmap = storedLight(dLightmap);
      sunArriving = texture2D(bedroomShade, {STD_LIGHT_TEXTURE_UV}).r;
      // An eye gets used to the shade under a desk: lift it, and leave the open room as it is.
      dLightmap *= 1.0 + ${shadeLift.toFixed(2)} * exp(-dot(dLightmap, vec3(.3, .6, .1)) / .35);
      lightArriving = dot(dLightmap, vec3(.3, .6, .1));
      #ifdef STD_LIGHT_VERTEX` },
  { chunk: 'reflectionEnvPS', from: 'dReflection += vec4(calcReflection(reflDir, gloss), material_reflectivity);',
    to: 'dReflection += vec4(calcReflection(reflDir, gloss) * clamp(.06 + lightArriving * 1.3, 0.0, 1.0), material_reflectivity);' },
  // The sun's only light on the room: past everything that stands still, as baked, and then past what moves, live.
  { chunk: 'lightDiffuseLambertPS', from: 'return max(dot(worldNormal, -lightDirNorm), 0.0);', to: 'return max(dot(worldNormal, -lightDirNorm), 0.0) * sunArriving;' },
] as const

type Kit = { instantiateRenderEntity(): Entity }
/** A picture whose numbers must reach the GPU untouched: no colour management, no premultiplied alpha. */
const plainPicture = async (url: string) => createImageBitmap(await download(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })

export async function bedroomRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  const { support } = session.world, route = garageCourse(track)
  const [room, things, lightPicture, shadePicture, envPicture] = await Promise.all([loadModel(app, 'Bedroom', roomUrl), loadModel(app, 'Things', thingsUrl), plainPicture(lightUrl), plainPicture(shadeUrl), plainPicture(envUrl)])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const reflections = app.scene.envAtlas = roomReflections(device, panorama)
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun: as strong and as warm as SUN and SUN_COLOUR in art/bedroom/build_bedroom_art.py, whose bounced light is baked. It shines twice.
  // On what moves, past everything. And on the room, past only what moves: the still things' soft shadows are baked.
  const sunshine = (name: string, mask: number, shadowBias: number, normalOffsetBias: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'directional', color: new Color(1, .936, .843), intensity: 1.75, mask, castShadows: true, shadowType: SHADOW_PCF3_32F,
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
  // A car is low: its shadow only shows when the picture it is taken from is fine. So that is kept to what is in view.
  const sunOnRoom = sunshine('Sun on the room', MASK_AFFECT_LIGHTMAPPED, 0, 0), inView = new BoundingBox(new Vec3(), new Vec3(1, .4, 1))
  sunOnRoom.shadowBounds = inView                          // from the start: set later, every shader would be built again on the road

  /** Shapes that throw shadows and are never seen, from corners in metres. In pieces by where they stand, so that each
   *  frame only deals with those near the car, and in one go for each: far cheaper than a thing and a material at a time. */
  const unseen = new StandardMaterial()
  unseen.update()
  function shadesOf(name: string, corners: ArrayLike<number>, piece = 1.1) {
    const cells = new Map<string, number[]>()
    for (let i = 0; i < corners.length; i += 9) {
      const key = [0, 2].map(k => Math.floor((corners[i + k] + corners[i + 3 + k] + corners[i + 6 + k]) / 3 / piece)).join()
      const cell = cells.get(key) ?? []
      if (!cell.length) cells.set(key, cell)
      for (let k = 0; k < 9; k++) cell.push(corners[i + k])
    }
    const node = new Entity(name, app)
    node.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: [...cells.values()].map(cell => {
      const mesh = new Mesh(device)
      mesh.setPositions(cell)
      mesh.update()
      return new MeshInstance(mesh, unseen)
    }) })
    app.root.addChild(node)
  }

  const camera = new Entity('Camera', app)
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.13, .14, .17), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  camera.camera!.layers = camera.camera!.layers.filter(id => id !== LAYERID_SKYBOX)      // the panorama is for reflections only
  app.root.addChild(camera)

  const materialFor = (c: string) => {
    const material = new StandardMaterial()
    material.diffuse = colourOf(c)
    material.useMetalness = true
    material.metalness = 0
    material.gloss = .55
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
  // Something faded is drawn as one clean pane: first only how near it is, then its colour, so that of all its layers
  // just the nearest shows.
  const nearest = new StandardMaterial()
  nearest.redWrite = nearest.greenWrite = nearest.blueWrite = nearest.alphaWrite = false
  nearest.blendType = BLEND_NORMAL
  nearest.depthWrite = true
  nearest.update()
  type Part = { instance: MeshInstance; solid: StandardMaterial; glass: StandardMaterial; front: MeshInstance }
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
  function add(name: string, sketch: Sketch, material: StandardMaterial, parent: Entity = app.root as Entity, g?: string) {
    const node = new Entity(name, app), instance = new MeshInstance(meshOf(sketch), material)
    node.addComponent('render', { meshInstances: [instance], castShadows: true })
    parent.addChild(node)
    if (g) fades(g, node.render!, [{ instance, solid: material, glass: seeThrough(material) }])
    return node
  }

  // ---------------------------------------------------------------- the room
  const lightmap = new Texture(device, { name: 'Bedroom light', width: lightPicture.width, height: lightPicture.height, format: PIXELFORMAT_RGBA8,
    mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  lightmap.setSource(lightPicture)
  // How much of the sun reaches each spot: bake in build_bedroom_art.py.
  const shadows = new Texture(device, { name: 'Bedroom shadows', width: shadePicture.width, height: shadePicture.height, format: PIXELFORMAT_R8,
    mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  shadows.setSource(shadePicture)
  const still = room.instantiateRenderEntity(), looks = new Map<StandardMaterial, StandardMaterial>()
  app.root.addChild(still)
  // The sun comes through the back wall as if it were glass: that and what hangs on it shade nothing (glass_wall in the same script).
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
        material.setParameter('bedroomShade', shadows)
        material.update()
        const glass = seeThrough(material)
        glass.setParameter('bedroomShade', shadows)
        looks.set(material, glass)
      }
      // The room stands still: its shadows are baked, and for what moves all of it throws its shade together.
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      const at: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
      instance.mesh!.getPositions(at)
      // The file keeps corners as whole numbers, 0 to 65535 across the room (tighten in build_bedroom_art.py).
      const whole = instance.mesh!.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      instance.mesh!.getIndices(order)
      // Whether a triangle belongs is settled before it is added. Taking it off the end again is slow in Safari, which copies the whole list.
      for (let k = 0; k < order.length; k += 3) {
        const [a, b, c] = [order[k], order[k + 1], order[k + 2]].map(i => where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)))
        if (Math.max(a.z, b.z, c.z) >= atTheWall) solid.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      }
      parts.push({ instance, solid: material, glass: looks.get(material)! })
    }
    if (g) fades(g, render, parts)
  }
  shadesOf('Room shadows', solid)

  // ---------------------------------------------------------------- what hides the car fades
  const hiding = roofs() as (Box & { g?: string })[]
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
  /** What moves and can hide a car: where each is now. */
  const moving: (() => Box & { g?: string })[] = []
  let hidden = new Set<string>()
  const isHidden = (g: string) => hidden.has(g)
  function fadeWhatHides(cars: View[]) {
    hidden = new Set([...hiding, ...moving.map(roof => roof())].filter(r => r.g && cars.some(car => hides(r, car))).map(r => r.g!))
    fadeAll()
  }
  /** How far each group has faded, 0 to 1: it takes a fifth of a second either way, so that nothing pops. */
  const fadedBy = new Map<string, number>(), fadeTime = 200
  let fadedAt = -Infinity
  function fadeAll() {
    const now = performance.now(), step = (now - fadedAt) / fadeTime
    fadedAt = now
    for (const [g, parts] of fading) {
      const goal = isHidden(g) ? 1 : 0, was = fadedBy.get(g) ?? 0
      if (goal === was && (goal === 0 || step < 100)) continue
      const by = goal > was ? Math.min(goal, was + step) : Math.max(goal, was - step), opacity = 1 - (1 - faded) * by * by * (3 - 2 * by)
      fadedBy.set(g, by)
      for (const { instance, solid, glass, front } of parts) {
        instance.material = by ? glass : solid
        instance.drawBucket = by ? 100 : 127
        front.visible = by > 0
        if (by) instance.setParameter('material_opacity', opacity)
        else instance.deleteParameter('material_opacity')
      }
    }
  }

  // ---------------------------------------------------------------- loose things and the car
  // What moves and has a model hangs from a node of its own (art/bedroom/moving.py).
  const parts = things.instantiateRenderEntity(), kitLooks = new Map<string, StandardMaterial>()
  for (const render of parts.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) {
    const from = instance.material as StandardMaterial
    if (!kitLooks.has(from.name)) {
      const material = from.clone()
      material.name = from.name
      if (material.diffuseMap) material.diffuseMap.anisotropy = 8
      material.vertexColorGamma = true
      material.update()
      kitLooks.set(from.name, material)
    }
    instance.material = kitLooks.get(from.name)!
    instance.castShadows = true
  }
  const part = (name: string) => {
    const node = parts.findByName(name.replaceAll('.', '_')) ?? parts.findByName(name)
    if (!node) throw new Error('No model for ' + name)
    const own = new Entity(name, app)
    app.root.addChild(own)
    own.addChild(node)
    return own
  }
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
  const modelled = (name: string) => !!(parts.findByName(name.replaceAll('.', '_')) ?? parts.findByName(name))
  // Each loose thing has a model of its own, or one that all of its kind share: every can is `Can`.
  const loose = new Map(track.loose.map(item => {
    const name = shownAs(item.name), kind = name.replace(/\.\d+$/, '')
    if (modelled(name)) return [item.name, part(name)]
    if (modelled(kind)) { const own = new Entity(name, app); app.root.addChild(own); own.addChild((parts.findByName(kind) as Entity).clone()); return [item.name, own] }
    return [item.name, thing(name, undefined, [(item as { c?: string }).c ?? '#c9c4b8', s => s.box({ x: 0, y: 0, z0: 0, z1: item.top, halfX: item.halfX, halfY: item.halfY, heading: 0 })])]
  }))

  // ---------------------------------------------------------------- what moves
  const glowing = (c: string, strength = 1) => { const material = materialFor(c); material.emissive = colourOf(c); material.emissiveIntensity = strength; material.update(); return material }
  const { bed, sleeper, phone, door, hamster, speaker, blaster, fans, spray } = spec
  /** Something that moves and has a model (art/bedroom/moving.py), or until it has one, a plain shape in its place. */
  const made = (name: string, c: string, plain: (sketch: Sketch) => void) => modelled(name) ? part(name) : thing(name, undefined, [c, plain])
  /** Whatever of a thing that moves can go see-through, with something else: the sleeper with the bed, the door when it hides a car. */
  function canFade(g: string, node: Entity) {
    for (const render of node.findComponents('render') as RenderComponent[]) {
      if (render.entity.name.startsWith('Nearest of ')) continue
      fades(g, render, (render.meshInstances ?? []).map(instance => { const solid = instance.material as StandardMaterial; return { instance, solid, glass: seeThrough(solid) } }))
    }
  }
  const aim = new Quat(), towards = new Vec3()
  /** Lays a limb, which is modelled along its own x from its joint, from one spot to another: both in units. */
  function reach(node: Entity, from: View, to: View, long: number) {
    node.setPosition(from.x * metres, from.z * metres, from.y * metres)
    towards.set(to.x - from.x, to.z - from.z, to.y - from.y)
    const far = towards.length()
    node.setRotation(aim.setFromDirections(Vec3.RIGHT, towards.normalize()))
    node.setLocalScale(far / long, 1, 1)
  }

  // The duvet: its cover is the same cloth as the pillowcases', which came with the room.
  const cover = [...looks.keys()].find(look => look.name === 'duvet'), quilt = materialFor('#5d7ea6')
  if (cover) { quilt.diffuse = Color.WHITE; quilt.diffuseMap = cover.diffuseMap; quilt.normalMap = cover.normalMap; quilt.bumpiness = 1 }
  quilt.diffuseVertexColor = true
  quilt.gloss = .16
  quilt.cull = CULLFACE_NONE
  quilt.update()
  // The road goes over it in the same tape as over the floor.
  const masking = [...looks.keys()].find(look => look.name === 'tape'), stuck = materialFor('#ffffff')
  if (masking) { stuck.diffuseMap = masking.diffuseMap; stuck.normalMap = masking.normalMap; stuck.bumpiness = .5 }
  stuck.diffuseVertexColor = stuck.vertexColorGamma = true
  stuck.gloss = .3
  stuck.cull = CULLFACE_NONE
  stuck.depthBias = -2
  stuck.slopeDepthBias = -1
  stuck.update()
  const duvet = duvetView(app, bed, quilt, metres, { points: track.points, edges: bedroom.edges, tape: stuck })
  for (const node of duvet.nodes) canFade('bed', node)

  // Whoever is under it: their head on the pillow, their shoulders above the duvet's edge, and the arm that comes out for the phone.
  const skin = '#e2b596', shirt = '#d9d4c9'
  // Head, neck and shoulders are one model, so that they stay together however they lie. It turns about the line of their spine.
  const bust = made('Sleeper', skin, s => { s.blob(0, 0, 50, 54, 42, 50, 16); s.blob(150, 0, 10, 80, 105, 58, 16) })
  const upperArm = made('Sleeper upper arm', shirt, s => { s.blob(50, 0, 0, 62, 24, 24, 12) }), foreArm = made('Sleeper forearm', skin, s => { s.blob(50, 0, 0, 60, 19, 19, 12) })
  const hand = made('Sleeper hand', skin, s => { s.blob(0, 0, 0, 34, 24, 9, 12) })
  for (const node of [bust, upperArm, foreArm, hand]) canFade('bed', node)
  /** Their spine, which the model turns about, is this far over the sheet, and this far up the model. */
  const spineHigh = 52, spineIn = 30, bustAt = new Vec3()
  for (const child of bust.children) child.translateLocal(0, -spineIn * metres, 0)
  // Sleep, as it is drawn: three letters that drift up from the pillow, each bigger than the last. They face the camera.
  const [cx, cy, cz] = toCamera, level = Math.hypot(cx, cy), facing = { u: [-cy / level, cx / level, 0], v: [-cz * cx / level, -cz * cy / level, level] }
  const onScreen = (a: number, b: number): Point => [0, 1, 2].map(k => a * facing.u[k] + b * facing.v[k]) as unknown as Point
  const snores = Array.from({ length: 3 }, () => {
    const s = new Sketch(), wide = 9, thin = 2.6
    s.face(onScreen(-wide, wide), onScreen(wide, wide), onScreen(wide, wide - thin), onScreen(-wide, wide - thin))
    s.face(onScreen(-wide, -wide + thin), onScreen(wide, -wide + thin), onScreen(wide, -wide), onScreen(-wide, -wide))
    s.face(onScreen(wide - thin * 1.5, wide - thin), onScreen(wide, wide - thin), onScreen(-wide + thin * 1.5, -wide + thin), onScreen(-wide, -wide + thin))
    const node = add('Snore', s, glowing('#f4f1ff', .9))
    node.render!.castShadows = false
    return node
  })
  // The phone's screen, lit while its alarm rings, and the rings that spread from it.
  const lit = add('Phone screen', (() => { const s = new Sketch(), a = phone.long / 2 - 3, b = phone.wide / 2 - 3; s.face([-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]); return s })(), glowing('#ffcf5a', 1.6))
  lit.render!.castShadows = false
  const ringOf = (inner: number, outer: number, z: number, sides = 40) => { const s = new Sketch(); for (let i = 0; i < sides; i++) { const [a, b] = [i, i + 1].map(k => k * 2 * Math.PI / sides), at = (angle: number, d: number): Point => [d * Math.cos(angle), d * Math.sin(angle), z]; s.face(at(a, inner), at(a, outer), at(b, outer), at(b, inner)) } return s }
  const faint = (c: string, opacity: number) => { const material = glowing(c); Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false }); material.update(); return material }
  const alarmRings = [0, 1].map(() => { const node = add('Alarm', ringOf(.88, 1, 0), faint('#ffcf5a', .7)); node.render!.castShadows = false; return node })

  // The wardrobe's door, on its hinge.
  const leaf = made('Wardrobe door', '#e3c595', s => { s.box({ x: -door.wide / 2, y: 0, z0: 0, z1: door.high, halfX: door.wide / 2, halfY: door.thick / 2, heading: 0 }) })
  canFade('door', leaf)
  moving.push(() => { const { along } = doorWay(session.hazards.clock.door), half = door.wide / 2; return { k: 'box', n: 'Wardrobe door', c: '', g: 'door', x: door.x + along[0] * half, y: door.y + along[1] * half, z0: 0, z1: door.high, halfX: half, halfY: door.thick, heading: Math.atan2(along[1], along[0]) } })

  // The hamster in its ball: the ball rolls, and the hamster in it stays the right way up and runs.
  const ballModelled = modelled('Ball shell')      // asked before it is taken out of the kit
  const ball = new Entity('Hamster ball', app), shell = made('Ball shell', '#9fd8e6', s => { s.blob(0, 0, 0, 1, 1, 1, 20) }), runner = made('Hamster', '#d9a25f', s => { s.blob(0, 0, -.25, .62, .4, .38, 12); s.blob(.5, 0, -.12, .3, .26, .25, 10) })
  app.root.addChild(ball)
  ball.addChild(shell)
  for (const render of shell.findComponents('render') as RenderComponent[]) render.castShadows = false      // clear plastic: only the hamster darkens the floor
  ball.addChild(runner)
  for (const instance of shell.findComponents('render').flatMap(r => (r as RenderComponent).meshInstances ?? [])) {
    const clear = (instance.material as StandardMaterial).clone()
    Object.assign(clear, { opacity: .34, blendType: BLEND_NORMAL, depthWrite: false, gloss: .9 })
    clear.update()
    instance.material = clear
  }
  const spun = new Quat(), rolling = new Quat(), rollAxis = new Vec3()
  let ballWas: { x: number; y: number } | undefined

  // Dust: grey fluff with nothing much to it.
  const fluffLook = materialFor('#8f8a82')
  fluffLook.gloss = .02
  fluffLook.update()
  const dust = spec.dust.map((d, i) => {
    const s = new Sketch()
    for (let k = 0, seed = 7 + i * 31; k < 9; k++) { const r = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5; s.blob(r() * 1.1, r() * 1.1, .5 + r() * .5, .5 + r() * .35, .5 + r() * .35, .42 + r() * .25, 8) }
    return { node: add('Dust', s, fluffLook), size: 0 }
  })
  for (const { node } of dust) node.render!.castShadows = false

  // The speaker's cone, which pumps, and the bass as it crosses the floor.
  const cone = add('Speaker cone', (() => { const s = new Sketch(); for (let i = 0; i < 24; i++) { const [a, b] = [i, i + 1].map(k => k * Math.PI / 12), at = (angle: number, d: number, out: number): Point => [-out, d * Math.cos(angle), d * Math.sin(angle)]; s.face(at(a, 38, 0), at(b, 38, 0), at(b, 10, 12), at(a, 10, 12)); s.face(at(a, 10, 12), at(b, 10, 12), [-16, 0, 0]) } return s })(), materialFor('#2a2c31'))
  const bass = [0, 1, 2].map(() => { const node = add('Bass', ringOf(.93, 1, .6, 48), faint('#ff6fae', .5)); node.render!.castShadows = false; return node })
  // The lights on the keyboard run along it.
  const keyGlow = add('Keys alight', (() => { const s = new Sketch(), k = spec.keyboard; s.face([k.x0 + 6, k.y0 + 6, 0], [k.x1 - 6, k.y0 + 6, 0], [k.x1 - 6, k.y1 - 6, 0], [k.x0 + 6, k.y1 - 6, 0]); return s })(), faint('#4fd0ff', .28))
  keyGlow.render!.castShadows = false
  place(keyGlow, 0, 0, spec.keyboard.z + 8.5)

  // The dart blaster turns on its tripod; a red dot shows where it points; and its four darts.
  const gun = made('Blaster head', '#e8703a', s => { s.box({ x: 0, y: 0, z0: -20, z1: 20, halfX: 55, halfY: 17, heading: 0 }) })
  const disc = (r: number) => { const s = new Sketch(); for (let i = 0; i < 20; i++) { const [a, b] = [i, i + 1].map(k => k * Math.PI / 10); s.face([0, 0, 0], [r * Math.cos(a), r * Math.sin(a), 0], [r * Math.cos(b), r * Math.sin(b), 0]) } return s }
  const dot = add('Dart dot', disc(7), glowing('#ff2f2f', 1.8)), halo = add('Dart dot glow', ringOf(.62, 1, 0), faint('#ff2f2f', .55)), lamp = add('Blaster lamp', disc(5), glowing('#ff3b30', 2))
  for (const node of [dot, halo, lamp]) node.render!.castShadows = false
  const oneDart = made('Foam dart', '#2f7fd0', s => { s.box({ x: 0, y: 0, z0: -4, z1: 4, halfX: 20, halfY: 4, heading: 0 }) })
  const dartNodes = Array.from({ length: dartCount }, (_, i) => { if (!i) return oneDart; const node = new Entity('Foam dart ' + i, app); app.root.addChild(node); for (const child of oneDart.children) node.addChild((child as Entity).clone()); return node })
  // The computer's three fans, and the draught when they race: streaks of air across the desk.
  const oneFan = made('Fan', '#aab4c2', s => { s.box({ x: 0, y: 0, z0: -20, z1: 20, halfX: 1, halfY: 4, heading: 0 }) })
  const fanNodes = [-1, 0, 1].map(side => { const node = side ? new Entity('Fan ' + side, app) : oneFan; if (side) { app.root.addChild(node); for (const child of oneFan.children) node.addChild((child as Entity).clone()) } return { node, side } })
  let fanTurn = 0
  const streak = (() => { const s = new Sketch(); s.face([-40, -.5, 0], [22, -1.7, 0], [30, 0, 0], [22, 1.7, 0], [-40, .5, 0]); return s })()
  const draughts = Array.from({ length: 18 }, (_, i) => { const node = add('Draught ' + i, streak, faint('#ffffff', .5)); node.render!.castShadows = false; return node })
  // The body spray: a jet of mist, in soft round puffs that face the camera.
  const mist = (() => {
    const canvas = document.createElement('canvas'), size = canvas.width = canvas.height = 64, ink = canvas.getContext('2d')!, fade = ink.createRadialGradient(32, 32, 2, 32, 32, 32)
    for (const [at, a] of [[0, .95], [.35, .6], [.7, .16], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${a})`)
    ink.fillStyle = fade
    ink.fillRect(0, 0, size, size)
    const picture = new Texture(device, { width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    picture.setSource(canvas)
    const material = glowing('#e9f3f6', .95)
    Object.assign(material, { diffuse: Color.BLACK, opacityMap: picture, opacityMapChannel: 'a', opacity: .5, blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_NONE })
    material.update()
    return material
  })()
  const puffs = Array.from({ length: 34 }, (_, i) => {
    const mesh = new Mesh(device), at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => onScreen(a, b))
    mesh.setPositions(at.flatMap(([x, y, z]) => [x * metres, z * metres, y * metres]))
    mesh.setNormals(at.flatMap(() => [0, 1, 0]))
    mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
    mesh.setIndices([0, 1, 2, 0, 2, 3])
    mesh.update()
    const node = new Entity('Mist ' + i, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, mist)], castShadows: false })
    app.root.addChild(node)
    return node
  })
  let shotsWere = 0

  const sound = hazardSounds(), { knock, hold } = hazardVoices()
  /** Each car's place when it last clacked over a key. */
  const typed: { x: number; y: number; gone: number; count: number }[] = []
  let doorWas = 0, struck = 0
  /** `watched`: whose view this is. */
  function drawHazards(poses: (BedroomPose | undefined)[], watched: BedroomPose[], seconds: number) {
    const { clock } = session.hazards, { time } = clock, lying = session.hazards.duvet, { pose } = lying, ear = watched[0] ?? { x: bed.x1, y: bed.y1 }
    // The duvet lies over their shoulders as they are drawn, too, or those would come through it.
    const turned = headOf(sleeper, pose).turn, lifted = Math.abs(Math.sin(turned)), spine = spineHigh + 18 * lifted, joint = (side: number, y: number, r: number): Limb => {
      const x = sleeper.x + side * 96 * Math.cos(turned) + 12 * Math.sin(turned), z = spine - 22 + 96 * lifted
      return { ax: x, ay: sleeper.head + y, az: z, bx: x, by: sleeper.head + y + 40 + 30 * lifted, bz: z, r }
    }
    duvet.draw(lying, time, [joint(-1, 112 - 12 * lifted, 38 + 17 * lifted), joint(1, 112 - 12 * lifted, 38 + 17 * lifted), { ax: sleeper.x, ay: sleeper.head + 112, az: spine - 24, bx: sleeper.x, by: sleeper.head + 220, bz: spine - 24, r: 52 },
      // And over the foot of the long pillow down the bed's left edge.
      { ax: bed.x0 + 40, ay: bed.y1 - 260, az: 34, bx: bed.x0 + 40, by: bed.y1 - 30, bz: 30, r: 42 }])

    // They turn as one, and come up on to a shoulder as they do.
    const at = headOf(sleeper, pose), breath = Math.sin(time * 1.9), lean = Math.abs(Math.sin(at.turn))
    bustAt.set(at.x, sleeper.head, bed.z + spineHigh + breath * .7 + 18 * lean)
    place(bust, bustAt.x, bustAt.y, bustAt.z, Math.PI / 2, 0, at.turn)
    const arm = armAt(spec, clock.seed, time, pose.side)
    for (const node of [upperArm, foreArm, hand]) node.enabled = arm.reach > .02 && !isHidden('bed')
    if (arm.reach > .02) {
      reach(upperArm, arm.shoulder, arm.elbow, 100)
      reach(foreArm, arm.elbow, arm.hand, 100)
      place(hand, arm.hand.x, arm.hand.y, arm.hand.z, Math.atan2(arm.hand.y - arm.elbow.y, arm.hand.x - arm.elbow.x))
    }
    const asleep = !arm.ringing && arm.reach < .05 && !pose.stir
    snores.forEach((node, i) => {
      const k = (time * .42 + i / 3) % 1
      node.enabled = asleep && !isHidden('bed')
      if (!node.enabled) return
      const big = (.55 + .5 * k + .25 * i) * Math.min(1, k * 5, (1 - k) * 3)
      place(node, at.x + 40 + 34 * k + 10 * Math.sin(k * 6 + i), at.y - 30 - 46 * k, spec.pillow.z + 70 + 80 * k)
      node.setLocalScale(big, big, big)
    })
    // The phone shakes itself along the sheet while it rings.
    const shake = arm.ringing ? Math.sin(time * 70) : 0
    lit.enabled = arm.ringing && Math.floor(time * 6) % 2 === 0 && !isHidden('bed')
    place(lit, phone.x + shake * 1.2, phone.y, phone.z + 5.6, phone.turn + shake * .03)
    alarmRings.forEach((node, i) => {
      const k = (arm.since * 1.6 + i / 2) % 1
      node.enabled = arm.ringing && !isHidden('bed')
      if (!node.enabled) return
      place(node, phone.x, phone.y, phone.z + 7)
      const wide = 20 + 70 * k
      node.setLocalScale(wide, 1, wide)
    })

    const wants = doorWants(time), jolt = wants.rattle * .035 * Math.sin(time * 61)
    place(leaf, door.x, door.y, 0, -(clock.door + jolt))

    const pet = hamsterAt(hamster, clock), r = hamster.radius
    ball.setPosition(pet.x * metres, r * metres, pet.y * metres)
    // The models are made life size, for a ball of 7.5 cm: the layout says how big this one is.
    const size = ballModelled ? r * metres / .075 : r * metres
    ball.setLocalScale(size, size, size)
    // Rolling, not sliding: it turns about the line across its way, by how far it has gone over how big it is.
    const dx = pet.x - (ballWas?.x ?? pet.x), dy = pet.y - (ballWas?.y ?? pet.y), went = Math.hypot(dx, dy)
    ballWas = { x: pet.x, y: pet.y }
    if (went > .01 && went < 60) { rolling.setFromAxisAngle(rollAxis.set(dy / went, 0, -dx / went), -went / r * deg); spun.copy(rolling.mul(spun)) }
    shell.setRotation(spun)
    yaw.setFromAxisAngle(Vec3.UP, -pet.heading * deg)
    // It runs up the side of the ball as it goes, and sits back on its haunches when it stops.
    runner.setRotation(pitch.copy(yaw).mul(rolling.setFromAxisAngle(Vec3.FORWARD, pet.running ? -14 + 5 * Math.sin(time * 38) : 18)))

    dust.forEach((fluff, i) => {
      const where = dustAt(spec.dust[i], i, time), gone = clock.dust[i]
      fluff.size += Math.max(-seconds * 7, Math.min(seconds * 1.6, Number(!gone) - fluff.size))
      fluff.node.enabled = fluff.size > .02
      if (!fluff.node.enabled) return
      place(fluff.node, where.x, where.y, 1, time * .3 + i)
      const big = where.radius * fluff.size * (1 + .05 * Math.sin(time * 2.3 + i))
      fluff.node.setLocalScale(big, big * .8, big)
    })

    const thump = thumpAt(time)
    place(cone, speaker.x - 3 - 9 * thump.out, speaker.y, 108)
    bass.forEach((node, i) => {
      const k = thump.since / .55 - i * .22
      node.enabled = k > 0 && k < 1
      if (!node.enabled) return
      place(node, speaker.x, speaker.y, 1)
      const wide = speaker.reach * (.15 + .85 * k)
      node.setLocalScale(wide, 1, wide * .6)
    })
    const [glow] = keyGlow.render!.meshInstances
    glow.setParameter('material_opacity', .16 + .14 * Math.sin(time * 2.2))

    // The blaster sweeps, winds up and lets fly. A dart that meets a car is seen to stop there.
    const shooter = blasterAt(blaster, time), pointing = shooter.winding > 0 || shooter.firing, blink = shooter.firing || Math.floor(time * (6 + 10 * shooter.winding)) % 2 === 0
    place(gun, blaster.x - 7 * shooter.kick * Math.cos(shooter.turn), blaster.y - 7 * shooter.kick * Math.sin(shooter.turn), blaster.z - 6, shooter.turn, -.12)
    dot.enabled = halo.enabled = pointing
    lamp.enabled = pointing && blink
    place(lamp, blaster.x - 34 * Math.cos(shooter.turn), blaster.y - 34 * Math.sin(shooter.turn), blaster.z + 16, shooter.turn)
    place(dot, shooter.dot.x, shooter.dot.y, 1.6)
    place(halo, shooter.dot.x, shooter.dot.y, 1.5)
    const wide = 26 - 14 * shooter.winding
    halo.setLocalScale(wide, 1, wide)
    dartNodes.forEach((node, i) => {
      const dart = shooter.darts[i]
      node.enabled = !!dart && !poses.some(car => car && car.z < 40 && Math.abs((dart.x - car.x) * Math.cos(dart.turn) + (dart.y - car.y) * Math.sin(dart.turn)) < 17 && Math.abs((dart.y - car.y) * Math.cos(dart.turn) - (dart.x - car.x) * Math.sin(dart.turn)) < 17)
      if (!dart) return
      place(node, dart.x, dart.y, dart.z, dart.turn + dart.tumbles, dart.flying ? -.3 : .9 * Math.max(0, 1 - dart.after * 2))
      const left = Math.min(1, (.75 - dart.after) * 6)                         // gone by the time the next lot comes
      node.setLocalScale(left, left, left)
    })
    const wind = fansAt(time), racing = Math.max(wind.warn ** 2 * .8, wind.blows)
    fanTurn += Math.min(seconds, .1) * (5 + 46 * racing)
    for (const { node, side } of fanNodes) {
      node.setPosition((fans.x + 1.2) * metres, (fans.z + 121) * metres, (fans.y + side * 60 + racing * .5 * Math.sin(time * 90 + side)) * metres)
      node.setRotation(rolling.setFromAxisAngle(Vec3.RIGHT, fanTurn * deg + side * 40))
    }
    draughts.forEach((node, i) => {
      const k = (time * 1.9 + i * .37) % 1
      node.enabled = wind.blows > .05
      if (!node.enabled) return
      place(node, fans.x + 20 + fans.reach * .92 * k, fans.y + fans.wide * (((i * 7) % 11) / 5.5 - .95) * (.55 + .4 * k), fans.z + 4 + (i * 5 % 7) * 6, .03 * Math.sin(i * 3 + time * 4))
      node.render!.meshInstances[0].setParameter('material_opacity', .8 * wind.blows * Math.sin(Math.PI * k))
    })
    const jet = sprayAt(time), spurting = Math.max(jet.blows, jet.warn > 0 && Math.sin(time * 38) > .3 ? .28 : 0), trailing = jet.blows || (jet.since > 0 && jet.since < 2.4) ? 1 : 0
    puffs.forEach((node, i) => {
      const k = (time * 1.25 + i / puffs.length) % 1, strength = jet.blows ? jet.blows : k < .16 ? spurting : trailing && k > .3 ? Math.max(0, 1 - (jet.since - 1.8) / .6) : 0
      node.enabled = strength > .03
      if (!node.enabled) return
      const far = spray.reach * k, big = 14 + 84 * k ** .85, sway = Math.sin(i * 2.4 + time * 1.7) * 26 * k
      node.setPosition((spray.x - far) * metres, (spray.z - 40 * k + 20 * k * k + Math.sin(i * 1.7) * 8 * k) * metres, (spray.y + sway) * metres)
      node.setLocalScale(big, big, big)
      node.render!.meshInstances[0].setParameter('material_opacity', .85 * strength * (1 - k) ** .7)
    })

    // What each of them sounds like, to whoever is near enough to hear.
    const pillow = { x: at.x, y: at.y }
    // A snore: in through the nose, and a longer breath out.
    const breathing = time % 3.4
    hold('snore', asleep ? (breathing < 1.3 ? .16 * Math.sin(Math.PI * breathing / 1.3) : breathing < 3 ? .09 * Math.sin(Math.PI * (breathing - 1.3) / 1.7) : 0) : 0, ear, pillow, breathing < 1.3 ? 520 : 760)
    hold('rustle', pose.stir ? .2 * pose.stir : Math.hypot(...pose.pull) > 40 ? .3 : 0, ear, { x: sleeper.x, y: sleeper.hips }, 2400)
    sound('knee', pose.next === 'knee' && pose.knee > .1 && pose.knee < .9, ear, { x: sleeper.x, y: sleeper.knees }, 900, 2600, .3, true)
    const beep = arm.ringing ? Math.floor(arm.since * 7) % 3 : -1
    sound('alarm0', beep === 0, ear, phone, 1760, 1760, .1)
    sound('alarm1', beep === 1, ear, phone, 2217, 2217, .1)
    hold('buzz', arm.ringing ? .22 : 0, ear, phone, 620)
    if (arm.down && !struck) knock('slap' + Math.floor(time), true, ear, phone, 'soft', 1, .8)
    struck = Number(arm.down)
    sound('groan', arm.down && arm.since < 1.5 + .5, ear, pillow, 260, 170, .5)
    hold('rattle', wants.rattle * .3, ear, door, 900)
    knock('doorOut' + Math.floor(time / 9), clock.door > doorWas + .02 && clock.door > .3, ear, door, 'wood', 1, .7)
    knock('doorShut' + Math.floor(time / 9), clock.door < .02 && doorWas >= .02, ear, door, 'wood', .6, .9)
    sound('creak', clock.door < doorWas - .001 && clock.door > .2, ear, door, 420, 610, .5)
    doorWas = clock.door
    hold('ball', pet.running ? .16 : 0, ear, pet, 1500)
    knock('paws' + Math.floor(time * 9) % 2, pet.running, ear, pet, 'plastic', .16, 1.5)
    sound('squeak', !pet.running && time % 4.3 > 3.5 && time % 4.3 < 3.6, ear, pet, 2900, 3600, .08)
    hold('whir', shooter.winding * .2 + (shooter.firing ? .2 : 0), ear, blaster, 700 + 900 * shooter.winding)
    if (shooter.shots > shotsWere) knock('dart' + shooter.shots, true, ear, blaster, 'plastic', .9, 1.7)
    shotsWere = shooter.shots
    hold('fans', .05 + .3 * racing, ear, fans, 500 + 1300 * racing)
    hold('hiss', .34 * spurting, ear, spray, 5200)
    clock.dust.forEach((gone, i) => sound('fluff' + i, gone, ear, spec.dust[i], 1900, 600, .18, true))
    knock('thump' + Math.floor(time / thumpEvery), thump.pushing, ear, speaker, 'drum', 1, .55)
    knock('beat' + Math.floor(time / thumpEvery * 4), thump.out > .1 && !thump.pushing, ear, speaker, 'drum', .35, .7)
    // Keys under the wheels: a click each time a car has rolled so far over them.
    poses.forEach((car, i) => {
      if (!car || !watched.includes(car)) return
      const was = typed[i] ??= { x: car.x, y: car.y, gone: 0, count: 0 }, rolled = Math.hypot(car.x - was.x, car.y - was.y)
      was.x = car.x
      was.y = car.y
      if (car.wreck || rolled > 120 || !onKeys(spec.keyboard, car) || car.phase !== 'surface') { was.gone = 0; return }
      was.gone += rolled
      if (was.gone < 19) return
      was.gone %= 19
      const low = was.count++ % 2
      sound('key' + i + '.' + low, false, ear, car, 0, 0, 0)
      sound('key' + i + '.' + low, true, ear, car, low ? 1500 : 1900, low ? 700 : 900, .03, true)
    })
  }

  // ---------------------------------------------------------------- the cars
  const cars = chosen.map((_, i) => {
    const node = new Entity('Car ' + (i + 1), app)
    app.root.addChild(node)
    return { node, body: undefined as Entity | undefined, painted: [] as StandardMaterial[], foot: contactShadow(app, 'Car', { halfX: 19, halfY: 9, round: 4 }, metres), lit: [...roadLight.light[0]], shone: [0, 0, 0], fresh: true, rough: 0 }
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
  canvas.dataset.course = 'bedroom'

  let drawnAt = 0
  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  function draw(view: View, poses: (BedroomPose | undefined)[], props: Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[], scene: BedroomDrawing = {}) {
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
    const shown = performance.now(), seconds = Math.min(.05, (shown - drawnAt) / 1000)
    drawnAt = shown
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
      // On the keyboard its body bobbles as on the Nursery's bricks; the car itself, and the camera on it, do not. It comes on and dies away over a tenth of a second.
      car.rough += Math.max(-seconds * 10, Math.min(seconds * 10, Number(!pose.wreck && pose.phase === 'surface' && onKeys(spec.keyboard, pose)) - car.rough))
      const { up, side, pitch, roll, yaw } = bobble(pose), k = car.rough * .55
      place(node, pose.x - side * k * Math.sin(pose.heading), pose.y + side * k * Math.cos(pose.heading), pose.z + (pose.lift ?? 0) + up * k, pose.heading + yaw * k, pose.pitch + pitch * k, pose.roll + roll * k)
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
      place(foot, pose.x, pose.y, pose.z + .5, pose.heading)
      // Cars take the soft light of wherever they are: bright on the desk, dim beneath the bed.
      const here = roadLight.light[Math.round(route.locate(pose.x, pose.y, pose.z).sample / roadLight.every) % roadLight.light.length], lift = 1 + shadeLift * Math.exp(-(.3 * here[0] + .6 * here[1] + .1 * here[2]) / .35)
      lit.forEach((now, k) => { lit[k] = now + (Math.max(carLeast, here[k] * lift) - now) * (car.fresh ? 1 : .08) })
      car.fresh = false
      if (lit.some((now, k) => Math.abs(now - shone[k]) > .015)) {
        lit.forEach((now, k) => { shone[k] = now })
        for (const material of car.painted) {
          material.ambient = new Color(shone[0], shone[1], shone[2])
          material.update()
        }
      }
    }
    // What is hidden is settled first: what moves on the bed goes with it.
    fadeWhatHides(watched)
    drawHazards(poses, watched, seconds)
    // Whatever lies on a table that has faded goes with it. In a shared view, when any car is far below it.
    const lowest = Math.min(...watched.map(pose => pose.z))
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      node.enabled = !item.fallen && !(item.z0 > lowest + 60 && hidden.size > 0)
      if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
    }

    camera.camera!.fov = trackFov(w, h, shared ?? false, effect?.zoom)
    const angle = orbit + (effect?.orbit ?? 0)
    offset.set(Math.cos(cameraPitch) * Math.cos(angle), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(angle)).mulScalar(distance)
    focus.set(view.x * metres, view.z * metres, view.y * metres)
    camera.setPosition(eye.add2(focus, offset))
    inView.center.set(focus.x, focus.y - .3, focus.z)
    sunOnRoom.shadowBounds = inView
    camera.lookAt(focus)
    app.render()
    if (identify) {
      const screen = camera.camera!.worldToScreen(focus.set(identify.x * metres, identify.z * metres + .045, identify.y * metres), eye, w, h)
      if (screen.z > 0 && screen.x > 12 && screen.x < w - 12 && screen.y > 16 && screen.y < h) return { x: screen.x, y: screen.y }
    }
  }
  // Building a shader stops the game for a tenth of a second on a phone. So before the first lap everything is drawn once,
  // wherever it is, solid and then see-through: whatever comes into view later is ready.
  function warm() {
    // Only what is switched off itself: a part of something hidden says it is off too, and would stay so afterwards.
    const off = app.root.find((e: GraphNode) => e instanceof Entity && !e.enabled && !!e.parent?.enabled) as Entity[]
    const all = (app.root.findComponents('render') as RenderComponent[]).flatMap(c => c.meshInstances ?? []), culled = all.map(i => i.cull)
    for (const node of off) node.enabled = true
    for (const instance of all) instance.cull = false
    app.render()
    for (const { instance, glass, front } of [...fading.values()].flat()) {
      instance.material = glass
      instance.drawBucket = 100
      instance.setParameter('material_opacity', .5)
      front.visible = true
    }
    app.render()
    // What glows by itself takes a setting from whatever was drawn before it: whether the first sun reaches that
    // (the engine never clears it). So each is made both ways, or some would be built again on the road.
    const bothWays = () => {
      const glowing = new Set(all.map(i => i.material).filter((m): m is StandardMaterial => m instanceof StandardMaterial && !m.useLighting))
      for (const reached of [0, 1]) {
        for (const material of glowing) {
          material.onUpdateShader = options => {
            options.litOptions.lightMaskDynamic = reached
            return options
          }
          material.clearVariants()
        }
        app.render()
      }
    }
    bothWays()
    for (const { instance, solid, front } of [...fading.values()].flat()) {
      instance.material = solid
      instance.drawBucket = 127
      instance.deleteParameter('material_opacity')
      front.visible = false
    }
    bothWays()
    all.forEach((instance, i) => { instance.cull = culled[i] })
    for (const node of off) node.enabled = false
    // Everything is solid again: whatever hides the car now has to fade anew.
    fadedBy.clear()
    fadedAt = -Infinity
  }
  // Everything has to be somewhere first: the camera, and what hangs from the clock.
  const { x, y, z, heading } = track.start, atStart: BedroomPose = { x, y, z: z ?? 0, heading, pitch: 0, roll: 0, vx: 0, vy: 0, phase: 'surface' }
  draw(atStart, cars.map(() => atStart), track.loose.map(({ name, x, y, z, heading }) => ({ name, x, y, z0: z, heading, fallen: false })))
  warm()
  forgetPictures(app)
  return { draw, setCar, app }
}

const roofs = () => shapes.filter((s): s is Box & BedroomShape => !!s.roof && s.k === 'box')
