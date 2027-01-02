// The Bathroom as Blender made it, with its soft light and the shadows of all that stands still baked on
// (art/bathroom/build_bathroom_art.py). The sun is live, as in the home office, so whatever moves throws a true shadow.
import {
  ADDRESS_CLAMP_TO_EDGE, BLEND_NORMAL, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { Application, RenderComponent } from 'playcanvas'
import lightUrl from '../assets/bathroom/bathroom-lightmap.webp?url&no-inline'
import picturesUrl from '../assets/bathroom/bathroom-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/bathroom/bathroom-pictures-phone.glb?url&no-inline'
import roomUrl from '../assets/bathroom/bathroom-room.glb?url'
import '../model-decoder.ts'
import shadeUrl from '../assets/bathroom/bathroom-shade.webp?url&no-inline'
import phoneShadeUrl from '../assets/bathroom/bathroom-shade-phone.webp?url&no-inline'
import thingsUrl from '../assets/bathroom/bathroom-things.glb?url'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance } from '../track-camera.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { changeShader, lightLevels, lightTop } from '../garage/room-light.ts'
import { bathroom } from './bathroom-course.ts'

const metres = 1 / bathroom.track.unitsPerMetre
/** The sun on the room: as strong as SUN in art/office/build_office_art.py, whose light is baked. */
const sunStrength = 1.75, sunColour = new Color(1, .968, .92)
/** Engine lines the baked room swaps, as in the home office: it reads the lightmap's compact brightness scale (save_light in
 *  art/garage/export_garage.py), takes the sun only where the bake says it arrives, and shines less where little light does. */
const roomLines = [
  { chunk: 'lightmapPS', from: 'void getLightMap() {', to: `
    vec3 storedLight(vec3 stored) { return (exp2(stored * ${Math.log2(1 + lightTop * lightLevels).toFixed(6)}) - 1.0) / ${lightLevels.toFixed(1)}; }
    uniform sampler2D bathroomShade;
    float lightArriving = 1.0;
    float sunArriving = 1.0;
    void getLightMap() {` },
  { chunk: 'lightmapPS', from: 'dLightmap *= {STD_LIGHT_TEXTURE_DECODE}(', to: 'dLightmap *= (' },
  { chunk: 'lightmapPS', from: '#ifdef STD_LIGHT_VERTEX', to: `
      dLightmap = storedLight(dLightmap);
      sunArriving = texture2D(bathroomShade, {STD_LIGHT_TEXTURE_UV}).r;
      lightArriving = dot(dLightmap, vec3(.3, .6, .1));
      #ifdef STD_LIGHT_VERTEX` },
  { chunk: 'reflectionEnvPS', from: 'dReflection += vec4(calcReflection(reflDir, gloss), material_reflectivity);',
    to: 'dReflection += vec4(calcReflection(reflDir, gloss) * clamp(.06 + lightArriving * 1.3, 0.0, 1.0), material_reflectivity);' },
  { chunk: 'lightDiffuseLambertPS', from: 'return max(dot(worldNormal, -lightDirNorm), 0.0);', to: 'return max(dot(worldNormal, -lightDirNorm), 0.0) * sunArriving;' },
] as const

type Kit = { instantiateRenderEntity(): Entity }
/** A picture whose numbers must reach the GPU untouched: no colour management, no premultiplied alpha. */
const plainPicture = async (url: string) => createImageBitmap(await download(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })

type Part = { instance: MeshInstance; solid: StandardMaterial; glass: StandardMaterial; front: MeshInstance }
const faded = .08, fadeTime = 200

