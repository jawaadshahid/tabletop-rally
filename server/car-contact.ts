import { carOverlap } from '../src/car-bounds.ts'
import type { CarState } from '../src/driving.ts'

export function resolveCarContact(a: CarState, b: CarState) {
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
      // Gentle nudges stay soft. Hard hits transfer up to 91% of closing speed.
      const nudge = Math.min(38, Math.max(0, closing - 55) * .14)
      const soft = closing * 1.18 / 2 + nudge
      const hard = Math.min(1, Math.max(0, closing - 200) / 150)
      const impulse = soft + hard * (closing * .91 - soft)
      a.vx -= nx * impulse
      a.vy -= ny * impulse
      b.vx += nx * impulse
      b.vy += ny * impulse
    }
  }
}
