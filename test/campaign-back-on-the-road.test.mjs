// The campaign's events on raised roads of their own: a car that comes off one is put back on it (src/campaign/on-boards.ts), and a fall neither
// pays nor costs more than it should under that event's rules. Driven by a computer driver. The Garage's are in campaign-garage-layouts.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { beachRace } from '../server/beach-race.ts'
import { gamesRace } from '../server/games-race.ts'
import { gardenRace } from '../server/garden-race.ts'
import { kitchenRace } from '../server/kitchen-race.ts'
import { livingRace } from '../server/living-race.ts'
import { officeRace } from '../server/office-race.ts'
import { supermarketRace } from '../server/supermarket-race.ts'
import { track as shed } from '../src/garage/garage-course.ts'
import { garageCar, garageWorld } from '../src/garage/garage-physics.ts'
import { lidAt } from '../src/supermarket/hazards.ts'
import { eggs } from '../src/campaign/egg.ts'
import { campaignEvent } from '../src/campaign/events.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { roomLayouts } from '../src/campaign/room-layouts.ts'

const still = { left: false, right: false, gas: false, brake: false }
/** Drives as far as this point of the event's road, and there takes the car off it: thrown over the side, or set down on the floor beside it. With no side it drives on. */
function knockedOff(room, event, spot, side, thrown, pace = 1) {
  const game = campaignEvent(room, event, { seed: 3 }), drive = campaignPilot(game, { pace }), { me } = game, { car } = me, { course } = game.race, { n } = course, { x, y, z, heading } = course.pose(spot)
  while (!(game.run.phase === 'running' && (me.sample - spot + n) % n < 8 && car.phase === 'surface' && Math.abs(car.z - z) < 14)) { assert.ok(game.run.phase !== 'done', `${room} ${event}: never came to ${spot}`); game.step(drive()) }
  const out = side * (thrown ? 40 : 95)
  if (side) Object.assign(car, { x: x - Math.sin(heading) * out, y: y + Math.cos(heading) * out, heading, vx: 0, vy: 0, vz: 0, ...(thrown ? { z: z + 20, vx: -Math.sin(heading) * side * 260, vy: Math.cos(heading) * side * 260, vz: 60, phase: 'jump', peak: z + 20, airborneFor: 0 } : { z: 0, phase: 'surface', peak: 0 }) })
  game.run.moments.length = 0
  return { game, drive, hits: () => game.run.moments.filter(name => name === 'grab').length }
}
const turned = angle => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))

/** Where each road is raised. On the Supermarket's moving things (the freezers' lids, the belt) no car is put down, in the race either: there it is put back before them. */
const raised = {
  'bathroom boss': [40, 190, 318, 426], 'supermarket boss': [431, 455, 503], 'supermarket task': [330, 365, 535], 'kitchen task': [434, 594, 642],
  'kitchen boss': [72, 264, 392], 'nursery task': [380, 450, 660], 'beach task': [90, 260, 420],
  'bathroom task': [157, 660], 'garden task': [520, 600], 'garden boss': [240, 1085], 'beach boss': [700, 745, 872],
  // On the rooms' own roads.
  'bedroom race': [360, 754], 'bedroom task': [360], 'bedroom boss': [360, 754], 'nursery race': [450, 790], 'nursery boss': [450],
  'desk race': [300], 'games race': [300], 'living race': [700], 'kitchen race': [900], 'garden race': [240, 700], 'supermarket race': [700], 'bathroom race': [700],
}
for (const [which, spots] of Object.entries(raised)) test(`${which}: a car that comes off the raised road is back on it at once, the right way round`, () => {
  const [room, event] = which.split(' ')
  let falls = 0
  for (const spot of spots) for (const side of [-1, 1]) for (const thrown of [false, true]) {
    const { game, drive, hits } = knockedOff(room, event, spot, side, thrown), { me } = game, { car } = me, { course } = game.race, { n } = course, name = `${spot}, side ${side}, ${thrown ? 'thrown' : 'below'}`, times = me.recovery
    assert.ok(course.pose(spot).z > 5, `${which}: ${spot} is not raised`)
    let waited = 0
    // It may land on the road, or on what that is laid on, and drive on.
    while (me.recovery === times && waited < 4 && !(waited > 1.5 && car.phase === 'surface' && Math.abs(car.z - course.pose(me.sample).z) < 20)) { game.step(drive()); waited += 1 / 120 }
    if (me.recovery === times) { assert.ok(waited < 4, `${name}: left at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}, ${car.z.toFixed(0)}`); continue }
    falls++
    const here = course.pose(me.sample), ahead = (me.sample - spot + n * 1.5) % n - n / 2
    assert.ok(waited < 3.5, `${name}: ${waited.toFixed(1)} s`)
    assert.ok(Math.hypot(car.x - here.x, car.y - here.y, car.z - here.z) < 20 && turned(car.heading - here.heading) < .05, `${name}: not on the road, facing along it`)
    assert.ok(ahead < 9 && ahead > -60, `${name}: put on ${ahead.toFixed(0)} points from there`)
    // Nothing is there to hit it, whatever its driver does.
    const had = hits()
    for (let k = 0; k < 120; k++) game.step(still)
    // It may roll on a slope, but nothing throws it up.
    const over = car.z - course.pose(me.sample).z
    assert.ok(Math.abs(over) < 20, `${name}: ${over.toFixed(0)} over the road`)
    assert.ok(car.phase !== 'crashed' && hits() === had, `${name}: put down in harm's way`)
    assert.ok(hits() <= 1, `${name}: ${hits()} hits for one fall`)
  }
  assert.ok(falls >= spots.length, `only ${falls} falls`)
})

