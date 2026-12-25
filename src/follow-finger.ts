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
  const angle = Math.atan2(dy, dx) - car.heading
  const distance = Math.hypot(dx, dy)
  return { angle, distance, reverse: distance >= 12 && distance <= 125 && Math.cos(angle) < -.65 }
}

export function followInput({ angle, distance }: ReturnType<typeof fingerAim>, reverse: boolean): Controls {
  if (distance < 12) return { left: false, right: false, gas: false, brake: false }
  const turn = angle - (reverse ? Math.PI : 0)
  const error = Math.atan2(Math.sin(turn), Math.cos(turn))
  // Reverse already flips yaw in stepCar. Quantise like the steering slider.
  const lock = Math.min(1, Math.max(-1, error * 1.55))
  const steering = Math.round((reverse ? -lock : lock) * 20) / 20
  const pedal = reverse ? 1 : Math.round(20 * Math.max(.3, 1 - .42 * Math.abs(error)) * Math.min(1, distance / 65)) / 20
  return { left: steering < 0, right: steering > 0, steering, gas: !reverse, brake: reverse, pedal }
}

export function bindFollow(area: HTMLElement, enabled: () => boolean) {
  let scene: Scene | undefined
  let finger: { id: number; x: number; y: number; reverse: boolean } | undefined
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
    const target = aim(e.clientX, e.clientY)
    if (!target) return
    e.preventDefault()
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, reverse: target.reverse }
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
    if (target) Object.assign(controls, followInput(target, finger.reverse))
  } }
}
