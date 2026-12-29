// The campaign in rough: the house and its doors, and each event played by a computer driver. Nobody plays it here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { awakeBaby, lightSleep } from '../src/campaign/awake-baby.ts'
import { pace, sharpness } from '../src/campaign/care.ts'
import { campaignEvent, onBed, rules } from '../src/campaign/events.ts'
import { eventIds, helpAfter, helped, hourNow, mergeProgress, nothingYet, openRooms, readProgress, record, rooms, starsIn } from '../src/campaign/house.ts'
import { openingRace } from '../src/campaign/opening.ts'
import { aiDriver } from '../server/ai-driver.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { strip } from '../src/campaign/strips.ts'
import { handAt } from '../src/nursery/baby.ts'
import { nursery } from '../src/nursery/nursery-course.ts'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8'), idle = { left: false, right: false, gas: false, brake: false }
function play(room, event, driver = {}, options = { seed: 3 }) {
  const game = campaignEvent(room, event, options), drive = campaignPilot(game, driver), moments = []
  for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) { game.step(drive()); moments.push(...game.run.moments.splice(0)) }
  assert.equal(game.run.phase, 'done', room + ' ' + event)
  return { game, run: game.run, stars: game.run.result.stars, moments }
}

test('the opening is a race, then the mower: every kind of driver gets to the end of it, and Ace gets away', () => {
  for (const pace of [1, .85, .65]) {
    const game = openingRace(), { run, me, rules, rivals } = game, mind = aiDriver(game.race.course, 4, pace), moments = []
    let started = 0, closest = Infinity
    for (let k = 0; k < 120 * 120 && run.phase !== 'done'; k++) {
      game.step(mind.drive(me))
      for (const moment of run.moments.splice(0)) { moments.push(moment); if (moment === 'mower') started = run.time }
      if (run.phase === 'chased') closest = Math.min(closest, rules.chase.gap)
    }
    assert.equal(run.phase, 'done')
    assert.deepEqual(moments, ['beep', 'beep', 'go', 'mower', 'end'])
    assert.ok(started > 25 && run.time - started > 6 && run.time - started < 20 && run.time < 75, `raced ${started.toFixed(0)} s of ${run.time.toFixed(0)}`)
    assert.ok(closest < 620, 'the mower came within ' + closest.toFixed(0))
    assert.equal(rivals[0].gone, false, 'Ace drove on')
  }
  // Nobody has to win it: a driver who stops when the mower comes is caught, and the story goes on just the same.
  const game = openingRace(), mind = aiDriver(game.race.course, 4, 1)
  for (let k = 0; k < 120 * 120 && game.run.phase !== 'done'; k++) game.step(game.run.phase === 'racing' || game.run.phase === 'countdown' ? mind.drive(game.me) : { ...idle, brake: true })
  assert.deepEqual([game.run.phase, game.rules.chase.phase], ['done', 'caught'])
})

test('the house starts in the Bedroom, and finishing each event once always opens the next door', () => {
  const progress = nothingYet()
  assert.deepEqual(openRooms(progress).map(room => room.id), ['bedroom'])
  assert.equal(hourNow(progress), 7)
  assert.equal(rooms.length, 9)
  rooms.forEach((room, i) => {
    assert.equal(openRooms(progress).length, i + 1, room.name)
    const opened = eventIds.map(event => record(progress, room.id, event, 1))
    assert.deepEqual(opened, [false, false, i < 8], 'the third one opens it')
  })
  assert.equal(hourNow(progress), 15, 'an hour before the mower')
  // Extra stars from the others stand in for a boss that will not be beaten, and a worse try never takes any away.
  const stuck = nothingYet()
  record(stuck, 'bedroom', 'race', 2)
  assert.equal(record(stuck, 'bedroom', 'task', 1), false, 'not before the boss has been faced')
  assert.equal(record(stuck, 'bedroom', 'boss', 0), true, 'and losing to it is enough')
  record(stuck, 'bedroom', 'race', 1)
  assert.equal(starsIn(stuck, 'bedroom'), 3)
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
  everything.seen = ['opening', ...rooms.flatMap(room => ['open', 'boss', 'end'].map(part => room.id + '/' + part))]
  assert.ok(JSON.stringify(everything).length < 1500, JSON.stringify(everything).length + ' characters')
})

test('races: in both rooms a quick driver beats the rival and Ace, and a slow one still finishes with a star', () => {
  for (const room of ['bedroom', 'nursery']) {
    const quick = play(room, 'race'), slow = play(room, 'race', { pace: .72 })
    assert.equal(quick.stars, 3, room)
    assert.equal(slow.stars, 1, room)
    assert.ok(quick.run.time > 90 && quick.run.time < 160, room + ' ' + quick.run.time.toFixed(0) + ' s')
    assert.deepEqual(quick.moments.slice(0, 3), ['beep', 'beep', 'go'])
  }
})

