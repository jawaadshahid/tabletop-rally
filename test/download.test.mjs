import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { download, downloadAhead, onDownload, quietSeconds, tries } from '../src/download.ts'

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate) }
/** Answers each request in turn: pieces to send, then 'end' to finish or 'quiet' to say no more. */
function answers(t, ...plan) {
  const asked = []
  t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    const { pieces = [], then = 'end', status = 200, size, headers } = plan[Math.min(asked.length, plan.length - 1)]
    asked.push(url)
    return new Response(new ReadableStream({
      start(stream) {
        signal.addEventListener('abort', () => stream.error(signal.reason))
        for (const piece of pieces) stream.enqueue(new Uint8Array(piece))
        if (then === 'end') stream.close()
      },
    }), { status, headers: { 'Content-Length': String(size ?? pieces.reduce((a, b) => a + b, 0)), ...headers } })
  })
  return asked
}

test('a file that goes quiet is asked for again, and arrives whole', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const asked = answers(t, { pieces: [40], size: 100, then: 'quiet' }, { pieces: [40, 60] })
  const file = download('room.glb')
  await settle()
  t.mock.timers.tick((quietSeconds - 1) * 1000)
  await settle()
  assert.equal(asked.length, 1, 'it is given time first')
  t.mock.timers.tick(1000)
  await settle()
  t.mock.timers.tick(500)
  assert.equal((await file).size, 100)
  assert.equal(asked.length, 2)
})

test('a file that never comes fails after a few tries, so the driver can be told', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const asked = answers(t, { size: 100, then: 'quiet' })
  let failed
  download('room.glb').catch(error => { failed = error })
  for (let i = 0; i < tries * (quietSeconds + 1); i++) {
    t.mock.timers.tick(1000)
    await settle()
  }
  assert.match(String(failed), /Nothing arrived/)
  assert.equal(asked.length, tries)
})

test('an error from the server and a file cut short are both tried again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const asked = answers(t, { pieces: [5], status: 503 }, { pieces: [40], size: 100 }, { pieces: [100] })
  const file = download('room.glb')
  for (let i = 0; i < 3; i++) {
    await settle()
    t.mock.timers.tick(500)
  }
  assert.equal((await file).size, 100)
  assert.equal(asked.length, 3)
})

test('a file sent zipped is not taken for one cut short or too long', async t => {
  answers(t, { pieces: [100], size: 30, headers: { 'Content-Encoding': 'gzip' } })
  assert.equal((await download('room.glb')).size, 100)
})

test('a file started early is downloaded once, and a later request gets a fresh one', async t => {
  const asked = answers(t, { pieces: [100] })
  downloadAhead('car.glb')
  downloadAhead('car.glb')
  assert.equal((await download('car.glb')).size, 100)
  assert.equal(asked.length, 1)
  await download('car.glb')
  assert.equal(asked.length, 2)
})

test('progress is told in bytes', async t => {
  answers(t, { pieces: [25, 75] })
  const heard = []
  onDownload((got, total) => heard.push([got, total]))
  t.after(() => onDownload(undefined))
  await download('room.glb')
  const [first, last] = [heard[0], heard.at(-1)]
  assert.equal(last[0] - first[0], 100)
  assert.equal(last[1], first[1])
})

test('a file the page has shown as a plain picture can be asked for past the kept copy', async t => {
  const how = []
  t.mock.method(globalThis, 'fetch', async (_, { cache }) => { how.push(cache); return new Response('photo') })
  await download('room.glb')
  await download('photo.webp', 'reload')
  assert.deepEqual(how, [undefined, 'reload'])
})

// Once hosted, pictures are sent from another host (server/start.ts). WebGL refuses one from there that an <img> fetched, which no local
// run shows: the whole of the campaign's Study would not load. Pictures for a scene go through download() instead.
test('no picture for a scene is fetched by an <img>', () => {
  const src = new URL('../src/', import.meta.url), shownOnly = ['garage/car-menu.ts', 'menus.ts', 'showroom.ts']
  const found = readdirSync(src, { recursive: true }).map(name => name.replaceAll('\\', '/')).filter(name => name.endsWith('.ts') && /new Image\(|createElement\('img'\)|HTMLImageElement/.test(readFileSync(new URL(name, src), 'utf8')))
  assert.deepEqual(found.filter(name => !shownOnly.includes(name)), [])
  // And the torn photo, which the page shows as well, never comes from the copy kept of that.
  const page = readFileSync(new URL('campaign/campaign-page.ts', src), 'utf8')
  assert.match(page, /createImageBitmap\(await download\(url, 'reload'\)\)/)
})
