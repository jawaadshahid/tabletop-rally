import test from 'node:test'
import assert from 'node:assert/strict'
import { setupInstall } from '../src/install.ts'

function menu(standalone = false) {
  const mode = Object.assign(new EventTarget(), { matches: standalone })
  const win = Object.assign(new EventTarget(), {
    isSecureContext: true, location: { protocol: 'https:' }, navigator: {}, matchMedia: () => mode,
  })
  const button = Object.assign(new EventTarget(), { hidden: true })
  const guide = { open: false, showModal() { this.open = true }, close() { this.open = false } }
  setupInstall(win, button, guide)
  return { win, button, guide, tap: () => button.dispatchEvent(new Event('click')) }
}

test('manual install guide and installed state', () => {
  const { win, button, guide, tap } = menu()
  assert.equal(button.hidden, false)
  tap()
  assert.ok(guide.open)
  win.dispatchEvent(new Event('appinstalled'))
  assert.ok(button.hidden)
  assert.ok(!guide.open)
  assert.ok(menu(true).button.hidden)
})

test('offer requires a tap, cannot be reused and fails back to instructions', async () => {
  const { win, guide, tap } = menu()
  let prompts = 0
  const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: async () => { prompts++ }, userChoice: Promise.resolve({ outcome: 'dismissed' }),
  })
  win.dispatchEvent(offer)
  assert.ok(offer.defaultPrevented)
  assert.equal(prompts, 0)
  tap()
  tap()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(prompts, 1)
  assert.ok(!guide.open)
  tap()
  assert.ok(guide.open)
  guide.close()
  win.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt() { throw Error() } }))
  tap()
  assert.ok(guide.open)
})
