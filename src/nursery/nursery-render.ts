// Draws the Nursery preview. What stands still comes from Blender (art/nursery/build_nursery_art.py) with its soft light baked on;
// the sun is live, so whatever moves throws a true shadow. How the baked light, the two suns and the fading work is Home Office's
// (office-render.ts). What moves is made here from plain shapes until it has a model.
import {
  ADDRESS_CLAMP_TO_EDGE, Application, Asset, BLEND_NORMAL, BUFFER_DYNAMIC, BoundingBox, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer,
  MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT,
  TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, VertexBuffer, VertexFormat, createGraphicsDevice,
} from 'playcanvas'
import type { GraphNode, RenderComponent } from 'playcanvas'
import { ballPit, ballStep } from './balls.ts'
import { bubblesAt, handAt, horseAt, mobileAt, monitorLights as lightsOf, trainAt } from './hazards.ts'
import type { NurseryClock } from './hazards.ts'
import envUrl from '../assets/nursery/nursery-env.webp?url&no-inline'
import lightUrl from '../assets/nursery/nursery-lightmap.webp?url&no-inline'
import roadLight from '../assets/nursery/nursery-light.json' with { type: 'json' }
import roomUrl from '../assets/nursery/nursery-room.glb?url'
import shadeUrl from '../assets/nursery/nursery-shade.webp?url&no-inline'
import thingsUrl from '../assets/nursery/nursery-things.glb?url'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import type { GarageCar, LooseProp } from '../garage/garage-physics.ts'
import { changeShader, lightLevels, lightTop } from '../garage/room-light.ts'
import { cameraPitch } from '../isometric.ts'
import { nursery } from './nursery-course.ts'
import type { nurserySession, NurseryShape } from './nursery-course.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
type Session = ReturnType<typeof nurserySession>
type Box = Extract<NurseryShape, { k: 'box' | 'can' }>
const { track, shapes, hazards: spec } = nursery
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .12
/** Cars never get darker than this, so that nobody loses theirs under the crib. */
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
    uniform sampler2D nurseryShade;
    float lightArriving = 1.0;
    float sunArriving = 1.0;
    void getLightMap() {` },
  { chunk: 'lightmapPS', from: 'dLightmap *= {STD_LIGHT_TEXTURE_DECODE}(', to: 'dLightmap *= (' },
  { chunk: 'lightmapPS', from: '#ifdef STD_LIGHT_VERTEX', to: `
      dLightmap = storedLight(dLightmap);
      sunArriving = texture2D(nurseryShade, {STD_LIGHT_TEXTURE_UV}).r;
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

export async function nurseryRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel, session: Session) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  const { support } = session.world
  const [room, things, lightPicture, shadePicture, envPicture] = await Promise.all([loadKit(app, 'Nursery', roomUrl), loadKit(app, 'Things', thingsUrl), plainPicture(lightUrl), plainPicture(shadeUrl), plainPicture(envUrl)])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const lighting = EnvLighting.generateLightingSource(panorama, { size: 256 }), reflections = app.scene.envAtlas = EnvLighting.generateAtlas(lighting, { size: 1024 })
  lighting.destroy()
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun: as strong and as warm as SUN and SUN_COLOUR in art/nursery/build_nursery_art.py, whose bounced light is baked. It shines twice.
  // On what moves, past everything. And on the room, past only what moves: the still things' soft shadows are baked.
  const sunshine = (name: string, mask: number, shadowBias: number, normalOffsetBias: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'directional', color: new Color(1, .946, .867), intensity: 1.75, mask, castShadows: true, shadowType: SHADOW_PCF3_32F,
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
  const lightmap = new Texture(device, { name: 'Nursery light', width: lightPicture.width, height: lightPicture.height, format: PIXELFORMAT_RGBA8,
    mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  lightmap.setSource(lightPicture)
  // How much of the sun reaches each spot: bake in build_nursery_art.py.
  const shadows = new Texture(device, { name: 'Nursery shadows', width: shadePicture.width, height: shadePicture.height, format: PIXELFORMAT_R8,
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
        material.setParameter('nurseryShade', shadows)
        material.update()
        const glass = seeThrough(material)
        glass.setParameter('nurseryShade', shadows)
        looks.set(material, glass)
      }
      // The room stands still: its shadows are baked, and for what moves all of it throws its shade together.
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      const at: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
      instance.mesh!.getPositions(at)
      // The file keeps corners as whole numbers, 0 to 65535 across the room (tighten in build_nursery_art.py).
      const whole = instance.mesh!.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      instance.mesh!.getIndices(order)
      for (let k = 0; k < order.length; k++) {
        const i = order[k]
        where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole), spot)
        solid.push(spot.x, spot.y, spot.z)
        if (k % 3 === 2 && Math.max(solid.at(-1)!, solid.at(-4)!, solid.at(-7)!) < atTheWall) solid.length -= 9
      }
      parts.push({ instance, solid: material, glass: looks.get(material)! })
    }
    if (g) fades(g, render, parts)
  }
  shadesOf('Room shadows', solid)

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
    hidden = new Set(hiding.filter(r => r.g && hides(r, car)).map(r => r.g!))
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
  const glowing = (c: string) => { const material = materialFor(c); material.emissive = colourOf(c); material.update(); return material }
  const lamps = { off: materialFor('#4a4f52'), green: glowing('#4fd06a'), amber: glowing('#ffb02e'), red: glowing('#ff4a3d') }
  const lamp = (parent: Entity, radius: number, thick: number) => {
    const s = new Sketch()
    s.can(0, 0, 0, thick, radius, 14)
    return add('Lamp', s, lamps.off, parent)
  }
  const light = (node: Entity, material: StandardMaterial) => { const [instance] = node.render!.meshInstances; if (instance.material !== material) instance.material = material }
  // The monitor's five lights, and three rings of sound on the floor that run in to it.
  const monitorLights = Array.from({ length: 5 }, (_, i) => { const node = lamp(app.root as Entity, 6, 3); place(node, spec.monitor.x + (i - 2) * 16, spec.monitor.y - 16, 109); return node })
  // The same five again as night-lights along the road before it: at speed on a phone, the monitor itself comes into view too late.
  const nightLights = Array.from({ length: 5 }, (_, i) => { const node = lamp(app.root as Entity, 13, 1.2); node.render!.castShadows = false; place(node, spec.monitor.x + (i - 5.6) * 150, spec.monitor.y + 78, 0); return node })
  const rings = Array.from({ length: 3 }, () => {
    const s = new Sketch()
    for (let i = 0; i < 20; i++) {
      const [a, b] = [i, i + 1].map(k => .25 + k * (Math.PI - .5) / 20), at = (angle: number, d: number): Point => [d * Math.cos(angle), d * Math.sin(angle), 0]
      s.face(at(a, .96), at(a, 1), at(b, 1), at(b, .96))
    }
    const node = add('Sound', s, lamps.green)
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
  // The baby, asleep on its front along the crib's rail, its face to the room. What lies on the mattress goes with the crib when that
  // fades; the arm that reaches out does not.
  const { baby } = spec, skin = '#efbf9f', suit = '#8fb7a6', head = baby.body.at(-1)!, asleep = new Entity('Baby', app), face = new Entity('Head', app)
  app.root.addChild(asleep)
  app.root.addChild(face)
  const bit = (parent: Entity, c: string, make: (s: Sketch) => void) => { const s = new Sketch(); make(s); return add('Baby', s, materialFor(c), parent) }
  const [seat, , chest] = baby.body
  bit(asleep, suit, s => { s.blob(seat.x + 22, seat.y, seat.z + 42, 62, 46, 46); s.blob(chest.x + 8, chest.y, chest.z + 34, 82, 46, 36); s.blob(seat.x - 6, seat.y + 32, seat.z + 18, 46, 20, 18); s.blob(seat.x - 2, seat.y - 32, seat.z + 18, 46, 20, 18) })
  bit(asleep, '#f4efe4', s => { for (const y of [32, -32]) s.blob(seat.x - 48, seat.y + y, seat.z + 14, 14, 15, 14) })
  bit(face, skin, s => { s.blob(0, 0, 0, 39, 37, 36); s.blob(-4, -36, 2, 9, 5, 10); s.blob(6, 34, 8, 7, 6, 6) })
  bit(face, '#8a5a3c', s => { s.blob(-9, -9, 12, 34, 31, 28); s.blob(-14, 4, 42, 7, 5, 9) })
  bit(face, '#e79a86', s => { s.blob(-13, 30, 14, 8, 6, 7); s.blob(24, 25, 14, 8, 6, 7) })
  const shut = bit(face, '#5b3a2a', s => { for (const x of [-7, 20]) s.blob(x, 30, 24, 8, 5, 2.6) }), open = bit(face, '#2c211c', s => { for (const x of [-7, 20]) s.blob(x, 30, 25, 6.5, 6, 7) })
  // Its arm is a string of soft rolls from the shoulder to the hand, wherever that is.
  const rolls = Array.from({ length: 26 }, (_, i) => bit(app.root as Entity, i < 9 ? suit : skin, s => s.blob(0, 0, 0, (i < 9 ? 22 : 19.5) - i * .27 + (i === 8 ? 1.5 : 0) + 1.6 * Math.sin(i * .9), undefined, undefined, 12)))
  const hand = new Entity('Hand', app)
  app.root.addChild(hand)
  bit(hand, skin, s => s.blob(8, 0, 0, 20, 19, 11))
  const fingers = [-13, -4.5, 4.5, 13, -19].map((y, i) => {
    const node = new Entity('Finger', app)
    hand.addChild(node)
    node.setLocalPosition((i === 4 ? 2 : 23) * metres, 0, y * metres)
    bit(node, skin, s => { for (const k of [0, 1, 2]) s.blob(k * 7, 0, 0, 6.4 - k * .5, 6.2 - k * .5, 6.2 - k * .5, 12) })
    return node
  })
  // Where the hand will come down, on the slope of the slide.
  const landing = (() => { const s = new Sketch(); for (let i = 0; i < 24; i++) { const [a, b] = [i, i + 1].map(k => k * Math.PI / 12), at = (angle: number, d: number): Point => [d * Math.cos(angle), d * Math.sin(angle), 0]; s.face(at(a, .8), at(a, 1), at(b, 1), at(b, .8)) } const node = add('Landing', s, glowing('#e8604a')); node.render!.castShadows = false; return node })()

  // The bubble machine blows from a hoop on its side.
  const hoop = thing('Hoop', undefined, ['#f0c24b', s => { for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; s.blob(0, 24 * Math.cos(a), 24 * Math.sin(a), 5, 5, 5, 8) } s.box({ ...own, x: 20, z0: -3, z1: 3, halfX: 20, halfY: 3 }) }])
  place(hoop, spec.bubbles.x - 36, spec.bubbles.y, spec.bubbles.z + 26)
  const film = materialFor('#bfe6f5')
  Object.assign(film, { opacity: .3, blendType: BLEND_NORMAL, depthWrite: false, gloss: .95 })
  film.update()
  const shine = glowing('#ffffff'), rim = materialFor('#ffffff')
  Object.assign(rim, { opacity: .75, blendType: BLEND_NORMAL, depthWrite: false })
  rim.update()
  // One for each row and one round a car that floats. The ring faces the camera, so that its edge is always clear to see.
  const bubbles = Array.from({ length: spec.bubbles.rows.length + 1 }, () => {
    const node = new Entity('Bubble', app), ball = new Sketch(), edge = new Sketch(), spark = new Sketch(), [cx, cy, cz] = toCamera
    app.root.addChild(node)
    ball.blob(0, 0, 0, 1, 1, 1, 20)
    // Two directions square to the camera's.
    const flat = Math.hypot(cx, cy), u = [-cy / flat, cx / flat, 0], v = [-cz * cx / flat, -cz * cy / flat, flat], on = (a: number, d: number): Point => [0, 1, 2].map(k => d * (Math.cos(a) * u[k] + Math.sin(a) * v[k])) as unknown as Point
    for (let i = 0; i < 32; i++) { const [a, b] = [i, i + 1].map(k => k * Math.PI / 16); edge.face(on(a, .92), on(a, 1), on(b, 1), on(b, .92)) }
    const [sx, sy, sz] = on(2.2, .6)
    spark.blob(sx + cx * .55, sy + cy * .55, sz + cz * .55, .11, .11, .11, 10)
    for (const [sketch, look] of [[ball, film], [edge, rim], [spark, shine]] as const) add('Film', sketch, look, node).render!.castShadows = false
    return node
  })
  // The mobile: a cross of wood and four felt shapes, over the mattress. It goes with the crib when that fades.
  const parts = things.instantiateRenderEntity(), kitLooks = new Map<StandardMaterial, StandardMaterial>()
  for (const render of parts.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) {
    const from = instance.material as StandardMaterial
    if (!kitLooks.has(from)) {
      const material = from.clone()
      if (material.diffuseMap) material.diffuseMap.anisotropy = 8
      material.update()
      kitLooks.set(from, material)
    }
    instance.material = kitLooks.get(from)!
    instance.castShadows = true
  }
  app.root.addChild(parts)
  const part = (name: string) => parts.findByName(name) as Entity
  const mobileTop = spec.mobile.z + 175, cross = part('Mobile'), felt = [0, 1, 2, 3].map(i => part('Felt ' + i))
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
  const reaching = { x: baby.rest.x, y: baby.rest.y, z: baby.rest.z, open: 0, stir: 0 }
  function drawHazards(clock: NurseryClock, pose: GarageCar, seconds: number) {
    const { time } = clock, { monitor } = spec, lights = lightsOf(clock), ride = session.hazards.carried(session.state.car)
    for (const row of [monitorLights, nightLights]) row.forEach((node, i) => light(node, i >= lights ? lamps.off : clock.awake ? lamps.red : i < 2 ? lamps.green : i < 4 ? lamps.amber : lamps.red))
    rings.forEach((node, i) => {
      node.enabled = clock.noise > .12
      if (!node.enabled) return
      const size = monitor.reach * (1 - .85 * ((time * 1.5 + i / 3) % 1))
      light(node, clock.noise < .5 ? lamps.green : clock.noise < .8 ? lamps.amber : lamps.red)
      place(node, monitor.x, monitor.y, 1 + i * .3)
      node.setLocalScale(size, 1, size)
    })

    // It holds a car from behind, by its fingertips, or its driver would lose sight of it.
    // The baby stirs as the noise climbs, lifts its head when it wakes, and reaches. The hand glides, whatever it is told to do next.
    const awake = clock.awake > 0, holding = ride?.by === 'hand', back = Math.atan2(pose.y - baby.bars.y, pose.x - baby.bars.x), to = holding ? { x: pose.x - 44 * Math.cos(back), y: pose.y - 44 * Math.sin(back), z: pose.z + 13, open: .75 } : awake ? handAt(baby, time) : { ...baby.rest, open: 0 }
    const keep = holding ? 0 : Math.exp(-seconds * 22), breath = Math.sin(time * Math.PI / 2)
    for (const k of ['x', 'y', 'z', 'open'] as const) reaching[k] = to[k] + (reaching[k] - to[k]) * keep
    reaching.stir += ((awake ? 1 : 0) - reaching.stir) * (1 - Math.exp(-seconds * 5))
    asleep.enabled = face.enabled = !isHidden('crib')
    asleep.setLocalScale(1, 1 + .004 * breath, 1)
    place(face, head.x, head.y, head.z + 36 + 24 * reaching.stir, -.8 + .15 * Math.sin(time * 1.3) * reaching.stir, .1 * reaching.stir, .25 * reaching.stir)
    shut.enabled = !awake
    open.enabled = awake
    const { shoulder, bars } = baby, inBars = Math.hypot(reaching.x - baby.rest.x, reaching.y - baby.rest.y) < 30 ? 0 : 1
    rolls.forEach((node, i) => {
      const k = (i + .5) / rolls.length, bent = { x: (shoulder.x + reaching.x) / 2 + (bars.x - (shoulder.x + reaching.x) / 2) * inBars, y: (shoulder.y + reaching.y) / 2 + (bars.y - (shoulder.y + reaching.y) / 2) * inBars, z: Math.max(bars.z, reaching.z) * inBars + shoulder.z * (1 - inBars) }
      const along = (a: number, b: number, c: number) => (1 - k) ** 2 * a + 2 * k * (1 - k) * b + k * k * c
      place(node, along(shoulder.x, bent.x, reaching.x), along(shoulder.y, bent.y, reaching.y), along(shoulder.z, bent.z, reaching.z))
      node.enabled = !isHidden('crib') || node.getPosition().z / metres > bars.y
    })
    place(hand, reaching.x, reaching.y, reaching.z, Math.atan2(reaching.y - bars.y, reaching.x - bars.x))
    hand.enabled = asleep.enabled || awake
    fingers.forEach((node, i) => node.setLocalEulerAngles(0, i === 4 ? 55 : (1.5 - i) * -11 * reaching.open, -78 * (1 - reaching.open)))
    const about = awake && !holding ? handAt(baby, time) : undefined
    landing.enabled = !!about && (about.warning || about.grabbing)
    if (landing.enabled) {
      const size = baby.radius * (about!.grabbing ? 1.1 : 1.9 - .8 * Math.min(1, about!.open))
      place(landing, baby.grab.x, baby.grab.y, baby.grab.z + 2, Math.PI / 2, -Math.atan((baby.grab.z - baby.put.z) / (baby.put.y - baby.grab.y)))
      landing.setLocalScale(size, 1, size)
    }

    const blown = bubblesAt(spec.bubbles, time)
    bubbles.forEach((node, i) => {
      const b = blown[i], floating = !b && ride?.by === 'bubble'
      node.enabled = floating || !!b && !b.gone && !clock.popped[i]
      if (!node.enabled) return
      const size = Math.max(.02, (b ? b.size : 1.12) * spec.bubbles.radius * (1 + .03 * Math.sin(time * 5 + i)))
      place(node, b ? b.x : pose.x, b ? b.y : pose.y, b ? b.z : pose.z + 7)
      node.setLocalScale(size, size, size)
    })
    const { up, falling } = horseAt(time)
    place(horse, spec.horse.x, spec.horse.y1, 0)
    horse.setRotation(tip.setFromAxisAngle(Vec3.RIGHT, up * 33))
    footprints.forEach(node => { node.enabled = falling && up < .8 })
    const hung = mobileAt(spec.mobile, time)
    hung.forEach((shape, i) => place(felt[i], shape.x, shape.y, spec.mobile.z, time * .7 + i))
    for (const node of [cross, ...felt]) node.enabled = !isHidden('crib')
    place(cross, spec.mobile.x, spec.mobile.y, mobileTop, Math.atan2(hung[0].y - spec.mobile.y, hung[0].x - spec.mobile.x))
    const rail = trainAt(spec.train, time)
    rail.cars.forEach((c, i) => place(wagons[i], c.x, c.y, 0, c.heading))
    place(arm, postX, postY, 34, barrier.heading)
    arm.rotateLocal(-78 * (1 - rail.down), 0, 0)
    flashers.forEach(pair => pair.forEach((node, k) => light(node, rail.warning && Math.floor(time * 4) % 2 === k ? lamps.red : lamps.off)))
  }

  // ---------------------------------------------------------------- the car
  const car = new Entity('Car', app)
  app.root.addChild(car)
  const foot = contactShadow(app, 'Car', { halfX: 19, halfY: 9, round: 4 }, metres), lit = [...roadLight.light[0]], shone = [0, 0, 0]
  let body: Entity | undefined, painted: StandardMaterial[] = []
  async function setCar(model: GarageCarModel) {
    const asset = new Asset(model.name, 'container', { url: model.model })
    app.assets.add(asset)
    await new Promise((resolve, reject) => {
      asset.once('load', resolve)
      asset.once('error', reject)
      app.assets.load(asset)
    })
    painted = []
    shone.fill(0)
    const next = (asset.resource as unknown as { instantiateRenderEntity(): Entity }).instantiateRenderEntity()
    next.setLocalScale(carScale, carScale, carScale)
    for (const render of next.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        const material = (instance.material as StandardMaterial).clone()
        if (material.name === 'Paint') material.diffuse = new Color((model.tint >> 16 & 255) / 255, (model.tint >> 8 & 255) / 255, (model.tint & 255) / 255)
        material.envAtlas = reflections
        material.update()
        painted.push(material)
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
  function draw(view: View, pose: GarageCar, props: LooseProp[], clock: NurseryClock) {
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
    foot.enabled = car.enabled && !pose.wreck && pose.phase === 'surface' && !(pose.lift ?? 0)
    place(foot, pose.x, pose.y, pose.z + .5, pose.heading)
    // Cars take the soft light of wherever they are: bright on the tables, dim beneath the crib.
    const here = roadLight.light[Math.round(session.state.sample / roadLight.every) % roadLight.light.length], lift = 1 + shadeLift * Math.exp(-(.3 * here[0] + .6 * here[1] + .1 * here[2]) / .35)
    lit.forEach((now, k) => { lit[k] = now + (Math.max(carLeast, here[k] * lift) - now) * .08 })
    if (lit.some((now, k) => Math.abs(now - shone[k]) > .015)) {
      lit.forEach((now, k) => { shone[k] = now })
      for (const material of painted) {
        material.ambient = new Color(shone[0], shone[1], shone[2])
        material.update()
      }
    }
    const shown = performance.now()
    const seconds = Math.min(.05, (shown - drawnAt) / 1000)
    rollBalls([pose], seconds)
    drawnAt = shown
    drawHazards(clock, pose, seconds)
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
    inView.center.set(focus.x, focus.y - .3, focus.z)
    sunOnRoom.shadowBounds = inView
    camera.lookAt(focus)
    app.render()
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
  draw(session.state.car, session.state.car, session.props, session.hazards.clock)
  warm()
  return { draw, setCar }
}

const roofs = () => shapes.filter((s): s is Box & NurseryShape => !!s.roof && s.k === 'box')
