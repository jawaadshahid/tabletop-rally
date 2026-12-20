// Solo driving for the Garage Shed. All gameplay data comes from
// garage-track.json, which art/garage/export_garage.py writes from the Blender
// file's Route, Collision and Markers collections.
import { fixedStep, stepCar } from '../driving.ts'
import type { CarState, Controls } from '../driving.ts'
import { pose, project } from '../route.ts'
import type { Point } from '../route.ts'

export type GarageCollider = { name: string; x: number; y: number; halfX: number; halfY: number; heading: number }
export type GarageTrack = {
  id: string
  name: string
  unitsPerMetre: number
  halfWidth: number
  railWidth: number
  points: [number, number][]
  start: { x: number; y: number; heading: number }
  gates: [number, number][]
  colliders: GarageCollider[]
  lightmap: { encoding: string; range: number }
}

export const carRadius = 12   // the rally car is 38 × 21 units
const searchWindow = 14

export function garageCourse(track: GarageTrack) {
  const points: Point[] = track.points.map(([x, y]) => ({ x, y }))
  const nearest = (x: number, y: number) => project(points, x, y).sample
  const lineAhead = .25 * track.unitsPerMetre
  const finishSample = nearest(track.start.x + Math.cos(track.start.heading) * lineAhead,
    track.start.y + Math.sin(track.start.heading) * lineAhead)
  const ahead = (sample: number) => (sample - finishSample + points.length) % points.length
  const gateSamples = track.gates.map(([x, y]) => nearest(x, y)).sort((a, b) => ahead(a) - ahead(b))
  return { points, gateSamples, finishSample, limit: track.halfWidth - carRadius }
}

export type GarageCourse = ReturnType<typeof garageCourse>

/** Keep the car between the rails; returns true when it scraped one. */
function holdToRoad(course: GarageCourse, car: CarState, around: number) {
  const n = course.points.length
  const { sample } = project(course.points, car.x, car.y, Math.floor(around) - searchWindow + n, Math.floor(around) + searchWindow + n)
  const centre = pose(course.points, sample)
  const nx = -Math.sin(centre.heading), ny = Math.cos(centre.heading)
  const lateral = (car.x - centre.x) * nx + (car.y - centre.y) * ny
  if (Math.abs(lateral) > course.limit) {
    const side = Math.sign(lateral)
    car.x -= nx * (lateral - side * course.limit)
    car.y -= ny * (lateral - side * course.limit)
    const outward = (car.vx * nx + car.vy * ny) * side
    if (outward > 0) {
      car.vx -= nx * outward * side * 1.15
      car.vy -= ny * outward * side * 1.15
    }
    car.vx *= .985
    car.vy *= .985
    return { sample, scraped: true }
  }
  return { sample, scraped: false }
}

/** Push the car out of oriented box colliders (props placed on or beside the road). */
function pushOutOfProps(colliders: GarageCollider[], car: CarState) {
  for (const box of colliders) {
    const c = Math.cos(box.heading), s = Math.sin(box.heading)
    const dx = car.x - box.x, dy = car.y - box.y
    const lx = dx * c + dy * s, ly = -dx * s + dy * c
    const ox = box.halfX + carRadius - Math.abs(lx), oy = box.halfY + carRadius - Math.abs(ly)
    if (ox <= 0 || oy <= 0) continue
    const [nx, ny, depth] = ox < oy ? [Math.sign(lx) * c, Math.sign(lx) * s, ox] : [-Math.sign(ly) * s, Math.sign(ly) * c, oy]
    car.x += nx * depth
    car.y += ny * depth
    const into = car.vx * nx + car.vy * ny
    if (into < 0) {
      car.vx -= nx * into * 1.3
      car.vy -= ny * into * 1.3
    }
  }
}

export function garageSession(track: GarageTrack) {
  const course = garageCourse(track)
  const n = course.points.length
  const spawn = () => ({ x: track.start.x, y: track.start.y, heading: track.start.heading, vx: 0, vy: 0, z: 0 })
  const state = {
    car: spawn() as CarState & { z: number; phase: 'drive' },
    sample: 0, laps: 0, nextGate: 0,
    time: 0, best: undefined as number | undefined, last: undefined as number | undefined,
    missed: undefined as string | undefined, scraping: false,
  }
  state.car.phase = 'drive'
  // Distance travelled forward from the finish line, in samples (wraps each lap).
  const fromFinish = (sample: number) => (sample - course.finishSample + n) % n

  function tick(controls: Controls) {
    const car = state.car
    const before = fromFinish(state.sample)
    stepCar(car, controls)
    pushOutOfProps(track.colliders, car)
    const { sample, scraped } = holdToRoad(course, car, state.sample)
    state.scraping = scraped
    state.sample = sample
    state.time += fixedStep
    const after = fromFinish(sample)
    const gate = course.gateSamples[state.nextGate]
    if (gate !== undefined) {
      const at = fromFinish(gate)
      if (before < at && after >= at && after - before < n / 2) state.nextGate++
    }
    // Crossing the line forwards: big drop in distance-from-finish.
    if (before - after > n / 2) {
      if (state.nextGate === course.gateSamples.length) {
        if (state.laps > 0 || state.time > 1) {
          state.last = state.time
          state.best = Math.min(state.best ?? Infinity, state.time)
        }
        state.laps++
        state.missed = undefined
      } else if (state.laps > 0) {
        state.missed = 'checkpoint ' + (state.nextGate + 1)
      }
      state.time = 0
      state.nextGate = 0
    } else if (after - before > n / 2) {
      // Reversed back over the line: undo so laps can't be farmed.
      state.nextGate = course.gateSamples.length + 1
    }
  }

  function recover() {
    const at = pose(course.points, state.sample)
    Object.assign(state.car, { x: at.x, y: at.y, heading: at.heading, vx: 0, vy: 0 })
  }

  return { state, course, tick, recover }
}
