// The Beach: that it can be driven, that its hazards do what they look like doing, and that what is drawn was made from the layout.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { startRace, stepRoom } from '../server/rooms.ts'
import { beachRace } from '../server/beach-race.ts'
import { beach, beachSession, inCastle } from '../src/beach/beach-course.ts'
import { beachDriver } from '../src/beach/beach-drivers.ts'
import { beachBetween, packBeach } from '../src/beach/beach-motion.ts'
import { beachSounds } from '../src/beach/beach-sounds.ts'
import { presses, pressedAfter, pressing } from '../src/beach/beach-press.ts'
import { rooted, rootsReach } from '../src/beach/beach-roots.ts'
import * as h from '../src/beach/hazards.ts'
import { powerUpKinds } from '../src/power-ups.ts'
import { carHalfLength, carHalfWidth, carOverlap } from '../src/car-bounds.ts'
import { garageCar, garageWorld } from '../src/garage/garage-physics.ts'
import { courses } from '../src/courses.ts'
import { heldInRoom, idleControls } from '../src/room-protocol.ts'

const { hazards: spec, track, edges } = beach, metre = 545, n = track.points.length
const idle = { left: false, right: false, gas: false, brake: false }
const turned = a => Math.atan2(Math.sin(a), Math.cos(a)), limit = v => Math.max(-1, Math.min(1, v))

/** Drives laps along the middle, slower into bends; `off` keeps it to one side. */
function drive({ calm = false, laps = 1, seconds = 120, off = 0, clock = 0 } = {}) {
  let r = 77
  const session = beachSession(calm, () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296), { state, course } = session, { car } = state
  session.hazards.clock.time = clock
  let time = 0, crashes = 0, was = car.phase
  for (; state.laps < laps && time < seconds; time += 1 / 120) {
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const side = limit(off / Math.max(1, edges[Math.floor(at) % n] - 20)) * (edges[Math.floor(at) % n] - 20)
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading)), top = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435
    session.tick({ ...idle, steering: limit(turn * 2.6), gas: speed < top, brake: speed > top + 60 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes++
    was = car.phase
  }
  return { state, time, crashes }
}

test('the Beach is one of the game’s tracks', () => {
  assert.equal(courses.beach.name, 'Beach')
  assert.equal(courses.beach.points.length, n)
})

test('a careful driver gets round without its hazards, and with them, whenever the sea is met', () => {
  for (const run of [{ calm: true }, { clock: 0 }, { clock: 5 }, { clock: 13 }, { off: 40, clock: 9 }]) {
    const { state, time, crashes } = drive(run)
    assert.equal(state.laps, 1, JSON.stringify(run))
    assert.ok(time < 75, `${time.toFixed(1)} s`)
    assert.ok(crashes <= 1, `${crashes} crashes`)
  }
})

test('a car may go round the keep either way, alone and in a room, and the lap counts', () => {
  const { castle } = beach.plan, at = (x, y) => [castle.x + x * metre, castle.y + y * metre]
  const ways = { above: [[-.28, -.15], [-.2, -.28], [.2, -.28], [.28, -.1]], below: [[-.3, .15], [-.18, .33], [0, .38], [.18, .33], [.3, .15]], tight: [[-.25, .17], [-.1, .27], [.1, .27], [.26, .15]],
    'wide below': [[-.35, .2], [-.2, .38], [0, .44], [.2, .38], [.35, .2]], 'right round': [[-.3, .15], [-.18, .33], [0, .38], [.18, .33], [.3, .05], [.2, -.28], [-.2, -.28], [-.3, -.05], [-.3, .15], [-.18, .33], [0, .38], [.18, .33], [.3, .15]] }
  for (const [name, way] of Object.entries(ways)) for (const room of [false, true]) {
    const session = beachSession(true), race = room && beachRace(1), driver = race && race.join(0), { course } = session, car = driver ? driver.car : session.state.car
    let left, told = '', lost = false, time = 0
    const laps = () => driver ? driver.laps : session.state.laps
    for (; laps() < 1 && time < 90; time += 1 / 120) {
      const speed = Math.hypot(car.vx, car.vy), sample = driver ? driver.sample : session.state.sample
      if (!left && inCastle(car) && car.x > castle.x - .48 * metre) left = [...way, [.5, 0], [.7, 0]].map(p => at(...p))
      while (left?.length && Math.hypot(left[0][0] - car.x, left[0][1] - car.y) < 60) left.shift()
      const p = left?.length ? { x: left[0][0], y: left[0][1] } : course.pose(sample + (70 + speed * .16) / 21.8)
      const sharp = Math.abs(turned(course.pose(sample + (120 + speed * .45) / 21.8).heading - car.heading)), top = left?.length ? 250 : sharp > 1.5 ? 230 : sharp > 1 ? 300 : 380
      const controls = { ...idle, steering: limit(turned(Math.atan2(p.y - car.y, p.x - car.x) - car.heading) * 2.6), gas: speed < top, brake: speed > top + 60 }
      if (driver) { driver.tick(controls); driver.route.step(); told ||= driver.route.told.missed ?? '' }
      else { session.tick(controls); told ||= session.skipped.missed ?? ''; if (left?.length && session.state.lost) lost = true }
    }
    const what = name + (room ? ' in a room' : '')
    assert.equal(told, '', what)
    assert.equal(lost, false, what + ': off the course')
    assert.equal(laps(), 1, what)
  }
})

