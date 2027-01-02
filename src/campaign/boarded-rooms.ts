// The rooms' races for the campaign, on their own road or an event's: as their servers run them (server/kitchen-race.ts and the rest),
// with everything in the room moving, but for who helps a car that is off the road. That is the campaign's own business (on-boards.ts).
import { trackRace } from '../../server/garage-race.ts'
import type { Extras, Laid } from '../../server/garage-race.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import { bathroom } from '../bathroom/bathroom-course.ts'
import { beach } from '../beach/beach-course.ts'
import { packBeach } from '../beach/beach-motion.ts'
import { beachHazards } from '../beach/hazards.ts'
import { garden } from '../garden/garden-course.ts'
import { packGarden } from '../garden/garden-motion.ts'
import { gardenHazards, hazardFree } from '../garden/hazards.ts'
import { gardenUnstick } from '../garden/unstick.ts'
import { ballReturn, games } from '../games/games-course.ts'
import { packGames } from '../games/games-motion.ts'
import { gamesHazards, toppleAgain } from '../games/hazards.ts'
import { track as shed } from '../garage/garage-course.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import { vacuumAt } from '../garage/gym.ts'
import { lightBooks } from '../garage/loose-books.ts'
import { kitchenHazards } from '../kitchen/hazards.ts'
import { kitchen } from '../kitchen/kitchen-course.ts'
import { packKitchen } from '../kitchen/kitchen-motion.ts'
import { livingHazards } from '../living/hazards.ts'
import { living } from '../living/living-course.ts'
import { packLiving } from '../living/living-motion.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { officeCat } from '../office/cat.ts'
import { officeHazards } from '../office/hazards.ts'
import { officeLedges } from '../office/ledges.ts'
import { office } from '../office/office-course.ts'
import { packOffice } from '../office/office-motion.ts'
import { officeUnstick } from '../office/unstick.ts'
import { idleControls } from '../room-protocol.ts'
import type { CourseId } from '../route.ts'
import { onBoards } from './on-boards.ts'
import { lidAt, supermarketHazards } from '../supermarket/hazards.ts'
import { supermarket } from '../supermarket/supermarket-course.ts'
import { packSupermarket } from '../supermarket/supermarket-motion.ts'

/** Who helps a car, and `since`: s since it was last put back after a fall. */
type Help = (...session: Parameters<ReturnType<Extras>['driver']>) => ReturnType<ReturnType<Extras>['driver']> & { since?: number }
export const boardedKitchen = ({ track, edges }: Laid, help: Help, noToaster = true) => trackRace(track, ({ world, props }) => {
  const hazards = kitchenHazards(kitchen.hazards, world, props)
  return { step: cars => hazards.step(cars), driver(session) { hazards.settle(); return help(session) }, clear: () => true, moving: true, state: () => ({ kitchen: packKitchen(hazards.clock), ...noToaster && { noToaster } }) }
}, sample => edges[sample])

/** s that no freezer lid opens for a car that has just been put back: long enough to be over them. One that is
 *  open already is shut as the car is put back, unless others are driving: one of them may be on it. */
const lidsWait = 4
/** `seed` makes the same freezer lids open each time. */
export const boardedSupermarket = (seed: number, { track, edges }: Laid, help: Help) => trackRace(track, ({ world, props }) => {
  let r = seed * 7919 + 13
  const hazards = supermarketHazards(supermarket.hazards, world, props, () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296)
  let wait = 0, drivers = 0
  return { step(cars) {
    const { clock } = hazards
    wait = Math.max(0, wait - fixedStep)
    if (wait && (drivers === 1 || !lidAt(clock.time).open)) clock.lids = [-1, clock.lids[1]]
    hazards.step(cars)
  }, driver(session) {
    hazards.settle()
    drivers++
    const helped = help(session)
    return { step(controls) { helped.step(controls); if (helped.since === 0) wait = lidsWait } }
  }, clear: () => true, moving: true, state: () => ({ supermarket: packSupermarket(hazards.clock) }) }
}, sample => edges[sample])

