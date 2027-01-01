// Every hazard in the Nursery: it warns, it does something, there is a way past, and nobody is trapped by it.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { cameraPitch } from '../src/isometric.ts'
import { trackRace } from '../server/garage-race.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { awakeBaby } from '../src/campaign/awake-baby.ts'
import { ballPit, inPocket } from '../src/nursery/balls.ts'
import { babyLife, calm, crawlSpeed, eachGo, go, handAt, inDanger, lieDown, lullabyAgain, lullabyAt, shoulder } from '../src/nursery/baby.ts'
import { armReach, babyRig, boneNames, fore, shin, thigh, turned as spun, upper } from '../src/nursery/baby-rig.ts'
import { bubblesAt, horseAt, inBalls, mobileAt, nurseryHazards, onRails, rockersLow, trainAt } from '../src/nursery/hazards.ts'
import { nursery, nurserySession } from '../src/nursery/nursery-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545, { points } = nursery.track, n = points.length, spec = nursery.hazards
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const plan = (x, y) => [(x - 4.1) * metre, (y - 3.15) * metre], where = p => `(${(p.x / metre + 4.1).toFixed(2)}, ${(p.y / metre + 3.15).toFixed(2)}, ${(p.z / metre).toFixed(2)})`
const times = (every, count = 24) => Array.from({ length: count }, (_, i) => i * every / count)
const life = babyLife(spec.baby, 1)
/** Everything the baby does in its first quarter of an hour, and the first time its hand is out on each side. */
const day = []
for (let t = 0; t < 900;) { const { act } = life.actAt(t); day.push(act); t = act.from + act.long + 1e-6 }
const sides = ['back', 'end', 'front'].map(side => day.find(a => a.spots[0]?.spot.side === side))
const near = (x, y, z) => { const { course } = nurserySession(); return course.locate(...plan(x, y), z * metre).sample }

/** Drives from one spot on the road to another, `off` units to the right of its middle, starting at `time` on the clock. With `swing` it
 *  goes out to there and comes back in for the end, as it must where the way out is narrower. */
function pass([from, to], { off: wide = 0, time = 0, top = 400, seconds = 14, swing = false, boost = false } = {}) {
  const session = nurserySession(), { state, course } = session, { car } = state
  session.recoverNear(from)
  session.startAt(((from - course.finishSample + n) % n) / n)
  const offAt = sample => swing ? wide * Math.max(0, Math.sin(Math.PI * Math.max(0, Math.min(1, ((sample - from + n) % n) / ((to - from + n) % n))))) : wide, off = offAt(from)
  const h = car.heading
  Object.assign(car, { x: car.x - Math.sin(h) * off, y: car.y + Math.cos(h) * off, vx: Math.cos(h) * top * .8, vy: Math.sin(h) * top * .8 })
  session.hazards.clock.time = time
  let t = 0, crashed = 0, jolts = 0, slowest = Infinity, carried = 0
  for (; t < seconds && (to - state.sample + n) % n < n / 2; t += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy), p = course.pose(state.sample + (55 + speed * .14) / 21.8)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .4) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.2 ? 260 : sharp > .7 ? 330 : top)
    const aside = offAt(state.sample + (55 + speed * .14) / 21.8), x = p.x - Math.sin(p.heading) * aside, y = p.y + Math.cos(p.heading) * aside, was = { vx: car.vx, vy: car.vy, phase: car.phase }
    session.tick({ ...idle, steering: limit(turned(Math.atan2(y - car.y, x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50, boost })
    if (session.hazards.carried(car)) carried += 1 / 120
    if (car.phase === 'crashed' && was.phase !== 'crashed') crashed++
    if (car.phase !== 'crashed' && Math.hypot(car.vx - was.vx, car.vy - was.vy) > 60) jolts++
    slowest = Math.min(slowest, speed)
  }
  return { t, through: t < seconds, crashed, jolts, slowest, carried, hit: crashed + jolts > 0 }
}
const stretches = { pit: [near(7.4, 5.0, 0), near(6.5, 3.1, 0)], horse: [near(6.0, .72, 0), near(5.45, .72, 0)], bubbles: [near(2.3, 2.55, .14), near(2.3, 3.3, .14)],
  table: [near(.7, .56, .8), near(2.7, .56, .46)], front: [near(5.3, 2.53, .13), near(4.3, 2.19, 0)], back: [near(5.2, .72, .08), near(3.9, .72, .05)], end: [near(3.5, 1.0, .43), near(3.5, 2.3, .15)], train: [near(4.5, 3.66, 0), near(3.4, 4.92, 0)] }
/** Moments all through one go at the cars on this side: from the hand coming out until it has gone back in. */
const goes = (act, count = 24) => times(eachGo, count).map(t => act.from + lieDown + t)

test('everything that moves depends on the clock and the seed alone', () => {
  const again = babyLife(spec.baby, 1), other = babyLife(spec.baby, 2)
  // Asked in another order, it is still the same day.
  for (const t of times(900, 300).reverse()) assert.deepEqual(again.actAt(t).act, life.actAt(t).act)
  assert.ok(times(300, 100).some(t => other.actAt(t).act.kind !== life.actAt(t).act.kind), 'another race, another day')
  for (const t of times(24, 50).map(s => s + .0037)) {
    assert.deepEqual(horseAt(t).falling, horseAt(t + 24).falling)
    for (const at of [s => bubblesAt(spec.bubbles, s), s => trainAt(spec.train, s).cars]) at(t).forEach((c, i) => assert.ok(Math.hypot(c.x - at(t + 24)[i].x, c.y - at(t + 24)[i].y) < .01))
  }
})

test('each one warns before it does anything', () => {
  /** Seconds from the first sign to the act. */
  const notice = (every, sign, act) => { const step = 1 / 120; let worst = Infinity
    for (let t = 0; t < every * 2; t += step) if (act(t) && !act(t - step + every)) { let back = 0; while (sign(t - back + every * 2) || act(t - back + every * 2)) { back += step; if (back > every) break } worst = Math.min(worst, back) }
    return worst }
  // The baby: from the hand showing outside the bars until it can take anybody, each time.
  let shown, grabs = 0
  for (let t = 0; t < 300; t += 1 / 60) {
    const hand = handAt(spec.baby, life, t), was = handAt(spec.baby, life, t - 1 / 60)
    if (hand?.warning && !was?.warning) shown = t
    if (hand?.grabbing && !was?.grabbing) { grabs++; assert.ok(t - shown > 1.1, `at ${t.toFixed(1)}: ${(t - shown).toFixed(2)} s`) }
  }
  assert.ok(grabs > 25, grabs + ' times in five minutes')
  assert.ok(notice(8, t => trainAt(spec.train, t).warning, t => onRails(spec.train, trainAt(spec.train, t).cars[0])) > 1.2)
  assert.ok(notice(2.4, t => horseAt(t).falling, rockersLow) > .5)
})

const pitRoad = course => { const [from, to] = stretches.pit.map(Math.round); return Array.from({ length: (to - from + n) % n }, (_, i) => course.pose((from + i) % n)) }

test('no line through the pit is clear of balls: every one has to push through, and none is stopped', () => {
  const { course } = nurserySession(), clear = 3.15                  // s it takes from end to end without a ball in the way
  for (const off of [-120, -60, 0, 60, 120]) {
    const p = pass(stretches.pit, { off, swing: true })
    assert.ok(p.through && !p.crashed && p.slowest > 40, `${off}: slowest ${p.slowest.toFixed(0)}`)
    assert.ok(p.t > clear * 1.2 && p.t < clear * 2.6, `${off}: ${p.t.toFixed(2)} s`)
  }
  const plain = pass(stretches.pit), boosted = pass(stretches.pit, { boost: true, top: 600 })
  console.log('  pit: ' + plain.t.toFixed(2) + ' s, on boost ' + boosted.t.toFixed(2) + ' s')
  assert.ok(boosted.through && boosted.t < plain.t - .5, 'boost ploughs through')
  // There are pockets to breathe in on the road, and no way from one side to the other that stays in them.
  for (let off = -140; off <= 140; off += 20) {
    const deep = pitRoad(course).filter(p => Math.hypot(p.x - spec.pit.x, p.y - spec.pit.y) < spec.pit.radius).map(p => inBalls(spec.pit, { x: p.x - Math.sin(p.heading) * off, y: p.y + Math.cos(p.heading) * off, z: 0 })), share = deep.reduce((a, b) => a + b, 0) / deep.length
    assert.ok(share > .35, `${off}: ${(share * 100).toFixed(0)}% balls`)
    if (!off) assert.ok(share < .75 && Math.min(...deep.slice(4, -4)) === 0, `the middle: ${(share * 100).toFixed(0)}% balls`)
  }
  for (const turn of [0, 1.5, 3, 4.5]) {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, ...plan(6.6, 3.55), turn, 0))
    assert.ok(inBalls(spec.pit, car) > .9)
    const from = { ...car }
    for (let i = 0; i < 100; i++) session.tick({ ...idle, gas: true })
    assert.ok(Math.hypot(car.x - from.x, car.y - from.y) > 40, 'pulls away')
  }
})

