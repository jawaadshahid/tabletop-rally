import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRaceSetup } from '../server/race-setup.ts'
import { bathroomRace } from '../server/bathroom-race.ts'
import { bedroomRace } from '../server/bedroom-race.ts'
import { gamesRace } from '../server/games-race.ts'
import { garageRace } from '../server/garage-race.ts'
import { gardenRace } from '../server/garden-race.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { beachRace } from '../server/beach-race.ts'
import { nurseryRace } from '../server/nursery-race.ts'
import { livingRace } from '../server/living-race.ts'
import { supermarketRace } from '../server/supermarket-race.ts'
import { officeRace } from '../server/office-race.ts'
import { addComputerDrivers, startRace, stepRoom } from '../server/rooms.ts'
import { boostedMost, fixedStep, stepCar } from '../src/driving.ts'
import { track as shed } from '../src/garage/garage-course.ts'
import { garageSession, stepGarageCar } from '../src/garage/garage-physics.ts'
import { courses } from '../src/courses.ts'
import { stepElimination } from '../server/elimination.ts'
import { office } from '../src/office/office-course.ts'
import { gardenSession } from '../src/garden/garden-course.ts'
import { capsuleSpots, hornReach, jetHigh, jetSpeed, ownPlaces, packLoads, pickRing, powerUpKinds, powerUps, slickLength, slickReach, spinFor, superFor, unpackLoads } from '../src/power-ups.ts'
import { goneWith, roofsOf } from '../src/power-up-view.ts'
import { powerUpModels } from '../src/power-up-models.ts'
import { jetSmoke } from '../src/jet-smoke.ts'
import { smoothLine } from '../src/oil-streaks.ts'
import { decodeSnapshot, encodeSnapshot, idleControls, powerUpWords, raceLaps } from '../src/room-protocol.ts'

const second = 120 // steps
// A straight, level road 6000 units round: a point every 20 units. Capsules stand every 1000 units from 500.
const straight = { n: 300, pose: sample => ({ x: ((sample % 300) + 300) % 300 * 20, y: 0, z: 0, heading: 0 }) }
const car = (x, more = {}) => ({ x, y: 0, z: 0, heading: 0, vx: 300, vy: 0, phase: 'surface', charge: .2, ...more })
/** A driver whose rescues are counted. */
const driver = (slot, x, more) => {
  const made = { slot, car: car(x, more), rescued: 0, recover() { made.rescued++; made.car.phase = 'surface' } }
  return made
}
/** A race with something at all six spots, `kind` at the first. */
const holding = kind => powerUps(straight, undefined, (_, spots) => spots.map((_, i) => i ? 'battery' : kind))
const wait = (picks, seconds, drivers = []) => { for (let step = 0; step < seconds * second; step++) picks.step(drivers) }

test('capsules stand spread round the lap on calm, level road, clear of the grid', () => {
  const spots = capsuleSpots(straight)
  assert.deepEqual(spots.map(spot => spot.x), [500, 1500, 2500, 3500, 4500, 5500])
  // A road that never stops turning has nowhere calm enough: a circle a car would be steering round all the way.
  const circle = { n: 300, pose: sample => ({ x: 300 * Math.cos(sample / 300 * 2 * Math.PI), y: 300 * Math.sin(sample / 300 * 2 * Math.PI), z: 0, heading: sample / 300 * 2 * Math.PI + Math.PI / 2 }) }
  assert.deepEqual(capsuleSpots(circle), [])
  // Nor on a ramp, nor where the room says one cannot stand: the nearest good place in that sixth of the lap is taken instead.
  const ramp = { n: 300, pose: sample => ({ ...straight.pose(sample), z: Math.abs(straight.pose(sample).x - 500) < 150 ? 40 - Math.abs(straight.pose(sample).x - 500) / 4 : 0 }) }
  assert.ok(Math.abs(capsuleSpots(ramp)[0].x - 500) > 150)
  const blocked = capsuleSpots(straight, spot => Math.abs(spot.x - 2500) > 60)
  assert.equal(blocked.length, 6)
  assert.ok(Math.abs(blocked[2].x - 2500) > 60 && Math.abs(blocked[2].x - 2500) < 100, 'moved just clear: ' + blocked[2].x)
  // The grid, behind the line and just over it, is kept clear: on this road nothing stands within 70 units past the line or 190 before it.
  for (const { x } of capsuleSpots(straight, spot => spot.x < 300 || spot.x > 5700)) assert.ok(x >= 70 && x <= 6000 - 190, 'one at ' + x)
})

