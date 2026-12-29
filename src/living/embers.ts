// What the Living Room's fire spits: a chip of charred wood with fire in its cracks, the sparks that fly with it and off it, those that
// rise from the logs, and the thread of smoke from a chip that is going out. Only pictures: hazards.ts says when and where it burns.
import { BLEND_ADDITIVEALPHA, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { cameraPitch } from '../isometric.ts'
import type { emberAt } from './hazards.ts'

type Spot = { x: number; y: number; z: number }
const clamp = (v: number) => Math.max(0, Math.min(1, v))
/** The same number between 0 and 1 for the same two, so that every screen shows the same sparks. */
export const chance = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }

/** How far a spot on a charred chip is from its nearest crack (0 in it), `along` and `round` in cells: wood chars into blocks. */
export function crackAt(along: number, round: number, cells: number) {
  let first = 9, second = 9
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
    const a = Math.floor(along) + i, r = Math.floor(round) + j, k = ((r % cells) + cells) % cells
    const far = Math.hypot(a + .5 + .62 * (chance(a, k) - .5) - along, r + .5 + .62 * (chance(a + 40, k) - .5) - round)
    if (far < first) { second = first; first = far } else if (far < second) second = far
  }
  return second - first
}

/** The chip, about 27 by 15 by 12 units. `burn(heat, ash)`: how brightly its cracks burn, and how grey its crust has gone. */
export function emberChip(app: AppBase, metres: number) {
  const rings = 40, sides = 40, cells = 5, positions: number[] = [], colours: number[] = [], order: number[] = []
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) {
    const t = i / rings, a = j / sides * 2 * Math.PI, x = -Math.cos(t * Math.PI), girth = Math.sin(t * Math.PI) ** .62
    const crack = crackAt(t * 5, j / sides * cells, cells), deep = 1 - clamp(crack / .24)
    // Split wood: a wedge with corners rather than an egg, one end torn off slanting.
    const corners = 1 / Math.max(Math.abs(Math.cos(a)) ** 1.0 * .92 + Math.abs(Math.sin(a)) * .72, .75), far = girth * corners * (1 - .13 * deep ** 2) * (1 + .1 * Math.sin(3 * a + 2.2 * x) + .16 * x)
    const p = [13 * x + 2.6 * Math.sin(a) * girth, 5.6 * far * Math.sin(a), 6.4 * far * Math.cos(a) + 1.6 * Math.sin(2.4 * x)]
    positions.push(...p.map(v => v * metres))
    // Fire in the cracks and on the torn end; the blocks between are black, with a dull red where the heat comes through.
    const torn = clamp((x - .55) * 2.6), heat = clamp(Math.max(deep ** 1.4, .85 * torn * (.55 + .45 * Math.sin(9 * a) * Math.sin(5 * a + 1))) + .02 + .05 * chance(i >> 1, j >> 1))
    colours.push(255 * clamp(1.3 * heat ** 1.7), 255 * clamp(heat ** 2.4 * .42), 255 * clamp(heat ** 5 * .05), 255)
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1
    order.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const mesh = new Mesh(app.graphicsDevice), normals = flowing(positions, order, sides, rings)
  mesh.setPositions(positions)
  mesh.setNormals(normals)
  mesh.setColors32(colours)
  mesh.setIndices(order)
  mesh.update()
  const material = new StandardMaterial()
  material.diffuse = new Color(.035, .03, .028)
  material.emissive = new Color(1, 1, 1)
  material.emissiveVertexColor = true
  material.gloss = .25
  material.cull = CULLFACE_NONE
  material.update()
  const node = new Entity('Ember', app), instance = new MeshInstance(mesh, material)
  node.addComponent('render', { meshInstances: [instance], castShadows: true })
  app.root.addChild(node)
  return { node, burn(heat: number, ash: number) {
    // As it cools the blue goes first, then the yellow, then the red.
    const h = Math.max(0, heat)
    instance.setParameter('material_emissive', [3.6 * h ** 1.2, 3.6 * h ** 1.9, 3.6 * h ** 2.8])
    const grey = .035 + .2 * ash * ash
    instance.setParameter('material_diffuse', [grey, grey * .96, grey * .93])
  } }
}
/** Smooth normals for a tube of rings whose first and last sides are the same line. */
function flowing(at: number[], order: number[], sides: number, rings: number) {
  const out = new Array<number>(at.length).fill(0)
  for (let k = 0; k < order.length; k += 3) {
    const [a, b, c] = [order[k] * 3, order[k + 1] * 3, order[k + 2] * 3]
    const u = [0, 1, 2].map(i => at[b + i] - at[a + i]), v = [0, 1, 2].map(i => at[c + i] - at[a + i])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const p of [a, b, c]) for (let i = 0; i < 3; i++) out[p + i] += n[i]
  }
  for (let i = 0; i <= rings; i++) for (let q = 0; q < 3; q++) {
    const a = (i * (sides + 1)) * 3 + q, b = (i * (sides + 1) + sides) * 3 + q
    out[a] = out[b] = out[a] + out[b]
  }
  for (let k = 0; k < out.length; k += 3) {
    const long = Math.hypot(out[k], out[k + 1], out[k + 2]) || 1
    for (let i = 0; i < 3; i++) out[k + i] /= long
  }
  return out
}

