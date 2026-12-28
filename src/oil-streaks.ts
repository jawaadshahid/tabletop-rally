// Draws the oil that cars pour behind them (power-ups.ts): thick, black and wet, as the slicks on the Garage Shed's floor are. Its
// edges are uneven and stand up a little, and stray drops lie beside it. Its shine is painted on, from one light up the screen, so that it
// looks as wet in every room, whatever lamps the room has.
import { BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { slickBehind, slickBreak } from './power-ups.ts'
import type { PowerUpMotion } from './power-ups.ts'

type Point = { x: number; y: number; z: number }
type Line = { x: number; y: number; z: number; far: number }
const half = 16                      // units: half its width, a little more than a car's
const piece = 6                      // units of road to each piece drawn
const dries = 2                      // s over which it goes, at the end
// Across it, from one edge to the other: where, how far it leans outwards there, its height in units, and how solid it is.
const across = [[-1, 1.2, .5, 0], [-.9, 1, .75, .97], [-.76, .25, 1, .98], [-.42, 0, 1.05, .98], [-.05, 0, 1.05, .98], [.36, 0, 1.05, .98], [.76, .25, 1, .98],
  [.9, 1, .75, .97], [1, 1.2, .5, 0]]
const wave = (at: number, seed: number) => .55 * Math.sin(at * .047 + seed) + .33 * Math.sin(at * .101 + seed * 2.3) + .12 * Math.sin(at * .19 + seed * 4.1)

/** The line of a streak in stretches with no break, evenly spaced and with its corners rounded. `far` is how far along it each point is. */
export function smoothLine(points: readonly Point[]): Line[][] {
  const stretches: Point[][] = []
  for (const p of points) {
    const last = stretches.at(-1), before = last?.at(-1)
    if (last && before && Math.hypot(p.x - before.x, p.y - before.y) <= slickBreak && Math.abs(p.z - before.z) < 25) last.push(p)
    else stretches.push([p])
  }
  return stretches.map(stretch => {
    const line: Line[] = [{ ...stretch[0], far: 0 }]
    for (let i = 0; i + 1 < stretch.length; i++) {
      const b = stretch[i], c = stretch[i + 1], a = stretch[i - 1] ?? b, d = stretch[i + 2] ?? c, long = Math.hypot(c.x - b.x, c.y - b.y)
      const pieces = Math.max(1, Math.round(long / piece)), from = line.at(-1)!.far
      for (let k = 1; k <= pieces; k++) {
        const t = k / pieces, t2 = t * t, t3 = t2 * t
        const curve = (p: number, q: number, r: number, s: number) => .5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t3)
        line.push({ x: curve(a.x, b.x, c.x, d.x), y: curve(a.y, b.y, c.y, d.y), z: b.z + (c.z - b.z) * t, far: from + long * t })
      }
    }
    return line
  })
}

