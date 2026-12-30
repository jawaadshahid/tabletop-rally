import { approvedRelease, assetOrigin, deliveryKey, deliveryTypes, deliveryUrl, fingerprint, releasePath } from './asset-delivery.ts'
import { profiles } from './profiles.ts'
import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { extname } from 'node:path'
import { roomPath } from '../src/room-protocol.ts'
import { attachRooms } from './rooms.ts'

const dist = new URL('../dist/', import.meta.url)
const installFiles = new Map<string, { bytes: Buffer; mime: string }>()
for (const filename of ['ledge.webmanifest', 'ledge-192.png', 'ledge-512.png']) {
  installFiles.set('/' + filename, {
    bytes: await readFile(new URL(filename, dist)),
    mime: filename.endsWith('.png') ? 'image/png' : 'application/manifest+json',
  })
}
const index = await readFile(new URL('index.html', dist))
const garage = await readFile(new URL('garage-shed.html', dist))
// The campaign's mower chase in rough, in two versions, to try on a phone from a hosted preview. No menu leads to either.
const mowerChase = await readFile(new URL('mower-chase.html', dist))
const longGrass = await readFile(new URL('long-grass.html', dist))
// The campaign in rough, for the same reason.
const campaign = await readFile(new URL('campaign.html', dist))
const approved = new Set((process.env.RALLY_R2_KEYS ?? '').split(',').filter(Boolean))
const commit = process.env.RALLY_RELEASE_SHA ?? process.env.RENDER_GIT_COMMIT ?? ''
const automatic = process.env.RALLY_R2_AUTO === '1' && !approved.size && /^[a-f0-9]{40}$/.test(commit)
let verified = new Set<string>()
const assets = new Map<string, { content: Buffer; type: string; remote?: string; id?: string }>()
const contentTypes: Record<string, string> = {
  ...deliveryTypes,
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}
for (const entry of await readdir(new URL('assets/', dist), { withFileTypes: true })) {
  const type = contentTypes[extname(entry.name)]
  if (!entry.isFile() || !type) continue
  const path = 'assets/' + encodeURIComponent(entry.name)
  const content = await readFile(new URL(path, dist))
  const key = automatic ? deliveryKey(entry.name, content) : undefined
  const remote = key ? assetOrigin + '/' + key : deliveryUrl(entry.name, content, approved)
  assets.set('/' + path, { content, type, remote, id: key && fingerprint(key) })
}

// Render can start before publishing finishes. Keep serving local bytes until verified.
async function refreshRelease() {
  try {
    const res = await fetch(assetOrigin + '/' + releasePath, {
      signal: AbortSignal.timeout(8000), redirect: 'error', cache: 'no-store',
    })
    verified = res.ok ? approvedRelease(await res.json(), commit) : new Set()
  } catch {
    verified = new Set()
  }
}
if (automatic) {
  void refreshRelease()
  setInterval(refreshRelease, 5 * 60_000).unref()
}

const profile = profiles()
const server = createServer((request, response) => profile(request, response, () => {
  const path = request.url?.split('?', 1)[0]
  const isHead = request.method === 'HEAD'
  if (request.method !== 'GET' && !isHead) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  const asset = path && assets.get(path)
  if (asset && asset.remote && (!asset.id || verified.has(asset.id))) {
    response.writeHead(302, {
      Location: asset.remote,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    }).end()
  } else if (asset) {
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': asset.content.length,
      'Cache-Control': 'public, max-age=31536000, immutable',
    }).end(isHead ? undefined : asset.content)
  } else if (path === '/' || path === '/index.html' || path === '/garage-shed.html' || path === '/mower-chase.html' || path === '/long-grass.html' || path === '/campaign.html') {
    const page = path === '/garage-shed.html' ? garage : path === '/mower-chase.html' ? mowerChase : path === '/long-grass.html' ? longGrass : path === '/campaign.html' ? campaign : index
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': page.length,
      'Cache-Control': 'no-cache',
    }).end(isHead ? undefined : page)
  } else if (path && installFiles.has(path)) {
    const { bytes, mime } = installFiles.get(path)!
    response.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': bytes.length,
      'Cache-Control': 'no-cache',
    }).end(isHead ? undefined : bytes)
  } else if (path === '/healthz') {
    if (automatic && verified.size) response.setHeader('X-Ledge-Release', commit)
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      .end(isHead ? undefined : 'ok\n')
  } else {
    response.writeHead(404).end()
  }
}))

server.once('close', profile.close)
const closeRooms = attachRooms(server)
server.on('upgrade', (request, socket) => {
  const path = URL.parse(request.url ?? '/', 'http://localhost')?.pathname
  if (path !== roomPath) socket.destroy()
})
const port = Number(process.env.PORT ?? 8080)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')

server.listen(port, '0.0.0.0', () => console.log(`Tabletop Rally listening on port ${port}`))

function shutdown() {
  closeRooms()
  server.close()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
