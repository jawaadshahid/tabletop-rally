// What the Beach looks like, made by art/beach/build_beach_art.py. Its soft light and the shadows of whatever stands still are baked,
// as in the Garden; the sun is live, so what moves throws a true shadow into that. The marram grass and the seaweed carry their light
// in the colour of each corner. It is all in patches, so that only those in the picture are drawn.
import {
  ADDRESS_CLAMP_TO_EDGE, BLEND_NORMAL, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, MeshInstance,
  PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SHADOW_PCF3_32F, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { Application, RenderComponent } from 'playcanvas'
import churnUrl from '../assets/beach/beach-churn.webp?url&no-inline'
import lightUrl from '../assets/beach/beach-lightmap.webp?url&no-inline'
import plantsUrl from '../assets/beach/beach-plants.glb?url'
import rippleUrl from '../assets/beach/beach-ripple.webp?url&no-inline'
import roomUrl from '../assets/beach/beach-room.glb?url'
import '../model-decoder.ts'
import shadeUrl from '../assets/beach/beach-shade.webp?url&no-inline'
import zonesUrl from '../assets/beach/beach-zones.webp?url&no-inline'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance } from '../track-camera.ts'
import { changeShader } from '../garage/room-light.ts'
import { roomLines } from '../games/room-look.ts'
import { beach } from './beach-course.ts'
import { beachSand } from './beach-sand.ts'
import { beachSea } from './beach-sea.ts'
import { presses, pressing } from './beach-press.ts'
import { beachCycle, gustAt } from './hazards.ts'

const metres = 1 / beach.track.unitsPerMetre

/** The sun of a summer's afternoon: as SUN and SUN_COLOUR in build_beach_art.py, whose bounced light is baked. */
export const sunPower = 2.6, sunColour = new Color(1, .945, .86)

type Kit = { instantiateRenderEntity(): Entity }
/** A picture whose numbers must reach the GPU untouched. */
const plainPicture = async (url: string) => createImageBitmap(await download(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })

/** These lie flat: nothing that moves is ever in their shadow. */
const flat = new Set(['sand', 'wetsand', 'sea', 'pool', 'drawn', 'chalk', 'terry'])

/** The wind off the sea: what grows bends before it, the more the higher it stands over its own ground (the fourth number of its
 *  colour, 1 at .25 m). Gusts run over the beach, and when the wind gets up everything leans further. */
const breeze = [
  { chunk: 'transformVS', from: 'vec4 getPosition() {', to: `
    uniform float windTime;
    uniform float windGust;
    uniform int pressedCount;
    uniform vec4 pressedAt[${presses}];
    uniform vec4 pressedWay[${presses}];
    vec4 getPosition() {` },
  { chunk: 'transformVS', from: 'dPositionW = posW.xyz;', to: `
      vec2 stands = posW.xz;
      float gust = .55 + .45 * sin(dot(stands, vec2(1.9, 1.3)) - windTime * 1.05) * sin(dot(stands, vec2(-.8, 1.7)) - windTime * .63 + 1.0);
      float flutter = sin(dot(stands, vec2(31.0, 23.0)) + windTime * 5.3) * .28 + sin(dot(stands, vec2(-17.0, 41.0)) - windTime * 6.9) * .16;
      float bends = vertex_color.a * ((.011 + .03 * windGust) * gust * (1.0 + .5 * sin(dot(stands, vec2(5.0, 7.0)) - windTime * 2.4)) + (.005 + .008 * windGust) * flutter * (.4 + gust));
      posW.xz += bends * vec2(-.35, -.94);
      // Under a car, and where one has just been: down flat, out to the sides and along with it. Places that overlap share it out.
      vec2 aside = vec2(0.0);
      float down = 0.0, most = 0.0, sum = 0.0;
      for (int i = 0; i < pressedCount; i++) {
        vec4 at = pressedAt[i];
        vec2 off = posW.xz - at.xy;
        float far = length(off), high = posW.y - at.z;
        if (far > .1 || high < -.03 || high > .3) continue;
        float hard = at.w * (1.0 - smoothstep(.015, .1, far)), tall = max(high, 0.0);
        aside += hard * (off / max(far, .03) * (.022 + .5 * tall) + pressedWay[i].xy * (.018 + .7 * tall));
        down += hard * tall;
        most = max(most, hard);
        sum += hard;
      }
      if (sum > 0.0) {
        posW.xz += aside / sum * most;
        posW.y -= down / sum * most * .9;
      }
      dPositionW = posW.xyz;` },
] as const

/** Puts it in the scene. `sun` is the light on whatever moves. `frame` is to be called for each frame with the middle of the picture,
 *  the place of the camera and the beach's clock. */
