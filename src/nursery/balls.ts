// The loose balls in the ball pit, as each player sees them. They are for show: what the pit does to a car depends only on where the
// car is (hazards.ts), so a room never sends a ball, and every phone rolls its own.
import { carHalfLength, carHalfWidth } from '../car-bounds.ts'

export type Pit = { x: number; y: number; radius: number; ball: number
  /** Where no ball lies: a middle and how far out. */
  pockets: number[][] }
type Car = { x: number; y: number; z: number; heading: number; vx: number; vy: number }

export const ballStep = 1 / 60
// Hollow plastic balls about as big as the car, and next to nothing beside its weight.
const gravity = 1500                             // units/s², a little under what a car falls at: they are light, and the air holds them
const bounce = .5, knock = .42                   // how much of its speed a ball keeps off the floor or the car, and off another ball
const rolling = 1.7, drag = .35, still = 5       // 1/s they slow down by, on the floor and in the air, and the units/s below which one lies still
const roof = 12, lift = .8, highest = 480                      // how high the car stands: below the middle of a ball, so its nose gets under them. How much of a knock goes upwards at least, and the units/s that no ball goes up faster than
const slump = { chance: .1, behind: 75, wide: 80, pull: 150, stray: 70 }      // balls beside the gap a car leaves: how likely each step to tumble in, how far back and to the side, and units/s
const parting = { keep: 9, pace: 260 }            // a ball between a car and the camera rolls aside: how much of the car's middle it leaves clear, and units/s
const lively = 3                                 // s after the last car that they roll freely; then whatever still rocks to and fro is let come to rest

/** How far inside a pocket this spot is; below 0 outside them all. */
export const inPocket = (pit: Pit, x: number, y: number) => Math.max(...pit.pockets.map(([px, py, r]) => r - Math.hypot(x - px, y - py)))

/** Drifts of balls over road and all, with pockets between them: thrown in anyhow, and piled two deep here and there. `floor` is how many
 *  lie on the floor, `upper` how many on top of those, most of them out by the rim. `toCamera` is the way to the camera: along x, y and up. */
