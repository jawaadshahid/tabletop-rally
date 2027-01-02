// The campaign in rough: the house and its doors, and each event played by a computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import { dishPose } from '../src/campaign/crockery.ts'
import { lavaRules } from '../src/campaign/lava-boss.ts'
import { burnerAt } from '../src/kitchen/hazards.ts'
import { kitchen, kitchenSession } from '../src/kitchen/kitchen-course.ts'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { awakeBaby, lightSleep } from '../src/campaign/awake-baby.ts'
import { babyBoss, babyRules, overRing } from '../src/campaign/baby-boss.ts'
import { cribGate, gateAt } from '../src/nursery/crib-gate.ts'
import { pace, saving, sharpness, tooSlowSaving } from '../src/campaign/care.ts'
import { campaignEvent, onBed, rules } from '../src/campaign/events.ts'
import { covered, giantRules, leavingAt } from '../src/campaign/giant.ts'
import { bedroom } from '../src/bedroom/bedroom-course.ts'
import { foldAt, thrownOpen } from '../src/bedroom/sleeper.ts'
import { eventIds, hidesTicket, ticketsFound, tripOpen, trips, helpAfter, helped, hourNow, lostTitle, mergeProgress, nineHome, nothingYet, openRooms, readProgress, record, rooms, starsIn } from '../src/campaign/house.ts'
import { closeCall, justMissed, lastMoment, narrowEscapes, nearMiss } from '../src/campaign/near-miss.ts'
import { acts, lastScene, lastStraight, straight } from '../src/campaign/last-straight.ts'
import { openingRace } from '../src/campaign/opening.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { pawNear, pounceReach, rounds } from '../src/campaign/cat-boss.ts'
import { den, feed } from '../src/campaign/layouts.ts'
import { onPaper, paper, paperLength, paperTurn } from '../src/campaign/paper-feed.ts'
import { furGap } from '../src/office/cat.ts'
import { bandRules, tuneFor } from '../src/campaign/car-band.ts'
import { hockeyRules, rink } from '../src/campaign/hockey.ts'
import { invaderRules, invaders, waves } from '../src/campaign/arcade/invaders.ts'
import { racer, racerRules } from '../src/campaign/arcade/racer.ts'
import { field, middle } from '../src/campaign/arcade/screen.ts'
import { asSeen, squareView } from '../src/campaign/square-view.ts'
import { aimHeading } from '../src/drive-stick.ts'
import { cloth, poolRules } from '../src/campaign/pool-boss.ts'
import { missing, pieces } from '../src/campaign/torn-photo.ts'
import { captions } from '../src/campaign/captions.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { strip, toldAs } from '../src/campaign/strips.ts'
import { handAt } from '../src/nursery/baby.ts'
import { babyRig, boneNames } from '../src/nursery/baby-rig.ts'
import { nursery } from '../src/nursery/nursery-course.ts'
import { living } from '../src/living/living-course.ts'
import { cameraPitch, groundScale } from '../src/isometric.ts'

/** Half the mower's width over its wheels, as in real-mower.ts, which only a browser can load. */
const mowerHalf = 165
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8'), idle = { left: false, right: false, gas: false, brake: false }
function play(room, event, driver = {}, options = { seed: 3 }) {
  const game = campaignEvent(room, event, options), drive = campaignPilot(game, driver), moments = []
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) { game.step(drive()); moments.push(...game.run.moments.splice(0)) }
  assert.equal(game.run.phase, 'done', room + ' ' + event)
  return { game, run: game.run, stars: game.run.result.stars, moments }
}

test('the opening is a race until the mower comes, for every kind of driver', () => {
  for (const pace of [1, .85, .65]) {
    const game = openingRace(), { run, me } = game, mind = aiDriver(game.race.course, 4, pace), moments = []
    for (let k = 0; k < 120 * 120 && run.phase !== 'done'; k++) { game.step(mind.drive(me)); moments.push(...run.moments.splice(0)) }
    assert.deepEqual([run.phase, moments], ['done', ['beep', 'beep', 'go', 'mower']])
    assert.ok(run.time > 25 && run.time < 60, run.time.toFixed(0) + ' s')
  }
})

test('Ace is behind Nine all the way down the last straight, however Nine is driven, and from the mirror to the white he is never level with Nine nor past', () => {
  const flat = { left: false, right: false, gas: true, brake: false }, weaves = (every, hard) => k => ({ ...flat, steering: hard * Math.sign(Math.sin(k / every)) })
  const styles = { 'flat out': () => flat, 'on the boost': () => ({ ...flat, boost: true }), parked: () => ({ ...idle, brake: true }), 'not touching anything': () => idle, 'into the grass': () => ({ ...flat, steering: 1 }), 'into the other side': () => ({ ...flat, steering: -1 }), weaving: weaves(40, .6), 'weaving slowly': weaves(160, .3), 'stop and go': k => k % 240 < 120 ? flat : { ...idle, brake: true } }
  // And at random, over several seeds.
  for (let seed = 1; seed <= 12; seed++) { let value = seed * 7919, now = flat; styles['seed ' + seed] = k => { if (k % 30 === 0) { value = value * 16807 % 2147483647; now = { left: false, right: false, gas: value % 5 > 0, brake: value % 7 === 0, boost: value % 3 === 0, steering: value % 200 / 100 - 1 } } return now } }
  for (const [name, style] of Object.entries(styles)) for (const rate of [60, 24]) {
    const tale = lastStraight(), { run, car } = tale, moments = []
    let seconds = 0, closest = Infinity, last = { ...run.ace }
    for (let k = 0; seconds < 60 && run.phase !== 'done'; seconds += 1 / rate, k++) {
      tale.step(1 / rate, style(Math.floor(seconds * 120)))
      moments.push(...run.moments.splice(0))
      const { ace, mower, s } = run, nine = tale.now() ?? car, ahead = ace.x - nine.x
      if (run.phase === 'driving') { closest = Math.min(closest, car.x - mower); assert.ok(Math.abs(car.y) < straight.half) }
      if (run.phase === 'done') break
      // Right through the last scene as well: that he drove past is for the Games Room's television to show.
      assert.ok(ahead < -60, `${name}: Ace is ${ahead.toFixed(0)} ahead at ${s.toFixed(1)} s of the ${run.phase}`)
      // Nor do any of the three go through each other, and nobody jumps.
      assert.ok(Math.abs(ahead) > 52 || Math.abs(ace.y - nine.y) > 34, `${name}: ${ahead.toFixed(0)}, ${(ace.y - nine.y).toFixed(0)}`)
      assert.ok((run.phase === 'scene' || ace.x > mower + 20) && Math.abs(ace.y) < straight.half - 16, name)
      assert.ok(Math.hypot(ace.x - last.x, ace.y - last.y) < 900 / rate + 4, `${name}: ${Math.hypot(ace.x - last.x, ace.y - last.y).toFixed(0)} in one picture`)
      assert.ok(mower < straight.little.x - 60, name + ': it has not reached the small car')
      last = { ...ace }
    }
    assert.deepEqual([run.phase, moments], ['done', ['turns']], name)
    assert.ok(closest >= straight.spares - 1 && seconds < 40, `${name}: ${closest.toFixed(0)} units, ${seconds.toFixed(0)} s`)
    assert.ok(run.ace.x < straight.little.x - 200, name + ': he never got as far as the small car')
    assert.ok(tale.now().x < straight.stops && tale.now().x > straight.little.x + 60, name + ': and Nine is on the way back')
  }
  // It comes into the scene from wherever they were, without a jump.
  const from = { nine: { x: 3005, y: -60, z: 0, heading: .2 }, ace: { x: 2880, y: 44, z: 0, heading: 0 }, mower: 2700 }, { nine, ace, mower } = lastScene(from, 0)
  assert.deepEqual([nine.x, nine.y, nine.heading, ace.x, ace.y, mower], [3005, -60, .2, 2880, 44, 2700])
})

