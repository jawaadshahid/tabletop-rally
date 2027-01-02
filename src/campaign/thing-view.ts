// Draws what the campaign's rules put on the road (rules.ts): rings and cushions, and the trolley, the puck's goals and the rest. All of it
// is out of plain boxes, balls and discs, to find out what is fun before anything is modelled.
import { ADDRESS_CLAMP_TO_EDGE, BLEND_NORMAL, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, MASK_AFFECT_LIGHTMAPPED, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, StandardMaterial, Texture, TorusGeometry, CylinderGeometry, Vec3 } from 'playcanvas'
import type { AppBase, CameraComponent } from 'playcanvas'
import { markBeat } from './rules.ts'
import type { Mark, Thing, ThingKind } from './rules.ts'
import { finishInGarden } from './finish-view.ts'
import { lostNine } from './lost-nine.ts'
import { roadView, timbers } from './road-view.ts'
import { realMower } from './real-mower.ts'
import { roomShade, sunPast } from './soft-shade.ts'
import { puddle } from '../bathroom/puddle.ts'

type Shape = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'hoop' | 'disc'
/** `size` and `at` are in units: along, up and across. */
type Part = { shape: Shape; colour: number; size: [number, number, number]; at?: [number, number, number]; turn?: [number, number, number]; opacity?: number; flat?: boolean }
const wheel = (x: number, y: number, z: number, r = 11): Part => ({ shape: 'cylinder', colour: 0x23272f, size: [r * 2, 6, r * 2], at: [x, y, z], turn: [90, 0, 0] })
const bar = (at: [number, number, number], size: [number, number, number], colour = 0xc3ccd6): Part => ({ shape: 'box', colour, size, at })
const remoteParts = (light: number): Part[] => [bar([0, 4.5, 0], [92, 9, 30], 0x2c313b), bar([0, 9.4, 0], [84, 1.4, 25], 0x3d4451), { shape: 'cylinder', colour: 0xff4b3a, size: [9, 3, 9], at: [34, 10.5, -6], flat: true }, { shape: 'sphere', colour: light, size: [5, 5, 5], at: [44, 8, 6], flat: true },
  { shape: 'cylinder', colour: 0xd9dfe6, size: [19, 2.6, 19], at: [12, 10.4, 0] }, { shape: 'cylinder', colour: 0x2c313b, size: [9, 3.2, 9], at: [12, 10.6, 0] },
  ...[-8, -19, -30].flatMap(x => [-7.5, 0, 7.5].map((z): Part => ({ shape: 'box', colour: 0xd9dfe6, size: [7, 2.4, 5], at: [x, 10.4, z] })))]
