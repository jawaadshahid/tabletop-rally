import assert from 'node:assert/strict'
import test from 'node:test'
import { soloTrack, newRoomUrl } from '../src/launch.ts'

test('launch can select any circuit and respects an explicit choice', () => {
  assert.equal(soloTrack(null, () => 0), 'desk')
  assert.equal(soloTrack(null, () => .3), 'games')
  assert.equal(soloTrack(null, () => .6), 'garage')
  assert.equal(soloTrack(null, () => .99), 'bathroom')
  assert.equal(soloTrack('desk', () => .99), 'desk')
  assert.equal(soloTrack('games', () => 0), 'games')
})

test('the Nursery, still being tried, is never launched, not even by name', () => {
  for (let i = 0; i < 100; i++) assert.notEqual(soloTrack(null, () => i / 100), 'nursery')
  assert.equal(soloTrack('nursery', () => 0), 'desk')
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
