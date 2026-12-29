// The Garden's hazards: each gives a warning that can be seen, leaves a way past, and never traps a car or hits it over and over.
import assert from 'node:assert/strict'
import test from 'node:test'
import { garageCar } from '../src/garage/garage-physics.ts'
import { garden, gardenSession } from '../src/garden/garden-course.ts'
import { packGarden } from '../src/garden/garden-motion.ts'
import { antsAt, ballAt, ballPart, beesWarn, frogAt, frogLands, frogLeaves, frogRound, gardenCycle, hazardFree, jetAt, moleAt, nextMole, moleEvery, newClock, pigeonAt, pigeonLands, sprinklerRound, wetAt } from '../src/garden/hazards.ts'

const idle = { left: false, right: false, gas: false, brake: false }, gas = { ...idle, gas: true }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
const { hazards: spec, edges } = garden, { points } = garden.track, n = points.length
const plan = (x, y) => [(x - 4.375) * metre, (y - 3.385) * metre]
// The game sends the mole anywhere; here chance runs the same way each time.
let chance = 77
Math.random = () => (chance = (chance * 1664525 + 1013904223) % 4294967296) / 4294967296
/** A session with the clock at `time` and the car standing (or moving) here. */
function put(time, x, y, z, heading = 0, speed = 0) {
  const session = gardenSession(), { car } = session.state
  session.hazards.clock.time = time
  Object.assign(car, garageCar(session.world, x, y, heading, z), { vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed })
  session.state.sample = session.course.locate(x, y, z).sample
  return { session, car, run(seconds, controls = idle, each = () => {}) { for (let i = 0; i < seconds * 120; i++) { session.tick(controls); each(session, i / 120) } } }
}
/** Steers along the road, `off` to one side of the middle, from here for some seconds. */
function follow(session, seconds, { off = 0, top = 435, each = () => {} } = {}) {
  const { state, course } = session, { car } = state
  for (let i = 0; i < seconds * 120; i++) {
    const speed = Math.hypot(car.vx, car.vy), p = course.pose(state.sample + (70 + speed * .16) / 21.8)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading)), most = Math.min(top, sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435)
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * off - car.y, p.x - Math.sin(p.heading) * off - car.x) - car.heading)
    session.tick({ ...idle, steering: limit(turn * 2.6), gas: speed < most, brake: speed > most + 60 })
    if (each(session, i / 120) === false) return
  }
}
const at = (x, y, z) => gardenSession().course.locate(...plan(x, y), z * metre).sample
/** The room left on the wider side of the road beside something here. */
function wayPast(x, y, z, radius) {
  const { course } = gardenSession(), spot = course.locate(x, y, z), edge = edges[Math.floor(spot.sample)]
  return edge + Math.abs(spot.lateral) - radius
}

test('everything on the clock is where it began when the clock starts again', () => {
  const end = gardenCycle - 1e-6, near = (a, b, what) => assert.ok(Math.abs(a - b) < .5, what)
  near(Math.cos(jetAt(spec, end)), Math.cos(jetAt(spec, 0)), 'jet')
  near(ballPart(end), 0, 'ball')
  for (const what of [frogAt.bind(0, spec.frog), antsAt.bind(0, spec.ants[1], 1)]) near(what(end).x, what(0).x, 'x')
  assert.equal(moleAt(end).up, 0)
  near(pigeonAt(end).shadow, pigeonAt(0).shadow, 'pigeon')
})

test('the sprinkler sweeps with the cars, shoves one across the road, and leaves the ground wet for a moment behind it', () => {
  const { sprinkler } = spec, [x, y] = plan(4.75, 6.12)
  assert.ok(turned(jetAt(spec, .1) - jetAt(spec, 0)) > 0, 'over the straight it goes the way the cars do')
  const when = Array.from({ length: 800 }, (_, i) => i / 100).find(t => Math.abs(turned(jetAt(spec, t) - Math.atan2(y - sprinkler.y, x - sprinkler.x))) < .01)
  assert.equal(wetAt(spec, when - .5, x, y), 0, 'dry just before')
  assert.ok(wetAt(spec, when + .2, x, y) > .9 && wetAt(spec, when + 1.5, x, y) > 0 && wetAt(spec, when + 2.6, x, y) === 0)
  const hit = put(when - .3, x, y, 0, Math.PI), before = hit.car.y
  hit.run(1.5)
  assert.ok(hit.car.y - before > 15, 'shoved ' + (hit.car.y - before))
  const dry = put(when + 3, x, y, 0, Math.PI), stays = dry.car.y
  dry.run(1.5)
  assert.ok(Math.abs(dry.car.y - stays) < 1, 'nothing happens out of the jet')
  // Most of the time the road in front of it is dry.
  assert.ok(Array.from({ length: 80 }, (_, i) => wetAt(spec, i / 10, x, y)).filter(w => w === 0).length > 48)
  assert.equal(sprinklerRound, 8)
})

