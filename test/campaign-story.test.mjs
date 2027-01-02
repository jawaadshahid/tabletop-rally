// The order of the campaign: which doors and events are open, and that every strip of the comic is told once, in its place, whatever
// a driver does. The page's own way through it (campaign-page.ts) is followed here by `tell`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { after, again, before, bothEndings, onTheWay, theEnd } from '../src/campaign/beats.ts'
import { afterScene, captions } from '../src/campaign/captions.ts'
import { campaignEvent, collecting } from '../src/campaign/events.ts'
import { doorNeeds, eventIds, eventNeeds, eventOpen, helpAfter, mergeProgress, nothingYet, openRooms, readProgress, record, rooms, tripOpen, trips } from '../src/campaign/house.ts'
import { campaignPilot } from '../src/campaign/pilot.ts'
import { strip, toldAs } from '../src/campaign/strips.ts'

const page = readFileSync(new URL('../src/campaign/campaign-page.ts', import.meta.url), 'utf8')
const ids = progress => openRooms(progress).map(({ id }) => id)
/** What the page does with a list of strips: shows each, and notes that it has. */
const tell = (progress, list, told = []) => { for (const name of list) { const id = toldAs(name, progress.seen); assert.ok(!progress.seen.includes(id), id + ' is told twice'); progress.seen.push(id); told.push(id) } return told }

test('in a room the race opens the task, the task the boss, and only the boss beaten the next door', () => {
  const progress = nothingYet(), open = () => eventIds.map(event => eventOpen(progress, 'bedroom', event))
  assert.deepEqual(open(), [true, false, false])
  assert.equal(eventNeeds(progress, 'bedroom', 'task'), 'Finish the race first.')
  assert.match(eventNeeds(progress, 'bedroom', 'boss'), /race.*task/)
  record(progress, 'bedroom', 'race', 1)
  assert.deepEqual(open(), [true, true, false])
  assert.match(eventNeeds(progress, 'bedroom', 'boss'), /^Win the task first/)
  record(progress, 'bedroom', 'task', 0)
  assert.deepEqual(open(), [true, true, false], 'a lost task opens nothing')
  record(progress, 'bedroom', 'task', 1)
  assert.deepEqual(open(), [true, true, true])
  for (let i = 0; i < 5; i++) assert.equal(record(progress, 'bedroom', 'boss', 0), false)
  assert.deepEqual(ids(progress), ['bedroom'])
  assert.equal(doorNeeds(progress, 'nursery'), 'Beat the boss in the Bedroom to open the Nursery.')
  assert.match(doorNeeds(progress, 'garden'), /one at a time.*Bedroom/)
  assert.equal(record(progress, 'bedroom', 'boss', 1), true)
  assert.deepEqual(ids(progress), ['bedroom', 'nursery'])
  for (const room of trips) assert.ok(doorNeeds(progress, room.id).length > 20 && !tripOpen(progress, room.id))
  // ?all=1 opens every event as well as every door.
  assert.match(page, /open = allOpen \|\| eventOpen\(progress, id, event\)/)
  assert.match(page, /const isOpen = \(id: CourseId\) => allOpen \|\|/)
})

test('an older save keeps every room it has a star in, and goes on in the strict order from the furthest', () => {
  const save = (stars, lost = {}) => readProgress(JSON.stringify({ stars, lost, seen: ['opening'] }))
  // The Nursery had opened on a boss that was lost, and has been played in: it stays open, and the Bathroom waits for the Nursery's boss.
  const played = save({ 'bedroom/race': 3, 'nursery/race': 2 }, { 'bedroom/boss': 2 })
  assert.deepEqual(ids(played), ['bedroom', 'nursery'])
  assert.match(doorNeeds(played, 'bathroom'), /Nursery/)
  record(played, 'nursery', 'task', 1); record(played, 'nursery', 'boss', 0)
  assert.deepEqual(ids(played), ['bedroom', 'nursery'])
  record(played, 'nursery', 'boss', 1)
  assert.deepEqual(ids(played), ['bedroom', 'nursery', 'bathroom'])
  // It had opened the same way and nothing was ever won there: it is shut until the boss is beaten.
  assert.deepEqual(ids(save({ 'bedroom/race': 3, 'bedroom/task': 2 }, { 'bedroom/boss': 1 })), ['bedroom'])
  // Well on, with two bosses only ever lost to.
  const far = save({ 'bedroom/race': 3, 'bedroom/task': 3, 'nursery/race': 3, 'nursery/task': 3, 'bathroom/race': 3, 'bathroom/boss': 1, 'desk/race': 1 }, { 'bedroom/boss': 1, 'nursery/boss': 4 })
  assert.deepEqual(ids(far), ['bedroom', 'nursery', 'bathroom', 'desk'])
  // What was won out of order is still there to be played.
  assert.equal(eventOpen(far, 'bathroom', 'boss'), true)
  // Finished: everything is open.
  assert.equal(ids(save(Object.fromEntries(rooms.flatMap(({ id }) => eventIds.map(event => [id + '/' + event, 1]))))).length, 9)
  // A star won with every door open for testing opens none of them for real.
  assert.deepEqual(ids(save({ 'garden/race': 3 })), ['bedroom'])
  // Two devices' saves made into one open at least as much as either.
  assert.ok(openRooms(mergeProgress(played, far)).length >= Math.max(openRooms(played).length, openRooms(far).length))
})