/** The same races as their servers run them. What a race says of itself is what the room is drawn from. */
const servers = {
  'supermarket boss': laid => supermarketRace(3, laid), 'supermarket task': laid => supermarketRace(3, laid),
  'kitchen task': laid => kitchenRace(laid),
  'kitchen boss': laid => kitchenRace(laid),
  'beach task': laid => beachRace(3, laid), 'garden task': laid => gardenRace(laid, 3),
  'garden race': () => gardenRace(undefined, 3), 'desk race': () => officeRace(), 'games race': () => gamesRace(3), 'living race': () => livingRace(3), 'kitchen race': () => kitchenRace(), 'supermarket race': () => supermarketRace(3),
}
test('a room whose car is helped back is drawn from the same things as on its server', () => {
  for (const [which, server] of Object.entries(servers)) {
    const [room, event] = which.split(' '), race = server(roomLayouts[room]?.[event]?.(3))
    race.join(0)
    assert.deepEqual(Object.keys(campaignEvent(room, event, { seed: 3 }).race.garageState()).sort(), Object.keys(race.garageState()).sort(), which)
  }
})

for (const [room, spots] of [['bathroom', [40, 190, 318, 426]], ['supermarket', [431, 443, 455]]]) test(`${room} boss: what comes after the car has it while it is down, and is not where it is put back`, () => {
  let had = 0
  for (const spot of spots) for (const thrown of [false, true]) for (const pace of [1, .7]) {
    const { game, drive, hits } = knockedOff(room, 'boss', spot, 1, thrown, pace), { me, rule } = game, never = knockedOff(room, 'boss', spot, 0, false, pace), times = me.recovery, name = `${spot}, ${thrown ? 'thrown' : 'below'}, pace ${pace}`
    const gap = ({ race, rule, me }) => { const { n, length } = race.course, at = rule.threat(); return ((me.sample - race.course.locate(at.x, at.y, at.z).sample + n * 1.5) % n - n / 2) * length / n }
    const done = rule.done()
    for (let k = 0; k < 4 * 120; k++) {
      game.step(drive())
      // Lying under the road: there is another stretch of it down there, that may be further on.
      if (me.own.fell !== undefined) assert.ok(rule.done() < done + .05, `${name}: further on for having fallen`)
      if (me.recovery === times + 1) { assert.ok(gap(game) > 70, `${name}: ${gap(game).toFixed(0)} behind it`); break }
    }
    const before = hits()
    had += before
    // Two seconds to be off, and no farther from it than if it had stayed on.
    for (let k = 0; k < 240; k++) game.step(drive())
    assert.equal(hits(), before, `${name}: caught again as it was put back`)
    while (never.game.run.phase !== 'done' && never.game.run.time < game.run.time) never.game.step(never.drive())
    if (me.recovery > times && !hits()) assert.ok(rule.done() < never.game.rule.done(), `${name}: further on than if it had stayed on`)
  }
  // Going over the side shakes nothing off: a slow driver, with it close behind, may well be had down there.
  assert.ok(had > 0)
})

test('special delivery: a fall costs the egg one crack at the most, and no time is given back', () => {
  const { game, drive, hits } = knockedOff('kitchen', 'task', 434, 1, true), clock = game.rule.clock()
  let waited = 0
  while (!game.me.recovery && waited < 4) { game.step(drive()); waited += 1 / 120 }
  assert.equal(game.me.recovery, 1)
  for (let k = 0; k < 120; k++) { game.step(drive()); waited += 1 / 120 }
  // Thrown from as high as that it lands hard enough to crack.
  assert.equal(hits(), 1)
  assert.ok(Math.abs(clock - game.rule.clock() - waited) < .02)
  assert.ok(eggs.clock - game.rule.clock() > waited)
})

test('special delivery: once the egg is on the floor the car stays by it', () => {
  const { game } = knockedOff('kitchen', 'task', 594, 0), { car } = game.me
  // Three cracks, and then down off the board.
  for (let k = 0; k < 3; k++) { for (let i = 0; i < 1.1 * 120; i++) game.step(still); game.rule.step([[0, 'wood', 900]]) }
  assert.equal(game.rule.egg().state, 'broken')
  const { x, y, heading } = game.race.course.pose(594)
  Object.assign(car, { x: x - Math.sin(heading) * 95, y: y + Math.cos(heading) * 95, z: 0, vx: 0, vy: 0, vz: 0, phase: 'surface', peak: 0 })
  while (game.run.phase !== 'done') game.step(still)
  assert.equal(game.me.recovery, 0)
  assert.equal(game.run.result.stars, 0)
})

