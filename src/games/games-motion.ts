// Where the Games Room's hazards are, as the server tells it to everyone in a room.
import { gamesCycle } from './hazards.ts'
import type { GamesClock, PoolNow } from './hazards.ts'

/** The clock's time, how long ago the dominoes were set off, which blocks are loose this race, and how long ago each was driven on. */
export type GamesMotion = [time: number, toppled: number, seed: number, ...shaken: number[]]

const short = (value: number) => Math.round(value * 1000) / 1000
export const packGames = ({ time, toppled, seed, shaken }: GamesClock): GamesMotion => [short(time), short(toppled), seed, ...shaken.map(short)]

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function gamesBetween(from: GamesMotion, to: GamesMotion = from, part = 0): GamesClock {
  const same = to[2] === from[2], passed = (to[0] - from[0] + gamesCycle) % gamesCycle
  const on = (i: number) => same && to[i] > from[i] ? from[i] + (to[i] - from[i]) * part : from[i]
  return { time: (from[0] + (same && passed < 1 ? passed * part : 0)) % gamesCycle, toppled: on(1), seed: from[2], shaken: from.slice(3).map((_, i) => on(i + 3)) }
}

/** The campaign's pool balls: the cue, then each ball's place, or -1 for one that is down. */
export const packPool = ({ cue, balls }: PoolNow) => [cue.x, cue.y, cue.heading, cue.pull, Number(cue.shown), ...balls.flatMap(ball => ball ? [ball.x, ball.y] : [-1, -1])].map(short)
export function poolBetween(from: number[], to: number[] = from, part = 0): PoolNow {
  const on = (i: number) => from[i] + (Math.abs(to[i] - from[i]) < 40 ? (to[i] - from[i]) * part : 0), turn = to[2] - from[2]
  return { cue: { x: on(0), y: on(1), heading: from[2] + Math.atan2(Math.sin(turn), Math.cos(turn)) * part, pull: on(3), shown: !!from[4] },
    balls: Array.from({ length: (from.length - 5) / 2 }, (_, k) => { const i = 5 + 2 * k; return from[i] < 0 || to[i] < 0 ? undefined : { x: on(i), y: on(i + 1), vx: to[i] - from[i], vy: to[i + 1] - from[i + 1] } }) }
}