/** Drives a car through the pit, this far to the right of the middle of the road, and calls `each` after every step. */
const plough = (balls, each = () => {}, off = 0) => {
  const { course } = nurserySession(), { pit } = spec, road = pitRoad(course).filter(p => Math.hypot(p.x - pit.x, p.y - pit.y) < pit.radius + 40)
  for (const [i, p] of road.slice(0, -1).entries()) for (let k = 0; k < 7; k++) {
    const q = road[i + 1], f = k / 7
    const car = { x: p.x + (q.x - p.x) * f - Math.sin(p.heading) * off, y: p.y + (q.y - p.y) * f + Math.cos(p.heading) * off, z: 0, heading: p.heading, vx: 187 * Math.cos(p.heading), vy: 187 * Math.sin(p.heading) }
    balls.step([car])
    each(car)
  }
}
test('the balls lie anyhow: some two deep, no two in one place, and in no pattern', () => {
  const { x, y, z, count } = ballPit(spec.pit), r = spec.pit.ball, upper = Array.from(z).filter(v => v > r + 1).length
  assert.ok(upper > 50 && upper < count / 3, upper + ' on top of others')
  const nearest = Array.from(x, (_, i) => { let best = Infinity; for (let j = 0; j < count; j++) if (j !== i) best = Math.min(best, Math.hypot(x[i] - x[j], y[i] - y[j], z[i] - z[j])); return best })
  assert.ok(Math.min(...nearest) > 2 * r - 3, 'overlap of ' + (2 * r - Math.min(...nearest)).toFixed(1))
  // Which way the next one lies: as often one way as another, where rows or rings would favour a few.
  const ways = new Array(12).fill(0)
  for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) if (i !== j && z[i] < r + 1 && z[j] < r + 1 && Math.hypot(x[i] - x[j], y[i] - y[j]) < 2.6 * r) ways[Math.floor((Math.atan2(y[j] - y[i], x[j] - x[i]) + Math.PI) / (2 * Math.PI) * 11.999)]++
  assert.ok(Math.max(...ways) < 1.5 * Math.min(...ways), ways.join(' '))
})
test('balls a car hits hop, the best of them two balls high, come down on the floor or on others, and lie still in the end, lap after lap', () => {
  const balls = ballPit(spec.pit), { x, y, z, count } = balls, r = spec.pit.ball
  for (let lap = 0; lap < 4; lap++) {
    const low = Array.from(z, v => v < r + 1), hopped = new Set()
    let highest = 0
    plough(balls, () => { for (let i = 0; i < count; i++) { if (low[i] && z[i] > r + 5) hopped.add(i); highest = Math.max(highest, z[i] - r); assert.ok(z[i] >= r - .01 && Number.isFinite(x[i] + y[i] + z[i])) } }, [0, 45, -45, 20][lap])      // no driver takes quite the same line twice
    assert.ok(hopped.size > 12 && hopped.size < count / 2, hopped.size + ' hopped')
    assert.ok(highest > 40 && highest < 100, 'up to ' + highest.toFixed(0))
    let steps = 0
    while (balls.awake && steps < 60 * 25) { balls.step([]); steps++ }
    assert.ok(steps < 60 * 16, 'at rest after ' + (steps / 60).toFixed(0) + ' s')
    for (let i = 0; i < count; i++) if (z[i] > r + 2) assert.ok(Array.from(x).some((_, j) => j !== i && z[j] < z[i] && Math.hypot(x[i] - x[j], y[i] - y[j], z[i] - z[j]) < 2.2 * r), 'nothing hangs in the air')
  }
  assert.ok(Array.from(z).filter(v => v > r + 1).length > 30, 'still piled up')
})

