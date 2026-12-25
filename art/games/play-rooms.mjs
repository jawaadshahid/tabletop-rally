// The Games Room with other players, as it will be once it takes Checkmate Chase's place: `node art/games/play-rooms.mjs [port]`,
// then open the address it prints. The game itself is not changed. Only this Mac can reach it, unless you add --network.
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { swapInNode, swapInVite } from '../../src/games/preview/swap.mjs'

swapInNode()
const { attachRooms } = await import('../../server/rooms.ts')
const args = process.argv.slice(2), port = Number(args.find(a => /^\d+$/.test(a)) ?? 5250)
const newRoom = () => '/?room=' + randomBytes(8).toString('hex') + '&track=games#create'
const server = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false, base: './', cacheDir: 'node_modules/.vite-games-room',
  server: { port, strictPort: true, host: args.includes('--network') },
  plugins: [swapInVite, {
    name: 'games-room-pages',
    configureServer({ httpServer, middlewares }) {
      attachRooms(httpServer)
      middlewares.use((request, response, next) => {
        const url = new URL(request.url, 'http://localhost')
        // Solo play is the preview's own page; /play makes a new room.
        const to = url.pathname === '/play' ? newRoom() : url.pathname === '/' && !url.searchParams.has('room') ? '/games-room.html' : undefined
        if (!to) return next()
        response.writeHead(302, { Location: to }).end()
      })
    },
  }],
})
await server.listen()
for (const at of [...server.resolvedUrls.local, ...server.resolvedUrls.network]) console.log('New room: ' + at + 'play\nSolo:     ' + at)
