// Where the Nursery's hazards are, as the server tells it to everyone in a room. The time and a seed say what nearly all of it is
// doing, the baby too (baby.ts); only the popped bubbles, the lullabies and the cars being carried are up to the drivers.
import type { GarageCar } from '../garage/garage-physics.ts'
import type { nurseryHazards, NurseryClock, NurseryRide } from './hazards.ts'
import { nursery } from './nursery-course.ts'

/** `popped` has a bit for each bubble; after it, when the last two lullabies began. `rides` says for each driver being carried by what: -1 a bubble, or which of the baby's spots its hand is at. */
export type NurseryMotion = { clock: [time: number, seed: number, popped: number, ...lulls: number[]]; rides?: Record<number, number> }

const { bubbles, baby } = nursery.hazards
type Hazards = Pick<ReturnType<typeof nurseryHazards>, 'clock' | 'carried'>

export function packNursery({ clock: { time, seed, popped, lulls }, carried }: Hazards, drivers: Iterable<readonly [number, { car: GarageCar }]>): NurseryMotion {
  const rides: Record<number, number> = {}
  for (const [slot, { car }] of drivers) {
    const ride = carried(car)
    if (ride) rides[slot] = ride.spot ? baby.spots.indexOf(ride.spot) : -1
  }
  return { clock: [Math.round(time * 1000) / 1000, seed, popped.reduce((bits, gone, i) => bits | Number(gone) << i, 0), ...lulls], ...(Object.keys(rides).length && { rides }) }
}

/** Part of the way from one report to the next. A new race starts its clock again, and that is never run backwards to. */
export function nurseryBetween(from: NurseryMotion, to: NurseryMotion = from, part = 0): { clock: NurseryClock; rides: (NurseryRide | undefined)[] } {
  const [time, seed, popped, ...lulls] = from.clock, [later, next] = to.clock, rides: (NurseryRide | undefined)[] = []
  for (const [slot, spot] of Object.entries(from.rides ?? {})) rides[Number(slot)] = spot < 0 ? { by: 'bubble' } : { by: 'hand', spot: baby.spots[spot] }
  return { clock: { time: next === seed && later > time ? time + (later - time) * part : time, seed, popped: bubbles.rows.map((_, i) => !!(popped >> i & 1)), lulls }, rides }
}
