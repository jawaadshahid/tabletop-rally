export const roadHalfWidth = 91
export const wallDistance = 130
export const runoff = { start: 82, end: 100 }

export function outerWallDistance(sample: number) {
  // Widen the outer edge near the bend and taper it back into the regular rail.
  const width = Math.max(0, Math.min(1, (sample - runoff.start) / 5, (runoff.end - sample) / 5))
  return wallDistance + 72 * width * width * (3 - 2 * width)
}

const corners = [
  [330, 785], [280, 395], [410, 285], [860, 285], [960, 410],
  [1220, 410], [1340, 535], [1340, 760], [1170, 920], [490, 920],
] as const
const midpoint = (a: readonly number[], b: readonly number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

export const centerline = corners.flatMap((corner, index) => {
  const [ax, ay] = midpoint(corners.at(index - 1)!, corner)
  const [bx, by] = midpoint(corner, corners[(index + 1) % corners.length])
  return Array.from({ length: 16 }, (_, sample) => {
    const t = sample / 16
    const s = 1 - t
    return { x: s * s * ax + 2 * s * t * corner[0] + t * t * bx,
      y: s * s * ay + 2 * s * t * corner[1] + t * t * by }
  })
})

const segments = centerline.map((start, i) => {
  const end = centerline[(i + 1) % centerline.length]
  const dx = end.x - start.x
  const dy = end.y - start.y
  return { ...start, dx, dy, lengthSquared: dx * dx + dy * dy }
})

export function nearestRoad(x: number, y: number) {
  let distanceSquared = Infinity
  let offsetX = 0
  let offsetY = 0
  let index = 0
  let along = 0
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]
    const ox = x - segment.x
    const oy = y - segment.y
    const t = Math.max(0, Math.min(1, (ox * segment.dx + oy * segment.dy) / segment.lengthSquared))
    const nx = ox - t * segment.dx
    const ny = oy - t * segment.dy
    const squared = nx * nx + ny * ny
    if (squared < distanceSquared) {
      distanceSquared = squared
      offsetX = nx
      offsetY = ny
      index = i
      along = t
    }
  }
  const { dx, dy } = segments[index]
  return { distance: Math.sqrt(distanceSquared), offsetX, offsetY,
    sample: index + along, outside: offsetX * dy - offsetY * dx > 0 }
}
