import assert from 'node:assert/strict'
import test from 'node:test'
import { screenBar, screenBarWanted } from '../src/bar-side.ts'
import { groundPoint } from '../src/isometric.ts'

const up = -3 * Math.PI / 4, down = Math.PI / 4, across = -Math.PI / 4
/** How far to the right of the screen the car moves on, if it turns a little by this steering. */
const goes = (heading, steering) => {
  const x = angle => groundPoint(Math.cos(angle), Math.sin(angle)).x
  return x(heading + steering * .1) - x(heading)
}

test('only a page that asks for it changes the bar', () => {
  assert.equal(screenBarWanted(new URL('https://game.test/?track=garden')), false)
  assert.equal(screenBarWanted(new URL('https://game.test/?track=garden&bar=screen')), true)
})

test('left goes left on the screen and right goes right, driving away or towards you', () => {
  for (const middle of [up, down]) for (let off = -1.1; off <= 1.1; off += .1) for (const push of [-1, -.3, .3, 1]) {
    const steering = screenBar()(push, { heading: middle + off })
    assert.equal(Math.abs(steering), Math.abs(push))
    assert.equal(Math.sign(goes(middle + off, steering)), Math.sign(push))
  }
})

test('a held turn carries on round a hairpin, and the next press is by the screen again', () => {
  const bar = screenBar()
  for (let turn = 0; turn <= Math.PI; turn += .05) assert.equal(bar(.5 + turn / 10, { heading: up + turn }), .5 + turn / 10)
  bar(0, { heading: down })
  assert.equal(bar(1, { heading: down }), -1)
})

test('sliding across to the other side is a new press', () => {
  const bar = screenBar()
  assert.equal(bar(1, { heading: up }), 1)
  assert.equal(bar(.4, { heading: down }), .4)
  assert.equal(bar(-.4, { heading: down }), .4)
})

test('straight across the screen the bar stays as it last was', () => {
  for (const [from, sign] of [[up, 1], [down, -1]]) {
    const bar = screenBar()
    bar(0, { heading: from })
    for (const wobble of [-.2, .2, -.1, .1]) {
      bar(0, { heading: across + wobble })
      assert.equal(bar(1, { heading: across + wobble }), sign)
    }
  }
})