test('every kind of ground feels its own: grass, gravel and wet ground slide more, long grass and soil are slow', () => {
  /** How far a car that turns hard for .6 s has got across the way it started, on ground of this grip. */
  const across = (x, y, z, time) => {
    const { session, car } = put(time, x, y, z), i = Math.floor(session.course.locate(x, y, z).sample), p = session.course.pose(i)
    Object.assign(car, { heading: p.heading, vx: 300 * Math.cos(p.heading), vy: 300 * Math.sin(p.heading) })
    const from = { x: car.x, y: car.y }
    for (let k = 0; k < 40; k++) session.tick({ ...gas, steering: 1 })
    return Math.abs(-(car.x - from.x) * Math.sin(p.heading) + (car.y - from.y) * Math.cos(p.heading))
  }
  const paving = across(...plan(6.8, 6.18), .08 * metre, 5), grass = across(...plan(3.6, 6.18), 0, 5), gravel = across(...plan(7.2, .55), 0, 5)
  assert.ok(paving > grass && grass > gravel, [paving, grass, gravel].join(' '))
  const top = (x, y, z) => { const { car, run } = put(5, x, y, z, Math.PI, 435); let slow = 999; run(.5, gas, () => { slow = Math.min(slow, Math.hypot(car.vx, car.vy)) }); return slow }
  const [x, y] = plan(4.2, 6.18)
  assert.ok(top(x, y + edges[at(4.2, 6.18, 0) | 0] - 12, 0) < 350 && top(x, y, 0) > 430, 'long grass holds a car back')
})

test('slow or slippery ground covers less than a third of the road', () => {
  const { world } = gardenSession()
  const poor = points.filter(([x, y, z]) => { const kind = world.support(x, y, z)?.kind; return kind === 'gravel' || Array.from({ length: 8 }, (_, t) => wetAt(spec, t, x, y)).filter(w => w > .1).length > 2 && Math.abs(z) < 20 }).length
  assert.ok(poor / n < 1 / 3, poor / n)
})

test('the ball rolls out and back on a path that never blocks the road, knocks a car aside and finds its way back', () => {
  const { ball } = spec, clock = newClock(spec)
  for (let t = 0; t < 8; t += .05) {
    const b = ballAt(spec, { ...clock, time: t })
    assert.ok(wayPast(b.x, b.y, 0, ball.radius) > 55, `at ${t.toFixed(1)} s a way of ${wayPast(b.x, b.y, 0, ball.radius).toFixed(0)}`)
  }
  assert.ok(ballPart(1) - ballPart(0) > .2, 'it sets off as the jet hits it')
  // Cars standing all over its path are knocked clear, and it is home for the next round.
  for (const part of [.35, .5, .65]) for (const side of [-40, 0, 40]) {
    const x = ball.from.x + (ball.to.x - ball.from.x) * part, y = ball.from.y + (ball.to.y - ball.from.y) * part + side
    const { session, car, run } = put(7.9, x, y, 0, Math.PI)
    let touching = 0, longest = 0
    run(8, idle, ({ hazards }) => {
      const b = ballAt(spec, hazards.clock)
      touching = Math.hypot(b.x - car.x, b.y - car.y) < ball.radius + 12 ? touching + 1 : 0
      longest = Math.max(longest, touching)
    })
    assert.ok(longest < 200, `held for ${(longest / 120).toFixed(1)} s`)
    assert.equal(car.phase, 'surface')
    const own = session.hazards.clock.ball
    assert.ok(Math.hypot(own.x, own.y) < 25, `the ball is ${Math.hypot(own.x, own.y).toFixed(0)} off`)
  }
})

test('the ball only goes into the little goal when a car nudges it there', () => {
  const alone = put(0, ...plan(6.8, 6.18), .08 * metre)
  alone.run(8.5)
  assert.ok(alone.session.hazards.clock.ball.scored > 8)
  const { session, run } = put(0, ...plan(6.8, 6.18), .08 * metre), { ball } = session.hazards.clock
  run(1.2)
  ball.vx = -230
  run(4)
  assert.ok(ball.scored < 4, 'a goal')
})

