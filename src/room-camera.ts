import type { ObserveDrive } from './follow-finger.ts'
import type { RoomPlayback } from './room-playback.ts'
import { victoryCamera } from './race-celebration.ts'
import { followGarageCar } from './garage/garage-camera.ts'
import { deskSharedView } from './track-camera.ts'
import type { SharedView } from './track-camera.ts'

type Frame = NonNullable<ReturnType<RoomPlayback['frame']>>
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
type World = NonNullable<Frame['desk']>
type Driver = NonNullable<Frame['cars'][number]> & Omit<NonNullable<World['cars'][number]>, 'recovery'> & { z: number }
type View = { x: number; y: number; z: number }
type Draw = (view: View, cars: (Driver | undefined)[], world: World, shared: SharedView | false,
  marker?: Driver, effect?: ReturnType<typeof victoryCamera>) => { x: number; y: number } | undefined | void

export function roomCamera(draw: Draw, options: {
  surface: (x: number, y: number, z: number) => { height: number } | undefined
  followJump: boolean
  followGarageAirborne?: boolean
  /** How the view follows a car on a track whose road has levels. */
  follow?: typeof followGarageCar
  victoryLift: number
  useVictoryOrigin: boolean
}) {
  const view = { x: 0, y: 0, z: 0 }
  let round: number | undefined
  let recovery: number | undefined
  return (frame: Frame, slot: number, delta: number, identify = false, observe?: ObserveDrive) => {
    const desk = frame.desk
    if (!desk) { observe?.(); return }
    const cars = frame.cars.map((car, i) => {
      const motion = desk.cars[i]
      if (motion && car?.z !== undefined) return { ...car, ...motion, z: car.z }
    })
    const local = cars[slot]
    const camera = frame.camera
    const shared = camera?.z !== undefined ? camera.boundary ?? deskSharedView : false
    if (shared && camera) {
      view.x = camera.x
      view.y = camera.y
      view.z = camera.z!
    } else {
      if (!local) { observe?.(); return }
      const reset = round !== desk.round || recovery !== local.recovery
      if (options.followGarageAirborne) {
        (options.follow ?? followGarageCar)(view, local, delta, reset)
      } else if (reset || (local.phase !== 'fall' && local.phase !== 'crashed' && (options.followJump || local.phase !== 'jump'))) {
        const blend = reset ? 1 : 1 - Math.exp(-Math.min(delta, 50) / 130)
        const lead = 35 + Math.min(50, Math.hypot(local.vx, local.vy) / 7)
        view.x = lerp(view.x, local.x + Math.cos(local.heading) * lead, blend)
        view.y = lerp(view.y, local.y + Math.sin(local.heading) * lead, blend)
        view.z = lerp(view.z, options.surface(local.x, local.y, local.z)?.height ?? (reset || !options.followJump ? local.z : view.z), blend)
      }
    }
    round = desk.round
    recovery = local?.recovery
    const effect = victoryCamera()
    observe?.(!effect && local && local.phase !== 'crashed' ? { view, car: local, shared } : undefined)
    const winner = effect && (effect.pose?.desk && effect.pose.car.z !== undefined
      ? { ...effect.pose.car, ...effect.pose.desk, z: effect.pose.car.z } : cars[effect.slot])
    if (effect && winner) {
      const start = options.useVictoryOrigin ? effect.pose?.camera ?? view : view
      const focus = {
        x: lerp(lerp(start.x, winner.x, effect.push), view.x, effect.pull),
        y: lerp(lerp(start.y, winner.y, effect.push), view.y, effect.pull),
        z: lerp(lerp(start.z ?? view.z, winner.z + options.victoryLift, effect.push), view.z, effect.pull),
      }
      const shown = effect.pose && !effect.showGrid ? cars.map((_, i) => i === effect.slot ? winner : undefined) : cars
      draw(focus, shown, desk, shared, undefined, effect)
      return
    }
    return draw(view, cars, desk, shared,
      identify && local?.phase !== 'crashed' && (options.followGarageAirborne || local?.phase !== 'fall') ? local : undefined)
  }
}
