import assert from 'node:assert/strict'
import test from 'node:test'
import { aimHeading, bindDriveStick, saveSteering, savedSteering, stickSteering } from '../src/drive-stick.ts'
import { fixedStep, stepCar } from '../src/driving.ts'
import { groundPoint, groundScale } from '../src/isometric.ts'

const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle))
const idle = { left: false, right: false, gas: false, brake: false }
const moving = (heading, speed) => ({ x: 0, y: 0, heading, vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed })
/** Which way a step along a heading goes on the screen: right, then down. */
const drawn = heading => {
  const { x, y } = groundPoint(Math.cos(heading), Math.sin(heading))
  return [x, y * groundScale]
}

test('a push on the screen aims along the road drawn that way', () => {
  for (let heading = -3; heading <= 3; heading += .25) {
    assert.ok(Math.abs(turned(aimHeading(...drawn(heading)) - heading)) < 1e-9, `heading ${heading}`)
  }
  // The car starts every track heading 0, which is drawn down and to the right.
  const [right, down] = drawn(0)
  assert.ok(right > 0 && down > 0)
})

test('the stick turns the car the short way, at full lock until it is nearly there', () => {
  const car = moving(0, 300)
  assert.equal(stickSteering(0, car), 0)
  assert.equal(stickSteering(.1, car), .25)
  assert.equal(stickSteering(-.1, car), -.25)
  assert.equal(stickSteering(1, car), 1)
  assert.equal(stickSteering(-1, car), -1)
  assert.equal(stickSteering(Math.PI - .2, car), 1, 'nearly behind, on the right')
  assert.equal(stickSteering(.2 - Math.PI, car), -1, 'nearly behind, on the left')
  assert.equal(stickSteering(2 * Math.PI + .1, car), .25, 'a whole turn on is the same aim')
})

test('a driver who points to the left of the screen goes there, whichever way the car faces', () => {
  for (const heading of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 2, 2.5, -2.5]) {
    const car = moving(heading, 300)
    for (let i = 0; i < 1.5 / fixedStep; i++) {
      stepCar(car, { ...idle, gas: true, steering: stickSteering(aimHeading(-1, 0), car) })
    }
    const [right, down] = (({ x, y }) => [x, y * groundScale])(groundPoint(car.vx, car.vy))
    assert.ok(right < -200 && Math.abs(down) < 12, `from ${heading}: ${right}, ${down}`)
  }
  // Heading down the screen, the bar needs a slide to the right to go left. The stick does that for the driver.
  assert.equal(stickSteering(aimHeading(-1, 0), moving(Math.PI / 4, 300)), 1)
})

test('the car settles on the aim without swinging past it', () => {
  const car = moving(0, 300), aim = Math.PI / 2
  let most = -Infinity
  for (let i = 0; i < 1.5 / fixedStep; i++) {
    stepCar(car, { ...idle, gas: true, steering: stickSteering(aim, car) })
    most = Math.max(most, car.heading)
  }
  assert.ok(most <= aim + .02, `turned as far as ${most}`)
  assert.ok(Math.abs(car.heading - aim) < .03, `ended at ${car.heading}`)
  assert.equal(stickSteering(aim, car), 0)
})

test('a slow phone that works the steering out fifteen times a second still settles on the aim', () => {
  const car = moving(0, 300), aim = Math.PI / 2
  let most = -Infinity, steering = 0
  for (let i = 0; i < 2 / fixedStep; i++) {
    if (i % 8 === 0) steering = stickSteering(aim, car)
    stepCar(car, { ...idle, gas: true, steering })
    most = Math.max(most, car.heading)
  }
  assert.ok(most <= aim + .05, `turned as far as ${most}`)
  assert.ok(Math.abs(car.heading - aim) < .05, `ended at ${car.heading}`)
})

test('a reversing car backs towards the aim behind it, and swings its nose to an aim in front', () => {
  const car = moving(0, -60)
  assert.equal(stickSteering(Math.PI, car), 0, 'straight back')
  // Backing up with the wheels turned one way swings the nose the other (driving.ts).
  for (const [aim, label] of [[Math.PI - .5, 'behind and to one side'], [1, 'in front and to one side']]) {
    const backing = moving(0, -60)
    const before = Math.abs(turned((Math.abs(turned(aim)) > 1.9 ? aim + Math.PI : aim) - backing.heading))
    for (let i = 0; i < .5 / fixedStep; i++) {
      stepCar(backing, { ...idle, brake: true, steering: stickSteering(aim, backing) })
    }
    const after = Math.abs(turned((Math.abs(turned(aim)) > 1.9 ? aim + Math.PI : aim) - backing.heading))
    assert.ok(after < before - .15, `${label}: ${before} to ${after}`)
  }
})

