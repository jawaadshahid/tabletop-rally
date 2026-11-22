import type { CarState } from './driving.ts'

type CarPose = Pick<CarState, 'x' | 'y' | 'heading'>

const halfLength = 19
const halfWidth = 10
const broadPhaseDistance = 2 * Math.hypot(halfLength, halfWidth)

export function carOverlap(a: CarPose, b: CarPose) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx * dx + dy * dy >= broadPhaseDistance ** 2) return

  const ax = Math.cos(a.heading)
  const ay = Math.sin(a.heading)
  const bx = Math.cos(b.heading)
  const by = Math.sin(b.heading)
  let depth = Infinity
  let nx = 0
  let ny = 0

  for (const [x, y] of [[ax, ay], [-ay, ax], [bx, by], [-by, bx]]) {
    const extentA = halfLength * Math.abs(x * ax + y * ay) + halfWidth * Math.abs(y * ax - x * ay)
    const extentB = halfLength * Math.abs(x * bx + y * by) + halfWidth * Math.abs(y * bx - x * by)
    const offset = dx * x + dy * y
    const penetration = extentA + extentB - Math.abs(offset)
    if (penetration <= 0) return
    if (penetration < depth) {
      depth = penetration
      nx = offset < 0 ? -x : x
      ny = offset < 0 ? -y : y
    }
  }
  return { depth, nx, ny }
}

export function trailingCarPosition(trailing: CarPose, leading: CarPose, confirmed = false) {
  const x = Math.cos(leading.heading)
  const y = Math.sin(leading.heading)
  const gap = (leading.x - trailing.x) * x + (leading.y - trailing.y) * y
  const alignment = Math.cos(trailing.heading - leading.heading)
  if (alignment < 0.85) return trailing
  if (!confirmed && (gap <= 0 || !carOverlap(trailing, leading))) return trailing

  const extent = halfLength * (1 + alignment) +
    halfWidth * Math.abs(Math.sin(trailing.heading - leading.heading))
  const penetration = extent - gap
  if (penetration <= 0 || gap < -38) return trailing
  if (confirmed) {
    // Check the lateral alignment at contact even if prediction crossed the lead car.
    const contact = { ...trailing, x: trailing.x - x * (penetration - 0.01),
      y: trailing.y - y * (penetration - 0.01) }
    if (!carOverlap(contact, leading)) return trailing
  }
  const correction = penetration + 0.01
  return { x: trailing.x - x * correction, y: trailing.y - y * correction }
}

export function closeRearBumpGap(trailing: CarPose, leading: CarPose) {
  const x = Math.cos(leading.heading)
  const y = Math.sin(leading.heading)
  const gap = (leading.x - trailing.x) * x + (leading.y - trailing.y) * y
  const alignment = Math.cos(trailing.heading - leading.heading)
  if (alignment < 0.85) return trailing

  const extent = halfLength * (1 + alignment) +
    halfWidth * Math.abs(Math.sin(trailing.heading - leading.heading))
  const distance = gap - extent
  if (distance <= 0 || distance > 24) return trailing

  // Check for lateral alignment just inside the bumper contact plane.
  const contact = { ...trailing, x: trailing.x + x * (distance + 0.01),
    y: trailing.y + y * (distance + 0.01) }
  if (!carOverlap(contact, leading)) return trailing
  return { x: trailing.x + x * distance, y: trailing.y + y * distance }
}