test('a car can climb the bank before the drawbridge from either side as well as from its foot', () => {
  const { castle } = beach.plan
  for (const side of [-1, 1]) for (const px of [2.52, 2.58, 2.64]) for (const speed of [0, 250, 420, 620]) for (const lean of [0, .5]) {
    const session = beachSession(true), { car } = session.state, x = (px - 4.8) * metre
    Object.assign(car, garageCar(session.world, x - lean * 150, castle.y + side * 235, -side * (Math.PI / 2 - lean), 0))
    Object.assign(car, { vx: Math.cos(car.heading) * speed, vy: Math.sin(car.heading) * speed })
    let highest = 0
    for (let k = 0; k < 300 && Math.abs(car.y - castle.y) > 30; k++) { session.tick({ ...idle, gas: Math.hypot(car.vx, car.vy) < Math.max(speed, 200) }); highest = Math.max(highest, car.z) }
    const what = `from ${side < 0 ? 'above' : 'below'} at ${px}, ${speed} units/s, turned ${lean}`
    assert.ok(Math.abs(car.y - castle.y) <= 30, what + ` stops at ${((car.y - castle.y) / metre).toFixed(2)}`)
    assert.notEqual(car.phase, 'crashed', what)
    assert.ok(highest > 10, what + ': goes over the bank, not under it')
  }
})

test('boards rattle a car a little, and never throw it off its line', () => {
  const run = rattles => {
    const session = beachSession(true), { car } = session.state, hazards = h.beachHazards(spec, session.world)
    Object.assign(car, garageCar(session.world, (8.2 - 4.8) * metre, track.start.y, Math.PI, track.start.z))
    Object.assign(car, { vx: -400, vy: 0 })
    let ticks = 0, most = 0
    for (; car.x > (5.8 - 4.8) * metre && ticks < 1200; ticks++) { session.tick({ ...idle, gas: true }); if (rattles) { hazards.clock.time = 0; hazards.step([car]) } most = Math.max(most, Math.abs(car.heading - Math.PI)) }
    return { car, ticks, most }
  }
  const plain = run(false), rattled = run(true)
  assert.ok(rattled.most > .005 && rattled.most < .12, `turned ${rattled.most.toFixed(3)}`)
  assert.ok(Math.abs(rattled.car.y - track.start.y) < 40, `${(rattled.car.y - track.start.y).toFixed(0)} units off its line`)
  assert.ok(rattled.ticks > plain.ticks && rattled.ticks < plain.ticks * 1.12, `${plain.ticks} steps, then ${rattled.ticks}`)
})

test('each board clacks once under the driver’s own car, and nothing else does', () => {
  const heard = [], sounds = beachSounds(spec, () => {}, { hold() {}, knock: (() => { const on = new Set(); return (id, now, _view, _at, material) => {
    if (!now) on.delete(id)
    else if (!on.has(id)) { on.add(id); if (id.startsWith('board')) heard.push(material) }
  } })() }), clock = h.newClock(), boards = spec.boards[0]
  const drive = (from, to, speed, z = track.start.z) => { heard.length = 0; for (let x = from; from > to ? x > to : x < to; x += Math.sign(to - from) * speed / 60) sounds(clock, { x, y: track.start.y }, { x, y: track.start.y, z }) }
  drive(boards.x + boards.halfX + 60, boards.x - boards.halfX - 60, 400)
  assert.ok(Math.abs(heard.length - 41) <= 1, `${heard.length} clacks`)
  assert.ok(heard.every(material => material === 'wood'))
  drive(boards.x, boards.x - 200, 400, track.start.z + 60)
  assert.equal(heard.length, 0, 'in the air')
  for (let k = 0; k < 60; k++) sounds(clock, track.start, { x: boards.x, y: track.start.y, z: track.start.z })
  assert.equal(heard.length, 0, 'standing still')
})

test('seaweed is pressed down by a car on it, and has sprung back a while after', () => {
  const { step, where } = pressing(x => x < 1), dt = 1 / 60
  assert.equal(step([{ x: 2, y: 0, z: 0 }], dt), 0)
  let n = 0
  for (let k = 0; k < 40; k++) n = step([{ x: -1 + k * .012, y: 0, z: 0 }, undefined], dt)
  assert.ok(n > 4 && n <= presses)
  assert.equal(where[3], 1)
  assert.ok(where[7] > .7 && where[7] < 1.05, 'just behind the car it is still down')
  for (let k = 0; k < 80; k++) n = step([undefined, undefined], dt)
  assert.equal(n, 0)
})

