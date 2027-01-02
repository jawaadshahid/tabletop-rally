import type { CarState } from './driving.ts'
import { local, type Box } from './projectiles.ts'
export function repel(c: CarState, x: number, y: number, depth: number) {
  c.x += depth * x
  c.y += depth * y
  const speed = Math.min(0, c.vx * x + c.vy * y)
  c.vx -= 1.65 * speed * x
  c.vy -= 1.65 * speed * y
}
export function solid(c: CarState, b: Box) {
  if ((c.z ?? 0) > b.top) return
  const [x, y] = local(b, c.x - b.x, c.y - b.y),
    dx = b.w + 19 - Math.abs(x),
    dy = b.h + 19 - Math.abs(y)
  if (Math.min(dx, dy) <= 0) return
  const a = b.angle + (dx < dy ? (x < 0 ? Math.PI : 0) : (Math.sign(y || 1) * Math.PI) / 2)
  repel(c, Math.cos(a), Math.sin(a), Math.min(dx, dy))
}
