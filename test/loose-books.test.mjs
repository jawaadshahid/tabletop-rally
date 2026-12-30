// Books on every track: thin ones are loose and light, and those that are part of the track are thicker and stay where they are.
import test from 'node:test'
import assert from 'node:assert/strict'
import { garageCar } from '../src/garage/garage-physics.ts'
import { isLooseBook, thickBook, thinBook } from '../src/garage/loose-books.ts'

const tracks = {}
for (const id of ['living', 'office', 'nursery', 'games', 'beach', 'bedroom']) tracks[id] = await import(`../src/${id}/${id}-course.ts`)
const session = id => id === 'living' || id === 'beach' ? tracks[id][id + 'Session'](true) : tracks[id][id + 'Session']()
const coasting = { left: false, right: false, gas: true, brake: false }

for (const id of Object.keys(tracks)) {
  const { track } = tracks[id][id], books = track.loose.filter(item => isLooseBook(item.name))

  test(`${id}: a car shoves every loose book along and keeps most of its speed`, () => {
    assert.ok(books.length >= 5, `${books.length} loose books`)
    let light = 0
    for (const book of books) {
      const run = session(id), { world, state, props, course } = run, way = course.pose(course.locate(book.x, book.y, book.z).sample).heading
      Object.assign(state.car, garageCar(world, book.x - 110 * Math.cos(way), book.y - 110 * Math.sin(way), way, book.z), { vx: 380 * Math.cos(way), vy: 380 * Math.sin(way) })
      for (let i = 0; i < 40; i++) run.tick(coasting)
      const now = props.find(item => item.name === book.name), moved = Math.hypot(now.x - book.x, now.y - book.y)
      assert.ok(moved > 25, `${book.name} moved ${moved.toFixed(0)}`)
      assert.notEqual(state.car.phase, 'crashed', book.name)
      if (Math.hypot(state.car.vx, state.car.vy) > 150 || state.car.phase === 'jump') light++
    }
    assert.ok(light >= books.length * .8, `only ${light} of ${books.length} left a car most of its speed`)
  })

  // In the Bedroom every book is loose, and some lie in piles.
  if (id !== 'bedroom') test(`${id}: a loose book is lower than a car's roof, and a fixed one is clearly thicker`, () => {
    for (const { name, top } of books) assert.ok(top <= thinBook && top > 6, `${name} is ${top} thick`)
    for (const { name, z0, z1, top } of track.colliders) if (/^(Edge )?(paperback|books?|notebook|picture book|big book|rule book|magazine)/i.test(name) && !top) assert.ok(z1 - z0 >= thickBook, `${name} is only ${(z1 - z0).toFixed(1)} thick`)
  })

  test(`${id}: every loose book leaves room to drive past`, () => {
    if (id === 'bedroom') return
    const { course, world } = session(id)
    for (const { name, x, y, z, halfX, halfY } of books) {
      const spot = course.locate(x, y, z), from = Math.hypot(x - course.pose(spot.sample).x, y - course.pose(spot.sample).y), edge = tracks[id][id].edges[Math.floor(spot.sample)]
      assert.ok(from < edge && edge + from - Math.hypot(halfX, halfY) > 60, `${name} leaves ${(edge + from - Math.hypot(halfX, halfY)).toFixed(0)}`)
      assert.ok(Math.abs(world.support(x, y, z + 2).height - z) < 2, `${name} does not lie on the ground`)
    }
  })
}
