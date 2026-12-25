// What the Garden looks like, made by art/garden/build_garden_art.py. Its soft light and the shadows of whatever stands still are baked,
// as in the Home Office; the sun is live, so what moves throws a true shadow into that. Plants and grass carry their light in the colour
// of each corner, which costs a phone next to nothing. It is all in patches, so that only those in the picture are drawn.
import {
  ADDRESS_CLAMP_TO_EDGE, Asset, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance,
  PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SHADOW_PCF3_32F, StandardMaterial, Texture, Vec2, Vec3,
} from 'playcanvas'
import type { Application, RenderComponent } from 'playcanvas'
import grassData from '../assets/garden/garden-grass.json' with { type: 'json' }
import lightUrl from '../assets/garden/garden-lightmap.webp?url&no-inline'
import plantsUrl from '../assets/garden/garden-plants.glb?url'
import roomUrl from '../assets/garden/garden-room.glb?url'
import shadeUrl from '../assets/garden/garden-shade.webp?url&no-inline'
import { deskCameraDistance } from '../track-camera.ts'
import { changeShader } from '../garage/room-light.ts'
import { roomLines } from '../games/room-look.ts'
import { garden } from './garden-course.ts'

const metres = 1 / garden.track.unitsPerMetre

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

/** One mesh of a group that fades when it hides a car: the turf over the ants' nest. */
export type FadingPart = { instance: MeshInstance; solid: StandardMaterial; glass: StandardMaterial }
/** These lie flat: nothing that moves is ever in their shadow. */
const flat = new Set(['mown', 'lawn', 'soil', 'path', 'gravel', 'water', 'chalk', 'paint', 'hedge'])

/** Paint sprayed on a lawn sits on the blades and leaves the gaps between them bare: here in little strokes that lie every way. */
const bladesThroughPaint = [
  { chunk: 'opacityPS', from: 'void getOpacity() {', to: `
    float bare(vec2 at) { return fract(sin(dot(floor(at), vec2(127.1, 311.7))) * 43758.5453); }
    float blades(vec2 at, float turn) {
      float c = cos(turn), s = sin(turn);
      vec2 along = vec2(at.x * c + at.y * s, at.y * c - at.x * s) / vec2(.0125, .0026);
      along.x += bare(vec2(along.y, turn * 9.0)) * 7.0;
      vec2 part = fract(along);
      return bare(along) * smoothstep(0.0, .3, part.y) * smoothstep(1.0, .7, part.y) * smoothstep(0.0, .15, part.x) * smoothstep(1.0, .7, part.x);
    }
    void getOpacity() {` },
  { chunk: 'opacityPS', from: 'dAlpha = material_opacity;', to: `
      vec2 spot = vPositionW.xz;
      float covered = max(max(blades(spot, .5), blades(spot + .31, 1.7)), max(blades(spot + .73, 2.6), blades(spot + 1.17, 1.1)));
      dAlpha = material_opacity * mix(.42, 1.0, smoothstep(.12, .5, covered));` },
] as const

/** Puts it in the scene. `sun` is the light on whatever moves, `sky` what the water mirrors. `frame` is to be called for each frame with
 *  the middle of the picture. */
