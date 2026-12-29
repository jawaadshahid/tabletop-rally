import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDrivingButtons } from '../src/driving-buttons.ts'
import { pedalAt } from '../src/drive-pedals.ts'
import { stepCar } from '../src/driving.ts'

test('a slide from gas reaches either pedal without dropping input', () => {
  for (const scale of [.8, 1]) {
    const bounds = { left: 123, top: 65, width: 164 * scale, height: 124 * scale }
    const at = (x, y, previous) => pedalAt(bounds, 123 + x * scale, 65 + y * scale, previous)
    assert.equal(at(68, 95), undefined, 'a fresh tap in the gap stays neutral')
    for (const [x, y, target] of [[32, 92, 'brake'], [118, 16, 'boost']]) {
      let held = at(118, 78)
      const changes = [held]
      for (let i = 1; i <= 100; i++) {
        const t = 1 - Math.abs(50 - i) / 50
        const next = at(118 + (x - 118) * t, 78 + (y - 78) * t, held)
        if (next !== held) changes.push(next)
        held = next
      }
      assert.deepEqual(changes, ['gas', target, 'gas'])
    }
  }
})

// A steering bar and a pedal panel, with a clock that moves on between touches.
function touchscreen(t) {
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
        ? { left: 0, top: 100, width: 248, height: 92 }
        : { left: 703, top: 100, width: 164, height: 124 }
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
    querySelector: () => null, // no button for what a car carries
  })
  Object.assign(globalThis, { window, document })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  const controls = bindDrivingButtons()

  let now = 0
  function pointer(target, type, pointerId, clientX, clientY, wait = 400) {
    now += wait
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, button: 0, pointerType: 'touch', clientX, clientY })
    Object.defineProperty(event, 'timeStamp', { value: now })
    target.dispatchEvent(event)
    return event
  }
  const idle = { left: false, right: false, gas: false, brake: false }
  function sample(enabled = true, keys = idle) {
    const input = { ...keys }
    controls.apply(input, enabled)
    return input
  }
  return { steer, pedal, window, document, pointer, idle, sample }
}

test('presses and drags across full touch zones track each thumb independently', t => {
  const { steer, pedal, window, document, pointer, idle, sample } = touchscreen(t)

  assert.ok(pointer(steer, 'pointerdown', 1, 124, 136).defaultPrevented)
  const press = (id = 2) => pointer(pedal, 'pointerdown', id, 821, 178)
  press()
  assert.deepEqual(sample(), { ...idle, gas: true })
  pointer(window, 'pointermove', 1, 163, 140)
  assert.deepEqual(sample(false), idle)
  assert.deepEqual(sample(), { ...idle, right: true, gas: true, steering: .45 })
  assert.deepEqual(sample(true, { ...idle, left: true, brake: true }), { ...idle, left: true, brake: true })

  pointer(window, 'pointermove', 1, 205, 140)
  // Keep the steering thumb planted during a 100 ms brake tap and return to gas.
  const car = { x: 0, y: 0, heading: 0, vx: 420, vy: 0 }
  for (let i = 0; i < 12; i++) stepCar(car, sample())
  assert.equal(car.slide ?? 0, 0)
  pointer(window, 'pointermove', 2, 735, 192)
  for (let i = 0; i < 12; i++) stepCar(car, sample())
  assert.ok(car.slide > .1)
  pointer(window, 'pointermove', 2, 821, 178)
  for (let i = 0; i < 60; i++) stepCar(car, sample())
  assert.ok(car.slide > .5)
  pointer(window, 'pointermove', 2, 821, 116)
  assert.deepEqual(sample(), { ...idle, right: true, gas: true, boost: true, steering: 1 })
  pointer(window, 'pointermove', 2, 735, 192)
  assert.deepEqual(sample(), { ...idle, right: true, brake: true, steering: 1 })
  pointer(window, 'pointermove', 2, 500, 90)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  pointer(window, 'pointermove', 2, 735, 192)
  pointer(window, 'pointercancel', 2, 735, 192)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  assert.equal(pedal.dataset.held, undefined)

  pointer(window, 'pointerup', 1, 205, 140)
  pointer(steer, 'pointerdown', 3, 124, 180)
  pointer(window, 'pointermove', 3, 43, 180)
  pointer(window, 'pointerup', 3, 43, 180)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -1 })
  assert.deepEqual(sample(), idle)

  // Separate taps followed by a hold. A second pointer cannot steal the pedal.
  for (let i = 0; i < 2; i++) {
    press()
    pointer(window, 'pointerup', 2, 821, 178)
    assert.deepEqual(sample(), idle)
  }
  press()
  pointer(pedal, 'pointerdown', 5, 735, 192)
  pointer(window, 'pointerup', 5, 735, 192)
  assert.deepEqual(sample(), { ...idle, gas: true })
  pointer(pedal, 'lostpointercapture', 2, 821, 178)
  assert.deepEqual(sample(), idle)

  press()
  window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 2, buttons: 0, clientX: 821, clientY: 178 }))
  assert.deepEqual(sample(), idle)
  // Lifting steering first must not release a held boost.
  pointer(steer, 'pointerdown', 1, 210, 160)
  pointer(pedal, 'pointerdown', 2, 821, 116)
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
  pointer(window, 'pointermove', 7, 59, 138)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -.45 })
  pointer(window, 'pointerup', 7, 59, 138)
  assert.deepEqual(sample(), idle)

  pointer(steer, 'pointerdown', 8, 124, 190)
  assert.deepEqual(sample(), idle)
  pointer(window, 'pointerup', 8, 124, 190)
  pointer(steer, 'pointerdown', 9, 183.4, 180)
  assert.deepEqual(sample(), { ...idle, right: true, steering: .75 })
  pointer(window, 'pointercancel', 9, 183.4, 180)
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