test('the last scene is a short one, with the line, the mirror and the turn in that order, and Ace is nowhere in it', () => {
  assert.ok(acts.line < acts.mirror && acts.mirror < acts.turns && acts.turns < acts.white && acts.white < acts.over && acts.over < 8)
  const page = read('../src/campaign/opening-page.ts')
  assert.match(page, /\[\.1, acts\.mirror, 'There’s the line\. I’ve won!'\], \[acts\.mirror \+ \.1, acts\.turns, 'Wait\. In the mirror…'\], \[acts\.turns \+ \.15, acts\.white, 'Hold on, little one!'\]/)
  // All of it is drawn once behind the loading screen, the small car, the mirror's view and the turn with it.
  assert.match(page.split('ready()\n')[0], /\[straight\.scene, \.5\], \[straight\.scene, 2\.4\], \[straight\.scene, 4\.2\]/)
  // It is the player's own car, in its own paint, and Ace is not drawn from when the last scene begins.
  assert.match(page, /\[\.\.\.cars, savedCar\(\)\]/)
  assert.match(page, /const ace = told \? undefined : tale\.ace/)
  assert.match(page, /draw\(inField\(\{ \.\.\.at, x: at\.x \+ 100 \}\), \[told && s < acts\.turns \? undefined : inField\(at\), ace && inField\(ace\), undefined/)
})

test('the house starts in the Bedroom, and each door opens on the boss of the room before it, beaten', () => {
  const progress = nothingYet()
  assert.deepEqual(openRooms(progress).map(room => room.id), ['bedroom'])
  assert.equal(hourNow(progress), 7)
  assert.equal(rooms.length, 9)
  rooms.forEach((room, i) => {
    assert.equal(openRooms(progress).length, i + 1, room.name)
    assert.equal(hourNow(progress), room.hour)
    assert.deepEqual([record(progress, room.id, 'race', 3), record(progress, room.id, 'task', 3), record(progress, room.id, 'boss', 0)], [false, false, false], 'stars do not open a door, and nor does losing to the boss')
    assert.equal(record(progress, room.id, 'boss', 1), i < 8)
    assert.equal(nineHome(progress), i === 8)
  })
  assert.equal(hourNow(progress), 17, 'after the mowing')
  // A worse try never takes a star away.
  record(progress, 'bedroom', 'race', 1)
  assert.equal(starsIn(progress, 'bedroom'), 7)
})

test('three losses in a row bring help, a win ends it, and what is saved is read back with anything strange left out', () => {
  const progress = nothingYet()
  for (let i = 0; i < helpAfter; i++) { assert.equal(helped(progress, 'nursery', 'boss'), false); record(progress, 'nursery', 'boss', 0) }
  assert.ok(helped(progress, 'nursery', 'boss') && !helped(progress, 'bedroom', 'boss'))
  assert.deepEqual(readProgress(JSON.stringify(progress)), progress)
  record(progress, 'nursery', 'boss', 1)
  assert.equal(helped(progress, 'nursery', 'boss'), false)
  assert.deepEqual(readProgress('{"stars":{"bedroom/race":3,"bedroom/boss":9,"loft/race":2,"desk/task":"3"},"seen":["opening",4,"opening"],"lost":{"bedroom/task":-1}}'), { stars: { 'bedroom/race': 3 }, lost: {}, seen: ['opening'] })
  for (const bad of [null, 'not json', '[]', '7', 'null']) assert.deepEqual(readProgress(bad), nothingYet())
})

test('progress from two devices is made into one, the same whichever way round, with nothing lost', () => {
  const phone = { stars: { 'bedroom/race': 3, 'bedroom/task': 1 }, lost: { 'bedroom/boss': 2 }, seen: ['opening', 'bedroom/open'] }
  const laptop = { stars: { 'bedroom/race': 1, 'bedroom/boss': 2 }, lost: { 'nursery/race': 1 }, seen: ['opening'] }
  const both = mergeProgress(phone, laptop)
  assert.deepEqual(both, { stars: { 'bedroom/race': 3, 'bedroom/task': 1, 'bedroom/boss': 2 }, lost: { 'nursery/race': 1 }, seen: ['bedroom/open', 'opening'] })
  assert.deepEqual(mergeProgress(laptop, phone), both)
  assert.deepEqual(mergeProgress(both, phone), both)
  assert.deepEqual(readProgress(JSON.stringify(both)), both)
  // Everything won and seen still fits in what the profile service accepts in one request (server/profiles.ts).
  const everything = nothingYet()
  for (const room of rooms) for (const event of eventIds) everything.stars[room.id + '/' + event] = 3
  for (const trip of trips) for (const event of eventIds) everything.stars[trip.id + '/' + event] = 3
  everything.seen = [...Object.keys(captions), 'ace/left', 'ace/fetched', ...rooms.map(({ id }) => 'ticket/' + id), ...pieces.map((_, i) => 'photo/' + i), ...[...rooms, ...trips].flatMap(room => ['open', 'race', 'task', 'boss', 'end'].map(part => room.id + '/' + part))]
  everything.seen = [...new Set(everything.seen)]
  assert.ok(JSON.stringify(everything).length < 1900, JSON.stringify(everything).length + ' characters')
})

test('races: in every room a quick driver beats the rival and Ace, and a slow one still finishes with a star', () => {
  for (const { id: room } of [...rooms, ...trips]) {
    const quick = play(room, 'race'), slow = play(room, 'race', { pace: .72 })
    assert.equal(quick.stars, 3, room)
    assert.equal(slow.stars, 1, room)
    assert.ok(quick.run.time > 85 && quick.run.time < 175, room + ' ' + quick.run.time.toFixed(0) + ' s')
    assert.deepEqual(quick.moments.slice(0, 3), ['beep', 'beep', 'go'])
  }
})

test('tasks: steering for each thing wins all of them, and driving down the middle is not enough', () => {
  for (const [room, { stars, count }] of [['nursery', rules.bubbles], ['desk', rules.photos], ['supermarket', rules.shopping], ['beach', rules.shells]]) {
    const good = play(room, 'task'), lazy = play(room, 'task', { careless: true })
    assert.deepEqual([good.stars, good.run.taken], [3, count], room)
    assert.ok(lazy.stars === 0 && lazy.run.taken < stars[0], room + ' ' + lazy.run.taken)
  }
  // Each shell adds time, two are lit at once, and taking the further one gives the nearer one up.
  const game = campaignEvent('beach', 'task'), { run, pickups, me } = game
  while (run.phase === 'countdown') game.step(idle)
  assert.deepEqual(pickups.map(({ shown }) => shown).slice(0, 4), [true, true, false, false])
  const { x, y, z } = pickups[1], before = run.clock
  Object.assign(me.car, { x, y, z })
  game.step(idle)
  assert.deepEqual([run.taken, pickups[0].taken, pickups[0].shown, pickups[2].shown, pickups[3].shown], [1, false, false, true, true])
  assert.ok(Math.abs(run.clock - before - 2 * rules.shells.each) < .02)
})

test('the baby: a driver who dodges its toys and digs up its dummy wins, one who holds the middle never leaves the crib behind', () => {
  for (const [seed, pace] of [[1, 1], [2, 1], [3, .87], [4, .87]]) {
    const won = play('nursery', 'boss', { pace }, { seed })
    assert.deepEqual([won.stars, won.run.grabs, won.game.tot.stage], [3, 0, 'out'], `seed ${seed}: ${won.line}`)
    assert.ok(won.run.time < 125, won.run.time.toFixed(0) + ' s')
  }
  const held = play('nursery', 'boss', { pace: .78, careless: true })
  assert.deepEqual([held.stars, held.run.grabs], [0, rules.baby.grabs + 1])
  assert.equal(play('nursery', 'boss', {}, { help: true }).stars, 2, 'help costs the third star')
})

/** The boss, driven as far as this stage by somebody who knows how. */
function upTo(stage, seed = 1) {
  const game = campaignEvent('nursery', 'boss', { seed }), drive = campaignPilot(game)
  for (let k = 0; k < 120 * 160 && game.tot.stage !== stage; k++) game.step(drive())
  assert.equal(game.tot.stage, stage)
  return { game, drive }
}

test('the baby on the loose: both scenes hold the race still and can be skipped, and the crib is empty after the first', () => {
  const { game, drive } = upTo('freeing'), { tot, run, me } = game, time = run.time, { x, y } = me.car
  assert.equal(me.laps, 0, 'before the last lap')
  for (let k = 0; k < 120 * 5; k++) game.step(idle)
  assert.deepEqual([run.time, me.car.x, me.car.y, tot.scene], [time, x, y, true])
  assert.ok(tot.shot() && tot.side() === 1, 'the side of the crib is down')
  tot.skip()
  assert.deepEqual([tot.stage, tot.shot(), tot.baby()], ['loose', undefined, undefined])
  while (tot.stage === 'loose') { game.step(drive()); assert.equal(handAt(nursery.hazards.baby, game.hazards.nursery.baby(), game.hazards.nursery.clock.time), undefined) }
  assert.deepEqual([tot.stage, me.laps], ['trapped', 1])
  for (let k = 0; k < 120; k++) game.step(idle)
  tot.skip()
  assert.equal(tot.stage, 'pit')
})

test('the loose baby goes over what is in its way, not through it, and keeps its mouth shut round its dummy', () => {
  const metre = 545, walls = nursery.shapes.filter(s => s.k === 'box' && /^(Low wall|Edge block|Foam wall|Mattress)$/.test(s.n)), limbs = ['handL', 'handR', 'foreArmL', 'foreArmR', 'shinL', 'shinR', 'footL', 'footR', 'head'].map(name => boneNames.indexOf(name))
  const inside = (b, x, y, z) => { const dx = x - b.x, dy = y - b.y, c = Math.cos(b.heading), s = Math.sin(b.heading); return z > b.z0 && z < b.z1 && Math.abs(dx * c + dy * s) < b.halfX && Math.abs(dy * c - dx * s) < b.halfY }
  const { game, drive } = upTo('freeing'), { tot } = game, seen = new Set(), sucking = { n: 0 }
  let rig, whose, was, before
  for (let k = 0; game.run.phase !== 'done'; k++) {
    game.step(drive())
    const loose = tot.baby()
    if (k % 4 || !loose) { if (!loose) was = undefined; continue }
    if (whose !== loose.life) { whose = loose.life; rig = babyRig(loose.spec, whose); was = undefined }
    const { at, turn } = rig.at(loose.time, game.me.car), blocks = tot.things().filter(t => t.kind === 'block' && t.size && !t.tilt).map(t => ({ ...t, z0: t.z, z1: t.z + 62, halfX: 31, halfY: 31 }))
    seen.add(tot.stage)
    if (tot.stage === 'freeing' || tot.stage === 'pit') for (const i of limbs) {
      const [x, y, z] = [at[i][0] * metre, -at[i][1] * metre, at[i][2] * metre + loose.lift]
      assert.ok(z > 6, `${boneNames[i]} in the floor, ${tot.stage}`)
      for (const b of [...walls, ...blocks]) assert.ok(!inside(b, x, y, z), `${boneNames[i]} in a ${b.n ?? 'block'} at ${[x, y, z].map(Math.round)}, ${tot.stage}`)
    }
    if (was && before === tot.stage && tot.stage === 'freeing') for (const i of limbs) assert.ok(Math.hypot(...at[i].map((v, j) => v - was[i][j])) * 30 < 4, `${boneNames[i]} jumps`)
    was = at
    before = tot.stage
    if (loose.dummy && loose.time - whose.sucks > .2) {
      // Shut, its jaw is .15 rad up from how it is modelled.
      const [jaw, head] = ['jaw', 'head'].map(name => turn[boneNames.indexOf(name)])
      assert.ok(Math.abs(2 * Math.acos(Math.min(1, Math.abs(jaw.reduce((sum, v, i) => sum + v * head[i], 0)))) - .15) < 1e-3)
      sucking.n++
    }
  }
  assert.ok(seen.has('freeing') && seen.has('pit') && sucking.n > 20)
})

test('no foot of the loose baby flicks: not as it goes from sitting to lying down, nor as it crawls', () => {
  const { game, drive } = upTo('freeing'), { tot } = game, legs = ['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'].map(name => boneNames.indexOf(name)), seen = new Set()
  let rig, whose, was, before
  for (let k = 0; game.run.phase !== 'done'; k++) {
    game.step(drive())
    const loose = tot.baby()
    if (k % 2 || !loose) { if (!loose) was = undefined; continue }
    if (whose !== loose.life) { whose = loose.life; rig = babyRig(loose.spec, whose); was = undefined }
    const { at, turn } = rig.at(loose.time, game.me.car)
    // Its climb over the side of the crib is a scene of its own.
    if (was && before === tot.stage && tot.stage !== 'freeing') for (const i of legs) {
      const turned = 2 * Math.acos(Math.min(1, Math.abs(turn[i].reduce((sum, v, j) => sum + v * was.turn[i][j], 0)))) * 180 / Math.PI, moved = Math.hypot(...at[i].map((v, j) => v - was.at[i][j]))
      assert.ok(turned < 20 && moved < .03, `${boneNames[i]}: ${turned.toFixed(0)} degrees and ${(moved * 1000).toFixed(0)} mm in a sixtieth of a second, ${tot.stage}`)
      seen.add(tot.stage)
    }
    was = { at, turn }
    before = tot.stage
  }
  assert.ok(seen.has('pit') && seen.has('asleep'))
})

test('Ace lets the baby out: he hits the side of the crib before it moves, it is down before the baby stirs, and he goes out through the gap', () => {
  const { game: { tot } } = upTo('freeing'), bars = -671.7, ace = () => tot.extras()[2]
  let hit, dropped, stirred, left, pace = 0, before = ace()
  for (let t = 0; t < babyRules.climb.turns - .05; t += 1 / 120) {
    tot.film()
    const now = ace(), nose = now.y + 19, { life, time, place } = tot.baby(), { act } = life.actAt(time), baby = act.kind === 'crawl' ? place : act.a
    assert.ok(Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z) < 8, `he jumps at ${t.toFixed(2)} s`)
    if (hit === undefined && tot.knock()) { hit = t; assert.ok(bars - nose > 0 && bars - nose < 12, 'his nose is at the bars: ' + nose.toFixed(0)); assert.ok(pace > 300, 'at a run: ' + pace.toFixed(0)) }
    pace = Math.hypot(now.x - before.x, now.y - before.y) * 120
    if (hit === undefined) assert.equal(tot.side(), 0, 'nothing moves until he hits it')
    if (dropped === undefined && tot.side() === 1) dropped = t
    if (dropped === undefined) assert.ok(nose < bars, 'he is behind the bars while they are up')
    if (left === undefined && now.y > bars) left = t
    if (stirred === undefined && act.kind === 'crawl') stirred = t
    assert.ok(Math.hypot(now.x - baby.x, now.y - baby.y) > 100, 'clear of the baby')
    before = now
  }
  assert.ok(hit > 2 && hit < dropped && dropped < left && dropped < stirred, [hit, dropped, left, stirred].join(', '))
})

test('the side of the crib swings open about its foot: it starts at the hit, goes all the way down, bounces, and passes through nothing on its way', () => {
  const { game: { tot } } = upTo('freeing'), { hit, drops, takes } = babyRules.gate, { post, shorter, bar, foot, fold } = cribGate, all = Math.PI, open = []
  for (let t = 1 / 120; t < babyRules.climb.turns; t += 1 / 120) { tot.film(); open.push({ t, by: tot.side() * all + tot.knock() }) }
  const during = (from, to) => open.filter(({ t }) => t > from && t < to).map(({ by }) => by)
  assert.ok(during(0, hit - .02).every(by => by === 0))
  assert.ok(Math.max(...during(hit, drops)) > .15, 'it gives way at the hit')
  assert.ok(Math.min(...during(drops + takes + .03, drops + takes + .2)) < all - .15, 'it bounces')
  assert.ok(during(drops + takes + .55, 99).every(by => by === all), 'and then hangs still')
  // Its bars, as rows of spots, against the bed it stands on and everything by the road outside. The bed ends where its frame does.
  const x0 = post - (post + 226.2) * shorter - bar, x1 = 490, solid = nursery.shapes.filter(({ k, n, x, halfX, y }) => k === 'box' && /^(Low wall|Brick|Edge block|Slide)/.test(n) && Math.abs(y + 523) < 150 && x + Math.max(halfX, 16) > x0 - 20 && x - halfX < x1)
  assert.ok(solid.length > 20)
  const inside = (box, x, y, z) => { const c = Math.cos(box.heading), s = Math.sin(box.heading), dx = x - box.x, dy = y - box.y; return z < box.z1 && z > box.z0 && Math.abs(dx * c + dy * s) < box.halfX && Math.abs(dy * c - dx * s) < box.halfY }
  const turned = ({ y, z, by }, out, up) => ({ y: y + out * Math.cos(by) + up * Math.sin(by), z: z + up * Math.cos(by) - out * Math.sin(by) })
  for (const by of [...Array.from({ length: 200 }, (_, k) => k / 199 * all), ...during(hit, 99)]) {
    const { lower, upper } = gateAt(by), spots = []
    for (let up = 0; up <= 1; up += .1) for (const side of [-bar, bar]) spots.push(turned(lower, cribGate.y - foot.y + side, (fold - foot.z) * up), turned(upper, side, (cribGate.top - fold) * up))
    for (const { y, z } of spots) {
      if (by > .5) assert.ok(!(y < -664.9 && z < 160), `in the mattress at ${by.toFixed(2)}: ${y.toFixed(0)}, ${z.toFixed(0)}`)
      for (let x = x0; x <= x1; x += 8) { const box = solid.find(box => inside(box, x, y, z)); assert.ok(!box, `in the ${box?.n} at ${by.toFixed(2)}: ${x.toFixed(0)}, ${y.toFixed(0)}, ${z.toFixed(0)}`) }
    }
  }
  // Down, it is no higher than the mattress, for the baby and Ace to get over it.
  const { lower, upper } = gateAt(all)
  assert.ok(upper.z + cribGate.top - fold < 163.5 && lower.z < 163.5)
})

test('the ball pit: one touch ends it, there is no way out while the baby is awake, and the dummy is one of the last two of the second lot of rings', () => {
  // Standing still is no way to hide, and moves no balls.
  const { game } = upTo('pit')
  for (let k = 0; k < 120 * 25 && game.run.phase !== 'done'; k++) game.step(idle)
  assert.deepEqual([game.run.result.stars, game.tot.stage], [0, 'caught'])
  // Straight for the way out: it is held in, and so is a car that has been put down outside.
  const { game: shut } = upTo('pit'), { car } = shut.me, { exit, buried: lots } = babyRules, out = shut.race.course.pose(exit)
  let furthest = -Infinity
  for (let k = 0; k < 120 * 3 && shut.tot.stage === 'pit'; k++) {
    if (!(k % 60)) Object.assign(car, { x: out.x - Math.cos(out.heading) * 70, y: out.y - Math.sin(out.heading) * 70, heading: out.heading, vx: 500 * Math.cos(out.heading), vy: 500 * Math.sin(out.heading) })
    shut.step({ ...idle, gas: true })
    furthest = Math.max(furthest, (car.x - out.x) * Math.cos(out.heading) + (car.y - out.y) * Math.sin(out.heading))
  }
  assert.ok(furthest < -20, 'got to ' + furthest.toFixed(0))
  for (const seed of [1, 2]) {
    const { game: dig, drive } = upTo('pit', seed), [first, second] = lots, shown = () => dig.tot.marks().filter(({ tone }) => tone === 'dig').map(({ x, y }) => x + ',' + y), toys = new Set()
    let found = 0, dummy
    while (dig.tot.stage === 'pit') { 
      dig.step(drive())
      if (dig.run.moments.splice(0).includes('take')) { found++; if (/^Give/.test(dig.tot.hud())) dummy = found }
      for (const { kind } of dig.tot.things()) if (!/block|ball|dummy/.test(kind)) toys.add(kind)
      const rings = shown()
      if (found < first.length) assert.ok(rings.every(ring => first.some(spot => spot.join() === ring)), 'no more rings until the first lot is done')
      else assert.ok(rings.every(ring => second.some(spot => spot.join() === ring)))
      if (/^Find/.test(dig.tot.hud())) assert.ok(dig.tot.hud().includes(`${found} dug up`))
    }
    assert.equal(dig.tot.stage, 'asleep')
    assert.equal(dummy, first.length + second.length - seed % 2)
    assert.ok(toys.size >= 5, [...toys].join())
    assert.ok(dig.tot.baby().dummy)
    // A driver who has the dummy and then just waits is not caught: the baby takes the dummy when it gets there.
    const { game: wait, drive: digging } = upTo('pit', seed)
    while (wait.tot.stage === 'pit' && !/Give the baby/.test(wait.tot.hud())) wait.step(digging())
    for (let k = 0; k < 120 * 30 && wait.tot.stage === 'pit'; k++) wait.step({ ...idle, brake: true })
    assert.equal(wait.tot.stage, 'asleep')
  }
  const { pit } = nursery.hazards
  const all = lots.flat(), baby = upTo('pit').game.tot.baby().place
  for (const [x, y] of all) {
    assert.ok(Math.hypot(x - pit.x, y - pit.y) < pit.radius - babyRules.digs - 25, x + ',' + y + ' is at the wall')
    assert.ok(Math.hypot(x - baby.x, y - baby.y) > 130, x + ',' + y + ' is under the baby')
    for (const [u, v] of all) assert.ok(u === x && v === y || Math.hypot(x - u, y - v) > 2.14 * babyRules.digs, 'no two touch')
  }
})

test('the ball pit: any of the car over any of a ring has up what is there, the first time, whatever way it crosses and however fast', () => {
  const { digs, buried, seen } = babyRules, { pit } = nursery.hazards, still = { napping: () => false, lull: () => undefined, sides: [{ side: 'front', sample: 100 }], strikes: () => 0, allowed: 3, strike() {}, moment() {}, say() {} }
  // The bubble task's race moves the car through the balls; the boss's rules are begun again for each crossing.
  let game, used = 0, crossed = 0, grazed = 0, missed = 0
  for (const [x, y] of buried.flat()) for (const way of [.2, 1.7, 3.3, 5]) for (const off of [-76, -66, -45, -20, 0, 20, 45, 66, 76]) for (const [speed, boost] of [[170, false], [400, false], [650, true]]) {
    if (!(used++ % 40)) { game = campaignEvent('nursery', 'task'); while (game.run.phase === 'countdown') game.step(idle) }
    const { course } = game.race, { car } = game.me, me = { car, laps: 1, sample: 0, recovery: 0 }, tot = babyBoss({ race: { course, driver: () => me }, seed: 1, ease: false, ...still }), cos = Math.cos(way), sin = Math.sin(way)
    Object.assign(car, course.pose(seen + 1), { vx: 0, vy: 0, vz: 0, turn: 0, phase: 'surface' })
    for (const sample of [0, seen + 1]) { me.sample = sample; tot.step([]); for (let k = 0; k < 80; k++) tot.film(); tot.skip() }
    assert.equal(tot.stage, 'pit')
    // For one of the second lot the first is driven over, and the rings that then come have to be down.
    if (!buried[0].some(([u, v]) => u === x && v === y)) { for (const [x, y] of buried[0]) { Object.assign(car, { x, y }); tot.step([]) } Object.assign(car, { x: pit.x + 200, y: pit.y - 200 }); for (let k = 0; k < 120 * 1.3; k++) tot.step([]) }
    Object.assign(car, { x: x - cos * 125 - sin * off, y: y - sin * 125 + cos * off, heading: way, vx: speed * cos, vy: speed * sin })
    if (Math.hypot(car.x - pit.x, car.y - pit.y) > pit.radius - 40) continue
    const there = () => tot.marks().some(mark => mark.tone === 'dig' && mark.x === x && mark.y === y)
    let on = false, up = false
    for (let k = 0; k < 150 && !on && (car.x - x) * cos + (car.y - y) * sin < 110; k++) {
      game.step({ ...idle, gas: true, boost })
      tot.step([])
      if (!up && !there()) { up = true; assert.ok(overRing(car, { x, y }), 'not before the car is at it'); assert.ok(tot.marks().some(mark => mark.tone === 'ghost' && mark.x === x) && tot.things().some(({ kind }) => kind === 'rattle'), 'and it shows') }
      // Worked out another way than the rules do: spots all over the car, against the ring as it is drawn.
      const c = Math.cos(car.heading), s = Math.sin(car.heading)
      for (let u = -19; u <= 19; u += 1.9) for (let v = -10; v <= 10; v += 2) if (Math.hypot(car.x + u * c - v * s - x, car.y + u * s + v * c - y) < digs) on = true
    }
    if (on) { crossed++; if (Math.abs(off) > digs) grazed++; if (!up) missed++ }
  }
  assert.ok(crossed > 400 && grazed > 15, crossed + ' crossings, ' + grazed + ' of them only grazing it')
  assert.equal(missed, 0)
})

test('the baby goes where the car is going, shows its hand before it can grab, and a lullaby puts it to bed', () => {
  const { baby } = nursery.hazards
  let side = 'front', eta = 12
  const hear = awakeBaby(baby, () => ({ side, eta })), life = hear([])
  let time = 0, shownFor = 0, grabbed = false
  const run = (seconds, see = () => {}) => { for (const end = time + seconds; time < end; time += 1 / 60, eta -= 1 / 60) see(life.actAt(time).act, handAt(baby, life, time)) }
  run(9)
  assert.equal(life.actAt(time).act.kind, 'sit', 'there, and waiting')
  run(4, (_, hand) => { if (hand && !hand.grabbing && !grabbed) shownFor += 1 / 60; if (hand?.grabbing) { grabbed = true; assert.equal(hand.spot.side, 'front') } })
  assert.ok(grabbed && shownFor > 1, 'its hand is out for ' + shownFor.toFixed(1) + ' s first')
  side = 'back'; eta = 14
  let there = false
  run(16, (act, hand) => { there ||= hand?.spot.side === 'back' })
  assert.ok(there)
  eta = 40
  run(7)
  assert.equal(life.actAt(time).act.kind, 'sit')
  hear([time])
  const lulled = time
  run(8); eta = 1
  run(lightSleep - 9, act => assert.equal(act.kind, 'nap'))
  assert.ok(time < lulled + lightSleep)
})

test('the sleeping giant: tiptoeing on the bed keeps them asleep, tearing over it wakes them, and the alarm rings on the last lap only', () => {
  const quiet = play('bedroom', 'boss'), loud = play('bedroom', 'boss', { careless: true }, { seed: 5 })
  assert.ok(quiet.stars >= 2 && quiet.run.loudest < rules.sleeper.quiet[1], quiet.run.loudest.toFixed(2))
  assert.deepEqual([loud.run.noise, loud.moments.includes('awake')], [1, true])
  assert.ok(loud.stars <= 1 && !quiet.moments.includes('awake'))
  const [lap, alarm, snooze] = ['lap', 'alarm', 'snooze'].map(name => quiet.moments.indexOf(name))
  assert.ok(lap >= 0 && alarm > lap && snooze > alarm && quiet.moments.filter(name => name === 'alarm').length === 1)
  // Standing still never wakes anyone.
  const parked = campaignEvent('bedroom', 'boss')
  for (let k = 0; k < 30 * 120; k++) parked.step(idle)
  assert.equal(parked.run.noise, 0)
  assert.equal(onBed({ x: -400, y: -900, z: 280 }), true)
  assert.equal(onBed({ x: -400, y: -1160, z: 0 }), false, 'under it')
})

/** Wakes the giant so many seconds in, and drives on from there. */
function chasedOut(at, options = {}, drives = true, help = false) {
  const game = campaignEvent('bedroom', 'boss', { seed: 3, help }), drive = campaignPilot(game, options), moments = []
  for (let k = 0; k < 240 * 120 && game.run.phase !== 'done'; k++) {
    if (game.run.time >= at && !game.giant) game.run.noise = 1.05
    game.step(drives || !game.giant ? drive() : idle)
    moments.push(...game.run.moments.splice(0))
  }
  return { ...game.run.result, moments, giant: game.giant }
}

test('the giant throws the duvet open before getting out from under it, and a car on the bed comes down to the sheet', () => {
  const { bed, sleeper } = bedroom.hazards, { duvet, wakes } = giantRules
  const game = campaignEvent('bedroom', 'boss', { seed: 3 })
  game.step(idle)
  while (game.run.phase !== 'running') game.step(idle)
  const at = { x: sleeper.x + 60, y: sleeper.hips + 20 }
  Object.assign(game.me.car, at, { z: bed.z + 130, vx: 0, vy: 0, vz: 0 })
  game.run.noise = 1.05
  game.step(idle)
  const hem = game.hazards.bedroom.duvet.hem
  let was = leavingAt(0), gripped = 0
  for (let k = 1; k < wakes * 120; k++) {
    game.step(idle)
    const now = game.giant.leaving, { hips, down, hands, feet } = game.giant.body
    for (const part of ['back', 'open', 'flat']) assert.ok(now[part] >= was[part] && now[part] - was[part] < .05, `${part} goes one way, without a jump`)
    was = now
    // Their shoulders do not come up through it.
    const high = -down[2] * 288
    if (high > 130) assert.ok(foldAt(sleeper, hem, now.open, hips.x, hips.y - down[1] * 288).s > 0, `it is off their shoulders at ${(k / 120).toFixed(2)} s`)
    if (k / 120 > duvet.held && k / 120 < duvet.lets) {
      const edge = thrownOpen(bed, sleeper, hem, now.open, sleeper.x + 112, hem)
      assert.ok(Math.hypot(hands[0].x - edge.x, hands[0].y - edge.y) < 30, 'the hand is on its edge')
      gripped++
    }
    // Nobody steps through what is left of it.
    if (k / 120 >= duvet.feet) for (const foot of feet) assert.ok(foldAt(sleeper, hem, now.open, foot.x, foot.y).s > 0, 'their feet are out')
  }
  assert.ok(gripped > 60)
  assert.deepEqual(was, { back: 1, open: 1, flat: 1 })
  assert.deepEqual([game.me.car.x, game.me.car.y], [at.x, at.y])
  assert.ok(Math.abs(game.me.car.z - bed.z) < 8, `the car is ${Math.round(game.me.car.z - bed.z)} over the sheet`)
  // All of it stays on the bed or hangs over its foot, and no two spots side by side on it end up far apart.
  for (const open of [.2, .5, .8, 1]) for (let x = bed.x0; x <= bed.x1; x += 50) for (let y = hem; y < bed.y1; y += 10) {
    const a = thrownOpen(bed, sleeper, hem, open, x, y), b = thrownOpen(bed, sleeper, hem, open, x, y + 10)
    assert.ok(a.y < bed.y1 + 60 && a.up >= 0)
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.up - a.hangs - b.up + b.hangs) < 24, `torn at ${x}, ${y}, ${open} open`)
  }
})

