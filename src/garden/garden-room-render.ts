// Draws the Garden in a room: the cars and everything that moves are where the server says they are.
import { roomModels } from '../driver-models.ts'
import { garageCars } from '../garage/cars.ts'
import { garageCourse, garageWorld } from '../garage/garage-physics.ts'
import { officeFollower } from '../office/office-camera.ts'
import { roomCamera } from '../room-camera.ts'
import { garden } from './garden-course.ts'
import { gardenBetween } from './garden-motion.ts'
import { gardenRenderer } from './garden-render.ts'
import { gardenSound } from './garden-sound.ts'
import { gardenHazards } from './hazards.ts'
import { goneWith, powerUpView } from '../power-up-view.ts'

const { track } = garden

export async function gardenRoomRenderer(canvas: HTMLCanvasElement, colours: number[], preview = false) {
  // Its clock is only ever set from the server's, never stepped here. It is there so that the seesaw is where it is seen to be.
  const world = garageWorld(track), { clock } = gardenHazards(garden.hazards, world, garageCourse(track), garden.edges)
  const { draw, setCar, app } = await gardenRenderer(canvas, colours.map((tint, i) => ({ ...garageCars[0], id: 'grid-' + i, tint })), { world })
  const picks = powerUpView(app, garageCourse(track), world, 1 / track.unitsPerMetre, goneWith(garden.roofs))
  const hear = gardenSound({ world }, preview)
  let mine = 0
  const camera = roomCamera((view, cars, desk, shared, identify, effect) => {
    const state = desk.garage, next = desk.nextGarage
    if (!state?.garden) return
    Object.assign(clock, gardenBetween(state.garden, next?.garden, desk.progress))
    const mix = (a: number, b = a) => a + (b - a) * desk.progress
    const poses = cars.map((car, i) => {
      if (!car) return
      const flip = state.flips?.[i], nextFlip = next?.flips?.[i]
      // Angles accumulate beyond one turn. Never interpolate across a recovery.
      const wreck = flip && { towards: flip[0], angle: mix(flip[1], nextFlip?.[1]), fade: mix(state.fade[i], nextFlip ? next?.fade[i] : undefined) }
      return { ...car, wreck, lift: mix(state.lift[i] ?? 0, !!flip === !!nextFlip ? next?.lift[i] : undefined) }
    })
    // Someone who is out hears what the shared view shows.
    hear(clock, poses[mine] ?? { ...view, vx: 0, vy: 0, phase: 'crashed' }, false)
    picks(state.pick, poses, shared ? undefined : mine)
    return draw(view, poses, clock, { mine, shared, identify, effect })
  }, { surface: (x, y, z) => world.support(x, y, z), followJump: true, followGarageAirborne: true, follow: officeFollower(), victoryLift: 8, useVictoryOrigin: true })
  return roomModels((...args: Parameters<typeof camera>) => {
    mine = args[1]
    return camera(...args)
  }, setCar, colours, world, app)
}
