// The toothpaste on the counter: one long squeeze from the tube, folded to and fro over the lane. The rope is built here, ridged as
// the nozzle leaves it, sunk where it lies and lifted where it crosses itself, with its stripes painted along it.
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, StandardMaterial, Texture, calculateNormals } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { BathroomHazards } from './hazards.ts'

const steps = 420, round = 26                            // rings along it, corners round it
const wide = .0158, high = .0108                        // metres: half as wide as it lies, and as high

/** Its path over the counter from the nozzle, in metres round the middle of the paste: rows to and fro, each row in waves. */
function path({ tube, gel }: BathroomHazards['paste'], scale: number) {
  const reach = tube.half + tube.neck, nozzle = [(tube.x + Math.cos(tube.heading) * reach - gel.x) * scale, (tube.y + Math.sin(tube.heading) * reach - gel.y) * scale]
  const a = gel.halfX * scale * .92, b = gel.halfY * scale * .92, spots: [number, number][] = [[nozzle[0] - .004, nozzle[1] + .002], [nozzle[0] + .014, nozzle[1] - .006]]
  // Four broad folds fill an oval. They lean and sag, no two alike; in two places the hand stopped, and it fell in a loop.
  const rows = 4
  for (let r = 0; r < rows; r++) {
    const v = .72 - 1.44 * r / (rows - 1), half = a * [.80, .97, .99, .74][r], way = r % 2 ? -1 : 1, bow = [.004, -.005, .006, -.003][r]
    for (let k = 0; k <= 4; k++) {
      const u = way * (-1 + k / 2), x = u * half + .003 * Math.sin(r * 4.1 + k * 2), y = b * v + bow * (1 - u * u) * 1.6 - .011 * way * u + .0022 * Math.sin(k * 2.9 + r * 5)
      spots.push([x, y])
      if ((r === 1 && k === 2) || (r === 2 && k === 1)) for (let q = 1; q < 6; q++) spots.push([x + way * .019 * Math.sin(q * 1.047), y - .019 + .019 * Math.cos(q * 1.047)])
    }
  }
  // It ends in a hook, where the tube was pulled away.
  const [x, y] = spots.at(-1)!
  spots.push([x - .018, y - .012], [x - .004, y - .024], [x + .012, y - .017])
  const out: [number, number][] = []
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1) * (spots.length - 1), k = Math.min(spots.length - 2, Math.floor(t)), f = t - k
    const [p, q, s, e] = [spots[Math.max(0, k - 1)], spots[k], spots[k + 1], spots[Math.min(spots.length - 1, k + 2)]]
    const mix = (j: 0 | 1) => .5 * (2 * q[j] + (s[j] - p[j]) * f + (2 * p[j] - 5 * q[j] + 4 * s[j] - e[j]) * f * f + (3 * q[j] - p[j] - 3 * s[j] + e[j]) * f * f * f)
    out.push([mix(0), mix(1)])
  }
  return out
}

/** Aqua gel, white and a red stripe side by side, that wander, and small pits where air was. Across: once round it. Down: along it. */
function stripes(app: AppBase) {
  const w = 256, h = 512, dots = new Uint8Array(w * h * 4)
  const random = (i: number, j: number) => { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s) }
  const soft = (x: number, y: number, nx: number, ny: number) => {
    const u = x * nx, v = y * ny, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g), r = (a: number, b: number) => random(a % nx, b % ny)
    return (r(i, j) * (1 - s) + r(i + 1, j) * s) * (1 - t) + (r(i, j + 1) * (1 - s) + r(i + 1, j + 1) * s) * t
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h, sway = .018 * Math.sin(v * 6.283 * 2) + .022 * (soft(u, v, 4, 14) - .5)
    const band = (at: number, half: number) => { const d = Math.abs(u - at - sway) - half * (.8 + .4 * soft(u, v, 3, 22)); return Math.max(0, Math.min(1, .5 - d / .030)) }
    const teal = Math.max(band(.30, .105), band(.80, .13)), red = band(.555, .036), blur = .94 + .06 * soft(u, v, 24, 60), k = (j * w + i) * 4
    const white = [226, 231, 228], colour = white.map((c, n) => (c * (1 - teal) + [66, 176, 188][n] * teal) * (1 - red) + [206, 48, 56][n] * red)
    colour.forEach((c, n) => { dots[k + n] = c * blur })
    dots[k + 3] = 255
  }
  return new Texture(app.graphicsDevice, { name: 'Toothpaste stripes', width: w, height: h, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 4, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_REPEAT, levels: [dots] })
}

