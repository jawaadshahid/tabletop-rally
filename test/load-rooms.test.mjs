import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { attachRooms } from '../server/rooms.ts'

test('load script drives one room and keeps another idle', { timeout: 15_000 }, async t => {
  const server = createServer()
  const closeRooms = attachRooms(server)
  t.after(() => { closeRooms(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const script = fileURLToPath(new URL('../scripts/load-rooms.mjs', import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, [
    script, '--url', `http://127.0.0.1:${server.address().port}`,
    '--active', '1', '--idle', '1', '--seconds', '1',
  ], { timeout: 12_000 })
  const [start, result] = stdout.trim().split('\n').map(line => JSON.parse(line))
  assert.equal(start.type, 'load-start')
  assert.equal(result.type, 'load-result')
  assert.deepEqual(result.failures, [])
  assert.ok(result.activeDrivers.movingSamples > 0)
  assert.ok(result.activeDrivers.snapshots > result.idleDrivers.snapshots)
  assert.ok(result.idleDrivers.snapshots > 0)
  assert.equal(result.idleDrivers.idleSnapshots, result.idleDrivers.snapshots)
})
