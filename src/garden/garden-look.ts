// The finished part of the Garden, made by art/garden/build_garden_art.py: for now the flower bed and the lawn beside it. Its soft light
// and the shadows of whatever stands still are baked, as in the Home Office; the sun is live, so what moves throws a true shadow into
// that. Plants and grass carry their light in the colour of each corner, which costs a phone next to nothing.
import {
  ADDRESS_CLAMP_TO_EDGE, Asset, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance,
  PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SHADOW_PCF3_32F, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { Application, RenderComponent } from 'playcanvas'
import grassData from '../assets/garden/garden-grass.json' with { type: 'json' }
import lightUrl from '../assets/garden/garden-lightmap.webp?url&no-inline'
import plantsUrl from '../assets/garden/garden-plants.glb?url'
import roomUrl from '../assets/garden/garden-room.glb?url'
import shadeUrl from '../assets/garden/garden-shade.webp?url&no-inline'
import { deskCameraDistance } from '../desk-drop-camera.ts'
import { changeShader } from '../garage/room-light.ts'
import { roomLines } from '../games/room-look.ts'
import { garden } from './garden-course.ts'

const metres = 1 / garden.track.unitsPerMetre, later = new Set(grassData.later)
/** Its corners, in game units: x0, y0, x1, y1. */
export const finishedArea = grassData.area as [number, number, number, number]
/** Is this spot, or a shape of this name standing here, part of what is finished? */
export const finished = (x: number, y: number, name = '') => x > finishedArea[0] && x < finishedArea[2] && y > finishedArea[1] && y < finishedArea[3] && !later.has(name)

/** The sun of late afternoon and the sky's light: as SUN, SUN_COLOUR and SKY in build_garden_art.py, whose bounced light is baked. */
export const sunPower = 2.5, sunColour = new Color(1, .934, .839)
const skyLight = [.46, .54, .62], sunLight = [2.5, 2.15, 1.7]

type Kit = { instantiateRenderEntity(): Entity }
const loadKit = (app: Application, name: string, url: string) => new Promise<Kit>((resolve, reject) => {
  const asset = new Asset(name, 'container', { url })
  app.assets.add(asset)
  asset.once('load', () => resolve(asset.resource as unknown as Kit))
  asset.once('error', reject)
  app.assets.load(asset)
})
/** A picture whose numbers must reach the GPU untouched. */
const plainPicture = async (url: string) => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })

