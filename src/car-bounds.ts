import type { CarState } from './driving.ts'

type CarPose = Pick<CarState, 'x' | 'y' | 'heading'>

export const carHalfLength = 19
export const carHalfWidth = 10
const carRadius = Math.hypot(carHalfLength, carHalfWidth)

export function carOverlap(a: CarPose, b: CarPose, halfLength = carHalfLength, halfWidth = carHalfWidth) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx * dx + dy * dy >= (carRadius + Math.hypot(halfLength, halfWidth)) ** 2) return

  const ax = Math.cos(a.heading)
  const ay = Math.sin(a.heading)
  const bx = Math.cos(b.heading)
  const by = Math.sin(b.heading)
  let depth = Infinity
  let nx = 0
  let ny = 0

  for (const [x, y] of [[ax, ay], [-ay, ax], [bx, by], [-by, bx]]) {
    const extentA = carHalfLength * Math.abs(x * ax + y * ay) + carHalfWidth * Math.abs(y * ax - x * ay)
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