/** The room, and the things in it that move. `sun` is the light on what moves: the room shades that. */
export async function bathroomArt(app: Application, sun: Entity, reflections: Texture) {
  const device = app.graphicsDevice
  // Phones have smaller pictures (On a phone, in art/bathroom/README.md).
  const onPhone = smallPictures(garageQuality()), pictureFile = loadModel(app, 'Bathroom pictures', onPhone ? phonePicturesUrl : picturesUrl)
  const [room, kit, lightPicture, shadePicture] = await Promise.all([loadModel(app, 'Bathroom', roomUrl, pictureFile), loadModel(app, 'Bathroom things', thingsUrl), plainPicture(lightUrl), plainPicture(onPhone ? phoneShadeUrl : shadeUrl)])
  const picture = (name: string, source: ImageBitmap, format: number) => {
    const texture = new Texture(device, { name, width: source.width, height: source.height, format, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(source)
    return texture
  }
  const lightmap = picture('Bathroom light', lightPicture, PIXELFORMAT_RGBA8), shadows = picture('Bathroom shadows', shadePicture, PIXELFORMAT_R8)

  // The same sun again, for the room alone: past everything that stands still, as baked, and then past what moves.
  const onRoom = new Entity('Sun on the room', app)
  onRoom.addComponent('light', { type: 'directional', color: sunColour, intensity: sunStrength, mask: MASK_AFFECT_LIGHTMAPPED, castShadows: true, shadowType: SHADOW_PCF3_32F, shadowResolution: onPhone ? 1024 : 2048,
    shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: 0, normalOffsetBias: 0 })
  onRoom.setRotation(sun.getRotation())
  app.root.addChild(onRoom)
  // What only throws a shadow has a layer of its own, which the first sun sees and the camera does not.
  const shade = new Layer({ name: 'Shadows only' })
  app.scene.layers.push(shade)
  sun.light!.layers = [...sun.light!.layers, shade.id]

  // Something faded is drawn as one clean pane, as in the home office: first how near it is, then its colour.
  const nearest = new StandardMaterial()
  nearest.redWrite = nearest.greenWrite = nearest.blueWrite = nearest.alphaWrite = false
  nearest.blendType = BLEND_NORMAL
  nearest.depthWrite = true
  nearest.update()
  const fading: Part[] = []

  const still = room.instantiateRenderEntity(), looks = new Map<StandardMaterial, StandardMaterial>(), solid: number[] = [], spot = new Vec3()
  app.root.addChild(still)
  for (const render of still.findComponents('render') as RenderComponent[]) {
    // Each mesh is called "room." and the group it fades with: only the vanity and the shelf do.
    const fades = render.entity.name !== 'room.', fronts: MeshInstance[] = []
    for (const instance of render.meshInstances ?? []) {
      const material = instance.material as StandardMaterial
      if (!looks.has(material)) {
        material.lightMap = lightmap
        material.lightMapUv = 1
        material.ambient = Color.BLACK
        material.vertexColorGamma = true
        material.envAtlas = reflections
        for (const map of [material.diffuseMap, material.normalMap, material.metalnessMap]) if (map) map.anisotropy = onPhone ? 4 : 8
        changeShader(device, material, roomLines)
        material.setParameter('bathroomShade', shadows)
        material.update()
        const glass = material.clone()
        glass.opacity = faded
        glass.blendType = BLEND_NORMAL
        glass.update()
        glass.setParameter('bathroomShade', shadows)
        looks.set(material, glass)
      }
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      if (fades) {
        const front = new MeshInstance(instance.mesh!, nearest, instance.node)
        front.drawBucket = 101
        front.visible = false
        fronts.push(front)
        fading.push({ instance, solid: material, glass: looks.get(material)!, front })
      }
      const at: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
      instance.mesh!.getPositions(at)
      // The file keeps corners as whole numbers, 0 to 65535 across the room (tighten in build_office_art.py).
      const whole = instance.mesh!.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      instance.mesh!.getIndices(order)
      // The sun comes through the back wall as if it were glass: that and what hangs on it shade nothing.
      const wall = -2.6 + .03
      // Whether a triangle belongs is settled before it is added. Taking it off the end again is slow in Safari, which copies the whole list.
      for (let k = 0; k < order.length; k += 3) {
        const [a, b, c] = [order[k], order[k + 1], order[k + 2]].map(i => where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)))
        if (Math.max(a.z, b.z, c.z) >= wall) solid.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      }
    }
    if (fronts.length) {
      const node = new Entity('Nearest of ' + render.entity.name, app)
      node.addComponent('render', { meshInstances: fronts, castShadows: false })
      render.entity.addChild(node)
    }
  }
  // Its shadows on what moves, in pieces by where they stand, so that each frame only deals with those near the car.
  const cells = new Map<string, number[]>(), unseen = new StandardMaterial(), shader = new Entity('Bathroom shadows', app)
  unseen.update()
  for (let i = 0; i < solid.length; i += 9) {
    const key = [0, 2].map(k => Math.floor((solid[i + k] + solid[i + 3 + k] + solid[i + 6 + k]) / 3 / 1.1)).join()
    const cell = cells.get(key) ?? []
    if (!cell.length) cells.set(key, cell)
    for (let k = 0; k < 9; k++) cell.push(solid[i + k])
  }
  shader.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: [...cells.values()].map(cell => {
    const mesh = new Mesh(device)
    mesh.setPositions(cell)
    mesh.update()
    return new MeshInstance(mesh, unseen)
  }) })
  app.root.addChild(shader)

  // What moves, each round its own middle, for hazard-render.ts to place.
  const things = new Map<string, Entity>(), holder = kit.instantiateRenderEntity()
  for (const render of holder.findComponents('render') as RenderComponent[]) {
    const node = new Entity(render.entity.name, app)
    app.root.addChild(node)
    node.addChild(render.entity)
    things.set(node.name, node)
    for (const { material } of render.meshInstances ?? []) {
      (material as StandardMaterial).envAtlas = reflections
      material?.update()
    }
  }

  let by = 0, fadedAt = -Infinity
  /** Call every frame: is the car under the vanity or the shelf? They take a fifth of a second to fade either way, unless `atOnce`. */
  function fade(away: boolean, atOnce = false) {
    const now = performance.now(), step = atOnce ? 1 : (now - fadedAt) / fadeTime, was = by
    fadedAt = now
    by = away ? Math.min(1, by + step) : Math.max(0, by - step)
    if (by === was) return
    const opacity = 1 - (1 - faded) * by * by * (3 - 2 * by)
    for (const { instance, solid, glass, front } of fading) {
      instance.material = by ? glass : solid
      instance.drawBucket = by ? 100 : 127
      front.visible = by > 0
      if (by) instance.setParameter('material_opacity', opacity)
      else instance.deleteParameter('material_opacity')
    }
  }
  return { things, fade }
}