export const boardedBeach = (seed: number, { track, edges }: Laid, help: Help) => trackRace(track, ({ world }) => {
  let r = seed * 7919 + 13
  const hazards = beachHazards(beach.hazards, world, () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296), shove = lightBooks(beach.track, world)
  // As on its server, the sea, the crab and the rest wait for the start, and run on a little after the end.
  let left = 0
  return { step(cars, busy) { shove(cars); left = busy ? 4 : Math.max(0, left - fixedStep); if (left) hazards.step(cars) }, driver(session) { hazards.settle(); return help(session) }, clear: () => true, moving: true,
    state: drivers => ({ beach: packBeach({ ...hazards.clock, held: [...drivers].reduce((bits, [slot, { car }]) => car.caught ? bits | 1 << slot : bits, 0) }) }) }
}, sample => edges[sample])

// ---------------------------------------------------------------- the rooms' own roads
/** Each room's short cut, which leaves the road for a while and is no fall: its line, and how far to the side of that a car may be. */
const cuts: Partial<Record<CourseId, { path: readonly (readonly number[])[]; half: number }>> = { bathroom: bathroom.shortcut, desk: office.shortcut, games: games.chute, living: living.shortcut, kitchen: kitchen.shortcut, garden: garden.shortcut, nursery: nursery.shortcut }
/** units: how much wider than that it may be, and how far over or under the line, where that says how high it is. */
const beyond = 40, over = 70
/** Is this car on the room's short cut? */
export function onCut(room: CourseId, { x, y, z }: { x: number; y: number; z: number }) {
  const cut = cuts[room]
  return !!cut && cut.path.slice(1).some((b, i) => {
    const a = cut.path[i], dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k) < cut.half + beyond && (a[2] === undefined || Math.abs(z - a[2] - (b[2] - a[2]) * k) < over)
  })
}
type Session = Parameters<Help>[0]
/** In a room's own race a car is helped as the room's server helps it, and besides that put back on a raised stretch that it has come off. */
export const roaming = (room: CourseId, edges: readonly number[] | undefined, own: (session: Session) => { step(controls: Parameters<ReturnType<Help>['step']>[0]): unknown } = officeUnstick, more: Parameters<typeof onBoards>[1] = {}) =>
  (session: Session) => onBoards(session, { edges, roams: true, own: own(session), aside: (car: GarageCar) => onCut(room, car), ...more })

const dice = (seed: number) => { let r = seed; return () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296 }
/** `since` is how many seconds of the garden's clock have gone by as it starts. */
export const boardedGarden = (seed: number, { track, edges }: Laid, help: Help, since = 0) => trackRace(track, ({ world, course }) => {
  const hazards = gardenHazards(garden.hazards, world, course, garden.edges, dice(seed >>> 0))
  hazards.clock.time = since
  return { step: cars => hazards.step(cars), driver(session) { hazards.settle(); return help(session) }, moving: true,
    // Where a car may start, as on the server: the finale begins part of the way round.
    clear(car) { const spot = course.locate(car.x, car.y, car.z); return spot.score < garden.edges[Math.floor(spot.sample)] - 12 && hazardFree(garden.hazards, course, car) }, state: () => ({ garden: packGarden(hazards.clock) }) }
}, sample => edges[sample])
const boardedOffice = (help: Help) => trackRace(office.track, ({ world, props }) => {
  const hazards = officeHazards(office.hazards, world), pet = officeCat(undefined, world), ledges = officeLedges(office.shapes), shove = lightBooks(office.track, world)
  return { step(cars, _busy, laps) { shove(cars); ledges.step(cars, props); hazards.step(cars); pet.step(cars, laps) }, driver: help, clear: () => true, moving: true, state: () => ({ office: packOffice({ clock: hazards.clock, cat: pet.cat }) }) }
}, sample => office.edges[sample])
const boardedGames = (seed: number, help: Help) => trackRace(games.track, ({ world, props }) => {
  const hazards = gamesHazards(games.hazards, world, seed, props), shove = lightBooks(games.track, world)
  return { step(cars) { shove(cars); hazards.step(cars) }, clear: () => true, moving: true, state: () => ({ games: packGames(hazards.clock) }), driver(session) {
    hazards.clock.shaken.fill(99)
    hazards.clock.toppled = toppleAgain
    const helped = help(session), sink = ballReturn(session)
    return { step(controls) { sink(); helped.step(controls) } }
  } }
}, sample => games.edges[sample])
const boardedLiving = (seed: number, help: Help) => trackRace(living.track, ({ world, props }) => {
  const hazards = livingHazards(living.hazards, world, props, dice(seed * 7919 + 13)), shove = lightBooks(living.track, world)
  return { step(cars) { shove(cars); hazards.step(cars) }, driver(session) { hazards.settle(); hazards.follow(session); return help(session) }, clear: () => true, moving: true, state: () => ({ living: packLiving(hazards.clock) }) }
}, sample => living.edges[sample])
/** In the Garage a rival is helped by events.ts. */
const unaided = () => ({ step() {} })
/** And the player's jammed car as a person's is in the Garage's race online (server/garage-race.ts): only gas and boost count as trying, a
 *  pause begins the count again, and so does being put back by anything else. Not on the treadmill, nor in the shop vacuum's pull. */