test('every track has one of each power-up, always in the same place, each where a car could stand, on dry road and apart from the others', () => {
  const races = { garage: garageRace, desk: officeRace, games: () => gamesRace(7), bathroom: bathroomRace, garden: gardenRace, kitchen: kitchenRace, nursery: () => nurseryRace(7), bedroom: () => bedroomRace(7), living: () => livingRace(7), supermarket: () => supermarketRace(7), beach: () => beachRace(7) }
  for (const [track, start] of Object.entries(races)) {
    const race = start()
    assert.equal(race.garageState().pick, undefined, track + ': none until the race asks for them')
    race.usePowerUps()
    const { spots, ready, holds } = race.garageState().pick, n = race.course.n
    assert.deepEqual([...holds].sort(), [0, 1, 2, 3, 4], track + ' has one of each')
    const again = start()
    again.usePowerUps()
    assert.deepEqual([again.garageState().pick.spots, again.garageState().pick.holds], [spots, holds], track + ': where they always are')
    assert.equal(ready, (1 << spots.length) - 1, track + ': all there at the start')
    const gaps = spots.map((sample, i) => (spots[(i + 1) % spots.length] - sample + n) % n)
    assert.ok(Math.min(...gaps) > 30, track + ': two capsules ' + Math.min(...gaps) + ' samples apart')
    for (const sample of spots) assert.ok(sample > 3 && sample < n - 8, track + ': one on the grid at ' + sample)
  }
})

test('driving through a capsule takes it; it is told once, and is back ten seconds later', () => {
  const picks = holding('battery'), me = driver(0, 400)
  picks.step([me])
  const { holds, ...rest } = picks.motion()
  assert.deepEqual(rest, { spots: [25, 75, 125, 175, 225, 275], ready: 0b111111 }, 'not there yet')
  assert.equal(holds.length, 6)
  me.car.x = 490
  picks.step([me])
  const told = picks.motion()
  assert.equal(told.ready, 0b111110)
  assert.equal(told.events.length, 1)
  assert.equal(told.events[0][0], 0)
  assert.equal(told.events[0][1], powerUpKinds[holds[0]], 'what was shown there is what it gives')
  picks.step([me])
  assert.equal(picks.motion().events, undefined, 'still on the spot: nothing more to take, nothing more to tell')
  wait(picks, 9.9, [driver(1, 0)])
  assert.equal(picks.motion().ready, 0b111110)
  wait(picks, .2)
  assert.equal(picks.motion().ready, 0b111111)
  // In the air over one, or on the level below it, a car takes nothing.
  for (const flying of [driver(2, 1500, { phase: 'jump' }), driver(3, 1500, { z: 40 }), driver(4, 1500, { phase: 'crashed' })]) picks.step([flying])
  assert.equal(picks.motion().ready, 0b111111)
})

test('the battery fills the boost and supercharges it: faster, and for twice as long as a full charge', () => {
  const picks = holding('battery'), me = driver(0, 500)
  picks.step([me])
  assert.equal(me.car.charge, 1)
  const told = picks.motion()
  assert.deepEqual(told.events, [[0, 'battery']])
  assert.deepEqual(told.held, { 0: [0, 0, 0, 6] })
  me.boost = true
  me.car.x = 700
  picks.step([me])
  assert.equal(picks.motion().held[0][2], 4, 'its flames are seen while it boosts')
  const run = supercharge => {
    const car = { x: 0, y: 0, heading: 0, vx: 430, vy: 0, charge: 1, supercharge }
    let steps = 0, top = 0
    for (; car.charge > 0; steps++) { stepCar(car, { ...idleControls, boost: true }); top = Math.max(top, car.vx) }
    return { time: steps / second, top }
  }
  const usual = run(0), battery = run(superFor)
  assert.ok(Math.abs(battery.time - usual.time - 2 * usual.time) < .1, battery.time + ' s against ' + usual.time)
  assert.ok(battery.top > usual.top * 1.15, battery.top + ' against ' + usual.top)
  const waiting = { x: 0, y: 0, heading: 0, vx: 0, vy: 0, supercharge: 6 }
  for (let i = 0; i < second; i++) stepCar(waiting, { ...idleControls, gas: true })
  assert.equal(waiting.supercharge, 6, 'kept until it is used')
})

test('a supercharged car flies no further off a ramp than one on the usual boost', () => {
  const race = garageRace(), { course } = race, fly = speed => {
    const session = garageSession(shed), { car } = session.state
    let ramp
    for (let i = 0; i < course.n && !ramp; i++) {
      const pose = course.pose(i)
      Object.assign(car, pose, { vx: Math.cos(pose.heading) * speed, vy: Math.sin(pose.heading) * speed, vz: 0, phase: 'surface' })
      for (let step = 0; step < 8 && !ramp; step++) {
        stepGarageCar(session.world, car, idleControls)
        if (car.phase === 'jump') ramp = Math.hypot(car.vx, car.vy)
      }
    }
    return ramp
  }
  assert.ok(fly(700) <= boostedMost + 1, 'takes off at ' + fly(700))
  assert.ok(fly(500) > 420, 'others are left alone: ' + fly(500))
})

