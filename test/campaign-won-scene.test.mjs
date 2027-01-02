import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterScene, captions, sceneWords } from '../src/campaign/captions.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { stripAfterScene } from '../src/campaign/more-strips.ts'
import { field, middle } from '../src/campaign/arcade/screen.ts'
import { finalAt, final } from '../src/campaign/television-final.ts'
import { blackBall, fizz, garageShot, gamesShot, hasTold, mowerPlace, remote, set, showsItself, tapsFrom, wayOut, wonRoom, wonScenes } from '../src/campaign/won-scene.ts'

const fresh = () => ({ stars: {}, seen: [] }), start = { eye: [900, -1200, 1400], look: [1000, -1200, 430], fov: 40 }

test('the scene after a boss comes by itself once: the first time that it is won, and in those two rooms only', () => {
  for (const room of ['games', 'garage']) {
    assert.ok(showsItself(room, 'boss', 1, fresh()), room)
    assert.ok(!showsItself(room, 'boss', 0, fresh()), 'a loss is no scene')
    assert.ok(!showsItself(room, 'race', 3, fresh()) && !showsItself(room, 'task', 3, fresh()))
    assert.ok(!showsItself(room, 'boss', 3, { stars: { [room + '/boss']: 1 }, seen: [] }), 'not on a later win, skipped or not')
    assert.ok(!showsItself(room, 'boss', 3, { stars: {}, seen: ['scene/' + room] }), 'nor for whoever has seen it')
  }
  assert.ok(!showsItself('kitchen', 'boss', 3, fresh()) && !wonRoom('kitchen', 'boss') && !wonRoom(undefined, 'boss'))
})

test('the scene is short, and only whoever has seen what it tells gets the shorter comic', () => {
  for (const [room, { ends, told, says, sounds }] of Object.entries(wonScenes)) {
    assert.ok(ends >= 4 && ends <= 9 && says < told && told < ends && tapsFrom < says, room)
    assert.ok(!hasTold(room, tapsFrom) && hasTold(room, ends), 'skipped early, it is the comic that tells it')
    sounds.forEach(([at], i) => assert.ok(at < ends && (!i || at > sounds[i - 1][0])))
    const all = captions[room + '/end'], rest = afterScene[room], panels = stripAfterScene(room, '#123456')
    assert.ok(rest.join(' ').length < all.join(' ').length && rest.length === panels.length, room)
    for (const words of [...rest, sceneWords[room]]) assert.ok(words.length > 5 && words.length < 125, words)
    for (const { alt, art } of panels) assert.ok(alt.length > 15 && !alt.includes('"') && !/undefined|NaN/.test(art), alt)
  }
  // The reveal is still told, and so is how long there is.
  assert.match(afterScene.games.join(' '), /Ace was right there.*saw you both.*slow down/)
  assert.match(afterScene.garage.join(' '), /Three o’clock: one hour left/)
  assert.ok(!/mower/.test(afterScene.garage.join(' ')), 'that it has gone is what the scene shows')
})

test('the black goes from its pocket over the rail and down on the remote, without a jump, and the television comes on after that', () => {
  const from = { x: 1645, y: -905, z: 425 }
  let was = blackBall(0, from)
  for (let t = 0; t < wonScenes.games.ends; t += 1 / 60) {
    const now = blackBall(t, from)
    assert.ok(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z) < 45 && now.z > 15, t.toFixed(2))
    was = now
  }
  const down = blackBall(set.lands, from)
  assert.ok(Math.abs(down.x - remote.x) < remote.long / 2 && Math.abs(down.y - remote.y) < remote.wide / 2 && set.lands < set.on)
  for (const upright of [true, false]) { assert.deepEqual(gamesShot(0, upright, start).from, start); assert.equal(gamesShot(wonScenes.games.told, upright, start).near, 1) }
})

test('on the television Nine comes up to the small car, pushes it out of the way, and is himself still in it when the mower comes', () => {
  const at = finalAt(final.meets), pushed = finalAt(final.shoves), last = finalAt(final.caught)
  assert.ok(at.nine > at.small && at.nine - at.small < 135 && finalAt(.3).nine - finalAt(.3).small > 250)
  assert.ok(pushed.gone > 300 && pushed.small < at.small && last.small < pushed.small - 150 && !last.after)
  assert.ok(last.mower < last.nine && finalAt(final.meets).mower > finalAt(final.meets).nine)
})

test('then the gold car drives past them both without slowing, and has the middle of the picture until the tape runs out', () => {
  const column = [middle - field, middle + field], { caught, passes, ends } = final
  assert.ok(finalAt(caught - .2).ace > column[1] + 88, 'it is not in the picture before the mower is upon Nine')
  let was = finalAt(caught), small
  for (let t = caught; t < ends; t += 1 / 30) {
    const now = finalAt(t), went = (was.ace - was.after) - (now.ace - now.after)
    if (t > caught) assert.ok(Math.abs(went - 740 / 30) < .01, 'it goes at one speed')
    if (t > passes) assert.ok(now.ace < now.nine + 1 && now.ace - 88 > column[0] && now.ace + 88 < column[1], `all of it is in what a phone held upright shows: ${now.ace.toFixed(0)} at ${t.toFixed(2)}`)
    if (now.ace < now.small) small ??= t
    was = now
  }
  // Past the small car as well, with a good second still to go, and over the line.
  assert.ok(small > passes && ends - small > 1.2, String(small))
  assert.ok(finalAt(ends).line > finalAt(ends).ace + 88)
  // Whoever has been told so by the picture has had a second of it past Nine, and the scene goes on until the snow.
  const { told, ends: over } = wonScenes.games
  assert.ok(told - set.on > small && over - set.on > ends + .2)
})

test('from where the mower lay the tracks go out of the door, and the picture goes over there once the vacuum is dead', () => {
  assert.ok(Math.hypot(wayOut[0][0] - mowerPlace.x, wayOut[0][1] - mowerPlace.y) < 60 && wayOut.at(-1)[0] < -2400 && fizz.dies < fizz.cut)
  const vacuum = { x: -1858, y: 120, z: 0 }
  for (const upright of [true, false]) {
    assert.deepEqual(garageShot(0, upright, start, vacuum), start)
    assert.ok(Math.hypot(...garageShot(fizz.cut - .01, upright, start, vacuum).look.map((v, i) => v - [vacuum.x, vacuum.y, 18][i])) < 1)
    assert.ok(Math.hypot(garageShot(fizz.cut, upright, start, vacuum).look[0] - mowerPlace.x) < 100)
  }
})

test('for the story told again, a boss can be put as it stands once it is won', () => {
  for (const room of ['games', 'garage']) {
    const game = campaignEvent(room, 'boss', { seed: 3 })
    game.rule.settle()
    game.run.phase = 'running'
    game.step({ left: false, right: false, gas: false, brake: false })
    assert.equal(game.run.phase, 'done', room)
    assert.ok(game.run.result.stars > 0 && Number.isFinite(game.rule.last().x + game.rule.last().y + game.rule.last().z), room)
  }
  // The vacuum is in the washer's jet then.
  const game = campaignEvent('garage', 'boss', { seed: 3 })
  game.rule.settle()
  assert.ok(Math.hypot(game.rule.last().x + 1858, game.rule.last().y - 120) < 300)
})
