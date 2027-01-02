import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { bold, pilot, steady } from '../src/campaign/long-grass-pilot.ts'
import { chaseView, clearOf, mowerShape } from '../src/campaign/chase-view.ts'
import { comesDown, comesOn, corner, down, gate, onStraight } from '../src/campaign/last-corner.ts'
import { cuts, straight } from '../src/campaign/last-straight.ts'
import { opening } from '../src/campaign/opening.ts'
import { yaw } from '../src/isometric.ts'
import { deskCameraDistance } from '../src/track-camera.ts'
import { along, apart, bend, bendFrom, drivesOut, finish, inGarden, nineAt, onLawn, rollsOut, towFrom } from '../src/campaign/finish-place.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { garageCourse } from '../src/garage/garage-physics.ts'
import { garden } from '../src/garden/garden-course.ts'
import { lawn, lawnNeeded, layOut, longGrass, place, runLength, running, stripes, turnLength, turnRadius, where } from '../src/campaign/long-grass.ts'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const mowerHalf = Number(read('../src/campaign/real-mower.ts').match(/mowerHalf = (\d+)/)[1])
const still = { steer: 0, boost: false, jump: false }, go = { steer: 0, boost: false, jump: true }
const legStart = leg => leg * (lawn.legLength + turnLength)

/** Plays until the try is over, or for `seconds`. */
function play(game, driver = pilot, seconds = 120) {
  for (let k = 0; k < seconds * 120; k++) {
    const phase = game.step(driver(game))
    if (phase === 'caught' || phase === 'safe') return phase
  }
  return game.run.phase
}

test('the run is four stripes of lawn, side by side, joined by half turns', () => {
  assert.equal(stripes.length, 4)
  assert.ok(Math.abs(runLength - (4 * lawn.legLength + 3 * turnLength)) < 1e-6)
  // No jumps in the road: a step along the run is a step on the lawn, turns included.
  let was = place(-200)
  for (let s = -199; s <= runLength + 200; s += 1) {
    const now = place(s)
    assert.ok(Math.hypot(now.x - was.x, now.y - was.y) < 1.01, 'a gap in the road at ' + s)
    assert.ok(Math.abs(Math.atan2(Math.sin(now.heading - was.heading), Math.cos(now.heading - was.heading))) < .01, 'a kink at ' + s)
    was = now
  }
  for (let leg = 0; leg < 4; leg++) {
    const start = place(legStart(leg) + 1), end = place(legStart(leg) + lawn.legLength - 1)
    assert.ok(Math.abs(start.y - leg * lawn.stripe) < 1e-6 && Math.abs(end.y - leg * lawn.stripe) < 1e-6, 'stripe ' + leg + ' is straight')
    assert.equal(Math.abs(end.x - start.x) > lawn.legLength - 3, true)
    assert.equal(Math.cos(start.heading), leg % 2 ? -1 : 1, 'and they run by turns out and back')
  }
  // To the driver's right is the same side of the road all the way: +y going out, -y coming back.
  assert.ok(place(100, 50).y > place(100).y && place(legStart(1) + 100, 50).y < place(legStart(1) + 100).y)
  assert.equal(where(lawn.legLength + turnLength / 2).turn, .5)
  assert.equal(where(runLength + 50).turn, undefined, 'nothing to turn into after the last')
  const middle = place(lawn.legLength + turnLength / 2)
  assert.ok(Math.abs(middle.x - (lawn.legLength + turnRadius)) < 1e-6 && Math.abs(middle.y - turnRadius) < 1e-6)
})

test('it fits a lawn the Garden could hold', () => {
  const { length, width } = lawnNeeded()
  assert.ok(length > 7 && length < 8.2, length.toFixed(2) + ' m long')
  assert.ok(width > 2 && width < 2.8, width.toFixed(2) + ' m wide')
  assert.ok(lawn.stripe > 272 && lawn.half * 2 < 272, 'the mower is wider than the road the car has, and shaves the grass between stripes')
})

