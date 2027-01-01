// The hob's gas: pictures of small blue flames that stand round a pan and always face the camera, which never turns, and a red glow on
// the hob as far as it burns. One picture of four flames is drawn here when the track loads; nothing is simulated.
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_ADDITIVEALPHA, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8,
  StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'
import type { burnerAt } from './hazards.ts'

type Burner = { x: number; y: number; z: number; pan: number; reach: number }
const frames = 4, right = new Vec3(Math.SQRT1_2, 0, -Math.SQRT1_2)
/** Mostly up, and a little up the screen: seen from so high, a flame that stood quite straight would look like a dot. */
const rise = new Vec3(-Math.SQRT1_2 * Math.sin(cameraPitch) * .45, .85 + Math.cos(cameraPitch) * .45, -Math.SQRT1_2 * Math.sin(cameraPitch) * .45)
const clamp = (v: number) => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

export function painted(app: AppBase, name: string, width: number, height: number, repeat: boolean, dot: (u: number, v: number) => [number, number, number, number]) {
  const pixels = new Uint8Array(width * height * 4)
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) pixels.set(dot((i + .5) / width, (j + .5) / height).map(c => Math.round(255 * clamp(c))), (j * width + i) * 4)
  return new Texture(app.graphicsDevice, { name, width, height, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
    addressU: repeat ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [pixels] })
}

/** Four blue flames side by side, each a moment after the last. */
const flamePicture = (app: AppBase) => painted(app, 'Flames', 64 * frames, 128, true, (u, v) => {
  const k = Math.floor(u * frames), across = u * frames - k - .5, up = v, turn = k * Math.PI / 2
  const lean = .11 * up * Math.sin(5.2 * up - turn) + .05 * up * Math.sin(11 * up - 2 * turn + 1)
  const tall = .93 - .07 * Math.cos(turn), h = up / tall
  const half = h >= 1 ? 0 : .33 * Math.sqrt(Math.min(1, h * 5 + .12)) * (1 - h) ** .72 * (1 + .16 * Math.sin(9 * h - turn))
  const inside = half ? 1 - Math.abs(across - lean) / half : 0
  const body = smooth(0, .42, inside), core = smooth(.28, .95, inside) * (1 - smooth(.45, .85, h))
  return [.05 + .30 * core, .26 + .50 * core, 1, body * (.95 - .5 * smooth(.35, 1, h))]
})
/** The glow on the hob: brightest by the pan, and fading away to nothing just past the steel rim that shows how far it burns. */
const glowPicture = (app: AppBase) => painted(app, 'Glow', 128, 128, false, (u, v) => {
  const r = Math.hypot(u - .5, v - .5) * 3
  const a = 1 - smooth(.30, 1.12, r)
  return [1, 1, 1, .92 * a * (.35 + .65 * a)]
})

/** A wisp of steam that is being drawn out: a soft plume, wide at its foot, with a few broad folds that curl in it, and nothing at its edges. */
const wispPicture = (app: AppBase) => painted(app, 'Wisp', 96, 192, false, (u, v) => {
  const x = (u - .5) * 2 / (1 - .45 * v), thread = (at: number, bend: number, turn: number, wide: number) => Math.exp(-(((x - at * (1 - .5 * v) - bend * Math.sin(5.5 * v + turn) - .04 * Math.sin(12 * v + 2 * turn)) / (wide * (1.15 - .6 * v))) ** 2))
  const threads = .55 * thread(-.2, .22, .4, .34) + .6 * thread(.26, .2, 2.3, .28), haze = .35 * (1 - smooth(0, .95, Math.abs(x)))
  const broken = .72 + .28 * Math.sin(9 * v + 4 * x) * Math.sin(13 * v - 5 * x + 1)
  return [1, 1, 1, (threads * broken + haze) * (1 - smooth(.4, 1, Math.abs(x))) * smooth(0, .4, v) * (1 - smooth(.45, 1, v))]
})
const softPicture = (app: AppBase) => painted(app, 'Soft', 64, 64, false, (u, v) => [1, 1, 1, smooth(1, 0, Math.hypot(u - .5, v - .5) * 2)])
/** Something flat, lying where it is put, that has no hard edge: wisps of steam, and a lamp's glow. Give it its own `opacity`. */
export function soft(app: AppBase, kind: 'wisp' | 'glow' | 'puff', colour: string, metres: number) {
  const material = lit(kind === 'wisp' ? wispPicture(app) : softPicture(app), new Color().fromString(colour), kind === 'glow' ? BLEND_ADDITIVEALPHA : BLEND_NORMAL)
  material.update()
  return { material, make(name: string, halfX: number, halfY: number) {
    const mesh = new Mesh(app.graphicsDevice), x = halfX * metres, y = halfY * metres, node = new Entity(name, app)
    mesh.setPositions([-x, 0, -y, x, 0, -y, x, 0, y, -x, 0, y])
    mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
    mesh.setIndices([0, 1, 2, 0, 2, 3])
    mesh.update()
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    app.root.addChild(node)
    return node
  } }
}

