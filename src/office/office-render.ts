import { roomReflections } from '../reflections.ts'
import { looseBooks } from '../garage/loose-books-view.ts'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
// Draws the home office preview. What stands still comes from Blender (art/office/build_office_art.py) with its soft light
// baked on; the sun is live, so whatever moves throws a true shadow. Moving things are made here from simple shapes.
// The camera is the shared one (track-camera.ts); the cars are the Garage Shed's.
import {
  ADDRESS_CLAMP_TO_EDGE, Application, BLEND_NORMAL, BoundingBox, Color, CULLFACE_NONE, DEVICETYPE_WEBGL2, Entity, FILTER_LINEAR, GAMMA_SRGB, LAYERID_SKYBOX, Layer, MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance,
  PIXELFORMAT_R8, PIXELFORMAT_RGBA8, Quat, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_NEUTRAL, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { GraphNode, RenderComponent } from 'playcanvas'
import catUrl from '../assets/office/office-cat.glb?url'
import envUrl from '../assets/office/office-env.webp?url&no-inline'
import lightUrl from '../assets/office/office-lightmap.webp?url&no-inline'
import shadeUrl from '../assets/office/office-shade.webp?url&no-inline'
import phoneShadeUrl from '../assets/office/office-shade-phone.webp?url&no-inline'
import picturesUrl from '../assets/office/office-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/office/office-pictures-phone.glb?url&no-inline'
import roomUrl from '../assets/office/office-room.glb?url'
import '../model-decoder.ts'
import roadLight from '../assets/office/office-light.json' with { type: 'json' }
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import { cameraPitch } from '../isometric.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import type { GarageCar, GarageWorld, LooseProp } from '../garage/garage-physics.ts'
import { growFur } from './cat-fur.ts'
import { contactShadow } from '../garage/contact-shadow.ts'
import { garageCourse } from '../garage/garage-physics.ts'
import { paintTracks } from '../garage/paint-tracks.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { changeShader, lightLevels, lightTop } from '../garage/room-light.ts'
import { beatAt, chairAt, chargeSeconds, cradleAt, fanAt, officeCycle, pageAt, pagesInCycle, rulerAt, shredderAt, tapeAt } from './hazards.ts'
import { catSeenFrom, catSpots } from './cat.ts'
import { catJoints, catMoves } from './cat-moves.ts'
import type { CatBones, CatFoot } from './cat-moves.ts'
import { gamingKeys } from './gaming-keys.ts'
import { laptopScreen } from './laptop.ts'
import { monitorPicture } from './monitor.ts'
import { office } from './office-course.ts'
import { keyPicture, keyPlaces, looseThing, pagePicture, parcelPicture, sheetShade } from './small-things.ts'
import type { OfficeShape } from './office-course.ts'
import type { OfficeScene } from './office-motion.ts'

type View = { x: number; y: number; z: number }
type Point = readonly [number, number, number]
/** One car to draw. `ground` is what is under it, where that is known. */
export type OfficePose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll' | 'phase'> & Partial<Pick<GarageCar, 'lift' | 'slide' | 'vx' | 'vy'>> & { wreck?: { towards: number; angle: number; fade: number } }
export type OfficeLine = { laps: number; time: number; best?: number; last?: number; missed?: string }
/** What to draw besides the cars. `mine` is whose view it is: what hides that car fades. In a shared view everyone's does. */
export type OfficeDrawing = OfficeScene & { mine?: number; line?: OfficeLine; shared?: SharedView | false; identify?: View; effect?: { orbit: number; zoom: number } }
type Box = Extract<OfficeShape, { k: 'box' | 'can' }>
const { track, hazards: spec, shapes, parents } = office
const route = garageCourse(track)
const metres = 1 / track.unitsPerMetre, deg = 180 / Math.PI, carScale = 10 * metres, faded = .14
/** Cars never get darker than this, so that nobody loses theirs under a desk. */
const carLeast = .8
/** Nor the cat, so that it is seen in time under a desk. */
const catLeast = .6

const colourOf = (hex: string) => new Color().fromString(hex)

/** Gathers triangles in game units (x, y on the plan, z up) and makes one flat-shaded mesh of them. */
class Sketch {
  positions: number[] = []
  normals: number[] = []
  /** Only for what has a picture on it: two for every corner. */
  uvs?: number[]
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
  /** A face with a normal of its own at each corner. */
  smooth(p: Point[], n: Point[]) {
    for (let i = 1; i + 1 < p.length; i++) for (const k of [0, i + 1, i]) {
      this.positions.push(p[k][0] * metres, p[k][2] * metres, p[k][1] * metres)
      this.normals.push(n[k][0], n[k][2], n[k][1])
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
  /** A wheel standing on its edge, its axle along y. */
  wheel(r: number, y0: number, y1: number, sides = 28) {
    const at = (i: number, y: number): Point => [r * Math.sin(i * 2 * Math.PI / sides), y, r * Math.cos(i * 2 * Math.PI / sides)], ring = Array.from({ length: sides }, (_, i) => i)
    this.face(...ring.map(i => at(i, y1)))
    this.face(...ring.map(i => at(-i, y0)))
    for (const i of ring) this.face(at(i, y0), at(i + 1, y0), at(i + 1, y1), at(i, y1))
  }
  /** A thin round bar between two points. */
  tube(a: Point, b: Point, radius: number, sides = 14) {
    const way = new Vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const p = new Vec3().cross(way, Math.abs(way.x) < .9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)).normalize(), q = new Vec3().cross(way, p)
    const out = (i: number) => new Vec3().add2(p.clone().mulScalar(Math.cos(i * 2 * Math.PI / sides)), q.clone().mulScalar(Math.sin(i * 2 * Math.PI / sides)))
    for (let i = 0; i < sides; i++) {
      const [u, v] = [out(i), out(i + 1)]
      for (const [end, n] of [[a, u], [b, v], [a, v], [a, u], [b, u], [b, v]] as const) {
        this.positions.push((end[0] + n.x * radius) * metres, (end[2] + n.z * radius) * metres, (end[1] + n.y * radius) * metres)
        this.normals.push(n.x, n.z, n.y)
      }
    }
  }
  /** The band between two circles about the same axle, r0 round `a` and r1 round `b`. It faces away from the axle, or along it. */
  ring(a: Point, b: Point, r0: number, r1: number, sides = 20) {
    const way = new Vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), long = way.length() || 1
    way.normalize()
    const p = new Vec3().cross(way, Math.abs(way.x) < .9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)).normalize(), q = new Vec3().cross(way, p)
    const slope = Math.hypot(long, r0 - r1), out = long / slope, on = (r0 - r1) / slope
    const at = (i: number): { p: Point; n: Point }[] => {
      const t = i * 2 * Math.PI / sides, u = new Vec3().add2(p.clone().mulScalar(Math.cos(t)), q.clone().mulScalar(Math.sin(t)))
      const n: Point = [u.x * out + way.x * on, u.y * out + way.y * on, u.z * out + way.z * on]
      return [{ p: [a[0] + u.x * r0, a[1] + u.y * r0, a[2] + u.z * r0], n }, { p: [b[0] + u.x * r1, b[1] + u.y * r1, b[2] + u.z * r1], n }]
    }
    for (let i = 0; i < sides; i++) {
      const [[a0, a1], [b0, b1]] = [at(i), at(i + 1)], corners = [a0, b0, b1, a1]
      this.smooth(corners.map(c => c.p), corners.map(c => c.n))
    }
  }
  /** A thin square rod between two points. */
  rod(a: Point, b: Point, half: number) {
    const way = new Vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const p = new Vec3().cross(way, Math.abs(way.x) < .9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)).normalize(), q = new Vec3().cross(way, p)
    const corner = (end: Point, k: number): Point => {
      const [u, v] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][k % 4].map(n => n * half)
      return [end[0] + p.x * u + q.x * v, end[1] + p.y * u + q.y * v, end[2] + p.z * u + q.z * v]
    }
    for (let k = 0; k < 4; k++) this.face(corner(a, k), corner(a, k + 1), corner(b, k + 1), corner(b, k))
  }
  /** Something round about the upright: `profile` is its outline as [radius, height], from the foot up. Its sides are smooth. */
  lathe(x: number, y: number, profile: [number, number][], sides = 32) {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [[r0, z0], [r1, z1]] = [profile[k], profile[k + 1]], slope = Math.hypot(z1 - z0, r0 - r1) || 1, out = (z1 - z0) / slope, up = (r0 - r1) / slope
      for (let i = 0; i < sides; i++) {
        const [a, b] = [i, i + 1].map(n => n * 2 * Math.PI / sides)
        for (const [r, z, w] of [[r0, z0, a], [r1, z1, b], [r0, z0, b], [r0, z0, a], [r1, z1, a], [r1, z1, b]]) {
          this.positions.push((x + r * Math.cos(w)) * metres, z * metres, (y + r * Math.sin(w)) * metres)
          this.normals.push(out * Math.cos(w), up, out * Math.sin(w))
        }
      }
    }
  }
  /** Something padded: rings one above the other, each a square with round corners, [half its width, half its depth, height]. Its sides are smooth. */
  cushion(x: number, y: number, rings: [number, number, number][], sides = 36) {
    const at = (i: number, [a, b, z]: [number, number, number]): Point => {
      const t = i * 2 * Math.PI / sides, soft = (v: number) => Math.sign(v) * Math.abs(v) ** .55
      return [x + a * soft(Math.cos(t)), y + b * soft(Math.sin(t)), z]
    }
    for (let k = 0; k + 1 < rings.length; k++) {
      const [low, high] = [rings[k], rings[k + 1]], out = high[2] - low[2], up = (low[0] + low[1] - high[0] - high[1]) / 2, long = Math.hypot(out, up) || 1
      for (let i = 0; i < sides; i++) {
        for (const [ring, step] of [[low, 0], [high, 1], [low, 1], [low, 0], [high, 0], [high, 1]] as const) {
          const [px, py, pz] = at(i + step, ring), t = (i + step) * 2 * Math.PI / sides, soft = (v: number) => Math.sign(v) * Math.abs(v) ** 1.45
          const [nx, ny] = [soft(Math.cos(t)), soft(Math.sin(t))], flat = Math.hypot(nx, ny) || 1
          this.positions.push(px * metres, pz * metres, py * metres)
          this.normals.push(nx / flat * out / long, up / long, ny / flat * out / long)
        }
      }
    }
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
    // Round, not faceted: every corner faces straight out from the middle.
    this.normals = this.positions.map(v => v / (r * metres))
  }
}

