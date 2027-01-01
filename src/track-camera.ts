import { cameraPitch, groundPoint, groundScale } from './isometric.ts'

export const deskCameraDistance = 1200
/** Where a camera is, what it looks at, in units, x, y and up, and how much it takes in from top to bottom, in degrees. */
export type Shot = { eye: [number, number, number]; look: [number, number, number]; fov: number }
/** Straight in front of the Games Room's television, for the campaign's games on it: `near` is how far in the picture has come, 0 to 1, `from` there, and
 *  `paint` draws what is on the screen, on a canvas this wide and high. */
export interface TelevisionView { near: number; from: Shot; paint(pen: CanvasRenderingContext2D): void; wide: number; high: number }
/** `angle` turns the camera round the middle of the picture. Only the campaign's own tables and arenas have one (campaign/square-view.ts). */
export interface SharedView { width: number; height: number; angle?: number; television?: TelevisionView }

// Original elimination area, retained regardless of the negotiated shape.
export const deskSharedView: Readonly<SharedView> = { width: 760, height: 427.5 }
const sharedArea = deskSharedView.width * deskSharedView.height
const maxSharedAspect = 3

export function parseViewport(value: unknown): SharedView | undefined {
  if (!value || typeof value !== 'object' || !('width' in value) || !('height' in value)) return
  const { width, height } = value
  if (typeof width !== 'number' || typeof height !== 'number' ||
      !Number.isInteger(width) || !Number.isInteger(height) ||
      width < 64 || height < 64 || width > 32768 || height > 32768) return
  return { width, height }
}

export function negotiateSharedView(viewports: (SharedView | undefined)[]): SharedView {
  // A client without a viewport report may be running the original fixed-frame build.
  // Keep that room on the original boundary until every entrant can render a negotiated one.
  const valid = viewports.map(parseViewport)
  if (!valid.length || valid.some(view => !view)) return { ...deskSharedView }
  const ratios = valid.map(view => view!.width / view!.height)
  // Geometric mean of the extremes maximises the least-filled viewport fraction.
  // Limit the shape so even a spoofed or unusually narrow viewport cannot make a sliver.
  const aspect = Math.max(1 / maxSharedAspect, Math.min(maxSharedAspect,
    Math.sqrt(Math.min(...ratios) * Math.max(...ratios))))
  const width = Math.sqrt(sharedArea * aspect)
  return { width, height: sharedArea / width }
}

export function fitSharedView(width: number, height: number, view: SharedView) {
  const scale = Math.min(width / view.width, height / view.height)
  return { width: view.width * scale, height: view.height * scale }
}

// Solo and lap cameras keep the original portrait and landscape framing.
export function trackHalfHeight(width: number, height: number, shared: boolean | SharedView) {
  // Show the entire server-defined elimination area, extending scenery on the spare axis.
  if (shared) {
    const view = shared === true ? deskSharedView : shared
    return Math.max(view.height, view.width * height / Math.max(1, width)) / 2
  }
  return Math.min(455 * height / width, 650 / 1.5)
}

export function trackFov(width: number, height: number, shared: boolean | SharedView, zoom = 1) {
  return 2 * Math.atan(trackHalfHeight(width, height, shared) / (deskCameraDistance * zoom)) * 180 / Math.PI
}

export function insideDeskView(camera: { x: number; y: number; z: number },
  car: { x: number; y: number; z: number }, view: SharedView = deskSharedView) {
  const offset = groundPoint(car.x - camera.x, car.y - camera.y)
  const rise = car.z - camera.z
  const tilt = Math.cos(cameraPitch)
  const depth = deskCameraDistance - (offset.y * tilt + rise * groundScale)
  if (depth < 15) return false
  const project = deskCameraDistance / depth
  return Math.abs(offset.x * project) <= view.width / 2 &&
    Math.abs((offset.y * groundScale - rise * tilt) * project) <= view.height / 2
}
