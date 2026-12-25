// Where the Kitchen's hazards are, as the server tells it to everyone in a room.
import { kitchenCycle } from './hazards.ts'
import type { KitchenClock } from './hazards.ts'

/** The time, how long ago the bottle was driven over and which way it squirted, how far the rolling pin has rolled; then x and y of each puddle the ice left. */
export type KitchenMotion = number[]

const short = (value: number) => Math.round(value * 1000) / 1000
export const packKitchen = ({ time, squirted, aim, pin, wet }: KitchenClock): KitchenMotion => [short(time), short(squirted), aim, short(pin), ...wet.flat()]

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function kitchenBetween(from: KitchenMotion, to: KitchenMotion = from, part = 0): KitchenClock {
  const passed = (to[0] - from[0] + kitchenCycle) % kitchenCycle
  return {
    time: (from[0] + (passed < 1 ? passed * part : 0)) % kitchenCycle, squirted: to[1] > from[1] ? from[1] + (to[1] - from[1]) * part : from[1], aim: from[2],
    pin: from[3] + (passed < 1 ? (to[3] - from[3]) * part : 0),
    wet: Array.from({ length: (from.length - 4) / 2 }, (_, i) => [from[4 + 2 * i], from[5 + 2 * i]]),
  }
}
