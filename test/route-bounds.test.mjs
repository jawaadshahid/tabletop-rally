import test from 'node:test'
import assert from 'node:assert/strict'
import { garageCourse } from '../src/garage/garage-physics.ts'
import { track } from '../src/garage/garage-course.ts'
import { beach } from '../src/beach/beach-course.ts'
import { garden } from '../src/garden/garden-course.ts'
import { kitchen } from '../src/kitchen/kitchen-course.ts'
import { games } from '../src/games/games-course.ts'
import { office } from '../src/office/office-course.ts'
import { bathroom } from '../src/bathroom/bathroom-course.ts'
import { living } from '../src/living/living-course.ts'
import { supermarket } from '../src/supermarket/supermarket-course.ts'

for (const data of [track, games.track, office.track, bathroom.track, garden.track, kitchen.track, living.track, supermarket.track, beach.track]) {
  const { n, points, locate } = garageCourse(data)
  test(`bounded search matches an exhaustive window across ${n} route segments`, () => {
    // A window centred on zero starting at -n wraps. Instead start at index n
    // and visit the whole route in order, repeating only segment zero for even n.
    const half = Math.floor(n / 2)
    for (let i = 0; i < n; i += 7) {
      const p = points[i]
      const check = (x, y, z) => {
        const expected = locate(x, y, z, half, half)
        const actual = locate(x, y, z)
        assert.ok(Math.abs(expected.sample - actual.sample) < 1e-9)
        assert.deepEqual({ ...actual, sample: expected.sample }, expected)
      }
      check(p.x, p.y, p.z)
      check(p.x + 160 * Math.cos(i), p.y + 130 * Math.sin(i), p.z + (i % 200) - 100)
      if (i === 0) check((p.x + points.at(-1).x) / 2, (p.y + points.at(-1).y) / 2, p.z)
    }
  })
}
