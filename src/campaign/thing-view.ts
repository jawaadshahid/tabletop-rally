// Draws what the campaign's rules put on the road (rules.ts): rings and cushions, and the wave, the dominoes, the trolley and the rest. All of it
// is out of plain boxes, balls and discs, to find out what is fun before anything is modelled.
import { BLEND_NORMAL, Color, Entity, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Mark, Thing, ThingKind } from './rules.ts'
import { roughMower } from './rough-mower.ts'

type Shape = 'box' | 'sphere' | 'cylinder' | 'cone'
/** `size` and `at` are in units: along, up and across. */
type Part = { shape: Shape; colour: number; size: [number, number, number]; at?: [number, number, number]; turn?: [number, number, number]; opacity?: number; flat?: boolean }
const wheel = (x: number, y: number, z: number, r = 11): Part => ({ shape: 'cylinder', colour: 0x23272f, size: [r * 2, 6, r * 2], at: [x, y, z], turn: [90, 0, 0] })
const bar = (at: [number, number, number], size: [number, number, number], colour = 0xc3ccd6): Part => ({ shape: 'box', colour, size, at })
const models: Partial<Record<ThingKind, Part[]>> = {
  // Its face is a domino's: a line across, and pips.
  domino: [{ shape: 'box', colour: 0x14181f, size: [18, 128, 66], at: [0, 64, 0] }, { shape: 'box', colour: 0xfff8eb, size: [2, 3, 58], at: [10, 64, 0] },
    ...[[34, -16], [34, 16], [92, 0], [106, -18], [78, 18]].map(([y, z]): Part => ({ shape: 'sphere', colour: 0xfff8eb, size: [4, 13, 13], at: [9, y, z] }))],
  trolley: [wheel(-20, 11, -34), wheel(-20, 11, 34), wheel(-120, 11, -34), wheel(-120, 11, 34), bar([-70, 32, 0], [120, 5, 66], 0x8d96a8),
    ...[-34, -11, 12, 35].map(z => bar([-70, 72, z], [128, 4, 4])), ...[-8, -46, -84, -132].map(x => bar([x, 66, 0], [4, 70, 74])), ...[-37, 37].flatMap(z => [44, 64, 84, 101].map(y => bar([-70, y, z], [128, 4, 4]))),
    bar([-6, 101, 0], [5, 5, 78], 0xd3222c), bar([-150, 112, 0], [9, 9, 80], 0xd3222c), { shape: 'box', colour: 0xe0a326, size: [44, 52, 30], at: [-50, 62, -14] }, { shape: 'box', colour: 0x5fc3a4, size: [30, 64, 26], at: [-96, 68, 14] }],
  vacuum: [{ shape: 'cylinder', colour: 0x2a303b, size: [156, 34, 156], at: [-60, 22, 0] }, { shape: 'cylinder', colour: 0x4b5566, size: [110, 6, 110], at: [-60, 41, 0] }, { shape: 'sphere', colour: 0xff4b3a, size: [18, 14, 18], at: [-6, 42, 0], flat: true },
    { shape: 'box', colour: 0xff9809, size: [10, 14, 120], at: [2, 12, 0] }],
  bee: [{ shape: 'sphere', colour: 0xffc83d, size: [15, 11, 11], flat: true }, { shape: 'sphere', colour: 0x23272f, size: [6, 12, 12] }, { shape: 'sphere', colour: 0xffffff, size: [8, 3, 24], at: [0, 6, 0], opacity: .7, flat: true }],
  tin: [{ shape: 'cylinder', colour: 0xd3222c, size: [42, 50, 42], at: [0, 25, 0] }, { shape: 'cylinder', colour: 0xd9dfe6, size: [43, 5, 43], at: [0, 50, 0] }, { shape: 'cylinder', colour: 0xfff8eb, size: [43, 16, 43], at: [0, 25, 0] }],
  plate: [{ shape: 'cylinder', colour: 0xf3f0ea, size: [82, 5, 82], at: [0, 6, 0] }, { shape: 'cylinder', colour: 0x5f8fd6, size: [66, 6, 66], at: [0, 6.5, 0] }, { shape: 'cylinder', colour: 0xffffff, size: [58, 7, 58], at: [0, 6.5, 0] }],
  yarn: [{ shape: 'sphere', colour: 0xe0567a, size: [44, 44, 44], at: [0, 22, 0] }, { shape: 'cylinder', colour: 0xc23a60, size: [45.5, 5, 45.5], at: [0, 22, 0], turn: [24, 0, 18] }, { shape: 'cylinder', colour: 0xf08aa4, size: [45.5, 5, 45.5], at: [0, 22, 0], turn: [-50, 0, 30] }],
  ticket: [{ shape: 'box', colour: 0xffd34d, size: [40, 26, 3], at: [0, 34, 0], flat: true }, { shape: 'box', colour: 0xffffff, size: [24, 4, 4], at: [0, 38, 0], flat: true }, { shape: 'box', colour: 0xffffff, size: [16, 4, 4], at: [-4, 30, 0], flat: true }],
  water: [{ shape: 'sphere', colour: 0x49b4dc, size: [1, 1, 1], opacity: .78 }],
  foam: [{ shape: 'sphere', colour: 0xffffff, size: [1, 1, 1], opacity: .92, flat: true }],
  lava: [{ shape: 'box', colour: 0xff5a1f, size: [1, 1, 1], opacity: .86, flat: true }],
}
const tones: Record<Mark['tone'], [number, number]> = { warn: [0xffc83d, .5], hot: [0xff3a2a, .72], safe: [0xf6e7c8, 1], blue: [0x2f8bff, .9], orange: [0xff8a1f, .9] }

