// Draws the Nursery, for its preview page and for rooms. What stands still comes from Blender (art/nursery/build_nursery_art.py) with its soft light baked on;
// the sun is live, so whatever moves throws a true shadow. How the baked light, the two suns and the fading work is Home Office's
// (office-render.ts). The bubbles, the balls, the monitor's lights and the lullaby's button are made here.
import { looseBooks } from '../garage/loose-books-view.ts'
import { BUFFER_STATIC, INDEXFORMAT_UINT16, INDEXFORMAT_UINT32, IndexBuffer, PRIMITIVE_TRIANGLES,
  ADDRESS_CLAMP_TO_EDGE, Application, BLEND_NORMAL, BUFFER_DYNAMIC, BoundingBox, Color, DEVICETYPE_WEBGL2, Entity, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer,
  MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT,
  TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, VertexBuffer, VertexFormat, createGraphicsDevice,
} from 'playcanvas'
import type { GraphNode, RenderComponent } from 'playcanvas'
import { ballPit, ballStep } from './balls.ts'
import { handAt, lullabyAt } from './baby.ts'
import type { BabyLife, BabySpec } from './baby.ts'
import { babyModel } from './baby-model.ts'
import { roomReflections } from '../reflections.ts'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
import { bobble, onStuds, studSounds } from './bricks.ts'
import { bubblesAt, horseAt, inBalls, mobileAt, onRails, trainAt } from './hazards.ts'
import type { nurseryHazards, NurseryRide } from './hazards.ts'
import babyUrl from '../assets/nursery/nursery-baby.bin?url&no-inline'
import babySkinUrl from '../assets/nursery/nursery-baby.webp?url&no-inline'
import envUrl from '../assets/nursery/nursery-env.webp?url&no-inline'
import lightUrl from '../assets/nursery/nursery-lightmap.webp?url&no-inline'
import roadLight from '../assets/nursery/nursery-light.json' with { type: 'json' }
import picturesUrl from '../assets/nursery/nursery-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/nursery/nursery-pictures-phone.glb?url&no-inline'
import roomUrl from '../assets/nursery/nursery-room.glb?url'
import '../model-decoder.ts'
import shadeUrl from '../assets/nursery/nursery-shade.webp?url&no-inline'
import phoneShadeUrl from '../assets/nursery/nursery-shade-phone.webp?url&no-inline'
import thingsUrl from '../assets/nursery/nursery-things.glb?url'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import type { GarageCar, garageWorld, LooseProp } from '../garage/garage-physics.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { changeShader, lightLevels, lightTop } from '../garage/room-light.ts'
import { cameraPitch } from '../isometric.ts'
import { cribGate, gateAt } from './crib-gate.ts'
import { nursery, shownAs } from './nursery-course.ts'
import type { NurseryShape } from './nursery-course.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
/** `hazards` says what the time is and what the baby does with it. In a room that is what the server says. */
type Session = { world: ReturnType<typeof garageWorld>; hazards: Pick<ReturnType<typeof nurseryHazards>, 'clock' | 'baby'>; /** For the campaign: the bubble machine is not in the room, and is not heard. */ noBubbles?: boolean }
export type NurseryPose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase' | 'vx' | 'vy'> & Partial<Pick<GarageCar, 'lift' | 'slide'>>
  & { wreck?: { towards: number; angle: number; fade: number }; ride?: NurseryRide }
/** `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type NurseryDrawing = { mine?: number; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number }
  /** For the campaign: a baby out of its crib, how far open the crib's front is (0 to 1), and a camera of its own for a scene, in game units. */
  loose?: { spec: BabySpec; life: BabyLife; time: number; lift: number; dummy: boolean; place: { x: number; y: number; heading: number }; /** Radians it is tipped head down, going over an edge. */ tip?: number; /** In a scene of its own it is never drawn thin to show a car behind it. */ solid?: boolean }
  side?: number; /** How much further than that it has swung, rad. */ knock?: number; shot?: { from: readonly number[]; at: readonly number[]; fov: number } }
type Box = Extract<NurseryShape, { k: 'box' | 'can' }>
const { track, shapes, hazards: spec } = nursery
/** What the monitor plays, a music box's tune of our own: Hz, and s from one note to the next. */
const tune = [784, 659, 587, 784, 659, 523, 587, 659, 880, 784, 587, 523], beat = .42
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, rad = Math.PI / 180, carScale = 10 * metres, faded = .12
const barely = .03                                         // the doll's house is driven through: its roof and windows would lie over the road like stains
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
/** A picture whose numbers must reach the GPU untouched: no colour management, no premultiplied alpha. */
const plainPicture = async (url: string) => createImageBitmap(await download(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })

