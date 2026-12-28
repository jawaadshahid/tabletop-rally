import assert from 'node:assert/strict'
import test from 'node:test'
import { soundKeeper } from '../src/sound-keeper.ts'

const wait = ms => new Promise(done => setTimeout(done, ms))

/** A pretend browser. `allowed` is whether sound may start, `dead` is a context that says it runs but whose clock stands still. */
function browser(t, { vendor = 'Google Inc.', maxTouchPoints = 5, allowed = false } = {}) {
  const page = Object.assign(new EventTarget(), { AudioContext: class {} })
  const paper = Object.assign(new EventTarget(), { hidden: false })
  const state = { allowed, dead: false, made: [], closed: 0 }
  const agent = { vendor, maxTouchPoints, userActivation: { isActive: false } }
  const old = ['window', 'document', 'navigator'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  for (const [name, value] of Object.entries({ window: page, document: paper, navigator: agent })) Object.defineProperty(globalThis, name, { value, configurable: true })
  t.after(() => { for (const [name, was] of old) was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name] })
  const keeper = soundKeeper(() => {
    const started = performance.now(), dead = state.dead
    const ctx = { state: 'suspended', get currentTime() { return ctx.state === 'running' && !ctx.dead ? performance.now() - started : 0 }, dead,
      resume: async () => { if (state.allowed) ctx.state = 'running' }, suspend: async () => { ctx.state = 'suspended' } }
    state.made.push(ctx)
    return { ctx, close: () => { state.closed++ } }
  })
  return { state, keeper,
    touch(type, counts) { agent.userActivation.isActive = counts; state.allowed ||= counts; page.dispatchEvent(new Event(type)) },
    away(hidden) { paper.hidden = hidden; paper.dispatchEvent(new Event('visibilitychange')) } }
}

test('a held thumb starts nothing, and lifting it starts the sound', async t => {
  const { state, keeper, touch } = browser(t)
  assert.equal(await keeper.ready(), false)
  touch('pointerdown', false)
  await wait(20)
  assert.equal(state.made[0].state, 'suspended')
  touch('touchend', true)
  assert.equal(await keeper.ready(), true)
  assert.equal(state.made.length, 1)
})

test('no touch is asked for where the browser lets sound start', async t => {
  assert.equal(await browser(t, { allowed: true }).keeper.ready(), true)
})

test('Android keeps its sound after another app has been in front', async t => {
  const { state, keeper, away } = browser(t, { allowed: true })
  await keeper.ready()
  away(true)
  await wait(5)
  assert.equal(state.made[0].state, 'suspended')
  away(false)
  assert.equal(await keeper.ready(), true)
  assert.equal(state.made.length, 1)
})

test('an iPhone gets new sound at the first touch that counts after a break', async t => {
  const { state, keeper, away, touch } = browser(t, { vendor: 'Apple Computer, Inc.', allowed: true })
  await keeper.ready()
  away(true)
  away(false)
  assert.equal(await keeper.ready(), false)
  touch('pointerdown', false)
  assert.equal(state.made.length, 1)
  touch('touchend', true)
  touch('click', true)
  assert.equal(state.made.length, 2)
  assert.equal(state.closed, 1)
  assert.equal(await keeper.ready(), true)
})

test('sound that says it is running with a stopped clock is replaced', async t => {
  const { state, keeper, touch } = browser(t, { allowed: true })
  await keeper.ready()
  state.made[0].dead = true
  touch('touchend', true)
  await wait(1700)
  touch('touchend', true)
  assert.equal(state.made.length, 2)
  assert.equal(await keeper.ready(), true)
})
