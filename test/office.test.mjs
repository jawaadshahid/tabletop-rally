import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { courses } from '../src/courses.ts'
import { chairAt, cradleAt, fanAt, officeCycle, officeHazards, shredderAt, tapeAt } from '../src/office/hazards.ts'
import { laptopPage } from '../src/office/laptop.ts'
import { catMoves } from '../src/office/cat-moves.ts'
import { catSpots, catWarning, officeCat, pawAt, swipeSeconds } from '../src/office/cat.ts'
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

test('the home office is a preview: it is not one of the courses', () => {
  assert.ok(!('office' in courses))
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
        const near = track.colliders.some(c => {
          if (c.z1 < z + 8 || c.z0 > z + 10) return false
          const cos = Math.cos(c.heading), sin = Math.sin(c.heading), dx = px - c.x, dy = py - c.y
          return Math.hypot(Math.max(0, Math.abs(dx * cos + dy * sin) - c.halfX), Math.max(0, Math.abs(dy * cos - dx * sin) - c.halfY)) < 70
        })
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

test('the road bends as often as Desk Drop does, and never runs straight for long', () => {
  const { points } = office.track, n = points.length
  const heading = i => { const a = points[i % n], b = points[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  let turning = 0, straight = 0, longest = 0
  for (let i = 0; i < n; i++) {
    const turn = Math.abs(Math.atan2(Math.sin(heading(i + 1) - heading(i)), Math.cos(heading(i + 1) - heading(i))))
    turning += turn
    straight = turn > .1 ? 0 : straight + 1
    longest = Math.max(longest, straight)
  }
  assert.ok(turning * 180 / Math.PI / (n * 21.8 / 1000) > 180)
  assert.ok(longest * 21.8 < 1200, longest * 21.8 + ' units')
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
  assert.deepEqual(fanAt({ time: 0, turbo: 0, pressed: false }), fanAt({ time: officeCycle, turbo: 0, pressed: false }))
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
  // The same car, flat out along the second straight, with the tape down and with it wound in.
  const [x, y] = tape.path[20], [nx, ny] = tape.path[21], heading = Math.atan2(ny - y, nx - x)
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

test("the laptop lies across the start line, low enough to drive over, and its screen follows the lap", () => {
  const { laptop, track } = office, { course, world } = officeSession(), line = course.pose(course.finishSample)
  assert.ok(line.x > laptop.x0 && line.x < laptop.x1 && line.y > laptop.y && line.y < laptop.y1)
  assert.ok(laptop.z - track.start.z < 6)
  assert.ok(Math.abs(world.support(line.x, line.y, line.z).height - laptop.z) < .1)
  const page = more => laptopPage({ laps: 0, time: 0, last: undefined, best: undefined, missed: undefined, ...more })
  assert.equal(page({}).big, 'START')
  assert.equal(page({ time: .5 }).big, 'GO!')
  assert.equal(page({ time: 20.25 }).big, '0:20.2')
  assert.deepEqual([page({ laps: 2, time: 1, last: 58, best: 58 }).big, page({ laps: 2, time: 1, last: 58, best: 58 }).below], ['0:58.0', 'NEW BEST!'])
  assert.equal(page({ laps: 2, time: 9, last: 58, best: 58 }).top, 'LAP 3')
  assert.equal(page({ laps: 1, time: 1, last: 58, best: 58, missed: 'the coffee' }).top, 'NO LAP')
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

test('the paw that catches a car is where the paw is drawn', () => {
  const glb = readFileSync(new URL('../src/assets/office/office-cat.glb', import.meta.url)), { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
  const rad = Math.PI / 180
  const spin = ([x, y, z], [left, up, roll]) => {
    const r = roll * rad, u = up * rad, l = left * rad;
    [y, z] = [y * Math.cos(r) - z * Math.sin(r), y * Math.sin(r) + z * Math.cos(r)];
    [x, z] = [x * Math.cos(u) - z * Math.sin(u), x * Math.sin(u) + z * Math.cos(u)]
    return [x * Math.cos(l) - y * Math.sin(l), x * Math.sin(l) + y * Math.cos(l), z]
  }
  const move = catMoves(), cat = { spot: 0, mood: 'ready', since: 0, bearing: 0 }
  for (; cat.since < catWarning; cat.since += 1 / 120) move(cat, 1 / 120)
  cat.mood = 'swipe'
  let checked = 0
  for (cat.since = 0; cat.since < .3; cat.since += 1 / 120) {
    const { joints, body, lift } = move(cat, 1 / 120), paw = pawAt(cat.since)
    let at = [.072, -.014, .014]
    for (const name of ['paw left', 'fore left', 'arm left', 'chest', 'hips']) {
      const [x, y, z] = nodes.find(n => n.name === name).translation, by = name === 'hips' ? [x, -z, y] : [x, y, z]      // only the first is in the file's own axes
      at = spin(at, joints[name]).map((v, i) => v + by[i])
    }
    if (!paw) continue
    checked++
    assert.ok(Math.hypot(at[0] + body[0] - paw.ahead, at[1] + body[1] - paw.left) < .012, `${cat.since}: drawn at ${at[0] + body[0]}, ${at[1]}; hits at ${paw.ahead}, ${paw.left}`)
    assert.ok(at[2] + lift < .06, 'low enough to touch a car')
  }
  assert.ok(checked > 20)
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
    for (const [ahead, right] of [[.3, -.03], [.35, -.03], [.385, -.23], [.21, .05], [.24, -.045], [.2, 0], [-.24, 0], [-.27, .12]]) {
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
