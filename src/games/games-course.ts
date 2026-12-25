// The Games Room preview: the Garage Shed's driving on this track's data (art/games/build-games.mjs), plus its own hazards.
import data from '../assets/games/games-track.json' with { type: 'json' }
import type { Controls } from '../driving.ts'
import { garageCar, garageSession } from '../garage/garage-physics.ts'
import type { GarageTrack } from '../garage/garage-physics.ts'
import { routeRecovery } from '../garage/route-recovery.ts'
import { officeUnstick } from '../office/unstick.ts'
import { gamesHazards } from './hazards.ts'
import type { GamesHazards } from './hazards.ts'

type Box = { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }
/** One plain coloured thing to draw. `g` is what it fades with when it hides the car; `roof` marks the shapes that hide it. */
export type GamesShape = { n: string; c: string; g?: string; roof?: boolean } & (
  | { k: 'box' } & Box
  | { k: 'can' } & Box
  | { k: 'sheet'; p: [number, number, number][] })
/** `edges` is how far the road's edge lies from its middle at each point. `kinds` is what each edge is, left then right:
 *  H hard objects, D a drop, O open. `chute` is the marble run, the shortcut. */
export const games = data as unknown as { track: GarageTrack; edges: number[]; kinds: string[]; shapes: GamesShape[]; hazards: GamesHazards
  chute: { path: [number, number, number][]; half: number }; holes: { x: number; y: number; z: number; radius: number }[] }

/** `seed` picks which of the bridge's blocks are loose. */
export function gamesSession(seed = 1) {
  const session = garageSession(games.track), hazards = gamesHazards(games.hazards, session.world, seed), unstick = officeUnstick(session), skips = routeRecovery(session, sample => games.edges[sample])
  const { car } = session.state, { pool } = games.hazards
  let sunk = false
  /** A car that goes down a pocket rolls out of the ball return: back at the start of the pool table. */
  function ballReturn() {
    if (car.phase === 'crashed') sunk ||= car.z < pool.z - 10 && car.z > pool.z - 80 && Math.abs(car.x - pool.bed.x) < pool.bed.halfX && Math.abs(car.y - pool.bed.y) < pool.bed.halfY
    else if (sunk) {
      sunk = false
      session.recoverNear(session.course.locate(pool.back.x, pool.back.y, pool.back.z).sample)
    }
  }
  function tick(controls: Controls) {
    const fraction = session.tick(controls)
    hazards.step([car])
    ballReturn()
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
