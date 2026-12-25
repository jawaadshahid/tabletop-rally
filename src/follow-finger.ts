import { cameraPitch, groundScale } from './isometric.ts'
import { deskCameraDistance, trackHalfHeight } from './track-camera.ts'
import type { SharedView } from './track-camera.ts'
import type { Controls } from './driving.ts'

type Point = { x: number; y: number; z: number }
type Scene = { view: Point; car: Point & { heading: number }; shared: SharedView | false }
export type ObserveDrive = (scene?: Scene) => void

// Intersect the screen ray with the plane at the driver's height, including
// perspective, camera lead and the off-centre shared Elimination view.
export function fingerAim({ view, car, shared }: Scene, width: number, height: number, x: number, y: number) {
  const scale = 2 * trackHalfHeight(width, height, shared) / height
  const across = (x - width / 2) * scale
  const down = (y - height / 2) * scale
  const tilt = Math.cos(cameraPitch)
  const rise = car.z - view.z
  const depth = (deskCameraDistance * groundScale - rise) / (deskCameraDistance * groundScale + down * tilt)
  const along = (down * depth + rise * tilt) / groundScale
  const dx = view.x - car.x + (along + across * depth) * Math.SQRT1_2
  const dy = view.y - car.y + (along - across * depth) * Math.SQRT1_2
  // Send an absolute bearing so a delayed input cannot steer past the target.
  // Whole degrees avoid sending a new input for sub-pixel camera motion.
  const bearing = Math.round(Math.atan2(dy, dx) * 180 / Math.PI) * Math.PI / 180
  const delta = bearing - car.heading
  return { bearing, distance: Math.hypot(dx, dy), error: Math.atan2(Math.sin(delta), Math.cos(delta)) }
}

export function followInput({ bearing, distance, error }: ReturnType<typeof fingerAim>): Controls {
  if (distance < 4) return { left: false, right: false, gas: false, brake: false }
  const pedal = Math.max(.15, Math.round(20 * Math.min(1, distance / 65)) / 20)
  return { left: error < -.02, right: error > .02, gas: true, brake: false, followHeading: bearing, pedal }
}

export function bindFollow(area: HTMLElement, enabled: () => boolean) {
  let scene: Scene | undefined
  let finger: { id: number; x: number; y: number } | undefined
  function aim(x: number, y: number) {
    const rect = area.getBoundingClientRect()
    if (scene && rect.width && rect.height) return fingerAim(scene, rect.width, rect.height, x - rect.left, y - rect.top)
  }
  function clear() {
    const id = finger?.id
    finger = undefined
    if (id !== undefined && area.hasPointerCapture(id)) area.releasePointerCapture(id)
  }
  area.addEventListener('pointerdown', e => {
    if (!enabled() || finger || e.button !== 0) return
    if (!scene) return
    e.preventDefault()
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
    area.setPointerCapture(e.pointerId)
  })
  area.addEventListener('pointermove', e => {
    if (finger?.id !== e.pointerId) return
    if (!e.buttons) return clear()
    finger.x = e.clientX
    finger.y = e.clientY
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    area.addEventListener(type, e => { if (finger?.id === e.pointerId) clear() })
  }
  window.addEventListener('resize', clear)
  const observe: ObserveDrive = next => {
    scene = next
    if (!scene) clear()
  }
  return { clear, observe, apply(controls: Controls) {
    if (!enabled()) return clear()
    if (!finger) return
    const target = aim(finger.x, finger.y)
    if (target) Object.assign(controls, followInput(target))
  } }
}
