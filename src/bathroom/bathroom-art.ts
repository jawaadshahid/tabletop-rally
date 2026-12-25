// The finished part of the Bathroom: so far the bathtub and what is round it. It comes from Blender with its soft light and the
// shadows of all that stands still baked on (art/bathroom/build_bathroom_art.py); the sun is live, as in the home office, so
// whatever moves throws a true shadow. The rest of the room is still drawn as plain shapes (bathroom-render.ts).
import {
  ADDRESS_CLAMP_TO_EDGE, Asset, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { Application, RenderComponent } from 'playcanvas'
import made from '../assets/bathroom/bathroom-art.json' with { type: 'json' }
import lightUrl from '../assets/bathroom/bathroom-lightmap.webp?url&no-inline'
import roomUrl from '../assets/bathroom/bathroom-room.glb?url'
import shadeUrl from '../assets/bathroom/bathroom-shade.webp?url&no-inline'
import thingsUrl from '../assets/bathroom/bathroom-things.glb?url'
import { deskCameraDistance } from '../desk-drop-camera.ts'
import { changeShader, lightLevels, lightTop } from '../garage/room-light.ts'
import { bathroom } from './bathroom-course.ts'

const metres = 1 / bathroom.track.unitsPerMetre
/** The sun on the finished part: as strong as SUN in art/office/build_office_art.py, whose light is baked. */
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

/** `sun` is the light on everything else: the finished part shades that too. */
export async function finishedPart(app: Application, sun: Entity) {
  const device = app.graphicsDevice
  const [room, kit, lightPicture, shadePicture] = await Promise.all([loadKit(app, 'Bathroom', roomUrl), loadKit(app, 'Bath things', thingsUrl), plainPicture(lightUrl), plainPicture(shadeUrl)])
  const picture = (name: string, source: ImageBitmap, format: number) => {
    const texture = new Texture(device, { name, width: source.width, height: source.height, format, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(source)
    return texture
  }
  const lightmap = picture('Bathroom light', lightPicture, PIXELFORMAT_RGBA8), shadows = picture('Bathroom shadows', shadePicture, PIXELFORMAT_R8)

  // The same sun again, for the finished part alone: past everything that stands still, as baked, and then past what moves.
  const onRoom = new Entity('Sun on the finished part', app)
  onRoom.addComponent('light', { type: 'directional', color: sunColour, intensity: sunStrength, mask: MASK_AFFECT_LIGHTMAPPED, castShadows: true, shadowType: SHADOW_PCF3_32F, shadowResolution: 2048,
    shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: 0, normalOffsetBias: 0 })
  onRoom.setRotation(sun.getRotation())
  app.root.addChild(onRoom)
  // What only throws a shadow has a layer of its own, which the first sun sees and the camera does not.
  const shade = new Layer({ name: 'Shadows only' })
  app.scene.layers.push(shade)
  sun.light!.layers = [...sun.light!.layers, shade.id]

  const still = room.instantiateRenderEntity(), ready = new Set<StandardMaterial>(), solid: number[] = [], spot = new Vec3()
  app.root.addChild(still)
  for (const render of still.findComponents('render') as RenderComponent[]) {
    for (const instance of render.meshInstances ?? []) {
      const material = instance.material as StandardMaterial
      if (!ready.has(material)) {
        ready.add(material)
        material.lightMap = lightmap
        material.lightMapUv = 1
        material.ambient = Color.BLACK
        material.vertexColorGamma = true
        for (const map of [material.diffuseMap, material.normalMap, material.metalnessMap]) if (map) map.anisotropy = 8
        changeShader(device, material, roomLines)
        material.setParameter('bathroomShade', shadows)
        material.update()
      }
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      const at: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
      instance.mesh!.getPositions(at)
      // The file keeps corners as whole numbers, 0 to 65535 across the room (tighten in build_office_art.py).
      const whole = instance.mesh!.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      instance.mesh!.getIndices(order)
      // The sun comes through the back wall as if it were glass: that and what hangs on it shade nothing.
      const wall = -2.6 + .03
      for (let k = 0; k < order.length; k++) {
        const i = order[k]
        where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole), spot)
        solid.push(spot.x, spot.y, spot.z)
        if (k % 3 === 2 && Math.max(solid.at(-1)!, solid.at(-4)!, solid.at(-7)!) < wall) solid.length -= 9
      }
    }
  }
  const mesh = new Mesh(device), unseen = new StandardMaterial(), shader = new Entity('Bathroom shadows', app)
  mesh.setPositions(solid)
  mesh.update()
  shader.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: [new MeshInstance(mesh, unseen)] })
  app.root.addChild(shader)

  // What floats, each round its own middle, for hazard-render.ts to move.
  const things = new Map<string, Entity>(), holder = kit.instantiateRenderEntity()
  for (const render of holder.findComponents('render') as RenderComponent[]) {
    const node = new Entity(render.entity.name, app)
    app.root.addChild(node)
    node.addChild(render.entity)
    things.set(node.name, node)
  }
  return { still, things, done: made.done as readonly string[] }
}