test('the balls lie in drifts over the road, part for a car, stay in the pit, and stay wherever they come to rest', () => {
  const balls = ballPit(spec.pit), { course } = nurserySession(), r = spec.pit.ball
  const road = []
  for (const p of pitRoad(course)) { if (Math.hypot(p.x - spec.pit.x, p.y - spec.pit.y) < spec.pit.radius - 40 && inPocket(spec.pit, p.x, p.y) < -r) road.push(p) }
  const empty = () => spec.pit.pockets.every(([px, py, pr]) => Array.from(balls.x).filter((x, i) => Math.hypot(x - px, balls.y[i] - py) < pr - 25).length < 4)      // the odd one strays, as they do
  assert.ok(balls.count < 500 && empty(), balls.count + ' balls, pockets clear')
  /** The barest spot on the road where a drift lies: how far it is from the nearest ball. */
  const barest = () => Math.max(...road.map(p => Math.min(...Array.from(balls.x, (x, i) => Math.hypot(x - p.x, balls.y[i] - p.y)))))
  assert.ok(road.length > 12 && barest() < 1.7 * r, 'covered ' + barest().toFixed(0))
  const first = Array.from(balls.x, (x, i) => [x, balls.y[i]])
  // No ball is ever in the car, and few and short are the moments when one that rolls over its roof hides it.
  let hidden = 0, frames = 0
  plough(balls, car => {
    const over = Array.from(balls.x, (bx, i) => i).filter(i => Math.hypot(balls.x[i] - car.x, balls.y[i] - car.y) < 14)
    assert.ok(over.every(i => balls.z[i] > 20), 'parted')
    hidden += over.length > 0
    frames++
  })
  assert.ok(hidden < .2 * frames, `hidden in ${hidden} of ${frames} frames`)
  let steps = 0
  while (balls.awake && steps < 60 * 25) { balls.step([]); steps++ }
  assert.ok(steps < 60 * 20, 'at rest after ' + (steps / 60).toFixed(0) + ' s')
  for (let i = 0; i < balls.count; i++) assert.ok(Math.hypot(balls.x[i] - spec.pit.x, balls.y[i] - spec.pit.y) <= spec.pit.radius)
  // Nothing draws them back: many lie somewhere new, and not one of them stirs again until a car comes by.
  const now = Array.from(balls.x, (x, i) => [x, balls.y[i], balls.z[i]]), moved = now.filter(([x, y], i) => Math.hypot(x - first[i][0], y - first[i][1]) > r).length
  assert.ok(moved > 40, moved + ' moved')
  for (let i = 0; i < 60 * 30; i++) balls.step([])
  assert.deepEqual(Array.from(balls.x, (x, i) => [x, balls.y[i], balls.z[i]]), now)
  // A few laps on different lines leave no clear way through: there is always something to push through.
  for (const off of [50, -50, 25, -25]) { plough(balls, undefined, off); for (let i = 0; i < 60 * 8; i++) balls.step([]) }
  const covered = road.filter(p => balls.x.some((x, i) => Math.hypot(x - p.x, balls.y[i] - p.y) < 2 * r)).length
  assert.ok(covered > .7 * road.length, `still covered in ${covered} of ${road.length} places`)
})

test('the baby naps, sits, crawls and reaches out on every side, and nobody can learn when', () => {
  const share = kind => day.filter(a => a.kind === kind).reduce((sum, a) => sum + a.long, 0) / day.reduce((sum, a) => sum + a.long, 0)
  // It is after the cars for half its time: it naps little, and sits up between whiles, where it waves.
  for (const [kind, least] of [['nap', .02], ['sit', .04], ['crawl', .06], ['reach', .45]]) assert.ok(share(kind) > least, `${kind} ${share(kind).toFixed(2)}`)
  assert.ok(share('nap') < .25, 'it is awake most of the time')
  const reached = day.flatMap(a => a.spots.map(s => s.spot)), ways = new Set(reached.map(s => s.rail.join()))
  assert.ok(ways.size > spec.baby.spots.length * .8, ways.size + ' of its places used')
  // Between two times at the same side it is never the same wait.
  const waits = day.filter(a => a.kind === 'reach').map((a, i, all) => i ? Math.round(a.from - all[i - 1].from) : 0).slice(1)
  assert.ok(new Set(waits).size > 8 && Math.max(...waits) - Math.min(...waits) > 10, waits.join(' '))
})

test('nothing a car does but the lullaby changes what the baby does', () => {
  const loud = nurserySession(4), quiet = nurserySession(4), { car } = loud.state
  loud.recoverNear(near(3.5, 1.0, .43))
  for (let i = 0; i < 120 * 20; i++) {
    loud.tick({ ...idle, gas: true, boost: true, right: i % 200 > 100 })
    quiet.tick(idle)
    if (i % 40 === 0) assert.deepEqual(loud.hazards.baby().actAt(loud.hazards.clock.time).act, quiet.hazards.baby().actAt(quiet.hazards.clock.time).act)
  }
  assert.ok(car)
})

test('the baby stays in its crib, never jumps from one place to another, and has no longer an arm than it should', () => {
  const { pen, floor } = spec.baby
  for (const act of day) {
    for (const p of [act.a, act.b]) assert.ok(p.x > pen.x0 + 40 && p.x < pen.x1 - 40 && p.y > pen.y0 + 40 && p.y < pen.y1 - 40)
    if (act.kind === 'crawl') assert.ok(Math.hypot(act.b.x - act.a.x, act.b.y - act.a.y) / act.long < crawlSpeed)
    for (const { place, spot } of act.spots) for (const p of [spot.grab, spot.put]) {
      const x = place.x - Math.sin(place.heading) * shoulder.wide * act.arm, y = place.y + Math.cos(place.heading) * shoulder.wide * act.arm
      assert.ok(Math.hypot(p.x - x, p.y - y, p.z + 13 - floor - shoulder.high) < armReach * metre, spot.side)
    }
  }
  day.forEach((a, i) => { if (i) assert.deepEqual(a.a, day[i - 1].kind === 'reach' ? day[i - 1].spots.at(-1).place : day[i - 1].b) })
})

