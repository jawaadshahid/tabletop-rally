// What the Garden looks like, made by art/garden/build_garden_art.py. Its soft light and the shadows of whatever stands still are baked,
// as in the Home Office; the sun is live, so what moves throws a true shadow into that. Plants and grass carry their light in the colour
// of each corner, which costs a phone next to nothing. It is all in patches, so that only those in the picture are drawn.
import {
  ADDRESS_CLAMP_TO_EDGE, Asset, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance,
  PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SHADOW_PCF3_32F, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { Application, RenderComponent } from 'playcanvas'
import grassData from '../assets/garden/garden-grass.json' with { type: 'json' }
import lightUrl from '../assets/garden/garden-lightmap.webp?url&no-inline'
import plantsUrl from '../assets/garden/garden-plants.glb?url'
import roomUrl from '../assets/garden/garden-room.glb?url'
import '../model-decoder.ts'
import shadeUrl from '../assets/garden/garden-shade.webp?url&no-inline'
import { deskCameraDistance } from '../track-camera.ts'
import { changeShader } from '../garage/room-light.ts'
import { roomLines } from '../games/room-look.ts'
import { garden } from './garden-course.ts'
import { gardenPond } from './garden-pond.ts'
import { gardenCycle } from './hazards.ts'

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

/** A light breeze: what grows sways, the more the higher it stands over its own ground (the fourth number of its colour, 1 at .25 m), and
 *  gusts run over the garden, so that no two plants move as one. */
const breeze = [
  { chunk: 'transformVS', from: 'vec4 getPosition() {', to: `
    uniform float windTime;
    vec4 getPosition() {` },
  { chunk: 'transformVS', from: 'dPositionW = posW.xyz;', to: `
      vec2 stands = posW.xz;
      float gust = .55 + .45 * sin(dot(stands, vec2(1.9, 1.3)) - windTime * .85) * sin(dot(stands, vec2(-.8, 1.7)) - windTime * .53 + 1.0);
      float flutter = sin(dot(stands, vec2(31.0, 23.0)) + windTime * 4.7) * .28 + sin(dot(stands, vec2(-17.0, 41.0)) - windTime * 6.1) * .16;
      float bends = vertex_color.a * (.0085 * gust * (1.0 + .5 * sin(dot(stands, vec2(5.0, 7.0)) - windTime * 2.1)) + .0045 * flutter * (.4 + gust));
      posW.xz += bends * vec2(-.80, .60);
      dPositionW = posW.xyz;` },
] as const

/** Puts it in the scene. `sun` is the light on whatever moves. `frame` is to be called for each frame with the middle of the picture
 *  and the place of the camera. */
export async function gardenLook(app: Application, sun: Entity, seeThrough: (solid: StandardMaterial) => StandardMaterial) {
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
  let pond: ReturnType<typeof gardenPond> | undefined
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
        changeShader(device, material, roomLines)
        if (material.name === 'water') pond = gardenPond(device, material, instance.aabb)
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
  changeShader(device, leafy, breeze)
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
  let shown = 0, flow = 0
  function frame(middle: Vec3, eye: Vec3, time: number) {
    inView.center.set(middle.x, middle.y - .3, middle.z)
    sunHere.light!.shadowBounds = inView
    // The garden's clock starts again every so often, or when a race does: water and wind just go on.
    const passed = (time - shown + gardenCycle) % gardenCycle
    flow = passed < 1 ? flow + passed : flow || time
    shown = time
    pond?.(eye, time, flow)
    leafy.setParameter('windTime', flow % 3600)
  }
  return { frame, fading }
}

/** The grass that stands up: each tuft a few blades, bent over and coming to a point, dark at the foot. In patches, so that only those in
 *  the picture are drawn. */
function tufts(app: Application, material: StandardMaterial) {
  let seed = 7
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  const greens = [[.24, .42, .075], [.17, .34, .055], [.32, .47, .11], [.12, .27, .045], [.40, .46, .16]], patches = new Map<string, { at: number[]; c: number[]; order: number[] }>()
  const patchOf = (x: number, y: number) => {
    const key = [x, y].map(v => Math.floor(v * metres / .9)).join(), patch = patches.get(key) ?? { at: [], c: [], order: [] }
    patches.set(key, patch)
    return patch
  }
  type Blade = { x: number; y: number; angle: number; far: number; long: number; over: number; wide: number; green: number[]; lit: number }
  function blade({ x, y, angle, far, long, over, wide, green, lit }: Blade) {
    const patch = patchOf(x, y), out = [Math.cos(angle), Math.sin(angle)], first = patch.at.length / 3
    const put = (along: number, up: number, side: number, light: number) => {
      patch.at.push((x + out[0] * (far + along) - out[1] * side) * metres, up * metres, (y + out[1] * (far + along) + out[0] * side) * metres)
      for (let k = 0; k < 3; k++) patch.c.push(255 * Math.min(1, green[k] * light * (skyLight[k] + sunLight[k] * lit * .8) / 2) ** (1 / 2.2))
      patch.c.push(255 * Math.min(1, up * metres / .25))
    }
    for (const [along, up, half, light] of [[0, 0, wide, .30], [.28, .55, wide * .9, .62]]) for (const side of [-1, 1]) put(over * along, long * up, side * half, light)
    put(over, long * .92, 0, 1.15)
    patch.order.push(...[0, 1, 2, 2, 1, 3, 2, 3, 4].map(k => first + k))
  }
  const { tufts: grown, fringe } = grassData
  for (let i = 0; i < grown.length; i += 4) {                          // x, y, how tall, how sunny
    const [x, y, tall, lit] = grown.slice(i, i + 4)
    for (let b = 0; b < 8; b++) {
      const long = tall * (.65 + .5 * random())
      blade({ x, y, lit, long, angle: random() * 6.283, far: random() * 5, over: (.3 + .8 * random()) * long * .7, wide: .75 + .5 * random(), green: greens[Math.floor(random() * greens.length)] })
    }
  }
  for (let i = 0; i < fringe.length; i += 5) {                         // the same and which way it leans: over the edge of the mown grass
    const [x, y, tall, lit, angle] = fringe.slice(i, i + 5)
    for (let b = 0; b < 2; b++) {
      const long = tall * (.7 + .5 * random())
      blade({ x: x + 3 * random() - 1.5, y: y + 3 * random() - 1.5, lit, long, angle: angle + random() - .5, far: 0, over: (.5 + .7 * random()) * long, wide: .55 + .35 * random(), green: greens[Math.floor(random() * greens.length)] })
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