test('the giant gets up: waking them is the end of it. The car waits, they walk over and pick it up, wherever it was and whatever the driver does', () => {
  const game = campaignEvent('bedroom', 'boss', { seed: 3 }), drive = campaignPilot(game)
  while (game.run.time < 5) game.step(drive())
  game.run.noise = 1.05
  game.step(idle)
  const { x, y } = game.me.car, lay = { ...game.giant.body.hips }
  let steps = 0
  while (game.giant.stage !== 'caught') {
    const was = game.giant.body
    game.step(drive())
    assert.deepEqual([game.me.car.x, game.me.car.y], [x, y], 'the car waits for them')
    const { hips, feet, hands } = game.giant.body
    assert.ok(Math.hypot(hips.x - was.hips.x, hips.y - was.hips.y, hips.z - was.hips.z) < 12, 'nothing about them jumps')
    for (const spot of [hips, ...feet, ...hands]) assert.ok([spot.x, spot.y, spot.z].every(Number.isFinite) && spot.z > -5)
    assert.ok(++steps < 20 * 120, 'they are not long about it')
  }
  assert.ok(Math.hypot(game.giant.body.hips.x - lay.x, game.giant.body.hips.y - lay.y) > 300, 'they are out of bed')

  // Early, late, with help and without a hand on the wheel: no stars, one hand, and soon over.
  for (const run of [chasedOut(6), chasedOut(48), chasedOut(62), chasedOut(6, {}, false), chasedOut(6, {}, false, true)]) {
    assert.equal(run.stars, 0, run.line)
    assert.equal(run.moments.filter(name => name === 'grab').length, 1)
    assert.equal(run.moments.filter(name => name === 'slam').length, 1)
  }
  // Under the bed is out of sight, not out of reach.
  assert.equal(covered({ x: -400, y: -1160, z: 0 }), true)
  assert.equal(covered({ x: -400, y: -900, z: 280 }), false)
})

