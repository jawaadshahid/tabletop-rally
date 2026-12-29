import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { profiles, profilePath } from '../server/profiles.ts'
import { carCount } from '../src/car-bounds.ts'
import { initialMix, levels, mapSongs, matchMap, raceSong, refreshSong, validMix } from '../src/preferences.ts'
import { allSongs, menuSongs, raceSongs } from '../src/songs.ts'
import { readdir, readFile } from 'node:fs/promises'

async function start(t, api = profiles(':memory:')) {
  const server = createServer((req, res) => api(req, res, () => res.writeHead(404).end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); api.close() })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/profile'
  const call = (action, data = {}, cookie = '', origin = url) => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie, origin },
    body: JSON.stringify({ action, ...data }),
  })
  return call
}

test('profile registration, cross-device defaults, validation and sign-out', async t => {
  const call = await start(t)
  const profile = { ...initialMix, name: 'Driver', model: carCount - 1, music: 35, song: 'Dinner Rush' }
  assert.equal((await call('save', { profile })).status, 401)
  assert.equal((await call('register', { profile }, '', 'https://example.org')).status, 403)
  const registered = await call('register', { profile })
  const cookie = registered.headers.get('set-cookie').split(';')[0]
  const { code } = await registered.json()
  assert.equal((await call('login', { code: 'bad' })).status, 401)
  const login = await call('login', { code })
  const other = login.headers.get('set-cookie').split(';')[0]
  const signed = await login.json()
  assert.deepEqual(signed.profile, profile)
  const { tag } = signed
  assert.equal((await call('save', { tag, profile: { ...profile, music: 101 } }, other)).status, 400)
  assert.equal((await call('save', { tag, profile: { ...profile, song: 'unknown' } }, other)).status, 400)
  assert.equal((await call('save', { tag, profile: { ...profile, model: carCount } }, other)).status, 400)
  profile.music = 70
  await call('save', { profile, tag }, other)
  assert.deepEqual((await (await call('read', {}, cookie)).json()).profile, profile)
  await call('logout', {}, cookie)
  assert.deepEqual((await (await call('read', {}, cookie)).json()).profile, null)
  assert.deepEqual((await (await call('read', {}, other)).json()).profile, profile)
})

test('a new player hears music, on a song that exists', () => {
  assert.ok(validMix(initialMix))
  assert.ok(levels(initialMix, false).music > 0)
})

test('each map has its own race song unless the player picked one', async () => {
  const { courses } = await import('../src/courses.ts')
  assert.equal(initialMix.song, matchMap)
  assert.deepEqual(Object.keys(mapSongs).sort(), Object.keys(courses).sort())
  // The Beach is waiting for its own and borrows the Bathroom's: take it off this list when it has one.
  const waiting = ['beach'], own = Object.entries(mapSongs).filter(([map]) => !waiting.includes(map)).map(([, song]) => song)
  assert.equal(new Set(own).size, Object.keys(courses).length - waiting.length, 'no two maps share a song')
  assert.equal(raceSongs.length, Object.keys(courses).length - waiting.length)
  for (const [map, song] of Object.entries(mapSongs)) {
    assert.ok(raceSongs.some(s => s.name === song), song)
    assert.equal(raceSong(matchMap, map), song)
    assert.equal(raceSong('Dinner Rush', map), 'Dinner Rush')
  }
})

test('the music of the menus cannot be picked for a race', () => {
  for (const { name } of Object.values(menuSongs)) assert.equal(validMix({ ...initialMix, song: name }), false, name)
  for (const { name } of raceSongs) assert.ok(validMix({ ...initialMix, song: name }), name)
})

test('every song has its recording, which runs on past the point where it repeats', async () => {
  assert.equal(new Set(allSongs.map(song => song.name)).size, 13)
  const folder = new URL('../src/assets/music/', import.meta.url)
  assert.deepEqual((await readdir(folder)).filter(file => file.endsWith('.m4a')).sort(), allSongs.map(song => song.file + '.m4a').sort())
  for (const { name, file, from, to } of allSongs) {
    const data = await readFile(new URL(file + '.m4a', folder)), header = data.indexOf('mdhd') + 4
    const seconds = data.readUInt32BE(header + 16) / data.readUInt32BE(header + 12)
    assert.ok(from >= 0 && from < to, name)
    assert.ok(seconds >= to + .4 && seconds < to + .7, name + ' lasts ' + seconds)
    assert.ok(data.length < 2.1e6, name + ' is a small download')
  }
})

