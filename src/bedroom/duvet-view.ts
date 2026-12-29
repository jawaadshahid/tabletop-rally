// Draws the duvet: a cloth laid over whoever is asleep (sleeper.ts), hanging over the bed's sides and foot, and lying down the heap
// of clothes to the floor. It is made again whenever they move, from the same heights that cars drive on.
import { Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES } from 'playcanvas'
import type { AppBase, StandardMaterial } from 'playcanvas'
import { tentOver } from './sleeper.ts'
import type { BedSpec, Duvet, Limb } from './sleeper.ts'

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
/** Towards the window's light, on the plan: x, y and up. As `toSun` in art/bedroom/build-bedroom.mjs. */
const sun = [.25, -.74, .62]
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
/** How many squares across the bed and along it, how many more hang over each edge, and how far down those hang, in units. */
const across = 64, along = 88, over = 6, hangs = 78, round = 13
/** The duvet is this thick, and its cover's pattern repeats this often. */
const thick = 5.5, repeat = 1.44 * 545
/** Down the heap: squares across and along. */
const spilt = { across: 20, along: 72 }
/** Each side of that the cloth goes on: over the rolled edge that keeps cars on it, and down to the floor. How far out each further square is, in units. */
const skirt = [8, 18, 32, 50, 72, 98, 126, 154]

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
  // The engine looks for colours in a mesh when it is given to an instance, so all of its corners' streams are there from the start.
  mesh.setPositions(positions)
  mesh.setNormals(normals)
  mesh.setUvs(0, uvs)
  mesh.setColors32(colours)
  mesh.update(PRIMITIVE_TRIANGLES)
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

/** Where a spot on the plan is on the cloth beyond the foot of the bed, as that is laid: how far across from its left edge and how far down it, 0 to 1 each. Its two
 *  ends are not square to its sides, so this takes a few steps to find. */
