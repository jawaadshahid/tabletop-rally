// The home office preview: the Garage Shed's driving on this track's data, plus its own hazards.
import data from '../assets/office/office-track.json' with { type: 'json' }
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import { lightBooks } from '../garage/loose-books.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import type { Controls } from '../driving.ts'
import { officeCat } from './cat.ts'
import { officeHazards } from './hazards.ts'
import { officeLedges } from './ledges.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from './unstick.ts'
import type { OfficeHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it; `says` is what is on a key. */
export type OfficeShape = { n: string; c: string; g?: string; roof?: boolean; wet?: boolean; says?: string } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'board'; p: [number, number, number][]; t: number }
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point: it narrows on the bridges.
 *  `kinds` is what each edge is, left then right: T tape, H hard objects, D a drop (art/office/build-office.mjs). */
export const office = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; hazards: OfficeHazards
  /** Through the toy arch. */
  shortcut: { path: [number, number][]; half: number }
  /** The start line's laptop: its hinge runs from x0 to x1 at y, its keyboard comes forward to y1, and its lid is `high` and leans back at `lean` radians from flat. */
  laptop: { x0: number; x1: number; y: number; y1: number; z: number; high: number; lean: number }
  shapes: OfficeShape[]; parents: Record<string, string | undefined> }

/** `catSpot` keeps the cat in one of its places, to look at it there. */
export function officeSession(catSpot?: number) {
  const session = garageSession(office.track), shove = lightBooks(office.track, session.world), hazards = officeHazards(office.hazards, session.world), pet = officeCat(catSpot, session.world), ledges = officeLedges(office.shapes),
    unstick = officeUnstick(session), skips = routeRecovery(session, sample => office.edges[sample])
  const { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    shove([car])
    ledges.step([car], session.props)
    hazards.step([car])
    pet.step([car], session.state.laps)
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
  return { ...session, tick, hazards, skipped: skips.told, cat: pet.cat, startAt }
}
