// A plain loop on one level, for the rules that do not depend on any track's shape: a straight along y = 285 and back again.
import { defineCourse } from '../src/route.ts'

const points = []
for (let x = 200; x < 1700; x += 20) points.push({ x, y: 285 })
for (let y = 285; y < 1285; y += 20) points.push({ x: 1700, y })
for (let x = 1700; x > 200; x -= 20) points.push({ x, y: 1285 })
for (let y = 1285; y > 285; y -= 20) points.push({ x: 200, y })

export const flatCourse = defineCourse({
  id: 'games', name: 'Flat loop', setting: 'Test', backdrop: '#000000', accent: '#ffffff', kind: 'piece',
  points, gateSamples: [60, 120, 180], start: { ...points[0], heading: 0 }, widthAt: () => 60, heightAt: () => 0,
})
