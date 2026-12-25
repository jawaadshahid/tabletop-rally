import assert from 'node:assert/strict'
import test from 'node:test'
import { stepCar } from '../src/driving.ts'
import { bindFollow, fingerAim, followInput } from '../src/follow-finger.ts'
import { groundPoint, groundScale, cameraPitch } from '../src/isometric.ts'
import { trackHalfHeight } from '../src/track-camera.ts'

test('aim follows the perspective camera at driver height in portrait and landscape', () => {
  const car = { x: 80, y: -20, z: 50, heading: 0 }
  const view = { x: 120, y: 20, z: 20 }
  for (const [width, height, shared] of [[400, 800, false], [800, 400, { width: 740, height: 450 }]]) {
    const p = groundPoint(car.x + 100 - view.x, car.y - view.y)
    const tilt = Math.cos(cameraPitch)
    const scale = height / (2 * trackHalfHeight(width, height, shared)) * 1200 / (1200 - p.y * tilt - 30 * groundScale)
    const aim = fingerAim({ car, view, shared }, width, height, width / 2 + p.x * scale, height / 2 + (p.y * groundScale - 30 * tilt) * scale)
    assert.ok(Math.abs(aim.distance - 100) < 1e-6)
    assert.equal(followInput(aim).followHeading, 0)
  }
})

test('held screen position reprojects, rear touches and drags drive forwards, cancellation releases', () => {
  const area = new EventTarget()
  area.getBoundingClientRect = () => ({ left: 0, top: 0, width: 910, height: 500 })
  area.setPointerCapture = () => {}
  area.hasPointerCapture = () => false
  globalThis.window = new EventTarget()
  const drive = bindFollow(area, () => true)
  delete globalThis.window
  const view = { x: 0, y: 0, z: 0 }
  const car = { ...view, heading: -Math.PI / 4 }
  drive.observe({ view, car, shared: false })
  const press = (type, x) => area.dispatchEvent(Object.assign(new Event(type), { pointerId: 5, button: 0, buttons: 1, clientX: x, clientY: 250 }))
  const read = () => { const c = {}; drive.apply(c); return c }
  press('pointerdown', 380)
  assert.ok(read().gas && !read().brake)
  press('pointermove', 700)
  assert.ok(read().gas && !read().brake)
  press('pointerup', 700)
  assert.deepEqual(read(), {})
  press('pointerdown', 700)
  assert.ok(read().gas && !read().left && !read().right)
  view.y = 100
  assert.ok(read().right)
  press('pointercancel', 700)
  assert.deepEqual(read(), {})
  view.y = 0
  press('pointerdown', 150)
  assert.ok(read().gas)
})

test('a held target directly behind pivots in place before driving forward', () => {
  const car = { x: 0, y: 0, z: 0, heading: -Math.PI / 4, vx: 0, vy: 0 }
  const scene = { view: { ...car }, car, shared: false }
  const aim = x => followInput(fingerAim(scene, 910, 500, x, 250))
  assert.ok(!aim(455).gas)
  for (const x of [445, 380, 150]) {
    const input = aim(x)
    assert.ok(input.gas && !input.brake)
    assert.equal(input.followHeading, 3 * Math.PI / 4)
  }
  const input = aim(445)
  for (let i = 0; i < 39; i++) stepCar(car, input)
  assert.equal(car.x, 0)
  assert.equal(car.y, 0)
  assert.ok(Math.abs(car.heading - input.followHeading) < .08)
  for (let i = 0; i < 30; i++) stepCar(car, input)
  assert.ok(Math.abs(car.heading - input.followHeading) < 1e-8)
  assert.ok(car.x < 0 && car.y > 0)
})

test('shortest turn crosses the angle wrap and stops on release', () => {
  const car = { x: 0, y: 0, heading: Math.PI - .2, vx: 0, vy: 0 }
  stepCar(car, { gas: true, followHeading: -Math.PI + .2 })
  assert.ok(car.heading > Math.PI - .2 && car.heading < Math.PI)
  const stopped = car.heading
  stepCar(car, { gas: false, left: false, right: false, brake: false })
  assert.equal(car.heading, stopped)
})

test('a moving U-turn sheds forward speed before driving toward the target', () => {
  const car = { x: 0, y: 0, heading: 0, vx: 435, vy: 0 }
  for (let i = 0; i < 35; i++) stepCar(car, { gas: true, followHeading: Math.PI })
  assert.ok(car.x < 30 && car.y === 0 && car.vx === 0)
  for (let i = 0; i < 30; i++) stepCar(car, { gas: true, followHeading: Math.PI })
  assert.ok(car.vx < 0)
})
