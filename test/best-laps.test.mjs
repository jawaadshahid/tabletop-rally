import assert from 'node:assert/strict'
import test from 'node:test'
import { bestLaps, lapWatch, layoutOf, savedBestLaps } from '../src/best-laps.ts'
import { courses } from '../src/courses.ts'
import { gardenSession } from '../src/garden/garden-course.ts'
import { gardenDriver } from '../src/garden/garden-drivers.ts'

const road = 'a1b2c3d4', relaid = '0f0f0f0f'
/** A browser's worth of laps, and each time something was written to it. */
function browser(kept = {}) {
  const saves = []
  return { kept, saves, laps: bestLaps(kept, now => saves.push(structuredClone(now))) }
}

test('the first lap of a track is its best, and is kept at once with the road it was driven on', () => {
  const { laps, kept, saves } = browser()
  assert.equal(laps.best('kitchen', road), undefined)
  assert.equal(laps.any, false)
  assert.deepEqual(laps.lap('kitchen', road, 48.25), { beaten: undefined })
  assert.equal(laps.best('kitchen', road), 48.25)
  assert.deepEqual(kept, { kitchen: { seconds: 48.25, layout: road } })
  assert.equal(saves.length, 1)
  assert.equal(laps.any, true)
})

test('only a quicker lap takes its place, and says which time it beat', () => {
  const { laps, saves } = browser({ kitchen: { seconds: 48.25, layout: road } })
  assert.deepEqual(laps.lap('kitchen', road, 51), {}, 'slower')
  assert.deepEqual(laps.lap('kitchen', road, 48.25), {}, 'the same to the hundredth')
  assert.equal(saves.length, 0, 'nothing to write')
  assert.deepEqual(laps.lap('kitchen', road, 47.9), { beaten: 48.25 })
  assert.equal(laps.best('kitchen', road), 47.9)
  assert.equal(saves.length, 1)
})

test('each track has a time of its own, and a time that is no time is not kept', () => {
  const { laps, kept, saves } = browser()
  laps.lap('kitchen', road, 48)
  laps.lap('garden', relaid, 61)
  assert.equal(laps.best('garden', relaid), 61)
  assert.equal(laps.best('nursery', road), undefined)
  for (const seconds of [0, -3, NaN, Infinity, undefined, '40']) assert.deepEqual(laps.lap('kitchen', road, seconds), {})
  assert.deepEqual(kept, { kitchen: { seconds: 48, layout: road }, garden: { seconds: 61, layout: relaid } })
  assert.equal(saves.length, 2)
})

test('when a track\'s road is changed its time starts again, and the other tracks keep theirs', () => {
  const { laps, kept, saves } = browser({ kitchen: { seconds: 48, layout: road }, garden: { seconds: 61, layout: road } })
  assert.equal(laps.best('kitchen', relaid), undefined, 'the Kitchen has been relaid')
  assert.deepEqual(kept, { garden: { seconds: 61, layout: road } })
  assert.equal(saves.length, 1, 'forgotten in the browser too')
  // A slower lap than the old one is the best of the new road, and beats nothing.
  assert.deepEqual(laps.lap('kitchen', relaid, 55), { beaten: undefined })
  assert.equal(laps.best('kitchen', relaid), 55)
  assert.equal(laps.best('garden', road), 61)
  // Straight to a lap on a changed road, without looking first.
  assert.deepEqual(laps.lap('garden', relaid, 70), { beaten: undefined })
  assert.deepEqual(kept, { kitchen: { seconds: 55, layout: relaid }, garden: { seconds: 70, layout: relaid } })
})

test('the driver can reset every track\'s time', () => {
  const { laps, kept, saves } = browser({ kitchen: { seconds: 48, layout: road }, garden: { seconds: 61, layout: road } })
  laps.reset()
  assert.deepEqual(kept, {})
  assert.deepEqual(saves, [{}])
  assert.equal(laps.any, false)
  assert.equal(laps.best('kitchen', road), undefined)
  assert.deepEqual(laps.lap('kitchen', road, 60), { beaten: undefined }, 'and set them afresh')
})

test('a road\'s name changes when its route, a height, a checkpoint or the line is moved, and with nothing else', () => {
  const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }]
  const course = { points, gateSamples: [1, 3], finishSample: 0, heightAt: () => 0 }
  const name = layoutOf(course)
  assert.match(name, /^[0-9a-f]{8}$/)
  assert.equal(layoutOf({ ...course, points: points.map(point => ({ ...point })), name: 'Another name', widthAt: () => 99 }), name)
  assert.notEqual(layoutOf({ ...course, points: points.map((point, i) => i === 2 ? { x: 100, y: 81 } : point) }), name, 'a corner moved one unit')
  assert.notEqual(layoutOf({ ...course, points: points.slice(0, 3) }), name, 'a point taken out')
  assert.notEqual(layoutOf({ ...course, gateSamples: [1, 2] }), name, 'a checkpoint moved')
  assert.notEqual(layoutOf({ ...course, finishSample: 2 }), name, 'the line moved')
  assert.notEqual(layoutOf({ ...course, heightAt: sample => sample === 1 ? 20 : 0 }), name, 'a ramp added')
  // Every track in the game has a road of its own, named the same way each time.
  const names = Object.values(courses).map(layoutOf)
  assert.equal(new Set(names).size, Object.keys(courses).length)
  assert.deepEqual(Object.values(courses).map(layoutOf), names)
})

