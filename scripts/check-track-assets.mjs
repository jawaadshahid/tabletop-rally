import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'

// Exercise the same asset allowlist as the hosted game, outside Vite.
const assets = new URL('../dist/assets/', import.meta.url)
const models = (await readdir(assets)).filter(file => file.endsWith('.glb'))
assert.ok(models.some(file => file.startsWith('checkmate-rebuild-')))
const port = 5197
const server = spawn(process.execPath, ['server/start.ts'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => { throw Error('Server exited during startup') }),
  ])
  for (const model of models) {
    const response = await fetch('http://127.0.0.1:' + port + '/assets/' + model)
    assert.equal(response.status, 200, model)
    assert.equal(response.headers.get('content-type'), 'model/gltf-binary')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(new URL(model, assets)))
    console.log('Verified', model)
  }
} finally {
  server.kill()
}
