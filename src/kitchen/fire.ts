// The hob's fire: pictures of flames that stand round a pan and always face the camera, which never turns, and the red light they
// throw on the glass. One picture of four flames is drawn here when the track loads; nothing is simulated.
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_ADDITIVEALPHA, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8,
  StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'

type Burner = { x: number; y: number; z: number; pan: number; reach: number }
const frames = 4, right = new Vec3(Math.SQRT1_2, 0, -Math.SQRT1_2)
/** Mostly up, and a little up the screen: seen from so high, a flame that stood quite straight would look like a dot. */
const rise = new Vec3(-Math.SQRT1_2 * Math.sin(cameraPitch) * .45, .85 + Math.cos(cameraPitch) * .45, -Math.SQRT1_2 * Math.sin(cameraPitch) * .45)
const clamp = (v: number) => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

function painted(app: AppBase, name: string, width: number, height: number, repeat: boolean, dot: (u: number, v: number) => [number, number, number, number]) {
  const pixels = new Uint8Array(width * height * 4)
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) pixels.set(dot((i + .5) / width, (j + .5) / height).map(c => Math.round(255 * clamp(c))), (j * width + i) * 4)
  return new Texture(app.graphicsDevice, { name, width, height, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
    addressU: repeat ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [pixels] })
}

/** Four flames side by side, each a moment after the last. Blue at the burner, then yellow with an orange edge. */
const flamePicture = (app: AppBase) => painted(app, 'Flames', 64 * frames, 128, true, (u, v) => {
  const k = Math.floor(u * frames), across = u * frames - k - .5, up = v, turn = k * Math.PI / 2
  const lean = .11 * up * Math.sin(5.2 * up - turn) + .05 * up * Math.sin(11 * up - 2 * turn + 1)
  const tall = .93 - .07 * Math.cos(turn), h = up / tall
  const half = h >= 1 ? 0 : .33 * Math.sqrt(Math.min(1, h * 5 + .12)) * (1 - h) ** .72 * (1 + .16 * Math.sin(9 * h - turn))
  const inside = half ? 1 - Math.abs(across - lean) / half : 0
  const body = smooth(0, .42, inside), core = smooth(.28, .95, inside) * (1 - smooth(.45, .85, h)), blue = 1 - smooth(.02, .20, h)
  return [(1 - .80 * blue), (.24 + .52 * core) * (1 - .25 * blue), .015 + .13 * core + .80 * blue, body * (1 - .35 * blue) * (1 - .25 * smooth(.6, 1, h))]
})
/** Red light on the glass: even as far as the fire will reach, then quickly gone. The edge of the picture is 1.5 times as far. */
const glowPicture = (app: AppBase) => painted(app, 'Glow', 128, 128, false, (u, v) => {
  const r = Math.hypot(u - .5, v - .5) * 3
  return [1, 1, 1, (.30 + .70 * smooth(.45, .96, r) ** 2) * (1 - smooth(.94, 1.04, r)) + .22 * (1 - smooth(.94, 1.5, r)) * smooth(.94, 1.04, r)]
})

/** A soft streak, for moving air: nothing at its edges, and longest behind. */
const streakPicture = (app: AppBase) => painted(app, 'Streak', 32, 128, false, (u, v) => [1, 1, 1, smooth(1, 0, Math.abs(u - .5) * 2) * smooth(0, .22, v) * smooth(1, .3, v)])
const softPicture = (app: AppBase) => painted(app, 'Soft', 64, 64, false, (u, v) => [1, 1, 1, smooth(1, 0, Math.hypot(u - .5, v - .5) * 2)])
/** Something flat, lying where it is put, that has no hard edge: streaks of air, and a lamp's glow. Give it its own `opacity`. */
export function soft(app: AppBase, kind: 'streak' | 'glow', colour: string, metres: number) {
  const material = lit(kind === 'streak' ? streakPicture(app) : softPicture(app), new Color().fromString(colour), kind === 'streak' ? BLEND_NORMAL : BLEND_ADDITIVEALPHA)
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

function lit(texture: Texture, colour: Color, blend: number) {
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

/** `edge`: how far towards the player there is anything for the fire to stand on. */
export function hobFire(app: AppBase, burners: readonly Burner[], metres: number, edge: number) {
  const flames = flamePicture(app), glow = glowPicture(app)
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
  const all = burners.map((b, i) => {
    const hot = lit(flames, new Color(1, 1, 1), BLEND_NORMAL), red = lit(glow, new Color(.80, .16, .02), BLEND_ADDITIVEALPHA)
    const at: number[] = [], uvs: number[] = [], room = b.reach - b.pan
    const count = Math.round(b.reach / 4.2)
    // From the far side to the near one, so that a flame in front is drawn over one behind.
    const places = Array.from({ length: count }, (_, k) => ({ a: k * 2 * Math.PI / count, r: b.pan + room * (.22 + .42 * (k * 7 % 3) / 2), k })).filter(({ a, r }) => b.y + r * Math.sin(a) < edge - 6)
      .sort((p, q) => Math.cos(p.a - Math.PI / 4) * p.r - Math.cos(q.a - Math.PI / 4) * q.r)
    for (const { a, r, k } of places) {
      const x = r * Math.cos(a) * metres, y = r * Math.sin(a) * metres, wide = (19 + 5 * (k * 5 % 3)) * metres, high = (54 + 13 * (k * 3 % 4)) * metres, u = (k * 3 % frames) / frames
      for (const [side, up] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        at.push(x + right.x * wide * side + rise.x * high * up, rise.y * high * up, y + right.z * wide * side + rise.z * high * up)
        uvs.push(u + (side < 0 ? .004 : 1 / frames - .004), up)
      }
    }
    const fire = shown('Flames ' + i, at, uvs, hot, b, 2), size = 1.5 * b.reach * metres, near = Math.min(size, (edge - b.y) * metres), cut = (near + size) / (2 * size)
    const ring = shown('Burner glow ' + i, [-size, 0, -size, size, 0, -size, size, 0, near, -size, 0, near], [0, 0, 1, 0, 1, cut, 0, cut], red, b, 1.6)
    let was = -1, dim = -1
    return (warm: number, flame: number, clicking: boolean, time: number) => {
      const bright = warm * (clicking ? time * 9 % 1 < .4 ? .3 : .8 : 1) + .25 * flame * Math.sin(time * 23 + i) * .3
      ring.enabled = warm > 0
      fire.enabled = flame > 0
      if (ring.enabled && Math.abs(bright - dim) > .01) {
        red.opacity = dim = Math.max(.01, bright)
        red.update()
      }
      if (!fire.enabled) return
      const step = Math.floor(time * 13 + i) % frames
      if (step !== was) {
        was = step
        hot.emissiveMapOffset.set(step / frames, 0)
        hot.opacityMapOffset.set(step / frames, 0)
        hot.update()
      }
      fire.setLocalScale(.8 + .2 * flame, flame * (1 + .10 * Math.sin(time * 17 + 2 * i)), .8 + .2 * flame)
    }
  })
  return (i: number, warm: number, flame: number, clicking: boolean, time: number) => all[i](warm, flame, clicking, time)
}
