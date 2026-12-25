import test from 'node:test'
import assert from 'node:assert/strict'
import { roomIceServers, voiceSession } from '../server/voice-ice.ts'
import { RoomVoice } from '../src/room-voice.ts'

test('voice discovery defaults respect explicit overrides and private relays', t => {
  const env = process.env
  process.env = { ...env }
  t.after(() => { process.env = env })
  delete process.env.RALLY_STUN_URLS
  delete process.env.RALLY_TURN_URLS
  const servers = () => roomIceServers('test', 0)
  assert.deepEqual(servers(), [{ urls: ['stun:stun.cloudflare.com:3478'] }])
  process.env.RALLY_STUN_URLS = ''
  assert.deepEqual(servers(), [])
  process.env.RALLY_STUN_URLS = 'stun:example.org'
  assert.deepEqual(servers(), [{ urls: ['stun:example.org'] }])
  delete process.env.RALLY_STUN_URLS
  process.env.RALLY_TURN_URLS = 'turn:example.org'
  process.env.RALLY_TURN_SECRET = 'test'
  assert.deepEqual(servers().map(s => s.urls), [['turn:example.org']])
})

function setup(t) {
  const timers = new Set(), connections = [], sent = []
  class Element extends EventTarget {
    dataset = {}
    setAttribute() {}
    append() {}
    contains() { return false }
    replaceChildren() {}
    remove() {}
  }
  class Connection extends EventTarget {
    constructor() { super(); connections.push(this) }
    addTrack() {}
    close() { this.signalingState = 'closed' }
    createOffer(options) { return { type: 'offer', sdp: options.iceRestart ? 'restart' : 'first' } }
    createAnswer() { return { type: 'answer', sdp: 'answer' } }
    setLocalDescription(d) { this.localDescription = d }
    setRemoteDescription(d) { this.remoteDescription = d }
    addIceCandidate() { throw Error('stale route') }
    change(state) {
      this.connectionState = state
      this.dispatchEvent(new Event('connectionstatechange'))
    }
  }
  globalThis.RTCPeerConnection = Connection
  globalThis.document = { createElement: () => new Element(), body: new Element() }
  globalThis.window = Object.assign(new Element(), {
    RTCPeerConnection: Connection,
    setTimeout(fn) { timers.add(fn); return fn },
    clearTimeout(fn) { timers.delete(fn) }
  })
  const track = Object.assign(new Element(), { stop() {} })
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } })
  t.after(() => {
    delete navigator.mediaDevices
    delete globalThis.window
    delete globalThis.document
    delete globalThis.RTCPeerConnection
  })
  const controls = new Map()
  const dialog = { querySelector(id) { controls.set(id, new Element()); return controls.get(id) } }
  const states = []
  const voice = new RoomVoice(dialog, new Element(), msg => !!sent.push(msg), () => 'Sal', state => states.push(state))
  controls.get('#voice-join').dispatchEvent(new Event('click'))
  const tick = () => { for (const fn of [...timers]) { timers.delete(fn); fn() } }
  return { voice, states, tick, sent, connections, timers, track, controls, status: controls.get('#voice-status') }
}

const flush = () => new Promise(resolve => setImmediate(resolve))
const roster = { voice: 'roster', slots: [0, 1], iceServers: [] }

test('a bad early candidate does not prevent the answer or trigger a competing offer', async t => {
  const { voice, sent, tick } = setup(t)
  await flush()
  voice.receive(roster, 1)
  voice.receive({ voice: 'signal', from: 0, signal: { type: 'ice', candidate: {} } }, 1)
  voice.receive({ voice: 'signal', from: 0, signal: { type: 'offer', sdp: 'offer' } }, 1)
  await flush()
  tick()
  await flush()
  assert.deepEqual(sent.map(m => m.signal?.type), [undefined, 'answer'])
})