test('what stands on the stripes: readable, clear at both ends, and never a wall', () => {
  const things = layOut()
  for (const [leg, rows] of stripes.entries()) {
    assert.ok(rows.every(row => /^[pmrdj.]{3}$/.test(row)), 'stripe ' + leg)
    const here = things.filter(thing => thing.leg === leg), far = (lawn.legLength - 2 * lawn.clear) / (rows.length - 1)
    assert.ok(far > 300, 'rows on stripe ' + leg + ' are ' + far.toFixed(0) + ' apart: time to cross the road between them')
    for (const thing of here) {
      const along = thing.s - legStart(leg)
      assert.ok(along >= lawn.clear - 1e-6 && along <= lawn.legLength - lawn.clear + 1e-6, 'in the clear part of stripe ' + leg)
      assert.ok(thing.from < thing.to && thing.from >= -lawn.half - 16 && thing.to <= lawn.half + 16)
    }
    for (const row of rows) {
      // Only a drop goes right across, and a drop can always be flown on boost.
      if (!/^(ddd|jjj)$/.test(row)) assert.ok(row.includes('.') || row.includes('j'), row + ' leaves no way round')
    }
    for (const [i, row] of rows.entries()) if (row === 'ddd') assert.ok(rows.slice(0, i).some(before => before.includes('j')), 'a jet is offered before the drop on stripe ' + leg)
  }
  assert.ok(!stripes[0].join('').match(/[drj]/), 'the first stripe is only for learning to steer')
  assert.equal(things.filter(thing => thing.kind === 'drop').length, 6)
  // A thing with a row to itself is off its column, and no two rows the same way.
  const alone = things.filter(thing => thing.leg === 0).map(thing => (thing.from + thing.to) / 2 - lawn.lanes.reduce((best, lane) => Math.abs(lane - (thing.from + thing.to) / 2) < Math.abs(best - (thing.from + thing.to) / 2) ? lane : best))
  assert.ok(alone.some(off => Math.abs(off) > 8) && alone.every(off => Math.abs(off) <= lawn.stray) && new Set(alone).size > 3, alone.join(' '))
  assert.deepEqual(layOut(), things, 'the same every time')
})

test('the car drives itself: the driver only steers, and the edges of the stripe hold it', () => {
  const game = longGrass(), { run } = game
  for (let k = 0; k < 240; k++) game.step(still)
  assert.deepEqual([run.phase, run.s, run.time], ['ready', 0, 0], 'it waits for the driver')
  game.step({ ...still, steer: 1 })
  assert.equal(run.phase, 'running')
  for (let k = 0; k < 120; k++) game.step({ ...still, steer: 1 })
  assert.ok(run.speed > 290 && run.s > 150, 'up to speed by itself: ' + run.speed.toFixed(0))
  assert.equal(run.side, lawn.half, 'hard right is as far as the edge')
  for (let k = 0; k < 20; k++) game.step({ ...still, steer: -.5 })
  assert.ok(run.side < lawn.half && run.side > lawn.half - 40, 'half lock is a gentle move: no snapping to lanes')
  for (let k = 0; k < 120; k++) game.step({ ...still, steer: -1 })
  assert.equal(run.side, -lawn.half)
})

/** Plays the whole run, starting each stripe again after a catch, and says how it went. */
function whole(driver, pace = 1) {
  const game = longGrass({ pace }), { run } = game, caught = []
  let closest = Infinity
  for (let k = 0; k < 200 * 120 && run.phase !== 'safe' && caught.length < 8; k++) {
    const phase = game.step(driver(game))
    closest = Math.min(closest, run.gap)
    if (phase === 'caught') { caught.push(run.how + ' on ' + (run.leg + 1)); game.again() }
  }
  return { game, run, caught, closest, medal: game.medal() }
}

