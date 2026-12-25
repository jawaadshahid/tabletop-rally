import assert from 'node:assert/strict'
import test from 'node:test'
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
    assert.equal(followInput(aim, false).steering, 0)
  }
})

test('held screen position reprojects, reverse latches only on press, cancellation releases', () => {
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
  assert.ok(read().brake)
  press('pointermove', 700)
  assert.ok(read().brake)
  press('pointerup', 700)
  assert.deepEqual(read(), {})
  press('pointerdown', 700)
  assert.ok(read().gas && !read().steering)
  view.y = 100
  assert.ok(read().right)
  press('pointercancel', 700)
  assert.deepEqual(read(), {})
  view.y = 0
  press('pointerdown', 150)
  assert.ok(read().gas)
})