export async function beachLook(app: Application, sun: Entity) {
  const device = app.graphicsDevice
  const [room, plants, lightPicture, shadePicture, zones, churn, ripple] = await Promise.all([loadModel<Kit>(app, 'Beach', roomUrl), loadModel<Kit>(app, 'Beach plants', plantsUrl),
    plainPicture(lightUrl), plainPicture(shadeUrl), plainPicture(zonesUrl), plainPicture(churnUrl), plainPicture(rippleUrl)])
  const pictureOf = (name: string, picture: ImageBitmap, format: number) => {
    const texture = new Texture(device, { name, width: picture.width, height: picture.height, format, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(picture)
    return texture
  }
  const lightmap = pictureOf('Beach light', lightPicture, PIXELFORMAT_RGBA8), shadows = pictureOf('Beach shadows', shadePicture, PIXELFORMAT_R8)

  // The sun shines twice. On what moves, past everything; and here, past only what moves, since the rest is baked.
  const shade = new Layer({ name: 'Shadows only' }), inView = new BoundingBox(new Vec3(), new Vec3(1, .4, 1))
  app.scene.layers.push(shade)
  sun.light!.layers = [...sun.light!.layers, shade.id]
  const sunHere = new Entity('Sun on the beach', app)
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

  const still = room.instantiateRenderEntity(), seen = new Set<StandardMaterial>()
  let open: StandardMaterial | undefined, pools: StandardMaterial | undefined
  app.root.addChild(still)
  for (const render of still.findComponents('render') as RenderComponent[]) {
    for (const instance of render.meshInstances) {
      const material = instance.material as StandardMaterial
      instance.castShadows = false
      instance.mask = MASK_AFFECT_LIGHTMAPPED
      if (seen.has(material)) continue
      seen.add(material)
      material.lightMap = lightmap
      material.lightMapUv = 1
      material.vertexColorGamma = true
      material.useSkybox = false
      for (const map of [material.diffuseMap, material.normalMap]) if (map) map.anisotropy = 8
      changeShader(device, material, roomLines)
      if (material.name === 'sea') open = material
      if (material.name === 'jelly') {
        material.opacity = .42
        material.blendType = BLEND_NORMAL
        material.depthWrite = false
      }
      if (material.name === 'sand') beachSand(device, material, zones, churn, ripple)
      if (material.name === 'pool') pools = material
      material.setParameter('gamesShade', shadows)
      material.update()
    }
    shades(render)
  }
  const sea = beachSea(device, open, pools)

  // Already lit: the colour of each corner is what is seen, at half its brightness so that a white feather in the sun fits in.
  const leafy = new StandardMaterial()
  leafy.useLighting = leafy.useSkybox = false
  leafy.diffuse = Color.BLACK
  leafy.emissive = Color.WHITE
  leafy.emissiveIntensity = 2
  leafy.emissiveVertexColor = leafy.vertexColorGamma = true
  leafy.cull = CULLFACE_NONE
  changeShader(device, leafy, breeze)
  leafy.update()
  const grown = plants.instantiateRenderEntity(), boxes: BoundingBox[] = []
  app.root.addChild(grown)
  for (const render of grown.findComponents('render') as RenderComponent[]) {
    for (const instance of render.meshInstances) {
      instance.material = leafy
      instance.castShadows = false
      boxes.push(instance.aabb.clone())
    }
  }
  const press = pressing((x, y) => boxes.some(({ center: c, halfExtents: h }) => Math.abs(x - c.x) < h.x + .1 && Math.abs(y - c.z) < h.z + .1))
  let shown = 0, flow = 0
  function frame(middle: Vec3, eye: Vec3, time: number, cars: ({ x: number; y: number; z: number } | undefined)[] = []) {
    inView.center.set(middle.x, middle.y - .3, middle.z)
    sunHere.light!.shadowBounds = inView
    // The beach's clock starts again every so often, or when a race does: wind and ripples just go on.
    const passed = (time - shown + beachCycle) % beachCycle
    flow = passed < 1 ? flow + passed : flow || time
    shown = time
    sea(eye, time, flow)
    leafy.setParameter('windTime', flow % 3600)
    leafy.setParameter('windGust', gustAt(time).warn)
    leafy.setParameter('pressedCount', press.step(cars, passed < 1 ? passed : 0))
    leafy.setParameter('pressedAt[0]', press.where)
    leafy.setParameter('pressedWay[0]', press.ways)
  }
  return { frame, fading: [] as { instance: MeshInstance; solid: StandardMaterial; glass: StandardMaterial }[] }
}
