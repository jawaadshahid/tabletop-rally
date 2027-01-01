// Driving for the Garage Shed, with the handling and air physics of Desk
// Drop. All gameplay data comes from garage-track.json, which
// art/garage/export_garage.py writes from the Blender file's Route, Surfaces,
// Collision, Loose and Markers collections.
//
// The course is three-dimensional: the car drives on whichever authored
// surface is under it (floor, bench, planks, the scooter deck, the drawer),
// can run underneath one surface while another passes overhead, launches off
// slopes and falls off edges. Rails exist only where Blender placed them.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'
import { boostedMost, clearDrift, fixedStep, stepCar } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { bodyHeight, leanOf, planTumble, restingLift, tumbleAt } from './tumble.ts'
import { crashBody, fallGravity, leanFrom, lies, placeOf, stepCrashBody, turnOf } from './crash-body.ts'
import type { CrashBody } from './crash-body.ts'
import type { Tumble } from './tumble.ts'
import { beltAt, onward, stepHazards } from './gym.ts'
import type { GarageGym } from './gym.ts'

export type GarageBox = { name?: string; x: number; y: number; halfX: number; halfY: number; heading: number; z0: number; z1: number }
/** A solid: a box, or anything convex and upright when it has an outline (its corners, measured from x, y). */
export type GarageCollider = GarageBox & { outline?: [number, number][] }
export type GarageZone = GarageBox & { level?: number }
export type GarageSurfaceGroup = { kind: string; grip: number; noRecover: boolean; ice?: boolean; tris: number[]
  /** Wet paint or oil: the linear colour tyres pick up here. */
  paint?: [number, number, number] }
export type GarageLooseSpec = { name: string; x: number; y: number; z: number; heading: number; halfX: number; halfY: number; top: number }
/** The mower blade the game spins, and the zone on the folded handle that sets it off. */
export type GarageSpinner = { name: string; x: number; y: number; z: number; halfLength: number; halfWidth: number; trigger: GarageZone }
/** The pressure washer by the garage door: its foot pedal, and the box its jet of water crosses (along +x). */
export type GarageWasher = { name: string; x: number; y: number; trigger: GarageZone; jet: GarageZone }
/** The floor within the track, between the tape and the solid objects: rows of run lengths, outside first, from x, y. */
export type GarageArea = { x: number; y: number; cell: number; rows: number[][] }
export type GarageTrack = {
  id: string
  name: string
  unitsPerMetre: number
  halfWidth: number
  railWidth: number
  points: [number, number, number][]
  /** z only where the start or a gate is not on the floor, or has road above or below it. */
  start: { x: number; y: number; heading: number; z?: number }
  gates: { x: number; y: number; z?: number; label: string; halfWidth: number }[]
  surfaces: GarageSurfaceGroup[]
  colliders: GarageCollider[]
  loose: GarageLooseSpec[]
  spinner?: GarageSpinner | null
  washer?: GarageWasher | null
  gym?: GarageGym | null
  area?: GarageArea | null
  shade: GarageZone[]
  overhead: GarageZone[]
  noRecover: GarageZone[]
  toSun: [number, number, number]
  lightmap: { encoding: string; levels: number; top: number }
  /** Baked light on the course, linear RGB, one every `lightEvery` points. */
  light: [number, number, number][]
  lightEvery: number
}

export type GarageCar = {
  x: number; y: number; z: number; heading: number; vx: number; vy: number; vz: number
  pitch: number; roll: number
  phase: 'surface' | 'jump' | 'fall' | 'landed' | 'crashed'
  airborneFor: number; pitchAtTakeoff: number; peak: number
  turn: number         // how fast it is being steered round, rad/s, or was when it left the ground
  lean: number         // which way it goes over the edge it fell off: see leanOf
  launchKind: string   // the kind of surface the car last left, to tell a bent blade tip from a ledge
  lift: number         // how far the body rides above the ground under its middle, from where the four wheels stand
  tyres?: (Coating | undefined)[]
  /** In a fall that it will not survive: it drops and turns as a toy does. This is how it was moving a step ago. */
  leaping?: boolean        // a power-up: thrown by its jets, and not yet on a road again. It may come down on one further on
  doomed?: [vx: number, vy: number, vz: number]
  foretold?: boolean       // whether that has been worked out for this flight
  tipped?: { pitch: number; roll: number }     // how it was turned as it touched down
  wreck?: GarageWreck      // while it is crashed: how the crash is playing out
  caught?: boolean         // something has hold of it until it boosts or uses what it carries: the Beach's jellyfish
  fends?: boolean          // it has just used oil, jets or its horn (power-ups.ts) while something had hold of it
  supercharge?: number     // a power-up: seconds of supercharged boost left (driving.ts)
  charge?: number; slide?: number; rearSlip?: number; brakeHeld?: boolean   // boost and drift, kept by the shared stepCar
}
/** `fade` is how much of the car is still to be seen, 1 to 0; `angle` how far it has gone over, on top of its own pitch and roll. */
export type GarageWreck = Tumble & { body?: CrashBody; stuck?: boolean; clock: number; fade: number; angle: number; from: { pitch: number; roll: number; heading: number } }
/** `ice`: slippery to steer on, but nothing to slow a car down. */
export type Support = { height: number; gx: number; gy: number; kind: string; grip: number; noRecover: boolean; ice?: boolean
  paint?: [number, number, number] }
type Solid = { name?: string; x: number; y: number; z0: number; z1: number; cos: number; sin: number; halfX: number; halfY: number
  outline?: [number, number][]
  axes?: [number, number][] }   // of an outline: the directions its sides face
export type LooseProp = Solid & {
  name: string; heading: number; top: number; vx: number; vy: number; vz: number; spin: number; fallen: boolean
}

const gravity = 1250
const stepUp = 6            // the car climbs any lip lower than this
const clearance = 2         // ground clearance of the body, for colliders
const crashDrop = 220       // a fall longer than this ends in a crash
const bladeDrop = 400       // ...except off the tip of the mower blade, which is a jump and lands on the floor
export const wreckRest = .3 // a crashed car tumbles, lies there for this many seconds
const wreckTime = 1.9       // s it is given to come to rest
export const wreckFade = .45 // ...then fades away, and is put back on the course
/** The most units of road a car on its jets may gain by flying so far: enough to leap what stands on a bend, and too little to skip any of the track. */
export const leapGain = (flown: number) => flown * 1.25 + 150
const strayFor = 1          // s a car that has come down from its jets off every road has to find one
const offCourseDrop = 90    // landing this far below the course means you fell off it
const cell = 96
// Tyre centres in the car's frame, matching art/garage/car/build_coupe.py.
export const wheels: readonly [number, number][] = [[-11.6, -8.2], [-11.6, 8.2], [11, -8.2], [11, 8.2]]
const wheelReach = 14       // a wheel this far above or below the middle of the car is off the ground or against a wall
const gutterSlide = 520     // units/s² per unit of slope: a gutter's curved sides let a car slide back to the bottom, and on down
const paintDrag = .5        // 1/s of speed lost in spilt paint
const slipDrag = 1.1        // ...and on oil or a soaked floor, where the tyres hardly push either
const plateDrag = 3.2, plateCrawl = 80   // ...and bumping over loose weight plates, down to this speed: backing off them is no slower than usual
const plateLanding = .5     // share of its speed a car keeps when it comes down among them
const holeDrag = .55        // 1/s of speed lost for each wheel in a pothole
const holePull = .7         // rad/s towards the side whose wheel is in it
const holeHop = .28, holeHopTop = 105   // the kick on the way out: a share of the speed, up to this many units/s

/** Uniform grid over the plan, for surfaces and colliders. */
function grid<T>(items: T[], bounds: (item: T) => [number, number, number, number]) {
  const cells = new Map<number, T[]>()
  const key = (i: number, j: number) => i * 4096 + j
  for (const item of items) {
    const [x0, x1, y0, y1] = bounds(item)
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) {
      for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++) {
        const k = key(i, j)
        const list = cells.get(k)
        if (list) list.push(item)
        else cells.set(k, [item])
      }
    }
  }
  const none: T[] = []
  return (x: number, y: number) => cells.get(key(Math.floor(x / cell), Math.floor(y / cell))) ?? none
}

