import { advanceLap, crossesFinish, gateAllowance } from '../server/laps.ts'
import { carHalfLength, carHalfWidth } from './car-bounds.ts'
import { defineCourse, pose } from './route.ts'
import { deskLayout } from './desk-drop-layout.ts'
import { fixedStep, roadHalfWidth, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { advanceAir, labCar } from './desk-drop-lab-physics.ts'
import type { LabCar } from './desk-drop-lab-physics.ts'
import { assets, scene as deskArt } from '../art/desk-drop-geometry.mjs'

export const floorScale = 10.45
export const heightScale = 3.25
export const propScale = 6

export const ramp = {
  x0: 82 * floorScale - roadHalfWidth, x1: 82 * floorScale + roadHalfWidth,
  y0: -29 * floorScale, y1: -12 * floorScale, height: 69 * heightScale, rise: 48,
}
export const decks = deskLayout.decks.map(({ bounds, top, id }) => ({
  id, height: top * heightScale,
  x0: bounds[0] * floorScale, x1: bounds[1] * floorScale,
  y0: bounds[2] * floorScale, y1: bounds[3] * floorScale,
}))
export const bridges = deskLayout.bridges.map(b => ({
  ...b, dx: Math.sin(b.yaw), dy: Math.cos(b.yaw),
  x: b.x * floorScale, y: b.z * floorScale, height: b.y * heightScale,
  run: b.run * floorScale, width: b.width * floorScale,
  slope: b.rise * heightScale / (b.run * floorScale),
}))
export const courseProps = [
  { kind: 'drafting case', x: 40.8 * floorScale, y: -38 * floorScale, height: 69 * heightScale, halfWidth: 41, halfDepth: 265, top: 49 },
  { kind: 'sorting organiser', x: 77 * floorScale, y: 53 * floorScale, height: 49 * heightScale, halfWidth: 155, halfDepth: 143, top: 54 },
  // The long pen compartment runs beside the landing strip to close the diagonal cut.
  { kind: 'pen compartment', x: 67 * floorScale, y: 22 * floorScale, height: 49 * heightScale, halfWidth: 49, halfDepth: 179, top: 43 },
  { kind: 'pencil case', x: -47 * floorScale, y: -20 * floorScale, height: 78 * heightScale, halfWidth: 76, halfDepth: 26, top: 18 },
  { kind: 'drafting rack', x: 95 * floorScale, y: -35 * floorScale, height: 69 * heightScale, halfWidth: 33, halfDepth: 104, top: 28 },
  { kind: 'sorting tray', x: 96 * floorScale, y: 62 * floorScale, height: 49 * heightScale, halfWidth: 37, halfDepth: 73, top: 28 },
  { kind: 'book stack', x: -88 * floorScale, y: 52 * floorScale, height: 60 * heightScale, halfWidth: 47, halfDepth: 57, top: 63 },
  { kind: 'writing supply box', x: -109 * floorScale, y: -43 * floorScale, height: 78 * heightScale, halfWidth: 28, halfDepth: 108, top: 42 },
  { kind: 'instrument case', x: 67.5 * floorScale, y: -29 * floorScale, height: 69 * heightScale, halfWidth: 42, halfDepth: 67, top: 44 },
  { kind: 'drafting sketchbook', x: 76 * floorScale, y: -54 * floorScale, height: 69 * heightScale, halfWidth: 94, halfDepth: 30, top: 24 },
  { kind: 'drafting folder', x: 94 * floorScale, y: -54 * floorScale, height: 69 * heightScale, halfWidth: 88, halfDepth: 27, top: 20 },
  { kind: 'sorting bin', x: 117 * floorScale, y: 58 * floorScale, height: 49 * heightScale, halfWidth: 30, halfDepth: 112, top: 46 },
  { kind: 'archive box', x: -73 * floorScale, y: 97 * floorScale, height: 60 * heightScale, halfWidth: 118, halfDepth: 34, top: 52 },
] as const
type Obstacle = { x: number; y: number; height: number; top: number; cos: number; sin: number; halfWidth: number; halfDepth: number }
type LooseProp = Obstacle & {
  asset: string; heading: number; vx: number; vy: number; vz: number; spin: number; fallen: boolean; movable: true
}
const looseAssets = new Set(['Graphite-pencil', 'Red-pencil', 'Eraser', 'Loose-steel-ruler', 'Navy-hardback', 'Oxide-hardback', 'Ruled-notepad'])
export function isLooseDeskAsset(asset: string) { return looseAssets.has(asset) }
function itemBounds(asset: string) {
  const points = assets.get(asset)!.faces.flatMap(face => face.p)
  return {
    halfWidth: Math.max(...points.map(p => Math.abs(p[0]))) * propScale,
    halfDepth: Math.max(...points.map(p => Math.abs(p[2]))) * propScale,
    top: Math.max(...points.map(p => p[1])) * propScale,
  }
}
export const looseDeskProps = deskArt.filter(({ asset }) => isLooseDeskAsset(asset)).map(p => ({
  asset: p.asset, x: p.x * floorScale, y: p.z * floorScale, height: p.y * heightScale,
  heading: -p.yaw, cos: Math.cos(p.yaw), sin: -Math.sin(p.yaw), ...itemBounds(p.asset),
}))
export const obstacles: Obstacle[] = [
  ...deskArt.filter(p => p.asset === 'Open-ring-binder' || p.asset === 'Desk-lamp').map(p => ({
    ...itemBounds(p.asset), x: p.x * floorScale, y: p.z * floorScale,
    height: p.y * heightScale, cos: Math.cos(p.yaw), sin: -Math.sin(p.yaw),
  })),
  ...courseProps.map(prop => ({ ...prop, cos: 1, sin: 0 })),
]
type Support = { height: number; riseX: number; riseY: number } &
  ({ kind: 'desk' | 'ramp' } | { kind: 'bridge'; bridge: typeof bridges[number] })

export function soloSurface(x: number, y: number): Support | undefined {
  if (x >= ramp.x0 && x <= ramp.x1 && y >= ramp.y0 && y <= ramp.y1) {
    const riseY = ramp.rise / (ramp.y1 - ramp.y0)
    return { height: ramp.height + riseY * (y - ramp.y0), riseX: 0, riseY, kind: 'ramp' }
  }
  for (const b of bridges) {
    const dx = x - b.x, dy = y - b.y
    const along = dx * b.dx + dy * b.dy
    if (along >= 0 && along <= b.run && Math.abs(dx * b.dy - dy * b.dx) <= b.width / 2) {
      return { height: b.height + b.slope * along, riseX: b.slope * b.dx, riseY: b.slope * b.dy, kind: 'bridge', bridge: b }
    }
  }
  const desk = decks.find(d => x >= d.x0 && x <= d.x1 && y >= d.y0 && y <= d.y1)
  if (desk) return { height: desk.height, riseX: 0, riseY: 0, kind: 'desk' }
}

const runUp = new Map([
  [1, [-98, -63]], [2, [-86, -72]], [3, [-66, -72]], [4, [-56, -63]],
  [18, [94, -70]], [19, [83, -63]], [20, [64, -64]], [21, [58, -55]], [22, [64, -44]], [23, [82, -44]],
  [38, [-24, 49]], [39, [-35, 62]], [40, [-36, 78]], [41, [-51, 89]],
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
export const checkpoints = [
  { sample: 3.45, label: 'the writing desk turn', width: 160 },
  { sample: 10.5, label: 'the clipboard crossing' },
  { sample: 15.5, label: 'the drafting desk turn', width: 175, guardsLead: true },
  { sample: 23.6, label: 'the jump ramp' },
  { sample: 29.65, label: 'the sorting desk turn', width: 175, guardsLead: true },
  { sample: 36.5, label: 'the notebook crossing' },
  { sample: 41.7, label: 'the reference desk turn', width: 175 },
  { sample: 45.5, label: 'the portfolio crossing' },
]
export const circuit = defineCourse({
  id: 'desk', name: 'Desk Drop', setting: 'Split-level study desks',
  backdrop: '#34345d', accent: '#c2b0ff', kind: 'book',
  points, gateSamples: checkpoints.map(gate => gate.sample), start: pose(points, .12),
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
})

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

function propOverlap(car: LabCar, o: Obstacle) {
  return itemOverlap({
    x: car.x, y: car.y, height: car.z, top: 10, halfWidth: carHalfLength, halfDepth: carHalfWidth,
    cos: Math.cos(car.heading), sin: Math.sin(car.heading),
  }, o)
}

function collideProps(car: LabCar, loose: LooseProp[]) {
  for (const o of [...obstacles, ...loose]) {
    if ('fallen' in o && o.fallen) continue
    const contact = propOverlap(car, o)
    if (!contact) continue
    const { depth: separation, nx: normalX, ny: normalY } = contact
    const item = 'movable' in o ? o as LooseProp : undefined
    const speed = Math.min(0, car.vx * normalX + car.vy * normalY - (item ? contactSpeed(item, contact) : 0))
    car.x += normalX * separation
    car.y += normalY * separation
    if (item && speed < 0) {
      pushProp(item, contact, .7 * speed)
      car.vx -= .62 * speed * normalX
      car.vy -= .62 * speed * normalY
    } else {
      car.vx -= 1.15 * speed * normalX
      car.vy -= 1.15 * speed * normalY
    }
  }
}

function itemExtent(item: Obstacle, x: number, y: number) {
  return Math.abs(x * item.cos + y * item.sin) * item.halfWidth +
    Math.abs(y * item.cos - x * item.sin) * item.halfDepth
}

export function itemOverlap(a: Obstacle, b: Obstacle) {
  if (a.height + a.top < b.height || b.height + b.top < a.height) return
  const dx = a.x - b.x, dy = a.y - b.y
  if (Math.hypot(dx, dy) > Math.hypot(a.halfWidth, a.halfDepth) + Math.hypot(b.halfWidth, b.halfDepth)) return
  let depth = Infinity, nx = 0, ny = 0
  for (const [x, y] of [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]]) {
    const along = dx * x + dy * y
    const overlap = itemExtent(a, x, y) + itemExtent(b, x, y) - Math.abs(along)
    if (overlap <= 0) return
    if (overlap < depth) {
      depth = overlap
      const sign = Math.sign(along) || 1
      nx = x * sign
      ny = y * sign
    }
  }
  // Use the centre of the shared contact span along the tangent.
  const along = -dx * ny + dy * nx
  const aSpan = itemExtent(a, -ny, nx), bSpan = itemExtent(b, -ny, nx)
  const tangent = (Math.max(-bSpan, along - aSpan) + Math.min(bSpan, along + aSpan)) / 2
  return { depth, nx, ny, x: b.x - tangent * ny, y: b.y + tangent * nx }
}

type PropContact = NonNullable<ReturnType<typeof itemOverlap>>

function leverArm(item: LooseProp, { x, y, nx, ny }: PropContact) {
  return (x - item.x) * ny - (y - item.y) * nx
}

function contactSpeed(item: LooseProp, contact: PropContact) {
  return item.vx * contact.nx + item.vy * contact.ny + item.spin * leverArm(item, contact)
}

function pushProp(item: LooseProp, contact: PropContact, speed: number) {
  const arm = leverArm(item, contact)
  const inertia = (item.halfWidth ** 2 + item.halfDepth ** 2) / 3
  const impulse = speed / (1 + arm ** 2 / inertia)
  item.vx += impulse * contact.nx
  item.vy += impulse * contact.ny
  item.spin = Math.max(-10, Math.min(10, item.spin + impulse * arm / inertia))
}

export function stepLooseProps(loose: LooseProp[]) {
  const colliders = [...obstacles, ...loose]
  for (const item of loose) {
    if (item.fallen || (!item.vx && !item.vy && !item.vz && !item.spin)) continue
    item.x += item.vx * fixedStep
    item.y += item.vy * fixedStep
    item.heading += item.spin * fixedStep
    item.cos = Math.cos(item.heading)
    item.sin = Math.sin(item.heading)
    const support = soloSurface(item.x, item.y)
    const next = item.height + item.vz * fixedStep
    if (support && item.height >= support.height - 5 && next <= support.height) {
      item.height = support.height
      item.vz = 0
      item.vx *= .975
      item.vy *= .975
      item.spin *= .963
    } else {
      item.height = next
      item.vz -= 1250 * fixedStep
    }
    if (item.height <= 0) {
      item.fallen = true
      continue
    }
    for (const other of colliders) {
      if (other === item || ('fallen' in other && other.fallen)) continue
      const contact = itemOverlap(item, other)
      if (!contact) continue
      const struck = 'movable' in other ? other as LooseProp : undefined
      const { depth, nx, ny } = contact
      const speed = Math.min(0, contactSpeed(item, contact) - (struck ? contactSpeed(struck, contact) : 0))
      if (speed) {
        pushProp(item, contact, -speed)
        if (struck) pushProp(struck, contact, speed * .52)
      }
      item.x += (depth + .01) * nx
      item.y += (depth + .01) * ny
    }
    if (!item.vz && Math.hypot(item.vx, item.vy) < 2) item.vx = item.vy = 0
    if (!item.vz && Math.abs(item.spin) < .025) item.spin = 0
  }
}

export function soloCar(x: number, y: number, heading: number, speed = 0): LabCar {
  return { ...labCar(x, y, heading, speed), z: soloSurface(x, y)?.height ?? 0 }
}

const rampRetry = soloCar((ramp.x0 + ramp.x1) / 2, points[23].y, Math.PI / 2)

function recoveryAt(car: LabCar, loose: LooseProp[]) {
  const support = soloSurface(car.x, car.y)
  if (!support) return
  if (support.kind === 'ramp') return rampRetry
  if (support.kind === 'bridge') {
    const { bridge: b } = support
    return soloCar(b.x - 55 * b.dx, b.y - 55 * b.dy, Math.atan2(b.dy, b.dx))
  }
  const location = circuit.locate(car.x, car.y)
  const { sample, distance } = location
  if (distance > circuit.widthAt(sample) - carHalfWidth) return
  // The ramp needs a rolling approach. Sample its entry and deck run-up as one recovery site.
  if (sample >= 23 && sample < 24 && car.y >= rampRetry.y && car.y <= ramp.y1) return rampRetry
  if (support.kind !== 'desk') return
  const { x, y, heading } = circuit.pose(sample)
  const target = soloSurface(x, y)
  if (target?.kind !== 'desk' || target.height !== support.height) return
  const to = soloCar(x, y, heading)
  if (![...obstacles, ...loose.filter(o => !o.fallen)].some(o => propOverlap(to, o))) return to
}

export function stepSoloCar(car: LabCar, controls: Controls, loose: LooseProp[] = []) {
  if (car.phase === 'crashed') return
  const x = car.x, y = car.y
  const onGround = car.phase === 'surface' || car.phase === 'landed'
  const before = soloSurface(car.x, car.y)
  if (onGround) {
    stepCar(car, controls)
    collideProps(car, loose)
  } else {
    car.brakeHeld = controls.brake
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
  if (car.phase === 'landed') collideProps(car, loose)
}

export function createDeskProps(): LooseProp[] {
  return looseDeskProps.map(p => ({ ...p, vx: 0, vy: 0, vz: 0, spin: 0, fallen: false, movable: true }))
}

function acceptsDeskGate(index: number, x: number, y: number, lateral: number) {
  const gate = checkpoints[index]
  if (!gate) return Math.abs(lateral) <= circuit.widthAt(circuit.finishSample) + gateAllowance
  const reference = circuit.pose(gate.sample)
  const expected = soloSurface(reference.x, reference.y)
  const actual = soloSurface(x, y)
  if (expected?.kind === 'bridge') return Math.abs(lateral) <= expected.bridge.width / 2 + gateAllowance
  if (expected?.kind === 'ramp') return Math.abs(lateral) <= (ramp.x1 - ramp.x0) / 2 + gateAllowance
  return actual?.kind === 'desk' && actual.height === expected?.height && Math.abs(lateral) <= gate.width! + gateAllowance
}

export function deskGridClear(car: LabCar, props: LooseProp[]) {
  if ([...obstacles, ...props.filter(p => !p.fallen)].some(o => propOverlap(car, o))) return false
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  return [-1, 1].every(end => [-1, 1].every(side => {
    const surface = soloSurface(car.x + end * carHalfLength * cos - side * carHalfWidth * sin,
      car.y + end * carHalfLength * sin + side * carHalfWidth * cos)
    return surface?.kind === 'desk' && surface.height === car.z
  }))
}

export function deskDriver(initial: LabCar, props: LooseProp[], occupied: (candidate: LabCar) => boolean = () => false,
  nextGate = 0) {
  let car = initial
  const progress = { laps: 0, nextGate }
  let checkpoint = { ...car }
  let downFor = 0
  let time = 0
  let lapAt = 0
  let recovery = 0
  let best: number | undefined
  let last: number | undefined
  let recoverySampledAt = 0
  let missed: string | undefined
  let missedUntil = 0
  function recover() {
    const colliders = [...obstacles, ...props.filter(p => !p.fallen)]
    const dx = Math.cos(checkpoint.heading), dy = Math.sin(checkpoint.heading)
    const candidates = [checkpoint, ...[25, 48, 72].flatMap(offset => [
      soloCar(checkpoint.x + dy * offset, checkpoint.y - dx * offset, checkpoint.heading),
      soloCar(checkpoint.x - dy * offset, checkpoint.y + dx * offset, checkpoint.heading),
      soloCar(checkpoint.x - dx * offset, checkpoint.y - dy * offset, checkpoint.heading),
    ])]
    const clear = candidates.find(p => soloSurface(p.x, p.y)?.kind === 'desk' &&
      p.z === checkpoint.z && !occupied(p) && !colliders.some(o => propOverlap(p, o)))
    if (!clear && occupied(checkpoint)) return
    car = { ...(clear ?? checkpoint), charge: car.charge }
    recovery++
    downFor = 0
  }

  return {
    get car() { return car },
    get laps() { return progress.laps },
    get gate() { return progress.nextGate },
    get recovery() { return recovery },
    get time() { return time - lapAt },
    get best() { return best },
    get last() { return last },
    get missed() { return time < missedUntil ? missed : undefined },
    recover,
    tick(controls: Controls, recoverFalls = true) {
      if (time || controls.gas || controls.brake || controls.boost) time += fixedStep
      if (car.phase === 'crashed') {
        downFor += fixedStep
        if (recoverFalls && downFor > .55) recover()
        return
      }
      const previous = { x: car.x, y: car.y }
      const support = soloSurface(car.x, car.y)
      if ((car.phase === 'surface' || car.phase === 'landed') && support && support.kind !== 'desk') {
        checkpoint = recoveryAt(car, props) ?? checkpoint
      }
      stepSoloCar(car, controls, props)
      if (car.phase !== 'surface' && car.phase !== 'landed') {
        // A glancing exit can leave the timber just as the car crosses the gate.
        const gate = checkpoints[progress.nextGate]
        if (gate && car.phase === 'fall') {
          const { x, y } = circuit.pose(gate.sample)
          const crossing = soloSurface(x, y)
          if (crossing?.kind === 'bridge' && Math.abs(car.z - crossing.height) <= carHalfWidth) {
            advanceLap(progress, previous, car, circuit, acceptsDeskGate)
          }
        }
        return
      }
      const finish = advanceLap(progress, previous, car, circuit, acceptsDeskGate)
      if (finish !== undefined) {
        last = time - lapAt
        best = Math.min(best ?? last, last)
        lapAt = time
        missedUntil = 0
      } else if (crossesFinish(previous, car, circuit, acceptsDeskGate)) {
        missed = checkpoints[progress.nextGate]?.label
        missedUntil = time + 4
        progress.nextGate = 0
      }
      // A safe place to resume driving does not grant any skipped lap checkpoints.
      if (time >= recoverySampledAt + .15) {
        checkpoint = recoveryAt(car, props) ?? checkpoint
        recoverySampledAt = time
      }
      return finish
    },
  }
}

export function soloSession() {
  const props = createDeskProps()
  const driver = deskDriver(soloCar(circuit.start.x, circuit.start.y, circuit.start.heading), props)
  const tickDriver = driver.tick
  return Object.assign(driver, { props, tick(controls: Controls) {
    stepLooseProps(props)
    tickDriver(controls)
  } })
}
