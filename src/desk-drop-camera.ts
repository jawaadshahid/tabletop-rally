import { cameraPitch, groundPoint, groundScale } from './isometric.ts'

export const deskCameraDistance = 1200
export const deskSharedView = { width: 760, height: 427.5 }

// Keep a constant horizontal span in landscape and cap the vertical span on phones.
export function trackHalfHeight(width: number, height: number, shared: boolean) {
  // Show the entire server-defined elimination area, extending scenery on the spare axis.
  if (shared) return Math.max(deskSharedView.height, deskSharedView.width * height / Math.max(1, width)) / 2
  return Math.min(455 * height / width, 650 / 1.5)
}

export function trackFov(width: number, height: number, shared: boolean, zoom = 1) {
  return 2 * Math.atan(trackHalfHeight(width, height, shared) / (deskCameraDistance * zoom)) * 180 / Math.PI
}

export function insideDeskView(camera: { x: number; y: number; z: number },
  car: { x: number; y: number; z: number }) {
  const offset = groundPoint(car.x - camera.x, car.y - camera.y)
  const rise = car.z - camera.z
  const tilt = Math.cos(cameraPitch)
  const depth = deskCameraDistance - (offset.y * tilt + rise * groundScale)
  if (depth < 15) return false
  const project = deskCameraDistance / depth
  return Math.abs(offset.x * project) <= deskSharedView.width / 2 &&
    Math.abs((offset.y * groundScale - rise * tilt) * project) <= deskSharedView.height / 2
}
