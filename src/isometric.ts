// Rotate the workshop into camera coordinates, then foreshorten Y for the screen.
export const yaw = Math.PI / 4
export const cameraPitch = 70 * Math.PI / 180
export const groundScale = Math.sin(cameraPitch)

export function groundPoint(x: number, y: number) {
  return { x: (x - y) * Math.SQRT1_2, y: (x + y) * Math.SQRT1_2 }
}
