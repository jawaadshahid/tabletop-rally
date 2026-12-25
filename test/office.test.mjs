import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { chairAt, cradleAt, chargeSeconds, fanAt, officeCycle, officeHazards, pageAt, shredderAt, tapeAt } from '../src/office/hazards.ts'
import { catJoints, catMoves, toes, turned } from '../src/office/cat-moves.ts'
import { catSpots, catWarning, officeCat, pawAt, swipeSeconds } from '../src/office/cat.ts'
import { follow, followerOf } from '../src/office/office-camera.ts'
import { messageAt, messageSeconds, messageWords } from '../src/office/laptop.ts'
import { keyPlaces } from '../src/office/small-things.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { office, officeSession } from '../src/office/office-course.ts'

const idle = { left: false, right: false, gas: false, brake: false }

/** Drives like a careful person: looks a little way ahead, brakes for the tight corners, and takes the open side of the cradle. */
function drive(session, laps, seconds) {
  const { state, course } = session, { car } = state
  const { cradle } = office.hazards
  let time = 0, side = 0
  while (state.laps < laps && time < seconds) {
    const speed = Math.hypot(car.vx, car.vy)
    const turnTo = sample => {
      const p = course.pose(sample), angle = Math.atan2(p.y - car.y, p.x - car.x) - car.heading
      return Math.atan2(Math.sin(angle), Math.cos(angle))
    }
    const bend = course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading
    const sharp = Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))), most = sharp > 1.5 ? 260 : sharp > 1 ? 330 : 435
    let turn = turnTo(state.sample + (70 + speed * .16) / 21.8)
    const left = car.y - cradle.y
    if (Math.abs(car.z - cradle.z) < 20 && Math.abs(car.x - cradle.x) < 200 && left < 270 && left > -45) {
      if (left > 120 || !side) {
        const then = cradleAt(cradle, session.hazards.clock.time + Math.max(0, left) / Math.max(120, speed))
        side = then.at(-1).angle ? -1 : 1
      }
      const angle = Math.atan2(left > 60 ? cradle.y + 40 - car.y : -60, cradle.x + side * 70 - car.x) - car.heading
      turn = Math.atan2(Math.sin(angle), Math.cos(angle))
    } else side = 0
    session.tick({ ...idle, steering: Math.max(-1, Math.min(1, turn * 2.6)), gas: speed < most, brake: speed > most + 60 })
    time += 1 / 120
  }
  return time
}

test('Home Office uses the desk ID in solo play and rooms', () => {
  assert.equal(courses.desk.id, 'desk')
  assert.equal(courses.desk.name, 'Home Office')
  assert.equal(courses.desk.points.length, office.track.points.length)
  assert.equal(courses.desk.gateSamples.length, office.track.gates.length)
})

test('the home office track file is what its generator writes', () => {
  const file = new URL('../src/assets/office/office-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [new URL('../art/office/build-office.mjs', import.meta.url).pathname])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the home office lap is 60 to 80% of the Garage Shed, and starts on the desk', () => {
  const { points, start, unitsPerMetre } = office.track
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % points.length][0], p[1] - points[(i + 1) % points.length][1]), 0) / unitsPerMetre
  assert.ok(length > .6 * 53 && length < .8 * 53, length + ' m')
  const { state, course } = officeSession()
  assert.ok(Math.abs(state.car.z - start.z) < 1)
  assert.ok(Math.abs(course.pose(course.finishSample).z - start.z) < 6)
})

test('laps of the home office count whenever they are started, with the hazards running', () => {
  for (const wait of [0, 3, 7, 12]) {
    const session = officeSession()
    for (let i = 0; i < wait * 120; i++) session.tick(idle)
    const time = drive(session, 2, 240)
    assert.equal(session.state.laps, 2, `after ${time.toFixed(0)} s, waiting ${wait} s: ${session.state.missed ?? session.state.sample}`)
    assert.ok(session.state.last > 45 && session.state.last < 95, 'lap of ' + session.state.last)
  }
})

test('going over the edge of the desk is a crash, and the car comes back on it', () => {
  const session = officeSession(), { car } = session.state
  let crashed = false
  for (let i = 0; i < 120 * 8 && !(crashed && car.phase === 'surface'); i++) {
    session.tick({ ...idle, gas: !crashed })
    crashed ||= car.phase === 'crashed'
  }
  assert.ok(crashed)
  assert.ok(Math.abs(car.z - office.track.start.z) < 1)
})

test('every edge of the road is what the track says: tape, hard objects or a drop', () => {
  const { track, edges, kinds } = office, { world } = officeSession(), { points } = track, n = points.length
  assert.equal(kinds.length, n)
  const share = { T: 0, H: 0, D: 0 }, wrong = { H: 0, D: 0 }
  for (let i = 0; i < n; i++) {
    const [x, y, z] = points[i], a = points[(i + n - 1) % n], b = points[(i + 1) % n], length = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (const side of [0, 1]) {
      const kind = kinds[i][side], way = side ? 1 : -1, spot = off => [x - (b[1] - a[1]) / length * way * off, y + (b[0] - a[0]) / length * way * off]
      share[kind]++
      if (kind === 'H') {
        const [px, py] = spot(edges[i] + 12)
        const near = world.solids.some(s => s.z1 >= z + 8 && s.z0 <= z + 10 && boxOverlap({ x: px, y: py, z0: s.z0, z1: s.z1, halfX: 50, halfY: 50, cos: 1, sin: 0 }, s))
        if (!near) wrong.H++
      }
      if (kind === 'D' && [40, 75, 105].every(off => (world.support(...spot(edges[i] + off), z)?.height ?? -99) > z - 14)) wrong.D++
    }
  }
  for (const kind of ['T', 'H', 'D']) assert.ok(share[kind] > .15 * 2 * n, `${kind}: ${share[kind]} of ${2 * n}`)
  // The ends of a stretch, where one kind of edge gives way to another, may be loose.
  assert.ok(wrong.H < .1 * share.H, `${wrong.H} of ${share.H} hard edges have nothing beside them`)
  assert.ok(wrong.D < .15 * share.D, `${wrong.D} of ${share.D} drops are not drops`)
})

