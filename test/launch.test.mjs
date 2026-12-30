import assert from 'node:assert/strict'
import test from 'node:test'
import { inviteUrl, opensMenu, soloTrack, newRoomUrl, soloRaceIn, soloRaceUrl } from '../src/launch.ts'
import { readSoloSetup, soloRaceDropped } from '../src/solo-setup.ts'

test('launch suggests Nursery or Garden and respects an explicit choice', () => {
  assert.equal(soloTrack(null, () => 0), 'nursery')
  assert.equal(soloTrack(null, () => .49), 'nursery')
  assert.equal(soloTrack(null, () => .5), 'garden')
  assert.equal(soloTrack(null, () => .99), 'garden')
  assert.equal(soloTrack('nowhere', () => .99), 'garden')
  for (const track of ['desk', 'games', 'garage', 'bathroom', 'garden', 'kitchen', 'nursery', 'bedroom', 'living', 'supermarket', 'beach']) {
    assert.equal(soloTrack(track, () => 0), track)
    assert.equal(soloTrack(track, () => .99), track)
  }
})

test('solo URLs create clean room links under the game base path', () => {
  for (const path of ['', 'index.html?chooseTrack=1']) {
    const url = newRoomUrl(new URL('https://example.org/game/' + path), 'games')
    assert.equal(url.pathname, '/game/')
    assert.match(url.searchParams.get('room'), /^[a-f0-9]{16}$/)
    assert.equal(url.searchParams.get('track'), 'games')
    assert.equal(url.searchParams.has('chooseTrack'), false)
    assert.equal(url.hash, '#create')
  }
})

test('the game opens on its menu unless the address names a track', () => {
  for (const path of ['', '?chooseTrack=1', '?track=nowhere', '?metrics=1']) assert.equal(opensMenu(new URL('https://example.org/' + path)), true, path)
  for (const track of ['desk', 'games', 'garage', 'bathroom', 'garden', 'kitchen', 'nursery', 'bedroom', 'living', 'supermarket', 'beach']) assert.equal(opensMenu(new URL('https://example.org/?track=' + track)), false)
})

test('a solo race carries its choices in its address, and an invite to a room never reads as one', () => {
  const page = new URL('https://example.org/game/?chooseTrack=1')
  for (const race of [{ opponents: 1, mode: 'laps', powerUps: true }, { opponents: 3, mode: 'elimination', powerUps: false }]) {
    const url = soloRaceUrl(page, 'kitchen', race)
    assert.match(url.searchParams.get('room'), /^[a-f0-9]{16}$/)
    assert.equal(url.searchParams.get('track'), 'kitchen')
    assert.equal(url.hash, '')
    assert.deepEqual(soloRaceIn(url), race)
  }
  assert.equal(soloRaceIn(newRoomUrl(page, 'kitchen')), undefined)
  for (const cpu of ['0', '4', '1.5', 'many', '-1']) assert.equal(soloRaceIn(new URL('https://example.org/?cpu=' + cpu)), undefined, cpu)
})

test('the Solo screen remembers its choices and shrugs off anything it does not understand', () => {
  const usual = { opponents: 0, mode: 'laps', powerUps: true }
  for (const saved of [null, '', 'null', '7', '{broken', '{"track":"nowhere","opponents":9,"mode":"chess","powerUps":"no"}']) assert.deepEqual(readSoloSetup(saved), usual, String(saved))
  const chosen = { track: 'garden', opponents: 2, mode: 'elimination', powerUps: false }
  assert.deepEqual(readSoloSetup(JSON.stringify(chosen)), chosen)
})

test('a solo race back in its lobby is one the server has lost', () => {
  for (const before of ['countdown', 'racing', 'finished']) assert.equal(soloRaceDropped(before, 'practice'), true, before)
  // Opening the room, waiting for the track, starting, racing again, and a connection that comes back to the same race.
  for (const [before, now] of [[undefined, 'practice'], ['practice', 'practice'], ['practice', 'countdown'], ['finished', 'countdown'],
    ['racing', 'racing'], ['racing', 'finished'], ['racing', undefined]]) assert.equal(soloRaceDropped(before, now), false, `${before} to ${now}`)
})

test('production shares a clean www invite without changing the host page or preview origin', () => {
  const code = '0123456789abcdef'
  for (const host of ['ledgegp.com', 'www.ledgegp.com', 'tabletop-rally.onrender.com']) {
    const page = new URL('https://' + host + '/?metrics=1&track=desk&utm_source=example#create')
    assert.equal(inviteUrl(page, code), 'https://www.ledgegp.com/?room=' + code)
    assert.equal(page.hash, '#create')
  }
  assert.equal(inviteUrl(new URL('http://localhost:8080/game/?debug=1'), code), 'http://localhost:8080/game/?room=' + code)
})