test('the baby is one body that never stretches: every bone keeps its length and nothing flies about', () => {
  const rig = babyRig(spec.baby, life), bone = name => boneNames.indexOf(name), step = 1 / 30
  const limbs = ['L', 'R'].flatMap(s => [['upperArm' + s, 'foreArm' + s, upper], ['foreArm' + s, 'hand' + s, fore], ['thigh' + s, 'shin' + s, thigh], ['shin' + s, 'foot' + s, shin]]).map(([a, b, long]) => [bone(a), bone(b), long])
  const floor = spec.baby.floor / metre, { pen } = spec.baby
  let was, quickest = 0
  for (let t = 0; t < 240; t += step) {
    const { at, turn } = rig.at(t, { x: 400 * Math.sin(t / 3), y: -500, z: 60 })
    for (const [a, b, long] of limbs) assert.ok(Math.abs(Math.hypot(...at[a].map((v, i) => v - at[b][i])) - long) < 1e-6, `${boneNames[a]} at ${t.toFixed(1)}`)
    assert.ok(turn.every(q => Math.abs(Math.hypot(...q) - 1) < 1e-6 && q.every(Number.isFinite)), 'turns at ' + t.toFixed(1))
    // Head and body stay over the mattress; only the arm that reaches goes out.
    for (const name of ['hips', 'chest', 'head', 'footL', 'footR', 'shinL', 'shinR']) {
      const [x, y, z] = at[bone(name)]
      // A heel may brush the bars as it turns to set off: half a centimetre, no more.
      const brush = .005
      assert.ok(x > pen.x0 / metre - brush && x < pen.x1 / metre + brush && -y > pen.y0 / metre - brush && -y < pen.y1 / metre + brush && z > floor + .01, `${name} at ${t.toFixed(1)}: ${[x, y, z].map(v => v.toFixed(2))} while it ${life.actAt(t).act.kind}s`)
    }
    if (was) at.forEach((p, i) => { const speed = Math.hypot(...p.map((v, k) => v - was[i][k])) / step; quickest = Math.max(quickest, speed); assert.ok(speed < 3, `${boneNames[i]} jumps at ${t.toFixed(2)}: ${speed.toFixed(1)} m/s while it ${life.actAt(t).act.kind}s`) })
    was = at
  }
  assert.ok(quickest > .3, 'it does move')
})

test('the baby is on top of its mattress whatever it does: nothing of it lies deep in the sheet', () => {
  // How far the middle of each of these has to be from the sheet for the knitting round it to be clear, near enough.
  const thick = { hips: .075, chest: .085, head: .05, shinL: .036, shinR: .036, footL: .030, footR: .030, handL: .026, handR: .026 }, floor = spec.baby.floor / metre
  for (const seed of [1, 2, 3, 4]) {
    const day = babyLife(spec.baby, seed), rig = babyRig(spec.baby, day)
    for (let t = 0; t < 300; t += .1) {
      const { at } = rig.at(t), bone = name => boneNames.indexOf(name), { act, t: into } = day.actAt(t)
      for (const [name, r] of Object.entries(thick)) if (!/hand/.test(name) || act.kind === 'sit' || act.kind === 'nap') assert.ok(at[bone(name)][2] - floor > r, `seed ${seed}, ${name} at ${t.toFixed(1)}: ${(at[bone(name)][2] - floor).toFixed(3)} while it ${act.kind}s`)
      // On its front by the bars, its bottom used to be 27 mm in it.
      if (act.kind === 'reach' && into > lieDown) assert.ok(at[bone('hips')][2] - floor > .105)
    }
  }
})

test('its feet bend at the ankle no further than a baby’s do, by the bars too, and do not flick round', () => {
  const { sides } = JSON.parse(readFileSync(new URL('../src/nursery/baby-bones.json', import.meta.url), 'utf8')), { at: heel, to: tip } = sides.find(({ name }) => name === 'foot'), foot = tip.map((v, i) => v - heel[i]), step = 1 / 60
  for (const seed of [1, 2, 3, 4]) {
    const day = babyLife(spec.baby, seed), rig = babyRig(spec.baby, day), was = {}
    for (let t = 0; t < 300; t += step) {
      const { at, turn } = rig.at(t), { act, t: into } = day.actAt(t)
      for (const side of ['L', 'R']) {
        const knee = at[boneNames.indexOf('shin' + side)], i = boneNames.indexOf('foot' + side), shin = at[i].map((v, k) => v - knee[k]), toes = spun(turn[i], side === 'L' ? foot : [foot[0], -foot[1], foot[2]])
        // From the line of the shin: 90 is square to it, and 120 is a foot pulled up by a third of that again. Folded up by the bars it came to 146.
        const bend = Math.acos(shin.reduce((sum, v, k) => sum + v * toes[k], 0) / Math.hypot(...shin) / Math.hypot(...toes)) * 180 / Math.PI, what = `seed ${seed}, ${side} at ${t.toFixed(2)} while it ${act.kind}s`
        assert.ok(bend < (act.kind === 'reach' && into > lieDown ? 100 : 120.1), `${what}: ${bend.toFixed(0)}`)
        const end = at[i].map((v, k) => v + toes[k]), speed = was[side] ? Math.hypot(...end.map((v, k) => v - was[side][k])) / step : 0
        assert.ok(speed < 6, `${what}: its toes go ${speed.toFixed(1)} m/s`)
        was[side] = end
      }
    }
  }
})

test('the hand is where the race says it is, whenever it can take a car', () => {
  const rig = babyRig(spec.baby, life)
  for (const act of day.filter(a => a.kind === 'reach').slice(0, 12)) for (let k = 0; k < act.spots.length; k++) for (const s of [go.hunts + .1, (go.hunts + go.back) / 2, go.back - .02]) {
    const t = act.from + lieDown + k * eachGo + s, hand = handAt(spec.baby, life, t), side = act.arm === 1 ? 'R' : 'L', { at } = rig.at(t), [a, b] = ['hand', 'fingers'].map(n => at[boneNames.indexOf(n + side)])
    const mid = a.map((v, i) => (v + b[i]) / 2), off = Math.hypot(mid[0] - hand.x / metre, -mid[1] - hand.y / metre, mid[2] - hand.z / metre)
    assert.ok(off < .035, `${hand.spot.side}: ${off.toFixed(3)} m off`)
  }
})

