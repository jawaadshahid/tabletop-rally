// Draws the duvet: a cloth laid over whoever is asleep (sleeper.ts), hanging over the bed's sides and foot, and lying down the heap
// of clothes to the floor. It is made again whenever they move, from the same heights that cars drive on.
import { Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES } from 'playcanvas'
import type { AppBase, StandardMaterial } from 'playcanvas'
import { tentOver } from './sleeper.ts'
import type { BedSpec, Duvet } from './sleeper.ts'

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
/** Towards the window's light, on the plan: x, y and up. As `toSun` in art/bedroom/build-bedroom.mjs. */
const sun = [.25, -.74, .62]
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
/** How many squares across the bed and along it, how many more hang over each edge, and how far down those hang, in units. */
const across = 64, along = 88, over = 6, hangs = 78, round = 13
/** The duvet is this thick, and its cover's pattern repeats this often. */
const thick = 5.5, repeat = .36 * 545
/** Down the heap: squares across and along. */
const spilt = { across: 12, along: 44 }
/** Each side of that the cloth goes on: over the rolled edge that keeps cars on it, and down to the floor. How far out each further square is, in units. */
const skirt = [10, 26, 50, 82, 118, 156, 190]

/** A sheet of squares whose corners are moved about: `put(i, j)` gives each corner its place (x, y on the plan, z up, in units) and where on the cloth it is. */
function cloth(app: AppBase, material: StandardMaterial, name: string, nx: number, ny: number, metres: number) {
  const mesh = new Mesh(app.graphicsDevice), count = nx * ny, positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), uvs = new Float32Array(count * 2), place = new Float32Array(count * 3), colours = new Uint8Array(count * 4).fill(255)
  const indices = new Uint16Array((nx - 1) * (ny - 1) * 6)
  for (let j = 0, k = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
    // The plan's y runs towards the player, so the engine's axes are x, z, y and the winding turns over.
    indices.set([a, c, b, b, c, d], k)
    k += 6
  }
  mesh.clear(true, false, count, indices.length)
  mesh.setIndices(indices)
  const node = new Entity(name, app), instance = new MeshInstance(mesh, material)
  node.addComponent('render', { meshInstances: [instance], castShadows: true })
  app.root.addChild(node)
  function lay(put: (i: number, j: number, out: Float32Array, at: number) => void) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const at = (j * nx + i) * 3
      put(i, j, place, at)
      positions[at] = place[at] * metres
      positions[at + 1] = place[at + 2] * metres
      positions[at + 2] = place[at + 1] * metres
    }
    // Each corner faces the way its neighbours say: across the one before and after it, each way.
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const at = (j * nx + i) * 3, l = (j * nx + Math.max(0, i - 1)) * 3, r = (j * nx + Math.min(nx - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * nx + i) * 3, d = (Math.min(ny - 1, j + 1) * nx + i) * 3
      const ax = place[r] - place[l], ay = place[r + 1] - place[l + 1], az = place[r + 2] - place[l + 2], bx = place[d] - place[u], by = place[d + 1] - place[u + 1], bz = place[d + 2] - place[u + 2]
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, long = Math.hypot(x, y, z) || 1
      normals[at] = x / long
      normals[at + 1] = z / long
      normals[at + 2] = y / long
      // Cloth has no light picture baked for it, so the folds get their own shade: darker in the valleys beside a body and on the
      // side away from the window, lighter on the tops. Without it somebody under a duvet is hard to see from straight above.
      const far = 3, l2 = (j * nx + Math.max(0, i - far)) * 3, r2 = (j * nx + Math.min(nx - 1, i + far)) * 3, u2 = (Math.max(0, j - far) * nx + i) * 3, d2 = (Math.min(ny - 1, j + far) * nx + i) * 3
      const hollow = (place[l2 + 2] + place[r2 + 2] + place[u2 + 2] + place[d2 + 2]) / 4 - place[at + 2]
      const lit = clamp((x * sun[0] + y * sun[1] + z * sun[2]) / long * 1.1 + .12)
      const shade = clamp((.6 + .4 * lit) * (1 - .42 * clamp(hollow / 7)) + .1 * clamp(-hollow / 7), .3, 1) * 255
      const c = (j * nx + i) * 4
      colours[c] = colours[c + 1] = colours[c + 2] = shade
    }
    mesh.setColors32(colours)
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.update(PRIMITIVE_TRIANGLES)
  }
  return { node, instance, lay, uvs, nx, ny }
}