const models: Partial<Record<ThingKind, Part[]>> = {
  trolley: [wheel(-20, 11, -34), wheel(-20, 11, 34), wheel(-120, 11, -34), wheel(-120, 11, 34), bar([-70, 32, 0], [120, 5, 66], 0x8d96a8),
    ...[-34, -11, 12, 35].map(z => bar([-70, 72, z], [128, 4, 4])), ...[-8, -46, -84, -132].map(x => bar([x, 66, 0], [4, 70, 74])), ...[-37, 37].flatMap(z => [44, 64, 84, 101].map(y => bar([-70, y, z], [128, 4, 4]))),
    bar([-6, 101, 0], [5, 5, 78], 0xd3222c), bar([-150, 112, 0], [9, 9, 80], 0xd3222c), { shape: 'box', colour: 0xe0a326, size: [44, 52, 30], at: [-50, 62, -14] }, { shape: 'box', colour: 0x5fc3a4, size: [30, 64, 26], at: [-96, 68, 14] }],
  // A honey bee: a striped tail, a furry chest, a dark head and two pairs of wings.
  bee: [{ shape: 'sphere', colour: 0xe2a21c, size: [13, 8.5, 8.5], at: [-5, 0, 0] }, ...[-9, -5.4, -1.8].map((x, i): Part => ({ shape: 'cylinder', colour: 0x241a10, size: [[6.6, 8.6, 8.4][i], 1.7, [6.6, 8.6, 8.4][i]], at: [x, 0, 0], turn: [0, 0, 90] })),
    { shape: 'sphere', colour: 0xb98428, size: [8, 7.6, 7.6], at: [4, .6, 0] }, { shape: 'sphere', colour: 0x1c1610, size: [5, 5.4, 6], at: [9, 0, 0] },
    ...[-1, 1].flatMap((z): Part[] => [{ shape: 'sphere', colour: 0xe9f1f6, size: [7, .7, 14], at: [1, 4.6, z * 8], turn: [0, z * 22, 0], opacity: .5, flat: true }, { shape: 'sphere', colour: 0xe9f1f6, size: [5, .6, 9], at: [-3, 4.2, z * 6], turn: [0, z * -24, 0], opacity: .45, flat: true }])],
  rope: [{ shape: 'box', colour: 0xf0dfb4, size: [1, 1, 1] }],
  pointer: [{ shape: 'box', colour: 0xffc83d, size: [30, 5, 11], at: [-9, 0, 0], flat: true }, ...[-1, 1].map((z): Part => ({ shape: 'box', colour: 0xffc83d, size: [30, 5, 11], at: [6, 0, z * 9], turn: [0, z * 45, 0], flat: true }))],
  // A clod of turf thrown up by the mower: a lump of dark earth with a cap of grass and a stone or two in it.
  clod: [{ shape: 'sphere', colour: 0x5b3d24, size: [48, 34, 42], at: [0, 17, 0] }, { shape: 'sphere', colour: 0x4a3019, size: [30, 26, 30], at: [-14, 12, 10], turn: [0, 30, 0] }, { shape: 'sphere', colour: 0x6a4729, size: [26, 22, 28], at: [15, 11, -9] },
    { shape: 'sphere', colour: 0x3f7a24, size: [46, 14, 40], at: [0, 31, 0] }, { shape: 'sphere', colour: 0x4b8a2b, size: [30, 10, 26], at: [5, 36, -3] },
    ...[[-12, 8], [9, -10], [14, 9], [-4, -12]].map(([x, z], i): Part => ({ shape: 'cone', colour: 0x46842a, size: [4, 14, 4], at: [x, 42, z], turn: [z, 0, -x * 1.2 + i] })), { shape: 'sphere', colour: 0x9a968c, size: [12, 9, 11], at: [20, 18, 12] }],
  tin: [{ shape: 'cylinder', colour: 0xd3222c, size: [42, 50, 42], at: [0, 25, 0] }, { shape: 'cylinder', colour: 0xd9dfe6, size: [43, 5, 43], at: [0, 50, 0] }, { shape: 'cylinder', colour: 0xfff8eb, size: [43, 16, 43], at: [0, 25, 0] }],
  // The baby's toys: a painted wooden block with a raised face on every side, a rubber duck, a rattle, and what it really wants.
  block: [{ shape: 'box', colour: 0xe8635a, size: [30, 30, 30], at: [0, 15, 0] }, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]): Part => ({ shape: 'box', colour: 0xfff3d6, size: [x ? 1.4 : 23, 23, z ? 1.4 : 23], at: [x * 15, 15, z * 15] })), { shape: 'box', colour: 0xfff3d6, size: [23, 1.4, 23], at: [0, 30, 0] },
    { shape: 'cylinder', colour: 0x5d95d3, size: [14, 1.6, 14], at: [0, 31, 0] }, ...[1, -1].map((x): Part => ({ shape: 'cylinder', colour: 0x5fb37c, size: [14, 1.6, 14], at: [x * 16, 15, 0], turn: [0, 0, 90] })), ...[1, -1].map((z): Part => ({ shape: 'cylinder', colour: 0xf3c046, size: [14, 1.6, 14], at: [0, 15, z * 16], turn: [90, 0, 0] }))],
  duck: [{ shape: 'sphere', colour: 0xffcf33, size: [42, 27, 32], at: [0, 14, 0] }, { shape: 'sphere', colour: 0xffcf33, size: [24, 24, 24], at: [12, 34, 0] }, { shape: 'cone', colour: 0xffcf33, size: [15, 18, 18], at: [-20, 21, 0], turn: [0, 0, 50] }, { shape: 'sphere', colour: 0xf07d23, size: [15, 5, 12], at: [25, 32, 0] },
    ...[1, -1].flatMap((z): Part[] => [{ shape: 'sphere', colour: 0x1b1f27, size: [4, 5, 4], at: [20, 38, z * 7.5] }, { shape: 'sphere', colour: 0xf5bd1f, size: [24, 14, 7], at: [-4, 17, z * 14] }])],
  rattle: [{ shape: 'cylinder', colour: 0xf4efe4, size: [7, 40, 7], at: [-14, 16, 0], turn: [0, 0, 90] }, { shape: 'sphere', colour: 0xe0567a, size: [30, 30, 30], at: [16, 16, 0] }, { shape: 'cylinder', colour: 0xf4efe4, size: [31, 5, 31], at: [16, 16, 0] }, { shape: 'torus', colour: 0x5fc3a4, size: [22, 24, 22], at: [-42, 16, 0], turn: [90, 0, 0] }],
  dummy: [{ shape: 'sphere', colour: 0x2f8be6, size: [9, 28, 40], at: [0, 14, 0] }, { shape: 'sphere', colour: 0xf4c89a, size: [20, 13, 13], at: [-10, 14, 0] }, { shape: 'sphere', colour: 0xffffff, size: [11, 14, 14], at: [4, 14, 0] }, { shape: 'torus', colour: 0xffffff, size: [24, 26, 24], at: [12, 6, 0], turn: [0, 0, 76] }],
  boat: [{ shape: 'sphere', colour: 0xe8635a, size: [54, 24, 28], at: [0, 11, 0] }, { shape: 'box', colour: 0xf4efe4, size: [42, 4, 22], at: [0, 19, 0] }, { shape: 'box', colour: 0x5d95d3, size: [18, 14, 16], at: [-5, 27, 0] }, { shape: 'cylinder', colour: 0xf3c046, size: [9, 16, 9], at: [-7, 40, 0] }],
  teddy: [{ shape: 'sphere', colour: 0xb07a45, size: [30, 24, 34], at: [-10, 12, 0] }, { shape: 'sphere', colour: 0xb07a45, size: [27, 25, 29], at: [14, 17, 0] }, { shape: 'sphere', colour: 0xe6c497, size: [13, 11, 13], at: [22, 25, 0] }, { shape: 'sphere', colour: 0x2b1c12, size: [5, 4, 6], at: [25, 31, 0] },
    ...[1, -1].flatMap((z): Part[] => [{ shape: 'sphere', colour: 0xb07a45, size: [11, 11, 11], at: [3, 24, z * 14] }, { shape: 'sphere', colour: 0x1b1f27, size: [4, 4, 4], at: [16, 29, z * 7] }, { shape: 'sphere', colour: 0xa06c3a, size: [13, 12, 20], at: [-3, 12, z * 20] }, { shape: 'sphere', colour: 0xa06c3a, size: [20, 13, 13], at: [-28, 10, z * 11] }])],
  stacker: [{ shape: 'cylinder', colour: 0xf4efe4, size: [44, 5, 44], at: [0, 3, 0] }, ...[[42, 0x5d95d3], [35, 0x5fb37c], [28, 0xf3c046], [21, 0xe8635a]].map(([wide, colour], i): Part => ({ shape: 'sphere', colour, size: [wide, 12, wide], at: [0, 10 + i * 9, 0] })), { shape: 'sphere', colour: 0xf4efe4, size: [11, 11, 11], at: [0, 46, 0] }],
  // Balls out of the pit, in its own colours.
  ...Object.fromEntries([0xe8635a, 0xf3c046, 0x5fb37c, 0x5d95d3].map((colour, i) => ['ball' + i, [{ shape: 'sphere', colour, size: [34, 34, 34] }]])),
  ticket: [{ shape: 'box', colour: 0xffd34d, size: [40, 26, 3], at: [0, 34, 0], flat: true }, { shape: 'box', colour: 0xffffff, size: [24, 4, 4], at: [0, 38, 0], flat: true }, { shape: 'box', colour: 0xffffff, size: [16, 4, 4], at: [-4, 30, 0], flat: true }],
  // The tune: its five notes, where they land on the piano, and the strings.
  note0: [{ shape: 'box', colour: 0xff4d5e, size: [1, 1, 1], opacity: .96, flat: true }], note1: [{ shape: 'box', colour: 0xff9a2e, size: [1, 1, 1], opacity: .96, flat: true }], note2: [{ shape: 'box', colour: 0xffdf3d, size: [1, 1, 1], opacity: .96, flat: true }], note3: [{ shape: 'box', colour: 0x35d07f, size: [1, 1, 1], opacity: .96, flat: true }], note4: [{ shape: 'box', colour: 0x3aa0ff, size: [1, 1, 1], opacity: .96, flat: true }],
  landing: [{ shape: 'box', colour: 0x1c2740, size: [1, 1, 1], opacity: .16, flat: true }], landingOn: [{ shape: 'box', colour: 0x1c2740, size: [1, 1, 1], opacity: .42, flat: true }], string: [{ shape: 'box', colour: 0xf6e3b4, size: [1, 1, 1], opacity: .85, flat: true }],
  // The pool table: where the cue ball will go, the same just before the shot, and the way of the ball it meets.
  aimLine: [{ shape: 'box', colour: 0xffffff, size: [1, 1, 1], opacity: .38, flat: true }], shotLine: [{ shape: 'box', colour: 0xff3a2a, size: [1, 1, 1], opacity: .7, flat: true }], potLine: [{ shape: 'box', colour: 0xffd23d, size: [1, 1, 1], opacity: .55, flat: true }], missLine: [{ shape: 'box', colour: 0xffffff, size: [1, 1, 1], opacity: .2, flat: true }],
  // The air hockey table, once it is shut: its ends, whose goal is whose, and the line down the middle.
  board: [{ shape: 'box', colour: 0xd5493f, size: [1, 1, 1], at: [0, .5, 0] }], ourGoal: [{ shape: 'box', colour: 0x2f8bff, size: [1, 1, 1], opacity: .55, flat: true }],
  theirGoal: [{ shape: 'box', colour: 0xff3a2a, size: [1, 1, 1], opacity: .55, flat: true }], line: [{ shape: 'box', colour: 0xd5493f, size: [1, 1, 1], opacity: .7, flat: true }],
  // A room laid out again for one event (layouts.ts): paper to drive on with lines printed across it, a board, and rulers and pencils for fences.
  paper: [{ shape: 'box', colour: 0xf6f3ea, size: [1, 1, 1] }], print: [{ shape: 'box', colour: 0x7d8fb0, size: [1, 1, 1], opacity: .55, flat: true }], plank: [{ shape: 'box', colour: 0xb98a55, size: [1, 1, 1] }],
  ruler: [{ shape: 'box', colour: 0xf2c744, size: [1, 1, 1] }], pencil: [{ shape: 'box', colour: 0xe0523f, size: [1, 1, 1] }],
  // What rides the paper to the shredder with the pieces: a stapler lying across it and a rubber. Then the stripes before the slot, and strips of car.
  stapler: [{ shape: 'box', colour: 0x2b3038, size: [86, 9, 26], at: [0, 4.5, 0] }, { shape: 'box', colour: 0xd3222c, size: [84, 11, 22], at: [0, 16, 0] }, { shape: 'box', colour: 0xc3ccd6, size: [22, 6, 23], at: [-30, 10, 0] }],
  rubber: [{ shape: 'box', colour: 0xf08aa0, size: [24, 15, 20], at: [-5, 7.5, 0] }, { shape: 'box', colour: 0x4a78c8, size: [10, 15.4, 20.4], at: [12, 7.5, 0] }],
  hazard: [{ shape: 'box', colour: 0xff3a2a, size: [1, 1, 1], opacity: .85, flat: true }], shred: [{ shape: 'box', colour: 0xff9809, size: [1, 1, 1], flat: true }], strip: [{ shape: 'box', colour: 0xfffaf0, size: [1, 1, 1], flat: true }],
  bed: [{ shape: 'box', colour: 0x343a44, size: [1, 1, 1], flat: true }], bedPale: [{ shape: 'box', colour: 0xd9d2c3, size: [1, 1, 1], flat: true }], bedSand: [{ shape: 'box', colour: 0xa98a5c, size: [1, 1, 1], flat: true }],
  kerbRed: [{ shape: 'box', colour: 0xd5392f, size: [1, 1, 1] }], kerbWhite: [{ shape: 'box', colour: 0xf4efe4, size: [1, 1, 1] }],
  // The Beach's own roads: bleached boards on dark bearers, and a boulder with a paler top and a patch of weed.
  deck: [{ shape: 'box', colour: 0xe9dcbb, size: [1, 1, 1], flat: true }], bearer: [{ shape: 'box', colour: 0x5a4632, size: [1, 1, 1], flat: true }],
  boulder: [{ shape: 'sphere', colour: 0x77726a, size: [1, .62, 1], at: [0, .16, 0] }, { shape: 'sphere', colour: 0x9a948a, size: [.7, .4, .66], at: [.06, .36, -.05] }, { shape: 'sphere', colour: 0x4f6a2c, size: [.4, .2, .34], at: [-.2, .42, .16] }],
  // The television's remote control, face up: a dark slab with a red button, a ring and rows of pale ones, and a light at its front end.
  remote: remoteParts(0x5a1712), remoteOn: remoteParts(0x6bff8a),
  lane: [{ shape: 'box', colour: 0xffd23d, size: [1, 1, 1], opacity: .92, flat: true }], grid: [{ shape: 'box', colour: 0xffffff, size: [1, 1, 1], opacity: .9, flat: true }],
}
const tones: Record<Mark['tone'], [number, number]> = { warn: [0xffc83d, .5], hot: [0xff3a2a, .72], safe: [0xf6e7c8, 1], blue: [0x2f8bff, .9], dig: [0xffe34d, .95], pounce: [0xff3a2a, .9], ghost: [0xffffff, .9], pot: [0xffd23d, .95],
  park: [0x4fe08f, .95], count: [0xff3a2a, .95], reach: [0xff3a2a, .5] }

