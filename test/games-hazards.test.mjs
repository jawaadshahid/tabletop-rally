// The Games Room's hazards: each gives a warning, leaves a way past, and never traps a car or hits it over and over.
import assert from 'node:assert/strict'
import test from 'node:test'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { courses } from '../src/courses.ts'
import { games, gamesSession } from '../src/games/games-course.ts'
import { blockAt, buttonAt, diceAt, dominoAt, gamesCycle, looseBlocks, onAir, playerAt, poolAt, puckAt, topAt, toppleAgain } from '../src/games/hazards.ts'

const idle = { left: false, right: false, gas: false, brake: false }
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const { points } = games.track, n = points.length
const { hazards: spec } = games, gas = { ...idle, gas: true }
/** A session with the clock at `time` and the car standing (or moving) here. */
function put(time, x, y, z, heading = 0, speed = 0, seed = 1) {
  const session = gamesSession(seed), { car } = session.state
  session.hazards.clock.time = time
  Object.assign(car, garageCar(session.world, x, y, heading, z), { vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed })
  session.state.sample = session.course.locate(x, y, z).sample
  return { session, car, run(seconds, controls = idle, each = () => {}) { for (let i = 0; i < seconds * 120; i++) { session.tick(controls); each(session, i / 120) } } }
}
const roadGap = (x, y, z) => Math.min(...points.filter(p => Math.abs(p[2] - z) < 20).map(p => Math.hypot(p[0] - x, p[1] - y)))

test('everything on the clock is where it began when the clock starts again', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < .5, what)
  const end = gamesCycle - 1e-6, table = [poolAt(spec.pool, end), poolAt(spec.pool, 0)]
  table[0].balls.forEach((ball, i) => { near(ball.x, table[1].balls[i].x, 'ball ' + i); near(ball.y, table[1].balls[i].y, 'ball ' + i) })
  near(table[0].size, 1, 'the balls are all there')
  for (const at of [topAt.bind(0, spec.top), puckAt.bind(0, spec.puck)]) { near(at(end).x, at(0).x, 'x'); near(at(end).y, at(0).y, 'y') }
  assert.deepEqual([diceAt(spec.dice, end).dice, diceAt(spec.dice, 0).dice], [[], []], 'the dice are in the hand')
})

test('the pool break is announced, sends balls across the road, and leaves none lying on it', () => {
  const { balls } = spec.pool
  assert.ok(poolAt(spec.pool, 2).warning && !poolAt(spec.pool, 2).rolling)
  assert.ok(balls.filter(({ path }) => path.some(([x, y]) => roadGap(x, y, spec.pool.z) < 60)).length >= 3)
  for (const { path, sunk } of balls) assert.ok(sunk || roadGap(...path.at(-1), spec.pool.z) > games.track.halfWidth + spec.pool.radius, 'a ball comes to rest ' + roadGap(...path.at(-1), spec.pool.z) + ' from the middle')
  // Where the ball return puts a car, no ball ever comes.
  assert.ok(balls.every(({ path }) => path.every(([x, y]) => Math.hypot(x - spec.pool.back.x, y - spec.pool.back.y) > 100)))
  // A car standing in the way of one is knocked aside, not wrecked.
  const { path } = balls.find(({ path }) => path.some(([x, y]) => roadGap(x, y, spec.pool.z) < 40)), hit = path.findIndex(([x, y]) => roadGap(x, y, spec.pool.z) < 40)
  const { car, run } = put(2.9, ...path[hit], spec.pool.z)
  const from = { x: car.x, y: car.y }
  run(5)
  assert.ok(Math.hypot(car.x - from.x, car.y - from.y) > 15 && car.phase === 'surface')
})

test('a pocket swallows a car, and the ball return puts it back at the start of the table', () => {
  for (const hole of games.holes.filter(h => h.z > 300)) {
    const { car, run } = put(0, hole.x, hole.y, hole.z)
    run(4)
    assert.equal(car.phase, 'surface')
    assert.ok(Math.hypot(car.x - spec.pool.back.x, car.y - spec.pool.back.y) < 60, `${car.x}, ${car.y}`)
  }
})