type Triangle = { ax: number; ay: number; bx: number; by: number; cx: number; cy: number; d: number
  h0: number; gx: number; gy: number; group: GarageSurfaceGroup }

/** Tells whether a spot is on the floor between the tape and the solid objects. */
export function trackArea({ area }: GarageTrack) {
  if (!area) return () => true
  const rows = area.rows.map(runs => runs.flatMap((run, i) => Array<boolean>(run).fill(i % 2 === 1)))
  return (x: number, y: number) => !!rows[Math.floor((y - area.y) / area.cell)]?.[Math.floor((x - area.x) / area.cell)]
}
/** Is a car at this height, on this part of the road, down on the floor? There the tape and the objects are its limits. */
export const floorLevel = (course: GarageCourse, z: number, sample: number) => z < 14 && course.pose(sample).z < 14

export function garageWorld(track: GarageTrack) {
  const triangles: Triangle[] = []
  for (const group of track.surfaces) {
    const t = group.tris
    for (let i = 0; i + 8 < t.length; i += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = t.slice(i, i + 9)
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if (Math.abs(d) < 1e-9) continue
      // Plane z = h0 + gx * x + gy * y.
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const gx = -nx / nz, gy = -ny / nz
      triangles.push({ ax, ay, bx, by, cx, cy, d, h0: az - gx * ax - gy * ay, gx, gy, group })
    }
  }
  const trianglesNear = grid(triangles, t => [Math.min(t.ax, t.bx, t.cx), Math.max(t.ax, t.bx, t.cx),
    Math.min(t.ay, t.by, t.cy), Math.max(t.ay, t.by, t.cy)])
  const solids: Solid[] = track.colliders.map(c => ({ name: c.name, x: c.x, y: c.y, z0: c.z0, z1: c.z1, halfX: c.halfX, halfY: c.halfY,
    cos: Math.cos(c.heading), sin: Math.sin(c.heading), outline: c.outline, axes: c.outline && sideAxes(c.outline) }))
  const solidsNear = grid(solids, s => {
    const r = Math.hypot(s.halfX, s.halfY) + carHalfLength
    return [s.x - r, s.x + r, s.y - r, s.y + r]
  })

  /** Highest surface at (x, y) no higher than z + reach. */
  function support(x: number, y: number, z: number, reach = stepUp): Support | undefined {
    let best: Triangle | undefined, height = -Infinity
    for (const t of trianglesNear(x, y)) {
      const l1 = ((t.by - t.cy) * (x - t.cx) + (t.cx - t.bx) * (y - t.cy)) / t.d
      const l2 = ((t.cy - t.ay) * (x - t.cx) + (t.ax - t.cx) * (y - t.cy)) / t.d
      if (l1 < -1e-6 || l2 < -1e-6 || l1 + l2 > 1 + 1e-6) continue
      const h = t.h0 + t.gx * x + t.gy * y
      // Spills sit a hair above the bench; prefer them when heights tie.
      if (h <= z + reach && (h > height + .01 || (h > height - .01 && t.group.grip < (best?.group.grip ?? 1)))) {
        best = t
        height = h
      }
    }
    if (!best) return
    return { height, gx: best.gx, gy: best.gy, kind: best.group.kind, grip: best.group.grip, noRecover: best.group.noRecover,
      paint: best.group.paint, ice: best.group.ice }
  }

  function inZone(zones: GarageZone[], x: number, y: number, z: number) {
    return zones.find(zone => {
      if (z < zone.z0 || z > zone.z1) return false
      const c = Math.cos(zone.heading), s = Math.sin(zone.heading)
      const dx = x - zone.x, dy = y - zone.y
      return Math.abs(dx * c + dy * s) <= zone.halfX && Math.abs(-dx * s + dy * c) <= zone.halfY
    })
  }

  const withinTrack = trackArea(track)

  // The blade's spin: angle, speed in rad/s, how far is left of the current turn, and a rest before the next.
  const blade: GarageBlade = { angle: 0, speed: 0, left: 0, rest: 0, spun: 0 }
  return { support, solidsNear, solids, inZone, withinTrack, triangles, blade, spinner: track.spinner ?? undefined,
    gym: track.gym ?? undefined, gymClock: 0,
    washer: track.washer ?? undefined, hits: [] as GarageHit[], water: { clock: Infinity, fired: 0, pressed: false } as GarageWater }
}
export type GarageWorld = ReturnType<typeof garageWorld>

/** Something a car ran into, by the name it has in Blender, and how fast. Kept for the sound, which empties the list. */
/** `car` is told by things that move, for a room's server to know whose hit it was. */
export type GarageHit = { name: string; speed: number; car?: object }
export function noteHit(world: Pick<GarageWorld, 'hits'>, name: string | undefined, speed: number, car?: object) {
  if (name && speed > 5 && world.hits.length < 24) world.hits.push({ name, speed, ...(car && { car }) })
}

export type GarageBlade = { angle: number; speed: number; left: number; rest: number; spun: number }
// The course crosses the blade, so it only ever turns a whole turn and stops in line with the ramp again.
const spinTurn = 2 * Math.PI  // how far it turns each time it is set off (a half turn would line up too)
export const spinTop = 12     // rad/s
const spinUp = 40             // rad/s per second
const spinBrake = 16          // rad/s per second, slowing to a stop in line
const spinRest = 1.2          // seconds before it can be set off again
const spinDanger = 3          // rad/s: faster than this and a car on the blade is thrown off
const flingSide = 150, flingUp = 170

/**
 * The upturned mower's blade. A car on the ground on the folded handle (the trigger zone, where a slower
 * jump off the blade lands) pulls the starter: the blade goes round once, in about a second, and stops where
 * it began, a bridge across the deck. Any car on the blade while it spins is thrown off sideways and crashes.
 * Call once per fixed step with every car, or with none: a turn that has begun must be finished.
 */
export function stepBlade(world: GarageWorld, cars: GarageCar[]) {
  const spec = world.spinner, blade = world.blade
  if (!spec) return
  blade.rest = Math.max(0, blade.rest - fixedStep)
  if (!blade.left && !blade.rest) {
    for (const car of cars) {
      if ((car.phase === 'surface' || car.phase === 'landed') && world.inZone([spec.trigger], car.x, car.y, car.z)) {
        blade.left = spinTurn
        blade.spun++
        break
      }
    }
  }
  if (!blade.left) return
  blade.speed = Math.min(spinTop, blade.speed + spinUp * fixedStep, Math.sqrt(2 * spinBrake * blade.left))
  blade.left -= blade.speed * fixedStep
  if (blade.left <= 0) {
    blade.left = blade.speed = 0
    blade.rest = spinRest
  }
  blade.angle = blade.left ? spinTurn - blade.left : 0
  if (blade.speed < spinDanger) return
  for (const car of cars) {
    if (car.phase !== 'surface' && car.phase !== 'landed') continue
    if (world.support(car.x, car.y, car.z)?.kind !== 'blade') continue
    noteHit(world, 'MowerBlade', 300, car)
    // The blade turns anticlockwise (towards +y at the +x end), so that is the way it flings.
    const side = car.x >= spec.x ? 1 : -1
    car.vy += side * (flingSide + 4 * blade.speed)
    car.vx *= .6
    car.vz = flingUp
    clearDrift(car)
    car.phase = 'fall'
    car.airborneFor = 0
    car.peak = car.z
    car.launchKind = 'floor'
  }
}

