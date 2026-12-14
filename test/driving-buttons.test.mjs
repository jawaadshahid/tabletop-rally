import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDrivingButtons } from '../src/driving-buttons.ts'

test('two broad touch zones start neutral and track each thumb independently', t => {
  class Slider extends EventTarget {
    clientWidth = 304
    clientHeight = 281
    style = { setProperty() {}, removeProperty() {} }
    constructor(axis) {
      super()
      this.dataset = { driveSlider: axis }
    }
    setPointerCapture() {}
    hasPointerCapture() { return false }
  }

  const steer = new Slider('steering')
  const pedal = new Slider('throttle')
  const window = new EventTarget()
  let driving = true
  let dialogOpen = false
  const document = Object.assign(new EventTarget(), {
    querySelector: () => ({ matches: () => driving && !dialogOpen }),
    querySelectorAll: () => [steer, pedal],
  })
  Object.assign(globalThis, { window, document })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  const controls = bindDrivingButtons()

  function pointer(target, type, pointerId, clientX, clientY) {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, button: 0, pointerType: 'touch', clientX, clientY })
    target.dispatchEvent(event)
    return event
  }
  const idle = { left: false, right: false, gas: false, brake: false }
  function sample(enabled = true, keys = idle) {
    const input = { ...keys }
    controls.apply(input, enabled)
    return input
  }

  assert.ok(pointer(steer, 'pointerdown', 1, 24, 136).defaultPrevented)
  pointer(pedal, 'pointerdown', 2, 811, 332)
  assert.deepEqual(sample(), idle)

  pointer(window, 'pointermove', 1, 56.5, 140)
  pointer(window, 'pointermove', 2, 800, 299.5)
  assert.deepEqual(sample(false), idle)
  assert.deepEqual(sample(), { ...idle, right: true, gas: true, steering: .45, pedal: .45 })
  assert.deepEqual(sample(true, { ...idle, left: true, brake: true }), { ...idle, left: true, brake: true })

  pointer(window, 'pointermove', 1, 91, 140)
  pointer(window, 'pointermove', 2, 800, 400)
  assert.deepEqual(sample(), { ...idle, right: true, brake: true, steering: 1, pedal: 1 })
  pointer(window, 'pointercancel', 2, 800, 400)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  assert.equal(pedal.dataset.held, undefined)

  pointer(window, 'pointerup', 1, 91, 140)
  pointer(steer, 'pointerdown', 3, 180, 220)
  pointer(window, 'pointermove', 3, 115, 220)
  pointer(window, 'pointerup', 3, 115, 220)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -1 })
  assert.deepEqual(sample(), idle)

  pointer(pedal, 'pointerdown', 4, 810, 200)
  pointer(window, 'pointermove', 4, 810, 135)
  window.dispatchEvent(new Event('blur'))
  assert.deepEqual(sample(), idle)
  assert.equal(pedal.dataset.held, undefined)

  const menu = new Event('contextmenu', { cancelable: true })
  steer.dispatchEvent(menu)
  assert.ok(menu.defaultPrevented)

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