const shadeLift = 1.6
/** Engine lines the baked room swaps: it reads the lightmap's compact brightness scale (save_light in
 *  art/garage/export_garage.py), and shines less where little light arrives. */
const roomLines = [
  { chunk: 'lightmapPS', from: 'void getLightMap() {', to: `
    vec3 storedLight(vec3 stored) { return (exp2(stored * ${Math.log2(1 + lightTop * lightLevels).toFixed(6)}) - 1.0) / ${lightLevels.toFixed(1)}; }
    uniform sampler2D officeShade;
    float lightArriving = 1.0;
    float sunArriving = 1.0;
    void getLightMap() {` },
  { chunk: 'lightmapPS', from: 'dLightmap *= {STD_LIGHT_TEXTURE_DECODE}(', to: 'dLightmap *= (' },
  { chunk: 'lightmapPS', from: '#ifdef STD_LIGHT_VERTEX', to: `
      dLightmap = storedLight(dLightmap);
      sunArriving = texture2D(officeShade, {STD_LIGHT_TEXTURE_UV}).r;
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

export async function officeRenderer(canvas: HTMLCanvasElement, chosen: GarageCarModel[], support: GarageWorld['support']) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: true })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build

  // Phones have smaller pictures (On a phone, in art/office/README.md).
  const onPhone = smallPictures(garageQuality()), pictureFile = loadModel(app, 'Home office pictures', onPhone ? phonePicturesUrl : picturesUrl)
  const [room, catKit, lightPicture, shadePicture, envPicture] = await Promise.all([loadModel(app, 'Home office', roomUrl, pictureFile), loadModel(app, 'Cat', catUrl), plainPicture(lightUrl), plainPicture(onPhone ? phoneShadeUrl : shadeUrl), plainPicture(envUrl)])

  // The room all round lights what moves, and everything reflects it.
  const panorama = new Texture(device, { width: envPicture.width, height: envPicture.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false })
  panorama.setSource(envPicture)
  const reflections = app.scene.envAtlas = roomReflections(device, panorama)
  panorama.destroy()
  app.scene.ambientLight = Color.BLACK

  // The sun: as strong and as warm as SUN in art/office/build_office_art.py, whose bounced light is baked. It shines twice.
  // On what moves, past everything. And on the room, past only what moves: the still things' soft shadows are baked.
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
  camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.17, .165, .165), toneMapping: TONEMAP_NEUTRAL, gammaCorrection: GAMMA_SRGB })
  camera.camera!.layers = camera.camera!.layers.filter(id => id !== LAYERID_SKYBOX)      // the panorama is for reflections only
  app.root.addChild(camera)

  const materialFor = (c: string, wet = false) => {
    const material = new StandardMaterial()
    material.diffuse = colourOf(c)
    material.useMetalness = true
    material.metalness = 0
    material.gloss = wet ? .88 : .55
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
    if (sketch.uvs) mesh.setUvs(0, sketch.uvs)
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
  const lightmap = new Texture(device, { name: 'Office light', width: lightPicture.width, height: lightPicture.height, format: PIXELFORMAT_RGBA8,
    mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  lightmap.setSource(lightPicture)
  // How much of the sun reaches each spot: bake in build_office_art.py.
  const shadows = new Texture(device, { name: 'Office shadows', width: shadePicture.width, height: shadePicture.height, format: PIXELFORMAT_R8,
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
        for (const map of [material.diffuseMap, material.normalMap, material.metalnessMap]) if (map) map.anisotropy = onPhone ? 4 : 8
        changeShader(device, material, roomLines)
        material.setParameter('officeShade', shadows)
        material.update()
        const glass = seeThrough(material)
        glass.setParameter('officeShade', shadows)
        looks.set(material, glass)
      }
      // The room stands still: its shadows are baked, and for what moves all of it throws its shade together.
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      const at: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
      instance.mesh!.getPositions(at)
      // The file keeps corners as whole numbers, 0 to 65535 across the room (tighten in build_office_art.py).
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
  const roofs = shapes.filter((s): s is Box & OfficeShape => !!s.roof && s.k === 'box')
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
  const isHidden = (g?: string): boolean => !!g && (hidden.has(g) || isHidden(parents[g]))
  function fadeWhatHides(cars: View[], catAt?: number) {
    const next = new Set(cars.flatMap(car => roofs.filter(r => r.g && hides(r, car)).map(r => r.g!)))
    const { x, y, under } = catSpots[catAt ?? 0]
    if (catAt !== undefined && under && cars.some(car => car.z < 60 && Math.hypot(car.x - x, car.y - y) < catSeenFrom)) next.add(under)
    hidden = next
  }
  /** How far each group has faded, 0 to 1: it takes a fifth of a second either way, so that nothing pops. */
  const fadedBy = new Map<string, number>(), fadeTime = 200
  let fadedAt = -Infinity
  function fadeAll(also: (g: string) => boolean) {
    const now = performance.now(), step = (now - fadedAt) / fadeTime
    fadedAt = now
    for (const [g, parts] of fading) {
      const goal = isHidden(g) || also(g) ? 1 : 0, was = fadedBy.get(g) ?? 0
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

  // ---------------------------------------------------------------- moving things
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
  const { cradle, tape, ruler, chair, sub, paper, fan, charger, shredder } = spec
  const cradleTop = 6 + cradle.radius + cradle.long
  const frame = thing('Cradle frame', 'cradle', ['#8d959e', s => {
    for (const y of [-cradle.bar, cradle.bar]) s.tube([-cradle.posts, y, cradleTop], [cradle.posts, y, cradleTop], 2.6)
    for (const x of [-cradle.posts, cradle.posts]) {
      s.tube([x, -cradle.bar, cradleTop], [x, cradle.bar, cradleTop], 2.6)
      for (const y of [-cradle.bar, cradle.bar]) s.tube([x, y, 0], [x, y, cradleTop + 2], 2.6)
    }
  }])
  place(frame, cradle.x, cradle.y, cradle.z)
  frame.findComponents('render').forEach(render => { (render as RenderComponent).receiveShadows = false })          // bars this thin would only stripe themselves
  // Each ball hangs from both bars, so its strings make a V; ball and strings turn about the line between the bars.
  const chrome = materialFor('#f4f7fa')
  const pendulums = cradleAt(cradle, 0).map(() => {
    const node = thing('Cradle strings', 'work', ['#15181d', s => {
      const { long, radius, bar } = cradle
      for (const y of [-bar, bar]) s.tube([0, y, 0], [0, 0, radius + 2 - long], .7, 6)
      s.can(0, 0, radius - 2 - long, radius + 3 - long, 3.5, 10)
    }])
    const sketch = new Sketch()
    sketch.ball(cradle.radius)
    const ball = add('Cradle ball', sketch, chrome, node, 'work')
    ball.setLocalPosition(0, -cradle.long * metres, 0)
    return node
  })
  /** A flat ring on the side of a wheel. */
  const band = (s: Sketch, outer: number, inner: number, y: number, side: number) => {
    for (let i = 0; i < 36; i++) {
      const [a, b] = (side > 0 ? [i, i + 1] : [i + 1, i]).map(k => k * Math.PI / 18), at = (r: number, t: number): Point => [r * Math.sin(t), y, r * Math.cos(t)]
      s.face(at(outer, a), at(outer, b), at(inner, b), at(inner, a))
    }
  }
  // Parcel tape: the roll with its cardboard middle, and marks that show it turning.
  const tapeRoll = thing('Parcel tape', undefined,
    ['#b98343', s => s.wheel(tape.radius, -tape.half, tape.half, 40)],
    ['#a06c33', s => { for (const k of [.95, .88, .81, .74]) for (const side of [-1, 1]) band(s, tape.radius * k, tape.radius * (k - .012), side * (tape.half + .25), side) }],
    ['#d9bd92', s => { for (const side of [-1, 1]) band(s, tape.radius * .66, tape.radius * .54, side * (tape.half + .5), side) }],
    ['#33261a', s => s.wheel(tape.radius * .54, -tape.half - .4, tape.half + .4, 32)],
    ['#8f3d30', s => {
      const r = tape.radius + .4
      for (let i = 0; i < 5; i++) {
        const [a, b] = [i, i + .28].map(k => k * 2 * Math.PI / 5)
        s.face([r * Math.sin(a), -10, r * Math.cos(a)], [r * Math.sin(b), -10, r * Math.cos(b)], [r * Math.sin(b), 10, r * Math.cos(b)], [r * Math.sin(a), 10, r * Math.cos(a)])
      }
    }])
  const sprung = thing('Sprung ruler', 'work', ['#e2b767', s => s.box({ ...plain, x: ruler.long / 2, z0: 15, z1: 19, halfX: ruler.long / 2, halfY: 9 })],
    // A wooden ruler: marks along both edges, and the brass strip let into one of them.
    ['#3a2a14', s => { for (let i = 1; i < 60; i++) for (const side of [-1, 1]) { const long = i % 10 ? i % 5 ? 1.6 : 2.6 : 3.8; s.box({ ...plain, x: i * ruler.long / 60, y: side * (7.6 - long), z0: 19, z1: 19.2, halfX: .35, halfY: long }) } }],
    ['#c9a24a', s => s.box({ ...plain, x: ruler.long / 2, y: 8.6, z0: 15.5, z1: 19.3, halfX: ruler.long / 2, halfY: .6 })])
  const pad = thing('Ruler pad', 'work', ['#e6b32e', s => s.box({ ...plain, z0: 0, z1: 1.6, halfX: ruler.pad.halfX, halfY: ruler.pad.halfY })],
    ['#25272c', s => { s.box({ ...plain, z0: 1.6, z1: 2, halfX: ruler.pad.halfX - 2.5, halfY: ruler.pad.halfY - 2.5 }); s.lathe(0, 0, [[ruler.pad.halfY - 3, 2], [ruler.pad.halfY - 3, 3.4], [ruler.pad.halfY - 5, 3.8], [ruler.pad.halfY - 7, 3.8]]) }])
  const padTop = thing('Ruler pad top', 'work', ['#a62f26', s => { const r = ruler.pad.halfY - 6.5; s.lathe(0, 0, [[r, 1], [r, 4.2], [r * .97, 5.2], [r * .9, 6.2], [r * .78, 7.2], [r * .6, 8.2], [r * .4, 8.9], [r * .2, 9.3], [0, 9.4]], 48) }])
  for (const instance of padTop.findComponents('render').flatMap(c => (c as RenderComponent).meshInstances ?? [])) (instance.material as StandardMaterial).gloss = .82
  place(pad, ruler.pad.x, ruler.pad.y, ruler.pad.z)
  // An office chair: a padded seat, a mesh back in its frame, arms, and a star of five legs on castors.
  const seat = thing('Chair seat', 'chair',
    ['#3d444d', s => {
      s.cushion(6, 0, [[100, 100, 236], [120, 122, 240], [128, 130, 250], [127, 128, 260], [118, 118, 268], [96, 96, 271], [40, 40, 269], [0, 0, 268]])
      s.cushion(-126, 0, [[5, 74, 300], [8, 84, 306], [9, 94, 380], [9, 92, 470], [7, 80, 492], [3, 60, 496], [0, 0, 496]])
      for (const side of [-1, 1]) s.cushion(4, side * 146, [[44, 9, 344], [50, 13, 348], [50, 13, 354], [44, 9, 358], [0, 0, 359]])
    }],
    ['#1c1e22', s => {
      s.cushion(4, 0, [[70, 70, 214], [104, 104, 226], [104, 104, 238]])
      s.rod([-60, 0, 226], [-134, 0, 236], 9)
      s.rod([-134, 0, 232], [-139, 0, 420], 9)
      for (let i = 0; i < 9; i++) s.box({ ...plain, x: -116.5, z0: 322 + i * 17, z1: 324 + i * 17, halfX: 1, halfY: 82 })
      for (const side of [-1, 1]) {
        s.rod([4, side * 96, 232], [4, side * 146, 246], 7)
        s.rod([4, side * 146, 242], [4, side * 146, 346], 7)
      }
      s.rod([40, 96, 230], [52, 142, 226], 3)
    }])
  // Its legs pass over the car, so they fade with the seat; the wheels and the column are what a driver has to miss.
  const spokes = Array.from({ length: 5 }, (_, i) => i * 2 * Math.PI / 5)
  const legs = thing('Chair legs', 'chair', ['#2a2d32', s => {
    s.lathe(0, 0, [[30, 42], [32, 48], [30, 62], [22, 68], [16, 69]], 28)
    for (const a of spokes) {
      const at = (r: number, side: number, z: number): Point => [r * Math.cos(a) - side * Math.sin(a), r * Math.sin(a) + side * Math.cos(a), z], { arm } = chair
      const [n0, n1] = [15, 8]                                                          // it narrows and falls towards its castor
      s.face(at(20, -n0, 62), at(arm + 8, -n1, 51), at(arm + 8, n1, 51), at(20, n0, 62))
      s.face(at(20, -n0, 44), at(arm + 8, -n1, 42), at(arm + 8, -n1, 51), at(20, -n0, 62))
      s.face(at(arm + 8, n1, 42), at(20, n0, 44), at(20, n0, 62), at(arm + 8, n1, 51))
      s.face(at(arm + 8, -n1, 42), at(arm + 8, n1, 42), at(arm + 8, n1, 51), at(arm + 8, -n1, 51))
    }
  }], ['#16171a', s => s.lathe(0, 0, [[19, 68], [19, 150], [12, 152], [12, 216]], 24)])
  const base = thing('Chair wheels', undefined, ['#1b1c1f', s => {
    s.can(0, 0, 0, 60, chair.column, 16)
    for (const a of spokes) {
      // Twin wheels either side of a stem, turned a little, as castors stand. The two together fill the round a car can hit.
      const [x, y, r] = [chair.arm * Math.cos(a), chair.arm * Math.sin(a), chair.wheel], turn = a + 1.2, [ux, uy] = [-Math.sin(turn), Math.cos(turn)], big = r * .82
      const across = (k: number): Point => [x + ux * k, y + uy * k, big]
      for (const side of [-1, 1]) {
        s.tube(across(side * r * .16), across(side * r * .74), big, 26)
        for (const [from, to, q0, q1] of [[.74, .86, big, big * .88], [.86, .88, big * .88, big * .5], [.88, .84, big * .5, 0]] as const) s.ring(across(side * r * from), across(side * r * to), q0, q1, 26)
        s.ring(across(side * r * .16), across(side * r * .15), big, 0, 26)
      }
      s.lathe(x, y, [[r * .34, big * 1.3], [r * .34, big * 2], [r * .22, big * 2.25], [0, big * 2.3]], 18)
    }
  }], ['#c3c7cd', s => {
    for (const a of spokes) {
      // A bright hub cap on each side, to see them coming.
      const turn = a + 1.2, big = chair.wheel * .82, at = (k: number): Point => [chair.arm * Math.cos(a) - Math.sin(turn) * k, chair.arm * Math.sin(a) + Math.cos(turn) * k, big]
      for (const side of [-1, 1]) s.ring(at(side * chair.wheel * .885), at(side * chair.wheel * .93), big * .46, 0, 20)
      s.lathe(chair.arm * Math.cos(a), chair.arm * Math.sin(a), [[chair.wheel * .36, big * 1.78], [chair.wheel * .36, big * 1.9]], 18)
    }
  }])
  fading.set('chair', fading.get('chair')!)
  const subBox = shapes.find((s): s is Box & OfficeShape => s.n === 'Subwoofer')!
  // The subwoofer's cone: a rubber edge, the cone falling away inside it, and its cap.
  const cone = thing('Speaker cone', undefined, ['#17181b', s => s.lathe(0, 0, [[54, 0], [51, 3], [47, 3.4], [43, 1]], 40)], ['#33363d', s => s.lathe(0, 0, [[43, 1], [19, -4]], 40)],
    ['#565a63', s => s.lathe(0, 0, [[19, -4], [17, -1], [11, 1.4], [0, 2.4]], 28)])
  // What the printer is printing: one page at a time slides out, and comes to rest a little askew on those before it.
  const sheets = (() => {
    const { x, length, half, z } = paper, y0 = paper.y - length, count = 7, blur = .06, rise = .32
    const page = materialFor('#fbfbf8'), shade = new StandardMaterial()
    page.diffuseMap = pagePicture(device)
    page.update()
    shade.useLighting = shade.useSkybox = false
    shade.diffuse = Color.BLACK
    shade.opacityMap = sheetShade(device, blur)
    shade.opacityMapChannel = 'a'
    shade.blendType = BLEND_NORMAL
    shade.depthWrite = false
    shade.update()
    // Each lies about its middle, so that it can turn a little as it settles.
    const quad = (name: string, material: StandardMaterial, grow: number) => {
      const sketch = new Sketch(), [w, l] = [half + grow, length / 2 + grow]
      sketch.face([-w, -l, 0], [w, -l, 0], [w, l, 0], [-w, l, 0])
      sketch.uvs = [0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1]
      const node = add(name, sketch, material, undefined, 'printerpaper'), mesh = node.render!.meshInstances[0].mesh!
      node.render!.castShadows = false
      return { node, mesh, corners: sketch.positions, uvs: sketch.uvs, w, l }
    }
    const pile = Array.from({ length: count }, (_, i) => ({ page: quad('Printed page ' + i, page, 0), shade: quad('Page shade ' + i, shade, 2 * half * blur * .55) }))
    pile.forEach(({ shade }, i) => { shade.node.render!.meshInstances[0].drawBucket = 100 + i })
    const random = (n: number) => (Math.sin(n * 127.1 + 3.7) * 43758.5453 % 1 + 1) % 1
    /** Only as much of a sheet as has come out of the printer: its leading edge goes first. */
    const show = ({ mesh, corners, uvs, l }: ReturnType<typeof quad>, out: number) => {
      mesh.setPositions(corners.map((v, i) => i % 3 === 2 && v < 0 ? (l - 2 * l * out) * metres : v))
      mesh.setUvs(0, uvs.map((v, i) => i % 2 && v < .5 ? 1 - out : v))
      mesh.update()
    }
    let last = -1
    return (time: number) => {
      const now = pageAt(time)
      for (let age = 0; age < count; age++) {
        // The sheet that is coming is on top of the pile; the one that has been there longest is taken away beneath it.
        const n = (now.page - age + pagesInCycle) % pagesInCycle, sheet = pile[((now.page - age) % count + count) % count], out = age ? 1 : Math.max(.004, now.out)
        const settled = age ? 1 : Math.max(0, (out - .8) / .2) ** 2, high = z + .35 + (count - 1 - age) * rise + (1 - settled) * (age ? 0 : 1.6)
        const aside = (random(n) - .5) * 13 * settled, on = (random(n + 40) - .7) * 12 * settled, turn = (random(n + 80) - .5) * .13 * settled
        place(sheet.page.node, x + aside, y0 + length * (out - .5) + on, high, turn)
        place(sheet.shade.node, x + aside + .8, y0 + length * (out - .5) + on + 1.4, high - rise * .5, turn)
        if (age === 0 || last !== now.page) for (const part of [sheet.page, sheet.shade]) show(part, out)
      }
      last = now.page
    }
  })()
  /** A light that shines by itself, whatever falls on it. */
  const lampOf = (hex: string) => {
    const material = new StandardMaterial()
    material.useLighting = material.useSkybox = false
    material.diffuse = Color.BLACK
    material.emissive = colourOf(hex)
    material.update()
    return material
  }
  const shine = (name: string, material: StandardMaterial, parent: Entity | undefined, g: string, make: (s: Sketch) => void) => {
    const sketch = new Sketch()
    make(sketch)
    add(name, sketch, material, parent, g).render!.castShadows = false
  }
  /** Curved fan blades, seen from in front. */
  const blades = (s: Sketch, x: number, y: number, z: number, count: number, r0: number, r1: number) => {
    for (let k = 0; k < count; k++) for (let i = 0; i < 4; i++) {
      const at = (step: number, side: number): Point => {
        const r = r0 + (r1 - r0) * step / 4, a = k * 2 * Math.PI / count + .5 * (step / 4) ** 1.3 + side * (.30 + .05 * step) * 6 / count
        return [x + r * Math.cos(a), y + r * Math.sin(a), z + side * 1.2]
      }
      s.face(at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 1))
    }
  }
  // The charging pad let into the desk: a steel rim, dark glass, the ring of its magnet with the short bar below it, a bolt in
  // the middle, and light that runs round as a car charges.
  const padNode = thing('Charging pad', 'game',
    ['#8f959c', s => s.lathe(0, 0, [[charger.radius, 0], [charger.radius - .4, .5], [charger.radius - 2, .5]], 64)],
    ['#0d0f13', s => s.lathe(0, 0, [[charger.radius - 2, .5], [charger.radius - 2.2, .3], [0, .3]], 64)],
    ['#262a31', s => {
      s.lathe(0, 0, [[charger.radius * .74, .38], [charger.radius * .60, .38]], 56)
      s.box({ ...plain, y: charger.radius * .84, z0: .3, z1: .38, halfX: 1.7, halfY: 3.4 })
    }])
  padNode.findComponents('render').forEach(render => { (render as RenderComponent).castShadows = false })
  const padLight = lampOf('#ffffff'), ringSteps = 72
  const chargeRing = (() => {
    const sketch = new Sketch(), [r0, r1] = [charger.radius * .90, charger.radius * .82]
    for (let i = 0; i < ringSteps; i++) {
      const at = (k: number, r: number): Point => [r * Math.sin(k * 2 * Math.PI / ringSteps), -r * Math.cos(k * 2 * Math.PI / ringSteps), .45]
      sketch.face(at(i, r1), at(i, r0), at(i + 1, r0), at(i + 1, r1))
    }
    const node = add('Charging light', sketch, padLight, padNode, 'game')
    node.render!.castShadows = false
    return node.render!.meshInstances[0].mesh!
  })()
  shine('Charging bolt', padLight, padNode, 'game', s => {
    s.face([3.4, -13, .45], [-0.5, 2.1, .45], [-7.8, 2.1, .45])
    s.face([3.4, -13, .45], [1.6, -2.1, .45], [-0.5, 2.1, .45])
    s.face([-3.4, 13, .45], [0.5, -2.1, .45], [7.8, -2.1, .45])
    s.face([-3.4, 13, .45], [-1.6, 2.1, .45], [0.5, -2.1, .45])
  })
  // The shock that lets the car go: a few jagged sparks from the pad, never the same twice running.
  const sparkLight = lampOf('#bfe6ff')
  sparkLight.emissiveIntensity = 2.4
  sparkLight.update()
  const sparks = Array.from({ length: 5 }, (_, k) => {
    const sketch = new Sketch(), bend = (i: number, by: number) => (Math.sin((k * 7.3 + i * 12.9 + by) * 43.7) * 91.7 % 1) * 5
    let from: Point = [6, 0, 2]
    for (let i = 1; i <= 6; i++) {
      const to: Point = [6 + i * 6.4, bend(i, 0), Math.max(1, 15 * Math.sin(Math.PI * i / 6) + bend(i, 3))]
      sketch.tube(from, to, .75 - .08 * i, 5)
      from = to
    }
    const node = add('Spark ' + k, sketch, sparkLight, undefined, 'game')
    node.render!.castShadows = false
    node.enabled = false
    return node
  })
  // The PC's fans: smoked blades round a hub, inside a ring of light.
  const fanRing = lampOf('#6f7dff')
  const fans = [0, 1, 2].map(i => {
    const node = thing('Fan ' + i, 'pc', ['#454a55', s => blades(s, 0, 0, 0, 9, 9, 31.5)], ['#1d1f24', s => s.lathe(0, 0, [[10, -.5], [10, 1.6], [8.5, 2.2], [0, 2.2]], 24)])
    shine('Fan light', fanRing, node, 'pc', s => s.lathe(0, 0, [[34.6, .3], [32.6, .3]], 40))
    return { node, z: spec.fan.z + 80 }
  })
  const board = shapes.find((s): s is Extract<OfficeShape, { k: 'box' }> => s.n === 'Gaming keyboard')!
  const keyLight = gamingKeys(app, board, shapes.filter((s): s is Extract<OfficeShape, { k: 'box' }> => s.n === 'Key'), metres)
  const picture = shapes.find((s): s is Box & OfficeShape => s.n === 'Monitor picture')!
  const monitorNode = monitorPicture(app, metres, { x0: picture.x - picture.halfX + 3, x1: picture.x + picture.halfX - 3, y: picture.y + picture.halfY + .4, z0: picture.z0 + 3, z1: picture.z1 - 3 })
  // The laptop's keys, which light up as a lap is finished.
  const { laptop } = office, screen = laptopScreen(app, metres)
  const keySketch = new Sketch(), well = { x: laptop.x0 + 13, y: laptop.y + 13, wide: laptop.x1 - laptop.x0 - 26, deep: (laptop.y1 - laptop.y) * .56 - 6 }
  for (const { x, y, wide, deep } of keyPlaces(well.wide, well.deep)) {
    keySketch.box({ x: well.x + x + wide / 2, y: well.y + y + deep / 2, heading: 0, z0: laptop.z, z1: laptop.z + 1, halfX: wide / 2 - .8, halfY: deep / 2 - .8 })
  }
  add('Laptop keys', keySketch, materialFor('#24262b'), undefined, 'work').render!.castShadows = false
  // What is printed on them, laid over their tops in one piece.
  const keyMaterial = materialFor('#ffffff'), keyMesh = new Mesh(device)
  keyMaterial.diffuseMap = keyPicture(device, well.wide, well.deep)
  keyMaterial.emissiveMap = keyPicture(device, well.wide, well.deep, true)
  keyMaterial.emissive = Color.BLACK
  keyMaterial.gloss = .5
  keyMaterial.update()
  keyMesh.setPositions([[0, 0], [0, well.deep], [well.wide, well.deep], [well.wide, 0]].flatMap(([x, y]) => [(well.x + x) * metres, (laptop.z + 1.06) * metres, (well.y + y) * metres]))
  keyMesh.setNormals([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])
  keyMesh.setUvs(0, [0, 0, 0, 1, 1, 1, 1, 0])
  keyMesh.setIndices([0, 1, 2, 0, 2, 3])
  keyMesh.update()
  const keyTops = new Entity('Laptop key tops', app), keyTop = new MeshInstance(keyMesh, keyMaterial)
  keyTops.addComponent('render', { meshInstances: [keyTop], castShadows: false })
  app.root.addChild(keyTops)
  fades('work', keyTops.render!, [{ instance: keyTop, solid: keyMaterial, glass: seeThrough(keyMaterial) }])
  let lit = 0, lastPower = 0, lastWave = -1
  const line = { time: 0, laps: 0, best: undefined as number | undefined, done: false }      // as they were in the last frame drawn
  const pc = shapes.find((s): s is Box & OfficeShape => s.g === 'pc' && !!s.roof)!

  const glow = (hex: string, opacity: number) => {
    const material = new StandardMaterial()
    material.useLighting = material.useSkybox = false
    material.diffuse = Color.BLACK
    material.emissive = colourOf(hex)
    material.opacity = opacity
    material.blendType = BLEND_NORMAL
    material.depthWrite = false
    material.cull = CULLFACE_NONE
    material.update()
    return material
  }
  const effect = (name: string, material: StandardMaterial, make: (s: Sketch) => void) => {
    const sketch = new Sketch()
    make(sketch)
    const node = add(name, sketch, material)
    node.render!.castShadows = false
    return node
  }
  /** Something faint in the air: a flat shape that is only as solid as each of its corners says, 0 to 255. */
  const wisp = (name: string, material: StandardMaterial, corners: Point[], solid: number[], faces: number[]) => {
    const node = new Entity(name, app), mesh = new Mesh(device)
    mesh.setPositions(corners.flatMap(([x, y, z]) => [x * metres, z * metres, y * metres]))
    mesh.setNormals(corners.flatMap(() => [0, 1, 0]))
    mesh.setColors32(solid.flatMap(shade => [255, 255, 255, shade]))
    mesh.setIndices(faces)
    mesh.update()
    const instance = new MeshInstance(mesh, material)
    node.addComponent('render', { meshInstances: [instance], castShadows: false })
    app.root.addChild(node)
    return { node, instance }
  }
  const airy = (tint: string) => {
    const material = glow(tint, 1)
    material.opacityVertexColor = true
    material.opacityVertexColorChannel = 'a'
    material.update()
    return material
  }
  /** Corners in rows of `across`: the faces between them. */
  const woven = (rows: number, across: number, closed = false) => Array.from({ length: rows - 1 }, (_, j) => Array.from({ length: closed ? across : across - 1 }, (_, i) => {
    const [p, q] = [j * across + i, j * across + (i + 1) % across]
    return [p, q, p + across, q, q + across, p + across]
  })).flat(2)
  const gustMaterial = airy('#eef7ff')
  let gustRun = 0, gustAt = 0
  const gusts = Array.from({ length: 13 }, (_, i) => {
    // A thin streak that wavers and fades out towards both ends and both edges.
    const rows = 13, long = 46 + 26 * (i * .618 % 1), corners: Point[] = [], solid: number[] = []
    for (let k = 0; k < rows; k++) {
      const t = k / (rows - 1), y = (t - .5) * 2 * long, sway = 2.2 * Math.sin(t * 5 + i * 2), half = .5 + 1.7 * Math.sin(Math.PI * t)
      corners.push([sway - half, y, 0], [sway, y, 0], [sway + half, y, 0])
      solid.push(0, 255 * Math.sin(Math.PI * t) ** 1.5, 0)
    }
    return { ...wisp('Gust', gustMaterial, corners, solid, woven(rows, 3)), across: (i % 5 / 2 - 1) * .8 + (i * .37 % 1 - .5) * .24, phase: i * .618 % 1 }
  })
  const ringMaterial = glow('#ffb52e', .5)
  const ring = effect('Beat', ringMaterial, s => {
    for (let i = 0; i < 40; i++) {
      const [a, b] = [i, i + 1].map(k => k * Math.PI / 20)
      s.face([.9 * Math.cos(a), .9 * Math.sin(a), 0], [Math.cos(a), Math.sin(a), 0], [Math.cos(b), Math.sin(b), 0], [.9 * Math.cos(b), .9 * Math.sin(b), 0])
    }
  })
  // The tape on the floor is one mesh from end to end, of which only as much is drawn as has been laid.
  const strip = (() => {
    const { path, half } = tape, sketch = new Sketch(), uvs: number[] = sketch.uvs = []
    const edge = (i: number, side: number): Point => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1])
      return [path[i][0] - (b[1] - a[1]) / long * side, path[i][1] + (b[0] - a[0]) / long * side, 1.1]
    }
    let along = 0
    for (let i = 0; i + 1 < path.length; i++) {
      const next = along + Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]) / (half * 8)
      sketch.face(edge(i, -half), edge(i + 1, -half), edge(i + 1, half), edge(i, half))
      uvs.push(along, 0, next, 1, next, 0, along, 0, along, 1, next, 1)          // in the order face() lays its corners
      along = next
    }
    const material = materialFor('#ffffff', true)
    material.diffuseMap = parcelPicture(device)
    material.update()
    const node = add('Laid tape', sketch, material), mesh = node.render!.meshInstances[0].mesh!
    node.render!.castShadows = false
    return { node, mesh, count: path.length - 1 }
  })()
  const lamp = glow('#ff3b2e', .9)
  // The shredder's pull: faint soft rings that close in on its mouth, and a few scraps of paper that go with them.
  const suctionMaterial = airy('#ffffff')
  const suction = [0, 1, 2].map(i => {
    const around = 64, bands = [[.86, 0], [.93, 150], [.975, 255], [1, 0]]
    const corners = bands.flatMap(([r]) => Array.from({ length: around }, (_, k): Point => [r * Math.cos(k * 2 * Math.PI / around), r * Math.sin(k * 2 * Math.PI / around), 0]))
    return { phase: i / 3, ...wisp('Suction', suctionMaterial, corners, bands.flatMap(([, shade]) => Array(around).fill(shade)), woven(4, around, true)) }
  })
  const scraps = Array.from({ length: 9 }, (_, i) => ({ phase: i * .618 % 1, from: (i * .382 % 1 - .5) * 2.7, node: thing('Scrap', undefined, [i % 3 ? '#f4f2ea' : '#e3e6ea', s => {
    const long = 3.5 + i % 4
    for (const side of [1, -1]) for (let k = 0; k < 4; k++) {
      const [a, b] = [k, k + 1].map(n => [(n / 2 - 1) * long, 1.6 * (n / 2 - 1) ** 2])
      const p: Point[] = [[a[0], -.8, a[1]], [b[0], -.8, b[1]], [b[0], .8, b[1]], [a[0], .8, a[1]]]
      s.face(...side > 0 ? p : p.reverse())
    }
  }]) }))

  const shredderBox = shapes.find((s): s is Box & OfficeShape => s.g === 'shredder' && !!s.roof)!
  // A red bar along the front of the shredder's top flashes before it starts to pull, and stays on while it does.
  const lampNode = effect('Shredder lamp', lamp, s => s.box({ ...plain, y: 21, z0: 0, z1: 2.4, halfX: 48, halfY: 2.6 }))
  // The sheet it is half way through: a printed page that leans back from the slot. Its foot goes on down inside.
  const page = (up: number): [number, number] => { const out = Math.max(0, up); return [-.0011 * out * out, up - .0010 * out * out] }     // how far back, and how high
  const pageHalf = 38, pageHigh = 104, pageFoot = -44, pageSteps = 18
  const eaten = thing('Half-eaten page', 'shredder', ['#f7f5ee', s => {
    for (let i = 0; i < pageSteps; i++) {
      const [[y0, z0], [y1, z1]] = [i, i + 1].map(k => page(pageFoot + (pageHigh - pageFoot) * k / pageSteps))
      s.face([-pageHalf, y0, z0], [-pageHalf, y1, z1], [pageHalf, y1, z1], [pageHalf, y0, z0])
      s.face([-pageHalf, y0, z0], [pageHalf, y0, z0], [pageHalf, y1, z1], [-pageHalf, y1, z1])
    }
  }], ['#5b606a', s => {
    // A heading, lines of writing and a small bar chart, a hair in front of the page.
    const print = (x0: number, x1: number, low: number, high: number) => {
      const [[y0, z0], [y1, z1]] = [low, high].map(page)
      s.face([x0, y0 + .5, z0], [x0, y1 + .5, z1], [x1, y1 + .5, z1], [x1, y0 + .5, z0])
    }
    print(-29, 6, 91, 96)
    for (let i = 0; i < 6; i++) print(-29, i % 3 === 2 ? 12 : 29 - i % 2 * 4, 82 - i * 6, 83.6 - i * 6)
    for (let i = 0; i < 6; i++) print(-29, i % 3 === 2 ? -6 : 29 - i % 2 * 5, 18 - i * 6, 19.6 - i * 6)
    ;[9, 14, 11, 17].forEach((tall, i) => { for (let k = 0; k < tall; k += 3) print(-26 + i * 9, -20 + i * 9, 26 + k, 26 + Math.min(tall, k + 3)) })
  }])
  // Strips of paper: behind the window in its bin, and those that missed, thickest on the side that draws cars in.
  // Cars drive over them. The same ones fall in the same places every time.
  let seed = 7
  const chance = (low: number, high: number) => low + (high - low) * ((seed = seed * 16807 % 2147483647) / 2147483647)
  const papers = ['#f4f2ea', '#ffffff', '#dfe3e8', '#eedd9c', '#e9bdb6'], inBin = papers.map(() => new Sketch()), onFloor = papers.map(() => new Sketch())
  const sortOf = (i: number) => i % 9 === 4 ? 3 : i % 13 === 7 ? 4 : i % 3
  const { halfX: binX, halfY: binY, z1: binTop } = shredderBox
  for (let i = 0; i < 110; i++) {
    const long = chance(6, 14), lean = chance(-1.4, 1.4), x = chance(-.24, .24) * 2 * binX, z = binTop * .68 * (.20 + .40 * chance(0, 1) ** 1.3), y = binY * .945 + 1 + i * .006
    const [dx, dz] = [Math.sin(lean) * long, Math.cos(lean) * long], [sx, sz] = [dz / long, -dx / long]
    inBin[sortOf(i)].face([x - dx - sx, y, z - dz - sz], [x + dx - sx, y, z + dz - sz], [x + dx + sx, y, z + dz + sz], [x - dx + sx, y, z - dz + sz])
  }
  for (let i = 0; i < 300; i++) {
    const turn = chance(0, 2 * Math.PI), near = chance(0, 1), keep = chance(0, 1)
    if (keep > .5 - .5 * Math.min(0, Math.sin(turn))) continue
    const [wx, wy] = [Math.cos(turn), Math.sin(turn)], out = Math.min(binX / Math.max(Math.abs(wx), 1e-6), binY / Math.max(Math.abs(wy), 1e-6)) + 5 + 85 * near ** 1.9
    // Each curls its own way, tighter towards one end, and rolls over as it goes, so its two edges stand at different heights.
    const pace = chance(18, 58) / 10, curl = chance(-.05, .05) * pace, tighten = chance(-.012, .012) * pace, rise = chance(.5, 7), low = .7 + i % 6 * .22
    const roll = chance(-1.1, 1.1), twist = chance(-.25, .25)
    let x = wx * out, y = wy * out, aim = chance(0, 2 * Math.PI)
    const edges: [Point, Point][] = []
    for (let k = 0; k <= 10; k++) {
      const tilt = roll + twist * k, half = .72, z = low + rise * Math.sin(Math.PI * k / 10) ** 2 + Math.abs(Math.sin(tilt)) * half
      const [sx, sy, sz] = [-Math.sin(aim) * half * Math.cos(tilt), Math.cos(aim) * half * Math.cos(tilt), half * Math.sin(tilt)]
      edges.push([[x + sx, y + sy, z + sz], [x - sx, y - sy, z - sz]])
      x += Math.cos(aim) * pace
      y += Math.sin(aim) * pace
      aim += curl + tighten * k
    }
    for (let k = 0; k < 10; k++) onFloor[sortOf(i)].face(edges[k][1], edges[k + 1][1], edges[k + 1][0], edges[k][0])
  }
  papers.forEach((c, i) => {
    const look = materialFor(c)
    place(add('Strips in the bin', inBin[i], look, undefined, 'shredder'), shredderBox.x, shredderBox.y, 0, shredderBox.heading)
    place(add('Strips on the floor', onFloor[i], look), shredderBox.x, shredderBox.y, 0, shredderBox.heading)
  })
  let fed = 0, fedAt = -1

  const books = looseBooks(app, track, metres)
  const loose = new Map(track.loose.map(item => {
    const book = books.get(item.name)
    if (book) return [item.name, book]
    const node = new Entity(item.name, app)
    app.root.addChild(node)
    for (const { c, gloss, metal, make } of looseThing(item as typeof item & { c: string })) {
      const sketch = new Sketch(), material = materialFor(c)
      make((corners, normals) => normals ? sketch.smooth(corners, normals) : sketch.face(...corners))
      material.gloss = gloss ?? .42
      material.metalness = metal ? 1 : 0
      material.update()
      add(item.name, sketch, material, node)
    }
    return [item.name, node]
  }))

  // ---------------------------------------------------------------- the car
  // The cradle's balls and bars are mirrors.
  for (const { solid, glass } of [...fading.get('work')!, ...fading.get('cradle')!]) {
    if (solid !== chrome && !fading.get('cradle')!.some(part => part.solid === solid)) continue
    for (const material of [solid, glass]) {
      material.diffuse = new Color(.93, .94, .95)
      material.metalness = 1
      material.gloss = .95
      material.update()
    }
  }
  const cars = chosen.map((_, i) => {
    const node = new Entity('Car ' + (i + 1), app)
    app.root.addChild(node)
    return { node, body: undefined as Entity | undefined, painted: [] as StandardMaterial[], foot: contactShadow(app, 'Car', { halfX: 19, halfY: 9, round: 4 }, metres),
      lit: [...roadLight.light[0]], shone: [0, 0, 0], fresh: true }
  })
  const kits = new Map<string, Promise<Kit>>()
  async function wear(i: number, model: GarageCarModel) {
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
  await Promise.all(chosen.map((model, i) => wear(i, model)))

  // The cat: its joints turn from how they were sculpted, square to it (x ahead, y to its left, z up).
  const cat = catKit.instantiateRenderEntity(), catLooks = new Map<StandardMaterial, StandardMaterial>()
  for (const render of cat.findComponents('render') as RenderComponent[]) {
    for (const instance of render.meshInstances ?? []) {
      const from = instance.material as StandardMaterial
      if (!catLooks.has(from)) {
        const material = from.clone()
        material.envAtlas = reflections
        if (material.diffuseMap) material.diffuseMap.anisotropy = 8
        catLooks.set(from, material)
      }
      instance.material = catLooks.get(from)!
      instance.castShadows = true
    }
  }
  const coat = growFur(app, cat)
  app.root.addChild(cat)
  const joints = catJoints.map(name => {
    const node = cat.findByName(name) as Entity
    return { name, node, rest: node.getLocalRotation().clone() }
  })
  const jointOf = new Map(joints.map(joint => [joint.name, joint.node]))
  // Only the first joint hangs in the file's own axes; the rest lie square to the cat.
  const bones: CatBones = Object.fromEntries(joints.map(({ name, node }) => { const { x, y, z } = node.getLocalPosition(); return [name, name === 'hips' ? [x, -z, y] : [x, y, z]] }))
  const yarn = cat.findByName('Yarn') as Entity, looseEnd = cat.findByName('Loose end') as Entity, yarnAt = yarn.getLocalPosition().clone()
  const shadeOf = (name: string, halfX: number, halfY: number) => contactShadow(app, name, { halfX: halfX / metres, halfY: halfY / metres, round: halfY * .95 / metres }, metres)
  const pawShades = new Map(['front left', 'front right', 'hind left', 'hind right'].map(name => [name, shadeOf('Paw', name.startsWith('hind') ? .034 : .021, .0125)])), bellyShade = shadeOf('Cat', .118, .046)
  const yarnFoot = contactShadow(app, 'Yarn', { halfX: .026 / metres, halfY: .026 / metres, round: .026 / metres }, metres)
  const move = catMoves(bones), turned = new Quat()
  let catSpot = -1, catLit = { x: Infinity, y: 0 }, catDrawn = performance.now()
  /** The campaign's ball, which rolls about the road by itself: bigger, and without its loose end. */
  let rolled: { x: number; y: number } | undefined
  const looseYarn = 1.2, yarnRadius = .046 / metres * looseYarn
  function rollYarn({ x, y, z }: { x: number; y: number; z: number }) {
    if (!rolled) {
      app.root.addChild(yarn)
      yarn.setLocalScale(looseYarn, looseYarn, looseYarn)
      looseEnd.enabled = false
      rolled = { x, y }
    }
    const dx = x - rolled.x, dy = y - rolled.y, far = Math.hypot(dx, dy)
    if (far > .01 && far < 60) yarn.setRotation(over.setFromAxisAngle(axis.set(dy / far, 0, -dx / far), far / yarnRadius * deg).mul(yarn.getRotation()))
    rolled = { x, y }
    yarn.setPosition(x * metres, z * metres + yarnRadius * metres, y * metres)
    place(yarnFoot, x, y, z + .5)
  }
  function drawCat(view: View, catNow: OfficeScene['cat']) {
    const { at, ball: loose } = catNow, spot = at ?? catSpots[catNow.spot], ground = at?.z ?? 0, moved = at ? Math.hypot(at.x - catLit.x, at.y - catLit.y) > 60 : catNow.spot !== catSpot, now = performance.now(), seconds = Math.min(.05, (now - catDrawn) / 1000)
    catDrawn = now
    if (moved) {
      // As bright as the road beside it.
      catSpot = catNow.spot
      catLit = { x: spot.x, y: spot.y }
      if (!at) place(cat, spot.x, spot.y, 0, spot.heading)
      let near = 0, best = Infinity
      track.points.forEach(([x, y, z], i) => {
        const far = Math.hypot(x - spot.x, y - spot.y)
        if (Math.abs(z - ground) < 30 && far < best) [near, best] = [i, far]
      })
      const light = roadLight.light[Math.floor(near / roadLight.every)].map(v => Math.max(catLeast, v)) as [number, number, number]
      for (const material of [...catLooks.values(), ...coat]) {
        material.ambient = new Color(...light)
        material.update()
      }
    }
    if (at) place(cat, at.x, at.y, at.z + at.lift, at.heading)
    if (loose) rollYarn(loose)
    // Out of the picture it keeps still, which costs nothing.
    if (!moved && Math.hypot(view.x - spot.x, view.y - spot.y) * metres > 2.4) return
    const pose = move(catNow, seconds), { ball, rock } = pose
    for (const { name, node, rest } of joints) {
      const [x, y, z, w] = pose.joints[name]
      node.setLocalRotation(turned.copy(rest).mul(yaw.set(x, y, z, w)))
    }
    for (const [name, [x, y, z]] of Object.entries(pose.places)) {
      if (name === 'hips') jointOf.get(name)!.setLocalPosition(x, z, -y)
      else jointOf.get(name)!.setLocalPosition(x, y, z)
    }
    const swell = pose.round + .016 * pose.breath
    jointOf.get('ribs')!.setLocalScale(1, swell, swell)
    jointOf.get('eyes')!.setLocalScale(1, 1, Math.max(.06, pose.eyes))
    if (!loose) yarn.setLocalPosition(yarnAt.x + ball[0], yarnAt.y, yarnAt.z - ball[1])
    looseEnd.setLocalPosition(yarnAt.x + ball[0], yarnAt.y, yarnAt.z - ball[1])
    looseEnd.setLocalEulerAngles(0, ball[1] / .2 * 45, 0)        // it swings round behind the ball
    if (!loose) yarn.setLocalEulerAngles(-ball[1] / .046 * deg, 0, -ball[0] / .046 * deg - rock)
    const cos = Math.cos(spot.heading), sin = Math.sin(spot.heading)
    // `x` ahead and `y` to its right, and turned `left`, on the floor.
    const under = (node: Entity, x: number, y: number, left = 0) => place(node, spot.x + (x * cos - y * sin) / metres, spot.y + (x * sin + y * cos) / metres, .5 + ground, spot.heading - left)
    for (const [name, node] of pawShades) {
      const { x, y, high, left }: CatFoot = pose.feet[name], length = name.startsWith('hind') ? .026 : .010
      node.enabled = high < .012 && !at?.lift
      under(node, x - length, -y, left)
    }
    under(bellyShade, pose.belly.x, -pose.belly.y, pose.belly.left)
    if (!loose) under(yarnFoot, yarnAt.x + ball[0], yarnAt.z - ball[1])
  }

  // Each car's tyre marks lie on the level that car is on.
  const heights = cars.map(() => 0), trails = cars.map((_, i) => driftEffects(app, (x, y) => support(x, y, heights[i]), metres))
  const paint = paintTracks(app, () => [1, 1, 1], support, metres, cars.length)

  app.autoRender = false
  const distance = deskCameraDistance * metres, focus = new Vec3(), eye = new Vec3(), over = new Quat(), axis = new Vec3()
  const orbit = Math.atan2(toCamera[1], toCamera[0]), offset = new Vec3()
  let width = 0, height = 0
  canvas.dataset.course = 'office'

  const sound = hazardSounds(), { knock, hold } = hazardVoices()
  function draw(view: View, poses: (OfficePose | undefined)[], props: Pick<LooseProp, 'name' | 'x' | 'y' | 'z0' | 'heading' | 'fallen'>[], scene: OfficeDrawing) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      const ratio = Math.min(devicePixelRatio || 1, 2)
      device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
      width = w
      height = h
    }
    const { clock, shared, effect } = scene, { time } = clock
    sound('charge', clock.held > 0, view, charger, 240, 1000, chargeSeconds)
    sound('zap', clock.zapped < .3, view, charger, 1700, 280, .26)
    sound('ruler', clock.swung > .12 && clock.swung < .42, view, ruler, 440, 74, .24)
    sound('bass', beatAt(time) < .24, view, sub, 122, 41, .38)
    // The box round the speaker, which is all of the beat that a phone can play.
    knock('beat', beatAt(time) < .24, view, sub, 'card', .6, .8)
    knock('twang', clock.swung > .4 && clock.swung < .6, view, ruler, 'wood', .5, 1.3)
    sound('fan', fanAt(clock).blow > .05, view, fan, 370, 1800, 1.65, true)
    sound('cradle', time % 1.6 < .2, view, cradle, 2100, 1650, .12)
    // Parcel tape shrieks as it comes off the roll, faster and higher; winding back up it only rustles.
    const roll = tapeAt(office.hazards.tape, time), unrolls = Math.hypot(roll.vx, roll.vy) / 420, laying = time % officeCycle < officeCycle / 2
    hold('tape', Math.min(1, unrolls) * (laying ? .4 : .18), view, roll, (laying ? 1900 : 1100) + 500 * unrolls)
    // The chair's castors rumble, and now and then it creaks.
    const swivel = chairAt(office.hazards.chair, time), wheel = swivel.wheels.reduce((best, w) => Math.hypot(w.x - view.x, w.y - view.y) < Math.hypot(best.x - view.x, best.y - view.y) ? w : best)
    hold('castors', .16, view, wheel, 520)
    sound('creaks', time % 3.2 < .3, view, swivel, 610, 780, .22)
    const { mood, since, spot: corner } = scene.cat, pet = scene.cat.at ?? catSpots[corner]
    sound('mew', mood === 'watch' && since < .4, view, pet, 620, 980, .28)
    hold('growl', mood === 'ready' ? .14 : 0, view, pet, 92 + 10 * Math.sin(time * 40), 'buzz')
    hold('purr', mood === 'wash' ? .06 + .05 * Math.sin(time * 150) : 0, view, pet, 330)
    sound('swipe', mood === 'swipe', view, pet, 900, 3200, .22, true)
    sound('printer', pageAt(time).out < .9, view, paper, 2400, 550, .78, true)
    sound('shredder', shredderAt(time).pull > 0, view, { x: shredder.mouth[0], y: shredder.mouth[1] }, 670, 190, 1.3, true)
    const seen = poses.filter(pose => !!pose), mine = shared || scene.mine === undefined ? undefined : poses[scene.mine], watched = mine ? [mine] : seen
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
      // Cars take the soft light of wherever they are: bright on the desks, dim beneath them.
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
    fadeWhatHides(watched, scene.cat.at ? undefined : scene.cat.spot)
    drawCat(view, scene.cat)
    // In a shared view things on a faded desk go when any car is far below them.
    const lowest = Math.min(...watched.map(pose => pose.z))
    for (const item of props) {
      const node = loose.get(item.name)
      if (!node) continue
      // Whatever lies on a desk that has faded goes with it.
      node.enabled = !item.fallen && !(item.z0 > lowest + 150 && (hidden.has('work') || hidden.has('game')))
      if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
    }

    cradleAt(cradle, time).forEach(({ hang, angle }, i) => place(pendulums[i], hang, cradle.y, cradle.z + cradleTop, 0, angle))

    // The clock starts again whenever a car crosses the line forwards.
    const { laps, time: driven, best, last, missed } = scene.line ?? { laps: 0, time: 0 }, clockNow = performance.now() / 1000
    if (driven < line.time) {
      line.done = laps > line.laps && last !== undefined
      if (laps > line.laps && last !== undefined) screen.show({ kind: 'lap', lap: laps, seconds: last, best: line.best }, clockNow)
      else if (missed) screen.show({ kind: 'missed', what: missed }, clockNow)
      else if (!laps) screen.show({ kind: 'go' }, clockNow)
    }
    Object.assign(line, { time: driven, laps, best })
    screen.step(clockNow, !isHidden('work'))
    // A lap that counted: the letters on its keys light up green, twice.
    const light = line.done && driven < 2.2 ? Math.sin(Math.PI * driven / 1.1) ** 2 : 0
    if (light !== lit) {
      lit = light
      keyMaterial.emissive = new Color(.2 * light, 1.1 * light, .5 * light)
      keyMaterial.update()
    }

    // Its bars pass over the car, so they go see-through while it drives beneath.
    const beneath = watched.some(pose => Math.abs(pose.x - cradle.x) < cradle.posts + 40 && Math.abs(pose.y - cradle.y) < 170 && pose.z > 200)

    const t = tapeAt(tape, time)
    place(tapeRoll, t.x, t.y, t.r, t.heading, -t.rolled / t.r)
    tapeRoll.setLocalScale(t.r / tape.radius, t.r / tape.radius, 1)
    const pieces = Math.min(strip.count, Math.ceil(t.laid))
    strip.node.enabled = pieces > 0
    strip.mesh.primitive[0].count = pieces * 6

    const sweep = rulerAt(ruler, clock.swung)
    place(sprung, ruler.x, ruler.y, ruler.z, sweep.angle)
    // Down while the ruler is out or the spring winds up: it can be set off when the red button is up.
    place(padTop, ruler.pad.x, ruler.pad.y, ruler.pad.z - (sweep.ready ? 0 : 3.6))

    const c = chairAt(chair, time)
    for (const part of [legs, base]) place(part, c.x, c.y, 0, c.angle)
    place(seat, c.x, c.y, 0, c.angle)
    const near = watched.some(pose => Math.hypot(pose.x - c.x, pose.y - c.y) < 420 && pose.z < 200)
    fadeAll(g => g === 'cradle' ? beneath : g === 'chair' && near)

    const beat = beatAt(time), kick = Math.exp(-beat * 9)
    cone.setPosition(subBox.x * metres, (subBox.z0 + (subBox.z1 - subBox.z0) * .53) * metres, (subBox.y + subBox.halfY + 5 + kick * 5) * metres)
    cone.setLocalEulerAngles(90, 0, 0)
    cone.setLocalScale(1 + .03 * kick, 1, 1 + .03 * kick)
    const spread = beat / .45
    ring.enabled = spread < 1
    if (ring.enabled) {
      place(ring, sub.x, sub.y, 1.2)
      const size = 40 + sub.reach * spread
      ring.setLocalScale(size, 1, size)
      ringMaterial.opacity = .6 * (1 - spread)
      ringMaterial.update()
    }

    sheets(time)

    const { blow, warning } = fanAt(clock), seconds = performance.now() / 1000
    fans.forEach(({ node, z }, i) => {
      node.setPosition((fan.x + (i - 1) * 78) * metres, z * metres, (pc.y + pc.halfY + 3) * metres)
      node.setLocalEulerAngles(90, 0, 0)
      node.rotateLocal(0, (performance.now() / 1000 * (blow ? 1500 : warning ? 700 : 160) + i * 40) % 360, 0)
    })
    // Its lights warn as well: they brighten as the fans wind up.
    const power = blow ? 1.5 : warning ? 1 : .55
    if (power !== lastPower) {
      lastPower = power
      fanRing.emissiveIntensity = power
      fanRing.update()
    }
    keyLight.node.enabled = !isHidden('game')
    if (seconds - lastWave > .03 && Math.hypot(view.x - board.x, view.y - board.y) < 1500) {
      lastWave = seconds
      keyLight.step(seconds)
    }
    monitorNode.enabled = !isHidden('monitor')
    gustRun += Math.min(.1, seconds - gustAt) * 1.5
    gustAt = seconds
    for (const { node, instance, across, phase } of gusts) {
      node.enabled = blow > .02 || warning
      const run = (gustRun + phase) % 1
      instance.setParameter('material_opacity', Math.min(.5, .34 * blow + (warning ? .10 : 0)) * Math.sin(Math.PI * run))
      place(node, fan.x + across * fan.halfX, fan.y - fan.halfY + run * 2 * fan.halfY, fan.z + 9 + 14 * Math.abs(across))
      if (isHidden('game')) node.enabled = false
    }
    // White and breathing while it waits, green as it fills up, blue as it lets go.
    place(padNode, charger.x, charger.y, charger.z)
    const zapping = clock.zapped < .32, filled = clock.held ? Math.min(1, clock.held / chargeSeconds) : 1
    chargeRing.primitive[0].count = Math.max(1, Math.round(filled * ringSteps)) * 6
    const [r, g, b] = clock.held ? [.16, 1, .42] : zapping ? [.45, .8, 1] : [.75, .85, 1]
    padLight.emissive = new Color(r, g, b)
    padLight.emissiveIntensity = clock.held ? 1.5 : zapping ? 2.6 : .55 + .25 * Math.sin(seconds * 2.4)
    padLight.update()
    sparks.forEach((node, k) => {
      node.enabled = zapping && !isHidden('game') && (Math.floor(clock.zapped * 40) + k) % 3 < 2
      if (node.enabled) place(node, charger.x, charger.y, charger.z, k * 2 * Math.PI / 5 + Math.floor(clock.zapped * 25) * 1.9)
    })

    const shred = shredderAt(time)
    place(lampNode, shredderBox.x, shredderBox.y, shredderBox.z1 + .4, shredderBox.heading)
    // It chews the page down while it pulls, then jams and backs it out again.
    const passed = fedAt < 0 ? 0 : Math.min(.1, Math.max(0, time - fedAt))
    fedAt = time
    fed = Math.max(0, Math.min(1, fed + passed * (shred.pull > .05 ? .55 : -.3)))
    const shake = shred.pull > .05 ? Math.sin(time * 70) * .7 : 0
    place(eaten, shredderBox.x + shake * Math.cos(shredderBox.heading), shredderBox.y + shake * Math.sin(shredderBox.heading), shredderBox.z1 - fed * 62, shredderBox.heading)
    lampNode.enabled = shred.pull > 0 || (shred.warning && time * 6 % 1 < .5)
    const pulling = shred.pull > .05
    for (const { node, instance, phase } of suction) {
      node.enabled = pulling
      if (!pulling) continue
      const run = (time * .9 + phase) % 1, size = 26 + (shredder.reach - 26) * (1 - run)
      place(node, shredder.mouth[0], shredder.mouth[1], 1.4)
      node.setLocalScale(size, 1, size)
      instance.setParameter('material_opacity', .20 * shred.pull * Math.min(1, run * 3.5) * Math.min(1, (1 - run) * 4))
    }
    const facing = Math.atan2(shredder.mouth[1] - shredderBox.y, shredder.mouth[0] - shredderBox.x)
    for (const { node, phase, from } of scraps) {
      node.enabled = pulling
      if (!pulling) continue
      const run = (time * .62 + phase) % 1, far = 14 + (shredder.reach * .86 - 14) * (1 - run * run), a = facing + from * (1 - .25 * run) + .5 * run
      place(node, shredder.mouth[0] + far * Math.cos(a), shredder.mouth[1] + far * Math.sin(a), 1 + 5 * Math.abs(Math.sin(run * 9 + phase * 20)) * run, a + .6 * Math.sin(run * 14 + phase * 9), 0, .5 * Math.sin(run * 17 + phase * 5))
      const size = Math.min(1, run * 6, (1 - run) * 8)
      node.setLocalScale(size, size, size)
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
    const { identify } = scene
    if (identify) {
      const screen = camera.camera!.worldToScreen(focus.set(identify.x * metres, identify.z * metres + .045, identify.y * metres), eye, w, h)
      if (screen.z > 0 && screen.x > 12 && screen.x < w - 12 && screen.y > 16 && screen.y < h) return { x: screen.x, y: screen.y }
    }
  }
  // Building a shader stops the game for a tenth of a second on a phone. So before the first lap everything is drawn once,
  // wherever it is, solid and then see-through: whatever comes into view later is ready.
  function warm() {
    const off = (app.root.find((e: GraphNode) => e instanceof Entity && !e.enabled) as Entity[]).filter(e => !!e.render)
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
  }
  warm()
  /** Give a driver another car, on the spot. */
  async function setCar(driver: number, model: GarageCarModel) {
    await wear(driver, model)
    app.render()
  }
  forgetPictures(app)
  return { draw, setCar, app }
}
