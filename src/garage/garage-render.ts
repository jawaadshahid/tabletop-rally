import { roomReflections } from '../reflections.ts'
import { forgetPictures, watchRenderer } from '../release-renderer.ts'
import { hazardSounds, hazardVoices } from '../audio.ts'
// Renderer for tracks authored in Blender (see art/garage/README.md).
//
// Static scene: one GLB exported from Blender. Its materials keep their tiling
// detail textures on UV0, and a Cycles-baked lightmap on UV1 supplies all
// static lighting (sun, bounce light and ambient occlusion). Static meshes are
// masked out of real-time lights so nothing is lit twice. Things the car can
// drive beneath (the west end of the workbench) have their own materials, so
// they can fade while a car is underneath.
//
// Dynamic objects (cars and the loose props): lit by one real-time light
// matching the baked sun, plus image-based lighting from a panorama rendered in
// the same Blender scene. Both dim in the Blender-authored shade zones, so a car
// under the bench is as hard to make out as the floor around it.
//
// The shared camera: same pitch, orbit, distance and field of view.
import {
  ADDRESS_CLAMP_TO_EDGE, Application, BLEND_NORMAL, CameraFrame, Color, DEVICETYPE_WEBGL2, DITHER_BAYER8, DITHER_NONE, Entity,
  FILTER_LINEAR, LAYERID_SKYBOX, FILTER_LINEAR_MIPMAP_LINEAR, MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, Quat,
  StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_AGX, Texture, Vec2, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import sceneUrl from '../assets/garage/garage-shed.glb?url&no-inline'
import picturesUrl from '../assets/garage/garage-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/garage/garage-pictures-phone.glb?url&no-inline'
import '../model-decoder.ts'
import looseUrl from '../assets/garage/garage-loose.glb?url&no-inline'
import lightmapUrl from '../assets/garage/garage-lightmap.webp?url&no-inline'
import envUrl from '../assets/garage/garage-car-env.webp?url&no-inline'
import floorWearUrl from '../assets/garage/garage-floor-wear.webp?url&no-inline'
import groundUrl from '../assets/garage/garage-ground.webp?url&no-inline'
import floorCracksUrl from '../assets/garage/garage-floor-cracks.webp?url&no-inline'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance, trackFov } from '../track-camera.ts'
import type { SharedView } from '../track-camera.ts'
import { driftEffects } from '../drift-effects.ts'
import { cameraPitch } from '../isometric.ts'
import { drapeShadow, shadowCells, shadowStrength, shadowTurn } from './car-shadow.ts'
import { allowTrueColours, trueColour } from './car-colour.ts'
import { changeShader, litByTheRoom } from './room-light.ts'
import { castShadow, contactShadow, looseOutline } from './contact-shadow.ts'
import { floorLook } from './floor-look.ts'
import { brightness, groundLight, sunLines, sunReaching } from './ground-light.ts'
import { frameWatch } from './frame-watch.ts'
import { saving } from '../idle-pace.ts'
import { paintTracks } from './paint-tracks.ts'
import { gymCycle, robotAt, vacuumAt } from './gym.ts'
import type { RogueRobot } from './gym.ts'
import { gymScene } from './gym-render.ts'
import { drawEverything, inside } from './warm-up.ts'
import { washerSpray } from './washer-spray.ts'
import type { GarageCarModel } from './cars.ts'
import { washerJet, washerWarn } from './garage-physics.ts'
import type { GarageCar, GarageTrack, GarageWater, GarageWorld } from './garage-physics.ts'

export type GarageView = { x: number; y: number; z: number }
export type GarageCarPose = { x: number; y: number; z: number; lift?: number; heading: number; pitch: number; roll: number
  phase: GarageCar['phase']; slide?: number; ground?: { height: number }
  /** A wrecked car fading away: how much of it is left, 1 to 0. */
  wreck?: { fade: number; towards: number; angle: number } }
export type GarageLoosePose = { name: string; x: number; y: number; z0: number; heading: number; fallen: boolean }
export type GarageLighting = { sample: number; shade: number; overhead: boolean; blade?: { angle: number }; water?: GarageWater
  /** The home gym's clock, in seconds (gym.ts). */
  gym?: number; rogue?: RogueRobot; belt?: number }
/** 'high' is for desktops, 'phone' for touch screens, and 'low' for a phone that cannot keep 'phone' smooth. */
export type GarageQuality = 'high' | 'phone' | 'low'
// ratio: most canvas pixels drawn per CSS pixel. samples: MSAA, which smooths the edges.
const pictures = {
  high: { ratio: 2, samples: 4, sharpness: .2 },
  phone: { ratio: 2, samples: 4, sharpness: .2 },
  low: { ratio: 1.5, samples: 1, sharpness: 0 },
}