test('three ways of driving it: shaving things wins gold, using the boost is safe, and only dodging is caught up', () => {
  // Close to everything, and the boost that earns spent at once: the mower is left as far behind as it can be.
  const daring = whole(bold)
  assert.deepEqual([daring.run.phase, daring.run.hits, daring.caught.length, daring.medal], ['safe', 0, 0, 'gold'])
  assert.ok(daring.run.shaves >= 15 && daring.closest > running.warn, daring.run.shaves + ' shaves, never nearer than ' + daring.closest.toFixed(0))
  assert.ok(daring.run.time > 38 && daring.run.time < running.gold, daring.run.time.toFixed(1) + ' s')
  assert.equal(daring.run.best, daring.run.time)
  assert.ok(daring.game.things.filter(thing => thing.kind !== 'jet').every(thing => thing.done))
  // A wide berth round everything, but the full meter each stripe starts with is used: safe, slower, and the mower never out of mind.
  const sound = whole(steady)
  assert.deepEqual([sound.run.phase, sound.run.hits, sound.caught.length, sound.medal], ['safe', 0, 0, 'silver'])
  assert.ok(sound.run.shaves < 5 && sound.run.time > daring.run.time + 2, sound.run.shaves + ' shaves in ' + sound.run.time.toFixed(1) + ' s')
  assert.ok(sound.closest > running.near && sound.run.gap < running.most - 100, 'closest ' + sound.closest.toFixed(0) + ', at the end ' + sound.run.gap.toFixed(0))
  // Never a hit, and never boost except to cross a drop: the mower simply catches up, more than once.
  const timid = whole(pilot)
  assert.deepEqual([timid.run.phase, timid.run.hits, timid.medal], ['safe', 0, 'bronze'])
  assert.ok(timid.caught.length >= 1 && timid.caught.length <= 3 && timid.caught.every(how => how.startsWith('slow')), timid.caught.join(', '))
  assert.ok(!timid.caught[0].endsWith('on 1'), 'but not on the first stripe')
  // Quicker or slower, the same holds for the first two.
  for (const pace of [.8, 1.2]) {
    for (const driver of [bold, steady]) {
      const other = whole(driver, pace)
      assert.deepEqual([other.run.phase, other.run.hits, other.caught.length], ['safe', 0, 0], driver.name + ' at pace ' + pace)
    }
    assert.equal(whole(bold, pace).medal, 'gold', 'the medal times stretch with the pace')
  }
})

test('the mower gains all the time, boost is the only way to pull away, and the meter fills itself only a third of the way', () => {
  const game = longGrass(), { run } = game, tune = running
  game.step({ ...still, steer: .01 })
  for (let k = 0; k < 5 * 120; k++) game.step(pilot(game))
  assert.deepEqual([run.shaves, run.hits, run.charge], [0, 0, 1])
  assert.ok(Math.abs(run.gap - (tune.far - 5 * tune.gain[0])) < 2, 'five seconds of dodging: ' + run.gap.toFixed(0))
  assert.equal(game.danger(), 0, 'still out of the picture')
  // A full meter of boost.
  const gap = run.gap
  while (run.charge > 0) game.step({ ...pilot(game), boost: true })
  assert.ok(run.gap > gap + 120, 'it drops back: ' + (run.gap - gap).toFixed(0))
  // An empty meter gives nothing until a quarter of it is back, and by itself it stops at a third.
  for (let k = 0; k < 120; k++) game.step({ ...pilot(game), boost: true })
  assert.ok(!run.boosting && run.charge > .1 && run.charge < .25)
  const fresh = longGrass()
  fresh.step({ ...still, steer: .01 })
  fresh.run.charge = .2
  for (let k = 0; k < 60; k++) fresh.step(still)
  assert.ok(Math.abs(fresh.run.charge - (.2 + .5 / tune.refill)) < 1e-9)
  for (let k = 0; k < 120; k++) fresh.step(still)
  assert.deepEqual([fresh.run.charge, fresh.run.hits], [tune.refillTo, 0])
  // Left to itself the mower shows in the picture, fills it, and then has the car. The later stripes are quicker about it.
  const slow = longGrass()
  slow.step({ ...still, steer: .01 })
  let shown = 0
  while (slow.run.phase === 'running') { slow.step(pilot(slow)); if (!shown && slow.danger() > 0) shown = slow.run.time }
  assert.ok(shown > 5 && shown < 8, 'in the picture after ' + shown.toFixed(1) + ' s')
  assert.deepEqual([slow.run.phase, slow.run.how, slow.run.hits, slow.run.catches], ['caught', 'slow', 0, 1])
  assert.ok(slow.run.leg >= 2 && slow.run.gap <= tune.bite)
  assert.ok(tune.gain.every((gain, i) => i === 0 || gain > tune.gain[i - 1]))
  assert.deepEqual([game.medal(tune.gold - .1), game.medal(tune.gold + .1), game.medal(tune.silver + .1)], ['gold', 'silver', 'bronze'])
})