test('the safety catch puts the car back on the road after one fall, and only one', () => {
  const picks = holding('catch'), me = driver(0, 500)
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [1, 0, 0] })
  me.car.x = 900
  me.car.phase = 'fall'
  picks.step([me])
  assert.equal(me.rescued, 0, 'still falling')
  me.car.phase = 'crashed'
  picks.step([me])
  assert.equal(me.rescued, 1)
  const told = picks.motion()
  assert.deepEqual(told.events.at(-1), [0, 'saved'])
  assert.equal(told.held, undefined, 'used up')
  me.car.phase = 'crashed'
  picks.step([me])
  assert.equal(me.rescued, 1, 'the next fall is the driver\'s own')
})

/** Takes the oil from the first spot, then drives on with a press of the button, laying all of it. */
function poured() {
  const picks = powerUps(straight, undefined, (_, spots) => spots.map((_, i) => i ? undefined : 'slick')), me = driver(0, 500)
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [0, 1, 0] }, 'carried, not dropped')
  me.car.x = 700
  picks.step([me])
  assert.equal(picks.motion().slicks, undefined, 'nothing on the road until it is asked for')
  const drive = (steps, more = []) => { for (let i = 0; i < steps; i++) { me.car.x += 2.5; picks.step([me, ...more]) } }
  me.use = true
  drive(1)
  me.use = false
  return { picks, me, drive }
}

test('the oil is carried until its driver presses for it, then poured out behind the car as a streak', () => {
  const { picks, me, drive } = poured()
  assert.deepEqual(picks.motion().held, { 0: [0, 0, 1] }, 'pouring')
  drive(400)
  const { held, slicks: [[slot, left, line]] } = picks.motion()
  assert.equal(held, undefined, 'all of it is out')
  assert.deepEqual([slot, left], [0, 14])
  const xs = line.filter((_, i) => i % 3 === 0)
  assert.ok(xs[0] < 690 && xs[0] > 660, 'it starts at the back of the car: ' + xs[0])
  assert.ok(Math.abs(xs.at(-1) - xs[0] - slickLength) < 35, 'its length: ' + (xs.at(-1) - xs[0]))
  assert.ok(xs.every((x, i) => !i || x > xs[i - 1] && x - xs[i - 1] < 40), 'no gaps')
  assert.ok(line.length < 75, 'few enough numbers to send with every picture: ' + line.length)
  me.use = true
  drive(5)
  assert.equal(picks.motion().slicks.length, 1, 'there is no more to pour')
})

test('a button held down since before the oil was taken pours nothing, and in the air it waits', () => {
  const picks = holding('slick'), me = driver(0, 500, {})
  me.use = true
  picks.step([me])
  picks.step([me])
  assert.equal(picks.motion().slicks, undefined)
  me.use = false
  picks.step([me])
  me.use = true
  me.car.phase = 'jump'
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [0, 1, 0] })
})

test('the streak slows and oils whoever drives over any part of it, once each, and is gone fifteen seconds after the last of it', () => {
  const { picks, me, drive } = poured()
  drive(400)
  const behind = driver(1, 300)
  picks.motion()
  me.car.x = 1000
  picks.step([me, behind])
  assert.equal(me.car.tyres, undefined, 'whoever poured it can drive clear first')
  behind.car.x = 1003
  behind.car.y = slickReach + 2
  picks.step([me, behind])
  assert.equal(behind.car.tyres, undefined, 'steered round')
  behind.car.y = slickReach - 2
  behind.car.z = 40
  picks.step([me, behind])
  assert.equal(behind.car.tyres, undefined, 'on the level above')
  behind.car.z = 0
  picks.step([me, behind])
  assert.equal(behind.car.vx, 240, 'four fifths of its speed')
  assert.deepEqual(picks.motion().events, [[1, 'oiled']])
  behind.car.x = 1100
  const speed = behind.car.vx
  let most = 0
  for (let i = 0; i < spinFor * second + 2; i++) { picks.step([me, behind]); most = Math.max(most, Math.abs(behind.car.heading)) }
  assert.ok(Math.abs(most - 2 * Math.PI) < 1e-6, 'once right round')
  assert.deepEqual(behind.car.tyres, [0, 1, 2, 3].map(() => ({ kind: 'oil', amount: 1 })))
  assert.ok(behind.car.vx <= speed && behind.car.vx > 200, 'not slowed again by the same oil: ' + behind.car.vx)
  // ...but not come back over it.
  const again = poured()
  again.drive(400)
  again.me.car.x = 3000
  wait(again.picks, 2, [again.me])
  again.me.car.x = 1003
  again.picks.step([again.me])
  assert.deepEqual(again.picks.motion().events, [[0, 'oiled']], 'their own oil works on them too')
  me.car.x = 3000
  wait(picks, 10.5)
  assert.equal(picks.motion().slicks.length, 1)
  wait(picks, 3)
  assert.equal(picks.motion().slicks, undefined)
})

