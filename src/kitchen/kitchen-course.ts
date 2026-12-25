// The Kitchen: the Garage Shed's driving on this track's data (art/kitchen/build-kitchen.mjs).
import data from '../assets/kitchen/kitchen-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import type { GarageTrack, GarageZone } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'
import { kitchenHazards } from './hazards.ts'
import type { KitchenHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type KitchenShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  H hard objects, T tape, which a car may cross, D a drop, W the wall behind a worktop, O the hob's flames. `clears` are the places where a group is see-through whatever hides the car. */
export const kitchen = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: KitchenShape[]; hazards: KitchenHazards
  clears: (GarageZone & { g: string })[]; shortcut: { path: [number, number, number][]; half: number } }

/** `calm` leaves the hazards out, to try the layout by itself. */
export function kitchenSession(calm = false) {
  const session = garageSession(kitchen.track), hazards = kitchenHazards(kitchen.hazards, session.world, session.props),
    unstick = officeUnstick(session), skips = routeRecovery(session, sample => kitchen.edges[sample])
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
