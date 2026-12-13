import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDrivingButtons, rockerSteering } from '../src/driving-buttons.ts'

test('driving buttons sample independent touches and keep a quick steering tap', t => {
  class Button extends EventTarget {
    dataset = {}
    constructor(action) {
      super()
      this.action = action
    }
    getAttribute() { return this.action }
    setPointerCapture() {}
    hasPointerCapture() { return false }
  }

  const gas = new Button('gas')
  const left = new Button('left')
  const right = new Button('right')
  const window = new EventTarget()
  let driving = true
  let dialogOpen = false
  const document = Object.assign(new EventTarget(), {
    querySelector: () => ({ matches: () => driving && !dialogOpen }),
    querySelectorAll: () => [gas, left, right],
  })
  Object.assign(globalThis, { window, document })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  const controls = bindDrivingButtons()

  function pointer(target, type, pointerId, clientX = 0) {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, button: 0, pointerType: 'touch', clientX })
    target.dispatchEvent(event)
    return event
  }
  function sample(enabled = true) {
    const input = { left: false, right: false, gas: false, brake: false }
    controls.apply(input, enabled)
    return input
  }

  assert.ok(pointer(gas, 'pointerdown', 1).defaultPrevented)
  assert.equal(sample(false).gas, false)
  pointer(left, 'pointerdown', 2)
  assert.deepEqual(sample(), { left: true, right: false, gas: true, brake: false })
  pointer(window, 'pointerup', 2)
  assert.equal(sample().left, false)
  assert.equal(gas.dataset.held, '')

  pointer(right, 'pointerdown', 3)
  pointer(window, 'pointerup', 3)
  assert.deepEqual(sample(), { left: false, right: true, gas: true, brake: false })
  assert.equal(sample().right, false)

  pointer(right, 'pointerdown', 4)
  pointer(window, 'pointercancel', 4)
  assert.equal(sample().right, false)
  const menu = new Event('contextmenu', { cancelable: true })
  gas.dispatchEvent(menu)
  assert.ok(menu.defaultPrevented)
  window.dispatchEvent(new Event('blur'))
  assert.equal(sample().gas, false)
  assert.equal(gas.dataset.held, undefined)

  left.parentElement = right.parentElement = { getBoundingClientRect: () => ({ left: 100, width: 200 }) }
  pointer(gas, 'pointerdown', 5)
  pointer(left, 'pointerdown', 6, 165)
  const partial = rockerSteering(165, 100, 200)
  assert.ok(partial < 0 && partial > -1)
  assert.deepEqual(sample(), { left: true, right: false, gas: true, brake: false, steering: partial })
  pointer(window, 'pointermove', 6, 200)
  assert.deepEqual(sample(), { left: false, right: false, gas: true, brake: false })
  pointer(window, 'pointermove', 6, 293)
  assert.deepEqual(sample(), { left: false, right: true, gas: true, brake: false })
  assert.equal(right.dataset.held, '')
  window.dispatchEvent(new Event('blur'))
  assert.equal(right.dataset.held, undefined)

  for (const type of ['gesturestart', 'gesturechange']) {
    const gesture = () => new Event(type, { cancelable: true })
    assert.equal(window.dispatchEvent(gesture()), false)
    dialogOpen = true
    assert.equal(window.dispatchEvent(gesture()), true)
    dialogOpen = false
    driving = false
    assert.equal(window.dispatchEvent(gesture()), true)
    driving = true
  }
})