test('every other task and boss: a driver who knows its rules gets through, and one who takes no notice does not where that is the point', () => {
  const won = (room, event, driver = {}) => play(room, event, driver).stars
  for (const name of ['bathroom/task', 'bathroom/boss', 'desk/boss', 'games/task', 'games/boss', 'living/task', 'living/boss', 'kitchen/task', 'garage/task', 'garage/boss', 'garden/task', 'garden/boss', 'supermarket/boss', 'beach/boss']) {
    const [room, event] = name.split('/')
    // The Games Room's is two matches against somebody, and either can be lost: three tries at it.
    if (name === 'games/task') assert.ok([3, 4, 5].some(seed => play(room, event, {}, { seed }).stars >= 1), name)
    else assert.ok(won(room, event) >= 1, name)
  }
  // Not the finale: whoever drives on through it has only chosen the other ending.
  for (const name of ['bathroom/task', 'desk/boss', 'games/task', 'games/boss', 'living/task', 'living/boss', 'kitchen/boss', 'garage/task']) {
    const [room, event] = name.split('/')
    assert.equal(won(room, event, { careless: true }), 0, name + ' without looking')
  }
})

test('the ones that chase catch a car that stops, throw it on, and are over once it has had it too often', () => {
  for (const [name, times] of [['bathroom/boss', 3], ['garden/task', 3], ['supermarket/boss', 4]]) {
    const [room, event] = name.split('/'), game = campaignEvent(room, event)
    let caught = 0
    for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) { game.step(idle); caught += game.run.moments.splice(0).filter(moment => moment === 'grab').length }
    assert.deepEqual([game.run.phase, game.run.result.stars, caught], ['done', 0, times], name)
  }
})

test('the cat: it lands where its ring stopped, on the yarn or on a car still inside it, and in the last rounds only goes for a car that holds still', () => {
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), onFloor = ({ x, y }) => x >= den.x0 && x <= den.x1 && y >= den.y0 && y <= den.y1
  for (let seed = 1; seed < 7; seed++) {
    const game = campaignEvent('desk', 'boss', { seed }), drive = campaignPilot(game), { rule } = game, { cat } = rule, { car } = game.me
    let leaps = 0, got = 0
    const kinds = new Set(), said = new Set()
    for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) {
      const before = rule.now().state
      game.step(drive())
      if (game.run.said) said.add(game.run.said.text)
      const moments = game.run.moments.splice(0), { state, round, ring } = rule.now()
      // It always gathers itself first, so there is a moment to get away in.
      if (state === 'leap' && before !== 'leap') { leaps++; assert.equal(before, 'ready') }
      if (state === 'ready' && before === 'sits') {
        kinds.add(rounds[round].wants + (rounds[round].comes ? ' it comes for' : ' it waits for'))
        if (rounds[round].wants === 'car') assert.ok(Math.hypot(car.vx, car.vy) < 100, 'the car was holding still')
      }
      if (moments.includes('good')) { got++; assert.ok(far(car, ring) >= pounceReach, 'clear of it: ' + far(car, ring).toFixed(0)); assert.ok(far(cat.ball, ring) < pounceReach + (rounds[round].wants === 'car' ? 81 : 1), 'the yarn was in it, or had only just been knocked out of it by the car leaving') }
      assert.ok(Object.values(cat.at).every(Number.isFinite) && Object.values(cat.ball).every(Number.isFinite))
      assert.ok(onFloor(cat.ball), 'the yarn stays on its floor')
    }
    assert.deepEqual([got, leaps >= rounds.length, game.run.phase], [rounds.length, true, 'done'], 'seed ' + seed)
    assert.ok(game.run.result.stars >= 2, 'seed ' + seed)
    assert.equal(kinds.size, 3, 'three kinds of round')
    // What to do is shown on the floor. All that is said is what changes when the cat starts to come for the car.
    assert.ok(said.size <= 1 && [...said].every(text => text.startsWith('Now it wants you')), [...said].join(' | '))
  }
  // Yarn that nobody pushes brings no cat, and in time it has had enough.
  const parked = campaignEvent('desk', 'boss')
  for (let k = 0; k < 30 * 120; k++) parked.step(idle)
  assert.deepEqual([parked.rule.cat.mood, parked.run.phase, parked.rule.now().state], ['watch', 'running', 'sits'])
  for (let k = 0; k < 90 * 120 && parked.run.phase !== 'done'; k++) parked.step(idle)
  assert.deepEqual([parked.run.phase, parked.run.result.stars], ['done', 0])
  // A car that only sits beside the yarn is not what the first round is about: it is never landed on.
  assert.equal(parked.run.moments.filter(moment => moment === 'grab').length, 0)
  // A car left within reach of it gets a paw, with no pounce: it is knocked over, that is one of its lives, and then it is back on its wheels.
  const beside = campaignEvent('desk', 'boss', { seed: 3 }), at = beside.rule.cat.at, lives = beside.rule.hud()
  while (beside.run.phase === 'countdown') beside.step(idle)
  Object.assign(beside.me.car, { x: at.x + Math.cos(at.heading) * 150, y: at.y + Math.sin(at.heading) * 150, heading: at.heading + Math.PI / 2, vx: 0, vy: 0 })
  assert.ok(furGap(beside.me.car, at) < pawNear, 'that is within reach')
  let struck = -1, up = -1
  for (let k = 0; k < 4 * 120 && up < 0; k++) {
    beside.step(idle)
    if (struck < 0 && beside.me.car.phase === 'crashed') { struck = k / 120; assert.deepEqual([beside.rule.now().state, beside.rule.now().swipes, beside.run.moments.includes('grab')], ['tangled', 1, true]) }
    else if (struck >= 0 && beside.me.car.phase !== 'crashed') up = k / 120
  }
  assert.ok(struck > .25 && struck < .8 && up > struck + .5, `struck at ${struck} s, up at ${up} s: there is a moment to get away in, and it is thrown properly`)
  assert.notEqual(beside.rule.hud(), lives, 'and the lives it has left are fewer')
  // Nobody drives through it. Driven at it flat out from every side, a car gets no further than its fur.
  for (let k = 0; k < 16; k++) {
    const game = campaignEvent('desk', 'boss', { seed: 3 }), { car } = game.me, cat = game.rule.cat.at, way = k * Math.PI / 8
    while (game.run.phase === 'countdown') game.step(idle)
    Object.assign(car, { x: cat.x + Math.cos(way) * 330, y: cat.y + Math.sin(way) * 330, heading: way + Math.PI, vx: 0, vy: 0 })
    for (let i = 0; i < 4 * 120 && game.run.phase !== 'done'; i++) {
      const wish = Math.atan2(cat.y - car.y, cat.x - car.x) - car.heading
      game.step({ ...idle, gas: true, steering: Math.max(-1, Math.min(1, Math.atan2(Math.sin(wish), Math.cos(wish)) * 2.2)) })
      if (car.phase === 'surface' && ['sits', 'ready', 'paws', 'tangled'].includes(game.rule.now().state)) assert.ok(furGap(car, cat) > -14, `from side ${k}: ${furGap(car, cat).toFixed(1)} into it`)
    }
  }
  // Yarn that is left against a fence rolls back out, far enough for a car to get behind it.
  const corner = campaignEvent('desk', 'boss'), { ball } = corner.rule.cat
  while (corner.run.phase === 'countdown') corner.step(idle)
  Object.assign(ball, { x: den.x1 - 31, y: den.y1 - 31, vx: 0, vy: 0 })
  for (let k = 0; k < 4 * 120; k++) corner.step(idle)
  assert.ok(den.x1 - ball.x > 70 && den.y1 - ball.y > 70, `${(den.x1 - ball.x).toFixed(0)}, ${(den.y1 - ball.y).toFixed(0)} from the fences`)
})

test('the Study’s task and boss are on roads of their own, laid over the room, and its race is not', () => {
  const race = campaignEvent('desk', 'race', { ticket: true }), task = campaignEvent('desk', 'task', { ticket: true }), boss = campaignEvent('desk', 'boss', { ticket: true })
  assert.deepEqual([race.own, task.own, boss.own, campaignEvent('games', 'task').own], [false, true, true, false])
  assert.deepEqual([race.laid().length, task.laid().length > 20, boss.laid().length], [0, true, 3])
  assert.ok(task.race.course.length < race.race.course.length && boss.race.course.length < task.race.course.length)
  // The hidden piece of the ticket is on the race's road, so only the race has it.
  assert.deepEqual([!!race.piece, task.piece, boss.piece], [true, undefined, undefined])
  // The paper: every piece rides it towards the shredder, faster all the time, and one that nobody takes goes in.
  const along = ({ x, y }) => Math.hypot(x - feed.ream.x, y - feed.ream.y)
  assert.ok(Math.abs(along(task.me.car) - paper.starts) < 40 && Math.cos(task.me.car.heading - Math.atan2(feed.ream.y - feed.slot.y, feed.ream.x - feed.slot.x)) > .99, 'the car starts out on the paper, facing where it comes from')
  while (task.run.phase === 'countdown') task.step(idle)
  const first = task.pickups[0], from = along(first), slow = task.paper.speed()
  for (let k = 0; k < 120; k++) task.step(idle)
  assert.ok(Math.abs(along(first) - from - task.paper.speed()) < 3 && Math.abs(slow - feed.speed) < 1, 'it rides at the speed of the paper')
  const shreds = [], taken = []
  let fastest = 0, things = new Set()
  for (let k = 0; k < 120 * 120 && task.run.phase !== 'done'; k++) {
    task.step(idle)
    const moments = task.run.moments.splice(0)
    shreds.push(...moments.filter(moment => moment === 'dud'))
    taken.push(...moments.filter(moment => moment === 'take'))
    fastest = Math.max(fastest, task.paper.speed())
    for (const { kind } of task.paper.junk()) things.add(kind)
  }
  // Left alone the car rides in with them, again and again, and is put back each time: it saves nothing.
  assert.deepEqual([task.run.phase, task.run.result.stars, task.run.taken, shreds.length + taken.length], ['done', 0, 0, rules.photos.count])
  assert.ok(task.run.time < rules.photos.clock, 'it is over when the last piece is gone')
  assert.ok(Math.abs(fastest - feed.fastest) < 1 && feed.fastest > 2 * feed.speed && feed.fastest < 240, 'by the end the paper is more than twice as fast, and a car can still gain on it')
  assert.deepEqual([...things].sort(), ['rubber', 'stapler'], 'and there is more on it than pieces')
  // The shredder: a car that goes in is wrecked, put back up the paper facing the ream, and the last piece it took goes in after it.
  const rider = campaignEvent('desk', 'task', { seed: 2 }), drive = campaignPilot(rider), { car } = rider.me
  while (rider.run.taken < 3 && rider.run.phase !== 'done') rider.step(drive())
  assert.equal(rider.run.taken, 3)
  rider.run.moments.length = 0
  let went = false
  for (let k = 0; k < 20 * 120 && !went; k++) { rider.step(idle); went = rider.run.moments.splice(0).includes('smash') }
  assert.deepEqual([went, car.phase, rider.run.taken, rider.pickups.filter(pickup => pickup.taken && pickup.shown).length], [true, 'crashed', 2, 2], 'it went in, and so did a piece')
  assert.equal(rider.run.said?.text, 'The shredder took a piece back.')
  for (let k = 0; k < 4 * 120 && car.phase === 'crashed'; k++) rider.step(idle)
  assert.ok(rider.run.phase === 'running' && car.phase !== 'crashed' && Math.abs(along(car) - paper.starts) < 60 && Math.abs(car.z - onPaper(paper.starts).z) < 12, `back on the paper ${along(car).toFixed(0)} along it`)
  assert.ok(Math.cos(car.heading - Math.atan2(feed.ream.y - feed.slot.y, feed.ream.x - feed.slot.x)) > .95, 'facing the way the paper comes from')
  // With nothing left to lose it is only wrecked and put back.
  const empty = campaignEvent('desk', 'task')
  for (let k = 0; k < 14 * 120 && empty.me.car.phase !== 'crashed'; k++) empty.step(idle)
  assert.deepEqual([empty.me.car.phase, empty.run.taken, empty.run.said], ['crashed', 0, undefined])
  // What lies on the paper is solid: a car held against a stapler does not go through it, and is carried back by it.
  const blocked = campaignEvent('desk', 'task', { seed: 2 }), pilot = campaignPilot(blocked)
  while (!blocked.paper.junk().some(({ kind, at }) => kind === 'stapler' && at > .2) && blocked.run.phase !== 'done') blocked.step(pilot())
  const stapler = blocked.paper.junk().find(({ kind }) => kind === 'stapler'), behind = onPaper(stapler.at * paperLength + 60, stapler.off), bumps = []
  Object.assign(blocked.me.car, { x: behind.x, y: behind.y, z: behind.z, vx: 0, vy: 0, heading: Math.atan2(feed.ream.y - feed.slot.y, feed.ream.x - feed.slot.x) })
  for (let k = 0; k < 2 * 120; k++) {
    blocked.step({ ...idle, gas: true, steering: 0 })
    bumps.push(...blocked.run.moments.splice(0).filter(moment => moment === 'bang'))
    const now = blocked.paper.junk().find(({ kind, off }) => kind === 'stapler' && off === stapler.off)
    if (now && blocked.me.car.phase === 'surface') assert.ok(along(blocked.me.car) > now.at * paperLength + 8, 'it is still behind it')
  }
  assert.ok(bumps.length > 0, 'and it felt that')
  // A car that comes down on the floor beside the paper, where the road is high above it, is put straight back on, facing the ream.
  const fallen = campaignEvent('desk', 'task')
  while (fallen.run.phase === 'countdown') fallen.step(idle)
  Object.assign(fallen.me.car, { x: 393, y: -77, z: 0, vx: 0, vy: 0 })
  for (let k = 0; k < 120; k++) fallen.step(idle)
  assert.ok(fallen.me.car.z > 150 && fallen.me.car.phase !== 'crashed' && along(fallen.me.car) < paperTurn && fallen.run.said === undefined, `at ${fallen.me.car.x.toFixed(0)}, ${fallen.me.car.y.toFixed(0)}, ${fallen.me.car.z.toFixed(0)}`)
  // The game's own driver saves every piece, and one that does not look saves too few.
  for (let seed = 1; seed < 5; seed++) {
    const game = campaignEvent('desk', 'task', { seed }), drive = campaignPilot(game), blind = campaignEvent('desk', 'task', { seed }), careless = campaignPilot(blind, { careless: true })
    for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) game.step(drive())
    for (let k = 0; k < 120 * 120 && blind.run.phase !== 'done'; k++) blind.step(careless())
    assert.deepEqual([game.run.result.stars, blind.run.result.stars], [3, 0], 'seed ' + seed)
  }
  // The cat's floor is fenced all the way round: a car driven at the fences every way there is stays inside them.
  for (let k = 0; k < 16; k++) {
    const game = campaignEvent('desk', 'boss'), { car } = game.me
    while (game.run.phase === 'countdown') game.step(idle)
    Object.assign(car, { x: (den.x0 + den.x1) / 2, y: (den.y0 + den.y1) / 2, vx: 0, vy: 0, heading: k * Math.PI / 8 })
    for (let i = 0; i < 4 * 120; i++) game.step({ ...idle, gas: true, boost: true, steering: 0 })
    assert.ok(car.x > den.x0 - 20 && car.x < den.x1 + 80 && car.y > den.y0 - 30 && car.y < den.y1 + 30 && car.z < 20, `heading ${k}: ${car.x.toFixed(0)}, ${car.y.toFixed(0)}`)
  }
})