test('what lines the road is solid all the way back, and its side facing the road is where the layout puts it', () => {
  const { track, shapes, edges } = office, { backs } = JSON.parse(readFileSync(new URL('../art/office/backs.json', import.meta.url), 'utf8'))
  const blocks = shapes.filter(s => s.n === 'Edge block'), solid = track.colliders.filter(c => c.name === 'Edge block')
  assert.equal(solid.length, blocks.length)
  assert.ok(Object.keys(backs).length > 100)
  const covered = new Map(Object.values(backs).flatMap(back => back.blocks.map(n => [n, back])))
  blocks.forEach((b, n) => {
    const c = solid[n], cos = Math.cos(b.heading), sin = Math.sin(b.heading)
    if (!c.outline) return assert.ok(c.x === b.x && c.y === b.y && c.halfX === b.halfX && c.halfY === b.halfY && c.z1 === b.z1, 'block ' + n)
    assert.ok(covered.has(n) && c.z0 === b.z0 && c.z1 >= b.z1, 'block ' + n)
    // Seen from the block: x along the road, y away from it.
    const seen = ([x, y]) => [(x - b.x) * cos + (y - b.y) * sin, (y - b.y) * cos - (x - b.x) * sin], line = c.outline.map(([x, y]) => seen([x + c.x, y + c.y]))
    const away = Math.sign(line.reduce((sum, [, y]) => Math.abs(y) > Math.abs(sum) ? y : sum, 0))
    for (const x of [-b.halfX, b.halfX]) assert.ok(line.some(p => Math.hypot(p[0] - x, p[1] + away * b.halfY) < .02), `block ${n}: its front has moved`)
    assert.ok(line.every(p => p[1] * away > -b.halfY - .02), `block ${n}: it stands out towards the road`)
    for (const [x, y] of c.outline) track.points.forEach((p, i) => {
      if (Math.abs(p[2] - b.z0) < 40) assert.ok(Math.hypot(p[0] - x - c.x, p[1] - y - c.y) > edges[i], `block ${n}: over the road at ${i}`)
    })
  })
  // And a car is stopped where the back of a thing is drawn: here in the middle of the road map, well behind its block.
  const { world } = officeSession(), { p } = Object.values(backs).find(b => b.what === 'road_map'), [x, y] = [0, 1].map(i => p.reduce((sum, spot) => sum + spot[i], 0) / p.length)
  assert.ok(world.solids.some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 1, halfY: 1, cos: 1, sin: 0 }, s)))
})

test('a car that comes down behind the things in the drawer or on the storage box has a way back to the road', () => {
  const { world } = officeSession(), { track, edges } = office, step = 5
  for (const [name, x0, y0, z] of [['drawer', -250, -330, 327], ['storage box', 1366, -262, 229]]) {
    const road = track.points.map((p, i) => [...p, edges[i]]).filter(p => Math.abs(p[2] - z) < 6), seen = new Set(), next = [[0, 0]]
    // Every spot that something a car wide can get to from there, a step at a time.
    const room = (x, y) => Math.abs((world.support(x, y, z)?.height ?? -99) - z) < 5 &&
      !world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: z + 2, z1: z + 12, halfX: 10.5, halfY: 10.5, cos: 1, sin: 0 }, s))
    let out = false
    while (next.length && !out) {
      const [i, j] = next.pop(), x = x0 + i * step, y = y0 + j * step, key = i + ',' + j
      if (seen.has(key) || !room(x, y)) continue
      seen.add(key)
      out = road.some(p => Math.hypot(p[0] - x, p[1] - y) < p[3] - 12)
      next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
    }
    assert.ok(seen.size, `${name}: something stands on the spot itself`)
    assert.ok(out, `${name}: shut in after ${seen.size} spots`)
  }
})

