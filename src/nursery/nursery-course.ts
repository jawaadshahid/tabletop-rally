// The Nursery preview: the Garage Shed's driving on this track's data (art/nursery/build-nursery.mjs).
import data from '../assets/nursery/nursery-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type NurseryShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  H hard objects, W a low wall, D a drop, O open. `shortcut` is the way over the bouncer, `pit` the ball pit. */
export const nursery = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: NurseryShape[]
  shortcut: { path: [number, number][]; half: number }; pit: { x: number; y: number; radius: number } }

export function nurserySession() {
  const session = garageSession(nursery.track), unstick = officeUnstick(session), skips = routeRecovery(session, sample => nursery.edges[sample])
  const { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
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
  return { ...session, tick, skipped: skips.told, startAt }
}
