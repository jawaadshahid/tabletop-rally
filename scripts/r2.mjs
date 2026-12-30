import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { appendFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { deliveryKey, deliveryTypes, releasePath, fingerprint } from '../server/asset-delivery.ts'
import { cleanupPlan, nextRelease, trialFiles, validate } from './r2-policy.mjs'
import { verifyAsset } from './verify-asset.mjs'

const mode = process.argv[2]
const env = process.env
const commit = env.GITHUB_SHA
const pins = (env.R2_KEEP_RELEASES || '').split(',').map(s => s.trim()).filter(Boolean)
const dir = 'dist/assets'
const bucket = 'ledgegp-assets'
const origins = ['https://ledgegp.com', 'https://www.ledgegp.com', 'https://tabletop-rally.onrender.com']
const run = promisify(execFile)
const summary = async line => {
  console.log(line)
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, line + '\n\n')
}

async function aws(command, ...args) {
  const { stdout } = await run('aws', ['s3api', command, '--bucket', bucket, '--region', 'auto',
    '--endpoint-url', 'https://' + env.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com',
    '--no-cli-pager', '--output', 'json', ...args], { maxBuffer: 32 * 1024 * 1024, timeout: 120000 })
  return stdout.trim() ? JSON.parse(stdout) : {}
}

async function put(key, path, mime, cache) {
  await aws('put-object', '--key', key, '--body', path, '--content-type', mime, '--cache-control', cache)
}

async function release(previous, objects, scratch) {
  const inventory = new Set(objects.map(o => o.Key))
  const all = await readdir(dir)
  const files = mode === 'publish' ? all : trialFiles(all)
  const keys = [], created = []
  let size = 0
  for (const name of files.sort()) {
    if (!deliveryTypes[extname(name)]) continue
    const path = join(dir, name)
    const bytes = await readFile(path)
    const key = deliveryKey(name, bytes)
    assert.ok(key, name)
    keys.push(key)
    if (mode === 'plan') {
      await summary('Trial file ' + name + ' (' + bytes.length + ' bytes)')
      continue
    }
    if (!inventory.has(key)) {
      await put(key, path, deliveryTypes[extname(name)], 'public, max-age=31536000, immutable')
      size += bytes.length
      created.push(key)
    }
  }
  if (mode === 'plan') return
  assert.ok(keys.length > 0)
  let cursor = 0
  async function verifyNext() {
    while (cursor < keys.length) {
      const key = keys[cursor++]
      const name = key.split('/')[1]
      const bytes = await readFile(join(dir, name))
      for (const origin of origins) assert.equal(await verifyAsset(name, bytes, origin), key)
    }
  }
  await Promise.all(Array.from({ length: 4 }, verifyNext))
  await summary('Verified ' + keys.length + ' assets. Uploaded ' + created.length + ' (' + size + ' bytes). Reused ' + (keys.length - created.length) + '.')
  if (mode === 'trial') {
    await summary('Preview only: `RALLY_R2_KEYS=' + keys.join(',') + '`')
    return
  }
  const state = nextRelease(previous, commit, keys, created, pins, Date.now())
  await save(state, scratch)
  await summary('Published verified release ' + commit)
}

async function save(state, scratch) {
  const path = join(scratch, 'release.json')
  await writeFile(path, JSON.stringify(validate(state)))
  await put(releasePath, path, 'application/json', 'no-store')
}

async function cleanup(state, objects, scratch) {
  assert.ok(state, 'No successful full release')
  const candidates = cleanupPlan(state, objects, pins, Date.now())
  const size = candidates.reduce((n, item) => n + item.Size, 0)
  await summary('Eligible after 30 days: ' + candidates.length + ' objects, ' + size + ' bytes')
  for (const item of candidates) console.log(item.Key, item.Size)
  if (mode === 'cleanup-preview' || !candidates.length) return
  assert.equal(commit, state.current.commit, 'Current main must be published first')
  const live = await fetch('https://ledgegp.com/healthz', { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) })
  assert.ok(live.ok)
  assert.equal(live.headers.get('x-ledge-release'), commit, 'Cannot confirm active production release')
  const deleted = new Set()
  for (const item of candidates) {
    await aws('delete-object', '--key', item.Key)
    deleted.add(fingerprint(item.Key))
  }
  await save({ ...state, managed: state.managed.filter(value => !deleted.has(value)) }, scratch)
  await summary('Removed ' + deleted.size + ' retired assets (' + size + ' bytes).')
}

async function main() {
  if (mode === 'plan') return release(null, [])
  assert.ok(['trial', 'publish', 'cleanup-preview', 'cleanup'].includes(mode))
  assert.equal(env.GITHUB_REF, 'refs/heads/main')
  assert.match(commit, /^[a-f0-9]{40}$/)
  const event = { trial: 'workflow_dispatch', 'cleanup-preview': 'workflow_dispatch', publish: 'workflow_run', cleanup: 'schedule' }
  assert.equal(env.GITHUB_EVENT_NAME, event[mode])
  if (mode === 'publish' || mode === 'cleanup') assert.equal(env.R2_PUBLISH, 'enabled')
  if (mode === 'cleanup') assert.equal(env.R2_CLEANUP, 'enabled')
  assert.ok(/^[0-9a-f]{32}$/.test(env.R2_ACCOUNT_ID) && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY, 'Missing R2 configuration')
  const scratch = await mkdtemp(join(tmpdir(), 'ledge-'))
  try {
    const objects = (await aws('list-objects-v2')).Contents ?? []
    let state
    if (objects.some(o => o.Key === releasePath)) {
      const path = join(scratch, 'previous.json')
      await aws('get-object', '--key', releasePath, path)
      state = validate(JSON.parse(await readFile(path, 'utf8')))
    }
    if (mode.startsWith('cleanup')) await cleanup(state, objects, scratch)
    else await release(state, objects, scratch)
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
await main()
