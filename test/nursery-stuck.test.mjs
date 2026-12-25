// Drops cars all over the floor of the Nursery and drives them out again. In a file of its own, as it is the slow one.
import assert from 'node:assert/strict'
import test from 'node:test'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { nursery, nurserySession } from '../src/nursery/nursery-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545, { points } = nursery.track, n = points.length
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const plan = (x, y) => [(x - 4.1) * metre, (y - 3.15) * metre], where = p => `(${(p[0] / metre + 4.1).toFixed(2)}, ${(p[1] / metre + 3.15).toFixed(2)})`
const body = car => ({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) })

for (const [way, turn] of Object.entries({ one: 0, another: 2.1, 'a third': 4.2 })) test(`there is nowhere to get stuck: from any spot a car can reach, facing ${way} way, a driver is soon back on the road`, () => {
  const { world } = nurserySession(), step = 65, low = points.map((p, i) => [...p, i]).filter(p => p[2] < 2), spots = [], { pit } = nursery.hazards
  for (let x = plan(0, 0)[0]; x < plan(8.2, 0)[0]; x += step) for (let y = plan(0, 0)[1]; y < plan(0, 6.3)[1]; y += step) {
    const near = low.reduce((best, p) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? p : best), inPit = Math.hypot(x - pit.x, y - pit.y) < pit.radius
    if (!inPit && Math.hypot(near[0] - x, near[1] - y) > nursery.edges[near[3]]) continue
    const car = garageCar(world, x, y, x * .013 + y * .007 + turn, 0)
    if (Math.abs(car.z) < 1 && (world.support(x, y, 0, 40)?.height ?? 0) < 1 && !world.solidsNear(x, y).some(s => boxOverlap(body(car), s))) spots.push([car, near[3]])
  }
  assert.ok(spots.length > 500, spots.length + ' spots')
  const slow = []
  const session = nurserySession(), { state, course } = session, { car } = state
  for (const [spot, i] of spots) {
    // The game remembers where a car last drove safely: here, just behind this spot.
    session.recoverNear(i)
    state.sample = i
    Object.assign(car, spot)
    let time = 0, back = 0, still = 0, gone = 0
    for (; time < 9 && gone < 9; time += 1 / 120) {
      const p = course.pose(state.sample + 4), speed = Math.hypot(car.vx, car.vy), turn = turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading)
      still = speed < 20 ? still + 1 : 0
      if (still > 40) { back = 80; still = 0 }
      session.tick(back-- > 0 ? { ...idle, brake: true, steering: limit(-turn * 2) } : { ...idle, steering: limit(turn * 2.6), gas: speed < 170, brake: speed > 230 })
      gone = (state.sample - i + n * 1.5) % n - n / 2
    }
    if (gone < 9) slow.push(where([spot.x, spot.y, 0]))
  }
  assert.deepEqual(slow, [])
})