const pause = .75
const jammed = ({ world }: Parameters<Extras>[0]) => (session: Session) => {
  const { state, course: { n } } = session, { car } = state
  const unstick = officeUnstick({ ...session, recover() {
    // Never further on than where it is jammed, when it has backed in there.
    const was = state.sample
    session.recover()
    const on = ((state.sample - was) % n + n) % n
    if (on > 1 && on < n / 2) session.recoverNear(was)
  } })
  const held = () => state.surface === 'treadmill' || !!world.gym && vacuumAt(world.gymClock).pull > 0 &&
    Math.hypot(car.x - world.gym.vacuum.mouth[0], car.y - world.gym.vacuum.mouth[1]) < world.gym.vacuum.reach
  let still = 0, seen = state.recoveries
  return { step(controls: Controls) {
    still = controls.gas || controls.brake || controls.boost ? 0 : still + fixedStep
    if (still > pause || seen !== state.recoveries) unstick.rest()
    else if (!held()) unstick.step(controls.brake ? idleControls : controls)
    seen = state.recoveries
  } }
}
/** How the cars in a room's race are helped: on this road, by the room's own help and by what the campaign does besides (`roaming`). `mine`
 *  is for the player's car, where the room helps that in another way. */
type Afloor = (edges: readonly number[] | undefined, own?: Parameters<typeof roaming>[2], more?: Parameters<typeof roaming>[3], mine?: Parameters<typeof roaming>[2]) => Help
/** The races that the campaign runs on the rooms' own roads, but for the two rooms and the Bathroom that events.ts runs itself, and the Beach. */
export const boardedRaces = {
  desk: (_, afloor) => boardedOffice(afloor(office.edges)),
  games: (seed, afloor) => boardedGames(seed, afloor(games.edges)),
  living: (seed, afloor) => boardedLiving(seed, afloor(living.edges)),
  kitchen: (_, afloor) => boardedKitchen(kitchen, afloor(kitchen.edges), false),
  garage: (_, afloor) => trackRace(shed, scene => ({ step() {}, clear: () => true, moving: true, state: () => ({}), driver: afloor(undefined, unaided, undefined, jammed(scene)) })),
  garden: (seed, afloor) => boardedGarden(seed, garden, afloor(garden.edges, gardenUnstick)),
  supermarket: (seed, afloor) => boardedSupermarket(seed, supermarket, afloor(supermarket.edges)),
} satisfies Partial<Record<CourseId, (seed: number, afloor: Afloor) => ReturnType<typeof trackRace>>>
