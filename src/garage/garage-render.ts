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
// The camera is Desk Drop's: same pitch, orbit, distance and field of view.
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, Application, Asset, BLEND_NONE, BLEND_NORMAL, CameraFrame, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting,
  FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, MeshInstance, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, Quat,
  StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_AGX, Texture, Vec2, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import sceneUrl from '../assets/garage/garage-shed.glb?url&no-inline'
import looseUrl from '../assets/garage/garage-loose.glb?url&no-inline'
import lightmapUrl from '../assets/garage/garage-lightmap.png?url&no-inline'
import envUrl from '../assets/garage/garage-env.png?url&no-inline'
import floorDetailUrl from '../assets/garage/garage-floor-detail.png?url&no-inline'
import racerUrl from '../assets/garage/garage-car.glb?url&no-inline'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { cameraPitch } from '../isometric.ts'
import { rallyCarMesh, uploadMesh } from '../rally-mesh.ts'
import type { GarageTrack } from './garage-physics.ts'

export type GarageView = { x: number; y: number; z: number }
export type GarageCarPose = { x: number; y: number; z: number; heading: number; pitch: number; roll: number
  ground?: { height: number; grade: number } }
export type GarageLoosePose = { name: string; x: number; y: number; z0: number; heading: number; fallen: boolean }
export type GarageLighting = { shade: number; overhead: boolean }
export type GarageQuality = 'high' | 'low'

const overheadSuffix = ' (overhead)'
// The concrete's own texture holds about 490 pixels a metre, soft right under a 7 cm car,
// so a small grit tile is laid over it, repeated this many times per concrete tile (4.2 m).
const floorMaterial = 'Concrete floor'
const floorDetailRepeats = 16
// The racer is modelled at real-car size in Blender (art/garage/car/build_racer.py): 1 m = 10 game units.
const racerUnitsPerMetre = 10
// Its 'Paint' material takes each driver's colour; the rest keep their Blender look.
const racerPaint = 'Paint'
const fadedOpacity = .16

