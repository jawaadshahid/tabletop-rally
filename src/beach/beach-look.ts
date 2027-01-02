// What the Beach looks like, made by art/beach/build_beach_art.py. Its soft light and the shadows of whatever stands still are baked,
// as in the Garden; the sun is live, so what moves throws a true shadow into that. The marram grass and the seaweed carry their light
// in the colour of each corner. It is all in patches, so that only those in the picture are drawn.
import {
  ADDRESS_CLAMP_TO_EDGE, BLEND_NORMAL, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Layer, MASK_AFFECT_LIGHTMAPPED, MeshInstance,
  PIXELFORMAT_R8, PIXELFORMAT_RGBA8, SEMANTIC_ATTR10, SEMANTIC_POSITION, SHADOW_PCF3_32F, StandardMaterial, TYPE_FLOAT32, TYPE_INT16, TYPE_UINT16,
  Texture, Vec3, VertexBuffer, VertexFormat,
} from 'playcanvas'
import type { Application, GraphicsDevice, RenderComponent } from 'playcanvas'
import churnUrl from '../assets/beach/beach-churn.webp?url&no-inline'
import lightUrl from '../assets/beach/beach-lightmap.webp?url&no-inline'
import plantsUrl from '../assets/beach/beach-plants.glb?url'
import phonePlantsUrl from '../assets/beach/beach-plants-phone.glb?url'
import rippleUrl from '../assets/beach/beach-ripple.webp?url&no-inline'
import picturesUrl from '../assets/beach/beach-pictures.glb?url&no-inline'
import phonePicturesUrl from '../assets/beach/beach-pictures-phone.glb?url&no-inline'
import roomUrl from '../assets/beach/beach-room.glb?url'
import '../model-decoder.ts'
import shadeUrl from '../assets/beach/beach-shade.webp?url&no-inline'
import phoneShadeUrl from '../assets/beach/beach-shade-phone.webp?url&no-inline'
import zonesUrl from '../assets/beach/beach-zones.webp?url&no-inline'
import { download } from '../download.ts'
import { loadModel } from '../load-model.ts'
import { deskCameraDistance } from '../track-camera.ts'
import { garageQuality, smallPictures } from '../garage/quality.ts'
import { changeShader } from '../garage/room-light.ts'
import { roomLines } from '../games/room-look.ts'
import { beach } from './beach-course.ts'
import { beachSand } from './beach-sand.ts'
import { beachSea } from './beach-sea.ts'
import { presses, pressing } from './beach-press.ts'
import { rooted, rootsReach } from './beach-roots.ts'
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
 *  colour, 1 at .25 m). Gusts run over the beach, and when the wind gets up everything leans further. What lies on the ground only stirs.
 *  A car bends each frond and blade about its own foot, which stays where it is (`plant_foot`, from beach-roots.ts), and the further from there
 *  the more: away from the car's line, along with it, and down. Each corner stays as far from its foot as it was, so nothing stretches. */
const breeze = [
  { chunk: 'transformVS', from: 'vec4 getPosition() {', to: `
    attribute vec4 plant_foot;
    uniform float windTime;
    uniform float windGust;
    uniform int pressedCount;
    uniform vec4 pressedAt[${presses}];
    uniform vec4 pressedWay[${presses}];
    vec4 getPosition() {` },
  { chunk: 'transformVS', from: 'dPositionW = posW.xyz;', to: `
      vec3 foot = posW.xyz + plant_foot.xyz * ${rootsReach.toFixed(2)}, grows = posW.xyz - foot;
      float reach = length(grows);
      vec2 stands = posW.xz;
      float gust = .55 + .45 * sin(dot(stands, vec2(1.9, 1.3)) - windTime * 1.05) * sin(dot(stands, vec2(-.8, 1.7)) - windTime * .63 + 1.0);
      float flutter = sin(dot(stands, vec2(31.0, 23.0)) + windTime * 5.3) * .28 + sin(dot(stands, vec2(-17.0, 41.0)) - windTime * 6.9) * .16;
      float bends = vertex_color.a * ((.011 + .03 * windGust) * gust * (1.0 + .5 * sin(dot(stands, vec2(5.0, 7.0)) - windTime * 2.4)) + (.005 + .008 * windGust) * flutter * (.4 + gust));
      // What lies flat sways a few degrees about its foot, each frond in its own time.
      float stirs = (1.0 - min(1.0, vertex_color.a * 8.0)) * min(reach, .1) * (.045 + .06 * windGust) * sin(windTime * 1.7 + dot(foot.xz, vec2(57.0, 83.0)));
      vec3 push = vec3(-grows.z, 0.0, grows.x) / max(reach, .001) * stirs;
      // Under a car, and where one has just been. Places that overlap share it out.
      vec2 felt = foot.xz + grows.xz * plant_foot.w;
      vec2 aside = vec2(0.0);
      float down = 0.0, most = 0.0, sum = 0.0;
      for (int i = 0; i < pressedCount; i++) {
        vec4 at = pressedAt[i];
        vec2 off = felt - at.xy, way = pressedWay[i].xy;
        float far = length(off), high = posW.y - at.z;
        if (far > .11 || high < -.03 || high > .3) continue;
        float near = 1.0 - smoothstep(.03, .11, far), hard = near * abs(at.w);
        // Out from the line the car drives along, or from its middle if it only stands there.
        vec2 out_ = off - way * dot(off, way);
        aside += near * at.w * (out_ / max(length(out_), .02) * .9 + way * .5);
        down += near * max(at.w, 0.0);
        most = max(most, hard);
        sum += hard;
      }
      if (sum > 0.0) {
        float much = min(reach * (.35 + .65 * min(1.0, reach / .07)), .07) * most / sum;
        push.xz += aside * much;
        push.y -= down / sum * most * .8 * max(grows.y, 0.0);
      }
      grows += push;
      posW.xyz = foot + grows * (reach / max(length(grows), .0001));
      posW.xz += bends * vec2(-.35, -.94);
      dPositionW = posW.xyz;` },
] as const

