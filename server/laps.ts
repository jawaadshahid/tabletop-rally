import { deskSurface } from '../src/desk-drop.ts'
import { courses, defaultCourse } from '../src/courses.ts'
import type { Course } from '../src/courses.ts'
import { centerline, nearestRoad, outerWallDistance, roadHalfWidth, wallDistance } from '../src/track.ts'

interface Point {
  x: number
  y: number
}

export interface LapProgress {
  nextGate: number
  laps: number
}

const gateIndices = [64, 88, 112, 136, 152, 8, 24, 40]
const gates = gateIndices.map((index) => {
  const before = centerline[index - 1]
  const after = centerline[index + 1]
  const length = Math.hypot(after.x - before.x, after.y - before.y)
  return { ...centerline[index], dx: (after.x - before.x) / length, dy: (after.y - before.y) / length }
})
gates.push({ x: 712, y: 285, dx: 1, dy: 0 })

// Restart on a centreline sample where the whole grid shares a next gate.
const restartGates = [...gateIndices, centerline.reduce((best, p, i) =>
  Math.hypot(p.x - 712, p.y - 285) < Math.hypot(centerline[best].x - 712, centerline[best].y - 285) ? i : best, 0)]
const gridSites = centerline.flatMap((point, i) => {
  if (gates.some(gate => Math.hypot(point.x - gate.x, point.y - gate.y) < 24)) return []
  const next = centerline[(i + 1) % centerline.length]
  const forward = restartGates.map(index => (index - i + centerline.length) % centerline.length)
  return [{ ...point, heading: Math.atan2(next.y - point.y, next.x - point.x),
    nextGate: forward.indexOf(Math.min(...forward)) }]
})

type GridSite = Point & { heading: number; nextGate: number }

export function restartCar(site: GridSite, index: number) {
  const lane = index % 2 ? 16 : -16
  const row = Math.floor(index / 2) * 48
  const sin = Math.sin(site.heading)
  const cos = Math.cos(site.heading)
  return { x: site.x - sin * lane - cos * row, y: site.y + cos * lane - sin * row,
    heading: site.heading, vx: 0, vy: 0 }
}

const largeGridSites = gridSites.filter(site => {
  const nextGate = gates[site.nextGate]
  const lastGate = gates.at(site.nextGate - 1)!
  return [0, 1, 2, 3].every(index => {
    const car = restartCar(site, index)
    const along = (gate: typeof nextGate) => (car.x - gate.x) * gate.dx + (car.y - gate.y) * gate.dy
    return nearestRoad(car.x, car.y).distance < roadHalfWidth - 19 &&
      along(nextGate) < 0 && along(lastGate) > 0
  })
})

export function restartSite(car: Point, size = 2, course = courses[defaultCourse]) {
  if (course.open) {
    const safe = course.locate(car.x,car.y).sample
    if (course.id === 'desk') {
      const sites = course.points.flatMap((point,index) => {
        const site = course.pose(index)
        const nextGate = courseGates(course).reduce((best,gate,i,list) =>
          forward(gate.sample,index,course) < forward(list[best].sample,index,course) ? i : best,0)
        const gate=courseGates(course)[nextGate]
        const finish=courseGates(course).at(nextGate-1)!
        const valid=Array.from({length:size},(_,slot)=>restartCar({...site,nextGate},slot)).every(grid=>{
          const along=(line:typeof gate)=>(grid.x-line.x)*line.dx+(grid.y-line.y)*line.dy
          return deskSurface(grid.x,grid.y)?.restart && along(gate)<0 && along(finish)>0 &&
            course.locate(grid.x,grid.y).distance<27
        })
        return valid ? [{...site,nextGate,distance:Math.hypot(point.x-car.x,point.y-car.y)}] : []
      })
      return sites.reduce((best,site) => site.distance<best.distance ? site : best,
        {...course.start,nextGate:0,distance:Infinity})
    }
    const sample = course.portal && safe >= course.portal.entrance-4 && safe <= course.portal.exit+3
      ? course.portal.exit+4 : safe
    const site = course.pose(sample)
    const nextGate = courseGates(course).reduce((best,gate,i,list) =>
      forward(gate.sample,sample,course) < forward(list[best].sample,sample,course) ? i : best,0)
    return { ...site,nextGate }
  }
  const distance = (p: Point) => (p.x - car.x) ** 2 + (p.y - car.y) ** 2
  const sites = size > 2 ? largeGridSites : gridSites
  return sites.reduce((best, p) => distance(p) < distance(best) ? p : best)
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

export function portalGate(course: Course) {
  return courseGates(course).findIndex(gate => gate.sample >= (course.portal?.exit ?? Infinity)+3)
}

type AcceptGate = (index: number, x: number, y: number, lateral: number) => boolean

function gateCrossing(previous: Point, current: Point, course: Course, index: number, gate: typeof gates[number], accept?: AcceptGate) {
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
  const sample = gateIndices[index]
  const outerLimit = sample === undefined ? wallDistance : outerWallDistance(sample)
  const width = course.open ? course.widthAt(course.gateSamples[index] ?? course.finishSample)+28 : wallDistance
  if (cross < -width || cross > (course.open ? width : outerLimit)) return
  return fraction
}

export function crossesFinish(previous: Point, current: Point, course: Course, accept: AcceptGate) {
  const activeGates = courseGates(course)
  return gateCrossing(previous, current, course, activeGates.length - 1, activeGates.at(-1)!, accept) !== undefined
}

// Return the crossing fraction on a completed lap so that same-tick finishes can be ordered.
export function advanceLap(progress: LapProgress, previous: Point, current: Point, course = courses[defaultCourse], accept?: AcceptGate) {
  const activeGates = course.open ? courseGates(course) : gates
  const fraction = gateCrossing(previous, current, course, progress.nextGate, activeGates[progress.nextGate], accept)
  if (fraction === undefined) return
  progress.nextGate++
  if (progress.nextGate === activeGates.length) {
    progress.nextGate = 0
    progress.laps++
    return fraction
  }
}

export function compareTrackProgress(a: LapProgress & { car: Point }, b: LapProgress & { car: Point }, course = courses[defaultCourse]) {
  const progress = b.laps - a.laps || b.nextGate - a.nextGate
  if (progress) return progress
  const gate = (course.open ? courseGates(course) : gates)[a.nextGate]
  const distance = (car: Point) => (gate.x - car.x) ** 2 + (gate.y - car.y) ** 2
  return distance(a.car) - distance(b.car)
}
