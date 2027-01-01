import { BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { GarageCar } from './garage/garage-physics.ts'

type Pose = Pick<GarageCar, 'x' | 'y' | 'z' | 'phase' | 'heading' | 'slide'>
type Surface = (x: number, y: number) => { height: number } | undefined
type Point = { x: number; y: number; z: number }
type Sample = Point & { time: number; strength: number; left?: Point; right?: Point; smoke: boolean }
type Segment = { start: Sample; end: Sample }

const lifetime = 1750, puffLife = 430, interval = 20, puffInterval = 32
const sides = ['left', 'right'] as const

// One trail per car. Store world positions so marks stay on the table as the camera moves.
export function tyreTrail(surface: Surface) {
  const segments: Segment[] = []
  let last: Sample | undefined
  let nextPuff = 0
  return (car: Pose | undefined, now: number) => {
    while (segments.length && now - segments[0].end.time >= lifetime) segments.shift()
    if (!car || (car.phase !== 'surface' && car.phase !== 'landed') || (car.slide ?? 0) < .1) {
      last = undefined
      return segments
    }
    if (last && now - last.time < interval) return segments
    const distance = last ? Math.hypot(car.x - last.x, car.y - last.y) : 0
    if (last && (now - last.time > 125 || distance > 60 || Math.abs(car.z - last.z) > 12)) last = undefined
    if (last && distance < 2) return segments

    // Match the rear axle and tyre centres of the shared car footprint.
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    function tyre(pose: Pose, offset: number) {
      const x = pose.x - 11.6 * cos - offset * sin
      const y = pose.y - 11.6 * sin + offset * cos
      const ground = surface(x, y)
      if (ground && Math.abs(ground.height - pose.z) < 7) return { x, y, z: ground.height + .58 }
    }
    const end: Sample = { x: car.x, y: car.y, z: car.z, time: now, strength: car.slide ?? 0,
      left: tyre(car, -8.2), right: tyre(car, 8.2), smoke: now >= nextPuff }
    if (last) {
      segments.push({ start: last, end })
      if (end.smoke) nextPuff = now + puffInterval
    }
    last = end
    return segments
  }
}

// Batch all tyre strips and soft-edged puffs into one transparent draw call.
export function driftEffects(app: AppBase, surface: Surface, scale = 1) {
  const trails: ReturnType<typeof tyreTrail>[] = []
  const mesh = new Mesh(app.graphicsDevice)
  const material = new StandardMaterial()
  material.useLighting = material.useSkybox = material.depthWrite = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveVertexColor = material.opacityVertexColor = true
  material.opacityVertexColorChannel = 'a'
  material.blendType = BLEND_NORMAL
  material.cull = CULLFACE_NONE
  material.update()
  const node = new Entity('Tyre marks and smoke', app)
  node.enabled = false
  app.root.addChild(node)

  // At most four cars with two tyres, six vertices per strip and 24 per puff.
  const capacity = 4 * 2 * (Math.ceil(lifetime / interval) * 6 + Math.ceil(puffLife / puffInterval) * 24)
  const positions = new Float32Array(capacity * 3)
  const colours = new Uint8Array(capacity * 4)
  mesh.clear(true, false, capacity)
  let count = 0
  function vertex(p: Point, dx: number, dy: number, lift: number, shade: number, alpha: number) {
    const i = count * 3, j = count * 4
    positions[i] = (p.x + dx) * scale
    positions[i+1] = (p.z + lift) * scale
    positions[i+2] = (p.y + dy) * scale
    colours[j] = colours[j+1] = colours[j+2] = shade
    colours[j+3] = Math.round(alpha * 255)
    count++
  }
  // Marks of no size, so that what draws them is built before the race and not at the first slide.
  // PlayCanvas reads vertex colour support when constructing the instance.
  mesh.setPositions(positions, 3, 3)
  mesh.setColors32(colours, 3)
  mesh.update()
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
  const rim = Array.from({ length: 9 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)])
  return (cars: (Pose | undefined)[]) => {
    const now = performance.now()
    count = 0
    for (let i = 0; i < Math.max(cars.length, trails.length); i++) {
      const sample = trails[i] ??= tyreTrail(surface)
      for (const { start, end } of sample(cars[i], now)) {
        const age = now - end.time
        const fade = Math.min(1, (lifetime - age) / 950)
        const opacity = fade * (.15 + .36 * end.strength)
        for (const side of sides) {
          const a = start[side], b = end[side]
          if (!a || !b) continue
          const width = 1.65 / Math.max(.1, Math.hypot(b.x - a.x, b.y - a.y))
          const x = (b.y - a.y) * width, y = (a.x - b.x) * width
          vertex(a, x, y, 0, 2, opacity)
          vertex(a, -x, -y, 0, 2, opacity)
          vertex(b, x, y, 0, 2, opacity)
          vertex(b, x, y, 0, 2, opacity)
          vertex(a, -x, -y, 0, 2, opacity)
          vertex(b, -x, -y, 0, 2, opacity)
          if (!end.smoke || age >= puffLife) continue
          const t = age / puffLife, radius = 14 + 20 * t, rise = 3 + 16 * t
          const alpha = .76 * end.strength * (1 - t) ** 1.25
          for (let k = 0; k < 8; k++) {
            vertex(b, 0, 0, rise, 248, alpha)
            vertex(b, radius * rim[k][0], radius * rim[k][1], rise, 248, 0)
            vertex(b, radius * rim[k+1][0], radius * rim[k+1][1], rise, 248, 0)
          }
        }
      }
    }
    if (!count) {
      node.enabled = false
      return
    }
    mesh.setPositions(positions, 3, count)
    mesh.setColors32(colours, count)
    mesh.update()
    node.enabled = true
  }
}
