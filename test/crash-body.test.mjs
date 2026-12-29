// A wreck falls, bounces and rolls as a solid thing does; a fall that a car survives is left as it was.
import assert from 'node:assert/strict'
import test from 'node:test'
import { crashBody, leanFrom, lies, placeOf, stepCrashBody, turnOf } from '../src/garage/crash-body.ts'
import { garageCar, garageWorld, stepGarageCar } from '../src/garage/garage-physics.ts'
import { heightOf } from '../src/garage/tumble.ts'
import track from '../src/assets/garage/garage-track.json' with { type: 'json' }

const flat = () => ({ height: 0, gx: 0, gy: 0 }), metres = track.unitsPerMetre, idle = { left: false, right: false, gas: false, brake: false }
/** The same numbers every time. */
function dice(seed) { return (most = 1) => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 >>> 0; return (seed / 2 ** 31 - 1) * most } }

test('however it lands, it comes to rest soon, never in the ground, and seldom on its side', () => {
  const r = dice(7), ends = { wheels: 0, roof: 0, side: 0 }
  for (let i = 0; i < 600; i++) {
    const body = crashBody(0, 0, 0, turnOf({ heading: r(3), pitch: r(2.5), roll: r(2.5) }), [r(450), r(450), -900 - r(700)], [r(8), r(8), r(3)])
    let steps = 0
    for (; !lies(body) && steps < 240; steps++) {
      stepCrashBody(body, flat)
      const { low } = placeOf(body)
      assert.ok(low > -.01 && low < 120, 'at ' + low)
    }
    assert.ok(steps < 230, 'still moving after ' + steps / 120 + ' s')
    const [, x, y] = body.turn, up = 1 - 2 * (x * x + y * y)
    ends[up > .95 ? 'wheels' : up < -.95 ? 'roof' : 'side']++
  }
  assert.ok(ends.wheels > 150 && ends.roof > 150 && ends.side < 150, JSON.stringify(ends))
})

test('a turn told as a heading and a lean is the same turn, and never jumps', () => {
  const r = dice(3), body = crashBody(0, 0, 0, turnOf({ heading: 1, pitch: -1.4, roll: .3 }), [300, 80, -1400], [2, 5, 1])
  let last = { heading: 1, pitch: -1.4, roll: .3, towards: .5, angle: 0 }
  for (let i = 0; i < 200; i++) {
    stepCrashBody(body, flat)
    const now = { ...last, ...leanFrom(body.turn, last) }, again = turnOf(now, now.towards, now.angle)
    assert.ok(Math.abs(again.reduce((sum, v, k) => sum + v * body.turn[k], 0)) > 1 - 1e-9)
    assert.ok(Math.abs(now.angle - last.angle) < .5 && Math.abs(r()) <= 1)
    last = now
  }
  // As the picture and the old rule for the lowest corner have it.
  const pose = { heading: .4, pitch: -.8, roll: .5 }, [w, x, y, z] = turnOf(pose, 1.1, 2.2)
  assert.ok(Math.abs(1 - 2 * (x * x + y * y) - heightOf(pose, 1.1, 2.2, 0, 0, 1)) < 1e-9 && Number.isFinite(w + z))
})

test('off the workbench it drops like a toy and goes on turning; off a low edge nothing has changed', () => {
  const world = garageWorld(track), car = Object.assign(garageCar(world, .6 * metres, -2.4 * metres, Math.PI / 2, .62 * metres), { vy: 260 })
  let air = 0, held = 0, was = 0
  for (let i = 0; i < 240 && car.phase !== 'crashed'; i++) {
    stepGarageCar(world, car, idle)
    if (car.phase !== 'fall') continue
    air++
    if (air > 5 && Math.abs(car.pitch - was) < 1e-6) held++
    was = car.pitch
  }
  assert.equal(car.phase, 'crashed')
  assert.ok(air / 120 > .3 && air / 120 < .55, air / 120 + ' s in the air')
  assert.equal(held, 0, 'it never hangs still in the air')

  // A made-up step down of 120 units: the same gentle fall as ever, on to its wheels.
  const step = { ...world, solidsNear: () => [], support: (x, y, z, reach = 6) => { const height = x < 0 ? 120 : 0; return height <= z + reach ? { height, gx: 0, gy: 0, kind: 'floor', grip: 1, noRecover: false } : { height: 0, gx: 0, gy: 0, kind: 'floor', grip: 1, noRecover: false } } }
  const safe = Object.assign(garageCar(world, 0, 0, 0, 120), { x: -20, y: 0, z: 120, vx: 300, heading: 0 })
  let falling = 0
  for (let i = 0; i < 240 && !(falling && safe.phase !== 'fall'); i++) { stepGarageCar(step, safe, idle); if (safe.phase === 'fall') { falling++; assert.ok(!safe.doomed) } }
  assert.equal(safe.phase, 'landed')
  assert.ok(Math.abs(falling / 120 - Math.sqrt(2 * 120 / 1250)) < .03, falling / 120 + ' s')
})