async function image(url: string) {
  const blob = await (await fetch(url)).blob()
  // RGBM data must reach the GPU untouched: no premultiplied alpha, no colour management.
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

function loadContainer(app: Application, name: string, url: string) {
  const asset = new Asset(name, 'container', { url })
  app.assets.add(asset)
  return new Promise<Asset>((resolve, reject) => {
    asset.once('load', () => resolve(asset))
    asset.once('error', reject)
    app.assets.load(asset)
  })
}

export async function garageRenderer(canvas: HTMLCanvasElement, track: GarageTrack, tints: number[], quality: GarageQuality) {
  const metres = 1 / track.unitsPerMetre
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: false })
  const app = new Application(canvas, { graphicsDevice: device })
  try {
    const [kit, looseKit, racerKit, lightmapImage, envImage, floorDetailImage] = await Promise.all([
      loadContainer(app, 'Garage Shed', sceneUrl), loadContainer(app, 'Garage loose props', looseUrl),
      loadContainer(app, 'Racer', racerUrl),
      image(lightmapUrl), image(envUrl), image(floorDetailUrl),
    ])

    const lightmap = new Texture(device, {
      name: 'Garage lightmap', width: lightmapImage.width, height: lightmapImage.height, format: PIXELFORMAT_RGBA8,
      type: TEXTURETYPE_RGBM, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    })
    lightmap.setSource(lightmapImage)

    // Grit centred on mid-grey: overlay leaves 0.5 as it is, so it stays linear (no sRGB decode).
    const floorDetail = new Texture(device, {
      name: 'Garage floor grit', width: floorDetailImage.width, height: floorDetailImage.height, format: PIXELFORMAT_RGBA8,
      mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, anisotropy: 8,
      addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
    })
    floorDetail.setSource(floorDetailImage)

    type Container = { instantiateRenderEntity(): Entity }
    const shedKit = kit.resource as Container | undefined, propKit = looseKit.resource as Container | undefined
    const carKit = racerKit.resource as Container | undefined
    if (!shedKit || !propKit || !carKit) throw new Error('Garage Shed GLB did not load')
    const shed = shedKit.instantiateRenderEntity()
    app.root.addChild(shed)
    const lightmapped = new Set<StandardMaterial>()
    const overhead: StandardMaterial[] = []
    for (const render of shed.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        instance.mask = MASK_AFFECT_LIGHTMAPPED
        const material = instance.material as StandardMaterial
        if (lightmapped.has(material)) continue
        lightmapped.add(material)
        material.lightMap = lightmap
        material.lightMapUv = 1
        if (material.name.startsWith(floorMaterial)) {
          material.diffuseDetailMap = floorDetail
          material.diffuseDetailMapUv = 0
          material.diffuseDetailMapTiling = new Vec2(floorDetailRepeats, floorDetailRepeats)
          material.diffuseDetailMode = 'overlay'
        }
        if (material.name.endsWith(overheadSuffix)) overhead.push(material)
        material.update()
      }
    }

    // Reflections and car ambient light from the panorama rendered in Blender.
    const env = new Texture(device, {
      name: 'Garage panorama', width: envImage.width, height: envImage.height, format: PIXELFORMAT_SRGBA8,
      projection: TEXTUREPROJECTION_EQUIRECT, mipmaps: false, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    })
    env.setSource(envImage)
    const lighting = EnvLighting.generateLightingSource(env)
    app.scene.envAtlas = EnvLighting.generateAtlas(lighting)
    lighting.destroy()
    env.destroy()
    app.scene.skyboxIntensity = 1.5
    app.scene.ambientLight = new Color(0, 0, 0)

    // Real-time key light for the cars and loose props, aimed like the baked sun.
    const sunIntensity = 1.6
    const sun = new Entity('Window sun (moving things only)', app)
    sun.addComponent('light', { type: 'directional', color: new Color(1, .86, .68), intensity: sunIntensity, castShadows: false, mask: MASK_AFFECT_DYNAMIC })
    sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(...track.toSun).normalize()))
    app.root.addChild(sun)

    const dynamicMaterials = new Set<StandardMaterial>()
    const shade = new StandardMaterial()
    shade.useLighting = false
    shade.useSkybox = false
    shade.diffuse = new Color(0, 0, 0)
    shade.emissive = new Color(.02, .018, .016)
    shade.opacity = .62
    shade.opacityVertexColor = true
    shade.opacityVertexColorChannel = 'a'
    shade.blendType = BLEND_NORMAL
    shade.depthWrite = false
    shade.update()
    const cars = tints.map((tint, index) => {
      const shape = rallyCarMesh(tint, index)
      const car = new Entity('Driver ' + (index + 1), app)
      const model = carKit.instantiateRenderEntity()
      model.setLocalScale(racerUnitsPerMetre * metres, racerUnitsPerMetre * metres, racerUnitsPerMetre * metres)
      car.addChild(model)
      const colour = new Color((tint >> 16 & 255) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255)
      let paint: StandardMaterial | undefined
      for (const render of model.findComponents('render') as RenderComponent[]) {
        for (const instance of render.meshInstances ?? []) {
          const material = instance.material as StandardMaterial
          if (material.name === racerPaint) {
            if (!paint) {
              paint = material.clone()
              paint.diffuse = colour
              paint.update()
            }
            instance.material = paint
          }
          dynamicMaterials.add(instance.material as StandardMaterial)
        }
      }
      const shadow = new Entity('Driver ' + (index + 1) + ' contact shadow', app)
      shadow.addComponent('render', { meshInstances: [new MeshInstance(uploadMesh(device, shape.shadow, metres), shade)], castShadows: false })
      app.root.addChild(shadow)
      app.root.addChild(car)
      return { car, shadow }
    })

    // Loose props: one node each in the GLB, authored at the origin.
    const looseRoot = propKit.instantiateRenderEntity()
    app.root.addChild(looseRoot)
    const looseNodes = new Map<string, Entity>()
    for (const spec of track.loose) {
      const node = looseRoot.findByName(spec.name) as Entity | null
      if (!node) continue
      looseNodes.set(spec.name, node)
      for (const render of node.findComponents('render') as RenderComponent[]) {
        for (const instance of render.meshInstances ?? []) dynamicMaterials.add(instance.material as StandardMaterial)
      }
    }

    const camera = new Entity('Garage camera', app)
    camera.addComponent('camera', { nearClip: .05, farClip: 20, clearColor: new Color(.05, .05, .055) })
    app.root.addChild(camera)

    // Post-processing. "low" keeps phones fast; ?quality=high or a desktop gets the rest.
    const frame = new CameraFrame(app, camera.camera!)
    frame.rendering.toneMapping = TONEMAP_AGX
    frame.rendering.samples = quality === 'high' ? 4 : 1
    frame.rendering.sharpness = quality === 'high' ? .2 : 0
    frame.bloom.intensity = .012
    frame.bloom.blurLevel = 14
    frame.vignette.intensity = .32
    frame.vignette.inner = .45
    frame.vignette.outer = 1.25
    frame.colorEnhance.vibrance = .12
    frame.colorEnhance.midtones = .04
    if (quality === 'high') {
      frame.ssao.type = 'combine'
      frame.ssao.radius = .08
      frame.ssao.intensity = .35
      frame.ssao.blurEnabled = true
    }
    frame.update?.()

    const focus = new Vec3(), eye = new Vec3()
    const yaw = new Quat(), pitch = new Quat(), roll = new Quat()
    const deg = 180 / Math.PI
    function place(entity: Entity, x: number, y: number, z: number, heading: number, tilt = 0, lean = 0) {
      entity.setPosition(x * metres, z * metres, y * metres)
      yaw.setFromAxisAngle(Vec3.UP, -heading * deg)
      pitch.setFromAxisAngle(Vec3.FORWARD, -tilt * deg)
      roll.setFromAxisAngle(Vec3.RIGHT, lean * deg)
      entity.setRotation(yaw.mul(pitch).mul(roll))
    }
    // Desk Drop's camera: 45° orbit, 70° pitch, same distance and lens.
    const orbit = Math.PI / 4, distance = deskCameraDistance * metres
    const offset = new Vec3(Math.cos(cameraPitch) * Math.cos(orbit), Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.sin(orbit)).mulScalar(distance)
    let width = 0, height = 0
    let fade = 1, light = 1, lastFade = -1, lastLight = -1
    canvas.dataset.course = 'garage'
    return (view: GarageView, poses: (GarageCarPose | undefined)[], loose: GarageLoosePose[], scene: GarageLighting, delta: number) => {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (!w || !h) return
      if (w !== width || h !== height) {
        const ratio = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5)
        device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
        width = w
        height = h
      }
      const ease = 1 - Math.exp(-delta / 140)
      fade += ((scene.overhead ? fadedOpacity : 1) - fade) * ease
      light += (scene.shade - light) * ease
      if (Math.abs(fade - lastFade) > .004) {
        lastFade = fade
        const solid = fade > .995
        for (const material of overhead) {
          material.opacity = solid ? 1 : fade
          material.blendType = solid ? BLEND_NONE : BLEND_NORMAL
          material.depthWrite = solid
          material.update()
        }
      }
      if (Math.abs(light - lastLight) > .004) {
        lastLight = light
        sun.light!.intensity = sunIntensity * light
        for (const material of dynamicMaterials) {
          material.ambient = new Color(light, light, light)
          material.reflectivity = light
          material.update()
        }
      }
      for (const [i, { car, shadow }] of cars.entries()) {
        const pose = poses[i]
        car.enabled = shadow.enabled = !!pose
        if (!pose) continue
        place(car, pose.x, pose.y, pose.z, pose.heading, pose.pitch, pose.roll)
        shadow.enabled = !!pose.ground
        if (pose.ground) {
          // The contact shadow stays on the surface below and softens as the car rises.
          const lift = Math.max(0, pose.z - pose.ground.height)
          const stretch = 1 + Math.min(.45, lift / 180)
          shadow.setLocalScale(stretch, 1, stretch)
          place(shadow, pose.x + Math.min(22, lift * .18), pose.y + Math.min(15, lift * .12), pose.ground.height + 1.9,
            pose.heading, Math.atan(pose.ground.grade))
        }
      }
      for (const item of loose) {
        const node = looseNodes.get(item.name)
        if (!node) continue
        node.enabled = !item.fallen
        if (node.enabled) place(node, item.x, item.y, item.z0, item.heading)
      }
      camera.camera!.fov = trackFov(w, h, false)
      focus.set(view.x * metres, view.z * metres, view.y * metres)
      camera.setPosition(eye.add2(focus, offset))
      camera.lookAt(focus)
      app.render()
    }
  } catch (error) {
    app.destroy()
    throw error
  }
}