test('played through from the start, every strip is told once and in order, with a lost try before every win', () => {
  for (const way of ['fetched', 'left']) {
    const progress = nothingYet(), told = []
    tell(progress, ['prologue', 'opening'], told)
    for (const { id } of [...rooms, trips[0]]) {
      tell(progress, onTheWay(progress, id), told)
      for (const event of eventIds) {
        assert.ok(eventOpen(progress, id, event), id + ' ' + event)
        tell(progress, before(progress, id, event), told)
        const sofar = told.length
        for (let i = 0; i < 2; i++) { record(progress, id, event, 0); assert.deepEqual([after(progress, id, event), before(progress, id, event)], [[], []], 'a lost try tells nothing, and trying again repeats nothing') }
        assert.equal(told.length, sofar)
        record(progress, id, event, 1)
        if (id === 'garden' && event === 'boss') progress.seen.push('ace/' + way)
        tell(progress, after(progress, id, event, id === 'garden' && event === 'boss' ? way : undefined), told)
        assert.deepEqual(after(progress, id, event), [], 'and winning it again nothing more')
      }
      assert.deepEqual(theEnd(progress), [])
    }
    const room = id => ['open', 'race', 'task', 'boss', 'end'].map(part => id + '/' + part)
    assert.deepEqual(told, ['prologue', 'opening', ...rooms.slice(0, 8).flatMap(({ id }) => room(id)), ...room('garden').slice(0, 4), ...way === 'left' ? ['garden/left', 'ending/left'] : ['garden/end', 'ending'], 'loft', ...room('supermarket')])
    // The other way, on another try.
    progress.seen.push('ace/' + (way === 'left' ? 'fetched' : 'left'))
    assert.equal(bothEndings(progress), false)
    assert.deepEqual(tell(progress, after(progress, 'garden', 'boss', way === 'left' ? 'fetched' : 'left')), way === 'left' ? ['garden/end', 'ending'] : ['garden/left', 'ending/left'])
    assert.equal(bothEndings(progress), true)
  }
})

test('a strip that was walked out on is told before anything that depends on it', () => {
  const progress = nothingYet()
  tell(progress, ['prologue', 'opening', ...onTheWay(progress, 'bedroom')])
  // The race is won, and the driver goes back to the card and from there to the task.
  record(progress, 'bedroom', 'race', 2)
  assert.deepEqual(before(progress, 'bedroom', 'task'), ['bedroom/race'])
  tell(progress, before(progress, 'bedroom', 'task'))
  record(progress, 'bedroom', 'task', 1)
  assert.deepEqual(before(progress, 'bedroom', 'boss'), ['bedroom/task', 'bedroom/boss'])
  tell(progress, before(progress, 'bedroom', 'boss'))
  // The boss is beaten, and they leave for the house by the card: the way in to the next room has the end of this one first.
  record(progress, 'bedroom', 'boss', 1)
  assert.deepEqual(onTheWay(progress, 'nursery'), ['bedroom/end', 'nursery/open'])
  // The end of the story waits at the door of the house.
  for (const { id } of rooms) for (const event of eventIds) record(progress, id, event, 1)
  progress.seen.push('ace/left')
  assert.deepEqual(theEnd(progress), ['garden/left', 'ending/left', 'loft'])
  assert.match(page, /const end = theEnd\(progress\)\n\s*if \(end\.length\) return comics\(end, house\)/)
})

test('the Study’s photo is found before anybody says that it proves something', () => {
  const progress = nothingYet(), told = []
  for (const event of eventIds) { tell(progress, before(progress, 'desk', event), told); record(progress, 'desk', event, 1); tell(progress, after(progress, 'desk', event), told) }
  assert.deepEqual(told, ['desk/open', 'desk/race', 'desk/task', 'desk/boss', 'desk/end'])
  assert.match(captions['desk/end'][0], /The photo proves it/)
})

test('with every door open for testing an event still has its own strips, and nothing that has not happened', () => {
  for (const { id } of [...rooms, ...trips]) {
    assert.deepEqual(before(nothingYet(), id, 'race'), [id + '/open'])
    assert.deepEqual(before(nothingYet(), id, 'task'), [id + '/open', id + '/race'])
    assert.deepEqual(before(nothingYet(), id, 'boss'), [id + '/open', id + '/boss'])
    assert.deepEqual(onTheWay(nothingYet(), id), [id + '/open'])
  }
  // "Start again" forgets what was told with the rest.
  assert.match(page, /'#sure', \(\) => \{ keepProgress\(nothingYet\(\)\); location\.href = '\.\/campaign\.html' \}/)
  assert.match(page, /else if \(!progress\.seen\.includes\('opening'\)\) comic\('prologue', lastSummer\)/)
})

