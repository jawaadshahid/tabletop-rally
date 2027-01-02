import { fixedStep as dt, maxRoadSpeed, type CarState } from './driving.ts'
export type Point = { x: number; y: number; z?: number }
export type Body = Point & { slot: number; from: Point }
export type Box = Point & { angle: number; w: number; h: number; top: number }
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const tuning = { base: 0.9, gain: 1, spin: 1, slip: 0.1, decay: 0.45, delay: 0.15, ramp: 0.55, acc: 1600 }
export function launch(c: CarState, yaw: number, owner: number, kind = 'normal', target = -1, p = tuning) {
  const u = Math.cos(c.heading),
    v = Math.sin(c.heading)
  const f = Math.max(50, p.base * maxRoadSpeed + p.gain * (u * c.vx + v * c.vy)),
    s = p.gain * (u * c.vy - v * c.vx)
  return {
    owner,
    kind,
    target,
    x: c.x,
    y: c.y,
    z: (c.z ?? 0) + 14,
    heading: c.heading,
    speed: Math.hypot(f, s),
    bias: Math.atan2(s, f),
    yaw: yaw * p.spin,
    age: 0,
    bounces: 0,
    clear: false,
    p: { ...p },
  }
}
export type Shot = ReturnType<typeof launch>
export function local(b: Box, x: number, y: number) {
  const c = Math.cos(b.angle),
    s = Math.sin(b.angle)
  return [x * c + y * s, y * c - x * s]
}
// Intersect the horizontal interval with the time spent at contact height.
function slab(a: number, d: number, r: number) {
  if (!d) return Math.abs(a) <= r ? [-Infinity, Infinity] : [Infinity, -Infinity]
  const t = -a / d,
    k = Math.abs(r / d)
  return [t - k, t + k]
}
export function advance(m: Shot, cars: Body[], boxes: Box[], radius: number, floor: (x: number, y: number) => number) {
  const p = m.p,
    t = cars.find((c) => c.slot === m.target)
  if (!t) m.target = -1
  const exit = m.age === 0
  let elapsed = 0
  for (let pass = 0; pass < 6; pass++) {
    const nose = exit && pass === 0
    if (!nose && !elapsed) {
      const bend = (tau: number) => Math.exp(-m.age / tau) * (1 - Math.exp(-dt / tau))
      let turn = m.bias * bend(p.slip) + m.yaw * p.decay * bend(p.decay)
      if (t && m.kind === 'homing') {
        const e = wrap(Math.atan2(t.y - m.y, t.x - m.x) - m.heading),
          limit = p.acc / m.speed
        turn +=
          Math.max(-limit, Math.min(limit, Math.abs(e) > Math.PI - 1e-9 ? limit : 6 * e)) *
          Math.min(1, Math.max(0, (m.age - p.delay) / p.ramp)) *
          dt
      }
      m.heading += turn
      m.age += dt
    }
    const span = nose ? 0 : 1 - elapsed,
      len = nose ? 31 : m.speed * dt * span
    const u = Math.cos(m.heading),
      v = Math.sin(m.heading),
      dx = u * len,
      dy = v * len
    let time = 1.000001,
      cause: string | number = 'wall' as string | number,
      nx = 0,
      ny = 0
    function hit(at: number, id: string | number, x = 0, y = 0) {
      if (at >= 0 && at <= 1 && at < time) {
        time = at
        cause = id
        nx = x
        ny = y
      }
    }
    for (const c of cars) {
      const a = nose ? c : c.from,
        rx = c.x - a.x,
        ry = c.y - a.y,
        rz = (c.z ?? 0) - (a.z ?? 0)
      const x = m.x - a.x - rx * elapsed,
        y = m.y - a.y - ry * elapsed,
        X = dx - rx * span,
        Y = dy - ry * span
      const k = x * x + y * y - 25 ** 2
      if (c.slot === m.owner && !m.clear) {
        if (k <= 0) continue
        m.clear = true
      }
      const A = X * X + Y * Y,
        B = x * X + y * Y,
        D = B * B - A * k
      if (D < 0 || (!A && k > 0)) continue
      const [lo, hi] = slab(m.z - 12 - (a.z ?? 0) - rz * elapsed, -rz * span, 18)
      const at = Math.max(0, lo, A ? (-B - Math.sqrt(D)) / A : 0)
      if (at <= Math.min(hi, A ? (-B + Math.sqrt(D)) / A : 1)) hit(at, c.slot)
    }
    for (const b of boxes) {
      if (m.z > b.top + 5) continue
      const [x, y] = local(b, m.x - b.x, m.y - b.y),
        [X, Y] = local(b, dx, dy)
      const [l, r] = slab(x, X, b.w + 5),
        [a, d] = slab(y, Y, b.h + 5)
      const at = Math.max(l, a, 0)
      if (at <= Math.min(r, d)) {
        const ang = b.angle + (l > a ? 0 : Math.PI / 2)
        hit(at, 'cover', Math.cos(ang), Math.sin(ang))
      }
    }
    const R = radius - 5
    if (Math.hypot(m.x + dx, m.y + dy) >= R) {
      const dot = m.x * u + m.y * v
      const at = Math.max(0, (-dot + Math.sqrt(Math.max(0, dot * dot + R * R - m.x * m.x - m.y * m.y))) / len)
      hit(at, 'wall', (m.x + dx * at) / R, (m.y + dy * at) / R)
    }
    for (let i = 1; i <= Math.ceil(len / 2); i++) {
      const a = i / Math.ceil(len / 2)
      if (floor(m.x + a * dx, m.y + a * dy) >= m.z - 5) {
        hit(a, 'floor')
        break
      }
    }
    m.x += dx * Math.min(time, 1)
    m.y += dy * Math.min(time, 1)
    const owner = cars.find((c) => c.slot === m.owner)
    if (owner) {
      const a = nose ? owner : owner.from,
        f = elapsed + span * Math.min(time, 1)
      if (Math.hypot(m.x - a.x - (owner.x - a.x) * f, m.y - a.y - (owner.y - a.y) * f) > 25) m.clear = true
    }
    if (time > 1) {
      if (nose) continue
      break
    }
    if (m.kind !== 'bounce' || (!nx && !ny) || m.bounces >= 3) return cause
    const dot = u * nx + v * ny
    m.heading = Math.atan2(v - 2 * dot * ny, u - 2 * dot * nx)
    m.speed *= 0.9
    m.bounces++
    m.bias = m.yaw = 0
    m.x -= u * 0.001
    m.y -= v * 0.001
    elapsed += span * time
    if (elapsed >= 1) break
  }
  if (m.age + 1e-9 >= (m.kind === 'bounce' ? 8 : m.kind === 'homing' ? 6 : 4)) return 'expired'
}
