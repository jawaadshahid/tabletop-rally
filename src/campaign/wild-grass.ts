// What grows in the Garden's wild patch, seen from near the ground: tall grass, its flowers, and heaps of leaves for a hedge and trees; and the
// evening sky over it. The last straight (meadow.ts) and the run down the stripes (long-grass-render.ts) are both made of it.
// All of it carries its light in the colour of each corner, as the Garden's own plants do (garden-light.ts), whose material draws it.
import { CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'

/** The sky's light and the sun's on what grows: softer than in garden-look.ts, since the film's own look brightens it. */
const skyLight = [.46, .54, .62], sunLight = [1.65, 1.5, 1.0]
export type Colour = number[]

export function wildGrass(app: AppBase, metres: number, random: () => number) {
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
  type Growth = ReturnType<typeof growth>
  /** Adds a heap of leaves, `far` off from 0 to 1. */
  const heap = (trees: Growth) => (x: number, y: number, wide: number, high: number, far: number) => {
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
  return { growth, heap, greens, straw, flowers }
}

/** The sky, to be kept round the camera. */
export function skyDome(app: AppBase, metres: number, on: Entity) {
  const material = new StandardMaterial()
  Object.assign(material, { useLighting: false, useSkybox: false, useFog: false, diffuse: new Color(0, 0, 0), emissive: new Color(1, 1, 1), emissiveVertexColor: true, cull: CULLFACE_NONE })
  material.update()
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
    dome.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: false })
    on.addChild(dome)
  }
  return dome
}