const playArcade = (game, drive = () => game.pilot()) => {
  for (let k = 0; k < 240 * 120 && !game.over; k++) { const { steer, gas, brake } = drive(); game.step(steer, !!gas, !!brake); game.events.length = 0 }
  return game
}
test('Domino invaders: the end tile takes its whole row, a double stops it, and one in the middle falls away from the side it was hit on', () => {
  const start = wave => { const game = invaders(1); while (game.wave < wave) playArcade(game, () => { if (game.wave === wave) game.over = 'test'; return game.pilot() }); game.over = undefined; return game }
  const left = game => game.tiles.filter(({ gone, waits }) => gone === undefined && waits === undefined)
  /** One shot, just under this tile. */
  const shoot = (game, tile, side = 0) => { const { x, y } = game.tileAt(tile); game.drops = []; game.shots = [{ x: x + side, y: y + 18 }]; const before = left(game).length; for (let k = 0; k < 130; k++) { game.shots.length = Math.min(game.shots.length, k < 6 ? 1 : 0); game.drops = []; game.step(0) } return before - left(game).length }
  const first = invaders(1), row = first.tiles.filter(tile => tile.row === 2)
  assert.equal(row.length, waves[0][2].length)
  assert.equal(shoot(first, row[0]), row.length, 'the end one')
  const again = invaders(1), middleOne = again.tiles.find(({ row, col }) => row === 2 && col === 4)
  assert.equal(shoot(again, middleOne, -5), 6, 'hit on its left, it falls to the right')
  const second = start(2), line = second.tiles.filter(({ row }) => row === 0)
  assert.equal(shoot(second, line[0]), line.findIndex(({ double }) => double), 'up to the double')
})
test('Domino invaders: it always ends, the car stays on the screen, and somebody who plays wins more often than not', () => {
  let won = 0
  for (let seed = 1; seed < 9; seed++) {
    const game = invaders(seed)
    playArcade(game, () => { assert.ok(Math.abs(game.x - middle) <= field); return game.pilot(.2) })
    assert.ok(game.over, 'seed ' + seed)
    won += Number(game.over === 'won')
    assert.equal(playArcade(invaders(seed), () => ({ steer: 0 })).over, 'lost', 'nobody at the wheel')
  }
  assert.ok(won >= 5, won + ' of 8 won')
  assert.ok(invaderRules.lives > 1)
})
test('the television’s racer: every row of dominoes has a way through, driving well wins, and holding the gas without steering loses', () => {
  let won = 0
  for (let seed = 1; seed < 9; seed++) {
    const game = playArcade(racer(seed)), { tiles, gap } = racerRules.rows
    assert.ok(game.over, 'seed ' + seed)
    won += Number(game.over === 'won')
    for (const row of game.rows) assert.ok(row.gap >= 0 && row.gap + gap <= tiles)
    assert.equal(playArcade(racer(seed), () => ({ steer: 0, gas: true })).over, 'lost')
  }
  assert.ok(won >= 5, won + ' of 8 won')
  // Both of the pilot's hands off the pedals, and it never leaves the line.
  assert.equal(playArcade(racer(3), () => ({ steer: 0 })).z, 0)
})

test('the Games Room task: an opening, both games on the television whichever is picked, each worth a goal on the table, and only the table again after losing there', () => {
  let won = 0, lost = 0
  const picked = new Set()
  for (let seed = 1; seed < 9; seed++) {
    const game = campaignEvent('games', 'task', { seed }), drive = campaignPilot(game), played = [], { rule, run } = game
    assert.equal(run.left, 0, 'no countdown before the opening')
    assert.ok(rule.intro())
    let brought, filmed = 0
    for (let k = 0; k < 400 * 120 && run.phase !== 'done'; k++) {
      const { puck } = run.state, shown = rule.camera(true).boundary.television?.shown
      game.step(drive())
      if (rule.intro()) { filmed++; assert.ok(!shown.game, 'nothing to play yet') }
      if (shown?.game && played.at(-1) !== shown.game) played.push(shown.game)
      if (!puck) continue
      // The score of the two games is the score that the table starts at.
      if (!brought) { brought = { mine: played.filter(({ over }) => over === 'won').length, theirs: played.filter(({ over }) => over === 'lost').length }; assert.equal(rule.hud(), `You ${brought.mine} · Domino ${brought.theirs}`) }
      assert.ok(Math.abs(puck[0] - rink.x) < rink.long + 60 && Math.abs(puck[1] - rink.y) < rink.wide + 1, puck.join())
    }
    assert.equal(run.phase, 'done', 'seed ' + seed)
    assert.ok(filmed > 3 * 120 && filmed < 6 * 120, 'the opening is a few seconds')
    assert.deepEqual(played.map(({ kind }) => kind).sort(), ['invaders', 'racer'], 'both, once each')
    picked.add(played[0].kind)
    assert.equal(brought.mine + brought.theirs, 2)
    const { stars, from } = run.result
    if (stars) { won++; assert.equal(from, undefined); continue }
    lost++
    assert.deepEqual(from, brought)
  }
  assert.equal(picked.size, 2)
  assert.ok(won >= 3, won + ' of 8 won')
  // Nobody at the wheel: both games start all the same, and are lost, and so is the table.
  const parked = campaignEvent('games', 'task', { seed: 1 })
  for (let k = 0; k < 400 * 120 && parked.run.phase !== 'done'; k++) parked.step(idle)
  assert.deepEqual([parked.run.phase, parked.run.result?.stars, parked.run.result?.from], ['done', 0, { mine: 0, theirs: 2 }])
  // Straight back in: on the table, at that score, after a countdown.
  const back = campaignEvent('games', 'task', { seed: 2, again: true, from: parked.run.result.from })
  assert.ok(back.run.left > 0 && !back.rule.intro())
  assert.equal(back.rule.hud(), 'You 0 · Domino 2')
  assert.equal(back.rule.camera(true).boundary.television, undefined)
  // Any other way back in goes to the games, without the opening. And the opening can be skipped.
  assert.ok(!campaignEvent('games', 'task', { again: true }).rule.intro())
  const hurried = campaignEvent('games', 'task')
  hurried.step(idle)
  hurried.rule.skipIntro()
  assert.ok(!hurried.rule.intro())
})

test('on the air hockey table the car is soon at speed both ways, far quicker back than on a road, skids a little and keeps to its own half', () => {
  const game = campaignEvent('games', 'task', { seed: 1, again: true, from: { mine: 0, theirs: 0 } }), { car } = game.me, { rule } = game, { speed, back } = hockeyRules.car
  const ahead = () => car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading)
  const until = (most, done, controls) => { for (let k = 1; k <= most; k++) { game.step(controls); if (done()) return k / 120 } assert.fail('not within ' + most + ' steps') }
  const turn = { ...idle, steering: 1 }, gas = { ...idle, gas: true }, reverse = { ...idle, brake: true }
  until(10 * 120, () => rule.clock() < hockeyRules.clock, idle)
  // Across the table, where there is room.
  until(120, () => car.heading > 1.5, turn)
  assert.ok(until(120, () => ahead() > speed * .7, gas) < .6, 'soon away')
  assert.ok(until(120, () => ahead() < -back * .8, reverse) < .6, 'and soon going back again')
  let slid = 0
  for (let k = 0; k < 600; k++) {
    game.step({ ...(k % 200 < 140 ? gas : reverse), steering: k % 90 < 45 ? 1 : -1 })
    slid = Math.max(slid, Math.abs(car.vy * Math.cos(car.heading) - car.vx * Math.sin(car.heading)))
    assert.ok(car.x - rink.x < 0 && car.x - rink.x >= -rink.long && Math.abs(car.y - rink.y) <= rink.wide && Math.hypot(car.vx, car.vy) < speed + 60)
  }
  assert.ok(slid > 30 && slid < 250, 'slid at ' + slid)
})

test('on the air hockey table the puck leaves the car as fast as it was hit: gently from a gentle touch', () => {
  const hit = top => {
    const { rule, me: { car }, step } = campaignEvent('games', 'task', { seed: 1, again: true, from: { mine: 0, theirs: 0 } })
    for (let k = 0, before = rule.goal(); k < 30 * 120; k++) {
      const off = Math.atan2(before.y - car.y, before.x - car.x) - car.heading, pace = Math.hypot(car.vx, car.vy)
      step({ ...idle, gas: pace < top, steering: Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(off), Math.cos(off)))) })
      const now = rule.goal(), fast = Math.hypot(now.x - before.x, now.y - before.y) * 120
      if (fast > 20 && rule.clock() < hockeyRules.clock) { step(idle); const next = rule.goal(); return { pace, fast: Math.hypot(next.x - now.x, next.y - now.y) * 120 } }
      before = now
    }
    assert.fail('never reached it')
  }
  const shots = [50, 120, 240].map(hit)
  for (const { pace, fast } of shots) assert.ok(fast > pace && fast < pace * (hockeyRules.spring + .2), `${fast} from ${pace}`)
  assert.ok(shots[2].fast > shots[0].fast * 3)
})

test('a table seen square on: up the screen is towards the far end when held upright and to the right when held sideways, for the stick as well', () => {
  const table = { x: 0, y: 0, z: 0, long: 300, wide: 190 }, off = angle => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))
  for (const [upright, push] of [[true, [0, -1]], [false, [1, 0]]]) {
    const { boundary } = squareView(table, upright)
    // The car already points at the far end, so the push that points there on screen asks for no turn at all.
    assert.ok(off(aimHeading(...push) - asSeen({ heading: 0, vx: 0, vy: 0 }, boundary.angle).heading) < 1e-6, 'upright: ' + upright)
    assert.ok(upright ? boundary.width > 380 && boundary.height > 600 : boundary.width > 600 && boundary.height > 380, 'all of it is in the picture')
  }
  const car = { heading: 1, vx: 3, vy: 4 }
  assert.deepEqual(asSeen(car), car)
})