export const markTones = Object.keys(tones) as Mark['tone'][]

/** The baby's own. */
const toys = new Set(['block', 'duck', 'rattle', 'boat', 'teddy', 'stacker', 'dummy', 'ball0', 'ball1', 'ball2', 'ball3'])

/** `room` is whose room it is, for one whose boards are painted (road-view.ts). */
export function thingView(app: AppBase, metres: number, room = '') {
  const timber = timbers[room]
  const skins = new Map<string, StandardMaterial>()
  /** `lit` is how much of its colour shows where no light falls: toys are never black. */
  function skin(colour: number, opacity = 1, flat = false, lit = 0) {
    const name = colour + '/' + opacity + '/' + flat + '/' + lit
    if (!skins.has(name)) {
      const material = new StandardMaterial(), c = new Color((colour >> 16 & 255) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255)
      Object.assign(material, { diffuse: c, gloss: .4, useSkybox: false })
      if (lit) material.emissive = new Color(c.r * lit, c.g * lit, c.b * lit)
      if (flat) Object.assign(material, { useLighting: false, diffuse: new Color(0, 0, 0), emissive: c })
      if (opacity < 1) Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false })
      material.update()
      skins.set(name, material)
    }
    return skins.get(name)!
  }
  /** Wood for a board: `long` is one that a car drives the length of, planks side by side; `cross` is one plank of a walk, lying across it. */
  function wood(look: string) {
    if (!skins.has('wood/' + look)) {
      const long = look === 'long', wide = long ? 256 : 64, high = 128, canvas = document.createElement('canvas'), chance = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
      canvas.width = wide
      canvas.height = high
      const pen = canvas.getContext('2d')!
      pen.fillStyle = timber ?? '#bd8e58'
      pen.fillRect(0, 0, wide, high)
      // Each plank a shade of its own, then the grain: along a long board, across a walk.
      if (long) for (let k = 0; k < 4; k++) { pen.fillStyle = ['rgba(255,236,200,.1)', 'rgba(70,40,10,.1)', 'rgba(255,236,200,.04)', 'rgba(70,40,10,.16)'][k]; pen.fillRect(0, k * high / 4, wide, high / 4) }
      for (let i = 0; i < 90; i++) {
        pen.fillStyle = i % 3 ? 'rgba(96,60,24,.22)' : 'rgba(255,232,190,.2)'
        if (long) pen.fillRect(chance(i) * wide, chance(i + .5) * high, 30 + 90 * chance(i + .2), 1)
        else pen.fillRect(chance(i) * wide, chance(i + .5) * high, 1, 20 + 60 * chance(i + .2))
      }
      pen.fillStyle = 'rgba(52,30,10,.75)'
      if (long) for (let k = 1; k < 4; k++) pen.fillRect(0, k * high / 4 - 1, wide, 2)
      // Its edges are darker, so that one board shows against the next.
      for (const [x, y, w, h] of long ? [[0, 0, wide, 3], [0, high - 3, wide, 3], [0, 0, 2, high], [wide - 2, 0, 2, high]] : [[0, 0, 5, high], [wide - 5, 0, 5, high], [0, 0, wide, 2], [0, high - 2, wide, 2]]) { pen.fillStyle = 'rgba(52,30,10,.5)'; pen.fillRect(x, y, w, h) }
      const texture = new Texture(app.graphicsDevice, { name: 'Board ' + look, width: wide, height: high, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, anisotropy: 4 })
      texture.setSource(canvas)
      const material = new StandardMaterial()
      Object.assign(material, { diffuseMap: texture, emissiveMap: texture, emissive: new Color(.3, .3, .3), gloss: .3, useSkybox: false })
      material.update()
      skins.set('wood/' + look, material)
    }
    return skins.get('wood/' + look)!
  }
  let hoop: Mesh | undefined, disc: Mesh | undefined, camera: Entity | undefined
  const root = new Entity('Campaign things', app), pools = new Map<string, Entity[]>()
  app.root.addChild(root)
  function part(on: Entity, { shape, colour, size, at = [0, 0, 0], turn = [0, 0, 0], opacity, flat }: Part, shadows = false, lit = 0, grain = '') {
    const node = new Entity(shape, app)
    // A shadow means drawing it again for the sun.
    if (shape === 'hoop') {
      // The engine's own ring is as fat as a doughnut.
      hoop ??= Mesh.fromGeometry(app.graphicsDevice, new TorusGeometry({ ringRadius: .46, tubeRadius: .04, segments: 40, sides: 8 }))
      node.addComponent('render', { meshInstances: [new MeshInstance(hoop, skin(colour, opacity, flat, lit))], castShadows: false, receiveShadows: false })
    } else if (shape === 'disc') {
      // Nor is its own cylinder round enough to lie under everything on the road.
      disc ??= Mesh.fromGeometry(app.graphicsDevice, new CylinderGeometry({ radius: .5, height: 1, heightSegments: 1, capSegments: 56 }))
      node.addComponent('render', { meshInstances: [new MeshInstance(disc, skin(colour, opacity, flat, lit))], castShadows: false, receiveShadows: false })
    } else node.addComponent('render', { type: shape, material: grain ? wood(grain) : skin(colour, opacity, flat, lit), castShadows: shadows, receiveShadows: !!grain })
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
      // A hoop on top of the balls, with an arrow over it: a disc would look like one more ball.
      else if (tone === 'dig') { part(node, { shape: 'hoop', colour, size: [2, 60, 2], at: [0, 3, 0], opacity, flat: true }); part(node, { shape: 'cone', colour, size: [.42, 34, .42], at: [0, 62, 0], turn: [180, 0, 0], opacity, flat: true }) }
      else if (tone === 'pounce') { part(node, { shape: 'disc', colour, size: [2, 1.5, 2], at: [0, 2, 0], opacity: .26, flat: true }); part(node, { shape: 'hoop', colour, size: [2.1, 40, 2.1], at: [0, 3, 0], opacity, flat: true }) }
      // Somewhere to stop: a green ring with a little green in it.
      else if (tone === 'park') { part(node, { shape: 'disc', colour, size: [2, 1.5, 2], at: [0, 2, 0], opacity: .16, flat: true }); part(node, { shape: 'hoop', colour, size: [2.1, 40, 2.1], at: [0, 3, 0], opacity, flat: true }) }
      else if (tone === 'ghost' || tone === 'pot' || tone === 'count' || tone === 'reach') part(node, { shape: 'hoop', colour, size: [2, tone === 'reach' ? 16 : 24, 2], at: [0, tone === 'count' ? 4 : 2, 0], opacity, flat: true })
      else part(node, { shape: 'disc', colour, size: [2, 1.5, 2], at: [0, 2, 0], opacity, flat: true })
      return node
    }
    const simple = what === 'plank' && timber ? models.plank!.map(each => ({ ...each, colour: parseInt(timber.slice(1), 16) })) : models[what as ThingKind]!
    simple.forEach((each, i) => { const made = part(node, each, i === 0 && !each.opacity && !each.flat, toys.has(what) ? .34 : 0, what === 'plank' ? tone : ''); if (simple.length === 1 && each.size[0] === 1) made.setLocalScale(1, 1, 1) })
    return node
  }
  /** The Study's board up to the cabinet, each plank of it lit as the room's floor is: the shade of the room is soft and worked out beforehand
   *  (soft-shade.ts), and only what moves casts a shadow on it as it is drawn. Made once for each place. */
  const planks = new Map<string, Entity>()
  let sunReaching: ReturnType<typeof sunPast> | undefined
  const shadedPlank = (key: string, place: (node: Entity) => void) => {
    const node = new Entity('Shaded plank', app), { inShade, inSun } = roomShade[room]!
    root.addChild(node)
    place(node)
    // Its top, in pieces, and its four sides, in a box one across.
    const spots: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], along = 3, across = 12
    const sheet = (right: number, down: number, normal: number[], at: (u: number, v: number) => number[]) => {
      const first = spots.length / 3
      for (let j = 0; j <= down; j++) for (let i = 0; i <= right; i++) { const [x, y, z] = at(i / right, j / down); spots.push(x, y, z); normals.push(...normal); uvs.push(x + .5, z + .5) }
      for (let j = 0; j < down; j++) for (let i = 0; i < right; i++) { const k = first + j * (right + 1) + i, under = k + right + 1; indices.push(k, under, k + 1, k + 1, under, under + 1) }
    }
    sheet(along, across, [0, 1, 0], (u, v) => [u - .5, .5, v - .5])
    for (const side of [1, -1]) { sheet(along, 1, [0, 0, side], (u, v) => [side * (u - .5), .5 - v, side * .5]); sheet(across, 1, [side, 0, 0], (u, v) => [side * .5, .5 - v, side * (.5 - u)]) }
    const where = node.getWorldTransform(), spot = new Vec3(), high = spots.flatMap((_, i) => i % 3 ? [] : (({ x, y, z }) => [x, y, z])(where.transformPoint(spot.set(spots[i], .5, spots[i + 2]))))
    const mesh = new Mesh(app.graphicsDevice)
    mesh.setPositions(spots)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.setColors32((sunReaching ??= sunPast(app))(high).flatMap(sun => { const c = Math.round(sun * 255); return [c, c, c, 255] }))
    mesh.setIndices(indices)
    mesh.update()
    if (!skins.has('shaded wood')) {
      const material = wood('cross').clone()
      Object.assign(material, { diffuse: new Color(...inSun), emissive: new Color(...inShade), diffuseVertexColor: true })
      material.update()
      skins.set('shaded wood', material)
    }
    // Its own shadow is cast by a thinner one inside it, or its top would be in it.
    const top = new MeshInstance(mesh, skins.get('shaded wood')!), inside = new Entity('Inside', app)
    top.mask = MASK_AFFECT_LIGHTMAPPED
    node.addComponent('render', { meshInstances: [top], castShadows: false, receiveShadows: true })
    inside.addComponent('render', { type: 'box', material: skins.get('shaded wood')!, castShadows: true, receiveShadows: false })
    inside.setLocalScale(.98, .3, .98)
    inside.setLocalPosition(0, -.3, 0)
    node.addChild(inside)
    planks.set(key, node)
    return node
  }
  /** The next one of its kind that is not in use. */
  const used = new Map<string, number>()
  function take(kind: string) {
    const pool = pools.get(kind) ?? pools.set(kind, []).get(kind)!, i = used.get(kind) ?? 0
    used.set(kind, i + 1)
    return pool[i] ??= build(kind)
  }
  let mower: Awaited<ReturnType<typeof realMower>> | undefined, asked: Promise<void> | undefined, mowing = false, nine: Awaited<ReturnType<typeof lostNine>> | undefined, called: Promise<void> | undefined, found = false, lawn: Entity | undefined
  const fetchMower = () => asked ??= realMower(app, metres).then(made => { mower = made }), fetchNine = () => called ??= lostNine(app, metres).then(made => { nine = made; lawn ??= finishInGarden(app, metres) })
  const deg = 180 / Math.PI
  const drawRoad = roadView(app, metres)
  // Water an event has spilt, drawn as the Bathroom draws its own puddles: made once for each place, and shown while it is there.
  const spilt = new Map<string, ReturnType<typeof puddle>>()
  const spill = ({ x, y, z, heading, size }: Thing, seconds: number) => {
    const key = x + ',' + y, [long, wide] = size!, cos = Math.cos(heading), sin = Math.sin(heading)
    // An egg of an outline: a little fuller at one end, as water runs.
    const made = spilt.get(key) ?? puddle(app, 2 + spilt.size, Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, along = Math.cos(a) * long / 2, across = Math.sin(a) * wide / 2 * (1 + .16 * Math.cos(a) + .07 * Math.sin(3 * a)); return [x + cos * along - sin * across, y + sin * along + cos * across] as const }), z, metres, [.35, 1, .3], [])
    spilt.set(key, made)
    made.node.enabled = true
    made.set(seconds, [])
  }
  return Object.assign((things: readonly Thing[], marks: readonly Mark[], seconds: number) => {
    used.clear()
    mowing = found = false
    drawRoad(things.find(thing => thing.kind === 'road')?.road)
    for (const made of spilt.values()) made.node.enabled = false
    for (const node of planks.values()) node.enabled = false
    for (const { kind, x, y, z, heading, tilt = 0, size } of things) {
      if (kind === 'mower') {
        void fetchMower()
        mower?.place(x, y, Math.max(0, z), heading)
        mowing = true
        continue
      }
      if (kind === 'nine') {
        void fetchNine()
        nine?.place({ x, y, z, heading })
        found = true
        continue
      }
      if (kind === 'spill') { spill({ kind, x, y, z, heading, size }, seconds); continue }
      if (!models[kind]) continue
      // A board is wood: planks side by side if a car drives the length of it, one plank if it lies across the way. A post is plain.
      const look = kind === 'plank' && size ? size[0] > size[1] * 2.5 ? 'plank:long' : size[2] > size[0] ? kind : 'plank:cross' : kind, place = (node: Entity) => {
        node.enabled = true
        node.setLocalPosition(x * metres, z * metres, y * metres)
        node.setLocalEulerAngles(0, -heading * deg, 0)
        if (tilt) node.rotateLocal(0, 0, -tilt * deg)
        // The first ones are stretched to a size in units; what is made of several parts is made bigger.
        if (size) { const k = models[kind]!.length > 1 ? 1 : metres; node.setLocalScale(size[0] * k, size[2] * k, size[1] * k) }
        else node.setLocalScale(1, 1, 1)
      }
      if (look === 'plank:cross' && room === 'desk') { const key = [x, y, z, heading].join(), made = planks.get(key); if (made) made.enabled = true; else shadedPlank(key, place); continue }
      const node = take(look)
      place(node)
      if (kind === 'ticket') { node.setLocalEulerAngles(-38, -45 + 24 * Math.sin(seconds * 2.2), 0); node.translate(0, 5 * Math.sin(seconds * 3) * metres, 0) }
    }
    for (const { x, y, z, radius, tone, climb = 0, heading = 0, long = 1, over = 0 } of marks) {
      const node = take('mark:' + tone), beat = tone === 'warn' || tone === 'hot' || tone === 'dig' ? 1 + markBeat * Math.sin(seconds * 11) : 1
      // Up the line from the spot to the camera, and that much smaller, it covers the same of the picture as it would lying there.
      const eye = over ? (camera ??= (app.root.findComponents('camera') as CameraComponent[])[0]?.entity)?.getPosition() : undefined, up = eye ? over / (eye.y / metres - z) : 0
      node.enabled = true
      node.setLocalPosition(x * metres + (eye ? (eye.x - x * metres) * up : 0), (z + over) * metres, y * metres + (eye ? (eye.z - y * metres) * up : 0))
      node.setLocalEulerAngles(0, -heading * deg, climb * deg)
      node.setLocalScale(radius * beat * long * (1 - up), 1, radius * beat * (1 - up))
    }
    for (const [kind, pool] of pools) for (let i = used.get(kind) ?? 0; i < pool.length; i++) pool[i].enabled = false
    if (!found) nine?.place()
    // The end of the lawn that the finale comes off lies over the Garden's gravel for as long as that is on.
    if (lawn) lawn.enabled = found
    if (mower && !mowing) mower.place(0, 0, -5000, 0)
  }, { /** The finale's mower, and Nine: here before it starts. */ fetchFinale: () => Promise.all([fetchMower(), fetchNine()]).catch(error => { asked = called = undefined; throw error }) })
}