/** Drives stripe one to its first thing and passes it `by` units from touching, with the meter at .4 beforehand. */
function pass(by, { jump = false, into = false } = {}) {
  const game = longGrass(), { run, things } = game, first = things[0]
  const aim = into ? (first.from + first.to) / 2 : first.to + 6 + by
  game.step({ ...still, steer: .01 })
  let before = 0
  run.jets = jump ? 1 : 0
  while (run.s < first.s + 60 && run.phase === 'running') {
    const far = first.s - run.s
    if (far > 30) { run.charge = .4; before = run.gap }
    game.step({ steer: Math.max(-1, Math.min(1, (aim - run.side) / 12)), boost: false, jump: jump && far < 150 && far > 120 })
  }
  return { run, gained: run.gap - before }
}

test('a close shave fills the boost and puts the mower back; a wide berth, a jump or a hit does not', () => {
  const tune = running, close = pass(10)
  assert.deepEqual([close.run.shaves, close.run.streak, close.run.hits], [1, 1, 0])
  assert.ok(Math.abs(close.run.charge - (.4 + tune.shaveCharge)) < 1e-9, 'meter ' + close.run.charge)
  assert.ok(close.gained > tune.shaveGap - 12 && close.gained < tune.shaveGap, 'the mower is ' + close.gained.toFixed(0) + ' further back')
  const wide = pass(tune.shave + 10)
  assert.deepEqual([wide.run.shaves, wide.run.charge, wide.run.hits], [0, .4, 0])
  assert.ok(wide.gained < 0)
  // In the air beside it is no shave, and nor is going over the top of it.
  assert.deepEqual([pass(10, { jump: true }).run.shaves, pass(0, { jump: true, into: true }).run.shaves], [0, 0])
  assert.deepEqual([pass(0, { jump: true, into: true }).run.hits, pass(0, { jump: true, into: true }).run.jets], [0, 0])
  // Into it: no shave, and the run of them is over.
  const bump = pass(0, { into: true })
  assert.deepEqual([bump.run.shaves, bump.run.streak, bump.run.hits], [0, 0, 1])
})

test('a hit knocks the car back and the mower lunges; hit after hit and it has the car', () => {
  const game = longGrass(), { run, things } = game, tune = running
  const steerTo = side => ({ ...still, steer: Math.max(-1, Math.min(1, (side - run.side) / 12)) })
  const blunder = () => { const next = things.find(thing => !thing.done && thing.kind !== 'jet' && thing.kind !== 'drop' && thing.s > run.s - 10); return steerTo((next.from + next.to) / 2) }
  game.step({ ...still, steer: .01 })
  while (run.hits === 0) game.step(blunder())
  assert.equal(run.phase, 'running')
  assert.ok(run.stumble > 0 && run.lunge > tune.lunge - 10, 'it has only just set off after the car')
  const speed = run.speed, gap = run.gap
  for (let k = 0; k < 40; k++) game.step(still)
  assert.ok(run.speed < speed * .8, 'the car is knocked back')
  for (let k = 0; k < 80; k++) game.step(still)
  assert.equal(run.lunge, 0)
  assert.ok(gap - run.gap > tune.lunge + 60 && gap - run.gap < tune.lunge + 140, 'one hit cost ' + (gap - run.gap).toFixed(0))
  assert.ok(game.danger() > .4, 'and now the mower is in the picture')
  // Every thing on the stripe, one after another.
  while (run.phase === 'running') game.step(blunder())
  assert.deepEqual([run.phase, run.how, run.catches, run.leg], ['caught', 'hit', 1, 0])
  assert.ok(run.hits === 2 || run.hits === 3, run.hits + ' hits')
  // A driver who has shaken it right off can take one more than that.
  const ahead = longGrass()
  ahead.step({ ...still, steer: .01 })
  ahead.run.gap = tune.most
  const blunderAhead = () => { const next = ahead.things.find(thing => !thing.done && thing.kind !== 'jet' && thing.kind !== 'drop' && thing.s > ahead.run.s - 10); return { ...still, steer: Math.max(-1, Math.min(1, ((next.from + next.to) / 2 - ahead.run.side) / 12)) } }
  while (ahead.run.phase === 'running') ahead.step(blunderAhead())
  assert.equal(ahead.run.hits, run.hits + 1)
})