/** Puts it in the scene. `sun` is the light on whatever moves. What comes back is to be called for each frame with the middle of the picture. */
export async function finishedPart(app: Application, sun: Entity) {
  const device = app.graphicsDevice
  const [room, plants, lightPicture, shadePicture] = await Promise.all([loadKit(app, 'Garden', roomUrl), loadKit(app, 'Plants', plantsUrl), plainPicture(lightUrl), plainPicture(shadeUrl)])
  const pictureOf = (name: string, picture: ImageBitmap, format: number) => {
    const texture = new Texture(device, { name, width: picture.width, height: picture.height, format, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(picture)
    return texture
  }
  const lightmap = pictureOf('Garden light', lightPicture, PIXELFORMAT_RGBA8), shadows = pictureOf('Garden shadows', shadePicture, PIXELFORMAT_R8)

  // The sun shines twice. On what moves, past everything; and here, past only what moves, since the rest is baked.
  const shade = new Layer({ name: 'Shadows only' }), inView = new BoundingBox(new Vec3(), new Vec3(1, .4, 1))
  app.scene.layers.push(shade)
  sun.light!.layers = [...sun.light!.layers, shade.id]
  const sunHere = new Entity('Sun on the finished part', app)
  sunHere.addComponent('light', { type: 'directional', color: sunColour, intensity: sunPower, mask: MASK_AFFECT_LIGHTMAPPED, castShadows: true, shadowType: SHADOW_PCF3_32F,
    shadowResolution: 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: 0, normalOffsetBias: 0 })
  sunHere.setRotation(sun.getRotation())
  sunHere.light!.shadowBounds = inView
  app.root.addChild(sunHere)

  /** Its shadow on what moves, from a copy that only the first sun sees. */
  const unseen = new StandardMaterial()
  unseen.cull = CULLFACE_NONE
  unseen.update()
  function shades(render: RenderComponent) {
    const node = new Entity('Shade of ' + render.entity.name, app)
    node.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: render.meshInstances.map(({ mesh }) => new MeshInstance(mesh!, unseen)) })
    node.setLocalPosition(render.entity.getPosition())
    node.setLocalScale(render.entity.getLocalScale())
    app.root.addChild(node)
  }

  const still = room.instantiateRenderEntity(), looks = new Set<StandardMaterial>()
  app.root.addChild(still)
  for (const render of still.findComponents('render') as RenderComponent[]) {
    for (const instance of render.meshInstances) {
      const material = instance.material as StandardMaterial
      instance.castShadow = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      if (looks.has(material)) continue
      looks.add(material)
      material.lightMap = lightmap
      material.lightMapUv = 1
      material.vertexColorGamma = true
      material.useSkybox = false
      for (const map of [material.diffuseMap, material.normalMap]) if (map) map.anisotropy = 8
      changeShader(device, material, roomLines)
      material.setParameter('gamesShade', shadows)
      material.update()
    }
    shades(render)
  }

  // Already lit: the colour of each corner is what is seen, at half its brightness so that a white petal in the sun fits in.
  const leafy = new StandardMaterial()
  leafy.useLighting = leafy.useSkybox = false
  leafy.diffuse = Color.BLACK
  leafy.emissive = Color.WHITE
  leafy.emissiveIntensity = 2
  leafy.emissiveVertexColor = leafy.vertexColorGamma = true
  leafy.cull = CULLFACE_NONE
  leafy.update()
  const grown = plants.instantiateRenderEntity()
  app.root.addChild(grown)
  for (const render of grown.findComponents('render') as RenderComponent[]) {
    for (const instance of render.meshInstances) {
      instance.material = leafy
      instance.castShadow = false
    }
  }
  // Round discs are enough for the shadows that blooms throw on a car.
  const round: number[] = [], order: number[] = []
  for (const [x, y, up, r] of grassData.blooms) {
    const first = round.length / 3
    for (let k = 0; k < 6; k++) round.push((x + r * .9 * Math.cos(k * Math.PI / 3)) * metres, up * metres, (y + r * .9 * Math.sin(k * Math.PI / 3)) * metres)
    for (let k = 1; k < 5; k++) order.push(first, first + k, first + k + 1)
  }
  const discs = new Mesh(device), above = new Entity('Shade of blooms', app)
  discs.setPositions(round)
  discs.setIndices(order)
  discs.update()
  above.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: [new MeshInstance(discs, unseen)] })
  app.root.addChild(above)
  tufts(app, leafy)
  return (middle: Vec3) => {
    inView.center.set(middle.x, middle.y - .3, middle.z)
    sunHere.light!.shadowBounds = inView
  }
}

/** The grass that stands up: each tuft a few blades, bent over and coming to a point, dark at the foot. In patches, so that only those in
 *  the picture are drawn. */
function tufts(app: Application, material: StandardMaterial) {
  let seed = 7
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  const greens = [[.24, .42, .075], [.17, .34, .055], [.32, .47, .11], [.12, .27, .045], [.40, .46, .16]], patches = new Map<string, { at: number[]; c: number[]; order: number[] }>()
  for (const [x, y, tall, lit] of grassData.tufts) {
    const key = [x, y].map(v => Math.floor(v * metres / .7)).join(), patch = patches.get(key) ?? { at: [], c: [], order: [] }
    patches.set(key, patch)
    for (let b = 0; b < 8; b++) {
      const a = random() * 6.283, out = [Math.cos(a), Math.sin(a)], far = random() * 5, long = tall * (.65 + .5 * random()), over = (.3 + .8 * random()) * long * .7, wide = .75 + .5 * random()
      const green = greens[Math.floor(random() * greens.length)], first = patch.at.length / 3
      const put = (along: number, up: number, side: number, light: number) => {
        patch.at.push((x + out[0] * (far + along) - out[1] * side) * metres, up * metres, (y + out[1] * (far + along) + out[0] * side) * metres)
        for (let k = 0; k < 3; k++) patch.c.push(255 * Math.min(1, green[k] * light * (skyLight[k] + sunLight[k] * lit * .8) / 2) ** (1 / 2.2))
        patch.c.push(255)
      }
      for (const [along, up, half, light] of [[0, 0, wide, .30], [.28, .55, wide * .9, .62]]) for (const side of [-1, 1]) put(over * along, long * up, side * half, light)
      put(over, long * .92, 0, 1.15)
      patch.order.push(...[0, 1, 2, 2, 1, 3, 2, 3, 4].map(k => first + k))
    }
  }
  for (const { at, c, order } of patches.values()) {
    const mesh = new Mesh(app.graphicsDevice), node = new Entity('Tufts', app)
    mesh.setPositions(at)
    mesh.setColors32(c)
    mesh.setIndices(order)
    mesh.update()
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    app.root.addChild(node)
  }
}