test('seaweed swings back past how it lay, less each time, and comes to rest', () => {
  const after = Array.from({ length: 121 }, (_, k) => pressedAfter(k / 100)), low = Math.min(...after), again = Math.max(...after.slice(after.indexOf(low)))
  assert.equal(after[0], 1)
  assert.ok(low < -.15 && low > -.5, `${low}`)
  assert.ok(again > .01 && again < -low, `${again}`)
  assert.ok(Math.abs(after.at(-1)) < 1e-9)
  for (let k = 1; k < after.length; k++) assert.ok(Math.abs(after[k] - after[k - 1]) < .13, `no jump at ${k / 100} s`)
})

test('a car that stops in the seaweed leaves it lying the way it went', () => {
  const { step, ways } = pressing(() => true)
  for (let k = 0; k < 20; k++) step([{ x: k * .012, y: 0, z: 0 }], 1 / 60)
  for (let k = 0; k < 30; k++) { step([{ x: 19 * .012, y: 0, z: 0 }], 1 / 60); assert.ok(ways[0] > .99) }
})

test('a frond that forks is one plant, and bends about the foot of its first strap', () => {
  // As beach_plants.py lays them: a strap three corners wide and four long, a bladder on it, and two more straps from the middle of its end.
  const corners = [], triangles = [], strap = (x, z, dx, dz) => {
    const n = corners.length / 3, long = Math.hypot(dx, dz)
    for (let k = 0; k < 4; k++) for (const s of [-1, 0, 1]) corners.push(x + dx * k / 3 - dz / long * s * .005, .004, z + dz * k / 3 + dx / long * s * .005)
    for (let k = 0; k < 3; k++) for (const a of [3 * k, 3 * k + 1]) triangles.push(n + a, n + a + 3, n + a + 4, n + a, n + a + 4, n + a + 1)
  }
  strap(1, 2, .03, 0)
  const dome = corners.length / 3
  corners.push(1.02, .007, 2)
  for (let k = 0; k < 6; k++) { corners.push(1.02 + .002 * Math.cos(k * Math.PI / 3), .005, 2 + .002 * Math.sin(k * Math.PI / 3)); triangles.push(dome, dome + 1 + k, dome + 1 + (k + 1) % 6) }
  strap(1.03, 2, .02, .01)
  strap(1.03, 2, .02, -.01)
  strap(1.2, 2, .03, 0)
  const [feet] = rooted([{ corners: new Float32Array(corners), triangles }]), footOf = i => corners[i * 3] + feet[i * 4] / 32767 * rootsReach
  for (let i = 0; i < corners.length / 3 - 12; i++) assert.ok(Math.abs(footOf(i) - 1) < .001, `corner ${i}: ${footOf(i)}`)
  for (let i = corners.length / 3 - 12; i < corners.length / 3; i++) assert.ok(Math.abs(footOf(i) - 1.2) < .001, 'another frond has its own')
})

test('every hazard comes round again as the clock does, and none of them jumps', () => {
  assert.equal(h.beachCycle % h.waveEvery + h.beachCycle % h.squirtEvery + h.beachCycle % h.gullEvery + h.beachCycle % h.gustEvery + h.beachCycle % h.crabEvery, 0)
  const step = 1 / 120
  for (let t = 0; t < h.beachCycle; t += step) {
    assert.ok(Math.abs(h.waveAt(t + step).up - h.waveAt(t).up) < .03, `the sea at ${t}`)
    const a = h.crabAt(spec.crab, t), b = h.crabAt(spec.crab, t + step)
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1 && Math.abs(Math.sin((a.heading - b.heading) / 2)) < .01 && Math.abs(a.claws - b.claws) < .05, `the crab at ${t}`)
    assert.ok(Math.abs(h.ballPart(t + step) - h.ballPart(t)) < .03, `the ball at ${t}`)
  }
})

test('the sea reaches the road by the water’s edge, and leaves part of it dry between waves', () => {
  const y = track.points.find(([x]) => Math.abs(x - 600) < 20)[1] // on the straight along the shore
  const straight = track.points.filter(([x, py]) => x > 100 && x < 1000 && py > 900)
  assert.ok(straight.length > 30 && y)
  const wet = straight.filter(([x, py]) => { for (let t = 0; t < h.beachCycle; t += .1) if (h.waterAt(spec, t, x, py) > 0) return true }).length
  assert.equal(wet, straight.length, 'every wave would miss it')
  for (const [x, py] of straight) assert.ok(h.waterAt(spec, 7.5, x, py) <= 0, 'there is time to get by')
})

test('the sea carries a car on the sand, and leaves one alone on the slab above it', () => {
  const moved = (px, py) => {
    const session = beachSession(false, () => .5), { car } = session.state, x = (px - 4.8) * metre, y = (py - 3.6) * metre
    // The biggest wave of the three, with the jellyfish at the far end of the beach.
    Object.assign(session.hazards.clock, { time: 16, jelly: spec.jelly.spots.length - 1 })
    Object.assign(car, garageCar(session.world, x, y, 0, 60))
    const { z } = car
    let far = 0
    for (let k = 0; k < 120 * 7; k++) { session.tick(idle); far = Math.max(far, Math.hypot(car.x - x, car.y - y)) }
    return { z, far }
  }
  assert.ok(moved(6.5, 5.3).far > 60, 'on the sand')
  for (const px of [6.95, 7, 7.05, 7.2]) for (const py of [5.2, 5.3, 5.4]) {
    const { z, far } = moved(px, py)
    assert.ok(z > 7, `on the slab at ${px}, ${py}`)
    assert.ok(far < 1, `moved ${far.toFixed(0)} units at ${px}, ${py}`)
  }
})