test('the mole bulges for over a second first, and wherever it comes up there is lawn under it and a way round', () => {
  const times = Array.from({ length: gardenCycle * 100 }, (_, t) => t / 100), rises = times.find(t => moleAt(t).up > 0)
  assert.ok(times.filter(t => t < moleEvery && moleAt(t).bulge > .5).length > 100, 'warned for over a second')
  assert.ok(times.every(t => { const { bulge, up, since } = moleAt(t); return (!bulge || since < 0) && (!up || since >= 0 && since < 2.5) }), 'the soil heaves before it breaks through, and only then is the mole seen')
  const { world } = gardenSession()
  assert.ok(spec.moles.length > 40)
  for (const [i, mole] of spec.moles.entries()) {
    assert.ok(wayPast(mole.x, mole.y, 0, 30) > 80, 'a way past ' + i)
    for (let a = 0; a < 8; a++) assert.match(world.support(mole.x + 34 * Math.cos(a * Math.PI / 4), mole.y + 34 * Math.sin(a * Math.PI / 4), 3)?.kind ?? '', /^(mown|longgrass)$/, 'lawn round ' + i)
    // Under a car it hops it off; one that stands beside it can drive on.
    const { session, car, run } = put(rises - .1, mole.x, mole.y, 0)
    session.hazards.clock.moles = [i, -1]
    let up = 0
    run(2, idle, () => { up = Math.max(up, car.z) })
    assert.ok(up > 4 && car.phase === 'surface', 'hopped ' + up)
    assert.ok(Math.hypot(car.x - mole.x, car.y - mole.y) > 20, 'beside it')
  }
})

test('nobody can tell where the mole comes up next: any of its spots, but never near the last one', () => {
  const { session, run } = put(.5, ...plan(6.8, 5.9), .08 * metre), { clock } = session.hazards, seen = []
  for (let turn = 0; turn < 60; turn++) {
    const [now, was] = clock.moles
    if (turn) assert.equal(was, seen.at(-1), 'it remembers where the hole is that has to fill in')
    seen.push(now)
    run(moleEvery)
  }
  for (let k = 1; k < seen.length; k++) {
    const [a, b] = [spec.moles[seen[k - 1]], spec.moles[seen[k]]]
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 200, 'somewhere else')
  }
  assert.ok(new Set(seen).size > 20, new Set(seen).size + ' places in 60 turns')
  const from = spec.moles[0], far = spec.moles.filter(m => Math.hypot(m.x - from.x, m.y - from.y) >= 240).length
  assert.equal(new Set(Array.from({ length: 1000 }, (_, k) => nextMole(spec, 0, () => k / 1000))).size, far, 'each of them can be next')
})

test('the mole changes places on the very step its turn begins, also in what is drawn', () => {
  const { session, run } = put(0, ...plan(6.8, 5.9), .08 * metre), { clock } = session.hazards, turn = time => Math.floor(time / moleEvery)
  let was = packGarden(clock), turns = 0
  run(gardenCycle * 5, idle, () => {
    const now = packGarden(clock)
    assert.equal(turn(now[0]) !== turn(was[0]), now[13] !== was[13], `at ${now[0]} the mole is at ${now[13]}, and was at ${was[13]}`)
    if (now[13] !== was[13]) turns++
    was = now
  })
  assert.ok(turns >= 29, turns + ' turns')
})

test('the ants wave first, slow a car but never stop it, and leave gaps', () => {
  for (const [i, line] of spec.ants.entries()) {
    assert.ok(Array.from({ length: 400 }, (_, t) => antsAt(line, i, t / 100)).filter(a => a.waiting).length >= 100)
    const time = Array.from({ length: 400 }, (_, t) => t / 100).find(t => Math.abs(antsAt(line, i, t).part - .5) < .01), band = antsAt(line, i, time)
    assert.ok(wayPast(band.x, band.y, line.z, 27) > 55)
    const session = gardenSession(), { course, state } = session, sample = course.locate(band.x, band.y, line.z).sample
    session.startAt((sample - 9 - course.finishSample + n) % n / n)
    session.hazards.clock.time = (time - .5 + 24) % 24
    Object.assign(state.car, { vx: Math.cos(state.car.heading) * 400, vy: Math.sin(state.car.heading) * 400 })
    let slow = 999
    follow(session, 1.2, { each: () => { slow = Math.min(slow, Math.hypot(state.car.vx, state.car.vy)) } })
    assert.ok(slow > 150 && slow < 380, 'slowed to ' + slow)
  }
})

