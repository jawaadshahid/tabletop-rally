// Tyres that roll through a wet paint spill pick up its colour and print it along the
// surface until it wears off. The tracks stay for about three laps.
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import { dryTyre as dry, wetFloor, worn, wheels as tyres } from './garage-physics.ts'
import type { GarageCar, GarageWorld, GarageWasher, GarageWater } from './garage-physics.ts'
import type { GroundLight } from './ground-light.ts'
import { inside } from './warm-up.ts'

type Paint = [number, number, number]
type Point = { x: number; y: number; z: number }
type Pose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'phase'>
/** One printed piece: its two ends across the tyre, the colour, how much paint was left at each end, and how far the
 *  tyre had rolled at each. */
export type Print = { from: [Point, Point]; to: [Point, Point]; paint: Paint; before: number; after: number; rolled: [number, number] }

const treadHalf = 1.7
const step = 9            // units between prints
const waterTint: Paint = [.09, .12, .14]
const lift = .5           // just under the skid marks
const thin = .85          // rolled out this thin, the paint is a little darker than in the puddle
/** How strongly paint shows when this much of it is left on the tyre; it has faded right out when the tyre runs dry. */
const strength = (amount: number) => Math.min(1, 1.25 * Math.sqrt(Math.max(0, (amount - dry) / (1 - dry))))

/** The paint on one car's tyres. Call every frame; returns what they printed since the last call. */
export function paintedTyres(support: GarageWorld['support'], washer?: GarageWasher | null) {
  const state = tyres.map(() => ({ amount: 0, rolled: 0, wet: false, paint: undefined as Paint | undefined,
    last: undefined as { x: number; y: number; edge?: [Point, Point] } | undefined }))
  return (car: Pose | undefined, water?: GarageWater) => {
    const prints: Print[] = []
    const rolling = car && (car.phase === 'surface' || car.phase === 'landed')
    for (const [i, tyre] of state.entries()) {
      if (!car || car.phase === 'crashed') {
        // Recovery puts the car back with clean tyres.
        tyre.amount = 0
        tyre.last = undefined
        continue
      }
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      const [along, across] = tyres[i]
      const x = car.x + along * cos - across * sin, y = car.y + along * sin + across * cos
      const { last } = tyre
      const moved = last ? Math.hypot(x - last.x, y - last.y) : 0
      if (last && moved > 90) {
        tyre.amount = 0
        tyre.last = undefined
        continue
      }
      if (last && moved < step) continue
      tyre.rolled += moved
      const ground = rolling ? support(x, y, car.z) : undefined
      if (!ground || Math.abs(ground.height - car.z) > 7) {
        tyre.last = { x, y }
        continue
      }
      const wet = wetFloor(washer, water, x, y, car.z)
      const pickup = wet > dry ? waterTint : ground.paint
      if (pickup) {
        tyre.paint = pickup
        tyre.amount = wet > dry ? wet : 1
      }
      // The first print starts under the edge of the puddle, so it comes in from nothing.
      const before = tyre.wet ? dry : tyre.amount
      tyre.wet = !!pickup
      if (!pickup) tyre.amount = worn(tyre.amount, moved)
      if (!tyre.paint || tyre.amount < dry) {
        tyre.last = { x, y }
        continue
      }
      // Across the direction of travel, so a sliding car smears a line rather than a comb.
      const dx = last && moved ? (x - last.x) / moved : cos, dy = last && moved ? (y - last.y) / moved : sin
      const z = ground.height + lift
      const edge: [Point, Point] = [{ x: x - dy * treadHalf, y: y + dx * treadHalf, z }, { x: x + dy * treadHalf, y: y - dx * treadHalf, z }]
      // Nothing shows in the puddle itself; the print starts at its edge.
      if (last?.edge && !pickup && Math.abs(last.edge[0].z - z) < 7) prints.push({ from: last.edge, to: edge, paint: tyre.paint, before, after: tyre.amount,
        rolled: [tyre.rolled - moved, tyre.rolled] })
      tyre.last = { x, y, edge }
    }
    return prints
  }
}

const patternLength = 70  // units of track to one length of the pattern below