test('a streak is not drawn across a jump, and its corners are rounded without moving its points', () => {
  const at = (x, y = 0) => ({ x, y, z: 0 })
  const [first, second, ...more] = smoothLine([at(0), at(30), at(60, 10), at(300), at(330)])
  assert.equal(more.length, 0)
  for (const [x, y] of [[0, 0], [30, 0], [60, 10]]) assert.ok(first.some(p => Math.hypot(p.x - x, p.y - y) < .01))
  assert.equal(second[0].x, 300)
})

test('each power-up stands where the road ahead suits it, and the same one comes back there', () => {
  // Level and straight, but for bends from 2700 on and a high stretch from 4600.
  const road = { n: 300, pose: sample => {
    const x = straight.pose(sample).x
    return { x, y: 0, z: x > 4600 && x < 5900 ? 300 : 0, heading: x > 2750 && x < 3300 ? Math.sin((x - 2750) / 550 * 2 * Math.PI) : 0 }
  } }
  const spots = [500, 1000, 1500, 2500, 4500, 5000].map(x => ({ x, y: 0, z: 0, sample: x / 20 })), kinds = ownPlaces(road, spots)
  assert.deepEqual(kinds.filter(Boolean).sort(), [...powerUpKinds].sort(), 'one of each, and a spot left over')
  assert.ok(kinds.indexOf('catch') >= 4, 'the safety catch where the road is high')
  assert.ok(![2, 3].includes(kinds.indexOf('battery')), 'the battery not before the bends')
  const picks = powerUps(straight), { spots: places, holds } = picks.motion()
  assert.equal(places.length, 5)
  for (let i = 0; i < 3; i++) {
    picks.step([driver(0, places[0] * 20)])
    assert.equal(picks.motion().events[0][1], powerUpKinds[holds[0]])
    wait(picks, 10.1)
    assert.deepEqual(picks.motion().holds, holds)
  }
})

/** A car with the jets on a track, moved to a sample of its road a little at a time, so that the race knows how far round it is. */
function jetCar(race) {
  race.usePowerUps()
  const { spots, holds } = race.garageState().pick, me = race.join(0), { car } = me, { course } = race
  const step = controls => race.step([{ slot: 0, controls: { ...idleControls, ...controls } }], true, true)
  const put = sample => { Object.assign(car, course.pose(sample), { vx: 0, vy: 0, vz: 0, phase: 'surface' }); step({ gas: true }) }
  let here = me.sample
  const move = to => {
    while (((to - here) % course.n + course.n) % course.n > 5) for (let i = here = (here + 5) % course.n, k = 0; k < 3; k++) put(i)
    put(here = to)
  }
  move(spots[holds.indexOf(powerUpKinds.indexOf('jets'))])
  return { me, car, course, step, move, held: () => race.garageState().pick.held?.[0] }
}

test('the jets wait for a press, then throw the car over what is ahead, right over once and down on its wheels', () => {
  const { car, step, held } = jetCar(officeRace())
  assert.ok(unpackLoads(held()[1]).includes('jets'), 'carried, beside whatever it passed on the way')
  const from = { ...car }
  car.vx = Math.cos(car.heading) * 400
  car.vy = Math.sin(car.heading) * 400
  step({ use: 'jets' })
  assert.ok(!unpackLoads(held()[1]).includes('jets') && held()[2] & 2, 'firing, and used up')
  let high = 0, fast = 0, steps = 0, over = 0, was = car.roll
  while (car.phase === 'jump' && steps < 600) {
    step({})
    high = Math.max(high, car.z - from.z)
    fast = Math.max(fast, Math.hypot(car.vx, car.vy))
    if (car.phase === 'jump') over += Math.atan2(Math.sin(car.roll - was), Math.cos(car.roll - was))
    was = car.roll
    steps++
  }
  assert.equal(car.phase, 'landed')
  assert.ok(high > jetHigh - 15 && high < jetHigh + 15, 'as high as they go: ' + high)
  assert.ok(fast > jetSpeed - 20, 'as fast as they go: ' + fast)
  assert.ok(Math.abs(Math.abs(over) - 2 * Math.PI) < .05, 'once right over: ' + over)
  assert.ok(Math.abs(car.roll) < .05, 'and level: ' + car.roll)
  assert.ok(Math.hypot(car.x - from.x, car.y - from.y) > 600, 'a long way')
})