test('the shopping list: a fall takes nothing back, and crosses nothing off', () => {
  for (const spot of [330, 535]) for (const side of [-1, 1]) {
    const { game, drive } = knockedOff('supermarket', 'task', spot, side, false), { taken } = game.run, has = game.pickups.map(pickup => pickup.taken), clock = game.run.clock
    assert.ok(taken > 0)
    let waited = 0
    while (!game.me.recovery && waited < 4) { game.step(drive()); waited += 1 / 120 }
    assert.equal(game.me.recovery, 1)
    assert.equal(game.run.moments.filter(name => name === 'dud').length, 0)
    has.forEach((had, i) => assert.ok(!had || game.pickups[i].taken))
    assert.ok(game.run.clock < clock - waited + .02)
  }
})

test('the Garage’s race: a rival jammed on the mower’s handle is put back, and does not keep the blade going for everybody else', () => {
  const game = campaignEvent('garage', 'race', { seed: 8 }), drive = campaignPilot(game)
  while (game.run.phase !== 'done' && game.run.time < 240) game.step(drive())
  assert.equal(game.run.phase, 'done')
  assert.ok(game.me.recovery < 3, `put back ${game.me.recovery} times`)
})

/** The campaign's Garage race with the player's car jammed on the mower's handle, and driven like this from then on. */
function onTheHandle(controls, seconds) {
  const game = campaignEvent('garage', 'race', { seed: 3 }), { me } = game, { car } = me, { course } = game.race, { trigger } = shed.spinner, world = garageWorld(shed), gas = { ...still, gas: true }
  while (game.run.phase !== 'running') game.step(gas)
  assert.equal(me.recovery, 0, 'the countdown does not count')
  const p = course.pose(course.locate(-1000, trigger.y, 0).sample)
  Object.assign(car, garageCar(world, p.x, p.y, p.heading, p.z))
  for (let k = 0; k < 30; k++) game.step(gas)
  Object.assign(car, garageCar(world, 542, trigger.y, 0, 0), { z: 0 })
  const puts = []
  for (let k = 0; k < seconds * 120; k++) {
    const { recovery, sample } = me
    game.step({ ...still, ...controls(k) })
    if (me.recovery !== recovery) puts.push({ after: k / 120, by: me.recovery - recovery, on: me.sample - sample, facing: turned(car.heading - course.pose(me.sample).heading), fast: Math.hypot(car.vx, car.vy) })
  }
  return puts
}

test('the Garage’s race: the player’s jammed car is put back as in the Garage’s race online, once, and not on', () => {
  const [put, ...more] = onTheHandle(() => ({ gas: true }), 5)
  assert.ok(put.after > 2.5 && put.after < 4.5, `after ${put.after} s`)
  assert.ok(put.on < 1 && put.facing < .05 && put.fast < 1, JSON.stringify(put))
  assert.deepEqual(more, [])
})

test('the Garage’s race: nobody is put back who stands still, brakes, backs up, or pauses between goes', () => {
  const ways = { parked: () => ({}), 'on the brake': () => ({ brake: true }), 'on both pedals': () => ({ gas: true, brake: true }), 'having a go and thinking about it': k => ({ gas: k % 360 < 240 }) }
  for (const [name, controls] of Object.entries(ways)) assert.deepEqual(onTheHandle(controls, 12), [], name)
})

test('the honey: coming down further on, off the terrace, is no fall', () => {
  const game = campaignEvent('garden', 'task', { seed: 3 }), drive = campaignPilot(game), { me, rule } = game, { car } = me
  let most = 0, before = 'surface'
  while (game.run.phase !== 'done') {
    game.step(drive())
    if (car.phase === 'surface' && before !== 'surface') most = Math.max(most, rule.done())
    before = car.phase
    assert.equal(me.own.fell, undefined, `${me.sample.toFixed(0)}: taken for fallen`)
  }
  assert.ok(most > .6)
  assert.deepEqual([me.recovery, game.run.result.stars], [0, 3])
})

test('the shopping list: no freezer lid opens under a car that has just been put back before them', () => {
  for (const wait of [0, 1, 2, 3]) {
    const { game } = knockedOff('supermarket', 'task', 484, 1, false), { me, race } = game
    // Whenever it falls in the lids' round.
    for (let k = 0; k < wait * 120; k++) { game.step(still); if (me.recovery) break }
    while (!me.recovery) game.step(still)
    const up = () => { const [time, lid] = race.garageState().supermarket; return lid >= 0 && lidAt(time).open > 0 ? lid : -1 }
    let opened = 0
    for (let k = 0; k < 3.9 * 120; k++) { game.step(still); if (up() >= 0) opened++ }
    assert.equal(opened, 0)
    // And then they go on as before.
    for (let k = 0; k < 8.2 * 120; k++) { game.step(still); if (up() >= 0) opened++ }
    assert.ok(opened > 0)
  }
})