test('the pool table: a break off the rack, the line keeps its promises, the car cannot leave, and the black goes down last', () => {
  let won = 0, promised = 0, kept = 0, early = 0
  for (let seed = 1; seed < 9; seed++) {
    const game = campaignEvent('games', 'boss', { seed }), drive = campaignPilot(game), { car } = game.me
    // Racked, before anything has moved: five colours and the black, all touching, and the cue ball well away.
    const rack = game.rule.shot().balls
    assert.equal(game.rule.shot().stage, 'break')
    assert.deepEqual(rack.map(ball => ball.n).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 8])
    for (const ball of rack.slice(1)) assert.ok(rack.slice(1).some(other => other !== ball && Math.hypot(other.x - ball.x, other.y - ball.y) < cloth.r * 2.3), 'racked')
    assert.ok(Math.min(...rack.slice(1).map(ball => Math.hypot(ball.x - rack[0].x, ball.y - rack[0].y))) > 400)
    let was = 'break', plan, struck = false, broke = false, hitOnBreak = 0
    for (let k = 0; k < 260 * 120 && game.run.phase !== 'done'; k++) {
      game.step(drive())
      const { stage, balls, plan: now } = game.rule.shot(), hit = game.run.moments.splice(0).includes('grab')
      struck ||= hit
      if (!broke && hit) hitOnBreak++
      if (stage === 'aim' && was === 'roll' && !broke) {
        // The break has scattered them, the black is still up, and it cost the car nothing.
        broke = true
        assert.ok(Math.max(...balls.slice(1).filter(ball => !ball.gone).map(ball => Math.hypot(ball.x - rack[1].x, ball.y - rack[1].y))) > 200, 'scattered')
        assert.ok(!balls.find(ball => ball.n === 8).gone)
        assert.equal(hitOnBreak, 0)
      } else if (stage === 'aim' && was === 'roll' && plan?.pocket !== undefined && !struck) { promised++; kept += Number(balls[plan.ball].gone || balls[0].gone) }
      if (stage === 'roll' && was === 'lock') { plan = structuredClone(now); struck = false }
      was = stage
      assert.ok(car.x > cloth.x0 - 5 && car.x < cloth.x1 + 5 && car.y > cloth.y0 - 5 && car.y < cloth.y1 + 5, 'on the cloth')
      for (const ball of balls) assert.ok(Number.isFinite(ball.x + ball.y))
    }
    assert.equal(game.run.phase, 'done')
    const { down, up } = game.rule.rail(), { stars, line } = game.run.result
    // What went down is told in order, each ball once. Whoever wins put the black down last; the black down sooner is a loss.
    assert.equal(new Set(down).size, down.length)
    assert.equal(down.length + up.length, poolRules.balls)
    if (stars) assert.deepEqual([down.length, down.at(-1)], [poolRules.balls, 8])
    if (down.includes(8) && up.length) { early++; assert.equal(stars, 0); assert.match(line, /black/i) }
    won += Number(stars > 0)
  }
  assert.ok(won >= 2, won + ' of 8 cleared')
  assert.ok(won + early < 8 || early > 0)
  assert.ok(promised > 25 && kept / promised > .8, kept + ' of ' + promised)
  // Whoever stands still is hit three times, and that is that. Each time the car goes over, and is set down again where it was.
  const parked = campaignEvent('games', 'boss')
  let hits = 0, over = 0, from
  for (let k = 0; k < 160 * 120 && parked.run.phase !== 'done'; k++) {
    const { x, y, phase } = parked.me.car
    parked.step(idle)
    const hit = parked.run.moments.splice(0).filter(moment => moment === 'grab').length
    hits += hit
    if (hit) from = { x, y }
    if (parked.me.car.phase === 'crashed') over++
    else if (phase === 'crashed' && hits < poolRules.lives) assert.ok(Math.hypot(parked.me.car.x - from.x, parked.me.car.y - from.y) < 60, 'set down where it was')
  }
  assert.deepEqual([parked.run.result.stars, hits], [0, poolRules.lives])
  assert.ok(over > poolRules.lives * poolRules.flipped * 120 * .7, 'on its roof for a while each time')
})

test('the one-car band: the tune comes out in order, and nobody is asked for a note that cannot be reached', () => {
  const game = campaignEvent('living', 'task'), drive = campaignPilot(game), heard = []
  for (let k = 0; k < 90 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    heard.push(...game.run.moments.splice(0).filter(moment => moment === 'dud' || moment.includes(':')))
  }
  const score = Object.entries(tuneFor(1)).flatMap(([by, notes]) => notes.map(([pitch]) => by + ':' + pitch))
  assert.equal(heard.length, score.length)
  heard.forEach((note, i) => { if (note !== 'dud') assert.equal(note, score[i]) })
  // The vacuum is out of the way for it, and only for it, and so are the books that lie about on the floor.
  assert.equal(game.run.state.living.length, 7)
  assert.equal(campaignEvent('living', 'boss').run.state.living.length, 6)
  assert.ok(game.race.propChanges().filter(row => row.length === 1).length >= 5)
  // Whichever bars a seed brings, the car has the time to get from the near edge of one note to the near edge of the next, with some over.
  const { roll, pull, under, beat, faster, late } = bandRules, { piano } = living.hazards, tunes = new Set()
  for (let seed = 1; seed <= 200; seed++) {
    const tune = tuneFor(seed)
    tunes.add(JSON.stringify(tune))
    tune.piano.slice(1).forEach(([pitch], i) => {
      const [from, beats] = tune.piano[i], far = Math.abs(pitch - from) * bandRules.wider * piano.key - 2 * under
      if (far > 0) assert.ok(far / roll + roll / pull / 2 < beats * (i < 15 ? beat : faster) + late, `seed ${seed}, note ${i + 2}: ${from} to ${pitch}`)
    })
  }
  assert.ok(tunes.size > 20, tunes.size + ' tunes')
})

test('the one-car band: near enough perfect for three stars, two for somebody slower, and none for driving on through', () => {
  const stars = driver => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(seed => play('living', 'task', driver, { seed }).stars)
  const best = stars({}), slower = stars({ pace: .8 }), careless = stars({ careless: true })
  assert.ok(best.every(won => won >= 2) && best.filter(won => won === 3).length >= 5 && best.includes(2), 'careful ' + best)
  assert.ok(slower.every(won => won === 1 || won === 2) && slower.filter(won => won === 2).length >= 6, 'slower ' + slower)
  assert.ok(careless.every(won => won === 0), 'careless ' + careless)
})

test('the one-car band: all five places on the keys are on the screen, clear of the clock and the pedals, and the car is at least half as big again as it was', () => {
  const game = campaignEvent('living', 'task'), { piano } = living.hazards
  // What the renderer does: src/track-camera.ts, and the camera 70 degrees up.
  for (const [w, h, clock, pedals, was] of [[390, 664, 84, 496, 17], [390, 844, 84, 666, 17], [844, 390, 12, 274, 23]]) {
    const { x, y, boundary: { width, height, angle } } = game.rule.camera(h > w), scale = h / Math.max(height, width * h / w)
    const seen = (px, py) => { const along = (px - x) * Math.cos(angle) + (py - y) * Math.sin(angle), across = (px - x) * Math.sin(angle) - (py - y) * Math.cos(angle), near = 1200 / (1200 - along * Math.cos(cameraPitch)); return [w / 2 + across * near * scale, h / 2 + along * groundScale * near * scale] }
    const places = game.rule.things().filter(({ kind }) => kind.startsWith('landing'))
    assert.equal(places.length, 5)
    for (const place of places) for (const end of [-1, 1]) {
      const [px, py] = seen(place.x + end * place.size[0] / 2, place.y)
      assert.ok(px > 0 && px < w && py > clock && py < pedals, `${w}x${h}: ${px | 0}, ${py | 0}`)
    }
    const [a, b] = [-19, 19].map(end => seen(piano.x + piano.key * 10 + end, places[0].y)), long = Math.hypot(a[0] - b[0], a[1] - b[1])
    assert.ok(long > was * 1.5, `${w}x${h}: ${long.toFixed(1)}`)
  }
})

test('the photo has a piece for every one there is to save, and one that is not there', () => {
  assert.equal(pieces.length, rules.photos.count)
  assert.ok(missing)
  assert.ok(strip('desk/task', '#ffffff', '<image/>').every(panel => panel.art.includes('<image/>')))
})

test('the water of the two waves is there to be drawn, and is on the road', () => {
  for (const [room, kind] of [['bathroom', 'surge'], ['beach', 'tide']]) {
    const game = campaignEvent(room, 'boss', { seed: 3 }), drive = campaignPilot(game)
    let seen = 0
    for (let k = 0; k < 60 * 120 && game.run.phase !== 'done'; k++) {
      game.step(drive())
      const water = k % 20 ? undefined : game.rule.water?.()
      if (!water) continue
      seen++
      assert.equal(water.kind, kind)
      for (const { x, y, z } of water.spine ?? [water.at]) assert.ok(Number.isFinite(x + y + z))
    }
    assert.ok(seen > 3, room)
  }
})

test('the snake: three taps, two strikes to dodge, and then it follows the car home', () => {
  const game = campaignEvent('bedroom', 'task'), drive = campaignPilot(game), said = []
  let longest = 0
  for (let k = 0; k < 170 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    if (game.run.said) { said.push(game.run.said.text); game.run.said = undefined }
    if (k % 30) continue
    // Its body stays in one piece, whatever it is doing.
    const { body } = game.rule.snake()
    for (let i = 1; i < body.length; i++) longest = Math.max(longest, Math.hypot(body[i].x - body[i - 1].x, body[i].y - body[i - 1].y))
  }
  assert.equal(game.run.result.stars, 3)
  assert.equal(said.filter(text => text === 'Hissss!').length, 2)
  assert.ok(said.at(-1) === 'Got it!' && longest < 75, 'the longest gap in it is ' + longest.toFixed(0))
  assert.ok(game.run.time > 40 && game.run.time < 90)
  assert.ok(play('bedroom', 'task', { pace: .72 }).stars >= 1, 'it tires, for a slower driver')
})

test('the floor is lava: the loose books of a race are put away, and lie on the road again in the next one', () => {
  const game = campaignEvent('living', 'boss', { seed: 3 })
  // The room puts back whatever has been off the road for a while, but not these.
  for (let k = 0; k < 20 * 120; k++) { game.step(idle); assert.equal(game.race.propChanges().filter(row => row.length === 1).length, 8) }
  assert.equal(campaignEvent('living', 'race', { seed: 3 }).race.propChanges().filter(row => row.length === 1).length, 0)
})

/** The finale to its end: what was said, the order its stages came in, and whether anything of it was ever nowhere. */
function lastPart(driver = {}, drives = (game, drive) => drive(), seed = 3) {
  const game = campaignEvent('garden', 'boss', { seed }), drive = campaignPilot(game, driver), stages = [], said = []
  let button = false
  for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) {
    game.step(drives(game, drive))
    const stage = game.rule.hud().split(' ')[0]
    if (stage !== stages.at(-1)) stages.push(stage)
    if (game.run.said) { said.push(game.run.said.text); game.run.said = undefined }
    const cars = game.rule.extras()
    for (const at of [...cars, ...game.rule.things()]) assert.ok(!at || [at.x, at.y, at.z, at.heading].every(Number.isFinite))
    button ||= !!cars[1]
  }
  assert.equal(game.run.phase, 'done')
  return { ...game.run.result, stages, said: said.join(' | '), button, time: game.run.time }
}
const coast = { left: false, right: false, gas: false, brake: false }

test('the finale: turning back for Ace or driving on is up to the driver. Both get Nine out, and only the ending differs', () => {
  // The careless one on a seed that leaves a life: see below.
  const back = lastPart(), on = lastPart({ onward: true }), careless = lastPart({ careless: true }, undefined, 1)
  assert.deepEqual(back.stages, ['Tow', 'Way', 'Ace', 'Way'])
  assert.deepEqual([back.ending, back.button], [undefined, false])
  assert.match(back.said, /You came back/)
  assert.match(back.line, /nobody was left behind/)
  for (const left of [on, careless]) {
    assert.deepEqual([left.stages, left.ending, left.button], [['Tow', 'Way'], 'left', true])
    assert.match(left.line, /Nine is out.*Button/)
    assert.doesNotMatch(left.said, /You came back/)
  }
  // The choice costs no star, and going back is the longer way. But the road on is the harder one: the mower spits what it has run over
  // down on it, and whoever does not look out for that pays with lives. Where a clod lands depends on where the car is by then, so on some
  // seeds (2, 3 and 8) it takes them all, and then there is no ending to tell. A seed always runs the same way, so this is what each one gives.
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9], stars = driver => seeds.map(seed => lastPart(driver, undefined, seed)).map(({ stars, ending }) => stars + (ending ? ' ' + ending : ''))
  const all = value => seeds.map(() => value)
  assert.deepEqual(stars({}), all('3'))
  assert.deepEqual(stars({ onward: true }), all('3 left'))
  assert.deepEqual(stars({ careless: true }), ['1 left', '0', '0', '1 left', '1 left', '1 left', '1 left', '0', '1 left'])
  // One who drives on at seven tenths of the pace does look out, and is still hit now and then. Going back is as safe at that pace as at any.
  assert.deepEqual(stars({ pace: .7 }), all('3'))
  assert.deepEqual(stars({ pace: .7, onward: true }), ['2 left', '3 left', '3 left', '3 left', '3 left', '3 left', '2 left', '3 left', '3 left'])
  assert.ok(back.time > on.time + 3, `${back.time} s against ${on.time}`)
  // The game never says which to do.
  for (const { said, stages } of [back, on]) assert.doesNotMatch(said + stages, /Go back|Turn round|Wrong way|Not without/)
  for (const pace of [.8, .7]) assert.deepEqual([lastPart({ pace }).ending, lastPart({ pace, onward: true }).ending], [undefined, 'left'])
})