test('under something low the jets keep the car beneath it, and from high up they set it down gently', () => {
  const fly = (more, z = 0) => {
    const picks = holding('jets'), me = Object.assign(driver(0, 500), more)
    picks.step([me])
    Object.assign(me.car, { vz: 0, z, pitch: 0, roll: 0 })
    me.use = true
    let high = 0, fall = 0
    for (let i = 0; i < 500; i++) {
      if (me.car.phase === 'jump') {
        me.car.z += me.car.vz * fixedStep
        me.car.vz -= 1250 * fixedStep
        fall = Math.min(fall, me.car.vz)
        if (me.car.z <= 0) Object.assign(me.car, { z: 0, vz: 0, phase: 'landed' })
      }
      picks.step([me])
      high = Math.max(high, me.car.z)
    }
    return { high, fall, car: me.car }
  }
  assert.ok(fly({}).high > 160)
  const low = fly({ over: () => 80 }).high
  assert.ok(low > 30 && low < 60, 'under a shelf 80 up: ' + low)
  const down = fly({}, 490)
  assert.equal(down.car.phase, 'landed')
  assert.ok(down.fall > -480, 'off a table no faster than ' + down.fall)
})

/** Flies a car on its jets, then brings it down on a sample of the road. */
function leapTo({ car, course, step }, to) {
  step({ use: 'jets' })
  for (let i = 0; i < 118; i++) step({})
  assert.ok(car.leaping)
  Object.assign(car, course.pose(to), { vx: 0, vy: 0, vz: -10 })
  car.z += 1
  for (let i = 0; i < 60; i++) step({})
  assert.equal(car.leaping, undefined)
}

test('a leap along the road counts, with the checkpoint it flew over', () => {
  const race = garageRace(), jets = jetCar(race), { me, course } = jets
  const gate = course.gates[me.gate], before = me.gate
  jets.move(gate.sample - 15)
  leapTo(jets, gate.sample + 15)
  assert.equal(me.gate, before + 1)
  assert.ok(Math.abs(me.sample - gate.sample - 15) < 3)
  assert.equal(race.garageState().skipped, undefined)
  assert.equal(me.recovery, 0)
})

test('a leap on to another part of the track, however near, skips none of it: the car is put back on the road before it, and told', () => {
  for (const together of [false, true]) {
    const race = garageRace(), jets = jetCar(race, together), { me, car, course } = jets, unit = course.length / course.n
    // Where two stretches of road pass closest, for how much lies between them.
    let best = { gain: 0 }
    for (let a = 0; a < course.n; a += 4) for (let ahead = 60; ahead < course.n * .5; ahead += 4) {
      const p = course.pose(a), q = course.pose(a + ahead), flat = Math.hypot(p.x - q.x, p.y - q.y)
      if (flat > 200 && flat < 1200 && ahead * unit / flat > best.gain) best = { gain: ahead * unit / flat, from: a, to: (a + ahead) % course.n, flat }
    }
    assert.ok(best.gain > 2)
    jets.move(best.from)
    const from = me.sample, gate = me.gate
    leapTo(jets, best.to)
    const on = (me.sample - from + course.n * 1.5) % course.n - course.n / 2
    assert.ok(on * unit < best.flat * 1.25 + 150 + 2 * unit, `${on * unit} of road for ${best.flat} flown`)
    assert.ok(on > -45, 'and not sent far back')
    assert.ok(course.locate(car.x, car.y, car.z).score < course.halfWidth, 'on a road')
    assert.equal(race.garageState().skipped?.[0], 'leap')
    assert.ok(me.gate <= gate + 1)
  }
})

test('a leap over the line finishes the lap, as driving over it would', () => {
  const race = garageRace(), { me, car, course, step, move } = jetCar(race)
  const last = course.gates.at(-1)
  move(last.sample - 15)
  assert.equal(me.gate, course.gates.length - 1)
  step({ use: 'jets' })
  for (let i = 0; i < 118; i++) step({})
  Object.assign(car, course.pose(course.finishSample + 20), { vx: 0, vy: 0, vz: -10 })
  car.z += 1
  const laps = me.laps
  let finished = 0
  for (let i = 0; i < 60; i++) finished += step({}).length
  assert.equal(me.laps, laps + 1)
  assert.equal(finished, 1)
  assert.equal(me.gate, 0)
})

