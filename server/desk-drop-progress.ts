import type { Point } from '../src/courses.ts'
import { checkpoints, circuit } from '../src/desk-drop-solo-physics.ts'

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

// Mark the far side of a loop that can be bypassed by driving across the desktop.
const leadGates = checkpoints.filter(gate => gate.guardsLead)
  .map(({ sample, width: halfWidth = circuit.widthAt(sample) }) => {
    const pose = circuit.pose(sample)
    return { ...pose, dx: Math.cos(pose.heading), dy: Math.sin(pose.heading),
      distance: deskRouteDistance(sample), height: circuit.heightAt(sample), halfWidth }
  })

export interface DeskLeadProgress {
  distance: number
  far: boolean
  bypassed: boolean
  gate: number
  x: number
  y: number
}

export function advanceDeskLead(car: Point & { z: number }, reference: number, outside: boolean,
  grounded: boolean, previous?: DeskLeadProgress): DeskLeadProgress {
  const projected = trackDeskProgress(car, reference, false)
  let gateDistance = previous?.gate ?? nextLeadGate(projected)
  if (previous && grounded) {
    const gate = leadGates.find(g => Math.abs(deskDistanceNear(g.distance, gateDistance) - gateDistance) < .001)!
    const before = (previous.x - gate.x) * gate.dx + (previous.y - gate.y) * gate.dy
    const after = (car.x - gate.x) * gate.dx + (car.y - gate.y) * gate.dy
    if (before < 0 && after >= 0 && Math.abs(car.z - gate.height) < 6) {
      const fraction = -before / (after - before)
      const x = previous.x + (car.x - previous.x) * fraction - gate.x
      const y = previous.y + (car.y - previous.y) * fraction - gate.y
      if (Math.abs(y * gate.dx - x * gate.dy) <= gate.halfWidth) gateDistance = nextLeadGate(gateDistance + .01)
    }
  }
  const bypassed = projected > gateDistance + 100
  const distance = previous && (outside || bypassed || !grounded)
    ? previous.distance : trackDeskProgress(car, reference, !!previous && !previous.far && !previous.bypassed)
  return { distance: Math.min(distance, gateDistance), far: outside, bypassed, gate: gateDistance, x: car.x, y: car.y }
}

function nextLeadGate(distance: number) {
  return Math.min(...leadGates.map(gate => gate.distance + Math.ceil((distance - gate.distance) / routeLength) * routeLength))
}
