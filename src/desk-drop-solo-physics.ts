import { advanceLap } from '../server/laps.ts'
import { courses, pose, project } from './courses.ts'
import type { Course } from './courses.ts'
import { deskLayout } from './desk-drop-layout.ts'
import { fixedStep, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { roadHalfWidth } from './track.ts'
import { advanceAir, labCar, labHandling } from './desk-drop-lab-physics.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'

export const floorScale = 10.45
export const heightScale = 3.25
export const propScale = 6
const propRadius = 10

export const ramp = {
  x0: 82 * floorScale - roadHalfWidth, x1: 82 * floorScale + roadHalfWidth,
  y0: -29 * floorScale, y1: -12 * floorScale, height: 69 * heightScale, rise: 48,
}
export const decks = deskLayout.decks.map(({ bounds, top, id }) => ({
  id, height: top * heightScale,
  x0: bounds[0] * floorScale, x1: bounds[1] * floorScale,
  y0: bounds[2] * floorScale, y1: bounds[3] * floorScale,
}))
const bridges = deskLayout.bridges.map(b => ({
  ...b, dx: Math.sin(b.yaw), dy: Math.cos(b.yaw),
  x: b.x * floorScale, y: b.z * floorScale, height: b.y * heightScale,
  run: b.run * floorScale, width: b.width * floorScale,
  slope: b.rise * heightScale / (b.run * floorScale),
}))
export const courseProps = [
  { kind: 'pencil case', x: -47 * floorScale, y: -20 * floorScale, height: 78 * heightScale, halfWidth: 76, halfDepth: 26 },
  { kind: 'drafting rack', x: 94 * floorScale, y: -44 * floorScale, height: 69 * heightScale, halfWidth: 29, halfDepth: 64 },
  { kind: 'sorting tray', x: 96 * floorScale, y: 62 * floorScale, height: 49 * heightScale, halfWidth: 37, halfDepth: 73 },
  { kind: 'book stack', x: -88 * floorScale, y: 52 * floorScale, height: 60 * heightScale, halfWidth: 47, halfDepth: 57 },
] as const
const obstacles = [...deskLayout.obstacles.map(o => ({
  ...o, cos: Math.cos(o.yaw), sin: Math.sin(o.yaw),
  x: o.x * floorScale, y: o.z * floorScale, height: o.y * heightScale,
  halfWidth: o.width * propScale / 2, halfDepth: o.depth * propScale / 2,
})), ...courseProps.map(prop => ({ ...prop, cos: 1, sin: 0 }))]
type Support = { height: number; riseX: number; riseY: number; kind: 'desk' | 'bridge' | 'ramp' }

export function soloSurface(x: number, y: number): Support | undefined {
  if (x >= ramp.x0 && x <= ramp.x1 && y >= ramp.y0 && y <= ramp.y1) {
    const riseY = ramp.rise / (ramp.y1 - ramp.y0)
    return { height: ramp.height + riseY * (y - ramp.y0), riseX: 0, riseY, kind: 'ramp' }
  }
  for (const b of bridges) {
    const dx = x - b.x, dy = y - b.y
    const along = dx * b.dx + dy * b.dy
    if (along >= 0 && along <= b.run && Math.abs(dx * b.dy - dy * b.dx) <= b.width / 2) {
      return { height: b.height + b.slope * along, riseX: b.slope * b.dx, riseY: b.slope * b.dy, kind: 'bridge' }
    }
  }
  const desk = decks.find(d => x >= d.x0 && x <= d.x1 && y >= d.y0 && y <= d.y1)
  if (desk) return { height: desk.height, riseX: 0, riseY: 0, kind: 'desk' }
}

const runUp = new Map([
  [18, [94, -70]], [19, [83, -63]], [20, [64, -64]], [21, [58, -55]], [22, [64, -44]], [23, [82, -44]],
])
const pinchWidths = new Map([
  [8, 70], [9, 60], [10, 60], [11, 60], [36, 60], [37, 60], [45, 63], [46, 63],
])
// The reference desk follows the atlas island straight to the return ruler.
const points = deskLayout.route.slice(0, -1).flatMap((point, index) => {
  if (index >= 45 && index <= 50) return []
  const [x, y] = runUp.get(index) ?? point
  return [{ x: x * floorScale, y: y * floorScale }]
})
export const circuit: Course = {
  ...courses.desk, points, gateSamples: [3.45, 6.55, 9.65, 11.7, 15.5, 18.45, 23.32,
    26.45, 29.65, 32.55, 35.25, 38.62, 41.7, 43.55, 44.52],
  length: points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length]
    return sum + Math.hypot(a.x - b.x, a.y - b.y)
  }, 0),
  start: pose(points, .12), finish: pose(points, 0),
  widthAt(sample: number) {
    const index = ((Math.floor(sample) % points.length) + points.length) % points.length
    const from = pinchWidths.get(index) ?? roadHalfWidth
    const to = pinchWidths.get((index + 1) % points.length) ?? roadHalfWidth
    return from + (to - from) * (sample - Math.floor(sample))
  },
  heightAt: (sample: number) => {
    const { x, y } = pose(points, sample)
    return soloSurface(x, y)?.height ?? 0
  },
  locate: (x: number, y: number) => project(points, x, y),
  pose: (sample: number, lateral = 0) => pose(points, sample, lateral),
}

