// Draws the Beach in a room: the cars and everything that moves are where the server says they are.
import { roomModels } from '../driver-models.ts'
import { garageCars } from '../garage/cars.ts'
import { garageCourse, garageWorld } from '../garage/garage-physics.ts'
import { officeFollower } from '../office/office-camera.ts'
import { roomCamera } from '../room-camera.ts'
import { beach } from './beach-course.ts'
import { beachBetween } from './beach-motion.ts'
import { beachRenderer } from './beach-render.ts'
import { beachHazards } from './hazards.ts'
import { goneWith, powerUpView } from '../power-up-view.ts'
import { wreckBetween } from '../garage/in-between.ts'

const { track } = beach

export async function beachRoomRenderer(canvas: HTMLCanvasElement, colours: number[]) {
  // Its clock is only ever set from the server's, never stepped here.
  const world = garageWorld(track), { clock } = beachHazards(beach.hazards, world)
  const { draw, setCar, app } = await beachRenderer(canvas, colours.map((tint, i) => ({ ...garageCars[0], id: 'grid-' + i, tint })), { world })
  const picks = powerUpView(app, garageCourse(track), world, 1 / track.unitsPerMetre, goneWith([]))
  let mine = 0
  const camera = roomCamera((view, cars, desk, shared, identify, effect) => {
    const state = desk.garage, next = desk.nextGarage
    if (!state?.beach) return
    Object.assign(clock, beachBetween(state.beach, next?.beach, desk.progress))
    const mix = (a: number, b = a) => a + (b - a) * desk.progress
    const poses = cars.map((car, i) => {
      if (!car) return
      const flip = state.flips?.[i], nextFlip = next?.flips?.[i]
      // Angles accumulate beyond one turn. Never interpolate across a recovery.
      const wreck = wreckBetween(flip, nextFlip, state.fade[i], next?.fade[i], desk.progress)
      return { ...car, wreck, lift: mix(state.lift[i] ?? 0, !!flip === !!nextFlip ? next?.lift[i] : undefined) }
    })
    picks(state.pick, poses, shared ? undefined : mine)
    return draw(view, poses, clock, { mine, shared, identify, effect })
  }, { surface: (x, y, z) => world.support(x, y, z), followJump: true, followGarageAirborne: true, follow: officeFollower(), victoryLift: 8, useVictoryOrigin: true })
  return roomModels((...args: Parameters<typeof camera>) => {
    mine = args[1]
    return camera(...args)
  }, setCar, colours, world, app)
}
