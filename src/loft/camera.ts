import type { SharedView } from '../track-camera.ts'

// The server's Loft boundary is a rectangle in ground-plane driving units.
// Orthographic projection foreshortens Y by sin(pitch); fit the projected
// rectangle in the full canvas and extend scenery on the spare axis.
export const loftPitch = 70 * Math.PI / 180
export function loftCamera(view: SharedView, width: number, height: number) {
  const aspect = Math.max(1, width) / Math.max(1, height)
  const projectedHeight = view.height * Math.sin(loftPitch)
  const orthoHeight = Math.max(projectedHeight, view.width / aspect) / 2
  const halfWidth = orthoHeight * aspect
  return { orthoHeight, halfWidth,
    widthFraction: view.width / (2 * halfWidth),
    heightFraction: projectedHeight / (2 * orthoHeight) }
}