test('a drop: boost flies it, a jet jumps it, and without either the car falls in and the mower has it', () => {
  const dropOn1 = legStart(1) + lawn.clear + 4 * (lawn.legLength - 2 * lawn.clear) / 7
  // Falls in.
  const careless = longGrass()
  const noBoost = game => ({ ...pilot(game), boost: false, jump: false })
  assert.equal(play(careless, noBoost), 'caught')
  assert.deepEqual([careless.run.how, careless.run.leg, careless.run.hits], ['fell', 1, 0])
  assert.ok(careless.run.s > dropOn1 && careless.run.s < dropOn1 + running.dropLength && careless.run.up < 0, 'in the first drop')
  // Boost.
  const boosted = longGrass()
  let flew = 0, charge = 1
  while (boosted.run.s < dropOn1 + 200) {
    boosted.step(pilot(boosted))
    if (boosted.run.s > dropOn1 && boosted.run.s < dropOn1 + running.dropLength) { flew = Math.max(flew, boosted.run.up); charge = boosted.run.charge }
  }
  assert.equal(boosted.run.phase, 'running')
  assert.ok(flew > 15 && flew <= running.hopHeight, 'it flew ' + flew.toFixed(0) + ' high')
  assert.ok(charge < 1 && charge > .5, 'on a little of the meter: ' + charge.toFixed(2))
  // Jump: no boost, a jet taken from the row before, pressed in good time.
  const jumped = longGrass()
  const jumper = game => { const far = dropOn1 - game.run.s; return { ...pilot(game), boost: false, jump: game.run.leg === 1 && far < 150 && far > 100 } }
  let carried = 0, peak = 0
  while (jumped.run.s < dropOn1 + 250 && jumped.run.phase === 'running' || jumped.run.phase === 'ready') {
    if (jumped.run.s < dropOn1 - 160) carried = jumped.run.jets
    jumped.step(jumper(jumped))
    peak = Math.max(peak, jumped.run.up)
  }
  assert.equal(jumped.run.phase, 'running')
  assert.ok(carried >= 1, 'it picked a jet up from the row laid right across')
  assert.equal(jumped.run.jets, carried - 1, 'and one jet is used')
  assert.ok(Math.abs(peak - running.jumpHeight) < 1)
  // A drop with a lane left can simply be driven round.
  const round = longGrass(), partial = round.things.find(thing => thing.kind === 'drop' && thing.to < lawn.half)
  while (round.run.s < partial.s + 200 && round.run.phase !== 'caught') round.step({ ...bold(round), boost: round.run.leg < 2 && bold(round).boost })
  assert.equal(round.run.leg, partial.leg)
  assert.equal(round.run.phase, 'running')
})