test('each hazard warns before it does anything', () => {
  for (let t = 0; t < h.beachCycle; t += 1 / 60) {
    if (h.gullAt(t).down > 0 && h.gullAt(t).since < h.gullHolds) assert.ok(h.gullAt(t - .3).aim > .3)
    if (h.jellyAt(spec, t, 0).grabs) assert.ok(h.jellyAt(spec, Math.floor(t / 8) * 8 + h.jellyFrom - .25, 0).up > .4 && h.jellyAt(spec, t, 0).out > .9)
    if (h.squirtAt(t).jet > 0) assert.ok(h.squirtAt(t - .7).warn > .5)
    if (h.gustAt(t).blows > .5) assert.ok(h.gustAt(t - .6).warn > .3)
  }
})

const passing = (x, y, vx, vy = 0) => ({ x, y, z: 5, vx, vy, phase: 'surface' })

test('the gull goes for where a car on the towel will be, and leaves everyone else alone', () => {
  const { spots } = spec.gull, wait = h.gullAims + h.gullWarns + .1
  for (const [i, spot] of spots.entries()) for (const way of [-250, 0]) {
    const car = passing(spot.x - way * wait, spot.y, way)
    if (car.x > Math.max(...spots.map(s => s.x)) + 700) continue
    assert.equal(h.nextPeck(spec, (i + 1) % spots.length, () => .5, [car]), i)
  }
  const nobody = h.nextPeck(spec, 3, () => .2)
  assert.equal(h.nextPeck(spec, 3, () => .2, [passing(track.points[600][0], track.points[600][1], 0)]), nobody)
  assert.equal(h.nextPeck(spec, 3, () => .2, [{ ...passing(spots[5].x, spots[5].y, 0), phase: 'crashed' }]), nobody)
})

/** A car beside the jellyfish as it takes hold. `boost` is how long after that its driver boosts. */
function grabbed({ boost = Infinity, charge = 1, up = 0, seconds = 5 } = {}) {
  const session = beachSession(false, () => .5), { car } = session.state, { clock } = session.hazards, it = spec.jelly.spots[3]
  Object.assign(clock, { time: h.jellyFrom - .1, jelly: 3 })
  Object.assign(car, garageCar(session.world, it.x - 60, it.y - up, 0, 0), { vx: 150, charge })
  let at, freed, pace, furthest = 0, lost = false
  for (let k = 0; k < 120 * seconds; k++) {
    session.tick({ ...idle, gas: true, boost: at !== undefined && k - at > boost * 120 })
    if (car.caught) { at ??= k; assert.equal(clock.held, 1) }
    else if (at !== undefined && freed === undefined) { freed = (k - at) / 120; pace = Math.hypot(car.vx, car.vy); assert.equal(clock.held, 0) }
    if (freed !== undefined && (k - at) / 120 > freed + .5) break
    furthest = Math.max(furthest, car.y)
    lost ||= car.phase === 'crashed'
  }
  return { at, freed, pace, furthest, lost }
}

test('the jellyfish takes whoever it catches out to sea, and boost tears them free', () => {
  const taken = grabbed()
  assert.ok(taken.at !== undefined && taken.lost, 'without boost the sea has them')
  assert.ok(taken.furthest > spec.sea.low)
  assert.ok(taken.freed > 2.5, `${taken.freed} s to do something about it`)
  for (const charge of [1, .15]) for (const boost of [.2, 1, 2]) {
    const free = grabbed({ boost, charge })
    assert.ok(free.freed < boost + .5, `boosting after ${boost} s: free after ${free.freed}`)
    assert.ok(!free.lost && free.pace > 300)
  }
  assert.ok(grabbed({ boost: .2, charge: .03 }).lost, 'too little boost left')
})

test('there is room to pass the jellyfish along the top of the road, wherever the wave leaves it', () => {
  for (const it of spec.jelly.spots) {
    const i = track.points.reduce((best, p, i) => Math.hypot(p[0] - it.x, p[1] - it.y) < Math.hypot(track.points[best][0] - it.x, track.points[best][1] - it.y) ? i : best, 0)
    assert.ok(it.y > track.points[i][1], 'it lies on the side the sea is on')
    assert.ok(it.y - spec.jelly.reach - 24 > track.points[i][1] - edges[i], 'a car fits by on the road')
  }
  assert.equal(grabbed({ up: 158 }).at, undefined)
})

test('the jellyfish comes for whoever drives along the water’s edge', () => {
  const pick = car => h.nextJelly(spec, 0, () => .5, [car]), { spots } = spec.jelly
  assert.ok(Math.abs(spots[pick(passing(100, 927, 300))].x - 487) < 85)
  assert.ok(Math.abs(spots[pick(passing(600, 927, 0))].x - 600) < 85)
  assert.equal(pick(passing(600, 0, 300)), h.nextJelly(spec, 0, () => .5), 'nobody there')
})