test('tasks: steering for each thing wins all of them, and driving down the middle is not enough', () => {
  for (const [room, { stars, count }] of [['nursery', rules.bubbles], ['bedroom', rules.glow]]) {
    const good = play(room, 'task'), lazy = play(room, 'task', { careless: true })
    assert.deepEqual([good.stars, good.run.taken], [3, count], room)
    assert.ok(lazy.stars === 0 && lazy.run.taken < stars[0], room + ' ' + lazy.run.taken)
  }
  // Each glow star adds time, two are lit at once, and taking the further one gives the nearer one up.
  const game = campaignEvent('bedroom', 'task'), { run, pickups, me } = game
  while (run.phase === 'countdown') game.step(idle)
  assert.deepEqual(pickups.map(({ shown }) => shown).slice(0, 4), [true, true, false, false])
  const { x, y, z } = pickups[1], before = run.clock
  Object.assign(me.car, { x, y, z })
  game.step(idle)
  assert.deepEqual([run.taken, pickups[0].taken, pickups[0].shown, pickups[2].shown, pickups[3].shown], [1, false, false, true, true])
  assert.ok(Math.abs(run.clock - before - 2 * rules.glow.each) < .02)
})

test('the baby: keeping to the far side is never touched, holding the middle is, and too many grabs is a loss', () => {
  for (const pace of [1, .87]) assert.deepEqual([play('nursery', 'boss', { pace }).stars, play('nursery', 'boss', { pace }).run.grabs], [3, 0])
  const held = play('nursery', 'boss', { pace: .78, careless: true })
  assert.deepEqual([held.stars, held.run.grabs], [0, rules.baby.grabs + 1])
  assert.equal(play('nursery', 'boss', {}, { help: true }).stars, 2, 'help costs the third star')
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
  run(14, (act, hand) => { there ||= hand?.spot.side === 'back' })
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
  assert.deepEqual([loud.stars, loud.run.noise], [0, 1])
  const [lap, alarm, snooze] = ['lap', 'alarm', 'snooze'].map(name => quiet.moments.indexOf(name))
  assert.ok(lap >= 0 && alarm > lap && snooze > alarm && quiet.moments.filter(name => name === 'alarm').length === 1)
  // Standing still never wakes anyone.
  const parked = campaignEvent('bedroom', 'boss')
  for (let k = 0; k < 30 * 120; k++) parked.step(idle)
  assert.equal(parked.run.noise, 0)
  assert.equal(onBed({ x: -400, y: -900, z: 280 }), true)
  assert.equal(onBed({ x: -400, y: -1160, z: 0 }), false, 'under it')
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

test('the campaign steers as the game does: the stick, or the bar for whoever chose it', () => {
  assert.match(read('../campaign.html'), /data-drive-stick/)
  const hands = read('../src/campaign/hands.ts')
  assert.match(hands, /savedSteering\(\)/)
  for (const file of ['campaign-page', 'opening-page']) assert.match(read(`../src/campaign/${file}.ts`), /hands\.apply\(controls, me\.car\)/)
})

test('every strip has a few panels that say what they show, and the drawings are whole', () => {
  for (const id of ['opening', ...['bedroom', 'nursery'].flatMap(room => ['open', 'boss', 'end'].map(part => room + '/' + part))]) {
    const panels = strip(id, '#ffffff')
    assert.ok(panels.length >= 1 && panels.length <= 4, id)
    for (const { alt, art } of panels) {
      assert.ok(alt.length > 15 && !alt.includes('"') && !/undefined|NaN/.test(art), id)
      for (const tag of ['g', 'svg', 'text']) assert.equal((art.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length, (art.match(new RegExp(`</${tag}>`, 'g')) ?? []).length, id + ' ' + tag)
    }
  }
})

test('the campaign is a test page that is built and served, and that no menu leads to', () => {
  assert.match(read('../vite.config.ts'), /campaign: 'campaign\.html'/)
  assert.match(read('../server/start.ts'), /path === '\/campaign\.html' \? campaign/)
  for (const file of ['../index.html', '../garage-shed.html', '../src/main.ts', '../src/menus.ts', '../src/courses.ts', '../server/rooms.ts']) assert.doesNotMatch(read(file), /campaign/i, file)
  // It opens on a race, not on the run seen from behind the car: that is kept for the finale.
  assert.match(read('../src/campaign/campaign-page.ts'), /opening-page\.ts/)
  assert.doesNotMatch(read('../src/campaign/campaign-page.ts'), /long-grass\.html/)
})

test('a page without a "Now playing" line still gets its sound, once', () => {
  // Without this the sound failed after its song had started, and every touch started one more.
  const sound = read('../src/garage/sound.ts')
  assert.match(sound, /getElementById\('playing'\)\n/)
  assert.match(sound, /if \(!playing\) return/)
})