test('the road bends all the way round but for one long straight, wide enough to pass on', () => {
  const { track: { points, halfWidth }, edges } = office, n = points.length
  const heading = i => { const a = points[i % n], b = points[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  let turning = 0, start = 0
  const straights = []
  for (let i = 0; i < n; i++) {
    const turn = Math.abs(Math.atan2(Math.sin(heading(i + 1) - heading(i)), Math.cos(heading(i + 1) - heading(i))))
    turning += turn
    if (turn > .05) {
      straights.push({ long: (i - start) * 21.8, from: start, to: i })
      start = i + 1
    }
  }
  assert.ok(turning * 180 / Math.PI / (n * 21.8 / 1000) > 150)
  const [longest, second] = straights.toSorted((a, b) => b.long - a.long)
  assert.ok(longest.long > 950 && longest.long < 1300 && points[longest.from][2] < 5, longest.long + ' units')
  assert.ok(second.long < 1000, second.long + ' units')
  const broad = edges.slice(longest.from, longest.to).filter(edge => edge > halfWidth * 1.25).length
  assert.ok(broad * 21.8 > 750, broad * 21.8 + ' units of it are wide')
})

test('the way through the toy arch counts, saves a clean driver a second or two, and has a car clip something if it is not steered', () => {
  const { path, half } = office.shortcut
  assert.ok(half * 2 > 40 && half * 2 < 60)
  /** From the long straight to past the crate: seconds, whether it touched something, and the laps and gates it had. */
  const run = (cut, wake = true) => {
    const session = officeSession(), { state, course } = session, { car } = state
    const [from, to] = [[480, 1140], [-780, 1140]].map(([x, y]) => course.locate(x, y, 0).sample)
    session.startAt((from - course.finishSample + course.n) % course.n / course.n)
    Object.assign(car, { vx: -300, vy: 0 })
    state.nextGate = course.gates.findIndex(gate => gate.label === 'the toy crate')
    let time = 0, was = 300, touched = false
    for (; time < 15 && !(state.sample >= to && state.sample < to + 60); time += 1 / 120) {
      const speed = Math.hypot(car.vx, car.vy), inside = cut && car.x > path.at(-1)[0]
      let aim = course.pose(state.sample + (70 + speed * .16) / 21.8)
      if (inside) {
        const x = car.x - 30 - speed * .12, k = wake ? Math.max(0, path.findLastIndex(p => p[0] > x)) : 0, [a, b] = [path[k], path[Math.min(k + 1, path.length - 1)]]
        aim = { x, y: wake && a !== b ? a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (a[0] - x) / (a[0] - b[0]))) : path[0][1] }
      }
      const turn = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading, bend = course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading
      const sharp = inside ? 0 : Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))), most = inside ? 330 : sharp > 1.5 ? 260 : sharp > 1 ? 330 : 435
      session.tick({ ...idle, steering: Math.max(-1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.6)), gas: speed < most, brake: speed > most + 60 })
      const now = Math.hypot(car.vx, car.vy)
      touched ||= was - now > 40
      was = now
    }
    return { time, touched, gate: state.nextGate, gates: course.gates.findIndex(gate => gate.label === 'the toy crate') }
  }
  const round = run(false), through = run(true), asleep = run(true, false)
  for (const { gate, gates } of [round, through]) assert.equal(gate, gates + 1, 'the crate counts')
  assert.ok(!through.touched, 'there is a clean way through')
  assert.ok(round.time - through.time > .8 && round.time - through.time < 2.6, `${round.time} s round, ${through.time} s through`)
  assert.ok(asleep.touched || asleep.time > through.time + .3, 'straight on is not enough')
})

test('the chair stands over the road and leaves a way between its wheels at any moment', () => {
  const { chair } = office.hazards
  assert.ok(office.track.points.some(([x, y, z]) => z < 5 && Math.hypot(x - chair.x, y - chair.y) < 110))
  const { wheels } = chairAt(chair, 5), speed = Math.hypot(wheels[0].vx, wheels[0].vy)
  assert.ok(speed < 70, 'wheels at ' + speed)
  assert.ok(Math.hypot(wheels[0].x - wheels[1].x, wheels[0].y - wheels[1].y) - 2 * chair.wheel > 100)
})

test('every hazard is back where it started when the clock is', () => {
  const { cradle, chair } = office.hazards
  cradleAt(cradle, 0).forEach((ball, i) => assert.ok(Math.abs(ball.x - cradleAt(cradle, officeCycle)[i].x) < 1e-6))
  const [from, to] = [0, officeCycle].map(time => chairAt(chair, time))
  assert.ok(Math.hypot(from.wheels[0].x - to.wheels[0].x, from.wheels[0].y - to.wheels[0].y) < 1e-6)
  assert.deepEqual(fanAt({ time: 0 }), fanAt({ time: officeCycle }))
  assert.deepEqual(shredderAt(0), shredderAt(officeCycle))
  assert.deepEqual(tapeAt(office.hazards.tape, 0), tapeAt(office.hazards.tape, officeCycle))
})

test('parcel tape slows a car right down but never holds it, and is gone once it has been wound in', () => {
  const { tape } = office.hazards, half = officeCycle / 2
  // It rolls without jumping, all the way along and back.
  for (let t = 0; t < officeCycle; t += .05) {
    const a = tapeAt(tape, t), b = tapeAt(tape, t + .05)
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 16, 'jumps at ' + t)
  }
  assert.equal(tapeAt(tape, half - .5).laid, tape.path.length - 1)
  // The same car, flat out along its first straight, with the tape down and with it wound in.
  const [x, y] = tape.path[2], [nx, ny] = tape.path[3], heading = Math.atan2(ny - y, nx - x)
  const speedAfter = time => {
    const session = officeSession(), { car } = session.state
    session.hazards.clock.time = time
    Object.assign(car, { x, y, z: 0, heading, phase: 'surface', vx: 400 * Math.cos(heading), vy: 400 * Math.sin(heading), vz: 0 })
    for (let i = 0; i < 50; i++) session.tick({ ...idle, gas: true })
    return Math.hypot(car.vx, car.vy)
  }
  const stuck = speedAfter(half - .6), free = speedAfter(officeCycle - .8)
  assert.ok(stuck < .7 * free, `${stuck} on the tape, ${free} without`)
  assert.ok(stuck > 100)
})

