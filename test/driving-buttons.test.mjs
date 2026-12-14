import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDrivingButtons } from '../src/driving-buttons.ts'

test('presses and drags across full touch zones track each thumb independently', t => {
  class Slider extends EventTarget {
    style = { setProperty() {}, removeProperty() {} }
    constructor(axis) {
      super()
      this.dataset = { driveSlider: axis }
    }
    get clientWidth() { return this.getBoundingClientRect().width }
    get clientHeight() { return this.getBoundingClientRect().height }
    getBoundingClientRect() {
      return this.dataset.driveSlider === 'steering'
        ? { left: 0, top: 100, width: 304, height: 180 }
        : { left: 703, top: 100, width: 194, height: 281 }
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

  assert.ok(pointer(steer, 'pointerdown', 1, 152, 136).defaultPrevented)
  pointer(pedal, 'pointerdown', 2, 850, 240.5)
  assert.deepEqual(sample(), idle)

  pointer(window, 'pointermove', 1, 184.5, 140)
  pointer(window, 'pointermove', 2, 850, 208)
  assert.deepEqual(sample(false), idle)
  assert.deepEqual(sample(), { ...idle, right: true, gas: true, steering: .45, pedal: .45 })
  assert.deepEqual(sample(true, { ...idle, left: true, brake: true }), { ...idle, left: true, brake: true })

  pointer(window, 'pointermove', 1, 219, 140)
  pointer(window, 'pointermove', 2, 850, 360)
  assert.deepEqual(sample(), { ...idle, right: true, brake: true, steering: 1, pedal: 1 })
  pointer(window, 'pointercancel', 2, 850, 360)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  assert.equal(pedal.dataset.held, undefined)

  pointer(window, 'pointerup', 1, 219, 140)
  pointer(steer, 'pointerdown', 3, 152, 225)
  pointer(window, 'pointermove', 3, 87, 225)
  pointer(window, 'pointerup', 3, 87, 225)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -1 })
  assert.deepEqual(sample(), idle)

  pointer(pedal, 'pointerdown', 4, 880, 124)
  assert.deepEqual(sample(), { ...idle, gas: true, pedal: 1 })
  pointer(window, 'pointermove', 4, 880, 156.5)
  assert.deepEqual(sample(), { ...idle, gas: true, pedal: .45 })
  pointer(window, 'pointerup', 4, 880, 156.5)
  assert.deepEqual(sample(), idle)

  pointer(pedal, 'pointerdown', 5, 800, 240.5)
  assert.deepEqual(sample(), idle)
  pointer(window, 'pointerup', 5, 800, 240.5)
  pointer(pedal, 'pointerdown', 6, 720, 290)
  assert.deepEqual(sample(), { ...idle, brake: true, pedal: .75 })
  window.dispatchEvent(new Event('blur'))
  assert.deepEqual(sample(), idle)
  assert.equal(pedal.dataset.held, undefined)

  pointer(steer, 'pointerdown', 7, 20, 138)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -1 })
  pointer(window, 'pointermove', 7, 52.5, 138)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -.45 })
  pointer(window, 'pointerup', 7, 52.5, 138)
  assert.deepEqual(sample(), idle)

  pointer(steer, 'pointerdown', 8, 152, 190)
  assert.deepEqual(sample(), idle)
  pointer(window, 'pointerup', 8, 152, 190)
  pointer(steer, 'pointerdown', 9, 201.5, 253)
  assert.deepEqual(sample(), { ...idle, right: true, steering: .75 })
  pointer(window, 'pointercancel', 9, 201.5, 253)
  assert.deepEqual(sample(), idle)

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