/** `metres` is how long a unit is in the engine. The cloths take `material`, and fade as it does. */
export function duvetView(app: AppBase, bed: BedSpec, material: StandardMaterial, metres: number) {
  const wide = bed.x1 - bed.x0, nx = across + 1 + 2 * over, ny = along + 2 + over
  const main = cloth(app, material, 'Duvet', nx, ny, metres), spill = cloth(app, material, 'Duvet on the floor', spilt.across + 1 + 2 * skirt.length, spilt.along + 4, metres)
  // Small creases that are the cloth's own: they go where it goes.
  const crease = (u: number, v: number) => 1.5 * Math.sin(u * .033 + 1.7 * Math.sin(v * .019)) * Math.sin(v * .029 + 1.3 * Math.sin(u * .013)) + .7 * Math.sin((u + v) * .071)
  /** Round an edge and down: how far out from the edge, and how far down, for cloth this far past it. */
  const hung = (past: number) => { const turn = Math.min(past / round, Math.PI / 2); return [round * Math.sin(turn), round * (1 - Math.cos(turn)) + Math.max(0, past - round * Math.PI / 2)] }
  let shown = ''

  /** `shiver` is the twitch before they move, 0 to 1, and `time` what makes it tremble. */
  function draw(duvet: Duvet, time: number) {
    const { limbs, hem, slid, pose } = duvet, shiver = pose.stir
    const key = [pose.side, pose.knee, pose.up, shiver ? time : 0].join()
    if (key === shown) return
    shown = key
    const long = bed.y1 - hem
    main.lay((i, j, out, at) => {
      // Across: over the left edge, the bed, over the right edge. Along: the folded edge at the top, the bed, over its foot.
      const side = i < over ? i - over : i > over + across ? i - over - across : 0, x = bed.x0 + wide * clamp((i - over) / across)
      const row = Math.max(0, j - 1), foot = row > along ? row - along : 0, y = hem + long * clamp(row / along)
      const rim = Math.min(x - bed.x0, bed.x1 - x) / 30
      let z = bed.z + tentOver(limbs, x, y) * smooth(rim + .35) + thick + crease(x - slid[0], y - slid[1]) * smooth(rim * .6) * smooth((bed.y1 - y) / 40)
      if (shiver) z += shiver * 2.2 * Math.sin(time * 46 + x * .06 + y * .04) * smooth((z - bed.z - 14) / 30)
      // Its top edge is doubled back on itself: a soft roll, and under it the cloth goes down to the sheet.
      const fold = 6 * Math.exp(-(((y - hem - 9) / 16) ** 2))
      const [outX, downX] = hung(Math.abs(side) * hangs / over), [outY, downY] = hung(foot * hangs / over)
      out[at] = x + Math.sign(side) * outX
      out[at + 1] = j === 0 ? hem + 3 : y + outY
      out[at + 2] = j === 0 ? bed.z + .8 : Math.max(z + fold - downX - downY, bed.z - hangs)
      const k = (j * nx + i) * 2
      main.uvs[k] = (x + side * hangs / over - slid[0]) / repeat
      main.uvs[k + 1] = (y + foot * hangs / over - slid[1]) / repeat
    })
    // Down the heap: from the two corners on the bed's edge to the two on the floor, as far as the duvet reaches when it is pulled up.
    const [a, b, c, d] = bed.spill, far = Math.hypot((c[0] + d[0] - a[0] - b[0]) / 2, (c[1] + d[1] - a[1] - b[1]) / 2), reach = 1 + slid[1] / far
    // Where it comes off the heap on to the floor: the heap ends this far down, as art/bedroom/build-bedroom.mjs lays it.
    const heap = .8
    const wideAt = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / wideAt, uy = (b[1] - a[1]) / wideAt
    spill.lay((i, j, out, at) => {
      const n = skirt.length, side = i < n ? -1 : i > n + spilt.across ? 1 : 0, past = side < 0 ? skirt[n - 1 - i] : side > 0 ? skirt[i - n - spilt.across - 1] : 0
      // Three more rows at the end of it lie out over the floor, where it ends in a heap of its own.
      const s = clamp((i - n) / spilt.across), row = Math.min(j, spilt.along), end = j - row, t = row / spilt.along * reach
      const cx = a[0] + (b[0] - a[0]) * s + ((d[0] - a[0]) * (1 - s) + (c[0] - b[0]) * s) * t, cy = a[1] + (b[1] - a[1]) * s + ((d[1] - a[1]) * (1 - s) + (c[1] - b[1]) * s) * t
      const base = bed.z * Math.max(0, 1 - t / heap), near = tentOver(limbs, clamp(cx, bed.x0, bed.x1), bed.y1) * (1 - smooth(t * far / 90))
      const ruck = [.36, .72].reduce((sum, where) => sum + 9 * Math.exp(-(((t * far - where * far - slid[1]) / 30) ** 2)), 0) * smooth(t * far / 60) * smooth((1 - t) * far / 60)
      const top = base + near + ruck + thick + crease(cx - slid[0], cy - slid[1]) * .8
      // Out to the side it goes up over the roll, then falls: steeply where it is high, and it lies out on the floor in a wavy edge.
      const wave = 1 + .22 * Math.sin(t * far * .021 + side * 1.3) + .12 * Math.sin(t * far * .047 + side * 4)
      const out2 = past * wave, fall = smooth((out2 - 16) / (60 + top * .42))
      const roll = 20 * Math.exp(-(((past - 12) / 11) ** 2)) * smooth(t * far / 40)
      const lies = 1.2 + 2.2 * Math.abs(Math.sin(out2 * .09 + t * far * .05))                     // on the floor it still has folds
      // Past the end: down on to the floor and out, in a scalloped edge.
      const on = end * (16 + 7 * Math.sin(s * 9 + 1)), dx = (c[0] + d[0] - a[0] - b[0]) / 2 / far, dy = (c[1] + d[1] - a[1] - b[1]) / 2 / far
      out[at] = cx + ux * side * out2 + dx * on
      out[at + 1] = cy + uy * side * out2 + dy * on
      out[at + 2] = Math.max(lies, (side ? (top + roll) * (1 - fall) + lies * fall : top) * (end ? Math.max(0, 1 - end / 2.2) : 1))
      const k = (j * (spilt.across + 1 + 2 * n) + i) * 2
      spill.uvs[k] = (cx + ux * side * past * 1.25 - slid[0]) / repeat
      spill.uvs[k + 1] = (bed.y1 + t * far + end * 18 + uy * side * past * 1.25 - slid[1]) / repeat
    })
  }
  return { draw, nodes: [main.node, spill.node], instances: [main.instance, spill.instance] }
}