test('the Garden runs the same way twice on one seed: its mole comes up where the seed says', () => {
  const run = seed => { const game = campaignEvent('garden', 'boss', { seed }), drive = campaignPilot(game, {}), at = []; for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) { game.step(drive()); if (k % 120 === 0) at.push(game.me.car.x, game.me.car.y) } return [...at, game.run.time] }
  for (const seed of [3, 5]) assert.deepEqual(run(seed), run(seed))
})

test('the finale: there is time to think again either way, and to do nothing is to leave him', () => {
  // On for three seconds, and then back.
  let past = 0
  const late = lastPart({}, (game, drive) => game.rule.hud().startsWith('Way') && past++ < 360 ? { ...coast, gas: Math.hypot(game.me.car.vx, game.me.car.vy) < 250, steering: 0 } : drive())
  assert.deepEqual([late.ending, late.stages], [undefined, ['Tow', 'Way', 'Ace', 'Way']])
  // Turned back, and then off after all: Nine is on the rope again.
  const game = campaignEvent('garden', 'boss', { seed: 3 }), drive = campaignPilot(game), away = campaignPilot(game, { onward: true }), ropes = () => game.rule.things().filter(({ kind }) => kind === 'rope').length
  let turned = false
  for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) { game.step(turned ? away() : drive()); if (!turned && game.rule.hud().startsWith('Ace')) { assert.equal(ropes(), 0); turned = true } }
  assert.deepEqual([turned, game.run.result.ending, ropes()], [true, 'left', 2])
  // Whoever only sits there has Button go for him, before the mower is there.
  let sat = 0
  const sitting = lastPart({ onward: true }, (game, drive) => game.rule.hud().startsWith('Way') && sat++ < 14 * 120 ? { ...coast, brake: Math.hypot(game.me.car.vx, game.me.car.vy) > 20 } : drive())
  assert.deepEqual([sitting.ending, sitting.button], ['left', true])
})

test('the gym: weights come down the belt and stand, roll and swing round the circuit, and only a car that dodges, aims and jumps gets its stars', () => {
  const game = campaignEvent('garage', 'task', { seed: 2 }), drive = campaignPilot(game), kinds = new Set()
  let quickest = 0
  for (let k = 0; k < 105 * 120 && game.run.phase !== 'done'; k++) { game.step(drive()); for (const { kind } of game.rule.weights()) kinds.add(kind); quickest = Math.max(quickest, game.rule.belt()) }
  assert.deepEqual([...kinds].sort(), ['bell', 'dumbbell', 'mat', 'plate', 'rack'])
  assert.ok(quickest > 20 && game.run.result.stars >= 2)
  assert.equal(play('garage', 'task', { careless: true }).stars, 0)
})

test('the bees: spilt honey stops them', () => {
  const { run, stars } = play('garden', 'task')
  assert.ok(stars >= 2 && run.time < 90)
  const game = campaignEvent('garden', 'task', { seed: 3 }), drive = campaignPilot(game)
  let before, gained
  for (let k = 0; k < 30 * 120 && gained === undefined; k++) {
    game.step(drive())
    // They are left behind while they eat.
    const { gap, eating } = game.rule.swarm()
    if (eating) before ??= gap
    else if (before !== undefined) gained = gap - before
  }
  assert.ok(gained > 150, 'they fall back by ' + gained)
})

test('a piece of the ticket is within reach of the road in every room, and the two trips open when they should', () => {
  assert.deepEqual(Object.keys(hidesTicket).sort(), rooms.map(({ id }) => id).sort())
  for (const { id } of rooms) {
    const game = campaignEvent(id, 'race', { ticket: true }), { course } = game.race, { piece } = game
    const at = course.locate(piece.x, piece.y, piece.z)
    assert.ok(at.score < course.halfWidth, id + ' ' + at.score.toFixed(0))
    while (game.run.phase === 'countdown') game.step(idle)
    Object.assign(game.me.car, { x: piece.x, y: piece.y, z: piece.z })
    game.step(idle)
    assert.ok(game.run.found, id)
    assert.equal(campaignEvent(id, 'race').piece, undefined)
  }
  const progress = nothingYet()
  assert.deepEqual([tripOpen(progress, 'supermarket'), tripOpen(progress, 'beach')], [false, false])
  record(progress, 'kitchen', 'boss', 1)
  assert.equal(tripOpen(progress, 'supermarket'), true)
  for (const { id } of rooms) progress.seen.push('ticket/' + id)
  assert.deepEqual([ticketsFound(progress), tripOpen(progress, 'beach')], [9, false])
  record(progress, 'garden', 'boss', 1)
  assert.equal(tripOpen(progress, 'beach'), true)
  const open = openRooms(progress).length
  for (const event of eventIds) record(progress, 'supermarket', event, 3)
  assert.equal(openRooms(progress).length, open, 'a trip opens no doors in the house')
})

test('a picture drawn too slowly gets lighter a step at a time, and a pause or one long hold does not count', () => {
  const run = (meter, ms, pictures) => { let steps = 0; for (let i = 0; i < pictures; i++) steps += meter.tick(ms); return steps }
  const good = pace()
  assert.deepEqual([run(good, 16.7, 3000), good.level], [0, 0], 'sixty a second is left alone')
  good.tick(9000)
  assert.deepEqual([run(good, 16.7, 300), good.level], [0, 0])
  const slow = pace()
  assert.equal(run(slow, 33, 30), 0, 'not in the first second')
  assert.equal(run(slow, 33, 100), 1)
  assert.equal(run(slow, 33, 3000), 1, 'and no further than the lightest')
  assert.equal(slow.level, sharpness.length - 1)
})

test('a phone saving its battery is not taken for a slow one', () => {
  const many = (...ms) => Array.from({ length: 60 }, (_, i) => ms[i % ms.length])
  // Low Power Mode as a real iPhone showed it: 33 ms, with one picture in eight early and the next as late.
  assert.equal(saving(many(33, 33, 33, 17, 50, 33, 33, 33)), true)
  assert.equal(saving(many(16.7)), false)
  assert.equal(saving(many(8.3)), false)
  assert.equal(saving(many(16.7, 33, 50)), false, 'a phone that is only busy')
  assert.equal(saving([33, 33, 33]), false, 'too few to say')
  const held = pace(0, () => tooSlowSaving)
  for (let i = 0; i < 3000; i++) held.tick(33.3)
  assert.equal(held.level, 0, 'thirty a second is all it is allowed')
  for (let i = 0; i < 300; i++) held.tick(50)
  assert.ok(held.level > 0, 'slower than that is slow')
})

