import { carOverlap } from '../src/car-bounds.ts'
import { containCar } from '../src/driving.ts'
import type { CarState } from '../src/driving.ts'

const restitution = 0.18

export function resolveCarContact(a: CarState, b: CarState) {
  let trailingIndex: number | undefined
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
      const along = nx * Math.cos(a.heading) + ny * Math.sin(a.heading)
      if (Math.cos(a.heading - b.heading) >= 0.85 && Math.abs(along) >= 0.85) {
        trailingIndex ??= along > 0 ? 0 : 1
      }
      const impulse = closing * (1 + restitution) / 2
      a.vx -= nx * impulse
      a.vy -= ny * impulse
      b.vx += nx * impulse
      b.vy += ny * impulse
    }
    containCar(a)
    containCar(b)
  }
  return trailingIndex
}
