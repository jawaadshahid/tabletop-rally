// Where the Bedroom's hazards are, as the server tells it to everyone in a room. The time and a seed say what nearly all of it is
// doing, the sleeper too (sleeper.ts); only the hamster's ball, the wardrobe's door and the dust are up to the drivers.
import type { BedroomClock } from './hazards.ts'

/** The time, the seed, how far the door stands open, how far the ball is off its path and how fast that changes, and a bit for each ball of dust that is gone. */
export type BedroomMotion = { clock: [time: number, seed: number, door: number, x: number, y: number, vx: number, vy: number, dust: number] }

const round = (v: number, to = 100) => Math.round(v * to) / to

export function packBedroom({ time, seed, door, ball, dust }: BedroomClock): BedroomMotion {
  return { clock: [round(time, 1000), seed, round(door, 1000), round(ball.x), round(ball.y), round(ball.vx), round(ball.vy), dust.reduce((bits, gone, i) => bits | Number(gone) << i, 0)] }
}

/** Part of the way from one report to the next. A new race starts its clock again, and that is never run backwards to. */
export function bedroomBetween(from: BedroomMotion, to: BedroomMotion = from, part = 0, balls = 5): BedroomClock {
  const [time, seed, door, x, y, vx, vy, dust] = from.clock, [later, next, doorNext, nx, ny] = to.clock, on = next === seed && later > time ? part : 0
  const mix = (a: number, b: number) => a + (b - a) * on
  return { time: mix(time, later), seed, door: mix(door, doorNext), ball: { x: mix(x, nx), y: mix(y, ny), vx, vy }, dust: Array.from({ length: balls }, (_, i) => !!(dust >> i & 1)) }
}
