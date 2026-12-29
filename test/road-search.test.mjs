// The search for the nearest point of the road leaves out what cannot be nearest (garage-physics.ts, locate). It must find just what a
// search of every point finds, wherever the last searches were.
import assert from 'node:assert/strict'
import test from 'node:test'
import { bedroom } from '../src/bedroom/bedroom-course.ts'
import { garageCourse } from '../src/garage/garage-physics.ts'
import { garden } from '../src/garden/garden-course.ts'
import { nursery } from '../src/nursery/nursery-course.ts'

test('the road search finds what looking at every point finds', () => {
  let r = 77
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  for (const { track } of [garden, bedroom, nursery]) {
    const course = garageCourse(track), { points, n } = course
    const every = (x, y, z) => {
      let best = Infinity, sample = 0
      for (let k = 0; k < n; k++) {
        const a = points[k], b = points[(k + 1) % n], ex = b.x - a.x, ey = b.y - a.y
        const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey)))
        const px = a.x + ex * t, py = a.y + ey * t, pz = a.z + (b.z - a.z) * t, score = Math.hypot(x - px, y - py) + 2.5 * Math.abs(z - pz)
        if (score < best) { best = score; sample = (k + t) % n }
      }
      return { sample, score: best }
    }
    let at = course.pose(0)
    for (let i = 0; i < 4000; i++) {
      // Driving about, now and then thrown far off, and now and then put down somewhere else.
      const reach = i % 40 ? 14 : 1500
      at = i % 300 ? { x: at.x + (random() - .5) * reach, y: at.y + (random() - .5) * reach, z: at.z + (random() - .5) * 8 } : course.pose(random() * n)
      const { sample, score } = course.locate(at.x, at.y, at.z)
      assert.deepEqual({ sample, score }, every(at.x, at.y, at.z))
    }
  }
})
