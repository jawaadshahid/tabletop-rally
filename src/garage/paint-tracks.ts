// Tyres that roll through a wet paint spill pick up its colour and print it along the
// surface until it wears off. The tracks stay for about three laps.
import { BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageCar, GarageTrack, GarageWorld } from './garage-physics.ts'

type Paint = [number, number, number]
type Point = { x: number; y: number; z: number }
type Pose = Pick<GarageCar, 'x' | 'y' | 'z' | 'heading' | 'phase'>
/** One printed piece: its two ends across the tyre, the colour, and how much paint was left at each end. */
export type Print = { from: [Point, Point]; to: [Point, Point]; paint: Paint; before: number; after: number }

// Tyre centres in the car's frame, matching art/garage/car/build_racer.py.
const tyres = [[-11.6, -8.2], [-11.6, 8.2], [11, -8.2], [11, 8.2]]
const treadHalf = 1.7
const step = 9            // units between prints
const wear = 520          // units over which the paint on a tyre falls to a third
const dry = .04           // a tyre with less than this prints nothing
const lift = .5           // just under the skid marks

/** The paint on one car's tyres. Call every frame; returns what they printed since the last call. */
export function paintedTyres(support: GarageWorld['support']) {
  const state = tyres.map(() => ({ amount: 0, paint: undefined as Paint | undefined,
    last: undefined as { x: number; y: number; edge?: [Point, Point] } | undefined }))
  return (car: Pose | undefined) => {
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
      const ground = rolling ? support(x, y, car.z) : undefined
      if (!ground || Math.abs(ground.height - car.z) > 7) {
        tyre.last = { x, y }
        continue
      }
      if (ground.paint) {
        tyre.paint = ground.paint
        tyre.amount = 1
      }
      const before = tyre.amount
      if (!ground.paint) tyre.amount *= Math.exp(-moved / wear)
      if (!tyre.paint || tyre.amount < dry) {
        tyre.last = { x, y }
        continue
      }
      // Across the direction of travel, so a sliding car smears a line rather than a comb.
      const dx = last && moved ? (x - last.x) / moved : cos, dy = last && moved ? (y - last.y) / moved : sin
      const z = ground.height + lift
      const edge: [Point, Point] = [{ x: x - dy * treadHalf, y: y + dx * treadHalf, z }, { x: x + dy * treadHalf, y: y - dx * treadHalf, z }]
      // Nothing shows in the puddle itself; the print starts at its edge.
      if (last?.edge && !ground.paint && Math.abs(last.edge[0].z - z) < 7) prints.push({ from: last.edge, to: edge, paint: tyre.paint, before, after: tyre.amount })
      tyre.last = { x, y, edge }
    }
    return prints
  }
}

const capacity = 3000     // prints kept, about three laps' worth; then the oldest go first

export function paintTracks(app: AppBase, track: GarageTrack, support: GarageWorld['support'], scale: number, count: number) {
  const cars = Array.from({ length: count }, () => paintedTyres(support))
  // The prints are unlit; their colour is the paint's times the light baked where the car is.
  const brightest = Math.max(...track.light.flat())
  const material = new StandardMaterial()
  material.useLighting = material.useSkybox = material.depthWrite = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveIntensity = brightest
  material.emissiveVertexColor = material.opacityVertexColor = true
  material.opacityVertexColorChannel = 'a'
  material.blendType = BLEND_NORMAL
  material.cull = CULLFACE_NONE
  material.update()
  const positions = new Float32Array(capacity * 6 * 3)
  const colours = new Uint8Array(capacity * 6 * 4)
  const mesh = new Mesh(app.graphicsDevice)
  mesh.clear(true, false, capacity * 6)
  const node = new Entity('Paint tracks', app)
  app.root.addChild(node)
  let next = 0, used = 0, shown = 1

  return (poses: (Pose | undefined)[], sample: number, fade: number) => {
    let changed = false
    const light = track.light[Math.floor(sample / track.lightEvery) % track.light.length]
    for (const [i, printed] of cars.entries()) {
      for (const { from, to, paint, before, after } of printed(poses[i])) {
        // Tread and dust break the print up more as the paint runs out.
        const patch = 1 - Math.random() * (.25 + .5 * (1 - after))
        const corners: [Point, number][] = [[from[0], before], [from[1], before], [to[0], after],
          [to[0], after], [from[1], before], [to[1], after]]
        for (const [k, [p, amount]] of corners.entries()) {
          const v = next * 6 + k
          positions.set([p.x * scale, p.z * scale, p.y * scale], v * 3)
          colours.set([...paint.map((c, j) => Math.round(255 * c * light[j] / brightest)), Math.round(235 * Math.sqrt(amount) * patch)], v * 4)
        }
        next = (next + 1) % capacity
        used = Math.min(capacity, used + 1)
        changed = true
      }
    }
    if (Math.abs(fade - shown) > .004 || (fade === 1 && shown !== 1)) {
      shown = fade
      material.opacity = fade
      material.update()
    }
    if (!changed) return
    mesh.setPositions(positions, 3, used * 6)
    mesh.setColors32(colours, used * 6)
    mesh.update()
    if (!node.render) node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
  }
}
