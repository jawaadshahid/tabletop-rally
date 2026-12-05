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

export function restartSite(car: Point, size = 2) {
  const distance = (p: Point) => (p.x - car.x) ** 2 + (p.y - car.y) ** 2
  const sites = size > 2 ? largeGridSites : gridSites
  return sites.reduce((best, p) => distance(p) < distance(best) ? p : best)
}

// Return the crossing fraction on a completed lap so that same-tick finishes can be ordered.
export function advanceLap(progress: LapProgress, previous: Point, current: Point, openRunoff = false) {
  const gate = gates[progress.nextGate]
  const x = previous.x - gate.x
  const y = previous.y - gate.y
  const alongBefore = x * gate.dx + y * gate.dy
  const alongAfter = (current.x - gate.x) * gate.dx + (current.y - gate.y) * gate.dy
  if (alongBefore >= 0 || alongAfter < 0) return
  const fraction = -alongBefore / (alongAfter - alongBefore)
  const crossX = x + (current.x - previous.x) * fraction
  const crossY = y + (current.y - previous.y) * fraction
  const cross = crossX * gate.dy - crossY * gate.dx
  const sample = gateIndices[progress.nextGate]
  const outerLimit = openRunoff && sample !== undefined ? outerWallDistance(sample) : wallDistance
  if (cross < -wallDistance || cross > outerLimit) return

  progress.nextGate++
  if (progress.nextGate === gates.length) {
    progress.nextGate = 0
    progress.laps++
    return fraction
  }
}

export function compareTrackProgress(a: LapProgress & { car: Point }, b: LapProgress & { car: Point }) {
  const progress = b.laps - a.laps || b.nextGate - a.nextGate
  if (progress) return progress
  const gate = gates[a.nextGate]
  const distance = (car: Point) => (gate.x - car.x) ** 2 + (gate.y - car.y) ** 2
  return distance(a.car) - distance(b.car)
}
