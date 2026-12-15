import { cardGateSamples, checkmateLayout as layout } from './checkmate-course.ts'

export const checkmateScale = 545
export const checkmatePoints = layout.raceGeometry.main.slice(0, -1).map(([x,,z]) => ({
  x: x * checkmateScale, y: z * checkmateScale,
}))
export const checkmateBranch = layout.instances.flatMap(item => {
  if (!('collider' in item) || item.collider.shape !== 'ribbon' || item.name === 'Jenga-deck') return []
  return item.collider.profileCm.slice(item.name === 'Snake-slide' ? 1 : 0).map(([x,,z]) => ({ x: x * checkmateScale / 100, y: z * checkmateScale / 100 }))
})
export const checkmateGates = [24, 54, 96, 132, 168, cardGateSamples.entry, cardGateSamples.exit,
  layout.raceGeometry.shortcut.splitSample, layout.raceGeometry.shortcut.mergeSample + 10, 348, 372]
export const checkmateStartSample = checkmatePoints.length - 16
export const checkmateStart = checkmatePoints[checkmateStartSample]
export const checkmateHeight = (sample: number) => {
  const row = layout.raceGeometry.main
  const i = Math.floor(sample)
  const a = row[(i + row.length - 1) % (row.length - 1)][1]
  const b = row[(i + row.length) % (row.length - 1)][1]
  return (a + (b - a) * (sample - i)) * checkmateScale
}
