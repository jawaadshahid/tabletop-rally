// The Kitchen without its race's shortcut, for the two events that have roads of their own (layouts/kitchen.ts): no cheese to drive up, no
// toaster, no forks down to the trolley, and none of the race's chequered line. The cheese, the toaster and the line are part of the room's
// one model, and the forks are a model of their own. What they did to the light is baked into the two pictures the room is lit by, and is
// painted out there, a small patch at a time. All of it can be put back, for the race.
import { SEMANTIC_POSITION, SEMANTIC_TEXCOORD1, Vec3 } from 'playcanvas'
import type { AppBase, MeshInstance, RenderComponent, StandardMaterial, Texture } from 'playcanvas'
import { kitchen } from '../kitchen/kitchen-course.ts'
import { isShortcut } from './layouts/kitchen.ts'
import { partOfRoom } from './room-view.ts'

const { track } = kitchen, units = track.unitsPerMetre, top = kitchen.shortcut.path[0][2]
type Box = { x: [number, number]; y: [number, number] }
/** Two places the shortcut shaded, on the left worktop and on the trolley, as seen from above, in units. `slab` is how far along the top it lies on
 *  goes. `sun` is what the sun would reach
 *  without it: the line round its shadow. `soft` is where it dimmed the light from all round, which is filled in from one clear strip to
 *  the other, either side of it. */
const patches: { finish: string; slab: [number, number]; sun: [number, number][]; soft: Box; from: Box; to: Box; along: 'x' | 'y' }[] = [
  { finish: 'stone', slab: [-2240, -1685], sun: [[-1783, -310], [-1680, -310], [-1680, 346], [-1928, 346], [-1928, -30], [-1850, -58]],
    soft: { x: [-1932, -1600], y: [-262, 404] }, from: { x: [-1890, -1700], y: [-280, -262] }, to: { x: [-1890, -1700], y: [404, 424] }, along: 'y' },
  { finish: 'walnut', slab: [-1890, -1130], sun: [[-1668, -682], [-1536, -682], [-1536, -610], [-1668, -610]],
    soft: { x: [-1682, -1440], y: [-790, -600] }, from: { x: [-1704, -1682], y: [-740, -630] }, to: { x: [-1440, -1418], y: [-740, -630] }, along: 'x' }]
const feather = 34

/** Is it inside this line? */
const within = (line: [number, number][], x: number, y: number) => line.reduce((inside, [ax, ay], i) => {
  const [bx, by] = line[(i + 1) % line.length]
  return (ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !inside : inside
}, false)

type Spot = { x: number; y: number; z: number; u: number; v: number }
/** Those triangles of a mesh that are wanted: where each corner is, in units, and where in the baked pictures. */
export function facesOf({ mesh, node }: MeshInstance, wanted: (face: Spot[]) => boolean) {
  const at: number[] = [], uv: number[] = [], order: number[] = [], where = node.getWorldTransform(), spot = new Vec3()
  const whole = (name: string) => mesh!.vertexBuffer.format.elements.some(e => e.name === name && e.normalize) ? 1 / 65535 : 1, scale = whole(SEMANTIC_POSITION), fine = whole(SEMANTIC_TEXCOORD1)
  mesh!.getPositions(at); mesh!.getUvs(1, uv); mesh!.getIndices(order)
  const corner = (i: number): Spot => { const { x, y, z } = where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(scale)); return { x: x * units, y: z * units, z: y * units, u: uv[2 * i] * fine, v: uv[2 * i + 1] * fine } }
  const faces: Spot[][] = []
  for (let k = 0; k < order.length; k += 3) { const face = [corner(order[k]), corner(order[k + 1]), corner(order[k + 2])]; if (wanted(face)) faces.push(face) }
  return faces
}
/** The triangles of a slab's top, at the height of the worktop. */
const topOf = (instance: MeshInstance, [from, to]: [number, number]) => facesOf(instance, face => face.every(({ x, z }) => x > from && x < to && Math.abs(z - top) < 2.6))

type Dot = { col: number; row: number; x: number; y: number }
/** Reads the small part of a baked picture that lights these triangles where they are `near`, and has a copy of it painted over: `paint` is given
 *  its dots, each with where it is in the room, what the part holds, the same to paint on, and where a dot is in them, `step` numbers long.
 *  Gives back what shows the one or the other. */