test('what the browser kept comes back on the next visit, without whatever else was put under the name', t => {
  // No storage here, as in private browsing: nothing kept, nothing thrown.
  assert.deepEqual(savedBestLaps(), {})
  const shelf = new Map()
  globalThis.localStorage = { getItem: key => shelf.get(key) ?? null, setItem: (key, value) => shelf.set(key, value) }
  t.after(() => delete globalThis.localStorage)
  bestLaps().lap('nursery', road, 39.5)
  assert.equal(shelf.get('rally-best-laps'), `{"nursery":{"seconds":39.5,"layout":"${road}"}}`)
  assert.equal(bestLaps().best('nursery', road), 39.5, 'a second visit')
  shelf.set('rally-best-laps', `{"nursery":{"seconds":39.5,"layout":"${road}"},"desk":{"seconds":"fast"},"garden":{"seconds":-1},"games":null,"kitchen":{"seconds":50,"layout":7}}`)
  assert.deepEqual(savedBestLaps(), { nursery: { seconds: 39.5, layout: road } })
  for (const junk of ['not json', '[1,2]', 'null', '7']) {
    shelf.set('rally-best-laps', junk)
    assert.deepEqual(Object.keys(savedBestLaps()), [], junk)
  }
})

test('times kept for each car by the first version become the track\'s: the quickest, taken to be this road\'s', t => {
  const shelf = new Map([['rally-best-laps', '{"garden/rally":69.27,"garden/coupe":64.5,"garden/hyper":71,"kitchen/rally":44.9}']])
  globalThis.localStorage = { getItem: key => shelf.get(key) ?? null, setItem: (key, value) => shelf.set(key, value) }
  t.after(() => delete globalThis.localStorage)
  assert.deepEqual(savedBestLaps(), { garden: { seconds: 64.5, layout: undefined }, kitchen: { seconds: 44.9, layout: undefined } })
  const laps = bestLaps()
  assert.equal(laps.best('garden', road), 64.5)
  // Seen once on this road, it is this road's from then on: the next change of road resets it.
  assert.deepEqual(JSON.parse(shelf.get('rally-best-laps')).garden, { seconds: 64.5, layout: road })
  assert.equal(laps.best('garden', relaid), undefined)
  assert.deepEqual(laps.lap('kitchen', road, 44), { beaten: 44.9 })
})

test('a drive: the roll over the line is no lap, a first lap sets the time quietly, and only a quicker one is a new best', () => {
  const { kept, laps } = browser(), watch = lapWatch('kitchen', road, laps)
  assert.deepEqual(watch.step(0, undefined), { best: undefined, beaten: false })
  assert.deepEqual(watch.step(1, undefined), { best: undefined, beaten: false }, 'from the grid over the line')
  assert.deepEqual(watch.step(2, 50), { best: 50, beaten: false }, 'nothing was beaten')
  assert.deepEqual(watch.step(2, 50), { best: 50, beaten: false })
  assert.deepEqual(watch.step(3, 55), { best: 50, beaten: false }, 'a slower lap')
  assert.deepEqual(watch.step(4, 49), { best: 49, beaten: true })
  assert.deepEqual(watch.step(4, 49), { best: 49, beaten: true }, 'for as long as that lap is the last')
  assert.deepEqual(watch.step(5, 49), { best: 49, beaten: false }, 'matched, not beaten')
  assert.deepEqual(kept, { kitchen: { seconds: 49, layout: road } })
})

test('a returning driver sees their time from the start, until they reset it or the road is relaid', () => {
  const { laps } = browser({ kitchen: { seconds: 49, layout: road } }), watch = lapWatch('kitchen', road, laps)
  assert.deepEqual(watch.step(0, undefined), { best: 49, beaten: false })
  // Reset from Settings in the middle of the drive: the HUD clears, and the next lap is the time to beat.
  laps.reset()
  assert.deepEqual(watch.step(0, undefined), { best: undefined, beaten: false })
  watch.step(1, undefined)
  assert.deepEqual(watch.step(2, 58), { best: 58, beaten: false })
  assert.deepEqual(lapWatch('kitchen', relaid, laps).step(0, undefined), { best: undefined, beaten: false }, 'the same track after its road changed')
})

test('automated laps of the Garden: what is kept is the fastest lap the game itself timed', () => {
  const session = gardenSession(), mind = gardenDriver(3), { kept, saves, laps } = browser(), watch = lapWatch('garden', layoutOf(courses.garden), laps)
  const times = []
  for (let tick = 0; tick < 120 * 600 && times.length < 3; tick++) {
    const before = session.state.laps
    session.tick(mind(session.state.car, session.state.sample))
    watch.step(session.state.laps, session.state.last)
    if (session.state.laps > before && session.state.last !== undefined) times.push(session.state.last)
  }
  assert.equal(times.length, 3, 'the computer driver finished three timed laps')
  assert.deepEqual(kept.garden, { seconds: Math.min(...times), layout: layoutOf(courses.garden) })
  assert.equal(kept.garden.seconds, session.state.best)
  // Written once for the first lap and once for each lap that beat the one before.
  assert.equal(saves.length, times.filter((time, lap) => time < Math.min(Infinity, ...times.slice(0, lap))).length)
})