test('the pad past the folder sweeps the car behind off it, and not the one that set it off', () => {
  const lead = officeSession(), rival = officeSession(), { ruler } = office.hazards, hazards = officeHazards(office.hazards)
  const put = ({ state: { car } }, x, y, vx) => Object.assign(car, { x, y, z: ruler.z + 2, heading: 0, phase: 'surface', vx, vy: 0, vz: 0 })
  put(lead, ruler.pad.x - 20, ruler.pad.y, 150)
  put(rival, ruler.x - 190, ruler.y + .17 * 708.5, 150)
  let swept = false
  for (let i = 0; i < 120 * 2; i++) {
    for (const session of [lead, rival]) session.tick({ ...idle, brake: i > 40 && session === lead })
    hazards.step([lead.state.car, rival.state.car])
    swept ||= rival.state.car.phase === 'crashed'
    assert.notEqual(lead.state.car.phase, 'crashed')
    if (swept) break
  }
  assert.ok(swept, 'the rival stayed on')
})

test("the Newton's cradle stands on the road, and one side of it or the other is always open", () => {
  const { cradle } = office.hazards, { points } = office.track, fits = 28
  assert.ok(points.some(([x, y, z]) => Math.hypot(x - cradle.x, y - cradle.y) < 12 && Math.abs(z - cradle.z) < 5))
  let blocked = 0
  for (let t = 0; t < officeCycle; t += .02) {
    const balls = cradleAt(cradle, t), left = balls[0].x - cradle.radius - (cradle.x - cradle.posts), right = cradle.x + cradle.posts - balls.at(-1).x - cradle.radius
    assert.ok(Math.max(left, right) > fits, `shut at ${t}`)
    if (Math.min(left, right) < fits) blocked++
  }
  assert.ok(blocked * .02 > .4 * officeCycle, 'a driver has to choose')
})

test('the laptop lies across the start line, low enough to drive over', () => {
  const { laptop, track } = office, { course, world } = officeSession(), line = course.pose(course.finishSample)
  assert.ok(line.x > laptop.x0 && line.x < laptop.x1 && line.y > laptop.y && line.y < laptop.y1)
  assert.ok(laptop.z - track.start.z < 6)
  assert.ok(Math.abs(world.support(line.x, line.y, line.z).height - laptop.z) < .1)
})

test('the laptop goes back to its own work: the message at the line lasts a few seconds, and nothing on it counts', () => {
  const source = readFileSync(new URL('../src/office/laptop.ts', import.meta.url), 'utf8')
  assert.match(source, /'Feed the cat'/)
  assert.doesNotMatch(source, /\d:\d\d|Date|performance/)
  assert.equal(messageAt(-1).shown, 0)
  assert.equal(messageAt(1).shown, 1)
  assert.equal(messageAt(messageSeconds).shown, 0)
  assert.ok(messageSeconds < 5)
  assert.equal(messageWords({ kind: 'go' }).big, 'GO!')
  assert.deepEqual(['big', 'below'].map(k => messageWords({ kind: 'lap', lap: 2, seconds: 63.98, best: 64.71 })[k]), ['1:03.98', 'New best, by 0.73 s'])
  assert.equal(messageWords({ kind: 'lap', lap: 3, seconds: 66.4, best: 63.98 }).below, '2.42 s off your best')
  assert.equal(messageWords({ kind: 'missed', what: 'the drawer' }).below, 'the drawer')
})

test('the laptop\'s up and down arrows share one key\'s place, one above the other', () => {
  const keys = keyPlaces(200, 80), [up, down] = ['\u25b2', '\u25bc'].map(says => keys.filter(key => key.says === says))
  assert.deepEqual([up.length, down.length], [1, 1])
  assert.equal(up[0].x, down[0].x)
  assert.ok(down[0].y > up[0].y && up[0].deep < .6 * keys.find(key => key.says === '\u25c0').deep)
})

test('the camera goes with the car over every jump and drop: it neither waits, nor dives for the floor, nor lurches', () => {
  const session = officeSession(), { car } = session.state, view = followerOf(car), tick = session.tick, flights = []
  let ticks = 0, before = { ...view }, wasRising = 0, air
  session.tick = controls => {
    tick(controls)
    if (++ticks % 2) return
    follow(view, car, 1000 / 60)
    const flying = car.phase === 'jump' || car.phase === 'fall', rising = (view.z - before.z) * 60
    if (flying && !air) flights.push(air = { from: car.z, frames: 0 })
    if (air) {
      air.frames++
      assert.ok(Math.hypot(view.x - car.x, view.y - car.y) < 130, 'the car runs out of the picture at ' + Math.round(session.state.sample))
      assert.ok(view.z > car.z - 40 && view.z < car.z + 120, 'the camera is not at the height of the car at ' + Math.round(session.state.sample))
      assert.ok(Math.abs(rising - wasRising) < 60, 'a jolt at ' + Math.round(session.state.sample) + ': ' + Math.round(rising - wasRising))
      if (!flying && Math.abs(rising) < 5) air = undefined
    }
    wasRising = rising
    before = { ...view }
  }
  drive(session, 1, 150)
  assert.equal(session.state.laps, 1)
  assert.ok(flights.filter(f => f.frames > 12).length >= 4, 'the lap has its jumps')
})