const bytesOf = (held: ArrayBuffer | ArrayBufferView) => ArrayBuffer.isView(held) ? new Uint8Array(held.buffer, held.byteOffset, held.byteLength) : new Uint8Array(held)
/** Gives the plants' corners a field more: where each one's foot is. */
function findFeet(device: GraphicsDevice, renders: RenderComponent[]) {
  const patches = renders.flatMap(render => render.meshInstances).map(({ mesh, node }) => ({ mesh: mesh!, node })), spot = new Vec3()
  const feet = rooted(patches.map(({ mesh, node }) => {
    const { numVertices: count, format } = mesh.vertexBuffer, { offset, stride, dataType } = (format.elements as Field[]).find(field => field.name === SEMANTIC_POSITION)!
    if (dataType !== TYPE_UINT16 && dataType !== TYPE_FLOAT32) throw new Error('The plants are packed in a way this does not read')
    const bytes = bytesOf(mesh.vertexBuffer.lock()), held = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), corners = new Float32Array(count * 3)
    const matrix = node.getWorldTransform(), number = dataType === TYPE_UINT16 ? (at: number) => held.getUint16(at, true) / 65535 : (at: number) => held.getFloat32(at, true), wide = dataType === TYPE_UINT16 ? 2 : 4
    for (let i = 0, at = offset; i < count; i++, at += stride) {
      matrix.transformPoint(spot.set(number(at), number(at + wide), number(at + 2 * wide)), spot)
      corners[i * 3] = spot.x
      corners[i * 3 + 1] = spot.y
      corners[i * 3 + 2] = spot.z
    }
    const triangles = new Uint32Array(mesh.primitive[0].count)
    mesh.getIndices(triangles)
    return { corners, triangles }
  }))
  for (const [k, { mesh }] of patches.entries()) {
    const old = mesh.vertexBuffer, count = old.numVertices, fields = old.format.elements as Field[], was = bytesOf(old.lock())
    const format = new VertexFormat(device, [...fields.map(({ name, numComponents, dataType, normalize }) => ({ semantic: name, components: numComponents, type: dataType, normalize })),
      { semantic: SEMANTIC_ATTR10, components: 4, type: TYPE_INT16, normalize: true }])
    const data = new Uint8Array(count * format.size), made = format.elements as Field[]
    const copy = (from: Uint8Array, offset: number, stride: number, to: Field) => {
      for (let i = 0; i < count; i++) for (let b = 0; b < to.size; b++) data[i * to.stride + to.offset + b] = from[i * stride + offset + b]
    }
    for (const [f, { offset, stride }] of fields.entries()) copy(was, offset, stride, made[f])
    copy(new Uint8Array(feet[k].buffer), 0, 8, made[fields.length])
    mesh.vertexBuffer = new VertexBuffer(device, format, count, { data: data.buffer })
    old.destroy()
  }
}
type Field = { name: string; offset: number; stride: number; size: number; dataType: number; numComponents: number; normalize: boolean }

/** Puts it in the scene. `sun` is the light on whatever moves. `frame` is to be called for each frame with the middle of the picture,
 *  the place of the camera and the beach's clock. */
export async function beachLook(app: Application, sun: Entity) {
  const device = app.graphicsDevice
  // Phones have smaller pictures and plants (On a phone, in art/beach/README.md).
  const phone = smallPictures(garageQuality()), pictureFile = loadModel(app, 'Beach pictures', phone ? phonePicturesUrl : picturesUrl)
  const [room, plants, lightPicture, shadePicture, zones, churn, ripple] = await Promise.all([loadModel<Kit>(app, 'Beach', roomUrl, pictureFile), loadModel<Kit>(app, 'Beach plants', phone ? phonePlantsUrl : plantsUrl),
    plainPicture(lightUrl), plainPicture(phone ? phoneShadeUrl : shadeUrl), plainPicture(zonesUrl), plainPicture(churnUrl), plainPicture(rippleUrl)])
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
    shadowResolution: phone ? 1024 : 2048, shadowDistance: deskCameraDistance * metres * 1.7, shadowBias: 0, normalOffsetBias: 0 })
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
      for (const map of [material.diffuseMap, material.normalMap]) if (map) map.anisotropy = phone ? 4 : 8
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
  leafy.setAttribute('plant_foot', SEMANTIC_ATTR10)
  changeShader(device, leafy, breeze)
  leafy.update()
  const grown = plants.instantiateRenderEntity(), boxes: BoundingBox[] = []
  app.root.addChild(grown)
  findFeet(device, grown.findComponents('render') as RenderComponent[])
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
