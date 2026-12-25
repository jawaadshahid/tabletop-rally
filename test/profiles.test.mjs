import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { profiles } from '../server/profiles.ts'
import { initialMix, levels } from '../src/preferences.ts'

test('profile registration, cross-device defaults, validation and sign-out', async t => {
  const api = profiles(':memory:')
  const server = createServer((req, res) => api(req, res, () => res.writeHead(404).end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/profile'
  const call = (action, data = {}, cookie = '', origin = url) => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie, origin },
    body: JSON.stringify({ action, ...data }),
  })
  const profile = { ...initialMix, name: 'Driver', model: 4, music: 35, song: 'Acid Drop' }
  assert.equal((await call('save', { profile })).status, 401)
  assert.equal((await call('register', { profile }, '', 'https://example.org')).status, 403)
  const registered = await call('register', { profile })
  const cookie = registered.headers.get('set-cookie').split(';')[0]
  const { code } = await registered.json()
  assert.equal((await call('login', { code: 'bad' })).status, 401)
  const login = await call('login', { code })
  const other = login.headers.get('set-cookie').split(';')[0]
  assert.deepEqual(await login.json(), { profile })
  assert.equal((await call('save', { profile: { ...profile, music: 101 } }, other)).status, 400)
  assert.equal((await call('save', { profile: { ...profile, song: 'unknown' } }, other)).status, 400)
  profile.music = 70
  await call('save', { profile }, other)
  assert.deepEqual(await (await call('read', {}, cookie)).json(), { profile })
  await call('logout', {}, cookie)
  assert.deepEqual(await (await call('read', {}, cookie)).json(), { profile: null })
  assert.deepEqual(await (await call('read', {}, other)).json(), { profile })
})

test('voice attenuates effects without overriding mute or changing saved volumes', () => {
  const mix = { ...initialMix, effects: 50, music: 65 }
  assert.deepEqual(levels(mix, true), { effects: .04, music: 0 })
  assert.deepEqual(levels({ ...mix, effects: 0 }, true), { effects: 0, music: 0 })
  assert.deepEqual(levels(mix, false), { effects: .5, music: .65 })
})
