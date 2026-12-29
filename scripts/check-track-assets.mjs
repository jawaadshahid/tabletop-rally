import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'

// Exercise the same asset allowlist as the hosted game, outside Vite.
const assets = new URL('../dist/assets/', import.meta.url)
// Every built file, so that a new kind of asset the server does not know about fails here and not once hosted.
const files = (await readdir(assets, { withFileTypes: true })).filter(entry => entry.isFile() && !entry.name.startsWith('.')).map(entry => entry.name)
for (const room of ['games-room-', 'bathroom-room-', 'garden-room-', 'kitchen-room-', 'nursery-room-', 'bedroom-room-', 'living-room-', 'supermarket-room-', 'beach-room-']) assert.ok(files.some(file => file.startsWith(room) && file.endsWith('.glb')), room)
assert.ok(files.some(file => file.startsWith('garden-sounds-') && file.endsWith('.m4a')), 'garden-sounds')
assert.equal(files.filter(file => file.endsWith('.m4a')).length, 17, 'garden-sounds, thirteen songs and the Living Room\'s three record sounds')
const port = 5197
const server = spawn(process.execPath, ['server/start.ts'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => { throw Error('Server exited during startup') }),
  ])
  for (const file of files) {
    const response = await fetch('http://127.0.0.1:' + port + '/assets/' + encodeURIComponent(file))
    assert.equal(response.status, 200, file)
    if (file.endsWith('.glb')) assert.equal(response.headers.get('content-type'), 'model/gltf-binary')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(new URL(file, assets)))
    console.log('Verified', file)
  }
} finally {
  server.kill()
}

await import('./audit-assets.mjs')