export function thingView(app: AppBase, metres: number) {
  const skins = new Map<string, StandardMaterial>()
  function skin(colour: number, opacity = 1, flat = false) {
    const name = colour + '/' + opacity + '/' + flat
    if (!skins.has(name)) {
      const material = new StandardMaterial(), c = new Color((colour >> 16 & 255) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255)
      Object.assign(material, { diffuse: c, gloss: .4, useSkybox: false })
      if (flat) Object.assign(material, { useLighting: false, diffuse: new Color(0, 0, 0), emissive: c })
      if (opacity < 1) Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false })
      material.update()
      skins.set(name, material)
    }
    return skins.get(name)!
  }
  const root = new Entity('Campaign things', app), pools = new Map<string, Entity[]>()
  app.root.addChild(root)
  function part(on: Entity, { shape, colour, size, at = [0, 0, 0], turn = [0, 0, 0], opacity, flat }: Part, shadows = false) {
    const node = new Entity(shape, app)
    // A shadow means drawing it again for the sun.
    node.addComponent('render', { type: shape, material: skin(colour, opacity, flat), castShadows: shadows, receiveShadows: false })
    node.setLocalScale(size[0] * metres, size[1] * metres, size[2] * metres)
    node.setLocalPosition(at[0] * metres, at[1] * metres, at[2] * metres)
    node.setLocalEulerAngles(...turn)
    on.addChild(node)
    return node
  }
  function build(kind: string) {
    const node = new Entity('Thing ' + kind, app), [what, tone] = kind.split(':')
    root.addChild(node)
    if (what === 'mark') {
      const [colour, opacity] = tones[tone as Mark['tone']]
      if (tone === 'safe') { part(node, { shape: 'cylinder', colour: 0xc9485b, size: [2, 9, 2], at: [0, 1, 0] }); part(node, { shape: 'cylinder', colour, size: [1.7, 10, 1.7], at: [0, 1.5, 0] }) }
      else part(node, { shape: 'cylinder', colour, size: [2, 1.5, 2], at: [0, 2, 0], opacity, flat: true })
      return node
    }
    const simple = models[what as ThingKind]!
    simple.forEach((each, i) => { const made = part(node, each, i === 0 && !each.opacity && !each.flat); if (simple.length === 1 && each.size[0] === 1) made.setLocalScale(1, 1, 1) })
    return node
  }
  /** The next one of its kind that is not in use. */
  const used = new Map<string, number>()
  function take(kind: string) {
    const pool = pools.get(kind) ?? pools.set(kind, []).get(kind)!, i = used.get(kind) ?? 0
    used.set(kind, i + 1)
    return pool[i] ??= build(kind)
  }
  let mower: ReturnType<typeof roughMower> | undefined, mowing = false
  const deg = 180 / Math.PI
  return (things: readonly Thing[], marks: readonly Mark[], seconds: number) => {
    used.clear()
    mowing = false
    for (const { kind, x, y, z, heading, tilt = 0, size } of things) {
      if (kind === 'mower') {
        mower ??= roughMower(app as Parameters<typeof roughMower>[0], metres)
        mower.place(x, y, Math.max(0, z), heading)
        mowing = true
        continue
      }
      if (!models[kind]) continue
      const node = take(kind)
      node.enabled = true
      node.setLocalPosition(x * metres, z * metres, y * metres)
      node.setLocalEulerAngles(0, -heading * deg, 0)
      if (tilt) node.rotateLocal(0, 0, -tilt * deg)
      if (kind === 'ticket') { node.setLocalEulerAngles(-38, -45 + 24 * Math.sin(seconds * 2.2), 0); node.translate(0, 5 * Math.sin(seconds * 3) * metres, 0) }
      if (size) node.setLocalScale(size[0] * metres, size[2] * metres, size[1] * metres)
    }
    for (const { x, y, z, radius, tone } of marks) {
      const node = take('mark:' + tone), beat = tone === 'warn' || tone === 'hot' ? 1 + .07 * Math.sin(seconds * 11) : 1
      node.enabled = true
      node.setLocalPosition(x * metres, z * metres, y * metres)
      node.setLocalScale(radius * beat, 1, radius * beat)
    }
    for (const [kind, pool] of pools) for (let i = used.get(kind) ?? 0; i < pool.length; i++) pool[i].enabled = false
    if (mower && !mowing) mower.place(0, 0, -5000, 0)
  }
}
