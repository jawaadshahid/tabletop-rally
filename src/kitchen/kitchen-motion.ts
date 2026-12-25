// Where the Kitchen's hazards are, as the server tells it to everyone in a room.
import { kitchenCycle } from './hazards.ts'
import type { KitchenClock } from './hazards.ts'

/** The time, and how far the rolling pin has rolled; then x and y of each puddle the ice left. */
export type KitchenMotion = number[]

const short = (value: number) => Math.round(value * 1000) / 1000
export const packKitchen = ({ time, pin, wet }: KitchenClock): KitchenMotion => [short(time), short(pin), ...wet.flat()]

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function kitchenBetween(from: KitchenMotion, to: KitchenMotion = from, part = 0): KitchenClock {
  const passed = (to[0] - from[0] + kitchenCycle) % kitchenCycle
  return {
    time: (from[0] + (passed < 1 ? passed * part : 0)) % kitchenCycle,
    pin: from[1] + (passed < 1 ? (to[1] - from[1]) * part : 0),
    wet: Array.from({ length: (from.length - 2) / 2 }, (_, i) => [from[2 + 2 * i], from[3 + 2 * i]]),
  }
}
