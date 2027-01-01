// Draws the duvet. It was laid as cloth in Blender over whoever is asleep, once for each way they lie (art/bedroom/duvet_sim.py): the folds, the
// tent over a raised knee and the way it hangs are real. Here it moves between those as the sleeper does, and the road's tape is
// printed on it from above, so that the lines stay where the road is while the cloth under them moves.
import { ADDRESS_CLAMP_TO_EDGE, BLEND_NORMAL, CULLFACE_BACK, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { downSpill, duvetLies, duvetOver, duvetTop, emptied, thrownOpen } from './sleeper.ts'
import type { BedSpec, Duvet, SleeperSpec } from './sleeper.ts'

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
/** The cover's pattern repeats this often, in metres: as `duvet` in art/bedroom/pieces.py. */
const repeat = 1.44
/** How many places across the bed its top edge is told at. */
export const hemPlaces = 24
/** How thick its edge is, in the game's units: half of it. */
const rolled = 9
type Road = { points: readonly (readonly number[])[]; edges: readonly number[]; tape: StandardMaterial }

/** `laid` is bedroom-duvet.bin. `metres` is how long a unit is in the engine. The cloth takes `material`, and fades as it does. */
export function duvetView(app: AppBase, bed: BedSpec, sleeper: SleeperSpec, material: StandardMaterial, metres: number, laid: ArrayBuffer, road: Road) {
  const view = new DataView(laid), headLong = view.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(laid, 4, headLong))) as { corners: number; triangles: number; poses: string[]; scale: number }
  const count = head.corners, pad = (n: number) => n + 3 & ~3
  let at = 4 + headLong
  const indices = new Uint16Array(laid.slice(at, at += head.triangles * 6))
  at = pad(at)
  const cloth = new Float32Array(laid.slice(at, at += count * 8))
  const places = head.poses.map(() => new Int16Array(laid.slice(at, at += count * 6))), open = head.poses.map(() => new Uint8Array(laid.slice(at, at += count)))
  const order = duvetLies.map(name => head.poses.indexOf(name))
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), colours = new Uint8Array(count * 4).fill(255), uvs = new Float32Array(count * 2), printed = new Float32Array(count * 2), plan = new Float32Array(count * 3)
  for (let k = 0; k < count; k++) { uvs[k * 2] = cloth[k * 2] / repeat; uvs[k * 2 + 1] = cloth[k * 2 + 1] / repeat }
  // What the road's tape is printed over: the bed and the heap beyond its foot.
  const [, , c, d] = bed.spill, print = { x0: bed.x0 - 30, y0: bed.y0 - 10, x1: Math.max(c[0], d[0]) + 60, y1: Math.max(c[1], d[1]) + 60 }
  const mesh = new Mesh(app.graphicsDevice)
  mesh.clear(true, false, count, indices.length)
  mesh.setIndices(indices)
  const send = () => {
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.setUvs(1, printed)
    mesh.setColors32(colours)
    mesh.update(PRIMITIVE_TRIANGLES)
  }
  send()                                                            // the engine looks for a mesh's colours when it is given to an instance
  const node = new Entity('Duvet', app), instance = new MeshInstance(mesh, material)
  node.addComponent('render', { meshInstances: [instance], castShadows: true })
  app.root.addChild(node)
  // It is stuffed right to its edge: a soft roll of the same cloth all the way round, which gives it its thickness.
  const rim: number[] = []
  {
    const seen = new Map<number, number>(), key = (a: number, b: number) => a * 65536 + b
    for (let k = 0; k < indices.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) seen.set(key(indices[k + a], indices[k + b]), 1)
    const next = new Map<number, number>()
    for (const edge of seen.keys()) { const a = Math.floor(edge / 65536), b = edge % 65536; if (!seen.has(key(b, a))) next.set(a, b) }
    for (let at = next.keys().next().value!; next.has(at);) { rim.push(at); const to = next.get(at)!; next.delete(at); at = to }
  }
  const round = 8, cord = new Mesh(app.graphicsDevice), cordAt = new Float32Array(rim.length * round * 3), cordOut = new Float32Array(rim.length * round * 3), piping = new StandardMaterial()
  {
    const order: number[] = []
    rim.forEach((_, i) => { for (let k = 0; k < round; k++) { const a = i * round + k, b = i * round + (k + 1) % round, c = (i + 1) % rim.length * round + k, d = (i + 1) % rim.length * round + (k + 1) % round; order.push(a, b, c, b, d, c) } })
    cord.clear(true, false, rim.length * round, order.length)
    cord.setIndices(order)
    cord.setPositions(cordAt)
    cord.setNormals(cordOut)
    cord.update()
    Object.assign(piping, { diffuse: new Color(.20, .265, .345), gloss: .08, useMetalness: true, metalness: 0, cull: CULLFACE_NONE })
    piping.update()
  }
  const edging = new Entity('Duvet piping', app)
  edging.addComponent('render', { meshInstances: [new MeshInstance(cord, piping)], castShadows: false })
  app.root.addChild(edging)
  function pipe() {
    const n = rim.length
    for (let i = 0; i < n; i++) {
      const p = rim[i] * 3, a = rim[(i + n - 1) % n] * 3, b = rim[(i + 1) % n] * 3
      let thick = rolled * metres * (.86 + .14 * Math.sin(i * .37) * Math.sin(i * .13 + 1)), tx = positions[b] - positions[a], ty = positions[b + 1] - positions[a + 1], tz = positions[b + 2] - positions[a + 2]
      const l = Math.hypot(tx, ty, tz) || 1
      tx /= l; ty /= l; tz /= l
      const ux = normals[p], uy = normals[p + 1], uz = normals[p + 2], sx = ty * uz - tz * uy, sy = tz * ux - tx * uz, sz = tx * uy - ty * ux
      for (let k = 0; k < round; k++) {
        const c = Math.cos(k * 2 * Math.PI / round), s = Math.sin(k * 2 * Math.PI / round), q = (i * round + k) * 3
        for (const [j, out] of [sx * c + ux * s, sy * c + uy * s, sz * c + uz * s].entries()) { cordAt[q + j] = positions[p + j] + out * thick; cordOut[q + j] = out }
      }
    }
    cord.setPositions(cordAt)
    cord.setNormals(cordOut)
    cord.update()
  }
  const tape = taped(app, bed, road, print, metres), stuck = new Entity('Tape on the duvet', app)
  stuck.addComponent('render', { meshInstances: [new MeshInstance(mesh, tape.onCloth)], castShadows: false })
  app.root.addChild(stuck)

  // Its top edge, told as how far down the bed it lies at each of so many places across: sleeper-model.ts leaves out what is under it.
  const top = Array.from({ length: count }, (_, k) => k).filter(k => cloth[k * 2 + 1] < .001).sort((a, b) => cloth[a * 2] - cloth[b * 2]), hem = new Float32Array(hemPlaces)
  function edge() {
    for (let i = 0; i < hemPlaces; i++) {
      const x = bed.x0 + (bed.x1 - bed.x0) * i / (hemPlaces - 1)
      let best = Infinity
      for (const k of top) { const off = Math.abs(plan[k * 3] - x); if (off < best) { best = off; hem[i] = plan[k * 3 + 1] * metres } }
    }
  }
  let shown = ''
  type Pressing = { x: number; y: number; z: number; heading: number; pitch?: number; roll?: number; wreck?: unknown }
  let pressed = false
  /** It gives under a car: whatever of it would stand higher than the car's wheels there is pressed down to them, so that no car is ever in it. */
  function press(cars: readonly (Pressing | undefined)[]) {
    let any = false
    for (const car of cars) {
      if (!car || car.x < bed.x0 - 60 || car.x > print.x1 + 260 || car.y < bed.y0 || car.y > print.y1 + 120) continue
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading), nose = Math.tan(car.pitch ?? 0), lean = Math.tan(car.roll ?? 0)
      for (let p = 0; p < count * 3; p += 3) {
        const dx = plan[p] - car.x, dy = plan[p + 1] - car.y
        if (dx > 62 || dx < -62 || dy > 62 || dy < -62) continue
        const along = dx * cos + dy * sin, across = dy * cos - dx * sin, out = Math.max(0, Math.abs(along) - 21, Math.abs(across) - 12)
        const most = car.z + clamp(along, -21, 21) * nose - clamp(across, -12, 12) * lean - 1.2 + out * out * .045 + out * .35
        // Only what it is on: not a duvet that is far over its head, as when it drives under the bed.
        if (plan[p + 2] <= most || plan[p + 2] > car.z + 75) continue
        plan[p + 2] = most
        positions[p + 1] = most * metres
        any = true
      }
    }
    return any
  }
  type Joint = { x: number; y: number; z: number }
  /** An arm that moves under it lifts it: it lies over the arm as far as its top edge, and there the arm comes out. */
  function over({ shoulder, elbow, wrist, hand, reach }: Record<'shoulder' | 'elbow' | 'wrist' | 'hand', Joint> & { reach: number }) {
    const share = smooth(reach / .12)
    for (const [a, b, thick] of [[shoulder, elbow, 27], [elbow, wrist, 22], [wrist, hand, 16]] as const) {
      const dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy || 1, wide = 88
      const x0 = Math.min(a.x, b.x) - wide, x1 = Math.max(a.x, b.x) + wide, y0 = Math.min(a.y, b.y) - wide, y1 = Math.max(a.y, b.y) + wide
      for (let p = 0; p < count * 3; p += 3) {
        const x = plan[p], y = plan[p + 1]
        if (x < x0 || x > x1 || y < y0 || y > y1 || plan[p + 2] < bed.z - 6) continue
        const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / long), off = Math.hypot(x - a.x - dx * t, y - a.y - dy * t)
        if (off >= wide) continue
        const rise = (a.z + (b.z - a.z) * t + thick - bed.z) * smooth((wide - off) / (wide - 20)) + bed.z - plan[p + 2]
        if (rise <= 0) continue
        plan[p + 2] += rise * share
        positions[p + 1] = plan[p + 2] * metres
      }
    }
  }
  /** `time` is what makes it tremble before they move, and rise and fall as they breathe. */
  function draw(duvet: Duvet, time: number, cars: readonly (Pressing | undefined)[] = [], arm?: Parameters<typeof over>[0]) {
    const { shares, pose } = duvet, shiver = pose.stir, breath = Math.sin(time * 1.9)
    const key = shares.map(share => share.toFixed(4)).join() + (duvet.flat ?? 0).toFixed(3) + (duvet.open ?? 0).toFixed(4) + (shiver ? time : Math.round(breath * 12)) + (arm?.reach ?? 0).toFixed(4)
    const near = cars.some(car => car && car.x > bed.x0 - 60 && car.x < print.x1 + 260 && car.y > bed.y0 && car.y < print.y1 + 120)
    if (key === shown && !near && !pressed) return
    shown = key
    const live = shares.map((share, n) => ({ share, from: places[order[n]], light: open[order[n]] })).filter(({ share }) => share > .0005), scale = 1 / head.scale
    const chestX = sleeper.x + pose.side * 30, chestY = (sleeper.shoulders + sleeper.hips) / 2
    for (let k = 0, p = 0; k < count; k++, p += 3) {
      let x = 0, y = 0, z = 0, light = 0
      for (const { share, from, light: lit } of live) { x += share * from[p]; y += share * from[p + 1]; z += share * from[p + 2]; light += share * lit[k] }
      x *= scale; y *= scale; z *= scale
      if (duvet.flat && z > bed.z) z = bed.z + (z - bed.z) * emptied(bed, duvet, y)
      // Their chest rises and falls under it; and before they move, it trembles where it lies on them.
      const dx = (x - chestX) / 150, dy = (y - chestY) / 170, over = z - bed.z
      if (over > 20 && !duvet.flat) z += breath * 2.4 * Math.exp(-dx * dx - dy * dy)
      if (shiver && over > 14) z += shiver * 2 * Math.sin(time * 46 + x * .06 + y * .04) * smooth((over - 14) / 30)
      // The tape stays where it is stuck, wherever the cloth goes.
      printed[k * 2] = (x - print.x0) / (print.x1 - print.x0)
      printed[k * 2 + 1] = (y - print.y0) / (print.y1 - print.y0)
      if (duvet.open) {
        const to = thrownOpen(bed, sleeper, duvet.hem, duvet.open, x, y)
        if (to.up || to.y !== y) {
          // On whatever it comes down on; its two sides go on hanging over the bed's, outside what hangs there already.
          const hung = Math.min(0, z - bed.z), side = hung < -4 ? x < (bed.x0 + bed.x1) / 2 ? -1 : 1 : 0
          x = to.x + side * Math.min(13, to.up * .4)
          y = to.y
          z = Math.max(bed.z + duvetOver(bed, duvet, clamp(x, bed.x0 + 1, bed.x1 - 1), Math.min(y, bed.y1 - 1)) + hung * .92 + to.up - to.hangs, to.hangs ? duvetTop(bed, duvet, x, y) + 12 : 0)
        }
      }
      plan[p] = x; plan[p + 1] = y; plan[p + 2] = z
      positions[p] = x * metres; positions[p + 1] = z * metres; positions[p + 2] = y * metres
      // Darker down in the folds and against the bed, as it was found to be when it was laid.
      const shade = 255 * (.42 + .58 * smooth((light / 255 - .5) / .45))
      colours[k * 4] = colours[k * 4 + 1] = colours[k * 4 + 2] = shade
    }
    if (arm && arm.reach > 0) over(arm)
    pressed = near && press(cars)
    normals.fill(0)
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k] * 3, b = indices[k + 1] * 3, c = indices[k + 2] * 3
      const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2], vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2]
      // As the file has them they face up on the plan, whose axes the engine takes in another order: so it is the other way round here.
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      for (const i of [a, b, c]) { normals[i] += nx; normals[i + 1] += ny; normals[i + 2] += nz }
    }
    for (let p = 0; p < normals.length; p += 3) {
      const long = Math.hypot(normals[p], normals[p + 1], normals[p + 2]) || 1
      normals[p] /= long; normals[p + 1] /= long; normals[p + 2] /= long
    }
    send()
    pipe()
    edge()
  }
  return { draw, hem, nodes: [node, edging, stuck, tape.node], instances: [instance] }
}

