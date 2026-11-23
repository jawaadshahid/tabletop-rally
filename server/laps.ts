import { centerline, wallDistance } from '../src/track.ts'

interface Point {
  x: number
  y: number
}

export interface LapProgress {
  nextGate: number
  laps: number
}

const gates = [64, 88, 112, 136, 152, 8, 24, 40].map((index) => {
  const before = centerline[index - 1]
  const after = centerline[index + 1]
  const length = Math.hypot(after.x - before.x, after.y - before.y)
  return { ...centerline[index], dx: (after.x - before.x) / length, dy: (after.y - before.y) / length }
})
gates.push({ x: 712, y: 285, dx: 1, dy: 0 })

// Return the crossing fraction on a completed lap so that same-tick finishes can be ordered.
export function advanceLap(progress: LapProgress, previous: Point, current: Point) {
  const gate = gates[progress.nextGate]
  const x = previous.x - gate.x
  const y = previous.y - gate.y
  const alongBefore = x * gate.dx + y * gate.dy
  const alongAfter = (current.x - gate.x) * gate.dx + (current.y - gate.y) * gate.dy
  if (alongBefore >= 0 || alongAfter < 0) return
  const fraction = -alongBefore / (alongAfter - alongBefore)
  const crossX = x + (current.x - previous.x) * fraction
  const crossY = y + (current.y - previous.y) * fraction
  if (Math.abs(crossX * gate.dy - crossY * gate.dx) > wallDistance) return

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