export async function gardenLook(app: Application, sun: Entity, sky: Texture, seeThrough: (solid: StandardMaterial) => StandardMaterial) {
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
  const sunHere = new Entity('Sun on the garden', app)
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
    const standing = render.meshInstances.filter(({ material }) => !flat.has(material!.name))
    if (!standing.length) return
    node.addComponent('render', { castShadows: true, layers: [shade.id], meshInstances: standing.map(({ mesh }) => new MeshInstance(mesh!, unseen)) })
    node.setLocalPosition(render.entity.getPosition())
    node.setLocalScale(render.entity.getLocalScale())
    app.root.addChild(node)
  }

  const still = room.instantiateRenderEntity(), looks = new Map<StandardMaterial, StandardMaterial>(), fading: FadingPart[] = []
  let water: StandardMaterial | undefined
  app.root.addChild(still)
  for (const render of still.findComponents('render') as RenderComponent[]) {
    // Each mesh is called "room." and its patch, or the group it fades with.
    const fades = !render.entity.name.startsWith('room.@')
    for (const instance of render.meshInstances) {
      const material = instance.material as StandardMaterial
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      if (!looks.has(material)) {
        material.lightMap = lightmap
        material.lightMapUv = 1
        material.vertexColorGamma = true
        material.useSkybox = false
        for (const map of [material.diffuseMap, material.normalMap]) if (map) map.anisotropy = 8
        if (material.name === 'water') {
          water = material
          material.envAtlas = sky
          material.reflectivity = .9
          material.normalMap = ripples(device)
          // It has no picture of its own, so the waves lie by its place in the light picture, two or so to a metre.
          material.normalMapUv = 1
          material.normalMapTiling.copy(wavesPerPicture(instance.mesh!))
          material.bumpiness = .55
        }
        changeShader(device, material, roomLines)
        if (material.name === 'paint') changeShader(device, material, bladesThroughPaint)
        material.setParameter('gamesShade', shadows)
        material.update()
        looks.set(material, material)
      }
      if (fades) {
        if (looks.get(material) === material) {
          const glass = seeThrough(material)
          glass.setParameter('gamesShade', shadows)
          looks.set(material, glass)
        }
        fading.push({ instance, solid: material, glass: looks.get(material)! })
      }
    }
    if (!fades) shades(render)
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
      instance.castShadows = false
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
  function frame(middle: Vec3, time: number) {
    inView.center.set(middle.x, middle.y - .3, middle.z)
    sunHere.light!.shadowBounds = inView
    if (water) {
      water.normalMapOffset.set(time * .035 % 1, time * .02 % 1)
      water.update()
    }
  }
  return { frame, fading }
}

/** How often the waves repeat across the whole light picture for one repeat to cover .6 m of this mesh. */
function wavesPerPicture(mesh: Mesh) {
  const places: number[] = [], uvs: number[] = []
  mesh.getPositions(places)
  mesh.getUvs(1, uvs)
  const extent = (list: number[], step: number, at: number) => { let low = Infinity, high = -Infinity; for (let i = at; i < list.length; i += step) { low = Math.min(low, list[i]); high = Math.max(high, list[i]) } return high - low }
  const wide = Math.max(extent(uvs, 2, 0), extent(uvs, 2, 1)) / (Math.max(...uvs.slice(0, 200)) > 1.01 ? 65535 : 1)
  const often = 2 / .6 / Math.max(wide, 1e-3)                          // the pond is 2 m long
  return new Vec2(often, often)
}

/** Little waves for the pond, from a few sines that fit the picture, so that it repeats without a seam. */
function ripples(device: Application['graphicsDevice']) {
  const size = 128, waves = [[2, 3, .9, 0], [-3, 2, .8, 1.7], [5, -2, .45, 4], [4, 5, .4, 2.6], [-7, 3, .25, 5.1], [6, -8, .2, .6]], texture = new Texture(device, { name: 'Ripples', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true })
  const pixels = texture.lock() as Uint8Array
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0
    for (const [a, b, high, turn] of waves) {
      const slope = Math.cos((a * x + b * y) / size * 2 * Math.PI + turn) * high
      dx += slope * a / 6
      dy += slope * b / 6
    }
    const l = Math.hypot(dx, dy, 3), i = 4 * (y * size + x)
    pixels[i] = 127.5 + 127.5 * dx / l
    pixels[i + 1] = 127.5 + 127.5 * dy / l
    pixels[i + 2] = 127.5 + 127.5 * 3 / l
    pixels[i + 3] = 255
  }
  texture.unlock()
  return texture
}

/** The grass that stands up: each tuft a few blades, bent over and coming to a point, dark at the foot. In patches, so that only those in
 *  the picture are drawn. */
function tufts(app: Application, material: StandardMaterial) {
  let seed = 7
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  const greens = [[.24, .42, .075], [.17, .34, .055], [.32, .47, .11], [.12, .27, .045], [.40, .46, .16]], patches = new Map<string, { at: number[]; c: number[]; order: number[] }>()
  for (let i = 0; i < grassData.tufts.length; i += 4) {                // x, y, how tall, how sunny
    const [x, y, tall, lit] = grassData.tufts.slice(i, i + 4)
    const key = [x, y].map(v => Math.floor(v * metres / .9)).join(), patch = patches.get(key) ?? { at: [], c: [], order: [] }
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