test('only the arm that reaches goes out between the bars: the rest of the baby stays inside them', () => {
  // How far its skin is from the middle of each joint, near enough, and how far inside the pen's edge the near side of the bars is.
  const thick = { hips: .100, chest: .100, head: .092, shinL: .045, shinR: .045, footL: .038, footR: .038, foreArmL: .040, foreArmR: .040, handL: .026, handR: .026 }, bars = 10.8 / metre, { pen } = spec.baby
  // Joints are not skin: what is drawn round them was within 3 mm of the bars when this was written, all but the shoulder behind the arm.
  const close = .005
  // The campaign's baby goes round the crib after the car, and sits down right by the bars.
  let now = 0
  const sides = ['back', 'end', 'front'], hear = awakeBaby(spec.baby, () => ({ side: sides[Math.floor(now / 14) % 3], eta: 14 - now % 14 }))([]), awake = { actAt: time => hear.actAt(now = time) }
  for (const [who, day] of [...[1, 2, 3, 4].map(seed => ['seed ' + seed, babyLife(spec.baby, seed)]), ['awake', awake]]) {
    const rig = babyRig(spec.baby, day)
    for (let t = 0; t < (day === awake ? 150 : 300); t += .05) {
      const { at } = rig.at(t, { x: 400 * Math.sin(t / 3), y: -500, z: 60 }), { act } = day.actAt(t), arm = act.kind === 'reach' ? act.arm === 1 ? 'R' : 'L' : ''
      for (const [name, r] of Object.entries(thick)) {
        if (arm && /Arm|hand/.test(name) && name.endsWith(arm)) continue
        const [x, y] = at[boneNames.indexOf(name)], past = bars + r + Math.max(x - pen.x1 / metre, pen.y0 / metre + y, -y - pen.y1 / metre)
        assert.ok(past < close, `${who}, ${name} at ${t.toFixed(2)}: ${(past * 1000).toFixed(0)} mm into the bars while it ${act.kind}s`)
      }
    }
  }
})

test('the baby is never jolted: its body changes pace bit by bit, by the bars too', () => {
  // By how many m/s its hips, chest and head go quicker or slower, or another way, from one 60th of a second to the next. When the sides of the crib pushed it in
  // as it came up against them, rather than a little before, that came to .7 in a race and 2.5 in the campaign, where it went 4 cm in one frame.
  const step = 1 / 60, sides = ['back', 'end', 'front']
  let now = 0
  const hear = awakeBaby(spec.baby, () => ({ side: sides[Math.floor(now / 14) % 3], eta: 14 - now % 14 }))([]), awake = { actAt: time => hear.actAt(now = time) }
  for (const [who, day] of [...[1, 2, 3, 4].map(seed => ['seed ' + seed, babyLife(spec.baby, seed)]), ['awake', awake]]) {
    const rig = babyRig(spec.baby, day), last = {}
    for (let t = 0; t < 300; t += step) {
      const { at } = rig.at(t)
      for (const name of ['hips', 'chest', 'head']) {
        const p = at[boneNames.indexOf(name)], { one, two } = last[name] ?? {}, jolt = two ? Math.hypot(...p.map((v, k) => v - 2 * one[k] + two[k])) / step : 0
        assert.ok(jolt < .3, `${who}, ${name} at ${t.toFixed(2)}: ${jolt.toFixed(2)} m/s in one frame while it ${day.actAt(t).act.kind}s`)
        last[name] = { one: p, two: one }
      }
    }
  }
})

test('how the baby is drawn depends on the moment alone, whatever was drawn before', () => {
  const rig = babyRig(spec.baby, babyLife(spec.baby, 2)), moments = Array.from({ length: 400 }, (_, i) => i * .37), drawn = moments.map(t => rig.at(t))
  for (let i = 0; i < moments.length; i++) { const k = i * 149 % moments.length; assert.deepEqual(rig.at(moments[k]), drawn[k], 'at ' + moments[k].toFixed(2)) }
})

/** Drives a car over the lullaby's button. */
const press = session => { const { car } = session.state, { x, y } = spec.lullaby; Object.assign(car, garageCar(session.world, x - 80, y, 0, 0), { vx: 300 }); for (let i = 0; i < 60; i++) session.tick(idle) }
test('the lullaby’s button is on the road, off the quickest line, and only driving on to it presses it', () => {
  const { course } = nurserySession(), { sample } = course.locate(spec.lullaby.x, spec.lullaby.y, 0), p = course.pose(sample), off = Math.hypot(p.x - spec.lullaby.x, p.y - spec.lullaby.y)
  assert.ok(off > 60 && off < nursery.edges[Math.round(sample)] - 12, 'off the middle by ' + off.toFixed(0))
  const session = nurserySession(1), { clock } = session.hazards, { car } = session.state
  for (let i = 0; i < 240; i++) session.tick(idle)
  assert.deepEqual(clock.lulls, [], 'the start is clear of it')
  press(session)
  assert.equal(clock.lulls.length, 1)
  // Left standing on it, a car does not press it again; coming back too early does nothing either.
  Object.assign(car, garageCar(session.world, spec.lullaby.x, spec.lullaby.y, 0, 0))
  for (let i = 0; i < 120 * (lullabyAgain + 5); i++) session.tick(idle)
  assert.equal(clock.lulls.length, 1)
  Object.assign(car, garageCar(session.world, 1181, 1498, 0, 0))
  session.tick(idle)
  press(session)
  assert.equal(clock.lulls.length, 2, 'ready again')
  Object.assign(car, garageCar(session.world, 1181, 1498, 0, 0))
  for (let i = 0; i < 600; i++) session.tick(idle)
  press(session)
  assert.equal(clock.lulls.length, 2)
  assert.ok(clock.time - clock.lulls[1] < lullabyAgain && !lullabyAt(clock.lulls, clock.time).ready, 'not before it is ready')
})
test('a lullaby at any moment has the baby asleep, and its hand in, for as long as it takes to drive past the crib', () => {
  for (const seed of [1, 2, 3]) for (let from = .5; from < 90; from += 1.7) {
    const lulled = babyLife(spec.baby, seed, [from]), plain = babyLife(spec.baby, seed)
    assert.equal(lulled.actAt(from - .01).act.kind, plain.actAt(from - .01).act.kind, 'as it was until then')
    for (let t = 0; t < calm + 3; t += .1) if (t > 6.5) assert.equal(handAt(spec.baby, lulled, from + t), undefined, `${from}: hand out after ${t.toFixed(1)} s`)
    assert.equal(lulled.actAt(from + calm - .1).act.kind, 'nap', 'asleep by the end')
    let again = 0
    for (let t = calm; t < calm + 30 && !again; t += .1) if (handAt(spec.baby, lulled, from + t)) again = t
    assert.ok(again && again < calm + 14, 'and after the cars again when it wakes')
  }
})
test('the baby goes to sleep and wakes without a jump, whatever the lullaby finds it doing', () => {
  for (const seed of [1, 2]) for (let from = 2; from < 60; from += 2.9) {
    const rig = babyRig(spec.baby, babyLife(spec.baby, seed, [from])), step = 1 / 30
    let was
    for (let t = from - .5; t < from + calm + 6; t += step) {
      const { at } = rig.at(t)
      if (was) at.forEach((p, i) => { const speed = Math.hypot(...p.map((v, k) => v - was[i][k])) / step; assert.ok(speed < 3, `${boneNames[i]} jumps ${(t - from).toFixed(2)} s after ${from}: ${speed.toFixed(1)} m/s`) })
      was = at
    }
  }
})
test('the last two lullabies are all anyone needs to know: earlier ones change nothing that follows', () => {
  for (let first = 3; first < 40; first += 2.3) {
    const lulls = [first, first + 41, first + 83.5], all = babyLife(spec.baby, 5, lulls), told = babyLife(spec.baby, 5, lulls.slice(1))
    for (let t = lulls[2] - .5; t < lulls[2] + 120; t += .37) {
      const [a, b] = [all, told].map(life => life.actAt(t))
      assert.equal(a.act.kind, b.act.kind)
      assert.ok(Math.abs(a.t - b.t) < 1e-6 && Math.hypot(a.act.b.x - b.act.b.x, a.act.b.y - b.act.b.y) < 1e-6, 'at ' + t)
    }
  }
})