test('no car cuts through the middle of the work desk: past the speaker by the cradle, or the camera between the mouse and the phone', () => {
  const { shapes } = office
  // The road itself runs along the speaker's other side, so there only what heads straight for it counts.
  for (const [name, along, beside, slants] of [['Portable speaker', 'y', 0, [0]], ['Camera', 'x', 12, [-.4, 0, .4]]]) {
    const thing = shapes.find(s => s.n === name), [across, half, halfAcross] = along === 'y' ? ['x', 'halfY', 'halfX'] : ['y', 'halfX', 'halfY']
    // Straight at the opening, flat out, along lines a few units apart and at three angles: nobody gets past the far side of it.
    for (let aim = thing[across] - thing[halfAcross] - beside; aim <= thing[across] + thing[halfAcross] + 12; aim += 6) for (const way of [1, -1]) for (const slant of slants) {
      const session = officeSession(), { car } = session.state, heading = (along === 'y' ? way * Math.PI / 2 : way > 0 ? 0 : Math.PI) + slant
      const back = 60 + thing[half], from = { x: -back * Math.cos(heading), y: -back * Math.sin(heading) }
      const start = { [along]: thing[along] + from[along], [across]: aim + from[across] }
      Object.assign(car, { ...start, z: thing.z0 + 1, heading, phase: 'surface', vx: 260 * Math.cos(heading), vy: 260 * Math.sin(heading), vz: 0 })
      for (let i = 0; i < 100; i++) {
        session.tick({ ...idle, gas: true })
        assert.ok(way * (car[along] - thing[along]) < thing[half] || Math.abs(car[across] - thing[across]) > thing[halfAcross] + 14, `${name}: through at ${aim}, ${way}, ${slant}`)
      }
    }
  }
})

test('the shredder leaves the far side of the road alone and drags in a car that comes close', () => {
  const { mouth: [x, y], reach } = office.hazards.shredder, running = Array.from({ length: officeCycle * 10 }, (_, i) => i / 10).find(t => shredderAt(t).pull > .99)
  const speedAt = far => {
    const hazards = officeHazards(office.hazards), car = { ...officeSession().state.car, x: x - far, y, z: 0, phase: 'surface', vx: 0, vy: 0, vz: 0 }
    hazards.clock.time = running
    hazards.step([car])
    hazards.clock.time = running
    return Math.hypot(car.vx, car.vy)
  }
  assert.equal(reach, 210)
  assert.equal(speedAt(reach + 1), 0)
  assert.ok(speedAt(100) * 120 > 690 && speedAt(177) < .35 * speedAt(100))
})

test('the cat gives a warning before it swipes, washes after it, and is somewhere else on the next lap', () => {
  const session = officeSession(), { cat } = session, seen = new Map()
  let mood = cat.mood, for_ = 0, ready = 0
  const watched = { ...session, tick(controls) {
    session.tick(controls)
    const { laps } = session.state
    if (cat.mood !== mood) {
      if (cat.mood === 'swipe') {
        assert.equal(mood, 'ready')
        assert.ok(ready >= catWarning - .01, 'a warning of ' + ready)
        assert.ok(!seen.has(laps), 'one swipe a lap at a driver who keeps going')
        seen.set(laps, cat.spot)
      }
      if (mood === 'swipe') assert.ok(cat.mood === 'wash' && for_ >= swipeSeconds - .01)
      mood = cat.mood
      for_ = 0
    }
    for_ += 1 / 120
    if (mood === 'ready') ready = for_
  } }
  drive(watched, 3, 300)
  assert.deepEqual([...seen], [[0, 0], [1, 1], [2, 2]], 'it plays in every one of its places')
})

/** A car standing still: this far round the lap, and this far from the middle of the road towards the cat. */
function parked(course, spot, sample, towards) {
  const p = course.pose(sample), side = Math.sign((spot.y - p.y) * Math.cos(p.heading) - (spot.x - p.x) * Math.sin(p.heading))
  return { x: p.x - Math.sin(p.heading) * side * towards, y: p.y + Math.cos(p.heading) * side * towards, z: 0, heading: p.heading, vx: 0, vy: 0, turn: 0, pitch: 0, roll: 0, phase: 'surface' }
}
const besideCat = (course, spot) => Array.from({ length: course.n }, (_, i) => i).filter(i => {
  const { x, y, z } = course.pose(i), dx = x - spot.x, dy = y - spot.y
  return z < 30 && Math.hypot(dx, dy) < 560 && dx * Math.cos(spot.heading) + dy * Math.sin(spot.heading) > 0
})

test('the far half of the road is always out of the cat\'s reach, and the near half in front of it is not', () => {
  const { course } = officeSession()
  catSpots.forEach((spot, k) => {
    const caught = towards => besideCat(course, spot).filter(sample => {
      const car = parked(course, spot, sample, towards), { cat, step } = officeCat(k)
      let swiped = false
      for (let i = 0; i < 700 && !(swiped && cat.mood === 'wash'); i++) {
        step([car], 0)
        if (cat.mood === 'swipe') swiped = true
      }
      return car.phase === 'crashed'
    }).length
    for (const towards of [-12, -25, -45, -65]) assert.equal(caught(towards), 0, `${spot.name}: caught ${-towards} units into the far half`)
    assert.ok(caught(40) >= 5, `${spot.name}: catches nobody close to it`)
  })
})

test('a car the cat has caught tumbles, comes back on the road, and is left alone until it has driven away', () => {
  catSpots.forEach((spot, k) => {
    const session = officeSession(k), { state, course } = session, { car } = state
    const nearest = besideCat(course, spot).reduce((a, b) => Math.hypot(course.pose(a).x - spot.x, course.pose(a).y - spot.y) < Math.hypot(course.pose(b).x - spot.x, course.pose(b).y - spot.y) ? a : b)
    session.startAt((nearest - course.finishSample + course.n) % course.n / course.n)
    const at = parked(course, spot, nearest, 30)
    car.x = at.x
    car.y = at.y
    let crashes = 0, was = car.phase, back = 0
    for (let i = 0; i < 120 * 25; i++) {
      session.tick(idle)
      if (car.phase === 'crashed' && was !== 'crashed') crashes++
      if (was === 'crashed' && car.phase !== 'crashed') back = i
      was = car.phase
    }
    assert.equal(crashes, 1, spot.name)
    assert.ok(back && !state.lost && Math.hypot(car.x - course.pose(state.sample).x, car.y - course.pose(state.sample).y) < course.halfWidth, spot.name)
    assert.notEqual(session.cat.mood, 'swipe')
  })
})