/** `dropSide` has the front of the crib in pieces of its own, which `side` in what is drawn lets down (crib-gate.ts). */
export async function nurseryRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], session: Session, { dropSide = false } = {}) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  const { support } = session.world, route = garageCourse(track)
  // Phones have smaller pictures (On a phone, in art/nursery/README.md).
  const onPhone = smallPictures(garageQuality()), pictureFile = loadModel(app, 'Nursery pictures', onPhone ? phonePicturesUrl : picturesUrl)
  const [room, things, lightPicture, shadePicture, envPicture, babyFile, babySkin] = await Promise.all([loadModel(app, 'Nursery', roomUrl, pictureFile), loadModel(app, 'Things', thingsUrl), plainPicture(lightUrl), plainPicture(onPhone ? phoneShadeUrl : shadeUrl), plainPicture(envUrl), download(babyUrl).then(file => file.arrayBuffer()), download(babySkinUrl).then(file => createImageBitmap(file))])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const reflections = app.scene.envAtlas = roomReflections(device, panorama)
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun: as strong and as warm as SUN and SUN_COLOUR in art/nursery/build_nursery_art.py, whose bounced light is baked. It shines twice.
  // On what moves, past everything. And on the room, past only what moves: the still things' soft shadows are baked.
  const sunshine = (name: string, mask: number, shadowBias: number, normalOffsetBias: number) => {
    const node = new Entity(name, app)
    node.addComponent('light', { type: 'directional', color: new Color(1, .946, .867), intensity: 1.75, mask, castShadows: true, shadowType: SHADOW_PCF3_32F,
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
  const solid: number[] = [], spot = new Vec3(), leaves: { node: Entity; half: 'lower' | 'upper' }[] = []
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
      // Whether a triangle belongs is settled before it is added. Taking it off the end again is slow in Safari, which copies the whole list.
      for (let k = 0; k < order.length; k += 3) {
        const [a, b, c] = [order[k], order[k + 1], order[k + 2]].map(i => where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)))
        if (Math.max(a.z, b.z, c.z) >= atTheWall) solid.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      }
      parts.push({ instance, solid: material, glass: looks.get(material)! })
      if (dropSide && g === 'crib bars') {
        // The front of the crib comes away from the rest: the same corners, with the triangles shared out between what stays and its two
        // halves. What is below its foot is out of sight in the mattress, and is left out.
        const mesh = instance.mesh!, lists = { rest: [] as number[], lower: [] as number[], upper: [] as number[], rail: [] as number[] }, { y: front, x0, x1, near, foot, fold, railMiddle, slim, shorter } = cribGate
        for (let k = 0; k < order.length; k += 3) {
          const its = [order[k], order[k + 1], order[k + 2]], corners = its.map(i => { const { x, y, z } = where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)); return { x: x / metres, y: z / metres, z: y / metres } })
          const high = Math.max(...corners.map(({ z }) => z))
          if (!corners.every(({ x, y }) => Math.abs(y - front) < near && x > x0 && x < x1)) lists.rest.push(...its)
          else if (high > fold + 2) { lists.upper.push(...its); if (high > railMiddle - 5) lists.rail.push(...its) }
          else if (high > foot.z + 5) lists.lower.push(...its)
        }
        if (!lists.upper.length) continue
        const big = mesh.vertexBuffer.numVertices > 65535
        const cut = (list: number[]) => { const made = new Mesh(device); made.vertexBuffer = mesh.vertexBuffer; made.aabb = mesh.aabb; made.indexBuffer[0] = new IndexBuffer(device, big ? INDEXFORMAT_UINT32 : INDEXFORMAT_UINT16, list.length, BUFFER_STATIC, (big ? new Uint32Array(list) : new Uint16Array(list)).buffer); Object.assign(made.primitive[0], { type: PRIMITIVE_TRIANGLES, base: 0, count: list.length, indexed: true }); return made }
        /** This much of it, on a node that hangs from `parent` with its own point `y`, `z` at the parent's. */
        const hang = (list: number[], parent: Entity, y: number, z: number) => {
          const node = new Entity('Crib front', app), piece = new MeshInstance(cut(list), material)
          piece.castShadows = false
          piece.mask = MASK_AFFECT_LIGHTMAPPED
          node.addComponent('render', { meshInstances: [piece], castShadows: false })
          parent.addChild(node)
          node.setLocalPosition(where.getTranslation().sub(new Vec3(0, z * metres, y * metres)))
          node.setLocalEulerAngles(where.getEulerAngles())
          node.setLocalScale(where.getScale())
          fades(g, node.render!, [{ instance: piece, solid: material, glass: looks.get(material)! }])
        }
        for (const half of ['lower', 'upper'] as const) {
          const node = new Entity('Crib front, ' + half, app), { y, z } = gateAt(0)[half]
          app.root.addChild(node)
          node.setLocalScale(shorter, 1, 1)
          hang(lists[half], node, y, z)
          leaves.push({ node, half })
          if (half === 'upper') continue
          // A slimmer rail along its foot, which its bars stand in.
          const rail = new Entity('Crib foot rail', app)
          node.addChild(rail)
          rail.setLocalPosition(0, 0, (front - y) * metres)
          rail.setLocalScale(1, slim, slim)
          hang(lists.rail, rail, front, railMiddle)
        }
        instance.mesh = cut(lists.rest)
      }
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
  let hidden = new Set<string>()
  const isHidden = (g: string) => hidden.has(g)
  function fadeWhatHides(cars: View[]) {
    hidden = new Set(hiding.filter(r => r.g && cars.some(car => hides(r, car))).map(r => r.g!))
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
      const by = goal > was ? Math.min(goal, was + step) : Math.max(goal, was - step), opacity = 1 - (1 - (g === 'house' ? barely : faded)) * by * by * (3 - 2 * by)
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
  // What moves and has a model hangs from a node of its own (art/nursery/moving.py).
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
  const books = looseBooks(app, track, metres)
  const loose = new Map(track.loose.map(item => [item.name, books.get(item.name) ?? part(shownAs(item.name))]))

  // ---------------------------------------------------------------- what moves
  const own = { x: 0, y: 0, heading: 0 }
  const glowing = (c: string) => { const material = materialFor(c); material.emissive = colourOf(c); material.update(); return material }
  const lamps = { off: materialFor('#a9b3ae'), green: glowing('#4fd06a'), amber: glowing('#ffb02e'), red: glowing('#ff4a3d'), sleepy: glowing('#b9a2ff') }
  const lamp = (parent: Entity, radius: number, thick: number) => {
    const s = new Sketch()
    s.can(0, 0, 0, thick, radius, 14)
    return add('Lamp', s, lamps.off, parent)
  }
  const light = (node: Entity, material: StandardMaterial) => { const [instance] = node.render!.meshInstances; if (instance.material !== material) instance.material = material }
  // The monitor's five lights. Green: the lullaby is ready. Lilac, going out one by one: how long the baby still sleeps. Amber, coming on one by one: it is winding up again.
  const monitorLights = Array.from({ length: 5 }, (_, i) => { const node = lamp(app.root as Entity, 6, 3); place(node, spec.monitor.x + (i - 2) * 16, spec.monitor.y - 16, 109); return node })
  // The lullaby's button: a soft cap with a moon on it in a low rim, and a ring round it that glows while it is ready.
  const button = new Entity('Lullaby button', app), size = spec.lullaby.radius
  app.root.addChild(button)
  place(button, spec.lullaby.x, spec.lullaby.y, 0)
  const ringOf = (inner: number, outer: number, z: number) => { const s = new Sketch(); for (let i = 0; i < 32; i++) { const [a, b] = [i, i + 1].map(k => k * Math.PI / 16), at = (angle: number, d: number): Point => [d * Math.cos(angle), d * Math.sin(angle), z]; s.face(at(a, inner), at(a, outer), at(b, outer), at(b, inner)) } return s }
  const cap = new Entity('Cap', app), rimShape = new Sketch(), capShape = new Sketch(), moon = new Sketch()
  rimShape.can(0, 0, 0, 1.6, size, 32)
  capShape.blob(0, 0, 0, size * .84, size * .84, 5, 28)
  for (let i = 0; i < 16; i++) {
    // A crescent: between the edge of one circle and that of another a little to its side.
    const at = (k: number, inner: boolean): Point => { const a = .75 + (2 * Math.PI - 1.5) * k / 16, d = size * .5; return inner ? [d * (.36 + .77 * Math.cos(.95 + (2 * Math.PI - 1.9) * k / 16)), d * .77 * Math.sin(.95 + (2 * Math.PI - 1.9) * k / 16), 5.4] : [d * Math.cos(a), d * Math.sin(a), 5.4] }
    moon.face(at(i, true), at(i, false), at(i + 1, false), at(i + 1, true))
  }
  button.addChild(cap)
  add('Rim', rimShape, materialFor('#f4efe4'), button)
  add('Cap', capShape, materialFor('#8d7ad0'), cap)
  add('Moon', moon, glowing('#ffe39a'), cap).render!.castShadows = false
  const ready = add('Ready', ringOf(1.08, 1.3, 1), lamps.green, button)
  ready.render!.castShadows = false
  // Notes that float up: from the monitor while it plays, and over the crib for as long as the baby sleeps, for whoever is there. They face the camera.
  const notes = Array.from({ length: 6 }, (_, i) => {
    const s = new Sketch(), [cx, cy, cz] = toCamera, flat = Math.hypot(cx, cy), u = [-cy / flat, cx / flat, 0], v = [-cz * cx / flat, -cz * cy / flat, flat]
    const on = (a: number, b: number): Point => [0, 1, 2].map(k => a * u[k] + b * v[k]) as unknown as Point
    s.face(...Array.from({ length: 14 }, (_, k) => { const a = k * Math.PI / 7; return on(6.4 * Math.cos(a), 4.8 * Math.sin(a) + 1.6 * Math.cos(a)) }))
    s.face(on(4.2, 1), on(6.4, 1), on(6.4, 25), on(4.2, 25))
    s.face(on(6.4, 25), on(6.4, 18), on(14, 12), on(14, 17))
    const node = add('Note', s, i % 2 ? lamps.sleepy : glowing('#ffe39a'))
    node.render!.castShadows = false
    return node
  })
  // The rocking horse stands on its low stage and tips over the edge of it: forwards until its ends are down on the road, and back
  // until it lies on its rockers. It never fades: the far side of the lane is always in sight past its head.
  const horse = part('Rocking horse'), { apart } = spec.horse, length = spec.horse.y1 - spec.horse.y
  const stage = shapes.find((s): s is Box & NurseryShape => s.k === 'box' && s.n === 'Rocking horse stand')!
  const stageTop = stage.z1 * metres + .0025, stageEdge = spec.horse.y1 * metres - (stage.y - stage.halfY) * metres
  /** How high the horse has to be, tipped this far, for its rockers to lie on the stage and the road and go through neither. */
  const horseHigh = (tipped: number) => Math.max(...rockerSoles.map(([y, z]) => { const ahead = y * Math.cos(tipped) - z * Math.sin(tipped), high = y * Math.sin(tipped) + z * Math.cos(tipped); return (ahead < stageEdge ? stageTop : 0) - high }))
  // Where the rockers come down: a soft dark stripe that the floor shows through, not a painted one.
  const shadowy = seeThrough(materialFor('#3d3128'))
  shadowy.opacity = .42
  shadowy.depthWrite = false
  shadowy.update()
  const footprints = [-1, 1].map(side => { const s = new Sketch(); s.face([-9, 0, 0], [9, 0, 0], [9, length, 0], [-9, length, 0]); const node = add('Shadow', s, shadowy); node.render!.castShadows = false; place(node, spec.horse.x + side * apart, spec.horse.y, .5); return node })
  const { baby } = spec, knitted = [...looks.keys()].find(look => look.name === 'knit'), doll = babyModel(app, babyFile, babySkin, knitted, seeThrough)

  // The bubble machine blows from a hoop on its side.
  const hoop = part('Hoop')
  place(hoop, spec.bubbles.x - 36, spec.bubbles.y, spec.bubbles.z + 26)
  const film = materialFor('#bfe6f5')
  // Soap film: almost nothing to see but what it reflects, in the colours a thin film gives.
  Object.assign(film, { opacity: .16, blendType: BLEND_NORMAL, depthWrite: false, gloss: .98, useIridescence: true, iridescence: 1, iridescenceRefractionIndex: 1.33, iridescenceThicknessMin: 250, iridescenceThicknessMax: 650, opacityFadesSpecular: false })
  film.update()
  const shine = glowing('#ffffff'), rim = materialFor('#ffffff')
  Object.assign(rim, { opacity: .5, blendType: BLEND_NORMAL, depthWrite: false })
  rim.update()
  // Inside the edge, the pink and the blue-green a soap film shows where it is seen edge on.
  const tints = ['#ff8fd0', '#7fe6f2'].map((c, k) => { const tint = materialFor(c); Object.assign(tint, { opacity: k ? .16 : .22, blendType: BLEND_NORMAL, depthWrite: false }); tint.update(); return tint })
  // One for each row and one for each car, for when it floats. The ring faces the camera, so that its edge is always clear to see.
  const bubbles = Array.from({ length: spec.bubbles.rows.length + chosen.length }, () => {
    const node = new Entity('Bubble', app), ball = new Sketch(), edge = new Sketch(), spark = new Sketch(), [cx, cy, cz] = toCamera
    app.root.addChild(node)
    ball.blob(0, 0, 0, 1, 1, 1, 20)
    // Two directions square to the camera's.
    const flat = Math.hypot(cx, cy), u = [-cy / flat, cx / flat, 0], v = [-cz * cx / flat, -cz * cy / flat, flat], on = (a: number, d: number): Point => [0, 1, 2].map(k => d * (Math.cos(a) * u[k] + Math.sin(a) * v[k])) as unknown as Point
    for (let i = 0; i < 32; i++) { const [a, b] = [i, i + 1].map(k => k * Math.PI / 16); edge.face(on(a, .955), on(a, 1), on(b, 1), on(b, .955)) }
    const rings = tints.map((_, k) => { const ring = new Sketch(), inner = .895 - k * .07, outer = .955 - k * .06; for (let i = 0; i < 32; i++) { const [a, b] = [i, i + 1].map(n => n * Math.PI / 16); ring.face(on(a, inner), on(a, outer), on(b, outer), on(b, inner)) } return ring })
    const [sx, sy, sz] = on(2.2, .6)
    spark.blob(sx + cx * .55, sy + cy * .55, sz + cz * .55, .13, .075, .075, 10)       // the window, bent round it
    const [tx, ty, tz] = on(5.4, .62)
    spark.blob(tx + cx * .5, ty + cy * .5, tz + cz * .5, .05, .05, .05, 8)              // and the far side of the room, fainter
    for (const [sketch, look] of [[ball, film], [rings[0], tints[0]], [rings[1], tints[1]], [edge, rim], [spark, shine]] as const) add('Film', sketch, look, node).render!.castShadows = false
    return node
  })
  // The mobile: a cross of wood and four felt shapes, over the daybed. It goes with that when it fades.
  const mobileTop = spec.mobile.z + 175, cross = part('Mobile'), felt = [0, 1, 2, 3].map(i => part('Felt ' + i))
  // The train, its lamps and its barrier.
  const wagons = ['Engine', 'Wagon 1', 'Wagon 2'].map(part)
  const { barrier } = spec.train, off = (u: number, v: number) => [barrier.x + u * Math.cos(barrier.heading) - v * Math.sin(barrier.heading), barrier.y + u * Math.sin(barrier.heading) + v * Math.cos(barrier.heading)] as const
  const arm = part('Barrier'), posts = [off(0, -barrier.half - 8), off(30, barrier.half + 8)], [postX, postY] = posts[0]
  const post = part('Crossing post'), secondPost = post.clone() as Entity
  app.root.addChild(secondPost)
  const flashers = [post, secondPost].map((node, i) => { const [x, y] = posts[i]; place(node, x, y, 0); return [0, 1].map(k => { const node = lamp(app.root as Entity, 6.6, 3); place(node, x + (k ? 9 : -9), y, 60.5); return node }) })

  // The balls: one mesh for each colour, drawn once for all of them.
  const balls = ballPit(spec.pit, undefined, undefined, toCamera), { ball } = spec.pit, paints = ['#e8635a', '#f3c046', '#5fb37c', '#5d95d3', '#f4efe4']
  // A ball is round to look at, with the seam where its halves were joined: a fine darker line that shows it rolling.
  const lats = [0, 30, 60, 84, 88.6, 91.4, 96, 120, 150, 180].map(d => d * Math.PI / 180), tones = [255, 255, 255, 255, 222, 222, 255, 255, 255, 255], lons = 28
  const corners: number[] = [], turned: number[] = [], shades: number[] = []
  const corner = (i: number, j: number) => {
    const up = lats[i], turn = 2 * Math.PI * j / lons, n = [Math.sin(up) * Math.cos(turn), Math.cos(up), Math.sin(up) * Math.sin(turn)]
    corners.push(...n.map(v => v * ball * metres)); turned.push(...n); shades.push(tones[i], tones[i], tones[i], 255)
  }
  for (let i = 0; i + 1 < lats.length; i++) for (let j = 0; j < lons; j++) {
    if (i) for (const [a, b] of [[i, j], [i, j + 1], [i + 1, j + 1]]) corner(a, b)
    if (i + 2 < lats.length) for (const [a, b] of [[i, j], [i + 1, j + 1], [i + 1, j]]) corner(a, b)
  }
  const roundMesh = new Mesh(device)
  roundMesh.setPositions(corners)
  roundMesh.setNormals(turned)
  roundMesh.setColors32(shades)
  roundMesh.update()
  const format = VertexFormat.getDefaultInstancingFormat(device)
  // Each lies as it fell: a turn of its own to begin with, kept as it rolls.
  const turns = new Float32Array(balls.count * 4), wasX = balls.x.slice(), wasY = balls.y.slice()
  for (let i = 0, seed = 11; i < balls.count; i++) {
    const q = [0, 0, 0, 0].map(() => (seed = seed * 16807 % 2147483647) / 2147483647 - .5), l = Math.hypot(...q) || 1
    q.forEach((v, k) => { turns[i * 4 + k] = v / l })
  }
  const piles = paints.map((c, k) => {
    const mine = Array.from({ length: balls.count }, (_, i) => i).filter(i => (i * 7 + (i >> 3)) % paints.length === k), matrices = new Float32Array(mine.length * 16)
    const material = materialFor(c)
    material.gloss = .9                                     // blown plastic, shiny
    material.diffuseVertexColor = true
    material.update()
    const node = new Entity('Balls ' + c, app), instance = new MeshInstance(roundMesh, material)
    node.addComponent('render', { meshInstances: [instance], castShadows: true })
    app.root.addChild(node)
    mine.forEach((_, i) => { matrices[i * 16 + 15] = 1 })
    const buffer = new VertexBuffer(device, format, mine.length, { usage: BUFFER_DYNAMIC, data: matrices.buffer as ArrayBuffer })
    instance.setInstancing(buffer)
    instance.cull = false
    return { mine, matrices, buffer }
  })
  let rolled = 0, drawnBalls = false
  function rollBalls(cars: readonly Parameters<typeof balls.step>[0][number][], seconds: number) {
    rolled = Math.min(rolled + seconds, 3 * ballStep)
    while (rolled >= ballStep) { balls.step(cars); rolled -= ballStep }
    if (drawnBalls && !balls.awake) return
    drawnBalls = true
    for (const { mine, matrices, buffer } of piles) {
      mine.forEach((ballAt, i) => {
        const t = ballAt * 4, dx = balls.x[ballAt] - wasX[ballAt], dy = balls.y[ballAt] - wasY[ballAt], went = Math.hypot(dx, dy)
        let x = turns[t], y = turns[t + 1], z = turns[t + 2], w = turns[t + 3]
        if (went > .01) {
          // Rolling, not sliding: it turns about the line across its way, by how far it went over how big it is.
          const half = went / ball / 2, k = Math.sin(half) / went, ax = dy * k, az = -dx * k, aw = Math.cos(half)
          const nx = aw * x + ax * w - az * y, ny = aw * y + az * x - ax * z, nz = aw * z + az * w + ax * y, nw = aw * w - ax * x - az * z, l = Math.hypot(nx, ny, nz, nw)
          x = turns[t] = nx / l; y = turns[t + 1] = ny / l; z = turns[t + 2] = nz / l; w = turns[t + 3] = nw / l
          wasX[ballAt] = balls.x[ballAt]; wasY[ballAt] = balls.y[ballAt]
        }
        const m = i * 16
        matrices[m] = 1 - 2 * (y * y + z * z); matrices[m + 1] = 2 * (x * y + z * w); matrices[m + 2] = 2 * (x * z - y * w)
        matrices[m + 4] = 2 * (x * y - z * w); matrices[m + 5] = 1 - 2 * (x * x + z * z); matrices[m + 6] = 2 * (y * z + x * w)
        matrices[m + 8] = 2 * (x * z + y * w); matrices[m + 9] = 2 * (y * z - x * w); matrices[m + 10] = 1 - 2 * (x * x + y * y)
        matrices[m + 12] = balls.x[ballAt] * metres; matrices[m + 13] = balls.z[ballAt] * metres; matrices[m + 14] = balls.y[ballAt] * metres
      })
      buffer.setData(matrices.buffer as ArrayBuffer)
    }
  }
  const tip = new Quat()
  /** Whether the baby is between this car and the camera. */
  function coversCar(life: BabyLife, time: number, car: View) {
    const { act, t } = life.actAt(time), k = Math.min(1, t / act.long), x = act.a.x + (act.b.x - act.a.x) * k, y = act.a.y + (act.b.y - act.a.y) * k, high = act.kind === 'sit' ? 260 : 130
    return hides({ x, y, z0: baby.floor, z1: baby.floor + high, halfX: 60, halfY: 60, heading: 0 } as Box, car)
  }
  let sunk = 0
  const reaching = { x: 0, y: 0, z: 0, held: 0 }, grip = { back: 13, over: 19 }
  /** `watched`: whose view this is; the baby looks at the first of them. */
  const sound = hazardSounds(), { knock, hold } = hazardVoices(), clack = studSounds(spec.studs, sound)
  function drawHazards(poses: (NurseryPose | undefined)[], watched: NurseryPose[], seconds: number, loose?: NurseryDrawing['loose']) {
    const { clock } = session.hazards, { time } = clock, life = session.hazards.baby(), lullaby = lullabyAt(clock.lulls, time), taken = poses.find(pose => pose?.ride?.by === 'hand')
    const { left } = lullaby, lights = lullaby.ready ? 5 : left ? Math.ceil(5 * left) : Math.floor(5 * lullaby.back), asleep = !loose && left > 0 && life.actAt(time).act.kind === 'nap'
    monitorLights.forEach((node, i) => light(node, i >= lights ? lamps.off : lullaby.ready ? lamps.green : left ? lamps.sleepy : lamps.amber))
    // The cap goes down with a car and stays down until it is ready again.
    sunk += Math.max(-seconds * 3, Math.min(seconds * 12, Number(!lullaby.ready) - sunk))
    cap.setLocalPosition(0, (1.4 - 3.2 * sunk) * metres, 0)
    ready.enabled = lullaby.ready
    if (ready.enabled) { const wide = size * (1 + .06 * Math.sin(time * 4)); ready.setLocalScale(wide, 1, wide) }
    notes.forEach((node, i) => {
      const byCrib = i > 2, k = (time * .4 + i / 3) % 1, { pen, floor } = baby
      node.enabled = byCrib ? asleep && !isHidden('crib') && i - 3 < Math.ceil(3 * left) : lullaby.since < tune.length * beat
      if (!node.enabled) return
      const [x, y, z] = byCrib ? [(pen.x0 + pen.x1) / 2 + 60, (pen.y0 + pen.y1) / 2, floor + 60] : [spec.monitor.x, spec.monitor.y - 16, 118], big = (byCrib ? 2.2 : 1.5) * Math.min(1, k * 6, (1 - k) * 4)
      place(node, x + 14 * Math.sin(k * 5 + i * 2) + (i % 3 - 1) * (byCrib ? 44 : 26), y, z + 70 * k)
      node.setLocalScale(big, big, big)
    })
    // It has a car by its roof, the palm over the near side and the fingers round the far one. The hand darts down to it, and glides back afterwards.
    const about = handAt(baby, life, time), holding = taken?.ride?.spot
    if (taken && holding) Object.assign(reaching, { x: taken.x - holding.out[0] * grip.back, y: taken.y - holding.out[1] * grip.back, z: taken.z + grip.over })
    reaching.held = Math.max(0, Math.min(1, reaching.held + (holding ? seconds / .13 : -seconds * 4)))
    const glide = reaching.held * reaching.held * (3 - 2 * reaching.held), hand = about && reaching.held ? { x: about.x + (reaching.x - about.x) * glide, y: about.y + (reaching.y - about.y) * glide, z: about.z + (reaching.z - about.z) * glide, grip: glide } : undefined
    const looksAt = taken ?? watched[0] ?? spec.monitor
    if (loose) {
      // Low on its hands and knees, tall when it sits; it lies along the way it faces.
      const { place, spec: own, life: day, time: now, lift } = loose, high = day.actAt(now).act.kind === 'sit' ? 250 : 150
      const over = [40, -40, -120].some(back => watched.some(pose => hides({ x: place.x + Math.cos(place.heading) * back, y: place.y + Math.sin(place.heading) * back, z0: lift, z1: lift + high, halfX: 50, halfY: 50, heading: 0 } as Box, pose)))
      doll.draw(own, day, now, watched[0] ?? { ...place, x: place.x + 300 * Math.cos(place.heading), y: place.y + 300 * Math.sin(place.heading), z: 60 }, undefined, over && !loose.solid ? .6 : 0, lift * metres, loose.tip ? { by: loose.tip, ...place, z: own.floor + 40 } : undefined)
    } else doll.draw(baby, life, time, looksAt, hand, isHidden('crib') ? 1 : watched.some(pose => coversCar(life, time, pose)) ? .72 : 0)
    doll.suck(!!loose?.dummy)

    const blown = bubblesAt(spec.bubbles, time)
    bubbles.forEach((node, i) => {
      const b = blown[i], rider = b ? undefined : poses[i - blown.length], floating = rider?.ride?.by === 'bubble' ? rider : undefined, at = b ?? floating
      node.enabled = b ? !b.gone && !clock.popped[i] : !!floating
      if (!node.enabled || !at) return
      const size = Math.max(.02, (b ? b.size : 1.12) * spec.bubbles.radius * (1 + .03 * Math.sin(time * 5 + i)))
      place(node, at.x, at.y, b ? b.z : at.z + 7)
      node.setLocalScale(size, size, size)
    })
    const { up, falling } = horseAt(time)
    const tipped = horseTips.down + (horseTips.back - horseTips.down) * up
    place(horse, spec.horse.x, spec.horse.y1, horseHigh(tipped) / metres)
    horse.setRotation(tip.setFromAxisAngle(Vec3.RIGHT, tipped * deg))
    footprints.forEach(node => { node.enabled = falling && up < .8 })
    const hung = mobileAt(spec.mobile, time)
    hung.forEach((shape, i) => place(felt[i], shape.x, shape.y, spec.mobile.z, time * .7 + i))
    for (const node of [cross, ...felt]) node.enabled = !isHidden('daybed')
    place(cross, spec.mobile.x, spec.mobile.y, mobileTop, Math.atan2(hung[0].y - spec.mobile.y, hung[0].x - spec.mobile.x))
    const rail = trainAt(spec.train, time)
    rail.cars.forEach((c, i) => place(wagons[i], c.x, c.y, 0, c.heading))
    place(arm, postX, postY, 34, barrier.heading)
    arm.rotateLocal(-78 * (1 - rail.down), 0, 0)
    flashers.forEach(pair => pair.forEach((node, k) => light(node, rail.warning && Math.floor(time * 4) % 2 === k ? lamps.red : lamps.off)))

    // What each of them sounds like, to whoever is near enough to hear.
    const ear = watched[0] ?? spec.monitor, flash = Math.floor(time * 4) % 2
    sound('bell0', rail.warning && flash === 0, ear, barrier, 1320, 1250, .13)
    sound('bell1', rail.warning && flash === 1, ear, barrier, 1110, 1050, .13)
    // The train clatters over its rails for as long as it is out of the tunnel, and the arm claps down.
    const seen = rail.cars.filter(c => onRails(spec.train, c)), nearest = seen.sort((a, b) => Math.hypot(a.x - ear.x, a.y - ear.y) - Math.hypot(b.x - ear.x, b.y - ear.y))[0]
    hold('rails', nearest ? .24 : 0, ear, nearest ?? barrier, 800)
    knock('joints', !!nearest && time % .22 < .11, ear, nearest ?? barrier, 'plastic', .22, .7)
    knock('arm', rail.down > .97, ear, barrier, 'plastic', .4, .75)
    // The mobile turns to a few music-box notes.
    const chime = Math.floor(time / .75) % 4
    for (let i = 0; i < 4; i++) sound('mobile' + i, chime === i, ear, spec.mobile, [1047, 1319, 1568, 1319][i], [1045, 1316, 1565, 1316][i], .5)
    const doing = life.actAt(time).act
    if (doing.kind === 'crawl') {
      const k = Math.min(1, life.actAt(time).t / doing.long)
      knock('knees', time % .5 < .25, ear, { x: doing.a.x + (doing.b.x - doing.a.x) * k, y: doing.a.y + (doing.b.y - doing.a.y) * k }, 'soft', .35, .9)
    }
    sound('train', Math.hypot(rail.cars[0].x - barrier.x, rail.cars[0].y - barrier.y) < 130, ear, barrier, 380, 150, .5, true)
    // The button's click, and then the tune, from the monitor. Everyone hears that a little, wherever they are: the baby sleeps for them too.
    sound('press', lullaby.since < .2, ear, spec.lullaby, 320, 170, .09)
    const away = Math.min(240, Math.hypot(ear.x - spec.monitor.x, ear.y - spec.monitor.y)), from = { x: ear.x + away, y: ear.y }
    tune.forEach((hz, i) => { const t = lullaby.since - .25 - i * beat; sound('tune' + i, t >= 0 && t < beat, ear, from, hz, hz * .995, .8) })
    sound('rock', falling && up < .1, ear, spec.horse, 150, 68, .15)
    knock('rocker', falling && up < .1, ear, spec.horse, 'wood', .7, .7)
    sound('creak', !falling && up > .25 && up < .5, ear, spec.horse, 500, 610, .2)
    if (!session.noBubbles) blown.forEach((b, i) => {
      sound('puff' + i, !b.gone && b.age < .3, ear, spec.bubbles, 700, 1500, .22, true)
      sound('pop' + i, clock.popped[i] && !b.gone, ear, b, 1700, 420, .05)
    })
    sound('float', poses.some(pose => pose?.ride?.by === 'bubble'), ear, spec.bubbles, 520, 900, .3)
    if (about) {
      sound('coo', about.warning, ear, about, 420, 650, .34)
      sound('squeal', !!holding, ear, about, 720, 1080, .24)
    } else { sound('coo', false, ear, ear, 0, 0, 0); sound('squeal', !!holding, ear, ear, 720, 1080, .24) }
    watched.forEach((pose, i) => {
      const fast = Math.hypot(pose.vx, pose.vy)
      sound('balls' + i + Math.floor(time * 8) % 2, fast > 50 && inBalls(spec.pit, pose) > .25, ear, pose, 2300 + 500 * Math.sin(time * 31), 1300, .04, true)
    })
    // By its place in the room, not among those watched, or one car's clacks would go on from another's.
    poses.forEach((pose, i) => { if (pose && watched.includes(pose)) clack(i, pose, ear) })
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
  canvas.dataset.course = 'nursery'

  let drawnAt = 0
  /** Gives back where on the canvas `identify` is, for the marker over the driver's own car. */
  function draw(view: View, poses: (NurseryPose | undefined)[], props: Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[], scene: NurseryDrawing = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { mine, shared, identify, effect, loose: free, side = 0, knock = 0, shot } = scene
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
      // On the brick studs its body bobbles; the car itself, and the camera on it, do not. It comes on and dies away over a tenth of a second.
      car.rough += Math.max(-seconds * 10, Math.min(seconds * 10, Number(!pose.wreck && onStuds(spec.studs, pose)) - car.rough))
      const { up, side, pitch, roll, yaw } = bobble(pose), k = car.rough
      place(node, pose.x - side * k * Math.sin(pose.heading), pose.y + side * k * Math.cos(pose.heading), pose.z + (pose.lift ?? 0) + up * k, pose.heading + yaw * k, pose.pitch + pitch * k, pose.roll + roll * k)
      if (pose.wreck) {
        over.setFromAxisAngle(axis.set(Math.sin(pose.wreck.towards), 0, -Math.cos(pose.wreck.towards)), pose.wreck.angle * deg)
        node.setRotation(over.mul(node.getRotation()))
      }
      place(foot, pose.x, pose.y, pose.z + .5, pose.heading)
      // Cars take the soft light of wherever they are: bright on the tables, dim beneath the crib.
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
    // The baby's knees and hands move the balls as a car does.
    const wading = free && !free.lift ? [55, 0, -60, -115].flatMap(back => [-22, 22].map(to => { const { x, y, heading } = free.place, c = Math.cos(heading), s = Math.sin(heading); return { x: x + c * back - s * to, y: y + s * back + c * to, z: 0, heading, vx: c * 90, vy: s * 90 } })) : []
    rollBalls([...seen, ...wading], seconds)
    const gate = leaves.length ? gateAt(side * Math.PI + knock) : undefined
    for (const { node, half } of leaves) {
      const { y, z, by } = gate![half]
      node.setPosition(cribGate.post * (1 - cribGate.shorter) * metres, z * metres, y * metres)
      node.setRotation(over.setFromAxisAngle(Vec3.RIGHT, by * deg))
    }
    drawHazards(poses, shot ? [] : watched, seconds, free)
    fadeWhatHides(shot ? [] : watched)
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
    if (shot) {
      const [x, y, z] = shot.from, [ax, ay, az] = shot.at
      // On a phone held upright, wide enough to have in it what is there on one held sideways.
      camera.camera!.fov = Math.min(74, 2 / rad * Math.atan(Math.tan(shot.fov * rad / 2) * Math.max(1, 1.25 * h / w)))
      camera.setPosition(x * metres, z * metres, y * metres)
      camera.lookAt(focus.set(ax * metres, az * metres, ay * metres))
      inView.center.copy(focus)
      sunOnRoom.shadowBounds = inView
    }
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
    // The skinned baby fades independently of the furniture and needs its own shader variants.
    doll.applyFade(.5)
    app.render()
    doll.applyFade()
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
  const { x, y, z, heading } = track.start, atStart: NurseryPose = { x, y, z: z ?? 0, heading, pitch: 0, roll: 0, vx: 0, vy: 0, phase: 'surface' }
  draw(atStart, cars.map(() => atStart), track.loose.map(({ name, x, y, z, heading }) => ({ name, x, y, z0: z, heading, fallen: false })))
  warm()
  forgetPictures(app)
  return { draw, setCar, app }
}

/** The undersides of the rocking horse's rockers, in metres forward of the line it hangs from and up (`horse` in art/nursery/moving.py). */
const rockerSoles = [[.240, -.011], [.225, -.011], [.12, .003], [0, .003], [-.12, .005], [-.22, .013], [-.32, .031], [-.40, .057]]
  .flatMap(([y, z], i, all) => Array.from({ length: 12 }, (_, k) => { const [y1, z1] = all[i + 1] ?? [y, z]; return [y + (y1 - y) * k / 12, z + (z1 - z) * k / 12] }))
/** How far it tips, in radians: forwards on to the road, and back. */
const horseTips = { down: -.28, back: .21 }
const roofs = () => shapes.filter((s): s is Box & NurseryShape => !!s.roof && s.k === 'box')
