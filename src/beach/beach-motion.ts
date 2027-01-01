// Where the Beach's hazards are, as the server tells it to everyone in a room.
import { beachCycle, gullEvery, squirtEvery, waveEvery } from './hazards.ts'
import type { BeachClock } from './hazards.ts'

/** The time; the ball's place off its path and its speed; which spot the clam squirts from and which before; and the same for
 *  where the gull pecks; then where the jellyfish is, and whom it has hold of, and how far
 *  it has gone after somebody. */
export type BeachMotion = number[]

export const packBeach = ({ time, ball, squirts, gull, jelly, held, creep }: BeachClock): BeachMotion =>
  [time, ball.x, ball.y, ball.vx, ball.vy, ...squirts, ...gull, jelly, held, creep].map(v => Math.round(v * 1000) / 1000)

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function beachBetween(from: BeachMotion, to: BeachMotion = from, part = 0): BeachClock {
  const passed = (to[0] - from[0] + beachCycle) % beachCycle, same = passed < 1
  const mix = (i: number) => same ? from[i] + (to[i] - from[i]) * part : from[i]
  // A ball that has been put back for a new round does not roll there.
  const rolled = Math.hypot(to[1] - from[1], to[2] - from[2]) < 90, ball = (i: number) => rolled ? mix(i) : from[i]
  const time = (from[0] + (same ? passed * part : 0)) % beachCycle
  // The clam and the gull are at their next spots from the very moment their turns begin.
  const of = (every: number) => Math.floor(time / every) === Math.floor(from[0] / every) ? from : to
  const clam = of(squirtEvery), bird = of(gullEvery), swell = of(waveEvery)
  return { time, ball: { x: ball(1), y: ball(2), vx: ball(3), vy: ball(4) }, squirts: [clam[5], clam[6]], gull: [bird[7], bird[8]], jelly: swell[9], held: from[10], creep: swell === from && to[9] === from[9] ? mix(11) : swell[11] }
}