const overheadSuffix = ' (overhead)'
const floorMaterial = 'Concrete floor'
// Cars are modelled at real-car size in Blender (art/garage/car/sculpt.py): 1 m = 10 game units.
const racerUnitsPerMetre = 10
// A car's 'Paint' material takes its colour from cars.ts; the rest keep their Blender look.
const racerPaint = 'Paint'
// Each car's ground shadow is baked in Blender (art/garage/car/make_shadow.py): a 6 x 6 grid of
// 256 px cells, one per 10 degrees of heading, each 10 m square in the car's own frame.
const shadowGrid = 6, shadowMetres = 10
// `shadowNext` is how far the next heading's cell lies from this one's, and how much of it to mix in. `shadowSun` is how
// much sun there is to take away: without any, only the dark under the car is left, close round its body.
const shadowLines = [
  { chunk: 'opacityPS', from: 'void getOpacity() {', to: `
      uniform vec3 shadowNext;
      uniform float shadowSun;
      float shadowHere(vec2 cell) {
        vec2 from = (fract(cell * ${shadowGrid.toFixed(1)}) - .5) * ${shadowMetres.toFixed(1)};
        return mix(.80 * exp(-length(max(abs(from) - vec2(2.0, .85), 0.0)) / .22), 1.0, shadowSun);
      }
      void getOpacity() {` },
  {
    chunk: 'opacityPS',
    from: 'dAlpha *= texture2DBias({STD_OPACITY_TEXTURE_NAME}, {STD_OPACITY_TEXTURE_UV}, {STD_TEXTURE_BIAS}).{STD_OPACITY_TEXTURE_CHANNEL};',
    to: `dAlpha *= mix(texture2DBias({STD_OPACITY_TEXTURE_NAME}, {STD_OPACITY_TEXTURE_UV}, {STD_TEXTURE_BIAS}).{STD_OPACITY_TEXTURE_CHANNEL},
        texture2DBias({STD_OPACITY_TEXTURE_NAME}, {STD_OPACITY_TEXTURE_UV} + shadowNext.xy, {STD_TEXTURE_BIAS}).{STD_OPACITY_TEXTURE_CHANNEL}, shadowNext.z) * shadowHere({STD_OPACITY_TEXTURE_UV});`,
  },
] as const
// The panorama is bright; these shares of it light the cars' paint and reflect in it, and light the loose props.
const carAmbient = .5, carReflect = .45, looseAmbient = .6
const fadedOpacity = .16

/** A small picture's pixels, RGBA. */
function pixelsOf(picture: ImageBitmap) {
  const canvas = document.createElement('canvas')
  canvas.width = picture.width
  canvas.height = picture.height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No 2D canvas')
  context.drawImage(picture, 0, 0)
  return context.getImageData(0, 0, picture.width, picture.height).data
}

async function image(url: string, scale = 1) {
  const blob = await download(url)
  // RGBM data must reach the GPU untouched: no premultiplied alpha, no colour management.
  const options: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }
  const picture = await createImageBitmap(blob, options)
  if (scale === 1) return picture
  const smaller = await createImageBitmap(picture, { ...options, resizeWidth: picture.width * scale, resizeHeight: picture.height * scale, resizeQuality: 'high' })
  picture.close()
  return smaller
}

type Container = { instantiateRenderEntity(): Entity }
type CarLook = { model: GarageCarModel; kit: Container; shadow: Texture }

export function garageQuality(): GarageQuality {
  const value = new URLSearchParams(location.search).get('quality')
  return value === 'low' || value === 'phone' || value === 'high' ? value : matchMedia('(pointer: coarse)').matches ? 'phone' : 'high'
}

