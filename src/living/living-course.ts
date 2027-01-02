// The Living Room: the Garage Shed's driving on this track's data (art/living/build-living.mjs), plus its own hazards.
import data from '../assets/living/living-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import { lightBooks } from '../garage/loose-books.ts'
import type { GarageTrack, GarageZone } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'
import { livingHazards } from './hazards.ts'
import type { LivingHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing in the layout. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type LivingShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right: H hard
 *  objects, T tape, which a car may cross, D a drop, W furniture. `clears` are the places where a group is see-through whatever hides
 *  the car. `shortcut` is the way on to the armchair's footrest, and where it throws a car. */
export const living = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: LivingShape[]; hazards: LivingHazards
  clears: (GarageZone & { g: string })[]; shortcut: { path: [number, number, number][]; half: number } }

/** `calm` leaves the hazards out, to try the layout by itself. */
export function livingSession(calm = false, random = Math.random) {
  const session = garageSession(living.track), shove = lightBooks(living.track, session.world), hazards = livingHazards(living.hazards, session.world, session.props, random),
    unstick = officeUnstick(session), skips = routeRecovery(session, sample => living.edges[sample])
  const { car } = session.state
  hazards.follow(session)
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    shove([car])
    if (!calm) hazards.step([car])
    unstick.step(controls)
    skips.step()
    return fraction
  }
  /** Puts the car on the road this far round the lap, 0 to 1. */
  function startAt(part: number) {
    const { course, state } = session, sample = (course.finishSample + part * course.n) % course.n, p = course.pose(sample)
    Object.assign(car, garageCar(session.world, p.x, p.y, p.heading, p.z))
    state.sample = sample
    skips.reset(sample)
  }
  return { ...session, tick, hazards, skipped: skips.told, startAt }
}
