// Draws the last straight (last-straight.ts), far away in the Garden's own scene, where the Garden itself is out of sight and costs nothing: a road
// mown through the wild patch, bunting along it, a patio beside it, and the finish with its banner, which comes to bits when the mower goes through it.
// The ground has the Garden's own pictures of grass and stone, and the live sun with its shadows. What grows carries its light in the colour of
// each corner, and sways, as the Garden's does (garden-look.ts), whose material it shares.
import { BLEND_NORMAL, CULLFACE_BACK, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, StandardMaterial, Texture, Vec3 } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import type { GarageCourse } from '../garage/garage-physics.ts'
import { softDot } from '../garage/washer-spray.ts'
import { finalDay } from './final-day.ts'
import { straight } from './last-straight.ts'
import type { Stand } from './last-straight.ts'

/** Where in the scene its road starts: further from everything in the Garden than the camera sees. */
export const meadowAt = { x: 16000, y: 0 }
const { half, finish, patio } = straight, from = -900, to = 5600
/** The sky's light and the sun's on what grows: softer than in garden-look.ts, since the film's own look brightens it. */
const skyLight = [.46, .54, .62], sunLight = [1.65, 1.5, 1.0]
type Colour = number[]
/** On the patio, or within `by` of it. */
const paved = (x: number, y: number, by = 0) => x > patio.x0 - by && x < patio.x1 + by && y < patio.near + by && y > patio.far - by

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
  const add = (mesh: Mesh, material: StandardMaterial, { on = root, lit = false, casts = false } = {}) => {
    const node = new Entity('Last straight part', app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: casts, receiveShadows: lit })
    on.addChild(node)
    return node
  }
  let seed = 11
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const pick = <T,>(all: T[]) => all[Math.floor(random() * all.length)]

  // ---------------------------------------------------------------- the ground
  // The Garden's own pictures are already on the phone.
  const theirs = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? [])
  const pictured = (name: string) => theirs.find(({ material }) => material?.name === name)?.material as StandardMaterial | undefined
  const lit = (name: string, tint = 1, more: object = {}) => {
    const material = new StandardMaterial(), of = pictured(name)
    Object.assign(material, { diffuse: new Color(tint, tint, tint), diffuseVertexColor: true, useSkybox: false, gloss: .2, specular: new Color(.03, .03, .03), cull: CULLFACE_BACK, ...more })
    for (const map of ['diffuseMap', 'normalMap'] as const) if (of?.[map]) material[map] = of[map] as Texture
    material.update()
    return material
  }
  /** Faces for the sun to light: in units, with a colour for each corner, and the picture `tile` units wide. */
  function solid(tile: number) {
    const at: number[] = [], up: number[] = [], uv: number[] = [], tint: number[] = []
    const a = new Vec3(), b = new Vec3(), n = new Vec3()
    function triangle(p: number[], q: number[], r: number[], colours: Colour[], shift = [0, 0]) {
      // Whichever way round it is given, its front is up, or for an upright one away from `inside`.
      a.set(q[0] - p[0], q[2] - p[2], q[1] - p[1])
      b.set(r[0] - p[0], r[2] - p[2], r[1] - p[1])
      n.cross(a, b).normalize()
      for (const [i, c] of [p, q, r].entries()) {
        at.push(c[0] * metres, c[2] * metres, c[1] * metres)
        up.push(n.x, n.y, n.z)
        uv.push(c[0] / tile + shift[0], c[1] / tile + shift[1])
        tint.push(...colours[i], 1)
      }
    }
    return {
      triangle,
      /** Level, from corner to corner. `colours` go with x0 y0, x1 y0, x1 y1 and x0 y1. */
      level(x0: number, x1: number, y0: number, y1: number, z: number, colours: Colour[], shift?: number[]) {
        const [p, q, r, s] = [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [c, d, e, f] = colours
        triangle(p, r, q, [c, e, d], shift)
        triangle(p, s, r, [c, f, e], shift)
      },
      mesh() {
        const mesh = new Mesh(app.graphicsDevice)
        mesh.setPositions(at)
        mesh.setNormals(up)
        mesh.setUvs(0, uv)
        mesh.setColors(tint)
        mesh.setIndices(Array.from({ length: at.length / 3 }, (_, i) => i))
        mesh.update()
        return mesh
      },
    }
  }
  const grey = (v: number): Colour => [v, v, v], flat = (c: Colour) => [c, c, c, c]
  {
    // Mown one way and then the other, and darker where the long grass stands over it.
    const mown = solid(215), wild = solid(300), chalk = solid(490)
    for (let x = from, i = 0; x < to; x += 110, i++) {
      const c = i % 2 ? [.92, 1, .74] : [.60, .72, .48], edge = c.map(v => v * .62)
      mown.level(x, x + 110, -half * .72, half * .72, 0, flat(c))
      for (const side of [-1, 1]) {
        const y0 = side * half * .72, y1 = side * (half + 16)
        mown.level(x, x + 110, Math.min(y0, y1), Math.max(y0, y1), 0, side < 0 ? [edge, edge, c, c] : [c, c, edge, edge])
      }
    }
    for (const side of [-1, 1]) wild.level(from, to, side < 0 ? -1700 : half + 16, side < 0 ? -half - 16 : 1700, -.4, flat(grey(.34)))
    // Marked out with the same chalk as a playing field, which wears.
    const line = (x0: number, x1: number, y0: number, y1: number, c: Colour) => chalk.level(x0, x1, y0, y1, .5, flat(c))
    for (const side of [-1, 1]) for (let x = from; x < to; x += 55) if (random() > .05) line(x, x + 55, side * (half - 4) - 2.2, side * (half - 4) + 2.2, grey(.62 + .2 * random()))
    for (let i = 0; i < 12; i++) for (let row = 0; row < 3; row++) line(finish + row * 15, finish + row * 15 + 15, -half + i * half / 6, -half + (i + 1) * half / 6, (i + row) % 2 ? [.05, .05, .05] : grey(.84))
    add(mown.mesh(), lit('mown'), { lit: true })
    add(wild.mesh(), lit('lawn'), { lit: true })
    add(chalk.mesh(), lit('', 1, { opacity: .86, blendType: BLEND_NORMAL, depthWrite: false }), { lit: true })
  }

  // ---------------------------------------------------------------- the patio
  {
    const slabs = solid(163), joints = solid(490), { x0, x1, near, far } = patio, deep = (near - far) / 4
    joints.level(x0 - 6, x1 + 6, far - 6, near + 6, .3, flat([.42, .44, .3]))
    for (let row = 0; row < 4; row++) {
      const y1 = near - row * deep, y0 = y1 - deep
      for (let x = x0 - (row % 2 ? 50 : 0); x < x1;) {
        const wide = 96 + 46 * random(), a = Math.max(x0, x), b = x1 - x - wide < 40 ? x1 : x + wide
        x = b
        if (b - a < 12) continue
        const v = .80 + .26 * random(), warm = .04 * random(), c = [v + warm, v * .965, v * (.87 - warm)], side = c.map(k => k * .55), shift = [random(), random()], top = 3 + .5 * random(), e = 1.6
        const [xa, xb, ya, yb] = [a + 1.7, b - 1.7, y0 + 1.7, y1 - 1.7], worn = () => c.map(k => k * (.93 + .1 * random()))
        slabs.level(xa + e, xb - e, ya + e, yb - e, top, [worn(), worn(), worn(), worn()], shift)
        // Its worn edges, sloping down all round.
        const rim = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]], lip = [[xa + e, ya + e], [xb - e, ya + e], [xb - e, yb - e], [xa + e, yb - e]]
        for (let k = 0; k < 4; k++) {
          const n = (k + 1) % 4, [p, q, r, s] = [[...rim[k], .2], [...rim[n], .2], [...lip[n], top], [...lip[k], top]]
          slabs.triangle(p, r, q, [side, c, side], shift)
          slabs.triangle(p, s, r, [side, c, c], shift)
        }
      }
    }
    add(joints.mesh(), lit('soil'), { lit: true })
    add(slabs.mesh(), lit('stone', .74), { lit: true })
    // Two flower pots at the back of it, for the size of the place.
    const clay = solid(190)
    for (const [px, py, r] of [[x1 - 74, far + 70, 40], [x1 - 158, far + 52, 27]]) {
      const profile = [[.66, 0], [.92, 1.35], [1.06, 1.35], [1.08, 1.68], [.94, 1.68], [.9, 1.45]]
      for (let k = 0; k < 20; k++) for (let i = 0; i + 1 < profile.length; i++) {
        const on = (step: number, [wide, up]: number[]) => [px + Math.cos(step * Math.PI / 10) * wide * r, py + Math.sin(step * Math.PI / 10) * wide * r, 3 + up * r]
        const c = i > 3 ? [.3, .16, .1] : [.78, .37, .22], [p, q, s, t] = [on(k, profile[i]), on(k + 1, profile[i]), on(k + 1, profile[i + 1]), on(k, profile[i + 1])]
        clay.triangle(p, s, q, flat(c).slice(1))
        clay.triangle(p, t, s, flat(c).slice(1))
      }
    }
    add(clay.mesh(), lit('clay'), { lit: true, casts: true })
  }

  // ---------------------------------------------------------------- what grows
  // The Garden's grass sways in a breeze of its own, by the fourth number of its colour. This is drawn with the same material.
  const leafy = ((app.root.findByName('Tufts') as Entity | null)?.render?.meshInstances[0].material ?? paint(0xffffff, { emissiveVertexColor: true })) as StandardMaterial
  function growth() {
    const at: number[] = [], colours: number[] = [], order: number[] = []
    const put = (x: number, y: number, z: number, c: Colour, light: number, sun: number) => {
      at.push(x * metres, z * metres, y * metres)
      for (let k = 0; k < 3; k++) colours.push(255 * Math.min(1, c[k] * light * (skyLight[k] + sunLight[k] * sun * .8) / 2) ** (1 / 2.2))
      colours.push(255 * Math.max(0, Math.min(1, z * metres / .25)))
      return at.length / 3 - 1
    }
    /** One blade, bent over and coming to a point, dark at the foot; the sun comes through its tip. Fewer `joints` will do where only its top
     *  is seen. Returns where the tip is. */
    function blade(x: number, y: number, high: number, wide: number, c: Colour, sun: number, over = high * (.12 + .5 * random() ** 2), joints = 3) {
      const lean = random() * 6.283, turn = random() * Math.PI, ox = Math.cos(lean) * over, oy = Math.sin(lean) * over, dx = Math.cos(turn) * wide / 2, dy = Math.sin(turn) * wide / 2, v: number[] = []
      for (const [along, up, w, light] of [[0, 0, .8, .16], [.12, .4, 1, .5], [.45, .76, .72, .92]].filter((_, i) => i < joints)) for (const side of [-1, 1]) v.push(put(x + ox * along + dx * side * w, y + oy * along + dy * side * w, high * up, c, light, sun))
      v.push(put(x + ox, y + oy, high * .97, c, 1.35, sun))
      for (let k = 0; k + 2 < v.length; k++) order.push(v[k], v[k + 1], v[k + 2])
      return [x + ox, y + oy, high * .97]
    }
    /** A bloom at the top of a stem, facing up and a little to one side. */
    function bloom([x, y, z]: number[], petals: number, size: number, c: Colour, heart: Colour, thin: number) {
      const tilt = (random() - .5) * 1.5, facing = random() * 6.283, c0 = Math.cos(facing), s0 = Math.sin(facing)
      const spot = (angle: number, r: number, lift: number) => { const u = Math.cos(angle) * r, w = Math.sin(angle) * r, up = u * Math.sin(tilt) + lift; return [x + c0 * u * Math.cos(tilt) - s0 * w, y + s0 * u * Math.cos(tilt) + c0 * w, z + up] as const }
      const middle = put(x, y, z, heart, .8, .9)
      for (let k = 0; k < petals; k++) {
        const angle = k * 6.283 / petals, half = Math.PI / petals * thin, shade = .82 + .3 * random()
        const [l, m, r] = [spot(angle - half, size * .72, size * .16), spot(angle, size, size * .3), spot(angle + half, size * .72, size * .16)].map(p => put(...p, c, shade, .85))
        order.push(middle, l, m, middle, m, r)
      }
      const ring = Array.from({ length: 6 }, (_, k) => put(...spot(k * 1.047, size * .24, size * .1), heart, 1, .9)), top = put(...spot(0, 0, size * .2), heart, 1.15, 1)
      for (let k = 0; k < 6; k++) order.push(top, ring[k], ring[(k + 1) % 6])
    }
    const mesh = () => {
      const made = new Mesh(app.graphicsDevice)
      made.setPositions(at)
      made.setColors32(colours)
      made.setIndices(order)
      made.update()
      return made
    }
    return { put, blade, bloom, mesh, order }
  }
  const greens: Colour[] = [[.24, .42, .075], [.17, .34, .055], [.32, .47, .11], [.13, .28, .05], [.40, .46, .16]], straw: Colour[] = [[.62, .52, .24], [.70, .58, .30], [.50, .46, .20]]
  // Poppies, cornflowers, daisies and buttercups: how many petals, how big, their colour, their heart's and how full each petal is.
  const flowers: [number, number, Colour, Colour, number][] = [[5, 7.5, [.85, .07, .03], [.05, .03, .04], 1.25], [9, 5.6, [.16, .25, .85], [.12, .08, .35], .8], [12, 6.4, [.95, .94, .88], [.95, .62, .06], .7], [5, 4.6, [.98, .74, .05], [.85, .5, .03], 1.2]]
  // In lengths that are left out when they are not in view. Thickest at the edge of the road.
  for (let x = from; x < to; x += 650) for (const side of [-1, 1]) {
    const grass = growth()
    for (let i = 0; i < 2300; i++) {
      const deep = random() ** 1.9, y = side * (half + 5 + deep * 540), at = x + random() * 650
      // The patio is open to the road, so that what happens on it can be seen.
      if (paved(at, y, 10) || side < 0 && at > patio.x0 - 30 && at < patio.x1 + 10 && y > patio.near) continue
      const front = deep < .025, high = (72 + 78 * random()) * (front ? .35 + .4 * random() : 1), sun = (front ? .5 : .62) + .38 * random(), dry = random() < .2
      const tip = grass.blade(at, y, high, 2.6 + 2.6 * random() + deep * 8, dry ? pick(straw) : pick(greens), sun, undefined, deep < .15 ? 3 : deep < .5 ? 2 : 1)
      if (deep < .5 && random() < .05) grass.bloom(tip, ...pick(flowers))
    }
    // Short grass over the edge of what is mown, so that the road has no hard side.
    for (let i = 0; i < 420; i++) { const at = x + random() * 650, y = side * (half + 12 - 16 * random() ** 2); if (!paved(at, y, 4)) grass.blade(at, y, 9 + 15 * random(), 2 + random(), pick(greens), .7, undefined, 2) }
    add(grass.mesh(), leafy)
  }
  {
    // Tufts all round the patio, and out of the joints; and what is planted in the pots.
    const grass = growth(), { x0, x1, near, far } = patio
    for (let i = 0; i < 900; i++) {
      const along = random(), edge = i % 4, out = 7 * random() - 1, x = edge < 2 ? x0 + along * (x1 - x0) : edge === 2 ? x0 - out : x1 + out, y = edge === 0 ? near + out : edge === 1 ? far - out : near + along * (far - near)
      grass.blade(x, y, edge ? 14 + 26 * random() : 7 + 9 * random(), 2 + 1.2 * random(), pick(greens), .75)
    }
    for (let i = 0; i < 90; i++) grass.blade(x0 + random() * (x1 - x0), near - Math.floor(random() * 5) * (near - far) / 4, 3 + 5 * random(), 1.6, pick(greens), .7)
    for (const [px, py, r, flower] of [[x1 - 74, far + 70, 40, 0], [x1 - 158, far + 52, 27, 2]]) for (let i = 0; i < 110; i++) {
      const angle = random() * 6.283, away = r * .85 * Math.sqrt(random()), tip = grass.blade(px + Math.cos(angle) * away, py + Math.sin(angle) * away, r * 1.5 + r * (.7 + 1.1 * random()), 4 + 3 * random(), pick(greens), .85, r * .5 * random())
      if (i % 5 === 0) grass.bloom(tip, ...flowers[flower])
    }
    add(grass.mesh(), leafy)
  }
  {
    // A hedge and trees at the bottom of the garden: heaps of leaves, lit from where the sun is, and paler the further off.
    const trees = growth()
    const heap = (x: number, y: number, wide: number, high: number, far: number) => {
      const c = [.15 + .1 * random() + .16 * far, .29 + .08 * random() + .13 * far, .07 + .15 * far]
      for (let i = 0; i < 150; i++) {
        const angle = random() * 6.283, up = random(), ring = Math.sqrt(1 - up * up), nx = Math.cos(angle) * ring, ny = Math.sin(angle) * ring, r = .86 + .2 * random(), sun = Math.max(0, .55 * nx + .7 * up - .4 * ny)
        const p = [x + nx * wide * r, y + ny * wide * r, up * high * r], size = wide * (.13 + .13 * random()), v = [0, 1, 2].map(k => { const a = angle + k * 2.1 + random(); return trees.put(p[0] - ny * Math.cos(a) * size, p[1] + nx * Math.cos(a) * size, Math.max(0, p[2] + Math.sin(a) * size), c, .5 + .5 * up, sun) })
        trees.order.push(...v)
      }
      // What is behind the leaves.
      const back = Array.from({ length: 9 }, (_, k) => { const a = k * Math.PI / 8; return trees.put(x + (Math.abs(y) > 1000 ? Math.cos(a) * wide * .9 : 0), y + (Math.abs(y) > 1000 ? 0 : Math.cos(a) * wide * .9), Math.sin(a) * high * .9, c, .5, .1) })
      for (let k = 1; k < 8; k++) trees.order.push(back[0], back[k], back[k + 1])
    }
    for (const side of [-1, 1]) for (let x = from; x < to + 700; x += 210) heap(x + 90 * random(), side * (1250 + 200 * random()), 190 + 90 * random(), (random() < .25 ? 430 : 230) + 90 * random(), .35)
    for (let y = -950; y < 1000; y += 170) heap(to + 900 + 160 * random(), y, 170 + 90 * random(), 230 + 210 * random(), .6)
    // More long grass between here and there, broad and few.
    for (let i = 0; i < 2600; i++) { const side = i % 2 ? 1 : -1, y = side * (half + 480 + 620 * random()), x = from + random() * (to - from + 500); trees.blade(x, y, 90 + 70 * random(), 26 + 18 * random(), random() < .3 ? pick(straw) : pick(greens), .85) }
    for (let i = 0; i < 260; i++) trees.blade(to + 60 * random(), (random() - .5) * 2 * (half + 40), 80 + 70 * random(), 6 + 5 * random(), pick(greens), .85)
    add(trees.mesh(), leafy)
  }

  // ---------------------------------------------------------------- the sky, which stays round the camera
  const dome = new Entity('Sky', app)
  {
    const at: number[] = [], colours: number[] = [], order: number[] = [], around = 24, bands: [number, Colour][] = [[-.06, [.93, .84, .62]], [.02, [.93, .84, .62]], [.12, [.86, .83, .70]], [.32, [.60, .72, .76]], [.65, [.36, .55, .70]], [1, [.26, .45, .64]]]
    for (const [up, c] of bands) for (let k = 0; k < around; k++) {
      const a = k * 2 * Math.PI / around, wide = Math.sqrt(1 - up * up) * 9000
      // Paler towards the sun.
      const sun = .5 + .5 * Math.cos(a + .61)
      at.push(Math.cos(a) * wide * metres, up * 9000 * metres, Math.sin(a) * wide * metres)
      colours.push(...c.map((v, i) => v + (1 - v) * .28 * sun * [1, .8, .4][i]), 1)
    }
    for (let b = 0; b + 1 < bands.length; b++) for (let k = 0; k < around; k++) { const p = b * around + k, q = b * around + (k + 1) % around; order.push(p, q, p + around, q, q + around, p + around) }
    const mesh = new Mesh(app.graphicsDevice)
    mesh.setPositions(at)
    mesh.setNormals(at.map((_, i) => Number(i % 3 === 1)))
    mesh.setColors(colours)
    mesh.setIndices(order)
    mesh.update()
    dome.addComponent('render', { meshInstances: [new MeshInstance(mesh, paint(0xffffff, { emissive: new Color(1, 1, 1), emissiveVertexColor: true }))], castShadows: false, receiveShadows: false })
    root.addChild(dome)
  }
  // Bunting: the same as the Garden's, along a road that is straight, with its poles clear of where the small car goes.
  const gap = 24, n = Math.floor((to - from - 200) / gap)
  finalDay(app, metres, { n, finishSample: 0, pose: (k: number) => ({ x: from + 60 + k * gap, y: 0, z: 0, heading: 0 }) } as unknown as GarageCourse, [n, n], { finish: false, off: half + 8, on: root })

  // ---------------------------------------------------------------- the banner, in pieces
  const box = (material: StandardMaterial, size: Vec3, at: Vec3, on = root) => {
    const node = new Entity('Banner', app)
    node.addComponent('render', { type: 'box', material, castShadows: on !== root, receiveShadows: false })
    node.setLocalScale(size.x * metres, size.z * metres, size.y * metres)
    node.setLocalPosition(at.x * metres, at.z * metres, at.y * metres)
    on.addChild(node)
    return node
  }
  const cloth = (colour: number) => { const c = new Color().fromString('#' + colour.toString(16).padStart(6, '0')); return paint(0, { useLighting: true, emissive: Color.BLACK, diffuse: c, gloss: .2, specular: new Color(.03, .03, .03) }) }
  const white = cloth(0xf3ead2), ink = cloth(0x1b1712), wood = cloth(0xc9ab7c), bits: { node: Entity; at: Vec3; way: Vec3; spin: Vec3 }[] = []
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
  // The mower's own smoke, once it has choked.
  const fumes = Array.from({ length: 12 }, (_, i) => ({ node: add(facing, greys[i % 2]), aside: random() - .5, along: random() - .5 }))
  const clippings = [paint(0x6f9a34), paint(0xa9b356)], flung = Array.from({ length: 60 }, (_, i) => ({ node: box(clippings[i % 2], new Vec3(15, 2.2, 1), new Vec3(0, 0, -500)), way: new Vec3(260 * random() - 40, 210 * (random() - .25), 170 + 260 * random()), born: random() * 1.1, spin: random() * 900 }))
  const mirror = box(paint(0xc8202a), new Vec3(5, 7, 5), new Vec3(straight.little.x + 520, 62, 2.5)), beams = [-9, 9].map(aside => ({ aside, node: add(facing, puff(0xfff3c0, .95)) }))
  // A soft shadow under each car.
  const shades = Array.from({ length: 3 }, () => add(facing, puff(0x0a1004, .5)))
  const spot = new Vec3()
  const turned = (node: Entity, camera: Entity) => node.setRotation(camera.getRotation())
  root.enabled = false

  /** `struck` and `broken` are s since the mower hit Nine and went through the banner, under 0 before. */
  function draw(camera: Entity, seconds: number, little: Stand, nine: Stand, { struck = -1, broken = -1, looking = false, ace = -9999, engine = 0 } = {}) {
    dome.setPosition(camera.getPosition())
    for (const [i, at] of [nine, little, { x: ace, y: 26, z: 0, heading: 0 }].entries()) {
      shades[i].setLocalPosition(at.x * metres, (1.2 + i * .1 + (paved(at.x, at.y) ? 3 : 0)) * metres, at.y * metres)
      shades[i].setLocalEulerAngles(-90, 0, 0)
      shades[i].rotate(0, -at.heading * 180 / Math.PI, 0)
      shades[i].setLocalScale(74 * metres, 46 * metres, 1)
      shades[i].enabled = at.z < 30 && (Math.abs(at.y) < half + 30 || paved(at.x, at.y))
    }
    for (const [i, { node, aside, along }] of smoke.entries()) {
      // Less of it once the car has been shoved clear, so that what is behind can be seen.
      node.enabled = struck < 1 || i % 3 === 0
      const age = (seconds * .42 + i / smoke.length) % 1, wide = 16 + 74 * age, nose = 15
      node.setPosition((meadowAt.x + little.x + Math.cos(little.heading) * nose + along * 40 * age + 34 * age * age) * metres, (little.z + 16 + 120 * age) * metres, (meadowAt.y + little.y + Math.sin(little.heading) * nose + aside * 46 * age) * metres)
      const size = wide * metres * Math.min(1, age * 6) * (1 - age ** 5)
      node.setLocalScale(size, size, size)
      turned(node, camera)
    }
    for (const [i, { node, aside, along }] of fumes.entries()) {
      const age = (seconds * .36 + i / fumes.length) % 1, t = Math.max(0, broken - .3 - age)
      node.enabled = broken > .3 && t > 0
      if (!node.enabled) continue
      const size = (50 + 190 * age) * metres * Math.min(1, age * 5) * (1 - age ** 4)
      node.setLocalPosition((engine + along * 90 * age + 60 * age * age) * metres, (215 + 260 * age) * metres, (18 + aside * 110 * age) * metres)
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
