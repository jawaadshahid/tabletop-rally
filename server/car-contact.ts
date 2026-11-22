import { containCar } from '../src/driving.ts'
import type { CarState } from '../src/driving.ts'

const halfLength = 19
const halfWidth = 10
const restitution = 0.18
const broadPhaseDistance = 2 * Math.hypot(halfLength, halfWidth)

function overlap(a: CarState, b: CarState) {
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

export function resolveCarContact(a: CarState, b: CarState) {
  // A second pass absorbs most of the remaining overlap when a rail blocks separation.
  for (let pass = 0; pass < 2; pass++) {
    const contact = overlap(a, b)
    if (!contact) return
    const { depth, nx, ny } = contact
    const correction = depth / 2 + 0.01
    a.x -= nx * correction
    a.y -= ny * correction
    b.x += nx * correction
    b.y += ny * correction

    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
    if (closing > 0) {
      const impulse = closing * (1 + restitution) / 2
      a.vx -= nx * impulse
      a.vy -= ny * impulse
      b.vx += nx * impulse
      b.vy += ny * impulse
    }
    containCar(a)
    containCar(b)
  }
}