/** What a tyre leaves of the paint on it: streaks along the way it rolled, ragged at the sides, missing in places. */
function treadPattern(app: AppBase) {
  const width = 32, height = 512
  const texture = new Texture(app.graphicsDevice, { name: 'Paint tracks', width, height, format: PIXELFORMAT_RGBA8, mipmaps: true,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_REPEAT })
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // Smooth noise that repeats down the picture, from a grid of random values.
  const noise = (columns: number, rows: number) => {
    const grid = Array.from({ length: columns * rows }, random)
    return (x: number, y: number) => {
      const gx = Math.min(x / width * (columns - 1), columns - 1.001), gy = y / height * rows
      const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0
      const at = (i: number, j: number) => grid[(j % rows) * columns + i]
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
      return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy
    }
  }
  const streaks = noise(9, 11), grain = noise(28, 240), sides = noise(2, 170), patches = noise(3, 7)
  const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  const pixels = texture.lock()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inset = Math.min(x + .5, width - x - .5) - 2.2 * sides(x < width / 2 ? 0 : width - 1, y)
      const left = .50 * streaks(x, y) + .28 * grain(x, y) + .22 * patches(x, y)
      pixels.set([255, 255, 255, Math.round(255 * smooth(.2, 3.4, inset) * (.52 + .48 * smooth(.28, .56, left)))], (y * width + x) * 4)
    }
  }
  texture.unlock()
  return texture
}

const capacity = 3000     // prints kept, about three laps' worth; then the oldest go first

export function paintTracks(app: AppBase, ground: GroundLight, support: GarageWorld['support'], scale: number, count: number, washer?: GarageWasher | null) {
  const cars = Array.from({ length: count }, () => paintedTyres(support, washer))
  // The prints are unlit; their colour is the paint's times the light baked where they lie.
  const brightest = 3
  const material = new StandardMaterial()
  material.useLighting = material.useSkybox = material.depthWrite = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveIntensity = brightest
  material.emissiveVertexColor = material.opacityVertexColor = true
  material.opacityVertexColorChannel = 'a'
  material.opacityMap = treadPattern(app)
  material.opacityMapChannel = 'a'
  material.blendType = BLEND_NORMAL
  material.cull = CULLFACE_NONE
  material.update()
  const positions = new Float32Array(capacity * 6 * 3)
  const colours = new Float32Array(capacity * 6 * 4)        // whole bytes are too coarse for oil: it came out olive
  const uvs = new Float32Array(capacity * 6 * 2)
  const mesh = new Mesh(app.graphicsDevice)
  mesh.clear(true, false, capacity * 6)
  const node = new Entity('Paint tracks', app)
  app.root.addChild(node)
  let next = 0, used = 0, shown = 1
  const upload = (quads: number) => {
    mesh.setPositions(positions, 3, quads * 6)
    mesh.setColors(colours, 4, quads * 6)
    mesh.setUvs(0, uvs, 2, quads * 6)
    mesh.update()
  }
  upload(1)        // a print of no size, so that there is something to build the shader with before the race
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })

  return (poses: (Pose | undefined)[], fade: number, water?: GarageWater) => {
    let changed = false
    for (const [i, printed] of cars.entries()) {
      for (const { from, to, paint, before, after, rolled } of printed(poses[i], water)) {
        // The pattern is counted from a whole length of it, so that its numbers stay small however far the car has gone.
        const start = rolled[0] / patternLength % 1, end = start + (rolled[1] - rolled[0]) / patternLength
        const corners: [Point, number, number, number][] = [[from[0], before, 0, start], [from[1], before, 1, start], [to[0], after, 0, end],
          [to[0], after, 0, end], [from[1], before, 1, start], [to[1], after, 1, end]]
        for (const [k, [p, amount, u, v1]] of corners.entries()) {
          const v = next * 6 + k, light = ground(p.x, p.y, p.z)
          positions.set([p.x * scale, p.z * scale, p.y * scale], v * 3)
          colours.set([...paint.map((c, j) => thin * c * light[j] / brightest), .96 * strength(amount)], v * 4)
          uvs.set([u, v1], v * 2)
        }
        next = (next + 1) % capacity
        used = Math.min(capacity, used + 1)
        changed = true
      }
    }
    if (Math.abs(fade - shown) > .004 || (fade === 1 && shown !== 1)) {
      shown = fade
      material.opacity = inside(fade)
      material.update()
    }
    if (!changed) return
    upload(used)
  }
}
