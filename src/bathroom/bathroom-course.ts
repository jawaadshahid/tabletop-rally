// The Bathroom: the Garage Shed's driving on this track's data (art/bathroom/build-bathroom.mjs).
import data from '../assets/bathroom/bathroom-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { bathroomHazards } from './hazards.ts'
import type { BathroomHazards } from './hazards.ts'
import { officeUnstick } from '../office/unstick.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type BathroomShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  T tape, R the edge of the bath mat, H hard objects, D a drop, O open. `shortcut` runs over the bathroom scales. */
export const bathroom = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: BathroomShape[]
  shortcut: { path: [number, number][]; half: number }
  hazards: BathroomHazards; pools: { n: string; p: [number, number, number][] }[]; loo: { hole: [number, number]; pool: [number, number, number] } }

const offFloor = 14                      // units up: higher than anything that lies on the floor

export function bathroomSession() {
  const session = garageSession(bathroom.track), unstick = officeUnstick(session), skips = routeRecovery(session, sample => bathroom.edges[sample])
  const hazards = bathroomHazards(bathroom.hazards, session.world), { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    // Up off the floor there is nowhere to stand that is not the track: both ways round the toilet seat, the whole of the vanity.
    if (car.z > offFloor) session.state.lost = false
    hazards.step([car], session.props)
    unstick.step(controls)
    skips.step()
    return fraction
  }
  /** Puts the car on the road this far round the lap, 0 to 1. */
  function startAt(part: number) {
    const { course, state } = session, sample = (course.finishSample + part * course.n) % course.n, p = course.pose(sample)
    session.recoverNear(sample)                    // so that a car which goes wrong at once is put back close behind
    Object.assign(car, garageCar(session.world, p.x, p.y, p.heading, p.z))
    state.sample = sample
    skips.reset(sample)
  }
  return { ...session, tick, hazards, skipped: skips.told, startAt }
}
