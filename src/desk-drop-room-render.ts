import { roomModels } from './driver-models.ts'
import { labRenderer } from './desk-drop-lab-render.ts'
import { looseDeskProps, soloSurface } from './desk-drop-solo-physics.ts'
import { roomCamera } from './room-camera.ts'
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export async function deskRoomRenderer(canvas: HTMLCanvasElement, colours: number[]) {
  const draw = await labRenderer(canvas, 'circuit', colours)
  return roomModels(roomCamera((view, cars, desk, shared, marker, effect) => {
    const changes = new Map(desk.props.map(row => [row[0], row]))
    const upcoming = new Map(desk.nextProps?.map(row => [row[0], row]))
    const props = looseDeskProps.map(({ x, y, height, heading }, id) => {
      const row = changes.get(id)
      const next = upcoming.get(id)
      if (row?.length === 1) return { x, y, height, heading, fallen: true }
      const t = desk.progress
      const fromHeading = row?.[4] ?? heading
      const angle = (next?.[4] ?? fromHeading) - fromHeading
      return {
        x: lerp(row?.[1] ?? x, next?.[1] ?? row?.[1] ?? x, t),
        y: lerp(row?.[2] ?? y, next?.[2] ?? row?.[2] ?? y, t),
        height: lerp(row?.[3] ?? height, next?.[3] ?? row?.[3] ?? height, t),
        heading: fromHeading + Math.atan2(Math.sin(angle), Math.cos(angle)) * t, fallen: false,
      }
    })
    return draw(view, cars, undefined, props, shared, effect, marker)
  }, { surface: soloSurface, followJump: true, useVictoryOrigin: true, victoryLift: 8 }), draw.setCar, colours)
}