export async function garageRenderer(canvas: HTMLCanvasElement, track: GarageTrack, models: GarageCarModel[], quality: GarageQuality,
  support: GarageWorld['support']) {
  const metres = 1 / track.unitsPerMetre
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: false })
  const app = new Application(canvas, { graphicsDevice: device })
  watchRenderer(app)
  app.scene.clusteredLightingEnabled = false      // for many small lights. Its code would make every shader half as big again, and slower to build
  // A car's model and baked shadow, fetched the first time it is wanted and kept for the next.
  const looks = new Map<string, Promise<Omit<CarLook, 'model'>>>()
  function carLook(model: GarageCarModel) {
    const known = looks.get(model.model)
    if (known) return known.then(look => ({ ...look, model }))
    const look = Promise.all([loadModel(app, model.name, model.model), image(model.shadow)]).then(([kit, picture]) => {
      const shadow = new Texture(device, {
        name: model.name + ' shadow', width: picture.width, height: picture.height, format: PIXELFORMAT_R8,
        mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR,
        addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
      })
      shadow.setSource(picture)
      return { kit, shadow }
    })
    looks.set(model.model, look)
    // A failed download must not stick: the next pick tries again.
    look.catch(() => looks.delete(model.model))
    return look.then(resources => ({ ...resources, model }))
  }
  try {
    // The shed and the props are made of the same materials, so their pictures are in a file that both use. A phone is too small to show
    // all of their detail, and has smaller ones. A tablet is not.
    const phone = quality !== 'high' && Math.min(screen.width, screen.height) < 600
    const pictureFile = loadModel(app, 'Garage pictures', phone ? phonePicturesUrl : picturesUrl)
    const [, kit, looseKit, lightmapImage, envImage, floorWearImage, floorCracksImage, groundImage, carLooks] = await Promise.all([
      pictureFile, loadModel(app, 'Garage Shed', sceneUrl, pictureFile), loadModel(app, 'Garage loose props', looseUrl, pictureFile),
      image(lightmapUrl, quality === 'high' ? 1 : .5), image(envUrl), image(floorWearUrl), image(floorCracksUrl), image(groundUrl),
      Promise.all(models.map(carLook)),
    ])

    const lightmap = new Texture(device, {
      name: 'Garage lightmap', width: lightmapImage.width, height: lightmapImage.height, format: PIXELFORMAT_RGBA8,
      mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    })
    lightmap.setSource(lightmapImage)

    const shedKit: Container | undefined = kit, propKit: Container | undefined = looseKit
    if (!shedKit || !propKit) throw new Error('Garage Shed GLB did not load')
    const shed = shedKit.instantiateRenderEntity()
    app.root.addChild(shed)
    const lightmapped = new Set<StandardMaterial>()
    // Things the car can drive beneath, and what each is made of while it is faded.
    const overhead: { instance: MeshInstance; solid: StandardMaterial; faded: StandardMaterial }[] = []
    for (const render of shed.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        instance.mask = MASK_AFFECT_LIGHTMAPPED
        instance.castShadow = false
        const material = instance.material as StandardMaterial
        // While they fade, the bench top is drawn after everything under it, and the things standing on it last.
        if (material.name.endsWith(overheadSuffix)) {
          const order = material.name.startsWith('Workbench') ? .02 : .01
          instance.calculateSortDistance = () => order
        }
        if (lightmapped.has(material)) continue
        lightmapped.add(material)
        material.lightMap = lightmap
        material.lightMapUv = 1
        // The camera looks down at a slant, which smears a picture along the ground unless it is sampled for that.
        for (const map of [material.diffuseMap, material.normalMap]) if (map) map.anisotropy = quality === 'high' ? 8 : 4
        litByTheRoom(device, material)
        if (material.name.startsWith(floorMaterial)) {
          floorLook(device, material, floorWearImage, floorCracksImage)
        }
        material.update()
      }
    }
    // The faded look is a second material to swap in: turning one see-through and back makes the engine build its shader again.
    const glass = new Map<StandardMaterial, StandardMaterial>()
    for (const render of shed.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        const solid = instance.material as StandardMaterial
        if (!solid.name.endsWith(overheadSuffix)) continue
        let faded = glass.get(solid)
        if (!faded) {
          glass.set(solid, faded = solid.clone())
          faded.opacity = fadedOpacity
          faded.blendType = BLEND_NORMAL
          // Still writing depth, or the board under the bench's front edge shows through its top.
          faded.depthWrite = true
          faded.update()
        }
        overhead.push({ instance, solid, faded })
      }
    }
    const showOverhead = (fade: number) => {
      const solid = fade > .995
      if (!solid) {
        for (const material of glass.values()) {
          material.opacity = fade
          material.update()
        }
      }
      for (const { instance, ...made } of overhead) {
        const now = solid ? made.solid : made.faded
        if (instance.material !== now) instance.material = now
      }
    }

    // Reflections, and the ambient light on moving things, from the panorama rendered in Blender: full brightness, with
    // two tube lights that only reflections see.
    const panorama = new Texture(device, {
      name: 'Garage panorama', width: envImage.width, height: envImage.height, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBM,
      projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    })
    panorama.setSource(envImage)
    const reflections = app.scene.envAtlas = roomReflections(device, panorama)
    panorama.destroy()
    app.scene.skyboxIntensity = 1.1
    app.scene.ambientLight = new Color(0, 0, 0)

    // Real-time key light for the cars and loose props, aimed like the baked sun.
    const sunIntensity = 1.7
    const sun = new Entity('Window sun (moving things only)', app)
    sun.addComponent('light', { type: 'directional', color: new Color(1, .93, .84), intensity: sunIntensity, castShadows: true, mask: MASK_AFFECT_DYNAMIC,
      shadowResolution: 2048, shadowDistance: deskCameraDistance * metres * 1.8, shadowBias: .4, normalOffsetBias: .03, shadowIntensity: .85 })
    sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
    app.root.addChild(sun)

    const dynamicMaterials = new Set<StandardMaterial>()
    // The light baked on the ground: cars darken in shade and brighten and warm in the sun as they drive through it. It is
    // held against the usual brightness of the course in the sun, which is what the key light above stands for.
    const ground = groundLight(pixelsOf(groundImage), groundImage.width, groundImage.height, track.unitsPerMetre)
    const usual = track.points.filter((_, i) => i % 5 === 0).map(([x, y, z]) => brightness(ground(x, y, z))).sort((a, b) => a - b)
    const sunny = usual[Math.floor(usual.length * .7)]
    /** Lets the key light fall on a material as strongly as `sunHere` says for each thing made of it. */
    const takesSun = (material: StandardMaterial) => {
      changeShader(device, material, sunLines)
      material.setParameter('sunHere', 1)
      material.update()
    }
    const instancesOf = (node: Entity) => (node.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? [])
    // A car's shadow: a sheet laid over the ground each frame (car-shadow.ts), textured from its baked grid.
    const shadowHalf = shadowMetres / 2 * racerUnitsPerMetre
    const shadowRow = shadowCells + 1, shadowUvs: number[] = []
    for (let row = 0; row < shadowRow; row++) for (let column = 0; column < shadowRow; column++) shadowUvs.push(column / shadowCells, row / shadowCells)
    const shadowMaterials: StandardMaterial[] = []
    const newShadowMaterial = (texture: Texture) => {
      const m = new StandardMaterial()
      m.useLighting = false
      m.useSkybox = false
      m.diffuse = new Color(0, 0, 0)
      m.emissive = new Color(0, 0, 0)
      m.opacityMap = texture
      m.opacityMapChannel = 'r'
      m.opacityVertexColor = true
      m.opacityVertexColorChannel = 'a'
      m.opacityMapTiling = new Vec2(1 / shadowGrid, 1 / shadowGrid)
      m.blendType = BLEND_NORMAL
      m.depthWrite = false
      changeShader(device, m, shadowLines)
      m.setParameter('shadowNext', [0, 0, 0])
      m.setParameter('shadowSun', 1)
      m.update()
      shadowMaterials.push(m)
      return m
    }
    // One car's body, painted, and its materials for the light to follow.
    const strong = new WeakSet<StandardMaterial>()    // a car's stripes and trim are shared each time it is picked
    const newBody = ({ model, kit }: CarLook) => {
      const body = kit.instantiateRenderEntity()
      body.setLocalScale(racerUnitsPerMetre * metres, racerUnitsPerMetre * metres, racerUnitsPerMetre * metres)
      const materials = new Set<StandardMaterial>()
      let paint: StandardMaterial | undefined
      for (const render of body.findComponents('render') as RenderComponent[]) {
        for (const instance of render.meshInstances ?? []) {
          const material = instance.material as StandardMaterial
          if (material.name === racerPaint) {
            if (!paint) {
              paint = material.clone()
              paint.diffuse = new Color((model.tint >> 16 & 255) / 255, (model.tint >> 8 & 255) / 255, (model.tint & 255) / 255)
              // A clear lacquer over the colour: sharp reflections of the window and strips, or a soft sheen on satin.
              paint.clearCoat = model.satin ? .25 : 1
              paint.clearCoatGloss = model.satin ? .65 : .96
              paint.update()
            }
            instance.material = paint
          }
          if (models.length > 1 && instance.material === material) instance.material = material.clone()
          const used = instance.material as StandardMaterial
          if (!strong.has(used)) {
            strong.add(used)
            trueColour(used)
            takesSun(used)
          }
          used.envAtlas = reflections
          materials.add(used)
          instance.castShadow = true
        }
      }
      return { body, materials, paint, instances: instancesOf(body) }
    }
    const cars = carLooks.map((look, index) => {
      const car = new Entity('Driver ' + (index + 1), app)
      let worn = newBody(look)
      car.addChild(worn.body)
      const shadow = new Entity('Driver ' + (index + 1) + ' shadow', app)
      const shadowMaterial = newShadowMaterial(look.shadow)
      const sheet = new Mesh(device)
      sheet.clear(true, false, shadowRow * shadowRow, shadowCells * shadowCells * 6)
      const corners = new Float32Array(shadowRow * shadowRow * 3)
      shadow.addComponent('render', { castShadows: false })
      app.root.addChild(shadow)
      app.root.addChild(car)
      const lay = (pose: GarageCarPose, x: number, y: number, height: number) => {
        drapeShadow(support, pose, { x, y, height }, shadowHalf, corners)
        const indices: number[] = []
        for (let row = 0; row < shadowCells; row++) {
          for (let column = 0; column < shadowCells; column++) {
            const a = row * shadowRow + column, b = a + 1, c = a + shadowRow, d = c + 1
            if ([a, b, c, d].every(k => !Number.isNaN(corners[k * 3 + 2]))) indices.push(a, d, b, a, c, d)
          }
        }
        shadow.enabled = indices.length > 0
        if (!shadow.enabled) return
        const positions = new Float32Array(corners.length), strength = new Uint8Array(corners.length / 3 * 4)
        for (let k = 0; k < corners.length; k += 3) {
          positions[k] = corners[k] * metres
          positions[k + 1] = (Number.isNaN(corners[k + 2]) ? height : corners[k + 2]) * metres
          positions[k + 2] = corners[k + 1] * metres
          strength[k / 3 * 4 + 3] = Math.round(255 * shadowStrength(height - (corners[k + 2] || height)))
        }
        sheet.setPositions(positions)
        sheet.setColors32(strength)
        sheet.setUvs(0, shadowUvs)
        sheet.setIndices(indices)
        sheet.update()
        if (!shadow.render!.meshInstances?.length) shadow.render!.meshInstances = [new MeshInstance(sheet, shadowMaterial)]
      }
      const wear = (next: CarLook) => {
        const old = worn
        worn = newBody(next)
        car.addChild(worn.body)
        old.body.destroy()
        if (models.length > 1) old.materials.forEach(material => material.destroy())
        else old.paint?.destroy()
        shadowMaterial.opacityMap = next.shadow
        shadowMaterial.update()
      }
      // Fading leaves out more and more of the car's pixels: see-through paint would lose its true colours.
      let shownFade = 1
      const dissolve = (left: number) => {
        if (left === shownFade) return
        shownFade = left
        for (const material of worn.materials) {
          material.opacityDither = left < 1 ? DITHER_BAYER8 : DITHER_NONE
          material.opacity = left
          material.update()
        }
        for (const render of worn.body.findComponents('render') as RenderComponent[]) render.castShadows = left > .5
      }
      // The light where the car is now, and the light its materials were last given.
      const lit = { spot: [1, 1, 1], shown: [0, 0, 0], sun: 1, fresh: true }
      return { car, shadow, shadowMaterial, lay, wear, dissolve, lit, materials: () => worn.materials, instances: () => worn.instances }
    })

    // Nothing stays on the treadmill: its belt carries marks away.
    const still: typeof support = (...at) => {
      const ground = support(...at)
      return ground?.kind === 'treadmill' ? undefined : ground
    }
    // Tyre marks and drift smoke. Surfaces stack up here (the bench above the floor), so each car's
    // marks look for the surface at that car's own height.
    const trails = models.map(() => {
      let z = 0
      const draw = driftEffects(app, (x, y) => still(x, y, z), metres)
      return (pose: GarageCarPose | undefined) => {
        z = pose?.z ?? z
        draw([pose])
      }
    })
    const paint = paintTracks(app, ground, still, metres, models.length, track.washer)

    // Loose props: one node each in the GLB, authored at the origin.
    const looseRoot = propKit.instantiateRenderEntity()
    app.root.addChild(looseRoot)
    const looseNodes = new Map<string, { node: Entity; shade: Entity; cast: ReturnType<typeof castShadow>; instances: MeshInstance[]; sun: number }>()
    // How far across the floor the shadow of a point one unit up falls, away from the sun.
    const fall = [-track.toSun[0] / track.toSun[1], -track.toSun[2] / track.toSun[1]] as const
    for (const spec of track.loose) {
      const node = looseRoot.findByName(spec.name) as Entity | null
      if (!node) continue
      const outline = looseOutline(spec), low = outline.round === outline.halfY ? .6 : 1     // a round bar is widest half way up
      looseNodes.set(spec.name, { node, shade: contactShadow(app, spec.name, outline, metres), cast: castShadow(app, spec.name, outline, spec.top * low, fall, metres),
        instances: instancesOf(node), sun: 1 })
      for (const render of node.findComponents('render') as RenderComponent[]) {
        for (const instance of render.meshInstances ?? []) dynamicMaterials.add(instance.material as StandardMaterial)
      }
    }

    // The mower blade, split off the baked shed so it can spin (the game turns it while it is set off).
    const bladeNode = track.spinner ? looseRoot.findByName(track.spinner.name) as Entity | null : null
    if (bladeNode) {
      for (const render of bladeNode.findComponents('render') as RenderComponent[]) {
        for (const instance of render.meshInstances ?? []) dynamicMaterials.add(instance.material as StandardMaterial)
      }
    }

    // The pressure washer's pedal and its water.
    const pedalNode = track.washer ? looseRoot.findByName(track.washer.name) as Entity | null : null
    for (const render of (pedalNode?.findComponents('render') ?? []) as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) dynamicMaterials.add(instance.material as StandardMaterial)
    }
    const spray = track.washer ? washerSpray(app, track.washer, metres) : undefined

    const gym = track.gym ? gymScene(app, track.gym, looseRoot, metres, track.toSun) : undefined
    gym?.materials.forEach(material => dynamicMaterials.add(material))
    dynamicMaterials.forEach(takesSun)

    const camera = new Entity('Garage camera', app)
    camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.006, .006, .006) })
    // The panorama is for reflections: without this it shows as pale sky past the edge of the floor.
    camera.camera!.layers = camera.camera!.layers.filter(layer => layer !== LAYERID_SKYBOX)
    app.root.addChild(camera)

    // Post-processing. Contact shadows (SSAO) are for desktops: they cost a phone more than they show.
    const frame = new CameraFrame(app, camera.camera!)
    frame.rendering.toneMapping = TONEMAP_AGX
    frame.bloom.intensity = .012
    frame.bloom.blurLevel = 14
    frame.vignette.intensity = .24
    frame.vignette.inner = .45
    frame.vignette.outer = 1.25
    frame.colorEnhance.vibrance = .12
    frame.colorEnhance.midtones = .04
    if (quality === 'high') {
      frame.ssao.type = 'combine'
      frame.ssao.radius = .035
      frame.ssao.intensity = .30
      frame.ssao.blurEnabled = true
    }
    allowTrueColours(app.graphicsDevice, frame)
    let picture = pictures[quality]
    const setPicture = (next: GarageQuality) => {
      picture = pictures[next]
      frame.rendering.samples = picture.samples
      frame.rendering.sharpness = picture.sharpness
      frame.update?.()
      canvas.dataset.quality = next
    }
    setPicture(quality)
    const watch = quality === 'phone' ? frameWatch(saving) : undefined
    // A hidden page draws nothing, so the first frame after it says so.
    let returned = false
    if (watch) document.addEventListener('visibilitychange', () => { returned = true })

    const focus = new Vec3(), eye = new Vec3()
    const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
    const over = new Quat(), axis = new Vec3()
    const deg = 180 / Math.PI
    function place(entity: Entity, x: number, y: number, z: number, heading: number, tilt = 0, lean = 0) {
      entity.setPosition(x * metres, z * metres, y * metres)
      yaw.setFromAxisAngle(Vec3.UP, -heading * deg)
      pitch.setFromAxisAngle(Vec3.FORWARD, -tilt * deg)
      roll.setFromAxisAngle(Vec3.RIGHT, lean * deg)
      entity.setRotation(yaw.mul(pitch).mul(roll))
    }
    // Shared camera: 45° orbit, 70° pitch, same distance and lens.
    const orbit = Math.PI / 4, distance = deskCameraDistance * metres
    const offset = new Vec3(Math.cos(cameraPitch) * Math.cos(orbit), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(orbit)).mulScalar(distance)
    let width = 0, height = 0
    let fade = 1, light = 1, lastFade = -1, lastLight = -1
    canvas.dataset.course = 'garage'

    // Build every shader now, behind the loading screen (warm-up.ts): first the shed as it stands, then with the bench faded and
    // the cars dissolving. Tyre marks share their shader with the ones laid here, out of sight, by a trail of their own.
    const [startX, startY, startZ] = track.points[0]
    const marks = driftEffects(app, () => ({ height: -200 }), metres), marksNode = app.root.children[app.root.children.length - 1] as Entity
    for (let step = 0; step < 3; step++) {
      marks([{ x: startX + step * 6, y: startY, z: -200, heading: 0, phase: 'surface', slide: 1 }])
      await new Promise(resolve => setTimeout(resolve, 40))
    }
    for (const { lay } of cars) lay({ x: startX, y: startY, z: startZ, heading: 0, pitch: 0, roll: 0, phase: 'surface' }, startX, startY, startZ)
    // The belt a little way on, the vacuum pulling and the jet running: they set their materials up as they go.
    gym?.draw(Array.from({ length: gymCycle * 4 }, (_, k) => k / 4).find(clock => vacuumAt(clock).pull) ?? 0, 16)
    spray?.({ clock: washerWarn + washerJet / 2, fired: 1, pressed: true }, .8)
    camera.setPosition(focus.set(startX, startZ, startY).mulScalar(metres).add(new Vec3(0, distance, .01)))
    camera.lookAt(startX * metres, startZ * metres, startY * metres)
    for (const gone of [false, true]) {
      showOverhead(gone ? .5 : 1)
      for (const { dissolve } of cars) dissolve(gone ? .75 : 1)
      drawEverything(app, camera.camera!, sun.light!)
    }
    showOverhead(1)
    for (const { dissolve } of cars) dissolve(1)
    marksNode.destroy()
    const sound = hazardSounds(), { hold } = hazardVoices()
    const draw = (view: GarageView, poses: (GarageCarPose | undefined)[], loose: GarageLoosePose[], scene: GarageLighting, delta: number,
      shared: SharedView | false = false, identify?: GarageView, effect?: { orbit: number; zoom: number }) => {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (!w || !h) return
      const change = watch?.(performance.now(), returned)
      returned = false
      if (change) {
        setPicture(change === 'lighter' ? 'low' : quality)
        width = 0   // sized again below
      }
      if (w !== width || h !== height) {
        const ratio = Math.min(window.devicePixelRatio || 1, picture.ratio)
        device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
        width = w
        height = h
      }
      const ease = 1 - Math.exp(-delta / 140)
      fade += ((scene.overhead ? fadedOpacity : 1) - fade) * ease
      light += (scene.shade - light) * ease
      if (Math.abs(fade - lastFade) > .004) {
        lastFade = fade
        showOverhead(fade)
      }
      if (Math.abs(light - lastLight) > .004) {
        lastLight = light
        sun.light!.intensity = sunIntensity * light
        for (const material of dynamicMaterials) {
          material.ambient = new Color(light * looseAmbient, light * looseAmbient, light * looseAmbient)
          material.reflectivity = inside(light)
          material.update()
        }
      }
      const quick = 1 - Math.exp(-delta / 60)
      for (const [i, { car, shadow, shadowMaterial, lay, dissolve, lit, materials, instances }] of cars.entries()) {
        const pose = poses[i]
        car.enabled = shadow.enabled = !!pose
        trails[i](pose)
        if (!pose) continue
        place(car, pose.x, pose.y, pose.z + (pose.lift ?? 0), pose.heading, pose.pitch, pose.roll)
        // The light under the car, from nose to tail. In the air it leaves the ground's shade behind.
        const here = [0, 0, 0], along = [Math.cos(pose.heading) * 13, Math.sin(pose.heading) * 13], onto = pose.ground?.height ?? pose.z
        for (const part of [-1, 0, 1]) ground(pose.x + along[0] * part, pose.y + along[1] * part, onto).forEach((value, k) => { here[k] += value / 3 })
        // Only part of the way towards the baked light: most of the drop comes from losing the sun (sunHere), and white paint
        // in the shade is still the palest thing there.
        const follow = lit.fresh ? 1 : quick
        for (let k = 0; k < 3; k++) lit.spot[k] += (light * Math.max(.90, Math.min(1.5, (here[k] / sunny) ** .45)) - lit.spot[k]) * follow
        lit.sun += (sunReaching(brightness(here as [number, number, number]), sunny) - lit.sun) * follow
        lit.fresh = false
        for (const instance of instances()) instance.setParameter('sunHere', lit.sun)
        if (lit.spot.some((value, k) => Math.abs(value - lit.shown[k]) > .006)) {
          for (let k = 0; k < 3; k++) lit.shown[k] = lit.spot[k]
          for (const material of materials()) {
            material.ambient = new Color(lit.spot[0] * carAmbient, lit.spot[1] * carAmbient, lit.spot[2] * carAmbient)
            material.reflectivity = brightness(lit.spot as [number, number, number]) * carReflect
            material.update()
          }
        }
        if (pose.wreck) {
          const { towards, angle } = pose.wreck
          over.setFromAxisAngle(axis.set(Math.sin(towards), 0, -Math.cos(towards)), angle * deg)
          car.setRotation(over.mul(car.getRotation()))
        }
        const left = pose.wreck?.fade ?? 1
        dissolve(left)
        shadow.enabled = !!pose.ground
        if (pose.ground) {
          // Which baked cells: the shadow only depends on the car's heading. There is one every 10 degrees; it is mixed from
          // the two nearest, or it would jump as the car turns.
          const { first, second, mix } = shadowTurn(pose.heading)
          const column = (step: number) => step % shadowGrid / shadowGrid, row = (step: number) => (shadowGrid - 1 - Math.floor(step / shadowGrid)) / shadowGrid
          shadowMaterial.opacityMapOffset.set(column(first), row(first))
          shadowMaterial.setParameter('shadowNext', [column(second) - column(first), row(first) - row(second), mix])
          // In the air the shadow stays on the floor, slides away from the sun, and thins out: over a big drop it would
          // land so far off that it looks like a stain on the floor, so it goes altogether.
          const lift = Math.max(0, pose.z - pose.ground.height)
          const air = Math.min(1, lift / 45)
          shadowMaterial.opacity = inside((1 - .65 * air - .35 * Math.max(0, Math.min(1, (lift - 45) / 75))) * (.4 + .6 * light) * left)
          shadowMaterial.setParameter('shadowSun', Math.min(1, lit.sun))
          shadowMaterial.update()
          lay(pose, pose.x + fall[0] * lift, pose.y + fall[1] * lift, pose.ground.height)
        }
      }
      // Paint on the bench fades with it while a car is underneath.
      paint(poses, fade, scene.water)
      for (const item of loose) {
        const known = looseNodes.get(item.name)
        if (!known) continue
        const { node, shade, cast } = known
        node.enabled = shade.enabled = cast.node.enabled = !item.fallen
        if (!node.enabled) continue
        place(node, item.x, item.y, item.z0, item.heading)
        place(shade, item.x, item.y, item.z0 + .25, item.heading)
        cast.lay(item.x, item.y, item.z0 + .2, item.heading, support)
        const sunThere = sunReaching(brightness(ground(item.x, item.y, item.z0)), sunny)
        if (Math.abs(sunThere - known.sun) > .01) {
          known.sun = sunThere
          for (const instance of known.instances) instance.setParameter('sunHere', sunThere)
        }
      }
      if (track.washer && scene.water) {
        sound('pedal', scene.water.pressed, view, track.washer.trigger, 440, 130, .09)
      }
      if (track.gym && scene.gym !== undefined) {
        sound('vacuum', vacuumAt(scene.gym).pull > 0, view, track.gym.vacuum, 360, 1350, 2, true)
        sound('swing', scene.gym % 1.2 < .25, view, track.gym.kettlebell, 950, 290, .35, true)
        // The vacuum pulls for longer than its start lasts. The treadmill's motor and the robot's never stop.
        const { treadmill: belt, robot } = track.gym, along = Math.max(0, Math.min(belt.length, (view.x - belt.x) * Math.cos(belt.heading) + (view.y - belt.y) * Math.sin(belt.heading)))
        const beside = { x: belt.x + along * Math.cos(belt.heading), y: belt.y + along * Math.sin(belt.heading) }, mad = scene.rogue, round = mad ? { ...mad, turning: true } : robotAt(robot, scene.gym)
        hold('suck', .4 * vacuumAt(scene.gym).pull, view, track.gym.vacuum, 1300)
        hold('belt', .22, view, beside, 640)
        hold('motor', .07, view, beside, 118, 'buzz')
        hold('robot', mad ? .16 * mad.lit + .03 : round.turning ? .09 : .06, view, round, round.turning ? 262 : 214, 'buzz')
        hold('brushes', .1, view, round, 1900)
      }
      if (bladeNode && track.spinner) place(bladeNode, track.spinner.x, track.spinner.y, track.spinner.z, scene.blade?.angle ?? 0)
      if (pedalNode && track.washer) place(pedalNode, track.washer.x, track.washer.y, scene.water?.pressed ? -1.6 : 0, 0)
      if (scene.water) spray?.(scene.water, .8)
      gym?.draw(scene.gym ?? 0, delta, scene.rogue, scene.belt)
      camera.camera!.fov = trackFov(w, h, shared, effect?.zoom)
      focus.set(view.x * metres, view.z * metres, view.y * metres)
      const angle = orbit + (effect?.orbit ?? 0)
      offset.set(Math.cos(cameraPitch) * Math.cos(angle), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(angle)).mulScalar(distance)
      camera.setPosition(eye.add2(focus, offset))
      camera.lookAt(focus)
      app.render()
      if (identify) {
        const screen = camera.camera!.worldToScreen(focus.set(identify.x * metres, identify.z * metres + .045, identify.y * metres), eye, w, h)
        if (screen.z > 0 && screen.x > 12 && screen.x < w - 12 && screen.y > 16 && screen.y < h) return { x: screen.x, y: screen.y }
      }
    }
    /** Give a driver another car, on the spot. */
    async function setCar(driver: number, model: GarageCarModel) {
      cars[driver].wear(await carLook(model))
      cars[driver].lit.shown.fill(0)   // its materials have not had the light of this spot yet
      // Its shaders too, solid and dissolving, so that its first crash does not stop the race.
      for (const left of [.75, 1]) {
        cars[driver].dissolve(left)
        app.render()
      }
    }
    forgetPictures(app)
    return { draw, setCar, app }
  } catch (error) {
    app.destroy()
    throw error
  }
}
