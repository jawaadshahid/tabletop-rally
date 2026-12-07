import { cameraPitch, groundPoint, groundScale } from './isometric.ts'

export const deskCameraDistance = 1200
export const deskSharedView = { width: 760, height: 427.5 }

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
