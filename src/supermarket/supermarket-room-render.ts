// Draws the Supermarket in a room: the cars and everything that moves are where the server says they are.
import { roomModels } from '../driver-models.ts'
import { garageCars } from '../garage/cars.ts'
import { garageWorld, garageCourse } from '../garage/garage-physics.ts'
import { officeFollower } from '../office/office-camera.ts'
import { roomCamera } from '../room-camera.ts'
import { supermarket } from './supermarket-course.ts'
import { supermarketBetween, packSupermarket } from './supermarket-motion.ts'
import { supermarketRenderer } from './supermarket-render.ts'
import { restingClock } from './hazards.ts'
import { goneWith, powerUpView, roofsOf } from '../power-up-view.ts'
import { wreckBetween } from '../garage/in-between.ts'

const { track } = supermarket
/** Further than anything slides between two reports: a thing that was put back. */
const jumped = 60

export async function supermarketRoomRenderer(canvas: HTMLCanvasElement, colours: number[]) {
  // Its clock is only ever set from the server's, never stepped here.
  const world = garageWorld(track), hazards = { clock: supermarketBetween(packSupermarket(restingClock())) }
  const { draw, setCar, app } = await supermarketRenderer(canvas, colours.map((tint, i) => ({ ...garageCars[0], id: 'grid-' + i, tint })), { world, hazards })
  const picks = powerUpView(app, garageCourse(supermarket.track), world, 1 / supermarket.track.unitsPerMetre, goneWith(roofsOf(supermarket.shapes)))
  let mine = 0
  const camera = roomCamera((view, cars, desk, shared, identify, effect) => {
    const state = desk.garage
    if (!state?.supermarket) return
    hazards.clock = supermarketBetween(state.supermarket, desk.nextGarage?.supermarket, desk.progress)
    const mix = (a: number, b = a) => a + (b - a) * desk.progress
    const changes = new Map(desk.props.map(row => [row[0], row])), upcoming = new Map(desk.nextProps?.map(row => [row[0], row]))
    const props = track.loose.map(({ name, x, y, z, heading }, i) => {
      // What is not in a report is in its place.
      const at = (row = changes.get(i)) => ({ x: row?.[1] ?? x, y: row?.[2] ?? y, z0: row?.[3] ?? z, heading: row?.[4] ?? heading })
      const fallen = changes.get(i)?.length === 1, now = at(), later = desk.nextProps ? at(upcoming.get(i) ?? [i]) : now
      if (fallen || upcoming.get(i)?.length === 1 || Math.hypot(later.x - now.x, later.y - now.y, later.z0 - now.z0) > jumped) return { name, fallen, ...now }
      const turn = later.heading - now.heading
      return { name, fallen, x: mix(now.x, later.x), y: mix(now.y, later.y), z0: mix(now.z0, later.z0), heading: now.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * desk.progress }
    })
    const poses = cars.map((car, i) => {
      if (!car) return
      const next = desk.nextGarage, flip = state.flips?.[i], nextFlip = next?.flips?.[i]
      // Angles accumulate beyond one turn. Never interpolate across a recovery.
      const wreck = wreckBetween(flip, nextFlip, state.fade[i], next?.fade[i], desk.progress)
      return { ...car, wreck, lift: mix(state.lift[i] ?? 0, !!flip === !!nextFlip ? next?.lift[i] : undefined) }
    })
    picks(state.pick, poses, shared ? undefined : mine)
    return draw(view, poses, props, { mine, shared, identify, effect })
  }, { surface: (x, y, z) => world.support(x, y, z), followJump: true, followGarageAirborne: true, follow: officeFollower(), victoryLift: 8, useVictoryOrigin: true })
  return roomModels((...args: Parameters<typeof camera>) => {
    mine = args[1]
    return camera(...args)
  }, setCar, colours, world, app)
}