test('jets: carried two at most, used one a jump, and a jump clears a mole hill and a rake but never a pot', () => {
  const fresh = longGrass()
  fresh.step(go)
  for (let k = 0; k < 60; k++) fresh.step(still)
  assert.equal(fresh.run.up, 0, 'nothing to jump with')
  const over = kind => {
    const game = longGrass(), { run, things } = game
    run.jets = 1
    const thing = things.find(each => each.kind === kind), middle = (thing.from + thing.to) / 2
    game.step({ ...still, steer: .01 })
    while (run.s < thing.s + 60 && run.phase === 'running') {
      const far = thing.s - run.s, before = things.find(each => !each.done && each.s < thing.s - 40 && each.s > run.s)
      // Round whatever comes first, then straight at it and up.
      const aim = before ? (before.to < 0 ? before.to + 60 : before.from - 60) : middle
      game.step({ steer: Math.max(-1, Math.min(1, (aim - run.side) / 12)), boost: false, jump: far < 150 && far > 120 })
    }
    return run
  }
  assert.deepEqual([over('mound').hits, over('mound').jets], [0, 0])
  assert.equal(over('rake').hits, 0)
  assert.equal(over('pot').hits, 1, 'a pot is too tall')
  const greedy = longGrass()
  greedy.run.jets = 2
  play(greedy, game => ({ ...pilot(game), steer: 0, boost: true }), 30)
  assert.ok(greedy.run.jets <= running.jetsMost)
})

test('the turn at the end of a stripe is taken for the driver', () => {
  const game = longGrass(), { run } = game
  game.step({ ...still, steer: .01 })
  while (run.turn === undefined) game.step(pilot(game))
  assert.ok(run.s >= lawn.legLength && run.leg === 0)
  const jets = run.jets = 1
  let widest = 0, quickest = 0
  const gap = run.gap, entered = Math.abs(run.side)
  while (where(run.s).turn !== undefined) {
    game.step({ steer: 1, boost: true, jump: true })
    widest = Math.max(widest, Math.abs(run.side))
    quickest = Math.max(quickest, run.speed)
  }
  assert.ok(widest <= entered + 1 && Math.abs(run.side) < 3, 'steering does nothing: the car comes to the middle')
  assert.ok(quickest <= running.cruise[0] + 1 && run.jets === jets && run.up === 0, 'nor do boost and jump')
  assert.equal(run.leg, 1)
  assert.equal(run.charge, 1, 'a full meter for the new stripe')
  assert.ok(Math.abs(place(run.s).heading - Math.PI) < .02, 'facing back down the lawn')
  assert.ok(Math.abs(run.gap - gap) < 1, 'and the mower has kept its distance round the turn')
})

test('after a catch the next try starts from the stripe the car was on, with everything on it put back', () => {
  const game = longGrass(), { run, things } = game
  // Clean to the second stripe, then never steer again.
  game.step({ ...still, steer: .01 })
  while (run.leg < 1) game.step(pilot(game))
  const jets = run.jets, time = run.time
  assert.equal(play(game, game => ({ ...still, boost: pilot(game).boost })), 'caught')
  assert.equal(run.leg, 1)
  game.again()
  assert.deepEqual([run.phase, run.leg, run.side, run.jets, run.charge, run.gap, run.lunge, run.streak], ['running', 1, 0, jets, 1, running.far, 0, 0])
  assert.ok(Math.abs(run.s - legStart(1)) < 1e-6)
  assert.ok(things.filter(thing => thing.leg >= 1).every(thing => !thing.done) && things.filter(thing => thing.leg === 0 && thing.kind !== 'jet').every(thing => thing.done))
  assert.ok(run.time > time, 'the clock runs on')
  assert.equal(play(game, bold), 'safe', 'and it can be finished from there')
  game.restart()
  assert.deepEqual([run.phase, run.s, run.leg, run.time, run.hits, run.catches], ['ready', 0, 0, 0, 0, 0])
  assert.equal(run.shaves, 0)
  assert.ok(run.best > 0, 'the best time is kept')
})

test('after three catches the run is slower each time, down to a floor', () => {
  const game = longGrass(), { run } = game
  const top = () => { game.again(); for (let k = 0; k < 120; k++) game.step({ ...still, steer: .001 }); return run.speed }
  game.step({ ...still, steer: .01 })
  const speeds = []
  for (let catches = 0; catches <= 9; catches++) { run.catches = catches; speeds.push(top()) }
  assert.ok(Math.abs(speeds[0] - running.cruise[0]) < 1 && speeds[2] === speeds[0], 'the first three tries are alike')
  for (let i = 3; i <= 6; i++) assert.ok(speeds[i] < speeds[i - 1], 'try ' + (i + 1) + ' is slower')
  assert.ok(Math.abs(speeds[9] - running.cruise[0] * running.mercyFloor) < 1 && speeds[9] === speeds[8], 'but never slower than the floor')
})

