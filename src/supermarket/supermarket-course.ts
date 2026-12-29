// The Supermarket: the Garage Shed's driving on this track's data (art/supermarket/build-supermarket.mjs), plus its own hazards.
import data from '../assets/supermarket/supermarket-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import type { GarageTrack, GarageZone } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'
import { supermarketHazards } from './hazards.ts'
import type { SupermarketHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing in the layout. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type SupermarketShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right: T tape,
 *  which a car may cross, D a drop, W a fixture. `clears` are the places where a group is see-through whatever hides
 *  the car. */
export const supermarket = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: SupermarketShape[]; hazards: SupermarketHazards
  clears: (GarageZone & { g: string })[] }

/** `calm` leaves the hazards out, to try the layout by itself. */
export function supermarketSession(calm = false, random = Math.random) {
  const session = garageSession(supermarket.track), hazards = supermarketHazards(supermarket.hazards, session.world, session.props, random),
    unstick = officeUnstick(session), skips = routeRecovery(session, sample => supermarket.edges[sample])
  const { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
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
