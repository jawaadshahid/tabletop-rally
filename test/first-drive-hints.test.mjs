import assert from 'node:assert/strict'
import test from 'node:test'
import { fixedStep, stepCar } from '../src/driving.ts'
import { firstDriveHints, savedHints } from '../src/first-drive-hints.ts'

const frame = 1 / 60
const idle = { left: false, right: false, gas: false, brake: false }
const cruising = { vx: 200, vy: 0, phase: 'surface', charge: 1 }
const boostKeys = 'Boost: hold Left Shift.', boostTouch = 'Boost: press the top of the Gas pedal, or double tap Gas and hold.'
/** A driver with their own record of what has been shown, as the browser would keep it. */
function driver({ touch = false, steering = 'stick', shown = {} } = {}) {
  const saves = []
  const hints = firstDriveHints(() => touch, () => steering, shown, kept => saves.push({ ...kept }))
  /** Drives for a while and returns each different line seen, in order, with undefined for an empty line. */
  const drive = (seconds, car = cruising, controls = { ...idle, gas: true }, free = true) => {
    const seen = []
    for (let t = 0; t < seconds; t += frame) {
      const line = hints.step(car, controls, frame, free)
      if (!seen.length || seen.at(-1) !== line) seen.push(line)
    }
    return seen
  }
  return { drive, saves, shown, hints, set steering(choice) { steering = choice } }
}

test('a keyboard driver is left alone at first, then told how to boost, and the line clears by itself', () => {
  const { drive, shown } = driver()
  assert.deepEqual(drive(3.5), [undefined], 'nothing while they find the pedals')
  assert.deepEqual(drive(2), [undefined, boostKeys])
  assert.deepEqual(drive(8), [boostKeys, undefined], 'gone after about seven seconds')
  assert.equal(shown.boost, 1)
  assert.deepEqual(drive(15), [undefined], 'and not straight back')
})

test('standing still, pausing, a crash or a busy status line do not use up a hint', () => {
  const { drive, hints } = driver()
  assert.deepEqual(drive(30, { ...cruising, vx: 0 }), [undefined], 'parked on the grid')
  assert.deepEqual(drive(30, { ...cruising, phase: 'crashed' }), [undefined])
  drive(4.5)
  assert.equal(hints.showing, 'boost')
  for (let i = 0; i < 6000; i++) hints.step(cruising, idle, 0)
  assert.equal(hints.showing, 'boost', 'paused: it waits')
  assert.deepEqual(drive(20, cruising, { ...idle, gas: true }, false), [undefined], 'the lap time has the line')
  assert.deepEqual(drive(1), [boostKeys], 'and the hint is still owed its seven seconds')
})

test('boosting clears the boost line for good, and then there is nothing left to say', () => {
  const { drive, shown, saves } = driver()
  drive(4.5)
  assert.deepEqual(drive(1, cruising, { ...idle, gas: true, boost: true }).at(-1), undefined)
  assert.equal(shown.boost, 3)
  assert.equal(saves.length, 1, 'kept in the browser at once')
  assert.deepEqual(drive(300), [undefined])
})

test('a line that is never acted on is shown three times and then given up on', () => {
  const { drive, shown } = driver()
  assert.equal(drive(200).filter(Boolean).length, 3)
  assert.equal(shown.boost, 3)
  assert.deepEqual(drive(200), [undefined])
})

test('a driver who boosts unprompted never sees the line, but a brake press or an empty boost is not boosting', () => {
  const trying = driver()
  trying.drive(2, cruising, { ...idle, gas: true, boost: true, brake: true })
  trying.drive(1, { ...cruising, charge: 0 }, { ...idle, gas: true, boost: true })
  assert.deepEqual(trying.shown, {})
  const { drive, shown } = driver()
  drive(1, cruising, { ...idle, gas: true, boost: true })
  assert.deepEqual(shown, { boost: 3 })
  assert.deepEqual(drive(120), [undefined])
})

test('on touch the ring is mentioned once, before the pedals, in the touch controls\' own words', () => {
  const { drive, shown } = driver({ touch: true })
  assert.deepEqual(drive(5).at(-1), 'Prefer a steering bar? Pause, open Settings, then Controls.')
  drive(8)
  assert.equal(shown.steering, 3, 'a one-off: nothing on the track answers it')
  assert.deepEqual(drive(21).at(-1), boostTouch)
})

test('whoever already steers with the bar is not told about it, and switching takes the line away', () => {
  const bar = driver({ touch: true, steering: 'bar' })
  assert.deepEqual(bar.drive(5).at(-1), boostTouch)
  assert.equal(bar.shown.steering, 3)
  const switching = driver({ touch: true })
  switching.drive(5)
  switching.steering = 'bar'
  assert.deepEqual(switching.drive(1).at(-1), undefined)
  assert.deepEqual(switching.drive(6).at(-1), boostTouch, 'the pedals come next, after a moment')
})

test('what an earlier visit taught stays taught, and a browser that keeps nothing starts from the beginning', () => {
  const { drive } = driver({ touch: true, shown: { steering: 3, boost: 3 } })
  assert.deepEqual(drive(300), [undefined])
  // No storage here, as in private browsing.
  assert.deepEqual(savedHints(), {})
  assert.deepEqual(driver({ shown: { boost: 'often' } }).drive(5).at(-1), boostKeys)
})

test('the game\'s own boost, driven as the line says, is what clears it', () => {
  const shown = {}, hints = firstDriveHints(() => false, () => 'stick', shown, () => {})
  const car = { x: 0, y: 0, heading: 0, vx: 0, vy: 0, phase: 'surface' }
  const hold = (seconds, controls) => { for (let t = 0; t < seconds; t += fixedStep) { stepCar(car, { ...idle, ...controls }); hints.step(car, { ...idle, ...controls }, fixedStep) } }
  hold(2, { gas: true })
  assert.deepEqual(shown, {}, 'plain driving teaches nothing')
  hold(1, { gas: true, boost: true })
  assert.equal(shown.boost, 3)
})
