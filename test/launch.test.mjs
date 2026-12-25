import assert from 'node:assert/strict'
import test from 'node:test'
import { opensMenu, soloTrack, newRoomUrl } from '../src/launch.ts'

test('launch can select any circuit and respects an explicit choice', () => {
  assert.equal(soloTrack(null, () => 0), 'desk')
  assert.equal(soloTrack(null, () => .2), 'games')
  assert.equal(soloTrack(null, () => .4), 'garage')
  assert.equal(soloTrack(null, () => .5), 'bathroom')
  assert.equal(soloTrack(null, () => .6), 'garden')
  assert.equal(soloTrack(null, () => .8), 'kitchen')
  assert.equal(soloTrack(null, () => .99), 'nursery')
  assert.equal(soloTrack('desk', () => .99), 'desk')
  assert.equal(soloTrack('games', () => 0), 'games')
  assert.equal(soloTrack('nursery', () => 0), 'nursery')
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
  for (const track of ['desk', 'games', 'garage', 'bathroom', 'garden', 'kitchen', 'nursery']) assert.equal(opensMenu(new URL('https://example.org/?track=' + track)), false)
})