export function lit(texture: Texture, colour: Color, blend: number) {
  const material = new StandardMaterial()
  material.diffuse = new Color(0, 0, 0)
  material.emissive = colour
  material.emissiveMap = material.opacityMap = texture
  material.opacityMapChannel = 'a'
  material.useLighting = material.useSkybox = false
  material.blendType = blend
  material.depthWrite = false
  material.cull = CULLFACE_NONE
  return material
}

/** `edge`: how far towards the player there is anything for the flames to stand on. */
export function hobFire(app: AppBase, burners: readonly Burner[], metres: number, edge: number) {
  const gas = flamePicture(app), glow = glowPicture(app)
  const shown = (name: string, positions: number[], uvs: number[], material: StandardMaterial, b: Burner, up: number) => {
    const mesh = new Mesh(app.graphicsDevice), n = positions.length / 12
    mesh.setPositions(positions)
    mesh.setUvs(0, uvs)
    mesh.setIndices(Array.from({ length: n }, (_, i) => [0, 1, 2, 0, 2, 3].map(k => i * 4 + k)).flat())
    mesh.update()
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    node.setPosition(b.x * metres, (b.z + up) * metres, b.y * metres)
    app.root.addChild(node)
    return node
  }
  const { material: sparkle, make: spark } = soft(app, 'glow', '#cfe4ff', metres)
  /** Flames standing round a pan, from the far side to the near one, so that one in front is drawn over one behind. */
  function round(name: string, b: Burner, material: StandardMaterial, count: number, size: (k: number) => { r: number; wide: number; high: number }) {
    const at: number[] = [], uvs: number[] = []
    const places = Array.from({ length: count }, (_, k) => ({ a: k * 2 * Math.PI / count, k, ...size(k) })).filter(({ a, r }) => b.y + r * Math.sin(a) < edge - 6)
      .sort((p, q) => Math.cos(p.a - Math.PI / 4) * p.r - Math.cos(q.a - Math.PI / 4) * q.r)
    for (const { a, r, k, wide, high } of places) {
      const x = r * Math.cos(a), y = r * Math.sin(a), u = (k * 3 % frames) / frames
      for (const [side, up] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        at.push(...[x + right.x * wide * side + rise.x * high * up, rise.y * high * up, y + right.z * wide * side + rise.z * high * up].map(v => v * metres))
        uvs.push(u + (side < 0 ? .004 : 1 / frames - .004), up)
      }
    }
    return shown(name, at, uvs, material, b, 2)
  }
  const all = burners.map((b, i) => {
    const blue = lit(gas, new Color(1, 1, 1), BLEND_NORMAL), light = lit(glow, new Color(.80, .13, .02), BLEND_ADDITIVEALPHA)
    const flames = round('Gas ' + i, b, blue, Math.round(b.pan * .52), k => ({ r: b.pan + 6, wide: 9, high: 24 + 4 * (k % 2) }))
    const size = 1.5 * b.reach * metres, near = Math.min(size, (edge - b.y) * metres), cut = (near + size) / (2 * size)
    const ring = shown('Red glow ' + i, [-size, 0, -size, size, 0, -size, size, 0, near, -size, 0, near], [0, 0, 1, 0, 1, cut, 0, cut], light, b, 1.6)
    const sparks = [.35, 1.25].map(a => {
      const node = spark('Spark ' + i, 26, 26)
      node.setPosition((b.x + (b.pan + 14) * Math.cos(a)) * metres, (b.z + 16) * metres, (b.y + (b.pan + 14) * Math.sin(a)) * metres)
      return node
    })
    let was = -1, dim = -1
    // Never quite at the start of the picture: one that is not moved along is drawn by a shader of its own, which would be built at the first flame.
    const turn = (step: number) => {
      blue.emissiveMapOffset.set(step / frames + 1e-6, 0)
      blue.opacityMapOffset.set(step / frames + 1e-6, 0)
      blue.update()
    }
    turn(0)
    return ({ glow: warm, flame, spark: clicking, gas: burning }: ReturnType<typeof burnerAt>, time: number) => {
      for (const [k, node] of sparks.entries()) node.enabled = clicking && (time * 6 + k * .5) % 1 < .3
      // Dim while it warns, bright when it burns. It never flashes: that would be hard on the eyes.
      const bright = warm * (clicking ? .12 : .30 + flame * (.70 + .04 * Math.sin(time * 9 + i)))
      ring.enabled = warm > 0
      if (ring.enabled && Math.abs(bright - dim) > .01) {
        light.opacity = dim = Math.max(.01, bright)
        light.update()
      }
      flames.enabled = burning > 0
      if (!flames.enabled) return
      const step = Math.floor(time * 13 + i) % frames
      if (step !== was) {
        was = step
        turn(step)
      }
      // Low at first, and turned up when it burns.
      flames.setLocalScale(1, burning * (.75 + .55 * flame) * (1 + .06 * Math.sin(time * 31 + i)), 1)
    }
  })
  sparkle.opacity = 1
  return (i: number, now: ReturnType<typeof burnerAt>, time: number) => all[i](now, time)
}
