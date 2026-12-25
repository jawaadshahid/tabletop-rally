import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveCarContact } from '../server/car-contact.ts'
const createCar = () => ({ x: 0, y: 285, vx: 0, vy: 0, heading: 0 })

test('a rear-end bump separates cars and transfers speed', () => {
  const rear = { ...createCar(), vx: 250 }
  const front = { ...createCar(), x: rear.x + 35, vx: 50 }
  resolveCarContact(rear, front)
  assert.ok(front.x - rear.x >= 38)
  assert.ok(rear.vx < 250 && front.vx > 50)
  assert.equal(rear.vx + front.vx, 300)
})

test('side contact while separating does not add a kick', () => {
  const left = { ...createCar(), vy: -20 }
  const right = { ...createCar(), y: left.y + 18, vy: 20 }
  resolveCarContact(left, right)
  assert.ok(right.y - left.y >= 20)
  assert.equal(left.vy, -20)
  assert.equal(right.vy, 20)
})

test('close cars in separate lanes can pass freely', () => {
  const a = createCar()
  const b = { ...a, y: a.y + 30 }
  const original = [{ ...a }, { ...b }]
  resolveCarContact(a, b)
  assert.deepEqual([a, b], original)
})

test('a perpendicular car can bump the side of a car', () => {
  const a = { ...createCar(), y: 259, heading: Math.PI / 2, vy: 130 }
  const b = createCar()
  resolveCarContact(a, b)
  assert.ok(b.y - a.y >= 29)
  assert.ok(b.vy > 0)
})

test('a fast side hit delivers a stronger capped shove in the impact direction', () => {
  const impact = speed => {
    const struck = createCar()
    const driver = { ...struck, y: struck.y - 18, vy: speed }
    resolveCarContact(driver, struck)
    assert.equal(struck.vx, 0)
    return struck.vy
  }
  assert.equal(impact(35), 35 * 1.18 / 2)
  assert.ok(impact(170) > 170 * 1.18 / 2)
  assert.ok(Math.abs(impact(435) - 435 * .91) < 1e-9)
})

test('a wall rebound can knock back a following driver without adding momentum', () => {
  const rear = { ...createCar(), vx: 180 }
  const front = { ...createCar(), x: 36, vx: -200 }
  resolveCarContact(rear, front)
  assert.ok(rear.vx < -150 && front.vx > 130)
  assert.equal(rear.vx + front.vx, -20)
})
