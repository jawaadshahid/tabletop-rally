import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRaceSetup } from '../server/race-setup.ts'
import { bathroomRace } from '../server/bathroom-race.ts'
import { gamesRace } from '../server/games-race.ts'
import { garageRace } from '../server/garage-race.ts'
import { gardenRace } from '../server/garden-race.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { nurseryRace } from '../server/nursery-race.ts'
import { officeRace } from '../server/office-race.ts'
import { addComputerDrivers, startRace, stepRoom } from '../server/rooms.ts'
import { boostedMost, fixedStep, stepCar } from '../src/driving.ts'
import { track as shed } from '../src/garage/garage-course.ts'
import { garageSession, stepGarageCar } from '../src/garage/garage-physics.ts'
import { office } from '../src/office/office-course.ts'
import { gardenSession } from '../src/garden/garden-course.ts'
import { capsuleSpots, jetHigh, ownPlaces, powerUpKinds, powerUps, slickLength, slickReach, spinFor, stickyFor, superFor } from '../src/power-ups.ts'
import { goneWith, roofsOf } from '../src/power-up-view.ts'
import { powerUpModels } from '../src/power-up-models.ts'
import { jetSmoke } from '../src/jet-smoke.ts'
import { countdown } from '../src/carrying.ts'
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
  const races = { garage: garageRace, desk: officeRace, games: () => gamesRace(7), bathroom: bathroomRace, garden: gardenRace, kitchen: kitchenRace, nursery: () => nurseryRace(7) }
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
  assert.deepEqual(told.held, { 0: [0, 0, 0, 0, 6] })
  me.boost = true
  me.car.x = 700
  picks.step([me])
  assert.equal(picks.motion().held[0][3], 4, 'its flames are seen while it boosts')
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

test('sticky tyres: ten seconds in which nothing makes the car slide, and what was on the tyres is wiped off', () => {
  const picks = holding('sticky'), me = driver(0, 500, { tyres: [{ kind: 'oil', amount: 1 }] })
  picks.step([me])
  assert.equal(me.car.sticky, true)
  assert.equal(me.car.tyres, undefined)
  assert.deepEqual(picks.motion().held, { 0: [stickyFor, 0, 0, 0] })
  me.car.x = 900
  wait(picks, stickyFor - .5, [me])
  assert.equal(me.car.sticky, true)
  assert.deepEqual(picks.motion().held, { 0: [1, 0, 0, 0] }, 'the seconds left, rounded up')
  wait(picks, .6, [me])
  assert.equal(me.car.sticky, false)
  assert.equal(picks.motion().held, undefined)
  // What it does to the handling, on the Garden with oil on every tyre: with sticky tyres the car goes exactly where a clean one goes.
  const drive = prepare => {
    const session = gardenSession()
    for (let step = 0; step < 2.5 * second; step++) session.tick({ ...idleControls, gas: true })
    prepare(session.state.car)
    for (let step = 0; step < .6 * second; step++) session.tick({ ...idleControls, gas: true, steering: 1 })
    return [session.state.car.x, session.state.car.y, session.state.car.heading]
  }
  const oil = car => { car.tyres = [0, 1, 2, 3].map(() => ({ kind: 'oil', amount: .7 })) }
  const clean = drive(() => {}), oiled = drive(oil), sticky = drive(car => { car.sticky = true }), both = drive(car => { oil(car); car.sticky = true })
  assert.deepEqual(both, sticky, 'the oil makes no difference to sticky tyres')
  assert.ok(Math.hypot(oiled[0] - clean[0], oiled[1] - clean[1]) > 8, 'oil alone carries the car wide')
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

test('sticky tyres take a bend in much less room, and lose no speed to a slide', () => {
  const bend = sticky => {
    const car = { x: 0, y: 0, heading: 0, vx: 430, vy: 0, sticky }
    while (Math.atan2(car.vy, car.vx) < Math.PI / 2) stepCar(car, { ...idleControls, gas: true, steering: .6 })
    return { room: car.x, speed: Math.hypot(car.vx, car.vy) }
  }
  const usual = bend(false), sticky = bend(true)
  assert.ok(sticky.room < usual.room * .7, sticky.room + ' units against ' + usual.room)
  assert.ok(sticky.speed > 430, 'at full speed: ' + sticky.speed)
})

test('the safety catch puts the car back on the road after one fall, and only one', () => {
  const picks = holding('catch'), me = driver(0, 500)
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [0, 1, 0, 0] })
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
  assert.deepEqual(picks.motion().held, { 0: [0, 0, 1, 0] }, 'carried, not dropped')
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
  assert.deepEqual(picks.motion().held, { 0: [0, 0, 0, 1] }, 'pouring')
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
  assert.deepEqual(picks.motion().held, { 0: [0, 0, 1, 0] })
})