test('a double tap on gas boosts until the thumb lifts or leaves the pedal', t => {
  const { pedal, window, pointer, idle, sample } = touchscreen(t)
  const gas = [821, 178], brake = [735, 192], boost = [821, 116]
  const down = (wait, at = gas) => pointer(pedal, 'pointerdown', 1, ...at, wait)
  const move = at => pointer(window, 'pointermove', 1, ...at, 20)
  const up = (wait, at = gas, type = 'pointerup') => pointer(window, type, 1, ...at, wait)
  const accelerating = { ...idle, gas: true }, boosting = { ...idle, gas: true, boost: true }

  down(1000)
  assert.deepEqual(sample(), accelerating)
  up(100)
  down(150)
  assert.deepEqual(sample(), boosting)
  assert.equal(pedal.dataset.held, 'boost')
  move([815, 170])
  assert.deepEqual(sample(), boosting, 'a moving thumb keeps boosting')
  up(2000)
  assert.deepEqual(sample(), idle)
  down(100)
  assert.deepEqual(sample(), accelerating, 'a long boost is not a tap')
  up(100)

  // Too slow, a long first press, a cancelled one or another pedal: ordinary gas.
  down(400)
  assert.deepEqual(sample(), accelerating)
  up(500)
  down(100)
  assert.deepEqual(sample(), accelerating)
  up(100, gas, 'pointercancel')
  down(100)
  assert.deepEqual(sample(), accelerating)
  up(500)
  down(1000, brake)
  up(100, brake)
  down(100)
  assert.deepEqual(sample(), accelerating)
  up(500)

  // Braking ends the boost. Coming back to gas does not restart it, sliding up does.
  down(1000)
  up(100)
  down(100)
  move(brake)
  assert.deepEqual(sample(), { ...idle, brake: true })
  move(gas)
  assert.deepEqual(sample(), accelerating)
  move(boost)
  assert.deepEqual(sample(), boosting)
  up(100, boost)

  // Leaving the game forgets the first tap.
  down(1000)
  up(100)
  window.dispatchEvent(new Event('blur'))
  down(50)
  assert.deepEqual(sample(), accelerating)
})

test('document zoom prevention leaves single touches and native input events alone', t => {
  const document = Object.assign(new EventTarget(), { querySelectorAll: () => [], querySelector: () => null })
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

test('there is a button for everything carried, the newest biggest, and each uses its own', t => {
  const button = kind => Object.assign(new EventTarget(), { dataset: { carried: kind }, hidden: true, style: {}, classes: new Set(), setAttribute() {},
    classList: { toggle(name, on) { this.on = { ...this.on, [name]: on } } } })
  const buttons = ['slick', 'jets', 'horn'].map(button), panel = { hidden: true, querySelectorAll: () => buttons }
  const window = new EventTarget(), document = Object.assign(new EventTarget(), { querySelectorAll: () => [], querySelector: name => name === '#use-buttons' ? panel : null })
  Object.assign(globalThis, { window, document })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  let now = 1000
  t.mock.method(performance, 'now', () => now)
  const controls = bindDrivingButtons(), sent = () => { const input = {}; controls.apply(input); return input.use }
  controls.carried(['jets', 'slick'])
  assert.deepEqual([panel.hidden, ...buttons.map(b => b.hidden)], [false, false, false, true])
  assert.deepEqual(buttons.slice(0, 2).map(b => b.classList.on.newest), [false, true])
  assert.equal(sent(), undefined)
  buttons[0].dispatchEvent(new Event('pointerdown', { cancelable: true }))
  assert.equal(sent(), 'slick')
  now += 250
  assert.equal(sent(), undefined, 'one press')
  buttons[1].dispatchEvent(new Event('pointerdown', { cancelable: true }))
  assert.equal(sent(), undefined, 'a second tap at once was not meant for the one that moved up')
  now += 300
  buttons[1].dispatchEvent(new Event('pointerdown', { cancelable: true }))
  assert.equal(sent(), 'jets')
  controls.carried([])
  assert.equal(panel.hidden, true)
})
