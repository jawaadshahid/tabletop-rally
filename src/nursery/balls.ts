// The loose balls in the ball pit, as each player sees them. They are for show: what the pit does to a car depends only on where the
// car is (hazards.ts), so a room never sends a ball, and every phone rolls its own.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'

export type Pit = { x: number; y: number; radius: number; ball: number
  /** The firm lane: its middle, and half its width. Balls roll back off it. */
  lane: [number, number][]; half: number }
type Car = { x: number; y: number; z: number; heading: number; vx: number; vy: number }

export const ballStep = 1 / 60
const settle = 1.9, still = 2.5                   // 1/s they slow down by, and the units/s below which one stops
const shove = 1.08, rollBack = 420               // share of a car's speed a ball takes, and units/s² off the lane

/** How far this spot is from the middle of the lane, and which way is out. */
export function laneAt({ lane }: Pit, x: number, y: number) {
  let best = Infinity, ox = 0, oy = 0
  for (let i = 0; i + 1 < lane.length; i++) {
    const [ax, ay] = lane[i], ex = lane[i + 1][0] - ax, ey = lane[i + 1][1] - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey))), dx = x - ax - ex * t, dy = y - ay - ey * t, d = Math.hypot(dx, dy)
    if (d < best) { best = d; ox = dx / (d || 1); oy = dy / (d || 1) }
  }
  return { away: best, ox, oy }
}

export function ballPit(pit: Pit, count = 320) {
  const { ball: r, radius } = pit, x = new Float32Array(count), y = new Float32Array(count), vx = new Float32Array(count), vy = new Float32Array(count)
  const size = 2 * r, across = Math.ceil(2 * radius / size) + 3, first = new Int32Array(across * across), next = new Int32Array(count)
  // Scattered as a sunflower's seeds are, then left to roll off the lane.
  let made = 0
  for (let i = 0; made < count && i < count * 4; i++) {
    const a = i * 2.39996, d = Math.sqrt((i + .5) / (count * 1.32)) * (radius - r), px = pit.x + d * Math.cos(a), py = pit.y + d * Math.sin(a)
    if (d > radius - r) { x[made] = pit.x + (radius - r) * .8 * Math.cos(a); y[made++] = pit.y + (radius - r) * .8 * Math.sin(a); continue }
    if (laneAt(pit, px, py).away > pit.half + r * .6) { x[made] = px; y[made++] = py }
  }
  const cellOf = (i: number) => (Math.floor((y[i] - pit.y + radius) / size) + 1) * across + Math.floor((x[i] - pit.x + radius) / size) + 1
  let awake = true
  /** One step of `ballStep` seconds. */
  function step(cars: readonly Car[]) {
    const near = cars.filter(car => car.z < 2 * r && Math.hypot(car.x - pit.x, car.y - pit.y) < radius + 30)
    if (!near.length && !awake) return
    awake = false
    const slow = Math.exp(-settle * ballStep)
    first.fill(-1)
    for (let i = 0; i < count; i++) {
      const speed = Math.hypot(vx[i], vy[i])
      if (speed > still) { x[i] += vx[i] * ballStep; y[i] += vy[i] * ballStep; vx[i] *= slow; vy[i] *= slow; awake = true }
      else vx[i] = vy[i] = 0
      const lane = laneAt(pit, x[i], y[i])
      if (lane.away < pit.half + r * .5) { vx[i] += lane.ox * rollBack * ballStep; vy[i] += lane.oy * rollBack * ballStep; awake = true }
      const dx = x[i] - pit.x, dy = y[i] - pit.y, d = Math.hypot(dx, dy), most = radius - r
      if (d > most) {
        x[i] = pit.x + dx / d * most; y[i] = pit.y + dy / d * most
        const out = (vx[i] * dx + vy[i] * dy) / d
        if (out > 0) { vx[i] -= 1.4 * out * dx / d; vy[i] -= 1.4 * out * dy / d }
      }
      const c = cellOf(i)
      next[i] = first[c]; first[c] = i
    }
    for (const car of near) {
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      for (let i = 0; i < count; i++) {
        const dx = x[i] - car.x, dy = y[i] - car.y
        if (dx * dx + dy * dy > (r + 24) ** 2) continue
        const u = dx * cos + dy * sin, v = dy * cos - dx * sin, cu = Math.max(-carHalfLength, Math.min(carHalfLength, u)), cv = Math.max(-carHalfWidth, Math.min(carHalfWidth, v))
        let nu = u - cu, nv = v - cv, d = Math.hypot(nu, nv)
        if (d >= r) continue
        if (d < .01) { nu = 0; nv = v < 0 ? -1 : 1; d = 1 }
        nu /= d; nv /= d
        const nx = nu * cos - nv * sin, ny = nu * sin + nv * cos, push = Math.max(0, r - d), hit = (car.vx - vx[i]) * nx + (car.vy - vy[i]) * ny
        x[i] += nx * push; y[i] += ny * push
        if (hit > 0) { vx[i] += shove * hit * nx; vy[i] += shove * hit * ny }
        awake = true
      }
    }
    if (!awake) return
    for (let i = 0; i < count; i++) {
      const c = cellOf(i)
      for (let row = -across; row <= across; row += across) for (let col = -1; col <= 1; col++) {
        for (let j = first[c + row + col] ?? -1; j >= 0; j = next[j]) {
          if (j <= i) continue
          const dx = x[j] - x[i], dy = y[j] - y[i], dd = dx * dx + dy * dy
          if (dd >= size * size || dd < 1e-6) continue
          const d = Math.sqrt(dd), nx = dx / d, ny = dy / d, half = (size - d) * .5, hit = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny
          x[i] -= nx * half; y[i] -= ny * half; x[j] += nx * half; y[j] += ny * half
          if (hit > 0) { vx[i] -= .8 * hit * nx; vy[i] -= .8 * hit * ny; vx[j] += .8 * hit * nx; vy[j] += .8 * hit * ny }
        }
      }
    }
  }
  return { x, y, count, step, get awake() { return awake } }
}