test('the streak slows and oils whoever drives over any part of it, once each, and is gone fifteen seconds after the last of it', () => {
  const { picks, me, drive } = poured()
  drive(400)
  const behind = driver(1, 300), sticky = driver(2, 300, { sticky: true })
  picks.motion()
  me.car.x = 1000
  picks.step([me, behind, sticky])
  assert.equal(me.car.tyres, undefined, 'whoever poured it can drive clear first')
  behind.car.x = 1003
  behind.car.y = slickReach + 2
  picks.step([me, behind, sticky])
  assert.equal(behind.car.tyres, undefined, 'steered round')
  behind.car.y = slickReach - 2
  behind.car.z = 40
  picks.step([me, behind, sticky])
  assert.equal(behind.car.tyres, undefined, 'on the level above')
  behind.car.z = 0
  sticky.car.x = 1003
  picks.step([me, behind, sticky])
  assert.equal(behind.car.vx, 240, 'four fifths of its speed')
  assert.equal(sticky.car.tyres, undefined, 'sticky tyres roll over it')
  assert.deepEqual(picks.motion().events, [[1, 'oiled']])
  assert.equal(sticky.car.heading, 0)
  behind.car.x = 1100
  const speed = behind.car.vx
  let most = 0
  for (let i = 0; i < spinFor * second + 2; i++) { picks.step([me, behind, sticky]); most = Math.max(most, Math.abs(behind.car.heading)) }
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
  assert.ok([2, 3].includes(kinds.indexOf('sticky')), 'sticky tyres before the bends')
  const picks = powerUps(straight), { spots: places, holds } = picks.motion()
  assert.equal(places.length, 5)
  for (let i = 0; i < 3; i++) {
    picks.step([driver(0, places[0] * 20)])
    assert.equal(picks.motion().events[0][1], powerUpKinds[holds[0]])
    wait(picks, 10.1)
    assert.deepEqual(picks.motion().holds, holds)
  }
})

test('the jets wait for a press, lift the car off the road, hold it there with the driver still steering, and let it down again', () => {
  const race = officeRace()
  race.usePowerUps()
  const { spots, holds } = race.garageState().pick, me = race.join(0), at = spots[holds.indexOf(4)], pose = race.course.pose(at), { car } = me
  const step = controls => race.step([{ slot: 0, controls: { ...idleControls, ...controls } }], true, true), held = () => race.garageState().pick.held?.[0]
  // Along the road a little at a time, so that the race knows how far round the car is.
  const put = sample => { Object.assign(car, race.course.pose(sample), { vx: 0, vy: 0, vz: 0, phase: 'surface' }); step({}) }
  for (let sample = me.sample; sample < at - 5; sample += 5) put(sample)
  put(at)
  assert.deepEqual(held().slice(2), [2, 0], 'carried, beside whatever it passed on the way')
  car.vx = Math.cos(pose.heading) * 400
  car.vy = Math.sin(pose.heading) * 400
  const from = car.z
  step({ use: true })
  assert.deepEqual(held().slice(2), [0, 2], 'firing, and nothing left')
  let high = 0, steps = 0, turned = 0
  const heading = car.heading
  while (car.phase === 'jump' && steps < 400) {
    step({ steering: steps < 60 ? .3 : 0 })
    high = Math.max(high, car.z - from)
    steps++
    if (steps === 60) turned = car.heading - heading
  }
  assert.ok(high > jetHigh - 10 && high < jetHigh + 10, 'as high as they go: ' + high)
  assert.ok(steps / 120 > 1 && steps / 120 < 1.5, 'in the air for ' + steps / 120 + ' s')
  assert.ok(turned > .2, 'steered in the air')
  assert.equal(car.phase, 'landed')
})

