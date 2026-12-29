import assert from 'node:assert/strict'
import test from 'node:test'
import { track as garage } from '../src/garage/garage-course.ts'
import { garageCar, garageSession } from '../src/garage/garage-physics.ts'
import { office } from '../src/office/office-course.ts'
import { games } from '../src/games/games-course.ts'
import { bathroom } from '../src/bathroom/bathroom-course.ts'
import { garden } from '../src/garden/garden-course.ts'
import { kitchen } from '../src/kitchen/kitchen-course.ts'
import { beach } from '../src/beach/beach-course.ts'
import { nursery } from '../src/nursery/nursery-course.ts'
import { living } from '../src/living/living-course.ts'
import { supermarket } from '../src/supermarket/supermarket-course.ts'
import { bedroom } from '../src/bedroom/bedroom-course.ts'

const tracks = { garage, office: office.track, games: games.track, bathroom: bathroom.track, garden: garden.track, kitchen: kitchen.track, nursery: nursery.track, bedroom: bedroom.track, living: living.track, supermarket: supermarket.track, beach: beach.track }
const idle = { left: false, right: false, gas: false, brake: false }

for (const [name, track] of Object.entries(tracks)) test(name + ': driving wide on the floor is never off the course', () => {
  const session = garageSession(track), { state, course, world } = session, { car } = state
  let tried = 0
  for (let i = 0; i < course.n; i += 12) {
    const p = course.pose(i)
    if (Math.abs(p.z) > 2) continue
    for (let wide = -600; wide <= 600; wide += 60) {
      const x = p.x - Math.sin(p.heading) * wide, y = p.y + Math.cos(p.heading) * wide, floor = world.support(x, y, 3)
      if (!floor || Math.abs(floor.height) > 5 || floor.kind === 'pit') continue
      Object.assign(car, garageCar(world, x, y, p.heading, floor.height), { wreck: undefined })
      state.sample = i
      session.tick(idle)
      if (car.phase === 'crashed' || car.z > 13) continue
      tried++
      assert.ok(!state.lost, `told off ${wide} from the road at ${i}`)
    }
  }
  assert.ok(tried > 300, 'tried ' + tried)
})

test('up off the floor, a car far from the road is still told how to get back', () => {
  const session = garageSession(kitchen.track), { state, course, world } = session, { car } = state
  let told = 0
  for (let i = 0; i < course.n; i += 4) {
    const p = course.pose(i)
    if (p.z < 60) continue
    for (const wide of [-260, 260]) {
      const x = p.x - Math.sin(p.heading) * wide, y = p.y + Math.cos(p.heading) * wide, top = world.support(x, y, p.z + 3)
      if (!top || Math.abs(top.height - p.z) > 5) continue
      Object.assign(car, garageCar(world, x, y, p.heading, top.height), { wreck: undefined })
      state.sample = i
      session.tick(idle)
      if (state.lost) told++
    }
  }
  assert.ok(told > 0)
})