test('a leap that ends off every road is soon put on the nearest one it could have come to', () => {
  const race = garageRace(), { me, car, course, step } = jetCar(race), from = me.sample
  step({ use: 'jets' })
  for (let i = 0; i < 118; i++) step({})
  const past = course.pose(from + 40)
  // Beside the road ahead, well off it.
  Object.assign(car, { x: past.x - Math.sin(past.heading) * 260, y: past.y + Math.cos(past.heading) * 260, z: past.z + 2, vx: 0, vy: 0, vz: -10 })
  for (let i = 0; i < 260 && car.leaping; i++) step({})
  assert.equal(car.leaping, undefined)
  const on = course.locate(car.x, car.y, car.z)
  assert.ok(on.score < course.halfWidth, 'on a road')
  assert.ok((me.sample - from + course.n) % course.n < course.n / 2, 'no further back than it was')
})

test('driving over any part of the ring takes what stands in it', () => {
  const at = (x, y, heading = 0) => {
    const picks = holding('horn'), me = driver(0, x, { y, heading })
    picks.step([me])
    return picks.carries(0).length
  }
  assert.equal(at(500, pickRing + 5), 1, 'one side of the car over the edge')
  assert.equal(at(500 - pickRing - 14, 0), 1, 'its nose over the edge')
  assert.equal(at(500, pickRing + 14), 0, 'beside it')
  assert.equal(at(500, pickRing + 14, Math.PI / 2), 1, 'pointing at it from there')
})

test('everything carried is told, the newest first, and any of it can be used', () => {
  for (const loads of [[], ['horn'], ['jets', 'slick'], ['slick', 'horn', 'jets']]) assert.deepEqual(unpackLoads(packLoads(loads)), loads)
  const fresh = () => {
    const picks = powerUps(straight, undefined, (_, spots) => spots.map((_, i) => ['slick', 'jets', 'horn', 'battery'][Math.min(i, 3)])), me = driver(0, 500)
    for (const x of [500, 1500, 2500]) { me.car.x = x; picks.step([me]) }
    return { picks, me }
  }
  const { picks, me } = fresh()
  assert.deepEqual(unpackLoads(picks.motion().held[0][1]), ['horn', 'jets', 'slick'])
  me.use = 'slick'
  picks.step([me])
  assert.deepEqual(picks.carries(0), ['horn', 'jets'], 'the one asked for')
  assert.equal(picks.motion().held[0][2] & 1, 1, 'pouring')
  picks.step([me])
  assert.deepEqual(picks.carries(0), ['horn', 'jets'], 'one press, one load')
  me.use = undefined
  picks.step([me])
  me.use = true
  picks.step([me])
  assert.deepEqual(picks.carries(0), ['jets'], 'the newest, when none is named')
  me.use = 'slick'
  picks.step([me])
  assert.deepEqual(picks.carries(0), ['jets'], 'nothing for what is not carried')
})

test('in Elimination nobody goes out for being left behind in the first two seconds after somebody leaps', () => {
  const { course } = garageRace(), here = course.pose(100), far = course.pose(300)
  const run = leaping => {
    const front = { slot: 0, car: { ...far, phase: 'surface', leaping }, leadSample: 300, laps: 0, nextGate: 0 }, rear = { slot: 1, car: { ...here, phase: 'surface' }, leadSample: 100, laps: 0, nextGate: 0 }
    const camera = { ...far, outsideTicks: [] }
    let ticks = 0
    for (; ticks < 1000; ticks++) {
      if (ticks === 1) front.car.leaping = undefined
      if (stepElimination(camera, [front, rear], courses.garage)) break
    }
    return ticks * fixedStep
  }
  assert.ok(Math.abs(run(undefined) - 1) < .05)
  assert.ok(Math.abs(run(true) - 3) < .05)
})

test('the horn spins out every car close by on the same level, and nobody else', () => {
  const picks = holding('horn'), me = driver(0, 500)
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [0, 3, 0] }, 'carried')
  me.car.x = 700
  const at = (slot, x, more) => driver(slot, x, { heading: 0, ...more })
  const ahead = at(1, 700 + hornReach - 5), behind = at(2, 700 - hornReach + 5), far = at(3, 700 + hornReach + 5), above = at(4, 720, { z: 95 }), flying = at(5, 680, { phase: 'jump' })
  const all = [me, ahead, behind, far, above, flying]
  picks.step(all)
  me.use = true
  picks.step(all)
  const told = picks.motion()
  assert.deepEqual(told.events, [[1, 'honked'], [2, 'honked']])
  assert.equal(told.held[0][2], 8, 'seen and heard')
  assert.equal(ahead.car.vx, 240)
  assert.equal(me.car.vx, 300, 'not its own driver')
  me.use = false
  let most = 0
  for (let i = 0; i < spinFor * second + 2; i++) { picks.step(all); most = Math.max(most, Math.abs(behind.car.heading)) }
  assert.ok(Math.abs(most - 2 * Math.PI) < 1e-6, 'once right round')
  assert.equal(far.car.heading + above.car.heading + flying.car.heading + me.car.heading, 0)
  assert.equal(picks.motion().held, undefined, 'over')
  assert.deepEqual(picks.carries(0), [], 'used up')
})