test('under something low the jets keep the car beneath it, and a car that comes down off the course is put back', () => {
  const fly = (more, after = 400) => {
    const picks = holding('jets'), me = Object.assign(driver(0, 500), more)
    me.car.vz = 0
    picks.step([me])
    me.use = true
    let high = 0
    for (let i = 0; i < after; i++) {
      if (me.car.phase === 'jump') {
        me.car.z += me.car.vz * fixedStep
        me.car.vz -= 1250 * fixedStep
        if (me.car.z <= 0) Object.assign(me.car, { z: 0, vz: 0, phase: 'landed' })
      }
      picks.step([me])
      high = Math.max(high, me.car.z)
    }
    return { me, high }
  }
  assert.ok(fly({}).high > 85)
  const low = fly({ over: () => 80 }).high
  assert.ok(low > 30 && low < 52, 'under a shelf 80 up: ' + low)
  assert.equal(fly({ lost: () => true }, 280).me.rescued, 0, 'time to drive back by itself')
  assert.equal(fly({ lost: () => true }, 600).me.rescued, 1)
  assert.equal(fly({ lost: () => false }, 900).me.rescued, 0)
})

test('oil and jets can both be carried: the newest goes first', () => {
  const picks = powerUps(straight, undefined, (_, spots) => spots.map((_, i) => ['slick', 'jets', 'battery'][Math.min(i, 2)])), me = driver(0, 500)
  picks.step([me])
  me.car.x = 1500
  picks.step([me])
  assert.equal(picks.carries(0), 'jets')
  me.use = true
  picks.step([me])
  assert.deepEqual(picks.motion().held, { 0: [0, 0, 1, 2] }, 'flying, with the oil still to come')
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

test('the ring round the sticky tyres runs down smoothly from full, though the room tells whole seconds', () => {
  const left = countdown(), seen = []
  for (let t = 0; t < 10; t += 1 / 60) seen.push(left(Math.ceil(10 - t), 1 / 60))
  assert.ok(seen[0] > 9.9)
  assert.ok(seen.every((v, i) => !i || v <= seen[i - 1] && seen[i - 1] - v < .05), 'never up, never a jump')
  assert.ok(seen.at(-1) < .1)
  assert.ok(left(10, 1 / 60) > 9.9, 'taken again: full')
  assert.equal(left(0, 1 / 60), 0)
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
    garage: { blade: 0, water: { clock: 12, fired: 0, pressed: false }, gym: 0, fade: [], lift: [], pick: { spots: [25, 75], ready: 0b10, holds: [3, 0], slicks: [[1, 15, [466, 0, 0, 496, 0, 0]]], held: { 1: [4, 1, 2, 1] }, events: [[1, 'oiled']] } } }))))
  assert.equal(picture(true).race.setup.powerUps, true)
  assert.equal(picture(false).race.setup.powerUps, undefined)
  assert.deepEqual(picture(true).garage.pick, { spots: [25, 75], ready: 0b10, holds: [3, 0], slicks: [[1, 15, [466, 0, 0, 496, 0, 0]]], held: { 1: [4, 1, 2, 1] }, events: [[1, 'oiled']] })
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
  const pick = () => made.desk.garageState().pick, { spots, holds } = pick(), spot = spots[holds.indexOf(3)], { course } = made.desk
  const put = (slot, sample) => { const { x, y, z, heading } = course.pose(sample); Object.assign(made.desk.driver(slot).car, { x, y, z, heading, vx: 0, vy: 0 }) }
  const press = use => Object.assign(made.players.get(0), { controls: { ...idleControls, gas: true, use }, inputExpires: Infinity })
  press(false)
  put(0, spot)
  stepRoom(made, tick++)
  assert.equal(pick().held[0][2], 1)
  press(true)
  for (let i = 0; i < 120; i++) stepRoom(made, tick++)
  assert.equal(pick().slicks[0][0], 0, 'poured by the driver')
  // The computer driver takes the next, with the person close behind it.
  for (let i = 0; i < 1300; i++) { put(0, spot + 40); put(1, spot + 80); stepRoom(made, tick++) }
  put(1, spot)
  stepRoom(made, tick++)
  assert.equal(pick().held[1][2], 1)
  put(0, spot - 6)
  for (let i = 0; i < 4; i++) stepRoom(made, tick++)
  assert.equal(pick().held[1][3], 1, 'pouring')
})

test('a driver is told in a few words about every power-up they take or meet, and both lobby choices travel together', () => {
  for (const what of [...powerUpKinds, 'oiled', 'saved']) assert.match(powerUpWords[what], /\S+ \S+/, what)
  assert.equal(Object.keys(powerUpWords).length, powerUpKinds.length + 2)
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