test('the dice are shaken over the board first, knock a car aside as they roll, and leave room to pass where they stop', () => {
  const { dice } = spec, times = Array.from({ length: 2400 }, (_, i) => i / 100)
  for (let n = 0; n < 3; n++) {
    const round = times.filter(t => Math.floor(t / 8) === n), thrown = round.find(t => diceAt(dice, t).dice.some(die => die.solid && (die.vx || die.vy)))
    // Over a second and a half in the hand, in sight and out of reach, before they come down.
    const shaken = round.filter(t => t < thrown && diceAt(dice, t).shaking)
    assert.ok(shaken.length > 150 && shaken.every(t => diceAt(dice, t).dice.every(die => !die.solid && die.up > .9)), 'throw ' + n)
    // They stop on the board, flat on a face, apart from each other and with a car's width clear to the edge of the road on one side at least.
    const rest = diceAt(dice, n * 8 + 4.5).dice
    assert.ok(rest.every(die => die.solid && !die.vx && !die.vy && Number.isInteger(die.turns)))
    assert.ok(Math.hypot(rest[0].x - rest[1].x, rest[0].y - rest[1].y) > 2 * dice.half * 1.2 + 44, 'room between them')
    for (const die of rest) assert.ok(roadGap(die.x, die.y, dice.z) < 80, 'on the road, not hidden off it')
    // Nothing they could land on: no house, no hotel.
    for (const { from, to } of dice.throws[n]) for (const s of games.track.colliders) if (s.z1 > dice.z + 5 && s.z0 < dice.z + 20) for (const part of [0, .25, .5, .75, 1]) {
      const x = from[0] + (to[0] - from[0]) * part, y = from[1] + (to[1] - from[1]) * part
      assert.ok(Math.abs(x - s.x) > s.halfX + dice.half || Math.abs(y - s.y) > s.halfY + dice.half, `${s.name} is in the way of throw ${n}`)
    }
  }
  // They are soon picked up again: the corner is clear more often than not.
  assert.ok(times.filter(t => t < 8 && !diceAt(dice, t).dice.some(die => die.solid)).length > 400)
  // A car standing where one lands is knocked on, the right way up, and can drive off; one standing where it stops is moved over.
  for (const [n, pair] of dice.throws.entries()) for (const { from, to } of pair) {
    for (const [x, y] of [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to]) for (const heading of [0, 1.6, -1.6, 3.1]) {
      const { car, run } = put(n * 8 + 2.3, x, y, dice.z, heading)
      run(2.2)
      assert.ok(car.phase === 'surface' || car.phase === 'landed', car.phase)
      assert.ok(diceAt(dice, n * 8 + 4.5).dice.every(die => Math.hypot(car.x - die.x, car.y - die.y) > dice.half), 'not left under a die')
      // Forwards, or backwards if a house is in front of it, it gets away.
      const before = { x: car.x, y: car.y }, gone = () => Math.hypot(car.x - before.x, car.y - before.y) > 60 || car.phase !== 'surface'
      run(2, gas)
      if (!gone()) run(2, { ...idle, brake: true })
      assert.ok(gone(), 'it drives away')
    }
  }
})

test('the top wanders slowly in loops, clear of the chessmen, and flicks a car off without stopping it for good', () => {
  const { top } = spec, times = Array.from({ length: 2400 }, (_, i) => i / 100)
  let fastest = 0, farthest = 0
  for (const t of times) {
    const { x, y, vx, vy } = topAt(top, t), ahead = topAt(top, t + .01)
    fastest = Math.max(fastest, Math.hypot(vx, vy))
    farthest = Math.max(farthest, Math.hypot(x - top.x, y - top.y))
    assert.ok(Math.abs(Math.hypot(ahead.x - x, ahead.y - y) / .01 - Math.hypot(vx, vy)) < 8, 'it moves as fast as it says')
    for (const s of games.track.colliders) if (/^Chess/.test(s.name) && s.z1 > top.z + 10 && s.z0 < top.z + 5) assert.ok(Math.hypot(s.x - x, s.y - y) > top.radius + s.halfX + 10, s.name)
  }
  // A driver sees it coming: slower than a car on its brakes. And it leaves the board on neither side.
  assert.ok(fastest < 160, 'top speed ' + fastest)
  const board = games.track.surfaces.flatMap(s => s.tris).length && farthest
  assert.ok(board < top.sweep + top.loop + 1)
  // With the road's half width beside it, there is always a way round: it is never wider than a third of what there is to drive on.
  assert.ok(2 * top.radius < games.track.halfWidth * 2 / 3)
  // And always the same way: it never reaches over to the right of the road.
  const road = courses.games, beside = road.locate(top.x, top.y, top.z).sample
  for (const t of times) {
    const at = topAt(top, t)
    for (let ahead = -6; ahead <= 6; ahead += .5) { const p = road.pose(beside + ahead, 60); assert.ok(Math.hypot(p.x - at.x, p.y - at.y) > top.radius + 16, 'no room on the right at ' + t) }
  }
  for (const t of [0, 3.3, 7.1, 10.4]) {
    const at = topAt(top, t + .5), { car, run } = put(t, at.x, at.y, top.z, 1)
    run(1.5)
    assert.ok(car.phase === 'surface' || car.phase === 'landed', car.phase)
    const now = topAt(top, t + 1.5)
    assert.ok(Math.hypot(car.x - now.x, car.y - now.y) > top.radius, 'moved over')
  }
})

