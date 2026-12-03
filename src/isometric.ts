// Rotate the workshop into camera coordinates, then foreshorten Y for the screen.
export const yaw = Math.PI / 4
export const groundScale = 1 / Math.sqrt(3)

export function groundPoint(x: number, y: number) {
  return { x: (x - y) * Math.SQRT1_2, y: (x + y) * Math.SQRT1_2 }
}