test('in a room everyone is told whom the jellyfish has hold of, until they boost or stop racing', () => {
  const race = beachRace(3), drivers = [0, 1, 2].map(slot => race.join(slot)), it = spec.jelly.spots[0]
  const go = (slots, boost) => race.step(slots.map(slot => ({ slot, controls: { ...idle, gas: true, boost: boost === slot } })), true, true)
  const held = () => [0, 1, 2].filter(slot => heldInRoom({ beach: race.garageState().beach }, slot))
  let caught = 0
  for (let k = 0; k < 120 * 24 && !caught; k++) {
    // Two of them wait wherever the wave has left it.
    const [, , , , , , , , , now] = race.garageState().beach, spot = spec.jelly.spots[now] ?? it
    if (race.garageState().beach[0] % 8 < 1.8) for (const slot of [1, 2]) Object.assign(drivers[slot].car, { x: spot.x + (slot === 1 ? -70 : 70), y: spot.y, z: 0, vx: 0, vy: 0, heading: 0, phase: 'surface' })
    go([0, 1, 2])
    caught = held().length
  }
  for (let k = 0; k < 12; k++) go([0, 1, 2])
  assert.deepEqual(held(), [1, 2])
  for (let k = 0; k < 60; k++) go([0, 1, 2], 1)
  assert.deepEqual(held(), [2])
  go([0, 1])
  assert.deepEqual(held(), [], 'a car out of the race is let go')
})

/** Four cars in a room, all in the jellyfish's hold with no boost left. The second has first been to fetch a power-up, if one is named. */
function fourHeld(kind) {
  const race = beachRace(3), drivers = [0, 1, 2, 3].map(slot => race.join(slot)), spot = spec.jelly.spots[0]
  const go = (controls = {}) => race.step([0, 1, 2, 3].map(slot => ({ slot, controls: { ...idle, ...controls[slot] } })), true, true)
  const held = () => { const { beach } = race.garageState(); return [0, 1, 2, 3].filter(slot => heldInRoom({ beach }, slot)) }
  race.usePowerUps()
  if (kind) {
    const { spots, holds } = race.garageState().pick, at = race.course.pose(spots[holds.indexOf(powerUpKinds.indexOf(kind))])
    Object.assign(drivers[1].car, { x: at.x, y: at.y, z: at.z, heading: at.heading, vx: 0, vy: 0 })
    go()
    assert.deepEqual(race.carries(1), [kind])
  }
  while (race.garageState().beach[0] < h.jellyFrom - .05) {
    for (const [slot, { car }] of drivers.entries()) Object.assign(car, { x: spot.x + [-100, 100, -60, 60][slot], y: spot.y + [-20, -20, -70, -70][slot], z: 0, vx: 0, vy: 0, heading: 0, phase: 'surface', charge: 0 })
    go()
  }
  for (let k = 0; k < 24; k++) go()
  return { drivers, go, held }
}

test('the jellyfish holds four cars at once', () => {
  assert.deepEqual(fourHeld().held(), [0, 1, 2, 3])
})

for (const kind of ['slick', 'horn', 'jets']) test(`using the ${kind} shakes the jellyfish off with no boost left, and only for whoever used it`, () => {
  const { drivers, go, held } = fourHeld(kind)
  assert.deepEqual(held(), [0, 1, 2, 3])
  for (let k = 0; k < 6; k++) go({ 1: { use: true } })
  assert.deepEqual(held(), [0, 2, 3])
  for (let k = 0; k < 60; k++) go()
  assert.deepEqual(held(), [0, 2, 3], 'nor does it take them again at once')
  assert.notEqual(drivers[1].car.phase, 'crashed')
})

test('the jellyfish crawls after a car that is nearly out of reach, and leaves the top of the road alone', () => {
  const session = beachSession(false, () => .5), { car } = session.state, { clock } = session.hazards, it = spec.jelly.spots[3]
  Object.assign(clock, { time: 1, jelly: 3 })
  for (let k = 0; k < 120 * 2 && !car.caught; k++) {
    Object.assign(car, garageCar(session.world, it.x + 330, it.y, 0, 0), { vx: 0, vy: 0 })
    session.tick(idle)
  }
  assert.ok(car.caught)
  assert.ok(clock.creep > 100 && clock.creep <= 220, `${clock.creep}`)
})

const across = (x, y) => {
  let best = Infinity, at = 0
  for (const [i, p] of track.points.entries()) { const far = Math.hypot(p[0] - x, p[1] - y); if (far < best) { best = far; at = i } }
  return best - edges[at]
}

