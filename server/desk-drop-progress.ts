import type { Point } from '../src/courses.ts'
import { circuit } from '../src/desk-drop-solo-physics.ts'

let routeLength = 0
const segments = circuit.points.map((start, i) => {
  const end = circuit.points[(i + 1) % circuit.points.length]
  const dx = end.x - start.x, dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  const distance = routeLength
  routeLength += length
  return { start, dx, dy, length, distance }
})

export function deskRouteDistance(sample: number) {
  const segment = segments[Math.floor(sample) % segments.length]
  return segment.distance + (sample % 1) * segment.length
}

export function deskDistanceNear(distance: number, reference: number) {
  return distance + Math.round((reference - distance) / routeLength) * routeLength
}

export function trackDeskProgress(car: Point, reference: number, continuous: boolean) {
  if (!continuous) return deskDistanceNear(deskRouteDistance(circuit.locate(car.x, car.y).sample), reference)
  // Local projection keeps a car alongside a hairpin on its own stretch of the route.
  const window = 100
  let closest = Infinity
  let progress = reference
  for (const { start, dx, dy, length, distance } of segments) {
    const from = deskDistanceNear(distance + length / 2, reference) - length / 2
    const low = Math.max(0, reference - window - from)
    const high = Math.min(length, reference + window - from)
    if (low > high) continue
    const x = car.x - start.x, y = car.y - start.y
    const along = Math.max(low, Math.min(high, (x * dx + y * dy) / length))
    const gapSquared = (x - dx * along / length) ** 2 + (y - dy * along / length) ** 2
    if (gapSquared < closest) {
      closest = gapSquared
      progress = from + along
    }
  }
  return progress
}
