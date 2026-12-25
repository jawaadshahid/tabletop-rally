// The pool break: rolls the balls once, while the track is built, so that they go the same way every time and for everyone.
// All in metres on the plan, as in build-games.mjs. Only + - * / and square roots, which come out the same on every computer.
export const ballRadius = .0286
const slow = .38, bounce = .95, cushion = .8, step = 1 / 480, every = 1 / 24

/** The fifteen balls in formation: the first of them faces the cue, and rows of 2 to 5 stand behind it, towards the end of the table where cars come in. */
export const rackOf = ([x, y]) => [0, 1, 2, 3, 4].flatMap(row => Array.from({ length: row + 1 }, (_, i) => [x - row * 1.74 * ballRadius, y + (i - row / 2) * (2 * ballRadius + .001)]))

/** `bed` is the table inside its cushions, `pockets` [x, y, radius], `blocks` [x0, y0, x1, y1] standing on it. Every ball's spots, `every`
 *  so many seconds; a list ends when its ball drops into a pocket. */
export function rollBreak({ bed, pockets, blocks, cue, rack, aim: [ax, ay], speed }) {
  const l = Math.sqrt(ax * ax + ay * ay), balls = [cue, ...rackOf(rack)].map(([x, y], i) => ({ x, y, vx: i ? 0 : ax / l * speed, vy: i ? 0 : ay / l * speed, path: [], gone: false }))
  const r = ballRadius
  for (let k = 0; k < 480 * 8; k++) {
    if (k % (480 * every) === 0) for (const b of balls) if (!b.gone) b.path.push([b.x, b.y])
    let moving = false
    for (const b of balls) {
      if (b.gone) continue
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
      if (!v) continue
      moving = true
      const left = Math.max(0, v - slow * step) / v
      b.vx *= left; b.vy *= left
      b.x += b.vx * step; b.y += b.vy * step
      if (pockets.some(([x, y, hole]) => (b.x - x) ** 2 + (b.y - y) ** 2 < (hole - .006) ** 2)) { b.gone = true; b.path.push([b.x, b.y]); continue }
      // There is no cushion in front of a pocket's mouth.
      const mouth = pockets.some(([x, y, hole]) => (b.x - x) ** 2 + (b.y - y) ** 2 < (hole + .02) ** 2)
      if (!mouth) {
        if (b.x < bed.x0 + r && b.vx < 0 || b.x > bed.x1 - r && b.vx > 0) b.vx *= -cushion
        if (b.y < bed.y0 + r && b.vy < 0 || b.y > bed.y1 - r && b.vy > 0) b.vy *= -cushion
      }
      for (const [x0, y0, x1, y1] of blocks) {
        const nx = b.x - Math.max(x0, Math.min(x1, b.x)), ny = b.y - Math.max(y0, Math.min(y1, b.y)), d = Math.sqrt(nx * nx + ny * ny)
        const into = (b.vx * nx + b.vy * ny) / (d || 1)
        if (d < r && into < 0) { b.vx -= (1 + cushion) * into * nx / d; b.vy -= (1 + cushion) * into * ny / d }
      }
    }
    for (const [i, a] of balls.entries()) for (const b of balls.slice(i + 1)) {
      if (a.gone || b.gone) continue
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy)
      if (d >= 2 * r) continue
      const nx = dx / d, ny = dy / d, into = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny, over = (2 * r - d) / 2
      a.x -= nx * over; a.y -= ny * over; b.x += nx * over; b.y += ny * over
      if (into <= 0) continue
      const p = into * (1 + bounce) / 2
      a.vx -= p * nx; a.vy -= p * ny; b.vx += p * nx; b.vy += p * ny
    }
    if (!moving) break
  }
  return { every, paths: balls.map(b => ({ path: b.path, sunk: b.gone })) }
}
