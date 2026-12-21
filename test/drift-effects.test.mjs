import assert from 'node:assert/strict'
import test from 'node:test'
import { stepCar } from '../src/driving.ts'
import { tyreTrail } from '../src/drift-effects.ts'
import { floorScale, ramp, soloCar, soloSurface, stepSoloCar } from '../src/desk-drop-solo-physics.ts'

const pose = { x: 0, y: 0, z: 0, heading: 0, phase: 'surface', slide: .8 }
const flat = () => ({ height: 0 })

test('slip drives effects even with a full meter or active boost, and stops on lift', () => {
  for (const boost of [false, true]) {
    const car = { ...pose, slide: 0, vx: 420, vy: 0 }
    const input = { gas: true, right: true, left: false, brake: false, boost }
    stepCar(car, { ...input, brake: true, gas: false, boost: false })
    assert.equal(car.slide, 0)
    for (let i = 0; i < 30; i++) stepCar(car, input)
    assert.ok(car.slide > .5)
    stepCar(car, { ...input, gas: false, boost: false })
    assert.equal(car.slide, 0)
  }
})

test('marks follow rear tyres and skip unsupported wheels', () => {
  const trail = tyreTrail((x, y) => y > 0 ? flat() : undefined)
  trail(pose, 0)
  const [segment] = trail({ ...pose, x: 10 }, 30)
  assert.equal(segment.start.left, undefined)
  assert.deepEqual(segment.start.right, { x: -11.6, y: 8.2, z: .58 })
  assert.ok(segment.end.smoke)
  assert.equal(trail(undefined, 2000).length, 0)
})

test('skid spacing narrows across the direction of travel in either drift direction', () => {
  const direction = .72
  for (const degrees of [0, 30, -30, 45, -45, 60, -60]) {
    const trail = tyreTrail(flat)
    const slip = degrees * Math.PI / 180
    const car = { ...pose, heading: direction + slip }
    trail(car, 0)
    const [{ start, end }] = trail({ ...car, x: 20 * Math.cos(direction), y: 20 * Math.sin(direction) }, 30)
    // Perpendicular distance from the right tyre to the line drawn by the left.
    const dx = end.left.x - start.left.x, dy = end.left.y - start.left.y
    const gap = Math.abs(dx * (end.right.y - start.left.y) - dy * (end.right.x - start.left.x)) / Math.hypot(dx, dy)
    assert.ok(Math.abs(gap - 16.4 * Math.cos(slip)) < 1e-6)
  }
})

test('a powered turn after the Desk Drop jump draws both skid marks and smoke', () => {
  const car = soloCar(82 * floorScale, ramp.y0 - 5, Math.PI / 2, 435)
  const trail = tyreTrail(soloSurface)
  let jumped = false, landed = false, drifting = false
  for (let i = 0; i < 220; i++) {
    const brake = landed && !car.driftDirection && !drifting
    stepSoloCar(car, { gas: !brake, brake, left: landed, right: false })
    if (car.phase === 'jump') jumped = true
    if (car.phase === 'landed') landed = true
    if (landed && car.slide > .1) drifting = true
    if (i % 4 === 0) trail(car, i * 1000 / 120)
  }
  assert.ok(jumped && landed && drifting)
  const segments = trail(undefined, 220 * 1000 / 120)
  assert.ok(segments.some(({ start, end }) => start.left && start.right && end.left && end.right && end.smoke))
})

test('no skid lines across jumps, falls, recoveries, pauses or stationary frames', () => {
  for (const phase of ['jump', 'fall', 'crashed']) {
    const trail = tyreTrail(flat)
    trail(pose, 0)
    trail({ ...pose, phase, x: 10 }, 30)
    assert.equal(trail({ ...pose, x: 20 }, 60).length, 0)
    assert.equal(trail({ ...pose, x: 20 }, 90).length, 0)
    assert.equal(trail({ ...pose, x: 220 }, 120).length, 0)
    assert.equal(trail({ ...pose, x: 230 }, 500).length, 0)
  }
})

test('a long drift stays within the shared vertex budget at high refresh rates', () => {
  const trail = tyreTrail(flat)
  for (let time = 0; time < 5000; time += 5) {
    const samples = trail({ ...pose, x: time / 3 }, time)
    assert.ok(samples.length <= 88)
    assert.ok(samples.filter(s => s.end.smoke && time - s.end.time < 430).length <= 14)
  }
})