/** Seconds since the washer was last set off (Infinity: never), how often it has been, and whether a wheel is on the pedal. */
export type GarageWater = { clock: number; fired: number; pressed: boolean }
export const washerWarn = .3         // the nozzle spits before the jet comes: time to brake or swerve
export const washerJet = 1.6         // seconds the jet blows
export const washerWet = 5           // seconds the floor takes to dry after it
const washerRest = 10                // seconds from one firing until the pedal works again
// Units/s² across the lane, and rad/s² of slew at the nose, at the far end of the jet's reach; at the nozzle it is jetClose times
// as strong. It never drives a car faster than jetTop.
const jetPush = 4200, jetSpin = 9, jetClose = 6, jetTop = 1100
const wetGrip = .3                   // grip on the soaked floor, coming back as it dries

/** Is the jet blowing? */
export const jetOn = (water: GarageWater) => water.clock >= washerWarn && water.clock < washerWarn + washerJet
/** How wet the floor in front of the nozzle is, 0 to 1. */
export function wetness(water: GarageWater) {
  const t = water.clock - washerWarn
  return t < 0 || t > washerJet + washerWet ? 0 : Math.min(1, t / .25, (washerJet + washerWet - t) / washerWet)
}
export function wetFloor(washer: GarageWasher | null | undefined, water: GarageWater | undefined, x: number, y: number, z: number) {
  const jet = washer?.jet, wet = water && wetness(water)
  if (!jet || !wet || z < jet.z0 || z > jet.z1) return 0
  return Math.abs(x - jet.x) < jet.halfX && Math.abs(y - jet.y) < jet.halfY * 1.8 ? wet : 0
}

// Use the same rolling distance and cut-off for grip and visible prints.
export const dryTyre = .04
export function worn(amount: number, distance: number) {
  const left = amount * Math.exp(-distance / 520)
  return left < dryTyre ? 0 : left
}
type Coating = { kind: 'oil' | 'spill' | 'water'; amount: number }
function coat(car: GarageCar, index: number, ground: Support, water: number, distance: number) {
  const kind = water > dryTyre ? 'water' : ground.paint ? (ground.kind === 'oil' ? 'oil' : 'spill') : undefined
  if (kind) {
    const tyres = car.tyres ??= []
    const tyre = tyres[index] ??= { kind, amount: 0 }
    tyre.kind = kind
    tyre.amount = kind === 'water' ? water : 1
  } else if (car.tyres?.[index]) {
    const tyre = car.tyres[index]
    tyre.amount = worn(tyre.amount, distance)
    if (!tyre.amount) car.tyres[index] = undefined
  }
}

function residue(tyres: GarageCar['tyres']) {
  let grip = 1, drag = 0
  if (tyres) for (const tyre of tyres) {
    if (!tyre) continue
    const weight = tyre.amount / wheels.length
    // Oil lets the car slide, paint resists rolling, water is between the two.
    grip -= weight * (tyre.kind === 'oil' ? .76 : tyre.kind === 'water' ? .45 : .16)
    drag += weight * (tyre.kind === 'spill' ? .42 : tyre.kind === 'water' ? .18 : .06)
  }
  return { grip, drag }
}

/**
 * The pressure washer. A wheel on its pedal fires a jet across the lane just behind that car: any car in it is
 * shoved sideways and slewed round, and the floor stays slippery until it dries. Call once per fixed step with every car.
 */
export function stepWasher(world: GarageWorld, cars: GarageCar[]) {
  const spec = world.washer, water = world.water
  if (!spec) return
  water.clock += fixedStep
  const grounded = cars.filter(car => car.phase === 'surface' || car.phase === 'landed')
  water.pressed = grounded.some(car => world.inZone([spec.trigger], car.x, car.y, car.z))
  if (water.pressed && water.clock > washerRest) {
    water.clock = 0
    water.fired++
  }
  if (!jetOn(water)) return
  for (const car of grounded) {
    if (!world.inZone([spec.jet], car.x, car.y, car.z)) continue
    const far = Math.max(0, (car.x - spec.jet.x + spec.jet.halfX) / (2 * spec.jet.halfX))
    const force = 1 + (jetClose - 1) * (1 - far) ** 2
    car.vx = Math.max(car.vx, Math.min(jetTop, car.vx + jetPush * force * fixedStep))
    car.heading += Math.sign(Math.sin(car.heading)) * -jetSpin * force * fixedStep * .5
  }
}

/** The home gym's kettlebell, shop vacuum and robot vacuum (gym.ts). Call once per fixed step with every car; the treadmill is part of the driving. */
export function stepGym(world: GarageWorld, cars: GarageCar[]) {
  if (!world.gym) return
  world.gymClock = onward(world.gymClock, fixedStep)
  stepHazards(world.gym, world.gymClock, cars, fixedStep, (name, speed, car) => noteHit(world, name, speed, car))
}

// ------------------------------------------------------------ contacts
/** The direction each side of an outline faces, as unit vectors. */
function sideAxes(outline: [number, number][]) {
  return outline.map(([x, y], i): [number, number] => {
    const [nextX, nextY] = outline[(i + 1) % outline.length]
    const length = Math.hypot(nextX - x, nextY - y)
    return [(nextY - y) / length, (x - nextX) / length]
  })
}
/** How far a solid reaches from its middle along a direction, back and forward. */
function span(item: Solid, x: number, y: number): [number, number] {
  if (!item.outline) {
    const reach = Math.abs(x * item.cos + y * item.sin) * item.halfX + Math.abs(y * item.cos - x * item.sin) * item.halfY
    return [-reach, reach]
  }
  let low = Infinity, high = -Infinity
  for (const [px, py] of item.outline) {
    const along = px * x + py * y
    low = Math.min(low, along)
    high = Math.max(high, along)
  }
  return [low, high]
}
const axesOf = (item: Solid): [number, number][] => item.axes ?? [[item.cos, item.sin], [-item.sin, item.cos]]

/** Separating-axis test of two upright solids, boxes turned about Z or convex outlines, with a height overlap check. */
export function boxOverlap(a: Solid, b: Solid) {
  if (a.z1 <= b.z0 || b.z1 <= a.z0) return
  const dx = a.x - b.x, dy = a.y - b.y
  if (Math.hypot(dx, dy) > Math.hypot(a.halfX, a.halfY) + Math.hypot(b.halfX, b.halfY)) return
  let depth = Infinity, nx = 0, ny = 0
  for (const axes of [axesOf(a), axesOf(b)]) {
    for (const [x, y] of axes) {
      const along = dx * x + dy * y
      const [aLow, aHigh] = span(a, x, y), [bLow, bHigh] = span(b, x, y)
      // How far a would have to move forward along this direction to come clear of b, or back.
      const forward = bHigh - aLow - along, back = aHigh + along - bLow
      const overlap = Math.min(forward, back)
      if (overlap <= 0) return
      if (overlap < depth) {
        depth = overlap
        const sign = forward <= back ? 1 : -1
        nx = x * sign
        ny = y * sign
      }
    }
  }
  const along = -dx * ny + dy * nx
  const [aLow, aHigh] = span(a, -ny, nx), [bLow, bHigh] = span(b, -ny, nx)
  const tangent = (Math.max(bLow, along + aLow) + Math.min(bHigh, along + aHigh)) / 2
  return { depth, nx, ny, x: b.x - tangent * ny, y: b.y + tangent * nx }
}
type Contact = NonNullable<ReturnType<typeof boxOverlap>>

export function carBody(car: GarageCar): Solid {
  return { x: car.x, y: car.y, z0: car.z + clearance, z1: car.z + bodyHeight, halfX: carHalfLength, halfY: carHalfWidth,
    cos: Math.cos(car.heading), sin: Math.sin(car.heading) }
}

function leverArm(item: LooseProp, { x, y, nx, ny }: Contact) {
  return (x - item.x) * ny - (y - item.y) * nx
}
function contactSpeed(item: LooseProp, contact: Contact) {
  return item.vx * contact.nx + item.vy * contact.ny + item.spin * leverArm(item, contact)
}
function pushProp(item: LooseProp, contact: Contact, speed: number) {
  const arm = leverArm(item, contact)
  const inertia = (item.halfX ** 2 + item.halfY ** 2) / 3
  const impulse = speed / (1 + arm ** 2 / inertia)
  item.vx += impulse * contact.nx
  item.vy += impulse * contact.ny
  item.spin = Math.max(-12, Math.min(12, item.spin + impulse * arm / inertia))
}