export function soloTapeEdge(side: -1 | 1) {
  return points.map((p, i) => {
    const previous = points.at(i - 1)!, next = points[(i + 1) % points.length]
    const a = Math.atan2(p.y - previous.y, p.x - previous.x)
    const b = Math.atan2(next.y - p.y, next.x - p.x)
    const difference = Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 2
    const angle = a + difference
    const offset = side * circuit.widthAt(i) / Math.max(.75, Math.cos(difference))
    return { x: p.x - Math.sin(angle) * offset, y: p.y + Math.cos(angle) * offset }
  })
}

function propOverlap(car: Pick<LabCar, 'x' | 'y' | 'z'>, o: typeof obstacles[number]) {
  if (Math.abs(car.z - o.height) > 15) return
  const dx = car.x - o.x, dy = car.y - o.y
  const x = dx * o.cos - dy * o.sin, y = dx * o.sin + dy * o.cos
  const px = o.halfWidth + propRadius - Math.abs(x), py = o.halfDepth + propRadius - Math.abs(y)
  if (px > 0 && py > 0) return { x, y, px, py }
}

function collideProps(car: LabCar) {
  for (const o of obstacles) {
    const contact = propOverlap(car, o)
    if (!contact) continue
    const { x, y, px, py } = contact
    const nx = px < py ? Math.sign(x) || 1 : 0, ny = px < py ? 0 : Math.sign(y) || 1
    const normalX = nx * o.cos + ny * o.sin, normalY = -nx * o.sin + ny * o.cos
    const separation = Math.min(px, py)
    car.x += normalX * separation
    car.y += normalY * separation
    const speed = Math.min(0, car.vx * normalX + car.vy * normalY)
    car.vx -= 1.15 * speed * normalX
    car.vy -= 1.15 * speed * normalY
  }
}

export function soloCar(x: number, y: number, heading: number, speed = 0): LabCar {
  return { ...labCar(x, y, heading, speed), z: soloSurface(x, y)?.height ?? 0 }
}

const rampRetry = soloCar((ramp.x0 + ramp.x1) / 2, points[23].y, Math.PI / 2)

function recoveryAt(car: LabCar) {
  const support = soloSurface(car.x, car.y)
  if (!support || support.kind === 'bridge') return
  const location = circuit.locate(car.x, car.y)
  const { sample, distance } = location
  if (distance > circuit.widthAt(sample) - propRadius) return
  // The ramp needs a rolling approach. Sample its entry and deck run-up as one recovery site.
  if (sample >= 23 && sample < 24 && car.y >= rampRetry.y && car.y <= ramp.y1) return rampRetry
  if (support.kind !== 'desk') return
  const { x, y, heading } = circuit.pose(sample)
  const target = soloSurface(x, y)
  if (target?.kind !== 'desk' || target.height !== support.height) return
  const to = soloCar(x, y, heading)
  if (!obstacles.some(o => propOverlap(to, o))) return to
}

export function stepSoloCar(car: LabCar, controls: Controls) {
  if (car.phase === 'crashed') return
  const x = car.x, y = car.y
  const onGround = car.phase === 'surface' || car.phase === 'landed'
  const before = soloSurface(car.x, car.y)
  if (onGround) {
    stepCar(car, controls, labHandling)
    collideProps(car)
  } else {
    car.x += car.vx * fixedStep
    car.y += car.vy * fixedStep
  }
  const after = soloSurface(car.x, car.y)
  if (onGround && before?.kind === 'desk' && after?.kind === 'ramp' && after.height > car.z + 6) {
    car.x = x
    car.y = y
    car.vx *= -.15
    car.vy *= -.15
    return
  }
  if (onGround && after && Math.abs(car.z - after.height) < 6) {
    car.z = after.height
    const grade = after.riseX * Math.cos(car.heading) + after.riseY * Math.sin(car.heading)
    car.pitch += .25 * (Math.atan(grade) - car.pitch)
    car.roll *= .82
    return
  }
  const launch = before?.kind === 'ramp' && car.vy > 0 && car.y > ramp.y1 ? car.vy * before.riseY : 0
  advanceAir(car, onGround, after?.height, launch)
}

export function soloSession() {
  let car = soloCar(circuit.start.x, circuit.start.y, circuit.start.heading)
  const progress = { laps: 0, nextGate: 0 }
  let checkpoint = { ...car }
  let downFor = 0
  let time = 0
  let lapAt = 0
  let best: number | undefined
  let last: number | undefined
  let recoverySampledAt = 0
  function recover() {
    car = { ...checkpoint }
    downFor = 0
  }

  return {
    get car() { return car },
    get laps() { return progress.laps },
    get gate() { return progress.nextGate },
    get time() { return time - lapAt },
    get best() { return best },
    get last() { return last },
    recover,
    tick(controls: Controls) {
      if (time || controls.gas || controls.brake) time += fixedStep
      if (car.phase === 'crashed') {
        downFor += fixedStep
        if (downFor > .55) recover()
        return
      }
      const previous = { x: car.x, y: car.y }
      stepSoloCar(car, controls)
      if (car.phase !== 'surface' && car.phase !== 'landed') return
      if (advanceLap(progress, previous, car, circuit) !== undefined) {
        last = time - lapAt
        best = Math.min(best ?? last, last)
        lapAt = time
      }
      if (time < recoverySampledAt + .15) return
      // A safe place to resume driving does not grant any skipped lap checkpoints.
      checkpoint = recoveryAt(car) ?? checkpoint
      recoverySampledAt = time
    },
  }
}
