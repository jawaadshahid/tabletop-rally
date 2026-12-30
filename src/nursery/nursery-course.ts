// The Nursery preview: the Garage Shed's driving on this track's data (art/nursery/build-nursery.mjs).
import data from '../assets/nursery/nursery-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import { lightBooks } from '../garage/loose-books.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { nurseryHazards } from './hazards.ts'
import { nurseryRescue } from './rescue.ts'
import type { NurseryHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type NurseryShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  H hard objects, W a low wall, D a drop, O open. `shortcut` is the way over the bouncer. */
const drawn = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: NurseryShape[]
  shortcut: { path: [number, number][]; half: number }; hazards: NurseryHazards }
// What a thing sounds like when a car runs into it goes by words in its name (garage/impacts.ts): each gets the word for what it is
// made of. Foam, bedding and soft toys thud, wood knocks, a book slaps, and the rest is hollow plastic.
const sounds: [RegExp, string][] = [[/^Wall/, ''], [/^(Foam|Mattress|Bolster|Nappy|Muslins|Rabbit|Pouffe|Hump|Bouncer|Wedge|Tunnel)/, '.cloth'], [/book/i, '.Clutter.box'],
  [/^(Bed rail|Crib post|Daybed post|Toy chest|Changing table|Rocking horse|House|Doll|Alphabet block|Letter block|Shortcut post|Climb|Laundry)/, '.crate']]
const heard = <T extends { name?: string }>(thing: T): T => thing.name === undefined ? thing : { ...thing, name: thing.name + (sounds.find(([made]) => made.test(thing.name!))?.[1] ?? '.jar') }
/** The name a thing has in the artwork. */
export const shownAs = (name: string) => name.replace(/\.(cloth|Clutter\.box|crate|jar)$/, '')
export const nursery = { ...drawn, track: { ...drawn.track, colliders: drawn.track.colliders.map(heard), loose: drawn.track.loose.map(heard) } }

/** `seed` is what the baby's day comes from. */
export function nurserySession(seed = 1) {
  const session = garageSession(nursery.track), shove = lightBooks(nursery.track, session.world), rescue = nurseryRescue(session, sample => nursery.edges[sample]), skips = routeRecovery(session, sample => nursery.edges[sample]), hazards = nurseryHazards(nursery.hazards, seed, session.world)
  const { car } = session.state
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    shove([car])
    hazards.step([car])
    rescue.step(controls)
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
