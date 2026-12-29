// Where the Supermarket's hazards are, as the server tells it to everyone in a room.
import { lidEvery, shopCycle } from './hazards.ts'
import type { SupermarketClock } from './hazards.ts'

/** The time; which freezer lid is having its turn, and which had the turn before. */
export type SupermarketMotion = number[]

export const packSupermarket = ({ time, lids }: SupermarketClock): SupermarketMotion => [Math.round(time * 1000) / 1000, ...lids]

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function supermarketBetween(from: SupermarketMotion, to: SupermarketMotion = from, part = 0): SupermarketClock {
  const passed = (to[0] - from[0] + shopCycle) % shopCycle, time = (from[0] + (passed < 1 ? passed * part : 0)) % shopCycle
  // A lid has its turn from the very moment that turn begins.
  const freezer = Math.floor(time / lidEvery) === Math.floor(from[0] / lidEvery) ? from : to
  return { time, lids: [freezer[1], freezer[2]] }
}
