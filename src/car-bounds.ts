import type { CarState } from './driving.ts'

type CarPose = Pick<CarState, 'x' | 'y' | 'heading'>

/** How many cars there are to pick from: the length of `garageCars` in src/garage/cars.ts, which the server cannot load. */
export const carCount = 13
export const isCarIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < carCount

export const carHalfLength = 19
export const carHalfWidth = 10
export function carOverlap(a: CarPose, b: CarPose, halfLength = carHalfLength, halfWidth = carHalfWidth) {
  return bodyOverlap(a,carHalfLength,carHalfWidth,b,halfLength,halfWidth)
}

export function bodyOverlap(a: CarPose, lengthA: number, widthA: number, b: CarPose, lengthB: number, widthB: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx * dx + dy * dy >= (Math.hypot(lengthA,widthA) + Math.hypot(lengthB,widthB)) ** 2) return

  const ax = Math.cos(a.heading)
  const ay = Math.sin(a.heading)
  const bx = Math.cos(b.heading)
  const by = Math.sin(b.heading)
  let depth = Infinity
  let nx = 0
  let ny = 0

  for (const [x, y] of [[ax, ay], [-ay, ax], [bx, by], [-by, bx]]) {
    const extentA = lengthA * Math.abs(x * ax + y * ay) + widthA * Math.abs(y * ax - x * ay)
    const extentB = lengthB * Math.abs(x * bx + y * by) + widthB * Math.abs(y * bx - x * by)
    const offset = dx * x + dy * y
    const penetration = extentA + extentB - Math.abs(offset)
    if (penetration <= 0) return
    if (penetration < depth) {
      depth = penetration
      nx = offset < 0 ? -x : x
      ny = offset < 0 ? -y : y
    }
  }
  return { depth, nx, ny }
}
