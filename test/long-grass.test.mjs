import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { pilot } from '../src/campaign/long-grass-pilot.ts'
import { lawn, lawnNeeded, layOut, longGrass, place, runLength, running, stripes, turnLength, turnRadius, where } from '../src/campaign/long-grass.ts'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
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

test('a driver who looks ahead gets to the end untouched, in under a minute', () => {
  const game = longGrass(), { run } = game
  assert.equal(play(game), 'safe')
  assert.deepEqual([run.hits, run.catches, run.leg], [0, 0, 3])
  assert.ok(run.time > 40 && run.time < 60, run.time.toFixed(1) + ' s')
  assert.equal(run.best, run.time)
  assert.ok(game.things.filter(thing => thing.kind !== 'jet').every(thing => thing.done))
  for (const pace of [.8, 1.2]) {
    const other = longGrass({ pace })
    assert.equal(play(other), 'safe', 'at pace ' + pace)
    assert.equal(other.run.hits, 0, 'at pace ' + pace)
  }
})

test('one hit brings the mower right behind, a second while it is there is the end, and in time it drops back', () => {
  const game = longGrass(), { run, things } = game, first = things[0], middle = (first.from + first.to) / 2
  const steerTo = side => ({ ...still, steer: Math.max(-1, Math.min(1, (side - run.side) / 12)) })
  game.step({ ...still, steer: .01 })
  while (run.hits === 0) game.step(steerTo(middle))
  assert.equal(run.phase, 'running')
  assert.ok(run.close > 5.9 && run.stumble > 0 && game.danger() < .1, 'it has only just set off after the car')
  const speed = run.speed
  for (let k = 0; k < 40; k++) game.step(still)
  assert.ok(run.speed < speed * .8, 'the car is knocked back')
  for (let k = 0; k < 120; k++) game.step(still)
  assert.ok(game.danger() > .99 && run.gap === running.near, 'and now the mower is on its tail')
  // Clean driving for the rest of the six seconds, and it gives up.
  while (run.close > 0) game.step(pilot(game))
  assert.equal(run.phase, 'running')
  for (let k = 0; k < 120 * 3; k++) game.step(pilot(game))
  assert.ok(run.gap > running.near + 150 && run.gap <= running.far, 'dropping back: ' + run.gap.toFixed(0))
  // Now two in a row.
  const blunder = () => { const next = things.find(thing => !thing.done && thing.kind !== 'jet' && thing.kind !== 'drop' && thing.s > run.s + 40); return steerTo((next.from + next.to) / 2) }
  const hits = run.hits
  while (run.hits === hits) game.step(blunder())
  assert.equal(run.phase, 'running')
  while (run.phase === 'running' && run.hits === hits + 1) game.step(blunder())
  assert.deepEqual([run.phase, run.how, run.catches, run.hits], ['caught', 'hit', 1, hits + 2])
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
  assert.ok(charge < .9 && charge > .3, 'on part of a meter: ' + charge.toFixed(2))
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
  while (round.run.s < partial.s + 200) round.step({ ...pilot(round), boost: round.run.leg < 2 && pilot(round).boost })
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
  while (where(run.s).turn !== undefined) {
    game.step({ steer: 1, boost: true, jump: true })
    widest = Math.max(widest, Math.abs(run.side))
    quickest = Math.max(quickest, run.speed)
  }
  assert.ok(widest < 60 && Math.abs(run.side) < 3, 'steering does nothing: the car comes to the middle')
  assert.ok(quickest <= running.cruise[0] + 1 && run.jets === jets && run.up === 0, 'nor do boost and jump')
  assert.equal(run.leg, 1)
  assert.equal(run.charge, 1, 'a full meter for the new stripe')
  assert.ok(Math.abs(place(run.s).heading - Math.PI) < .02, 'facing back down the lawn')
  assert.ok(game.mower() < run.s - running.near + 1, 'with the mower still behind')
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
  assert.deepEqual([run.phase, run.leg, run.side, run.jets, run.charge, run.gap, run.close], ['running', 1, 0, jets, 1, running.far, 0])
  assert.ok(Math.abs(run.s - legStart(1)) < 1e-6)
  assert.ok(things.filter(thing => thing.leg >= 1).every(thing => !thing.done) && things.filter(thing => thing.leg === 0 && thing.kind !== 'jet').every(thing => thing.done))
  assert.ok(run.time > time, 'the clock runs on')
  assert.equal(play(game), 'safe', 'and it can be finished from there')
  game.restart()
  assert.deepEqual([run.phase, run.s, run.leg, run.time, run.hits, run.catches], ['ready', 0, 0, 0, 0, 0])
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
  for (const file of ['../index.html', '../garage-shed.html', '../src/main.ts', '../src/courses.ts', '../server/rooms.ts']) assert.doesNotMatch(read(file), /long-grass|campaign/i, file)
  assert.match(read('../long-grass.html'), /src\/campaign\/long-grass-page\.ts/)
  // The first chase still draws the same mower, now from the shared module.
  assert.match(read('../src/campaign/mower-chase-page.ts'), /from '\.\/rough-mower\.ts'/)
})