test('the rockers hit a car under them, and the far side of the lane is always free', () => {
  const inWay = times(2.4).filter(time => pass(stretches.horse, { off: -40, time }).hit).length
  assert.ok(inWay > 3 && inWay < 20, inWay + ' of 24 on the near side')
  assert.equal(times(2.4).filter(time => pass(stretches.horse, { off: 62, time }).hit).length, 0)
})

/** The baby's half of the road, and the other. */
const sidesOf = ({ spots: [{ spot: { grab } }] }) => { const { course } = nurserySession(), { sample } = course.locate(grab.x, grab.y, grab.z), p = course.pose(sample); return -Math.sin(p.heading) * (grab.x - p.x) + Math.cos(p.heading) * (grab.y - p.y) }
test('the hand drifts about over its part of the road, never the same way twice, and leaves the far side alone', () => {
  const { course } = nurserySession(), ways = new Set()
  for (const act of day.filter(a => a.kind === 'reach')) act.spots.forEach(({ spot }, k) => {
    const seen = Array.from({ length: 30 }, (_, i) => handAt(spec.baby, life, act.from + lieDown + k * eachGo + go.out + (go.back - go.out) * i / 30)), along = seen.map(h => (h.x - spot.grab.x) * spot.ahead[0] + (h.y - spot.grab.y) * spot.ahead[1])
    assert.ok(Math.max(...along) - Math.min(...along) > 20, `${spot.side}: it hardly moves`)
    ways.add(along.map(a => a.toFixed(0)).join())
    const { sample } = course.locate(spot.grab.x, spot.grab.y, spot.grab.z), p = course.pose(sample), far = { x: p.x + spot.out[0] * 40, y: p.y + spot.out[1] * 40, z: spot.grab.z }
    for (const h of seen) for (let a = -120; a <= 120; a += 20) assert.ok(!inDanger(h, { ...far, x: far.x + spot.ahead[0] * a, y: far.y + spot.ahead[1] * a }), spot.side)
  })
  assert.ok(ways.size > 60, ways.size + ' ways')
})
test('the baby takes cars on its own half of the road only, and most get past even there', () => {
  for (const act of sides) {
    const { side } = act.spots[0].spot, nearly = Math.sign(sidesOf(act)) * 44
    const caught = goes(act).filter(time => pass(stretches[side], { off: nearly, time: time - .8 }).carried).length
    assert.ok(caught > 1 && caught < 15, `${side}: ${caught} of 24`)
    assert.equal(goes(act).filter(time => pass(stretches[side], { off: -nearly, time: time - .8 }).hit).length, 0, side)
  }
})

test('a car the baby picks up is set down a second or so later, rolling the right way, and not taken again', () => {
  for (const act of sides) {
    const { side } = act.spots[0].spot, off = Math.sign(sidesOf(act)) * 44, free = pass(stretches[side], { off, time: 0 }).t
    for (const time of goes(act)) {
      const { through, crashed, carried, t } = pass(stretches[side], { off, time: time - .8 })
      assert.ok(through && !crashed && carried < 1.4, `${side} at ${time.toFixed(1)}: carried ${carried.toFixed(2)} s, crashed ${crashed}`)
      if (carried) assert.ok(t - free > .7 && t - free < 3.2, side + ' costs ' + (t - free).toFixed(1) + ' s')
    }
    // It has one hand out.
    const session = nurserySession(), { hazards, world } = session, { grab, ahead } = act.spots[0].spot, cars = [0, 1].map(k => garageCar(world, grab.x + ahead[0] * k * 12, grab.y + ahead[1] * k * 12, Math.atan2(ahead[1], ahead[0]), grab.z))
    hazards.clock.time = act.from + lieDown + go.hunts
    for (let i = 0; i < 120 && !cars.some(c => hazards.carried(c)); i++) hazards.step(cars)
    hazards.step(cars)
    assert.equal(cars.filter(c => hazards.carried(c)).length, 1)
  }
})

test('a driver who recovers is let go of at once', () => {
  for (const [name, at, clock] of [['hand', sides[0].spots[0].spot.grab, { time: sides[0].from + lieDown + 1.9 }], ['bubble', { ...bubblesAt(spec.bubbles, 2)[0], z: spec.bubbles.z }, { time: 2 }]]) {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, at.x, at.y, Math.PI / 2, at.z))
    Object.assign(session.hazards.clock, clock)
    for (let i = 0; i < 30; i++) session.tick(idle)
    assert.equal(session.hazards.carried(car)?.by, name)
    session.recoverNear(near(4, 5.9, 0))
    session.recover()
    const put = { x: car.x, y: car.y }
    for (let i = 0; i < 30; i++) session.tick(idle)
    assert.ok(!session.hazards.carried(car) && Math.hypot(car.x - put.x, car.y - put.y) < 5, name)
  }
})

