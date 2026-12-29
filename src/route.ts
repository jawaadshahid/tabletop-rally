export type Point = { x: number; y: number }

export function pose(points: Point[], sample: number, lateral = 0) {
  const index = (Math.floor(sample) + points.length) % points.length
  const a = points[index], b = points[(index+1)%points.length]
  const heading = Math.atan2(b.y-a.y,b.x-a.x)
  const t = sample-Math.floor(sample)
  return { x:a.x+(b.x-a.x)*t-Math.sin(heading)*lateral, y:a.y+(b.y-a.y)*t+Math.cos(heading)*lateral, heading }
}

export function project(points: Point[], x: number, y: number, from = 0, to = points.length - 1) {
  let best = Infinity
  let sample = 0
  for (let i = from; i <= to; i++) {
    const a = points[i % points.length], b = points[(i+1)%points.length]
    const dx = b.x-a.x, dy = b.y-a.y
    const t = Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)))
    const distance = (x-a.x-dx*t)**2+(y-a.y-dy*t)**2
    if (distance < best) { best=distance; sample=i+t }
  }
  return { distance:Math.sqrt(best), sample:sample % points.length }
}


export type CourseId = 'desk' | 'games' | 'garage' | 'bathroom' | 'garden' | 'kitchen' | 'nursery' | 'bedroom' | 'living' | 'supermarket' | 'beach'
type Route = {
  id: CourseId
  name: string
  setting: string
  backdrop: string
  accent: string
  kind: 'book' | 'piece' | 'wheel' | 'duck' | 'flower' | 'pan' | 'brick' | 'pillow' | 'record' | 'shell'
  points: Point[]
  gateSamples: number[]
  start: ReturnType<typeof pose>
  widthAt: (sample: number) => number
  heightAt: (sample: number) => number
}

export function defineCourse(route: Route) {
  const { points } = route
  const length = points.reduce((total, a, i) => {
    const b = points[(i + 1) % points.length]
    return total + Math.hypot(a.x - b.x, a.y - b.y)
  }, 0)
  return {
    ...route, length, finishSample: 0, finish: pose(points, 0),
    locate: (x: number, y: number, _z?: number) => project(points, x, y),
    pose: (sample: number, lateral = 0) => pose(points, sample, lateral),
  }
}
export type Course = ReturnType<typeof defineCourse> & {
  /** The road has several levels, one above another in places. */
  levels?: boolean
  /** Is a car this far off the middle of the road still inside the course? Only where the course marks its own limits. */
  allows?: (car: { x: number; y: number; z?: number; phase?: string }) => boolean
}
