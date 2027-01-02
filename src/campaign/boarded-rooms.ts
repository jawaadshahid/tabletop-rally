// The Kitchen's, the Supermarket's and the Beach's races on an event's own road: as their servers run them (server/kitchen-race.ts, supermarket-race.ts),
// with everything in the room moving, but for who helps a car that is off the road. That is the campaign's own business (on-boards.ts).
import { trackRace } from '../../server/garage-race.ts'
import type { Extras, Laid } from '../../server/garage-race.ts'
import { fixedStep } from '../driving.ts'
import { beach } from '../beach/beach-course.ts'
import { packBeach } from '../beach/beach-motion.ts'
import { beachHazards } from '../beach/hazards.ts'
import { lightBooks } from '../garage/loose-books.ts'
import { kitchenHazards } from '../kitchen/hazards.ts'
import { kitchen } from '../kitchen/kitchen-course.ts'
import { packKitchen } from '../kitchen/kitchen-motion.ts'
import { supermarketHazards } from '../supermarket/hazards.ts'
import { supermarket } from '../supermarket/supermarket-course.ts'
import { packSupermarket } from '../supermarket/supermarket-motion.ts'

type Help = ReturnType<Extras>['driver']
export const boardedKitchen = ({ track, edges }: Laid, help: Help) => trackRace(track, ({ world, props }) => {
  const hazards = kitchenHazards(kitchen.hazards, world, props)
  return { step: cars => hazards.step(cars), driver(session) { hazards.settle(); return help(session) }, clear: () => true, moving: true, state: () => ({ kitchen: packKitchen(hazards.clock), noToaster: true }) }
}, sample => edges[sample])

/** `seed` makes the same freezer lids open each time. */
export const boardedSupermarket = (seed: number, { track, edges }: Laid, help: Help) => trackRace(track, ({ world, props }) => {
  let r = seed * 7919 + 13
  const hazards = supermarketHazards(supermarket.hazards, world, props, () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296)
  return { step: cars => hazards.step(cars), driver(session) { hazards.settle(); return help(session) }, clear: () => true, moving: true, state: () => ({ supermarket: packSupermarket(hazards.clock) }) }
}, sample => edges[sample])

export const boardedBeach = (seed: number, { track, edges }: Laid, help: Help) => trackRace(track, ({ world }) => {
  let r = seed * 7919 + 13
  const hazards = beachHazards(beach.hazards, world, () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296), shove = lightBooks(beach.track, world)
  // As on its server, the sea, the crab and the rest wait for the start, and run on a little after the end.
  let left = 0
  return { step(cars, busy) { shove(cars); left = busy ? 4 : Math.max(0, left - fixedStep); if (left) hazards.step(cars) }, driver(session) { hazards.settle(); return help(session) }, clear: () => true, moving: true,
    state: drivers => ({ beach: packBeach({ ...hazards.clock, held: [...drivers].reduce((bits, [slot, { car }]) => car.caught ? bits | 1 << slot : bits, 0) }) }) }
}, sample => edges[sample])
