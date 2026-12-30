// Where the Living Room's hazards are, as the server tells it to everyone in a room.
import { bookEvery, emberEvery, livingCycle } from './hazards.ts'
import type { LivingClock } from './hazards.ts'

/** The time; which spot the ember is at and which it was at before; and the same for the book. One more if the vacuum is parked. */
export type LivingMotion = number[]

export const packLiving = ({ time, embers, books, parked }: LivingClock): LivingMotion => [Math.round(time * 1000) / 1000, ...embers, ...books, ...parked ? [1] : []]

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function livingBetween(from: LivingMotion, to: LivingMotion = from, part = 0): LivingClock {
  const passed = (to[0] - from[0] + livingCycle) % livingCycle, time = (from[0] + (passed < 1 ? passed * part : 0)) % livingCycle
  // An ember or a book is at its next spot from the very moment its turn begins.
  const of = (every: number) => Math.floor(time / every) === Math.floor(from[0] / every) ? from : to
  const fire = of(emberEvery), shelf = of(bookEvery)
  return { time, embers: [fire[1], fire[2]], books: [shelf[3], shelf[4]], ...from[5] ? { parked: true } : {} }
}
