// Renderer for tracks authored in Blender (see art/garage/README.md).
//
// Static scene: one GLB exported from Blender. Its materials keep their tiling
// detail textures on UV0, and a Cycles-baked lightmap on UV1 supplies all
// static lighting (sun, bounce light and ambient occlusion). Static meshes are
// masked out of real-time lights so nothing is lit twice.
//
// Dynamic objects (cars): lit by one real-time light matching the baked sun,
// plus image-based lighting from a panorama rendered in the same Blender scene,
// so their reflections show the shed they are driving through.
import {
  ADDRESS_CLAMP_TO_EDGE, Application, Asset, BLEND_NORMAL, CameraFrame, Color, DEVICETYPE_WEBGL2, Entity, EnvLighting,
  FILTER_LINEAR, MASK_AFFECT_DYNAMIC, MASK_AFFECT_LIGHTMAPPED, MeshInstance, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, Quat,
  StandardMaterial, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBM, TONEMAP_AGX, Texture, Vec3, createGraphicsDevice,
} from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import sceneUrl from '../assets/garage/garage-shed.glb?url&no-inline'
import lightmapUrl from '../assets/garage/garage-lightmap.png?url&no-inline'
import envUrl from '../assets/garage/garage-env.png?url&no-inline'
import { deskCameraDistance, trackFov } from '../desk-drop-camera.ts'
import { cameraPitch } from '../isometric.ts'
import { rallyCarEnamel, rallyCarMesh, uploadMesh } from '../rally-mesh.ts'
import type { GarageTrack } from './garage-physics.ts'

export type GarageView = { x: number; y: number; z: number }
export type GarageCar = { x: number; y: number; z: number; heading: number }
export type GarageQuality = 'high' | 'low'

async function image(url: string) {
  const blob = await (await fetch(url)).blob()
  // RGBM data must reach the GPU untouched: no premultiplied alpha, no colour management.
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

export async function garageRenderer(canvas: HTMLCanvasElement, track: GarageTrack, tints: number[], quality: GarageQuality) {
  const metres = 1 / track.unitsPerMetre
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2], antialias: false })
  const app = new Application(canvas, { graphicsDevice: device })
  try {
    const kit = new Asset('Garage Shed', 'container', { url: sceneUrl })
    app.assets.add(kit)
    const [, lightmapImage, envImage] = await Promise.all([
      new Promise<void>((resolve, reject) => { kit.once('load', () => resolve()); kit.once('error', reject); app.assets.load(kit) }),
      image(lightmapUrl), image(envUrl),
    ])

    const lightmap = new Texture(device, {
      name: 'Garage lightmap', width: lightmapImage.width, height: lightmapImage.height, format: PIXELFORMAT_RGBA8,
      type: TEXTURETYPE_RGBM, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    })
    lightmap.setSource(lightmapImage)

    if (!kit.resource) throw new Error('Garage Shed GLB did not load')
    const shed = kit.resource.instantiateRenderEntity() as Entity
    app.root.addChild(shed)
    const lightmapped = new Set<StandardMaterial>()
    for (const render of shed.findComponents('render') as RenderComponent[]) {
      for (const instance of render.meshInstances ?? []) {
        instance.mask = MASK_AFFECT_LIGHTMAPPED
        const material = instance.material as StandardMaterial
        if (lightmapped.has(material)) continue
        lightmapped.add(material)
        material.lightMap = lightmap
        material.lightMapUv = 1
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

    // Real-time key light for the cars, aimed like the baked sun in the .blend.
    const sun = new Entity('Window sun (cars only)', app)
    sun.addComponent('light', { type: 'directional', color: new Color(1, .86, .68), intensity: 1.6, castShadows: false, mask: MASK_AFFECT_DYNAMIC })
    sun.setRotation(new Quat().setFromDirections(Vec3.UP, new Vec3(-.82, .56, -.14).normalize()))
    app.root.addChild(sun)

    const paint = rallyCarEnamel()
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
      car.addComponent('render', { meshInstances: [new MeshInstance(uploadMesh(device, shape.mesh, metres), paint)] })
      const shadow = new Entity('Driver ' + (index + 1) + ' contact shadow', app)
      shadow.addComponent('render', { meshInstances: [new MeshInstance(uploadMesh(device, shape.shadow, metres), shade)], castShadows: false })
      app.root.addChild(shadow)
      app.root.addChild(car)
      return { car, shadow }
    })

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

    const focus = new Vec3(), yaw = new Quat()
    // A little further back than the other tracks, so more of the shed is in shot.
    const orbit = Math.PI / 4, distance = deskCameraDistance * 1.15 * metres
    let width = 0, height = 0
    canvas.dataset.course = 'garage'
    return (view: GarageView, poses: (GarageCar | undefined)[]) => {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (!w || !h) return
      if (w !== width || h !== height) {
        const ratio = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5)
        device.resizeCanvas(Math.ceil(w * ratio), Math.ceil(h * ratio))
        width = w
        height = h
      }
      for (const [i, { car, shadow }] of cars.entries()) {
        const pose = poses[i]
        car.enabled = shadow.enabled = !!pose
        if (!pose) continue
        yaw.setFromAxisAngle(Vec3.UP, -pose.heading * 180 / Math.PI)
        car.setPosition(pose.x * metres, pose.z * metres, pose.y * metres)
        car.setRotation(yaw)
        shadow.setPosition(pose.x * metres + .006, .0035, pose.y * metres)
        shadow.setRotation(yaw)
      }
      camera.camera!.fov = trackFov(w, h, false)
      focus.set(view.x * metres, view.z * metres, view.y * metres)
      camera.setPosition(focus.x + Math.cos(cameraPitch) * Math.cos(orbit) * distance,
        focus.y + Math.sin(cameraPitch) * distance, focus.z + Math.cos(cameraPitch) * Math.sin(orbit) * distance)
      camera.lookAt(focus)
      app.render()
    }
  } catch (error) {
    app.destroy()
    throw error
  }
}