test('the crab and the beach ball are on the road for a good part of the time, and there is room to pass the crab wherever it is', () => {
  let crab = 0, ball = 0, all = 0
  for (let t = 0; t < h.beachCycle; t += .05, all++) {
    const c = h.crabAt(spec.crab, t), b = h.ballAt(spec, { ...h.newClock(), time: t }), inside = -across(c.x, c.y)
    if (inside > 0) crab++
    if (across(b.x, b.y) < spec.ball.radius) ball++
    // The road is as wide on one side of the crab as on the other in the middle, and wider on one side than that anywhere else.
    const wide = edges[track.points.reduce((best, p, i) => Math.hypot(p[0] - c.x, p[1] - c.y) < Math.hypot(track.points[best][0] - c.x, track.points[best][1] - c.y) ? i : best, 0)]
    assert.ok(2 * wide - inside - spec.crab.radius > 2 * carHalfWidth + 14, `a car fits beside it at ${t}`)
  }
  assert.ok(crab / all > .3, `the crab: ${(crab / all).toFixed(2)}`)
  assert.ok(ball / all > .4, `the ball: ${(ball / all).toFixed(2)}`)
})

test('the crab walks to and fro for ever at a pace that can be read, resting only beside the road with its claws up', () => {
  const at = t => h.crabAt(spec.crab, t % h.beachCycle), dt = 1 / 120, parts = []
  for (let t = 0; t < h.beachCycle; t += dt) {
    const c = at(t), next = at(t + dt), speed = Math.hypot(next.x - c.x, next.y - c.y) / dt
    parts.push(c.part)
    assert.ok(speed < 85, `${speed.toFixed(0)} units/s at ${t}`)
    if (!c.crossing) assert.ok((c.part === 0 || c.part === 1) && across(c.x, c.y) > 0 && c.claws >= .6, `at rest at ${t}`)
    const later = at(t + 2 * h.crabEvery)
    assert.ok(Math.hypot(later.x - c.x, later.y - c.y) < .01, 'the same each time round')
  }
  assert.equal(Math.min(...parts), 0)
  assert.equal(Math.max(...parts), 1)
})

test('what the crab bumps is where it is drawn, at every moment', () => {
  for (let t = .05; t < 2 * h.crabEvery; t += .25) {
    const c = h.crabAt(spec.crab, t), touched = far => {
      const session = beachSession(false, () => .5), { car } = session.state
      session.hazards.clock.time = t
      Object.assign(car, garageCar(session.world, c.x - far, c.y, 0, c.z), { vx: 0, vy: 0 })
      const x = car.x
      session.hazards.step([car])
      return Math.abs(car.x - x) > .5
    }
    assert.ok(touched(carHalfLength + spec.crab.radius - 4), `it is solid at ${t}`)
    assert.ok(!touched(carHalfLength + spec.crab.radius + 4), `and no bigger than it looks at ${t}`)
  }
})

test('what a room sends is what everyone sees, and is small', () => {
  const clock = { ...h.newClock(), time: 5.25, ball: { x: 12, y: -4, vx: 30, vy: 2 }, squirts: [3, 7], gull: [2, 5], jelly: 4, held: 5, creep: -31 }
  const packed = packBeach(clock), back = beachBetween(JSON.parse(JSON.stringify(packed)))
  assert.ok(Math.abs(back.time - clock.time) < .01 && Math.abs(back.ball.x - 12) < .1)
  assert.deepEqual([back.squirts[0], back.gull[0], back.jelly, back.held, back.creep], [3, 2, 4, 5, -31])
  assert.ok(JSON.stringify(packed).length < 160)
  const later = beachBetween(packBeach({ ...clock, time: 23.99 }), packBeach({ ...clock, time: .03 }), .5)
  assert.ok(later.time > 23.9 || later.time < .1, 'over the end of the cycle, not back through it')
})

test('four cars line up clear of each other and of every hazard', () => {
  const race = beachRace(7), cars = [0, 1, 2, 3].map(slot => race.join(slot).car)
  for (const [i, car] of cars.entries()) {
    assert.ok(h.hazardFree(spec, car))
    assert.ok(cars.every((other, k) => k === i || !carOverlap(car, other)))
  }
})

for (const mode of ['laps', 'elimination']) test(`four drivers finish ${mode === 'laps' ? 'a Lap Race' : 'Elimination'}`, () => {
  let r = 7919
  const real = Math.random
  Math.random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  try {
    const room = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
      setup: { mode, track: 'beach', revision: 0, ready: [] },
      players: new Map([0, 1, 2, 3].map(slot => [slot, { slot, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }])) }
    const minds = [0, 1, 2, 3].map(slot => beachDriver(10 + slot))
    let tick = 0
    startRace(room, tick, mode)
    while (room.phase !== 'finished' && tick < 120 * 600) {
      tick++
      for (const [slot, player] of room.players) {
        const driver = room.desk.driver(slot)
        if (!driver) continue
        player.inputExpires = tick + 9
        player.controls = minds[slot](driver.car, driver.sample, room.phase === 'racing')
      }
      stepRoom(room, tick)
    }
    assert.equal(room.phase, 'finished', `after ${tick / 120} s`)
  } finally { Math.random = real }
})