test('a hand reaches in over a lit button of the controller, holds it down and lets it spring up, while the other side is safe', () => {
  for (const [i, b] of spec.buttons.entries()) {
    const start = i * 1.5, up = Array.from({ length: 150 }, (_, k) => start + k / 100).find(t => buttonAt(i, t).up > .3)
    assert.ok(buttonAt(i, up - .75).lit, 'lit well before')
    assert.deepEqual(spec.buttons.filter((_, k) => buttonAt(k, up).lit || buttonAt(k, up - .1).pressed), [b], 'one at a time')
    const over = playerAt(spec.buttons, b.set, up - .4), down = playerAt(spec.buttons, b.set, up - .1)
    assert.ok(over.reach > .99 && over.high > .9 && Math.hypot(over.x - b.x, over.y - b.y) < 1, 'the hand is over it first')
    assert.ok(down.high < .1 && buttonAt(i, up - .1).up < -.9, 'and presses it down')
    const { car, run } = put(up - .05, b.x, b.y, b.z)
    let flew = false
    run(1, idle, () => { flew ||= car.phase === 'jump' })
    assert.ok(flew && car.phase === 'surface', 'button ' + i)
    const other = put(up - .05, spec.buttons.find(o => o.set !== b.set).x, b.y, b.z)
    let shaken = false
    other.run(.4, idle, () => { shaken ||= other.car.phase === 'jump' })
    assert.ok(!shaken, 'the other side is safe')
  }
})

test('neighbouring dominoes stay clear of each other throughout the fall', () => {
  const { row, half } = spec.dominoes
  for (let i = 1; i < row.length; i++) {
    const a = row[i - 1], b = row[i]
    // Parallel tiles rotate about their width axis, so their separation on it never changes.
    assert.equal(a.heading, b.heading)
    const spacing = Math.abs((b.y - a.y) * Math.cos(a.heading) - (b.x - a.x) * Math.sin(a.heading))
    assert.ok(spacing > 2 * half, `dominoes ${i} and ${i + 1} have only ${spacing} units between centres`)
  }
})

test('the dominoes fall behind the car that sets them off, over half the road, and stand up again', () => {
  const { trigger, row, high } = spec.dominoes, last = row.length - 1
  assert.equal(dominoAt(0, .4).over, 0)
  const session = gamesSession(), { state, course } = session, { car } = state
  session.startAt(((course.locate(trigger.x, trigger.y, 0).sample - 12 - course.finishSample + n) % n) / n)
  Object.assign(car, { vx: Math.cos(car.heading) * 400, vy: Math.sin(car.heading) * 400 })
  let hit = false
  for (let i = 0; i < 120 * 3; i++) {
    const p = course.pose(state.sample + 6)
    session.tick({ ...gas, steering: limit(turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading) * 2.6) })
    hit ||= car.phase === 'jump'
  }
  assert.ok(session.hazards.clock.toppled < toppleAgain && !hit, 'set off, and gone before they fell')
  // Half the road stays free of them.
  for (const d of row) {
    const { lateral } = course.locate(d.x + Math.cos(d.heading) * high, d.y + Math.sin(d.heading) * high, 0)
    assert.ok(Math.abs(lateral) > 35 && Math.abs(lateral) < 75, 'reaches to ' + lateral)
  }
  // Whoever is under one is pushed out towards the middle, once, and is never shut in.
  const d = row[6], under = put(0, d.x + Math.cos(d.heading) * 40, d.y + Math.sin(d.heading) * 40, 0, d.heading + 1.5)
  under.session.hazards.clock.toppled = 0
  let hops = 0, was = 'surface'
  under.run(3, idle, () => { if (under.car.phase === 'jump' && was !== 'jump') hops++; was = under.car.phase })
  assert.equal(hops, 1)
  assert.equal(under.car.phase, 'surface')
  assert.equal(dominoAt(last, toppleAgain).over, 0)
})