/** Many small shapes that face the camera and change every frame, drawn as one mesh whose colours fade to nothing at their edges. */
function ribbons(app: AppBase, name: string, blend: number, most: number) {
  const mesh = new Mesh(app.graphicsDevice), material = new StandardMaterial(), corners = most * 6
  const at = new Float32Array(corners * 3), colour = new Uint8Array(corners * 4), order: number[] = []
  // Six corners a piece: a left edge, a middle and a right edge, at its start and its end.
  for (let k = 0; k < most; k++) for (const i of [0, 1, 3, 3, 1, 4, 1, 2, 4, 4, 2, 5]) order.push(k * 6 + i)
  mesh.clear(true)
  mesh.setPositions(at)
  mesh.setColors32(colour)
  mesh.setIndices(order)
  mesh.update(PRIMITIVE_TRIANGLES, false)
  material.diffuse = new Color(0, 0, 0)
  material.emissive = new Color(1, 1, 1)
  material.emissiveVertexColor = material.opacityVertexColor = true
  material.opacityVertexColorChannel = 'a'
  material.useLighting = material.useSkybox = false
  material.blendType = blend
  material.depthWrite = false
  material.cull = CULLFACE_NONE
  material.update()
  const node = new Entity(name, app), instance = new MeshInstance(mesh, material)
  instance.cull = false
  node.addComponent('render', { meshInstances: [instance], castShadows: false })
  app.root.addChild(node)
  let used = 0
  return { node, start() { used = 0 },
    /** One piece from `a` to `b`, in the engine's axes, `wideA` and `wideB` to either side, along `across`. */
    piece(a: Vec3, b: Vec3, acrossA: Vec3, acrossB: Vec3, wideA: number, wideB: number, rgb: readonly number[], alphaA: number, alphaB: number) {
      if (used >= most) return
      for (let end = 0; end < 2; end++) for (let side = 0; side < 3; side++) {
        const k = used * 6 + end * 3 + side, p = end ? b : a, across = end ? acrossB : acrossA, w = (side - 1) * (end ? wideB : wideA)
        at[3 * k] = p.x + across.x * w; at[3 * k + 1] = p.y + across.y * w; at[3 * k + 2] = p.z + across.z * w
        for (let c = 0; c < 3; c++) colour[4 * k + c] = 255 * clamp(rgb[c])
        colour[4 * k + 3] = side === 1 ? 255 * clamp(end ? alphaB : alphaA) : 0
      }
      used++
    },
    done() {
      at.fill(0, used * 18)
      mesh.setPositions(at)
      mesh.setColors32(colour)
      mesh.update(PRIMITIVE_TRIANGLES, false)
    } }
}

const towards = new Vec3(Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.SQRT1_2)
const trail = 34, burst = 34, pops = 9, rising = 16, threads = 2, steps = 9