test('the light was baked for the layout that cars drive on', () => {
  const made = JSON.parse(readFileSync(new URL('../src/assets/beach/beach-light.json', import.meta.url), 'utf8'))
  // The same mark as layout_mark in art/beach/build_beach_art.py: if this fails, run that again.
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v
  assert.equal(made.layout, createHash('sha256').update(JSON.stringify(sorted([beach.shapes, beach.kinds, beach.edges]))).digest('hex').slice(0, 16))
  for (const file of ['room.glb', 'plants.glb', 'things.glb', 'lightmap.webp', 'shade.webp', 'env.webp', 'zones.webp', 'churn.webp', 'ripple.webp']) assert.ok(existsSync(new URL('../src/assets/beach/beach-' + file, import.meta.url)), file)
})

// ------------------------------------------------------------ what becomes of a car that falls off something high (src/beach/rescue.ts)
const wheels = ({ phase }) => phase === 'surface' || phase === 'landed'
/** A race with a car on the road at this point of it, at speed along it, and as many more on the road behind. */
function raceFrom(at, { cars = 1, speed = 300, seed = 5 } = {}) {
  const race = beachRace(seed), { course } = race
  const site = sample => ({ ...course.pose(sample), nextGate: course.gates.filter(gate => course.ahead(gate.sample) < course.ahead(sample)).length })
  const drivers = Array.from({ length: cars }, (_, i) => race.join(i, site(at - 6 * i), 0)), { car } = drivers[0]
  const heading = car.heading
  Object.assign(car, { vx: Math.cos(heading) * speed, vy: Math.sin(heading) * speed })
  return { race, course, drivers, car }
}
/** Over the side: to where the ground first drops away below the road. */
function over({ car, course }, at, side) {
  const p = course.pose(at)
  for (let off = 60; off < 300; off += 5) {
    const x = p.x - Math.sin(p.heading) * off * side, y = p.y + Math.cos(p.heading) * off * side, ground = groundUnder(x, y, p.z)
    if (ground && ground.height > p.z - 12) continue
    const to = off + 14
    return Object.assign(car, { x: p.x - Math.sin(p.heading) * to * side, y: p.y + Math.cos(p.heading) * to * side, phase: 'fall', vz: 0, peak: car.z })
  }
}
const { support: groundAt } = garageWorld(track), groundUnder = (x, y, z) => groundAt(x, y, z + 2, 400)
// The duckboards, the plank ramp, the fish boxes, the groyne down to its foot, the slates, and the rocks. From higher than `offCourseDrop` a car is wrecked
// by the fall, as on every track, and put back after that.
const raised = { duckboards: [30, 50, 70], 'plank ramp': [167, 170, 175, 180, 188, 194], 'fish boxes': [206, 216], groyne: [240, 288, 304, 308], rocks: [548, 560, 570, 620] }
for (const [name, points] of Object.entries(raised)) for (const cars of [1, 4]) test(`off either side of the ${name}, a car is soon back on the road where it came off, ${cars === 1 ? 'alone' : 'with others about'}`, () => {
  let falls = 0
  for (const at of points) for (const side of [-1, 1]) for (const hands of [idleControls, { ...idleControls, gas: true }]) {
    const what = `${name} at ${at}, side ${side}, ${hands.gas ? 'on the gas' : 'hands off'}`, it = raceFrom(at, { cars }), { race, course, drivers, car } = it, [driver] = drivers
    if (!over(it, at, side)) continue
    falls++
    const { recovery, laps, gate } = driver
    let down, wrecked = false, t = 0
    for (; t < 4 * 120 && driver.recovery === recovery; t++) {
      race.step(drivers.map((_, slot) => ({ slot, controls: slot ? idleControls : hands })), true, true)
      wrecked ||= car.phase === 'crashed'
      if (wrecked || wheels(car) && car.z < 30) down ??= t
    }
    assert.ok(driver.recovery > recovery, what + ' is left on the sand')
    assert.ok((t - (down ?? 0)) / 120 < (wrecked ? 2.5 : .7), `${what}: ${((t - (down ?? 0)) / 120).toFixed(2)} s`)
    // On the road and along it, standing, no further on than it was, and not where something will have it again.
    const spot = course.locate(car.x, car.y, car.z), on = turned((spot.sample - at) / n * 2 * Math.PI) / 2 / Math.PI * n
    assert.ok(Math.abs(spot.dz) < 6 && spot.score < 30, what + ' is not on the road')
    assert.ok(Math.cos(car.heading - course.pose(spot.sample).heading) > .99 && Math.hypot(car.vx, car.vy) < 60, what + ' faces along it, at rest')
    assert.ok(on < .5 && on > -56, `${what}: put ${on.toFixed(1)} points on`)
    // The foot of the slab up to the rocks is in reach of the waves, as all of the road along the water is.
    if (!wrecked && at !== 548) assert.ok(h.hazardFree(spec, car), what + ' is put in the way of something')
    assert.equal(drivers.slice(1).filter(other => carOverlap(other.car, car)).length, 0, what + ' is put into another car')
    assert.deepEqual([driver.laps, driver.gate], [laps, gate], what + ' counts nothing')
    // ...and it stays up there.
    const back = driver.recovery
    for (let k = 0; k < 120; k++) race.step([{ slot: 0, controls: idleControls }], true, true)
    assert.equal(driver.recovery, back, what + ' falls again')
  }
  assert.ok(falls >= points.length, `${falls} falls`)
})

