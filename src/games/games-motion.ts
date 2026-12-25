// Where the Games Room's hazards are, as the server tells it to everyone in a room.
import { gamesCycle } from './hazards.ts'
import type { GamesClock } from './hazards.ts'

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