// Suppress repeated kicks when leaning on a wall. At racing speed leave
// enough room to turn away even if the driver keeps the accelerator down.
function rebound(speed: number) {
  return Math.min(220, Math.max(0, speed - 50) * .78)
}

function collideCar(world: GarageWorld, car: GarageCar, loose: LooseProp[]) {
  const body = carBody(car)
  const near = world.solidsNear(car.x, car.y)
  let touching = false
  for (const o of [...near, ...loose]) {
    if ('fallen' in o && o.fallen) continue
    body.x = car.x
    body.y = car.y
    const contact = boxOverlap(body, o)
    if (!contact) continue
    touching = true
    const { depth, nx, ny } = contact
    const item = 'fallen' in o ? o as LooseProp : undefined
    const speed = Math.min(0, car.vx * nx + car.vy * ny - (item ? contactSpeed(item, contact) : 0))
    car.x += nx * depth
    car.y += ny * depth
    noteHit(world, o.name, -speed)
    if (item && speed < 0) {
      pushProp(item, contact, .7 * speed)
      const shove = -.62 * speed + rebound(-speed - 130)
      car.vx += shove * nx
      car.vy += shove * ny
    } else {
      const shove = rebound(-speed) - speed
      car.vx += shove * nx
      car.vy += shove * ny
    }
  }
  // Wedged between two things a car never quite stops, and the brake only turns into reverse once it has.
  if (touching && Math.hypot(car.vx, car.vy) < .5) car.vx = car.vy = 0
}

export function createLooseProps(track: GarageTrack): LooseProp[] {
  return track.loose.map(p => ({ name: p.name, x: p.x, y: p.y, z0: p.z, z1: p.z + p.top, top: p.top, heading: p.heading,
    cos: Math.cos(p.heading), sin: Math.sin(p.heading), halfX: p.halfX, halfY: p.halfY,
    vx: 0, vy: 0, vz: 0, spin: 0, fallen: false }))
}