test('the frog puffs up, lands on one half of the boards, and pushes nobody who stands there into the pond', () => {
  const { frog } = spec
  for (const half of [0, 6]) {
    const down = Array.from({ length: 600 }, (_, t) => half + t / 100).filter(t => frogAt(frog, t).down), puffs = Array.from({ length: 600 }, (_, t) => half + t / 100).filter(t => frogAt(frog, t).puff > .5 && t < down[0])
    assert.ok(puffs.length > 100)
    const { x, y } = frogAt(frog, down[20])
    assert.ok(wayPast(x, y, frog.z, 22) > 75, 'way of ' + wayPast(x, y, frog.z, 22))
    for (const heading of [Math.PI / 2, 0]) {
      const { car, run } = put(down[0] - .2, x, y, frog.z, heading)
      run(3)
      assert.equal(car.phase, 'surface')
      assert.ok(car.z > 10, 'still on the boards')
    }
  }
})

test('the pigeon casts a shadow for over a second before it lands, and a mistimed seesaw leads back to the road', () => {
  assert.ok(Array.from({ length: 400 }, (_, t) => t / 100).filter(t => t < pigeonLands && pigeonAt(t).shadow > .1).length > 130)
  const { seesaw } = spec, heading = Math.atan2(seesaw.far.y - seesaw.foot.y, seesaw.far.x - seesaw.foot.x)
  const { session, car } = put(pigeonLands + .6, seesaw.foot.x - 5 * Math.cos(heading), seesaw.foot.y - 5 * Math.sin(heading), 0, heading, 250)
  const { state } = session, line = [[1.72, 2.94], [1.42, 3.04], [1.42, 3.28], [1.7, 3.36], [2.1, 3.44], [2.12, 3.74], [1.5, 3.8]].map(([x, y]) => plan(x, y))
  let k = 0, i = 0, high = 0
  for (; i < 120 * 9 && k < line.length; i++) {
    if (Math.hypot(line[k][0] - car.x, line[k][1] - car.y) < 45) k++
    const aim = line[Math.min(k, line.length - 1)], speed = Math.hypot(car.vx, car.vy)
    high = Math.max(high, car.z)
    session.tick({ ...idle, steering: limit(3 * turned(Math.atan2(aim[1] - car.y, aim[0] - car.x) - car.heading)), gas: speed < 190, brake: speed > 240 })
  }
  assert.equal(k, line.length, `got to ${k} at ${(car.x / metre + 4.375).toFixed(2)} ${(car.y / metre + 3.385).toFixed(2)}, ${car.phase}`)
  assert.equal(state.recoveries, 0)
  assert.ok(high < 190, 'it tipped under the car')
})

test('no step, gap or drop between the boards and the seesaw', () => {
  const { world } = gardenSession(), { seesaw: { foot, far, half } } = spec, long = Math.hypot(far.x - foot.x, far.y - foot.y), ux = (far.x - foot.x) / long, uy = (far.y - foot.y) / long
  // Straight on to it, all over its width, and from the inside of the corner, along the rail.
  for (const [fromOn, fromOff] of [[-60, 0], [-60, 70], [-50, 100]]) for (const to of [-half + 6, 0, half - 6]) {
    let was
    for (let t = 0; t <= 1; t += .02) {
      const on = fromOn + (60 - fromOn) * t, off = Math.max(-Infinity, fromOff + (to - fromOff) * Math.min(1, t * 1.8)), x = foot.x + ux * on - uy * off, y = foot.y + uy * on + ux * off
      const under = world.support(x, y, (was ?? 14) + 6)
      assert.ok(under && under.kind !== 'pit', `falls in at ${on.toFixed()}, ${off.toFixed()}`)
      if (was !== undefined) assert.ok(Math.abs(under.height - was) < 5, `a step from ${was.toFixed(1)} to ${under.height.toFixed(1)} at ${on.toFixed()}, ${off.toFixed()}`)
      was = under.height
    }
  }
})

