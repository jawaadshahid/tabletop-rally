import { labRenderer } from './desk-drop-lab-render.ts'
import { looseDeskProps, soloSurface } from './desk-drop-solo-physics.ts'
import type { RoomPlayback } from './room-playback.ts'
import { victoryCamera } from './race-celebration.ts'

type Frame = NonNullable<ReturnType<RoomPlayback['frame']>>
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export async function deskRoomRenderer(canvas: HTMLCanvasElement, colours: number[]) {
  const draw = await labRenderer(canvas, 'circuit', colours)
  const view = { x: 0, y: 0, z: 0 }
  let round: number | undefined
  let recovery: number | undefined
  return (frame: Frame, slot: number, delta: number) => {
    const desk = frame.desk
    if (!desk) return
    const cars = frame.cars.map((car, i) => {
      const motion = desk.cars[i]
      if (motion && car?.z !== undefined) return { ...car, ...motion, z: car.z }
    })
    const local = cars[slot]
    const camera = frame.camera
    const shared = camera?.z !== undefined
    if (shared) {
      Object.assign(view, camera)
    } else {
      if (!local) return
      const reset = round !== desk.round || recovery !== local.recovery
      if (reset || (local.phase !== 'fall' && local.phase !== 'crashed')) {
        const blend = reset ? 1 : 1 - Math.exp(-Math.min(delta, 50) / 130)
        const lead = 35 + Math.min(50, Math.hypot(local.vx, local.vy) / 7)
        view.x = lerp(view.x, local.x + Math.cos(local.heading) * lead, blend)
        view.y = lerp(view.y, local.y + Math.sin(local.heading) * lead, blend)
        view.z = lerp(view.z, soloSurface(local.x, local.y)?.height ?? (reset ? local.z : view.z), blend)
      }
    }
    round = desk.round
    recovery = local?.recovery
    const changes = new Map(desk.props.map(row => [row[0], row]))
    const upcoming = new Map(desk.nextProps?.map(row => [row[0], row]))
    const props = looseDeskProps.map(({ x, y, height, heading }, id) => {
      const row = changes.get(id)
      const next = upcoming.get(id)
      if (row?.length === 1) return { x, y, height, heading, fallen: true }
      const t = desk.progress
      return {
        x: lerp(row?.[1] ?? x, next?.[1] ?? row?.[1] ?? x, t),
        y: lerp(row?.[2] ?? y, next?.[2] ?? row?.[2] ?? y, t),
        height: lerp(row?.[3] ?? height, next?.[3] ?? row?.[3] ?? height, t),
        heading, fallen: false,
      }
    })
    const effect = victoryCamera()
    const winner = effect && cars[effect.slot]
    if (effect && winner) {
      const focus = {
        x: lerp(view.x, winner.x, effect.blend),
        y: lerp(view.y, winner.y, effect.blend),
        z: lerp(view.z, winner.z + 8, effect.blend),
      }
      draw(focus, cars, undefined, props, shared, effect)
    } else draw(view, cars, undefined, props, shared)
  }
}
