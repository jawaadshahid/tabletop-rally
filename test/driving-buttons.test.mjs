import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDrivingButtons } from '../src/driving-buttons.ts'
import { pedalAt } from '../src/drive-pedals.ts'
import { stepCar } from '../src/driving.ts'

test('a leftward slide from gas reaches either pedal without dropping input', () => {
  for (const scale of [.8, 1]) {
    const bounds = { left: 123, top: 65, width: 190 * scale, height: 175 * scale }
    const at = (x, y, previous) => pedalAt(bounds, 123 + x * scale, 65 + y * scale, previous)
    assert.equal(at(95, 125), undefined, 'a fresh tap in the gap stays neutral')
    for (const [x, y, target] of [[55, 130, 'brake'], [95, 45, 'boost']]) {
      let held = at(139, 123)
      const changes = [held]
      for (let i = 1; i <= 100; i++) {
        const t = 1 - Math.abs(50 - i) / 50
        const next = at(139 + (x - 139) * t, 123 + (y - 123) * t, held)
        if (next !== held) changes.push(next)
        held = next
      }
      assert.deepEqual(changes, ['gas', target, 'gas'])
    }
  }
})

test('presses and drags across full touch zones track each thumb independently', t => {
  class Slider extends EventTarget {
    parentElement = { after() {} }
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
        : { left: 703, top: 100, width: 190, height: 175 }
    }
    setPointerCapture() {}
    hasPointerCapture() { return false }
  }

  const steer = new Slider('steering')
  const pedal = new Slider('pedals')
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), {
    createElement: () => ({ setAttribute() {} }),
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
  const press = (id = 2) => pointer(pedal, 'pointerdown', id, 842, 223)
  press()
  assert.deepEqual(sample(), { ...idle, gas: true })
  pointer(window, 'pointermove', 1, 184.5, 140)
  assert.deepEqual(sample(false), idle)
  assert.deepEqual(sample(), { ...idle, right: true, gas: true, steering: .45 })
  assert.deepEqual(sample(true, { ...idle, left: true, brake: true }), { ...idle, left: true, brake: true })

  pointer(window, 'pointermove', 1, 219, 140)
  // Keep the steering thumb planted during a 100 ms brake tap and return to gas.
  const car = { x: 0, y: 0, heading: 0, vx: 420, vy: 0 }
  for (let i = 0; i < 12; i++) stepCar(car, sample())
  assert.equal(car.slide ?? 0, 0)
  pointer(window, 'pointermove', 2, 758, 230)
  for (let i = 0; i < 12; i++) stepCar(car, sample())
  assert.ok(car.slide > .1)
  pointer(window, 'pointermove', 2, 842, 223)
  for (let i = 0; i < 60; i++) stepCar(car, sample())
  assert.ok(car.slide > .5)
  pointer(window, 'pointermove', 2, 798, 145)
  assert.deepEqual(sample(), { ...idle, right: true, gas: true, boost: true, steering: 1 })
  pointer(window, 'pointermove', 2, 758, 230)
  assert.deepEqual(sample(), { ...idle, right: true, brake: true, steering: 1 })
  pointer(window, 'pointermove', 2, 500, 90)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  pointer(window, 'pointermove', 2, 758, 230)
  pointer(window, 'pointercancel', 2, 758, 230)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  assert.equal(pedal.dataset.held, undefined)

  pointer(window, 'pointerup', 1, 219, 140)
  pointer(steer, 'pointerdown', 3, 152, 225)
  pointer(window, 'pointermove', 3, 87, 225)
  pointer(window, 'pointerup', 3, 87, 225)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -1 })
  assert.deepEqual(sample(), idle)

  // Two quick taps followed by a hold. A second pointer cannot steal the pedal.
  for (let i = 0; i < 2; i++) {
    press()
    pointer(window, 'pointerup', 2, 842, 223)
    assert.deepEqual(sample(), idle)
  }
  press()
  pointer(pedal, 'pointerdown', 5, 758, 230)
  pointer(window, 'pointerup', 5, 758, 230)
  assert.deepEqual(sample(), { ...idle, gas: true })
  pointer(pedal, 'lostpointercapture', 2, 842, 223)
  assert.deepEqual(sample(), idle)

  press()
  window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 2, buttons: 0, clientX: 842, clientY: 223 }))
  assert.deepEqual(sample(), idle)
  // Lifting steering first must not release a held boost.
  pointer(steer, 'pointerdown', 1, 210, 160)
  pointer(pedal, 'pointerdown', 2, 798, 145)
  sample()
  pointer(window, 'pointerup', 1, 210, 160)
  assert.deepEqual(sample(), { ...idle, gas: true, boost: true })
  document.dispatchEvent(Object.assign(new Event('touchcancel'), { touches: [] }))
  assert.deepEqual(sample(), idle)

  for (const type of ['blur', 'resize', 'pagehide', 'fullscreenchange', 'visibilitychange']) {
    press()
    pointer(steer, 'pointerdown', 3, 90, 160)
    document.hidden = true
    const target = type.endsWith('change') ? document : window
    target.dispatchEvent(new Event(type))
    assert.deepEqual(sample(), idle, type)
    assert.equal(pedal.dataset.held, undefined)
    assert.equal(steer.dataset.held, undefined)
  }
  press()
  document.dispatchEvent(Object.assign(new Event('touchend'), { touches: [{}] }))
  assert.equal(sample().gas, true)
  document.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] }))
  assert.deepEqual(sample(), idle)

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

  for (const type of ['touchstart', 'dblclick', 'contextmenu', 'selectstart', 'dragstart']) {
    for (const selector of ['[data-drive-slider]', '#game', 'main.driving canvas', 'input']) {
      document.closest = rule => rule.split(', ').includes(selector)
      const event = new Event(type, { cancelable: true })
      document.dispatchEvent(event)
      assert.equal(event.defaultPrevented, selector !== 'input', type + ' on ' + selector)
    }
  }
})

test('document zoom prevention leaves single touches and native input events alone', t => {
  const document = Object.assign(new EventTarget(), { querySelectorAll: () => [] })
  Object.assign(globalThis, { window: new EventTarget(), document })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  bindDrivingButtons()

  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    assert.equal(document.dispatchEvent(new Event(type, { cancelable: true })), false, type)
  }
  for (const count of [1, 2, 3]) {
    const move = Object.assign(new Event('touchmove', { cancelable: true }), { touches: Array(count) })
    assert.equal(document.dispatchEvent(move), count === 1)
  }
  for (const type of ['touchstart', 'touchend', 'click', 'focus', 'beforeinput', 'input', 'selectstart']) {
    assert.equal(document.dispatchEvent(new Event(type, { cancelable: true })), true, type)
  }
})