test('the bough runs on to the rope bridge with no step or gap, all over its width', () => {
  const { world } = gardenSession(), { path, half, join } = garden.shortcut, [knee, from] = [path[3], path[2]]
  const long = Math.hypot(knee[0] - from[0], knee[1] - from[1]), ux = (knee[0] - from[0]) / long, uy = (knee[1] - from[1]) / long
  // The bridge climbs across the mouth: a car on either side of the fan has to come up level with it there. A car climbs a lip of 6 at most.
  for (const off of [-half + 5, 0, half - 5]) for (const part of [.06, .25, .5, .75, .94]) {
    const [, [x1, y1]] = join[Math.round(part * (join.length - 1))], x0 = knee[0] - uy * off - ux * 40, y0 = knee[1] + ux * off - uy * 40
    const xm = knee[0] - uy * half * (2 * part - 1) * .9, ym = knee[1] + ux * half * (2 * part - 1) * .9
    // Along the bough, to this board's own place in the fan, and on to the bridge.
    let was
    for (const [ax, ay, bx, by] of [[x0, y0, xm, ym], [xm, ym, x1, y1], [x1, y1, x1 - 60, y1]]) for (let t = 0; t <= 1; t += .01) {
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, under = world.support(x, y, (was ?? .47 * metre) + 6)
      assert.ok(under && under.height > .4 * metre, `falls at ${(x / metre + 4.375).toFixed(2)}, ${(y / metre + 3.385).toFixed(2)}`)
      if (was !== undefined) assert.ok(Math.abs(under.height - was) < 5, `a step from ${was.toFixed(1)} to ${under.height.toFixed(1)}`)
      was = under.height
    }
  }
})

test('a car that turns off the bough early or late, slow or fast, gets on to the rope bridge', () => {
  const { path: [, , a, b] } = garden.shortcut, heading = Math.atan2(b[1] - a[1], b[0] - a[0])
  for (const off of [-25, 0, 25]) for (const top of [180, 300, 400]) for (const turnAt of [1, .85, .7]) {
    const session = gardenSession(), { car } = session.state, middle = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * .35)
    session.startAt(0)
    session.state.sample = session.course.locate(...plan(.55, 2.6), .8 * metre).sample
    session.state.nextGate = session.course.gates.findIndex(gate => gate.label === 'the tree house')
    Object.assign(car, { x: middle[0] - Math.sin(heading) * off, y: middle[1] + Math.cos(heading) * off, z: middle[2], heading, vx: Math.cos(heading) * top, vy: Math.sin(heading) * top, vz: 0, phase: 'surface' })
    const there = () => car.z > metre && car.y < plan(0, 1.95)[1]
    for (let k = 0; k < 120 * 6 && !there(); k++) {
      const aim = car.x > plan(turnAt, 0)[0] ? plan(.6, 2.6) : [plan(.55, 0)[0], Math.min(car.y - .35 * metre, plan(0, 2.2)[1])], speed = Math.hypot(car.vx, car.vy)
      session.tick({ ...idle, steering: limit(turned(Math.atan2(aim[1] - car.y, aim[0] - car.x) - car.heading) * 3), gas: speed < top, brake: speed > top + 50 })
      assert.ok(car.z > .4 * metre && car.phase !== 'crashed', `${off} aside at ${top}, turning at ${turnAt}: fell at ${(car.x / metre + 4.375).toFixed(2)}, ${(car.y / metre + 3.385).toFixed(2)}`)
    }
    assert.ok(there(), `${off} aside at ${top}, turning at ${turnAt}: got no further than ${(car.x / metre + 4.375).toFixed(2)}, ${(car.y / metre + 3.385).toFixed(2)}`)
  }
})

test('the pigeon leaves an empty seesaw as it is, so that its foot is down whenever a car comes', () => {
  const session = gardenSession(), { hazards, state } = session
  for (let k = 0; k < 120 * 9; k++) { session.tick(idle); assert.equal(hazards.clock.tilt, 1) }
  const { foot, far } = spec.seesaw, heading = Math.atan2(far.y - foot.y, far.x - foot.x)
  // Whatever the moment, a car that drives on straight is thrown or gets up to the middle: it never ends up underneath.
  for (let time = 0; time < 4; time += .25) for (const off of [-25, 0, 25]) {
    const { session, car } = put(time, foot.x - 60 * Math.cos(heading) - off * Math.sin(heading), foot.y - 60 * Math.sin(heading) + off * Math.cos(heading), 6, heading, 240)
    let high = 0
    for (let k = 0; k < 120 * 1.2 && high < 100; k++) { session.tick({ ...idle, gas: Math.hypot(car.vx, car.vy) < 240 }); high = Math.max(high, car.z) }
    assert.ok(high >= 100 && session.state.recoveries === 0, `at ${time} s, ${off} aside: got to ${high.toFixed()}`)
  }
  assert.equal(state.recoveries, 0)
})