/** The cat as the game moves it, with where each joint is: metres ahead of it, to its left and up. */
function drawnCat() {
  const glb = readFileSync(new URL('../src/assets/office/office-cat.glb', import.meta.url)), { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
  const on = Object.fromEntries(nodes.flatMap(node => (node.children ?? []).map(child => [nodes[child].name, node.name])))
  const bones = Object.fromEntries(catJoints.map(name => {
    const [x, y, z] = nodes.find(node => node.name === name).translation
    return [name, name === 'hips' ? [x, -z, y] : [x, y, z]]        // only the first is in the file's own axes
  }))
  const move = catMoves(bones)
  return (cat, seconds) => {
    const pose = move(cat, seconds), chain = name => catJoints.includes(name) ? [name, ...chain(on[name])] : []
    return { pose, at: (name, from = [0, 0, 0]) => chain(name).reduce((p, joint) => turned(pose.joints[joint], p).map((v, i) => v + (pose.places[joint] ?? bones[joint])[i]), from) }
  }
}

test('the paw that catches a car is where the paw is drawn', () => {
  const draw = drawnCat(), cat = { spot: 0, mood: 'ready', since: 0, bearing: 0 }
  for (; cat.since < catWarning; cat.since += 1 / 120) draw(cat, 1 / 120)
  cat.mood = 'swipe'
  let checked = 0
  for (cat.since = 0; cat.since < .3; cat.since += 1 / 120) {
    const { at } = draw(cat, 1 / 120), paw = pawAt(cat.since)
    if (!paw) continue
    checked++
    const [x, y, z] = at('paw left', toes)
    assert.ok(Math.hypot(x - paw.ahead, y - paw.left) < .012, `${cat.since}: drawn at ${x}, ${y}; hits at ${paw.ahead}, ${paw.left}`)
    assert.ok(z < .06, 'low enough to touch a car')
  }
  assert.ok(checked > 20)
})

test('the cat never slides or jerks: a foot on the floor stays there, and nothing jumps when its mood changes', () => {
  const draw = drawnCat(), cat = { spot: 0, mood: 'play', since: 0, bearing: 0 }, before = {}
  const run = [['play', 9, 0], ['watch', 1.2, .9], ['ready', .9, .3], ['swipe', swipeSeconds, .1], ['wash', 4, 0], ['play', 3, 0], ['watch', .8, -.8], ['play', 1, 0]]
  for (const [mood, long, bearing] of run) {
    Object.assign(cat, { mood, bearing })
    for (cat.since = 0; cat.since < long; cat.since += 1 / 60) {
      const { at, pose } = draw(cat, 1 / 60)
      for (const name of catJoints) {
        const now = at(name), was = before[name]
        // The paw that swipes is quick; the rest is not.
        if (was && mood !== 'swipe') assert.ok(Math.hypot(...now.map((v, i) => v - was[i])) < .042, `${name} jumps ${Math.hypot(...now.map((v, i) => v - was[i]))} in ${mood} at ${cat.since}`)
        assert.ok(now[2] > .004, `${name} is in the floor in ${mood} at ${cat.since}`)
        before[name] = now
      }
      for (const [name, foot] of Object.entries(pose.feet)) {
        const was = before['on ' + name]
        if (was && foot.high < .0005 && was.high < .0005) assert.ok(Math.hypot(foot.x - was.x, foot.y - was.y) < .0025, `${name} slides in ${mood} at ${cat.since}`)
        before['on ' + name] = foot
      }
    }
  }
})

test('the cat never swipes at a car behind it, on the furniture or in a crash', () => {
  const [spot] = catSpots
  const near = (ahead, more) => ({ vx: 0, vy: 0, heading: 0, turn: 0, pitch: 0, roll: 0, x: spot.x + ahead * Math.cos(spot.heading), y: spot.y + ahead * Math.sin(spot.heading), z: 0, phase: 'surface', ...more })
  const swipesAt = car => {
    const { cat, step } = officeCat()
    for (let i = 0; i < 600; i++) {
      step([car], 0)
      if (cat.mood === 'swipe') return true
    }
    return false
  }
  assert.ok(swipesAt(near(300)))
  for (const car of [near(-300), near(300, { z: 230 }), near(300, { phase: 'crashed' }), near(700)]) assert.ok(!swipesAt(car))
})

test('the cat, its yarn and its tail lie clear of the road and of everything solid', () => {
  const { track, edges, shapes } = office, m = track.unitsPerMetre
  for (const spot of catSpots) {
    // The ball, its loose end, both front paws, the head, the rump and the tail, in metres ahead of it and to its right.
    for (const [ahead, right] of [[.3, -.03], [.35, -.03], [.22, -.21], [.14, -.40], [.385, -.23], [.21, .05], [.24, -.045], [.2, 0], [-.24, 0], [-.27, .12]]) {
      const x = spot.x + (ahead * Math.cos(spot.heading) - right * Math.sin(spot.heading)) * m
      const y = spot.y + (ahead * Math.sin(spot.heading) + right * Math.cos(spot.heading)) * m
      track.points.forEach((p, i) => {
        if (p[2] < 30) assert.ok(Math.hypot(p[0] - x, p[1] - y) > [edges[i]].flat()[0], `${spot.name}: on the road at ${i}`)
      })
      for (const s of shapes) {
        if (s.k !== 'box' && s.k !== 'can' || s.z0 > 110 || s.z1 < 12) continue
        const dx = x - s.x, dy = y - s.y, cos = Math.cos(s.heading), sin = Math.sin(s.heading)
        assert.ok(Math.abs(dx * cos + dy * sin) > s.halfX + 5 || Math.abs(dy * cos - dx * sin) > s.halfY + 5, `${spot.name}: inside ${s.n}`)
      }
    }
  }
})

test('the room in Blender was built from this layout', () => {
  // The same mark as layout_mark in art/office/build_office_art.py: if this fails, run that script again.
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
  const { shapes, laptop, kinds, edges } = JSON.parse(readFileSync(new URL('../src/assets/office/office-track.json', import.meta.url), 'utf8'))
  const { layout, every, light } = JSON.parse(readFileSync(new URL('../src/assets/office/office-light.json', import.meta.url), 'utf8'))
  assert.equal(layout, createHash('sha256').update(JSON.stringify(sorted([shapes, laptop, kinds, edges]))).digest('hex').slice(0, 16))
  assert.equal(light.length, Math.ceil(office.track.points.length / every))
})

test('nothing is wide enough to drive into behind the things in the drawer or beside the magazines', () => {
  const { world } = officeSession()
  // The three places cars were found stuck: beside the hanging files, behind the tape dispenser, and by the magazines.
  for (const [x0, y0, x1, y1, z] of [[-480, -700, -440, -500, 327], [-205, -700, -170, -545, 327], [1352, -160, 1380, -90, 229]]) {
    for (let x = x0; x <= x1; x += 4) for (let y = y0; y <= y1; y += 8) for (let h = 0; h < Math.PI; h += Math.PI / 12) {
      const body = { x, y, z0: z + 2, z1: z + 12, halfX: 16, halfY: 9, cos: Math.cos(h), sin: Math.sin(h) }
      assert.ok(world.solidsNear(x, y).some(s => boxOverlap(body, s)) || !((world.support(x, y, z)?.height ?? -99) > z - 5), `a car fits at ${x}, ${y}`)
    }
  }
})

test('a car can drive off the top of the ramp from the cabinet anywhere across it', () => {
  const [ax, ay, bx, by] = [-1558.7, -184.2, -1324.9, -765.2], long = Math.hypot(bx - ax, by - ay), heading = Math.atan2(by - ay, bx - ax)
  const { state, world, tick } = officeSession(), { car } = state
  for (const off of [-72, -48, -24, 0, 24, 48]) for (const turn of [-.5, 0, .3]) {
    const x = ax + (bx - ax) * 540 / long - Math.sin(heading) * off, y = ay + (by - ay) * 540 / long + Math.cos(heading) * off
    Object.assign(car, garageCar(world, x, y, heading + turn, 400), { brakeHeld: false, wreck: undefined })
    if (car.z < 360) continue
    for (let i = 0; i < 150; i++) tick({ left: false, right: false, gas: true, brake: false })
    assert.ok(Math.hypot(car.x - x, car.y - y) > 60, `held ${off} from the middle, turned ${turn}`)
  }
})

test('a pencil pushed at the laptop stops against its side, and does not hold the car', () => {
  const laptop = office.shapes.find(s => s.n === 'Laptop'), left = laptop.x - laptop.halfX
  const { state, props, world, tick } = officeSession(), { car } = state, pencil = props.find(p => p.name === 'Pencil')
  const inside = () => pencil.z0 < laptop.z1 - 1.5 && (boxOverlap(pencil, { ...laptop, cos: 1, sin: 0 })?.depth ?? 0) > .5
  const place = () => Object.assign(pencil, { x: left - 50, y: laptop.y, heading: 0, cos: 1, sin: 0, vx: 0, vy: 0, vz: 0, spin: 0 })
  // Knocked at it, it bounces.
  Object.assign(car, garageCar(world, left - 300, laptop.y, 0, 403))
  Object.assign(place(), { vx: 300 })
  for (let i = 0; i < 120; i++) {
    tick({ left: false, right: false, gas: false, brake: false })
    assert.ok(!inside())
  }
  assert.ok(pencil.x < left - 41)
  // Pushed on and on, it rides up with the car.
  place()
  Object.assign(car, garageCar(world, left - 120, laptop.y, 0, 403), { vx: 60, vy: 0 })
  for (let i = 0; i < 240; i++) {
    tick({ left: false, right: false, gas: Math.hypot(car.vx, car.vy) < 150, brake: false })
    assert.ok(!inside())
  }
  assert.ok(car.x > left + 40, 'the car is held at ' + car.x)
})

test('a car that keeps trying and gets nowhere is put back on the road; one that waits, or drives, is not', () => {
  const idle = { left: false, right: false, gas: false, brake: false }, gas = { ...idle, gas: true }
  const { state, props, tick } = officeSession(), { car } = state
  for (let i = 0; i < 120 * 12; i++) tick(idle)
  assert.equal(state.recoveries, 0)
  // Held in place, as if by things on every side.
  const { x, y, heading } = car
  let steps = 0
  for (; steps < 120 * 6 && !state.recoveries; steps++) {
    Object.assign(car, { x, y, heading, vx: 0, vy: 0 })
    tick(gas)
  }
  assert.equal(state.recoveries, 1)
  assert.ok(steps > 240 && steps < 400, steps + ' steps')
  assert.ok(props.length)
  // Round and round on the open floor is driving.
  const free = officeSession()
  free.startAt(.42)
  for (let i = 0; i < 120 * 10; i++) free.tick({ ...idle, brake: true, left: true })
  assert.equal(free.state.recoveries, 0)
})

test('a car that cuts across to a later part of the road goes straight back, and its lap still counts', () => {
  // As if over the open floor from the chair to the way up to the cabinet.
  const { state, course, skipped, tick, world } = officeSession(), { car } = state, none = { left: false, right: false, gas: false, brake: false }
  const chair = course.gates.findIndex(g => g.label === 'the chair'), from = course.gates[chair].sample - 12
  Object.assign(car, garageCar(world, course.pose(from).x, course.pose(from).y, course.pose(from).heading, 0))
  state.sample = from
  state.nextGate = chair
  tick(none)
  const later = course.pose(course.gates.find(g => g.label === 'the suitcase').sample), { x, y } = car, far = Math.hypot(later.x - x, later.y - y), steps = Math.ceil(far / 10)
  for (let i = 1; i <= steps && !skipped.count; i++) {
    Object.assign(car, { x: x + (later.x - x) * i / steps, y: y + (later.y - y) * i / steps, z: 0, vx: 0, vy: 0, phase: 'surface' })
    tick(none)
  }
  for (let i = 0; i < 40 && !skipped.count; i++) tick(none)
  assert.equal(skipped.count, 1)
  assert.equal(skipped.missed, 'the chair')
  assert.equal(state.nextGate, chair)
  assert.ok(Math.hypot(car.x - x, car.y - y) < 300, 'put back near where it left, with room to pull away')
})

test('the open floor by the cat is shut off from the way up to the cabinet', () => {
  const { world } = officeSession(), step = 6, seen = new Set(), next = [[0, 0]], x0 = -560, y0 = 250
  while (next.length) {
    const [i, j] = next.pop(), x = x0 + i * step, y = y0 + j * step, key = i + ',' + j
    if (seen.has(key) || Math.hypot(x - x0, y - y0) > 700) continue
    const ground = world.support(x, y, 0)?.height
    if (ground === undefined || Math.abs(ground) > 5 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    if (world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 10, halfY: 10, cos: 1, sin: 0 }, s))) continue
    seen.add(key)
    assert.ok(!(x > -400 && x < -260 && y < 40), `through to ${x}, ${y}`)
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 500)
})

