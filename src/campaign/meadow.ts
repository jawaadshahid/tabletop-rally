// Draws the last straight (last-straight.ts), far away in the Garden's own scene, where the Garden itself is out of sight and costs nothing: a road
// mown through the wild patch, bunting along it, and the finish with its banner, which comes to bits when the mower goes through it.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageCourse } from '../garage/garage-physics.ts'
import { softDot } from '../garage/washer-spray.ts'
import { finalDay } from './final-day.ts'
import { straight } from './last-straight.ts'
import type { Stand } from './last-straight.ts'

/** Where in the scene its road starts: further from everything in the Garden than the camera sees. */
export const meadowAt = { x: 16000, y: 0 }
const { half, finish } = straight, from = -900, to = 5600

export function meadow(app: AppBase, metres: number) {
  const root = new Entity('Last straight', app)
  app.root.addChild(root)
  root.setPosition(meadowAt.x * metres, 0, meadowAt.y * metres)
  const paint = (colour: number, more: object = {}) => {
    const material = new StandardMaterial(), c = new Color((colour >> 16 & 255) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255)
    Object.assign(material, { useLighting: false, useSkybox: false, useFog: false, diffuse: new Color(0, 0, 0), emissive: c, cull: CULLFACE_NONE, ...more })
    material.update()
    return material
  }
  const add = (mesh: Mesh, material: StandardMaterial, on = root) => {
    const node = new Entity('Last straight part', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
    on.addChild(node)
    return node
  }
  let seed = 11
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  /** Triangles in units, each corner with a colour of its own. */
  function sheet() {
    const points: number[] = [], colours: number[] = []
    return {
      corner(x: number, y: number, z: number, [r, g, b]: number[]) { points.push(x * metres, z * metres, y * metres); colours.push(r, g, b, 1) },
      mesh() {
        const mesh = new Mesh(app.graphicsDevice)
        mesh.setPositions(points)
        mesh.setNormals(points.map((_, i) => Number(i % 3 === 1)))
        mesh.setColors(colours)
        mesh.setIndices(Array.from({ length: points.length / 3 }, (_, i) => i))
        mesh.update()
        return mesh
      },
    }
  }
  const tinted = paint(0xffffff, { emissive: new Color(1, 1, 1), emissiveVertexColor: true })
  // The ground, in mown bands, darker under the grass.
  {
    const ground = sheet(), quad = (x0: number, x1: number, y0: number, y1: number, z: number, c: number[], d = c) => { for (const [x, y, k] of [[x0, y0, c], [x1, y0, c], [x1, y1, d], [x0, y0, c], [x1, y1, d], [x0, y1, d]] as [number, number, number[]][]) ground.corner(x, y, z, k) }
    for (let x = from, i = 0; x < to; x += 110, i++) quad(x, x + 110, -half - 14, half + 14, 0, i % 2 ? [.17, .30, .06] : [.12, .235, .045])
    for (const side of [-1, 1]) {
      quad(from, to, side * (half + 14), side * 1500, -.5, [.05, .11, .02], [.07, .14, .03])
      quad(from, to, side * (half - 6), side * (half - 1), .6, [.96, .95, .88])
    }
    for (let i = 0; i < 12; i++) for (let row = 0; row < 3; row++) quad(finish + row * 15, finish + row * 15 + 15, -half + i * half / 6, -half + (i + 1) * half / 6, .8, (i + row) % 2 ? [.08, .07, .06] : [.96, .95, .88])
    add(ground.mesh(), tinted)
  }
  // The grass: a triangle a blade, thickest at the edge of the road, in lengths that can be left out when they are not in view.
  for (let x = from; x < to; x += 650) for (const side of [-1, 1]) {
    const grass = sheet()
    for (let i = 0; i < 1150; i++) {
      const deep = random() ** 1.7, y = side * (half + 6 + deep * 520), at = x + random() * 650, high = (74 + 74 * random()) * (deep < .02 ? .55 : 1), wide = 3.5 + 4.5 * random() + deep * 7, lean = (random() - .5) * 34, over = (random() - .5) * 26, turn = random() * Math.PI
      const warm = random(), dry = random() < .16, root = [.03, .075, .012], tip = dry ? [.60, .47, .17] : [.13 + .17 * warm, .32 + .14 * warm, .045 + .04 * warm], dx = Math.cos(turn) * wide / 2, dy = Math.sin(turn) * wide / 2
      grass.corner(at - dx, y - dy, -1, root)
      grass.corner(at + dx, y + dy, -1, root)
      grass.corner(at + lean, y + over, high, tip)
      if (random() > .075) continue
      // It is left long for the bees, and full of wild flowers: poppies, cornflowers, daisies and buttercups, each a small round head.
      const petal = [[.74, .09, .04], [.16, .24, .72], [.93, .90, .80], [.90, .62, .06]][Math.floor(random() * 4)], big = 5 + 3 * random(), x0 = at + lean, y0 = y + over
      for (let k = 1; k < 6; k++) for (const angle of [0, k, k + 1].map(step => step * Math.PI * 2 / 7)) grass.corner(x0 + Math.cos(turn) * Math.cos(angle) * big, y0 + Math.sin(turn) * Math.cos(angle) * big, high + Math.sin(angle) * big * .8, petal)
    }
    add(grass.mesh(), tinted)
  }
  // What the eye takes for more of it, and a far hedge.
  for (const side of [-1, 1]) {
    const far = sheet()
    for (let x = from; x < to; x += 42) { const a = 88 + 26 * random(), y = side * (half + 545); far.corner(x - 6, y, 0, [.05, .12, .025]); far.corner(x + 58, y, 0, [.05, .12, .025]); far.corner(x + 21 + 20 * random(), y, a + 46, [.20, .36, .07]) }
    for (let x = from; x < to; x += 200) { const y = side * 1400, a = 130 + 60 * random(); far.corner(x - 120, y, 0, [.12, .21, .06]); far.corner(x + 330, y, 0, [.12, .21, .06]); far.corner(x + 100, y, a, [.21, .32, .10]) }
    add(far.mesh(), tinted)
  }
  {
    const end = sheet()
    for (let y = -1400; y < 1400; y += 120) { const a = 120 + 70 * random(); end.corner(to + 300, y - 90, 0, [.12, .21, .06]); end.corner(to + 300, y + 230, 0, [.12, .21, .06]); end.corner(to + 300, y + 60, a, [.22, .33, .11]) }
    for (let y = -half - 40; y < half + 60; y += 16) { end.corner(to, y - 10, 0, [.05, .12, .02]); end.corner(to, y + 14, 0, [.05, .12, .02]); end.corner(to + 6, y + 8 * random(), 90 + 40 * random(), [.20, .36, .07]) }
    add(end.mesh(), tinted)
  }
  // Bunting: the same as the Garden's, along a road that is straight.
  const gap = 24, n = Math.floor((to - from - 200) / gap)
  finalDay(app, metres, { n, finishSample: 0, pose: (k: number) => ({ x: from + 100 + k * gap, y: 0, z: 0, heading: 0 }) } as unknown as GarageCourse, [n, n], { finish: false, off: half + 8, on: root })

  // ---------------------------------------------------------------- the banner, in pieces
  const box = (material: StandardMaterial, size: Vec3, at: Vec3, on = root) => {
    const node = new Entity('Banner', app)
    node.addComponent('render', { type: 'box', material, castShadows: false, receiveShadows: false })
    node.setLocalScale(size.x * metres, size.z * metres, size.y * metres)
    node.setLocalPosition(at.x * metres, at.z * metres, at.y * metres)
    on.addChild(node)
    return node
  }
  const white = paint(0xfff6df), ink = paint(0x1b1712), wood = paint(0xd9c29a), bits: { node: Entity; at: Vec3; way: Vec3; spin: Vec3 }[] = []
  const piece = (at: Vec3, build: (on: Entity) => void) => {
    const node = new Entity('Banner piece', app)
    root.addChild(node)
    build(node)
    bits.push({ node, at, way: new Vec3(430 + 260 * random(), at.y * (1.6 + random()), 190 + 230 * random()), spin: new Vec3((random() - .5) * 700, (random() - .5) * 900, (random() - .5) * 700) })
  }
  for (const side of [-1, 1]) piece(new Vec3(finish, side * (half + 4), 64), on => { box(wood, new Vec3(7, 7, 128), new Vec3(0, 0, 0), on) })
  for (let k = 0; k < 6; k++) piece(new Vec3(finish, (k - 2.5) * 32, 108), on => { for (let i = 0; i < 2; i++) for (let row = 0; row < 3; row++) box((i + row) % 2 ? ink : white, new Vec3(3, 16, 13), new Vec3(0, (i - .5) * 16, (row - 1) * 13), on) })

  // ---------------------------------------------------------------- smoke, and grass thrown up
  const dot = softDot(app), puff = (colour: number, opacity: number) => paint(colour, { opacityMap: dot, opacityMapChannel: 'a', opacity, blendType: BLEND_NORMAL, depthWrite: false })
  const facing = new Mesh(app.graphicsDevice)
  facing.setPositions([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0])
  facing.setNormals([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
  facing.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
  facing.setIndices([0, 1, 2, 0, 2, 3])
  facing.update()
  const greys = [puff(0x5d5a55, .62), puff(0x8b877f, .5), puff(0xb8b2a6, .36)], smoke = Array.from({ length: 15 }, (_, i) => ({ node: add(facing, greys[i % 3]), aside: random() - .5, along: random() - .5 }))
  const clippings = [paint(0x6f9a34), paint(0xa9b356)], flung = Array.from({ length: 34 }, (_, i) => ({ node: box(clippings[i % 2], new Vec3(17, 3, 2), new Vec3(0, 0, -500)), way: new Vec3(260 * random() - 40, 210 * (random() - .25), 170 + 260 * random()), born: random() * 1.1, spin: random() * 900 }))
  const mirror = box(paint(0xc8202a), new Vec3(5, 7, 5), new Vec3(straight.little.x + 520, 62, 2.5)), beams = [-9, 9].map(aside => ({ aside, node: add(facing, puff(0xfff3c0, .95)) }))
  // A soft shadow under each car.
  const shades = Array.from({ length: 3 }, () => add(facing, puff(0x0a1004, .62)))
  const spot = new Vec3()
  const turned = (node: Entity, camera: Entity) => node.setRotation(camera.getRotation())
  root.enabled = false

  /** `struck` and `broken` are s since the mower hit Nine and went through the banner, under 0 before. */
  function draw(camera: Entity, seconds: number, little: Stand, nine: Stand, { struck = -1, broken = -1, looking = false, ace = -9999 } = {}) {
    for (const [i, at] of [nine, little, { x: ace, y: 26, z: 0, heading: 0 }].entries()) {
      shades[i].setLocalPosition(at.x * metres, (1.2 + i * .1) * metres, at.y * metres)
      shades[i].setLocalEulerAngles(-90, 0, 0)
      shades[i].rotate(0, -at.heading * 180 / Math.PI, 0)
      shades[i].setLocalScale(74 * metres, 46 * metres, 1)
      shades[i].enabled = at.z < 30 && Math.abs(at.y) < half + 60
    }
    for (const [i, { node, aside, along }] of smoke.entries()) {
      const age = (seconds * .42 + i / smoke.length) % 1, wide = 16 + 74 * age, nose = 15
      node.setPosition((meadowAt.x + little.x + Math.cos(little.heading) * nose + along * 40 * age + 34 * age * age) * metres, (little.z + 16 + 120 * age) * metres, (meadowAt.y + little.y + Math.sin(little.heading) * nose + aside * 46 * age) * metres)
      const size = wide * metres * Math.min(1, age * 6) * (1 - age ** 5)
      node.setLocalScale(size, size, size)
      turned(node, camera)
    }
    for (const { node, at, way, spin } of bits) {
      const t = Math.max(0, broken), z = Math.max(3, at.z + way.z * t - 430 * t * t)
      node.setLocalPosition((at.x + way.x * Math.min(t, 1.6)) * metres, z * metres, (at.y + way.y * Math.min(t, 1.6)) * metres)
      node.setLocalEulerAngles(spin.x * Math.min(t, 1.2), spin.y * Math.min(t, 1.2), spin.z * Math.min(t, 1.2))
    }
    for (const { node, way, born, spin } of flung) {
      const t = struck - .35 - born
      node.enabled = t > 0 && t < 1.5
      if (node.enabled) { node.setLocalPosition((nine.x - 60 + way.x * t) * metres, Math.max(1, 30 + way.z * t - 300 * t * t) * metres, (nine.y - 30 + way.y * t) * metres); node.setLocalEulerAngles(spin * t, spin * t * 1.3, 0) }
    }
    mirror.enabled = struck > 1.2
    for (const { aside, node } of beams) {
      node.enabled = looking
      const c = Math.cos(nine.heading), s = Math.sin(nine.heading), size = 17 * metres
      node.setPosition(spot.set((meadowAt.x + nine.x + c * 23 - s * aside) * metres, (nine.z + 10) * metres, (meadowAt.y + nine.y + s * 23 + c * aside) * metres))
      node.setLocalScale(size, size, size)
      turned(node, camera)
    }
  }
  return { root, draw }
}