export function ballPit(pit: Pit, floor = 325, upper = 85, toCamera?: readonly number[]) {
  const { ball: r, radius } = pit, size = 2 * r, most = radius - r
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const homes: number[][] = []
  while (homes.length < floor) {
    const a = random() * 2 * Math.PI, d = Math.sqrt(random()) * most, hx = pit.x + d * Math.cos(a), hy = pit.y + d * Math.sin(a)
    if (inPocket(pit, hx, hy) < r * .4) homes.push([hx, hy, r])
  }
  // Pushed clear of one another, no further than that: some end up touching in clumps, and some with a gap beside them.
  for (let pass = 0; pass < 90; pass++) {
    for (let i = 0; i < homes.length; i++) {
      const a = homes[i]
      for (let j = i + 1; j < homes.length; j++) {
        const b = homes[j], dx = b[0] - a[0], dy = b[1] - a[1], dd = dx * dx + dy * dy
        if (dd >= size * size || dd < 1e-6) continue
        const d = Math.sqrt(dd), half = (size - d) * .5
        a[0] -= dx / d * half; a[1] -= dy / d * half; b[0] += dx / d * half; b[1] += dy / d * half
      }
      const dx = a[0] - pit.x, dy = a[1] - pit.y, d = Math.hypot(dx, dy)
      if (d > most) { a[0] = pit.x + dx / d * most; a[1] = pit.y + dy / d * most }
      for (const [px, py, pr] of pit.pockets) {
        const ox = a[0] - px, oy = a[1] - py, od = Math.hypot(ox, oy), least = pr - r * .4
        if (od < least && od > 1e-3) { a[0] = px + ox / od * least; a[1] = py + oy / od * least }
      }
    }
  }
  // Where a gap is still big enough for another, there is another.
  for (let tries = 0; tries < 9000 && homes.length < floor + 60; tries++) {
    const a = random() * 2 * Math.PI, d = Math.sqrt(random()) * most, hx = pit.x + d * Math.cos(a), hy = pit.y + d * Math.sin(a)
    if (inPocket(pit, hx, hy) < r * .4 && homes.every(([bx, by]) => (bx - hx) ** 2 + (by - hy) ** 2 > size * size)) homes.push([hx, hy, r])
  }
  const lower = homes.length
  // The upper ones lie in the hollow between three that are close enough together to hold them.
  const seats: number[][] = []
  for (let i = 0; i < lower; i++) for (let j = i + 1; j < lower; j++) {
    const [ax, ay] = homes[i], [bx, by] = homes[j], c = Math.hypot(bx - ax, by - ay)
    if (c > size * 1.35) continue
    for (let k = j + 1; k < lower; k++) {
      const [cx, cy] = homes[k], a = Math.hypot(cx - bx, cy - by), b = Math.hypot(cx - ax, cy - ay)
      if (a > size * 1.35 || b > size * 1.35) continue
      const twice = 2 * ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)), bb = (bx - ax) ** 2 + (by - ay) ** 2, cc = (cx - ax) ** 2 + (cy - ay) ** 2
      const ux = ((cy - ay) * bb - (by - ay) * cc) / twice, uy = ((bx - ax) * cc - (cx - ax) * bb) / twice, out = Math.hypot(ux, uy)
      // The middle of the three has to be between them, or it would roll off.
      if (out < size * .74 && a * a + b * b > c * c && b * b + c * c > a * a && a * a + c * c > b * b) seats.push([ax + ux, ay + uy, r + Math.sqrt(size * size - out * out)])
    }
  }
  const likes = seats.map(([sx, sy]) => random() + .8 * Math.hypot(sx - pit.x, sy - pit.y) / radius)
  for (const at of seats.map((_, i) => i).sort((a, b) => likes[b] - likes[a])) {
    if (homes.length >= lower + upper) break
    const [sx, sy, sz] = seats[at]
    if (homes.every(([hx, hy, hz]) => Math.hypot(hx - sx, hy - sy, hz - sz) > size - .5) && Math.hypot(sx - pit.x, sy - pit.y) < most) homes.push(seats[at])
  }
  const count = homes.length, make = () => new Float32Array(count)
  const x = make(), y = make(), z = make(), vx = make(), vy = make(), vz = make()
  const across = Math.ceil(2 * radius / size) + 3, first = new Int32Array(across * across), next = new Int32Array(count)
  homes.forEach((at, i) => { [x[i], y[i], z[i]] = at })
  /** Whether each lies still; how long it has all but done so; and whether something holds it up. Nothing calls a ball back: it stays wherever it comes to rest. */
  const lies = new Uint8Array(count).fill(1), calm = make(), held = new Uint8Array(count)
  const cellOf = (i: number) => (Math.floor((y[i] - pit.y + radius) / size) + 1) * across + Math.floor((x[i] - pit.x + radius) / size) + 1
  const wake = (i: number) => { lies[i] = 0; calm[i] = 0 }
  let awake = true, left = 0, alone = 0
  /** One step of `ballStep` seconds. */
  function step(cars: readonly Car[]) {
    const near = cars.filter(car => car.z < 2 * r && Math.hypot(car.x - pit.x, car.y - pit.y) < radius + 30)
    if (!near.length && !awake) return
    awake = false
    left = near.length ? lively : Math.max(0, left - ballStep)
    alone = left ? 0 : alone + ballStep
    // Once nobody has been by for a while, whatever still rocks to and fro is let come to rest.
    const onFloor = Math.exp(-(left ? rolling : 14) * ballStep), inAir = Math.exp(-drag * ballStep)
    first.fill(-1)
    for (let i = 0; i < count; i++) {
      if (!lies[i]) {
        vz[i] -= gravity * ballStep
        const slow = z[i] < r + 1 || held[i] ? onFloor : inAir
        vx[i] *= slow; vy[i] *= slow
        x[i] += vx[i] * ballStep; y[i] += vy[i] * ballStep; z[i] += vz[i] * ballStep
        held[i] = 0
        if (z[i] < r) { z[i] = r; held[i] = 1; vz[i] = vz[i] < -60 ? -bounce * vz[i] : 0 }
        const dx = x[i] - pit.x, dy = y[i] - pit.y, d = Math.hypot(dx, dy)
        if (d > most) {
          x[i] = pit.x + dx / d * most; y[i] = pit.y + dy / d * most
          const out = (vx[i] * dx + vy[i] * dy) / d
          if (out > 0) { vx[i] -= (1 + bounce) * out * dx / d; vy[i] -= (1 + bounce) * out * dy / d }
        }
        awake = true
      }
      const c = cellOf(i)
      next[i] = first[c]; first[c] = i
    }
    for (const car of near) {
      const cos = Math.cos(car.heading), sin = Math.sin(car.heading), top = car.z + roof, moving = Math.hypot(car.vx, car.vy) > 60
      for (let i = 0; i < count; i++) {
        const dx = x[i] - car.x, dy = y[i] - car.y
        // The drifts on either side slump into the gap it leaves, here and there and anyhow. That is one push each: where they stop, they stay.
        if (moving && dx * dx + dy * dy < 110 ** 2) {
          const u = dx * cos + dy * sin, v = dy * cos - dx * sin
          if (u < -carHalfLength - r && u > -slump.behind && Math.abs(v) > r * .6 && Math.abs(v) < slump.wide && random() < slump.chance) {
            const across = -Math.sign(v) * slump.pull * random(), along = slump.stray * (2 * random() - 1)
            wake(i)
            vx[i] += along * cos - across * sin; vy[i] += along * sin + across * cos
            awake = true
          }
        }
        if (toCamera && dx * dx + dy * dy < 90 ** 2) {
          // One that hides the car is eased out of the way, to the side it is on, so that a driver never loses it among them.
          const dz = z[i] - car.z - 6, t = dx * toCamera[0] + dy * toCamera[1] + dz * toCamera[2]
          const ox = dx - t * toCamera[0], oy = dy - t * toCamera[1], oz = dz - t * toCamera[2], clear = r + parting.keep, flat = Math.hypot(ox, oy)
          if (t > 0 && ox * ox + oy * oy + oz * oz < clear * clear) {
            const side = dy * cos - dx * sin < 0 ? -1 : 1, wx = flat > 4 ? ox / flat : -sin * side, wy = flat > 4 ? oy / flat : cos * side
            const short = parting.pace + car.vx * wx + car.vy * wy - vx[i] * wx - vy[i] * wy
            wake(i)
            if (short > 0) { vx[i] += short * wx; vy[i] += short * wy }
            awake = true
          }
        }
        if (dx * dx + dy * dy > (r + 24) ** 2 || z[i] > top + r) continue
        const u = dx * cos + dy * sin, v = dy * cos - dx * sin, cu = Math.max(-carHalfLength, Math.min(carHalfLength, u)), cv = Math.max(-carHalfWidth, Math.min(carHalfWidth, v)), above = Math.max(0, z[i] - top)
        let nu = u - cu, nv = v - cv, d = Math.hypot(nu, nv, above)
        if (d >= r) continue
        if (d < .01) { nu = 0; nv = v < 0 ? -1 : 1; d = 1 }
        const nx = (nu * cos - nv * sin) / d, ny = (nu * sin + nv * cos) / d, nz = above / d, push = Math.max(0, r - d)
        const hit = (car.vx - vx[i]) * nx + (car.vy - vy[i]) * ny - vz[i] * nz
        wake(i)
        x[i] += nx * push; y[i] += ny * push; z[i] += nz * push
        if (above) {
          // Up on the roof it slides off to the side it is on: a car's roof is smooth and round.
          const off = (v < 0 ? -1 : 1) * 14
          vx[i] -= sin * off; vy[i] += cos * off
        }
        if (hit > 0) {
          const kick = (1 + bounce) * hit * .72
          vx[i] += kick * nx; vy[i] += kick * ny
          // No two are caught quite alike: most hop, and now and then one is flung well up.
          if (hit > 30) {
            const up = Math.min(highest, kick * (nz + lift * (.7 + 2 * random() ** 3)))
            // Off the slope of the nose it flies to one side, so that it does not come down on the car.
            if (up > vz[i]) { const off = (v < 0 ? -1 : 1) * Math.min(150, .35 * up); vx[i] -= sin * off; vy[i] += cos * off; vz[i] = up }
          }
        }
        awake = true
      }
    }
    if (!awake) return
    for (let i = 0; i < count; i++) {
      const c = cellOf(i)
      for (let row = -across; row <= across; row += across) for (let col = -1; col <= 1; col++) {
        for (let j = first[c + row + col] ?? -1; j >= 0; j = next[j]) {
          if (j <= i || lies[i] && lies[j]) continue
          const dx = x[j] - x[i], dy = y[j] - y[i], dz = z[j] - z[i], dd = dx * dx + dy * dy + dz * dz
          if (dd >= (size * 1.06) ** 2 || dd < 1e-6) continue
          const d = Math.sqrt(dd)
          let nx = dx / d, ny = dy / d, nz = dz / d
          // Squeezed from both sides, with no room on the floor for the two of them, one climbs up on the other.
          if (size - d > 1.2 && Math.abs(nz) < .5) { const way = (Math.abs(nz) > .1 ? nz > 0 : random() < .5) ? 1 : -1; nx *= .8; ny *= .8; nz = .6 * way }
          const hit = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny + (vz[i] - vz[j]) * nz
          // One that lay on another starts to fall when that one goes from under it.
          if (nz > .35 && lies[j] && calm[i] < .05) wake(j)
          if (nz < -.35 && lies[i] && calm[j] < .05) wake(i)
          if (dd >= size * size) continue
          if (nz > .3) held[j] = 1
          if (nz < -.3) held[i] = 1
          // One that lies still is only moved by a proper knock: what comes to rest against it leaves it be.
          const stir = hit > 45 || size - d > (left ? 2 : 4)
          if (stir) { if (lies[i]) wake(i); if (lies[j]) wake(j) }
          const si = lies[i] ? 0 : lies[j] ? 1 : .5, over = (size - d) * .9, sj = 1 - si
          x[i] -= nx * over * si; y[i] -= ny * over * si; z[i] = Math.max(r, z[i] - nz * over * si)
          x[j] += nx * over * sj; y[j] += ny * over * sj; z[j] = Math.max(r, z[j] + nz * over * sj)
          if (hit > 0) {
            const kick = (1 + (hit > 40 ? knock : 0)) * hit
            vx[i] -= kick * si * nx; vy[i] -= kick * si * ny; vz[i] -= kick * si * nz
            vx[j] += kick * sj * nx; vy[j] += kick * sj * ny; vz[j] += kick * sj * nz
            // A hard knock sends the next one up as well: they are round, and seldom meet quite level.
            if (hit > 70 && left === lively) { const k = random() < .5 ? i : j; vz[k] = Math.max(vz[k], Math.min(260, hit * random())) }
          }
        }
      }
    }
    for (let i = 0; i < count; i++) if (!lies[i]) {
      const dx = x[i] - pit.x, dy = y[i] - pit.y, d = Math.hypot(dx, dy)
      if (d > most) { x[i] = pit.x + dx / d * most; y[i] = pit.y + dy / d * most }
      calm[i] = held[i] && Math.hypot(vx[i], vy[i]) < still * (calm[i] > .1 ? 3 : 1) + (left ? 4 : 20) && Math.abs(vz[i]) < 40 ? calm[i] + ballStep : 0
      if (calm[i] > .2 || alone > 2 && held[i]) { lies[i] = 1; vx[i] = vy[i] = vz[i] = 0 }
    }
  }
  return { x, y, z, count, step, get awake() { return awake } }
}