test('the trampoline carries every car on to the picnic table, slow or fast', () => {
  for (const speed of [120, 220, 330, 435, 540]) for (const off of [-50, 0, 50]) {
    const { car, session } = put(0, ...plan(1.6, .55), 1.1 * metre, 0, speed)
    car.y += off
    let bounced = 0, was = ''
    follow(session, 5, { off, top: speed, each: () => { if (car.phase === 'jump' && was !== 'jump') bounced++; was = car.phase } })
    assert.equal(session.state.recoveries, 0, `${speed}, ${off}: ${(car.x / metre + 4.375).toFixed(2)} ${(car.z / metre).toFixed(2)}`)
    assert.ok(bounced > 0 && car.x > plan(3.3, 0)[0], `${speed}, ${off}: bounced ${bounced}, x ${(car.x / metre + 4.375).toFixed(2)}`)
  }
})

test('the bees warn first; a quick car gets away, a slow one is held up once, and the netting is safe', () => {
  const chase = (how, before = () => {}) => {
    const session = gardenSession(), { course } = session, moods = new Map(), start = spec.bees.from - 12
    session.startAt((start - course.finishSample + n) % n / n)
    const { car } = session.state
    Object.assign(car, { vx: Math.cos(car.heading) * 300, vy: Math.sin(car.heading) * 300 })
    before(session)
    follow(session, 24, { ...how, each: ({ hazards }) => { const { mood } = hazards.clock.bees; moods.set(mood, (moods.get(mood) ?? 0) + 1 / 120); return session.state.sample < spec.bees.to + 25 } })
    return moods
  }
  const quick = chase({}), slow = chase({ top: 210 })
  assert.ok(Math.abs(quick.get('warn') - beesWarn) < .1 && !quick.has('sting'), 'a quick car: ' + [...quick])
  assert.ok(slow.get('sting') > .5 && slow.get('sting') < 1.5, 'a slow car: ' + [...slow])
  const { session } = put(0, ...plan(7.4, 2.6), 0), p = session.course.pose(Math.floor((spec.bees.shelter[0] + spec.bees.shelter[1]) / 2)), { side } = spec.bees
  const under = off => session.hazards.sheltered({ ...session.state.car, x: p.x - Math.sin(p.heading) * off * side, y: p.y + Math.cos(p.heading) * off * side, z: 0 })
  assert.ok(under(60) && !under(0) && !under(-60))
})

test('the goal net gives, and turns a car that drives straight into it back on to the road', () => {
  const { car, run, session } = put(5, ...plan(1.5, 6.18), 0, Math.PI, 435)
  let still = 0
  run(1.6, gas, () => { if (Math.hypot(car.vx, car.vy) < 40) still++ })
  assert.ok(still < 30, `stood for ${still} steps`)
  assert.ok(session.state.sample > at(.825, 5.6, 0) - 12, 'round the bend on its own')
})

test('the start and the landing after each jump are clear of every hazard, and so is most of the lap', () => {
  const { course } = gardenSession(), { start } = garden.track, free = (x, y, z) => hazardFree(spec, course, { x, y, z })
  for (const back of [-140, 0, 60]) for (const side of [-45, 45]) assert.ok(free(start.x + back, start.y + side, start.z))
  for (const [x, y, z] of [[3.6, .55, .62], [6.8, .55, 0]]) assert.ok(free(...plan(x, y), z * metre))
  assert.ok(points.filter(p => free(...p)).length > n * .5)
})

test('laps count whatever the clock says when they start', async t => {
  for (let k = 0; k < 6; k++) await t.test('clock at ' + k * 4, () => {
    const session = gardenSession()
    session.hazards.clock.time = k * 4 + .7
    follow(session, 85, { off: (k % 3 - 1) * 40, each: ({ state }) => state.laps < 1 })
    assert.equal(session.state.laps, 1)
    assert.ok(session.state.recoveries <= 1, session.state.recoveries + ' recoveries')
  })
})

test('the pond breaks into rings as the frog leaves one pad and lands on the other', () => {
  const { frog } = garden.hazards, off = (time, pad) => { const f = frogAt(frog, time); return Math.hypot(f.x - pad.x, f.y - pad.y) }
  for (const way of [0, 1]) {
    const start = way * frogRound, here = frog.pads[way], there = frog.pads[1 - way]
    assert.ok(off(start + frogLeaves - .01, here) < 1e-6 && off(start + frogLeaves + .05, here) > 1)
    assert.ok(off(start + frogLands - .05, there) > 1 && off(start + frogLands + .001, there) < 1e-6)
  }
})
