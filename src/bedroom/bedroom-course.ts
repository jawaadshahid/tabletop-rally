// The Bedroom: the Garage Shed's driving on this track's data (art/bedroom/build-bedroom.mjs).
import data from '../assets/bedroom/bedroom-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import { lightBooks } from '../garage/loose-books.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { bedroomHazards } from './hazards.ts'
import { bedroomRescue } from './rescue.ts'
import type { BedroomHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type BedroomShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  T tape, H hard objects, W a low wall, D a drop, O open. */
const drawn = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: BedroomShape[]; hazards: BedroomHazards }
// What a thing sounds like when a car runs into it goes by words in its name (garage/impacts.ts): each gets the word for what it is
// made of. Bedding, clothes and bags thud, wood and the door knock, books and card slap, cans ring, and the rest is hollow plastic.
const sounds: [RegExp, string][] = [[/^Wall/, ''], [/^(Pillow|Second pillow|Bolster|Beanbag|Clothes heap|Hoodie|Backpack|Sports bag|Laundry|Trainer|Football|Tennis ball|Foam die|Rubber duck|Sock ball)/, '.cloth'], [/^(Paper cup|Tape roll)/, '.Clutter.box'], [/book|Paperback|Pizza|Shoe box/i, '.Clutter.box'],
  [/^(Wardrobe|Desk|Bed|Headboard|Bedside table|Bookcase|Longboard|Guitar|Storage)/, '.crate'], [/can|Dumbbell|Bin|lamp/i, '.tin']]
const heard = <T extends { name?: string }>(thing: T): T => thing.name === undefined ? thing : { ...thing, name: thing.name + (sounds.find(([made]) => made.test(thing.name!))?.[1] ?? '.jar') }
/** The name a thing has in the artwork. */
export const shownAs = (name: string) => name.replace(/\.(cloth|Clutter\.box|crate|tin|jar)$/, '')
export const bedroom = { ...drawn, track: { ...drawn.track, colliders: drawn.track.colliders.map(heard), loose: drawn.track.loose.map(heard) } }

/** `seed` is what the sleeper's night comes from. */
export function bedroomSession(seed = 1) {
  const session = garageSession(bedroom.track), shove = lightBooks(bedroom.track, session.world), rescue = bedroomRescue(session), skips = routeRecovery(session, sample => bedroom.edges[sample])
  // They make the duvet the ground on the bed, for this session's own world and road.
  const hazards = bedroomHazards(bedroom.hazards, seed, session.world, session.course)
  const { car } = session.state
  hazards.follow(session)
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
