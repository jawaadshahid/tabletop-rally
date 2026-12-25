// Where the Bathroom's hazards are, as the server tells it to everyone in a room.
import { cycle } from './hazards.ts'
import type { BathroomClock, Splash } from './hazards.ts'

/** `clock` is the time, how long ago the toothpaste and the scales were set off, and how far the scales are down; then for each
 *  lily pad how long a slow car has been on it, and how far it is under. `splashes` are where cars went in, and how long ago. */
export type BathroomMotion = { clock: number[]; splashes?: [x: number, y: number, z: number, age: number][] }

const short = (value: number) => Math.round(value * 1000) / 1000
export const packBathroom = ({ clock: { time, squeezed, sprung, pressed, dips, under }, splashes }: { clock: BathroomClock; splashes: Splash[] }): BathroomMotion => ({
  clock: [time, squeezed, sprung, pressed, ...dips, ...under].map(short),
  ...(splashes.length && { splashes: splashes.map(({ x, y, z, age }) => [Math.round(x), Math.round(y), Math.round(z), short(age)]) }),
})

/** Part of the way from one report to the next. What has started again in between is shown as it was, never run backwards. */
export function bathroomBetween(from: BathroomMotion, to: BathroomMotion = from, part = 0): { clock: BathroomClock; splashes: Splash[] } {
  const a = from.clock, b = to.clock, passed = (b[0] - a[0] + cycle) % cycle, same = passed < 1
  const mix = (i: number) => same ? a[i] + (b[i] - a[i]) * part : a[i], on = (i: number) => b[i] > a[i] ? mix(i) : a[i]
  const pads = (a.length - 4) / 2, each = (first: number) => Array.from({ length: pads }, (_, i) => mix(first + i))
  const later = same ? passed * part : 0
  return {
    clock: { time: (a[0] + later) % cycle, squeezed: on(1), sprung: on(2), pressed: mix(3), dips: each(4), under: each(4 + pads) },
    splashes: (from.splashes ?? []).map(([x, y, z, age]) => ({ x, y, z, age: age + later })),
  }
}
