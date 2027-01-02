import { roomModels } from '../driver-models.ts'
import { roomCamera } from '../room-camera.ts'
import { track, garageRoomCourse } from './garage-course.ts'
import { garageWorld, garageCourse } from './garage-physics.ts'
import { garageCars } from './cars.ts'
import { between, rogueBetween } from './gym.ts'
import { garageRenderer } from './garage-render.ts'
import { garageQuality } from './quality.ts'
import { powerUpView } from '../power-up-view.ts'
import { wreckBetween } from './in-between.ts'

export async function garageRoomRenderer(canvas: HTMLCanvasElement, colours: number[]) {
  const world = garageWorld(track)
  const models = colours.map((tint, i) => ({ ...garageCars[0], id: 'grid-' + i, tint }))
  const { draw, setCar, app } = await garageRenderer(canvas, track, models, garageQuality(), world.support)
  const picks = powerUpView(app, garageCourse(track), world, 1 / track.unitsPerMetre, (p, watched) => beneath && !watched.some(car => car.z > p.z - 60))
  let beneath = false
  let elapsed = 0, mine = 0
  const camera = roomCamera((view, cars, desk, shared, marker, effect) => {
    const state = desk.garage
    if (!state) return
    const changes = new Map(desk.props.map(row => [row[0], row]))
    const upcoming = new Map(desk.nextProps?.map(row => [row[0], row]))
    const mix = (a: number, b = a) => a + (b - a) * desk.progress
    const props = track.loose.map(({ name, x, y, z, heading }, i) => {
      const row = changes.get(i), next = upcoming.get(i)
      const angle = row?.[4] ?? heading
      const turn = (next?.[4] ?? angle) - angle
      return { name, fallen: row?.length === 1, x: mix(row?.[1] ?? x, next?.[1]),
        y: mix(row?.[2] ?? y, next?.[2]), z0: mix(row?.[3] ?? z, next?.[3]),
        heading: angle + Math.atan2(Math.sin(turn), Math.cos(turn)) * desk.progress }
    })
    const poses = cars.map((car, i) => {
      if (!car) return
      const flip = state.flips?.[i]
      const next = desk.nextGarage
      const nextFlip = next?.flips?.[i]
      // Angles accumulate beyond one turn. Never interpolate across a recovery.
      const continuous = !!flip === !!nextFlip
      const lift = mix(state.lift[i] ?? 0, continuous ? next?.lift[i] : undefined)
      const wreck = wreckBetween(flip, nextFlip, state.fade[i], next?.fade[i], desk.progress)
      return { ...car, ground: world.support(car.x, car.y, car.z, .5), lift, wreck }
    })
    const { x, y, z } = view
    // The bench, and all on it, fades while any car is beneath it.
    beneath = cars.some(car => car && world.inZone(track.overhead, car.x, car.y, car.z))
    picks(state.pick, poses, shared ? undefined : mine)
    return draw(view, poses, props, {
      sample: garageRoomCourse.locate(x, y, z).sample,
      shade: world.inZone(track.shade, x, y, z)?.level ?? 1,
      overhead: beneath,
      blade: { angle: state.blade }, water: state.water,
      belt: state.belt, rogue: rogueBetween(state.rogue, desk.nextGarage?.rogue, desk.progress),
      gym: between(state.gym, desk.nextGarage?.gym ?? state.gym, desk.progress),
    }, elapsed, shared, marker, effect)
  }, { surface: (x, y, z) => world.support(x, y, z), followJump: true, followGarageAirborne: true, victoryLift: 8, useVictoryOrigin: true })
  return roomModels((...args: Parameters<typeof camera>) => {
    mine = args[1]
    elapsed = args[2]
    return camera(...args)
  }, setCar, colours, world, app)
}