test('the long grass is a test page that is built and served, and that no menu leads to', () => {
  assert.match(read('../vite.config.ts'), /longGrass: 'long-grass\.html'/)
  assert.match(read('../server/start.ts'), /path === '\/long-grass\.html' \? longGrass/)
  for (const file of ['../index.html', '../garage-shed.html', '../src/main.ts', '../src/courses.ts', '../server/rooms.ts']) assert.doesNotMatch(file === '../index.html' ? read(file).replace(/<!--[^>]*hidden way in[^>]*-->\s*|<a class="home-secret" href="\.\/campaign\.html" tabindex="-1" draggable="false">/g, '') : read(file), /long-grass|campaign/i, file)
  assert.match(read('../long-grass.html'), /src\/campaign\/long-grass-page\.ts/)
  // The first chase still draws the same mower, now from the shared module.
  assert.match(read('../src/campaign/mower-chase-page.ts'), /from '\.\/rough-mower\.ts'/)
})

test('the finale’s two parts meet: the lawn’s far end is the bend of the Garden’s road where the towing starts', () => {
  // The bend is a copy of the Garden's road, so that the first page need not work all of that out.
  const course = garageCourse(garden.track)
  assert.ok(Math.abs(course.length / course.n - apart) < .01)
  for (const [i, [x, y, heading]] of bend.entries()) {
    const at = course.pose(bendFrom + 3 * i)
    assert.ok(Math.hypot(at.x - x, at.y - y) < 4, `${i}: (${x}, ${y}) against (${at.x}, ${at.y})`)
    assert.ok(Math.abs(Math.atan2(Math.sin(at.heading - heading), Math.cos(at.heading - heading))) < .06, 'its way at ' + i)
  }
  // On the lawn it is the same bend turned half round, going on from the last stripe.
  const end = place(runLength), start = onLawn(inGarden(0))
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y) < .5 && Math.cos(end.heading - start.heading) > .9999)
  for (let d = 0; d < 800; d += 50) {
    const a = onLawn(inGarden(d)), b = onLawn(inGarden(d + 50)), c = inGarden(d), e = inGarden(d + 50)
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - e.x, c.y - e.y)) < 1e-6)
  }

  // Where the car pulls up is where the next page puts it down, with Nine behind it and the mower behind him.
  const game = campaignEvent('garden', 'boss', { seed: 1 }), { car } = game.me, stops = inGarden(finish.car, drivesOut(finish.out, 0).side)
  assert.ok(Math.hypot(car.x - stops.x, car.y - stops.y) < 5, `(${car.x}, ${car.y}) against (${stops.x}, ${stops.y})`)
  assert.ok(Math.cos(car.heading - stops.heading) > .998)
  game.step({ left: false, right: false, gas: false, brake: false })
  const nine = game.rule.things().find(({ kind }) => kind === 'nine'), left = nineAt()
  assert.ok(nine && Math.hypot(nine.x - left.x, nine.y - left.y) < 15, 'Nine is there from the first picture')
  for (const gap of [45, 150, 430, 760]) assert.ok(Math.abs(finish.car - rollsOut(finish.leaves, gap) - finish.mower) < 1, 'the mower, from ' + gap + ' behind')
  assert.equal(towFrom, bendFrom + finish.car / apart)

  // Both only ever go forwards, and neither jumps.
  for (const side of [-90, 0, 90]) for (const [name, at] of [['car', s => drivesOut(s, side).d], ['mower', s => rollsOut(s, 200)]]) for (let s = 0, was = at(0); s < finish.leaves; s += 1 / 60) {
    const now = at(s)
    assert.ok(now >= was - 1e-6 && now - was < 14, `${name} at ${s.toFixed(2)} s`)
    was = now
  }
  assert.ok(Math.abs(drivesOut(0, 60).side - 60) < 1e-6 && Math.abs(drivesOut(0, 60).d) < 1e-6)
  const before = along(runLength - 1, 40), after = along(runLength + 1, 40)
  assert.ok(Math.hypot(before.x - after.x, before.y - after.y) < 3, 'no step where the stripe ends')
})