/** The sparks and the smoke. Each spark's whole flight follows from its number and the fire's turn, so nothing is kept between frames. */
export function sparkField(app: AppBase, metres: number) {
  const lights = ribbons(app, 'Sparks', BLEND_ADDITIVEALPHA, trail + burst + pops + rising * 2), haze = ribbons(app, 'Ember smoke', BLEND_NORMAL, threads * steps)
  const a = new Vec3(), b = new Vec3(), along = new Vec3(), across = new Vec3(), before = new Vec3()
  /** A spark that left `from` `age` seconds ago: a streak as long as the way it went in a fiftieth of a second. */
  function spark(from: Spot, speed: readonly [number, number, number], age: number, life: number, floor: number, fall: number, wide: number) {
    if (age < 0 || age > life) return
    const drag = 2.2, spot = (t: number) => {
      const gone = (1 - Math.exp(-drag * t)) / drag
      let z = from.z + speed[2] * gone - .5 * fall * t * t
      if (z < floor) z = floor + Math.min(9, (floor - z) * .3) * Math.max(0, 1 - 3 * t)         // off the stone once, and it is spent
      return [from.x + speed[0] * gone, z, from.y + speed[1] * gone] as const
    }
    const now = spot(age), then = spot(Math.max(0, age - .034)), left = 1 - age / life
    a.set(...then).mulScalar(metres)
    b.set(...now).mulScalar(metres)
    along.sub2(b, a)
    if (along.length() < 2.4 * metres) { along.set(0, 1, 0).mulScalar(2.4 * metres); a.sub2(b, along) }
    across.cross(along, towards).normalize()
    lights.piece(a, b, across, across, wide * .25 * metres, wide * metres, [1, .22 + .6 * left, .04 + .42 * left * left], .1 * left, Math.min(1, 1.6 * left))
  }
  return { draw(on: boolean, time: number, turn: number, fire: ReturnType<typeof emberAt>, way: (fly: number) => Spot, landing: Spot, grate: Spot) {
    lights.node.enabled = haze.node.enabled = on
    if (!on) return
    lights.start()
    haze.start()
    const flight = .45, floor = landing.z + 1.5, r = (i: number, k: number) => chance(turn * 17 + i, k)
    if (fire.out) {
      // Those it sheds on its way.
      for (let i = 0; i < trail; i++) {
        const born = (i + r(i, 1)) / trail, p = way(born)
        spark(p, [90 * (r(i, 2) - .2), 130 * (r(i, 3) - .5), 40 + 130 * r(i, 4)], fire.since + flight * (1 - born), .22 + .34 * r(i, 5), floor, 620, 1.6 + r(i, 15))
      }
      // Those that burst off it where it hits the stone, and a few late cracks.
      for (let i = 0; i < burst; i++) {
        // Most hop a little way, a few fly far, and they do not all leave at once.
        const way_ = 6.28 * r(i, 6), fast = 60 + 470 * r(i, 7) ** 2.2
        spark(landing, [fast * Math.cos(way_), fast * Math.sin(way_), 90 + 380 * r(i, 8) ** 1.5], fire.since - .05 * r(i, 13), .16 + .5 * r(i, 9) ** 1.6, floor, 1500, .8 + .9 * r(i, 14))
      }
      for (let i = 0; i < pops; i++) {
        const way_ = 6.28 * r(i, 10)
        spark({ ...landing, z: landing.z + 9 }, [110 * Math.cos(way_), 110 * Math.sin(way_), 130 + 150 * r(i, 11)], fire.since - .35 - .28 * Math.floor(i / 3), .3 + .2 * r(i, 12), floor, 900, 1.2)
      }
    }
    // Those that go up from the logs all the time, and more of them when it flares.
    for (let i = 0; i < rising * 2; i++) {
      if (i >= rising * (.6 + 1.4 * fire.flare)) break
      const life = .8 + .7 * chance(i, 20), n = Math.floor(time / life + chance(i, 21)), age = (time / life + chance(i, 21) - n) * life
      const x = grate.x + 45 * (chance(i, n) - .35), y = grate.y + 230 * (chance(i + 50, n) - .5), sway = 14 * Math.sin(5 * age + i)
      spark({ x: x + sway, y: y + sway * .7, z: grate.z - 10 }, [70 * chance(i, n + 9), 60 * (chance(i, n + 5) - .5), 230 + 190 * chance(i, n + 3)], age, life, 0, 0, 1.3)
    }
    // The smoke: two threads that rise from the chip, waver, widen and thin out. There is most of it as the fire goes out of the wood.
    if (fire.fly >= 1) for (let k = 0; k < threads; k++) {
      const much = clamp(fire.since * 3) * (.25 + .75 * clamp((1 - fire.glow) * 2.2)) * clamp((1.75 - fire.since) * 4), tall = Math.min(1, fire.since * 1.6) * (95 + 25 * k)
      const spot = (s: number, out: Vec3) => out.set(landing.x + 4 * k + s * (9 * Math.sin(6 * s - time * 3.1 + 2 * k) + 5 * Math.sin(13 * s - time * 4.7) + 12 * s), landing.z + 9 + tall * s,
        landing.y + 3 * k + s * (8 * Math.sin(5 * s - time * 2.6 + 1 + k) - 9 * s)).mulScalar(metres)
      spot(0, a)
      before.set(0, 0, 0)
      for (let q = 1; q <= steps; q++) {
        const s = q / steps, thick = (t: number) => (1.8 + 7 * t) * metres, thin = (t: number) => .5 * much * Math.min(1, 6 * t + .3) * (1 - t) ** 1.3
        spot(s, b)
        across.cross(along.sub2(b, a), towards).normalize()
        if (q === 1) before.copy(across)
        haze.piece(a, b, before, across, thick(s - 1 / steps), thick(s), [.62, .6, .58], thin(s - 1 / steps), thin(s))
        before.copy(across)
        a.copy(b)
      }
    }
    lights.done()
    haze.done()
  } }
}
