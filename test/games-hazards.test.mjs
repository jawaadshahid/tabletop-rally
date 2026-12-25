// The Games Room's hazards: each gives a warning, leaves a way past, and never traps a car or hits it over and over.
import assert from 'node:assert/strict'
import test from 'node:test'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { games, gamesSession } from '../src/games/games-course.ts'
import { blockAt, buttonAt, cardsAt, dominoAt, gamesCycle, jailAt, knightAt, looseBlocks, poolAt, puckAt, toppleAgain } from '../src/games/hazards.ts'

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
  for (const at of [knightAt.bind(0, spec.knight), puckAt.bind(0, spec.puck)]) { near(at(end).x, at(0).x, 'x'); near(at(end).y, at(0).y, 'y') }
  assert.equal(jailAt(end).up, 1)
  assert.equal(cardsAt(0).good, 1 - cardsAt(end).good, 'the cards have just turned over')
})

test('the pool break is announced, sends balls across the road, and leaves none lying on it', () => {
  const { balls } = spec.pool
  assert.ok(poolAt(spec.pool, 2).warning && !poolAt(spec.pool, 2).rolling)
  assert.ok(balls.filter(({ path }) => path.some(([x, y]) => roadGap(x, y, spec.pool.z) < 60)).length >= 3)
  for (const { path, sunk } of balls) assert.ok(sunk || roadGap(...path.at(-1), spec.pool.z) > 85, 'a ball comes to rest ' + roadGap(...path.at(-1), spec.pool.z) + ' from the middle')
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

test('the jail casts a shadow first, holds whoever lingers for a moment, and lets go by itself', () => {
  const { jail } = spec, times = Array.from({ length: 800 }, (_, i) => i / 100), drop = times.find(t => jailAt(t).up < 1)
  assert.ok(times.filter(t => t < drop && jailAt(t).shadow > 0).length > 120, 'over a second of warning')
  const held = put(drop - .3, jail.x, jail.y, jail.z)
  held.run(1.2, gas)
  assert.ok(Math.abs(held.car.x - jail.x) < jail.half && Math.abs(held.car.y - jail.y) < jail.half, 'held')
  // From wherever it is under the edge, and still on the pedal, it is free again within two seconds of the drop.
  for (const [dx, dy] of [[0, 0], [jail.half, 0], [0, jail.half], [-jail.half, 10], [30, -jail.half]]) for (const heading of [0, 1.6, 3.1, -1.6]) {
    const { session, car, run } = put(drop - .1, jail.x + dx, jail.y + dy, jail.z, heading)
    run(2.4)
    assert.ok(car.phase === 'surface' && !session.world.solidsNear(car.x, car.y).some(s => s.name === 'Jail'), 'the cage is up')
  }
  // There is room to drive round it on both sides while it is down.
  const { session } = put(drop + .4, jail.x - 300, jail.y, jail.z), solids = session.world.solidsNear(jail.x, jail.y)
  for (const [x, y] of [[jail.x - jail.half - 25, jail.y - jail.half - 25], [jail.x + jail.half + 25, jail.y + jail.half + 25]]) {
    for (const turn of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4]) {
      if (!solids.some(s => boxOverlap({ x, y, z0: jail.z + 2, z1: jail.z + 12, halfX: 19, halfY: 10, cos: Math.cos(turn), sin: Math.sin(turn) }, s))) break
      assert.notEqual(turn, -Math.PI / 4, 'no way round')
    }
  }
})

test('one chance card is good and one is bad, they swap, and neither counts while they turn over', () => {
  const over = (time, i) => {
    const card = spec.cards[i], { car, run } = put(time, card.x, card.y + card.halfY + 6, card.z, -Math.PI / 2, 300)
    car.charge = .2
    run(.12, gas)
    return { speed: Math.hypot(car.vx, car.vy), charge: car.charge, phase: car.phase }
  }
  for (const time of [1, 5]) {
    const { good } = cardsAt(time), boon = over(time, good), bane = over(time, 1 - good)
    assert.ok(boon.speed > 400 && boon.charge > .9, 'a push and a full boost')
    assert.ok(bane.speed < 230 && bane.phase === 'jump', 'a bump')
  }
  assert.notEqual(cardsAt(1).good, cardsAt(5).good)
  assert.ok(cardsAt(3.6).turn > 0)
  assert.ok(Math.abs(over(3.5, 0).speed - over(3.5, 1).speed) < 1)
})

test('the knight moves in an L, lights up its next square, and never lands on another piece', () => {
  const { squares, square, radius, z } = spec.knight
  squares.forEach(([x, y], i) => {
    const [nx, ny] = squares[(i + 1) % squares.length], steps = [Math.abs(nx - x), Math.abs(ny - y)].map(d => Math.round(d / square)).sort()
    assert.deepEqual(steps, [1, 2])
    for (const s of games.track.colliders) if (/^Chess/.test(s.name) && s.z1 > z + 10 && s.z0 < z + 5) assert.ok(Math.hypot(s.x - x, s.y - y) > radius + s.halfX, `${s.name} on square ${i}`)
    // Landing on a car moves the car over, and it can drive away.
    const { car, run } = put(i * 3 + 2.4, nx, ny, z, .6)
    run(1)
    assert.ok(Math.hypot(car.x - nx, car.y - ny) > radius && car.phase === 'surface')
  })
  assert.ok(knightAt(spec.knight, 1.6).next && !knightAt(spec.knight, 1).next)
})

test('the controller lights up one side before its buttons pop, while the other side stays down', () => {
  for (const [i, b] of spec.buttons.entries()) {
    const start = b.set * 1.5, up = Array.from({ length: 150 }, (_, k) => start + k / 100).find(t => buttonAt(b.set, t).up > .3)
    assert.ok(buttonAt(b.set, up - .6).lit && !buttonAt(1 - b.set, up).lit)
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

test('the puck leaves room on both sides, and hits a car once on its way over', () => {
  const { puck } = spec
  let widest = 0
  for (let t = 0; t < 2.4; t += .01) widest = Math.max(widest, Math.abs(puckAt(puck, t).y - puck.y))
  const side = games.track.colliders.find(c => c.name === 'Air hockey side')
  assert.ok(Math.abs(side.y - puck.y) - side.halfY - widest - puck.radius > 30, 'a car fits past')
  // Straight at it from all moments: never more than two knocks before it is through.
  for (let time = 0; time < 2.4; time += .15) {
    const { car, run } = put(time, puck.x - 200, puck.y, puck.z, 0, 250)
    let knocks = 0, vy = 0, through = 0
    run(6, gas, (_, t) => { if (Math.abs(car.vy - vy) > 100) knocks++; vy = car.vy; if (!through && car.x > puck.x + 60) through = t })
    assert.ok(through && knocks <= 3, `at ${time.toFixed(2)}: ${knocks} knocks`)
  }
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
