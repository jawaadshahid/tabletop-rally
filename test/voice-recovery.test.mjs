import test from 'node:test'
import assert from 'node:assert/strict'
import { roomIceServers } from '../server/voice-ice.ts'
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
  const voice = new RoomVoice(dialog, new Element(), msg => !!sent.push(msg), () => 'Sal')
  controls.get('#voice-join').dispatchEvent(new Event('click'))
  const tick = () => { for (const fn of [...timers]) { timers.delete(fn); fn() } }
  return { voice, tick, sent, connections, timers, track, controls, status: controls.get('#voice-status') }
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