test('the cat catches a car however close it is, and nobody drives through it', () => {
  for (const [ahead, left] of [[.10, .16], [.30, .05], [.40, 0], [.50, 0], [0, -.16], [-.12, .15]]) {
    const spot = catSpots[0], { step } = officeCat(0), cos = Math.cos(spot.heading), sin = Math.sin(spot.heading), m = 545
    const car = garageCar(officeSession().world, spot.x + (ahead * cos + left * sin) * m, spot.y + (ahead * sin - left * cos) * m, spot.heading + Math.PI / 2, 0)
    for (let i = 0; i < 120 * 6 && car.phase !== 'crashed'; i++) step([car], 0)
    assert.equal(car.phase, 'crashed', `missed ${ahead} m ahead and ${left} m to its left`)
  }
})

test('the charging pad grabs a car, fills its boost, lets it go with a shock, and leaves room to go round', () => {
  const { charger } = office.hazards, session = officeSession(), { car } = session.state, gas = { ...idle, gas: true }
  const approach = off => Object.assign(car, garageCar(session.world, charger.x + off, charger.y - 150, Math.PI / 2, charger.z), { vx: 0, vy: 300, charge: .1, phase: 'surface' })
  approach(0)
  let held = 0, hopped = false
  for (let i = 0; i < 300; i++) {
    session.tick(gas)
    if (session.hazards.clock.held) held++
    if (session.hazards.clock.zapped < .05) hopped ||= car.phase === 'jump'
  }
  assert.ok(Math.abs(held / 120 - chargeSeconds) < .05, held + ' steps')
  assert.ok(hopped)
  assert.ok(car.charge > .99)
  assert.ok(car.y > charger.y + 80, 'it drives on')
  // Past the end of its reach the road is still wide enough for a car.
  approach(charger.reach + 14)
  for (let i = 0; i < 120; i++) {
    session.tick(gas)
    assert.equal(session.hazards.clock.held, 0)
  }
  assert.ok(office.edges[session.course.locate(charger.x, charger.y, charger.z).sample | 0] > charger.reach + 24)
})

test('the printer prints one page at a time, and only the page that is moving carries a car', () => {
  assert.equal(new Set(Array.from({ length: 96 }, (_, i) => pageAt(i * officeCycle / 96).page)).size, 12)
  assert.ok(pageAt(.4).out > .4 && pageAt(.4).out < .6)
  assert.equal(pageAt(1.2).out, 1)
  const { paper } = office.hazards, moved = time => {
    const session = officeSession(), { car } = session.state
    Object.assign(car, garageCar(session.world, paper.x, paper.y - paper.length * .7, -Math.PI / 2, paper.z))
    session.hazards.clock.time = time
    const from = car.y
    for (let i = 0; i < 24; i++) session.tick(idle)
    return car.y - from
  }
  assert.ok(moved(.45) > 20)
  assert.ok(Math.abs(moved(1.0)) < 1)
})