test('a car that stays on the road, leaves something high by its end, or was never up there is left alone', () => {
  const drive = (race, driver, until, seconds = 12) => {
    const pilot = beachDriver(1, { rough: 0 })
    for (let k = 0; k < seconds * 120 && driver.sample < until; k++) race.step([{ slot: 0, controls: pilot(driver.car, driver.sample) }], true, true)
    return driver
  }
  // Off the far end of the duckboards, up the ramp and round over the boxes, off the slate, and down off the rocks, at full speed.
  for (const [from, to] of [[70, 120], [160, 235], [444, 470], [615, 660]]) for (const speed of [300, 430, 620]) {
    const { race, drivers: [driver] } = raceFrom(from, { speed })
    assert.ok(drive(race, driver, to).sample >= to, `from ${from} at ${speed} gets to ${to}`)
    assert.equal(driver.recovery, 0, `from ${from} at ${speed}`)
  }
  // Beside the ramp, the slab and the bank on the sand, standing: nobody knows that it does not mean to be there.
  for (const at of [172, 548, 403]) {
    const { race, course, car, drivers: [driver] } = raceFrom(at - 20, { speed: 0 }), p = course.pose(at), off = at === 403 ? 150 : 125
    // Driven there over the sand from before its foot, in steps that a car could make.
    for (let k = 20; k >= 0; k--) { const q = course.pose(at - k); Object.assign(car, { x: q.x - Math.sin(p.heading) * off, y: q.y + Math.cos(p.heading) * off, z: 0, vx: 0, vy: 0, phase: 'surface' }); race.step([{ slot: 0, controls: idleControls }], true, true) }
    for (let k = 0; k < 360; k++) race.step([{ slot: 0, controls: idleControls }], true, true)
    assert.equal(driver.recovery, 0, `beside the road at ${at}`)
  }
  // On the sloping side of the bank before the drawbridge, having come up its foot: it can climb that.
  for (const side of [-1, 1]) for (const off of [90, 105]) {
    const { race, course, car, drivers: [driver] } = raceFrom(396, { speed: 0 })
    for (let k = 0; k <= 40; k++) {
      const p = course.pose(396 + k / 4), out = off * side * k / 40, x = p.x - Math.sin(p.heading) * out, y = p.y + Math.cos(p.heading) * out
      Object.assign(car, { x, y, z: groundAt(x, y, p.z + 4, 80).height, vx: 0, vy: 0, phase: 'surface' })
      race.step([{ slot: 0, controls: idleControls }], true, true)
    }
    for (let k = 0; k < 240; k++) race.step([{ slot: 0, controls: idleControls }], true, true)
    assert.ok(car.z > 5 && course.pose(406).z - car.z > 12, `${car.z}`)
    assert.equal(driver.recovery, 0, `${off} out on the side of the bank`)
  }
})

test('a fall gains nothing: that lap takes longer, and is one lap with every checkpoint once', () => {
  const lap = (at, side) => {
    const session = beachSession(true), { state, course } = session, { car } = state, pilot = beachDriver(1, { rough: 0 }), gates = []
    let fell = false, time = 0
    for (; state.laps < 1 && time < 120 * 120; time++) {
      session.tick(pilot(car, state.sample))
      if (state.nextGate !== (gates.at(-1) ?? 0)) gates.push(state.nextGate)
      if (at && !fell && Math.abs(state.sample - at) < 1) { fell = true; over({ car, course }, at, side) }
    }
    return { time: time / 120, gates, recoveries: state.recoveries }
  }
  const clean = lap()
  assert.equal(clean.recoveries, 0)
  for (const at of [70, 170, 180, 192, 216, 300, 556, 629]) for (const side of [-1, 1]) {
    const fall = lap(at, side)
    if (!fall.recoveries) continue        // it stayed up, or came down where the road does
    assert.ok(fall.time > clean.time + .4, `a fall at ${at}, side ${side}: ${fall.time.toFixed(2)} s against ${clean.time.toFixed(2)}`)
    assert.deepEqual(fall.gates, clean.gates, `${at}, side ${side}`)
  }
})

test('falls come out the same each time, for everyone in the race', () => {
  const run = () => {
    const it = raceFrom(180, { cars: 4 }), pilots = it.drivers.map((_, i) => beachDriver(i + 1)), seen = []
    over(it, 180, 1)
    for (let k = 0; k < 10 * 120; k++) {
      it.race.step(it.drivers.map(({ car, sample }, slot) => ({ slot, controls: pilots[slot](car, sample) })), true, true)
      if (k % 30 === 0) seen.push(it.drivers.map(({ car: { x, y, z, heading }, recovery, gate }) => [x, y, z, heading, recovery, gate]))
    }
    return seen
  }
  const first = run()
  assert.ok(first.at(-1).some(([, , , , recovery]) => recovery), 'somebody was put back')
  assert.deepEqual(run(), first)
})