test('the run is never seen from inside the mower, nor is the mower in front of the car, however near it comes', () => {
  /** How high the mower is, this far behind its front edge. */
  const high = back => back < 0 ? 0 : mowerShape.find(([to]) => back <= to)?.[1] ?? 0
  // From where it has the car to out of the picture. What the picture shows of it is a moment late, so either can be anything.
  for (let gap = 30; gap <= 760; gap += 5) for (let near = 0; near <= 1; near += .1) {
    const view = chaseView(near, gap), on = `${gap} behind, ${near.toFixed(1)}`
    assert.ok(view.high - high(view.back - gap) > 40, `${on}: in it`)
    // From the camera to the roof of the car, which is 10 units long behind its middle and 12 high.
    for (let back = view.back; back > 10; back -= 2) assert.ok(12 + (view.high - 12) * (back - 10) / (view.back - 10) > high(back - gap), `${on}: behind it`)
    assert.ok(view.back > 60 && view.back <= 265 && view.wider >= 0 && view.wider < 12, on)
  }
  // And it stays clear of it from wherever it has to go over it.
  for (let back = 0; back <= 640; back += 5) for (const aside of [0, 90, 165]) assert.ok(clearOf(back, aside) > high(back) + 40, `${back} back, ${aside} aside`)
  assert.ok(clearOf(-60) === 0 && clearOf(200, 240) === 0)
  // With room for it, it draws back and rises as it always did.
  assert.deepEqual(chaseView(0, 560), { back: 115, high: 72, wider: 0 })
  assert.deepEqual(chaseView(1, 240), { back: 265, high: 222, wider: 0 })
  // On the opening's last straight the camera is this far behind Nine, always in front of the mower.
  assert.ok(straight.spares > 128 + 20)
})

test('the opening goes over from the Garden to its last straight in one place: the same spot, the same way round, seen from the same place', () => {
  // The straight starts where the mower comes, and runs the way the road does.
  const course = garden.track.points[opening.mower]
  assert.ok(Math.hypot(course[0] - corner.x, course[1] - corner.y) < 1)
  const ahead = onStraight({ x: corner.x + 100 * Math.cos(corner.heading), y: corner.y + 100 * Math.sin(corner.heading), heading: corner.heading })
  assert.ok(Math.abs(ahead.x - 100) < .01 && Math.abs(ahead.y) < .01 && Math.abs(ahead.heading) < .01)
  // The gate is a hole in the fence as wide as the mower and no wider than it need be.
  assert.ok(gate.from < 18 - mowerHalf - 5 && gate.to > 18 + mowerHalf + 5 && gate.to - gate.from < 2 * mowerHalf + 60)
  // The first picture is the race's own, and the last the film's.
  const to = { eye: [215, -22, 62], look: [-60, 0, 40], fov: 54 }, first = comesDown({ x: 60, y: 4 }, 0, 40, to), away = first.eye.map((v, i) => v - first.look[i])
  assert.ok(Math.abs(Math.hypot(...away) - deskCameraDistance) < .01 && first.fov === 40)
  const turned = Math.atan2(away[1], away[0]) + corner.heading
  assert.ok(Math.abs(Math.cos(turned - yaw) - 1) < 1e-9, 'from the side that a race is seen from')
  assert.deepEqual(comesDown({ x: 60, y: 4 }, down.to, 40, to), to)
  assert.ok(down.to < cuts.drive - 2, 'with time left to look at the mower')
  // However Nine came, it goes on along the straight.
  for (const turn of [-3, -.4, 0, .4, 3]) { const on = comesOn({ ...corner, x: corner.x - 90, heading: corner.heading + turn }, 400); assert.ok(Math.abs(on.y) <= 70 && on.vx > 300 && Math.abs(Math.hypot(on.vx, on.vy) - 400) < .01) }
})