test('the smoke of the jets starts at each wheel and is gone soon after they stop', () => {
  const smoke = jetSmoke(() => 0), car = { x: 0, y: 0, z: 90, heading: 0 }
  let drawn = 0
  const count = () => { drawn++ }
  smoke(new Map([[0, car]]), .016, count)
  assert.ok(drawn > 0)
  for (let i = 0; i < 60; i++) smoke(new Map([[0, car]]), .016, count)
  for (let i = 0; i < 70; i++) smoke(new Map(), .016, count)
  drawn = 0
  smoke(new Map(), .016, count)
  assert.equal(drawn, 0)
})


test('every power-up has a toy of its own, about as big as the others and clear of the road it turns over', () => {
  for (const kind of powerUpKinds) {
    const { positions, colours, indices } = powerUpModels[kind](), points = positions.length / 3
    assert.equal(colours.length, points * 4, kind)
    assert.ok(positions.every(Number.isFinite) && indices.every(i => i < points), kind)
    assert.ok(indices.length / 3 < 2500, kind + ' has ' + indices.length / 3 + ' triangles')
    let low = 0, wide = 0
    for (let i = 0; i < positions.length; i += 3) { low = Math.min(low, positions[i + 1]); wide = Math.max(wide, Math.hypot(positions[i], positions[i + 2])) }
    assert.ok(low > -21, kind + ' reaches down to ' + low)
    assert.ok(wide > 20 && wide < 38, kind + ' reaches out to ' + wide)
  }
})

test('a power-up on a table that has gone see-through goes with it, and is there for a car up beside it', () => {
  const tables = goneWith(roofsOf(office.shapes)), race = officeRace()
  race.usePowerUps()
  const at = race.course.pose(race.garageState().pick.spots[0])
  assert.ok(at.z > 390, 'on the desk')
  // Straight under it, as the camera sees it.
  const away = (at.z - 0) * Math.cos(70 * Math.PI / 180) * Math.SQRT1_2 / Math.sin(70 * Math.PI / 180), below = { x: at.x - away, y: at.y - away, z: 0 }
  assert.equal(tables(at, [below]), true)
  assert.equal(tables(at, [{ ...at, x: at.x + 200 }]), false, 'a car on the desk')
  assert.equal(tables(at, [below, { ...at, x: at.x + 200 }]), false, 'one of each, in a shared view')
  assert.equal(tables(at, [{ x: at.x + 5000, y: at.y, z: 0 }]), false, 'the desk is solid: the car is nowhere near it')
  assert.equal(tables({ x: below.x, y: below.y, z: 0 }, [below]), false, 'one on the floor beside the car')
})

test('the host switches power-ups on and off in the lobby, and the choice travels with every picture of the room', () => {
  const setup = { mode: 'laps', revision: 0, ready: [1], powerUps: true }
  const send = (slot, on) => applyRaceSetup(setup, slot, { action: 'powerUps', on, revision: setup.revision }, false, [0, 1])
  send(1, false)
  assert.equal(setup.powerUps, true, 'not a guest\'s to change')
  send(0, true)
  assert.deepEqual(setup.ready, [1], 'no change, nobody unreadied')
  send(0, false)
  assert.equal(setup.powerUps, undefined)
  assert.deepEqual([setup.ready, setup.revision], [[], 1], 'everyone looks again before the start')
  send(0, 'yes')
  assert.equal(setup.powerUps, undefined)
  send(0, true)
  assert.equal(setup.powerUps, true)
  const picture = on => decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ time: 0, round: 1, idle: false, players: [],
    race: { mode: 'laps', setup: { mode: 'laps', revision: 3, ready: [], ...(on && { powerUps: true }) }, phase: 'practice', countdown: 0, order: [], interrupted: false },
    garage: { blade: 0, water: { clock: 12, fired: 0, pressed: false }, gym: 0, fade: [], lift: [], pick: { spots: [25, 75], ready: 0b10, holds: [3, 0], slicks: [[1, 15, [466, 0, 0, 496, 0, 0]]], held: { 1: [1, 2, 1] }, events: [[1, 'oiled']] } } }))))
  assert.equal(picture(true).race.setup.powerUps, true)
  assert.equal(picture(false).race.setup.powerUps, undefined)
  assert.deepEqual(picture(true).garage.pick, { spots: [25, 75], ready: 0b10, holds: [3, 0], slicks: [[1, 15, [466, 0, 0, 496, 0, 0]]], held: { 1: [1, 2, 1] }, events: [[1, 'oiled']] })
})