test('the puck runs loose over the whole table, stays on it, and leaves a way past', () => {
  const { puck } = spec, side = games.track.colliders.find(c => c.name === 'Air hockey side'), half = Math.abs(side.y - puck.y) - side.halfY
  const seen = Array.from({ length: 2400 }, (_, k) => puckAt(puck, k / 100)), xs = seen.map(p => p.x - puck.x), ys = seen.map(p => p.y - puck.y)
  assert.ok(Math.max(...xs) + puck.radius <= puck.halfX && Math.max(...ys) + puck.radius <= half, 'on the table')
  assert.ok(Math.max(...xs) > .8 * puck.halfX && Math.max(...ys) > .8 * (half - puck.radius), 'all over it')
  // Wherever it is, a car (18 wide) fits past on one side with room to spare.
  assert.ok(ys.every(y => half + Math.abs(y) - puck.radius > 80), 'a car fits past')
  // It never jumps: it goes at one speed, and only turns round.
  for (let k = 1; k < seen.length; k++) assert.ok(Math.hypot(seen[k].x - seen[k - 1].x, seen[k].y - seen[k - 1].y) < 3)
  // Straight down the table from all moments: a few knocks at the most before it is through.
  let clean = 0
  for (let time = 0; time < 24; time += .6) {
    const { car, run } = put(time, puck.x - 260, puck.y, puck.z, 0, 250)
    let knocks = 0, vy = 0, through = 0
    run(7, gas, (_, t) => { if (!through && Math.abs(car.vy - vy) > 60) knocks++; vy = car.vy; if (!through && car.x > puck.x + puck.halfX) through = t })
    assert.ok(through && knocks <= 3, `at ${time.toFixed(2)}: ${knocks} knocks, through ${through}`)
    if (!knocks) clean++
  }
  assert.ok(clean >= 15, clean + ' of 40 without even trying')
})

test('the air hockey table holds a car up: it glides where it would stop elsewhere, and drifts aside', () => {
  const { puck } = spec, glide = put(3.2, puck.x - 250, puck.y + 90, puck.z, 0, 240), before = glide.car.y
  let least = 240, aside = 0
  glide.run(1.2, idle, () => { least = Math.min(least, Math.hypot(glide.car.vx, glide.car.vy)); aside = Math.max(aside, Math.abs(glide.car.y - before)) })
  assert.ok(least > 160, 'still going at ' + least.toFixed(0))
  assert.ok(aside > 2 && aside < 90, 'pushed ' + aside.toFixed(1))
  // From a standstill it can still drive off.
  const slow = put(0, puck.x, puck.y, puck.z, 0, 0)
  let off = false
  slow.run(8, gas, () => { off ||= !onAir(puck, slow.car) })
  assert.ok(off, 'drives off')
})

test('the bridge has other loose blocks each race, never both halves of a row, and they drop after a shake', () => {
  const kinds = new Set(Array.from({ length: 60 }, (_, seed) => JSON.stringify(looseBlocks(spec.bridge, seed))))
  assert.ok(kinds.size > 25, kinds.size + ' ways')
  const { bridge } = spec, [{ row, half }] = looseBlocks(bridge, 3), x = bridge.x0 + (row + .5) * bridge.cell, y = (bridge.y0 + bridge.y1) / 2 + (half ? 1 : -1) * 45
  assert.ok(blockAt(.2).shaking && blockAt(.2).holds && !blockAt(1).holds)
  // Across at speed it holds; a car that stops on it falls, and comes back before the bridge.
  const quick = put(0, x + 60, y, bridge.z, Math.PI, 300, 3)
  quick.run(.45, gas)
  assert.ok(quick.car.phase === 'surface' && quick.car.z === bridge.z && quick.car.x < x - 60, 'over it')
  assert.equal(quick.session.world.support(x, y, bridge.z)?.height, bridge.z)
  quick.run(.5, gas)
  assert.notEqual(quick.session.world.support(x, y, bridge.z)?.height, bridge.z, 'and now there is a hole')
  assert.equal(quick.session.world.support(x, 2 * (bridge.y0 + bridge.y1) / 2 - y, bridge.z)?.height, bridge.z, 'but not on the other side')
  const slow = put(0, x, y, bridge.z, Math.PI, 0, 3), { x: stoodX, y: stoodY } = slow.car
  slow.session.recoverNear(slow.session.state.sample)
  Object.assign(slow.car, garageCar(slow.session.world, stoodX, stoodY, Math.PI, bridge.z))
  let fell = false
  slow.run(5, idle, () => { fell ||= slow.car.phase === 'crashed' })
  assert.ok(fell && slow.car.phase === 'surface' && slow.car.z > bridge.z - 5 && slow.car.x > bridge.x0 + 14 * bridge.cell, 'back before the bridge')
})

