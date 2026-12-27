import assert from 'node:assert/strict'
import test from 'node:test'
import { bestLaps, lapWatch, savedBestLaps } from '../src/best-laps.ts'
import { gardenSession } from '../src/garden/garden-course.ts'
import { gardenDriver } from '../src/garden/garden-drivers.ts'

/** A browser's worth of laps, and each time something was written to it. */
function browser(kept = {}) {
  const saves = []
  return { kept, saves, laps: bestLaps(kept, now => saves.push({ ...now })) }
}

test('the first lap on a track in a car is its best, and is kept at once', () => {
  const { laps, kept, saves } = browser()
  assert.equal(laps.best('kitchen', 'rally'), undefined)
  assert.deepEqual(laps.lap('kitchen', 'rally', 48.25), { beaten: undefined })
  assert.equal(laps.best('kitchen', 'rally'), 48.25)
  assert.deepEqual(kept, { 'kitchen/rally': 48.25 })
  assert.equal(saves.length, 1)
})

test('only a quicker lap takes its place, and says which time it beat', () => {
  const { laps, saves } = browser({ 'kitchen/rally': 48.25 })
  assert.deepEqual(laps.lap('kitchen', 'rally', 51), {}, 'slower')
  assert.deepEqual(laps.lap('kitchen', 'rally', 48.25), {}, 'the same to the hundredth')
  assert.equal(saves.length, 0, 'nothing to write')
  assert.deepEqual(laps.lap('kitchen', 'rally', 47.9), { beaten: 48.25 })
  assert.equal(laps.best('kitchen', 'rally'), 47.9)
  assert.equal(saves.length, 1)
})

test('each track and each car has a time of its own', () => {
  const { laps, kept } = browser()
  laps.lap('kitchen', 'rally', 48)
  laps.lap('kitchen', 'coupe', 52)
  laps.lap('garden', 'rally', 61)
  assert.equal(laps.best('kitchen', 'coupe'), 52)
  assert.equal(laps.best('garden', 'coupe'), undefined)
  assert.deepEqual(kept, { 'kitchen/rally': 48, 'kitchen/coupe': 52, 'garden/rally': 61 })
})

test('a time that is no time is not kept', () => {
  const { laps, saves } = browser({ 'kitchen/rally': 48 })
  for (const seconds of [0, -3, NaN, Infinity, undefined, '40']) assert.deepEqual(laps.lap('kitchen', 'rally', seconds), {})
  assert.equal(laps.best('kitchen', 'rally'), 48)
  assert.equal(saves.length, 0)
})

test('what the browser kept comes back on the next visit, without whatever else was put under the name', t => {
  // No storage here, as in private browsing: nothing kept, nothing thrown.
  assert.deepEqual(savedBestLaps(), {})
  const shelf = new Map()
  globalThis.localStorage = { getItem: key => shelf.get(key) ?? null, setItem: (key, value) => shelf.set(key, value) }
  t.after(() => delete globalThis.localStorage)
  bestLaps().lap('nursery', 'hyper', 39.5)
  assert.equal(shelf.get('rally-best-laps'), '{"nursery/hyper":39.5}')
  assert.equal(bestLaps().best('nursery', 'hyper'), 39.5, 'a second visit')
  shelf.set('rally-best-laps', '{"nursery/hyper":39.5,"desk/rally":"fast","garden/coupe":-1,"games/rally":null}')
  assert.deepEqual(savedBestLaps(), { 'nursery/hyper': 39.5 })
  for (const junk of ['not json', '[1,2]', 'null', '7']) {
    shelf.set('rally-best-laps', junk)
    assert.deepEqual(Object.keys(savedBestLaps()), [], junk)
  }
})

test('a drive: the roll over the line is no lap, a first lap sets the time quietly, and only a quicker one is a new best', () => {
  const { kept, laps } = browser(), watch = lapWatch('kitchen', 'rally', laps)
  assert.deepEqual(watch.step(0, undefined), { best: undefined, beaten: false })
  assert.deepEqual(watch.step(1, undefined), { best: undefined, beaten: false }, 'from the grid over the line')
  assert.deepEqual(watch.step(2, 50), { best: 50, beaten: false }, 'nothing was beaten')
  assert.deepEqual(watch.step(2, 50), { best: 50, beaten: false })
  assert.deepEqual(watch.step(3, 55), { best: 50, beaten: false }, 'a slower lap')
  assert.deepEqual(watch.step(4, 49), { best: 49, beaten: true })
  assert.deepEqual(watch.step(4, 49), { best: 49, beaten: true }, 'for as long as that lap is the last')
  assert.deepEqual(watch.step(5, 49), { best: 49, beaten: false }, 'matched, not beaten')
  assert.deepEqual(kept, { 'kitchen/rally': 49 })
})

test('a returning driver sees their time from the start, and each car keeps its own', () => {
  const { kept, laps } = browser({ 'kitchen/rally': 49, 'kitchen/coupe': 53 }), watch = lapWatch('kitchen', 'rally', laps)
  assert.deepEqual(watch.step(0, undefined), { best: 49, beaten: false })
  watch.step(1, undefined)
  // Swapped to the coupe half way round: that lap is neither car's, however quick.
  watch.setCar('coupe')
  assert.deepEqual(watch.step(1, undefined), { best: 53, beaten: false }, 'the coupe\'s time is shown at once')
  assert.deepEqual(watch.step(2, 40), { best: 53, beaten: false })
  assert.deepEqual(watch.step(3, 52), { best: 52, beaten: true }, 'the next whole lap is the coupe\'s')
  watch.setCar('coupe')
  assert.deepEqual(watch.step(4, 51), { best: 51, beaten: true }, 'picking the same car again changes nothing')
  assert.deepEqual(kept, { 'kitchen/rally': 49, 'kitchen/coupe': 51 })
})

test('automated laps of the Garden: what is kept is the fastest lap the game itself timed', () => {
  const session = gardenSession(), mind = gardenDriver(3), { kept, saves, laps } = browser(), watch = lapWatch('garden', 'rally', laps)
  const times = []
  for (let tick = 0; tick < 120 * 600 && times.length < 3; tick++) {
    const before = session.state.laps
    session.tick(mind(session.state.car, session.state.sample))
    watch.step(session.state.laps, session.state.last)
    if (session.state.laps > before && session.state.last !== undefined) times.push(session.state.last)
  }
  assert.equal(times.length, 3, 'the computer driver finished three timed laps')
  assert.equal(kept['garden/rally'], Math.min(...times))
  assert.equal(kept['garden/rally'], session.state.best)
  // Written once for the first lap and once for each lap that beat the one before.
  assert.equal(saves.length, times.filter((time, lap) => time < Math.min(Infinity, ...times.slice(0, lap))).length)
})