// A ring 132 across with its middle at 86, 566, and one car to aim by.
function ring(t) {
  class Pad extends EventTarget {
    dataset = {}
    innerHTML = ''
    shown = {}
    style = { setProperty: (name, value) => { this.shown[name] = +value }, removeProperty: name => { delete this.shown[name] } }
    getBoundingClientRect() { return { left: 20, top: 500, width: 132, height: 132 } }
    setPointerCapture() {}
    hasPointerCapture() { return false }
    releasePointerCapture() {}
  }
  const pad = new Pad(), window = new EventTarget(), document = new EventTarget()
  Object.assign(globalThis, { window, document })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  const stick = bindDriveStick(pad)
  const pointer = (target, type, pointerId, right, down, buttons = 1) => target.dispatchEvent(Object.assign(
    new Event(type, { cancelable: true }), { pointerId, button: 0, buttons, clientX: 86 + right, clientY: 566 + down }))
  const car = moving(0, 300)
  const sample = (controls = idle, enabled = true) => {
    const next = { ...controls }
    stick.apply(next, car, enabled)
    return next
  }
  return { pad, window, stick, pointer, sample }
}

test('a tap on the ring steers that way, and a thumb in the middle steers nowhere', t => {
  const { pad, window, pointer, sample } = ring(t)
  assert.match(pad.innerHTML, /<svg/)
  assert.deepEqual(sample(), idle)

  // The car heads down and to the right. A tap on the left of the ring is a turn to the car's right.
  pointer(pad, 'pointerdown', 1, -50, 0)
  assert.equal(pad.dataset.held, '')
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 }, 'held')
  pointer(window, 'pointerup', 1, -50, 0, 0)
  assert.equal(pad.dataset.held, undefined)
  assert.deepEqual(sample(), idle)

  pointer(pad, 'pointerdown', 2, 5, -6)
  assert.deepEqual(sample(), idle, 'the middle fifth of the ring')
  pointer(window, 'pointermove', 2, 0, -60)
  assert.deepEqual(sample(), { ...idle, left: true, steering: -1 }, 'slid up the screen')
  pointer(window, 'pointerup', 2, 0, -60, 0)
})

test('a tap that comes and goes between two pictures still steers for one', t => {
  const { pad, window, pointer, sample } = ring(t)
  pointer(pad, 'pointerdown', 1, 0, 55)
  pointer(window, 'pointerup', 1, 0, 55, 0)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })
  assert.deepEqual(sample(), idle)
})

test('keys, a locked grid and leaving the game all come before the stick', t => {
  const { pad, window, stick, pointer, sample } = ring(t)
  pointer(pad, 'pointerdown', 1, -50, 0)
  assert.deepEqual(sample({ ...idle, left: true }), { ...idle, left: true }, 'a steering key is held')
  assert.deepEqual(sample(idle, false), idle, 'not driving yet')
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })

  // A second thumb does not take the ring over.
  pointer(pad, 'pointerdown', 2, 50, 0)
  pointer(window, 'pointerup', 2, 50, 0, 0)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 })

  stick.clear()
  assert.equal(pad.dataset.held, undefined)
  assert.deepEqual(sample(), idle)

  pointer(pad, 'pointerdown', 3, -50, 0)
  pointer(window, 'pointermove', 3, -50, 0, 0)
  assert.deepEqual(sample(), { ...idle, right: true, steering: 1 }, 'the tap itself')
  assert.deepEqual(sample(), idle, 'a move with no button held is a missed release')
})

test('in a room the ring sends where to go and leaves the steering to the server', t => {
  const { pad, window, stick, pointer } = ring(t)
  const sent = (controls = idle, enabled = true) => {
    const next = { ...controls }
    stick.point(next, enabled)
    return next
  }
  assert.deepEqual(sent(), idle)
  pointer(pad, 'pointerdown', 1, -50, 0)
  assert.deepEqual(sent(), { ...idle, aim: Math.round(aimHeading(-1, 0) * 100) / 100 })
  assert.deepEqual(sent({ ...idle, left: true }), { ...idle, left: true }, 'a steering key is held')
  assert.deepEqual(sent(idle, false), idle, 'not driving yet')
  pointer(window, 'pointermove', 1, 4, 4)
  assert.deepEqual(sent(), idle, 'the middle of the ring')
  pointer(window, 'pointerup', 1, 4, 4, 0)
  pointer(pad, 'pointerdown', 2, 0, 50)
  pointer(window, 'pointerup', 2, 0, 50, 0)
  assert.equal(typeof sent().aim, 'number', 'a quick tap is sent once')
  assert.deepEqual(sent(), idle)
})

test('the button stays inside the ring however far out the thumb is', t => {
  const { pad, window, pointer } = ring(t)
  pointer(pad, 'pointerdown', 1, 33, 0)
  assert.deepEqual(pad.shown, { '--stick-x': .5, '--stick-y': 0 })
  pointer(window, 'pointermove', 1, 300, 400)
  assert.ok(Math.abs(Math.hypot(pad.shown['--stick-x'], pad.shown['--stick-y']) - 1) < 1e-9)
  pointer(window, 'pointerup', 1, 300, 400, 0)
  assert.deepEqual(pad.shown, {})
})

test('the stick is the choice until the driver picks the bar', t => {
  const kept = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const browser = value => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true })
  t.after(() => before ? Object.defineProperty(globalThis, 'localStorage', before) : delete globalThis.localStorage)
  browser({ getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) })
  assert.equal(savedSteering(), 'stick')
  saveSteering('bar')
  assert.equal(savedSteering(), 'bar')
  kept.set('rally-steering', 'something else')
  assert.equal(savedSteering(), 'stick')
  browser({ getItem() { throw new Error('private browsing') }, setItem() { throw new Error('private browsing') } })
  saveSteering('bar')
  assert.equal(savedSteering(), 'stick')
})