export function toothpaste(app: AppBase, spec: BathroomHazards['paste'], scale: number, reflections: Texture | undefined) {
  const line = path(spec, scale), lift = new Float32Array(steps)
  const falls = .013
  // Where it runs over an earlier fold it rides up on it.
  let run = 0
  const far = line.map((p, i) => run += i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0)
  for (let i = 0; i < steps; i++) {
    lift[i] = Math.max(0, .0045 * (1 - far[i] / falls))      // it drops from the nozzle
    for (let k = 0; k < i; k++) {
      const d = Math.hypot(line[i][0] - line[k][0], line[i][1] - line[k][1]) / (1.7 * wide)
      if (far[i] - far[k] > .032 && d < 1) lift[i] = Math.max(lift[i], (lift[k] + high * .50) * (1 - d * d))
    }
  }
  for (let pass = 0; pass < 6; pass++) for (let i = 1; i < steps - 1; i++) lift[i] = (lift[i - 1] + 2 * lift[i] + lift[i + 1]) / 4

  const positions: number[] = [], uvs: number[] = [], colours: number[] = [], order: number[] = [], under: number[] = [], shades: number[] = [], flat: number[] = []
  for (let i = 0; i < steps; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(steps - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l
    const left = (far[steps - 1] - far[i]) / .016, end = Math.min(1, Math.sqrt(Math.max(0, left * (2 - Math.min(1, left)))))         // a rounded end
    const start = Math.min(1, .55 + far[i] / .03), pulse = 1 + .035 * Math.sin(far[i] * 150 + 2 * Math.sin(far[i] * 37)) + .06 * Math.sin(far[i] * 43 + 1)
    const w = wide * end * start * pulse, h = high * end * (.82 + .18 * start) * pulse + (i > steps - 14 ? .0035 * Math.sin((i - steps + 14) / 14 * Math.PI) : 0)
    for (let k = 0; k <= round; k++) {
      // From one foot over the top to the other: it bulges a little beyond where it stands.
      const t = k / round, angle = -.50 + t * (Math.PI + 1.0), ridge = 1 + .060 * Math.cos(angle * 11 + far[i] * 16) * Math.min(1, 4 * t, 4 * (1 - t))
      const across = Math.cos(angle) * w * ridge, up = Math.max(0, h * (.42 + .58 * Math.sin(angle) * ridge) - .0002)
      positions.push(line[i][0] + nx * across, lift[i] + up, line[i][1] + ny * across)
      uvs.push(t, far[i] / .22)
      // Less light reaches the foot, and the folds between two rows.
      const open = Math.min(1, .34 + .72 * Math.min(1, (up + lift[i] * .5) / (high * .78))) * 255
      colours.push(open, open * 1.0, Math.min(255, open * 1.015), 255)
    }
    for (const side of [-1, -.62, .62, 1]) {
      const out = w + (Math.abs(side) === 1 ? .0085 : -.001)
      under.push(line[i][0] + nx * Math.sign(side) * out, .0004, line[i][1] + ny * Math.sign(side) * out)
      shades.push(32, 40, 46, Math.abs(side) === 1 ? 0 : 118 * end)
    }
    if (!i) continue
    for (let k = 0; k < round; k++) { const p = (i - 1) * (round + 1) + k, q = p + round + 1; order.push(p, q, p + 1, p + 1, q, q + 1) }
    for (let k = 0; k < 3; k++) { const p = (i - 1) * 4 + k, q = p + 4; flat.push(p, q, p + 1, p + 1, q, q + 1) }
  }
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions(positions)
  mesh.setNormals(calculateNormals(positions, order))
  mesh.setUvs(0, uvs)
  mesh.setColors32(colours)
  mesh.setIndices(order)
  mesh.update()
  const paste = new StandardMaterial()
  paste.name = 'Toothpaste'
  paste.diffuseMap = stripes(app)
  paste.diffuseVertexColor = true
  paste.useMetalness = true
  paste.metalness = 0
  paste.gloss = .62
  paste.clearCoat = .55                                    // wet on top, soft beneath
  paste.clearCoatGloss = .86
  paste.emissive = new Color(.018, .024, .025)             // light goes a little way in and comes out again
  if (reflections) paste.envAtlas = reflections
  paste.update()
  const shadow = new Mesh(app.graphicsDevice)
  shadow.setPositions(under)
  shadow.setNormals(under.map((_, i) => i % 3 === 1 ? 1 : 0))
  shadow.setColors32(shades)
  shadow.setIndices(flat)
  shadow.update()
  const dim = new StandardMaterial()
  dim.name = 'Toothpaste foot'
  dim.useLighting = dim.useSkybox = false
  dim.diffuse = Color.BLACK
  dim.emissive = Color.WHITE
  dim.emissiveVertexColor = dim.opacityVertexColor = true
  dim.opacityVertexColorChannel = 'a'
  dim.blendType = BLEND_NORMAL
  dim.depthWrite = false
  dim.update()
  const node = new Entity('Toothpaste', app), foot = new Entity('Toothpaste foot', app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, paste)], castShadows: true })
  foot.addComponent('render', { meshInstances: [new MeshInstance(shadow, dim)], castShadows: false })
  node.addChild(foot)
  node.setPosition(spec.gel.x * scale, spec.gel.z * scale, spec.gel.y * scale)
  app.root.addChild(node)
  return node
}