type Ground = { support(x: number, y: number, z: number): { height: number } | undefined }
export function oilStreaks(app: AppBase, world: Ground, scale: number) {
  const material = new StandardMaterial()
  material.useLighting = material.useSkybox = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveVertexColor = material.opacityVertexColor = true
  material.opacityVertexColorChannel = 'a'
  material.blendType = BLEND_NORMAL
  material.depthWrite = false
  material.cull = CULLFACE_NONE
  material.update()
  const capacity = 30000, positions = new Float32Array(capacity * 3), colours = new Uint8Array(capacity * 4)
  const mesh = new Mesh(app.graphicsDevice), node = new Entity('Poured oil', app)
  mesh.clear(true, false, capacity)
  app.root.addChild(node)
  let count = 0, warmed = 0
  /** `nx` and `ny` are how far the oil leans there, and `sheen` how much of a soft patch of light lies on it, 0 to 1. */
  function vertex(x: number, y: number, z: number, nx: number, ny: number, alpha: number, sheen = 0) {
    if (count >= capacity) return
    const i = count * 3, j = count * 4
    const glint = Math.max(0, (1 - (nx + ny) * .6) / Math.hypot(nx, ny, 1) / 1.312) ** 26
    positions[i] = x * scale; positions[i + 1] = z * scale; positions[i + 2] = y * scale
    colours[j] = 1 + 74 * glint + 13 * sheen; colours[j + 1] = 1 + 75 * glint + 13 * sheen; colours[j + 2] = 1 + 82 * glint + 16 * sheen
    colours[j + 3] = Math.round(255 * alpha)
    count++
  }
  function drop(x: number, y: number, z: number, size: number, alpha: number) {
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5, b = a + Math.PI / 5
      vertex(x, y, z + 1, 0, 0, .96 * alpha)
      for (const turn of [a, b]) vertex(x + Math.cos(turn) * size, y + Math.sin(turn) * size, z + .6, Math.cos(turn) * .9, Math.sin(turn) * .9, .9 * alpha)
    }
  }
  function streak(line: Line[], seed: number, alpha: number) {
    const total = line.at(-1)!.far
    if (total < 2) return
    let last: { x: number; y: number; z: number; nx: number; ny: number; alpha: number; sheen: number }[] | undefined
    for (const [i, { x, y, z, far }] of line.entries()) {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], long = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const sx = -(b.y - a.y) / long, sy = (b.x - a.x) / long
      // Rounded off at both ends.
      const end = Math.min(far, total - far), round = end < 15 ? Math.sqrt(Math.max(.02, 1 - (1 - end / 15) ** 2)) : 1
      const row = across.map(([at, lean, high, solid]) => {
        const side = at < 0 ? -1 : 1, wide = half * round * (.84 + .32 * wave(far, seed + side * 5))
        const out = side * lean
        // Long soft patches of light, wandering from side to side.
        const lit = Math.max(0, 1 - Math.abs(at + .1 - .45 * wave(far * .8, seed + 3)) / .42) * Math.max(0, Math.min(1, .25 + 1.5 * wave(far * 1.3, seed + 9)))
        return { x: x + sx * at * wide, y: y + sy * at * wide, z: z + high, nx: sx * out, ny: sy * out, alpha: solid * alpha, sheen: lit * round }
      })
      if (last) for (let k = 0; k + 1 < row.length; k++) {
        for (const p of [last[k], row[k], row[k + 1], last[k], row[k + 1], last[k + 1]]) vertex(p.x, p.y, p.z, p.nx, p.ny, p.alpha, p.sheen)
      }
      last = row
      // Drops flung to either side: always in the same places, however long the streak has grown.
      const own = Math.sin(seed * 3 + i * 12.9898) * 43758.5453 % 1
      if (i % 4 === 2 && Math.abs(own) > .3 && end > 10) {
        const out = Math.sign(own) * (half + 4 + 9 * (Math.abs(own * 7) % 1))
        drop(x + sx * out, y + sy * out, z, 1.3 + 2.2 * (Math.abs(own * 13) % 1), alpha)
      }
    }
  }
  let drawn = ''
  const heights = new Map<string, number>(), drying = new Map<string, number>()

  /** `gone`: has what is at this place faded, with the level it is on? */
  return (pick: PowerUpMotion | undefined, cars: (Point & { heading?: number } | undefined)[], gone: (p: Point) => boolean) => {
    const now = performance.now() / 1000
    // A speck in the first frames, behind the loading screen, so that its shader is not first built in a race.
    const warming = warmed < 4 ? cars.find(car => !!car) : undefined
    if (warming) warmed++
    if (!pick?.slicks) {
      heights.clear()
      drying.clear()
    }
    // The ground under each point is looked up once.
    const lying = (x: number, y: number, z: number) => {
      const key = x + ',' + y + ',' + z
      let height = heights.get(key)
      if (height === undefined) {
        const found = world.support(x, y, z + 8)?.height
        heights.set(key, height = found !== undefined && Math.abs(found - z) < 14 ? found : z)
      }
      return { x, y, z: height }
    }
    const shapes: { stretch: Line[]; seed: number; alpha: number }[] = []
    let looks = warming ? 'warming' : ''
    for (const [slot, left, line] of pick?.slicks ?? []) {
      if (!line.length) continue
      const key = slot + ':' + line.slice(0, 3)
      if (left <= dries && !drying.has(key)) drying.set(key, now)
      const alpha = Math.max(0, 1 - (now - (drying.get(key) ?? now)) / dries)
      const points: Point[] = []
      for (let i = 0; i < line.length; i += 3) points.push(lying(line[i], line[i + 1], line[i + 2]))
      // While it is still pouring it reaches all the way to the car.
      const car = cars[slot]
      if ((pick!.held?.[slot]?.[3] ?? 0) & 1 && car?.heading !== undefined) {
        const x = car.x - Math.cos(car.heading) * slickBehind, y = car.y - Math.sin(car.heading) * slickBehind, end = points.at(-1)!
        const away = Math.hypot(x - end.x, y - end.y)
        if (away > 2 && away < slickBreak && Math.abs(car.z - end.z) < 12) points.push({ x, y, z: car.z })
      }
      const live = points.length * 3 > line.length ? points.at(-1)! : undefined
      const kept = points.length ? smoothLine(points).filter(stretch => !gone(stretch[stretch.length >> 1])) : []
      for (const stretch of kept) shapes.push({ stretch, seed: line[0] * .013 + line[1] * .007, alpha })
      looks += [key, line.length, alpha.toFixed(2), kept.map(stretch => stretch.length), live?.x, live?.y].join() + ';'
    }
    // Built again only when it has grown, dried or gone out of sight: most of the time oil just lies there.
    if (looks === drawn) return
    drawn = looks
    count = 0
    if (warming) drop(warming.x, warming.y, warming.z, .01, .01)
    for (const { stretch, seed, alpha } of shapes) streak(stretch, seed, alpha)
    if (!count) {
      node.enabled = false
      return
    }
    mesh.setPositions(positions, 3, count)
    mesh.setColors32(colours, count)
    mesh.update()
    if (!node.render) node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    node.enabled = true
  }
}