function onSpill({ spill: [a, b, c, d] }: BedSpec, x: number, y: number) {
  let s = .5, t = .5
  for (let k = 0; k < 6; k++) {
    const at = [0, 1].map(i => (a[i] * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t)
    const [sx, sy] = [0, 1].map(i => (b[i] - a[i]) * (1 - t) + (c[i] - d[i]) * t), [tx, ty] = [0, 1].map(i => (d[i] - a[i]) * (1 - s) + (c[i] - b[i]) * s), det = sx * ty - sy * tx, dx = x - at[0], dy = y - at[1]
    s += (dx * ty - dy * tx) / det
    t += (dy * sx - dx * sy) / det
  }
  return s > -.03 && s < 1.03 && t > -.02 && t < 1.12 ? { s, t: Math.max(0, t) } : undefined
}

/** `metres` is how long a unit is in the engine. The cloths take `material`, and fade as it does. */
export function duvetView(app: AppBase, bed: BedSpec, material: StandardMaterial, metres: number, road?: { points: readonly (readonly number[])[]; edges: readonly number[]; tape: StandardMaterial }) {
  const wide = bed.x1 - bed.x0, nx = across + 1 + 2 * over, ny = along + 2 + over
  const main = cloth(app, material, 'Duvet', nx, ny, metres), spill = cloth(app, material, 'Duvet on the floor', spilt.across + 1 + 2 * skirt.length, spilt.along + 4, metres)
  // Soft swells that are the cloth's own: they go where it goes. The finer folds are in its picture (art/bedroom/make_textures.py).
  const crease = (u: number, v: number) => 1.7 * Math.sin(u * .026 + 1.7 * Math.sin(v * .019)) * Math.sin(v * .023 + 1.3 * Math.sin(u * .013)) + .8 * Math.sin((u + v) * .052 + 2 * Math.sin(v * .011))
  /** Round an edge and down: how far out from the edge, and how far down, for cloth this far past it. */
  const hung = (past: number) => { const turn = Math.min(past / round, Math.PI / 2); return [round * Math.sin(turn), round * (1 - Math.cos(turn)) + Math.max(0, past - round * Math.PI / 2)] }
  let shown = ''
  const [a, b, c, d] = bed.spill, far = Math.hypot((c[0] + d[0] - a[0] - b[0]) / 2, (c[1] + d[1] - a[1] - b[1]) / 2)
  // Where it comes off the heap on to the floor: the heap ends this far down, as art/bedroom/build-bedroom.mjs lays it.
  const heap = .8
  /** How high the top of the cloth is over a spot on the bed, wherever its top edge is. */
  const onBed = ({ slid, pose }: Duvet, limbs: Limb[], time: number, x: number, y: number) => {
    const rim = Math.min(x - bed.x0, bed.x1 - x) / 30
    const z = bed.z + tentOver(limbs, x, y) * smooth(rim + .35) + thick + crease(x - slid[0], y - slid[1]) * smooth(rim * .6) * smooth((bed.y1 - y) / 40)
    return pose.stir ? z + pose.stir * 2.2 * Math.sin(time * 46 + x * .06 + y * .04) * smooth((z - bed.z - 14) / 30) : z
  }
  /** And over a spot this far down the heap. */
  const onHeap = ({ slid }: Duvet, limbs: Limb[], x: number, y: number, t: number) => {
    const close = 1 - smooth(t * far / 90), near = close && tentOver(limbs, clamp(x, bed.x0, bed.x1), bed.y1) * close
    const ruck = [.36, .72].reduce((sum, where) => sum + 9 * Math.exp(-(((t * far - where * far - slid[1]) / 30) ** 2)), 0) * smooth(t * far / 60) * smooth((1 - t) * far / 60)
    return bed.z * Math.max(0, 1 - t / heap) + near + ruck + thick + crease(x - slid[0], y - slid[1]) * .8
  }
  const marks = road && markings(app, bed, road, metres)

  /** `shiver` is the twitch before they move, 0 to 1, and `time` what makes it tremble. */
  function draw(duvet: Duvet, time: number, under: Limb[] = []) {
    const { hem, slid, pose } = duvet, shiver = pose.stir, limbs = [...duvet.limbs, ...under]
    const key = [pose.side, pose.knee, pose.up, shiver ? time : 0].join()
    if (key === shown) return
    shown = key
    const long = bed.y1 - hem
    main.lay((i, j, out, at) => {
      // Across: over the left edge, the bed, over the right edge. Along: the folded edge at the top, the bed, over its foot.
      const side = i < over ? i - over : i > over + across ? i - over - across : 0, x = bed.x0 + wide * clamp((i - over) / across)
      const row = Math.max(0, j - 1), foot = row > along ? row - along : 0, y = hem + long * clamp(row / along)
      const z = onBed(duvet, limbs, time, x, y)
      // Its top edge is doubled back on itself: a soft roll, and under it the cloth goes down to the sheet.
      const fold = 6 * Math.exp(-(((y - hem - 9) / 16) ** 2))
      const [outX, downX] = hung(Math.abs(side) * hangs / over), [outY, downY] = hung(foot * hangs / over)
      // What hangs is gathered into flutes, deeper the further down, and no two the same; and its edge is not quite level.
      const low = Math.max(Math.abs(side), foot) / over, run = (side ? y - slid[1] : x - slid[0]) * .055, flute = low * (7 * Math.sin(run + 1.6 * Math.sin(run * .37)) + 3 * Math.sin(run * 2.3 + 1))
      out[at] = x + Math.sign(side) * (outX + (side ? flute + 5 * low : 0))
      // Where it runs on down the heap nothing hangs: that part is tucked straight down behind.
      const runs = foot ? smooth((x - a[0] + 14) / 20) * smooth((b[0] + 14 - x) / 20) : 0
      out[at + 1] = j === 0 ? hem + 3 : y + (outY + (foot && !side ? flute + 5 * low : 0)) * (1 - runs) - 6 * runs
      out[at + 2] = j === 0 ? bed.z + .8 : Math.max(z + fold - downX - downY + low * low * 8 * Math.sin(run * .6 + 2), bed.z - hangs) - 16 * runs
      const k = (j * nx + i) * 2
      main.uvs[k] = (x + side * hangs / over - slid[0]) / repeat
      main.uvs[k + 1] = (y + foot * hangs / over - slid[1]) / repeat
    })
    // Down the heap: from the two corners on the bed's edge to the two on the floor, as far as the duvet reaches when it is pulled up.
    const reach = 1 + slid[1] / far
    const wideAt = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / wideAt, uy = (b[1] - a[1]) / wideAt
    spill.lay((i, j, out, at) => {
      const n = skirt.length, side = i < n ? -1 : i > n + spilt.across ? 1 : 0, past = side < 0 ? skirt[n - 1 - i] : side > 0 ? skirt[i - n - spilt.across - 1] : 0
      // Three more rows at the end of it lie out over the floor, where it ends in a heap of its own.
      const s = clamp((i - n) / spilt.across), row = Math.min(j, spilt.along), end = j - row, t = row / spilt.along * reach
      const cx = a[0] + (b[0] - a[0]) * s + ((d[0] - a[0]) * (1 - s) + (c[0] - b[0]) * s) * t, cy = a[1] + (b[1] - a[1]) * s + ((d[1] - a[1]) * (1 - s) + (c[1] - b[1]) * s) * t
      const top = onHeap(duvet, limbs, cx, cy, t)
      // Out to the side it goes up over the roll, then falls: steeply where it is high, and it lies out on the floor in a wavy edge.
      const wave = 1 + .16 * Math.sin(t * far * .017 + side * 1.3) + .07 * Math.sin(t * far * .031 + side * 4)
      const out2 = past * wave, fall = smooth((out2 - 14) / (44 + top * .4))
      const roll = 20 * Math.exp(-(((past - 12) / 11) ** 2)) * smooth(t * far / 40)
      // Hanging, it falls in flutes; lying on the floor, in low folds that run out from the heap.
      const flutes = 9 * fall * (1 - fall) * 4 * Math.sin(t * far * .075 + side + 1.4 * Math.sin(t * far * .023)), lies = 1.4 + 5 * fall * Math.max(0, Math.sin(t * far * .075 + side + 1.4 * Math.sin(t * far * .023))) ** 2 * (1 - smooth((past - 110) / 44))
      // Past the end: down on to the floor and out, in a scalloped edge.
      const on = end * (16 + 7 * Math.sin(s * 9 + 1)), dx = (c[0] + d[0] - a[0] - b[0]) / 2 / far, dy = (c[1] + d[1] - a[1] - b[1]) / 2 / far
      out[at] = cx + ux * side * out2 + dx * on
      out[at + 1] = cy + uy * side * out2 + dy * on
      out[at + 2] = Math.max(lies, (side ? (top + roll) * (1 - fall) + lies * fall + flutes * .5 : top) * (end ? Math.max(0, 1 - end / 2.2) : 1))
      const k = (j * (spilt.across + 1 + 2 * n) + i) * 2
      spill.uvs[k] = (cx + ux * side * past * 1.25 - slid[0]) / repeat
      spill.uvs[k + 1] = (bed.y1 + t * far + end * 18 + uy * side * past * 1.25 - slid[1]) / repeat
    })
    marks?.lay((x, y) => {
      if (y <= bed.y1) return y < hem + 2 ? bed.z + 1.2 : Math.max(bed.z + 1.2, onBed(duvet, limbs, time, x, y) + 6 * Math.exp(-(((y - hem - 9) / 16) ** 2)))
      const t = onSpill(bed, x, y)?.t
      if (t === undefined) return
      // Its last hand's breadth lies out over the floor, thinner and thinner.
      return t > reach ? t > reach + .1 ? undefined : 2 + 7 * (1 - (t - reach) / .1) : onHeap(duvet, limbs, x, y, t)
    })
  }
  return { draw, nodes: [main.node, spill.node, ...marks ? [marks.node] : []], instances: [main.instance, spill.instance] }
}

/** The road across the bed, in the same tape as on the floor (art/bedroom/tape.py): a line down each side of it and arrows along it, orange and
 *  cream. It lies on the sheet, on the duvet and down the heap, and rises and falls with whoever is under it; it stays where the road is. */
function markings(app: AppBase, bed: BedSpec, { points, edges, tape }: { points: readonly (readonly number[])[]; edges: readonly number[]; tape: StandardMaterial }, metres: number) {
  const n = points.length, places: number[] = [], uvs: number[] = [], colours: number[] = [], indices: number[] = []
  const covered = (i: number) => {
    const [x, y, z] = points[(i + n) % n]
    if (y <= bed.y1) return x > bed.x0 && x < bed.x1 && y > bed.y0 && Math.abs(z - bed.z) < 3
    const on = onSpill(bed, x, y)                                       // the road comes back this way later, over the floor
    return !!on && on.t < 1.04 && Math.abs(z - bed.z * Math.max(0, 1 - on.t / .8)) < 40
  }
  let seed = 11
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  /** A length of tape along a line, in squares short enough to follow the cloth. */
  function strip(line: [number, number][], wide: number, [r, g, b]: [number, number, number]) {
    const first = places.length / 2, along = random(), tone = .93 + .09 * random()
    let gone = 0
    line.forEach(([x, y], k) => {
      const [px, py] = line[Math.max(0, k - 1)], [qx, qy] = line[Math.min(line.length - 1, k + 1)], long = Math.hypot(qx - px, qy - py) || 1, sx = -(qy - py) / long, sy = (qx - px) / long
      if (k) gone += Math.hypot(x - line[k - 1][0], y - line[k - 1][1])
      for (const side of [-1, 0, 1]) {
        // Torn off, so no end is square.
        const rag = k === 0 || k === line.length - 1 ? (random() - .5) * 3 : 0
        places.push(x + sx * side * wide / 2 + (qx - px) / long * rag, y + sy * side * wide / 2 + (qy - py) / long * rag)
        uvs.push(along + gone * metres / .3, side * wide / 2 * metres / .3 + along)
        colours.push(r * tone, g * tone, b * tone, 255)
      }
      if (k) for (const side of [0, 1]) { const at = first + (k - 1) * 3 + side; indices.push(at, at + 3, at + 1, at + 1, at + 3, at + 4) }
    })
  }
  const orange: [number, number, number] = [242, 106, 46], cream: [number, number, number] = [246, 241, 228]
  const beside = (i: number, off: number): [number, number] => {
    const [x, y] = points[i % n], a = points[(i - 1 + n) % n], b = points[(i + 1) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [x - (b[1] - a[1]) / long * off, y + (b[0] - a[0]) / long * off]
  }
  const run = points.map((_, i) => i).filter(covered)
  // Down the heap the cloth is no wider than the road, so there its lines run a little in from the two edges of it.
  const [a, b, c, d] = bed.spill, alongside = (i: number, side: number, jog: number): [number, number] => {
    const [x, y] = points[i % n]
    if (y <= bed.y1) return beside(i, side * (edges[i] - 6 + jog))
    const t = onSpill(bed, x, y)?.t ?? 0, [p, q, r, s] = side > 0 ? [a, d, b, c] : [b, c, a, d], ex = p[0] + (q[0] - p[0]) * t, ey = p[1] + (q[1] - p[1]) * t, fx = r[0] + (s[0] - r[0]) * t, fy = r[1] + (s[1] - r[1]) * t, long = Math.hypot(fx - ex, fy - ey)
    // By its end they have come to where the floor's own lines begin.
    const [gx, gy] = beside(i, side * (edges[i] - 3.25)), floor = smooth((t - .6) / .35), ix = ex + (fx - ex) / long * (13 + jog), iy = ey + (fy - ey) / long * (13 + jog)
    return [ix + (gx - ix) * floor, iy + (gy - iy) * floor]
  }
  for (const side of [-1, 1]) for (let k = 0; k + 1 < run.length;) {
    const length = 7 + Math.floor(random() * 6), piece = run.slice(k, k + length + 1), jog = (random() - .5) * 1.4
    if (piece.length > 1) strip(piece.map(i => alongside(i, side, jog)), 6.5, orange)
    k += length
  }
  for (const i of run) if (i % 13 === 0 && covered(i + 3) && covered(i - 3)) {
    const [ax, ay] = beside(i - 1, 0), tip = beside(i + 2, 0), long = Math.hypot(tip[0] - ax, tip[1] - ay), ux = (tip[0] - ax) / long, uy = (tip[1] - ay) / long
    const point = (back: number, aside: number): [number, number] => [tip[0] - ux * back - uy * aside, tip[1] - uy * back + ux * aside]
    const line = (p: [number, number], q: [number, number], parts: number) => Array.from({ length: parts + 1 }, (_, k): [number, number] => [p[0] + (q[0] - p[0]) * k / parts, p[1] + (q[1] - p[1]) * k / parts])
    strip(line(point(58, 0), point(5, 0), 7), 8.5, cream)
    for (const aside of [-1, 1]) strip(line(point(31, aside * 28), point(-1, -aside * 2.5), 6), 8.5, cream)
  }
  const count = places.length / 2, mesh = new Mesh(app.graphicsDevice), positions = new Float32Array(count * 3), normals = new Float32Array(count * 3)
  mesh.clear(true, false, count, indices.length)
  mesh.setIndices(new Uint16Array(indices))
  mesh.setPositions(positions)
  mesh.setNormals(normals)
  mesh.setUvs(0, uvs)
  mesh.setColors32(colours)
  mesh.update(PRIMITIVE_TRIANGLES)
  const node = new Entity('Tape on the duvet', app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, tape)], castShadows: false })
  app.root.addChild(node)
  function lay(top: (x: number, y: number) => number | undefined) {
    for (let k = 0; k < count; k++) {
      const x = places[k * 2], y = places[k * 2 + 1], z = top(x, y), at = k * 3
      // Past where the duvet lies just now there is only floor.
      const here = z ?? 0, gx = z === undefined ? 0 : ((top(x + 4, y) ?? here) - here) / 4, gy = z === undefined ? 0 : ((top(x, y + 4) ?? here) - here) / 4, long = Math.hypot(gx, gy, 1)
      positions[at] = x * metres
      positions[at + 1] = (z === undefined ? .6 : here + 1.1 * long) * metres
      positions[at + 2] = y * metres
      normals[at] = -gx / long
      normals[at + 1] = 1 / long
      normals[at + 2] = -gy / long
    }
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.setColors32(colours)
    mesh.update(PRIMITIVE_TRIANGLES)
  }
  return { node, lay }
}
