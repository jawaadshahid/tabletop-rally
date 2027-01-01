// The Beach: the Garage Shed's driving on this track's data (art/beach/build-beach.mjs), plus its own hazards.
import data from '../assets/beach/beach-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import { lightBooks } from '../garage/loose-books.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'
import { beachHazards } from './hazards.ts'
import type { BeachHazards } from './hazards.ts'

type Spot = { x: number; y: number; z: number }
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right: T a line
 *  drawn in the sand, which a car may cross, H a row of things, D a drop, O open. `plan` says where the sea, the sandcastle, the
 *  pools, the dug hole and the towel are, for whatever draws them. */
export const beach = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; hazards: BeachHazards
  plan: { tide: { low: number; high: number }; dryTo: number; castle: Spot & { wall: number; mound: number; moat: number }; pools: (Spot & { rx: number; ry: number })[]; hole: Spot & { r: number }; towel: [number, number, number, number] } }

/** Inside the sandcastle's walls: a car may go round the keep either way, though the road is drawn round the one side. */
export const inCastle = ({ x, y, z }: Spot) => Math.hypot(x - beach.plan.castle.x, y - beach.plan.castle.y) < beach.plan.castle.wall && Math.abs(z - beach.plan.castle.z) < 20

/** `calm` leaves the hazards out, to try the layout by itself. */
export function beachSession(calm = false, random = Math.random) {
  const session = garageSession(beach.track), shove = lightBooks(beach.track, session.world), hazards = beachHazards(beach.hazards, session.world, random),
    unstick = officeUnstick(session), skips = routeRecovery(session, sample => beach.edges[sample])
  const { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    shove([car])
    if (!calm) hazards.step([car])
    hazards.clock.held = car.caught ? 1 : 0
    unstick.step(controls)
    skips.step()
    if (inCastle(car)) session.state.lost = false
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