export function stepLooseProps(world: GarageWorld, loose: LooseProp[]) {
  for (const item of loose) {
    if (item.fallen || (!item.vx && !item.vy && !item.vz && !item.spin)) continue
    item.x += item.vx * fixedStep
    item.y += item.vy * fixedStep
    item.heading += item.spin * fixedStep
    item.cos = Math.cos(item.heading)
    item.sin = Math.sin(item.heading)
    const support = world.support(item.x, item.y, item.z0, 3)
    const next = item.z0 + item.vz * fixedStep
    if (support && item.z0 >= support.height - 3 && next <= support.height) {
      item.z0 = support.height
      item.vz = 0
      const drag = support.grip < 1 ? .99 : .975
      item.vx *= drag
      item.vy *= drag
      item.spin *= .963
    } else {
      item.z0 = next
      item.vz -= gravity * fixedStep
    }
    item.z1 = item.z0 + item.top
    if (item.z0 < -200) {
      item.fallen = true
      continue
    }
    for (const other of [...world.solidsNear(item.x, item.y), ...loose]) {
      if (other === item || ('fallen' in other && other.fallen)) continue
      const contact = boxOverlap(item, other)
      if (!contact) continue
      const struck = 'fallen' in other ? other as LooseProp : undefined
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

// ------------------------------------------------------------ the car
export function garageCar(world: GarageWorld, x: number, y: number, heading: number, z = 0): GarageCar {
  const ground = world.support(x, y, z + stepUp)
  const car: GarageCar = { x, y, heading, vx: 0, vy: 0, z: ground?.height ?? z, vz: 0, pitch: 0, roll: 0,
    tyres: undefined, phase: 'surface', airborneFor: 0, pitchAtTakeoff: 0, turn: 0, lean: 0, peak: z, launchKind: 'floor', lift: 0 }
  if (ground) seatCar(world, car, ground, 1)
  return car
}

/** Do all four tyres rest on something, with the car no more than slightly on its side? */
function sitsFlat(world: GarageWorld, car: GarageCar) {
  if (Math.abs(car.roll) > .07) return false
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  return wheels.every(([along, across]) => {
    const under = world.support(car.x + along * cos - across * sin, car.y + along * sin + across * cos, car.z, wheelReach)
    const tyre = car.z + car.lift + along * Math.sin(car.pitch) - across * Math.sin(car.roll)
    return !!under && Math.abs(under.height - tyre) < 1.5
  })
}

/** Can this car pull away forwards, or is its nose against something, such as the end of a wedge? */
function pullsAway(world: GarageWorld, car: GarageCar) {
  const trial = { ...car, tyres: car.tyres?.map(t => t && { ...t }) }, heard = world.hits.length
  for (let i = 0; i < 60; i++) stepGarageCar(world, trial, { left: false, right: false, gas: true, brake: false }, [])
  world.hits.length = heard
  return trial.phase !== 'crashed' && (trial.x - car.x) * Math.cos(car.heading) + (trial.y - car.y) * Math.sin(car.heading) > 4
}

/**
 * Sit the car on its four wheels: nose up as the front ones meet a ramp, one corner down as a wheel finds a hole.
 * The driving itself still follows the ground under the middle of the car. Returns the wheels in a pothole on each side.
 */
function seatCar(world: GarageWorld, car: GarageCar, ground: Support, settle: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const holes: [number, number] = [0, 0]
  const heights = wheels.map(([along, across], index) => {
    const dx = along * cos - across * sin, dy = along * sin + across * cos
    const under = world.support(car.x + dx, car.y + dy, car.z, wheelReach)
    if (under && Math.abs(under.height - car.z) <= 7) {
      const water = wetFloor(world.washer, world.water, car.x + dx, car.y + dy, car.z)
      if (under.paint || water || car.tyres?.[index]) {
        coat(car, index, under, water, Math.hypot(car.vx - car.turn * dy, car.vy + car.turn * dx) * fixedStep)
      }
    }
    if (under?.kind === 'pothole') holes[across > 0 ? 1 : 0]++
    if (under && Math.abs(under.height - car.z) < wheelReach) return under.height - car.z
    // Nothing for this wheel to stand on: carry on the slope the car is on.
    return ground.kind === 'pothole' ? 0 : ground.gx * dx + ground.gy * dy
  })
  const rear = (heights[0] + heights[1]) / 2, front = (heights[2] + heights[3]) / 2
  const left = (heights[0] + heights[2]) / 2, right = (heights[1] + heights[3]) / 2
  car.pitch += settle * (Math.atan((front - rear) / 22.6) - car.pitch)
  // A positive roll drops the right-hand side.
  car.roll += settle * (Math.atan((left - right) / 16.4) - car.roll)
  // Over a crest the body rests on its belly instead of sinking into it.
  car.lift += settle * (Math.max(-1.5, (front + rear) / 2) - car.lift)
  return holes
}

/** Is there a surface here too high to climb and too low to drive under, such as the low end of a ramp seen from the side? */
function noHeadroom(world: GarageWorld, x: number, y: number, z: number) {
  const over = world.support(x, y, z, bodyHeight + clearance)
  return !!over && over.height > z + stepUp
}

/** The car is wrecked: it hits the ground at a speed, bounces and goes over (tumble.ts). `stuck` keeps it where it is. */
function crash(world: GarageWorld, car: GarageCar, impact: number, stuck = false) {
  noteHit(world, 'Crash', impact)
  const tumble = planTumble(car, impact, stuck)
  clearDrift(car)
  car.phase = 'crashed'
  car.wreck = { ...tumble, stuck, clock: 0, fade: 1, angle: 0, from: { pitch: car.pitch, roll: car.roll, heading: car.heading } }
  if (!stuck) {
    // It strikes the ground turned as it was in the air, and still turning.
    if (car.tipped) Object.assign(car, car.tipped)
    const { heading, lean } = car, [over, side] = car.doomed ? airTurn(car) : [0, 0], cos = Math.cos(heading), sin = Math.sin(heading)
    const nose = over * Math.sign(Math.cos(lean)), roll = side * Math.sin(lean)
    car.wreck.body = crashBody(car.x, car.y, car.z, turnOf(car), [car.vx, car.vy, -impact], [-sin * nose - cos * roll, cos * nose - sin * roll, car.turn * .5])
    car.lift = restingLift(car, tumble.towards, 0)
    return
  }
  car.vz = Math.min(230, .27 * impact)
  car.lift = restingLift(car, tumble.towards, 0)
  if (stuck) car.vx = car.vy = 0
  else {
    const push = tumble.kind === 'tip' ? 25 : 75
    car.vx = .48 * car.vx + Math.cos(tumble.towards) * push
    car.vy = .48 * car.vy + Math.sin(tumble.towards) * push
  }
}

/** One step of a crash. True once the car has faded away. The session calls it in place of stepGarageCar. */
export function stepWreck(world: GarageWorld, car: GarageCar, loose: LooseProp[] = []) {
  const wreck = car.wreck
  if (!wreck) return true
  wreck.clock += fixedStep
  wreck.fade = Math.max(0, Math.min(1, 1 - (wreck.clock - wreck.seconds - wreckRest) / wreckFade))
  // Thrown by something, such as the Kitchen's knife: it goes over the way that was meant for it, and then as it lands.
  if (!wreck.body && !wreck.stuck && (wreck.halves || wreck.kind === 'tip')) {
    // Up high enough to be seen turning, and most of the way round before it is down.
    const { towards, spin, halves } = wreck, up = 300 + 1.2 * Math.max(car.vz, 0), air = 2 * up / fallGravity, rate = Math.min(18, .8 * (halves || .6) * Math.PI / air)
    wreck.body = crashBody(car.x, car.y, car.z, turnOf(car), [car.vx, car.vy, up], [-Math.sin(towards) * rate, Math.cos(towards) * rate, .5 * spin / air])
  }
  if (wreck.body) {
    rollOn(world, car, wreck, wreck.body, loose)
    return wreck.fade <= 0
  }
  const slow = Math.exp(-2.4 * fixedStep)
  car.vx *= slow
  car.vy *= slow
  car.x += car.vx * fixedStep
  car.y += car.vy * fixedStep
  collideCar(world, car, loose)
  const ground = world.support(car.x, car.y, car.z)
  car.vz -= gravity * fixedStep
  car.z += car.vz * fixedStep
  if (ground && car.z <= ground.height) {
    car.z = ground.height
    const fell = -car.vz
    if (fell > 70) noteHit(world, 'Crash', fell)
    car.vz = fell > 70 ? .34 * fell : 0
  }
  const { angle, spun, left } = tumbleAt(wreck, wreck.clock)
  wreck.angle = angle
  car.heading = wreck.from.heading + spun
  car.pitch = wreck.from.pitch * left
  car.roll = wreck.from.roll * left
  car.lift = restingLift(car, wreck.towards, angle)
  return wreck.fade <= 0
}

/** One step of a wreck that is a solid body: the ground turns it (crash-body.ts), and what stands about stops it as it does a car. */
function rollOn(world: GarageWorld, car: GarageCar, wreck: GarageWreck, body: CrashBody, loose: LooseProp[]) {
  if (!lies(body)) {
    // Until it lies still, and no longer than this, its time to fade does not begin.
    wreck.seconds = Math.min(wreckTime, wreck.clock)
    const struck = stepCrashBody(body, world.support)
    if (struck > 110) noteHit(world, 'Crash', struck)
    const place = placeOf(body), lean = leanFrom(body.turn, { heading: car.heading, pitch: car.pitch, roll: car.roll, towards: wreck.towards, angle: wreck.angle })
    Object.assign(car, { x: place.x, y: place.y, z: place.low, lift: place.z - place.low, heading: lean.heading, vx: body.speed[0], vy: body.speed[1], vz: body.speed[2] })
    wreck.towards = lean.towards
    wreck.angle = lean.angle
    collideCar(world, car, loose)
    body.at[0] += car.x - place.x
    body.at[1] += car.y - place.y
    body.speed[0] = car.vx
    body.speed[1] = car.vy
  } else car.vx = car.vy = car.vz = 0
  wreck.fade = Math.max(0, Math.min(1, 1 - (wreck.clock - wreck.seconds - wreckRest) / wreckFade))
}

/** How fast a car that has gone over an edge goes on turning, over and to its side, in radians a second: a slow one hangs on the edge
 *  for longer, and tips more. */
function airTurn({ vx, vy }: GarageCar): [over: number, side: number] {
  const over = Math.min(5.5, 1.6 + 700 / Math.max(120, Math.hypot(vx, vy)))
  return [over, .7 * over]
}
/** Will this car in the air come down too far below to survive it? A copy of it flies on ahead, as every car did before wrecks were solid. */
function willCrash(world: GarageWorld, car: GarageCar) {
  const ghost: GarageCar = { ...car, doomed: undefined, foretold: true }, heard = world.hits.length
  let caught = false
  for (let i = 0; i < 480 && !caught && (ghost.phase === 'jump' || ghost.phase === 'fall'); i++) {
    stepGarageCar(world, ghost, { left: false, right: false, gas: false, brake: false })
    // Close under something it is passing, such as the side of a ramp: that may yet hold it up.
    const over = world.support(ghost.x, ghost.y, ghost.z, 40)
    caught = !!over && over.height > ghost.z && over.height <= ghost.peak + 1
  }
  world.hits.length = heard
  return !caught && ghost.phase === 'crashed'
}

/** How hard the wheels are knocked by a lip, or by the ground turning up under them, as the speed of a fall that would feel the same. */
function jolt(car: GarageCar, before: Support, after: Support) {
  const climb = after.gx * car.vx + after.gy * car.vy, was = before.gx * car.vx + before.gy * car.vy
  const lip = Math.abs(after.height - before.height - Math.max(climb, was) * fixedStep)
  const rolled = Math.hypot(car.vx, car.vy)
  return Math.max(climb - was, lip > 1.2 && rolled > 40 ? Math.sqrt(2 * gravity * lip) : 0)
}

/** A treadmill's belt carries the car back, wheels and all, unless something is in the way or it would drop off the end. */
function rideBelt(world: GarageWorld, car: GarageCar) {
  if (!world.gym) return
  const [vx, vy] = beltAt(world.gym.treadmill, car.x, car.y)
  const x = car.x + vx * fixedStep, y = car.y + vy * fixedStep
  const under = world.support(x, y, car.z, bodyHeight + clearance)
  if (!under || Math.abs(under.height - car.z) > stepUp) return
  car.x = x
  car.y = y
}

/** One fixed step of driving, falling or flying. */
export function stepGarageCar(world: GarageWorld, car: GarageCar, controls: Controls, loose: LooseProp[] = []) {
  if (car.phase === 'crashed') return
  const onGround = car.phase === 'surface' || car.phase === 'landed'
  if (!onGround && car.foretold === false) {
    car.foretold = true
    if (willCrash(world, car)) car.doomed = [car.vx, car.vy, car.vz]
  }
  const before = world.support(car.x, car.y, car.z)
  const fromX = car.x, fromY = car.y
  if (onGround) {
    const vx = car.vx, vy = car.vy, { heading } = car
    stepCar(car, controls)
    car.turn += .08 * (Math.atan2(Math.sin(car.heading - heading), Math.cos(car.heading - heading)) / fixedStep - car.turn)
    const wet = wetFloor(world.washer, world.water, fromX, fromY, car.z)
    const film = residue(car.tyres)
    const grip = Math.min(film.grip, before?.grip ?? 1, 1 - (1 - wetGrip) * wet)
    if (before?.ice && !wet && grip === before.grip) {
      // Frozen: the engine and the brakes work as they do on the road, but the tyres are slow to turn the way the car is going.
      car.x -= car.vx * fixedStep
      car.y -= car.vy * fixedStep
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading), across = ((car.vy - vy) * cos - (car.vx - vx) * sin) * (1 - grip)
      car.vx += across * sin
      car.vy -= across * cos
      car.x += car.vx * fixedStep
      car.y += car.vy * fixedStep
    } else if (before && grip < 1) {
      // Slippery: only part of the grip the tyres would normally find, and a little drag.
      car.x -= car.vx * fixedStep
      car.y -= car.vy * fixedStep
      const plates = Math.hypot(vx, vy) > plateCrawl ? plateDrag : 0
      const surfaceDrag = wet ? slipDrag : before.kind === 'spill' ? paintDrag
        : before.kind === 'plates' ? plates : before.grip < 1 ? slipDrag : 0
      const drag = Math.exp(-Math.max(surfaceDrag, film.drag) * fixedStep)
      car.vx = (vx + (car.vx - vx) * grip) * drag
      car.vy = (vy + (car.vy - vy) * grip) * drag
      car.x += car.vx * fixedStep
      car.y += car.vy * fixedStep
    }
    if (before?.kind === 'treadmill') rideBelt(world, car)
  } else {
    car.brakeHeld = controls.brake
    car.x += car.vx * fixedStep
    car.y += car.vy * fixedStep
  }
  collideCar(world, car, loose)
  if (onGround && noHeadroom(world, car.x, car.y, car.z) && !noHeadroom(world, fromX, fromY, car.z)) {
    // The side of a ramp stops the car like a wall; it may still slide along it.
    if (!noHeadroom(world, car.x, fromY, car.z)) {
      car.y = fromY
      car.vy = -Math.sign(car.vy) * rebound(Math.abs(car.vy))
    } else if (!noHeadroom(world, fromX, car.y, car.z)) {
      car.x = fromX
      car.vx = -Math.sign(car.vx) * rebound(Math.abs(car.vx))
    } else {
      car.x = fromX
      car.y = fromY
      car.vx = -Math.sign(car.vx) * rebound(Math.abs(car.vx))
      car.vy = -Math.sign(car.vy) * rebound(Math.abs(car.vy))
    }
  }
  const after = world.support(car.x, car.y, car.z)
  if (onGround && after && after.height >= car.z - stepUp && after.kind === 'pit') {
    crash(world, car, 200, true)
    return
  }
  if (onGround && after && after.height >= car.z - stepUp) {
    if (before && after.kind !== 'gutter') noteHit(world, 'Bump', jolt(car, before, after))
    car.z = after.height
    car.peak = car.z
    car.phase = 'surface'
    const [left, right] = seatCar(world, car, after, .4)
    if (after.kind === 'gutter') {
      car.vx -= gutterSlide * after.gx * fixedStep
      car.vy -= gutterSlide * after.gy * fixedStep
    }
    if (left || right) {
      const drag = Math.exp(-holeDrag * (left + right) * fixedStep)
      car.vx *= drag
      car.vy *= drag
      if (Math.hypot(car.vx, car.vy) > 60) car.heading += holePull * (right - left) * fixedStep
    }
    if (before?.kind === 'pothole' && after.kind !== 'pothole') {
      // Out over the rim: at speed the car hops, and cannot steer until it is down again.
      const speed = Math.hypot(car.vx, car.vy)
      if (speed > 160) {
        clearDrift(car)
        car.phase = 'jump'
        car.vz = after.gx * car.vx + after.gy * car.vy + Math.min(holeHopTop, holeHop * speed)
        car.pitchAtTakeoff = car.pitch
        car.airborneFor = 0
        car.launchKind = after.kind
      }
    }
    return
  }
  if (onGround) {
    // Leaving a surface: a slope that rises along the direction of travel throws the car up.
    clearDrift(car)
    // A supercharged car takes off no faster than any other can, or it would fly past where every jump comes down.
    const speed = Math.hypot(car.vx, car.vy)
    if (speed > boostedMost) {
      car.vx *= boostedMost / speed
      car.vy *= boostedMost / speed
    }
    const launch = before ? Math.max(0, before.gx * car.vx + before.gy * car.vy) : 0
    car.phase = launch > 1 ? 'jump' : 'fall'
    car.vz = launch
    car.pitchAtTakeoff = car.pitch
    car.airborneFor = 0
    car.peak = car.z
    car.launchKind = before?.kind ?? 'floor'
    car.lean = leanOf(car)
    car.doomed = undefined
    car.foretold = false
  }
  car.airborneFor += fixedStep
  car.lift *= .85
  if (car.doomed) {
    // Something has hold of it after all, such as the Kitchen's fan, or has thrown it; or it struck something, and will land elsewhere.
    const [vx, vy, vz] = car.doomed
    if (Math.abs(car.vz - vz) > .01) car.doomed = undefined
    else if (Math.hypot(car.vx - vx, car.vy - vy) > .01 && !willCrash(world, car)) {
      // It will live, so it falls no faster than any other car would have by now.
      car.doomed = undefined
      car.vz = Math.max(car.vz, -Math.sqrt(2 * gravity * Math.max(0, car.peak - car.z)))
      // Knocked against the side of a slope, it comes down on that, not through it.
      const slope = world.support(car.x, car.y, car.z, 2 * stepUp)
      if (slope && slope.height <= car.peak) car.z = Math.max(car.z, slope.height)
    }
  }
  const doomed = !!car.doomed && car.vz < 0, pull = doomed ? fallGravity : gravity, nextZ = car.z + (car.vz - pull * fixedStep / 2) * fixedStep
  car.vz -= pull * fixedStep
  if (car.doomed) car.doomed = [car.vx, car.vy, car.vz]
  if (doomed) {
    // Whatever of it is lowest touches first, not its wheels.
    const low = nextZ - restingLift(car, car.heading, 0), ground = world.support(car.x, car.y, car.z, .01)
    if (ground && low <= ground.height && car.peak - ground.height > (car.launchKind === 'blade' ? bladeDrop : crashDrop)) {
      const impact = -car.vz
      car.z = ground.height
      car.vz = 0
      car.tipped = undefined
      return crash(world, car, impact)
    }
  }
  // Flying sideways into the rising side of a gutter is a landing too; the ground is then a little above the car.
  const side = world.support(car.x, car.y, car.z, bodyHeight)
  const below = side?.kind === 'gutter' ? side : world.support(car.x, car.y, car.z, .01)
  if (car.vz < 0 && below && nextZ <= below.height) {
    const impact = -car.vz
    car.z = below.height
    car.vz = 0
    car.tipped = { pitch: car.pitch, roll: car.roll }
    // A long drop, or landing in a pit (inside the upturned mower), is a crash. The jump off the mower blade
    // is the one big drop that is meant to be survived.
    if (car.peak - car.z > (car.launchKind === 'blade' ? bladeDrop : crashDrop) || below.kind === 'pit') {
      crash(world, car, impact, below.kind === 'pit')
      return
    }
    noteHit(world, 'Landing', impact)
    if (below.kind === 'plates') {
      car.vx *= plateLanding
      car.vy *= plateLanding
    }
    car.phase = 'landed'
    car.pitch = -.14
    car.roll *= .4
    return
  }
  car.z = nextZ
  car.peak = Math.max(car.peak, car.z)
  if (doomed) {
    // Over it goes, and it does not stop turning until something stops it.
    const [over, side] = airTurn(car)
    car.pitch -= Math.sign(Math.cos(car.lean)) * over * fixedStep
    car.roll += Math.sin(car.lean) * side * fixedStep
  } else if (car.phase === 'jump') {
    car.pitch = Math.max(-.38, Math.atan2(car.vz, Math.hypot(car.vx, car.vy)) * .58)
  } else {
    // Over the edge the way it was going: nose first (tail first in reverse), and over the side it was turning to.
    const dip = car.pitchAtTakeoff - Math.sign(Math.cos(car.lean)) * car.airborneFor * 2.5
    car.pitch = Math.max(-1.12, Math.min(1.12, dip))
    car.roll = Math.sin(car.lean) * Math.min(.95, car.airborneFor * 2.4)
  }
  if (car.z < -120) {
    crash(world, car, 0, true)
  }
}

// ------------------------------------------------------------ the course
export function garageCourse(track: GarageTrack) {
  const points = track.points.map(([x, y, z]) => ({ x, y, z }))
  const n = points.length
  // Each group includes its final endpoint, including the closing segment to point zero.
  const groupSize = 16
  const bounds = Array.from({ length: Math.ceil(n / groupSize) }, (_, i) => {
    const end = Math.min(n, (i + 1) * groupSize)
    const group = points.slice(i * groupSize, end).concat(points[end % n])
    const xs = group.map(p => p.x), ys = group.map(p => p.y)
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
  })
  /** Nearest point on the centreline, weighing height so the run under the bench
   *  and the bench top above it stay apart. Searches a window around `around`. */
  // Where the last few whole searches ended. Something near one of those places is at most as far from the road as it is from the road
  // there, so a search can start by leaving out all that is further off. That changes how long it takes and never what it finds.
  const found: { x: number; y: number; at: number }[] = []
  let oldest = 0
  function limitFrom(x: number, y: number, z: number) {
    let near: (typeof found)[number] | undefined, far = 90000
    for (const spot of found) {
      const d = (spot.x - x) ** 2 + (spot.y - y) ** 2
      if (d < far) { far = d; near = spot }
    }
    if (!near) return { near, limit: Infinity }
    let limit = Infinity
    for (let k = near.at - 1 + n; k <= near.at + 1 + n; k++) {
      const p = points[k % n]
      limit = Math.min(limit, Math.hypot(x - p.x, y - p.y) + 2.5 * Math.abs(z - p.z))
    }
    return { near, limit }
  }
  function locate(x: number, y: number, z: number, around?: number, window = 16) {
    let best = Infinity, sample = 0, lateral = 0, dz = 0
    const { near, limit } = around === undefined ? limitFrom(x, y, z) : { near: undefined, limit: Infinity }
    const from = around === undefined ? 0 : Math.floor(around) - window + n
    const to = around === undefined ? n - 1 : Math.floor(around) + window + n
    for (let k = from; k <= to; k++) {
      // Horizontal distance alone bounds the height-weighted score from below.
      // Keep ties in course order and leave the short, wrapping window search alone.
      if (around === undefined && k % groupSize === 0) {
        const box = bounds[k / groupSize]
        const radius = Math.min(best, limit) + 1e-6
        if (x < box.left - radius || x > box.right + radius || y < box.top - radius || y > box.bottom + radius) {
          k += groupSize - 1
          continue
        }
      }
      const a = points[k % n], b = points[(k + 1) % n]
      const ex = b.x - a.x, ey = b.y - a.y
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey)))
      const px = a.x + ex * t, py = a.y + ey * t, pz = a.z + (b.z - a.z) * t
      const h = Math.hypot(x - px, y - py), v = z - pz
      const score = h + 2.5 * Math.abs(v)
      if (score < best) {
        best = score
        sample = (k % n) + t
        const len = Math.hypot(ex, ey)
        lateral = ((x - px) * -ey + (y - py) * ex) / len
        dz = v
      }
    }
    if (around === undefined) {
      const spot = near ?? (found.length < 12 ? found[found.push({ x, y, at: 0 }) - 1] : found[oldest = (oldest + 1) % 12])
      spot.x = x
      spot.y = y
      spot.at = Math.floor(sample) % n
    }
    return { sample: sample % n, lateral, dz, score: best }
  }
  function pose(sample: number) {
    const i = ((Math.floor(sample) % n) + n) % n
    const a = points[i], b = points[(i + 1) % n]
    const t = sample - Math.floor(sample)
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
      heading: Math.atan2(b.y - a.y, b.x - a.x) }
  }
  const lineAhead = .25 * track.unitsPerMetre
  const finishSample = locate(track.start.x + Math.cos(track.start.heading) * lineAhead,
    track.start.y + Math.sin(track.start.heading) * lineAhead, track.start.z ?? 0).sample
  const ahead = (sample: number) => (sample - finishSample + n) % n
  const gates = track.gates.map(g => {
    // Markers sit on the floor in Blender; take the height of the course passing nearest in plan.
    const near = points.reduce((best, p) => Math.hypot(p.x - g.x, p.y - g.y) < Math.hypot(best.x - g.x, best.y - g.y) ? p : best)
    return { ...g, sample: locate(g.x, g.y, g.z ?? near.z).sample }
  }).sort((a, b) => ahead(a.sample) - ahead(b.sample))
  const length = points.reduce((sum, p, i) => sum + Math.hypot(points[(i + 1) % n].x - p.x, points[(i + 1) % n].y - p.y), 0)
  return { points, n, length, locate, pose, finishSample, ahead, gates, halfWidth: track.halfWidth }
}
export type GarageCourse = ReturnType<typeof garageCourse>

