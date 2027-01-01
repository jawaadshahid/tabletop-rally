// Draws the Games Room in a room: the cars and everything that moves are where the server says they are.
import { roomModels } from '../driver-models.ts'
import { garageCars } from '../garage/cars.ts'
import { garageWorld, garageCourse } from '../garage/garage-physics.ts'
import { officeFollower } from '../office/office-camera.ts'
import { roomCamera } from '../room-camera.ts'
import { games } from './games-course.ts'
import { gamesBetween, poolBetween } from './games-motion.ts'
import type { GamesMotion } from './games-motion.ts'
import { gamesRenderer } from './games-render.ts'
import { gamesHazards } from './hazards.ts'
import { goneWith, powerUpView, roofsOf } from '../power-up-view.ts'
import { wreckBetween } from '../garage/in-between.ts'

const { track } = games

export async function gamesRoomRenderer(canvas: HTMLCanvasElement, colours: number[]) {
  // Its clock is only ever set from the server's, never stepped here.
  const world = garageWorld(track), hazards = gamesHazards(games.hazards, world)
  const { draw, setCar, app } = await gamesRenderer(canvas, colours.map((tint, i) => ({ ...garageCars[0], id: 'grid-' + i, tint })), { world, hazards })
  const picks = powerUpView(app, garageCourse(games.track), world, 1 / games.track.unitsPerMetre, goneWith(roofsOf(games.shapes)))
  let mine = 0
  const camera = roomCamera((view, cars, desk, shared, identify, effect) => {
    const state = desk.garage
    if (!state?.games) return
    Object.assign(hazards.clock, gamesBetween(state.games as GamesMotion, desk.nextGarage?.games as GamesMotion | undefined, desk.progress))
    hazards.clock.pool = state.pool && poolBetween(state.pool, desk.nextGarage?.pool, desk.progress)
    const puck = state.puck, on = desk.nextGarage?.puck ?? puck
    hazards.clock.puck = puck && on && (Math.hypot(on[0] - puck[0], on[1] - puck[1]) > 30 ? { x: on[0], y: on[1] } : { x: puck[0] + (on[0] - puck[0]) * desk.progress, y: puck[1] + (on[1] - puck[1]) * desk.progress })
    const mix = (a: number, b = a) => a + (b - a) * desk.progress
    const changes = new Map(desk.props.map(row => [row[0], row])), upcoming = new Map(desk.nextProps?.map(row => [row[0], row]))
    const props = track.loose.map(({ name, x, y, z, heading }, i) => {
      const row = changes.get(i), next = upcoming.get(i), angle = row?.[4] ?? heading, turn = (next?.[4] ?? angle) - angle
      return { name, fallen: row?.length === 1, x: mix(row?.[1] ?? x, next?.[1]), y: mix(row?.[2] ?? y, next?.[2]), z0: mix(row?.[3] ?? z, next?.[3]),
        heading: angle + Math.atan2(Math.sin(turn), Math.cos(turn)) * desk.progress }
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