/** The road's lines and arrows over the bed and down the duvet, in the floor's tape (art/bedroom/tape.py): orange down each side and cream arrows along it.
 *  Twice over: as strips on the sheet, for where no duvet lies; and as a picture, which the cloth wears wherever it is under them. */
function taped(app: AppBase, bed: BedSpec, { points, edges, tape }: Road, print: { x0: number; y0: number; x1: number; y1: number }, metres: number) {
  const n = points.length, [a, b, c, d] = bed.spill
  /** How far across the heap a spot is, and how far down it. Its ends are not square to its sides, so this takes a few steps to find. */
  const onHeap = (x: number, y: number) => {
    let s = .5, t = .5
    for (let k = 0; k < 6; k++) {
      const here = [0, 1].map(i => (a[i] * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t)
      const [sx, sy] = [0, 1].map(i => (b[i] - a[i]) * (1 - t) + (c[i] - d[i]) * t), [tx, ty] = [0, 1].map(i => (d[i] - a[i]) * (1 - s) + (c[i] - b[i]) * s), det = sx * ty - sy * tx, dx = x - here[0], dy = y - here[1]
      s += (dx * ty - dy * tx) / det
      t += (dy * sx - dx * sy) / det
    }
    return s > -.03 && s < 1.03 && t > -.02 && t < 1.12 ? Math.max(0, t) : undefined
  }
  const covered = (i: number) => {
    const [x, y, z] = points[(i + n) % n]
    if (y <= bed.y1) return x > bed.x0 && x < bed.x1 && y > bed.y0 && Math.abs(z - bed.z) < 3
    const t = onHeap(x, y)                                              // the road comes back this way later, over the floor
    return t !== undefined && t < 1.04 && Math.abs(z - bed.z * Math.max(0, 1 - t / .8)) < 40
  }
  let seed = 11
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const beside = (i: number, off: number): [number, number] => {
    const [x, y] = points[(i + n) % n], p = points[(i - 1 + n) % n], q = points[(i + 1) % n], long = Math.hypot(q[0] - p[0], q[1] - p[1])
    return [x - (q[1] - p[1]) / long * off, y + (q[0] - p[0]) / long * off]
  }
  // Down the heap the road is as wide as the heap, so there its lines run a little in from the two edges; by its end they have come to where the floor's own begin.
  const alongside = (i: number, side: number, jog: number): [number, number] => {
    const [x, y] = points[(i + n) % n]
    if (y <= bed.y1) {
      // Over the last of the bed they swing on to the lines that go on down the heap, so that neither has a kink in it.
      const flat = beside(i, side * (edges[(i + n) % n] - 6 + jog)), near = smooth((flat[1] - bed.y1 + 230) / 230)
      if (!near) return flat
      const [p, q, r] = side > 0 ? [a, d, b] : [b, c, a], long = Math.hypot(r[0] - p[0], r[1] - p[1]), slope = (q[0] - p[0]) / (q[1] - p[1])
      return [flat[0] + (p[0] + (r[0] - p[0]) / long * (13 + jog) + (flat[1] - bed.y1) * slope - flat[0]) * near, flat[1]]
    }
    const t = onHeap(x, y) ?? 0, [p, q, r, s] = side > 0 ? [a, d, b, c] : [b, c, a, d], ex = p[0] + (q[0] - p[0]) * t, ey = p[1] + (q[1] - p[1]) * t, fx = r[0] + (s[0] - r[0]) * t, fy = r[1] + (s[1] - r[1]) * t, long = Math.hypot(fx - ex, fy - ey)
    const [gx, gy] = beside(i, side * (edges[(i + n) % n] - 3.25)), floor = smooth((t - .6) / .35), ix = ex + (fx - ex) / long * (13 + jog), iy = ey + (fy - ey) / long * (13 + jog)
    return [ix + (gx - ix) * floor, iy + (gy - iy) * floor]
  }
  // Every length of tape: a line of spots on the plan, how wide, and which of the two colours.
  const lengths: { line: [number, number][]; wide: number; ink: [number, number, number] }[] = []
  const orange: [number, number, number] = [242, 106, 46], cream: [number, number, number] = [246, 241, 228]
  const run = points.map((_, i) => i).filter(covered)
  for (const side of [-1, 1]) for (let k = 0; k + 1 < run.length;) {
    const long = 7 + Math.floor(random() * 6), piece = run.slice(k, k + long + 1), jog = (random() - .5) * 1.4
    if (piece.length > 1) lengths.push({ line: piece.map(i => alongside(i, side, jog)), wide: 6.5, ink: orange })
    k += long
  }
  for (const i of run) if (i % 13 === 0 && covered(i + 3) && covered(i - 3)) {
    const [ax, ay] = beside(i - 1, 0), tip = beside(i + 2, 0), long = Math.hypot(tip[0] - ax, tip[1] - ay), ux = (tip[0] - ax) / long, uy = (tip[1] - ay) / long
    const point = (back: number, aside: number): [number, number] => [tip[0] - ux * back - uy * aside, tip[1] - uy * back + ux * aside]
    lengths.push({ line: [point(58, 0), point(5, 0)], wide: 8.5, ink: cream })
    for (const aside of [-1, 1]) lengths.push({ line: [point(31, aside * 28), point(-1, -aside * 2.5)], wide: 8.5, ink: cream })
  }

  // On the sheet and the heap, flat: what shows wherever the duvet is not.
  const places: number[] = [], uvs: number[] = [], colours: number[] = [], indices: number[] = []
  for (const { line, wide, ink } of lengths) {
    const first = places.length / 3, along = random(), tone = .93 + .09 * random()
    let gone = 0
    line.forEach(([x, y], k) => {
      const [px, py] = line[Math.max(0, k - 1)], [qx, qy] = line[Math.min(line.length - 1, k + 1)], long = Math.hypot(qx - px, qy - py) || 1, sx = -(qy - py) / long, sy = (qx - px) / long
      if (k) gone += Math.hypot(x - line[k - 1][0], y - line[k - 1][1])
      for (const side of [-1, 1]) {
        const ex = x + sx * side * wide / 2, ey = y + sy * side * wide / 2, t = ey > bed.y1 ? onHeap(ex, ey) : undefined
        places.push(ex * metres, (ey > bed.y1 ? bed.z * Math.max(0, 1 - (t ?? 1) / .8) + .9 : bed.z + 1.2) * metres, ey * metres)
        uvs.push(along + gone * metres / .3, side * wide / 2 * metres / .3 + along)
        colours.push(ink[0] * tone, ink[1] * tone, ink[2] * tone, 255)
      }
      if (k) { const i = first + (k - 1) * 2; indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3) }
    })
  }
  const flat = new Mesh(app.graphicsDevice)
  flat.setPositions(places)
  flat.setNormals(places.map((_, k) => k % 3 === 1 ? 1 : 0))
  flat.setUvs(0, uvs)
  flat.setColors32(new Uint8Array(colours))
  flat.setIndices(indices)
  flat.update(PRIMITIVE_TRIANGLES)
  const node = new Entity('Tape on the bed', app)
  node.addComponent('render', { meshInstances: [new MeshInstance(flat, tape)], castShadows: false })
  app.root.addChild(node)

  // And the picture of the same, from straight above, for the cloth to wear.
  const dots = 2.6, canvas = document.createElement('canvas'), ink = canvas.getContext('2d')!
  canvas.width = Math.ceil((print.x1 - print.x0) / dots)
  canvas.height = Math.ceil((print.y1 - print.y0) / dots)
  ink.lineCap = 'butt'
  ink.lineJoin = 'round'
  for (const { line, wide, ink: [r, g, b] } of lengths) {
    const tone = .93 + .09 * random()
    ink.strokeStyle = `rgb(${r * tone},${g * tone},${b * tone})`
    ink.lineWidth = wide / dots
    ink.beginPath()
    line.forEach(([x, y], k) => ink[k ? 'lineTo' : 'moveTo']((x - print.x0) / dots, (y - print.y0) / dots))
    ink.stroke()
  }
  const picture = new Texture(app.graphicsDevice, { width: canvas.width, height: canvas.height, format: PIXELFORMAT_RGBA8, mipmaps: true, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, anisotropy: 8 })
  picture.setSource(canvas)
  const onCloth = new StandardMaterial()
  Object.assign(onCloth, { diffuse: Color.WHITE, diffuseMap: picture, diffuseMapUv: 1, opacityMap: picture, opacityMapUv: 1, opacityMapChannel: 'a', blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_BACK, useMetalness: true, metalness: 0, gloss: .3, depthBias: -2, slopeDepthBias: -2 })
  onCloth.update()
  return { node, onCloth }
}
