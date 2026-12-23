import type { Course, Point } from '../src/route.ts'
import { carHalfWidth } from '../src/car-bounds.ts'

// Allow two car widths beyond either edge without changing the visible track.
export const gateAllowance = 4 * carHalfWidth

export interface LapProgress {
  nextGate: number
  laps: number
  /** Where the car is along the course, from a track that follows each car round it. */
  sample?: number
}
export type GridSite = Point & { heading: number; nextGate: number }

export function restartCar(site: GridSite, index: number) {
  const lane = index % 2 ? 16 : -16
  const row = Math.floor(index / 2) * 48
  const sin = Math.sin(site.heading)
  const cos = Math.cos(site.heading)
  return { x: site.x - sin * lane - cos * row, y: site.y + cos * lane - sin * row,
    heading: site.heading, vx: 0, vy: 0 }
}
const forward = (to:number,from:number,course:Course) => (to-from+course.points.length)%course.points.length
const cache = new Map<Course,Array<{x:number;y:number;dx:number;dy:number;sample:number}>>()
function courseGates(course: Course) {
  let result = cache.get(course)
  if (!result) {
    result = [...course.gateSamples,course.finishSample].map(sample => {
      const { x,y,heading } = course.pose(sample)
      return {x,y,dx:Math.cos(heading),dy:Math.sin(heading),sample}
    })
    cache.set(course,result)
  }
  return result
}

export function safeSample(course:Course,nextGate:number,sample:number) {
  const list = courseGates(course)
  const start = list.at(nextGate-1)!.sample
  const end = list[nextGate].sample
  return forward(sample,start,course) <= forward(end,start,course)+.1
}

type AcceptGate = (index: number, x: number, y: number, lateral: number) => boolean

function gateCrossing(previous: Point, current: Point, course: Course, index: number, gate: ReturnType<typeof courseGates>[number], accept?: AcceptGate) {
  const x = previous.x - gate.x
  const y = previous.y - gate.y
  const alongBefore = x * gate.dx + y * gate.dy
  const alongAfter = (current.x - gate.x) * gate.dx + (current.y - gate.y) * gate.dy
  if (alongBefore >= 0 || alongAfter < 0) return
  const fraction = -alongBefore / (alongAfter - alongBefore)
  const crossX = x + (current.x - previous.x) * fraction
  const crossY = y + (current.y - previous.y) * fraction
  const cross = crossX * gate.dy - crossY * gate.dx
  if (accept) return accept(index, crossX + gate.x, crossY + gate.y, cross) ? fraction : undefined
  const width = course.widthAt(course.gateSamples[index] ?? course.finishSample) + 28
  if (Math.abs(cross) <= width) return fraction
}

export function crossesFinish(previous: Point, current: Point, course: Course, accept: AcceptGate) {
  const activeGates = courseGates(course)
  return gateCrossing(previous, current, course, activeGates.length - 1, activeGates.at(-1)!, accept) !== undefined
}

// Return the crossing fraction on a completed lap so that same-tick finishes can be ordered.
export function advanceLap(progress: LapProgress, previous: Point, current: Point, course: Course, accept?: AcceptGate) {
  const activeGates = courseGates(course)
  const fraction = gateCrossing(previous, current, course, progress.nextGate, activeGates[progress.nextGate], accept)
  if (fraction === undefined) return
  progress.nextGate++
  if (progress.nextGate === activeGates.length) {
    progress.nextGate = 0
    progress.laps++
    return fraction
  }
}

export function compareTrackProgress(a: LapProgress & { car: Point }, b: LapProgress & { car: Point }, course: Course) {
  const progress = b.laps - a.laps || b.nextGate - a.nextGate
  if (progress) return progress
  const gate = (courseGates(course))[a.nextGate]
  // By the road left to the checkpoint: where the road first bends away from it, the car behind is nearer in a straight line.
  if (a.sample !== undefined && b.sample !== undefined) return forward(gate.sample, a.sample, course) - forward(gate.sample, b.sample, course)
  const distance = (car: Point) => (gate.x - car.x) ** 2 + (gate.y - car.y) ** 2
  return distance(a.car) - distance(b.car)
}