test('"Story again" has what has been reached in a room, in order, and the Garden’s has the ending', () => {
  const progress = nothingYet()
  assert.deepEqual(again(progress, 'nursery'), ['nursery/open'])
  tell(progress, ['nursery/open'])
  record(progress, 'nursery', 'race', 1)
  assert.deepEqual(again(progress, 'nursery'), ['nursery/open', 'nursery/race'])
  for (const event of eventIds) record(progress, 'nursery', event, 1)
  tell(progress, before(progress, 'nursery', 'boss'))
  assert.deepEqual(again(progress, 'nursery'), ['open', 'race', 'task', 'boss', 'end'].map(part => 'nursery/' + part))
  for (const event of eventIds) { tell(progress, before(progress, 'garden', event)); record(progress, 'garden', event, 1) }
  tell(progress, after(progress, 'garden', 'boss', 'left'))
  const start = ['open', 'race', 'task', 'boss', 'found'].map(part => 'garden/' + part)
  assert.deepEqual(again(progress, 'garden'), [...start, 'garden/left', 'ending/left', 'loft'])
  tell(progress, after(progress, 'garden', 'boss', 'fetched'))
  assert.deepEqual(again(progress, 'garden'), [...start, 'garden/end', 'ending', 'loft'])
  assert.deepEqual(again(progress, 'garden', true), [...start, 'garden/left', 'ending/left', 'loft'])
})

test('the story keeps to one clock and one cast', () => {
  const told = id => captions[id].join(' ')
  assert.match(told('opening'), /four o’clock.*through the house.*alone/)
  assert.match(told('living/end'), /One o’clock: three hours left/)
  assert.match(told('garage/end'), /Three o’clock: one hour left/)
  for (const id of ['garden/open', 'garden/race', 'garden/task']) assert.doesNotMatch(told(id), /[Ff]our/)
  assert.match(told('garden/boss'), /^Four o’clock/)
  // Every room's rival is named before their race, and Pip, who is in all of them, before the first.
  for (const { id, rival } of [...rooms, ...trips]) assert.match(told(id + '/open'), new RegExp(rival), id)
  assert.match(told('bedroom/open'), /Pip/)
  const hud = ['baby-boss.ts', 'campaign-page.ts', 'captions.ts'].map(file => readFileSync(new URL('../src/campaign/' + file, import.meta.url), 'utf8')).join('')
  assert.doesNotMatch(hud, /pacifier/i)
})

test('you know from the start that Nine came back for you; what Ace did is kept for the Games Room’s television', () => {
  const told = id => captions[id].join(' '), everything = [...Object.values(captions), ...Object.values(afterScene)].flat().join(' ')
  assert.match(told('prologue'), /you were there/)
  assert.match(told('opening'), /Nine came back for you.*nobody believes the littlest car/)
  // No caption has the player not know it, or wonder who it was.
  assert.doesNotMatch(everything, /But who\b|ever remembered|engine cut out|It was you\b|somebody clear|pushing something|save somebody/)
  // Socks is the first who saw it too, and the photo has it, all but the corner that has Ace on it.
  assert.match(told('bathroom/task'), /You’re right.*Nine was pushing you/)
  assert.match(told('desk/task'), /Nine pushing you clear.*another car/)
  // Before the television shows it nothing says that it was Ace, in the words or in what the pictures are said to show.
  const early = ['prologue', 'opening', ...rooms.slice(0, 5).flatMap(({ id }) => ['open', 'race', 'task', 'boss', 'end'].map(part => id + '/' + part))].filter(id => id !== 'games/end')
  for (const id of early) assert.doesNotMatch([told(id), ...strip(id, '#ffffff').map(({ alt }) => alt)].join(' '), /(drove|drives|driving) (straight )?past|saw you both|slow down/, id)
  for (const words of [captions['games/end'], afterScene.games]) assert.match(words.join(' '), /Ace.*saw you both.*slow down.*everybody in the room has seen it.*Domino, and comes too/)
})

test('every task gets easier after three losses in a row, can be won then, and gives two stars at most', () => {
  assert.equal(helpAfter, 3)
  for (const { id } of [...rooms, ...trips]) {
    const game = campaignEvent(id, 'task', { seed: 3, help: true }), drive = campaignPilot(game), spec = collecting(id)
    if (spec) assert.deepEqual([game.task.stars, game.task.stars[0] < spec.stars[0]], [[spec.eased, ...spec.stars.slice(1)], true], id)
    for (let k = 0; k < 300 * 120 && game.run.phase !== 'done'; k++) { game.step(drive()); game.run.moments.length = 0 }
    assert.equal(game.run.phase, 'done', id)
    assert.ok(game.run.result.stars >= 1 && game.run.result.stars <= 2, `${id}: ${game.run.result.stars} stars. ${game.run.result.line}`)
  }
  // A race gives a star for finishing it, so it has nothing to make easier.
  assert.deepEqual(campaignEvent('bedroom', 'race', { help: true }).rivals.map(({ pace }) => pace), campaignEvent('bedroom', 'race').rivals.map(({ pace }) => pace))
})