test('bubbles leave room to weave past, and carry a car slowly along the road before they pop', () => {
  const lines = [-60, -30, 0, 30, 60], runs = times(6).map(time => lines.map(off => pass(stretches.bubbles, { off, time, top: 300 })))
  assert.ok(runs.every(r => r.some(p => !p.hit && !p.carried)), 'at any moment one line is free')
  const caught = runs.flat().filter(p => p.carried), clear = runs.flat().filter(p => !p.carried && !p.crashed)
  assert.ok(caught.length > 12 && caught.length < 80, caught.length + ' of 120 caught')
  assert.ok(caught.every(p => p.through && !p.crashed && p.carried < 3), 'and all let go')
  const mean = list => list.reduce((sum, p) => sum + p.t, 0) / list.length
  assert.ok(mean(caught) - mean(clear) > .4 && mean(caught) - mean(clear) < 2.5, `costs ${(mean(caught) - mean(clear)).toFixed(1)} s`)
  // One that has popped stays gone until the machine blows it again.
  const hazards = nurseryHazards(spec), { world } = nurserySession(), [b] = bubblesAt(spec.bubbles, 2), one = garageCar(world, b.x, b.y, 0, spec.bubbles.z), two = garageCar(world, b.x, b.y, 0, spec.bubbles.z)
  hazards.clock.time = 2
  hazards.step([one, two])
  assert.ok(hazards.carried(one) && !hazards.carried(two) && hazards.clock.popped[0])
  for (let i = 0; i < 120 * 4.2; i++) hazards.step([])
  assert.ok(!hazards.clock.popped[0])
})

test('the mobile hangs clear of every car, and the jump on to the daybed bounces without a crash', () => {
  assert.ok(spec.mobile.z - spec.mattress.z > 45)
  assert.deepEqual(times(12).map(time => pass(stretches.table, { time, off: -35 }).crashed).filter(Boolean), [])
})

test('the train can be beaten or waited for, and throws a car clear of its line', () => {
  const clear = times(8, 32).filter(time => !pass(stretches.train, { time }).hit).length
  assert.ok(clear > 15 && clear < 31, clear + ' of 32 clear')
  for (const dx of [-30, -8, 8, 30]) {
    const session = nurserySession(), { car } = session.state, middle = (spec.train.from + spec.train.to) / 2
    Object.assign(car, garageCar(session.world, spec.train.x + spec.train.r * Math.cos(middle) + dx, spec.train.y + spec.train.r * Math.sin(middle), Math.PI, 0))
    session.hazards.clock.time = 3.5
    for (let i = 0; i < 360; i++) session.tick(idle)
    const off = Math.abs(Math.hypot(car.x - spec.train.x, car.y - spec.train.y) - spec.train.r)
    assert.ok(car.phase !== 'crashed' && off > 40, `from ${dx}: ${off.toFixed(0)} off the line at ${where(car)}`)
  }
})

test('a faster car flies further off the bouncer', () => {
  const flight = speed => {
    const session = nurserySession(), { car } = session.state, [x, y] = plan(3.44, 3.24)
    Object.assign(car, garageCar(session.world, x, y, Math.PI / 2, 0), { vy: speed })
    let from, to
    for (let i = 0; i < 240 && !to; i++) { session.tick({ ...idle, gas: Math.hypot(car.vx, car.vy) < speed }); if (!from && car.phase === 'jump') from = car.y; if (from && car.phase === 'landed') to = car.y }
    return (to - from) / metre
  }
  const [slow, steady, fast] = [220, 330, 435].map(flight)
  assert.ok(slow < steady && steady < fast && slow < .3 && fast > .45, [slow, steady, fast].map(v => v.toFixed(2)).join(', '))
})

test('nothing traps a car: parked anywhere near a hazard for a whole cycle, it can still drive off, and is never inside anything', () => {
  for (const [name, [from, to]] of Object.entries(stretches)) for (let k = 0; k < 6; k++) for (const off of [-55, 0, 55]) {
    const session = nurserySession(), { state, course, world } = session, { car } = state
    const act = sides.find(a => a.spots[0].spot.side === name)
    if (act) session.hazards.clock.time = act.from
    const at = Math.floor((from + ((to - from + n) % n) * k / 6) % n)
    session.recoverNear(at)
    const p = course.pose(at), spot = garageCar(world, p.x - Math.sin(p.heading) * off, p.y + Math.cos(p.heading) * off, p.heading, p.z)
    const body = c => ({ x: c.x, y: c.y, z0: c.z + 2, z1: c.z + 12, halfX: 19, halfY: 10, cos: Math.cos(c.heading), sin: Math.sin(c.heading) })
    if (Math.abs(spot.z - p.z) > 6 || world.solidsNear(spot.x, spot.y).some(s => boxOverlap(body(spot), s))) continue
    Object.assign(car, spot)
    state.sample = at
    for (let i = 0; i < 120 * 12; i++) session.tick(idle)
    const place = `${name} ${where(spot)}`
    assert.ok(!world.solidsNear(car.x, car.y).some(s => (boxOverlap(body(car), s)?.depth ?? 0) > 1.5), place + ' ends inside something')
    let gone = 0, t = 0, back = 0, still = 0
    const start = state.sample
    for (; t < 14 && gone < 14; t += 1 / 120) {
      const q = course.pose(state.sample + 4), speed = Math.hypot(car.vx, car.vy), turn = turned(Math.atan2(q.y - car.y, q.x - car.x) - car.heading)
      still = speed < 20 ? still + 1 : 0
      if (still > 40) { back = 80; still = 0 }
      session.tick(back-- > 0 ? { ...idle, brake: true, steering: limit(-turn * 2) } : { ...idle, steering: limit(turn * 2.6), gas: speed < 330, brake: false })
      gone = (state.sample - start + n * 1.5) % n - n / 2
    }
    assert.ok(gone >= 14, `${place} is still there after 14 s, at ${where(car)}`)
  }
})

test('nothing hits the same car twice within a second', () => {
  for (const [name, [from, to]] of Object.entries(stretches)) for (const time of times(24, 24)) {
    const session = nurserySession(), { state, course } = session, { car } = state, mid = course.pose(from + ((to - from + n) % n) * .5)
    session.recoverNear(Math.floor(from))
    Object.assign(car, garageCar(session.world, mid.x, mid.y, mid.heading, mid.z))
    const act = sides.find(a => a.spots[0].spot.side === name)
    session.hazards.clock.time = act ? act.from + time / 3 : time
    let last = -9
    for (let i = 0; i < 600; i++) {
      const was = [car.vx, car.vy, car.vz, car.phase]
      session.hazards.step([car])
      if (car.phase !== 'crashed' && Math.hypot(car.vx - was[0], car.vy - was[1], was[3] === car.phase ? car.vz - was[2] : 0) > 60) { assert.ok(i - last > 118, `${name} at ${time.toFixed(1)} s: again after ${i - last} steps`); last = i }
    }
  }
})