test('only failed peers retry, then recover without resetting mic or leaving a timer', async t => {
  const { voice, sent, connections, tick, status, track, controls, timers } = setup(t)
  await flush()
  voice.receive({ ...roster, slots: [0, 1, 2] }, 0)
  await flush()
  assert.equal(track.enabled, false)
  controls.get('#voice-mic').dispatchEvent(new Event('click'))
  connections[1].change('connected')
  connections[0].change('failed')
  tick()
  await flush()
  assert.match(status.textContent, /Reconnecting/)
  assert.equal(sent.at(-1).signal.sdp, 'restart')
  assert.equal(sent.at(-1).to, 1)
  assert.equal(track.enabled, true)
  connections[0].change('connected')
  assert.equal(timers.size, 0)
  assert.equal(status.textContent, 'Joined voice.')
  connections[0].change('disconnected')
  voice.disconnect()
  assert.equal(timers.size, 0)
})

test('a stalled connection stops after two retries and explains missing relay', async t => {
  const { voice, tick, status, sent, timers } = setup(t)
  await flush()
  voice.receive(roster, 0)
  await flush()
  for (let i = 0; i < 4; i++) { tick(); await flush() }
  assert.deepEqual(sent.slice(1).map(m => m.signal.sdp), ['first', 'restart', 'restart'])
  assert.match(status.textContent, /No voice relay/)
  assert.equal(timers.size, 0)
  voice.receive({ ...roster, slots: [0] }, 0)
  assert.equal(status.textContent, 'Joined voice.')
})

function cloudflare(t, request) {
  const env = process.env
  process.env = { CLOUDFLARE_TURN_KEY_ID: 'key', CLOUDFLARE_TURN_API_TOKEN: 'secret' }
  t.after(() => { process.env = env })
  t.mock.method(globalThis, 'fetch', request)
}

const route = 'turns:turn.cloudflare.com:443?transport=tcp'
const reply = () => Response.json({ iceServers: [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: [route, 'turn:turn.cloudflare.com:53', 'bad'], username: 'driver', credential: 'temporary' },
] })

test('TURN credentials refresh while joined and stay cached across quick rejoins', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
  cloudflare(t, async () => reply())
  const results = []
  const join = voiceSession('test', 0, servers => results.push(servers))
  assert.equal(fetch.mock.callCount(), 0)
  join(true)
  await flush()
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers')
  assert.equal(options.method, 'POST')
  assert.equal(options.headers.Authorization, 'Bearer secret')
  assert.equal(JSON.parse(options.body).ttl, 3600)
  assert.deepEqual(results[0].at(-1), { urls: [route], username: 'driver', credential: 'temporary' })
  join(false)
  join(true)
  assert.equal(fetch.mock.callCount(), 1)
  t.mock.timers.tick(55 * 60000)
  await flush()
  assert.equal(fetch.mock.callCount(), 2)
  join(false)
  t.mock.timers.tick(60 * 60000)
  assert.equal(fetch.mock.callCount(), 2)
})

test('leaving during a credential request prevents late voice admission', async t => {
  const request = Promise.withResolvers()
  cloudflare(t, () => request.promise)
  const results = []
  const join = voiceSession('test', 0, servers => results.push(servers))
  join(true)
  join(false)
  request.resolve(reply())
  await flush()
  assert.deepEqual(results, [undefined])
})

test('failed TURN requests fall back to STUN and retry without blocking gameplay', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
  t.mock.method(console, 'warn', () => {})
  let fail = true
  cloudflare(t, async () => fail ? new Response(null, { status: 401 }) : reply())
  const results = []
  const join = voiceSession('test', 0, servers => results.push(servers))
  join(true)
  await flush()
  assert.deepEqual(results[0], [{ urls: ['stun:stun.cloudflare.com:3478'] }])
  fail = false
  t.mock.timers.tick(60000)
  await flush()
  assert.equal(results[1].at(-1).username, 'driver')
  join(false)
})

test('an incomplete Cloudflare configuration makes no credential requests', t => {
  cloudflare(t, async () => reply())
  delete process.env.CLOUDFLARE_TURN_API_TOKEN
  const join = voiceSession('test', 0, () => {})
  join(true)
  assert.equal(fetch.mock.callCount(), 0)
  join(false)
})

test('joining voice ducks game audio until disconnect, including when muted', async t => {
  const { voice, states, controls } = setup(t)
  await flush()
  assert.deepEqual(states, [true])
  controls.get('#voice-mic').dispatchEvent(new Event('click'))
  controls.get('#voice-mic').dispatchEvent(new Event('click'))
  assert.deepEqual(states, [true])
  voice.disconnect()
  assert.deepEqual(states, [true, false])
})