test('in a room: a driver who takes the oil and presses the button pours it, and a computer driver pours for a car close behind', () => {
  const made = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
    setup: { mode: 'laps', track: 'bathroom', revision: 0, ready: [], powerUps: true },
    players: new Map([[0, { slot: 0, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }]]) }
  startRace(made, 0, 'laps')
  made.phase = 'practice'
  addComputerDrivers(made, 1, 5)
  startRace(made, 0, 'laps')
  let tick = made.startTick
  const pick = () => made.desk.garageState().pick, { spots, holds } = pick(), spot = spots[holds.indexOf(2)], { course } = made.desk
  const put = (slot, sample) => { const { x, y, z, heading } = course.pose(sample); Object.assign(made.desk.driver(slot).car, { x, y, z, heading, vx: 0, vy: 0 }) }
  const press = use => Object.assign(made.players.get(0), { controls: { ...idleControls, gas: true, use }, inputExpires: Infinity })
  press(false)
  put(0, spot)
  stepRoom(made, tick++)
  assert.equal(pick().held[0][1], 1)
  press(true)
  for (let i = 0; i < 120; i++) stepRoom(made, tick++)
  assert.equal(pick().slicks[0][0], 0, 'poured by the driver')
  // The computer driver takes the next, with the person close behind it.
  for (let i = 0; i < 1300; i++) { put(0, spot + 40); put(1, spot + 80); stepRoom(made, tick++) }
  put(1, spot)
  stepRoom(made, tick++)
  assert.equal(pick().held[1][1], 1)
  put(0, spot - 6)
  for (let i = 0; i < 4; i++) stepRoom(made, tick++)
  assert.equal(pick().held[1][2], 1, 'pouring')
})

test('a driver is told in a few words about every power-up they take or meet, and both lobby choices travel together', () => {
  for (const what of [...powerUpKinds, 'oiled', 'honked', 'saved']) assert.match(powerUpWords[what], /\S+ \S+/, what)
  assert.equal(Object.keys(powerUpWords).length, powerUpKinds.length + 3)
  const { setup } = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot({ time: 0, round: 1, idle: false, players: [],
    race: { mode: 'laps', setup: { mode: 'laps', revision: 1, ready: [], powerUps: true, computers: 2 }, phase: 'practice', countdown: 0, order: [], interrupted: false } })))).race
  assert.deepEqual([setup.powerUps, setup.computers], [true, 2])
})

test('automated race: with power-ups on, three computer drivers still finish three laps of the Bathroom, taking capsules as they go', () => {
  // No person drives. A room whose setup does not ask for power-ups has none: every older test of rooms runs without them.
  const room = on => {
    const made = { lastSnapshotTick: 0, snapshotDirty: false, mode: 'laps', phase: 'practice', startTick: 0, round: 0, order: [], interrupted: false,
      setup: { mode: 'laps', track: 'bathroom', revision: 0, ready: [], ...(on && { powerUps: true }) },
      players: new Map([[0, { slot: 0, laps: 0, nextGate: 0, controls: idleControls, inputExpires: 0, car: {} }]]) }
    startRace(made, 0, 'laps')
    made.phase = 'practice'
    addComputerDrivers(made, 3, 5)
    startRace(made, 0, 'laps')
    return made
  }
  assert.equal(room(false).desk.garageState().pick, undefined)
  const made = room(true), seen = {}
  assert.equal(made.desk.garageState().pick.ready, 0b11111)
  let tick = 0
  for (; tick < made.startTick; tick++) stepRoom(made, tick)
  assert.equal(made.desk.garageState().pick.events, undefined, 'nothing is taken on the grid during the countdown')
  for (; tick < 330 * second && [1, 2, 3].some(slot => made.players.get(slot).laps < raceLaps); tick++) {
    stepRoom(made, tick)
    if (tick % 6 === 0) for (const [, what] of made.desk.garageState().pick.events ?? []) seen[what] = (seen[what] ?? 0) + 1
  }
  assert.deepEqual([1, 2, 3].map(slot => made.players.get(slot).laps), [raceLaps, raceLaps, raceLaps])
  const taken = powerUpKinds.reduce((sum, kind) => sum + (seen[kind] ?? 0), 0)
  assert.ok(taken >= 8, taken + ' capsules taken: ' + JSON.stringify(seen))
})
