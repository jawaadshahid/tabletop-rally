import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { extname } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { roomPath } from '../src/room-protocol.ts'
import { attachRooms } from './rooms.ts'
import { attachDeskDropPlaytest } from './desk-drop-playtest.ts'
import { playtestPath } from '../src/desk-drop-playtest-protocol.ts'

const dist = new URL('../dist/', import.meta.url)
const index = await readFile(new URL('index.html', dist))
const playtest = await readFile(new URL('desk-drop-lab.html', dist))
const soloDesk = await readFile(new URL('desk-drop-solo.html', dist))
const garage = await readFile(new URL('garage-shed.html', dist))
const assets = new Map<string, { content: Buffer; type: string; packed?: Buffer }>()
const contentTypes: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}
for (const entry of await readdir(new URL('assets/', dist), { withFileTypes: true })) {
  const type = contentTypes[extname(entry.name)]
  if (!entry.isFile() || !type) continue
  const path = 'assets/' + encodeURIComponent(entry.name)
  assets.set('/' + path, { content: await readFile(new URL(path, dist)), type })
}

const server = createServer((request, response) => {
  const path = request.url?.split('?', 1)[0]
  const isHead = request.method === 'HEAD'
  if (request.method !== 'GET' && !isHead) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  const asset = path && assets.get(path)
  if (asset) {
    const packed = /\bgzip\b/.test(String(request.headers['accept-encoding'])) ? asset.packed : undefined
    const content = packed ?? asset.content
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': content.length,
      ...(packed && { 'Content-Encoding': 'gzip' }),
      ...(asset.packed && { Vary: 'Accept-Encoding' }),
      'Cache-Control': 'public, max-age=31536000, immutable',
    }).end(isHead ? undefined : content)
  } else if (path === '/' || path === '/index.html' || path === '/desk-drop-lab.html' || path === '/desk-drop-solo.html' || path === '/garage-shed.html') {
    const page = path === '/desk-drop-lab.html' ? playtest : path === '/desk-drop-solo.html' ? soloDesk
      : path === '/garage-shed.html' ? garage : index
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': page.length,
      'Cache-Control': 'no-cache',
    }).end(isHead ? undefined : page)
  } else if (path === '/healthz') {
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      .end(isHead ? undefined : 'ok\n')
  } else {
    response.writeHead(404).end()
  }
})

const closeRooms = attachRooms(server)
const closePlaytest = attachDeskDropPlaytest(server)
server.on('upgrade', (request, socket) => {
  const path = URL.parse(request.url ?? '/', 'http://localhost')?.pathname
  if (path !== roomPath && path !== playtestPath) socket.destroy()
})
const port = Number(process.env.PORT ?? 8080)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')

server.listen(port, '0.0.0.0', () => console.log(`Tabletop Rally listening on port ${port}`))

// Pack the code and models once, in the background; until a file is packed it is sent as it is.
// Pictures and fonts are packed already.
async function pack() {
  for (const asset of assets.values()) {
    if (!/javascript|css|gltf/.test(asset.type)) continue
    const packed = await promisify(gzip)(asset.content, { level: 9 })
    if (packed.length < asset.content.length * .95) asset.packed = packed
  }
}
void pack()

function shutdown() {
  closeRooms()
  closePlaytest()
  server.close()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
