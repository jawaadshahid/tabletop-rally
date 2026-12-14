import type { Course } from '../src/courses.ts'
import { carOverlap } from '../src/car-bounds.ts'
import { containCar } from '../src/driving.ts'
import type { CarState } from '../src/driving.ts'

const restitution = 0.18

export function resolveCarContact(a: CarState, b: CarState, course?: Course) {
  if (a.z !== undefined && b.z !== undefined && Math.abs(a.z-b.z)>15) return
  // A second pass absorbs most of the remaining overlap when a rail blocks separation.
  for (let pass = 0; pass < 2; pass++) {
    const contact = carOverlap(a, b)
    if (!contact) break
    const { depth, nx, ny } = contact
    const correction = depth / 2 + 0.01
    a.x -= nx * correction
    a.y -= ny * correction
    b.x += nx * correction
    b.y += ny * correction

    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
    if (closing > 0) {
      // Stronger contact earns a small extra nudge along the contact normal.
      const nudge = Math.min(38, Math.max(0, closing - 55) * .14)
      const impulse = closing * (1 + restitution) / 2 + nudge
      a.vx -= nx * impulse
      a.vy -= ny * impulse
      b.vx += nx * impulse
      b.vy += ny * impulse
    }
    containCar(a, course)
    containCar(b, course)
  }
}