test('the campaign steers as the game does: the stick, or the bar for whoever chose it', () => {
  assert.match(read('../campaign.html'), /data-drive-stick/)
  const hands = read('../src/campaign/hands.ts')
  assert.match(hands, /savedSteering\(\)/)
  for (const file of ['campaign-page', 'opening-page']) assert.match(read(`../src/campaign/${file}.ts`), /hands\.apply\(controls, (asSeen\()?me\.car/)
})

test('every strip has a few panels that say what they show, and the drawings are whole', () => {
  const all = ['prologue', 'opening', 'ending', 'ending/left', 'loft', 'garden/found', 'garden/left', 'beach/open/left', 'beach/end/left', ...[...rooms, ...trips].flatMap(({ id }) => ['open', 'race', 'task', 'boss', 'end'].map(part => id + '/' + part))]
  assert.deepEqual(Object.keys(captions).sort(), all.sort())
  for (const id of all) {
    const panels = strip(id, '#ffffff')
    assert.ok(panels.length >= 1 && panels.length <= 5, id)
    assert.equal(captions[id].length, panels.length, id + ' has words for every panel')
    for (const words of captions[id]) assert.ok(words.length > 5 && words.length < 125, id + ': ' + words)
    for (const { alt, art } of panels) {
      assert.ok(alt.length > 15 && !alt.includes('"') && !/undefined|NaN/.test(art), id)
      for (const tag of ['g', 'svg', 'text']) assert.equal((art.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length, (art.match(new RegExp(`</${tag}>`, 'g')) ?? []).length, id + ' ' + tag)
    }
  }
})

test('Ace is frightened, not wicked: he cracks a little in each room, and has the photo’s last corner from the Study to the end', () => {
  const told = id => captions[id].join(' ')
  for (const [id, words] of [['bedroom/open', /“Nine’s gone,” says Ace\. “I looked\.”/], ['bathroom/boss', /flinches.*shower/], ['living/boss', /isn’t Ace.*lava.*Ace is caught/], ['kitchen/task', /“I was scared\.”/], ['kitchen/boss', /put it right by himself/], ['garage/end', /Ace has gone, and so has the mower/], ['garden/boss', /Ace has gone in first.*a year late/]]) assert.match(told(id), words)
  // The fan blows it out into the garden, he is the first to get to it there, and it is he who gives it back.
  assert.match(told('desk/task'), /corner has blown out into the garden/)
  assert.match(told('desk/end'), /Ace gets to it first/)
  assert.match(told('garden/end'), /“I drove past you both,”.*gives back the corner.*him, driving past/)
  assert.match(told('ending/left'), /corner.*himself on it/)
  // And it is he who is drawn on it, in both endings.
  for (const [id, i] of [['garden/end', 2], ['ending/left', 0]]) assert.match(strip(id, '#ffffff')[i].alt, /corner.*gold car.*number 1, driving past/)
  // Left behind, he leaves it on the step, and is not in the last picture. Each ending is told once, whichever comes first.
  assert.match(told('ending/left'), /Nobody saw Ace leave these.*corner.*gap/)
  const last = id => strip(id, '#ffffff').at(-1).art.includes('#e0a326')
  assert.deepEqual([last('ending'), last('ending/left')], [true, false])
})

test('after the finale Ace is one of the crew at the Beach only for whoever went back for him', () => {
  const left = ['garden/left', 'ending/left', 'loft'], back = ['garden/end', 'ending', 'loft']
  for (const id of ['beach/open', 'beach/end']) {
    assert.deepEqual([toldAs(id, []), toldAs(id, back), toldAs(id, left)], [id, id, id + '/left'])
    // The way it went is kept when the finale is won, so a comic that was never watched does not matter.
    assert.deepEqual([toldAs(id, ['ace/left']), toldAs(id, ['ace/fetched']), toldAs(id, ['ace/left', 'ace/fetched'])], [id + '/left', id, id])
    // Both endings seen, in any order: he has been fetched.
    assert.deepEqual([toldAs(id, [...left, ...back]), toldAs(id, [...back, ...left])], [id, id])
    // He is in both drawings, full size beside the others in one and far off in the other.
    const aces = name => [...strip(name, '#ffffff')[0].art.matchAll(/scale\((-?[\d.]+) [\d.]+\)">\s*<path [^>]*fill="#e0a326"/g)].map(found => Math.abs(found[1]))
    const [near] = aces(id), [far] = aces(id + '/left')
    assert.deepEqual([aces(id).length, aces(id + '/left').length], [1, 1])
    assert.ok(far < near * .7, `${id}: ${far} beside ${near}`)
  }
  assert.match(captions['beach/open/left'][0], /Ace.*on his own/)
  assert.match(captions['beach/end/left'][0], /room in the row/)
  assert.match(strip('beach/end/left', '#ffffff')[0].art, /stroke-dasharray/)
  // Every other strip is told one way, and none of those that can come after the finale has him in it.
  for (const id of ['garden/end', 'ending', 'loft', 'beach/boss', 'supermarket/open', 'supermarket/boss', 'supermarket/end']) assert.equal(toldAs(id, left), id)
  for (const id of ['loft', 'beach/boss', 'supermarket/open', 'supermarket/boss', 'supermarket/end']) assert.doesNotMatch(captions[id].join(' '), /Ace/)
  // The page asks before it shows a strip, and before it decides whether the last one has been seen.
  assert.match(read('../src/campaign/campaign-page.ts'), /const id = toldAs\(name, progress\.seen\)/)
})

test('the campaign is a test page that is built and served, and that only the home screen\'s hidden line leads to', () => {
  assert.match(read('../vite.config.ts'), /campaign: 'campaign\.html'/)
  // The one way in: the home screen's line, which looks and reads as the line alone and which the keyboard skips.
  assert.equal(read('../index.html').match(/campaign/gi).length, 2)
  assert.match(read('../index.html'), /<p class="home-line"><a class="home-secret" href="\.\/campaign\.html" tabindex="-1" draggable="false">No racing indoors\.<\/a><\/p>/)
  assert.match(read('../src/menus.css'), /\.home-secret[^{]*\{ color: inherit; text-decoration: none; cursor: inherit;/)
  assert.match(read('../server/start.ts'), /path === '\/campaign\.html' \? campaign/)
  for (const file of ['../index.html', '../garage-shed.html', '../src/main.ts', '../src/menus.ts', '../src/courses.ts', '../server/rooms.ts']) assert.doesNotMatch(file === '../index.html' ? read(file).replace(/<!--[^>]*hidden way in[^>]*-->\s*|<a class="home-secret" href="\.\/campaign\.html" tabindex="-1" draggable="false">/g, '') : read(file), /campaign/i, file)
  // It opens on a race, not on the run seen from behind the car: that is kept for the finale.
  assert.match(read('../src/campaign/campaign-page.ts'), /opening-page\.ts/)
  assert.equal(read('../src/campaign/campaign-page.ts').match(/long-grass\.html/g).length, 1)
  assert.match(read('../src/campaign/campaign-page.ts'), /comics\(before\(progress, here!, event\), \(\) => \{ if \(event === 'boss' && here === 'garden'\) location\.href = '\.\/long-grass\.html\?finale=1'/)
})

test('a page without a "Now playing" line still gets its sound, once', () => {
  // Without this the sound failed after its song had started, and every touch started one more.
  const sound = read('../src/garage/sound.ts')
  assert.match(sound, /getElementById\('playing'\)\n/)
  assert.match(sound, /if \(!playing\) return/)
})

test('the lava takes whoever is on the floor, and a cushion goes down under a car that stays on it', () => {
  const game = campaignEvent('living', 'boss', { seed: 2 }), { car } = game.me, idle = { left: false, right: false, gas: false, brake: false }, pads = game.rule.lava().pads
  assert.ok(pads.length >= 20 && pads.every(({ x, y }) => Math.hypot(x - car.x, y - car.y) > 100), 'nothing lies where the cars line up')
  // Each is really there to be driven on, higher than the lava comes.
  const cushion = pads.find(({ kind }) => kind === 'cushion'), solid = pads.find(pad => pad.pair === cushion.pair && pad !== cushion)
  const stand = pad => Object.assign(car, { x: pad.x, y: pad.y, z: pad.z + 18, vx: 0, vy: 0, vz: 0, phase: 'surface' })
  const stay = (pad, waves) => { stand(pad); let seen = 0, hot = false; for (let k = 0; k < 120 * 40 && seen < waves; k++) { game.step(idle); const now = game.rule.hud().startsWith('Stay'); if (hot && !now) seen++; hot = now } }
  for (let k = 0; k < 120 * 10 && game.run.phase === 'countdown'; k++) game.step(idle)
  assert.equal(game.run.phase, 'running')
  stay(solid, 1)
  assert.ok(car.z > lavaRules.level, 'the books hold it up')
  assert.match(game.rule.hud(), /3 lives/)
  stay(cushion, 1)
  assert.equal(cushion.sunk, 1)
  assert.match(game.rule.hud(), /2 lives/)
  assert.equal(solid.sunk, 0)
})

test('the lava leaves a car burnt as long as the hob does, or until it is out of it, and only one that it has taken a life from', () => {
  const hob = lavaRules.black
  /** Seconds that the car is burnt from the moment it loses a life, standing where `place` puts it before and after that. */
  const burnt = (before, after) => {
    const game = campaignEvent('living', 'boss', { seed: 2 }), { car } = game.me, solid = game.rule.lava().pads.find(({ kind }) => kind !== 'cushion')
    const up = () => Object.assign(car, { x: solid.x, y: solid.y, z: solid.z + 18, vx: 0, vy: 0, vz: 0, phase: 'surface' })
    let lost = false, steps = 0
    for (let k = 0; k < 120 * 14; k++) {
      if (lost ? after : before) up()
      game.step(idle)
      const taken = game.run.moments.splice(0).includes('grab')
      assert.ok(!game.rule.lava().burnt || lost || taken, 'not before it loses a life')
      lost ||= taken
      steps += Number(game.rule.lava().burnt)
    }
    return { lost, seconds: steps / 120 }
  }
  const kept = burnt(true, true), climbed = burnt(false, true), stayed = burnt(false, false)
  assert.deepEqual(kept, { lost: false, seconds: 0 })
  assert.ok(climbed.lost && Math.abs(climbed.seconds - hob) < .03, climbed.seconds + ' s')
  assert.ok(stayed.lost && stayed.seconds > hob + .5 && stayed.seconds < lavaRules.lasts[0] + lavaRules.drains, stayed.seconds + ' s in it')
  // The hob's own time: a car on it is burnt until it begins to fade.
  const session = kitchenSession(), { car } = session.state, [, burner] = kitchen.hazards.burners
  session.hazards.clock.time = Array.from({ length: 120 }, (_, i) => i / 20).find(t => burnerAt(1, t).flame > .9)
  Object.assign(car, { x: burner.x, y: burner.y + burner.reach - 12, z: burner.z })
  let steps = 0
  for (let k = 0; k < 20 && car.phase !== 'crashed'; k++) session.tick(idle)
  for (; car.wreck?.fade === 1; steps++) session.tick(idle)
  assert.ok(Math.abs(steps / 120 - hob) < .03, steps / 120 + ' s on the hob')
})

test('dinner rush sends down plates, bowls and mugs, each lands where its ring was, and only catches a car that is there', () => {
  const game = campaignEvent('kitchen', 'boss', { seed: 3 }), drive = campaignPilot(game), kinds = new Set(), fallen = new Set()
  for (let k = 0; k < 120 * 260 && game.run.phase !== 'done'; k++) {
    game.step(drive())
    const smashed = game.run.moments.splice(0).filter(moment => moment === 'smash').length, { dishes } = game.rule.crockery()
    let landed = 0
    for (const dish of dishes) {
      kinds.add(dish.kind)
      const { up } = dishPose(dish)
      if (dish.age < dish.due) assert.ok(up > 0, 'still in the air')
      else if (!fallen.has(dish.id)) { fallen.add(dish.id); landed++; assert.ok(up < 80, 'on the road as it smashes') }
    }
    assert.equal(landed, smashed)
    assert.equal(game.rule.marks().length, dishes.filter(({ age, due }) => age < due).length)
  }
  assert.deepEqual([...kinds].sort(), ['bowl', 'mug', 'plate'])
  assert.ok(fallen.size > 20)
})

test('a near miss is one that only just missed, and it fills a quarter of the boost meter', () => {
  const car = { x: 0, y: 0, z: 0, phase: 'surface', charge: .5 }, told = [], reach = 36
  // Something that lands: inside its reach is a hit, and a car's length and a half beyond it is nothing at all.
  assert.equal(justMissed(car, { x: reach - 1, y: 0, z: 0 }, reach), false)
  assert.equal(justMissed(car, { x: reach + nearMiss.within - 1, y: 0, z: 0 }, reach), true)
  assert.equal(justMissed(car, { x: reach + nearMiss.within + 1, y: 0, z: 0 }, reach), false)
  assert.equal(justMissed({ ...car, phase: 'crashed' }, { x: reach + 5, y: 0, z: 0 }, reach), false, 'a wreck has had enough')
  assert.equal(justMissed(car, { x: reach + 5, y: 0, z: 90 }, reach), false, 'on the shelf above')
  closeCall(car, name => told.push(name))
  assert.deepEqual([car.charge, told], [.5 + nearMiss.charge, ['close']])
  for (let i = 0; i < 4; i++) closeCall(car, () => {})
  assert.equal(car.charge, 1, 'and no more than full')

  // What follows the car has it at 34 units: a second for each step here.
  const escaped = narrowEscapes(34), gaps = steps => steps.map(([gap, caught = false, seconds = 1]) => escaped(gap, caught, seconds))
  assert.deepEqual(gaps([[400], [200], [150]]), [false, false, false], 'it was never near')
  assert.deepEqual(gaps([[60], [100], [130], [300]]), [false, false, true, false], 'near, then left behind: once')
  assert.deepEqual(gaps([[60], [130]]), [false, false], 'not again so soon')
  assert.deepEqual(gaps([[60, false, 5], [20, true], [300]]), [false, false, false], 'caught is not a near miss')
  assert.deepEqual(gaps([[60, false, 5], [200], [300]]), [false, false, false], 'nor is one that dropped back by itself')
  assert.deepEqual(gaps([[60, false, 5], [95], [128]]), [false, false, true])

  // A floor that turns: the seconds until it does, and whether the car is dry.
  const calls = steps => { const inTime = lastMoment(); return steps.map(([left, dry, caught]) => inTime(left, dry, caught)) }
  assert.deepEqual(calls([[2, false], [.5, false], [.2, true], [.1, true], [-.3, true]]), [false, false, true, false, false], 'up with a fifth of a second to go, once')
  assert.deepEqual(calls([[2, false], [1, true], [.5, true], [-.2, true]]), [false, false, false, false], 'in good time')
  assert.deepEqual(calls([[2, false], [.5, false], [-.1, false, true], [-.3, true]]), [false, false, false, false], 'caught')
  assert.deepEqual(calls([[2, false], [.5, false], [-.4, true]]), [false, false, true], 'still in the air as it turned, and down dry')
  assert.deepEqual(calls([[2, false], [.5, false], [-2, true]]), [false, false, false], 'long after')
})

test('near misses happen in the bosses: each is counted, puts the boost up, and a car that only sits there gets none', () => {
  /** Plays it, and says how many there were. */
  function shaves(game, drive, seconds = 300) {
    let close = 0
    for (let k = 0; k < seconds * 120 && game.run.phase !== 'done'; k++) {
      const had = game.me.car.charge ?? 1
      game.step(drive())
      const now = game.run.moments.splice(0).filter(moment => moment === 'close').length
      if (now) assert.ok(game.me.car.charge >= Math.min(1, had + nearMiss.charge * now) - .01, 'the boost goes up')
      close += now
    }
    assert.equal(game.run.close, close)
    const done = game.done()
    assert.ok(done >= 0 && done <= 1, 'how far it got is a share of the way')
    return close
  }
  // Crockery, a thrown toy, the cue ball, the lava, the tide, tins and the cat: the game's own driver cuts some of them fine. At the tide it parks on a mound early, and it is a slower one that cuts it fine.
  for (const [name, seed, driver] of [['kitchen/boss', 3], ['nursery/boss', 3], ['games/boss', 1], ['living/boss', 2], ['beach/boss', 3, { pace: .6 }], ['supermarket/boss', 3], ['desk/boss', 1]]) {
    const [room, event] = name.split('/'), game = campaignEvent(room, event, { seed })
    assert.ok(shaves(game, campaignPilot(game, driver)) >= 1, name)
  }
  // The wave nearly has a slow driver, who gets away with it.
  const slow = campaignEvent('bathroom', 'boss', { seed: 1 })
  assert.ok(shaves(slow, campaignPilot(slow, { pace: .7 })) >= 2)
  assert.ok(slow.run.result.stars >= 1)
  const parked = campaignEvent('bathroom', 'boss', { seed: 1 })
  assert.equal(shaves(parked, () => idle), 0, 'being caught is not a near miss')
  // The giant's hand is no near miss: once they are awake it has the car.
  const woken = campaignEvent('bedroom', 'boss', { seed: 3 }), lead = campaignPilot(woken)
  while (woken.run.time < 6) woken.step(lead())
  woken.run.noise = 1.05
  assert.equal(shaves(woken, campaignPilot(woken, { careless: true })), 0)
  assert.equal(woken.run.result.stars, 0)
  assert.ok(woken.done() > 0 && woken.done() < .8, 'caught part of the way through its laps')
})

test('whoever loses is told how far they got, and is back in after a shorter countdown', () => {
  assert.deepEqual([undefined, 0, .39, .4, .79, .8, 1].map(lostTitle), ['Not this time', 'Not this time', 'Not this time', 'Getting there', 'Getting there', 'So close', 'So close'])
  // Run down by the trolley a third of the way round: a car that never moves has got nowhere.
  const parked = campaignEvent('supermarket', 'boss', { seed: 2 })
  for (let k = 0; k < 120 * 120 && parked.run.phase !== 'done'; k++) parked.step(idle)
  assert.equal(parked.run.result.stars, 0)
  assert.ok(parked.done() < .5, parked.done().toFixed(2))
  // A task with things to collect is measured against what earns its first star.
  const bubbles = campaignEvent('nursery', 'task', { seed: 2 })
  assert.equal(bubbles.done(), 0)
  bubbles.run.taken = rules.bubbles.stars[0] / 2
  assert.equal(bubbles.done(), .5)
  // Nobody loses a race.
  assert.equal(campaignEvent('bedroom', 'race').done(), undefined)

  const count = options => { const game = campaignEvent('bathroom', 'boss', options), heard = []; for (let k = 0; k < 4 * 120 && game.run.phase === 'countdown'; k++) { game.step(idle); heard.push(...game.run.moments.splice(0)) } return [game.run.time > 0, heard.filter(name => name === 'beep' || name === 'go')] }
  assert.deepEqual(count({}), [true, ['beep', 'beep', 'go']])
  assert.deepEqual(count({ again: true }), [true, ['beep', 'go']])
  assert.ok(rules.again < rules.countdown)
})

test('the words match the rules: doors name the boss as its card does, and air hockey says what the clock is for', () => {
  const page = read('../src/campaign/campaign-page.ts'), hockey = read('../src/campaign/hockey.ts')
  for (const room of [...rooms, ...trips]) assert.ok(page.includes(`boss: { name: '${room.boss}'`), room.name + ': ' + room.boss)
  assert.match(page, /first to five goals, or ahead when the clock runs out/)
  assert.equal(hockeyRules.goals, 5)
  assert.match(hockey, /or ahead when time is up/)
  assert.match(hockey, /Next goal wins/)
  // Things to collect are counted against all there are, with what is needed beside it until that is done.
  assert.match(page, /tally\?\.\(run\.taken\)/)
  assert.doesNotMatch(page, /' of ' \+ collect\.stars\[0\]/)
})
