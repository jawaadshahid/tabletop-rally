// The Beach's jellyfish: a clear bell with four violet rings in it, and tentacles that lie on the sand, rise when it is about to grab,
// and wind round whoever it has hold of. Its shape is worked out afresh for each picture. Where it is, and when, is what hazards.ts says.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, StandardMaterial, calculateNormals } from 'playcanvas'
import type { Application } from 'playcanvas'
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { beach } from './beach-course.ts'
import { jellyAt, waveEvery } from './hazards.ts'
import type { BeachClock } from './hazards.ts'

type Point = [number, number, number]
type Pose = { x: number; y: number; z: number; heading: number }
const { hazards: spec, track } = beach, { radius, reach } = spec.jelly, metres = 1 / track.unitsPerMetre
const many = 12, joints = 22, sides = 6        // tentacles, and the rings of corners each is made of
const perCar = 3                               // tentacles that wind round each car it holds
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function beachJelly(app: Application) {
  const device = app.graphicsDevice, home = new Entity('Jellyfish', app)
  app.root.addChild(home)
  function part(name: string, colours: number[], order: number[], opacity: number) {
    const mesh = new Mesh(device), corners = colours.length / 4
    mesh.clear(true, false, corners, order.length)
    mesh.setPositions(new Float32Array(corners * 3))
    mesh.setNormals(new Float32Array(corners * 3))
    mesh.setColors32(new Uint8Array(colours))
    mesh.setIndices(order)
    mesh.update()
    const material = new StandardMaterial()
    material.diffuse = Color.WHITE
    material.diffuseVertexColor = true
    material.useSkybox = false
    material.gloss = .85
    material.specular = new Color(.2, .2, .22)
    material.cull = CULLFACE_NONE
    material.twoSidedLighting = true
    if (opacity < 1) {
      material.opacity = opacity
      material.blendType = BLEND_NORMAL       // it still hides what is drawn after it: the sheet of the sea lies under it
      material.depthWrite = true
    }
    material.update()
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: true })
    home.addChild(node)
    return (positions: number[]) => {
      mesh.setPositions(positions)
      mesh.setNormals(calculateNormals(positions, order))
      mesh.update()
    }
  }
  /** Joins rings of corners, each `round` long, into a skin. */
  const skin = (order: number[], first: number, rings: number, round: number) => {
    for (let j = 0; j + 1 < rings; j++) for (let k = 0; k < round; k++) {
      const a = first + j * round + k, b = first + j * round + (k + 1) % round
      order.push(a, a + round, b, b, a + round, b + round)
    }
  }

  // ---- The bell, from its hem up to its crown, and the four rings that show through it.
  const profile = [[.86, .02], [1, .1], [.99, .24], [.9, .42], [.7, .58], [.42, .69], [.14, .73], [.001, .735]], round = 48
  const bellColours: number[] = [], bellOrder: number[] = []
  for (const [j] of profile.entries()) for (let k = 0; k < round; k++) bellColours.push(...j < 2 ? [214, 120, 196, 255] : k % 6 === 0 && j < 6 ? [236, 176, 222, 255] : [218, 176, 240, 255])
  skin(bellOrder, 0, profile.length, round)
  const bell = part('Jellyfish bell', bellColours, bellOrder, .7)
  const ringColours: number[] = [], ringOrder: number[] = [], ringJoints = 14
  for (let ring = 0; ring < 4; ring++) {
    skin(ringOrder, ringColours.length / 4, ringJoints, sides)
    for (let k = 0; k < ringJoints * sides; k++) ringColours.push(150, 60, 170, 255)
  }
  const rings = part('Jellyfish rings', ringColours, ringOrder, 1)

  // ---- Its tentacles: pink at the root, violet and then pale at the tip.
  const armColours: number[] = [], armOrder: number[] = []
  for (let i = 0; i < many; i++) {
    skin(armOrder, armColours.length / 4, joints, sides)
    for (let j = 0; j < joints; j++) for (let k = 0; k < sides; k++) armColours.push(...j > joints - 4 ? [250, 226, 244, 255] : j % 3 === 0 ? [240, 150, 206, 255] : i % 2 ? [196, 84, 170, 255] : [160, 78, 184, 255])
  }
  const arms = part('Jellyfish tentacles', armColours, armOrder, 1)

  /** A round skin along a line of points, `thick` at each, on to the end of `out`. In units of the plan; the engine's y is up. */
  function tube(out: number[], line: Point[], thick: (part: number) => number) {
    for (const [j, p] of line.entries()) {
      const a = line[Math.max(0, j - 1)], b = line[Math.min(line.length - 1, j + 1)]
      const along = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, d = [(b[0] - a[0]) / along, (b[1] - a[1]) / along, (b[2] - a[2]) / along]
      const flat = Math.hypot(d[0], d[1]), side = flat > .01 ? [-d[1] / flat, d[0] / flat, 0] : [1, 0, 0]
      const over = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]], wide = thick(j / (line.length - 1))
      for (let k = 0; k < sides; k++) {
        const c = Math.cos(k * 2 * Math.PI / sides) * wide, s = Math.sin(k * 2 * Math.PI / sides) * wide
        out.push((p[0] + side[0] * c + over[0] * s) * metres, Math.max(.2, p[2] + side[2] * c + over[2] * s) * metres, (p[1] + side[1] * c + over[1] * s) * metres)
      }
    }
  }

  const grips = Array.from({ length: many }, () => ({ held: 0, slot: -1 }))
  let last = 0
  /** `cars` by driver's place, as `clock.held` counts them. */
  return (clock: BeachClock, cars: readonly (Pose | undefined)[]) => {
    const it = jellyAt(spec, clock.time, clock.jelly, clock.creep), passed = Math.min(.1, Math.max(0, clock.time - last)), { time } = clock
    last = clock.time
    home.enabled = it.out > .02
    if (!home.enabled) {
      for (const grip of grips) grip.held = 0
      return
    }
    home.setPosition(it.x * metres, (it.z - (1 - it.out) * radius * .8) * metres, it.y * metres)

    // It breathes, faster and harder when it has hold of somebody.
    const busy = clock.held ? 1 : it.up, beat = Math.sin(time * Math.PI * (clock.held ? 5 : 2)), squeeze = 1 - .05 * beat * (.5 + busy), high = 1 + .1 * beat * (.5 + busy) + .25 * busy
    const dome: number[] = [], inner: number[] = []
    for (const [out, up] of profile) for (let k = 0; k < round; k++) {
      const a = k * 2 * Math.PI / round, r = radius * out * squeeze * (1 + (up < .3 ? .035 * Math.cos(a * 16) : 0) + .02 * Math.sin(a * 2 + 1 + time * 2))
      dome.push(r * Math.cos(a) * metres, radius * up * high * metres, r * Math.sin(a) * metres)
    }
    bell(dome)
    for (let ring = 0; ring < 4; ring++) {
      const a = ring * Math.PI / 2 + .4
      tube(inner, Array.from({ length: ringJoints }, (_, j): Point => {
        const b = a - 2.4 + j * 4.8 / (ringJoints - 1)
        return [radius * squeeze * (.36 * Math.cos(a) + .2 * Math.cos(b)), radius * squeeze * (.36 * Math.sin(a) + .2 * Math.sin(b)), radius * .56 * high]
      }), () => radius * .055)
    }
    rings(inner)

    // Whoever it has hold of gets the free tentacles that point most nearly at them.
    const wanted = new Map<number, { slot: number; turn: number }>()
    for (const [slot, car] of cars.entries()) {
      if (!car || !(clock.held >> slot & 1)) continue
      const way = Math.atan2(car.y - it.y, car.x - it.x)
      const nearest = grips.map((_, i) => ({ i, off: Math.abs(turned(i * 2 * Math.PI / many - way)) })).filter(({ i }) => !wanted.has(i)).sort((a, b) => a.off - b.off).slice(0, perCar)
      for (const [turn, { i }] of nearest.entries()) wanted.set(i, { slot, turn })
    }
    const skins: number[] = [], t = time % waveEvery
    for (const [i, grip] of grips.entries()) {
      const want = wanted.get(i), root = i * 2 * Math.PI / many, cos = Math.cos(root), sin = Math.sin(root)
      if (want) grip.slot = want.slot
      grip.held = Math.max(0, Math.min(1, grip.held + (want ? 9 : -5) * passed))
      const car = cars[grip.slot], held = car ? grip.held : 0, long = (radius + reach) * (.86 + .14 * Math.sin(i * 5.1)) - radius * .8
      // As the sea moves it, its tentacles trail behind.
      const trail = Math.max(-1, Math.min(1, -it.vy / 300)) * (1 - it.up) * .8
      const line = Array.from({ length: joints }, (_, j): Point => {
        const s = j / (joints - 1), wave = Math.sin(s * 7 - t * (3 + 4 * it.up) + i * 2.3) * long * .1 * s
        // Up, they arch over and their tips feel about; down, they lie in curls on the sand.
        const far = radius * .8 + long * s * (1 - .12 * it.up), lift = it.up * (Math.sin(Math.min(1, s * 1.15) * Math.PI * .8) * 40 + 12 * s * Math.sin(t * 6 + i * 1.9))
        const free: Point = [far * cos - wave * sin, far * sin + wave * cos + trail * long * s, 3 + Math.max(0, lift)]
        if (!held || !car) return free
        // Out to the car, and then once round its body and over it.
        const dx = car.x - it.x, dy = car.y - it.y, turn = want?.turn ?? i % perCar, spin = turn % 2 ? -1 : 1, across = [.15, -.65, .75][turn] * carHalfLength
        const c = Math.cos(car.heading), d = Math.sin(car.heading), towards = Math.sign(dx * d - dy * c) || 1
        const round = (Math.max(0, s - .5) / .5) * Math.PI * 1.5, side = towards * Math.cos(round) * (carHalfWidth + 3), up = car.z + 5 + Math.sin(round) * 17
        const at: Point = [dx + c * (across + spin * round * 2) - d * side, dy + d * (across + spin * round * 2) + c * side, Math.max(2, up)]
        const from: Point = [radius * .8 * cos, radius * .8 * sin, 8], u = Math.min(1, s / .5), taut = Math.sin(u * Math.PI)
        const pulled: Point = s >= .5 ? at : [mix(from[0], at[0], u) - dy * .06 * taut * spin, mix(from[1], at[1], u) + dx * .06 * taut * spin, mix(from[2], at[2], u) + taut * (12 + 3 * Math.sin(time * 31 + i))]
        return [mix(free[0], pulled[0], held), mix(free[1], pulled[1], held), mix(free[2], pulled[2], held)]
      })
      tube(skins, line, s => mix(5.2, 1.7, s))
    }
    arms(skins)
  }
}
