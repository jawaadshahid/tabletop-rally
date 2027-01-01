// A table or an arena seen square on, and the whole of it at once: its far end at the top of a screen held upright, and to the right on one
// held sideways. The race's picture looks across the room at an angle, which puts a long table's ends in two corners.
import type { SharedView } from '../track-camera.ts'

/** Where the camera stands round the middle of the picture, in the room's own angles. The race's is a quarter of the way from +x to +y. */
export const raceAngle = Math.PI / 4
/** `long` and `wide` are from the middle to the ends and to the sides. The driver's own end is towards -x. */
export function squareView({ x, y, z, long, wide }: { x: number; y: number; z: number; long: number; wide: number }, upright: boolean): { x: number; y: number; z: number; boundary: SharedView & { television?: undefined } } {
  if (!upright) return { x, y, z, boundary: { width: 2 * long + 110, height: 2 * wide + 60, angle: Math.PI / 2 } }
  // Between the clock at the top and the pedals at the bottom, which leave about two thirds of the screen.
  const height = 2 * long / .67
  return { x: x - height * .06, y, z, boundary: { width: 2 * wide + 50, height, angle: Math.PI } }
}
/** The car as the steering stick must see it, for a push up the screen to mean up the screen when the picture has been turned. */
export function asSeen<T extends { heading: number; vx: number; vy: number }>(car: T, angle = raceAngle) {
  const turn = angle - raceAngle, cos = Math.cos(turn), sin = Math.sin(turn)
  return { ...car, heading: car.heading - turn, vx: car.vx * cos + car.vy * sin, vy: car.vy * cos - car.vx * sin }
}
