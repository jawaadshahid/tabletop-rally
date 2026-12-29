import assert from 'node:assert/strict'
import test from 'node:test'
import { chaseCamera, chaseWanted } from '../src/chase-camera.ts'
import { aimHeading, stickSteering } from '../src/drive-stick.ts'

const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle))
const close = (a, b, within = 1e-6) => assert.ok(Math.abs(turned(a - b)) < within, `${a} is not ${b}`)

test('only a page that asks for it turns the view', () => {
  assert.equal(chaseWanted(new URL('https://game.test/?track=garden')), false)
  assert.equal(chaseWanted(new URL('https://game.test/?track=garden&camera=chase')), true)
})

test('whichever way the car faces, its nose is up the screen and its right is on the right', () => {
  for (let heading = -3; heading <= 3; heading += .5) {
    const camera = chaseCamera()
    camera.step({ heading }, 16)
    close(aimHeading(0, -1) + camera.orbit, heading)
    const right = turned(aimHeading(1, 0) + camera.orbit - heading)
    assert.ok(right > 0 && right < Math.PI)
    assert.ok(stickSteering(aimHeading(1, 0) + camera.orbit, { heading, vx: 0, vy: 0 }) > 0)
  }
})

test('the view comes round after the car, the short way and without swinging past', () => {
  for (const delta of [1000 / 120, 1000 / 60, 1000 / 30]) {
    const camera = chaseCamera()
    camera.step({ heading: 3 }, delta)
    const from = camera.orbit
    let last = 0
    for (let time = 0; time < 1500; time += delta) {
      camera.step({ heading: -3 }, delta)
      const come = turned(camera.orbit - from)
      assert.ok(come >= last - 1e-9 && come <= 2 * Math.PI - 6 + 1e-9)
      last = come
    }
    close(last, 2 * Math.PI - 6, 1e-3)
  }
})

test('a spin does not whip the view round, a wreck holds it still and a recovery faces the road at once', () => {
  const camera = chaseCamera()
  camera.step({ heading: 0 }, 16)
  for (let i = 1; i <= 60; i++) {
    const was = camera.orbit
    camera.step({ heading: i * .3 }, 16)
    assert.ok(Math.abs(turned(camera.orbit - was)) <= 5 * .016 + 1e-9)
  }
  const held = camera.orbit
  camera.step({ heading: 2, phase: 'crashed' }, 16)
  assert.equal(camera.orbit, held)
  camera.step({ heading: 1 }, 16, true)
  close(aimHeading(0, -1) + camera.orbit, 1)
})
