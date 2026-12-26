import assert from 'node:assert/strict'
import test from 'node:test'
import { opensMenu, soloTrack, newRoomUrl } from '../src/launch.ts'

test('launch suggests Nursery or Garden and respects an explicit choice', () => {
  assert.equal(soloTrack(null, () => 0), 'nursery')
  assert.equal(soloTrack(null, () => .49), 'nursery')
  assert.equal(soloTrack(null, () => .5), 'garden')
  assert.equal(soloTrack(null, () => .99), 'garden')
  assert.equal(soloTrack('nowhere', () => .99), 'garden')
  for (const track of ['desk', 'games', 'garage', 'bathroom', 'garden', 'kitchen', 'nursery']) {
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
  for (const track of ['desk', 'games', 'garage', 'bathroom', 'garden', 'kitchen', 'nursery']) assert.equal(opensMenu(new URL('https://example.org/?track=' + track)), false)
})
