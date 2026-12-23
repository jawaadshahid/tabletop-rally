import assert from 'node:assert/strict'
import test from 'node:test'
import { courseMap } from '../src/garage/course-map.ts'

test('map tracks room slots, hides for elimination and restores on the same course', t => {
  const dots = []
  const svg = { append(dot) { this.last = dot } }
  const map = { querySelector: () => svg }
  globalThis.document = {
    querySelector: () => map,
    createElementNS() {
      const dot = { style: {}, setAttribute(key, value) { this[key] = value } }
      dots.push(dot)
      return dot
    }
  }
  t.after(() => { delete globalThis.document })
  const cars = [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 500 }, { x: 0, y: 500 }]
  const colours = ['blue', 'orange', 'green', 'purple']
  const update = courseMap(cars, colours)
  update(cars, 2)
  assert.equal(map.hidden, false)
  assert.deepEqual(dots.map(dot => dot.style.fill), colours)
  assert.equal(new Set(dots.map(dot => dot.transform)).size, 4)
  assert.equal(svg.last, dots[2])
  assert.equal(dots[2].style.stroke, 'white')
  update(Array(4).fill(cars[2]), 2)
  assert.equal(new Set(dots.map(dot => dot.transform)).size, 4)
  update(cars, 2)
  const initial = dots[0].transform
  update(cars, 2, true)
  assert.equal(map.hidden, true)
  update([cars[1], undefined, cars[2]], 2)
  assert.equal(map.hidden, false)
  assert.notEqual(dots[0].transform, initial)
  assert.deepEqual(dots.map(dot => dot.style.display), ['', 'none', '', 'none'])
})