test('four cars race through the pit and past everything, on the one clock', () => {
  let hazards
  const race = trackRace(nursery.track, () => ({ step(cars) { hazards.step(cars) }, driver: () => ({ step() {} }), clear: () => true, moving: true, state: () => ({}) }), s => nursery.edges[Math.floor(s) % n])
  hazards = nurseryHazards(spec)
  const drivers = [0, 1, 2, 3].map(slot => race.join(slot)), { course } = nurserySession(), aim = [-45, -15, 15, 45]
  let done = 0, t = 0
  for (; t < 110 && done < 4; t += 1 / 120) {
    race.step(drivers.map((d, slot) => {
      const { car } = d, speed = Math.hypot(car.vx, car.vy), p = course.pose(d.sample + (60 + speed * .15) / 21.8), sharp = Math.abs(turned(course.pose(d.sample + (120 + speed * .45) / 21.8).heading - car.heading))
      const most = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 370 : 425 - slot * 10
      return { slot, controls: { ...idle, steering: limit(turned(Math.atan2(p.y + Math.cos(p.heading) * aim[slot] - car.y, p.x - Math.sin(p.heading) * aim[slot] - car.x) - car.heading) * 2.6), gas: speed < most, brake: speed > most + 60 } }
    }), true, true)
    done = drivers.filter(d => d.laps > 0).length
  }
  assert.equal(done, 4, `after ${t.toFixed(0)} s: ${drivers.map(d => d.laps + ' ' + where(d.car)).join('; ')}`)
})

test('the cream is slippery, and there is room to steer round each smear', () => {
  const { world, course } = nurserySession(), smears = nursery.shapes.filter(s => s.n === 'oil').map(s => s.p)
  assert.equal(smears.length, 2)
  for (const ring of smears) {
    const xs = ring.map(p => p[0]), at = (Math.min(...xs) + Math.max(...xs)) / 2
    const { sample } = course.locate(at, plan(0, .56)[1], ring[0][2]), p = course.pose(sample), half = nursery.edges[Math.floor(sample)]
    let run = 0, best = 0
    for (let off = -half; off <= half; off++) { run = world.support(p.x - Math.sin(p.heading) * off, p.y + Math.cos(p.heading) * off, p.z + 3)?.kind === 'oil' ? 0 : run + 1; best = Math.max(best, run) }
    assert.ok(best > 40, 'only ' + best + ' units free')
  }
  /** How far a hard turn takes a car off its line. */
  const turn = (x, y) => {
    const session = nurserySession(), { car } = session.state
    Object.assign(car, garageCar(session.world, ...plan(x, y), 0, .8 * metre), { vx: 300 })
    for (let i = 0; i < 30; i++) session.tick({ ...idle, right: true })
    return Math.abs(Math.atan2(car.vy, car.vx))
  }
  assert.ok(turn(1.02, .61) < turn(1.02, .44) * .75, `cream ${turn(1.02, .61).toFixed(2)}, mat ${turn(1.02, .44).toFixed(2)}`)
})

for (const [name, nappy, way] of [['a rolled nappy', spec.nappies[1], 1]]) test(name + ' stops a car softly and lets it go again', () => {
  const session = nurserySession(), { car } = session.state
  session.recoverNear(near(nappy.x / metre + 4.1, nappy.y / metre + 3.15, nappy.z / metre))
  Object.assign(car, garageCar(session.world, nappy.x, nappy.y - 70 * way, way * Math.PI / 2, nappy.z), { vy: 300 * way })
  let hardest = 0, back = 0
  for (let i = 0; i < 120; i++) { const was = car.vy; session.tick(idle); hardest = Math.max(hardest, Math.abs(car.vy - was)); back = Math.min(back, car.vy * way) }
  assert.notEqual(car.phase, 'crashed')
  assert.ok(hardest < 60, 'no single jolt: ' + hardest.toFixed(0))
  assert.ok(back > -160, 'not flung back: ' + back.toFixed(0))
  assert.ok(Math.hypot(car.x - nappy.x, car.y - nappy.y) > nappy.radius * .8, 'not left inside it')
})

test('studs rattle a car and cost it a little speed, no more', () => {
  const run = studs => {
    const hazards = nurseryHazards({ ...spec, studs: studs ? spec.studs : [] }), car = garageCar(nurserySession().world, ...plan(2.5, 2.55), Math.PI, .14 * metre)
    car.vx = -400
    let wobble = 0
    for (let i = 0; i < 60; i++) { const was = car.heading; hazards.step([car]); car.x += car.vx / 120; wobble += Math.abs(car.heading - was) }
    return { speed: -car.vx, wobble, turned: Math.abs(car.heading - Math.PI) }
  }
  const rough = run(true), plain = run(false)
  assert.equal(plain.wobble, 0)
  assert.ok(rough.wobble > .02 && rough.turned < .15, JSON.stringify(rough))
  assert.ok(rough.speed < 390 && rough.speed > 320)
})

test('no ball stays between the camera and a car driving through the pit', () => {
  const { pit } = spec, tilt = cameraPitch, eye = [Math.cos(tilt) * Math.SQRT1_2, Math.cos(tilt) * Math.SQRT1_2, Math.sin(tilt)]
  const balls = ballPit(pit, undefined, undefined, eye), { points } = nursery.track, dt = 1 / 60, speed = 250
  let run = 0, longest = 0, steps = 0
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i], [bx, by] = points[i + 1], long = Math.hypot(bx - ax, by - ay), heading = Math.atan2(by - ay, bx - ax)
    if (Math.hypot(ax - pit.x, ay - pit.y) > pit.radius) continue
    for (let s = 0; s < long; s += speed * dt) {
      const x = ax + Math.cos(heading) * s, y = ay + Math.sin(heading) * s
      balls.step([{ x, y, z: 0, heading, vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed }])
      let hidden = false
      for (let b = 0; b < balls.count && !hidden; b++) {
        const d = [balls.x[b] - x, balls.y[b] - y, balls.z[b] - 6], along = d[0] * eye[0] + d[1] * eye[1] + d[2] * eye[2]
        hidden = along > 0 && Math.hypot(...d) ** 2 - along ** 2 < pit.ball ** 2
      }
      run = hidden ? run + 1 : 0
      longest = Math.max(longest, run)
      steps++
    }
  }
  assert.ok(steps > 100)
  assert.ok(longest * dt < .15, 'the middle of the car hidden for ' + (longest * dt).toFixed(2) + ' s')
})
