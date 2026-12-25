// The Garden preview: the Garage Shed's driving on this track's data (art/garden/build-garden.mjs), plus its own hazards.
import data from '../assets/garden/garden-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'
import { gardenHazards } from './hazards.ts'
import type { GardenHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type GardenShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  H hard objects, W a wall, D a drop, O open. `shortcut` runs over the seesaw and through the air to a bough;
 *  `pocket` is the bit of lawn (round spots: x, y, radius) where a car comes down that was not thrown. */
export const garden = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: GardenShape[]; hazards: GardenHazards
  shortcut: { path: [number, number, number][]; half: number; pocket: [number, number, number][] } }

export function gardenSession() {
  const session = garageSession(garden.track), hazards = gardenHazards(garden.hazards, session.world, session.course, garden.edges), unstick = officeUnstick(session), skips = routeRecovery(session, sample => garden.edges[sample])
  const { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    hazards.step([car])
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