export async function repainted(texture: Texture, faces: Spot[][], near: (x: number, y: number) => boolean, paint: (dots: Dot[], was: Uint8Array, now: Uint8Array, at: (dot: Dot) => number, step: number) => void) {
  const { width, height } = texture, dots: Dot[] = []
  for (const face of faces) {
    const [a, b, c] = face.map(spot => ({ ...spot, u: spot.u * width, v: spot.v * height })), area = (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v)
    if (Math.abs(area) < 1e-6) continue
    const slack = -.8 / Math.sqrt(Math.abs(area))
    for (let row = Math.max(0, Math.floor(Math.min(a.v, b.v, c.v) - 1)); row <= Math.min(height - 1, Math.ceil(Math.max(a.v, b.v, c.v) + 1)); row++) for (let col = Math.max(0, Math.floor(Math.min(a.u, b.u, c.u) - 1)); col <= Math.min(width - 1, Math.ceil(Math.max(a.u, b.u, c.u) + 1)); col++) {
      const u = col + .5, v = row + .5, wb = ((u - a.u) * (c.v - a.v) - (c.u - a.u) * (v - a.v)) / area, wc = ((b.u - a.u) * (v - a.v) - (u - a.u) * (b.v - a.v)) / area, wa = 1 - wb - wc
      if (wa < slack || wb < slack || wc < slack) continue
      const x = wa * a.x + wb * b.x + wc * c.x, y = wa * a.y + wb * b.y + wc * c.y
      if (near(x, y)) dots.push({ col, row, x, y })
    }
  }
  const least = (of: 'col' | 'row') => dots.reduce((m, dot) => Math.min(m, dot[of]), Infinity), most = (of: 'col' | 'row') => dots.reduce((m, dot) => Math.max(m, dot[of]), -Infinity)
  const col0 = least('col'), row0 = least('row'), wide = most('col') - col0 + 1, high = most('row') - row0 + 1
  const was = new Uint8Array(await texture.read(col0, row0, wide, high)), now = was.slice(), step = was.length / (wide * high)
  paint(dots, was, now, ({ col, row }) => step * ((row - row0) * wide + col - col0), step)
  type Sender = { setTexture(texture: Texture, unit: number): void; setUnpackFlipY(on: boolean): void; setUnpackPremultiplyAlpha(on: boolean): void; setUnpackAlignment(bytes: number): void }
  const device = texture.device as unknown as Sender
  return (shown: boolean) => {
    // The engine sends a part of a picture with whatever it was told for the last whole one.
    device.setTexture(texture, 0)
    device.setUnpackFlipY(false)
    device.setUnpackPremultiplyAlpha(false)
    device.setUnpackAlignment(1)
    void texture.write(col0, row0, wide, high, shown ? was : now)
  }
}
/** Paints the shortcut's shade out of a patch of a baked picture. */
function painted(texture: Texture, faces: Spot[][], patch: typeof patches[number], light: boolean) {
  const { sun, soft, from, to, along } = patch
  const reach: Box = light ? { x: [Math.min(soft.x[0], from.x[0]), Math.max(soft.x[1], to.x[1])], y: [Math.min(soft.y[0], from.y[0]), Math.max(soft.y[1], to.y[1])] } : { x: [Math.min(...sun.map(p => p[0])), Math.max(...sun.map(p => p[0]))], y: [Math.min(...sun.map(p => p[1])), Math.max(...sun.map(p => p[1]))] }
  const inside = ({ x, y }: Box, px: number, py: number) => px >= x[0] && px <= x[1] && py >= y[0] && py <= y[1]
  return repainted(texture, faces, (x, y) => inside(reach, x, y), (dots, was, now, at, step) => {
    if (!light) {
      for (const dot of dots) if (within(sun, dot.x, dot.y)) for (let k = 0; k < step; k++) now[at(dot) + k] = 255
      return
    }
    const clear = (strip: Box) => { const seen = dots.filter(dot => inside(strip, dot.x, dot.y)); return Array.from({ length: step }, (_, k) => seen.reduce((sum, dot) => sum + was[at(dot) + k], 0) / seen.length) }
    const a = clear(from), b = clear(to), ramp = (v: number, [low, over]: [number, number]) => Math.max(0, Math.min(1, (v - low) / feather, (over - v) / feather))
    for (const dot of dots) {
      const on = (dot[along] - soft[along][0]) / (soft[along][1] - soft[along][0]), by = ramp(dot.x, soft.x) * ramp(dot.y, soft.y)
      if (by) for (let k = 0; k < step; k++) now[at(dot) + k] = Math.round(was[at(dot) + k] + (a[k] + (b[k] - a[k]) * on - was[at(dot) + k]) * by)
    }
  })
}

/** Gets the room ready to be shown without the shortcut, and gives back what shows it and hides it. */
export async function shortcutView(app: AppBase) {
  const renders = app.root.findComponents('render') as RenderComponent[], { start } = track, line = start.x + .25 * units
  const part = partOfRoom(app, corners => {
    const spots = corners.map(({ x, y, z }) => ({ x: x * units, y: z * units, z: y * units }))
    // The squares lie on the worktop where the lap is counted, three deep; the rest stands on the shortcut's own way.
    return spots.every(({ x, y, z }) => x > line - 2 && x < line + 53 && Math.abs(y - start.y) < 121 && z > top + .4 && z < top + 1.4) ||
      spots.every(({ x, y, z }) => z > top - 6 && isShortcut(x, y, 10))
  })
  const forks = renders.find(render => render.entity.name === 'room.forks')!.entity, popping = renders.filter(({ entity }) => ['Toaster slots', 'lever', 'toast'].includes(entity.name)).flatMap(render => render.meshInstances)
  const swaps = await Promise.all(patches.flatMap(patch => {
    const instance = renders.find(render => render.entity.name === 'room.')!.meshInstances.find(({ material }) => material?.name === patch.finish)!, faces = topOf(instance, patch.slab), material = instance.material as StandardMaterial
    return [painted((material.getParameter('gamesShade') as { data: Texture }).data, faces, patch, false), painted(material.lightMap!, faces, patch, true)]
  }))
  let now = true
  return (shown: boolean) => {
    if (shown === now) return
    now = shown
    part(shown)
    forks.enabled = shown
    for (const instance of popping) instance.visible = shown
    for (const swap of swaps) swap(shown)
  }
}