test('a car left standing anywhere on the lap is never wrecked, except where the bridge gives way', () => {
  for (let i = 0; i < n; i += 14) {
    const session = gamesSession(2), { car } = session.state
    session.startAt(((i - session.course.finishSample + n) % n) / n)
    let wrecked = false
    for (let k = 0; k < 120 * 12; k++) { session.tick(idle); wrecked ||= car.phase === 'crashed' }
    const at = session.course.pose(i)
    assert.ok(!wrecked || at.x > spec.bridge.x0 - 60 && at.x < spec.bridge.x0 + 900 && Math.abs(at.z - spec.bridge.z) < 5, `wrecked at ${i}`)
  }
})

test('chalk and the little houses skid away, and cost a car only a little of its speed', () => {
  for (const [kind, least] of [['Chalk', .82], ['House', .75], ['Hotel', .7]]) for (const speed of [200, 420]) for (const angle of [0, .8, 2]) {
    const { session, car, run } = put(kind === 'Chalk' ? .5 : 6.5, 0, 0, 0), item = session.props.find(p => p.name.startsWith(kind))
    // The others out of the way, and this one somewhere with room round it.
    const [x, y] = kind === 'Chalk' ? [(5.9 - 3.8) * 545, (.75 - 2.95) * 545] : [(6.45 - 3.8) * 545, (2.75 - 2.95) * 545]
    for (const other of session.props) if (other !== item) other.fallen = true
    Object.assign(item, { x, y })
    const free = ahead => {
      Object.assign(car, garageCar(session.world, x - Math.cos(angle) * 60, y - Math.sin(angle) * 60, angle, item.z0), { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed })
      item.fallen = !ahead
      run(.3, gas)
      return Math.hypot(car.vx, car.vy)
    }
    const alone = free(false), met = free(true), what = `${kind} at ${speed}, ${angle}: ${met.toFixed(0)} of ${alone.toFixed(0)}`
    assert.ok(Math.hypot(item.x - x, item.y - y) > 15 && item.z0 > 200, what + ', and it stayed')
    assert.ok(met > alone * least && met < alone, what)
    assert.equal(car.phase, 'surface', what)
  }
})

test('chalk with a cushion behind it does not let a car through, or hold it', () => {
  const { session, car, run } = put(.5, 0, 0, 0), item = session.props.find(p => p.name.startsWith('Chalk')), y = (.5 - 2.95) * 545, x = (6.82 - 3.8) * 545 - item.halfX
  for (const other of session.props) if (other !== item) other.fallen = true
  Object.assign(item, { x, y, heading: 0, cos: 1, sin: 0 })
  Object.assign(car, garageCar(session.world, x - 90, y, 0, item.z0), { vx: 380, vy: 0 })
  run(1.2, gas)
  assert.ok(car.x < x, 'it is not through the cushion')
  const at = car.x
  run(1, { ...idle, brake: true })
  assert.ok(at - car.x > 25, 'it backs out')
})

test('a ball that meets chalk sends it off', () => {
  const { session, run } = put(2.9, 0, 0, 0), { balls } = spec.pool, item = session.props.find(p => p.name.startsWith('Chalk'))
  const [x, y] = balls[0].path[8]
  Object.assign(item, { x, y })
  run(2)
  assert.ok(Math.hypot(item.x - x, item.y - y) > 20)
})