test('a song taken off the playlist goes back to matching the map and the rest of the profile is kept', async t => {
  for (const song of ['Redline', 'Night Shift', 'Velvet Rope', 'Kingpin', 'Pipework', 'Sunday Driver', 'Power Cut', 'Greenfly', 'Burnout', 'Deep End', 'Grand Toy Box', 'Wake the House']) {
    const saved = { ...initialMix, name: 'Driver', model: 2, music: 15, song }
    assert.deepEqual(refreshSong(saved), { ...saved, song: matchMap })
    assert.ok(validMix(refreshSong(saved)))
  }
  assert.equal(validMix(refreshSong({ ...initialMix, song: 'unknown' })), false)
  // A tab opened before the change can still save.
  const call = await start(t)
  const response = await call('register', { profile: { ...initialMix, name: 'Driver', model: 2, music: 15, song: 'Power Cut' } })
  assert.deepEqual((await response.json()).profile, { ...initialMix, name: 'Driver', model: 2, music: 15, song: matchMap })
})

test('voice attenuates effects without overriding mute or changing saved volumes', () => {
  const mix = { ...initialMix, effects: 50, music: 65 }
  assert.deepEqual(levels(mix, true), { effects: .04, music: 0 })
  assert.deepEqual(levels({ ...mix, effects: 0 }, true), { effects: 0, music: 0 })
  assert.deepEqual(levels(mix, false), { effects: .5, music: .65 })
})

test('Render without a profile database offers browser storage and refuses server registration', async t => {
  const path = profilePath({ RENDER: 'true' })
  assert.equal(path, 'browser')
  assert.equal(profilePath({ RENDER: 'true', RALLY_PROFILE_DB: '/var/data/rally.sqlite' }), '/var/data/rally.sqlite')
  const call = await start(t, profiles(path))
  const read = await call('read')
  assert.equal((await read.json()).browser, true)
  assert.equal(read.headers.get('set-cookie'), null)
  for (const action of ['login', 'register', 'delete', 'save']) assert.equal((await call(action)).status, 403)
})

const profile = { ...initialMix, name: 'Scout', model: 2 }
const sessionCookie = response => response.headers.get('set-cookie').split(';')[0]

test('deleting a driver invalidates every session and the sign-in code, rejecting stale tabs', async t => {
  const call = await start(t)
  const first = await call('register', { profile })
  const { tag, code } = await first.json()
  const second = await call('login', { code })
  assert.equal((await call('delete', { tag }, sessionCookie(second))).status, 409)
  assert.equal((await call('delete', { tag }, sessionCookie(first))).status, 200)
  for (const r of [first, second]) {
    const result = await call('read', {}, sessionCookie(r))
    assert.equal((await result.json()).profile, null)
  }
  assert.equal((await call('login', { code })).status, 401)
})

test('180-day expiry follows the most recent sign-in, independently of cookie expiry', async t => {
  const day = 86400000
  let now = 1000 * day
  const call = await start(t, profiles(':memory:', () => now))
  const first = await call('register', { profile })
  const { code } = await first.json()
  now += 91 * day
  assert.equal((await (await call('read', {}, sessionCookie(first))).json()).profile, null)
  now += 88 * day
  assert.equal((await call('login', { code })).status, 200)
  now += 180 * day
  assert.equal((await call('login', { code })).status, 401)
})

test('existing SQLite profiles get a fresh retention window and are purged on restart', async t => {
  const { DatabaseSync } = await import('node:sqlite')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const folder = mkdtempSync(join(tmpdir(), 'rally-test-'))
  t.after(() => rmSync(folder, { force: true, recursive: true }))
  const path = join(folder, 'drivers.sqlite')
  const old = new DatabaseSync(path)
  old.exec("CREATE TABLE drivers (id TEXT PRIMARY KEY, settings TEXT NOT NULL); INSERT INTO drivers VALUES ('old','{}')")
  old.close()
  const startTime = Date.now()
  profiles(path, () => startTime).close()
  const check = new DatabaseSync(path)
  assert.equal(check.prepare('SELECT lastUsed FROM drivers').get().lastUsed, startTime)
  profiles(path, () => startTime + 181 * 86400000).close()
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM drivers').get().n, 0)
  check.close()
})
