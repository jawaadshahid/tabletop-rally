// The loose balls in the ball pit, as each player sees them. They are for show: what the pit does to a car depends only on where the
// car is (hazards.ts), so a room never sends a ball, and every phone rolls its own.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'

export type Pit = { x: number; y: number; radius: number; ball: number
  /** Where no ball lies: a middle and how far out. */
  pockets: number[][] }
type Car = { x: number; y: number; z: number; heading: number; vx: number; vy: number }

export const ballStep = 1 / 60
const settle = 1.9, still = 2.5                   // 1/s they slow down by, and the units/s below which one stops
const shove = .8                                 // share of a car's speed a ball takes
const back = 1.6, backTop = 95, home = 14        // how a ball rolls back to where it lay: 1/s of the way, units/s at most, and near enough
const tidy = 9                                   // s after the last car that they go on doing it, then lie where they are

/** How far inside a pocket this spot is; below 0 outside them all. */
export const inPocket = (pit: Pit, x: number, y: number) => Math.max(...pit.pockets.map(([px, py, r]) => r - Math.hypot(x - px, y - py)))

/** Drifts of balls over road and all, with pockets between them. `packed`: how many would fill the pit from rim to rim. */
export function ballPit(pit: Pit, packed = 580) {
  const { ball: r, radius } = pit, size = 2 * r
  // Scattered as a sunflower's seeds are, then shaken: each a little off its place, and pushed clear of the next, as dropped balls lie.
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const homes = Array.from({ length: packed }, (_, i) => { const a = i * 2.39996, d = Math.sqrt((i + .5) / packed) * (radius - r); return [pit.x + d * Math.cos(a), pit.y + d * Math.sin(a)] })
    .filter(([hx, hy]) => inPocket(pit, hx, hy) < r * .4).map(([hx, hy]) => [hx + (random() - .5) * 1.5 * r, hy + (random() - .5) * 1.5 * r])
  for (let pass = 0; pass < 60; pass++) {
    for (let i = 0; i < homes.length; i++) {
      const a = homes[i]
      for (let j = i + 1; j < homes.length; j++) {
        const b = homes[j], dx = b[0] - a[0], dy = b[1] - a[1], dd = dx * dx + dy * dy
        if (dd >= size * size || dd < 1e-6) continue
        const d = Math.sqrt(dd), half = (size - d) * .5
        a[0] -= dx / d * half; a[1] -= dy / d * half; b[0] += dx / d * half; b[1] += dy / d * half
      }
      const dx = a[0] - pit.x, dy = a[1] - pit.y, d = Math.hypot(dx, dy)
      if (d > radius - r) { a[0] = pit.x + dx / d * (radius - r); a[1] = pit.y + dy / d * (radius - r) }
      for (const [px, py, pr] of pit.pockets) {
        const ox = a[0] - px, oy = a[1] - py, od = Math.hypot(ox, oy), least = pr - r * .4
        if (od < least && od > 1e-3) { a[0] = px + ox / od * least; a[1] = py + oy / od * least }
      }
    }
  }
  const count = homes.length
  const x = new Float32Array(count), y = new Float32Array(count), vx = new Float32Array(count), vy = new Float32Array(count)
  const across = Math.ceil(2 * radius / size) + 3, first = new Int32Array(across * across), next = new Int32Array(count)
  homes.forEach(([hx, hy], i) => { x[i] = hx; y[i] = hy })
  // Behind a car they roll in again, so that the drifts and the pockets keep their shape.
  const hx = x.slice(), hy = y.slice()
  const cellOf = (i: number) => (Math.floor((y[i] - pit.y + radius) / size) + 1) * across + Math.floor((x[i] - pit.x + radius) / size) + 1
  let awake = true, left = 0
  /** One step of `ballStep` seconds. */
  function step(cars: readonly Car[]) {
    const near = cars.filter(car => car.z < 2 * r && Math.hypot(car.x - pit.x, car.y - pit.y) < radius + 30)
    if (!near.length && !awake) return
    awake = false
    left = near.length ? tidy : Math.max(0, left - ballStep)
    const slow = Math.exp(-settle * ballStep)
    first.fill(-1)
    for (let i = 0; i < count; i++) {
      const speed = Math.hypot(vx[i], vy[i])
      if (speed > still) { x[i] += vx[i] * ballStep; y[i] += vy[i] * ballStep; vx[i] *= slow; vy[i] *= slow; awake = true }
      else vx[i] = vy[i] = 0
      const tx = hx[i] - x[i], ty = hy[i] - y[i], far = Math.hypot(tx, ty)
      if (left && far > home) {
        const want = Math.min(backTop, far * back) / far, k = 3 * ballStep
        vx[i] += (tx * want - vx[i]) * k; vy[i] += (ty * want - vy[i]) * k
        awake = true
      }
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