const gateAllowance = 20

export function garageScene(track: GarageTrack) {
  const world = garageWorld(track)
  const course = garageCourse(track)
  return { world, course, props: createLooseProps(track) }
}

export function garageSession(track: GarageTrack, shared?: ReturnType<typeof garageScene>,
  spawn: GarageTrack['start'] = track.start,
  occupied: (candidate: GarageCar) => boolean = () => false) {
  const { world, course, props } = shared ?? garageScene(track)
  const { n } = course
  const car = garageCar(world, spawn.x, spawn.y, spawn.heading, spawn.z)
  const state = {
    car, sample: course.locate(car.x, car.y, car.z).sample, laps: 0, nextGate: 0,
    time: 0, best: undefined as number | undefined, last: undefined as number | undefined,
    missed: undefined as string | undefined, missedUntil: 0, recoveries: 0, leaps: 0, leapTooFar: false,
    shade: 1, overhead: false, surface: 'floor', lost: false, blade: world.blade, water: world.water, gym: world.gymClock,
  }
  let clock = 0, lapAt = 0, started = false
  let checkpoint = state.sample, sampledAt = 0
  let left: number | undefined   // where the car was on its road, when its place jumped past a checkpoint to another
  let flown: number | undefined // units from where it took off on its jets to where it came down
  let strayed = 0      // s a car has been down from its jets and off every road
  let farRound = false // Ignore the grid crossing until the driver reaches the far side of the course.
  const fromFinish = (sample: number) => course.ahead(sample)

  function recoverNear(from: number, limit = n / 4) {
    // The nearest place, going back, where the car sits on its four tyres and can drive off.
    for (let back = 0; back < limit; back += back < 6 ? 1 : 3) {
      const p = course.pose(from - back)
      const candidate = garageCar(world, p.x, p.y, p.heading, p.z)
      const body = carBody(candidate), ground = world.support(candidate.x, candidate.y, candidate.z)
      if (!ground || ground.noRecover || ground.kind === 'pothole' || Math.abs(candidate.z - p.z) > 12) continue
      if (world.inZone(track.noRecover, candidate.x, candidate.y, candidate.z)) continue
      if (occupied(candidate) || props.some(o => !o.fallen && boxOverlap(body, o))) continue
      if (!sitsFlat(world, candidate) || !pullsAway(world, candidate)) continue
      // Boost charge carries over, as on the other tracks; any slide ends.
      clearDrift(car)
      Object.assign(car, candidate, { brakeHeld: false, wreck: undefined, leaping: undefined })
      state.sample = checkpoint = ((from - back) % n + n) % n
      left = undefined
      state.lost = false
      state.recoveries++
      return true
    }
    return false
  }

  function recover() { recoverNear(checkpoint) }

  /** Forwards over the finish line. Gives back `at`, how far through the step it was, if that completes a lap. */
  function overTheLine(at: number) {
    let fraction: number | undefined
    if (state.nextGate === course.gates.length) {
      const lap = clock - lapAt
      if (state.laps > 0 || lap > 1) {
        state.last = lap
        state.best = Math.min(state.best ?? Infinity, lap)
      }
      fraction = at
      state.laps++
    } else if (farRound && course.gates[state.nextGate]) {
      state.missed = course.gates[state.nextGate].label
      state.missedUntil = clock + 4
    }
    farRound = false
    lapAt = clock
    state.nextGate = 0
    return fraction
  }

  const sitsWell = (support: Support | undefined, spot: ReturnType<typeof course.locate>) => !!support && !support.noRecover && Math.abs(spot.dz) < 12 &&
    Math.abs(spot.lateral) < course.halfWidth * .8 && !world.inZone(track.noRecover, car.x, car.y, car.z)

  /** A car on its jets (power-ups.ts), and after it has come down until it is on a road. Its place in the lap waits. It may leap whatever
   *  stands on the road, but not skip any of the track: the road it comes down on counts if it is hardly further on than the car flew
   *  (`leapGain`), and so do the checkpoints on the way. Otherwise, or if it is not on a road before long, it is put on the nearest
   *  road that it could have come to. */
  function leap() {
    const airborne = car.phase === 'jump' || car.phase === 'fall', support = world.support(car.x, car.y, car.z)
    state.surface = support?.kind ?? 'air'
    state.lost = false
    if (airborne) return
    const from = state.sample, takeOff = course.pose(from)
    flown ??= Math.hypot(car.x - takeOff.x, car.y - takeOff.y)
    let spot = course.locate(car.x, car.y, car.z)
    const onRoad = spot.score <= course.halfWidth * .9 && Math.abs(spot.dz) < 12
    if (!onRoad && (strayed += fixedStep) < strayFor) return
    strayed = 0
    car.leaping = undefined
    state.leaps++
    left = undefined
    const most = Math.min(n / 4, Math.ceil(n * leapGain(flown) / course.length)), forwards = (spot.sample - from + n) % n
    flown = undefined
    const counts = onRoad && (forwards <= most || forwards > n / 2)
    state.leapTooFar = onRoad && !counts
    if (!counts) {
      spot = course.locate(car.x, car.y, car.z, from + most / 2, Math.floor(most / 2))
      if (!recoverNear(spot.sample, Math.max(40, (spot.sample - from + n) % n))) return void recover()
    }
    // Where it is now: put back on the road it may be a little short of where it came down.
    const to = counts ? spot.sample : state.sample, before = fromFinish(from), forward = (to - from + n) % n
    state.sample = to
    if (counts && sitsWell(support, spot)) checkpoint = spot.sample
    if (forward > n / 2) {
      // It came down behind where it was. Back over the line, this lap can no longer count.
      if (before - (n - forward) < 0) state.nextGate = course.gates.length + 1
      return
    }
    const passGates = (from: number, to: number) => {
      for (let gate = course.gates[state.nextGate]; gate && fromFinish(gate.sample) <= to && fromFinish(gate.sample) >= from; gate = course.gates[state.nextGate]) state.nextGate++
    }
    passGates(before, before + forward)
    if (fromFinish(to) > n / 4 && fromFinish(to) < n * .75) farRound = true
    if (before + forward < n) return
    const fraction = overTheLine((n - before) / forward)
    passGates(0, before + forward - n)
    return fraction
  }

  function tick(controls: Controls, recoverFalls = true) {
    if (controls.gas || controls.brake || controls.boost) started = true
    if (started) clock += fixedStep
    if (!shared) stepLooseProps(world, props)
    if (car.phase === 'crashed') {
      if (!recoverFalls) return
      const gone = stepWreck(world, car, props)
      if (!shared) {
        stepBlade(world, [])
        stepWasher(world, [])
        stepGym(world, [])
      }
      if (gone) recover()
      state.lost = false
      return
    }
    const wasAirborne = car.phase === 'jump' || car.phase === 'fall'
    stepGarageCar(world, car, controls, props)
    if (!shared) {
      stepBlade(world, [car])
      stepWasher(world, [car])
      stepGym(world, [car])
    }
    // Landing well below the course (off the bench, off a plank) counts as a crash.
    if (wasAirborne && !car.leaping && car.phase === 'landed' && course.pose(state.sample).z - car.z > offCourseDrop) {
      crash(world, car, Math.sqrt(2 * gravity * Math.max(0, car.peak - car.z)))
      return
    }
    if (car.wreck) return
    if (car.leaping) return leap()

    const before = fromFinish(state.sample)
    let spot = course.locate(car.x, car.y, car.z, state.sample)
    if (spot.score > course.halfWidth * 2) {
      // Somewhere unexpected, such as out of a shortcut: accept a jump forwards only.
      const anywhere = course.locate(car.x, car.y, car.z)
      const forward = (anywhere.sample - state.sample + n) % n
      if (anywhere.score < spot.score && forward > 0 && forward < n / 4) {
        const due = course.gates[state.nextGate]
        if (left === undefined && due && before < fromFinish(due.sample) && fromFinish(anywhere.sample) >= fromFinish(due.sample)) left = state.sample
        spot = anywhere
      }
    }
    if (left !== undefined) {
      // Running wide beside another lane is not leaving this one: while the old road is still the nearer, that is where the car is.
      const back = course.locate(car.x, car.y, car.z, left)
      left = back.sample
      if (back.score < spot.score) spot = back
      if (spot === back || spot.score < course.halfWidth * .7) left = undefined
    }
    state.sample = spot.sample
    // On the floor the tape and the objects are the limits; up on the bench and the planks, the road itself is.
    const airborne = car.phase === 'jump' || car.phase === 'fall'
    // Down on the floor inside the track is on the course too, such as after a short fall off the side of a ramp.
    state.lost = !airborne && !(car.z < 14 && world.withinTrack(car.x, car.y)) &&
      spot.score > course.halfWidth * (floorLevel(course, car.z, spot.sample) ? 1 : 2.2)
    const after = fromFinish(spot.sample)

    const gate = course.gates[state.nextGate]
    if (gate) {
      const at = fromFinish(gate.sample)
      if (before < at && after >= at && after - before < n / 4) {
        // A jump along the road carries a car over a checkpoint, high above it and on by many samples at once.
        const flew = airborne && after - before < 32
        const onRoad = Math.abs(spot.lateral) <= gate.halfWidth + gateAllowance && (flew || Math.abs(spot.dz) < 40)
        // The taped floor is wider than the road, and counts too: not from a lane beside this one, nor by cutting across to
        // the road beyond the gate, which moves a car on by many samples at once.
        const onFloor = () => (flew || after - before < 4) && floorLevel(course, flew ? 0 : car.z, spot.sample) && world.withinTrack(car.x, car.y) &&
          course.locate(car.x, car.y, car.z).score >= spot.score
        if (onRoad || onFloor()) state.nextGate++
      }
    }
    if (after > n / 4 && after < n * .75) farRound = true
    let fraction: number | undefined
    if (before - after > n / 2) {
      fraction = overTheLine((n - before) / (n - before + after))
    } else if (after - before > n / 2) {
      // Reversed back over the line: this lap can no longer count.
      state.nextGate = course.gates.length + 1
    }

    const support = world.support(car.x, car.y, car.z)
    state.surface = support?.kind ?? 'air'
    if (car.phase === 'surface' && clock >= sampledAt + .15) {
      sampledAt = clock
      if (sitsWell(support, spot)) checkpoint = spot.sample
    }
    return fraction
  }

  function frame() {
    state.time = clock - lapAt
    state.gym = world.gymClock
    if (clock > state.missedUntil) state.missed = undefined
    state.shade = world.inZone(track.shade, car.x, car.y, car.z)?.level ?? 1
    state.overhead = !!world.inZone(track.overhead, car.x, car.y, car.z)
    return state
  }

  return { state, course, world, props, tick, recover, recoverNear, frame }
}
